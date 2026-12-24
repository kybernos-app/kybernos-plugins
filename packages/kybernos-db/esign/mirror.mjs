// The one outbox subscriber this lot ships (the spec, §4.4): it carries each evidence event to the business `signature_requests` mirror row.
//
// It is idempotent on the event id and never regresses a finished request — both guarantees live in the door's `mirrorApply` (modules/signatures.mjs), where the mirror
// update and its receipt commit in one transaction of the business file. This wrapper only decides what a failure means to the dispatcher:
//   - a retryable refusal (the business base is not ready yet, or it refused the write) THROWS, so the outbox keeps the event pending and tries again with backoff;
//   - a row the person has deleted (`gone`) is accepted, so the event is marked delivered and never retried: the mirror is a mirror, the person may remove a row.
// A throw never touches the evidence store: the dispatcher caught it, recorded the attempt on the event row, and the truth is untouched.

const fileTitle = (title) => String(title || '').replace(/[\u0000-\u001f\u007f-\u009f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.pdf$/i, '').slice(0, 120).trim() || 'document'
/** The names the two files are saved under: the request's title without what a file name cannot hold. */
export const originalName = (title) => fileTitle(title) + '.pdf'
export const signedName = (title) => fileTitle(title) + ' (signed).pdf'

/**
 * A subscriber over the signatures door. `(event) => void`; the event is `{ id, type, payload: { recordId, … }, createdAt }` (outbox.mjs). `log` is optional.
 * `sealed(requestId)` gives the signed copy of a completed request once its evidence checks (store.mjs `sealed`): the row says « signed » and holds the copy in one write, and a
 * request whose evidence does not match never says « signed ».
 * Throws on a retryable failure so the outbox retries; returns on success or on a deleted mirror row.
 */
export function makeMirrorSubscriber (door, { log = () => {}, sealed = null } = {}) {
  return (event) => {
    const payload = event && event.payload && typeof event.payload === 'object' ? event.payload : {}
    let signed = null
    if (event.type === 'signature.completed' && sealed !== null) {
      const s = sealed(payload.requestId)
      if (!s.ok) { log('a completed request was not mirrored: ' + s.message); throw new Error('mirror update failed: ' + s.message) }
      signed = { bytes: s.bytes, name: signedName(s.title) }
    }
    const r = door.mirrorApply({ recordId: payload.recordId, eventId: event.id, type: event.type, at: event.createdAt, signed })
    if (r.ok && r.unattached !== undefined) log('the signed copy was not attached to its row: ' + r.unattached)
    if (r.ok) return
    // a refusal the next delivery might clear: let the dispatcher record the attempt and retry
    log('mirror not updated for ' + event.type + ' (' + (r.error || 'failed') + '): ' + (r.message || ''))
    throw new Error('mirror update failed: ' + (r.error || 'failed'))
  }
}
