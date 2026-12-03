// ── Turn-storm breaker: stop a session that fails the same turn again and again ─
//
// What happened (2026-12-03, the owner's app): three old Kaby chats that a 30-minute schedule wakes up began to fail EVERY turn with a TypeError raised before the first
// step. The engine's loop (`dsh-agent-loop`, `ReactLoopInbox#returnClaims`) hands the message a turn claimed back to the head of the queue when the turn ends before
// `step/start`, and the pilot starts the next turn at once: a failure that never changes is retried without end and without pause. In 17 minutes the three chats ran
// 6,791 turns (20,000 records each, in memory) and the process died of `JavaScript heap out of memory` (4 GB), taking the whole app with it.
//
// The engine offers the way out: `inbox.clear()` « durably cancels all pending input » and marks the claim as discarded, so a failed turn no longer gives it back.
// This listener counts the turns of a session that END IN AN ERROR, one after another, in a short time. At `KYBERNOS_TURN_STORM_MAX` (default 6) within
// 30 seconds it clears that one session's queue and says so. Nothing else is touched: other sessions, the schedule (its next tick wakes the chat again, and costs six
// turns, not thousands), the transcript.
//
// A turn that ends any other way (done, cut by the output limit, stopped by the person) resets the count; a healthy session, even one that fails once every
// half hour, never gets near the limit. `0`, a negative or a non-numeric value switches the breaker off.
//
// No `@deepseek-ai/*` import (a plugin linked as `@local/…` cannot resolve them); only the public seams the host already uses: `session/event` and `ctx.get('agents')`.

export const STORM_VARIABLE = 'KYBERNOS_TURN_STORM_MAX'
export const STORM_DEFAULT = 6
export const STORM_WINDOW_MS = 30 * 1000

/** The limit, read from the environment each time (a change needs no restart). An integer ≥ 1, or 0 for « off ». */
export function stormLimitFromEnv (env = process.env) {
  const raw = env?.[STORM_VARIABLE]
  if (raw === undefined) return STORM_DEFAULT
  const n = Number.parseInt(String(raw), 10)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * @param {object} ctx the host's cordis context (`on`, `get`)
 * @param {{env?: object, now?: () => number, defer?: (fn: () => void) => void, log?: (m: string) => void}} [options]
 * @returns {{cuts: () => number, failures: (sessionId: string) => number}}
 */
export function installTurnStormBreaker (ctx, options = {}) {
  const env = options.env ?? process.env
  const now = options.now ?? (() => Date.now())
  // Out of the loop's own `finally` (which has just written `turn/end`), like auto-continue: the loop reads its queue right after.
  const defer = options.defer ?? ((fn) => { setImmediate(fn) })
  const log = options.log ?? ((m) => console.log('[kybernos-flow] ' + m))

  /** sessionId → the times (ms) of its latest consecutive failed turns, inside the window */
  const failed = new Map()
  let cuts = 0

  ctx.on('agent/disposed', ({ agent }) => { try { failed.delete(agent.session.id) } catch { /* gone */ } })

  ctx.on('session/event', (session, event) => {
    try {
      if (event?.type !== 'turn/end') return
      const id = session?.id
      if (typeof id !== 'string' || id === '') return
      if (event.data?.reason?.kind !== 'error') { failed.delete(id); return }
      const limit = stormLimitFromEnv(env)
      if (limit === 0) { failed.delete(id); return }
      const at = now()
      const recent = (failed.get(id) ?? []).filter((t) => at - t <= STORM_WINDOW_MS)
      recent.push(at)
      if (recent.length < limit) { failed.set(id, recent); return }
      failed.delete(id)
      defer(() => {
        try {
          const agent = ctx.get('agents')?.get(id)
          if (agent === undefined || agent === null || agent.inbox === undefined || agent.inbox === null || typeof agent.inbox.clear !== 'function') {
            log('turn storm on session ' + id + ' (' + limit + ' failed turns in a row) but its queue cannot be cleared here')
            return
          }
          agent.inbox.clear()
          cuts += 1
          log('turn storm cut on session ' + id + ': ' + limit + ' failed turns in ' + Math.round((at - recent[0]) / 1000) + ' s, its waiting messages were cleared (last error: ' + String(event.data?.reason?.error?.message ?? 'unknown').slice(0, 120) + ')')
        } catch (erreur) {
          log('turn storm on session ' + id + ' could not be cut: ' + String(erreur?.message ?? erreur))
        }
      })
    } catch { /* a listener never breaks the loop */ }
  })

  return { cuts: () => cuts, failures: (sessionId) => (failed.get(sessionId) ?? []).length }
}
