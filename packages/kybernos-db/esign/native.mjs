// The provider seam of the e-signature and its one implementation, « native » (the spec, §4.5).
//
// A provider is the backend that holds a signing request and tells us when it moves: `{ create, send, status, cancel, ingest }`. The seam exists so that a hosted
// backend (Documenso, a later lot) can slot in behind the same four verbs without the service above it changing. `send` is kept apart from `create` here because the
// native backend has a draft step — the person places the fields between creating the request and sending it (§4.6) — where a hosted backend collapses the two into
// `create`; the extra verb is additive and a hosted provider may make it a no-op.
//
// `native` wraps lot 1's evidence store (store.mjs): it is the truth, and this provider never copies it into the business base — that is the mirror subscriber's job,
// through the outbox. A read (`status`) returns only what a request shows to the outside (store.getRequest), which carries no token, no other signer's details and
// nothing of the audit chain. `ingest` has nothing to do for native: signing happens on this computer and the store emits the events directly, so there is no inbound
// webhook to translate; it answers `unsupported` rather than pretend.

const refuse = (code, message) => ({ ok: false, code, message })

/**
 * The native provider over an evidence store. `store` is a getter `() => <evidence store>` (store.mjs), so the file is opened only when a request is first made.
 * Returns `{ create, send, status, cancel, ingest }`.
 */
export function makeNativeProvider ({ store }) {
  const get = typeof store === 'function' ? store : () => store
  return Object.freeze({
    /**
     * Creates a draft in the evidence store: the original kept and hashed, the signers and the fields placed. No token yet (a draft is not sent).
     * `{ recordId?, document (bytes), title?, signers: [{ contactId?, name?, email? }], fields: [{ signerIndex?, kind, page, x, y, w, h }], by? }`.
     * `signerIndex` points a field at the signer added at that position. Answers `{ ok, ref, status: 'draft', signers: [{ id, contactId }] }` or the store's refusal.
     */
    create ({ recordId = null, document, title = null, signers = [], fields = [], by = 'owner' } = {}) {
      // one transaction in the store: a refused signer or field leaves no half-made evidence behind
      const r = get().createDraft({ recordId, document, title, by, signers: Array.isArray(signers) ? signers : [], fields: Array.isArray(fields) ? fields : [] })
      return r.ok ? { ok: true, ref: r.request.id, status: 'draft', signers: r.signers } : r
    },

    /**
     * Sends a draft: a fresh one-time token per signer, status `sent`, a `signature.sent` event. This is NOT a read: it returns the raw tokens the one time they are
     * seen (the evidence store's own contract), for the local signing link lot 3 builds. The service never hands these up to a route. `{ ok, tokens }` or a refusal.
     */
    send (ref, { expiresInMs, by = 'owner', approve } = {}) {
      // `approve` must reach the store: it is what ties the sending to the very draft the person was shown
      return get().send(ref, { ...(expiresInMs !== undefined ? { expiresInMs } : {}), by, approve })
    },

    /** Where a request stands, as the outside may see it (no token): `{ ok, request }` or `{ ok: false, code: 'missing' }`. */
    status (ref) {
      const r = get().getRequest(ref)
      return r === null ? refuse('missing', 'no such request') : { ok: true, request: r }
    },

    /** The owner cancels a request that has not completed: tokens die, status `cancelled`, a `signature.cancelled` event. `{ ok }` or a refusal. */
    cancel (ref, { by = 'owner', reason = null } = {}) {
      return get().cancel(ref, { by, reason })
    },

    /** No inbound webhook for native: signing is local and the store emits the events itself. A hosted provider overrides this. */
    ingest () {
      return refuse('unsupported', 'the native provider has no inbound webhook; signing happens on this computer')
    },
  })
}
