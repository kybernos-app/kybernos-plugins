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
// A change must also make the chat shorter (2026-12-26): the note of a cut used to put a text back above the floor, so the
// same messages were cut again without end, 1,276 times in eight minutes, until the chat's file reached 1 GB and the app
// died of memory. Now the note counts, a pass that gains too little writes nothing, and the passes in a row are bounded.
// Giving up also hands over to the engine's own way out, which leaves the oldest messages out of the summary.
export const PLANCHER = 600
export const FACTEUR = 0.5
/** The most passes in a row on one chat, until its compaction ends: eight already divide a text by 256. */
export const PASSES_MAX = 8
/** A replacement is written only when it takes away at least this share of the message: each one adds a record to the chat's file. */
export const GAIN_MIN = 0.1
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

/** The note a cut leaves at the end of a text, with how many characters went. */
const note = (n) => '\n[… ' + n + ' characters removed to fit the size limit …]'
const NOTE = /\n\[… (\d+) characters removed to fit the size limit …\]$/

/**
 * Cut every text block of a content to a proportional share of `budget`, keeping its head and a note.
 * The note counts in the budget and replaces an earlier one; a block the cut would not make shorter stays as it is.
 * @param {unknown[]} content
 * @param {number} budget total code points allowed after the cut, notes included
 * @returns {unknown[]} the same array when nothing got shorter
 */
export function couperContenu(content, budget) {
  const total = textSize(content)
  if (total <= budget || total === 0) return content
  let shorter = false
  const cut = content.map((b) => {
    if (!b || b.type !== 'text' || typeof b.text !== 'string' || b.text.length === 0) return b
    const share = Math.floor(b.text.length * budget / total)
    const old = NOTE.exec(b.text)
    const body = old === null ? b.text : b.text.slice(0, old.index)
    const gone = old === null ? 0 : Number(old[1])
    const keep = Math.max(60, share - note(gone + body.length).length)
    if (keep >= body.length) return b
    const text = body.slice(0, keep) + note(gone + body.length - keep)
    if (text.length >= b.text.length) return b
    shorter = true
    return { ...b, text }
  })
  return shorter ? cut : content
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
    if (content === message.content || textSize(content) > total * (1 - GAIN_MIN)) continue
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

const TOO_LONG = 'This chat is too long to be summarised, and its old messages were already shortened as far as possible. Start a new chat, or choose a model that accepts longer chats.'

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
    const passes = new WeakMap()
    /** Said on the failure itself: it is what the chat shows if the engine finds no other way. Same object, same code. */
    const giveUp = (error, done) => {
      try { log('[kybers] compaction summary overflow: gave up after ' + done + ' pass(es), the engine goes on alone') } catch (e) { /* logging never decides */ }
      try {
        if (error !== null && typeof error === 'object' && typeof error.message === 'string' && !error.message.startsWith(TOO_LONG)) error.message = TOO_LONG + ' (' + error.message + ')'
      } catch (e) { /* a frozen error keeps its own words */ }
    }
    ctx.on('compaction/summary-error', (payload, next) => {
      try {
        if (payload === null || typeof payload !== 'object') return next()
        if (payload.signal !== null && payload.signal !== undefined && payload.signal.aborted === true) return next()
        if (!estDepassement(payload.error)) return next()
        const done = passes.get(payload.session) ?? 0
        const n = done >= PASSES_MAX ? 0 : raboterSelection(payload.session, payload.sourceEventSeqs, { meter })
        if (n === 0) { giveUp(payload.error, done); return next() }
        passes.set(payload.session, done + 1)
        try { log('[kybers] compaction summary overflow: reduced ' + n + ' message(s), retrying the summary') } catch (e) { /* logging never decides */ }
        return true
      } catch (e) {
        return next()
      }
    })
    ctx.on('session/event', (session, event) => { if (event?.type === 'compaction/end') passes.delete(session) })
    return { installed: true }
  } catch (e) {
    return { installed: false, reason: String(e && e.message ? e.message : e) }
  }
}
