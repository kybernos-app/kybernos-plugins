    // ── Local goal media reader
    // One explicit read of local media for a workspace goal watch, started by the UI on a direct click only and never
    // by a timer, a page load or a remote URL: camera/screen/mic live capture, two local images, one local audio file or
    // one local muted video clip. Frames are reduced to 32x18 pixels and fed to the metrics defined just above; audio is
    // measured in 100 ms RMS windows. Nothing is fetched, stored or sent: no fetch, no XHR, no storage, no model. The
    // caller keeps the AbortSignal that visibilitychange, pagehide and Cancel use. Only includeSample === true adds
    // a transient sample ({ frames } or { pcm }) to the otherwise numeric return value:
    // { value, count }: value is the MAX changed brightness (0..100) or the peak short-window RMS in dBFS (-100..0),
    // count the number of comparisons/windows that contributed (integer 1..500). Every exit path - success, abort,
    // track ended, timeout or failure - stops all tracks (including a permission granted after an abort), clears
    // timers and listeners, closes the audio context and bitmaps, revokes object URLs and removes the hidden elements.
    const KBGOALREAD_SAMPLE_MS = 200
    const KBGOALREAD_ANALYSIS_MS = 5000
    const KBGOALREAD_START_MS = 5000
    const KBGOALREAD_AUDIO_WINDOW_MS = 100
    const KBGOALREAD_MAX_COUNT = 500
    const KBGOALREAD_IMAGE_MAX = 20 * 1024 * 1024
    const KBGOALREAD_AUDIO_MAX = 64 * 1024 * 1024
    const KBGOALREAD_VIDEO_MAX = 256 * 1024 * 1024
    const KBGOALREAD_CODES = new Set(['invalid-input', 'unsupported', 'aborted', 'denied', 'no-device', 'busy', 'insecure', 'timeout', 'ended', 'no-data', 'failed'])
    const KBGOALREAD_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
    const KBGOALREAD_PLAYLIST_TYPES = new Set(['application/vnd.apple.mpegurl', 'application/x-mpegurl', 'audio/mpegurl', 'audio/x-mpegurl', 'audio/x-scpls'])
    const KBGOALREAD_IMAGE_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
    const KBGOALREAD_AUDIO_EXT = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm' }
    const KBGOALREAD_VIDEO_EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mkv: 'video/x-matroska', '3gp': 'video/3gpp' }
    const kbGoalReadError = (code) => {
      const err = new Error(code)
      err.code = code
      return err
    }
    const kbGoalReadTag = (value) => Object.prototype.toString.call(value)
    const kbGoalReadIsBlob = (value) => value !== null && typeof value === 'object' && typeof value.size === 'number' && typeof value.slice === 'function' && typeof value.type === 'string' && (kbGoalReadTag(value) === '[object Blob]' || kbGoalReadTag(value) === '[object File]')
    const kbGoalReadNow = () => (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') ? performance.now() : Date.now()
    const kbGoalReadExt = (file) => {
      const name = typeof file.name === 'string' ? file.name : ''
      const dot = name.lastIndexOf('.')
      return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
    }
    const kbGoalReadMime = (file, kind) => {
      const raw = typeof file.type === 'string' ? file.type.toLowerCase().split(';')[0].trim() : ''
      if (raw) return raw
      const ext = kbGoalReadExt(file)
      const table = kind === 'images' ? KBGOALREAD_IMAGE_EXT : kind === 'audio' ? KBGOALREAD_AUDIO_EXT : KBGOALREAD_VIDEO_EXT
      return Object.prototype.hasOwnProperty.call(table, ext) ? table[ext] : ''
    }
    const kbGoalReadIsPlaylist = (file, mime) => /\.(m3u8?|pls)$/i.test(typeof file.name === 'string' ? file.name : '') || KBGOALREAD_PLAYLIST_TYPES.has(mime)
    const kbGoalReadMapMediaError = (err) => {
      const name = err && err.name
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return kbGoalReadError('denied')
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return kbGoalReadError('no-device')
      if (name === 'NotReadableError' || name === 'TrackStartError') return kbGoalReadError('busy')
      if (name === 'SecurityError') return kbGoalReadError('insecure')
      return kbGoalReadError('failed')
    }
    const kbGoalReadFrame = (canvas, source) => {
      const width = source.videoWidth || source.width
      const height = source.videoHeight || source.height
      if (!(width > 0 && height > 0)) throw kbGoalReadError('no-data')
      const scale = Math.min(1, 512 / Math.max(width, height))
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height)
    }
    const kbGoalReadJpeg = (canvas) => {
      const prefix = 'data:image/jpeg;base64,'
      for (const quality of [0.8, 0.6, 0.4]) {
        const url = canvas.toDataURL('image/jpeg', quality)
        if (!url.startsWith(prefix)) throw kbGoalReadError('failed')
        const frame = url.slice(prefix.length)
        if (frame.length <= 220000 && frame.startsWith('/9j/')) return frame
      }
      throw kbGoalReadError('failed')
    }
    // The processor already mixes to mono. Average each output interval in integer time units,
    // carrying fractional input samples across RMS windows without buffering the source audio.
    const kbGoalReadPcm = (rate) => {
      const hz = 16000
      const bytes = new Uint8Array(2 * hz * KBGOALREAD_ANALYSIS_MS / 1000)
      const view = new DataView(bytes.buffer)
      let offset = 0, phase = 0, sum = 0
      return {
        append(segment) {
          for (let i = 0; i < segment.length && offset < bytes.length; i++) {
            let remaining = hz
            while (remaining > 0 && offset < bytes.length) {
              const weight = Math.min(remaining, rate - phase)
              sum += segment[i] * weight
              phase += weight
              remaining -= weight
              if (phase === rate) {
                const value = Math.max(-1, Math.min(1, sum / rate))
                view.setInt16(offset, Math.round(value * (value < 0 ? 32768 : 32767)), true)
                offset += 2
                phase = sum = 0
              }
            }
          }
        },
        encode(duration) {
          const end = Number.isFinite(duration) && duration >= 0 ? Math.min(offset, 2 * Math.floor(duration * hz)) : offset
          if (!end) throw kbGoalReadError('no-data')
          let binary = ''
          for (let i = 0; i < end; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, end)))
          return btoa(binary)
        },
        clear() { bytes.fill(0); phase = sum = offset = 0 },
      }
    }
    const kbGoalReadMedia = async ({ input, files, signal, includeSample } = {}) => {
      const kind = input
      if (kind !== 'camera' && kind !== 'screen' && kind !== 'mic' && kind !== 'images' && kind !== 'audio' && kind !== 'video') {
        throw kbGoalReadError('invalid-input')
      }
      const list = files === undefined || files === null ? [] : files
      if (!Array.isArray(list)) throw kbGoalReadError('invalid-input')
      const sig = signal === undefined || signal === null ? null : signal
      if (sig !== null) {
        if (typeof sig !== 'object' || typeof sig.addEventListener !== 'function' || typeof sig.removeEventListener !== 'function') throw kbGoalReadError('invalid-input')
        if (sig.aborted) throw kbGoalReadError('aborted')
      }
      let fileMime = ''
      if (kind === 'images') {
        if (list.length !== 2) throw kbGoalReadError('invalid-input')
        for (const file of list) {
          if (!kbGoalReadIsBlob(file) || !(file.size > 0) || file.size > KBGOALREAD_IMAGE_MAX) throw kbGoalReadError('invalid-input')
          if (!KBGOALREAD_IMAGE_TYPES.has(kbGoalReadMime(file, 'images'))) throw kbGoalReadError('invalid-input')
        }
      } else if (kind === 'audio' || kind === 'video') {
        if (list.length !== 1) throw kbGoalReadError('invalid-input')
        const file = list[0]
        if (!kbGoalReadIsBlob(file) || !(file.size > 0)) throw kbGoalReadError('invalid-input')
        if (file.size > (kind === 'audio' ? KBGOALREAD_AUDIO_MAX : KBGOALREAD_VIDEO_MAX)) throw kbGoalReadError('invalid-input')
        fileMime = kbGoalReadMime(file, kind)
        if (!fileMime || kbGoalReadIsPlaylist(file, fileMime)) throw kbGoalReadError('invalid-input')
        if (fileMime.indexOf(kind + '/') !== 0) throw kbGoalReadError('invalid-input')
      }

      let disposed = false
      let cancelMain = null
      const cancelFns = new Set()
      const listeners = []
      const timers = new Set()
      const intervals = new Set()
      const bitmaps = []
      let activeStream = null
      let videoEl = null
      let audioEl = null
      let audioCtx = null
      let sourceNode = null
      let procNode = null
      let gainNode = null
      let objectUrl = ''
      let liveDeadline = 0
      let sampleCanvas = null
      let pcm = null

      const fireCancel = () => {
        const fns = Array.from(cancelFns)
        cancelFns.clear()
        for (const fn of fns) { try { fn() } catch (e) {} }
      }
      const registerCancel = (fn) => {
        cancelFns.add(fn)
        return () => { cancelFns.delete(fn) }
      }
      const listen = (target, type, fn) => {
        if (!target || typeof target.addEventListener !== 'function') return () => {}
        target.addEventListener(type, fn)
        const off = () => { try { target.removeEventListener(type, fn) } catch (e) {} }
        listeners.push(off)
        return off
      }
      const later = (fn, ms) => {
        const id = setTimeout(fn, ms)
        timers.add(id)
        return id
      }
      const clearLater = (id) => {
        timers.delete(id)
        clearTimeout(id)
      }
      const every = (fn, ms) => {
        const id = setInterval(fn, ms)
        intervals.add(id)
        return id
      }
      const clearEvery = (id) => {
        intervals.delete(id)
        clearInterval(id)
      }
      const stopTracks = (stream) => {
        if (!stream || typeof stream.getTracks !== 'function') return
        let tracks = []
        try { tracks = stream.getTracks() || [] } catch (e) { tracks = [] }
        for (const track of tracks) {
          try { if (track && typeof track.stop === 'function') track.stop() } catch (e) {}
        }
      }
      const closeBitmap = (bitmap) => {
        try { if (bitmap && typeof bitmap.close === 'function') bitmap.close() } catch (e) {}
      }
      const releaseBitmap = (bitmap) => {
        const i = bitmaps.indexOf(bitmap)
        if (i >= 0) bitmaps.splice(i, 1)
        closeBitmap(bitmap)
      }
      const removeElement = (el) => {
        if (!el) return
        try { if (typeof el.pause === 'function') el.pause() } catch (e) {}
        try { el.srcObject = null } catch (e) {}
        try { if (typeof el.removeAttribute === 'function') el.removeAttribute('src') } catch (e) {}
        try { if (typeof el.load === 'function') el.load() } catch (e) {}
        try { if (el.parentNode && typeof el.parentNode.removeChild === 'function') el.parentNode.removeChild(el) } catch (e) {}
      }
      const cleanup = () => {
        if (sampleCanvas) { sampleCanvas.width = sampleCanvas.height = 0; sampleCanvas = null }
        if (pcm) { pcm.clear(); pcm = null }
        for (const id of Array.from(timers)) { try { clearTimeout(id) } catch (e) {} }
        timers.clear()
        for (const id of Array.from(intervals)) { try { clearInterval(id) } catch (e) {} }
        intervals.clear()
        for (const off of listeners.splice(0)) { try { off() } catch (e) {} }
        if (activeStream) { stopTracks(activeStream); activeStream = null }
        if (procNode) { try { procNode.onaudioprocess = null } catch (e) {} }
        if (sourceNode) { try { if (typeof sourceNode.disconnect === 'function') sourceNode.disconnect() } catch (e) {}; sourceNode = null }
        if (procNode) { try { if (typeof procNode.disconnect === 'function') procNode.disconnect() } catch (e) {}; procNode = null }
        if (gainNode) { try { if (typeof gainNode.disconnect === 'function') gainNode.disconnect() } catch (e) {}; gainNode = null }
        if (audioCtx) {
          const ctx = audioCtx
          audioCtx = null
          try {
            if (typeof ctx.close === 'function') {
              const closed = ctx.close()
              if (closed && typeof closed.catch === 'function') closed.catch(() => {})
            }
          } catch (e) {}
        }
        if (videoEl) { removeElement(videoEl); videoEl = null }
        if (audioEl) { removeElement(audioEl); audioEl = null }
        if (objectUrl) {
          const url = objectUrl
          objectUrl = ''
          try { if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url) } catch (e) {}
        }
        for (const bitmap of bitmaps.splice(0)) closeBitmap(bitmap)
      }

      const obtainStream = (request) => new Promise((resolve, reject) => {
        let pending
        try { pending = request() } catch (e) { reject(kbGoalReadMapMediaError(e)); return }
        let cancelled = false
        let offCancel = null
        const settle = (fn, value) => {
          if (cancelled) return
          cancelled = true
          if (offCancel) offCancel()
          fn(value)
        }
        offCancel = registerCancel(() => settle(reject, kbGoalReadError('aborted')))
        Promise.resolve(pending).then((stream) => {
          if (disposed || cancelled || (sig && sig.aborted)) {
            stopTracks(stream)
            settle(reject, kbGoalReadError('aborted'))
            return
          }
          if (!stream || typeof stream.getTracks !== 'function') { settle(reject, kbGoalReadError('failed')); return }
          activeStream = stream
          liveDeadline = kbGoalReadNow() + KBGOALREAD_ANALYSIS_MS
          settle(resolve, stream)
        }, (err) => settle(reject, kbGoalReadMapMediaError(err)))
      })

      const startMedia = (el, deadline) => new Promise((resolve, reject) => {
        let done = false
        let timerId = null
        let offCancel = null
        let offError = () => {}
        let offPlaying = () => {}
        const finish = (err) => {
          if (done) return
          done = true
          if (timerId !== null) clearLater(timerId)
          if (offCancel) offCancel()
          offError()
          offPlaying()
          if (err) reject(err); else resolve()
        }
        offCancel = registerCancel(() => finish(kbGoalReadError('aborted')))
        offError = listen(el, 'error', () => finish(kbGoalReadError('failed')))
        const timeoutMs = deadline ? Math.max(0, deadline - kbGoalReadNow()) : KBGOALREAD_START_MS
        timerId = later(() => finish(kbGoalReadError('timeout')), timeoutMs)
        let played
        try { played = el.play() } catch (e) { finish(kbGoalReadMapMediaError(e)); return }
        if (played && typeof played.then === 'function') {
          played.then(() => finish(), (err) => {
            const name = err && err.name
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') finish(kbGoalReadError('denied'))
            else if (err && KBGOALREAD_CODES.has(err.code)) finish(err)
            else finish(kbGoalReadError('failed'))
          })
        } else {
          offPlaying = listen(el, 'playing', () => finish())
        }
      })

      const runImages = async () => {
        if (typeof createImageBitmap !== 'function') throw kbGoalReadError('unsupported')
        if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') throw kbGoalReadError('unsupported')
        const canvas = document.createElement('canvas')
        if (!canvas) throw kbGoalReadError('unsupported')
        canvas.width = 32
        canvas.height = 18
        const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d', { willReadFrequently: true }) : null
        if (!ctx) throw kbGoalReadError('unsupported')
        let previous = null
        let best = null
        let count = 0
        const frames = includeSample === true ? [] : null
        if (frames) sampleCanvas = document.createElement('canvas')
        for (const file of list) {
          let bitmap
          try {
            bitmap = await createImageBitmap(file)
          } catch (e) {
            if (e && e.name === 'AbortError') throw kbGoalReadError('aborted')
            throw kbGoalReadError('failed')
          }
          bitmaps.push(bitmap)
          if (disposed || (sig && sig.aborted)) { releaseBitmap(bitmap); throw kbGoalReadError('aborted') }
          if (!bitmap || !(bitmap.width > 0) || !(bitmap.height > 0)) { releaseBitmap(bitmap); throw kbGoalReadError('failed') }
          try {
            ctx.clearRect(0, 0, 32, 18)
            ctx.drawImage(bitmap, 0, 0, 32, 18)
            const image = ctx.getImageData(0, 0, 32, 18)
            const result = kbGoalVisualMetric(image.data, previous)
            previous = result.next
            if (frames) {
              kbGoalReadFrame(sampleCanvas, bitmap)
              frames.push(kbGoalReadJpeg(sampleCanvas))
            }
            if (result.value !== null && count < KBGOALREAD_MAX_COUNT) {
              count++
              if (best === null || result.value > best) best = result.value
            }
          } catch (e) {
            releaseBitmap(bitmap)
            if (e && typeof e.code === 'string' && KBGOALREAD_CODES.has(e.code)) throw e
            throw kbGoalReadError('failed')
          }
          releaseBitmap(bitmap)
        }
        if (count < 1 || best === null) throw kbGoalReadError('no-data')
        return frames ? { value: best, count, sample: { frames } } : { value: best, count }
      }

      const runVisual = async (file) => {
        if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') throw kbGoalReadError('unsupported')
        const el = document.createElement('video')
        if (!el) throw kbGoalReadError('unsupported')
        videoEl = el
        el.muted = true
        el.defaultMuted = true
        el.playsInline = true
        el.preload = 'auto'
        if (typeof el.setAttribute === 'function') {
          try { el.setAttribute('muted', ''); el.setAttribute('playsinline', ''); el.setAttribute('preload', 'auto') } catch (e) {}
        }
        if (el.style) el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none'
        const canvas = document.createElement('canvas')
        if (!canvas) throw kbGoalReadError('unsupported')
        canvas.width = 32
        canvas.height = 18
        const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d', { willReadFrequently: true }) : null
        if (!ctx) throw kbGoalReadError('unsupported')
        let clipEnded = false
        let onClipEnd = null
        if (file) {
          if (typeof URL === 'undefined' || !URL || typeof URL.createObjectURL !== 'function' || typeof URL.revokeObjectURL !== 'function') throw kbGoalReadError('unsupported')
          if (typeof el.canPlayType !== 'function' || el.canPlayType(fileMime) === '') throw kbGoalReadError('invalid-input')
          try { objectUrl = URL.createObjectURL(file) } catch (e) { throw kbGoalReadError('failed') }
          el.src = objectUrl
          listen(el, 'ended', () => { clipEnded = true; if (onClipEnd) onClipEnd() })
        } else {
          const stream = activeStream
          const tracks = stream && typeof stream.getTracks === 'function' ? stream.getTracks() : []
          const videoTracks = stream && typeof stream.getVideoTracks === 'function' ? stream.getVideoTracks() : tracks
          if (!videoTracks || videoTracks.length === 0) throw kbGoalReadError('no-data')
          for (const track of tracks) {
            if (track && track.readyState === 'ended') throw kbGoalReadError('ended')
            listen(track, 'ended', () => { if (cancelMain) cancelMain('ended') })
          }
          el.srcObject = stream
        }
        listen(el, 'error', () => { if (cancelMain) cancelMain('failed') })
        if (document.body && typeof document.body.appendChild === 'function') document.body.appendChild(el)
        const deadline = file ? 0 : liveDeadline
        await startMedia(el, deadline)
        if (disposed || (sig && sig.aborted)) throw kbGoalReadError('aborted')
        if (!(Number(el.videoWidth) > 0) || !(Number(el.videoHeight) > 0)) throw kbGoalReadError('failed')
        let previous = null
        let best = null
        let count = 0
        let first = null
        if (includeSample === true) sampleCanvas = document.createElement('canvas')
        const sampleFrame = () => {
          ctx.clearRect(0, 0, 32, 18)
          ctx.drawImage(el, 0, 0, 32, 18)
          const image = ctx.getImageData(0, 0, 32, 18)
          const result = kbGoalVisualMetric(image.data, previous)
          previous = result.next
          if (sampleCanvas) {
            kbGoalReadFrame(sampleCanvas, el)
            if (first === null) first = kbGoalReadJpeg(sampleCanvas)
          }
          if (result.value !== null && count < KBGOALREAD_MAX_COUNT) {
            count++
            if (best === null || result.value > best) best = result.value
          }
        }
        sampleFrame()
        let analysisActive = true
        let resolveAnalysis = null
        let rejectAnalysis = null
        const analysis = new Promise((resolve, reject) => { resolveAnalysis = resolve; rejectAnalysis = reject })
        let offAnalysisCancel = null
        let tickId = null
        let endId = null
        const endAnalysis = (err) => {
          if (!analysisActive) return
          analysisActive = false
          if (tickId !== null) clearEvery(tickId)
          if (endId !== null) clearLater(endId)
          if (offAnalysisCancel) offAnalysisCancel()
          if (err) rejectAnalysis(err); else resolveAnalysis()
        }
        offAnalysisCancel = registerCancel(() => endAnalysis(kbGoalReadError('aborted')))
        onClipEnd = () => {
          if (!analysisActive) return
          try { sampleFrame() } catch (e) { endAnalysis(kbGoalReadError('failed')); return }
          endAnalysis()
        }
        if (clipEnded) onClipEnd()
        const started = deadline ? deadline - KBGOALREAD_ANALYSIS_MS : kbGoalReadNow()
        const tick = () => {
          if (!analysisActive) return
          const now = kbGoalReadNow()
          if (now - started >= KBGOALREAD_ANALYSIS_MS) { endAnalysis(); return }
          try { sampleFrame() } catch (e) { endAnalysis(kbGoalReadError('failed')) }
        }
        tickId = every(tick, KBGOALREAD_SAMPLE_MS)
        endId = later(() => endAnalysis(), deadline ? Math.max(0, deadline - kbGoalReadNow()) : KBGOALREAD_ANALYSIS_MS)
        await analysis
        if (count < 1 || best === null) throw kbGoalReadError('no-data')
        if (sampleCanvas) return { value: best, count, sample: { frames: [first, kbGoalReadJpeg(sampleCanvas)] } }
        return { value: best, count }
      }

      const runAudio = async (file, micApi) => {
        if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') throw kbGoalReadError('unsupported')
        let el = null
        if (file) {
          el = document.createElement('audio')
          if (!el) throw kbGoalReadError('unsupported')
          audioEl = el
          el.preload = 'auto'
          if (el.style) el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none'
          if (typeof el.canPlayType !== 'function' || el.canPlayType(fileMime) === '') throw kbGoalReadError('invalid-input')
          if (typeof URL === 'undefined' || !URL || typeof URL.createObjectURL !== 'function' || typeof URL.revokeObjectURL !== 'function') throw kbGoalReadError('unsupported')
          try { objectUrl = URL.createObjectURL(file) } catch (e) { throw kbGoalReadError('failed') }
          el.src = objectUrl
          listen(el, 'error', () => { if (cancelMain) cancelMain('failed') })
          if (document.body && typeof document.body.appendChild === 'function') document.body.appendChild(el)
        }
        // Chromium only starts an AudioContext while the initiating click is active: create and resume it before any
        // await (a microphone permission prompt lasts longer than the gesture).
        const AudioCtor = (typeof AudioContext !== 'undefined' && AudioContext) ? AudioContext : ((typeof webkitAudioContext !== 'undefined' && webkitAudioContext) ? webkitAudioContext : null)
        if (!AudioCtor) throw kbGoalReadError('unsupported')
        try { audioCtx = new AudioCtor() } catch (e) { throw kbGoalReadMapMediaError(e) }
        const ctx = audioCtx
        if (!ctx || (typeof ctx.createScriptProcessor !== 'function' && typeof ctx.createJavaScriptNode !== 'function')) throw kbGoalReadError('unsupported')
        let resumePromise = null
        let resumeFailure = null
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          try { resumePromise = ctx.resume() } catch (e) { throw kbGoalReadMapMediaError(e) }
          if (resumePromise && typeof resumePromise.then === 'function') {
            // Attach the rejection handler in the same turn as resume(): while a permission prompt is open, a refused
            // resume must never become an unhandled rejection.
            resumePromise.catch((e) => {
              resumeFailure = kbGoalReadMapMediaError(e)
              if (cancelMain) cancelMain(resumeFailure.code)
            })
          }
        }
        let stream = null
        if (!file) {
          if (typeof micApi.getUserMedia !== 'function') throw kbGoalReadError('unsupported')
          stream = await obtainStream(() => micApi.getUserMedia({ audio: true, video: false }))
          if (disposed || (sig && sig.aborted)) throw kbGoalReadError('aborted')
          const audioTracks = stream && typeof stream.getAudioTracks === 'function' ? stream.getAudioTracks() : []
          if (!audioTracks || audioTracks.length === 0) throw kbGoalReadError('no-data')
          const tracks = typeof stream.getTracks === 'function' ? stream.getTracks() : []
          for (const track of tracks) {
            if (track && track.readyState === 'ended') throw kbGoalReadError('ended')
            listen(track, 'ended', () => { if (cancelMain) cancelMain('ended') })
          }
        }
        if (resumeFailure) throw resumeFailure
        if (disposed || (sig && sig.aborted)) throw kbGoalReadError('aborted')
        let proc = null
        let gain = null
        let source = null
        try {
          const makeProc = typeof ctx.createScriptProcessor === 'function' ? ctx.createScriptProcessor : ctx.createJavaScriptNode
          proc = makeProc.call(ctx, 1024, 1, 1)
          if (!proc) throw kbGoalReadError('unsupported')
          if (typeof ctx.createGain === 'function') {
            gain = ctx.createGain()
            if (gain && gain.gain) gain.gain.value = 0
          }
          if (file) {
            if (typeof ctx.createMediaElementSource !== 'function') throw kbGoalReadError('unsupported')
            source = ctx.createMediaElementSource(el)
          } else {
            if (typeof ctx.createMediaStreamSource !== 'function') throw kbGoalReadError('unsupported')
            source = ctx.createMediaStreamSource(stream)
          }
          if (!source || typeof source.connect !== 'function') throw kbGoalReadError('unsupported')
          source.connect(proc)
          if (gain) {
            proc.connect(gain)
            if (typeof gain.connect === 'function') gain.connect(ctx.destination)
          } else {
            proc.connect(ctx.destination)
          }
        } catch (e) {
          if (e && typeof e.code === 'string' && KBGOALREAD_CODES.has(e.code)) throw e
          throw kbGoalReadError('failed')
        }
        sourceNode = source
        procNode = proc
        gainNode = gain
        // local file: playback starts the 5 s analysis clock; live mic: its clock started when the stream arrived
        if (el) await startMedia(el, 0)
        if (disposed || (sig && sig.aborted)) throw kbGoalReadError('aborted')
        if (!liveDeadline) liveDeadline = kbGoalReadNow() + KBGOALREAD_ANALYSIS_MS
        const rate = Number(ctx.sampleRate) > 0 ? ctx.sampleRate : 48000
        const windowLength = Math.max(1, Math.round(rate * KBGOALREAD_AUDIO_WINDOW_MS / 1000))
        // A local file knows its duration: no window is counted past it, so buffers drained after 'ended' cannot add
        // silent windows. Live microphones have no known duration and only use the 5 s clock.
        const windowCap = file && Number.isFinite(el.duration) && el.duration > 0
          ? Math.max(1, Math.min(KBGOALREAD_MAX_COUNT, Math.ceil((el.duration * rate) / windowLength)))
          : KBGOALREAD_MAX_COUNT
        const buffer = new Float32Array(windowLength)
        if (includeSample === true) pcm = kbGoalReadPcm(rate)
        let filled = 0
        let best = null
        let count = 0
        let analysisActive = true
        let resolveAnalysis = null
        let rejectAnalysis = null
        const analysis = new Promise((resolve, reject) => { resolveAnalysis = resolve; rejectAnalysis = reject })
        let offAnalysisCancel = null
        let stopTimer = null
        let drainTimer = null
        const flushWindow = () => {
          if (filled === 0) return
          const segment = filled === windowLength ? buffer : buffer.slice(0, filled)
          const value = kbGoalAudioMetric(segment)
          if (pcm) pcm.append(segment)
          if (count < windowCap) {
            count++
            if (best === null || value > best) best = value
          }
          filled = 0
        }
        const endAnalysis = (err) => {
          if (!analysisActive) return
          analysisActive = false
          if (stopTimer !== null) clearLater(stopTimer)
          if (drainTimer !== null) clearLater(drainTimer)
          if (offAnalysisCancel) offAnalysisCancel()
          if (proc) proc.onaudioprocess = null
          let failure = err || null
          if (!failure) {
            try { flushWindow() } catch (e) { failure = kbGoalReadError('failed') }
          }
          if (failure) { rejectAnalysis(failure); return }
          if (count < 1 || best === null) { rejectAnalysis(kbGoalReadError('no-data')); return }
          resolveAnalysis()
        }
        offAnalysisCancel = registerCancel(() => endAnalysis(kbGoalReadError('aborted')))
        const started = liveDeadline - KBGOALREAD_ANALYSIS_MS
        proc.onaudioprocess = (event) => {
          if (!analysisActive || !event) return
          let input = null
          try { input = event.inputBuffer } catch (e) { input = null }
          if (!input || typeof input.getChannelData !== 'function') return
          let data = null
          try { data = input.getChannelData(0) } catch (e) { data = null }
          if (!data || !data.length) return
          let offset = 0
          while (offset < data.length) {
            if (kbGoalReadNow() - started >= KBGOALREAD_ANALYSIS_MS) { endAnalysis(); return }
            const take = Math.min(windowLength - filled, data.length - offset)
            for (let j = 0; j < take; j++) buffer[filled + j] = data[offset + j]
            filled += take
            offset += take
            if (filled === windowLength) {
              try { flushWindow() } catch (e) { endAnalysis(kbGoalReadError('failed')); return }
              if (count >= windowCap) { endAnalysis(); return }
            }
          }
        }
        stopTimer = later(() => endAnalysis(), Math.max(0, liveDeadline - kbGoalReadNow()))
        if (el) {
          listen(el, 'ended', () => {
            if (!analysisActive || drainTimer !== null) return
            // Chromium can deliver the last audio callbacks just after the element's ended event: let them drain,
            // capped by the 5 s timer that stays armed.
            drainTimer = later(() => { drainTimer = null; endAnalysis() }, 250)
          })
        }
        await analysis
        if (count < 1 || best === null) throw kbGoalReadError('no-data')
        if (pcm) return { value: best, count, sample: { pcm: pcm.encode(el ? el.duration : undefined) } }
        return { value: best, count }
      }

      const run = async () => {
        if (kind === 'images') return runImages()
        if (kind === 'camera' || kind === 'mic' || kind === 'screen') {
          if (typeof navigator === 'undefined' || !navigator || !navigator.mediaDevices) throw kbGoalReadError('unsupported')
          const mediaApi = navigator.mediaDevices
          if (kind === 'mic') return runAudio(null, mediaApi)
          if (kind === 'screen') {
            if (typeof mediaApi.getDisplayMedia !== 'function') throw kbGoalReadError('unsupported')
            await obtainStream(() => mediaApi.getDisplayMedia({ video: true, audio: false }))
            if (disposed) throw kbGoalReadError('aborted')
            return runVisual(null)
          }
          if (typeof mediaApi.getUserMedia !== 'function') throw kbGoalReadError('unsupported')
          await obtainStream(() => mediaApi.getUserMedia({ video: true, audio: false }))
          if (disposed) throw kbGoalReadError('aborted')
          return runVisual(null)
        }
        if (kind === 'audio') return runAudio(list[0], null)
        return runVisual(list[0])
      }

      const work = run().catch((err) => {
        if (err && typeof err.code === 'string' && KBGOALREAD_CODES.has(err.code)) throw err
        throw kbGoalReadError('failed')
      })
      try {
        return await new Promise((resolve, reject) => {
          let settled = false
          let offAbort = null
          const settle = (fn, value) => {
            if (settled) return
            settled = true
            if (offAbort) { try { offAbort() } catch (e) {}; offAbort = null }
            fireCancel()
            fn(value)
          }
          cancelMain = (code) => settle(reject, kbGoalReadError(typeof code === 'string' && KBGOALREAD_CODES.has(code) ? code : 'failed'))
          if (sig) {
            const onAbort = () => settle(reject, kbGoalReadError('aborted'))
            sig.addEventListener('abort', onAbort)
            offAbort = () => sig.removeEventListener('abort', onAbort)
            if (sig.aborted) onAbort()
          }
          work.then((value) => settle(resolve, value), (err) => settle(reject, err))
        })
      } finally {
        disposed = true
        fireCancel()
        cleanup()
      }
    }
