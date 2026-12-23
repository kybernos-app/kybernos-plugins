// The Products module (products.json) put into a base, and the products already there brought under it.
//
// A base may already have a `product` table: the shop theme makes one, with a stock typed by hand. The module then adds what is missing to it rather than making another, and each quantity
// becomes the first movement of the product's only variant. It is all done first on a copy of the base, thrown away after; the base itself is written in ONE transaction, and only kept if
// every product still shows the quantity it had. Otherwise nothing has changed. A copy of the base stays beside it (`versions/`), and the typed numbers stay in the file under the totals.
//
// « Out of stock » was a status one could type, and so contradict the quantity: it is worked out now, so those products go back to being on sale, with a stock that says the rest.

import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildCreate } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { openDb } from '../store/index.mjs'
import { makeUlid } from '../store/ulid.mjs'
import { installModule, languageOfDb, readBusiness, snapshot } from './engine.mjs'
import { checkModule, mergeProfiles, resolveModule, splitStructure, validateModule } from './spec.mjs'
import { COMBO, DEFAULT_VARIANT, MOVE, PRODUCT, VARIANT, stockTables } from './stock.mjs'

export const PRODUCTS_MODULE = 'products'
const HERE = dirname(fileURLToPath(import.meta.url))
const no = (code, message, extra) => ({ ok: false, code, message, ...extra })
const must = (r, what) => { if (!r.ok) throw Object.assign(new Error(what + ': ' + (r.errors ? JSON.stringify(r.errors).slice(0, 200) : r.message)), { refusal: r }); return r }

/** The module as shipped (`modules/products.json`), raw. */
export const productsManifest = () => JSON.parse(readFileSync(join(HERE, 'products.json'), 'utf8'))

/** What makes the module more than tables, set once they are there (a total names fields of tables made after its own). */
const RULES = [
  [VARIANT, 'stock', { total: { of: MOVE, field: 'quantity', by: 'variant' } }],
  [PRODUCT, 'stock', { total: { of: VARIANT, field: 'stock', by: 'product' } }],
  [PRODUCT, 'sku', { unique: 'sku' }],
  [VARIANT, 'sku', { unique: 'sku' }],
  [VARIANT, 'barcode', { unique: 'barcode' }],
]
/** How many decimals a currency has (2 for the euro, none for the yen). */
const decimalsOf = (currency) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits } catch (e) { return 2 } }
/** Prices to the cent, whatever the table had: one made with whole prices would round 19.90 to 20 without a word. */
function keepCents (db, by) {
  for (const key of ['price', 'cost']) {
    const f = findObject(db.objects(), PRODUCT).fields.find((x) => x.key === key)
    if (f.precision < decimalsOf(f.currency)) must(db.updateField(PRODUCT, key, { precision: decimalsOf(f.currency) }, by), key)
  }
}
/** The shipped module in the language of the base and in the currency its products already have. */
function manifestFor (db) {
  const manifest = resolveModule(productsManifest(), languageOfDb(db))
  const { currency } = findObject(db.objects(), PRODUCT)?.fields.find((f) => f.key === 'price') ?? {}
  if (currency !== undefined) for (const o of manifest.objects) for (const f of o.fields) if (f.type === 'money') Object.assign(f, { currency, precision: decimalsOf(currency) })
  return manifest
}
const REASON = { en: 'Quantity taken over by the update', fr: 'Quantité reprise à la mise à jour' }

/** The stock every product shows, deleted ones included (one can be restored). */
const stocks = (db) => new Map(db.list(PRODUCT, { deleted: 'all' }).map((r) => [r.id, r.values.stock ?? null]))
const same = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-6)
const troubles = (db) => db.verify().problems.map((p) => [p.code, p.object, p.record, p.field].join('/')).sort()

/** The whole change, on an open base. Throws, or answers a refusal, when it cannot be done: the caller's transaction takes everything back. */
function convert (db, { by, taken, now }) {
  const lang = languageOfDb(db)
  const manifest = manifestFor(db)
  const there = findObject(db.objects(), PRODUCT)
  const old = there === undefined ? [] : db.list(PRODUCT, { deleted: 'all' })
  const clash = (there?.fields ?? []).find((f) => manifest.objects.find((o) => o.key === PRODUCT).fields.some((x) => x.key === f.key && x.type !== f.type))
  if (clash !== undefined) return no('fields', 'the field "' + clash.label + '" of the products is a ' + clash.type + ', which the module cannot use')
  // the module that owns the table takes this one with it when it is turned off
  const owner = db.modules().filter((m) => m.state === 'active' && (m.objects || []).includes(PRODUCT)).map((m) => m.id)
  const mod = there === undefined ? manifest : { ...splitStructure(manifest, [there], manifest), requires: [...manifest.requires, ...owner] }
  must(installModule({ db, module: mod, source: 'shipped', by, now, taken }), 'the module')
  must(db.updateObject(MOVE, { log: true }, by), MOVE)
  for (const [object, field, change] of RULES) must(db.updateField(object, field, change, by), object + '.' + field)
  keepCents(db, by)

  // Straight operations, not `create`: a deleted product takes its movement too, and a link to it would be refused.
  const nextId = makeUlid({ now: () => now, random: (n) => randomBytes(n) })
  const at = new Date(now).toISOString()
  const tables = db.objects()
  const add = (key, values) => {
    const obj = findObject(tables, key)
    const record = nextId(now)
    must(db.apply(must(buildCreate(obj, values, { id: nextId(now), record, by, at }), key).op), key)
    return record
  }
  let moved = 0
  for (const rec of old) {
    const variant = add(VARIANT, { title: DEFAULT_VARIANT, product: rec.id })
    if (typeof rec.values.stock === 'number') { add(MOVE, { reason: REASON[lang] || REASON.en, kind: 'opening', quantity: rec.values.stock, product: rec.id, variant }); moved += 1 }
  }
  let freed = 0
  if (there !== undefined && there.fields.find((f) => f.key === 'status')?.options?.some((o) => o.key === 'out')) {
    for (const rec of old) if (rec.deleted === null && rec.values.status === 'out') { must(db.update(PRODUCT, rec.id, { status: 'live' }, by), 'status'); freed += 1 }
  }
  return { products: old.length, moved, freed }
}

/** `convert`, kept only if it lost nothing. */
function convertSafely (db, opts) {
  const had = findObject(db.objects(), PRODUCT) !== undefined
  const before = had ? stocks(db) : new Map()
  const known = new Set(troubles(db))
  return db.together(() => {
    try {
      const counts = convert(db, opts)
      if (counts.ok === false) return counts
      const after = stocks(db)
      const lost = [...before].filter(([id, n]) => !same(n, after.get(id) ?? null))
      if (after.size !== before.size || lost.length > 0) return no('quantities', lost.length + ' product(s) would not keep their quantity')
      const added = troubles(db).filter((p) => !known.has(p))
      if (added.length > 0) return no('unsound', 'the base would not check: ' + added.slice(0, 3).join(', '))
      return { ok: true, counts }
    } catch (e) { return no('failed', String((e && e.message) || e).slice(0, 300)) }
  })
}

/** The same on a throw-away copy of the base. */
function rehearse (db, dir, opts) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = join(dir, 'products-' + process.pid + '-' + Date.now() + '.sqlite')
  let copy = null
  try {
    db.backup(file)
    const o = openDb(file)
    if (!o.ok) return no('copy', 'the copy of the base could not be opened')
    copy = o.db
    return convertSafely(copy, opts)
  } catch (e) { return no('copy', String((e && e.message) || e).slice(0, 300)) } finally {
    if (copy !== null) { try { copy.close() } catch (e) { /* closed */ } }
    for (const end of ['', '-wal', '-shm', '-journal']) { try { rmSync(file + end, { force: true }) } catch (e) { /* removed later */ } }
  }
}

/**
 * Puts the Products module into an open base. `{ db, trial, snapshots, by, now? }`: `trial` is the folder of the throw-away copy, `snapshots` where the copy to go back to is kept.
 * `{ ok: true, installed, counts: { products, moved, freed } }`, `{ ok: true, skipped }` when it is there (or was turned off by the person), or a refusal with the base as it was.
 */
export function installProducts ({ db, trial, snapshots, by = 'kybernos', now = Date.now() }) {
  if (db.published === true) return no('published', 'the app is published: its structure is locked')
  const entry = db.modules().find((m) => m.id === PRODUCTS_MODULE)
  if (entry !== undefined) return { ok: true, skipped: entry.state }
  const check = validateModule(productsManifest(), [], {})
  if (!check.ok) return no('invalid', check.errors[0])
  const tried = rehearse(db, trial, { by, now, taken: null })
  if (!tried.ok) return tried
  let taken
  try { taken = snapshot(db, snapshots, PRODUCTS_MODULE, now) } catch (e) { return no('snapshot', 'the copy of the base could not be made: nothing was changed') }
  const done = convertSafely(db, { by, now, taken })
  return done.ok ? { ok: true, installed: true, counts: done.counts, snapshot: taken } : done
}

const older = (a, b) => { const [x, y] = [a, b].map((v) => String(v).split('.').map(Number)); const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] < y[i] }

/**
 * A base that has the module as it first shipped gets what came since: the type of a product and the choices of a combo (1.1.0). Nothing there is changed, a blank type is goods.
 * All or nothing, with a copy kept. Answers `{ ok: true, grown }`, a refusal with the base as it was, or null when there is nothing to do.
 */
export function growProducts ({ db, snapshots, by = 'kybernos', now = Date.now() }) {
  const raw = productsManifest()
  const entry = db.modules().find((m) => m.id === PRODUCTS_MODULE)
  if (entry === undefined || entry.state !== 'active' || db.published === true || !older(entry.version, raw.version)) return null
  const manifest = manifestFor(db)
  const type = manifest.objects.find((o) => o.key === PRODUCT).fields.find((f) => f.key === 'product_type')
  const objects = db.objects({ all: true })
  const mine = findObject(objects, PRODUCT).fields.find((f) => f.key === type.key)
  if (mine !== undefined && mine.type !== type.type) return no('fields', 'the products already have a field "' + type.key + '" of another kind')
  // what came since, as a module of its own: checked against the base like any other
  const check = checkModule({
    ...manifest,
    objects: manifest.objects.filter((o) => o.key === COMBO),
    extends: mine === undefined ? [{ object: PRODUCT, fields: [type], options: {} }] : [],
    views: manifest.views.filter((v) => v.object === COMBO),
    profiles: manifest.profiles.map((p) => ({ ...p, grants: p.grants.filter((g) => g.object === COMBO) })),
  }, objects)
  if (!check.ok) return no('invalid', check.errors[0])
  const { plan } = check
  let taken
  try { taken = snapshot(db, snapshots, PRODUCTS_MODULE + '-' + raw.version, now) } catch (e) { return no('snapshot', 'the copy of the base could not be made: nothing was changed') }
  return db.together(() => {
    try {
      for (const { object, field } of plan.fields) must(db.addField(object, field, by), field.key)
      for (const obj of plan.create) must(db.addObject(obj, by), obj.key)
      for (const { object, view } of plan.views) must(db.saveView(object, view, by), view.id)
      must(db.setProfiles(mergeProfiles(db.profiles(), plan.profiles), by), 'profiles')
      const grown = {
        ...entry, version: raw.version, description: manifest.description, objects: [...entry.objects, COMBO], fields: [...entry.fields, ...plan.fields.map((f) => f.object + '.' + f.field.key)],
        views: [...entry.views, ...plan.views.map((v) => ({ object: v.object, id: v.view.id }))],
      }
      must(db.setModules(db.modules().map((m) => (m.id === PRODUCTS_MODULE ? grown : m)), by), 'modules')
      return { ok: true, grown: raw.version, snapshot: taken }
    } catch (e) { return no('failed', String((e && e.message) || e).slice(0, 300)) }
  })
}

/**
 * Brings the business base's products under the module, once: at start, and after a theme that has products. A base without a `product` table is left alone; one with an older version of the module grows. Never throws.
 * `{ service, paths, log? }` → what `installProducts` answers, or null when there is nothing to do.
 */
export function upgradeProducts ({ service, paths, by = 'migration', log = () => {} }) {
  try {
    const known = readBusiness(paths.business)
    const r = typeof known.db === 'string' ? service.byId(known.db) : { ok: false }
    if (!r.ok || r.db.published === true || r.db.info().archived !== null) return null
    if (stockTables(r.db) !== null) {
      const g = growProducts({ db: r.db, snapshots: paths.snapshots(known.db), by })
      if (g !== null) log(g.ok ? 'products now have a type: goods, service or combo' : 'products left as they were: ' + g.message)
      return g
    }
    if (findObject(r.db.objects(), PRODUCT) === undefined) return null
    const out = installProducts({ db: r.db, trial: paths.trial, snapshots: paths.snapshots(known.db), by })
    if (!out.ok) log('products left as they were: ' + out.message)
    else if (out.installed) log('products now keep their stock as movements: ' + JSON.stringify(out.counts))
    return out
  } catch (e) { log('products left as they were: ' + String((e && e.message) || e).slice(0, 200)); return no('failed', 'the products were left as they were') }
}
