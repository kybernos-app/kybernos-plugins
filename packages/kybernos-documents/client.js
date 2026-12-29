// ═══════════════════════════════════════════════════════
// kybernos-documents — browser half: the « Documents » page, what Kaby filed for the person (photos, PDFs, notes they sent it) in its knowledge folder.
//
// A tree of folders on the left, the files of the folder on the right as a grid of previews or a list, a « Favoris » view, a « Récents » view, a « Corbeille », and a side
// panel with a larger preview and the file's facts. Kaby files with its tool `kaby_file`, and the person can do everything by hand too: add files (button, or drop them on the
// page or on a folder), make a folder, move a file or a folder (menu, or drag it onto a folder), rename, put a file in the trash and take it back, star a file, and put the
// folders in the order they like (drop one between two others). Every change says what it did and can be undone; nothing is ever written over another file (the host refuses or
// numbers a name), and a file only leaves for good when the trash is emptied.
//
// It declares its row in the menu (`window.__KB_MENU__`) and mounts the page on the keyed slot `main.kybernos-business`. The factory always returns a
// plugin: on any error it is a disabled one.
// ═══════════════════════════════════════════════════════

window.__ModuleLoader__.load({
  id: '@local/kybernos-documents',
  factory: (require) => {
    try {
      const NAME = 'kybernos-documents'
      const BASE = '/kybernos-documents'
      const ROW_ID = 'kaby-docs'
      const SLOT = 'main.kybernos-business'
      const MENU_WAIT_MS = 250
      const MENU_TRIES = 120
      const TEXT_PREVIEW = 4000
      const MAX_DEPTH = 4
      const RECENT_MAX = 60
      const FAV = '\u0000fav'
      const TRASH = '\u0000trash'
      // The Knowledge Base's folders (kybernos-knowledge), shown in this page since 2026-12-08: it was a Settings page that said the same thing as Documents.
      const KNOW = '\u0000know'
      const knowPage = () => { try { const k = window.__KB_KNOWLEDGE__; return k !== undefined && k !== null && typeof k.Page === 'function' ? k.Page : null } catch (e) { return null } }
      const INBOX = 'Inbox'
      const TIP_KEY = 'kybernos.documents.tip'

      const lang = () => {
        try {
          const s = String((window.__KB_LANG_RESOLVE__ && window.__KB_LANG_RESOLVE__()) || '')
          return (s === 'kybernos' || s.split(/[-_]/)[0] === 'fr') ? 'fr' : 'en'
        } catch (e) { return 'en' }
      }
      const kt = (fr, en) => (lang() === 'fr' ? fr : en)
      const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

      // ── the host ─────────────────────────────────────────────────────────────────
      const send = async (path, init) => {
        try {
          const res = await fetch(BASE + path, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, init))
          let data = null
          try { data = await res.json() } catch (e) { data = null }
          if (plain(data) && typeof data.ok === 'boolean') return data
          return { ok: false, error: res.status === 401 ? 'sign-in required' : (res.status === 403 ? 'origin refused' : 'network') }
        } catch (e) { return { ok: false, error: 'network' } }
      }
      const post = (path, body) => send(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      const fileUrl = (path) => BASE + '/file?path=' + encodeURIComponent(path)
      const errorText = (r) => {
        const code = r && r.error
        if (code === 'sign-in required') return kt('Ta session a expiré : recharge la page pour te reconnecter.', 'Your session has expired: reload the page to sign in again.')
        if (code === 'origin refused') return kt('Cette page n’est pas ouverte depuis l’adresse de ton ordinateur.', 'This page is not open from your computer’s own address.')
        if (code === 'network') return kt('Le serveur local ne répond pas. Réessaie dans un instant.', 'The local server does not answer. Try again in a moment.')
        if (code === 'too-many') return kt('Trop de favoris : retires-en un d’abord.', 'Too many favourites: remove one first.')
        if (code === 'too-large') return kt('Ce fichier dépasse 20 Mo.', 'This file is over 20 MB.')
        if (code === 'not-allowed') return kt('Les programmes et les scripts ne sont pas rangés ici.', 'Programs and scripts are not filed here.')
        if (code === 'bad-name' || code === 'empty') return kt('Ce nom ne peut pas être utilisé tel quel.', 'This name cannot be used as it is.')
        if (code === 'not-found') return kt('Ce fichier n’est plus là.', 'This file is no longer there.')
        if (code === 'exists') return kt('Il y a déjà quelque chose de ce nom ici.', 'Something with that name is already here.')
        if (code === 'into-itself') return kt('Un dossier ne peut pas entrer dans lui-même.', 'A folder cannot go inside itself.')
        if (code === 'too-deep') return kt('Les dossiers vont sur ' + MAX_DEPTH + ' niveaux au plus : c’est ce que Kaby sait lire.', 'Folders go ' + MAX_DEPTH + ' levels deep at most: that is what Kaby can read.')
        if (code === 'not-empty') return kt('Ce dossier n’est pas vide : vide-le d’abord.', 'This folder is not empty: empty it first.')
        if (code === 'protected') return kt('Le dossier « À ranger » reste où il est : c’est là qu’arrivent les envois.', 'The “To file” folder stays where it is: that is where what you send arrives.')
        if (code === 'trash-full') return kt('La corbeille est pleine : vide-la d’abord.', 'The trash is full: empty it first.')
        return kt('Ça n’a pas marché.', 'That did not work.')
      }

      // ── pure helpers (tested) ───────────────────────────────────────────────────────
      const sizeText = (n) => (typeof n !== 'number' || n < 0 ? '' : n < 1024 ? n + kt(' o', ' B') : n < 1048576 ? Math.round(n / 1024) + kt(' Ko', ' KB') : (n / 1048576).toFixed(1).replace('.', lang() === 'fr' ? ',' : '.') + kt(' Mo', ' MB'))
      const dateText = (iso) => {
        try { return new Date(iso).toLocaleDateString(lang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) } catch (e) { return '' }
      }
      const KIND_LABEL = { image: ['Photo', 'Photo'], pdf: ['PDF', 'PDF'], text: ['Note', 'Note'], sheet: ['Tableur', 'Spreadsheet'], doc: ['Document', 'Document'], slides: ['Présentation', 'Slides'], audio: ['Audio', 'Audio'], video: ['Vidéo', 'Video'], link: ['Lien', 'Link'], other: ['Fichier', 'File'] }
      const kindText = (k) => { const l = KIND_LABEL[k] || KIND_LABEL.other; return kt(l[0], l[1]) }
      const baseOf = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1) }
      const parentOf = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i) }
      const joinPath = (parent, name) => (parent === '' ? name : parent + '/' + name)
      const depthOf = (p) => (p === '' ? 0 : p.split('/').length)
      /** The name a folder is shown under: the folder `Inbox` is « À ranger ». */
      const shownName = (path) => (path === INBOX ? kt('À ranger', 'To file') : baseOf(path))
      /** The folders whose parent is `parent` (in the order the person gave them, the others after, by name), the files in `parent`, and how many files are under each folder (all levels). */
      const shape = (data) => {
        const folders = Array.isArray(data && data.folders) ? data.folders : []
        const files = Array.isArray(data && data.files) ? data.files : []
        const order = plain(data && data.order) ? data.order : {}
        const count = {}
        for (const f of files) {
          let p = f.parent
          while (typeof p === 'string' && p !== '') { count[p] = (count[p] || 0) + 1; const i = p.lastIndexOf('/'); p = i < 0 ? '' : p.slice(0, i) }
        }
        const rank = (parent, name) => { const i = (Array.isArray(order[parent]) ? order[parent] : []).indexOf(name); return i < 0 ? 1e9 : i }
        return {
          folders, files, count,
          kids: (parent) => folders.filter((f) => f.parent === parent).sort((a, b) => rank(parent, a.name) - rank(parent, b.name) || a.name.localeCompare(b.name)),
          filesIn: (parent) => files.filter((f) => f.parent === parent),
          under: (path) => files.filter((f) => f.path.startsWith(path + '/')),
          favorites: () => files.filter((f) => f.favorite === true),
          recent: () => files.filter((f) => f.parent !== INBOX).sort((a, b) => String(b.mtime).localeCompare(String(a.mtime))).slice(0, RECENT_MAX),
        }
      }
      /** What the search finds: files whose name holds every word, folders too, case and accents ignored. */
      const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      const matches = (name, q) => { const words = fold(q).split(/\s+/).filter(Boolean); const n = fold(name); return words.every((w) => n.indexOf(w) >= 0) }
      /** Where on a row a drop falls: its top part puts a folder before it, its bottom part after it, its middle inside it. `p` is 0..1 along the row. */
      const zoneOf = (p) => (p < 0.28 ? 'before' : (p > 0.72 ? 'after' : 'into'))
      /** The names of a folder's sub-folders with `name` taken out and put before or after `target`. */
      const reorderNames = (names, name, target, pos) => {
        const rest = names.filter((n) => n !== name)
        const i = rest.indexOf(target)
        if (i < 0) return names.slice()
        rest.splice(pos === 'before' ? i : i + 1, 0, name)
        return rest
      }
      /** Why the folder at `from` cannot go into the folder `to` (`''` is the top), or null: the host says the same. */
      const folderMoveError = (folders, from, to) => {
        if (from === INBOX) return 'protected'
        if (to === from || to.startsWith(from + '/')) return 'into-itself'
        if (parentOf(from) === to) return null
        let height = 1
        for (const f of folders) if (f.path.startsWith(from + '/')) height = Math.max(height, depthOf(f.path) - depthOf(from) + 1)
        if (depthOf(to) + height > MAX_DEPTH) return 'too-deep'
        if (folders.some((f) => f.parent === to && f.name === baseOf(from))) return 'exists'
        return null
      }
      /** The folder a new file goes to when it is added from the page: the open folder, else « Inbox ». */
      const addTarget = (cwd) => (cwd === '' || cwd === FAV || cwd === TRASH ? INBOX : cwd)

      // ── the page ─────────────────────────────────────────────────────────────────────
      const build = (React) => {
        const h = React.createElement
        const { useState, useEffect, useCallback, useRef } = React
        const Icon = ({ d, size }) => h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
        const ICON = {
          folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
          folderPlus: 'M12 10v6M9 13h6M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
          moveTo: 'M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.7.9l.8 1.2a2 2 0 0 0 1.7.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1M2 13h10M9 16l3-3-3-3',
          star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
          grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
          list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
          close: 'M6 6l12 12M18 6L6 18',
          down: 'M12 4v12M6 10l6 6 6-6M5 20h14',
          open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
          search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
          chevron: 'M9 6l6 6-6 6',
          file: 'M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5',
          image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
          chat: 'M4 5h16v11H8l-4 4z',
          upload: 'M12 16V4M6 10l6-6 6 6M5 20h14',
          more: 'M5 12h.01M12 12h.01M19 12h.01',
          trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',
          pencil: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
          eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
          eyeOff: 'M10.7 5.1A10.7 10.7 0 0 1 22 12a10.7 10.7 0 0 1-1.5 2.5M14.1 14.2a3 3 0 0 1-4.2-4.2M17.5 17.5A10.7 10.7 0 0 1 2 12a10.7 10.7 0 0 1 4.5-5.1M2 2l20 20',
          inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
          clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
          undo: 'M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13',
          arrowUp: 'M5 12l7-7 7 7M12 19V5',
          arrowDown: 'M12 5v14M19 12l-7 7-7-7',
          grip: 'M9 4v2M9 11v2M9 18v2M15 4v2M15 11v2M15 18v2',
          check: 'M5 12l5 5 9-10',
          book: 'M2 5.5c3-1 6.5-1 10 1.5 3.5-2.5 7-2.5 10-1.5V19c-3-1-6.5-1-10 1-3.5-2-7-2-10-1zM12 7v13',
        }
        const kindIcon = (k) => (k === 'image' ? ICON.image : ICON.file)
        /** A row that is a button for the keyboard and the screen reader but a plain box for the browser, so it can be dragged in every browser. */
        const boxBtn = (onActivate) => ({ role: 'button', tabIndex: 0, onClick: onActivate, onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivate(e) } } })
        const phone = () => { try { return window.matchMedia('(max-width:720px)').matches } catch (e) { return false } }

        /** The first lines of a text file, fetched once per path. */
        const TextPreview = ({ path, big }) => {
          const [text, setText] = useState(null)
          useEffect(() => {
            let alive = true
            fetch(fileUrl(path), { credentials: 'same-origin', cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { if (alive) setText(String(t).slice(0, TEXT_PREVIEW)) }).catch(() => { if (alive) setText('') })
            return () => { alive = false }
          }, [path])
          return h('pre', { className: 'kbdoc-text' + (big ? ' big' : '') }, text === null ? '' : text)
        }
        const Preview = ({ f, big }) => {
          if (f.kind === 'image') return h('img', { className: 'kbdoc-img', src: fileUrl(f.path), alt: '', loading: 'lazy', draggable: false })
          if (f.kind === 'text') return h(TextPreview, { path: f.path, big })
          return h('span', { className: 'kbdoc-glyph' }, h(Icon, { d: kindIcon(f.kind), size: big ? 40 : 26 }), h('span', { className: 'kbdoc-ext' }, (f.name.split('.').pop() || '').toUpperCase().slice(0, 5)))
        }

        /** A box over the page: a title, what it is about, its content, and the two buttons. Escape and a click outside close it. */
        const Modal = ({ title, sub, okLabel, danger, canOk, onOk, onClose, children }) => {
          useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose() }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k) }, [onClose])
          return h('div', { className: 'kbdoc-veil', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose() } },
            h('div', { className: 'kbdoc-dlg', role: 'dialog', 'aria-modal': true, 'aria-label': title },
              h('h3', null, title), sub ? h('p', { className: 'kbdoc-sd' }, sub) : null, children,
              h('div', { className: 'kbdoc-acts' },
                h('button', { type: 'button', className: 'kbdoc-btn', onClick: onClose }, kt('Annuler', 'Cancel')),
                okLabel ? h('button', { type: 'button', className: 'kbdoc-btn primary' + (danger ? ' danger' : ''), disabled: canOk === false, 'data-kb': 'documents-dialog-ok', onClick: onOk }, okLabel) : null)))
        }
        const NameDialog = ({ title, label, initial, okLabel, extra, onSubmit, onClose }) => {
          const [v, setV] = useState(initial || '')
          const ref = useRef(null)
          useEffect(() => { try { ref.current.focus(); ref.current.select() } catch (e) { /* no focus */ } }, [])
          const go = () => { if (v.trim() !== '') onSubmit(v.trim()) }
          return h(Modal, { title, okLabel, canOk: v.trim() !== '', onOk: go, onClose },
            h('label', { className: 'kbdoc-fl' }, label, h('input', { ref, type: 'text', className: 'kbdoc-in', value: v, onChange: (e) => setV(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') go() } })), extra)
        }
        const PickDialog = ({ title, sub, rows, okLabel, onPick, onClose }) => {
          const [chosen, setChosen] = useState(null)
          return h(Modal, { title, sub, okLabel, canOk: chosen !== null, onOk: () => onPick(chosen), onClose },
            h('div', { className: 'kbdoc-pick', role: 'listbox' }, rows.map((r) => h('button', { key: r.path, type: 'button', role: 'option', 'aria-selected': chosen === r.path, disabled: r.disabled, title: r.why || undefined, className: 'kbdoc-tn' + (chosen === r.path ? ' on' : ''), style: { paddingLeft: (8 + r.depth * 16) + 'px' }, onClick: () => setChosen(r.path) },
              h(Icon, { d: ICON.folder, size: 15 }), h('span', { className: 'kbdoc-nm' }, r.label), r.here ? h('span', { className: 'kbdoc-ct' }, kt('ici', 'here')) : null))))
        }

        const Page = () => {
          const [data, setData] = useState(null)
          const [trash, setTrash] = useState([])
          const [kb, setKb] = useState({ available: false, linked: false })
          const [error, setError] = useState('')
          const [cwd, setCwd] = useState('')
          const [open, setOpen] = useState({})
          const [view, setView] = useState(() => { try { return localStorage.getItem('kybernos.documents.view') === 'list' ? 'list' : 'grid' } catch (e) { return 'grid' } })
          const [q, setQ] = useState('')
          const [hits, setHits] = useState({})
          const [peek, setPeek] = useState(null)
          const [busy, setBusy] = useState(false)
          const [menu, setMenu] = useState(null)
          const [dlg, setDlg] = useState(null)
          const [toast, setToast] = useState(null)
          const [tipOff, setTipOff] = useState(() => { try { return localStorage.getItem(TIP_KEY) === '0' } catch (e) { return false } })
          const [dragging, setDragging] = useState(null)
          const [hover, setHover] = useState(null)
          const [filesOver, setFilesOver] = useState(false)
          const picker = useRef(null)
          const chatPicker = useRef(null)
          const alive = useRef(true)
          const drag = useRef(null)
          const toastTimer = useRef(null)
          const live = useRef({})
          // The page's own width (not the window's: the app's sidebar takes a part of it) decides whether the preview is a column or a sheet over the list.
          const pageRef = useRef(null)
          const [narrow, setNarrow] = useState(false)
          useEffect(() => {
            const el = pageRef.current
            if (!el || typeof ResizeObserver !== 'function') return undefined
            const ro = new ResizeObserver((es) => { try { setNarrow(es[0].contentRect.width <= 960) } catch (e) { /* no layout */ } })
            ro.observe(el)
            return () => { try { ro.disconnect() } catch (e) { /* gone */ } }
          }, [])
          live.current = { cwd, busy, data }

          const refresh = useCallback(async () => {
            const [r, t, k] = await Promise.all([send('/list', { method: 'GET' }), send('/trash-list', { method: 'GET' }), send('/index-state', { method: 'GET' })])
            if (!alive.current) return
            if (k.ok) setKb(k)
            if (r.ok) { setData(r); setError('') } else setError(errorText(r))
            if (t.ok && Array.isArray(t.items)) setTrash(t.items)
          }, [])
          useEffect(() => { alive.current = true; refresh(); return () => { alive.current = false; try { clearTimeout(toastTimer.current) } catch (e) { /* no timers */ } } }, [refresh])
          const setViewKept = (v) => { setView(v); try { localStorage.setItem('kybernos.documents.view', v) } catch (e) { /* no storage */ } }
          const say = (text, label, fn) => {
            try { clearTimeout(toastTimer.current) } catch (e) { /* no timers */ }
            setToast({ text, label, fn })
            toastTimer.current = setTimeout(() => { if (alive.current) setToast(null) }, label ? 7000 : 3000)
          }
          const closeTip = () => { setTipOff(true); try { localStorage.setItem(TIP_KEY, '0') } catch (e) { /* no storage */ } }

          // content search: the names are matched here, the inside of text files by the host (after a short pause)
          useEffect(() => {
            const term = q.trim()
            if (term.length < 2) { setHits({}); return undefined }
            let live2 = true
            const t = setTimeout(async () => {
              const r = await send('/search?q=' + encodeURIComponent(term), { method: 'GET' })
              if (live2 && alive.current && r.ok && Array.isArray(r.hits)) { const m = {}; for (const x of r.hits) m[x.path] = x; setHits(m) }
            }, 250)
            return () => { live2 = false; clearTimeout(t) }
          }, [q])

          // a menu closes on a click elsewhere or Escape
          useEffect(() => {
            if (menu === null) return undefined
            const off = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !(e.target && e.target.closest && e.target.closest('.kbdoc-pop'))) setMenu(null) }
            document.addEventListener('mousedown', off); document.addEventListener('keydown', off)
            return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off) }
          }, [menu])

          // files dragged in from the desktop: anywhere on the page they go to the open folder (« À ranger » when none is open), on a folder they go there
          useEffect(() => {
            let depth = 0
            const hasFiles = (e) => !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0)
            const enter = (e) => { if (hasFiles(e)) { depth += 1; setFilesOver(true) } }
            const leave = (e) => { if (hasFiles(e)) { depth = Math.max(0, depth - 1); if (depth === 0) setFilesOver(false) } }
            const over = (e) => { if (hasFiles(e)) e.preventDefault() }
            const drop = (e) => {
              depth = 0; setFilesOver(false)
              if (!hasFiles(e)) return
              e.preventDefault()
              addFiles(e.dataTransfer.files, undefined)
            }
            window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave); window.addEventListener('dragover', over); window.addEventListener('drop', drop)
            return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) }
          }, [])

          const s = shape(data)
          const where = (p) => (p === '' ? kt('Documents', 'Documents') : shownName(p))

          // ── the changes the person makes ────────────────────────────────────────────────
          const askKaby = (text) => { try { if (typeof window.__KB_ASK__ === 'function') window.__KB_ASK__(text) } catch (e) { /* the chat could not open */ } }
          const askToFile = (names) => {
            const list = names.slice(0, 5).map((n) => '« ' + n + ' »').join(', ') + (names.length > 5 ? ' …' : '')
            askKaby(kt('J’ai déposé ' + (names.length === 1 ? 'un fichier' : names.length + ' fichiers') + ' dans le dossier « ' + INBOX + ' » de mes documents (' + list + '). Range-' + (names.length === 1 ? 'le' : 'les') + ' dans le bon dossier. ', 'I put ' + (names.length === 1 ? 'a file' : names.length + ' files') + ' in the “' + INBOX + '” folder of my documents (' + list + '). File ' + (names.length === 1 ? 'it' : 'them') + ' in the right folder. '))
          }
          const askAbout = (f) => askKaby(kt('À propos du document « ' + f.name + ' » (dans tes documents : ' + f.path + ') : ', 'About the document “' + f.name + '” (in your documents: ' + f.path + '): '))
          const askAboutFolder = (path) => askKaby(kt('À propos du dossier « ' + shownName(path) + ' » de mes documents (' + path + ') : ', 'About the “' + shownName(path) + '” folder of my documents (' + path + '): '))
          const star = async (f) => {
            const on = f.favorite !== true
            const r = await post('/favorite', { path: f.path, on })
            if (!r.ok) { setError(errorText(r)); return }
            const favs = new Set(Array.isArray(r.favorites) ? r.favorites : [])
            setData((d) => (d === null ? d : Object.assign({}, d, { files: d.files.map((x) => Object.assign({}, x, { favorite: favs.has(x.path) })) })))
            setPeek((p) => (p !== null && p.path === f.path ? Object.assign({}, p, { favorite: on }) : p))
          }
          /** Adds files from the desktop or the picker: into `folder`, else the open folder, else « Inbox ». `chat` also opens the chat to ask Kaby to file them. */
          const addFiles = async (list, folder, chat) => {
            const picked = Array.from(list || [])
            if (picked.length === 0 || live.current.busy) return
            const to = folder === undefined ? addTarget(live.current.cwd) : folder
            setBusy(true)
            const sent = []
            let failed = ''
            for (const file of picked) {
              const r = await send('/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name), 'x-folder': encodeURIComponent(to) }, body: file })
              if (r.ok) sent.push(r.path.split('/').pop())
              else failed = errorText(r)
            }
            if (!alive.current) return
            setBusy(false)
            await refresh()
            if (failed !== '') say(failed)
            if (sent.length === 0) return
            const many = sent.length > 1
            if (chat) { setCwd(INBOX); setQ(''); setPeek(null); askToFile(sent); return }
            if (to === INBOX) say(kt(many ? sent.length + ' fichiers sont dans « À ranger ».' : '« ' + sent[0] + ' » est dans « À ranger ».', many ? sent.length + ' files are in “To file”.' : '“' + sent[0] + '” is in “To file”.'), kt('Demander à Kaby de les ranger', 'Ask Kaby to file ' + (many ? 'them' : 'it')), () => askToFile(sent))
            else say(kt(many ? sent.length + ' fichiers ajoutés dans « ' + where(to) + ' ».' : '« ' + sent[0] + ' » est ajouté dans « ' + where(to) + ' ».', many ? sent.length + ' files added to “' + where(to) + '”.' : '“' + sent[0] + '” was added to “' + where(to) + '”.'))
          }
          const doMove = async (path, to, quiet) => {
            const r = await post('/move', { path, to })
            if (!r.ok) { say(errorText(r)); return null }
            await refresh()
            setPeek((p) => (p !== null && p.path === path ? null : p))
            if (!quiet && r.same !== true) say(kt('« ' + baseOf(path) + ' » est dans « ' + where(to) + ' ».', '“' + baseOf(path) + '” is in “' + where(to) + '”.'), kt('Annuler', 'Undo'), () => { doMove(r.path, parentOf(path), true) })
            return r
          }
          const doRename = async (path, name) => {
            const r = await post('/rename', { path, name })
            if (!r.ok) { say(errorText(r)); return false }
            await refresh()
            setPeek((p) => (p !== null && p.path === path ? null : p))
            if (cwd === path || cwd.startsWith(path + '/')) setCwd(r.path + cwd.slice(path.length))
            if (r.same !== true) say(kt('Renommé en « ' + name + ' ».', 'Renamed to “' + name + '”.'), kt('Annuler', 'Undo'), () => { doRename(r.path, baseOf(path)) })
            return true
          }
          const doTrash = async (f) => {
            const r = await post('/trash', { path: f.path })
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
            setPeek((p) => (p !== null && p.path === f.path ? null : p))
            say(kt('« ' + f.name + ' » est dans la corbeille.', '“' + f.name + '” is in the trash.'), kt('Annuler', 'Undo'), async () => { const b = await post('/restore', { id: r.id }); if (!b.ok) say(errorText(b)); await refresh() })
          }
          const doRestore = async (item) => {
            const r = await post('/restore', { id: item.id })
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
            say(kt('« ' + item.name + ' » est de retour dans « ' + where(r.folder) + ' ».', '“' + item.name + '” is back in “' + where(r.folder) + '”.'))
          }
          const doMkdir = async (parent, name) => {
            const r = await post('/mkdir', { parent, name })
            if (!r.ok) { say(errorText(r)); return false }
            await refresh()
            if (parent !== '') setOpen((o) => Object.assign({}, o, { [parent]: true }))
            setCwd(r.path); setQ(''); setPeek(null)
            say(kt('Dossier « ' + name + ' » créé.', 'Folder “' + name + '” created.'))
            return true
          }
          const doRmdir = async (path) => {
            const r = await post('/trash', { path })
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
            setCwd(parentOf(path))
            say(kt('Dossier supprimé.', 'Folder deleted.'))
          }
          const doEmpty = async () => {
            const r = await post('/empty-trash', {})
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
            say(kt('Corbeille vidée.', 'Trash emptied.'))
          }
          /** Puts the folder at `path` before or after the folder `target`, moving it into the same parent first when it was elsewhere. */
          const doReorder = async (path, target, pos) => {
            if (path === target.path) return
            const tp = target.parent
            const before = s.kids(tp).filter((f) => f.path !== INBOX).map((f) => f.name)
            let name = baseOf(path)
            const wasParent = parentOf(path)
            if (wasParent !== tp) {
              const err = folderMoveError(s.folders, path, tp)
              if (err) { say(errorText({ error: err })); return }
              const m = await doMove(path, tp, true)
              if (m === null) return
              name = baseOf(m.path)
            }
            const names = reorderNames(before.filter((n) => n !== name), name, target.name, pos)
            const r = await post('/order', { parent: tp, names })
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
            say(kt('« ' + name + ' » est placé ' + (pos === 'before' ? 'avant' : 'après') + ' « ' + target.name + ' ».', '“' + name + '” is placed ' + (pos === 'before' ? 'before' : 'after') + ' “' + target.name + '”.'), kt('Annuler', 'Undo'), async () => { if (wasParent === tp) { await post('/order', { parent: tp, names: before }); await refresh() } else { await doMove(joinPath(tp, name), wasParent, true) } })
          }
          const nudge = async (f, dir) => {
            const sib = s.kids(f.parent).filter((x) => x.path !== INBOX).map((x) => x.name)
            const i = sib.indexOf(f.name)
            const j = i + dir
            if (i < 0 || j < 0 || j >= sib.length) return
            const names = sib.slice(); names.splice(i, 1); names.splice(j, 0, f.name)
            const r = await post('/order', { parent: f.parent, names })
            if (!r.ok) { say(errorText(r)); return }
            await refresh()
          }

          // ── dialogs ─────────────────────────────────────────────────────────────────────
          const folderRows = (forPath, isFolder) => {
            const rows = [{ path: '', label: kt('Documents (premier niveau)', 'Documents (top level)'), depth: 0, here: parentOf(forPath) === '', disabled: parentOf(forPath) === '' }]
            const walk = (parent, depth) => s.kids(parent).forEach((f) => {
              if (f.path === INBOX) return
              const err = isFolder ? folderMoveError(s.folders, forPath, f.path) : null
              const here = parentOf(forPath) === f.path
              rows.push({ path: f.path, label: f.name, depth: depth + 1, here, disabled: here || !!err, why: err ? errorText({ error: err }) : '' })
              walk(f.path, depth + 1)
            })
            walk('', 0)
            return rows
          }
          const moveDialog = (item, isFolder) => setDlg({ key: 'move', node: h(PickDialog, { title: isFolder ? kt('Déplacer le dossier', 'Move the folder') : kt('Déplacer', 'Move'), sub: shownName(item.path), rows: folderRows(item.path, isFolder), okLabel: kt('Déplacer ici', 'Move here'), onPick: (to) => { setDlg(null); doMove(item.path, to) }, onClose: () => setDlg(null) }) })
          const renameDialog = (item, isFolder) => setDlg({ key: 'rename', node: h(NameDialog, { title: isFolder ? kt('Renommer le dossier', 'Rename the folder') : kt('Renommer', 'Rename'), label: isFolder ? kt('Nom du dossier', 'Folder name') : kt('Nom du fichier', 'File name'), initial: baseOf(item.path), okLabel: kt('Renommer', 'Rename'), onSubmit: async (v) => { if (await doRename(item.path, v)) setDlg(null) }, onClose: () => setDlg(null) }) })
          const mkdirDialog = () => {
            const here = cwd === FAV || cwd === TRASH || cwd === '' || cwd === INBOX ? '' : cwd
            const NewFolder = () => {
              const [parent, setParent] = useState(here)
              const rows = [{ path: '', label: kt('Premier niveau', 'Top level'), depth: 0 }]
              const walk = (p, depth) => s.kids(p).forEach((f) => { if (f.path === INBOX || depthOf(f.path) >= MAX_DEPTH) return; rows.push({ path: f.path, label: f.name, depth: depth + 1 }); walk(f.path, depth + 1) })
              walk('', 0)
              return h(NameDialog, { title: kt('Nouveau dossier', 'New folder'), label: kt('Nom du dossier', 'Folder name'), initial: '', okLabel: kt('Créer', 'Create'), onSubmit: async (v) => { if (await doMkdir(parent, v)) setDlg(null) }, onClose: () => setDlg(null),
                extra: h('label', { className: 'kbdoc-fl' }, kt('Où', 'Where'), h('select', { className: 'kbdoc-in', value: parent, onChange: (e) => setParent(e.target.value) }, rows.map((r) => h('option', { key: r.path, value: r.path }, '  '.repeat(r.depth) + r.label)))) })
            }
            setDlg({ key: 'mkdir', node: h(NewFolder, null) })
          }
          const confirmDialog = (title, sub, okLabel, onOk) => setDlg({ key: 'confirm', node: h(Modal, { title, sub, okLabel, danger: true, onOk: () => { setDlg(null); onOk() }, onClose: () => setDlg(null) }) })

          // ── menus ───────────────────────────────────────────────────────────────────────
          const popAt = (e, items) => {
            const r = e.currentTarget.getBoundingClientRect()
            const w = 232
            const hgt = items.reduce((n, it) => n + (it === '-' ? 9 : 34), 8)
            const x = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8)
            const y = r.bottom + 4 + hgt > window.innerHeight - 8 ? Math.max(8, r.top - hgt - 4) : r.bottom + 4
            setMenu({ x, y, items })
          }
          const fileMenu = (f) => ['image', 'audio'].indexOf(f.kind) >= 0
            ? [{ icon: ICON.open, label: kt('Ouvrir', 'Open'), href: fileUrl(f.path) }, { icon: ICON.down, label: kt('Télécharger', 'Download'), href: fileUrl(f.path), download: f.name }, { icon: ICON.chat, label: kt('Demander à Kaby', 'Ask Kaby'), fn: () => askAbout(f) }, '-', { icon: ICON.moveTo, label: kt('Déplacer…', 'Move…'), fn: () => moveDialog(f, false) }, { icon: ICON.pencil, label: kt('Renommer…', 'Rename…'), fn: () => renameDialog(f, false) }, '-', { icon: ICON.trash, label: kt('Mettre à la corbeille', 'Move to trash'), danger: true, fn: () => doTrash(f) }]
            : [{ icon: ICON.down, label: kt('Télécharger', 'Download'), href: fileUrl(f.path), download: f.name }, { icon: ICON.chat, label: kt('Demander à Kaby', 'Ask Kaby'), fn: () => askAbout(f) }, '-', { icon: ICON.moveTo, label: kt('Déplacer…', 'Move…'), fn: () => moveDialog(f, false) }, { icon: ICON.pencil, label: kt('Renommer…', 'Rename…'), fn: () => renameDialog(f, false) }, '-', { icon: ICON.trash, label: kt('Mettre à la corbeille', 'Move to trash'), danger: true, fn: () => doTrash(f) }]
          const folderMenu = (f) => {
            const sib = s.kids(f.parent).filter((x) => x.path !== INBOX)
            const i = sib.findIndex((x) => x.path === f.path)
            const empty = !s.files.some((x) => x.path.startsWith(f.path + '/')) && !s.folders.some((x) => x.parent === f.path)
            return [{ icon: ICON.moveTo, label: kt('Déplacer le dossier…', 'Move the folder…'), fn: () => moveDialog(f, true) }, { icon: ICON.pencil, label: kt('Renommer le dossier…', 'Rename the folder…'), fn: () => renameDialog(f, true) }, { icon: ICON.arrowUp, label: kt('Monter dans la liste', 'Move up the list'), disabled: i <= 0, fn: () => nudge(f, -1) }, { icon: ICON.arrowDown, label: kt('Descendre dans la liste', 'Move down the list'), disabled: i < 0 || i >= sib.length - 1, fn: () => nudge(f, 1) }, '-', { icon: ICON.trash, label: empty ? kt('Supprimer le dossier…', 'Delete the folder…') : kt('Supprimer (le dossier n’est pas vide)', 'Delete (the folder is not empty)'), danger: true, disabled: !empty, fn: () => confirmDialog(kt('Supprimer « ' + f.name + ' » ?', 'Delete “' + f.name + '”?'), kt('Le dossier est vide. Cette action est définitive.', 'The folder is empty. This cannot be undone.'), kt('Supprimer', 'Delete'), () => doRmdir(f.path)) }]
          }

          // ── drag and drop ───────────────────────────────────────────────────────────────
          const endDrag = () => { drag.current = null; setDragging(null); setHover(null) }
          const startDrag = (kind, item, label) => (e) => {
            e.stopPropagation()
            drag.current = { kind, path: item.path }
            try { e.dataTransfer.setData('text/plain', item.name || baseOf(item.path)); e.dataTransfer.effectAllowed = 'move' } catch (err) { /* no data transfer */ }
            setTimeout(() => { if (drag.current !== null) setDragging({ kind, path: item.path, label }) }, 0)
          }
          const dragFile = (f) => ({ draggable: true, onDragStart: startDrag('file', f, kt('Lâche « ' + f.name + ' » sur un dossier', 'Drop “' + f.name + '” on a folder')), onDragEnd: endDrag })
          const dragFolder = (f) => ({ draggable: true, onDragStart: startDrag('folder', f, kt('Lâche le dossier « ' + f.name + ' » entre deux dossiers pour le replacer, sur un dossier pour le ranger dedans, sur « Dossiers » pour le remonter', 'Drop the folder “' + f.name + '” between two folders to reorder it, on a folder to put it inside, on “Folders” to bring it to the top')), onDragEnd: endDrag })
          const hasFilesOf = (e) => !!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0)
          /** What a drop on the folder row `f` (or the top, `f === null`) would do: 'into', 'before', 'after', or null when it would be refused. */
          const dropZone = (e, f, horiz) => {
            const d = drag.current
            if (d === null) return hasFilesOf(e) && f !== null ? 'into' : null
            if (f === null) return d.kind === 'folder' && parentOf(d.path) !== '' && !folderMoveError(s.folders, d.path, '') ? 'into' : null
            if (d.kind === 'file') return 'into'
            const r = e.currentTarget.getBoundingClientRect()
            const z = zoneOf(horiz ? (e.clientX - r.left) / (r.width || 1) : (e.clientY - r.top) / (r.height || 1))
            if (f.path === d.path) return null
            if (z === 'into') return folderMoveError(s.folders, d.path, f.path) ? null : 'into'
            if (f.path === INBOX) return null
            return parentOf(d.path) === f.parent ? z : (folderMoveError(s.folders, d.path, f.parent) ? null : z)
          }
          const dropOn = (f, horiz) => ({
            'data-drop': '1',
            onDragOver: (e) => {
              const z = dropZone(e, f, horiz)
              if (z === null) { try { e.dataTransfer.dropEffect = 'none' } catch (err) { /* no data transfer */ } return }
              e.preventDefault()
              const key = f === null ? '\u0000top' : f.path
              if (hover === null || hover.key !== key || hover.zone !== z) setHover({ key, zone: z })
            },
            onDragLeave: () => setHover((x) => (x !== null && x.key === (f === null ? '\u0000top' : f.path) ? null : x)),
            onDrop: (e) => {
              const z = dropZone(e, f, horiz)
              const d = drag.current
              setHover(null)
              if (z === null) return
              e.preventDefault(); e.stopPropagation()
              if (d === null) { setFilesOver(false); addFiles(e.dataTransfer.files, f.path); return }
              endDrag()
              if (d.kind === 'file') { if (f !== null && parentOf(d.path) !== f.path) doMove(d.path, f.path); return }
              if (f === null) doMove(d.path, '')
              else if (z === 'into') doMove(d.path, f.path)
              else doReorder(d.path, f, z)
            },
          })
          const dropClass = (f) => { const key = f === null ? '\u0000top' : f.path; return hover !== null && hover.key === key ? (hover.zone === 'into' ? ' drop-on' : ' ins-' + hover.zone) : '' }

          // ── the pieces of the page ──────────────────────────────────────────────────────
          const addButton = h('button', { type: 'button', className: 'kbdoc-btn primary kbdoc-sendbtn', disabled: busy, 'data-kb': 'documents-add', 'aria-label': busy ? kt('Envoi…', 'Sending…') : kt('Ajouter', 'Add'), 'aria-haspopup': 'menu', onClick: (e) => popAt(e, [{ icon: ICON.upload, label: kt('Importer des fichiers…', 'Import files…'), fn: () => { if (picker.current) picker.current.click() } }, { icon: ICON.chat, label: kt('Envoyer à Kaby (dans le chat)', 'Send to Kaby (in the chat)'), fn: () => { if (chatPicker.current) chatPicker.current.click() } }]) }, h(Icon, { d: ICON.upload, size: 15 }), h('span', { className: 'kbdoc-lbl' }, busy ? kt('Envoi…', 'Sending…') : kt('Ajouter', 'Add')))
          const pickerInputs = [
            h('input', { key: 'picker', ref: picker, type: 'file', multiple: true, hidden: true, 'aria-hidden': true, tabIndex: -1, onChange: (e) => { const l = e.target.files; addFiles(l, undefined); try { e.target.value = '' } catch (err) { /* old browsers */ } } }),
            h('input', { key: 'chatpicker', ref: chatPicker, type: 'file', multiple: true, hidden: true, 'aria-hidden': true, tabIndex: -1, 'data-kb': 'documents-send', onChange: (e) => { const l = e.target.files; addFiles(l, INBOX, true); try { e.target.value = '' } catch (err) { /* old browsers */ } } }),
          ]
          const help = (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-documents' }) : null)
          const title = h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-headcol' }, h('div', { className: 'kb6-titlerow' }, typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null, h('h1', { className: 'kb6-title' }, kt('Documents', 'Documents')), help)), typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'documents', title: kt('Documents', 'Documents') }) : null)
          const toastBox = toast === null ? null : h('div', { className: 'kbdoc-toast', role: 'status', 'aria-live': 'polite', 'data-kb': 'documents-toast' }, h('span', null, toast.text), toast.label ? h('button', { type: 'button', className: 'kbdoc-tbtn', onClick: () => { const fn = toast.fn; setToast(null); if (fn) fn() } }, toast.label) : null)
          const popBox = menu === null ? null : h('div', { className: 'kbdoc-pop', role: 'menu', style: { left: menu.x + 'px', top: menu.y + 'px' } }, menu.items.map((it, i) => (it === '-' ? h('hr', { key: i }) : (it.href
            ? h('a', { key: i, role: 'menuitem', className: 'kbdoc-mi', href: it.href, download: it.download, target: it.download ? undefined : '_blank', rel: 'noopener noreferrer', onClick: () => setMenu(null) }, h(Icon, { d: it.icon, size: 15 }), h('span', null, it.label))
            : h('button', { key: i, type: 'button', role: 'menuitem', className: 'kbdoc-mi' + (it.danger ? ' danger' : ''), disabled: it.disabled, onClick: () => { setMenu(null); it.fn() } }, h(Icon, { d: it.icon, size: 15 }), h('span', null, it.label))))))
          const hintBox = dragging === null ? null : h('div', { className: 'kbdoc-dhint', role: 'status' }, dragging.label)
          const shell = (children) => h('div', { ref: pageRef, className: 'kbdoc' + (dragging !== null ? ' dnd' : '') + (filesOver ? ' files-over' : ''), 'data-kb': 'documents-page' }, h('style', { 'data-plugin': '@local/kybernos-documents' }, CSS), title, children, dlg !== null ? dlg.node : null, popBox, toastBox, hintBox)

          if (data === null) {
            return shell(error !== '' ? h('div', { className: 'kbdoc-banner', role: 'alert' }, error) : h('p', { className: 'kbdoc-muted' }, kt('Chargement…', 'Loading…')))
          }
          if (s.files.length === 0 && s.folders.length === 0 && cwd !== KNOW) {
            return shell(h('div', { className: 'kbdoc-blank', 'data-kb': 'documents-empty' },
              h(Icon, { d: ICON.folder, size: 40 }),
              h('h2', null, kt('Aucun document pour l’instant', 'No document yet')),
              h('p', null, kt('Glisse des fichiers ici, ou envoie-en un à Kaby : il le range dans le bon dossier, et il apparaît ici.', 'Drop files here, or send one to Kaby: it files it in the right folder, and it shows here.')),
              h('div', { className: 'kbdoc-blankbtns' }, addButton, h('button', { type: 'button', className: 'kbdoc-btn', onClick: mkdirDialog }, h(Icon, { d: ICON.folderPlus, size: 15 }), kt('Nouveau dossier', 'New folder')),
                // the indexed folders (once in Settings) stay reachable with no document here
                knowPage() !== null ? h('button', { type: 'button', className: 'kbdoc-btn', onClick: () => setCwd(KNOW), 'data-kb': 'documents-knowledge' }, h(Icon, { d: ICON.book, size: 15 }), kt('Dossiers indexés', 'Indexed folders')) : null), pickerInputs, filesOver ? h('div', { className: 'kbdoc-veilfiles' }, kt('Dépose tes fichiers ici', 'Drop your files here')) : null))
          }

          const searching = q.trim() !== ''
          const inFolder = cwd !== '' && cwd !== FAV && cwd !== TRASH
          const files = searching ? s.files.filter((f) => matches(f.name, q) || hits[f.path] !== undefined)
            : (cwd === FAV ? s.favorites() : (cwd === '' ? s.recent() : (cwd === TRASH ? [] : s.filesIn(cwd))))
          const subfolders = searching ? s.folders.filter((f) => matches(f.name, q)) : (inFolder ? s.kids(cwd) : [])
          const crumbs = cwd === FAV ? [{ path: FAV, name: kt('Favoris', 'Favourites') }] : (cwd === TRASH ? [{ path: TRASH, name: kt('Corbeille', 'Trash') }] : (cwd === '' ? [] : cwd.split('/').map((name, i, a) => ({ path: a.slice(0, i + 1).join('/'), name: i === 0 ? shownName(name) : name }))))
          const go = (p) => { setCwd(p); setQ(''); setPeek(null); setMenu(null) }
          const folderObj = (path) => s.folders.find((f) => f.path === path)
          const inboxCount = s.filesIn(INBOX).length

          const treeRow = (f, depth) => {
            const kids = s.kids(f.path)
            const isOpen = open[f.path] === true || cwd === f.path || cwd.startsWith(f.path + '/')
            return h('div', { key: f.path },
              h('div', Object.assign({ className: 'kbdoc-tn' + (cwd === f.path ? ' on' : '') + dropClass(f) + (dragging !== null && dragging.path === f.path ? ' dragging' : ''), style: { paddingLeft: (4 + depth * 14) + 'px' }, 'data-path': f.path, 'data-kb': 'documents-folder' }, boxBtn(() => go(f.path)), dragFolder(f), dropOn(f, false)),
                h('span', { className: 'kbdoc-tw', onClick: (e) => { e.stopPropagation(); setOpen(Object.assign({}, open, { [f.path]: !isOpen })) } }, kids.length > 0 ? h('span', { className: isOpen ? 'kbdoc-rot' : '' }, h(Icon, { d: ICON.chevron, size: 12 })) : null),
                h(Icon, { d: ICON.folder, size: 15 }),
                h('span', { className: 'kbdoc-nm' }, f.name),
                h('span', { className: 'kbdoc-ct' }, String(s.count[f.path] || 0))),
              isOpen ? kids.map((k) => treeRow(k, depth + 1)) : null)
          }
          const moreBtn = (label, items, extra) => h('button', { type: 'button', className: 'kbdoc-ib kbdoc-more' + (extra ? ' ' + extra : ''), title: kt('Plus d’actions', 'More actions'), 'aria-label': kt('Plus d’actions : ', 'More actions: ') + label, 'aria-haspopup': 'menu', onClick: (e) => { e.stopPropagation(); popAt(e, items()) } }, h(Icon, { d: ICON.more, size: 16 }))
          const snippet = (f) => { const x = hits[f.path]; return x ? h('span', { className: 'kbdoc-snip' }, x.before, x.match ? h('mark', null, x.match) : null, x.after) : null }
          const starBtn = (f, extra) => h('button', { type: 'button', className: 'kbdoc-ib' + (f.favorite ? ' fav' : '') + (extra ? ' ' + extra : ''), 'aria-pressed': f.favorite === true, title: f.favorite ? kt('Retirer des favoris', 'Remove from favourites') : kt('Ajouter aux favoris', 'Add to favourites'), onClick: (e) => { e.stopPropagation(); star(f) } }, h(Icon, { d: ICON.star, size: 15 }))
          const inInbox = (f) => f.parent === INBOX ? h('span', { className: 'kbdoc-tag' }, h(Icon, { d: ICON.inbox, size: 12 }), kt('À ranger', 'To file')) : null
          const showWhere = searching || cwd === '' || cwd === FAV

          const card = (f) => h('div', Object.assign({ key: f.path, className: 'kbdoc-card' + (dragging !== null && dragging.path === f.path ? ' dragging' : ''), role: 'button', tabIndex: 0, 'data-kb': 'documents-file', onClick: () => setPeek(f), onKeyDown: (e) => { if (e.key === 'Enter') setPeek(f) } }, dragFile(f)),
            h('div', { className: 'kbdoc-thumb' }, h(Preview, { f, big: false })),
            h('span', { className: 'kbdoc-gr', 'aria-hidden': true }, h(Icon, { d: ICON.grip, size: 14 })),
            starBtn(f, 'kbdoc-oc kbdoc-oc-star'), moreBtn(f.name, () => fileMenu(f), 'kbdoc-oc kbdoc-oc-more'),
            h('div', { className: 'kbdoc-cardfoot' }, h('span', { className: 'kbdoc-nm', title: f.name }, f.name), inInbox(f)),
            h('span', { className: 'kbdoc-muted kbdoc-meta' }, (showWhere ? (f.parent === '' ? kt('Documents', 'Documents') : f.parent.split('/').map((p, i) => (i === 0 ? shownName(p) : p)).join(' / ')) + ' · ' : kindText(f.kind) + ' · ') + dateText(f.mtime)),
            snippet(f))
          const row = (f) => h('div', Object.assign({ key: f.path, className: 'kbdoc-row' + (dragging !== null && dragging.path === f.path ? ' dragging' : ''), role: 'button', tabIndex: 0, 'data-kb': 'documents-file', onClick: () => setPeek(f), onKeyDown: (e) => { if (e.key === 'Enter') setPeek(f) } }, dragFile(f)),
            h('span', { className: 'kbdoc-c-name' }, h('span', { className: 'kbdoc-fic' }, h(Icon, { d: kindIcon(f.kind), size: 15 })), h('span', { className: 'kbdoc-rowtxt' }, h('span', { className: 'kbdoc-nm' }, f.name, inInbox(f)), snippet(f))),
            h('span', { className: 'kbdoc-muted' }, showWhere ? (f.parent === '' ? kt('Documents', 'Documents') : shownName(f.parent.split('/')[0]) + (f.parent.includes('/') ? ' / …' : '')) : kindText(f.kind)),
            h('span', { className: 'kbdoc-muted' }, dateText(f.mtime)),
            h('span', { className: 'kbdoc-muted' }, sizeText(f.size)),
            h('span', { className: 'kbdoc-rowact' }, moreBtn(f.name, () => fileMenu(f)), starBtn(f)))
          const dropTile = (big) => h('button', { type: 'button', className: 'kbdoc-dz' + (big ? ' big' : ''), 'data-kb': 'documents-drop-tile', onClick: () => { if (picker.current) picker.current.click() } }, h(Icon, { d: ICON.upload, size: big ? 28 : 18 }), h('strong', null, phone() ? kt('Ajouter des fichiers', 'Add files') : kt('Glisse des fichiers ici', 'Drop files here')), h('span', null, phone() ? kt('Touche pour les choisir', 'Tap to choose them') : kt('ou clique pour les choisir', 'or click to choose them')))
          const tip = tipOff || searching || cwd === FAV || cwd === TRASH ? null : h('div', { className: 'kbdoc-tip', 'data-kb': 'documents-tip' }, h(Icon, { d: phone() ? ICON.more : ICON.grip, size: 16 }),
            h('span', { className: 'kbdoc-tx' }, h('b', null, kt('Astuce : ', 'Tip: ')), phone()
              ? kt('touche ⋯ sur un fichier ou un dossier pour le déplacer, le renommer ou le mettre à la corbeille.', 'tap ⋯ on a file or a folder to move it, rename it or put it in the trash.')
              : kt('glisse des fichiers du bureau ici pour les ajouter. Glisse un fichier ou un dossier vers la liste de gauche pour le ranger, ou entre deux dossiers pour les remettre dans l’ordre.', 'drop files from your desktop here to add them. Drag a file or a folder to the list on the left to file it, or between two folders to put them in order.')),
            h('button', { type: 'button', className: 'kbdoc-btn', onClick: closeTip }, kt('Compris', 'Got it')))
          const listOf = (arr) => (view === 'grid'
            ? h('div', { className: 'kbdoc-grid' }, arr.map(card), inFolder && !searching ? dropTile(false) : null)
            : h('div', { className: 'kbdoc-list' },
              h('div', { className: 'kbdoc-row head' }, h('span', null, kt('Nom', 'Name')), h('span', null, showWhere ? kt('Dossier', 'Folder') : kt('Type', 'Type')), h('span', null, kt('Modifié', 'Modified')), h('span', null, kt('Taille', 'Size')), h('span', null)),
              arr.map(row), inFolder && !searching ? dropTile(false) : null))

          // the folder's own header: its name, its menu, and what Kaby can read in it
          let pageTitle = null
          let readNote = null
          if (inFolder && !searching) {
            const f = folderObj(cwd)
            const all = s.files.filter((x) => x.parent === cwd || x.path.startsWith(cwd + '/'))
            const rd = all.filter((x) => x.readable).length
            if (all.length > 0 && rd < all.length) readNote = h('p', { className: 'kbdoc-note' }, h(Icon, { d: ICON.eyeOff, size: 14 }), kt('Kaby lit ' + rd + ' fichier' + (rd > 1 ? 's' : '') + ' sur ' + all.length + ' : les photos et certains formats ne sont pas lus.', 'Kaby reads ' + rd + ' of ' + all.length + ' file' + (all.length > 1 ? 's' : '') + ': photos and some formats are not read.'))
            pageTitle = h('div', { className: 'kbdoc-fh' }, h('h2', { className: 'kbdoc-h' }, shownName(cwd)), f && cwd !== INBOX ? h('span', { className: 'kbdoc-fr' }, h('button', { type: 'button', className: 'kbdoc-btn', onClick: () => askAboutFolder(cwd) }, h(Icon, { d: ICON.chat, size: 15 }), kt('Demander à Kaby', 'Ask Kaby')), moreBtn(f.name, () => folderMenu(f))) : null)
          } else pageTitle = h('h2', { className: 'kbdoc-h' }, searching ? kt('Résultats', 'Results') : (cwd === FAV ? kt('Favoris', 'Favourites') : (cwd === TRASH ? kt('Corbeille', 'Trash') : kt('Récents', 'Recent'))))
          const inboxNote = cwd === INBOX && !searching ? h('p', { className: 'kbdoc-note' }, h(Icon, { d: ICON.inbox, size: 14 }), kt('Ce que tu envoies arrive ici. Demande à Kaby de le ranger, ou range-le toi-même.', 'What you send arrives here. Ask Kaby to file it, or file it yourself.'), s.filesIn(INBOX).length > 0 ? h('button', { type: 'button', className: 'kbdoc-link', onClick: () => askToFile(s.filesIn(INBOX).map((x) => x.name)) }, kt('Demander à Kaby', 'Ask Kaby')) : null) : null
          const inboxBanner = cwd === '' && !searching && inboxCount > 0 ? h('button', { type: 'button', className: 'kbdoc-pill', onClick: () => go(INBOX) }, h(Icon, { d: ICON.inbox, size: 14 }), kt(inboxCount + ' fichier' + (inboxCount > 1 ? 's' : '') + ' à ranger. ', inboxCount + ' file' + (inboxCount > 1 ? 's' : '') + ' to file. '), h('u', null, kt('Voir', 'See'))) : null

          const trashView = h('div', { className: 'kbdoc-trash' },
            h('div', { className: 'kbdoc-fh' }, pageTitle, h('span', { className: 'kbdoc-fr' }, h('button', { type: 'button', className: 'kbdoc-btn', disabled: trash.length === 0, onClick: () => confirmDialog(kt('Vider la corbeille ?', 'Empty the trash?'), kt(trash.length + ' fichier' + (trash.length > 1 ? 's' : '') + ' seront supprimés pour de bon. Cette action est définitive.', trash.length + ' file' + (trash.length > 1 ? 's' : '') + ' will be deleted for good. This cannot be undone.'), kt('Vider', 'Empty'), doEmpty) }, h(Icon, { d: ICON.trash, size: 15 }), kt('Vider', 'Empty')))),
            trash.length === 0
              ? h('p', { className: 'kbdoc-muted' }, kt('La corbeille est vide. Un fichier mis à la corbeille reste ici jusqu’à ce que tu la vides, et Kaby ne le lit plus.', 'The trash is empty. A file you trash stays here until you empty it, and Kaby no longer reads it.'))
              : h('div', { className: 'kbdoc-list' }, trash.map((it) => h('div', { key: it.id, className: 'kbdoc-trow', 'data-kb': 'documents-trashed' }, h(Icon, { d: kindIcon(it.kind), size: 16 }), h('span', { className: 'kbdoc-nm' }, it.name), h('span', { className: 'kbdoc-muted' }, it.from === '' ? kt('Documents', 'Documents') : shownName(it.from.split('/')[0]) + (it.from.includes('/') ? ' / …' : '')), h('button', { type: 'button', className: 'kbdoc-btn', onClick: () => doRestore(it) }, h(Icon, { d: ICON.undo, size: 15 }), kt('Restaurer', 'Restore'))))))

          const toggleKb = async () => {
            const r = await post('/index', { on: !kb.linked })
            if (!alive.current) return
            if (r.ok) { setKb(r); setError('') } else setError(r.error === 'knowledge-off' ? kt('La Base de connaissances est éteinte.', 'The Knowledge Base is off.') : errorText(r))
          }
          const kbRow = kb.available ? h('label', { className: 'kbdoc-kb', 'data-kb': 'documents-index' },
            h('input', { type: 'checkbox', checked: kb.linked === true, onChange: toggleKb }),
            h('span', null, h('strong', null, kt('Kaby peut chercher dedans', 'Kaby can search inside')),
              h('small', null, kb.linked ? kt(kb.docs + ' document' + (kb.docs > 1 ? 's' : '') + ' lus, y compris PDF et Word', kb.docs + ' document' + (kb.docs > 1 ? 's' : '') + ' read, PDF and Word included') : kt('Lire aussi le contenu des PDF et Word, avec la source citée', 'Also read what is inside PDF and Word files, with the source cited')))) : null
          const sideFoot = h('p', { className: 'kbdoc-muted kbdoc-small kbdoc-sidefoot' }, h(Icon, { d: ICON.chat, size: 13 }), kt('Dépose un fichier ici : Kaby le range. Tu peux aussi tout faire toi-même.', 'Drop a file here: Kaby files it. You can also do everything yourself.'))
          return shell(h(React.Fragment, null,
            error !== '' ? h('div', { key: 'err', className: 'kbdoc-banner', role: 'alert' }, error) : null,
            h('div', { key: 'split', className: 'kbdoc-split' + (peek !== null ? ' has-peek' : '') + (narrow ? ' narrow' : '') },
              h('nav', { className: 'kbdoc-side', 'aria-label': kt('Dossiers', 'Folders') },
                h('label', { className: 'kbdoc-search' }, h(Icon, { d: ICON.search, size: 14 }), h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: kt('Rechercher (noms et contenu)', 'Search (names and contents)'), 'aria-label': kt('Rechercher dans les noms et le contenu', 'Search names and contents') })),
                h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === '' && !searching ? ' on' : ''), onClick: () => go('') }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.clock, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Récents', 'Recent'))),
                h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === FAV ? ' on' : ''), onClick: () => go(FAV), 'data-kb': 'documents-favorites' }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.star, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Favoris', 'Favourites')), h('span', { className: 'kbdoc-ct' }, String(s.favorites().length))),
                inboxCount > 0 || cwd === INBOX ? h('div', Object.assign({ className: 'kbdoc-tn' + (cwd === INBOX ? ' on' : '') + dropClass({ path: INBOX }), 'data-kb': 'documents-inbox' }, boxBtn(() => go(INBOX)), dropOn({ path: INBOX, parent: '' }, false)), h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.inbox, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('À ranger', 'To file')), h('span', { className: 'kbdoc-ct' }, String(inboxCount))) : null,
                h('span', Object.assign({ className: 'kbdoc-tl' + (hover !== null && hover.key === '\u0000top' ? ' drop-on' : '') }, dropOn(null, false)), kt('Dossiers', 'Folders')),
                s.kids('').filter((f) => f.path !== INBOX).map((f) => treeRow(f, 0)),
                data.truncated ? h('p', { className: 'kbdoc-muted kbdoc-small' }, kt('Le dossier est très grand : seule une partie est montrée.', 'The folder is very large: only part of it is shown.')) : null,
                h('button', { type: 'button', className: 'kbdoc-tn kbdoc-trashrow' + (cwd === TRASH ? ' on' : ''), onClick: () => go(TRASH), 'data-kb': 'documents-trash' }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.trash, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Corbeille', 'Trash')), trash.length > 0 ? h('span', { className: 'kbdoc-ct' }, String(trash.length)) : null),
                knowPage() !== null ? h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === KNOW ? ' on' : ''), onClick: () => go(KNOW), 'data-kb': 'documents-knowledge' }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.book, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Dossiers indexés', 'Indexed folders'))) : null,
                kbRow,
                sideFoot),
              // Indexed folders: the Knowledge Base's own page (its folders anywhere on this computer, Front Desk sharing, re-index, a test search), drawn here.
              cwd === KNOW ? h('section', { className: 'kbdoc-main kbdoc-know', 'data-kb': 'documents-knowledge-page' }, knowPage() !== null ? h(knowPage(), { embedded: true }) : h('p', { className: 'kbdoc-muted' }, kt('La Base de connaissances est éteinte.', 'The Knowledge Base is off.'))) : h('section', { className: 'kbdoc-main' },
                h('div', { className: 'kbdoc-bar' },
                  h('div', { className: 'kbdoc-crumbs' },
                    h('button', { type: 'button', className: 'kbdoc-cb', onClick: () => go('') }, kt('Documents', 'Documents')),
                    crumbs.map((c, i) => [h('span', { key: 's' + i, className: 'kbdoc-muted' }, '/'), i === crumbs.length - 1 ? h('span', { key: c.path, className: 'kbdoc-here' }, c.name) : h('button', { key: c.path, type: 'button', className: 'kbdoc-cb', onClick: () => go(c.path) }, c.name)])),
                  cwd === TRASH ? null : h('button', { type: 'button', className: 'kbdoc-btn kbdoc-newf', 'data-kb': 'documents-new-folder', 'aria-label': kt('Nouveau dossier', 'New folder'), onClick: mkdirDialog }, h(Icon, { d: ICON.folderPlus, size: 15 }), h('span', { className: 'kbdoc-lbl' }, kt('Nouveau dossier', 'New folder'))),
                  cwd === TRASH ? null : addButton, pickerInputs,
                  cwd === TRASH ? null : h('div', { className: 'kbdoc-seg', role: 'group', 'aria-label': kt('Affichage', 'View') },
                    h('button', { type: 'button', className: 'kbdoc-ib' + (view === 'grid' ? ' on' : ''), 'aria-pressed': view === 'grid', title: kt('Grille', 'Grid'), onClick: () => setViewKept('grid') }, h(Icon, { d: ICON.grid, size: 15 })),
                    h('button', { type: 'button', className: 'kbdoc-ib' + (view === 'list' ? ' on' : ''), 'aria-pressed': view === 'list', title: kt('Liste', 'List'), onClick: () => setViewKept('list') }, h(Icon, { d: ICON.list, size: 15 })))),
                tip,
                cwd === TRASH ? trashView : h(React.Fragment, null,
                  h('div', null, pageTitle),
                  inboxBanner, inboxNote, readNote,
                  subfolders.length > 0 ? h('div', { className: 'kbdoc-subs' }, subfolders.map((f) => h('div', Object.assign({ key: f.path, className: 'kbdoc-sub' + dropClass(f) + (dragging !== null && dragging.path === f.path ? ' dragging' : '') }, boxBtn(() => go(f.path)), dragFolder(f), dropOn(f, true)), h(Icon, { d: ICON.folder, size: 15 }), h('span', null, f.name), h('span', { className: 'kbdoc-ct' }, String(s.count[f.path] || 0))))) : null,
                  files.length === 0
                    ? (inFolder && !searching ? (subfolders.length === 0 ? dropTile(true) : h('div', { className: 'kbdoc-grid' }, dropTile(false))) : h('p', { className: 'kbdoc-muted' }, searching ? kt('Aucun document ne correspond. La recherche lit les noms et le texte des notes.', 'No document matches. The search reads names and the text of notes.') : (cwd === FAV ? kt('Touche l’étoile d’un document pour le retrouver ici.', 'Tap a document’s star to find it here.') : kt('Aucun document récent.', 'No recent document.'))))
                    : listOf(files))),
              peek !== null ? h('aside', { className: 'kbdoc-peek', 'data-kb': 'documents-peek', 'aria-label': peek.name },
                h('div', { className: 'kbdoc-ph' },
                  h('span', { className: 'kbdoc-pt' }, peek.name),
                  h('button', { type: 'button', className: 'kbdoc-ib' + (peek.favorite ? ' fav' : ''), 'aria-pressed': peek.favorite === true, title: kt('Favori', 'Favourite'), onClick: () => star(peek) }, h(Icon, { d: ICON.star, size: 16 })),
                  h('button', { type: 'button', className: 'kbdoc-ib', title: kt('Fermer', 'Close'), onClick: () => setPeek(null) }, h(Icon, { d: ICON.close, size: 16 }))),
                h('div', { className: 'kbdoc-pv' }, h(Preview, { f: peek, big: true })),
                h('dl', { className: 'kbdoc-kv' },
                  h('dt', null, kt('Type', 'Type')), h('dd', null, kindText(peek.kind)),
                  h('dt', null, kt('Dossier', 'Folder')), h('dd', null, peek.parent === '' ? kt('Documents', 'Documents') : peek.parent.split('/').map((p, i) => (i === 0 ? shownName(p) : p)).join(' / ')),
                  h('dt', null, kt('Modifié', 'Modified')), h('dd', null, dateText(peek.mtime)),
                  h('dt', null, kt('Taille', 'Size')), h('dd', null, sizeText(peek.size)),
                  h('dt', null, kt('Kaby peut le lire', 'Kaby can read it')), h('dd', { className: 'kbdoc-rd' + (peek.readable ? '' : ' no') }, h(Icon, { d: peek.readable ? ICON.eye : ICON.eyeOff, size: 14 }), peek.readable ? kt('Oui : le texte est lu et cherché', 'Yes: the text is read and searched') : kt('Non : ce format n’est pas lu', 'No: this format is not read'))),
                h('div', { className: 'kbdoc-pa' },
                  ['image', 'audio'].indexOf(peek.kind) >= 0 ? h('a', { className: 'kbdoc-btn', href: fileUrl(peek.path), target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { d: ICON.open, size: 15 }), kt('Ouvrir', 'Open')) : null,
                  h('a', { className: 'kbdoc-btn', href: fileUrl(peek.path), download: peek.name }, h(Icon, { d: ICON.down, size: 15 }), kt('Télécharger', 'Download')),
                  h('button', { type: 'button', className: 'kbdoc-btn primary', onClick: () => askAbout(peek) }, h(Icon, { d: ICON.chat, size: 15 }), kt('Demander à Kaby', 'Ask Kaby')),
                  h('button', { type: 'button', className: 'kbdoc-btn', onClick: () => moveDialog(peek, false) }, h(Icon, { d: ICON.moveTo, size: 15 }), kt('Déplacer', 'Move')),
                  h('button', { type: 'button', className: 'kbdoc-ib', title: kt('Mettre à la corbeille', 'Move to trash'), 'aria-label': kt('Mettre à la corbeille', 'Move to trash'), onClick: () => doTrash(peek) }, h(Icon, { d: ICON.trash, size: 16 })))) : null),
            filesOver ? h('div', { key: 'veil', className: 'kbdoc-dropveil', 'aria-hidden': true }, h('div', { className: 'kbdoc-dropin' }, h(Icon, { d: ICON.upload, size: 28 }), h('strong', null, kt('Dépose tes fichiers ici', 'Drop your files here')), h('span', null, cwd !== '' && cwd !== FAV && cwd !== TRASH ? kt('Ils vont dans « ' + shownName(cwd) + ' ».', 'They go into “' + shownName(cwd) + '”.') : kt('Ils vont dans « À ranger » : dépose-les sur un dossier pour choisir où.', 'They go into “To file”: drop them on a folder to choose where.')))) : null,
          ))
        }
        return Page
      }

      const CSS = `
        .kbdoc{position:relative;display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;padding:0 0 24px;color:var(--dsw-alias-label-primary);font-size:14px}
        .kbdoc:not([data-kb-page="documents"] *){box-sizing:border-box;padding-left:20px;padding-right:20px}
        .kbdoc>header h1{font-size:22px;font-weight:500;line-height:1.25;letter-spacing:-.012em;overflow-wrap:anywhere;min-width:0;color:var(--dsw-alias-label-primary)}
        .kbdoc-muted{color:var(--dsw-alias-label-tertiary)}
        .kbdoc-small{font-size:12px;line-height:17px;padding:8px}
        .kbdoc-banner{border-radius:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary)}
        .kbdoc-blank{position:relative;max-width:420px;margin:10vh auto 0;text-align:center;color:var(--dsw-alias-label-tertiary);display:flex;flex-direction:column;align-items:center;gap:8px}
        .kbdoc-blank h2{margin:4px 0 0;font-size:16px;color:var(--dsw-alias-label-primary)}.kbdoc-blank p{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}
        .kbdoc-blankbtns{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px}
        .kbdoc-veilfiles{position:fixed;inset:0;display:grid;place-items:center;background:var(--dsw-alias-bg-mask-2);color:var(--dsw-alias-label-primary);font-weight:600;z-index:30;pointer-events:none}
        .kbdoc-split{position:relative;display:grid;grid-template-columns:240px 1fr;gap:0;flex:1 1 auto;min-height:0;border:0.5px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden}
        .kbdoc-side{display:flex;flex-direction:column;gap:2px;padding:10px 8px;background:var(--dsw-alias-bg-layer-1);border-right:0.5px solid var(--dsw-alias-border-l2);overflow-x:hidden;overflow-y:auto;min-height:0}
        .kbdoc-sidefoot{display:flex;gap:6px;margin-top:auto}
        .kbdoc-kb{display:flex;gap:8px;align-items:flex-start;margin-top:12px;padding:9px 10px;border-radius:10px;border:0.5px solid var(--dsw-alias-border-l2);cursor:pointer;font-size:12px;color:var(--dsw-alias-label-secondary)}
        .kbdoc-kb input{margin-top:2px;accent-color:var(--dsw-alias-brand-primary)}.kbdoc-kb span{display:flex;flex-direction:column;gap:2px;min-width:0}.kbdoc-kb strong{color:var(--dsw-alias-label-primary);font-weight:600}.kbdoc-kb small{font-size:11px;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-search{display:flex;align-items:center;gap:8px;height:32px;margin:0 2px 8px;padding:0 10px;border-radius:8px;background:var(--dsw-alias-bg-base);border:0.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary)}
        .kbdoc-search input{border:none;background:none;outline:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);width:100%}
        .kbdoc-tl{font-size:12px;color:var(--dsw-alias-label-tertiary);padding:12px 8px 4px;border-radius:8px}
        .kbdoc-tl.drop-on{color:var(--dsw-alias-brand-primary);outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
        .kbdoc-tn{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:0 8px 0 4px;border:none;background:none;border-radius:8px;cursor:pointer;text-align:left;color:var(--dsw-alias-label-secondary);font:inherit}
        .kbdoc-tn:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-tn[disabled]{opacity:.45;cursor:default}
        .kbdoc-tn.on{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
        .kbdoc-trashrow{margin-top:8px}
        .kbdoc-tw{width:16px;height:16px;display:grid;place-items:center;color:var(--dsw-alias-label-tertiary);flex:none}
        .kbdoc-rot svg{transform:rotate(90deg)}
        .kbdoc-nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}
        .kbdoc-ct{font-size:12px;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:auto;padding:0 0 24px}
        .kbdoc-know{padding-top:14px}
        .kbdoc-bar{display:flex;flex-wrap:nowrap;align-items:center;gap:8px;min-height:52px;position:sticky;top:0;background:var(--dsw-alias-bg-base);z-index:2}
        .kbdoc-crumbs{flex:1;display:flex;align-items:center;gap:4px;min-width:0;flex-wrap:wrap}
        .kbdoc-cb{border:none;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary);padding:2px 4px;border-radius:6px;font:inherit}.kbdoc-cb:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-here{color:var(--dsw-alias-label-primary);font-weight:500;padding:2px 4px}
        .kbdoc-seg{display:flex;gap:2px}
        .kbdoc-fh{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px}
        .kbdoc-fr{display:flex;align-items:center;gap:6px}
        .kbdoc-h{margin:0 0 14px;font-size:20px;line-height:28px;font-weight:600}.kbdoc-fh .kbdoc-h{margin:0}
        .kbdoc-note{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--dsw-alias-label-secondary);margin:-6px 0 16px}
        .kbdoc-link{border:none;background:none;cursor:pointer;color:var(--dsw-alias-brand-primary);font:inherit;text-decoration:underline;padding:0}
        .kbdoc-pill{display:inline-flex;align-items:center;gap:6px;width:fit-content;cursor:pointer;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:999px;padding:6px 12px;margin:-4px 0 16px}
        .kbdoc-tip{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;padding:8px 8px 8px 12px;margin:0 0 16px}
        .kbdoc-tx{flex:1;min-width:0}.kbdoc-tx b{color:var(--dsw-alias-label-primary);font-weight:600}.kbdoc-tip svg{flex:none;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-subs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}
        .kbdoc-sub{display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:10px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);cursor:pointer;color:var(--dsw-alias-label-secondary);font:inherit}
        .kbdoc-sub span:first-of-type{color:var(--dsw-alias-label-primary)}.kbdoc-sub:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:14px}
        .kbdoc-card{position:relative;display:flex;flex-direction:column;gap:4px;cursor:pointer;border-radius:12px;padding:6px;outline:none}
        .kbdoc-card:hover,.kbdoc-card:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-thumb{height:132px;border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);display:grid;place-items:center;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-img{width:100%;height:100%;object-fit:cover;display:block}
        .kbdoc-text{margin:0;width:100%;height:100%;padding:10px;overflow:hidden;font:11px/15px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);text-align:left}
        .kbdoc-text.big{font-size:12px;line-height:17px;overflow:auto}
        .kbdoc-glyph{display:flex;flex-direction:column;align-items:center;gap:6px}
        .kbdoc-ext{font-size:11px;font-weight:600;letter-spacing:.04em}
        .kbdoc-cardfoot{display:flex;align-items:center;gap:2px;min-width:0;padding:2px 2px 0}
        .kbdoc-meta{font-size:12px;padding:0 2px}
        .kbdoc-gr{position:absolute;top:12px;left:50%;transform:translateX(-50%);opacity:0;pointer-events:none;line-height:0;height:18px;display:flex;align-items:center;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-tertiary);box-shadow:0 0 0 0.5px var(--dsw-alias-border-l2);transition:opacity .15s}
        .kbdoc-card:hover .kbdoc-gr{opacity:1}
        .kbdoc-oc{position:absolute;top:12px;width:28px;height:28px;background:var(--dsw-alias-bg-base);box-shadow:0 0 0 0.5px var(--dsw-alias-border-l2);opacity:0;transition:opacity .15s}
        .kbdoc-oc-star{right:12px}.kbdoc-oc-more{right:44px}
        .kbdoc-card:hover .kbdoc-oc,.kbdoc-card:focus-within .kbdoc-oc,.kbdoc-oc.fav,.kbdoc-oc[aria-expanded=true]{opacity:1}
        .kbdoc-snip{display:block;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);padding:0 2px;white-space:normal;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
        .kbdoc-snip mark{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 28%,transparent);color:inherit;border-radius:3px;padding:0 1px}
        .kbdoc-tag{display:inline-flex;align-items:center;gap:4px;font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-radius:999px;padding:1px 7px;margin-left:6px;flex:none}
        .kbdoc-list{display:flex;flex-direction:column}
        .kbdoc-row{display:grid;grid-template-columns:1fr 110px 110px 70px 68px;align-items:center;gap:12px;min-height:44px;padding:0 8px;border-radius:8px;cursor:pointer;outline:none}
        .kbdoc-row:hover,.kbdoc-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-row.head{min-height:32px;cursor:default;font-size:12px;color:var(--dsw-alias-label-tertiary);border-bottom:0.5px solid var(--dsw-alias-border-l2);border-radius:0;margin-bottom:4px}
        .kbdoc-row.head:hover{background:none}
        .kbdoc-rowact{display:flex;justify-content:flex-end}
        .kbdoc-rowtxt{display:flex;flex-direction:column;min-width:0}.kbdoc-rowtxt .kbdoc-nm{display:flex;align-items:center}
        .kbdoc-c-name{display:flex;align-items:center;gap:10px;min-width:0}
        .kbdoc-fic{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);flex:none}
        .kbdoc-trow{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 8px;border-radius:8px}
        .kbdoc-ib{width:30px;height:30px;display:grid;place-items:center;border:none;background:none;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-tertiary);flex:none}
        .kbdoc-ib:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
        .kbdoc-ib.on{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
        .kbdoc-ib.fav{color:var(--dsw-alias-state-warn-primary)}.kbdoc-ib.fav svg path{fill:currentColor}
        .kbdoc-peek{display:flex;flex-direction:column;min-height:0;min-width:0;background:var(--dsw-alias-bg-base);border-left:0.5px solid var(--dsw-alias-border-l2);padding:12px 16px 0;overflow:auto}
        .kbdoc-split.has-peek{grid-template-columns:220px minmax(0,1fr) 300px}
        .kbdoc-pa{position:sticky;bottom:0;margin-top:auto;padding:12px 0 14px;background:var(--dsw-alias-bg-base)}
        .kbdoc-split.has-peek.narrow{grid-template-columns:200px minmax(0,1fr)}
        .narrow .kbdoc-peek{position:absolute;top:0;right:0;bottom:0;left:200px;z-index:6;border-left:none;box-shadow:-12px 0 32px -16px var(--dsw-alias-bg-mask-2)}
        .narrow .kbdoc-pv{height:min(260px,34vh)}
        .kbdoc-ph{display:flex;align-items:center;gap:4px;margin-bottom:12px}.kbdoc-pt{flex:1;font-weight:600;word-break:break-word}
        .kbdoc-pv{flex:none;height:min(220px,26vh);border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);display:grid;place-items:center;color:var(--dsw-alias-label-tertiary);margin-bottom:14px}
        .kbdoc-pv .kbdoc-img{object-fit:contain}
        .kbdoc-kv{display:grid;grid-template-columns:88px 1fr;gap:6px 8px;font-size:13px;margin:0 0 16px}.kbdoc-kv dt{color:var(--dsw-alias-label-tertiary)}.kbdoc-kv dd{margin:0;word-break:break-word}
        .kbdoc-rd{display:flex;gap:6px;align-items:flex-start}.kbdoc-rd svg{flex:none;margin-top:2px}.kbdoc-rd.no{color:var(--dsw-alias-label-tertiary)}
        .kbdoc-pa{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
        .kbdoc-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);cursor:pointer;font:inherit;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary);text-decoration:none;white-space:nowrap}
        .kbdoc-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-sendbtn{flex:none}.kbdoc-btn[disabled]{opacity:.5;cursor:default}
        .kbdoc-btn.primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);border-color:transparent}
        .kbdoc-btn.primary.danger{background:var(--dsw-alias-state-error-primary)}
        .kbdoc-newf{flex:none}
        .kbdoc-dz{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;border:1.5px dashed var(--dsw-alias-border-l3);border-radius:12px;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:13px;padding:16px;min-height:200px;transition:border-color .15s,background .15s,color .15s}
        .kbdoc-dz strong{font-weight:600;color:var(--dsw-alias-label-primary)}.kbdoc-dz span{font-size:12px;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-dz:hover,.files-over .kbdoc-dz{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-brand-primary)}
        .kbdoc-dz.big{min-height:220px;margin-top:8px}
        .kbdoc-list .kbdoc-dz{min-height:56px;flex-direction:row;gap:10px;margin-top:8px}
        .kbdoc-dropveil{position:absolute;inset:0;z-index:20;display:grid;place-items:center;pointer-events:none;background:color-mix(in srgb,var(--dsw-alias-bg-base) 55%,transparent)}
        .kbdoc-dropin{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:36px 44px;border-radius:16px;border:2px dashed var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-base);max-width:420px;color:var(--dsw-alias-brand-primary)}
        .kbdoc-dropin strong{color:var(--dsw-alias-label-primary)}.kbdoc-dropin span{font-size:13px;color:var(--dsw-alias-label-secondary)}
        .dnd .kbdoc-tn[data-drop],.dnd .kbdoc-sub[data-drop],.dnd .kbdoc-tl[data-drop]{outline:1px dashed var(--dsw-alias-border-l3);outline-offset:-1px}
        .dnd .kbdoc-tn.drop-on,.dnd .kbdoc-sub.drop-on,.kbdoc-tn.drop-on,.kbdoc-sub.drop-on{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-tn.ins-before{box-shadow:0 -2px 0 0 var(--dsw-alias-brand-primary)}.kbdoc-tn.ins-after{box-shadow:0 2px 0 0 var(--dsw-alias-brand-primary)}
        .kbdoc-sub.ins-before{box-shadow:-2px 0 0 0 var(--dsw-alias-brand-primary)}.kbdoc-sub.ins-after{box-shadow:2px 0 0 0 var(--dsw-alias-brand-primary)}
        .kbdoc-tn[draggable=true],.kbdoc-sub[draggable=true],.kbdoc-card[draggable=true],.kbdoc-row[draggable=true]{cursor:grab}
        .dragging{opacity:.45}
        .kbdoc-dhint{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:45;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);padding:9px 16px;border-radius:999px;font-size:13px;pointer-events:none;max-width:90vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .kbdoc-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:46;display:flex;align-items:center;gap:12px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);padding:9px 16px;border-radius:999px;font-size:13px;max-width:92vw}
        .kbdoc-tbtn{border:none;background:none;color:inherit;text-decoration:underline;cursor:pointer;font:inherit;font-weight:600;padding:0;white-space:nowrap}
        .kbdoc-pop{position:fixed;z-index:44;width:232px;background:var(--dsw-alias-bg-base);border:0.5px solid var(--dsw-alias-border-l3);border-radius:10px;box-shadow:0 12px 32px -12px var(--dsw-alias-bg-mask-2);padding:4px}
        .kbdoc-pop hr{border:none;border-top:0.5px solid var(--dsw-alias-border-l2);margin:4px 0}
        .kbdoc-mi{display:flex;align-items:center;gap:10px;width:100%;height:32px;padding:0 10px;border:none;background:none;border-radius:7px;cursor:pointer;text-align:left;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);text-decoration:none}
        .kbdoc-mi:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover)}.kbdoc-mi.danger{color:var(--dsw-alias-state-error-primary)}.kbdoc-mi[disabled]{opacity:.45;cursor:default}
        .kbdoc-veil{position:fixed;inset:0;z-index:50;background:var(--dsw-alias-bg-mask-2);display:grid;place-items:center;padding:16px}
        .kbdoc-dlg{width:100%;max-width:380px;max-height:84vh;display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);border-radius:14px;border:0.5px solid var(--dsw-alias-border-l3);box-shadow:0 24px 60px -20px var(--dsw-alias-bg-mask-2);padding:18px}
        .kbdoc-dlg h3{margin:0 0 4px;font-size:16px}.kbdoc-sd{margin:0 0 12px;font-size:13px;color:var(--dsw-alias-label-secondary);word-break:break-word}
        .kbdoc-fl{display:block;font-size:12px;color:var(--dsw-alias-label-tertiary);margin:8px 0 12px}
        .kbdoc-in{display:block;width:100%;box-sizing:border-box;height:34px;margin-top:4px;border-radius:8px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);padding:0 10px;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}
        .kbdoc-acts{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
        .kbdoc-pick{overflow:auto;border:0.5px solid var(--dsw-alias-border-l2);border-radius:10px;padding:4px;margin-bottom:12px;max-height:46vh;display:flex;flex-direction:column}
        @media (max-width:720px){
          .kbdoc{padding:0 0 12px}
          .kbdoc-split{grid-template-columns:1fr}
          .kbdoc-side{border-right:none;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
          .kbdoc-main{padding:0 0 16px}
          .kbdoc-row,.kbdoc-row.head{grid-template-columns:1fr 68px}.kbdoc-row>.kbdoc-muted,.kbdoc-row.head>span:nth-child(n+2):not(:last-child){display:none}
          .kbdoc-split.has-peek.narrow{grid-template-columns:1fr}
          .narrow .kbdoc-peek{position:fixed;inset:0;left:0;z-index:60;box-shadow:none}
          .kbdoc-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
          .kbdoc-lbl{display:none}.kbdoc-blank .kbdoc-lbl{display:inline}.kbdoc-blank .kbdoc-btn.kbdoc-sendbtn{padding:0 14px}.kbdoc-btn.kbdoc-newf,.kbdoc-btn.kbdoc-sendbtn{padding:0 9px}
          .kbdoc-gr{display:none}
          .kbdoc-oc{opacity:1}.kbdoc-oc-more{right:60px}
          .kbdoc-crumbs{flex-wrap:nowrap;overflow:hidden}.kbdoc-cb,.kbdoc-here{white-space:nowrap}
          .kbdoc .kbdoc-bar[data-kbmob-fit]{flex-wrap:nowrap}.kbdoc-seg{display:none}
          .kbdoc-dhint{display:none}
        }
        @media (max-width:600px){
          .kbdoc:not([data-kb-page="documents"] *){padding-left:16px;padding-right:16px}
          .kbdoc>header h1{font-size:17px;font-weight:500}
        }
      `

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
          declareWhenReady(ctx, 'kybernos-documents: menu row', '__KB_MENU__', () => ({ id: ROW_ID, group: 'business', icon: 'folder', label: { en: 'Documents', fr: 'Documents' }, order: 40 }))
          ctx.effect(() => slots.inject(SLOT, () => slots.register({ name: SLOT, key: ROW_ID }, Page)), 'kybernos-documents: page')
        } catch (e) { console.warn('[kybernos-documents] page not mounted:', e) }
      }

      return {
        name: NAME,
        inject: ['slots'],
        apply: start,
        __test: { build, CSS, ROW_ID, SLOT, shape, matches, sizeText, dateText, kindText, errorText, fileUrl, lang, kt, FAV, TRASH, INBOX, zoneOf, reorderNames, folderMoveError, addTarget, shownName, baseOf, parentOf },
      }
    } catch (e) {
      console.warn('[kybernos-documents] disabled:', e)
      return { apply () {} }
    }
  }
})
