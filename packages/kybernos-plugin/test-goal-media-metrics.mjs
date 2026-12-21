// Exercise the real goal media metric source with synthetic buffers only: no capture, no DOM, no images, no files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const code = readFileSync(new URL('../../sources/kybernos-plugin-client/14e-goal-media-metrics.js', import.meta.url), 'utf8')
assert.equal(code.split('\n')[0], '    // ── Goal media metrics', 'first line must be the exact piece heading')
const { kbGoalVisualMetric, kbGoalAudioMetric } = runInNewContext(
  code + '\n;({ kbGoalVisualMetric, kbGoalAudioMetric })',
  {}
)

const PIXELS = 32 * 18
const gray = (v, a = 255) => {
  const out = new Uint8ClampedArray(PIXELS * 4)
  for (let i = 0; i < PIXELS; i++) { out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = a }
  return out
}
const frame = (fill) => {
  const out = new Uint8ClampedArray(PIXELS * 4)
  for (let i = 0; i < PIXELS; i++) { const [r, g, b, a = 255] = fill(i); out.set([r, g, b, a], i * 4) }
  return out
}

// Visual: first frame is the reference, value null, next is the ephemeral luminance state.
const first = gray(100)
const firstCopy = new Uint8ClampedArray(first)
const r0 = kbGoalVisualMetric(first)
assert.equal(r0.value, null)
assert.equal(Object.prototype.toString.call(r0.next), '[object Uint8Array]', 'state is a Uint8Array from the page realm')
assert.equal(r0.next.length, PIXELS)
assert.equal(r0.next[0], 100)
assert.deepEqual(first, firstCopy, 'input frame must not be mutated')
assert.notEqual(r0.next.buffer, first.buffer, 'state must not alias the input buffer')

// Repeated identical frame: 0% change, fresh state, previous state untouched.
const stateCopy = new Uint8Array(r0.next)
const r1 = kbGoalVisualMetric(gray(100), r0.next)
assert.equal(r1.value, 0)
assert.deepEqual(Array.from(r0.next), Array.from(stateCopy), 'previous state must not be mutated')
assert.notEqual(r1.next, r0.next, 'each call returns a fresh state')

// Alpha alone is ignored.
assert.equal(kbGoalVisualMetric(gray(100, 0), r1.next).value, 0)

// Luminance, not RGB: grey 100 and pure green 140 share the integer luma 100, so nothing changed.
const sameLuma = frame(() => [0, 140, 0])
const rSame = kbGoalVisualMetric(sameLuma, r1.next)
assert.equal(rSame.next[0], 100)
assert.equal(rSame.value, 0)

// Threshold boundary: 23 of 255 is ignored, exactly 24 counts on every pixel.
assert.equal(kbGoalVisualMetric(gray(123), rSame.next).value, 0)
const r24 = kbGoalVisualMetric(gray(124), rSame.next)
assert.equal(r24.value, 100)

// Changes: a single changed pixel out of 576 is 0.17%; a hundred is 17.36%.
const onePixel = gray(100)
onePixel.set([124, 124, 124, 255], 0)
assert.equal(kbGoalVisualMetric(onePixel, r0.next).value, 0.17)
const hundred = gray(100)
for (let i = 0; i < 100; i++) hundred.set([124, 124, 124, 255], i * 4)
assert.equal(kbGoalVisualMetric(hundred, r0.next).value, 17.36)
// Darkening is measured by absolute difference.
assert.equal(kbGoalVisualMetric(gray(76), r0.next).value, 100)
// A changed frame becomes the new reference for the next call.
const rAfter = kbGoalVisualMetric(gray(124), r24.next)
assert.equal(rAfter.value, 0)

// Visual invalid inputs throw.
assert.throws(() => kbGoalVisualMetric(new Uint8ClampedArray(PIXELS * 3)), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(new Uint8ClampedArray(0)), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(new Uint8Array(PIXELS * 4)), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(Array(PIXELS * 4).fill(0)), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(null), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(gray(0), new Uint8Array(PIXELS - 1)), { name: 'TypeError' })
assert.throws(() => kbGoalVisualMetric(gray(0), gray(0)), { name: 'TypeError' }) // RGBA is not a luminance state
assert.throws(() => kbGoalVisualMetric(gray(0), []), { name: 'TypeError' })

// Audio: silence reads -100; full-scale square waves read 0; RMS is root of the mean square.
assert.equal(kbGoalAudioMetric(new Float32Array(64)), -100)
assert.equal(kbGoalAudioMetric(new Float32Array([0, -0, 0, 0])), -100)
assert.equal(kbGoalAudioMetric(new Float32Array([1, -1, 1, -1])), 0)
assert.equal(kbGoalAudioMetric(new Float32Array([1])), 0)
assert.equal(kbGoalAudioMetric(new Float32Array([0.5, -0.5])), -6.02)
assert.equal(kbGoalAudioMetric(new Float32Array([0.25, 0.25])), -12.04)
assert.equal(kbGoalAudioMetric(new Float32Array([0.1, 0.1, 0.1])), -20)
assert.equal(kbGoalAudioMetric(new Float32Array([2, -2])), 0, 'over-full-scale clamps to 0 dBFS')
assert.equal(kbGoalAudioMetric(new Float32Array([1e-9, -1e-9])), -100, 'quiet floor clamps to -100')
// A full-scale sine of one cycle: RMS = 1/sqrt(2), about -3.01 dBFS.
const sine = new Float32Array(1000)
for (let i = 0; i < sine.length; i++) sine[i] = Math.sin(2 * Math.PI * i / sine.length)
assert.equal(kbGoalAudioMetric(sine), -3.01)

// Audio never mutates its input.
const samples = new Float32Array([0.3, -0.7, 0.9, 0])
const samplesCopy = new Float32Array(samples)
kbGoalAudioMetric(samples)
assert.deepEqual(samples, samplesCopy, 'samples must not be mutated')

// Audio invalid inputs throw.
assert.throws(() => kbGoalAudioMetric(new Float32Array(0)), { name: 'TypeError' })
assert.throws(() => kbGoalAudioMetric([]), { name: 'TypeError' })
assert.throws(() => kbGoalAudioMetric([0.5]), { name: 'TypeError' })
assert.throws(() => kbGoalAudioMetric(new Float64Array([0.5])), { name: 'TypeError' })
assert.throws(() => kbGoalAudioMetric(new Float32Array([NaN, 0])), { name: 'RangeError' })
assert.throws(() => kbGoalAudioMetric(new Float32Array([Infinity])), { name: 'RangeError' })
assert.throws(() => kbGoalAudioMetric(null), { name: 'TypeError' })
assert.throws(() => kbGoalAudioMetric(new Int16Array([100])), { name: 'TypeError' })

console.log('goal media metrics: ok')
