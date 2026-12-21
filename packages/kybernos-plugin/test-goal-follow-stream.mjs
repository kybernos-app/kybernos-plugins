// Synthetic frames, mono samples, clock and grants. No browser or device access.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { getEventListeners } from 'node:events'

const piece = name => readFileSync(new URL(`../../sources/kybernos-plugin-client/${name}.js`, import.meta.url), 'utf8')
const follow = piece('14h-goal-follow-stream')
assert.equal(follow.split('\n')[0], '    // ── Goal follow stream')
assert.doesNotMatch(follow, /MediaRecorder|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|toDataURL|toBlob|createObjectURL/)
const script = new vm.Script([piece('14e-goal-media-metrics'), piece('14f-goal-media-read'), follow, 'kbGoalFollowStream'].join('\n'))
const settle = () => new Promise(resolve => setImmediate(resolve))
const rejected = (promise, code) => assert.rejects(promise, { code, message: code })
const event = (target, type) => target.dispatchEvent(new Event(type))
const target = props => Object.assign(new EventTarget(), props)
const pending = () => new Promise(() => {})
function fixture(input = 'camera', seconds = 15) {
  let now = 0, id = 0
  const tasks = new Map()
  const schedule = repeat => (fn, delay) => {
    tasks.set(++id, { fn, at: now + delay, repeat: repeat ? delay : 0 })
    return id
  }
  const advance = ms => {
    const end = now + ms
    while (tasks.size) {
      const [key, task] = [...tasks].sort((a, b) => a[1].at - b[1].at)[0]
      if (task.at > end) break
      now = task.at
      if (task.repeat) task.at += task.repeat
      else tasks.delete(key)
      task.fn()
    }
    now = end
  }
  const calls = [], readings = [], stops = []
  const controller = new AbortController()
  const track = target({ kind: input === 'mic' ? 'audio' : 'video', stop: () => stops.push(now) })
  const stream = target({ getTracks: () => [track] })
  const mediaDevices = { grant: () => Promise.resolve(stream) }
  for (const method of ['getUserMedia', 'getDisplayMedia']) {
    mediaDevices[method] = constraints => {
      calls.push([method, { ...constraints }])
      return mediaDevices.grant()
    }
  }
  const video = target({ videoWidth: 640, videoHeight: 480, readyState: 4, play() {}, pause() {} })
  const canvases = [], encoded = []
  const scene = { value: () => now >= 5000 ? 255 : 0 }
  const createCanvas = () => {
    let pixel
    const canvas = { getContext: () => ({
      drawImage() { pixel = scene.value(now) },
      getImageData: () => ({ data: new Uint8ClampedArray(32 * 18 * 4).fill(pixel) }),
    }), toDataURL() {
      encoded.push(pixel)
      if (scene.fail) throw new Error('encoder unavailable')
      return 'data:image/jpeg;base64,/9j/' + (pixel ? 'AAAA' : 'BBBB')
    } }
    canvases.push(canvas)
    return canvas
  }
  const document = target({ visibilityState: 'visible', createElement: name => name === 'canvas' ? createCanvas() : video })
  const node = () => ({ connect() {}, disconnect() { this.disconnected = true } })
  const processor = node(), source = node()
  const audio = {
    state: 'suspended', sampleRate: 48000,
    resume() { this.resumed = true }, close() { this.closed = true },
    createScriptProcessor: () => processor, createMediaStreamSource: () => source,
  }
  const window = target({ AudioContext: class { constructor() { return audio } } })
  const start = script.runInNewContext({ window, document, btoa, navigator: { mediaDevices }, performance: { now: () => now },
    setTimeout: schedule(false), setInterval: schedule(true), clearInterval: key => tasks.delete(key), clearTimeout: key => tasks.delete(key) })
  const run = overrides => start({ input, seconds, signal: controller.signal, confirmed: true,
    onReading: reading => readings.push([now, { ...reading }]), ...overrides })
  const check = () => {
    assert.equal(tasks.size, 0)
    for (const obj of [controller.signal, window, document, stream, track, video]) {
      for (const name of ['abort', 'pagehide', 'visibilitychange', 'inactive', 'ended', 'error']) {
        assert.equal(getEventListeners(obj, name).length, 0, name)
      }
    }
    assert.ok(video.srcObject == null)
    for (const canvas of canvases) assert.equal(canvas.width, 0)
    if (audio.resumed) assert.equal(audio.closed, true)
    if (processor.onaudioprocess !== undefined) {
      assert.equal(processor.onaudioprocess, null)
      assert.ok(source.disconnected && processor.disconnected)
    }
  }
  return { run, calls, readings, stops, controller, track, stream, audio, processor, video, document, window, advance, check, mediaDevices, scene, encoded }
}

{
  const f = fixture()
  for (const confirmed of [false, undefined, 'true', 1]) await rejected(f.run({ confirmed }), 'denied')
  for (const seconds of [0, -1, 5, '15', 61, 15.1, NaN]) await rejected(f.run({ seconds }), 'unsupported')
  for (const opts of [{ input: 'video' }, { signal: null }, { onReading: null }]) await rejected(f.run(opts), 'unsupported')
  f.document.visibilityState = 'hidden'
  await rejected(f.run(), 'aborted')
  f.document.visibilityState = 'visible'
  f.controller.abort()
  await rejected(f.run(), 'aborted')
  assert.equal(f.calls.length, 0)
  f.check()
}
for (const [input, seconds] of [['camera', 15], ['screen', 30], ['camera', 60]]) {
  const f = fixture(input, seconds)
  const p = f.run()
  assert.deepEqual(f.calls, [[input === 'screen' ? 'getDisplayMedia' : 'getUserMedia', { audio: false, video: true }]])
  await settle()
  f.advance(seconds * 1000 - 1)
  assert.equal(f.stops.length, 0)
  f.advance(1)
  assert.equal(await p, undefined)
  assert.deepEqual(f.stops, [seconds * 1000])
  assert.equal(f.calls.length, 1)
  assert.deepEqual(f.readings, Array.from({ length: seconds / 5 }, (_, i) =>
    [(i + 1) * 5000, { count: i ? 25 : 24, value: i === 1 ? 100 : 0 }]))
  f.check()
}
{
  const f = fixture('mic')
  const p = f.run()
  assert.equal(f.audio.resumed, true)
  assert.deepEqual(f.calls, [['getUserMedia', { audio: true, video: false }]])
  await settle()
  const feed = (length, value) => f.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(length).fill(value) } })
  feed(2400, 0.5); feed(2400, 0.5); feed(4800, 0)
  f.advance(10000) // No fabricated reading for the empty second window.
  feed(4800, 0)
  f.advance(5000)
  assert.equal(await p, undefined)
  assert.deepEqual(f.readings, [[5000, { value: -6.02, count: 2 }], [15000, { value: -100, count: 1 }]])
  assert.deepEqual(f.stops, [15000])
  f.check()
}
for (const cause of ['timeout', 'abort', 'pagehide', 'hidden']) {
  const f = fixture('mic')
  let grant
  f.mediaDevices.grant = () => new Promise(resolve => { grant = resolve })
  const p = f.run()
  if (cause === 'timeout') f.advance(30000)
  if (cause === 'abort') f.controller.abort()
  if (cause === 'pagehide') event(f.window, 'pagehide')
  if (cause === 'hidden') { f.document.hidden = true; event(f.document, 'visibilitychange') }
  await rejected(p, cause === 'timeout' ? 'timeout' : 'aborted')
  f.check()
  grant(f.stream)
  await settle()
  assert.equal(f.stops.length, 1)
  f.check()
}
for (const cause of ['ended', 'inactive', 'abort', 'pagehide', 'hidden', 'callback']) {
  const f = fixture('screen')
  const p = f.run(cause === 'callback' ? { onReading() { throw Error('private') } } : {})
  await settle()
  f.advance(5000)
  if (cause === 'ended') event(f.track, 'ended')
  if (cause === 'inactive') event(f.stream, 'inactive')
  if (cause === 'abort') f.controller.abort()
  if (cause === 'pagehide') event(f.window, 'pagehide')
  if (cause === 'hidden') { f.document.visibilityState = 'hidden'; event(f.document, 'visibilitychange') }
  await rejected(p, cause === 'callback' ? 'failed' : ['ended', 'inactive'].includes(cause) ? 'ended' : 'aborted')
  f.advance(60000)
  assert.deepEqual(f.stops, [5000])
  assert.equal(f.readings.length, cause === 'callback' ? 0 : 1)
  f.check()
}
for (const input of ['camera', 'mic']) {
  const f = fixture(input)
  if (input === 'mic') f.audio.resume = pending
  else f.video.play = pending
  const p = f.run()
  await settle()
  f.advance(5000)
  await rejected(p, 'timeout')
  assert.deepEqual(f.stops, [5000])
  f.check()
}
{
  const f = fixture('screen')
  let grant, play
  f.mediaDevices.grant = () => new Promise(resolve => { grant = resolve })
  f.video.play = () => new Promise(resolve => { play = resolve })
  const p = f.run()
  f.advance(7000); grant(f.stream); await settle()
  f.advance(4000); play(); await settle()
  f.advance(11000)
  await p
  assert.deepEqual(f.stops, [22000])
  f.check()
}
{
  const f = fixture('mic')
  const p = f.run()
  await settle()
  f.advance(15000)
  await rejected(p, 'no-data')
  f.check()
}
{
  const f = fixture()
  f.mediaDevices.grant = () => Promise.reject({ name: 'NotAllowedError', message: 'private' })
  await rejected(f.run(), 'denied')
  f.check()
  f.mediaDevices.grant = () => f.stream
  f.video.play = () => Promise.reject(Error('private'))
  await rejected(f.run(), 'failed')
  assert.equal(f.stops.length, 1)
  f.check()
}
for (const [policy, includeSample, fail, expected] of [
  ['any', false, false, 0], ['any', true, true, 0], ['any', true, false, 2],
  ['recovery', true, false, 2], ['sustained', true, false, 0],
]) {
  const f = fixture(), clips = []
  f.scene.fail = fail
  const p = f.run({ policy, includeSample, threshold: 10, onSample: ({ frames }, index) => clips.push([index, ...frames]) })
  await settle(); f.advance(15000); await p
  assert.deepEqual(f.readings.map(([, r]) => r.value), [0, 100, 0])
  assert.deepEqual(clips, expected ? [[expected, '/9j/BBBB', '/9j/AAAA']] : [])
  if (!includeSample || policy === 'sustained') assert.deepEqual(f.encoded, [])
  f.check()
}
{
  const f = fixture('screen'), clips = []
  f.scene.value = now => Math.floor(now / 400) % 2 * 255
  const p = f.run({ policy: 'sustained', includeSample: true, threshold: 10, onSample: (_, index) => clips.push(index) })
  await settle(); f.advance(15000); await p
  assert.deepEqual(clips, [2]); assert.equal(f.encoded.length, 2)
  f.check()
}
{
  const f = fixture('mic'), clips = []
  const p = f.run({ policy: 'any', includeSample: true, threshold: -30,
    onSample: ({ pcm }, index) => clips.push([index, Buffer.from(pcm, 'base64')]) })
  await settle()
  for (const value of [0, 0.5, 1]) {
    f.processor.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(240001).fill(value) } })
    f.advance(5000)
  }
  await p
  assert.equal(clips.length, 1); assert.equal(clips[0][0], 2)
  assert.equal(clips[0][1].length, 160000); assert.equal(clips[0][1].readInt16LE(0), 16384)
  f.check()
}
console.log('Goal follow stream: synthetic grants, metrics, optional samples, timing, cancellation and cleanup passed')
