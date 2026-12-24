// The Projects module (projects.json) put into the business base, and the projects it holds opened through one door.
//
// A project names its customer by id: a contact of the core, person or company. Nothing of the contact is copied into the project: its name is read from the contact when asked
// (`customerOf`), and the contact's projects are a query over the link (`projectsOf`, the store's backlinks), never a list kept on both sides. The CRM is not needed to choose a
// contact: only the core's contact table is read. Reads never create a base; a published app's mirror is read only and the hosted copy owns its writes.
//
// A budget is a plain number beside its own currency code, because a money field of the store has one currency for every record: an empty currency stays empty, none is assumed.
// A base with an older version of the module is upgraded by `link` only (projects-upgrade.mjs), never by a read or by the write of a project.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlain, isUlid } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { ensureBusiness, installModule, languageOfDb, readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { upgradeProjects } from './projects-upgrade.mjs'
import { validateModule } from './spec.mjs'

export const PROJECTS_MODULE = 'projects'
export const PROJECT = 'project'
export const CUSTOMER = 'customer'
export const CORE_MODULE = 'core'
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (error, message, extra) => ({ ok: false, error, message, ...(extra || {}) })
const shape = (r) => ({ id: r.id, values: r.values, modified: r.modified })
const contactShape = (r) => ({ id: r.id, name: r.values.name, kind: r.values.kind === undefined ? null : r.values.kind })

/** The Projects module as shipped (`modules/projects.json`), raw. */
export const projectsManifest = () => JSON.parse(readFileSync(join(HERE, 'projects.json'), 'utf8'))

/**
 * `{ link, list, get, customerOf, projectsOf, create, update, remove }` over the business base's projects.
 * `options.db` (optional) binds the door to one business base: a workspace whose business base is another one, or none, is refused (`wrong_base` / `not_linked`).
 * `service` is the dbs service (deferred is fine).
 */
export function projectsDoor (service, options = {}) {
  const paths = () => pathsOf(service.dir)
  const bound = isPlain(options) && typeof options.db === 'string' && options.db !== '' ? options.db : null

  /** A module is active: the list says so on a local base; on a published app's mirror only the tables are readable, so the table stands for its module. */
  const moduleOn = (db, id) => {
    if (typeof db.modules === 'function') return db.modules().some((m) => m.id === id && m.state === 'active')
    if (db.published !== true) return false
    const table = id === CORE_MODULE ? 'contact' : id === PROJECTS_MODULE ? PROJECT : null
    return table !== null && findObject(db.objects(), table) !== undefined
  }

  /** The business base if it exists and has the core and the Projects module active: never creates a base, never writes. */
  const linked = () => {
    const known = readBusiness(paths().business)
    if (!isUlid(known.db)) return fail('not_linked', 'there is no business base yet')
    if (bound !== null && bound !== known.db) return fail('wrong_base', 'this door is not bound to the business base of this workspace')
    const r = service.byId(known.db)
    if (!r.ok) return fail('not_linked', 'the business base cannot be opened')
    if (r.db.info().archived !== null) return fail('archived', 'the business base is archived')
    if (!moduleOn(r.db, CORE_MODULE)) return fail('not_linked', 'the business base has no core')
    if (!moduleOn(r.db, PROJECTS_MODULE)) return fail('not_linked', 'the business base has no Projects module')
    return { ok: true, db: r.db, id: known.db }
  }

  /** A live contact of this base: null when the id is not one, the contact is gone, or it belongs to another base (an id only means something in its own base). */
  const contactIn = (db, id) => {
    if (!isUlid(id)) return null
    const rec = db.get('contact', id)
    return rec !== null && rec.deleted === null ? rec : null
  }

  /** A customer given to a write must be a live contact of this very base. `undefined` and `null` leave the link empty or unchanged. */
  const badCustomer = (db, values) => {
    if (!isPlain(values) || values.customer === undefined || values.customer === null) return null
    return contactIn(db, values.customer) === null ? { code: 'missing_contact', message: 'the customer is not a live contact of this business base' } : null
  }

  /** What the store's types cannot say: a progress is 0 to 100, a currency an ISO 4217 style code. Only on an up-to-date module: before, fields with these names are the person's own. */
  const badFigures = (db, values) => {
    if (!isPlain(values)) return null
    const { progress, currency } = values
    const range = typeof progress === 'number' && !(progress >= 0 && progress <= 100)
    const code = typeof currency === 'string' && currency !== '' && !/^[A-Z]{3}$/.test(currency)
    if (!range && !code) return null
    const entry = db.modules().find((m) => m.id === PROJECTS_MODULE)
    if (entry === undefined || entry.version !== projectsManifest().version) return null
    return { code: 'invalid', message: range ? 'progress: a number from 0 to 100' : 'currency: a code of three capital letters, like EUR' }
  }
  const badValues = (db, values) => badCustomer(db, values) || badFigures(db, values)

  const write = (fn) => {
    const b = linked()
    if (!b.ok) return b
    if (b.db.published === true) return fail('published', 'the app is published: its projects are written through the hosted app, not in the copy on this computer')
    const r = fn(b.db)
    return r.ok ? { ok: true, db: b.id, record: shape(r.record) } : fail(r.code || 'failed', r.message || 'the base refused it')
  }

  /** Installs the module in a base, or upgrades the older one it has, a copy of the base being kept first; or answers that it is already active. */
  const put = (base, manifest, by) => {
    if (base.db.published === true) return fail('published', 'the app is published: its structure is locked')
    const list = typeof base.db.modules === 'function' ? base.db.modules() : []
    const there = list.find((m) => m.id === manifest.id)
    if (there !== undefined && there.state === 'active') {
      const u = upgradeProjects({ db: base.db, manifest, snapshots: paths().snapshots(base.id), by })
      if (!u.ok) return fail(u.code, u.message, u.fields === undefined ? {} : { fields: u.fields })
      return { ok: true, db: base.id, installed: false, ...(u.upgraded === null ? {} : { upgraded: u.upgraded, snapshot: u.snapshot }) }
    }
    const v = validateModule(manifest, base.db.objects({ all: true }), { lang: languageOfDb(base.db) })
    if (!v.ok) return fail('invalid', String(v.errors[0] || 'the module does not fit'))
    const r = installModule({ db: base.db, module: v.resolved, source: 'shipped', by, snapshots: paths().snapshots(base.id) })
    return r.ok ? { ok: true, db: base.id, installed: r.installed === true, ...(r.reactivated === true ? { reactivated: true } : {}) } : fail(r.code || 'failed', r.message)
  }

  return Object.freeze({
    /**
     * Makes sure the business base exists and has the Projects module, up to date: `{ ok, db, installed, upgraded?: { from, to }, snapshot? }`. A copy of the base is kept before
     * the module goes in or is upgraded. An upgrade that does not fit is refused with the base as it was (`field_collision` names the `fields`, `unknown_version`, `unexpected_shape`…).
     */
    link ({ lang = 'en', by = 'projects' } = {}) {
      const p = paths()
      if (bound !== null) {
        const known = readBusiness(p.business)
        if (!isUlid(known.db)) return fail('not_linked', 'there is no business base yet')
        if (known.db !== bound) return fail('wrong_base', 'this door is not bound to the business base of this workspace')
      }
      const b = ensureBusiness({ service, file: p.business, lang, by, snapshotsRoot: join(p.root, 'versions'), preserveArchive: true })
      if (!b.ok) return fail(b.code === 'archived' ? 'archived' : 'failed', b.message || b.code)
      return put(b, projectsManifest(), by)
    },
    /** `{ ok: true, db, fields, records: [{ id, values, modified }] }`, the projects not deleted; `{ ok: false, error: 'not_linked' }` before `link`. */
    list () {
      const b = linked()
      if (!b.ok) return b
      const obj = b.db.objects().find((o) => o.key === PROJECT)
      if (obj === undefined) return fail('not_linked', 'the business base has no projects table')
      return { ok: true, db: b.id, fields: obj.fields.map((f) => ({ key: f.key, type: f.type, many: f.many === true })), records: b.db.list(PROJECT, {}).map(shape) }
    },
    /** One project by id: `{ ok: true, db, record }`, or `missing`. */
    get (id) {
      const b = linked()
      if (!b.ok) return b
      const rec = isUlid(id) ? b.db.get(PROJECT, id) : null
      if (rec === null || rec.deleted !== null) return fail('missing', 'no such project')
      return { ok: true, db: b.id, record: shape(rec) }
    },
    /** The current customer of a project, read from the contact when asked: `{ ok, db, project, customer }`, `customer` null when the project has none or it is gone. */
    customerOf (id) {
      const b = linked()
      if (!b.ok) return b
      const rec = isUlid(id) ? b.db.get(PROJECT, id) : null
      if (rec === null || rec.deleted !== null) return fail('missing', 'no such project')
      const contact = contactIn(b.db, rec.values[CUSTOMER])
      return { ok: true, db: b.id, project: shape(rec), customer: contact === null ? null : contactShape(contact) }
    },
    /** The projects whose customer is this contact: one query over the link (backlinks), nothing kept on the contact: `{ ok, db, contact, count, projects }`. */
    projectsOf (contactId) {
      const b = linked()
      if (!b.ok) return b
      const contact = contactIn(b.db, contactId)
      if (contact === null) return fail('missing_contact', 'no live contact of this business base has that id')
      const group = b.db.backlinks('contact', contactId, { limit: 200 }).find((g) => g.object === PROJECT && g.field === CUSTOMER)
      const count = group === undefined ? 0 : group.count
      const ids = group === undefined ? [] : group.ids
      const projects = ids.map((id) => b.db.get(PROJECT, id)).filter((r) => r !== null && r.deleted === null).map(shape)
      return { ok: true, db: b.id, contact: contactShape(contact), count, projects, ...(count > projects.length ? { truncated: true } : {}) }
    },
    /** A new project: `{ ok, db, record }`. Its customer, when given, must be a live contact of this base (`missing_contact`). */
    create (values, by = 'projects') {
      return write((db) => {
        const bad = badValues(db, values)
        return bad === null ? db.create(PROJECT, values, by) : bad
      })
    },
    /** Changes a project's fields; a customer given must be a live contact of this base. */
    update (id, values, by = 'projects') {
      return write((db) => {
        const bad = badValues(db, values)
        return bad === null ? db.update(PROJECT, id, values, by) : bad
      })
    },
    /** Deletes a project (kept and restorable, as the store does). */
    remove (id, by = 'projects') {
      return write((db) => db.remove(PROJECT, id, by))
    },
  })
}
