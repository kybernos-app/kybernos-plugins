// Brings a test base made before the ALM module (tables `scenario`, `bug`, `improvement`, `case_proposal`, `handoff`) into the business base: `node tools/kpm-to-alm.mjs <dbs dir> <source db id> [--write]`.
//
//   a scenario becomes a test case, its journey (`phase`) a scenario; the verdicts of its journal become test runs, one for each day and version, and their results
//   a version stays the very words that were written: no two of them are guessed to be the same
//   « fixed in » stays a text on the bug: campaigns are made from it later, by someone who reads it
//   a case quoted by a bug becomes a link only when its reference is exact; what has no field of its own goes to the notes, under the label it had
//
// The source is only read. A reference already there is left alone, so a second pass adds what is new. Everything is written in one transaction, after a copy of the base.

import { pathToFileURL } from 'node:url'
import { makeService } from '../agent/service.mjs'
import { snapshot } from '../modules/engine.mjs'
import { ALM_FIXES, installAlm } from '../modules/alm.mjs'
import { pathsOf } from '../modules/host.mjs'

const BY = 'kpm-to-alm'
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
const day = (at) => at.slice(0, 10)
const CASE_STATE = { 'a-jouer': 'ready', absent: 'missing', 'a-cadrer': 'to_define', 'a-arbitrer': 'to_decide', retire: 'retired', 'en-attente': 'waiting', 'feuille-de-route': 'planned' }
const LEVEL = { 'p0-smoke': 'smoke', 'p1-money-sec': 'critical', 'p2-e2e': 'journey', 'p3-deep': 'deep' }
const VERDICT = { reussi: 'passed', echoue: 'failed', bloque: 'blocked' }
const BUG_STATUS = { open: 'open', 'in-fix': 'in_fix', 'awaiting-deploy': 'fixed', 'fixed-unverified': 'to_verify', 'verified-closed': 'verified', reopened: 'reopened', 'a-rejouer': 'to_verify' }
const NATURE = { 'bug-technique': 'technical', ux: 'ux', ops: 'ops', produit: 'product' }
const DECISION = { aucun: 'none', attente: 'waiting', valide: 'approved', refuse: 'refused' }
const PRIORITY = { p1: 'p1', p2: 'p2', p3: 'p3', p4: 'p4' }

/** A record's fields read one by one; what nobody asked for is told by `rest`, under its label. */
function reader (obj, record) {
  const left = new Set(obj.fields.map((f) => f.key))
  const raw = (key) => { left.delete(key); const v = record.values[key]; return blank(v) ? undefined : v }
  const said = (key) => {
    const f = obj.fields.find((x) => x.key === key)
    const v = record.values[key]
    if (f === undefined || blank(v)) return ''
    const word = (x) => f.options?.find((o) => o.key === x)?.label ?? (typeof x === 'object' ? JSON.stringify(x) : String(x))
    return Array.isArray(v) ? v.map(word).join(', ') : word(v)
  }
  /** The option of the new field, or nothing: the old one is then kept in the notes. */
  const mapped = (key, table) => { const v = record.values[key]; if (blank(v)) { left.delete(key); return undefined } if (table[v] === undefined) return undefined; left.delete(key); return table[v] }
  const rest = (own) => {
    const lines = [...left].filter((k) => said(k) !== '').map((k) => obj.fields.find((f) => f.key === k).label + ' : ' + said(k))
    return [own, ...lines].filter((x) => !blank(x)).join('\n') || undefined
  }
  return { raw, said, mapped, rest, drop: (key) => left.delete(key) }
}

/** Every verdict the journal remembers: `[{ record, version, day, at, verdict, evidence, runner }]`, one for each case, version and day (the last one said that day). */
function verdictsOf (source) {
  const now = new Map()
  const last = new Map()
  const out = new Map()
  for (let after = 0; ;) {
    const page = source.journal({ object: 'scenario', after, limit: 10000 })
    if (page.length === 0) break
    after = page.at(-1).seq
    for (const op of page) {
      const set = op.set ?? {}
      const v = { ...now.get(op.record), ...set }
      now.set(op.record, v)
      const verdict = VERDICT[v.verdict]
      const told = { verdict, evidence: v.evidence ?? undefined, tester: v.runner ?? undefined }
      if (verdict === undefined) continue
      if ('verdict' in set || 'version_tested' in set) {
        const key = [op.record, v.version_tested ?? '', day(op.at)].join('|')
        out.set(key, { record: op.record, version: v.version_tested ?? null, day: day(op.at), at: op.at, ...told })
        last.set(op.record, key)
      } else if ('evidence' in set && last.has(op.record)) Object.assign(out.get(last.get(op.record)), told)
    }
  }
  return [...out.values()].sort((a, b) => (a.at < b.at ? -1 : 1))
}

/** Reads `source` and writes what `db` does not have yet. `{ ok, counts, unlinked }`; `unlinked` are the bugs whose quoted case was not found. */
export function takeOver ({ source, db, projectTitle = 'Kybernos', by = BY }) {
  const tables = Object.fromEntries(source.objects().map((o) => [o.key, o]))
  const counts = {}
  const unlinked = []
  const put = (object, values) => {
    const clean = Object.fromEntries(Object.entries(values).filter(([, v]) => !blank(v)))
    const r = db.create(object, clean, by)
    if (!r.ok) throw new Error(object + ' ' + (values.ref ?? values.title) + ': ' + JSON.stringify(r.errors ?? r.message))
    counts[object] = (counts[object] ?? 0) + 1
    return r.record.id
  }
  const known = (object, field) => new Map(db.list(object).map((r) => [r.values[field], r.id]))
  const once = (map, object, key, make) => { if (!map.has(key)) map.set(key, put(object, make())); return map.get(key) }

  const done = db.together(() => {
    const project = known('project', 'title').get(projectTitle) ?? put('project', { title: projectTitle, status: 'in_progress' })
    const versions = known('alm_version', 'title')
    const version = (text) => (blank(text) ? undefined : once(versions, 'alm_version', text, () => ({ title: text, project })))
    const scenarios = known('test_scenario', 'title')
    const runner = tables.scenario.fields.find((f) => f.key === 'runner')

    const cases = known('test_case', 'ref')
    const caseOf = new Map()
    const added = new Set()
    const order = new Map()
    for (const r of source.list('scenario')) {
      const f = reader(tables.scenario, r)
      const ref = f.raw('ref')
      const phase = f.raw('phase')
      const position = (order.get(phase) ?? 0) + 1
      order.set(phase, position)
      if (cases.has(ref)) { caseOf.set(r.id, cases.get(ref)); continue }
      for (const k of ['verdict', 'version_tested', 'evidence', 'runner']) f.drop(k)
      const source_ = f.said('sources')
      f.drop('sources')
      const id = put('test_case', {
        ref, title: f.raw('title'), scenario: phase === undefined ? undefined : once(scenarios, 'test_scenario', phase, () => ({ title: phase, project })), position,
        action: f.raw('action'), expected: f.raw('expected'), proof: f.raw('proof_needed'), condition: f.raw('condition'), priority: f.mapped('priority', PRIORITY), level: f.mapped('tier', LEVEL),
        state: f.mapped('state', CASE_STATE), source: source_, notes: f.rest(f.raw('notes')),
      })
      cases.set(ref, id)
      caseOf.set(r.id, id)
      added.add(id)
    }

    const runs = known('test_run', 'title')
    const results = new Set(db.list('test_result').map((r) => r.values.run + r.values.case))
    const titleOf = new Map(db.list('test_case').map((r) => [r.id, r.values.title]))
    for (const v of verdictsOf(source)) {
      const testCase = caseOf.get(v.record)
      if (testCase === undefined) continue // the scenario was deleted since
      const title = v.day + ' · ' + (v.version ?? '?')
      const run = once(runs, 'test_run', title, () => ({ title, project, version: version(v.version), commits: v.version, status: 'done', started_on: v.day, ended_on: v.day }))
      if (results.has(run + testCase)) continue
      results.add(run + testCase)
      put('test_result', { title: titleOf.get(testCase), run, case: testCase, verdict: v.verdict, evidence: v.evidence, tester: runner?.options.find((o) => o.key === v.tester)?.label ?? v.tester, played_at: v.at })
    }

    const bugs = known('bug', 'ref')
    for (const r of source.list('bug')) {
      const f = reader(tables.bug, r)
      const ref = f.raw('ref')
      if (bugs.has(ref)) continue
      const quoted = r.values.golden_case
      const found = blank(quoted) ? undefined : cases.get(quoted.trim())
      if (found !== undefined) f.drop('golden_case')
      else if (!blank(quoted)) unlinked.push({ ref, quoted })
      put('bug', {
        ref, title: f.raw('title'), project, status: f.mapped('status', BUG_STATUS), severity: f.mapped('severity', PRIORITY), nature: f.mapped('nature', NATURE), seen_in: version(f.raw('version_found')),
        cases: found === undefined ? undefined : [found], summary: f.raw('desc_short'), description: f.raw('description'), evidence: f.raw('evidence'), fix: f.raw('version_fixed'),
        decision: f.mapped('avis', DECISION), decision_note: f.raw('avis_motif'), notes: f.rest(f.raw('notes')),
      })
    }

    const improvements = known('improvement', 'ref')
    for (const r of source.list('improvement')) {
      const f = reader(tables.improvement, r)
      const ref = f.raw('ref')
      if (improvements.has(ref)) continue
      put('improvement', { ref, title: f.raw('finding'), project, area: f.raw('phase'), benefit: f.raw('benefit'), effort: f.raw('effort'), risk: f.raw('risk'), status: f.raw('status'), notes: f.rest(f.raw('notes')) })
    }
    const proposals = known('case_proposal', 'ref')
    for (const r of source.list('case_proposal')) {
      const f = reader(tables.case_proposal, r)
      const ref = f.raw('ref')
      if (proposals.has(ref)) continue
      const target = cases.get(r.values.target_case)
      if (target !== undefined) f.drop('target_case')
      const proposed = f.raw('proposed_case')
      put('case_proposal', { ref, title: String(proposed ?? ref).split('\n')[0].slice(0, 200), kind: f.raw('kind'), case: target, proposed, rationale: f.raw('rationale'), status: f.raw('status'), notes: f.rest() })
    }
    const nameOf = (r) => r.values.title + '|' + (r.values.date ?? '')
    const handoffs = new Set(db.list('handoff').map(nameOf))
    for (const r of source.list('handoff')) {
      if (handoffs.has(nameOf(r))) continue
      put('handoff', Object.fromEntries(['title', 'date', 'status', 'next', 'done', 'remaining', 'evidence', 'constraints'].map((k) => [k, r.values[k]])))
    }
    return { ok: true }
  })
  return done.ok ? { ok: true, counts, unlinked } : done
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dir, id, flag] = process.argv.slice(2)
  const service = makeService({ dir })
  try {
    const source = service.byId(id)
    if (!source.ok) throw new Error('the source cannot be opened: ' + source.message)
    if (flag !== '--write') {
      console.log('Would read:', Object.fromEntries(source.db.objects().map((o) => [o.key, source.db.list(o.key).length])), '\nNothing was written. Add --write to do it.')
    } else {
      const snapshots = pathsOf(dir).snapshots
      const put = installAlm(service, { id: ALM_FIXES, by: BY, snapshots })
      if (!put.ok) throw new Error(put.message)
      const db = service.byId(put.db).db
      console.log('Copy of the base:', snapshot(db, snapshots(put.db), 'before-' + BY))
      const r = takeOver({ source: source.db, db })
      if (!r.ok) throw new Error(r.message)
      const problems = db.verify().problems
      console.log(r.counts, '\nBugs whose case was not found: ' + r.unlinked.length, '\nProblems: ' + problems.length)
      if (problems.length > 0) process.exitCode = 1
    }
  } finally { service.close() }
}
