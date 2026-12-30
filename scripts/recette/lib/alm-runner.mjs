// Recette continue — creates ALM plans/cases from repository packs, starts isolated runs and records verdicts with evidence.
// Only a script named by a repository pack runs. No command, model or URL is taken from an ALM record.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'
import { claim, recordResult, runProgress, startRun } from '../../../packages/kybernos-db/modules/alm.mjs'
import { withActivity } from '../../../packages/kybernos-db/modules/alm-live.mjs'
import { CASE_SOURCE, PACK_MARK, labelOf, scenarioTitle } from './packs.mjs'

const execFileAsync = promisify(execFile)
export const ALM_ACTOR = 'recette-continue'
const MAX_LOG = 4 * 1024 * 1024
const must = (r, what) => { if (!r || r.ok !== true) throw new Error('ALM ' + what + ': ' + (r?.error || 'refused') + (r?.message ? ' — ' + r.message : '')); return r }
const fr = (v) => labelOf(v, 'fr')
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Makes sure the scenario, its ready cases and their plan exist in ALM, without hijacking a foreign case that shares a ref. */
export function ensurePack (db, pack, { actor = ALM_ACTOR, projectId = null } = {}) {
  const title = fr(pack.title)
  const sTitle = scenarioTitle(pack.id)
  const sFields = { title: sTitle, description: 'Recette continue · ' + title, ...(projectId ? { project: projectId } : {}) }
  let scenario = db.list('test_scenario').find((r) => r.values.title === sTitle)
  if (scenario === undefined) scenario = must(db.create('test_scenario', sFields, actor), 'scenario').record
  else if (!same(scenario.values.description, sFields.description)) must(db.update('test_scenario', scenario.id, { description: sFields.description }, actor), 'scenario update')

  const caseIds = new Map()
  for (const c of pack.cases) {
    const fields = {
      title: fr(c.title), ref: c.ref, scenario: scenario.id, position: c.position,
      action: 'Exécuter ' + c.script + ' (' + c.runtime + ')', expected: fr(c.title),
      proof: 'Sortie exit 0 de ' + c.script, priority: c.severity, level: c.level, state: 'ready', platforms: ['desktop'],
      source: CASE_SOURCE, notes: 'script:' + c.script + ';runtime:' + c.runtime + ';timeoutSec:' + c.timeoutSec,
    }
    const existing = db.list('test_case').find((r) => r.values.ref === c.ref)
    if (existing !== undefined) {
      if (existing.values.source !== CASE_SOURCE) throw new Error('ALM case ref collision: ' + c.ref + ' already belongs to another source')
      const changed = Object.keys(fields).filter((k) => !same(existing.values[k], fields[k]))
      if (changed.length > 0) must(db.update('test_case', existing.id, Object.fromEntries(changed.map((k) => [k, fields[k]])), actor), 'case update')
      caseIds.set(c.ref, existing.id)
    } else {
      const made = must(db.create('test_case', fields, actor), 'case').record
      caseIds.set(c.ref, made.id)
    }
  }

  const notes = PACK_MARK + pack.id
  const planFields = { title, scenarios: [scenario.id], notes, ...(projectId ? { project: projectId } : {}) }
  let plan = db.list('test_plan').find((r) => typeof r.values.notes === 'string' && r.values.notes.split(/\r?\n/).some((l) => l.trim() === notes))
  if (plan === undefined) plan = must(db.create('test_plan', planFields, actor), 'plan').record
  else {
    const changed = ['title', 'scenarios', 'project'].filter((k) => !same(plan.values[k], planFields[k]))
    if (changed.length > 0) must(db.update('test_plan', plan.id, Object.fromEntries(changed.map((k) => [k, planFields[k]])), actor), 'plan update')
  }
  return { scenarioId: scenario.id, planId: plan.id, caseIds }
}

/** One ALM version per commit tested by the recette. */
export function ensureRecetteVersion (db, commit, { actor = ALM_ACTOR, projectId = null } = {}) {
  if (typeof commit !== 'string' || !/^[0-9a-f]{7,40}$/.test(commit)) throw new Error('recette: a git commit is required')
  const title = 'recette@' + commit.slice(0, 12)
  let version = db.list('alm_version').find((r) => r.values.title === title)
  if (version === undefined) version = must(db.create('alm_version', { title, status: 'planned', ...(projectId ? { project: projectId } : {}) }, actor), 'version').record
  return version.id
}

/** Starts one run for a pack on the given commit. `again: true` plays every case, never reusing an earlier pass. */
export function startPackRun (db, { pack, commit, environment = 'local-isolated', actor = ALM_ACTOR, projectId = null, again = true }) {
  const ensured = ensurePack(db, pack, { actor, projectId })
  const versionId = ensureRecetteVersion(db, commit, { actor, projectId })
  const started = must(startRun(db, {
    title: fr(pack.title) + ' · ' + commit.slice(0, 7), version: versionId, plans: [ensured.planId], platform: 'desktop', environment, commits: commit, again,
  }, actor), 'start run')
  return { ...ensured, runId: started.run, versionId, cases: started.cases, toPlay: started.to_play, reused: started.reused, leftOut: started.left_out }
}

function findBugForCase (db, caseId) {
  return db.list('bug').find((b) => Array.isArray(b.values.cases) && b.values.cases.includes(caseId) && !['duplicate', 'not_reproducible'].includes(b.values.status)) || null
}

async function executeCase (repo, c) {
  const child = mkdtempSync(join(tmpdir(), 'kybernos-recette-case-'))
  try {
    const env = { PATH: process.env.PATH, HOME: child, TMPDIR: child, DSH_HOME: join(child, 'profile'), NO_COLOR: '1', CI: '1', LANG: process.env.LANG || 'C.UTF-8' }
    try {
      const r = await execFileAsync(process.execPath, [c.script], { cwd: repo, env, timeout: c.timeoutSec * 1000, maxBuffer: MAX_LOG, killSignal: 'SIGKILL' })
      return { verdict: 'passed', note: 'exit 0', log: String(r.stdout || '') + String(r.stderr || '') }
    } catch (e) {
      const log = String(e.stdout || '') + String(e.stderr || '')
      if (e.killed || typeof e.code !== 'number') {
        const why = e.killed ? 'timeout after ' + c.timeoutSec + 's' : 'launch failed: ' + String(e.code || e.signal || 'unknown')
        return { verdict: 'blocked', note: why, log }
      }
      return { verdict: 'failed', note: 'exit ' + e.code, log }
    }
  } finally { try { rmSync(child, { recursive: true, force: true }) } catch { /* sweep later */ } }
}

/**
 * Plays one started run and records every verdict. On failure an ALM bug is opened (or the existing one is reused);
 * the bug rule of ALM links its scenario. Evidence is the script, commit, exit code and SHA-256 of the local log.
 */
export async function playPackRun (db, dbId, root, { runId, scenarioId, versionId, caseIds, pack, repo, commit, artifactsDir, projectId = null, actor = ALM_ACTOR, onEvent = () => {}, guard }) {
  const progress = must(runProgress(db, runId), 'progress')
  if (progress.count.not_run === 0) return { runId, results: [], progress: progress.count }
  const reserved = must(claim(db, { run: runId, scenario: scenarioId, hours: 2 }, actor, 'agent'), 'claim')
  const byCase = new Map(pack.cases.map((c, i) => [caseIds.get(c.ref), { c, position: i }]))
  const items = reserved.items.map((it) => ({ ...it, ...(byCase.get(it.case) || {}) })).filter((it) => it.c !== undefined).sort((a, b) => a.position - b.position)
  const dir = join(artifactsDir, runId)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const results = []
  for (const it of items) {
    guard?.check()
    const c = it.c
    const row = db.get('test_result', it.id)
    if (row === null) throw new Error('recette: result row disappeared ' + it.id)
    onEvent({ type: 'case-start', runId, ref: c.ref, title: fr(c.title) })
    const out = await withActivity(root, { db: dbId, run: runId, commits: commit, result: row.id, rev: row.rev }, () => executeCase(repo, c))
    // A script may catch TERM and return an ordinary exit code. Never publish that as a verdict.
    guard?.check()
    const logPath = join(dir, c.ref + '.log')
    const text = 'case: ' + c.ref + '\nscript: ' + c.script + '\ncommit: ' + commit + '\nverdict: ' + out.verdict + '\nnote: ' + out.note + '\n\n' + out.log
    writeFileSync(logPath, text, { mode: 0o600 })
    const hash = createHash('sha256').update(text).digest('hex')
    const evidence = c.script + ' · ' + commit + ' · ' + out.note + ' · sha256:' + hash + ' · log: ' + relative(root, logPath)
    let bugId = null
    const publish = () => {
      guard?.publish()
      if (out.verdict === 'failed') {
        const existing = findBugForCase(db, it.case)
        if (existing !== null) bugId = existing.id
        else {
          const bug = must(db.create('bug', {
            title: '[' + c.ref + '] ' + fr(c.title), ref: c.ref, status: 'open', severity: c.severity, nature: 'technical',
            seen_in: versionId, found_in: runId, cases: [it.case],
            summary: 'Le cas ' + c.ref + ' a échoué (' + out.note + ').',
            description: 'Script : ' + c.script + '. Preuve : ' + evidence,
            evidence, ...(projectId ? { project: projectId } : {}),
          }, actor), 'bug').record
          bugId = bug.id
        }
      }
      const recorded = recordResult(db, { result: it.id, verdict: out.verdict, evidence, ...(bugId === null ? {} : { bugs: [bugId] }) }, actor, 'agent')
      // Re-sample just before commit. Roll back bug creation, verification and the verdict together.
      guard?.publish()
      return recorded
    }
    const verdict = must(guard ? db.together(publish) : publish(), 'record result')
    const result = { ref: c.ref, caseId: it.case, resultId: it.id, verdict: out.verdict, note: out.note, evidence, bugId: bugId || verdict.bugs?.[0] || null, verified: verdict.verified || [], reopened: verdict.reopened || [], logPath, sha256: hash }
    results.push(result)
    onEvent({ type: 'case-end', runId, ...result })
  }
  return { runId, results, progress: must(runProgress(db, runId), 'progress').count }
}

/** Ensure pack + version, start the run, play every case and return the final counts. */
export async function runPack ({ db, dbId, root, repo, pack, commit, environment = 'local-isolated', actor = ALM_ACTOR, projectId = null, again = true, recetteDir, onEvent = () => {}, guard }) {
  guard?.check()
  const started = startPackRun(db, { pack, commit, environment, actor, projectId, again })
  guard?.started(dbId, started.runId)
  const artifactsDir = join(recetteDir || join(root, 'recette'), 'runs')
  const played = await playPackRun(db, dbId, root, { ...started, pack, repo, commit, artifactsDir, projectId, actor, onEvent, guard })
  const progress = must(runProgress(db, started.runId), 'progress')
  return { ...started, results: played.results, progress: progress.count, runStatus: progress.run.status, bugs: progress.bugs }
}
