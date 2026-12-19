// kybernos-call: the client tool `ask_agent` of the full-agent call, host half.
//
// The speech agent has no tools of the person's own. It has ONE client tool, `ask_agent(request)`: when the person asks for something that needs a tool, a file, a skill or a lookup, the agent
// calls it, the page forwards the request here, and this module runs it as a REAL TURN of the call's own DSH session (the same model, tools, skills and memory as in the chat) and gives back what
// the assistant said. It is the by-stages mode's own machinery (`session/prompt` through `utterance`, the answer read from the speech feed), used for one turn at a time.
//
//   page --POST /kybernos-call/agent-tool { sessionId, request }--> host --session/prompt--> the session --events--> speech feed --> the text --> page --client_tool_result--> the agent
//
// A turn can last far longer than the speech service waits for a tool (Kaby driving an application, a browser). On a call the work is therefore followed in SLICES: when a slice is over the answer says
// what is going on and tells the agent to say so and to ask again with « continue », until the turn ends. The same road carries an approval: the answer is then the question, word for word, and the
// person's own words decide it (voice-asks.mjs). « stop » stops the turn.
//
// One request at a time per session (the session's own queue would otherwise mix two answers); words said while a turn is running go INTO it. Nothing here starts a process or writes a file.
import { randomUUID } from 'node:crypto'
import { heard } from './voice-consent.mjs'

/** The longest answer handed back, in characters: the agent reads it aloud, and 4000 characters stay under the service's 16 KiB even at four bytes each. */
export const RESULT_MAX = 4000
export const REQUEST_MAX = 2000
/** How long the host waits for the turn to end (ms). The tool's own timeout at the speech service is 90 s and the page gives up at 80 s. */
export const TURN_MS = 75000
/** One slice of a long turn on a call: short enough that the person is never left in silence for long. */
export const SLICE_MS = 25000
/** Since when a question has waited for a yes before it is asked again: the transcript of the person's words comes a moment after them. */
const HEAR_MS = 4000
const STOPPED = Object.freeze({ ok: true, text: 'Stopped. What was already done stays done.', tools: [] })
const POLL_MS = 20000
const STEP_MS = 400 // how often a question is looked for while the session says nothing
/** A turn nobody came back for is forgotten (it goes on in the chat). */
const LEFT_MS = 10 * 60000
const SESSION_RE = /^session-[A-Za-z0-9-]{6,80}$/
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g

const clip = (text, max = RESULT_MAX) => {
  const t = String(text).replace(CONTROL, '').trim()
  return t.length > max ? t.slice(0, max - 20).trimEnd() + ' … (cut short)' : t
}

/**
 * deps: `feed` (speech-feed.mjs), `utterance({ sessionId, text, mode })` (the host's: a session/prompt turn), `turnMs` (default TURN_MS), `now()`,
 * `quiet` (the turns are not a call: the spoken-answer brief stays off, and the whole turn is waited for; the meeting assistant), `resultMax` (default RESULT_MAX), `requestMax` (default REQUEST_MAX),
 * `asks` (voice-asks.mjs: with it a turn is followed in slices of `sliceMs`), `stop(sessionId)` (stops the session's turn).
 * `ask({ sessionId, request })` → `{ ok: true, text, tools, partial?, status?, confirm? }` or `{ ok: false, code, error }` with code one of:
 * bad-request, no-session, no-feed, not-sent, timeout. `status`: 'running', 'question' (`confirm`: its id, the person's next words answer it) or 'screen'; `question`: what the call's panel shows. It never throws.
 */
export function createAgentTool (deps = {}) {
  const feed = deps.feed ?? null
  const utterance = deps.utterance
  const asks = deps.asks ?? null
  const quiet = deps.quiet === true
  const sliced = asks !== null && !quiet
  const turnMs = sliced ? (deps.sliceMs ?? SLICE_MS) : (deps.turnMs ?? TURN_MS)
  const hearMs = deps.hearMs ?? HEAR_MS
  const now = deps.now ?? (() => Date.now())
  const resultMax = deps.resultMax ?? RESULT_MAX
  const requestMax = deps.requestMax ?? REQUEST_MAX
  const chains = new Map() // sessionId → the last request still running
  const works = new Map() // sessionId → the turn being followed: { room, after, texts, tools, staleEnd, at, asked }

  // The requests the speech agent made with nobody speaking (`own: false` from the page). They run, but they are not the person's word: what a web page read out could have put there
  // must not lift the question asked after reading the web (kybernos-cloud, untrusted-turn.mjs, asks here through the `kybernos.voiceRequests` seam).
  const unheardOf = new Map() // sessionId → the last of those requests
  const unheard = (sessionId, text) => (unheardOf.get(sessionId) ?? []).includes(String(text).trim())

  const drop = (sessionId) => {
    const w = works.get(sessionId)
    if (w === undefined) return
    works.delete(sessionId)
    clearTimeout(w.left)
    w.over = true
    try { feed.unregister(w.room) } catch (e) { /* gone */ }
  }
  const send = async (sessionId, text, mode) => {
    const sent = await utterance({ sessionId, text, mode })
    if (sent !== null && typeof sent === 'object' && sent.ok === true) return null
    return { ok: false, code: 'not-sent', error: 'the session did not take the request' + ((sent !== null && typeof sent === 'object' && typeof sent.error === 'string') ? ' (' + sent.error.slice(0, 80) + ')' : '') }
  }

  /** Follows the turn for one slice. The last one, or the only one when the turn is not sliced, takes it off. */
  const follow = async (sessionId, w) => {
    const deadline = now() + turnMs
    const from = now()
    for (;;) {
      const left = deadline - now()
      if (left <= 0) break
      const got = await feed.poll(w.room, w.after, Math.min(left, sliced ? STEP_MS : POLL_MS))
      if (got.known !== true) break
      w.after = got.next
      for (const item of got.items) {
        if (item.kind === 'text') w.texts.push(item.text)
        else if (item.kind === 'tool' && typeof item.name === 'string' && item.name !== '' && !w.tools.includes(item.name)) w.tools.push(item.name)
        else if (item.kind === 'end') {
          // The first « end » with nothing before it may be the end of a turn that was already running when ours was queued: once, it is skipped.
          if (w.texts.length === 0 && w.tools.length === 0 && w.staleEnd === false) { w.staleEnd = true; continue }
          drop(sessionId)
          const text = w.texts.length > 0 ? clip(w.texts.join('\n\n'), resultMax) : 'Done.' + (w.tools.length > 0 ? ' (used: ' + w.tools.slice(0, 6).join(', ') + ')' : '')
          return { ok: true, text: text, tools: w.tools.slice(0, 12) }
        }
      }
      const q = sliced ? asks.waiting(sessionId) : null
      // A question already read out is given the time its answer needs to arrive before it is read out again.
      if (q !== null && (w.asked !== q.id || now() - from >= hearMs)) {
        const again = w.asked === q.id
        w.asked = q.id
        const tools = w.tools.slice(0, 12)
        if (q.spoken === null) return { ok: true, status: 'screen', question: { id: q.id, text: q.shown }, tools, text: 'NOT DONE: it waits for the person\'s yes ON THE SCREEN, their voice is not enough for this one. What it would do: ' + clip(q.shown, 300) + '\nSay in one sentence that it waits for them on the screen. When they say it is done, call ask_agent with the request "continue". Never say it is done before that.' }
        asks.tell(q.id)
        return { ok: true, status: 'question', confirm: q.id, question: { id: q.id, text: q.spoken }, tools, text: (again ? 'NOT DONE: no clear yes or no was heard. ' : 'NOT DONE YET: it needs their yes. ') + 'Read ALL of this to the person, in their language, leaving nothing out, then ask: yes or no?\n' + q.spoken + '\nWait for their answer, then call ask_agent with the request "continue": the app heard them itself. If they want a change, call ask_agent with the change instead.' }
      }
    }
    const tools = w.tools.slice(0, 12)
    if (w.stopped === true) return STOPPED
    if (sliced && works.get(sessionId) === w) {
      return { ok: true, status: 'running', tools, partial: true, text: 'STILL WORKING, not finished' + (tools.length > 0 ? ' (so far: ' + tools.slice(-3).join(', ') + ')' : '') + '. Say in a few words that you are still on it, then call ask_agent again with the request "continue". Do not give a result yet.' }
    }
    if (w.texts.length > 0) return { ok: true, text: clip(w.texts.join('\n\n') + '\n(the assistant is still working on it)', resultMax), tools, partial: true }
    return { ok: false, code: 'timeout', error: 'the assistant did not answer in time' }
  }

  /** Stops the turn being followed. It does not wait for the slice that is running: that one ends with it. */
  const stop = async (sessionId) => {
    const w = works.get(sessionId)
    if (typeof deps.stop !== 'function') return { ok: false, code: 'not-sent', error: 'the session could not be stopped' }
    const out = await deps.stop(sessionId)
    if (out?.ok !== true) return { ok: false, code: 'not-sent', error: 'the session could not be stopped' }
    if (w !== undefined) { w.stopped = true; drop(sessionId) }
    return STOPPED
  }

  /** One more slice of a turn; it is forgotten when nobody comes back for it. */
  const slice = async (sessionId, w) => {
    clearTimeout(w.left)
    const out = await follow(sessionId, w)
    if (out.status !== undefined && w.over !== true) { w.left = setTimeout(() => drop(sessionId), LEFT_MS); w.left.unref?.() }
    return out
  }

  const turn = async (sessionId, request, own) => {
    if (!own) unheardOf.set(sessionId, [...(unheardOf.get(sessionId) ?? []), request].slice(-20))
    else if (unheard(sessionId, request)) unheardOf.set(sessionId, unheardOf.get(sessionId).filter((r) => r !== request))
    const going = sliced ? works.get(sessionId) : undefined
    const go = /^continue\W*$/i.test(request)
    if (sliced && go && going === undefined) return { ok: true, text: 'Nothing is running any more. What was done is in the chat.', tools: [] }
    if (going !== undefined) {
      // « yes » from the speech agent is only « go on »: the yes itself is the person's own words, which the app hears without it (voice-asks.mjs).
      if (!go && heard(request) !== 'yes') {
        // Anything else changes the request: the question that was read out no longer stands, and the assistant is told why.
        const q = asks.waiting(sessionId)
        if (q !== null && q.id === going.asked && q.spoken !== null) asks.said({ sessionId, id: q.id, words: 'no' })
        if (heard(request) !== 'no') { const failed = await send(sessionId, request, 'steer'); if (failed !== null) return failed }
      }
      return slice(sessionId, going)
    }
    const w = { room: (quiet ? 'quiet-' : 'tool-') + randomUUID(), after: 0, texts: [], tools: [], staleEnd: false, asked: null, left: null }
    feed.register(w.room, sessionId, { quiet: quiet }) // from here the session's replies are kept for this request, and the session knows a call is on (its spoken-answer brief applies)
    works.set(sessionId, w)
    let kept = false
    try {
      const failed = await send(sessionId, request, 'queue')
      if (failed !== null) return failed
      const out = await slice(sessionId, w)
      kept = out.status !== undefined
      return out
    } finally { if (!kept) drop(sessionId) }
  }

  const ask = (asked) => {
    const a = (asked !== null && typeof asked === 'object') ? asked : {}
    const sessionId = typeof a.sessionId === 'string' ? a.sessionId : ''
    const request = typeof a.request === 'string' ? a.request.replace(CONTROL, ' ').trim() : ''
    if (request === '' || request.length > requestMax) return Promise.resolve({ ok: false, code: 'bad-request', error: request === '' ? 'nothing to ask' : 'the request is too long (' + String(requestMax) + ' characters at most)' })
    if (!SESSION_RE.test(sessionId)) return Promise.resolve({ ok: false, code: 'no-session', error: 'this call has no session to ask' })
    if (feed === null || typeof utterance !== 'function') return Promise.resolve({ ok: false, code: 'no-feed', error: 'this computer cannot follow a session\'s answer' })
    if (sliced && works.has(sessionId) && /^stop\W*$/i.test(request)) return stop(sessionId).catch(() => ({ ok: false, code: 'not-sent', error: 'the session could not be stopped' }))
    const before = chains.get(sessionId) ?? Promise.resolve()
    const run = before.then(() => turn(sessionId, request, a.own !== false)).catch((e) => ({ ok: false, code: 'not-sent', error: String(e && e.message ? e.message : e).slice(0, 120) }))
    const tail = run.then(() => undefined)
    chains.set(sessionId, tail)
    tail.then(() => { if (chains.get(sessionId) === tail) chains.delete(sessionId) })
    return run
  }

  /** A voice call goes on with this chat: work of its is being followed. */
  const busy = (sessionId) => works.has(sessionId)
  return { ask, busy, stop, drop, unheard }
}
