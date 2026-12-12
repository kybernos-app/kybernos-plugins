// kybernos-call: the client tool `ask_agent` of the full-agent call, host half.
//
// The speech agent has no tools of the person's own. It has ONE client tool, `ask_agent(request)`: when the person asks for something that needs a tool, a file, a skill or a lookup, the agent
// calls it, the page forwards the request here, and this module runs it as a REAL TURN of the call's own DSH session (the same model, tools, skills and memory as in the chat) and gives back what
// the assistant said. It is the by-stages mode's own machinery (`session/prompt` through `utterance`, the answer read from the speech feed), used for one turn at a time.
//
//   page --POST /kybernos-call/agent-tool { sessionId, request }--> host --session/prompt--> the session --events--> speech feed --> the text --> page --client_tool_result--> the agent
//
// One request at a time per session (the session's own queue would otherwise mix two answers). Nothing here starts a process or writes a file; `utterance` and the feed are injected.
import { randomUUID } from 'node:crypto'

/** The longest answer handed back, in characters: the agent reads it aloud, and 4000 characters stay under the service's 16 KiB even at four bytes each. */
export const RESULT_MAX = 4000
export const REQUEST_MAX = 2000
/** How long the host waits for the turn to end (ms). The tool's own timeout at the speech service is 90 s and the page gives up at 80 s. */
export const TURN_MS = 75000
const POLL_MS = 20000
const SESSION_RE = /^session-[A-Za-z0-9-]{6,80}$/
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g

const clip = (text, max = RESULT_MAX) => {
  const t = String(text).replace(CONTROL, '').trim()
  return t.length > max ? t.slice(0, max - 20).trimEnd() + ' … (cut short)' : t
}

/**
 * deps: `feed` (speech-feed.mjs), `utterance({ sessionId, text, mode })` (the host's: a session/prompt turn), `turnMs` (default TURN_MS), `now()`,
 * `quiet` (the turns are not a call: the spoken-answer brief stays off; the meeting assistant), `resultMax` (default RESULT_MAX), `requestMax` (default REQUEST_MAX).
 * `ask({ sessionId, request })` → `{ ok: true, text, tools, partial? }` or `{ ok: false, code, error }` with code one of:
 * bad-request, no-session, no-feed, not-sent, timeout. It never throws.
 */
export function createAgentTool (deps = {}) {
  const feed = deps.feed ?? null
  const utterance = deps.utterance
  const turnMs = deps.turnMs ?? TURN_MS
  const now = deps.now ?? (() => Date.now())
  const quiet = deps.quiet === true
  const resultMax = deps.resultMax ?? RESULT_MAX
  const requestMax = deps.requestMax ?? REQUEST_MAX
  const chains = new Map() // sessionId → the last request still running

  const turn = async (sessionId, request) => {
    const room = (quiet ? 'quiet-' : 'tool-') + randomUUID()
    feed.register(room, sessionId, { quiet: quiet }) // from here the session's replies are kept for this request, and the session knows a call is on (its spoken-answer brief applies)
    try {
      const sent = await utterance({ sessionId: sessionId, text: request, mode: 'queue' })
      if (sent === null || typeof sent !== 'object' || sent.ok !== true) return { ok: false, code: 'not-sent', error: 'the session did not take the request' + ((sent !== null && typeof sent === 'object' && typeof sent.error === 'string') ? ' (' + sent.error.slice(0, 80) + ')' : '') }
      const deadline = now() + turnMs
      const texts = []
      const tools = []
      let after = 0
      let staleEnd = false
      for (;;) {
        const left = deadline - now()
        if (left <= 0) break
        const got = await feed.poll(room, after, Math.min(left, POLL_MS))
        if (got.known !== true) break
        after = got.next
        for (const item of got.items) {
          if (item.kind === 'text') texts.push(item.text)
          else if (item.kind === 'tool' && typeof item.name === 'string' && item.name !== '' && !tools.includes(item.name)) tools.push(item.name)
          else if (item.kind === 'end') {
            // The first « end » with nothing before it may be the end of a turn that was already running when ours was queued: once, it is skipped.
            if (texts.length === 0 && tools.length === 0 && staleEnd === false) { staleEnd = true; continue }
            const text = texts.length > 0 ? clip(texts.join('\n\n'), resultMax) : 'Done.' + (tools.length > 0 ? ' (used: ' + tools.slice(0, 6).join(', ') + ')' : '')
            return { ok: true, text: text, tools: tools.slice(0, 12) }
          }
        }
      }
      if (texts.length > 0) return { ok: true, text: clip(texts.join('\n\n') + '\n(the assistant is still working on it)', resultMax), tools: tools.slice(0, 12), partial: true }
      return { ok: false, code: 'timeout', error: 'the assistant did not answer in time' }
    } finally { try { feed.unregister(room) } catch (e) { /* gone */ } }
  }

  const ask = (asked) => {
    const a = (asked !== null && typeof asked === 'object') ? asked : {}
    const sessionId = typeof a.sessionId === 'string' ? a.sessionId : ''
    const request = typeof a.request === 'string' ? a.request.replace(CONTROL, ' ').trim() : ''
    if (request === '' || request.length > requestMax) return Promise.resolve({ ok: false, code: 'bad-request', error: request === '' ? 'nothing to ask' : 'the request is too long (' + String(requestMax) + ' characters at most)' })
    if (!SESSION_RE.test(sessionId)) return Promise.resolve({ ok: false, code: 'no-session', error: 'this call has no session to ask' })
    if (feed === null || typeof utterance !== 'function') return Promise.resolve({ ok: false, code: 'no-feed', error: 'this computer cannot follow a session\'s answer' })
    const before = chains.get(sessionId) ?? Promise.resolve()
    const run = before.then(() => turn(sessionId, request)).catch((e) => ({ ok: false, code: 'not-sent', error: String(e && e.message ? e.message : e).slice(0, 120) }))
    const tail = run.then(() => undefined)
    chains.set(sessionId, tail)
    tail.then(() => { if (chains.get(sessionId) === tail) chains.delete(sessionId) })
    return run
  }

  return { ask }
}
