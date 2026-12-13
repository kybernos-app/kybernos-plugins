// kybernos-call: the browser half of the Kybernos face of the "full agent" call (client.js), run in a fake browser: a fake microphone, a fake audio context, fake websockets
// (the agent's and the face's), a fake WebCodecs decoder, a fake canvas and a VIRTUAL CLOCK (nothing waits for real: the 25 s wait for the face takes no time).
// No DSH, no network, no real audio, no card: what is proved is the page's side of the protocol of the face service (`fh_modal.py`):
//   - the card is woken at the click on the call button, only for a video call in full agent mode with the Kybernos face, and the session of the face is asked after the agent's;
//   - `start` carries the 512 x 512 portrait; the agent's voice goes to the face once it is READY (before, it is heard directly) and comes back with the pictures, and it is the face's chunk that plays it;
//   - « the face is starting… », then the face; after the wait, voice only (and the face still joins if it comes); busy, refused, lost, no portrait: a sentence, and the call goes on;
//   - a barge-in clears the face; hanging up (or any end of the call) closes the face's socket.
//
//   node packages/kybernos-call/test-client-face.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { tone } from './lib-fake-agent.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
const plain = (x) => JSON.parse(JSON.stringify(x))
const flush = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => setImmediate(resolve)) }

/** A clock that only moves when told: setTimeout / setInterval of the page run on it. */
const makeClock = () => {
  let now = 0
  let nextId = 1
  const timers = new Map()
  const add = (fn, ms, every) => { const id = nextId; nextId += 1; timers.set(id, { fn, at: now + Math.max(0, ms || 0), every }); return id }
  return {
    setTimeout: (fn, ms) => add(fn, ms, null),
    setInterval: (fn, ms) => add(fn, ms, Math.max(1, ms || 1)),
    clearTimeout: (id) => { timers.delete(id) },
    clearInterval: (id) => { timers.delete(id) },
    now: () => now,
    pending: () => timers.size,
    /** Moves the clock by `ms`, running what comes due, in order, and letting promises settle between two timers. */
    advance: async (ms) => {
      const end = now + ms
      for (;;) {
        let next = null
        for (const [id, t] of timers) if (t.at <= end && (next === null || t.at < next.t.at)) next = { id, t }
        if (next === null) break
        now = Math.max(now, next.t.at)
        if (next.t.every === null) timers.delete(next.id); else next.t.at = now + next.t.every
        try { next.t.fn() } catch (e) { /* a timer that throws does not stop the others */ }
        await flush()
      }
      now = end
      await flush()
    }
  }
}

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcWAAAAABJRU5ErkJggg=='
const makeEnv = ({ lang = 'en', h264 = true, supported = true, portraitWidth = 800, portraitHeight = 600, portraitFails = false } = {}) => {
  const clock = makeClock()
  const requests = []
  const api = {}
  const sockets = []
  const contexts = []
  const g2d = { draws: [], drawImage (...a) { this.draws.push(a) } }
  const decoders = []
  const bitmaps = []
  const stream = { stopped: 0, tracks: [{ enabled: true, stop () { stream.stopped += 1 } }], getTracks () { return this.tracks }, getAudioTracks () { return this.tracks } }
  class FakeWS {
    constructor (url) { this.url = url; this.sent = []; this.bin = []; this.readyState = 0; this.closed = null; sockets.push(this) }
    send (data) { if (typeof data === 'string') this.sent.push(JSON.parse(data)); else this.bin.push(data) }
    close (code, reason) { this.closed = [code, reason]; this.readyState = 3; if (typeof this.onclose === 'function') this.onclose({ code, reason }) }
    open () { this.readyState = 1; this.onopen() }
    say (obj) { this.onmessage({ data: JSON.stringify(obj) }) }
    chunk (buf) { this.onmessage({ data: buf }) }
    /** The other side goes away without a word. */
    lose (code = 1006) { this.readyState = 3; if (typeof this.onclose === 'function') this.onclose({ code, reason: '' }) }
  }
  class FakeCtx {
    constructor (opts) { this.opts = opts; this.sampleRate = (opts && opts.sampleRate) || 48000; this.currentTime = 0; this.state = 'running'; this.sources = []; this.closed = false; this.destination = {}
      this.audioWorklet = { modules: [], addModule: async (u) => { this.audioWorklet.modules.push(u) } }; contexts.push(this) }
    async resume () {}
    async close () { this.closed = true }
    createMediaStreamSource () { return { connect () {}, disconnect () {} } }
    createAnalyser () { return { fftSize: 0, connect () {}, disconnect () {}, getByteTimeDomainData (a) { a.fill(128) } } }
    createBuffer (channels, length, rate) { const data = new Float32Array(length); return { length, sampleRate: rate, duration: length / rate, getChannelData: () => data } }
    createBufferSource () { const src = { buffer: null, started: null, stopped: false, connect () {}, start (at) { this.started = at }, stop () { this.stopped = true } }; this.sources.push(src); return src }
  }
  class FakeNode { constructor (ctx, name) { this.name = name; this.port = {} } connect () {} }
  class FakeDecoder {
    constructor (init) { this.init = init; this.state = 'unconfigured'; this.decoded = []; decoders.push(this) }
    configure (c) { this.config = c; this.state = 'configured' }
    decode (chunk) { this.decoded.push(chunk); this.init.output({ timestamp: chunk.timestamp, closed: false, close () { this.closed = true } }) }
    close () { this.state = 'closed' }
    static async isConfigSupported () { return { supported } }
  }
  class FakeChunk { constructor (init) { Object.assign(this, init) } }
  class FakeImage {
    constructor () { this.naturalWidth = portraitWidth; this.naturalHeight = portraitHeight }
    set src (v) { this._src = v }
    get src () { return this._src }
    async decode () { if (portraitFails) throw new Error('broken picture') }
  }
  const win = {
    __KB_LANG_RESOLVE__: () => lang, __ModuleLoader__: { load: (def) => { loaded.push(def) } }, LivekitClient: null,
    AudioContext: FakeCtx, WebSocket: FakeWS, Image: FakeImage,
    createImageBitmap: async (blob) => { const b = { blob, closed: false, close () { this.closed = true } }; bitmaps.push(b); return b },
    Blob: class { constructor (parts, opts) { this.parts = parts; this.type = opts && opts.type } }
  }
  if (h264) { win.VideoDecoder = FakeDecoder; win.EncodedVideoChunk = FakeChunk }
  const loaded = []
  const doc = {
    documentElement: { lang }, body: {},
    head: { appendChild () {} },
    createElement: (tag) => ({ tag, attrs: {}, style: {}, children: [], textContent: '', width: 0, height: 0, setAttribute (k, v) { this.attrs[k] = v }, appendChild (c) { this.children.push(c) }, remove () {}, getContext: () => g2d, toDataURL: () => 'data:image/png;base64,' + PNG })
  }
  /** `api['/status']` etc. is a value, or `(body) => value`; a thrown error is a network failure. Every request is kept, in order. */
  const fetchFake = async (url, init) => {
    const path = String(url).replace('/kybernos-call', '')
    requests.push({ path, method: init && init.method ? init.method : 'GET', body: init && init.body ? JSON.parse(init.body) : null })
    const entry = api[path]
    const value = typeof entry === 'function' ? entry(init && init.body ? JSON.parse(init.body) : null) : entry
    if (value instanceof Error) throw value
    if (value === undefined) return { status: 404, json: async () => ({}) }
    return { status: 200, json: async () => value }
  }
  const React = { createElement: (type, props, children) => ({ type, props: props || {}, children }), useReducer: () => [0, () => {}], useEffect: () => {}, useState: (i) => [i, () => {}], useRef: () => ({ current: null }) }
  const lastNode = { current: null }
  const ctx = vm.createContext({
    window: win, document: doc, navigator: { mediaDevices: { getUserMedia: async () => stream } }, fetch: fetchFake, console, setInterval: clock.setInterval, clearInterval: clock.clearInterval, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, setImmediate, Date: Object.assign(function () { return new Date() }, { now: () => 1700000000000 + clock.now() }), Promise, String, Number, Math, JSON, Object, Array, Set, Error,
    Uint8Array, Int16Array, Float32Array, DataView, ArrayBuffer, TextDecoder, Blob: win.Blob, URL: { createObjectURL: () => 'blob:tap' }, AudioWorkletNode: class extends FakeNode { constructor (c, n) { super(c, n); lastNode.current = this } },
    encodeURIComponent, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'), undefined
  })
  const run = () => {
    vm.runInContext(source, ctx)
    return loaded[0].factory((name) => { if (name === 'react') return React; throw new Error('no ' + name) })
  }
  return { win, requests, api, sockets, contexts, stream, run, lastNode, g2d, decoders, bitmaps, clock }
}

const STATUS = { ok: true, callMode: 'cartesia', agentSignedIn: true, secrets: 'absente', limits: { silenceMs: 300000, maxMs: 3600000 }, defaultMode: 'voice', faceProvider: 'kybernos', faceQuality: 'smooth', faceWaitSeconds: 25 }
const SESSION = { ok: true, url: 'wss://api.cartesia.ai/agents/stream/agent-1', token: 'tok-abcdefgh12345', version: '2026-08-14', voiceId: 'voice-1', introduction: 'Hello, this is the assistant.', maxSeconds: 600 }
const FACE = { ok: true, url: 'wss://acme--face.modal.run/ws', token: 'face-token-abcdefgh', quality: 'smooth', model: 'lite', asked: 'smooth', maxSeconds: 300 }
const OPEN = { sessionId: 'session-aaaaaaaa', name: 'Scout', mode: 'video', portrait: 'data:image/jpeg;base64,AAAA', purpose: 'test' }
/** The plugin applied to a stub of DSH's slots, so that `window.__KB_CALL__` (the seam other surfaces use) is published. */
const applyPlugin = (plugin) => plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: () => ({}) }, effect: (fn) => fn() })
const callCtx = (e) => e.contexts.find((c) => c.opts !== undefined && c.opts.sampleRate === 16000)
const paths = (e) => e.requests.filter((r) => r.method === 'POST').map((r) => r.path)
const agentWs = (e) => e.sockets.find((s) => s.url.startsWith('wss://api.cartesia.ai'))
const faceWs = (e) => e.sockets.find((s) => s.url.startsWith('wss://acme--face.modal.run'))

/** A call up to the agent's ack, with the face asked for. Returns what a test needs. */
const startCall = async (overrides = {}, openAs = {}, envOptions = {}) => {
  const e = makeEnv(envOptions)
  const plugin = e.run()
  const t = plugin.__test
  e.api['/status'] = Object.assign({}, STATUS, overrides.status ?? {})
  if (typeof openAs.agent === 'string') e.api['/status?agent=' + encodeURIComponent(openAs.agent)] = e.api['/status']
  e.api['/agent-session'] = overrides.session ?? SESSION
  e.api['/face-session'] = overrides.face ?? FACE
  e.api['/face-wake'] = { ok: true, state: 'requested' }
  const host = { children: [], appendChild (c) { this.children.push(c) } }
  t.setAudioHost(host)
  await t.open(Object.assign({}, OPEN, openAs))
  await flush()
  const agent = agentWs(e)
  if (agent === undefined) throw new Error('no agent socket; state ' + JSON.stringify(t.getState()) + ' requests ' + JSON.stringify(e.requests))
  agent.open()
  agent.say({ event: 'ack', stream_id: 'S-1' })
  await flush()
  return { e, t, plugin, agent, ctx: callCtx(e), host, face: () => faceWs(e), state: () => t.getState() }
}
/** One chunk of the face service, as `fh_modal.py` makes it: u32 LE header length, JSON header, `audio` bytes of PCM16, then the pictures. */
const faceChunk = ({ voiced = true, frames = 6, k = 0, codec = 'h264', ms = 200, samples = 3840, loud = 3000, size = 7 } = {}) => {
  const pcm = Buffer.alloc(samples * 2)
  if (voiced) for (let i = 0; i < samples; i += 1) pcm.writeInt16LE(Math.round(Math.sin(i / 8) * loud), i * 2)
  const sizes = Array.from({ length: frames }, () => size)
  const header = Buffer.from(JSON.stringify({ frames, audio: pcm.length, sizes, keys: sizes.map((_, i) => i === 0), codec, ms, voiced, k }))
  const len = Buffer.alloc(4); len.writeUInt32LE(header.length)
  const all = Buffer.concat([len, header, pcm, ...sizes.map(() => Buffer.alloc(size, 7))])
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length)
}
const veilText = (host) => { const wrap = host.children[host.children.length - 1]; return wrap === undefined ? null : wrap.children[1].textContent }

console.log('kybernos-call client (Kybernos face): who is woken, and when')
{
  const a = await startCall()
  assert.deepEqual(paths(a.e), ['/face-wake', '/agent-session', '/face-session'], 'wake at the click (microphone granted), then the agent\'s session, then the face\'s')
  assert.deepEqual(plain(a.e.requests.find((r) => r.path === '/face-session').body), { purpose: 'test' })
  ok('the card is woken at the click on the call button, before the sessions; then the agent\'s session, then the face\'s (purpose test)')
  await a.t.hangUp()

  for (const [what, status, open] of [
    ['a voice call', {}, { mode: 'voice' }],
    ['another face chosen in Settings', { faceProvider: 'liveavatar' }, {}],
    ['no face chosen', { faceProvider: 'none' }, {}]
  ]) {
    const b = await startCall({ status }, open)
    assert.deepEqual(paths(b.e), ['/agent-session'], what + ': no wake, no face session')
    assert.equal(b.e.sockets.length, 1, what + ': only the agent\'s socket')
    await b.t.hangUp()
  }
  const c = await startCall({ status: { faceProvider: 'liveavatar' } }, { face: 'kybernos' })
  assert.deepEqual(paths(c.e), ['/face-wake', '/agent-session', '/face-session'], 'the surface may choose the Kybernos face for this call')
  await c.t.hangUp()
  const d = makeEnv()
  const dt = d.run().__test
  d.api['/status'] = Object.assign({}, STATUS, { callMode: 'stages', secrets: 'absente' })
  await dt.open(Object.assign({}, OPEN))
  assert.deepEqual(paths(d), [], 'the chain of stages never asks for the face')
  ok('no wake and no face for a voice call, another face or none, or the chain of stages; the surface\'s own choice (`face: kybernos`) counts')

  // the seam for a page that shows a face before any call
  const w = makeEnv()
  const wp = w.run()
  applyPlugin(wp)
  w.api['/status'] = STATUS
  w.api['/face-wake'] = { ok: true, state: 'recent' }
  const seam = w.win.__KB_CALL__
  assert.equal(typeof seam.wakeFace, 'function')
  assert.deepEqual(plain(await seam.wakeFace()), { ok: true, state: 'recent' })
  assert.deepEqual(paths(w), ['/face-wake'])
  w.api['/status'] = Object.assign({}, STATUS, { callMode: 'stages' })
  assert.deepEqual(plain(await seam.wakeFace()), { ok: true, state: 'not-needed' })
  assert.deepEqual(paths(w), ['/face-wake'], 'not in the full agent mode: nothing is woken')
  w.api['/status'] = Object.assign({}, STATUS, { faceProvider: 'none' })
  assert.equal((await seam.wakeFace()).state, 'not-needed')
  ok('`__KB_CALL__.wakeFace()` (for the page that shows a face) wakes the card only in the full agent mode with the Kybernos face')
}

console.log('kybernos-call client (Kybernos face): the face starts')
{
  const a = await startCall()
  const fw = a.face()
  assert.ok(fw !== undefined, 'the face\'s socket is opened as soon as the agent\'s is, not after the agent answered')
  assert.equal(fw.url, 'wss://acme--face.modal.run/ws?token=face-token-abcdefgh')
  assert.equal(fw.binaryType, 'arraybuffer')
  assert.equal(a.state().mode, 'video')
  assert.equal(a.state().faceNote, 'The face is starting… (the voice already works)')
  assert.equal(veilText(a.host), 'The face is starting…')
  fw.open()
  const start = plain(fw.sent[0])
  assert.deepEqual(Object.keys(start).sort(), ['codec', 'crop', 'image', 'type'])
  assert.deepEqual([start.type, start.crop, start.codec, start.image], ['start', true, 'h264', PNG])
  const crop = a.e.g2d.draws.find((d) => d.length === 9)
  assert.deepEqual(plain(crop.slice(1)), [100, 0, 600, 600, 0, 0, 512, 512], 'the portrait is cut to its centre square and drawn at 512 x 512')
  ok('« the face is starting… » is on the picture area and under it; `start` carries the portrait (centre square, 512 x 512 PNG, base64), crop and the codec')

  // Before the face is ready the voice is heard directly, and nothing of it is sent to the face.
  a.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(a.ctx.sources.length, 1)
  assert.equal(fw.bin.length, 0)
  ok('until the face is ready the agent\'s voice is played at once, and not sent to the face')

  fw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
  assert.equal(a.state().faceNote, '')
  assert.equal(a.state().mode, 'video')
  assert.equal(veilText(a.host), '')
  a.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(fw.bin.length, 1, 'ready: the voice goes to the face')
  assert.equal(fw.bin[0].byteLength, 6400)
  assert.equal(a.ctx.sources.length, 1, 'and is no longer played directly: the face gives it back')
  ok('once the face is ready the agent\'s voice (16 kHz PCM, as the agent sent it) goes to the face as binary frames and is not played directly')

  // The face gives it back with the pictures: the voice is played from ITS chunk, the pictures are timed with it.
  a.ctx.currentTime = 10
  fw.chunk(faceChunk({ voiced: true, frames: 6, k: 3 }))
  assert.equal(a.ctx.sources.length, 2)
  const s = a.ctx.sources[1]
  assert.ok(Math.abs(s.started - 10.2) < 1e-6, 'the chunk plays 0.2 s ahead of now: ' + s.started)
  assert.equal(s.buffer.length, 3840)
  const dec = a.e.decoders[0]
  assert.equal(dec.config.codec, 'avc1.42E01F')
  assert.equal(dec.decoded.length, 6)
  assert.deepEqual(dec.decoded.map((c) => c.type), ['key', 'delta', 'delta', 'delta', 'delta', 'delta'])
  assert.deepEqual(dec.decoded.map((c) => c.timestamp), [0, 1, 2, 3, 4, 5].map((i) => Math.round((10.2 + i / 25) * 1e6)), 'each picture is stamped with the moment its sound plays, 25 per second')
  ok('the face\'s chunk is cut as the service sends it: its voice plays 0.2 s ahead, its H.264 pictures go to the decoder stamped on the audio clock (25 a second)')

  // Pictures are drawn when their time comes.
  const before = a.e.g2d.draws.length
  await a.e.clock.advance(100)
  assert.equal(a.e.g2d.draws.length, before, 'nothing is drawn before its time')
  a.ctx.currentTime = 10.45
  await a.e.clock.advance(100)
  const drawn = a.e.g2d.draws.slice(before)
  assert.ok(drawn.length >= 1 && drawn.every((d) => d.length === 5 && d[3] === 512 && d[4] === 512))
  assert.equal(a.host.children.length, 1)
  assert.equal(a.host.children[0].children[0].attrs['data-kb'], 'kybernos-call-face')
  ok('the pictures are drawn on a 512 x 512 canvas inside the call panel when the audio clock reaches them, and not before')

  // The panel says the agent speaks from the face's voiced chunks only; a silent chunk is not the agent speaking.
  a.ctx.currentTime = 10.3
  await a.e.clock.advance(300)
  assert.equal(a.state().agentState, 'speaking')
  a.ctx.currentTime = 12
  fw.chunk(faceChunk({ voiced: false, k: 4 }))
  await a.e.clock.advance(300)
  assert.equal(a.state().agentState, 'listening', 'the silence the face adds does not make the agent « speaking »')
  ok('the panel follows the voice, not the silence the face sends back')

  // A quiet chunk that would only lengthen a queue that is already long is dropped (but decoded: H.264 pictures depend on each other).
  a.ctx.currentTime = 20
  fw.chunk(faceChunk({ voiced: true, k: 5 })) // queue now ends at 20.2 + 0.2
  const queued = a.ctx.sources.length
  fw.chunk(faceChunk({ voiced: true, k: 6 }))
  fw.chunk(faceChunk({ voiced: true, k: 7 }))
  fw.chunk(faceChunk({ voiced: true, k: 8 }))
  fw.chunk(faceChunk({ voiced: true, k: 9 })) // the queue is more than a second ahead
  fw.chunk(faceChunk({ voiced: false, k: 10 }))
  assert.equal(a.ctx.sources.length, queued + 4, 'voiced chunks always play; the quiet one that would lengthen a long queue does not')
  const last = dec.decoded.slice(-6)
  assert.ok(last.every((c) => c.timestamp < 0), 'its pictures are still decoded, with a negative stamp: never drawn')
  ok('a quiet chunk behind a queue of more than a second is dropped (decoded but never drawn), so the delay does not grow')
  await a.t.hangUp()
}

console.log('kybernos-call client (Kybernos face): a barge-in')
{
  const a = await startCall()
  const fw = a.face()
  fw.open(); fw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
  a.ctx.currentTime = 5
  a.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  fw.chunk(faceChunk({ voiced: true, k: 1 }))
  const playing = a.ctx.sources[a.ctx.sources.length - 1]
  assert.equal(playing.stopped, false)
  a.agent.say({ event: 'clear' })
  assert.deepEqual(plain(fw.sent[fw.sent.length - 1]), { type: 'clear' }, 'the face is told')
  assert.equal(playing.stopped, true, 'what was queued stops at once')
  // What the face had already made of the old speech arrives after the clear: its voice is not played, its pictures not shown.
  const n = a.ctx.sources.length
  fw.chunk(faceChunk({ voiced: true, k: 2 }))
  assert.equal(a.ctx.sources.length, n, 'the old speech that was still in flight is dropped')
  assert.ok(a.e.decoders[0].decoded.slice(-6).every((c) => c.timestamp < 0))
  // The agent speaks again: the voice goes to the face again and what comes back plays.
  a.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(fw.bin.length, 2)
  fw.chunk(faceChunk({ voiced: true, k: 3 }))
  assert.equal(a.ctx.sources.length, n + 1)
  ok('a barge-in: the face gets `{type:"clear"}`, the queued voice stops, the old speech still in flight is dropped, and the next speech plays at once')
  await a.t.hangUp()
}

console.log('kybernos-call client (Kybernos face): JPEG when the browser cannot decode H.264')
{
  for (const [what, opts] of [['no WebCodecs', { h264: false }], ['H.264 not supported', { supported: false }]]) {
    const a = await startCall({}, {}, opts)
    const fw = a.face()
    fw.open()
    assert.equal(fw.sent[0].codec, 'jpeg', what)
    fw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'jpeg' })
    a.ctx.currentTime = 3
    fw.chunk(faceChunk({ voiced: true, codec: 'jpeg', frames: 4 }))
    await flush()
    assert.equal(a.e.bitmaps.length, 4, what + ': a picture per frame')
    assert.equal(a.e.bitmaps[0].blob.type, 'image/jpeg')
    a.ctx.currentTime = 3.5
    await a.e.clock.advance(100)
    assert.ok(a.e.g2d.draws.some((d) => d.length === 5), what + ': drawn')
    assert.ok(a.e.bitmaps.some((b) => b.closed), what + ': a picture is let go once drawn')
    await a.t.hangUp()
  }
  // The service may answer in JPEG to a page that asked for H.264: each chunk says what it carries.
  const b = await startCall()
  const fw = b.face()
  fw.open(); fw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'jpeg' })
  b.ctx.currentTime = 1
  fw.chunk(faceChunk({ voiced: true, codec: 'jpeg', frames: 2 }))
  await flush()
  assert.equal(b.e.bitmaps.length, 2)
  assert.equal(b.e.decoders[0].decoded.length, 0)
  ok('without H.264 the page asks for JPEG pictures and draws them; a chunk that is JPEG is read as JPEG whatever the page asked')
  await b.t.hangUp()
}

console.log('kybernos-call client (Kybernos face): the face is late, busy, lost, refused')
{
  // The wait: 25 s by default (Settings), then voice only; the face still joins if it comes.
  const a = await startCall()
  const fw = a.face()
  fw.open()
  await a.e.clock.advance(5000)
  assert.equal(veilText(a.host), 'The face is starting… 5 s', 'the seconds are counted on the picture area')
  await a.e.clock.advance(19000)
  assert.equal(a.state().mode, 'video', 'not yet: 24 s')
  await a.e.clock.advance(1500)
  assert.equal(a.state().mode, 'voice')
  assert.equal(a.state().faceNote, 'The face is not ready yet: the call goes on as voice only. It will show as soon as it is ready.')
  assert.equal(a.state().phase, 'live', 'the call is not touched')
  a.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(a.ctx.sources.length, 1, 'the voice is heard (not queued behind a face that is not there)')
  fw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
  assert.equal(a.state().mode, 'video', 'a face that comes late still shows')
  assert.equal(a.state().faceNote, '')
  assert.equal(fw.closed, null)
  ok('after 25 s the call goes on as voice only, with a clear sentence; a face that comes late still joins (and the call was never silent)')
  await a.t.hangUp()

  // The wait is Settings'.
  const b = await startCall({ status: { faceWaitSeconds: 60 } })
  b.face().open()
  await b.e.clock.advance(30000)
  assert.equal(b.state().mode, 'video')
  await b.e.clock.advance(31000)
  assert.equal(b.state().mode, 'voice')
  // ... and a face that never comes is given up after four minutes: the socket is closed (the card has been billed long enough).
  await b.e.clock.advance(150000)
  assert.equal(b.face().closed, null)
  await b.e.clock.advance(60000)
  assert.deepEqual(plain(b.face().closed), [1000, 'call ended'])
  assert.equal(b.state().faceNote, 'The face did not start in time: the call stays voice only.')
  assert.equal(b.state().phase, 'live')
  ok('the wait is the setting of Settings › Audio & Video Calls (here 60 s); a face that never comes is given up after four minutes and its socket is closed; the call goes on')
  await b.t.hangUp()

  // Busy.
  const c = await startCall()
  c.face().open()
  c.face().say({ type: 'busy' })
  assert.equal(c.state().mode, 'voice')
  assert.equal(c.state().faceNote, 'Every face is in a call right now: this call goes on in voice only.')
  assert.equal(c.face().closed !== null, true)
  c.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(c.ctx.sources.length, 1)
  assert.equal(c.state().phase, 'live')
  ok('« busy » from the service: a sentence, the face\'s socket is closed, the call goes on with its voice')
  await c.t.hangUp()

  // The face drops during the call: the voice comes back at once.
  const d = await startCall()
  const dw = d.face()
  dw.open(); dw.say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
  d.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(d.ctx.sources.length, 0)
  dw.lose(1006)
  assert.equal(d.state().faceNote, 'The face stopped: the call goes on as voice only.')
  assert.equal(d.state().mode, 'voice')
  d.agent.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(d.ctx.sources.length, 1, 'the agent is heard directly again')
  assert.equal(d.state().phase, 'live')
  ok('a face that drops mid-call: a sentence, and the agent\'s voice is played directly again from the next chunk')
  await d.t.hangUp()

  // The card never came: the socket closes before `ready`.
  const f = await startCall()
  f.face().lose(1011)
  assert.equal(f.state().faceNote, 'The face could not start: voice only call.')
  assert.equal(f.state().phase, 'live')
  const g = await startCall()
  g.face().open()
  g.face().say({ type: 'error', message: 'boom' })
  assert.equal(g.state().faceNote, 'The face could not start: voice only call.')
  ok('a face that never comes up (the socket closes, or the service reports an error before ready) is a sentence, not an error, and not silence')
  await f.t.hangUp(); await g.t.hangUp()

  // The server refuses the face's session.
  for (const [code, expect] of [
    ['no-budget', /call budget of your account is used up: voice only call/],
    ['not-in-plan', /does not include the face: voice only call/],
    ['too-many', /reached today’s number of faces: voice only call/],
    ['throttled', /plan limits faces for the moment: voice only call/],
    ['call-in-progress', /A face is already open on your account: voice only call/],
    ['face-busy', /Every face is in a call right now: this call goes on in voice only/],
    ['workspace-refused', /not in the team chosen to pay for the face: voice only call/],
    ['server-too-old', /does not offer the face yet: voice only call/],
    ['not-configured', /face is not set up on the Kybernos server yet: voice only call/],
    ['server-unreachable', /face server is not answering: voice only call/],
    ['server-error', /The face is not available right now: voice only call/]
  ]) {
    const h = await startCall({ face: { ok: false, code, error: 'x' } })
    assert.match(h.state().faceNote, expect, code)
    assert.equal(h.state().mode, 'voice', code)
    assert.equal(h.state().phase, 'live', code)
    assert.equal(h.face(), undefined, code + ': no socket to the face')
    await h.t.hangUp()
  }
  const net = await startCall({ face: new Error('network') })
  assert.match(net.state().faceNote, /The face is not available right now/)
  assert.equal(net.state().phase, 'live')
  await net.t.hangUp()
  ok('every reason the server gives for no face is a sentence; the call is live, as voice only, and no socket to the face is opened')

  // The face plan sentence belongs only to the real plan refusal (`call_not_in_plan`). Any other server code is shown
  // as the real reason, never as « your plan does not include the face », in English and in French.
  for (const [answer, expect, label] of [
    [{ ok: false, code: 'not-in-plan', serverCode: 'call_not_in_plan', error: 'x' }, /does not include the face: voice only call/, 'the true plan refusal (`call_not_in_plan`) keeps the face plan sentence'],
    [{ ok: false, code: 'not-in-plan', serverCode: 'some_other_refusal', error: 'x' }, /refused the face \(some_other_refusal\): voice only call/, 'a `not-in-plan` carrying another server code shows that code, not the plan sentence'],
    [{ ok: false, code: 'server-refused', serverCode: 'workspace_not_allowed', error: 'x' }, /refused the face \(workspace_not_allowed\): voice only call/, '`workspace_not_allowed` as a server refusal shows its real code'],
    [{ ok: false, code: 'server-refused', serverCode: 'some_other_refusal', error: 'x' }, /refused the face \(some_other_refusal\): voice only call/, 'an unknown server code is shown as the real reason'],
    [{ ok: false, code: 'server-refused', error: 'x' }, /The Kybernos server refused the face: voice only call\./, 'a server refusal without a code still refuses plainly'],
    [{ ok: false, code: 'server-refused', serverCode: 'Bad Code!', error: 'x' }, /The Kybernos server refused the face: voice only call\./, 'a malformed serverCode is ignored and refuses plainly']
  ]) {
    const h = await startCall({ face: answer })
    assert.match(h.state().faceNote, expect, label)
    assert.equal(h.state().mode, 'voice', label)
    assert.equal(h.state().phase, 'live', label)
    assert.equal(h.face(), undefined, label + ': no socket to the face')
    if (answer.serverCode !== 'call_not_in_plan') assert.doesNotMatch(h.state().faceNote, /does not include the face/, label + ': never the plan sentence')
    if (answer.serverCode === 'call_not_in_plan') assert.doesNotMatch(h.state().faceNote, /refused the face/, label)
    await h.t.hangUp()
  }
  for (const [opts, answer, expect, notExpect, label] of [
    [{}, { ok: false, code: 'workspace-refused', serverCode: 'workspace_not_allowed', error: 'x' }, /not in the team chosen to pay for the face: voice only call/, /does not include the face/, '`workspace_not_allowed` keeps its team sentence (EN)'],
    [{ lang: 'fr' }, { ok: false, code: 'server-refused', serverCode: 'some_other_refusal', error: 'x' }, /a refusé le visage \(some_other_refusal\) : appel en voix seule/, /Ton offre ne comprend pas/, 'a face server refusal shows its real code in French (FR)'],
    [{ lang: 'fr' }, { ok: false, code: 'server-refused', error: 'x' }, /Le serveur Kybernos a refusé le visage : appel en voix seule\./, /Ton offre ne comprend pas/, 'a face server refusal without code refuses plainly in French (FR)'],
    [{ lang: 'fr' }, { ok: false, code: 'not-in-plan', serverCode: 'some_other_refusal', error: 'x' }, /a refusé le visage \(some_other_refusal\) : appel en voix seule/, /Ton offre ne comprend pas/, 'a `not-in-plan` with another serverCode never shows the plan sentence in French (FR)'],
    [{ lang: 'fr' }, { ok: false, code: 'not-in-plan', serverCode: 'call_not_in_plan', error: 'x' }, /Ton offre ne comprend pas le visage : appel en voix seule/, /refusé le visage/, 'the true plan refusal keeps the face plan sentence in French (FR)']
  ]) {
    const h = await startCall({ face: answer }, {}, opts)
    assert.match(h.state().faceNote, expect, label)
    assert.doesNotMatch(h.state().faceNote, notExpect, label)
    assert.equal(h.state().mode, 'voice', label)
    assert.equal(h.state().phase, 'live', label)
    await h.t.hangUp()
  }
  ok('the face plan sentence (« Ton offre… » / « Your plan does not include the face ») appears only for `call_not_in_plan`: any other server code shows the real reason, in English and in French')

  // No usable portrait.
  const p = await startCall({}, { portrait: undefined })
  assert.equal(p.state().faceNote, 'This member has no portrait yet: voice only call. Add one on its Persona page (the face is drawn from that picture).', 'a member with no picture: said plainly, with where to add one')
  assert.equal(p.state().mode, 'voice')
  assert.equal(p.face(), undefined)
  assert.deepEqual(paths(p.e), ['/agent-session'], 'no portrait, no face to draw: the face card is neither woken nor asked for (nothing billed for a face that cannot be drawn)')
  const kb = await startCall({}, { portrait: '', agent: 'kaby', name: 'Kaby' })
  assert.match(kb.state().faceNote, /^Kaby has no portrait yet: voice only call\. Add one in Kaby › Name, portrait and voice/)
  assert.deepEqual(paths(kb.e), ['/agent-session'])
  await kb.t.hangUp()
  const q = await startCall({}, {}, { portraitFails: true })
  assert.equal(q.state().faceNote, 'No portrait for this face: voice only call.')
  assert.equal(q.face(), undefined)
  ok('no portrait, or one that cannot be read: voice only, said in a sentence, nothing is sent to the face')
  await p.t.hangUp(); await q.t.hangUp()

  // High quality asked, Smooth served.
  const r = await startCall({ status: { faceQuality: 'high' }, face: Object.assign({}, FACE, { asked: 'high', quality: 'smooth', model: 'lite' }) })
  r.face().open(); r.face().say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
  assert.equal(r.state().faceNote, 'High quality is not available right now: Smooth face.')
  assert.equal(r.state().mode, 'video')
  ok('High quality asked and Smooth served: the face shows, and says which one it is')
  await r.t.hangUp()

  // French.
  const fr = await startCall({}, {}, { lang: 'fr' })
  assert.equal(fr.state().faceNote, 'Le visage démarre… (la voix marche déjà)')
  fr.face().open(); fr.face().say({ type: 'busy' })
  assert.equal(fr.state().faceNote, 'Tous les visages sont en appel en ce moment : l’appel continue en voix seule.')
  ok('the sentences are in the person\'s language')
  await fr.t.hangUp()
}

console.log('kybernos-call client (Kybernos face): every end of a call closes the face')
{
  const live = async (overrides, open) => {
    const a = await startCall(overrides, open)
    a.face().open(); a.face().say({ type: 'ready', model: 'lite', chunk_ms: 960, codec: 'h264' })
    return a
  }
  const a = await live()
  await a.t.hangUp()
  assert.deepEqual(plain(a.face().closed), [1000, 'call ended'])
  assert.equal(a.e.decoders[0].state, 'closed')
  assert.equal(a.e.clock.pending(), 0, 'no timer is left running')
  assert.deepEqual(plain(a.agent.closed), [1000, 'session completed'])
  ok('hanging up closes the face\'s socket (1000), the decoder and every timer, as well as the agent\'s socket')

  const b = await live()
  b.agent.say({ event: 'error', message: 'quota exceeded' })
  await flush()
  assert.equal(b.state().phase, 'error')
  assert.deepEqual(plain(b.face().closed), [1000, 'call ended'])
  ok('an error of the agent closes the face too')

  const c = await live({ session: Object.assign({}, SESSION, { maxSeconds: 30 }) })
  await c.e.clock.advance(31000)
  assert.deepEqual(plain(c.face().closed), [1000, 'call ended'])
  assert.equal(c.state().note, 'the call reached its maximum length')
  ok('the call\'s maximum length hangs up the face as well')

  const d = await live()
  d.agent.close(1006, '')
  await flush()
  assert.deepEqual(plain(d.face().closed), [1000, 'call ended'])
  ok('an agent that hangs up closes the face')

  // A new call while one is live: the first one's face is closed.
  const e1 = await live()
  e1.e.api['/status'] = STATUS
  const first = e1.face()
  await e1.t.open(Object.assign({}, OPEN))
  await flush()
  assert.deepEqual(plain(first.closed), [1000, 'call ended'])
  ok('a second call closes the first one\'s face')

  // Never opened: the agent fails before the face could start (no face socket, nothing to close).
  const f = makeEnv()
  const ft = f.run().__test
  f.api['/status'] = STATUS
  f.api['/agent-session'] = { ok: false, code: 'no-budget', error: 'x' }
  f.api['/face-session'] = FACE
  f.api['/face-wake'] = { ok: true, state: 'requested' }
  await ft.open(Object.assign({}, OPEN))
  await flush()
  assert.equal(faceWs(f), undefined)
  assert.equal(ft.getState().phase, 'error')
  assert.deepEqual(paths(f), ['/face-wake', '/agent-session'], 'the session of the face is not asked when the agent has none')
  ok('when the agent has no session the face\'s is never asked and nothing is opened')
}

console.log('kybernos-call client (Kybernos face): the face does not touch the stage hook')
{
  // A registered stage (`registerFaceStage`) keeps working when the Kybernos face is not the chosen one, and is left alone when it is.
  for (const [faceProvider, expected] of [['none', 1], ['kybernos', 0]]) {
    const e = makeEnv()
    const plugin = e.run()
    applyPlugin(plugin)
    let started = 0
    e.win.__KB_CALL__.registerFaceStage({ id: 'other', start: async () => { started += 1; return { onAudio () {}, onClear () {}, close () {} } } })
    e.api['/status'] = Object.assign({}, STATUS, { faceProvider })
    e.api['/agent-session'] = SESSION
    e.api['/face-session'] = FACE
    e.api['/face-wake'] = { ok: true }
    await plugin.__test.open(Object.assign({}, OPEN))
    await flush()
    const agent = agentWs(e)
    agent.open(); agent.say({ event: 'ack', stream_id: 'S-1' })
    await flush()
    assert.equal(started, expected, faceProvider)
    await plugin.__test.hangUp()
  }
  ok('a stage registered by another bundle is started as before when no Kybernos face is chosen, and left alone when it is')
}

console.log('kybernos-call client (Kybernos face): ' + pass + ' checks')
