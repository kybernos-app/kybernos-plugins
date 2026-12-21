// Exercise the real local goal media reader with synthetic browser mocks only: no capture, no real files, no network.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const metricsCode = readFileSync(new URL('../../sources/kybernos-plugin-client/14e-goal-media-metrics.js', import.meta.url), 'utf8')
const readCode = readFileSync(new URL('../../sources/kybernos-plugin-client/14f-goal-media-read.js', import.meta.url), 'utf8')
assert.equal(readCode.split('\n')[0], '    // ── Local goal media reader', 'first line must be the exact piece heading')
for (const banned of ['fetch(', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'indexedDB', 'WebSocket', 'sendBeacon', 'eval(', 'http://', 'https://']) {
  assert.equal(readCode.includes(banned), false, `source must not contain ${banned}`)
}

const PIXELS = 32 * 18
const grayFrame = (value) => {
  const out = new Uint8ClampedArray(PIXELS * 4)
  for (let i = 0; i < PIXELS; i++) { out[i * 4] = value; out[i * 4 + 1] = value; out[i * 4 + 2] = value; out[i * 4 + 3] = 255 }
  return out
}
const splitFrame = (changed) => {
  const out = new Uint8ClampedArray(PIXELS * 4)
  for (let i = 0; i < PIXELS; i++) {
    const v = i < changed ? 150 : 100
    out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255
  }
  return out
}
const constantSamples = (count, amplitude) => {
  const out = new Float32Array(count)
  out.fill(amplitude)
  return out
}
const fakeFile = (name, type, size, extra = {}) => ({ name, type, size, slice() { return this }, [Symbol.toStringTag]: 'File', ...extra })

class Clock {
  constructor() { this.now = 0; this.seq = 0; this.timers = new Map() }
  setTimeout(fn, ms) {
    const id = ++this.seq
    this.timers.set(id, { id, fn, at: this.now + Math.max(0, Number(ms) || 0), every: 0 })
    return id
  }
  clearTimeout(id) { this.timers.delete(id) }
  setInterval(fn, ms) {
    const id = ++this.seq
    const every = Math.max(1, Number(ms) || 0)
    this.timers.set(id, { id, fn, at: this.now + every, every })
    return id
  }
  clearInterval(id) { this.timers.delete(id) }
  pending() { return this.timers.size }
  next() {
    let best = null
    for (const timer of this.timers.values()) {
      if (!best || timer.at < best.at || (timer.at === best.at && timer.id < best.id)) best = timer
    }
    return best
  }
  advance(ms) {
    const target = this.now + ms
    for (let guard = 0; guard < 100000; guard++) {
      const timer = this.next()
      if (!timer || timer.at > target) break
      this.now = timer.at
      if (timer.every) timer.at += timer.every
      else this.timers.delete(timer.id)
      timer.fn()
    }
    this.now = target
  }
}

const makeEnv = (config = {}) => {
  const clock = config.clock || new Clock()
  const env = {
    clock, config,
    canvases: [], encodes: [], pcmBuffers: [],
    created: [], body: [], procs: [], gains: [], sources: [], ctxs: [], bitmaps: [], streams: [],
    urls: new Map(), urlSeq: 0, revoked: [], userMediaCalls: [], displayMediaCalls: [],
  }
  const body = {
    appendChild(el) { if (env.body.indexOf(el) < 0) { env.body.push(el); el.parentNode = body } return el },
    removeChild(el) { const i = env.body.indexOf(el); if (i >= 0) env.body.splice(i, 1); el.parentNode = null; return el },
  }
  env.bodyObj = body
  const makeTrack = (kind) => {
    const map = new Map()
    return {
      kind, readyState: 'live', stopCount: 0, _listeners: map,
      addEventListener(type, fn) { const list = map.get(type) || []; list.push(fn); map.set(type, list) },
      removeEventListener(type, fn) { const list = map.get(type) || []; const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1) },
      dispatch(type, ev) { for (const fn of Array.from(map.get(type) || [])) fn(ev || {}) },
      stop() { if (this.readyState === 'live') { this.readyState = 'ended'; this.stopCount++ } },
    }
  }
  const makeStream = (tracks) => {
    const stream = {
      tracks: tracks.slice(),
      getTracks() { return this.tracks.slice() },
      getVideoTracks() { return this.tracks.filter((t) => t.kind === 'video') },
      getAudioTracks() { return this.tracks.filter((t) => t.kind === 'audio') },
    }
    env.streams.push(stream)
    return stream
  }
  env.makeTrack = makeTrack
  env.makeStream = makeStream
  env.makeBitmap = (frame) => {
    const bitmap = { width: 32, height: 18, _frame: frame, closed: 0, close() { this.closed++ }, _nextDraw() { return this._frame } }
    env.bitmaps.push(bitmap)
    return bitmap
  }
  const makeCanvas = () => {
    let drawn = null
    const ctx = {
      clearRect() { drawn = null },
      drawImage(source) {
        if (!source || typeof source._nextDraw !== 'function') throw new Error('drawImage expects a mock frame source')
        drawn = source._nextDraw()
      },
      getImageData(x, y, w, h) {
        if (!drawn) throw new Error('getImageData before drawImage')
        if (w !== 32 || h !== 18) throw new Error('unexpected frame size')
        return { data: new Uint8ClampedArray(drawn), width: w, height: h }
      },
    }
    const canvas = {
      tagName: 'CANVAS', width: 0, height: 0, getContext(type) { return type === '2d' ? ctx : null },
      toDataURL(type, quality) {
        env.encodes.push([type, this.width, this.height, quality])
        const payload = Buffer.from([255, 216, 255, drawn[0], 255, 217]).toString('base64')
        return `data:${type};base64,` + (config.oversize >= env.encodes.length ? payload.repeat(27501) : payload)
      },
    }
    env.canvases.push(canvas)
    return canvas
  }
  const makeMediaEl = (tag) => {
    const map = new Map()
    const el = {
      tagName: tag.toUpperCase(), muted: false, defaultMuted: false, playsInline: false, preload: '', style: { cssText: '' },
      parentNode: null, videoWidth: tag === 'video' ? 320 : 0, videoHeight: tag === 'video' ? 180 : 0,
      readyState: 4, paused: true, src: '', srcObject: null, volume: 1, currentTime: 0,
      duration: env.config.mediaDuration !== undefined ? env.config.mediaDuration : NaN,
      _listeners: map, _frame: grayFrame(100), _frameFn: null, _pauseCount: 0, _loadCount: 0,
      setAttribute() {},
      removeAttribute(name) { if (name === 'src') this.src = '' },
      addEventListener(type, fn) { const list = map.get(type) || []; list.push(fn); map.set(type, list) },
      removeEventListener(type, fn) { const list = map.get(type) || []; const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1) },
      dispatch(type, ev) { for (const fn of Array.from(map.get(type) || [])) fn(ev || {}) },
      canPlayType(type) {
        const ok = env.config.canPlayType ? env.config.canPlayType(type) : true
        return ok ? 'maybe' : ''
      },
      play() {
        const mode = env.config[tag + 'Play'] || 'resolve'
        if (mode === 'hang') return new Promise(() => {})
        if (mode === 'deferred') return new Promise((resolve) => { this._resolvePlay = resolve })
        if (mode === 'reject') {
          const err = new Error('play refused')
          err.name = env.config.playErrorName || 'NotAllowedError'
          return Promise.reject(err)
        }
        this.paused = false
        return Promise.resolve()
      },
      pause() { this.paused = true; this._pauseCount++ },
      load() { this._loadCount++ },
      _nextDraw() { return typeof this._frameFn === 'function' ? this._frameFn() : this._frame },
    }
    return el
  }
  const document = {
    body,
    createElement(tag) {
      const name = String(tag).toLowerCase()
      if (name === 'canvas') return makeCanvas()
      if (name === 'video' || name === 'audio') {
        const el = makeMediaEl(name)
        env.created.push(el)
        if (name === 'video') env.videoEl = el
        else env.audioEl = el
        return el
      }
      return null
    },
  }
  const defaultStream = (constraints) => {
    const tracks = []
    if (constraints && constraints.video) tracks.push(makeTrack('video'))
    if (constraints && constraints.audio) tracks.push(makeTrack('audio'))
    return makeStream(tracks)
  }
  const navigator = {
    mediaDevices: {
      getUserMedia(constraints) {
        env.userMediaCalls.push(constraints)
        if (env.config.getUserMedia) return env.config.getUserMedia(constraints)
        return Promise.resolve(defaultStream(constraints))
      },
      getDisplayMedia(constraints) {
        env.displayMediaCalls.push(constraints)
        if (env.config.getDisplayMedia) return env.config.getDisplayMedia(constraints)
        return Promise.resolve(defaultStream(constraints))
      },
    },
  }
  class FakeAudioContext {
    constructor() {
      this.state = 'suspended'
      this.sampleRate = env.config.sampleRate || 1000
      this.destination = { kind: 'destination' }
      this.closed = false
      this.resumeCalls = 0
      env.ctxs.push(this)
    }
    resume() {
      this.resumeCalls++
      if (env.config.resume === 'hang') return new Promise(() => {})
      if (env.config.resume === 'reject') {
        const err = new Error('resume refused')
        err.name = 'NotAllowedError'
        return Promise.reject(err)
      }
      this.state = 'running'
      return Promise.resolve()
    }
    createScriptProcessor(bufSize, inCh, outCh) {
      const proc = {
        kind: 'processor', bufSize, inCh, outCh, connectedTo: [], onaudioprocess: null,
        connect(target) { this.connectedTo.push(target); return target },
        disconnect() { this.disconnected = true },
      }
      env.procs.push(proc)
      env.proc = proc
      return proc
    }
    createGain() {
      const gain = {
        kind: 'gain', gain: { value: 1 }, connectedTo: [],
        connect(target) { this.connectedTo.push(target); return target },
        disconnect() { this.disconnected = true },
      }
      env.gains.push(gain)
      env.gain = gain
      return gain
    }
    createMediaStreamSource(stream) {
      const src = {
        kind: 'streamSource', stream, connectedTo: [],
        connect(target) { this.connectedTo.push(target); return target },
        disconnect() { this.disconnected = true },
      }
      env.sources.push(src)
      env.source = src
      return src
    }
    createMediaElementSource(el) {
      const src = {
        kind: 'elementSource', el, connectedTo: [],
        connect(target) { this.connectedTo.push(target); return target },
        disconnect() { this.disconnected = true },
      }
      env.sources.push(src)
      env.source = src
      return src
    }
    close() {
      if (this.closed) return Promise.resolve()
      this.closed = true
      this.state = 'closed'
      return Promise.resolve()
    }
  }
  const context = {
    btoa,
    DataView: class extends DataView {
      constructor(buffer) { super(buffer); env.pcmBuffers.push(new Uint8Array(buffer)) }
    },
    setTimeout: (fn, ms) => clock.setTimeout(fn, ms),
    clearTimeout: (id) => clock.clearTimeout(id),
    setInterval: (fn, ms) => clock.setInterval(fn, ms),
    clearInterval: (id) => clock.clearInterval(id),
    performance: { now: () => clock.now },
    document,
    navigator,
    URL: {
      createObjectURL(file) { const url = 'blob:local-' + (++env.urlSeq); env.urls.set(url, file); return url },
      revokeObjectURL(url) { env.revoked.push(url); env.urls.delete(url) },
    },
    createImageBitmap(file) {
      if (env.config.createImageBitmap) return env.config.createImageBitmap(file)
      return Promise.resolve(env.makeBitmap(file._frame || grayFrame(100)))
    },
    AudioContext: function AudioContext() { return new FakeAudioContext() },
  }
  env.context = context
  env.reader = runInNewContext(metricsCode + '\n' + readCode + '\n;({ kbGoalReadMedia })', context)
  env.load = (input, files, signal) => env.reader.kbGoalReadMedia({ input, files, signal })
  env.feed = (samples) => {
    if (!env.proc || typeof env.proc.onaudioprocess !== 'function') throw new Error('no audio processor')
    env.proc.onaudioprocess({ inputBuffer: { getChannelData: (channel) => channel === 0 ? samples : new Float32Array(0) } })
  }
  return env
}

const flush = () => new Promise((resolve) => setImmediate(resolve))
const expectCode = async (promise, code) => {
  let error = null
  try { await promise } catch (err) { error = err }
  assert.ok(error, `expected rejection with ${code}`)
  assert.equal(error.code, code)
  assert.equal(error.message, code)
  assert.equal(error.name, 'Error')
  return error
}
const assertResult = (result, value, count) => {
  assert.ok(result && typeof result === 'object')
  assert.deepEqual(Object.keys(result).sort(), ['count', 'value'])
  assert.equal(typeof result.value, 'number')
  assert.ok(Number.isFinite(result.value))
  assert.ok(Number.isInteger(result.count) && result.count >= 1 && result.count <= 500)
  if (value !== undefined) assert.equal(result.value, value)
  if (count !== undefined) assert.equal(result.count, count)
}
const assertConstraints = (constraints, video, audio) => {
  assert.equal(constraints.video, video)
  assert.equal(constraints.audio, audio)
  assert.deepEqual(Object.keys(constraints).sort(), ['audio', 'video'])
}
const assertClean = (env) => {
  for (const canvas of env.canvases.slice(1)) assert.deepEqual([canvas.width, canvas.height], [0, 0])
  for (const bytes of env.pcmBuffers) assert.ok(bytes.every((v) => v === 0), 'PCM cleared')
  assert.equal(env.body.length, 0, 'no DOM element left')
  assert.equal(env.clock.pending(), 0, 'no timer left')
  for (const bmp of env.bitmaps) assert.ok(bmp.closed >= 1, 'bitmap closed')
  for (const ctx of env.ctxs) assert.equal(ctx.closed, true, 'audio context closed')
  for (const stream of env.streams) {
    for (const track of stream.tracks) {
      assert.equal(track.readyState, 'ended', 'track stopped')
      assert.ok(track.stopCount >= 1, 'track.stop called')
      for (const fns of track._listeners.values()) assert.equal(fns.length, 0, 'track listener left')
    }
  }
  assert.equal(env.urls.size, 0, 'object URL revoked')
  for (const el of env.created) {
    assert.equal(el.parentNode, null, 'element removed')
    assert.equal(el.paused, true, 'element paused')
    assert.equal(el.srcObject, null, 'srcObject cleared')
    assert.equal(el.src, '', 'src attribute removed')
    for (const fns of el._listeners.values()) assert.equal(fns.length, 0, 'element listener left')
  }
}

// Pure input validation, fixed error codes, and no browser or network work for refused inputs.
{
  const env = makeEnv()
  const png = fakeFile('a.png', 'image/png', 10)
  const jpg = fakeFile('b.jpg', 'image/jpeg', 10)
  const wav = fakeFile('a.wav', 'audio/wav', 10)
  await expectCode(env.load('nope', []), 'invalid-input')
  await expectCode(env.load('images', {}), 'invalid-input')
  await expectCode(env.load('images', [png]), 'invalid-input')
  await expectCode(env.load('images', [png, jpg, jpg]), 'invalid-input')
  await expectCode(env.load('images', ['blob:remote', jpg]), 'invalid-input')
  await expectCode(env.load('images', [fakeFile('a.svg', 'image/svg+xml', 10), jpg]), 'invalid-input')
  await expectCode(env.load('images', [fakeFile('a.png', 'image/png', 0), jpg]), 'invalid-input')
  await expectCode(env.load('images', [fakeFile('a.png', 'image/png', 20 * 1024 * 1024 + 1), jpg]), 'invalid-input')
  await expectCode(env.load('audio', []), 'invalid-input')
  await expectCode(env.load('audio', [wav, wav]), 'invalid-input')
  await expectCode(env.load('audio', ['https://example.invalid/a.wav']), 'invalid-input')
  await expectCode(env.load('audio', [fakeFile('list.m3u8', 'audio/mpeg', 10)]), 'invalid-input')
  await expectCode(env.load('audio', [fakeFile('x.wav', 'audio/mpegurl', 10)]), 'invalid-input')
  await expectCode(env.load('audio', [fakeFile('v.mp4', 'video/mp4', 10)]), 'invalid-input')
  await expectCode(env.load('audio', [fakeFile('big.mp3', 'audio/mpeg', 64 * 1024 * 1024 + 1)]), 'invalid-input')
  await expectCode(env.load('video', [fakeFile('list.m3u', 'video/mp4', 10)]), 'invalid-input')
  await expectCode(env.load('video', [fakeFile('big.mp4', 'video/mp4', 256 * 1024 * 1024 + 1)]), 'invalid-input')
  await expectCode(env.load('video', [fakeFile('v.mp3', 'audio/mpeg', 10)]), 'invalid-input')
  const aborted = new AbortController()
  aborted.abort()
  await expectCode(env.load('images', [png, jpg], aborted.signal), 'aborted')
  await expectCode(env.load('images', [png, jpg], {}), 'invalid-input')
  assert.equal(env.userMediaCalls.length, 0)
  assert.equal(env.displayMediaCalls.length, 0)
  assert.equal(env.bitmaps.length, 0)
  assert.equal(env.body.length, 0)
  assert.equal(env.revoked.length, 0)
}

// Images: exactly two local files in order, first is the reference, value is the second's change, count is 1.
{
  const env = makeEnv()
  const first = fakeFile('one.png', 'image/png', 100, { _frame: grayFrame(100) })
  const second = fakeFile('two.webp', 'image/webp', 100, { _frame: splitFrame(288) })
  const res = await env.load('images', [first, second])
  assertResult(res, 50, 1)
  assert.equal(env.bitmaps.length, 2)
  assert.equal(env.bitmaps[0]._frame, first._frame)
  assert.equal(env.bitmaps[1]._frame, second._frame)
  assertClean(env)
}
// Empty MIME falls back to the extension, case-insensitively; extensionless supported MIME passes.
{
  const env = makeEnv()
  const res = await env.load('images', [fakeFile('A.PNG', '', 10, { _frame: grayFrame(10) }), fakeFile('B.JPEG', '', 10, { _frame: grayFrame(34) })])
  assertResult(res, 100, 1)
  assertClean(env)
}
// Image decode failure and a late bitmap after abort are both closed and reported.
{
  const env = makeEnv({ createImageBitmap: () => Promise.reject(new Error('bad image')) })
  await expectCode(env.load('images', [fakeFile('a.png', 'image/png', 10), fakeFile('b.png', 'image/png', 10)]), 'failed')
  assertClean(env)
}
{
  let resolveFirst = null
  const env = makeEnv({ createImageBitmap: () => new Promise((resolve) => { resolveFirst = resolve }) })
  const ctrl = new AbortController()
  const p = env.load('images', [fakeFile('a.png', 'image/png', 10), fakeFile('b.png', 'image/png', 10)], ctrl.signal)
  await flush()
  assert.ok(resolveFirst)
  ctrl.abort()
  await expectCode(p, 'aborted')
  const late = env.makeBitmap(grayFrame(10))
  resolveFirst(late)
  await flush()
  assert.equal(late.closed, 1)
  assertClean(env)
}
{
  const env = makeEnv()
  env.context.createImageBitmap = undefined
  await expectCode(env.load('images', [fakeFile('a.png', 'image/png', 10), fakeFile('b.png', 'image/png', 10)]), 'unsupported')
  assertClean(env)
}

// Camera: video-only getUserMedia, hidden muted video, 200 ms sampling over a hard 5 s, all tracks stopped.
{
  const env = makeEnv()
  const ctrl = new AbortController()
  const p = env.load('camera', [], ctrl.signal)
  await flush()
  assert.equal(env.userMediaCalls.length, 1)
  assertConstraints(env.userMediaCalls[0], true, false)
  assert.equal(env.videoEl.muted, true)
  assert.equal(env.videoEl.playsInline, true)
  assert.equal(env.videoEl.preload, 'auto')
  assert.equal(env.body.length, 1)
  env.videoEl._frame = grayFrame(124)
  env.clock.advance(5000)
  const res = await p
  assertResult(res, 100, 24)
  assert.equal(env.videoEl._pauseCount >= 1, true)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('screen')
  await flush()
  assert.equal(env.userMediaCalls.length, 0)
  assert.equal(env.displayMediaCalls.length, 1)
  assertConstraints(env.displayMediaCalls[0], true, false)
  env.videoEl._frame = splitFrame(144)
  env.clock.advance(5000)
  const res = await p
  assertResult(res, 25, 24)
  assertClean(env)
}
// A slow play() does not extend the 5 s window that started when the stream arrived.
{
  const env = makeEnv({ videoPlay: 'deferred' })
  const p = env.load('camera')
  await flush()
  env.clock.advance(1000)
  env.videoEl._resolvePlay()
  await flush()
  env.videoEl._frame = grayFrame(124)
  env.clock.advance(4000)
  const res = await p
  assertResult(res, 100, 19)
  assertClean(env)
}
// No play at all: timeout at 5 s from acquisition, not 10 s later.
{
  const env = makeEnv({ videoPlay: 'hang' })
  let settled = false
  const p = env.load('camera').then((r) => { settled = true; return r }, (e) => { settled = true; throw e })
  await flush()
  env.clock.advance(4999)
  await flush()
  assert.equal(settled, false)
  env.clock.advance(1)
  await expectCode(p, 'timeout')
  assert.equal(settled, true)
  assert.equal(env.clock.now, 5000)
  assertClean(env)
}
// Permission granted after an abort: the late stream is stopped at once and no element is made.
{
  let resolveGum = null
  const env = makeEnv({ getUserMedia: () => new Promise((resolve) => { resolveGum = resolve }) })
  const ctrl = new AbortController()
  const p = env.load('camera', [], ctrl.signal)
  await flush()
  ctrl.abort()
  await expectCode(p, 'aborted')
  const track = env.makeTrack('video')
  const stream = env.makeStream([track])
  resolveGum(stream)
  await flush()
  assert.equal(track.readyState, 'ended')
  assert.equal(track.stopCount, 1)
  assert.equal(env.videoEl, undefined)
  assertClean(env)
}
{
  let resolveDisplay = null
  const env = makeEnv({ getDisplayMedia: () => new Promise((resolve) => { resolveDisplay = resolve }) })
  const ctrl = new AbortController()
  const p = env.load('screen', [], ctrl.signal)
  await flush()
  ctrl.abort()
  await expectCode(p, 'aborted')
  const track = env.makeTrack('video')
  const stream = env.makeStream([track])
  resolveDisplay(stream)
  await flush()
  assert.equal(track.readyState, 'ended')
  assert.equal(track.stopCount, 1)
  assert.equal(env.videoEl, undefined)
  assertClean(env)
}
// Track ended during capture, AbortSignal during capture, and refused media permissions.
{
  const env = makeEnv()
  const p = env.load('camera')
  await flush()
  env.clock.advance(600)
  env.streams[0].tracks[0].dispatch('ended')
  await expectCode(p, 'ended')
  assertClean(env)
}
{
  const env = makeEnv()
  const ctrl = new AbortController()
  const p = env.load('camera', [], ctrl.signal)
  await flush()
  env.clock.advance(600)
  ctrl.abort()
  await expectCode(p, 'aborted')
  assertClean(env)
}
for (const [name, code] of [['NotAllowedError', 'denied'], ['PermissionDeniedError', 'denied'], ['NotFoundError', 'no-device'], ['DevicesNotFoundError', 'no-device'], ['NotReadableError', 'busy'], ['TrackStartError', 'busy'], ['SecurityError', 'insecure'], ['TypeError', 'failed']]) {
  const env = makeEnv({ getUserMedia: () => { const err = new Error('refused'); err.name = name; return Promise.reject(err) } })
  await expectCode(env.load('camera'), code)
  assertClean(env)
}
{
  const env = makeEnv()
  env.context.navigator.mediaDevices.getUserMedia = undefined
  await expectCode(env.load('camera'), 'unsupported')
  env.context.navigator.mediaDevices.getDisplayMedia = undefined
  await expectCode(env.load('screen'), 'unsupported')
  env.context.navigator.mediaDevices = null
  await expectCode(env.load('mic'), 'unsupported')
  assertClean(env)
}
// A camera stream without a video track is refused and its tracks are still stopped.
{
  const env = makeEnv()
  env.config.getUserMedia = () => Promise.resolve(env.makeStream([env.makeTrack('audio')]))
  await expectCode(env.load('camera'), 'no-data')
  assertClean(env)
}
{
  const env = makeEnv({ videoPlay: 'reject' })
  await expectCode(env.load('camera'), 'denied')
  assertClean(env)
}

// Microphone: AudioContext is created and resumed before awaiting the permission prompt; 100 ms RMS windows.
{
  const env = makeEnv({ sampleRate: 1000 })
  const ctrl = new AbortController()
  const audioTrack = env.makeTrack('audio')
  const extraTrack = env.makeTrack('video')
  let gestureChecked = false
  env.config.getUserMedia = (constraints) => {
    assertConstraints(constraints, false, true)
    assert.equal(env.ctxs.length, 1, 'AudioContext exists before the permission await yields')
    assert.ok(env.ctxs[0].resumeCalls >= 1, 'resume() was called in the click turn')
    gestureChecked = true
    return Promise.resolve(env.makeStream([audioTrack, extraTrack]))
  }
  const p = env.load('mic', [], ctrl.signal)
  await flush()
  assert.equal(gestureChecked, true)
  const ctx = env.ctxs[0]
  assert.equal(ctx.closed, false)
  assert.equal(env.proc.bufSize, 1024)
  assert.equal(env.gain.gain.value, 0)
  assert.equal(env.source.kind, 'streamSource')
  assert.equal(env.source.stream.tracks.length, 2)
  assert.ok(env.source.connectedTo.indexOf(env.proc) >= 0)
  assert.ok(env.proc.connectedTo.indexOf(env.gain) >= 0)
  assert.ok(env.gain.connectedTo.indexOf(ctx.destination) >= 0)
  env.feed(constantSamples(100, 0.5))
  env.feed(constantSamples(100, 0.1))
  env.feed(constantSamples(30, 0.25))
  env.clock.advance(5000)
  const res = await p
  assertResult(res, -6.02, 3)
  assert.equal(ctx.closed, true)
  assert.equal(env.proc.disconnected, true)
  assert.equal(env.source.disconnected, true)
  assert.equal(env.gain.disconnected, true)
  assert.equal(env.proc.onaudioprocess, null)
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('mic')
  await flush()
  env.feed(constantSamples(250, 0))
  env.clock.advance(5000)
  const res = await p
  assertResult(res, -100, 3)
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('mic')
  await flush()
  env.feed(constantSamples(100, 0.5))
  env.clock.advance(300)
  env.streams[0].tracks[0].dispatch('ended')
  await expectCode(p, 'ended')
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 1000 })
  const ctrl = new AbortController()
  const p = env.load('mic', [], ctrl.signal)
  await flush()
  env.feed(constantSamples(100, 0.5))
  ctrl.abort()
  await expectCode(p, 'aborted')
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('mic')
  await flush()
  env.clock.advance(5000)
  await expectCode(p, 'no-data')
  assertClean(env)
}
// A suspended context that never resumes must still end at the hard 5 s and close cleanly.
{
  const env = makeEnv({ sampleRate: 1000, resume: 'hang' })
  const p = env.load('mic')
  await flush()
  env.clock.advance(5000)
  await expectCode(p, 'no-data')
  assert.equal(env.clock.now, 5000)
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 1000, resume: 'reject' })
  await expectCode(env.load('mic'), 'denied')
  assertClean(env)
}

// Local audio file: streamed through MediaElementAudioSource (gain 0) with the first 5 s and no whole-file decode.
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('audio', [fakeFile('clip.wav', 'audio/wav', 1024)])
  await flush()
  assert.equal(env.audioEl.tagName, 'AUDIO')
  assert.equal(env.audioEl.src, 'blob:local-1')
  assert.equal(env.body.length, 1)
  assert.equal(env.ctxs.length, 1)
  assert.equal(env.source.kind, 'elementSource')
  assert.equal(env.source.el, env.audioEl)
  assert.equal(env.gain.gain.value, 0)
  env.feed(constantSamples(100, 0.5))
  env.feed(constantSamples(50, 0.25))
  env.audioEl.dispatch('ended')
  env.clock.advance(249)
  env.clock.advance(1)
  const res = await p
  assertResult(res, -6.02, 2)
  assert.equal(env.revoked.length, 1)
  assert.equal(env.revoked[0], 'blob:local-1')
  assertClean(env)
}
// Very short files: the partial window is flushed on end + drain, not lost.
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('audio', [fakeFile('tiny.ogg', 'audio/ogg', 10)])
  await flush()
  env.feed(constantSamples(30, 0.5))
  env.audioEl.dispatch('ended')
  env.clock.advance(250)
  const res = await p
  assertResult(res, -6.02, 1)
  assertClean(env)
}
// A file longer than 5 s is cut at 5 s, partial window included.
{
  const env = makeEnv({ sampleRate: 1000 })
  const p = env.load('audio', [fakeFile('long.mp3', '', 100)])
  await flush()
  assert.equal(env.audioEl.canPlayType('audio/mpeg'), 'maybe')
  env.feed(constantSamples(200, 0.1))
  env.feed(constantSamples(50, 0.25))
  env.clock.advance(5000)
  const res = await p
  assertResult(res, -12.04, 3)
  assertClean(env)
}
{
  const env = makeEnv({ audioPlay: 'reject' })
  await expectCode(env.load('audio', [fakeFile('a.wav', 'audio/wav', 10)]), 'denied')
  assertClean(env)
}
{
  const env = makeEnv({ resume: 'reject' })
  await expectCode(env.load('audio', [fakeFile('a.wav', 'audio/wav', 10)]), 'denied')
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
// A resume() that never settles cannot hang a local file either: the 5 s analysis bound still fires.
{
  const env = makeEnv({ sampleRate: 1000, resume: 'hang' })
  const p = env.load('audio', [fakeFile('suspended.wav', 'audio/wav', 10)])
  await flush()
  env.clock.advance(5000)
  await expectCode(p, 'no-data')
  assert.equal(env.clock.now, 5000)
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
// A file whose play() never starts is bounded too: 5 s, then timeout and full cleanup.
{
  const env = makeEnv({ audioPlay: 'hang' })
  let settled = false
  const p = env.load('audio', [fakeFile('hang.wav', 'audio/wav', 10)]).then((r) => { settled = true; return r }, (e) => { settled = true; throw e })
  await flush()
  env.clock.advance(4999)
  await flush()
  assert.equal(settled, false)
  env.clock.advance(1)
  await expectCode(p, 'timeout')
  assert.equal(env.clock.now, 5000)
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
// Known file duration caps the windows: 1.5 s is 15 windows, and late drained buffers add none.
{
  const env = makeEnv({ sampleRate: 1000, mediaDuration: 1.5 })
  const p = env.load('audio', [fakeFile('sine.wav', 'audio/wav', 1000)])
  await flush()
  const handler = env.proc.onaudioprocess
  for (let i = 0; i < 15; i++) env.feed(constantSamples(100, 0.5))
  const res = await p
  assertResult(res, -6.02, 15)
  assert.equal(env.proc.onaudioprocess, null)
  handler({ inputBuffer: { getChannelData: () => constantSamples(100, 0.5) } })
  env.audioEl.dispatch('ended')
  env.clock.advance(500)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('audio', [fakeFile('bad.wav', 'audio/wav', 10)])
  await flush()
  env.feed(constantSamples(100, 0.5))
  env.audioEl.dispatch('error')
  await expectCode(p, 'failed')
  assertClean(env)
}
{
  const env = makeEnv({ canPlayType: () => false })
  await expectCode(env.load('audio', [fakeFile('odd.wav', 'audio/wav', 10)]), 'invalid-input')
  assert.equal(env.ctxs.length, 0)
  assert.equal(env.revoked.length, 0)
  assertClean(env)
}
{
  const env = makeEnv()
  env.context.AudioContext = undefined
  await expectCode(env.load('audio', [fakeFile('clip.wav', 'audio/wav', 10)]), 'unsupported')
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}

// Local muted video: frames compressed to 32x18, clip ended resolves early, 5 s cap, object URL revoked.
{
  const env = makeEnv()
  const p = env.load('video', [fakeFile('clip.mp4', 'video/mp4', 100)])
  await flush()
  assert.equal(env.videoEl.muted, true)
  assert.equal(env.videoEl.playsInline, true)
  assert.equal(env.videoEl.preload, 'auto')
  assert.equal(env.videoEl.src, 'blob:local-1')
  assert.equal(env.body.length, 1)
  env.videoEl._frame = splitFrame(288)
  env.clock.advance(5000)
  const res = await p
  assertResult(res, 50, 24)
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('video', [fakeFile('short.mp4', 'video/mp4', 100)])
  await flush()
  env.videoEl._frame = grayFrame(124)
  env.clock.advance(400)
  env.videoEl.dispatch('ended')
  const res = await p
  assertResult(res, 100, 3)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('video', [fakeFile('tiny.mp4', 'video/mp4', 100)])
  await flush()
  env.videoEl._frame = grayFrame(124)
  env.videoEl.dispatch('ended')
  const res = await p
  assertResult(res, 100, 1)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('video', [fakeFile('bad.mp4', 'video/mp4', 100)])
  await flush()
  env.clock.advance(400)
  env.videoEl.dispatch('error')
  await expectCode(p, 'failed')
  assertClean(env)
}
{
  const env = makeEnv({ videoPlay: 'reject' })
  await expectCode(env.load('video', [fakeFile('a.mp4', 'video/mp4', 10)]), 'denied')
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
{
  const env = makeEnv({ canPlayType: () => false })
  await expectCode(env.load('video', [fakeFile('odd.mp4', 'video/mp4', 10)]), 'invalid-input')
  assert.equal(env.revoked.length, 0)
  assertClean(env)
}
{
  const env = makeEnv()
  const ctrl = new AbortController()
  const p = env.load('video', [fakeFile('clip.mp4', 'video/mp4', 10)], ctrl.signal)
  await flush()
  env.clock.advance(600)
  ctrl.abort()
  await expectCode(p, 'aborted')
  assert.equal(env.revoked.length, 1)
  assertClean(env)
}
{
  const env = makeEnv()
  const p = env.load('video', [fakeFile('clip.mp4', 'video/mp4', 10)])
  await flush()
  env.clock.advance(600)
  env.videoEl.dispatch('ended')
  const res = await p
  assertResult(res, 0, 4)
  assertClean(env)
}

// V5: only literal true enables extra capture buffers. No device, file or codec is used here.
const sampleOf = (result, key) => {
  assert.deepEqual(Object.keys(result).sort(), ['count', 'sample', 'value'])
  assert.deepEqual(Object.keys(result.sample), [key])
  return result.sample[key]
}
const checkFrames = (result, expected) => {
  const frames = sampleOf(result, 'frames')
  assert.equal(frames.length, 2)
  for (const [i, frame] of frames.entries()) {
    assert.ok(frame.length <= 220000)
    assert.equal(frame, Buffer.from([255, 216, 255, expected[i], 255, 217]).toString('base64'))
  }
}
const pictures = [18, 220].map((v) => fakeFile('x.jpg', 'image/jpeg', 100, { _frame: grayFrame(v) }))
for (const includeSample of [undefined, false, 1, 'true', {}]) {
  const env = makeEnv({ sampleRate: 16000 })
  assertResult(await env.reader.kbGoalReadMedia({ input: 'images', files: pictures, includeSample }), 100, 1)
  assert.equal(env.canvases.length, 1)
  assert.equal(env.encodes.length, 0)
  const p = env.reader.kbGoalReadMedia({ input: 'mic', includeSample })
  await flush()
  env.feed(constantSamples(1600, 0.5))
  env.clock.advance(5000)
  assertResult(await p, -6.02, 1)
  assert.equal(env.pcmBuffers.length, 0)
  assertClean(env)
}
{
  const env = makeEnv({ oversize: 1 })
  env.config.createImageBitmap = (file) => Object.assign(env.makeBitmap(file._frame), { width: 720, height: 1440 })
  const result = await env.reader.kbGoalReadMedia({ input: 'images', files: pictures, includeSample: true })
  checkFrames(result, [18, 220])
  assert.deepEqual([result.value, result.count], [100, 1])
  assert.equal(env.encodes.length, 3)
  for (const call of env.encodes) assert.deepEqual(call.slice(0, 3), ['image/jpeg', 256, 512])
  assertClean(env)
}
{
  const env = makeEnv({ oversize: Infinity })
  await expectCode(env.reader.kbGoalReadMedia({ input: 'images', files: pictures, includeSample: true }), 'failed')
  assertClean(env)
}
for (const input of ['camera', 'screen', 'video']) {
  const env = makeEnv()
  const files = input === 'video' ? [fakeFile('v.mp4', 'video/mp4', 100)] : []
  const p = env.reader.kbGoalReadMedia({ input, files, includeSample: true })
  await flush()
  env.videoEl._frame = grayFrame(40)
  env.clock.advance(400)
  env.videoEl._frame = grayFrame(200)
  if (input === 'video') env.videoEl.dispatch('ended')
  else env.clock.advance(4600)
  checkFrames(await p, [100, 200])
  assert.equal(env.encodes.length, 2)
  assertClean(env)
}
{
  const env = makeEnv({ sampleRate: 48000, mediaDuration: 0.115 })
  const p = env.reader.kbGoalReadMedia({ input: 'audio', files: [fakeFile('a.wav', 'audio/wav', 100)], includeSample: true })
  await flush()
  assert.equal(env.proc.inCh, 1)
  env.feed(Float32Array.of(-1, -1))
  env.feed(Float32Array.of(-1, 1, 1, 1, 0, 0, 0))
  env.feed(constantSamples(9600, 0.5))
  const bytes = Buffer.from(sampleOf(await p, 'pcm'), 'base64')
  assert.equal(bytes.length, 3680)
  assert.deepEqual([...bytes.subarray(0, 8)], [0, 128, 255, 127, 0, 0, 0, 64])
  assertClean(env)
}
for (const [sampleRate, length, expected] of [[44100, 264600, 160000], [8000, 81, 324], [44100, 441, 320]]) {
  const env = makeEnv({ sampleRate })
  const p = env.reader.kbGoalReadMedia({ input: 'mic', includeSample: true })
  await flush()
  env.feed(constantSamples(length, -0.5))
  env.clock.advance(5000)
  const bytes = Buffer.from(sampleOf(await p, 'pcm'), 'base64')
  assert.equal(bytes.length, expected)
  assert.equal(bytes.readInt16LE(expected - 2), -16384)
  assertClean(env)
}
for (const input of ['mic', 'screen']) {
  const env = makeEnv({ sampleRate: 16000 })
  const ctrl = new AbortController()
  const p = env.reader.kbGoalReadMedia({ input, signal: ctrl.signal, includeSample: true })
  await flush()
  if (input === 'mic') env.feed(constantSamples(1600, 1))
  ctrl.abort()
  await expectCode(p, 'aborted')
  assertClean(env)
}

console.log('goal media read: ok')
