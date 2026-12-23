// kybernos-db esign: the evidence store of the native e-signature, its append-only audit chain, its `verify`, and the outbox that keeps the business base in step.
// Lot 1: the evidence store, the audit chain, verify, the outbox. Lot 2 adds the provider seam (native), the service that joins the evidence store, the provider and the
// business mirror, and the outbox subscriber that writes the mirror row. Lot 3 adds the signer's side: the rules of a signature (ink.mjs), the PDF stamping and the certificate
// (pdf.mjs, over the vendored pdf-lib), the token-only routes (sign-routes.mjs) and the page they serve (page/). Lot 4 adds the owner's screen (page/owner.mjs) and its approval, and each signer's own key to the signed copy. No provider but « native ». Needs node:sqlite and a disk.

export { openEvidence, STATUSES, FIELD_KINDS, EVENT_TYPES, DEFAULT_TTL_MS } from './store.mjs'
export { makeDispatcher } from './outbox.mjs'
export { canonical, sha256hex, verifyDigest } from './keys.mjs'
export { makeNativeProvider } from './native.mjs'
export { makeMirrorSubscriber } from './mirror.mjs'
export { makeSignatures } from './service.mjs'
