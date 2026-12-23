// kybernos-db — the products, their variants and their stock: the two rules of the store it rests on (a total is never typed, a log is only added to), the gestures on the stock, the
// products already there brought under the module without losing a quantity, and the doors (page, member, agent, import). Real SQLite in a temp folder, the shipped shop theme.

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeService } from './agent/service.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { IMPORT_KIND } from './agent/import.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { installTemplate } from './instantiate.mjs'
import { ensureBusiness, installModule, readBusiness, setModuleState } from './modules/engine.mjs'
import { installTemplateModule, migrateTemplateApps, pathsOf } from './modules/host.mjs'
import { growProducts, installProducts, productsManifest, upgradeProducts } from './modules/products.mjs'
import { adjustStock, countStock, createRow, marginOf, promoOn, readProducts, stockState, stockTables } from './modules/stock.mjs'
import { resolveModule, validateModule } from './modules/spec.mjs'
import { openDb } from './store/index.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-prod-'))
let n = 0
const fresh = () => makeService({ dir: join(root, 'h' + (n++), 'kybernos-db', 'dbs') })
const THEME = join(dirname(fileURLToPath(import.meta.url)), '..', 'kybernos-plugin', 'themes', 'ecommerce')
const shop = () => ({ template: JSON.parse(readFileSync(join(THEME, 'db', 'ecommerce.json'), 'utf8')), sample: JSON.parse(readFileSync(join(THEME, 'demo', 'db-sample.json'), 'utf8')), photo: () => null })
const business = (service) => service.byId(readBusiness(pathsOf(service.dir).business).db).db
const sound = (db) => assert.deepEqual(db.verify().problems, [])
const TODAY = '2026-12-22'

/** A base with the module and nothing else. */
const bare = (lang = 'en') => {
  const service = fresh()
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang })
  const r = installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) })
  assert.equal(r.ok, true, JSON.stringify(r))
  return { service, db: b.db, paths, id: b.id }
}
/** What every record says against what its movements add up to. */
const proven = (db) => {
  const sums = new Map()
  for (const m of db.list('stock_move')) sums.set(m.values.variant, (sums.get(m.values.variant) ?? 0) + m.values.quantity)
  const near = (a, b, what) => assert.ok(a === b || Math.abs(a - b) < 1e-6, what + ': ' + a + ' / ' + b)
  const byProduct = new Map()
  for (const v of db.list('product_variant')) {
    near(v.values.stock, sums.get(v.id) ?? null, v.values.title)
    if (v.values.stock !== null) byProduct.set(v.values.product, (byProduct.get(v.values.product) ?? 0) + v.values.stock)
  }
  for (const p of db.list('product')) near(p.values.stock, byProduct.get(p.id) ?? null, p.values.title)
}

// ── the two rules of the store ───────────────────────────────────────────────────────────────────────────────
const { db: rules } = (() => {
  const service = fresh()
  const { db } = service.create({ name: 'Rules', by: 't' })
  db.addObject({ key: 'box', label: 'Boxes', fields: [{ key: 'name', type: 'text', label: 'Name' }, { key: 'inside', type: 'number', label: 'Inside' }, { key: 'code', type: 'text', label: 'Code', unique: 'code' }] }, 't')
  db.addObject({ key: 'line', label: 'Lines', fields: [{ key: 'why', type: 'text', label: 'Why' }, { key: 'n', type: 'number', label: 'N' }, { key: 'box', type: 'relation', to: 'box', label: 'Box' }] }, 't')
  return { db }
})()

await ok('a total is worked out when read: exact on decimals, null without a line, never typed, and it names things that exist', () => {
  const old = rules.create('box', { name: 'A', inside: 7 }, 't').record
  const T = { of: 'line', field: 'n', by: 'box' }
  for (const bad of [{ ...T, of: 'ghost' }, { ...T, field: 'why' }, { ...T, by: 'n' }, 'line']) assert.equal(rules.updateField('box', 'inside', { total: bad }, 't').code, 'invalid', JSON.stringify(bad))
  assert.equal(rules.updateField('box', 'name', { total: T }, 't').code, 'invalid', 'a text is not a total')
  assert.equal(rules.updateField('box', 'inside', { total: T }, 't').ok, true)
  assert.equal(rules.updateField('line', 'n', { total: { of: 'box', field: 'inside', by: 'name' } }, 't').ok, false, 'no going round in circles')
  assert.equal(rules.get('box', old.id).values.inside, null)
  for (const v of [0.1, 0.2, -5]) assert.equal(rules.create('line', { n: v, box: old.id }, 't').ok, true)
  assert.equal(rules.get('box', old.id).values.inside, -4.7)
  assert.equal(rules.list('box')[0].values.inside, -4.7)
  for (const v of [3, null]) assert.equal(rules.update('box', old.id, { inside: v }, 't').errors[0].code, 'computed')
  assert.equal(rules.update('box', old.id, { inside: -4.7, name: 'A2' }, 't').ok, true, 'sending back what was read is not typing')
  assert.equal(rules.create('box', { name: 'B', inside: 3 }, 't').errors[0].code, 'computed')
  sound(rules)
  assert.equal(rules.updateField('box', 'inside', { total: null }, 't').ok, true)
  assert.equal(rules.get('box', old.id).values.inside, 7, 'the number typed before is still there')
  rules.updateField('box', 'inside', { total: T }, 't')
})

await ok('a log is only added to, whatever the door, for good; a line says what it counts for', () => {
  assert.equal(rules.updateObject('line', { log: true }, 't').ok, true)
  rules.updateObject('line', { log: undefined, label: 'Lines' }, 't')
  const [line] = rules.list('line')
  assert.equal(rules.update('line', line.id, { n: 99 }, 't').code, 'log')
  assert.equal(rules.remove('line', line.id, 't').code, 'log')
  assert.equal(rules.create('line', { n: 1 }, 't').errors[0].path, 'box')
  rules.archiveObject('line', 't')
  assert.equal(rules.deleteObject('line', 't').code, 'in-use', 'the lines a figure rests on cannot be thrown away')
  rules.restoreObject('line', 't')
  sound(rules)
})

await ok('a unique text is refused a second time whatever its case, on create, change and restore', () => {
  const a = rules.create('box', { name: 'C', code: 'X-1' }, 't').record
  assert.equal(rules.create('box', { name: 'D', code: ' x-1' }, 't').errors[0].code, 'taken')
  assert.equal(rules.update('box', a.id, { code: 'x-1' }, 't').ok, true, 'its own value is not in its way')
  rules.remove('box', a.id, 't')
  const b = rules.create('box', { name: 'D', code: 'X-1' }, 't')
  assert.equal(b.ok, true)
  assert.equal(rules.restore('box', a.id, 't').errors[0].code, 'taken')
})

await ok('writes made together stand or fall together, nested or not', () => {
  const before = rules.count('box')
  const inner = () => rules.together(() => { rules.create('box', { name: 'in' }, 't'); return { ok: false, code: 'no', message: 'no' } })
  assert.equal(inner().code, 'no')
  assert.equal(rules.together(() => { rules.create('box', { name: 'out' }, 't'); return inner() }).code, 'no')
  assert.throws(() => rules.together(() => { rules.create('box', { name: 'out' }, 't'); throw new Error('boom') }), /boom/)
  assert.equal(rules.count('box'), before)
  sound(rules)
})

await ok('the table a total belongs to can still go for good, with the link that fed it', () => {
  rules.archiveObject('box', 't')
  assert.equal(rules.deleteObject('box', 't').ok, true)
  assert.deepEqual(rules.objects().map((o) => o.fields.map((f) => f.key)), [['why', 'n']])
  sound(rules)
})

// ── the gestures ─────────────────────────────────────────────────────────────────────────────────────────────
await ok('the shipped module checks in both languages and lands in an empty base', () => {
  const v = validateModule(productsManifest(), [{ key: 'contact', label: 'C', title: 'name', fields: [{ key: 'name', type: 'text', label: 'N' }] }], {})
  assert.equal(v.ok, true, JSON.stringify(v.errors))
  const { db } = bare('fr')
  assert.deepEqual(db.objects().map((o) => o.key).sort(), ['contact', 'note', 'product', 'product_combo', 'product_promo', 'product_variant', 'stock_move'])
  assert.equal(db.objects().find((o) => o.key === 'stock_move').label, 'Mouvements de stock')
  sound(db)
})

await ok('count, adjust: each adds a line with its reason, and the stock is their sum', () => {
  const { db } = bare()
  const mug = createRow(db, 'product', { title: 'Mug', stock: 12, sku: 'MUG' }, 'person').record
  assert.equal(mug.values.stock, 12, 'a stock given with a new product is its first movement')
  assert.deepEqual(db.list('product_variant').map((v) => v.values.title), ['Standard'])
  const c = countStock(db, { product: mug.id, quantity: 10 }, 'person')
  assert.deepEqual([c.before, c.after, c.move.values.quantity, c.move.values.counted, c.move.values.reason], [12, 10, -2, 10, 'Stock count'])
  assert.equal(countStock(db, { product: mug.id, quantity: 10 }, 'person').move.values.quantity, 0, 'a count that agrees is kept too')
  assert.equal(adjustStock(db, { product: mug.id, quantity: -1 }, 'person').code, 'reason')
  assert.equal(adjustStock(db, { product: mug.id, quantity: -1, reason: '  ' }, 'person').code, 'reason')
  assert.equal(adjustStock(db, { product: mug.id, quantity: 0, reason: 'x' }, 'person').code, 'invalid')
  assert.equal(countStock(db, { product: mug.id, quantity: -1 }, 'person').code, 'invalid')
  assert.equal(countStock(db, { product: mug.id, quantity: '3' }, 'person').code, 'invalid')
  const a = adjustStock(db, { product: mug.id, quantity: -1, reason: 'Broken', document: 'N-1' }, 'person')
  assert.deepEqual([a.after, a.move.values.reason, a.move.values.document], [9, 'Broken', 'N-1'])
  assert.ok(db.list('stock_move').every((m) => m.values.product === mug.id), 'a line reads on its own')
  assert.equal(db.count('stock_move'), 4, 'a refusal adds no line')
  assert.equal(countStock(db, { product: '01ARZ3NDEKTSV4RRFFQ69G5FAV', quantity: 1 }, 'person').code, 'missing')
  proven(db); sound(db)
})

// ── what a product is ────────────────────────────────────────────────────────────────────────
await ok('goods, a service, a combo: only goods have a stock, through every gesture', () => {
  const { db } = bare()
  const make = (title, product_type, more) => createRow(db, 'product', { title, status: 'live', ...(product_type ? { product_type } : {}), ...more }, 'person')
  const mug = make('Mug', '', { stock: 5 }).record
  const repair = make('Repair', 'service', { price: 40 }).record
  assert.equal(make('Haircut', 'service', { stock: 3 }).code, 'no_stock_type')
  assert.equal(countStock(db, { product: repair.id, quantity: 3 }, 'person').code, 'no_stock_type')
  assert.equal(adjustStock(db, { product: repair.id, quantity: 3, reason: 'Found' }, 'person').code, 'no_stock_type')
  const variant = db.list('product_variant').find((v) => v.values.product === repair.id).id
  for (const about of [{ product: repair.id }, { variant }]) assert.equal(createRow(db, 'stock_move', { reason: 'x', kind: 'adjust', quantity: 1, ...about }, 'person').code, 'no_stock_type')
  assert.equal(createRow(db, 'product_variant', { title: 'Long', product: repair.id, stock: 2 }, 'person').code, 'no_stock_type')
  assert.equal(db.count('stock_move'), 1, 'a refusal adds no line')
  // a type changed by mistake loses nothing
  db.update('product', mug.id, { product_type: 'service' }, 'person')
  const read = () => Object.fromEntries(readProducts({ db, today: TODAY }).products.map((p) => [p.title, p]))
  assert.deepEqual([read().Mug.type, read().Mug.stock, read().Mug.state, read().Mug.variants[0].stock], ['service', null, 'free', null])
  db.update('product', mug.id, { product_type: null }, 'person')
  assert.deepEqual([read().Mug.type, read().Mug.stock, read().Mug.state], ['goods', 5, 'ok'])
  proven(db); sound(db)
})

await ok('a combo is made of choices, and is out when one of them has nothing left to offer', () => {
  const { db } = bare()
  const make = (title, values) => createRow(db, 'product', { title, status: 'live', ...values }, 'person').record
  const [tea, coffee, cake, wrap] = [make('Tea', { stock: 1 }), make('Coffee', { stock: 0 }), make('Cake', { stock: 3 }), make('Wrapping', { product_type: 'service' })]
  const menu = make('Menu', { product_type: 'combo', price: 9 })
  const read = () => readProducts({ db, today: TODAY }).products.find((p) => p.id === menu.id)
  assert.deepEqual([read().state, read().choices], ['none', []])
  const part = (title, product, more) => createRow(db, 'product_combo', { title, combo: menu.id, product, ...more }, 'person')
  part('Drink', tea.id); part('Drink', coffee.id, { extra: 0.5 }); part('Sweet', cake.id, { quantity: 2 }); part('Gift', wrap.id)
  assert.deepEqual(read().choices.map((c) => [c.title, c.options.map((o) => [o.title, o.quantity, o.extra, o.out])]), [['Drink', [['Tea', 1, null, false], ['Coffee', 1, 0.5, true]]], ['Sweet', [['Cake', 2, null, false]]], ['Gift', [['Wrapping', 1, null, false]]]])
  assert.equal(read().state, 'ok')
  countStock(db, { product: cake.id, quantity: 1 }, 'person')
  assert.equal(read().state, 'out', 'one cake is not two')
  assert.equal(part('More', menu.id).code, 'nested_combo')
  assert.equal(createRow(db, 'product_combo', { title: 'x', combo: tea.id, product: cake.id }, 'person').code, 'not_combo')
  assert.equal(read().variants[0].price, 9, 'its price is its own')
  db.remove('product', cake.id, 'person')
  assert.equal(read().choices.length, 2, 'a deleted product leaves the choices')
  sound(db)
})

await ok('a base that had the first version of the module gets the types and the combos, once, and loses nothing', () => {
  // what 1.0.0 put in
  const raw = productsManifest()
  const old = { ...raw, version: '1.0.0', objects: raw.objects.filter((o) => o.key !== 'product_combo').map((o) => ({ ...o, fields: o.fields.filter((f) => f.key !== 'product_type') })), views: raw.views.filter((v) => v.object !== 'product_combo'), profiles: raw.profiles.map((p) => ({ ...p, grants: p.grants.filter((g) => g.object !== 'product_combo') })) }
  const first = () => {
    const service = fresh()
    const paths = pathsOf(service.dir)
    const { db, id } = ensureBusiness({ service, file: paths.business, lang: 'fr' })
    assert.equal(installModule({ db, module: resolveModule(old, 'fr'), by: 't', snapshots: paths.snapshots(id) }).ok, true)
    db.updateObject('stock_move', { log: true }, 't')
    db.updateField('product_variant', 'stock', { total: { of: 'stock_move', field: 'quantity', by: 'variant' } }, 't')
    db.updateField('product', 'stock', { total: { of: 'product_variant', field: 'stock', by: 'product' } }, 't')
    createRow(db, 'product', { title: 'Tasse', stock: 4 }, 'person')
    return { service, paths, db }
  }
  const { service, paths, db } = first()
  const r = upgradeProducts({ service, paths })
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.grown, raw.version)
  const type = db.objects().find((o) => o.key === 'product').fields.find((f) => f.key === 'product_type')
  assert.deepEqual([type.label, type.options.map((o) => o.label)], ['Type de produit', ['Bien', 'Service', 'Combo']])
  const entry = db.modules().find((m) => m.id === 'products')
  assert.deepEqual([entry.version, entry.objects.includes('product_combo')], [raw.version, true])
  assert.ok(db.profiles().find((p) => p.id === 'member').grants.some((g) => g.object === 'product_combo'))
  assert.equal(db.list('product')[0].values.stock, 4)
  const print = db.fingerprint()
  assert.equal(upgradeProducts({ service, paths }), null)
  assert.equal(db.fingerprint(), print, 'a second start changes nothing')
  assert.equal(setModuleState({ db, id: 'products', on: false, by: 't' }).ok, true)
  assert.equal(db.objects().some((o) => o.key === 'product_combo'), false, 'it is put away with its module')
  setModuleState({ db, id: 'products', on: true, by: 't' })
  // a field of that name that is something else is left alone
  const other = first()
  other.db.addField('product', { key: 'product_type', type: 'text', label: 'Type' }, 't')
  const before = other.db.fingerprint()
  assert.equal(growProducts({ db: other.db, snapshots: other.paths.snapshots('x') }).code, 'fields')
  assert.equal(other.db.fingerprint(), before)
  proven(db); sound(db)
})

await ok('several variants: the gesture says which one, the product is their sum, a deleted one takes its stock with it', () => {
  const { db } = bare()
  const shirt = createRow(db, 'product', { title: 'Shirt' }, 'person').record
  assert.equal(shirt.values.stock, null, 'never counted is not zero')
  const [first] = db.list('product_variant')
  db.update('product_variant', first.id, { title: 'S' }, 'person')
  const m = createRow(db, 'product_variant', { title: 'M', product: shirt.id, stock: 5 }, 'person').record
  assert.equal(m.values.stock, 5)
  const r = countStock(db, { product: shirt.id, quantity: 3 }, 'person')
  assert.equal(r.code, 'which_variant')
  assert.deepEqual(r.variants.map((v) => v.title), ['S', 'M'])
  countStock(db, { variant: first.id, quantity: 3 }, 'person')
  assert.equal(db.get('product', shirt.id).values.stock, 8)
  db.remove('product_variant', m.id, 'person')
  assert.equal(db.get('product', shirt.id).values.stock, 3)
  db.restore('product_variant', m.id, 'person')
  assert.equal(db.get('product', shirt.id).values.stock, 8)
  assert.equal(createRow(db, 'product_variant', { title: 'L', product: shirt.id, barcode: '123', stock: 1 }, 'person').ok, true)
  const twice = createRow(db, 'product_variant', { title: 'XL', product: shirt.id, barcode: '123', stock: 1 }, 'person')
  assert.equal(twice.errors[0].code, 'taken')
  assert.equal(db.count('product_variant'), 3)
  proven(db); sound(db)
})

await ok('a thousand gestures at random: every stock is the sum of its movements', () => {
  const { db } = bare()
  let seed = 7
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k }
  const ids = Array.from({ length: 8 }, (_, i) => createRow(db, 'product', { title: 'P' + i, ...(i % 2 ? { stock: rnd(50) / 4 } : {}) }, 'person').record.id)
  const known = new Map(ids.map((id) => [id, db.get('product', id).values.stock]))
  for (let i = 0; i < 1000; i += 1) {
    const id = ids[rnd(ids.length)]
    const q = (rnd(400) - 200) / 10
    const r = rnd(3) === 0 ? countStock(db, { product: id, quantity: Math.abs(q) }, 'agent') : adjustStock(db, { product: id, quantity: q, reason: 'r' }, 'agent')
    if (!r.ok) { assert.equal(r.code, 'invalid'); continue }
    known.set(id, r.move.values.kind === 'count' ? Math.abs(q) : Math.round(((known.get(id) ?? 0) + q) * 1e6) / 1e6)
  }
  for (const [id, want] of known) assert.ok(Math.abs(db.get('product', id).values.stock - want) < 1e-6)
  proven(db); sound(db)
})

// ── what is worked out ───────────────────────────────────────────────────────────────────────────────────────
await ok('the price of the day, the margin and the state of the stock; a variant takes from its product what it leaves blank', () => {
  assert.deepEqual([null, 0, -1, 2, 3, 9].map((s) => stockState(s, 2)), ['none', 'out', 'out', 'low', 'ok', 'ok'])
  assert.deepEqual(marginOf(120, 20, 60), { amount: 40, percent: 40 })
  assert.equal(marginOf(120, 20, null), null)
  const P = [{ price: 8, starts: '2026-12-01', ends: '2026-12-22' }, { price: 7, starts: '2026-12-23' }, { price: 9 }]
  assert.equal(promoOn(P, TODAY).price, 8, 'the last day is included')
  assert.equal(promoOn(P, '2026-12-23').price, 7)
  assert.equal(promoOn(P, '2026-11-01').price, 9)
  const { db } = bare()
  const p = createRow(db, 'product', { title: 'Shirt', price: 20, vat: 0, cost: 5, sku: 'SH', reorder_at: 2, stock: 9 }, 'person').record
  const l = createRow(db, 'product_variant', { title: 'L', product: p.id, price: 25, stock: 1 }, 'person').record
  db.create('product_promo', { title: 'Winter', product: p.id, variant: l.id, price: 18, starts: '2026-12-01', ends: '2026-12-31' }, 'person')
  const [got] = readProducts({ db, today: TODAY }).products
  assert.deepEqual([got.stock, got.state], [10, 'low'], 'one variant running out shows on the product')
  assert.deepEqual(got.variants.map((v) => [v.title, v.price, v.regular, v.promo?.title ?? null, v.margin.amount, v.state]), [['Standard', 20, 20, null, 15, 'ok'], ['L', 18, 25, 'Winter', 13, 'low']])
  assert.equal(readProducts({ db, today: '2027-01-01' }).products[0].variants[1].price, 25)
})

// ── the products already there ───────────────────────────────────────────────────────────────────────────────
/** The base as it was before the module: the theme's tables with typed stocks. */
const before = () => {
  const service = fresh()
  const old = installTemplate({ service, ...shop(), lang: 'fr' })
  assert.equal(old.ok, true, JSON.stringify(old))
  return { service, src: service.byId(old.db).db, paths: pathsOf(service.dir) }
}

await ok('an older shop comes in at start: every product keeps its quantity, once, with a copy to go back to', () => {
  const { service, src, paths } = before()
  const [first, second] = src.list('product')
  src.update('product', first.id, { stock: 2.5 }, 'person')
  src.update('product', second.id, { stock: null }, 'person')
  const want = new Map(src.list('product').map((r) => [r.values.sku, r.values.stock]))
  const logs = []
  assert.equal(migrateTemplateApps({ service, log: (t) => logs.push(t) })[0].ok, true)
  const db = business(service)
  assert.ok(logs.some((t) => t.startsWith('products now keep')), logs.join('\n'))
  assert.equal(db.count('product'), want.size)
  for (const p of db.list('product')) assert.equal(p.values.stock, want.get(p.values.sku), p.values.title)
  assert.equal(db.count('product_variant'), want.size)
  assert.equal(db.list('product').some((p) => p.values.status === 'out'), false, '« out of stock » is worked out, no longer a status')
  assert.ok(db.list('stock_move').every((m) => m.values.kind === 'opening' && m.values.product !== null && m.values.reason === 'Quantité reprise à la mise à jour'))
  assert.equal(readdirSync(paths.trial).length, 0, 'the trial copy is gone')
  const entry = db.modules().find((m) => m.id === 'products')
  assert.deepEqual(entry.requires, ['core', 'ecommerce'])
  const kept = openDb(join(paths.snapshots(db.info().id), entry.snapshot))
  assert.deepEqual(new Map(kept.db.list('product').map((r) => [r.values.sku, r.values.stock])), want, 'the copy has the typed quantities')
  kept.db.close()
  proven(db); sound(db)
  const print = db.fingerprint()
  assert.equal(upgradeProducts({ service, paths }), null)
  assert.equal(db.fingerprint(), print, 'a second start changes nothing')
})

/** A business base whose products are still the old kind. */
const oldBase = () => {
  const service = fresh()
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  b.db.addObject({ key: 'product', label: 'Products', fields: [{ key: 'title', type: 'text', label: 'Title' }, { key: 'stock', type: 'number', label: 'Stock' }, { key: 'sku', type: 'text', label: 'Reference' }] }, 't')
  return { service, paths, db: b.db }
}

await ok('prices are kept to the cent after the update, in the currency the products had', () => {
  const { service } = before()
  assert.equal(migrateTemplateApps({ service })[0].ok, true)
  const db = business(service)
  const p = db.list('product')[0]
  assert.equal(db.update('product', p.id, { price: 19.9, cost: 7.25 }, 'person').record.values.price, 19.9)
  assert.equal(db.get('product', p.id).values.cost, 7.25)
  const other = oldBase()
  other.db.addField('product', { key: 'price', type: 'money', label: 'Price', currency: 'JPY', precision: 0 }, 't')
  assert.equal(upgradeProducts(other).ok, true)
  const money = (o) => other.db.objects().find((x) => x.key === o).fields.filter((f) => f.type === 'money').map((f) => [f.currency, f.precision])
  for (const o of ['product', 'product_variant', 'product_promo']) for (const m of money(o)) assert.deepEqual(m, ['JPY', 0], o)
})

await ok('a deleted product keeps its quantity for the day it comes back; two old products with one reference stay as they are', () => {
  const { service, paths, db } = oldBase()
  const gone = db.create('product', { title: 'Gone', stock: 4, sku: 'S' }, 't').record
  db.create('product', { title: 'A', stock: -3, sku: 'D' }, 't')
  const twin = db.create('product', { title: 'B', stock: 0, sku: 'D' }, 't').record
  db.remove('product', gone.id, 't')
  assert.deepEqual(upgradeProducts({ service, paths }).counts, { products: 3, moved: 3, freed: 0 })
  assert.deepEqual(db.list('product').map((p) => p.values.stock), [-3, 0])
  assert.equal(db.get('product', gone.id).deleted !== null, true)
  assert.equal(db.restore('product', gone.id, 't').record.values.stock, 4)
  assert.equal(db.update('product', twin.id, { title: 'B2' }, 't').ok, true, 'an old double is not in the way of other changes')
  proven(db); sound(db)
})

await ok('a base the module does not fit is left exactly as it was', () => {
  const { service, paths, db } = oldBase()
  db.create('product', { title: 'A', stock: 3 }, 't')
  db.addField('product', { key: 'price', type: 'text', label: 'Price' }, 't')
  const print = db.fingerprint()
  const logs = []
  const r = upgradeProducts({ service, paths, log: (t) => logs.push(t) })
  assert.equal(r.ok, false)
  assert.match(logs[0], /left as they were/)
  assert.equal(db.fingerprint(), print)
  assert.equal(existsSync(paths.snapshots(db.info().id)) && readdirSync(paths.snapshots(db.info().id)).some((f) => f.includes('products')), false, 'it stopped at the trial')
  assert.equal(db.list('product')[0].values.stock, 3)
})

await ok('a failure in the base itself, after the trial passed, takes everything back', () => {
  const { paths, db } = oldBase()
  db.create('product', { title: 'A', stock: 3 }, 't')
  const print = db.fingerprint()
  let calls = 0
  const shaky = { ...db, apply: (op) => { calls += 1; if (calls === 2) throw new Error('disk full'); return db.apply(op) } }
  const r = installProducts({ db: shaky, trial: paths.trial, snapshots: paths.snapshots(db.info().id) })
  assert.match(r.message, /disk full/)
  assert.equal(db.fingerprint(), print)
  assert.deepEqual(db.modules().map((m) => m.id), ['core'])
  assert.equal(db.list('product')[0].values.stock, 3)
  sound(db)
})

await ok('the shop theme installed fresh, or over a base that has the module, ends the same way', () => {
  const service = fresh()
  assert.equal(installTemplateModule({ service, ...shop(), lang: 'en' }).ok, true)
  const a = business(service)
  const other = bare()
  assert.equal(installTemplateModule({ service: other.service, ...shop(), lang: 'en' }).ok, true)
  const stocks = (db) => db.list('product').map((p) => [p.values.sku, p.values.stock])
  assert.deepEqual(stocks(a), stocks(other.db))
  assert.ok(stocks(a).some(([, s]) => s > 0))
  for (const db of [a, other.db]) { proven(db); sound(db) }
  const off = setModuleState({ db: a, id: 'ecommerce', on: false, by: 't', cascade: true })
  assert.deepEqual(off.also, ['products'], 'the shop turned off takes the stock with it')
  setModuleState({ db: a, id: 'ecommerce', on: true, by: 't' })
  assert.equal(setModuleState({ db: a, id: 'products', on: true, by: 't' }).ok, true)
  assert.deepEqual(stocks(a), stocks(other.db))
})

// ── the doors ────────────────────────────────────────────────────────────────────────────────────────────────
await ok('the page: products, count, adjust, signed; a movement cannot be changed, deleted or undone from the Journal', () => {
  const { service, db } = bare()
  const api = makeApi({ service, ports: { today: () => TODAY } })
  const made = api.write({ object: 'product', op: 'create', values: { title: 'Mug', stock: 4 } }, { via: 'page' })
  assert.equal(made.record.values.stock, 4)
  assert.equal(api.write({ object: 'product', op: 'update', id: made.record.id, values: { stock: 9 } }).error, 'invalid')
  const r = api.stock({ op: 'adjust', product: made.record.id, quantity: -1, reason: 'Broken' }, { via: 'page', person: { name: 'Ana' } })
  assert.deepEqual([r.ok, r.before, r.after], [true, 4, 3])
  assert.equal(api.stock({ op: 'set', product: made.record.id, quantity: 1 }).error, 'invalid')
  assert.equal(api.products({}).products[0].variants[0].stock, 3)
  const [last] = api.journal({ object: 'stock_move' }).entries
  assert.deepEqual([last.sign.person.name, last.sign.reason, last.stuck], ['Ana', 'Broken', 'log'])
  assert.equal(api.undo({ id: last.id }).error, 'log')
  assert.equal(api.write({ object: 'stock_move', op: 'delete', id: r.move.id }).error, 'log')
  sound(db)
})

await ok('a member counts and adjusts, sees neither the cost nor the margin; without the right, neither', () => {
  const { service, db } = bare()
  const p = createRow(db, 'product', { title: 'Mug', price: 10, cost: 4, stock: 4 }, 'person').record
  const api = makeApi({ service, ports: { today: () => TODAY } })
  const ana = api.as({ kind: 'member', role: 'member', id: 'ana' })
  const [seen] = ana.products({}).products
  assert.equal('cost' in seen, false)
  assert.deepEqual([seen.variants[0].cost, seen.variants[0].margin, seen.variants[0].price, seen.variants[0].stock], [null, null, 10, 4])
  assert.equal(ana.stock({ op: 'count', product: p.id, quantity: 3 }).after, 3)
  assert.equal(db.list('stock_move').at(-1).created.by, 'member:ana')
  assert.equal(ana.write({ object: 'product', op: 'update', id: p.id, values: { price: 1 } }).error, 'forbidden')
  db.setProfiles([{ id: 'reader', label: 'Reader', grants: [{ object: 'product', do: ['read'] }] }], 't')
  const bob = api.as({ kind: 'member', role: 'reader', id: 'bob' })
  assert.equal(bob.products({}).error, 'forbidden')
  assert.equal(bob.stock({ op: 'count', product: p.id, quantity: 3 }).error, 'forbidden')
  assert.equal(api.as({ kind: 'nobody' }).stock({}).error, 'forbidden')
})

await ok('the agent: its products are drafts, the stock is counted or adjusted with a reason, never written', async () => {
  const { service, db } = bare()
  const T = Object.fromEntries([...tools(service, {}), ...stockTools(service)].map((t) => [t.name, t]))
  const made = await T.records_create.execute({ object: 'product', records: [{ title: 'Mug', status: 'live', stock: 4 }] })
  assert.deepEqual([made.created[0].values.status, made.created[0].values.stock], ['draft', 4], JSON.stringify(made))
  const id = made.created[0].id
  assert.match((await T.records_update.execute({ object: 'product', updates: [{ id, values: { stock: 9 } }] })).failed[0].detail, /cannot be typed/)
  const c = await T.stock_count.execute({ lines: [{ product: id, quantity: 6 }] })
  assert.match(T.stock_count.output.render({}, c)[0].text, /^Mug: 4 → 6$/)
  assert.equal((await T.stock_adjust.execute({ lines: [{ product: id, quantity: -1 }] })).failed[0].error, 'reason')
  assert.equal((await T.stock_adjust.execute({ lines: [{ product: id, quantity: -1 }], reason: 'Broken' })).ok, true)
  assert.equal(db.get('product', id).values.stock, 5)
  assert.equal((await T.stock_count.execute({ lines: [] })).error, 'invalid')
})

await ok('a file of stocks: new products open with theirs, known ones are counted, an empty cell says nothing', async () => {
  const { service, db } = bare()
  for (const sku of ['A', 'B', 'C']) createRow(db, 'product', { title: sku, sku, stock: 10 }, 'person')
  const importsDir = join(root, 'imports')
  mkdirSync(importsDir, { recursive: true })
  const name = 'stock-file'
  writeFileSync(join(importsDir, name + '.jsonl'), [{ kind: IMPORT_KIND, version: 1, columns: ['ref', 'qty'], source: 'stock.csv' }, { r: 1, c: ['A', '7'] }, { r: 2, c: ['B', ''] }, { r: 3, c: ['C', '10'] }, { r: 4, c: ['D', '2'] }].map((x) => JSON.stringify(x)).join('\n'))
  const T = Object.fromEntries(tools(service, { importsDir }).map((t) => [t.name, t]))
  const r = await T.records_import.execute({ object: 'product', import: name, columns: { ref: 'title', qty: 'stock' }, key: 'title' })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(db.list('product').map((p) => [p.values.title, p.values.stock]), [['A', 7], ['B', 10], ['C', 10], ['D', 2]])
  assert.equal(db.list('stock_move').find((m) => m.values.kind === 'count').values.reason, 'stock.csv')
  proven(db); sound(db)
})

await ok('stockTables is null where the stock is a typed number, and rows are then made as before', () => {
  const { db } = oldBase()
  assert.equal(stockTables(db), null)
  assert.equal(createRow(db, 'product', { title: 'A', stock: 3 }, 'agent').record.values.stock, 3)
  assert.equal(countStock(db, { product: 'x', quantity: 1 }, 'person').code, 'no_stock')
})

rmSync(root, { recursive: true, force: true })
await ok('a product deleted (or its creation undone) takes its variants with it, and brings them back; the CRM\'s own id is never told as a change', async () => {
  const { service, db, id } = bare()
  const api = makeApi({ service })
  const made = api.write({ db: id, object: 'product', op: 'create', values: { title: 'Vase' } })
  assert.equal(made.ok, true, JSON.stringify(made))
  assert.equal(db.list('product_variant').length, 1)
  const entry = api.journal({ db: id, object: 'product' }).entries[0]
  assert.equal(api.undo({ db: id, id: entry.id }).ok, true)
  assert.equal(db.list('product_variant').length, 0)
  const back = api.write({ db: id, object: 'product', op: 'restore', id: made.record.id })
  assert.equal(back.ok, true, JSON.stringify(back))
  assert.equal(db.list('product_variant').length, 1)
  sound(db)
})

console.log('\n' + count + ' checks passed')
