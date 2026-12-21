    // ── Goal media metrics
    // Pure browser math for workspace goal watches: a small visual frame-difference measure and an audio loudness
    // measure. No capture, no effects, no API, no DOM, no model and no image: callers pass the pixel or audio buffers
    // they already hold. The visual state is ephemeral (a 576-byte luminance Uint8Array returned as next), never kept
    // by these functions or sent anywhere.
    const KBGOALVIS_WIDTH = 32
    const KBGOALVIS_HEIGHT = 18
    const KBGOALVIS_PIXELS = KBGOALVIS_WIDTH * KBGOALVIS_HEIGHT
    const KBGOALVIS_CHANGE = 24
    const KBGOALAUDIO_FLOOR = -100
    // Cross-realm safe type tags: buffers built outside the page realm (tests, workers) still pass.
    const kbGoalTag = value => Object.prototype.toString.call(value)
    // Compare one 32x18 RGBA frame to the previous luminance state.
    // Returns { next, value }: next is the state to pass as previous on the following call; value is null on the first
    // frame (reference), otherwise the rounded percentage of pixels whose luminance moved by at least 24 of 255.
    // Approximate Rec. 709 luma with (54 R + 183 G + 19 B) >> 8, so a grey step of exactly 24 counts and 23
    // does not. Alpha is ignored.
    const kbGoalVisualMetric = (rgba, previous) => {
      if (kbGoalTag(rgba) !== '[object Uint8ClampedArray]' || rgba.length !== KBGOALVIS_PIXELS * 4) {
        throw new TypeError('kbGoalVisualMetric expects a 32x18 Uint8ClampedArray RGBA frame')
      }
      const hasPrevious = previous !== undefined && previous !== null
      if (hasPrevious && (kbGoalTag(previous) !== '[object Uint8Array]' || previous.length !== KBGOALVIS_PIXELS)) {
        throw new TypeError('kbGoalVisualMetric expects the previous luminance state returned as next')
      }
      const next = new Uint8Array(KBGOALVIS_PIXELS)
      let changed = 0
      for (let i = 0; i < KBGOALVIS_PIXELS; i++) {
        const o = i * 4
        const luma = (54 * rgba[o] + 183 * rgba[o + 1] + 19 * rgba[o + 2]) >> 8
        next[i] = luma
        if (hasPrevious && Math.abs(luma - previous[i]) >= KBGOALVIS_CHANGE) changed++
      }
      if (!hasPrevious) return { next, value: null }
      const value = Math.round((changed * 10000) / KBGOALVIS_PIXELS) / 100
      return { next, value }
    }
    // Loudness of normalized time-domain samples as RMS level in dBFS, clamped to -100..0 and rounded to 2 decimals.
    // Silence (all zeros) reads -100; full-scale square waves read 0; non-finite samples are rejected. Samples are
    // never modified.
    const kbGoalAudioMetric = (samples) => {
      if (kbGoalTag(samples) !== '[object Float32Array]' || samples.length === 0) {
        throw new TypeError('kbGoalAudioMetric expects a non-empty Float32Array of normalized samples')
      }
      let sum = 0
      for (let i = 0; i < samples.length; i++) {
        const s = samples[i]
        if (!Number.isFinite(s)) throw new RangeError('kbGoalAudioMetric expects finite normalized samples')
        sum += s * s
      }
      const rms = Math.sqrt(sum / samples.length)
      if (rms === 0) return KBGOALAUDIO_FLOOR
      const db = 20 * Math.log10(rms)
      const clamped = Math.max(KBGOALAUDIO_FLOOR, Math.min(0, db))
      const rounded = Math.round(clamped * 100) / 100
      return rounded === 0 ? 0 : rounded
    }
