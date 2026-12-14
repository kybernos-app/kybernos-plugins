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
      // What the chat card asks the page to open (a folder, a page, in Comment mode); the page reads it when it mounts or when it is told.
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
          'not-linked': kt('Cette maquette n’est reliée à aucune conversation : ouvre-la depuis la carte sous la réponse de Kaby.', 'This mockup is linked to no chat: open it from the card under Kaby’s answer.'),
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
        if (msg.type === 'comments-get' || msg.type === 'comment-add' || msg.type === 'comment-focus' || msg.type === 'comment-mode') {
          const c = ctx.comments
          if (!c) return bad
          if (msg.type === 'comments-get') return await c.get()
          if (msg.type === 'comment-focus') { c.focus(typeof msg.id === 'string' ? msg.id.slice(0, 20) : ''); return { ok: true } }
          if (msg.type === 'comment-mode') { c.mode(msg.on === true); return { ok: true } }
          if (!plain(msg.anchor) || typeof msg.text !== 'string' || msg.text.trim() === '') return bad
          return await c.add(file, msg.anchor, msg.text.slice(0, COMMENT_MAX))
        }
        if (msg.type === 'ask') {
          const items = Array.isArray(msg.items) ? msg.items.slice(0, ASK_MAX).filter((it) => plain(it) && typeof it.text === 'string' && it.text.trim() !== '').map((it) => ({ tag: typeof it.tag === 'string' ? it.tag.slice(0, 40) : '', text: it.text.slice(0, 2000), locked: it.locked === true })) : []
          if (items.length === 0) return bad
          const sentence = askSentence(items, { lang: ctx.lang, name: ctx.name, dir: ctx.dir, file })
          return { ok: true, opened: ctx.ask(sentence) === true }
        }
        return bad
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

        // ── the comments beside the page ──────────────────────────────────────────────────────────────────────────────
        const STATUS = {
          draft: ['Brouillon', 'Draft'], sent: ['Envoyé à Kaby', 'Sent to Kaby'], applied: ['Appliqué', 'Applied'], question: ['Kaby demande', 'Kaby asks'],
          declined: ['Pas fait', 'Not done'], resolved: ['Résolu', 'Resolved'], lost: ['Élément introuvable', 'Element not found'],
        }
        const statusLabel = (st) => { const p = STATUS[st] || STATUS.draft; return kt(p[0], p[1]) }
        const Thread = ({ t, focused, act, setFocus }) => {
          const [text, setText] = useState('')
          const [busy, setBusy] = useState(false)
          const run = async (path, body) => { if (busy) return; setBusy(true); const r = await act(path, Object.assign({ id: t.id }, body)); setBusy(false); if (r && r.ok) setText('') }
          const canReply = t.status === 'applied' || t.status === 'question' || t.status === 'declined' || t.status === 'lost'
          return h('div', { className: 'kbmq-thread' + (focused ? ' focused' : ''), 'data-kb': 'maquettes-thread', 'data-id': t.id, 'data-status': t.status },
            h('div', { className: 'kbmq-thead' },
              h('button', { type: 'button', className: 'kbmq-pin s-' + t.status, title: kt('Montrer sur la page', 'Show on the page'), onClick: () => setFocus(t.id) }, String(t.id).replace(/^c/, '')),
              h('span', { className: 'kbmq-tlabel', title: (t.anchor && t.anchor.selector) || '' }, (t.anchor && t.anchor.label) || t.page),
              h('span', { className: 'kbmq-chip s-' + t.status }, statusLabel(t.status) + (t.status === 'applied' && t.appliedIn ? ' · v' + t.appliedIn : ''))),
            h('div', { className: 'kbmq-msgs' }, (Array.isArray(t.messages) ? t.messages : []).map((m, i) => h('p', { key: i, className: 'kbmq-msg ' + (m.who === 'kaby' ? 'kaby' : 'me') }, h('b', null, m.who === 'kaby' ? 'Kaby' : kt('Toi', 'You')), ' ', m.text))),
            t.status === 'sent' ? h('p', { className: 'kbmq-muted kbmq-wait' }, kt('Kaby lit ton commentaire…', 'Kaby is reading your comment…')) : null,
            t.status === 'draft' ? h('div', { className: 'kbmq-tacts' }, h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'delete', disabled: busy, onClick: () => run('/comments/update', { action: 'delete' }) }, kt('Supprimer', 'Delete'))) : null,
            canReply ? h('form', { className: 'kbmq-reply', onSubmit: (e) => { e.preventDefault(); if (text.trim() !== '') run('/comments/reply', { text }) } },
              h('textarea', { className: 'kbmq-input kbmq-ta', 'data-kb': 'maquettes-reply', rows: 2, value: text, placeholder: kt('Répondre à Kaby…', 'Answer Kaby…'), 'aria-label': kt('Ta réponse à Kaby', 'Your answer to Kaby'), onChange: (e) => setText(e.target.value) }),
              h('div', { className: 'kbmq-tacts' },
                h('button', { type: 'submit', className: 'kbmq-btn sm primary', 'data-act': 'reply', disabled: busy || text.trim() === '' }, kt('Envoyer', 'Send')),
                h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'resolve', disabled: busy, onClick: () => run('/comments/update', { action: 'resolve' }) }, kt('Résolu', 'Resolved')))) : null,
            t.status === 'resolved' ? h('div', { className: 'kbmq-tacts' }, h('button', { type: 'button', className: 'kbmq-btn sm', 'data-act': 'reopen', disabled: busy, onClick: () => run('/comments/update', { action: 'reopen' }) }, kt('Rouvrir', 'Reopen'))) : null)
        }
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
        const Rail = ({ threads, linked, cmode, focus, sending, note, toggleMode, sendDrafts, act, setFocus, versions = [], viewing = null, latest = 0, seen = 0, showVersion, showDiff, restore }) => {
          const drafts = threads.filter((t) => t.status === 'draft')
          const others = threads.filter((t) => t.status !== 'draft' && t.status !== 'resolved')
          const done = threads.filter((t) => t.status === 'resolved')
          const card = (t) => h(Thread, { key: t.id, t, focused: focus === t.id, act, setFocus })
          return h('aside', { className: 'kbmq-rail', 'data-kb': 'maquettes-rail', 'aria-label': kt('Commentaires', 'Comments') },
            h('div', { className: 'kbmq-railhead' }, h('h2', null, kt('Commentaires', 'Comments')),
              viewing === null ? h('button', { type: 'button', className: 'kbmq-btn sm' + (cmode ? ' primary' : ''), 'data-act': 'comment-mode', 'aria-pressed': cmode, onClick: toggleMode }, cmode ? kt('Terminer', 'Done') : kt('Commenter', 'Comment')) : null),
            h(Versions, { versions, viewing, latest, seen, showVersion, showDiff, restore }),
            linked === null ? h('p', { className: 'kbmq-note', 'data-kb': 'maquettes-unlinked' }, kt('Cette maquette n’est reliée à aucune conversation : ouvre-la depuis la carte sous la réponse de Kaby pour lui envoyer tes commentaires.', 'This mockup is linked to no chat: open it from the card under Kaby’s answer to send her your comments.')) : null,
            note !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'maquettes-note' }, note) : null,
            threads.length === 0 ? h('p', { className: 'kbmq-muted', 'data-kb': 'maquettes-nocomment' }, kt('Clique sur « Commenter », puis sur un élément de la page, et écris ta remarque pour Kaby.', 'Click “Comment”, then an element of the page, and write your remark for Kaby.')) : null,
            drafts.length ? h('div', { className: 'kbmq-group', 'data-kb': 'maquettes-drafts' }, drafts.map(card),
              h('button', { type: 'button', className: 'kbmq-btn primary kbmq-send', 'data-act': 'send', disabled: sending || linked === null, onClick: sendDrafts },
                drafts.length === 1 ? kt('Envoyer 1 commentaire à Kaby', 'Send 1 comment to Kaby') : kt('Envoyer ' + drafts.length + ' commentaires à Kaby', 'Send ' + drafts.length + ' comments to Kaby'))) : null,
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
            add: async (file, anchor, text) => {
              const s0 = live.current
              if (s0 === null) return { ok: false, error: 'closed' }
              const r = await postJson('/comments/add', { folder: s0.id, page: file, anchor, text })
              if (r.ok) await loadThreads(s0.id)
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
          // The chat card asked for a folder: open it (in Comment mode when asked) once the list is there.
          const takeOpen = useCallback(async () => {
            const want = pendingOpen.value
            if (want === null || !plain(want) || typeof want.folderId !== 'string') return
            pendingOpen.value = null
            await open({ id: want.folderId, name: want.name || want.folderId, dir: want.dir || '' }, want.page)
            if (want.comment === true && alive.current) { setCmode(true); setTimeout(() => push({ type: 'comment-mode', on: true }), 900) }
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

          const title = h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-titlerow kbmq-titlerow' },
            session !== null ? h('button', { type: 'button', className: 'kbmq-ib', 'data-kb': 'maquettes-back', title: kt('Retour à la liste', 'Back to the list'), 'aria-label': kt('Retour à la liste', 'Back to the list'), onClick: () => { setSession(null); refresh() } }, h(Icon, { d: ICON.back, size: 18 })) : null,
            h('h1', { className: 'kb6-title' }, session !== null ? session.name : kt('Maquettes', 'Mockups')),
            session === null ? help() : null))

          if (session !== null) {
            return h('div', { className: 'kbmq kbmq-edit', 'data-kb': 'maquettes-page', 'data-screen': 'edit' },
              h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS),
              title,
              session.pages.length > 1 ? h('div', { className: 'kbmq-pages', role: 'tablist', 'data-kb': 'maquettes-pages' }, session.pages.map((p) => h('button', { key: p, type: 'button', role: 'tab', 'aria-selected': p === session.page, className: 'kbmq-tab', 'data-page': p, onClick: () => { if (p !== session.page) open({ id: session.id, name: session.name, dir: session.dir }, p) } }, p))) : null,
              error !== '' ? h('div', { className: 'kbmq-banner', role: 'alert', 'data-kb': 'maquettes-error' }, error) : null,
              h('div', { className: 'kbmq-split' },
                h('iframe', { key: session.token, ref: frame, className: 'kbmq-frame', 'data-kb': 'maquettes-frame', src: session.url, sandbox: SANDBOX, title: kt('Maquette : ', 'Mockup: ') + session.name + ' — ' + session.page }),
                h(Rail, { threads, linked, cmode, focus, sending, note, toggleMode, sendDrafts, act, setFocus: (id) => { setFocus(id); push({ type: 'comment-focus', id }) },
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
        .kbmq-thread{display:flex;flex-direction:column;gap:6px;padding:10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent)}
        .kbmq-thread.focused{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 1px var(--dsw-alias-brand-primary)}
        .kbmq-thead{display:flex;align-items:center;gap:8px;min-width:0}
        .kbmq-pin{flex:none;width:22px;height:22px;border-radius:11px 11px 11px 3px;border:none;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary-foreground);font-size:11px;font-weight:650;cursor:pointer}
        .kbmq-pin.s-sent{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
        .kbmq-pin.s-applied{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-state-success-primary);box-shadow:inset 0 0 0 2px var(--dsw-alias-state-success-primary)}.kbmq-pin.s-question{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-primary-foreground)}.kbmq-pin.s-declined,.kbmq-pin.s-lost,.kbmq-pin.s-resolved{background:var(--dsw-alias-label-tertiary);color:var(--dsw-alias-label-primary-foreground)}
        .kbmq-tlabel{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550}
        .kbmq-chip{flex:none;font-size:11px;padding:1px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
        .kbmq-chip.s-applied{color:var(--dsw-alias-state-success-primary)}.kbmq-chip.s-question{color:var(--dsw-alias-state-business-primary)}
        .kbmq-msgs{display:flex;flex-direction:column;gap:4px}
        .kbmq-msg{margin:0;font-size:12.5px;overflow-wrap:anywhere;white-space:pre-wrap}
        .kbmq-msg b{font-weight:650}.kbmq-msg.kaby b{color:var(--dsw-alias-brand-primary)}
        .kbmq-wait{margin:0;font-size:12px}
        .kbmq-tacts{display:flex;gap:6px;flex-wrap:wrap}
        .kbmq-reply{display:flex;flex-direction:column;gap:6px}
        .kbmq-ta{flex:none;height:auto;min-height:52px;padding:8px 10px;resize:vertical;font:inherit}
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
          const label = head[3].split(' · ').filter((x) => !/^(page |selector |text « )/.test(x))[0] || ''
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
          const title = n === 1 ? kt('1 commentaire envoyé à Kaby', '1 comment sent to Kaby') : kt(n + ' commentaires envoyés à Kaby', n + ' comments sent to Kaby')
          if (props.ellipsis === true || props.interactive === false) return h('span', { className: 'kbmq-chat-inline', 'data-kb': 'maquettes-chat-inline' }, title + (data.name ? ' · ' + data.name : ''))
          return h('div', { className: 'kbmq-chat', 'data-kb': 'maquettes-chat-sent', 'data-folder': data.folder },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CHAT_CSS),
            h('div', { className: 'kbmq-chat-top' }, h('b', null, title), h('span', null, (data.name ? '« ' + data.name + ' » · ' : '') + data.version)),
            h('ol', { className: 'kbmq-chat-list' }, data.items.slice(0, 12).map((it) => h('li', { key: it.id }, h('span', { className: 'kbmq-chat-pin' }, it.id.replace(/^c/, '')), h('span', null, it.label ? h('i', null, it.label + ' — ') : null, it.text.length > 160 ? it.text.slice(0, 160) + '…' : it.text)))),
            h('button', { type: 'button', className: 'kbmq-chat-btn', 'data-act': 'open-mockup', onClick: () => openFromChat({ folderId: data.folder, page: data.items[0] && data.items[0].page ? data.items[0].page : undefined }) }, kt('Ouvrir la maquette', 'Open the mockup')))
        }
        /**
         * Under the answer of a turn in which Kaby's tools wrote a `.html` page: a card with the page, and « Open » / « Comment ». The props are the
         * flow slot's (`{ turn, seq, sessionId }`: `seq` is the turn's closing sequence number, the one the host recorded at `turn/end`). The click is the
         * person's consent: it registers the folder (if it is not yet) and links it to this chat, then opens the Maquettes page on it.
         */
        const PagesCard = (props) => {
          const sessionId = props && typeof props.sessionId === 'string' ? props.sessionId : ''
          // The host records the seq of the turn's END event (`turn/end`); the slot's own `seq` is the seq of the turn's last node (measured on
          // 0.3.0-rc.1: 24 against 27). The turn location carries the end event: read it first, the slot's seq only when it is not there.
          const loc = props && props.turn && typeof props.turn === 'object' ? props.turn : null
          const seq = loc && loc.end && typeof loc.end.seq === 'number' ? loc.end.seq : (props && typeof props.seq === 'number' ? props.seq : null)
          const turnNo = loc && typeof loc.turn === 'number' ? loc.turn : (props && typeof props.turn === 'number' ? props.turn : null)
          const [data, setData] = React.useState(() => chatPages.get(sessionId))
          const [busy, setBusy] = React.useState('')
          const [err, setErr] = React.useState('')
          React.useEffect(() => {
            if (sessionId === '') return undefined
            const stop = chatPages.subscribe(sessionId, () => setData(chatPages.get(sessionId)))
            chatPages.load(sessionId, seq)
            // The host records a turn when its end event arrives, which can come just after this card is drawn: ask again shortly.
            const timers = [1500, 5000].map((ms) => setTimeout(() => { chatPages.load(sessionId, seq) }, ms))
            return () => { stop(); for (const t of timers) clearTimeout(t) }
          }, [sessionId, seq])
          if (sessionId === '' || data === null || !Array.isArray(data.turns)) return null
          const turn = data.turns.find((t) => (seq !== null && t.endSeq === seq)) || (seq === null && turnNo !== null ? data.turns.find((t) => t.turn === turnNo) : null)
          if (!turn || !Array.isArray(turn.files) || turn.files.length === 0) return null
          const go = async (f, comment) => {
            if (busy !== '') return
            setBusy(f.path); setErr('')
            let folderId = f.folderId
            if (!f.linked) {
              const r = await postJson('/comments/link', { sessionId, path: f.path })
              if (!r.ok) { setBusy(''); setErr(errorText(r)); return }
              folderId = r.id
              chatPages.load(sessionId, null, true)
            }
            setBusy('')
            openFromChat({ folderId, page: f.page, name: f.name, dir: f.dir, comment })
          }
          return h('div', { className: 'kbmq-chat kbmq-pages-card', 'data-kb': 'maquettes-chat-pages' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CHAT_CSS),
            turn.files.slice(0, 6).map((f) => h('div', { key: f.path, className: 'kbmq-pc-row', 'data-path': f.path },
              h('span', { className: 'kbmq-pc-tile', 'aria-hidden': true }, h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 9h16M8 13h8M8 17h5' }))),
              h('div', { className: 'kbmq-pc-name' }, h('b', { title: f.path }, f.name + ' / ' + f.page),
                h('span', null, f.linked
                  ? [f.versions ? 'v' + f.versions : '', f.open ? (f.open === 1 ? kt('1 commentaire ouvert', '1 open comment') : kt(f.open + ' commentaires ouverts', f.open + ' open comments')) : kt('aucun commentaire', 'no comment')].filter(Boolean).join(' · ')
                  : kt('Maquette dessinée par Kaby', 'Mockup drawn by Kaby'))),
              h('div', { className: 'kbmq-pc-acts' },
                h('button', { type: 'button', className: 'kbmq-chat-btn', 'data-act': 'open', disabled: busy !== '', onClick: () => go(f, false) }, kt('Ouvrir', 'Open')),
                h('button', { type: 'button', className: 'kbmq-chat-btn primary', 'data-act': 'comment', disabled: busy !== '', onClick: () => go(f, true) }, kt('Commenter', 'Comment'))))),
            err !== '' ? h('p', { className: 'kbmq-pc-err', role: 'alert' }, err) : null)
        }
        return { SentCard, PagesCard }
      }
      // The pages Kaby wrote, per chat: one read for all the cards of a chat, again when a turn the list does not know yet shows up.
      const chatPages = {
        data: new Map(), listeners: new Map(), inflight: new Map(),
        get (sid) { return this.data.has(sid) ? this.data.get(sid) : null },
        subscribe (sid, fn) { if (!this.listeners.has(sid)) this.listeners.set(sid, new Set()); this.listeners.get(sid).add(fn); return () => { const set = this.listeners.get(sid); if (set) set.delete(fn) } },
        async load (sid, seq, force) {
          const known = this.get(sid)
          const has = known !== null && (seq === null || seq === undefined || known.turns.some((t) => t.endSeq === seq) || known.turns.some((t) => t.endSeq > seq))
          if (has && force !== true) return
          if (this.inflight.has(sid)) return this.inflight.get(sid)
          const run = (async () => {
            const r = await getJson('/chat-pages?sessionId=' + encodeURIComponent(sid))
            if (r.ok && Array.isArray(r.turns)) { this.data.set(sid, { turns: r.turns }); for (const fn of Array.from(this.listeners.get(sid) || [])) { try { fn() } catch (e) { /* one bad listener */ } } }
          })()
          this.inflight.set(sid, run)
          try { await run } finally { this.inflight.delete(sid) }
        },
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
        .kbmq-pages-card{margin-top:8px;gap:6px}
        .kbmq-pc-row{display:flex;align-items:center;gap:10px;min-width:0}
        .kbmq-pc-tile{flex:none;display:inline-grid;place-items:center;width:34px;height:34px;border-radius:9px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
        .kbmq-pc-name{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
        .kbmq-pc-name b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.kbmq-pc-name span{color:var(--dsw-alias-label-tertiary);font-size:12px}
        .kbmq-pc-acts{flex:none;display:flex;gap:6px}
        .kbmq-chat-btn.primary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary-foreground)}
        .kbmq-chat-btn[disabled]{opacity:.5;cursor:not-allowed}
        .kbmq-pc-err{margin:0;font-size:12px;color:var(--dsw-alias-state-error-primary)}
      `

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
        } catch (e) { console.warn('[kybernos-maquettes] page not mounted:', e) }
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
        try {
          ctx.effect(() => ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({ name: 'conversation.chat.turnTail', id: 'kybernos-maquettes-pages', order: 55 }, chat.PagesCard)), 'kybernos-maquettes: card of the pages Kaby wrote')
        } catch (e) { /* no flow slot: no card, nothing breaks */ }
      }

      return {
        name: NAME,
        inject: ['slots'],
        apply: start,
        __test: { parseComments, commentsRule, buildChat, chatPages, openFromChat, pendingOpen, commentError, handleBridge, askSentence, errorText, creationSource, kvOf, kvKey, KV, lang, kt, build, CSS, ROW_ID, SLOT, SANDBOX, API_OPS, MAX_IMAGE },
      }
    } catch (e) {
      console.warn('[kybernos-maquettes] disabled:', e)
      return { apply () {} }
    }
  }
})
