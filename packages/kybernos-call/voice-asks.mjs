// kybernos-call: the approvals of a chat that is on a voice call, answered out loud.
//
// There is no second approval system here. A question is asked once, by whoever asks it today, its card is on the screen, and the first answer, a tap or a spoken yes, settles it:
//   · the engine's own (`approval/request`): `answerer` is one more answerer beside the page's;
//   · a connected app's in a chat set to never ask (kybernos-cloud, the `kybernos.connectorAsks` seam): read and answered through the seam.
// What may be allowed by voice, and what counts as a yes, are voice-consent.mjs's. A yes is only taken for a question that was read out in this call, and by its own id.
//
// Pure: the events, the seam and the clock are handed in.
import { randomUUID } from 'node:crypto'
import { heard, spokenOf } from './voice-consent.mjs'

const CALLS_KEPT = 200
const object = (v) => {
  if (v !== null && typeof v === 'object') return v
  try { const o = JSON.parse(String(v)); return o !== null && typeof o === 'object' ? o : {} } catch (e) { return {} }
}
/** What a tool call would do, as voice-consent.mjs reads it. */
const questionOf = (tool, args) => { const a = object(args); return { tool, action: a.tool_slug, args: object(a.params) } }

/** deps: `onCall(sessionId)`, whether a voice call is going on with this chat; `seam()`, the connected apps' questions or null; `now()`. */
export function createVoiceAsks ({ onCall = () => false, seam = () => null, now = Date.now } = {}) {
  const calls = new Map() // `<chat> <call id>` → { tool, args }: what the engine's question is about (it names the call, not what the call would do)
  const held = new Map() // the engine's questions: id → { id, sessionId, at, shown, question, settle }
  const told = new Map() // question id → when it was read out to the person

  const ingest = (sessionId, event) => {
    try {
      const d = event !== null && typeof event === 'object' ? event.data : null
      if (event?.type !== 'tool/call' || d === null || typeof d !== 'object' || typeof d.callId !== 'string' || onCall(String(sessionId)) !== true) return
      calls.set(sessionId + ' ' + d.callId, { tool: d.name, args: d.arguments })
      while (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value)
    } catch (e) { /* a listener never breaks the session */ }
  }

  /** An `approval/request` listener: the page's card stays where it is, and whoever answers first decides. Outside a call it is not there. */
  const answerer = async (req, next) => {
    const sessionId = String(req?.agent?.session?.id ?? '')
    if (sessionId === '' || onCall(sessionId) !== true) return next()
    const call = typeof req.callId === 'string' ? calls.get(sessionId + ' ' + req.callId) : undefined
    const id = randomUUID()
    let settle = null
    const voice = new Promise((resolve) => { settle = resolve })
    held.set(id, { id, sessionId, at: now(), shown: String(req.reason ?? req.toolName ?? ''), question: call !== undefined && call.tool === req.toolName ? questionOf(call.tool, call.args) : null, settle })
    // The card leaves the page when the voice has answered: the page's half of the question is given a signal of its own.
    const answered = new AbortController()
    const before = req.signal
    try { req.signal = before === undefined ? answered.signal : AbortSignal.any([before, answered.signal]) } catch (e) { /* a frozen request: the card goes with the step */ }
    try {
      const page = Promise.resolve(next()).catch((e) => { if (answered.signal.aborted) return 'cancelled'; throw e })
      // With no page to show the card (« unavailable »), the voice alone is waited for, as long as the step is.
      const alone = page.then((outcome) => (outcome !== 'unavailable' || before?.aborted === true ? outcome : new Promise((resolve) => { before?.addEventListener('abort', () => resolve('cancelled'), { once: true }) })))
      return await Promise.race([voice, alone])
    } finally {
      held.delete(id)
      told.delete(id)
      answered.abort()
    }
  }

  const fromApps = (sessionId) => {
    try {
      const list = seam()?.held?.(sessionId)
      return (Array.isArray(list) ? list : []).map((q) => ({ id: q.id, sessionId, at: q.at, shown: String(q.text?.en ?? ''), question: q.call ? questionOf(q.call.tool, q.call.arguments) : null, settle: (yes) => seam().answer(q.id, yes ? 'allow' : 'reject').ok === true, app: true }))
    } catch (e) { return [] }
  }
  const all = (sessionId) => [...held.values()].filter((q) => q.sessionId === sessionId).concat(fromApps(sessionId)).sort((a, b) => a.at - b.at)

  /** The oldest question that waits in this chat: `{ id, spoken, shown }` (`spoken` null: only the screen may answer), or null. */
  const waiting = (sessionId) => {
    const q = all(sessionId)[0]
    return q === undefined ? null : { id: q.id, spoken: q.question === null ? null : spokenOf(q.question), shown: q.shown.slice(0, 300) }
  }
  /** The question was handed to the speech agent to be read out: from here the person's words may answer it. */
  const tell = (id) => { told.set(id, now()); while (told.size > CALLS_KEPT) told.delete(told.keys().next().value) }

  const decide = (q, answer) => {
    told.delete(q.id)
    if (q.app === true) return q.settle(answer === 'yes') ? { ok: true, heard: answer } : { ok: false, code: 'unknown' }
    q.settle(answer === 'yes' ? 'allowed-once' : 'rejected')
    return { ok: true, heard: answer }
  }
  /** The person's own words after it was read out, or their `tap` in the call's panel (good for every question, like a tap on its card). `{ heard }`: 'yes' or 'no' once it has decided, else 'unclear'. */
  const said = ({ sessionId, id, words, tap } = {}) => {
    const q = typeof id === 'string' ? all(String(sessionId ?? '')).find((x) => x.id === id) : undefined
    if (q === undefined) return { ok: false, code: 'unknown' }
    if (tap === 'allow' || tap === 'reject') return decide(q, tap === 'allow' ? 'yes' : 'no')
    if (!told.has(id)) return { ok: false, code: 'unknown' }
    const answer = heard(words)
    if (answer === 'unclear') return { ok: true, heard: answer }
    if (answer === 'yes' && (q.question === null || spokenOf(q.question) === null)) return { ok: false, code: 'screen-only' }
    return decide(q, answer)
  }
  return { ingest, answerer, waiting, tell, said }
}
