// The Sales and Real estate modules (sales.json, properties.json) put into the business base.
//
// A base may already have some of their tables: the shop and estate themes make them, with the same keys. What is there is kept as it is and only gains what it lacks, so nobody ends up with
// two tables of orders or of properties. The one who made a table stays its owner: this module needs it, and goes off with it.

import { ensureBusiness, installModule, languageOfDb } from './engine.mjs'
import { activeIn, almManifest } from './alm.mjs'
import { pathsOf } from './host.mjs'
import { ORDER } from './orders.mjs'
import { PRODUCTS_MODULE, installProducts } from './products.mjs'
import { splitStructure, validateModule } from './spec.mjs'
import { findObject } from '../store/catalog.mjs'

export const SALES = 'sales'
export const PROPERTIES = 'properties'
export const COMMERCE = Object.freeze([PRODUCTS_MODULE, SALES, PROPERTIES])

const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
/** How many decimals the money of a table keeps, as its products do. */
const moneyOf = (db) => { const f = findObject(db.objects(), 'product')?.fields.find((x) => x.key === 'price'); return f === undefined ? {} : { currency: f.currency, precision: f.precision } }
/** The amounts of a module written like the prices of the products. */
export function priced (db, mod) {
  const money = moneyOf(db)
  for (const o of [...mod.objects, ...mod.extends]) for (const f of o.fields) if (f.type === 'money') Object.assign(f, money)
  return mod
}

/** The shipped module over the tables this base already has. */
function fitted (db, id) {
  const v = validateModule(almManifest(id), [...db.objects({ all: true }).filter((o) => !almManifest(id).objects.some((x) => x.key === o.key))], { lang: languageOfDb(db) })
  if (!v.ok) return no('invalid', String(v.errors[0] || 'the module does not fit this base'), { errors: v.errors })
  const mod = v.resolved
  if (id === SALES) priced(db, mod)
  const there = db.objects().filter((o) => mod.objects.some((x) => x.key === o.key))
  if (there.length === 0) return { ok: true, module: mod }
  const split = splitStructure(mod, there, mod)
  const owners = db.modules().filter((m) => m.state === 'active' && (m.objects || []).some((k) => there.some((o) => o.key === k))).map((m) => m.id)
  return { ok: true, module: { ...split, requires: [...new Set([...mod.requires, ...owners])], extends: [...split.extends, ...mod.extends] } }
}

/** Puts one of them in the business base, with the products Sales needs: `{ ok: true, db, installed: [ids] }`. Asked again, it changes nothing. */
export function installCommerce (service, { id, lang = 'en', by = 'person', snapshots }) {
  if (!COMMERCE.includes(id)) return no('unknown_module', 'no shipped module "' + String(id) + '"')
  const paths = pathsOf(service.dir)
  const base = ensureBusiness({ service, file: paths.business, lang, by, snapshotsRoot: paths.snapshots('') })
  if (!base.ok) return no(base.code, base.message)
  const { db } = base
  const installed = []
  const done = () => ({ ok: true, db: base.id, installed })
  if (id !== PROPERTIES && !activeIn(db, PRODUCTS_MODULE)) {
    const known = db.modules().some((m) => m.id === PRODUCTS_MODULE)
    const r = known ? installModule({ db, module: { id: PRODUCTS_MODULE }, by }) : installProducts({ db, trial: paths.trial, snapshots: snapshots(base.id), by })
    if (!r.ok) return r
    installed.push(PRODUCTS_MODULE)
  }
  if (id === PRODUCTS_MODULE || activeIn(db, id)) return done()
  let module = { id }
  if (!db.modules().some((m) => m.id === id)) {
    const f = fitted(db, id)
    if (!f.ok) return f
    module = f.module
  }
  const r = installModule({ db, module, source: 'shipped', by, snapshots: snapshots(base.id) })
  if (!r.ok) return r
  installed.push(id)
  // an order table made with whole amounts would round the sum of its lines
  const value = id === SALES ? findObject(db.objects(), ORDER).fields.find((f) => f.key === 'value') : undefined
  const { precision } = moneyOf(db)
  if (value?.type === 'money' && precision > value.precision) { const p = db.updateField(ORDER, 'value', { precision }, by); if (!p.ok) return p }
  return done()
}
