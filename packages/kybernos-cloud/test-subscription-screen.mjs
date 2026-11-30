#!/usr/bin/env node
// The « My subscription » page (client.js): what it draws for each answer of the host, the words it says, and how it is wired. The page
// itself is seen on a sandbox; this runs without React.
//
//   node packages/kybernos-cloud/test-subscription-screen.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { budgetsView, subscriptionView } from './subscription.mjs'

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

const page = new Function(between('// <subscription-words>', '// </subscription-words>') + '\nreturn { SUB_ERRORS, SUB_POTS, subErrorKey, subUsage, subscriptionModel, subStopWords }')()

// The two dictionaries, as written: { key: sentence }. Several keys may share a line.
const dictionary = (from, to) => {
  const out = {}
  for (const m of between(from, to).matchAll(/(?:^ {8}|, )(su[A-Z][A-Za-z0-9_]*): '((?:\\.|[^'\\])*)'/gm)) out[m[1]] = m[2]
  return out
}
const fr = dictionary('      fr: {', '      en: {')
const en = dictionary('      en: {', '\n      },')

const NOW = Date.parse('2026-11-30T12:00:00.000Z')
const END = '2026-12-29T10:00:00.000Z'
const view = (sub = {}, budgets, more = {}) => ({
  subscription: subscriptionView({
    state: 'active', managed_by: 'web', level: { name: 'Plus' }, currency: 'EUR', price: { amount: '24.00', per: 'month' }, next_payment: { date: END, amount: '24.00', currency: 'EUR' },
    current_period_end: END, ends_at: null, payment_failed: null, actions: { stop: true, resume: false, change: true, manage_card: true }, ...sub,
  }),
  budgets: budgets === undefined ? null : budgets,
  card: { brand: 'visa', last4: '4242' },
  invoice: { amount: '24.00', currency: 'EUR', created: '2026-11-29T10:00:00.000Z' },
  ...more,
})
const ids = (list) => list.map((x) => x.id + (x.tone !== undefined ? ':' + x.tone : ''))
const pot = (state, spent = '4.20', limit = '13.00', returns = null) => ({ state, returns_at: returns, month: { limit_usd: limit, spent_usd: spent } })

test('a subscription in progress: price, next payment, change and budget, card, invoices, stop', () => {
  const m = page.subscriptionModel(view(), NOW)
  assert.deepEqual(m.title, ['suPerMonth', { name: 'Plus', price: { m: '24.00', c: 'EUR' } }])
  assert.deepEqual(m.line, ['suNextPayment', { amount: { m: '24.00', c: 'EUR' }, date: { d: END } }])
  assert.deepEqual(ids(m.buttons), ['change:main', 'budget:line'])
  assert.deepEqual(ids(m.rows), ['card', 'invoices', 'stop'])
  assert.deepEqual(m.rows[0].text, ['suCardNumber', { brand: 'Visa', last4: '4242' }])
  assert.equal(m.banner, null)
  assert.deepEqual(page.subscriptionModel(view({ price: { amount: '228.00', per: 'year' } }), NOW).title[0], 'suPerYear')
})

test('stopping: says until when, offers to resume, and no second stop', () => {
  const m = page.subscriptionModel(view({ state: 'stopping', ends_at: END, next_payment: null, actions: { stop: false, resume: true, change: true, manage_card: true } }), NOW)
  assert.equal(m.banner.kind, 'stopping')
  assert.deepEqual(m.banner.title, ['suStopsOn', { name: 'Plus', date: { d: END } }])
  assert.equal(m.banner.action.id, 'resume')
  assert.deepEqual(m.line, ['suActiveUntil', { date: { d: END } }])
  assert.deepEqual(ids(m.buttons), ['change:plain', 'budget:line'])
  assert.deepEqual(ids(m.rows), ['card', 'invoices'])
})

test('a refused payment: the card first, nothing that would be refused; afterwards, on Free', () => {
  const failed = { state: 'payment_failed', next_payment: null, actions: { stop: true, resume: false, change: false, manage_card: true }, payment_failed: { free_after: '2026-12-02T10:00:00.000Z', ai_paused: true, now_free: false } }
  const m = page.subscriptionModel(view(failed), NOW)
  assert.deepEqual(m.banner.title, ['suRefusedPaused', {}])
  assert.deepEqual(m.banner.text, ['suRefusedBefore', { date: { t: '2026-12-02T10:00:00.000Z' } }])
  assert.equal(m.banner.action.id, 'card')
  assert.deepEqual(m.buttons, [])
  assert.deepEqual(ids(m.rows), ['card', 'invoices', 'stop'])
  assert.equal(m.rows[2].text, null, 'no promise to keep the plan after a refused payment')
  const after = page.subscriptionModel(view({ ...failed, payment_failed: { free_after: '2026-11-29T10:00:00.000Z', ai_paused: false, now_free: true } }), NOW)
  assert.deepEqual(after.banner.title, ['suRefusedFree', {}])
})

test('bought in a store or given: no button of ours, no card, no stop', () => {
  for (const [who, key] of [['app_store', 'suBoughtApple'], ['google_play', 'suBoughtGoogle'], ['owner', 'suGranted']]) {
    const m = page.subscriptionModel(view({ managed_by: who, price: null }), NOW)
    assert.deepEqual(m.line, [key, {}], who)
    assert.deepEqual(m.buttons, [], who)
    assert.deepEqual(m.rows, [], who)
    assert.equal(m.store, who !== 'owner', who)
  }
})

test('the Free plan: see the plans, or add budget', () => {
  const m = page.subscriptionModel(view({ state: 'none', managed_by: null, level: null, price: null, next_payment: null, actions: {} }, null, { card: null, invoice: null }), NOW)
  assert.equal(m.free, true)
  assert.deepEqual(m.title, ['suFree', {}])
  assert.deepEqual(ids(m.buttons), ['plans:main', 'budget:line'])
  assert.deepEqual(m.rows, [])
})

test('usage: a bar per pot of the plan, what each state says, and the added budget', () => {
  const budgets = budgetsView({
    billed: true,
    pots: { models: pot('ok'), cloud: pot('exhausted', '3.00', '3.00', '2026-12-04T00:00:00.000Z'), connectors: pot('paused', '0.30', '3.00', '2026-11-30T15:00:00.000Z') },
    added_budget: { remaining_usd: '10.00', next_expiry: '2027-11-29T00:00:00.000Z' }, welcome: null,
  })
  const use = page.subUsage(budgets, NOW)
  assert.equal(use.monthly, true)
  assert.deepEqual(use.lines.map((l) => [l.id, l.percent, l.level, l.note && l.note[0]]), [
    ['models', 32, 'ok', null], ['cloud', 100, 'full', 'suPotOverBack'], ['connectors', 10, 'wait', 'suPotPausedUntil'], ['added', null, 'ok', 'suNextExpiry'],
  ])
  assert.deepEqual(use.lines[0].value, ['suUsedOf', { spent: { m: '4.20', c: 'USD' }, limit: { m: '13.00', c: 'USD' } }])
})

test('usage on Free: no bar of a budget of nothing, the welcome budget instead, spent or not', () => {
  const nothing = pot('added', '0.00', '0.00')
  const free = (added, remaining, expires = '2026-12-30T00:00:00.000Z') => page.subUsage(budgetsView({
    billed: true, pots: { models: nothing, cloud: nothing, connectors: nothing },
    added_budget: { remaining_usd: added, next_expiry: null }, welcome: { granted_usd: '0.50', remaining_usd: remaining, expires_at: expires },
  }), NOW)
  const fresh = free('0.32', '0.32')
  assert.equal(fresh.monthly, false)
  assert.deepEqual(fresh.lines.map((l) => [l.id, l.value[0], l.percent]), [['welcome', 'suGiftLeft', 36]])
  assert.deepEqual(free('0.00', '0.00').lines.map((l) => [l.id, l.value[0]]), [['welcome', 'suGiftOver']])
  assert.deepEqual(free('0.00', '0.20', '2026-11-01T00:00:00.000Z').lines.map((l) => l.value[0]), ['suGiftOver'], 'run out: what was left is not offered as usable')
  assert.deepEqual(free('5.32', '0.32').lines.map((l) => l.id), ['added'], 'more than the welcome budget: one line says all that is left')
})

test('usage that could not be read says so; an account with no budgets has no card', () => {
  assert.deepEqual(page.subUsage(null, NOW), { unread: true, monthly: false, lines: [] })
  assert.equal(page.subUsage({ billed: false, pots: [], added: null, welcome: null }, NOW), null)
})

test('stopping is said before it is done, differently after a refused payment', () => {
  const active = page.subStopWords(view().subscription)
  assert.deepEqual(active.points.map((p) => p[0]), ['suStopNoPay', 'suStopKeepUntil', 'suStopThenFree', 'suStopKeepBudget', 'suStopComputer'])
  const failed = page.subStopWords(view({ state: 'payment_failed' }).subscription)
  assert.deepEqual(failed.points.map((p) => p[0]), ['suStopNowEnds', 'suStopNowFree', 'suStopNowInvoice', 'suStopKeepBudget', 'suStopComputer'])
})

test('every refusal has a sentence, a word of the language is not a refusal', () => {
  assert.equal(page.subErrorKey({ error: 'unsupported' }), 'suUnsupported')
  assert.equal(page.subErrorKey({ error: 'managed_on_web' }), 'suErrTeam', 'a team’s subscription, not one bought elsewhere')
  assert.equal(page.subErrorKey({ error: 'not_billed_here' }), 'suErrElsewhere')
  assert.ok(source.includes("if (res !== null && res !== undefined && res.error === 'managed_on_web') toWeb()"), 'and the website opens')
  assert.equal(page.subErrorKey({ error: 'toString' }), 'suErrFailed')
  assert.equal(page.subErrorKey(null), 'suErrFailed')
})

test('French and English have every sentence the page can say, with the same blanks, and no credits', () => {
  const keys = Object.keys(en)
  assert.ok(keys.length > 80, 'the page has its sentences: ' + keys.length)
  assert.deepEqual(Object.keys(fr), keys, 'same keys, same order')
  const blanks = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join()
  for (const k of keys) assert.equal(blanks(fr[k]), blanks(en[k]), 'blanks of ' + k)
  const spoken = between('// <subscription-words>', '// </subscription-words>') + between('const SubscriptionPage = (props) => {', 'const UserMenu = (props) => {') + source.split('\n').find((l) => l.includes("entree('subscription'"))
  const said = new Set(spoken.match(/'su[A-Z][A-Za-z0-9]*'/g).map((x) => x.slice(1, -1)))
  for (const k of said) assert.ok(en[k] !== undefined, 'said but not written: ' + k)
  for (const k of keys) assert.ok(said.has(k), 'written but never said: ' + k)
  for (const k of keys) assert.equal(/cr[ée]dit/i.test(fr[k] + en[k]), false, k)
})

const component = between('const SubscriptionPage = (props) => {', 'const UserMenu = (props) => {')

test('the page asks the host only, confirms a stop, and starts on « keep »', () => {
  assert.ok(component.includes("useAccountRead('/subscription')"))
  assert.ok(component.includes("send('stop', '/subscription/stop', { confirm: true })"))
  assert.ok(component.includes("send('resume', '/subscription/resume', {})"))
  assert.equal((component.match(/'\/subscription\/stop'/g) || []).length, 1, 'one way to stop: the red button of the question')
  assert.ok(component.includes("'data-kb': 'sub-keep', autoFocus: true"))
  assert.ok(component.includes("send('portal', '/billing/portal', { open: true })"), 'the card and the invoices open the payment provider\'s page, from the host')
  assert.ok(component.includes("props.onPlans('offers')") && component.includes("props.onPlans('topup')"), 'offers and added budget are sold here')
  assert.equal(/localStorage|sessionStorage|\.token\b|Authorization/.test(component), false)
})

test('the menu offers it for a person\'s own space, never inside the phone app', () => {
  assert.ok(source.includes("typeof props.onSubscription === 'function' && card.team !== true ? entree('subscription'"))
  assert.ok(source.includes('onSubscription: inPhoneApp ? undefined :'))
  assert.ok(source.includes('[data-kb="menu-subscription"]),'), 'hidden in the phone app')
})

console.log('\nkybernos-cloud subscription page — ' + passed + ' checks OK')
