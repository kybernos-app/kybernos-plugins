// The routes of this bundle that WRITE (the settings, the inbox) need DSH's signed session as well as the right Origin.
// DSH before 0.2.3 serves plugin routes before its own login and an Origin header is forgeable by any local program: without this rule
// `curl -X POST http://127.0.0.1:<port>/kybernos-pulse/settings -d '{"level":"never"}'` would silence every banner, with no header at all.
//
// For each write, in this order: no Origin and no cookie · a foreign Origin (even with the real cookie) · the right Origin and no cookie
// (what a local program sends) · the right Origin and a forged cookie · the right Origin and the real cookie (the Settings page).
// The read (GET state) keeps its own rule.
//
//   node packages/kybernos-pulse/test-write-guard.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, browserHeaders, sessionCookie } from './lib-session-test.mjs'

const root = mkdtempSync(join(tmpdir(), 'kybernos-pulse-guard-'))
process.env.DSH_HOME = root
sessionSource.secret = () => SESSION_SECRET

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
/** What a refused write must leave exactly as it was: every file of the test folder, with its content. */
const snapshot = (dir = root) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? snapshot(join(dir, e.name)) : [e.name + '=' + readFileSync(join(dir, e.name), 'utf8')])).sort().join('\n')

const mod = await import('./index.js')
const registered = new Map()
mod.apply({
  get: (n) => (n === 'webServer' ? { register: ({ path, handler }) => { registered.set(path, handler); return () => {} } } : undefined),
  inject: () => {},
  effect: (fn) => { void fn() }
})
const hit = async (path, method, headers, body) => {
  const r = { status: 0, writeHead (s) { this.status = s }, end () {} }
  const req = { method, url: path, headers: { host: '127.0.0.1:3080', 'content-type': 'application/json', ...headers }, socket: { localPort: 3080 }, async * [Symbol.asyncIterator] () { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) } }
  await registered.get(path.split('?')[0])(req, r)
  return r.status
}

const WIDGETS = '/kybernos-pulse/widgets'
const WRITES = { '/kybernos-pulse/settings': { level: 'every' }, '/kybernos-pulse/inbox': { action: 'read-all' } }
assert.deepEqual([...registered.keys()].filter((p) => !['/kybernos-pulse/state', '/kybernos-pulse/panel', WIDGETS].includes(p)).sort(), Object.keys(WRITES).sort(), 'every route but the three reads is a write covered here')
ok('the routes: three reads (the state, the page of the Mac app, the widgets) and two writes, all covered by this test')

for (const [path, body] of Object.entries(WRITES)) {
  // a first good write creates the file, so the refused ones below have something to leave untouched
  assert.equal(await hit('/kybernos-pulse/settings', 'POST', browserHeaders(), { badge: true }), 200)
  const before = snapshot()
  const send = (headers) => hit(path, 'POST', headers, body)
  assert.equal(await send({}), 403, path + ': no Origin and no cookie')
  assert.equal(await send({ ...browserHeaders(), origin: 'http://evil.example' }), 403, path + ': a foreign Origin, even with the real cookie')
  assert.equal(await send({ origin: 'http://127.0.0.1:3080' }), 401, path + ': the right Origin and no cookie')
  assert.equal(await send({ origin: 'http://127.0.0.1:3080', cookie: sessionCookie(undefined, { secret: OTHER_SECRET }) }), 401, path + ': the right Origin and a forged cookie')
  assert.equal(snapshot(), before, path + ': nothing was written by the refused requests')
  assert.equal(await send(browserHeaders()), 200, path + ': the right Origin and the real cookie')
  ok(path + ': no header 403 · foreign Origin 403 · no cookie 401 · forged cookie 401 · nothing written · the real pair 200')
}

// The Mac app has no browser session: its two writes may carry its own token (a file only the owner reads) in place of the cookie. Nothing else changes.
const token = readFileSync(join(root, 'kybernos', 'pulse', 'helper.token'), 'utf8').trim()
assert.match(token, /^[0-9a-f]{64}$/)
for (const [path, body] of Object.entries(WRITES)) {
  const before = snapshot()
  const send = (headers) => hit(path, 'POST', headers, body)
  assert.equal(await send({ 'x-kybernos-helper-token': 'ab'.repeat(32) }), 403, path + ': a wrong token, no Origin')
  assert.equal(await send({ 'x-kybernos-helper-token': 'ab'.repeat(32), origin: 'http://127.0.0.1:3080' }), 401, path + ': a wrong token from the right Origin')
  assert.equal(await send({ 'x-kybernos-helper-token': token.toUpperCase() }), 403, path + ': the token in another case')
  assert.equal(await send({ 'x-kybernos-helper-token': token, origin: 'http://evil.example' }), 403, path + ': the right token from a foreign page')
  assert.equal(await send({ 'x-kybernos-helper-token': token, host: 'evil.example:3080' }), 403, path + ': the right token on a rebound host')
  assert.equal(snapshot(), before, path + ': nothing was written by the refused requests')
  assert.equal(await send({ 'x-kybernos-helper-token': token }), 200, path + ': the right token, from the app (no Origin)')
  assert.equal(await send({ 'x-kybernos-helper-token': token, origin: 'http://127.0.0.1:3080' }), 200, path + ': the right token, from the app\'s own page')
  ok(path + ': wrong token 403/401 · other case 403 · foreign page 403 · rebound host 403 · nothing written · the right token 200')
}
assert.equal(await hit('/kybernos-pulse/state', 'POST', { 'x-kybernos-helper-token': token, origin: 'http://127.0.0.1:3080' }), 405, 'the token opens no other verb')

assert.equal(await hit('/kybernos-pulse/state', 'GET', {}), 200, 'a read needs no header')
assert.equal(await hit('/kybernos-pulse/state', 'GET', { origin: 'http://evil.example' }), 403, 'a read from a foreign Origin is still refused')
ok('the read keeps its rule: answered with no header, refused from a foreign Origin')

// The widgets hold figures of the person's own tables: this read asks for the session or the app's token, like a write.
globalThis[Symbol.for('kybernos.widgets')] = { snapshot: () => [] }
for (const [headers, status, why] of [
  [{}, 401, 'no header: any program of this computer'],
  [{ origin: 'http://evil.example', 'x-kybernos-helper-token': token }, 403, 'the right token from a foreign page'],
  [{ origin: 'http://127.0.0.1:3080' }, 401, 'the right Origin and no cookie'],
  [{ 'x-kybernos-helper-token': 'ab'.repeat(32) }, 401, 'a wrong token'],
  [{ 'x-kybernos-helper-token': token }, 200, 'the app'],
  [browserHeaders(), 200, 'the Kybernos page']
]) assert.equal(await hit(WIDGETS, 'GET', headers), status, WIDGETS + ': ' + why)
assert.equal(await hit(WIDGETS, 'POST', { 'x-kybernos-helper-token': token }), 405)
ok('the widgets: refused to a program without the token, to a foreign page and without a session; given to the app and to the Kybernos page')

rmSync(root, { recursive: true, force: true })
console.log('\n' + pass + ' verifications OK')
process.exit(0)
