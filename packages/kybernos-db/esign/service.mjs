// The e-signature service (the spec, §4.1–§4.6): it joins the evidence store (the truth), the provider seam and the business-base mirror, and it is what the routes and,
// later, the agent tools call. It owns no new data of its own: a request's evidence lives in the evidence store, its mirror in the business base, the two kept in step by
// the outbox.
//
// What the person does here (§4.6): create a request for a document (with the signers, as snapshots of their contacts, and the fields), send it, read where it stands,
// cancel it, verify it. Sending is the one moment a token exists; it is returned by `send` (the evidence store's own contract) for the local signing link lot 3 will
// build, and it is NEVER returned by a read (`status`, `list`): those carry no token. The evidence store stays authoritative — the mirror is only written from the outbox
// (`deliver`) and by this service's own bridge writes (the draft row, the evidence id), never the other way round.
//
// Nothing is opened at construction: the evidence file (its db, its key, mode 0600) is made when the first request is created or the first delivery runs. `deliver` is
// both the steady-state push to the mirror and the start-up replay of whatever a crash left undelivered.

import { makeDispatcher } from './outbox.mjs'
import { openEvidence } from './store.mjs'
import { makeNativeProvider } from './native.mjs'
import { makeMirrorSubscriber } from './mirror.mjs'
import { signaturesDoor } from '../modules/signatures.mjs'

/**
 * `makeSignatures({ service, paths, ports?, log? })`. `service` is the dbs service, `paths` is `pathsOf(dbsDir)` (its `esign` folder holds the evidence store), `ports` is
 * `{ now?, random? }` for the evidence store (a test's clock), `log` optional. Returns `{ create, send, status, cancel, list, verify, deliver, signer, evidence, close }`.
 */
export function makeSignatures ({ service, paths, ports = {}, log = () => {} }) {
  const now = typeof ports.now === 'function' ? ports.now : Date.now
  const door = signaturesDoor(service)
  let store = null
  let dispatcher = null
  // The evidence store opens on first use: nothing is read or written at host boot.
  const open = () => {
    if (store === null) {
      store = openEvidence({ dir: paths.esign, ports })
      dispatcher = makeDispatcher({ store, now })
      dispatcher.subscribe(makeMirrorSubscriber(door, { log, sealed: (id) => store.sealed(id) }))
    }
    return { store, dispatcher }
  }
  const provider = makeNativeProvider({ store: () => open().store })
  // Push every undelivered event to the mirror now; never throws (a subscriber failure is recorded on its row and retried on the next call). The start-up replay too.
  const deliver = () => { try { return open().dispatcher.deliver() } catch (e) { log('deliver failed: ' + ((e && e.message) || e)); return { delivered: 0, failed: 0, skipped: 0 } } }

  return Object.freeze({
    /**
     * Creates a draft request for a document and its signers. `{ document (bytes), title?, signers: [{ contactId?, name?, email? }], fields?, lang?, by? }`. The draft mirror
     * row is written first (it carries the signers as a link to their contacts), then the evidence request, then the two are bridged. `{ ok, requestId, recordId, status }`.
     * A document that could not be stamped at the end (not a PDF, damaged, locked) and a field outside its pages are refused here, before anybody is asked to sign.
     */
    async create ({ document, title = null, signers = [], fields = [], lang = 'en', by = 'owner' } = {}) {
      const { fieldProblem, openPdf } = await import('./pdf.mjs') // read on first use, never when DSH starts
      const pdf = document instanceof Uint8Array ? await openPdf(document) : null
      if (pdf === null) return { ok: false, code: 'document', message: 'the document is a PDF that opens without a password' }
      const misplaced = fieldProblem((Array.isArray(fields) ? fields : []).map((f) => ({ page: 1, x: 0, y: 0, w: 0, h: 0, ...f })), pdf.getPageCount())
      if (misplaced !== null) return { ok: false, code: 'field', message: misplaced }
      const link = door.link({ lang, by })
      if (!link.ok) return link
      const signerContactIds = (Array.isArray(signers) ? signers : []).map((s) => s && s.contactId).filter((x) => typeof x === 'string')
      const mirror = door.createMirror({ title, signerContactIds, by })
      if (!mirror.ok) return mirror
      const recordId = mirror.record.id
      const undo = () => { try { door.removeMirror(recordId, by) } catch (e) { /* leave the orphan draft for the owner to clear */ } }
      let made
      try { made = provider.create({ recordId, document, title, signers, fields, by }) } catch (e) { undo(); throw e }
      if (!made.ok) { undo(); return made }
      const bridged = door.setRef(recordId, made.ref, by)
      if (!bridged.ok) log('the evidence id was not written on the mirror row ' + recordId + ': ' + (bridged.message || bridged.error))
      return { ok: true, requestId: made.ref, recordId, status: 'draft', signers: made.signers }
    },

    /**
     * Sends a draft (§4.6). Returns the one-time tokens (the evidence store's contract) for the local signing link lot 3 builds — this is not a read; the routes never
     * expose it. The mirror's `sent`/`sent_on` follow through the outbox (`deliver`). `{ ok, tokens }` or a refusal.
     */
    send (requestId, opts = {}) {
      const r = provider.send(requestId, opts)
      if (r.ok) deliver()
      return r
    },

    /** Where a request stands, as the person may see it: no token, no other signer's details, nothing of the evidence chain. `{ ok, request }` or `{ ok: false, code }`. */
    status (requestId) { return provider.status(requestId) },

    /** The owner cancels a request that has not completed; the mirror's `cancelled` follows through the outbox. `{ ok }` or a refusal. */
    cancel (requestId, opts = {}) {
      const r = provider.cancel(requestId, opts)
      if (r.ok) deliver()
      return r
    },

    /** The mirror rows the person reads and filters (no token). `{ ok, records }` or `{ ok: false, error: 'not_linked' }`. */
    list () { return door.list() },

    /** Checks a request against its own evidence and names the first thing that does not match (store.mjs `verify`). */
    verify (requestId) { return open().store.verify(requestId) },

    /** Push undelivered events to the mirror (steady state and start-up replay). `{ delivered, failed, skipped }`. */
    deliver,

    /**
     * What the signing surface may do (esign/sign-routes.mjs), each with a signer's token and nothing else: open their request, read the document, sign, decline. The mirror
     * follows at once through the outbox. No call here lists anything or takes a request id.
     */
    signer: Object.freeze({
      open (token, meta) { const r = open().store.view(token, meta); if (r.ok) deliver(); return r },
      document (token) { return open().store.documentFor(token) },
      async sign (token, input) { const r = await open().store.sign(token, input); if (r.ok) deliver(); return r },
      decline (token, input) { const r = open().store.decline(token, input); if (r.ok) deliver(); return r },
    }),

    /** The evidence store itself, for the tests and the preview: the person-facing API never takes a token. */
    evidence () { return open().store },

    close () { try { if (store !== null) store.close() } catch (e) { /* never opened or already closed */ } },
  })
}
