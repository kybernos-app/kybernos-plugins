// The business-base door of the e-signature mirror (the spec, §4.1–§4.4): the manifest `signatures.json`, the install of its module on the one business base, and the
// bridge the signature service and the outbox write the `signature_requests` row through.
//
// Two stores, one truth: the evidence store (esign/store.mjs) is the truth and no one edits it by hand; this table is the MIRROR the person reads and filters. A change
// here never changes the evidence. The outbox is what keeps the two in step (the evidence file and the business file are two SQLite files, so no transaction spans them).
//
// `mirrorApply` is the mirror subscriber's one write. It is idempotent and never regresses a finished request:
//   - the business op-ledger (store/db.mjs `apply`) is this consumer's RECEIPT, keyed by the evidence event id; the mirror row update and that receipt commit in the SAME
//     transaction of the SAME file, so a delivery that already landed is a no-op and no cross-file transaction is claimed;
//   - a stale or out-of-order event (a `viewed` after `completed`) changes nothing: the status only moves forward, and `completed`, `declined` and `cancelled` are final.
// The service's own bridge writes (`createMirror`, `setRef`) are plain business writes; they touch no evidence and raise no event, so a manual edit of the mirror never
// loops back (« Do not create events for arbitrary manual edits of the mirror table »).

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildUpdate, isUlid } from '../core/index.mjs'
import { ensureBusiness, installModule, languageOfDb, readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { contractSigned } from './office-rows.mjs'
import { validateModule } from './spec.mjs'

export const SIGNATURES_MODULE = 'signatures'
export const MIRROR_OBJECT = 'signature_requests'
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (error, message) => ({ ok: false, error, message })
const shape = (r) => ({ id: r.id, values: r.values, modified: r.modified })

// How far a request has come: the status only moves forward, and the last three are final (§4.4, « completed never regressed by a stale event »).
const RANK = { draft: 0, sent: 1, viewed: 2, completed: 3 }
const FINAL = new Set(['completed', 'declined', 'cancelled'])

/** The change an event asks the mirror row for, or `null` when the event is stale, already applied or would move a finished request backwards. */
function planChange (type, current, dateStr) {
  const cur = typeof current === 'string' && RANK[current] !== undefined ? current : (FINAL.has(current) ? current : 'draft')
  const onDate = (field) => (typeof dateStr === 'string' ? { [field]: dateStr } : {})
  switch (type) {
    case 'signature.created': return null // the service writes the draft row synchronously; a created event (a future provider) only re-asserts the draft
    case 'signature.sent': return FINAL.has(cur) || (RANK[cur] ?? 0) >= RANK.sent ? null : { status: 'sent', ...onDate('sent_on') }
    case 'signature.viewed': return FINAL.has(cur) || (RANK[cur] ?? 0) >= RANK.viewed ? null : { status: 'viewed' }
    case 'signature.completed': return FINAL.has(cur) ? null : { status: 'completed', ...onDate('completed_on') }
    case 'signature.declined': return FINAL.has(cur) ? null : { status: 'declined' }
    case 'signature.cancelled': return FINAL.has(cur) ? null : { status: 'cancelled' }
    default: return null
  }
}

/** The signatures module as shipped (`modules/signatures.json`), raw (labels in pairs). */
export const signaturesManifest = () => JSON.parse(readFileSync(join(HERE, 'signatures.json'), 'utf8'))

/**
 * `{ link, list, createMirror, setRef, removeMirror, mirrorApply, get }` over the business base's `signature_requests` table. `service` is the dbs service (deferred is fine).
 * Nothing here ever returns a token: the mirror holds none (the token lives only as a hash in the evidence store).
 */
export function signaturesDoor (service) {
  const paths = () => pathsOf(service.dir)
  /** The business base if it exists and has the signatures module on, else null: reading never makes a base. */
  const linked = () => {
    const known = readBusiness(paths().business)
    if (!isUlid(known.db)) return null
    const r = service.byId(known.db)
    if (!r.ok || r.db.info().archived !== null) return null
    const on = r.db.modules().some((m) => m.id === SIGNATURES_MODULE && m.state === 'active')
    return on ? { db: r.db, id: known.db } : null
  }
  const mirrorObject = (db) => db.objects().find((o) => o.key === MIRROR_OBJECT)

  return Object.freeze({
    /** Makes sure the business base exists and has the signatures module: `{ ok, db, installed }`. A copy of the base is kept before the module goes in. */
    link ({ lang = 'en', by = 'esign' } = {}) {
      const p = paths()
      const b = ensureBusiness({ service, file: p.business, lang, by, snapshotsRoot: join(p.root, 'versions'), preserveArchive: true })
      if (!b.ok) return fail(b.code === 'archived' ? 'archived' : 'failed', b.message || b.code)
      const there = b.db.modules().find((m) => m.id === SIGNATURES_MODULE)
      if (there !== undefined && there.state === 'active') return { ok: true, db: b.id, installed: false }
      const v = validateModule(signaturesManifest(), b.db.objects({ all: true }), { lang: languageOfDb(b.db) })
      if (!v.ok) return fail('invalid', String(v.errors[0] || 'the signatures module does not fit'))
      const r = installModule({ db: b.db, module: v.resolved, source: 'shipped', by, snapshots: p.snapshots(b.id) })
      return r.ok ? { ok: true, db: b.id, installed: r.installed === true } : fail(r.code || 'failed', r.message)
    },
    /** `{ ok: true, db, records: [{ id, values, modified }] }`, the rows not deleted; `{ ok: false, error: 'not_linked' }` before `link`. No token is ever in a row. */
    list () {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      return { ok: true, db: b.id, records: b.db.list(MIRROR_OBJECT, {}).map(shape) }
    },
    /** One mirror row, or null; `{ ok: false, error: 'not_linked' }` before `link`. */
    get (id) {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const r = b.db.get(MIRROR_OBJECT, id)
      return { ok: true, record: r === null ? null : shape(r) }
    },
    /** Writes the draft mirror row for a new request (status `draft`, the signers linked to their contacts). A service write, not an event. `{ ok, record }`. */
    createMirror ({ title = null, signerContactIds = [], by = 'esign' } = {}) {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const signers = (Array.isArray(signerContactIds) ? signerContactIds : []).filter((x) => isUlid(x))
      const r = b.db.create(MIRROR_OBJECT, { title, status: 'draft', ...(signers.length ? { signers } : {}) }, by)
      return r.ok ? { ok: true, db: b.id, record: shape(r.record) } : fail(r.code || 'failed', r.message || (r.errors && r.errors[0] && r.errors[0].message))
    },
    /**
     * Records on a mirror row the id it has in the evidence store and, with `original` (`{ bytes, name }`), a copy of the document: read like every file of a row, behind DSH's signed
     * session. A service write, not an event. `{ ok, record }`.
     */
    setRef (id, ref, by = 'esign', original = null) {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const values = { request_ref: ref }
      const field = original === null ? undefined : mirrorObject(b.db)?.fields.find((f) => f.key === 'document' && f.type === 'attachment')
      if (field !== undefined) {
        const put = b.db.attach(original.bytes, { name: original.name, type: 'application/pdf' }, field.maxBytes)
        if (!put.ok) { b.db.update(MIRROR_OBJECT, id, values, by); return fail(put.code || 'failed', put.message) }
        values.document = [put.file]
      }
      const r = b.db.update(MIRROR_OBJECT, id, values, by)
      return r.ok ? { ok: true, record: shape(r.record) } : fail(r.code || 'failed', r.message)
    },
    /** The title and the signers of a draft's row, after the draft was changed. A row the person removed is left alone. `{ ok }`. */
    updateMirror (id, { title, signerContactIds }, by = 'esign') {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const row = isUlid(id) ? b.db.get(MIRROR_OBJECT, id) : null
      if (row === null || row.deleted !== null) return { ok: true, gone: true }
      const r = b.db.update(MIRROR_OBJECT, id, { title, signers: signerContactIds.length > 0 ? signerContactIds : null }, by)
      return r.ok ? { ok: true } : fail(r.code || 'failed', r.message)
    },
    /** Whether the base has the module on. */
    isLinked: () => linked() !== null,
    /** The name and the e-mail of a contact of the base, or null. For the host only: an agent is never handed what this reads. */
    contact (id) {
      const known = readBusiness(paths().business)
      const t = isUlid(known.db) && isUlid(id) ? service.byId(known.db) : { ok: false }
      const row = t.ok ? t.db.get('contact', id) : null
      return row === null || row.deleted !== null ? null : { name: row.values.name, email: row.values.email }
    },
    /** Removes a mirror row (used to clean up when the evidence request could not be made). A service write, not an event. */
    removeMirror (id, by = 'esign') {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const r = b.db.remove(MIRROR_OBJECT, id, by)
      return r.ok ? { ok: true } : fail(r.code || 'failed', r.message)
    },
    /**
     * The mirror subscriber's one write: move the row `recordId` forward for the evidence event `eventId` of type `type`, stamped `at` (an ISO timestamp). Idempotent on
     * the event id (the business op-ledger is the receipt) and never regresses a finished request. `{ ok: true, applied }`, `{ ok: true, gone: true }` when the person has
     * deleted the row, or `{ ok: false, error }` for a retryable failure (no base yet, the base refused). `signed` (`{ bytes, name }`) is the signed copy a completed request
     * brings: it goes in the same write as the status. A copy the row cannot hold (over the size of an attachment) leaves the status to move alone, and `unattached` says why.
     */
    mirrorApply ({ recordId, eventId, type, at, signed = null } = {}) {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no signatures module')
      const obj = mirrorObject(b.db)
      if (obj === undefined) return fail('not_linked', 'the business base has no signatures table')
      if (!isUlid(recordId)) return { ok: true, gone: true, applied: false } // an event with no mirror row (a request made outside the service): nothing to mirror
      const before = b.db.get(MIRROR_OBJECT, recordId)
      if (before === null || before.deleted !== null) return { ok: true, gone: true, applied: false } // the person removed the mirror row: not an error, nothing to do
      const changes = planChange(type, before.values.status, typeof at === 'string' ? at.slice(0, 10) : undefined)
      if (changes === null) return { ok: true, applied: false } // stale, already there, or would move a finished request backwards
      let unattached
      const copy = signed === null || changes.status !== 'completed' ? undefined : obj.fields.find((f) => f.key === 'signed_document' && f.type === 'attachment')
      if (copy !== undefined) {
        const put = b.db.attach(signed.bytes, { name: signed.name, type: 'application/pdf' }, copy.maxBytes)
        if (put.ok) changes.signed_document = [put.file]
        else if (put.code === 'too-big') unattached = put.message
        else return fail(put.code || 'failed', put.message || 'the signed copy was not stored')
      }
      const stamp = typeof at === 'string' ? at : before.modified.at
      const built = buildUpdate(obj, before, changes, { id: eventId, by: 'esign', at: stamp })
      if (!built.ok) return fail('invalid', 'the mirror update does not fit: ' + ((built.errors[0] && built.errors[0].message) || ''))
      if (built.op === null) return { ok: true, applied: false }
      const r = b.db.apply(built.op) // idempotent on eventId; the ops row is the receipt, written with the update in one transaction (store/db.mjs)
      if (r.ok && changes.status === 'completed') contractSigned(b.db, recordId, String(stamp).slice(0, 10))
      return r.ok ? { ok: true, applied: r.applied, ...(unattached === undefined ? {} : { unattached }) } : fail(r.code || 'failed', r.message || 'the base refused the mirror update')
    },
  })
}
