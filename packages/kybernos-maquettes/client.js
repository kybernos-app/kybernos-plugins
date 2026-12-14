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
        if (msg.type === 'comments-get' || msg.type === 'comment-add' || msg.type === 'comment-focus' || msg.type === 'comment-mode') {
          const c = ctx.comments
          if (!c) return bad
          if (msg.type === 'comments-get') return await c.get()
          if (msg.type === 'comment-focus') { c.focus(typeof msg.id === 'string' ? msg.id.slice(0, 20) : ''); return { ok: true } }
          if (msg.type === 'comment-mode') { c.mode(msg.on === true); return { ok: true } }
          if (!plain(msg.anchor) || typeof msg.text !== 'string' || msg.text.trim() === '') return bad
          return await c.add(file, msg.anchor, msg.text.slice(0, COMMENT_MAX))
        }
        // In DSH's preview the editor says when its Edit mode starts or ends, so the bar above it can say so too.
        if (msg.type === 'edit-mode') { if (typeof ctx.editMode === 'function') ctx.editMode(msg.on === true); return { ok: true } }
        if (msg.type === 'ask') {
          const items = Array.isArray(msg.items) ? msg.items.slice(0, ASK_MAX).filter((it) => plain(it) && typeof it.text === 'string' && it.text.trim() !== '').map((it) => ({ tag: typeof it.tag === 'string' ? it.tag.slice(0, 40) : '', text: it.text.slice(0, 2000), locked: it.locked === true })) : []
          if (items.length === 0) return bad
          const sentence = askSentence(items, { lang: ctx.lang, name: ctx.name, dir: ctx.dir, file })
          return { ok: true, opened: ctx.ask(sentence) === true }
        }
        return bad
      }

      // ── one comment thread: in the list beside the page (Maquettes) and in the preview's Comment panel ─────────────────────────────
      const buildThreadKit = (React) => {
        const h = React.createElement
        const { useState } = React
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
        return { Thread, statusLabel }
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
        const Rail = ({ threads, linked, cmode, focus, sending, note, toggleMode, sendDrafts, act, setFocus, versions = [], viewing = null, latest = 0, seen = 0, showVersion, showDiff, restore }) => {
          const drafts = threads.filter((t) => t.status === 'draft')
          const others = threads.filter((t) => t.status !== 'draft' && t.status !== 'resolved')
          const done = threads.filter((t) => t.status === 'resolved')
          const card = (t) => h(Thread, { key: t.id, t, focused: focus === t.id, act, setFocus })
          return h('aside', { className: 'kbmq-rail', 'data-kb': 'maquettes-rail', 'aria-label': kt('Commentaires', 'Comments') },
            h('div', { className: 'kbmq-railhead' }, h('h2', null, kt('Commentaires', 'Comments')),
              viewing === null ? h('button', { type: 'button', className: 'kbmq-btn sm' + (cmode ? ' primary' : ''), 'data-act': 'comment-mode', 'aria-pressed': cmode, onClick: toggleMode }, cmode ? kt('Terminer', 'Done') : kt('Commenter', 'Comment')) : null),
            h(Versions, { versions, viewing, latest, seen, showVersion, showDiff, restore }),
            linked === null ? h('p', { className: 'kbmq-note', 'data-kb': 'maquettes-unlinked' }, kt('Cette maquette n’est reliée à aucune conversation : dans la conversation, ouvre sa page dans l’aperçu à droite et clique sur « Commenter » pour envoyer tes commentaires à Kaby.', 'This mockup is linked to no chat: in the chat, open its page in the preview on the right and click “Comment” to send your comments to Kaby.')) : null,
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
          const isFile = /^f-[0-9a-f]{12}$/.test(String(data.folder || ''))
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
            this.map.set(k, { sid: String(sid || ''), path: String(path || ''), listeners: new Set(), push: null, reopen: null, st: { loaded: false, attached: false, kind: isPagePath(path) ? 'page' : 'file', id: null, here: false, threads: [], cmode: false, edit: false, note: '', panel: 0, focus: '' } })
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
      const shareFile = async (path, sessionId, ack) => {
        const bytes = await postJson('/preview/share-bytes', { path })
        if (!bytes.ok) return { ok: false, error: bytes.error || 'refused', why: bytes.why }
        const cloud = async (route, init) => {
          try {
            const res = await fetch(route, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, init))
            let data = null
            try { data = await res.json() } catch (e) { data = null }
            return plain(data) ? data : { ok: false, error: 'network' }
          } catch (e) { return { ok: false, error: 'network' } }
        }
        const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        const pushed = await cloud('/kybernos-cloud/artifacts/push', json({ content_b64: bytes.b64, filename: bytes.name, title: bytes.name, mime: bytes.mime, session_id: sessionId || '' }))
        if (pushed.connected === false) return { ok: false, error: 'not-connected' }
        const id = pushed.ok && plain(pushed.artifact) && typeof pushed.artifact.id === 'string' ? pushed.artifact.id : null
        if (id === null) return { ok: false, error: pushed.error || 'push-refused' }
        const body = { resource_type: 'artifact', resource_id: id, audience: 'link', expires_in: String(SHARE_TTL_S) }
        if (ack === true) body.acknowledge_secrets = true
        const set = await cloud('/kybernos-cloud/shares/set', json(body))
        if (!set.ok) return { ok: false, error: set.error || 'share-refused', kinds: Array.isArray(set.kinds) ? set.kinds : [] }
        const slug = plain(set.share) && typeof set.share.slug === 'string' ? set.share.slug : null
        if (slug === null) return { ok: false, error: 'share-refused' }
        const server = await cloud('/kybernos-cloud/server', { method: 'GET' })
        const web = plain(server.server) && typeof server.server.web === 'string' && server.server.web !== '' ? server.server.web : 'https://server.kybernos.app'
        return { ok: true, link: web.replace(/\/+$/, '') + '/s/' + slug, days: Math.round(SHARE_TTL_S / 86400), warnings: Array.isArray(set.warnings) ? set.warnings : [] }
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

      const buildPreview = (React) => {
        const h = React.createElement
        const { useState, useEffect, useRef } = React
        const { Thread } = buildThreadKit(React)
        const ask = (text) => { try { if (typeof window.__KB_ASK__ === 'function') return window.__KB_ASK__(text) !== false } catch (e) { /* the chat could not open */ } return false }
        const useEntry = (e) => {
          const [, setTick] = useState(0)
          useEffect(() => { const fn = () => setTick((n) => n + 1); e.listeners.add(fn); return () => { e.listeners.delete(fn) } }, [e])
          return e.st
        }
        const Icon = ({ d, size }) => h('svg', { width: size || 15, height: size || 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
        const ICON = {
          pen: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z',
          bubble: 'M4 5h16v11H9l-5 4z',
          share: 'M12 15V3M7 8l5-5 5 5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
          down: 'M7 10l5 5 5-5',
        }
        const editorFor = (name) => { try { const reg = window.__KB_EDITORS__; return reg && typeof reg.forName === 'function' ? reg.forName(name) : null } catch (e) { return null } }

        /** The panel under a button, fixed to the viewport (the pane's header clips what overflows it). Esc or a click outside closes it. */
        const Pop = ({ anchor, onClose, kb, children, width }) => {
          const box = useRef(null)
          useEffect(() => {
            const down = (ev) => { const b = box.current; const a = anchor && anchor.current; if (b && !b.contains(ev.target) && !(a && a.contains(ev.target))) onClose() }
            const key = (ev) => { if (ev.key === 'Escape') onClose() }
            try { document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key, true) } catch (e) { /* no document */ }
            return () => { try { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key, true) } catch (e) { /* no document */ } }
          }, [])
          let style = { position: 'fixed', top: 48, right: 12, width: width || 340 }
          try {
            const r = anchor && anchor.current ? anchor.current.getBoundingClientRect() : null
            const vw = window.innerWidth || 1024
            const w = Math.min(width || 340, vw - 16)
            if (r) style = { position: 'fixed', top: Math.round(r.bottom + 6), left: Math.round(Math.max(8, Math.min(r.right - w, vw - w - 8))), width: w }
          } catch (e) { /* no layout: the default place */ }
          return h('div', { ref: box, className: 'kbmq kbmq-pop', 'data-kb': kb, role: 'dialog', style }, children)
        }

        const Btn = ({ refEl, icon, label, caret, pressed, onClick, kb, count, title }) => h('button', {
          ref: refEl, type: 'button', className: 'kbmq-fb-btn' + (pressed ? ' on' : ''), 'data-kb': kb, 'aria-haspopup': caret ? 'menu' : 'dialog', 'aria-expanded': pressed === true, title: title || label, onClick,
        }, h(Icon, { d: icon }), label ? h('span', null, label) : null, count ? h('span', { className: 'kbmq-fb-count' }, String(count)) : null, caret ? h(Icon, { d: ICON.down, size: 12 }) : null)

        /** The Comment panel: the consent, then the threads of this file (or of this page's folder, the page's own first). */
        const CommentPanel = ({ e, st, close }) => {
          const [text, setText] = useState('')
          const [busy, setBusy] = useState(false)
          const page = st.kind === 'page'
          const name = baseOf(e.path)
          const mine = page ? st.threads.filter((t) => t.page === name) : st.threads
          const drafts = mine.filter((t) => t.status === 'draft')
          const open = mine.filter((t) => t.status !== 'draft' && t.status !== 'resolved')
          const done = mine.filter((t) => t.status === 'resolved')
          const act = (path, body) => actPreview(e, path, body)
          const setFocus = (id) => { previews.set(e, { focus: id }); if (e.push) e.push({ type: 'comment-focus', id }) }
          const run = async (fn) => { if (busy) return; setBusy(true); try { await fn() } finally { setBusy(false) } }
          const card = (t) => h(Thread, { key: t.id, t, focused: st.focus === t.id, act, setFocus })
          const pins = () => { const on = !st.cmode; previews.set(e, { cmode: on }); if (e.push) e.push({ type: 'comment-mode', on }); if (on) close() }
          return h('div', { className: 'kbmq-panel' },
            h('div', { className: 'kbmq-railhead' }, h('h2', null, kt('Commentaires pour Kaby', 'Comments for Kaby'))),
            st.note !== '' ? h('p', { className: 'kbmq-note', role: 'status', 'data-kb': 'preview-note' }, st.note) : null,
            !st.attached || !st.here
              ? h('div', { className: 'kbmq-group' },
                h('p', { className: 'kbmq-muted' }, st.attached
                  ? kt('Les commentaires de ce fichier vont à une autre conversation. Les relier à celle-ci ?', 'The comments of this file go to another chat. Link them to this one?')
                  : (page ? kt('Clique sur un élément de la page pour laisser une remarque à Kaby. Tes commentaires partent dans cette conversation.', 'Click an element of the page to leave Kaby a remark. Your comments go to this chat.')
                    : kt('Laisse une remarque à Kaby sur ce fichier. Tes commentaires partent dans cette conversation.', 'Leave Kaby a remark on this file. Your comments go to this chat.'))),
                h('button', { type: 'button', className: 'kbmq-btn primary sm', 'data-act': 'attach', disabled: busy, onClick: () => run(async () => { const r = await attachPreview(e); if (r.ok && r.kind === 'page') { previews.set(e, { cmode: true }); if (e.push) e.push({ type: 'comment-mode', on: true }); close() } }) },
                  st.attached ? kt('Relier à cette conversation', 'Link to this chat') : (page ? kt('Commenter la page', 'Comment on the page') : kt('Commenter ce fichier', 'Comment on this file'))))
              : null,
            st.attached && st.here && st.kind === 'page'
              ? h('button', { type: 'button', className: 'kbmq-btn sm' + (st.cmode ? ' primary' : ''), 'data-act': 'pins', 'aria-pressed': st.cmode, onClick: pins }, st.cmode ? kt('Terminer les pastilles', 'Done placing pins') : kt('Placer une pastille sur la page', 'Place a pin on the page'))
              : null,
            st.attached && st.here && st.kind === 'file'
              ? h('form', { className: 'kbmq-reply', 'data-kb': 'preview-compose', onSubmit: (ev) => { ev.preventDefault(); if (text.trim() !== '') run(async () => { const r = await act('/comments/add', { page: name, anchor: { whole: true }, text }); if (r.ok) setText('') }) } },
                h('textarea', { className: 'kbmq-input kbmq-ta', 'data-kb': 'preview-comment-text', rows: 3, value: text, placeholder: kt('Ta remarque pour Kaby sur ce fichier…', 'Your remark for Kaby on this file…'), 'aria-label': kt('Ta remarque pour Kaby', 'Your remark for Kaby'), onChange: (ev) => setText(ev.target.value) }),
                h('div', { className: 'kbmq-tacts' }, h('button', { type: 'submit', className: 'kbmq-btn sm', 'data-act': 'add', disabled: busy || text.trim() === '' }, kt('Ajouter', 'Add'))))
              : null,
            st.attached && mine.length === 0 && st.here ? h('p', { className: 'kbmq-muted', 'data-kb': 'preview-nocomment' }, page ? kt('Aucun commentaire sur cette page pour l’instant.', 'No comment on this page yet.') : kt('Aucun commentaire sur ce fichier pour l’instant.', 'No comment on this file yet.')) : null,
            drafts.length ? h('div', { className: 'kbmq-group', 'data-kb': 'preview-drafts' }, drafts.map(card),
              h('button', { type: 'button', className: 'kbmq-btn primary kbmq-send', 'data-act': 'send', disabled: busy || !st.here, onClick: () => run(async () => { const r = await act('/comments/send', {}); if (r.ok) previews.set(e, { note: kt('Envoyé à Kaby : ses réponses arrivent ici.', 'Sent to Kaby: her answers arrive here.') }) }) },
                drafts.length === 1 ? kt('Envoyer 1 commentaire à Kaby', 'Send 1 comment to Kaby') : kt('Envoyer ' + drafts.length + ' commentaires à Kaby', 'Send ' + drafts.length + ' comments to Kaby'))) : null,
            open.length ? h('div', { className: 'kbmq-group' }, open.map(card)) : null,
            done.length ? h('details', { className: 'kbmq-group kbmq-done' }, h('summary', null, kt('Résolus', 'Resolved') + ' (' + done.length + ')'), done.map(card)) : null,
            page && st.attached ? h('button', { type: 'button', className: 'kbmq-link', 'data-act': 'open-maquettes', onClick: () => { openFromChat({ folderId: st.id, page: name }); close() } }, kt('Versions et tous les commentaires : page Maquettes', 'Versions and every comment: Mockups page')) : null)
        }

        /** The Share panel: what happens said first, the link after. */
        const SharePanel = ({ e }) => {
          const [state, setState] = useState({ step: 'ask', link: '', error: '', kinds: [] })
          const page = isPagePath(e.path)
          const go = async (ack) => {
            setState({ step: 'busy', link: '', error: '', kinds: [] })
            const r = await shareFile(e.path, e.sid, ack)
            if (r.ok) {
              let copied = false
              try { if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') { await navigator.clipboard.writeText(r.link); copied = true } } catch (x) { copied = false }
              setState({ step: 'done', link: r.link, error: '', kinds: [], copied })
            } else setState({ step: 'ask', link: '', error: shareError(r), kinds: r.error === 'share_has_secrets' ? (r.kinds || []) : [] })
          }
          const days = Math.round(SHARE_TTL_S / 86400)
          return h('div', { className: 'kbmq-panel' },
            h('div', { className: 'kbmq-railhead' }, h('h2', null, kt('Partager par lien', 'Share by link'))),
            state.step !== 'done' ? h('p', { className: 'kbmq-muted', 'data-kb': 'preview-share-what' },
              kt('Le fichier « ' + baseOf(e.path) + ' » est envoyé sur ton compte Kybernos Cloud, puis un lien public est créé : toute personne qui a le lien peut le voir pendant ' + days + ' jours.', 'The file “' + baseOf(e.path) + '” is uploaded to your Kybernos Cloud account, then a public link is made: anyone with the link can see it for ' + days + ' days.'),
              page ? ' ' + kt('Une page HTML est montrée seule, sans réseau : ses images et styles rangés à côté ne suivent pas.', 'An HTML page is shown on its own, with no network: the pictures and styles beside it do not follow.') : '') : null,
            state.error !== '' ? h('p', { className: 'kbmq-note', role: 'alert', 'data-kb': 'preview-share-error' }, state.error, state.kinds.length ? ' (' + state.kinds.join(', ') + ')' : '') : null,
            state.step === 'done'
              ? h('div', { className: 'kbmq-group', 'data-kb': 'preview-share-done' },
                h('p', { className: 'kbmq-muted' }, state.copied ? kt('Lien copié. Il marche ' + days + ' jours.', 'Link copied. It works for ' + days + ' days.') : kt('Voici le lien. Il marche ' + days + ' jours.', 'Here is the link. It works for ' + days + ' days.')),
                h('input', { className: 'kbmq-input', 'data-kb': 'preview-share-link', readOnly: true, value: state.link, onFocus: (ev) => { try { ev.target.select() } catch (x) { /* no selection */ } } }))
              : h('div', { className: 'kbmq-tacts' },
                h('button', { type: 'button', className: 'kbmq-btn primary sm', 'data-act': 'share', disabled: state.step === 'busy', onClick: () => go(false) }, state.step === 'busy' ? kt('Envoi…', 'Uploading…') : kt('Envoyer et créer le lien', 'Upload and make the link')),
                state.kinds.length ? h('button', { type: 'button', className: 'kbmq-btn sm danger', 'data-act': 'share-anyway', onClick: () => go(true) }, kt('Partager quand même', 'Share anyway')) : null))
        }

        /** The three actions of the preview's header. Props: `absolutePath` (the slot's) and `sessionId` (the session scope's). */
        const FileBar = (props) => {
          const path = props && typeof props.absolutePath === 'string' ? props.absolutePath : ''
          const sid = props && typeof props.sessionId === 'string' ? props.sessionId : ''
          // Drawn above an editor that has its own Edit (Kybernos Office's tab): no second Edit (owner, 2026-12-14).
          const noEdit = props && props.noEdit === true
          const e = previews.entry(sid, path)
          const st = useEntry(e)
          const [open, setOpen] = useState('')
          const editRef = useRef(null)
          const commentRef = useRef(null)
          const shareRef = useRef(null)
          useEffect(() => { if (sid !== '' && path !== '') refreshPreview(e) }, [e])
          // While a comment waits for Kaby, her answers are read every few seconds.
          const waiting = st.threads.some((t) => t.status === 'sent')
          useEffect(() => { if (!waiting) return undefined; const timer = setInterval(() => { refreshPreview(e) }, POLL_MS); return () => clearInterval(timer) }, [e, waiting])
          // The frame asked for the panel (a pin placed, a pin clicked).
          useEffect(() => { if (st.panel > 0) setOpen('comment') }, [st.panel])
          if (path === '' || sid === '') return null
          const name = baseOf(path)
          const page = st.kind === 'page' || isPagePath(path)
          const editor = editorFor(name)
          const openCount = st.threads.filter((t) => (page ? t.page === name : true) && (t.status === 'draft' || t.status === 'sent' || t.status === 'question')).length
          const toggle = (which) => setOpen((o) => (o === which ? '' : which))
          const close = () => setOpen('')
          const editPage = async () => {
            close()
            if (!st.attached || !st.here) { const r = await attachPreview(e); if (!r.ok) { setOpen('comment'); return } }
            // The frame takes the mode now, or when its editor starts (it asks for the comments first thing: see PageBody).
            const on = !e.st.edit
            previews.set(e, { edit: on, cmode: false })
            if (e.push) e.push({ type: 'edit-mode', on })
          }
          const askKaby = async () => {
            close()
            if (page) { if (!st.attached || !st.here) { const r = await attachPreview(e); if (!r.ok) { setOpen('comment'); return } } previews.set(e, { cmode: true, edit: false }); if (e.push) e.push({ type: 'comment-mode', on: true }); return }
            setOpen('comment')
          }
          const menu = h(Pop, { anchor: editRef, onClose: close, kb: 'preview-edit-menu', width: 260 },
            h('div', { className: 'kbmq-menu', role: 'menu' },
              page ? h('button', { type: 'button', role: 'menuitem', className: 'kbmq-mi', 'data-act': 'edit-page', onClick: editPage }, h('b', null, st.edit ? kt('Terminer la modification', 'Stop editing') : kt('Modifier sur la page', 'Edit on the page')), h('span', null, kt('Clique un texte ou un bloc pour le changer.', 'Click a text or a block to change it.'))) : null,
              editor ? h('button', { type: 'button', role: 'menuitem', className: 'kbmq-mi', 'data-act': 'edit-editor', onClick: () => { close(); try { editor.open(path, name) } catch (x) { /* the editor refused */ } } }, h('b', null, kt('Ouvrir dans l’éditeur', 'Open in the editor')), h('span', null, kt('L’éditeur de Kybernos Office.', 'The Kybernos Office editor.'))) : null,
              h('button', { type: 'button', role: 'menuitem', className: 'kbmq-mi', 'data-act': 'ask-kaby', onClick: askKaby }, h('b', null, kt('Demander à Kaby', 'Ask Kaby')), h('span', null, page ? kt('Pointe un élément et dis ce qu’il faut changer.', 'Point at an element and say what to change.') : kt('Dis à Kaby ce qu’il faut changer dans ce fichier.', 'Tell Kaby what to change in this file.')))))
          return h('div', { className: 'kbmq-fb', 'data-kb': 'preview-bar', 'data-kind': page ? 'page' : 'file' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, CSS + BAR_CSS),
            noEdit ? null : h(Btn, { refEl: editRef, icon: ICON.pen, label: st.edit ? kt('En modification', 'Editing') : kt('Modifier', 'Edit'), caret: true, pressed: open === 'edit' || st.edit, kb: 'preview-edit', onClick: () => toggle('edit') }),
            noEdit ? null : h('span', { className: 'kbmq-fb-sep', 'aria-hidden': true }),
            h(Btn, { refEl: commentRef, icon: ICON.bubble, label: '', caret: true, pressed: open === 'comment' || st.cmode, kb: 'preview-comment', count: openCount, title: kt('Commentaires pour Kaby', 'Comments for Kaby'), onClick: () => toggle('comment') }),
            h(Btn, { refEl: shareRef, icon: ICON.share, label: kt('Partager', 'Share'), kb: 'preview-share', pressed: open === 'share', onClick: () => toggle('share') }),
            open === 'edit' ? menu : null,
            open === 'comment' ? h(Pop, { anchor: commentRef, onClose: close, kb: 'preview-comment-panel' }, h(CommentPanel, { e, st, close })) : null,
            open === 'share' ? h(Pop, { anchor: shareRef, onClose: close, kb: 'preview-share-panel' }, h(SharePanel, { e })) : null)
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
          const path = plain(meta) && plain(meta.value) && typeof meta.value.absolutePath === 'string' ? meta.value.absolutePath : ''
          const version = plain(meta) && plain(meta.value) && meta.value.version !== undefined ? String(meta.value.version) : ''
          const sid = props && typeof props.sessionId === 'string' ? props.sessionId : ''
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
          const openView = async () => {
            if (path === '') return
            const r = await postJson('/preview/open', { path, lang: lang() })
            if (!alive.current) return
            if (!r.ok) { setError(errorText(r)); return }
            setError(''); setView(r)
          }
          useEffect(() => { alive.current = true; e.reopen = openView; openView(); return () => { alive.current = false; if (e.reopen === openView) e.reopen = null } }, [e])
          // The file changed on the disk (Kaby, a save of the editor): the same page again, with the same token.
          const seen = useRef(version)
          useEffect(() => { if (seen.current !== version) { seen.current = version; setReload((n) => n + 1) } }, [version])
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
                editMode: (on) => previews.set(e, { edit: on }),
                comments: id === null ? null : {
                  // The editor asks for the threads when it starts: a frame that was just opened again (after the consent click, after a
                  // change on the disk) gets back the mode the bar asked for, which a message sent while it was loading has lost.
                  get: async () => {
                    const r = await getJson('/comments?folder=' + encodeURIComponent(id))
                    if (r.ok && Array.isArray(r.threads)) previews.set(e, { threads: r.threads })
                    setTimeout(() => { if (e.st.cmode) push({ type: 'comment-mode', on: true }); else if (e.st.edit) push({ type: 'edit-mode', on: true }) }, 60)
                    return r
                  },
                  add: async (file, anchor, text) => { const r = await postJson('/comments/add', { folder: id, page: file, anchor, text }); await refreshPreview(e); if (r.ok) previews.set(e, { panel: e.st.panel + 1 }); return r },
                  focus: (cid) => previews.set(e, { focus: cid, panel: e.st.panel + 1 }),
                  mode: (on) => previews.set(e, { cmode: on }),
                },
              }
              handleBridge(m, ctx).then((reply) => { try { ev.source.postMessage({ kyEdit: 1, id: m.id, reply }, '*') } catch (x) { /* the page is gone */ } })
            }
            try { window.addEventListener('message', onMessage) } catch (x) { /* no window */ }
            return () => { try { window.removeEventListener('message', onMessage) } catch (x) { /* no window */ } }
          }, [e])
          if (path === '') return h('div', { className: 'kbmq-pv-wait', 'data-kb': 'preview-wait' }, kt('Ouverture…', 'Opening…'))
          if (error !== '') return h('div', { className: 'kbmq-pv-wait', role: 'alert', 'data-kb': 'preview-error' }, error)
          if (view === null) return h('div', { className: 'kbmq-pv-wait', 'data-kb': 'preview-wait' }, kt('Ouverture…', 'Opening…'))
          return h('div', { className: 'kbmq-pv', 'data-kb': 'preview-page', 'data-registered': view.registered ? '1' : '0', 'data-cmode': st.cmode ? '1' : '0' },
            h('style', { 'data-plugin': '@local/kybernos-maquettes' }, BAR_CSS),
            h('iframe', { key: view.token + ':' + reload, ref: frame, className: 'kbmq-pv-frame', 'data-kb': 'preview-frame', src: view.url, sandbox: SANDBOX, title: kt('Page : ', 'Page: ') + view.page }))
        }
        return { FileBar, PageBody }
      }
      const BAR_CSS = `
        .kbmq-fb{display:inline-flex;align-items:center;gap:2px;flex:none}
        .kbmq-fb-btn{display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 7px;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:550;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
        .kbmq-fb-btn:hover,.kbmq-fb-btn.on{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
        .kbmq-fb-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
        .kbmq-fb-count{min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);font-size:10.5px;line-height:16px;text-align:center}
        .kbmq-fb-sep{width:1px;height:16px;margin:0 4px;background:var(--dsw-alias-border-l2)}
        .kbmq-pop{z-index:2147483000;gap:10px;max-height:min(70vh,560px);overflow:auto;padding:12px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-primary,#fff));box-shadow:0 12px 32px rgba(0,0,0,.18)}
        .kbmq-panel{display:flex;flex-direction:column;gap:10px}
        .kbmq-menu{display:flex;flex-direction:column;gap:2px}
        .kbmq-mi{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;padding:8px 10px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-align:left;cursor:pointer}
        .kbmq-mi:hover,.kbmq-mi:focus-visible{background:var(--dsw-alias-bg-layer-2);outline:none}
        .kbmq-mi b{font-weight:600}.kbmq-mi span{font-size:12px;color:var(--dsw-alias-label-tertiary)}
        .kbmq-pv{position:relative;width:100%;height:100%;min-height:0;display:flex}
        .kbmq-pv-frame{flex:1 1 auto;width:100%;height:100%;border:0;background:#fff}
        .kbmq-pv-wait{padding:24px;color:var(--dsw-alias-label-tertiary);font-size:13px}
        @media (prefers-reduced-motion:reduce){.kbmq-fb-btn{transition:none}}
      `
      /** The HTML renderer's entry in DSH's list of previews (ranked above DSH's own HTML view, which stays in the viewer menu). */
      const pageDefinition = () => ({ id: PREVIEW_ID, extensions: ['html', 'htm'], priority: 'extension', title: () => kt('Maquette (commentable)', 'Mockup (commentable)'), loading: 'bytes-complete', wrap: false })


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
        try {
          ctx.effect(() => ctx.slots.inject(ACTIONS_SLOT, () => ctx.slots.register({ name: ACTIONS_SLOT, id: 'kybernos-file-bar' }, ui.FileBar)), 'kybernos-maquettes: the bar of the file preview')
        } catch (e) { /* no header slot */ }
        try {
          ctx.effect(() => {
            const api = { v: 1, Bar: ui.FileBar }
            try { window.__KB_FILE_BAR__ = api } catch (e) { /* outside a browser */ }
            return () => { try { if (window.__KB_FILE_BAR__ === api) delete window.__KB_FILE_BAR__ } catch (e) { /* already gone */ } }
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
        __test: { buildPreview, previews, refreshPreview, attachPreview, shareFile, shareError, pageDefinition, isPagePath, SHARE_TTL_S, PREVIEW_ID, ACTIONS_SLOT, parseComments, commentsRule, buildChat, openFromChat, pendingOpen, commentError, handleBridge, askSentence, errorText, creationSource, kvOf, kvKey, KV, lang, kt, build, CSS, ROW_ID, SLOT, SANDBOX, API_OPS, MAX_IMAGE },
      }
    } catch (e) {
      console.warn('[kybernos-maquettes] disabled:', e)
      return { apply () {} }
    }
  }
})
