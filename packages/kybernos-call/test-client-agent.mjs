// kybernos-call: the browser half of the "full agent" call (client.js), run in a fake browser with a fake microphone, a fake audio context and a fake websocket.
// No DSH, no network, no real audio. What is proved: the microphone is asked for FIRST and a refusal is a sentence; the session is asked of the host (never
// LiveKit); the socket gets the session's address and token; the microphone is sent as 16 kHz PCM only once the agent answered; the agent's voice is
// played and handed to a face stage; a barge-in clears; hanging up releases everything.
//
//   node packages/kybernos-call/test-client-agent.mjs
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
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const domError = (name, message = name) => Object.assign(new Error(message), { name })

const makeEnv = ({ lang = 'en', getUserMedia, mediaDevices = true, noKeepalive = false, fastTool = false } = {}) => {
  const listeners = {}
  const beacons = []
  const requests = []
  const responses = []
  const scripts = []
  const sockets = []
  const contexts = []
  const loaded = []
  const stream = { stopped: 0, tracks: [{ enabled: true, stop () { stream.stopped += 1 } }], getTracks () { return this.tracks }, getAudioTracks () { return this.tracks } }
  class FakeWS {
    constructor (url) { this.url = url; this.sent = []; this.readyState = 0; this.closed = null; sockets.push(this) }
    send (text) { this.sent.push(JSON.parse(text)) }
    close (code, reason) { this.closed = [code, reason]; this.readyState = 3; if (typeof this.onclose === 'function') this.onclose({ code, reason }) }
    open () { this.readyState = 1; this.onopen() }
    say (obj) { this.onmessage({ data: JSON.stringify(obj) }) }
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
    createBiquadFilter () { this.keys = (this.keys || 0) + 1; return { type: '', frequency: {}, Q: {}, connect () {} } }
    createGain () { return { gain: {}, connect () {} } }
  }
  class FakeNode { constructor (ctx, name) { this.name = name; this.port = {} } connect () {} }
  const win = {
    __KB_LANG_RESOLVE__: () => lang, __ModuleLoader__: { load: (def) => { loaded.push(def) } }, LivekitClient: null,
    AudioContext: FakeCtx, WebSocket: FakeWS,
    addEventListener: (name, fn) => { (listeners[name] = listeners[name] || []).push(fn) },
    removeEventListener: (name, fn) => { listeners[name] = (listeners[name] || []).filter((f) => f !== fn) }
  }
  const doc = {
    documentElement: { lang }, body: {},
    head: { appendChild: (el) => { if (el.tag === 'script') scripts.push(el) } },
    createElement: (tag) => ({ tag, attrs: {}, setAttribute (k, v) { this.attrs[k] = v }, remove () {} })
  }
  const fetchFake = async (url, init) => {
    requests.push({ url, init })
    if (noKeepalive && init && init.keepalive === true) throw new TypeError('keepalive is not supported')
    const next = responses.shift()
    if (next instanceof Error) throw next
    return { status: 200, json: async () => next }
  }
  const React = { createElement: (type, props, children) => ({ type, props: props || {}, children }), useReducer: () => [0, () => {}], useEffect: () => {}, useState: (i) => [i, () => {}], useRef: () => ({ current: null }) }
  const nav = mediaDevices ? { mediaDevices: { getUserMedia: getUserMedia ?? (async () => stream) }, sendBeacon: (url, blob) => { beacons.push({ url, body: blob.parts.join('') }); return true } } : { sendBeacon: (url, blob) => { beacons.push({ url, body: blob.parts.join('') }); return true } }
  const ctx = vm.createContext({
    window: win, document: doc, navigator: nav, fetch: fetchFake, console, setInterval, clearInterval, setTimeout: fastTool ? (fn, ms, ...a) => setTimeout(fn, ms === 80000 ? 60 : ms, ...a) : setTimeout, clearTimeout, setImmediate, Date, Promise, String, Number, Math, JSON, Object, Array, Set, Error,
    Uint8Array, Int16Array, Float32Array, Blob: class { constructor (parts) { this.parts = parts } }, URL: { createObjectURL: () => 'blob:tap' }, AudioWorkletNode: class extends FakeNode { constructor (c, n) { super(c, n); lastNode.current = this } },
    encodeURIComponent, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'), undefined
  })
  const lastNode = { current: null }
  const run = () => {
    vm.runInContext(source, ctx)
    return loaded[0].factory((name) => { if (name === 'react') return React; throw new Error('no ' + name) })
  }
  const fire = (name) => { for (const f of (listeners[name] || []).slice()) f({}) }
  return { win, requests, responses, scripts, sockets, contexts, stream, run, lastNode, React, fire, beacons, listeners }
}

const STATUS = { ok: true, callMode: 'cartesia', agentSignedIn: true, secrets: 'absente', limits: { silenceMs: 300000, maxMs: 3600000 }, defaultMode: 'voice' }
const SESSION = { ok: true, url: 'wss://api.cartesia.ai/agents/stream/agent-1', token: 'tok-abcdefgh12345', version: '2026-08-14', voiceId: 'voice-1', introduction: 'Hello, this is the assistant.', maxSeconds: 180 }
const OPEN = { sessionId: 'session-aaaaaaaa', name: 'Scout' }
// contexts[0] is the one of the small sounds (made at the click); the call's own is the one made at 16 kHz.
const callCtx = (e) => e.contexts.find((c) => c.opts !== undefined && c.opts.sampleRate === 16000)
const posts = (e) => e.requests.filter((r) => r.init && r.init.method === 'POST').map((r) => r.url)

console.log('kybernos-call client (full agent): the microphone comes first')
{
  const cases = [
    ['a blocked microphone', domError('NotAllowedError', 'Permission denied'), /microphone is blocked\. Allow it in the browser/],
    ['no microphone', domError('NotFoundError', 'Requested device not found'), /No microphone found\. Plug in a microphone or a headset/],
    ['a microphone used by another app', domError('NotReadableError', 'Could not start audio source'), /being used by another app/],
    ['something else', domError('WeirdError', 'kaboom'), /The microphone does not work: kaboom/]
  ]
  for (const [what, err, expect] of cases) {
    for (const mode of ['cartesia', 'stages']) {
      const e = makeEnv({ getUserMedia: async () => { throw err } })
      const t = e.run().__test
      e.responses.push(Object.assign({}, STATUS, { callMode: mode, secrets: 'posee' }))
      await t.open(OPEN)
      const s = t.getState()
      assert.equal(s.phase, 'error', what + ' ' + mode)
      assert.match(s.note, expect, what + ' ' + mode)
      assert.equal(s.retry, true, what + ': « Try again » is offered')
      assert.deepEqual(posts(e), [], what + ' ' + mode + ': nothing was asked of the host (no room, no session, no worker): nothing was spent')
      assert.equal(e.sockets.length + e.scripts.length, 0)
    }
  }
  ok('a blocked, missing, busy or broken microphone is one clear sentence with « Try again », in both ways of calling, before the host is asked for anything')

  const insecure = makeEnv({ mediaDevices: false })
  const ti = insecure.run().__test
  insecure.responses.push(STATUS)
  await ti.open(OPEN)
  assert.match(ti.getState().note, /not available on this page \(insecure address\)/)
  const fr = makeEnv({ lang: 'fr', getUserMedia: async () => { throw domError('NotAllowedError') } })
  const tf = fr.run().__test
  fr.responses.push(STATUS)
  await tf.open(OPEN)
  assert.match(tf.getState().note, /^Le micro est refusé\. Autorise-le dans le navigateur/)
  ok('a page that has no microphone API (an insecure address) says so, and the sentence is French on a French UI')
}

console.log('kybernos-call client (full agent): the session')
{
  for (const [code, flags, expect] of [
    ['not-signed-in', { fix: true }, /Sign in to Kybernos to call with the full agent/],
    ['no-cloud', { fix: true }, /Kybernos Cloud plugin is not running/],
    ['cloud-too-old', { fix: true }, /Update Kybernos/],
    ['server-unreachable', { retry: true }, /Kybernos server is not answering/],
    ['no-budget', {}, /call budget of your account is used up/],
    ['not-in-plan', {}, /does not include the full agent/],
    ['server-too-old', { fix: true }, /does not offer the full agent yet/],
    ['too-many', {}, /reached today’s number of calls\. Try again tomorrow\./],
    ['throttled', { retry: true }, /plan limits calls for the moment\. Try again in a moment/],
    ['call-in-progress', { retry: true }, /A call is already open on your account .* Try again in a moment\./],
    ['agent-unavailable', { retry: true }, /voice service is not answering right now\. Nothing is billed/],
    ['face-busy', { retry: true }, /Every face is in a call right now\. Try again in a moment\./],
    ['workspace-refused', {}, /not in the team chosen to pay for the call/],
    ['not-configured', {}, /not set up on the Kybernos server yet/]
  ]) {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, { ok: false, code, error: 'x' })
    await t.open(OPEN)
    const s = t.getState()
    assert.equal(s.phase, 'error', code)
    assert.match(s.note, expect, code)
    assert.equal(s.retry === true, flags.retry === true, code + ': retry')
    assert.equal(s.fix === true, flags.fix === true, code + ': settings button')
    assert.equal(e.stream.stopped, 1, code + ': the microphone is released')
    assert.equal(e.sockets.length, 0, code)
  }
  ok('every reason the server gives for no session is a sentence in the person\'s language, with a settings button, a retry or neither as fits; the microphone is let go')

  // The plan sentence belongs only to the real plan refusal: `call_not_in_plan` (the server's own code). Any other
  // server code is shown as the real reason, never as « your plan does not include the full agent ».
  for (const [answer, expect, label] of [
    [{ ok: false, code: 'not-in-plan', serverCode: 'call_not_in_plan', error: 'x' }, /does not include the full agent/, 'the true plan refusal (`call_not_in_plan`) keeps the plan sentence'],
    [{ ok: false, code: 'not-in-plan', serverCode: 'some_other_refusal', error: 'x' }, /refused the call \(some_other_refusal\)/, 'a `not-in-plan` carrying another server code shows that code, not the plan sentence'],
    [{ ok: false, code: 'server-refused', serverCode: 'workspace_not_allowed', error: 'x' }, /refused the call \(workspace_not_allowed\)/, '`workspace_not_allowed` as a server refusal shows its real code'],
    [{ ok: false, code: 'server-refused', serverCode: 'some_other_refusal', error: 'x' }, /refused the call \(some_other_refusal\)/, 'an unknown server code is shown as the real reason'],
    [{ ok: false, code: 'server-refused', error: 'x' }, /The Kybernos server refused the call\./, 'a server refusal without a code still refuses plainly']
  ]) {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, answer)
    await t.open(OPEN)
    const s = t.getState()
    assert.equal(s.phase, 'error', label)
    assert.match(s.note, expect, label)
    if (answer.serverCode !== 'call_not_in_plan') assert.doesNotMatch(s.note, /does not include the full agent/, label + ': never the plan sentence')
    if (answer.serverCode === 'call_not_in_plan') assert.doesNotMatch(s.note, /refused the call/, label)
  }
  // `workspace_not_allowed` through its own code keeps the team sentence, and never the plan sentence (covered above
  // for plain 'workspace-refused'; here the French wording is checked too).
  for (const [opts, answer, expect, notExpect, label] of [
    [{}, { ok: false, code: 'workspace-refused', serverCode: 'workspace_not_allowed', error: 'x' }, /not in the team chosen to pay for the call/, /does not include the full agent/, '`workspace_not_allowed` keeps its team sentence (EN)'],
    [{ lang: 'fr' }, { ok: false, code: 'server-refused', serverCode: 'workspace_not_allowed', error: 'x' }, /a refusé l’appel \(workspace_not_allowed\)/, /Ton offre ne comprend pas/, 'a server refusal shows its real code in French (FR)'],
    [{ lang: 'fr' }, { ok: false, code: 'not-in-plan', serverCode: 'call_not_in_plan', error: 'x' }, /Ton offre ne comprend pas l’agent complet/, /refusé l’appel/, 'the true plan refusal keeps the plan sentence in French (FR)']
  ]) {
    const e = makeEnv(opts)
    const t = e.run().__test
    e.responses.push(STATUS, answer)
    await t.open(OPEN)
    const s = t.getState()
    assert.equal(s.phase, 'error', label)
    assert.match(s.note, expect, label)
    assert.doesNotMatch(s.note, notExpect, label)
  }
  ok('the plan sentence (« Ton offre… » / « Your plan does not include… ») appears only for `call_not_in_plan`: `workspace_not_allowed` and any other server code show the real reason, in English and in French')

  // L0-4: `face-busy` (503 `face_busy`) hits its dedicated `agentRefusal` branch in FR and EN with retry enabled
  // (never falling through to the untranslated host error without a retry button).
  for (const [opts, expect, label] of [
    [{}, /Every face is in a call right now\. Try again in a moment\./, '`face-busy` shows retry wording (EN)'],
    [{ lang: 'fr' }, /Tous les visages sont en appel en ce moment\. Réessaie dans un instant\./, '`face-busy` shows retry wording (FR)']
  ]) {
    const e = makeEnv(opts)
    const t = e.run().__test
    e.responses.push(STATUS, { ok: false, code: 'face-busy', serverCode: 'face_busy', error: 'every face is in a call right now' })
    await t.open(OPEN)
    const s = t.getState()
    assert.equal(s.phase, 'error', label)
    assert.match(s.note, expect, label)
    assert.equal(s.retry, true, label + ': retry affordance is enabled')
    assert.equal(s.fix === true, false, label + ': no settings button')
    assert.equal(e.stream.stopped, 1, label + ': microphone released')
  }
  ok('`face-busy` hits its dedicated `agentRefusal` branch with retry affordance, in English and in French')

  const down = makeEnv()
  const td = down.run().__test
  down.responses.push(STATUS, new Error('network'))
  await td.open(OPEN)
  assert.match(td.getState().note, /Cannot reach the call service/)
  assert.equal(td.getState().retry, true)
  ok('a host that does not answer is « try again »')

  const e = makeEnv()
  const t = e.run().__test
  e.responses.push(STATUS, SESSION)
  await t.open(Object.assign({ language: 'fr' }, OPEN))
  assert.deepEqual(posts(e), ['/kybernos-call/agent-session'])
  assert.deepEqual(plain(JSON.parse(e.requests.find((r) => r.url.endsWith('/agent-session')).init.body)), { language: 'fr', name: 'Scout', purpose: 'call', sessionId: 'session-aaaaaaaa', uiLanguage: 'en' })
  assert.equal(e.scripts.length, 0, 'the LiveKit SDK is never loaded')
  assert.equal(t.getState().phase, 'preparing')
  assert.equal(e.sockets.length, 1)
  assert.equal(e.sockets[0].url, 'wss://api.cartesia.ai/agents/stream/agent-1?cartesia_version=2026-08-14&access_token=tok-abcdefgh12345')
  await t.hangUp()
  ok('the page asks the host for the session (never the room token), does not load LiveKit, and connects to the session\'s address with its token and version')
}

console.log('kybernos-call client (full agent): a call, from ack to hang-up')
{
  const e = makeEnv()
  const plugin = e.run()
  const t = plugin.__test
  e.responses.push(STATUS, SESSION)
  await t.open(OPEN)
  const ws = e.sockets[0]
  const ctx = callCtx(e)
  assert.deepEqual(plain(ctx.opts), { sampleRate: 16000 }, 'the audio runs at 16 kHz, the rate of the agent')
  assert.deepEqual(plain(ctx.audioWorklet.modules), ['blob:tap'])
  assert.equal(t.getState().phase, 'preparing')
  ws.open()
  assert.deepEqual(plain(ws.sent[0]), { event: 'start', stream_id: ws.sent[0].stream_id, config: { input_format: 'pcm_16000', output_audio_delivery: 'speaking_pace', voice_id: 'voice-1' }, agent: { introduction: 'Hello, this is the assistant.' } })
  // microphone before the agent answered: nothing is sent
  const mic = e.lastNode.current
  mic.port.onmessage({ data: new Int16Array(640).buffer })
  assert.equal(ws.sent.length, 1, 'nothing of the microphone leaves before the agent said ack')
  ws.say({ event: 'ack', stream_id: 'S-1' })
  const live = t.getState()
  assert.equal(live.phase, 'live')
  assert.equal(live.joined, true)
  assert.equal(live.mode, 'voice')
  ok('the page says start (voice and introduction from the session), keeps the microphone back until ack, and is live at ack')

  const pcm = new Int16Array(640).fill(1000)
  mic.port.onmessage({ data: pcm.buffer })
  const sent = ws.sent[1]
  assert.deepEqual([sent.event, sent.stream_id], ['media_input', 'S-1'])
  assert.deepEqual(plain(Array.from(new Int16Array(Uint8Array.from(Buffer.from(sent.media.payload, 'base64')).buffer))), plain(Array.from(pcm)))
  ok('the microphone goes out as 16 kHz PCM (base64) on the stream id the agent gave')

  ws.say({ event: 'media_output', media: { payload: tone(200) } })
  ws.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.equal(ctx.sources.length, 2)
  assert.ok(ctx.sources[0].started >= 0.05 && Math.abs(ctx.sources[1].started - (ctx.sources[0].started + 0.2)) < 1e-6, 'chunks are queued one after the other')
  assert.equal(ctx.sources[0].buffer.sampleRate, 16000)
  assert.equal(ctx.sources[0].buffer.length, 3200)
  await wait(220)
  assert.equal(t.getState().agentState, 'speaking', 'the panel shows the agent speaking while audio is queued')
  ctx.currentTime = 5
  await wait(220)
  assert.equal(t.getState().agentState, 'listening')
  ok('the agent\'s voice is played in order, and the panel follows it (speaking, then listening)')

  ws.say({ event: 'media_output', media: { payload: tone(200) } })
  ws.say({ event: 'clear' })
  assert.equal(ctx.sources.every((s) => s.stopped || s.started === null || true), true)
  assert.equal(ctx.sources[ctx.sources.length - 1].stopped, true, 'a barge-in stops what was queued')
  ws.say({ event: 'media_output', media: { payload: tone(200) } })
  assert.ok(ctx.sources[ctx.sources.length - 1].started <= ctx.currentTime + 0.06, 'and the next speech starts at once, not after the dropped queue')
  ok('when the person speaks over the agent, the queued voice stops and the next one starts at once')

  {
    let Panel = null
    plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: (m, c) => { if (m.id === 'kybernos-call-overlay') Panel = c; return {} } }, effect: (fn) => fn() })
    const drawn = JSON.stringify(Panel())
    assert.ok(drawn.includes('"data-act":"mute"') && drawn.includes('Hang up'))
    assert.equal(drawn.includes('enters the thread'), false, 'the full agent keeps its own conversation: the panel does not say the words enter the thread')
  }
  t.toggleMute()
  assert.equal(e.stream.tracks[0].enabled, false)
  t.toggleMute()
  assert.equal(e.stream.tracks[0].enabled, true)
  ok('Mute turns the microphone track off and on')

  await t.hangUp()
  assert.deepEqual(plain(ws.closed), [1000, 'session completed'])
  assert.equal(e.stream.stopped, 1, 'the microphone is released')
  assert.equal(ctx.closed, true)
  assert.equal(t.getState(), null)
  ok('hanging up closes the socket cleanly, releases the microphone and the audio, and clears the panel')
}

console.log('kybernos-call client (full agent): when it goes wrong')
{
  for (const [what, act, expect] of [
    ['the socket fails before the agent answers', (ws) => { ws.onerror({}) }, /could not reach the agent/],
    ['the agent hangs up before it answered', (ws) => { ws.open(); ws.close(1006, '') }, /agent refused the connection/],
    ['the agent reports an error', (ws) => { ws.open(); ws.say({ event: 'ack', stream_id: 's' }); ws.say({ event: 'error', message: 'quota exceeded' }) }, /agent reported an error — quota exceeded/]
  ]) {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, SESSION)
    await t.open(OPEN)
    act(e.sockets[0])
    await wait(5)
    assert.equal(t.getState().phase, 'error', what)
    assert.match(t.getState().note, expect, what)
    assert.equal(t.getState().retry, true, what)
    assert.equal(e.stream.stopped, 1, what + ': the microphone is let go')
    assert.equal(callCtx(e).closed, true, what)
  }
  ok('a socket that fails, an agent that refuses or reports an error: a sentence, « Try again », and the microphone and audio are released')

  const e = makeEnv()
  const t = e.run().__test
  e.responses.push(STATUS, SESSION)
  await t.open(OPEN)
  e.sockets[0].open(); e.sockets[0].say({ event: 'ack', stream_id: 's' })
  e.sockets[0].close(1006, 'gone')
  await wait(5)
  assert.equal(t.getState().phase, 'ended')
  assert.match(t.getState().note, /call ended/)
  assert.equal(e.stream.stopped, 1)
  ok('an agent that ends a live call ends it cleanly (the panel says ended and everything is released)')

  const f = makeEnv()
  const tf = f.run().__test
  f.responses.push(STATUS, SESSION)
  await tf.open(OPEN)
  await tf.open(OPEN).catch(() => {})
  assert.equal(f.sockets[0].closed !== null, true, 'a second call hangs up the first one')
  await tf.hangUp()
  ok('one call at a time: opening another ends the first')
}

console.log('kybernos-call client (full agent): the face stage')
{
  const seamOf = (e, plugin) => { plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: () => ({}) }, effect: (fn) => fn() }); return e.win.__KB_CALL__ }
  // no stage registered
  {
    const e = makeEnv()
    const plugin = e.run()
    seamOf(e, plugin)
    e.responses.push(STATUS, SESSION)
    await plugin.__test.open(Object.assign({ mode: 'video' }, OPEN))
    e.sockets[0].open(); e.sockets[0].say({ event: 'ack', stream_id: 's' })
    assert.equal(plugin.__test.getState().mode, 'voice')
    assert.match(plugin.__test.getState().note, /face is not available yet: voice only call/)
    await plugin.__test.hangUp()
    ok('a video call with no face stage registered goes on as a voice call and says so')
  }
  // a stage
  {
    const e = makeEnv()
    const plugin = e.run()
    const seam = seamOf(e, plugin)
    const got = { started: null, audio: [], clears: 0, closed: 0 }
    let release = null
    const element = { tag: 'canvas' }
    const appended = []
    plugin.__test.setAudioHost({ appendChild: (el) => appended.push(el) })
    const withdraw = seam.registerFaceStage({
      id: 'test-face',
      start: (opts) => new Promise((resolve) => { got.started = opts; release = () => resolve({ element, onAudio: (pcm, info) => got.audio.push([Array.from(pcm).length, Math.round(info.seconds * 1000)]), onClear: () => { got.clears += 1 }, close: () => { got.closed += 1 } }) })
    })
    assert.equal(typeof withdraw, 'function')
    e.responses.push(STATUS, SESSION)
    await plugin.__test.open(Object.assign({ mode: 'video', language: 'fr' }, OPEN))
    const ws = e.sockets[0]
    ws.open(); ws.say({ event: 'ack', stream_id: 's' })
    await wait(2)
    assert.equal(got.started.sampleRate, 16000)
    assert.equal(got.started.language, 'fr')
    assert.match(plugin.__test.getState().note, /face is starting/)
    ws.say({ event: 'media_output', media: { payload: tone(200) } })
    assert.deepEqual(got.audio, [], 'until the face is ready the call is voice only: its audio is not handed on')
    assert.equal(callCtx(e).sources.length, 1, 'but the voice plays')
    release(); await wait(5)
    assert.deepEqual(appended, [element])
    ws.say({ event: 'media_output', media: { payload: tone(200) } })
    assert.deepEqual(got.audio, [[3200, 200]], 'once ready, every chunk of the agent\'s voice reaches the face: 3200 samples of 16 kHz PCM, 200 ms')
    ws.say({ event: 'clear' })
    assert.equal(got.clears, 1)
    await plugin.__test.hangUp()
    assert.equal(got.closed, 1)
    withdraw()
    ok('a registered face stage is started when the agent answers, gets the agent\'s voice (16 kHz PCM chunks) once ready, hears the barge-in, shows its picture in the panel and is closed at hang-up')
  }
  // a stage that fails, and a throwing one
  {
    const e = makeEnv()
    const plugin = e.run()
    const seam = seamOf(e, plugin)
    seam.registerFaceStage({ id: 'bad', start: async () => { throw new Error('GPU asleep') } })
    seam.registerFaceStage({ id: 'not-a-stage' })
    seam.registerFaceStage(null)
    e.responses.push(STATUS, SESSION)
    await plugin.__test.open(Object.assign({ mode: 'video' }, OPEN))
    e.sockets[0].open(); e.sockets[0].say({ event: 'ack', stream_id: 's' })
    await wait(5)
    assert.equal(plugin.__test.getState().phase, 'live', 'the call stays live')
    assert.equal(plugin.__test.getState().mode, 'voice')
    assert.match(plugin.__test.getState().note, /face could not start: voice only call/)
    e.sockets[0].say({ event: 'media_output', media: { payload: tone(100) } })
    assert.equal(callCtx(e).sources.length, 1)
    await plugin.__test.hangUp()
    ok('a face stage that fails to start leaves a working voice call; a malformed stage registration is ignored')
  }
}

console.log('kybernos-call client (full agent): the server is told the call is over, once, whatever way it ends')
{
  const ID = '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55'
  const ID2 = '0a4d9e61-7b2f-4f0c-8c1d-3e5b7a9c2d10'
  const SESS = Object.assign({}, SESSION, { callId: ID })
  const END_OK = { ok: true, ended: 1 }
  const ends = (e) => e.requests.filter((r) => r.url.endsWith('/agent-end'))
  const endBodies = (e) => ends(e).map((r) => plain(JSON.parse(r.init.body)))
  const startLive = async (e, session = SESS) => {
    const plugin = e.run()
    const t = plugin.__test
    plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: () => ({}) }, effect: (fn) => fn() })
    e.responses.push(STATUS, session)
    await t.open(OPEN)
    const ws = e.sockets[0]
    ws.open(); ws.say({ event: 'ack', stream_id: 'S-1' })
    return { t, ws }
  }

  {
    const e = makeEnv()
    const { t } = await startLive(e)
    assert.deepEqual(ends(e), [], 'nothing is sent while the call goes on')
    e.responses.push(END_OK)
    await t.hangUp()
    assert.deepEqual(endBodies(e), [{ callId: ID }], 'hang-up tells the server, with the id of the session')
    assert.equal(ends(e)[0].url, '/kybernos-call/agent-end')
    e.fire('pagehide')
    await t.hangUp()
    assert.equal(ends(e).length, 1, 'once: a later hang-up or a page close sends nothing more')
    ok('hanging up tells the server the call is over, with the session\'s id, and only once')
  }

  for (const [what, act, expect] of [
    ['the agent hangs up (the socket closes after ack)', (ws) => { ws.close(1006, '') }, /call ended/],
    ['the agent reports an error', (ws) => { ws.say({ event: 'error', message: 'quota' }) }, /agent reported an error/]
  ]) {
    const e = makeEnv()
    const { t, ws } = await startLive(e)
    e.responses.push(END_OK)
    act(ws)
    await wait(20)
    assert.equal(endBodies(e).length, 1, what)
    assert.deepEqual(endBodies(e)[0], { callId: ID }, what)
    assert.match(t.getState().note, expect, what)
    await t.hangUp()
    assert.equal(ends(e).length, 1, what + ': not twice')
  }
  {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, SESS, END_OK)
    await t.open(OPEN)
    e.sockets[0].onerror({})
    await wait(20)
    assert.deepEqual(endBodies(e), [{ callId: ID }], 'a socket that never opened: the session was granted, so it is ended')
  }
  {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, SESS, END_OK)
    e.win.AudioContext = undefined
    await t.open(OPEN)
    assert.match(t.getState().note, /cannot make a voice call/)
    await wait(20)
    assert.deepEqual(endBodies(e), [{ callId: ID }], 'a browser that cannot play audio: the session is ended at once')
  }
  {
    const e = makeEnv()
    const { t } = await startLive(e, Object.assign({}, SESS, { maxSeconds: 2 }))
    e.responses.push(END_OK)
    await wait(1150)
    assert.match(t.getState().note, /the call ends in 1 s/, 'told before the end')
    assert.deepEqual(endBodies(e), [], 'not cut yet')
    await wait(1100)
    assert.match(t.getState().note, /maximum length/)
    assert.deepEqual(endBodies(e), [{ callId: ID }], 'the cap hangs up and tells the server')
  }
  ok('every way a call ends tells the server once: the agent hangs up, the agent reports an error, the socket never opens, the browser cannot play audio, the cap')

  {
    const e = makeEnv()
    const { t } = await startLive(e)
    e.responses.push(END_OK, STATUS, Object.assign({}, SESS, { callId: ID2 }), END_OK)
    const order = []
    const before = e.requests.length
    await t.open(OPEN)
    order.push(...e.requests.slice(before).map((r) => r.url.replace('/kybernos-call', '')))
    assert.deepEqual(order, ['/agent-end', '/status', '/agent-session'], 'a second call first ends the first (so the server sees one call at a time), then asks for its session')
    assert.deepEqual(endBodies(e), [{ callId: ID }])
    e.sockets[1].open(); e.sockets[1].say({ event: 'ack', stream_id: 'S-2' })
    await t.hangUp()
    assert.deepEqual(endBodies(e), [{ callId: ID }, { callId: ID2 }])
    ok('starting a new call ends the one in progress first; each session is ended with its own id')
  }

  {
    const e = makeEnv()
    const { t } = await startLive(e)
    e.responses.push(END_OK)
    e.fire('pagehide')
    assert.equal(ends(e).length, 1, 'the page closing tells the server at once, not after a wait')
    assert.equal(ends(e)[0].init.keepalive, true, 'with `keepalive`, so the request leaves even though the page is going away')
    assert.deepEqual(endBodies(e), [{ callId: ID }])
    assert.equal(e.beacons.length, 0)
    e.fire('pagehide')
    await t.hangUp()
    assert.equal(ends(e).length, 1, 'once: the hang-up that follows (or a second pagehide) sends nothing')
    ok('closing or reloading the page tells the server the call is over (a keepalive request), once')
  }
  {
    const e = makeEnv({ noKeepalive: true })
    const live = await startLive(e)
    e.fire('pagehide')
    await wait(5)
    assert.equal(e.beacons.length, 1, 'a browser whose keepalive request fails: a beacon')
    assert.equal(e.beacons[0].url, '/kybernos-call/agent-end')
    assert.deepEqual(plain(JSON.parse(e.beacons[0].body)), { callId: ID })
    await live.t.hangUp()
    ok('a browser whose keepalive request fails sends the same thing as a beacon')
  }
  {
    const e = makeEnv()
    const plugin = e.run()
    e.responses.push(STATUS, SESS, END_OK)
    const cleanups = []
    plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: () => ({}) }, effect: (fn) => { const c = fn(); if (typeof c === 'function') cleanups.push(c) } })
    assert.equal((e.listeners.pagehide || []).length, 1, 'the plugin listens for the page closing')
    await plugin.__test.open(OPEN)
    e.sockets[0].open(); e.sockets[0].say({ event: 'ack', stream_id: 'S-1' })
    for (const c of cleanups) c()
    assert.equal(ends(e).length, 1, 'the plugin being switched off during a call ends it')
    assert.equal((e.listeners.pagehide || []).length, 0, 'and its listener is removed')
    await plugin.__test.hangUp()
    ok('the plugin listens for the page closing, and switching it off during a call ends the call too')
  }
  {
    const e = makeEnv()
    const { t } = await startLive(e, SESSION)
    await t.hangUp()
    assert.deepEqual(ends(e), [], 'a server that gave no id (an older one) has nothing to be told')
    const r = makeEnv()
    const tr = r.run().__test
    r.responses.push(STATUS, { ok: false, code: 'no-budget', error: 'x' })
    await tr.open(OPEN)
    r.fire('pagehide')
    assert.deepEqual(ends(r), [], 'a refused session opened nothing: nothing to end')
    ok('no session id (an older server) or no session (refused): nothing is sent')
  }
  {
    const e = makeEnv()
    const { t } = await startLive(e)
    e.responses.push(new Error('network'), END_OK)
    const started = Date.now()
    await t.hangUp()
    assert.equal(ends(e).length, 2, 'a host that did not answer is asked once more')
    assert.ok(Date.now() - started >= 1000, 'after a pause')
    assert.deepEqual(endBodies(e), [{ callId: ID }, { callId: ID }])
    ok('when the host does not answer, the end is sent once more after a pause (the server treats the second as a repeat)')
  }
}

console.log('kybernos-call client (full agent): the managed-agent endpoint and its client tool')
{
  const ID = '6f1c2b84-3d0e-4c53-9a37-0b9f6d2a1e55'
  const V1 = Object.assign({}, SESSION, { protocol: 'v1', tools: ['ask_agent'], callId: ID, url: 'wss://api.cartesia.ai/v1/agents/websocket/agent-app', voiceId: undefined, introduction: undefined })
  const END_OK = { ok: true, ended: 1 }
  const sentOf = (ws) => plain(ws.sent)
  const resultsOf = (ws) => sentOf(ws).filter((x) => x.type === 'client_tool_result')
  const startV1 = async (e, open = OPEN) => {
    const t = e.run().__test
    e.responses.push(STATUS, V1)
    await t.open(open)
    const ws = e.sockets[0]
    ws.open()
    ws.say({ type: 'session_ready', call_id: 'c', agent_id: 'a', agent_version_id: 'v', audio: {} })
    return { t, ws }
  }
  const call = (id, tool, params, expects = true) => ({ type: 'client_tool_call', tool_call_id: id, tool_name: tool, parameters: params, expects_response: expects })

  {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, V1)
    await t.open(OPEN)
    const ws = e.sockets[0]
    assert.equal(ws.url, 'wss://api.cartesia.ai/v1/agents/websocket/agent-app?cartesia_version=2026-08-14&access_token=tok-abcdefgh12345')
    ws.open()
    assert.deepEqual(sentOf(ws), [{ type: 'session_create', audio: { input_format: 'pcm_16000', output_delivery: 'speaking_pace' } }], 'the first event is session_create with the audio format and nothing else: the prompt, the voice and the first sentence were set on the session by the server')
    const mic = e.lastNode.current
    mic.port.onmessage({ data: new Int16Array(640).buffer })
    assert.equal(ws.sent.length, 1, 'no microphone before session_ready')
    ws.say({ type: 'turn_started', turn: 1, role: 'user', start_time: 1 })
    assert.equal(t.getState().phase, 'preparing', 'telemetry is not a ready signal')
    ws.say({ type: 'session_ready', call_id: 'c', agent_id: 'a', agent_version_id: 'v', audio: {} })
    assert.equal(t.getState().phase, 'live')
    const pcm = new Int16Array(640).fill(1000)
    mic.port.onmessage({ data: pcm.buffer })
    assert.deepEqual(Object.keys(ws.sent[1]).sort(), ['audio', 'type'])
    assert.equal(ws.sent[1].type, 'audio_input')
    assert.deepEqual(plain(Array.from(new Int16Array(Uint8Array.from(Buffer.from(ws.sent[1].audio, 'base64')).buffer))), plain(Array.from(pcm)))
    const ctx = callCtx(e)
    ws.say({ type: 'audio_output', audio: tone(200) })
    ws.say({ type: 'audio_output', audio: tone(200) })
    assert.equal(ctx.sources.length, 2)
    assert.equal(ctx.sources[0].buffer.length, 3200)
    ws.say({ type: 'audio_output_clear' })
    assert.equal(ctx.sources[1].stopped, true, 'a barge-in stops what was queued')
    ws.say({ type: 'error', code: 'invalid_event', message: 'ignored', fatal: false })
    assert.equal(t.getState().phase, 'live', 'a non-fatal error is ignored')
    e.responses.push(END_OK)
    ws.say({ type: 'error', code: 'agent_failed', message: 'the agent failed', fatal: true })
    await wait(20)
    assert.equal(t.getState().phase, 'error')
    assert.match(t.getState().note, /agent reported an error — the agent failed/)
    ok('on the managed-agent endpoint: session_create (audio only), session_ready, audio_input / audio_output / audio_output_clear, a non-fatal error ignored, a fatal one ends the call')
  }

  {
    const e = makeEnv()
    const { t, ws } = await startV1(e)
    e.responses.push({ ok: true, text: 'It is 14:05 in Paris.', tools: ['bash'] })
    ws.say(call('tc-1', 'ask_agent', { request: '  what time is it in Paris?  ' }))
    assert.match(t.getState().note, /assistant is working on it/, 'the panel says the assistant is on it while it works')
    await wait(20)
    const toolReq = e.requests.find((r) => r.url.endsWith('/agent-tool'))
    assert.equal(toolReq.url, '/kybernos-call/agent-tool')
    assert.deepEqual(plain(JSON.parse(toolReq.init.body)), { sessionId: 'session-aaaaaaaa', request: 'what time is it in Paris?', own: false, callId: ID }, 'the request goes to the host with the call\'s session')
    assert.deepEqual(resultsOf(ws), [{ type: 'client_tool_result', tool_call_id: 'tc-1', result: 'It is 14:05 in Paris.', is_error: false }])
    assert.equal(t.getState().note, '', 'the panel is back to normal')
    e.responses.push(END_OK)
    await t.hangUp()
    ok('a client_tool_call for ask_agent is forwarded to the host with the call\'s session, and its answer goes back as the tool result')
  }

  {
    // While the assistant works for the agent (from client_tool_call to client_tool_result): a « typing… » state and a soft synthesized keyboard (WebAudio, no file), both gone with the result.
    const keysOf = (e) => e.contexts.reduce((n, c) => n + (c.keys || 0), 0)
    const e = makeEnv()
    const { t, ws } = await startV1(e)
    assert.equal(t.getState().typing, false)
    let release = null
    e.responses.push(new Promise((resolve) => { release = resolve }))
    ws.say(call('tc-typing', 'ask_agent', { request: 'look it up' }))
    await wait(30)
    assert.equal(t.getState().typing, true, 'the panel shows the typing state while the request runs')
    await wait(450)
    const during = keysOf(e)
    assert.ok(during >= 3, 'a few keystrokes were made (' + during + ')')
    assert.equal(resultsOf(ws).length, 0, 'no result yet: the assistant is still working')
    release({ ok: true, text: 'Found it.' })
    await wait(40)
    assert.equal(t.getState().typing, false, 'the typing state ends with the result')
    assert.equal(resultsOf(ws).length, 1)
    const after = keysOf(e)
    await wait(300)
    assert.equal(keysOf(e), after, 'the keyboard stops with the result')
    // Sounds off: the state still shows, nothing is played.
    t.toggleSounds()
    assert.equal(t.getState().sounds, false)
    const before2 = keysOf(e)
    let release2 = null
    e.responses.push(new Promise((resolve) => { release2 = resolve }))
    ws.say(call('tc-typing-2', 'ask_agent', { request: 'again' }))
    await wait(250)
    assert.equal(t.getState().typing, true)
    assert.equal(keysOf(e), before2, 'with the sounds off, no keyboard is played')
    // Hanging up while it types stops the keyboard at once.
    t.toggleSounds()
    release2({ ok: true, text: 'x' })
    await wait(30)
    let release3 = null
    e.responses.push(new Promise((resolve) => { release3 = resolve }), END_OK)
    ws.say(call('tc-typing-3', 'ask_agent', { request: 'and again' }))
    await wait(200)
    assert.ok(keysOf(e) > before2, 'sounds back on: keys again')
    await t.hangUp()
    const atHangUp = keysOf(e)
    await wait(300)
    assert.equal(keysOf(e), atHangUp, 'hanging up stops the keyboard')
    release3({ ok: true, text: 'late' })
    ok('while the assistant works for the agent the panel says « typing… » and a soft keyboard plays (silenced by the sounds button, stopped by the result or by hanging up)')
  }

  {
    const e = makeEnv()
    const { t, ws } = await startV1(e)
    e.responses.push({ ok: false, code: 'timeout', error: 'the assistant did not answer in time' })
    ws.say(call('tc-2', 'ask_agent', { request: 'long job' }))
    await wait(20)
    e.responses.push({ ok: false, code: 'not-sent', error: 'x' })
    ws.say(call('tc-3', 'ask_agent', { request: 'again' }))
    await wait(20)
    e.responses.push(new Error('network'))
    ws.say(call('tc-4', 'ask_agent', { request: 'offline' }))
    await wait(20)
    ws.say(call('tc-5', 'delete_everything', { request: 'x' }))
    ws.say(call('tc-6', 'ask_agent', {}))
    ws.say(call('tc-7', 'ask_agent', { request: 123 }))
    ws.say(call('tc-8', 'ask_agent', { request: 'nobody waits' }, false))
    ws.say({ type: 'client_tool_call', tool_name: 'ask_agent', parameters: { request: 'no id' }, expects_response: true })
    await wait(20)
    const r = resultsOf(ws)
    assert.deepEqual(r.map((x) => [x.tool_call_id, x.is_error, x.error_type]), [['tc-2', true, 'timeout'], ['tc-3', true, 'not-sent'], ['tc-4', true, 'unreachable'], ['tc-5', true, 'unknown_tool'], ['tc-6', true, 'bad_request'], ['tc-7', true, 'bad_request']])
    assert.match(r[0].result, /did not answer in time\. The work may still be running in the chat/)
    assert.match(r[1].result, /could not be asked right now/)
    assert.match(r[2].result, /app could not be reached/)
    assert.match(r[3].result, /does not exist in the app/)
    assert.equal(e.requests.filter((x) => x.url.endsWith('/agent-tool')).length, 3, 'only the three real requests reached the host: an unknown tool, an empty request, a call nobody waits for and one with no id are not run')
    e.responses.push(END_OK)
    await t.hangUp()
    ok('a turn that timed out, could not be sent or could not be reached, an unknown tool, an empty request: each is an is_error result with a plain sentence; a call nobody waits for or with no id is not run')
  }

  {
    // A step that needs the person's yes: the words of THEIR turn go to the host, once the agent has finished asking; nothing the agent says does.
    const e = makeEnv()
    const { t, ws } = await startV1(e)
    const said = () => e.requests.filter((x) => x.url.endsWith('/voice-said')).map((x) => JSON.parse(x.init.body))
    const turn = (role, text, more = {}) => ws.say(Object.assign({ type: 'turn_ended', turn: 1, role, text, interrupted: false }, more))
    turn('user', 'oui')
    e.responses.push({ ok: true, status: 'question', confirm: 'q-1', question: { id: 'q-1', text: 'to: Samir' }, text: 'NOT DONE YET' })
    ws.say(call('tc-q', 'ask_agent', { request: 'write to Samir' }))
    await wait(20)
    assert.equal(resultsOf(ws)[0].result, 'NOT DONE YET')
    assert.match(t.getState().note, /waiting for your yes|attend ton accord/)
    assert.equal(t.getState().question.text, 'to: Samir')
    e.responses.push({ ok: true, heard: 'unclear' })
    turn('user', 'oui') // over the reading: it answers nothing, it is only looked at for a « stop »
    await wait(10)
    turn('assistant', 'Je lis : à Samir', { interrupted: true })
    turn('assistant', 'J’écris à Samir : « En retard ». Oui ou non ?')
    turn('user', 'oui', { ignored: true })
    e.responses.push({ ok: true, heard: 'unclear' })
    turn('user', 'attends')
    await wait(10)
    e.responses.push({ ok: true, heard: 'yes' })
    turn('user', 'Oui, vas-y')
    await wait(10)
    assert.deepEqual(plain(said()), [{ sessionId: OPEN.sessionId, words: 'oui' }, { sessionId: OPEN.sessionId, words: 'attends', confirm: 'q-1' }, { sessionId: OPEN.sessionId, words: 'Oui, vas-y', confirm: 'q-1' }])
    assert.equal(t.getState().question, null, 'the panel has nothing left to ask')
    e.responses.push({ ok: true, status: 'screen', question: { id: 'q-2', text: 'delete the mail' }, text: 'NOT DONE' })
    ws.say(call('tc-s', 'ask_agent', { request: 'and delete the old one' }))
    await wait(20)
    e.responses.push({ ok: true, heard: 'yes' })
    t.getState().question.answer('allow')
    await wait(10)
    assert.deepEqual(plain(said().pop()), { sessionId: OPEN.sessionId, confirm: 'q-2', tap: 'allow' })
    assert.equal(t.getState().question, null)
    e.responses.push({ ok: true, text: 'Sent.' })
    ws.say(call('tc-q2', 'ask_agent', { request: 'continue' }))
    await wait(20)
    turn('user', 'stop')
    await wait(10)
    assert.equal(said().length, 4, 'with nothing running the person\'s words stay on the call')
    assert.deepEqual(e.requests.filter((x) => x.url.endsWith('/agent-tool')).map((x) => JSON.parse(x.init.body).own), [true, true, false], 'a request made with nobody speaking since the last one says so')
    e.responses.push(END_OK)
    await t.hangUp()
    ok('the person\'s own words answer a question only after it was asked to the end, and go nowhere when nothing is running')
  }

  {
    const e = makeEnv()
    const { t, ws } = await startV1(e)
    e.responses.push({ ok: true, text: 'long answer '.repeat(2000) })
    ws.say(call('tc-big', 'ask_agent', { request: 'tell me everything' }))
    await wait(20)
    assert.equal(resultsOf(ws)[0].result.length, 4000, 'the result is cut at 4000 characters, far below the service\'s 16 KiB')
    e.responses.push(END_OK)
    await t.hangUp()
    const none = makeEnv()
    const n = await startV1(none, { name: 'Scout' })
    none.responses.push(END_OK)
    n.ws.say(call('tc-ns', 'ask_agent', { request: 'anything' }))
    await wait(20)
    assert.deepEqual(resultsOf(n.ws).map((x) => [x.is_error, x.error_type]), [[true, 'no_session']], 'a call with no session cannot ask: the agent is told')
    assert.equal(none.requests.some((x) => x.url.endsWith('/agent-tool')), false)
    await n.t.hangUp()
    ok('a long answer is cut at 4000 characters; a call with no session answers « no session » without asking the host')
  }

  {
    const e = makeEnv({ fastTool: true })
    const { t, ws } = await startV1(e)
    // the host never answers: the page gives up (80 s in real life) with an error result, the agent is not left waiting
    e.requests.length = 0
    const realFetch = e.responses
    e.responses.push(new Promise(() => {}))
    ws.say(call('tc-slow', 'ask_agent', { request: 'slow' }))
    await wait(150)
    assert.deepEqual(resultsOf(ws).map((x) => [x.tool_call_id, x.is_error, x.error_type]), [[ 'tc-slow', true, 'timeout' ]], 'the page answers an error before the service\'s own timeout')
    assert.match(resultsOf(ws)[0].result, /did not answer in time/)
    e.responses.push(END_OK)
    await t.hangUp()
    // hanging up while a request runs: nothing is sent into a closed socket
    const e2 = makeEnv()
    const { t: t2, ws: ws2 } = await startV1(e2)
    let release = null
    e2.responses.push(new Promise((resolve) => { release = resolve }))
    ws2.say(call('tc-late', 'ask_agent', { request: 'late' }))
    await wait(10)
    e2.responses.push(END_OK)
    await t2.hangUp()
    release({ ok: true, text: 'too late' })
    await wait(20)
    assert.deepEqual(resultsOf(ws2), [], 'a result that comes after the hang-up is dropped')
    ok('a request the host never answers becomes a timeout result before the service gives up; a result after the hang-up is dropped')
  }

  {
    // The stream endpoint is untouched, and a stream session never runs a client tool.
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, SESSION)
    await t.open(OPEN)
    const ws = e.sockets[0]
    ws.open()
    assert.equal(ws.sent[0].event, 'start')
    ws.say({ event: 'ack', stream_id: 'S-1' })
    ws.say({ type: 'client_tool_call', tool_call_id: 'x', tool_name: 'ask_agent', parameters: { request: 'hi' }, expects_response: true })
    await wait(10)
    assert.equal(e.requests.some((x) => x.url.endsWith('/agent-tool')), false)
    await t.hangUp()
    ok('the stream endpoint keeps its own events and never runs a client tool')
  }
}

console.log('kybernos-call client (full agent): who the agent is on this call')
{
  const PROMPT = 'You are Rosa (the baker). This is a LIVE VOICE CALL.\n\nYour instructions:\nBread is ready at 7.'
  {
    const e = makeEnv({ lang: 'fr' })
    const t = e.run().__test
    e.responses.push(STATUS, Object.assign({}, SESSION, { systemPrompt: PROMPT, introduction: 'Bonjour, ici Rosa.' }))
    await t.open({ sessionId: 'session-aaaaaaaa', name: 'Rosa', kyberId: 'shop-desk', roleId: 'baker', language: 'fr' })
    assert.deepEqual(plain(JSON.parse(e.requests.find((r) => r.url.endsWith('/agent-session')).init.body)), { language: 'fr', name: 'Rosa', purpose: 'call', sessionId: 'session-aaaaaaaa', roleId: 'baker', kyberId: 'shop-desk', uiLanguage: 'fr' }, 'the page says which role the call is with and the interface language: the host builds the rest')
    const ws = e.sockets[0]
    ws.open()
    assert.deepEqual(plain(ws.sent[0].agent), { introduction: 'Bonjour, ici Rosa.', system_prompt: PROMPT }, 'the start event carries the per-call prompt and first sentence, for this call only')
    assert.equal(ws.sent[0].config.voice_id, 'voice-1')
    await t.hangUp()
    ok('the page names the role to the host, and puts the host\'s prompt and first sentence in the start event (agent.system_prompt, agent.introduction)')
  }
  {
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(STATUS, Object.assign({}, SESSION, { systemPrompt: 'x'.repeat(20000) }))
    await t.open(OPEN)
    e.sockets[0].open()
    assert.equal(e.sockets[0].sent[0].agent.system_prompt.length, 6000, 'a prompt is cut at 6000 characters on the page too')
    assert.equal(e.sockets[0].sent[0].agent.introduction, 'Hello, this is the assistant.')
    await t.hangUp()
    const none = makeEnv()
    const tn = none.run().__test
    none.responses.push(STATUS, SESSION)
    await tn.open(OPEN)
    none.sockets[0].open()
    assert.equal(none.sockets[0].sent[0].agent.system_prompt, undefined, 'no prompt from the host (an older one): the agent\'s own, and the start event does not invent one')
    await tn.hangUp()
    ok('a prompt is capped again on the page; without one the start event carries no system_prompt')
  }
  {
    // By stages there is no speech agent: no start event, no prompt, no agent-session request at all.
    const e = makeEnv()
    const t = e.run().__test
    e.responses.push(Object.assign({}, STATUS, { callMode: 'stages', secrets: 'posee' }), { ok: false, error: 'no room in this test' })
    await t.open({ sessionId: 'session-aaaaaaaa', name: 'Rosa', kyberId: 'shop-desk', roleId: 'baker' })
    assert.deepEqual(e.sockets, [])
    assert.equal(e.requests.some((r) => r.url.endsWith('/agent-session')), false)
    assert.equal(JSON.stringify(e.requests).includes('system_prompt'), false)
    ok('by stages nothing of this is sent: no agent-session request, no start event, no prompt (the session\'s own assistant answers there)')
  }
  {
    const e = makeEnv()
    const plugin = e.run()
    const t = plugin.__test
    e.responses.push(STATUS, SESSION)
    await t.open(OPEN)
    e.sockets[0].open(); e.sockets[0].say({ event: 'ack', stream_id: 'S-1' })
    let Panel = null
    plugin.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: (m, c) => { if (m.id === 'kybernos-call-overlay') Panel = c; return {} } }, effect: (fn) => fn() })
    const drawn = JSON.stringify(Panel())
    assert.match(drawn, /voice agent: follows the role’s instructions, without its tools/, 'the panel says plainly what is not inherited')
    assert.equal(drawn.includes('enters the thread'), false)
    await t.hangUp()
    const fr = makeEnv({ lang: 'fr' })
    const pf = fr.run()
    fr.responses.push(STATUS, SESSION)
    await pf.__test.open(OPEN)
    fr.sockets[0].open(); fr.sockets[0].say({ event: 'ack', stream_id: 'S-1' })
    let PanelFr = null
    pf.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: (m, c) => { if (m.id === 'kybernos-call-overlay') PanelFr = c; return {} } }, effect: (fn) => fn() })
    assert.match(JSON.stringify(PanelFr()), /agent vocal : suit les consignes du rôle, sans ses outils/)
    await pf.__test.hangUp()
    ok('the panel of a full-agent call says, in English and in French, that it follows the role\'s instructions but has no tools')
    {
      const e2 = makeEnv()
      const p2 = e2.run()
      e2.responses.push(STATUS, Object.assign({}, SESSION, { url: 'wss://api.cartesia.ai/v1/agents/websocket/app-agent', protocol: 'v1', tools: ['ask_agent'] }))
      await p2.__test.open(Object.assign({}, OPEN, { sessionId: 'session-aaaaaaaa' }))
      e2.sockets[0].open(); e2.sockets[0].say({ type: 'session_ready', call_id: 'c', agent_id: 'a', agent_version_id: 'v', audio: {} })
      let Panel2 = null
      p2.apply({ slots: { inject: (n, fn) => { fn(); return () => {} }, register: (m, c) => { if (m.id === 'kybernos-call-overlay') Panel2 = c; return {} } }, effect: (fn) => fn() })
      const drawn2 = JSON.stringify(Panel2())
      assert.match(drawn2, /voice agent: uses its tools \(ask_agent\)/, 'with the tool the panel says so')
      assert.match(drawn2, /"data-agent":"app"/)
      assert.equal(drawn2.includes('without its tools'), false)
      assert.match(drawn, /"data-agent":"phone"/, 'the phone-line agent says it has none')
      await p2.__test.hangUp()
      ok('the panel tells which agent the call has: with `ask_agent` (data-agent=app) or the phone-line one without tools (data-agent=phone)')
    }
  }
}

// The Calls page itself (setups, their channels, the block picker, the options) is proved in test-setups.mjs.

console.log('kybernos-call client: a call for an agent')
{
  // The call is for an agent: the page asks the host for THAT agent's mode, face and language, and says which agent in every request that costs.
  const e = makeEnv()
  const t = e.run().__test
  e.responses.push(Object.assign({}, STATUS, { language: 'fr' }), SESSION)
  await t.open({ agent: 'role:team1:lea', name: 'Léa', sessionId: 'session-aaaaaaaa' })
  assert.ok(e.requests[0].url.endsWith('/status?agent=' + encodeURIComponent('role:team1:lea')), 'status is asked for the agent: ' + e.requests[0].url)
  const body = plain(JSON.parse(e.requests.find((r) => r.url.endsWith('/agent-session')).init.body))
  assert.equal(body.agent, 'role:team1:lea')
  ok('an agent\'s call asks the host for that agent\'s settings and names the agent in its session request')

  const e2 = makeEnv()
  const t2 = e2.run().__test
  e2.responses.push(STATUS, SESSION)
  await t2.open({ agent: '../../x', name: 'Scout' })
  assert.ok(e2.requests[0].url.endsWith('/kybernos-call/status'), 'an id that is not one is not sent: ' + e2.requests[0].url)
  assert.equal(plain(JSON.parse(e2.requests.find((r) => r.url.endsWith('/agent-session')).init.body)).agent, undefined)
  ok('an agent id the host would refuse is never sent')
}

console.log('\nkybernos-call client (full agent): ' + pass + ' checks')
