// kybernos-call: the Kybernos face of the "full agent" call, host half (call-face.mjs): the address of the face service and its wake-up, asked of the Kybernos server through the
// cloud seam. A fake Kybernos server stands in; nothing leaves this computer, nothing is paid, no card is woken.
//   node packages/kybernos-call/test-face.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FACE_SESSION_PATH, FACE_WAKE_PATH, QUALITIES, WAKE_EVERY_MS, cleanFaceSession, createFaceSessions, faceRefusal, faceUrlOk } from './call-face.mjs'
import { createCall } from './call-host.mjs'
import { createStore } from './call-store.mjs'
import { PROVIDERS, availableIds, configOf } from './providers.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const TOKEN = 'kyd_' + 'b'.repeat(40)
const FACE_TOKEN = 'face-' + 'z'.repeat(30)
/** The Kybernos server's two face routes. `answer(path, body)` → [status, payload]. */
const startServer = async (answer) => {
  const seen = []
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      let body = null
      try { body = raw === '' ? null : JSON.parse(raw) } catch (e) { body = null }
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? null, body })
      const [status, payload] = answer(req.url, body)
      res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload))
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return { seen, api: 'http://127.0.0.1:' + server.address().port, close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.() }) }
}
// The cloud seam as kybernos-cloud gives it: the bearer is added here, only these exact paths pass.
const seamFor = (api, { signedIn = true } = {}) => Object.freeze({
  version: 1,
  workspace: () => (signedIn ? 'ws_main' : null),
  call: async (path, options) => {
    if (path !== FACE_SESSION_PATH && path !== FACE_WAKE_PATH) return { status: 0, body: null, error: 'path_refused' }
    if (!signedIn) return { status: 0, body: null, error: 'not_connected' }
    try {
      const res = await fetch(api + path, { method: options.method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(options.body) })
      let body = null
      try { body = await res.json() } catch (e) { body = null }
      return { status: res.status, body }
    } catch (e) { return { status: 0, body: null, error: 'unreachable' } }
  }
})

console.log('kybernos-call face: what the page may connect to')
{
  for (const good of ['wss://acme--kybernos-flashhead-litelive-web.modal.run/ws', 'wss://face.kybernos.app/ws', 'wss://eu.face.kybernos.dev/ws', 'ws://127.0.0.1:9000/ws', 'ws://localhost:1/ws', 'wss://modal.run/ws']) assert.equal(faceUrlOk(good), true, good)
  for (const bad of ['ws://acme.modal.run/ws', 'wss://modal.run.evil.example/ws', 'wss://evilmodal.run/ws', 'wss://evil.example/ws', 'https://acme.modal.run/ws', 'wss://user:pw' + String.fromCharCode(64) + 'acme.modal.run/ws', 'wss://acme.modal.run/ws?token=x', 'wss://acme.modal.run/ws#f', 'ws://192.168.1.5/ws', 'ws://evil.example/ws', 'wss://api.cartesia.ai/ws', 'javascript:alert(1)', '', null, undefined, 42]) assert.equal(faceUrlOk(bad), false, String(bad))
  ok('only the face service\'s own wss:// hosts (or a loopback ws:// for a stand-in) are accepted: no look-alike host, no credentials, no query, no other scheme, not the speech agent\'s host')

  const good = { url: 'wss://acme--face.modal.run/ws', token: FACE_TOKEN, quality: 'smooth', max_seconds: 180, expires_in: 600, api_key: 'sk-leak', modal_secret: 'ak-leak' }
  assert.deepEqual(cleanFaceSession(good, 'smooth'), { url: good.url, token: FACE_TOKEN, quality: 'smooth', model: 'lite', maxSeconds: 180, expiresIn: 600 })
  assert.equal(JSON.stringify(cleanFaceSession(good, 'smooth')).includes('leak'), false)
  assert.equal(cleanFaceSession({ url: good.url, token: FACE_TOKEN }, 'high').quality, 'high')
  assert.equal(cleanFaceSession({ url: good.url, token: FACE_TOKEN }, 'high').model, 'pro')
  assert.deepEqual(Object.keys(cleanFaceSession({ url: good.url, token: FACE_TOKEN, max_seconds: 5, expires_in: 99999 }, 'smooth')).sort(), ['model', 'quality', 'token', 'url'])
  for (const bad of [null, [], 'x', {}, { url: good.url }, { token: FACE_TOKEN }, { url: 'wss://evil.example/ws', token: FACE_TOKEN }, { url: good.url, token: 'short' }, { url: good.url, token: 'bad token with spaces' }]) assert.equal(cleanFaceSession(bad, 'smooth'), null, JSON.stringify(bad))
  ok('only the fields the page needs are kept, each cut to its shape; an unusable session is null and nothing else the server added gets through')

  assert.equal(cleanFaceSession({ url: good.url, token: FACE_TOKEN, quality: 'high' }, 'smooth'), null)
  assert.equal(cleanFaceSession({ url: good.url, token: FACE_TOKEN, quality: 'smooth' }, 'high').quality, 'smooth')
  assert.deepEqual(QUALITIES, { smooth: 'lite', high: 'pro' })
  ok('the big card is never accepted on its own: a server that answers « high » to a « smooth » request is refused; « smooth » for a « high » request is taken (and the page says so)')
}

console.log('kybernos-call face: the catalogue and the settings')
{
  const p = PROVIDERS.find((x) => x.id === 'kybernos')
  assert.ok(p !== undefined && p.slot === 'face' && p.available === true && p.source === 'server' && p.fields.length === 1 && p.fields.every((f) => f.kind === 'setting'))
  assert.equal(p.fields[0].default, 'smooth')
  assert.deepEqual(p.fields[0].options.map((o) => o.value), ['smooth', 'high'])
  assert.deepEqual(configOf('kybernos', undefined), { quality: 'smooth' })
  assert.deepEqual(configOf('kybernos', { quality: 'high' }), { quality: 'high' })
  assert.deepEqual(configOf('kybernos', { quality: 'ultra' }), { quality: 'smooth' })
  assert.ok(availableIds('face').includes('kybernos'))
  ok('« Kybernos face » is a face provider with one setting: Smooth (default) or High quality; anything else is Smooth')

  const home = mkdtempSync(join(tmpdir(), 'kb-call-face-'))
  try {
    const store = createStore({ dshHome: async () => home, env: {} })
    assert.equal((await store.readSettings()).faceWaitSeconds, 25)
    assert.equal((await store.readSettings()).use.face, 'kybernos')
    for (const bad of [4, 241, 1.5, '25', null, true]) assert.ok((await store.writeSettings({ faceWaitSeconds: bad })).refused.faceWaitSeconds, String(bad))
    assert.equal((await store.writeSettings({ faceWaitSeconds: 40 })).settings.faceWaitSeconds, 40)
    assert.equal((await store.readSettings()).faceWaitSeconds, 40)
    assert.equal((await store.writeSettings({ use: { face: 'kybernos' }, providers: { kybernos: { quality: 'high' } } })).ok, true)
    assert.equal((await store.writeSettings({ providers: { kybernos: { quality: 'ultra' } } })).ok, false)
    const s = await store.readSettings()
    assert.equal(s.use.face, 'kybernos')
    assert.equal(s.providers.kybernos.quality, 'high')
    ok('the wait for the face is a setting (5 to 240 s, 25 by default); the face provider and its quality are saved and checked')

    // The status says which face, which quality, how long to wait: the page decides from it. Never a secret.
    const call = createCall({ store, dshHome: async () => home, env: {}, cloud: () => null })
    const st = await call.status()
    assert.deepEqual([st.faceProvider, st.faceQuality, st.faceWaitSeconds], ['kybernos', 'high', 40])
    await store.writeSettings({ providers: { kybernos: { quality: 'smooth' } }, faceWaitSeconds: 25 })
    assert.equal((await call.status()).faceQuality, 'smooth')
    ok('/status says the face chosen, its quality (from the settings only) and the wait')
  } finally { rmSync(home, { recursive: true, force: true }) }
}

console.log('kybernos-call face: asking the server')
{
  const server = await startServer((url, body) => {
    if (url === FACE_SESSION_PATH) return [201, { url: 'ws://127.0.0.1:9/ws', token: FACE_TOKEN, quality: body.quality, max_seconds: 120, expires_in: 300 }]
    if (url === FACE_WAKE_PATH) return [202, { state: 'starting' }]
    return [404, { error: 'not_found' }]
  })
  const home = mkdtempSync(join(tmpdir(), 'kb-call-face-'))
  try {
    const store = createStore({ dshHome: async () => home, env: {} })
    let clock = 1000000
    const faces = createFaceSessions({ cloud: () => seamFor(server.api), store, now: () => clock })
    // The quality is the settings', whatever the page asks.
    const a = await faces.session({ purpose: 'test', quality: 'high', url: 'wss://evil.example' })
    assert.equal(a.ok, true, JSON.stringify(a))
    assert.deepEqual([a.quality, a.model, a.asked, a.maxSeconds, a.expiresIn], ['smooth', 'lite', 'smooth', 120, 300])
    assert.equal(server.seen.length, 1)
    assert.deepEqual(server.seen[0].body, { quality: 'smooth', purpose: 'test' })
    assert.equal(server.seen[0].auth, 'Bearer ' + TOKEN)
    assert.equal(JSON.stringify(a).includes(TOKEN), false)
    ok('a session is asked of the server with the account token added there; the quality comes from the settings (Smooth) whatever the page asked, and the answer never carries the account token')

    await store.writeSettings({ providers: { kybernos: { quality: 'high' } } })
    const b = await faces.session({ purpose: 'call' })
    assert.deepEqual([b.ok, b.quality, b.model, b.asked], [true, 'high', 'pro', 'high'])
    assert.deepEqual(server.seen[1].body, { quality: 'high', purpose: 'call' })
    ok('High quality is only asked when the settings say so')
    await store.writeSettings({ providers: { kybernos: { quality: 'smooth' } } })

    const two = await Promise.all([faces.session({}), faces.session({})])
    assert.equal(two[0], two[1])
    assert.equal(server.seen.length, 3)
    ok('two clicks at once share one answer (one session)')

    // Wake: once a minute per quality, whatever the page does.
    const w1 = await faces.wake()
    assert.deepEqual([w1.ok, w1.state, w1.quality], [true, 'requested', 'smooth'])
    const w2 = await faces.wake()
    assert.deepEqual([w2.ok, w2.state], [true, 'recent'])
    assert.equal(server.seen.filter((r) => r.url === FACE_WAKE_PATH).length, 1)
    assert.deepEqual(server.seen.find((r) => r.url === FACE_WAKE_PATH).body, { quality: 'smooth' })
    clock += WAKE_EVERY_MS + 1
    assert.equal((await faces.wake()).state, 'requested')
    await store.writeSettings({ providers: { kybernos: { quality: 'high' } } })
    assert.equal((await faces.wake()).quality, 'high')
    assert.equal(server.seen.filter((r) => r.url === FACE_WAKE_PATH).length, 3)
    ok('the card is woken at most once a minute per quality (a second click, a reopened page, a looping page: no second wake); another quality is its own')
  } finally { rmSync(home, { recursive: true, force: true }); await server.close() }

  // Refusals: each status has a stable code; none of them throws.
  const cases = [[401, 'not-signed-in'], [402, 'no-budget'], [403, 'server-refused'], [404, 'server-too-old'], [429, 'too-many'], [503, 'not-configured'], [500, 'server-error'], [418, 'server-error']]
  for (const [status, code] of cases) {
    const srv = await startServer(() => [status, { error: 'whatever_it_says' }])
    try {
      const faces = createFaceSessions({ cloud: () => seamFor(srv.api), store: null })
      const r = await faces.session({})
      assert.deepEqual([r.ok, r.code], [false, code], String(status))
      if (status !== 404) assert.equal(r.serverCode, 'whatever_it_says', String(status) + ': carries serverCode')
      const w = await faces.wake()
      assert.deepEqual([w.ok, w.code], [false, code], 'wake ' + String(status))
    } finally { await srv.close() }
  }
  // A 403 is `not-in-plan` only for the server's own plan code (`call_not_in_plan`); `workspace_not_allowed` keeps
  // `workspace-refused`, and any other 403 becomes `server-refused` carrying the real `serverCode`.
  for (const [status, error, code] of [
    [403, 'call_not_in_plan', 'not-in-plan'],
    [403, 'workspace_not_allowed', 'workspace-refused'],
    [403, 'some_other_refusal', 'server-refused'],
    [403, 'call_quota_exceeded', 'server-refused'],
    [409, 'call_in_progress', 'call-in-progress'],
    [429, 'call_throttled', 'throttled'],
    [503, 'face_busy', 'face-busy'],
    [503, 'agent_unavailable', 'agent-unavailable']
  ]) {
    const srv = await startServer(() => [status, { error }])
    try {
      const faces = createFaceSessions({ cloud: () => seamFor(srv.api), store: null })
      const r = await faces.session({})
      assert.deepEqual([r.ok, r.code, r.serverCode], [false, code, error], `${status} ${error}`)
      const w = await faces.wake()
      assert.deepEqual([w.ok, w.code, w.serverCode], [false, code, error], `wake ${status} ${error}`)
    } finally { await srv.close() }
  }
  assert.equal(faceRefusal({ status: 403, body: { error: 'call_not_in_plan' } }).code, 'not-in-plan')
  assert.equal(faceRefusal({ status: 403, body: { error: 'workspace_not_allowed' } }).code, 'workspace-refused')
  for (const other of ['some_other_refusal', 'call_quota_exceeded']) {
    const out = faceRefusal({ status: 403, body: { error: other } })
    assert.equal(out.code, 'server-refused', other)
    assert.notEqual(out.code, 'not-in-plan', other)
    assert.equal(out.serverCode, other, other + ': the real server code is carried, not flattened')
    assert.match(out.error, new RegExp(other), other)
  }
  const noCode = faceRefusal({ status: 403, body: null })
  assert.equal(noCode.code, 'server-refused')
  assert.equal(noCode.serverCode, undefined)
  const badCode = faceRefusal({ status: 403, body: { error: 'Weird Code!' } })
  assert.equal(badCode.code, 'server-refused')
  assert.equal(badCode.serverCode, undefined)
  ok('face 403 is « not in plan » only for `call_not_in_plan`: `workspace_not_allowed` keeps its own code, and any other 403 is `server-refused` carrying the real `serverCode` (never flattened to the plan)')
  assert.equal(faceRefusal({ status: 0, error: 'not_connected' }).code, 'not-signed-in')
  assert.equal(faceRefusal({ status: 0, error: 'path_refused' }).code, 'cloud-too-old')
  assert.equal(faceRefusal({ status: 0, error: 'unreachable' }).code, 'server-unreachable')
  const down = createFaceSessions({ cloud: () => seamFor('http://127.0.0.1:1'), store: null })
  assert.equal((await down.session({})).code, 'server-unreachable')
  assert.equal((await createFaceSessions({ cloud: () => null, store: null }).session({})).code, 'no-cloud')
  assert.equal((await createFaceSessions({ cloud: () => seamFor('http://x', { signedIn: false }), store: null }).session({})).code, 'not-signed-in')
  assert.equal((await createFaceSessions({ cloud: () => { throw new Error('boom') }, store: null }).session({})).ok, false)
  // A server that hands out a session this computer will not use (a look-alike host, a bigger card than asked): `bad-session`.
  for (const reply of [{ url: 'wss://evil.example/ws', token: FACE_TOKEN }, { url: 'wss://acme.modal.run/ws', token: FACE_TOKEN, quality: 'high' }, { url: 'wss://acme.modal.run/ws' }, 'nonsense']) {
    const srv = await startServer(() => [201, reply])
    try { assert.equal((await createFaceSessions({ cloud: () => seamFor(srv.api), store: null }).session({})).code, 'bad-session', JSON.stringify(reply)) } finally { await srv.close() }
  }
  ok('every refusal has a stable code (not signed in, budget, plan, too old, too many, not set up, unreachable, no cloud plugin, a session this computer will not use); nothing throws')
}

console.log('kybernos-call face: ' + pass + ' checks')
