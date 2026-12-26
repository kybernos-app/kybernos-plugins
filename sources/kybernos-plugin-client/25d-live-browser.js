    // ── Browser tab, live view: a website that refuses frames, and Kaby's own pages (owner, 2026-12-26)
    // The tab's frame stays for the sites that accept it and for the pages of this computer. For the others the host asks the vault's browser (packages/kybernos-vault/hands-ops-view.mjs),
    // a real Chrome on this computer: its pictures are drawn over the frame, and the mouse and the keyboard are sent back. Without that browser, a plain message with a way out.
    // <live-browser:begin> pure parts (test-live-browser.mjs plays this block)
    /** Where a picture sits in the pane: whole, centred across, at the top. */
    const kbLvFit = (box, picture) => {
      if (!(box.width > 0 && box.height > 0 && picture.width > 0 && picture.height > 0)) return { left: 0, top: 0, width: box.width, height: box.height }
      const k = Math.min(box.width / picture.width, box.height / picture.height)
      const width = Math.round(picture.width * k)
      return { left: Math.round((box.width - width) / 2), top: 0, width, height: Math.round(picture.height * k) }
    }
    /** What was typed in the address field: a web address for the live view, or `null` for what the tab's own field handles (a page of this computer or its network, words). */
    const kbLvAddress = (typed) => {
      const text = String(typed || '').trim()
      if (text === '' || /\s/.test(text)) return null
      let u
      try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : 'https://' + text) } catch (e) { return null }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
      const host = u.hostname.toLowerCase()
      if (!host.includes('.') || /\.(localhost|local|internal|home\.arpa)$/.test(host) || /^(127|10|0|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) || host.startsWith('[')) return null
      return u.href
    }
    /** A key press for the page: `null` leaves it to the app or to the hidden field (a dead key, a paste), `{ copy }` and `{ cut }` need the selected text first. */
    const kbLvKey = (e, mac) => {
      if (e.isComposing || e.key === 'Dead' || e.key === 'Process' || e.key === 'Unidentified') return null
      const graph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')
      const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey && !graph
      const letter = e.key.length === 1 ? e.key.toLowerCase() : ''
      const act = { do: 'key', type: 'down', key: e.key, code: e.code || '', keyCode: e.keyCode || 0 }
      if (mod && letter !== '') {
        if (letter === 'c') return { copy: true }
        const command = { a: 'selectAll', z: e.shiftKey ? 'redo' : 'undo', y: 'redo', x: 'cut' }[letter]
        return command === undefined ? null : { act: { ...act, mods: mac ? 4 : 2, command }, cut: letter === 'x' }
      }
      if (letter !== '') return (e.metaKey || e.ctrlKey) && !graph ? null : { act: { ...act, text: e.key, mods: e.shiftKey ? 8 : 0 } }
      if (/^(Shift|Control|Alt|Meta|CapsLock|AltGraph|Fn|F\d+)$/.test(e.key)) return null
      const command = !mac || e.shiftKey ? undefined
        : e.metaKey ? { ArrowLeft: 'moveToBeginningOfLine', ArrowRight: 'moveToEndOfLine', Backspace: 'deleteToBeginningOfLine' }[e.key] : e.altKey ? { ArrowLeft: 'moveWordLeft', ArrowRight: 'moveWordRight', Backspace: 'deleteWordBackward' }[e.key] : undefined
      return { act: { ...act, mods: (e.altKey ? 1 : 0) + (e.ctrlKey ? 2 : 0) + (e.metaKey ? 4 : 0) + (e.shiftKey ? 8 : 0), ...(e.key === 'Enter' ? { text: '\r' } : {}), ...(command !== undefined ? { command } : {}) } }
    }
    /** One more act in the line: a move replaces the move before it, and two turns of the wheel are one. */
    const kbLvQueue = (line, act) => {
      const last = line[line.length - 1]
      if (last !== undefined && act.do === 'mouse' && last.do === 'mouse' && last.type === act.type) {
        if (act.type === 'move') return line.slice(0, -1).concat(act)
        if (act.type === 'wheel') return line.slice(0, -1).concat({ ...act, dx: last.dx + act.dx, dy: last.dy + act.dy })
      }
      return line.concat(act)
    }
    /** Why the live view is not there, in words. `code`: what the vault's route answered, or `absent` when there is no vault. */
    const kbLvWhy = (code, say) => ({
      absent: say('Turn on the Vault in Kybernos Suite: its browser shows these sites here.', 'Active le Coffre dans Kybernos Suite : son navigateur affiche ces sites ici.'),
      no_chrome: say('Install Google Chrome on this computer to see these sites here.', 'Installe Google Chrome sur cet ordinateur pour voir ces sites ici.'),
      refused_on_phone: say('These sites are shown here only on the computer that runs Kybernos.', 'Ces sites ne s’affichent ici que sur l’ordinateur qui fait tourner Kybernos.'),
      on_cloud_computer: say('A cloud computer cannot show these sites here yet.', 'Un ordinateur cloud ne peut pas encore afficher ces sites ici.'),
    })[code] || say('Kybernos’ browser did not start. Try again, or open the page in your own browser.', 'Le navigateur de Kybernos n’a pas démarré. Réessaie, ou ouvre la page dans ton navigateur.')
    // <live-browser:end>

    const KB_LV = '/kybernos-vault/browser/view/'
    const kbLvCall = async (name, body, signal) => {
      let r
      try { r = body === undefined ? await fetch(KB_LV + name, { credentials: 'same-origin', signal }) : await fetch(KB_LV + name, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }) } catch (e) { return { ok: false, error: 'offline' } }
      try { const j = await r.json(); if (j !== null && typeof j === 'object' && typeof j.ok === 'boolean') return j } catch (e) { /* not the vault's answer */ }
      return { ok: false, error: r.status === 404 || r.status === 405 ? 'absent' : 'error' }
    }
    const kbLvOutside = (url) => { window.open(url, '_blank', 'noopener,noreferrer') }
    // The views of the tabs that are not on screen now: the engine throws a tab's page away when another tab is chosen, and the page is found as it was on the way back (the host keeps it 5 minutes).
    const kbLvKept = new Map()

    /** Kaby's open pages, asked again while a Browser tab is on screen. Nothing is started by asking. */
    const useKbLvPages = (active) => {
      const [pages, setPages] = React.useState([])
      React.useEffect(() => {
        if (!active) return undefined
        let timer = null
        let gone = false
        const look = async () => {
          let next = 4000
          if (!document.hidden) {
            const r = await kbLvCall('list')
            if (gone) return
            if (r.ok !== true) next = 60000
            const list = r.ok === true && Array.isArray(r.pages) ? r.pages : []
            setPages((old) => (JSON.stringify(old) === JSON.stringify(list) ? old : list))
          }
          timer = setTimeout(look, next)
        }
        look()
        return () => { gone = true; clearTimeout(timer) }
      }, [active])
      return pages
    }

    /** The page itself: the pictures, the person's hands, and what a picture cannot show (a list, a question of the page). `on` tells the bar what the page is. */
    const KbLvScreen = ({ view, seat, on, onGone }) => {
      const box = React.useRef(null)
      const img = React.useRef(null)
      const keys = React.useRef(null)
      const line = React.useRef({ acts: [], busy: false })
      const picture = React.useRef({ width: 0, height: 0 })
      const [list, setList] = React.useState(null) // { x, y, index, options }
      const [dialog, setDialog] = React.useState(null)
      const [held, setHeld] = React.useState(false)
      const [ready, setReady] = React.useState(false)
      const mac = /Mac|iP(hone|ad)/.test(navigator.platform || '')

      const place = () => {
        if (box.current === null || img.current === null) return
        const r = box.current.getBoundingClientRect()
        const at = kbLvFit(r, picture.current)
        Object.assign(img.current.style, { left: at.left + 'px', top: at.top + 'px', width: at.width + 'px', height: at.height + 'px' })
      }
      const flush = async () => {
        const l = line.current
        if (l.busy) return
        l.busy = true
        while (l.acts.length > 0) {
          const acts = l.acts.splice(0, 60)
          const r = await kbLvCall('act', { id: view.id, acts })
          if (r.ok !== true) { if (r.error === 'view_gone') onGone(); else if (r.error === 'private_step') setHeld(true); continue }
          if (r.select !== undefined && l.at !== undefined) setList({ ...r.select, ...l.at })
          if (r.file === true) kbChatToast(kbe('To send a file, open this page in your own browser', 'Pour envoyer un fichier, ouvre cette page dans ton navigateur'), 'warn', 5000)
          if (typeof r.copied === 'string' && r.copied !== '') navigator.clipboard.writeText(r.copied).catch(() => {})
        }
        l.busy = false
      }
      const send = (act) => { line.current.acts = kbLvQueue(line.current.acts, act); flush() }

      React.useEffect(() => {
        let gone = false
        let after = 0
        let misses = 0
        const stop = new AbortController()
        const pause = (ms) => new Promise((r) => setTimeout(r, ms))
        const loop = async () => {
          while (!gone) {
            if (document.hidden || box.current === null || box.current.offsetParent === null) { await pause(500); continue }
            const r = await kbLvCall('frame?id=' + view.id + '&after=' + after + '&wait=8000', undefined, stop.signal)
            if (gone) return
            if (r.ok !== true) { misses += 1; if (misses > 5) { onGone(); return } await pause(600 * misses); continue }
            misses = 0
            if (r.gone === true) { onGone(); return }
            after = r.seq
            setHeld(r.held === true)
            setDialog(r.dialog || null)
            on(r)
            if (r.notice === 'download' && seat.learning !== true) kbChatToast(kbe('To download a file, open this page in your own browser', 'Pour télécharger un fichier, ouvre cette page dans ton navigateur'), 'warn', 5000)
            if (typeof r.data === 'string' && img.current !== null) {
              picture.current = { width: r.width, height: r.height }
              img.current.src = 'data:image/jpeg;base64,' + r.data
              place()
              setReady(true)
            }
            if (r.held === true) await pause(700)
          }
        }
        loop()
        return () => { gone = true; stop.abort() }
      }, [view.id])

      React.useEffect(() => {
        let timer = null
        let last = ''
        const size = () => {
          place()
          clearTimeout(timer)
          timer = setTimeout(() => {
            const r = box.current === null ? null : box.current.getBoundingClientRect()
            if (r === null || r.width < 40 || r.height < 40) return
            const next = { width: Math.round(r.width), height: Math.round(r.height), scale: Math.min(2, window.devicePixelRatio || 1) }
            const key = JSON.stringify(next)
            if (key !== last) { last = key; send({ do: 'size', ...next }) }
          }, 160)
        }
        const obs = new ResizeObserver(size)
        obs.observe(box.current)
        return () => { obs.disconnect(); clearTimeout(timer) }
      }, [view.id])

      const at = (e) => {
        const r = img.current.getBoundingClientRect()
        return r.width > 0 && r.height > 0 ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : { x: 0, y: 0 }
      }
      React.useEffect(() => {
        seat.live = { url: () => view.url, under: async (e) => { const r = await kbLvCall('act', { id: view.id, acts: [{ do: 'under', ...at(e) }] }); return r.ok === true && r.under ? { path: r.under.path.replace(/`/g, ''), text: r.under.text.replace(/\s+/g, ' ') } : null } }
        seat.redraw()
        return () => { seat.live = null; seat.redraw() }
      }, [view.id])
      const mods = (e) => (e.altKey ? 1 : 0) + (e.ctrlKey ? 2 : 0) + (e.metaKey ? 4 : 0) + (e.shiftKey ? 8 : 0)
      const mouse = (type) => (e) => {
        if (type !== 'move') e.preventDefault()
        if (type === 'down') {
          keys.current.focus({ preventScroll: true })
          setList(null)
          try { e.currentTarget.setPointerCapture(e.pointerId) } catch (x) { /* the pointer left */ }
          const r = box.current.getBoundingClientRect()
          line.current.at = { x: e.clientX - r.left, y: e.clientY - r.top }
          const c = line.current.click
          const same = c !== undefined && Date.now() - c.when < 450 && Math.abs(c.x - e.clientX) < 5 && Math.abs(c.y - e.clientY) < 5
          line.current.click = { when: Date.now(), x: e.clientX, y: e.clientY, n: same ? Math.min(3, c.n + 1) : 1 }
        }
        const button = type === 'move' ? undefined : ['left', 'middle', 'right'][e.button] || 'left'
        send({ do: 'mouse', type, ...at(e), mods: mods(e), ...(button !== undefined ? { button, clicks: line.current.click !== undefined ? line.current.click.n : 1 } : {}) })
      }
      React.useEffect(() => { // React's own wheel listener cannot stop the pane from scrolling
        const el = img.current
        const wheel = (e) => { e.preventDefault(); const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; send({ do: 'mouse', type: 'wheel', ...at(e), mods: mods(e), dx: e.deltaX * k, dy: e.deltaY * k }) }
        el.addEventListener('wheel', wheel, { passive: false })
        return () => el.removeEventListener('wheel', wheel)
      }, [view.id])
      const key = (e) => {
        if (e.key === 'Escape' && list !== null) { e.preventDefault(); e.stopPropagation(); setList(null); return }
        const k = kbLvKey(e, mac)
        if (k === null) return
        e.preventDefault(); e.stopPropagation()
        if (k.copy === true || k.cut === true) send({ do: 'copy' })
        if (k.act !== undefined) { send(k.act); send({ do: 'key', type: 'up', key: k.act.key, code: k.act.code, keyCode: k.act.keyCode, mods: k.act.mods }) }
      }
      const typed = (e) => { const text = e.target.value; if (e.nativeEvent.isComposing || text === '') return; e.target.value = ''; send({ do: 'text', text }) }
      const answer = (accept, text) => { setDialog(null); send({ do: 'dialog', accept, ...(text !== undefined ? { text } : {}) }); keys.current.focus({ preventScroll: true }) }

      return h('div', { className: 'kblv-screen', 'data-kb': 'live-screen', 'data-ready': ready, ref: box },
        h('img', { ref: img, alt: '', draggable: false, onPointerDown: mouse('down'), onPointerUp: mouse('up'), onPointerMove: mouse('move'), onContextMenu: (e) => e.preventDefault() }),
        h('textarea', { ref: keys, className: 'kblv-keys', 'aria-label': kbe('Type in the page', 'Écrire dans la page'), autoCapitalize: 'off', autoComplete: 'off', spellCheck: false, onKeyDown: key, onChange: typed, onCompositionEnd: (e) => { const el = e.currentTarget; const text = el.value; el.value = ''; if (text !== '') send({ do: 'text', text }) } }),
        !ready ? h('div', { className: 'kblv-wait', role: 'status' }, Icon('loader', 18), kbe('Opening the page…', 'Ouverture de la page…')) : null,
        held ? h('div', { className: 'kblv-pill', role: 'status' }, Icon('lock', 13), kbe('A sign-in or a payment is being done: the page comes back after it', 'Connexion ou paiement en cours : la page revient juste après')) : view.own === false ? h('div', { className: 'kblv-pill', 'data-kb': 'live-kaby' }, h('i', null), kbe('Kaby’s page. When you click or type, Kaby waits', 'La page de Kaby. Quand tu cliques ou écris, Kaby attend')) : null,
        list !== null ? h('div', { className: 'kblv-list', role: 'listbox', 'data-kb': 'live-list', style: { left: 'min(' + Math.round(list.x) + 'px, calc(100% - 230px))', top: Math.round(list.y) + 'px', maxHeight: 'calc(100% - ' + Math.round(list.y) + 'px - 8px)' } },
          list.options.map((o, i) => h('button', { key: i, type: 'button', role: 'option', 'aria-selected': i === list.index, disabled: o.off === true, onClick: () => { setList(null); send({ do: 'choose', index: i }); keys.current.focus({ preventScroll: true }) } }, o.text || ' '))) : null,
        dialog !== null ? h('div', { className: 'kblv-ask' }, h('form', { role: 'alertdialog', 'aria-label': kbe('The page asks', 'La page demande'), 'data-kb': 'live-dialog', onSubmit: (e) => { e.preventDefault(); e.stopPropagation(); const f = e.currentTarget.querySelector('input'); answer(true, f !== null ? f.value : undefined) } },
          h('p', null, dialog.type === 'beforeunload' ? kbe('Leave this page? What you wrote may be lost.', 'Quitter cette page ? Ce que tu as écrit peut être perdu.') : dialog.message),
          dialog.type === 'prompt' ? h('input', { defaultValue: dialog.value, autoFocus: true, 'aria-label': dialog.message }) : null,
          h('div', null,
            dialog.type !== 'alert' ? h('button', { type: 'button', className: 'kblv-btn', onClick: () => answer(false) }, kbe('Cancel', 'Annuler')) : null,
            h('button', { type: 'submit', className: 'kblv-btn main', autoFocus: dialog.type !== 'prompt' }, 'OK')))) : null)
    }

    /** One Browser tab: the frame, or the live view over it, or the message. `pages`: Kaby's. */
    const KbLvTab = ({ seat, pages }) => {
      const [now, setNow] = React.useState({ mode: 'frame' }) // frame · opening { url } · live { view } · none { url, code }
      const [page, setPage] = React.useState({ url: '', title: '', loading: false, back: false, forward: false, error: null })
      const [draft, setDraft] = React.useState(null)
      const [menu, setMenu] = React.useState(false)
      const state = React.useRef(now)
      const turn = React.useRef(0)
      const go = (next) => { state.current = next; setNow(next); setMenu(false) }
      const size = () => { const r = seat.host.getBoundingClientRect(); return { width: Math.round(r.width), height: Math.round(r.height), scale: Math.min(2, window.devicePixelRatio || 1) } }
      /** What was shown is let go: the person's page is closed, Kaby's is only no longer watched. */
      const leave = () => { const s = state.current; if (s.mode === 'live') kbLvCall('close', { id: s.view.id }) }
      const start = async (target, back) => {
        const t = ++turn.current
        leave()
        setPage((p) => ({ ...p, url: target.url || '', title: '', loading: true, error: null }))
        go({ mode: 'opening', url: target.url })
        const r = await kbLvCall('open', { ...(target.targetId !== undefined ? { targetId: target.targetId } : { url: target.url }), ...size() })
        if (t !== turn.current) { if (r.ok === true) kbLvCall('close', { id: r.id }); return }
        if (r.ok === true) go({ mode: 'live', view: { id: r.id, own: r.own, url: target.url }, back })
        else if (target.targetId !== undefined) toFrame()
        else go({ mode: 'none', url: target.url, code: r.error })
      }
      const toFrame = () => { turn.current += 1; leave(); go({ mode: 'frame' }) }
      /** The tab's frame shows an address: is it one it can show? */
      const check = async (frame) => {
        const url = frame.dataset.sidebarBrowserFrame === 'iframe' ? frame.src : ''
        const t = ++turn.current
        if (kbLvAddress(url) === null) { if (state.current.mode !== 'frame') toFrame(); return }
        const kept = kbLvKept.get(url)
        if (kept !== undefined) { kbLvKept.delete(url); go({ mode: 'live', view: { id: kept.id, own: true, url: kept.url } }); return }
        let refuses = false
        try { const r = await (await fetch('/kybernos/frame-check?url=' + encodeURIComponent(url), { credentials: 'same-origin' })).json(); refuses = r.ok === true && r.frame === false } catch (e) { refuses = false }
        if (t !== turn.current) return
        if (refuses) start({ url }); else if (state.current.mode !== 'frame') toFrame()
      }
      React.useEffect(() => {
        seat.onFrame = check
        if (seat.frame !== null) check(seat.frame)
        return () => {
          seat.onFrame = null
          turn.current += 1
          const s = state.current
          if (s.mode === 'live' && s.view.own && seat.frame !== null) kbLvKept.set(seat.frame.src, { id: s.view.id, url: s.view.url }); else leave()
        }
      }, [])
      // The engine's own buttons act on the frame: while something else is shown they are hidden, and this bar is there instead.
      const covered = now.mode !== 'frame'
      React.useEffect(() => { seat.bar.toggleAttribute('data-kb-live', covered) }, [covered])

      /** An address the live view does not take (a page of this computer, words): the tab's own field has it, as if typed there. */
      const byEngine = (text) => {
        const field = Array.from(seat.bar.querySelectorAll('input')).find((i) => i.closest('.kblv-bar') === null)
        if (field === undefined) return
        toFrame()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, text)
        field.dispatchEvent(new Event('input', { bubbles: true }))
        setTimeout(() => seat.bar.requestSubmit(), 0)
      }
      const act = (a) => { const s = state.current; if (s.mode === 'live') kbLvCall('act', { id: s.view.id, acts: [a] }) }
      const submit = (text) => {
        setDraft(null)
        const url = kbLvAddress(text)
        if (url === null) byEngine(text)
        else if (now.mode === 'live' && now.view.own) act({ do: 'open', url })
        else start({ url })
      }
      const lost = () => { const s = state.current; if (s.mode !== 'live') return; if (s.view.own) start({ url: s.view.url }); else if (s.back !== undefined) start({ url: s.back }); else toFrame() }
      const watch = (p) => { const s = state.current; start({ targetId: p.targetId, url: p.url }, s.mode === 'live' && s.view.own ? s.view.url : s.back) }
      const unwatch = () => { if (now.back !== undefined) start({ url: now.back }); else { toFrame(); if (seat.frame !== null) check(seat.frame) } }
      const watching = now.mode === 'live' && now.view.own === false
      const url = page.url || now.url || ''
      const tool = (icon, label, onClick, disabled) => h('button', { type: 'button', className: 'kblv-tool', title: label, 'aria-label': label, disabled, onClick }, Icon(icon, 16))
      const live = now.mode === 'live'

      const bar = !covered ? null : h('div', { className: 'kblv-bar', 'data-kb': 'live-bar' },
        tool('chevronLeft', kbe('Back', 'Page précédente'), () => act({ do: 'go', to: 'back' }), !live || !page.back),
        tool('chevronRight', kbe('Forward', 'Page suivante'), () => act({ do: 'go', to: 'forward' }), !live || !page.forward),
        page.loading && live ? tool('x', kbe('Stop', 'Arrêter'), () => act({ do: 'go', to: 'stop' })) : tool('refresh', kbe('Reload', 'Recharger'), () => (live ? act({ do: 'go', to: 'reload' }) : start({ url })), now.mode === 'opening'),
        h('input', { type: 'text', value: draft !== null ? draft : url, spellCheck: false, 'aria-label': kbe('Address', 'Adresse'), onFocus: (e) => e.target.select(), onBlur: () => setDraft(null), onChange: (e) => setDraft(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(e.currentTarget.value); e.currentTarget.blur() } else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() } } }),
        tool('externalLink', kbe('Open in your browser', 'Ouvrir dans ton navigateur'), () => kbLvOutside(url), url === ''))
      const chip = pages.length === 0 && !watching ? null : h('span', { className: 'kblv-kaby' },
        h('button', { type: 'button', className: 'kbrgt-btn', 'data-kb': 'live-watch', 'aria-pressed': watching, title: watching ? kbe('Back to your page', 'Revenir à ta page') : kbe('Watch Kaby’s browser', 'Voir le navigateur de Kaby'), onClick: () => { if (watching) unwatch(); else if (pages.length === 1) watch(pages[0]); else setMenu(!menu) } }, Icon('eye', 15), h('span', null, 'Kaby'), pages.length > 1 && !watching ? h('b', null, pages.length) : null),
        menu ? h('div', { className: 'kblv-list', role: 'menu' }, pages.map((p) => h('button', { key: p.targetId, type: 'button', role: 'menuitem', title: p.url, onClick: () => watch(p) }, p.title || p.url))) : null)
      const body = now.mode === 'opening' ? h('div', { className: 'kblv-screen' }, h('div', { className: 'kblv-wait', role: 'status' }, Icon('loader', 18), kbe('Opening the page…', 'Ouverture de la page…')))
        : live ? h(KbLvScreen, { key: now.view.id, view: now.view, seat, onGone: lost, on: (r) => { if (r.url) now.view.url = r.url; setPage((p) => (p.url === r.url && p.title === r.title && p.loading === r.loading && p.back === r.back && p.forward === r.forward ? p : { url: r.url, title: r.title, loading: r.loading, back: r.back, forward: r.forward, error: r.error })) } })
          : now.mode === 'none' ? h('div', { className: 'kblv-screen' }, h('div', { className: 'kblv-none', role: 'status', 'data-kb': 'live-none' }, Icon('globe', 26),
            h('b', null, kbe('This site cannot be shown here', 'Ce site ne peut pas s’afficher ici')),
            h('p', null, kbe('It refuses to be shown inside another app. ', 'Il refuse d’être affiché dans une autre application. ') + kbLvWhy(now.code, kbe)),
            h('div', null, h('button', { type: 'button', className: 'kblv-btn main', 'data-kb': 'live-outside', onClick: () => kbLvOutside(now.url) }, Icon('externalLink', 15), kbe('Open in your browser', 'Ouvrir dans ton navigateur')),
              now.code === 'absent' ? h('button', { type: 'button', className: 'kblv-btn', onClick: () => kbOpenSettingsPage(['kybernos-suite']) }, 'Kybernos Suite') : now.code === 'refused_on_phone' || now.code === 'on_cloud_computer' ? null : h('button', { type: 'button', className: 'kblv-btn', onClick: () => start({ url: now.url }) }, kbe('Try again', 'Réessayer'))))) : null
      return h(React.Fragment, null, kbPortal(h(React.Fragment, null, bar, chip), seat.tools), body !== null ? kbPortal(body, seat.live0) : null)
    }
    ctx.effect(() => styles.insert(`
form[data-kb-live]>*:not(.kbrgt-seat){display:none!important}
.kblv-seat{display:contents}
.kblv-bar{display:flex;align-items:center;gap:2px;flex:1 1 auto;min-width:0}
.kblv-bar input{flex:1 1 auto;min-width:0;height:28px;margin:0 4px;padding:0 10px;border:0;border-radius:8px;outline:0;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.kblv-bar input:focus{box-shadow:0 0 0 2px var(--dsw-alias-state-business-primary)}
.kblv-tool{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kblv-tool:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kblv-tool:disabled{opacity:.35;cursor:default}
.kblv-kaby{position:relative;display:inline-flex;flex:none}
.kblv-live:empty{display:none}
.kblv-live{position:absolute;inset:0;z-index:2;background:var(--dsw-alias-bg-base)}
.kblv-screen{position:absolute;inset:0;overflow:hidden}
.kblv-screen>img{position:absolute;display:block;user-select:none;touch-action:none}
.kblv-screen[data-ready="false"]>img{visibility:hidden}
.kblv-keys{position:absolute;left:0;top:0;width:1px;height:1px;padding:0;border:0;opacity:0;resize:none;pointer-events:none}
.kblv-wait{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;color:var(--dsw-alias-label-secondary);font-size:13px}
.kblv-pill{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100% - 24px);box-sizing:border-box;padding:6px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:12px;box-shadow:0 6px 20px rgba(0,0,0,.2);pointer-events:none}
.kblv-pill i{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.kblv-list{position:absolute;z-index:5;display:flex;flex-direction:column;min-width:160px;max-width:min(320px,90%);max-height:320px;overflow:auto;padding:4px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 10px 30px rgba(0,0,0,.3)}
.kblv-kaby .kblv-list{right:0;top:32px;width:240px}
.kblv-list button{flex:none;min-height:30px;padding:5px 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;text-align:start;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}
.kblv-list button:hover:not(:disabled),.kblv-list button:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:0}
.kblv-list button[aria-selected="true"]{font-weight:600}
.kblv-list button:disabled{opacity:.45;cursor:default}
.kblv-ask{position:absolute;inset:0;z-index:6;display:flex;align-items:flex-start;justify-content:center;padding:32px 16px;background:rgba(0,0,0,.35)}
.kblv-ask form{width:min(360px,100%);box-sizing:border-box;padding:16px;border-radius:14px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 16px 40px rgba(0,0,0,.35)}
.kblv-ask p{margin:0 0 14px;max-height:240px;overflow:auto;font-size:13.5px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere}
.kblv-ask input{width:100%;box-sizing:border-box;height:32px;margin:0 0 14px;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px}
.kblv-ask form>div{display:flex;justify-content:flex-end;gap:8px}
.kblv-btn{display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 13px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:500;cursor:pointer}
.kblv-btn.main{border-color:transparent;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}
.kblv-none{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;color:var(--dsw-alias-label-secondary);text-align:center}
.kblv-none b{color:var(--dsw-alias-label-primary);font-size:15px}
.kblv-none p{margin:0;max-width:380px;font-size:13px;line-height:1.5}
.kblv-none div{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:6px}
@media (pointer:coarse){.kblv-tool{width:40px;height:40px}.kblv-bar input,.kblv-btn{height:40px}}
`), 'kybernos: live browser styles')
