// The card readers (pay/cards.mjs) against a Stripe in memory: nobody is charged twice, a lost answer is found again, the key is never told, a ticket holds a payment once.
//
//   node packages/kybernos-db/test-cards.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { fakeStripe } from './lib-stripe-test.mjs'
import { createRow } from './modules/appointments.mjs'
import { pathsOf } from './modules/host.mjs'
import { installShipped } from './modules/shipped.mjs'
import { formOf, makeCards } from './pay/cards.mjs'
import { routeTable } from './routes.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-cards-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const bad = (r, code) => { assert.equal(r.ok, false, JSON.stringify(r)); assert.equal(r.error ?? r.code, code, JSON.stringify(r)); return r }
const KEY = 'sk_test_good12345678'
const READER = 'tmr_counter1'
let n = 0
const setup = async (options) => {
  const stripe = fakeStripe(options)
  const file = join(root, 'c' + ++n, 'cards.json')
  const cards = makeCards({ file, fetch: stripe.fetch })
  good(await cards.act({ op: 'connect', key: KEY }))
  const start = (id, amount = 24) => cards.act({ op: 'start', id, amount, currency: 'EUR', reader: READER, label: 'Boutique' })
  const look = async (id) => good(await cards.act({ op: 'look', id })).payment
  return { stripe, file, cards, start, look, act: (op, more) => cards.act({ op, ...more }) }
}
const charged = (s) => Object.values(s.intents).filter((i) => i.status === 'succeeded')

test('a form is written the way Stripe reads it', () => {
  assert.deepEqual(formOf({ a: { b: 1, c: { d: true } }, l: ['x', 'y'], none: null }), [['a[b]', '1'], ['a[c][d]', 'true'], ['l[]', 'x'], ['l[]', 'y']])
})
test('the key is kept in a private file and told to nobody; a real key waits', async () => {
  const { cards, file, act } = await setup()
  const seen = cards.read()
  assert.equal(seen.connected, true)
  assert.equal(seen.mode, 'test')
  assert.equal(seen.account.name, 'Atelier')
  assert.deepEqual(seen.readers.map((r) => [r.label, r.online]), [['Comptoir', true]])
  assert.doesNotMatch(JSON.stringify(seen), /sk_test/)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  bad(await act('connect', { key: 'sk_live_good12345678' }), 'live_closed')
  bad(await act('connect', { key: 'hello' }), 'key')
  bad(await act('connect', { key: 'sk_test_wrong12345678' }), 'key')
  assert.match(readFileSync(file, 'utf8'), new RegExp(KEY), 'a refused key does not replace the good one')
  bad(await act('constructor'), 'invalid')
  good(await act('disconnect'))
  assert.equal(cards.read().connected, false)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /sk_test/)
  bad(await act('refresh'), 'not_connected')
})
test('the first reader asks where it is', async () => {
  const { stripe, act } = await setup({ readers: [], locations: [] })
  bad(await act('pair', { code: 'simulated-wpe', label: 'Caisse' }), 'place')
  const r = good(await act('pair', { code: 'simulated-wpe', label: 'Caisse', place: { line1: '1 rue du Port', postal: '29200', city: 'Brest', country: 'fr' } }))
  assert.deepEqual(r.readers.map((x) => x.label), ['Caisse'])
  assert.equal(stripe.locations.length, 1)
  bad(await act('pair', { code: 'nope' }), 'stripe')
  assert.equal(good(await act('unpair', { reader: r.readers[0].id })).readers.length, 0)
})
test('offline check flag identifies unresolved operations without listing them', async () => {
  const { stripe, file, cards, start } = await setup()
  const id = 'sale-0172'
  assert.equal(cards.read().needsCheck, false)
  good(await start(id, 890))
  const before = readFileSync(file)
  const later = makeCards({ file, fetch: stripe.fetch })
  const calls = stripe.calls.length
  assert.equal(later.read().needsCheck, true)
  assert.doesNotMatch(JSON.stringify(later.read()), /sale-0172|pi_|sk_test_|Boutique/)
  assert.deepEqual(later.read({ id }), { ok: true, needsCheck: true })
  for (const other of ['sale-0173', 'constructor', null, [id]]) assert.deepEqual(later.read({ id: other }), { ok: true, needsCheck: false })
  assert.equal(stripe.calls.length, calls)
  assert.deepEqual(readFileSync(file), before)
  stripe.card = 'visa'
  assert.equal(good(await later.act({ op: 'look', id })).payment.state, 'paid')
  assert.equal(later.read().needsCheck, false)
  assert.deepEqual(later.read({ id }), { ok: true, needsCheck: false })
})
test('a card accepted, a button pressed twice', async () => {
  const { stripe, start, look, cards } = await setup()
  assert.equal(good(await start('sale-0001', 12.35)).payment.state, 'waiting')
  good(await start('sale-0001', 12.35))
  assert.equal((await look('sale-0001')).state, 'waiting')
  stripe.card = 'visa'
  const p = await look('sale-0001')
  assert.deepEqual([p.state, p.brand, p.last4], ['paid', 'visa', '4242'])
  assert.equal(p.intent, undefined)
  good(await start('sale-0001', 12.35))
  assert.equal(charged(stripe).length, 1)
  assert.equal(charged(stripe)[0].amount, 1235)
  assert.equal(cards.read().loose.length, 1)
  bad(cards.paid('sale-0001', 12.34), 'card_not_paid')
  assert.equal(good(cards.paid('sale-0001', 12.35)).ref, charged(stripe)[0].id)
  cards.used('sale-0001', 'T-1')
  bad(cards.paid('sale-0001', 12.35), 'card_used')
  assert.equal(cards.read().loose.length, 0)
})
test('a card refused, then another one on the same payment', async () => {
  const { stripe, start, look, act, cards } = await setup()
  await start('sale-0002')
  stripe.card = 'funds'
  assert.deepEqual([(await look('sale-0002')).state, (await look('sale-0002')).reason], ['declined', 'funds'])
  assert.equal(cards.read().needsCheck, false)
  assert.equal(good(await act('again', { id: 'sale-0002' })).payment.state, 'waiting')
  stripe.card = 'visa'
  assert.equal((await look('sale-0002')).state, 'paid')
  assert.equal(Object.keys(stripe.intents).length, 1)
})
test('a network that drops: nobody is charged twice and the answer is found', async () => {
  const a = await setup()
  a.stripe.cut = 'before'
  assert.deepEqual([good(await a.start('sale-0003')).payment.state, (await a.look('sale-0003')).reason], ['failed', 'network'])
  assert.equal(Object.keys(a.stripe.intents).length, 0)
  assert.equal(a.cards.read().needsCheck, false)
  // the answer of the reader is lost after the amount arrived there, and the customer pays
  const b = await setup()
  const real = b.stripe.fetch
  const cards = makeCards({ file: b.file, fetch: (u, o) => { if (u.endsWith('/process_payment_intent')) b.stripe.cut = 'after'; return real(u, o) } })
  assert.equal(good(await cards.act({ op: 'start', id: 'sale-0004', amount: 5, currency: 'EUR', reader: READER })).payment.state, 'lost')
  bad(await cards.act({ op: 'disconnect' }), 'busy')
  b.stripe.card = 'visa'
  // the app was closed meanwhile: another process reads the same file
  const later = makeCards({ file: b.file, fetch: real })
  assert.deepEqual(later.read({ id: 'sale-0004' }), { ok: true, needsCheck: true })
  assert.equal(good(await later.act({ op: 'look', id: 'sale-0004' })).payment.state, 'paid')
  b.stripe.cut = 'before'
  await b.start('sale-0005')
  assert.equal(charged(b.stripe).length, 1)
})
test('giving up, or too late to give up', async () => {
  const { stripe, start, act } = await setup()
  await start('sale-0006')
  assert.equal(good(await act('stop', { id: 'sale-0006' })).payment.state, 'cancelled')
  assert.equal(stripe.readers[0].action, null)
  await start('sale-0007')
  stripe.card = 'visa'
  assert.equal(good(await act('stop', { id: 'sale-0007' })).payment.state, 'paid')
  assert.equal(good(await act('drop', { id: 'sale-0007' })).loose.length, 0)
  assert.equal(stripe.refunds.length, 1)
  bad(await act('drop', { id: 'sale-0007' }), 'missing')
})
test('a reader that is off or busy says so', async () => {
  const { stripe, start } = await setup()
  await start('sale-0008')
  assert.deepEqual([good(await start('sale-0009')).payment.state, good(await start('sale-0010')).payment.reason], ['declined', 'busy'])
  stripe.readers[0].status = 'offline'
  assert.equal(good(await start('sale-0011')).payment.reason, 'offline')
  bad(await start('x'), 'invalid')
  bad(await start('sale-0012', 0), 'invalid')
})
test('a refund goes back once, even when its answer was lost', async () => {
  const { stripe, start, look, act } = await setup()
  await start('sale-0013')
  stripe.card = 'visa'
  await look('sale-0013')
  const ref = charged(stripe)[0].id
  const back = (key, amount) => act('back', { key, ref, amount, currency: 'EUR' })
  stripe.cut = 'after'
  bad(await back('refund-01', 10), 'network')
  assert.equal(good(await back('refund-01', 10)).backs['refund-01'], 'done')
  good(await back('refund-01', 10))
  assert.deepEqual(stripe.refunds.map((r) => r.amount), [1000])
  bad(await back('refund-02', 20), 'stripe')
})

test('the till takes a card payment once, for its amount, and gives its archive', async () => {
  const { stripe, cards, start, look } = await setup()
  const service = makeService({ dir: join(root, 'dbs'), home: join(root, 'home') })
  const on = good(installShipped(service, { id: 'pos', lang: 'en', snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const table = routeTable(makeApi({ service, ports: { cards } }), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, cards)
  const supply = (op, more) => table.supply.run({ db: on.db, op, ...more })
  const product = good(createRow(db, 'product', { title: 'Mug', product_type: 'goods', status: 'live', price: 24, vat: 20 }, 'person')).record.id
  good(await supply('till_open', { fund: 50 }))
  const sell = (payments) => supply('till_sell', { items: [{ product, quantity: 1 }], payments })
  await start('sale-0020')
  bad(await sell([{ method: 'card', amount: 24, card: 'sale-0020' }]), 'card_not_paid')
  stripe.card = 'visa'
  await look('sale-0020')
  bad(await sell([{ method: 'card', amount: 12, card: 'sale-0020' }, { method: 'card', amount: 12, card: 'sale-0020' }]), 'card_not_paid')
  const sold = good(await sell([{ method: 'card', amount: 24, card: 'sale-0020', ref: 'pi_forged' }]))
  assert.equal(db.list('till_payment').find((p) => p.values.sale === sold.id).values.ref, charged(stripe)[0].id)
  bad(await sell([{ method: 'card', amount: 24, card: 'sale-0020' }]), 'card_used')
  // a ref that looks like a payment of the reader is not believed
  const other = good(await sell([{ method: 'card', amount: 24, ref: 'pi_forged' }]))
  assert.ok(!db.list('till_payment').find((p) => p.values.sale === other.id).values.ref)
  const r = good(await table.till.run({ db: on.db, archive: '1' }))
  assert.deepEqual([r.sound, r.tickets, r.broken], [true, 2, []])
  assert.equal(r.archive.days.length + (r.archive.tickets?.length ?? 0) > 1, true)
  assert.deepEqual([table.cards.method, table.card.method], ['GET', 'POST'])
  assert.equal(table.cards.run().loose.length, 0)
})
