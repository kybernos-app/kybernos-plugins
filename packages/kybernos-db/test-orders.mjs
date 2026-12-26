// The Sales and Real estate modules: put in a base that has nothing, or that already has the tables of a theme; the total of an order, and the stock that leaves with it.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { almManifest } from './modules/alm.mjs'
import { COMMERCE, PROPERTIES, SALES } from './modules/commerce.mjs'
import { setModuleState } from './modules/engine.mjs'
import { installTemplateModule, pathsOf } from './modules/host.mjs'
import { changeRow, createRow, linesOf, removeRow, restoreRow } from './modules/orders.mjs'
import { installShipped } from './modules/shipped.mjs'

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const theme = (name) => JSON.parse(readFileSync(new URL(`../kybernos-plugin/themes/${name}/db/${name}.json`, import.meta.url), 'utf8'))

function setup (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-orders-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const paths = pathsOf(service.dir)
  const put = (id, lang) => ok(installShipped(service, { id, lang, snapshots: paths.snapshots }))
  return { service, paths, put, dbOf: (r) => service.byId(r.db).db }
}
/** A shop with a mug (10 in stock) and a delivery of it. */
function shop (t) {
  const s = setup(t)
  const db = s.dbOf(s.put(SALES))
  const add = (object, values) => ok(createRow(db, object, values, 'me')).record
  const mug = add('product', { title: 'Mug', status: 'live', price: 19.9, stock: 10 }).id
  return { ...s, db, add, mug, order: add('orders', { title: 'ORD-1', stage: 'paid' }).id, stock: () => db.get('product', mug).values.stock, value: (id) => db.get('orders', id).values.value }
}

test('Sales brings the products with it, once, and goes off and on without a loss', (t) => {
  const { put, dbOf } = setup(t)
  const r = put(SALES)
  assert.deepEqual(r.installed, ['products', SALES])
  assert.deepEqual(put(SALES).installed, [])
  const db = dbOf(r)
  assert.equal(db.objects().find((o) => o.key === 'stock_move').log, true)
  const id = ok(createRow(db, 'orders', { title: 'A' }, 'me')).record.id
  ok(setModuleState({ db, id: SALES, on: false, by: 'me' }))
  assert.equal(db.objects().some((o) => o.key === 'orders'), false)
  assert.deepEqual(put(SALES).installed, [SALES])
  assert.equal(db.get('orders', id).values.title, 'A')
  assert.deepEqual(db.verify().problems, [])
})

test('a base that has the tables of a theme keeps them, and gains what they lack', (t) => {
  const { service, paths, put, dbOf } = setup(t)
  for (const [id, app] of [['ecommerce', SALES], ['real-estate', PROPERTIES]]) {
    ok(installTemplateModule({ service, template: theme(id), lang: 'fr', by: 'me' }))
    const db = dbOf(put(app))
    const keys = db.objects().map((o) => o.key)
    assert.equal(new Set(keys).size, keys.length)
    for (const o of almManifest(app).objects) for (const f of o.fields) assert.ok(db.objects().find((x) => x.key === o.key).fields.some((x) => x.key === f.key), o.key + '.' + f.key)
    assert.deepEqual(db.verify().problems, [])
  }
  const db = dbOf(put(SALES))
  const property = db.objects().find((o) => o.key === 'property')
  assert.ok(property.fields.find((f) => f.key === 'district').options.length > 5, 'the districts of the theme are still there')
  assert.equal(db.objects().find((o) => o.key === 'orders').fields.find((f) => f.key === 'value').precision, 2, 'a total keeps its cents')
})

test('a line takes the name and the price of its product, and the total follows the lines and the delivery', (t) => {
  const { db, add, mug, order, value } = shop(t)
  const line = add('order_line', { order, product: mug, quantity: 3 })
  assert.deepEqual([line.values.title, line.values.price, value(order)], ['Mug', 19.9, 59.7])
  ok(changeRow(db, 'orders', order, { shipping: 5 }, 'me'))
  assert.equal(value(order), 64.7)
  ok(changeRow(db, 'product', mug, { price: 25 }, 'me'))
  ok(changeRow(db, 'order_line', line.id, { quantity: 1 }, 'me'))
  assert.equal(value(order), 24.9, 'the price agreed stays')
  const bowl = add('product', { title: 'Bowl', price: 8 }).id
  assert.deepEqual(['title', 'price'].map((k) => ok(changeRow(db, 'order_line', line.id, { product: bowl }, 'me')).record.values[k]), ['Bowl', 8])
  ok(changeRow(db, 'orders', order, { value: 1 }, 'me'))
  assert.equal(value(order), 13, 'a total that has lines is not typed')
  ok(removeRow(db, 'order_line', line.id, 'me'))
  assert.equal(value(order), 5)
  assert.equal(add('orders', { title: 'Old', value: 120 }).values.value, 120)
})

test('a line that cannot be: no order, no quantity, a variant of something else', (t) => {
  const { db, mug, order } = shop(t)
  const cup = ok(createRow(db, 'product', { title: 'Cup' }, 'me')).record.id
  const other = db.list('product_variant').find((v) => v.values.product === cup).id
  for (const bad of [{ product: mug }, { order, product: mug, quantity: 0 }, { order, product: mug, variant: other }]) assert.equal(createRow(db, 'order_line', bad, 'me').ok, false, JSON.stringify(bad))
  assert.equal(linesOf(db, order).length, 0)
})

test('the stock leaves with the order, once, and comes back with it', (t) => {
  const { db, add, mug, order, stock } = shop(t)
  const line = add('order_line', { order, product: mug, quantity: 3 }).id
  const stage = (s) => ok(changeRow(db, 'orders', order, { stage: s }, 'me'))
  assert.equal(stock(), 10)
  for (const s of ['shipped', 'shipped', 'delivered']) { stage(s); assert.equal(stock(), 7, s) }
  ok(changeRow(db, 'order_line', line, { quantity: 4 }, 'me'))
  assert.equal(stock(), 6, 'a line put right after the parcel left')
  stage('cancelled')
  assert.equal(stock(), 10)
  stage('shipped')
  ok(removeRow(db, 'orders', order, 'me'))
  assert.equal(stock(), 10)
  assert.equal(db.get('order_line', line).deleted !== null, true)
  ok(restoreRow(db, 'orders', order, 'me'))
  assert.deepEqual([stock(), linesOf(db, order).length], [6, 1])
  const moves = db.list('stock_move').filter((m) => m.values.order === order)
  assert.ok(moves.length > 0 && moves.every((m) => m.values.kind === 'sale' && m.values.document === 'ORD-1'))
  assert.deepEqual(db.verify().problems, [])
})

test('several variants: the line says which one leaves, or nothing is written', (t) => {
  const { db, add, mug, order, stock } = shop(t)
  const blue = add('product_variant', { title: 'Blue', product: mug, stock: 2 }).id
  const line = add('order_line', { order, product: mug }).id
  const r = changeRow(db, 'orders', order, { stage: 'shipped' }, 'me')
  assert.deepEqual([r.ok, r.code, db.get('orders', order).values.stage, stock()], [false, 'which_variant', 'paid', 12])
  ok(changeRow(db, 'order_line', line, { variant: blue }, 'me'))
  ok(changeRow(db, 'orders', order, { stage: 'shipped' }, 'me'))
  assert.equal(db.get('product_variant', blue).values.stock, 1)
})

test('a service, and goods nobody counted, move nothing', (t) => {
  const { db, add, order } = shop(t)
  for (const v of [{ title: 'Engraving', product_type: 'service', price: 5 }, { title: 'New', price: 3 }]) add('order_line', { order, product: add('product', v).id })
  ok(changeRow(db, 'orders', order, { stage: 'shipped' }, 'me'))
  assert.equal(db.list('stock_move').filter((m) => m.values.order === order).length, 0)
})

test('the page writes through the same rules, and takes a change back', (t) => {
  const { service, db, add, mug, order, stock } = shop(t)
  add('order_line', { order, product: mug, quantity: 2 })
  const door = makeApi({ service })
  const at = { db: db.info().id, object: 'orders' }
  ok(door.write({ ...at, op: 'update', id: order, values: { stage: 'shipped' } }))
  assert.equal(stock(), 8)
  const op = db.journal({ object: 'orders', record: order, newest: true, limit: 1 })[0].id
  ok(door.undo({ db: at.db, id: op }))
  assert.deepEqual([stock(), db.get('orders', order).values.stage], [10, 'paid'])
})

test('every label is there in English and in French', () => {
  const missing = []
  const walk = (v, at) => { if (v === null || typeof v !== 'object') return; for (const [k, x] of Object.entries(v)) { if (['label', 'name', 'inverse', 'description'].includes(k) && !(x.en && x.fr)) missing.push(at + '.' + k); walk(x, at + '.' + k) } }
  for (const id of COMMERCE) walk(almManifest(id), id)
  assert.deepEqual(missing, [])
})
