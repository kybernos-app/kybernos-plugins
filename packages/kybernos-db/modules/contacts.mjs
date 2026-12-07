// The one contact list of the business base, opened to the other bundles through the seam (`globalThis[Symbol.for('kybernos.db')].contacts`).
//
// Owner decision 2026-12-08 (« option A »): the CRM app, the shop, the agency and Kaby share the base's Contacts table. The CRM keeps its own file for its activities;
// its contacts and companies are rows of that table (a company is a row whose « Kind » is company), with the CRM module's fields (stage, deal value, role…).
// The door only reaches the `contact` table of the business base, through the store's own calls, so every rule of the base still holds and its journal says who wrote.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isUlid } from '../core/index.mjs'
import { ensureBusiness, installModule, languageOfDb, readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { validateModule } from './spec.mjs'

export const CRM_MODULE = 'crm'
const HERE = dirname(fileURLToPath(import.meta.url))
const fail = (error, message) => ({ ok: false, error, message })
const shape = (r) => ({ id: r.id, values: r.values, modified: r.modified })

/** The CRM module as shipped (`modules/crm.json`), raw. */
export const crmManifest = () => JSON.parse(readFileSync(join(HERE, 'crm.json'), 'utf8'))

/** `{ list, create, update, remove, link }` over the business base's contacts. `service` is the dbs service (deferred is fine). */
export function contactsDoor (service) {
  const paths = () => pathsOf(service.dir)
  /** The business base if it exists and has the CRM module on, else null: reading never makes a base. */
  const linked = () => {
    const known = readBusiness(paths().business)
    if (!isUlid(known.db)) return null
    const r = service.byId(known.db)
    if (!r.ok) return null
    const on = r.db.modules().some((m) => m.id === CRM_MODULE && m.state === 'active')
    return on ? { db: r.db, id: known.db } : null
  }
  const write = (fn) => {
    const b = linked()
    if (b === null) return fail('not_linked', 'the business base has no CRM module')
    const r = fn(b.db)
    return r.ok ? { ok: true, record: shape(r.record) } : fail(r.code || 'failed', r.message || 'the base refused it')
  }
  return Object.freeze({
    /** Makes sure the business base exists and has the CRM module: `{ ok, db, installed }`. A copy of the base is kept before the module goes in. */
    link ({ lang = 'en', by = 'crm' } = {}) {
      const p = paths()
      const b = ensureBusiness({ service, file: p.business, lang, by, snapshotsRoot: join(p.root, 'versions') })
      if (!b.ok) return fail('failed', b.message || b.code)
      const there = b.db.modules().find((m) => m.id === CRM_MODULE)
      if (there !== undefined && there.state === 'active') return { ok: true, db: b.id, installed: false }
      const v = validateModule(crmManifest(), b.db.objects({ all: true }), { lang: languageOfDb(b.db) })
      if (!v.ok) return fail('invalid', String(v.errors[0] || 'the CRM module does not fit'))
      const r = installModule({ db: b.db, module: v.resolved, source: 'shipped', by, snapshots: p.snapshots(b.id) })
      return r.ok ? { ok: true, db: b.id, installed: r.installed === true } : fail(r.code || 'failed', r.message)
    },
    /** `{ ok: true, db, fields, records: [{ id, values, modified }] }`, the rows not deleted; `{ ok: false, error: 'not_linked' }` before `link`. */
    list () {
      const b = linked()
      if (b === null) return fail('not_linked', 'the business base has no CRM module')
      const obj = b.db.objects().find((o) => o.key === 'contact')
      if (obj === undefined) return fail('not_linked', 'the business base has no contacts table')
      return { ok: true, db: b.id, fields: obj.fields.map((f) => ({ key: f.key, type: f.type, many: f.many === true })), records: b.db.list('contact', {}).map(shape) }
    },
    create: (values, by = 'crm') => write((db) => db.create('contact', values, by)),
    update: (id, values, by = 'crm') => write((db) => db.update('contact', id, values, by)),
    remove: (id, by = 'crm') => write((db) => db.remove('contact', id, by)),
  })
}
