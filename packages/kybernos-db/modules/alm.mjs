// The ALM module (application lifecycle): alm.json holds the versions, milestones, test cases, test runs, results and bugs of a project; alm-fixes.json adds the fix campaigns, their
// worktrees and the deliveries, for a project whose code is connected. An outside app is tested with the first one alone.
//
// Three rules keep several agents from doing the same work twice, and they live here because a table cannot ask them:
//   a run copies each case once and reuses original results for the same version, platform, environment and commits. A case is played again when it
//     was blocked, when the case has changed since, when a bug it verifies has just been fixed, or when the person asks for it;
//   work is reserved before it starts: a scenario inside a run, or a campaign with its bugs. A reservation has an end, after which the work is free again;
//   a bug always has a linked scenario: on every create or update, when no case of the bug leads to a live scenario, one is created (with a test case when none is linked yet)
//     and added to the bug's cases (`modules/alm-rules.mjs`, asked by the store after each write).
//
// The status of a bug follows its campaign and its results. A write is all or nothing.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isUlid } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { installModule, languageOfDb } from './engine.mjs'
import { upgradeModule } from './module-upgrade.mjs'
import { projectTasksDoor } from './project-tasks.mjs'
import { projectsDoor } from './projects.mjs'
import { validateModule } from './spec.mjs'

export const ALM = 'alm'
export const ALM_FIXES = 'alm-fixes'
/** The two parts of the ALM, in the order they are put in the base. */
export const ALM_MODULES = Object.freeze([ALM, ALM_FIXES])
export const VERDICTS = Object.freeze(['passed', 'failed', 'blocked'])
export const CAMPAIGN_STATES = Object.freeze(['in_progress', 'fixed', 'to_verify', 'released', 'stopped'])
const HOLD_HOURS = 2
const HOLD_HOURS_MAX = 24
const HERE = dirname(fileURLToPath(import.meta.url))
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const live = (r) => r !== null && r.deleted === null
const blank = (v) => v === undefined || v === null || v === ''
const hasEvidence = (v) => typeof v === 'string' && /[^\s\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(v)
const isoOf = (now) => new Date(now).toISOString()
const list = (v) => (Array.isArray(v) ? v : [])

/** A manifest as shipped, raw. */
export const almManifest = (id = ALM) => JSON.parse(readFileSync(join(HERE, id + '.json'), 'utf8'))
export const activeIn = (db, id) => db.modules().some((m) => m.id === id && m.state === 'active')

/** Puts `alm` (and `alm-fixes` when asked for by that id) in the business base, with the modules it needs: `{ ok: true, db, installed: [ids] }`. Asked again, it changes nothing. */
export function installAlm (service, { id = ALM, lang = 'en', by = 'person', snapshots }) {
  if (!ALM_MODULES.includes(id)) return no('unknown_module', 'no shipped module "' + String(id) + '"')
  const p = projectsDoor(service).link({ lang, by })
  if (!p.ok) return no(p.error, p.message)
  const db = service.byId(p.db).db
  const installed = []
  let upgraded = null
  if (id === ALM_FIXES) {
    const t = projectTasksDoor(service).link({ by })
    if (!t.ok) return no(t.error, t.message)
  }
  for (const want of id === ALM ? [ALM] : ALM_MODULES) {
    if (activeIn(db, want)) {
      if (want === ALM) {
        const u = upgradeModule({ db, manifest: almManifest(ALM), snapshots: snapshots?.(p.db), by })
        if (!u.ok) return no(u.code || 'failed', u.message)
        if (u.upgraded) upgraded = u.upgraded
      }
      continue
    }
    const known = db.modules().some((m) => m.id === want)
    const v = validateModule(almManifest(want), known ? [] : db.objects({ all: true }), { lang: languageOfDb(db) })
    if (!known && !v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
    const r = installModule({ db, module: known ? { id: want } : v.resolved, source: 'shipped', by, snapshots: snapshots(p.db) })
    if (!r.ok) return r
    installed.push(want)
  }
  return { ok: true, db: p.db, installed, ...(upgraded ? { upgraded } : {}) }
}

/** The refusal when this base has no ALM, or null. */
const without = (db, id = ALM) => (activeIn(db, id) ? null : no('no_module', 'this base has no active module "' + id + '": turn it on with module_turn'))
const pick = (db, object, id) => { const r = isUlid(id) ? db.get(object, id) : null; return live(r) ? r : null }
const linked = (db, object, id, from, field) => db.list(from).filter((r) => (Array.isArray(r.values[field]) ? r.values[field].includes(id) : r.values[field] === id))
const resultsOf = (db, run) => linked(db, 'test_run', run, 'test_result', 'run')
/** Makes several writes one: the first refusal takes everything back. */
class Refused extends Error { constructor (r) { super(r.message); this.refusal = r } }
const must = (r) => { if (!r.ok) throw new Refused(r); return r }
const whole = (db, fn) => db.together(() => { try { return { ok: true, ...fn() } } catch (e) { if (e instanceof Refused) return no(e.refusal.code, e.refusal.message); throw e } })

// ── a run ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The cases of a run, each once: those of the scenarios of its plans in their order, then the extra ones. Only ready cases made for the platform are played; the others are counted. */
function casesOf (db, plans, extra, platform) {
  const cases = db.list('test_case')
  const byId = new Map(cases.map((c) => [c.id, c]))
  const order = (a, b) => (a.values.position ?? Infinity) - (b.values.position ?? Infinity) || (a.id < b.id ? -1 : 1)
  const wanted = new Map()
  for (const p of plans) {
    for (const s of list(p.values.scenarios)) for (const c of cases.filter((x) => x.values.scenario === s).sort(order)) wanted.set(c.id, c)
    for (const id of list(p.values.cases)) if (byId.has(id)) wanted.set(id, byId.get(id))
  }
  for (const id of extra) if (byId.has(id)) wanted.set(id, byId.get(id))
  const left = { not_ready: 0, other_platform: 0 }
  const kept = [...wanted.values()].filter((c) => {
    if (!blank(c.values.state) && c.values.state !== 'ready') { left.not_ready += 1; return false }
    if (!blank(platform) && list(c.values.platforms).length > 0 && !c.values.platforms.includes(platform)) { left.other_platform += 1; return false }
    return true
  })
  return { kept, left }
}

/** Compare stored fields, not raw inputs. Missing metadata matches only missing metadata. */
function heldResults (db, scope) {
  const fields = ['version', 'platform', 'environment', 'commits']
  const runs = new Set(db.list('test_run').filter(r => fields.every(k => (r.values[k] ?? null) === (scope[k] ?? null))).map(r => r.id))
  const fixed = new Set(db.list('bug').filter((b) => b.values.status === 'to_verify').flatMap((b) => list(b.values.cases)))
  const last = new Map()
  for (const r of db.list('test_result')) {
    // Historical copies may predate scope checks. Only the original execution is evidence.
    if (!runs.has(r.values.run) || !blank(r.values.reused_from) || blank(r.values.played_at) || !VERDICTS.includes(r.values.verdict)) continue
    const before = last.get(r.values.case)
    // A missing proof at the latest timestamp must not expose an older (or tied) success.
    if (before === undefined || before.values.played_at < r.values.played_at ||
        (before.values.played_at === r.values.played_at && !hasEvidence(r.values.evidence))) last.set(r.values.case, r)
  }
  for (const [id, r] of last) {
    const changed = () => db.journal({ object: 'test_case', record: id, newest: true, limit: 50 }).some((op) => op.kind === 'update' && op.at > r.values.played_at)
    if (!hasEvidence(r.values.evidence) || r.values.verdict === 'blocked' || fixed.has(id) || changed()) last.delete(id)
  }
  return last
}

/**
 * Starts a run: `{ title, version, plans?, cases?, platform?, environment?, commits?, again? }`, ids everywhere. `again: true` plays every case, even one already played in this version.
 * Answers `{ ok, run, cases, to_play, reused, left_out }`.
 */
export function startRun (db, given, by, sign, now = Date.now()) {
  const missing = without(db)
  if (missing) return missing
  return whole(db, () => {
    const version = pick(db, 'alm_version', given.version)
    if (version === null) return no('version', 'a run tests one version: give the id of a live version')
    const plans = list(given.plans).map((id) => pick(db, 'test_plan', id))
    if (plans.includes(null)) return no('plan', 'one of the plans does not exist')
    const extra = list(given.cases)
    if (extra.some((id) => pick(db, 'test_case', id) === null)) return no('case', 'one of the cases does not exist')
    const { kept, left } = casesOf(db, plans, extra, given.platform)
    if (kept.length === 0) return no('empty', 'no case is ready to play in these plans', { left_out: left })
    const knownAgent = ['kaby', 'recette-continue', 'kpm']
    const agentFrom = value => (typeof value === 'string' && knownAgent.includes(value.trim()) ? value.trim() : '')
    const defaultAgent = by === 'agent' ? 'kaby' : by === 'recette-continue' ? 'recette-continue' : by === 'kpm-to-alm' ? 'kpm' : ''
    const agent = agentFrom(given.agent) || defaultAgent
    const model = typeof given.model === 'string' && given.model.trim() ? given.model.trim().slice(0, 120) : ''
    const cost = given.cost === undefined || given.cost === null ? '' : String(given.cost).trim().slice(0, 60)
    const run = must(db.create('test_run', {
      title: given.title, project: version.values.project ?? undefined, version: version.id, plans: plans.map((p) => p.id), platform: given.platform, environment: given.environment,
      commits: given.commits, status: 'running', started_on: isoOf(now).slice(0, 10),
      ...(agent ? { agent } : {}), ...(model ? { model } : {}), ...(cost ? { cost } : {}),
    }, by, sign)).record
    const held = given.again === true ? new Map() : heldResults(db, run.values)
    let reused = 0
    for (const c of kept) {
      const h = held.get(c.id)
      const base = { title: c.values.title, run: run.id, case: c.id }
      if (h === undefined) { must(db.create('test_result', { ...base, verdict: 'not_run' }, by, sign)); continue }
      const v = h.values
      reused += 1
      must(db.create('test_result', { ...base, verdict: v.verdict, evidence: v.evidence ?? undefined, tester: v.tester ?? undefined, played_at: v.played_at, bugs: list(v.bugs), reused_from: v.run }, by, sign))
    }
    closeIfDone(db, run.id, by, sign, now)
    return { run: run.id, cases: kept.length, to_play: kept.length - reused, reused, left_out: left }
  })
}

// A legacy pass without evidence needs another execution. Never hide a failure or a block.
const needsReplay = v => v.verdict === 'passed' && !hasEvidence(v.evidence)
const pending = v => (v.verdict ?? 'not_run') === 'not_run' || needsReplay(v)

function closeIfDone (db, run, by, sign, now) {
  if (db.get('test_run', run).values.status !== 'running' || resultsOf(db, run).some((r) => pending(r.values))) return false
  must(db.update('test_run', run, { status: 'done', ended_on: isoOf(now).slice(0, 10) }, by, sign))
  return true
}

/** Where a run stands: how many cases passed, failed, were blocked or taken over, the bugs it found, who is on what, and the scenarios nobody has reserved. */
export function runProgress (db, id, now = Date.now()) {
  const missing = without(db)
  if (missing) return missing
  const run = pick(db, 'test_run', id)
  if (run === null) return no('run', 'no such test run')
  const count = { total: 0, passed: 0, failed: 0, blocked: 0, not_run: 0, reused: 0 }
  const scenarios = new Map()
  let status = run.values.status
  for (const r of resultsOf(db, run.id)) {
    const v = r.values
    count.total += 1
    if (!pending(v)) {
      count[v.verdict] += 1
      if (!blank(v.reused_from)) count.reused += 1
      continue
    }
    count.not_run += 1
    if (status === 'done' && needsReplay(v)) status = 'running'
    const c = db.get('test_case', v.case)
    const key = c === null ? null : c.values.scenario
    const s = scenarios.get(key) ?? { scenario: key, title: key === null ? null : db.get('test_scenario', key)?.values.title ?? null, to_play: 0, reserved_by: null, until: null }
    s.to_play += 1
    if (heldNow(v, now)) { s.reserved_by = v.claimed_by; s.until = v.claimed_until }
    scenarios.set(key, s)
  }
  const bugs = linked(db, 'test_run', run.id, 'bug', 'found_in')
  const fixed = bugs.filter((b) => ['fixed', 'to_verify', 'verified', 'released'].includes(b.values.status)).length
  return { ok: true, run: { id: run.id, title: run.values.title, status }, count, bugs: { found: bugs.length, fixed }, scenarios: [...scenarios.values()] }
}

// ── reservations ─────────────────────────────────────────────────────────────────────────────────────────────

const heldNow = (v, now) => !blank(v.claimed_by) && !blank(v.claimed_until) && Date.parse(v.claimed_until) > now
const FREE = { claimed_by: null, claimed_from: null, claimed_until: null }

/**
 * Reserves work for `who`: `{ run, scenario }` (the cases still to play; `scenario: null` for those without one) or `{ campaign }`. `release: true` gives it back.
 * Refused with `reserved` and the name of who has it. Reserving again what one already has makes it last longer.
 */
export function claim (db, given, who, by, sign, now = Date.now()) {
  const missing = without(db, given.campaign === undefined ? ALM : ALM_FIXES)
  if (missing) return missing
  const hours = given.hours === undefined ? HOLD_HOURS : given.hours
  if (!(Number.isFinite(hours) && hours > 0 && hours <= HOLD_HOURS_MAX)) return no('hours', 'a reservation lasts up to ' + HOLD_HOURS_MAX + ' hours')
  // Read ownership under the same write lock as the update, including releases.
  return whole(db, () => {
    let object = 'fix_campaign'
    let rows
    if (given.campaign !== undefined) {
      const c = pick(db, 'fix_campaign', given.campaign)
      if (c === null) return no('campaign', 'no such campaign')
      rows = [c]
    } else {
      if (pick(db, 'test_run', given.run) === null) return no('run', 'no such test run')
      object = 'test_result'
      rows = resultsOf(db, given.run).filter((r) => pending(r.values) && (db.get('test_case', r.values.case)?.values.scenario ?? null) === (given.scenario ?? null))
      if (rows.length === 0) return no('nothing', 'nothing is left to play there')
    }
    const other = rows.find((r) => heldNow(r.values, now) && r.values.claimed_by !== who)
    if (other !== undefined) return no('reserved', 'reserved by ' + other.values.claimed_by + ' until ' + other.values.claimed_until, { reserved_by: other.values.claimed_by, until: other.values.claimed_until })
    const until = isoOf(now + hours * 3600000)
    for (const r of rows) must(db.update(object, r.id, given.release === true ? FREE : { claimed_by: who, claimed_from: heldNow(r.values, now) ? r.values.claimed_from : isoOf(now), claimed_until: until }, by, sign))
    return given.release === true ? { released: rows.length } : { reserved: rows.length, until, items: rows.slice(0, 100).map((r) => ({ id: r.id, title: r.values.title, ...(object === 'test_result' ? { case: r.values.case } : {}) })) }
  })
}

// ── a verdict ────────────────────────────────────────────────────────────────────────────────────────────────

const OPEN = ['open', 'in_fix', 'fixed', 'reopened']

/**
 * The verdict of one case of a run: `{ result, verdict, evidence, bugs? }`. A failure is added to the open bugs that already cover the case, and reopens one that was said fixed; a bug to
 * verify whose cases all pass in this run becomes verified. A failure no bug covers says so (`needs_bug`).
 */
export function recordResult (db, given, who, by, sign, now = Date.now()) {
  const missing = without(db)
  if (missing) return missing
  return whole(db, () => {
    const row = pick(db, 'test_result', given.result)
    if (row === null) return no('result', 'no such result')
    if (!VERDICTS.includes(given.verdict)) return no('verdict', 'a verdict is one of ' + VERDICTS.join(', '))
    if (!hasEvidence(given.evidence)) return no('evidence', 'a verdict needs its evidence: what was seen, or what blocks')
    if (heldNow(row.values, now) && row.values.claimed_by !== who) return no('reserved', 'reserved by ' + row.values.claimed_by + ' until ' + row.values.claimed_until)
    const named = list(given.bugs)
    if (named.some((id) => pick(db, 'bug', id) === null)) return no('bug', 'one of the bugs does not exist')
    const covering = db.list('bug').filter((b) => named.includes(b.id) || list(b.values.cases).includes(row.values.case))
    const reopened = []
    const verified = []
    let bugs = named
    if (given.verdict === 'failed') {
      for (const b of covering.filter((x) => ['to_verify', 'verified', 'released'].includes(x.values.status))) {
        must(db.update('bug', b.id, { status: 'reopened', ...(findObject(db.objects(), 'bug').fields.some((f) => f.key === 'campaign') ? { campaign: null } : {}) }, by, sign))
        reopened.push(b.id)
      }
      bugs = [...new Set([...named, ...covering.filter((b) => OPEN.includes(b.values.status)).map((b) => b.id), ...reopened])]
    }
    must(db.update('test_result', row.id, { verdict: given.verdict, evidence: given.evidence, tester: who, played_at: isoOf(now), bugs, reused_from: null, ...FREE }, by, sign))
    if (given.verdict === 'passed') {
      const results = resultsOf(db, row.values.run)
      for (const b of covering.filter((x) => x.values.status === 'to_verify')) {
        const cases = list(b.values.cases)
        // a result taken over from before the fix proves nothing
        if (cases.length === 0 || !cases.every((c) => results.some((r) => r.values.case === c && r.values.verdict === 'passed' && blank(r.values.reused_from) && hasEvidence(r.values.evidence)))) continue
        must(db.update('bug', b.id, { status: 'verified' }, by, sign))
        verified.push(b.id)
      }
    }
    const finished = closeIfDone(db, row.values.run, by, sign, now)
    return { result: row.id, verdict: given.verdict, bugs, reopened, verified, finished, ...(given.verdict === 'failed' && bugs.length === 0 ? { needs_bug: true } : {}) }
  })
}

// ── a fix campaign ───────────────────────────────────────────────────────────────────────────────────────────

const CLOSED = ['released', 'stopped']
const STATUS_OF_BUG = { in_progress: 'in_fix', fixed: 'fixed', to_verify: 'to_verify' }

/** Opens a campaign: `{ title, version, bugs }`. A bug is in one open campaign at most, waits for no person's opinion, and its project is not an outside app. */
export function openCampaign (db, given, who, by, sign, now = Date.now()) {
  const missing = without(db, ALM_FIXES)
  if (missing) return missing
  return whole(db, () => {
    const version = pick(db, 'alm_version', given.version)
    if (version === null) return no('version', 'a campaign aims at one version: give the id of a live version')
    const project = pick(db, 'project', version.values.project)
    if (project !== null && project.values.code_source === 'external') return no('external', 'this project is an outside app: its bugs are sent to its maker, not fixed here')
    const bugs = [...new Set(list(given.bugs))].map((id) => pick(db, 'bug', id))
    if (bugs.length === 0 || bugs.includes(null)) return no('bugs', 'give the ids of the bugs to fix')
    for (const b of bugs) {
      const c = pick(db, 'fix_campaign', b.values.campaign)
      if (c !== null && !CLOSED.includes(c.values.status)) return no('taken', '"' + b.values.title + '" is already in the campaign "' + c.values.title + '"', { bug: b.id, campaign: c.id })
      if (!['open', 'reopened', 'in_fix'].includes(b.values.status)) return no('not_open', '"' + b.values.title + '" is not open', { bug: b.id })
      if (['waiting', 'refused'].includes(b.values.decision)) return no('decision', '"' + b.values.title + '" waits for a person, or was refused', { bug: b.id })
    }
    const c = must(db.create('fix_campaign', { title: given.title, project: version.values.project ?? undefined, version: version.id, status: 'in_progress', claimed_by: who, claimed_from: isoOf(now), claimed_until: isoOf(now + HOLD_HOURS * 3600000) }, by, sign)).record
    for (const b of bugs) must(db.update('bug', b.id, { campaign: c.id, status: 'in_fix' }, by, sign))
    return { campaign: c.id, bugs: bugs.length }
  })
}

/**
 * Moves a campaign and its bugs with it: `{ campaign, status, fix? }`. `fixed` needs the commits (`fix`); `to_verify` says it is merged and installed for testing; `released` needs every bug
 * verified; `stopped` gives the bugs that are not fixed back.
 */
export function moveCampaign (db, given, who, by, sign, now = Date.now()) {
  const missing = without(db, ALM_FIXES)
  if (missing) return missing
  return whole(db, () => {
    const c = pick(db, 'fix_campaign', given.campaign)
    if (c === null) return no('campaign', 'no such campaign')
    if (!CAMPAIGN_STATES.includes(given.status)) return no('status', 'a campaign goes to one of ' + CAMPAIGN_STATES.join(', '))
    if (heldNow(c.values, now) && c.values.claimed_by !== who) return no('reserved', 'reserved by ' + c.values.claimed_by + ' until ' + c.values.claimed_until)
    if (given.status === 'fixed' && blank(given.fix)) return no('fix', 'say which commits fix it')
    const bugs = linked(db, 'fix_campaign', c.id, 'bug', 'campaign')
    const left = bugs.filter((b) => !['verified', 'released', 'duplicate', 'not_reproducible'].includes(b.values.status))
    if (given.status === 'released' && left.length > 0) return no('not_verified', left.length + ' bugs are not verified yet', { bugs: left.map((b) => b.id) })
    for (const b of bugs) {
      const next = given.status === 'released' ? (b.values.status === 'verified' ? 'released' : null)
        : ['verified', 'released', 'duplicate', 'not_reproducible'].includes(b.values.status) ? null
          : given.status === 'stopped' ? 'open' : STATUS_OF_BUG[given.status]
      if (next !== null) must(db.update('bug', b.id, { status: next, ...(given.status === 'stopped' ? { campaign: null } : {}), ...(blank(given.fix) ? {} : { fix: given.fix }) }, by, sign))
    }
    must(db.update('fix_campaign', c.id, { status: given.status, ...(CLOSED.includes(given.status) ? FREE : {}) }, by, sign))
    return { campaign: c.id, status: given.status, bugs: bugs.length }
  })
}
