// Recette continue — compact, read-only status of the latest ALM runs for the right-pane tab.
// It never writes, never trusts a record for an action, and layers the disposable foreground activity over real verdicts.
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isUlid } from '../core/index.mjs'
import { activeIn, runProgress } from './alm.mjs'
import { readActivity } from './alm-live.mjs'

const MAX_RUNS = 8
const MAX_BYTES = 4096
const fail = (error, message) => ({ ok: false, error, ...(message ? { message } : {}) })

function candidateDbs (service) {
  const rows = []
  for (const d of service.list()) {
    if (d.archived !== null && d.archived !== undefined) continue
    const r = service.byId(d.id)
    if (!r.ok || r.db.info().archived !== null || !activeIn(r.db, 'alm')) continue
    let latest = ''
    try { for (const run of r.db.list('test_run')) { const at = run.created?.at || ''; if (at > latest) latest = at } } catch { /* no run table */ }
    rows.push({ id: d.id, db: r.db, fixes: activeIn(r.db, 'alm-fixes'), latest })
  }
  rows.sort((a, b) => Number(b.fixes) - Number(a.fixes) || b.latest.localeCompare(a.latest))
  return rows
}

/** The ALM base the status reads: the one named, or the single active recette base with the most recent run. */
export function recetteDbOf (service, wanted) {
  if (wanted !== undefined && wanted !== null && wanted !== '') {
    if (!isUlid(wanted)) return null
    const r = service.byId(wanted)
    if (!r.ok || !activeIn(r.db, 'alm')) return null
    return { id: wanted, db: r.db, fixes: activeIn(r.db, 'alm-fixes') }
  }
  return candidateDbs(service)[0] || null
}

function packOfPlans (plans) {
  const ids = new Set()
  const titles = new Set()
  for (const p of plans) {
    if (p === null || p === undefined) continue
    const notes = typeof p.values.notes === 'string' ? p.values.notes : ''
    for (const line of notes.split(/\r?\n/)) {
      const t = line.trim()
      if (t.startsWith('recette-pack:')) ids.add(t.slice('recette-pack:'.length))
    }
    if (ids.size > 0 && typeof p.values.title === 'string') titles.add(p.values.title)
  }
  return { ids: [...ids], titles: [...titles] }
}

/** The loop heartbeat, when the file is a small regular file written by this computer. */
function loopState (root, now) {
  if (!root) return null
  try {
    const file = join(root, 'recette', 'loop.json')
    const st = lstatSync(file, { throwIfNoEntry: false })
    if (!st || !st.isFile() || st.size > MAX_BYTES) return null
    const s = JSON.parse(readFileSync(file, 'utf8'))
    if (s?.v !== 1 || !Number.isFinite(s.updatedAt) || !['running', 'sleeping', 'idle'].includes(s.state)) return null
    const interval = Number.isFinite(s.intervalMs) && s.intervalMs > 0 ? s.intervalMs : 60000
    const fresh = s.state === 'running' || now - s.updatedAt <= Math.max(45000, interval * 3)
    return {
      state: fresh ? s.state : 'idle', stale: !fresh, packId: typeof s.packId === 'string' ? s.packId : null,
      nextAt: Number.isFinite(s.nextAt) ? s.nextAt : null, updatedAt: s.updatedAt, intervalMs: interval,
      lastRunId: typeof s.lastRunId === 'string' ? s.lastRunId : null, sandbox: s.sandbox === true,
    }
  } catch { return null }
}

/**
 * Reads the recette status for the right pane: the last recette runs, their live case when the disposable
 * activity file says so, and the loop's heartbeat. No status is inferred from a missing file.
 */
export function readRecetteStatus ({ service, q = {}, root = null, now = Date.now() } = {}) {
  const chosen = recetteDbOf(service, q?.db)
  if (chosen === null) return fail(q?.db ? 'unknown_db' : 'no_module', 'aucune base ALM active pour la recette')
  const { db } = chosen
  const plans = new Map(db.list('test_plan').map((p) => [p.id, p]))
  const packByPlan = new Map()
  for (const [id, p] of plans) { const info = packOfPlans([p]); if (info.ids.length > 0) packByPlan.set(id, info) }
  const runs = []
  const candidates = db.list('test_run')
    .filter((r) => (Array.isArray(r.values.plans) ? r.values.plans : []).some((id) => packByPlan.has(id)))
    .sort((a, b) => String(b.created?.at || b.values.started_on || '').localeCompare(String(a.created?.at || a.values.started_on || '')))
    .slice(0, MAX_RUNS)
  for (const run of candidates) {
    const progress = runProgress(db, run.id, now)
    if (!progress.ok) continue
    const runPlans = (Array.isArray(run.values.plans) ? run.values.plans : []).map((id) => plans.get(id)).filter(Boolean)
    const { ids, titles } = packOfPlans(runPlans)
    let current = null
    if (progress.run.status === 'running' && root) {
      const live = readActivity(root, service, { db: chosen.id, run: run.id }, now)
      if (live.ok && Array.isArray(live.active) && live.active.length > 0) {
        const row = db.get('test_result', live.active[0])
        const c = row ? db.get('test_case', row.values.case) : null
        if (row && c) current = { resultId: row.id, caseId: c.id, ref: typeof c.values.ref === 'string' ? c.values.ref : null, title: c.values.title || '' }
      }
    }
    runs.push({
      id: run.id, title: run.values.title || '', status: progress.run.status, packIds: ids, packTitles: titles,
      environment: run.values.environment || null, commits: run.values.commits || null,
      startedOn: run.values.started_on || null, endedOn: run.values.ended_on || null, createdAt: run.created?.at || null,
      count: progress.count, current, bugs: progress.bugs || { found: 0, fixed: 0 },
    })
  }
  let dbName = ''
  try { dbName = db.info().name || '' } catch { /* display only */ }
  const loop = loopState(root, now)
  if (loop !== null && loop.packId) {
    const fromRuns = runs.find((r) => r.packIds.includes(loop.packId))
    loop.packTitle = fromRuns?.packTitles?.[0] || loop.packId
  }
  return { ok: true, db: chosen.id, dbName, updatedAt: new Date(now).toISOString(), loop, runs }
}
