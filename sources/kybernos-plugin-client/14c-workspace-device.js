    // ── Workspace device request
    // One-shot device capture asked by Kaby from this workspace chat (host: workspace-device.mjs, routes /kybernos/workspace-device/*).
    // The card lives above the message box of the requesting chat only. Hidden tabs, other chats and the paired-phone link cannot claim it or
    // answer it. Allow is the person's real click: the browser opens its own screen/microphone prompt; ONE frame or about 5 s of audio is taken,
    // then the capture stops and its tracks are released. The file goes only to this chat's working folder under device/, through a
    // same-origin loopback POST to this computer's DSH host (never an external service, not presented as end-to-end encrypted).
    const KBD_BASE = '/kybernos/workspace-device'
    const KBD_CSS = `
.kbwd-dock{position:relative;width:calc(100% - 32px);max-width:var(--dsh-chat-content-max-width,760px);margin:0 auto 8px;box-sizing:border-box;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2,#d9d9de);border-radius:14px;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16161A);display:flex;flex-direction:column;gap:10px;font-size:13px;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,.08)}
.kbwd-head{display:flex;align-items:flex-start;gap:10px}
.kbwd-badge{flex:none;width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 14%,transparent);color:var(--dsw-alias-brand-primary,#4f46e5)}
.kbwd-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.kbwd-title{margin:0;font-size:13.5px;font-weight:600;line-height:1.35}
.kbwd-sub{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary,#666);line-height:1.45}
.kbwd-dest{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary,#666)}
.kbwd-path{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;padding:2px 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,#e6e6ea);background:var(--dsw-alias-bg-layer-1,#f6f6f8);color:var(--dsw-alias-label-primary,#16161A);overflow-wrap:anywhere}
.kbwd-purpose{margin:0;padding:7px 9px;border-left:2px solid var(--dsw-alias-border-l2,#d9d9de);font-size:12.5px;color:var(--dsw-alias-label-primary,#16161A);overflow-wrap:anywhere}
.kbwd-purpose span{color:var(--dsw-alias-label-secondary,#666)}
.kbwd-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbwd-fine{flex:1;min-width:150px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#666);line-height:1.4}
.kbwd-count{font-size:11.5px;color:var(--dsw-alias-label-secondary,#666);font-variant-numeric:tabular-nums;white-space:nowrap}
.kbwd-acts{display:flex;gap:8px;flex:none}
.kbwd-act{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2,#d9d9de);background:transparent;color:var(--dsw-alias-label-primary,#16161A);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.kbwd-act:hover{border-color:var(--dsw-alias-border-l1,#b9b9c2)}
.kbwd-act.pri{border-color:var(--dsw-alias-brand-primary,#4f46e5);background:var(--dsw-alias-brand-primary,#4f46e5);color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbwd-act:disabled{opacity:.5;cursor:default}
.kbwd-progress{margin:0;padding:8px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,#e6e6ea);background:var(--dsw-alias-bg-layer-1,#f6f6f8);font-size:12.5px;color:var(--dsw-alias-label-primary,#16161A);line-height:1.45}
.kbwd-notice{padding:8px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,#e6e6ea);font-size:12.5px;line-height:1.45;overflow-wrap:anywhere}
.kbwd-notice[data-tone="ok"]{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 40%,var(--dsw-alias-border-l1,#e6e6ea));background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4f46e5) 8%,transparent)}
.kbwd-notice[data-tone="err"]{border-color:var(--dsw-alias-state-error-primary,#d93025);color:var(--dsw-alias-state-error-primary,#d93025)}
.kbwd-notice[data-tone="muted"]{color:var(--dsw-alias-label-secondary,#666)}
.kbwd-solo{flex-direction:row;align-items:center;gap:10px}
.kbwd-solo .kbwd-notice{flex:1;min-width:0}
.kbwd-x{flex:none;width:26px;height:26px;border-radius:8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#666);font-size:16px;line-height:1;cursor:pointer}
.kbwd-x:hover{background:var(--dsw-alias-bg-layer-1,#f6f6f8)}
@media (max-width:600px){.kbwd-dock{width:calc(100% - 16px);padding:10px 12px}.kbwd-foot{gap:8px}.kbwd-acts{width:100%}.kbwd-act{flex:1;height:40px}}
`
    const kbdMakeClientId = () => {
      try {
        if (typeof crypto !== 'undefined' && crypto !== null && typeof crypto.randomUUID === 'function') return 'c-' + crypto.randomUUID()
      } catch (e) { /* fallback below */ }
      let s = 'c-'
      for (let i = 0; i < 24; i += 1) s += 'abcdef0123456789'[Math.floor(Math.random() * 16)]
      return s
    }
    const kbdPost = (action, body, opts) => {
      const extra = opts !== null && opts !== undefined && typeof opts === 'object' ? opts : {}
      try {
        return fetch(KBD_BASE + '/' + action, {
          method: 'POST',
          credentials: 'same-origin',
          keepalive: extra.keepalive === true,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body)
        }).then((r) => r.json().catch(() => null)).catch(() => null)
      } catch (e) { return Promise.resolve(null) }
    }
    const kbdStopStream = (stream) => {
      if (stream === null || stream === undefined) return
      try {
        const tracks = stream.getTracks()
        for (const t of tracks) { try { t.stop() } catch (e) { /* already stopped */ } }
      } catch (e) { /* not a stream */ }
    }
    // Called directly inside the Allow click handler so the native browser prompt keeps the user gesture.
    const kbdStartScreen = () => {
      try {
        const md = (typeof navigator !== 'undefined' && navigator !== null) ? navigator.mediaDevices : null
        if (md === null || md === undefined || typeof md.getDisplayMedia !== 'function') return Promise.reject(new Error('no-display-api'))
        return md.getDisplayMedia({ video: true, audio: false })
      } catch (e) { return Promise.reject(e) }
    }
    const kbdStartMic = () => {
      try {
        const md = (typeof navigator !== 'undefined' && navigator !== null) ? navigator.mediaDevices : null
        if (md === null || md === undefined || typeof md.getUserMedia !== 'function') return Promise.reject(new Error('no-mic-api'))
        return md.getUserMedia({ audio: true, video: false })
      } catch (e) { return Promise.reject(e) }
    }
    // One PNG frame from the stream the person chose in the browser picker; every track is stopped before resolving or rejecting.
    const kbdCaptureFrame = (stream) => new Promise((resolve, reject) => {
      let done = false
      let started = false
      let timer = null
      const video = document.createElement('video')
      const cleanup = () => {
        if (timer !== null) { clearTimeout(timer); timer = null }
        try { video.pause() } catch (e) { /* not playing */ }
        try { video.srcObject = null } catch (e) { /* already gone */ }
        kbdStopStream(stream)
      }
      const fail = (err) => {
        if (done) return
        done = true
        cleanup()
        reject(err instanceof Error ? err : new Error('capture'))
      }
      const grab = () => {
        if (done) return
        const w0 = Number(video.videoWidth) || 0
        const h0 = Number(video.videoHeight) || 0
        if (w0 <= 0 || h0 <= 0) { fail(new Error('empty-frame')); return }
        try {
          const max = 2560
          const scale = Math.min(1, max / Math.max(w0, h0))
          const w = Math.max(1, Math.round(w0 * scale))
          const h = Math.max(1, Math.round(h0 * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const g = canvas.getContext('2d')
          if (g === null || g === undefined || typeof g.drawImage !== 'function') { fail(new Error('no-canvas')); return }
          g.drawImage(video, 0, 0, w, h)
          canvas.toBlob((blob) => {
            if (done) return
            if (blob === null || blob === undefined || blob.size === 0) { fail(new Error('no-blob')); return }
            done = true
            cleanup()
            resolve(blob)
          }, 'image/png')
        } catch (e) { fail(e) }
      }
      const ready = () => {
        if (done || started) return
        started = true
        try {
          const p = video.play()
          if (p !== undefined && p !== null && typeof p.then === 'function') {
            p.then(() => { if (done) return; setTimeout(grab, 80) }, () => { if (done) return; setTimeout(grab, 120) })
          } else { setTimeout(grab, 80) }
        } catch (e) { setTimeout(grab, 80) }
      }
      video.onloadedmetadata = ready
      video.onerror = () => fail(new Error('screen-element'))
      timer = setTimeout(() => fail(new Error('screen-timeout')), 5000)
      video.muted = true
      video.playsInline = true
      try { video.setAttribute('playsinline', '') } catch (e) { /* older element */ }
      try { video.srcObject = stream } catch (e) { fail(e); return }
      if (video.readyState >= 2) ready()
    })
    // Mono float chunks at srcRate -> 16 kHz 16-bit PCM WAV.
    const kbdWavFromMono = (mono, srcRate, dstRate) => {
      const rate = typeof dstRate === 'number' && dstRate > 0 ? dstRate : 16000
      const sr = (typeof srcRate === 'number' && srcRate > 0) ? srcRate : rate
      const frames = mono.length
      const outLen = Math.max(1, Math.round(frames * rate / sr))
      const bytes = new ArrayBuffer(44 + outLen * 2)
      const view = new DataView(bytes)
      const wstr = (off, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i)) }
      wstr(0, 'RIFF'); view.setUint32(4, 36 + outLen * 2, true); wstr(8, 'WAVE'); wstr(12, 'fmt ')
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
      view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true)
      wstr(36, 'data'); view.setUint32(40, outLen * 2, true)
      for (let i = 0; i < outLen; i += 1) {
        const at = i * sr / rate
        const i0 = Math.floor(at)
        const i1 = Math.min(frames - 1, i0 + 1)
        const f = at - i0
        const v = Math.max(-1, Math.min(1, mono[i0] * (1 - f) + mono[i1] * f))
        view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true)
      }
      return bytes
    }
    // About 5 s of microphone audio; stops itself by sample count (and releases the microphone in every path).
    const kbdMicRecord = (stream) => new Promise((resolve, reject) => {
      const AC = (typeof window !== 'undefined') ? (window.AudioContext || window.webkitAudioContext) : null
      if (typeof AC !== 'function') { kbdStopStream(stream); reject(new Error('no-audio-context')); return }
      let ac = null
      let proc = null
      let src = null
      let mute = null
      let timer = null
      let done = false
      const chunks = []
      let totalFrames = 0
      let rate = 16000
      const finish = (err) => {
        if (done) return
        done = true
        if (timer !== null) { clearTimeout(timer); timer = null }
        try { if (proc !== null) { proc.onaudioprocess = null; proc.disconnect() } } catch (e) { /* disconnected */ }
        try { if (mute !== null) mute.disconnect() } catch (e) { /* disconnected */ }
        try { if (src !== null) src.disconnect() } catch (e) { /* disconnected */ }
        try { if (ac !== null && typeof ac.close === 'function') { const c = ac.close(); if (c !== undefined && c !== null && typeof c.catch === 'function') c.catch(() => {}) } } catch (e) { /* closed */ }
        kbdStopStream(stream)
        if (err !== null && err !== undefined) { reject(err); return }
        try {
          if (chunks.length === 0 || totalFrames < Math.round(rate * 0.2)) { reject(new Error('too-short')); return }
          const merged = new Float32Array(totalFrames)
          let at = 0
          for (const c of chunks) { merged.set(c, at); at += c.length }
          const wav = kbdWavFromMono(merged, rate, 16000)
          if (wav.byteLength <= 44) { reject(new Error('empty-wav')); return }
          resolve(new Blob([wav], { type: 'audio/wav' }))
        } catch (e) { reject(e) }
      }
      try {
        ac = new AC()
        rate = (typeof ac.sampleRate === 'number' && ac.sampleRate > 0) ? ac.sampleRate : 16000
        src = ac.createMediaStreamSource(stream)
        if (typeof ac.createScriptProcessor !== 'function') { finish(new Error('no-script-processor')); return }
        proc = ac.createScriptProcessor(4096, 1, 1)
        mute = ac.createGain()
        mute.gain.value = 0
        const limit = Math.max(1, Math.round(rate * 5))
        proc.onaudioprocess = (e) => {
          if (done) return
          const ch = e.inputBuffer.getChannelData(0)
          const copy = new Float32Array(ch.length)
          copy.set(ch)
          chunks.push(copy)
          totalFrames += ch.length
          if (totalFrames >= limit) finish(null)
        }
        src.connect(proc)
        proc.connect(mute)
        mute.connect(ac.destination)
        if (typeof ac.resume === 'function' && ac.state !== 'running') {
          try { const p = ac.resume(); if (p !== undefined && p !== null && typeof p.catch === 'function') p.catch(() => {}) } catch (e) { /* the next click allows it */ }
        }
        try {
          const tracks = stream.getAudioTracks()
          for (const t of tracks) { try { t.addEventListener('ended', () => finish(null), { once: true }) } catch (e) { /* no ended event */ } }
        } catch (e) { /* no tracks list */ }
        timer = setTimeout(() => finish(null), 6500)
      } catch (e) {
        finish(e instanceof Error ? e : new Error('mic-failed'))
      }
    })
    const kbdIcon = (kind) => {
      if (kind === 'mic') {
        return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, [
          h('rect', { key: 'a', x: 9, y: 2, width: 6, height: 12, rx: 3 }), h('path', { key: 'b', d: 'M5 10v2a7 7 0 0 0 14 0v-2M12 19v3' })])
      }
      if (kind === 'phone') {
        return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, [
          h('rect', { key: 'a', x: 6, y: 2, width: 12, height: 20, rx: 2.5 }), h('path', { key: 'b', d: 'M11 18h2' })])
      }
      return h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, [
        h('rect', { key: 'a', x: 3, y: 4, width: 18, height: 12, rx: 2 }), h('path', { key: 'b', d: 'M8 20h8M12 16v4' })])
    }
    const kbdKindCopy = (kind) => {
      if (kind === 'mic') {
        return {
          title: kbe('Allow a 5-second microphone recording?', 'Autoriser un enregistrement micro de 5 secondes ?'),
          sub: kbe('The browser will ask for your microphone. Recording stops by itself after about 5 seconds and releases the microphone. Nothing runs in the background.', 'Le navigateur te demandera ton micro. L’enregistrement s’arrête seul après environ 5 secondes et libère le micro. Rien ne tourne en arrière-plan.'),
          fine: kbe('One-shot · auto-stop · microphone released', 'Une seule fois · arrêt automatique · micro libéré')
        }
      }
      if (kind === 'phone') {
        return {
          title: kbe('Allow one screenshot of the selected phone?', 'Autoriser une capture d’écran du téléphone sélectionné ?'),
          sub: kbe('ONE screenshot of the Android USB phone currently selected in Settings › Android USB. No tap, swipe, typing, shell command or other phone action is run.', 'UNE capture d’écran du téléphone Android USB actuellement sélectionné dans Réglages › Android USB. Aucun toucher, glissement, texte, commande shell ni autre action sur le téléphone n’est exécuté.'),
          fine: kbe('One-shot · one screenshot · no USB command', 'Une seule fois · une capture · aucune commande USB')
        }
      }
      return {
        title: kbe('Allow one screenshot?', 'Autoriser une capture d’écran ?'),
        sub: kbe('The browser will ask you to choose a screen, window or tab. ONE frame is taken, then capture stops and no stream stays open.', 'Le navigateur te demandera de choisir un écran, une fenêtre ou un onglet. UNE seule image est prise, puis la capture s’arrête et aucun flux ne reste ouvert.'),
        fine: kbe('One-shot · auto-stop · no background capture', 'Une seule fois · arrêt automatique · aucune capture en arrière-plan')
      }
    }
    const kbdProgressText = (kind) => kind === 'screen'
      ? kbe('Choose a screen, window or tab in the browser box. One frame is taken, then capture stops.', 'Choisis un écran, une fenêtre ou un onglet dans la fenêtre du navigateur. Une seule image est prise, puis la capture s’arrête.')
      : (kind === 'mic'
        ? kbe('Recording… up to 5 seconds. It stops by itself and releases the microphone.', 'Enregistrement… 5 secondes au plus. Il s’arrête seul et libère le micro.')
        : kbe('Taking one screenshot of the selected phone…', 'Capture d’une seule image du téléphone sélectionné…'))
    const KbWorkspaceDeviceDock = (props) => {
      const p = props !== null && props !== undefined ? props : {}
      const sid = typeof p.sessionId === 'string' && p.sessionId.length > 0 ? p.sessionId : ((typeof kbSid === 'string' && kbSid.length > 0) ? kbSid : '')
      const [clientId] = React.useState(() => kbdMakeClientId())
      const [req, setReq] = React.useState(null)
      const [phase, setPhase] = React.useState('idle')
      const [note, setNote] = React.useState(null)
      const [, setSecTick] = React.useState(0)
      const ref = React.useRef(null)
      if (ref.current === null) ref.current = { req: null, phase: 'idle', busy: false, stream: null, aborted: false, noteTimer: null, disposed: false }
      const st = ref.current
      const showNote = (n) => {
        if (st.noteTimer !== null) { clearTimeout(st.noteTimer); st.noteTimer = null }
        setNote(n)
        if (n !== null) st.noteTimer = setTimeout(() => { st.noteTimer = null; setNote(null) }, 7000)
      }
      const dropReq = (r) => {
        st.req = null
        setReq(null)
        if (r !== null && r !== undefined) void kbdPost('release', { id: r.id, sessionId: sid, clientId: clientId, claimToken: r.claimToken }, { keepalive: true })
      }
      const abortActive = () => {
        if (st.phase !== 'working' || st.req === null) return
        const cur = st.req
        st.aborted = true
        if (st.stream !== null) { kbdStopStream(st.stream); st.stream = null }
        void kbdPost('cancel', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken, reason: 'cancelled' }, { keepalive: true })
        st.busy = false; st.req = null; st.phase = 'idle'
        setReq(null); setPhase('idle')
        showNote({ tone: 'muted', text: kbe('Capture interrupted.', 'Capture interrompue.') })
      }
      React.useEffect(() => {
        if (sid === '') return undefined
        let dead = false
        let asking = false // never a second question before the answer: on a slow line they piled up (R22-24)
        let turn = 0
        st.disposed = false
        const poll = async () => {
          if (dead || st.busy === true || st.phase === 'working') return
          const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
          if (hidden) { if (st.req !== null) dropReq(st.req); return }
          if (asking) return
          asking = true
          let j = null
          try { j = await kbdPost('claim', { sessionId: sid, clientId: clientId }) } finally { asking = false }
          if (dead || st.busy === true || st.phase === 'working') return
          if (j === null || j === undefined || j.ok !== true || document.visibilityState === 'hidden') { if (st.req !== null) dropReq(st.req); return }
          if (j.pending !== null && j.pending !== undefined) {
            st.req = j.pending
            setReq(j.pending)
          } else if (st.req !== null) {
            st.req = null
            setReq(null)
            showNote({ tone: 'muted', text: kbe('The request is no longer waiting. Nothing was captured.', 'La demande n’attend plus. Rien n’a été capturé.') })
          }
        }
        void poll()
        // A request on screen is held by a lease of 4 seconds: asked again every 2. Otherwise nothing is waiting: every 4 is enough while a chat works, every 20 when none does (only a
        // working chat asks for a capture, and its start is heard).
        const iv = setInterval(() => { turn += 1; if (st.req !== null || turn % (kbBusyState.value === false ? 10 : 2) === 0) void poll() }, 2000)
        const onBusy = () => { void poll() }
        window.addEventListener('kybernos:busy', onBusy)
        const onVis = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            if (st.phase === 'working') abortActive()
            else if (st.req !== null) dropReq(st.req)
          } else { void poll() }
        }
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
        return () => {
          dead = true
          window.removeEventListener('kybernos:busy', onBusy); clearInterval(iv)
          if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
        }
      }, [sid, clientId, st])
      React.useEffect(() => () => {
        st.disposed = true
        st.aborted = true
        if (st.noteTimer !== null) { clearTimeout(st.noteTimer); st.noteTimer = null }
        if (st.stream !== null) { kbdStopStream(st.stream); st.stream = null }
        if (st.req !== null) {
          const old = st.req
          const base = { id: old.id, sessionId: sid, clientId: clientId, claimToken: old.claimToken }
          if (st.phase === 'working') void kbdPost('cancel', Object.assign({}, base, { reason: 'cancelled' }), { keepalive: true })
          else void kbdPost('release', base, { keepalive: true })
          st.req = null
        }
      }, [st, sid, clientId])
      const reqId = req !== null ? req.id : ''
      React.useEffect(() => {
        if (reqId === '') return undefined
        const iv = setInterval(() => { setSecTick((n) => n + 1) }, 1000)
        return () => clearInterval(iv)
      }, [reqId])
      const finishUi = (outcome) => {
        st.busy = false
        st.aborted = false
        if (st.stream !== null) { kbdStopStream(st.stream); st.stream = null }
        st.req = null; st.phase = 'idle'
        setReq(null); setPhase('idle')
        if (outcome.ok === true) {
          showNote({ tone: 'ok', text: kbe('Saved in this chat’s folder: ', 'Enregistré dans le dossier de ce chat : ') + outcome.relPath })
        } else if (outcome.error === 'denied') {
          showNote({ tone: 'muted', text: kbe('Refused. Nothing was captured.', 'Refusé. Rien n’a été capturé.') })
        } else if (outcome.error === 'timeout') {
          showNote({ tone: 'muted', text: kbe('Request timed out. Nothing was captured.', 'Demande expirée. Rien n’a été capturé.') })
        } else if (outcome.error === 'cancelled') {
          showNote({ tone: 'muted', text: kbe('Cancelled. Nothing was saved.', 'Annulé. Rien n’a été enregistré.') })
        } else {
          showNote({ tone: 'err', text: kbe('Capture did not work or was too large. Nothing was saved.', 'La capture n’a pas abouti ou était trop lourde. Rien n’a été enregistré.') })
        }
      }
      const runNative = async (cur, nativeOutcome) => {
        let stream = null
        try {
          const allowed = await kbdPost('allow', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken })
          const first = await nativeOutcome
          if (st.aborted || st.disposed || st.req !== cur || document.visibilityState === 'hidden') { if (first.ok === true) kbdStopStream(first.stream); return }
          if (allowed === null || allowed === undefined || allowed.ok !== true) {
            if (first.ok === true) kbdStopStream(first.stream)
            finishUi({ ok: false, error: allowed !== null && allowed !== undefined && typeof allowed.error === 'string' ? allowed.error : 'capture-failed' })
            return
          }
          if (first.ok !== true) {
            void kbdPost('cancel', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken, reason: 'cancelled' })
            finishUi({ ok: false, error: 'cancelled' })
            return
          }
          stream = first.stream
          st.stream = stream
          let blob = null
          try {
            blob = cur.kind === 'screen' ? await kbdCaptureFrame(stream) : await kbdMicRecord(stream)
          } catch (e) {
            if (st.aborted === true) return
            void kbdPost('cancel', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken, reason: 'failed' })
            finishUi({ ok: false, error: 'capture-failed' })
            return
          } finally {
            if (st.stream === stream) st.stream = null
            kbdStopStream(stream)
          }
          if (st.aborted === true) return
          if (blob === null || blob === undefined || blob.size === 0 || (typeof cur.maxBytes === 'number' && cur.maxBytes > 0 && blob.size > cur.maxBytes)) {
            void kbdPost('cancel', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken, reason: 'failed' })
            finishUi({ ok: false, error: 'capture-failed' })
            return
          }
          let res = null
          try {
            const r = await fetch(KBD_BASE + '/upload', {
              method: 'POST',
              credentials: 'same-origin',
              headers: {
                'content-type': cur.kind === 'screen' ? 'image/png' : 'audio/wav',
                'x-kb-device-id': cur.id,
                'x-kb-device-session': sid,
                'x-kb-device-client': clientId,
                'x-kb-device-claim': cur.claimToken
              },
              body: blob
            })
            res = await r.json().catch(() => null)
          } catch (e) { res = null }
          if (st.aborted === true) return
          if (res !== null && res !== undefined && res.ok === true) finishUi({ ok: true, relPath: res.relPath })
          else finishUi({ ok: false, error: res !== null && res !== undefined && typeof res.error === 'string' ? res.error : 'capture-failed' })
        } catch (e) {
          if (st.aborted !== true) {
            void kbdPost('cancel', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken, reason: 'failed' })
            finishUi({ ok: false, error: 'capture-failed' })
          }
        } finally {
          if (stream !== null) { kbdStopStream(stream); if (st.stream === stream) st.stream = null }
          if (st.aborted !== true) { st.busy = false }
        }
      }
      const runPhone = async (cur) => {
        try {
          const r = await kbdPost('allow', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken })
          if (st.aborted === true) return
          if (r !== null && r !== undefined && r.ok === true) finishUi({ ok: true, relPath: r.relPath })
          else finishUi({ ok: false, error: r !== null && r !== undefined && typeof r.error === 'string' ? r.error : 'capture-failed' })
        } catch (e) {
          if (st.aborted !== true) finishUi({ ok: false, error: 'capture-failed' })
        } finally {
          if (st.aborted !== true) st.busy = false
        }
      }
      const onAllow = (event) => {
        if (event.isTrusted !== true || document.visibilityState !== 'visible' || req === null || req !== st.req || req.expiresAt <= Date.now() || st.busy) return
        const cur = req
        st.busy = true
        st.aborted = false
        st.stream = null
        st.phase = 'working'
        setPhase('working')
        if (cur.kind === 'phone') { void runPhone(cur); return }
        // Start the native prompt synchronously inside the click; attach a handler at once so a rejection is never unhandled.
        const raw = cur.kind === 'screen' ? kbdStartScreen() : kbdStartMic()
        const nativeOutcome = Promise.resolve(raw).then((stream) => {
          if (st.aborted || st.disposed || st.req !== cur || document.visibilityState !== 'visible') { kbdStopStream(stream); return { ok: false } }
          st.stream = stream
          return { ok: true, stream }
        }, () => ({ ok: false }))
        const deadline = setTimeout(() => { if (st.req === cur) abortActive() }, 59000)
        void runNative(cur, nativeOutcome).finally(() => clearTimeout(deadline))
      }
      const onDeny = async () => {
        if (req === null || st.busy === true) return
        const cur = req
        st.busy = true
        const r = await kbdPost('deny', { id: cur.id, sessionId: sid, clientId: clientId, claimToken: cur.claimToken })
        st.busy = false
        st.req = null
        setReq(null)
        showNote({ tone: 'muted', text: r !== null && r !== undefined && r.ok === true ? kbe('Refused. Nothing was captured.', 'Refusé. Rien n’a été capturé.') : kbe('The request is no longer waiting.', 'La demande n’attend plus.') })
      }
      if (sid === '') return null
      if (req === null) {
        if (note === null) return null
        return h('div', { className: 'kbwd-dock kbwd-solo', 'data-kb': 'workspace-device-notice', 'data-tone': note.tone, role: 'status' }, [
          h('div', { key: 'n', className: 'kbwd-notice', 'data-tone': note.tone }, note.text),
          h('button', { key: 'x', type: 'button', className: 'kbwd-x', 'aria-label': kbe('Close', 'Fermer'), onClick: () => { if (st.noteTimer !== null) { clearTimeout(st.noteTimer); st.noteTimer = null } setNote(null) } }, '×')
        ])
      }
      const copy = kbdKindCopy(req.kind)
      const working = phase === 'working'
      const left = typeof req.expiresAt === 'number' ? Math.max(0, Math.ceil((req.expiresAt - Date.now()) / 1000)) : 0
      const clock = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0')
      return h('div', { className: 'kbwd-dock', role: 'region', 'aria-label': kbe('Kaby asks for a one-shot device capture', 'Kaby demande une capture ponctuelle'), 'data-kb': 'workspace-device', 'data-kind': req.kind, 'data-phase': phase }, [
        h('div', { key: 'head', className: 'kbwd-head' }, [
          h('span', { key: 'b', className: 'kbwd-badge' }, kbdIcon(req.kind)),
          h('div', { key: 't', className: 'kbwd-txt' }, [
            h('p', { key: 'ti', className: 'kbwd-title' }, copy.title),
            h('p', { key: 's', className: 'kbwd-sub' }, copy.sub),
            h('div', { key: 'd', className: 'kbwd-dest' }, [
              h('span', { key: 'l' }, kbe('Saved only in this chat’s folder:', 'Enregistré uniquement dans le dossier de ce chat :')),
              h('code', { key: 'p', className: 'kbwd-path', 'data-kb': 'workspace-device-path' }, req.relPath)
            ])
          ])
        ]),
        (typeof req.purpose === 'string' && req.purpose !== '')
          ? h('p', { key: 'why', className: 'kbwd-purpose', 'data-kb': 'workspace-device-purpose' }, [h('span', { key: 'l' }, kbe('Reason: ', 'Motif : ')), req.purpose])
          : null,
        working
          ? h('p', { key: 'w', className: 'kbwd-progress', role: 'status', 'data-kb': 'workspace-device-progress' }, kbdProgressText(req.kind))
          : h('div', { key: 'foot', className: 'kbwd-foot' }, [
            h('span', { key: 'f', className: 'kbwd-fine' }, copy.fine),
            h('span', { key: 'c', className: 'kbwd-count', 'aria-label': kbe('Time left', 'Temps restant') }, kbe('Expires in ', 'Expire dans ') + clock),
            h('div', { key: 'a', className: 'kbwd-acts' }, [
              h('button', { key: 'd', type: 'button', className: 'kbwd-act', 'data-kb': 'workspace-device-deny', onClick: () => { void onDeny() } }, kbe('Refuse', 'Refuser')),
              h('button', { key: 'y', type: 'button', className: 'kbwd-act pri', 'data-kb': 'workspace-device-allow', onClick: onAllow }, kbe('Allow', 'Autoriser'))
            ])
          ]),
        note !== null ? h('div', { key: 'n', className: 'kbwd-notice', 'data-tone': note.tone, role: note.tone === 'err' ? 'alert' : 'status', 'data-kb': 'workspace-device-note' }, note.text) : null
      ])
    }
    try {
      ctx.effect(() => styles.insert(KBD_CSS), 'kybers: workspace device styles')
      ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
        { name: 'conversation.input.dock', id: 'kybernos-workspace-device', order: 16 },
        (props) => { try { return h(KbWorkspaceDeviceDock, Object.assign({}, props, { key: props?.sessionId || kbSid })) } catch (e) { return null } })), 'kybers: workspace device request card')
    } catch (e) { /* a missing seam must never break the page */ }
