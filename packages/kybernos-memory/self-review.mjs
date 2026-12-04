// Kaby's weekly review (owner decision 2026-12-04): Kaby reads what went wrong, writes the lesson she would draw from it,
// and the lesson is applied on its own when the confidence is at least 80 %, otherwise it is only proposed.
//
// The confidence is COMPUTED here from the files, never taken from the model:
//   · the incidents a lesson cites must exist in what `collect` returned, be negative (a thumb down, or a rating of 2 or less),
//     and come from at least 3 DISTINCT chats: one bad chat is an anecdote;
//   · a counter-example (the model names one, or a cited message also got a thumb up) brings the confidence to 0;
//   · the incident is replayed with the lesson: the run reads the incident again and says whether the lesson would have
//     avoided it. Only « passed » can lift a lesson to 80 %; without it the ceiling is 75 %.
//   The number the model declares only orders two lessons of the same computed confidence.
//
// What may apply on its own: a LESSON, nothing else (never a prompt, a setting, an automation or a skill). It is written with
// `from: 'self-review'`, so the Memory page can tell it from the person's own, and it is undone like any lesson (a deleted
// lesson is archived). A quota keeps the review from crowding out the person's lessons: 3 a run, 10 a team at most, and a team
// that is nearly full (40 of 50) only gets proposals, so the 50-lesson cap never evicts a lesson to make room for the review's.
//
// Pure: no I/O. The host (index.js) reads the files and writes the lessons and the state.

export const REVIEW_FROM = 'self-review'
export const AUTO_THRESHOLD = 0.8
export const MIN_DISTINCT_CHATS = 3
export const AUTO_PER_RUN = 3
export const AUTO_PER_KYBER = 10
export const MAX_INCIDENTS = 200
/** How far back a review looks: incidents pile up across weeks until a lesson explains them (3 distinct chats rarely happen in one week). */
export const WINDOW_DAYS = 60
const EXCERPT_MAX = 400

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
const msgKey = (r) => str(r.sessionId, 80) + '/' + str(r.messageId, 80)

/** One JSONL text to rows; a broken line is skipped, never fatal. */
export const parseJsonl = (text) => {
  const out = []
  for (const line of String(text || '').split('\n')) {
    const t = line.trim()
    if (t === '') continue
    try { const r = JSON.parse(t); if (plain(r)) out.push(r) } catch (e) { /* skip */ }
  }
  return out
}

/**
 * The incidents since `since` (ms) from the thumbs (`feedback.jsonl`: `vote` -1/+1) and the ratings (`rating.jsonl`: `note` 1-5).
 * An incident is a message that got a thumb down or a rating of 2 or less; the last word on a message wins (a thumb down
 * changed to a thumb up is no incident). An incident an applied lesson already explains (`exclude`) is not shown again.
 * Returns the incidents, newest first, and the set of messages that were praised.
 */
export const collectIncidents = ({ feedback = [], ratings = [], since = 0, exclude = new Set() }) => {
  const last = new Map()
  const rows = []
  for (const r of feedback) if (typeof r.vote === 'number') rows.push({ r, bad: r.vote < 0, good: r.vote > 0, kind: 'thumb' })
  for (const r of ratings) if (typeof r.note === 'number') rows.push({ r, bad: r.note <= 2, good: r.note >= 4, kind: 'rating' })
  rows.sort((a, b) => (Number(a.r.at) || 0) - (Number(b.r.at) || 0))
  for (const x of rows) {
    if (typeof x.r.sessionId !== 'string' || typeof x.r.messageId !== 'string') continue
    last.set(msgKey(x.r), x)
  }
  const praised = new Set()
  const incidents = []
  for (const [key, x] of last) {
    if (x.good) praised.add(key)
    if (!x.bad || (Number(x.r.at) || 0) < since || exclude.has(key)) continue
    incidents.push({
      id: key,
      sessionId: str(x.r.sessionId, 80),
      at: Number(x.r.at) || 0,
      kind: x.kind,
      ...(x.kind === 'rating' ? { note: x.r.note } : {}),
      ...(typeof x.r.issue === 'string' ? { issue: str(x.r.issue, 40) } : {}),
      ...(typeof x.r.comment === 'string' && x.r.comment !== '' ? { comment: str(x.r.comment, EXCERPT_MAX) } : {}),
      ...(typeof x.r.excerpt === 'string' && x.r.excerpt !== '' ? { excerpt: str(x.r.excerpt, EXCERPT_MAX) } : {}),
      ...(typeof x.r.kyberId === 'string' && x.r.kyberId !== '' ? { kyber: str(x.r.kyberId, 64) } : {}),
    })
  }
  incidents.sort((a, b) => b.at - a.at)
  return { incidents: incidents.slice(0, MAX_INCIDENTS), praised }
}

/**
 * The computed confidence of one candidate lesson, with the reason, from what `collect` returned.
 * @param {{incidents?: string[], counterExamples?: string[], replay?: string}} cand
 * @param {{incidents: {id: string, sessionId: string}[], praised: Set<string>}} seen
 */
export const confidenceOf = (cand, seen) => {
  const byId = new Map(seen.incidents.map((i) => [i.id, i]))
  const cited = [...new Set(Array.isArray(cand.incidents) ? cand.incidents.filter((x) => typeof x === 'string') : [])]
  const known = cited.filter((id) => byId.has(id))
  if (known.length < cited.length) return { confidence: 0, reason: 'unknown-incident', chats: 0 }
  const chats = new Set(known.map((id) => byId.get(id).sessionId)).size
  const counter = (Array.isArray(cand.counterExamples) && cand.counterExamples.length > 0) || known.some((id) => seen.praised.has(id))
  if (counter) return { confidence: 0, reason: 'counter-example', chats }
  if (chats < MIN_DISTINCT_CHATS) return { confidence: Math.round(chats * 20) / 100, reason: 'too-few-chats', chats }
  const base = Math.min(0.75, 0.6 + 0.05 * (chats - MIN_DISTINCT_CHATS))
  if (cand.replay === 'passed') return { confidence: Math.min(1, Math.round((base + 0.2) * 100) / 100), reason: 'replayed', chats }
  if (cand.replay === 'failed') return { confidence: Math.min(base, 0.5), reason: 'replay-failed', chats }
  return { confidence: base, reason: 'not-replayed', chats }
}

/**
 * The decision for every candidate: `apply` or `propose`, with the computed confidence and why.
 * @param {object[]} candidates what the run submitted
 * @param {{incidents: object[], praised: Set<string>}} seen what `collect` returned
 * @param {(kyber: string) => {count: number, fromReview: number} | null} teamOf a team's lesson counts, null for a team that does not exist
 * @param {{nearCount: number}} limits
 */
export const decide = (candidates, seen, teamOf, limits) => {
  const list = (Array.isArray(candidates) ? candidates : []).filter(plain).slice(0, 20).map((c, i) => ({
    i,
    text: str(c.text, 500).trim(),
    kyber: typeof c.kyber === 'string' && c.kyber !== '' ? c.kyber.slice(0, 64) : 'default',
    declared: typeof c.confidence === 'number' ? c.confidence : 0,
    ...confidenceOf(c, seen),
  }))
  // The computed confidence first; the declared number only breaks a tie.
  list.sort((a, b) => b.confidence - a.confidence || b.declared - a.declared || a.i - b.i)
  const usedPerKyber = new Map()
  let applied = 0
  return list.map((c) => {
    const out = { text: c.text, kyber: c.kyber, confidence: c.confidence, reason: c.reason, chats: c.chats }
    if (c.text === '') return { ...out, action: 'skip', why: 'empty' }
    if (c.confidence < AUTO_THRESHOLD) return { ...out, action: 'propose', why: c.reason }
    const team = teamOf(c.kyber)
    if (team === null) return { ...out, action: 'propose', why: 'unknown-team' }
    const used = usedPerKyber.get(c.kyber) || 0
    if (applied >= AUTO_PER_RUN) return { ...out, action: 'propose', why: 'run-quota' }
    if (team.fromReview + used >= AUTO_PER_KYBER) return { ...out, action: 'propose', why: 'team-quota' }
    if (team.count + used >= limits.nearCount) return { ...out, action: 'propose', why: 'team-nearly-full' }
    applied++
    usedPerKyber.set(c.kyber, used + 1)
    return { ...out, action: 'apply', why: c.reason }
  })
}

/** The state file (`quality/review.json`) read back; anything unreadable starts afresh. */
export const parseState = (text) => {
  try {
    const s = JSON.parse(String(text))
    if (!plain(s)) return { lastAt: 0, proposals: [], explained: [] }
    return {
      lastAt: Number(s.lastAt) || 0,
      proposals: Array.isArray(s.proposals) ? s.proposals.filter(plain).slice(-100) : [],
      explained: Array.isArray(s.explained) ? s.explained.filter((x) => typeof x === 'string').slice(-1000) : [],
    }
  } catch (e) { return { lastAt: 0, proposals: [], explained: [] } }
}
