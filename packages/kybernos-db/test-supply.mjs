// Purchases, Inventory, Manufacturing, Quality, Maintenance and the till on real SQLite: where the goods are, what each gesture writes, and what it refuses. A small candle workshop.
//
//   node packages/kybernos-db/test-supply.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { supplyTools } from './agent/supply-tools.mjs'
import { equipmentState, scheduleOf } from './core/schedule.mjs'
import { plusDays } from './core/supply.mjs'
import { byRate, cashOf, dayTotals, openDay } from './core/till.mjs'
import { changeRow, createRow, removeRow, restoreRow } from './modules/appointments.mjs'
import { pathsOf } from './modules/host.mjs'
import { GOODS, installShipped } from './modules/shipped.mjs'
import { leftOf } from './web/shop.mjs'
import { act, checkTill } from './modules/supply-acts.mjs'
import { adjustStock, countStock, hereToday, readSupply } from './modules/supply.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-supply-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const code = (r) => { assert.equal(r.ok, false, JSON.stringify(r)); return r.code }
const TODAY = hereToday()
let n = 0

/** Wax and wicks are bought, a paste is made of them, a candle is made of the paste. */
function workshop ({ modules = ['sales', ...GOODS], lang = 'en' } = {}) {
  const service = makeService({ dir: join(root, 'w' + n++) })
  let on
  for (const id of modules) on = good(installShipped(service, { id, lang, snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const add = (o, v) => createRow(db, o, v, 'person')
  const id = (o, v) => good(add(o, v)).record.id
  const get = (o, i) => db.get(o, i).values
  const go = (op, about = {}) => act(db, { op, ...about }, 'person', {})
  const product = (v) => { const p = id('product', { status: 'live', product_type: 'goods', vat: 20, ...v }); return { id: p, v: db.list('product_variant').find((x) => x.values.product === p).id } }
  const S = () => readSupply(db)
  const stock = (x, place, lot) => S().at(x.v, place, lot)
  return { service, db, add, id, get, go, product, S, stock, main: S().main() }
}
function candles (more) {
  const w = workshop(more)
  const wax = w.product({ title: 'Wax', unit: 'kg', track: 'lot' })
  const wick = w.product({ title: 'Wick', reorder_at: 20, high: 100 })
  const candle = w.product({ title: 'Candle', price: 24, track: 'lot' })
  const supplier = w.id('contact', { name: 'Cires du Nord', kind: 'company', type: 'supplier', lead: 4 })
  const bench = w.id('work_center', { title: 'Bench', rate: 30 })
  const bom = w.id('bom', { title: 'Candle', product: candle.id, quantity: 10, keeps: 700 })
  w.id('bom_line', { bom, product: wax.id, quantity: 2, title: '' })
  w.id('bom_line', { bom, product: wick.id, quantity: 10, title: '' })
  w.id('bom_step', { bom, title: 'Pour', center: bench, setup: 10, minutes: 2 })
  good(w.go('bom_live', { id: bom }))
  /** Buys and receives the wax and the wicks. */
  const buy = (kg = 20, wicks = 100, lot = 'W1') => {
    const order = w.id('purchase_order', { contact: supplier, title: '' })
    const [a, b] = [w.id('purchase_line', { order, product: wax.id, quantity: kg, price: 6, title: '' }), w.id('purchase_line', { order, product: wick.id, quantity: wicks / 50, pack: 50, price: 5, title: '' })]
    good(w.go('order_send', { id: order }))
    return { order, a, b, got: good(w.go('order_receive', { id: order, lines: [{ line: a, accepted: kg, lot }, { line: b, accepted: wicks }] })) }
  }
  return { ...w, wax, wick, candle, supplier, bench, bom, buy }
}

test('each module goes in alone, and brings the locations it needs', () => {
  for (const id of GOODS) {
    const w = workshop({ modules: [id], lang: 'fr' })
    const on = w.db.modules().filter((m) => m.state === 'active').map((m) => m.id)
    assert.ok(on.includes(id))
    if (id !== 'maintenance') assert.deepEqual(w.db.list('warehouse').map((x) => x.values.title), ['Stock principal', 'En route', 'Refusés'])
  }
})

test('an order of a supplier: its number, its total, what is received, what is refused, what goes back', () => {
  const w = candles()
  const order = w.id('purchase_order', { contact: w.supplier, title: '' })
  assert.equal(w.get('purchase_order', order).title, 'PO-0001')
  assert.equal(code(w.go('order_send', { id: order })), 'empty')
  const line = w.id('purchase_line', { order, product: w.wick.id, quantity: 4, pack: 50, price: 5, title: '' })
  assert.deepEqual([w.get('purchase_line', line).title, w.get('purchase_line', line).variant, w.get('purchase_order', order).value], ['Wick', w.wick.v, 20])
  assert.equal(code(changeRow(w.db, 'purchase_order', order, { status: 'ordered' }, 'person')), 'by_gesture')
  assert.equal(code(w.go('order_receive', { id: order, lines: [{ line, accepted: 1 }] })), 'not_sent')
  good(w.go('order_send', { id: order }))
  assert.deepEqual([w.get('purchase_order', order).status, w.get('purchase_order', order).due], ['ordered', plusDays(TODAY, 4)])
  assert.equal(code(changeRow(w.db, 'purchase_line', line, { quantity: 9 }, 'person')), 'sent')
  assert.equal(w.S().supplierOf(w.wick.v).price, 5)
  assert.equal(w.S().coming(w.wick.v), 200)
  const r = good(w.go('order_receive', { id: order, lines: [{ line, accepted: 120, refused: 30, why: 'Broken' }] }))
  assert.equal(r.state, 'part')
  assert.deepEqual([w.stock(w.wick, w.main), w.S().onHand(w.wick.v), w.get('product', w.wick.id).stock], [120, 120, 150])
  assert.equal(w.S().averageOf(w.wick.v), 0.1)
  assert.equal(w.db.list('quality_issue')[0].values.quantity, 30)
  assert.equal(code(w.go('order_close', { id: order })), 'still_expected')
  assert.equal(code(w.go('order_return', { id: order, line, quantity: 121 })), 'too_many')
  good(w.go('order_return', { id: order, line, quantity: 20, again: true }))
  assert.equal(w.S().coming(w.wick.v), 100)
  good(w.go('order_drop', { id: order }))
  good(w.go('order_close', { id: order }))
  assert.equal(code(removeRow(w.db, 'purchase_order', order, 'person')), 'received')
  assert.equal(code(w.add('receipt', { title: 'x', order })), 'by_gesture')
})

test('the prices of several suppliers are compared, and choosing one puts the others away', () => {
  const w = candles()
  const other = w.id('contact', { name: 'Wax & Co', kind: 'company' })
  w.id('product_supplier', { product: w.wick.id, contact: other, price: 9, pack: 100, title: '' })
  const first = w.id('purchase_order', { contact: w.supplier, title: '' })
  w.id('purchase_line', { order: first, product: w.wick.id, quantity: 3, pack: 50, price: 5, title: '' })
  const { made } = good(w.go('order_compare', { id: first, contacts: [w.supplier, other] }))
  assert.equal(made.length, 1)
  const l = w.S().purchaseLines(made[0])[0]
  assert.deepEqual([l.quantity, l.pack, l.price], [2, 100, 9])
  good(w.go('order_send', { id: made[0] }))
  assert.equal(w.get('purchase_order', first).status, 'cancelled')
})

test('what runs low is bought again in whole packs, in the order being prepared', () => {
  const w = candles()
  w.id('product_supplier', { product: w.wick.id, contact: w.supplier, price: 5, pack: 30, title: '' })
  const l = w.S().rebuy().find((x) => x.variant === w.wick.v)
  assert.equal(l.n, 120)
  const a = good(w.go('buy', { items: [{ variant: l.variant, quantity: l.n }] }))
  const b = good(w.go('buy', { items: [{ variant: l.variant, quantity: 60 }] }))
  assert.equal(a.id, b.id)
  assert.deepEqual([w.S().purchaseLines(a.id).map((x) => [x.quantity, x.pack]), w.get('purchase_order', a.id).value], [[[4, 30]], 20])
  assert.equal(code(w.go('buy', { items: [{ variant: w.wax.v, quantity: 1 }] })), 'no_supplier')
})

test('goods on the way are nowhere, and what is lost on the way is written', () => {
  const w = candles()
  w.buy()
  w.buy(5, 50, 'W2')
  const shop = w.id('warehouse', { title: 'Shop' })
  const t = good(w.go('transfer_new', { dest: shop, items: [{ variant: w.wax.v, quantity: 22 }] })).id
  good(w.go('transfer_send', { id: t }))
  assert.equal(w.S().of('transfer_line', 'transfer', t).length, 2)
  assert.deepEqual([w.stock(w.wax, w.main), w.S().usable(w.wax.v), w.stock(w.wax, shop)], [3, 3, 0])
  assert.equal(code(removeRow(w.db, 'stock_transfer', t, 'person')), 'sent')
  const line = w.S().of('transfer_line', 'transfer', t).find((x) => x.sent === 20)
  assert.equal(good(w.go('transfer_receive', { id: t, lines: [{ line: line.id, got: 19 }] })).lost, 1)
  assert.deepEqual([w.stock(w.wax, shop), w.get('product', w.wax.id).stock], [21, 24])
  const over = good(w.go('transfer_new', { from: shop, dest: w.main, items: [{ variant: w.wax.v, quantity: 22 }] })).id
  assert.equal(code(w.go('transfer_send', { id: over })), 'short')
  assert.equal(code(removeRow(w.db, 'warehouse', shop, 'person')), 'place_used')
})

test('a count compares with the stock at the moment of the count', () => {
  const w = candles()
  w.buy()
  const c = good(w.go('count_new'))
  assert.equal(c.lines, 2)
  const line = (p) => w.S().of('count_line', 'count', c.id).find((x) => x.variant === p.v).id
  good(changeRow(w.db, 'count_line', line(w.wick), { counted: 95 }, 'person'))
  good(adjustStock(w.db, { variant: w.wick.v, quantity: -10, reason: 'Taken after' }, 'person'))
  assert.equal(code(w.go('count_apply', { id: c.id })), 'not_counted')
  const r = good(w.go('count_apply', { id: c.id, partial: true }))
  assert.deepEqual([r.gaps, r.value, w.stock(w.wick, w.main)], [1, -0.5, 85])
  assert.equal(code(changeRow(w.db, 'count_line', line(w.wick), { counted: 1 }, 'person')), 'sent')
})

test('a product in two places is corrected in one of them', () => {
  const w = candles()
  w.buy()
  const shop = w.id('warehouse', { title: 'Shop' })
  const t = good(w.go('transfer_new', { dest: shop, items: [{ variant: w.wick.v, quantity: 40 }] })).id
  good(w.go('transfer_send', { id: t })); good(w.go('transfer_receive', { id: t }))
  assert.equal(code(countStock(w.db, { variant: w.wick.v, quantity: 90, reason: 'Count' }, 'person')), 'which_place')
  good(countStock(w.db, { variant: w.wick.v, warehouse: shop, quantity: 38, reason: 'Count' }, 'person'))
  assert.deepEqual([w.stock(w.wick, shop), w.stock(w.wick, w.main), w.get('product', w.wick.id).stock], [38, 60, 98])
})

test('making takes the components, the scrap included, and the pieces enter at their cost', () => {
  const w = candles()
  const { id } = good(w.go('make', { items: [{ variant: w.candle.v, quantity: 30 }], confirm: true }))
  assert.equal(w.get('production', id).title, 'WO-0001')
  assert.equal(w.S().stepsOf(id)[0].plan, 70)
  assert.equal(w.S().partsOf(id), 'short')
  const miss = w.go('declare', { id, good: 10 })
  assert.equal(code(miss), 'short')
  assert.equal(miss.missing.length, 2)
  w.buy()
  assert.deepEqual([w.S().reserved(w.wick.v), w.S().free(w.wick.v)], [30, 70])
  const r = good(w.go('declare', { id, good: 9, scrap: 1, why: 'Cracked', lot: 'C1' }))
  // 2 kg at 6, 10 wicks at 0.1, 30 minutes at 30 an hour, on nine good pieces
  assert.equal(r.unit, 3.1111)
  assert.deepEqual([w.stock(w.wax, w.main), w.stock(w.wick, w.main), w.stock(w.candle, w.main), r.finished], [18, 90, 9, false])
  assert.equal(w.get('stock_lot', r.lot).expires, plusDays(TODAY, 700))
  assert.equal(good(w.go('declare', { id, good: 21, lot: 'C1' })).finished, true)
  assert.deepEqual([w.get('production', id).status, w.S().stepsOf(id)[0].status], ['done', 'done'])
  good(w.go('undo_run', { id: r.run }))
  assert.equal(code(w.go('undo_run', { id: r.run })), 'undone')
  assert.deepEqual([w.stock(w.candle, w.main), w.stock(w.wick, w.main), w.S().madeOf(id), w.get('production', id).status], [21, 79, 21, 'doing'])
  assert.equal(code(changeRow(w.db, 'production', id, { quantity: 20 }, 'person')), 'already_made')
  assert.equal(code(w.go('work_state', { id, status: 'cancelled' })), 'declared')
})

test('a bill of materials in use is copied to be changed, and never contains itself', () => {
  const w = candles()
  const line = w.S().bomLines(w.bom)[0].id
  assert.equal(code(changeRow(w.db, 'bom_line', line, { quantity: 3 }, 'person')), 'bom_used')
  const v2 = good(w.go('bom_version', { id: w.bom })).id
  assert.deepEqual([w.get('bom', v2).version, w.get('bom', v2).status, w.S().bomLines(v2).length, w.S().bomSteps(v2).length], [2, 'draft', 2, 1])
  good(w.go('bom_live', { id: v2 }))
  assert.equal(w.get('bom', w.bom).status, 'old')
  const back = w.id('bom', { title: 'Wax again', product: w.wax.id, quantity: 1 })
  w.id('bom_line', { bom: back, product: w.candle.id, quantity: 1, title: '' })
  assert.equal(code(w.go('bom_live', { id: back })), 'loop')
  assert.equal(code(w.add('bom_line', { bom: back, product: w.wax.id, quantity: 1, title: '' })), 'loop')
})

test('from the orders of the customers to what must be made and bought', () => {
  const w = candles()
  w.buy(2, 50)
  const order = w.id('orders', { title: 'S1', stage: 'new', due: plusDays(TODAY, 10) })
  w.id('order_line', { order, product: w.candle.id, quantity: 30, price: 24, title: 'Candle' })
  const p = w.S().needPlan()
  assert.deepEqual(p.make.map((x) => [x.variant, x.q]), [[w.candle.v, 30]])
  assert.deepEqual(p.buy.map((x) => [x.variant, x.q]), [[w.wax.v, 4]])
})

test('the workshop has one job at a time, and a breakdown stops it', () => {
  const w = candles()
  w.buy()
  const { made: [a, b] } = good(w.go('make', { items: [{ variant: w.candle.v, quantity: 30 }, { variant: w.candle.v, quantity: 20 }], confirm: true }))
  const step = (o) => w.S().stepsOf(o)[0].id
  const P = scheduleOf(w.S(), { now: 540, nowMs: Date.now() })
  const [x, y] = [P.steps.get(step(a)), P.steps.get(step(b))]
  assert.ok(x.b <= y.a || y.b <= x.a)
  good(w.go('step', { id: step(a), do: 'start' }))
  assert.equal(code(w.go('step', { id: step(b), do: 'start' })), 'center_busy')
  const machine = w.id('equipment', { title: 'Melter', center: w.bench })
  const down = good(w.go('breakdown', { equipment: machine, title: 'Cold' }))
  assert.deepEqual([down.paused, w.S().stepsOf(a)[0].status, equipmentState(w.S(), machine)], [[step(a)], 'paused', 'down'])
  assert.equal(code(w.go('step', { id: step(a), do: 'start' })), 'center_down')
  assert.equal(code(w.go('breakdown', { equipment: machine })), 'already_down')
  good(w.go('repaired', { id: down.id, cost: 80 }))
  assert.equal(good(w.go('step', { id: step(a), do: 'end' })).next, null)
  const plan = w.id('care_plan', { title: 'Clean', equipment: machine, every: 30, last: '2020-01-01' })
  assert.equal(equipmentState(w.S(), machine), 'care')
  assert.equal(good(w.go('care_done', { plan })).next, plusDays(TODAY, 30))
  assert.equal(equipmentState(w.S(), machine), 'ok')
})

test('a compulsory check keeps the lot until it passes', () => {
  const w = candles()
  w.buy()
  const point = w.id('quality_point', { title: 'Weight', product: w.candle.id, moment: 'run', type: 'measure', min: 190, max: 210, block: true })
  const { id } = good(w.go('make', { items: [{ variant: w.candle.v, quantity: 10 }] }))
  const { lot } = good(w.go('declare', { id, good: 10 }))
  assert.deepEqual([w.get('stock_lot', lot).status, w.S().usable(w.candle.v), w.S().onHand(w.candle.v)], ['hold', 0, 10])
  assert.equal(code(changeRow(w.db, 'stock_lot', lot, { status: 'free' }, 'person')), 'check_waits')
  const check = w.db.list('quality_check')[0].id
  assert.equal(code(w.go('check_result', { id: check, passed: true })), 'no_value')
  const ko = good(w.go('check_result', { id: check, value: 180 }))
  assert.deepEqual([ko.passed, ko.lot, w.get('quality_issue', ko.issue).quantity], [false, 'blocked', 10])
  const again = good(w.go('check_again', { id: check })).id
  assert.equal(good(w.go('check_result', { id: again, value: 200 })).lot, 'free')
  assert.equal(code(w.go('check_result', { id: again, value: 200 })), 'already_checked')
  const wait = w.id('quality_check', { title: 'x', point, lot })
  assert.equal(good(w.go('check_result', { id: wait, value: 1 })).lot, 'blocked')
  const issue = w.db.list('quality_issue').at(-1).id
  assert.equal(good(w.go('issue_decide', { id: issue, decision: 'scrap' })).out, 10)
  assert.equal(w.S().onHand(w.candle.v), 0)
})

test('an order of a customer leaves with the lot that expires first, and a recall finds it', () => {
  const w = candles()
  w.buy()
  const { id } = good(w.go('make', { items: [{ variant: w.candle.v, quantity: 20 }] }))
  const a = good(w.go('declare', { id, good: 10, lot: 'LATE', expires: '2099-01-01' })).lot
  const b = good(w.go('declare', { id, good: 10, lot: 'SOON', expires: '2098-01-01' })).lot
  const order = w.id('orders', { title: 'S1', stage: 'new' })
  w.id('order_line', { order, product: w.candle.id, quantity: 12, price: 24, title: 'Candle' })
  assert.equal(w.S().free(w.candle.v), 8)
  // the online shop offers the same number, the order taken off once
  assert.equal(leftOf(w.db, TODAY)(w.candle.id, null), 8)
  good(changeRow(w.db, 'orders', order, { stage: 'shipped' }, 'person'))
  assert.deepEqual([w.stock(w.candle, w.main, b), w.stock(w.candle, w.main, a)], [0, 8])
  const wax = w.S().T('stock_lot').find((l) => l.title === 'W1').id
  const r = good(w.go('lot_recall', { id: wax }))
  assert.deepEqual([r.lots.length, r.orders, r.sold, w.get('stock_lot', a).status], [3, [order], 12, 'blocked'])
  good(changeRow(w.db, 'orders', order, { stage: 'cancelled' }, 'person'))
  assert.deepEqual([w.stock(w.candle, w.main, b), w.stock(w.candle, w.main, a)], [10, 10])
})

test('the till: a ticket at the price of the day, its refund, its close, and a chain nobody changes', () => {
  const w = candles()
  w.buy()
  const { id } = good(w.go('make', { items: [{ variant: w.candle.v, quantity: 20 }] }))
  good(w.go('declare', { id, good: 20 }))
  const book = w.product({ title: 'Book', price: 10, vat: 5.5, product_type: 'service' })
  assert.equal(code(w.go('till_sell', { items: [{ product: w.candle.id, quantity: 1 }], payments: [] })), 'till_closed')
  good(w.go('till_open', { fund: 100 }))
  assert.equal(code(w.go('till_open', {})), 'already_open')
  const items = [{ product: w.candle.id, quantity: 2, cut: 10 }, { product: book.id, quantity: 1 }]
  assert.equal(code(w.go('till_sell', { items, payments: [{ method: 'cash', amount: 50 }] })), 'not_paid')
  assert.equal(code(w.go('till_sell', { items, total: 58, payments: [] })), 'price_changed')
  const t = good(w.go('till_sell', { items, total: 53.2, payments: [{ method: 'cash', amount: 20, given: 50 }, { method: 'card', amount: 33.2, ref: 'pi_1' }] }))
  assert.deepEqual([t.title, t.value, t.back, w.S().onHand(w.candle.v)], ['T1-1', 53.2, 30, 18])
  assert.deepEqual([w.get('till_sale', t.id).vat, w.get('till_sale', t.id).pay], [7.72, 'split'])
  assert.equal(code(changeRow(w.db, 'till_sale', t.id, { value: 1 }, 'person')), 'by_gesture')
  assert.equal(w.db.update('till_sale', t.id, { value: 1 }, 'person').ok, false)
  assert.equal(w.db.remove('till_sale', t.id, 'person').ok, false)
  const line = w.S().of('till_line', 'sale', t.id).find((l) => l.product === w.candle.id).id
  assert.equal(code(w.go('till_refund', { id: t.id, lines: [{ line, quantity: 3 }], method: 'card' })), 'too_many')
  const back = good(w.go('till_refund', { id: t.id, lines: [{ line, quantity: 1 }], method: 'card' }))
  assert.deepEqual([back.value, w.S().onHand(w.candle.v)], [-21.6, 19])
  assert.equal(code(w.go('till_refund', { id: t.id, lines: [{ line, quantity: 2 }], method: 'card' })), 'too_many')
  good(w.go('till_cash', { amount: -30, title: 'Stamps' }))
  assert.equal(cashOf(w.S(), openDay(w.S())), 90)
  assert.equal(code(w.go('till_close', { counted: 88 })), 'gap')
  const z = good(w.go('till_close', { counted: 88, why: 'Change' }))
  assert.deepEqual([z.gap, z.totals.value, z.totals.card, z.totals.cards, z.totals.rates.map((r) => r.rate)], [-2, 31.6, 11.6, 2, [20, 5.5]])
  assert.equal(w.get('till_session', z.id).forever, 31.6)
  assert.equal(code(changeRow(w.db, 'till_session', z.id, { gap: 0 }, 'person')), 'by_gesture')
  good(w.go('till_open', { fund: 88 }))
  good(w.go('till_sell', { items: [{ product: book.id, quantity: 1 }], payments: [{ method: 'cash', amount: 10 }] }))
  assert.equal(good(w.go('till_close', { counted: 98 })).totals.value, 10)
  assert.deepEqual(checkTill(w.db), { ok: true, tickets: 3, days: 2, broken: [] })
  assert.deepEqual(dayTotals(w.S(), w.S().get('till_session', z.id)).refunds, 1)
  assert.deepEqual(byRate([{ vat: 20, total: 12 }]), [{ rate: 20, total: 12, net: 10, vat: 2 }])
})

test('a combo is sold as its parts, each with its share of the price, and the till sells what the stock missed', () => {
  const w = workshop({ modules: ['pos'] })
  const [a, b] = [w.product({ title: 'A', price: 10 }), w.product({ title: 'B', price: 20 })]
  const box = w.id('product', { title: 'Box', status: 'live', product_type: 'combo', price: 24.99, vat: 20 })
  for (const p of [a, b]) w.id('product_combo', { title: 'Pick ' + p.id, combo: box, product: p.id, quantity: 1 })
  good(w.go('till_open', { fund: 0 }))
  assert.equal(code(w.go('till_sell', { items: [{ product: box, quantity: 1 }], payments: [] })), 'choose_parts')
  const t = good(w.go('till_sell', { items: [{ product: box, quantity: 1, parts: [{ product: a.id }, { product: b.id }] }], payments: [{ method: 'cash', amount: 24.99 }] }))
  assert.deepEqual(w.S().of('till_line', 'sale', t.id).map((l) => l.total).sort(), [16.66, 8.33])
  assert.deepEqual([w.S().onHand(a.v), w.S().onHand(b.v)], [-1, -1])
})

test('a parent takes its lines with it and brings them back', () => {
  const w = candles()
  const order = w.id('purchase_order', { contact: w.supplier, title: '' })
  w.id('purchase_line', { order, product: w.wick.id, quantity: 1, price: 5, title: '' })
  good(removeRow(w.db, 'purchase_order', order, 'person'))
  assert.equal(w.db.list('purchase_line').length, 0)
  good(restoreRow(w.db, 'purchase_order', order, 'person'))
  assert.deepEqual([w.S().purchaseLines(order).length, w.get('purchase_order', order).value], [1, 5])
})

test('the page and Kaby make the same gestures, through one door each', async () => {
  const w = candles()
  const api = makeApi({ service: w.service })
  const post = (body) => api.supply({ ...body }, { via: 'page', person: { id: 'p1', name: 'Inès' } })
  assert.equal(post({ op: 'nope' }).error, 'invalid')
  assert.equal(post({ op: 'order_send', id: 'nope' }).error, 'missing')
  const { order, a } = w.buy()
  const r = post({ op: 'order_receive', id: order, lines: [{ line: a, accepted: 1, lot: 'W1' }] })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(w.get('receipt', r.receipt).by_name, 'Inès')
  const [see, act_] = supplyTools(w.service, {})
  const out = await see.execute({ what: 'stock', id: w.wax.id })
  assert.deepEqual([out.rows[0].on_hand, out.rows[0].where[0].lot_title], [21, 'W1'])
  for (const what of ['stock', 'rebuy', 'needs', 'schedule', 'till']) assert.equal((await see.execute({ what })).ok, true, what)
  assert.equal((await see.execute({ what: 'cost', id: w.candle.id })).bill_of_materials.unit, 2.8)
  assert.equal((await see.execute({ what: 'lot', id: out.rows[0].where[0].lot })).state, 'free')
  assert.equal((await act_.execute({ op: 'make', about: { items: [{ variant: w.candle.v, quantity: 10 }] } })).ok, true)
  const miss = await act_.execute({ op: 'make', about: { items: [{ variant: w.wax.v, quantity: 10 }] } })
  assert.equal(miss.error, 'no_bom')
  assert.equal((await act_.execute({ op: 'till_open', about: {} })).error, 'invalid')
})
