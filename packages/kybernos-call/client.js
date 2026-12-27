// kybernos-call: browser half.
//
// The call panel: it joins a LiveKit room (the SDK comes from this bundle's host, loaded at the
// first call only), publishes the microphone, attaches the tracks it receives, and shows what is
// said. The host starts the listening worker and wakes it on THIS room; what is heard goes back to
// the session as a real turn (see call-host.mjs). The browser never sees a secret: it receives a
// room-join token only.
//
// Entry point: `window.__KB_CALL__.open({ sessionId, kyberId, roleId, agent, name, mode, voice, face, portrait, purpose })` (`agent`: who the call is for, `kaby`, `role:<team>:<role>` or
// `spokesperson`: the language, the way of calling and the face that agent set on its own pages are used, the app's for what it left out; `face`: 'none', 'anam',
// 'liveavatar' or 'kybernos', a member's own choice; absent = Settings › Audio & Video Calls. `portrait`: the picture (an address or a data: URL) the Kybernos face is drawn from, the
// Identity's of the spokesperson. `purpose: 'test'`: the « Call me to test » button), and `window.__KB_CALL__.wakeFace()` (wakes the Kybernos face's card ahead of a call), called by any
// surface that wants a call (today: the Call / Video buttons of a team member in @local/kybernos).
// Without this bundle the seam does not exist and those buttons stay hidden.
// `window.__KB_CALL__.talk()`: the voice call of the chat on screen, else of a new one (the phone app's « Talk live, hands-free »).
//
// Loaded through window.__ModuleLoader__.load. The factory must RETURN a plugin object; on any
// evaluation error a disabled one is returned, so the GUI is preserved.
window.__ModuleLoader__.load({
  id: '@local/kybernos-call',
  factory (require) {
    try {
      const React = require('react')
      const ReactDOM = (() => { try { return require('react-dom') } catch (e) { return null } })()
      const h = React.createElement
      const API = '/kybernos-call'
      const SDK_URL = API + '/vendor/livekit-client.js'

      // ── language: French is the source, English the pair; French only for a French UI, a translated language is looked up by its
      // French text (the dictionary the Language page keeps), and every other language reads English ──
      const lang = () => {
        // Before the main bundle has set its resolver (the section's label is fixed at registration), the language Kybernos stored, then DSH's, handed with the page (recette 2026-12-11: « Audio & Video Calls » in a French menu, V.13: French in an English one).
        try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (window.localStorage.getItem('kybernos.theme.lang') || (() => { try { return JSON.parse(document.getElementById('kybernos-locale').textContent).preference || null } catch (e) { return null } })() || document.documentElement.lang || 'en')) } catch (e) { return 'en' }
      }
      const kt = (fr, en) => {
        const l = lang()
        if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
        if (l === 'en') return en
        try {
          const a = window.__KB_I18N_ACTIVE__
          if (a !== null && a !== undefined && a.dict !== null && typeof a.dict === 'object' && typeof a.dict[fr] === 'string') return a.dict[fr]
        } catch (e) { /* no dictionary: English */ }
        return en
      }
      /** 'fr' for a French UI, 'en' for every other language. */
      const langBase = () => { const l = lang(); return l === 'kybernos' || l.slice(0, 2) === 'fr' ? 'fr' : 'en' }

      // ── the call state: one call at a time, outside React so any surface can open it ──
      let state = null // { role, name, mode, phase, note, lines, startedAt, agent, muted }
      let live = null // { room, mic }: the live room, kept out of the render
      let audioHost = null // the element that receives the attached tracks
      let meterEl = null // the bar that follows the user's voice (its width is written straight to the element, 11 times a second)
      const subscribers = new Set()
      const setState = (next) => {
        state = (typeof next === 'function') ? next(state) : next
        subscribers.forEach((fn) => { try { fn() } catch (e) { /* a dead subscriber */ } })
      }
      const patch = (fields) => {
        if (fields.phase === 'error') cue('error')
        setState((old) => ((old === null) ? null : Object.assign({}, old, fields)))
      }

      // ── sounds: short soft cues made here (no audio file), one click to silence them, remembered per device ──
      const SOUND_KEY = 'kybernos-call:sounds'
      const soundsOn = () => { try { return window.localStorage.getItem(SOUND_KEY) !== '0' } catch (e) { return true } }
      let audioCtx = null
      const audioContext = () => {
        try {
          if (audioCtx === null) { const C = window.AudioContext || window.webkitAudioContext; if (typeof C !== 'function') return null; audioCtx = new C() }
          if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') audioCtx.resume()
          return audioCtx
        } catch (e) { return null }
      }
      // [frequency Hz, start s, length s]: connected = two rising notes, heard = one blip, end = two falling notes, error = one low note.
      const CUES = { connected: [[660, 0, 0.11], [880, 0.12, 0.17]], heard: [[560, 0, 0.07]], end: [[740, 0, 0.1], [520, 0.11, 0.17]], error: [[220, 0, 0.24]] }
      const cue = (name) => {
        if (state === null || state.sounds !== true) return
        const c = audioContext()
        if (c === null) return
        try {
          const t0 = c.currentTime + 0.01
          for (const [freq, at, len] of (CUES[name] || [])) {
            const osc = c.createOscillator()
            const gain = c.createGain()
            osc.type = 'sine'
            osc.frequency.value = freq
            gain.gain.setValueAtTime(0.0001, t0 + at)
            gain.gain.exponentialRampToValueAtTime(0.07, t0 + at + 0.015)
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len)
            osc.connect(gain)
            gain.connect(c.destination)
            osc.start(t0 + at)
            osc.stop(t0 + at + len + 0.02)
          }
        } catch (e) { /* no sound is better than a broken call */ }
      }
      // ── typing: a soft keyboard, made here (no audio file), while the assistant looks something up for the agent (from the `ask_agent` call to its result) ──
      // Short filtered noise bursts at an uneven pace, a longer pause now and then, a deeper « space bar » once in a while; quieter than the cues. Silenced by the same button; returns the function that stops it.
      const typingSound = () => {
        if (state === null || state.sounds !== true) return null
        const c = audioContext()
        if (c === null) return null
        let noise = null
        try {
          const len = Math.max(64, Math.floor(c.sampleRate * 0.04))
          noise = c.createBuffer(1, len, c.sampleRate)
          const data = noise.getChannelData(0)
          for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
        } catch (e) { return null }
        let alive = true
        let timer = null
        let keys = 0
        const key = (deep) => {
          const src = c.createBufferSource()
          src.buffer = noise
          const filter = c.createBiquadFilter()
          filter.type = 'bandpass'
          filter.frequency.value = deep ? 650 : 1700 + Math.random() * 1800
          filter.Q.value = deep ? 1.2 : 2.5
          const gain = c.createGain()
          gain.gain.value = deep ? 0.09 : 0.05 + Math.random() * 0.03
          src.connect(filter)
          filter.connect(gain)
          gain.connect(c.destination)
          src.start(c.currentTime + 0.005)
        }
        const step = () => {
          if (!alive) return
          keys += 1
          if (state === null || state.sounds === true) { try { key(keys % 17 === 0) } catch (e) { /* no sound is better than a broken call */ } }
          timer = setTimeout(step, keys % 11 === 0 ? 380 + Math.random() * 320 : 55 + Math.random() * 130)
        }
        step()
        return () => { alive = false; if (timer !== null) clearTimeout(timer) }
      }
      const toggleSounds = () => {
        if (state === null) return
        const next = state.sounds !== true
        try { window.localStorage.setItem(SOUND_KEY, next ? '1' : '0') } catch (e) { /* storage blocked: it lasts for this call only */ }
        patch({ sounds: next })
        if (next) { audioContext(); cue('heard') }
      }

      // ── the size of the video window: dragged by its top left corner, or full screen; the width is remembered per device ──
      const WIDTH_KEY = 'kybernos-call:width'
      const MIN_W = 300
      const VOICE_W = 340
      const VIDEO_W = 560
      const view = { width: null, full: false } // width null = not chosen yet (stored value, else the default)
      const viewChanged = () => subscribers.forEach((fn) => { try { fn() } catch (e) { /* a dead subscriber */ } })
      const maxWidth = () => Math.max(MIN_W, Math.min(1400, (typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 1280) - 40))
      const clampWidth = (w) => Math.round(Math.max(MIN_W, Math.min(maxWidth(), w)))
      const videoWidth = () => {
        if (view.width === null) {
          let stored = null
          try { const v = Number(window.localStorage.getItem(WIDTH_KEY)); if (Number.isFinite(v) && v >= MIN_W) stored = v } catch (e) { /* storage blocked */ }
          view.width = stored !== null ? stored : VIDEO_W
        }
        return clampWidth(view.width)
      }
      const setWidth = (w, keep) => {
        view.width = clampWidth(w)
        if (keep === true) { try { window.localStorage.setItem(WIDTH_KEY, String(view.width)) } catch (e) { /* it lasts for this call only */ } }
        viewChanged()
      }
      const toggleFull = () => { view.full = view.full !== true; viewChanged() }
      // The grip sits at the top left (the window is anchored bottom right): dragging left makes it wider; the picture follows (16:9).
      const startDrag = (ev) => {
        if (typeof document === 'undefined' || ev === null || ev === undefined) return
        try { ev.preventDefault() } catch (e) { /* synthetic */ }
        const x0 = ev.clientX
        const w0 = videoWidth()
        const move = (m) => setWidth(w0 + (x0 - m.clientX), false)
        const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); setWidth(view.width, true) }
        document.addEventListener('pointermove', move)
        document.addEventListener('pointerup', up)
      }
      const gripKey = (ev) => {
        const step = ev.shiftKey ? 120 : 40
        if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') { ev.preventDefault(); setWidth(videoWidth() + step, true) } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') { ev.preventDefault(); setWidth(videoWidth() - step, true) }
      }

      // ── Settings › Audio & Video Calls: the one place where everything is set up, reached from the call panel and from the gear at the top right of a chat ──
      let settingsGoto = null // { tab }: what the Calls page takes when it shows (or is already showing)
      const navKeyOf = (el) => {
        try {
          const name = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
          const key = name === undefined ? null : el[name].key
          return typeof key === 'string' ? key : null
        } catch (e) { return null }
      }
      const callsCell = () => {
        const cells = Array.from(document.querySelectorAll('[class*="navCell"]'))
        const own = cells.find((e) => navKeyOf(e) === 'kybernos-call') // the section's id: the same in every language
        if (own !== undefined) return own
        const names = [kt('Appels audio et vidéo', 'Audio & Video Calls'), 'Audio & Video Calls', 'Calls']
        return cells.find((e) => names.indexOf(String(e.textContent || '').trim()) >= 0)
      }
      const openCallSettings = async (goto) => {
        settingsGoto = (goto !== null && goto !== undefined && typeof goto === 'object') ? goto : null
        if (typeof document === 'undefined' || document === null || typeof document.querySelector !== 'function') return false
        try { return await showCallSettings() } catch (e) { return false } // the app's markup is not ours: never let a moved class break a call
      }
      const showCallSettings = async () => {
        const shown = () => document.querySelector('[data-kb="kybernos-call-settings"]') !== null
        const settle = (ms) => new Promise((r) => setTimeout(r, ms))
        if (shown()) { viewChanged(); return true }
        const click = () => { const cell = callsCell(); if (cell === undefined) return false; cell.click(); return true }
        if (!click()) {
          // The dialog is closed: its own trigger opens it (the hashed class prefixes change at every build, their suffixes do not), then the entry.
          const trigger = document.querySelector('[class*="settingsArea"] button[class*="trigger"]') || document.querySelector('button[aria-label="Settings"]')
          if (trigger === null) return false
          trigger.click()
          await settle(600) // the dialog restores the section it was last on while it mounts: a click that comes first is overwritten
        }
        for (let i = 0; i < 60; i += 1) {
          if (shown()) { viewChanged(); return true }
          click()
          await settle(150)
        }
        return shown()
      }

      const loadSdk = () => new Promise((resolve, reject) => {
        if (window.LivekitClient !== undefined && window.LivekitClient !== null) { resolve(window.LivekitClient); return }
        const s = document.createElement('script')
        s.src = SDK_URL
        s.onload = () => ((window.LivekitClient !== undefined && window.LivekitClient !== null) ? resolve(window.LivekitClient) : reject(new Error('LiveKit SDK unavailable')))
        s.onerror = () => reject(new Error('LiveKit SDK unavailable'))
        document.head.appendChild(s)
      })

      const hangUp = async (reason) => {
        const current = live
        live = null
        if (current !== null && state !== null && state.phase === 'live') cue('end')
        if (current !== null && current.meter !== undefined && current.meter !== null) {
          try { clearInterval(current.meter.timer) } catch (e) { /* nothing to stop */ }
          try { current.meter.cleanup() } catch (e) { /* already closed */ }
        }
        if (current !== null) {
          try { if (current.mic !== null && current.mic !== undefined) await current.mic.stop() } catch (e) { /* already stopped */ }
          try { await current.room.disconnect() } catch (e) { /* already gone */ }
        }
        setState((old) => ((old === null) ? null : (reason === undefined ? null : Object.assign({}, old, { phase: 'ended', note: reason }))))
      }

      const messageOf = (e) => String((e !== null && e !== undefined && e.message !== undefined) ? e.message : e)
      // ── the microphone, and the lines that say what is wrong with it ──
      const stopStream = (stream) => { try { if (stream !== null && stream !== undefined) stream.getTracks().forEach((t) => t.stop()) } catch (e) { /* already stopped */ } }
      const micFailure = (e) => {
        const name = (e !== null && e !== undefined && typeof e.name === 'string') ? e.name : ''
        const text = messageOf(e)
        if (name === 'micUnavailable') return kt('Le micro n’est pas disponible sur cette page (adresse non sécurisée). Ouvre Kybernos en local ou en https.', 'The microphone is not available on this page (insecure address). Open Kybernos locally or over https.')
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError' || /permission|not allowed|denied/i.test(text)) return kt('Le micro est refusé. Autorise-le dans le navigateur (le cadenas à gauche de l’adresse), puis réessaie.', 'The microphone is blocked. Allow it in the browser (the padlock left of the address), then try again.')
        if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError' || /not found|no device|requested device/i.test(text)) return kt('Aucun micro trouvé. Branche un micro ou un casque, puis réessaie.', 'No microphone found. Plug in a microphone or a headset, then try again.')
        if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return kt('Le micro est utilisé par une autre application. Ferme-la, puis réessaie.', 'The microphone is being used by another app. Close it, then try again.')
        return kt('Le micro ne marche pas : ', 'The microphone does not work: ') + text
      }
      /** The microphone, before anything that costs. `{ ok: true, stream }` (stream null where there is no browser API to ask: a test), or `{ ok: false, note }`. */
      const acquireMic = async () => {
        if (typeof navigator === 'undefined' || navigator === null) return { ok: true, stream: null }
        if (navigator.mediaDevices === undefined || navigator.mediaDevices === null || typeof navigator.mediaDevices.getUserMedia !== 'function') return { ok: false, note: micFailure({ name: 'micUnavailable', message: '' }) }
        try { return { ok: true, stream: await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }) } } catch (e) { return { ok: false, note: micFailure(e) } }
      }
      // The line (LiveKit) that does not answer: the host says `unreachable` when it could not even ask it to send the assistant ('HTTP 0' is the word of an older host).
      const isLineDown = (code) => code === 'unreachable' || code === 'HTTP 0'
      const lineDownNote = () => kt('La ligne LiveKit ne répond pas : l’assistant n’a pas pu être appelé. Vérifie ta connexion et l’adresse LiveKit (Réglages › Appels audio et vidéo › Configurations › Ligne), puis réessaie.', 'The LiveKit line is not answering: the assistant could not be called. Check your connection and the LiveKit address (Settings › Audio & Video Calls › Setups › Line), then try again.')
      // When the host half does not answer, there are two different things to say. A 404 means the routes are not mounted (DSH was
      // not restarted after an update): « relaunch DSH once » is right, and only then. Anything else (a refused connection while DSH
      // restarts, a 500, a page that is not JSON, ok:false) is a service that cannot be reached right now: try again.
      const hostFailure = (down) => ({
        ok: false, down: down,
        error: down === 'absent'
          ? kt('Les appels ne sont pas encore chargés : relance Kybernos une fois', 'Calls are not loaded yet: restart Kybernos once')
          : kt('Impossible de joindre le service d’appel — réessaie', 'Cannot reach the call service — try again')
      })
      // A POST to the host: its JSON answer, or a hostFailure (ok:false, down:'absent'|'unreachable', error: the sentence).
      const post = async (path, body) => {
        try {
          const r = await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          if (r.status === 404) return hostFailure('absent')
          return await r.json()
        } catch (e) { return hostFailure('unreachable') }
      }
      // ── « this call is over »: the server bills a full-agent call (and the face on it) from the session it opened to the moment it is told the call ended, or to its longest if it never is ──
      // Told ONCE per session, at every way a call can end: hang-up, an error, the cap, a new call, and the page closing (a `keepalive` request, else a beacon: the page does not wait for the answer).
      const openCalls = new Set() // the session ids the server opened and has not yet been told are over
      const trackCall = (id) => { if (typeof id === 'string' && id !== '') openCalls.add(id) }
      const sendEndLeaving = (id) => {
        const body = JSON.stringify({ callId: id })
        const beacon = () => { try { if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') navigator.sendBeacon(API + '/agent-end', new Blob([body], { type: 'application/json' })) } catch (e) { /* the page is gone: the server bills the longest */ } }
        try {
          if (typeof fetch === 'function') { const p = fetch(API + '/agent-end', { method: 'POST', headers: { 'content-type': 'application/json' }, body: body, keepalive: true }); if (p !== undefined && p !== null && typeof p.catch === 'function') p.catch(beacon); return }
        } catch (e) { /* no keepalive here: the beacon is next */ }
        beacon() // the server treats a repeat as a success that changes nothing
      }
      const endCall = async (id, leaving) => {
        if (typeof id !== 'string' || !openCalls.has(id)) return // once
        openCalls.delete(id)
        if (leaving === true) { sendEndLeaving(id); return }
        const failed = (r) => r === null || r === undefined || r.ok !== true || r.down !== undefined
        let r = await post('/agent-end', { callId: id })
        if (failed(r) && !(r !== null && r !== undefined && r.code === 'bad-call-id')) { await new Promise((resolve) => setTimeout(resolve, 1500)); r = await post('/agent-end', { callId: id }) }
      }
      const endAllLeaving = () => { for (const id of Array.from(openCalls)) endCall(id, true) }
      // GET /status for a call that is starting: { kind: 'ok', body } or { kind: 'absent' | 'unreachable' }.
      // `agent`: who the call is for (`kaby`, `role:<team>:<role>`, `spokesperson`): the host answers with what THAT agent set for its calls (mode, face, language), else the app's.
      const agentIdOf = (v) => (typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_./-]{0,127}$/.test(v) ? v : null)
      const readStatus = async (agent) => {
        try {
          const id = agentIdOf(agent)
          const r = await fetch(API + '/status' + (id !== null ? '?agent=' + encodeURIComponent(id) : ''), { headers: { accept: 'application/json' } })
          if (r.status === 404) return { kind: 'absent' }
          if (r.status >= 500) return { kind: 'unreachable' }
          const body = await r.json()
          return body !== null && typeof body === 'object' && body.ok === true ? { kind: 'ok', body: body } : { kind: 'unreachable' }
        } catch (e) { return { kind: 'unreachable' } }
      }
      // Why a recording is not spoken in its own voice, said where the user looks (the panel).
      /**
       * A call from the header of Kaby's own conversation: the name the person gave it and the voice they chose for it (kybernos-kaby-customisation, through
       * window.__KB_KABY__), else null (any other session, or no such bundle: the plain assistant, the default voice). A voice not chosen is the app's own voice,
       * asked for on purpose ({ app: true }) so that the default of Settings › Audio & Video Calls does not take its place; a custom voice no engine speaks yet is the same.
       */
      const kabyCallOf = (sessionId) => {
        try {
          const kyby = window.__KB_KYBER__
          const seam = window.__KB_KABY__
          if (typeof sessionId !== 'string' || kyby === undefined || kyby === null || typeof kyby.isKybySession !== 'function' || kyby.isKybySession(sessionId) !== true) return null
          const p = seam !== undefined && seam !== null && typeof seam.profile === 'function' ? seam.profile() : null
          if (p === null || p === undefined || typeof p.name !== 'string' || p.name === '') return null
          const v = p.voice !== null && typeof p.voice === 'object' ? p.voice : { pick: 'default' }
          return { name: p.name, portrait: p.portrait !== null && typeof p.portrait === 'object' && typeof p.portrait.url === 'string' && p.portrait.url !== '' ? p.portrait.url : undefined, voice: v.pick === 'voice' && typeof v.engine === 'string' && typeof v.voice === 'string' ? { engine: v.engine, voice: v.voice, lang: typeof v.lang === 'string' ? v.lang : '' } : { app: true } }
        } catch (e) { return null }
      }
      const cloneNote = (c) => {
        const why = (c === null || c === undefined) ? kt('le service de clonage ne répond pas', 'the clone service did not answer')
          : c.code === 'upload-off' ? kt('l’envoi des enregistrements est désactivé (Réglages › Appels audio et vidéo)', 'sending recordings is off (Settings › Audio & Video Calls)')
            : c.code === 'no-key' ? kt('aucune clé ElevenLabs (Réglages › Fournisseur IA et modèles › Tes clés)', 'no ElevenLabs key (Settings › AI Providers and Models › Your keys)')
              : c.code === 'no-sample' ? kt('l’enregistrement est introuvable sur cette machine', 'the recording is not on this machine')
                : (typeof c.error === 'string' && c.error !== '' ? c.error : kt('le service de clonage a refusé', 'the clone service refused'))
        return kt(' · voix enregistrée non utilisée : ', ' · recorded voice not used: ') + why + kt(' — voix par défaut', ' — default voice')
      }

      let lastOpen = null // what the last call was asked with: « Try again » opens it again
      const open = async (opts) => {
        const o = (opts !== null && typeof opts === 'object') ? opts : {}
        lastOpen = o
        if (live !== null) await hangUp() // one call at a time
        view.full = false
        setState({
          role: o.roleId, name: String(o.name ?? ''), mode: o.mode === 'video' ? 'video' : 'voice',
          phase: 'preparing', note: kt('lecture des réglages d’appel…', 'reading call settings…'),
          lines: [], startedAt: null, agent: null, muted: false, agentState: '', mics: [], micId: '', joined: false,
          working: false, typing: false, sounds: soundsOn()
        })
        audioContext() // created inside the click, or the browser keeps it silent
        // 1) The machine's secrets: without them we say so, we do not invent a call.
        const got = await readStatus(o.agent)
        if (got.kind !== 'ok') {
          // 404 = the routes are not mounted (relaunch DSH); anything else is transient: say so, and offer to try again.
          patch({ phase: 'error', note: hostFailure(got.kind).error, retry: got.kind !== 'absent' })
          return
        }
        const status = got.body
        const viaAgent = status.callMode === 'cartesia'
        // The "full agent" way needs no LiveKit and no listening key: the Kybernos server gives the session (see openAgent). The stages way needs its secrets.
        if (!viaAgent && status.secrets !== 'posee') {
          // Nothing to call with yet: say so, with a button to the one page where everything is set up (Settings › Audio & Video Calls).
          patch({ phase: 'error', fix: true, note: kt('les appels ne sont pas encore prêts : il manque des clés', 'calls are not ready yet: some keys are missing') })
          return
        }
        // The microphone is asked for FIRST, before anything that costs (a room, a woken worker, a speech session): a missing or blocked one is said in a sentence, with « Try again ».
        patch({ note: kt('accès au micro…', 'asking for the microphone…') })
        const got2 = await acquireMic()
        if (got2.ok !== true) {
          patch({ phase: 'error', retry: true, note: got2.note })
          return
        }
        if (viaAgent) {
          await openAgent(o, status, got2.stream)
          return
        }
        stopStream(got2.stream) // the room asks for its own
        // A recording given to the member is spoken in its own voice only if the host could give it a clone
        // (and the user allowed it): otherwise the call goes on with the default voice, and says so.
        let voice = (o.voice !== null && typeof o.voice === 'object') ? o.voice : null
        let voiceNote = ''
        if (voice !== null && voice.custom === true) {
          if (typeof voice.id === 'string' && voice.id !== '') {
            patch({ note: kt('préparation de la voix enregistrée…', 'preparing the recorded voice…') })
            const c = await post('/clone', { rootId: voice.rootId ?? null, voiceId: voice.id, name: voice.name ?? o.name })
            if (c !== null && c !== undefined && c.ok === true) voice = { custom: true, id: voice.id }
            else { voice = { custom: true }; voiceNote = cloneNote(c) }
          } else { voice = { custom: true }; voiceNote = cloneNote({ code: 'no-sample' }) }
        }
        // 2) The token: the host starts the agent, wakes it on a fresh room, and returns all of it.
        patch({ note: kt('démarrage de l’agent…', 'starting the agent…') })
        // What the surface did not say (the mode, the language) is left out: the host fills it from the settings.
        const body = Object.assign({ sessionId: o.sessionId ?? null, kyberId: o.kyberId ?? null, roleId: o.roleId ?? null, name: String(o.name ?? '') },
          (agentIdOf(o.agent) !== null) ? { agent: o.agent } : {},
          (o.mode === 'video' || o.mode === 'voice') ? { mode: o.mode } : {},
          (typeof o.language === 'string' && o.language !== '') ? { language: o.language } : {},
          // The face the surface chose for this caller (a team member's own), when it chose one: the host checks it is offered and set up.
          (o.face === 'none' || o.face === 'anam' || o.face === 'liveavatar') ? { avatarProvider: o.face } : {},
          { voice: voice, identity: 'moi' })
        const token = await post('/token', body)
        if (token === null || token.ok !== true) {
          // A host that does not answer is « try again »; one that answers with a reason (a missing key…) points at the settings.
          const down = token !== null && token.down !== undefined
          patch({ phase: 'error', fix: !down, retry: down && token.down !== 'absent', note: (token !== null && typeof token.error === 'string') ? token.error : kt('pas de jeton d’appel', 'no call token') })
          return
        }
        const agent = (token.agent !== null && token.agent !== undefined) ? token.agent : null
        // 3) The join: microphone published, received tracks attached to the panel.
        patch(Object.assign({ note: kt('connexion à la salle…', 'joining the room…'), agent: agent }, (token.meta && (token.meta.mode === 'video' || token.meta.mode === 'voice')) ? { mode: token.meta.mode } : {}))
        try {
          const lib = await loadSdk()
          const room = new lib.Room({ adaptiveStream: false, dynacast: false })
          const attach = (track) => {
            try {
              const el = track.attach()
              if (audioHost !== null) audioHost.appendChild(el)
              el.autoplay = true
              el.playsInline = true
              if (track.kind === 'video') { el.style.width = '100%'; el.style.height = '100%'; el.style.objectFit = 'cover' }
            } catch (e) { /* a track without picture */ }
          }
          // The worker is a participant of the room: until one shows up, nobody can hear the user (a busy or stopped worker is silent).
          let assistantSeen = false
          const assistantHere = () => {
            if (assistantSeen) return
            assistantSeen = true
            patch({ joined: true, note: voiceNote.replace(/^ · /, '') })
            cue('connected')
          }
          room.on(lib.RoomEvent.TrackSubscribed, (track) => { attach(track); assistantHere() })
          if (typeof lib.RoomEvent.ParticipantConnected === 'string') room.on(lib.RoomEvent.ParticipantConnected, () => assistantHere())
          if (typeof lib.RoomEvent.TranscriptionReceived === 'string') {
            room.on(lib.RoomEvent.TranscriptionReceived, (segments, participant) => {
              try {
                const text = segments.map((s) => String(s.text || '')).join(' ').trim()
                if (text === '') return
                const who = (participant !== null && participant !== undefined && participant.identity !== undefined) ? String(participant.identity) : ''
                // A transcript arrives in growing pieces under one segment id: the line is rewritten, not repeated.
                const segmentId = (segments.length > 0 && segments[0] !== null && typeof segments[0].id === 'string') ? segments[0].id : null
                setState((old) => {
                  if (old === null) return null
                  const lines = old.lines.slice()
                  const ids = (Array.isArray(old.lineIds) ? old.lineIds : []).slice()
                  while (ids.length < lines.length) ids.unshift(null)
                  const label = (who === 'moi') ? kt('Moi', 'Me') : (old.name !== '' ? old.name : who)
                  const at = segmentId === null ? -1 : ids.lastIndexOf(segmentId)
                  if (at >= 0) lines[at] = label + ': ' + text
                  else { lines.push(label + ': ' + text); ids.push(segmentId) }
                  return Object.assign({}, old, { lines: lines.slice(-6), lineIds: ids.slice(-6) })
                })
              } catch (e) { /* unreadable segments */ }
            })
          }
          if (typeof lib.RoomEvent.ParticipantAttributesChanged === 'string') {
            room.on(lib.RoomEvent.ParticipantAttributesChanged, (changed) => {
              try {
                if (changed === null || changed === undefined) return
                if (typeof changed['lk.agent.state'] === 'string') { patch({ agentState: changed['lk.agent.state'] }); assistantHere() }
                // The worker says the session is working on what was just said: a soft "heard you" and the thinking indicator.
                if (typeof changed['kb.working'] === 'string') {
                  const working = changed['kb.working'] === '1'
                  const was = state !== null && state.working === true
                  patch({ working: working })
                  if (working && !was) cue('heard')
                }
              } catch (e) { /* unreadable attributes */ }
            })
          }
          room.on(lib.RoomEvent.ParticipantDisconnected, () => patch({ note: kt('l’agent a quitté la salle', 'the agent left the room') }))
          room.on(lib.RoomEvent.Disconnected, () => { if (state !== null && state.phase === 'live') cue('end'); patch({ phase: 'ended', note: kt('appel terminé', 'call ended') }) })
          await room.connect(token.url, token.token)
          let mic = null
          try { mic = await room.localParticipant.setMicrophoneEnabled(true) } catch (e) {
            // The microphone was refused or vanished after the check: the room is left, and the person is told in a sentence (not the SDK's word).
            try { await room.disconnect() } catch (e2) { /* already gone */ }
            patch({ phase: 'error', retry: true, note: micFailure(e) })
            return
          }
          live = { room: room, mic: mic, meter: null }
          // The user sees that the microphone hears them (the first thing to know when nothing answers).
          try {
            if (typeof lib.createAudioAnalyser === 'function' && mic && mic.track) {
              const analyser = lib.createAudioAnalyser(mic.track)
              const timer = setInterval(() => {
                try { if (meterEl !== null && meterEl.style) meterEl.style.transform = 'scaleX(' + Math.min(1, Math.max(0.02, analyser.calculateVolume() * 2.2)).toFixed(3) + ')' } catch (e) { /* the element is gone */ }
              }, 90)
              live.meter = { timer: timer, cleanup: analyser.cleanup }
            }
          } catch (e) { /* no meter: the call goes on */ }
          // With several microphones (a laptop and a headset) the wrong one is the usual first-call surprise: let the user switch.
          let mics = []
          try {
            const found = (typeof lib.Room.getLocalDevices === 'function') ? await lib.Room.getLocalDevices('audioinput') : []
            mics = (Array.isArray(found) ? found : []).filter((d) => d && typeof d.deviceId === 'string' && d.deviceId !== '').map((d) => ({ id: d.deviceId, label: String(d.label || d.deviceId).slice(0, 60) }))
          } catch (e) { mics = [] }
          const current = (mic && mic.track && mic.track.mediaStreamTrack && typeof mic.track.mediaStreamTrack.getSettings === 'function') ? String(mic.track.mediaStreamTrack.getSettings().deviceId || '') : ''
          patch({ mics: mics, micId: current })
          const present = assistantSeen || (room.remoteParticipants !== undefined && room.remoteParticipants !== null && room.remoteParticipants.size > 0)
          patch({
            phase: 'live', startedAt: Date.now(), joined: present,
            note: present ? voiceNote.replace(/^ · /, '')
              : ((agent !== null && agent.dispatched === true)
                ? kt('en attente de l’assistant…', 'waiting for the assistant…')
                : kt('personne n’écoute encore de l’autre côté', 'nobody is listening on the other side yet')) + voiceNote
          })
        } catch (e) {
          // A line that does not answer is said as such (the host noted it when it tried to wake the assistant), not as the SDK's technical word.
          const lineDown = agent !== null && agent.dispatched === false && isLineDown(agent.dispatchError)
          patch(lineDown
            ? { phase: 'error', retry: true, note: lineDownNote() }
            : { phase: 'error', note: kt('impossible de rejoindre la salle — ', 'could not join the room — ') + messageOf(e) })
        }
      }

      const toggleMute = () => {
        if (live === null || state === null) return
        const next = state.muted !== true
        try { live.room.localParticipant.setMicrophoneEnabled(next === false) } catch (e) { /* the room is going away */ }
        patch({ muted: next })
      }

      const switchMic = async (id) => {
        if (live === null || typeof id !== 'string' || id === '') return
        try { await live.room.switchActiveDevice('audioinput', id); patch({ micId: id }) } catch (e) { patch({ note: kt('impossible de changer de micro — ', 'could not switch microphone — ') + messageOf(e) }) }
      }


      // ── the "full agent" call: one agent listens, thinks and speaks; the page talks to it directly ──
      // The host asked the Kybernos server for a short session ({ url, token }); the key of the speech service never gets here. The page sends the
      // microphone as 16 kHz PCM and plays what comes back as soon as it comes. A face, when a stage is registered (seam.registerFaceStage), is
      // handed every chunk of the agent's voice; it is optional, and a call without one is a voice call.
      const AGENT_ACK_MS = 12000
      const AGENT_RESULT_MAX = 4000 // the longest tool result sent back (the service takes 16 KiB; the agent reads it aloud)
      const AGENT_TOOL_MS = 80000 // the tool waits this long for the session's answer (the service gives up at 90 s)
      const AGENT_PROMPT_MAX = 6000 // the longest prompt sent for a call (the host cuts at the same length)
      const faceStages = new Map()
      const registerFaceStage = (stage) => {
        if (stage === null || typeof stage !== 'object' || typeof stage.id !== 'string' || stage.id === '' || typeof stage.start !== 'function') return () => {}
        faceStages.set(stage.id, stage)
        return () => { if (faceStages.get(stage.id) === stage) faceStages.delete(stage.id) }
      }
      const AGENT_TAP = 'class Tap extends AudioWorkletProcessor {\n'
        + '  constructor () { super(); this.out = new Int16Array(640); this.n = 0; this.pos = 0; this.acc = 0; this.cnt = 0 }\n'
        + '  process (inputs) {\n'
        + '    const ch = inputs[0] && inputs[0][0]\n'
        + '    if (!ch) return true\n'
        + '    const ratio = sampleRate / 16000\n'
        + '    for (let i = 0; i < ch.length; i++) {\n'
        + '      this.acc += ch[i]; this.cnt++; this.pos += 1\n'
        + '      if (this.pos >= ratio) {\n'
        + '        this.pos -= ratio\n'
        + '        const v = Math.max(-1, Math.min(1, this.acc / this.cnt)); this.acc = 0; this.cnt = 0\n'
        + '        this.out[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff\n'
        + '        if (this.n === this.out.length) { this.port.postMessage(this.out.slice().buffer); this.n = 0 }\n'
        + '      }\n'
        + '    }\n'
        + '    return true\n'
        + '  }\n'
        + '}\n'
        + 'registerProcessor("kbcl-tap", Tap)'
      const b64encode = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(t) }
      const b64decode = (text) => { const bin = atob(text); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i); return out }
      // « in 2 h », « in 40 min », « in 30 s » from a `retryAfter` in seconds (the server says when a cap or a held call comes back); `fallback` (already with its space) when it did not say.
      const waitText = (r, fallback, fr) => {
        const n = (r !== null && r !== undefined && Number.isInteger(r.retryAfter)) ? r.retryAfter : null
        if (n === null) return fallback === undefined ? (fr ? ' demain' : ' tomorrow') : fallback
        const t = n >= 7200 ? Math.round(n / 3600) + ' h' : n >= 120 ? Math.round(n / 60) + ' min' : n + ' s'
        return (fr ? ' dans ' : ' in ') + t
      }
      const waitFr = (r, fallback) => waitText(r, fallback, true)
      const waitEn = (r, fallback) => waitText(r, fallback, false)
      // Why the session could not be had, in the person's language; `fix` sends to Settings, `retry` offers « Try again ».
      const agentRefusal = (r) => {
        const code = (r !== null && r !== undefined && typeof r.code === 'string') ? r.code : ''
        const say = (fr, en, flags) => Object.assign({ note: kt(fr, en) }, flags)
        // The server's own refusal code, when the host passed a well-shaped one: shown as the real reason instead of a guessed one.
        const serverCode = (r !== null && r !== undefined && typeof r.serverCode === 'string' && /^[a-z0-9_.-]{1,64}$/.test(r.serverCode)) ? r.serverCode : null
        const serverRefusal = () => serverCode === null
          ? say('Le serveur Kybernos a refusé l’appel.', 'The Kybernos server refused the call.', {})
          : say('Le serveur Kybernos a refusé l’appel (' + serverCode + ').', 'The Kybernos server refused the call (' + serverCode + ').', {})
        if (code === 'not-signed-in') return say('Connecte-toi à Kybernos pour appeler avec l’agent complet, ou choisis « Par étages » dans Réglages › Appels audio et vidéo.', 'Sign in to Kybernos to call with the full agent, or choose “By stages” in Settings › Audio & Video Calls.', { fix: true })
        if (code === 'no-cloud') return say('Le module Kybernos Cloud ne tourne pas : l’agent complet en a besoin pour se connecter.', 'The Kybernos Cloud plugin is not running: the full agent needs it to sign in.', { fix: true })
        if (code === 'cloud-too-old') return say('Mets Kybernos à jour : cette version ne sait pas encore demander l’agent complet.', 'Update Kybernos: this version cannot ask for the full agent yet.', { fix: true })
        if (code === 'server-unreachable') return say('Le serveur Kybernos ne répond pas. Vérifie ta connexion internet, puis réessaie.', 'The Kybernos server is not answering. Check your internet connection, then try again.', { retry: true })
        if (code === 'agent-paused') return say('Cet agent est en pause. Relance-le dans ses autorisations.', 'This agent is paused. Start it again in its permissions.', {})
        if (code === 'agent-manager') return say('Cet agent n’a pas de responsable humain. Choisis-en un dans Agents IA.', 'This agent has no human manager. Choose one in AI Agents.', {})
        if (code === 'agent-budget') return say('Cet agent a utilisé son budget du mois. Change-le dans ses autorisations.', 'This agent has used its budget for this month. Change it in its permissions.', {})
        if (code === 'agent-unreadable') return say('Les limites de cet agent n’ont pas pu être lues.', 'The limits of this agent could not be read.', { retry: true })
        if (code === 'no-budget') return say('Le budget d’appels de ton compte est épuisé.', 'The call budget of your account is used up.', {})
        // The plan sentence belongs only to the server's own plan refusal (`call_not_in_plan`); a `not-in-plan` carrying any
        // other server code shows that real code instead. Without a server code (an older host) the sentence stands as before.
        if (code === 'not-in-plan') return (serverCode !== null && serverCode !== 'call_not_in_plan') ? serverRefusal() : say('Ton offre ne comprend pas l’agent complet.', 'Your plan does not include the full agent.', {})
        if (code === 'server-refused') return serverRefusal()
        if (code === 'server-too-old') return say('Ce serveur Kybernos ne propose pas encore l’agent complet.', 'This Kybernos server does not offer the full agent yet.', { fix: true })
        if (code === 'workspace-refused') return say('Tu n’es pas dans l’équipe choisie pour payer l’appel. Change d’équipe dans Kybernos, puis réessaie.', 'You are not in the team chosen to pay for the call. Switch team in Kybernos, then try again.', {})
        if (code === 'too-many') return say('Tu as atteint le nombre d’appels du jour. Réessaie' + waitFr(r) + '.', 'You have reached today’s number of calls. Try again' + waitEn(r) + '.', {})
        if (code === 'no-temporary') return say('Cet appel ne doit garder aucun texte, et Kybernos n’a pas pu ouvrir de conversation temporaire. Écris d’abord un message dans cette conversation, ou choisis « Tout garder » dans Réglages › Appels audio et vidéo.', 'This call must keep no text, and Kybernos could not open a temporary chat. Write a first message in this chat, or choose “Keep all” in Settings › Audio & Video Calls.', { fix: true })
        if (code === 'throttled') return say('Ton offre limite les appels pour le moment. Réessaie' + waitFr(r, ' dans un instant') + '.', 'Your plan limits calls for the moment. Try again' + waitEn(r, ' in a moment') + '.', { retry: true })
        if (code === 'call-in-progress') return say('Un appel est déjà ouvert sur ton compte (peut-être sur un autre appareil, ou un appel précédent qui se ferme). Réessaie' + waitFr(r, ' dans un instant') + '.', 'A call is already open on your account (maybe on another device, or an earlier call that is still closing). Try again' + waitEn(r, ' in a moment') + '.', { retry: true })
        if (code === 'agent-unavailable') return say('Le service de voix ne répond pas pour le moment. Rien n’est facturé : réessaie dans un instant.', 'The voice service is not answering right now. Nothing is billed: try again in a moment.', { retry: true })
        if (code === 'face-busy') return say('Tous les visages sont en appel en ce moment. Réessaie dans un instant.', 'Every face is in a call right now. Try again in a moment.', { retry: true })
        if (code === 'not-configured') return say('Le service d’appel n’est pas encore réglé sur le serveur Kybernos.', 'The call service is not set up on the Kybernos server yet.', {})
        return { note: (r !== null && r !== undefined && typeof r.error === 'string' && r.error !== '') ? r.error : kt('pas de session d’appel', 'no call session'), retry: code === 'server-error' || code === 'bad-session' }
      }

      // ── the Kybernos face of the "full agent" call ──
      // A websocket to Kybernos's face service (FlashHead on a rented card; its address and a short token come from the host, which got them from the server). The page sends it the
      // portrait once and the agent's voice as it comes; the service answers with chunks of the SAME voice and the picture that goes with it, and the voice is played from those chunks,
      // so the mouth and the sound cannot drift apart (it is the service that decides when each chunk plays). Chunk = u32 LE length of a JSON header, the header
      // { frames, audio, sizes[], keys[], codec: 'h264' | 'jpeg', ms, voiced, k }, `audio` bytes of 16 kHz PCM16, then the pictures (H.264 packets, or JPEG files).
      const FACE_SIZE = 512
      const FACE_FPS = 25
      const FACE_MAX_FRAMES = 250 // a hidden tab stops drawing: what piles up beyond ten seconds is dropped
      const FACE_LATE_MS = 240000 // a face that was not ready in time is still waited for this long (the card is already starting and billed): then the call stays voice only
      const FACE_WAIT_S = 25
      /** A picture (an address or a data: URL) cut to its centre square, 512 x 512, as the base64 of a PNG (no prefix). Throws when it cannot be read. */
      const portraitBase64 = async (src) => {
        const Img = window.Image
        if (typeof src !== 'string' || src === '' || typeof Img !== 'function') throw new Error('no portrait')
        const im = new Img()
        if (/^https?:/i.test(src)) im.crossOrigin = 'anonymous'
        im.src = src
        await im.decode()
        const w = im.naturalWidth
        const ht = im.naturalHeight
        if (!(w > 0 && ht > 0)) throw new Error('empty portrait')
        const side = Math.min(w, ht)
        const cv = document.createElement('canvas')
        cv.width = FACE_SIZE
        cv.height = FACE_SIZE
        cv.getContext('2d').drawImage(im, (w - side) / 2, (ht - side) / 2, side, side, 0, 0, FACE_SIZE, FACE_SIZE)
        const url = cv.toDataURL('image/png')
        const at = url.indexOf(',')
        if (at < 0) throw new Error('unreadable portrait')
        return url.slice(at + 1)
      }
      /** H.264 when the browser can decode it (WebCodecs), else JPEG pictures. */
      const faceCodec = async () => {
        try {
          const D = window.VideoDecoder
          if (typeof D !== 'function' || typeof window.EncodedVideoChunk !== 'function') return 'jpeg'
          if (typeof D.isConfigSupported === 'function') { const r = await D.isConfigSupported({ codec: 'avc1.42E01F' }); if (r === null || r === undefined || r.supported !== true) return 'jpeg' }
          return 'h264'
        } catch (e) { return 'jpeg' }
      }
      /**
       * d: { Sock, win, doc, url, token, image (base64 PNG), codec, audio: { now(), queuedUntil(), schedule(pcm, at, voiced) }, onState(name, info) }
       * onState: 'ready' | 'busy' | 'down' (never became ready) | 'lost' (was ready, then went away). Never throws.
       */
      const createKybernosFace = (d) => {
        let ws = null
        let closed = false
        let state = 'connecting'
        let decoder = null
        let frames = []
        let dropVoiced = false
        let timer = null
        let lastMs = 0
        const win = d.win
        const mk = (tag, style) => { const e = d.doc.createElement(tag); try { if (e.style !== undefined && style !== undefined) Object.assign(e.style, style) } catch (x) { /* a node without style */ } return e }
        const element = mk('div', { position: 'relative', width: '100%', height: '100%', background: '#16161A' })
        const canvas = mk('canvas', { width: '100%', height: '100%', objectFit: 'contain', display: 'block' })
        canvas.width = FACE_SIZE
        canvas.height = FACE_SIZE
        const veil = mk('div', { position: 'absolute', top: '0', left: '0', right: '0', bottom: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '16px', boxSizing: 'border-box', fontSize: '13px', lineHeight: '1.45', color: '#FFFFFF', opacity: '0.85' })
        veil.setAttribute('role', 'status')
        veil.setAttribute('data-kb', 'kybernos-call-face-veil')
        canvas.setAttribute('data-kb', 'kybernos-call-face')
        try { element.appendChild(canvas); element.appendChild(veil) } catch (e) { /* a fake DOM */ }
        const overlay = (text) => { try { veil.textContent = text; veil.hidden = text === '' ; if (veil.style !== undefined) veil.style.display = text === '' ? 'none' : 'flex' } catch (e) { /* gone */ } }
        const closePicture = (f) => { try { if (f !== undefined && f !== null && f.bmp !== undefined && typeof f.bmp.close === 'function') f.bmp.close() } catch (e) { /* closed */ } }
        const dropFrames = () => { const old = frames; frames = []; old.forEach(closePicture) }
        const say = (name, info) => { try { d.onState(name, info) } catch (e) { /* the call goes on */ } }
        const tick = () => {
          if (closed) return
          try {
            const now = d.audio.now()
            let cur = null
            while (frames.length > 0 && frames[0].t <= now) { if (cur !== null) closePicture(cur); cur = frames.shift() }
            if (cur !== null) { try { canvas.getContext('2d').drawImage(cur.bmp, 0, 0, FACE_SIZE, FACE_SIZE) } catch (e) { /* a picture that does not draw is skipped */ } closePicture(cur) }
            while (frames.length > FACE_MAX_FRAMES) closePicture(frames.shift())
          } catch (e) { /* the next tick draws */ }
          timer = typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame(tick) : setTimeout(tick, 40)
        }
        const stopTicks = () => { try { if (typeof win.cancelAnimationFrame === 'function' && typeof timer === 'number') win.cancelAnimationFrame(timer); clearTimeout(timer) } catch (e) { /* gone */ } timer = null }
        const makeDecoder = () => {
          if (d.codec !== 'h264') return null
          const dec = new win.VideoDecoder({
            output: (vf) => { if (closed || vf.timestamp < 0) closePicture({ bmp: vf }); else frames.push({ t: vf.timestamp / 1e6, bmp: vf }) },
            error: () => { if (!closed) lose('decode') }
          })
          dec.configure({ codec: 'avc1.42E01F', optimizeForLatency: true })
          return dec
        }
        const lose = (why) => {
          if (closed) return
          const was = state
          shut()
          say(was === 'ready' ? 'lost' : 'down', { why: why })
        }
        const shut = () => {
          closed = true
          stopTicks()
          try { if (decoder !== null && decoder.state !== 'closed') decoder.close() } catch (e) { /* closed */ }
          decoder = null
          dropFrames()
          try { if (ws !== null && (ws.readyState === 0 || ws.readyState === 1)) ws.close(1000, 'call ended') } catch (e) { /* closed */ }
        }
        const onChunk = (buf) => {
          if (typeof buf === 'string' || buf === null || buf === undefined || typeof buf.byteLength !== 'number' || buf.byteLength < 4) return
          const dv = new DataView(buf)
          const hl = dv.getUint32(0, true)
          if (hl <= 0 || hl > 65536 || 4 + hl > buf.byteLength) return
          const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)))
          const sizes = Array.isArray(h.sizes) ? h.sizes.filter((n) => Number.isInteger(n) && n >= 0) : []
          const audioBytes = Number.isInteger(h.audio) && h.audio >= 0 ? h.audio - (h.audio % 2) : 0
          const total = 4 + hl + audioBytes + sizes.reduce((a, b) => a + b, 0)
          if (total > buf.byteLength || sizes.length !== (Array.isArray(h.sizes) ? h.sizes.length : 0)) return
          let off = 4 + hl
          const pcm = new Int16Array(buf.slice(off, off + audioBytes))
          off += audioBytes
          lastMs = typeof h.ms === 'number' ? h.ms : lastMs
          const now = d.audio.now()
          const queued = d.audio.queuedUntil()
          // While the agent is quiet a chunk that would only lengthen the queue is dropped (its pictures are still decoded: H.264 pictures depend on each other).
          // After a barge-in, what the service had already made of the old speech is dropped too, until the agent speaks again.
          const drop = (h.voiced !== true && queued - now > 1.0) || (h.voiced === true && dropVoiced)
          const at = drop ? -1 : Math.max(queued, now + 0.2)
          if (h.codec === 'h264' && decoder !== null) {
            sizes.forEach((n, i) => {
              decoder.decode(new win.EncodedVideoChunk({ type: h.keys && h.keys[i] ? 'key' : 'delta', timestamp: drop ? -1 - i : Math.round((at + i / FACE_FPS) * 1e6), data: new Uint8Array(buf, off, n) }))
              off += n
            })
          } else if (!drop && typeof win.createImageBitmap === 'function') {
            const made = []
            for (const n of sizes) { made.push(win.createImageBitmap(new win.Blob([new Uint8Array(buf, off, n)], { type: 'image/jpeg' }))); off += n }
            Promise.all(made).then((bmps) => { if (closed) { bmps.forEach((b) => closePicture({ bmp: b })); return } bmps.forEach((bmp, i) => frames.push({ t: at + i / FACE_FPS, bmp: bmp })); frames.sort((a, b) => a.t - b.t) }).catch(() => { /* a picture that does not decode is skipped */ })
          }
          if (!drop && pcm.length > 0) d.audio.schedule(pcm, at, h.voiced === true)
        }
        const start = () => {
          try {
            decoder = makeDecoder()
            ws = new d.Sock(d.url + '?token=' + encodeURIComponent(d.token))
            ws.binaryType = 'arraybuffer'
            ws.onopen = () => {
              try { ws.send(JSON.stringify({ type: 'start', image: d.image, crop: true, codec: decoder !== null ? 'h264' : 'jpeg' })) } catch (e) { lose('send') }
            }
            ws.onmessage = (ev) => {
              if (closed) return
              try {
                if (typeof ev.data !== 'string') { onChunk(ev.data); return }
                const m = JSON.parse(ev.data)
                if (m === null || typeof m !== 'object') return
                if (m.type === 'busy') { shut(); state = 'busy'; say('busy', {}); return }
                if (m.type === 'ready') {
                  if (state === 'ready') return
                  state = 'ready'
                  overlay('')
                  tick()
                  say('ready', { model: typeof m.model === 'string' ? m.model : '', chunkMs: typeof m.chunk_ms === 'number' ? m.chunk_ms : 0, codec: typeof m.codec === 'string' ? m.codec : d.codec })
                  return
                }
                if (m.type === 'error') lose('server')
              } catch (e) { /* a broken message is skipped */ }
            }
            ws.onerror = () => { /* the close that follows says it */ }
            ws.onclose = (ev) => { if (!closed) lose(ev && ev.code !== undefined ? 'closed ' + String(ev.code) : 'closed') }
          } catch (e) { lose('start') }
        }
        return {
          element: element,
          start: start,
          overlay: overlay,
          isReady: () => state === 'ready' && !closed && ws !== null && ws.readyState === 1,
          /** The agent's voice (a Uint8Array of PCM16 16 kHz): handed to the service, which gives it back with the picture. False when it could not be handed. */
          feed: (bytes) => {
            if (state !== 'ready' || closed || ws === null || ws.readyState !== 1) return false
            try { dropVoiced = false; ws.send(bytes); return true } catch (e) { return false }
          },
          /** The person spoke over the agent: the service forgets what it had queued; what it already made is not played. */
          clear: () => {
            dropVoiced = true
            dropFrames()
            try { if (ws !== null && ws.readyState === 1) ws.send(JSON.stringify({ type: 'clear' })) } catch (e) { /* closed */ }
          },
          close: () => { if (!closed) { shut(); state = 'closed' } },
          lastMs: () => lastMs
        }
      }
      // Why the face could not be had, in the person's language. None of them stops the call: it goes on as voice only.
      const faceRefusal = (r) => {
        const code = (r !== null && r !== undefined && typeof r.code === 'string') ? r.code : ''
        // The server's own refusal code, when the host passed a well-shaped one: shown as the real reason instead of a guessed one.
        const serverCode = (r !== null && r !== undefined && typeof r.serverCode === 'string' && /^[a-z0-9_.-]{1,64}$/.test(r.serverCode)) ? r.serverCode : null
        const serverRefusal = () => serverCode === null
          ? kt('Le serveur Kybernos a refusé le visage : appel en voix seule.', 'The Kybernos server refused the face: voice only call.')
          : kt('Le serveur Kybernos a refusé le visage (' + serverCode + ') : appel en voix seule.', 'The Kybernos server refused the face (' + serverCode + '): voice only call.')
        if (code === 'no-budget') return kt('Le budget d’appels de ton compte est épuisé : appel en voix seule.', 'The call budget of your account is used up: voice only call.')
        // The plan sentence belongs only to the server's own plan refusal (`call_not_in_plan`); a `not-in-plan` carrying any
        // other server code shows that real code instead. Without a server code (an older host) the sentence stands as before.
        if (code === 'not-in-plan') return (serverCode !== null && serverCode !== 'call_not_in_plan') ? serverRefusal() : kt('Ton offre ne comprend pas le visage : appel en voix seule.', 'Your plan does not include the face: voice only call.')
        if (code === 'server-refused') return serverRefusal()
        if (code === 'too-many') return kt('Tu as atteint le nombre de visages du jour : appel en voix seule.', 'You have reached today’s number of faces: voice only call.')
        if (code === 'throttled') return kt('Ton offre limite les visages pour le moment : appel en voix seule.', 'Your plan limits faces for the moment: voice only call.')
        if (code === 'call-in-progress') return kt('Un visage est déjà ouvert sur ton compte : appel en voix seule.', 'A face is already open on your account: voice only call.')
        if (code === 'face-busy') return kt('Tous les visages sont en appel en ce moment : l’appel continue en voix seule.', 'Every face is in a call right now: this call goes on in voice only.')
        if (code === 'workspace-refused') return kt('Tu n’es pas dans l’équipe choisie pour payer le visage : appel en voix seule.', 'You are not in the team chosen to pay for the face: voice only call.')
        if (code === 'server-too-old') return kt('Ce serveur Kybernos ne propose pas encore le visage : appel en voix seule.', 'This Kybernos server does not offer the face yet: voice only call.')
        if (code === 'not-configured') return kt('Le visage n’est pas encore réglé sur le serveur Kybernos : appel en voix seule.', 'The face is not set up on the Kybernos server yet: voice only call.')
        if (code === 'server-unreachable') return kt('Le serveur du visage ne répond pas : appel en voix seule.', 'The face server is not answering: voice only call.')
        return kt('Le visage n’est pas disponible pour l’instant : appel en voix seule.', 'The face is not available right now: voice only call.')
      }

      const openAgent = async (o, status, stream) => {
        const video = o.mode === 'video' || (o.mode !== 'voice' && status.defaultMode === 'video')
        // Kybernos's own face: chosen by the surface (`o.face === 'kybernos'`) or, failing that, by Settings › Audio & Video Calls › Face. Only on a video call.
        const faceChoice = typeof o.face === 'string' && o.face !== '' ? o.face : (typeof status.faceProvider === 'string' ? status.faceProvider : 'none')
        const kybernosFace = video && faceChoice === 'kybernos'
        // The Kybernos face is DRAWN from a picture the surface gives (`o.portrait`): the role's portrait, or Kaby's own. Without one there is nothing to draw: no face is woken or paid for, and the panel says why.
        const hasPortrait = typeof o.portrait === 'string' && o.portrait.trim() !== ''
        const noPortraitNote = () => (o.agent === 'kaby'
          ? kt('Kaby n’a pas encore de portrait : appel en voix seule. Ajoutes-en un dans Kaby › Nom, portrait et voix (le visage est dessiné à partir de cette image).', 'Kaby has no portrait yet: voice only call. Add one in Kaby › Name, portrait and voice (the face is drawn from that picture).')
          : kt('Ce membre n’a pas encore de portrait : appel en voix seule. Ajoutes-en un sur sa page Persona (le visage est dessiné à partir de cette image).', 'This member has no portrait yet: voice only call. Add one on its Persona page (the face is drawn from that picture).'))
        // The card of the face takes minutes to start cold: it is woken now, at the click (the microphone was just granted), while the session is asked for. The host sends at most one wake a minute.
        if (kybernosFace && hasPortrait) { try { post('/face-wake', { agent: agentIdOf(o.agent) ?? undefined }).catch(() => {}) } catch (e) { /* the face is optional */ } }
        patch({ agentCall: true, note: kt('demande de la session à Kybernos…', 'asking Kybernos for a session…') })
        const got = await post('/agent-session', { language: typeof o.language === 'string' && o.language !== '' ? o.language : undefined, name: String(o.name ?? ''), purpose: o.purpose === 'test' ? 'test' : 'call', agent: agentIdOf(o.agent) ?? undefined, sessionId: typeof o.sessionId === 'string' ? o.sessionId : undefined, roleId: typeof o.roleId === 'string' ? o.roleId : undefined, kyberId: typeof o.kyberId === 'string' ? o.kyberId : undefined, uiLanguage: lang().slice(0, 2).toLowerCase() })
        if (got === null || got.ok !== true) {
          stopStream(stream)
          const down = got !== null && got !== undefined && got.down !== undefined
          const why = down ? { note: got.error, retry: got.down !== 'absent' } : agentRefusal(got)
          patch(Object.assign({ phase: 'error' }, why))
          return
        }
        // From here the server counts the call: whatever way it ends, it is told (see endCall).
        const callId = typeof got.callId === 'string' ? got.callId : null
        trackCall(callId)
        // Two endpoints of the speech service: the stream one (`start`, `media_*`) and the managed-agent one (`session_create`, `audio_*`, client tools), told apart by the host from the session's address.
        const v1 = got.protocol === 'v1'
        // Kybernos's face: its address and token are asked now, in the background, so the face can start at once (the call is voice only until it is ready).
        let faceInfo = null
        if (kybernosFace && hasPortrait) { try { faceInfo = post('/face-session', { purpose: o.purpose === 'test' ? 'test' : 'call', agent: agentIdOf(o.agent) ?? undefined }) } catch (e) { faceInfo = null } }
        const Ctx = window.AudioContext || window.webkitAudioContext
        const Sock = window.WebSocket
        if (typeof Ctx !== 'function' || typeof Sock !== 'function') {
          stopStream(stream)
          endCall(callId)
          patch({ phase: 'error', note: kt('ce navigateur ne sait pas faire un appel vocal', 'this browser cannot make a voice call') })
          return
        }
        patch({ note: kt('connexion à l’agent…', 'connecting to the agent…') })
        let ctx = null
        let ws = null
        const timers = []
        let stopTyping = null // the keyboard sound of a request to the assistant
        const endTyping = () => { if (stopTyping !== null) { try { stopTyping() } catch (e) { /* gone */ } stopTyping = null } if (!ended) patch({ typing: false }) }
        const playing = new Set()
        let nextAt = 0
        let streamId = 'kb-' + Math.random().toString(36).slice(2, 12)
        let acked = false
        let ended = false
        let faceRun = null // { onAudio, onClear, close } once the face stage is ready
        let kface = null // Kybernos's own face (createKybernosFace), from the moment it is asked for; it takes over the voice only once it is ready
        let voiceEnd = 0 // when the agent's voice (not the silence a face adds) stops playing
        let meter = null
        // Plays 16 kHz PCM from `at` (AudioContext time), queued behind what is already playing. `voiced`: it is speech (the silence a face adds does not make the agent « speaking »).
        const playPcm = (pcm, at, voiced) => {
          const buf = ctx.createBuffer(1, pcm.length, 16000)
          const ch = buf.getChannelData(0)
          for (let i = 0; i < pcm.length; i += 1) ch[i] = pcm[i] / 32768
          const node = ctx.createBufferSource()
          node.buffer = buf
          node.connect(ctx.destination)
          node.start(at)
          nextAt = at + buf.duration
          if (voiced) voiceEnd = nextAt
          playing.add(node)
          node.onended = () => { playing.delete(node) }
          return at
        }
        const teardown = async () => {
          ended = true
          if (stopTyping !== null) { try { stopTyping() } catch (e) { /* gone */ } stopTyping = null }
          for (const t of timers) { try { clearInterval(t); clearTimeout(t) } catch (e) { /* gone */ } }
          try { if (ws !== null && (ws.readyState === 0 || ws.readyState === 1)) ws.close(1000, 'session completed') } catch (e) { /* closed */ }
          playing.forEach((src) => { try { src.stop() } catch (e) { /* done */ } })
          playing.clear()
          if (faceRun !== null) { try { await faceRun.close() } catch (e) { /* the face is gone */ } faceRun = null }
          // The face's socket is closed at every end of a call (hang-up, error, cap): its card then goes off by itself after its idle delay.
          if (kface !== null) { try { kface.close() } catch (e) { /* the face is gone */ } kface = null }
          if (meter !== null) { try { meter.cleanup() } catch (e) { /* closed */ } meter = null }
          stopStream(stream)
          try { if (ctx !== null) await ctx.close() } catch (e) { /* closed */ }
          // The server stops the bill of the session (and of the face on it) now, at the real duration.
          await endCall(callId)
        }
        const fail = async (note, extra) => {
          if (ended) return
          await teardown()
          if (live !== null && live.agentCall === true) live = null
          patch(Object.assign({ phase: 'error', note: note }, extra ?? {}))
        }
        // The client tool `ask_agent`: the speech agent asks the person's own assistant (the call's session: its tools, skills and memory) through the host, and gets the answer back as the tool's result.
        const toolSentence = (code) => (code === 'timeout' ? 'The assistant did not answer in time. The work may still be running in the chat.' : code === 'no-session' ? 'This call has no session to ask.' : code === 'bad-request' ? 'The request was empty or too long.' : code === 'unreachable' || code === 'absent' ? 'The app could not be reached.' : 'The assistant could not be asked right now.')
        // A step that waits for the person's yes: its question is read out by the agent, and the words of the PERSON's own turn (the speech service's transcript) go to the host, which decides (voice-asks.mjs).
        // `armed`: the agent has finished asking it. Words said before that, or over it, answer nothing. The card stays on the screen all along.
        // `work`: the chat the requests go to. A call that keeps no text has a temporary one, made by the host (temporary.mjs).
        const work = typeof got.sessionId === 'string' ? got.sessionId : o.sessionId
        let toConfirm = null
        // The same question in the panel: a temporary chat has no page of its own, and what the voice may not allow is tapped here.
        const askPanel = (q) => patch({ question: q === null ? null : { text: q.text, answer: (tap) => { toConfirm = null; patch({ question: null }); post('/voice-said', { sessionId: work, confirm: q.id, tap: tap }).catch(() => {}) } } })
        let working = false // a request is being worked on: « stop » is listened for
        let spoke = false // the person said something since the last request: without it, a request is the speech agent's own idea (a web page it was read may have put it there)
        const turnEnded = (m) => {
          const text = typeof m.text === 'string' ? m.text.trim() : ''
          if (m.interrupted === true || m.ignored === true || text === '') return
          if (m.role === 'assistant') { if (toConfirm !== null && /[?\uff1f\u061f]/.test(text)) toConfirm.armed = true; return }
          if (m.role === 'user') spoke = true
          if (m.role !== 'user' || text.length > 200) return
          const asked = toConfirm !== null && toConfirm.armed ? toConfirm : null
          if (asked === null && !working) return
          post('/voice-said', Object.assign({ sessionId: work, words: text }, asked !== null ? { confirm: asked.id } : {})).then((out) => {
            if (out !== null && out !== undefined && (out.ok !== true || out.heard !== 'unclear') && toConfirm === asked) { toConfirm = null; if (!ended) askPanel(null) }
          }).catch(() => {})
        }
        const runTool = async (m) => {
          const id = typeof m.tool_call_id === 'string' ? m.tool_call_id.slice(0, 256) : ''
          if (id === '' || m.expects_response !== true) return // nothing waits for an answer
          const reply = (text, isError, errorType) => {
            if (ended) return
            try { ws.send(JSON.stringify(Object.assign({ type: 'client_tool_result', tool_call_id: id, result: String(text).slice(0, AGENT_RESULT_MAX), is_error: isError === true }, isError === true && typeof errorType === 'string' ? { error_type: errorType.slice(0, 64) } : {}))) } catch (e) { /* the call is ending */ }
          }
          if (m.tool_name !== 'ask_agent') { reply('This tool does not exist in the app.', true, 'unknown_tool'); return }
          const request = (m.parameters !== null && typeof m.parameters === 'object' && typeof m.parameters.request === 'string') ? m.parameters.request.trim().slice(0, 2000) : ''
          if (request === '') { reply('The request was empty.', true, 'bad_request'); return }
          if (typeof work !== 'string' || work === '') { reply(toolSentence('no-session'), true, 'no_session'); return }
          const was = state !== null ? state.note : ''
          patch({ typing: true, note: kt('l’assistant s’en occupe…', 'the assistant is working on it…') })
          if (stopTyping !== null) stopTyping()
          stopTyping = typingSound()
          working = true
          const own = spoke
          spoke = false
          const giveUp = new Promise((resolve) => { const t = setTimeout(() => resolve({ ok: false, code: 'timeout' }), AGENT_TOOL_MS); timers.push(t) })
          const out = await Promise.race([post('/agent-tool', { sessionId: work, request: request, own: own, callId: callId ?? undefined }), giveUp])
          endTyping()
          working = out !== null && out !== undefined && typeof out.status === 'string'
          if (!ended) askPanel(working && out.question !== null && typeof out.question === 'object' && typeof out.question.id === 'string' ? out.question : null)
          toConfirm = working && typeof out.confirm === 'string' ? { id: out.confirm, armed: false } : null
          if (!ended) patch({ note: working && out.status !== 'running' ? kt('une étape attend ton accord', 'a step is waiting for your yes') : was })
          if (out !== null && out !== undefined && out.ok === true && typeof out.text === 'string') reply(out.text, false)
          else {
            const why = out !== null && out !== undefined ? (out.code ?? out.down) : undefined
            reply(toolSentence(why), true, typeof why === 'string' ? why.replace(/[^a-z0-9_-]/g, '').slice(0, 40) : 'failed')
          }
        }
        try {
          try { ctx = new Ctx({ sampleRate: 16000 }) } catch (e) { ctx = new Ctx() }
          try { if (ctx.state === 'suspended') await ctx.resume() } catch (e) { /* the click that started the call already unlocks it */ }
          const src = ctx.createMediaStreamSource(stream)
          // The worklet makes the 16 kHz PCM the agent wants, whatever rate the browser gave the context.
          await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([AGENT_TAP], { type: 'text/javascript' })))
          const tap = new AudioWorkletNode(ctx, 'kbcl-tap')
          tap.port.onmessage = (ev) => {
            try { if (acked && ws !== null && ws.readyState === 1) ws.send(JSON.stringify(v1 ? { type: 'audio_input', audio: b64encode(new Uint8Array(ev.data)) } : { event: 'media_input', stream_id: streamId, media: { payload: b64encode(new Uint8Array(ev.data)) } })) } catch (e) { /* the call is ending */ }
          }
          src.connect(tap)
          // What the microphone hears, for the bar of the panel.
          try {
            const analyser = ctx.createAnalyser()
            analyser.fftSize = 512
            src.connect(analyser)
            const data = new Uint8Array(analyser.fftSize)
            const timer = setInterval(() => {
              try {
                analyser.getByteTimeDomainData(data)
                let sum = 0
                for (let i = 0; i < data.length; i += 1) { const v = (data[i] - 128) / 128; sum += v * v }
                if (meterEl !== null && meterEl.style) meterEl.style.transform = 'scaleX(' + Math.min(1, Math.max(0.02, Math.sqrt(sum / data.length) * 4)).toFixed(3) + ')'
              } catch (e) { /* the element is gone */ }
            }, 90)
            timers.push(timer)
            meter = { cleanup: () => { try { analyser.disconnect() } catch (e) { /* closed */ } } }
          } catch (e) { /* no meter: the call goes on */ }
          const url = got.url + '?cartesia_version=' + encodeURIComponent(got.version || '2026-08-14') + '&access_token=' + encodeURIComponent(got.token)
          ws = new Sock(url)
          // What this call REALLY has, said in the panel: the managed-agent endpoint with the `ask_agent` tool (the assistant's own tools and skills), or the phone-line agent (its instructions only).
          patch({ agentTools: v1 && Array.isArray(got.tools) && got.tools.indexOf('ask_agent') >= 0 })
          beginKybernosFace()
          live = {
            agentCall: true, meter: null, room: { disconnect: teardown, localParticipant: { setMicrophoneEnabled: (on) => { try { stream.getAudioTracks().forEach((t) => { t.enabled = on === true }) } catch (e) { /* no tracks */ } return Promise.resolve() } } },
            mic: { stop: async () => {} }
          }
          // The speaking state follows what is still queued to play.
          let speaking = false
          timers.push(setInterval(() => {
            try {
              const now = ctx.currentTime
              const is = voiceEnd > now + 0.02
              if (is !== speaking) { speaking = is; patch({ agentState: is ? 'speaking' : 'listening' }) }
            } catch (e) { /* closed */ }
          }, 150))
          if (typeof got.maxSeconds === 'number') {
            const cap = Math.min(got.maxSeconds, typeof status.limits === 'object' && status.limits !== null && typeof status.limits.maxMs === 'number' ? Math.round(status.limits.maxMs / 1000) : got.maxSeconds)
            timers.push(setTimeout(() => { if (!ended) hangUp(kt('durée maximale de l’appel atteinte', 'the call reached its maximum length')) }, cap * 1000))
            // Said before the end, so that nobody is cut off mid-sentence: a minute before (half the call when it is shorter than two).
            const lead = cap >= 120 ? 60 : Math.floor(cap / 2)
            if (lead >= 1) timers.push(setTimeout(() => { if (!ended) patch({ note: lead === 60 ? kt('il reste 1 minute d’appel', '1 minute of the call left') : kt('l’appel se termine dans ' + lead + ' s', 'the call ends in ' + lead + ' s') }) }, (cap - lead) * 1000))
          } else if (status.limits !== null && typeof status.limits === 'object' && typeof status.limits.maxMs === 'number') {
            timers.push(setTimeout(() => { if (!ended) hangUp(kt('durée maximale de l’appel atteinte', 'the call reached its maximum length')) }, status.limits.maxMs))
          }
          const ackTimer = setTimeout(() => { if (!acked) fail(kt('l’agent ne répond pas — réessaie dans un instant', 'the agent is not answering — try again in a moment'), { retry: true }) }, AGENT_ACK_MS)
          timers.push(ackTimer)
          ws.onopen = () => {
            try {
              if (v1) { ws.send(JSON.stringify({ type: 'session_create', audio: { input_format: 'pcm_16000', output_delivery: 'speaking_pace' } })); return } // who the agent is on this call was set by the server, on the session
              const start = { event: 'start', stream_id: streamId, config: { input_format: 'pcm_16000', output_audio_delivery: 'speaking_pace' } }
              if (typeof got.voiceId === 'string') start.config.voice_id = got.voiceId
              // Who the agent is on THIS call (the host built it from the role's or Kaby's instructions): the speech service applies it to this call only. Capped again here, a page never trusts a length.
              const agentOver = {}
              if (typeof got.introduction === 'string') agentOver.introduction = got.introduction
              if (typeof got.systemPrompt === 'string' && got.systemPrompt !== '') agentOver.system_prompt = got.systemPrompt.slice(0, AGENT_PROMPT_MAX)
              if (Object.keys(agentOver).length > 0) start.agent = agentOver
              ws.send(JSON.stringify(start))
            } catch (e) { fail(kt('connexion à l’agent impossible', 'could not talk to the agent'), { retry: true }) }
          }
          ws.onmessage = (ev) => {
            let m = null
            try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : '') } catch (e) { return }
            if (m === null || typeof m !== 'object') return
            // The managed-agent endpoint names its events differently; they are read as the stream endpoint's from here on.
            if (v1) {
              if (m.type === 'session_ready') m = { event: 'ack' }
              else if (m.type === 'audio_output') m = { event: 'media_output', media: { payload: m.audio } }
              else if (m.type === 'audio_output_clear') m = { event: 'clear' }
              else if (m.type === 'client_tool_call') { runTool(m); return }
              else if (m.type === 'turn_ended') { turnEnded(m); return }
              else if (m.type === 'error') { if (m.fatal !== true) return; m = { event: 'error', message: m.message } }
              else return // turn_started, turn_output_text_delta… (telemetry)
            }
            if (m.event === 'ack') {
              if (typeof m.stream_id === 'string' && m.stream_id !== '') streamId = m.stream_id
              if (acked) return
              acked = true
              try { clearTimeout(ackTimer) } catch (e) { /* gone */ }
              patch({ phase: 'live', startedAt: Date.now(), joined: true, agentState: 'listening', note: (typeof o.voiceNote === 'string' ? o.voiceNote : '') })
              cue('connected')
              startFace()
            } else if (m.event === 'media_output' && m.media !== null && typeof m.media === 'object' && typeof m.media.payload === 'string') {
              try {
                const bytes = b64decode(m.media.payload)
                const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2))
                if (pcm.length === 0) return
                // Once Kybernos's face is ready the voice goes THROUGH it (it gives the sound back with the picture, so the mouth and the voice cannot drift apart);
                // before that, and if the face goes away, the call is heard directly.
                if (kface !== null && kface.isReady() && kface.feed(bytes)) return
                const at = playPcm(pcm, Math.max(nextAt, ctx.currentTime + 0.05), true)
                if (faceRun !== null) { try { faceRun.onAudio(pcm, { at: at, seconds: pcm.length / 16000 }) } catch (e) { /* a face that fails does not stop the voice */ } }
              } catch (e) { /* a broken chunk is skipped */ }
            } else if (m.event === 'clear') {
              // The person spoke over the agent: what was queued is dropped (and the face is told).
              playing.forEach((n) => { try { n.stop() } catch (e) { /* done */ } })
              playing.clear()
              nextAt = 0
              voiceEnd = 0
              if (kface !== null) { try { kface.clear() } catch (e) { /* the face is gone */ } }
              if (faceRun !== null) { try { faceRun.onClear() } catch (e) { /* the face is gone */ } }
            } else if (m.event === 'error' || m.type === 'error') {
              fail(kt('l’agent a signalé une erreur', 'the agent reported an error') + (typeof m.message === 'string' && m.message !== '' ? ' — ' + m.message.slice(0, 120) : ''), { retry: true })
            }
          }
          ws.onerror = () => { if (!acked) fail(kt('impossible de joindre l’agent — vérifie ta connexion, puis réessaie', 'could not reach the agent — check your connection, then try again'), { retry: true }) }
          ws.onclose = () => {
            if (ended) return
            if (!acked) { fail(kt('l’agent a refusé la connexion — réessaie dans un instant', 'the agent refused the connection — try again in a moment'), { retry: true }); return }
            hangUp(kt('appel terminé', 'call ended'))
          }
        } catch (e) {
          await fail(kt('impossible de démarrer l’appel — ', 'could not start the call — ') + messageOf(e), { retry: true })
          return
        }
        // Kybernos's own face, started in the background as soon as the agent's socket is being opened. States the person sees: « the face is starting… » (on the picture area, with the
        // seconds, and under it), then the face; after the wait of Settings (25 s by default) « voice only for now, the face will show when ready »; a busy, refused or lost face is
        // a sentence and the call goes on as voice only. A face that comes after the wait still joins, up to FACE_LATE_MS (its card is already starting, and billed).
        function beginKybernosFace () {
          if (ended) return
          if (!hasPortrait) { patch({ mode: 'voice', faceNote: noPortraitNote() }); return }
          if (faceInfo === null) return
          const waitMs = Math.max(5, Math.min(240, Number.isInteger(status.faceWaitSeconds) ? status.faceWaitSeconds : FACE_WAIT_S)) * 1000
          const startedAt = Date.now()
          const starting = kt('Le visage démarre…', 'The face is starting…')
          let face = null
          let ready = false
          let over = false
          let quality = null
          const note = (text, mode) => { if (!ended) patch(Object.assign({ faceNote: text }, mode === undefined ? {} : { mode: mode })) }
          const voiceOnly = (text) => {
            over = true
            note(text, 'voice')
            const old = kface
            kface = null
            if (old !== null) { try { old.close() } catch (e) { /* gone */ } }
          }
          patch({ mode: 'video', faceNote: starting + ' ' + kt('(la voix marche déjà)', '(the voice already works)') })
          timers.push(setInterval(() => { try { if (face !== null && !ready && !over) face.overlay(starting + ' ' + String(Math.round((Date.now() - startedAt) / 1000)) + ' s') } catch (e) { /* gone */ } }, 1000))
          timers.push(setTimeout(() => {
            if (ready || over || ended) return
            note(kt('Le visage n’est pas encore prêt : l’appel continue en voix seule. Il s’affichera dès qu’il sera prêt.', 'The face is not ready yet: the call goes on as voice only. It will show as soon as it is ready.'), 'voice')
          }, waitMs))
          timers.push(setTimeout(() => {
            if (ready || over || ended) return
            voiceOnly(kt('Le visage n’a pas démarré à temps : l’appel reste en voix seule.', 'The face did not start in time: the call stays voice only.'))
          }, Math.max(FACE_LATE_MS, waitMs + 30000)))
          const onState = (name, info) => {
            if (ended || over) return
            if (name === 'ready') {
              ready = true
              const lower = quality !== null && quality.asked === 'high' && quality.served !== 'high'
              note(lower ? kt('La haute qualité n’est pas disponible pour l’instant : visage Fluide.', 'High quality is not available right now: Smooth face.') : '', 'video')
            } else if (name === 'busy') voiceOnly(kt('Tous les visages sont en appel en ce moment : l’appel continue en voix seule.', 'Every face is in a call right now: this call goes on in voice only.'))
            else if (name === 'lost') voiceOnly(kt('Le visage s’est arrêté : l’appel continue en voix seule.', 'The face stopped: the call goes on as voice only.'))
            else voiceOnly(kt('Le visage n’a pas pu démarrer : appel en voix seule.', 'The face could not start: voice only call.'))
          }
          ;(async () => {
            const both = await Promise.all([faceInfo, portraitBase64(o.portrait).catch(() => null)])
            const sess = both[0]
            const image = both[1]
            if (ended || over) return
            if (sess === null || sess === undefined || sess.ok !== true) { voiceOnly(faceRefusal(sess)); return }
            if (image === null) { voiceOnly(kt('Pas de portrait pour ce visage : appel en voix seule.', 'No portrait for this face: voice only call.')); return }
            const codec = await faceCodec()
            if (ended || over) return
            quality = { asked: sess.asked, served: sess.quality }
            face = createKybernosFace({
              Sock: Sock, win: window, doc: document, url: sess.url, token: sess.token, image: image, codec: codec, onState: onState,
              audio: { now: () => ctx.currentTime, queuedUntil: () => nextAt, schedule: (pcm, at, voiced) => playPcm(pcm, at, voiced) }
            })
            kface = face
            try { if (audioHost !== null && typeof audioHost.appendChild === 'function') audioHost.appendChild(face.element) } catch (e) { /* no place for it */ }
            face.overlay(starting)
            face.start()
          })().catch(() => { if (!ended && !over) voiceOnly(kt('Le visage n’a pas pu démarrer : appel en voix seule.', 'The face could not start: voice only call.')) })
        }
        // The face, when a stage is registered: started once the agent answered, in the background; until it is ready the call is voice only.
        function startFace () {
          if (!video || kybernosFace) return
          const stage = faceStages.values().next().value
          if (stage === undefined) { patch({ mode: 'voice', note: kt('Le visage n’est pas encore disponible : appel en voix seule.', 'The face is not available yet: voice only call.') }); return }
          patch({ note: kt('le visage démarre… (la voix marche déjà)', 'the face is starting… (the voice already works)') })
          Promise.resolve().then(() => stage.start({ sampleRate: 16000, container: audioHost, language: typeof o.language === 'string' ? o.language : '', name: String(o.name ?? '') }))
            .then((run) => {
              if (ended || run === null || typeof run !== 'object' || typeof run.onAudio !== 'function') { try { if (run && typeof run.close === 'function') run.close() } catch (e) { /* gone */ } return }
              faceRun = { onAudio: run.onAudio, onClear: typeof run.onClear === 'function' ? run.onClear : () => {}, close: typeof run.close === 'function' ? run.close : () => {} }
              try { if (run.element && audioHost !== null && typeof audioHost.appendChild === 'function') audioHost.appendChild(run.element) } catch (e) { /* no place for it */ }
              patch({ note: '' })
            })
            .catch(() => { patch({ mode: 'voice', note: kt('Le visage n’a pas pu démarrer : appel en voix seule.', 'The face could not start: voice only call.') }) })
        }
      }

      // ── the panel ──
      const css = {
        card: { position: 'fixed', right: '20px', bottom: '20px', zIndex: 1000, width: '340px', boxSizing: 'border-box', background: 'var(--dsw-alias-bg-layer-2, #FFFFFF)', color: 'var(--dsw-alias-label-primary, #16161A)', border: '1px solid var(--dsw-alias-border-l2, #E4E4E4)', borderRadius: '14px', boxShadow: '0 18px 48px rgba(0,0,0,0.22)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '10px' },
        row: { display: 'flex', alignItems: 'center', gap: '10px' },
        badge: { width: '38px', height: '38px', borderRadius: '10px', background: 'var(--dsw-alias-label-primary, #16161A)', color: 'var(--dsw-alias-bg-layer-2, #FFFFFF)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '12px' },
        col: { display: 'flex', flexDirection: 'column', gap: '2px', flexGrow: 1, minWidth: 0 },
        name: { fontSize: '14px', fontWeight: 700 },
        mono: { fontFamily: 'ui-monospace,SFMono-Regular,Menlo,monospace', fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary, #6B7280)' },
        note: { fontSize: '12px', lineHeight: 1.45, color: 'var(--dsw-alias-label-secondary, #6B7280)' },
        hangUp: { height: '30px', padding: '0 12px', borderRadius: '8px', border: 'none', background: '#DC2626', color: '#FFFFFF', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer' },
        ghost: { height: '30px', padding: '0 12px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-l2, #E4E4E4)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '12.5px' },
        lines: { display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '120px', overflow: 'auto' },
        line: { fontSize: '12.5px', lineHeight: 1.45 }
      }
      const seconds = (s) => (s.startedAt === null ? 0 : Math.max(0, Math.round((Date.now() - s.startedAt) / 1000)))
      const clock = (sec) => String(Math.floor(sec / 60)) + ':' + String(sec % 60).padStart(2, '0')

      // The one word for where the call is: [kind (drives the colours and the animation), label].
      const moodOf = (s) => {
        if (s.phase === 'error') return ['err', kt('erreur', 'error')]
        if (s.phase === 'ended') return ['off', kt('terminé', 'ended')]
        if (s.phase !== 'live') return ['warn', kt('préparation…', 'preparing…')]
        if (s.joined !== true) return ['warn', kt('connexion à l’assistant…', 'connecting to the assistant…')]
        if (s.agentState === 'speaking') return ['speak', kt('parle', 'speaking')]
        if (s.typing === true) return ['work', kt('tape au clavier…', 'typing…')]
        if (s.working === true || s.agentState === 'thinking') return ['work', kt('réfléchit…', 'thinking…')]
        return ['ok', kt('à l’écoute', 'listening')]
      }

      const Panel = () => {
        const [, rerender] = React.useReducer((n) => n + 1, 0)
        React.useEffect(() => {
          subscribers.add(rerender)
          return () => { subscribers.delete(rerender) }
        }, [])
        React.useEffect(() => {
          if (typeof document === 'undefined' || state === null || view.full !== true) return undefined
          const onKey = (e) => { if (e.key === 'Escape') toggleFull() }
          document.addEventListener('keydown', onKey)
          return () => document.removeEventListener('keydown', onKey)
        }, [state === null ? null : view.full])
        // The clock ticks while the call is live (the state itself does not change every second).
        React.useEffect(() => {
          if (state === null || state.phase !== 'live') return undefined
          const id = setInterval(rerender, 1000)
          return () => clearInterval(id)
        }, [state === null ? null : state.phase])
        if (state === null) return null
        const s = state
        const isLive = s.phase === 'live'
        // Why nobody answers is said first: the worker that did not start, then the one that could not be woken.
        const note = (s.agent !== null && s.agent !== undefined && s.agent.running === false && typeof s.agent.error === 'string')
          ? (kt('agent non démarré : ', 'worker not started: ') + s.agent.error)
          : ((s.agent !== null && s.agent !== undefined && s.agent.dispatched === false && s.agent.dispatchError !== undefined)
            ? (isLineDown(s.agent.dispatchError) ? lineDownNote() : (kt('l’assistant n’a pas pu être appelé : ', 'the assistant could not be called: ') + String(s.agent.dispatchError)))
            : ((isLive && s.joined !== true && s.agent !== null && s.agent !== undefined && s.agent.dispatched === true && seconds(s) >= 15)
              ? kt('personne n’a rejoint l’appel : le worker est peut-être saturé ou arrêté. Raccroche et rappelle ; sinon voir kybernos/logs/appel-agent.log', 'nobody joined the call: the worker may be busy or stopped. Hang up and call again; if it repeats, see kybernos/logs/appel-agent.log')
              : ((typeof s.note === 'string') ? s.note : '')))
        const mood = moodOf(s)
        const video = s.mode === 'video'
        const full = video && view.full === true
        // A voice call keeps its small card; a video call opens wider and can be dragged wider, or filled to the whole window.
        const cardStyle = full
          ? Object.assign({}, css.card, { top: '16px', left: '16px', right: '16px', bottom: '16px', width: 'auto' })
          : Object.assign({}, css.card, { width: (video ? videoWidth() : VOICE_W) + 'px', maxWidth: 'calc(100vw - 40px)' })
        const mediaStyle = !video
          ? { height: '0px', borderRadius: '10px', overflow: 'hidden', background: '#16161A' }
          : (full
            ? { flex: '1 1 0', minHeight: '0px', borderRadius: '10px', overflow: 'hidden', background: '#16161A' }
            : { aspectRatio: '16 / 9', maxHeight: 'calc(100vh - 230px)', borderRadius: '10px', overflow: 'hidden', background: '#16161A' })
        const node = h('div', { role: 'dialog', 'aria-label': kt('Panneau d’appel', 'Call panel'), 'data-kb': 'kybernos-call-panel', 'data-state': mood[0], 'data-full': full ? 'true' : 'false', style: cardStyle }, [
          video && !full ? h('button', { key: 'grip', type: 'button', className: 'kbcl-grip', 'data-act': 'resize', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': kt('Redimensionner la fenêtre d’appel (glisser, ou flèches du clavier)', 'Resize the call window (drag, or the arrow keys)'), title: kt('Glisser pour agrandir ou réduire', 'Drag to make it larger or smaller'), onPointerDown: startDrag, onKeyDown: gripKey }) : null,
          h('div', { key: 'head', style: css.row }, [
            h('span', { key: 'badge', style: css.badge }, s.mode === 'video' ? 'VID' : 'AUD'),
            h('div', { key: 'who', style: css.col }, [
              h('span', { key: 'n', style: css.name }, s.name),
              h('span', { key: 'p', className: 'kbcl-status', 'data-state': mood[0], role: 'status', 'aria-live': 'polite' }, [h('i', { key: 'd', className: 'kbcl-dot' }), mood[1] + (isLive ? ' · ' + clock(seconds(s)) : '')])
            ]),
            (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { key: 'help', id: 'kybernos-call' }) : null),
            video ? h('button', { key: 'full', type: 'button', className: 'kbcl-hbtn', 'data-act': 'panel-full', 'aria-pressed': full ? 'true' : 'false', 'aria-label': full ? kt('Réduire la fenêtre', 'Make the window smaller') : kt('Plein écran', 'Full screen'), title: full ? kt('Réduire la fenêtre (Échap)', 'Make the window smaller (Esc)') : kt('Plein écran', 'Full screen'), onClick: toggleFull }, Ico(full ? 'shrink' : 'expand', 16)) : null,
            // A call that never started has nothing to hang up: the same button closes the panel, and says so.
            h('button', { key: 'hang', type: 'button', 'data-act': 'hangup', 'aria-label': s.phase === 'error' ? kt('Fermer', 'Close') : kt('Raccrocher', 'Hang up'), onClick: () => hangUp(), style: css.hangUp }, s.phase === 'error' ? kt('Fermer', 'Close') : kt('Raccrocher', 'Hang up'))
          ]),
          note !== '' ? h('span', { key: 'note', style: css.note }, note) : null,
          isLive && s.question !== null && s.question !== undefined ? h('div', { key: 'ask', className: 'kbcl-block', role: 'group', 'aria-label': kt('Accord demandé', 'Approval needed'), 'data-kb': 'kybernos-call-question' }, [
            h('span', { key: 't', style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 160, overflowY: 'auto' } }, String(s.question.text)),
            h('div', { key: 'b', className: 'kbcl-row' }, [
              h('button', { key: 'y', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'question-allow', onClick: () => s.question.answer('allow') }, kt('Autoriser', 'Allow')),
              h('button', { key: 'n', type: 'button', className: 'kbcl-btn', 'data-act': 'question-reject', onClick: () => s.question.answer('reject') }, kt('Refuser', 'Reject'))
            ])
          ]) : null,
          typeof s.faceNote === 'string' && s.faceNote !== '' ? h('span', { key: 'facenote', style: css.note, 'data-kb': 'kybernos-call-face-note' }, s.faceNote) : null,
          s.retry === true ? h('button', { key: 'retry', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'retry', style: { alignSelf: 'flex-start' }, onClick: () => open(lastOpen) }, kt('Réessayer', 'Try again')) : null,
          s.fix === true ? h('button', { key: 'fix', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'open-settings', style: { alignSelf: 'flex-start' }, onClick: () => { setState(null); openCallSettings({ tab: 'setups' }) } }, kt('Ouvrir Réglages › Appels audio et vidéo', 'Open Settings › Audio & Video Calls')) : null,
          // Once the call is live: what the microphone hears (left), and what the assistant is doing (right).
          isLive ? h('div', { key: 'act', className: 'kbcl-activity', 'data-state': mood[0] }, [
            h('span', { key: 'w', className: 'kbcl-who' }, kt('Toi', 'You')),
            h('span', { key: 'm', className: 'kbcl-meter', 'aria-hidden': 'true' }, h('span', { className: 'kbcl-meter-fill', ref: (el) => { meterEl = el } })),
            h('span', { key: 'b', className: 'kbcl-bars', 'aria-hidden': 'true' }, [h('i', { key: 1 }), h('i', { key: 2 }), h('i', { key: 3 }), h('i', { key: 4 })])
          ]) : null,
          h('div', { key: 'media', ref: (el) => { audioHost = el }, 'data-kb': 'kybernos-call-media', style: mediaStyle }),
          s.lines.length > 0 ? h('div', { key: 'lines', style: css.lines }, s.lines.map((l, i) => h('span', { key: i, style: css.line }, l))) : null,
          (isLive && Array.isArray(s.mics) && s.mics.length > 1) ? h('select', { key: 'mic', 'data-act': 'mic', 'aria-label': kt('Micro', 'Microphone'), className: 'kbcl-in', value: s.micId, onChange: (e) => switchMic(e.target.value) },
            s.mics.map((m) => h('option', { key: m.id, value: m.id }, m.label))) : null,
          isLive ? h('div', { key: 'tools', style: Object.assign({}, css.row, { flexWrap: 'wrap' }) }, [
            h('button', { key: 'mute', type: 'button', 'data-act': 'mute', onClick: toggleMute, style: css.ghost }, s.muted === true ? kt('Réactiver', 'Unmute') : kt('Couper le micro', 'Mute me')),
            h('button', { key: 'snd', type: 'button', 'data-act': 'sounds', 'aria-pressed': s.sounds === true ? 'true' : 'false', title: kt('Petits sons : connexion, « j’ai entendu », fin d’appel', 'Small sounds: connected, “heard you”, call ended'), onClick: toggleSounds, style: css.ghost }, s.sounds === true ? kt('Sons : oui', 'Sounds: on') : kt('Sons : non', 'Sounds: off')),
            // By stages, what is said is a real turn of the session; the full agent keeps its own conversation (nothing enters the thread).
            s.agentCall === true
              ? h('span', { key: 'hint', style: css.mono, 'data-kb': 'kybernos-call-agent-limits', 'data-agent': s.agentTools === true ? 'app' : 'phone' }, s.agentTools === true
                ? kt('agent vocal : utilise ses outils (ask_agent)', 'voice agent: uses its tools (ask_agent)')
                : kt('agent vocal : suit les consignes du rôle, sans ses outils', 'voice agent: follows the role’s instructions, without its tools'))
              : h('span', { key: 'hint', style: css.mono }, kt('ce qui se dit ici entre dans le fil', 'what is said here enters the thread'))
          ]) : null
        ])
        const canPortal = ReactDOM !== null && ReactDOM !== undefined && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body
        return canPortal ? ReactDOM.createPortal(node, document.body) : node
      }

      // ── the styles (one <style>, removed when the plugin stops) ──
      const T = {
        line: 'var(--dsw-alias-border-l2,rgba(255,255,255,.12))', text: 'var(--dsw-alias-label-primary,#f9fafb)',
        mute: 'var(--dsw-alias-label-secondary,#adb2b8)', faint: 'var(--dsw-alias-label-tertiary,#8b9096)',
        layer: 'var(--dsw-alias-bg-layer-2,#2a2b2d)', hover: 'var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))',
        ok: 'var(--dsw-alias-state-success-primary,#22c55e)', warn: 'var(--dsw-alias-state-warn-primary,#f59e0b)',
        err: 'var(--dsw-alias-state-error-primary,#f25a5a)', brand: 'var(--dsw-alias-brand-primary,#7aaaff)', info: 'var(--dsw-alias-state-info-primary,#3b82f6)'
      }
      const CSS = `
html[data-kb-touch="on"] [data-kb="kybernos-call-panel"]{left:0!important;right:0!important;bottom:0!important;padding-bottom:calc(16px + var(--kb-sab,env(safe-area-inset-bottom,0px)))!important}
.kbcl-page{display:flex;flex-direction:column;gap:16px;max-width:780px;color:${T.text};font-size:14px}
.kbcl-sub{font-size:12.5px;line-height:1.5;color:${T.mute}}
.kbcl-block{border:1px solid ${T.line};border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.kbcl-block h3{margin:0;font-size:14px;font-weight:700}
.kbcl-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.kbcl-grow{flex:1;min-width:0}
.kbcl-lab{font-size:12px;font-weight:600;color:${T.mute}}
.kbcl-in{box-sizing:border-box;height:32px;min-width:0;border:1px solid ${T.line};border-radius:8px;padding:0 10px;background:transparent;color:${T.text};font:inherit;font-size:13px}
.kbcl-in:focus-visible{outline:2px solid ${T.brand};outline-offset:1px}
.kbcl-in option{background:${T.layer};color:${T.text}}
.kbcl-num{width:72px;text-align:center}
.kbcl-btn{appearance:none;height:32px;padding:0 12px;border:1px solid ${T.line};border-radius:8px;background:transparent;color:${T.text};font:inherit;font-size:12.5px;cursor:pointer}
.kbcl-btn:hover{background:${T.hover}}
.kbcl-btn:disabled{opacity:.5;cursor:not-allowed}
.kbcl-btn.kbcl-pri{background:${T.text};color:var(--dsw-alias-bg-layer-1,#111);border-color:${T.text}}
.kbcl-btn.kbcl-red{color:${T.err};border-color:${T.err}}
.kbcl-btn:focus-visible{outline:2px solid ${T.brand};outline-offset:1px}
.kbcl-btn[aria-pressed="true"]{background:${T.hover};border-color:${T.text};font-weight:600}
.kbcl-chip{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 8px;border-radius:999px;border:1px solid ${T.line};font-size:11px;color:${T.mute}}
.kbcl-chip i{width:6px;height:6px;border-radius:50%;background:currentColor;display:inline-block}
.kbcl-chip.kbcl-ok{color:${T.ok};border-color:${T.ok}}
.kbcl-chip.kbcl-warn{color:${T.warn};border-color:${T.warn}}
.kbcl-chip.kbcl-err{color:${T.err};border-color:${T.err}}
/* Light scheme: the state tokens are fills (green 2.3:1, amber 2.2:1 on white); the ink is mixed toward the text colour. */
body:not([data-ds-dark-theme]) .kbcl-chip.kbcl-ok{color:color-mix(in srgb,${T.ok} 55%,var(--dsw-alias-label-primary))}
body:not([data-ds-dark-theme]) .kbcl-chip.kbcl-warn{color:color-mix(in srgb,${T.warn} 50%,var(--dsw-alias-label-primary))}
.kbcl-notice{font-size:12.5px;padding:8px 12px;border-radius:8px;border:1px solid ${T.line};color:${T.mute}}
.kbcl-notice.kbcl-bad{border-color:${T.err};color:${T.err}}
.kbcl-check{display:flex;gap:10px;align-items:flex-start;font-size:13px;line-height:1.5}
.kbcl-check input{margin-top:3px}
@keyframes kbcl-blink{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes kbcl-ring{0%{box-shadow:0 0 0 0 currentColor}100%{box-shadow:0 0 0 7px transparent}}
@keyframes kbcl-bar{0%,100%{height:25%}50%{height:100%}}
@keyframes kbcl-think{0%,100%{height:25%;opacity:.35}50%{height:55%;opacity:1}}
.kbcl-status{display:inline-flex;align-items:center;gap:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:${T.mute}}
.kbcl-dot{width:8px;height:8px;border-radius:50%;background:currentColor;display:inline-block;flex:none}
.kbcl-status[data-state="ok"]{color:${T.ok}}
.kbcl-status[data-state="speak"]{color:${T.ok}}
.kbcl-status[data-state="speak"] .kbcl-dot{animation:kbcl-ring 1.1s ease-out infinite}
.kbcl-status[data-state="work"]{color:${T.info}}
.kbcl-status[data-state="work"] .kbcl-dot{animation:kbcl-blink .9s ease-in-out infinite}
.kbcl-status[data-state="warn"]{color:${T.warn}}
.kbcl-status[data-state="warn"] .kbcl-dot{animation:kbcl-blink 1s ease-in-out infinite}
.kbcl-status[data-state="err"]{color:${T.err}}
.kbcl-activity{display:flex;align-items:center;gap:10px}
.kbcl-who{font-size:11.5px;color:${T.mute};flex:none}
.kbcl-meter{flex:1;height:6px;border-radius:3px;background:${T.line};overflow:hidden;min-width:60px}
.kbcl-meter-fill{display:block;width:100%;height:100%;border-radius:3px;background:${T.ok};transform-origin:left center;transform:scaleX(.02);transition:transform 90ms linear}
.kbcl-bars{display:inline-flex;align-items:flex-end;gap:2px;height:16px;flex:none}
.kbcl-bars i{width:3px;height:25%;border-radius:2px;background:${T.faint};display:block}
.kbcl-activity[data-state="speak"] .kbcl-bars i{background:${T.ok};animation:kbcl-bar .8s ease-in-out infinite}
.kbcl-activity[data-state="work"] .kbcl-bars i{background:${T.info};animation:kbcl-think 1.1s ease-in-out infinite}
.kbcl-bars i:nth-child(2){animation-delay:.15s!important}
.kbcl-bars i:nth-child(3){animation-delay:.3s!important}
.kbcl-bars i:nth-child(4){animation-delay:.45s!important}
.kbcl-activity[data-state="ok"] .kbcl-bars i{background:${T.ok}}
.kbcl-grip{appearance:none;position:absolute;top:-1px;left:-1px;width:22px;height:22px;padding:0;border:0;border-radius:14px 0 8px 0;background:transparent;cursor:nwse-resize;touch-action:none}
.kbcl-grip::before{content:"";position:absolute;top:5px;left:5px;width:9px;height:9px;border-top:2px solid ${T.faint};border-left:2px solid ${T.faint};border-radius:3px 0 0 0}
.kbcl-grip:hover::before,.kbcl-grip:focus-visible::before{border-color:${T.text}}
.kbcl-grip:focus-visible{outline:2px solid ${T.brand};outline-offset:1px}
.kbcl-hdr{position:relative;display:flex;align-items:center;gap:4px;margin-left:auto;order:99}
[class*="_headerActions"]:has(.kbcl-hdr){flex:1 1 auto}
.kbcl-hbtn{appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;min-width:30px;padding:0 6px;box-sizing:border-box;border:1px solid transparent;border-radius:9px;background:transparent;color:${T.mute};cursor:pointer;font:inherit;font-size:12.5px;transition:background .12s,color .12s}
.kbcl-hbtn:hover:not(:disabled){background:${T.hover};color:${T.text}}
.kbcl-hbtn:focus-visible{outline:2px solid ${T.brand};outline-offset:1px}
.kbcl-hbtn:disabled{opacity:.4;cursor:default}
.kbcl-hbtn.kbcl-hlive{background:#DC2626;color:#FFFFFF;padding:0 10px}
/* The call is ONE phone button (batch 6): video call and call settings are rows of the chat menu; the two below are the phone sheet's only. */
.kbcl-flat{display:none}
@keyframes kbcl-spin{to{transform:rotate(360deg)}}
.kbcl-prov a{color:${T.brand}}
/* The page help: the « ? How it works » pill of every other page (the Suite's pill, in kybernos-hub). */
.kbcl-hl{appearance:none;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:44px;height:44px;margin:0;padding:0;border:0;border-radius:12px;background:transparent;color:color-mix(in srgb,var(--dsw-alias-label-primary,currentColor) 55%,transparent);font:inherit;cursor:pointer}
.kbcl-hl:hover,.kbcl-hl[aria-expanded="true"]{color:var(--dsw-alias-label-primary)}
.kbcl-hl:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.kbcl-hq{display:inline-flex;align-items:center;justify-content:center;flex:none;line-height:0}
.kbcl-hq>svg{display:block;width:18px;height:18px}
.kbcl-helpbox{display:flex;flex-direction:column;gap:4px;font-size:12.5px;line-height:1.5;color:${T.text};background:${T.hover};border-radius:10px;padding:10px 14px}
.kbcl-helplead{font-size:14px;line-height:1.5;color:${T.text};margin-bottom:4px}
.kbcl-slots{display:flex;flex-direction:column;gap:8px}
.kbcl-slot{border:1px solid ${T.line};border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:8px}
.kbcl-found{border:1px dashed ${T.brand};border-radius:12px;padding:10px 14px;display:flex;flex-direction:column;gap:2px}
.kbcl-prov{border:1px solid ${T.line};border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.kbcl-kcard{cursor:pointer}
.kbcl-kdot{width:7px;height:7px;border-radius:50%;margin-left:8px;flex:none;background:var(--dsw-alias-state-success-primary)}
.kbcl-nokey{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.kbcl-keyline{align-items:center;gap:8px}
.kbcl-f{display:flex;flex-direction:column;gap:5px}
.kbcl-foot{border-top:1px solid ${T.line};padding-top:12px}
.kbcl-hic-ok{color:${T.ok}}
.kbcl-hic-warn{color:${T.warn}}
.kbcl-hic-bad{color:${T.err}}
.kbcl-hic-run{animation:kbcl-spin 1s linear infinite}
@media (prefers-reduced-motion:reduce){.kbcl-hbtn{transition:none}.kbcl-status .kbcl-dot,.kbcl-bars i,.kbcl-hic-run{animation:none!important}}
/* Setups (2026-12-06): like Settings › Kybernos Connect, tiles then a list and the selected setup's page. */
.kbcl-page.kbcl-wide{max-width:1120px}
.kbcl-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid ${T.line};border-radius:12px;overflow:hidden}
.kbcl-st{display:flex;flex-direction:column;gap:3px;padding:8px 12px;min-width:0;border-left:1px solid ${T.line}}
.kbcl-st:first-child{border-left:0}
.kbcl-st-l{font-size:11.5px;color:${T.mute}}
.kbcl-st-v{display:flex;align-items:baseline;gap:4px;min-width:0;font-size:12px;color:${T.faint};white-space:nowrap}
.kbcl-st-v b{font-size:15px;font-weight:700;color:${T.text}}
.kbcl-st-name{overflow:hidden;text-overflow:ellipsis}
.kbcl-st-c{height:22px;display:flex;align-items:flex-end;min-width:0}
.kbcl-hbar{display:flex;gap:2px;width:100%;height:6px;margin-bottom:4px;border-radius:999px;overflow:hidden;background:${T.hover}}
.kbcl-hbar i{display:block;height:100%}
.kbcl-hbar i[data-state="ok"]{background:${T.ok}}
.kbcl-hbar i[data-state="warn"]{background:${T.warn}}
.kbcl-hbar i[data-state="no"]{background:${T.faint};opacity:.5}
.kbcl-adots{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:3px}
.kbcl-adots i{width:9px;height:9px;border-radius:50%;border:1.5px solid ${T.brand};box-sizing:border-box}
.kbcl-adots i[data-on="true"]{background:${T.brand}}
.kbcl-spark{display:flex;align-items:flex-end;gap:2px;width:100%;height:22px}
.kbcl-spark i{flex:1;min-width:2px;border-radius:2px 2px 0 0;background:linear-gradient(to top,color-mix(in srgb,${T.info} 70%,transparent),color-mix(in srgb,${T.brand} 70%,transparent))}
.kbcl-spark i[data-today="true"]{background:linear-gradient(to top,${T.info},${T.brand})}
.kbcl-st .kbcl-mini{margin-bottom:3px}
@media (max-width:640px){.kbcl-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.kbcl-st:nth-child(3){border-left:0}.kbcl-st:nth-child(n+3){border-top:1px solid ${T.line}}}
.kbcl-page.kbcl-wide{container-type:inline-size}
/* The Suite caps every settings section at 720 px; this page lays the list beside the setup, so it takes the width Models takes. */
[class$="_options"] [data-slot="settings.section"] .kbcl-page.kbcl-wide{max-width:1120px}
.kbcl-lc{display:grid;grid-template-columns:minmax(210px,260px) minmax(0,1fr);gap:14px;align-items:start}
.kbcl-list{min-width:0;display:flex;flex-direction:column;gap:8px;position:sticky;top:0}
@container (max-width:700px){.kbcl-lc{grid-template-columns:minmax(0,1fr)}.kbcl-list{position:static}}
.kbcl-headrow{flex-wrap:nowrap}
/* Recette 2026-12-11, M.16: the Settings column keeps the corner buttons' room with a float, which pushed this wide page whole below it (title at 68 px).
   Here the float goes and the head row keeps the corner free, as the Suite page does (desktop Settings only). */
@media (min-width:768px){[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"]:has(.kbcl-wide)::before{content:none}
[role="dialog"]:has(> [class$="_navTitle"]):has(nav [class$="_navCell"]) > [class$="_options"] .kbcl-wide .kbcl-headrow{padding-inline-end:var(--kb-settings-corner,210px)}}
.kbcl-bdot{width:7px;height:7px;border-radius:50%;flex:none;background:${T.faint};opacity:.6}
.kbcl-bdot[data-state="ok"]{background:${T.ok};opacity:1}
.kbcl-bdot[data-state="warn"]{background:${T.warn};opacity:1}
.kbcl-bdot[data-state="bad"]{background:${T.err};opacity:1}
.kbcl-fchip{appearance:none;min-height:26px;padding:0 9px;border-radius:999px;border:1px solid ${T.line};background:transparent;color:${T.mute};font:inherit;font-size:12px;cursor:pointer}
.kbcl-fchip[aria-pressed="true"]{background:${T.hover};border-color:${T.text};color:${T.text};font-weight:600}
.kbcl-glabel{font-size:12px;font-weight:600;color:${T.faint};padding:4px 2px 0}
.kbcl-item{appearance:none;display:flex;align-items:center;gap:10px;min-height:54px;padding:8px 10px;border-radius:10px;border:1px solid ${T.line};background:transparent;color:${T.text};font:inherit;font-size:13px;text-align:left;cursor:pointer;width:100%;box-sizing:border-box}
.kbcl-item:hover{background:${T.hover}}
.kbcl-item[aria-current="true"]{background:${T.hover};border-color:${T.text}}
.kbcl-item:focus-visible,.kbcl-pick:focus-visible,.kbcl-pk-row:focus-visible,.kbcl-fchip:focus-visible,.kbcl-addl:focus-visible{outline:2px solid ${T.brand};outline-offset:1px}
.kbcl-glyph{width:32px;height:32px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;flex:none;background:${T.hover};color:${T.text};font-weight:700}
.kbcl-glyph-k{background:${T.hover}}
.kbcl-mini{display:flex;gap:6px;color:${T.text};align-items:center}
.kbcl-mini>span{position:relative;display:inline-flex}
.kbcl-mini [data-state="no"]{opacity:.35;filter:grayscale(1)}
.kbcl-mini [data-state="warn"]::after,.kbcl-ch[data-state="warn"] .kbcl-ci::after{content:"";position:absolute;right:-2px;top:-2px;width:6px;height:6px;border-radius:50%;background:${T.warn};box-shadow:0 0 0 1.5px var(--dsw-alias-bg-layer-1,#fff)}
.kbcl-hdot{width:8px;height:8px;border-radius:50%;flex:none;background:${T.faint}}
.kbcl-hdot[data-state="ok"]{background:${T.ok}}
.kbcl-hdot[data-state="warn"]{background:${T.warn}}
.kbcl-hdot[data-state="no"]{background:${T.err}}
.kbcl-detail{min-width:0;container-type:inline-size;display:flex;flex-direction:column;gap:14px;padding:14px 16px;border-radius:12px;border:1px solid ${T.line}}
.kbcl-name{box-sizing:border-box;width:100%;border:0;background:transparent;color:${T.text};font:inherit;font-size:16px;font-weight:650;padding:2px 4px;margin-left:-4px;border-radius:6px}
.kbcl-name:hover,.kbcl-name:focus{background:${T.hover};outline:0}
.kbcl-sec{display:flex;flex-direction:column;gap:8px}
.kbcl-sech{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.kbcl-sech b{font-size:13.5px}
.kbcl-chans{display:flex;flex-wrap:wrap;gap:6px}
.kbcl-ch{display:inline-flex;gap:6px;align-items:center;height:28px;padding:0 10px 0 3px;border-radius:999px;border:1px solid ${T.line};min-width:0;font-size:12.5px;cursor:default;white-space:nowrap}
.kbcl-ch-n{font-weight:600}
.kbcl-ch .kbcl-link{font-size:12px}
.kbcl-ch[data-state="no"] .kbcl-ch-n{color:${T.mute};font-weight:500}
.kbcl-ci{width:22px;height:22px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;flex:none;background:${T.hover};color:${T.ok}}
.kbcl-ci{position:relative;color:${T.text}}
.kbcl-ch[data-state="no"]{border-style:dashed}
.kbcl-ch[data-state="no"] .kbcl-ci{opacity:.4;filter:grayscale(1)}
.kbcl-link{appearance:none;border:0;background:none;padding:0;color:${T.brand};font:inherit;font-size:11.5px;cursor:pointer;text-decoration:underline}
.kbcl-chain{border:1px solid ${T.line};border-radius:12px;overflow:hidden}
.kbcl-bwhy{grid-column:2}
.kbcl-blk{display:grid;grid-template-columns:112px minmax(0,1fr);align-items:center;gap:10px;padding:5px 10px;border-top:1px solid ${T.line}}
.kbcl-blk:first-child{border-top:0}
.kbcl-who{display:flex;gap:7px;align-items:center;min-width:0;font-size:13px}
.kbcl-who-n{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcl-pick-rn{display:flex;align-items:baseline;gap:8px;min-width:0;overflow:hidden}
.kbcl-pick-id{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:0 1 auto}
.kbcl-pick-note{font-size:11.5px;color:${T.mute};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:0 10 auto}
.kbcl-pick{appearance:none;display:flex;align-items:center;gap:9px;min-width:0;min-height:32px;padding:3px 9px 3px 4px;border:1px solid ${T.line};border-radius:9px;background:transparent;color:${T.text};font:inherit;font-size:13px;cursor:pointer;text-align:left;width:100%;box-sizing:border-box}
.kbcl-pick:hover{background:${T.hover}}
.kbcl-pick-none{border-style:dashed;color:${T.mute};padding-left:10px}
.kbcl-pick-locked{cursor:default}
.kbcl-pick-locked:hover{background:transparent}
.kbcl-lines{display:flex;flex-direction:column;gap:4px;min-width:0}
.kbcl-addl{appearance:none;align-self:flex-start;border:1px dashed ${T.line};background:none;border-radius:8px;min-height:26px;padding:0 9px;color:${T.mute};font:inherit;font-size:12px;cursor:pointer}
.kbcl-addl:hover:not(:disabled){color:${T.text};background:${T.hover}}
.kbcl-tot{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 12px;border-top:1px solid ${T.line};background:${T.hover}}
.kbcl-tot b{font-size:14px;white-space:nowrap}
.kbcl-tile{width:24px;height:24px;flex:none;border-radius:7px;background:${T.hover};color:${T.text};font-size:12px;font-weight:650;display:inline-flex;align-items:center;justify-content:center}
.kbcl-agent{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 4px 0 10px;border-radius:999px;border:1px solid ${T.line};font-size:12.5px}
.kbcl-seg{display:inline-flex;flex-wrap:wrap;gap:2px;padding:2px;border-radius:9px;background:${T.hover};align-self:flex-start;margin:8px 12px 0}
.kbcl-seg button{appearance:none;height:26px;padding:0 10px;border:0;border-radius:7px;background:none;color:${T.mute};font:inherit;font-size:12px;cursor:pointer}
.kbcl-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1,#111);color:${T.text};font-weight:600;box-shadow:0 0 0 1px ${T.line}}
/* The block picker: the model picker of Models (kybernos-plugin's .kbm-pk-*), drawn with this page's tokens. */
.kbcl-pk-back{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;padding:16px}
.kbcl-pk{width:min(980px,100%);height:min(640px,calc(100vh - 32px));display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1,${T.layer});color:${T.text};border:1px solid ${T.line};border-radius:12px;box-shadow:0 24px 64px rgba(0,0,0,.24);overflow:hidden;font-size:14px}
.kbcl-pk-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid ${T.line}}
.kbcl-pk-head strong{font-size:15px;font-weight:600}
.kbcl-pk-x{appearance:none;margin-left:auto;border:0;background:none;color:${T.mute};cursor:pointer;padding:4px;border-radius:6px;display:inline-flex}
.kbcl-pk-x:hover{color:${T.text};background:${T.hover}}
.kbcl-agent .kbcl-pk-x{margin-left:0;padding:2px}
.kbcl-pk-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,380px)}
.kbcl-pk-mid{display:flex;flex-direction:column;min-width:0;min-height:0}
.kbcl-pk-search{display:flex;align-items:center;gap:8px;margin:10px 12px 0;padding:0 10px;height:34px;border:1px solid ${T.line};border-radius:8px;color:${T.mute}}
.kbcl-pk-search input{flex:1;min-width:0;border:0;outline:0;background:none;color:${T.text};font:inherit;font-size:13px}
.kbcl-pk-search:focus-within{border-color:${T.brand}}
.kbcl-pk-grp{display:flex;justify-content:space-between;padding:10px 10px 4px;font-size:11.5px;color:${T.faint}}
.kbcl-pk-list{flex:1;min-height:0;overflow-y:auto;padding:4px 6px 6px}
.kbcl-pk-row{appearance:none;display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:7px 8px;border-radius:8px;cursor:pointer;border:1px solid transparent;background:none;color:${T.text};font:inherit;text-align:left}
.kbcl-pk-row:hover{background:${T.hover}}
.kbcl-pk-row[aria-pressed="true"]{background:${T.hover};border-color:${T.line}}
.kbcl-pk-rn{display:flex;flex-direction:column;gap:2px;min-width:0}
.kbcl-pk-id{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcl-pk-foot{display:flex;align-items:center;gap:12px;padding:7px 12px;border-top:1px solid ${T.line};font-size:12px;color:${T.faint}}
.kbcl-pk-side{display:flex;flex-direction:column;min-height:0;border-left:1px solid ${T.line}}
.kbcl-pk-sidein{flex:1;min-height:0;overflow-y:auto;padding:12px}
.kbcl-pk-sidein .kbcl-prov{border:0;padding:4px}
.kbcl-clone{margin-top:12px;border-top:1px solid ${T.line};padding-top:10px}.kbcl-clone>summary{cursor:pointer;font-weight:600}
.kbcl-opts>summary{cursor:pointer;list-style:none}.kbcl-opts>summary::-webkit-details-marker{display:none}.kbcl-optrows{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.kbcl-pk-sidefoot{padding:12px;border-top:1px solid ${T.line}}
.kbcl-pk-use{width:100%;height:38px;font-size:13.5px;font-weight:600}
@media (max-width:900px){.kbcl-list{max-width:none}}
@container (max-width:540px){.kbcl-ch-n{display:none}.kbcl-ch{padding:0 3px}}
@container (max-width:460px){.kbcl-blk{grid-template-columns:84px minmax(0,1fr);gap:6px}.kbcl-pick-note{display:none}}
@media (max-width:640px){.kbcl-pk-back{padding:0}.kbcl-pk{height:100%;border-radius:0}.kbcl-pk-body{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto}.kbcl-pk-side{border-left:0;border-top:1px solid ${T.line};max-height:50vh}}
`
      const PHONE = (size) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2' }))

      // ── two buttons at the top right of the chat of any session (voice, video): the call belongs to the session, not to a team ──
      const CAMERA = (size) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, [
        h('rect', { key: 'r', x: 3, y: 6, width: 12, height: 12, rx: 2 }), h('path', { key: 'p', d: 'M15 10l5-3v10l-5-3z' })])
      const useCall = () => {
        const [, rerender] = React.useReducer((n) => n + 1, 0)
        React.useEffect(() => { subscribers.add(rerender); return () => { subscribers.delete(rerender) } }, [])
        return state
      }
      // Whether a face can be shown (a provider is set), read once when a header mounts: without one, a video call would be a voice call.
      const headerStatus = { provider: null, asked: false }
      const loadHeaderStatus = async () => {
        if (headerStatus.asked) return
        headerStatus.asked = true
        try {
          const r = await fetch(API + '/status', { headers: { accept: 'application/json' } })
          const d = await r.json()
          if (d !== null && d !== undefined && d.ok === true && typeof d.provider === 'string') headerStatus.provider = d.provider
        } catch (e) { headerStatus.asked = false /* try again at the next mount */ }
        subscribers.forEach((fn) => { try { fn() } catch (e) { /* a dead subscriber */ } })
      }
      /** A call of the chat `sessionId`: Kaby's own name and voice in Kaby's chat, else the plain assistant. */
      const startCall = (sessionId, mode) => { const kaby = kabyCallOf(sessionId); return open({ sessionId: sessionId, kyberId: null, roleId: null, agent: kaby !== null ? 'kaby' : undefined, name: kaby !== null ? kaby.name : kt('Assistant', 'Assistant'), mode: mode, voice: kaby !== null ? kaby.voice : null, portrait: kaby !== null ? kaby.portrait : undefined }) }
      const videoTipOf = (noFace) => noFace ? kt('Appel vidéo : choisis une configuration avec un visage, ou ajoute une clé LiveAvatar (Réglages › Fournisseur IA et modèles › Tes clés)', 'Video call: pick a setup with a face, or add a LiveAvatar key (Settings › AI Providers and Models › Your keys)') : kt('Appel vidéo : l’assistant a un visage', 'Video call: the assistant has a face')
      const SETUP_TIP = () => kt('Réglages des appels : micro, voix, visage, clés', 'Call settings: microphone, voice, face, keys')
      const openSetup = () => { openCallSettings({ tab: 'setups' }) }
      // Batch 6 (owner, 2026-12-09: « la flèche à côté de call ne sert à rien.. harmoniser »): the header keeps ONE phone button, like its neighbours; the arrow and its
      // own little menu are gone. Video call and Call settings are rows of the chat's « More actions » menu (the chat tools registry of kybernos-plugin), on a wide screen
      // only: on a phone the two parked buttons below are the « … » sheet's.
      const CallHeader = (props) => {
        const current = useCall()
        React.useEffect(() => { loadHeaderStatus() }, [])
        // A call that never started or already ended (the panel says « error » or « call ended », with its own « Close ») is nothing to hang up: only a call being set up or live is (A5-22).
        const active = current !== null && current.phase !== 'error' && current.phase !== 'ended'
        const sessionId = (props !== null && props !== undefined && typeof props.sessionId === 'string') ? props.sessionId : null
        const start = (mode) => startCall(sessionId, mode)
        if (active) {
          return h('div', { className: 'kbcl-hdr', 'data-kb': 'kybernos-call-header' },
            h('button', { type: 'button', className: 'kbcl-hbtn kbcl-hlive', 'data-act': 'hangup-header', title: kt('Raccrocher l’appel en cours', 'Hang up the call in progress'), 'aria-label': kt('Raccrocher', 'Hang up'), onClick: () => hangUp() }, [PHONE(15), h('span', { key: 't' }, kt('Raccrocher', 'Hang up'))]))
        }
        const noFace = headerStatus.provider === 'none'
        return h('div', { className: 'kbcl-hdr', 'data-kb': 'kybernos-call-header' }, [
          h('button', { key: 'v', type: 'button', className: 'kbcl-hbtn', 'data-act': 'call-voice', title: kt('Appel vocal : parler à l’assistant de cette session', 'Voice call: talk to this session’s assistant'), 'aria-label': kt('Appel vocal', 'Voice call'), onClick: () => start('voice') }, PHONE(17)),
          // The phone's « … » sheet lists the parked header buttons by label and clicks them: these two stay as buttons of their own there (mobile.css parks them), never shown on a wide screen.
          h('span', { key: 'flat', className: 'kbcl-flat' }, [
            h('button', { key: 'c', type: 'button', className: 'kbcl-hbtn', 'data-act': 'call-video', disabled: noFace, tabIndex: -1, title: videoTipOf(noFace), 'aria-label': kt('Appel vidéo', 'Video call'), onClick: () => start('video') }, CAMERA(17)),
            h('button', { key: 's', type: 'button', className: 'kbcl-hbtn', 'data-act': 'call-setup', tabIndex: -1, title: SETUP_TIP(), 'aria-label': kt('Réglages des appels', 'Call settings'), onClick: openSetup }, Ico('sliders', 17))
          ])
        ])
      }
      /** The two rows of the chat's « More actions » menu (window.__KB_CHAT_TOOLS__, kybernos-plugin), wide screens only. Returns the function that takes them away. */
      const wide = () => { try { return !(typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches) } catch (e) { return true } }
      const addCallTools = (reg) => {
        if (reg === undefined || reg === null || typeof reg.add !== 'function') return () => {}
        const off = [
          // a call that cannot start is not offered: « Call settings » below says what is missing
          reg.add({ id: 'call-video', order: 12, icon: 'video', available: () => wide() && headerStatus.provider !== 'none', label: () => kt('Appel vidéo', 'Video call'),
            run: (o) => { if (headerStatus.provider === 'none') { openSetup(); return { ok: false, note: videoTipOf(true) } } void startCall(o !== null && o !== undefined && typeof o.sessionId === 'string' ? o.sessionId : null, 'video'); return null } }),
          reg.add({ id: 'call-setup', order: 13, icon: 'sliders', available: wide, label: () => kt('Réglages des appels…', 'Call settings…'), run: () => { openSetup(); return null } }),
          // The meeting assistant listens on this Mac: a wide screen only, like the rows above.
          reg.add({ id: 'call-meeting', order: 14, icon: ['M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0', 'M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4'], available: wide, label: () => kt('Assistant de réunion…', 'Meeting assistant…'),
            run: (o) => { void openMeeting(o !== null && o !== undefined && typeof o.sessionId === 'string' ? o.sessionId : null); return null } })
        ]
        return () => { for (const f of off) { try { f() } catch (e) { /* gone */ } } }
      }

      // ── Settings › Audio & Video Calls ──
      const LANGUAGES = [['fr', 'Français'], ['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['ar', 'العربية'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'], ['ru', 'Русский'], ['tr', 'Türkçe'], ['pl', 'Polski'], ['hi', 'हिन्दी']]
      const getJson = async (url) => { try { const r = await fetch(url, { headers: { accept: 'application/json' } }); return await r.json() } catch (e) { return null } }
      // The Calls settings: the host's JSON, or a hostFailure that says whether the routes are absent (404) or just not answering.
      const getSettings = async () => {
        try {
          const r = await fetch(API + '/settings', { headers: { accept: 'application/json' } })
          if (r.status === 404) return hostFailure('absent')
          return await r.json()
        } catch (e) { return hostFailure('unreachable') }
      }
      const Chip = (kind, text) => h('span', { className: 'kbcl-chip' + (kind ? ' kbcl-' + kind : '') }, [h('i', { key: 'i' }), text])
      // Small line icons (24 grid, 2 px stroke; after the Lucide set, ISC). The app does not ship an icon font, so they are drawn here.
      const ICONS = {
        ear: [['path', 'M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0'], ['path', 'M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4']],
        bulb: [['path', 'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5'], ['path', 'M9 18h6'], ['path', 'M10 22h4']],
        speaker: [['path', 'M11 5 6 9H2v6h4l5 4V5z'], ['path', 'M15.54 8.46a5 5 0 0 1 0 7.07'], ['path', 'M19.07 4.93a10 10 0 0 1 0 14.14']],
        face: [['circle', 12, 12, 10], ['circle', 12, 10, 3], ['path', 'M18 19a6 6 0 0 0-12 0']],
        radio: [['path', 'M4.9 19.1C1 15.2 1 8.8 4.9 4.9'], ['path', 'M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5'], ['circle', 12, 12, 2], ['path', 'M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5'], ['path', 'M19.1 4.9C23 8.8 23 15.1 19.1 19']],
        ok: [['circle', 12, 12, 10], ['path', 'm9 12 2 2 4-4']],
        warn: [['circle', 12, 12, 10], ['path', 'M12 8v4'], ['path', 'M12 16h.01']],
        bad: [['circle', 12, 12, 10], ['path', 'm15 9-6 6'], ['path', 'm9 9 6 6']],
        idle: [['circle', 12, 12, 10]],
        run: [['path', 'M21 12a9 9 0 1 1-6.219-8.56']],
        expand: [['path', 'M15 3h6v6'], ['path', 'M9 21H3v-6'], ['path', 'M21 3l-7 7'], ['path', 'M3 21l7-7']],
        shrink: [['path', 'M4 14h6v6'], ['path', 'M20 10h-6V4'], ['path', 'M14 10l7-7'], ['path', 'M3 21l7-7']],
        chevron: [['path', 'm6 9 6 6 6-6']],
        globe: [['circle', 12, 12, 10], ['path', 'M2 12h20'], ['path', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z']],
        phone: [['path', 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2']],
        msg: [['path', 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z']],
        lock: [['path', 'M7 11V7a5 5 0 0 1 10 0v4'], ['path', 'M5 11h14v10H5z']],
        x: [['path', 'M18 6 6 18'], ['path', 'm6 6 12 12']],
        search: [['circle', 11, 11, 8], ['path', 'm21 21-4.3-4.3']],
        sliders: [['path', 'M4 21v-7'], ['path', 'M4 10V3'], ['path', 'M12 21v-9'], ['path', 'M12 8V3'], ['path', 'M20 21v-5'], ['path', 'M20 12V3'], ['path', 'M1 14h6'], ['path', 'M9 8h6'], ['path', 'M17 16h6']]
      }
      const Ico = (name, size, cls) => h('svg', { width: size || 20, height: size || 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', className: cls || undefined, style: { flex: 'none' } },
        (ICONS[name] || ICONS.idle).map((d, i) => (d[0] === 'circle' ? h('circle', { key: i, cx: d[1], cy: d[2], r: d[3] }) : h('path', { key: i, d: d[1] }))))
      // A text of the catalogue is { fr, en }.
      const tx = (o) => ((o !== null && o !== undefined && typeof o === 'object') ? kt(o.fr, o.en) : String(o === undefined || o === null ? '' : o))

      // The page's one-line description: the first paragraph of the help card, the same on every tab (it used to sit under the title).
      const LEAD = () => kt('Parler en direct à ton assistant ou à un membre de ton équipe, à voix haute, depuis n’importe quelle session. Pour faire lire une réponse ou dicter un message, voir Voix.', 'Talk live to your assistant, or to a team member, out loud, from any session. To have a reply read aloud or to dictate a message, see Voice.')
      // What the page says in its "?" helps: what it is, what it is for. One place, so the help and the page cannot drift apart.
      const HELP = () => ({
        setups: [
          [kt('Étape 1 — Choisis ou crée une configuration.', 'Step 1 — Pick or create a setup.'), kt('Les configurations gérées par Kybernos (Kybernos Voice / Video) marchent tout de suite sans clé API. Clique « + Nouveau » ou duplique une configuration si tu veux choisir ton propre modèle de voix, d’écoute ou de visage.', 'Kybernos-managed setups (Kybernos Voice / Video) work right away with no API key. Click “+ New” or duplicate a setup if you want your own listen, voice or face provider.')],
          [kt('Étape 2 — Vérifie tes clés (configuration perso).', 'Step 2 — Check your keys (custom setup).'), kt('Toutes les clés se règlent dans Réglages › Fournisseur IA et modèles › Tes clés. Chaque bloc de la chaîne (Écoute, Cerveau, Voix, Visage, Ligne) affiche une pastille verte dès qu’il est prêt.', 'Every API key lives in Settings › AI Providers and Models › Your keys. Each block of the chain (Listen, Think, Speak, Face, Line) shows a green dot as soon as it is ready.')],
          [kt('Étape 3 — Relie un agent ou définis le défaut.', 'Step 3 — Link an agent or set as default.'), kt('Une configuration sert par défaut pour tous les chats. Tu peux aussi relier un agent précis (Kaby, le porte-parole, un rôle d’équipe) à une autre configuration tout en gardant sa propre voix.', 'One setup is the default for all chats. You can also link a specific agent (Kaby, spokesperson, team role) to another setup while keeping its own voice.')],
          [kt('Étape 4 — Teste avant d’appeler.', 'Step 4 — Test before calling.'), kt('Clique « Vérifier cette configuration » pour tester le micro puis chaque bloc. Utilise un casque ou des écouteurs pour éviter que l’assistant n’entende sa propre voix.', 'Click “Check this setup” to test the microphone and each block. Use headphones so the assistant does not hear its own voice.')],
          [kt('Étape 5 — Lance l’appel.', 'Step 5 — Start the call.'), kt('Ouvre n’importe quelle conversation et clique l’icône téléphone en haut à droite pour parler en direct. Les canaux disponibles (app, site, widget, téléphone, WhatsApp) dépendent des blocs de la chaîne.', 'Open any chat and click the phone icon in the top-right header to talk live. Available channels (app, website, widget, phone, WhatsApp) are worked out from the chain blocks.')]
        ],
      })
      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      // The « ? How it works » pill sits on the title's row, right after the title (the title alone goes through pageHead: the pill opens the page's own text, which sits under the tabs, not the Suite's card).
      // The (i) of the Suite's own help button (kybernos-hub `infoGlyph`), drawn the same way so every page shows one sign.
      const infoGlyph = () => h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', focusable: 'false' },
        h('circle', { cx: 12, cy: 12, r: 9.25 }), h('path', { d: 'M12 11v5' }), h('path', { d: 'M12 7.75h.01' }))
      const HelpPill = (props) => h('button', { type: 'button', className: 'kbcl-hl', 'data-act': 'help-' + props.id, 'aria-label': kt('Comment ça marche', 'How it works'), title: kt('Comment ça marche', 'How it works'), 'aria-expanded': props.open === true ? 'true' : 'false', onClick: props.onToggle }, h('span', { className: 'kbcl-hq', 'aria-hidden': 'true' }, infoGlyph()))
      const HelpBox = (props) => (props.open === true ? h('div', { className: 'kbcl-helpbox', 'data-help': props.id }, (props.lead ? [h('div', { key: 'lead', className: 'kbcl-helplead' }, props.lead)] : []).concat(props.lines.map((l, i) => h('div', { key: i }, [h('b', { key: 'a' }, l[0] + ' '), l[1]])))) : null)

      // The settings, loaded once and changed through the host: all-or-nothing, the host's reasons shown as they are.
      const useCalls = () => {
        const [data, setData] = React.useState(null)
        const [voices, setVoices] = React.useState(null)
        const [models, setModels] = React.useState([]) // the audio models of the providers already set up in Models: [{ provider, models: [{ id, kind }] }]
        const [notice, setNotice] = React.useState(null) // { bad, text }
        const [busy, setBusy] = React.useState(false)
        const load = async () => {
          const [d, v, m] = await Promise.all([getSettings(), getJson('/kybernos/tts/voices'), getJson('/kybernos/models/audio')])
          setData(d !== null && d.ok === true ? d : { ok: false, down: d !== null ? d.down : undefined })
          setVoices(v !== null && v.ok === true ? v : null)
          setModels(m !== null && m.ok === true && Array.isArray(m.providers) ? m.providers : [])
        }
        React.useEffect(() => { load() }, [])
        const say = (bad, text) => setNotice({ bad: bad, text: text })
        const reasons = (r) => (r !== null && r !== undefined && r.refused ? Object.keys(r.refused).map((k) => k + ': ' + r.refused[k]).join(' · ') : '')
        const save = async (patch) => {
          setBusy(true)
          const r = await post('/settings', { patch: patch })
          setBusy(false)
          if (r !== null && r.ok === true) { await load(); setNotice(null); return true }
          // A host that does not answer did not refuse anything: say that, not « refused ».
          say(true, (r !== null && r.down !== undefined) ? r.error : kt('Réglage refusé — ', 'Setting refused — ') + (reasons(r) || (r && r.error) || hostFailure('unreachable').error))
          return false
        }
        const saveKeys = async (patch) => {
          setBusy(true)
          const r = await post('/keys', { patch: patch })
          setBusy(false)
          if (r !== null && r.ok === true) { await load(); setNotice(null); return true }
          say(true, (r !== null && r.down !== undefined) ? r.error : kt('Valeur refusée — ', 'Value refused — ') + (reasons(r) || (r && r.error) || hostFailure('unreachable').error))
          return false
        }
        return { data: data, voices: voices, models: models, notice: notice, busy: busy, load: load, save: save, saveKeys: saveKeys, say: say, setNotice: setNotice }
      }
      // The audio models found in the user's Models, flat: [{ provider, id, kind }].
      const foundModels = (c, want) => (c.models || []).flatMap((g) => g.models.filter((m) => m.kind === want && !/voiceclone|voicedesign/i.test(m.id)).map((m) => ({ provider: g.provider, id: m.id, kind: m.kind })))
      const noModels = (c, p) => p.source === 'models' && ((p.id === 'models-asr' && foundModels(c, 'listen').length === 0) || (p.id === 'models-tts' && foundModels(c, 'speak').length === 0))
      const stateChip = (p, c) => ((c && noModels(c, p) ? Chip('warn', kt('Pas trouvé dans tes Modèles', 'Not found in your Models')) : (p.ready === true ? Chip('ok', kt('Prêt', 'Ready')) : Chip('warn', kt('Clé manquante', 'Needs a key')))))
      const SAMPLES = { fr: 'Bonjour, je suis ton assistant. Comment puis-je t’aider ?', en: 'Hello, I am your assistant. How can I help you?', es: 'Hola, soy tu asistente. ¿En qué puedo ayudarte?', de: 'Hallo, ich bin dein Assistent. Wie kann ich dir helfen?', it: 'Ciao, sono il tuo assistente. Come posso aiutarti?', pt: 'Olá, sou o seu assistente. Como posso ajudar?' }
      // Six languages have a sentence of ours. For any other voice language the test does not pretend: it counts from 1 to 5 in that voice
      // (a neutral text every engine reads in its own language) and the page says so.
      const NEUTRAL_SAMPLE = '1, 2, 3, 4, 5.'
      const sampleFor = (code) => {
        const base = String(code || '').split(/[-_]/)[0].toLowerCase()
        return SAMPLES[base] !== undefined ? { lang: base, text: SAMPLES[base], neutral: false } : { lang: base === '' ? 'en' : base, text: NEUTRAL_SAMPLE, neutral: true }
      }
      /** The name of a language in the language of the page (the code itself when the browser does not know it). */
      const languageName = (code) => {
        try { const n = new Intl.DisplayNames([langBase()], { type: 'language' }).of(String(code)); if (typeof n === 'string' && n !== '') return n } catch (e) { /* no Intl.DisplayNames */ }
        return String(code)
      }

      // The keys live in ONE place, Settings › AI Providers and Models › Your keys (2026-12-07): a block only says whether its key is there and
      // links to it. A key field is a secret, or the LiveKit address that goes with LiveKit's key and secret.
      const isKeyField = (f) => f.kind === 'secret' || f.name === 'LIVEKIT_URL'
      /** Settings › AI Providers and Models on its « Your keys » tab (kybernos-models reads the wish when the page comes up, or hears it when it is up). */
      const openKeys = () => {
        try { window.sessionStorage.setItem('kybernos.models.tab', 'keys') } catch (e) { /* no storage: the event below */ }
        try { window.dispatchEvent(new CustomEvent('kybernos-models:tab', { detail: 'keys' })) } catch (e) { /* no window events */ }
        try { const f = window.__KB_SETTINGS_PAGE__; if (typeof f === 'function') f(['kybernos-models']) } catch (e) { /* the person opens Settings by hand */ }
      }
      // One provider's page. The same layout for every provider of every slot, drawn from the catalogue the host sends.
      // mode 'keys': only its key fields (the « Your keys » tab); otherwise everything but them, and one line saying whether the key is there.
      const ProviderForm = (props) => {
        const p = props.provider
        const c = props.calls
        const d = c.data
        const keysMode = props.mode === 'keys'
        const [draft, setDraft] = React.useState({})
        const [test, setTest] = React.useState(null) // null | { busy } | { ok, ... }
        const [avatars, setAvatars] = React.useState(null)
        const keys = d.keys
        const runTest = async () => {
          setTest({ busy: true })
          let r = null
          if (p.test === 'models') {
            // The app itself asks the model, with real speech a speaking model of the same provider makes: the real proof.
            const chosenModel = (p.config || {}).model || ''
            if (chosenModel === '') { setTest({ ok: false, error: kt('Choisis d’abord un modèle', 'Choose a model first') }); return }
            const sep = chosenModel.indexOf(':')
            const got = await fetch('/kybernos/models/audio/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: chosenModel.slice(0, sep), model: chosenModel.slice(sep + 1) }) }).then((x) => x.json()).catch(() => null)
            const last = got && Array.isArray(got.tried) && got.tried.length > 0 ? got.tried[got.tried.length - 1] : null
            r = got === null ? null : (got.ok === true ? { ok: true, detail: (last && last.note) || got.family } : { ok: false, error: got.error || (last && last.note) || kt('aucune des façons connues de lui parler ne marche', 'none of the known ways of talking to it works') })
          } else if (p.test === 'dictation') {
            const got = await getJson('/kybernos/voice/config')
            r = got === null ? null : (got.ok === true && got.asr && got.asr.ready === true ? { ok: true, detail: got.asr.model } : { ok: false, error: (got.asr && got.asr.reason) || kt('la dictée n’est pas prête', 'dictation is not ready') })
          } else r = await post('/test', { service: p.test })
          setTest(r === null ? { ok: false, error: hostFailure('unreachable').error } : r)
        }
        const field = (f) => {
          const label = h('label', { key: 'l', className: 'kbcl-lab', htmlFor: 'kbcl-f-' + f.name }, tx(f.label))
          if (f.kind === 'setting') {
            const cur = (p.config || {})[f.name]
            return h('div', { key: f.name, className: 'kbcl-f' }, [label, h('select', { key: 's', id: 'kbcl-f-' + f.name, 'data-field': f.name, className: 'kbcl-in', value: cur, disabled: c.busy, onChange: (e) => c.save({ providers: { [p.id]: { [f.name]: e.target.value } } }) }, f.options.map((o) => h('option', { key: o.value, value: o.value }, tx(o.label))))])
          }
          if (f.kind === 'models') {
            const list = foundModels(c, f.want)
            const cur = (p.config || {})[f.name] || ''
            const inList = list.some((m) => m.provider + ':' + m.id === cur)
            return h('div', { key: f.name, className: 'kbcl-f' }, [label, list.length === 0
              ? h('div', { key: 'n', className: 'kbcl-notice', 'data-kb': 'kybernos-call-no-models' }, kt('Aucun modèle de ce genre dans tes fournisseurs. Ajoutes-en un dans Réglages › Fournisseur IA et modèles.', 'No model of this kind in your providers. Add one in Settings › AI Providers and Models.'))
              : h('select', { key: 's', id: 'kbcl-f-' + f.name, 'data-field': f.name, className: 'kbcl-in', value: inList ? cur : '', disabled: c.busy, onChange: (e) => c.save({ providers: { [p.id]: { [f.name]: e.target.value } } }) }, [h('option', { key: '', value: '' }, kt('Choisir un modèle…', 'Choose a model…'))].concat(list.map((m) => h('option', { key: m.provider + ':' + m.id, value: m.provider + ':' + m.id }, m.id + ' · ' + m.provider))))])
          }
          if (f.kind === 'switch') {
            const on = keys[f.name] && keys[f.name].set && keys[f.name].value === '1'
            return h('label', { key: f.name, className: 'kbcl-check' }, [h('input', { key: 'i', type: 'checkbox', 'data-field': f.name, checked: on === true, disabled: c.busy, onChange: (e) => c.saveKeys({ [f.name]: e.target.checked ? '1' : '0' }) }), h('span', { key: 't' }, tx(f.label))])
          }
          const isSecret = f.kind === 'secret'
          const st = keys[f.name] || {}
          const typed = typeof draft[f.name] === 'string' ? draft[f.name] : ''
          return h('div', { key: f.name, className: 'kbcl-f' }, [label, h('div', { key: 'r', className: 'kbcl-row', style: { flexWrap: 'nowrap' } }, [
            h('input', { key: 'i', id: 'kbcl-f-' + f.name, 'data-field': f.name, className: 'kbcl-in kbcl-grow', type: isSecret ? 'password' : 'text', autoComplete: 'off', spellCheck: false, placeholder: st.set ? (isSecret ? kt('Défini : saisis pour remplacer', 'Set: type to replace') : String(st.value || '')) : (isSecret ? kt('Colle la clé ici', 'Paste the key here') : ''), value: typed, onChange: (e) => setDraft((old) => Object.assign({}, old, { [f.name]: e.target.value })) }),
            h('button', { key: 's', type: 'button', className: 'kbcl-btn', 'data-act': 'save-' + f.name, disabled: c.busy || typed.trim() === '', onClick: async () => { if (await c.saveKeys({ [f.name]: typed })) setDraft((old) => Object.assign({}, old, { [f.name]: '' })) } }, kt('Enregistrer', 'Save')),
            isSecret && st.set ? h('button', { key: 'x', type: 'button', className: 'kbcl-btn', 'data-act': 'remove-' + f.name, disabled: c.busy, onClick: () => { if (window.confirm(kt('Retirer cette clé ?', 'Remove this key?'))) c.saveKeys({ [f.name]: '' }) } }, kt('Retirer', 'Remove')) : null
          ]),
          f.avatars && keys.LIVEAVATAR_API_KEY && keys.LIVEAVATAR_API_KEY.set ? h('div', { key: 'av', className: 'kbcl-row' }, [
            h('button', { key: 'b', type: 'button', className: 'kbcl-btn', 'data-act': 'list-avatars', disabled: c.busy, onClick: async () => { const r = await post('/avatars', {}); if (r !== null && r.ok === true) setAvatars(r.avatars); else c.say(true, (r && r.error) || kt('liste indisponible', 'list unavailable')) } }, kt('Choisir un visage', 'Choose a face')),
            avatars !== null ? h('select', { key: 's', className: 'kbcl-in kbcl-grow', 'data-field': 'avatar-pick', value: st.value || '', onChange: (e) => { if (e.target.value !== '') c.saveKeys({ LIVEAVATAR_AVATAR_ID: e.target.value }) } }, [h('option', { key: '', value: '' }, kt('Choisir…', 'Choose…'))].concat(avatars.map((a) => h('option', { key: a.id, value: a.id }, a.name + (a.source === 'yours' ? kt(' · à toi', ' · yours') : '') + (a.type === 'Image' ? kt(' · photo', ' · photo') : ''))))) : null
          ]) : null])
        }
        const clones = Array.isArray(d.clones) ? d.clones : []
        return h('section', { className: 'kbcl-prov', 'data-kb': 'kybernos-call-provider', 'data-provider': p.id }, [
          props.inPanel === true ? null : h('div', { key: 'hd', className: 'kbcl-row' }, [h('div', { key: 'n', style: { fontSize: '17px', fontWeight: 700 } }, tx(p.name)), Chip('', tx(d.slots.find((s) => s.id === p.slot).name)), p.source === 'models' && !noModels(c, p) ? Chip('ok', kt('Dans tes Modèles', 'In your Models')) : null, stateChip(p, c)]),
          h('div', { key: 'nt', className: 'kbcl-sub' }, tx(p.note)),
          h('div', { key: 'pr', className: 'kbcl-row kbcl-sub' }, [h('span', { key: 'p' }, tx(p.price)), p.url ? h('a', { key: 'u', href: p.url, target: '_blank', rel: 'noreferrer noopener' }, kt('Obtenir une clé ↗', 'Get a key ↗')) : null]),
          [
            keysMode ? p.fields.filter(isKeyField).map(field) : p.fields.filter((f) => !isKeyField(f)).map(field),
            !keysMode && p.fields.some(isKeyField) ? (() => {
              const kf = p.fields.filter(isKeyField)
              const all = kf.every((f) => keys[f.name] && keys[f.name].set)
              return h('div', { key: 'keyline', className: 'kbcl-row kbcl-keyline', 'data-kb': 'kybernos-call-keyline' }, [
                all ? Chip('ok', kt('Clé enregistrée', 'Key saved')) : Chip('warn', kt('Pas encore de clé', 'No key yet')),
                h('button', { key: 'go', type: 'button', className: 'kbcl-btn', 'data-act': 'open-keys', onClick: openKeys }, all ? kt('Gérer dans Tes clés ›', 'Manage in Your keys ›') : kt('Ajouter dans Tes clés ›', 'Add it in Your keys ›'))
              ])
            })() : null,
            keysMode ? null : p.clone ? h('label', { key: 'cl', className: 'kbcl-check' }, [h('input', { key: 'i', type: 'checkbox', 'data-field': 'cloneUpload', checked: d.settings.cloneUpload === true, disabled: c.busy, onChange: (e) => c.save({ cloneUpload: e.target.checked }) }), h('span', { key: 't' }, kt('Autoriser l’envoi de mes enregistrements pour cloner une voix', 'Allow sending my recordings to clone a voice'))]) : null,
            !keysMode && p.clone && clones.length > 0 ? h('div', { key: 'cls', className: 'kbcl-f' }, [h('div', { key: 'h', className: 'kbcl-lab' }, kt('Voix clonées', 'Cloned voices'))].concat(clones.map((cl) => h('div', { key: cl.id, className: 'kbcl-row', 'data-clone': cl.id }, [
              h('span', { key: 'n', className: 'kbcl-grow' }, (cl.name || cl.id) + (cl.createdAt ? ' · ' + String(cl.createdAt).slice(0, 10) : '')),
              h('button', { key: 'x', type: 'button', className: 'kbcl-btn kbcl-red', 'data-act': 'delete-clone', disabled: c.busy, onClick: async () => { if (window.confirm(kt('Supprimer cette voix chez ElevenLabs ?', 'Delete this voice at ElevenLabs?'))) { const r = await post('/clone', { action: 'delete', voiceId: cl.id }); if (r !== null && r.ok === true) c.load(); else c.say(true, (r && r.error) || kt('Suppression impossible', 'Could not delete')) } } }, kt('Supprimer', 'Delete'))
            ])))) : null,
            h('div', { key: 'ft', className: 'kbcl-row kbcl-foot' }, [
              p.test ? h('button', { key: 't', type: 'button', className: 'kbcl-btn', 'data-act': 'test-' + p.test, disabled: test !== null && test.busy === true, onClick: runTest }, kt('Tester', 'Test')) : null,
              test !== null && test.busy === true ? h('span', { key: 'w', className: 'kbcl-sub' }, kt('Test en cours…', 'Testing…')) : null,
              test !== null && test.busy !== true ? h('span', { key: 'r', 'data-test-result': p.test }, test.ok === true ? Chip('ok', kt('connexion réussie', 'connection works') + (test.detail ? ' · ' + test.detail : '')) : Chip('err', test.error || kt('échec', 'failed'))) : null,
            ]),
            !keysMode && p.slot === 'speak' && !p.clone ? h('div', { key: 'fb', className: 'kbcl-sub' }, kt('Si ce fournisseur échoue, la voix du Mac prend le relais : l’appel n’est jamais muet.', 'If this provider fails, the Mac voice takes over: a call is never silent.')) : null,
            !keysMode && p.clone ? h('div', { key: 'cn', className: 'kbcl-sub' }, kt('Sert quand la voix d’une équipe d’agents IA est un enregistrement. Crée la voix depuis la carte de l’équipe d’agents IA.', 'Used when an AI Agent Team’s voice is a recording. Create the voice from the AI Agent Team’s card.')) : null
          ]
        ])
      }

      // The Voice, Face and Phone line part of Settings › AI Providers and Models › Providers: every call service that has a key, drawn as the
      // page's own provider cards (kbpv-card: logo, name, what it does, whether its key is there, Add or Change), and the card opens the same
      // panel on the right as every provider (kbpv-drawer) with its key fields (mock-up v11, 2026-12-08). kybernos-models draws it
      // (window.__KB_CALL_KEYS__) and owns those classes. Props: `slots`, the call slots to show (listen, speak, face, line: the use filter of
      // that page), every slot when absent.
      const callInitials = (name) => String(name || '?').split(/[\s(]+/).filter((w) => w !== '').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
      const CallKeysPanel = (props) => {
        const only = props !== null && props !== undefined && Array.isArray(props.slots) ? props.slots : null
        const c = useCalls()
        const [open, setOpen] = React.useState(null)
        React.useEffect(() => {
          if (open === null) return undefined
          const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setOpen(null) } }
          document.addEventListener('keydown', key, true)
          return () => document.removeEventListener('keydown', key, true)
        }, [open])
        const d = c.data
        if (d === null) return h('div', { className: 'kbcl kbcl-sub' }, kt('Chargement…', 'Loading…'))
        if (d.ok !== true) return h('div', { className: 'kbcl kbcl-notice' }, d.down !== undefined ? String(d.error || hostFailure('unreachable').error) : hostFailure('unreachable').error)
        const withKeys = (d.providers || []).concat(Array.isArray(d.keyServices) ? d.keyServices : []).filter((p) => Array.isArray(p.fields) && p.fields.some(isKeyField) && (only === null || only.indexOf(p.slot) >= 0))
        const keyed = (p) => p.fields.filter(isKeyField).every((f) => d.keys[f.name] && d.keys[f.name].set)
        const slotName = (p) => { const sl = (d.slots || []).find((x) => x.id === p.slot); return sl !== undefined ? tx(sl.name) : '' }
        const card = (p) => {
          const ok = keyed(p)
          return h('div', { key: p.id, className: 'kbpv-card kbcl-kcard' + (open === p.id ? ' kbpv-picked' : ''), 'data-kb': 'call-key-card', 'data-provider': p.id, onClick: () => setOpen(p.id) }, [
            h('span', { key: 'l', className: 'kbpv-logo', 'aria-hidden': 'true' }, callInitials(tx(p.name))),
            h('div', { key: 'b', className: 'kbpv-cbody' }, [
              h('span', { key: 'n', className: 'kbpv-nm' }, [h('span', { key: 't', className: 'kbpv-link kbpv-static' }, tx(p.name)), ok ? h('i', { key: 'd', className: 'kbcl-kdot', title: kt('Clé enregistrée', 'Key saved') }) : null]),
              h('span', { key: 'm', className: 'kbpv-meta' }, [h('span', { key: 's', className: 'kbpv-tag' }, slotName(p)), ok ? null : h('span', { key: 'k', className: 'kbcl-nokey' }, kt('Pas encore de clé', 'No key yet'))])
            ]),
            h('div', { key: 'r', className: 'kbpv-right' }, h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-act': 'open-key-' + p.id, onClick: (ev) => { ev.stopPropagation(); setOpen(p.id) } }, ok ? kt('Modifier', 'Change') : kt('Ajouter', 'Add')))
          ])
        }
        const sel = withKeys.find((p) => p.id === open)
        return h('div', { className: 'kbcl kbcl-keys', 'data-kb': 'kybernos-call-keys' }, [
          c.notice !== null && sel === undefined ? h('div', { key: 'n', className: 'kbcl-notice' + (c.notice.bad ? ' kbcl-bad' : '') }, c.notice.text) : null,
          h('div', { key: 'g', className: 'kbpv-cards' }, withKeys.map(card)),
          sel !== undefined ? h('div', { key: 'dr', className: 'kbpv-layer', 'data-kb': 'call-key-panel' }, [
            h('div', { key: 'm', className: 'kbpv-mask', onMouseDown: () => setOpen(null) }),
            h('div', { key: 'd', className: 'kbpv-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': tx(sel.name) }, [
              h('header', { key: 'h' }, [
                h('span', { key: 't', className: 'kbpv-dh' }, [h('span', { key: 'l', className: 'kbpv-logo' }, callInitials(tx(sel.name))), h('span', { key: 'n', className: 'kbpv-dt' }, tx(sel.name)), h('span', { key: 's', className: 'kbpv-tag' }, slotName(sel))]),
                h('button', { key: 'x', type: 'button', className: 'kbpv-ib', 'aria-label': kt('Fermer', 'Close'), onClick: () => setOpen(null) }, '×')
              ]),
              h('div', { key: 'b', className: 'kbpv-body' }, [
                c.notice !== null ? h('div', { key: 'n', className: 'kbcl-notice' + (c.notice.bad ? ' kbcl-bad' : '') }, c.notice.text) : null,
                h(ProviderForm, { key: sel.id, provider: sel, calls: c, compact: true, mode: 'keys', inPanel: true })
              ]),
              h('footer', { key: 'f' }, h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-act': 'close-key-panel', onClick: () => setOpen(null) }, kt('Terminé', 'Done')))
            ])
          ]) : null
        ])
      }

      // ── An agent's photo face at Anam (2026-12-07): made once from its portrait, on its Face page (kybernos-plugin draws this panel there,
      // window.__KB_CALL_PHOTO_FACE__). The person ticks their consent before the portrait is sent; « Delete this face » deletes it at Anam.
      // Without the Anam key (Settings › AI Providers and Models › Your keys) nothing can be done here and the panel says where to add it.
      // Props: `agent`, `name`, `portrait` (the address of the picture to send). Calls do not use this face yet: the panel says so.
      const PHOTO_FACE_PROBLEM = {
        'no-key': ['Ajoute d’abord ta clé Anam dans Tes clés.', 'Add your Anam key in Your keys first.'],
        consent: ['Coche d’abord ton accord.', 'Tick your agreement first.'],
        exists: ['Cet agent a déjà un visage photo : supprime-le d’abord.', 'This agent already has a photo face: delete it first.'],
        photo: ['Le portrait doit être un JPEG ou un PNG d’au moins 1152 × 1152 pixels, à peu près carré, de 4,5 Mo au plus.', 'The portrait must be a JPEG or PNG of at least 1152 × 1152 pixels, about square, 4.5 MB at most.'],
        'no-face': ['Il n’y a pas de visage photo à supprimer.', 'There is no photo face to delete.'],
      }
      const photoFaceProblem = (r) => {
        const known = r !== null && r !== undefined && PHOTO_FACE_PROBLEM[r.code] !== undefined ? PHOTO_FACE_PROBLEM[r.code] : null
        if (known !== null) return kt(known[0], known[1])
        return kt('Anam a refusé : ', 'Anam refused: ') + String((r && r.error) || hostFailure('unreachable').error)
      }
      const readPortrait = async (url) => {
        const res = await fetch(url)
        if (res.status !== 200) throw new Error('HTTP ' + String(res.status))
        const blob = await res.blob()
        return await new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(new Error('unreadable')); fr.readAsDataURL(blob) })
      }
      const PhotoFacePanel = (props) => {
        const agent = typeof props.agent === 'string' ? props.agent : ''
        const portrait = typeof props.portrait === 'string' ? props.portrait : ''
        const [st, setSt] = React.useState(null) // the host's answer: { ok, hasKey, face, price } or a failure
        const [consent, setConsent] = React.useState(false)
        const [busy, setBusy] = React.useState(false)
        const [msg, setMsg] = React.useState(null) // { bad, text }
        const [askDelete, setAskDelete] = React.useState(false)
        React.useEffect(() => { let live = true; post('/photo-face', { action: 'status', agent }).then((r) => { if (live) setSt(r) }); return () => { live = false } }, [agent])
        if (st === null) return h('div', { className: 'kbcl kbcl-sub', 'data-kb': 'call-photo-face' }, kt('Chargement…', 'Loading…'))
        if (st.ok !== true) return null // a Calls host without the route: no panel at all
        const create = async () => {
          if (consent !== true) { setMsg({ bad: true, text: photoFaceProblem({ code: 'consent' }) }); return }
          setBusy(true); setMsg(null)
          let photo = null
          try { photo = await readPortrait(portrait) } catch (e) { setBusy(false); setMsg({ bad: true, text: photoFaceProblem({ code: 'photo' }) }); return }
          const r = await post('/photo-face', { action: 'create', agent, consent: true, photo, name: props.name })
          setBusy(false)
          if (r !== null && r.ok === true) { setSt(r); setConsent(false); setMsg({ bad: false, text: kt('Visage créé chez Anam.', 'Face created at Anam.') }) } else setMsg({ bad: true, text: photoFaceProblem(r) })
        }
        const remove = async () => {
          setBusy(true); setMsg(null); setAskDelete(false)
          const r = await post('/photo-face', { action: 'delete', agent })
          setBusy(false)
          if (r !== null && r.ok === true) { setSt(r); setMsg({ bad: false, text: kt('Visage supprimé chez Anam.', 'Face deleted at Anam.') }) } else setMsg({ bad: true, text: photoFaceProblem(r) })
        }
        const face = st.face
        let body = null
        if (st.hasKey !== true) {
          body = [
            h('div', { key: 'nk', className: 'kbcl-notice', 'data-kb': 'call-photo-face-no-key' }, face !== null
              ? kt('Ce visage existe chez Anam, mais la clé Anam n’est plus là : remets-la dans Tes clés pour pouvoir le supprimer.', 'This face exists at Anam, but the Anam key is gone: put it back in Your keys to be able to delete it.')
              : kt('Pour faire ce visage, ajoute ta clé Anam dans Réglages › Fournisseur IA et modèles › Tes clés. Sans clé, rien n’est envoyé.', 'To make this face, add your Anam key in Settings › AI Providers and Models › Your keys. Without a key, nothing is sent.')),
            h('button', { key: 'go', type: 'button', className: 'kbcl-btn', 'data-act': 'photo-face-open-keys', onClick: openKeys }, kt('Ajouter dans Tes clés ›', 'Add it in Your keys ›'))
          ]
        } else if (face !== null) {
          body = [
            h('div', { key: 'f', className: 'kbcl-row', 'data-kb': 'call-photo-face-made' }, [
              Chip('ok', kt('Visage créé', 'Face made')),
              h('span', { key: 'w', className: 'kbcl-sub kbcl-grow' }, kt('Chez Anam depuis le ', 'At Anam since ') + String(face.createdAt || '').slice(0, 10) + ' · ' + String(face.avatarId).slice(0, 8))
            ]),
            askDelete !== true
              ? h('button', { key: 'd', type: 'button', className: 'kbcl-btn kbcl-red', 'data-act': 'photo-face-delete', disabled: busy, onClick: () => setAskDelete(true) }, kt('Supprimer ce visage', 'Delete this face'))
              : h('div', { key: 'dc', className: 'kbcl-row', 'data-kb': 'call-photo-face-delete-confirm' }, [
                h('span', { key: 't', className: 'kbcl-sub kbcl-grow' }, kt('Il est supprimé chez Anam pour de bon, photo comprise.', 'It is deleted at Anam for good, photo included.')),
                h('button', { key: 'y', type: 'button', className: 'kbcl-btn kbcl-red', 'data-act': 'photo-face-delete-yes', disabled: busy, onClick: remove }, kt('Supprimer', 'Delete')),
                h('button', { key: 'n', type: 'button', className: 'kbcl-btn', 'data-act': 'photo-face-delete-no', disabled: busy, onClick: () => setAskDelete(false) }, kt('Annuler', 'Cancel'))
              ])
          ]
        } else if (portrait === '') {
          body = h('div', { className: 'kbcl-notice', 'data-kb': 'call-photo-face-no-portrait' }, kt('Il faut d’abord un portrait dans l’identité de cet agent.', 'This agent needs a portrait in its identity first.'))
        } else {
          body = [
            h('label', { key: 'c', className: 'kbcl-check' }, [
              h('input', { key: 'i', type: 'checkbox', 'data-field': 'photo-face-consent', checked: consent, disabled: busy, onChange: (e) => setConsent(e.target.checked === true) }),
              h('span', { key: 't' }, kt('J’accepte d’envoyer ce portrait à Anam (anam.ai) pour en faire un visage animé, et j’ai le droit d’utiliser cette image.', 'I agree to send this portrait to Anam (anam.ai) to make an animated face from it, and I have the right to use this picture.'))
            ]),
            h('div', { key: 'b', className: 'kbcl-row' }, h('button', { type: 'button', className: 'kbcl-btn', 'data-act': 'photo-face-create', disabled: busy || consent !== true, onClick: create }, busy ? kt('Envoi…', 'Sending…') : kt('Créer le visage', 'Create the face')))
          ]
        }
        return h('div', { className: 'kbcl kbcl-photoface', 'data-kb': 'call-photo-face', 'data-agent': agent }, [
          h('div', { key: 'h', style: { fontWeight: 700 } }, kt('Visage photo (Anam)', 'Photo face (Anam)')),
          h('div', { key: 's', className: 'kbcl-sub' }, kt('Un visage animé fait une fois à partir du portrait, chez Anam. Les appels ne l’utilisent pas encore.', 'An animated face made once from the portrait, at Anam. Calls do not use it yet.')),
          h('div', { key: 'p', className: 'kbcl-sub', 'data-kb': 'call-photo-face-price' }, kt('Prix d’Anam : ', 'Anam’s price: ') + tx(st.price) + kt('. Créer le visage : prix non publié par Anam.', '. Making the face: no price published by Anam.')),
          h('div', { key: 'b', style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' } }, body),
          msg !== null ? h('div', { key: 'm', className: 'kbcl-notice' + (msg.bad ? ' kbcl-bad' : ''), role: msg.bad ? 'alert' : 'status', 'data-kb': 'call-photo-face-msg' }, msg.text) : null
        ])
      }

      // ── Setups (2026-12-06): the Calls page is a list of named call chains, like Settings › Kybernos Connect (tiles, a list, the selected one's page). ──
      // The host sends every setup with what it works out of its blocks (its way of calling, its channels, its estimate): nothing of that is computed here.
      const STATE_ICON = { ok: 'ok', warn: 'warn', no: 'bad' }
      const CHANNEL_ICON = { live: 'face', web: 'globe', widget: 'radio', phone: 'phone', whatsapp: 'msg', telegram: 'msg' }
      // The marks of the outside services, simplified drawings in each one's own colour (the same as Kybernos Connect's), so a channel is
      // recognised at 16 px; the others keep a line icon. Not the official artwork.
      const BRAND_MARK = {
        telegram: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } }, [
          h('circle', { key: 'c', cx: 12, cy: 12, r: 12, fill: '#229ED9' }),
          h('path', { key: 'p', d: 'm5.6 11.7 11.1-4.3c.5-.2 1 .1.8.9l-1.9 8.9c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.4c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.4-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z', fill: '#FFFFFF' })]),
        whatsapp: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } }, [
          h('path', { key: 'b', d: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z', fill: '#25D366' }),
          h('path', { key: 'p', d: 'M8.4 7.4c.2-.4.5-.4.7-.4h.5c.2 0 .4 0 .5.4l.7 1.7c.1.2.1.4 0 .5l-.4.6c-.1.1-.2.3 0 .5.4.8 1.5 1.9 2.5 2.4.2.1.4.1.5-.1l.6-.7c.1-.2.3-.2.5-.1l1.6.8c.2.1.4.2.4.4 0 .5-.2 1.1-.7 1.5-.6.5-1.4.6-2.4.3-1.6-.6-3-1.6-4-3.1-.8-1.1-1.4-2.2-1.2-3.5.1-.5.3-.9.7-1.3z', fill: '#FFFFFF' })]),
        phone: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } }, [
          h('circle', { key: 'c', cx: 12, cy: 12, r: 12, fill: '#14A3B8' }),
          h('path', { key: 'p', d: 'M9.2 6.5 10.6 9c.2.4.1.8-.2 1.1l-.9.8c.6 1.3 1.6 2.4 3 3l.8-.9c.3-.3.7-.4 1.1-.2l2.5 1.4c.4.2.5.6.4 1l-.5 1.4c-.2.5-.7.8-1.2.7-4.2-.6-7.5-3.9-8.1-8.1-.1-.5.2-1 .7-1.2l1.4-.5c.4-.1.8 0 1 .4z', fill: '#FFFFFF' })]),
      }
      // A block's tile: the Kybernos K for what Kybernos runs, else the provider's initial.
      const provTile = (p) => (p.source === 'server' ? kMark(15) : tx(p.name).slice(0, 1).toUpperCase())
      const chanMark = (id, n) => (BRAND_MARK[id] ? BRAND_MARK[id](n) : Ico(CHANNEL_ICON[id] || 'ok', n))
      // The Kybernos K of a managed setup comes from the shell's brand mark (`__KB_BRAND__`), never redrawn here; a plain K when it is absent.
      const kMark = (n) => { try { const B = window.__KB_BRAND__; if (B && typeof B.Mark === 'function') return h(B.Mark, { height: n }) } catch (e) { /* no brand */ } return 'K' }
      // Where a block comes from, as the picker groups it: Kybernos (billed by Kybernos), the person's keys, their Models, this computer, or free.
      const SOURCE_GROUPS = [['kybernos', kt('Kybernos', 'Kybernos')], ['key', kt('Tes clés', 'Your keys')], ['models', kt('Tes Modèles', 'Your Models')], ['local', kt('Sur cet ordinateur', 'On this computer')], ['free', kt('Gratuit, en ligne', 'Free, online')]]
      const sourceOf = (p) => (p.source === 'server' ? 'kybernos' : p.source === 'key' ? 'key' : p.source === 'models' ? 'models' : p.local === true ? 'local' : 'free')
      const setupHealth = (st) => (['live', 'web', 'phone'].some((id) => st.channels[id].state === 'ok') ? 'ok' : Object.keys(st.channels).some((id) => st.channels[id].state === 'warn') ? 'warn' : 'no')
      // « Ma chaîne » is the name the migration gave (s-mine), never typed by the person: it follows the language until they rename it.
      const setupName = (st) => (st.managed ? tx(st.name) : st.id === 's-mine' && st.name === 'Ma chaîne' ? kt('Ma chaîne', 'My chain') : String(st.name))
      const cents = (n) => (n === null || n === undefined ? '' : n === 0 ? kt('gratuit', 'free') : (n < 1 ? n.toFixed(2) : n.toFixed(1)) + ' ¢')
      // What a setup of the person's own is on disk (the host keeps only these fields; what it works out is sent back with each read).
      const ownSetup = (st) => Object.assign({ id: st.id, name: String(st.name), blocks: Object.assign({}, st.blocks), line: st.line.slice(), voice: st.voice || null }, st.from ? { from: st.from } : {})
      const newSetupId = () => 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)
      // An agent, as the Calls page names it: Kaby, the spokesperson, or a team's role (filed as role:<team>:<role>).
      const openKaby = (part) => { try { window.__KB_OPEN__.kaby(part) } catch (e) { /* the shell has no such page */ } }
      const agentLabel = (id) => (id === 'kaby' ? 'Kaby' : id === 'spokesperson' ? kt('Porte-parole', 'Spokesperson') : /^role:/.test(id) ? kt('Rôle ', 'Role ') + id.split(':').slice(2).join(':') : id)
      const knownAgents = (d) => Array.from(new Set(['kaby', 'spokesperson'].concat(Object.keys(d.settings.agents || {}))))

      // Plays a sentence in a voice of the app's voice system (the same route the Voice settings use).
      const playVoice = async (c, engine, voiceId, lang) => {
        const sample = sampleFor(lang || kt('fr', 'en'))
        const body = Object.assign({ text: sample.text, lang: sample.lang }, engine ? { engine: engine, voice: voiceId } : {})
        try {
          const r = await fetch('/kybernos/tts/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          const out = await r.json()
          if (out !== null && out.ok === true && typeof out.audio === 'string') {
            const audio = new Audio(out.audio)
            await new Promise((resolve) => { audio.onended = resolve; audio.onerror = resolve; audio.play().catch(resolve) })
            if (engine && out.engine !== engine) c.say(true, kt('Cette voix n’a pas pu parler : ', 'That voice could not speak: ') + (out.attempts && out.attempts[0] && out.attempts[0].error ? out.attempts[0].error : kt('l’app a utilisé un autre moteur', 'the app used another engine')))
            else if (sample.neutral) c.say(false, kt('Pas encore de phrase d’essai en ' + languageName(sample.lang) + ' : la voix compte de 1 à 5.', 'No sample sentence in ' + languageName(sample.lang) + ' yet: the voice counts from 1 to 5.'))
            else c.setNotice(null)
          } else c.say(true, kt('Écoute impossible — ', 'Could not play — ') + ((out && out.error) || kt('le moteur de voix ne répond pas', 'the voice engine does not answer')))
        } catch (e) { c.say(true, kt('Écoute impossible — le moteur de voix ne répond pas', 'Could not play — the voice engine does not answer')) }
      }

      // The block picker: the model picker of Models, for one block of one setup. The list on the left, grouped by where a block comes from;
      // the selected one on the right with its price, its note and its own settings (keys, model, test). `target` is a slot, or 'line:<id>' / 'line:+'.
      const BlockPicker = (props) => {
        const c = props.calls
        const d = c.data
        const st = props.setup
        const [slotId, lineId] = props.target.split(':')
        const slot = d.slots.find((x) => x.id === slotId)
        const current = slotId === 'line' ? (lineId === '+' ? null : lineId) : st.blocks[slotId]
        const [q, setQ] = React.useState('')
        const [src, setSrc] = React.useState('all')
        const all = d.providers.filter((p) => p.slot === slotId && p.available === true && p.clone !== true)
        const list = all.filter((p) => (src === 'all' || sourceOf(p) === src) && (q.trim() === '' || (tx(p.name) + ' ' + p.id).toLowerCase().includes(q.trim().toLowerCase())))
        const [pick, setPick] = React.useState(current)
        const sel = list.find((p) => p.id === pick) || list.find((p) => p.id === current) || list[0] || null
        React.useEffect(() => {
          const onKey = (e) => { if (e.key === 'Escape') props.onClose() }
          window.addEventListener('keydown', onKey)
          return () => window.removeEventListener('keydown', onKey)
        }, [])
        const onLine = (id) => slotId === 'line' && st.line.includes(id)
        const use = (id) => {
          const next = ownSetup(st)
          if (slotId === 'line') {
            if (current === null) { if (!next.line.includes(id)) next.line.push(id) } else if (id !== current && !next.line.includes(id)) next.line = next.line.map((x) => (x === current ? id : x))
          } else {
            next.blocks[slotId] = id
            // A voice belongs to an engine: another Speak block keeps the voice only if it is the same engine.
            const p = d.providers.find((x) => x.id === id)
            if (slotId === 'speak' && (next.voice === null || p === undefined || p.engine !== next.voice.engine)) next.voice = null
          }
          props.onSave(next)
          props.onClose()
        }
        const useLabel = sel === null ? '' : slotId === 'line'
          ? (onLine(sel.id) ? kt('Déjà sur la Ligne', 'Already on the Line') : current !== null ? kt('Remplacer ', 'Replace ') + tx((d.providers.find((x) => x.id === current) || {}).name) : kt('Ajouter à la Ligne', 'Add to the Line'))
          : (sel.id === current ? kt('Utilisé', 'In use') : kt('Utiliser pour ', 'Use for ') + tx(slot.name))
        const groups = SOURCE_GROUPS.map((g) => [g, list.filter((p) => sourceOf(p) === g[0])]).filter((x) => x[1].length > 0)
        return h('div', { className: 'kbcl-pk-back', 'data-kb': 'kybernos-call-picker', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
          h('div', { className: 'kbcl-pk', role: 'dialog', 'aria-modal': 'true', 'aria-label': tx(slot.name) }, [
            h('div', { key: 'hd', className: 'kbcl-pk-head' }, [Ico(slot.icon, 18), h('strong', { key: 't' }, tx(slot.name) + ' · ' + kt('modèle', 'model')), h('span', { key: 's', className: 'kbcl-sub' }, setupName(st) + ' · ' + tx(slot.sub)),
              h('button', { key: 'x', type: 'button', className: 'kbcl-pk-x', 'data-act': 'picker-close', 'aria-label': kt('Fermer', 'Close'), onClick: props.onClose }, Ico('x', 18))]),
            h('div', { key: 'bd', className: 'kbcl-pk-body' }, [
              h('div', { key: 'mid', className: 'kbcl-pk-mid' }, [
                h('div', { key: 's', className: 'kbcl-pk-search' }, [Ico('search', 15), h('input', { key: 'i', type: 'search', value: q, 'data-field': 'picker-search', placeholder: kt('Chercher…', 'Search…'), 'aria-label': kt('Chercher', 'Search'), onChange: (e) => setQ(e.target.value) })]),
                h('div', { key: 'src', className: 'kbcl-seg', role: 'group' }, [['all', kt('Tout', 'All')]].concat(SOURCE_GROUPS.filter((g) => all.some((p) => sourceOf(p) === g[0]))).map((g) =>
                  h('button', { key: g[0], type: 'button', 'data-act': 'picker-src-' + g[0], 'aria-pressed': src === g[0] ? 'true' : 'false', onClick: () => setSrc(g[0]) }, g[1]))),
                h('div', { key: 'l', className: 'kbcl-pk-list' }, groups.length === 0 ? h('div', { className: 'kbcl-sub', style: { padding: '12px' } }, kt('Rien ne correspond.', 'Nothing matches.')) : groups.flatMap(([g, rows]) => [
                  h('div', { key: 'g-' + g[0], className: 'kbcl-pk-grp' }, [h('span', { key: 'n' }, g[1]), h('span', { key: 'c' }, String(rows.length))])
                ].concat(rows.map((p) => h('button', { key: p.id, type: 'button', className: 'kbcl-pk-row', 'data-pick': p.id, 'aria-pressed': sel !== null && sel.id === p.id ? 'true' : 'false', onClick: () => setPick(p.id), onDoubleClick: () => { if (!onLine(p.id)) use(p.id) } }, [
                  h('span', { key: 't', className: 'kbcl-tile' }, provTile(p)),
                  h('span', { key: 'n', className: 'kbcl-grow kbcl-pk-rn' }, [h('span', { key: 'a', className: 'kbcl-pk-id' }, tx(p.name)), h('span', { key: 'b', className: 'kbcl-sub' }, tx(p.price))]),
                  p.id === current || onLine(p.id) ? h('span', { key: 'u', className: 'kbcl-chip kbcl-ok' }, [h('i', { key: 'i' }), slotId === 'line' ? kt('sur la Ligne', 'on the Line') : kt('utilisé', 'in use')]) : (p.ready === true ? null : h('span', { key: 'r', className: 'kbcl-chip kbcl-warn' }, [h('i', { key: 'i' }), p.source === 'server' ? kt('connexion', 'sign-in') : kt('clé', 'key')]))
                ]))))),
                h('div', { key: 'f', className: 'kbcl-pk-foot' }, [String(list.length) + ' ' + kt('choix', 'choices'), h('span', { key: 'k', style: { marginLeft: 'auto' } }, kt('clic pour voir · double-clic pour choisir · échap pour fermer', 'click to look · double-click to use · esc to close'))])
              ]),
              h('aside', { key: 'side', className: 'kbcl-pk-side' }, sel === null ? null : [
                h('div', { key: 'in', className: 'kbcl-pk-sidein' }, [
                  // The block's own page, without its « Use » button: the setup's « Use » below is the one choice.
                  sel.fields.length > 0 || sel.test ? h(ProviderForm, { key: sel.id, provider: sel, calls: c, compact: true })
                    : h('div', { key: 'n', className: 'kbcl-prov' }, [h('div', { key: 'n', style: { fontSize: '17px', fontWeight: 700 } }, tx(sel.name)), h('div', { key: 'p', className: 'kbcl-sub' }, tx(sel.price)), h('div', { key: 't', className: 'kbcl-sub' }, tx(sel.note)),
                      sel.source === 'server' ? h('div', { key: 'k', className: 'kbcl-notice' }, sel.ready === true ? kt('Pas de clé : Kybernos la garde.', 'No key: Kybernos holds it.') : kt('Connecte-toi à Kybernos : ce bloc n’a pas de clé à coller, le serveur la garde.', 'Sign in to Kybernos: this block has no key to paste, the server holds it.')) : null]),
                  sel.source === 'models' ? h(FoundModels, { key: 'found-' + sel.id, calls: c, kinds: slotId === 'speak' ? ['speak'] : ['listen', 'realtime'] }) : null,
                  // Cloned voices are not a block: a chain whose agent's voice is a recording speaks it through ElevenLabs. Its key, model and consent sit with the Speak blocks.
                  slotId === 'speak' && d.providers.some((p) => p.id === 'elevenlabs') ? h('details', { key: 'clone', className: 'kbcl-clone', 'data-kb': 'kybernos-call-clone' }, [
                    h('summary', { key: 's' }, kt('Voix clonées (ElevenLabs)', 'Cloned voices (ElevenLabs)')),
                    h(ProviderForm, { key: 'f', provider: d.providers.find((p) => p.id === 'elevenlabs'), calls: c, compact: true })
                  ]) : null
                ]),
                h('div', { key: 'ft', className: 'kbcl-pk-sidefoot' }, [
                  h('button', { key: 'u', type: 'button', className: 'kbcl-btn kbcl-pri kbcl-pk-use', 'data-act': 'picker-use', disabled: c.busy || onLine(sel.id) || (sel.id === current && slotId !== 'line'), onClick: () => use(sel.id) }, useLabel),
                  slotId === 'line' && current !== null && st.line.length > 1 ? h('button', { key: 'r', type: 'button', className: 'kbcl-btn kbcl-red', style: { width: '100%', marginTop: '6px' }, 'data-act': 'picker-remove-line', onClick: () => { const next = ownSetup(st); next.line = next.line.filter((x) => x !== current); props.onSave(next); props.onClose() } }, kt('Retirer de la Ligne', 'Remove from the Line')) : null
                ])
              ])
            ])
          ]))
      }

      // One setup's page: its channels (worked out by the host), its chain of blocks, its voice, the agents linked to it.
      const SetupDetail = (props) => {
        const c = props.calls
        const d = c.data
        const st = props.setup
        const locked = st.managed === true
        const isDefault = d.settings.defaultSetup === st.id
        const [listening, setListening] = React.useState(false)
        const prov = (id) => d.providers.find((p) => p.id === id) || null
        const linked = knownAgents(d).filter((a) => (d.settings.agents[a] || {}).setup === st.id)
        const free = knownAgents(d).filter((a) => !linked.includes(a))
        const lockedNote = () => c.say(false, kt('Géré par Kybernos : duplique cette configuration pour changer un bloc.', 'Managed by Kybernos: duplicate this setup to change a block.'))
        const pickBtn = (id, target, key) => {
          const p = prov(id)
          return h('button', { key: key || target, type: 'button', className: 'kbcl-pick' + (id === 'none' ? ' kbcl-pick-none' : '') + (locked ? ' kbcl-pick-locked' : ''), 'data-act': 'pick-' + target, 'aria-disabled': locked ? 'true' : undefined, onClick: locked ? lockedNote : () => props.onPick(target) }, [
            id === 'none' ? null : h('span', { key: 't', className: 'kbcl-tile' }, p ? provTile(p) : id.slice(0, 1).toUpperCase()),
            (() => {
              const name = id === 'none' ? kt('Pas de visage · voix seule', 'No face · voice only') : tx(p ? p.name : id)
              const note = id === 'none' || p === null ? '' : locked ? kt('Inclus dans le prix', 'Included in the price') : tx(p.price)
              return h('span', { key: 'n', className: 'kbcl-grow kbcl-pick-rn', title: note === '' ? name : name + ' · ' + note }, [h('span', { key: 'a', className: 'kbcl-pick-id' }, name), note === '' ? null : h('span', { key: 'b', className: 'kbcl-pick-note' }, note)])
            })(),
            p !== null && p.ready !== true && id !== 'none' ? Chip('warn', p.source === 'server' ? kt('Connexion', 'Sign in') : kt('Clé manquante', 'Needs a key')) : null,
            Ico(locked ? 'lock' : 'chevron', 14)
          ])
        }
        // Each block's dot: the result of « Check this setup » when it has run, else what is known without asking (a key, the sign-in).
        const [checks, setChecks] = React.useState({})
        const blockState = (slot) => {
          if (slot === 'face' && st.blocks.face === 'none') return null
          // The Kybernos agent runs every block on the server: they all stand or fall with the sign-in.
          const id = st.mode === 'agent' ? 'account' : slot === 'think' ? 'engine' : slot
          const r = checks[id]
          if (r !== undefined && r.status !== 'run') return { state: r.status === 'ok' ? 'ok' : r.status === 'warn' ? 'warn' : 'bad', why: healthName(id) + ' : ' + healthText(r) }
          const ids = slot === 'line' ? st.line : [st.blocks[slot]]
          const missing = ids.map(prov).filter((p) => p !== null && p.ready !== true)
          if (missing.length > 0) return { state: 'warn', why: missing.map((p) => tx(p.name) + ' : ' + (p.source === 'server' ? kt('connecte-toi à Kybernos', 'sign in to Kybernos') : kt('clé manquante', 'a key is missing'))).join(' · ') }
          return { state: 'idle', why: kt('Prêt sur le papier : « Vérifier cette configuration » le prouve.', 'Ready on paper: “Check this setup” proves it.') }
        }
        const block = (sl) => h('div', { key: sl.id, className: 'kbcl-blk', 'data-call-slot': sl.id }, [
          h('div', { key: 'w', className: 'kbcl-who', title: tx(sl.name) + ' · ' + tx(sl.sub) }, [Ico(sl.icon, 16), h('span', { key: 'a', className: 'kbcl-who-n' }, tx(sl.name)), (() => { const b = blockState(sl.id); return b === null ? null : h('i', { key: 'd', className: 'kbcl-bdot', 'data-state': b.state, title: b.why, 'aria-label': b.why, role: 'img' }) })()]),
          (() => { const b = blockState(sl.id); return b !== null && (b.state === 'warn' || b.state === 'bad') ? h('div', { key: 'why', className: 'kbcl-sub kbcl-bwhy' }, b.why) : null })(),
          sl.id === 'line'
            ? h('div', { key: 'l', className: 'kbcl-lines' }, st.line.map((id) => pickBtn(id, 'line:' + id)).concat(locked ? [] : [h('button', { key: '+', type: 'button', className: 'kbcl-addl', 'data-act': 'pick-line:+', onClick: () => props.onPick('line:+') }, '+ ' + kt('Ajouter un transport', 'Add a transport'))]))
            : pickBtn(st.blocks[sl.id], sl.id)
        ])
        const chan = (ch) => {
          const k = st.channels[ch.id]
          const fix = k.fix && !locked ? prov(k.fix) : null
          const why = tx(ch.name) + ' : ' + tx(k.text)
          return h('div', { key: ch.id, className: 'kbcl-ch', 'data-channel': ch.id, 'data-state': k.state, title: why, 'aria-label': why, role: 'group' }, [
            h('span', { key: 'i', className: 'kbcl-ci' }, chanMark(ch.id, 14)),
            h('span', { key: 'n', className: 'kbcl-ch-n' }, tx(ch.name)),
            fix !== null ? h('button', { key: 'f', type: 'button', className: 'kbcl-link', 'data-act': 'fix-add-' + fix.id, title: kt('Ajouter ', 'Add ') + tx(fix.name), onClick: () => { const next = ownSetup(st); if (!next.line.includes(fix.id)) next.line.push(fix.id); props.onSave(next) } }, '+ ' + tx(fix.name)) : null
          ])
        }
        // The voice: the agent owns its own voice (its page); the setup gives the Speak engine and the voice used when the agent has none.
        const speak = prov(st.blocks.speak)
        const engine = speak !== null && typeof speak.engine === 'string' && c.voices !== null && Array.isArray(c.voices.engines) ? c.voices.engines.find((e) => e.id === speak.engine) : null
        const engineVoices = engine && Array.isArray(engine.voices) ? engine.voices : []
        const voiceId = st.voice !== null && st.voice !== undefined && speak !== null && st.voice.engine === speak.engine ? st.voice.voice : ''
        const voiceLang = (id) => { const v = engineVoices.find((x) => x.id === id); return v && v.lang ? String(v.lang) : '' }
        const voiceRow = speak === null ? null : speak.chain === 'agent'
          ? h('div', { key: 'v', className: 'kbcl-sub' }, kt('La voix de l’agent Kybernos, choisie par Kybernos pour l’instant.', 'The Kybernos agent’s voice, chosen by Kybernos for now.'))
          : speak.engine === null || speak.engine === undefined
            ? h('div', { key: 'v', className: 'kbcl-row' }, [h('span', { key: 't', className: 'kbcl-sub kbcl-grow' }, kt('La voix choisie dans Réglages › Voix de l’app.', 'The voice chosen in the app’s Voice settings.')),
              h('button', { key: 'l', type: 'button', className: 'kbcl-btn', 'data-act': 'listen-voice', disabled: listening, onClick: async () => { setListening(true); await playVoice(c, null, null, kt('fr', 'en')); setListening(false) } }, listening ? kt('Lecture…', 'Playing…') : kt('Écouter', 'Listen'))])
            : engine && engine.ready === true
              ? h('div', { key: 'v', className: 'kbcl-row', style: { flexWrap: 'nowrap' } }, [
                h('select', { key: 's', className: 'kbcl-in kbcl-grow', 'data-field': 'setup-voice', 'aria-label': kt('Voix par défaut', 'Default voice'), value: voiceId, disabled: c.busy || locked, onChange: (e) => { const next = ownSetup(st); next.voice = e.target.value === '' ? null : { engine: speak.engine, voice: e.target.value, lang: voiceLang(e.target.value) }; props.onSave(next) } },
                  [h('option', { key: '', value: '' }, kt('La voix par défaut du moteur', 'The engine’s default voice'))].concat(engineVoices.map((v) => h('option', { key: v.id, value: v.id }, (v.label || v.id) + (v.lang ? ' (' + v.lang + ')' : ''))))),
                h('button', { key: 'l', type: 'button', className: 'kbcl-btn', 'data-act': 'listen-voice', disabled: listening || voiceId === '', onClick: async () => { setListening(true); await playVoice(c, speak.engine, voiceId, voiceLang(voiceId)); setListening(false) } }, listening ? kt('Lecture…', 'Playing…') : kt('Écouter', 'Listen'))])
              : h('div', { key: 'v', className: 'kbcl-notice' }, kt('Ce moteur n’est pas prêt sur cet ordinateur', 'This engine is not ready on this computer') + (engine && engine.reason ? ' — ' + engine.reason : ''))
        const nOk = d.channels.filter((ch) => st.channels[ch.id].state === 'ok').length
        const health = setupHealth(st)
        return h('section', { className: 'kbcl-detail', 'data-kb': 'kybernos-call-setup', 'data-setup': st.id, 'data-mode': st.mode }, [
          h('div', { key: 'top', className: 'kbcl-row', style: { rowGap: '8px' } }, [
            h('span', { key: 'g', className: 'kbcl-glyph' + (locked ? ' kbcl-glyph-k' : '') }, locked ? kMark(20) : Ico(st.mode === 'agent' ? 'radio' : 'sliders', 18)),
            h('div', { key: 't', className: 'kbcl-grow', style: { minWidth: '200px' } }, [
              locked ? h('div', { key: 'n', style: { fontSize: '16px', fontWeight: 650 } }, setupName(st))
                : h('input', { key: st.id, className: 'kbcl-name', 'data-field': 'setup-name', 'aria-label': kt('Nom de la configuration', 'Setup name'), defaultValue: setupName(st), maxLength: 60, disabled: c.busy, onKeyDown: (e) => { if (e.key === 'Enter') e.target.blur() }, onBlur: (e) => { const v = e.target.value.trim(); if (v !== '' && v !== setupName(st)) { const next = ownSetup(st); next.name = v; props.onSave(next) } } }),
              h('div', { key: 's', className: 'kbcl-sub' }, [String(linked.length) + ' ' + kt('agent(s) relié(s)', 'linked agent(s)'),
                locked ? (st.cost !== null ? ' · ' + cents(st.cost) + kt(' la minute', ' per minute') : '') : ' · ≈ ' + cents(st.cost) + kt(' la minute', ' per minute'),
                ' · ' + nOk + '/' + d.channels.length + kt(' canaux prêts', ' channels ready')].join(''))
            ]),
            locked ? h('span', { key: 'k', className: 'kbcl-chip' }, [Ico('lock', 11), kt('Géré par Kybernos', 'Managed by Kybernos')]) : null,
            isDefault ? Chip('ok', kt('Par défaut', 'Default')) : null,
            Chip(health === 'ok' ? 'ok' : 'warn', health === 'ok' ? kt('Prêt', 'Ready') : kt('À régler', 'To set up'))
          ]),
          locked ? h('div', { key: 'bill', className: 'kbcl-notice', 'data-kb': 'kybernos-call-setup-bill' }, [tx(st.desc) + ' ',
            st.cost !== null ? kt('Prix facturé par Kybernos : ', 'Price billed by Kybernos: ') + cents(st.cost) + kt(' la minute, tout compris.', ' per minute, everything included.') : kt('Facturé par Kybernos à la minute, tout compris.', 'Billed by Kybernos per minute, everything included.')].join('')) : null,
          h('div', { key: 'ch', className: 'kbcl-sec' }, [
            h('div', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Canaux', 'Channels')), h('span', { key: 's', className: 'kbcl-sub' }, kt('où cette configuration peut répondre', 'where this setup can answer'))]),
            h('div', { key: 'g', className: 'kbcl-chans', 'data-kb': 'kybernos-call-channels' }, d.channels.map(chan))
          ]),
          h('div', { key: 'chain', className: 'kbcl-sec' }, [
            h('div', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Ce qui fait marcher l’appel', 'What makes the call work')), h('span', { key: 's', className: 'kbcl-sub' }, locked ? kt('choisie et tenue à jour par Kybernos', 'chosen and kept up to date by Kybernos') : kt('clique un bloc pour changer son modèle', 'click a block to change its model'))]),
            h('div', { key: 'c', className: 'kbcl-chain' }, d.slots.map(block).concat(locked ? [] : [h('div', { key: 'tot', className: 'kbcl-tot' }, [h('span', { key: 'a', className: 'kbcl-sub' }, kt('Estimation par minute d’appel (l’assistant parle la moitié du temps, hors offres gratuites ; prix relevés sur les sites des fournisseurs, à confirmer)', 'Estimate per call minute (the assistant speaks half the time, free tiers not deducted; prices read on the providers’ sites, confirm them)')), h('b', { key: 'b', 'data-kb': 'kybernos-call-cost' }, '≈ ' + cents(st.cost))])]))
          ]),
          h('div', { key: 'health', className: 'kbcl-sec', 'data-kb': 'kybernos-call-setup-health' }, [
            h('div', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Santé', 'Health')), h('span', { key: 's', className: 'kbcl-sub' }, kt('vert : prêt · orange : à régler', 'green: ready · orange: to set'))]),
            h(Health, { key: 'x', setup: st, onResult: setChecks })
          ]),
          h('div', { key: 'voice', className: 'kbcl-sec' }, [
            h('div', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Voix', 'Voice')), h('span', { key: 's', className: 'kbcl-sub' }, kt('la voix de secours quand l’agent n’a pas la sienne', 'the fallback voice when the agent has none of its own'))]),
            voiceRow
          ]),
          h('div', { key: 'ag', className: 'kbcl-sec' }, [
            h('div', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Agents', 'Agents')), h('span', { key: 's', className: 'kbcl-sub' }, isDefault ? kt('cette configuration sert à tous les agents qui ne sont reliés à aucun autre', 'this setup serves every agent linked to no other one') : kt('les agents qui appellent avec cette configuration', 'the agents that call with this setup'))]),
            h('div', { key: 'l', className: 'kbcl-row', 'data-kb': 'kybernos-call-setup-agents' }, linked.map((a) => h('span', { key: a, className: 'kbcl-agent', 'data-agent': a }, [h('span', { key: 'n' }, agentLabel(a)),
              h('button', { key: 'x', type: 'button', className: 'kbcl-pk-x', 'data-act': 'unlink-' + a, 'aria-label': kt('Délier ', 'Unlink ') + agentLabel(a), disabled: c.busy, onClick: () => props.onLink(a, null) }, Ico('x', 12))]))
              .concat(free.map((a) => h('button', { key: '+' + a, type: 'button', className: 'kbcl-addl', 'data-act': 'link-' + a, disabled: c.busy, onClick: () => props.onLink(a, st.id) }, '+ ' + kt('Relier ', 'Link ') + agentLabel(a))))),
            // An agent's own voice, face and language stay on its own page: this only points there.
            h('div', { key: 'p', className: 'kbcl-row kbcl-sub', 'data-kb': 'kybernos-call-per-agent' }, [
              h('span', { key: 't' }, kt('La voix, le visage et la langue propres à un agent se règlent sur sa page :', 'An agent’s own voice, face and language are set on its page:')),
              h('button', { key: 'v', type: 'button', className: 'kbcl-addl', 'data-act': 'open-kaby-voice', onClick: () => openKaby('voice') }, kt('Voix de Kaby', 'Kaby’s voice')),
              h('button', { key: 'f', type: 'button', className: 'kbcl-addl', 'data-act': 'open-kaby-face', onClick: () => openKaby('face') }, kt('Visage de Kaby', 'Kaby’s face'))])
          ]),
          h('details', { key: 'opts', className: 'kbcl-sec kbcl-opts' }, [
            h('summary', { key: 'h', className: 'kbcl-sech' }, [h('b', { key: 'b' }, kt('Options d’appel', 'Call options')), h('span', { key: 's', className: 'kbcl-sub' }, kt('sons, durée, attente du visage · valent pour toutes les configurations', 'sounds, length, face wait · hold for every setup'))]),
            h(CallOptions, { key: 'o', calls: c })
          ]),
          h('div', { key: 'foot', className: 'kbcl-row kbcl-foot' }, [
            isDefault ? null : h('button', { key: 'd', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'setup-default', disabled: c.busy, onClick: () => c.save({ defaultSetup: st.id }) }, kt('Utiliser par défaut', 'Use as default')),
            h('button', { key: 'c', type: 'button', className: 'kbcl-btn', 'data-act': 'setup-duplicate', disabled: c.busy, onClick: props.onDuplicate }, locked ? kt('Dupliquer pour personnaliser', 'Duplicate to customise') : kt('Dupliquer', 'Duplicate')),
            h('span', { key: 's', className: 'kbcl-grow' }),
            locked ? null : h('button', { key: 'x', type: 'button', className: 'kbcl-btn kbcl-red', 'data-act': 'setup-delete', disabled: c.busy, onClick: props.onDelete }, kt('Supprimer', 'Delete'))
          ])
        ])
      }

      const Setups = (props) => {
        const c = props.calls
        const d = c.data
        const all = d.setups
        const [selId, setSelId] = React.useState(d.settings.defaultSetup)
        const [filter, setFilter] = React.useState('all')
        const [q, setQ] = React.useState('')
        const [picking, setPicking] = React.useState(null)
        const sel = all.find((s) => s.id === selId) || all.find((s) => s.id === d.settings.defaultSetup) || all[0]
        const own = all.filter((s) => !s.managed).map(ownSetup)
        const saveOwn = (list) => c.save({ setups: list })
        const saveOne = (next) => saveOwn(own.map((s) => (s.id === next.id ? next : s)))
        const add = async (base) => {
          const id = newSetupId()
          const made = base !== undefined ? Object.assign(ownSetup(base), { id: id, name: (setupName(base) + kt(' (copie)', ' (copy)')).slice(0, 60) }, base.managed ? { from: base.id } : {})
            : { id: id, name: kt('Nouvelle configuration', 'New setup'), blocks: { listen: 'groq', think: 'session', speak: 'edge', face: 'none' }, line: ['livekit'], voice: null }
          if (await saveOwn(own.concat([made]))) setSelId(id)
        }
        const remove = async () => {
          if (!window.confirm(kt('Supprimer cette configuration ? Les agents reliés reprennent la configuration par défaut.', 'Delete this setup? Linked agents go back to the default setup.'))) return
          const left = own.filter((s) => s.id !== sel.id)
          const patch = { setups: left }
          // The default goes to another setup first: a call never looks for one that is gone.
          if (d.settings.defaultSetup === sel.id) patch.defaultSetup = left.length > 0 ? left[0].id : all.find((s) => s.managed).id
          const unlink = knownAgents(d).filter((a) => (d.settings.agents[a] || {}).setup === sel.id)
          if (unlink.length > 0) patch.agents = Object.fromEntries(unlink.map((a) => [a, { setup: null }]))
          if (await c.save(patch)) setSelId(patch.defaultSetup || d.settings.defaultSetup)
        }
        // Linking an agent drops the way of calling and the face it had set for itself: the setup decides them from now on.
        const link = (agent, setupId) => c.save({ agents: { [agent]: setupId === null ? { setup: null } : { setup: setupId, callMode: null, face: null } } })
        const counts = {
          all: all.length,
          kybernos: all.filter((s) => s.managed).length,
          web: all.filter((s) => s.channels.web.state !== 'no').length,
          phone: all.filter((s) => s.channels.phone.state !== 'no').length,
          todo: all.filter((s) => setupHealth(s) !== 'ok').length
        }
        const match = (s) => (filter === 'all' || (filter === 'kybernos' ? s.managed : filter === 'todo' ? setupHealth(s) !== 'ok' : s.channels[filter].state !== 'no'))
          && (q.trim() === '' || setupName(s).toLowerCase().includes(q.trim().toLowerCase()))
        const shown = all.filter(match)
        const item = (s) => h('button', { key: s.id, type: 'button', className: 'kbcl-item', 'data-act': 'setup-' + s.id, 'aria-current': sel && s.id === sel.id ? 'true' : 'false', onClick: () => setSelId(s.id) }, [
          h('span', { key: 'g', className: 'kbcl-glyph' + (s.managed ? ' kbcl-glyph-k' : '') }, s.managed ? kMark(18) : Ico(s.mode === 'agent' ? 'radio' : 'sliders', 16)),
          h('span', { key: 't', className: 'kbcl-grow kbcl-pk-rn' }, [h('span', { key: 'n', className: 'kbcl-pk-id', style: { fontWeight: 600 } }, setupName(s) + (s.id === d.settings.defaultSetup ? ' · ' + kt('par défaut', 'default') : '')),
            h('span', { key: 'm', className: 'kbcl-mini' }, d.channels.map((ch) => h('span', { key: ch.id, 'data-state': s.channels[ch.id].state, title: tx(ch.name) + ' : ' + tx(s.channels[ch.id].text), 'aria-label': tx(ch.name) }, chanMark(ch.id, 14))))]),
          h('i', { key: 'd', className: 'kbcl-hdot', 'data-state': setupHealth(s) })
        ])
        return [
          h('div', { key: 'lc', className: 'kbcl-lc' }, [
            h('div', { key: 'list', className: 'kbcl-list', role: 'group', 'aria-label': 'Setups' }, [
              h('div', { key: 'top', className: 'kbcl-row' }, [h('input', { key: 'q', type: 'search', className: 'kbcl-in kbcl-grow', 'data-field': 'setup-search', placeholder: kt('Chercher', 'Search'), 'aria-label': kt('Chercher une configuration', 'Search a setup'), value: q, onChange: (e) => setQ(e.target.value) }),
                h('button', { key: 'n', type: 'button', className: 'kbcl-btn', 'data-act': 'setup-new', disabled: c.busy, onClick: () => add() }, '+ ' + kt('Nouveau', 'New'))]),
              h('div', { key: 'chips', className: 'kbcl-row', style: { gap: '4px' } }, [['all', kt('Tous', 'All')], ['kybernos', 'Kybernos'], ['web', 'Web'], ['phone', kt('Téléphone', 'Phone')], ['todo', kt('À régler', 'To set up')]].map((f) =>
                h('button', { key: f[0], type: 'button', className: 'kbcl-fchip', 'data-act': 'filter-' + f[0], 'aria-pressed': filter === f[0] ? 'true' : 'false', onClick: () => setFilter(f[0]) }, f[1] + ' · ' + counts[f[0]]))),
              shown.length === 0 ? h('div', { key: 'none', className: 'kbcl-sub' }, kt('Aucune configuration ne correspond.', 'No setup matches.'))
                : [[true, kt('Gérés par Kybernos', 'Managed by Kybernos')], [false, kt('Tes configurations', 'Your setups')]].flatMap(([mg, label]) => {
                  const g = shown.filter((s) => s.managed === mg)
                  return g.length === 0 ? [] : [h('div', { key: 'g' + mg, className: 'kbcl-glabel' }, label + ' (' + g.length + ')')].concat(g.map(item))
                })
            ]),
            sel ? h(SetupDetail, { key: sel.id, calls: c, setup: sel, onPick: setPicking, onSave: saveOne, onLink: link, onDuplicate: () => add(sel), onDelete: remove }) : null
          ]),
          picking !== null && sel ? h(BlockPicker, { key: 'picker', calls: c, setup: sel, target: picking, onSave: saveOne, onClose: () => setPicking(null) }) : null
        ]
      }

      // The audio models found in Models, with « Check these models ». Shown in the block picker when « Your Models » is the selected block
      // (2026-12-07: the « Shared settings » panel is gone; `kinds` keeps the block's own kind, realtime ones are listed with the listening).
      const FoundModels = (props) => {
        const c = props.calls
        const kinds = props.kinds || ['listen', 'speak', 'realtime']
        const [checked, setChecked] = React.useState({})
        const [checking, setChecking] = React.useState(false)
        const audio = (c.models || []).map((g) => ({ provider: g.provider, models: g.models.filter((m) => kinds.includes(m.kind)) })).filter((g) => g.models.length > 0)
        const kindLabel = (k) => (k === 'listen' ? kt('écoute', 'listening') : k === 'speak' ? kt('voix', 'voice') : kt('temps réel', 'realtime'))
        const modelKey = (g, m) => g.provider + ':' + m.id
        // "Check these models": the app asks each one, on real speech, and says which way works (or that none does).
        const checkAll = async () => {
          setChecking(true)
          setChecked({})
          for (const g of audio) {
            for (const m of g.models) {
              const key = modelKey(g, m)
              if (/voiceclone|voicedesign/i.test(m.id)) { setChecked((o) => Object.assign({}, o, { [key]: { state: 'skip' } })); continue }
              setChecked((o) => Object.assign({}, o, { [key]: { state: 'run' } }))
              const got = await fetch('/kybernos/models/audio/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: g.provider, model: m.id }) }).then((x) => x.json()).catch(() => null)
              const last = got && Array.isArray(got.tried) && got.tried.length > 0 ? got.tried[got.tried.length - 1] : null
              setChecked((o) => Object.assign({}, o, { [key]: got && got.ok === true ? { state: 'ok', family: got.family } : { state: 'no', code: got && got.code, note: (got && got.error) || (last && last.note) || '' } }))
            }
          }
          setChecking(false)
        }
        const modelChip = (g, m) => {
          const r = checked[modelKey(g, m)]
          const label = m.id + ' · ' + kindLabel(m.kind)
          if (r === undefined) return Chip('', label)
          if (r.state === 'run') return Chip('', label + ' …')
          if (r.state === 'skip') return Chip('', label + ' · ' + kt('demande un échantillon de voix', 'needs a voice sample'))
          if (r.state === 'ok') return Chip('ok', label + (m.kind === 'realtime' ? ' · ' + kt('se connecte (pas encore utilisé)', 'connects (not used yet)') : ' · ' + kt('marche', 'works')))
          return Chip('warn', label + ' · ' + (r.code === 'no-key' ? kt('pas de clé pour ce fournisseur', 'no key for this provider') : r.code === 'no-address' ? kt('adresse du fournisseur inconnue', 'provider address unknown') : kt('aucune façon connue de lui parler', 'no known way to talk to it')))
        }
        return audio.length > 0 ? h('div', { key: 'found', className: 'kbcl-found', 'data-kb': 'kybernos-call-found-models' }, [
            h('div', { key: 't', style: { fontWeight: 600 } }, kt('Trouvé dans tes Modèles : ', 'Found in your Models: ') + audio.map((g) => g.provider).join(', ')),
            h('div', { key: 'd', className: 'kbcl-sub' }, kt('Déjà payé par ton offre, sans nouvelle clé : les modèles de voix et d’écoute se choisissent dans les blocs d’une configuration ; les modèles temps réel sont détectés, pas encore utilisés dans les appels.', 'Already paid by your plan, no new key: voice and listening models are chosen in a setup’s blocks; realtime models are detected, not used in calls yet.')),
            h('div', { key: 'm', className: 'kbcl-row' }, audio.flatMap((g) => g.models.map((m) => h('span', { key: modelKey(g, m), 'data-model': modelKey(g, m) }, modelChip(g, m))))),
            h('div', { key: 'b', className: 'kbcl-row' }, [h('button', { key: 'c', type: 'button', className: 'kbcl-btn', 'data-act': 'check-models', disabled: checking, onClick: checkAll }, checking ? kt('Vérification…', 'Checking…') : kt('Vérifier ces modèles', 'Check these models')), h('span', { key: 's', className: 'kbcl-sub' }, kt('Envoie quelques mots à chacun, avec la clé déjà configurée.', 'Sends a few words to each, with the key already set up.'))])
          ]) : null
      }

      // What holds for every setup (sounds, how long a call may last, how long the Kybernos face is waited for): at the bottom of each setup's page.
      const CallOptions = (props) => {
        const c = props.calls
        const s = c.data.settings
        const [sound, setSound] = React.useState(soundsOn())
        return h('div', { className: 'kbcl-optrows', 'data-kb': 'kybernos-call-options' }, [
            h('label', { key: 'snd', className: 'kbcl-check' }, [h('input', { key: 'i', type: 'checkbox', 'data-field': 'sounds', checked: sound, onChange: (e) => { try { window.localStorage.setItem(SOUND_KEY, e.target.checked ? '1' : '0') } catch (x) { /* storage blocked */ } setSound(e.target.checked) } }), h('span', { key: 't' }, kt('Petits sons pendant l’appel (sur ce navigateur)', 'Small sounds during a call (on this browser)'))]),
            h('div', { key: 'lim', className: 'kbcl-row' }, [
              h('span', { key: 'a', className: 'kbcl-lab' }, kt('Raccrocher tout seul après', 'Hang up by itself after')),
              h('input', { key: 'n1', type: 'number', min: 1, max: 60, 'data-field': 'silenceMinutes', 'aria-label': kt('Minutes sans parole avant de raccrocher', 'Minutes of silence before hanging up'), className: 'kbcl-in kbcl-num', defaultValue: s.silenceMinutes, disabled: c.busy, onBlur: (e) => { const v = Number.parseInt(e.target.value, 10); if (Number.isInteger(v) && v !== s.silenceMinutes) c.save({ silenceMinutes: v }) } }),
              h('span', { key: 'b', className: 'kbcl-sub' }, kt('min sans parole, ou', 'min of silence, or')),
              h('input', { key: 'n2', type: 'number', min: 5, max: 240, 'data-field': 'maxMinutes', 'aria-label': kt('Durée maximale d’un appel en minutes', 'Maximum call duration in minutes'), className: 'kbcl-in kbcl-num', defaultValue: s.maxMinutes, disabled: c.busy, onBlur: (e) => { const v = Number.parseInt(e.target.value, 10); if (Number.isInteger(v) && v !== s.maxMinutes) c.save({ maxMinutes: v }) } }),
              h('span', { key: 'c', className: 'kbcl-sub' }, kt('min au maximum', 'min at the most'))
            ]),
            // The Kybernos face: how long the call waits for it (a cold card takes minutes) before it goes on as voice only; the face still joins if it comes later.
            h('div', { key: 'fw', className: 'kbcl-row' }, [
              h('span', { key: 'a', className: 'kbcl-lab' }, kt('Attendre le visage Kybernos', 'Wait for the Kybernos face')),
              h('input', { key: 'n3', type: 'number', min: 5, max: 240, 'data-field': 'faceWaitSeconds', 'aria-label': kt('Secondes d’attente du visage Kybernos', 'Seconds to wait for the Kybernos face'), className: 'kbcl-in kbcl-num', defaultValue: s.faceWaitSeconds, disabled: c.busy, onBlur: (e) => { const v = Number.parseInt(e.target.value, 10); if (Number.isInteger(v) && v !== s.faceWaitSeconds) c.save({ faceWaitSeconds: v }) } }),
              h('span', { key: 'b', className: 'kbcl-sub' }, kt('s avant de continuer en voix seule', 's before going on as voice only'))
            ]),
            // What a full-agent call leaves behind on this computer (temporary.mjs).
            h('div', { key: 'hist', className: 'kbcl-row' }, [
              h('span', { key: 'a', className: 'kbcl-lab' }, kt('Historique des appels', 'Call history')),
              h('select', { key: 's', className: 'kbcl-in', 'data-field': 'history', 'aria-label': kt('Historique des appels', 'Call history'), value: s.history ?? 'all', disabled: c.busy, onChange: (e) => c.save({ history: e.target.value }) }, [
                h('option', { key: 'all', value: 'all' }, kt('Tout garder', 'Keep all')),
                h('option', { key: 'actions', value: 'actions' }, kt('Actions seulement', 'Actions only')),
                h('option', { key: 'nothing', value: 'nothing' }, kt('Ne rien garder', 'Keep nothing'))
              ]),
              h('span', { key: 'b', className: 'kbcl-sub' }, s.history === 'actions' ? kt('Le Journal garde ce qui a été fait, sans le texte. Les fichiers créés restent.', 'The Journal keeps what was done, without the text. Files it made stay.')
                : s.history === 'nothing' ? kt('Rien de l’appel ne reste sur cet ordinateur. Les fichiers créés et les messages envoyés restent.', 'Nothing of the call stays on this computer. Files it made and messages it sent stay.')
                  : kt('Ce que tu demandes à l’agent vocal s’ajoute à la conversation.', 'What you ask the voice agent for is added to the chat.'))
            ])
        ])
      }

      // Health: one button, every slot. The microphone is the browser's to check; the rest is the host's.
      const micCheck = async () => {
        try {
          const md = navigator.mediaDevices
          if (!md || typeof md.getUserMedia !== 'function') return { id: 'mic', status: 'bad', code: 'no-api' }
          const stream = await md.getUserMedia({ audio: true })
          const AC = window.AudioContext || window.webkitAudioContext
          let peak = 0
          if (typeof AC === 'function') {
            const ac = new AC()
            const an = ac.createAnalyser()
            an.fftSize = 512
            ac.createMediaStreamSource(stream).connect(an)
            const buf = new Uint8Array(an.fftSize)
            const until = Date.now() + 1500
            while (Date.now() < until) { an.getByteTimeDomainData(buf); for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128)); await new Promise((r) => setTimeout(r, 60)) }
            try { ac.close() } catch (e) { /* closed */ }
          }
          stream.getTracks().forEach((t) => t.stop())
          return { id: 'mic', status: peak > 6 ? 'ok' : 'warn', code: peak > 6 ? 'ok' : 'quiet' }
        } catch (e) { return { id: 'mic', status: 'bad', code: 'blocked', detail: String(e && e.name ? e.name : e) } }
      }
            const healthName = (id) => ({ mic: kt('Microphone', 'Microphone'), listen: kt('Écoute', 'Listen'), speak: kt('Voix', 'Speak'), face: kt('Visage', 'Face'), line: kt('Ligne', 'Line'), engine: kt('Moteur d’appel', 'Call engine'), account: kt('Compte Kybernos', 'Kybernos account') })[id]
      const healthText = (r) => {
        const k = r.id + ':' + r.code
        const detail = r.detail ? ' ' + String(r.detail) : ''
        const T = {
          'mic:ok': kt('Il t’entend.', 'It hears you.'), 'mic:quiet': kt('Aucun son détecté. Parle, ou choisis un autre micro.', 'No sound detected. Speak, or pick another microphone.'),
          'mic:no-answer': kt('Pas de réponse du navigateur : autorise le micro.', 'No answer from the browser: allow the microphone.'), 'mic:blocked': kt('Le navigateur bloque le micro.', 'The browser blocks the microphone.') + detail, 'mic:no-api': kt('Ce navigateur n’a pas accès au micro.', 'This browser has no microphone access.'),
          'listen:ok': kt('La clé fonctionne.', 'The key works.'), 'listen:no-key': kt('Aucune clé enregistrée.', 'No key saved.'), 'listen:refused': kt('La clé est refusée : colle-la de nouveau.', 'The key is refused: paste it again.'), 'listen:failed': detail, 'listen:no-model': kt('Aucun modèle d’écoute choisi.', 'No listening model chosen.'), 'listen:no-address': kt('L’adresse de ce fournisseur est inconnue.', 'The address of this provider is unknown.'), 'listen:unknown-model': kt('Ce modèle n’est plus dans tes Modèles.', 'This model is no longer in your Models.'), 'listen:not-wired': kt('Ce fournisseur n’est pas encore branché.', 'This provider is not wired yet.'),
          'speak:ok': kt('La voix répond en ', 'The voice answers in ') + (r.ms / 1000).toFixed(1) + ' s.', 'speak:fell-back': kt('Cette voix n’a pas pu parler, une autre a pris le relais.', 'That voice could not speak, another took over.') + detail, 'speak:failed': detail,
          'face:ok': kt('Le compte répond', 'The account answers') + (r.detail ? ' · ' + r.detail + kt(' crédits', ' credits') : '') + '.', 'face:voice-only': kt('Pas de visage choisi : appels à la voix seule.', 'No face chosen: calls are voice only.'), 'face:server-face': kt('Le visage Kybernos est celui du serveur : rien à vérifier ici, il se réveille au moment d’un appel en mode agent complet.', 'The Kybernos face is the server’s: nothing to check here, it wakes up at a call in full agent mode.'), 'face:no-key': kt('Pas de clé : l’appel se fera à la voix seule.', 'No key: the call will be voice only.'), 'face:refused': kt('La clé est refusée : colle-la de nouveau.', 'The key is refused: paste it again.'), 'face:failed': detail,
          'account:ok': kt('Connecté : l’agent Kybernos répond.', 'Signed in: the Kybernos agent answers.'), 'account:not-signed-in': kt('Connecte-toi à ton compte Kybernos (Réglages › Mon compte).', 'Sign in to your Kybernos account (Settings › My account).'),
          'line:ok': kt('La connexion est bonne.', 'The connection is good.'), 'line:no-key': kt('Adresse, clé ou secret manquants.', 'Address, key or secret missing.'), 'line:refused': kt('La clé ou le secret sont refusés.', 'The key or the secret is refused.'), 'line:failed': detail,
          'engine:installed': kt('Installé sur cet ordinateur.', 'Installed on this computer.'), 'engine:running': kt('Installé et démarré.', 'Installed and running.'), 'engine:not-installed': kt('Le moteur d’appel n’est pas installé sur cet ordinateur.', 'The call engine is not installed on this computer.'), 'engine:broken': kt('Le moteur d’appel est abîmé.', 'The call engine is damaged.') + detail
        }
        return T[k] !== undefined ? T[k] : (r.code === 'timeout' ? kt('Pas de réponse à temps.', 'No answer in time.') : (r.code === 'failed' ? (r.detail ? String(r.detail) : kt('Échec.', 'Failed.')) : String(r.code)))
      }
      // The checks of ONE setup, run from its page: the microphone (the browser's), then what its way of calling needs.
      const healthOrder = (st) => ['mic'].concat(st.mode === 'agent' ? ['account'] : st.mode === 'mixed' ? [] : ['listen', 'speak'].concat(st.blocks.face === 'none' ? [] : ['face']).concat(['line', 'engine']))
      const Health = (props) => {
        const st = props.setup
        const order = healthOrder(st)
        const [rows, setRows] = React.useState({})
        React.useEffect(() => { if (typeof props.onResult === 'function') props.onResult(rows) }, [rows])
        const [running, setRunning] = React.useState(false)
        const [inst, setInst] = React.useState(null) // the call engine's install: null | { state, step, last, code, error }
        const mounted = React.useRef(true)
        React.useEffect(() => () => { mounted.current = false }, [])
        const merge = (more) => setRows((old) => Object.assign({}, old, more))
        const run = async () => {
          setRunning(true)
          setRows(Object.fromEntries(order.map((id) => [id, { status: 'run' }])))
          // The two answers are shown as they come: a browser that waits for the user to allow the microphone must not hold back the rest.
          const hostDone = post('/health', { setup: st.id }).then((host) => {
            const next = {}
            if (host !== null && host.ok === true) for (const ck of host.checks) next[ck.id] = ck
            else for (const id of order) if (id !== 'mic') next[id] = { id: id, status: 'bad', code: 'failed', detail: (host && host.error) || hostFailure('unreachable').error }
            merge(next)
          })
          const micDone = Promise.race([micCheck(), new Promise((resolve) => setTimeout(() => resolve({ id: 'mic', status: 'warn', code: 'no-answer' }), 12000))]).then((m) => merge({ mic: m }))
          await Promise.all([hostDone, micDone])
          setRunning(false)
        }
        // The engine is installed by the host in the background (minutes): follow it, then check again.
        const follow = async () => {
          const r = await post('/engine', { action: 'status' })
          if (!mounted.current) return
          setInst(r)
          if (r !== null && r.state === 'running') setTimeout(follow, 2500)
          else if (r !== null && r.state === 'done') run()
        }
        const install = async () => {
          const r = await post('/engine', { action: 'install' })
          if (!mounted.current) return
          if (r === null || r.ok === false) { setInst({ state: 'failed', code: (r && r.code) || 'failed', error: (r && r.error) || hostFailure('unreachable').error }); return }
          setInst(r)
          setTimeout(follow, 1500)
        }
        return [
          h('div', { key: 'top', className: 'kbcl-row' }, [h('button', { key: 'b', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'run-health', disabled: running, onClick: run }, running ? kt('Vérification…', 'Checking…') : kt('Vérifier cette configuration', 'Check this setup')), h('span', { key: 's', className: 'kbcl-sub' }, kt('le micro, puis chaque bloc, avec tes clés', 'the microphone, then each block, with your keys'))]),
          Object.keys(rows).length === 0 ? null : h('div', { key: 'rows', className: 'kbcl-slots', 'data-kb': 'kybernos-call-health' }, order.map((id) => {
            const r = rows[id]
            const state = r === undefined ? 'idle' : r.status
            const icon = state === 'ok' || state === 'warn' || state === 'bad' || state === 'run' ? state : 'idle'
            return h('div', { key: id, className: 'kbcl-slot kbcl-hrow', 'data-check': id, 'data-status': state }, h('div', { className: 'kbcl-row', style: { flexWrap: 'nowrap' } }, [
              Ico(icon, 22, 'kbcl-hic-' + state),
              h('span', { key: 'n', style: { fontWeight: 600, minWidth: '120px' } }, healthName(id)),
              h('span', { key: 'm', className: 'kbcl-sub kbcl-grow', 'data-kb': id === 'engine' ? 'kybernos-call-engine-state' : undefined }, id === 'engine' && inst !== null && inst.state === 'running' ? kt('Installation en cours (', 'Installing (') + (inst.step === 'packages' ? kt('paquets', 'packages') : kt('environnement', 'environment')) + ')… ' + (inst.last || '') : id === 'engine' && inst !== null && inst.state === 'failed' ? kt('L’installation a échoué : ', 'The install failed: ') + (inst.error || inst.last || inst.code) : st === 'idle' ? kt('Pas encore vérifié', 'Not checked yet') : st === 'run' ? kt('Vérification…', 'Checking…') : healthText(r)),
              id === 'engine' && (state === 'bad') && r && (r.code === 'not-installed' || r.code === 'broken') && !(inst !== null && inst.state === 'running') ? h('button', { key: 'ins', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'install-engine', onClick: install }, inst !== null && inst.state === 'failed' ? kt('Réessayer', 'Try again') : (r.code === 'broken' ? kt('Réparer', 'Repair') : kt('Installer en un clic', 'Install in one click'))) : null,
            ]))
          }))
        ]
      }

      // The strip under the title: four small figures, each with a little chart of what it counts. Shown on every tab.
      // Setups: how many, and a bar of their health; Default: its name and the channels it serves; Agents: one dot per known
      // agent, filled when it is linked to a setup; Calls: the calls started on this computer over the last 14 days (counts only).
      const CallStats = (props) => {
        const d = props.calls.data
        if (d === null || !Array.isArray(d.setups)) return null
        const all = d.setups
        const health = { ok: 0, warn: 0, no: 0 }
        for (const st of all) health[setupHealth(st)] += 1
        const def = all.find((st) => st.id === d.settings.defaultSetup) || null
        const agents = knownAgents(d)
        const linked = agents.filter((a) => typeof (d.settings.agents[a] || {}).setup === 'string')
        const days = []
        const now = new Date()
        for (let i = 13; i >= 0; i--) {
          const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
          const key = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0')
          const e = d.usage && d.usage.days ? d.usage.days[key] : undefined
          days.push({ key, n: e && Number.isInteger(e.calls) ? e.calls : 0 })
        }
        const total = days.reduce((x, y) => x + y.n, 0)
        const peak = Math.max(1, ...days.map((x) => x.n))
        const seg = (k, n) => (n > 0 ? h('i', { key: k, 'data-state': k, style: { flexGrow: n } }) : null)
        const cell = (k, label, value, chart, title) => h('div', { key: k, className: 'kbcl-st', 'data-stat': k, title: title || undefined }, [
          h('div', { key: 'l', className: 'kbcl-st-l' }, label),
          h('div', { key: 'v', className: 'kbcl-st-v' }, value),
          h('div', { key: 'c', className: 'kbcl-st-c' }, chart)])
        return h('div', { className: 'kbcl-stats', 'data-kb': 'kybernos-call-stats' }, [
          cell('setups', kt('Configurations', 'Setups'), [h('b', { key: 'n' }, String(all.length)), h('span', { key: 's' }, '· ' + health.ok + kt(' prêts', ' ready'))],
            h('span', { className: 'kbcl-hbar' }, [seg('ok', health.ok), seg('warn', health.warn), seg('no', health.no)]),
            health.ok + kt(' prêts, ', ' ready, ') + health.warn + kt(' à régler, ', ' to set up, ') + health.no + kt(' hors service', ' out of service')),
          cell('default', kt('Par défaut', 'Default'), h('b', { className: 'kbcl-st-name' }, def !== null ? setupName(def) : '—'),
            def !== null ? h('span', { className: 'kbcl-mini' }, d.channels.map((ch) => h('span', { key: ch.id, 'data-state': def.channels[ch.id].state, title: tx(ch.name) + ' : ' + tx(def.channels[ch.id].text) }, chanMark(ch.id, 13)))) : null,
            kt('La configuration des agents qui ne sont reliés à aucun autre', 'The setup of agents linked to no other')),
          cell('agents', kt('Agents reliés', 'Linked agents'), [h('b', { key: 'n' }, String(linked.length)), h('span', { key: 's' }, '/ ' + agents.length)],
            h('span', { className: 'kbcl-adots' }, agents.map((a) => h('i', { key: a, 'data-on': linked.includes(a) ? 'true' : 'false', title: agentLabel(a) + (linked.includes(a) ? '' : kt(' : suit le défaut', ': follows the default')) }))),
            linked.map(agentLabel).join(', ') || kt('Aucun : tous suivent le défaut', 'None: all follow the default')),
          cell('calls', kt('Appels · 14 j', 'Calls · 14 d'), [h('b', { key: 'n' }, String(total)), h('span', { key: 's' }, total === 0 ? kt('· pas encore', '· none yet') : kt('· ', '· ') + days[13].n + kt(' aujourd’hui', ' today'))],
            h('span', { className: 'kbcl-spark', 'aria-hidden': 'true' }, days.map((x, i) => h('i', { key: x.key, 'data-today': i === 13 ? 'true' : 'false', style: { height: (x.n === 0 ? 2 : Math.max(4, Math.round(22 * x.n / peak))) + 'px' }, title: x.key + ' : ' + x.n }))),
            kt('Appels lancés depuis cet ordinateur, jour par jour', 'Calls started from this computer, day by day'))
        ])
      }

      const SettingsPage = () => {
        const c = useCalls()
        const [open, setOpen] = React.useState({})
        // Sent here by the call panel or by the gear: land on the tab that was asked for, even if the page was already open on another one.
        React.useEffect(() => {
          // The tabs of before (« overview », « providers », « health », « options ») all land on the setups: the shared settings live in each setup now.
          const take = () => { const g = settingsGoto; if (g === null) return; settingsGoto = null; }
          take()
          subscribers.add(take)
          return () => { subscribers.delete(take) }
        }, [])
        if (c.data === null) return h('div', { className: 'kbcl-page', 'data-kb': 'kybernos-call-settings' }, h('div', { className: 'kbcl-sub' }, kt('Lecture des réglages…', 'Reading the settings…')))
        if (c.data.ok !== true) {
          // 404: the routes are not mounted (relaunch DSH). Anything else: the service could not be reached just now, so try again.
          const absent = c.data.down === 'absent'
          return h('div', { className: 'kbcl-page', 'data-kb': 'kybernos-call-settings' }, h('div', { className: 'kbcl-notice kbcl-bad', 'data-kb': 'kybernos-call-down' },
            hostFailure(absent ? 'absent' : 'unreachable').error.replace(/^./, (ch) => ch.toUpperCase()) + '.',
            absent ? null : h('button', { type: 'button', className: 'kbcl-btn', 'data-act': 'retry', style: { marginLeft: '12px' }, onClick: () => c.load() }, kt('Réessayer', 'Try again'))))
        }
        const helps = HELP()
        const toggle = (id) => () => setOpen((o) => Object.assign({}, o, { [id]: !o[id] }))
        // One page: the setups, each with its own health and, at its bottom, what holds for every setup (sounds, limits).
        return h('div', { className: 'kbcl-page kbcl-wide', 'data-kb': 'kybernos-call-settings' }, [
          h('div', { key: 'head', className: 'kbcl-row kbcl-headrow' }, [
            h('div', { key: 't', className: 'kbcl-grow' }, pageHead({ key: 'top', title: kt('Appels audio et vidéo', 'Audio & Video Calls'), className: 'kbcl-title', after: h(HelpPill, { id: 'kybernos-call', open: open.help === true, onToggle: toggle('help') }) }))
          ]),
          open.help === true ? h(HelpBox, { key: 'helpbox', id: 'kybernos-call', lead: LEAD(), lines: helps.setups, open: true }) : null,
          h(CallStats, { key: 'stats', calls: c }),
          c.notice !== null ? h('div', { key: 'n', className: 'kbcl-notice' + (c.notice.bad ? ' kbcl-bad' : ''), role: 'status', 'data-kb': 'kybernos-call-notice' }, c.notice.text) : null,
          h(Setups, { key: 'setups', calls: c })
        ])
      }

      // ── the meeting assistant (meeting.mjs): this Mac listens to a meeting, the chat it was started from answers privately, the summary is filed in Documents ──
      // A card of its own (bottom right), opened from the chat's « More actions » menu: set up → listening (transcript, private questions) → summary filed.
      const meeting = { open: false, sessionId: null, data: null, busy: false, error: null, tab: 'live', small: false, draft: { title: '', language: null, mic: true, system: true, source: 'mac', url: '' }, question: '', asking: false, copied: false }
      const meetingSubs = new Set()
      const meetingChanged = () => { meetingSubs.forEach((fn) => { try { fn() } catch (e) { /* a dead subscriber */ } }) }
      const uiLang = () => (lang().slice(0, 2) === 'fr' || lang() === 'kybernos' ? 'fr' : 'en')
      const MEETING_LIVE = ['preparing', 'listening', 'stopping', 'summarizing']
      let meetingTimer = null
      const meetingPost = async (body) => post('/meeting', body)
      const meetingPoll = async () => {
        const got = await meetingPost({ action: 'status' })
        if (got !== null && got !== undefined && got.ok === true) { meeting.data = got.meeting; meeting.error = null } else if (got !== null && got !== undefined && got.down !== undefined) meeting.error = got.error
        if (meeting.data === null || !MEETING_LIVE.includes(meeting.data.phase)) meetingStopPolling()
        meetingChanged()
      }
      const meetingStartPolling = () => { if (meetingTimer === null) meetingTimer = setInterval(() => { void meetingPoll() }, 1500) }
      const meetingStopPolling = () => { if (meetingTimer !== null) { clearInterval(meetingTimer); meetingTimer = null } }
      /** Opens the card for the chat `sessionId`; a meeting already followed is shown as it is (one at a time). */
      const openMeeting = async (sessionId) => {
        meeting.open = true
        meeting.small = false
        if (typeof sessionId === 'string') meeting.sessionId = sessionId
        meetingChanged()
        await meetingPoll()
        if (meeting.data !== null && MEETING_LIVE.includes(meeting.data.phase)) meetingStartPolling()
      }
      const startMeeting = async () => {
        if (meeting.busy) return
        meeting.busy = true
        meeting.error = null
        meetingChanged()
        const d = meeting.draft
        const got = await meetingPost({ action: 'start', sessionId: meeting.sessionId, title: d.title, language: d.language ?? uiLang(), uiLanguage: uiLang(), mic: d.mic, system: d.system, source: d.source, url: d.source === 'bot' ? d.url : undefined })
        meeting.busy = false
        if (got !== null && got !== undefined && got.ok === true) { meeting.data = got.meeting; meeting.tab = 'live'; meetingStartPolling() } else meeting.error = meetingError(got)
        meetingChanged()
      }
      const stopMeeting = async () => {
        meeting.busy = true
        meetingChanged()
        const got = await meetingPost({ action: 'stop' })
        meeting.busy = false
        if (got !== null && got !== undefined && got.ok === true) { meeting.data = got.meeting; meetingStartPolling() } else meeting.error = meetingError(got)
        meetingChanged()
      }
      const askMeeting = async () => {
        const q = meeting.question.trim()
        if (q === '' || meeting.asking) return
        meeting.asking = true
        meeting.question = ''
        meeting.tab = 'ask'
        meetingChanged()
        setTimeout(() => { void meetingPoll() }, 300) // the question shows as « waiting » at once
        const got = await meetingPost({ action: 'ask', question: q })
        meeting.asking = false
        if (got === null || got === undefined || got.ok !== true) meeting.error = meetingError(got)
        await meetingPoll()
      }
      const newMeeting = async () => { await meetingPost({ action: 'dismiss' }); meeting.data = null; meeting.error = null; meeting.draft.title = ''; meetingChanged() }
      const closeMeeting = () => { meeting.open = false; if (meeting.data === null || !MEETING_LIVE.includes(meeting.data.phase)) meetingStopPolling(); meetingChanged() }
      const meetingError = (got) => {
        const code = got !== null && got !== undefined ? got.code : null
        if (code === 'no-key') return kt('La clé d’écoute (Groq) manque : ajoute-la dans Réglages › Fournisseur IA et modèles › Tes clés.', 'The listening key (Groq) is missing: add it in Settings › AI Providers and Models › Your keys.')
        if (code === 'no-session') return kt('Ouvre d’abord un chat : la réunion est suivie dans un chat.', 'Open a chat first: the meeting is followed in a chat.')
        if (code === 'busy') return kt('Une réunion est déjà suivie.', 'A meeting is already being followed.')
        if (code === 'nothing-to-hear') return kt('Choisis le micro, le son de l’ordinateur, ou les deux.', 'Choose the microphone, the computer’s sound, or both.')
        if (code === 'bad-url') return kt('Colle le lien complet de la réunion.', 'Paste the meeting’s whole link.')
        if (code === 'timeout') return kt('L’assistant n’a pas répondu à temps.', 'The assistant did not answer in time.')
        return got !== null && got !== undefined && typeof got.error === 'string' ? got.error : kt('Le service d’appel ne répond pas — réessaie.', 'The call service is not answering — try again.')
      }
      const CONSENT = () => kt('Je prends des notes de cette réunion avec un assistant (Kybernos). Seul le texte est gardé, pas le son.', 'I am taking notes of this meeting with an assistant (Kybernos). Only the text is kept, not the sound.')
      const copyConsent = async () => {
        try { await navigator.clipboard.writeText(CONSENT()); meeting.copied = true; meetingChanged(); setTimeout(() => { meeting.copied = false; meetingChanged() }, 2000) } catch (e) { /* no clipboard: the sentence is on screen */ }
      }
      // An answer is the chat's Markdown: its bold is drawn, its other marks are dropped (no HTML is ever built from it).
      const answerText = (text) => String(text ?? '').replace(/`([^`]*)`/g, '$1').replace(/^#{1,6}\s+/gm, '').split(/(\*\*[^*]+\*\*|__[^_]+__)/g).map((part, i) => (/^(\*\*|__).+(\*\*|__)$/.test(part) ? h('b', { key: i }, part.slice(2, -2)) : part))
      const meetingCost = (m) => {
        const fr = uiLang() === 'fr'
        const min = fr ? String(m.minutes).replace('.', ',') : String(m.minutes)
        const cost = m.cost < 0.01 ? (fr ? '< 0,01 $' : '< $0.01') : (fr ? m.cost.toFixed(2).replace('.', ',') + ' $' : '$' + m.cost.toFixed(2))
        return min + ' min ' + kt('écoutées', 'heard') + ' · ≈ ' + cost
      }
      const hhmm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
      const MEETING_LANGS = [['fr', 'Français'], ['en', 'English'], ['auto', null], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['nl', 'Nederlands'], ['ar', 'العربية']]
      const sourceNote = (m) => {
        const l = m.listener
        if (l === null || l === undefined) return null
        if (l.mic === 'denied') return ['audio-mic', kt('Le micro est refusé à « Kybernos Listen ». Autorise-le dans Réglages Système › Confidentialité › Micro, puis recommence.', 'The microphone is refused to "Kybernos Listen". Allow it in System Settings › Privacy › Microphone, then start again.'), 'mic']
        if (l.system === 'error' || l.system === 'denied') return ['audio-sys', kt('Le son de l’ordinateur n’est pas capté. Autorise « Kybernos Listen » dans Réglages Système › Confidentialité › Enregistrement audio.', 'The computer’s sound is not heard. Allow "Kybernos Listen" in System Settings › Privacy › Audio recording.'), 'audio']
        if (l.mic === 'asking') return ['asking', kt('macOS demande l’accès au micro : réponds à sa fenêtre.', 'macOS is asking for the microphone: answer its window.'), null]
        return null
      }
      // What the host says when listening stopped, in the page's language (the host's own sentence is the fall-back).
      const stopText = (e) => {
        const code = e !== null && e !== undefined ? e.code : null
        if (code === 'refused') return kt('La réunion a refusé le bot : personne ne l’a laissé entrer, ou les invités n’y sont pas admis.', 'The meeting refused the bot: nobody let it in, or guests are not allowed.')
        if (code === 'not-admitted') return kt('Personne n’a laissé entrer le bot en dix minutes.', 'Nobody let the bot in within ten minutes.')
        if (code === 'meeting-ended') return kt('La réunion est finie : le bot est parti. Termine pour écrire le compte rendu.', 'The meeting is over: the bot left. End it to write the summary.')
        if (code === 'no-chrome') return kt('Il faut Google Chrome sur cet ordinateur pour envoyer le bot.', 'Google Chrome is needed on this computer to send the bot.')
        if (code === 'not-mac') return kt('L’écoute sur l’ordinateur n’existe que sur Mac. Envoie plutôt un bot dans la réunion.', 'Listening on the computer only exists on a Mac. Send a bot to the meeting instead.')
        if (code === 'build-failed') return kt('La petite app d’écoute n’a pas pu être préparée (il faut les outils Xcode : xcode-select --install).', 'The small listening app could not be built (the Xcode tools are needed: xcode-select --install).')
        if (code === 'listener-stopped' || code === 'listener') return kt('L’écoute s’est arrêtée. Termine pour écrire le compte rendu de ce qui a été entendu, puis recommence.', 'Listening stopped. End it to write the summary of what was heard, then start again.')
        return e !== null && e !== undefined && typeof e.error === 'string' ? e.error : ''
      }
      const botNote = (m) => {
        if (m.source !== 'bot' || m.bot === null || m.bot === undefined || !MEETING_LIVE.includes(m.phase)) return null
        if (m.bot.step === 'joining' || m.bot.step === 'starting') return kt('Le bot « Kaby – notes » rejoint la réunion…', 'The "Kaby – notes" bot is joining the meeting…')
        if (m.bot.step === 'waiting-admit') return kt('Laisse entrer « Kaby – notes » dans la réunion : il attend dans la salle d’attente.', 'Let "Kaby – notes" into the meeting: it is in the waiting room.')
        if (m.bot.step === 'inside' && m.bot.tracks === 0) return kt('Le bot est dans la réunion ; il attend que quelqu’un parle.', 'The bot is in the meeting; it is waiting for someone to speak.')
        return null
      }
      const Meter = (props) => h('span', { className: 'kbmeet-src', 'data-on': props.on ? 'true' : 'false' }, [
        h('span', { key: 'l', className: 'kbmeet-srcl' }, props.label),
        h('span', { key: 'm', className: 'kbmeet-meter', 'aria-hidden': 'true' }, h('span', { className: 'kbmeet-fill', style: { width: Math.min(100, Math.round(Math.sqrt(Math.max(0, props.level)) * 400)) + '%' } }))
      ])
      const MeetingPanel = () => {
        const [, rerender] = React.useReducer((n) => n + 1, 0)
        React.useEffect(() => { meetingSubs.add(rerender); return () => { meetingSubs.delete(rerender) } }, [])
        React.useEffect(() => { const id = setInterval(() => { if (meeting.open && meeting.data !== null && meeting.data.phase === 'listening') rerender() }, 1000); return () => clearInterval(id) }, [])
        const listRef = React.useRef(null)
        const lineCount = meeting.data !== null && meeting.data !== undefined ? meeting.data.lineCount : 0
        React.useEffect(() => { const el = listRef.current; if (el !== null && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight }, [lineCount, meeting.tab])
        if (!meeting.open) return null
        const m = meeting.data
        const fr = uiLang() === 'fr'
        const phase = m === null ? 'setup' : m.phase
        const live = MEETING_LIVE.includes(phase)
        const close = h('button', { key: 'x', type: 'button', className: 'kbcl-hbtn', 'data-act': 'meeting-close', 'aria-label': kt('Fermer le panneau (la réunion continue)', 'Close the panel (the meeting goes on)'), title: live ? kt('Fermer le panneau : la réunion continue d’être suivie', 'Close the panel: the meeting is still followed') : kt('Fermer', 'Close'), onClick: closeMeeting }, Ico('x', 15))
        const elapsed = m !== null && m.startedAt ? Math.max(0, Math.round(((m.endedAt ?? Date.now()) - m.startedAt) / 1000)) : 0
        const status = phase === 'setup' ? kt('prête à écouter', 'ready to listen')
          : phase === 'preparing' ? kt('préparation de l’écoute…', 'preparing to listen…')
            : phase === 'listening' ? kt('écoute', 'listening') + ' · ' + clock(elapsed)
              : phase === 'stopping' ? kt('derniers mots…', 'last words…')
                : phase === 'summarizing' ? kt('écriture du compte rendu…', 'writing the summary…')
                  : phase === 'error' ? kt('l’écoute s’est arrêtée', 'listening stopped') : kt('terminée', 'ended') + ' · ' + clock(elapsed)
        const mood = phase === 'listening' ? 'ok' : (phase === 'error' ? 'err' : (phase === 'done' ? 'off' : 'warn'))
        const head = h('div', { key: 'head', className: 'kbmeet-head' }, [
          h('span', { key: 'b', className: 'kbmeet-badge', 'data-state': mood }, Ico('ear', 18)),
          h('div', { key: 't', className: 'kbmeet-who' }, [
            h('span', { key: 'n', className: 'kbmeet-name' }, m !== null ? m.title : kt('Assistant de réunion', 'Meeting assistant')),
            h('span', { key: 's', className: 'kbcl-status', 'data-state': mood, role: 'status', 'aria-live': 'polite' }, [h('i', { key: 'd', className: 'kbcl-dot' }), status])
          ]),
          live ? h('button', { key: 'min', type: 'button', className: 'kbcl-hbtn', 'data-act': 'meeting-small', 'aria-label': kt('Réduire', 'Minimise'), title: kt('Réduire', 'Minimise'), onClick: () => { meeting.small = true; meetingChanged() } }, Ico('shrink', 15)) : null,
          close
        ])
        let body = []
        if (phase === 'setup') {
          const d = meeting.draft
          const set = (k, v) => { d[k] = v; meetingChanged() }
          body = [
            h('p', { key: 'lead', className: 'kbmeet-lead' }, kt('Kybernos écoute la réunion, l’écrit en direct et te répond à toi seul. À la fin, le compte rendu est rangé dans Documents.', 'Kybernos listens to the meeting, writes it down live and answers you only. At the end, the summary is filed in Documents.')),
            h('div', { key: 'how', className: 'kbmeet-seg', role: 'group', 'aria-label': kt('Comment écouter', 'How to listen') }, [
              h('button', { key: 'mac', type: 'button', 'aria-pressed': d.source !== 'bot' ? 'true' : 'false', 'data-act': 'meeting-source-mac', onClick: () => set('source', 'mac') }, kt('Sur ce Mac', 'On this Mac')),
              h('button', { key: 'bot', type: 'button', 'aria-pressed': d.source === 'bot' ? 'true' : 'false', 'data-act': 'meeting-source-bot', onClick: () => set('source', 'bot') }, kt('Un bot rejoint la réunion', 'A bot joins the meeting'))
            ]),
            h('label', { key: 'title', className: 'kbmeet-field' }, [h('span', { key: 'l', className: 'kbcl-lab' }, kt('Nom de la réunion', 'Meeting name')), h('input', { key: 'i', className: 'kbcl-in', 'data-act': 'meeting-title', value: d.title, maxLength: 80, placeholder: kt('ex. Point client ACME', 'e.g. ACME client call'), onChange: (e) => set('title', e.target.value) })]),
            h('label', { key: 'lang', className: 'kbmeet-field' }, [h('span', { key: 'l', className: 'kbcl-lab' }, kt('Langue parlée', 'Spoken language')),
              h('select', { key: 's', className: 'kbcl-in', 'data-act': 'meeting-language', value: d.language ?? uiLang(), onChange: (e) => set('language', e.target.value) }, MEETING_LANGS.map(([v, n]) => h('option', { key: v, value: v }, n ?? kt('Détecter', 'Detect'))))]),
            d.source === 'bot' ? h('label', { key: 'url', className: 'kbmeet-field' }, [h('span', { key: 'l', className: 'kbcl-lab' }, kt('Lien de la réunion (Meet, Teams, Zoom)', 'Meeting link (Meet, Teams, Zoom)')), h('input', { key: 'i', className: 'kbcl-in', 'data-act': 'meeting-url', value: d.url, maxLength: 2000, placeholder: 'meet.google.com/abc-defg-hij', onChange: (e) => set('url', e.target.value) }),
              h('span', { key: 'n', className: 'kbmeet-fine' }, kt('« Kaby – notes » demande à entrer : laisse-le entrer. Il n’a ni micro ni caméra, ne parle pas et n’écrit rien dans la réunion. Il part quand tu termines.', '"Kaby – notes" asks to come in: let it in. It has no microphone or camera, never speaks and writes nothing in the meeting. It leaves when you end.'))]) : null,
            d.source === 'bot' ? null : h('div', { key: 'src', className: 'kbmeet-checks' }, [
              h('label', { key: 'mic' }, [h('input', { key: 'c', type: 'checkbox', 'data-act': 'meeting-mic', checked: d.mic, onChange: (e) => set('mic', e.target.checked) }), kt(' Mon micro (moi)', ' My microphone (me)')]),
              h('label', { key: 'sys' }, [h('input', { key: 'c', type: 'checkbox', 'data-act': 'meeting-system', checked: d.system, onChange: (e) => set('system', e.target.checked) }), kt(' Le son de l’ordinateur (les autres)', ' The computer’s sound (the others)')])
            ]),
            h('div', { key: 'consent', className: 'kbmeet-consent', 'data-kb': 'kybernos-meeting-consent' }, [
              h('span', { key: 't' }, [h('b', { key: 'b' }, kt('Préviens les participants. ', 'Tell the participants. ')), CONSENT()]),
              h('button', { key: 'c', type: 'button', className: 'kbcl-btn', 'data-act': 'meeting-copy-consent', onClick: copyConsent }, meeting.copied ? kt('Copié', 'Copied') : kt('Copier pour le chat', 'Copy for the chat'))
            ]),
            h('div', { key: 'go', className: 'kbmeet-row' }, [
              h('span', { key: 'n', className: 'kbmeet-fine' }, (meeting.draft.source === 'bot' ? kt('Seul le texte est gardé. ≈ 0,04 $ par heure d’écoute.', 'Only the text is kept. ≈ $0.04 per hour of listening.') : kt('Seul le texte est gardé. Personne ne voit l’assistant. ≈ 0,04 $ par heure d’écoute.', 'Only the text is kept. Nobody sees the assistant. ≈ $0.04 per hour of listening.'))),
              h('button', { key: 'b', type: 'button', className: 'kbcl-btn kbcl-pri', 'data-act': 'meeting-start', disabled: meeting.busy || meeting.sessionId === null || (meeting.draft.source === 'bot' && meeting.draft.url.trim() === ''), onClick: () => { void startMeeting() } }, meeting.busy ? kt('Démarrage…', 'Starting…') : kt('Commencer l’écoute', 'Start listening'))
            ])
          ]
        } else {
          const note = sourceNote(m)
          const lines = Array.isArray(m.lines) ? m.lines : []
          const qs = Array.isArray(m.questions) ? m.questions : []
          const L = { me: kt('Moi', 'Me'), them: kt('Réunion', 'Meeting') }
          body = [
            phase === 'preparing' && m.source !== 'bot' ? h('p', { key: 'prep', className: 'kbmeet-fine' }, kt('La première fois, Kybernos prépare sa petite app d’écoute (environ une minute), puis macOS demande l’accès au micro et au son de l’ordinateur.', 'The first time, Kybernos builds its small listening app (about a minute), then macOS asks for the microphone and the computer’s sound.')) : null,
            m.listener !== null && m.listener !== undefined && live ? h('div', { key: 'meters', className: 'kbmeet-meters' }, [
              m.source === 'bot' ? null : h(Meter, { key: 'me', label: L.me, on: m.listener.mic === 'ok', level: m.listener.micLevel }),
              h(Meter, { key: 'them', label: L.them, on: m.listener.system === 'ok', level: m.listener.sysLevel })
            ]) : null,
            note !== null ? h('div', { key: 'perm', className: 'kbmeet-warn', 'data-kb': 'kybernos-meeting-permission', 'data-which': note[0] }, [
              h('span', { key: 't' }, note[1]),
              note[2] !== null ? h('button', { key: 'b', type: 'button', className: 'kbcl-btn', 'data-act': 'meeting-privacy', onClick: () => { void meetingPost({ action: 'privacy', which: note[2] }) } }, kt('Ouvrir les réglages', 'Open the settings')) : null
            ]) : null,
            botNote(m) !== null ? h('div', { key: 'bot', className: 'kbmeet-warn', role: 'status', 'data-kb': 'kybernos-meeting-bot', 'data-step': m.bot.step }, botNote(m)) : null,
            m.error !== null && m.error !== undefined ? h('div', { key: 'err', className: 'kbmeet-warn kbmeet-bad', role: 'alert', 'data-kb': 'kybernos-meeting-stopped', 'data-code': m.error.code }, stopText(m.error)) : null,
            h('div', { key: 'tabs', className: 'kbmeet-seg', role: 'group', 'aria-label': kt('Afficher', 'Show') }, [
              h('button', { key: 'l', type: 'button', 'aria-pressed': meeting.tab === 'live' ? 'true' : 'false', 'data-act': 'meeting-tab-live', onClick: () => { meeting.tab = 'live'; meetingChanged() } }, kt('Transcription', 'Transcript') + (m.lineCount > 0 ? ' · ' + m.lineCount : '')),
              h('button', { key: 'a', type: 'button', 'aria-pressed': meeting.tab === 'ask' ? 'true' : 'false', 'data-act': 'meeting-tab-ask', onClick: () => { meeting.tab = 'ask'; meetingChanged() } }, kt('Mes questions', 'My questions') + (qs.length > 0 ? ' · ' + qs.length : ''))
            ]),
            meeting.tab === 'live'
              ? h('div', { key: 'lines', ref: listRef, className: 'kbmeet-lines', 'data-kb': 'kybernos-meeting-transcript', 'aria-live': 'polite' }, lines.length === 0
                ? h('span', { className: 'kbmeet-fine' }, live ? kt('Rien d’entendu pour l’instant. Les phrases arrivent quelques secondes après avoir été dites.', 'Nothing heard yet. Sentences arrive a few seconds after they are said.') : kt('Rien n’a été entendu.', 'Nothing was heard.'))
                : lines.slice(-300).map((l) => h('div', { key: l.n, className: 'kbmeet-line', 'data-who': l.who }, [h('span', { key: 't', className: 'kbmeet-at' }, hhmm(l.at)), h('b', { key: 'w' }, (l.who === 'me' ? L.me : (l.name || L.them)) + ' '), l.text])))
              : h('div', { key: 'qs', ref: listRef, className: 'kbmeet-lines', 'data-kb': 'kybernos-meeting-answers' }, qs.length === 0
                ? h('span', { className: 'kbmeet-fine' }, kt('Pose une question en bas : l’assistant lit la transcription et te répond à toi seul (la question et la réponse restent aussi dans ce chat).', 'Ask a question below: the assistant reads the transcript and answers you only (the question and the answer also stay in this chat).'))
                : qs.map((q) => h('div', { key: q.id, className: 'kbmeet-qa', 'data-state': q.state }, [
                  h('div', { key: 'q', className: 'kbmeet-q' }, q.question),
                  h('div', { key: 'a', className: 'kbmeet-a' }, q.state === 'waiting' ? kt('L’assistant lit la transcription…', 'The assistant is reading the transcript…') : (q.state === 'answered' ? answerText(q.answer) : (kt('Pas de réponse : ', 'No answer: ') + (q.error ?? ''))))
                ]))),
            (phase === 'listening' || phase === 'done' || phase === 'error') ? h('form', { key: 'ask', className: 'kbmeet-ask', onSubmit: (e) => { e.preventDefault(); void askMeeting() } }, [
              h('input', { key: 'i', className: 'kbcl-in', 'data-act': 'meeting-question', value: meeting.question, maxLength: 1000, placeholder: kt('Ex. Qu’a-t-il dit sur le prix ?', 'E.g. What did he say about the price?'), 'aria-label': kt('Question privée à l’assistant', 'Private question to the assistant'), onChange: (e) => { meeting.question = e.target.value; meetingChanged() } }),
              h('button', { key: 'b', type: 'submit', className: 'kbcl-btn', 'data-act': 'meeting-ask', disabled: meeting.asking || meeting.question.trim() === '' }, meeting.asking ? kt('…', '…') : kt('Demander', 'Ask'))
            ]) : null,
            phase === 'done' ? h('div', { key: 'filed', className: 'kbmeet-done', 'data-kb': 'kybernos-meeting-filed' }, m.docPath !== null && m.docPath !== undefined
              ? [h('b', { key: 'b' }, kt('Compte rendu rangé : ', 'Summary filed: ')), 'Documents › ' + String(m.docPath).split('/').join(' › ')]
              : kt('Rien n’a été rangé : aucune parole entendue.', 'Nothing was filed: no speech was heard.')) : null,
            m.lastError && live ? h('span', { key: 'le', className: 'kbmeet-fine' }, m.lastError) : null,
            h('div', { key: 'foot', className: 'kbmeet-row' }, [
              h('span', { key: 'c', className: 'kbmeet-fine' }, m.minutes > 0 ? meetingCost(m) : ''),
              (phase === 'listening' || phase === 'preparing' || phase === 'error')
                ? h('button', { key: 's', type: 'button', className: 'kbcl-btn kbcl-red', 'data-act': 'meeting-stop', disabled: meeting.busy, onClick: () => { void stopMeeting() } }, kt('Terminer et écrire le compte rendu', 'End and write the summary'))
                : (phase === 'done' ? h('button', { key: 'n', type: 'button', className: 'kbcl-btn', 'data-act': 'meeting-new', onClick: () => { void newMeeting() } }, kt('Nouvelle réunion', 'New meeting')) : null)
            ])
          ]
        }
        const node = meeting.small && live
          ? h('button', { type: 'button', className: 'kbmeet-pill', 'data-kb': 'kybernos-meeting-pill', 'data-act': 'meeting-expand', 'data-state': mood, onClick: () => { meeting.small = false; meetingChanged() } }, [h('i', { key: 'd', className: 'kbcl-dot' }), kt('Réunion', 'Meeting') + ' · ' + clock(elapsed)])
          : h('div', { role: 'dialog', 'aria-label': kt('Assistant de réunion', 'Meeting assistant'), 'data-kb': 'kybernos-meeting-panel', 'data-phase': phase, className: 'kbmeet-card' }, [
            head,
            meeting.error !== null ? h('div', { key: 'e', className: 'kbmeet-warn kbmeet-bad', role: 'alert', 'data-kb': 'kybernos-meeting-error' }, meeting.error) : null,
            ...body
          ])
        const canPortal = ReactDOM !== null && ReactDOM !== undefined && typeof ReactDOM.createPortal === 'function' && typeof document !== 'undefined' && document.body
        return canPortal ? ReactDOM.createPortal(node, document.body) : node
      }
      // ── the meeting in the chat (the agent tool `meeting_assistant`): above the message box of the chat that asked ──
      // Kaby's question to listen on this Mac (which application, or the whole computer: the person's yes), then the meeting as it goes: the bot's
      // steps, the last lines heard, a button to end it, and where the summary was filed. Questions are asked in the chat itself.
      const dockChoiceOf = (ask) => (ask.what === 'all' || ask.apps.length === 0 ? 'all' : ask.apps[0].id)
      const dockStep = (m) => {
        if (m.phase === 'stopping' || m.phase === 'summarizing') return kt('Kaby écrit le compte rendu…', 'Kaby is writing the summary…')
        if (m.phase === 'error') return stopText(m.error) || kt('L’écoute s’est arrêtée.', 'Listening stopped.')
        if (m.source === 'bot') {
          const step = m.bot !== null && m.bot !== undefined ? m.bot.step : 'starting'
          if (step === 'waiting-admit') return kt('« Kaby – notes » attend qu’on le laisse entrer : clique « Admettre » dans la réunion.', '"Kaby – notes" is waiting to be let in: click "Admit" in the meeting.')
          if (step === 'inside') return kt('« Kaby – notes » est dans la réunion', '"Kaby – notes" is in the meeting')
          return kt('« Kaby – notes » rejoint la réunion…', '"Kaby – notes" is joining the meeting…')
        }
        if (m.listener !== null && m.listener !== undefined && m.listener.system === 'waiting-app') return kt('Kaby attend le premier son de ', 'Kaby is waiting for the first sound of ') + (m.appName || '…')
        return kt('Kaby écoute ', 'Kaby is listening to ') + (m.appName !== '' && m.appName !== undefined ? m.appName : kt('l’ordinateur', 'the computer'))
      }
      const MeetingDock = (props) => {
        const sessionId = props !== null && props !== undefined && typeof props.sessionId === 'string' ? props.sessionId : ''
        const [view, setView] = React.useState({ meeting: null, ask: null })
        const [choice, setChoice] = React.useState(null)
        const [open, setOpen] = React.useState(false)
        const [busy, setBusy] = React.useState(false)
        const read = React.useCallback(async () => {
          const got = await meetingPost({ action: 'status' })
          if (got !== null && got !== undefined && got.ok === true) setView({ meeting: got.meeting ?? null, ask: got.ask ?? null })
        }, [])
        const live = view.meeting !== null && view.meeting.sessionId === sessionId && view.meeting.fromChat === true && view.meeting.phase !== undefined
        const asking = view.ask !== null && view.ask.sessionId === sessionId
        React.useEffect(() => {
          if (sessionId === '') return undefined
          void read()
          // Only a working chat asks to listen to a meeting: while none works, one time in five, and at once when one starts (R22-24).
          let turn = 0
          const quiet = () => { try { return !live && !asking && window.__KB_BUSY__() === false } catch (e) { return false } }
          const id = setInterval(() => { turn += 1; if (document.visibilityState === 'visible' && (!quiet() || turn % 5 === 0)) void read() }, live || asking ? 1500 : 4000)
          const wake = () => { void read() }
          window.addEventListener('kybernos:busy', wake)
          return () => { clearInterval(id); window.removeEventListener('kybernos:busy', wake) }
        }, [sessionId, read, live, asking])
        if (sessionId === '' || (!live && !asking)) return null
        if (asking) {
          const ask = view.ask
          const picked = choice !== null && (choice === 'all' || ask.apps.some((a) => a.id === choice)) ? choice : dockChoiceOf(ask)
          const answer = async (c) => {
            setBusy(true)
            await meetingPost({ action: 'consent', id: ask.id, choice: c })
            setBusy(false)
            setChoice(null)
            void read()
          }
          const opts = [...ask.apps.map((a) => ({ id: a.id, name: a.name, sub: kt('seulement le son de cette app', 'only this app’s sound') })), { id: 'all', name: kt('Tout l’ordinateur', 'The whole computer'), sub: kt('une vidéo, un film, un match', 'a video, a film, a match') }]
          return h('div', { className: 'kbmeet-dock', role: 'region', 'aria-label': kt('Kaby demande à écouter', 'Kaby asks to listen'), 'data-kb': 'meeting-ask' }, [
            h('p', { key: 't', className: 'kbmeet-dock-title' }, kt('Kaby veut écouter sur ce Mac. Qu’est-ce qu’il écoute ?', 'Kaby wants to listen on this Mac. What should it listen to?')),
            h('div', { key: 'o', className: 'kbmeet-opts', role: 'radiogroup', 'aria-label': kt('Ce que Kaby écoute', 'What Kaby listens to') }, opts.map((o) => h('button', {
              key: o.id, type: 'button', role: 'radio', 'aria-checked': picked === o.id ? 'true' : 'false', className: 'kbmeet-opt', 'data-app': o.id, onClick: () => setChoice(o.id)
            }, [h('b', { key: 'n' }, o.name), h('span', { key: 's' }, o.sub)]))),
            h('p', { key: 'f', className: 'kbmeet-fine' }, kt('Un cadre rouge montre ce qui est écouté, et une barre en haut de l’écran a un bouton Arrêter. Seul le texte est gardé.', 'A red frame shows what is heard, and a bar at the top of the screen has a Stop button. Only the text is kept.')),
            h('div', { key: 'a', className: 'kbmeet-acts' }, [
              h('button', { key: 'y', type: 'button', className: 'kbcl-btn kbcl-pri', disabled: busy, 'data-act': 'meeting-allow', onClick: () => { void answer(picked) } }, kt('Autoriser', 'Allow')),
              h('button', { key: 'n', type: 'button', className: 'kbcl-btn', disabled: busy, 'data-act': 'meeting-deny', onClick: () => { void answer('no') } }, kt('Non', 'No'))
            ])
          ])
        }
        const m = view.meeting
        const done = m.phase === 'done'
        const going = MEETING_LIVE.includes(m.phase)
        const lines = Array.isArray(m.lines) ? m.lines : []
        const L = { me: kt('Moi', 'Me'), them: kt('Réunion', 'Meeting') }
        const shown = open ? lines : lines.slice(-3)
        const end = async () => { setBusy(true); await meetingPost({ action: 'stop' }); setBusy(false); void read() }
        const close = async () => { setBusy(true); await meetingPost({ action: 'dismiss' }); setBusy(false); void read() }
        return h('div', { className: 'kbmeet-dock', role: 'region', 'aria-label': kt('Réunion suivie par Kaby', 'Meeting followed by Kaby'), 'data-kb': 'meeting-dock', 'data-phase': m.phase }, [
          h('div', { key: 'h', className: 'kbmeet-dock-head' }, [
            h('span', { key: 'd', className: 'kbcl-dot', 'data-state': m.phase === 'error' ? 'err' : done ? 'ok' : (m.source === 'bot' && (m.bot === null || m.bot === undefined || m.bot.step !== 'inside')) ? 'warn' : 'ok', 'aria-hidden': 'true' }),
            h('span', { key: 't', className: 'kbmeet-dock-step', role: 'status' }, done ? (m.docPath !== null && m.docPath !== undefined ? kt('Compte rendu rangé dans Documents › ', 'Summary filed in Documents › ') + m.docPath : kt('Réunion terminée.', 'Meeting over.')) : (m.title + ' · ' + dockStep(m))),
            lines.length > 3 && !done ? h('button', { key: 'o', type: 'button', className: 'kbcl-btn', 'aria-expanded': open ? 'true' : 'false', onClick: () => setOpen(!open) }, open ? kt('Réduire', 'Less') : kt('Tout voir', 'See all')) : null,
            going && m.phase !== 'stopping' && m.phase !== 'summarizing' ? h('button', { key: 'e', type: 'button', className: 'kbcl-btn kbmeet-end', disabled: busy, 'data-act': 'meeting-dock-end', onClick: () => { void end() } }, kt('Terminer', 'End')) : null,
            done || m.phase === 'error' ? h('button', { key: 'c', type: 'button', className: 'kbcl-btn', disabled: busy, 'data-act': 'meeting-dock-close', onClick: () => { void (m.phase === 'error' ? end() : close()) } }, m.phase === 'error' ? kt('Écrire le compte rendu', 'Write the summary') : kt('Fermer', 'Close')) : null
          ]),
          done || shown.length === 0 ? null : h('div', { key: 'l', className: 'kbmeet-dock-lines' + (open ? ' kbmeet-dock-open' : ''), 'aria-live': 'polite' }, shown.map((l) => h('p', { key: l.n, className: 'kbmeet-line', 'data-who': l.who }, [
            h('span', { key: 'a', className: 'kbmeet-at' }, hhmm(l.at)), h('b', { key: 'w' }, (l.name || (l.who === 'me' ? L.me : L.them)) + ' '), l.text
          ])))
        ])
      }

      const MEETING_CSS = `
.kbmeet-card{position:fixed;right:20px;bottom:20px;z-index:1000;width:400px;max-width:calc(100vw - 40px);max-height:calc(100vh - 40px);box-sizing:border-box;background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16161A);border:1px solid var(--dsw-alias-border-l2,#E4E4E4);border-radius:14px;box-shadow:0 18px 48px rgba(0,0,0,.22);padding:14px 16px;display:flex;flex-direction:column;gap:10px;font-size:13px}
.kbmeet-head{display:flex;align-items:center;gap:10px}
.kbmeet-badge{width:38px;height:38px;flex:none;border-radius:10px;background:var(--dsw-alias-label-primary,#16161A);color:var(--dsw-alias-bg-layer-2,#fff);display:flex;align-items:center;justify-content:center}
.kbmeet-who{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.kbmeet-name{font-size:14px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbmeet-lead{margin:0;line-height:1.5;color:${T.mute}}
.kbmeet-field{display:flex;flex-direction:column;gap:4px}
.kbmeet-checks{display:flex;flex-direction:column;gap:6px}
.kbmeet-checks label{display:flex;align-items:center;gap:6px;cursor:pointer}
.kbmeet-consent{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:1px solid ${T.line};border-radius:10px;line-height:1.45}
.kbmeet-consent .kbcl-btn{align-self:flex-start}
.kbmeet-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.kbmeet-fine{font-size:11.5px;line-height:1.45;color:${T.faint};flex:1;min-width:0}
.kbmeet-meters{display:flex;gap:14px}
.kbmeet-src{display:flex;align-items:center;gap:6px;flex:1;min-width:0;font-size:12px;color:${T.mute}}
.kbmeet-src[data-on="false"]{opacity:.45}
.kbmeet-meter{flex:1;height:6px;border-radius:3px;background:${T.hover};overflow:hidden}
.kbmeet-fill{display:block;height:100%;background:${T.ok};transition:width .2s}
.kbmeet-warn{padding:8px 10px;border-radius:8px;border:1px solid ${T.warn};color:${T.text};line-height:1.45;display:flex;flex-direction:column;gap:6px}
.kbmeet-warn .kbcl-btn{align-self:flex-start}
.kbmeet-bad{border-color:${T.err}}
.kbmeet-seg{display:flex;gap:4px;border-bottom:1px solid ${T.line}}
.kbmeet-seg button{appearance:none;background:none;border:0;border-bottom:2px solid transparent;color:${T.mute};font:inherit;font-size:12.5px;padding:6px 8px;cursor:pointer}
.kbmeet-seg button[aria-pressed="true"]{color:${T.text};border-bottom-color:${T.text};font-weight:600}
.kbmeet-lines{display:flex;flex-direction:column;gap:6px;min-height:120px;max-height:min(340px,calc(100vh - 360px));overflow-y:auto;padding-right:4px}
.kbmeet-line{line-height:1.45;overflow-wrap:anywhere}
.kbmeet-line[data-who="me"] b{color:${T.brand}}
.kbmeet-at{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;color:${T.faint};margin-right:6px}
.kbmeet-qa{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border:1px solid ${T.line};border-radius:10px}
.kbmeet-q{font-weight:600;overflow-wrap:anywhere}
.kbmeet-a{white-space:pre-wrap;line-height:1.5;overflow-wrap:anywhere;color:${T.text}}
.kbmeet-qa[data-state="waiting"] .kbmeet-a{color:${T.faint}}
.kbmeet-qa[data-state="failed"] .kbmeet-a{color:${T.err}}
.kbmeet-ask{display:flex;gap:8px}
.kbmeet-ask .kbcl-in{flex:1}
.kbmeet-done{padding:8px 10px;border-radius:8px;border:1px solid ${T.ok};line-height:1.45;overflow-wrap:anywhere}
.kbmeet-pill{position:fixed;right:20px;bottom:20px;z-index:1000;display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,#E4E4E4);background:var(--dsw-alias-bg-layer-2,#fff);color:var(--dsw-alias-label-primary,#16161A);box-shadow:0 10px 30px rgba(0,0,0,.2);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.kbmeet-pill .kbcl-dot{background:${T.ok}}
.kbmeet-pill[data-state="warn"] .kbcl-dot{background:${T.warn}}
.kbmeet-pill[data-state="err"] .kbcl-dot{background:${T.err}}
.kbmeet-dock{position:relative;width:calc(100% - 32px);max-width:calc(var(--dsh-chat-content-max-width,760px));margin:0 auto 8px;box-sizing:border-box;padding:10px 12px;border:1px solid ${T.line};border-radius:12px;background:var(--dsw-alias-bg-layer-2,#fff);color:${T.text};display:flex;flex-direction:column;gap:8px;font-size:13px}
.kbmeet-dock-title{margin:0;font-weight:600}
.kbmeet-opts{display:flex;gap:6px;flex-wrap:wrap}
.kbmeet-opt{appearance:none;font:inherit;color:inherit;background:none;border:1px solid ${T.line};border-radius:10px;padding:7px 10px;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;gap:1px;text-align:left;min-width:130px;flex:1}
.kbmeet-opt span{font-size:11.5px;color:${T.mute}}
.kbmeet-opt[aria-checked="true"]{border-color:${T.brand};box-shadow:0 0 0 2px color-mix(in srgb,${T.brand} 25%,transparent)}
.kbmeet-acts{display:flex;gap:8px;flex-wrap:wrap}
.kbmeet-dock-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbmeet-dock-step{flex:1;min-width:160px;overflow-wrap:anywhere}
.kbmeet-dock-head .kbcl-dot[data-state="warn"]{background:${T.warn}}
.kbmeet-dock-head .kbcl-dot[data-state="err"]{background:${T.err}}
.kbmeet-dock-head .kbcl-dot[data-state="ok"]{background:${T.ok}}
.kbmeet-end{color:${T.err}}
.kbmeet-dock-lines{display:flex;flex-direction:column;gap:4px;max-height:84px;overflow:hidden}
.kbmeet-dock-open{max-height:min(300px,40vh);overflow-y:auto}
@media (max-width:600px){.kbmeet-card{right:8px;left:8px;bottom:8px;width:auto;max-width:none}}
`

      // ── the seam ──
      // `openSettings`: Settings › Audio & Video Calls, for a surface that offers a call and has to say where it is set up.
      // `registerFaceStage({ id, start({ sampleRate, container, language, name }) → Promise<{ onAudio(pcm16, { at, seconds }), onClear(), close(), element? }> })`: a face for the
      // "full agent" call. It is handed every chunk of the agent's voice (16 kHz, 16-bit mono PCM) and draws into `element`; it returns a function that withdraws it.
      // `wakeFace()`: wakes the card of the Kybernos face ahead of a call (a cold start takes minutes). For the page of a surface that shows a face (« Face » of the spokesperson), when it opens;
      // the call button wakes it by itself. It does nothing unless calls are the full agent with the Kybernos face (and only then the host reaches the server, at most once a minute): the answer says what happened.
      const wakeFace = async (agent) => {
        try {
          const got = await readStatus(agent)
          if (got.kind !== 'ok') return { ok: false, state: 'no-host' }
          if (got.body.callMode !== 'cartesia' || got.body.faceProvider !== 'kybernos') return { ok: true, state: 'not-needed' }
          const r = await post('/face-wake', { agent: agentIdOf(agent) ?? undefined })
          return r !== null && r !== undefined && r.ok === true ? { ok: true, state: String(r.state) } : { ok: false, state: 'refused' }
        } catch (e) { return { ok: false, state: 'error' } }
      }
      // « Talk live » from anywhere, the phone app's included: the call of the chat on screen, else of a new one (a phone opens on « New chat », where no header and no call button exist).
      let starting = false
      const talk = async () => {
        const button = document.querySelector('[data-act="call-voice"]')
        if (button !== null) { button.click(); return true }
        if (starting || document.querySelector('[data-act="hangup-header"]') !== null || typeof window.__KB_NEW_CHAT__ !== 'function') return false
        starting = true
        try {
          const sid = await window.__KB_NEW_CHAT__()
          if (typeof sid !== 'string') return false
          void startCall(sid, 'voice')
          return true
        } catch (e) { return false } finally { starting = false }
      }
      const seam = { version: 1, talk: talk, openMeeting: openMeeting, open: open, hangUp: hangUp, isOpen: () => state !== null, openSettings: () => openCallSettings(null), registerFaceStage: registerFaceStage, wakeFace: wakeFace }

      return {
        name: 'kybernos-call',
        inject: ['slots'],
        __test: { MeetingPanel, MeetingDock, openMeeting, getMeeting: () => meeting, MEETING_CSS, addCallTools, ProviderForm, PhotoFacePanel, CallKeysPanel, isKeyField, kabyCallOf, getGoto: () => settingsGoto, openCallSettings: openCallSettings, open: open, hangUp: hangUp, toggleMute: toggleMute, toggleSounds: toggleSounds, getState: () => state, setAudioHost: (el) => { audioHost = el }, switchMic: switchMic, CallHeader: CallHeader, SettingsPage: SettingsPage, CSS: CSS, cloneNote: cloneNote, sampleFor: sampleFor, kt: kt, HelpBox: HelpBox, LEAD: LEAD, HELP: HELP, Setups: Setups, SetupDetail: SetupDetail, BlockPicker: BlockPicker, CallOptions: CallOptions, FoundModels: FoundModels },
        apply (ctx) {
          try {
            const slots = ctx.slots
            ctx.effect(() => {
              const el = document.createElement('style')
              el.setAttribute('data-plugin', '@local/kybernos-call')
              el.textContent = CSS + MEETING_CSS
              document.head.appendChild(el)
              return () => { try { el.remove() } catch (e) { /* already gone */ } }
            }, 'kybernos-call: styles')
            ctx.effect(() => slots.inject('shell.overlay', () => slots.register(
              { name: 'shell.overlay', id: 'kybernos-call-overlay', order: 30 }, Panel)), 'kybernos-call: call panel')
            ctx.effect(() => slots.inject('shell.overlay', () => slots.register(
              { name: 'shell.overlay', id: 'kybernos-call-meeting', order: 31 }, MeetingPanel)), 'kybernos-call: meeting assistant')
            ctx.effect(() => () => { meetingStopPolling() }, 'kybernos-call: meeting polling')
            ctx.effect(() => slots.inject('conversation.input.dock', () => slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-call-meeting-dock', order: 15 }, (props) => { try { return h(MeetingDock, props) } catch (e) { return null } })), 'kybernos-call: the meeting in the chat, above the message box')
            // Voice and video buttons at the top right of the chat of every session: the call belongs to the session, not to a team.
            ctx.effect(() => slots.inject('conversation.session.header.actions', () => slots.register(
              { name: 'conversation.session.header.actions', id: 'kybernos-call-header', order: 50 },
              (props) => { try { return h(CallHeader, { sessionId: props !== null && props !== undefined ? props.sessionId : undefined }) } catch (e) { return null } })), 'kybernos-call: call buttons in the chat header')
            ctx.effect(() => {
              // kybernos-plugin makes the registry when it loads; this bundle may load first, so it waits for it a little.
              let off = null
              let tries = 0
              const t = setInterval(() => { tries += 1; const reg = window.__KB_CHAT_TOOLS__; if (reg !== undefined && reg !== null) { clearInterval(t); void loadHeaderStatus(); off = addCallTools(reg) } else if (tries > 40) clearInterval(t) }, 250)
              return () => { clearInterval(t); if (off !== null) off() }
            }, 'kybernos-call: video call and call settings in the chat menu')
            ctx.effect(() => slots.inject('settings.section', () => slots.register(
              { name: 'settings.section', id: 'kybernos-call', order: 31, label: () => kt('Appels audio et vidéo', 'Audio & Video Calls') },
              () => h(SettingsPage))), 'kybernos-call: settings page')
            // The page closing or reloading ends the call: the server is told, or it bills the call at its longest.
            ctx.effect(() => {
              const leave = () => { try { endAllLeaving() } catch (e) { /* leaving anyway */ } }
              try { if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', leave) } catch (e) { /* no window events */ }
              return () => { try { if (typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', leave) } catch (e) { /* window gone */ } leave() }
            }, 'kybernos-call: end the call when the page closes')
            ctx.effect(() => {
              const keysSeam = { v: 1, Panel: CallKeysPanel }
              window.__KB_CALL_KEYS__ = keysSeam
              const faceSeam = { v: 1, Panel: PhotoFacePanel }
              window.__KB_CALL_PHOTO_FACE__ = faceSeam
              try { window.dispatchEvent(new Event('kybernos-call:keys-ready')) } catch (e) { /* no window events */ }
              return () => { try { if (window.__KB_CALL_KEYS__ === keysSeam) delete window.__KB_CALL_KEYS__; if (window.__KB_CALL_PHOTO_FACE__ === faceSeam) delete window.__KB_CALL_PHOTO_FACE__ } catch (e) { /* window gone */ } }
            }, 'kybernos-call: the « Your keys » panel for Settings › AI Providers and Models')
            ctx.effect(() => {
              window.__KB_CALL__ = seam
              return () => { try { if (window.__KB_CALL__ === seam) delete window.__KB_CALL__ } catch (e) { /* window gone */ } }
            }, 'kybernos-call: seam')
          } catch (e) { console.warn('[kybernos-call] apply failed:', e) }
        }
      }
    } catch (e) {
      console.warn('[kybernos-call] disabled:', e)
      return { apply () {} }
    }
  }
})
