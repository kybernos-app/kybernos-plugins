// Signing this computer in with a code sent by e-mail: the host routes (signin-email.mjs).
//   node packages/kybernos-cloud/test-signin-email.mjs
//
// A REAL HTTP server carries the plugin's routes and a fake Kybernos API answers like the server's contract (docs/contract/auth-routes.md,
// ADR 0069). What is proven, and not claimed (the real server is NOT run here):
//  · the calls, in order, with the right bearer: the code mailed, the code typed, this computer's token enrolled, the session ended;
//  · every call to the sign-in library names the server's own origin (the fake refuses one that does not, as the server does);
//  · the state file keeps the device token and nothing else of the sign-in; no answer to the page and no printed line holds the address's code,
//    the session, the second step's challenge or the token;
//  · a second factor: no token before the second code, the challenge sent back exactly as the cookie set it, and a spent challenge starts again;
//  · each refusal of the server is one word the page turns into one sentence, and a failed step stores nothing;
//  · the same code typed twice at once enrols once; a browser pairing that ends while the person signed in by e-mail takes nothing away;
//  · the guard: no Origin 403, a foreign Origin 403, no signed session refused, and none of those reaches the server.
import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

const TOKEN = 'kyd_' + 'd'.repeat(43)
const SESSION = 'sess.' + 's'.repeat(40) + '.signature%3D'
const CHALLENGE = 'chal%2B' + 'c'.repeat(30) + '.sig%3D'
const EMAIL = 'ada@example.test'
const PERSONAL = '11111111-1111-4111-8111-111111111111'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const readBody = (req) => new Promise((resolve) => { let t = ''; req.on('data', (c) => { t += c }); req.on('end', () => resolve(t)) })

// Every request the server received, and the answer each path gives next.
const api = { calls: [], answers: new Map() }
const answer = (path, value) => api.answers.set(path, value)
const defaults = () => {
  api.calls = []
  api.answers = new Map()
  answer('/v1/public/social', { status: 200, body: { providers: [], email_codes: true } })
  answer('/api/auth/email-otp/send-verification-otp', { status: 200, body: { success: true } })
  answer('/api/auth/sign-in/email-otp', { status: 200, headers: { 'set-auth-token': SESSION }, body: { token: 'unsigned', user: { id: 'u-1', createdAt: '2020-01-01T00:00:00.000Z' } } })
  answer('/api/auth/two-factor/verify-totp', { status: 200, headers: { 'set-auth-token': SESSION }, body: {} })
  answer('/api/auth/two-factor/verify-backup-code', { status: 200, headers: { 'set-auth-token': SESSION }, body: {} })
  answer('/v1/device/enroll', { status: 200, body: { status: 'claimed', token: TOKEN, expires_at: '2027-01-01T00:00:00.000Z', token_hash_prefix: 'abcd', user: { id: 'u-1', email: EMAIL, name: 'Ada', plan: 'free' } } })
  answer('/api/auth/sign-out', { status: 200, body: { success: true } })
  answer('/v1/workspaces', { status: 200, body: { workspaces: [{ id: PERSONAL, name: 'Personal', personal: true, role: 'owner' }] } })
}
const apiServer = http.createServer(async (req, res) => {
  const text = await readBody(req)
  const path = new URL(req.url, 'http://x').pathname
  api.calls.push({ method: req.method, path, headers: req.headers, body: text })
  // The real server's rule (contract « in-app subscription » § 8): Node's fetch says `Sec-Fetch-Mode`, and such a call to the sign-in
  // library with no Origin of the API's own is refused before anything is looked at.
  if (path.startsWith('/api/auth/') && req.headers['sec-fetch-mode'] !== undefined && req.headers.origin !== 'http://' + req.headers.host) {
    res.writeHead(403, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ code: 'MISSING_OR_NULL_ORIGIN' }))
    return
  }
  const set = api.answers.get(path)
  const r = typeof set === 'function' ? await set() : (set === undefined ? { status: 404, body: { error: 'not_found' } } : set)
  res.writeHead(r.status, { 'content-type': 'application/json', ...(r.headers || {}) })
  res.end(JSON.stringify(r.body))
})
await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve))

const dir = mkdtempSync(join(tmpdir(), 'kybernos-cloud-signin-'))
const statePath = join(dir, 'kybernos-cloud.json')
process.env.KYBERNOS_CLOUD_API = 'http://127.0.0.1:' + apiServer.address().port
process.env.KYBERNOS_CLOUD_STATE = statePath
process.env.DSH_HOME = dir
process.env.HOME = dir
process.env.KYBERNOS_SERVERS_FILE = join(dir, 'servers.json')
sessionSource.secret = () => SESSION_SECRET

const printed = []
for (const level of ['log', 'error', 'warn']) { const orig = console[level].bind(console); console[level] = (...a) => { printed.push(a.map(String).join(' ')); orig(...a) } }

const routes = new Map()
const webServer = { register: (r) => { routes.set(r.path, r.handler); return () => routes.delete(r.path) } }
const ctx = { get: (name) => (name === 'webServer' ? webServer : undefined), inject: (_l, cb) => cb(ctx), effect: (fn) => { fn() }, on: () => {}, systemPrompt: { context: () => {} }, tools: { register: () => () => {} } }
const mod = await import('./index.js')
mod.MEMORY_TUNING.writeRefreshMs = -1
mod.MEMORY_TUNING.tickMs = 3600000
mod.PROFILE_REFRESH_TUNING.firstMs = 3600000
mod.PROFILE_REFRESH_TUNING.tickMs = 3600000
mod.ROUTE_REPAIR_TUNING.delaysMs = []
mod.apply(ctx)
const { createEmailSignIn, CHALLENGE_TTL_MS, classify } = await import('./signin-email.mjs')

const server = http.createServer((req, res) => {
  const handler = routes.get(new URL(req.url, 'http://x').pathname)
  if (handler === undefined) { res.writeHead(404); res.end('{}'); return }
  Promise.resolve(handler(req, res)).catch(() => { res.writeHead(500); res.end('{}') })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const own = '127.0.0.1:' + port
const origin = 'http://' + own
const browser = () => ({ origin, cookie: sessionCookie(own) })

const send = (path, body, headers = browser(), method = 'POST') => new Promise((resolve) => {
  const payload = method === 'GET' ? '' : JSON.stringify(body === undefined ? {} : body)
  const req = http.request({ host: '127.0.0.1', port, path, method, headers: { host: own, ...headers, 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, (res) => {
    let text = ''
    res.on('data', (c) => { text += c })
    res.on('end', () => { let json = null; try { json = JSON.parse(text) } catch (e) { json = null } resolve({ status: res.statusCode, text, json }) })
  })
  req.on('error', () => resolve({ status: 0, text: '', json: null }))
  req.end(payload)
})
const sendCode = (body = { email: EMAIL, lang: 'fr' }) => send('/kybernos-cloud/signin/code', body)
const verify = (body = { email: EMAIL, code: '482913' }) => send('/kybernos-cloud/signin/verify', body)
const second = (body = { code: '123456' }) => send('/kybernos-cloud/signin/second-factor', body)
const callsTo = (path) => api.calls.filter((c) => c.path === path)
const signedOut = () => { rmSync(statePath, { force: true }); rmSync(statePath + '.bak', { force: true }) }
/** A clean slate: the sign-out of the step before is not awaited by the host, so it is let land first. */
const fresh = async () => { await wait(80); defaults(); signedOut() }
const stored = () => (existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null)
/** What the page and the log must never hold. */
const clean = (text, where) => { for (const [name, secret] of [['token', TOKEN], ['session', SESSION], ['challenge', CHALLENGE], ['code', '482913']]) assert.equal(text.includes(secret), false, where + ' holds the ' + name) }

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

try {
  console.log('What the server offers')
  await fresh()
  let r = await send('/kybernos-cloud/sign-in-options', undefined, { origin }, 'GET')
  assert.deepEqual(r.json, { ok: true, google: false, apple: false, email: true })
  answer('/v1/public/social', { status: 200, body: { providers: [{ id: 'google' }] } })
  r = await send('/kybernos-cloud/sign-in-options', undefined, { origin }, 'GET')
  assert.deepEqual(r.json, { ok: true, google: true, apple: false, email: false })
  ok('the options say whether a code by e-mail is offered')

  console.log('The code is mailed')
  defaults()
  for (const bad of [{}, { email: 'ada' }, { email: 'a b@c.d' }, { email: 'a@' + 'x'.repeat(260) + '.fr' }]) {
    r = await sendCode(bad)
    assert.deepEqual(r.json, { ok: false, error: 'bad_email' })
  }
  assert.equal(api.calls.length, 0, 'a bad address asks the server nothing')
  r = await sendCode({ email: '  ' + EMAIL + '  ', lang: 'fr' })
  assert.deepEqual(r.json, { ok: true, resend_after: 30 })
  let call = callsTo('/api/auth/email-otp/send-verification-otp')[0]
  assert.deepEqual(JSON.parse(call.body), { email: EMAIL, type: 'sign-in' })
  assert.equal(call.headers['accept-language'], 'fr')
  assert.equal(call.headers.authorization, undefined)
  await sendCode({ email: EMAIL, lang: 'fr\r\nx: 1' })
  assert.notEqual(callsTo('/api/auth/email-otp/send-verification-otp')[1].headers['accept-language'], 'fr\r\nx: 1')
  // R22-13: every call made for a page says the page's language, or the server's mails come in English.
  await send('/kybernos-cloud/signin/code', { email: EMAIL }, { ...browser(), 'accept-language': 'fr' })
  assert.equal(callsTo('/api/auth/email-otp/send-verification-otp')[2].headers['accept-language'], 'fr')
  const enPage = send('/kybernos-cloud/signin/code', { email: EMAIL }, { ...browser(), 'accept-language': 'en-US,en;q=0.9' })
  const frPage = send('/kybernos-cloud/signin/code', { email: EMAIL }, { ...browser(), 'accept-language': 'fr' })
  await Promise.all([enPage, frPage])
  assert.deepEqual(callsTo('/api/auth/email-otp/send-verification-otp').slice(3).map((c) => c.headers['accept-language']).sort(), ['en-US', 'fr'], 'two pages at once keep their own language')
  assert.equal(mod.languageOfRequest({ headers: { 'accept-language': '*' } }), null)
  assert.equal(mod.languageOfRequest({ headers: {} }), null)
  answer('/api/auth/email-otp/send-verification-otp', { status: 429, headers: { 'retry-after': '42' }, body: { error: 'rate_limited' } })
  r = await sendCode()
  assert.deepEqual(r.json, { ok: false, error: 'rate_limited', retry_after: 42 })
  ok('the address is trimmed, the language goes with it, a limit says how long to wait')

  console.log('Refusals of the code')
  const refusals = [
    [{ status: 400, body: { code: 'INVALID_OTP' } }, 'wrong_code'],
    [{ status: 400, body: { code: 'OTP_EXPIRED' } }, 'expired'],
    [{ status: 403, body: { code: 'TOO_MANY_ATTEMPTS' } }, 'too_many_tries'],
    [{ status: 429, body: { code: 'CODE_THROTTLED' } }, 'rate_limited'],
    [{ status: 403, body: { code: 'REGISTRATION_CLOSED' } }, 'closed'],
    [{ status: 400, body: { error: 'terms_required', code: 'TERMS_REQUIRED' } }, 'terms_required'],
    [{ status: 429, body: { code: 'ACCOUNT_TEMPORARILY_LOCKED' } }, 'locked'],
    [{ status: 404, body: { error: 'not_found' } }, 'unsupported'],
    [{ status: 500, body: { error: 'internal' } }, 'failed'],
  ]
  for (const [reply, word] of refusals) {
    await fresh()
    answer('/api/auth/sign-in/email-otp', reply)
    r = await verify()
    assert.equal(r.json.ok, false)
    assert.equal(r.json.error, word, JSON.stringify(reply))
    assert.equal(stored(), null)
    assert.equal(callsTo('/v1/device/enroll').length, 0)
  }
  assert.deepEqual(classify({ status: 0 }), { error: 'network' })
  defaults()
  r = await verify({ email: EMAIL, code: '123' })
  assert.deepEqual(r.json, { ok: false, error: 'wrong_code' })
  assert.equal(api.calls.length, 0, 'a short code asks the server nothing')
  ok('each refusal is one word, nothing is stored, no token is asked for')

  console.log('Signing in')
  await fresh()
  r = await verify({ email: EMAIL, code: '482 913' })
  assert.equal(r.json.ok, true)
  assert.equal(r.json.connected, true)
  assert.equal(r.json.new_account, undefined, 'an old account is not announced as new')
  assert.equal(r.json.state.user.email, EMAIL)
  clean(r.text, 'the answer')
  const typed = JSON.parse(callsTo('/api/auth/sign-in/email-otp')[0].body)
  assert.deepEqual(typed, { email: EMAIL, otp: '482913' }, 'accept_terms is sent only when accepted')
  const enroll = callsTo('/v1/device/enroll')[0]
  assert.equal(enroll.headers.authorization, 'Bearer ' + SESSION)
  assert.equal(JSON.parse(enroll.body).client, 'dsh')
  assert.match(JSON.parse(enroll.body).device_label, /^DSH /)
  await wait(80)
  assert.equal(callsTo('/api/auth/sign-out')[0].headers.authorization, 'Bearer ' + SESSION)
  assert.equal(callsTo('/v1/workspaces')[0].headers.authorization, 'Bearer ' + TOKEN)
  assert.equal(stored().token, TOKEN)
  assert.equal(JSON.stringify(stored()).includes(SESSION), false, 'the session is not kept')
  assert.equal(JSON.stringify(stored()).includes('482913'), false)
  ok('code → token of this computer → session ended; only the token is kept')
  api.calls = []
  for (const again of [await verify(), await sendCode(), await second()]) assert.equal(again.json.connected, true)
  assert.equal(api.calls.length, 0)
  ok('already signed in: the page is told, the server is asked nothing')

  await fresh()
  answer('/api/auth/sign-in/email-otp', () => ({ status: 200, headers: { 'set-auth-token': SESSION }, body: { user: { createdAt: new Date().toISOString() } } }))
  r = await verify({ email: EMAIL, code: '482913', accept_terms: true })
  assert.equal(r.json.new_account, true)
  assert.equal(JSON.parse(callsTo('/api/auth/sign-in/email-otp')[0].body).accept_terms, true)
  ok('a new account is said to be new, with the terms accepted')

  await fresh()
  answer('/v1/device/enroll', { status: 401, body: { error: 'reauth_required' } })
  r = await verify()
  assert.deepEqual(r.json, { ok: false, error: 'expired' })
  assert.equal(stored(), null)
  await wait(80)
  assert.equal(callsTo('/api/auth/sign-out').length, 1, 'the session is ended even when the token is refused')
  ok('a refused token stores nothing and still ends the session')

  await fresh()
  answer('/api/auth/sign-in/email-otp', async () => { await wait(120); return { status: 200, headers: { 'set-auth-token': SESSION }, body: {} } })
  const [a, b, c] = await Promise.all([verify(), verify(), verify({ email: EMAIL, code: '000000' })])
  assert.equal(a.json.connected, true)
  assert.equal(b.json.connected, true)
  assert.deepEqual(c.json, { ok: false, error: 'busy' })
  assert.equal(callsTo('/v1/device/enroll').length, 1)
  ok('the same code sent twice at once enrols once')

  console.log('Second factor')
  await fresh()
  const twoStep = { status: 200, headers: { 'set-cookie': ['other=1; Path=/', '__Secure-better-auth.two_factor=' + CHALLENGE + '; Max-Age=600; Path=/; HttpOnly; Secure'] }, body: { twoFactorRedirect: true, twoFactorMethods: ['totp'] } }
  answer('/api/auth/sign-in/email-otp', twoStep)
  r = await second()
  assert.deepEqual(r.json, { ok: false, error: 'start_again' }, 'no second step before the first')
  r = await verify()
  assert.deepEqual(r.json, { ok: true, connected: false, step: 'second_factor' })
  clean(r.text, 'the second step answer')
  assert.equal(stored(), null)
  assert.equal(callsTo('/v1/device/enroll').length, 0)
  answer('/api/auth/two-factor/verify-totp', { status: 401, body: { code: 'INVALID_CODE' } })
  r = await second({ code: '999999' })
  assert.deepEqual(r.json, { ok: false, error: 'wrong_code' })
  answer('/api/auth/two-factor/verify-totp', { status: 200, headers: { 'set-auth-token': SESSION }, body: {} })
  r = await second({ code: '123 456' })
  assert.equal(r.json.connected, true)
  call = callsTo('/api/auth/two-factor/verify-totp')[1]
  assert.equal(call.headers['x-kybernos-two-factor'], CHALLENGE, 'the cookie value, as set')
  assert.equal(call.headers.cookie, undefined)
  assert.deepEqual(JSON.parse(call.body), { code: '123456' })
  assert.equal(stored().token, TOKEN)
  clean(r.text, 'the second factor answer')
  ok('no token before the second code; the challenge goes back as the cookie set it')

  await fresh()
  answer('/api/auth/sign-in/email-otp', twoStep)
  await verify()
  r = await second({ code: 'AbCde-fGhij', backup: true })
  assert.equal(r.json.connected, true)
  assert.deepEqual(JSON.parse(callsTo('/api/auth/two-factor/verify-backup-code')[0].body), { code: 'AbCde-fGhij' })
  ok('a backup code keeps its case and its dash')

  await fresh()
  answer('/api/auth/sign-in/email-otp', twoStep)
  await verify()
  answer('/api/auth/two-factor/verify-totp', { status: 401, body: { code: 'INVALID_TWO_FACTOR_COOKIE' } })
  assert.deepEqual((await second()).json, { ok: false, error: 'start_again' })
  api.calls = []
  assert.deepEqual((await second()).json, { ok: false, error: 'start_again' })
  assert.equal(api.calls.length, 0, 'a spent challenge is forgotten')
  await verify()
  assert.deepEqual((await send('/kybernos-cloud/signin/cancel')).json, { ok: true })
  assert.deepEqual((await second()).json, { ok: false, error: 'start_again' })
  defaults()
  answer('/api/auth/sign-in/email-otp', { status: 200, body: { twoFactorRedirect: true } })
  assert.deepEqual((await verify()).json, { ok: false, error: 'second_factor_unavailable' })
  ok('a spent or cancelled challenge starts again; a missing cookie is said')

  let clock = 1000
  const alone = createEmailSignIn({
    call: async (path) => (path === '/api/auth/sign-in/email-otp' ? { status: 200, body: { twoFactorRedirect: true }, cookies: ['better-auth.two_factor=abc; Path=/'] } : { status: 500, body: {} }),
    adopt: async () => ({ ok: true, connected: true }), connected: () => null, identity: () => ({}), origin: () => 'https://api.example.test', now: () => clock,
  })
  assert.equal((await alone.verify({ email: EMAIL, code: '482913' })).step, 'second_factor')
  clock += CHALLENGE_TTL_MS + 1
  assert.deepEqual(await alone.secondFactor({ code: '123456' }), { ok: false, error: 'start_again' })
  ok('the challenge is ten minutes old at most')

  console.log('Beside a browser pairing')
  await fresh()
  answer('/v1/device/start', { status: 200, body: { device_id: 'd-1', device_secret: 'secret-1', user_code: 'ABCD-EFGH', activation_url: 'http://127.0.0.1/activate', expires_in: 600 } })
  answer('/v1/device/poll', async () => { await wait(200); return { status: 200, body: { status: 'expired' } } })
  await send('/kybernos-cloud/start')
  const polling = send('/kybernos-cloud/poll')
  await wait(40)
  assert.equal((await verify()).json.connected, true)
  await polling
  assert.equal(stored().token, TOKEN, 'the pairing that expired took nothing away')
  ok('a pairing that ends during an e-mail sign-in leaves it signed in')

  console.log('Guard')
  await fresh()
  for (const path of ['/kybernos-cloud/signin/code', '/kybernos-cloud/signin/verify', '/kybernos-cloud/signin/second-factor', '/kybernos-cloud/signin/cancel']) {
    for (const headers of [{}, { origin: 'https://evil.example', cookie: sessionCookie(own) }, { origin }]) {
      r = await send(path, { email: EMAIL, code: '482913' }, headers)
      assert.ok(r.status === 403 || r.status === 401, path + ' ' + JSON.stringify(headers) + ' → ' + r.status)
    }
  }
  assert.equal(api.calls.length, 0)
  assert.equal(stored(), null)
  ok('no origin, a foreign origin or no signed session: refused, the server hears nothing')

  clean(printed.join('\n'), 'the log')
  ok('nothing printed holds the code, the session, the challenge or the token')
  console.log('\n' + pass + ' checks passed')
} finally {
  server.close()
  apiServer.close()
  rmSync(dir, { recursive: true, force: true })
}
process.exit(0)
