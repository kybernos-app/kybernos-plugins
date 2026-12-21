    // ── Goal follow stream
    // One click, one grant. Only an explicit opt-in enables the transient evidence slot.
    const kbGoalFollowStream = async (options) => {
      const { input, seconds, signal, onReading, confirmed } = options || {}
      if (confirmed !== true) throw kbGoalReadError('denied')
      if (!['camera', 'screen', 'mic'].includes(input) || ![15, 30, 60].includes(seconds) ||
          typeof onReading !== 'function' || typeof signal?.aborted !== 'boolean' ||
          typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function' ||
          typeof window === 'undefined' || typeof document === 'undefined' || typeof navigator === 'undefined') {
        throw kbGoalReadError('unsupported')
      }
      const cancelled = () => signal.aborted || document.hidden || document.visibilityState !== 'visible'
      if (cancelled()) throw kbGoalReadError('aborted')
      const mic = input === 'mic'
      const evidence = options.includeSample === true && typeof options.onSample === 'function' &&
        Number.isFinite(options.threshold) && ['any', 'sustained', 'recovery'].includes(options.policy)
      const devices = navigator.mediaDevices
      const method = input === 'screen' ? 'getDisplayMedia' : 'getUserMedia'
      if (typeof devices?.[method] !== 'function') throw kbGoalReadError('unsupported')

      return new Promise((resolve, reject) => {
        let done = false, delivered = false, count = 0, filled = 0, peak = -Infinity
        let stream, video, canvas, previous, audio, source, processor, samples
        let armed = evidence, reference, frames, pcm, previousHit = false, windowIndex = 0
        const clearEvidence = () => {
          armed = false; frames = null; pcm?.clear(); pcm = null
          if (reference) reference.width = reference.height = 0
          reference = null
        }
        let permissionTimer, startupTimer, deadlineTimer, windowTimer, frameTimer, deadline
        const listeners = []
        const listen = (target, event, fn) => {
          target.addEventListener(event, fn)
          listeners.push(() => target.removeEventListener(event, fn))
        }
        const safely = fn => { try { fn() } catch {} }
        const stop = media => safely(() => {
          for (const track of media.getTracks()) safely(() => track.stop())
        })
        const add = value => {
          if (!Number.isFinite(value) || count >= KBGOALREAD_MAX_COUNT) return
          peak = Math.max(peak, value)
          count++
        }
        const publish = () => {
          windowIndex++
          // A partial RMS block must not attribute an earlier sound to the next excerpt.
          filled = 0
          if (armed) {
            const hit = count > 0 && peak >= options.threshold
            if (hit && (options.policy !== 'sustained' || previousHit)) {
              // Keep one candidate only. A recovery still requires a final low window.
              safely(() => {
                const sample = mic ? { pcm: pcm.encode(5) } : frames && { frames }
                if (sample) options.onSample(sample, windowIndex)
              })
              clearEvidence()
            } else {
              previousHit = hit; frames = null; pcm?.clear()
            }
          }
          if (!count) return
          const reading = { value: peak, count }
          count = 0
          peak = -Infinity
          delivered = true
          onReading(reading)
        }
        const finish = code => {
          if (done) return
          done = true
          for (const timer of [permissionTimer, startupTimer, deadlineTimer]) clearTimeout(timer)
          clearInterval(windowTimer)
          clearInterval(frameTimer)
          for (const off of listeners.splice(0)) safely(off)
          if (stream) stop(stream)
          if (video) {
            safely(() => video.pause())
            safely(() => { video.srcObject = null })
          }
          if (canvas) safely(() => { canvas.width = canvas.height = 0 })
          previous?.fill(0)
          samples?.fill(0)
          if (processor) safely(() => { processor.onaudioprocess = null })
          for (const node of [source, processor]) if (node) safely(() => node.disconnect())
          if (audio) safely(() => Promise.resolve(audio.close()).catch(() => {}))
          // Stop the tracks before invoking the last synchronous consumer.
          if (!code && cancelled()) code = 'aborted'
          if (!code) {
            try { publish() } catch { code = 'failed' }
            if (!delivered) code = 'no-data'
          }
          clearEvidence()
          if (code) reject(kbGoalReadError(code))
          else resolve()
        }
        const fail = err => finish(kbGoalReadMapMediaError(err).code === 'denied' ? 'denied' : 'failed')
        const abort = () => finish('aborted')
        const ended = () => finish('ended')
        const timeout = () => finish('timeout')
        const run = fn => {
          if (done) return
          if (cancelled()) return abort()
          if (kbGoalReadNow() >= deadline) return finish()
          try { fn() } catch { finish('failed') }
        }
        const startVideo = () => {
          canvas = document.createElement('canvas')
          canvas.width = KBGOALVIS_WIDTH
          canvas.height = KBGOALVIS_HEIGHT
          const ctx = canvas.getContext('2d', { willReadFrequently: true })
          if (!ctx) return finish('unsupported')
          video = document.createElement('video')
          video.muted = video.playsInline = true
          listen(video, 'error', () => finish('failed'))
          listen(video, 'ended', ended)
          video.srcObject = stream
          const frame = () => run(() => {
            if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
            const result = kbGoalVisualMetric(image.data, previous)
            previous = result.next // Keep the baseline even when the peak resets.
            if (armed && !frames) {
              try {
                // Compare the actual adjacent frames, including a change across a window boundary.
                if (reference && result.value >= options.threshold && (options.policy !== 'sustained' || previousHit)) {
                  const before = kbGoalReadJpeg(reference)
                  kbGoalReadFrame(reference, video)
                  frames = [before, kbGoalReadJpeg(reference)]
                } else {
                  reference ??= document.createElement('canvas')
                  kbGoalReadFrame(reference, video)
                }
              } catch { clearEvidence() }
            }
            add(result.value)
          })
          Promise.resolve(video.play()).then(() => run(() => {
            clearTimeout(startupTimer)
            frameTimer = setInterval(frame, KBGOALREAD_SAMPLE_MS)
            frame()
          }), fail)
        }
        const startAudio = () => {
          // Mono input only. The processor's output buffer stays silent.
          samples = new Float32Array(Math.max(1, Math.round(audio.sampleRate * KBGOALREAD_AUDIO_WINDOW_MS / 1000)))
          if (armed) {
            try { pcm = kbGoalReadPcm(audio.sampleRate) } catch { clearEvidence() }
          }
          source = audio.createMediaStreamSource(stream)
          processor = audio.createScriptProcessor(1024, 1, 1)
          processor.onaudioprocess = event => run(() => {
            const data = event.inputBuffer.getChannelData(0)
            if (armed) {
              try { pcm.append(data) } catch { clearEvidence() }
            }
            for (let i = 0; i < data.length; i++) {
              samples[filled++] = data[i]
              if (filled === samples.length) {
                add(kbGoalAudioMetric(samples))
                filled = 0
              }
            }
          })
          source.connect(processor)
          processor.connect(audio.destination)
          clearTimeout(startupTimer)
        }
        try {
          listen(signal, 'abort', abort)
          listen(window, 'pagehide', abort)
          listen(document, 'visibilitychange', () => { if (cancelled()) abort() })
          let resumed
          if (mic) {
            const Audio = window.AudioContext || window.webkitAudioContext
            if (!Audio) return finish('unsupported')
            audio = new Audio()
            if (!audio.createScriptProcessor || !audio.createMediaStreamSource) return finish('unsupported')
            // Resume within the gesture, not after the permission dialog.
            if (audio.state === 'suspended') resumed = Promise.resolve(audio.resume()).catch(fail)
          }
          permissionTimer = setTimeout(timeout, 30000)
          const request = devices[method]({ audio: mic, video: !mic })
          Promise.resolve(request).then(media => {
            if (done) return stop(media)
            stream = media
            clearTimeout(permissionTimer)
            deadline = kbGoalReadNow() + seconds * 1000
            deadlineTimer = setTimeout(() => finish(), seconds * 1000)
            startupTimer = setTimeout(timeout, KBGOALREAD_START_MS)
            windowTimer = setInterval(() => run(publish), KBGOALREAD_ANALYSIS_MS)
            if (cancelled()) return abort()
            const tracks = stream.getTracks()
            if (!tracks.length || tracks.some(track => track.kind !== (mic ? 'audio' : 'video'))) return finish('no-data')
            for (const track of tracks) {
              if (track.readyState === 'ended') return ended()
              listen(track, 'ended', ended)
            }
            listen(stream, 'inactive', ended)
            if (mic) return Promise.resolve(resumed).then(() => run(startAudio))
            startVideo()
          }).catch(fail)
        } catch (err) { fail(err) }
      })
    }
