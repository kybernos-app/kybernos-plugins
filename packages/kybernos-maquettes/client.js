// ═══════════════════════════════════════════════════════
// kybernos-maquettes — browser half: the « Maquettes » page, where the person edits the HTML screens they (or Kaby) drew.
//
// A maquette is a folder of .html pages on the person's computer. The page lists the folders the person registered (they type the folder's full path),
// opens a page of one in a sandboxed iframe and the editor (editor/ky-edit.js, served by the host into that page) works inside it: click a text to write
// over it, a block to move, duplicate, restyle or delete it, « Insert » to add a block or a picture. A save patches the file in place; what the editor did not
// touch stays byte for byte.
//
// The page of a maquette runs with NO access to this app (iframe sandbox without allow-same-origin: no cookie, no storage, no DOM of ours). The editor in it
// reaches the host only through postMessage to THIS page, which forwards a short allowlist of calls with the session cookie (`handleBridge`). Only a message from
// the iframe this page opened is answered.
//
// It declares its row in the menu (`window.__KB_MENU__`), is a source of Creations (`window.__KB_CREATIONS__`, the row steps aside while it is declared) and
// mounts the page on the keyed slot `main.kybernos-business`. The factory always returns a plugin: on any error it is a disabled one.
// ═══════════════════════════════════════════════════════

window.__ModuleLoader__.load({
  id: '@local/kybernos-maquettes',
  factory: (require) => {
    try {
      const NAME = 'kybernos-maquettes'
      const BASE = '/kybernos-maquettes'
      const ROW_ID = 'maquettes'
      const SLOT = 'main.kybernos-business'
      const SANDBOX = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox'
      const API_OPS = ['hash', 'find', 'apply', 'undo', 'reset', 'unupload', 'blocks']
      const MENU_WAIT_MS = 250
      const MENU_TRIES = 120 // the core's registry is waited for 30 s at most
      const MAX_IMAGE = 8 * 1024 * 1024
      const KV_MAX = 1024 * 1024
      const ASK_MAX = 40
      const COMMENT_MAX = 4000
      const POLL_MS = 4000
      // What the card of the comments sent to Kaby asks the page to open (a folder, a page); the page reads it when it mounts or when it is told.
      const pendingOpen = { value: null, listeners: new Set(), set (v) { this.value = v; for (const fn of Array.from(this.listeners)) { try { fn() } catch (e) { /* one bad listener */ } } } }
      const openFromChat = (target) => {
        pendingOpen.set(target)
        try { if (typeof window.__KB_OPEN__ === 'function') window.__KB_OPEN__({ view: ROW_ID }) } catch (e) { /* the page cannot be reached */ }
      }

      const lang = () => {
        try {
          const l = window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()
          const s = String(l || '')
          // French only when the resolved language IS French (the 'kybernos' default or a fr base); every other language gets English.
          return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
        } catch (e) { return 'en' }
      }
      const kt = (fr, en) => (lang() === 'fr' ? fr : en)
      const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

      // ── the host ─────────────────────────────────────────────────────────────────
      /** `{ ok, … }` always: a network failure, an unreadable answer or a refusal is an answer too. The session cookie travels with the request. */
      const send = async (path, init) => {
        try {
          const res = await fetch(BASE + path, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, init))
          let data = null
          try { data = await res.json() } catch (e) { data = null }
          if (plain(data) && typeof data.ok === 'boolean') return data
          return { ok: false, error: res.status === 401 ? 'sign-in required' : (res.status === 403 ? 'origin refused' : 'network') }
        } catch (e) { return { ok: false, error: 'network' } }
      }
      const getJson = (path) => send(path, { method: 'GET' })
      const postJson = (path, body) => send(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const postBytes = (path, bytes) => send(path, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes })

      /**
       * Three routes of the Kybernos plugin on this same DSH, after a click of the person: the dictation (a voice comment), the actions of a
       * Creations card (« ⋯ ») and the chat that made a file. A short list: nothing here names another route.
       */
      const KYB_ROUTES = ['voice/transcribe', 'art-action', 'art-origin']
      const kybernos = async (route, query, body) => {
        if (KYB_ROUTES.indexOf(route) < 0) return { ok: false, error: 'refused' }
        try {
          const init = body === undefined ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
          const res = await fetch('/kybernos/' + route + (query ? '?' + query : ''), Object.assign({ cache: 'no-store', credentials: 'same-origin' }, init))
          let data = null
          try { data = await res.json() } catch (e) { data = null }
          return plain(data) ? data : { ok: false, error: 'network' }
        } catch (e) { return { ok: false, error: 'network' } }
      }
      const artOrigin = (path) => kybernos('art-origin', 'path=' + encodeURIComponent(path))

      /** One sentence for an answer the host (or the network) gave. The host's own `why` is English; the codes a person can reach have their own words. */
      const errorText = (r) => {
        const code = r && r.error
        const known = {
          network: kt('Le serveur local ne répond pas. Réessaie dans un instant.', 'The local server does not answer. Try again in a moment.'),
          'sign-in required': kt('Ta session a expiré : recharge la page pour te reconnecter.', 'Your session has expired: reload the page to sign in again.'),
          'origin refused': kt('Cette page n’est pas ouverte depuis l’adresse de ton ordinateur.', 'This page is not open from your computer’s own address.'),
          'bad-path': kt('Écris le chemin complet du dossier.', 'Type the full path of the folder.'),
          'not-absolute': kt('Écris le chemin complet du dossier : il commence par / ou par ~/.', 'Type the full path of the folder: it starts with / or ~/.'),
          'not-a-folder': kt('Ce chemin n’est pas un dossier.', 'This path is not a folder.'),
          'not-found': kt('Ce dossier est introuvable.', 'This folder cannot be found.'),
          'too-wide': kt('Choisis le dossier d’une seule maquette, pas ton dossier personnel ni tout le disque.', 'Pick the folder of one maquette, not your home folder or the whole disk.'),
          'no-page': kt('Ce dossier ne contient aucune page .html à sa racine.', 'This folder holds no .html page at its top level.'),
          'too-many': kt('Trop de dossiers : retires-en un d’abord.', 'Too many folders: remove one first.'),
          unknown: kt('Ce dossier n’est plus dans la liste.', 'This folder is no longer in the list.'),
          'unknown-token': kt('Ce lien a expiré : rouvre la maquette.', 'This link has expired: open the maquette again.'),
        }
        if (typeof code === 'string' && known[code] !== undefined) return known[code]
        return typeof (r && r.why) === 'string' && r.why !== '' ? r.why : kt('Ça n’a pas marché.', 'That did not work.')
      }

      /** One sentence for a refusal of the comment routes. */
      const commentError = (r) => {
        const known = {
          'not-linked': kt('Cette maquette n’est reliée à aucune conversation : dans la conversation, ouvre sa page dans l’aperçu à droite et clique sur « Commenter ».', 'This mockup is linked to no chat: in the chat, open its page in the preview on the right and click “Comment”.'),
          'session-gone': kt('La conversation de cette maquette n’existe plus.', 'The chat of this mockup is not there any more.'),
          'no-sessions': kt('Les conversations ne répondent pas pour l’instant. Réessaie dans un instant.', 'The chats do not answer right now. Try again in a moment.'),
          nothing: kt('Aucun commentaire à envoyer.', 'No comment to send.'),
        }
        return typeof (r && r.error) === 'string' && known[r.error] !== undefined ? known[r.error] : errorText(r)
      }

      // ── what the editor in the page may ask ─────────────────────────────────────────────────────────────────────────────
      // The pending changes of an open maquette and the line to show after a reload live here, not in the sandboxed page (it has no storage): one object per
      // maquette page, kept for as long as this window is open.
      const KV = new Map()
      const kvKey = (folderId, file) => String(folderId) + '\n' + String(file)
      const kvOf = (folderId, file) => {
        const k = kvKey(folderId, file)
        if (!KV.has(k)) KV.set(k, {})
        return KV.get(k)
      }

      /** The first message of the chat Kaby is asked in: what the person asked for on text the editor cannot change by hand. Written for them to read and send. */
      const askSentence = (items, ctx) => {
        const pick = (fr, en) => ((ctx && ctx.lang) === 'fr' ? fr : en)
        const name = ctx && ctx.name ? ctx.name : ''
        const dir = ctx && ctx.dir ? ctx.dir : ''
        const file = ctx && ctx.file ? ctx.file : ''
        const lines = items.map((it) => '- ' + (it.tag ? '[' + it.tag + '] ' : '') + '« ' + it.text + ' »' + (it.locked ? pick(' (texte construit par un script de la page)', ' (text built by a script of the page)') : ''))
        const where = pick('Dans la maquette « ' + name + ' »', 'In the mockup “' + name + '”') + (file ? ', page ' + file : '') + (dir ? pick(' (dossier ', ' (folder ') + dir + ')' : '')
        return where + pick(', peux-tu faire ces changements à ma place ?', ', can you make these changes for me?') + '\n' + lines.join('\n')
      }

      /**
       * One message from the editor, answered. `ctx` is what the DSH page knows about the open maquette: `{ token, folderId, name, dir, lang, call, upload, ask }`.
       * Nothing the page says picks a path or a route: the operation is on a short list, the token is ours, the page name is checked by the host.
       */
      const handleBridge = async (msg, ctx) => {
        const bad = { ok: false, error: 'bad-message', why: kt('Demande non reconnue.', 'Request not recognised.') }
        if (!plain(msg) || msg.kyEdit !== 1 || typeof msg.type !== 'string') return bad
        const file = typeof msg.file === 'string' && msg.file.length > 0 && msg.file.length <= 300 ? msg.file : 'index.html'
        if (msg.type === 'api') {
          if (typeof msg.op !== 'string' || API_OPS.indexOf(msg.op) < 0) return bad
          const body = { op: msg.op, token: ctx.token, file }
          if (msg.op === 'find') body.text = msg.text
          else if (msg.op === 'apply') body.body = msg.body
          else if (msg.op === 'reset') body.force = msg.force === true
          else if (msg.op === 'unupload') body.srcs = msg.srcs
          else if (msg.op === 'blocks') body.lang = ctx.lang
          return await ctx.call(body)
        }
        if (msg.type === 'upload') {
          if (!(msg.bytes instanceof ArrayBuffer) || msg.bytes.byteLength === 0 || msg.bytes.byteLength > MAX_IMAGE) return { ok: false, error: 'too-big', why: kt('L’image est vide ou dépasse 8 Mo.', 'The picture is empty or larger than 8 MB.') }
          const name = typeof msg.filename === 'string' && msg.filename !== '' ? msg.filename.slice(0, 120) : 'image'
          return await ctx.upload(name, msg.bytes)
        }
        if (msg.type === 'kv-get') return { ok: true, value: kvOf(ctx.folderId, file) }
        if (msg.type === 'kv-set') {
          if (typeof msg.key !== 'string' || msg.key === '' || msg.key.length > 40) return bad
          const store = kvOf(ctx.folderId, file)
          if (msg.value === null || msg.value === undefined) delete store[msg.key]
          else {
            let size = 0
            try { size = JSON.stringify(msg.value).length } catch (e) { size = KV_MAX + 1 }
            if (size > KV_MAX) return { ok: false, error: 'too-big', why: kt('Trop de changements en attente.', 'Too many pending changes.') }
            store[msg.key] = msg.value
          }
          return { ok: true }
        }
        // The comments (comments-host.mjs): the editor reads the threads of its folder, adds one on an element, shows one, says its mode.
        // A comment goes to `to` (Kaby or one of her agents, sent at once) or stays a note; `voice` is the length of a spoken one.
        if (msg.type === 'comments-get' || msg.type === 'comment-add' || msg.type === 'comment-focus' || msg.type === 'comment-mode' || msg.type === 'comment-move') {
          const c = ctx.comments
          if (!c) return bad
          if (msg.type === 'comments-get') return await c.get()
          if (msg.type === 'comment-focus') { c.focus(typeof msg.id === 'string' ? msg.id.slice(0, 20) : ''); return { ok: true } }
          if (msg.type === 'comment-mode') { c.mode(msg.on === true); return { ok: true } }
          if (msg.type === 'comment-move') {
            if (msg.cancel === true) { if (typeof c.moved === 'function') c.moved(); return { ok: true } }
            if (typeof msg.id !== 'string' || !/^c\d{1,6}$/.test(msg.id) || !plain(msg.anchor) || typeof c.move !== 'function') return bad
            return await c.move(msg.id, msg.anchor)
          }
          if (!plain(msg.anchor) || typeof msg.text !== 'string' || msg.text.trim() === '') return bad
          const to = typeof msg.to === 'string' && msg.to.trim() !== '' ? msg.to.trim().slice(0, 60) : null
          const voice = plain(msg.voice) && Number.isFinite(Number(msg.voice.secs)) ? { secs: Math.min(600, Math.max(0, Number(msg.voice.secs))) } : null
          return await c.add(file, msg.anchor, msg.text.slice(0, COMMENT_MAX), to, voice)
        }
        // The microphone of the DSH page, for the page's bubble (a sandboxed page has none): start, stop (the words back), cancel.
        if (msg.type === 'voice') {
          if (typeof ctx.voice !== 'function') return { ok: false, error: 'no-voice', why: kt('La dictée n’est pas disponible ici.', 'Dictation is not available here.') }
          return await ctx.voice(msg.op === 'stop' ? 'stop' : (msg.op === 'cancel' ? 'cancel' : 'start'))
        }
        // C and E pressed in the page: the bar's switches.
        if (msg.type === 'key') { if (typeof ctx.key === 'function' && (msg.key === 'c' || msg.key === 'e')) ctx.key(msg.key); return { ok: true } }
        // In DSH's preview the editor says when its Edit mode starts or ends, so the bar above it can say so too.
        if (msg.type === 'edit-mode') {
          if (msg.ready === true && typeof ctx.editorReady === 'function') ctx.editorReady()
          else if (typeof ctx.editMode === 'function') ctx.editMode(msg.on === true)
          return { ok: true }
        }
        if (msg.type === 'ask') {
          const items = Array.isArray(msg.items) ? msg.items.slice(0, ASK_MAX).filter((it) => plain(it) && typeof it.text === 'string' && it.text.trim() !== '').map((it) => ({ tag: typeof it.tag === 'string' ? it.tag.slice(0, 40) : '', text: it.text.slice(0, 2000), locked: it.locked === true })) : []
          if (items.length === 0) return bad
          const sentence = askSentence(items, { lang: ctx.lang, name: ctx.name, dir: ctx.dir, file })
          return { ok: true, opened: ctx.ask(sentence) === true }
        }
        return bad
      }

      // ── who a comment can be for, and a comment said aloud ─────────────────────────────────────────────────────────────
      // « @ » lists who can answer: Kaby first, then the agents and the teams the person built (the AI Agent Teams seam, `kybernos.agentTeams`).
      // A comment for one of them goes to Kaby, with the mention in it: she hands it on. Nobody is listed who cannot answer.
      const mentionables = (people) => {
        const out = [{ k: 'Kaby', d: kt('Ton assistante · modifie la page', 'Your assistant · edits the page'), g: '', ini: 'K' }]
        const seen = new Set(['kaby'])
        const push = (k, d, g) => { const name = String(k || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (name === '' || seen.has(name.toLowerCase())) return; seen.add(name.toLowerCase()); out.push({ k: name, d, g, ini: name.charAt(0).toUpperCase() }) }
        try {
          const seam = globalThis[Symbol.for('kybernos.agentTeams')]
          const teams = seam && typeof seam.list === 'function' ? seam.list().slice(0, 8) : []
          const agents = []
          for (const t of teams) {
            const full = typeof seam.resolve === 'function' ? seam.resolve(t.id) : null
            for (const r of (full && Array.isArray(full.roles) ? full.roles : []).slice(0, 6)) agents.push([r.kind || r.id, kt('Agent IA · ', 'AI agent · ') + t.name])
          }
          for (const [k, d] of agents) push(k, d, 'agents')
          for (const t of teams) push(t.name, kt('Équipe d’agents', 'Agent team'), 'teams')
        } catch (e) { /* no teams: Kaby alone */ }
        // People (owner decision 2026-12-18): the members of the person's team and the people this file is shared with. A mention of a person is a
        // name in the comment; it does not send the comment to Kaby (only Kaby and her agents answer).
        for (const p of Array.isArray(people) ? people.slice(0, 60) : []) push(p.k, p.d, 'people')
        return out
      }
      /** The members of the person's team on Kybernos Cloud, read once per window (none when signed out or on a server that does not say). */
      let teamPeople = null
      const loadTeamPeople = async () => {
        if (teamPeople !== null) return teamPeople
        teamPeople = []
        try {
          const j = await cloud('/kybernos-cloud/members', { method: 'GET' })
          if (plain(j) && j.ok === true && Array.isArray(j.members)) {
            teamPeople = j.members.filter((m) => plain(m) && m.status !== 'removed').map((m) => ({ k: String(m.name || m.email || '').trim(), d: kt('Membre de ton équipe', 'Member of your team') + (m.email ? ' · ' + m.email : '') })).filter((p) => p.k !== '').slice(0, 40)
          }
        } catch (e) { teamPeople = [] }
        return teamPeople
      }
      /** Whether a name of the list is a person (a mention that tells nobody), not Kaby or one of her agents. */
      const isPerson = (k, list) => list.some((p) => p.k === k && p.g === 'people')
      const GROUPS = { agents: ['Agents IA', 'AI agents'], teams: ['Équipes d’agents', 'Agent teams'], people: ['Personnes', 'People'] }
      const groupLabel = (g) => (GROUPS[g] ? kt(GROUPS[g][0], GROUPS[g][1]) : '')
      /** The first @name of a text that is in the list, or null. */
      const mentionIn = (text, list) => {
        const s = String(text || '')
        let best = null
        for (const p of list) { const i = s.indexOf('@' + p.k); if (i >= 0 && (best === null || i < best.i)) best = { i, k: p.k } }
        return best === null ? null : best.k
      }
      /** The names of the list that start with what follows the last « @ » of the text, or null when the text is not in a mention. */
      const mentionQuery = (text, list) => {
        const s = String(text || '')
        const at = s.lastIndexOf('@')
        if (at < 0 || (at > 0 && !/\s/.test(s.charAt(at - 1)))) return null
        const q = s.slice(at + 1)
        if (/\n/.test(q) || q.length > 30) return null
        const ql = q.toLowerCase()
        if (list.some((p) => p.k.toLowerCase() === ql.trimEnd() && /\s$/.test(q))) return null
        return list.filter((p) => p.k.toLowerCase().startsWith(ql) || p.k.toLowerCase().includes(' ' + ql))
      }

      /** Float samples at `rate` Hz, mono, as a 16-bit WAV at `to` Hz (the dictation model wants 16 kHz). */
      const wavOf = (chunks, rate, to) => {
        let n = 0
        for (const c of chunks) n += c.length
        const all = new Float32Array(n)
        let o = 0
        for (const c of chunks) { all.set(c, o); o += c.length }
        const ratio = rate / to
        const len = Math.max(0, Math.floor(n / ratio))
        const buf = new ArrayBuffer(44 + len * 2)
        const v = new DataView(buf)
        const str = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)) }
        str(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
        v.setUint32(24, to, true); v.setUint32(28, to * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, len * 2, true)
        for (let i = 0; i < len; i++) {
          const x = i * ratio
          const a = Math.floor(x)
          const s = a + 1 < n ? all[a] + (all[a + 1] - all[a]) * (x - a) : all[a]
          const c = Math.max(-1, Math.min(1, s || 0))
          v.setInt16(44 + i * 2, c < 0 ? c * 0x8000 : c * 0x7fff, true)
        }
        return buf
      }
      const b64Of = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s) }
      /**
       * The microphone of this page (the sandboxed page of a mockup has none): one recording at a time, then the words through the dictation
       * Kybernos already has (`/kybernos/voice/transcribe`). The sound stays in this window for as long as it is open (to play it back); only
       * the words and the length are kept with the comment.
       */
      const recorder = {
        rec: null,
        async start () {
          if (this.rec !== null) return { ok: false, error: 'busy' }
          let stream = null
          try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (e) { return { ok: false, error: 'mic-refused' } }
          try {
            const Ctx = window.AudioContext || window.webkitAudioContext
            const ac = new Ctx()
            const src = ac.createMediaStreamSource(stream)
            const node = ac.createScriptProcessor(4096, 1, 1)
            const chunks = []
            node.onaudioprocess = (ev) => { chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0))) }
            src.connect(node); node.connect(ac.destination)
            this.rec = { stream, ac, src, node, chunks, rate: ac.sampleRate, t0: Date.now() }
            return { ok: true }
          } catch (e) { try { stream.getTracks().forEach((t) => t.stop()) } catch (x) { /* already stopped */ } return { ok: false, error: 'mic-refused' } }
        },
        release () {
          const r = this.rec
          this.rec = null
          if (r === null) return null
          try { r.node.disconnect(); r.src.disconnect() } catch (e) { /* already apart */ }
          try { r.stream.getTracks().forEach((t) => t.stop()) } catch (e) { /* already stopped */ }
          try { r.ac.close() } catch (e) { /* already closed */ }
          return r
        },
        cancel () { this.release() },
        async stop () {
          const r = this.release()
          if (r === null) return { ok: false, error: 'not-recording' }
          const secs = Math.round((Date.now() - r.t0) / 100) / 10
          const wav = wavOf(r.chunks, r.rate, 16000)
          if (secs < 0.5 || wav.byteLength <= 44) return { ok: false, error: 'too-short' }
          // Dictation only (owner decision 2026-12-18): the words go into the box, to read and send; the sound is not kept anywhere.
          const j = await kybernos('voice/transcribe', '', { audio: 'data:audio/wav;base64,' + b64Of(wav) })
          const text = plain(j) && j.ok === true ? String(j.text || '').trim() : ''
          if (text === '') return { ok: false, error: plain(j) && j.needsKey === true ? 'no-dictation' : 'transcribe', secs }
          return { ok: true, text, secs }
        },
      }
      const voiceError = (r) => ({
        'mic-refused': kt('Le micro est refusé : autorise-le pour cette page.', 'The microphone is refused: allow it for this page.'),
        'too-short': kt('Trop court : parle au moins une demi-seconde.', 'Too short: speak for at least half a second.'),
        'no-dictation': kt('La dictée n’est pas réglée sur cet ordinateur : écris ton commentaire.', 'Dictation is not set up on this computer: type your comment.'),
        transcribe: kt('La dictée n’a rien rendu. Réessaie, ou écris ton commentaire.', 'The dictation gave nothing back. Try again, or type your comment.'),
      })[r && r.error] || kt('La dictée n’a pas marché.', 'Dictation did not work.')
      /** The microphone for a page's bubble: the dictated words, which the bubble puts in its box. */
      const pageVoice = async (op) => {
        if (op === 'cancel') { recorder.cancel(); return { ok: true } }
        if (op === 'start') { const s = await recorder.start(); return s.ok ? s : Object.assign({ why: voiceError(s) }, s) }
        const r = await recorder.stop()
        return r.ok ? { ok: true, text: r.text } : Object.assign({ why: voiceError(r) }, r)
      }
      /** The sound of the voice comments said in this window, to play back: `<folder>|<thread>|<message index>` → an object URL. */
      const voiceUrls = new Map()
      const voiceKey = (folder, id, i) => String(folder) + '|' + String(id) + '|' + String(i)
      const clockOfSecs = (s) => { const n = Math.max(0, Math.round(Number(s) || 0)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') }

      /**
       * A comment written (or said) in the page or in the panel: added, then sent at once when it is for Kaby or one of her agents.
       * `to` null keeps it a note: nobody is told. Answers `{ ok, thread, sent }`.
       */
      const postComment = async (folder, { page, anchor, text, to, voice, url }) => {
        const body = { folder, page, anchor, text }
        if (to) body.to = to
        if (voice) body.voice = voice
        const r = await postJson('/comments/add', body)
        if (!r.ok || !plain(r.thread)) return r
        if (url) voiceUrls.set(voiceKey(folder, r.thread.id, 0), url)
        if (!to) return { ok: true, thread: r.thread, sent: false }
        const s = await postJson('/comments/send', { folder, ids: [r.thread.id] })
        return s.ok ? { ok: true, thread: r.thread, sent: true } : Object.assign({}, s, { thread: r.thread, sent: false })
      }

      // ── one comment thread: in the list beside the page (Maquettes) and in the preview's comments panel ─────────────────────────────
      const TICON = {
        check: 'M5 12.5l4.5 4.5L19 7.5',
        reopen: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5',
        dots: 'M5 12h.01M12 12h.01M19 12h.01',
        x: 'M6 6l12 12M18 6L6 18',
        mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3',
        up: 'M12 19V5M5 12l7-7 7 7',
        play: 'M8 5v14l11-7z',
        pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
        move: 'M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10zM12 8.5v5M9.5 11h5',
        trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
        send: 'M4 12l16-8-6 16-2-7z',
        undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
      }
      const buildThreadKit = (React) => {
        const h = React.createElement
        const { useState } = React
        const STATUS = {
          draft: ['Note', 'Note'], sent: ['Envoyé', 'Sent'], applied: ['Appliqué', 'Applied'], question: ['Question', 'Question'],
          declined: ['Pas fait', 'Not done'], resolved: ['Résolu', 'Resolved'], lost: ['Élément introuvable', 'Element not found'],
        }
        const statusLabel = (st) => { const p = STATUS[st] || STATUS.draft; return kt(p[0], p[1]) }
        const I = ({ d, size, fill }) => h('svg', { width: size || 14, height: size || 14, viewBox: '0 0 24 24', fill: fill ? 'currentColor' : 'none', stroke: fill ? 'none' : 'currentColor', strokeWidth: d === TICON.dots ? 3.2 : 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
        /** An icon button with its word in a tooltip (and for screen readers). */
        const Ib = ({ icon, tip, onClick, act, disabled, cls }) => h('button', { type: 'button', className: 'kbmq-ib2' + (cls ? ' ' + cls : ''), 'data-act': act, 'data-tip': tip, 'aria-label': tip, title: tip, disabled, onClick: (ev) => { ev.stopPropagation(); onClick(ev) } }, h(I, { d: icon }))
        const Typing = () => h('span', { className: 'kbmq-typing', 'aria-hidden': true }, h('i'), h('i'), h('i'))
        /** A spoken message: the play button (while this window holds the sound), its length, then the words. */
        const Voice = ({ url, secs, text }) => {
          const play = () => { try { const a = new Audio(url); a.play() } catch (e) { /* nothing to play */ } }
          let seed = 0
          for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) >>> 0
          const bars = []
          for (let i = 0; i < 28; i++) { seed = (seed * 1103515245 + 12345) >>> 0; bars.push(h('b', { key: i, style: { height: (4 + (seed % 15)) + 'px' } })) }
          return h('div', { className: 'kbmq-voicebox' },
            h('div', { className: 'kbmq-voice', 'data-kb': 'thread-voice' },
              url ? h('button', { type: 'button', className: 'kbmq-play', 'aria-label': kt('Écouter', 'Play'), title: kt('Écouter', 'Play'), onClick: (ev) => { ev.stopPropagation(); play() } }, h(I, { d: TICON.play, size: 10, fill: true })) : h('span', { className: 'kbmq-play off', 'aria-hidden': true }, h(I, { d: TICON.mic, size: 10 })),
              h('span', { className: 'kbmq-wf', 'aria-hidden': true }, bars), h('small', null, clockOfSecs(secs))),
            h('div', { className: 'kbmq-voice-tr' }, text))
        }
        /**
         * One thread. `act(path, body)` posts to a comment route for this thread's folder and reads the threads again. Optional: `folder`
         * (to play back a voice message said here), `onMove` (the page can take its pin elsewhere), `onUndo(n)` (go back to version n),
         * `onNote(text)` (a line to show: the microphone refused…), `live` (what Kaby is doing now), `whole` (the words for a comment on everything).
         */
        const Thread = ({ t, focused, act, setFocus, folder, onMove, onUndo, onNote, live, whole }) => {
          const [text, setText] = useState('')
          const [busy, setBusy] = useState(false)
          const [menu, setMenu] = useState(false)
          const [editing, setEditing] = useState(null)
          const [rec, setRec] = useState(0)
          const run = async (path, body) => { if (busy) return null; setBusy(true); const r = await act(path, Object.assign({ id: t.id }, body)); setBusy(false); return r }
          const note = t.status === 'draft'
          const done = t.status === 'resolved'
          const msgs = Array.isArray(t.messages) ? t.messages : []
          const reply = async (words, voice, url) => {
            const r = await run('/comments/reply', voice ? { text: words, voice } : { text: words })
            if (r && r.ok) { setText(''); if (url && plain(r.thread)) voiceUrls.set(voiceKey(folder, t.id, r.thread.messages.length - 1), url) }
          }
          const mic = async () => {
            if (rec > 0) {
              setRec(0); setBusy(true)
              const v = await recorder.stop()
              setBusy(false)
              if (v.ok) setText((cur) => (cur.trim() === '' ? v.text : cur.replace(/\s*$/, ' ') + v.text)); else if (onNote) onNote(voiceError(v))
              return
            }
            const s = await recorder.start()
            if (!s.ok) { if (onNote) onNote(voiceError(s)); return }
            setRec(Date.now())
          }
          const who = (m) => (m.who === 'kaby' ? 'Kaby' : kt('Toi', 'You'))
          const clock = (at) => { try { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') } catch (e) { return '' } }
          const sentIn = Array.isArray(t.sentIn) && t.sentIn.length ? t.sentIn[t.sentIn.length - 1] : 0
          const item = (actName, icon, label, onClick, danger) => h('button', { type: 'button', role: 'menuitem', className: 'kbmq-mi2' + (danger ? ' danger' : ''), 'data-act': actName, onClick: (ev) => { ev.stopPropagation(); setMenu(false); onClick() } }, h(I, { d: icon, size: 15 }), h('span', null, label))
          return h('div', { className: 'kbmq-thread' + (focused ? ' focused' : '') + (done ? ' done' : ''), 'data-kb': 'maquettes-thread', 'data-id': t.id, 'data-status': t.status, onClick: () => setFocus(t.id) },
            h('div', { className: 'kbmq-thead' },
              h('button', { type: 'button', className: 'kbmq-pin s-' + t.status, title: kt('Montrer sur la page', 'Show on the page'), onClick: (ev) => { ev.stopPropagation(); setFocus(t.id) } }, String(t.id).replace(/^c/, '')),
              h('span', { className: 'kbmq-tlabel', title: (t.anchor && t.anchor.selector) || '' }, t.anchor && t.anchor.whole ? whole || kt('Tout le fichier', 'The whole file') : kt('Sur : ', 'On: ') + ((t.anchor && t.anchor.label) || t.page)),
              note || t.status === 'question' || t.status === 'lost' || t.status === 'declined' ? h('span', { className: 'kbmq-chip s-' + t.status }, statusLabel(t.status)) : null,
              h('span', { className: 'kbmq-tacts2' },
                done ? h(Ib, { icon: TICON.reopen, tip: kt('Rouvrir', 'Reopen'), act: 'reopen', disabled: busy, onClick: () => run('/comments/update', { action: 'reopen' }) })
                  : h(Ib, { icon: TICON.check, tip: kt('Résoudre', 'Resolve'), act: 'resolve', disabled: busy, cls: 'ok', onClick: () => run('/comments/update', { action: 'resolve' }) }),
                t.status === 'sent' && !(onMove && !(t.anchor && t.anchor.whole)) ? null : h(Ib, { icon: TICON.dots, tip: kt('Plus', 'More'), act: 'thread-menu', onClick: () => setMenu(!menu) }),
                menu ? h('div', { className: 'kbmq-tmenu', role: 'menu', 'data-kb': 'thread-menu', onClick: (ev) => ev.stopPropagation() },
                  note ? item('edit', TICON.pen, kt('Modifier', 'Edit'), () => setEditing(msgs[0] ? msgs[0].text : '')) : null,
                  note ? item('send-note', TICON.send, kt('Envoyer à Kaby', 'Send to Kaby'), () => run('/comments/send', { ids: [t.id] })) : null,
                  onMove && !done && !(t.anchor && t.anchor.whole) ? item('move', TICON.move, kt('Déplacer la pastille', 'Move the pin'), () => onMove(t.id)) : null,
                  t.status !== 'sent' ? item('delete', TICON.trash, kt('Supprimer le fil', 'Delete the thread'), () => run('/comments/update', { action: 'delete' }), true) : null) : null)),
            editing !== null
              ? h('form', { className: 'kbmq-rep2', onSubmit: async (ev) => { ev.preventDefault(); const r = await run('/comments/update', { action: 'edit', text: editing }); if (r && r.ok) setEditing(null) } },
                h('input', { className: 'kbmq-in2', 'data-kb': 'thread-edit', value: editing, autoFocus: true, onChange: (ev) => setEditing(ev.target.value), onKeyDown: (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setEditing(null) } } }),
                h('button', { type: 'submit', className: 'kbmq-send2', 'aria-label': kt('Enregistrer', 'Save'), disabled: busy || editing.trim() === '' }, h(I, { d: TICON.check })))
              : h('div', { className: 'kbmq-msgs' }, msgs.map((m, i) => h('div', { key: i, className: 'kbmq-msg2 ' + (m.who === 'kaby' ? 'kaby' : 'me') },
                h('span', { className: 'kbmq-av' + (m.who === 'kaby' ? ' k' : '') }, m.who === 'kaby' ? 'K' : kt('T', 'Y')),
                h('div', { className: 'kbmq-tx' }, h('small', null, h('b', null, who(m)), i === 0 && t.to ? ' → @' + t.to : '', m.at ? ' · ' + clock(m.at) : ''),
                  m.voice ? h(Voice, { url: voiceUrls.get(voiceKey(folder, t.id, i)) || '', secs: m.voice.secs, text: m.text }) : h('span', null, m.text))))),
            t.status === 'sent' ? h('p', { className: 'kbmq-live2', 'data-kb': 'thread-live' }, h(Typing), live || kt('Kaby lit ton commentaire…', 'Kaby is reading your comment…')) : null,
            t.status === 'applied' ? h('p', { className: 'kbmq-apl', 'data-kb': 'thread-applied' }, h(I, { d: t.undone ? TICON.undo : TICON.check, size: 13 }), (t.undone ? kt('Annulé', 'Undone') : kt('Appliqué', 'Applied')) + (t.appliedIn ? ' · v' + t.appliedIn : ''),
              onUndo && sentIn > 0 ? h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'undo', title: t.undoHint, onClick: (ev) => { ev.stopPropagation(); onUndo(sentIn) } }, kt('Annuler', 'Undo')) : null) : null,
            done || editing !== null ? null : h('form', { className: 'kbmq-rep2', onClick: (ev) => ev.stopPropagation(), onSubmit: (ev) => { ev.preventDefault(); if (text.trim() !== '') reply(text.trim()) } },
              rec > 0 ? h('span', { className: 'kbmq-recbar', 'data-kb': 'thread-rec' }, h('i'), kt('Je t’écoute… clique le micro pour finir', 'Listening… click the mic to finish'))
                : h('input', { className: 'kbmq-in2', 'data-kb': 'maquettes-reply', value: text, placeholder: note ? kt('Ajouter à la note…', 'Add to the note…') : kt('Répondre…', 'Reply…'), 'aria-label': kt('Ta réponse', 'Your answer'), onChange: (ev) => setText(ev.target.value) }),
              h(Ib, { icon: TICON.mic, tip: rec > 0 ? kt('Terminer la dictée', 'Finish dictating') : kt('Dicter', 'Dictate'), act: 'voice-reply', cls: rec > 0 ? 'rec' : '', disabled: busy && rec === 0, onClick: mic }),
              rec > 0 ? null : h('button', { type: 'submit', className: 'kbmq-send2', 'data-act': 'reply', 'aria-label': kt('Envoyer', 'Send'), disabled: busy || text.trim() === '' }, h(I, { d: TICON.up }))))
        }
        return { Thread, statusLabel, Ib, I, Typing }
      }

      // ── the page ─────────────────────────────────────────────────────────────────────────────────
      const build = (React) => {
        const h = React.createElement
        const { useState, useEffect, useRef, useCallback } = React
        const ask = (text) => { try { if (typeof window.__KB_ASK__ === 'function') return window.__KB_ASK__(text) !== false } catch (e) { /* the chat could not open */ } return false }
        const help = () => (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-maquettes' }) : null)

        const Icon = ({ d, size }) => h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
        const ICON = {
          back: 'M15 18l-6-6 6-6',
          trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
          plus: 'M12 5v14M5 12h14',
          pen: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z',
          folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
        }

        const { Thread } = buildThreadKit(React)
        const byLabel = (by) => ({ init: kt('départ', 'start'), kaby: 'Kaby', me: kt('toi', 'you'), restore: kt('retour', 'back') })[by] || by
        const clockOf = (at) => { try { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') } catch (e) { return '' } }
        const Versions = ({ versions, viewing, latest, seen, showVersion, showDiff, restore }) => {
          if (versions.length === 0) return null
          const current = viewing || latest
          const fresh = versions.filter((v) => v.n > seen && v.n === latest)[0]
          return h('div', { className: 'kbmq-versions', 'data-kb': 'maquettes-versions' },
            fresh && viewing === null ? h('div', { className: 'kbmq-note kbmq-fresh', 'data-kb': 'maquettes-new-version' }, kt('Nouvelle version v' + fresh.n + ' (' + byLabel(fresh.by) + ').', 'New version v' + fresh.n + ' (' + byLabel(fresh.by) + ').'), ' ',
              h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'show-latest', onClick: () => showVersion(null) }, kt('Afficher', 'Show')), ' · ',
              h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'diff-latest', onClick: async () => { await showVersion(null); showDiff(fresh.n) } }, kt('Voir les changements', 'See the changes'))) : null,
            h('div', { className: 'kbmq-vrow' },
              h('select', { className: 'kbmq-select', 'data-kb': 'maquettes-version', 'aria-label': kt('Version affichée', 'Version shown'), value: String(current), onChange: (e) => showVersion(Number(e.target.value) === latest ? null : Number(e.target.value)) },
                versions.slice().reverse().map((v) => h('option', { key: v.n, value: String(v.n), disabled: v.pruned === true }, 'v' + v.n + ' · ' + byLabel(v.by) + (v.label ? ' ' + v.label : '') + ' · ' + clockOf(v.at) + (v.n === latest ? kt(' (actuelle)', ' (current)') : '')))),
              h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'diff', disabled: current <= 1, title: kt('Ce que cette version a changé par rapport à la précédente', 'What this version changed from the one before'), onClick: () => showDiff(current) }, kt('Voir les changements', 'See the changes'))),
            viewing !== null ? h('div', { className: 'kbmq-note', 'data-kb': 'maquettes-readonly' }, kt('Tu regardes la v' + viewing + ' (lecture seule).', 'You are looking at v' + viewing + ' (read-only).'), ' ',
              h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'restore', onClick: () => restore(viewing) }, kt('Revenir à cette version', 'Go back to this version')), ' · ',
              h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'show-latest', onClick: () => showVersion(null) }, kt('Version actuelle', 'Current version'))) : null)
        }
        const Rail = ({ threads, linked, cmode, focus, sending, note, toggleMode, sendDrafts, act, setFocus, versions = [], viewing = null, latest = 0, seen = 0, showVersion, showDiff, restore, folder, onMove }) => {
          const drafts = threads.filter((t) => t.status === 'draft')
          const others = threads.filter((t) => t.status !== 'draft' && t.status !== 'resolved')
          const done = threads.filter((t) => t.status === 'resolved')
          const card = (t) => h(Thread, { key: t.id, t, focused: focus === t.id, act, setFocus, folder, onMove: viewing === null ? onMove : null, onUndo: viewing === null ? restore : null })
          return h('aside', { className: 'kbmq-rail', 'data-kb': 'maquettes-rail', 'aria-label': kt('Commentaires', 'Comments') },
            h('div', { className: 'kbmq-railhead' }, h('h2', null, kt('Commentaires', 'Comments')),
              viewing === null ? h('button', { type: 'button', className: 'kbmq-btn sm' + (cmode ? ' primary' : ''), 'data-act': 'comment-mode', 'aria-pressed': cmode, onClick: toggleMode }, cmode ? kt('Terminer', 'Done') : kt('Commenter', 'Comment')) : null),
            h(Versions, { versions, viewing, latest, seen, showVersion, showDiff, restore }),
            linked === null ? h('p', { className: 'kbmq-note', 'data-kb': 'maquettes-unlinked' }, kt('Cette maquette n’est reliée à aucune conversation : dans la conversation, ouvre sa page dans l’aperçu à droite et clique sur « Commenter » pour envoyer tes commentaires à Kaby.', 'This mockup is linked to no chat: in the chat, open its page in the preview on the right and click “Comment” to send your comments to Kaby.')) : null,
            note !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'maquettes-note' }, note) : null,
            threads.length === 0 ? h('p', { className: 'kbmq-muted', 'data-kb': 'maquettes-nocomment' }, kt('Clique sur « Commenter », puis sur un élément de la page, et écris ta remarque pour Kaby.', 'Click “Comment”, then an element of the page, and write your remark for Kaby.')) : null,
            drafts.length ? h('div', { className: 'kbmq-group', 'data-kb': 'maquettes-drafts' }, drafts.map(card),
              h('button', { type: 'button', className: 'kbmq-btn primary kbmq-send', 'data-act': 'send', disabled: sending || linked === null, onClick: sendDrafts },
                drafts.length === 1 ? kt('Envoyer la note à Kaby', 'Send the note to Kaby') : kt('Envoyer les ' + drafts.length + ' notes à Kaby', 'Send the ' + drafts.length + ' notes to Kaby'))) : null,
            others.length ? h('div', { className: 'kbmq-group' }, others.map(card)) : null,
            done.length ? h('details', { className: 'kbmq-group kbmq-done' }, h('summary', null, kt('Résolus', 'Resolved') + ' (' + done.length + ')'), done.map(card)) : null)
        }

        const Page = () => {
          const [folders, setFolders] = useState(null)
          const [error, setError] = useState('')
          const [path, setPath] = useState('')
          const [busy, setBusy] = useState(false)
          const [session, setSession] = useState(null) // { id, name, dir, token, page, pages, url }
          const [confirm, setConfirm] = useState('')
          const [threads, setThreads] = useState([])
          const [linked, setLinked] = useState(null) // the chat this folder belongs to, or null
          const [cmode, setCmode] = useState(false)
          const [focus, setFocus] = useState('')
          const [sending, setSending] = useState(false)
          const [note, setNote] = useState('')
          const [versions, setVersions] = useState([])
          const [seen, setSeen] = useState(0) // the last version the person was shown (a newer one is announced)
          const alive = useRef(true)
          const pendingDiff = useRef(null)
          const frame = useRef(null)
          const live = useRef(null)
          const hooks = useRef(null)
          live.current = session
          const modeRef = useRef(false)
          modeRef.current = cmode

          /** Tells the editor in the frame something it did not ask (the threads, a thread to show, the mode). */
          const push = (msg) => { try { if (frame.current && frame.current.contentWindow) frame.current.contentWindow.postMessage(Object.assign({ kyEdit: 1, push: true }, msg), '*') } catch (e) { /* the frame is gone */ } }
          const loadThreads = useCallback(async (folderId) => {
            const r = await getJson('/comments?folder=' + encodeURIComponent(folderId))
            if (!alive.current) return r
            if (r.ok && Array.isArray(r.threads)) {
              const s0 = live.current
              if (s0 === null || s0.id !== folderId) return r
              setThreads(r.threads); setLinked(typeof r.sessionId === 'string' ? r.sessionId : null)
              if (Array.isArray(r.versions)) {
                setVersions(r.versions)
                const last = r.versions.length ? r.versions[r.versions.length - 1].n : 0
                setSeen((x) => (x === 0 ? last : x))
              }
              push({ type: 'comments', threads: s0.version ? [] : r.threads })
              // The editor asks for the threads when it starts: a frame that was just reloaded (a new version, « Show ») gets back the comment mode
              // and the highlights asked a moment before, which a message sent while it was loading has lost.
              if (modeRef.current === true && !s0.version) push({ type: 'comment-mode', on: true })
              const pd = pendingDiff.current
              if (pd !== null) { pendingDiff.current = null; if (Date.now() - pd.at < 8000) setTimeout(() => push({ type: 'diff', ids: pd.ids }), 60) }
            }
            return r
          }, [])
          hooks.current = {
            get: async () => { const s0 = live.current; if (s0 === null) return { ok: false, error: 'closed' }; return loadThreads(s0.id) },
            add: async (file, anchor, text, to, voice) => {
              const s0 = live.current
              if (s0 === null) return { ok: false, error: 'closed' }
              const r = await postComment(s0.id, { page: file, anchor, text, to, voice })
              await loadThreads(s0.id)
              if (!r.ok && r.thread) setNote(commentError(r))
              return r.ok ? { ok: true, sent: r.sent === true } : r
            },
            move: async (cid, anchor) => {
              const s0 = live.current
              if (s0 === null) return { ok: false, error: 'closed' }
              const r = await postJson('/comments/update', { folder: s0.id, id: cid, action: 'move', anchor })
              await loadThreads(s0.id)
              return r
            },
            focus: (id) => { setFocus(id); setTimeout(() => { try { const el = document.querySelector('[data-kb="maquettes-thread"][data-id="' + String(id).replace(/[^\w-]/g, '') + '"]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (e) { /* no DOM */ } }, 30) },
            mode: (on) => setCmode(on),
          }
          // While a comment waits for Kaby, the threads are read again every few seconds: her answers appear beside the page.
          useEffect(() => {
            if (session === null || linked === null) return undefined
            const timer = setInterval(() => { loadThreads(session.id) }, threads.some((t) => t.status === 'sent') ? POLL_MS : POLL_MS * 3)
            return () => clearInterval(timer)
          }, [session, threads, linked, loadThreads])

          const refresh = useCallback(async () => {
            const r = await getJson('/folders')
            if (!alive.current) return
            if (r.ok && Array.isArray(r.folders)) { setFolders(r.folders); setError('') } else { setFolders((f) => f || []); setError(errorText(r)) }
          }, [])
          useEffect(() => { alive.current = true; refresh(); return () => { alive.current = false } }, [refresh])

          // The editor's calls: only the iframe this page opened is answered, and only with the token this page minted for it.
          useEffect(() => {
            const onMessage = (e) => {
              const s = live.current
              if (s === null || frame.current === null || e.source !== frame.current.contentWindow) return
              const m = e.data
              if (!plain(m) || m.kyEdit !== 1 || typeof m.id !== 'number') return
              const ctx = {
                token: s.token, folderId: s.id, name: s.name, dir: s.dir, lang: lang(),
                call: (body) => postJson('/api', body),
                upload: (filename, bytes) => postBytes('/upload?token=' + encodeURIComponent(s.token) + '&filename=' + encodeURIComponent(filename), bytes),
                ask,
                comments: hooks.current,
                voice: pageVoice,
              }
              handleBridge(m, ctx).then((reply) => { try { e.source.postMessage({ kyEdit: 1, id: m.id, reply }, '*') } catch (x) { /* the page is gone */ } })
            }
            window.addEventListener('message', onMessage)
            return () => window.removeEventListener('message', onMessage)
          }, [])

          const add = async () => {
            if (busy || path.trim() === '') return
            setBusy(true)
            const r = await postJson('/folders/add', { path: path.trim() })
            if (!alive.current) return
            setBusy(false)
            if (!r.ok) { setError(errorText(r)); return }
            setPath(''); setError('')
            await refresh()
          }
          const remove = async (f) => {
            setConfirm('')
            const r = await postJson('/folders/remove', { id: f.id })
            if (!alive.current) return
            if (!r.ok) setError(errorText(r))
            await refresh()
          }
          const open = async (f, file) => {
            setBusy(true)
            const r = await postJson('/open', { id: f.id, file: file || undefined, lang: lang() })
            if (!alive.current) return
            setBusy(false)
            if (!r.ok) { setError(errorText(r)); return }
            setError('')
            if (live.current === null || live.current.id !== f.id) { setThreads([]); setLinked(null); setCmode(false); setFocus('') }
            if (live.current === null || live.current.id !== f.id) { setVersions([]); setSeen(0) }
            setSession({ id: f.id, name: r.name || f.name, dir: f.dir, token: r.token, page: r.page, pages: Array.isArray(r.pages) ? r.pages : [r.page], url: r.url, version: null })
            loadThreads(f.id)
            return true
          }
          // The card of the comments sent to Kaby asked for a folder: open it once the list is there.
          const takeOpen = useCallback(async () => {
            const want = pendingOpen.value
            if (want === null || !plain(want) || typeof want.folderId !== 'string') return
            pendingOpen.value = null
            await open({ id: want.folderId, name: want.name || want.folderId, dir: want.dir || '' }, want.page)
          }, [])
          useEffect(() => { takeOpen(); pendingOpen.listeners.add(takeOpen); return () => { pendingOpen.listeners.delete(takeOpen) } }, [takeOpen])

          const act = async (path, body) => {
            const s0 = live.current
            if (s0 === null) return { ok: false }
            const r = await postJson(path, Object.assign({ folder: s0.id }, body))
            if (!alive.current) return r
            if (!r.ok) setNote(commentError(r)); else setNote('')
            await loadThreads(s0.id)
            return r
          }
          const sendDrafts = async () => {
            if (sending) return
            setSending(true)
            const r = await act('/comments/send', {})
            if (alive.current) { setSending(false); if (r.ok) setNote(kt('Envoyé à Kaby : ses réponses arrivent ici, à côté de chaque commentaire.', 'Sent to Kaby: her answers arrive here, beside each comment.')) }
          }
          const toggleMode = () => { const v = !cmode; setCmode(v); push({ type: 'comment-mode', on: v }) }
          const latest = versions.length ? versions[versions.length - 1].n : 0
          /** The frame on a version (read-only), or on the live page when `n` is the latest or null. */
          const showVersion = async (n) => {
            const s0 = live.current
            if (s0 === null) return
            if (n === null || n === latest) {
              setSeen(latest)
              const okOpen = await open({ id: s0.id, name: s0.name, dir: s0.dir }, s0.page)
              return okOpen
            }
            const r = await postJson('/versions/open', { folder: s0.id, n, page: s0.page, lang: lang() })
            if (!alive.current) return
            if (!r.ok) { setNote(commentError(r)); return }
            setCmode(false)
            setSession(Object.assign({}, s0, { token: r.token, url: r.url, page: r.page, pages: Array.isArray(r.pages) ? r.pages : s0.pages, version: r.version }))
          }
          /** « See the changes » of version `n`: its page in the frame, the elements it changed outlined. */
          const showDiff = async (n) => {
            const s0 = live.current
            if (s0 === null || !n) return
            const r = await getJson('/versions/diff?folder=' + encodeURIComponent(s0.id) + '&n=' + n + '&page=' + encodeURIComponent(s0.page))
            if (!alive.current) return
            if (!r.ok) { setNote(commentError(r)); return }
            if (r.first) { setNote(kt('La v' + n + ' est la première version : rien à comparer.', 'v' + n + ' is the first version: nothing to compare.')); return }
            setNote(r.changed.length === 0 && r.removed === 0 ? kt('Aucun élément de cette page n’a changé entre la v' + r.from + ' et la v' + n + '.', 'No element of this page changed between v' + r.from + ' and v' + n + '.')
              : kt(r.changed.length + ' élément(s) changé(s) ou ajouté(s) en v' + n + ' (en vert)' + (r.removed ? ', ' + r.removed + ' retiré(s)' : '') + '.', r.changed.length + ' element(s) changed or added in v' + n + ' (in green)' + (r.removed ? ', ' + r.removed + ' removed' : '') + '.'))
            // Kept a few seconds as well: the frame may be reloading (« See the changes » of the banner reopens the live page first).
            pendingDiff.current = { ids: r.changed, at: Date.now() }
            if ((s0.version || latest) === n) push({ type: 'diff', ids: r.changed }); else await showVersion(n)
          }
          const restore = async (n) => {
            const s0 = live.current
            if (s0 === null) return
            const r = await postJson('/versions/restore', { folder: s0.id, n })
            if (!alive.current) return
            if (!r.ok) { setNote(commentError(r)); return }
            setNote(kt('La v' + n + ' est revenue : c’est la v' + r.n + '. Rien n’a été effacé.', 'v' + n + ' is back: it is v' + r.n + '. Nothing was deleted.'))
            await loadThreads(s0.id)
            setSeen(r.n)
            await open({ id: s0.id, name: s0.name, dir: s0.dir }, s0.page)
          }

          const title = h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-headcol' }, h('div', { className: 'kb6-titlerow kbmq-titlerow' },
            typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null,
            session !== null ? h('button', { type: 'button', className: 'kbmq-ib', 'data-kb': 'maquettes-back', title: kt('Retour à la liste', 'Back to the list'), 'aria-label': kt('Retour à la liste', 'Back to the list'), onClick: () => { setSession(null); refresh() } }, h(Icon, { d: ICON.back, size: 18 })) : null,
            h('h1', { className: 'kb6-title' }, session !== null ? session.name : kt('Maquettes', 'Mockups')),
            session === null ? help() : null)),
          session === null && typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'maquettes', title: kt('Maquettes', 'Mockups') }) : null)

          if (session !== null) {
            return h('div', { className: 'kbmq kbmq-edit', 'data-kb': 'maquettes-page', 'data-screen': 'edit' },
              h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS),
              title,
              session.pages.length > 1 ? h('div', { className: 'kbmq-pages', role: 'tablist', 'data-kb': 'maquettes-pages' }, session.pages.map((p) => h('button', { key: p, type: 'button', role: 'tab', 'aria-selected': p === session.page, className: 'kbmq-tab', 'data-page': p, onClick: () => { if (p !== session.page) open({ id: session.id, name: session.name, dir: session.dir }, p) } }, p))) : null,
              error !== '' ? h('div', { className: 'kbmq-banner', role: 'alert', 'data-kb': 'maquettes-error' }, error) : null,
              h('div', { className: 'kbmq-split' },
                h('iframe', { key: session.token, ref: frame, className: 'kbmq-frame', 'data-kb': 'maquettes-frame', src: session.url, sandbox: SANDBOX, title: kt('Maquette : ', 'Mockup: ') + session.name + ' — ' + session.page }),
                h(Rail, { threads, linked, cmode, focus, sending, note, toggleMode, sendDrafts, act, setFocus: (id) => { setFocus(id); push({ type: 'comment-focus', id }) }, folder: session.id, onMove: (id) => push({ type: 'move-pin', id }),
                  versions, viewing: session.version || null, latest, seen, showVersion, showDiff, restore })))
          }

          const body = folders === null
            ? h('p', { className: 'kbmq-muted', 'data-kb': 'maquettes-loading' }, kt('Chargement…', 'Loading…'))
            : folders.length === 0
              ? h('div', { className: 'kbmq-empty', 'data-kb': 'maquettes-empty' },
                h('h2', null, kt('Aucune maquette pour l’instant', 'No mockup yet')),
                h('p', null, kt('Une maquette est un dossier de pages .html : un écran dessiné par toi ou par Kaby. Ajoute son dossier ci-dessus, puis clique sur un texte ou sur un bloc pour le changer.', 'A mockup is a folder of .html pages: a screen drawn by you or by Kaby. Add its folder above, then click a text or a block to change it.')))
              : h('div', { className: 'kbmq-grid', 'data-kb': 'maquettes-list' }, folders.map((f) => h('div', { key: f.id, className: 'kbmq-card', 'data-kb': 'maquettes-folder', 'data-id': f.id },
                h('div', { className: 'kbmq-cardhead' }, h('span', { className: 'kbmq-tile' }, h(Icon, { d: ICON.folder, size: 18 })), h('div', { className: 'kbmq-name' }, h('b', null, f.name), h('span', { className: 'kbmq-muted kbmq-path', title: f.dir }, f.dir))),
                f.missing
                  ? h('p', { className: 'kbmq-muted' }, kt('Ce dossier ne contient plus de page .html (déplacé ou supprimé ?).', 'This folder no longer holds a .html page (moved or deleted?).'))
                  : h('p', { className: 'kbmq-muted' }, f.pages.length + ' ' + (f.pages.length === 1 ? kt('page', 'page') : kt('pages', 'pages')) + ' · ' + f.pages.slice(0, 3).join(', ') + (f.pages.length > 3 ? '…' : '')),
                h('div', { className: 'kbmq-actions' },
                  h('button', { type: 'button', className: 'kbmq-btn primary', 'data-act': 'open', disabled: busy || f.missing, onClick: () => open(f) }, h(Icon, { d: ICON.pen, size: 15 }), kt('Ouvrir', 'Open')),
                  confirm === f.id
                    ? h('span', { className: 'kbmq-confirm', role: 'group' }, h('span', null, kt('Retirer de la liste ? Les fichiers restent.', 'Remove from the list? The files stay.')), h('button', { type: 'button', className: 'kbmq-btn danger sm', 'data-act': 'remove-yes', onClick: () => remove(f) }, kt('Retirer', 'Remove')), h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'remove-no', onClick: () => setConfirm('') }, kt('Garder', 'Keep')))
                    : h('button', { type: 'button', className: 'kbmq-ib', 'data-act': 'remove', title: kt('Retirer de la liste', 'Remove from the list'), 'aria-label': kt('Retirer de la liste', 'Remove from the list'), onClick: () => setConfirm(f.id) }, h(Icon, { d: ICON.trash, size: 16 }))))))

          return h('div', { className: 'kbmq', 'data-kb': 'maquettes-page', 'data-screen': 'list' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS),
            title,
            h('form', { className: 'kbmq-add', 'data-kb': 'maquettes-add', onSubmit: (e) => { e.preventDefault(); add() } },
              h('input', { className: 'kbmq-input', 'data-kb': 'maquettes-path', value: path, spellCheck: false, autoComplete: 'off', placeholder: kt('Chemin complet du dossier, ex. ~/Documents/ma-maquette', 'Full path of the folder, e.g. ~/Documents/my-mockup'), 'aria-label': kt('Chemin du dossier de la maquette', 'Path of the mockup’s folder'), onChange: (e) => setPath(e.target.value) }),
              h('button', { type: 'submit', className: 'kbmq-btn primary', 'data-act': 'add', disabled: busy || path.trim() === '' }, h(Icon, { d: ICON.plus, size: 15 }), kt('Ajouter', 'Add'))),
            error !== '' ? h('div', { className: 'kbmq-banner', role: 'alert', 'data-kb': 'maquettes-error' }, error) : null,
            body)
        }
        return Page
      }

      // ── styles: DSH's tokens only ─────────────────────────────────────────────────────────────────────
      const CSS = `
        .kbmq{display:flex;flex-direction:column;gap:14px;min-width:0;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
        .kbmq *{box-sizing:border-box}
        .kbmq button,.kbmq input,.kbmq textarea{font:inherit}
        .kbmq :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
        .kbmq-edit{height:calc(100vh - 120px);min-height:420px}
        .kbmq-titlerow{display:flex;align-items:center;gap:8px}
        .kbmq-muted{color:var(--dsw-alias-label-tertiary)}
        .kbmq-path{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .kbmq-add{display:flex;gap:8px;flex-wrap:wrap}
        .kbmq-input{flex:1 1 280px;min-width:0;height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary)}
        .kbmq-btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 14px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font-weight:550;cursor:pointer;transition:background .15s,transform .14s}
        .kbmq-btn:hover{background:var(--dsw-alias-bg-layer-2)}
        .kbmq-btn:active{transform:scale(.97)}
        .kbmq-btn.sm{height:30px;padding:0 11px;font-size:12px}
        .kbmq-btn.primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary-foreground);font-weight:650}
        .kbmq-btn.primary:hover{filter:brightness(.96)}
        .kbmq-btn.danger{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent)}
        .kbmq-btn[disabled]{opacity:.5;cursor:not-allowed}
        .kbmq-ib{display:inline-grid;place-items:center;width:32px;height:32px;flex:none;border-radius:50%;border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:background .15s,color .15s}
        .kbmq-ib:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
        .kbmq-banner{padding:10px 14px;border-radius:10px;border:1px solid var(--dsw-alias-state-warn-primary);background:var(--dsw-alias-bg-layer-1,transparent)}
        .kbmq-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
        .kbmq-card{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent);min-width:0}
        .kbmq-cardhead{display:flex;align-items:center;gap:10px;min-width:0}
        .kbmq-name{display:flex;flex-direction:column;min-width:0}
        .kbmq-tile{display:inline-grid;place-items:center;width:34px;height:34px;flex:none;border-radius:10px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
        .kbmq-card p{margin:0}
        .kbmq-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:2px}
        .kbmq-confirm{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary)}
        .kbmq-empty{padding:28px 8px;max-width:560px}
        .kbmq-empty h2{margin:0 0 6px;font-size:16px}
        .kbmq-empty p{margin:0;color:var(--dsw-alias-label-secondary)}
        .kbmq-pages{display:flex;gap:6px;flex-wrap:wrap}
        .kbmq-tab{height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
        .kbmq-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
        .kbmq-tab[aria-selected="true"]{background:var(--dsw-alias-label-primary);border-color:transparent;color:var(--dsw-alias-bg-layer-1,#fff)}
        .kbmq-frame{flex:1 1 auto;min-height:0;width:100%;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:#fff}
        .kbmq-split{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:12px;flex:1 1 auto;min-height:0}
        .kbmq-split .kbmq-frame{height:100%}
        .kbmq-rail{display:flex;flex-direction:column;gap:10px;min-height:0;overflow-y:auto;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1,transparent)}
        .kbmq-railhead{display:flex;align-items:center;justify-content:space-between;gap:8px}
        .kbmq-railhead h2{margin:0;font-size:14px}
        .kbmq-note{margin:0;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:12px}
        .kbmq-group{display:flex;flex-direction:column;gap:8px}
        .kbmq-done summary{cursor:pointer;color:var(--dsw-alias-label-tertiary);font-size:12px}
        .kbmq-thread{position:relative;display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-primary,var(--dsw-alias-bg-layer-1,transparent));cursor:pointer}
        .kbmq-thread:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent)}
        .kbmq-thread.focused{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}
        .kbmq-thread.done{opacity:.65}
        .kbmq-thead{display:flex;align-items:center;gap:7px;min-width:0}
        .kbmq-pin{flex:none;display:grid;place-items:center;width:18px;height:18px;padding:0;border-radius:9px 9px 9px 2px;border:none;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:10px;font-weight:700;cursor:pointer}
        .kbmq-pin.s-draft{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
        .kbmq-pin.s-applied,.kbmq-pin.s-resolved{background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-base)}.kbmq-pin.s-question{background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-bg-base)}.kbmq-pin.s-declined,.kbmq-pin.s-lost{background:var(--dsw-alias-label-tertiary);color:#fff}
        .kbmq-tlabel{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-chip{flex:none;display:inline-flex;align-items:center;padding:1px 6px;border-radius:5px;font-size:10px;font-weight:700;letter-spacing:.03em;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);white-space:nowrap}
        .kbmq-chip.s-question{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent);color:var(--dsw-alias-state-warn-primary)}.kbmq-chip.s-lost,.kbmq-chip.s-declined{color:var(--dsw-alias-label-tertiary)}
        .kbmq-tacts2{position:relative;display:flex;gap:1px;flex:none}
        .kbmq-ib2{position:relative;flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
        .kbmq-ib2:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
        .kbmq-ib2.ok:hover{color:var(--dsw-alias-state-success-primary)}
        .kbmq-ib2.rec{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 15%,transparent);color:var(--dsw-alias-state-error-primary)}
        .kbmq-ib2[disabled]{opacity:.4;cursor:default}
        .kbmq [data-tip]:hover::after{content:attr(data-tip);position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);white-space:nowrap;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-size:11px;font-weight:550;padding:3px 7px;border-radius:6px;z-index:60;pointer-events:none}
        .kbmq [data-tip]{position:relative}
        .kbmq-tmenu{position:absolute;right:0;top:28px;z-index:5;min-width:210px;padding:6px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-shadow:0 12px 32px var(--dsw-alias-bg-mask-1);cursor:default}
        .kbmq-mi2{display:flex;align-items:center;gap:11px;width:100%;height:34px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;white-space:nowrap;cursor:pointer}
        .kbmq-mi2:hover:not([disabled]){background:var(--dsw-alias-bg-layer-3)}
        .kbmq-mi2 svg{flex:none;color:var(--dsw-alias-label-secondary)}
        .kbmq-mi2.danger,.kbmq-mi2.danger svg{color:var(--dsw-alias-state-error-primary)}
        .kbmq-mi2[disabled]{opacity:.5;cursor:default}
        .kbmq-mi2 em{margin-left:auto;font-style:normal;font-size:11px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-r{margin-left:auto;display:flex;color:var(--dsw-alias-label-tertiary)}
        .kbmq-msgs{display:flex;flex-direction:column;gap:8px}
        .kbmq-msg2{display:grid;grid-template-columns:18px minmax(0,1fr);gap:7px}
        .kbmq-av{flex:none;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-size:10px;font-weight:700}
        .kbmq-av.k{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}.kbmq-av.t{background:var(--dsw-alias-state-info-primary);color:#fff}
        .kbmq-tx{min-width:0;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere;white-space:pre-wrap}
        .kbmq-tx small{display:block;font-size:10.5px;color:var(--dsw-alias-label-tertiary);margin-bottom:1px;white-space:normal}
        .kbmq-tx small b{color:var(--dsw-alias-label-secondary);font-weight:600}
        .kbmq-voice{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);margin-top:2px}
        .kbmq-play{flex:none;display:grid;place-items:center;width:24px;height:24px;padding:0;border:0;border-radius:50%;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);cursor:pointer}
        .kbmq-play.off{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-tertiary);cursor:default}
        .kbmq-wf{display:flex;align-items:center;gap:2px;height:20px;flex:1;min-width:0;overflow:hidden}
        .kbmq-wf b{width:3px;flex:none;border-radius:2px;background:var(--dsw-alias-label-tertiary)}
        .kbmq-voice small{margin:0;display:inline;color:var(--dsw-alias-label-tertiary);font-size:11px}
        .kbmq-voice-tr{font-size:12px;color:var(--dsw-alias-label-tertiary);font-style:italic;margin-top:4px}
        .kbmq-live2{display:flex;align-items:center;gap:8px;margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
        .kbmq-typing{display:inline-flex;gap:4px;align-items:center}
        .kbmq-typing i{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.25;animation:kbmqbl 1s infinite}
        .kbmq-typing i:nth-child(2){animation-delay:.15s}.kbmq-typing i:nth-child(3){animation-delay:.3s}
        @keyframes kbmqbl{50%{opacity:1}}
        .kbmq-apl{display:flex;align-items:center;gap:6px;margin:0;font-size:11.5px;color:var(--dsw-alias-state-success-primary)}
        .kbmq-apl .kbmq-link{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:11.5px}
        .kbmq-rep2{display:flex;align-items:center;gap:6px;margin-top:2px}
        .kbmq-in2{flex:1;min-width:0;height:28px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none}
        .kbmq-in2:focus{border-color:var(--dsw-alias-state-info-primary)}
        .kbmq-send2{flex:none;display:grid;place-items:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);cursor:pointer}
        .kbmq-send2[disabled]{opacity:.35;cursor:default}
        .kbmq-recbar{flex:1;display:flex;align-items:center;gap:8px;min-height:28px;font-size:12.5px;color:var(--dsw-alias-state-error-primary)}
        .kbmq-recbar>i{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-error-primary);animation:kbmqbl 1s infinite}
        .kbmq-recbar .kbmq-btn{margin-left:auto}
        @media (prefers-reduced-motion:reduce){.kbmq-typing i,.kbmq-recbar>i{animation:none;opacity:.7}}
        .kbmq-send{width:100%}
        .kbmq-versions{display:flex;flex-direction:column;gap:6px}
        .kbmq-vrow{display:flex;gap:6px;align-items:center}
        .kbmq-select{flex:1 1 auto;min-width:0;height:30px;padding:0 8px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px}
        .kbmq-link{border:none;background:none;padding:0;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;font-weight:550;cursor:pointer;text-decoration:underline}
        .kbmq-fresh{border:1px solid var(--dsw-alias-state-success-primary)}
        @media (max-width:860px){.kbmq-split{grid-template-columns:1fr;grid-template-rows:minmax(320px,1fr) auto}}
        @media (prefers-reduced-motion:reduce){.kbmq-btn,.kbmq-ib{transition:none}}
      `


      // ── in the chat: the comments the host sent, as one card ─────────────────────────────────────────────────────────
      // The host writes `[[kb-maq-comments folder=… version=vN ids=…]]`, a framing line, then one block per comment (comments-lib.mjs `compose`).
      // The rule claims the whole message so the chat shows a card and no machine line; a message without the marker keeps its plain rendering.
      const MAQ_RE = /^\[\[kb-maq-comments\s+([^\]]*)\]\][ \t]*\r?\n?/
      const parseComments = (text) => {
        const raw = String(text)
        const m = MAQ_RE.exec(raw)
        if (m === null) return null
        const attrs = {}
        for (const p of m[1].matchAll(/([a-z-]+)="([^"]*)"/g)) attrs[p[1]] = p[2]
        if (!attrs.folder) return null
        const rest = raw.slice(m[0].length).split('\n')
        const name = (/« (.*?) »/.exec(rest[0] || '') || [])[1] || ''
        const items = []
        for (let i = 1; i < rest.length; i++) {
          const head = /^(\d+)\. \[([^\]]+)\] (.*)$/.exec(rest[i])
          if (head === null) continue
          let body = ''
          for (let j = i + 1; j < rest.length && rest[j].startsWith('   '); j++) if (!/^ {3}(You answered|The user wrote): /.test(rest[j])) body += (body ? '\n' : '') + rest[j].slice(3)
          const where = (/(?:^|· )((?:page [^·]+))/.exec(head[3]) || [])[1] || ''
          const label = head[3].split(' · ').filter((x) => !/^(page |selector |text « |the whole file$)/.test(x))[0] || ''
          items.push({ id: head[2], label, page: where.replace(/^page /, '').trim(), text: body })
        }
        return { folder: attrs.folder, version: String(attrs.version || ''), name, items }
      }
      const commentsRule = {
        id: 'kb-maq',
        order: 1,
        match (text, from) {
          if (from !== 0) return undefined
          const data = parseComments(text)
          if (data === null || data.items.length === 0) return undefined
          return { id: 'kb-maq', start: 0, end: String(text).length, data }
        },
      }
      const buildChat = (React) => {
        const h = React.createElement
        const SentCard = (props) => {
          const node = props !== null && props !== undefined ? props.node : null
          const data = node !== null && node !== undefined && plain(node.data) ? node.data : null
          if (data === null) return null
          const n = data.items.length
          // Comments on a whole file (a PDF, a picture…): no mockup to open, no version; its answers come back in the preview's Comment panel.
          const isFile = /^[fs]-[0-9a-f]{12}$/.test(String(data.folder || ''))
          const title = n === 1 ? kt('1 commentaire envoyé à Kaby', '1 comment sent to Kaby') : kt(n + ' commentaires envoyés à Kaby', n + ' comments sent to Kaby')
          if (props.ellipsis === true || props.interactive === false) return h('span', { className: 'kbmq-chat-inline', 'data-kb': 'maquettes-chat-inline' }, title + (data.name ? ' · ' + data.name : ''))
          return h('div', { className: 'kbmq-chat', 'data-kb': 'maquettes-chat-sent', 'data-folder': data.folder },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CHAT_CSS),
            h('div', { className: 'kbmq-chat-top' }, h('b', null, title), h('span', null, isFile ? (data.name ? '« ' + data.name + ' »' : '') : (data.name ? '« ' + data.name + ' » · ' : '') + data.version)),
            h('ol', { className: 'kbmq-chat-list' }, data.items.slice(0, 12).map((it) => h('li', { key: it.id }, h('span', { className: 'kbmq-chat-pin' }, it.id.replace(/^c/, '')), h('span', null, it.label ? h('i', null, it.label + ' — ') : null, it.text.length > 160 ? it.text.slice(0, 160) + '…' : it.text)))),
            isFile ? null : h('button', { type: 'button', className: 'kbmq-chat-btn', 'data-act': 'open-mockup', onClick: () => openFromChat({ folderId: data.folder, page: data.items[0] && data.items[0].page ? data.items[0].page : undefined }) }, kt('Ouvrir la maquette', 'Open the mockup')))
        }
        return { SentCard }
      }
      const CHAT_CSS = `
        .kbmq-chat{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45;max-width:560px}
        .kbmq-chat-top{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}.kbmq-chat-top span{color:var(--dsw-alias-label-tertiary);font-size:12px}
        .kbmq-chat-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:5px}
        .kbmq-chat-list li{display:flex;gap:8px;align-items:flex-start;overflow-wrap:anywhere}.kbmq-chat-list i{font-style:normal;color:var(--dsw-alias-label-secondary)}
        .kbmq-chat-pin{flex:none;display:inline-grid;place-items:center;width:20px;height:20px;border-radius:10px 10px 10px 3px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:11px;font-weight:650}
        .kbmq-chat-btn{align-self:flex-start;height:30px;padding:0 12px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-weight:550;cursor:pointer}
        .kbmq-chat-btn:hover{background:var(--dsw-alias-bg-layer-2)}
        .kbmq-chat-inline{color:var(--dsw-alias-label-secondary)}
      `

      // ── DSH's file preview, in a chat (the right-hand pane) ─────────────────────────────────────────────────────────────
      // Three actions in the preview's header, for every file it shows, like the header of an artifact: « Edit ▾ », « Comment ▾ », « Share ».
      // They sit in the slot `sidebar.right.tab.document.actions` (props: `absolutePath`, and `sessionId` as the slot is session-scoped) and, for
      // the files Kybernos Office shows in its own tab, in that tab's header (`window.__KB_FILE_BAR__`). An HTML page is drawn by our own renderer
      // (`documentPreviews`, ranked above DSH's): the page in the same sandbox as the Maquettes page, the editor in it driven by the bar.
      // Nothing is written until the person clicks « Comment » or « Edit » (the consent): then the page's folder, or the file, is linked to that chat.
      const PREVIEW_ID = '@local/kybernos-maquettes/page'
      const DOC_SLOT = 'sidebar.right.tab.document'
      const ACTIONS_SLOT = 'sidebar.right.tab.document.actions'
      /** How long a public link lives, in seconds (the server takes 1 h to 90 days). One place to change it. */
      const SHARE_TTL_S = 7 * 24 * 3600
      const baseOf = (p) => String(p || '').split(/[\\/]/).pop()
      const isPagePath = (p) => /\.html?$/i.test(baseOf(p)) && !/\.deck\.html$/i.test(baseOf(p))

      // One shared state per (chat, file): the bar and the frame below it read and change the same one.
      const previews = {
        map: new Map(),
        entry (sid, path) {
          const k = String(sid) + '\n' + String(path)
          if (!this.map.has(k)) {
            this.map.set(k, { sid: String(sid || ''), path: String(path || ''), listeners: new Set(), push: null, reopen: null, st: { loaded: false, attached: false, kind: isPagePath(path) ? 'page' : 'file', id: null, here: false, threads: [], cmode: false, edit: false, note: '', panel: 0, focus: '', rail: false, open: '', filter: 'open', moving: null, live: '', seenAt: 0, access: 'me', link: '', shareView: 'main', docked: false, invitees: [], resourceId: '' } })
          }
          return this.map.get(k)
        },
        set (e, patch) { e.st = Object.assign({}, e.st, patch); for (const fn of Array.from(e.listeners)) { try { fn(e.st) } catch (x) { /* one bad listener */ } } },
      }
      const refreshPreview = async (e) => {
        if (e.sid === '' || e.path === '') return null
        const r = await getJson('/preview/state?sessionId=' + encodeURIComponent(e.sid) + '&path=' + encodeURIComponent(e.path))
        if (!r.ok) { previews.set(e, { loaded: true }); return r }
        previews.set(e, { loaded: true, attached: r.attached === true, kind: r.kind || e.st.kind, id: r.attached ? r.id : null, here: r.here === true, threads: Array.isArray(r.threads) ? r.threads : [] })
        if (e.push && e.st.kind === 'page') e.push({ type: 'comments', threads: e.st.threads })
        return r
      }
      /** The consent click: the page's folder (or the file) linked to this chat. A page's frame opens again, now with the editor. */
      const attachPreview = async (e) => {
        const r = await postJson('/preview/attach', { sessionId: e.sid, path: e.path })
        if (!r.ok) { previews.set(e, { note: commentError(r) }); return r }
        previews.set(e, { note: '', attached: true, here: true, kind: r.kind, id: r.id })
        await refreshPreview(e)
        if (r.kind === 'page' && typeof e.reopen === 'function') await e.reopen()
        return r
      }
      const actPreview = async (e, path, body) => {
        const r = await postJson(path, Object.assign({ folder: e.st.id }, body))
        previews.set(e, { note: r.ok ? '' : commentError(r) })
        await refreshPreview(e)
        return r
      }

      /**
       * « Share »: the file goes to the person's Kybernos Cloud account (POST /kybernos-cloud/artifacts/push), then a public link is turned on for
       * SHARE_TTL_S (POST /kybernos-cloud/shares/set). Only after the confirmation in the panel. `ack` is the person's « share anyway » after the
       * server said the file looks like it holds a key. Answers `{ ok, link }` or `{ ok: false, error, kinds? }`.
       */
      /** One call to a route of the Kybernos Cloud plugin of this same DSH (`/kybernos-cloud/…`): its JSON, or `{ ok: false, error: 'network' }`. */
      const cloud = async (route, init) => {
        try {
          const res = await fetch(route, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, init))
          let data = null
          try { data = await res.json() } catch (e) { data = null }
          return plain(data) ? data : { ok: false, error: 'network' }
        } catch (e) { return { ok: false, error: 'network' } }
      }
      const shareFile = async (path, sessionId, ack, who) => {
        const bytes = await postJson('/preview/share-bytes', { path })
        if (!bytes.ok) return { ok: false, error: bytes.error || 'refused', why: bytes.why }
        const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const pushed = await cloud('/kybernos-cloud/artifacts/push', json({ content_b64: bytes.b64, filename: bytes.name, title: bytes.name, mime: bytes.mime, session_id: sessionId || '' }))
        if (pushed.connected === false) return { ok: false, error: 'not-connected' }
        const id = pushed.ok && plain(pushed.artifact) && typeof pushed.artifact.id === 'string' ? pushed.artifact.id : null
        if (id === null) return { ok: false, error: pushed.error || 'push-refused' }
        const invited = plain(who) && who.audience === 'invited'
        const body = { resource_type: 'artifact', resource_id: id, audience: invited ? 'invited' : 'link', expires_in: String(SHARE_TTL_S), language: lang() === 'fr' ? 'fr' : 'en' }
        if (invited) body.invitees = Array.isArray(who.invitees) ? who.invitees : []
        if (ack === true) body.acknowledge_secrets = true
        const set = await cloud('/kybernos-cloud/shares/set', json(body))
        if (!set.ok) return { ok: false, error: set.error || 'share-refused', kinds: Array.isArray(set.kinds) ? set.kinds : [] }
        const slug = plain(set.share) && typeof set.share.slug === 'string' ? set.share.slug : null
        if (slug === null) return { ok: false, error: 'share-refused' }
        const server = await cloud('/kybernos-cloud/server', { method: 'GET' })
        const web = plain(server.server) && typeof server.server.web === 'string' && server.server.web !== '' ? server.server.web : 'https://server.kybernos.app'
        const invitees = plain(set.share) && Array.isArray(set.share.invitees) ? set.share.invitees.filter((v) => typeof v === 'string') : []
        return { ok: true, link: web.replace(/\/+$/, '') + '/s/' + slug, days: Math.round(SHARE_TTL_S / 86400), warnings: Array.isArray(set.warnings) ? set.warnings : [], resourceId: id, audience: invited ? 'invited' : 'link', invitees, notMailed: Array.isArray(set.not_mailed) ? set.not_mailed : [] }
      }
      /** The addresses of a comma, semicolon or space separated text: each once, lower-cased; `bad` holds what is not an address. */
      const emailsOf = (text) => {
        const ok = []
        const bad = []
        for (const w of String(text || '').split(/[\s,;]+/)) {
          const e = w.trim().toLowerCase()
          if (e === '') continue
          if (/^[^\s@<>",;]{1,64}@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(e)) { if (!ok.includes(e)) ok.push(e) } else bad.push(w)
        }
        return { ok, bad }
      }
      /**
       * Whether the person's Kybernos Cloud server can share with invited people (it answers `GET /v1/shares/comments`): `yes`, `no` (an older
       * server: « invite » stays « soon »), or `signed-out`. Asked once per window.
       */
      let shareCap = null
      const shareCapability = async () => {
        if (shareCap !== null) return shareCap
        try {
          const j = await cloud('/kybernos-cloud/shares/comments?resource_type=artifact&resource_id=probe', { method: 'GET' })
          shareCap = plain(j) && j.ok === true ? 'yes' : plain(j) && j.connected === false ? 'signed-out' : 'no'
        } catch (e) { shareCap = 'no' }
        if (shareCap === 'signed-out') { const v = shareCap; shareCap = null; return v }
        return shareCap
      }
      /** The comments the invited people left on a shared file (its Kybernos Cloud artifact id), oldest first; [] when none or unreadable. */
      const guestComments = async (resourceId) => {
        if (!resourceId) return []
        try {
          const j = await cloud('/kybernos-cloud/shares/comments?resource_type=artifact&resource_id=' + encodeURIComponent(resourceId), { method: 'GET' })
          return plain(j) && j.ok === true && Array.isArray(j.comments) ? j.comments.filter(plain) : []
        } catch (e) { return [] }
      }
      const shareError = (r) => {
        const known = {
          'not-connected': kt('Connecte-toi d’abord à ton compte Kybernos Cloud.', 'Sign in to your Kybernos Cloud account first.'),
          'too-big': kt('Ce fichier dépasse 3 Mo : il ne peut pas être partagé par lien.', 'This file is larger than 3 MB: it cannot be shared by link.'),
          'secret-place': kt('Ce fichier est rangé là où vivent tes clés et mots de passe : il n’est pas partagé.', 'This file sits where your keys and passwords live: it is not shared.'),
          share_has_secrets: kt('Ce fichier semble contenir une clé ou un mot de passe.', 'This file seems to hold a key or a password.'),
          not_on_this_server: kt('Ton serveur ne sait pas encore partager un fichier.', 'Your server cannot share a file yet.'),
          network: kt('Le serveur ne répond pas. Réessaie dans un instant.', 'The server does not answer. Try again in a moment.'),
        }
        return known[r && r.error] || (typeof (r && r.why) === 'string' && r.why !== '' ? r.why : kt('Le partage n’a pas marché.', 'Sharing did not work.'))
      }

      /** DSH's workspace service (`uiWorkspace`), to open a chat: « ⋯ › Open the chat that made it ». Set when the plugin starts. */
      const uiWs = { value: null }
      /** A page as Markdown, for « Export › Markdown »: headings, paragraphs, lists, links and pictures; the page's scripts never run (DOMParser). */
      const markdownOf = (html) => {
        let doc = null
        try { doc = new DOMParser().parseFromString(String(html || ''), 'text/html') } catch (e) { doc = null }
        if (doc === null || !doc.body) return String(html || '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim() + '\n'
        const inline = (n) => {
          if (n.nodeType === 3) return n.nodeValue.replace(/\s+/g, ' ')
          if (n.nodeType !== 1) return ''
          const t = n.tagName.toLowerCase()
          if (t === 'script' || t === 'style' || t === 'noscript' || t === 'template') return ''
          const inner = Array.from(n.childNodes).map(inline).join('')
          if (t === 'a') { const href = n.getAttribute('href') || ''; return href && !/^javascript:/i.test(href) ? '[' + inner.trim() + '](' + href + ')' : inner }
          if (t === 'img') return '![' + (n.getAttribute('alt') || '') + '](' + (n.getAttribute('src') || '') + ')'
          if (t === 'strong' || t === 'b') return inner.trim() ? '**' + inner.trim() + '**' : ''
          if (t === 'em' || t === 'i') return inner.trim() ? '*' + inner.trim() + '*' : ''
          if (t === 'code') return '`' + inner + '`'
          if (t === 'br') return '\n'
          return inner
        }
        const out = []
        const walk = (n) => {
          if (n.nodeType !== 1) { const x = n.nodeType === 3 ? n.nodeValue.trim() : ''; if (x) out.push(x); return }
          const t = n.tagName.toLowerCase()
          if (t === 'script' || t === 'style' || t === 'noscript' || t === 'template' || t === 'head') return
          const hm = /^h([1-6])$/.exec(t)
          if (hm) { const x = inline(n).trim(); if (x) out.push('#'.repeat(Number(hm[1])) + ' ' + x); return }
          if (t === 'p' || t === 'blockquote' || t === 'figcaption' || t === 'button' || t === 'label') { const x = inline(n).trim(); if (x) out.push((t === 'blockquote' ? '> ' : '') + x); return }
          if (t === 'ul' || t === 'ol') { let k = 0; for (const li of Array.from(n.children)) { if (li.tagName.toLowerCase() !== 'li') continue; k += 1; const x = inline(li).trim(); if (x) out.push((t === 'ol' ? k + '. ' : '- ') + x) } return }
          if (t === 'pre') { out.push('```\n' + n.textContent.replace(/\n+$/, '') + '\n```'); return }
          if (t === 'img') { out.push(inline(n)); return }
          if (t === 'hr') { out.push('---'); return }
          const blocks = Array.from(n.children).some((c) => /^(div|section|article|header|footer|main|nav|aside|p|h[1-6]|ul|ol|pre|blockquote|figure|table|form)$/i.test(c.tagName))
          if (!blocks) { const x = inline(n).trim(); if (x) out.push(x); return }
          for (const c of Array.from(n.childNodes)) walk(c)
        }
        walk(doc.body)
        return out.join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n'
      }

      const buildPreview = (React) => {
        const h = React.createElement
        const { useState, useEffect, useRef } = React
        const { Thread, Ib, I } = buildThreadKit(React)
        const ask = (text) => { try { if (typeof window.__KB_ASK__ === 'function') return window.__KB_ASK__(text) !== false } catch (e) { /* the chat could not open */ } return false }
        const useEntry = (e) => {
          const [, setTick] = useState(0)
          useEffect(() => { const fn = () => setTick((n) => n + 1); e.listeners.add(fn); return () => { e.listeners.delete(fn) } }, [e])
          return e.st
        }
        const Icon = ({ d, size }) => h(I, { d, size: size || 15 })
        const ICON = {
          sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
          bubble: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
          pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
          share: 'M12 15V3M7 8l5-5 5 5M5 14v6h14v-6',
          rail: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM15 4v16',
          chat: 'M4 5h16v11H9l-5 4z',
          open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
          download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
          link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
          copy: 'M9 9h10v10H9zM5 15V5h10',
          folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
          refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
          history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2',
          trash: TICON.trash,
          right: 'M9 6l6 6-6 6',
          back: 'M15 18l-6-6 6-6',
          down: 'M6 9l6 6 6-6',
          lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
          globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
          people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a5 5 0 0 0-5-5',
          code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
          md: 'M4 6h16v12H4zM7 15V9l2.5 3L12 9v6M15 12l2 3 2-3M17 9v6',
          print: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
          check: TICON.check,
          x: TICON.x,
        }
        const editorFor = (name) => { try { const reg = window.__KB_EDITORS__; return reg && typeof reg.forName === 'function' ? reg.forName(name) : null } catch (e) { return null } }
        const workspace = () => (uiWs.value && typeof uiWs.value.openSession === 'function' ? uiWs.value : null)

        /**
         * A panel under a button, fixed to the viewport (the pane's header clips what overflows it). Esc, a click outside or a click in the page
         * of the preview (an iframe: this window loses the focus) closes it; a `persistent` one (the comments panel) stays until it is closed.
         */
        const Pop = ({ anchor, onClose, kb, children, width, persistent, cls }) => {
          const box = useRef(null)
          useEffect(() => {
            if (persistent) return undefined
            const down = (ev) => { const b = box.current; const a = anchor && anchor.current; if (b && !b.contains(ev.target) && !(a && a.contains(ev.target))) onClose() }
            const key = (ev) => { if (ev.key === 'Escape') onClose() }
            const blur = () => { setTimeout(() => { try { const f = document.activeElement; if (f && f.tagName === 'IFRAME') onClose() } catch (e) { /* no document */ } }, 0) }
            try { document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key, true); window.addEventListener('blur', blur) } catch (e) { /* no document */ }
            return () => { try { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', blur) } catch (e) { /* no document */ } }
          }, [persistent])
          let style = { position: 'fixed', top: 48, right: 12, width: width || 340 }
          try {
            const r = anchor && anchor.current ? anchor.current.getBoundingClientRect() : null
            const vw = window.innerWidth || 1024
            const vh = window.innerHeight || 800
            const w = Math.min(width || 340, vw - 16)
            if (r) style = { position: 'fixed', top: Math.round(r.bottom + 6), left: Math.round(Math.max(8, Math.min(r.right - w, vw - w - 8))), width: w, maxHeight: Math.max(240, vh - r.bottom - 18) }
          } catch (e) { /* no layout: the default place */ }
          return h('div', { ref: box, className: 'kbmq kbmq-pop' + (cls ? ' ' + cls : ''), 'data-kb': kb, role: 'dialog', style }, children)
        }

        /** A switch of the bar: lit (green) while its mode is on, a second click turns it off. */
        const Tg = ({ refEl, icon, label, on, onClick, kb, count, dot, title, menu }) => h('button', {
          ref: refEl, type: 'button', className: 'kbmq-tg' + (on ? ' on' : ''), 'data-kb': kb, 'aria-pressed': menu ? undefined : on === true, 'aria-haspopup': menu ? 'dialog' : undefined, 'aria-expanded': menu ? on === true : undefined, title: title || label, onClick,
        }, h(Icon, { d: icon }), label ? h('span', { className: 'kbmq-tg-l' }, label) : null, count ? h('span', { className: 'kbmq-fb-count' }, String(count)) : null, dot ? h('i', { className: 'kbmq-dot', 'aria-label': kt('Nouvelle réponse', 'New answer') }) : null)

        /** The box to write a comment in: Enter sends, Shift+Enter goes to the line, « @ » lists who can answer, the microphone says it aloud. */
        /** `forKaby`: « Send to Kaby » starts ticked (the person pressed « Ask Kaby »). */
        const Composer = ({ onSend, placeholder, kb, people, forKaby = false }) => {
          const [text, setText] = useState('')
          const [kaby, setKaby] = useState(forKaby)
          const [pick, setPick] = useState(0)
          const [rec, setRec] = useState(false)
          const [busy, setBusy] = useState(false)
          const [msg, setMsg] = useState('')
          const list = mentionables(people)
          const hits = mentionQuery(text, list)
          // A person's name is not a recipient: only Kaby and her agents are sent a comment.
          const agentIn = (t) => { const m = mentionIn(t, list.filter((p) => p.g !== 'people')); return m }
          const to = () => agentIn(text) || (kaby ? 'Kaby' : null)
          const chip = kaby && agentIn(text) === null
          const send = async (words, voice) => {
            const t = String(words || '').trim()
            if (t === '' || busy) return
            setBusy(true)
            const r = await onSend({ text: t, to: to(), voice: voice ? { secs: voice.secs } : null, url: voice ? voice.url : '' })
            setBusy(false)
            if (r && r.ok) { setText(''); setMsg('') } else setMsg(commentError(r))
          }
          const choose = (p) => { setText(text.slice(0, text.lastIndexOf('@')) + '@' + p.k + ' '); if (!isPerson(p.k, list)) setKaby(true); setPick(0) }
          const mic = async () => {
            if (rec) { setRec(false); setBusy(true); const v = await recorder.stop(); setBusy(false); if (v.ok) { setText((cur) => (cur.trim() === '' ? v.text : cur.replace(/\s*$/, ' ') + v.text)); setMsg('') } else setMsg(voiceError(v)); return }
            const s = await recorder.start()
            if (s.ok) { setRec(true); setMsg('') } else setMsg(voiceError(s))
          }
          return h('div', { className: 'kbmq-cmp', 'data-kb': kb || 'preview-compose' },
            rec ? h('div', { className: 'kbmq-recbar', 'data-kb': 'compose-rec' }, h('i'), kt('Je t’écoute…', 'Listening…'), h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'rec-stop', onClick: mic }, kt('Terminer la dictée', 'Finish dictating')))
              : h('div', { className: 'kbmq-cmp-row' },
                chip ? h('span', { className: 'kbmq-mchip', 'data-kb': 'compose-chip' }, '@Kaby', h('button', { type: 'button', 'aria-label': kt('Retirer @Kaby', 'Remove @Kaby'), title: kt('Retirer : simple note', 'Remove: a plain note'), onClick: () => setKaby(false) }, '×')) : null,
                h('textarea', {
                  className: 'kbmq-cmp-ta', 'data-kb': 'preview-comment-text', rows: 1, value: text, placeholder: placeholder || kt('Ajouter un commentaire… (@ pour mentionner)', 'Add a comment… (@ to mention)'), 'aria-label': kt('Ton commentaire', 'Your comment'),
                  onChange: (ev) => { setText(ev.target.value); if (agentIn(ev.target.value) !== null) setKaby(true); setPick(0) },
                  onKeyDown: (ev) => {
                    if (hits && hits.length) {
                      if (ev.key === 'ArrowDown') { ev.preventDefault(); setPick((pick + 1) % hits.length); return }
                      if (ev.key === 'ArrowUp') { ev.preventDefault(); setPick((pick + hits.length - 1) % hits.length); return }
                      if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); choose(hits[Math.min(pick, hits.length - 1)]); return }
                    }
                    if (ev.key === 'Backspace' && chip && ev.target.selectionStart === 0 && ev.target.selectionEnd === 0) { setKaby(false); return }
                    if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(text) }
                  },
                }),
                h('button', { type: 'button', className: 'kbmq-send2', 'data-act': 'add', 'aria-label': kt('Envoyer', 'Send'), title: kt('Envoyer (Entrée)', 'Send (Enter)'), disabled: busy || text.trim() === '', onClick: () => send(text) }, h(Icon, { d: TICON.up, size: 14 }))),
            h('div', { className: 'kbmq-cmp-ft' },
              h('label', { title: kt('Coché : Kaby lit et répond. Décoché : simple note, personne n’est prévenu.', 'Ticked: Kaby reads and answers. Unticked: a plain note, nobody is told.') },
                h('input', { type: 'checkbox', 'data-kb': 'compose-kaby', checked: kaby || agentIn(text) !== null, onChange: (ev) => setKaby(ev.target.checked) }), kt('Envoyer à Kaby', 'Send to Kaby')),
              h(Ib, { icon: TICON.mic, tip: rec ? kt('Terminer la dictée', 'Finish dictating') : kt('Dicter (le texte s’écrit, tu relis avant d’envoyer)', 'Dictate (the words are written, you read them before sending)'), act: 'voice', cls: rec ? 'rec' : '', disabled: busy && !rec, onClick: mic })),
            msg !== '' ? h('p', { className: 'kbmq-cmp-msg', role: 'status' }, msg) : null,
            hits && hits.length ? h('div', { className: 'kbmq-mlist', role: 'listbox', 'data-kb': 'mention-list' }, hits.map((p, i) => [
              p.g && (i === 0 || hits[i - 1].g !== p.g) ? h('div', { key: 'g' + i, className: 'kbmq-mgh' }, groupLabel(p.g)) : null,
              h('button', { key: p.k, type: 'button', role: 'option', 'aria-selected': i === pick, className: 'kbmq-mo' + (i === pick ? ' on' : ''), onMouseDown: (ev) => { ev.preventDefault(); choose(p) } },
                h('span', { className: 'kbmq-av' + (p.g === '' ? ' k' : p.g === 'people' ? '' : ' t') }, p.ini), h('span', null, p.k), h('small', null, p.d))])) : null)
        }

        /** The comments panel: beside the page while « Comment » is on; the ✕ hides it (the pins stay, a click on one opens it again). */
        /**
         * What the invited people said on the shared copy of this file (Kybernos Cloud, owner decision 2026-12-18): read when the panel opens and every
         * 30 s while it stays open. « → Kaby » makes it a comment of yours for Kaby, on the whole file, with their name in it.
         */
        const GuestComments = ({ e, st, name }) => {
          const [list, setList] = useState([])
          const [sent, setSent] = useState({})
          useEffect(() => {
            if (!st.resourceId) return undefined
            let live = true
            const read = () => guestComments(st.resourceId).then((c) => { if (live) setList(c) })
            read()
            const t = setInterval(read, 30000)
            return () => { live = false; clearInterval(t) }
          }, [st.resourceId])
          if (list.length === 0) return null
          const toKaby = async (c) => {
            const who = (c.author && (c.author.name || c.author.email)) || kt('Une personne invitée', 'An invited person')
            const r = await postComment(e.st.id, { page: name, anchor: { whole: true }, text: kt('Commentaire de ', 'Comment from ') + who + ' : « ' + c.body + ' »', to: 'Kaby' })
            if (r && r.ok) setSent((m) => Object.assign({}, m, { [c.id]: true }))
            await refreshPreview(e)
          }
          const clock = (at) => { try { const d = new Date(at); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') } catch (x) { return '' } }
          return h('div', { className: 'kbmq-guests', 'data-kb': 'preview-guest-comments' },
            h('div', { className: 'kbmq-mgh' }, kt('Des personnes invitées', 'From invited people') + ' · ' + list.length),
            list.map((c) => h('div', { key: c.id, className: 'kbmq-thread', 'data-kb': 'guest-comment' },
              h('div', { className: 'kbmq-msg2 me' }, h('span', { className: 'kbmq-av' }, String((c.author && (c.author.name || c.author.email)) || '?').charAt(0).toUpperCase()),
                h('div', { className: 'kbmq-tx' }, h('small', null, h('b', null, (c.author && (c.author.name || c.author.email)) || ''), c.created_at ? ' · ' + clock(c.created_at) : ''), h('span', null, c.body))),
              st.attached && st.here ? h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'guest-to-kaby', disabled: sent[c.id] === true, onClick: () => toKaby(c) }, sent[c.id] ? kt('Envoyé à Kaby', 'Sent to Kaby') : kt('→ Envoyer à Kaby', '→ Send to Kaby')) : null)))
        }

        const useTeam = () => {
          const [team, setTeam] = useState([])
          useEffect(() => { let live = true; loadTeamPeople().then((p) => { if (live) setTeam(p) }); return () => { live = false } }, [])
          return team
        }
        const RailHead = ({ title, filter, setFilter, open, done, onClose }) => h('div', { className: 'kbmq-rhead' }, h('strong', null, title),
          h('span', { className: 'kbmq-seg', role: 'group' },
            h('button', { type: 'button', 'aria-pressed': filter !== 'done', 'data-act': 'filter-open', onClick: () => setFilter('open') }, kt('Ouverts', 'Open') + ' ' + open),
            h('button', { type: 'button', 'aria-pressed': filter === 'done', 'data-act': 'filter-done', onClick: () => setFilter('done') }, kt('Résolus', 'Resolved') + ' ' + done)),
          h(Ib, { icon: TICON.x, tip: kt('Masquer les commentaires', 'Hide the comments'), act: 'rail-close', onClick: onClose }))

        // « Ask Kaby » on a screen of Kybernos (window.__KB_KABY_MODE__, used by the core): the same panel and the same box as beside an HTML page, for threads the caller holds.
        // `act(path, body)` posts as the threads of a page do; `onUndoOf(t)` answers what undoes a thread's changes, or null.
        const ScreenPanel = ({ threads, folder, act, note, focus, setFocus, onNote, onAdd, onClose, placeholder, hint, onUndoOf }) => {
          const people = useTeam()
          const [filter, setFilter] = useState('open')
          const open = threads.filter((t) => t.status !== 'resolved')
          const done = threads.filter((t) => t.status === 'resolved')
          const shown = filter === 'done' ? done : open
          return h('div', { className: 'kbmq kbmq-rail2', 'data-kb': 'preview-comment-panel' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS + BAR_CSS),
            h(RailHead, { title: kt('Demander à Kaby', 'Ask Kaby'), filter, setFilter, open: open.length, done: done.length, onClose }),
            note ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'preview-note' }, note) : null,
            h(Composer, { people, forKaby: true, placeholder, onSend: onAdd }),
            shown.length === 0 ? h('div', { className: 'kbmq-empty2', 'data-kb': 'preview-nocomment' }, filter === 'done' ? kt('Aucun commentaire résolu.', 'No resolved comment.') : hint)
              : h('div', { className: 'kbmq-rlist' }, shown.map((t) => h(Thread, { key: t.id, t, focused: focus === t.id, act, setFocus, folder, onNote, whole: kt('Toute la page', 'The whole page'), onUndo: onUndoOf ? onUndoOf(t) : null }))))
        }
        const ScreenBox = ({ placeholder, onSend }) => h('div', { className: 'kbmq' }, h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS + BAR_CSS), h(Composer, { people: useTeam(), forKaby: true, placeholder, onSend }))
        const kabyMode = {
          v: 1, Panel: ScreenPanel, Box: ScreenBox, post: postComment, act: postJson, errorOf: commentError,
          screen: (screen, name, keep) => postJson('/screen', { screen, name, keep }),
        }

        const CommentRail = ({ e, st, page, name, onClose }) => {
          const [busy, setBusy] = useState(false)
          const team = useTeam()
          const people = (Array.isArray(st.invitees) ? st.invitees.map((x) => ({ k: x, d: kt('Invité sur ce fichier', 'Invited on this file') })) : []).concat(team)
          const mine = page ? st.threads.filter((t) => t.page === name) : st.threads
          const open = mine.filter((t) => t.status !== 'resolved')
          const done = mine.filter((t) => t.status === 'resolved')
          const shown = st.filter === 'done' ? done : open
          const act = (path, body) => actPreview(e, path, body)
          const setFocus = (id) => { previews.set(e, { focus: id }); if (e.push) e.push({ type: 'comment-focus', id }) }
          const onMove = page ? (id) => { previews.set(e, { moving: id }); if (e.push) e.push({ type: 'move-pin', id }) } : null
          const onUndo = page ? async (n) => { const r = await postJson('/versions/restore', { folder: e.st.id, n }); previews.set(e, { note: r.ok ? kt('La v' + n + ' est revenue (rien n’est effacé).', 'v' + n + ' is back (nothing is deleted).') : commentError(r) }); await refreshPreview(e); if (r.ok && typeof e.reopen === 'function') e.reopen() } : null
          const relink = async () => { if (busy) return; setBusy(true); await attachPreview(e); setBusy(false) }
          return h('div', { className: 'kbmq-rail2', 'data-kb': 'preview-comment-panel' },
            h(RailHead, { title: kt('Commentaires', 'Comments'), filter: st.filter, setFilter: (filter) => previews.set(e, { filter }), open: open.length, done: done.length, onClose }),
            st.note !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'preview-note' }, st.note) : null,
            st.attached && !st.here ? h('div', { className: 'kbmq-group' }, h('p', { className: 'kbmq-muted' }, kt('Les commentaires de ce fichier vont à une autre conversation. Les relier à celle-ci ?', 'The comments of this file go to another chat. Link them to this one?')),
              h('button', { type: 'button', className: 'kbmq-btn primary sm', 'data-act': 'attach', disabled: busy, onClick: relink }, kt('Relier à cette conversation', 'Link to this chat'))) : null,
            st.moving ? h('p', { className: 'kbmq-note', 'data-kb': 'preview-moving' }, kt('Clique sur le nouvel endroit dans la page · Échap pour annuler', 'Click the new place in the page · Esc to cancel')) : null,
            st.attached && st.here && !page ? h(Composer, { people, onSend: async (c) => { const r = await postComment(e.st.id, Object.assign({ page: name, anchor: { whole: true } }, c)); await refreshPreview(e); return r } }) : null,
            st.access === 'invited' && st.resourceId ? h(GuestComments, { e, st, name }) : null,
            st.attached && st.here && shown.length === 0 ? h('div', { className: 'kbmq-empty2', 'data-kb': 'preview-nocomment' },
              st.filter === 'done' ? kt('Aucun commentaire résolu.', 'No resolved comment.') : page ? kt('Clique sur un élément de la page pour le commenter.', 'Click an element of the page to comment on it.') : kt('Aucun commentaire sur ce fichier pour l’instant.', 'No comment on this file yet.')) : null,
            shown.length ? h('div', { className: 'kbmq-rlist' }, shown.map((t) => h(Thread, { key: t.id, t, focused: st.focus === t.id, act, setFocus, folder: e.st.id, onMove, onUndo, live: st.live, onNote: (n) => previews.set(e, { note: n }) }))) : null,
            page && st.attached ? h('button', { type: 'button', className: 'kbmq-link kbmq-rfoot', 'data-act': 'open-maquettes', onClick: () => openFromChat({ folderId: st.id, page: name }) }, kt('Versions et tous les commentaires', 'Versions and every comment')) : null)
        }

        /**
         * « Share »: only you, the invited people (signed in to their Kybernos account with that address, owner decision 2026-12-18), or anyone with
         * the link. Inviting needs a server that knows it (`shareCapability`): on an older one it stays « soon », said and not hidden.
         */
        const SharePanel = ({ e, view, setView, onClose }) => {
          const [state, setState] = useState({ step: 'ask', link: '', error: '', kinds: [], copied: '', info: '' })
          const [acc, setAcc] = useState(false)
          const [cap, setCap] = useState(() => (shareCap === null ? '' : shareCap))
          const [emails, setEmails] = useState('')
          const [pending, setPending] = useState(null)
          useEffect(() => { let live = true; shareCapability().then((v) => { if (live) setCap(v) }); return () => { live = false } }, [])
          const page = isPagePath(e.path)
          const name = baseOf(e.path)
          const days = Math.round(SHARE_TTL_S / 86400)
          const invitees = Array.isArray(e.st.invitees) ? e.st.invitees : []
          const access = e.st.access || 'me'
          const copy = async (text, which) => { let ok = false; try { if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') { await navigator.clipboard.writeText(text); ok = true } } catch (x) { ok = false } setState((s) => Object.assign({}, s, { copied: ok ? which : '' })); return ok }
          /** Makes (or changes) the link: `who` is `{ audience: 'invited', invitees }` or nothing for « anyone with the link ». */
          const go = async (ack, who) => {
            setState({ step: 'busy', link: '', error: '', kinds: [], copied: '', info: '' })
            setPending(who || null)
            const r = await shareFile(e.path, e.sid, ack, who)
            if (r.ok) {
              previews.set(e, { access: r.audience, link: r.link, invitees: r.invitees, resourceId: r.resourceId })
              const info = r.notMailed.length ? kt('Pas d’e-mail envoyé à : ', 'No e-mail sent to: ') + r.notMailed.join(', ') + kt('. Envoie-leur le lien toi-même.', '. Send them the link yourself.') : ''
              setState({ step: 'done', link: r.link, error: '', kinds: [], copied: '', info })
              setEmails('')
              if (r.audience === 'link') await copy(r.link, 'public')
            } else setState({ step: 'ask', link: '', error: shareError(r), kinds: r.error === 'share_has_secrets' ? (r.kinds || []) : [], copied: '', info: '' })
          }
          const invite = () => {
            const got = emailsOf(emails)
            if (got.bad.length) { setState((s) => Object.assign({}, s, { error: kt('Pas une adresse e-mail : ', 'Not an e-mail address: ') + got.bad.slice(0, 3).join(', ') })); return }
            const all = invitees.concat(got.ok.filter((x) => !invitees.includes(x)))
            if (all.length === 0) return
            go(false, { audience: 'invited', invitees: all })
          }
          const uninvite = (x) => { const rest = invitees.filter((y) => y !== x); if (rest.length === 0) { previews.set(e, { access: 'me', invitees: [] }); go(false) } else go(false, { audience: 'invited', invitees: rest }) }
          const link = state.link || e.st.link || ''
          const privateLink = 'kybernos://artifact/' + encodeURIComponent(e.path)
          const head = (title, back) => h('div', { className: 'kbmq-sh-h' }, back ? h(Ib, { icon: ICON.back, tip: kt('Retour', 'Back'), act: 'share-back', onClick: () => setView('main') }) : null, h('strong', null, title), h(Ib, { icon: TICON.x, tip: kt('Fermer', 'Close'), act: 'share-close', onClick: onClose }))
          if (view === 'export') {
            const download = async (as) => {
              const b = await postJson('/preview/share-bytes', { path: e.path })
              if (!b.ok) { setState((s) => Object.assign({}, s, { error: shareError(b) })); return }
              let bytes = null
              let fname = b.name
              if (as === 'md') { fname = name.replace(/\.[^.]+$/, '') + '.md'; bytes = new TextEncoder().encode(page ? markdownOf(new TextDecoder().decode(Uint8Array.from(atob(b.b64), (c) => c.charCodeAt(0)))) : atob(b.b64)) } else bytes = Uint8Array.from(atob(b.b64), (c) => c.charCodeAt(0))
              try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: as === 'md' ? 'text/markdown' : b.mime })); a.download = fname; document.body.appendChild(a); a.click(); a.remove() } catch (x) { /* the browser refused */ }
            }
            const printIt = async () => {
              if (!page) { await download('file'); return }
              const r = await postJson('/preview/open', { path: e.path, lang: lang() })
              if (r.ok) { try { window.open(r.url, '_blank', 'noopener') } catch (x) { /* refused */ } setState((s) => Object.assign({}, s, { error: kt('La page s’ouvre dans un onglet : ⌘P (Ctrl+P), puis « Enregistrer en PDF ».', 'The page opens in a tab: ⌘P (Ctrl+P), then “Save as PDF”.') })) }
            }
            const md = page || /\.(md|markdown|txt)$/i.test(name)
            return h('div', { className: 'kbmq-share', 'data-kb': 'preview-share-export' }, head(kt('Exporter', 'Export'), true),
              h('div', { className: 'kbmq-sh-lbl' }, kt('Envoyer un lien', 'Send a link')),
              h('div', { className: 'kbmq-sh-cards' },
                h('button', { type: 'button', className: 'kbmq-sh-card', disabled: cap !== 'yes', 'data-act': 'invite', title: cap === 'yes' ? '' : kt('Bientôt', 'Soon'), onClick: () => setView('main') }, h(Icon, { d: ICON.people, size: 16 }), kt('Inviter des personnes', 'Invite people'), h('small', null, cap === 'yes' ? kt('Avec leur compte · commentaires', 'With their account · comments') : kt('Bientôt', 'Soon'))),
                h('button', { type: 'button', className: 'kbmq-sh-card', 'data-act': 'copy-public', onClick: () => { setView('main'); if (link) copy(link, 'public'); else go(false) } }, h(Icon, { d: ICON.globe, size: 16 }), kt('Copier le lien public', 'Copy the public link'), h('small', null, kt('Lecture seule · ' + days + ' jours', 'View only · ' + days + ' days')))),
              h('div', { className: 'kbmq-sh-lbl' }, kt('Télécharger', 'Download')),
              h('button', { type: 'button', className: 'kbmq-sh-row', 'data-act': 'export-file', onClick: () => download('file') }, h(Icon, { d: page ? ICON.code : ICON.download, size: 16 }), page ? 'HTML' : kt('Le fichier (' + (name.split('.').pop() || '').toUpperCase() + ')', 'The file (' + (name.split('.').pop() || '').toUpperCase() + ')')),
              md ? h('button', { type: 'button', className: 'kbmq-sh-row', 'data-act': 'export-md', onClick: () => download('md') }, h(Icon, { d: ICON.md, size: 16 }), 'Markdown') : null,
              h('button', { type: 'button', className: 'kbmq-sh-row', 'data-act': 'export-pdf', onClick: printIt }, h(Icon, { d: ICON.print, size: 16 }), page ? kt('Imprimer ou enregistrer en PDF', 'Print or save as PDF') : kt('Ouvrir pour imprimer', 'Open to print')),
              state.error !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'preview-share-error' }, state.error) : null)
          }
          const busy = state.step === 'busy'
          const canInvite = cap === 'yes'
          const accLabel = access === 'link' ? kt('Toute personne ayant le lien', 'Anyone with the link') : access === 'invited' ? kt('Seulement les personnes invitées', 'Only people invited') : kt('Seulement toi', 'Only you')
          const accSmall = access === 'link' ? kt('Lecture seule · expire dans ' + days + ' jours · Kybernos Cloud', 'View only · expires in ' + days + ' days · Kybernos Cloud')
            : access === 'invited' ? kt('Avec leur compte Kybernos · lecture et commentaires · ' + days + ' jours', 'With their Kybernos account · read and comment · ' + days + ' days')
              : kt('Le lien privé ne s’ouvre que dans ton Kybernos', 'The private link opens only in your Kybernos')
          return h('div', { className: 'kbmq-share', 'data-kb': 'preview-share-main' }, head(kt('Partager « ', 'Share “') + name + kt(' »', '”')),
            h('div', { className: 'kbmq-sh-b' },
              h('div', { className: 'kbmq-sh-inv' },
                h('input', { className: 'kbmq-in2 wide', 'data-kb': 'share-invite', disabled: !canInvite || busy, value: emails, placeholder: kt('Ajouter des e-mails, séparés par des virgules', 'Add e-mails, separated by commas'), onChange: (ev) => setEmails(ev.target.value), onKeyDown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); invite() } } }),
                canInvite && emails.trim() !== '' ? h('button', { type: 'button', className: 'kbmq-btn primary sm', 'data-act': 'invite-send', disabled: busy, onClick: invite }, busy && pending ? kt('Envoi…', 'Sending…') : kt('Inviter', 'Invite')) : null),
              cap === 'yes' ? h('p', { className: 'kbmq-sh-hint', 'data-kb': 'share-invite-how' }, kt('Chaque personne reçoit un e-mail et se connecte à son compte Kybernos (gratuit) avec cette adresse pour lire « ' + name + ' » et commenter.', 'Each person gets an e-mail and signs in to their Kybernos account (free) with that address to read “' + name + '” and comment.'))
                : cap === 'signed-out' ? h('p', { className: 'kbmq-sh-hint', 'data-kb': 'share-soon' }, kt('Connecte-toi à ton compte Kybernos Cloud pour inviter des personnes.', 'Sign in to your Kybernos Cloud account to invite people.'))
                  : cap === 'no' ? h('p', { className: 'kbmq-sh-hint', 'data-kb': 'share-soon' }, kt('Bientôt : inviter par e-mail. Ton serveur Kybernos Cloud ne le sait pas encore.', 'Soon: invite by e-mail. Your Kybernos Cloud server does not know how yet.')) : null,
              h('div', { className: 'kbmq-sh-p' }, h('span', { className: 'kbmq-av me' }, kt('T', 'Y')), h('span', null, kt('Toi', 'You')), h('small', null, kt('Propriétaire', 'Owner'))),
              access === 'invited' ? invitees.map((x) => h('div', { key: x, className: 'kbmq-sh-p', 'data-kb': 'share-invitee' }, h('span', { className: 'kbmq-av' }, x.charAt(0).toUpperCase()), h('span', null, x), h('small', null, kt('Invité', 'Invited')),
                h(Ib, { icon: TICON.x, tip: kt('Retirer l’accès', 'Remove access'), act: 'uninvite', disabled: busy, onClick: () => uninvite(x) }))) : null),
            h('div', { className: 'kbmq-sh-sep' }),
            h('div', { className: 'kbmq-sh-acc' },
              h('span', { className: 'kbmq-sh-lock' }, h(Icon, { d: access === 'link' ? ICON.globe : access === 'invited' ? ICON.people : ICON.lock, size: 15 })),
              h('div', { className: 'kbmq-sh-ddw' },
                h('button', { type: 'button', className: 'kbmq-sh-dd', 'data-act': 'access', 'aria-haspopup': 'listbox', 'aria-expanded': acc, onClick: () => setAcc(!acc) }, accLabel, h(Icon, { d: ICON.down, size: 13 })),
                h('small', null, accSmall),
                acc ? h('div', { className: 'kbmq-sh-opts', role: 'listbox', 'data-kb': 'share-access' },
                  h('button', { type: 'button', role: 'option', 'aria-selected': access === 'me', className: 'kbmq-mi2', 'data-act': 'acc-me', onClick: () => { setAcc(false); previews.set(e, { access: 'me' }); setState((s) => Object.assign({}, s, { link: '' })) } }, h(Icon, { d: ICON.lock, size: 15 }), h('span', null, kt('Seulement toi', 'Only you'))),
                  h('button', { type: 'button', role: 'option', disabled: !canInvite, 'aria-selected': access === 'invited', className: 'kbmq-mi2', 'data-act': 'acc-invited', onClick: () => { setAcc(false); if (invitees.length) go(false, { audience: 'invited', invitees }); else setState((s) => Object.assign({}, s, { error: kt('Ajoute d’abord une adresse e-mail en haut.', 'Add an e-mail address at the top first.') })) } }, h(Icon, { d: ICON.people, size: 15 }), h('span', null, kt('Seulement les personnes invitées', 'Only people invited')), canInvite ? null : h('em', null, kt('bientôt', 'soon'))),
                  h('button', { type: 'button', role: 'option', 'aria-selected': access === 'link', className: 'kbmq-mi2', 'data-act': 'acc-link', onClick: () => { setAcc(false); if (access === 'invited') go(false); else previews.set(e, { access: 'link' }) } }, h(Icon, { d: ICON.globe, size: 15 }), h('span', null, kt('Toute personne ayant le lien', 'Anyone with the link')))) : null),
              access === 'link' || access === 'invited'
                ? (link ? h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'copy-public', onClick: () => copy(link, 'public') }, h(Icon, { d: ICON.link, size: 14 }), state.copied === 'public' ? kt('Copié', 'Copied') : kt('Copier le lien', 'Copy link'))
                  : h('button', { type: 'button', className: 'kbmq-btn primary sm', 'data-act': 'share', disabled: state.step === 'busy', onClick: () => go(false) }, state.step === 'busy' ? kt('Envoi…', 'Uploading…') : kt('Créer le lien', 'Make the link')))
                : h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'copy-private', onClick: () => copy(privateLink, 'private') }, h(Icon, { d: ICON.link, size: 14 }), state.copied === 'private' ? kt('Copié', 'Copied') : kt('Copier le lien privé', 'Copy private link'))),
            access === 'link' && !link && state.step !== 'busy' ? h('p', { className: 'kbmq-sh-hint pad', 'data-kb': 'preview-share-what' },
              kt('« Créer le lien » envoie « ' + name + ' » sur ton compte Kybernos Cloud : toute personne qui a le lien peut le voir pendant ' + days + ' jours.', '“Make the link” uploads “' + name + '” to your Kybernos Cloud account: anyone with the link can see it for ' + days + ' days.'),
              page ? ' ' + kt('La page est montrée seule : ses images et styles rangés à côté ne suivent pas.', 'The page is shown on its own: the pictures and styles beside it do not follow.') : '') : null,
            link ? h('input', { className: 'kbmq-in2 wide pad', 'data-kb': 'preview-share-link', readOnly: true, value: link, onFocus: (ev) => { try { ev.target.select() } catch (x) { /* no selection */ } } }) : null,
            state.error !== '' ? h('p', { className: 'kbmq-note pad', role: 'alert', 'data-kb': 'preview-share-error' }, state.error, state.kinds.length ? ' (' + state.kinds.join(', ') + ')' : '') : null,
            state.info !== '' ? h('p', { className: 'kbmq-note pad', role: 'status', 'data-kb': 'preview-share-info' }, state.info) : null,
            state.kinds.length ? h('button', { type: 'button', className: 'kbmq-btn sm danger pad', 'data-act': 'share-anyway', onClick: () => go(true, pending || undefined) }, kt('Partager quand même', 'Share anyway')) : null,
            h('div', { className: 'kbmq-sh-sep' }),
            h('button', { type: 'button', className: 'kbmq-sh-row', 'data-act': 'export', onClick: () => setView('export') }, h(Icon, { d: ICON.download, size: 16 }), kt('Exporter', 'Export'), h('span', { className: 'kbmq-r' }, h(Icon, { d: ICON.right, size: 14 }))))
        }

        /** « ⋯ »: the actions of the Creations card, for the file shown here, and the way back to the chat that made it. */
        // The pages of the preview follow the app's dark mode; « Original colours » in the menu turns that off, for every page, on this device.
        const ORIGINAL_KEY = 'kybernos.preview.original'
        const appDark = () => { try { return document.body.hasAttribute('data-ds-dark-theme') } catch (x) { return false } }
        const original = () => { try { return window.localStorage.getItem(ORIGINAL_KEY) === '1' } catch (x) { return false } }
        // The opaque frame can request only these resolved colours, never arbitrary host styles.
        const watchPalette = (frame, editing) => {
          let active = false, previous = '', observer
          const send = () => {
            if (!active || !frame.current?.contentWindow) return
            const colors = {}
            if (!editing && !original()) {
              const style = window.getComputedStyle(frame.current)
              for (const key of ['bg-layer-1', 'brand-primary', 'label-primary', 'label-secondary', 'label-tertiary']) {
                const color = style.getPropertyValue('--dsw-alias-' + key).trim()
                if (/^(?:#[a-f\d]{6}|rgb\([\d ,.]+\))$/i.test(color) && color.length < 48) colors[key] = color
              }
            }
            const stamp = JSON.stringify(colors)
            if (stamp === previous) return
            previous = stamp
            frame.current.contentWindow.postMessage({ type: 'ky-palette', colors }, '*')
          }
          const request = ev => {
            if (!ev.source || ev.source !== frame.current?.contentWindow || ev.data?.type !== 'ky-palette-request') return
            active = true; previous = ''; send()
          }
          window.addEventListener('message', request)
          window.addEventListener('kbmq-colours', send)
          observer = new MutationObserver(send)
          for (let node = frame.current; node; node = node.parentElement) observer.observe(node, { attributes: true })
          observer.observe(document.head, { subtree: true, childList: true, characterData: true, attributes: true })
          frame.current?.contentWindow?.postMessage({ type: 'ky-palette-ready' }, '*')
          return () => { observer.disconnect(); window.removeEventListener('message', request); window.removeEventListener('kbmq-colours', send) }
        }
        const setOriginal = (on) => { try { window.localStorage.setItem(ORIGINAL_KEY, on ? '1' : '0'); window.dispatchEvent(new Event('kbmq-colours')) } catch (x) { /* no storage */ } }
        const useDarkPages = () => {
          const now = () => appDark() && !original()
          const [dark, setDark] = useState(now)
          useEffect(() => {
            const look = () => setDark(now())
            let seen = null
            try { seen = new MutationObserver(look); seen.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] }); window.addEventListener('kbmq-colours', look) } catch (x) { /* no page */ }
            return () => { try { seen?.disconnect(); window.removeEventListener('kbmq-colours', look) } catch (x) { /* no page */ } }
          }, [])
          return dark
        }
        // The address keeps the mode the frame opened with: changing it later would load the page again.
        const opened = new Map()
        const srcOf = (url, dark) => { if (!opened.has(url)) { if (opened.size > 40) opened.clear(); opened.set(url, dark) } return opened.get(url) ? url + (url.includes('?') ? '&' : '?') + 'ky-dark=1' : url }
        const MoreMenu = ({ e, page, name, close, openShare, sidOwn }) => {
          const [sub, setSub] = useState('')
          const [note, setNote] = useState('')
          const editor = editorFor(name)
          const art = async (action, extra) => {
            const r = await kybernos('art-action', '', Object.assign({ action, path: e.path }, extra || {}))
            const ok = plain(r) && r.ok === true
            setNote(ok ? ({ duplicate: kt('Copie faite.', 'Copy made.'), delete: kt('Supprimé.', 'Deleted.') })[action] || '' : kt('Kybernos n’a pas pu le faire', 'Kybernos could not do it') + (plain(r) && typeof r.error === 'string' ? ' : ' + r.error.slice(0, 80) : '.'))
            if (ok && action !== 'reveal') setTimeout(close, 900)
            return ok
          }
          const origin = async () => {
            setNote(kt('Je cherche la conversation…', 'Looking for the chat…'))
            const o = await artOrigin(e.path)
            const sid = plain(o) && o.found === true && typeof o.sessionId === 'string' ? o.sessionId : ''
            const w = workspace()
            if (sid !== '' && w) { try { w.openSession(sid) } catch (x) { /* refused */ } close(); return }
            setNote(sid !== '' ? kt('Conversation trouvée : « ', 'Chat found: “') + (o.title || sid) + kt(' »', '”') : kt('Aucune conversation ne parle de ce fichier.', 'No chat mentions this file.'))
          }
          const item = (act, icon, label, onClick, opts) => h('button', { type: 'button', role: 'menuitem', className: 'kbmq-mi2' + (opts && opts.danger ? ' danger' : ''), 'data-act': act, disabled: opts && opts.disabled, onClick }, h(Icon, { d: icon, size: 16 }), h('span', null, label), opts && opts.sub ? h('span', { className: 'kbmq-r' }, h(Icon, { d: ICON.right, size: 13 })) : null)
          const reload = () => { close(); if (page && typeof e.reopen === 'function') e.reopen(); else refreshPreview(e) }
          const viewTab = async () => { const r = await postJson('/preview/open', { path: e.path, lang: lang() }); if (r.ok) { try { window.open(r.url, '_blank', 'noopener') } catch (x) { /* refused */ } } close() }
          if (sub === 'open') {
            return h('div', { className: 'kbmq-menu2', role: 'menu', 'data-kb': 'preview-more-open' },
              item('back', ICON.back, kt('Ouvrir dans', 'Open in'), () => setSub('')),
              h('hr'),
              editor ? item('open-editor', ICON.pen, kt('L’éditeur de Kybernos Office', 'The Kybernos Office editor'), () => { close(); try { editor.open(e.path, name) } catch (x) { /* refused */ } }) : null,
              page ? item('open-tab', ICON.open, kt('Un nouvel onglet', 'A new tab'), viewTab) : null,
              item('reveal', ICON.folder, kt('Le Finder', 'The Finder'), () => art('reveal')))
          }
          return h('div', { className: 'kbmq-menu2', role: 'menu', 'data-kb': 'preview-more' },
            sidOwn ? null : item('origin', ICON.chat, kt('Ouvrir le chat qui l’a créé', 'Open the chat that made it'), origin),
            item('open-in', ICON.open, kt('Ouvrir dans', 'Open in'), () => setSub('open'), { sub: true }),
            page && appDark() ? item('colours', ICON.sun, original() ? kt('Afficher en sombre', 'Show in dark') : kt('Couleurs d’origine', 'Original colours'), () => { setOriginal(!original()); close() }) : null,
            h('hr'),
            item('export', ICON.download, kt('Exporter', 'Export'), () => openShare('export'), { sub: true }),
            item('copy-link', ICON.link, kt('Copier le lien privé', 'Copy private link'), async () => { try { await navigator.clipboard.writeText('kybernos://artifact/' + encodeURIComponent(e.path)); setNote(kt('Lien copié (il s’ouvre dans ton Kybernos).', 'Link copied (it opens in your Kybernos).')) } catch (x) { setNote(kt('Copie impossible.', 'Copy unavailable.')) } }),
            h('hr'),
            item('duplicate', ICON.copy, kt('Dupliquer', 'Duplicate'), () => art('duplicate')),
            item('refresh', ICON.refresh, kt('Actualiser', 'Refresh'), reload),
            page && e.st.attached ? item('versions', ICON.history, kt('Versions et détails', 'Versions and details'), () => { close(); openFromChat({ folderId: e.st.id, page: name }) }, { sub: true }) : null,
            h('hr'),
            item('delete', ICON.trash, kt('Supprimer', 'Delete'), () => { let yes = false; try { yes = window.confirm(kt('Supprimer « ' + name + ' » ? Il n’y a pas de corbeille.', 'Delete “' + name + '”? There is no trash.')) } catch (x) { yes = false } if (yes) art('delete') }, { danger: true }),
            note !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'preview-more-note' }, note) : null)
        }

        // The bar a key went to last: C and E switch its modes (only one bar answers, the one the person used or saw last).
        let hotBar = null
        /**
         * The same bar for every file shown: « Commenter » and « Modifier » are switches (lit while on, one mode at a time, C and E), « Partager »,
         * and « ⋯ » for the rest. Props: `absolutePath`; `sessionId` (the chat; without one, the chat that made the file is looked up); `noEdit`
         * (above an editor that has its own Edit: Kybernos Office's tab).
         */
        const usePreviewSession = (props, path) => {
          const given = props && typeof props.sessionId === 'string' ? props.sessionId : ''
          const [origin, setOrigin] = useState(null)
          useEffect(() => {
            if (given || !path) return undefined
            let alive = true
            artOrigin(path).then(o => {
              if (alive && o.found === true && typeof o.sessionId === 'string') setOrigin({ path, sid: o.sessionId })
            })
            return () => { alive = false }
          }, [given, path])
          return given || (origin && origin.path === path ? origin.sid : '')
        }
        const FileBar = (props) => {
          const path = props && typeof props.absolutePath === 'string' ? props.absolutePath : ''
          const given = props && typeof props.sessionId === 'string' ? props.sessionId : ''
          const sid = usePreviewSession(props, path)
          const noEdit = props && props.noEdit === true
          const e = previews.entry(sid, path)
          const st = useEntry(e)
          const commentRef = useRef(null)
          const shareRef = useRef(null)
          const moreRef = useRef(null)
          const me = useRef({})
          useEffect(() => { if (sid !== '' && path !== '') refreshPreview(e) }, [e])
          // While a comment waits for Kaby, her answers are read every few seconds.
          const waiting = st.threads.some((t) => t.status === 'sent')
          useEffect(() => { if (!waiting) return undefined; const timer = setInterval(() => { refreshPreview(e) }, POLL_MS); return () => clearInterval(timer) }, [e, waiting])
          // The frame asked for the panel (a pin placed, a pin clicked).
          useEffect(() => { if (st.panel > 0) previews.set(e, { rail: true, open: '', seenAt: Date.now() }) }, [st.panel])
          const name = baseOf(path)
          const page = st.kind === 'page' || isPagePath(path)
          const editor = editorFor(name)
          const commentOn = page ? st.cmode : st.rail
          const setOpen = (which) => previews.set(e, { open: which })
          const toggleComment = async () => {
            setOpen('')
            if (commentOn) { previews.set(e, { cmode: false, rail: false, moving: null }); if (page && e.push) e.push({ type: 'comment-mode', on: false }); return }
            if (!st.attached) { const r = await attachPreview(e); if (!r.ok) { previews.set(e, { rail: true }); return } }
            previews.set(e, { cmode: page, edit: false, rail: true, seenAt: Date.now() })
            if (page && e.push) { e.push({ type: 'edit-mode', on: false }); e.push({ type: 'comment-mode', on: true }) }
          }
          const toggleEdit = async () => {
            setOpen('')
            if (!page) { if (editor) { try { editor.open(path, name) } catch (x) { /* the editor refused */ } } return }
            if (!st.attached) { const r = await attachPreview(e); if (!r.ok) { previews.set(e, { rail: true }); return } }
            const on = !e.st.edit
            previews.set(e, { edit: on, cmode: false, rail: on ? false : e.st.rail })
            if (e.push) { if (on) e.push({ type: 'comment-mode', on: false }); e.push({ type: 'edit-mode', on }) }
          }
          me.current = { toggleComment, toggleEdit }
          e.hotkey = (k) => { if (k === 'c') me.current.toggleComment(); else if (k === 'e' && !noEdit) me.current.toggleEdit() }
          useEffect(() => {
            hotBar = e
            const key = (ev) => {
              if (hotBar !== e || ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return
              const t = ev.target
              if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return
              if (ev.key === 'c' || ev.key === 'C') { ev.preventDefault(); me.current.toggleComment() } else if ((ev.key === 'e' || ev.key === 'E') && !noEdit) { ev.preventDefault(); me.current.toggleEdit() }
              else if (ev.key === 'Escape' && e.st.open === '') {
                // Esc turns the mode off (a pin being moved first); the view around the bar (Creations' full view) closes only on the next one.
                const used = () => { ev.preventDefault(); try { ev.stopImmediatePropagation() } catch (x) { /* old event */ } }
                if (e.st.moving) { used(); previews.set(e, { moving: null }); if (e.push) e.push({ type: 'move-pin', id: null }) }
                else if (e.st.cmode || e.st.rail) { used(); me.current.toggleComment() }
                else if (e.st.edit) { used(); me.current.toggleEdit() }
              }
            }
            // Capture: the bar hears Esc before the view around it (Creations' full view closes on Esc), whatever order they mounted in.
            try { document.addEventListener('keydown', key, true) } catch (x) { /* no document */ }
            return () => { try { document.removeEventListener('keydown', key, true) } catch (x) { /* no document */ } if (hotBar === e) hotBar = null }
          }, [e, noEdit])
          if (path === '' || sid === '') return null
          const openCount = st.threads.filter((t) => (page ? t.page === name : true) && t.status !== 'resolved').length
          const unread = st.threads.some((t) => (page ? t.page === name : true) && Array.isArray(t.messages) && t.messages.length && t.messages[t.messages.length - 1].who === 'kaby' && Number(t.messages[t.messages.length - 1].at || 0) > Number(st.seenAt || 0))
          const canEdit = !noEdit && (page || editor !== null)
          const close = () => setOpen('')
          return h('div', { className: 'kbmq-fb', 'data-kb': 'preview-bar', 'data-kind': page ? 'page' : 'file', onPointerDown: () => { hotBar = e } },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS + BAR_CSS),
            h(Tg, { refEl: commentRef, icon: ICON.bubble, label: kt('Commenter', 'Comment'), on: commentOn, kb: 'preview-comment', count: openCount, dot: unread && !st.rail, title: kt('Commenter (C)', 'Comment (C)'), onClick: toggleComment }),
            canEdit ? h(Tg, { icon: ICON.pen, label: kt('Modifier', 'Edit'), on: page && st.edit, kb: 'preview-edit', title: page ? kt('Modifier (E)', 'Edit (E)') : kt('Modifier dans l’éditeur (E)', 'Edit in the editor (E)'), onClick: toggleEdit }) : null,
            h(Tg, { refEl: shareRef, icon: ICON.share, label: kt('Partager', 'Share'), on: st.open === 'share', menu: true, kb: 'preview-share', onClick: () => { previews.set(e, { shareView: 'main' }); setOpen(st.open === 'share' ? '' : 'share') } }),
            h('button', { ref: moreRef, type: 'button', className: 'kbmq-tg icon' + (st.open === 'more' ? ' on' : ''), 'data-kb': 'preview-more-btn', 'aria-haspopup': 'menu', 'aria-expanded': st.open === 'more', title: kt('Plus d’actions', 'More actions'), 'aria-label': kt('Plus d’actions', 'More actions'), onClick: () => setOpen(st.open === 'more' ? '' : 'more') }, h(I, { d: TICON.dots, size: 15 })),
            commentOn && !st.rail ? h('button', { type: 'button', className: 'kbmq-tg icon', 'data-kb': 'preview-rail-btn', title: kt('Afficher les commentaires', 'Show the comments'), 'aria-label': kt('Afficher les commentaires', 'Show the comments'), onClick: () => previews.set(e, { rail: true, seenAt: Date.now() }) }, h(Icon, { d: ICON.rail })) : null,
            st.open === 'share' ? h(Pop, { anchor: shareRef, onClose: close, kb: 'preview-share-panel', width: 430, cls: 'flush share' }, h(SharePanel, { e, view: st.shareView || 'main', setView: (v) => previews.set(e, { shareView: v }), onClose: close })) : null,
            st.open === 'more' ? h(Pop, { anchor: moreRef, onClose: close, kb: 'preview-more-panel', width: 270, cls: 'flush' }, h(MoreMenu, { e, page, name, close, sidOwn: given !== '', openShare: (v) => previews.set(e, { open: 'share', shareView: v }) })) : null,
            st.rail && st.open === '' && !(page && st.docked) ? h(Pop, { anchor: commentRef, onClose: () => previews.set(e, { rail: false }), kb: 'preview-rail', width: 340, persistent: true, cls: 'flush rail' }, h(CommentRail, { e, st, page, name, onClose: () => previews.set(e, { rail: false }) })) : null)
        }

        /**
         * The body of an HTML page in the preview: the page served by this plugin in a sandboxed frame (no access to this app), with the editor in
         * it. Read-only until the person's click on « Comment » or « Edit »; then the same frame opens again with the editor. Props: the document
         * slot's (`resourceAddress`, `useResource`, `content`) and `sessionId`.
         */
        const PageBody = (props) => {
          const address = props && typeof props.resourceAddress === 'string' ? props.resourceAddress : ''
          let meta = null
          try { meta = typeof props.useResource === 'function' && address !== '' ? props.useResource(address) : null } catch (x) { meta = null }
          // From DSH's preview: its resource. From another view (Creations' full view): the path and a version given as they are.
          const direct = props && typeof props.absolutePath === 'string' ? props.absolutePath : ''
          const path = direct !== '' ? direct : plain(meta) && plain(meta.value) && typeof meta.value.absolutePath === 'string' ? meta.value.absolutePath : ''
          const version = direct !== '' ? String(props.version === undefined ? '' : props.version) : plain(meta) && plain(meta.value) && meta.value.version !== undefined ? String(meta.value.version) : ''
          const sid = usePreviewSession(props, path)
          const e = previews.entry(sid, path)
          const st = useEntry(e)
          const [view, setView] = useState(null) // { token, url, page, registered, id, name }
          const [error, setError] = useState('')
          const [reload, setReload] = useState(0)
          const frame = useRef(null)
          const alive = useRef(true)
          // The listener below is attached once, before any frame exists: a page served from the cache may speak before an effect tied to
          // `view` would run, and its first calls (the editor's start) were lost (found live, 2026-12-14). It reads the view through this ref.
          const viewRef = useRef(null)
          viewRef.current = view
          const request = useRef(0)
          const [ready, setReady] = useState(null)
          const [slow, setSlow] = useState(false)
          const frameKey = view && view.token + ':' + reload
          const currentFrame = useRef(frameKey)
          currentFrame.current = frameKey
          useEffect(() => {
            setSlow(false)
            if (!frameKey || ready === frameKey || !(st.edit || st.cmode)) return undefined
            const timer = setTimeout(() => setSlow(true), 6000)
            return () => clearTimeout(timer)
          }, [frameKey, ready, st.edit, st.cmode])
          const openView = async () => {
            if (path === '') return
            const seq = ++request.current
            const r = await postJson('/preview/open', { path, lang: lang() })
            if (!alive.current || seq !== request.current) return
            if (!r.ok) { setError(errorText(r)); return }
            setError(''); setView(r)
          }
          useEffect(() => { alive.current = true; e.reopen = openView; openView(); return () => { alive.current = false; request.current++; if (e.reopen === openView) e.reopen = null } }, [e])
          useEffect(() => {
            if (view && !view.registered && st.attached && (st.edit || st.cmode)) openView()
          }, [e, st.attached, st.edit, st.cmode, view?.registered])
          // The file changed on the disk (Kaby, a save of the editor): the same page again, with the same token. While a comment waits for
          // Kaby it is her change: the pill says so, and the elements she changed flash once the page is back (see `get` below).
          const seen = useRef(version)
          useEffect(() => {
            if (seen.current === version) return
            seen.current = version
            if (e.st.threads.some((t) => t.status === 'sent')) { previews.set(e, { live: kt('Kaby modifie la page…', 'Kaby is changing the page…') }); e.wantDiff = Date.now() }
            setReload((n) => n + 1)
          }, [version])
          const push = (msg) => { try { if (frame.current && frame.current.contentWindow) frame.current.contentWindow.postMessage(Object.assign({ kyEdit: 1, push: true }, msg), '*') } catch (x) { /* the frame is gone */ } }
          useEffect(() => { e.push = push; return () => { if (e.push === push) e.push = null } })
          // The editor's calls: only this frame is answered, with the token minted for it.
          useEffect(() => {
            const onMessage = (ev) => {
              const v = viewRef.current
              if (v === null || frame.current === null || ev.source !== frame.current.contentWindow) return
              const m = ev.data
              if (!plain(m) || m.kyEdit !== 1 || typeof m.id !== 'number') return
              const id = e.st.attached ? e.st.id : null
              const ctx = {
                token: v.token, folderId: id || ('preview:' + path), name: v.name, dir: '', lang: lang(),
                call: (body) => postJson('/api', body),
                upload: (filename, bytes) => postBytes('/upload?token=' + encodeURIComponent(v.token) + '&filename=' + encodeURIComponent(filename), bytes),
                ask,
                editorReady: () => {
                  if (!v.registered) return
                  setReady(currentFrame.current)
                  if (e.st.attached) push({ type: e.st.cmode ? 'comment-mode' : 'edit-mode', on: e.st.cmode || e.st.edit })
                },
                editMode: (on) => previews.set(e, { edit: on }),
                comments: id === null ? null : {
                  // The editor asks for the threads when it starts: a frame that was just opened again (after the consent click, after a
                  // change on the disk) gets back the mode the bar asked for, which a message sent while it was loading has lost.
                  get: async () => {
                    const r = await getJson('/comments?folder=' + encodeURIComponent(id))
                    if (r.ok && Array.isArray(r.threads)) previews.set(e, { threads: r.threads })
                    push({ type: 'people', list: mentionables().map((p) => Object.assign({ gl: groupLabel(p.g) }, p)) })
                    // Kaby just changed the page: what she changed, outlined and flashing.
                    const at = e.wantDiff || 0
                    e.wantDiff = 0
                    if (r.ok && Date.now() - at < 20000 && Array.isArray(r.versions) && r.versions.length) {
                      const n = r.versions[r.versions.length - 1].n
                      const d = await getJson('/versions/diff?folder=' + encodeURIComponent(id) + '&n=' + n + '&page=' + encodeURIComponent(v.page))
                      if (d.ok && Array.isArray(d.changed)) setTimeout(() => push({ type: 'diff', ids: d.changed }), 120)
                      setTimeout(() => { if (alive.current) previews.set(e, { live: '' }) }, 2500)
                    }
                    return r
                  },
                  add: async (file, anchor, text, to, voice) => {
                    const url = voice && e.voiceUrl ? e.voiceUrl : ''
                    e.voiceUrl = ''
                    const r = await postComment(id, { page: file, anchor, text, to, voice, url })
                    await refreshPreview(e)
                    if (r.ok) previews.set(e, { panel: e.st.panel + 1, focus: r.thread.id })
                    else if (r.thread) previews.set(e, { note: commentError(r), panel: e.st.panel + 1 })
                    return r.ok ? { ok: true, sent: r.sent === true } : r
                  },
                  move: async (cid, anchor) => { const r = await postJson('/comments/update', { folder: id, id: cid, action: 'move', anchor }); previews.set(e, { moving: null }); await refreshPreview(e); return r },
                  moved: () => previews.set(e, { moving: null }),
                  focus: (cid) => previews.set(e, { focus: cid, panel: e.st.panel + 1 }),
                  mode: (on) => previews.set(e, on ? { cmode: true } : { cmode: false, rail: false }),
                },
                voice: async (op) => {
                  if (op === 'cancel') { recorder.cancel(); return { ok: true } }
                  if (op === 'start') { const s = await recorder.start(); return s.ok ? s : Object.assign({ why: voiceError(s) }, s) }
                  const r = await recorder.stop()
                  if (!r.ok) return Object.assign({ why: voiceError(r) }, r)
                  e.voiceUrl = r.url
                  return { ok: true, text: r.text, secs: r.secs }
                },
                key: (k) => { if (typeof e.hotkey === 'function') e.hotkey(k) },
              }
              handleBridge(m, ctx).then((reply) => { try { ev.source.postMessage({ kyEdit: 1, id: m.id, reply }, '*') } catch (x) { /* the page is gone */ } })
            }
            try { window.addEventListener('message', onMessage) } catch (x) { /* no window */ }
            return () => { try { window.removeEventListener('message', onMessage) } catch (x) { /* no window */ } }
          }, [e])
          // While the page is on screen the comments sit in a column beside it (the mock-up), not over it: the bar leaves its panel to this body.
          useEffect(() => { if (path === '') return undefined; previews.set(e, { docked: true }); return () => previews.set(e, { docked: false }) }, [e])
          // Dark like the app, unless the person asked for the original colours; while they edit, the page shows its real ones.
          const dark = useDarkPages() && !st.edit
          useEffect(() => frame.current ? watchPalette(frame, st.edit) : undefined, [frameKey, st.edit, view?.url])
          useEffect(() => { push({ type: 'ky-dark', on: dark }) }, [dark, frameKey])
          if (path === '') return h('div', { className: 'kbmq-pv-wait', 'data-kb': 'preview-wait' }, kt('Ouverture…', 'Opening…'))
          if (error !== '') return h('div', { className: 'kbmq-pv-wait', role: 'alert', 'data-kb': 'preview-error' }, error)
          if (view === null) return h('div', { className: 'kbmq-pv-wait', 'data-kb': 'preview-wait' }, kt('Ouverture…', 'Opening…'))
          const reading = st.threads.some((t) => t.status === 'sent')
          const pill = st.live || (reading ? kt('Kaby lit ton commentaire…', 'Kaby is reading your comment…') : '')
          return h('div', { className: 'kbmq-pv', 'data-kb': 'preview-page', 'data-registered': view.registered ? '1' : '0', 'data-cmode': st.cmode ? '1' : '0' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, BAR_CSS),
            pill !== '' ? h('div', { className: 'kbmq-livepill', 'data-kb': 'preview-live', role: 'status' }, h('span', { className: 'kbmq-typing', 'aria-hidden': true }, h('i'), h('i'), h('i')), pill) : null,
            slow && ready !== frameKey ? h('button', { type: 'button', className: 'kbmq-livepill', style: { pointerEvents: 'auto', cursor: 'pointer', maxWidth: '95%', whiteSpace: 'normal' }, onClick: () => { setSlow(false); openView() } }, kt('Éditeur sans réponse · Réessayer', 'Editor not responding · Retry')) : null,
            // Beside the page in a wide pane, under it in a narrow one (720 px): the comments never cover the page.
            h('div', { className: 'kbmq-pv-in' },
              h('iframe', { key: frameKey, ref: frame, className: 'kbmq-pv-frame', 'data-kb': 'preview-frame', 'data-dark': dark ? '1' : '0', src: srcOf(view.url, dark), onLoad: () => push({ type: 'ky-dark', on: dark }), sandbox: SANDBOX, title: kt('Page : ', 'Page: ') + view.page }),
              st.rail && st.open === '' ? h('aside', { className: 'kbmq kbmq-dock', 'data-kb': 'preview-rail' },
                h(CommentRail, { e, st, page: true, name: path.split('/').pop(), onClose: () => previews.set(e, { rail: false }) })) : null))
        }
        return { FileBar, PageBody, kabyMode }
      }
      const BAR_CSS = `
        .kbmq-fb{display:inline-flex;align-items:center;gap:6px;flex:none}
        .kbmq-tg{position:relative;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 11px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:550;cursor:pointer;white-space:nowrap}
        .kbmq-tg:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
        .kbmq-tg.on{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent);border-color:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-state-success-primary)}
        .kbmq-tg.icon{width:30px;padding:0;justify-content:center;border-color:transparent}
        .kbmq-tg.icon.on{background:var(--dsw-alias-bg-layer-3);border-color:transparent;color:var(--dsw-alias-label-primary)}
        .kbmq-tg:focus-visible{outline:2px solid var(--dsw-alias-state-info-primary);outline-offset:1px}
        .kbmq-dot{position:absolute;top:4px;left:21px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-state-info-primary);border:2px solid var(--dsw-alias-bg-layer-1,#fff)}
        .kbmq-fb-count{min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-size:10.5px;line-height:16px;text-align:center}
        .kbmq-tg.on .kbmq-fb-count{background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-base)}
        .kbmq-pop{z-index:2147483000;gap:10px;overflow:auto;padding:12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1,#fff));box-shadow:0 22px 60px var(--dsw-alias-bg-mask-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.45}
        .kbmq-pop.flush{padding:6px}
        .kbmq-pop.share{overflow:visible}
        .kbmq-sh-acc .kbmq-btn{white-space:nowrap;flex:none}
        .kbmq-share .kbmq-btn.primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-layer-1)}
        .kbmq-pop.rail{padding:0;background:var(--dsw-alias-bg-layer-1,#fff);display:flex;flex-direction:column}
        .kbmq-panel{display:flex;flex-direction:column;gap:10px}
        .kbmq-menu2{display:flex;flex-direction:column}
        .kbmq-menu2 hr,.kbmq-tmenu hr{border:0;border-top:1px solid var(--dsw-alias-border-l2);margin:5px 4px}
        .kbmq-menu2 .kbmq-note{margin:6px 4px 2px}
        .kbmq-rail2{flex:1 1 auto;display:flex;flex-direction:column;min-height:0;gap:8px;padding:0 0 10px}
        .kbmq-rhead{display:flex;align-items:center;gap:8px;padding:12px 10px 4px 14px}
        .kbmq-rhead strong{font-size:13.5px;margin-right:auto}
        .kbmq-seg{display:inline-flex;gap:4px}
        .kbmq-seg button{height:24px;padding:0 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11.5px;cursor:pointer}
        .kbmq-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-3);border-color:var(--dsw-alias-label-tertiary);color:var(--dsw-alias-label-primary)}
        .kbmq-rail2>.kbmq-note,.kbmq-rail2>.kbmq-group,.kbmq-rail2>.kbmq-cmp{margin:0 10px}
        .kbmq-rlist{flex:1 1 auto;display:flex;flex-direction:column;gap:8px;padding:0 10px;overflow:auto;min-height:0}
        .kbmq-empty2{margin:22px 14px;text-align:center;color:var(--dsw-alias-label-tertiary);font-size:12.5px;line-height:1.6}
        .kbmq-rfoot{align-self:flex-start;margin:2px 14px 0}
        .kbmq-cmp{position:relative;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-primary,var(--dsw-alias-bg-layer-1));padding:6px 8px}
        .kbmq-cmp-row{display:flex;gap:8px;align-items:flex-end}
        .kbmq-cmp-ta{flex:1;min-width:0;min-height:34px;max-height:120px;padding:7px 4px;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;resize:none;outline:none;field-sizing:content}
        .kbmq-cmp-row .kbmq-send2{margin-bottom:3px}
        .kbmq-cmp-ft{display:flex;align-items:center;gap:8px;padding:4px 4px 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
        .kbmq-cmp-ft label{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
        .kbmq-cmp-ft input{accent-color:var(--dsw-alias-state-info-primary);width:15px;height:15px;margin:0}
        .kbmq-cmp-ft .kbmq-ib2{margin-left:auto;width:28px;height:28px}
        .kbmq-cmp-msg{margin:4px 4px 0;font-size:12px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-mchip{flex:none;align-self:center;display:inline-flex;align-items:center;height:24px;padding:0 4px 0 8px;border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-state-info-primary) 16%,transparent);color:var(--dsw-alias-state-info-primary);font-size:12.5px;font-weight:600}
        .kbmq-mchip button{border:0;background:transparent;color:inherit;padding:0 2px 0 5px;font-size:14px;line-height:1;opacity:.7;cursor:pointer}
        .kbmq-mlist{position:absolute;left:8px;right:8px;top:calc(100% + 4px);z-index:3;padding:4px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-shadow:0 12px 32px var(--dsw-alias-bg-mask-1);max-height:260px;overflow:auto}
        .kbmq-mgh{padding:6px 8px 2px;font-size:10.5px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-mo{display:flex;align-items:center;gap:9px;width:100%;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;text-align:left;cursor:pointer}
        .kbmq-mo.on,.kbmq-mo:hover{background:var(--dsw-alias-bg-layer-3)}
        .kbmq-mo small{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .kbmq-share{display:flex;flex-direction:column;margin:-6px}
        .kbmq-sh-h{display:flex;align-items:center;gap:8px;padding:14px 12px 10px 16px;font-size:14px;font-weight:600}
        .kbmq-sh-h strong{margin-right:auto;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .kbmq-sh-b{padding:0 16px 6px}
        .kbmq-in2.wide{width:100%;height:36px;padding:0 10px;font-size:13px}
        .kbmq-in2[disabled]{opacity:.6;cursor:not-allowed}
        .kbmq-sh-hint{margin:6px 0 0;font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:1.5}
        .kbmq-share .pad{margin:0 16px 10px;width:auto}
        .kbmq-sh-p{display:flex;align-items:center;gap:10px;padding:9px 0;font-size:13px}
        .kbmq-guests{display:flex;flex-direction:column;gap:8px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l2)}
        .kbmq-sh-inv{display:flex;gap:8px;align-items:center}
        .kbmq-sh-inv .kbmq-in2{flex:1 1 auto;min-width:0}
        .kbmq-sh-p .kbmq-ib2{margin-left:4px}
        .kbmq-sh-p .kbmq-av{width:30px;height:30px;font-size:12px}
        .kbmq-sh-p small{margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:12px}
        .kbmq-sh-sep{border-top:1px solid var(--dsw-alias-border-l2)}
        .kbmq-sh-acc{display:flex;align-items:center;gap:8px;padding:12px 16px}
        .kbmq-sh-lock{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--dsw-alias-bg-layer-3)}
        .kbmq-sh-ddw{position:relative;display:flex;flex-direction:column;min-width:0;margin-right:auto}
        .kbmq-sh-ddw small{padding:0 8px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-sh-dd{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;padding:4px 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}
        .kbmq-sh-dd:hover{background:var(--dsw-alias-bg-layer-3)}
        .kbmq-sh-opts{position:absolute;left:0;top:30px;z-index:3;width:300px;padding:6px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-shadow:0 12px 32px var(--dsw-alias-bg-mask-1)}
        .kbmq-sh-row{display:flex;align-items:center;gap:12px;width:100%;height:44px;padding:0 16px;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
        .kbmq-sh-row:hover{background:var(--dsw-alias-bg-layer-3)}
        .kbmq-sh-lbl{padding:2px 16px 8px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-sh-cards{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 16px 10px}
        .kbmq-sh-card{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:left;cursor:pointer}
        .kbmq-sh-card:hover:not([disabled]){background:var(--dsw-alias-bg-layer-3)}
        .kbmq-sh-card[disabled]{opacity:.55;cursor:not-allowed}
        .kbmq-sh-card small{color:var(--dsw-alias-label-tertiary);font-size:11.5px}
        .kbmq-pv{position:relative;flex:1 1 auto;width:100%;height:100%;min-height:0;display:flex}
        .kbmq-pv-frame{flex:1 1 auto;min-width:0;width:100%;height:100%;border:0;background:#fff}
        .kbmq-pv-frame[data-dark="1"]{background:#1a1a1a;color-scheme:dark}
        .kbmq-pv{container-type:inline-size}
        .kbmq-pv-in{display:flex;flex:1 1 auto;width:100%;height:100%;min-width:0;min-height:0}
        .kbmq-dock{flex:none;width:320px;display:flex;flex-direction:column;overflow:auto;border-left:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family-sans,Figtree,system-ui,-apple-system,'Segoe UI',sans-serif);font-size:13px;line-height:1.45;white-space:normal}
        @container (max-width:720px){.kbmq-pv-in{flex-direction:column}.kbmq-dock{width:auto;height:45%;min-height:200px;border-left:0;border-top:1px solid var(--dsw-alias-border-l2)}}
        .kbmq-pv-wait{padding:24px;color:var(--dsw-alias-label-tertiary);font-size:13px}
        .kbmq-livepill{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:2;display:flex;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;background:var(--dsw-alias-label-primary,var(--dsw-alias-bg-base));color:var(--dsw-alias-bg-base);font-size:12px;font-weight:550;white-space:nowrap;pointer-events:none;box-shadow:0 4px 14px var(--dsw-alias-bg-mask-1)}
        @media (prefers-reduced-motion:reduce){.kbmq-tg{transition:none}}
      `
      /** The HTML renderer's entry in DSH's list of previews (ranked above DSH's own HTML view, which stays in the viewer menu). */
      const pageDefinition = () => ({ id: PREVIEW_ID, extensions: ['html', 'htm'], priority: 'extension', title: () => kt('Page, avec commentaires', 'Page, with comments'), loading: 'bytes-complete', wrap: false })


      // ── the plugin ──────────────────────────────────────────────────────────────────────────────────────────────────────
      // A source of Creations: one item per registered folder, opened on the page. While it is declared the core takes the menu row out (`foldsRow`); `home` is the way
      // into the page when there is no folder yet.
      const creationSource = () => {
        const openPage = () => { try { if (typeof window.__KB_OPEN__ === 'function') window.__KB_OPEN__({ view: ROW_ID }) } catch (e) { /* the page cannot be reached */ } }
        return {
          id: 'maquettes',
          label: { en: 'Mockups', fr: 'Maquettes' },
          desc: { en: 'Screens drawn in HTML that you edit by clicking on them: text, colours, blocks, pictures.', fr: 'Des écrans dessinés en HTML que tu modifies en cliquant dessus : textes, couleurs, blocs, images.' },
          art: 'website',
          order: 30,
          foldsRow: ROW_ID,
          load: async () => {
            const r = await getJson('/folders')
            const list = r.ok && Array.isArray(r.folders) ? r.folders : []
            return list.filter((f) => plain(f) && typeof f.id === 'string' && Array.isArray(f.pages)).map((f) => ({
              id: f.id,
              title: String(f.name || f.id),
              sub: f.pages.length + ' ' + (f.pages.length === 1 ? 'page' : 'pages'),
              mtimeMs: null,
            }))
          },
          open: openPage,
          home: openPage,
        }
      }

      // Declared once the core's registry is there: the order in which two plugins are applied is DSH's, so a registry is waited for, not assumed.
      const declareWhenReady = (ctx, label, registry, entry) => ctx.effect(() => {
        let off = null
        let timer = null
        let tries = 0
        const declare = () => {
          timer = null
          try {
            const reg = window[registry]
            if (reg && typeof reg.register === 'function') { off = reg.register(entry()); return }
          } catch (e) { return }
          tries += 1
          if (tries < MENU_TRIES) timer = setTimeout(declare, MENU_WAIT_MS)
        }
        declare()
        return () => {
          try { if (timer !== null) clearTimeout(timer) } catch (e) { /* no timers */ }
          timer = null
          tries = MENU_TRIES
          try { if (typeof off === 'function') off() } catch (e) { /* already taken back */ }
          off = null
        }
      }, label)

      const start = (ctx) => {
        try {
          const React = require('react')
          const slots = ctx.slots
          if (slots === null || slots === undefined || typeof slots.inject !== 'function') return
          const Page = build(React)
          declareWhenReady(ctx, 'kybernos-maquettes: menu row', '__KB_MENU__', () => ({ id: ROW_ID, group: 'business', icon: 'folder', label: { en: 'Mockups', fr: 'Maquettes' }, order: 50 }))
          ctx.effect(() => slots.inject(SLOT, () => slots.register({ name: SLOT, key: ROW_ID }, Page)), 'kybernos-maquettes: page')
          declareWhenReady(ctx, 'kybernos-maquettes: Creations source', '__KB_CREATIONS__', creationSource)
          mountChat(ctx, React)
          mountPreview(ctx, React)
        } catch (e) { console.warn('[kybernos-maquettes] page not mounted:', e) }
      }

      /**
       * DSH's file preview: the bar in its header (every file type), the HTML renderer, and the bar offered to Kybernos Office's own tab. Each seam
       * is optional: an engine without it keeps its plain preview.
       */
      const mountPreview = (ctx, React) => {
        let ui = null
        try { ui = buildPreview(React) } catch (e) { return }
        // To open the chat that made a file (« ⋯ »): DSH's workspace service, when it is there.
        try {
          const take = (c) => { try { const w = c && typeof c.get === 'function' ? c.get('uiWorkspace') : null; if (w) uiWs.value = w } catch (e) { /* not there */ } }
          take(ctx)
          if (uiWs.value === null && typeof ctx.inject === 'function') ctx.inject(['uiWorkspace'], take)
        } catch (e) { /* no workspace: the chat is named, not opened */ }
        try {
          ctx.effect(() => ctx.slots.inject(ACTIONS_SLOT, () => ctx.slots.register({ name: ACTIONS_SLOT, id: 'kybernos-file-bar' }, ui.FileBar)), 'kybernos-maquettes: the bar of the file preview')
        } catch (e) { /* no header slot */ }
        try {
          ctx.effect(() => {
            const api = { v: 1, Bar: ui.FileBar, Page: ui.PageBody }
            try { window.__KB_FILE_BAR__ = api; window.__KB_KABY_MODE__ = ui.kabyMode } catch (e) { /* outside a browser */ }
            return () => { try { if (window.__KB_FILE_BAR__ === api) delete window.__KB_FILE_BAR__; if (window.__KB_KABY_MODE__ === ui.kabyMode) delete window.__KB_KABY_MODE__ } catch (e) { /* already gone */ } }
          }, 'kybernos-maquettes: the bar offered to other tabs')
        } catch (e) { /* no effect */ }
        // The renderer of an HTML page: the registry of DSH's previews is provided by another plugin's apply, so it is waited for (as dsh-media-player does).
        let active = false
        const activate = (scope) => {
          if (active) return
          let registry = null
          try { registry = scope.documentPreviews } catch (e) { registry = null }
          if (registry === null || registry === undefined || typeof registry.register !== 'function') return
          active = true
          try {
            scope.effect(() => registry.register(pageDefinition()), 'kybernos-maquettes: the HTML preview entry')
            scope.effect(() => scope.slots.inject(DOC_SLOT, () => scope.slots.register({ name: DOC_SLOT, key: PREVIEW_ID }, ui.PageBody)), 'kybernos-maquettes: the HTML preview body')
          } catch (e) { console.warn('[kybernos-maquettes] HTML preview not mounted:', e) }
        }
        activate(ctx)
        if (!active && typeof ctx.inject === 'function') { try { ctx.inject(['documentPreviews'], (inner) => activate(inner)) } catch (e) { /* the polling below */ } }
        if (!active) {
          let tries = 0
          const timer = setInterval(() => { tries += 1; activate(ctx); if (active || tries > 40) clearInterval(timer) }, 250)
          ctx.effect(() => () => clearInterval(timer), 'kybernos-maquettes: waiting for the previews registry')
        }
      }

      /** The chat side: the card of the comments sent to Kaby. Each seam is optional: a build without it keeps the plain rendering. */
      const mountChat = (ctx, React) => {
        const chat = buildChat(React)
        try {
          const registerRule = (c) => {
            try {
              const ui = c !== null && c !== undefined && typeof c.get === 'function' ? c.get('uiConversation') : null
              if (ui && ui.userText && typeof ui.userText.register === 'function') ctx.effect(() => ui.userText.register(commentsRule), 'kybernos-maquettes: user-text rule kb-maq')
            } catch (e) { /* no registry: plain rendering */ }
          }
          let direct = null
          try { direct = typeof ctx.get === 'function' ? ctx.get('uiConversation') : null } catch (e) { direct = null }
          if (direct !== null && direct !== undefined) registerRule(ctx)
          else if (typeof ctx.inject === 'function') ctx.inject(['uiConversation'], registerRule)
        } catch (e) { /* rule unavailable */ }
        try {
          ctx.effect(() => ctx.slots.inject('conversation.user.text.node', () => ctx.slots.register({ name: 'conversation.user.text.node', key: 'kb-maq', priority: 200 }, chat.SentCard)), 'kybernos-maquettes: comments card')
        } catch (e) { /* no slot */ }
      }

      return {
        name: NAME,
        inject: ['slots'],
        apply: start,
        __test: { setShareCap: (v) => { shareCap = v }, emailsOf, isPerson, buildThreadKit, mentionables, mentionIn, mentionQuery, wavOf, postComment, markdownOf, voiceUrls, recorder, uiWs, buildPreview, previews, refreshPreview, attachPreview, shareFile, shareError, pageDefinition, isPagePath, SHARE_TTL_S, PREVIEW_ID, ACTIONS_SLOT, parseComments, commentsRule, buildChat, openFromChat, pendingOpen, commentError, handleBridge, askSentence, errorText, creationSource, kvOf, kvKey, KV, lang, kt, build, CSS, ROW_ID, SLOT, SANDBOX, API_OPS, MAX_IMAGE },
      }
    } catch (e) {
      console.warn('[kybernos-maquettes] disabled:', e)
      return { apply () {} }
    }
  }
})
