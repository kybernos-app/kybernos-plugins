// Integration tests: a real gate in front of a fake DSH, driven over real sockets.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { chmodSync, mkdirSync, mkdtempSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac, randomBytes } from 'node:crypto'
import { loadConfig } from '../core/config.mjs'
import { createGate } from '../core/server.mjs'
import { createLimiter } from '../core/limiter.mjs'
import { pageKey } from '../core/page-link.mjs'
import { signSession } from '../core/session.mjs'

const PASSWORD = 'correct horse battery'
const CHEAP = { N: 1024, r: 8, p: 1 }
const DSH_SECRET = randomBytes(32)

// ── a fake DSH ──
const seen = []
const upstream = http.createServer((req, res) => {
  seen.push({ method: req.method, url: req.url, headers: req.headers })
  const path = String(req.url).split('?')[0]
  if (path === '/echo') {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': ['up=1; Path=/', 'up2=2; Path=/'], connection: 'keep-alive' })
      res.end(JSON.stringify({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') }))
    })
  } else if (path === '/stream') {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: one\n\n')
    setTimeout(() => { res.write('data: two\n\n'); res.end() }, 400)
  } else {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end('<html>DSH index</html>')
  }
})
upstream.on('upgrade', (req, socket) => {
  seen.push({ method: 'UPGRADE', url: req.url, headers: req.headers })
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=\r\n\r\n')
  socket.on('data', (d) => socket.write('echo:' + d))
})
let upstreamPort

// ── helpers ──
async function startGate (extraEnv = {}, deps = {}, port = () => upstreamPort) {
  const home = mkdtempSync(join(tmpdir(), 'kb-gate-srv-'))
  writeFileSync(join(home, '.credentials.yaml'), `client-connection/browser-session:\n  kind: grant\n  payload:\n    version: 1\n    secret: ${DSH_SECRET.toString('base64url')}\n`)
  const config = await loadConfig({
    DSH_HOME: home, KYBERNOS_GATE_PASSWORD: PASSWORD, KYBERNOS_GATE_PORT: '0',
    KYBERNOS_GATE_UPSTREAM: `http://127.0.0.1:${port()}`, ...extraEnv
  }, { hashParams: CHEAP })
  const logs = []
  const gate = createGate(config, { log: (l) => logs.push(l), ...deps })
  const address = await gate.listen()
  return { gate, port: address.port, logs, config }
}

const request = (port, method, path, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }))
  })
  req.on('error', reject)
  if (body !== undefined) req.write(body)
  req.end()
})
const NAV = { accept: 'text/html,application/xhtml+xml' }
const loginBody = (user, password, next) => JSON.stringify({ user, password, next })
const post = (port, body, headers = {}) => request(port, 'POST', '/__gate/login', {
  headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json', ...headers }, body
})
// A plain form post, as a browser sends it with scripts off: urlencoded, to the form's action (which carries `next`).
const postForm = (port, fields, { next, headers = {} } = {}) => request(port, 'POST', '/__gate/login' + (next === undefined ? '' : '?next=' + encodeURIComponent(next)), {
  headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/x-www-form-urlencoded', accept: 'text/html', 'accept-language': 'en-US', ...headers }, body: new URLSearchParams(fields).toString()
})
const cookiePair = (setCookie, name) => (Array.isArray(setCookie) ? setCookie : [setCookie]).map((c) => c.split(';')[0]).find((c) => c.startsWith(name + '='))

async function signedIn (port, extraHeaders = {}) {
  const r = await post(port, loginBody('kybernos', PASSWORD), extraHeaders)
  assert.equal(r.status, 200)
  const cookies = [].concat(r.headers['set-cookie']).map((c) => c.split(';')[0]).join('; ')
  return { cookies, response: r }
}

function rawUpgrade (port, headers = {}, path = '/api') {
  return new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1')
    let buf = ''
    s.on('error', reject)
    s.on('data', (d) => {
      buf += d.toString('latin1')
      if (buf.includes('\r\n\r\n')) { s.removeAllListeners('data'); resolve({ status: Number(buf.split(' ')[1]), socket: s, head: buf }) }
    })
    const lines = [`GET ${path} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13', 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`), '', '']
    s.write(lines.join('\r\n'))
  })
}

before(async () => { await new Promise((r) => upstream.listen(0, '127.0.0.1', r)); upstreamPort = upstream.address().port })
after(async () => { upstream.closeAllConnections?.(); await new Promise((r) => upstream.close(r)) })

// ── tests ──
test('a visitor without a session is sent to the sign-in page and DSH is never contacted', async () => {
  const { gate, port } = await startGate()
  const before = seen.length
  const nav = await request(port, 'GET', '/settings/models?token=SECRET', { headers: NAV })
  assert.equal(nav.status, 303)
  assert.equal(nav.headers.location, '/__gate/login?next=%2Fsettings%2Fmodels', 'the query string (a token, maybe) is dropped')
  const api = await request(port, 'GET', '/api/state', { headers: { accept: 'application/json' } })
  assert.equal(api.status, 401)
  assert.deepEqual(JSON.parse(api.text), { error: 'unauthorized' })
  const post401 = await request(port, 'POST', '/anything', { headers: { 'content-type': 'application/json' }, body: '{}' })
  assert.equal(post401.status, 401)
  assert.equal(seen.length, before, 'nothing reached the upstream')
  await gate.close()
})

test('the sign-in page reads in French or English with scripts off, and is locked down', async () => {
  const { gate, port } = await startGate()
  const fr = await request(port, 'GET', '/__gate/login', { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } })
  assert.equal(fr.status, 200)
  for (const text of ['Accès protégé', 'Identifiant', 'Mot de passe', 'Se connecter', 'connecté 30 jours']) assert.ok(fr.text.includes(text), text)
  const en = await request(port, 'GET', '/__gate/login', { headers: { 'accept-language': 'en-US' } })
  for (const text of ['Protected access', 'Username', 'Password', 'Sign in', 'signed in for 30 days']) assert.ok(en.text.includes(text), text)
  const nonce = /<script nonce="([^"]+)"/.exec(fr.text)[1]
  assert.ok(fr.headers['content-security-policy'].includes(`script-src 'nonce-${nonce}'`))
  assert.match(fr.headers['content-security-policy'], /frame-ancestors 'none'/)
  assert.equal(fr.headers['x-frame-options'], 'DENY')
  assert.equal(fr.headers['cache-control'], 'no-store')
  assert.ok(!fr.text.includes(PASSWORD))
  await gate.close()
})

test('the sign-in page speaks to one person (« tu »), and says « 1 day », never « 1 days »', async () => {
  const { renderLogin } = await import('../core/page.mjs')
  const fr = renderLogin({ lang: 'fr', nonce: 'n', next: '/', sessionDays: 1 })
  const en = renderLogin({ lang: 'en', nonce: 'n', next: '/', sessionDays: 1 })
  assert.ok(fr.includes('connecté 1 jour.') && !fr.includes('1 jours'), 'French singular')
  assert.ok(en.includes('signed in for 1 day.') && !en.includes('1 days'), 'English singular')
  assert.ok(renderLogin({ lang: 'fr', nonce: 'n', next: '/', sessionDays: 7 }).includes('connecté 7 jours.'))
  assert.ok(!/Saisissez|Patientez|Réessayez|pour vous|vos identifiants/.test(fr), 'the French register is « tu »')
  assert.ok(renderLogin({ lang: 'de', nonce: 'n', next: '/', sessionDays: 30 }).includes('Protected access'), 'any other language reads English')
})

test('the next parameter cannot send the user to another site', async () => {
  const { gate, port } = await startGate()
  const page = await request(port, 'GET', '/__gate/login?next=' + encodeURIComponent('https://evil.example/x'), { headers: NAV })
  assert.ok(page.text.includes('"next":"/"'), 'sanitised in the page')
  const r = await post(port, loginBody('kybernos', PASSWORD, '//evil.example'))
  assert.equal(JSON.parse(r.text).next, '/')
  const ok = await post(port, loginBody('kybernos', PASSWORD, '/settings/models'))
  assert.equal(JSON.parse(ok.text).next, '/settings/models')
  await gate.close()
})

test('a wrong login says how many tries are left and a good one sets both cookies', async () => {
  const { gate, port, logs } = await startGate()
  const bad = await post(port, loginBody('kybernos', 'nope nope nope'))
  assert.equal(bad.status, 401)
  assert.deepEqual(JSON.parse(bad.text), { ok: false, error: 'invalid', triesLeft: 4 })
  const wrongUser = await post(port, loginBody('someone', PASSWORD))
  assert.equal(wrongUser.status, 401, 'the right password with the wrong user is refused')
  assert.deepEqual(JSON.parse(wrongUser.text), { ok: false, error: 'invalid', triesLeft: 3 }, 'same answer: it does not tell which one was wrong')
  const good = await post(port, loginBody('kybernos', PASSWORD))
  assert.equal(good.status, 200)
  const cookies = [].concat(good.headers['set-cookie'])
  assert.equal(cookies.length, 2)
  const gateCookie = cookies.find((c) => c.startsWith('kybernos_gate='))
  assert.match(gateCookie, /HttpOnly/)
  assert.match(gateCookie, /SameSite=Strict/)
  assert.match(gateCookie, /Max-Age=2592000/)
  assert.doesNotMatch(gateCookie, /Secure/, 'plain http: no Secure flag')
  assert.ok(cookies.some((c) => c.startsWith('dsh-auth-') && /HttpOnly; SameSite=Strict/.test(c)), 'DSH session cookie')
  assert.ok(logs.every((l) => !l.includes(PASSWORD)), 'the password is never logged')
  await gate.close()
})

// ── L2-06: the sign-in has a path without JavaScript ──
test('a plain form post signs in without any script: a redirect to where the person was going, both cookies set', async () => {
  const { gate, port, logs } = await startGate()
  const ok = await postForm(port, { username: 'kybernos', password: PASSWORD }, { next: '/settings/models' })
  assert.equal(ok.status, 303, 'a redirect, not the JSON the browser would print raw')
  assert.equal(ok.headers.location, '/settings/models')
  const cookies = [].concat(ok.headers['set-cookie'])
  assert.equal(cookies.length, 2)
  assert.ok(cookies.some((c) => c.startsWith('kybernos_gate=') && /HttpOnly/.test(c) && /SameSite=Strict/.test(c)))
  assert.ok(cookies.some((c) => c.startsWith('dsh-auth-')), 'one sign-in: DSH\'s cookie too')
  const jar = cookies.map((c) => c.split(';')[0]).join('; ')
  assert.equal((await request(port, 'GET', '/', { headers: { ...NAV, cookie: jar } })).status, 200, 'the cookie opens DSH')
  // `user` works as well as `username`, and a missing next means the home page.
  const alt = await postForm(port, { user: 'kybernos', password: PASSWORD })
  assert.equal(alt.status, 303)
  assert.equal(alt.headers.location, '/')
  assert.ok(logs.every((l) => !l.includes(PASSWORD)))
  await gate.close()
})

test('a form post trims the user name like the page does, and a next with a character above latin-1 still signs in', async () => {
  const { gate, port } = await startGate()
  // A phone keyboard often appends a space to the user name: the script trims it, so does the plain form (it used to burn a try and say "wrong").
  const spaced = await postForm(port, { username: ' kybernos ', password: PASSWORD }, { next: '/ok' })
  assert.equal(spaced.status, 303, 'the trimmed name is the right name: ' + spaced.status)
  assert.ok([].concat(spaced.headers['set-cookie'] || []).some((c) => c.startsWith('kybernos_gate=')), 'and it set the cookie')
  // A hand-written next with a euro sign: a Location header must be latin-1, it used to throw after the limiter had counted a success (500, no cookie).
  const euro = await postForm(port, { username: 'kybernos', password: PASSWORD }, { next: '/€' })
  assert.equal(euro.status, 303, 'a redirect, not a 500: ' + euro.status)
  assert.equal(euro.headers.location, '/%E2%82%AC', 'sent percent-encoded')
  assert.ok([].concat(euro.headers['set-cookie'] || []).some((c) => c.startsWith('kybernos_gate=')), 'with its cookie')
  await gate.close()
})

test('a plain form post cannot send the person to another site, and still needs this site as its origin', async () => {
  const { gate, port } = await startGate()
  for (const next of ['https://evil.example/x', '//evil.example', '/\\evil.example']) {
    const r = await postForm(port, { username: 'kybernos', password: PASSWORD }, { next })
    assert.equal(r.status, 303)
    assert.equal(r.headers.location, '/', next)
  }
  const noOrigin = await request(port, 'POST', '/__gate/login', { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'username=kybernos&password=' + encodeURIComponent(PASSWORD) })
  assert.equal(noOrigin.status, 403)
  const foreign = await postForm(port, { username: 'kybernos', password: PASSWORD }, { headers: { origin: 'https://evil.example' } })
  assert.equal(foreign.status, 403)
  assert.ok(!foreign.headers['set-cookie'])
  const cross = await postForm(port, { username: 'kybernos', password: PASSWORD }, { headers: { 'sec-fetch-site': 'cross-site' } })
  assert.equal(cross.status, 403)
  await gate.close()
})

test('a wrong password on a plain form post gives the sign-in page with the reason, not JSON', async () => {
  const { gate, port } = await startGate()
  const bad = await postForm(port, { username: 'kybernos', password: 'nope nope nope' }, { next: '/settings' })
  assert.equal(bad.status, 401)
  assert.match(bad.headers['content-type'], /^text\/html/)
  assert.ok(!bad.text.trimStart().startsWith('{'), 'no raw JSON')
  assert.ok(bad.text.includes('Wrong username or password. 4 attempts left.'), 'the reason, in the page\'s language')
  assert.ok(bad.text.includes('value="kybernos"'), 'the user name that was typed is kept')
  assert.ok(!bad.text.includes('nope nope nope'), 'the password never comes back')
  assert.ok(bad.text.includes('action="/__gate/login?next=%2Fsettings"'), 'where the person was going is kept')
  assert.ok(!bad.headers['set-cookie'])
  assert.match(bad.headers['content-security-policy'], /script-src 'nonce-/)
  const fr = await postForm(port, { username: 'kybernos', password: 'nope nope nope' }, { headers: { 'accept-language': 'fr-FR,fr;q=0.9' } })
  assert.ok(fr.text.includes('Identifiant ou mot de passe incorrect. 3 essais restants.'))
  await gate.close()
})

test('an empty form post is told so and does not use up one of the tries', async () => {
  const { gate, port } = await startGate()
  const empty = await postForm(port, { username: '', password: '' })
  assert.equal(empty.status, 400)
  assert.ok(empty.text.includes('Enter the username and the password.'))
  const half = await postForm(port, { username: 'kybernos', password: '' })
  assert.equal(half.status, 400)
  assert.ok(half.text.includes('value="kybernos"'))
  const bad = await postForm(port, { username: 'kybernos', password: 'nope nope nope' })
  assert.ok(bad.text.includes('4 attempts left'), 'the two empty posts were not counted')
  assert.equal((await postForm(port, {})).status, 400, 'no fields at all')
  await gate.close()
})

test('five wrong form posts lock the client, and the page says for how long', async () => {
  const { gate, port } = await startGate()
  let last
  for (let i = 0; i < 5; i++) last = await postForm(port, { username: 'kybernos', password: 'wrong wrong ' + i })
  assert.equal(last.status, 429)
  assert.equal(last.headers['retry-after'], '45')
  assert.match(last.headers['content-type'], /^text\/html/)
  assert.ok(last.text.includes('<b>0:45</b>'), 'the wait is written in the page')
  const right = await postForm(port, { username: 'kybernos', password: PASSWORD })
  assert.equal(right.status, 429, 'locked means locked, for a form as for the script')
  assert.ok(!right.headers['set-cookie'])
  await gate.close()
})

test('the sign-in page keeps its own address in the referrer, so the browser can send its Origin with the form', async () => {
  const { gate, port } = await startGate()
  const page = await request(port, 'GET', '/__gate/login?next=%2Fsettings', { headers: NAV })
  assert.equal(page.headers['referrer-policy'], 'same-origin', 'no-referrer makes browsers post `Origin: null`, which the gate refuses')
  assert.ok(page.text.includes('action="/__gate/login?next=%2Fsettings"'))
  assert.ok(page.text.includes('method="post"'))
  await gate.close()
})

test('the starting page reloads by itself even without a script', async () => {
  const { renderStarting } = await import('../core/page.mjs')
  for (const lang of ['fr', 'en']) assert.ok(renderStarting({ lang, nonce: 'n' }).includes('<meta http-equiv="refresh" content="3">'), lang)
})

test('after signing in, requests reach DSH with the gate cookie removed and the Host kept', async () => {
  const { gate, port } = await startGate()
  const { cookies } = await signedIn(port)
  const html = await request(port, 'GET', '/', { headers: { ...NAV, cookie: cookies } })
  assert.equal(html.status, 200)
  assert.ok(html.text.includes('DSH index'))
  const echo = await request(port, 'POST', '/echo?a=1', { headers: { cookie: cookies + '; other=keep', 'content-type': 'text/plain', host: 'dsh.example.com' }, body: 'hello body' })
  const got = JSON.parse(echo.text)
  assert.equal(got.method, 'POST')
  assert.equal(got.url, '/echo?a=1')
  assert.equal(got.body, 'hello body')
  assert.equal(got.headers.host, 'dsh.example.com', 'DSH checks the Host it is given')
  assert.ok(!/kybernos_gate/.test(got.headers.cookie), 'the gate cookie never reaches DSH')
  assert.ok(/dsh-auth-/.test(got.headers.cookie) && /other=keep/.test(got.headers.cookie), 'everything else is forwarded')
  assert.deepEqual([].concat(echo.headers['set-cookie']), ['up=1; Path=/', 'up2=2; Path=/'], 'several Set-Cookie headers survive')
  await gate.close()
})

test('the DSH cookie is bound to the host the browser used', async () => {
  const { gate, port } = await startGate()
  const r = await post(port, loginBody('kybernos', PASSWORD), { host: 'Hosted.Example.com', origin: 'http://hosted.example.com' })
  const { createHash } = await import('node:crypto')
  const want = 'dsh-auth-' + createHash('sha256').update('hosted.example.com').digest('base64url')
  assert.ok([].concat(r.headers['set-cookie']).some((c) => c.startsWith(want + '=')))
  await gate.close()
})

test('a session cookie from another secret, or a mangled one, opens nothing', async () => {
  const a = await startGate({ KYBERNOS_GATE_SECRET: 'a'.repeat(40) })
  const b = await startGate({ KYBERNOS_GATE_SECRET: 'b'.repeat(40) })
  const { cookies } = await signedIn(a.port)
  const gateCookie = cookies.split('; ').find((c) => c.startsWith('kybernos_gate='))
  assert.equal((await request(b.port, 'GET', '/', { headers: { ...NAV, cookie: gateCookie } })).status, 303)
  assert.equal((await request(a.port, 'GET', '/', { headers: { ...NAV, cookie: gateCookie.slice(0, -3) + 'xyz' } })).status, 303)
  assert.equal((await request(a.port, 'GET', '/', { headers: { ...NAV, cookie: gateCookie } })).status, 200)
  await a.gate.close(); await b.gate.close()
})

test('a login must come from this site, as JSON', async () => {
  const { gate, port } = await startGate()
  const body = loginBody('kybernos', PASSWORD)
  const send = (headers) => request(port, 'POST', '/__gate/login', { headers, body })
  assert.equal((await send({ 'content-type': 'application/json' })).status, 403, 'no Origin')
  assert.equal((await send({ 'content-type': 'application/json', origin: 'https://evil.example' })).status, 403, 'foreign Origin')
  assert.equal((await send({ 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await send({ 'content-type': 'text/plain', origin: `http://127.0.0.1:${port}` })).status, 415)
  assert.equal((await request(port, 'POST', '/__gate/login', { headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: '{not json' })).status, 400)
  assert.equal((await request(port, 'POST', '/__gate/login', { headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: JSON.stringify({ user: 1, password: 2 }) })).status, 400)
  assert.equal((await request(port, 'POST', '/__gate/login', { headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: 'x'.repeat(10000) }).catch(() => ({ status: 0 }))).status === 200, false, 'an oversized body does not log anyone in')
  const dotted = await request(port, 'GET', '/__gate/../secret', { headers: NAV })
  assert.equal(dotted.status, 303, 'a dotted path is normalised to /secret, which needs a session: not a back door')
  assert.equal(dotted.headers.location, '/__gate/login?next=%2Fsecret')
  await gate.close()
})

test('five wrong tries lock the client, even for the right password, and say for how long', async () => {
  const { gate, port } = await startGate()
  let last
  for (let i = 0; i < 5; i++) last = await post(port, loginBody('kybernos', 'wrong wrong ' + i))
  assert.equal(last.status, 429)
  assert.equal(JSON.parse(last.text).error, 'locked')
  assert.equal(last.headers['retry-after'], '45')
  const right = await post(port, loginBody('kybernos', PASSWORD))
  assert.equal(right.status, 429, 'locked means locked')
  assert.ok(!right.headers['set-cookie'])
  await gate.close()
})

test('behind a trusted proxy the client is the last X-Forwarded-For address, and a forged first one changes nothing', async () => {
  const { gate, port } = await startGate({ KYBERNOS_GATE_TRUST_PROXY: '1' })
  let last
  for (let i = 0; i < 5; i++) last = await post(port, loginBody('kybernos', 'wrong wrong ' + i), { 'x-forwarded-for': `10.9.9.${i}, 203.0.113.7` })
  assert.equal(last.status, 429, 'rotating the first address does not reset the count')
  const other = await post(port, loginBody('kybernos', PASSWORD), { 'x-forwarded-for': '203.0.113.99' })
  assert.equal(other.status, 200, 'a different client is not locked')
  await gate.close()
})

test('without a trusted proxy the forwarded headers are ignored', async () => {
  const { gate, port } = await startGate()
  let last
  for (let i = 0; i < 5; i++) last = await post(port, loginBody('kybernos', 'wrong wrong ' + i), { 'x-forwarded-for': `10.0.0.${i}`, 'x-forwarded-proto': 'https' })
  assert.equal(last.status, 429, 'all five came from the same socket address')
  await gate.close()
})

test('Secure is set only when the proxy says https and is trusted', async () => {
  const trusted = await startGate({ KYBERNOS_GATE_TRUST_PROXY: '1' })
  const a = await post(trusted.port, loginBody('kybernos', PASSWORD), { 'x-forwarded-proto': 'https', 'x-forwarded-host': `127.0.0.1:${trusted.port}` })
  assert.ok([].concat(a.headers['set-cookie']).every((c) => /; Secure$/.test(c)))
  const plain = await startGate()
  const b = await post(plain.port, loginBody('kybernos', PASSWORD), { 'x-forwarded-proto': 'https' })
  assert.ok([].concat(b.headers['set-cookie']).every((c) => !/Secure/.test(c)), 'an untrusted header cannot flip the flag')
  await trusted.gate.close(); await plain.gate.close()
})

test('over HTTPS the gate cookie is __Host- prefixed, the old name is deleted and never read', async () => {
  const { gate, port, config } = await startGate({ KYBERNOS_GATE_TRUST_PROXY: '1' })
  const https = { 'x-forwarded-proto': 'https', 'x-forwarded-host': `127.0.0.1:${port}` }
  const r = await post(port, loginBody('kybernos', PASSWORD), https)
  assert.equal(r.status, 200)
  const set = [].concat(r.headers['set-cookie'])
  const host = set.find((c) => c.startsWith('__Host-kybernos_gate='))
  assert.ok(host, 'the __Host- cookie is set')
  assert.match(host, /; Path=\/; HttpOnly; SameSite=Strict; Secure$/)
  assert.doesNotMatch(host, /Domain/i)
  assert.ok(set.some((c) => /^kybernos_gate=; Max-Age=0;/.test(c)), 'the cookie of the old name is deleted')
  assert.ok(!set.some((c) => /^kybernos_gate=[^;]/.test(c)), 'and no new one of the old name is handed out')
  const real = cookiePair(set, '__Host-kybernos_gate')
  const dsh = set.map((c) => c.split(';')[0]).find((c) => c.startsWith('dsh-auth-'))
  // A valid session of the old name (one signed in before the prefix, or one a sibling host tossed) opens nothing over HTTPS:
  // the person is sent to sign in again, never locked out.
  const old = 'kybernos_gate=' + signSession(config.secret, { ttlMs: 60000 })
  const migrated = await request(port, 'GET', '/', { headers: { ...NAV, ...https, cookie: old } })
  assert.equal(migrated.status, 303)
  assert.ok(migrated.headers.location.startsWith('/__gate/login'))
  assert.equal((await request(port, 'GET', '/', { headers: { ...NAV, ...https, cookie: real } })).status, 200)
  // Over plain HTTP the __Host- cookie is not the one read (the prefix is impossible there).
  assert.equal((await request(port, 'GET', '/', { headers: { ...NAV, cookie: real } })).status, 303)
  // Hostile: a tossed cookie of the old name beside the real one, in either order. The real one decides, and neither reaches DSH.
  const tossed = 'kybernos_gate=v1.forged.forged'
  for (const jar of [`${tossed}; ${real}; ${dsh}`, `${real}; ${tossed}; ${dsh}`]) {
    const echo = await request(port, 'POST', '/echo', { headers: { ...https, cookie: jar, 'content-type': 'text/plain' }, body: 'x' })
    assert.equal(echo.status, 200)
    const got = JSON.parse(echo.text)
    assert.ok(!/kybernos_gate/.test(got.headers.cookie), 'no gate cookie of either name reaches DSH')
    assert.ok(/dsh-auth-/.test(got.headers.cookie))
  }
  // A tossed cookie alone, even a validly signed one of the old name, does not sign anyone in.
  assert.equal((await request(port, 'GET', '/', { headers: { ...NAV, ...https, cookie: `${old}; ${dsh}` } })).status, 303)
  // Logout deletes both names.
  const out = await request(port, 'POST', '/__gate/logout', { headers: { ...https, origin: `https://127.0.0.1:${port}`, cookie: real } })
  assert.equal(out.status, 200)
  const cleared = [].concat(out.headers['set-cookie'])
  assert.ok(cleared.some((c) => /^__Host-kybernos_gate=; Max-Age=0; Path=\/; HttpOnly; SameSite=Strict; Secure$/.test(c)))
  assert.ok(cleared.some((c) => /^kybernos_gate=; Max-Age=0;/.test(c)))
  await gate.close()
})

test('behind a proxy the Origin is checked against the public host it forwards', async () => {
  const { gate, port } = await startGate({ KYBERNOS_GATE_TRUST_PROXY: '1' })
  const ok = await post(port, loginBody('kybernos', PASSWORD), { origin: 'https://dsh.example.com', 'x-forwarded-host': 'dsh.example.com', 'x-forwarded-proto': 'https' })
  assert.equal(ok.status, 200)
  const bad = await post(port, loginBody('kybernos', PASSWORD), { origin: 'https://evil.example', 'x-forwarded-host': 'dsh.example.com' })
  assert.equal(bad.status, 403)
  await gate.close()
})

test('a WebSocket upgrade needs a session, then tunnels bytes both ways', async () => {
  const { gate, port } = await startGate()
  const refused = await rawUpgrade(port)
  assert.equal(refused.status, 401)
  refused.socket.destroy()
  const { cookies } = await signedIn(port)
  const before = seen.length
  const up = await rawUpgrade(port, { Cookie: cookies })
  assert.equal(up.status, 101)
  assert.ok(/sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/i.test(up.head))
  const echoed = await new Promise((resolve) => { up.socket.once('data', (d) => resolve(d.toString())); up.socket.write('ping') })
  assert.equal(echoed, 'echo:ping')
  up.socket.destroy()
  const forwarded = seen.slice(before).find((s) => s.method === 'UPGRADE')
  assert.ok(!/kybernos_gate/.test(forwarded.headers.cookie ?? ''), 'the gate cookie is stripped on upgrades too')
  const gatePath = await rawUpgrade(port, { Cookie: cookies }, '/__gate/login')
  assert.equal(gatePath.status, 404, 'the gate prefix is never proxied')
  gatePath.socket.destroy()
  await gate.close()
})

test('a sibling host of the same site cannot change anything or open a WebSocket with our cookie', async () => {
  const { gate, port } = await startGate()
  const { cookies } = await signedIn(port)
  const ours = `http://127.0.0.1:${port}`
  const write = (headers) => request(port, 'POST', '/echo', { headers: { cookie: cookies, 'content-type': 'text/plain', ...headers }, body: 'x' })
  const before = seen.length
  for (const headers of [
    { origin: 'https://neighbour.kybernos.dev', 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'same-site' },
    { 'sec-fetch-site': 'cross-site' },
    { origin: 'https://neighbour.kybernos.dev' },
    { origin: 'null' },
    { origin: 'not a url' }
  ]) {
    const r = await write(headers)
    assert.equal(r.status, 403, JSON.stringify(headers))
    assert.deepEqual(JSON.parse(r.text), { error: 'origin' })
  }
  assert.equal(seen.slice(before).filter((s) => s.url === '/echo').length, 0, 'nothing refused reached DSH')
  assert.equal((await write({ origin: ours, 'sec-fetch-site': 'same-origin' })).status, 200, 'our own page writes')
  assert.equal((await write({})).status, 200, 'a client that is not a browser sends neither header')
  const read = await request(port, 'GET', '/echo', { headers: { cookie: cookies, 'sec-fetch-site': 'same-site', origin: 'https://neighbour.kybernos.dev' } })
  assert.equal(read.status, 200, 'a read is not refused: the browser does not let the neighbour see the answer')
  const ws = await rawUpgrade(port, { Cookie: cookies, Origin: 'https://neighbour.kybernos.dev' })
  assert.equal(ws.status, 403)
  ws.socket.destroy()
  const wsSite = await rawUpgrade(port, { Cookie: cookies, 'Sec-Fetch-Site': 'same-site' })
  assert.equal(wsSite.status, 403)
  wsSite.socket.destroy()
  const wsOurs = await rawUpgrade(port, { Cookie: cookies, Origin: ours })
  assert.equal(wsOurs.status, 101)
  wsOurs.socket.destroy()
  await gate.close()
})

test('server-sent events are streamed, not buffered', async () => {
  const { gate, port } = await startGate()
  const { cookies } = await signedIn(port)
  const firstAt = await new Promise((resolve, reject) => {
    const started = Date.now()
    http.get({ host: '127.0.0.1', port, path: '/stream', headers: { cookie: cookies } }, (res) => {
      res.once('data', () => { resolve(Date.now() - started); res.destroy() })
    }).on('error', reject)
  })
  assert.ok(firstAt < 300, `first event after ${firstAt} ms: it must not wait for the end of the stream (400 ms)`)
  await gate.close()
})

test('when DSH is down a signed-in user sees the starting page, an API call gets a 502', async () => {
  const dead = net.createServer().listen(0, '127.0.0.1')
  await new Promise((r) => dead.once('listening', r))
  const deadPort = dead.address().port
  await new Promise((r) => dead.close(r))
  const { gate, port } = await startGate({}, {}, () => deadPort)
  const { cookies } = await signedIn(port)
  const page = await request(port, 'GET', '/', { headers: { ...NAV, cookie: cookies } })
  assert.equal(page.status, 503)
  assert.equal(page.headers['retry-after'], '3')
  assert.ok(page.text.includes('Kybernos is starting'))
  const api = await request(port, 'GET', '/api/x', { headers: { cookie: cookies, accept: 'application/json' } })
  assert.equal(api.status, 502)
  await gate.close()
})

test('logout clears both cookies and needs the same origin', async () => {
  const { gate, port } = await startGate()
  const { cookies } = await signedIn(port)
  assert.equal((await request(port, 'POST', '/__gate/logout', { headers: { cookie: cookies } })).status, 403)
  const out = await request(port, 'POST', '/__gate/logout', { headers: { cookie: cookies, origin: `http://127.0.0.1:${port}`, host: `127.0.0.1:${port}` } })
  assert.equal(out.status, 200)
  const cleared = [].concat(out.headers['set-cookie'])
  assert.equal(cleared.length, 2)
  assert.ok(cleared.every((c) => /Max-Age=0/.test(c)))
  assert.equal((await request(port, 'GET', '/__gate/logout')).status, 405)
  await gate.close()
})

test('health answers without a session, unknown gate paths are 404, and a signed-in user is not kept on the login page', async () => {
  const { gate, port } = await startGate()
  assert.equal((await request(port, 'GET', '/__gate/health')).text, 'ok')
  assert.equal((await request(port, 'GET', '/__gate/nope')).status, 404)
  const { cookies } = await signedIn(port)
  const again = await request(port, 'GET', '/__gate/login?next=%2Fsettings', { headers: { ...NAV, cookie: cookies } })
  assert.equal(again.status, 303)
  assert.equal(again.headers.location, '/settings')
  await gate.close()
})

test('a flood of simultaneous guesses from one client is serialised, not run in parallel', async () => {
  const limiter = createLimiter()
  const { gate, port } = await startGate({}, { limiter })
  const results = await Promise.all(Array.from({ length: 12 }, (_, i) => post(port, loginBody('kybernos', 'guess guess ' + i))))
  const statuses = results.map((r) => r.status)
  assert.ok(statuses.filter((s) => s === 401).length <= 5, 'at most the tries before the lock were evaluated: ' + statuses.join())
  assert.ok(statuses.some((s) => s === 429))
  await gate.close()
})

// ── the way into a cloud computer: a link the platform made ──
// One stand-in for the platform per test, closed with its gate: nothing is left listening for the next test or for the end of the file.
const GOOD = 'good-ticket-good-ticket-good-ticket-xx'
const BUSY = 'busy-ticket-busy-ticket-busy-ticket-x'
async function startTicketGate (extra = {}) {
  const platform = []
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      let ticket = ''
      try { ticket = JSON.parse(Buffer.concat(chunks).toString('utf8')).ticket } catch (e) { /* not json */ }
      platform.push({ url: req.url, auth: req.headers.authorization, ticket })
      const good = ticket === GOOD && platform.filter((p) => p.ticket === ticket).length === 1
      res.writeHead(ticket === BUSY ? 503 : good ? 200 : 410, { 'content-type': 'application/json', connection: 'close' })
      res.end(JSON.stringify(good ? { ok: true } : { error: 'ticket_invalid' }))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const url = `http://127.0.0.1:${server.address().port}/v1/computer/tickets/redeem`
  const started = await startGate({ KYBERNOS_GATE_TICKET_URL: url, KYBERNOS_GATE_TICKET_TOKEN: 'kyd_the-computers-own-token', ...extra })
  const close = async () => {
    await started.gate.close()
    server.closeAllConnections?.()
    await new Promise((r) => server.close(() => r()))
  }
  return { ...started, platform, close, platformPort: server.address().port }
}
const noPassword = { KYBERNOS_GATE_PASSWORD: '' }

test('a gate with a ticket service and no password signs a browser in with a good link, once, and has no password sign-in', async () => {
  const { port, platform, close, platformPort } = await startTicketGate(noPassword)
  try {
    const ok = await request(port, 'GET', '/__gate/ticket?t=' + GOOD, { headers: NAV })
    assert.equal(ok.status, 200)
    assert.match(ok.text, /location\.replace\("\/"\)/)
    assert.match(ok.headers['content-security-policy'], /nonce-/)
    const cookies = [].concat(ok.headers['set-cookie']).map((c) => c.split(';')[0]).join('; ')
    assert.ok(cookies.startsWith('kybernos_gate='))
    // The platform was asked with the computer's own token, and given the link.
    assert.equal(platform[0].auth, 'Bearer kyd_the-computers-own-token')
    assert.equal(platform[0].ticket, GOOD)
    // The cookie is the session: DSH is reached with it.
    const page = await request(port, 'GET', '/', { headers: { ...NAV, cookie: cookies } })
    assert.equal(page.status, 200)
    assert.match(page.text, /DSH index/)
    // The same link again is refused: the platform spent it.
    const again = await request(port, 'GET', '/__gate/ticket?t=' + GOOD, { headers: NAV })
    assert.equal(again.status, 403)
    assert.equal(again.headers['set-cookie'], undefined)
    // No password sign-in exists, and a visitor with no session is sent to the platform's opening page (beside the ticket service), which
    // signs them in there and comes back with a new link; never to a form of this computer.
    assert.equal((await post(port, loginBody('kybernos', PASSWORD))).status, 403)
    for (const path of ['/', '/some/page?token=x', '/__gate/login']) {
      const r = await request(port, 'GET', path, { headers: NAV })
      assert.equal(r.status, 303, path)
      assert.equal(r.headers.location, `http://127.0.0.1:${platformPort}/opening`, path)
    }
  } finally { await close() }
})

test('a link that is not shaped like one never reaches the platform', async () => {
  const { port, platform, close } = await startTicketGate(noPassword)
  try {
    for (const t of ['', 'x', 'a b', '<script>']) {
      const r = await request(port, 'GET', '/__gate/ticket?t=' + encodeURIComponent(t), { headers: NAV })
      assert.equal(r.status, 403, JSON.stringify(t))
    }
    assert.equal(platform.length, 0)
  } finally { await close() }
})

test('a busy platform is not a refusal: the link is not counted against the visitor and nothing is signed in', async () => {
  const { port, close } = await startTicketGate(noPassword)
  try {
    const busy = await request(port, 'GET', '/__gate/ticket?t=' + BUSY, { headers: NAV })
    assert.equal(busy.status, 503)
    assert.ok(busy.headers['retry-after'])
    assert.equal(busy.headers['set-cookie'], undefined)
  } finally { await close() }
})

test('a password and a ticket service can both be on, and half a ticket configuration is refused at start', async () => {
  const { port, close } = await startTicketGate()
  try {
    assert.equal((await post(port, loginBody('kybernos', PASSWORD))).status, 200)
    assert.equal((await request(port, 'GET', '/__gate/ticket?t=' + GOOD, { headers: NAV })).status, 200)
  } finally { await close() }
  const { gate, port: p2 } = await startGate()
  assert.equal((await request(p2, 'GET', '/__gate/ticket?t=' + GOOD)).status, 404)
  await gate.close()
  const home = mkdtempSync(join(tmpdir(), 'kb-gate-cfg-'))
  await assert.rejects(() => loadConfig({ KYBERNOS_GATE_TICKET_URL: 'https://api.example.com/x', DSH_HOME: home }), /both KYBERNOS_GATE_TICKET_URL and KYBERNOS_GATE_TICKET_TOKEN/)
  await assert.rejects(() => loadConfig({ KYBERNOS_GATE_TICKET_URL: 'http://api.example.com/x', KYBERNOS_GATE_TICKET_TOKEN: 'kyd_x', DSH_HOME: home }), /must be https/)
})

// ── who may still use it (acceptance pass of 2026-12-22, SEC-15 to SEC-17) ──
/** A platform that names who came in and answers for each person as the test says. */
async function startPeopleGate (members, extra = {}) {
  const state = { allowed: true, down: false, checks: 0, clock: Date.now() }
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const say = (status, out) => { res.writeHead(status, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(out)) }
      if (req.url === '/v1/computer/people/check') {
        state.checks += 1
        return state.down ? say(503, {}) : say(200, { allowed: state.allowed && (members ? body.person !== state.removed : body.person === 'person-0001') })
      }
      return String(body.ticket).startsWith('good') ? say(200, { ok: true, person: members ? state.person : 'person-0001' }) : say(410, { error: 'ticket_invalid' })
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const env = { ...noPassword, KYBERNOS_GATE_TICKET_URL: `http://127.0.0.1:${server.address().port}/v1/computer/tickets/redeem`, KYBERNOS_GATE_TICKET_TOKEN: 'kyd_the-computers-own-token', ...extra }
  const started = await startGate(env, { now: () => state.clock, members })
  const open = async () => {
    const r = await request(started.port, 'GET', '/__gate/ticket?t=' + GOOD, { headers: NAV })
    return { status: r.status, cookie: [].concat(r.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; ') }
  }
  const visit = async (cookie) => (await request(started.port, 'GET', '/', { headers: { cookie } })).status
  const close = async () => { await started.gate.close(); server.closeAllConnections?.(); await new Promise((r) => server.close(() => r())) }
  return { ...started, state, open, visit, close }
}
const tunnel = (port, cookie) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: '/socket', headers: { cookie, connection: 'Upgrade', upgrade: 'websocket', origin: `http://127.0.0.1:${port}` } })
  req.on('upgrade', (_res, socket) => { socket.on('error', () => {}); resolve(socket) })
  req.on('response', (res) => { res.resume(); reject(new Error('answered ' + res.statusCode)) })
  req.on('error', reject)
  req.end()
})

test('Business loopback transfer expires, fails closed on outage and invalidates the old generation', async (t) => {
  const person = '00000000-0000-4000-8000-000000000001'
  const localHost = 'a'.repeat(32) + '.localhost'
  const { port, state, logs, close } = await startPeopleGate([{ person, localHost, port: 3081, secret: randomBytes(32) }])
  t.after(close)
  state.person = person
  const host = `${localHost}:${port}`
  const common = `team.localhost:${port}`
  const get = host => request(port, 'GET', '/__gate/ticket?t=' + GOOD, { headers: { host } })
  assert.equal((await get(host)).status, 403)
  const begin = async () => {
    const r = await get(common)
    assert.equal(r.status, 200)
    assert.equal(r.headers['set-cookie'], undefined)
    assert.equal(r.headers['cache-control'], 'no-store')
    assert.ok(!r.text.includes(GOOD))
    return /name="pass" value="([\w-]{43})"/.exec(r.text)[1]
  }
  const finish = async (code, expected) => {
    const r = await request(port, 'POST', '/__gate/transfer', {
      headers: { host, origin: `http://${common}`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'pass=' + code
    })
    assert.equal(r.status, expected)
    assert.equal(Boolean(r.headers['set-cookie']), expected === 200)
    assert.ok(!logs.join('').includes(code) && !logs.join('').includes(GOOD))
  }
  const expired = await begin()
  state.clock += 30000
  await finish(expired, 403)
  assert.equal(state.checks, 0)
  const pending = await begin()
  const failed = await begin()
  state.down = true
  await finish(failed, 403)
  state.down = false
  await finish(failed, 403)
  await finish(pending, 403)
  await finish(await begin(), 200)
  assert.equal(state.checks, 2)
})

for (const unix of [false, true]) test(`Business routes three simultaneous browsers and tunnels by ticket identity only (${unix ? 'Unix' : 'TCP'})`, { timeout: 10000 }, async (t) => {
  const directory = unix ? mkdtempSync('/tmp/gate-') : null
  const members = []
  const peers = new Set()
  const servers = []
  t.after(() => { for (const s of peers) s.destroy(); for (const s of servers) { s.closeAllConnections(); s.close() } })
  if (unix) t.after(() => rmdirSync(directory))
  for (const id of [1, 2, 3]) {
    const server = http.createServer((req, res) => res.end(String(id)))
    server.on('upgrade', (_req, socket) => {
      peers.add(socket)
      socket.on('error', () => socket.destroy())
      socket.write(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-Runtime: ${id}\r\n\r\n`)
    })
    servers.push(server)
    const person = `00000000-0000-4000-8000-00000000000${id}`
    const socketPath = unix && join(directory, `${person}.sock`)
    await new Promise((resolve) => unix ? server.listen(socketPath, resolve) : server.listen(0, '127.0.0.1', resolve))
    if (unix) chmodSync(socketPath, 0o600)
    members.push({ person, ...(unix ? { socketPath } : { port: server.address().port }), secret: randomBytes(32) })
  }
  const { config, gate, port, open, state, visit, close } = await startPeopleGate(members)
  t.after(close)
  const before = seen.length
  if (unix) {
    assert.throws(() => createGate(config, { members: [{ ...members[0], port: 3081 }] }), /Business socket/)
    assert.throws(() => createGate(config, { members: [members[0], { ...members[1], socketPath: undefined, port: 3081 }] }), /Business socket/)
    chmodSync(members[0].socketPath, 0o666)
    assert.throws(() => createGate(config, { members }), /Unsafe Business socket/)
    chmodSync(members[0].socketPath, 0o600)
  }
  for (const field of ['person', unix ? 'socketPath' : 'port', 'secret']) {
    assert.throws(() => createGate(config, { members: [members[0], { ...members[1], [field]: members[0][field] }] }), /duplicate/)
  }
  for (const change of [{ verifier: 'password' }, { appsHost: 'example.test' }, { ticket: null }]) {
    assert.throws(() => createGate({ ...config, ...change }, { members }), /Business requires/)
  }
  for (const person of [undefined, '-', '00000000-0000-4000-8000-000000000099']) {
    state.person = person
    const refused = await open()
    assert.equal(refused.status, 403)
    assert.ok(!refused.cookie)
  }
  const old = 'kybernos_gate=' + signSession(config.secret, { person: members[0].person, ttlMs: 60000 })
  assert.equal(await visit(old), 401)
  const cookies = []
  for (const m of members) {
    state.person = m.person
    const r = await open()
    assert.equal(r.status, 200)
    const parts = r.cookie.split('; ').find((c) => c.startsWith('dsh-auth-'))?.split('.')
    assert.ok(parts && createHmac('sha256', m.secret).update(parts[1]).digest('base64url') === parts[2])
    cookies.push(r.cookie)
  }
  const tunnels = await Promise.all(cookies.map(async (cookie, i) => {
    const headers = { cookie, origin: `http://127.0.0.1:${port}`, 'x-kybernos-person': members[(i + 1) % 3].person }
    for (const method of ['GET', 'POST']) assert.equal((await request(port, method, '/echo', { headers })).text, String(i + 1))
    const result = await rawUpgrade(port, headers)
    assert.equal(result.status, 101)
    assert.ok(result.head.includes(`X-Runtime: ${i + 1}\r\n`))
    result.socket.resume()
    return result.socket
  }))
  state.removed = members[1].person
  state.clock += 31000
  const closed = new Promise((resolve) => tunnels[1].once('close', resolve))
  await gate.recheck()
  await closed
  assert.deepEqual(await Promise.all(cookies.map(visit)), [200, 401, 200])
  state.removed = undefined
  state.person = members[1].person
  const fresh = await open()
  assert.equal(await visit(fresh.cookie), 200)
  assert.equal(await visit(cookies[1]), 401)
  assert.equal((await request(port, 'GET', '/__gate/page/unknown', { headers: { cookie: cookies[0] } })).status, 404)
  state.down = true
  state.clock += 31000
  await gate.recheck()
  assert.equal(await visit(cookies[0]), 401)
  state.down = false
  state.clock += 61000
  assert.equal(await visit(cookies[0]), 401)
  assert.equal(seen.length, before)
  for (const socket of tunnels) socket.destroy()
})

test('a person removed from the team loses the computer within a minute, and what they have open is closed', async () => {
  const { gate, port, state, open, visit, close } = await startPeopleGate()
  try {
    const { cookie } = await open()
    assert.equal(await visit(cookie), 200)
    assert.equal(state.checks, 0, 'the ticket itself was the answer')
    const socket = await tunnel(port, cookie)
    const closed = new Promise((r) => socket.on('close', r))
    state.allowed = false
    state.clock += 61000
    await gate.recheck()
    await closed
    assert.equal(await visit(cookie), 401)
    await assert.rejects(() => tunnel(port, cookie), /answered 401|hang up|ECONNRESET|401/)
  } finally { await close() }
})

test('DSH is told who changes something, signed, and never what the browser claims', async () => {
  const { port, open, close } = await startPeopleGate()
  try {
    const { cookie } = await open()
    const send = async (method) => {
      await request(port, method, '/api/anything', { headers: { cookie, origin: `http://127.0.0.1:${port}`, 'x-kybernos-person': 'v1.someone-else.1.forged' } })
      return seen.at(-1).headers['x-kybernos-person']
    }
    assert.match(await send('POST'), /^v1\.person-0001\.\d+\.[A-Za-z0-9_-]{43}$/)
    assert.equal(await send('GET'), undefined, 'reading tells nothing')
  } finally { await close() }
})

test('the reads the rights decide are signed only when this computer asks for it', async () => {
  for (const on of [false, true]) {
    const { port, open, close } = await startPeopleGate(undefined, on ? { KYBERNOS_GATE_RIGHTS_READ: '1' } : {})
    try {
      const { cookie } = await open()
      const told = async (path) => {
        await request(port, 'GET', path, { headers: { cookie, 'x-kybernos-person': 'v1.someone-else.1.forged' } })
        return seen.at(-1).headers['x-kybernos-person']
      }
      for (const path of ['/kybernos-db/records?db=a', '/kybernos/crm/data', '/kybernos-cloud/approvals', '/kybernos/workspace-documents?workspaceId=test', '/kybernos/workspace-document-viewers', '/kybernos/workspace-chat-policy']) {
        const person = await told(path)
        if (on) assert.match(person, /^v1\.person-0001\.\d+\.[A-Za-z0-9_-]{43}$/)
        else assert.equal(person, undefined)
      }
      for (const path of ['/kybernos-db/projects', '/kybernos-db/project-view', '/kybernos-cloud/members', '/api/anything', '/kybernos/workspace-documents-copy', '/kybernos/workspace-document-viewers/other']) assert.equal(await told(path), undefined, path)
    } finally { await close() }
  }
})

test('a platform that does not answer keeps the people it just let in, not for ever', async () => {
  const { state, open, visit, close } = await startPeopleGate()
  try {
    const { cookie } = await open()
    state.down = true
    state.clock += 5 * 60000
    assert.equal(await visit(cookie), 200)
    state.clock += 11 * 60000
    assert.equal(await visit(cookie), 401)
    state.down = false
    assert.equal(await visit(cookie), 200, 'asked again as soon as it answers')
  } finally { await close() }
})

test('signing out ends the session itself: a copy of the cookie is worth nothing, after a restart too', async () => {
  const { port, config, open, visit, close } = await startPeopleGate()
  try {
    const { cookie } = await open()
    const other = await open()
    const out = await request(port, 'POST', '/__gate/logout', { headers: { cookie, origin: `http://127.0.0.1:${port}` } })
    assert.equal(out.status, 200)
    assert.equal(await visit(cookie), 401)
    assert.equal(await visit(other.cookie), 200, 'the other browser stays signed in')
    const again = createGate(config, { log: () => {} })
    const { port: p2 } = await again.listen()
    assert.equal(await request(p2, 'GET', '/', { headers: { cookie } }).then((r) => r.status), 401)
    await again.close()
  } finally { await close() }
})

test('bad links from a stranger do not keep the owner out', async () => {
  const { port, open, close } = await startPeopleGate()
  try {
    for (let i = 0; i < 25; i++) assert.equal((await request(port, 'GET', '/__gate/ticket?t=' + 'x'.repeat(24) + i)).status, 403)
    assert.equal((await open()).status, 200)
  } finally { await close() }
})

// ── the Journal page a cloud computer hands out for a few minutes (page-link.mjs) ──
const COMPUTER_TOKEN = 'kyd_the-computers-own-token'
const b64url = (buf) => Buffer.from(buf).toString('base64url')
/** A link token as the cloud plugin makes it (its own test checks that what it makes is read here). */
const pageToken = (id, expiresAt, token = COMPUTER_TOKEN) => `${id}.${expiresAt}.${b64url(createHmac('sha256', pageKey(token)).update(`page|${id}|${expiresAt}`).digest())}`
const PAGE_ID = 'AbCdEfGhIjKlMnOpQrStUv'
const savePageFor = (home, id, html) => {
  const dir = join(home, 'kybernos', 'journal-pages')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, id + '.html'), html)
}

test('a page link shows that one page with no sign-in and gives none; everything else stays closed', async () => {
  const { port, config, close } = await startTicketGate(noPassword)
  try {
    savePageFor(config.dshHome, PAGE_ID, '<!doctype html><html><body>the journal</body></html>')
    const path = '/__gate/page/' + pageToken(PAGE_ID, Date.now() + 600_000)
    const ok = await request(port, 'GET', path)
    assert.equal(ok.status, 200)
    assert.equal(ok.text, '<!doctype html><html><body>the journal</body></html>')
    assert.match(ok.headers['content-type'], /^text\/html/)
    assert.equal(ok.headers['set-cookie'], undefined, 'no session follows from a page link')
    assert.equal(ok.headers['cache-control'], 'no-store')
    assert.match(ok.headers['content-security-policy'], /frame-ancestors 'none'/)
    assert.match(ok.headers['content-security-policy'], /connect-src 'none'/)
    assert.equal(ok.headers['x-frame-options'], 'DENY')
    assert.match(ok.headers['x-robots-tag'], /noindex/)
    assert.equal(ok.headers['referrer-policy'], 'no-referrer')
    const head = await request(port, 'HEAD', path)
    assert.equal(head.status, 200)
    assert.equal(head.text, '')
    // Still open a second time within its minutes (it is a link, not a ticket)
    assert.equal((await request(port, 'GET', path)).status, 200)
    // Nothing else is reachable with it: no cookie was given, so DSH is still behind the gate (a page is sent to the platform to be opened).
    assert.equal((await request(port, 'GET', '/', { headers: NAV })).status, 303)
    assert.equal((await request(port, 'GET', '/echo')).status, 401)
    assert.equal((await request(port, 'POST', path, { headers: { origin: `http://127.0.0.1:${port}` }, body: '{}' })).status, 405)
    assert.equal((await request(port, 'GET', path + '/more')).status, 404, 'another path under it is not the page')
  } finally { await close() }
})

test('a page link that is over, forged, for another computer or for a page that is not there is refused, and a guesser is locked out', async () => {
  const { port, config, close } = await startTicketGate(noPassword)
  try {
    savePageFor(config.dshHome, PAGE_ID, '<html>the journal</html>')
    const later = Date.now() + 600_000
    // Over: said so (the person is told to ask again), not « not found ».
    const over = await request(port, 'GET', '/__gate/page/' + pageToken(PAGE_ID, Date.now() - 1000))
    assert.equal(over.status, 410)
    assert.match(over.text, /over/)
    assert.doesNotMatch(over.text, /journal/)
    // A page that is not there, with a good token.
    assert.equal((await request(port, 'GET', '/__gate/page/' + pageToken('ZzZzZzZzZzZzZzZzZzZzZz', later))).status, 404)
    // Forged: a later end time on a signature made for an earlier one, another computer's key, a changed id, garbage, a path that tries to leave the folder.
    const good = pageToken(PAGE_ID, later)
    const [id, exp, sig] = good.split('.')
    const forged = [`${id}.${Number(exp) + 3_600_000}.${sig}`, pageToken(PAGE_ID, later, 'kyd_another-computer'), `ZzZzZzZzZzZzZzZzZzZzZz.${exp}.${sig}`, 'x', `${id}.${exp}`, encodeURIComponent('../' + good), '..%2f..%2fetc%2fpasswd']
    for (const t of forged) {
      const r = await request(port, 'GET', '/__gate/page/' + t)
      assert.ok(r.status === 404 || r.status === 429, t + ' -> ' + r.status)
      assert.doesNotMatch(r.text, /journal/)
    }
    // Thirty refusals in, the same client is slowed down, and a good link is refused for that time too.
    for (let i = 0; i < 30; i++) await request(port, 'GET', '/__gate/page/x')
    const locked = await request(port, 'GET', '/__gate/page/' + good)
    assert.equal(locked.status, 429)
    assert.ok(Number(locked.headers['retry-after']) >= 1)
  } finally { await close() }
})

test('a page link needs a cloud computer: with a password only (no ticket service) there is none, and a page over the size limit is not served', async () => {
  const { gate, port, config } = await startGate()
  try {
    savePageFor(config.dshHome, PAGE_ID, '<html>the journal</html>')
    assert.equal(config.pageKey, null)
    assert.equal((await request(port, 'GET', '/__gate/page/' + pageToken(PAGE_ID, Date.now() + 600_000))).status, 404)
  } finally { await gate.close() }
  const t = await startTicketGate(noPassword)
  try {
    savePageFor(t.config.dshHome, PAGE_ID, 'x'.repeat(8 * 1024 * 1024 + 1))
    assert.equal((await request(t.port, 'GET', '/__gate/page/' + pageToken(PAGE_ID, Date.now() + 600_000))).status, 404)
  } finally { await t.close() }
})
