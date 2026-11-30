#!/usr/bin/env node
// The person's own subscription, host side (subscription.mjs): what leaves for the page, which server calls are made, and what each
// refusal becomes. A stand-in server only; the answers are the shapes of kybernos-server's `docs/contract/in-app-subscription.md`.
//
//   node packages/kybernos-cloud/test-subscription.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { budgetsView, cardAndInvoice, createSubscription, subscriptionView } from './subscription.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let passed = 0
const test = async (name, run) => { await run(); passed += 1; console.log('  ✓ ' + name) }

const WS = '11111111-1111-4111-8111-111111111111'
const TOKEN = 'kyd_' + 'a'.repeat(43)
const SUB = {
  state: 'active', managed_by: 'web', status: 'active', plan: { key: 'solo', name: 'Individual' }, level: { key: 'solo', name: 'Plus' }, interval: 'month', currency: 'EUR',
  price: { amount: '24.00', per: 'month' }, current_period_end: '2026-12-30T10:00:00.000Z', next_payment: { date: '2026-12-30T10:00:00.000Z', amount: '24.00', currency: 'EUR' },
  ends_at: null, payment_failed: null, actions: { stop: true, resume: false, change: true, manage_card: true },
}
const BUDGETS = {
  billed: true,
  pots: {
    connectors: { state: 'ok', returns_at: null, topup_helps: false, month: { limit_usd: '3.00', spent_usd: '0.30', remaining_usd: '2.70', used_percent: 10 }, windows: [] },
    models: { state: 'paused', returns_at: '2026-11-30T15:00:00.000Z', topup_helps: false, month: { limit_usd: '13.00', spent_usd: '4.20', remaining_usd: '8.80', used_percent: 32 }, windows: [{ window_seconds: 18000 }] },
    cloud: { state: 'someday', returns_at: 'soon', month: null },
  },
  added_budget: { remaining_usd: '10.00', next_expiry: '2027-11-29T00:00:00.000Z' },
  welcome: null,
}
const BILLING = {
  plan: { secret_field: 'x' }, payment_method: { brand: 'visa', last4: '4242', exp_month: 1, exp_year: 2030 },
  invoices: [
    { id: 'in_old', number: 'A-1', status: 'paid', currency: 'EUR', amount: '24.00', created: '2026-10-29T10:00:00.000Z', url: 'https://pay.example.test/old' },
    { id: 'in_new', number: 'A-2', status: 'paid', currency: 'EUR', amount: '24.00', created: '2026-11-29T10:00:00.000Z', url: 'https://pay.example.test/new' },
  ],
  provider_available: true, payment_details_visible: true,
}

/** A stand-in: `answers` maps « METHOD path-end » to a reply; every call is kept. */
const rig = (answers, own = { token: TOKEN, workspaceId: WS }, over = false, now = undefined) => {
  const calls = []
  const sub = createSubscription({
    call: async (path, options) => {
      const method = options.method || 'GET'
      calls.push({ method, path, token: options.token, body: options.body })
      const key = method + ' ' + path.slice(('/v1/workspaces/' + WS + '/').length)
      return answers[key] || { status: 404, body: { error: 'not_found' } }
    },
    ownSpace: () => (typeof own === 'function' ? own() : own),
    ended: async (res) => over === true && res.status === 401,
    ...(now === undefined ? {} : { now }),
  })
  return { sub, calls }
}
const ok = (body) => ({ status: 200, body })
const ALL = { 'GET billing/subscription': ok(SUB), 'GET billing/budgets': ok(BUDGETS), 'GET llm/billing': ok(BILLING) }

await test('the view is the subscription, the budgets, the card and the latest invoice, and nothing else', async () => {
  const { sub, calls } = rig(ALL)
  const view = await sub.view()
  assert.equal(view.ok, true)
  assert.equal(view.workspace_id, WS)
  assert.equal(view.subscription.name, 'Plus', 'the level\'s name before the plan\'s')
  assert.deepEqual([view.subscription.plan_key, view.subscription.level_key, view.subscription.interval], ['solo', 'solo', 'month'])
  assert.deepEqual(view.subscription.next_payment, { date: '2026-12-30T10:00:00.000Z', amount: '24.00', currency: 'EUR' })
  assert.deepEqual(view.card, { brand: 'visa', last4: '4242' })
  assert.deepEqual(view.invoice, { amount: '24.00', currency: 'EUR', created: '2026-11-29T10:00:00.000Z' })
  const flat = JSON.stringify(view)
  for (const secret of [TOKEN, 'secret_field', 'exp_year', 'in_new', 'https://pay.example.test']) assert.equal(flat.includes(secret), false, secret)
  assert.deepEqual(calls.map((c) => c.method + ' ' + c.path.split('/').slice(4).join('/')), ['GET billing/subscription', 'GET billing/budgets', 'GET llm/billing'])
  assert.ok(calls.every((c) => c.token === TOKEN && c.path.startsWith('/v1/workspaces/' + WS + '/')))
})

await test('the pots come in the page\'s order, an unknown state reads as ok, a bad date is left out', async () => {
  const b = budgetsView(BUDGETS)
  assert.deepEqual(b.pots.map((p) => p.key), ['models', 'cloud', 'connectors'])
  assert.deepEqual(b.pots[0], { key: 'models', state: 'paused', returns_at: '2026-11-30T15:00:00.000Z', topup_helps: false, month: { limit: '13.00', spent: '4.20' } })
  assert.deepEqual(b.pots[1], { key: 'cloud', state: 'ok', returns_at: null, topup_helps: false, month: null })
  assert.equal(budgetsView({ billed: true, pots: { models: { state: 'exhausted', topup_helps: true, month: null } } }).pots[0].topup_helps, true)
  assert.equal(budgetsView({ billed: true, pots: { models: { state: 'exhausted', topup_helps: 'yes' } } }).pots[0].topup_helps, false, 'only a plain yes offers the purchase')
  assert.deepEqual(b.added, { remaining: '10.00', next_expiry: '2027-11-29T00:00:00.000Z' })
  assert.equal(b.welcome, null)
  assert.deepEqual(budgetsView({ billed: false, pots: {}, added_budget: null, welcome: null }), { billed: false, pots: [], added: null, welcome: null })
  assert.equal(budgetsView({ pots: {} }), null)
  assert.deepEqual(budgetsView({ billed: true, welcome: { granted_usd: '0.50', remaining_usd: '0.00', expires_at: '2026-12-01T00:00:00.000Z' } }).welcome, { granted: '0.50', remaining: '0.00', expires_at: '2026-12-01T00:00:00.000Z' })
})

await test('only known words and decimal amounts pass', async () => {
  assert.equal(subscriptionView(null), null)
  assert.equal(subscriptionView({ state: 'gold' }), null)
  const free = subscriptionView({ state: 'none', managed_by: null, plan: null, level: null, price: null, next_payment: null, payment_failed: null, actions: {} })
  assert.deepEqual(free, { state: 'none', managed_by: null, name: null, plan_key: null, level_key: null, interval: null, currency: null, price: null, next_payment: null, period_end: null, ends_at: null, payment_failed: null, actions: { stop: false, resume: false, change: false, manage_card: false } })
  const odd = subscriptionView({ ...SUB, price: { amount: '<b>', per: 'month' }, managed_by: 'someone', currency: 'euros', actions: { stop: 'yes' } })
  assert.equal(odd.price, null)
  assert.equal(odd.managed_by, null)
  assert.equal(odd.currency, null)
  assert.equal(odd.actions.stop, false)
  assert.deepEqual(cardAndInvoice({ payment_method: { brand: 'visa', last4: '4242424242424242' }, invoices: [{ amount: '1', currency: 'EUR' }] }), { card: null, invoice: null })
  assert.deepEqual(cardAndInvoice(null), { card: null, invoice: null })
})

await test('budgets or card unreadable: the page says less, the view holds', async () => {
  const { sub } = rig({ 'GET billing/subscription': ok(SUB), 'GET billing/budgets': { status: 500, body: null } })
  const view = await sub.view()
  assert.equal(view.ok, true)
  assert.equal(view.budgets, null)
  assert.equal(view.card, null)
  assert.equal(view.invoice, null)
})

await test('a server without these routes is « unsupported », and nothing more is asked', async () => {
  const { sub, calls } = rig({})
  assert.deepEqual(await sub.view(), { ok: false, error: 'unsupported' })
  assert.equal(calls.length, 1)
})

await test('every refusal has its word', async () => {
  const cases = [
    [{ status: 0, body: null }, 'network'], [{ status: 501, body: { error: 'billing_disabled' } }, 'billing_disabled'], [{ status: 403, body: { error: 'forbidden' } }, 'forbidden'],
    [{ status: 429, body: {} }, 'rate_limited'], [{ status: 502, body: {} }, 'provider'], [{ status: 409, body: { error: 'payment_past_due' } }, 'payment_past_due'],
    [{ status: 409, body: { error: 'constructor' } }, 'failed'], [{ status: 500, body: { error: 'boom' } }, 'failed'], [{ status: 200, body: { state: 'gold' } }, 'failed'],
  ]
  for (const [reply, word] of cases) {
    const { sub } = rig({ 'GET billing/subscription': reply, 'POST billing/subscription/stop': reply, 'POST billing/subscription/resume': reply })
    assert.deepEqual(await sub.view(), { ok: false, error: word }, 'view ' + reply.status)
    assert.deepEqual(await sub.stop(), { ok: false, error: word }, 'stop ' + reply.status)
    assert.deepEqual(await sub.resume(), { ok: false, error: word }, 'resume ' + reply.status)
  }
  const gone = rig({ 'GET billing/subscription': { status: 401, body: {} } }, { token: TOKEN, workspaceId: WS }, true)
  assert.deepEqual(await gone.sub.view(), { ok: false, error: 'session_ended' })
})

await test('no connection or no space of one\'s own: the server is not called', async () => {
  for (const error of ['not_connected', 'no_personal_space']) {
    const { sub, calls } = rig(ALL, { error })
    assert.deepEqual(await sub.view(), { ok: false, error })
    assert.deepEqual(await sub.stop(), { ok: false, error })
    assert.equal(calls.length, 0)
  }
})

await test('stop and resume send no body and answer the subscription as it now is', async () => {
  const stopped = { ...SUB, state: 'stopping', ends_at: '2026-12-30T10:00:00.000Z', next_payment: null, actions: { stop: false, resume: true, change: true, manage_card: true }, changed: true, ended_now: false }
  const { sub, calls } = rig({ 'POST billing/subscription/stop': ok(stopped), 'POST billing/subscription/resume': ok({ ...SUB, changed: true, ended_now: false }) })
  const s = await sub.stop()
  assert.equal(s.ok, true)
  assert.equal(s.subscription.state, 'stopping')
  assert.equal(s.ended_now, false)
  assert.equal((await sub.resume()).subscription.state, 'active')
  assert.deepEqual(calls.map((c) => [c.method, c.path.split('/').slice(4).join('/'), c.body]), [['POST', 'billing/subscription/stop', undefined], ['POST', 'billing/subscription/resume', undefined]])
})

await test('the budgets are read once and kept a moment; « fresh » and another account ask again, a refusal is never kept', async () => {
  let at = 1000000
  let token = TOKEN
  const answers = { 'GET billing/budgets': { status: 502, body: {} } }
  const { sub, calls } = rig(answers, () => ({ token, workspaceId: WS }), false, () => at)
  assert.deepEqual(await sub.budgets(false), { ok: false, error: 'provider' })
  answers['GET billing/budgets'] = ok(BUDGETS)
  const first = await sub.budgets(false)
  assert.deepEqual([first.ok, first.budgets.billed, first.budgets.pots.length, calls.length], [true, true, 3, 2])
  at += 19000
  assert.deepEqual(await sub.budgets(false), first)
  assert.equal(calls.length, 2, 'kept')
  await sub.budgets(true)
  assert.equal(calls.length, 3, 'fresh')
  at += 21000
  await sub.budgets(false)
  assert.equal(calls.length, 4, 'too old')
  token = TOKEN + 'b'
  await sub.budgets(false)
  assert.equal(calls.length, 5, 'another account never reads what was kept')
  assert.deepEqual(await rig({ 'GET billing/budgets': ok({ nope: true }) }).sub.budgets(false), { ok: false, error: 'failed' })
  assert.deepEqual(await rig({}).sub.budgets(false), { ok: false, error: 'unsupported' })
  const none = rig(ALL, { error: 'not_connected' })
  assert.deepEqual(await none.sub.budgets(false), { ok: false, error: 'not_connected' })
  assert.equal(none.calls.length, 0)
})

await test('a team\'s money asked from the app is said to be managed on the website', async () => {
  const reply = { status: 403, body: { error: 'managed_on_web', url: 'https://example.test/account' } }
  const { sub } = rig({ 'POST billing/subscription/stop': reply, 'GET billing/subscription': reply })
  assert.deepEqual(await sub.stop(), { ok: false, error: 'managed_on_web' }, 'and the address it sent stays in the host')
  assert.deepEqual(await sub.view(), { ok: false, error: 'managed_on_web' })
})

await test('the routes are guarded like writes, stopping asks to be confirmed, and a team\'s DSH has none', async () => {
  const index = readFileSync(join(here, 'index.js'), 'utf8')
  for (const [path, method] of [['subscription', 'GET'], ['subscription/stop', 'POST'], ['subscription/resume', 'POST'], ['budgets', 'GET']]) {
    const line = index.split('\n').find((l) => l.includes("path: '/kybernos-cloud/" + path + "', method: '" + method + "'"))
    assert.ok(line !== undefined, path)
    for (const part of ['guarded: true', 'strict: true', 'session: true']) assert.ok(line.includes(part), path + ' ' + part)
    assert.equal(line.includes('confirm: true'), path === 'subscription/stop', path)
  }
  const { personalOnlyRoute } = await import('./team-instances.mjs')
  assert.equal(personalOnlyRoute('/kybernos-cloud/subscription/resume'), true)
  assert.equal(personalOnlyRoute('/kybernos-cloud/budgets'), true)
})

console.log('\nkybernos-cloud subscription — ' + passed + ' checks OK')
