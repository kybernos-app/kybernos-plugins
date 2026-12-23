// The one outbox subscriber this lot ships (the spec, §4.4): it carries each evidence event to the business `signature_requests` mirror row.
//
// It is idempotent on the event id and never regresses a finished request — both guarantees live in the door's `mirrorApply` (modules/signatures.mjs), where the mirror
// update and its receipt commit in one transaction of the business file. This wrapper only decides what a failure means to the dispatcher:
//   - a retryable refusal (the business base is not ready yet, or it refused the write) THROWS, so the outbox keeps the event pending and tries again with backoff;
//   - a row the person has deleted (`gone`) is accepted, so the event is marked delivered and never retried: the mirror is a mirror, the person may remove a row.
// A throw never touches the evidence store: the dispatcher caught it, recorded the attempt on the event row, and the truth is untouched.

/**
 * A subscriber over the signatures door. `(event) => void`; the event is `{ id, type, payload: { recordId, … }, createdAt }` (outbox.mjs). `log` is optional.
 * Throws on a retryable failure so the outbox retries; returns on success or on a deleted mirror row.
 */
export function makeMirrorSubscriber (door, { log = () => {} } = {}) {
  return (event) => {
    const payload = event && event.payload && typeof event.payload === 'object' ? event.payload : {}
    const r = door.mirrorApply({ recordId: payload.recordId, eventId: event.id, type: event.type, at: event.createdAt })
    if (r.ok) return
    // a refusal the next delivery might clear: let the dispatcher record the attempt and retry
    log('mirror not updated for ' + event.type + ' (' + (r.error || 'failed') + '): ' + (r.message || ''))
    throw new Error('mirror update failed: ' + (r.error || 'failed'))
  }
}
