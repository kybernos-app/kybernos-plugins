// Spending helper tests (fleet-spending.mjs) against a fake server.   node packages/kybernos-cloud/test-fleet-spending.mjs
import assert from 'node:assert/strict'
import { createFleetSpending, SPENDING_ERRORS } from './fleet-spending.mjs'

const WS = '11111111-1111-4111-8111-111111111111'
const OTHER_WS = '22222222-2222-4222-8222-222222222222'
const USER = '33333333-3333-4333-8333-333333333333'
const OTHER = '44444444-4444-4444-8444-444444444444'
const ID = '55555555-5555-4555-8555-555555555555'
const OTHER_ID = '66666666-6666-4666-8666-666666666666'
const BASE = 'https://fixture.test'
const KEY = 'fixture-token'
const known = new Set(SPENDING_ERRORS)

const usageOf = (over = {}) => ({
  cloud: { budget_usd: '50.00', used_usd: '12.34', left_usd: '37.66', topup_usd: '5.00', extra_left_usd: '2.50' },
  period_start: '2026-12-01T00:00:00.000Z', period_end: '2027-01-01T00:00:00.000Z',
  run_hours_used: 12.5, run_hours_included: 100, always_on_used: 1, always_on_included: 2,
  computers_used: 2, computers_included: 5, runs_used: 14, runs_included: 500,
  by_computer: [
    { id: ID, name: 'Home', mode: 'sleep', run_seconds: 45000, runs: 14, model_nano: '25000000000', cloud_nano: '5000000000' },
    { id: OTHER_ID, name: 'Work', mode: 'always', run_seconds: 0, runs: 0, model_nano: '0', cloud_nano: '0' },
  ],
  ...over,
})
const planOf = (over = {}) => ({
  source: 'subscription', status: 'active', plan: { key: 'team-pro', name: 'Team Pro', kind: 'team', version: 2 },
  level: 'Pro', seats: 3, interval: 'month', members: 2, pending_invitations: 1, currency: 'EUR', member_limit: 3,
  access_tier: 2, features: ['computers', 'teams'], display: { usage_multiple: 2.5, label: 'x2.5' },
  allowances: [{ kind: 'member', window_seconds: 2592000, limit_usd: '10.00', limit_credits: 1000 }],
  budgets: { models: '10.00', cloud: '2.00' },
  budget_list: [{ key: 'models', name: 'AI', meters: ['models'], usd: '10.00' }, { key: 'cloud', name: 'Cloud', meters: ['cloud'], usd: '2.00' }],
  extra: { cap_usd: '5.00', used_usd: '1.00', left_usd: '4.00', source: 'member', used_by_pot: { models: '1.00' } },
  payment_blocked: false, current_period_end: '2027-01-15T00:00:00.000Z', cancel_at_period_end: false,
  checkout_available: true, topup_usable: true, credit_balance_usd: '12.00', credit_balance_credits: 1200, credit_next_expiry: null,
  secret: 'PLAN_SECRET', payment_method: { brand: 'visa', last4: '4242' }, invoices: [{ amount: '49.00' }],
  ...over,
})
const budgetsOf = (over = {}) => ({
  billed: true,
  by_type: [
    { type: 'computer', meter: 'cloud', uses: 2, spent_usd: '3.50', from_added_usd: '0.50', used_percent: 35, rate: null },
    { type: 'text', meter: 'models', uses: 100, spent_usd: '2.00', from_added_usd: '0.00', used_percent: 20, rate: { usd: '0.02', unit: 'action' } },
  ],
  pots: {
    models: { state: 'ok', returns_at: null, topup_helps: false, month: { limit_usd: '10.00', spent_usd: '2.00', remaining_usd: '8.00', used_percent: 20 }, windows: [{ window_seconds: 18000, limit_usd: '1.00', spent_usd: '0.10', remaining_usd: '0.90', used_percent: 10, returns_at: null }] },
    cloud: { state: 'ok', returns_at: null, topup_helps: false, month: { limit_usd: '2.00', spent_usd: '3.50', remaining_usd: '0.00', used_percent: 100 }, windows: [] },
  },
  budgets: [{ key: 'models', name: 'AI', meters: ['models'], state: 'ok', returns_at: null, topup_helps: false, month: { limit_usd: '10.00', spent_usd: '2.00', remaining_usd: '8.00', used_percent: 20 }, windows: [] }],
  added_budget: { remaining_usd: '5.00', next_expiry: null },
  welcome: { granted_usd: '2.00', remaining_usd: '1.00', expires_at: '2027-01-01T00:00:00.000Z' },
  welcome_offered: true, trials_full: false, trial: { state: 'available', days: 14, ends_at: null },
  secret: 'BUDGET_SECRET', ...over,
})
const computerOf = (over = {}) => ({
  id: ID, workspace_id: WS, owner_user_id: USER, name: 'Home', kind: 'cloud', mode: 'sleep', state: 'running',
  state_since: '2026-12-29T00:00:00.000Z', desired: 'running', shape: '1x2g', disk_gb: 10, region: 'cdg',
  budget_nano: '25000000000', secret: 'COMPUTER_SECRET', token: 'COMPUTER_TOKEN', hook_secret: 'whsec_secret', ...over,
})

function makeFake(opts = {}) {
  const fake = {
    now: 1_000_000, changed: 0, calls: [], writes: [],
    usage: usageOf(opts.usage), plan: planOf(opts.plan), budgets: budgetsOf(opts.budgets), computer: computerOf(opts.computer),
    status: { usage: 200, plan: 200, budgets: 200, detail: 200, patch: 200 },
    readBody: {}, writeBody: null, onRead: null, onWrite: null,
  }
  fake.state = { token: opts.token ?? KEY, user: { id: opts.account ?? USER }, workspaces: [{ id: WS, role: opts.role ?? 'owner' }], active_workspace_id: opts.space ?? WS }
  fake.base = opts.base ?? BASE
  fake.spending = createFleetSpending({
    readState: () => fake.state,
    isConnected: s => s !== null && typeof s === 'object' && typeof s.token === 'string' && s.token !== '',
    activeSpace: s => s.active_workspace_id,
    server: () => fake.base,
    clock: () => fake.now,
    changed: () => { fake.changed += 1 },
    apiCall: async (path, options = {}) => {
      fake.calls.push({ method: options.method, path, body: options.body, token: options.token, base: options.base, timeoutMs: options.timeoutMs })
      // Hard guard: only the documented read routes and the single PATCH budget route may ever be called.
      const ws = fake.state.active_workspace_id
      const root = '/v1/workspaces/' + ws
      const route = options.method === 'GET'
        ? (path === root + '/computers/usage' ? 'usage' : path === root + '/plan' ? 'plan' : path === root + '/billing/budgets' ? 'budgets'
          : path === root + '/computers/' + ID || path === root + '/computers/' + OTHER_ID ? 'detail' : null)
        : options.method === 'PATCH' && path === root + '/computers/' + ID ? 'patch' : null
      assert.notEqual(route, null, 'unexpected route ' + options.method + ' ' + path)
      if (route === 'patch') {
        assert.deepEqual(Object.keys(options.body), ['budget_nano'], 'only budget_nano is ever patched')
        assert.equal(options.timeoutMs, 25000)
      } else assert.equal(options.timeoutMs, 8000)
      if (options.token !== fake.state.token || options.base !== fake.base) return { status: 401, body: { error: 'unauthorized' } }
      if (route === 'patch') {
        fake.writes.push({ path, body: options.body, token: options.token, base: options.base })
        if (fake.onWrite) return fake.onWrite(fake, options)
        if (fake.status.patch !== 200) return { status: fake.status.patch, body: fake.writeBody ?? { error: 'raw_words' } }
        fake.computer.budget_nano = options.body.budget_nano
        return { status: 200, body: { computer: fake.computer } }
      }
      const body = route === 'usage' ? fake.usage : route === 'plan' ? fake.plan : route === 'budgets' ? fake.budgets : { computer: fake.computer }
      if (fake.onRead) { const out = fake.onRead(route, fake); if (out !== undefined) return out }
      if (route === 'detail' && path.endsWith(OTHER_ID)) return { status: 404, body: { error: 'not_found' } }
      if (fake.readBody[route] !== undefined) return { status: 200, body: fake.readBody[route] }
      if (fake.status[route] !== 200) return { status: fake.status[route], body: fake.writeBody ?? { error: 'raw_words' } }
      return { status: 200, body }
    },
  })
  return fake
}

const ok = (res, label = '') => assert.equal(res.ok, true, `${label}: ${JSON.stringify(res)}`)
const err = (res, code, label = '') => {
  assert.equal(res.ok, false, `${label}: expected error, got ${JSON.stringify(res)}`)
  assert.equal(res.error, code, label)
  assert.ok(known.has(res.error), `${label}: error outside allowlist`)
}
const allCallsGet = f => assert.equal(f.calls.every(c => c.method === 'GET'), true)

// 1. get(): exact closed fields, money strings preserved, no payment/invoice/secret leak.
{
  const f = makeFake()
  const res = await f.spending.get()
  ok(res)
  assert.deepEqual(f.calls.map(c => [c.method, c.path]), [
    ['GET', `/v1/workspaces/${WS}/computers/usage`],
    ['GET', `/v1/workspaces/${WS}/plan`],
    ['GET', `/v1/workspaces/${WS}/billing/budgets`],
  ])
  allCallsGet(f)
  assert.equal(f.calls.every(c => c.token === KEY && c.base === BASE && c.timeoutMs === 8000), true)
  assert.deepEqual(res.usage, usageOf())
  assert.equal(res.usage.by_computer[0].model_nano, '25000000000')
  assert.equal(res.usage.by_computer[0].cloud_nano, '5000000000')
  assert.equal(res.usage.cloud.budget_usd, '50.00')
  assert.equal(res.plan.source, 'subscription')
  assert.equal(res.plan.status, 'active')
  assert.deepEqual(res.plan.plan, { key: 'team-pro', name: 'Team Pro', kind: 'team', version: 2 })
  assert.equal(res.plan.credit_balance_usd, '12.00')
  assert.equal(res.plan.credit_balance_credits, 1200)
  assert.deepEqual(res.plan.budgets, { models: '10.00', cloud: '2.00' })
  assert.equal(res.plan.budget_list[0].usd, '10.00')
  assert.equal(res.plan.extra.cap_usd, '5.00')
  assert.equal(res.plan.allowances[0].limit_usd, '10.00')
  assert.equal(res.budgets.billed, true)
  assert.equal(res.budgets.by_type[0].spent_usd, '3.50')
  assert.equal(res.budgets.pots.cloud.state, 'ok')
  assert.equal(res.budgets.pots.cloud.month.limit_usd, '2.00')
  assert.equal(res.budgets.pots.models.windows[0].window_seconds, 18000)
  assert.equal(res.budgets.budgets[0].key, 'models')
  assert.equal(res.budgets.added_budget.remaining_usd, '5.00')
  assert.equal(res.budgets.welcome.remaining_usd, '1.00')
  assert.equal(res.budgets.trial.state, 'available')
  const text = JSON.stringify(res)
  for (const secret of ['PLAN_SECRET', 'BUDGET_SECRET', 'COMPUTER_SECRET', 'COMPUTER_TOKEN', 'whsec_secret', 'payment_method', 'invoices', '4242', '49.00', KEY, WS, BASE, 'workspace_id', 'owner_user_id']) {
    assert.equal(text.includes(secret), false, secret)
  }
  assert.equal('computer' in res, false)
  assert.equal(typeof res.usage.cloud.used_usd, 'string')
}

// 2. get(id): adds only the detail read; exposes budget_nano exactly; invalid/unknown ids and read failures.
{
  const f = makeFake()
  const res = await f.spending.get(ID)
  ok(res)
  assert.deepEqual(f.calls.map(c => c.path), [
    `/v1/workspaces/${WS}/computers/usage`, `/v1/workspaces/${WS}/plan`, `/v1/workspaces/${WS}/billing/budgets`, `/v1/workspaces/${WS}/computers/${ID}`,
  ])
  assert.deepEqual(res.computer, { id: ID, name: 'Home', mode: 'sleep', state: 'running', desired: 'running', budget_nano: '25000000000' })
  assert.equal(JSON.stringify(res).includes('owner_user_id'), false)
  assert.equal(JSON.stringify(res).includes('COMPUTER_SECRET'), false)
  err(await f.spending.get('bad'), 'invalid_request')
  assert.equal(f.calls.length, 4)
  const no = makeFake()
  err(await no.spending.get(OTHER_ID), 'not_found')
  assert.equal(no.calls.length, 4)

  const disconnected = makeFake()
  disconnected.state.token = ''
  err(await disconnected.spending.get(), 'not_connected')
  assert.equal(disconnected.calls.length, 0)
  const badSpace = makeFake()
  badSpace.state.active_workspace_id = 'bad'
  err(await badSpace.spending.get(), 'forbidden')
  assert.equal(badSpace.calls.length, 0)

  for (const [route, status, code] of [['usage', 500, 'unavailable'], ['plan', 403, 'forbidden'], ['budgets', 404, 'not_found'], ['detail', 429, 'rate_limited'], ['usage', 401, 'not_connected']]) {
    const x = makeFake()
    x.status[route] = status
    err(await x.spending.get(ID), code, `${route} ${status}`)
  }
  for (const [route, body, label] of [
    ['usage', {}, 'usage empty'], ['usage', usageOf({ cloud: { budget_usd: '50.00' } }), 'usage cloud malformed'],
    ['usage', usageOf({ by_computer: [{ id: ID, name: 'Home', mode: 'sleep', run_seconds: 1, runs: 0, model_nano: '-1', cloud_nano: '0' }] }), 'negative nano'],
    ['plan', {}, 'plan empty'], ['plan', planOf({ credit_balance_usd: '12.00 EUR' }), 'plan bad usd omitted?'],
    ['budgets', {}, 'budgets no billed'], ['budgets', budgetsOf({ pots: { cloud: { state: 'weird' } } }), 'bad pot'],
    ['budgets', budgetsOf({ welcome: { granted_usd: '1.00' } }), 'bad welcome'],
    ['budgets', budgetsOf({ added_budget: { remaining_usd: 'x', next_expiry: null } }), 'bad added'],
    ['detail', { computer: computerOf({ id: OTHER_ID }) }, 'wrong detail id'],
  ]) {
    const x = makeFake()
    x.readBody[route] = body
    if (route === 'plan' && label === 'plan bad usd omitted?') {
      const p = await x.spending.get()
      ok(p, label)
      assert.equal(p.plan.credit_balance_usd, undefined, 'invalid usd field is not relayed')
    } else {
      err(await x.spending.get(ID), 'unavailable', label)
    }
  }
  // A state change while the reads run makes the result stale.
  const s = makeFake()
  s.onRead = route => { if (route === 'plan') s.state.token = 'other-token' }
  err(await s.spending.get(), 'stale')
}

// 3. set validation: strict body, explicit budget_nano in 1..18 digits or null, boolean confirm.
{
  const f = makeFake()
  const cases = [
    [null, 'invalid_request'], [[], 'invalid_request'], [{}, 'invalid_request'], [{ id: 'bad', budget_nano: null }, 'invalid_request'],
    [{ id: ID }, 'invalid_request'], [{ id: ID, budget_nano: '0' }, 'invalid_budget'], [{ id: ID, budget_nano: '-1' }, 'invalid_budget'],
    [{ id: ID, budget_nano: '1.5' }, 'invalid_budget'], [{ id: ID, budget_nano: 'abc' }, 'invalid_budget'], [{ id: ID, budget_nano: 12 }, 'invalid_budget'],
    [{ id: ID, budget_nano: '1'.repeat(19) }, 'invalid_budget'], [{ id: ID, budget_nano: '100', budget_usd: '1.00' }, 'invalid_request'],
    [{ id: ID, budget_nano: '100', confirm: 'true' }, 'invalid_request'], [{ id: ID, budget_nano: '100', confirm: true }, 'stale'],
    [{ id: ID, budget_nano: '100', confirm: true, ticket: '' }, 'stale'], [{ id: ID, budget_nano: '100', extra: 1 }, 'invalid_request'],
  ]
  for (const [input, code] of cases) {
    const x = makeFake()
    err(await x.spending.set(input), code, JSON.stringify(input))
    assert.equal(x.calls.length, 0, 'static validation never calls the server')
  }
}

// 4. set preview then confirm: explicit before/after, one-use ticket, exact PATCH, changed callback once.
{
  const f = makeFake()
  const pv = await f.spending.set({ id: ID, budget_nano: '50000000000' })
  ok(pv)
  assert.equal(pv.kind, 'computer-budget')
  assert.equal(pv.id, ID)
  assert.equal(pv.name, 'Home')
  assert.deepEqual(pv.before, { budget_nano: '25000000000' })
  assert.deepEqual(pv.after, { budget_nano: '50000000000' })
  assert.deepEqual(pv.changes, { budget_nano: '50000000000' })
  assert.equal(pv.changed, true)
  assert.equal(pv.expiresIn, 60000)
  assert.equal(typeof pv.ticket, 'string')
  assert.equal(f.writes.length, 0)
  assert.deepEqual(f.calls.map(c => [c.method, c.path]), [['GET', `/v1/workspaces/${WS}/computers/${ID}`]])

  const done = await f.spending.set({ id: ID, budget_nano: '50000000000', confirm: true, ticket: pv.ticket })
  ok(done)
  assert.equal(done.accepted, true)
  assert.equal(done.changed, true)
  assert.deepEqual(done.computer, { id: ID, name: 'Home', mode: 'sleep', state: 'running', desired: 'running', budget_nano: '50000000000' })
  assert.equal(f.changed, 1)
  assert.equal(f.writes.length, 1)
  assert.deepEqual(f.writes[0], { path: `/v1/workspaces/${WS}/computers/${ID}`, body: { budget_nano: '50000000000' }, token: KEY, base: BASE })
  assert.equal(f.calls.at(-1).method, 'PATCH')
  assert.equal(JSON.stringify(done).includes('owner_user_id'), false)
  assert.equal(JSON.stringify(done).includes('COMPUTER_SECRET'), false)

  err(await f.spending.set({ id: ID, budget_nano: '50000000000', confirm: true, ticket: pv.ticket }), 'stale')
  assert.equal(f.writes.length, 1)
  assert.equal(f.changed, 1)

  // Clearing the budget uses null, and leading zeros are canonicalised before preview/PATCH.
  const clear = makeFake()
  const p2 = await clear.spending.set({ id: ID, budget_nano: null })
  ok(p2)
  assert.deepEqual(p2.before, { budget_nano: '25000000000' })
  assert.deepEqual(p2.after, { budget_nano: null })
  ok(await clear.spending.set({ id: ID, budget_nano: null, confirm: true, ticket: p2.ticket }))
  assert.deepEqual(clear.writes[0].body, { budget_nano: null })
  assert.equal(clear.computer.budget_nano, null)

  const zeros = makeFake()
  const p3 = await zeros.spending.set({ id: ID, budget_nano: '0005000000000' })
  ok(p3)
  assert.deepEqual(p3.after, { budget_nano: '5000000000' })
  ok(await zeros.spending.set({ id: ID, budget_nano: '0005000000000', confirm: true, ticket: p3.ticket }))
  assert.deepEqual(zeros.writes[0].body, { budget_nano: '5000000000' })
  assert.equal(zeros.changed, 1)
}

// 5. A same-value edit previews as changed:false and confirmation never writes.
{
  const f = makeFake()
  const pv = await f.spending.set({ id: ID, budget_nano: '25000000000' })
  ok(pv)
  assert.equal(pv.changed, false)
  assert.deepEqual(pv.before, pv.after)
  const done = await f.spending.set({ id: ID, budget_nano: '25000000000', confirm: true, ticket: pv.ticket })
  ok(done)
  assert.equal(done.accepted, true)
  assert.equal(done.changed, false)
  assert.equal(f.writes.length, 0)
  assert.equal(f.changed, 0)
  err(await f.spending.set({ id: ID, budget_nano: '25000000000', confirm: true, ticket: pv.ticket }), 'stale')
}

// 6. Permissions: owner/admin or the computer's owner; owner change rechecked; stale states.
{
  const denied = makeFake({ role: 'member', computer: computerOf({ owner_user_id: OTHER }) })
  err(await denied.spending.set({ id: ID, budget_nano: '100' }), 'forbidden')
  assert.equal(denied.writes.length, 0)
  assert.equal(denied.calls.length, 1)

  const own = makeFake({ role: 'member' })
  ok(await own.spending.set({ id: ID, budget_nano: '100' }))
  const admin = makeFake({ role: 'admin', computer: computerOf({ owner_user_id: OTHER }) })
  const ap = await admin.spending.set({ id: ID, budget_nano: '100' })
  ok(ap)
  ok(await admin.spending.set({ id: ID, budget_nano: '100', confirm: true, ticket: ap.ticket }))
  const owner = makeFake({ role: 'owner', computer: computerOf({ owner_user_id: OTHER }) })
  ok(await owner.spending.set({ id: ID, budget_nano: '100' }))

  const p = makeFake({ role: 'member' })
  const pv = await p.spending.set({ id: ID, budget_nano: '500' })
  ok(pv)
  p.computer.owner_user_id = OTHER
  err(await p.spending.set({ id: ID, budget_nano: '500', confirm: true, ticket: pv.ticket }), 'forbidden')
  assert.equal(p.writes.length, 0)

  const mutates = [
    ['token', f => { f.state.token = 'other-token' }],
    ['account', f => { f.state.user.id = OTHER }],
    ['workspace', f => { f.state.active_workspace_id = OTHER_WS }],
    ['base', f => { f.base = 'https://other.test' }],
    ['role', f => { f.state.workspaces[0].role = 'member' }],
    ['machine state', f => { f.computer.state = 'suspended' }],
    ['machine mode', f => { f.computer.mode = 'always' }],
    ['machine owner', f => { f.computer.owner_user_id = OTHER }],
    ['budget drift', f => { f.computer.budget_nano = '999' }],
    ['state_since', f => { f.computer.state_since = '2026-12-29T01:00:00.000Z' }],
    ['expired', f => { f.now += 60_001 }],
  ]
  for (const [label, mutate] of mutates) {
    const x = makeFake()
    const pv2 = await x.spending.set({ id: ID, budget_nano: '500' })
    ok(pv2, label)
    mutate(x)
    err(await x.spending.set({ id: ID, budget_nano: '500', confirm: true, ticket: pv2.ticket }), 'stale', label)
    assert.equal(x.writes.length, 0, label)
  }
  const del = makeFake({ computer: computerOf({ state: 'deleting', desired: 'deleted' }) })
  err(await del.spending.set({ id: ID, budget_nano: '100' }), 'computer_deleting')
  assert.equal(del.writes.length, 0)

  // Ticket is bound to target, id and operation.
  const bind = makeFake()
  const bp = await bind.spending.set({ id: ID, budget_nano: '500' })
  err(await bind.spending.set({ id: ID, budget_nano: '600', confirm: true, ticket: bp.ticket }), 'stale')
  err(await bind.spending.set({ id: OTHER_ID, budget_nano: '500', confirm: true, ticket: bp.ticket }), 'stale')
  assert.equal(bind.writes.length, 0)
  // A read-time state change is caught by the fresh recheck.
  const mid = makeFake()
  const mp = await mid.spending.set({ id: ID, budget_nano: '500' })
  mid.onRead = () => { mid.state.token = 'other-token' }
  err(await mid.spending.set({ id: ID, budget_nano: '500', confirm: true, ticket: mp.ticket }), 'stale')
  assert.equal(mid.writes.length, 0)
}

// 7. Repeated clicks: overlapping confirm gets busy; one write; replay is stale.
{
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = makeFake()
  const pv = await f.spending.set({ id: ID, budget_nano: '900' })
  ok(pv)
  f.onWrite = async (fake, options) => { await gate; fake.computer.budget_nano = options.body.budget_nano; return { status: 200, body: { computer: fake.computer } } }
  const first = f.spending.set({ id: ID, budget_nano: '900', confirm: true, ticket: pv.ticket })
  await new Promise(resolve => setImmediate(resolve))
  err(await f.spending.set({ id: ID, budget_nano: '900', confirm: true, ticket: pv.ticket }), 'busy')
  release()
  ok(await first)
  assert.equal(f.writes.length, 1)
  assert.equal(f.changed, 1)
  err(await f.spending.set({ id: ID, budget_nano: '900', confirm: true, ticket: pv.ticket }), 'stale')
  assert.equal(f.writes.length, 1)
}

// 8. Write refusals and unknown outcomes: allowlist only, never retried, never false success.
{
  const cases = [
    [{ status: 400, body: { error: 'invalid_budget' } }, 'invalid_budget'],
    [{ status: 400, body: { error: 'some raw words' } }, 'refused'],
    [{ status: 403, body: { error: 'raw' } }, 'forbidden'],
    [{ status: 404, body: { error: 'not_found' } }, 'not_found'],
    [{ status: 404, body: { error: 'raw' } }, 'forbidden'],
    [{ status: 429, body: {} }, 'rate_limited'],
    [{ status: 500, body: {} }, 'uncertain'],
    [{ status: 0, body: null }, 'uncertain'],
    [{ throw: true }, 'uncertain'],
    [{ status: 200, body: { computer: null } }, 'uncertain'],
    [{ status: 200, body: { computer: computerOf({ budget_nano: '123' }) } }, 'uncertain'],
  ]
  for (const [answer, code] of cases) {
    const f = makeFake()
    const pv = await f.spending.set({ id: ID, budget_nano: '900' })
    ok(pv)
    f.onWrite = async () => { if (answer.throw) throw new Error('socket reset'); return { status: answer.status, body: answer.body } }
    err(await f.spending.set({ id: ID, budget_nano: '900', confirm: true, ticket: pv.ticket }), code, JSON.stringify(answer))
    assert.equal(f.writes.length, 1)
    assert.equal(f.changed, 0)
    err(await f.spending.set({ id: ID, budget_nano: '900', confirm: true, ticket: pv.ticket }), 'stale')
    assert.equal(f.writes.length, 1)
  }
  const readFail = makeFake()
  readFail.status.detail = 500
  err(await readFail.spending.set({ id: ID, budget_nano: '900' }), 'unavailable')
  assert.equal(readFail.writes.length, 0)
}

console.log('fleet-spending: get usage/plan/budgets, per-computer budget preview/confirm, stale/permission/busy guards and error allowlist passed')
