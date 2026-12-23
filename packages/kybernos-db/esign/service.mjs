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
import { MAX_ATTACHMENT_BYTES } from '../core/index.mjs'
import { cleanLine } from './ink.mjs'
import { originalName } from './mirror.mjs'

export const SIGNERS_MAX = 20
export const FIELDS_MAX = 200
const NOT_A_PDF = 'the document is a PDF that opens without a password'
const refuse = (code, message) => ({ ok: false, code, message })
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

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

  /**
   * A title, signers and fields as they will be kept, checked against the document, or a refusal. A signer is a contact of the base (`contactId`: their name and e-mail are read from the
   * contact where the caller gives none, and kept as they were that day) or a name and an e-mail.
   */
  const partsOf = async (bytes, { title, signers, fields }) => {
    const { fieldProblem, openPdf } = await import('./pdf.mjs') // half a megabyte of PDF library: read on first use, never when DSH starts
    const pdf = await openPdf(bytes)
    if (!pdf.ok) return refuse(pdf.code, pdf.code === 'already-signed' ? 'this PDF already carries a digital signature, and adding one here would break it' : NOT_A_PDF)
    const people = Array.isArray(signers) ? signers.filter(isPlain) : []
    const places = (Array.isArray(fields) ? fields.filter(isPlain) : []).map((f) => ({ page: 1, x: 0, y: 0, w: 0, h: 0, ...f }))
    if (people.length > SIGNERS_MAX) return refuse('signer', 'a request has at most ' + SIGNERS_MAX + ' signers')
    if (places.length > FIELDS_MAX) return refuse('field', 'a request has at most ' + FIELDS_MAX + ' fields')
    const kept = []
    for (const s of people) {
      const contact = typeof s.contactId === 'string' ? door.contact(s.contactId) : null
      if (typeof s.contactId === 'string' && contact === null) return refuse('signer', 'no such contact')
      const name = cleanLine(s.name).slice(0, 200) || (contact !== null ? cleanLine(contact.name) : '')
      const email = cleanLine(s.email).slice(0, 254) || (contact !== null ? cleanLine(contact.email) : '')
      if (name === '') return refuse('signer', 'a signer has a name')
      kept.push({ ...(typeof s.id === 'string' ? { id: s.id } : {}), contactId: contact === null ? null : s.contactId, name, email: email === '' ? null : email })
    }
    const misplaced = fieldProblem(places, pdf.doc.getPageCount())
    if (misplaced !== null) return refuse('field', misplaced)
    if (places.some((f) => f.signerIndex !== undefined && f.signerIndex !== null && kept[f.signerIndex] === undefined)) return refuse('signer', 'a field points at a signer who is not there')
    return { ok: true, title: cleanLine(title).slice(0, 200) || null, signers: kept, fields: places }
  }
  const contactsOf = (signers) => [...new Set(signers.map((s) => s.contactId).filter((x) => typeof x === 'string'))]

  return Object.freeze({
    /**
     * Creates a draft request for a document and its signers. `{ document (bytes), title?, signers: [{ contactId?, name?, email? }], fields?, lang?, by? }`. The draft mirror
     * row is written first (it carries the signers as a link to their contacts), then the evidence request, then the two are bridged. `{ ok, requestId, recordId, status }`.
     * A document that could not be stamped at the end (not a PDF, damaged, locked) and a field outside its pages are refused here, before anybody is asked to sign.
     */
    async create ({ document, title: givenTitle = null, signers: givenSigners = [], fields: givenFields = [], lang = 'en', by = 'owner' } = {}) {
      if (!(document instanceof Uint8Array)) return refuse('document', NOT_A_PDF)
      if (document.length > MAX_ATTACHMENT_BYTES) return refuse('too-big', 'a document is at most ' + MAX_ATTACHMENT_BYTES + ' bytes')
      const parts = await partsOf(document, { title: givenTitle, signers: givenSigners, fields: givenFields })
      if (!parts.ok) return parts
      const { title, signers, fields } = parts
      const link = door.link({ lang, by })
      if (!link.ok) return link
      const mirror = door.createMirror({ title, signerContactIds: contactsOf(signers), by })
      if (!mirror.ok) return mirror
      const recordId = mirror.record.id
      const undo = () => { try { door.removeMirror(recordId, by) } catch (e) { /* leave the orphan draft for the owner to clear */ } }
      let made
      try { made = provider.create({ recordId, document, title, signers, fields, by }) } catch (e) { undo(); throw e }
      if (!made.ok) { undo(); return made }
      // the original goes on the row only now: a draft that was refused never leaves a copy of the document in the base
      const bridged = door.setRef(recordId, made.ref, by, { bytes: document, name: originalName(title) })
      if (!bridged.ok) log('the evidence id and the original were not written on the mirror row ' + recordId + ': ' + (bridged.message || bridged.error))
      return { ok: true, requestId: made.ref, recordId, status: 'draft', signers: made.signers, ...(bridged.ok ? {} : { unattached: true }) }
    },

    /** Turns the signatures module on in the business base (a copy of the base is kept first): `{ ok, db }`. The person's own click, from the page. */
    start ({ lang = 'en', by = 'person' } = {}) { return door.link({ lang, by }) },
    /** Whether the base has the signatures module on. */
    started () { return door.isLinked() },

    /** The requests as their owner's screen shows them, newest first, read from the evidence and not from the table a person can edit: no token, no drawing. */
    requests () { return { ok: true, requests: open().store.ownerRequests() } },
    request (requestId) { const r = open().store.ownerRequest(requestId); return r === null ? refuse('missing', 'no such request') : { ok: true, request: r } },

    /** Saves a draft: its title, its signers and its fields, whole. The row follows. `{ ok, request }` (with the `digest` that `send` wants back) or a refusal. */
    async save (requestId, { title, signers, fields } = {}, by = 'person') {
      const original = open().store.original(requestId)
      if (!original.ok) return original
      const parts = await partsOf(original.bytes, { title, signers, fields })
      if (!parts.ok) return parts
      const r = open().store.updateDraft(requestId, { title: parts.title, signers: parts.signers, fields: parts.fields })
      if (!r.ok) return r
      const row = door.updateMirror(r.request.recordId, { title: parts.title, signerContactIds: contactsOf(parts.signers) }, by)
      if (!row.ok) log('the row of a draft did not follow: ' + (row.message || row.error))
      return r
    },

    /** A new link for a signer who has not signed (store.mjs `renew`): the one before is dead. `{ ok, token }` or a refusal. */
    renew (requestId, signerId, opts = {}) { return open().store.renew(requestId, signerId, opts) },
    /** The original, for its owner, checked against its hash. */
    original (requestId) { return open().store.original(requestId) },
    /** The sealed copy, for its owner, once everybody signed and only when the evidence checks. */
    sealed (requestId) { return open().store.sealed(requestId) },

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
      /** The sealed copy, with the key the signer got when they signed (never the token they signed with): store.mjs `copyFor`. */
      copy (key, meta) { return open().store.copyFor(key, meta) },
    }),

    /** The evidence store itself, for the tests and the preview: the person-facing API never takes a token. */
    evidence () { return open().store },

    close () { try { if (store !== null) store.close() } catch (e) { /* never opened or already closed */ } },
  })
}
