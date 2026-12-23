// kybernos-db esign: the evidence store of the native e-signature, its append-only audit chain, its `verify`, and the outbox that keeps the business base in step.
// Lot 1 only: no UI, no routes, no module manifest, no PDF stamping, no provider but « native ». Needs node:sqlite and a disk.

export { openEvidence, STATUSES, FIELD_KINDS, EVENT_TYPES, DEFAULT_TTL_MS } from './store.mjs'
export { makeDispatcher } from './outbox.mjs'
export { canonical, sha256hex, verifyDigest } from './keys.mjs'
