// Recette continue — the change journal: git commits of the repository and ALM facts (last plays, fixed and open bugs).
import { execFileSync } from 'node:child_process'

const MAX_BUFFER = 32 * 1024 * 1024
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim()

/** Product commits since `sinceMs`, newest first, each with the files it touched. The recette's own files are left out. */
export function gitChanges (repo, { sinceMs = Date.now() - 14 * 24 * 3600 * 1000, now = Date.now() } = {}) {
  const since = new Date(Math.min(sinceMs, now)).toISOString()
  let out = ''
  try {
    out = execFileSync('git', ['-C', repo, 'log', '--since=' + since, '--name-only', '--pretty=format:@@%H|%cI|%s', '--', '.', ':(exclude)scripts/recette', ':(exclude)docs/recette'], { encoding: 'utf8', maxBuffer: MAX_BUFFER, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch { return [] }
  const commits = []
  let cur = null
  for (const raw of out.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') continue
    if (line.startsWith('@@')) {
      const [sha, date, ...rest] = line.slice(2).split('|')
      const t = Date.parse(date)
      cur = { sha: clean(sha), date: Number.isFinite(t) ? new Date(t).toISOString() : null, subject: clean(rest.join('|')).slice(0, 160), files: [] }
      commits.push(cur)
      continue
    }
    if (cur !== null && !cur.files.includes(line) && cur.files.length < 200) cur.files.push(line)
  }
  return commits.filter((c) => c.sha.length >= 7 && c.date !== null)
}

/** Last play per pack, number of plays, and the fixed / open bugs covering a pack's cases, read from ALM. */
export function readAlmHistory (db, packs) {
  const packByRef = new Map()
  for (const pack of packs) for (const c of pack.cases) packByRef.set(c.ref, pack.id)
  const refByCase = new Map()
  for (const row of db.list('test_case')) {
    const ref = row.values.ref
    if (typeof ref === 'string' && packByRef.has(ref)) refByCase.set(row.id, ref)
  }
  const lastMs = {}
  const playsByPackRun = new Map()
  const results = db.list('test_result')
  // Keep the evidence, but an interrupted pack has not satisfied its due date.
  const interrupted = new Set(results.filter(r => r.values.verdict === 'blocked' && r.values.evidence?.startsWith('idle-interrupted:')).map(r => r.values.run))
  for (const row of results) {
    if (interrupted.has(row.values.run)) continue
    const ref = refByCase.get(row.values.case)
    const at = Date.parse(row.values.played_at || '')
    if (ref === undefined || !Number.isFinite(at)) continue
    const packId = packByRef.get(ref)
    if (lastMs[packId] === undefined || at > lastMs[packId]) lastMs[packId] = at
    const key = packId + '\u0000' + row.values.run
    if (!playsByPackRun.has(key)) playsByPackRun.set(key, true)
  }
  const playCount = {}
  for (const key of playsByPackRun.keys()) { const packId = key.split('\u0000')[0]; playCount[packId] = (playCount[packId] || 0) + 1 }
  const fixedBugs = []
  const openBugs = []
  for (const row of db.list('bug')) {
    const refs = (Array.isArray(row.values.cases) ? row.values.cases : []).map((id) => refByCase.get(id)).filter(Boolean)
    if (refs.length === 0) continue
    const status = row.values.status
    const at = row.modified?.at || row.created?.at || null
    if (['fixed', 'to_verify', 'verified', 'released'].includes(status)) fixedBugs.push({ id: row.id, ref: row.values.ref || null, at, refs })
    if (['open', 'in_fix', 'reopened'].includes(status)) openBugs.push({ id: row.id, ref: row.values.ref || null, at, refs })
  }
  const lastPlayed = {}
  for (const [packId, ms] of Object.entries(lastMs)) lastPlayed[packId] = new Date(ms).toISOString()
  return { lastPlayed, playCount, fixedBugs, openBugs }
}
