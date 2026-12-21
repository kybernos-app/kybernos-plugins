// Deterministic, original soundtrack beds rendered in memory as 16-bit mono WAV.
// No model, media tool, filesystem, network or third-party dependency is used.

const SAMPLE_RATE = 24000
const TWO_PI = Math.PI * 2
const MIN_SECONDS = 0.1
const MAX_SECONDS = 120
const MAX_CUTS = 23
const TARGET_PEAK = 0.85

const BELL_PARTIALS = [1, 2.01, 2.76, 4.07]
const BELL_HARMONICS = [1, 0.4, 0.2, 0.09]
const GLASS_PARTIALS = [1, 2.01, 2.76]
const GLASS_HARMONICS = [1, 0.26, 0.11]

const MOODS = Object.freeze({
  calm: Object.freeze({
    bpm: 66,
    stepBeats: 0.5,
    barBeats: 4,
    bassBeats: 4,
    chords: Object.freeze([
      Object.freeze({ bass: 38, notes: Object.freeze([50, 54, 57, 61, 64]) }),
      Object.freeze({ bass: 35, notes: Object.freeze([47, 51, 54, 57, 62]) }),
      Object.freeze({ bass: 43, notes: Object.freeze([55, 59, 62, 66, 69]) }),
      Object.freeze({ bass: 45, notes: Object.freeze([57, 61, 64, 69, 71]) })
    ]),
    arpPattern: Object.freeze([0, 2, 1, 3, 2, 4, 3, 1]),
    arpLifts: Object.freeze([12, 12, 24, 12, 12, 24, 12, 12]),
    arpVel: Object.freeze([0.86, 0.6, 0.74, 0.66, 0.84, 0.58, 0.72, 0.64]),
    pad: Object.freeze({ gain: 0.048, harmonics: Object.freeze([1, 0.22, 0.07]), attack: 0.45, release: 0.55, detune: 0.0022 }),
    pluck: Object.freeze({ gain: 0.2, tau: 0.24, length: 0.62, attack: 0.006, harmonics: Object.freeze([1, 0.3, 0.1, 0.035]) }),
    bass: Object.freeze({ gain: 0.22, tau: 0.8, length: 1.8, attack: 0.04, harmonics: Object.freeze([1, 0.16, 0.04]) }),
    sparkle: Object.freeze({ beats: 2, everyBar: 2, gain: 0.035, lift: 12, tau: 0.55, length: 1.1 }),
    accentGain: 0.12,
    levelDepth: 0.11,
    phase: 0.4
  }),
  suspense: Object.freeze({
    bpm: 84,
    stepBeats: 0.5,
    barBeats: 4,
    bassBeats: 2,
    chords: Object.freeze([
      Object.freeze({ bass: 38, notes: Object.freeze([50, 53, 57, 64, 65]) }),
      Object.freeze({ bass: 34, notes: Object.freeze([46, 50, 53, 56, 62]) }),
      Object.freeze({ bass: 43, notes: Object.freeze([43, 46, 50, 58, 62]) }),
      Object.freeze({ bass: 45, notes: Object.freeze([45, 52, 55, 58, 64]) })
    ]),
    arpPattern: Object.freeze([0, 1, 2, 1, 3, 1, 2, 0]),
    arpLifts: Object.freeze([0, 0, 12, 0, 0, 12, 0, 0]),
    arpVel: Object.freeze([0.85, 0.55, 0.7, 0.55, 0.8, 0.52, 0.68, 0.58]),
    pad: Object.freeze({ gain: 0.048, harmonics: Object.freeze([1, 0.16, 0.05]), attack: 0.5, release: 0.5, detune: 0.0016 }),
    pluck: Object.freeze({ gain: 0.18, tau: 0.16, length: 0.42, attack: 0.004, harmonics: Object.freeze([1, 0.3, 0.1, 0.03]) }),
    bass: Object.freeze({ gain: 0.21, tau: 0.32, length: 0.72, attack: 0.012, harmonics: Object.freeze([1, 0.2, 0.05]) }),
    drone: Object.freeze({ gain: 0.045, midi: 38, harmonics: Object.freeze([1, 0.1, 0.03]), attack: 0.35, release: 0.45, detune: 0.003 }),
    sparkle: null,
    accentGain: 0.17,
    levelDepth: 0.13,
    phase: 1.8
  }),
  bright: Object.freeze({
    bpm: 112,
    stepBeats: 0.5,
    barBeats: 4,
    bassBeats: 2,
    chords: Object.freeze([
      Object.freeze({ bass: 36, notes: Object.freeze([60, 64, 67, 71, 74]) }),
      Object.freeze({ bass: 45, notes: Object.freeze([57, 60, 64, 67, 71]) }),
      Object.freeze({ bass: 41, notes: Object.freeze([53, 57, 60, 64, 67]) }),
      Object.freeze({ bass: 43, notes: Object.freeze([55, 59, 62, 64, 67]) })
    ]),
    arpPattern: Object.freeze([0, 2, 4, 2, 3, 1, 4, 3]),
    arpLifts: Object.freeze([12, 12, 24, 12, 12, 24, 12, 12]),
    arpVel: Object.freeze([0.9, 0.68, 0.86, 0.7, 0.88, 0.66, 0.84, 0.7]),
    pad: Object.freeze({ gain: 0.042, harmonics: Object.freeze([1, 0.32, 0.12]), attack: 0.25, release: 0.35, detune: 0.0025 }),
    pluck: Object.freeze({ gain: 0.2, tau: 0.11, length: 0.36, attack: 0.003, harmonics: Object.freeze([1, 0.46, 0.24, 0.11, 0.04]) }),
    bass: Object.freeze({ gain: 0.23, tau: 0.26, length: 0.55, attack: 0.01, harmonics: Object.freeze([1, 0.25, 0.08]) }),
    sparkle: Object.freeze({ beats: 2, everyBar: 1, gain: 0.06, lift: 12, tau: 0.38, length: 0.85 }),
    accentGain: 0.14,
    levelDepth: 0.1,
    phase: 3.05
  })
})

const midiToHz = midi => 440 * 2 ** ((midi - 69) / 12)

const smooth = value => {
  const x = value <= 0 ? 0 : value >= 1 ? 1 : value
  return x * x * (3 - 2 * x)
}

function parseOptions (options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError('score options must be an object')
  }
  const { mood, seconds, cuts } = options
  if (typeof mood !== 'string' || !Object.hasOwn(MOODS, mood)) {
    throw new RangeError('mood must be calm, suspense or bright')
  }
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < MIN_SECONDS || seconds > MAX_SECONDS) {
    throw new RangeError('seconds must be a finite number from 0.1 to 120')
  }
  if (!Array.isArray(cuts)) throw new TypeError('cuts must be an array')
  if (cuts.length > MAX_CUTS) throw new RangeError('cuts accepts at most 23 internal cut times')
  let previous = 0
  for (let i = 0; i < cuts.length; i++) {
    const at = cuts[i]
    if (typeof at !== 'number' || !Number.isFinite(at)) throw new RangeError('cuts must contain finite numbers')
    if (at <= 0) throw new RangeError('cuts must be greater than zero')
    if (at >= seconds) throw new RangeError('cuts must be earlier than seconds')
    if (at <= previous) throw new RangeError('cuts must be strictly increasing')
    previous = at
  }
  return { mood, seconds, cuts }
}

function addVoice (mix, start, length, frequency, amplitude, options) {
  if (!(frequency > 0) || amplitude === 0 || length < 3) return
  const from = Math.max(0, start)
  const end = Math.min(mix.length, start + length)
  const count = end - from
  if (count < 3) return
  const {
    partials = [1],
    weights = [1],
    attack = 0.004,
    tau = Infinity,
    release = 0.012,
    detune = [0]
  } = options
  const totalWeight = weights.reduce((sum, weight) => sum + Math.abs(weight), 0)
  if (!(totalWeight > 0)) return
  const share = 1 / detune.length
  const oscs = []
  for (let h = 0; h < partials.length; h++) {
    const weight = (weights[h] ?? 0) / totalWeight
    if (weight === 0) continue
    for (const shift of detune) {
      const f = frequency * partials[h] * (1 + shift)
      if (!(f > 0) || f >= SAMPLE_RATE * 0.46) continue
      const angle = TWO_PI * f / SAMPLE_RATE
      oscs.push({
        sin: 0,
        cos: 1,
        sinStep: Math.sin(angle),
        cosStep: Math.cos(angle),
        weight: weight * share
      })
    }
  }
  if (oscs.length === 0) return
  const attackSamples = Math.max(1, Math.min(Math.round(attack * SAMPLE_RATE), Math.max(1, Math.floor(count / 3))))
  const releaseSamples = Math.max(1, Math.min(Math.round(release * SAMPLE_RATE), Math.max(1, Math.floor(count / 3))))
  const decaying = Number.isFinite(tau) && tau > 0
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE
    let envelope = decaying ? Math.exp(-t / tau) : 1
    if (i < attackSamples) envelope *= smooth(i / attackSamples)
    const remaining = count - 1 - i
    if (remaining < releaseSamples) envelope *= smooth(remaining / releaseSamples)
    let wave = 0
    for (let k = 0; k < oscs.length; k++) {
      const osc = oscs[k]
      wave += osc.weight * osc.sin
      const nextSin = osc.sin * osc.cosStep + osc.cos * osc.sinStep
      const nextCos = osc.cos * osc.cosStep - osc.sin * osc.sinStep
      osc.sin = nextSin
      osc.cos = nextCos
    }
    mix[start + i] += amplitude * envelope * wave
  }
}

function addBell (mix, start, length, frequency, amplitude, tau, partials = BELL_PARTIALS, weights = BELL_HARMONICS) {
  addVoice(mix, start, length, frequency, amplitude, {
    partials,
    weights,
    attack: 0.003,
    tau,
    release: 0.035
  })
}

function addThump (mix, start, length, amplitude) {
  if (!(amplitude > 0) || start < 0 || start >= mix.length) return
  const count = Math.min(length, mix.length - start, Math.round(0.55 * SAMPLE_RATE))
  if (count < 4) return
  const attackSamples = Math.max(1, Math.min(Math.round(0.004 * SAMPLE_RATE), Math.floor(count / 3)))
  const releaseSamples = Math.max(1, Math.min(Math.round(0.025 * SAMPLE_RATE), Math.floor(count / 3)))
  let phase = 0
  for (let i = 0; i < count; i++) {
    const t = i / SAMPLE_RATE
    const frequency = 46 + 72 * Math.exp(-t / 0.045)
    phase += TWO_PI * frequency / SAMPLE_RATE
    let envelope = Math.exp(-t / 0.17)
    if (i < attackSamples) envelope *= smooth(i / attackSamples)
    const remaining = count - 1 - i
    if (remaining < releaseSamples) envelope *= smooth(remaining / releaseSamples)
    mix[start + i] += amplitude * envelope * (0.9 * Math.sin(phase) + 0.15 * Math.sin(2 * phase))
  }
}

function renderSection (mix, mood, section, startSec, endSec, startSample, endSample) {
  if (endSample - startSample < 3) return
  const chords = mood.chords
  const chordOffset = section * 3
  const chordFor = bar => chords[(bar + chordOffset) % chords.length]
  const level = 1 + mood.levelDepth * Math.sin((section + 1) * 2.17 + mood.phase)
  const beatSec = 60 / mood.bpm
  const barSec = beatSec * mood.barBeats
  const stepSec = beatSec * mood.stepBeats
  const duration = endSec - startSec
  const bars = Math.max(0, Math.ceil(duration / barSec - 1e-9))

  for (let bar = 0; bar < bars; bar++) {
    const barStart = startSec + bar * barSec
    if (barStart >= endSec - 1e-9) break
    const barEnd = Math.min(endSec, barStart + barSec)
    const chord = chordFor(bar)
    const padStart = Math.round(barStart * SAMPLE_RATE)
    const padEnd = Math.min(endSample, Math.round(barEnd * SAMPLE_RATE))
    if (padEnd - padStart >= 3) {
      for (const midi of chord.notes) {
        addVoice(mix, padStart, padEnd - padStart, midiToHz(midi), mood.pad.gain * level, {
          partials: [1, 2, 3],
          weights: mood.pad.harmonics,
          attack: mood.pad.attack,
          tau: Infinity,
          release: mood.pad.release,
          detune: [-mood.pad.detune, mood.pad.detune]
        })
      }
    }
    for (let beat = 0; beat < mood.barBeats; beat += mood.bassBeats) {
      const t = barStart + beat * beatSec
      if (t >= endSec - 1e-9) continue
      const at = Math.round(t * SAMPLE_RATE)
      const available = endSample - at
      if (available < 3) continue
      const len = Math.min(available, Math.round(mood.bass.length * SAMPLE_RATE))
      addVoice(mix, at, len, midiToHz(chord.bass), mood.bass.gain * level * (beat === 0 ? 1 : 0.82), {
        partials: [1, 2, 3],
        weights: mood.bass.harmonics,
        attack: mood.bass.attack,
        tau: mood.bass.tau,
        release: 0.04
      })
    }
    if (mood.sparkle !== null && bar % mood.sparkle.everyBar === 0) {
      const t = barStart + mood.sparkle.beats * beatSec
      if (t < endSec - 1e-9) {
        const at = Math.round(t * SAMPLE_RATE)
        const available = endSample - at
        if (available >= 3) {
          const len = Math.min(available, Math.round(mood.sparkle.length * SAMPLE_RATE))
          const top = chord.notes[chord.notes.length - 1] + mood.sparkle.lift
          addBell(mix, at, len, midiToHz(top), mood.sparkle.gain * level, mood.sparkle.tau)
        }
      }
    }
  }

  if (mood.drone !== undefined) {
    addVoice(mix, startSample, endSample - startSample, midiToHz(mood.drone.midi), mood.drone.gain * level, {
      partials: [1, 2, 3],
      weights: mood.drone.harmonics,
      attack: mood.drone.attack,
      tau: Infinity,
      release: mood.drone.release,
      detune: [-mood.drone.detune, mood.drone.detune]
    })
  }

  const steps = Math.max(0, Math.ceil(duration / stepSec - 1e-9))
  for (let step = 0; step < steps; step++) {
    const t = startSec + step * stepSec
    if (t >= endSec - 1e-9) break
    const at = Math.round(t * SAMPLE_RATE)
    const available = endSample - at
    if (available < 3) continue
    const bar = Math.floor((t - startSec) / barSec + 1e-9)
    const chord = chordFor(bar)
    const patternIndex = (step + section * 3) % mood.arpPattern.length
    const midi = chord.notes[mood.arpPattern[patternIndex]] + mood.arpLifts[patternIndex]
    const len = Math.min(available, Math.round(mood.pluck.length * SAMPLE_RATE))
    addVoice(mix, at, len, midiToHz(midi), mood.pluck.gain * level * mood.arpVel[patternIndex], {
      partials: [1, 2, 3, 4, 5],
      weights: mood.pluck.harmonics,
      attack: mood.pluck.attack,
      tau: mood.pluck.tau,
      release: 0.014
    })
  }
}

function renderCutAccent (mix, moodName, mood, section, chord, at) {
  if (at < 0 || at >= mix.length) return
  const remaining = mix.length - at
  const level = 1 + mood.levelDepth * Math.sin((section + 1) * 2.17 + mood.phase)
  if (moodName === 'calm') {
    const gain = mood.accentGain * level
    addBell(mix, at, Math.min(remaining, Math.round(1.15 * SAMPLE_RATE)), midiToHz(chord.notes[4] + 12), gain, 0.4)
    const secondAt = at + Math.round(0.11 * SAMPLE_RATE)
    const secondRemaining = mix.length - secondAt
    if (secondRemaining >= 3) {
      addBell(mix, secondAt, Math.min(secondRemaining, Math.round(0.9 * SAMPLE_RATE)), midiToHz(chord.notes[3] + 12), gain * 0.55, 0.32)
    }
  } else if (moodName === 'suspense') {
    addThump(mix, at, Math.min(remaining, Math.round(0.6 * SAMPLE_RATE)), mood.accentGain * level)
    const base = chord.notes[3] + 24
    const length = Math.min(remaining, Math.round(0.95 * SAMPLE_RATE))
    addBell(mix, at, length, midiToHz(base), mood.accentGain * 0.22 * level, 0.42, GLASS_PARTIALS, GLASS_HARMONICS)
    addBell(mix, at, length, midiToHz(base + 1), mood.accentGain * 0.22 * level, 0.42, GLASS_PARTIALS, GLASS_HARMONICS)
  } else {
    const gain = mood.accentGain * level
    addBell(mix, at, Math.min(remaining, Math.round(0.85 * SAMPLE_RATE)), midiToHz(chord.notes[4] + 12), gain, 0.28)
    const secondAt = at + Math.round(0.075 * SAMPLE_RATE)
    const secondRemaining = mix.length - secondAt
    if (secondRemaining >= 3) {
      addBell(mix, secondAt, Math.min(secondRemaining, Math.round(0.75 * SAMPLE_RATE)), midiToHz(chord.notes[2] + 24), gain * 0.55, 0.24)
    }
  }
}

function encodeWav (mix) {
  const count = mix.length
  let mean = 0
  for (let i = 0; i < count; i++) mean += mix[i]
  mean /= count
  for (let i = 0; i < count; i++) mix[i] -= mean

  const fadeIn = Math.max(1, Math.min(Math.round(0.02 * SAMPLE_RATE), Math.floor(count * 0.15)))
  const fadeOut = Math.max(1, Math.min(Math.round(0.05 * SAMPLE_RATE), Math.floor(count * 0.25)))
  for (let i = 0; i < fadeIn; i++) mix[i] *= smooth(i / fadeIn)
  for (let i = 0; i < fadeOut; i++) mix[count - 1 - i] *= smooth(i / fadeOut)

  let peak = 0
  for (let i = 0; i < count; i++) {
    const value = Math.abs(mix[i])
    if (value > peak) peak = value
  }
  if (!(peak > 0)) throw new Error('score produced silence')
  const scale = TARGET_PEAK / peak

  const dataBytes = count * 2
  const out = Buffer.alloc(44 + dataBytes)
  out.write('RIFF', 0, 'ascii')
  out.writeUInt32LE(36 + dataBytes, 4)
  out.write('WAVE', 8, 'ascii')
  out.write('fmt ', 12, 'ascii')
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(SAMPLE_RATE, 24)
  out.writeUInt32LE(SAMPLE_RATE * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36, 'ascii')
  out.writeUInt32LE(dataBytes, 40)
  for (let i = 0; i < count; i++) {
    const rounded = Math.round(mix[i] * scale * 32767)
    const value = rounded > 32767 ? 32767 : rounded < -32768 ? -32768 : rounded
    out.writeInt16LE(value, 44 + i * 2)
  }
  return out
}

/**
 * Compose an original music bed and return it as a 16-bit mono 24 kHz WAV Buffer.
 * @param {{ mood: 'calm' | 'suspense' | 'bright', seconds: number, cuts: number[] }} options
 * @returns {Buffer}
 */
export function score (options) {
  const { mood, seconds, cuts } = parseOptions(options)
  const config = MOODS[mood]
  const totalSamples = Math.round(seconds * SAMPLE_RATE)
  const cutSamples = cuts.map(at => Math.round(at * SAMPLE_RATE))
  const bounds = [0, ...cutSamples, totalSamples]
  const mix = new Float64Array(totalSamples)

  for (let section = 0; section <= cuts.length; section++) {
    const startSample = bounds[section]
    const endSample = bounds[section + 1]
    if (endSample - startSample < 3) continue
    const startSec = startSample / SAMPLE_RATE
    const endSec = section === cuts.length ? seconds : cuts[section]
    renderSection(mix, config, section, startSec, endSec, startSample, endSample)
  }

  for (let i = 0; i < cuts.length; i++) {
    const section = i + 1
    const chord = config.chords[(section * 3) % config.chords.length]
    renderCutAccent(mix, mood, config, section, chord, cutSamples[i])
  }

  return encodeWav(mix)
}
