// The e-invoicing platform and the payments by card (connect/), against a pretend Billit and a pretend Stripe: what leaves, what comes back, and what is never done twice. No call leaves this machine.
//
//   node packages/kybernos-db/test-services.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { isReserved } from './access/index.mjs'
import { DOABLE } from './agent/finance-tools.mjs'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { orderFor, placeOf, stateOf } from './connect/billit.mjs'
import { SERVICES_FILE, makeServices } from './connect/service.mjs'
import { cents } from './core/money.mjs'
import { act } from './modules/acts.mjs'
import { changeRow, createRow, removeRow } from './modules/appointments.mjs'
import { readMoney } from './modules/finance.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'
import { hereToday } from './modules/supply.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-services-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const TODAY = hereToday()
const KEY = 'billit-key-0123456789'
let n = 0

/** Both services, in memory: they keep what they are sent and refuse what the real ones refuse. */
function world () {
  const w = { orders: new Map(), once: new Set(), sent: [], payments: [], files: {}, prices: new Map(), links: new Map(), sessions: [], calls: [], next: 1000, down: null }
  const say = (status, body) => new Response(body === undefined ? '' : JSON.stringify(body), { status })
  w.fetch = async (url, init) => {
    const u = new URL(url)
    const h = new Headers(init.headers)
    const path = init.method + ' ' + u.pathname
    w.calls.push(path)
    assert.equal(init.redirect, 'error')
    if (w.down?.(path) === 'before') throw new TypeError('no network')
    const answer = u.host.endsWith('billit.be') ? billit(u, h, path, init) : u.host === 'api.stripe.com' ? stripe(u, h, path, init) : assert.fail('a call to ' + u.host)
    if (w.down?.(path) === 'after') throw new TypeError('cut')
    return answer
  }
  const twice = (h) => { const k = h.get('idempotency-key'); if (k === null) return false; if (w.once.has(k)) return true; w.once.add(k); return false }
  function billit (u, h, path, init) {
    if (h.get('apikey') !== KEY || h.get('partyid') !== '42') return say(401)
    if (path === 'POST /v1/orders') {
      const o = JSON.parse(init.body)
      if (twice(h)) return say(409, { errors: [{ Code: 'x', Description: 'Idempotent token already exists' }] })
      const id = w.next++
      w.orders.set(String(id), { OrderID: id, ...o, host: u.host })
      return say(200, id)
    }
    if (path === 'POST /v1/orders/commands/send') { const b = JSON.parse(init.body); assert.equal(h.get('stricttransporttype'), 'true'); for (const id of b.OrderIDs) { w.sent.push(id); w.orders.get(String(id)).CurrentDocumentDeliveryDetails = { IsDocumentDelivered: false, DocumentDeliveryStatus: 'Pending' } } return say(200, 'OK') }
    if (path === 'GET /v1/orders') {
      const f = u.searchParams.get('$filter') ?? ''
      const cost = f.includes("'Cost'")
      const l = [...w.orders.values()].filter((o) => (cost ? o.OrderDirection === 'Cost' : f === '' || f.includes("'" + o.OrderNumber + "'")))
      const skip = Number(u.searchParams.get('$skip') ?? 0)
      return say(200, { Items: l.slice(skip, skip + Number(u.searchParams.get('$top') ?? 100)).map(({ OrderID, OrderNumber, OrderType }) => ({ OrderID, OrderNumber, OrderType })) })
    }
    const pay = /^POST \/v1\/orders\/(\d+)\/payments$/.exec(path)
    if (pay) { if (twice(h)) return say(409); w.payments.push([pay[1], JSON.parse(init.body)]); return say(200, 'OK') }
    const one = /^GET \/v1\/orders\/(\d+)$/.exec(path)
    if (one) return w.orders.has(one[1]) ? say(200, w.orders.get(one[1])) : say(404)
    const f = /^GET \/v1\/files\/(.+)$/.exec(path)
    if (f) return w.files[f[1]] ? say(200, { FileID: f[1], FileContent: w.files[f[1]] }) : say(404)
    return assert.fail(path)
  }
  function stripe (u, h, path, init) {
    if (!/^Bearer (sk|rk)_(test|live)_/.test(h.get('authorization') ?? '')) return say(401)
    const b = Object.fromEntries(new URLSearchParams(init.body ?? ''))
    if (path === 'POST /v1/prices') { const id = 'price_' + w.next++; w.prices.set(id, b); return say(200, { id }) }
    if (path === 'POST /v1/payment_links') { assert.ok(w.prices.has(b['line_items[0][price]'])); const id = 'plink_' + w.next++; w.links.set(id, { ...b, active: true }); return say(200, { id, url: 'https://buy.stripe.com/' + id }) }
    if (path === 'GET /v1/payment_links') return say(200, { data: [] })
    if (path === 'GET /v1/checkout/sessions') return say(200, { data: w.sessions.filter((s) => s.link === u.searchParams.get('payment_link')) })
    const c = /^POST \/v1\/payment_links\/(.+)$/.exec(path)
    if (c) { w.links.get(c[1]).active = b.active !== 'false'; return say(200, {}) }
    return assert.fail(path)
  }
  return w
}

async function office ({ mode = 'live', card = 'sk_live_0123456789', company = {}, connect = true } = {}) {
  const service = makeService({ dir: join(root, 'w' + n++, 'dbs') })
  const on = good(installShipped(service, { id: 'invoicing', lang: 'fr', snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const id = (o, v) => good(createRow(db, o, v, 'person')).record.id
  const get = (o, i) => db.get(o, i).values
  const go = (op, about = {}) => act(db, { op, ...about }, 'person', {})
  const w = world()
  const services = makeServices({ service, fetch: w.fetch })
  const run = (op, about = {}) => services.run({ db: on.db, op, ...about })
  id('own_company', { title: 'Rivage', address: '12 quai Imaginaire\n44000 Nantes', siren: '900 000 000', vat_number: 'FR00900000000', nature: 'services', ...company })
  const tax = (rate) => db.list('tax').find((t) => t.values.rate === rate).id
  const client = (more = {}) => id('contact', { name: 'Atelier Nord', kind: 'company', address: '14 rue des Essais\n59000 Lille', siren: '900000001', ...more })
  const draft = (contact, lines = [[4, 600, 20]]) => { const i = id('invoice', { title: '', contact }); for (const [quantity, price, rate, discount] of lines) id('invoice_line', { title: 'Conseil', invoice: i, quantity, price, tax: tax(rate), ...(discount ? { discount } : {}) }); return i }
  const issue = (...a) => { const i = draft(...a); good(go('invoice_issue', { id: i })); return i }
  const M = () => readMoney(db)
  const orderOf = (i) => orderFor({ M: M(), invoice: M().get('invoice', i) })
  if (connect) { good(await run('connect', { what: 'billit', key: KEY, party: '42', mode })); good(await run('connect', { what: 'stripe', key: card })) }
  return { service, db, dbId: on.db, id, get, go, w, services, run, client, draft, issue, M, orderOf, tax }
}
const totalOf = (order) => { const by = new Map(); for (const l of order.OrderLines) by.set(l.VATPercentage, cents((by.get(l.VATPercentage) ?? 0) + cents(l.Quantity * l.UnitPriceExcl))); return cents([...by].reduce((t, [rate, base]) => t + base + cents(base * rate / 100), 0)) }

test('a key is tried, kept apart in a file of its own, and never shown again', async () => {
  const o = await office({ connect: false })
  assert.deepEqual(await o.run('state'), { ok: true, billit: null, stripe: null })
  assert.equal((await o.run('connect', { what: 'billit', key: 'wrong-key-000', party: '42', mode: 'test' })).error, 'bad_key')
  assert.equal((await o.run('connect', { what: 'billit', key: KEY, party: 'x', mode: 'test' })).error, 'invalid_party')
  assert.equal((await o.run('connect', { what: 'stripe', key: 'pk_live_0123456789' })).error, 'invalid_key')
  assert.equal((await o.run('state')).billit, null)
  const r = good(await o.run('connect', { what: 'billit', key: KEY, party: '42', mode: 'test' }))
  assert.equal(r.billit.mode, 'test')
  assert.ok(!JSON.stringify([r, await o.run('state')]).includes(KEY))
  const file = join(pathsOf(o.service.dir).root, SERVICES_FILE)
  assert.ok(readFileSync(file, 'utf8').includes(KEY))
  assert.equal(statSync(file).mode & 0o777, 0o600)
  good(await o.run('forget', { what: 'billit' }))
  assert.ok(!readFileSync(file, 'utf8').includes(KEY))
  assert.equal((await o.run('send', { id: o.issue(o.client()) })).error, 'not_connected')
})

test('only an administrator reaches it, and Kaby has no gesture that says « filed »', () => {
  assert.equal(isReserved('/kybernos-db/services'), true)
  for (const op of ['invoice_network', 'invoice_link', 'bill_received']) assert.ok(!DOABLE.includes(op))
})

test('the order that is sent adds up to the invoice, to the cent', async () => {
  const o = await office()
  const c = o.client()
  const i = o.issue(c, [[4, 600, 20], [3, 24, 5.5, 10], [7, 3.33, 20, 12.5]])
  const { order } = good(o.orderOf(i))
  assert.equal(totalOf(order), o.get('invoice', i).total)
  assert.deepEqual([order.OrderNumber, order.OrderType, order.BusinessProcessType, order.Currency], [o.get('invoice', i).title, 'Invoice', 'S1', 'EUR'])
  assert.deepEqual(order.Customer.Identifiers, [{ IdentifierType: 'SIREN', Identifier: '900000001' }, { IdentifierType: 'CTC', Identifier: '900000001' }])
  assert.deepEqual(order.Customer.Addresses[0], { AddressType: 'InvoiceAddress', Name: 'Atelier Nord', Street: '14 rue des Essais', Zipcode: '59000', City: 'Lille', CountryCode: 'FR' })
  good(changeRow(o.db, 'contact', c, { e_address: '900000001_COMPTA' }, 'person'))
  assert.equal(o.orderOf(i).order.Customer.Identifiers[1].Identifier, '900000001_COMPTA')
})

test('a deposit is taken off the final invoice, a credit note names what it corrects', async () => {
  const o = await office()
  const d = o.draft(o.client(), [[1, 1000, 20], [1, 200, 10]])
  const dep = good(o.go('invoice_deposit', { id: d, percent: 30 })).id
  good(o.go('invoice_issue', { id: dep }))
  good(o.go('invoice_issue', { id: d }))
  assert.equal(totalOf(good(o.orderOf(d)).order), o.get('invoice', d).left)
  const cr = good(o.go('invoice_credit', { id: d })).id
  const { order } = good(o.orderOf(cr))
  assert.deepEqual([order.OrderType, order.AboutInvoiceNumber, totalOf(order)], ['CreditNote', o.get('invoice', d).title, 1420])
  assert.ok(order.OrderLines.every((l) => l.Quantity > 0))
})

test('what the platform would refuse is said before anything leaves', async () => {
  const o = await office()
  const before = o.w.calls.length
  const code = async (more, lines) => (await o.run('send', { id: o.issue(o.client(more), lines) })).error
  assert.equal(await code({ kind: 'person' }), 'not_for_platform')
  assert.equal(await code({ country: 'eu' }), 'not_for_platform')
  assert.equal(await code({ siren: '' }), 'no_siren')
  assert.equal(await code({ address: 'Lille' }), 'address_shape')
  assert.equal((await o.run('send', { id: o.draft(o.client()) })).error, 'draft')
  assert.equal(o.w.calls.length, before)
  assert.deepEqual(placeOf('Bât. B\n3 rue du Port, 44000 Nantes, France'), { street: 'Bât. B, 3 rue du Port', zip: '44000', city: 'Nantes' })
  assert.deepEqual(placeOf('3 rue du Port 44000 Nantes'), { street: '3 rue du Port', zip: '44000', city: 'Nantes' })
})

test('without VAT, the reason goes with the invoice', async () => {
  const o = await office({ company: { regime: 'none' } })
  const { order } = good(o.orderOf(o.issue(o.client(), [[1, 100, 0]])))
  assert.deepEqual([order.VentilationCode, order.CustomFields.TaxExemptionReasonCode], ['24', 'VATEX-FR-FRANCHISE'])
})

test('filed once, whatever is cut on the way', async () => {
  const o = await office()
  const i = o.issue(o.client())
  o.w.down = (p) => (p === 'POST /v1/orders' ? 'after' : null)
  assert.equal((await o.run('send', { id: i })).error, 'no_answer')
  assert.equal(o.get('invoice', i).network, 'none')
  o.w.down = (p) => (p === 'POST /v1/orders/commands/send' ? 'after' : null)
  assert.equal((await o.run('send', { id: i })).error, 'no_answer')
  o.w.down = null
  assert.equal(good(await o.run('send', { id: i })).network, 'filed')
  assert.deepEqual([o.w.orders.size, o.w.sent.length, o.get('invoice', i).network], [1, 1, 'filed'])
  assert.equal((await o.run('send', { id: i })).error, 'twice')
  const j = o.issue(o.client())
  const both = await Promise.all([o.run('send', { id: j }), o.run('send', { id: j })])
  assert.deepEqual(both.map((r) => r.ok), [true, false])
  assert.equal(o.w.sent.length, 2)
})

test('an invoice already sent by email can still go to the platform', async () => {
  const o = await office()
  const i = o.issue(o.client())
  good(o.go('invoice_sent', { id: i }))
  good(await o.run('send', { id: i }))
  assert.equal(o.get('invoice', i).network, 'filed')
})

test('in test mode nothing says that the invoice left', async () => {
  const o = await office({ mode: 'test', card: 'sk_test_0123456789' })
  const i = o.issue(o.client())
  assert.equal(good(await o.run('send', { id: i })).test, true)
  assert.equal([...o.w.orders.values()][0].host, 'api.sandbox.billit.be')
  assert.equal(good(await o.run('link', { id: i })).test, true)
  assert.deepEqual([o.get('invoice', i).network, o.get('invoice', i).network_ref ?? null, o.get('invoice', i).pay_link ?? null], ['none', null, null])
  assert.equal((await o.run('receive')).error, 'test_mode')
  const calls = o.w.calls.length
  await o.services.tick()
  assert.equal(o.w.calls.length, calls)
})

test('what became of it is read again, a refusal with its reason', async () => {
  const o = await office()
  const i = o.issue(o.client())
  const { ref } = good(await o.run('send', { id: i }))
  const now = (d) => { o.w.orders.get(ref).CurrentDocumentDeliveryDetails = d }
  now({ IsDocumentDelivered: true, DocumentDeliveryStatus: 'Delivered', DocumentDeliveryInfo: 'Received' })
  await o.services.tick()
  assert.equal(o.get('invoice', i).network, 'received')
  now({ DocumentDeliveryStatus: 'Error', DocumentRefusedDate: '2026-12-26', DocumentRefusedInfo: '<b>SIREN</b> unknown' })
  good(await o.run('check', { id: i }))
  assert.deepEqual([o.get('invoice', i).network, o.get('invoice', i).network_why], ['rejected', 'SIREN unknown'])
  assert.equal(stateOf({}).network, 'none')
})

test('a payment is declared with its own day, once', async () => {
  const o = await office()
  const i = o.issue(o.client())
  good(await o.run('send', { id: i }))
  assert.equal((await o.run('cashed', { id: i })).error, 'empty')
  good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 880 }] }))
  assert.equal((await o.run('cashed', { id: i })).error, 'not_paid')
  good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 2000 }] }))
  let cut = 0
  o.w.down = (p) => (p.endsWith('/payments') && ++cut === 2 ? 'after' : null)
  assert.equal((await o.run('cashed', { id: i })).error, 'no_answer')
  o.w.down = null
  assert.equal(good(await o.run('cashed', { id: i })).declared, 2880)
  assert.deepEqual(o.w.payments.map((p) => p[1]).sort((a, b) => a.Amount - b.Amount), [{ Amount: 880, Date: TODAY }, { Amount: 2000, Date: TODAY }])
  assert.equal(o.get('invoice', i).network, 'cashed')
})

test('an invoice from a supplier comes in once, to check, with its file', async () => {
  const o = await office()
  const cost = (id, number, more = {}) => o.w.orders.set(String(id), { OrderID: id, OrderType: 'Invoice', OrderDirection: 'Cost', OrderNumber: number, OrderDate: TODAY + 'T00:00:00', TotalExcl: 100, TotalVAT: 20, TotalIncl: 120, Supplier: { Name: 'Vega Hébergement', VATNumber: 'FR00900000009' }, ...more })
  o.w.files.f1 = Buffer.from('%PDF-1.4 pretend').toString('base64')
  cost(1, 'V-1', { OrderPDF: { FileID: 'f1' } })
  cost(2, 'V-2', { OrderPDF: { FileID: 'gone' } })
  const r = good(await o.run('receive'))
  assert.deepEqual([r.added.length, r.failed.length], [2, 0])
  const b = o.db.list('supplier_invoice').find((x) => x.values.title === 'V-1')
  assert.deepEqual([b.values.status, b.values.source, b.values.total, b.values.network_ref, b.values.files.length], ['check', 'platform', 120, '1', 1])
  assert.equal(o.db.list('contact').filter((c) => c.values.name === 'Vega Hébergement').length, 1)
  assert.equal(o.db.get('contact', b.values.contact).values.siren, '900000009')
  good(removeRow(o.db, 'supplier_invoice', b.id, 'person'))
  assert.deepEqual(good(await o.run('receive')).added, [])
  // typed by hand before it came: it is the same one
  o.id('supplier_invoice', { title: 'V-3', contact: b.values.contact, issue_date: TODAY, subtotal: 100, vat: 20 })
  cost(3, 'V-3')
  const again = good(await o.run('receive'))
  assert.deepEqual([again.added.length, again.known], [0, 3])
  for (let k = 0; k < 60; k++) cost(100 + k, 'W-' + k)
  assert.equal(good(await o.run('receive')).added.length, 60)
})

test('a link takes what is left, its payment is noted once, and a new link closes the old one', async () => {
  const o = await office()
  const i = o.issue(o.client())
  good(await o.run('link', { id: i }))
  const first = o.get('invoice', i).pay_ref
  assert.equal(o.w.prices.values().next().value.unit_amount, '288000')
  assert.equal(o.w.links.get(first)['restrictions[completed_sessions][limit]'], '1')
  good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 880 }] }))
  good(await o.run('link', { id: i }))
  const second = o.get('invoice', i).pay_ref
  assert.notEqual(second, first)
  assert.deepEqual([o.w.links.get(first).active, o.w.links.get(second).active], [false, true])
  o.w.sessions.push({ id: 'cs_0', link: second, payment_status: 'unpaid', currency: 'eur', amount_total: 200000 }, { id: 'cs_1', link: second, payment_status: 'paid', currency: 'eur', amount_total: 200000, payment_intent: 'pi_1', created: Date.now() / 1000 })
  await o.services.tick()
  await o.services.tick()
  assert.deepEqual([o.get('invoice', i).status, o.get('invoice', i).left, o.get('invoice', i).pay_ref ?? null], ['paid', 0, null])
  assert.deepEqual(o.db.list('payment').filter((p) => p.values.ref === 'pi_1').map((p) => [p.values.amount, p.values.method]), [[2000, 'online']])
  assert.equal((await o.run('link', { id: i })).error, 'paid')
})

test('paid by transfer and by card: it is said, and no wrong payment is written', async () => {
  const o = await office()
  const i = o.issue(o.client())
  good(await o.run('link', { id: i }))
  good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 2880 }] }))
  o.w.sessions.push({ id: 'cs_1', link: o.get('invoice', i).pay_ref, payment_status: 'paid', currency: 'eur', amount_total: 288000, payment_intent: 'pi_1', created: Date.now() / 1000 })
  await o.services.tick()
  assert.equal((await o.run('state')).stripe.trouble, 'paid_twice')
  assert.equal(good(await o.run('check', { id: i })).payments[0].code, 'paid_twice')
  assert.equal(o.db.count('payment'), 1)
})

test('a link is closed by hand, and by itself once the invoice is paid another way', async () => {
  const o = await office()
  const [i, j] = [o.issue(o.client()), o.issue(o.client())]
  good(await o.run('link', { id: i }))
  good(await o.run('link', { id: j }))
  const refs = [i, j].map((x) => o.get('invoice', x).pay_ref)
  good(await o.run('unlink', { id: i }))
  good(o.go('pay', { parts: [{ k: 'invoice', id: j, amount: 2880 }] }))
  await o.services.tick()
  assert.deepEqual(refs.map((r) => o.w.links.get(r).active), [false, false])
  assert.equal(o.get('invoice', j).pay_link ?? null, null)
})

test('one Stripe account for the company: the one of the till serves the links until another key is given', async () => {
  const o = await office({ connect: false })
  const w = world()
  const services = makeServices({ service: o.service, fetch: w.fetch, cards: { account: () => ({ key: 'sk_test_0123456789', mode: 'test' }) } })
  const state = (r) => r.stripe
  assert.deepEqual(state(await services.run({ db: o.dbId, op: 'state' })), { mode: 'test', seen: null, trouble: null, shared: true })
  assert.equal(good(await services.run({ db: o.dbId, op: 'link', id: o.issue(o.client()) })).test, true)
  assert.equal(good(await services.run({ db: o.dbId, op: 'connect', what: 'stripe', key: 'sk_live_0123456789' })).stripe.shared, undefined)
})

test('a card on a reader pays an invoice only when it went through, for this amount, once, and never from a test account', async () => {
  const o = await office({ connect: false })
  const i = o.issue(o.client())
  const used = {}
  let mode = 'live'
  const cards = { read: () => ({ mode }), paid: (id, amount) => (used[id] ? { ok: false, error: 'card_used' } : id === 'went' && amount === 1000 ? { ok: true, ref: 'pi_1' } : { ok: false, error: 'card_not_paid' }), used: (id, by) => { used[id] = by } }
  const api = makeApi({ service: o.service, ports: { cards } })
  const pay = (card, amount) => api.supply({ db: o.dbId, op: 'pay', parts: [{ k: 'invoice', id: i, amount }], amount, card })
  assert.equal(pay('other', 1000).error, 'card_not_paid')
  assert.equal(pay('went', 2000).error, 'card_not_paid')
  mode = 'test'
  assert.equal(pay('went', 1000).error, 'test_card')
  mode = 'live'
  good(pay('went', 1000))
  assert.equal(pay('went', 1000).error, 'card_used')
  assert.deepEqual(o.db.list('payment').map((p) => [p.values.amount, p.values.method, p.values.ref]), [[1000, 'in_person', 'pi_1']])
  assert.equal(o.get('invoice', i).left, 1880)
})
