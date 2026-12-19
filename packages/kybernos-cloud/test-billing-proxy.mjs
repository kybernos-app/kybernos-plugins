// The host routes behind the offers and payment screens (pay.mjs), the plan catalogue of the footer menu, and the `section` of the
// console link. A stand-in server only: nothing is bought, no real server is called.
//   node packages/kybernos-cloud/test-billing-proxy.mjs
//
// The screens are a page of DSH and the device token must never reach them. What matters here: the token goes out in an Authorization
// header and nowhere else (and not at all on the public calls), only the person's own space buys, the server's SENTENCES never reach the
// page (a word does), a payment page is opened in the system browser (the opener is injected: no real browser here) and its address stays
// in the host when it was opened, an offers document the app does not know sells nothing, and the console link still works with a server
// that does not know `section`.
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { offersDocument } from './lib-offers-test.mjs'
import { offersView, paymentView } from './pay.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const MINE = '11111111-1111-4111-8111-111111111111'
const ACME = '22222222-2222-4222-8222-222222222222'
const TOKEN = 'kys-secret-token-0123456789'
const PAGE = 'https://checkout.stripe.test/c/pay/cs_test_123#secret'

const seen = []
let answer = null
const api = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: raw })
    const a = typeof answer === 'function' ? answer(req.method, req.url, raw) : answer
    res.writeHead(a.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(a.body))
  })
})
await new Promise((r) => api.listen(0, '127.0.0.1', r))
const origin = 'http://127.0.0.1:' + api.address().port

const dir = mkdtempSync(join(tmpdir(), 'kb-billing-proxy-'))
process.env.KYBERNOS_CLOUD_API = origin
process.env.KYBERNOS_CLOUD_STATE = join(dir, 'state.json')
const writeState = (state) => writeFileSync(process.env.KYBERNOS_CLOUD_STATE, JSON.stringify(state))
// The active space is a team: what is bought is still bought for the person's own space.
const connected = { token: TOKEN, user: { email: 'a@b.test' }, workspaces: [{ id: MINE, name: 'My workspace', personal: true }, { id: ACME, name: 'Acme' }], active_workspace_id: ACME }

const mod = await import('./index.js')
const route = (p) => mod.ROUTES.find((r) => r.path === '/kybernos-cloud' + p)
const loopback = { url: '/', socket: { remoteAddress: '127.0.0.1' }, headers: {} }
const opened = []
const opener = (result = true) => ({ openExternal: async (url) => { opened.push(url); return result } })
const offers = () => route('/offers').run(loopback)
const buy = (body, deps = opener()) => route('/billing/checkout').run(loopback, body, deps)
const where = (session) => route('/billing/checkout/status').run({ ...loopback, url: '/kybernos-cloud/billing/checkout/status?session=' + encodeURIComponent(session) })
const again = (body, deps = opener()) => route('/billing/checkout/reopen').run(loopback, body, deps)
const cancel = (body) => route('/billing/checkout/cancel').run(loopback, body)
const portal = (body, deps = opener()) => route('/billing/portal').run(loopback, body, deps)
const preview = (body) => route('/billing/change/preview').run(loopback, body)
const change = (body) => route('/billing/change').run(loopback, body)
const budgets = () => route('/budgets').run({ ...loopback, url: '/kybernos-cloud/budgets?fresh=1' })

console.log('the routes')
{
  const strict = (p, method) => { const r = route(p); return r !== undefined && r.method === method && r.guarded === true && r.strict === true }
  check('the catalogue and the offers are strict, guarded GETs', strict('/plans', 'GET') && strict('/offers', 'GET'))
  check('buying, reopening, cancelling and the card page are strict POSTs behind the session, with a small body',
    ['/billing/checkout', '/billing/checkout/reopen', '/billing/checkout/cancel', '/billing/portal'].every((p) => strict(p, 'POST') && route(p).session === true && route(p).body === true && route(p).cap <= 1024))
  check('reading where a payment stands asks for the session too (it can apply the payment)', strict('/billing/checkout/status', 'GET') && route('/billing/checkout/status').session === true)
  check('the old quote route is gone', route('/plans/quote') === undefined)
  const { personalOnlyRoute } = await import('./team-instances.mjs')
  check('a team\'s own DSH serves none of the billing routes', ['/billing/checkout', '/billing/checkout/status', '/billing/checkout/reopen', '/billing/checkout/cancel', '/billing/portal'].every((p) => personalOnlyRoute('/kybernos-cloud' + p) === true) && personalOnlyRoute('/kybernos-cloud/offers') === false)
}

console.log('the catalogue of the footer menu (public: no token goes out)')
{
  writeState({})
  seen.length = 0
  answer = { status: 200, body: { plans: [{ key: 'solo', kind: 'individual' }], tax_basis: 'exclusive' } }
  const r = await mod.plansRoute({ url: '/kybernos-cloud/plans?currency=eur' })
  check('the catalogue comes back, signed out too, and only its plans', r.ok === true && r.plans.length === 1 && Object.keys(r).join() === 'ok,plans', JSON.stringify(r))
  check('one GET /v1/plans?currency=EUR, with no Authorization header', seen.length === 1 && seen[0].url === '/v1/plans?currency=EUR' && seen[0].auth === null, JSON.stringify(seen))
  seen.length = 0
  const bad = await mod.plansRoute({ url: '/kybernos-cloud/plans?currency=eu%2Fr' })
  check('a currency that is not three letters is refused with no call', bad.ok === false && bad.status === 400 && seen.length === 0, JSON.stringify(bad))
  answer = { status: 400, body: { error: 'unknown_currency', message: 'Sentence of the server.' } }
  const unknown = await mod.plansRoute({ url: '/kybernos-cloud/plans?currency=xxx' })
  check('a refusal is a status and a code, never the server\'s sentence', unknown.ok === false && unknown.error === 'unknown_currency' && JSON.stringify(unknown).indexOf('Sentence') < 0, JSON.stringify(unknown))
}

console.log('the offers (public: no token goes out)')
{
  writeState(connected)
  answer = { status: 200, body: offersDocument() }
  seen.length = 0
  const r = await offers()
  check('one GET /v1/offers with no Authorization header', seen.length === 1 && seen[0].url === '/v1/offers' && seen[0].auth === null, JSON.stringify(seen))
  const o = r.offers
  check('every level, their budgets and their prices (Starter, Plus, Pro and the four sizes of Max)', r.ok === true && o.sells === true && o.individual.key === 'solo' && o.individual.levels.map((l) => l.key).join() === 'starter,solo,studio,max,max-150,max-250,max-500'
    && o.individual.levels[1].names.en === 'Plus' && o.individual.levels[1].budgets.all === '10.00' && o.individual.levels[2].prices.EUR.month === '49.00' && o.individual.levels[2].times === 2, JSON.stringify(o.individual))
  check('each level has its one credit, and a computer sold by itself is not a plan', o.individual.levels.map((l) => l.budgets.all).join() === '0.50,10.00,20.00,40.00,75.00,125.00,250.00', JSON.stringify(o.individual.levels.map((l) => l.budgets)))
  // An older server splits the credit into pots: the four are kept (three of them made Plus $18 and Pro $37, 2026-12-10).
  const split = offersDocument()
  split.plans[1].components[2].budgets = { models: '13.00', cloud: '3.00', connectors: '2.00', telephony: '1.00' }
  check('the pots of an older server are all kept', JSON.stringify(offersView(split).individual.levels[1].budgets) === JSON.stringify(split.plans[1].components[2].budgets))
  check('the top-up and its bounds, the welcome budget, the months of a year', o.topup.min === 10 && o.topup.max === 2000 && o.topup.months === 12 && o.topup.component === 'pack' && o.topup.prices.USD.once === '1.00' && o.free.welcome.amount === '0.50' && o.free.welcome.days === 30 && o.months_in_year === 12 && o.tax_basis === 'inclusive', JSON.stringify(o))
  check('nothing about the team plan or the versions goes to the page', JSON.stringify(o).indexOf('band:0') < 0 && JSON.stringify(o).indexOf('plan_version') < 0 && JSON.stringify(o).indexOf('sha256') < 0)

  check('an unknown schema sells nothing', offersView(offersDocument({ schema: 3 })) === null && offersView({ plans: [] }) === null && offersView(null) === null)
  const credits = offersDocument()
  for (const p of credits.plans) for (const c of p.components) delete c.budgets
  delete credits.plans[3].pack.budget_usd
  check('a catalogue with no budgets in dollars sells no level and no top-up', offersView(credits).individual === null && offersView(credits).topup === null)
  check('a server that sells nothing online is said so', offersView(offersDocument({ channels: { web: { provider: 'none' } } })).sells === false)
  const free = offersDocument()
  delete free.plans[0].welcome_credit
  check('no welcome budget: none is made up', offersView(free).free.welcome === null)
  const odd = offersDocument()
  odd.plans[1].components[2].budgets.all = '<b>'
  odd.plans[1].components[4].prices = { EUR: { month: '-1' }, euro: { month: '5.00' } }
  odd.plans[3].pack.max_qty = 5
  check('a figure that is not an amount, or bounds that cross, leave the item out', offersView(odd).individual.levels.map((l) => l.key).join() === 'starter,max,max-150,max-250,max-500' && offersView(odd).topup === null)
  const pool = offersDocument()
  pool.plans[1].components[6].budgets = { all: '0' }
  check('a pool of nothing is no level', offersView(pool).individual.levels.map((l) => l.key).indexOf('max') < 0)

  answer = { status: 200, body: { schema: 1, plans: [] } }
  check('the old document is « unsupported »', JSON.stringify(await offers()) === JSON.stringify({ ok: false, error: 'unsupported' }))
  for (const [status, word] of [[404, 'unsupported'], [429, 'rate_limited'], [500, 'failed']]) {
    answer = { status, body: { error: 'x', message: 'Sentence.' } }
    check('offers: ' + status + ' is « ' + word + ' »', JSON.stringify(await offers()) === JSON.stringify({ ok: false, error: word }))
  }
}

console.log('the payment page')
{
  writeState(connected)
  const created = { status: 200, body: { url: PAGE, session_id: 'cs_test_123', expires_at: '2026-11-30T12:35:00.000Z' } }
  answer = created
  seen.length = 0
  opened.length = 0
  let r = await buy({ plan: 'solo', component: 'studio', currency: 'USD', interval: 'year', open: true })
  check('the host opens the payment page itself and does not hand its address to the page', r.ok === true && r.opened === true && r.url === undefined && opened.length === 1 && opened[0] === PAGE, JSON.stringify(r))
  check('the page gets the session and its end', r.session_id === 'cs_test_123' && r.expires_at === '2026-11-30T12:35:00.000Z' && JSON.stringify(r).indexOf('secret') < 0, JSON.stringify(r))
  const sent = seen.length === 1 ? JSON.parse(seen[0].body) : null
  check('one POST to the person\'s own space, whatever the active one, with the token', seen.length === 1 && seen[0].method === 'POST' && seen[0].url === '/v1/workspaces/' + MINE + '/billing/checkout' && seen[0].auth === 'Bearer ' + TOKEN, JSON.stringify(seen))
  check('the body is the purchase and nothing else: no return address, no other space', JSON.stringify(sent) === JSON.stringify({ plan: 'solo', quantity: 1, currency: 'USD', component: 'studio', interval: 'year' }), JSON.stringify(sent))
  seen.length = 0
  await buy({ plan: 'topup', quantity: 25, currency: 'EUR', open: true, workspace_id: ACME, success_url: 'https://evil.test' })
  check('a top-up: the quantity, and what the page adds is dropped', seen[0].url === '/v1/workspaces/' + MINE + '/billing/checkout' && seen[0].body === JSON.stringify({ plan: 'topup', quantity: 25, currency: 'EUR' }), JSON.stringify(seen))

  opened.length = 0
  r = await buy({ plan: 'solo', component: 'solo', currency: 'EUR', open: true }, opener(false))
  check('no browser to open: the address comes back, opened: false', r.ok === true && r.opened === false && r.url === PAGE && r.session_id === 'cs_test_123', JSON.stringify(r))
  const before = opened.length
  r = await route('/billing/checkout').run({ socket: { remoteAddress: '10.1.2.3' }, headers: {} }, { plan: 'solo', currency: 'EUR', open: true }, opener())
  check('a caller that is not on this machine never makes the host open a browser', r.ok === true && r.opened === false && r.url === PAGE && opened.length === before, JSON.stringify(r))

  seen.length = 0
  const worse = await Promise.all([
    { plan: '../x', currency: 'USD' }, { plan: 'solo', currency: 'usd' }, { plan: 'solo', currency: 'USD', quantity: 0 }, { plan: 'solo', currency: 'USD', quantity: 1.5 },
    { plan: 'solo', currency: 'USD', interval: 'week' }, { plan: 'solo', currency: 'USD', component: 'a b' }, null,
  ].map((b) => buy(b)))
  check('a body that is not well formed is refused with no call', worse.every((x) => x.ok === false && x.error === 'bad_request') && seen.length === 0, JSON.stringify(worse))

  writeState({})
  seen.length = 0
  check('not connected: nothing is called', (await buy({ plan: 'solo', currency: 'USD' })).error === 'not_connected' && seen.length === 0)
  writeState({ ...connected, workspaces: [{ id: ACME, name: 'Acme' }] })
  check('no space of one\'s own: nothing is called', (await buy({ plan: 'solo', currency: 'USD' })).error === 'no_personal_space' && seen.length === 0)
  writeState(connected)

  // What the person is told depends on the status and the code; the server's own sentence never goes through.
  for (const [status, code, word] of [[501, 'billing_disabled', 'billing_disabled'], [403, 'forbidden', 'forbidden'], [404, 'not_found', 'not_found'], [409, 'subscription_exists', 'subscription_exists'],
    [409, 'currency_locked', 'currency_locked'], [409, 'topup_not_usable', 'topup_not_usable'], [409, 'something_new', 'failed'], [422, 'quantity_out_of_range', 'refused'],
    [429, 'rate_limited', 'rate_limited'], [502, 'payment_provider_error', 'provider'], [500, 'boom', 'failed']]) {
    answer = { status, body: { error: code, message: 'The sentence of the server, with a Bearer ' + TOKEN } }
    const f = await buy({ plan: 'solo', currency: 'USD' })
    check(status + ' ' + code + ' comes back as « ' + word + ' » and nothing else', JSON.stringify(f) === JSON.stringify({ ok: false, error: word }), JSON.stringify(f))
  }
  answer = { status: 200, body: { url: 'javascript:alert(1)', session_id: 's' } }
  opened.length = 0
  check('a payment page that is not http(s) is never opened nor handed over', JSON.stringify(await buy({ plan: 'solo', currency: 'USD', open: true })) === JSON.stringify({ ok: false, error: 'bad_link' }) && opened.length === 0)
  answer = { status: 200, body: { url: PAGE, session_id: '../../etc' } }
  check('a session id that could change the address of the next calls is refused', (await buy({ plan: 'solo', currency: 'USD', open: true })).error === 'failed' && opened.length === 0)
}

console.log('where the payment stands')
{
  writeState(connected)
  const waiting = { session_id: 'cs_test_123', kind: 'subscription', state: 'waiting', url: PAGE, expires_at: '2026-11-30T12:35:00.000Z', topup: null }
  answer = { status: 200, body: waiting }
  seen.length = 0
  let r = await where('cs_test_123')
  check('one GET on that payment page, with the token', seen.length === 1 && seen[0].method === 'GET' && seen[0].url === '/v1/workspaces/' + MINE + '/billing/checkout/cs_test_123' && seen[0].auth === 'Bearer ' + TOKEN, JSON.stringify(seen))
  check('waiting: it can be opened again, and its address stays in the host', r.ok === true && r.state === 'waiting' && r.can_reopen === true && JSON.stringify(r).indexOf('secret') < 0, JSON.stringify(r))
  opened.length = 0
  r = await again({ session_id: 'cs_test_123', open: true })
  check('reopen: the same page, opened by the host', r.ok === true && r.opened === true && r.url === undefined && opened[0] === PAGE && r.state === 'waiting', JSON.stringify(r))
  answer = { status: 200, body: { ...waiting, url: null } }
  opened.length = 0
  r = await again({ session_id: 'cs_test_123', open: true })
  check('reopen when it can no longer be: nothing is opened, the answer says where it stands', r.ok === true && r.opened === undefined && r.can_reopen === false && opened.length === 0, JSON.stringify(r))
  answer = { status: 200, body: { ...waiting, state: 'confirmed', url: null, kind: 'topup', topup: { added_usd: '25.00', paid: '25.00', currency: 'EUR', expires_at: '2027-11-30T12:00:00.000Z' } } }
  r = await where('cs_test_123')
  check('a confirmed top-up says what was added, what was paid and until when', r.state === 'confirmed' && r.kind === 'topup' && r.topup.added === '25.00' && r.topup.paid === '25.00' && r.topup.currency === 'EUR' && r.topup.expires_at === '2027-11-30T12:00:00.000Z', JSON.stringify(r))
  check('an answer the app does not know is a failure', paymentView({ state: 'paid' }) === null && paymentView(null) === null)
  seen.length = 0
  check('a session id that is not one is refused with no call', (await where('a/b')).error === 'bad_request' && (await again({})).error === 'bad_request' && (await cancel({ session_id: 7 })).error === 'bad_request' && seen.length === 0)
  for (const [status, word] of [[404, 'not_found'], [502, 'provider'], [429, 'rate_limited']]) {
    answer = { status, body: { error: 'x' } }
    check('status: ' + status + ' is « ' + word + ' »', (await where('cs_test_123')).error === word)
  }

  answer = { status: 200, body: { session_id: 'cs_test_123', state: 'abandoned' } }
  seen.length = 0
  r = await cancel({ session_id: 'cs_test_123' })
  check('cancel closes the page at the server', r.ok === true && r.state === 'abandoned' && seen.length === 1 && seen[0].method === 'DELETE' && seen[0].url === '/v1/workspaces/' + MINE + '/billing/checkout/cs_test_123' && seen[0].body === '', JSON.stringify([r, seen]))
  answer = { status: 409, body: { error: 'already_paid' } }
  check('cancel after paying: « already paid »', (await cancel({ session_id: 'cs_test_123' })).error === 'already_paid')
}

console.log('the card page')
{
  writeState(connected)
  const page = 'https://billing.stripe.test/p/session/test_abc'
  answer = { status: 200, body: { url: page } }
  seen.length = 0
  opened.length = 0
  let r = await portal({ open: true, workspace_id: ACME })
  check('it opens in the system browser', r.ok === true && r.opened === true && opened[0] === page && r.url === undefined, JSON.stringify(r))
  check('one POST to the person\'s own space, with no return address', seen.length === 1 && seen[0].url === '/v1/workspaces/' + MINE + '/billing/portal' && seen[0].auth === 'Bearer ' + TOKEN && seen[0].body === '{}', JSON.stringify(seen))
  answer = { status: 501, body: { error: 'billing_disabled' } }
  r = await portal({})
  check('no payment provider: « billing_disabled »', r.ok === false && r.error === 'billing_disabled', JSON.stringify(r))
}

console.log('a change of plan: the amount first, then the change')
{
  writeState(connected)
  const quote = {
    from: { component: 'solo', name: 'Plus', interval: 'month', price: '24.00' },
    to: { component: 'studio', name: 'Pro', interval: 'month', price: '49.00', budgets: { models: '28.00', cloud: '6.00', connectors: '5.00' }, secret: 'kept here' },
    currency: 'EUR', rule: 'charged_now', can_apply: true, charge_now: '12.50', next_payment: { date: '2026-12-30T10:00:00.000Z', amount: '49.00' }, ends_at: null, proration_date: 1795000000,
  }
  check('both are strict POSTs behind the session with a small body', ['/billing/change/preview', '/billing/change'].every((p) => { const r = route(p); return r.method === 'POST' && r.guarded === true && r.strict === true && r.session === true && r.body === true && r.cap <= 1024 }))
  answer = { status: 200, body: quote }
  seen.length = 0
  let r = await preview({ component: 'studio', interval: 'month', workspace_id: ACME, quantity: 40, max_charge: '0' })
  check('the preview asks the person\'s own space, whatever the active one, with only the level and the rhythm', r.ok === true && seen.length === 1 && seen[0].method === 'POST' && seen[0].url === '/v1/workspaces/' + MINE + '/billing/change/preview' && seen[0].auth === 'Bearer ' + TOKEN && seen[0].body === '{"component":"studio","interval":"month"}', JSON.stringify(seen))
  check('what comes back is what the question shows', r.preview.charge_now === '12.50' && r.preview.proration_date === 1795000000 && r.preview.to.budgets.models === '28.00' && JSON.stringify(r).includes('kept here') === false, JSON.stringify(r))
  for (const bad of [{}, { component: 'no/slash' }, { interval: 'week' }, null]) {
    seen.length = 0
    r = await preview(bad)
    check('nothing is asked for ' + JSON.stringify(bad), r.ok === false && r.error === 'bad_request' && seen.length === 0, JSON.stringify(r))
  }
  const full = { component: 'studio', interval: 'month', proration_date: 1795000000, max_charge: '12.50', confirm: true }
  for (const [label, body] of [['without the confirmation', { ...full, confirm: undefined }], ['without the previewed moment', { ...full, proration_date: undefined }], ['without the amount shown', { ...full, max_charge: undefined }], ['with an amount that is not one', { ...full, max_charge: '1e9' }]]) {
    seen.length = 0
    r = await change(body)
    check('the card is never asked to pay ' + label, r.ok === false && r.error === 'bad_request' && seen.length === 0, JSON.stringify(r))
  }
  answer = { status: 200, body: { component: 'studio', quantity: 1, interval: 'month', status: 'active' } }
  seen.length = 0
  r = await change(full)
  check('the change goes with the moment and the ceiling, and without the page\'s own word', JSON.stringify(r) === '{"ok":true}' && seen.length === 1 && seen[0].url === '/v1/workspaces/' + MINE + '/billing/change' && seen[0].body === '{"component":"studio","interval":"month","proration_date":1795000000,"max_charge":"12.50"}', JSON.stringify([r, seen]))
  for (const word of ['preview_expired', 'price_changed', 'payment_declined', 'payment_authentication_required', 'no_change', 'interval_change_at_renewal']) {
    answer = { status: 409, body: { error: word, message: 'a sentence of the server' } }
    r = await change(full)
    check('« ' + word + ' » comes back as its word alone', JSON.stringify(r) === JSON.stringify({ ok: false, error: word }), JSON.stringify(r))
  }
  answer = { status: 502, body: { error: 'change_not_applied' } }
  r = await change(full)
  check('a provider that did not answer', r.ok === false && r.error === 'provider', JSON.stringify(r))
  answer = { status: 403, body: { error: 'managed_on_web', url: 'https://example.test/account' } }
  r = await change(full)
  check('a team\'s money: managed on the website, and the address stays here', JSON.stringify(r) === '{"ok":false,"error":"managed_on_web"}', JSON.stringify(r))
  // A promotion code typed in the question (owner, 2026-12-08): passed on trimmed, refused by the server in its own word.
  answer = { status: 200, body: quote }
  seen.length = 0
  r = await preview({ component: 'studio', interval: 'month', promotion_code: '  OFFERT100 ' })
  check('a typed promotion code goes with the preview, trimmed', r.ok === true && seen[0].body === '{"component":"studio","interval":"month","promotion_code":"OFFERT100"}', JSON.stringify(seen))
  seen.length = 0
  r = await preview({ component: 'studio', interval: 'month', promotion_code: '   ' })
  check('a blank code is not sent', r.ok === true && seen[0].body === '{"component":"studio","interval":"month"}', JSON.stringify(seen))
  for (const bad of [{ component: 'studio', promotion_code: 42 }, { component: 'studio', promotion_code: 'x'.repeat(65) }]) {
    seen.length = 0
    r = await preview(bad)
    check('nothing is asked for a code that is not one', r.ok === false && r.error === 'bad_request' && seen.length === 0, JSON.stringify(r))
  }
  answer = { status: 200, body: { component: 'studio', quantity: 1, interval: 'month', status: 'active' } }
  seen.length = 0
  r = await change({ ...full, promotion_code: 'OFFERT100', max_charge: '0' })
  check('the change carries the code with the moment and the ceiling', r.ok === true && seen[0].body === '{"component":"studio","interval":"month","promotion_code":"OFFERT100","proration_date":1795000000,"max_charge":"0"}', JSON.stringify(seen))
  answer = { status: 422, body: { error: 'promotion_code_invalid', message: 'a sentence of the server' } }
  r = await preview({ component: 'studio', interval: 'month', promotion_code: 'NOPE' })
  check('an unknown code comes back as its word alone', JSON.stringify(r) === '{"ok":false,"error":"promotion_code_invalid"}', JSON.stringify(r))
}

console.log('what is left of the budgets')
{
  writeState(connected)
  answer = { status: 200, body: { billed: true, pots: { models: { state: 'ok', topup_helps: false, month: { limit_usd: '13.00', spent_usd: '1.00' } } }, added_budget: null, welcome: null } }
  seen.length = 0
  let r = await budgets()
  check('read in the person\'s own space; the active one is a team, and the answer says so', r.ok === true && r.active === false && seen.length === 1 && seen[0].url === '/v1/workspaces/' + MINE + '/billing/budgets' && seen[0].auth === 'Bearer ' + TOKEN, JSON.stringify([r, seen]))
  writeState({ ...connected, active_workspace_id: MINE })
  r = await budgets()
  check('the person\'s own space is the active one', r.ok === true && r.active === true && r.budgets.billed === true && JSON.stringify(r).includes(TOKEN) === false, JSON.stringify(r))
  writeState({})
  r = await budgets()
  check('signed out: nothing is asked', r.ok === false && r.error === 'not_connected', JSON.stringify(r))
}

console.log('the console link: `section`')
{
  writeState(connected)
  const link = { status: 200, body: { url: origin + '/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount', expires_in: 60 } }
  answer = link
  seen.length = 0
  let r = await mod.consoleLink(loopback, { section: 'overview', workspace_id: ACME }, {})
  check('the section is forwarded with the workspace', r.ok === true && seen.length === 1 && JSON.parse(seen[0].body).section === 'overview' && JSON.parse(seen[0].body).workspace_id === ACME, JSON.stringify(seen))
  seen.length = 0
  r = await mod.consoleLink(loopback, { section: '../../etc' }, {})
  check('a section that is not a short slug is dropped, not forwarded', r.ok === true && seen.length === 1 && JSON.parse(seen[0].body).section === undefined, JSON.stringify(seen))
  // An older server ignores the field (the link lands on its plan page: nothing to do) or refuses the body: ask again without it.
  seen.length = 0
  answer = (method, url, raw) => (JSON.parse(raw).section !== undefined ? { status: 422, body: { error: 'validation' } } : link)
  r = await mod.consoleLink(loopback, { section: 'overview' }, {})
  check('a server that refuses the body: asked again without `section`, and the link still comes', r.ok === true && seen.length === 2 && JSON.parse(seen[1].body).section === undefined, JSON.stringify([r, seen]))
  answer = { status: 403, body: { error: 'email_not_verified' } }
  seen.length = 0
  r = await mod.consoleLink(loopback, { section: 'overview' }, {})
  check('another refusal is not retried', r.ok === false && r.status === 403 && seen.length === 1, JSON.stringify([r, seen]))
}

api.close()
console.log('\n' + (failed === 0 ? 'all checks OK' : failed + ' check(s) failed'))
process.exit(failed === 0 ? 0 : 1)
