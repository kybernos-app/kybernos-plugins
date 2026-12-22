// Tests of the host half of the Settings pages « My account » and « Referral » (account-pages.mjs and its three routes).
//   node packages/kybernos-cloud/test-account-pages.mjs
//
// What matters: the device token goes out in an Authorization header and nowhere else; an answer is reduced to what the page shows (no id, no digest);
// a card that is missing a part or contradicts itself is an error; a refusal keeps the server's code and anything else is « we cannot tell »; a text
// that cannot be a code never reaches the server (it allows five tries an hour).
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const PERSONAL = '11111111-1111-4111-8111-111111111111'
const TEAM = '22222222-2222-4222-8222-222222222222'
const TOKEN = 'kys-secret-token-0123456789'

const seen = []
/** What each `METHOD path` answers; a test replaces what it needs. */
let answers = {}
const api = createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || null, body: raw })
    const a = answers[req.method + ' ' + req.url] || { status: 404, body: { error: 'not_found' } }
    res.writeHead(a.status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(a.body))
  })
})
await new Promise((r) => api.listen(0, '127.0.0.1', r))
const origin = 'http://127.0.0.1:' + api.address().port

const dir = mkdtempSync(join(tmpdir(), 'kb-account-pages-'))
process.env.KYBERNOS_CLOUD_API = origin
process.env.KYBERNOS_CLOUD_STATE = join(dir, 'state.json')
process.env.KYBERNOS_SERVERS_FILE = join(dir, 'no-servers.json')
const writeState = (state) => writeFileSync(process.env.KYBERNOS_CLOUD_STATE, JSON.stringify(state))
const connected = () => ({ token: TOKEN, user: { email: 'a@b.test' }, workspaces: [{ id: TEAM, name: 'Acme' }, { id: PERSONAL, name: 'My workspace', personal: true }], active_workspace_id: TEAM })

const mod = await import('./index.js')
const pages = await import('./account-pages.mjs')
const routeOf = (path) => mod.ROUTES.find((r) => r.path === path)
const account = () => routeOf('/kybernos-cloud/account').run({}, null)
const referral = () => routeOf('/kybernos-cloud/account/referral').run({}, null)
const redeem = (body) => routeOf('/kybernos-cloud/account/redeem').run({}, body)

const me = () => ({ status: 200, body: { id: 'u-1', name: 'Ada Lovelace', email: 'ada@example.test', plan: 'free', mfa: false, has_password: false, created_at: '2026-01-01T00:00:00Z', kaby: {}, consents: {} } })
const sessions = () => ({ status: 200, body: { sessions: [
  { id: 's-1', kind: 'browser', label: 'Safari on macOS', client: null, created_at: '2026-11-20T10:00:00Z', last_used_at: '2026-11-25T10:00:00Z', expires_at: '2027-01-01T00:00:00Z', current: false, token_hash_prefix: 'abcdef' },
  { id: 's-2', kind: 'device', label: 'My Mac\u0000', client: 'dsh-plugin 1.0', created_at: '2026-11-01T10:00:00Z', last_used_at: null, expires_at: '2027-01-01T00:00:00Z', current: true },
  { id: 's-3', kind: 'device', label: null, client: 'dsh-plugin 1.0', created_at: '2026-11-02T10:00:00Z', last_used_at: '2026-11-03T10:00:00Z', expires_at: '2027-01-01T00:00:00Z', current: false },
  { id: 's-4', kind: 'nonsense', current: false },
] } })
const plan = () => ({ status: 200, body: { plan: { key: 'free', name: 'Free', kind: 'individual' }, level: 'free', status: 'active', credit_balance_usd: '0.00', credit_balance_credits: '0' } })
const budget = () => ({ status: 200, body: { windows: [
  { kind: 'member', window_seconds: 2419200, scope: 'plan', used_percent: 12, exhausted: false },
  { kind: 'member', window_seconds: 18000, scope: 'plan', used_percent: 40, exhausted: false },
] } })
const card = (more = {}) => ({ id: 'u-1', code: 'ABCD2345', share_url: origin + '/r/ABCD2345', offer: { amount_usd: '5', valid_days: 90, ends_at: '2026-12-31T23:00:00Z' }, redeemed: 2, earned_usd: '10', people: [{ at: '2026-11-10T09:00:00Z', who: 'a***@g***.com', reward_usd: '5' }, { at: '2026-11-09T09:00:00Z', who: null, reward_usd: '5' }], referred: false, can_redeem: true, cannot_redeem: null, capacity: { people_left: 8 }, ...more })
const world = (more = {}) => ({ 'GET /v1/me': me(), 'GET /v1/sessions': sessions(), ['GET /v1/workspaces/' + PERSONAL + '/plan']: plan(), ['GET /v1/workspaces/' + PERSONAL + '/llm/budget']: budget(), 'GET /v1/referral': { status: 200, body: card() }, ...more })

console.log('the routes')
for (const [path, method] of [['/kybernos-cloud/account', 'GET'], ['/kybernos-cloud/account/referral', 'GET'], ['/kybernos-cloud/account/redeem', 'POST']]) {
  const r = routeOf(path)
  check(path + ' is a ' + method + ', same origin and strict', r !== undefined && r.method === method && r.guarded === true && r.strict === true, JSON.stringify(r && { m: r.method, g: r.guarded, s: r.strict }))
}
check('the one write needs the signed browser session and has a small body', routeOf('/kybernos-cloud/account/redeem').session === true && routeOf('/kybernos-cloud/account/redeem').body === true && routeOf('/kybernos-cloud/account/redeem').cap <= 1024)

console.log('signed out')
{
  writeState({})
  seen.length = 0
  const all = [await account(), await referral(), await redeem({ code: 'ABCD2345' })]
  check('every route says so and calls nothing', all.every((r) => r.ok === false && r.connected === false) && seen.length === 0, JSON.stringify(all))
}

console.log('the account')
{
  writeState(connected())
  answers = world()
  seen.length = 0
  const r = await account()
  check('the profile: name, address, plan, second factor and password as the server says', r.ok === true && r.profile.name === 'Ada Lovelace' && r.profile.email === 'ada@example.test' && r.profile.plan === 'free' && r.profile.mfa === false && r.profile.has_password === false, JSON.stringify(r.profile))
  check('the plan is the person\'s OWN space\'s (not the active team\'s), with the most used of their windows as a percent', r.plan !== null && r.plan.label === 'Free' && r.plan.usage.used_percent === 40 && r.plan.usage.exhausted === false, JSON.stringify(r.plan))
  check('…and it names that space, so « Upgrade » opens its plan page', r.plan.workspace_id === PERSONAL, JSON.stringify(r.plan))
  check('no call names the team', seen.every((s) => s.url.indexOf(TEAM) < 0), JSON.stringify(seen.map((s) => s.url)))
  check('devices: this one first, then the most recently used; an unknown kind is left out', r.devices.total === 3 && r.devices.list[0].current === true && r.devices.list[1].label === 'Safari on macOS' && r.devices.list[2].label === null, JSON.stringify(r.devices))
  check('a device carries no id and no digest, and its label is flattened', r.devices.list.every((d) => !('id' in d) && !('token_hash_prefix' in d) && !('expires_at' in d)) && r.devices.list[0].label === 'My Mac', JSON.stringify(r.devices.list[0]))
  check('every call carries the token as Authorization, and the answer never holds it', seen.length === 4 && seen.every((s) => s.auth === 'Bearer ' + TOKEN) && JSON.stringify(r).indexOf(TOKEN) < 0, JSON.stringify(seen))
  check('the account id is not relayed', JSON.stringify(r).indexOf('u-1') < 0)

  answers = world({ 'GET /v1/sessions': { status: 500, body: { error: 'internal' } } })
  const noList = await account()
  check('a list that cannot be read is null, never empty; the rest is shown', noList.ok === true && noList.devices === null && noList.profile.email === 'ada@example.test', JSON.stringify(noList))

  answers = world({ ['GET /v1/workspaces/' + PERSONAL + '/plan']: { status: 500, body: {} } })
  const noPlan = await account()
  check('a plan that cannot be read is null', noPlan.ok === true && noPlan.plan === null, JSON.stringify(noPlan.plan))

  answers = world({ ['GET /v1/workspaces/' + PERSONAL + '/llm/budget']: { status: 200, body: { windows: [{ kind: 'member', window_seconds: 60, scope: 'plan', used_percent: 3, exhausted: false }, { kind: 'pool', window_seconds: 3600, scope: 'plan', used_percent: 100, exhausted: true }] } } })
  const full = await account()
  check('a window that turns calls away is the one shown', full.plan.usage.used_percent === 100 && full.plan.usage.exhausted === true && !('empty' in full.plan.usage), JSON.stringify(full.plan.usage))

  answers = world({ ['GET /v1/workspaces/' + PERSONAL + '/llm/budget']: { status: 200, body: { windows: [{ kind: 'member', window_seconds: 2419200, scope: 'plan', limit_usd: '0', spent_usd: '0', exhausted: true }] } } })
  const none = await account()
  check('a limit of zero is marked as no allowance at all, so the page does not call it used up', none.plan.usage.empty === true && none.plan.usage.exhausted === true && JSON.stringify(none.plan).indexOf('limit') < 0, JSON.stringify(none.plan))

  answers = world({ ['GET /v1/workspaces/' + PERSONAL + '/llm/budget']: { status: 200, body: { windows: [{ kind: 'member', window_seconds: 2419200, scope: 'plan', limit_usd: '0.00', spent_usd: '0.00', used_percent: 100, exhausted: false, lifted_by_topup: true }] } } })
  const onCredit = await account()
  check('an allowance the credit lifts is marked, so the page does not say that nothing is left', onCredit.plan.usage.lifted === true && onCredit.plan.usage.empty === true && onCredit.plan.usage.exhausted === false && JSON.stringify(onCredit.plan).indexOf('limit') < 0, JSON.stringify(onCredit.plan))

  answers = world({ 'GET /v1/me': { status: 200, body: { name: 'No address' } } })
  const bad = await account()
  check('a profile without an address is not a profile', bad.ok === false && bad.error === 'refuse', JSON.stringify(bad))

  answers = world({ 'GET /v1/me': { status: 503, body: { error: 'busy' } } })
  const busy = await account()
  check('a refusal keeps its status', busy.ok === false && busy.error === 'refuse' && busy.status === 503 && busy.connected === true, JSON.stringify(busy))
}

console.log('the referral card')
{
  writeState(connected())
  answers = world()
  seen.length = 0
  const r = await referral()
  check('the card comes back, without the account id', r.ok === true && r.card.code === 'ABCD2345' && r.card.share_url === origin + '/r/ABCD2345' && r.card.offer.amount_usd === '5' && r.card.redeemed === 2 && r.card.earned_usd === '10' && r.card.people.length === 2 && r.card.people[1].who === null && r.card.can_redeem === true && r.card.people_left === 8 && JSON.stringify(r).indexOf('u-1') < 0, JSON.stringify(r))
  check('one GET, token as Authorization', seen.length === 1 && seen[0].url === '/v1/referral' && seen[0].auth === 'Bearer ' + TOKEN, JSON.stringify(seen))

  const view = pages.referralCardView
  check('no offer is a card', view(card({ offer: null, can_redeem: false, cannot_redeem: 'no_offer' }), origin) !== null)
  check('the brand\'s /join/ link is kept', view(card({ share_url: 'https://kybernos.app/join/ABCD2345' }), origin).share_url === 'https://kybernos.app/join/ABCD2345')
  for (const [label, url] of [['a javascript: address', 'javascript:alert(1)'], ['a link of another code', 'https://x.test/r/ZZZZ2345'], ['a link with a query', origin + '/r/ABCD2345?a=1'], ['a link with a password', 'https://a:b@x.test/r/ABCD2345']]) {
    const v = view(card({ share_url: url }), origin)
    check(label + ' is replaced by the server\'s own link', v !== null && v.share_url === origin + '/r/ABCD2345', v && v.share_url)
  }
  for (const [label, broken] of [
    ['a code of another shape', { code: 'abc' }], ['an amount that is not a sum', { earned_usd: '10 USD' }], ['an offer without an amount', { offer: { valid_days: 1, ends_at: null } }],
    ['a yes with a reason', { cannot_redeem: 'not_new' }], ['a no without a reason', { can_redeem: false }], ['a yes after a code was used', { referred: true }], ['a yes with no offer', { offer: null }],
    ['no capacity', { capacity: undefined }], ['a negative count', { redeemed: -1 }], ['a person with no date', { people: [{ who: null, reward_usd: '1' }] }], ['more than fifty people', { people: Array.from({ length: 51 }, () => ({ at: '2026-01-01T00:00:00Z', who: null, reward_usd: '1' })) }],
  ]) check(label + ' is not a card', view(card(broken), origin) === null)

  answers = world({ 'GET /v1/referral': { status: 200, body: { code: 'ABCD2345', share_url: origin + '/r/ABCD2345' } } })
  const old = await referral()
  check('an older server\'s short answer is an error, not a half card', old.ok === false && old.error === 'invalid_card', JSON.stringify(old))
  answers = world({ 'GET /v1/referral': { status: 403, body: { error: 'forbidden' } } })
  const machine = await referral()
  check('the token of a cloud computer may not read it: the page sends to the web, never « try again »', machine.ok === false && machine.connected === true && machine.error === 'browser', JSON.stringify(machine))
}

console.log('using a code')
{
  writeState(connected())
  const done = { status: 200, body: { ok: true, reward_usd: '5', valid_until: '2027-02-01T00:00:00Z' } }
  answers = { 'POST /v1/referral/redeem': done }
  seen.length = 0
  const ok = await redeem({ code: '  abcd2345 ' })
  check('the code is sent once, in capitals, with the token', ok.ok === true && ok.reward_usd === '5' && ok.valid_until === '2027-02-01T00:00:00Z' && seen.length === 1 && JSON.parse(seen[0].body).code === 'ABCD2345' && seen[0].auth === 'Bearer ' + TOKEN, JSON.stringify([ok, seen]))

  seen.length = 0
  // « Does not expire » only when the server says so (`null`); an end that cannot be read is left out.
  answers = { 'POST /v1/referral/redeem': { status: 200, body: { ok: true, reward_usd: '5', valid_until: null } } }
  const forever = await redeem({ code: 'ABCD2345' })
  answers = { 'POST /v1/referral/redeem': { status: 200, body: { ok: true, reward_usd: '5', valid_until: 'soon' } } }
  const unreadable = await redeem({ code: 'ABCD2345' })
  check('an end is « none » only on the server\'s word, and an unreadable one is not turned into it', forever.ok === true && forever.valid_until === null && unreadable.ok === true && !('valid_until' in unreadable), JSON.stringify([forever, unreadable]))
  seen.length = 0
  const junk = [await redeem({ code: 'abc' }), await redeem({ code: 'ABCD23450' }), await redeem({ code: 'ABCD1345' }), await redeem({}), await redeem(null), await redeem({ code: { toString: 'x' } })]
  check('a text that cannot be a code is refused without a call', junk.every((r) => r.ok === false && r.error === 'invalid_code') && seen.length === 0, JSON.stringify(junk))

  for (const code of pages.REDEEM_REFUSALS) {
    answers = { 'POST /v1/referral/redeem': { status: code === 'busy' ? 503 : 409, body: { error: code, message: 'server words' } } }
    const r = await redeem({ code: 'ABCD2345' })
    check('« ' + code + ' » keeps its code and no server sentence', r.ok === false && r.error === code && JSON.stringify(r).indexOf('server words') < 0, JSON.stringify(r))
  }
  for (const [label, answer] of [['an error nobody knows', { status: 409, body: { error: 'something_new' } }], ['a server error', { status: 500, body: { error: 'internal' } }], ['a 200 that is not « ok »', { status: 200, body: {} }], ['a success without a sum', { status: 200, body: { ok: true } }]]) {
    answers = { 'POST /v1/referral/redeem': answer }
    const r = await redeem({ code: 'ABCD2345' })
    check(label + ' is « we cannot tell »', r.ok === false && r.error === 'unknown', JSON.stringify(r))
  }
  answers = { 'POST /v1/referral/redeem': { status: 403, body: { error: 'session_required' } } }
  const browser = await redeem({ code: 'ABCD2345' })
  check('a server that wants the browser sends the person there', browser.ok === false && browser.error === 'browser', JSON.stringify(browser))
}

api.close()
console.log(failed === 0 ? '\nall passed' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
