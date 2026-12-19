// kybernos-call: the HTTP routes and the host entry (index.js) with a fake web server.
//
//   node packages/kybernos-call/test-routes.mjs
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mountCallRoutes, ROUTES, sameOriginStrict, readJsonBody } from './call-routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { createSpeechFeed } from './speech-feed.mjs'
import { apply, name } from './index.js'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
sessionSource.secret = () => SESSION_SECRET

// A request: method, headers, socket port, and a JSON body.
const makeReq = (method, { origin, referer, port = 3080, body, cookie } = {}) => {
  const chunks = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]
  const req = Readable.from(chunks)
  req.method = method
  req.headers = {}
  if (origin !== undefined) req.headers.origin = origin
  if (referer !== undefined) req.headers.referer = referer
  if (cookie !== undefined) req.headers.cookie = cookie
  req.socket = { localPort: port }
  return req
}
const makeRes = () => {
  const res = { status: null, headers: null, body: '' }
  res.writeHead = (s, h) => { res.status = s; res.headers = h }
  res.end = (b) => { res.body = b === undefined ? '' : b; res.done = true }
  return res
}
const json = (res) => JSON.parse(res.body)

console.log('kybernos-call: origin check')
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'http://127.0.0.1:3080' })), true)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'http://localhost:3080' })), true)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'http://[::1]:3080' })), true)
assert.equal(sameOriginStrict(makeReq('POST', { referer: 'http://127.0.0.1:3080/some/page' })), true)
ok('the page\'s own origin (Origin, or Referer as a fallback) passes')
assert.equal(sameOriginStrict(makeReq('POST')), false)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'https://evil.example' })), false)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'http://127.0.0.1:9999' })), false)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'file:///etc/passwd' })), false)
assert.equal(sameOriginStrict(makeReq('POST', { origin: 'not a url' })), false)
ok('no Origin, another host, another port, a non-http scheme and garbage are all refused')
const forged = makeReq('POST', { origin: 'http://attacker.example:3080' })
forged.headers.host = '127.0.0.1:3080'
assert.equal(sameOriginStrict(forged), false)
ok('a forged Host header does not help: the origin is compared to the socket\'s real port')

console.log('kybernos-call: body reader')
assert.deepEqual(await readJsonBody(makeReq('POST', { body: { a: 1 } })), { a: 1 })
assert.deepEqual(await readJsonBody(makeReq('POST')), {})
assert.deepEqual(await readJsonBody(makeReq('POST', { body: 'not json' })), {})
await assert.rejects(readJsonBody(makeReq('POST', { body: 'x'.repeat(70000) })), /too large/)
ok('a body is parsed, an empty or invalid one is {}, an over-large one is refused (64 KB)')

console.log('kybernos-call: routes')
const registered = new Map()
const effects = []
const webServer = { register: (r) => { registered.set(r.path, r); return () => registered.delete(r.path) } }
const fakeCall = {
  statusCalls: 0,
  status: async () => { fakeCall.statusCalls += 1; return { ok: true, secrets: 'posee' } },
  mint: async (b) => (b && b.fail ? { ok: false, error: 'LiveKit secrets missing' } : { ok: true, room: 'r', body: b }),
  faceSession: async (b) => (b && b.code ? { ok: false, code: b.code, error: 'x' } : { ok: true, url: 'ws://127.0.0.1:1/ws', token: 'T'.repeat(12), body: b }),
  faceWake: async () => ({ ok: true, state: 'requested' }),
  agentTool: async (b) => (b && b.request === 'boom' ? { ok: false, code: 'timeout', error: 'slow' } : (b && b.request === 'empty' ? { ok: false, code: 'bad-request', error: 'x' } : { ok: true, text: 'done', got: b })),
  agentEnd: async (b) => (b && b.callId === 'bad' ? { ok: false, code: 'bad-call-id', error: 'x' } : (b && b.code ? { ok: false, code: b.code, error: 'x' } : { ok: true, ended: 1, got: b })),
  agentSession: async (b) => (b && b.code ? { ok: false, code: b.code, error: 'x' } : { ok: true, url: 'wss://api.cartesia.ai/agents/stream/a', token: 'T'.repeat(12), body: b }),
  agentStart: async (b) => ({ ok: true, started: true, body: b }),
  agentStop: async () => ({ ok: true, stopped: 1 }),
  agentState: async () => ({ ok: true, running: false }),
  utterance: async (b) => (b && b.text === 'bad' ? { ok: false, error: 'unknown session' } : { ok: true, accepted: true })
}
const feed = createSpeechFeed()
const adminCalls = []
const fakeAdmin = {
  everything: async () => ({ ok: true, settings: { language: 'auto' }, keys: { GROQ_API_KEY: { set: true } }, clones: [] }),
  patchSettings: async (patch) => { adminCalls.push(['settings', patch]); return patch && patch.bad ? { ok: false, error: 'invalid settings', refused: { bad: 'x' } } : { ok: true, settings: patch } },
  setKeys: async (patch) => { adminCalls.push(['keys', patch]); return { ok: true, status: {} } },
  test: async (service) => { adminCalls.push(['test', service]); return { ok: service === 'groq', service } },
  cloneSample: async (a) => { adminCalls.push(['clone', a]); return { ok: true, remote: { provider: 'elevenlabs', id: 'Remote12345' } } },
  deleteClone: async (id) => { adminCalls.push(['delete', id]); return { ok: true } },
  avatars: async () => { adminCalls.push(['avatars']); return { ok: true, avatars: [] } },
  photoFace: async (b) => { adminCalls.push(['photo-face', b]); return { ok: true, hasKey: false, face: null } },
  runHealth: async (base, auth) => { adminCalls.push(['health', base, auth]); return { ok: true, checks: [] } },
  engine: async (action) => { adminCalls.push(['engine', action]); return action === 'status' || action === 'install' ? { ok: true, state: 'idle' } : { ok: false, error: 'unknown action' } }
}
const meetingCalls = []
const fakeMeetings = {
  start: async (b) => { meetingCalls.push(['start', b.sessionId]); return { ok: true, meeting: { phase: 'preparing' } } },
  stop: async () => { meetingCalls.push(['stop']); return { ok: true } },
  ask: async (b) => { meetingCalls.push(['ask', b.question]); return { ok: true } },
  dismiss: () => { meetingCalls.push(['dismiss']); return { ok: true } },
  status: (after) => { meetingCalls.push(['status', after]); return { ok: true, meeting: null } }
}
mountCallRoutes(webServer, fakeCall, here, (fn, label) => { effects.push(label); return fn() }, feed, fakeAdmin, fakeMeetings)
assert.deepEqual([...registered.keys()].sort(), Object.values(ROUTES).sort())
assert.equal(effects.length, 21)
for (const path of registered.keys()) assert.match(path, /^\/kybernos-call\//)
ok('twenty-one routes, all under /kybernos-call/, each registered through the plugin\'s effect')
const bare = new Map()
mountCallRoutes({ register: (r) => { bare.set(r.path, r); return () => {} } }, fakeCall, here, (fn) => fn())
assert.equal(bare.size, 12)
assert.equal(bare.has(ROUTES.speech), false)
for (const p of [ROUTES.settings, ROUTES.keys, ROUTES.test, ROUTES.clone]) assert.equal(bare.has(p), false)
ok('without a session event source there is no speech route (a call keeps the worker\'s own voice model), and without the admin part no settings routes')
const run = async (path, req) => { const res = makeRes(); await registered.get(path).handler(req, res); return res }

let res = await run(ROUTES.status, makeReq('GET'))
assert.equal(res.status, 200)
assert.deepEqual(json(res), { ok: true, secrets: 'posee' })
res = await run(ROUTES.status, makeReq('POST'))
assert.equal(res.status, 405)
ok('status: GET answers, other methods get 405, and it needs no origin (it holds no secret)')

for (const path of [ROUTES.token, ROUTES.agent, ROUTES.agentSession, ROUTES.agentEnd, ROUTES.agentTool, ROUTES.voiceSaid, ROUTES.faceSession, ROUTES.faceWake, ROUTES.utterance, ROUTES.meeting]) {
  res = await run(path, makeReq('GET'))
  assert.equal(res.status, 405, path)
  res = await run(path, makeReq('POST', { body: {} }))
  assert.equal(res.status, 403, path)
  assert.equal(json(res).error, 'origin refused')
  res = await run(path, makeReq('POST', { origin: 'https://evil.example', body: {} }))
  assert.equal(res.status, 403, path)
}
ok('token, agent, agent-session, agent-end, face-session, face-wake, utterance: GET → 405, no or foreign origin → 403 (before anything is read or done)')

const same = { origin: 'http://127.0.0.1:3080', cookie: sessionCookie('127.0.0.1:3080') }
res = await run(ROUTES.meeting, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: { action: 'start' } }))
assert.equal(res.status, 401, 'the meeting listener starts a program and spends the Groq key: an Origin alone is not enough')
assert.deepEqual(meetingCalls, [])
for (const action of ['start', 'stop', 'ask', 'dismiss', 'status']) {
  res = await run(ROUTES.meeting, makeReq('POST', { ...same, body: { action, sessionId: 'session-abcdefabcdef', question: 'q', after: 2 } }))
  assert.equal(res.status, 200, action)
}
assert.deepEqual(meetingCalls.map((c) => c[0]), ['start', 'stop', 'ask', 'dismiss', 'status'])
res = await run(ROUTES.meeting, makeReq('POST', { ...same, body: { action: 'erase' } }))
assert.equal(res.status, 400)
ok('meeting: the signed page only; start, stop, ask, dismiss and status reach the meeting assistant, anything else is 400')
const pageOnlyOrigin = { origin: 'http://127.0.0.1:3080' }
res = await run(ROUTES.agentSession, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: { language: 'fr' } }))
assert.equal(res.status, 401, 'a forged Origin alone is not a login: the speech session is what a call costs')
res = await run(ROUTES.agentSession, makeReq('POST', { ...same, body: { language: 'fr' } }))
assert.equal(res.status, 200)
assert.equal(json(res).body.language, 'fr')
res = await run(ROUTES.agentSession, makeReq('POST', { ...same, body: { code: 'not-signed-in' } }))
assert.equal(res.status, 401, 'signed out of Kybernos: 401 with the code the page words')
assert.equal(json(res).code, 'not-signed-in')
res = await run(ROUTES.agentSession, makeReq('POST', { ...same, body: { code: 'no-budget' } }))
assert.equal(res.status, 503)
ok('agent-session: the signed session is needed; the session is served, and a refusal keeps its code (401 signed out, 503 otherwise)')
res = await run(ROUTES.agentEnd, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: { callId: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' } }))
assert.equal(res.status, 401, 'a forged Origin alone cannot end a call either')
res = await run(ROUTES.agentEnd, makeReq('POST', { ...same, body: { callId: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' } }))
assert.equal(res.status, 200)
assert.deepEqual(json(res).got, { callId: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' })
res = await run(ROUTES.agentEnd, makeReq('POST', { ...same, body: { callId: 'bad' } }))
assert.equal(res.status, 400, 'an id that is not one: 400')
res = await run(ROUTES.agentEnd, makeReq('POST', { ...same, body: { code: 'not-signed-in' } }))
assert.equal(res.status, 401)
res = await run(ROUTES.agentEnd, makeReq('POST', { ...same, body: { code: 'server-unreachable' } }))
assert.equal(res.status, 503)
ok('agent-end: the signed session is needed; the id goes to the host, a bad id is 400, signed out 401, the rest 503')
res = await run(ROUTES.agentTool, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: { request: 'hi' } }))
assert.equal(res.status, 401, 'a forged Origin alone cannot make the session work')
res = await run(ROUTES.agentTool, makeReq('POST', { ...same, body: { sessionId: 'session-aaaaaaaa', request: 'hi' } }))
assert.equal(res.status, 200)
assert.deepEqual(json(res).got, { sessionId: 'session-aaaaaaaa', request: 'hi' })
res = await run(ROUTES.agentTool, makeReq('POST', { ...same, body: { request: 'empty' } }))
assert.equal(res.status, 400)
res = await run(ROUTES.agentTool, makeReq('POST', { ...same, body: { request: 'boom' } }))
assert.equal(res.status, 502, 'a turn that did not come back is a refusal the page words, not a crash')
assert.equal(json(res).code, 'timeout')
ok('agent-tool: the signed session is needed; the request goes to the host, a bad request is 400, a turn that failed is 502 with its code')
res = await run(ROUTES.faceSession, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: { purpose: 'call' } }))
assert.equal(res.status, 401, 'a forged Origin alone is not a login: the face is what a card that runs costs')
res = await run(ROUTES.faceWake, makeReq('POST', { origin: 'http://127.0.0.1:3080', body: {} }))
assert.equal(res.status, 401, 'nor can it wake a card')
res = await run(ROUTES.faceSession, makeReq('POST', { ...same, body: { purpose: 'test' } }))
assert.equal(res.status, 200)
assert.equal(json(res).body.purpose, 'test')
res = await run(ROUTES.faceSession, makeReq('POST', { ...same, body: { code: 'not-signed-in' } }))
assert.equal(res.status, 401)
res = await run(ROUTES.faceSession, makeReq('POST', { ...same, body: { code: 'no-budget' } }))
assert.equal(res.status, 503)
assert.equal(json(res).code, 'no-budget')
res = await run(ROUTES.faceWake, makeReq('POST', { ...same, body: {} }))
assert.equal(res.status, 200)
assert.equal(json(res).state, 'requested')
ok('face-session and face-wake: the signed session is needed; the face is served, a refusal keeps its code (401 signed out, 503 otherwise), the wake answers its state')
res = await run(ROUTES.token, makeReq('POST', { ...same, body: { sessionId: 'session-aaaaaaaa' } }))
assert.equal(res.status, 200)
assert.equal(json(res).body.sessionId, 'session-aaaaaaaa')
res = await run(ROUTES.token, makeReq('POST', { ...same, body: { fail: true } }))
assert.equal(res.status, 503)
res = await run(ROUTES.token, makeReq('POST', { ...same, body: 'x'.repeat(70000) }))
assert.equal(res.status, 400)
ok('token: 200 with the minted answer, 503 when it cannot mint, 400 on an over-large body')

for (const [action, expected] of [['start', 'started'], ['stop', 'stopped'], ['status', 'running']]) {
  res = await run(ROUTES.agent, makeReq('POST', { ...same, body: { action } }))
  assert.equal(res.status, 200)
  assert.ok(expected in json(res), action)
}
res = await run(ROUTES.agent, makeReq('POST', { ...same, body: {} }))
assert.equal(res.status, 200)
assert.ok('running' in json(res))
res = await run(ROUTES.agent, makeReq('POST', { ...same, body: { action: 'format-disk' } }))
assert.equal(res.status, 400)
ok('agent: start / stop / status, "status" by default, an unknown action is 400')

res = await run(ROUTES.utterance, makeReq('POST', { ...same, body: { sessionId: 'session-aaaaaaaa', text: 'hi' } }))
assert.equal(res.status, 200)
res = await run(ROUTES.utterance, makeReq('POST', { ...same, body: { text: 'bad' } }))
assert.equal(res.status, 400)
ok('utterance: 200 when accepted, 400 when the host refuses it')

console.log('kybernos-call: the settings routes')
res = await run(ROUTES.settings, makeReq('GET'))
assert.equal(res.status, 200)
assert.deepEqual(Object.keys(json(res)).sort(), ['clones', 'keys', 'ok', 'settings'])
ok('settings: GET says what is set (no secret in it), and needs no origin')
for (const path of [ROUTES.settings, ROUTES.keys, ROUTES.test, ROUTES.clone]) {
  res = await run(path, makeReq('POST', { body: {} }))
  assert.equal(res.status, 403, path)
  res = await run(path, makeReq('POST', { origin: 'https://evil.example', body: {} }))
  assert.equal(res.status, 403, path)
  res = await run(path, makeReq('PUT', { ...same, body: {} }))
  assert.equal(res.status, 405, path)
}
for (const path of [ROUTES.keys, ROUTES.test, ROUTES.clone, ROUTES.avatars, ROUTES.engine, ROUTES.photoFace]) {
  // L1-01: the right Origin alone is what a local program sends; the writes need the signed cookie on top of it.
  res = await run(path, makeReq('POST', { ...pageOnlyOrigin, body: {} }))
  assert.equal(res.status, 401, path)
  assert.equal(json(res).error, 'sign-in required')
}
assert.equal(adminCalls.length, 0, 'a request without the signed cookie reached nothing')
for (const path of [ROUTES.keys, ROUTES.test, ROUTES.clone, ROUTES.avatars, ROUTES.engine, ROUTES.photoFace]) {
  res = await run(path, makeReq('POST', { ...same, body: {} }))
  assert.notEqual(res.status, 401, path)
  assert.notEqual(res.status, 403, path)
}
adminCalls.length = 0
ok('settings, keys, test, clone: no origin or a foreign one is 403 and nothing is done; other methods are 405')
ok('keys, test, clone, avatars, engine, photo-face: the right Origin without the signed cookie is 401 (a local program is not signed in)')
res = await run(ROUTES.settings, makeReq('POST', { ...same, body: { patch: { language: 'es' } } }))
assert.equal(res.status, 200)
assert.deepEqual(adminCalls.pop(), ['settings', { language: 'es' }])
res = await run(ROUTES.settings, makeReq('POST', { ...same, body: { patch: { bad: true } } }))
assert.equal(res.status, 400)
assert.deepEqual(json(res).refused, { bad: 'x' })
res = await run(ROUTES.keys, makeReq('POST', { ...same, body: { patch: { GROQ_API_KEY: 'gsk_secretvalue' } } }))
assert.equal(res.status, 200)
assert.equal(res.body.includes('gsk_secretvalue'), false)
assert.deepEqual(adminCalls.pop(), ['keys', { GROQ_API_KEY: 'gsk_secretvalue' }])
ok('a settings change and a key change go through with the same origin; a refused change is 400 with the reason; the answer repeats no secret')
res = await run(ROUTES.test, makeReq('POST', { ...same, body: { service: 'groq' } }))
assert.equal(res.status, 200)
res = await run(ROUTES.test, makeReq('POST', { ...same, body: { service: 'livekit' } }))
assert.equal(res.status, 400)
ok('test: ok is 200, not ok is 400 with the service named')
res = await run(ROUTES.clone, makeReq('POST', { ...same, body: { rootId: 'root-1', voiceId: 'v-1', name: 'Claire' } }))
assert.equal(res.status, 200)
assert.deepEqual(adminCalls.pop(), ['clone', { rootId: 'root-1', voiceId: 'v-1', name: 'Claire' }])
res = await run(ROUTES.clone, makeReq('POST', { ...same, body: { action: 'delete', voiceId: 'v-1' } }))
assert.deepEqual(adminCalls.pop(), ['delete', 'v-1'])
res = await run(ROUTES.keys, makeReq('POST', { ...same, body: 'x'.repeat(40000) }))
assert.equal(res.status, 400)
ok('clone: creates or (with action "delete") deletes; an over-large body is 400')

const callsBefore = adminCalls.length
for (const path of [ROUTES.avatars, ROUTES.health, ROUTES.engine]) {
  res = await run(path, makeReq('POST', { body: {} }))
  assert.equal(res.status, 403, path)
  res = await run(path, makeReq('POST', { origin: 'https://evil.example', body: {} }))
  assert.equal(res.status, 403, path)
  res = await run(path, makeReq('GET', same))
  assert.equal(res.status, 405, path)
}
assert.equal(adminCalls.length, callsBefore)
assert.equal(ROUTES.preset, undefined, 'presets are gone: setups replaced them (2026-12-06)')
res = await run(ROUTES.avatars, makeReq('POST', { ...same, body: {} }))
assert.equal(res.status, 200)
adminCalls.pop()
res = await run(ROUTES.engine, makeReq('POST', { ...same, body: { action: 'install' } }))
assert.equal(res.status, 200)
assert.deepEqual(adminCalls.pop(), ['engine', 'install'])
res = await run(ROUTES.engine, makeReq('POST', { ...same, body: { action: 'format-disk' } }))
assert.equal(res.status, 400)
adminCalls.pop()
ok('avatars, health and engine: same origin and the signed cookie; an unknown engine action is 400')
const adminBefore = adminCalls.length
res = await run(ROUTES.health, makeReq('POST', { origin: 'http://127.0.0.1:3099', port: 3099, body: {} }))
assert.equal(res.status, 401)
assert.equal(adminCalls.length, adminBefore, 'the health check, which spends the owner\'s keys, needs the signed cookie')
const healthCookie = sessionCookie('127.0.0.1:3099')
res = await run(ROUTES.health, makeReq('POST', { origin: 'http://127.0.0.1:3099', port: 3099, cookie: healthCookie, body: {} }))
assert.equal(res.status, 200)
assert.deepEqual(adminCalls.pop(), ['health', 'http://127.0.0.1:3099', { cookie: healthCookie, setup: null }])
res = await run(ROUTES.health, makeReq('POST', { origin: 'http://127.0.0.1:3099', port: 3099, cookie: healthCookie, body: { setup: 'kybernos-video' } }))
assert.deepEqual(adminCalls.pop(), ['health', 'http://127.0.0.1:3099', { cookie: healthCookie, setup: 'kybernos-video' }], 'the setup to check is passed on')
ok('the health check asks this DSH\'s own voice engine, at the address of the socket the request came in on, and hands the page\'s own cookie on (the core\'s voice routes want it)')
// A page open on `localhost` holds a cookie named for that address; the engine (0.2.3-alpha.2 and later) judges the cookie against the address that is called.
const signedFor = []
fakeCall.sessionCookie = async (authority) => { signedFor.push(authority); return { cookie: 'dsh-auth-loopback=signed', base: 'http://' + authority } }
const asLocalhost = (cookie) => { const req = makeReq('POST', { origin: 'http://localhost:3099', port: 3099, cookie, body: {} }); req.headers.host = 'localhost:3099'; return req }
res = await run(ROUTES.health, asLocalhost(undefined))
assert.equal(res.status, 401)
assert.equal(signedFor.length, 0, 'no session is signed for a caller that has none')
res = await run(ROUTES.health, asLocalhost(sessionCookie('localhost:3099')))
assert.equal(res.status, 200)
assert.deepEqual(adminCalls.pop(), ['health', 'http://127.0.0.1:3099', { cookie: 'dsh-auth-loopback=signed', setup: null }])
assert.deepEqual(signedFor, ['127.0.0.1:3099'])
delete fakeCall.sessionCookie
ok('a signed-in page open on localhost: the internal calls get a cookie signed for the loopback address')

console.log('kybernos-call: the speech route')
feed.register('room-speak', 'session-aaaaaaaa')
feed.ingest('session-aaaaaaaa', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Hello from the session.' }] } } })
const withUrl = (path, query, req) => { req.url = path + '?' + query; return req }
res = await run(ROUTES.speech, makeReq('POST'))
assert.equal(res.status, 405)
res = await run(ROUTES.speech, withUrl(ROUTES.speech, 'room=room-speak', makeReq('GET')))
assert.equal(res.status, 403)
res = await run(ROUTES.speech, withUrl(ROUTES.speech, 'room=room-speak', makeReq('GET', { origin: 'https://evil.example' })))
assert.equal(res.status, 403)
ok('speech: it is the session\'s own text, so GET needs the same origin too (no origin or a foreign one is 403)')
res = await run(ROUTES.speech, withUrl(ROUTES.speech, 'room=room-speak&after=0&wait=0', makeReq('GET', same)))
assert.equal(res.status, 200)
assert.deepEqual(json(res).items, [{ seq: 1, kind: 'text', text: 'Hello from the session.' }])
res = await run(ROUTES.speech, withUrl(ROUTES.speech, 'room=room-speak&after=1&wait=0', makeReq('GET', same)))
assert.deepEqual(json(res).items, [])
res = await run(ROUTES.speech, withUrl(ROUTES.speech, 'room=unknown-room&wait=0', makeReq('GET', same)))
assert.equal(json(res).known, false)
ok('speech: the items after "after", an empty list when nothing is new, known:false for a room the host does not follow')
for (const bad of ['', 'room=a', 'room=has space!', 'room=' + 'x'.repeat(65)]) {
  res = await run(ROUTES.speech, withUrl(ROUTES.speech, bad, makeReq('GET', same)))
  assert.equal(res.status, 400, bad)
}
ok('speech: a missing or malformed room is 400')
const longPoll = run(ROUTES.speech, withUrl(ROUTES.speech, 'room=room-speak&after=1&wait=5000', makeReq('GET', same)))
await new Promise((resolve) => setTimeout(resolve, 40))
feed.ingest('session-aaaaaaaa', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'And more.' }] } } })
res = await longPoll
assert.deepEqual(json(res).items.map((i) => i.text), ['And more.'])
ok('speech: a long poll answers as soon as the assistant writes')

res = await run(ROUTES.vendor, makeReq('GET'))
assert.equal(res.status, 200)
assert.equal(res.headers['content-type'], 'text/javascript; charset=utf-8')
assert.ok(Buffer.isBuffer(res.body) && res.body.length > 100000)
assert.ok(String(res.body.subarray(0, 4000)).length > 0)
res = await run(ROUTES.vendor, makeReq('HEAD'))
assert.equal(res.status, 200)
assert.equal(res.body, '')
res = await run(ROUTES.vendor, makeReq('POST'))
assert.equal(res.status, 405)
ok('vendor: the SDK is served on GET (a real, large file), HEAD has no body, POST is 405')

console.log('kybernos-call: host entry')
assert.equal(name, 'kybernos-call')
const logs = []
const origLog = console.log
console.log = (...a) => { logs.push(a.join(' ')) }
try {
  // webServer already there
  const effects1 = []
  const reg1 = new Map()
  apply({ get: (n) => (n === 'webServer' ? { register: (r) => { reg1.set(r.path, r); return () => {} } } : undefined), inject: () => { throw new Error('should not inject') }, effect: (fn, l) => { effects1.push(l); return fn() } })
  // The worker's check is published for the core's voice routes, and withdrawn when the plugin stops.
  const slot = Symbol.for('kybernos.callWorkerToken')
  delete globalThis[slot]
  const disposers = []
  apply({ get: (n) => (n === 'webServer' ? { register: () => () => {} } : undefined), inject: () => {}, effect: (fn) => { const off = fn(); if (typeof off === 'function') disposers.push(off); return off } })
  const published = globalThis[slot]
  assert.equal(typeof published, 'function')
  assert.equal(published({ headers: { 'x-kybernos-call-token': 'nothing was started' } }), false)
  assert.equal(published({ headers: {} }), false)
  disposers.forEach((off) => off())
  assert.equal(globalThis[slot], undefined)
  // webServer arrives later
  const reg2 = new Map()
  let injected = null
  apply({ get: () => undefined, inject: (list, cb) => { injected = list; cb({ webServer: { register: (r) => { reg2.set(r.path, r); return () => {} } } }) }, effect: (fn) => fn() })
  // with the session event source: the speech route, fed by the events
  const handlers = new Map()
  const reg3 = new Map()
  apply({ get: (n) => (n === 'webServer' ? { register: (r) => { reg3.set(r.path, r); return () => {} } } : undefined), inject: () => {}, effect: (fn) => fn(), on: (event, fn) => { handlers.set(event, fn); return () => {} } })
  assert.equal(reg3.size, 21)
  assert.equal(typeof handlers.get('session/event'), 'function')
  // a broken event source must not stop it
  const reg4 = new Map()
  apply({ get: (n) => (n === 'webServer' ? { register: (r) => { reg4.set(r.path, r); return () => {} } } : undefined), inject: () => {}, effect: (fn) => fn(), on: () => { throw new Error('no events here') } })
  assert.equal(reg4.size, 20)
  // a broken context must not throw
  apply(undefined)
  apply({ get: () => { throw new Error('boom') } })
  console.log = origLog
  assert.equal(reg1.size, 20)
  assert.equal(reg1.has(ROUTES.speech), false)
  assert.equal(reg1.has(ROUTES.settings), true)
  assert.deepEqual(injected, ['webServer'])
  assert.equal(reg2.size, 20)
  ok('apply mounts its routes (nine without a session event source) when the web server is there, or as soon as it is injected')
  ok('with the session event source apply also mounts the speech route and listens to session/event; if listening fails it still mounts the rest')
  ok('apply never throws, even with a missing or broken context (a bundle must never stop DSH from starting)')
  assert.ok(logs.some((l) => /disabled/.test(l)))
  ok('and it says it is disabled instead of staying silent')
} finally {
  console.log = origLog
}
console.log('\nkybernos-call routes: ' + pass + ' checks')
