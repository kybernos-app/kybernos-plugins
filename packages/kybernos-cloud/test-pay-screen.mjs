#!/usr/bin/env node
// Offers, payment and top-up (client.js, <pay-words> and PayPage): what each screen offers for each answer of the host, the words it
// says, and how it is wired. The page itself is seen on a sandbox; this runs without React.
//
//   node packages/kybernos-cloud/test-pay-screen.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { offersDocument } from './lib-offers-test.mjs'
import { changeView, offersView } from './pay.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
const between = (from, to) => {
  const a = source.indexOf(from)
  const b = source.indexOf(to, a)
  assert.ok(a >= 0 && b > a, 'block not found: ' + from)
  return source.slice(a, b)
}
let passed = 0
const test = (name, run) => { run(); passed += 1; console.log('  ✓ ' + name) }

const words = between('// <pay-words>', '// </pay-words>')
const changeWords = between('// <change-words>', '// </change-words>')
const pay = new Function(words + changeWords + '\nreturn { PAY_ERRORS, PAY_STORE, payErrorKey, payCurrency, payWho, payOffers, payTopup, payOrderFor, payOrderWords, payDone, payRead, payWrite, payAsksUntil, payChange, payChangeAsk, payChangeError, PAY_CHANGE_ERRORS }')()

const offers = offersView(offersDocument())
const sub = (more = {}) => ({ state: 'active', managed_by: 'web', name: 'Plus', plan_key: 'solo', level_key: 'solo', interval: 'month', currency: 'EUR', next_payment: null, actions: { change: true }, ...more })
const free = sub({ state: 'none', managed_by: null, name: null, plan_key: null, level_key: null, interval: null, currency: null, actions: {} })
const view = (signedIn, who, choice = {}, preferred = 'EUR') => pay.payOffers(offers, signedIn, who, { interval: 'month', currency: null, amount: null, ...choice }, 'fr', preferred)
const card = (v, id) => v.cards.find((c) => c.id === id)
const buttons = (v) => v.cards.map((c) => c.id + ':' + (c.button === null ? '-' : c.button.id + (c.button.disabled === true ? '(off)' : '') + '/' + c.button.tone))

test('on Free: the cards of the levels, the month first, the first level (Starter) in red, the smallest amount of budget', () => {
  const v = view(true, free)
  assert.equal(v.who, 'free')
  assert.equal(v.interval, 'month')
  assert.deepEqual(v.intervals, ['month', 'year'])
  assert.equal(v.saving, 18, 'a saving said once holds for every level')
  assert.deepEqual(buttons(v), ['free:current(off)/plain', 'starter:buy/main', 'solo:buy/line', 'studio:buy/line', 'max:buy/line'])
  assert.deepEqual(card(v, 'solo').price, { m: '24.00', c: 'EUR' })
  assert.deepEqual(card(v, 'starter').price, { m: '11.00', c: 'EUR' })
  assert.deepEqual(card(v, 'starter').features.map((f) => f.line[0]), ['paBudget', 'paComputer', 'paLimits'])
  // twenty times a budget of $0.50 is not a reason to choose: no multiple, the budget is already said
  assert.deepEqual(card(v, 'solo').features.map((f) => f.line[0]), ['paBudget', 'paAllOf'])
  assert.deepEqual(card(v, 'solo').features[0], { line: ['paBudget', { total: { m: '10.00', c: 'USD' } }], note: ['paPool', {}] })
  assert.deepEqual(card(v, 'studio').features.map((f) => f.line[0]), ['paBudget', 'paAllOf'])
  const before = offersDocument(); before.plans[1].components = before.plans[1].components.filter((c) => c.key !== 'starter')
  const old = pay.payOffers(offersView(before), true, free, { interval: 'month', currency: null, amount: null }, 'fr', 'EUR')
  assert.deepEqual(card(old, 'studio').features[1].line, ['paTimes', { times: { n: 2 } }], 'a server without Starter keeps the multiple')
  assert.deepEqual(card(v, 'free').features.map((f) => f.line[0]), ['paFreeKey', 'paFreeGift', 'paFreePhone'])
  // Max: one card for its four sizes, the smallest picked; its one pool said as such (2026-12-10: the app showed no Max at all).
  assert.deepEqual(card(v, 'max').features[0], { line: ['paBudget', { total: { m: '40.00', c: 'USD' } }], note: ['paPool', {}] })
  // A computer sold by itself is bought on the Cloud computers page, and no plan is « a size of Max » because it has one budget.
  assert.deepEqual(offers.individual.levels.map((l) => l.key), ['starter', 'solo', 'studio', 'max', 'max-150', 'max-250', 'max-500'])
  assert.equal(card(v, 'studio').sizes, undefined)
  assert.deepEqual(card(v, 'max').sizes.map((z) => z.key + (z.on ? '*' : '')), ['max*', 'max-150', 'max-250', 'max-500'])
  assert.equal(card(v, 'solo').sizes, undefined)
  assert.deepEqual(v.more.chips.map((c) => [c.n, c.on]), [[10, true], [25, false], [50, false]])
  assert.equal(v.notice, null)
  assert.equal(v.freeLine[0], 'paFreeNow')
  assert.deepEqual(v.tax, ['paTaxIn', {}])
})

test('a size of Max picked: its card, its price and its pool, the others still offered', () => {
  const v = view(true, free, { pool: 'max-250' })
  assert.deepEqual(buttons(v), ['free:current(off)/plain', 'starter:buy/main', 'solo:buy/line', 'studio:buy/line', 'max-250:buy/line'])
  assert.deepEqual(card(v, 'max-250').price, { m: '313.00', c: 'EUR' })
  assert.deepEqual(card(v, 'max-250').features[0].line, ['paBudget', { total: { m: '125.00', c: 'USD' } }])
  assert.deepEqual(card(v, 'max-250').sizes.filter((z) => z.on).map((z) => z.key), ['max-250'])
  assert.deepEqual(card(view(true, sub({ level_key: 'max-500', name: 'Max 500' })), 'max-500').current, true, 'the size the account holds is the one shown')
})

test('by the year: the price per month, and what is taken once is said on the card and on the button', () => {
  const c = card(view(true, free, { interval: 'year' }), 'solo')
  assert.deepEqual(c.price, { m: '19.00', c: 'EUR' })
  assert.deepEqual(c.charged, ['paOnceAYear', { total: { m: '228.00', c: 'EUR' } }])
  assert.deepEqual(c.button.label, ['paChooseYear', { name: 'Plus', total: { m: '228.00', c: 'EUR' } }])
})

test('signed out: the offers are shown, Free starts the sign-in, and the currency may be changed', () => {
  const v = view(false, null)
  assert.equal(v.who, 'out')
  assert.deepEqual(buttons(v), ['free:start/plain', 'starter:buy/main', 'solo:buy/line', 'studio:buy/line', 'max:buy/line'])
  assert.deepEqual([v.currency, v.other], ['EUR', 'USD'])
  assert.equal(view(false, null, { currency: 'USD' }).currency, 'USD')
})

test('with a subscription: it is marked, the other level changes it, and the account keeps its currency', () => {
  const v = view(true, sub({ currency: 'USD' }), { currency: 'EUR' })
  assert.deepEqual([v.currency, v.other], ['USD', null])
  assert.deepEqual(buttons(v), ['free:-', 'starter:change/line', 'solo:current(off)/plain', 'studio:change/line', 'max:change/line'])
  assert.equal(v.freeLine, null)
  assert.deepEqual(buttons(view(true, sub({ actions: { change: false } }))).slice(3), ['studio:change(off)/line', 'max:change(off)/line'])
})

test('a refused payment, or a plan bought elsewhere: said, with « My subscription », and nothing to buy twice', () => {
  for (const [who, key] of [[sub({ state: 'payment_failed' }), 'paPastDue'], [sub({ managed_by: 'app_store', level_key: null }), 'paBoughtApple'], [sub({ managed_by: 'google_play', level_key: null }), 'paBoughtGoogle'], [sub({ managed_by: 'owner', level_key: null }), 'paGranted']]) {
    const v = view(true, who)
    assert.deepEqual(v.notice, { line: [key, {}], mine: true }, key)
    for (const c of v.cards) if (c.button !== null && c.button.id === 'buy') assert.equal(c.button.disabled, true, key + ' ' + c.id)
  }
})

test('a server that does not sell on the web: said, and no button buys', () => {
  const closed = offersView(offersDocument({ channels: { web: { provider: 'none' } } }))
  const v = pay.payOffers(closed, true, free, { interval: 'month', currency: null, amount: null }, 'en', 'USD')
  assert.deepEqual(v.notice, { line: ['paNoSale', {}], mine: false })
  assert.equal(v.more, null)
  assert.ok(v.cards.filter((c) => c.button !== null && c.button.id === 'buy').every((c) => c.button.disabled === true))
  assert.equal(pay.payTopup(closed, true, free, { currency: null, amount: null, custom: '' }, 'USD'), null)
})

const top = (choice = {}, who = free) => pay.payTopup(offers, true, who, { currency: null, amount: null, custom: '', ...choice }, 'EUR')

test('added budget: 25 first, the bounds of the server, a typed amount, and what a person writes', () => {
  assert.deepEqual(top().chips.map((c) => [c.n, c.on]), [[10, false], [25, true], [50, false], [100, false]])
  assert.deepEqual([top().quantity, top().total], [25, { m: '25.00', c: 'EUR' }])
  assert.deepEqual([top({ amount: 100 }).quantity, top({ custom: '2 000' }).quantity, top({ custom: '10' }).quantity], [100, 2000, 10])
  for (const typed of ['9', '2001', '12.5', 'ten', '-10', '1e3']) {
    const v = top({ custom: typed })
    assert.deepEqual([v.quantity, v.bad, v.total], [null, true, null], typed)
    assert.equal(v.chips.some((c) => c.on), false, 'a typed amount unpicks the buttons')
  }
  assert.deepEqual(top().bounds, { min: { n: 10 }, max: { n: 2000 } })
})

test('added budget is used at once without a plan, and after the plan\'s limits with one', () => {
  assert.equal(top({}, free).when[0], 'paTopNow')
  assert.equal(top({}, sub()).when[0], 'paTopWhen')
})

test('what is bought: the host gets plan, level, quantity, currency and period; the page keeps what to say, and no address', () => {
  const level = pay.payOrderFor(offers, { level: 'solo' }, 'EUR', 'year', 'fr')
  assert.deepEqual(level.body, { plan: 'solo', component: 'solo', quantity: 1, currency: 'EUR', interval: 'year' })
  assert.deepEqual(level.order, { kind: 'subscription', name: 'Plus', currency: 'EUR', interval: 'year', charged: '228.00', budgets: { all: '10.00' } })
  assert.equal(pay.payOrderFor(offers, { level: 'studio' }, 'EUR', 'month', 'fr').order.charged, '49.00')
  const added = pay.payOrderFor(offers, { quantity: 25 }, 'USD', 'month', 'en')
  assert.deepEqual(added, { body: { plan: 'topup', quantity: 25, currency: 'USD' }, order: { kind: 'topup', currency: 'USD', charged: '25.00', budget: '25.00' } })
  assert.equal(pay.payOrderFor(offers, { level: 'gold' }, 'EUR', 'month', 'fr'), null)
  assert.equal(pay.payOrderFor(offers, { quantity: 2.5 }, 'EUR', 'month', 'fr'), null)
  assert.deepEqual(pay.payOrderWords(level.order).title, ['paOrderYear', { name: 'Plus', price: { m: '228.00', c: 'EUR' } }])
  assert.deepEqual(pay.payOrderWords(added.order).title, ['paOrderTopup', { budget: { m: '25.00', c: 'USD' }, price: { m: '25.00', c: 'USD' } }])
})

test('paid: a subscription says its budgets and its next payment, added budget says what arrived and until when', () => {
  const order = pay.payOrderFor(offers, { level: 'solo' }, 'EUR', 'month', 'fr').order
  const before = pay.payDone(order, { state: 'confirmed', kind: 'subscription' }, null)
  assert.deepEqual(before.title, ['paDoneSub', { name: 'Plus' }])
  assert.deepEqual(before.rows.map((r) => r.id), ['budget'])
  const split = pay.payDone({ ...order, budgets: { models: '13.00', cloud: '3.00', connectors: '2.00', telephony: '1.00' } }, { state: 'confirmed', kind: 'subscription' }, null)
  assert.deepEqual(split.rows.map((r) => r.id), ['budget', 'models', 'cloud', 'apps', 'tel'], 'an older server splits the credit')
  const after = pay.payDone(order, { state: 'confirmed', kind: 'subscription' }, sub({ next_payment: { date: '2026-12-29T10:00:00.000Z', amount: '24.00', currency: 'EUR' } }))
  assert.deepEqual(after.rows[1], { id: 'next', name: ['paRowNext', {}], value: ['paOnDate', { price: { m: '24.00', c: 'EUR' }, date: { d: '2026-12-29T10:00:00.000Z' } }] })
  const added = pay.payDone(null, { state: 'confirmed', kind: 'topup', topup: { added: '25.00', paid: '25.00', currency: 'EUR', expires_at: '2027-11-30T10:00:00.000Z' } }, null)
  assert.deepEqual(added.title, ['paDoneTopup', { amount: { m: '25.00', c: 'USD' } }])
  assert.deepEqual(added.rows.map((r) => r.id), ['paid', 'until'])
  assert.deepEqual(pay.payDone(null, { state: 'confirmed', kind: 'topup', topup: null }, null).title, ['paDoneTopupPlain', {}])
})

test('the payment waited for is kept a day at most, only when it is whole, and never with an address', () => {
  const kept = new Map()
  const store = { getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }
  const now = Date.parse('2026-11-30T12:00:00.000Z')
  const order = { session_id: 'cs_test_1', expires_at: '2026-11-30T12:35:00.000Z', at: now, ...pay.payOrderFor(offers, { quantity: 10 }, 'EUR', 'month', 'fr').order }
  pay.payWrite(store, order)
  assert.deepEqual(pay.payRead(store, now + 1000), order)
  assert.equal(/https?:/.test(kept.get(pay.PAY_STORE)), false)
  assert.equal(pay.payRead(store, now + 86400000), null)
  assert.equal(pay.payAsksUntil(order), Date.parse(order.expires_at) + 120000)
  for (const junk of ['', 'x', 'null', '{}', JSON.stringify({ ...order, session_id: '../x' }), JSON.stringify({ ...order, kind: 'gift' }), JSON.stringify({ ...order, at: now + 3600000 })]) {
    kept.set(pay.PAY_STORE, junk)
    assert.equal(pay.payRead(store, now), null, junk)
  }
  pay.payWrite(store, null)
  assert.equal(kept.has(pay.PAY_STORE), false)
  assert.doesNotThrow(() => pay.payWrite(null, order))
  assert.equal(pay.payRead(null, now), null)
})

// A preview of a change as the server sends it (contract § 3), reduced by the host.
const previewed = (more = {}, from = {}, to = {}) => changeView({
  from: { component: 'solo', name: 'Plus', interval: 'month', price: '24.00', ...from },
  to: { component: 'studio', name: 'Pro', interval: 'month', price: '49.00', budgets: { models: '28.00', cloud: '6.00', connectors: '5.00' }, ...to },
  currency: 'EUR', rule: 'charged_now', can_apply: true, charge_now: '12.50', next_payment: { date: '2026-12-30T10:00:00.000Z', amount: '49.00' }, ends_at: null, proration_date: 1795000000, ...more,
})
const eur = (m) => ({ m, c: 'EUR' })
const usd = (m) => ({ m, c: 'USD' })

test('a subscriber reads on each card where it leads: the other level, or the same one paid the other way', () => {
  assert.deepEqual(card(view(true, sub()), 'studio').button.label, ['paDoLevel', { name: 'Pro' }])
  assert.deepEqual(card(view(true, sub(), { interval: 'year' }), 'solo').button.label, ['paDoYear', {}])
  assert.deepEqual(card(view(true, sub({ interval: 'year' }), { interval: 'month' }), 'solo').button.label, ['paDoMonth', {}])
  assert.equal(card(view(true, sub()), 'solo').button.id, 'current')
})

test('going up: today’s charge on the saved card, what follows, the new budgets; the button says the amount', () => {
  const q = pay.payChange(previewed(), { brand: 'visa', last4: '4242' })
  assert.deepEqual(q.title, ['paAskLevel', { name: 'Pro' }])
  assert.deepEqual(q.rows.map((r) => [r.id, r.value]), [
    ['today', ['paOnCard', { price: eur('12.50'), last4: '4242' }]],
    ['then', ['paEveryMonth', { price: eur('49.00') }]],
    ['budgets', ['paSplit', { models: usd('28.00'), cloud: usd('6.00'), apps: usd('5.00') }]],
  ])
  assert.deepEqual(q.main, { id: 'apply', label: ['paPayLevel', { price: eur('12.50'), name: 'Pro' }] })
  assert.deepEqual(q.other, { id: 'keep', label: ['paKeep', { name: 'Plus' }] })
  assert.equal(q.minor, true, 'money leaves the card: the line for under 18')
  assert.deepEqual(pay.payChange(previewed(), null).rows[0].value, ['paValue', { value: eur('12.50') }], 'no card known: no digits are made up')
  const nothing = pay.payChange(previewed({ charge_now: '0.00' }), null)
  assert.deepEqual([nothing.main.label, nothing.minor], [['paDoLevel', { name: 'Pro' }], false], 'nothing to pay today: the button does not say « pay »')
  const yearly = pay.payChange(previewed({ charge_now: '180.00', next_payment: { date: '2027-12-30T10:00:00.000Z', amount: '228.00' } }, { component: 'solo' }, { component: 'solo', name: 'Plus', interval: 'year', price: '19.00' }), null)
  assert.deepEqual([yearly.title, yearly.main.label, yearly.other.label], [['paAskYear', { name: 'Plus' }], ['paPayYear', { price: eur('180.00'), name: 'Plus' }], ['paKeepMonth', {}]])
  assert.deepEqual(yearly.rows[1].value, ['paEveryYear', { price: eur('228.00') }], 'what is taken each year is the next payment, not the price per month')
})

test('going down: at once, nothing given back, and keeping is the red button', () => {
  const q = pay.payChange(previewed({ rule: 'no_refund', charge_now: '0.00' }, { component: 'studio', name: 'Pro', price: '49.00' }, { component: 'solo', name: 'Plus', price: '24.00' }), null)
  assert.deepEqual(q.rows[0].value, ['paEachMonthPrice', { price: eur('24.00') }])
  assert.deepEqual(q.notes, [['paNoRefund', { name: 'Pro' }]])
  assert.deepEqual([q.main.id, q.other.id, q.minor], ['keep', 'apply', false])
})

test('a move up is always offered now: a yearly plan picking a higher level on the Monthly tab is offered it yearly (owner, 2026-12-09)', () => {
  const yearly = sub({ interval: 'year' })
  assert.deepEqual(pay.payChangeAsk(offers, yearly, 'studio', 'month'), { body: { component: 'studio', interval: 'year' }, kept: true }, 'the reported bug: Plus yearly, Monthly tab, « Switch to Pro »')
  assert.deepEqual(pay.payChangeAsk(offers, yearly, 'studio', 'year'), { body: { component: 'studio', interval: 'year' }, kept: false })
  assert.deepEqual(pay.payChangeAsk(offers, yearly, 'solo', 'month'), { body: { component: 'solo', interval: 'month' }, kept: false }, 'the same level the other way: asked as is, the server schedules it')
  assert.deepEqual(pay.payChangeAsk(offers, sub({ level_key: 'studio', interval: 'year' }), 'solo', 'month'), { body: { component: 'solo', interval: 'month' }, kept: false }, 'a move down is never turned into something else')
  assert.deepEqual(pay.payChangeAsk(offers, sub(), 'studio', 'year'), { body: { component: 'studio', interval: 'year' }, kept: false }, 'monthly to a higher level yearly: asked as is, charged now')
  assert.deepEqual(pay.payChangeAsk(offers, sub(), 'studio', 'month'), { body: { component: 'studio', interval: 'month' }, kept: false })
  // The question then says, in one line, that the billing stays yearly; never when the person picked yearly themselves.
  const up = previewed({ charge_now: '240.00', next_payment: { date: '2027-12-08T10:00:00.000Z', amount: '468.00' } }, { interval: 'year', price: '19.00' }, { interval: 'year', price: '39.00' })
  const q = pay.payChange(up, null, true)
  assert.deepEqual([q.rule, q.title, q.notes, q.main.id], ['charged_now', ['paAskLevel', { name: 'Pro' }], [['paKeptYear', {}]], 'apply'])
  assert.deepEqual(q.main.label, ['paPayLevel', { price: eur('240.00'), name: 'Pro' }], 'the amount is on the button before anything is charged')
  assert.deepEqual(q.rows[1].value, ['paEveryYear', { price: eur('468.00') }])
  assert.deepEqual(pay.payChange(up, null, false).notes, [])
})

test('a move down, or yearly to monthly, waits for the end of the period paid: when, and nothing charged; keeping is the red button', () => {
  const at = '2027-01-08T10:00:00.000Z'
  const down = pay.payChange(previewed({ rule: 'at_period_end', charge_now: '0.00', effective_at: at }, { component: 'studio', name: 'Pro', price: '49.00' }, { component: 'solo', name: 'Plus', price: '24.00' }), null)
  assert.deepEqual(down.rows[0], { id: 'from', name: ['paRowFrom', { date: { d: at } }], value: ['paEachMonthPrice', { price: eur('24.00') }] })
  assert.deepEqual(down.notes, [['paLaterLevel', { name: 'Pro', date: { d: at } }]])
  assert.deepEqual([down.main.id, down.other, down.minor], ['keep', { id: 'apply', label: ['paDoLater', { date: { d: at } }] }, false])
  const monthly = pay.payChange(previewed({ rule: 'at_period_end', charge_now: '0.00', effective_at: at }, { interval: 'year' }, { component: 'solo', name: 'Plus', price: '24.00' }), null)
  assert.deepEqual([monthly.title, monthly.notes, monthly.main.label], [['paAskMonth', { name: 'Plus' }], [['paLaterMonthly', { date: { d: at } }]], ['paKeepYear', {}]])
  // A plan that stops: what comes after is chosen once it is resumed; the way there is offered, never « stop ».
  const stopping = pay.payChange(previewed({ rule: 'at_period_end', charge_now: '0.00', effective_at: at, ends_at: at, next_payment: null }, { component: 'studio', name: 'Pro' }, { component: 'solo', name: 'Plus' }), null)
  assert.deepEqual([stopping.notes[0][0], stopping.main.id, stopping.other.id], ['paLaterStopping', 'keep', 'look'])
  assert.equal(previewed({ rule: 'at_period_end', effective_at: at }).effective_at, at)
  assert.equal(previewed({ rule: 'charged_now', effective_at: at }).effective_at, null, 'a date only where the change waits for it')
})

test('yearly to monthly on a server that cannot schedule it: said plainly, only « keep », never « stop » as the way out', () => {
  const asked = { rule: 'at_renewal', can_apply: false, charge_now: '0.00', next_payment: { date: '2027-03-02T10:00:00.000Z', amount: '24.00' } }
  const on = pay.payChange(previewed(asked, { interval: 'year' }, { component: 'solo', name: 'Plus' }), null)
  assert.deepEqual(on.notes, [['paRenewalOn', { date: { d: '2027-03-02T10:00:00.000Z' } }]])
  assert.deepEqual([on.main.id, on.other, on.rows.length], ['keep', null, 0])
  const stopping = pay.payChange(previewed({ ...asked, ends_at: '2027-03-02T10:00:00.000Z' }, { interval: 'year' }, { component: 'solo', name: 'Plus' }), null)
  assert.deepEqual([stopping.notes[0][0], stopping.other], ['paRenewalStopping', null])
  assert.ok(!/paRenewalStop'|onStop/.test(source), 'nothing in the pay screen sends the person to stop their plan')
})

test('a change the server will not make offers no button to make it', () => {
  const q = pay.payChange(previewed({ can_apply: false }), null)
  assert.deepEqual([q.main.id, q.other, q.notes], ['keep', null, [['paChangeNotNow', {}]]])
  assert.equal(previewed({ proration_date: undefined }).can_apply, false, 'with no moment of calculation there is nothing to apply')
  assert.equal(previewed({ rule: 'other' }), null)
})

test('a refused change says what happened and offers one thing; after the button, no answer is not « nothing happened »', () => {
  const say = (error, applying) => { const r = pay.payChangeError({ error }, applying); return [r.text[0], r.act] }
  assert.deepEqual(say('payment_declined', true), ['paChDeclined', 'card'])
  assert.deepEqual(say('payment_authentication_required', true), ['paChBank', 'card'])
  assert.deepEqual(say('payment_past_due', false), ['paChPastDue', 'card'])
  assert.deepEqual(say('interval_change_at_renewal', true), ['paRenewal', 'look'])
  assert.deepEqual(say('subscription_stopping', true), ['paChStopping', 'look'])
  assert.deepEqual(say('managed_on_web', false), ['paErrTeam', 'web'])
  for (const error of ['network', 'provider', 'failed', 'toString']) assert.deepEqual(say(error, true), ['paChUnknown', 'look'], error)
  assert.deepEqual(say('network', false), ['paChPreviewFailed', 'retry'], 'a preview changes nothing')
  assert.equal(pay.payChangeError(null, true).act, 'look')
  const host = readFileSync(join(here, 'pay.mjs'), 'utf8')
  for (const w of host.match(/const CHANGE_CONFLICTS = \[([^\]]*)\]/)[1].match(/[a-z_]+/g)) assert.ok(Object.hasOwn(pay.PAY_CHANGE_ERRORS, w), 'no sentence for ' + w)
})

test('done after a change: the new level, its budgets and the next payment', () => {
  const words = pay.payDone({ kind: 'change', name: 'Pro', budgets: { models: '28.00', cloud: '6.00', connectors: '5.00' } }, { kind: 'change' }, sub({ next_payment: { date: '2026-12-30T10:00:00.000Z', amount: '49.00', currency: 'EUR' } }))
  assert.deepEqual(words.title, ['paDoneChange', { name: 'Pro' }])
  assert.deepEqual(words.rows.map((r) => r.id), ['budget', 'models', 'cloud', 'apps', 'next'])
  assert.deepEqual(pay.payDone({ kind: 'change', name: 'Plus', budgets: null }, { kind: 'change' }, null).rows, [])
  const later = pay.payDone({ kind: 'change', name: 'Plus', budgets: { models: '13.00', cloud: '3.00', connectors: '3.00' }, effective_at: '2027-01-08T10:00:00.000Z' }, { kind: 'change' }, sub())
  assert.deepEqual([later.title, later.rows], [['paDoneLater', { name: 'Plus', date: { d: '2027-01-08T10:00:00.000Z' } }], []], 'a change for later is not « you are on »')
})

test('every word the host can answer has a sentence, a word of the language is not one', () => {
  const host = readFileSync(join(here, 'pay.mjs'), 'utf8')
  const said = new Set([...host.matchAll(/no\('([a-z_]+)'\)/g)].map((m) => m[1]))
  const plain = ['failed', 'bad_link', 'bad_request'] // nothing more useful to say than « it did not work »
  for (const w of [...said, 'not_connected', 'no_personal_space', 'subscription_exists', 'currency_locked', 'topup_not_usable', 'managed_on_web']) {
    if (plain.includes(w) || w === 'already_paid') continue
    assert.notEqual(pay.payErrorKey({ error: w }), 'paErrFailed', w)
  }
  assert.equal(pay.payErrorKey({ error: 'toString' }), 'paErrFailed')
  assert.equal(pay.payErrorKey(null), 'paErrNetwork')
})

// The two dictionaries, as written: { key: sentence }. Several keys may share a line.
const dictionary = (from, to) => {
  const out = {}
  for (const m of between(from, to).matchAll(/(?:^ {8}|, )(pa[A-Z][A-Za-z0-9_]*): '((?:\\.|[^'\\])*)'/gm)) out[m[1]] = m[2]
  return out
}
const component = between('const PayPage = (props) => {', 'const SubscriptionPage = (props) => {')

test('French and English have every sentence the page can say, with the same blanks, and no credits', () => {
  const fr = dictionary('      fr: {', '      en: {')
  const en = dictionary('      en: {', '\n      },')
  const keys = Object.keys(en)
  assert.ok(keys.length > 100, 'the page has its sentences: ' + keys.length)
  assert.deepEqual(Object.keys(fr), keys, 'same keys, same order')
  const blanks = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join()
  for (const k of keys) assert.equal(blanks(fr[k]), blanks(en[k]), 'blanks of ' + k)
  const said = new Set(((words + changeWords + between('// <budget-words>', '// </budget-words>') + component).match(/'pa[A-Z][A-Za-z0-9]*'/g) || []).map((x) => x.slice(1, -1)))
  for (const k of said) assert.ok(en[k] !== undefined, 'said but not written: ' + k)
  for (const k of keys) assert.ok(said.has(k), 'written but never said: ' + k)
  for (const k of keys) assert.equal(/cr[ée]dit/i.test(fr[k] + en[k]), false, k)
  for (const k of keys) assert.equal(/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(fr[k]), false, 'the screens say « tu »: ' + k)
})

test('no price and no budget is written in the page: they all come from the server', () => {
  assert.equal(/'\d+(\.\d+)? ?[€$]|[€$] ?\d/.test(words + changeWords + component), false)
})

test('the page asks the host only; it waits while seen, closes the payment page to cancel, and keeps no address', () => {
  for (const call of ["callLocal('/offers', 'GET')", "callLocal('/subscription', 'GET')", "callLocal('/billing/checkout', 'POST', Object.assign({ open: true }, made.body))",
    "callLocal('/billing/checkout/status?session=' + encodeURIComponent(order.session_id), 'GET')", "'/billing/checkout/reopen'", "callLocal('/billing/checkout/cancel', 'POST', { session_id: order.session_id })"]) {
    assert.ok(component.includes(call), call)
  }
  assert.ok(component.includes('const order = Object.assign({ session_id: r.session_id, expires_at: r.expires_at, at: Date.now() }, made.order)'), 'what is kept: the order, never the address')
  assert.ok(component.includes("document.visibilityState !== 'hidden'") && component.includes('payAsksUntil(pending)'), 'it asks by itself only while seen, and not for ever')
  assert.ok(component.includes("if (r.error === 'already_paid') { checkRef.current(order, true); return }"), 'a payment made meanwhile is not called cancelled')
  assert.equal(/\.token\b|Authorization|sessionStorage/.test(component), false)
})

test('the page previews first, applies with the previewed moment and amount, and asks again when either is out of date', () => {
  assert.ok(component.includes("callLocal('/billing/change/preview', 'POST', body)"))
  assert.ok(component.includes('Object.assign({}, asking.body, { proration_date: seen.proration_date, max_charge: seen.charge_now, confirm: true })'))
  assert.equal(component.split("callLocal('/billing/change', 'POST'").length - 1, 1, 'one place charges the card')
  assert.ok(component.includes("if (r.error === 'preview_expired' || r.error === 'price_changed') { preview(asking.body, asking.title, true, asking.kept); return }"))
  assert.ok(component.includes('const asked = payChangeAsk(offers, sub, card.id, model.interval)'), 'a card asks what payChangeAsk says, never the tab alone')
  assert.ok(component.includes('if (question !== null && question.applying) return'), 'the question stays while the card is being charged')
  assert.ok(component.includes("c.id === 'keep'))"), 'the focus goes to keeping')
})

test('a refusal « managed on the website » says it is a team’s and opens the website, whatever was asked', () => {
  assert.equal(pay.payErrorKey({ error: 'managed_on_web' }), 'paErrTeam')
  assert.ok(component.includes("const sentToWeb = (r) => { if (r.error !== 'managed_on_web') return false; if (signedIn) props.onWeb(); return true }"))
  assert.ok(component.includes("const refusal = (r) => ({ key: payErrorKey(r), bad: true, action: sentToWeb(r) ? 'web' : null })"))
  // The payment itself, a call about the open payment page, cancelling it, the card page, the preview and the change.
  assert.ok(component.includes("sentToWeb(r) || r.error === 'unsupported'"), 'the payment')
  assert.equal(component.split('if (!lost(r)) setNote(refusal(r))').length - 1, 2, 'the open payment page, and cancelling it')
  assert.ok(component.includes('if (r.ok !== true) { setNote(refusal(r)); return }'), 'the card page')
  assert.ok(component.includes('if (r.ok !== true) sentToWeb(r)'), 'the preview')
  assert.match(component, /sentToWeb\(r\)\s+setQuestion\(Object\.assign\(\{\}, asking, \{ applying: false, error: payChangeError\(r, true\) \}\)\)/, 'the change')
})

test('the page is drawn on <body>, never in the phone app, and a team is sent to the website', () => {
  assert.ok(component.includes("return onBody(h('div', { className: 'kbpay'") && component.includes("'data-kb': 'upgrade-dialog'"))
  assert.ok(/payScreen !== null && inPhoneApp !== true\s*\? h\(PayPage/.test(source))
  assert.ok(/const openOffers = \(screen, preset\) => \{[^{}]*if \(inPhoneApp === true\) \{[^}]*\}[\s\S]{0,600}setFlash\(t\('myaPlanWeb'\)\); return\s*\}[\s\S]{0,200}openAccountPage\('plan', entry\.id\)/.test(source))
})

console.log('\nkybernos-cloud offers and payment page — ' + passed + ' checks OK')
