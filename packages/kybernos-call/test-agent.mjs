// kybernos-call: the "full agent" way of calling, host half (call-agent.mjs): the session asked of the Kybernos server through the cloud seam.
// A fake Kybernos server and a fake speech agent (lib-fake-agent.mjs) stand in; nothing leaves this computer, nothing is paid.
//   node packages/kybernos-call/test-agent.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AGENT_SESSION_PATH, CALL_END_PATH, cleanSession, createAgentSessions, refusal, socketUrlOk } from './call-agent.mjs'
import { createStore } from './call-store.mjs'
import { startFakeAgent, startFakeSessionServer } from './lib-fake-agent.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// The cloud seam as kybernos-cloud gives it: the account bearer is added HERE, the caller never sees it, one path is allowed.
const TOKEN = 'kyd_' + 'a'.repeat(40)
const seamFor = (api, { signedIn = true } = {}) => Object.freeze({
  version: 1,
  workspace: () => (signedIn ? 'ws_main' : null),
  call: async (path, options) => {
    if (path !== AGENT_SESSION_PATH && path !== CALL_END_PATH) return { status: 0, body: null, error: 'path_refused' }
    if (!signedIn) return { status: 0, body: null, error: 'not_connected' }
    try {
      const res = await fetch(api + path, { method: options.method, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(options.body) })
      let body = null
      try { body = await res.json() } catch (e) { body = null }
      return { status: res.status, body }
    } catch (e) { return { status: 0, body: null, error: 'unreachable' } }
  }
})

console.log('kybernos-call agent: what the page may connect to')
{
  for (const good of ['wss://api.cartesia.ai/agents/stream/abc', 'wss://eu.api.cartesia.ai/x', 'ws://127.0.0.1:9000/agents/stream/a', 'ws://localhost:1/a']) assert.equal(socketUrlOk(good), true, good)
  for (const bad of ['ws://api.cartesia.ai/a', 'wss://cartesia.ai.evil.example/a', 'wss://evilcartesia.ai/a', 'wss://evil.example/a', 'https://api.cartesia.ai/a', 'wss://user:pw' + String.fromCharCode(64) + 'api.cartesia.ai/a', 'wss://api.cartesia.ai/a?x=1', 'wss://api.cartesia.ai/a#f', 'ws://192.168.1.5/a', 'ws://evil.example/a', 'javascript:alert(1)', '', null, undefined, 42]) assert.equal(socketUrlOk(bad), false, String(bad))
  ok('only the speech service\'s own wss:// sockets (or a loopback ws:// for a stand-in) are accepted: no look-alike host, no credentials, no query, no other scheme')

  const good = { url: 'wss://api.cartesia.ai/agents/stream/abc', token: 'tok-' + 'x'.repeat(30), version: '2026-08-14', call_id: 'call_1', voice_id: 'v-1', introduction: 'Hi\u0007 there', max_seconds: 180, expires_in: 600, secret_extra: 'nope', api_key: 'sk-leak' }
  assert.deepEqual(cleanSession(good), { url: good.url, token: good.token, version: '2026-08-14', callId: 'call_1', voiceId: 'v-1', introduction: 'Hi  there', maxSeconds: 180, expiresIn: 600 })
  assert.equal(JSON.stringify(cleanSession(good)).includes('sk-leak'), false)
  assert.equal(cleanSession({ url: good.url, token: good.token }).version, '2026-08-14')
  assert.deepEqual(Object.keys(cleanSession({ url: good.url, token: good.token, max_seconds: 5, expires_in: 99999, voice_id: '../x', call_id: '' })).sort(), ['token', 'url', 'version'])
  for (const bad of [null, [], 'x', {}, { url: good.url }, { token: good.token }, { url: 'wss://evil.example/a', token: good.token }, { url: good.url, token: 'short' }, { url: good.url, token: 'bad token with spaces' }]) assert.equal(cleanSession(bad), null, JSON.stringify(bad))
  ok('only the fields the page needs are kept, each cut to its shape; an unusable session is null and nothing else the server added gets through')
}

console.log('kybernos-call agent: asking the server')
{
  const agent = await startFakeAgent()
  const server = await startFakeSessionServer({ bearer: TOKEN, agentUrl: agent.url, agentToken: agent.token })
  const home = mkdtempSync(join(tmpdir(), 'kb-call-agent-'))
  try {
    const store = createStore({ dshHome: async () => home, env: {} })
    const sessions = createAgentSessions({ cloud: () => seamFor(server.api), store })
    assert.equal(sessions.signedIn(), true)
    const a = await sessions.mint({ language: 'fr', name: 'Scout\u0000 ', purpose: 'test' })
    assert.equal(a.ok, true, JSON.stringify(a))
    assert.deepEqual(Object.keys(a).sort(), ['callId', 'expiresIn', 'introduction', 'maxSeconds', 'ok', 'token', 'url', 'version', 'voiceId'])
    assert.equal(server.seen.requests.length, 1)
    const req = server.seen.requests[0]
    assert.deepEqual([req.method, req.url, req.auth], ['POST', '/v1/calls/agent-sessions', 'Bearer ' + TOKEN])
    assert.deepEqual(req.body, { language: 'fr', purpose: 'test', name: 'Scout' })
    assert.equal(JSON.stringify(a).includes(TOKEN), false)
    ok('the host asks the server for ONE session (language, purpose, the name), the account token is added by the cloud seam, and the answer never carries it')

    const b = await sessions.mint({})
    assert.equal(b.ok, true)
    assert.deepEqual(server.seen.requests[1].body, { language: 'auto', purpose: 'call' })
    await store.writeSettings({ language: 'es' })
    await sessions.mint({ language: 'Klingon!', purpose: 'whatever' })
    assert.deepEqual(server.seen.requests[2].body, { language: 'es', purpose: 'call' })
    ok('what the surface did not say is filled from Settings › Audio & Video Calls (the call language), a bad language is replaced, an unknown purpose is a plain call')

    const [x, y] = await Promise.all([sessions.mint({}), sessions.mint({})])
    assert.equal(server.seen.requests.length, 4)
    assert.equal(x, y)
    ok('two clicks at once make ONE request and share one session (one session is one bill)')

    // The session really leads to the fake agent: the page's own side of the protocol, in node's WebSocket.
    const ws = new WebSocket(a.url + '?cartesia_version=' + a.version + '&access_token=' + encodeURIComponent(a.token))
    const got = []
    await new Promise((resolve, reject) => {
      ws.onopen = () => ws.send(JSON.stringify({ event: 'start', stream_id: 's1', config: { input_format: 'pcm_16000', output_audio_delivery: 'speaking_pace', voice_id: a.voiceId }, agent: { introduction: a.introduction } }))
      ws.onmessage = (ev) => { got.push(JSON.parse(ev.data)); if (got.length === 4) resolve() }
      ws.onerror = () => reject(new Error('socket error'))
      setTimeout(() => reject(new Error('no agent answer')), 4000)
    })
    assert.equal(got[0].event, 'ack')
    assert.deepEqual(got.slice(1).map((m) => m.event), ['media_output', 'media_output', 'media_output'])
    assert.equal(agent.seen.upgrades[0].token, agent.token)
    assert.equal(agent.seen.messages[0].config.voice_id, 'voice-test-1')
    ws.close(1000, 'session completed')
    await new Promise((r) => setTimeout(r, 100))
    assert.deepEqual(agent.seen.closed, [1000])
    ok('the session leads to the (fake) speech agent: start, ack, the agent\'s voice, and a clean close')
  } finally {
    rmSync(home, { recursive: true, force: true })
    await agent.close(); await server.close()
  }
}

console.log('kybernos-call agent: when it cannot be had')
{
  const cases = [
    ['signed out (the seam says so)', () => createAgentSessions({ cloud: () => seamFor('http://127.0.0.1:1', { signedIn: false }) }), 'not-signed-in'],
    ['no cloud plugin at all', () => createAgentSessions({ cloud: () => null }), 'no-cloud'],
    ['a cloud plugin that does not know the path', () => createAgentSessions({ cloud: () => ({ call: async () => ({ status: 0, body: null, error: 'path_refused' }), workspace: () => 'w' }) }), 'cloud-too-old'],
    ['a seam that throws', () => createAgentSessions({ cloud: () => ({ call: async () => { throw new Error('boom') }, workspace: () => 'w' }) }), 'server-unreachable'],
    ['a server that cannot be reached', () => createAgentSessions({ cloud: () => seamFor('http://127.0.0.1:1') }), 'server-unreachable']
  ]
  for (const [what, make, code] of cases) { const out = await make().mint({}); assert.equal(out.ok, false, what); assert.equal(out.code, code, what + ': ' + JSON.stringify(out)) }
  for (const [status, error, code, extra] of [[401, 'unauthenticated', 'not-signed-in'], [402, 'call_budget_exhausted', 'no-budget'], [403, 'call_not_in_plan', 'not-in-plan'], [404, 'not_found', 'server-too-old'], [429, 'call_daily_cap', 'too-many', { retryAfter: 3600 }], [503, 'not_configured', 'not-configured'], [500, 'oops', 'server-error']]) {
    const server = await startFakeSessionServer({ status, error, retryAfter: extra === undefined ? undefined : 3600 })
    try {
      const out = await createAgentSessions({ cloud: () => seamFor(server.api) }).mint({})
      assert.equal(out.ok, false, String(status))
      assert.equal(out.code, code, String(status) + ' ' + JSON.stringify(out))
      assert.equal(typeof out.error, 'string')
      if (extra !== undefined) assert.equal(out.retryAfter, 3600)
      if (status !== 404 && status !== 500 && status !== 401) assert.equal(out.serverCode, error)
    } finally { await server.close() }
  }
  for (const [status, error, code, serverCode] of [[409, 'call_in_progress', 'call-in-progress'], [429, 'call_throttled', 'throttled'], [429, 'call_daily_cap', 'too-many'], [503, 'agent_unavailable', 'agent-unavailable'], [503, 'face_busy', 'face-busy'], [503, 'not_configured', 'not-configured'], [403, 'workspace_not_allowed', 'workspace-refused'], [403, 'call_not_in_plan', 'not-in-plan'], [403, 'some_other_refusal', 'server-refused'], [403, 'call_quota_exceeded', 'server-refused']]) {
    const server = await startFakeSessionServer({ status, error, retryAfter: status === 409 || error === 'call_daily_cap' ? 120 : undefined })
    try {
      const out = await createAgentSessions({ cloud: () => seamFor(server.api) }).mint({})
      assert.equal(out.code, code, status + ' ' + error + ' ' + JSON.stringify(out))
      assert.equal(out.serverCode, error)
      if (status === 409 || error === 'call_daily_cap') assert.equal(out.retryAfter, 120, error + ': the wait the server gave is passed on')
    } finally { await server.close() }
  }
  ok('the server\'s own refusals each get their own code: 409 call_in_progress, 429 call_daily_cap and call_throttled, 503 not_configured, agent_unavailable and face_busy, 403 call_not_in_plan and workspace_not_allowed')
  ok('every way it can fail has a stable code the page words (signed out, no cloud plugin, too old, unreachable, no budget, not in plan, too many today, not set up, server error)')

  const evil = await startFakeSessionServer({ agentUrl: 'wss://evil.example/agents/stream/a', agentToken: 'tok-' + 'x'.repeat(20) })
  const bare = await startFakeSessionServer({ agentUrl: 'ws://127.0.0.1:9/a', agentToken: 'short' })
  try {
    assert.equal((await createAgentSessions({ cloud: () => seamFor(evil.api) }).mint({})).code, 'bad-session')
    assert.equal((await createAgentSessions({ cloud: () => seamFor(bare.api) }).mint({})).code, 'bad-session')
    ok('a session that points anywhere but the speech service (or has no usable token) is refused: the page is never sent to an address the server made up')
  } finally { await evil.close(); await bare.close() }

  // A 403 is `not-in-plan` only for the server's own plan code (`call_not_in_plan`); any other 403 keeps its real code.
  assert.equal(refusal({ status: 403, body: { error: 'call_not_in_plan' } }).code, 'not-in-plan')
  assert.equal(refusal({ status: 403, body: { error: 'workspace_not_allowed' } }).code, 'workspace-refused')
  for (const other of ['some_other_refusal', 'call_quota_exceeded']) {
    const out = refusal({ status: 403, body: { error: other } })
    assert.equal(out.code, 'server-refused', other)
    assert.notEqual(out.code, 'not-in-plan', other)
    assert.equal(out.serverCode, other, other + ': the real server code is carried, not flattened')
    assert.match(out.error, new RegExp(other), other)
  }
  const noCode = refusal({ status: 403, body: null })
  assert.equal(noCode.code, 'server-refused')
  assert.equal(noCode.serverCode, undefined)
  ok('a 403 is « not in plan » only for `call_not_in_plan`: `workspace_not_allowed` keeps its own code, and any other 403 is `server-refused` carrying the real `serverCode` (never flattened to the plan)')
  assert.equal(refusal({ status: 418, body: { error: 'Weird Code!' } }).code, 'server-error')
  assert.equal(refusal({ status: 418, body: { error: 'Weird Code!' } }).serverCode, undefined)
  assert.equal(createAgentSessions({ cloud: () => { throw new Error('x') } }).signedIn(), false)
  ok('a server\'s own error code is passed on only when it looks like one; a cloud lookup that throws just means "not signed in"')
}

console.log('kybernos-call agent: telling the server a call is over')
{
  const agent = await startFakeAgent()
  const server = await startFakeSessionServer({ bearer: TOKEN, agentUrl: agent.url, agentToken: agent.token, oneAtATime: true })
  try {
    const sessions = createAgentSessions({ cloud: () => seamFor(server.api) })
    const a = await sessions.mint({ purpose: 'test' })
    assert.equal(a.ok, true)
    assert.match(a.callId, /^[0-9a-f-]{36}$/)
    assert.deepEqual(sessions.openCalls(), [a.callId])
    const done = await sessions.end({ callId: a.callId })
    assert.deepEqual(done, { ok: true, ended: 1 })
    const req = server.seen.requests[server.seen.requests.length - 1]
    assert.deepEqual([req.method, req.url, req.auth, req.body], ['POST', '/v1/calls/end', 'Bearer ' + TOKEN, { call_id: a.callId }])
    assert.deepEqual(sessions.openCalls(), [])
    assert.deepEqual(await sessions.end({ callId: a.callId }), { ok: true, ended: 0 }, 'saying it twice changes nothing and is a success')
    assert.deepEqual(await sessions.end('6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55'), { ok: true, ended: 0 }, 'a call the server does not know (404) leaves nothing to end')
    ok('the host ends a call with its id (the account token added by the seam), twice is harmless, an unknown call is « nothing left to end »')

    for (const bad of [undefined, null, {}, { callId: 'x' }, { callId: '../../etc' }, { callId: 42 }, '']) {
      const before = server.seen.requests.length
      const out = await sessions.end(bad)
      assert.equal(out.ok, false)
      assert.equal(out.code, 'bad-call-id')
      assert.equal(server.seen.requests.length, before, 'a bad id never reaches the server (an end without an id would close every call of the person)')
    }
    ok('an id that is not a call id is refused here: the request that would end every open call is never sent')

    // A session never closed (the browser died) is ended before the next one is asked for; one opened elsewhere is not ours.
    const first = await sessions.mint({})
    assert.equal(first.ok, true)
    const second = await sessions.mint({})
    assert.equal(second.ok, true, JSON.stringify(second))
    assert.deepEqual(server.seen.ends.slice(-1), [first.callId], 'the first, never closed, was ended by the host')
    const elsewhere = await startFakeSessionServer({ bearer: TOKEN, agentUrl: agent.url, agentToken: agent.token, oneAtATime: true })
    try {
      const other = createAgentSessions({ cloud: () => seamFor(elsewhere.api) })
      const mine = createAgentSessions({ cloud: () => seamFor(elsewhere.api) })
      assert.equal((await other.mint({})).ok, true)
      const refused = await mine.mint({})
      assert.equal(refused.code, 'call-in-progress', 'a call this host did not open is not ended by it')
      assert.equal(refused.retryAfter, 180)
      assert.deepEqual(elsewhere.seen.ends, [])
    } finally { await elsewhere.close() }
    ok('a session the host opened and never closed is ended before the next is asked for (no « call already open »); a call of another device is left alone')

    for (const [what, make, code] of [
      ['no cloud plugin', () => createAgentSessions({ cloud: () => null }), 'no-cloud'],
      ['a seam that throws', () => createAgentSessions({ cloud: () => ({ call: async () => { throw new Error('boom') }, workspace: () => 'w' }) }), 'server-unreachable'],
      ['a cloud plugin too old for the path', () => createAgentSessions({ cloud: () => ({ call: async () => ({ status: 0, body: null, error: 'path_refused' }), workspace: () => 'w' }) }), 'cloud-too-old'],
      ['signed out', () => createAgentSessions({ cloud: () => seamFor('http://127.0.0.1:1', { signedIn: false }) }), 'not-signed-in']
    ]) {
      const out = await make().end({ callId: '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55' })
      assert.deepEqual([out.ok, out.code], [false, code], what)
    }
    const failing = await startFakeSessionServer({ endStatus: 500, endError: 'boom', agentUrl: agent.url, agentToken: agent.token })
    try {
      const s2 = createAgentSessions({ cloud: () => seamFor(failing.api) })
      const m = await s2.mint({})
      const out = await s2.end({ callId: m.callId })
      assert.deepEqual([out.ok, out.code], [false, 'server-error'])
      assert.deepEqual(s2.openCalls(), [m.callId], 'a failed end keeps the call in the list: the next session asks again')
    } finally { await failing.close() }
    ok('when the server cannot be told (no cloud plugin, signed out, too old, unreachable, an error) the answer says why and never throws; the call stays to be ended later')

    // lane-realtime-01: two different asks (e.g. purpose=call vs purpose=test) started concurrently must never share one server session
    const slow = await startFakeSessionServer({ agentUrl: agent.url, agentToken: agent.token })
    try {
      const sDiff = createAgentSessions({ cloud: () => seamFor(slow.api) })
      const [live, testCall] = await Promise.all([sDiff.mint({ purpose: 'call' }), sDiff.mint({ purpose: 'test' })])
      assert.equal(live.ok, true)
      assert.equal(testCall.ok, true)
      assert.notEqual(live.callId, testCall.callId, 'call and test must get distinct server sessions (lane-realtime-01)')
    } finally { await slow.close() }
    ok('two different calls started together never share one server session (lane-realtime-01)')
  } finally { await agent.close(); await server.close() }
}

console.log('\nkybernos-call agent: ' + pass + ' checks')
