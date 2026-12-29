#!/usr/bin/env node
// Workspace device request: one-shot approval, session binding, claim lease, timeouts, denial/cancel, synthetic PNG/WAV upload, optional phone seam, routes.
//   node packages/kybernos-plugin/test-workspace-device.mjs
// No real device, microphone, screen, capture or network is touched.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_MIC_SECONDS, ROUTE_BASE, createWorkspaceDevice, isPng, wavSeconds } from './workspace-device.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const settle = () => new Promise((r) => setImmediate(r))

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR-synthetic-test-data-0123456789', 'ascii')])
const NOT_PNG = Buffer.from('this is not a png file at all, just synthetic bytes', 'ascii')

const wavOf = (seconds = 1, rate = 16000) => {
  const frames = Math.round(seconds * rate)
  const data = frames * 2
  const b = Buffer.alloc(44 + data)
  b.write('RIFF', 0, 'ascii'); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8, 'ascii')
  b.write('fmt ', 12, 'ascii'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36, 'ascii'); b.writeUInt32LE(data, 40)
  return b
}

const makeEnv = (extra = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'kb-wsd-'))
  const home = join(root, 'home')
  const chat = join(root, 'chat')
  mkdirSync(join(home, 'storages'), { recursive: true })
  mkdirSync(chat, { recursive: true })
  writeFileSync(join(home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { title: 'Workspace', path: '/workspace', sessionIds: ['s1', 's2', 's3', 's4'] } } } }))
  const clock = { now: 1000000 }
  const device = createWorkspaceDevice(Object.assign({
    home,
    folderOf: async () => chat,
    now: () => clock.now,
    requestTimeoutMs: 200,
    captureTimeoutMs: 200,
    leaseMs: 60
  }, extra))
  return { root, home, chat, clock, device, cleanup: () => { try { device.dispose() } catch (e) { /* closed */ } rmSync(root, { recursive: true, force: true }) } }
}

const startScreen = async (device, session = 's1', args = { kind: 'screen' }) => {
  const ctl = new AbortController()
  const promise = device.tool.execute(args, { agent: { session: { id: session } }, signal: ctl.signal })
  await settle()
  return { promise, ctl }
}

// ── pure validators ──
assert.equal(isPng(PNG), true); assert.equal(isPng(NOT_PNG), false); assert.equal(isPng(Buffer.alloc(0)), false)
assert.equal(wavSeconds(wavOf(1)), 1)
assert.equal(wavSeconds(wavOf(5)), 5)
assert.equal(wavSeconds(Buffer.from('not a wav')), null)
assert.equal(wavSeconds(Buffer.alloc(60)), null)
ok('PNG and WAV validators accept synthetic files and refuse arbitrary bytes')

// ── refusals before any pending request ──
{
  const env = makeEnv()
  try {
    const badArgs = await env.device.tool.execute({ kind: 'video' }, { agent: { session: { id: 's1' } } })
    assert.equal(badArgs.ok, false); assert.equal(badArgs.error, 'invalid-kind')
    const noWs = await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 'outside' } } })
    assert.equal(noWs.error, 'no-workspace')
    const noSid = await env.device.tool.execute({ kind: 'screen' }, { agent: { session: {} } })
    assert.equal(noSid.error, 'no-session')
    const noFolder = createWorkspaceDevice({ home: env.home, folderOf: async () => null })
    try {
      const r = await noFolder.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })
      assert.equal(r.error, 'no-folder')
    } finally { noFolder.dispose() }
    const noPhone = await env.device.tool.execute({ kind: 'phone' }, { agent: { session: { id: 's1' } } })
    assert.equal(noPhone.error, 'no-phone')
    assert.equal(env.device.activeCount(), 0, 'no refused call leaves a pending request')
    ok('bad kind, session outside a workspace, no folder and no selected phone are refused without a pending request')
  } finally { env.cleanup() }
}

// ── screen happy path: claim lease, one-shot upload, file only in chat folder ──
{
  const env = makeEnv()
  try {
    const { promise } = await startScreen(env.device, 's1', { kind: 'screen', purpose: '  Check\nlayout\u0000 ' })
    assert.equal(env.device.activeCount(), 1)
    const claimed = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' })
    assert.equal(claimed.ok, true)
    const req = claimed.pending
    assert.match(req.relPath, /^device\/screen-\d{8}T\d{6}Z-[a-z0-9]+\.png$/)
    assert.equal(req.purpose, 'Check layout')
    assert.equal(JSON.stringify(req).includes(env.chat), false, 'the absolute folder is never sent to the page')
    assert.equal(JSON.stringify(req).includes('serial'), false)
    // another tab cannot see or answer it while the claim lease holds
    assert.equal(env.device.claim({ sessionId: 's1', clientId: 'client-bbbb' }).pending, null)
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-bbbb', claimToken: req.claimToken })).error, 'stale')
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: '0'.repeat(32) })).error, 'stale')
    // the requested chat claims it; the consent click allows once
    const allowed = await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal(allowed.ok, true); assert.equal(allowed.mime, 'image/png'); assert.equal(allowed.relPath, req.relPath)
    const wrongType = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/jpeg', bytes: PNG })
    assert.equal(wrongType.ok, false); assert.equal(wrongType.error, 'bad-type')
    assert.equal((await promise).error, 'bad-type')
    assert.equal(env.device.activeCount(), 0)
    ok('a wrong format closes the one-shot request without writing a file')

    // fresh request for the successful upload
    const second = await startScreen(env.device, 's2')
    const c2 = env.device.claim({ sessionId: 's2', clientId: 'client-2222' }).pending
    assert.equal((await env.device.allow({ id: c2.id, sessionId: 's2', clientId: 'client-2222', claimToken: c2.claimToken })).ok, true)
    const saved = await env.device.upload({ id: c2.id, sessionId: 's2', clientId: 'client-2222', claimToken: c2.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(saved.ok, true); assert.equal(saved.relPath, c2.relPath)
    const toolOut = await second.promise
    assert.equal(toolOut.ok, true); assert.equal(toolOut.relPath, c2.relPath)
    assert.match(toolOut.text, /One screenshot saved for this chat/)
    assert.deepEqual(readFileSync(join(env.chat, c2.relPath)), PNG)
    assert.equal(env.device.claim({ sessionId: 's2', clientId: 'client-2222' }).pending, null, 'answered request is gone')
    ok('one PNG is saved under device/ in the requesting chat folder; the tool answers its relative path and the request is gone')
  } finally { env.cleanup() }
}

// ── lease expiry lets a visible requesting-chat dock take over; busy is one per chat ──
{
  const env = makeEnv()
  try {
    const { promise } = await startScreen(env.device, 's1')
    const busy = await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })
    assert.equal(busy.error, 'busy')
    const first = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.ok(first)
    env.clock.now += 100 // leaseMs 60 passed
    const second = env.device.claim({ sessionId: 's1', clientId: 'client-bbbb' }).pending
    assert.ok(second)
    assert.notEqual(second.claimToken, first.claimToken)
    assert.equal((await env.device.allow({ id: first.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: first.claimToken })).error, 'stale')
    assert.equal(env.device.release({ id: second.id, sessionId: 's1', clientId: 'client-bbbb', claimToken: second.claimToken }).ok, true)
    assert.equal(env.device.claim({ sessionId: 's1', clientId: 'client-cccc' }).pending.id, second.id)
    env.device.dispose()
    assert.equal((await promise).error, 'cancelled')
    ok('one pending request per chat; an expired lease can be reclaimed; release frees it; dispose cancels the waiting tool')
  } finally { env.cleanup() }
}

// ── deny, cancel, abort and timeout capture nothing ──
{
  const env = makeEnv()
  try {
    // deny
    let run = await startScreen(env.device, 's1')
    let req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.equal(env.device.deny({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken }).ok, true)
    let out = await run.promise
    assert.equal(out.ok, false); assert.equal(out.error, 'denied')
    assert.equal(env.device.activeCount(), 0)

    // chooser cancelled after Allow
    run = await startScreen(env.device, 's1')
    req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal(env.device.cancel({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, reason: 'chooser-cancelled' }).ok, true)
    out = await run.promise
    assert.equal(out.error, 'cancelled')

    // tool signal aborted
    run = await startScreen(env.device, 's1')
    run.ctl.abort()
    out = await run.promise
    assert.equal(out.error, 'cancelled')
    assert.equal(env.device.activeCount(), 0)

    // timeout with no answer
    const short = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat, requestTimeoutMs: 25 })
    try {
      const p = short.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } }, signal: new AbortController().signal })
      await settle()
      assert.equal(short.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending !== null, true)
      const timedOut = await p
      assert.equal(timedOut.ok, false); assert.equal(timedOut.error, 'timeout')
      assert.equal(short.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending, null)
      assert.equal(short.activeCount(), 0)
    } finally { short.dispose() }
    ok('refusal, browser-chooser cancel, aborted tool call and timeout all resolve with no captured file')
  } finally { env.cleanup() }
}

// ── microphone: valid short WAV accepted, too long or bad WAV refused ──
{
  const env = makeEnv()
  try {
    const good = wavOf(1)
    assert.equal(wavSeconds(good), 1)
    let run = await startScreen(env.device, 's1', { kind: 'mic' })
    let req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.match(req.relPath, /^device\/mic-.*\.wav$/)
    let allowed = await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal(allowed.ok, true); assert.equal(allowed.mime, 'audio/wav'); assert.equal(allowed.maxMs, 5000)
    let saved = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'audio/wav', bytes: good })
    assert.equal(saved.ok, true)
    let out = await run.promise
    assert.equal(out.ok, true); assert.match(out.text, /microphone recording saved/)
    assert.deepEqual(readFileSync(join(env.chat, req.relPath)), good)

    // too long
    run = await startScreen(env.device, 's1', { kind: 'mic' })
    req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    const tooLong = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'audio/wav', bytes: wavOf(MAX_MIC_SECONDS + 1) })
    assert.equal(tooLong.error, 'bad-file')
    assert.equal((await run.promise).error, 'bad-file')

    // bad bytes
    run = await startScreen(env.device, 's1', { kind: 'mic' })
    req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal((await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'audio/wav', bytes: Buffer.from('RIFF but not wave') })).error, 'bad-file')
    await run.promise
    ok('short synthetic WAV is saved under device/mic-*.wav; > ' + MAX_MIC_SECONDS + ' s and invalid WAV are refused without saving')
  } finally { env.cleanup() }
}

// ── phone: an old global seam without a lease is refused before any request ──
{
  const env = makeEnv()
  try {
    let captured = 0
    const oldSeam = { selected: () => 'SERIAL-1234', screenshot: async () => { captured += 1; return PNG } }
    const device = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat, phone: () => oldSeam, requestTimeoutMs: 200 })
    try {
      const old = await device.tool.execute({ kind: 'phone' }, { agent: { session: { id: 's1' } } })
      assert.equal(old.ok, false); assert.equal(old.error, 'no-phone')
      assert.equal(device.activeCount(), 0); assert.equal(captured, 0)
      ok('an old workspacePhone seam without a selection lease is refused without a request or capture')
    } finally { device.dispose() }
  } finally { env.cleanup() }
}

// ── phone: ONE screenshot of the selected USB phone only, serial never shown, same serial checked at Allow ──
{
  const env = makeEnv()
  try {
    let serial = 'SERIAL-1234'
    const calls = []
    const seam = { selected: () => serial, lease: () => ({ serial, version: 1, transportId: '1' }), screenshot: async (s, signal) => { calls.push({ s, aborted: signal.aborted }); return PNG } }
    const device = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat, phone: () => seam, requestTimeoutMs: 200 })
    try {
      const run = await startScreen(device, 's1', { kind: 'phone', purpose: 'Check the dialog' })
      const req = device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
      assert.match(req.relPath, /^device\/phone-.*\.png$/)
      assert.equal(JSON.stringify(req).includes('SERIAL'), false, 'the serial is not sent to the page')
      const allowed = await device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
      assert.equal(allowed.ok, true); assert.equal(allowed.kind, 'phone'); assert.equal(calls.length, 1); assert.equal(calls[0].s, 'SERIAL-1234'); assert.equal(calls[0].aborted, false)
      const out = await run.promise
      assert.equal(out.ok, true); assert.match(out.text, /selected Android USB phone/)
      assert.deepEqual(readFileSync(join(env.chat, req.relPath)), PNG)
      assert.equal(device.activeCount(), 0)

      // serial changes between request and Allow
      const changed = await startScreen(device, 's1', { kind: 'phone' })
      const req2 = device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
      serial = 'SERIAL-9999'
      const refused = await device.allow({ id: req2.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req2.claimToken })
      assert.equal(refused.ok, false); assert.equal(refused.error, 'phone-changed')
      assert.equal(calls.length, 1, 'the seam is never called after the selected phone changed')
      assert.equal((await changed.promise).error, 'phone-changed')
      assert.equal(device.activeCount(), 0)

      // seam returns something that is not a PNG
      serial = 'SERIAL-1234'
      const badSeam = { selected: () => serial, lease: () => ({ serial, version: 1, transportId: '1' }), screenshot: async () => NOT_PNG }
      const device2 = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat, phone: () => badSeam, requestTimeoutMs: 200 })
      try {
        const run2 = await startScreen(device2, 's2', { kind: 'phone' })
        const req3 = device2.claim({ sessionId: 's2', clientId: 'client-aaaa' }).pending
        assert.equal((await device2.allow({ id: req3.id, sessionId: 's2', clientId: 'client-aaaa', claimToken: req3.claimToken })).error, 'capture-failed')
        assert.equal((await run2.promise).error, 'capture-failed')
      } finally { device2.dispose() }
      ok('phone capture is one PNG from the seam for the same selected serial, saved to device/phone-*.png; changed serial or non-PNG refuses')
    } finally { device.dispose() }
  } finally { env.cleanup() }
}

// ── phone: another chat is refused; the session id and selection lease are checked at Allow ──
{
  const env = makeEnv()
  try {
    let serial = 'SERIAL-1234'
    let version = 1
    let selectedChat = 's1'
    const calls = []
    const seam = {
      selected: (sessionId) => (sessionId === selectedChat ? serial : null),
      lease: (sessionId) => (sessionId === selectedChat ? { serial, version, transportId: '1' } : null),
      screenshot: async (s, signal, sessionId) => { calls.push({ s, signal, sessionId }); return PNG }
    }
    const device = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat, phone: () => seam, requestTimeoutMs: 200 })
    try {
      const subagent = await device.tool.execute({ kind: 'phone' }, { agent: { session: { id: 's1', header: { origin: 'subagent' } } } })
      assert.equal(subagent.ok, false); assert.equal(subagent.error, 'no-session')
      assert.equal(device.activeCount(), 0)
      const wrongChat = await startScreen(device, 's2', { kind: 'phone' })
      assert.equal((await wrongChat.promise).error, 'no-phone')
      assert.equal(calls.length, 0, 'the seam is never called for a chat that did not select the phone')

      const run = await startScreen(device, 's1', { kind: 'phone' })
      const req = device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
      assert.equal(JSON.stringify(req).includes('SERIAL'), false)
      const allowed = await device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
      assert.equal(allowed.ok, true)
      assert.equal(calls.length, 1)
      assert.equal(calls[0].sessionId, 's1')
      assert.equal((await run.promise).ok, true)

      // A revoked and re-selected phone with the same serial has a new lease version: the old request is refused.
      const stale = await startScreen(device, 's1', { kind: 'phone' })
      const req2 = device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
      version = 2
      const refused = await device.allow({ id: req2.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req2.claimToken })
      assert.equal(refused.error, 'phone-changed')
      assert.equal(calls.length, 1, 'the stale request does not invoke the seam again')
      assert.equal((await stale.promise).error, 'phone-changed')
      ok('phone capture is bound to the requesting session and its selection lease; another chat or a new lease refuses')
    } finally { device.dispose() }
  } finally { env.cleanup() }
}

// ── routes: POST only, tunnel refused, claim/allow/upload through route handlers ──
{
  const env = makeEnv({ guard: () => null })
  try {
    const routes = new Map(env.device.routes.map((r) => [r.path, r.handler]))
    const fakeRes = () => {
      const out = { status: 0, chunks: [] }
      const res = {
        writeHead: (status) => { out.status = status },
        end: (body) => { if (body !== undefined && body !== null) out.chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body))) }
      }
      return { res, out, json: () => JSON.parse(Buffer.concat(out.chunks).toString('utf8')) }
    }
    const fakeReq = ({ method = 'POST', headers = {}, body = null } = {}) => {
      const payload = body === null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body)))
      const req = {
        method,
        headers: Object.assign({ origin: 'http://127.0.0.1:3080', host: '127.0.0.1:3080' }, headers),
        socket: { localPort: 3080 }
      }
      req[Symbol.asyncIterator] = async function * () { if (payload !== null) yield payload }
      return req
    }
    // GET refused
    let r = fakeRes()
    await routes.get(ROUTE_BASE + '/claim')(fakeReq({ method: 'GET' }), r.res)
    assert.equal(r.out.status, 405)
    // tunnel refused before guard/body
    r = fakeRes()
    await routes.get(ROUTE_BASE + '/claim')(fakeReq({ headers: { 'x-kybernos-tunnel': '1' }, body: {} }), r.res)
    assert.equal(r.out.status, 403); assert.equal(r.json().error, 'phone_refused')
    // real guard refuses an unsigned request: not 200
    const real = createWorkspaceDevice({ home: env.home, folderOf: async () => env.chat })
    try {
      const realRoutes = new Map(real.routes.map((x) => [x.path, x.handler]))
      const rr = fakeRes()
      await realRoutes.get(ROUTE_BASE + '/claim')(fakeReq({ body: { sessionId: 's1', clientId: 'client-aaaa' } }), rr.res)
      assert.ok(rr.out.status >= 400, 'unsigned route request is refused with ' + rr.out.status)
    } finally { real.dispose() }

    // a pending screen request answered through the HTTP-shaped handlers
    const run = await startScreen(env.device, 's1')
    r = fakeRes()
    await routes.get(ROUTE_BASE + '/claim')(fakeReq({ body: { sessionId: 's1', clientId: 'client-aaaa' } }), r.res)
    assert.equal(r.out.status, 200); const claimed = r.json(); assert.equal(claimed.ok, true)
    const req = claimed.pending
    r = fakeRes()
    await routes.get(ROUTE_BASE + '/allow')(fakeReq({ body: { id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken } }), r.res)
    assert.equal(r.json().ok, true)
    r = fakeRes()
    await routes.get(ROUTE_BASE + '/upload')(fakeReq({
      headers: { 'content-type': 'image/png', 'x-kb-device-id': req.id, 'x-kb-device-session': 's1', 'x-kb-device-client': 'client-aaaa', 'x-kb-device-claim': req.claimToken },
      body: PNG
    }), r.res)
    assert.equal(r.json().ok, true)
    const out = await run.promise
    assert.equal(out.ok, true)
    assert.deepEqual(readFileSync(join(env.chat, req.relPath)), PNG)
    ok('every route is POST; the phone tunnel marker is refused; the real write guard refuses unsigned requests; claim → allow → raw upload saves the PNG')
  } finally { env.cleanup() }
}

// ── symlinked device/ is refused (realpath + lstat); nothing is written through it ──
{
  const env = makeEnv()
  try {
    const outside = join(env.root, 'outside')
    mkdirSync(outside)
    symlinkSync(outside, join(env.chat, 'device'), 'dir')
    const run = await startScreen(env.device, 's1')
    const req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })).ok, true)
    const saved = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(saved.ok, false); assert.equal(saved.error, 'unsafe-folder')
    const out = await run.promise
    assert.equal(out.error, 'unsafe-folder')
    assert.deepEqual(readdirSync(outside), [], 'nothing is written through the symlink')
    assert.equal(env.device.activeCount(), 0)
    ok('a symlinked device/ folder is refused and nothing is written through it')
  } finally { env.cleanup() }
}

// ── no clobber: an existing destination is left untouched, no temporary file stays behind ──
{
  const env = makeEnv({ newId: () => 'a'.repeat(32), newToken: () => 'b'.repeat(32), now: () => 1700000000000 })
  try {
    const run = await startScreen(env.device, 's1')
    const req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    const dest = join(env.chat, req.relPath)
    mkdirSync(join(env.chat, 'device'), { recursive: true })
    writeFileSync(dest, 'sentinel-existing')
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })).ok, true)
    const saved = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(saved.ok, false); assert.equal(saved.error, 'exists')
    assert.equal((await run.promise).error, 'exists')
    assert.equal(readFileSync(dest, 'utf8'), 'sentinel-existing', 'the existing file is not overwritten')
    assert.deepEqual(readdirSync(join(env.chat, 'device')), ['screen-20231114T221320Z-aaaaaaaa.png'], 'no temporary file is left behind')
    ok('an existing destination file is never overwritten and no temp file remains')
  } finally { env.cleanup() }
}

// ── the session must still be in the same workspace when accepted and again when saved ──
{
  const env = makeEnv()
  const writeWs = (ids) => writeFileSync(join(env.home, 'storages', 'workspace.json'), JSON.stringify({ tables: { workspaces: { w1: { title: 'Workspace', path: '/workspace', sessionIds: ids } } } }))
  try {
    // changed before Allow
    let run = await startScreen(env.device, 's1')
    let req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    writeWs([])
    const refused = await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal(refused.ok, false); assert.equal(refused.error, 'workspace-changed')
    assert.equal((await run.promise).error, 'workspace-changed')
    assert.equal(env.device.activeCount(), 0)

    // changed between Allow and save
    writeWs(['s1'])
    run = await startScreen(env.device, 's1')
    req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })).ok, true)
    writeWs(['s2'])
    const notSaved = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(notSaved.ok, false); assert.equal(notSaved.error, 'workspace-changed')
    assert.equal((await run.promise).error, 'workspace-changed')
    let found = []
    try { found = readdirSync(join(env.chat, 'device')).filter((n) => n.endsWith('.png')) } catch (e) { found = [] }
    assert.deepEqual(found, [], 'no image is saved after the chat left its workspace')
    ok('the session-workspace membership is rechecked at Allow and again before saving')
  } finally { env.cleanup() }
}

// ── an approved capture expires too: upload after its deadline or after the real timer saves nothing ──
{
  const env = makeEnv({ captureTimeoutMs: 1000 })
  try {
    const run = await startScreen(env.device, 's1')
    const req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.equal((await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })).ok, true)
    env.clock.now += 1500
    const late = await env.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(late.ok, false); assert.equal(late.error, 'timeout')
    assert.equal((await run.promise).error, 'timeout')
    assert.equal(env.device.activeCount(), 0)
  } finally { env.cleanup() }
  const env2 = makeEnv({ captureTimeoutMs: 25 })
  try {
    const run = await startScreen(env2.device, 's1')
    const req = env2.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.equal((await env2.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })).ok, true)
    await wait(55)
    assert.equal(env2.device.activeCount(), 0, 'the capture timer closed the approved request')
    const stroll = await env2.device.upload({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken, mime: 'image/png', bytes: PNG })
    assert.equal(stroll.ok, false); assert.equal(stroll.error, 'timeout')
    assert.equal((await run.promise).error, 'timeout')
    let found = []
    try { found = readdirSync(join(env2.chat, 'device')).filter((n) => n.endsWith('.png')) } catch (e) { found = [] }
    assert.deepEqual(found, [], 'nothing is saved after an approved capture expired')
    ok('an approved request has its own deadline: a late upload (clock or timer) is refused with timeout and writes nothing')
  } finally { env2.cleanup() }
}

// ── normalized workspace membership: valid v2/v3 accepted; pending, invalid and ambiguous denied ──
{
  const env = makeEnv()
  try {
    const writeDoc = (doc) => writeFileSync(join(env.home, 'storages', 'workspace.json'), JSON.stringify(doc))
    const v2 = { tables: { workspaces: { w1: { title: 'Local', path: '/workspace', sessionIds: ['s1'] } } } }
    const v3 = { tables: { workspaces: { w3: { title: 'Cloud', defaultEnvironmentId: 'env-3', sessionIds: ['s3'] } }, environments: { 'env-3': { resources: [{ kind: 'dir', path: '/work/v3' }] } } } }
    writeDoc(v3)
    let started = await startScreen(env.device, 's3')
    const claimed = env.device.claim({ sessionId: 's3', clientId: 'client-3333' }).pending
    assert.ok(claimed)
    assert.equal(env.device.deny({ id: claimed.id, sessionId: 's3', clientId: 'client-3333', claimToken: claimed.claimToken }).ok, true)
    assert.equal((await started.promise).error, 'denied')
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace')
    writeDoc(v2)
    started = await startScreen(env.device, 's1')
    const v2Claim = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.ok(v2Claim, 'v2 remains valid')
    assert.equal(env.device.deny({ id: v2Claim.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: v2Claim.claimToken }).ok, true)
    assert.equal((await started.promise).error, 'denied')
    writeDoc({ tables: { workspaces: { w1: { title: 'Bad', path: 'relative', sessionIds: ['s1'] } } } })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace', 'invalid v2 path denied')
    writeDoc({ tables: { workspaces: { w3: { title: 'Missing', defaultEnvironmentId: 'env-missing', sessionIds: ['s3'] } }, environments: {} } })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's3' } } })).error, 'no-workspace', 'invalid v3 environment denied')
    writeDoc({ global: { pendingMutation: { operation: 'delete', workspaceId: 'w1' } }, tables: v2.tables })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace', 'pending mutation denied')
    writeDoc({ tables: { workspaces: { w1: { path: '/a', sessionIds: ['s1'] }, w2: { path: '/b', sessionIds: ['s1'] } } } })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace', 'ambiguous identity denied')
    writeDoc({ tables: { workspaces: { w1: { path: '/a', sessionIds: ['s1'] }, w2: { path: 'relative', sessionIds: ['s1'] } } } })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace', 'ambiguous with an invalid record denies the valid match')
    writeDoc({ global: { workspaceIds: ['w1'] }, tables: { workspaces: { w1: { path: '/a', sessionIds: ['s1'] }, w2: { path: '/b', sessionIds: ['s2'] } } } })
    assert.equal((await env.device.tool.execute({ kind: 'screen' }, { agent: { session: { id: 's1' } } })).error, 'no-workspace', 'invalid workspace order denied')
    assert.equal(env.device.activeCount(), 0)

    // A pending mutation while a request waits is a workspace change at Allow.
    writeDoc(v2)
    started = await startScreen(env.device, 's1')
    const req = env.device.claim({ sessionId: 's1', clientId: 'client-aaaa' }).pending
    assert.ok(req)
    writeDoc({ global: { pendingMutation: { operation: 'delete', workspaceId: 'w1' } }, tables: v2.tables })
    const refused = await env.device.allow({ id: req.id, sessionId: 's1', clientId: 'client-aaaa', claimToken: req.claimToken })
    assert.equal(refused.ok, false); assert.equal(refused.error, 'workspace-changed')
    assert.equal((await started.promise).error, 'workspace-changed')
    assert.equal(env.device.activeCount(), 0)
    ok('normalized membership accepts v2/v3, denies pending/invalid/ambiguous records and rechecks pending mutations')
  } finally { env.cleanup() }
}

console.log('\n' + pass + ' checks passed')
