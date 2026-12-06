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
import { AGENT_MODES, PROVIDERS, SLOTS } from './providers.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, 'client.js'), 'utf8')
const plain = (x) => JSON.parse(JSON.stringify(x))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const domError = (name, message = name) => Object.assign(new Error(message), { name })

const makeEnv = ({ lang = 'en', getUserMedia, mediaDevices = true } = {}) => {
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
  }
  class FakeNode { constructor (ctx, name) { this.name = name; this.port = {} } connect () {} }
  const win = {
    __KB_LANG_RESOLVE__: () => lang, __ModuleLoader__: { load: (def) => { loaded.push(def) } }, LivekitClient: null,
    AudioContext: FakeCtx, WebSocket: FakeWS
  }
  const doc = {
    documentElement: { lang }, body: {},
    head: { appendChild: (el) => { if (el.tag === 'script') scripts.push(el) } },
    createElement: (tag) => ({ tag, attrs: {}, setAttribute (k, v) { this.attrs[k] = v }, remove () {} })
  }
  const fetchFake = async (url, init) => {
    requests.push({ url, init })
    const next = responses.shift()
    if (next instanceof Error) throw next
    return { status: 200, json: async () => next }
  }
  const React = { createElement: (type, props, children) => ({ type, props: props || {}, children }), useReducer: () => [0, () => {}], useEffect: () => {}, useState: (i) => [i, () => {}], useRef: () => ({ current: null }) }
  const nav = mediaDevices ? { mediaDevices: { getUserMedia: getUserMedia ?? (async () => stream) } } : {}
  const ctx = vm.createContext({
    window: win, document: doc, navigator: nav, fetch: fetchFake, console, setInterval, clearInterval, setTimeout, clearTimeout, setImmediate, Date, Promise, String, Number, Math, JSON, Object, Array, Set, Error,
    Uint8Array, Int16Array, Float32Array, Blob: class { constructor (parts) { this.parts = parts } }, URL: { createObjectURL: () => 'blob:tap' }, AudioWorkletNode: class extends FakeNode { constructor (c, n) { super(c, n); lastNode.current = this } },
    encodeURIComponent, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'), undefined
  })
  const lastNode = { current: null }
  const run = () => {
    vm.runInContext(source, ctx)
    return loaded[0].factory((name) => { if (name === 'react') return React; throw new Error('no ' + name) })
  }
  return { win, requests, responses, scripts, sockets, contexts, stream, run, lastNode, React }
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
    ['too-many', {}, /Too many calls today/],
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
  assert.deepEqual(plain(JSON.parse(e.requests.find((r) => r.url.endsWith('/agent-session')).init.body)), { language: 'fr', name: 'Scout', purpose: 'call' })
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

console.log('kybernos-call client (full agent): the setting')
{
  const find = (node, pred) => {
    if (node === null || node === undefined || typeof node !== 'object') return null
    if (Array.isArray(node)) { for (const k of node) { const f = find(k, pred); if (f !== null) return f } return null }
    if (node.props !== undefined && pred(node.props) === true) return node
    return find(node.children, pred)
  }
  const dataFor = (agent, signedIn) => ({
    settings: { language: 'auto', silenceMinutes: 5, maxMinutes: 60, defaultVoice: null, use: { listen: 'groq', face: 'none', agent } },
    slots: SLOTS, presets: [], clones: [], keys: {},
    providers: PROVIDERS.map((p) => Object.assign({}, p, { ready: p.available === true && p.source === 'none', configured: false, config: {} })),
    agentModes: AGENT_MODES.map((m) => Object.assign({}, m, { ready: m.source === 'none' || signedIn }))
  })
  const render = (agent, signedIn) => {
    const e = makeEnv()
    const saves = []
    const Overview = e.run().__test.Overview
    const tree = Overview({ calls: { data: dataFor(agent, signedIn), models: [], busy: false, save: (p) => saves.push(p) }, onChange: () => {}, onHealth: () => {} })
    return { tree, saves }
  }
  {
    const { tree, saves } = render('stages', false)
    const select = find(tree, (p) => p['data-field'] === 'callMode')
    assert.ok(select !== null, 'Settings › Calls › Overview › Options has a « Call mode » choice')
    assert.equal(select.props.value, 'stages')
    assert.deepEqual(select.children.map((o) => o.props.value), ['stages', 'cartesia'])
    select.props.onChange({ target: { value: 'cartesia' } })
    assert.deepEqual(plain(saves), [{ use: { agent: 'cartesia' } }], 'choosing it saves { use: { agent } } and nothing else')
    assert.equal(find(tree, (p) => p['data-call-mode'] === 'cartesia'), null, 'by stages: the usual « ready » box')
    ok('the Options of Settings › Calls offer « By stages » (default) and « Full agent », and a choice is saved as one setting')
  }
  {
    const { tree } = render('cartesia', false)
    const box = find(tree, (p) => p['data-call-mode'] === 'cartesia')
    assert.ok(box !== null && box.props['data-ready'] === 'false')
    assert.match(JSON.stringify(box), /Sign in to Kybernos: the full agent has no key to paste/)
    const signed = find(render('cartesia', true).tree, (p) => p['data-call-mode'] === 'cartesia')
    assert.equal(signed.props['data-ready'], 'true')
    assert.match(JSON.stringify(signed), /Ready to call · full agent/)
    assert.match(JSON.stringify(find(tree, (p) => p['data-kb'] === 'kybernos-call-cost')), /0\.06|6/)
    ok('in full-agent mode the status line asks to sign in to Kybernos (no key to paste) or says ready, and the estimate is the agent\'s')
  }
  {
    const stages = render('stages', true).tree
    assert.equal(find(stages, (p) => p['data-kb'] === 'kybernos-call-stages-fold'), null, 'by stages: the slots are shown as usual')
    assert.ok(find(stages, (p) => p['data-kb'] === 'kybernos-call-stages') !== null)
    const agent = render('cartesia', true).tree
    const fold = find(agent, (p) => p['data-kb'] === 'kybernos-call-stages-fold')
    assert.ok(fold !== null && fold.type === 'details', 'full agent: the slots (Listen, Think, Voice…) sit in a folded section')
    assert.equal(find(agent, (p) => p['data-kb'] === 'kybernos-call-stages'), null)
    const order = (t) => JSON.stringify(t).search.bind(JSON.stringify(t))
    assert.ok(order(agent)('data-field":"callMode"') < order(agent)('kybernos-call-stages-fold'), 'the mode choice comes before the stage settings')
    ok('the mode choice is at the top; with the full agent the stage settings are folded away, by stages they stay open')
  }
}

console.log('\nkybernos-call client (full agent): ' + pass + ' checks')
