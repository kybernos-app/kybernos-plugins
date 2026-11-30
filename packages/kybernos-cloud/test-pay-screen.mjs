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
import { offersView } from './pay.mjs'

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
const pay = new Function(words + '\nreturn { PAY_ERRORS, PAY_STORE, payErrorKey, payCurrency, payWho, payOffers, payTopup, payOrderFor, payOrderWords, payDone, payRead, payWrite, payAsksUntil }')()

const offers = offersView(offersDocument())
const sub = (more = {}) => ({ state: 'active', managed_by: 'web', name: 'Plus', plan_key: 'solo', level_key: 'solo', interval: 'month', currency: 'EUR', next_payment: null, actions: { change: true }, ...more })
const free = sub({ state: 'none', managed_by: null, name: null, plan_key: null, level_key: null, interval: null, currency: null, actions: {} })
const view = (signedIn, who, choice = {}, preferred = 'EUR') => pay.payOffers(offers, signedIn, who, { interval: 'month', currency: null, amount: null, ...choice }, 'fr', preferred)
const card = (v, id) => v.cards.find((c) => c.id === id)
const buttons = (v) => v.cards.map((c) => c.id + ':' + (c.button === null ? '-' : c.button.id + (c.button.disabled === true ? '(off)' : '') + '/' + c.button.tone))

test('on Free: the three cards, the month first, the first level in red, the smallest amount of budget', () => {
  const v = view(true, free)
  assert.equal(v.who, 'free')
  assert.equal(v.interval, 'month')
  assert.deepEqual(v.intervals, ['month', 'year'])
  assert.equal(v.saving, 20, 'a saving said once holds for every level')
  assert.deepEqual(buttons(v), ['free:current(off)/plain', 'solo:buy/main', 'studio:buy/line'])
  assert.deepEqual(card(v, 'solo').price, { m: '24.00', c: 'EUR' })
  assert.deepEqual(card(v, 'solo').features.map((f) => f.line[0]), ['paBudget', 'paComputer', 'paLimits'])
  assert.deepEqual(card(v, 'solo').features[0], { line: ['paBudget', { total: { m: '19.00', c: 'USD' } }], note: ['paSplit', { models: { m: '13.00', c: 'USD' }, cloud: { m: '3.00', c: 'USD' }, apps: { m: '3.00', c: 'USD' } }] })
  assert.deepEqual(card(v, 'studio').features.map((f) => f.line[0]), ['paBudget', 'paTimes', 'paAllOf'])
  assert.deepEqual(card(v, 'studio').features[1].line, ['paTimes', { times: { n: 2 } }])
  assert.deepEqual(card(v, 'free').features.map((f) => f.line[0]), ['paFreeKey', 'paFreeGift', 'paFreePhone'])
  assert.deepEqual(v.more.chips.map((c) => [c.n, c.on]), [[10, true], [25, false], [50, false]])
  assert.equal(v.notice, null)
  assert.equal(v.freeLine[0], 'paFreeNow')
  assert.deepEqual(v.tax, ['paTaxIn', {}])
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
  assert.deepEqual(buttons(v), ['free:start/plain', 'solo:buy/main', 'studio:buy/line'])
  assert.deepEqual([v.currency, v.other], ['EUR', 'USD'])
  assert.equal(view(false, null, { currency: 'USD' }).currency, 'USD')
})

test('with a subscription: it is marked, the other level changes it, and the account keeps its currency', () => {
  const v = view(true, sub({ currency: 'USD' }), { currency: 'EUR' })
  assert.deepEqual([v.currency, v.other], ['USD', null])
  assert.deepEqual(buttons(v), ['free:-', 'solo:current(off)/plain', 'studio:change/line'])
  assert.equal(v.freeLine, null)
  assert.deepEqual(buttons(view(true, sub({ actions: { change: false } }))).slice(2), ['studio:change(off)/line'])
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
  assert.deepEqual(level.order, { kind: 'subscription', name: 'Plus', currency: 'EUR', interval: 'year', charged: '228.00', budgets: { models: '13.00', cloud: '3.00', connectors: '3.00' } })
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
  assert.deepEqual(before.rows.map((r) => r.id), ['budget', 'models', 'cloud', 'apps'])
  const after = pay.payDone(order, { state: 'confirmed', kind: 'subscription' }, sub({ next_payment: { date: '2026-12-29T10:00:00.000Z', amount: '24.00', currency: 'EUR' } }))
  assert.deepEqual(after.rows[4], { id: 'next', name: ['paRowNext', {}], value: ['paOnDate', { price: { m: '24.00', c: 'EUR' }, date: { d: '2026-12-29T10:00:00.000Z' } }] })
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

test('every word the host can answer has a sentence, a word of the language is not one', () => {
  const host = readFileSync(join(here, 'pay.mjs'), 'utf8')
  const said = new Set([...host.matchAll(/no\('([a-z_]+)'\)/g)].map((m) => m[1]))
  const plain = ['failed', 'bad_link', 'bad_request'] // nothing more useful to say than « it did not work »
  for (const w of [...said, 'not_connected', 'no_personal_space', 'subscription_exists', 'currency_locked', 'topup_not_usable']) {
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
  const said = new Set(((words + component).match(/'pa[A-Z][A-Za-z0-9]*'/g) || []).map((x) => x.slice(1, -1)))
  for (const k of said) assert.ok(en[k] !== undefined, 'said but not written: ' + k)
  for (const k of keys) assert.ok(said.has(k), 'written but never said: ' + k)
  for (const k of keys) assert.equal(/cr[ée]dit/i.test(fr[k] + en[k]), false, k)
  for (const k of keys) assert.equal(/(?<![A-Za-zÀ-ÿ])(vous|votre|vos)(?![A-Za-zÀ-ÿ])/i.test(fr[k]), false, 'the screens say « tu »: ' + k)
})

test('no price and no budget is written in the page: they all come from the server', () => {
  assert.equal(/'\d+(\.\d+)? ?[€$]|[€$] ?\d/.test(words + component), false)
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

test('the page is drawn on <body>, never in the phone app, and a team is sent to the website', () => {
  assert.ok(component.includes("return onBody(h('div', { className: 'kbpay'") && component.includes("'data-kb': 'upgrade-dialog'"))
  assert.ok(/payScreen !== null && inPhoneApp !== true\s*\? h\(PayPage/.test(source))
  assert.ok(/const openOffers = \(screen\) => \{\s*if \(inPhoneApp === true\) return[\s\S]{0,200}openAccountPage\('plan', entry\.id\)/.test(source))
})

console.log('\nkybernos-cloud offers and payment page — ' + passed + ' checks OK')
