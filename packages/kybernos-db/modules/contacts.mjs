// The one contact list of the business base, opened to the other bundles through the seam (`globalThis[Symbol.for('kybernos.db')].contacts`).
//
// Owner decision 2026-12-08 (« option A »): the CRM app, the shop, the agency and Kaby share the base's Contacts table. Since 2026-12-22 its activities are rows too (`activities`);
// its contacts and companies are rows of that table (a company is a row whose « Kind » is company), with the CRM module's fields (stage, deal value, role…).
// The door only reaches the `contact` and `activity` tables of the business base, through the store's own calls, so every rule of the base still holds and its journal says who wrote.

import { isSample } from './rule-check.mjs'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isUlid } from '../core/index.mjs'
import { ensureBusiness, installModule, languageOfDb, readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { validateModule } from './spec.mjs'

export const CRM_MODULE = 'crm'
export const ACTIVITIES_MODULE = 'crm-activities'
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (error, message) => ({ ok: false, error, message })
const shape = (r) => ({ id: r.id, values: r.values, modified: r.modified })

/** The CRM module as shipped (`modules/crm.json`), raw. */
export const crmManifest = () => JSON.parse(readFileSync(join(HERE, 'crm.json'), 'utf8'))
/** The table of its activities (`modules/crm-activities.json`), raw. */
export const activitiesManifest = () => JSON.parse(readFileSync(join(HERE, 'crm-activities.json'), 'utf8'))

/** `{ list, create, update, remove, link, activities }` over the business base's contacts, `activities` being the same calls over the CRM's timeline. `service` is the dbs service (deferred is fine). */
export function contactsDoor (service, { hold } = {}) {
  const paths = () => pathsOf(service.dir)
  /** The business base if it exists and has the CRM module on, else null: reading never makes a base. */
  const linked = (id = CRM_MODULE) => {
    const known = readBusiness(paths().business)
    if (!isUlid(known.db)) return null
    const r = service.byId(known.db)
    if (!r.ok) return null
    const on = r.db.modules().some((m) => m.id === id && m.state === 'active')
    return on ? { db: r.db, id: known.db } : null
  }
  /** Where the base stands for a writer: `on`, `archived` (the person put the app away), `off` (its CRM module is turned off), `missing` (never made, or deleted for good) or `unreadable`. */
  const state = () => {
    const known = readBusiness(paths().business)
    if (!isUlid(known.db)) return 'missing'
    const r = service.byId(known.db)
    if (!r.ok) return r.code === 'unknown_db' ? 'missing' : 'unreadable'
    if (r.db.info().archived !== null) return 'archived'
    return linked() === null ? 'off' : 'on'
  }
  const write = (fn, id, change, by) => {
    const b = linked(id)
    if (b === null) return fail('not_linked', 'the business base has no CRM module')
    // what Kaby does with the CRM's own tools meets the rules that ask for an approval like the rest (held.mjs)
    if (by === 'kaby' && change !== undefined && typeof hold === 'function') {
      const held = hold(b.db, { via: 'chat', agent: { name: 'Kaby' } }, undefined, 'agent')
      const kept = held.take({ object: 'contact', ...change })
      if (kept !== null) {
        if (kept.held !== true) return fail(kept.error, kept.detail)
        const end = held.close()
        return fail('waiting', end.waiting === undefined ? end.waitingError : 'nothing is saved yet: the change waits for the person in « To approve »')
      }
    }
    const r = fn(b.db)
    return r.ok ? { ok: true, record: shape(r.record) } : { ...fail(r.code || 'failed', r.message || 'the base refused it'), ...(r.rule === undefined ? {} : { rule: r.rule }) }
  }
  /** Puts a shipped module in the base (a copy of the base is kept first), or answers that it is there: `{ ok, db, installed }`. */
  const put = (base, manifest, by) => {
    const there = base.db.modules().find((m) => m.id === manifest.id)
    if (there !== undefined && there.state === 'active') return { ok: true, db: base.id, installed: false }
    const v = validateModule(manifest, base.db.objects({ all: true }), { lang: languageOfDb(base.db) })
    if (!v.ok) return fail('invalid', String(v.errors[0] || 'the module does not fit'))
    const r = installModule({ db: base.db, module: v.resolved, source: 'shipped', by, snapshots: paths().snapshots(base.id) })
    return r.ok ? { ok: true, db: base.id, installed: r.installed === true } : fail(r.code || 'failed', r.message)
  }
  const activities = Object.freeze({
    /** Makes sure the table is there; `not_linked` while the CRM's contacts are not in the base. A module the person turned off stays off. */
    link ({ by = 'crm' } = {}) {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no CRM module')
      if (b.db.modules().some((m) => m.id === ACTIVITIES_MODULE && m.state !== 'active')) return fail('off', 'the module of the activities is turned off')
      return put(b, activitiesManifest(), by)
    },
    list () {
      const b = linked(ACTIVITIES_MODULE)
      return b === null ? fail('not_linked', 'the business base has no table of activities') : { ok: true, db: b.id, records: b.db.list('activity', {}).map(shape) }
    },
    create: (values, by = 'crm') => write((db) => db.create('activity', values, by), ACTIVITIES_MODULE),
    update: (id, values, by = 'crm') => write((db) => db.update('activity', id, values, by), ACTIVITIES_MODULE),
    remove: (id, by = 'crm') => write((db) => db.remove('activity', id, by), ACTIVITIES_MODULE),
    /** Brings back the deleted row of a CRM id (the last one deleted), with everything the CRM does not know of it; `missing` when there is none. */
    revive: (ref, by = 'crm') => write((db) => {
      const gone = db.list('activity', { deleted: true }).filter((r) => (r.values.crm_ref || r.id) === ref).sort((a, b) => (a.deleted.at < b.deleted.at ? 1 : -1))[0]
      return gone === undefined ? { ok: false, code: 'missing', message: 'no deleted row' } : db.restore('activity', gone.id, by)
    }, ACTIVITIES_MODULE),
  })
  return Object.freeze({
    activities,
    state,
    /** Takes the archived base back out: `{ ok, applied }`. */
    restore () {
      const known = readBusiness(paths().business)
      if (!isUlid(known.db)) return fail('not_linked', 'there is no business base')
      const r = service.unarchive(known.db)
      return r.ok ? { ok: true, applied: r.applied === true } : fail(r.code || 'failed', r.message || 'the base could not be restored')
    },
    /** Makes sure the business base exists and has the CRM module: `{ ok, db, installed }`. A copy of the base is kept before the module goes in. */
    link ({ lang = 'en', by = 'crm' } = {}) {
      const p = paths()
      const b = ensureBusiness({ service, file: p.business, lang, by, snapshotsRoot: join(p.root, 'versions') })
      if (!b.ok) return fail('failed', b.message || b.code)
      return put(b, crmManifest(), by)
    },
    /** The ids of the made-up contacts (sample-data.mjs), so that the CRM marks them. */
    samples () { const b = linked(); return b === null || b.db.samples === undefined || Object.keys(b.db.samples()).length === 0 ? [] : b.db.list('contact').filter((r) => isSample(r.created.by)).map((r) => r.id) },
    /** `{ ok: true, db, fields, records: [{ id, values, modified }] }`, the rows not deleted; `{ ok: false, error: 'not_linked' }` before `link`. */
    list () {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no CRM module')
      const obj = b.db.objects().find((o) => o.key === 'contact')
      if (obj === undefined) return fail('not_linked', 'the business base has no contacts table')
      return { ok: true, db: b.id, fields: obj.fields.map((f) => ({ key: f.key, type: f.type, many: f.many === true })), records: b.db.list('contact', {}).map(shape) }
    },
    create: (values, by = 'crm') => write((db) => db.create('contact', values, by), undefined, { op: 'create', values }, by),
    update: (id, values, by = 'crm') => write((db) => db.update('contact', id, values, by), undefined, { op: 'update', id, values }, by),
    remove: (id, by = 'crm') => write((db) => db.remove('contact', id, by), undefined, { op: 'delete', id }, by),
  })
}
