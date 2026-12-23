    // ── Runtime MiniApp générique
    const KbMiniApp = ({ text, name, path, renderer, kind, meta }) => {
      const startTime = React.useRef(Date.now())
      const [round, setRound] = React.useState(1)
      const Comp = KB_MINIAPP_COMPONENTS[renderer] || KB_MINIAPP_COMPONENTS.generic

      const handleScore = React.useCallback((score, max, meta) => {
        const duration = Date.now() - startTime.current
        const fullMeta = Object.assign({ round: round, duration_ms: duration }, meta || {})
        kbProgressRecord(path, score, max, fullMeta)
      }, [path, round])

      const handleReplay = React.useCallback(() => {
        setRound((r) => r + 1)
        startTime.current = Date.now()
      }, [])

      const handleEditParams = React.useCallback(() => {
        const skillName = 'artifact-' + kind
        try { kbPrefillDraft('/' + skillName + kbe(' Regenerate this artifact with different settings.')) } catch (e) {}
      }, [kind])

      // Props passées au renderer spécifique
      const rendererProps = { text: text, name: name, path: path }
      if (renderer === 'quiz') {
        rendererProps.onScore = handleScore
        rendererProps.onEditParams = handleEditParams
        rendererProps.round = round
        rendererProps.onReplay = handleReplay
      } else if (renderer === 'cards') {
        rendererProps.onReplay = handleReplay
        rendererProps.round = round
      } else if (renderer === 'places') {
        rendererProps.meta = (meta !== null && typeof meta === 'object') ? meta : {}
      }

      // data-kb-nom : le nom du fichier .miniapp.json — le bouton « App » de
      // kybernos-miniapps s'en sert pour nommer l'app native installée.
      return h('div', { className: 'kbma-root', 'data-kb': 'miniapp', 'data-renderer': renderer, 'data-kb-nom': String(name || '') },
        h(Comp, rendererProps))
    }

    const ArtView = ({ path, name, onBack, onPopup }) => {
      const load = useArtLoad(path)
      const kind = kbArtType(name)
      return h('div', { className: 'kbg-root' },
        h('button', { type: 'button', className: 'kbg-back', onClick: () => { if (kbEmbedCanLeave() === true) onBack() } }, '← ' + kbt('deliverables.back')),
        h('div', { className: 'kb4-pagehead kb6-vhead' },
          h('span', { className: 'kb6-vico kb8-sl-stage', 'data-kb': 'artview-ico' }, kbTiArt(kbTiOfName(name))),
          name,
          (typeof onPopup === 'function' ? h('button', { type: 'button', className: 'kbq-btn', 'data-kb': 'artview-popup', title: kbe('Open in a popup without leaving the page'), onClick: () => onPopup(path, name) }, Icon('maximize2', 13), ' Popup') : null),
          // Une miniapp peut se poser dans la barre latérale droite sans passer
          // par le chat : c'est le même état que le clic sur une carte livrable,
          // donc le même panneau (le texte est déjà chargé ici).
          (kind.id === 'miniapp' && load.state === 'ok'
            ? h('button', {
              type: 'button', className: 'kbq-btn', 'data-kb': 'artview-sidebar',
              title: kbe('Open in the right sidebar'),
              onClick: () => { try { kbMiniAppOpen(name, load.text, 'sidebar', path) } catch (e) {} },
            }, Icon('panelRight', 13), ' Sidebar')
            : null),
          h('span', { className: 'kb6-type', style: { background: kind.tint, '--kb6-ink': kind.color } }, kind.label)),
        h(ArtBody, { name: name, load: load, path: path }))
    }

    // Popup : panneau lateral superpose (le mode « side » de la maquette).
    // La page reste derriere — on ouvre, on rejoue, on ferme.
    const KbArtPopup = ({ path, name, onClose }) => {
      const artRevPair = React.useState(0)
      const artRev = artRevPair[0]
      const setArtRev = artRevPair[1]
      const load = useArtLoad(path, artRev)
      const popSharePair = React.useState(null)
      const popShare = popSharePair[0]
      const setPopShare = popSharePair[1]
      const popPubPair = React.useState(null)
      const popPub = popPubPair[0]
      const setPopPub = popPubPair[1]
      useKbSites()
      const pageOnline = kbIsPage(name) ? kbSites.siteOf(path) : null
      const canPublish = kbIsPage(name) && kbSites.shown()
      const kind = kbArtType(name)
      const fileEditor = kbFileEditors.forName(name)
      // The bar of DSH's file preview (Comment · Edit · Share · ⋯), when the plugin that draws it is on: the same bar here, and its page renderer for an HTML page.
      const fileBar = (() => { try { const b = window.__KB_FILE_BAR__; return b !== null && typeof b === 'object' && b.v === 1 && typeof b.Bar === 'function' ? b : null } catch (e) { return null } })()
      const barPage = fileBar !== null && kbIsPage(name) && typeof fileBar.Page === 'function'
      const popWidthPair = React.useState(null)
      const popWidth = popWidthPair[0]
      const setPopWidth = popWidthPair[1]
      const contentLeft = () => {
        try {
          const root = document.querySelector('.kbg-root')
          const left = (root !== null && root !== undefined) ? root.getBoundingClientRect().left : 280
          return Math.max(280, left)
        } catch (e) { return 280 }
      }
      const popMaxWidth = () => Math.max(500, window.innerWidth - contentLeft() - 16)
      const startPopResize = (ev) => {
        try {
          ev.preventDefault()
          const pop = ev.currentTarget.parentElement
          const startW = pop.getBoundingClientRect().width
          const startX = ev.clientX
          const maxW = popMaxWidth()
          const onMove = (mv) => {
            try { setPopWidth(Math.min(Math.max(startW + (startX - mv.clientX), 500), maxW)) } catch (e) { /* keep last width */ }
          }
          const onUp = () => {
            try { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) } catch (e) { /* listeners gone */ }
          }
          document.addEventListener('mousemove', onMove)
          document.addEventListener('mouseup', onUp)
        } catch (e) { /* resize is best effort */ }
      }
      const popFull = popWidth !== null && popWidth >= popMaxWidth() - 1
      const togglePopFull = () => {
        try { setPopWidth(popFull === true ? null : popMaxWidth()) } catch (e) { /* toggle best effort */ }
      }
      // Origine (28/09) : retrouver le chat et la section qui ont livré la
      // dernière version du fichier. La recherche interroge les journaux de
      // session côté hôte (`/kybernos/art-origin`) et ne tourne qu'au clic.
      const originPair = React.useState(null)
      const origin = originPair[0]
      const setOrigin = originPair[1]
      const findOrigin = () => {
        if (origin === 'loading') return
        setOrigin('loading')
        try {
          fetch('/kybernos/art-origin?path=' + encodeURIComponent(String(path || '')))
            .then((r) => r.json())
            .then((o) => setOrigin(o !== null && o !== undefined && typeof o === 'object' ? o : { found: false }))
            .catch(() => setOrigin({ found: false, error: kbe('Search unavailable') }))
        } catch (e) { setOrigin({ found: false, error: kbe('Search unavailable') }) }
      }
      const leave = () => { if (kbEmbedCanLeave() === true) onClose() }
      // Reload: an embedded editor holding unsaved changes asks first (the same guard as leaving), then the counter becomes the
      // time of the click, so a file shown by its address is asked again under a new query and nothing comes from the cache.
      const reloadFile = () => {
        if (kbEmbedCanLeave() !== true) return
        try { setArtRev((n) => Math.max(Date.now(), (typeof n === 'number' ? n : 0) + 1)) } catch (e) { /* a refresh that fails changes nothing */ }
      }
      React.useEffect(() => {
        const onKey = (ev) => { if (ev.key === 'Escape' && ev.defaultPrevented !== true) leave() }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [])
      return h('div', { className: 'kb6-popwrap', 'data-kb': 'art-popup' },
        h('div', { className: 'kb6-popscrim', onClick: leave, 'aria-hidden': 'true' }),
        h('div', { className: 'kb6-pop', role: 'dialog', 'aria-label': name, 'aria-modal': 'true', style: (popWidth !== null) ? { width: popWidth + 'px' } : null },
          h('div', { className: 'kb6-popresize', 'data-kb': 'art-popup-resize', title: kbe('Resize (drag the left edge)'), onMouseDown: startPopResize }),
          h('div', { className: 'kb6-pophead' },
            h('span', { className: 'kb6-vico kb8-sl-stage', 'data-kb': 'artpop-ico' }, kbTiArt(kbTiOfName(name))),
            h('div', { className: 'kb6-poptitle' },
              h('div', { className: 'kb6-popname' }, name),
              // the folder, not the whole address of the file on this computer (pilot U.8, H.8); the full path stays on hover
              h('div', { className: 'kb6-popsub', title: path }, kind.label + ' · ' + (String(path || '').split('/').slice(-2, -1)[0] || path))),
            h('div', { className: 'kb6-popactions' },
              fileBar !== null ? h(fileBar.Bar, { absolutePath: path, sessionId: '' }) : null,
              fileBar === null && fileEditor !== null ? h('button', { type: 'button', className: 'kb6-popx', 'data-kb': 'art-popup-edit', title: kbe('Edit this file'), 'aria-label': kbe('Edit'), onClick: () => { try { fileEditor.open(path, name) } catch (e) { /* the editor cannot open: nothing happens */ } } }, Icon('pencil', 14)) : null,
              h('button', { type: 'button', className: 'kb6-popx' + (popFull === true ? ' on' : ''), 'data-kb': 'art-popup-full', 'aria-pressed': popFull === true ? 'true' : 'false', title: kbe('Full page'), onClick: togglePopFull }, Icon('maximize2', 14)),
              canPublish === true ? h('button', { type: 'button', className: 'kb6-popx kb6-pubbtn' + (pageOnline !== null ? ' live' : ''), 'data-kb': 'art-popup-publish', title: pageOnline !== null ? kbe('This page is online: see its options') : kbe('Put this page online on the internet'), onClick: (e) => setPopPub({ path: path, name: name, view: null, anchor: kbAncreDe(e.currentTarget) }) }, Icon('globe', 14), h('span', null, pageOnline !== null ? kbe('Online') : kbe('Publish'))) : null,
              fileBar !== null ? null : h('button', { type: 'button', className: 'kb6-popx', 'data-kb': 'art-popup-share', title: kbt('kbui.share'), 'aria-label': kbt('kbui.share'), onClick: (e) => setPopShare({ kind: 'deliverable', id: path, titre: name, path: path, anchor: kbAncreDe(e.currentTarget) }) }, Icon('share', 14)),
              // Re-reads the file from disk and redraws the preview: while the agent rewrites a page, this is how the person sees the new
              // state without closing the pane. It re-runs the whole read (`useArtLoad` on `artRev`), so a truncated or failed read recovers too.
              barPage === true ? null : h('button', { type: 'button', className: 'kb6-popx', 'data-kb': 'art-popup-reload', title: kbe('Reload the file from disk', 'Relire le fichier depuis le disque'), 'aria-label': kbe('Reload', 'Recharger'), onClick: reloadFile }, Icon('refresh', 14)),
              fileBar !== null ? null : h('button', { type: 'button', className: 'kb6-popx', 'data-kb': 'art-popup-origin', title: kbe('Find the chat and section that delivered this file'), 'aria-label': kbe('Find origin'), onClick: findOrigin }, Icon('rotateCcw', 14)),
              h('button', { type: 'button', className: 'kb6-popx', 'data-kb': 'art-popup-close', title: kbe('Close (Esc)'), 'aria-label': kbe('Close'), onClick: leave }, '✕'))),
          origin !== null && origin !== undefined
            ? h('div', { className: 'kb6-origin', 'data-kb': 'art-popup-origin-result' },
              origin === 'loading'
                ? h('span', { className: 'kb6-origin-line' }, kbe('Searching chats…'))
                : origin.found === true
                  ? h('div', null,
                    h('div', { className: 'kb6-origin-line' }, (origin.how === 'talk' ? kbe('Last chat to mention it') : kbe('Delivered by')) + ' « ' + (origin.title !== null && origin.title !== undefined && origin.title !== '' ? origin.title : String(origin.sessionId || '')) + ' »' + (typeof origin.time === 'string' && origin.time.length > 10 ? ' · ' + origin.time.slice(0, 16).replace('T', ' ') : '')),
                    origin.excerpt !== null && origin.excerpt !== undefined && origin.excerpt !== ''
                      ? h('div', { className: 'kb6-origin-excerpt' }, kbe('Section') + ' : « …' + origin.excerpt + '… »')
                      : null)
                  : h('span', { className: 'kb6-origin-line' }, origin.error !== null && origin.error !== undefined ? origin.error : kbe('No chat mentions this file')))
            : null,
          h('div', { className: 'kb6-popbody', style: barPage === true ? { display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' } : undefined }, barPage === true ? h(fileBar.Page, { absolutePath: path, version: artRev, sessionId: '' }) : h(ArtBody, { name: name, load: load, path: path, rev: artRev })),
          (popShare !== null ? h(KbShareDialog, { item: popShare, onClose: () => setPopShare(null) }) : null),
          (popPub !== null ? h(KbPublishDialog, { item: popPub, onClose: () => setPopPub(null) }) : null))
      )
    }
    class KbBoundary extends React.Component {
      constructor(p) { super(p); this.state = { err: null }; this.stack = '' }
      static getDerivedStateFromError(e) { return { err: e } }
      componentDidCatch(e, info) {
        this.stack = info !== null && info !== undefined && typeof info.componentStack === 'string' ? info.componentStack : ''
        try { console.error('KYBERNOS boundary:', e !== null && e !== undefined && e.message ? e.message : e) } catch (e2) { /* console */ }
      }
      render() {
        if (this.state.err !== null) {
          const msg = this.state.err !== null && this.state.err !== undefined && this.state.err.message ? this.state.err.message : String(this.state.err)
          return h('pre', { className: 'kb6-pre' }, kbe('Kybernos render error: ') + msg + (this.stack !== '' ? '\n' + this.stack : ''))
        }
        return this.props.children
      }
    }
    // <kb-creation-sources>
    // The things a plugin keeps that are not files (the Dashboards, the Apps) and that the person finds in Creations next to the files: a plugin declares a source here
    // and the page draws a tile and one card per item (docs/dev/creation-sources.md). The core knows no such plugin by name.
    //   window.__KB_CREATIONS__.register({ id, label: { en, fr }, desc: { en, fr }, art, order, foldsRow, load: () => Promise<items>, open: (item) => void, home: () => void })
    // An item is { id, title, sub, mtimeMs }. `foldsRow` names the menu row the source replaces: that row is hidden only while the source is declared, so the page never
    // becomes unreachable; `home` opens the plugin's own page (the way in when there is no item yet). Pure: nothing here reads the page except the guarded window.
    const KB_SRC_MAX = 6
    const KB_SRC_ID = /^[a-z][a-z0-9-]{1,23}$/
    const kbSrcText = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max && !/[<>]/.test(v)
    /** `{ ok: true, entry }` (the source as the page keeps it) or `{ ok: false, errors }`. Never throws. */
    const kbSrcCheck = (e, taken) => {
      const errors = []
      if (e === null || typeof e !== 'object' || Array.isArray(e)) return { ok: false, errors: ['a source is an object'] }
      for (const k of Object.keys(e)) if (['id', 'label', 'desc', 'art', 'order', 'foldsRow', 'load', 'open', 'home'].indexOf(k) < 0) errors.push('unknown key "' + k + '"')
      const id = typeof e.id === 'string' && KB_SRC_ID.test(e.id) ? e.id : null
      if (id === null) errors.push('id: 2 to 24 lower-case letters, digits or dashes, starting with a letter')
      else if (KB_ART_FAMILIES.some((f) => f.id === id) || KB_ART_TYPES.some((t) => t.id === id)) errors.push('id: "' + id + '" is a type of the core')
      else if (taken.indexOf(id) >= 0) errors.push('id: "' + id + '" is already a source')
      if (id !== null && taken.length >= KB_SRC_MAX && taken.indexOf(id) < 0) errors.push('at most ' + KB_SRC_MAX + ' sources')
      const words = (o, name, max, need) => {
        if (o === undefined && need !== true) return null
        if (o === null || typeof o !== 'object' || Array.isArray(o)) { errors.push(name + ': an object { en, fr, … }'); return null }
        const out = {}
        for (const l of Object.keys(o)) {
          if (['en', 'fr', 'es', 'ar'].indexOf(l) < 0) errors.push(name + ': "' + l + '" is not a language')
          else if (!kbSrcText(o[l], max)) errors.push(name + '.' + l + ': a text of 1 to ' + max + ' characters, no < >')
          else out[l] = o[l].trim()
        }
        if (out.en === undefined) errors.push(name + '.en: the English words are needed')
        return Object.freeze(out)
      }
      const label = words(e.label, 'label', 40, true)
      const desc = words(e.desc, 'desc', 160, false)
      const art = e.art === undefined ? 'file' : (typeof e.art === 'string' && KB_NC_ART[e.art] !== undefined ? e.art : null)
      if (art === null) errors.push('art: the name of a drawing the tiles have')
      const order = e.order === undefined ? 100 : e.order
      if (typeof order !== 'number' || !Number.isFinite(order) || Math.abs(order) > 1000) errors.push('order: a number between -1000 and 1000')
      const foldsRow = e.foldsRow === undefined || e.foldsRow === null ? null : (typeof e.foldsRow === 'string' && KB_SRC_ID.test(e.foldsRow) ? e.foldsRow : undefined)
      if (foldsRow === undefined) errors.push('foldsRow: the id of a menu row')
      if (typeof e.load !== 'function') errors.push('load: a function that returns the items')
      if (typeof e.open !== 'function') errors.push('open: a function that opens one item')
      if (e.home !== undefined && typeof e.home !== 'function') errors.push('home: a function that opens the plugin\'s own page')
      if (errors.length > 0) return { ok: false, errors }
      return { ok: true, entry: Object.freeze({ id, label, desc, art, order, foldsRow, load: e.load, open: e.open, home: typeof e.home === 'function' ? e.home : null }) }
    }
    /** The items a source's `load` gives, as the page keeps them: at most 200, each { id, title, sub, mtimeMs }; anything else is dropped. */
    const kbSrcItems = (list) => (Array.isArray(list) ? list : [])
      .filter((x) => x !== null && typeof x === 'object' && (typeof x.id === 'string' || typeof x.id === 'number') && typeof x.title === 'string' && x.title !== '')
      .slice(0, 200)
      .map((x) => ({ id: String(x.id), title: x.title.slice(0, 120), sub: typeof x.sub === 'string' ? x.sub.slice(0, 200) : '', mtimeMs: typeof x.mtimeMs === 'number' && Number.isFinite(x.mtimeMs) ? x.mtimeMs : null }))
    /** The words of a source for the language, else its English. */
    const kbSrcWord = (o, lang) => (o !== null && o !== undefined && typeof o === 'object' ? (typeof o[lang] === 'string' ? o[lang] : (typeof o.en === 'string' ? o.en : '')) : '')
    const kbCreationSources = (() => {
      const rows = []
      const subs = new Set()
      let seq = 0
      const fire = () => {
        subs.forEach((f) => { try { f() } catch (e) { /* a listener that is gone */ } })
        try { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kb-creations-change')) } catch (e) { /* no events */ }
      }
      const api = {
        v: 1,
        /** Says why an entry would be refused, without declaring it. */
        check: (entry) => kbSrcCheck(entry, rows.map((r) => r.entry.id)),
        /** Declares a source; returns the function that takes it back, or `null` when the entry is refused (nothing is drawn then). */
        register: (entry) => {
          const c = kbSrcCheck(entry, rows.map((r) => r.entry.id))
          if (c.ok !== true) { try { console.warn('[kybernos] creation source refused: ' + c.errors.join('; ')) } catch (e) { /* no console */ } return null }
          const mine = { entry: c.entry, seq: seq++ }
          rows.push(mine)
          rows.sort((a, b) => a.entry.order - b.entry.order || a.seq - b.seq)
          fire()
          let live = true
          return () => { if (!live) return; live = false; const i = rows.indexOf(mine); if (i >= 0) { rows.splice(i, 1); fire() } }
        },
        list: () => rows.map((r) => r.entry),
        has: (id) => rows.some((r) => r.entry.id === id),
        /** Whether a declared source stands in for the menu row `rowId` (the row then stays out of the menu). */
        folds: (rowId) => rows.some((r) => r.entry.foldsRow === rowId),
        subscribe: (f) => { subs.add(f); return () => { subs.delete(f) } },
      }
      try { if (typeof window !== 'undefined') window.__KB_CREATIONS__ = api } catch (e) { /* outside a browser */ }
      return api
    })()
    // <kb-file-editors>
    // The editors a plugin offers for the files of Creations (the Office files today): the viewer of a file shows « Edit » for the names a declared editor takes.
    //   window.__KB_EDITORS__.register({ id, canEdit: (name) => boolean, open: (path, name) => void, embed?: (box, path, name) => { close(), dirty() } | null, embeds?: (name) => boolean })
    // `open` is the full-screen editor (the pencil); `embed` draws the file inside the viewer itself, read-only with « Edit » in its own bar, for the names `embeds`
    // takes (all of them when it is not given): a name it leaves out keeps the viewer's own preview, with the pencil for the editor.
    // The core knows no such plugin by name; with none declared the viewer shows no button.
    const kbFileEditors = (() => {
      const rows = []
      const api = {
        v: 1,
        /** Declares an editor; returns the function that takes it back, or `null` when the entry is not one. */
        register: (entry) => {
          if (entry === null || typeof entry !== 'object' || typeof entry.id !== 'string' || typeof entry.canEdit !== 'function' || typeof entry.open !== 'function') return null
          const mine = Object.freeze({ id: entry.id, canEdit: entry.canEdit, open: entry.open, embed: typeof entry.embed === 'function' ? entry.embed : null, embeds: typeof entry.embeds === 'function' ? (name) => { try { return entry.embeds(name) === true } catch (e) { return false } } : () => true })
          rows.push(mine)
          let live = true
          return () => { if (!live) return; live = false; const i = rows.indexOf(mine); if (i >= 0) rows.splice(i, 1) }
        },
        /** The declared editor that takes this file name, or null. */
        forName: (name) => {
          for (const r of rows) { try { if (r.canEdit(name) === true) return r } catch (e) { /* an editor that cannot say takes nothing */ } }
          return null
        },
      }
      try { if (typeof window !== 'undefined') window.__KB_EDITORS__ = api } catch (e) { /* outside a browser */ }
      return api
    })()
    // The file drawn by its editor inside the viewer (the popup and the page of a file): read-only first, « Edit » in the editor's own bar. The viewer asks before it is
    // closed while the editor still holds changes that are not saved (`kbEmbedCanLeave`): leaving by another way (a menu row) is the browser's own.
    const kbEmbedDirty = new Set() // one `() => boolean` per embedded editor on screen (the page of a file and its popup can both hold one)
    const kbEmbedCanLeave = () => {
      let dirty = false
      try { dirty = [...kbEmbedDirty].some((f) => f() === true) } catch (e) { dirty = false }
      if (dirty !== true) return true
      try { return window.confirm(kbe('You have unsaved changes in this document. Leave without saving?')) === true } catch (e) { return true }
    }
    const KbFileEmbed = ({ editor, path, name }) => {
      const boxRef = React.useRef(null)
      const failedPair = React.useState(false)
      const failed = failedPair[0]
      const setFailed = failedPair[1]
      React.useEffect(() => {
        let handle = null
        setFailed(false)
        try { handle = editor.embed(boxRef.current, path, name) } catch (e) { handle = null }
        if (handle === null || handle === undefined || typeof handle !== 'object') { setFailed(true); return undefined }
        const mine = () => { try { return handle.dirty() === true } catch (e) { return false } }
        kbEmbedDirty.add(mine)
        return () => {
          kbEmbedDirty.delete(mine)
          try { handle.close() } catch (e) { /* already gone */ }
        }
      }, [path, name])
      if (failed === true) return h('div', { className: 'kbg-empty' }, kbt('deliverables.notfound') + ' — ' + kbe('no editor could open it'))
      return h('div', { className: 'kb6-embed', 'data-kb': 'art-embed', ref: boxRef })
    }
    // One item of a source, drawn as the files are: a card (the grid) or a row (the list). It opens the item in the plugin's own page.
    const KbSrcItem = (p) => {
      const sx = p.sx
      const it = p.it
      const open = () => { try { sx.open(it) } catch (e) { /* the page cannot be reached: nothing opens */ } }
      const onKey = (e2) => { if (e2.target === e2.currentTarget && (e2.key === 'Enter' || e2.key === ' ')) { e2.preventDefault(); open() } }
      const lang = kbDomainLang()
      const badge = h('span', { className: 'kb6-type', style: { background: 'rgba(85,99,214,0.16)', '--kb6-ink': '#8f9cf0' } }, kbSrcWord(sx.label, lang))
      const when = it.mtimeMs !== null ? fmtAge(it.mtimeMs) : ''
      if (p.list === true) {
        return h('div', { className: 'kb6-lrow' + (p.appear || ''), title: it.title, role: 'button', tabIndex: 0, 'data-kb': 'src-row', 'data-src': sx.id, onClick: open, onKeyDown: onKey },
          h('span', { className: 'kb6-lthumb kb8-sl-stage' }, kbArtDraw(sx.art)),
          h('div', { className: 'kb6-lmain' },
            h('div', { className: 'kb6-ltop' }, h('div', { className: 'kb6-lrowname' }, it.title), badge),
            h('div', { className: 'kb6-lrowsub' }, [it.sub, when].filter((x) => x !== '').join(' · '))))
      }
      return h('div', { className: 'kb6-card' + (p.appear || ''), title: it.title, 'data-kb': 'src-card', 'data-src': sx.id },
        h('div', { className: 'kb6-cardrow' },
          h('div', { className: 'kb6-ico kb6-ico-ti kb8-sl-stage' }, kbArtDraw(sx.art)),
          h('div', { className: 'kb6-cname' }, h('div', { className: 'kbg-name' }, it.title)),
          badge),
        h('div', { className: 'kb6-prev kb6-prev-src', 'data-kb': 'src-prev', role: 'button', tabIndex: 0, onClick: open, onKeyDown: onKey },
          (it.sub !== '' ? h('div', { className: 'kb-src-sub' }, it.sub) : null),
          (when !== '' ? h('div', { className: 'kb-src-when' }, when) : null)))
    }
    // </kb-creation-sources>
    const ArtifactsPage = () => {
      const s = useStore()
      const hasPayload = (s.data !== null && s.data !== undefined && Array.isArray(s.data.artifacts) === true)
      const raw = hasPayload === true ? s.data.artifacts : []
      // Deux racines de workspace peuvent exposer le même fichier. Sans
      // dédoublonnage, la grille recevait deux cartes de même `key` (a.path) :
      // React réconcilie mal les clés dupliquées et l'affichage en cartes
      // pouvait se casser jusqu'au rechargement.
      const seenPaths = {}
      const real = []
      for (const a of raw) {
        const k = (a !== null && a !== undefined) ? String(a.path || '') : ''
        if (k.length > 0) { if (seenPaths[k] === true) continue; seenPaths[k] = true }
        real.push(a)
      }
      // Before the first payload there is nothing to list: the page draws bones (or the error), never invented files.
      // It used to fall back on seven fake creations until the host answered.
      const arts = hasPayload === true ? real : []
      // The host lists at most 500 files and says when it cut the list: the counts then read « 500+ » (kbArtCountLabel).
      const artsCut = hasPayload === true && s.data.artifactsCut === true
      // Barre unifiee Deliverables : recherche, filtre type, tri persistes.
      const tbArts = useToolbarState('deliverables', { sort: 'modified', viewMode: 'cards' })
      // The sources the plugins declare (Dashboards, Apps): one tile each, their items read again each time the page opens and when a source appears.
      const srcTick = React.useState(0)
      const srcItemsPair = React.useState({})
      React.useEffect(() => kbCreationSources.subscribe(() => srcTick[1]((n) => n + 1)), [])
      const sources = kbCreationSources.list()
      const srcIds = sources.map((x) => x.id)
      const srcKey = srcIds.join(',')
      React.useEffect(() => {
        let dead = false
        sources.forEach((sx) => {
          let p = null
          try { p = sx.load() } catch (e) { p = null }
          Promise.resolve(p).then((list) => { if (dead === false) srcItemsPair[1]((old) => Object.assign({}, old, { [sx.id]: kbSrcItems(list) })) })
            .catch(() => { if (dead === false) srcItemsPair[1]((old) => Object.assign({}, old, { [sx.id]: [] })) })
        })
        return () => { dead = true }
      }, [srcKey])
      const srcItems = srcItemsPair[0]
      const srcLang = kbDomainLang()
      // Sélection MULTI-types (maquette « sélection multi-types », 29/09) : chaque
      // tuile bascule son type et les filtres se combinent. Les ids hérités
      // d'anciens états (« pinned », « all ») sont ignorés ici : « pinned » vit
      // dans `fav` depuis la barre, « all » = aucune sélection.
      const delivRawTypes = (Array.isArray(tbArts[0].types) === true) ? tbArts[0].types : []
      const delivAllIds = KB_ART_FAMILIES.map((f) => f.id).concat(KB_ART_TYPES.filter((t) => t.id !== 'other' && t.id !== 'doc').map((t) => t.id)).concat(srcIds)
      const selTypes = delivAllIds.filter((id) => delivRawTypes.indexOf(id) >= 0)
      const typesKey = selTypes.join(',')
      // Mono-compat : la description et « Créer avec l'IA » parlent du type
      // choisi quand la sélection n'en compte qu'un, générique sinon.
      const filter = selTypes.length === 1 ? selTypes[0] : 'all'
      const toggleSel = (id) => tbArts[1]({ types: selTypes.indexOf(id) >= 0 ? selTypes.filter((x) => x !== id) : selTypes.concat([id]) })
      const openPair = React.useState(null)
      const openPath = openPair[0]
      const setOpenPath = openPair[1]
      // Un livrable poussé vers l'app n'est pas un fichier du disque : le lire
      // via `kybers/art-read` échouerait. Il s'ouvre dans la visionneuse de
      // l'app, dans un onglet.
      const openArtifact = (a) => {
        if (a !== null && a !== undefined && a.store === true) {
          // The server hands a link to the file itself (`GET /v1/artifacts/{id}`: `url`, good for an hour); it has no hosted viewer page.
          // The tab is opened first (a popup blocker only allows a window opened by the click), then pointed at the link.
          let tab = null
          try { tab = window.open('', '_blank') } catch (e) { tab = null }
          fetch('/kybernos-cloud/artifacts/detail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: String(a.storeId) }) })
            .then((r) => r.json().catch(() => null))
            .then((j) => {
              const url = j !== null && j !== undefined && j.ok === true && j.artifact !== null && j.artifact !== undefined && typeof j.artifact.url === 'string' ? j.artifact.url : ''
              if (url !== '' && tab !== null) { tab.location.href = url; return }
              if (tab !== null) { try { tab.close() } catch (e) { /* already closed */ } }
              try { window.alert(kbt('kbui.store.unavail')) } catch (e) { /* no dialog */ }
            })
            .catch(() => { if (tab !== null) { try { tab.close() } catch (e) { /* already closed */ } } })
          return
        }
        // Un seul chemin de prévisualisation (28/09) : le clic — comme l'icône
        // plein cadre — ouvre le POPUP directement, sans le détour par la vue
        // pleine page (deux expériences pour le même livrable).
        openPopup(a.path, a.name)
      }
      // Popup : l'artefact s'ouvre par-dessus la liste au lieu de la remplacer.
      const popupPair = React.useState(null)
      const popup = popupPair[0]
      const setPopup = popupPair[1]
      const openPopup = (p, n) => setPopup({ path: p, name: n })
      const withPopup = (node) => (popup === null || popup === undefined
        ? node
        : h('div', { className: 'kb6-pop-host' }, node, h(KbArtPopup, { path: popup.path, name: popup.name, onClose: () => setPopup(null) })))
      const prevPair = React.useState({})
      const prev = prevPair[0]
      const setPrev = prevPair[1]
      const q = tbArts[0].query
      const setQ = (v) => tbArts[1]({ query: v })
      const sort = tbArts[0].sort === 'modified' ? 'date' : tbArts[0].sort
      const setSort = (v) => tbArts[1]({ sort: v === 'date' ? 'modified' : v, dir: v === 'name' ? 'asc' : 'desc' })
      // Pins of the Creations (key = the file path). They live in the shared favourites store (scope 'creations', localStorage), as the
      // stars of Projects, Kybers and Automations do: the in-memory store they used to sit in lost them at every reload.
      const artFavPair = React.useState(() => kbFavRead())
      const artFavs = artFavPair[0]
      const setArtFavs = artFavPair[1]
      const pins = artFavs.creations
      const togglePin = (path) => { setArtFavs(kbFavToggle('creations', path)) }
      const notePair = React.useState(null)
      const note = notePair[0]
      const setNote = notePair[1]
      // Keeps the badge of the Automations row in the sidebar up to date (silent when the host is absent).
      const kbLoadTasksCnt = () => {
        host.call('kybers/tasks', { action: 'list' }).then((res) => {
          if (res !== null && res !== undefined && res.ok === true && Array.isArray(res.tasks) === true) kbPublishTasks(res.tasks)
        }).catch(() => { /* old host without the route */ })
      }
      React.useEffect(() => { kbLoadTasksCnt(); return undefined }, [])
      // Panneau « Personnaliser » la vue du filtre (29/09).
      const custPair = React.useState(false)
      const custOpen = custPair[0]
      const setCustOpen = custPair[1]
      React.useEffect(() => {
        if (custOpen !== true) return undefined
        const onDown = (e) => {
          try {
            const el = (e !== null && e.target !== null && e.target !== undefined && typeof e.target.closest === 'function') ? e.target : null
            if (el !== null && (el.closest('[data-kb="type-panel"]') !== null || el.closest('[data-kb="type-customize"]') !== null)) return
          } catch (e2) { /* cible exotique */ }
          setCustOpen(false)
        }
        const onKey = (e) => { if (e !== null && e.key === 'Escape') setCustOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return () => { document.removeEventListener('mousedown', onDown, true); document.removeEventListener('keydown', onKey, true) }
      }, [custOpen])
      const kbCreateWithAI = () => {
        const selT = kbTypeById(filter)
        const selF = KB_ART_FAMILIES.filter((f) => f.id === filter)[0] || null
        const hasType = (selT !== null && selT !== undefined) || selF !== null
        // Type « All » : le gabarit typé produisait « Create a "deliverable"
        // deliverable… » — on prend la variante sans type (constat D6).
        const sel = (selF !== null) ? kbt('deliv.fam.' + selF.id).toLowerCase() : (hasType ? String(selT.label).toLowerCase() : '')
        try { kbStartChatText(kbt(hasType ? 'deliv.create.prompt' : 'deliv.create.prompt.any').replace('{type}', sel)) } catch (e) { /* composer indisponible */ }
      }
      const typed = arts.map((a) => Object.assign({}, a, { type: kbArtType(a.name) }))
      // « Doc » masqué (26/09) : la famille Documents le couvre déjà — la
      // tuile fine faisait doublon dans la bande comme dans les facettes.
      const present = KB_ART_TYPES.filter((t) => t.id !== 'other' && t.id !== 'doc' && typed.some((a) => a.type.id === t.id))
      // Vue du filtre personnalisable (29/09) : `vis` (état barre, persisté)
      // liste les ids de tuiles affichés ; absent → défaut = familles + types
      // fins réellement présents. Un type masqué reste dans « Tous » et dans
      // la recherche : seule la rangée de filtres (tuiles + facette) le retire.
      const fineTiles = present.filter((t) => !KB_ART_FAMILIES.some((f) => typed.every((a) => a.type.id !== t.id || kbArtFamille(a.name) === f.id)))
      const visSaved = (Array.isArray(tbArts[0].vis) === true) ? tbArts[0].vis : null
      const isRenderedMiniApp = (a) => (/\.miniapp\.json$/i).test(String(a.name || ''))
      // The field's own types come first (kbObTileOrder: its new-chat templates), the others keep their order; the Customize panel lists the same order.
      const tileDefs = kbObTileSort(KB_ART_FAMILIES.map((f) => ({ kind: 'fam', id: f.id, label: kbt('deliv.fam.' + f.id), desc: kbt('deliv.fam.' + f.id + '.desc'), count: typed.filter((a) => kbArtFamille(a.name) === f.id).length, art: kbArtDraw(KB_ART_DRAW.fam[f.id]) }))
        .concat(KB_ART_TYPES.filter((t) => t.id !== 'other' && t.id !== 'doc').map((t) => ({ kind: 'type', id: t.id, label: t.label, desc: kbt('deliv.type.' + t.id + '.desc'), count: typed.filter((a) => a.type.id === t.id && (t.id !== 'miniapp' || isRenderedMiniApp(a) === true)).length, art: kbArtDraw(KB_ART_DRAW.type[t.id]) })))
        .concat(sources.map((sx) => ({ kind: 'source', id: sx.id, label: kbSrcWord(sx.label, srcLang), desc: kbSrcWord(sx.desc, srcLang), count: (srcItems[sx.id] || []).length, art: kbArtDraw(sx.art) }))), kbObTileOrder(kbDomainPack))
      // (02/10) `vis` devient une liste de types MASQUÉS : mémoriser les
      const visMode = (typeof tbArts[0].visMode === 'string') ? tbArts[0].visMode : null
      const masques = (visSaved === null) ? null
        : (visMode === 'hidden') ? visSaved
        : tileDefs.filter((d) => visSaved.indexOf(d.id) < 0).map((d) => d.id)
      const isTileVisible = (id) => (masques !== null)
        ? masques.indexOf(id) < 0
        : (KB_ART_FAMILIES.some((f) => f.id === id) || fineTiles.some((t) => t.id === id) || srcIds.indexOf(id) >= 0)
      // Lot 2026-12-13 (1a): a family or type with a zero count is not offered as a filter, unless it is already
      // selected (else there would be no way to uncheck it). Sources keep their tile at zero: they are gateways to
      // their own page, not types. The « All » tile is drawn outside this list, always. `isTileVisible` stays the
      // saved preference the Customize panel and its migration read; `isTileShown` is what the row and the facets draw.
      const isTileShown = (d) => isTileVisible(d.id) === true && (d.kind === 'source' || d.count > 0 || selTypes.indexOf(d.id) >= 0)
      const tilesShown = tileDefs.filter((d) => isTileShown(d) === true)
      const setTileVisible = (id, on) => {
        const cur = (masques !== null) ? masques.slice() : tileDefs.filter((d) => isTileVisible(d.id) === false).map((d) => d.id)
        const nx = (on === true) ? cur.filter((x) => x !== id) : (cur.indexOf(id) >= 0 ? cur : cur.concat([id]))
        // Masquer un type sélectionné le retire de la sélection : un filtre
        // actif ne peut pas pointer un filtre invisible.
        tbArts[1]((on === false && selTypes.indexOf(id) >= 0)
          ? { vis: nx, visMode: 'hidden', types: selTypes.filter((x) => x !== id) }
          : { vis: nx, visMode: 'hidden' })
      }
      const resetTiles = () => tbArts[1]({ vis: undefined })
      // The clock is read once per render and handed to the period rule (kbArtInPeriod), which does not read it itself.
      const nowMs = Date.now()
      const filtered = typed
        .filter((a) => selTypes.length === 0 || selTypes.some((sid) => (sid === 'miniapp')
          ? (a.type.id === 'miniapp' && isRenderedMiniApp(a) === true)
          : (kbArtFamille(a.name) === sid || a.type.id === sid)))
        .filter((a) => q.trim() === '' || (String(a.name) + ' ' + String(a.workspace || '')).toLowerCase().indexOf(q.trim().toLowerCase()) >= 0)
        // Favoris (constat 28/09) : le bouton ☆ posait st.fav sans que cette
        // chaîne le lise — le filtre restait inopérant (0 épingle → 6 cartes).
        .filter((a) => tbArts[0].fav !== true || pins[a.path] === true)
        // « Modified » (7 / 30 days): the toolbar draws it and counts it as an active filter, so the list has to follow it.
        .filter((a) => kbArtInPeriod(a.mtimeMs, tbArts[0].period, nowMs))
      const sorted = filtered.slice().sort((a, b) => {
        // Les épinglés passent devant, quel que soit le tri demandé.
        const pa = pins[a.path] === true ? 1 : 0
        const pb = pins[b.path] === true ? 1 : 0
        if (pa !== pb) return pb - pa
        if (sort === 'name') return String(a.name).localeCompare(String(b.name))
        if (sort === 'size') return ((typeof b.size === 'number' ? b.size : 0) - (typeof a.size === 'number' ? a.size : 0))
        return ((typeof b.mtimeMs === 'number' ? b.mtimeMs : 0) - (typeof a.mtimeMs === 'number' ? a.mtimeMs : 0))
      })
      // The items of the selected sources (none while « All » is on: the tiles carry their counts there). The search and the period follow them; a pin does not
      // apply (they are not files), so the favourites filter leaves them out.
      const srcOn = sources.filter((sx) => selTypes.indexOf(sx.id) >= 0)
      const srcAll = []
      srcOn.forEach((sx) => { (srcItems[sx.id] || []).forEach((it) => srcAll.push({ sx: sx, it: it })) })
      const srcShown = srcAll
        .filter((c) => q.trim() === '' || (c.it.title + ' ' + c.it.sub).toLowerCase().indexOf(q.trim().toLowerCase()) >= 0)
        .filter((c) => tbArts[0].fav !== true)
        .filter((c) => kbArtInPeriod(c.it.mtimeMs, tbArts[0].period, nowMs))
        .sort((a, b) => (sort === 'name' ? a.it.title.localeCompare(b.it.title) : ((b.it.mtimeMs === null ? 0 : b.it.mtimeMs) - (a.it.mtimeMs === null ? 0 : a.it.mtimeMs))))
      const vp = usePagedView(sorted.length, 12, tbArts[0].viewMode, (m) => tbArts[1]({ viewMode: m }))
      // « x more files » : la grille démarre allégée (6 cartes) et se déplie
      // par lots de 12 — le pager par pages faisait perdre la grille de vue à
      // chaque clic, l'affichage se charge au fur et à mesure maintenant.
      const revealPair = React.useState(KB_ART_REVEAL)
      const reveal = revealPair[0]
      const setReveal = revealPair[1]
      React.useEffect(() => { setReveal(KB_ART_REVEAL) }, [typesKey, sort, q, tbArts[0].period])
      const shown = sorted.slice(0, reveal)
      const reste = sorted.length - shown.length
      const refresh = () => { try { load() } catch (e) { /* rechargement */ } }
      // Fiche « Partager » d'un livrable : posée par le menu (action 'share'),
      // rendue en portail à la fin de la page.
      const artSharePair = React.useState(null)
      const artShare = artSharePair[0]
      const setArtShare = artSharePair[1]
      // The Publish dialog of a page, posed by the tile's menu (actions 'publish' and 'site-down'); `useKbSites` makes the « Online » marks follow the account.
      const artPubPair = React.useState(null)
      const artPublish = artPubPair[0]
      const setArtPublish = artPubPair[1]
      useKbSites()
      const doAction = (action, a, extra) => {
        // `menuPath` appartenait à une version où le menu était piloté par la
        // page ; il vit maintenant dans KbArtMenu. L'appel résiduel levait
        // « setMenuPath is not defined » AVANT toute action, ce qui rendait
        // muets Localiser, Renommer, Dupliquer, Supprimer et Copier le lien.
        if (action === 'share') {
          // (01/10) Le partage direct publiait un lien sans rien demander : le
          // clic ouvre maintenant la FICHE « Partager » (même composant que
          // Projets et Kybers) — niveau d'accès choisi, puis, si « Lien public »,
          // le push artefact + audience 'link' que la fiche porte elle-même.
          setArtShare({ kind: 'deliverable', id: a.path, titre: a.name, path: a.path, anchor: (extra !== undefined && extra !== null && extra.anchor !== undefined) ? extra.anchor : null })
          return
        }
        if (action === 'publish' || action === 'site-down') {
          setArtPublish({ path: a.path, name: a.name, view: action === 'site-down' ? 'confirm' : null, anchor: (extra !== undefined && extra !== null && extra.anchor !== undefined) ? extra.anchor : null })
          return
        }
        if (action === 'site-open') {
          const on = kbSites.siteOf(a.path)
          if (on !== null) { try { window.open(on.url, '_blank', 'noopener') } catch (e) { /* refused: nothing opens */ } }
          return
        }
        if (action === 'site-update') {
          // The person asked for exactly this: the page is sent again under the name it already has, and the line at the top says how it went.
          const on = kbSites.siteOf(a.path)
          if (on === null) return
          setNote(kbe('Updating the online page…'))
          kbSites.publish(a.path, on.slug).then((r) => {
            setNote(r.ok === true ? kbe('Online page updated') : kbSites.words(r.error, r).slice(0, 120))
            try { timerSvc.timeout(() => setNote(null), 3200) } catch (e) { setNote(null) }
          })
          return
        }
        if (action === 'download') {
          // Téléchargement direct : la route art-raw sert tout livrable de la
          // liste blanche (élargie le 26/09) ; l'attribut download nomme le
          // fichier, pas de détour serveur.
          try {
            const dl = document.createElement('a')
            dl.href = '/kybernos/art-raw?path=' + encodeURIComponent(a.path)
            dl.download = a.name || 'creation'
            document.body.appendChild(dl)
            dl.click()
            dl.remove()
            setNote(kbe('Download started'))
          } catch (e) { setNote(kbe('Download failed')) }
          try { timerSvc.timeout(() => setNote(null), 2000) } catch (e2) { setNote(null) }
          return
        }
        if (action === 'copy-link') {          const link = 'kybernos://artifact/' + encodeURIComponent(a.path)
          try {
            if (navigator.clipboard !== null && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(link)
            setNote(kbe('Link copied (Hosted only)'))
          } catch (e) { setNote(kbe('Copy unavailable')) }
          try { timerSvc.timeout(() => setNote(null), 2000) } catch (e) { setNote(null) }
          return
        }
        // Delete is for good (no trash): ask first, as DSH does before it archives a running session.
        if (action === 'delete' && kbArtDeleteOk(a.name, typeof window.confirm === 'function' ? (m) => window.confirm(m) : null) !== true) return
        const payload = { action: action, path: a.path }
        if (extra !== undefined && extra !== null) Object.assign(payload, extra)
        setNote(action + '…')
        host.call('kybers/art-action', payload).then((res) => {
          const ok = res !== null && res !== undefined && res.ok === true
          if (ok === true) {
            setNote(action === 'rename' ? kbe('Renamed') : (action === 'duplicate' ? kbe('Duplicated') : (action === 'delete' ? kbe('Deleted') : 'OK')))
            if (action !== 'reveal') { try { timerSvc.timeout(refresh, 400) } catch (e) { refresh() } }
          } else {
            const msg = res !== null && res !== undefined && typeof res.error === 'string' ? res.error : kbe('error')
            setNote(msg.slice(0, 48))
          }
          try { timerSvc.timeout(() => setNote(null), 2200) } catch (e) { setNote(null) }
        }).catch(() => { setNote(kbe('error')); try { timerSvc.timeout(() => setNote(null), 2000) } catch (e) { setNote(null) } })
      }
      React.useEffect(() => {
        if (real.length === 0) return undefined
        if (openPath !== null && openPath !== undefined) return undefined
        const paths = shown.slice(0, 14).map((a) => a.path).filter((p) => prev[p] === undefined)
        if (paths.length === 0) return undefined
        let dead = false
        host.call('kybers/art-previews', { paths: paths }).then((res) => {
          if (dead === true) return
          if (res !== null && res !== undefined && res.ok === true && res.previews !== null && res.previews !== undefined) {
            setPrev((old) => Object.assign({}, old, res.previews))
          }
        }).catch((e2) => { /* previews indisponibles */ })
        return () => { dead = true }
      }, [typesKey, sort, q, tbArts[0].period, reveal, s.data])
      const openName = (openPath !== null && openPath !== undefined) ? (arts.find((a) => a.path === openPath) || {}).name : null
      if (openPath !== null && openPath !== undefined && real.length > 0) return withPopup(h(ArtView, { path: openPath, name: openName || openPath, onBack: () => setOpenPath(null), onPopup: openPopup }))
      // The line under the tiles (what the selected type is) and the three quick actions: static text, the same on the real page
      // and on its skeleton (so the first card does not move down when the data arrives).
      const introNodes = (() => {
        const selT = kbTypeById(filter)
        const selF = KB_ART_FAMILIES.filter((f) => f.id === filter)[0] || null
        const selS = sources.filter((sx) => sx.id === filter)[0] || null
        const known = selF !== null || (selT !== null && selT !== undefined)
        const selLabel = (selF !== null) ? kbt('deliv.fam.' + selF.id) : ((selT !== null && selT !== undefined) ? selT.label : (selS !== null ? kbSrcWord(selS.label, srcLang) : kbt('deliverables.all')))
        const selDesc = (selF !== null) ? kbt('deliv.fam.' + selF.id + '.desc') : ((selT !== null && selT !== undefined) ? kbt('deliv.type.' + selT.id + '.desc') : (selS !== null ? kbSrcWord(selS.desc, srcLang) : kbt('deliverables.desc')))
        const selLow = (selF !== null) ? kbt('deliv.fam.' + selF.id).toLowerCase() : ((selT !== null && selT !== undefined) ? String(selT.label).toLowerCase() : '')
        const qaKey = (i) => 'deliv.qa.' + i + (known === false ? '.any' : '')
        return {
          // La description ne parle que du cas « Tous »/mono : en sélection multiple, les chips de la barre portent déjà la sélection.
          desc: (selTypes.length <= 1 ? h('div', { key: 'desc', className: 'kb-typedesc' }, h('b', null, selLabel), (known === true || (selS !== null && selDesc !== '')) ? ' — ' : null, (known === true || selS !== null) ? selDesc : null) : null),
          qa: h('div', { key: 'qa', className: 'kb-qa-row' }, ['1', '2', '3'].map((i) => h('button', { type: 'button', key: i, className: 'kb-qa', title: kbt(qaKey(i)).replace('{type}', selLow), onClick: () => { try { kbStartChatText(kbt(qaKey(i)).replace('{type}', selLow)) } catch (e) { /* composer unavailable */ } } },
            h('span', { className: 'kb-qa-ico' }, Icon('sparkles', 13)),
            h('span', { className: 'kb-qa-txt' }, kbt(qaKey(i)).replace('{type}', selLow))))),
        }
      })()
      const headRow = h('div', { className: 'kb6-headrow' },
        h('div', { className: 'kb6-headcol' },
          h('div', { className: 'kb6-titlerow' }, h(KbHomeButton), h('h1', { className: 'kb6-title' }, kbDomainTitle('deliverables', kbt('deliverables.title'))), kbPagePill('creations', kbt('deliverables.desc'), kbDomainTitle('deliverables', kbt('deliverables.title')))),
          kbSubFallback('kb6-desc', kbt('deliverables.desc'), 'div')),
        h(KbModuleActions, { id: 'deliverables', title: kbDomainTitle('deliverables', kbt('deliverables.title')) }),
        h(KbToolbar, { page: true, state: Object.assign({}, tbArts[0], { query: q }), onUpdate: tbArts[1], searchPlaceholder: kbt('deliverables.search'), sortOptions: [{ id: 'modified', label: kbt('deliverables.sort.date') }, { id: 'name', label: kbt('deliverables.sort.name') }, { id: 'size', label: kbt('deliverables.sort.size') }], facets: { type: { options: tilesShown.map((d) => ({ id: d.id, label: d.label, count: d.count })) }, period: true }, total: hasPayload === true ? typed.length + srcAll.length : 0, shown: hasPayload === true ? sorted.length + srcShown.length : 0, trailing: h('button', { type: 'button', className: 'kb-createai', onClick: () => { try { kbCreateWithAI() } catch (e) { /* rien */ } } }, Icon('sparkles', 14), ' ' + kbt('deliv.createAI')) }))
      // Nothing has been read yet. The page used to draw seven invented files (a mock-up) until the host answered; it now
      // draws bones the size of the real tiles and rows, and — if the read failed — says so, with a way to try again.
      if (hasPayload === false) {
        const failed = s.error !== null && s.error !== undefined
        if (failed === true) {
          return withPopup(h('div', { className: 'kbg-root' }, headRow,
            h('div', { className: 'kbg-empty', role: 'alert', 'data-kb': 'art-error' },
              h('div', { className: 'kb6-title', style: { fontSize: 16 } }, kbt('deliv.loaderr')),
              h('div', { className: 'kb8-sub', style: { margin: '6px 0 12px' } }, String(s.error)),
              h('button', { type: 'button', className: 'kb6-btn kb6-btn-primary', 'data-kb': 'art-retry', onClick: refresh }, kbt('deliv.retry')))))
        }
        const asList = tbArts[0].viewMode === 'list'
        return withPopup(h('div', { className: 'kbg-root' }, headRow,
          kbSkelWrap(kbt('kbui.loading'), 'kb-typerow-wrap', [
            h('div', { key: 'hint', className: 'kb-typehint' }, h('span', { 'data-kb': 'type-hint-text' }, kbt('deliv.multihint')),
              h('span', { className: 'kb-typehint-end' }, h('span', { className: 'kb-cust-wrap' }, h('button', { type: 'button', className: 'kb-cust', disabled: true, tabIndex: -1 }, Icon('sliders-horizontal', 13), h('span', null, kbt('deliv.customize')))))),
            h('div', { key: 'tiles', className: 'kb-typerow' }, [0, 1, 2, 3, 4, 5, 6].map((i) => h('div', { key: 't' + i, className: 'kb-type kb-sk-row' }, kbBone('100%', 44), kbBoneLine('55%', 13, 9)))),
            introNodes.desc, introNodes.qa,
            asList === true
              ? h('div', { key: 'rows', className: 'kb6-lrows', style: { marginTop: 4 } }, [0, 1, 2, 3, 4, 5].map((i) => h('div', { key: 'r' + i, className: 'kb6-lrow kb-sk-row' },
                h('span', { className: 'kb6-lthumb' }, kbBone('100%', '100%')),
                h('div', { className: 'kb6-lmain' }, h('div', { className: 'kb6-ltop' }, kbBone(i % 2 === 0 ? '34%' : '48%', 12), kbBone(44, 16, 'pill')), kbBoneLine('26%', 13, 9), kbBoneLine('42%', 18, 10)),
                h('div', { className: 'kb6-lacts' }, kbBone(30, 30)))))
              : h('div', { key: 'cards', className: 'kb6-grid', style: { marginTop: 4 } }, [0, 1, 2, 3, 4, 5].map((i) => h('div', { key: 'c' + i, className: 'kb6-card kb-sk-row' },
                h('div', { className: 'kb6-cardrow' }, h('span', { className: 'kb6-ico' }, kbBone(20, 20)), h('div', { className: 'kb6-cname' }, kbBone(i % 2 === 0 ? '60%' : '45%', 12)), kbBone(40, 16, 'pill')),
                h('div', { className: 'kb6-prev' }, kbBone('90%', 8), kbBone('70%', 8), kbBone('80%', 8)))))])))
      }
      // Creations in two columns (2026-12-07): the types as a vertical list on the left (drawing, name, count, check: several combine),
      // the description, the quick actions and the creations, in a denser grid, on the right. Under 720 px the list goes back above.
      return withPopup(h('div', { className: 'kbg-root kb-crea' },
        headRow,
        h('div', { className: 'kb-crea-split' },
        (() => {
          // Rangée de tuiles, maquette « sélection multi-types » (29/09) : chaque
          const tuile = (d) => {
            const on = selTypes.indexOf(d.id) >= 0
            return h('button', { type: 'button', key: d.id, 'aria-pressed': on === true ? 'true' : 'false', className: 'kb-type' + (on === true ? ' kb-type-sel' : ''), title: d.desc + ' ' + kbe('Tick several kinds to see them together.', 'Coche plusieurs types pour les voir ensemble.'), onClick: () => toggleSel(d.id) },
              h('span', { className: 'kb-type-view kb8-sl-stage' }, d.art),
              h('span', { className: 'kb-type-check' + (on === true ? ' on' : ''), 'aria-hidden': 'true' }, on === true ? Icon('check', 10) : null),
              h('span', { className: 'kb-type-line' },
                h('span', { className: 'kb-type-lab' }, d.label),
                h('span', { className: 'kb-type-cnt' }, String(d.count))))
          }
          const visNb = tilesShown.length
          const allOn = selTypes.length === 0
          return h('div', { className: 'kb-typerow-wrap' },
            // « Customize » is a small secondary control at the end of the hint line, next to « Clear selection »:
            // as a dashed tile at the end of the row it read as one more content type (it wrapped to a second row,
            // as wide as the Image tile). The panel it opens is anchored to the button.
            h('div', { className: 'kb-typehint' },
              h('span', { 'data-kb': 'type-hint-text' }, kbt('deliv.multihint')),
              h('span', { className: 'kb-typehint-end' },
                (selTypes.length > 0 ? h('span', { key: 'n', className: 'kb-typehint-n' }, selTypes.length === 1 ? kbt('deliv.sel1') : kbt('deliv.selN').replace('{n}', String(selTypes.length))) : null),
                (selTypes.length > 0 ? h('button', { key: 'c', type: 'button', className: 'kb-typesellink', 'data-kb': 'type-clear', onClick: () => tbArts[1]({ types: [] }) }, kbt('deliv.clearsel')) : null),
                h('span', { key: 'z', className: 'kb-cust-wrap' },
                  h('button', { type: 'button', className: 'kb-cust' + (custOpen === true ? ' on' : ''), 'data-kb': 'type-customize', 'aria-expanded': custOpen === true ? 'true' : 'false', 'aria-haspopup': 'dialog', title: kbt('deliv.customize.title'), onClick: () => setCustOpen((v) => !(v === true)) },
                    Icon('sliders-horizontal', 13), h('span', null, kbt('deliv.customize'))),
                  (custOpen === true ? h(KbTypePanel, {
                    defs: tileDefs,
                    visible: (id) => { const d = tileDefs.find((x) => x.id === id); return d === undefined ? isTileVisible(id) : isTileShown(d) },
                    onToggle: setTileVisible,
                    onReset: resetTiles,
                    onClose: () => setCustOpen(false),
                    visLabel: visNb === 1
                      ? kbt('deliv.customize.visible1').replace('{m}', String(tileDefs.length))
                      : kbt('deliv.customize.visibleN').replace('{n}', String(visNb)).replace('{m}', String(tileDefs.length)),
                  }) : null)))),
            h('div', { className: 'kb-typerow-host' },
              h('div', { className: 'kb-typerow', 'data-kb': 'type-tiles' },
                h('button', { type: 'button', className: 'kb-type' + (allOn === true ? ' kb-type-sel' : ''), 'aria-pressed': allOn === true ? 'true' : 'false', onClick: () => tbArts[1]({ types: [] }) },
                  h('span', { className: 'kb-type-view kb8-sl-stage' }, kbArtDraw('all')),
                  h('span', { className: 'kb-type-check' + (allOn === true ? ' on' : ''), 'aria-hidden': 'true' }, allOn === true ? Icon('check', 10) : null),
                  h('span', { className: 'kb-type-line' },
                    h('span', { className: 'kb-type-lab' }, kbt('deliverables.all')),
                    h('span', { className: 'kb-type-cnt' }, kbArtCountLabel(typed.length, artsCut)))),
                // Familles d'abord (26/09), puis types fins — l'ordre du KB.
                // Zero-count families and types stay out of the row (lot 1a, `isTileShown`), except a selected one.
                tilesShown.map(tuile))))
        })(),
        h('div', { className: 'kb-crea-main' },
        introNodes.desc,
        introNodes.qa,
        (note !== null ? h('div', { className: 'kb8-sub', style: { padding: '4px 2px' } }, note) : null),
        // The selected sources (Dashboards, Apps): the way into the plugin's own page, then one card (or row) per item. Always there, even with no item, so the page stays reachable.
        (srcOn.length > 0 ? h('div', { className: 'kb-srcblock', 'data-kb': 'src-block' },
          srcOn.filter((sx) => sx.home !== null).map((sx) => h('button', { key: 'home-' + sx.id, type: 'button', className: 'kb6-btn kb-srchome', 'data-kb': 'src-home', 'data-src': sx.id, onClick: () => { try { sx.home() } catch (e) { /* the page cannot be reached */ } } }, kbt('deliv.src.open').replace('{name}', kbSrcWord(sx.label, srcLang)), ' ↗')),
          (srcShown.length > 0
            ? (vp.mode === 'list'
              ? h('div', { className: 'kb6-lrows', 'data-kb': 'src-list' }, srcShown.map((c, i) => h(KbSrcItem, { key: c.sx.id + ':' + c.it.id, sx: c.sx, it: c.it, list: true, appear: kbIn(i) })))
              : h('div', { className: 'kb6-grid', 'data-kb': 'src-grid' }, srcShown.map((c, i) => h(KbSrcItem, { key: c.sx.id + ':' + c.it.id, sx: c.sx, it: c.it, list: false, appear: kbIn(i) }))))
            : null)) : null),
        // List view. ONE way to open: the row itself (click, or Enter / Space on the focused row). The « View » and « expand »
        // buttons did exactly that, so they are gone; what is left are distinct actions — locate, pin, the ⋯ menu — which show
        // on hover and on keyboard focus (always, where there is no hover: touch). The name takes the width the buttons gave up.
        (vp.mode === 'list' ? h('div', { className: 'kb6-lrows', 'data-kb': 'art-list' }, shown.map((a, i) => {
          const metaBits = [a.type.label, (typeof a.workspace === 'string' && a.workspace.length > 0 ? a.workspace : null), (typeof a.size === 'number' ? kbFmtSize(a.size) : null), (typeof a.mtimeMs === 'number' ? fmtAge(a.mtimeMs) : null)].filter((x) => typeof x === 'string' && x.length > 0)
          const dateTip = (typeof a.mtimeMs === 'number') ? (function () { try { return new Date(a.mtimeMs).toLocaleString() } catch (e3) { return '' } })() : ''
          const pv = prev[a.path]
          const hasText = pv !== null && pv !== undefined && typeof pv.text === 'string' && pv.text.length > 0
          // A Data creation says what it holds (rows, fields), not the first line of its file (`{`).
          const snippet = hasText === false ? '' : (a.type.id === 'data' ? kbDataSummary(kbDataInfo(pv.text, a.name, 3)) : kbArtFirstLine(pv))
          const pinned = pins[a.path] === true
          return h('div', { className: 'kb6-lrow' + kbIn(i), key: 'la' + a.path, title: a.path, role: 'button', tabIndex: 0, 'data-kb': 'art-row', onClick: () => openArtifact(a), onKeyDown: (e2) => { if (e2.target === e2.currentTarget && (e2.key === 'Enter' || e2.key === ' ')) { e2.preventDefault(); openArtifact(a) } } },
          // Row thumbnail: the real picture for images, the type's drawing otherwise
          // (the name alone said nothing of the content).
          h('span', { className: 'kb6-lthumb' + (a.type.id === 'image' ? '' : ' kb8-sl-stage') },
            a.type.id === 'image' ? h('img', { src: kbArtRawUrl(a.path), alt: '', loading: 'lazy' }) : kbTiArt(kbTiOfName(a.name))),
          h('div', { className: 'kb6-lmain' },
            h('div', { className: 'kb6-ltop' },
              h('div', { className: 'kb6-lrowname' }, a.name),
              h('span', { className: 'kb6-type', style: { background: a.type.tint, '--kb6-ink': a.type.color } }, a.type.label),
              (kbIsPage(a.name) && kbSites.siteOf(a.path) !== null ? h('span', { className: 'kb6-online', 'data-kb': 'art-online', title: kbSites.siteOf(a.path).url }, h('span', { className: 'kb6-online-dot', 'aria-hidden': 'true' }), kbe('Online')) : null)),
            h('div', { className: 'kb6-lrowsub', title: dateTip }, metaBits.slice(1).join(' · ')),
            (snippet !== '' ? h('div', { className: 'kb6-snip' }, snippet) : null)),
          h('div', { className: 'kb6-lacts' },
            h('button', { type: 'button', className: 'kb6-cbtn kb6-lact-h', 'data-kb': 'art-locate', title: kbt('kbui.localiser') + a.path, 'aria-label': kbt('kbui.localiser') + a.name, onClick: (e2) => { e2.stopPropagation(); doAction('reveal', a) } }, Icon('folderOpen', 14)),
            h('button', { type: 'button', className: 'kb6-cbtn kb6-pinbtn kb6-lact-h' + (pinned === true ? ' on' : ''), 'data-kb': 'art-pin', 'aria-pressed': pinned === true ? 'true' : 'false', title: pinned === true ? kbt('ui.unpin') : kbe('Pin to top'), onClick: (e2) => { e2.stopPropagation(); togglePin(a.path) } }, Icon('star', 14)),
            h(KbArtMenu, { a: a, hosted: false, onAction: doAction, pinned: pinned, onPin: togglePin })))
        })) : null),
        (vp.mode === 'cards' && shown.length > 0 ? h('div', { className: 'kb6-grid' }, shown.map((a, i) => h(KbArtCard, { key: a.path, a: a, appear: kbIn(i), onOpen: () => openArtifact(a), preview: (prev[a.path] !== null && prev[a.path] !== undefined) ? prev[a.path] : null, onAction: doAction, pinned: pins[a.path] === true, onPin: togglePin, read: (p) => host.call('kybers/art-read', { path: p }) }))) : null),
        // Recette 2026-12-12 (U-30, U-34): an empty Creations page (nothing narrowed) is the shared empty state with its way out, not a bare sentence.
        (shown.length === 0 && srcShown.length === 0
          ? (kbArtNarrowed(q, tbArts[0].fav, selTypes, tbArts[0].period)
            ? h('div', { className: 'kbg-empty', 'data-kb': 'art-empty' }, kbt('deliverables.nomatch'))
            : KbEmptyState({ kb: 'art-empty', title: kbt('deliverables.empty'), text: kbe('What Kaby and your teams make (documents, pages, tables, pictures) shows up here.', 'Ce que Kaby et tes équipes fabriquent (documents, pages, tableaux, images) apparaît ici.'), action: { act: 'ask-kaby', label: kbe('Ask Kaby to make something', 'Demander une création à Kaby'), run: () => { try { kbStartChatText('') } catch (e) { /* the chat did not open */ } } } }))
          : null),
        (reste > 0 ? h('button', { type: 'button', className: 'kb6-more', 'data-kb': 'art-more', title: kbt('deliverables.more').replace('{n}', String(reste)), onClick: () => setReveal(reveal + KB_ART_STEP) },
          kbt('deliverables.more').replace('{n}', String(reste)),
          h('span', { className: 'kb6-morechev', 'aria-hidden': 'true' }, '⌄')) : null))),
        (artShare !== null ? h(KbShareDialog, { item: artShare, onClose: () => setArtShare(null) }) : null),
        (artPublish !== null ? h(KbPublishDialog, { item: artPublish, onClose: () => setArtPublish(null) }) : null)))
    }
    const KB_CP = (() => { try { const b = ((window.__DSH_BOOT__ || {}).entries) || []; return b.some((e) => e !== null && e !== undefined && e.id === '@local/kybernos-composio') } catch (e) { return false } })()
    // The Dashboards satellite is in the boot list: its menu row shows, and its page mounts on 'main.kybernos-dashboards'.
    const KB_DB = (() => { try { const b = ((window.__DSH_BOOT__ || {}).entries) || []; return b.some((e) => e !== null && e !== undefined && e.id === '@local/kybernos-dashboards') } catch (e) { return false } })()
    // The Kyber satellite is in the boot list: its menu row shows, and its page mounts on 'main.kybernos-kyber'.
    const KB_KY = (() => { try { const b = ((window.__DSH_BOOT__ || {}).entries) || []; return b.some((e) => e !== null && e !== undefined && e.id === '@local/kybernos-kyber') } catch (e) { return false } })()
    const kbComposio = (() => { try { return require('@local/kybernos-composio/client').composio } catch (e) { return null } })()
    const ComposioPage = (kbComposio !== null && kbComposio !== undefined && kbComposio.page !== undefined) ? kbComposio.page : () => h('div', { className: 'kbg-empty' }, kbt('kbui.composio.absent'))
