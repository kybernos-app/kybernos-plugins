// Context emergency (14/12/2026): when a compaction summary request dies on 413 payload_too_large — the same
// body-size ceiling that just killed the main request — the turn ends with CONTEXT_WINDOW_EXCEEDED and the
// conversation is stuck. Measured in session 7fce234e (turns 46-47): main request 413, then compaction/start,
// summary 413, compaction/end error, turn/end error. Nothing in the engine retries a summary that is itself
// too large, and the pinned summary route does not change a byte-size ceiling.
//
// The engine already exposes the seam to recover: `compaction/summary-error` (waterfall). A listener that
// durably changes the selected input and returns true makes compaction re-derive its measurement and retry
// the summary. No engine patch.
//
// What it does: hard-prunes the interior text of the selected span (never its first or last node — those two
// seqs are the region's stable boundaries) by half, following the engine's own shadow-price protocol
// (`compaction/prune` immediately before a `surfaceOp: replace`). Each retry halves again until the summary
// request fits, or until no message is above the floor (then next() and the failure is the engine's own).
//
// The seam contract is strict: return true ONLY after a durable change, otherwise the engine would loop.
export const PLANCHER = 600
export const FACTEUR = 0.5
/** 0.4 preflight code for a summary request whose input leaves too little output room. */
export const CODE_RESUME_TROP_GRAND = 'COMPACTION_SUMMARY_TOO_LARGE'
const CODES_DEPASSEMENT = new Set(['CONTEXT_WINDOW_EXCEEDED', CODE_RESUME_TROP_GRAND])

/**
 * Whether a summarization failure is a payload/context-window overflow (the 413 family).
 * @param {unknown} error
 * @returns {boolean}
 */
export function estDepassement(error) {
  if (error === null || error === undefined) return false
  const e = error
  const code = typeof e.code === 'string' ? e.code : (e.failure && typeof e.failure.code === 'string' ? e.failure.code : '')
  if (CODES_DEPASSEMENT.has(code)) return true
  const message = typeof e.message === 'string' ? e.message : ''
  return /payload_too_large|context[_ -]?window[_ -]?exceeded/i.test(message)
}

/** Total Unicode code points of the text blocks of a message content. */
function textSize(content) {
  let n = 0
  for (const b of content) if (b && b.type === 'text' && typeof b.text === 'string') n += b.text.length
  return n
}

/**
 * Cut every text block of a content to a proportional share of `budget`, keeping its head and a marker.
 * @param {unknown[]} content
 * @param {number} budget total code points allowed after the cut
 * @returns {unknown[]}
 */
export function couperContenu(content, budget) {
  const total = textSize(content)
  if (total <= budget || total === 0) return content
  let used = 0
  return content.map((b) => {
    if (!b || b.type !== 'text' || typeof b.text !== 'string' || b.text.length === 0) return b
    const keep = Math.max(60, Math.floor(b.text.length * budget / total))
    if (keep >= b.text.length) { used += b.text.length; return b }
    const cut = b.text.length - keep
    used += keep
    return { ...b, text: b.text.slice(0, keep) + '\n[… ' + cut + ' characters removed to fit the size limit …]' }
  })
}

/**
 * Durably shrink the interior text of a selected compaction span.
 * The first and last seqs of `sourceEventSeqs` are the region boundaries the engine validates again:
 * they are never replaced. A message already under the floor is left alone.
 * @param {object} session the live session (eventAt, deriveEventMessage, append, surface)
 * @param {number[]} sourceEventSeqs the selected message events, in request order
 * @param {object} [opts] { facteur, plancher, meter }
 * @returns {number} how many messages were replaced (0 = no progress)
 */
export function raboterSelection(session, sourceEventSeqs, opts = {}) {
  if (session === null || session === undefined || typeof session.append !== 'function' || typeof session.eventAt !== 'function') return 0
  const seqs = Array.isArray(sourceEventSeqs) ? sourceEventSeqs : []
  if (seqs.length < 3) return 0
  const facteur = typeof opts.facteur === 'number' && opts.facteur > 0 && opts.facteur < 1 ? opts.facteur : FACTEUR
  const plancher = typeof opts.plancher === 'number' && opts.plancher > 0 ? opts.plancher : PLANCHER
  let changed = 0
  for (let i = 1; i < seqs.length - 1; i++) {
    const seq = seqs[i]
    let event
    try { event = session.eventAt(seq) } catch (e) { continue }
    if (!event || (event.type !== 'tool/result' && event.type !== 'user/message')) continue
    let message
    try { message = session.deriveEventMessage(event) } catch (e) { continue }
    if (!message || !Array.isArray(message.content)) continue
    const total = textSize(message.content)
    if (total <= plancher) continue
    const budget = Math.max(plancher, Math.floor(total * facteur))
    const content = couperContenu(message.content, budget)
    if (content === message.content) continue
    let shadowedTokenCount = Math.max(1, Math.ceil(total / 4))
    try {
      const meter = opts.meter || null
      if (meter && typeof meter.estimateMessage === 'function') {
        const priced = meter.estimateMessage(message)
        if (typeof priced === 'number' && Number.isFinite(priced) && priced > 0) shadowedTokenCount = priced
      }
    } catch (e) { /* the fallback price stays */ }
    try {
      session.append('compaction/prune', {
        shadowedRange: { start: seq, end: seq },
        shadowedSeqs: [seq],
        shadowedTokenCount,
      })
      if (event.type === 'tool/result') {
        session.append('tool/result', { ...event.data, message: { ...message, content } }, { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] })
      } else {
        session.append('user/message', { ...event.data, content }, { surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq }, sourceEventSeqs: [seq] })
      }
      changed += 1
    } catch (e) { continue }
  }
  return changed
}

/**
 * Arm the recovery on a plugin context. Never throws (a boot does not depend on it).
 * @param {object} ctx cordis context exposing `on`
 * @param {{log?: (line: string) => void, meter?: object}} [opts]
 * @returns {{installed: boolean, reason?: string}}
 */
export function installerSecoursContexte(ctx, opts = {}) {
  try {
    if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') return { installed: false, reason: 'no ctx.on' }
    const log = typeof opts.log === 'function' ? opts.log : () => {}
    let meter = opts.meter || null
    try { if (meter === null && typeof ctx.get === 'function') meter = ctx.get('tokenMeter') || null } catch (e) { meter = null }
    ctx.on('compaction/summary-error', (payload, next) => {
      try {
        if (payload === null || typeof payload !== 'object') return next()
        if (payload.signal !== null && payload.signal !== undefined && payload.signal.aborted === true) return next()
        if (!estDepassement(payload.error)) return next()
        const n = raboterSelection(payload.session, payload.sourceEventSeqs, { meter })
        if (n === 0) return next()
        try { log('[kybers] compaction summary overflow: reduced ' + n + ' message(s), retrying the summary') } catch (e) { /* logging never decides */ }
        return true
      } catch (e) {
        return next()
      }
    })
    return { installed: true }
  } catch (e) {
    return { installed: false, reason: String(e && e.message ? e.message : e) }
  }
}
