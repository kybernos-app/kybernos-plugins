// The card of a connected app in a chat set to « never ask » (journey UJ-203, the half the engine cannot do).
//
// A connected app acts for real (a mail goes out, an issue is opened, something is paid). In a chat whose approval policy is « ask » the engine puts its own card before the call
// (index.js, `ordinaryAsk`). In a chat set to « never » (Full access) the engine rejects every card without showing it, so a question there is ours: the call waits here, the chat shows
// a card (the engine's own card factory, drawn by this plugin's client in the composer dock) and the person's tap lets it go or stops it.
//
// No I/O and no clock but the timer: the host wires the routes, the tests drive this file alone. What is asked is made of words the model chose (an app, an action, a few fields):
// the page shows them as text, and only the person's own page can answer (the answer route is strict about the origin and needs the signed session).
import { randomUUID } from 'node:crypto'

/** How long one question is waited for, in ms. The person may be away from the chat; the call is held, not lost. */
const DEFAULT_WAIT_MS = 30 * 60_000
/** The most questions held at once, over every chat: from the next one the call is refused rather than piled up. */
const MAX_PENDING = 50

const waitMs = () => { const v = Number(process.env.KYBERNOS_CONNECTOR_ASK_WAIT_MS); return Number.isFinite(v) && v > 0 ? v : DEFAULT_WAIT_MS }

/**
 * The questions waiting for a person.
 * `ask({ sessionId, text, signal, turn })` → Promise of `allowed`, `allowed_turn`, `rejected`, `timeout`, `cancelled` or `overflow`; `text` is `{ en, fr }`, `sessionId` the chat the
 * call came from ('' when unknown: every chat shows it), `turn: true` when the card may also be allowed for the rest of the turn, `call` the tool and its arguments (for another bundle, never the page).
 */
export const createConnectorAsks = () => {
  const pending = new Map()
  return {
    ask ({ sessionId, text, signal, turn, call, agent } = {}) {
      if (pending.size >= MAX_PENDING) return Promise.resolve('overflow')
      if (signal !== undefined && signal !== null && signal.aborted === true) return Promise.resolve('cancelled')
      return new Promise((resolve) => {
        const id = randomUUID()
        let timer = null
        let onAbort = null
        const settle = (outcome) => {
          if (!pending.has(id)) return
          pending.delete(id)
          if (timer !== null) clearTimeout(timer)
          if (onAbort !== null) signal.removeEventListener('abort', onAbort)
          resolve(outcome)
        }
        pending.set(id, { id, sessionId: typeof sessionId === 'string' ? sessionId : '', text: { en: String(text && text.en), fr: String(text && text.fr) }, at: Date.now(), turn: turn === true, until: Date.now() + waitMs(), ...(typeof agent === 'string' && agent !== '' ? { agent } : {}), call: call ?? null, settle })
        timer = setTimeout(() => settle('timeout'), waitMs())
        if (typeof timer.unref === 'function') timer.unref()
        if (signal !== undefined && signal !== null && typeof signal.addEventListener === 'function') {
          onAbort = () => settle('cancelled')
          signal.addEventListener('abort', onAbort, { once: true })
        }
      })
    },
    /** What a chat shows, the oldest first: `{ id, text, at }` for the questions of that chat (and those of a call whose chat is not known), plus `turn: true` for a turn question. */
    list (sessionId) {
      const want = typeof sessionId === 'string' ? sessionId : ''
      return [...pending.values()].filter((p) => p.sessionId === want || p.sessionId === '').sort((a, b) => a.at - b.at).map((p) => {
        const shown = { id: p.id, text: p.text, at: p.at }
        if (p.turn === true) shown.turn = true
        return shown
      })
    },
    /** Every question of every chat, for the common thread (approvals-thread.mjs): `{ id, sessionId, text, at, until, turn }`, and `agent` when a rule of an AI agent asks (agent-limits.mjs). */
    all: () => [...pending.values()].map(({ id, sessionId, text, at, until, turn, agent }) => ({ id, sessionId, text, at, until, turn, ...(agent === undefined ? {} : { agent }) })),
    /** The person's tap: `answer` is `allow` or `reject`, or `allow_turn` on a turn question. A question already settled (timed out, stopped, answered) is `unknown`. */
    answer (id, answer) {
      if (answer !== 'allow' && answer !== 'reject' && answer !== 'allow_turn') return { ok: false, error: 'bad_answer' }
      const p = typeof id === 'string' ? pending.get(id) : undefined
      if (p === undefined) return { ok: false, error: 'unknown' }
      if (answer === 'allow_turn' && p.turn !== true) return { ok: false, error: 'bad_answer' }
      p.settle(answer === 'allow_turn' ? 'allowed_turn' : answer === 'allow' ? 'allowed' : 'rejected')
      return { ok: true }
    },
    /** The questions of exactly this chat, or of a side chat of it that asked itself, with what each would do: for a voice call that reads them out (kybernos-call). */
    held: (sessionId) => [...pending.values()].filter((p) => sessionId !== '' && (p.sessionId === sessionId || p.call?.sessionId === sessionId)).map(({ id, text, at, call }) => ({ id, text, at, call })),
    /** Whether a question of exactly this chat waits (one whose chat is not known counts for none). */
    waits: (sessionId) => typeof sessionId === 'string' && sessionId !== '' && [...pending.values()].some((p) => p.sessionId === sessionId),
    size: () => pending.size,
  }
}
