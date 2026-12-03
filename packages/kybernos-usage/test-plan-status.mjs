// The plan the usage chip and Settings > Usage show is read from the REAL answer of the host's status route (recette L2-36).
//
// The page read `status.space_plan`; the host (kybernos-cloud, `statusRoute`) answers `{ ok, connected, state: { …, space_plan } }`. The plan's name and the balance
// were therefore never found, « Credits left » was never drawn, and every earlier test passed a flat shape that does not exist. Here the answer is made by the host itself:
// a fake Kybernos API, a connected state file, the host's own profile read (`profileRefreshTick`, which writes the active space's plan into the state) and the host's own
// `/kybernos-cloud/status` and `/kybernos-cloud/quota` routes (the windows come from the fake server's budget). The page's `loadPlan` and `BalanceRow` are the shipped ones, from client.js.
//
//   node packages/kybernos-usage/test-plan-status.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const TOKEN = 'kys-' + 'u'.repeat(43)
const PERSONAL = '11111111-1111-4111-8111-111111111111'
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── The host and its fake server ────────────────────────────────────────────────────────────────────────────────────────────
const fake = { balance: 3680, usd: '10.00', welcome: null, blocked: false }
const json = (res, status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
const server = createServer((req, res) => {
  req.resume()
  req.on('end', () => {
    if (req.url === '/v1/workspaces') return json(res, 200, { workspaces: [{ id: PERSONAL, name: 'My workspace', personal: true, role: 'owner' }] })
    if (req.url === '/v1/me') return json(res, 200, { id: 'u-1', name: 'Ada', plan: 'solo' })
    if (/^\/v1\/workspaces\/[^/]+\/plan$/.test(req.url)) {
      const body = { source: 'subscription', status: 'active', plan: { key: 'solo', name: 'Solo', kind: 'individual' }, level: 'Studio', seats: 1 }
      if (fake.balance !== null) body.credit_balance_credits = fake.balance
      if (fake.usd !== null) body.credit_balance_usd = fake.usd
      if (fake.blocked) body.payment_blocked = true
      return json(res, 200, body)
    }
    if (/^\/v1\/workspaces\/[^/]+\/llm\/budget$/.test(req.url)) {
      return json(res, 200, { windows: [
        { kind: 'member', window_seconds: 18000, scope: 'plan', used_percent: 42, exhausted: false },
        { kind: 'member', window_seconds: 86400, scope: 'plan', used_percent: 17, exhausted: false },
      ] })
    }
    if (/^\/v1\/workspaces\/[^/]+\/billing\/budgets$/.test(req.url)) {
      return fake.welcome === 'unread' ? json(res, 404, { error: 'not_found' }) : json(res, 200, { billed: true, pots: {}, added_budget: { remaining_usd: fake.usd === null ? '0.00' : fake.usd }, welcome: fake.welcome })
    }
    if (req.url.startsWith('/v1/models')) return json(res, 200, { object: 'list', data: [{ id: 'glm', object: 'model' }] })
    json(res, 404, { error: 'not_found', message: 'No such route.' })
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const dir = mkdtempSync(join(tmpdir(), 'kybernos-usage-plan-status-'))
const statePath = join(dir, 'kybernos-cloud.json')
process.env.KYBERNOS_CLOUD_API = 'http://127.0.0.1:' + server.address().port
process.env.KYBERNOS_CLOUD_STATE = statePath
process.env.DSH_HOME = dir
process.env.HOME = dir
process.env.KYBERNOS_SERVERS_FILE = join(dir, 'servers.json')
const host = await import(pathToFileURL(join(here, '..', 'kybernos-cloud', 'index.js')).href)
const statusRoute = host.ROUTES.find((r) => r.path === '/kybernos-cloud/status')
const quotaRoute = host.ROUTES.find((r) => r.path === '/kybernos-cloud/quota')
assert.ok(statusRoute !== undefined && typeof statusRoute.run === 'function' && quotaRoute !== undefined && typeof quotaRoute.run === 'function', 'the host has a status route and a quota route')
const budgetsRoute = host.ROUTES.find((r) => r.path === '/kybernos-cloud/budgets')
assert.ok(budgetsRoute !== undefined && typeof budgetsRoute.run === 'function', 'and a budgets route')
const signIn = () => writeFileSync(statePath, JSON.stringify({ token: TOKEN, api: process.env.KYBERNOS_CLOUD_API, user: { id: 'u-1', name: 'Ada', email: 'ada@example.test' }, workspaces: [{ id: PERSONAL, name: 'My workspace', personal: true, role: 'owner' }] }), { mode: 0o600 })
/** The host's own answers, after its own read of the plan from the (fake) server. */
const realStatus = async () => { await host.profileRefreshTick(); return JSON.parse(JSON.stringify(await statusRoute.run())) }
const realQuota = async () => JSON.parse(JSON.stringify(await quotaRoute.run()))
/** The host's own answer, read from the server again each time (it keeps one for a moment unless asked fresh). */
const realBudgets = async () => JSON.parse(JSON.stringify(await budgetsRoute.run({ url: '/kybernos-cloud/budgets?fresh=1' })))

// ── The page: client.js against a stub loader, `fetch` answered by the host's status and a quota fixture ────────────────────
let captured = null
let status = null
let quota = null
let budgets = null
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => 'en', addEventListener () {}, removeEventListener () {} }
globalThis.document = { documentElement: { lang: 'en' }, querySelector: () => null, head: { appendChild () {} }, createElement: () => ({ setAttribute () {} }) }
const answer = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
// The page asks with relative addresses; the host (same process) asks the fake server with absolute ones and must reach it for real.
const realFetch = globalThis.fetch
globalThis.fetch = (url, init) => {
  if (/^https?:\/\//.test(String(url))) return realFetch(url, init)
  if (String(url) === '/kybernos-cloud/quota') return answer(quota)
  if (String(url) === '/kybernos-cloud/status') return answer(status)
  if (String(url) === '/kybernos-cloud/budgets') return answer(budgets)
  return answer({ ok: true })
}
const React = { createElement: (type, props, ...kids) => ({ type, props, kids }), useState: (v) => [v, () => {}], useEffect () {}, useRef: (v) => ({ current: v }), useMemo: (f) => f(), useCallback: (f) => f }
// eslint-disable-next-line no-new-func
new Function(readFileSync(join(here, 'client.js'), 'utf8'))()
const plugin = captured.factory((name) => (name === 'react' ? React : undefined))
const T = plugin.__test
const textOf = (node) => (node === null || node === undefined ? '' : (typeof node === 'string' ? node : (typeof node === 'number' ? String(node) : (Array.isArray(node) ? node.map(textOf).join('') : textOf(node.kids)))))

try {
  console.log('Kybernos usage — the plan, from the host\'s own status')

  signIn()
  status = await realStatus()
  quota = await realQuota()
  assert.equal(status.connected, true)
  assert.equal(quota.ok, true, 'the host\'s quota route answers for the active space')
  assert.equal(status.space_plan, undefined, 'the host answers the plan under `state`, not at the top: that is the shape the page must read')
  assert.equal(status.state.space_plan.credit_balance_credits, 3680, 'the host carries the balance of the active space')
  assert.equal(status.state.space_plan.credit_balance_usd, 10, 'and the server\'s own dollar balance, as a number (nothing is converted here)')
  ok('the real answer of the host: the plan of the active space is under `state`, with its balance in credits and in dollars')

  {
    const plan = await T.loadPlan(true)
    assert.equal(plan.connected, true)
    assert.equal(plan.usd, 10, 'the dollar balance is found')
    assert.equal(plan.name, 'Solo Studio', 'and so is the plan\'s name')
    assert.deepEqual(plan.windows.map((w) => w.pct), [42, 17])
    ok('loadPlan reads the balance and the name from `state.space_plan` of that answer (the windows still come from the quota)')
    const row = textOf(T.BalanceRow(plan))
    assert.match(row, /Added budget/)
    assert.match(row, /\$10\.00/)
    assert.doesNotMatch(row, /credit/i, 'no credits on screen')
    ok('and the row « Added budget $10.00 » is drawn from it: money added is said in dollars')
  }

  // A balance the server gave only in credits (no dollar field) draws no row: the page never shows the credits unit and never converts.
  {
    fake.usd = null
    status = await realStatus()
    quota = await realQuota()
    assert.equal(status.state.space_plan.credit_balance_usd, null, 'the host says it does not know the dollars')
    const plan = await T.loadPlan(true)
    assert.equal(plan.connected, true)
    assert.equal(plan.usd, null, 'unknown stays unknown')
    assert.equal(plan.name, 'Solo Studio')
    assert.equal(T.BalanceRow(plan), null, 'no row')
    ok('a balance with no dollar field draws no row (no credits unit, no conversion)')
    fake.usd = '10.00'
  }

  // UX-08. The added budget is prepaid money, not a rolling quota: next to a window at 55 % a line « $0.00 » reads as « you are out », which is not what it says. Zero has
  // nothing to tell, so it draws no row (and no empty strip around it) — unless the payment is blocked, when « $0.00 » is the reason the person is stopped.
  {
    fake.usd = '0.00'
    status = await realStatus()
    quota = await realQuota()
    budgets = null // the budgets route tells nothing: the path that falls back on the bare balance and used to draw « $0.00 »
    let plan = await T.loadPlan(true)
    assert.equal(plan.usd, 0, 'a zero balance is still a number, the page knows it')
    assert.equal(plan.blocked, false)
    assert.equal(textOf(T.BalanceRow(plan)), '', 'no row for a balance of zero')
    assert.equal(T.balanceShown(plan), false, 'and nothing for the strip around it to hold')
    ok('a balance of zero draws no row')

    // Money is counted in whole cents: less than half a cent is « $0.00 » on screen, so it is zero here too (it passed `added > 0` and drew a row that said « $0.00 »).
    fake.usd = '0.004'
    status = await realStatus()
    quota = await realQuota()
    plan = await T.loadPlan(true)
    assert.equal(plan.usd, 0.004)
    assert.equal(textOf(T.BalanceRow(plan)), '', 'less than half a cent draws no row')
    assert.equal(T.balanceShown(plan), false)
    fake.usd = '0.006'
    status = await realStatus()
    quota = await realQuota()
    plan = await T.loadPlan(true)
    assert.match(textOf(T.BalanceRow(plan)), /Added budget.*\$0\.01/, 'a cent and more is money, drawn')
    ok('a balance under half a cent is zero: no row; a cent and more is drawn')
    fake.usd = '0.00'

    fake.blocked = true
    status = await realStatus()
    quota = await realQuota()
    plan = await T.loadPlan(true)
    assert.equal(plan.blocked, true, 'the host passes the server\'s `payment_blocked` on')
    assert.match(textOf(T.BalanceRow(plan)), /Added budget.*\$0\.00/)
    assert.equal(T.balanceShown(plan), true)
    ok('a balance of zero with the payment blocked is drawn: « Added budget $0.00 »')
    fake.blocked = false

    fake.usd = '10.00'
    status = await realStatus()
    quota = await realQuota()
    plan = await T.loadPlan(true)
    assert.match(textOf(T.BalanceRow(plan)), /Added budget.*\$10\.00/)
    assert.equal(T.balanceShown(plan), true)
    ok('a positive balance is drawn')
  }

  // The welcome budget is not money the person added: while the balance is nothing but it, it is told as a share used, never in dollars.
  {
    const welcome = (remaining, expires = '2999-01-01T00:00:00.000Z') => ({ granted_usd: '0.50', remaining_usd: remaining, expires_at: expires })
    const read = async (usd, w) => {
      fake.usd = usd
      fake.welcome = w
      status = await realStatus()
      quota = await realQuota()
      budgets = await realBudgets()
      return T.loadPlan(true)
    }
    let plan = await read('0.32', welcome('0.32'))
    let row = textOf(T.BalanceRow(plan))
    assert.match(row, /Free budget.*36% used/)
    assert.doesNotMatch(row, /\$/)
    ok('only the welcome budget: « Free budget 36 % used », no dollars')
    plan = await read('0.00', welcome('0.00'))
    row = textOf(T.BalanceRow(plan))
    assert.match(row, /Free budget.*used up/)
    assert.doesNotMatch(row, /\$|%/)
    plan = await read('0.00', welcome('0.20', '2001-01-01T00:00:00.000Z'))
    assert.match(textOf(T.BalanceRow(plan)), /used up/, 'run out: not a share « used »')
    ok('the welcome budget is over: said so, no invented figure')
    plan = await read('5.32', welcome('0.32'))
    row = textOf(T.BalanceRow(plan))
    assert.match(row, /Free budget.*36% used.*Added budget.*\$5\.00/)
    ok('welcome and added money: the share used of the one, the other in dollars without the welcome in it')
    plan = await read('4.00', welcome('0.00'))
    row = textOf(T.BalanceRow(plan))
    assert.match(row, /Added budget.*\$4\.00/)
    assert.doesNotMatch(row, /Free budget/)
    ok('the welcome budget is over and money was added: the money only')
    plan = await read('0.10', { granted_usd: '0.00', remaining_usd: '0.10', expires_at: null })
    assert.match(textOf(T.BalanceRow(plan)), /Free budget.*—/)
    ok('a welcome budget of nothing: « — »')
    plan = await read('10.00', 'unread')
    assert.match(textOf(T.BalanceRow(plan)), /Added budget.*\$10\.00/, 'a server without the budgets route: the balance it gives')
    ok('a server that tells no budgets: the balance as before')
    fake.usd = '10.00'
    fake.welcome = null
    budgets = null
  }

  // Signed out: the host answers `connected: false` with no state; the page says so and invents nothing.
  {
    rmSync(statePath, { force: true })
    status = JSON.parse(JSON.stringify(await statusRoute.run()))
    quota = await realQuota()
    assert.equal(status.connected, false)
    assert.equal(quota.connected, false)
    const plan = await T.loadPlan(true)
    assert.deepEqual(plan, { connected: false, windows: [] })
    ok('signed out: no plan, no balance, no windows')
  }
  console.log('\n' + pass + ' passed')
} catch (e) {
  console.error('  ✗ ' + (e && e.stack ? e.stack : e))
  process.exitCode = 1
} finally {
  server.close()
  // The host keeps timers of its own; the test is over.
  process.exit(process.exitCode === undefined ? 0 : process.exitCode)
}
