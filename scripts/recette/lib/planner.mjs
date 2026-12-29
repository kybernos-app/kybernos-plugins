// Recette continue — deterministic ranking of packs.
// One planner serves both regimes: auto picks the first due pack, propose shows the best ones with their reasons.
import { labelOf } from './packs.mjs'

const DAY = 24 * 3600 * 1000
/** Lane weights follow the owner's standing priority: client journey, usage billing, security, base features. */
export const LANE_WEIGHT = Object.freeze({ 1: 100, 2: 80, 3: 60, 4: 40 })
export const DEFAULT_MAX_AGE_MS = DAY

const hits = (patterns, file) => patterns.some((p) => file === p || file.startsWith(p))
const dateMs = (v) => { const t = Date.parse(typeof v === 'string' ? v : ''); return Number.isFinite(t) ? t : 0 }

/**
 * Rank packs from recent changes, fixed bugs, open bugs and last play time.
 * `changes`: [{ sha, date, subject, files: string[] }]
 * `fixedBugs` / `openBugs`: [{ id, at, refs: string[] }] (refs are ALM test_case refs)
 * `lastPlayed`: { [packId]: ISO timestamp | null }
 * `playCount`: { [packId]: number } (optional, for the reason line)
 */
export function rankPacks ({ packs, changes = [], fixedBugs = [], openBugs = [], lastPlayed = {}, playCount = {}, now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS, lang = 'fr' }) {
  const rows = packs.map((pack) => {
    const refs = new Set(pack.cases.map((c) => c.ref))
    const lastMs = dateMs(lastPlayed[pack.id])
    const last = lastMs > 0 ? lastMs : null
    const relevant = changes.filter((c) => Array.isArray(c.files) && c.files.some((f) => hits(pack.patterns, f)))
    const freshChanges = relevant.filter((c) => last === null || dateMs(c.date) > last)
    const freshFixed = fixedBugs.filter((b) => (last === null || dateMs(b.at) > last) && Array.isArray(b.refs) && b.refs.some((r) => refs.has(r)))
    const openForPack = openBugs.filter((b) => Array.isArray(b.refs) && b.refs.some((r) => refs.has(r)))
    const staleDays = last === null ? 0 : Math.floor((now - last) / DAY)
    const neverRun = last === null && (playCount[pack.id] || 0) === 0
    const stale = !neverRun && last !== null && now - last >= maxAgeMs
    const due = neverRun || stale || freshChanges.length > 0 || freshFixed.length > 0
    let score = LANE_WEIGHT[pack.lane] || 0
    score += Math.min(24, freshChanges.length * 8)
    score += Math.min(20, freshFixed.length * 10)
    score += neverRun ? 20 : Math.min(20, staleDays * 2)
    score += Math.min(12, openForPack.length * 4)
    const why = []
    if (freshChanges.length > 0) why.push(lang === 'fr' ? `${freshChanges.length} changement${freshChanges.length > 1 ? 's' : ''} récent${freshChanges.length > 1 ? 's' : ''}` : `${freshChanges.length} recent change${freshChanges.length > 1 ? 's' : ''}`)
    if (freshFixed.length > 0) why.push(lang === 'fr' ? `${freshFixed.length} correctif${freshFixed.length > 1 ? 's' : ''} récent${freshFixed.length > 1 ? 's' : ''}` : `${freshFixed.length} recent fix${freshFixed.length > 1 ? 'es' : ''}`)
    if (neverRun) why.push(lang === 'fr' ? 'jamais exécuté' : 'never run')
    else if (stale) why.push(lang === 'fr' ? `pas relancé depuis ${staleDays} j` : `not run for ${staleDays} d`)
    if (openForPack.length > 0) why.push(lang === 'fr' ? `${openForPack.length} bug${openForPack.length > 1 ? 's' : ''} ouvert${openForPack.length > 1 ? 's' : ''}` : `${openForPack.length} open bug${openForPack.length > 1 ? 's' : ''}`)
    if (why.length === 0) why.push(lang === 'fr' ? 'priorité permanente' : 'standing priority')
    return {
      packId: pack.id, lane: pack.lane, title: labelOf(pack.title, lang), summary: pack.summary === null ? null : labelOf(pack.summary, lang),
      score, due, neverRun, stale, staleDays, lastPlayedAt: last === null ? null : new Date(last).toISOString(), playCount: playCount[pack.id] || 0,
      freshChanges: freshChanges.length, freshFixedBugs: freshFixed.length, openBugs: openForPack.length,
      changedFiles: [...new Set(freshChanges.flatMap((c) => c.files).filter((f) => hits(pack.patterns, f)))].slice(0, 8),
      commits: freshChanges.slice(0, 4).map((c) => ({ sha: String(c.sha || '').slice(0, 7), subject: String(c.subject || '').slice(0, 120) })),
      fixedBugIds: freshFixed.slice(0, 6).map((b) => b.id),
      whyNow: why.join(', '),
      caseCount: pack.cases.length,
    }
  })
  return rows.sort((a, b) => b.score - a.score || a.lane - b.lane || a.packId.localeCompare(b.packId))
}

/** The best pack to run for an automatic cycle, or null when nothing is due. */
export function nextDue (ranked) {
  return ranked.find((p) => p.due) || null
}

/** What an on-demand "recette" shows: the best packs, recommended first. */
export function proposals (ranked, limit = 4) {
  return ranked.slice(0, limit).map((p, i) => ({ ...p, rank: i + 1, recommended: i === 0 }))
}
