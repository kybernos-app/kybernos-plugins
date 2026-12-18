// The Android app's notifications, host half (notify.mjs): when one is sent, when none is, and that nothing but { token, kind, lang } ever leaves.
//   node packages/kybernos-mobile/test-notify.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
process.env.KYBERNOS_MOBILE_REMOTE = '0'
const home = mkdtempSync(join(tmpdir(), 'kb-mobile-notify-'))
process.env.DSH_HOME = join(home, '.dsh')
const { ASK_GRACE_MS, PRESENT_MS, createNotifier, readHello } = await import('./notify.mjs')
const { PHONE_ROUTE, servePhone, startNotifier } = { ...(await import('./notify.mjs')), ...(await import('./index.js')) }
const { sessionSource } = await import('./session-guard.mjs')
const { SESSION_SECRET, sessionCookie } = await import('./lib-session-test.mjs')
sessionSource.secret = () => SESSION_SECRET
const A = 'phone-a:' + 'x'.repeat(40)
const B = 'phone-b:' + 'y'.repeat(40)
let n = 0
const test = async (name, f) => { await f(); n += 1; console.log('  ✓ ' + name) }

const world = (over = {}) => {
  const w = { t: 1e12, sent: [], file: null, waits: false, timers: [], answer: { status: 200, body: { result: 'sent' } } }
  w.io = {
    load: () => w.file, save: (x) => { w.file = x }, now: () => w.t, waits: () => w.waits,
    send: async (b) => { w.sent.push(b); return w.answer },
    setTimeout: (f, ms) => { const x = { f, at: w.t + ms }; w.timers.push(x); return x }, clearTimeout: (x) => { w.timers = w.timers.filter((y) => y !== x) }, ...over,
  }
  w.go = async (ms) => {
    const end = w.t + ms
    for (;;) { const next = w.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (next === undefined) break; w.timers = w.timers.filter((x) => x !== next); w.t = next.at; next.f(); await null; await null }
    w.t = end; await new Promise((r) => setImmediate(r))
  }
  w.n = createNotifier(w.io)
  w.hello = (o = {}, linked = false) => w.n.hello(readHello({ token: A, lang: 'fr', visible: true, session: 'c1', ...o }), linked)
  w.ev = (type, data = {}, own = true, root = 'c1') => w.n.event(root, own, { type, data })
  return w
}
const end = { reason: { kind: 'stop' } }

await test('an answer that ends while the page is away is told at once, with the fixed kind and nothing else', async () => {
  const w = world(); w.hello(); w.ev('turn/start'); w.hello({ visible: false }); await w.go(60000); w.ev('turn/end', { ...end, text: 'the bank code is 1234' }); await w.go(10)
  assert.deepEqual(w.sent, [{ token: A, kind: 'reply', lang: 'fr' }])
})
await test('an answer read on the phone is not told', async () => {
  const w = world(); w.hello(); w.ev('turn/start'); w.ev('turn/end', end); await w.go(10000); w.hello(); await w.go(120000)
  assert.equal(w.sent.length, 0)
})
await test('a phone that froze the page without a word is told once its last sign has run out', async () => {
  const w = world(); w.hello(); w.ev('turn/start'); await w.go(5000); w.ev('turn/end', end); await w.go(PRESENT_MS - 6000); assert.equal(w.sent.length, 0); await w.go(2000)
  assert.equal(w.sent.length, 1)
})
await test('a chat the phone never opened, and a turn the person stopped, are not told', async () => {
  const w = world(); w.hello({ visible: false }); w.ev('turn/start', {}, true, 'other'); w.ev('turn/end', end, true, 'other'); w.ev('turn/start'); w.ev('turn/end', { reason: { kind: 'aborted' } }); await w.go(90000)
  assert.equal(w.sent.length, 0)
})
await test('a question, a helper\'s included, is told after a moment; answered meanwhile, it is not', async () => {
  const w = world(); w.hello({ visible: false }); w.ev('turn/start'); w.ev('approval/asked', {}, false); await w.go(ASK_GRACE_MS + 10)
  assert.deepEqual(w.sent.map((s) => s.kind), ['approval'])
  w.ev('approval/decided', {}, false); w.ev('approval/asked'); await w.go(1000); w.ev('approval/decided'); await w.go(60000)
  assert.equal(w.sent.length, 1)
})
await test('a question of Kaby\'s own card (a connected app) is found while the chat works, and told once', async () => {
  const w = world(); w.hello({ visible: false }); w.ev('turn/start'); w.waits = true; await w.go(60000); assert.deepEqual(w.sent.map((s) => s.kind), ['approval'])
  w.waits = false; await w.go(10000); w.waits = true; await w.go(20000); assert.equal(w.sent.length, 2)
  w.waits = false; w.ev('turn/end', end); await w.go(60000); assert.deepEqual(w.sent.map((s) => s.kind), ['approval', 'approval', 'reply']); assert.equal(w.timers.length, 0)
})
await test('an address is kept for the next start, forgotten when the app has gone, when the person refuses, and when the phone is removed', async () => {
  const w = world(); w.hello({ visible: false }, true); w.hello({ token: B, visible: false }); assert.equal(createNotifier(w.io).phones(), 2)
  w.n.forgetLinked(); assert.deepEqual(JSON.parse(w.file).phones.map((p) => p.token), [B])
  w.hello({ visible: false }); w.answer = { status: 200, body: { result: 'gone' } }; w.ev('turn/start'); w.ev('turn/end', end); await w.go(10); assert.equal(w.n.phones(), 0)
  w.hello(); w.hello({ off: true }); assert.equal(w.n.phones(), 0)
  w.hello(); w.t += 61 * 24 * 3600 * 1000; assert.equal(createNotifier(w.io).phones(), 0)
})
await test('a damaged file, a server that fails and a strange message change nothing', async () => {
  const w = world({ load: () => '{', send: async () => { throw new Error('down') } }); w.hello({ visible: false }); w.ev('turn/start'); w.ev('turn/end', end); await w.go(10); assert.equal(w.n.phones(), 1)
  for (const b of [null, [], {}, { token: 'short' }, { token: 'https://evil.test/' + 'x'.repeat(40) }]) assert.equal(readHello(b), null)
  assert.equal(readHello({ token: A, session: '../../etc' }).session, null)
})

const OWN = '127.0.0.1:3080'
const post = (headers, body) => new Promise((resolve) => {
  const on = {}
  const req = { method: 'POST', headers: { host: OWN, ...headers }, socket: { localPort: 3080 }, on: (k, f) => { on[k] = f } }
  const got = []
  const res = { status: 0, writeHead (s) { this.status = s }, end (b) { resolve({ status: this.status, body: JSON.parse(b), got }) } }
  servePhone(req, res, { hello: (h, linked) => got.push([h.token, linked]) })
  if (on.data !== undefined) { on.data(body); on.end() }
})
await test('the route takes the page of this computer, the linked phone included, and nobody else', async () => {
  const ok = { origin: 'http://' + OWN, cookie: sessionCookie(OWN) }
  const body = JSON.stringify({ token: A, visible: true })
  assert.equal(PHONE_ROUTE, '/kybernos-mobile/phone')
  assert.deepEqual((await post(ok, body)).got, [[A, false]])
  assert.deepEqual((await post({ ...ok, 'x-kybernos-tunnel': '1' }, body)).got, [[A, true]])
  assert.equal((await post({ cookie: ok.cookie }, body)).status, 403)
  assert.equal((await post({ ...ok, origin: 'http://evil.example' }, body)).status, 403)
  assert.equal((await post({ origin: ok.origin }, body)).status, 401)
  assert.equal((await post(ok, '{}')).status, 400)
  assert.equal((await post(ok, 'x'.repeat(3000))).status, 400)
})
await test('mounted: the computer\'s own way to the server, the person\'s when it is not a cloud one; the file is this account\'s only', async () => {
  const calls = []
  const KEY = Symbol.for('kybernos.cloud')
  let cloud = true
  globalThis[KEY] = { computer: async (p, o) => { calls.push([p, o.body.kind]); return cloud ? { status: 200, body: { result: 'sent' } } : { status: 0, body: null, error: 'not_a_cloud_computer' } }, call: async (p, o) => { calls.push([p, o.body.kind]); return { status: 200, body: { result: 'sent' } } } }
  let fire = null
  const ctx = { on: (name, f) => { assert.equal(name, 'session/event'); fire = f; return () => { fire = null } }, get: (s) => (s === 'sessions' ? { get: (id) => (id === 'c1' ? { id: 'c1', header: {} } : undefined) } : undefined) }
  const m = startNotifier(ctx)
  m.notifier.hello(readHello({ token: A, lang: 'en', visible: false, session: 'c1' }), false)
  const chat = { id: 'c1', header: {} }
  const round = async () => { fire(chat, { type: 'turn/start', data: {} }); fire({ id: 'helper', header: { parentSession: 'c1' } }, { type: 'turn/end', data: end }); fire(chat, { type: 'turn/end', data: end }); await new Promise((r) => setTimeout(r, 40)) }
  await round(); cloud = false; await round()
  assert.deepEqual(calls, [['/v1/computer/push', 'reply'], ['/v1/computer/push', 'reply'], ['/v1/remote/push', 'reply']])
  const file = join(home, '.dsh', 'kybernos', 'phone-notifications.json')
  assert.equal(existsSync(file), true); assert.equal(statSync(file).mode & 0o777, 0o600); assert.equal(JSON.parse(readFileSync(file, 'utf8')).phones.length, 1)
  m.stop(); assert.equal(fire, null); delete globalThis[KEY]
})
rmSync(home, { recursive: true, force: true })
console.log(n + ' checks, all green')
