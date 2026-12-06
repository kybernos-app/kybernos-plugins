// ═══════════════════════════════════════════════════════
// kybernos-documents — browser half: the « Documents » page, what Kaby filed for the person (photos, PDFs, notes they sent it) in its knowledge folder.
//
// A tree of folders on the left, the files of the folder on the right as a grid of previews or a list, a « Favoris » view, and a side panel
// with a larger preview and the file's facts. Kaby is the one that files (its tool `kaby_file`): nothing here moves, renames or deletes. Two writes only: a star
// (the favourites, kept by the host in its own folder) and « Envoyer à Kaby », which puts a file in the folder « Inbox » and opens the chat with a sentence
// asking Kaby to file it.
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
      const FAV = '\u0000fav'
      const INBOX = 'Inbox'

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
      const fileUrl = (path) => BASE + '/file?path=' + encodeURIComponent(path)
      const errorText = (r) => {
        const code = r && r.error
        if (code === 'sign-in required') return kt('Ta session a expiré : recharge la page pour te reconnecter.', 'Your session has expired: reload the page to sign in again.')
        if (code === 'origin refused') return kt('Cette page n’est pas ouverte depuis l’adresse de ton ordinateur.', 'This page is not open from your computer’s own address.')
        if (code === 'network') return kt('Le serveur local ne répond pas. Réessaie dans un instant.', 'The local server does not answer. Try again in a moment.')
        if (code === 'too-many') return kt('Trop de favoris : retires-en un d’abord.', 'Too many favourites: remove one first.')
        if (code === 'too-large') return kt('Ce fichier dépasse 20 Mo.', 'This file is over 20 MB.')
        if (code === 'not-allowed') return kt('Les programmes et les scripts ne sont pas rangés ici.', 'Programs and scripts are not filed here.')
        if (code === 'bad-name' || code === 'empty') return kt('Ce fichier ne peut pas être envoyé tel quel.', 'This file cannot be sent as it is.')
        if (code === 'not-found') return kt('Ce fichier n’est plus là.', 'This file is no longer there.')
        return kt('Ça n’a pas marché.', 'That did not work.')
      }

      // ── pure helpers (tested) ───────────────────────────────────────────────────────
      const sizeText = (n) => (typeof n !== 'number' || n < 0 ? '' : n < 1024 ? n + kt(' o', ' B') : n < 1048576 ? Math.round(n / 1024) + kt(' Ko', ' KB') : (n / 1048576).toFixed(1).replace('.', lang() === 'fr' ? ',' : '.') + kt(' Mo', ' MB'))
      const dateText = (iso) => {
        try { return new Date(iso).toLocaleDateString(lang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) } catch (e) { return '' }
      }
      const KIND_LABEL = { image: ['Photo', 'Photo'], pdf: ['PDF', 'PDF'], text: ['Note', 'Note'], sheet: ['Tableur', 'Spreadsheet'], doc: ['Document', 'Document'], slides: ['Présentation', 'Slides'], audio: ['Audio', 'Audio'], video: ['Vidéo', 'Video'], link: ['Lien', 'Link'], other: ['Fichier', 'File'] }
      const kindText = (k) => { const l = KIND_LABEL[k] || KIND_LABEL.other; return kt(l[0], l[1]) }
      /** The folders whose parent is `parent`, the files in `parent`, and how many files are under each folder (all levels). */
      const shape = (data) => {
        const folders = Array.isArray(data && data.folders) ? data.folders : []
        const files = Array.isArray(data && data.files) ? data.files : []
        const count = {}
        for (const f of files) {
          let p = f.parent
          while (typeof p === 'string' && p !== '') { count[p] = (count[p] || 0) + 1; const i = p.lastIndexOf('/'); p = i < 0 ? '' : p.slice(0, i) }
        }
        return {
          folders, files, count,
          kids: (parent) => folders.filter((f) => f.parent === parent),
          filesIn: (parent) => files.filter((f) => f.parent === parent),
          favorites: () => files.filter((f) => f.favorite === true),
        }
      }
      /** What the search finds: files whose name holds every word, folders too, case and accents ignored. */
      const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      const matches = (name, q) => { const words = fold(q).split(/\s+/).filter(Boolean); const n = fold(name); return words.every((w) => n.indexOf(w) >= 0) }

      // ── the page ─────────────────────────────────────────────────────────────────────
      const build = (React) => {
        const h = React.createElement
        const { useState, useEffect, useCallback, useRef } = React
        const Icon = ({ d, size }) => h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
        const ICON = {
          folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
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
        }
        const kindIcon = (k) => (k === 'image' ? ICON.image : ICON.file)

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

        const Page = () => {
          const [data, setData] = useState(null)
          const [error, setError] = useState('')
          const [cwd, setCwd] = useState('')
          const [open, setOpen] = useState({})
          const [view, setView] = useState(() => { try { return localStorage.getItem('kybernos.documents.view') === 'list' ? 'list' : 'grid' } catch (e) { return 'grid' } })
          const [q, setQ] = useState('')
          const [peek, setPeek] = useState(null)
          const [busy, setBusy] = useState(false)
          const picker = useRef(null)
          const alive = useRef(true)
          const refresh = useCallback(async () => {
            const r = await send('/list', { method: 'GET' })
            if (!alive.current) return
            if (r.ok) { setData(r); setError('') } else setError(errorText(r))
          }, [])
          useEffect(() => { alive.current = true; refresh(); return () => { alive.current = false } }, [refresh])
          const setViewKept = (v) => { setView(v); try { localStorage.setItem('kybernos.documents.view', v) } catch (e) { /* no storage */ } }
          const star = async (f) => {
            const on = f.favorite !== true
            const r = await send('/favorite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: f.path, on }) })
            if (!r.ok) { setError(errorText(r)); return }
            const favs = new Set(Array.isArray(r.favorites) ? r.favorites : [])
            setData((d) => (d === null ? d : Object.assign({}, d, { files: d.files.map((x) => Object.assign({}, x, { favorite: favs.has(x.path) })) })))
            setPeek((p) => (p !== null && p.path === f.path ? Object.assign({}, p, { favorite: on }) : p))
          }
          /** Sends the chosen files to the « Inbox » folder one by one, then opens the chat with the sentence that asks Kaby to file them. */
          const sendToKaby = async (list) => {
            const picked = Array.from(list || [])
            if (picked.length === 0 || busy) return
            setBusy(true)
            const sent = []
            let failed = ''
            for (const file of picked) {
              const r = await send('/upload', { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) }, body: file })
              if (r.ok) sent.push(r.path.split('/').pop())
              else failed = errorText(r)
            }
            if (!alive.current) return
            setBusy(false)
            setError(failed)
            await refresh()
            if (sent.length === 0) return
            setCwd(INBOX); setQ(''); setPeek(null)
            const names = sent.slice(0, 5).map((n) => '« ' + n + ' »').join(', ') + (sent.length > 5 ? ' …' : '')
            const text = kt('J’ai déposé ' + (sent.length === 1 ? 'un fichier' : sent.length + ' fichiers') + ' dans le dossier « ' + INBOX + ' » de mes documents (' + names + '). Range-' + (sent.length === 1 ? 'le' : 'les') + ' dans le bon dossier. ', 'I put ' + (sent.length === 1 ? 'a file' : sent.length + ' files') + ' in the “' + INBOX + '” folder of my documents (' + names + '). File ' + (sent.length === 1 ? 'it' : 'them') + ' in the right folder. ')
            try { if (typeof window.__KB_ASK__ === 'function') window.__KB_ASK__(text) } catch (e) { /* the chat could not open */ }
          }
          const sendButton = (cls) => h('button', { type: 'button', className: 'kbdoc-btn primary' + (cls ? ' ' + cls : ''), disabled: busy, 'data-kb': 'documents-send', onClick: () => { if (picker.current) picker.current.click() } }, h(Icon, { d: ICON.upload, size: 15 }), h('span', null, busy ? kt('Envoi…', 'Sending…') : kt('Envoyer à Kaby', 'Send to Kaby')))
          const pickerInput = h('input', { key: 'picker', ref: picker, type: 'file', multiple: true, hidden: true, 'aria-hidden': true, tabIndex: -1, onChange: (e) => { const l = e.target.files; sendToKaby(l); try { e.target.value = '' } catch (err) { /* old browsers */ } } })
          const ask = (f) => {
            const text = kt('À propos du document « ' + f.name + ' » (dans tes documents : ' + f.path + ') : ', 'About the document “' + f.name + '” (in your documents: ' + f.path + '): ')
            try { if (typeof window.__KB_ASK__ === 'function') window.__KB_ASK__(text) } catch (e) { /* the chat could not open */ }
          }

          const s = shape(data)
          const help = (typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-documents' }) : null)
          const title = h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-titlerow' }, h('h1', { className: 'kb6-title' }, kt('Documents', 'Documents')), help))

          if (data === null) {
            return h('div', { className: 'kbdoc', 'data-kb': 'documents-page' }, h('style', { 'data-plugin': '@local/kybernos-documents' }, CSS), title,
              error !== '' ? h('div', { className: 'kbdoc-banner', role: 'alert' }, error) : h('p', { className: 'kbdoc-muted' }, kt('Chargement…', 'Loading…')))
          }
          if (s.files.length === 0 && s.folders.length === 0) {
            return h('div', { className: 'kbdoc', 'data-kb': 'documents-page' }, h('style', { 'data-plugin': '@local/kybernos-documents' }, CSS), title,
              h('div', { className: 'kbdoc-blank', 'data-kb': 'documents-empty' },
                h(Icon, { d: ICON.folder, size: 40 }),
                h('h2', null, kt('Aucun document pour l’instant', 'No document yet')),
                h('p', null, kt('Envoie un fichier à Kaby : il le range dans le bon dossier, et il apparaît ici.', 'Send a file to Kaby: it files it in the right folder, and it shows here.')),
                sendButton(), pickerInput))
          }

          const searching = q.trim() !== ''
          const files = searching ? s.files.filter((f) => matches(f.name, q)) : (cwd === FAV ? s.favorites() : s.filesIn(cwd))
          const subfolders = searching ? s.folders.filter((f) => matches(f.name, q)) : (cwd === FAV ? [] : s.kids(cwd))
          const crumbs = cwd === FAV ? [{ path: FAV, name: kt('Favoris', 'Favourites') }] : (cwd === '' ? [] : cwd.split('/').map((name, i, a) => ({ path: a.slice(0, i + 1).join('/'), name })))
          const go = (p) => { setCwd(p); setQ(''); setPeek(null) }

          const treeRow = (f, depth) => {
            const kids = s.kids(f.path)
            const isOpen = open[f.path] === true || cwd === f.path || cwd.startsWith(f.path + '/')
            return h('div', { key: f.path },
              h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === f.path ? ' on' : ''), style: { paddingLeft: (4 + depth * 14) + 'px' }, onClick: () => go(f.path), 'data-path': f.path },
                h('span', { className: 'kbdoc-tw', onClick: (e) => { e.stopPropagation(); setOpen(Object.assign({}, open, { [f.path]: !isOpen })) } }, kids.length > 0 ? h('span', { className: isOpen ? 'kbdoc-rot' : '' }, h(Icon, { d: ICON.chevron, size: 12 })) : null),
                h(Icon, { d: ICON.folder, size: 15 }),
                h('span', { className: 'kbdoc-nm' }, f.name),
                h('span', { className: 'kbdoc-ct' }, String(s.count[f.path] || 0))),
              isOpen ? kids.map((k) => treeRow(k, depth + 1)) : null)
          }

          const card = (f) => h('div', { key: f.path, className: 'kbdoc-card', role: 'button', tabIndex: 0, 'data-kb': 'documents-file', onClick: () => setPeek(f), onKeyDown: (e) => { if (e.key === 'Enter') setPeek(f) } },
            h('div', { className: 'kbdoc-thumb' }, h(Preview, { f, big: false })),
            h('div', { className: 'kbdoc-cardfoot' },
              h('span', { className: 'kbdoc-nm', title: f.name }, f.name),
              h('button', { type: 'button', className: 'kbdoc-ib' + (f.favorite ? ' fav' : ''), 'aria-pressed': f.favorite === true, title: f.favorite ? kt('Retirer des favoris', 'Remove from favourites') : kt('Ajouter aux favoris', 'Add to favourites'), onClick: (e) => { e.stopPropagation(); star(f) } }, h(Icon, { d: ICON.star, size: 15 }))),
            h('span', { className: 'kbdoc-muted kbdoc-meta' }, kindText(f.kind) + ' · ' + dateText(f.mtime)))
          const row = (f) => h('div', { key: f.path, className: 'kbdoc-row', role: 'button', tabIndex: 0, 'data-kb': 'documents-file', onClick: () => setPeek(f), onKeyDown: (e) => { if (e.key === 'Enter') setPeek(f) } },
            h('span', { className: 'kbdoc-c-name' }, h('span', { className: 'kbdoc-fic' }, h(Icon, { d: kindIcon(f.kind), size: 15 })), h('span', { className: 'kbdoc-nm' }, f.name)),
            h('span', { className: 'kbdoc-muted' }, kindText(f.kind)),
            h('span', { className: 'kbdoc-muted' }, dateText(f.mtime)),
            h('span', { className: 'kbdoc-muted' }, sizeText(f.size)),
            h('button', { type: 'button', className: 'kbdoc-ib' + (f.favorite ? ' fav' : ''), 'aria-pressed': f.favorite === true, title: f.favorite ? kt('Retirer des favoris', 'Remove from favourites') : kt('Ajouter aux favoris', 'Add to favourites'), onClick: (e) => { e.stopPropagation(); star(f) } }, h(Icon, { d: ICON.star, size: 15 })))

          const where = cwd === FAV ? kt('Favoris', 'Favourites') : (cwd === '' ? kt('Tous les documents', 'All documents') : cwd.split('/').pop())
          return h('div', { className: 'kbdoc', 'data-kb': 'documents-page' },
            h('style', { 'data-plugin': '@local/kybernos-documents' }, CSS),
            title,
            error !== '' ? h('div', { className: 'kbdoc-banner', role: 'alert' }, error) : null,
            h('div', { className: 'kbdoc-split' },
              h('nav', { className: 'kbdoc-side', 'aria-label': kt('Dossiers', 'Folders') },
                h('label', { className: 'kbdoc-search' }, h(Icon, { d: ICON.search, size: 14 }), h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: kt('Rechercher', 'Search'), 'aria-label': kt('Rechercher un document', 'Search a document') })),
                h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === '' && !searching ? ' on' : ''), onClick: () => go('') }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.folder, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Tous les documents', 'All documents')), h('span', { className: 'kbdoc-ct' }, String(s.files.length))),
                h('button', { type: 'button', className: 'kbdoc-tn' + (cwd === FAV ? ' on' : ''), onClick: () => go(FAV), 'data-kb': 'documents-favorites' }, h('span', { className: 'kbdoc-tw' }), h(Icon, { d: ICON.star, size: 15 }), h('span', { className: 'kbdoc-nm' }, kt('Favoris', 'Favourites')), h('span', { className: 'kbdoc-ct' }, String(s.favorites().length))),
                h('span', { className: 'kbdoc-tl' }, kt('Dossiers', 'Folders')),
                s.kids('').map((f) => treeRow(f, 0)),
                data.truncated ? h('p', { className: 'kbdoc-muted kbdoc-small' }, kt('Le dossier est très grand : seule une partie est montrée.', 'The folder is very large: only part of it is shown.')) : null,
                h('p', { className: 'kbdoc-muted kbdoc-small kbdoc-sidefoot' }, h(Icon, { d: ICON.chat, size: 13 }), kt('Pour ranger, renommer ou déplacer, demande à Kaby dans le chat.', 'To file, rename or move, ask Kaby in the chat.'))),
              h('section', { className: 'kbdoc-main' },
                h('div', { className: 'kbdoc-bar' },
                  h('div', { className: 'kbdoc-crumbs' },
                    h('button', { type: 'button', className: 'kbdoc-cb', onClick: () => go('') }, kt('Documents', 'Documents')),
                    crumbs.map((c, i) => [h('span', { key: 's' + i, className: 'kbdoc-muted' }, '/'), i === crumbs.length - 1 ? h('span', { key: c.path, className: 'kbdoc-here' }, c.name) : h('button', { key: c.path, type: 'button', className: 'kbdoc-cb', onClick: () => go(c.path) }, c.name)])),
                  sendButton('kbdoc-sendbtn'), pickerInput,
                  h('div', { className: 'kbdoc-seg', role: 'group', 'aria-label': kt('Affichage', 'View') },
                    h('button', { type: 'button', className: 'kbdoc-ib' + (view === 'grid' ? ' on' : ''), 'aria-pressed': view === 'grid', title: kt('Grille', 'Grid'), onClick: () => setViewKept('grid') }, h(Icon, { d: ICON.grid, size: 15 })),
                    h('button', { type: 'button', className: 'kbdoc-ib' + (view === 'list' ? ' on' : ''), 'aria-pressed': view === 'list', title: kt('Liste', 'List'), onClick: () => setViewKept('list') }, h(Icon, { d: ICON.list, size: 15 })))),
                h('h2', { className: 'kbdoc-h' }, searching ? kt('Résultats', 'Results') : where),
                subfolders.length > 0 ? h('div', { className: 'kbdoc-subs' }, subfolders.map((f) => h('button', { key: f.path, type: 'button', className: 'kbdoc-sub', onClick: () => go(f.path) }, h(Icon, { d: ICON.folder, size: 15 }), h('span', null, f.name), h('span', { className: 'kbdoc-ct' }, String(s.count[f.path] || 0))))) : null,
                files.length === 0
                  ? h('p', { className: 'kbdoc-muted' }, searching ? kt('Aucun document ne correspond.', 'No document matches.') : (cwd === FAV ? kt('Touche l’étoile d’un document pour le retrouver ici.', 'Tap a document’s star to find it here.') : kt('Aucun fichier dans ce dossier.', 'No file in this folder.')))
                  : view === 'grid'
                    ? h('div', { className: 'kbdoc-grid' }, files.map(card))
                    : h('div', { className: 'kbdoc-list' },
                      h('div', { className: 'kbdoc-row head' }, h('span', null, kt('Nom', 'Name')), h('span', null, kt('Type', 'Type')), h('span', null, kt('Modifié', 'Modified')), h('span', null, kt('Taille', 'Size')), h('span', null)),
                      files.map(row))),
              peek !== null ? h('aside', { className: 'kbdoc-peek', 'data-kb': 'documents-peek', 'aria-label': peek.name },
                h('div', { className: 'kbdoc-ph' },
                  h('span', { className: 'kbdoc-pt' }, peek.name),
                  h('button', { type: 'button', className: 'kbdoc-ib' + (peek.favorite ? ' fav' : ''), 'aria-pressed': peek.favorite === true, title: kt('Favori', 'Favourite'), onClick: () => star(peek) }, h(Icon, { d: ICON.star, size: 16 })),
                  h('button', { type: 'button', className: 'kbdoc-ib', title: kt('Fermer', 'Close'), onClick: () => setPeek(null) }, h(Icon, { d: ICON.close, size: 16 }))),
                h('div', { className: 'kbdoc-pv' }, h(Preview, { f: peek, big: true })),
                h('dl', { className: 'kbdoc-kv' },
                  h('dt', null, kt('Type', 'Type')), h('dd', null, kindText(peek.kind)),
                  h('dt', null, kt('Dossier', 'Folder')), h('dd', null, peek.parent === '' ? kt('Documents', 'Documents') : peek.parent),
                  h('dt', null, kt('Modifié', 'Modified')), h('dd', null, dateText(peek.mtime)),
                  h('dt', null, kt('Taille', 'Size')), h('dd', null, sizeText(peek.size))),
                h('div', { className: 'kbdoc-pa' },
                  ['image', 'audio'].indexOf(peek.kind) >= 0 ? h('a', { className: 'kbdoc-btn', href: fileUrl(peek.path), target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { d: ICON.open, size: 15 }), kt('Ouvrir', 'Open')) : null,
                  h('a', { className: 'kbdoc-btn', href: fileUrl(peek.path), download: peek.name }, h(Icon, { d: ICON.down, size: 15 }), kt('Télécharger', 'Download')),
                  h('button', { type: 'button', className: 'kbdoc-btn primary', onClick: () => ask(peek) }, h(Icon, { d: ICON.chat, size: 15 }), kt('Demander à Kaby', 'Ask Kaby')))) : null))
        }
        return Page
      }

      const CSS = `
        .kbdoc{display:flex;flex-direction:column;gap:12px;height:100%;min-height:0;padding:0 24px 24px;color:var(--dsw-alias-label-primary);font-size:14px}
        .kbdoc-muted{color:var(--dsw-alias-label-tertiary)}
        .kbdoc-small{font-size:12px;line-height:17px;padding:8px}
        .kbdoc-banner{border-radius:10px;padding:10px 12px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-state-error-primary)}
        .kbdoc-blank{max-width:420px;margin:10vh auto 0;text-align:center;color:var(--dsw-alias-label-tertiary);display:flex;flex-direction:column;align-items:center;gap:8px}
        .kbdoc-blank h2{margin:4px 0 0;font-size:16px;color:var(--dsw-alias-label-primary)}.kbdoc-blank p{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}
        .kbdoc-split{position:relative;display:grid;grid-template-columns:240px 1fr;gap:0;flex:1 1 auto;min-height:0;border:0.5px solid var(--dsw-alias-border-l2);border-radius:12px;overflow:hidden}
        .kbdoc-side{display:flex;flex-direction:column;gap:2px;padding:10px 8px;background:var(--dsw-alias-bg-layer-1);border-right:0.5px solid var(--dsw-alias-border-l2);overflow:auto;min-height:0}
        .kbdoc-sidefoot{display:flex;gap:6px;margin-top:auto}
        .kbdoc-search{display:flex;align-items:center;gap:8px;height:32px;margin:0 2px 8px;padding:0 10px;border-radius:8px;background:var(--dsw-alias-bg-base);border:0.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-tertiary)}
        .kbdoc-search input{border:none;background:none;outline:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);width:100%}
        .kbdoc-tl{font-size:12px;color:var(--dsw-alias-label-tertiary);padding:12px 8px 4px}
        .kbdoc-tn{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:0 8px 0 4px;border:none;background:none;border-radius:8px;cursor:pointer;text-align:left;color:var(--dsw-alias-label-secondary);font:inherit}
        .kbdoc-tn:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-tn.on{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
        .kbdoc-tw{width:16px;height:16px;display:grid;place-items:center;color:var(--dsw-alias-label-tertiary);flex:none}
        .kbdoc-rot svg{transform:rotate(90deg)}
        .kbdoc-nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary)}
        .kbdoc-ct{font-size:12px;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:auto;padding:0 20px 24px}
        .kbdoc-bar{display:flex;align-items:center;gap:8px;min-height:52px;position:sticky;top:0;background:var(--dsw-alias-bg-base);z-index:2}
        .kbdoc-crumbs{flex:1;display:flex;align-items:center;gap:4px;min-width:0;flex-wrap:wrap}
        .kbdoc-cb{border:none;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary);padding:2px 4px;border-radius:6px;font:inherit}.kbdoc-cb:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-here{color:var(--dsw-alias-label-primary);font-weight:500;padding:2px 4px}
        .kbdoc-seg{display:flex;gap:2px}
        .kbdoc-h{margin:0 0 14px;font-size:20px;line-height:28px;font-weight:600}
        .kbdoc-subs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:18px}
        .kbdoc-sub{display:flex;align-items:center;gap:8px;height:36px;padding:0 12px;border-radius:10px;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);cursor:pointer;color:var(--dsw-alias-label-secondary);font:inherit}
        .kbdoc-sub span:first-of-type{color:var(--dsw-alias-label-primary)}.kbdoc-sub:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:14px}
        .kbdoc-card{display:flex;flex-direction:column;gap:4px;cursor:pointer;border-radius:12px;padding:6px;outline:none}
        .kbdoc-card:hover,.kbdoc-card:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-thumb{height:132px;border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);display:grid;place-items:center;color:var(--dsw-alias-label-tertiary)}
        .kbdoc-img{width:100%;height:100%;object-fit:cover;display:block}
        .kbdoc-text{margin:0;width:100%;height:100%;padding:10px;overflow:hidden;font:11px/15px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);text-align:left}
        .kbdoc-text.big{font-size:12px;line-height:17px;overflow:auto}
        .kbdoc-glyph{display:flex;flex-direction:column;align-items:center;gap:6px}
        .kbdoc-ext{font-size:11px;font-weight:600;letter-spacing:.04em}
        .kbdoc-cardfoot{display:flex;align-items:center;gap:4px;min-width:0;padding:2px 2px 0}
        .kbdoc-meta{font-size:12px;padding:0 2px}
        .kbdoc-list{display:flex;flex-direction:column}
        .kbdoc-row{display:grid;grid-template-columns:1fr 110px 110px 70px 36px;align-items:center;gap:12px;min-height:44px;padding:0 8px;border-radius:8px;cursor:pointer;outline:none}
        .kbdoc-row:hover,.kbdoc-row:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-row.head{min-height:32px;cursor:default;font-size:12px;color:var(--dsw-alias-label-tertiary);border-bottom:0.5px solid var(--dsw-alias-border-l2);border-radius:0;margin-bottom:4px}
        .kbdoc-row.head:hover{background:none}
        .kbdoc-c-name{display:flex;align-items:center;gap:10px;min-width:0}
        .kbdoc-fic{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);flex:none}
        .kbdoc-ib{width:30px;height:30px;display:grid;place-items:center;border:none;background:none;border-radius:8px;cursor:pointer;color:var(--dsw-alias-label-tertiary);flex:none}
        .kbdoc-ib:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
        .kbdoc-ib.on{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
        .kbdoc-ib.fav{color:var(--dsw-alias-state-warn-primary)}.kbdoc-ib.fav svg path{fill:currentColor}
        .kbdoc-peek{position:absolute;top:0;right:0;bottom:0;width:340px;max-width:100%;background:var(--dsw-alias-bg-base);border-left:0.5px solid var(--dsw-alias-border-l2);box-shadow:-12px 0 32px -16px var(--dsw-alias-bg-mask-2);padding:12px 16px;overflow:auto;z-index:6}
        .kbdoc-ph{display:flex;align-items:center;gap:4px;margin-bottom:12px}.kbdoc-pt{flex:1;font-weight:600;word-break:break-word}
        .kbdoc-pv{height:220px;border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1);border:0.5px solid var(--dsw-alias-border-l2);display:grid;place-items:center;color:var(--dsw-alias-label-tertiary);margin-bottom:14px}
        .kbdoc-pv .kbdoc-img{object-fit:contain}
        .kbdoc-kv{display:grid;grid-template-columns:88px 1fr;gap:6px 8px;font-size:13px;margin:0 0 16px}.kbdoc-kv dt{color:var(--dsw-alias-label-tertiary)}.kbdoc-kv dd{margin:0;word-break:break-word}
        .kbdoc-pa{display:flex;gap:8px;flex-wrap:wrap}
        .kbdoc-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:8px;border:0.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-base);cursor:pointer;font:inherit;font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary);text-decoration:none;white-space:nowrap}
        .kbdoc-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbdoc-sendbtn{flex:none}.kbdoc-btn[disabled]{opacity:.6;cursor:default}
        .kbdoc-btn.primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);border-color:transparent}
        @media (max-width:720px){
          .kbdoc{padding:0 12px 12px}
          .kbdoc-split{grid-template-columns:1fr}
          .kbdoc-side{border-right:none;border-bottom:0.5px solid var(--dsw-alias-border-l2);max-height:40vh}
          .kbdoc-main{padding:0 12px 16px}
          .kbdoc-row,.kbdoc-row.head{grid-template-columns:1fr 36px}.kbdoc-row>.kbdoc-muted,.kbdoc-row.head>span:nth-child(n+2):not(:last-child){display:none}
          .kbdoc-peek{width:100%}
          .kbdoc-grid{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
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
        __test: { build, CSS, ROW_ID, SLOT, shape, matches, sizeText, dateText, kindText, errorText, fileUrl, lang, kt, FAV },
      }
    } catch (e) {
      console.warn('[kybernos-documents] disabled:', e)
      return { apply () {} }
    }
  }
})
