// The outbox dispatcher: it carries the evidence store's events to in-process subscribers, at least once, and replays whatever was not delivered when it starts.
//
// Why an outbox at all (the spec, §4.4): the evidence store and the business base are two files, so no single transaction spans them. A state change commits its
// event in the evidence file; the dispatcher then delivers it to the subscriber that updates the mirror. If the process dies between the commit and the delivery,
// the row is still there, `delivered_at` null, and the next start delivers it. Subscribers must therefore be idempotent on the event id: a retry calls them again.
//
// Delivery is marked only once every subscriber has accepted an event, so a subscriber that throws leaves the row pending and the whole event is tried again later,
// with a deterministic backoff. The backoff is paced in memory (the spec's events table keeps `attempts` and `last_error`, not a next-attempt time), so a restart —
// having no memory of past attempts — treats every pending row as due at once: that is exactly the replay.

const BACKOFF_BASE_MS = 1000
const BACKOFF_MAX_MS = 60 * 1000

/**
 * A dispatcher over an evidence store. `{ store, now?, backoffBase?, backoffMax? }`. Register subscribers, then call `deliver()` (at start, this is the replay).
 * A subscriber is `(event) => void | Promise`; it is called with `{ id, type, payload, attempts, createdAt }` and must be idempotent on `id`.
 */
export function makeDispatcher ({ store, now = Date.now, backoffBase = BACKOFF_BASE_MS, backoffMax = BACKOFF_MAX_MS } = {}) {
  const subscribers = []
  const nextAttemptAt = new Map() // in memory only: a restart forgets it, so every pending row is due again (the replay)
  const backoff = (attempts) => Math.min(backoffBase * 2 ** Math.max(0, attempts - 1), backoffMax)

  /** Delivers every pending event that is due. Returns `{ delivered, failed, skipped }`. Never throws: a subscriber's failure is recorded, not raised. */
  const deliver = () => {
    const at = now()
    let delivered = 0
    let failed = 0
    let skipped = 0
    for (const ev of store.pendingEvents()) {
      const due = nextAttemptAt.get(ev.id)
      if (due !== undefined && at < due) { skipped += 1; continue }
      try {
        for (const sub of subscribers) sub({ id: ev.id, type: ev.type, payload: ev.payload, attempts: ev.attempts, createdAt: ev.createdAt })
        store.markDelivered(ev.id)
        nextAttemptAt.delete(ev.id)
        delivered += 1
      } catch (e) {
        store.recordFailure(ev.id, (e && e.message) || String(e))
        nextAttemptAt.set(ev.id, now() + backoff(ev.attempts + 1))
        failed += 1
      }
    }
    return { delivered, failed, skipped }
  }

  return Object.freeze({
    /** Adds a subscriber. Returns a function that removes it. */
    subscribe (fn) {
      if (typeof fn !== 'function') throw new TypeError('a subscriber is a function')
      subscribers.push(fn)
      return () => { const i = subscribers.indexOf(fn); if (i >= 0) subscribers.splice(i, 1) }
    },
    deliver,
    /** How long until the event would next be tried (test helper). */
    backoff,
    get subscriberCount () { return subscribers.length },
  })
}
