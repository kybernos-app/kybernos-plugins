// In-memory checks for director/score.mjs: WAV contract, signal quality, cut nuances,
// mood character, input validation and safety. No files are written.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { score } from './director/score.mjs'

const SAMPLE_RATE = 24000
let passed = 0

async function test (name, fn) {
  try {
    await fn()
    passed++
    console.log(`ok ${passed} - ${name}`)
  } catch (error) {
    console.error(`not ok ${passed + 1} - ${name}`)
    throw error
  }
}

function parseWav (buffer) {
  assert.ok(Buffer.isBuffer(buffer), 'score must return a Buffer')
  assert.ok(buffer.length >= 44, 'WAV must hold a complete 44-byte header')
  assert.equal(buffer.toString('ascii', 0, 4), 'RIFF')
  const riffSize = buffer.readUInt32LE(4)
  assert.equal(buffer.toString('ascii', 8, 12), 'WAVE')
  assert.equal(buffer.toString('ascii', 12, 16), 'fmt ')
  assert.equal(buffer.readUInt32LE(16), 16, 'PCM fmt chunk must be 16 bytes')
  assert.equal(buffer.readUInt16LE(20), 1, 'format must be PCM')
  assert.equal(buffer.readUInt16LE(22), 1, 'sound must be mono')
  const sampleRate = buffer.readUInt32LE(24)
  assert.equal(sampleRate, SAMPLE_RATE, 'sample rate must be 24 kHz')
  assert.equal(buffer.readUInt32LE(28), SAMPLE_RATE * 2, 'byte rate must match PCM mono 16-bit')
  assert.equal(buffer.readUInt16LE(32), 2, 'block alignment must be 2 bytes')
  assert.equal(buffer.readUInt16LE(34), 16, 'bit depth must be 16')
  assert.equal(buffer.toString('ascii', 36, 40), 'data')
  const dataBytes = buffer.readUInt32LE(40)
  assert.equal(dataBytes % 2, 0, 'data chunk must contain complete 16-bit samples')
  assert.equal(buffer.length, 44 + dataBytes, 'no trailing bytes or second chunk')
  assert.equal(riffSize, 36 + dataBytes, 'RIFF size must cover WAVE + data')
  const samples = new Int16Array(dataBytes / 2)
  for (let i = 0; i < samples.length; i++) samples[i] = buffer.readInt16LE(44 + i * 2)
  return { samples, sampleRate }
}

function stats (samples) {
  let sum = 0
  let peakInt = 0
  let maxAbsInt = 0
  let clipped = 0
  let maxStep = 0
  let previous = 0
  for (let i = 0; i < samples.length; i++) {
    const raw = samples[i]
    const value = raw / 32768
    sum += value
    const absInt = Math.abs(raw)
    if (absInt > peakInt) peakInt = absInt
    if (absInt > maxAbsInt) maxAbsInt = absInt
    if (raw === 32767 || raw === -32768) clipped++
    if (i > 0) {
      const step = Math.abs(value - previous)
      if (step > maxStep) maxStep = step
    }
    previous = value
  }
  const count = samples.length
  const dc = sum / count
  let variance = 0
  for (let i = 0; i < count; i++) {
    const delta = samples[i] / 32768 - dc
    variance += delta * delta
  }
  return {
    count,
    peak: peakInt / 32768,
    peakInt,
    maxAbsInt,
    clipped,
    rms: Math.sqrt(variance / count),
    dc,
    maxStep,
    first: samples[0],
    last: samples[count - 1]
  }
}

function rmsWindow (samples, fromSec, toSec) {
  const from = Math.max(0, Math.floor(fromSec * SAMPLE_RATE))
  const to = Math.min(samples.length, Math.floor(toSec * SAMPLE_RATE))
  assert.ok(to > from, 'window must contain samples')
  let sum = 0
  for (let i = from; i < to; i++) {
    const value = samples[i] / 32768
    sum += value * value
  }
  return Math.sqrt(sum / (to - from))
}

function differenceRms (left, right, fromSec, toSec) {
  const from = Math.max(0, Math.floor(fromSec * SAMPLE_RATE))
  const to = Math.min(left.length, right.length, Math.floor(toSec * SAMPLE_RATE))
  assert.ok(to > from, 'difference window must contain samples')
  let sum = 0
  for (let i = from; i < to; i++) {
    const delta = (left[i] - right[i]) / 32768
    sum += delta * delta
  }
  return Math.sqrt(sum / (to - from))
}

function fft (re, im) {
  const size = re.length
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr
      const ti = im[i]; im[i] = im[j]; im[j] = ti
    }
  }
  for (let len = 2; len <= size; len <<= 1) {
    const angle = -2 * Math.PI / len
    const wr = Math.cos(angle)
    const wi = Math.sin(angle)
    for (let start = 0; start < size; start += len) {
      let cr = 1
      let ci = 0
      for (let j = 0; j < len / 2; j++) {
        const ur = re[start + j]
        const ui = im[start + j]
        const vr = re[start + j + len / 2] * cr - im[start + j + len / 2] * ci
        const vi = re[start + j + len / 2] * ci + im[start + j + len / 2] * cr
        re[start + j] = ur + vr
        im[start + j] = ui + vi
        re[start + j + len / 2] = ur - vr
        im[start + j + len / 2] = ui - vi
        const nextCr = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = nextCr
      }
    }
  }
}

function spectralCharacter (samples) {
  const size = Math.min(4096, 2 ** Math.floor(Math.log2(samples.length)))
  let weightedTotal = 0
  let totalPower = 0
  let highPower = 0
  for (let start = 0; start + size <= samples.length; start += size) {
    const re = new Float64Array(size)
    const im = new Float64Array(size)
    for (let i = 0; i < size; i++) {
      const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (size - 1))
      re[i] = (samples[start + i] / 32768) * window
    }
    fft(re, im)
    for (let k = 1; k < size / 2; k++) {
      const power = re[k] * re[k] + im[k] * im[k]
      const frequency = k * SAMPLE_RATE / size
      weightedTotal += frequency * power
      totalPower += power
      if (frequency > 1500) highPower += power
    }
  }
  return { centroid: weightedTotal / totalPower, highRatio: highPower / totalPower }
}

function expectQuality (samples, label) {
  const info = stats(samples)
  assert.ok(info.peak >= 0.84 && info.peak <= 0.86, `${label}: peak must be peak-normalised near 0.85, got ${info.peak}`)
  assert.ok(info.rms > 0.05, `${label}: bed must not be near silence, got RMS ${info.rms}`)
  assert.ok(info.rms < 0.4, `${label}: bed must leave headroom, got RMS ${info.rms}`)
  assert.ok(Math.abs(info.dc) < 0.01, `${label}: DC offset must stay tiny, got ${info.dc}`)
  assert.equal(info.clipped, 0, `${label}: never clip to full scale`)
  assert.ok(info.maxAbsInt < 32767, `${label}: samples must stay inside signed 16-bit range`)
  assert.ok(info.maxStep < 0.6, `${label}: no click or discontinuity, got step ${info.maxStep}`)
  assert.equal(info.first, 0, `${label}: fade-in must start at zero`)
  assert.equal(info.last, 0, `${label}: fade-out must end at zero`)
  return info
}

function expectQualityOf (options, label = options.mood) {
  const buffer = score(options)
  const { samples } = parseWav(buffer)
  const expected = Math.max(1, Math.round(options.seconds * SAMPLE_RATE))
  assert.equal(samples.length, expected, `${label}: sample count must match duration`)
  const info = expectQuality(samples, label)
  return { buffer, samples, info }
}

await test('module exposes only score and uses no filesystem, network, model or dependency', async () => {
  assert.equal(typeof score, 'function')
  assert.deepEqual(Object.keys(await import('./director/score.mjs')), ['score'])
  const source = readFileSync(new URL('./director/score.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /\bfrom\s+['"]/, 'score must have no imports')
  assert.doesNotMatch(source, /\bimport\s*\(/, 'score must not dynamically import')
  assert.doesNotMatch(source, /\brequire\s*\(/, 'score must not require modules')
  assert.doesNotMatch(source, /\b(?:fetch|XMLHttpRequest|WebSocket|spawn|exec|eval|Function)\s*\(/, 'score must not call external or dynamic APIs')
  assert.doesNotMatch(source, /\b(?:readFile|writeFile|appendFile|createReadStream|createWriteStream|open|mkdir|unlink|rename|rm|stat)(?:Sync)?\s*\(/, 'score must stay in memory')
  assert.doesNotMatch(source, /\b(?:node:)?(?:fs|http|https|net|tls|dgram|child_process|worker_threads)\b/, 'score must not reference IO or network modules')
})

await test('WAV header and exact mono 16-bit 24 kHz PCM length', () => {
  for (const [seconds, expected] of [[2.345, 56280], [0.1, 2400], [1, 24000]]) {
    const { buffer, samples } = expectQualityOf({ mood: 'calm', seconds, cuts: [] }, `calm ${seconds}s`)
    assert.ok(Buffer.isBuffer(buffer))
    assert.equal(samples.length, expected)
    assert.equal(buffer.length, 44 + expected * 2)
    assert.equal(buffer.readUInt32LE(24), 24000)
    assert.equal(buffer.readUInt16LE(22), 1)
    assert.equal(buffer.readUInt16LE(34), 16)
  }
})

await test('minimum 0.1 s and maximum 120 s durations render safely in every mood', () => {
  const short = []
  for (const mood of ['calm', 'suspense', 'bright']) {
    const { buffer, samples, info } = expectQualityOf({ mood, seconds: 0.1, cuts: [] }, `${mood} 0.1s`)
    assert.equal(samples.length, 2400)
    assert.ok(info.rms > 0.1 && info.rms < 0.4)
    short.push(buffer)
  }
  assert.ok(!short[0].equals(short[1]) && !short[1].equals(short[2]) && !short[0].equals(short[2]))
  const long = expectQualityOf({ mood: 'bright', seconds: 120, cuts: [] }, 'bright 120s')
  assert.equal(long.samples.length, 120 * 24000)
  assert.equal(long.buffer.length, 44 + 120 * 24000 * 2)
  assert.ok(long.info.rms > 0.05)
})

await test('deterministic, side-effect free and accepts frozen input', () => {
  const cuts = Object.freeze([1.25, 3.4])
  const options = Object.freeze({ mood: 'suspense', seconds: 5, cuts })
  const first = score(options)
  score({ mood: 'bright', seconds: 2, cuts: [1] })
  const second = score(options)
  assert.ok(first.equals(second), 'same input must produce byte-identical WAV')
  assert.notEqual(first, second, 'each call returns its own Buffer')
  assert.equal(options.mood, 'suspense')
  assert.deepEqual(options.cuts, [1.25, 3.4])
})

await test('moods are distinct and ordered by brightness (bright > calm > suspense)', () => {
  for (const cuts of [[], [2.4, 6.1]]) {
    const report = {}
    for (const mood of ['calm', 'suspense', 'bright']) {
      const { buffer, samples, info } = expectQualityOf({ mood, seconds: 10, cuts }, `${mood} 10s`)
      report[mood] = { buffer, info, ...spectralCharacter(samples) }
      assert.ok(info.rms > 0.08, `${mood}: continuous audible bed`)
    }
    assert.ok(!report.calm.buffer.equals(report.suspense.buffer))
    assert.ok(!report.calm.buffer.equals(report.bright.buffer))
    assert.ok(!report.suspense.buffer.equals(report.bright.buffer))
    assert.ok(report.bright.centroid > report.calm.centroid + 80, `bright ${report.bright.centroid} vs calm ${report.calm.centroid}`)
    assert.ok(report.calm.centroid > report.suspense.centroid + 50, `calm ${report.calm.centroid} vs suspense ${report.suspense.centroid}`)
    assert.ok(report.bright.highRatio > 0.03, 'bright mood carries clear upper harmonic energy')
    assert.ok(report.bright.highRatio > report.calm.highRatio * 1.5, 'bright sparkles above calm')
    assert.ok(report.calm.highRatio > report.suspense.highRatio, 'suspense stays darker than calm')
  }
})

await test('each cut adds an audible accent while the bed stays continuous', () => {
  const cuts = [1.7, 4.2, 6.8]
  for (const mood of ['calm', 'suspense', 'bright']) {
    const plain = parseWav(score({ mood, seconds: 10, cuts: [] })).samples
    const { buffer, samples, info } = expectQualityOf({ mood, seconds: 10, cuts }, `${mood} with cuts`)
    assert.ok(!buffer.equals(score({ mood, seconds: 10, cuts: [] })), `${mood}: cuts must change the score`)
    assert.ok(info.rms > 0.08 && info.rms < 0.3, `${mood}: cut bed level`)
    for (const at of cuts) {
      const boundary = Math.round(at * SAMPLE_RATE)
      const delta = Math.abs(samples[boundary] - samples[boundary - 1]) / 32768
      assert.ok(delta < 0.12, `${mood}: boundary at ${at}s must be smooth, got ${delta}`)
      assert.ok(differenceRms(samples, plain, at, at + 0.12) > 0.05, `${mood}: cut at ${at}s must create a nuance`)
      const before = rmsWindow(samples, at - 0.1, at)
      const after = rmsWindow(samples, at, at + 0.1)
      assert.ok(after > before * 1.5, `${mood}: accent at ${at}s must lift the onset (${before} -> ${after})`)
    }
    const bounds = [0, ...cuts, 10]
    const sections = bounds.slice(1).map((end, index) => rmsWindow(samples, bounds[index], end))
    assert.ok(sections.every(level => level > 0.05), `${mood}: every shot must keep music`)
    assert.ok(Math.max(...sections) > Math.min(...sections) * 1.08, `${mood}: dynamics must move with shots`)
  }
})

await test('supports 23 cuts, dense cuts and very short cut boundaries', () => {
  for (const mood of ['calm', 'suspense', 'bright']) {
    const cuts = Array.from({ length: 23 }, (_, index) => index + 1)
    const { samples, info } = expectQualityOf({ mood, seconds: 24, cuts }, `${mood} 23 cuts`)
    assert.equal(samples.length, 24 * SAMPLE_RATE)
    assert.ok(info.rms > 0.08, `${mood}: long multi-shot bed stays audible`)
  }
  const dense = Array.from({ length: 23 }, (_, index) => 0.01 + index * 0.04)
  expectQualityOf({ mood: 'bright', seconds: 1, cuts: dense }, 'bright dense cuts')
  expectQualityOf({ mood: 'calm', seconds: 0.1, cuts: [0.05] }, 'calm short cut')
  expectQualityOf({ mood: 'suspense', seconds: 2, cuts: [0.0001, 1.9999] }, 'suspense cuts at sample edges')
})

await test('rejects invalid options, moods, durations and cuts', () => {
  const valid = { mood: 'calm', seconds: 5, cuts: [] }
  assert.doesNotThrow(() => score(valid))
  const badOptions = [
    undefined, null, 42, 'calm', [], {}, { seconds: 5, cuts: [] }, { mood: 'calm', cuts: [] }, { mood: 'calm', seconds: 5 }
  ]
  for (const options of badOptions) assert.throws(() => score(options), undefined, `reject ${String(options)}`)
  for (const mood of ['epic', 'Calm', '', 'calm ', null, 3, true, undefined]) {
    assert.throws(() => score({ ...valid, mood }), /mood/, `reject mood ${String(mood)}`)
  }
  for (const seconds of [0.0999, 0, -1, 120.0001, 121, NaN, Infinity, -Infinity, '5', null, undefined, true]) {
    assert.throws(() => score({ ...valid, seconds }), /seconds/, `reject seconds ${String(seconds)}`)
  }
  for (const cuts of [undefined, null, {}, '1,2', 5, new Set([1])]) {
    assert.throws(() => score({ ...valid, cuts }), /cuts/, `reject cuts ${String(cuts)}`)
  }
  const badCutLists = [
    [0], [-0.5], [5], [6], [2, 2], [3, 2], [2, 1], [NaN], [Infinity], ['1'], [null], [true], [1, undefined], [1, , 2],
    Array.from({ length: 24 }, (_, index) => index + 1)
  ]
  for (const cuts of badCutLists) {
    const seconds = cuts.length === 24 ? 30 : 5
    assert.throws(() => score({ mood: 'bright', seconds, cuts }), /cuts/, `reject cuts ${JSON.stringify(cuts)}`)
  }
  assert.throws(() => score({ ...valid, seconds: 120, cuts: [0.1, 120] }), /cuts/)
})

console.log(`\nScore checks passed: ${passed} tests in memory; no WAV file written.`)
