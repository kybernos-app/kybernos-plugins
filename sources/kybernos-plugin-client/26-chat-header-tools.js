    // ── Chat tools: the occasional actions of a chat, behind ONE button of the header (2026-10-22, mockup variant B)
    // The header carried a button each for sending to another session, sharing the link, copying the chat id and the full screen: four icons that are rarely used and that
    // crowded the title line. They are entries of one menu now (the « + » at the right end of the actions). Any bundle adds its own entry:
    //   window.__KB_CHAT_TOOLS__.add({ id, order, icon, label, hint, working, available, run }) → remove
    // `label`, `hint`, `working` and `icon` are a value or a function (read when the menu opens); `run({ sessionId, title })` may answer `{ ok, note }` or a promise of it, and the
    // note is said in a toast. A bundle that finds no registry keeps its own button, as it did. On a phone the menu itself is parked like the other header actions and each entry is
    // listed in the « … » sheet by its label (`.kbct-flat`, never shown on a wide screen).
    // <chat-tools:begin> the registry, pure (test-chat-tools.mjs plays this block on its own)
    const KB_CHAT_TOOLS_VERSION = 1
    const kbChatToolsMake = () => {
      const tools = new Map()
      const subs = new Set()
      const tell = () => { for (const fn of [...subs]) { try { fn() } catch (e) { /* one failing subscriber does not stop the others */ } } }
      const rank = (t) => (Number.isFinite(t.order) ? t.order : 100)
      return {
        version: KB_CHAT_TOOLS_VERSION,
        add (tool) {
          if (tool === null || typeof tool !== 'object' || typeof tool.id !== 'string' || tool.id === '' || typeof tool.run !== 'function') return () => {}
          tools.set(tool.id, tool)
          tell()
          return () => { if (tools.get(tool.id) === tool) { tools.delete(tool.id); tell() } }
        },
        list () { return [...tools.values()].sort((a, b) => rank(a) - rank(b)) },
        subscribe (fn) { subs.add(fn); return () => { subs.delete(fn) } },
      }
    }
    // <chat-tools:end>
    const kbChatToolsApi = (() => {
      try {
        const have = window.__KB_CHAT_TOOLS__
        if (have !== undefined && have !== null && have.version === KB_CHAT_TOOLS_VERSION && typeof have.add === 'function' && typeof have.list === 'function') return have
        const made = kbChatToolsMake()
        window.__KB_CHAT_TOOLS__ = made
        return made
      } catch (e) { return kbChatToolsMake() }
    })()
    const kbChatCopy = (text) => {
      try {
        const nav = typeof navigator !== 'undefined' && navigator !== null ? navigator : null
        if (nav !== null && nav.clipboard !== undefined && nav.clipboard !== null && typeof nav.clipboard.writeText === 'function') {
          const p = nav.clipboard.writeText(text)
          if (p !== undefined && p !== null && typeof p.catch === 'function') p.catch(() => { /* clipboard refused */ })
          return true
        }
      } catch (e) { /* clipboard unavailable */ }
      return false
    }
    // <chat-tools-run:begin> the toast and the running of an entry (test-chat-tools.mjs plays this block with a fake document)
    // One toast at a time, at the bottom of the window (the old « ID copied » confirmation, now the voice of every entry). `ms` 0 keeps it until the next one.
    let kbChatToastEl = null
    let kbChatToastTimer = null
    const kbChatToastHide = () => {
      if (kbChatToastTimer !== null) { clearTimeout(kbChatToastTimer); kbChatToastTimer = null }
      if (kbChatToastEl !== null) { try { kbChatToastEl.remove() } catch (e) { /* gone */ } kbChatToastEl = null }
    }
    const kbChatToast = (text, tone, ms) => {
      try {
        if (typeof document === 'undefined' || document.body === null) return
        if (kbChatToastTimer !== null) { clearTimeout(kbChatToastTimer); kbChatToastTimer = null }
        if (kbChatToastEl === null || kbChatToastEl.isConnected !== true) {
          kbChatToastEl = document.createElement('div')
          kbChatToastEl.className = 'kbci-toast'
          kbChatToastEl.setAttribute('role', 'status')
          kbChatToastEl.setAttribute('aria-live', 'polite')
          document.body.appendChild(kbChatToastEl)
        }
        kbChatToastEl.setAttribute('data-tone', tone)
        kbChatToastEl.textContent = text
        if (ms > 0) kbChatToastTimer = setTimeout(kbChatToastHide, ms)
      } catch (e) { /* no DOM */ }
    }
    const kbChatToolValue = (v, o) => (typeof v === 'function' ? v(o) : v)
    /** Runs an entry: its answer (sync or promise) says itself in the toast; a refusal or a throw says that it failed, never silence. */
    const kbChatToolRun = (tool, o) => {
      const failed = () => kbChatToast(kbt('kbct.failed'), 'err', 5000)
      const say = (r) => {
        const note = r !== undefined && r !== null && typeof r === 'object' && typeof r.note === 'string' ? r.note : ''
        if (note === '') { kbChatToastHide(); return }
        kbChatToast(note, r.ok === false ? 'err' : 'ok', r.ok === false ? 6500 : 5000)
      }
      let out
      try { out = tool.run(o) } catch (e) { failed(); return }
      if (out !== undefined && out !== null && typeof out.then === 'function') {
        if (tool.working !== undefined) kbChatToast(String(kbChatToolValue(tool.working, o)), 'busy', 0)
        out.then(say, failed)
      } else if (out !== undefined && out !== null) say(out)
    }
    // <chat-tools-run:end>
    const kbChatToolIcon = (icon, o, size) => {
      const v = kbChatToolValue(icon, o)
      if (typeof v === 'string') return Icon(v, size)
      const paths = Array.isArray(v) === true ? v : (v !== null && v !== undefined && typeof v === 'object' && Array.isArray(v.paths) === true ? v.paths : null)
      if (paths === null) return null
      return h('svg', { width: size, height: size, viewBox: (v !== null && typeof v === 'object' && typeof v.viewBox === 'string') ? v.viewBox : '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        paths.map((p, i) => h('path', { d: p, key: i })))
    }
    // The public link of a chat: a chat of DSH has NO hosted twin, so it is materialised first (`/kybernos-cloud/chat/ensure`, idempotent by `external_ref`: two shares of the same
    // thread land on the same session), then a public link is set and copied. The toast says what happens at each step: never a mute gesture.
    const kbShareChatRun = async (o) => {
      const json = { headers: { 'Content-Type': 'application/json' } }
      const titre = typeof o.title === 'string' && o.title.trim() !== '' ? o.title.trim() : 'Chat'
      try {
        const matRes = await fetch('/kybernos-cloud/chat/ensure', { method: 'POST', ...json, body: JSON.stringify({ external_ref: o.sessionId, title: titre }) })
        const mat = await matRes.json().catch(() => null)
        const cle = mat !== null && mat !== undefined && typeof mat.id === 'string' ? mat.id : null
        if (mat !== null && mat !== undefined && mat.ok !== true && mat.error === 'not_on_this_server') return { ok: false, note: kbt('kbsd.public.sub.unavail') }
        if (mat === null || mat.ok !== true || cle === null) return { ok: false, note: kbe('hosting refused: ') + ((mat !== null && mat.error) ? mat.error : kbe('unknown reason')) }
        const poseRes = await fetch('/kybernos-cloud/shares/set', { method: 'POST', ...json, body: JSON.stringify({ resource_type: 'chat', resource_id: cle, audience: 'link' }) })
        const pose = await poseRes.json().catch(() => null)
        const slug = pose !== null && pose !== undefined && pose.share !== undefined && pose.share !== null ? pose.share.slug : null
        if (pose === null || pose === undefined || pose.ok !== true || slug === null || slug === undefined) {
          return { ok: false, note: kbe('sharing refused: ') + (pose !== null && pose !== undefined && pose.error !== undefined ? pose.error : kbe('unknown reason')) }
        }
        const lien = kbServer.web.replace(/\/+$/, '') + '/s/' + slug
        return { ok: true, note: kbChatCopy(lien) === true ? kbe('link copied — ') + lien : lien }
      } catch (e) { return { ok: false, note: kbe('network unavailable') } }
    }
    const kbFullscreenOn = () => { try { return document.fullscreenElement !== null && document.fullscreenElement !== undefined } catch (e) { return false } }
    const kbFullscreenToggle = () => {
      try {
        if (kbFullscreenOn() === true) void document.exitFullscreen()
        else void document.documentElement.requestFullscreen()
      } catch (e) { /* refused by the browser */ }
    }
    ctx.effect(() => {
      const off = [
        kbChatToolsApi.add({ id: 'share', order: 20, icon: 'link', label: () => kbt('kbct.share'), working: () => kbt('kbct.working'), run: kbShareChatRun }),
        // No « Copy chat ID » of ours (batch 6, owner 2026-12-09: « éviter les doublons »): the engine's own menu already has « Copy Session ID ».
      ]
      // No Fullscreen API (an embedded webview): no entry, as there was no button.
      if (typeof document !== 'undefined' && document.documentElement !== null && typeof document.documentElement.requestFullscreen === 'function') {
        off.push(kbChatToolsApi.add({ id: 'fullscreen', order: 40, icon: () => (kbFullscreenOn() === true ? 'minimize2' : 'maximize2'), label: () => (kbFullscreenOn() === true ? kbt('kbfs.off') : kbt('kbfs.on')), run: kbFullscreenToggle }))
      }
      return () => { for (const f of off) f() }
    }, 'kybers: chat tools of the header (public link, full screen)')
    // ── The same entries in DSH's own « More actions » menu of the conversation (owner, 2026-11-19: « le (+) et more action font doublons »)
    // DSH's menu is open to contributions (`ctx.contextMenus.register({ target: 'sessionHeader', … })`, the seam its own export and « Open in » entries use). When the engine
    // has it, the chat tools are rows of that menu and the « + » button is not drawn; an engine without it keeps the « + » as it was.
    // <chat-tools-native:begin> the rows (pure: test-chat-tools.mjs plays this block on its own)
    const KB_NATIVE_ICON_PREFIX = 'kybernos.chat-tool.'
    const kbChatToolsNativeActions = (tools, o, run) => {
      const out = []
      for (const t of tools) {
        try {
          if (typeof t.available === 'function' && t.available(o) !== true) continue
          const label = String(typeof t.label === 'function' ? t.label(o) : t.label)
          const hint = t.hint === undefined || t.hint === null ? '' : String(typeof t.hint === 'function' ? t.hint(o) : t.hint)
          const id = t.id
          out.push({ id, label: hint !== '' ? label + ' · ' + hint : label, icon: { key: KB_NATIVE_ICON_PREFIX + id }, ...(out.length === 0 ? { separatorBefore: true } : {}), run: () => { run(t, o) } })
        } catch (e) { /* one broken entry does not empty the menu */ }
      }
      return out
    }
    // <chat-tools-native:end>
    const kbNativeMenu = { on: false, subs: new Set() }
    const kbNativeMenuSet = (v) => {
      if (kbNativeMenu.on === v) return
      kbNativeMenu.on = v
      for (const f of [...kbNativeMenu.subs]) { try { f() } catch (e) { /* one listener does not stop the others */ } }
    }
    /** The title of the conversation as the header shows it (the native menu does not hand it over): the last crumb, found by the suffix of its hashed class. */
    const kbHeaderTitle = () => {
      try {
        const crumbs = document.querySelectorAll('header[class*="_header"] [class*="_crumb"]')
        for (let i = crumbs.length - 1; i >= 0; i -= 1) { const t = String(crumbs[i].textContent || '').trim(); if (t !== '' && crumbs[i].children.length === 0) return t }
      } catch (e) { /* no DOM */ }
      return ''
    }
    const KbNativeToolIcon = (props) => {
      const key = props !== undefined && props !== null && props.icon !== undefined && props.icon !== null && typeof props.icon.key === 'string' ? props.icon.key : ''
      const t = kbChatToolsApi.list().find((x) => KB_NATIVE_ICON_PREFIX + x.id === key)
      if (t === undefined) return null
      try { return kbChatToolIcon(t.icon, { sessionId: '', title: '' }, 18) } catch (e) { return null }
    }
    const useMenuDismiss = (open, racine, setOpen) => {
      React.useEffect(() => {
        if (open !== true) return undefined
        const ailleurs = (e) => {
          const r = racine.current
          if (r !== null && r !== undefined && typeof r.contains === 'function' && e !== null && e !== undefined && r.contains(e.target) === true) return
          setOpen(false)
        }
        const touche = (e) => { if (e !== null && e !== undefined && e.key === 'Escape') setOpen(false) }
        // Capture phase: the menu closes before the click reaches another header button, so none leaves it open behind itself.
        document.addEventListener('pointerdown', ailleurs, true)
        document.addEventListener('keydown', touche)
        return () => {
          document.removeEventListener('pointerdown', ailleurs, true)
          document.removeEventListener('keydown', touche)
        }
      }, [open])
    }
    const KbChatTools = (props) => {
      const sessionId = props !== undefined && props !== null && typeof props.sessionId === 'string' ? props.sessionId : ''
      const title = props !== undefined && props !== null && typeof props.title === 'string' ? props.title : ''
      const openPair = React.useState(false)
      const open = openPair[0]
      const setOpen = openPair[1]
      const setVer = React.useState(0)[1]
      const racine = React.useRef(null)
      // An entry added or removed by another bundle (it loads after this one, or leaves) redraws the menu.
      React.useEffect(() => kbChatToolsApi.subscribe(() => setVer((n) => n + 1)), [])
      // The native menu took the entries over (or left): the « + » goes, or comes back.
      React.useEffect(() => { const f = () => setVer((n) => n + 1); kbNativeMenu.subs.add(f); return () => { kbNativeMenu.subs.delete(f) } }, [])
      useMenuDismiss(open, racine, setOpen)
      if (sessionId === '') return null
      const o = { sessionId: sessionId, title: title }
      const tools = kbChatToolsApi.list().filter((t) => { try { return typeof t.available !== 'function' || t.available(o) === true } catch (e) { return false } })
      if (tools.length === 0) return null
      const labelOf = (t) => String(kbChatToolValue(t.label, o))
      const pick = (t) => { setOpen(false); kbChatToolRun(t, o) }
      const arrows = (e) => {
        if (open !== true || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
        const items = Array.from(racine.current.querySelectorAll('.kbct-item'))
        if (items.length === 0) return
        e.preventDefault()
        const at = items.indexOf(document.activeElement)
        items[e.key === 'ArrowDown' ? (at + 1) % items.length : (at <= 0 ? items.length - 1 : at - 1)].focus()
      }
      const native = kbNativeMenu.on === true
      return h('div', { className: 'kbct-root' + (native ? ' kbct-native' : ''), ref: racine, onKeyDown: arrows },
        native ? null : h('button', {
          type: 'button',
          className: 'kbci-btn' + (open === true ? ' on' : ''),
          'data-act': 'chat-tools',
          'data-kb-sheet': 'skip',
          'aria-label': kbt('kbct.title'),
          'aria-haspopup': 'menu',
          'aria-expanded': open === true,
          title: kbt('kbct.title'),
          onClick: () => setOpen(open !== true),
        }, Icon('squarePlus', 17)),
        open === true && !native
          ? h('div', { className: 'kbct-menu', role: 'menu', 'aria-label': kbt('kbct.title') },
            tools.map((t) => {
              const hint = t.hint !== undefined ? String(kbChatToolValue(t.hint, o)) : ''
              return h('button', { key: t.id, type: 'button', role: 'menuitem', className: 'kbct-item', 'data-tool': t.id, onClick: () => pick(t) },
                kbChatToolIcon(t.icon, o, 16), h('i', { className: 'kbct-l' }, labelOf(t)), hint !== '' ? h('i', { className: 'kbct-hint' }, hint) : null)
            }))
          : null,
        // The phone's « … » sheet lists the parked header buttons by label and clicks them: one per entry, never shown on a wide screen.
        h('div', { className: 'kbct-flat', hidden: true },
          tools.map((t) => h('button', { key: t.id, type: 'button', tabIndex: -1, 'aria-label': labelOf(t), 'data-tool-flat': t.id, onClick: () => pick(t) }))))
    }
    ctx.effect(() => slots.inject('conversation.session.header.actions', () => slots.register(
      { name: 'conversation.session.header.actions', id: 'kybernos-chat-tools', order: 55 }, KbChatTools)),
    'kybers: chat tools menu in the conversation header')
    // « Chat metrics », a section of the Session panel right after Environment (owner, 2026-12-10: it was a popover behind a gauge
    // icon of the chat header; the icon is gone). Environment is the panel's order 0 and Change requests 100: order 10 puts it second.
    const KB_EFFORT_WORDS = { off: ['Off', 'Désactivée'], none: ['Off', 'Désactivée'], minimal: ['Minimal', 'Minimale'], low: ['Low', 'Faible'], medium: ['Medium', 'Moyenne'], high: ['High', 'Élevée'], xhigh: ['Extra high', 'Très élevée'], max: ['Max', 'Max'], ultra: ['Ultra', 'Ultra'] }
    // The host stores section order but keeps folds only until the panel unmounts.
    // Keep its native controls and React state authoritative, including keyboard use.
    const kbRememberPanelFolds = (root) => {
      const panel = root?.closest('[data-session-panel]')
      if (!panel) return
      const key = 'kybernos.sessionPanel.collapsed.v1'
      const read = () => {
        try {
          const ids = JSON.parse(window.localStorage.getItem(key))
          return new Set(Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : [])
        } catch { return new Set() }
      }
      const seen = new WeakSet()
      const restore = () => {
        const ids = read()
        observer.disconnect()
        observer.observe(panel, { childList: true })
        for (const section of panel.querySelectorAll(':scope > [data-session-panel-section]')) {
          observer.observe(section, { attributes: true, attributeFilter: ['data-section-collapsed'] })
          if (seen.has(section)) continue
          seen.add(section)
          if (ids.has(section.dataset.sessionPanelSection)) section.querySelector('[data-section-collapse][aria-expanded="true"]')?.click()
        }
      }
      const observer = new MutationObserver(changes => {
        const ids = read()
        let changed = false, mounted = false
        for (const { type, target } of changes) {
          if (type === 'childList') { mounted = true; continue }
          if (target.parentElement !== panel || !target.dataset.sessionPanelSection) continue
          const id = target.dataset.sessionPanelSection
          if (target.hasAttribute('data-section-collapsed')) ids.add(id)
          else ids.delete(id)
          changed = true
        }
        if (changed) try { window.localStorage.setItem(key, JSON.stringify([...ids])) } catch { /* browser storage disabled */ }
        if (mounted) restore()
      })
      const frame = window.requestAnimationFrame(restore)
      return () => { window.cancelAnimationFrame(frame); observer.disconnect() }
    }
    // « Why this model » (lot 6): the door kybernos-auto opens (window.__KB_WHY__); without the plugin, the rows stay plain.
    const kbWhyDoor = () => { try { const d = window.__KB_WHY__; return d !== null && d !== undefined && typeof d.open === 'function' ? d : null } catch (e) { return null } }
    // KB-CACHE-PURE-BEGIN
    /** Warm or cold, from the time since this chat's last model call. Warm: under 5 min, the shortest time the main providers keep a cache
     *  (Anthropic 5 min, OpenAI 5 to 10 min). Cold: over an hour, past what they keep by default. In between: not known. Minutes left only
     *  where the rule is fixed: Anthropic, 5 min from each call. */
    const kbCacheState = (lastAt, now, provider) => {
      if (typeof lastAt !== 'number' || !Number.isFinite(lastAt)) return null
      const age = Math.max(0, now - lastAt)
      if (age < 5 * 60 * 1000) return { state: 'warm', left: provider === 'anthropic' ? Math.max(1, Math.ceil((5 * 60 * 1000 - age) / 60000)) : null }
      if (age > 60 * 60 * 1000) return { state: 'cold', left: null }
      return null
    }
    // KB-CACHE-PURE-END
    const KbChatMetrics = (props) => {
      const root = React.useRef(null)
      React.useEffect(() => kbRememberPanelFolds(root.current), [])
      const sid = props !== undefined && props !== null && typeof props.sessionId === 'string' ? props.sessionId : ''
      const [, setTick] = React.useState(0)
      React.useEffect(() => {
        const fn = (changedSid) => { if (changedSid === sid) setTick((n) => n + 1) }
        kbUsageStore.subs.push(fn)
        return () => { const i = kbUsageStore.subs.indexOf(fn); if (i >= 0) kbUsageStore.subs.splice(i, 1) }
      }, [sid])
      // What Auto Mode recorded for this chat (lot 6), read again when its usage moves.
      const [whyRec, setWhyRec] = React.useState(null)
      const [whyNoms, setWhyNoms] = React.useState(null)
      const usageNow = kbUsageStore.bySid[sid] || null
      const usageKey = usageNow ? [usageNow.inputTokens, usageNow.outputTokens].join(':') : ''
      React.useEffect(() => {
        const d = kbWhyDoor()
        if (sid === '' || d === null || typeof d.read !== 'function') { setWhyRec(null); return undefined }
        let gone = false
        const read = () => d.read(sid).then((j) => { if (!gone) { setWhyRec(j && j.decision && typeof j.decision === 'object' ? j.decision : null); setWhyNoms(j && j.noms ? j.noms : null) } })
        read()
        const tic = setInterval(read, 15000)
        return () => { gone = true; clearInterval(tic) }
      }, [sid, usageKey])
      // What kybernos-pii hid in this chat before sending (its door, window.__KB_MASKED__), as a number: read with the rest.
      const [masked, setMasked] = React.useState(0)
      // Pictures that left unread: « not checked », when nothing was hidden beside them.
      const [unread, setUnread] = React.useState(0)
      React.useEffect(() => {
        if (sid === '') return undefined
        let gone = false
        const read = () => { try { const d = window.__KB_MASKED__; if (d) d.read(sid, false).then((j) => { if (!gone) { setMasked(j && Number.isFinite(j.total) ? j.total : 0); setUnread(j && Number.isFinite(j.unread) ? j.unread : 0) } }).catch(() => {}) } catch (e) { /* no row */ } }
        read()
        const tic = setInterval(read, 15000)
        return () => { gone = true; clearInterval(tic) }
      }, [sid, usageKey])
      if (sid === '') return null
      const usage = kbUsageStore.bySid[sid] || null
      const stats = kbUsageStore.statsBySid[sid] || null
      const modelSel = kbUsageStore.modelBySid[sid] || null
      const uIn = usage && typeof usage.uncachedInputTokens === 'number' ? usage.uncachedInputTokens : (usage && typeof usage.inputTokens === 'number' ? usage.inputTokens : 0)
      const outTok = usage && typeof usage.outputTokens === 'number' ? usage.outputTokens : 0
      const cacheRead = usage && typeof usage.cacheReadTokens === 'number' ? usage.cacheReadTokens : 0
      const cacheWrite = usage && typeof usage.cacheWriteTokens === 'number' ? usage.cacheWriteTokens : 0
      const inTok = uIn + cacheRead + cacheWrite
      const totalTok = inTok + outTok
      const cachePct = inTok > 0 && cacheRead > 0 ? Math.round((cacheRead / inTok) * 100) : null
      const speed = stats && typeof stats.tokensPerSecond === 'number' && stats.tokensPerSecond > 0 ? Math.round(stats.tokensPerSecond) + ' tok/s' : null
      const lastUsed = modelSel && modelSel.lastUsed && typeof modelSel.lastUsed === 'object' ? modelSel.lastUsed : null
      const modelName = lastUsed && typeof lastUsed.model === 'string' && lastUsed.model !== '' ? lastUsed.model : (modelSel && typeof modelSel.modelId === 'string' && modelSel.modelId !== '' ? modelSel.modelId : (modelSel && typeof modelSel.model === 'string' ? modelSel.model : ''))
      const effId = lastUsed && typeof lastUsed.reasoningEffort === 'string' ? lastUsed.reasoningEffort : (modelSel && typeof modelSel.reasoningEffort === 'string' ? modelSel.reasoningEffort : '')
      const effWords = effId !== '' ? (KB_EFFORT_WORDS[effId] || [effId, effId]) : null
      const fmtTok = (n) => (n >= 1000000 ? (n / 1000000).toFixed(1) + 'M' : (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n)))
      const row = (k, label, value) => h('div', { key: k, className: 'kbcm-row' + (k === 't' || k === 'c' || k === 's' ? ' kb-tech' : '') }, h('dt', null, label), h('dd', { title: value }, value))
      // A row that opens « Why this model » (lot 6): the same value, as a button.
      const door = kbWhyDoor()
      const whyRow = (k, label, value, detail) => door === null ? row(k, label, value)
        : h('div', { key: k, className: 'kbcm-row' + (k === 'c' ? ' kb-tech' : '') }, h('dt', null, label), h('dd', null, h('button', { type: 'button', className: 'kbcm-why', 'data-kb': 'chat-metrics-why-' + k, title: value, onClick: () => door.open({ sessionId: sid, ...detail }) }, value, h('span', { className: 'kbcm-chev', 'aria-hidden': 'true' }, ' ›'))))
      const auto = whyRec
      const tours = auto !== null && Array.isArray(auto.tours) ? auto.tours : []
      const lastTour = tours.length > 0 ? tours[tours.length - 1] : null
      const autoPick = lastTour !== null && lastTour.routed === true && typeof lastTour.pick === 'string' ? lastTour.pick : ''
      const demoNoms = whyNoms !== null && typeof whyNoms === 'object' ? whyNoms : {}
      const autoName = autoPick === '' ? '' : (typeof demoNoms[autoPick] === 'string' ? demoNoms[autoPick] : autoPick.split('/').pop())
      const provider = lastUsed && typeof lastUsed.provider === 'string' ? lastUsed.provider : ''
      const cache = kbCacheState(kbUsageStore.atBySid[sid], Date.now(), provider)
      const cacheWord = cache === null ? '' : (cache.state === 'warm' ? kbe('warm', 'chaud') + (cache.left !== null ? kbe(' · ~{m} min left', ' · ~{m} min restantes').replace('{m}', String(cache.left)) : '') : kbe('cold', 'froid'))
      const prive = auto !== null && auto.prive !== null && typeof auto.prive === 'object' && auto.prive.held > 0 ? auto.prive : null
      // Context stays with metrics. The plan has its own draggable section.
      const kbUM = typeof window.__KB_USAGE_METRICS__ === 'function' ? window.__KB_USAGE_METRICS__ : null
      const short = autoName !== '' ? autoName : modelName.split('/').pop()
      const grid = () => h('dl', { className: 'kbcm-grid' },
            autoName !== '' ? whyRow('m', kbt('kbui.chat.metrics.model'), kbe('Auto · {m} · why', 'Auto · {m} · pourquoi').replace('{m}', autoName), {})
              : (modelName ? (door !== null && tours.length > 0 ? whyRow('m', kbt('kbui.chat.metrics.model'), modelName, {}) : row('m', kbt('kbui.chat.metrics.model'), modelName)) : null),
            provider !== '' ? row('p0', kbe('Provider', 'Fournisseur'), kbProviderName(provider)) : null,
            effWords !== null ? row('e', kbe('Thinking', 'Réflexion'), kbe(effWords[0], effWords[1])) : null,
            totalTok > 0 ? row('t', kbt('kbui.chat.metrics.tokens'), fmtTok(inTok) + ' in · ' + fmtTok(outTok) + ' out') : null,
            cachePct !== null ? (door !== null
              ? whyRow('c', kbt('kbui.chat.metrics.cache'), cachePct + '%' + (cacheWord !== '' ? ' · ' + cacheWord : ''), { focus: 'cache', cache: kbe('{p}% of the input tokens of this chat were read from the cache ({r} of {t}).', '{p} % des tokens d’entrée de ce chat ont été lus dans le cache ({r} sur {t}).').replace('{p}', String(cachePct)).replace('{r}', fmtTok(cacheRead)).replace('{t}', fmtTok(inTok)) + (cacheWord !== '' ? ' ' + (cache.state === 'warm' ? kbe('Warm: a call less than 5 minutes ago.', 'Chaud : un appel il y a moins de 5 minutes.') : kbe('Cold: no call for over an hour.', 'Froid : aucun appel depuis plus d’une heure.')) : '') })
              : row('c', kbt('kbui.chat.metrics.cache'), cachePct + '%')) : null,
            masked > 0 ? whyRow('h', kbe('Private data', 'Données privées'), (masked > 1 ? kbe('{n} hidden', '{n} masquées') : kbe('1 hidden', '1 masquée')).replace('{n}', String(masked)), { focus: 'masked' }) : unread > 0 ? whyRow('h', kbe('Private data', 'Données privées'), kbe('not checked', 'non vérifiées'), { focus: 'masked' }) : null,
            prive !== null && door !== null ? whyRow('p', kbe('Private data', 'Données privées'), kbe('{n} blocked · #privacy', '{n} bloqué(s) · #privacy').replace('{n}', String(prive.held)), { focus: 'private' }) : null,
            speed ? row('s', kbt('kbui.chat.metrics.speed'), speed) : null)
      // One line: the model, and the context of the chat beside it. Everything else is in the card of the model.
      return h('div', { ref: root, className: 'kbcm-sec kbcm-line', 'data-kb': 'chat-metrics' },
        totalTok === 0 && !modelName && !speed
          ? h('div', { className: 'kbcm-empty' }, kbt('kbui.chat.metrics.empty'))
          : h(KbHoverCard, { className: 'kbcm-sum', dataKb: 'chat-metrics-more', label: kbt('kbui.chat.metrics') + (short !== '' ? ': ' + short : ''), card: grid }, Icon('chart', 14), h('span', null, short !== '' ? short : fmtTok(totalTok))),
        kbUM !== null ? h(kbUM, props) : null)
    }
    ctx.effect(() => slots.inject('conversation.session.panel.section', () => slots.register(
      { name: 'conversation.session.panel.section', id: 'kybernos-chat-metrics', order: 10, label: () => kbt('kbui.chat.metrics') }, KbChatMetrics)),
    'kybers: chat metrics section of the Session panel, after Environment')
    // Two independently sortable sections share the native catalog and host pulse.
    // <equipe-tree:begin> the merged tree (pure: test-equipe-tree.mjs plays this block on its own)
    /** One session's subagent catalog, entries with a string id only. */
    const kbEquipeCatalogOf = (byId, sessionId) => {
      const s = byId && typeof sessionId === 'string' ? byId[sessionId] : null
      const pv = s && typeof s === 'object' && s.projectionValues && typeof s.projectionValues === 'object' ? s.projectionValues : null
      let catalog = pv ? pv.subagentCatalog : null
      if (catalog && !Array.isArray(catalog) && typeof catalog === 'object') {
        catalog = Array.isArray(catalog.entries) ? catalog.entries : (Array.isArray(catalog.values) ? catalog.values : Object.values(catalog).filter((v) => v && typeof v === 'object'))
      }
      return Array.isArray(catalog) ? catalog.filter((e) => e && typeof e === 'object' && typeof e.id === 'string') : []
    }
    /** Kyber of an entry: « [kyber] » label prefix, else name prefix, else none. */
    const kbEquipeGroupOf = (e) => {
      const lab = e && typeof e.label === 'string' ? e.label : ''
      const m = lab.match(/^\[([a-z0-9][a-z0-9-]*)\]/i)
      if (m) return { kyber: m[1], rest: lab.slice(m[0].length).trim(), labelled: true }
      const nm = e && typeof e.name === 'string' ? e.name : ''
      const idx = nm.lastIndexOf('-')
      if (idx > 0) return { kyber: nm.slice(0, idx), rest: nm.slice(idx + 1), labelled: false }
      return { kyber: '', rest: lab !== '' ? lab : (nm !== '' ? nm : String(e && e.id ? e.id : '')), labelled: false }
    }
    /** Epoch milliseconds of a number or an ISO time; NaN when the value is not a time. */
    const kbEquipeTimeOf = (v) => (typeof v === 'number' && Number.isFinite(v) === true ? v : (typeof v === 'string' && v !== '' ? Date.parse(v) : NaN))
    /**
     * Status key of one agent: external entries are never running/done on this host.
     * `live` is the minute pulse of the host, kept per id: `live.byId[id] = { state: 'running' | 'idle' | 'absent', at }`.
     * `subagentTiming.active` is folded from the durable log and keeps an open turn after a restart killed the
     * worker, so an open turn only reads « running » while the host still sees the agent running; a pulse newer
     * than the turn's last event that says the agent is gone makes it « interrupted ». No pulse yet: old reading.
     */
    const kbEquipeStatusKeyOf = (e, cpv, live, rowRunning) => {
      if (e && e.mode === 'external') return 'external'
      const t = cpv && typeof cpv.subagentTiming === 'object' ? cpv.subagentTiming : null
      const open = t !== null && Boolean((t.active && t.active.since) || t.running === true)
      const seen = live && typeof live.byId === 'object' && live.byId !== null ? live.byId[e.id] : undefined
      const pulse = seen && typeof seen === 'object' ? seen.state : undefined
      const pulseAt = seen && typeof seen === 'object' && typeof seen.at === 'number' && Number.isFinite(seen.at) === true ? seen.at : 0
      if (rowRunning === true) return 'running'
      if (pulse === 'running' && (!(t && t.lastTurnEndedAt) || kbEquipeTimeOf(t.lastTurnEndedAt) < pulseAt)) return 'running'
      if (open === true) {
        if (pulse === 'absent' || pulse === 'idle') {
          const active = t && t.active && typeof t.active === 'object' ? t.active : null
          const through = active !== null ? kbEquipeTimeOf(active.through !== undefined ? active.through : active.since) : NaN
          if (Number.isFinite(through) === false || pulseAt >= through) return 'interrupted'
        }
        return live ? 'idle' : 'running'
      }
      if (t && t.lastTurnCompleted === false) return 'error'
      if (t && t.lastTurnCompleted) return 'done'
      return 'idle'
    }
    /** Compact elapsed: « 45s », « 3m 35s », « 1h 02m », « 2d 3h ». */
    const kbEquipeDuration = (ms) => {
      const s = Math.max(0, Math.round(ms / 1000))
      if (s < 60) return s + 's'
      const m = Math.floor(s / 60)
      if (m < 60) return m + 'm ' + String(s % 60).padStart(2, '0') + 's'
      const hh = Math.floor(m / 60)
      if (hh < 48) return hh + 'h ' + String(m % 60).padStart(2, '0') + 'm'
      return Math.floor(hh / 24) + 'd ' + (hh % 24) + 'h'
    }
    /** Every agent id the merged tree under rootId would show (cycle-safe, bounded): the ids the minute pulse asks about. */
    const kbEquipeIdsOf = (byId, rootId) => {
      const visited = new Set([rootId])
      const out = []
      let queue = [rootId]
      while (queue.length > 0 && out.length < 80) {
        const next = []
        for (const parentId of queue) {
          for (const e of kbEquipeCatalogOf(byId, parentId)) {
            if (visited.has(e.id)) continue
            visited.add(e.id)
            out.push(e.id)
            if (out.length >= 80) break
            if (e.mode !== 'external') next.push(e.id)
          }
        }
        queue = next
      }
      return out
    }
    /** Merged tree under rootId: teams + standalone agents nested under their spawner, each id once (cycle-safe). Counts include descendants. */
    const kbEquipeModel = (byId, rootId, word, nowMs, live) => {
      const visited = new Set([rootId])
      const buildLevel = (parentId) => {
        const items = []
        const teams = new Map()
        for (const e of kbEquipeCatalogOf(byId, parentId)) {
          if (visited.has(e.id)) continue
          visited.add(e.id)
          const centry = byId && byId[e.id] && typeof byId[e.id] === 'object' ? byId[e.id] : null
          const cpv = centry && centry.projectionValues && typeof centry.projectionValues === 'object' ? centry.projectionValues : null
          const msel = cpv && typeof cpv.modelSelection === 'object' ? cpv.modelSelection : null
          // Keep the route together: a pending selection or a child's route is not this agent's last call.
          const used = msel && msel.lastUsed
          const model = used ? (typeof used.model === 'string' ? used.model.trim() : '')
            : (msel && typeof msel.modelId === 'string' ? msel.modelId.trim() : '')
          const provider = used && typeof used.provider === 'string' ? used.provider.trim() : ''
          const seen = live && live.byId && live.byId[e.id]
          const statusKey = kbEquipeStatusKeyOf(e, cpv, seen && nowMs - seen.at > 90000 ? {} : live, centry !== null && centry.running === true)
          const timing = cpv && typeof cpv.subagentTiming === 'object' ? cpv.subagentTiming : null
          const active = timing && timing.active && typeof timing.active === 'object' ? timing.active : null
          // The projection sums closed turns only. Creation time would count idle gaps on resume.
          const settledMs = timing && Number.isFinite(timing.settledMs) && timing.settledMs >= 0 ? timing.settledMs : null
          const sinceMs = kbEquipeTimeOf(active !== null ? active.since : (e.mode === 'one-shot' ? e.createdAt : null))
          const elapsedMs = statusKey === 'running' && Number.isFinite(sinceMs) && sinceMs <= nowMs
            ? (settledMs || 0) + (nowMs - sinceMs)
            : (statusKey === 'done' || statusKey === 'error' ? settledMs : null)
          const g = kbEquipeGroupOf(e)
          const agent = {
            kind: 'agent', id: e.id, parentId,
            role: g.rest !== '' ? g.rest : (typeof e.name === 'string' && e.name !== '' ? e.name : e.id),
            statusKey, status: word(statusKey), model, provider,
            mode: typeof e.mode === 'string' && e.mode !== '' ? e.mode : 'continuable',
            elapsedMs, endedAt: timing !== null ? kbEquipeTimeOf(timing.lastTurnEndedAt) : NaN,
            children: [], total: 1, done: statusKey === 'done' ? 1 : 0, running: statusKey === 'running' ? 1 : 0,
            interrupted: statusKey === 'interrupted' ? 1 : 0, error: statusKey === 'error' ? 1 : 0,
          }
          agent.children = e.mode === 'external' ? [] : buildLevel(e.id)
          for (const c of agent.children) {
            agent.total += c.total
            agent.done += c.done
            agent.running += c.running
            agent.interrupted += c.interrupted
            agent.error += c.error
          }
          if (g.kyber !== '') {
            const groupKey = g.labelled ? g.kyber : 'implicit:' + g.kyber
            let team = teams.get(groupKey)
            if (team === undefined) { team = { kind: 'team', kyber: g.kyber, labelled: false, key: 'team:' + parentId + ':' + groupKey, agents: [], total: 0, done: 0, running: 0, interrupted: 0, error: 0, model: '' }; teams.set(groupKey, team); items.push(team) }
            if (g.labelled === true) team.labelled = true
            team.agents.push(agent)
          } else items.push(agent)
        }
        for (const team of teams.values()) {
          for (const a of team.agents) {
            team.total += a.total; team.done += a.done; team.running += a.running; team.interrupted += a.interrupted; team.error += a.error
            if (team.model === '' && a.model !== '') { team.model = a.model; team.provider = a.provider }
          }
        }
        return items
      }
      const items = buildLevel(rootId)
      let running = 0; let done = 0; let interrupted = 0; let error = 0
      const tally = (nodes) => { for (const n of nodes) { if (n.kind === 'team') tally(n.agents); else { if (n.statusKey === 'running') running += 1; if (n.statusKey === 'done') done += 1; if (n.statusKey === 'interrupted') interrupted += 1; if (n.statusKey === 'error') error += 1; tally(n.children) } } }
      tally(items)
      return { items, total: visited.size - 1, running, done, interrupted, error }
    }
    /** Standalone subagents of the panel (labeled teams excluded): running, completed (done only), interrupted orphans, failed (error) and inactive (idle/external/partial unlabelled teams). */
    const kbEquipeSubGroups = (items) => {
      const subs = items.filter((n) => !(n.kind === 'team' && n.labelled === true))
      const runSubs = subs.filter((n) => n.running > 0)
      const teamDone = (n) => n.kind === 'team' && n.total > 0 && n.done === n.total
      const doneSubs = subs.filter((n) => n.running === 0 && (n.kind === 'team' ? teamDone(n) : n.statusKey === 'done'))
      const doneCount = doneSubs.reduce((s, n) => s + n.done, 0)
      const orphans = []
      const collectOrphans = (nodes) => { for (const n of nodes) { if (n.kind === 'team') collectOrphans(n.agents); else { if (n.statusKey === 'interrupted') orphans.push(n); collectOrphans(n.children) } } }
      collectOrphans(items)
      const orphanIds = orphans.map((n) => n.id)
      const rest = subs.filter((n) => n.running === 0 && doneSubs.indexOf(n) < 0 && !(n.kind !== 'team' && n.statusKey === 'interrupted'))
      const failed = (n) => (n.kind === 'team' ? n.error > 0 : n.statusKey === 'error')
      const errorSubs = rest.filter(failed)
      const errorCount = errorSubs.reduce((s, n) => s + n.error, 0)
      const inactiveSubs = rest.filter((n) => !failed(n))
      return { runSubs, doneSubs, doneCount, orphans, orphanIds, errorSubs, errorCount, inactiveSubs }
    }
    // Only explicit team labels are evidence of participation. Keep nested teams in their
    // actual parent branch, without also listing them among unused definitions.
    const kbEquipeSections = (items, installed) => {
      const used = new Set()
      const visit = (nodes) => {
        for (const n of nodes) {
          if (n.kind === 'team' && n.labelled) used.add(n.kyber)
          visit(n.children || n.agents)
        }
      }
      visit(items)
      const team = (n) => n.kind === 'team' && n.labelled
      const teams = items.filter(team).sort((a, b) => Number(b.running > 0) - Number(a.running > 0))
      return { teams, standalone: items.filter((n) => !team(n)), unused: installed.filter((k) => !used.has(k.id)) }
    }
    // <equipe-tree:end>
    // Minute pulse of the Subagents panel: one shared request (60 s) for every mounted panel, answered by the host
    // from its live Agent registry (running / idle / absent). It tells an open durable turn whose worker the host no
    // longer runs (a restart killed it) apart from a worker that is still working.
    const kbSubagentPulse = { lastAt: 0, byId: {}, busy: false, listeners: new Set() }
    const kbSubagentPulsePoll = (ids) => {
      if (kbSubagentPulse.busy === true) return
      const list = Array.from(new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 200))).slice(0, 80)
      if (list.length === 0) return
      kbSubagentPulse.busy = true
      let p = null
      try { p = fetch('/kybernos/subagents-pulse?ids=' + encodeURIComponent(list.join(',')), { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } }) } catch (e) { p = null }
      Promise.resolve(p)
        .then((r) => (r !== null && r !== undefined && r.ok === true ? r.json() : null))
        .then((j) => {
          if (j !== null && typeof j === 'object' && j.ok === true && j.states !== null && typeof j.states === 'object' && typeof j.at === 'number' && Number.isFinite(j.at) === true) {
            for (const id of Object.keys(j.states)) kbSubagentPulse.byId[id] = { state: j.states[id], at: j.at }
            if (j.at > kbSubagentPulse.lastAt) kbSubagentPulse.lastAt = j.at
            for (const fn of Array.from(kbSubagentPulse.listeners)) { try { fn() } catch (e) { /* dead panel */ } }
          }
        })
        .catch(() => null)
        .then(() => { kbSubagentPulse.busy = false })
    }
    const KbEquipe = (props) => {
      const sid = props && typeof props.sessionId === 'string' ? props.sessionId : ''
      const teamsOnly = Boolean(props && props.teamsOnly)
      const [, setTick] = React.useState(0)
      const [collapsed, setCollapsed] = React.useState(() => new Set())
      const [co, setCo] = React.useState(true)
      const [eo, setEo] = React.useState(false)
      kbUsePlans()
      const [ot, setOt] = React.useState(() => new Set())
      const [listViews, setListViews] = React.useState(() => new Set())
      const [relaunch, setRelaunch] = React.useState(() => ({}))
      // Merge DSH 0.3 projectionsBySession into byId so subagentCatalog & subagentTiming are always visible.
      const buildMergedById = (st) => {
        if (!st || typeof st !== 'object') return null
        const rawById = st.byId && typeof st.byId === 'object' ? st.byId : null
        const pbs = st.projectionsBySession && typeof st.projectionsBySession === 'object' ? st.projectionsBySession : null
        if (rawById === null && pbs === null) return null
        if (pbs === null) return rawById
        const merged = rawById ? Object.assign({}, rawById) : {}
        for (const id of Object.keys(pbs)) {
          const vals = pbs[id] && pbs[id].values && typeof pbs[id].values === 'object' ? pbs[id].values : null
          if (vals === null) continue
          const cur = merged[id] && typeof merged[id] === 'object' ? merged[id] : {}
          const pv = Object.assign({}, cur.projectionValues && typeof cur.projectionValues === 'object' ? cur.projectionValues : {}, vals)
          merged[id] = Object.assign({}, cur, { projectionValues: pv })
        }
        return merged
      }
      React.useEffect(() => {
        const fn = () => setTick((n) => n + 1)
        kbUsageStore.subs.push(fn)
        kbSubagentPulse.listeners.add(fn)
        try { if (teamsOnly && kbAgentTeamsNow.length === 0 && typeof kbStoreReload === 'function') Promise.resolve(kbStoreReload()).then(() => { if (alive) fn() }, () => {}) } catch (e) { /* best-effort */ }
        let alive = true
        const beat = () => {
          if (alive !== true) return
          const b = buildMergedById(kbUsageStore.__sessions)
          if (b === null || typeof sid !== 'string' || sid === '') return
          const ids = kbEquipeIdsOf(b, sid)
          if (ids.some((id) => !kbSubagentPulse.byId[id] || Date.now() - kbSubagentPulse.byId[id].at >= 55000)) kbSubagentPulsePoll(ids)
        }
        beat()
        const iv = setInterval(beat, 60000)
        let onVis = null
        try {
          onVis = () => { try { if (document.visibilityState === 'visible') beat() } catch (e) { /* no document */ } }
          document.addEventListener('visibilitychange', onVis)
        } catch (e) { onVis = null }
        return () => {
          alive = false
          clearInterval(iv)
          if (onVis !== null) { try { document.removeEventListener('visibilitychange', onVis) } catch (e) { /* gone */ } }
          kbSubagentPulse.listeners.delete(fn)
          const i = kbUsageStore.subs.indexOf(fn); if (i >= 0) kbUsageStore.subs.splice(i, 1)
        }
      }, [sid, teamsOnly])
      const byId = buildMergedById(kbUsageStore.__sessions)
      const w = (en, fr) => kbe(en, fr)
      const sw = (k) => k === 'running' ? w('Running', 'En cours') : k === 'done' ? w('Done', 'Terminé') : k === 'interrupted' ? w('Interrupted', 'Interrompu') : k === 'error' ? w('Error', 'Erreur') : k === 'external' ? w('External', 'Externe') : w('Idle', 'En attente')
      const tree = kbEquipeModel(byId, sid, sw, Date.now(), kbSubagentPulse)
      const partitions = kbEquipeSections(tree.items, kbAgentTeamsNow)
      const items = teamsOnly ? partitions.teams : partitions.standalone
      const active = items.some((n) => n.running > 0)
      React.useEffect(() => {
        if (!active) return undefined
        const timer = setInterval(() => setTick((n) => n + 1), 1000)
        return () => clearInterval(timer)
      }, [active, sid])
      const panelRef = React.useRef(null)
      const total = teamsOnly ? items.length : items.reduce((sum, n) => sum + n.total, 0)
      const running = items.reduce((sum, n) => sum + (teamsOnly ? Number(n.running > 0) : n.running), 0)
      // Native section labels are strings. Decorate the existing fold control without replacing it.
      React.useEffect(() => {
        const heading = panelRef.current?.closest('[data-session-panel-section]')?.querySelector('[data-section-collapse]')
        if (!heading || !running) return
        const count = document.createElement('span')
        count.className = 'eq-count'
        count.textContent = String(running)
        count.title = count.ariaLabel = running + ' ' + kbe('running out of ', 'en cours sur ') + total
        heading.append(count)
        return () => count.remove()
      }, [sid, running, total])
      if (!sid || !byId || !items.length) return null
      const subGroups = kbEquipeSubGroups(partitions.standalone)
      const orphanIdSet = new Set(subGroups.orphanIds)
      // Build raw metadata map (title/label) for compact activity summary lines in Running cards.
      const metaById = {}
      const walkMeta = (pid, seen) => {
        for (const e of kbEquipeCatalogOf(byId, pid)) {
          if (seen.has(e.id)) continue
          seen.add(e.id)
          const row = byId[e.id] && typeof byId[e.id] === 'object' ? byId[e.id] : null
          const rowTitle = row && typeof row.title === 'string' ? row.title.trim() : ''
          const rawLabel = typeof e.label === 'string' ? e.label.replace(/^\[[a-z0-9][a-z0-9-]*\]\s*/i, '').trim() : ''
          const rawName = typeof e.name === 'string' ? e.name.trim() : ''
          metaById[e.id] = { label: rawLabel, name: rawName, title: rowTitle }
          if (e.mode !== 'external') walkMeta(e.id, seen)
        }
      }
      walkMeta(sid, new Set([sid]))
      // Session panel V4: animated ring, compact activity cards and view switch per team.
      const tog = (set) => (k) => set((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })
      const tg = tog(setCollapsed); const tt = tog(setOt)
      const openAgent = (node) => { try { if (!uiWorkspaceSvc || typeof uiWorkspaceSvc.openSession !== 'function') return; try { uiWorkspaceSvc.openSession({ parentSessionId: node.parentId, childSessionId: node.id, mode: node.mode }) } catch (e) { uiWorkspaceSvc.openSession(node.id) } } catch (e) { /* navigation unavailable */ } }
      const pw = (sz) => h('span', { className: 'eq-pw', 'aria-hidden': 'true' }, h('svg', { width: sz, height: sz, viewBox: '0 0 20 20', stroke: 'currentColor', strokeWidth: 2.5 }, h('circle', { cx: 10, cy: 10, r: 7.4, opacity: 0.2 }), h('path', { d: 'M10 2.6a7.4 7.4 0 0 1 7.4 7.4', strokeLinecap: 'round' })))
      const dot = (node) => node.statusKey === 'running' ? pw(14) : h('span', { className: 'kbeq-glyph', 'data-st': node.statusKey, 'aria-hidden': 'true' }, node.statusKey === 'done' ? '✓' : (node.statusKey === 'interrupted' || node.statusKey === 'error') ? '!' : node.statusKey === 'external' ? '●' : '○')
      const elOf = n => {
        const durations = []
        const collect = item => {
          if (item.elapsedMs != null && (!n.running || item.statusKey === 'running')) durations.push(item.elapsedMs)
          for (const child of item.children || item.agents || []) collect(child)
        }
        collect(n)
        return durations.length ? Math.max(...durations) : null
      }
      const fmtChrono = (ms) => {
        const s = Math.max(0, Math.floor(ms / 1000))
        const hh = Math.floor(s / 3600)
        const mm = Math.floor((s % 3600) / 60)
        const ss = s % 60
        return hh > 0 ? String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0') : String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0')
      }
      const isFillerSub = (s) => !s || /^(default|agent|worker|subagent)$/i.test(String(s).trim())
      const cleanSub = (main, sub) => {
        if (isFillerSub(sub)) return ''
        const a = String(main || '').trim().toLowerCase()
        const b = String(sub || '').trim()
        return b.toLowerCase() === a ? '' : b
      }
      const activityOf = (node, displayMain, displaySub) => {
        if (!node || node.kind !== 'agent') return ''
        const m = metaById[node.id]
        if (!m) return ''
        const cand = m.title || m.label || ''
        if (isFillerSub(cand)) return ''
        const lo = cand.toLowerCase()
        if (lo === String(displayMain || '').trim().toLowerCase() || lo === String(displaySub || '').trim().toLowerCase()) return ''
        if (lo === (String(displayMain || '') + '-' + String(displaySub || '')).toLowerCase()) return ''
        return cand.length > 140 ? cand.slice(0, 139) + '…' : cand
      }
      const teamTone = (k) => /(recette|test|qa|audit|correct|v[eé]rif|contr[oô]l|valid|review|check)/i.test(k) ? 'rc' : /(dev|code|impl|build)/i.test(k) ? 'dev' : /(maquette|design|mock|atelier)/i.test(k) ? 'mq' : 'gen'
      const teamSvg = (tone, size = 14, plain = 'users') => {
        const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round', strokeLinejoin: 'round' }
        if (tone === 'rc') return h('svg', p, h('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }), h('path', { d: 'M21 3v6h-6' }), h('path', { d: 'm9 12.5 2 2 4-4.5' }))
        if (tone === 'dev') return h('svg', p, h('path', { d: 'm7 8-4 4 4 4' }), h('path', { d: 'm17 8 4 4-4 4' }), h('path', { d: 'm14 4-4 16' }))
        if (tone === 'mq') return h('svg', p, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 3 }), h('path', { d: 'M3 9h18' }), h('path', { d: 'M9 21V9' }))
        return Icon(plain, size)
      }
      /** The icon of an agent: what its name says it does, else a plain agent. */
      const agentIcon = (name, size = 12) => teamSvg(teamTone(name), size, 'bot')
      const tag = (txt, tone) => h('span', { className: 'eq-tag', 'data-tone': tone || 'neutral' }, txt)
      const chronoPill = (ms, live = true) => {
        const title = live ? w('Running, elapsed time', 'En cours, temps écoulé') : w('Completed, working time', 'Terminé, temps de travail')
        const text = ms != null ? fmtChrono(ms) : '—'
        return h('span', { className: 'eq-chrono', 'data-finished': !live, title, 'aria-label': title + ' ' + text }, live ? pw(12) : '✓', text)
      }
      const modelLine = (node, compact = false) => {
        if (!node?.model) return null
        const model = node.model.split('/').pop()
        const logo = [/deepseek/i, /claude|anthropic/i, /gemini|google/i, /gpt|openai|codex/i, /kimi|moonshot/i].findIndex(re => re.test(model + ' ' + (node.provider || '')))
        const id = ['deepseek', 'anthropic', 'google', 'openai', 'moonshotai'][logo]
        const short = model.match(/astra|neon|opus|sonnet|haiku|deepseek|kimi/i)?.[0]
        return h('span', { className: 'eq-model', title: [kbProviderName(node.provider), node.model].filter(Boolean).join(' · ') },
          id ? h('span', { className: 'eq-brand', 'aria-hidden': true, style: { mask: 'url(/kybernos-models/logo?id=' + id + ') center / contain no-repeat' } }) : null,
          h('span', null, compact && short ? short : model.replace(/^deepseek-v([\d.]+)-flash$/i, 'DS $1 Flash') + (node.provider ? ' · ' + kbProviderName(node.provider) : '')))
      }
      const fold = (k, op, label, onTog) => h('button', { type: 'button', className: 'eq-fb', 'aria-expanded': op, 'aria-label': label, onClick: () => onTog(k) }, Icon(op ? 'chevronDown' : 'chevronRight', 12))
      const bl = () => h('span', { className: 'eq-fl', 'aria-hidden': 'true' })
      const badges = (node) => node && node.id && typeof kbSessionConnectorBadges === 'function' ? kbSessionConnectorBadges(node.id, props.useSessions) : null
      const lab = (main, sub, click, node) => {
        const s2 = cleanSub(main, sub)
        const full = s2 ? main + ' · ' + s2 : main
        const inn = [h('span', { key: 'n', className: 'eq-nm', title: full }, main), node ? h(React.Fragment, { key: 'apps' }, badges(node)) : null]
        if (s2) inn.push(h('span', { key: 'dot', className: 'eq-sep', 'aria-hidden': 'true' }, '·'), h('span', { key: 'u', className: 'eq-sn', title: full }, s2))
        const content = [h('span', { className: 'eq-title', key: 'name' }, inn), modelLine(node)]
        const label = click ? h('button', { type: 'button', className: 'eq-lb', title: full, onClick: click }, ...content) : h('span', { className: 'eq-lb', title: full }, ...content)
        // « why › » (lot 6): its model and who picked it, in the « Why this model » pane. Beside the label, never inside its button.
        const door = node && typeof node.id === 'string' && node.mode !== 'external' ? kbWhyDoor() : null
        if (door === null) return label
        return h(React.Fragment, null, label, h('button', { type: 'button', className: 'eq-why', 'data-kb': 'session-panel-why', 'aria-label': w('Why this model: ', 'Pourquoi ce modèle : ') + main, onClick: (e) => { e.stopPropagation(); door.open({ sessionId: node.id, label: main + (node.model ? ' · ' + node.model.split('/').pop() : '') }) } }, h('span', null, w('why ›', 'pourquoi ›')), Icon('circleHelp', 14)))
      }
      const row = (k, f, s, l, r, extraCls) => h('div', { key: k, className: 'eq-rw' + (extraCls ? ' ' + extraCls : '') }, f, s, l, r)
      const rr = (ms) => h('span', { className: 'eq-rt' }, chronoPill(ms, true))
      const rt = (ch) => h('span', { className: 'eq-rt' }, ch)
      const toneOf = (k) => k === 'done' ? 'success' : k === 'interrupted' ? 'warn' : k === 'error' ? 'danger' : k === 'external' ? 'outline' : null
      const stateTag = (node) => node.statusKey === 'error' ? h(KbErrorTag, { id: node.id, at: node.endedAt }) : tag(node.status, toneOf(node.statusKey))
      const doRelaunch = (node) => {
        if (relaunch[node.id] === 'sending') return
        setRelaunch((r) => ({ ...r, [node.id]: 'sending' }))
        fetch('/kybernos/subagent-relaunch', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ childSessionId: node.id, parentSessionId: node.parentId }) })
          .then((r) => (r !== null && r !== undefined && typeof r.json === 'function' ? r.json().catch(() => null) : null))
          .then((j) => {
            const ok = j !== null && typeof j === 'object' && j.ok === true
            setRelaunch((r) => ({ ...r, [node.id]: ok ? 'sent' : 'failed' }))
            if (ok === true) {
              kbSubagentPulsePoll([node.id])
              setTimeout(() => { try { kbSubagentPulsePoll([node.id]); for (const fn of Array.from(kbUsageStore.subs)) { try { fn() } catch (e) { /* dead subscriber */ } } } catch (e) { /* gone */ } }, 1500)
              setTimeout(() => setRelaunch((r) => { try { const n = { ...r }; delete n[node.id]; return n } catch (e) { return {} } }), 5000)
            }
          })
          .catch(() => setRelaunch((r) => ({ ...r, [node.id]: 'failed' })))
      }
      const relaunchBtn = (node) => {
        if (node.statusKey !== 'interrupted' || node.mode !== 'continuable') return null
        const st = relaunch[node.id] || ''
        const label = st === 'sending' ? w('Relaunching…', 'Relance…') : st === 'sent' ? w('Relaunched', 'Relancé') : st === 'failed' ? w('Retry', 'Réessayer') : w('Relaunch', 'Relancer')
        return h('button', { type: 'button', className: 'eq-rl', 'data-kb': 'subagent-relaunch', 'data-relaunch': st || 'idle', disabled: st === 'sending' || st === 'sent', title: st === 'failed' ? w('Relaunch failed', 'Échec de la relance') : w('Resume this subagent from where it stopped', 'Reprendre ce sous-agent là où il s’est arrêté'), onClick: () => doRelaunch(node) }, label)
      }
      const drawAgent = (node, mode) => {
        const k = 'agent:' + node.id; const flat = mode === 'flat'; const has = flat !== true && node.children.length > 0; const op = !collapsed.has(k)
        const right = node.statusKey === 'running' ? rr(node.elapsedMs) : h('span', { className: 'eq-rt' }, flat ? null : node.statusKey === 'done' ? chronoPill(node.elapsedMs, false) : stateTag(node), relaunchBtn(node))
        const displayName = (isFillerSub(node.role) && metaById[node.id]?.name ? metaById[node.id].name : node.role).replace(/\s+\(kybernos-(?:plugins|server|website)\)$/, '')
        const out = [row(flat ? 'orphan:' + node.id : node.id, has ? fold(k, op, displayName, tg) : (mode === 'comp' ? null : bl()), h('span', { className: 'eq-av', 'aria-hidden': 'true' }, agentIcon(displayName)), lab(displayName, null, node.statusKey !== 'external' ? () => openAgent(node) : null, node), right, mode === 'comp' ? 'eq-comp-row' : '')]
        if (has && op) out.push(h('div', { key: k + ':k', className: 'eq-kd' }, drawLevel(node.children, 'dot')))
        return out
      }
      const drawLevel = (items, mode) => { const out = []; for (const n of items) { if (n.kind === 'team') out.push(...drawLevel(n.agents, mode)); else if (!orphanIdSet.has(n.id)) out.push(...drawAgent(n, mode)) } return out }
      const drawPin = (node) => {
        const tm = node.kind === 'team'
        const sg = tm ? (node.agents.length === 1 ? node.agents[0] : null) : node
        const k = 'pin:' + (tm ? node.key : 'agent:' + node.id)
        const subItems = sg !== null ? sg.children : node.agents
        const mainName = tm ? node.kyber : (isFillerSub(node.role) && metaById[node.id] && metaById[node.id].name ? metaById[node.id].name : node.role)
        const subName = tm && sg ? cleanSub(mainName, sg.role) : ''
        const act = sg !== null ? activityOf(sg, mainName, subName) : ''
        const hasBody = subItems.length > 0 || act !== ''
        const op = !collapsed.has(k)
        const ms = elOf(node)
        const head = row(k + ':h', hasBody ? fold(k, op, mainName, tg) : bl(), h('span', { className: 'eq-tl', 'data-tone': teamTone(mainName), 'aria-hidden': 'true' }, agentIcon(mainName, 14)), lab(mainName, subName, sg && sg.statusKey !== 'external' ? () => openAgent(sg) : null, sg || node), rr(ms))
        const bodyParts = []
        if (act !== '') bodyParts.push(h('p', { key: k + ':a', className: 'eq-act' }, act))
        if (subItems.length > 0) bodyParts.push(h('div', { key: k + ':b', className: 'eq-kd' }, drawLevel(subItems, 'dot')))
        return [h('div', { key: k, className: 'eq-lv' }, head, hasBody && op ? h('div', { key: k + ':w', className: 'eq-body' }, bodyParts) : null)]
      }
      const drawDoneGroup = (node) => {
        const sg = node.agents.length === 1 && node.agents[0].children.length === 0 ? node.agents[0] : null
        if (sg !== null) {
          const sub = cleanSub(node.kyber, sg.role)
          return [row(node.key, null, dot(sg), lab(node.kyber, sub, sg.statusKey !== 'external' ? () => openAgent(sg) : null, sg), rt(sg.statusKey === 'done' ? chronoPill(sg.elapsedMs, false) : stateTag(sg)), 'eq-comp-row')]
        }
        const op = ot.has('done:' + node.key)
        const ad = node.done === node.total && node.total > 0
        const right = h('span', { className: 'eq-rt' }, tag(node.done + '/' + node.total, ad ? 'success' : null), ad ? chronoPill(elOf(node), false) : null, fold('done:' + node.key, op, node.kyber, tt))
        const out = [row(node.key, null, h('span', { className: 'eq-av', 'aria-hidden': 'true' }, teamSvg(teamTone(node.kyber), 12)), lab(node.kyber, null, () => tt('done:' + node.key), node), right, 'eq-comp-row')]
        if (op) out.push(h('div', { key: node.key + ':k', className: 'eq-kd eq-kd-comp' }, drawLevel(node.agents, 'dot')))
        return out
      }
      // Only a declared dependency may link siblings. Unknown workflows use the catalog tree.
      const drawFlow = nodes => h('ul', { className: 'eq-branches' }, nodes.map(node => {
        if (node.kind === 'team') return h('li', { key: node.key }, node.kyber, drawFlow(node.agents))
        const name = node.role || node.id
        return h('li', { key: node.id },
          h('button', { type: 'button', className: 'eq-node', 'data-state': node.statusKey, title: name + ' · ' + node.status, disabled: node.statusKey === 'external', onClick: () => openAgent(node) },
            h('span', { className: 'eq-nm' }, name, modelLine(node)), badges(node),
            node.statusKey === 'running' || node.statusKey === 'done' ? chronoPill(node.elapsedMs, node.statusKey === 'running') : node.status),
          relaunchBtn(node), node.children.length ? drawFlow(node.children) : null)
      }))
      const pipeline = (agents, def) => {
        const roleOf = n => {
          const name = metaById[n.id]?.name || ''
          return def && name.startsWith(def.id + '-') ? name.slice(def.id.length + 1) : n.role.replace(/\s+\(kybernos-(?:plugins|server|website)\)$/, '')
        }
        if (agents.some(n => n.children.length || n.interrupted)) return null
        const stages = Array.isArray(def?.stages) ? def.stages : []
        let steps = stages.filter(s => Array.isArray(s.roles)).map(stage => ({ stage,
          members: agents.filter(n => stage.roles.includes(roleOf(n)) || stage.roles.includes(n.role)) })).filter(s => s.members.length)
        if (!steps.length || agents.some(n => !steps.some(s => s.members.includes(n)))) {
          // Parallel members, with no wire implying an unobserved dependency.
          steps = agents.map(n => ({ stage: { id: n.id }, members: [n] }))
        }
        return h('div', { className: 'eq-track' }, steps.map(({ stage, members }, i) => {
          const connected = i > 0 && stage.inputs?.includes(steps[i - 1].stage.id)
          const back = i > 0 && stage.loopBack === steps[i - 1].stage.id
          return h('div', { className: 'eq-stage', key: stage.id, 'data-linked': connected, 'data-back': back, 'data-live': members.some(n => n.running) },
            members.map(n => h('button', { key: n.id, type: 'button', className: 'eq-step-v4', title: stage.id + ' · ' + n.role + ' · ' + n.status,
              disabled: n.statusKey === 'external', 'data-state': n.statusKey, onClick: () => openAgent(n) },
            h('span', { className: 'eq-role' }, badges(n), h('span', null, roleOf(n))), modelLine(n, true))))
        }))
      }
      const drawTeamCard = entry => {
        const { key, live } = entry
        const op = entry.running ? !collapsed.has('tm:' + key) : ot.has(key)
        const onToggle = () => entry.running ? tg('tm:' + key) : tt(key)
        const tone = teamTone(entry.id)
        const right = entry.running ? rr(entry.elapsedMs) : rt(entry.interrupted ? tag(entry.interrupted + ' ' + w('interrupted', 'interrompu'), 'warn')
          : live.error ? tag(w('Error', 'Erreur'), 'danger') : live.done === live.total ? chronoPill(entry.elapsedMs, false) : tag(w('Idle', 'En attente')))
        const tile = h('span', { className: 'eq-tl', 'data-tone': tone, 'aria-hidden': 'true' }, teamSvg(tone))
        const head = row(key + ':h', fold(key, op, entry.name, onToggle), tile, lab(entry.name, null, onToggle, live), right)
        const inner = [head]
        if (op) {
          const list = listViews.has(key)
          const current = live.agents.find(n => n.running)
          const activity = current?.role.replace(/\s+\(kybernos-(?:plugins|server|website)\)$/, '')
          const diagram = !list && pipeline(live.agents, kbAgentTeamsNow.find(k => k.id === entry.id))
          inner.push(h('div', { key: key + ':k', className: list ? 'eq-kd eq-kd-tm' : 'eq-flow' }, list ? drawLevel(live.agents, 'member') : diagram || drawFlow(live.agents)))
          inner.push(h('div', { key: key + ':view', className: 'eq-view' },
            h('span', { className: 'eq-mu', title: current?.role }, current ? activity : live.done + '/' + live.total),
            h('button', { type: 'button', className: 'eq-switch', onClick: () => tog(setListViews)(key) }, list ? w('Flow', 'Flux') : w('List', 'Liste'))))
        }
        return h('div', { key, className: entry.running ? 'eq-lv eq-tm' : 'eq-tm' }, inner)
      }
      if (teamsOnly) {
        const { teams } = partitions
        const cards = []
        for (const lt of teams) cards.push(drawTeamCard({ key: lt.key, id: lt.kyber, name: lt.kyber, running: lt.running, interrupted: lt.interrupted, elapsedMs: elOf(lt), live: lt }))
        return h('div', { ref: panelRef, className: 'kbcm-sec', 'data-kb': 'session-teams' }, h('div', { className: 'eq-root' }, cards))
      }
      const { runSubs, doneSubs, orphans, errorSubs, inactiveSubs } = subGroups
      const parts = []
      for (const n of runSubs) parts.push(...drawPin(n))
      if (orphans.length) {
        parts.push(h('div', { key: 'il', className: 'eq-sl', 'data-kb': 'subagents-interrupted' }, w('Interrupted', 'Interrompus')))
        for (const n of orphans) parts.push(...drawAgent(n, 'flat'))
      }
      if (inactiveSubs.length) {
        parts.push(h('div', { key: 'ol', className: 'eq-sl', 'data-kb': 'subagents-inactive' }, w('Inactive', 'Inactifs')))
        for (const n of inactiveSubs) parts.push(...(n.kind === 'team' ? drawDoneGroup(n) : drawAgent(n, 'comp')))
      }
      if (errorSubs.length) {
        parts.push(h('button', { key: 'et', type: 'button', className: 'eq-ct', 'data-kb': 'subagents-errors', 'aria-expanded': eo, onClick: () => setEo(!eo) }, h('span', { key: 'i', className: 'eq-fl' }, Icon(eo ? 'chevronDown' : 'chevronRight', 12)), h('span', { key: 'l' }, w('Errors', 'Erreurs')), h('span', { key: 'c', className: 'eq-mu' }, String(subGroups.errorCount))))
        if (eo) parts.push(h('div', { key: 'el', className: 'eq-comp-list' }, errorSubs.flatMap((n) => (n.kind === 'team' ? drawDoneGroup(n) : drawAgent(n, 'comp')))))
      }
      if (doneSubs.length) {
        parts.push(h('button', { key: 'ct', type: 'button', className: 'eq-ct', 'aria-expanded': co, onClick: () => setCo(!co) }, h('span', { key: 'i', className: 'eq-fl' }, Icon(co ? 'chevronDown' : 'chevronRight', 12)), h('span', { key: 'l' }, w('Completed', 'Terminés')), h('span', { key: 'c', className: 'eq-mu' }, String(subGroups.doneCount || doneSubs.length))))
        if (co) parts.push(h('div', { key: 'cl', className: 'eq-comp-list' }, doneSubs.flatMap((n) => (n.kind === 'team' ? drawDoneGroup(n) : drawAgent(n, 'comp')))))
      }
      return h('div', { ref: panelRef, className: 'kbcm-sec', 'data-kb': 'equipe' }, h('div', { className: 'eq-root' }, parts))
    }
    ctx.effect(() => slots.inject('conversation.session.panel.section', () => slots.register(
      { name: 'conversation.session.panel.section', id: 'kybernos-equipe', order: 15, label: () => kbe('Subagents', 'Sous-agents') }, KbEquipe)),
    'kybers: Subagents section of the Session panel (order 15)')
    ctx.effect(() => slots.inject('conversation.session.panel.section', () => slots.register(
      { name: 'conversation.session.panel.section', id: 'kybernos-session-teams', order: 16, label: () => kbe('Teams', 'Équipes') },
      (props) => h(KbEquipe, { ...props, teamsOnly: true, key: props.sessionId }))),
      'kybers: Teams section of the Session panel (order 16)')
    try {
      ctx.inject(['slots', 'contextMenus'], (scope) => {
        const menus = scope.contextMenus
        if (menus === null || menus === undefined || typeof menus.register !== 'function') return
        scope.effect(() => {
          const icons = new Map()
          // one keyed icon per entry (the shared menu looks an icon up by its key); an entry another bundle adds later gets its icon when it arrives
          const syncIcons = () => {
            for (const t of kbChatToolsApi.list()) {
              const key = KB_NATIVE_ICON_PREFIX + t.id
              if (icons.has(key)) continue
              try { icons.set(key, scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key }, KbNativeToolIcon))) } catch (e) { /* the row shows without its icon */ }
            }
          }
          syncIcons()
          const unsub = kbChatToolsApi.subscribe(syncIcons)
          let off = null
          try {
            off = menus.register({
              id: 'kybernos.chat-tools', target: 'sessionHeader', order: 200,
              resolve: ({ sessionId }) => kbChatToolsNativeActions(kbChatToolsApi.list(), { sessionId, title: kbHeaderTitle() }, kbChatToolRun),
            })
            kbNativeMenuSet(true)
          } catch (e) { /* refused (a duplicate id): the « + » button stays */ }
          return () => {
            kbNativeMenuSet(false)
            unsub()
            if (off !== null) { try { off() } catch (e) { /* gone */ } }
            for (const d of icons.values()) { try { if (typeof d === 'function') d() } catch (e) { /* gone */ } }
            icons.clear()
          }
        }, 'kybers: chat tools in the native « More actions » menu')
      })
    } catch (e) { /* an engine without the menu service: the « + » button keeps its place */ }
    ctx.effect(() => styles.insert(`
/* ── Outils du chat : le bouton « + » de l'en-tête et son menu (maquette du 22/10, variante B)
   Le bouton garde le gabarit 30 px de l'ancienne pastille « ID » ; le menu est ancré à DROITE (le bouton est le dernier de la rangée : un menu ancré à gauche débordait de la fenêtre).
   La confirmation (toast) est la même qu'avant, en bas de la fenêtre. */
.kbct-root{position:relative;display:flex;align-items:center}
.kbct-root.kbct-native{display:none}
.kbci-btn{display:flex;align-items:center;justify-content:center;width:30px;height:30px;box-sizing:border-box;padding:0;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbci-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbci-btn.on{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-brand-primary)}
.kbci-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbct-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:60;min-width:236px;padding:6px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-layer-2));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.35))}
.kbct-item{display:flex;align-items:center;gap:10px;width:100%;height:34px;box-sizing:border-box;padding:0 10px;border:0;border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13.5px;text-align:start;white-space:nowrap;cursor:pointer}
.kbct-item:hover,.kbct-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover);outline:none}
.kbct-item svg{flex:none;color:var(--dsw-alias-label-secondary)}
.kbct-l,.kbct-hint{font-style:normal}
.kbct-hint{margin-inline-start:auto;padding-inline-start:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbci-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:10px;max-width:min(560px,calc(100vw - 32px));padding:10px 16px;border-radius:10px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground,#0f1115);box-shadow:0 8px 24px rgba(0,0,0,.4);font-size:13.5px;font-weight:500;overflow-wrap:anywhere}
.kbci-toast[data-tone="err"]{background:var(--dsw-alias-state-error-primary,#c0392b);color:#fff}
.kbcm-sec{padding:2px 8px 4px 6px}
.kbcm-empty{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.45}
.kbcm-grid{display:flex;flex-direction:column;gap:0;margin:0;font-size:12.5px;font-variant-numeric:tabular-nums}
.kbcm-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;min-height:24px}
.kbcm-grid dt{color:var(--dsw-alias-label-secondary);margin:0;flex:none}
.kbcm-grid dd{color:var(--dsw-alias-label-primary);font-weight:550;margin:0;text-align:right;min-width:0;overflow-wrap:anywhere}
.kbcm-why{border:0;background:none;padding:2px 0;margin:0;font:inherit;font-weight:550;color:inherit;text-align:right;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px;text-decoration-color:var(--dsw-alias-label-tertiary)}
.kbcm-why:hover,.kbcm-why:focus-visible{color:var(--accent,var(--dsw-alias-label-primary))}
.kbcm-chev{color:var(--dsw-alias-label-secondary)}
.eq-why{flex:none;border:0;background:none;padding:2px 4px;margin:0;font:inherit;font-size:11.5px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;border-radius:6px}
.eq-why:hover,.eq-why:focus-visible{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-fill-l2,rgba(127,127,127,.12))}
.kbcm-line{display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px}
.kbcm-line>.kbcm-sum{display:inline-flex;align-items:center;gap:6px;flex:1 1 90px;min-width:0;min-height:28px;padding:2px 6px;border:0;border-radius:8px;background:none;color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:550;text-align:start;cursor:pointer}
.kbcm-sum:hover,.kbcm-sum[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover)}
.kbcm-sum>svg{flex:none;color:var(--dsw-alias-label-secondary)}
.kbcm-sum>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbcm-line>[data-kb="usage-metrics"]{flex:0 1 auto;margin-inline-start:auto}
.kbcm-line>[data-kb="usage-metrics"]:has([aria-expanded="true"]){flex:1 0 100%}
.kbcm-line>[data-kb="usage-metrics"]:not(:has([aria-expanded="true"])) dt{display:none}
.kbhov .kbcm-grid{min-width:210px}
.eq-why>svg{display:none}
@media(hover:hover){.eq-rw{position:relative}.eq-why{position:absolute;inset-inline-end:6px;top:50%;transform:translateY(-50%);z-index:1;opacity:0;pointer-events:none;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base));padding:4px 8px}.eq-rw:hover>.eq-why,.eq-why:focus-visible{opacity:1;pointer-events:auto}.eq-rw:has(>.eq-rt [data-kb]):hover>.eq-why{inset-inline-end:auto;position:static;transform:none}}
@media(hover:none){.eq-why{display:inline-grid;place-items:center;width:28px;padding:0}.eq-why>span{display:none}.eq-why>svg{display:block}}
@media(pointer:coarse){.kbcm-why,.eq-why{min-height:32px}}
[data-session-panel] > [data-session-panel-section] > div:has(>h2 [data-section-collapse]){min-height:32px;gap:5px;--section-fold-opacity:1}
[data-session-panel] [data-section-collapse]>span{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600}
[data-session-panel] [data-session-panel-grip]{order:-1;position:relative;inset:auto;width:18px;height:28px;flex:none;margin-inline-start:-4px;opacity:calc(.58 * var(--section-grip-opacity))}
[data-session-panel] [data-section-fold-icon]{order:2;margin-inline-start:auto;opacity:1;color:var(--dsw-alias-label-secondary)}
[data-session-panel-section="environment"] [data-session-panel-row]{font-size:12.5px;min-height:28px}
[data-session-panel-section="environment"] [data-row-part="icon"]{color:var(--dsw-alias-label-secondary)}
@media(pointer:coarse){[data-session-panel] > [data-session-panel-section] > div:has(>h2 [data-section-collapse]){min-height:40px}.kbcm-row{min-height:27px}}
.kbeq-glyph{flex:none;width:13px;text-align:center;font-size:11px;line-height:1}
.kbeq-glyph[data-st="done"]{color:var(--ok)}
.kbeq-glyph[data-st="running"]{color:var(--b)}
.kbeq-glyph[data-st="interrupted"]{color:var(--dsw-alias-state-warn-primary,#b26b00)}
.kbeq-glyph[data-st="error"]{color:var(--dsw-alias-state-error-primary,#c0392b)}
.kbeq-glyph[data-st="idle"],.kbeq-glyph[data-st="external"]{color:var(--t)}
/* Panel v3 rules live in model-seat.css (keeps client.js under 4 MB); keep the native-hide seam here. */
[data-session-panel]:has([data-session-panel-section="kybernos-equipe"] [data-kb="equipe"]) > [data-session-panel-section="subagents"],
[data-session-panel]:has([data-session-panel-section="kybernos-session-teams"] [data-kb="session-teams"]) > [data-session-panel-section="subagents"]{display:none!important}
/* Declutter composer footer (keep interactive cards). */
[data-slot="conversation.composer.dock"] [data-kb="status-pill"],
[data-slot="conversation.composer.dock"] [data-kb="changes-chip"],
[data-slot="conversation.composer.dock"] > :where(:not([data-slot-item])):not([data-kb="connector-ask"]):not([data-kb="limit-strip"]):not([data-kb="space-cue"]):not([data-kb="vault-pay"]),
[data-slot="conversation.composer.dock"] > :where([data-slot-item]) > :not([data-kb="connector-ask"]):not([data-kb="limit-strip"]):not([data-kb="space-cue"]):not([data-kb="vault-pay"]){display:none!important}
`), 'kybers: styles of the chat tools menu')
    // ── Chat header: one toggle folds the extras, pin and rename live next to the title ──
    // Folded (the default): the title, pin, rename and the toggle. Unfolded: the header as DSH draws
    // it (tags, call, Journal / Trajectory tabs, status line). The state is kept per browser. Hiding
    // is CSS keyed on the [data-slot] hooks and only applies while a toggle is mounted, so a page
    // without the header can never be left with hidden controls and no way back.
    const KB_FOLD_KEY = 'kybernos.chat-tools'
    const kbFold = { open: false, mounted: 0, listeners: new Set() }
    try { kbFold.open = window.localStorage.getItem(KB_FOLD_KEY) === 'open' } catch (e) { /* storage blocked: stays folded */ }
    const kbFoldApply = () => {
      try {
        const root = document.documentElement
        if (kbFold.mounted > 0 && kbFold.open !== true) root.setAttribute('data-kb-chat-fold', '1')
        else root.removeAttribute('data-kb-chat-fold')
      } catch (e) { /* no DOM */ }
    }
    const kbFoldSet = (open) => {
      kbFold.open = open === true
      try { window.localStorage.setItem(KB_FOLD_KEY, kbFold.open === true ? 'open' : 'closed') } catch (e) { /* storage blocked */ }
      kbFoldApply()
      for (const fn of [...kbFold.listeners]) { try { fn() } catch (e) { /* one failing subscriber does not stop the others */ } }
    }
    const kbFoldBare = (id) => String(id).replace(/^session-/, '')
    // Back to the Chat tab (the first of the header's tablist) before the tab row is hidden. Read from DSH's own roles, never from a hashed class: on 0.2.1-rc.2 the
    // tablist IS the `tabs` row, on rc.3 it sits inside that row beside the « More » button, and its tabs are `role="tab"` with `aria-selected` on both.
    const kbLeaveToChatTab = (head) => {
      const tabs = head !== null && head !== undefined ? head.querySelectorAll('[role="tablist"] > [role="tab"]') : []
      if (tabs.length > 0 && tabs[0].getAttribute('aria-selected') !== 'true') tabs[0].click()
    }
    // ── The same three actions as the first rows of DSH's « More actions » menu (mock-up of 2026-11-26, « Web: cleaner chat header ») ──
    // With the engine's menu service nothing is left beside the title: the buttons stay in the page, not drawn (the phone layer presses them, kybernos-mobile `foldButton`), and the rename window still
    // opens under the title. An engine without the service keeps the buttons.
    const kbFoldActions = new Map() // bare session id -> the actions of the header that is mounted
    const kbFoldMenu = { on: false }
    const kbFoldMenuSet = (on) => {
      if (kbFoldMenu.on === on) return
      kbFoldMenu.on = on
      for (const fn of [...kbFold.listeners]) { try { fn() } catch (e) { /* one failing subscriber does not stop the others */ } }
    }
    // <chat-fold-native:begin> the rows (pure: test-chat-fold.mjs plays this block on its own)
    const KB_FOLD_ICON_PREFIX = 'kybernos.chat-fold.'
    /** Pin, Rename, Copy chat ID and, on a wide screen only (folding is a wide-screen rule), Show chat tools. No mounted header: no row. */
    const kbFoldNativeRows = (a, wide, t) => {
      if (a === undefined || a === null) return []
      const row = (id, label, run) => ({ id, label, icon: { key: KB_FOLD_ICON_PREFIX + id }, run: () => { run() } })
      const out = [row('pin', t(a.pinned() === true ? 'kbfold.unpin' : 'kbfold.pin'), a.pin), row('rename', t('kbfold.rename'), a.rename)]
      if (typeof a.archive === 'function') out.push(row('archive', t('kbfold.archive'), a.archive))
      if (typeof a.copyId === 'function') out.push(row('copy-id', t('kbfold.copyid'), a.copyId))
      if (wide === true) out.push(row('toggle', t(a.open() === true ? 'kbfold.hide' : 'kbfold.show'), a.toggle))
      return out
    }
    // <chat-fold-native:end>
    const kbFoldPinIcon = (size) => h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      KB_PINS_GLYPHS.pin.stroke.map((d, i) => h('path', { key: 's' + i, d, stroke: 'currentColor', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' })),
      KB_PINS_GLYPHS.pin.fill.map((d, i) => h('path', { key: 'f' + i, d, fill: 'currentColor' })))
    // Some engines list « Copy Session ID » far down the same menu: that row goes while ours, among the first rows, is there (one door, not two).
    const KbCopyIdIcon = () => {
      const ref = React.useRef(null)
      React.useLayoutEffect(() => {
        const menu = ref.current !== null ? ref.current.closest('[role="menu"]') : null
        if (menu === null) return
        for (const row of menu.querySelectorAll('[role="menuitem"]')) if (/^(Copy Session ID|Copier l.(ID|identifiant) de (la )?session)$/i.test(row.textContent.trim())) row.style.display = 'none'
      }, [])
      return h('span', { ref, style: { display: 'contents' } }, Icon('copy', 18))
    }
    const KbFoldMenuIcon = (props) => {
      const key = props !== undefined && props !== null && props.icon !== undefined && props.icon !== null && typeof props.icon.key === 'string' ? props.icon.key : ''
      if (key === KB_FOLD_ICON_PREFIX + 'pin') return kbFoldPinIcon(18)
      if (key === KB_FOLD_ICON_PREFIX + 'rename') return Icon('pencil', 18)
      if (key === KB_FOLD_ICON_PREFIX + 'copy-id') return h(KbCopyIdIcon)
      if (key === KB_FOLD_ICON_PREFIX + 'archive') return h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, KB_PINS_GLYPHS.archive.stroke.map((d, i) => h('path', { key: i, d })))
      // the mark the line under the three rows is drawn from (style below)
      return h('span', { 'data-kb': 'fold-last', style: { display: 'contents' } }, Icon('cardLines', 18))
    }
    const KbChatFold = (props) => {
      const sessionId = (props !== undefined && props !== null && typeof props.sessionId === 'string') ? props.sessionId : ''
      const tickPair = React.useState(0)
      const setTick = tickPair[1]
      const renamePair = React.useState(false)
      const renaming = renamePair[0]
      const setRenaming = renamePair[1]
      const draftPair = React.useState('')
      const draft = draftPair[0]
      const setDraft = draftPair[1]
      const failPair = React.useState(false)
      const failed = failPair[0]
      const setFailed = failPair[1]
      const racine = React.useRef(null)
      const seat = React.useRef(null)
      const field = React.useRef(null)

      React.useEffect(() => {
        const tick = () => setTick((n) => n + 1)
        kbFold.listeners.add(tick)
        kbPinsListeners.add(tick)
        kbFold.mounted += 1
        kbFoldApply()
        return () => {
          kbFold.listeners.delete(tick)
          kbPinsListeners.delete(tick)
          kbFold.mounted = Math.max(0, kbFold.mounted - 1)
          kbFoldApply()
        }
      }, [])

      React.useEffect(() => {
        if (renaming !== true) return undefined
        const dehors = (e) => {
          const r = field.current
          if (r !== null && r !== undefined && e !== null && e !== undefined && r.contains(e.target) === true) return
          // Leaving the field keeps what was typed, as in any title edited in place; Escape drops it.
          if (live.current !== null) live.current.save()
        }
        const touche = (e) => { if (e !== null && e !== undefined && e.key === 'Escape') setRenaming(false) }
        document.addEventListener('pointerdown', dehors, true)
        document.addEventListener('keydown', touche)
        return () => {
          document.removeEventListener('pointerdown', dehors, true)
          document.removeEventListener('keydown', touche)
        }
      }, [renaming])

      // What the menu rows do, always on the latest render.
      const live = React.useRef(null)
      React.useEffect(() => {
        if (sessionId === '') return undefined
        const key = kbFoldBare(sessionId)
        const actions = {
          pinned: () => live.current !== null && live.current.pinned === true,
          open: () => kbFold.open === true,
          pin: () => { if (live.current !== null) live.current.pin() },
          // after the menu has closed and given the focus back, so the field keeps it
          rename: () => { setTimeout(() => { if (live.current !== null) live.current.rename() }, 120) },
          archive: () => { kbPinsArchive(sessionId) },
          copyId: () => { const ok = kbChatCopy(sessionId) === true; kbChatToast(ok ? kbe('Chat ID copied', 'ID du chat copié') : sessionId, ok ? 'ok' : 'err', ok ? 3000 : 8000) },
          toggle: () => { if (live.current !== null) live.current.toggle() },
        }
        kbFoldActions.set(key, actions)
        return () => { if (kbFoldActions.get(key) === actions) kbFoldActions.delete(key) }
      }, [sessionId])

      // The title itself is the way in: a click (Enter from the keyboard) turns it into a field, at its own place.
      React.useEffect(() => {
        const head = racine.current !== null ? racine.current.closest('[data-slot="conversation.session.header"]') : null
        const crumb = head !== null ? head.querySelector('[class*="crumbCurrent"]') : null
        if (crumb === null) return undefined
        const go = () => { if (live.current !== null) live.current.rename() }
        const key = (e) => { if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); go() } }
        crumb.dataset.kbTitle = '1'
        crumb.title = kbt('kbfold.rename')
        const seat = crumb.parentElement
        crumb.addEventListener('click', go)
        seat.addEventListener('keydown', key)
        return () => { crumb.removeEventListener('click', go); seat.removeEventListener('keydown', key) }
      })

      if (sessionId === '') return null
      const open = kbFold.open === true
      const pinned = kbPinsState.sessions.some((x) => kbFoldBare(x) === kbFoldBare(sessionId))
      const titleOf = () => {
        const byId = kbPinsSnapshots().byId
        const s = byId[sessionId] || byId[kbFoldBare(sessionId)] || byId['session-' + kbFoldBare(sessionId)]
        if (s !== undefined && s !== null && typeof s.displayTitle === 'string' && s.displayTitle !== '' && s.displayTitle !== s.id) return s.displayTitle
        try {
          const head = racine.current.closest('[data-slot="conversation.session.header"]')
          const crumb = head.querySelector('[class*="crumbCurrent"]')
          return crumb !== null ? crumb.textContent.trim() : ''
        } catch (e) { return '' }
      }
      const startRename = () => { seat.current = seatOf(); setDraft(titleOf()); setFailed(false); setRenaming(true)
        // the header may still be sliding in when the menu asks
        setTimeout(() => { seat.current = seatOf(); setTick((n) => n + 1) }, 320)
      }
      const saveRename = () => {
        const value = draft.trim()
        if (value === '' || value === titleOf()) { setRenaming(false); return }
        kbPinsRenameCall(sessionId, value).then(() => { setRenaming(false); kbPinsEmit() }, () => setFailed(true))
      }
      // Folding hides the Journal / Trajectory tabs: leave those views first, or the chat would
      // be stuck on a view with no tab to leave it by.
      const fold = () => {
        try {
          kbLeaveToChatTab(racine.current !== null ? racine.current.closest('[data-slot="conversation.session.header"]') : null)
        } catch (e) { /* the tabs are DSH's: best effort */ }
        kbFoldSet(false)
      }
      const seatOf = () => {
        try {
          const crumb = racine.current.closest('[data-slot="conversation.session.header"]').querySelector('[class*="crumbCurrent"]')
          const r = crumb.getBoundingClientRect()
          if (r.width < 1) return null
          const room = Math.max(220, Math.min(760, (racine.current.closest('header') || document.body).getBoundingClientRect().right - r.left - 120))
          return { left: r.left - 8, top: Math.max(8, r.top + r.height / 2 - 17), width: Math.min(room, Math.max(260, r.width + 24)), font: window.getComputedStyle(crumb).font }
        } catch (e) { return null }
      }
      const glyph = KB_PINS_GLYPHS.pin
      const pinLabel = kbt(pinned === true ? 'kbfold.unpin' : 'kbfold.pin')
      const toggleLabel = kbt(open === true ? 'kbfold.hide' : 'kbfold.show')
      const togglePin = () => { kbPinsToggle('session', sessionId, pinned !== true) }
      const toggle = () => { if (open === true) fold(); else kbFoldSet(true) }
      live.current = { pinned, pin: togglePin, rename: startRename, save: saveRename, toggle }
      return h('div', { className: 'kbfold-root' + (kbFoldMenu.on === true ? ' kbfold-native' : ''), ref: racine, 'data-kb': 'chat-fold' },
        h('button', {
          type: 'button',
          className: 'kbfold-btn' + (pinned === true ? ' on' : ''),
          'data-act': 'pin',
          'aria-pressed': pinned === true,
          'aria-label': pinLabel,
          title: pinLabel,
          onClick: togglePin,
        }, h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
          glyph.stroke.map((d, i) => h('path', { key: 's' + i, d, stroke: 'currentColor', strokeWidth: 1, strokeLinecap: 'round', strokeLinejoin: 'round', fill: pinned === true ? 'currentColor' : 'none' })),
          glyph.fill.map((d, i) => h('path', { key: 'f' + i, d, fill: 'currentColor' })))),
        h('button', {
          type: 'button',
          className: 'kbfold-btn' + (renaming === true ? ' on' : ''),
          'data-act': 'rename',
          'aria-haspopup': 'dialog',
          'aria-expanded': renaming === true,
          'aria-label': kbt('kbfold.rename'),
          title: kbt('kbfold.rename'),
          onClick: () => { if (renaming === true) setRenaming(false); else startRename() },
        }, Icon('pencil', 15)),
        h('button', {
          type: 'button',
          className: 'kbfold-btn' + (open === true ? ' on' : ''),
          'data-act': 'toggle',
          'aria-pressed': open === true,
          'aria-label': toggleLabel,
          title: toggleLabel,
          onClick: toggle,
        }, Icon('cardLines', 17)),
        renaming === true
          ? kbPortalDe(h('form', {
            ref: field,
            className: 'kbfold-pop kbfold-place',
            'data-kb': 'chat-title-edit',
            style: seat.current !== null ? { left: seat.current.left, top: seat.current.top, width: seat.current.width, '--kbfold-font': seat.current.font } : { left: 16, top: 12, width: 320 },
            onSubmit: (e) => { e.preventDefault(); saveRename() },
          },
          h('input', {
            type: 'text',
            className: 'kbfold-input',
            value: draft,
            maxLength: 200,
            autoFocus: true,
            onFocus: (e) => { e.target.select() },
            'aria-label': kbt('kbfold.rename'),
            onChange: (e) => { setDraft(e.target.value); setFailed(false) },
          }),
          failed === true ? h('span', { className: 'kbfold-err', role: 'alert' }, kbt('kbfold.err')) : null))
          : null)
    }
    ctx.effect(() => slots.inject('conversation.session.header.actions', () => slots.register(
      { name: 'conversation.session.header.actions', id: 'kybernos-chat-fold', order: 1 }, KbChatFold)),
    'kybers: chat header toggle, pin and rename')
    try {
      ctx.inject(['slots', 'contextMenus'], (scope) => {
        const menus = scope.contextMenus
        if (menus === null || menus === undefined || typeof menus.register !== 'function') return
        scope.effect(() => {
          const icons = []
          for (const id of ['pin', 'rename', 'archive', 'copy-id', 'toggle']) {
            const key = KB_FOLD_ICON_PREFIX + id
            try { icons.push(scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key }, KbFoldMenuIcon))) } catch (e) { /* the row shows without its icon */ }
          }
          let off = null
          try {
            // order 10: above DSH's own rows (its export starts at 100)
            off = menus.register({
              id: 'kybernos.chat-fold', target: 'sessionHeader', order: 10,
              resolve: ({ sessionId }) => kbFoldNativeRows(kbFoldActions.get(kbFoldBare(sessionId)), typeof window.matchMedia !== 'function' || window.matchMedia('(min-width:701px)').matches === true, kbt),
            })
            kbFoldMenuSet(true)
          } catch (e) { /* refused (a duplicate id): the buttons stay beside the title */ }
          return () => {
            kbFoldMenuSet(false)
            if (off !== null) { try { off() } catch (e) { /* gone */ } }
            for (const d of icons) { try { if (typeof d === 'function') d() } catch (e) { /* gone */ } }
          }
        }, 'kybers: pin, rename and chat tools in the native « More actions » menu')
      })
    } catch (e) { /* an engine without the menu service: the buttons stay beside the title */ }
    ctx.effect(() => styles.insert(`
/* ── Chat header toggle (mockup variant A)
   The three buttons sit first in the actions row, right after the title. Hiding
   keys on [data-slot] hooks, never on hashed class names, and only on wide
   screens: the phone layout parks the actions itself (kybernos-mobile). */
.kbfold-root{position:relative;display:flex;align-items:center;gap:2px;order:-1}
.kbfold-btn{display:flex;align-items:center;justify-content:center;width:28px;height:28px;box-sizing:border-box;padding:0;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbfold-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbfold-btn.on{color:var(--dsw-alias-brand-primary)}
.kbfold-btn[data-act="toggle"].on{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l2)}
.kbfold-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbfold-pop{position:absolute;top:calc(100% + 8px);left:0;z-index:60;display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:340px;max-width:80vw;padding:10px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.45))}
.kbfold-input{flex:1 1 160px;min-width:0;height:34px;box-sizing:border-box;padding:0 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:9px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit}
.kbfold-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.kbfold-err{flex:1 0 100%;font-size:12.5px;color:var(--dsw-alias-state-error-primary,#E5484D)}
/* DSH 0.2.2-rc.5 draws the title cluster with overflow:clip AND a fade mask (mask-image), and both cut off whatever hangs below the title
   row: the three popovers of this header (rename, chat tools « + », teams) opened and nobody saw them (measured on the real DSH, 2026-11-18).
   While one of them is open the cluster gives up its vertical clip and its fade; the horizontal clip stays, so a long title is still cut. */
.kbfold-place{position:fixed;padding:0;border:0;background:none;box-shadow:none;max-width:calc(100vw - 24px);z-index:1100}
.kbfold-place .kbfold-input{flex:1 1 100%;padding:0 7px;border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-base);font:var(--kbfold-font,inherit)}
body:has(>.kbfold-place) [data-kb-title]{visibility:hidden}
.kbfold-place .kbfold-err{padding:4px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base))}
/* The title of the chat shows whole; it is cut only where the header really ends. */
[data-slot="conversation.session.header"] [data-kb-title]{max-width:none!important;cursor:text;border-radius:6px}
[data-slot="conversation.session.header"] [data-kb-title]:hover{background:var(--dsw-alias-interactive-bg-hover)}
[class*="_titleCluster"]:has(.kbfold-pop,.kbct-menu,.kbtg-pop){overflow-y:visible!important;-webkit-mask-image:none!important;mask-image:none!important}
@media (min-width:701px){
  /* Items of a list slot: direct children up to DSH 0.2.3-alpha.2, children of a « data-slot-item » wrapper from alpha.3. Both are named; :where keeps the weight. */
  html[data-kb-chat-fold="1"] [data-slot="conversation.session.header.actions"] > :where(:not([data-slot-item])):not(.kbfold-root):not(:has([data-act="hangup-header"])),
  html[data-kb-chat-fold="1"] [data-slot="conversation.session.header.actions"] > :where([data-slot-item]) > :not(.kbfold-root):not(:has([data-act="hangup-header"])){display:none!important}
  html[data-kb-chat-fold="1"] [data-slot="conversation.session.header"] > [class*="tabs"]{display:none!important}
  /* The header is a grid of two rows (the title, the tabs) at least 76 px high: with the tabs gone the title row used to stretch over both and the title slid down. It stays
     where it was (top row, its own height): folding no longer moves the title, nor the chat under it. */
  html[data-kb-chat-fold="1"] [data-slot="conversation.session.header"] > [class*="titleRow"]{align-self:start}
  /* Under the composer, a folded chat keeps what waits for the person: the question of a connected app in a chat set to never ask (kybernos-cloud, connector-ask: a call is
     waiting for their tap) and the warning of a plan window nearly or fully used (kybernos-usage, limit-strip). The two gauges are in the Chat metrics of the Session panel since
     2026-12-11, folded or not. The rest, « files to save » included, comes back with « Show chat tools ». */
  html[data-kb-chat-fold="1"] [data-slot="conversation.composer.dock"] > :where(:not([data-slot-item])):not([data-kb="connector-ask"]):not([data-kb="limit-strip"]),
  html[data-kb-chat-fold="1"] [data-slot="conversation.composer.dock"] > :where([data-slot-item]) > :not([data-kb="connector-ask"]):not([data-kb="limit-strip"]){display:none!important}
}
/* The actions are rows of « … »: no button beside the title. The root keeps the row's height, so the rename window opens under the title. */
@media (min-width:701px){
  .kbfold-root.kbfold-native{align-self:stretch}
  .kbfold-root.kbfold-native > .kbfold-btn{display:none}
}
/* A line under the third row, as the menu draws its own: a contribution can only ask for one above its rows. */
[role="menu"] [role="menuitem"]:has([data-kb="fold-last"]){position:relative;margin-bottom:6.5px}
[role="menu"] [role="menuitem"]:has([data-kb="fold-last"])::after{content:"";position:absolute;inset-inline:8px;bottom:-3.5px;border-top:.5px solid var(--dsw-alias-border-l2)}
@media (max-width:700px){.kbfold-root{display:none}}
/* Two of the engine's own rows are for whoever debugs it (the raw log, the second of its export's two, and the session's ID): in this menu they are drawn in the Creator mode only. */
html:not([data-kb-mode-pref="creator"]) [role="menu"]:has([data-kb="fold-last"]) :has(>[role="menuitem"] [data-plugin="@deepseek-ai/dsh-session-log-export"])+:has(>[role="menuitem"] [data-plugin="@deepseek-ai/dsh-session-log-export"]),
html:not([data-kb-mode-pref="creator"]) [role="menu"]:has([data-kb="fold-last"]) :has(>[role="menuitem"] [data-plugin="@deepseek-ai/dsh-client-ui-workspace"]){display:none}
`), 'kybers: styles chat header toggle')
    // ── Chip « Équipes » : popover S1 de la maquette Crew v2 (plan WP1)
    // Source : GET /kybernos/calls (dérivation pure du journal, côté host).
    // WP5 : fraîcheur par le push natif (projection kybernos.calls, wire
    // client) avec repli polling 3 s — la note D5 est close. Une session sans
    // équipe affiche une pastille muette : jamais d'équipe inventée.
    const KbTeamsGlyph = (size) => h('span', { className: 'kbtg-glyph', 'aria-hidden': 'true' },
      h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'currentColor' },
        h('rect', { x: '1.5', y: '1.5', width: '5.5', height: '5.5', rx: '1.4' }),
        h('rect', { x: '9', y: '1.5', width: '5.5', height: '5.5', rx: '1.4' }),
        h('rect', { x: '1.5', y: '9', width: '5.5', height: '5.5', rx: '1.4' }),
        h('circle', { cx: '11.75', cy: '11.75', r: '2.9' })))
    const KbTeamsGate = (props) => {
      const sessionId = props !== undefined && props !== null && typeof props.sessionId === 'string' ? props.sessionId : ''
      const openPair = React.useState(false)
      const open = openPair[0]
      const setOpen = openPair[1]
      const dataPair = React.useState(null)
      const data = dataPair[0]
      const setData = dataPair[1]
      const racine = React.useRef(null)
      // Un seul état dérivé : la vue est une fonction pure de `data`.
      const crews = data !== null && Array.isArray(data.crews) === true ? data.crews : []
      const calls = data !== null && Array.isArray(data.calls) === true ? data.calls : []
      const callsOf = (crewId) => calls.filter((c) => c.team === crewId)
      const gateCalls = calls.filter((c) => c.hitl !== null && c.hitl !== undefined && c.hitl.wait === true)
      const connectors = {}
      for (const c of calls) {
        const nodes = Array.isArray(c.nodes) === true ? c.nodes : []
        for (const n of nodes) {
          if (n !== null && n !== undefined && n.type === 'connector' && typeof n.label === 'string' && n.label.length > 0) connectors[n.label] = (connectors[n.label] === undefined ? 0 : connectors[n.label]) + 1
        }
      }
      const connNames = Object.keys(connectors).sort()
      React.useEffect(() => {
        if (sessionId === '') return undefined
        let dead = false
        const refresh = () => {
          host.call('kybers/calls', { sessionId: sessionId }).then((res) => {
            if (dead === true || res === null || res === undefined || res.ok !== true) return
            setData(res)
          }, () => { /* route absente : la pastille reste muette */ })
        }
        refresh()
        // WP5 : push natif (projection kybernos.calls) + repli polling 3 s qui
        // s'auto-coupe dès que le push est prouvé vivant (même hybride que
        // crew2 et popover — la note D5 « passer au wire natif » est close).
        const stop = kbRevPushEffect(sessionId, refresh)
        return () => { dead = true; stop() }
      }, [sessionId])
      useMenuDismiss(open, racine, setOpen)
      if (sessionId === '') return null
      const ouvrirCrew = () => {
        // Ouvre Crew v2, ciblé sur l'appel en attente de validation s'il y en
        // a un, sinon le premier appel de la liste.
        const cible = (gateCalls.length > 0 ? gateCalls[0] : (calls.length > 0 ? calls[0] : null))
        if (cible !== null) kbCrew2FocusOn(sessionId, cible.id)
        kbOpenCrewView(sessionId, 'workflows-v2'); kbClickViewTab(kbt('wv2.tab')); setOpen(false)
      }
      const stChip = (st) => h('span', { className: 'kbtg-st ' + (typeof st === 'string' ? st : 'pending') }, kbt('kbtg.st.' + (typeof st === 'string' ? st : 'pending')))
      const mono = (name) => (typeof name === 'string' ? name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() : '?')
      // `data-empty`: no team in this chat and nothing to validate. The phone sheet parks the chip then (72 px of a 390 px header
      // for « Teams 0 », while the title kept 80): it is still in the « … » list.
      return h('div', { className: 'kbtg-root', ref: racine, 'data-empty': crews.length === 0 && gateCalls.length === 0 ? '1' : undefined },
        h('button', {
          type: 'button',
          className: 'kbtg-btn' + (open === true ? ' on' : ''),
          'aria-label': kbt('kbtg.open'),
          'aria-haspopup': 'dialog',
          'aria-expanded': open === true,
          title: kbt('kbtg.title'),
          onClick: () => setOpen(open !== true),
        }, KbTeamsGlyph(15),
          h('span', null, kbt('kbtg.open')),
          h('span', { className: 'kbtg-badge' }, String(crews.length)),
          gateCalls.length > 0 ? h('span', { className: 'kbtg-dot', 'aria-hidden': 'true' }) : null),
        open === true
          ? h('div', { className: 'kbtg-pop', role: 'dialog', 'aria-label': kbt('kbtg.title') },
            h('div', { className: 'kbtg-head' },
              h('span', { className: 'kbtg-h1' }, kbt('kbtg.title')),
              h('button', { type: 'button', className: 'kbtg-x', 'aria-label': kbt('kbtg.close'), onClick: () => setOpen(false) }, Icon('x', 15))),
            data === null
              ? h('div', { className: 'kbtg-empty' }, kbt('kbtg.loading'))
              : (crews.length === 0
                ? h('div', { className: 'kbtg-empty' }, kbt('kbtg.empty'))
                : crews.map((crew) => h('div', { className: 'kbtg-crew', key: String(crew.id) },
                  h('div', { className: 'kbtg-crew-top' },
                    h('span', { className: 'kbtg-mono' }, mono(crew.name !== null && crew.name !== undefined ? crew.name : crew.id)),
                    h('span', { className: 'kbtg-crew-name' },
                      h('b', null, crew.name !== null && crew.name !== undefined ? crew.name : crew.id),
                      h('span', null, (Array.isArray(crew.members) === true ? crew.members.length : 0) + ((Array.isArray(crew.members) === true ? crew.members.length : 0) > 1 ? kbe(' agents') : kbe(' agent')) + ' · ' + (typeof crew.count === 'number' ? crew.count : 0) + ((typeof crew.count === 'number' ? crew.count : 0) > 1 ? kbe(' calls') : kbe(' call'))))),
                  callsOf(crew.id).slice(0, 6).map((call) => h('button', {
                    type: 'button', className: 'kbtg-call', key: String(call.id),
                    title: (typeof call.meta === 'string' ? call.meta : '') + (Array.isArray(call.scopes) === true && call.scopes.length > 0 ? ' · scopes: ' + call.scopes.join(', ') : ''),
                    onClick: ouvrirCrew,
                  },
                    h('span', { className: 'kbtg-call-n' }, '#' + String(call.n)),
                    h('span', { className: 'kbtg-call-short' }, typeof call.short === 'string' ? call.short : String(call.id)),
                    stChip(call.st)))))),
            crews.length > 0
              ? h('div', { className: 'kbtg-row' },
                h('span', { className: 'kbtg-row-k' }, kbt('kbtg.kybers')),
                crews.map((crew) => h('span', { className: 'kbtg-chip kbtg-chip-kyber', key: 'k-' + crew.id }, '⬡ ' + crew.id + ' ×' + (Array.isArray(crew.members) === true ? crew.members.length : 0))))
              : null,
            connNames.length > 0
              ? h('div', { className: 'kbtg-row' },
                h('span', { className: 'kbtg-row-k' }, kbt('kbtg.connectors')),
                connNames.map((name) => h('span', { className: 'kbtg-chip kbtg-chip-conn', key: 'c-' + name }, '⇄ ' + name + (connectors[name] > 1 ? ' ×' + connectors[name] : ''))))
              : null,
            gateCalls.length > 0
              ? h('div', { className: 'kbtg-gate' },
                h('span', { className: 'kbtg-glyph-v', 'aria-hidden': 'true' }, '◆'),
                h('span', { className: 'kbtg-gate-t' }, gateCalls.length + (gateCalls.length > 1 ? kbe(' pending validations') : kbe(' pending validation'))),
                h('button', { type: 'button', className: 'kbtg-gate-act', onClick: ouvrirCrew }, kbt('kbtg.gate.exam')))
              : null,
            crews.length > 0
              ? h('button', { type: 'button', className: 'kbtg-open', onClick: ouvrirCrew }, h('span', { 'aria-hidden': 'true' }, '›'), kbt('kbtg.opencrew'))
              : null)
          : null)
    }
    ctx.effect(() => slots.inject('conversation.session.header.actions', () => slots.register(
      { name: 'conversation.session.header.actions', id: 'kybernos-teams', order: 40 }, KbTeamsGate)),
    'kybers: teams chip + popover')
    ctx.effect(() => styles.insert(`
/* Teams chip + popover */
.kbtg-root{position:relative;display:flex;align-items:center}
/* « Teams 0 » says nothing: the chip appears when the chat has a team or a call to validate (the phone sheet already parks it then, see kybernos-mobile). */
.kbtg-root[data-empty="1"]{display:none}
.kbtg-btn{display:flex;align-items:center;gap:7px;height:30px;box-sizing:border-box;padding:0 10px;border:1px solid transparent;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit;font-size:12.5px;font-weight:500}
.kbtg-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbtg-btn.on{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-brand-primary)}
.kbtg-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbtg-glyph{display:flex;color:var(--dsw-alias-brand-primary,#C9A45C)}
.kbtg-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#C9A45C) 18%,transparent);color:var(--dsw-alias-brand-primary,#C9A45C);font-size:11px;font-weight:600}
.kbtg-dot{position:absolute;top:3px;right:2px;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-warn-primary,#B99CF0);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-warn-primary,#B99CF0) 22%,transparent);animation:kbtg-pulse 1.6s ease-in-out infinite}
@keyframes kbtg-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.kbtg-pop{position:absolute;top:calc(100% + 8px);right:0;z-index:60;width:420px;max-width:min(420px,calc(100vw - 24px));max-height:min(520px,calc(100vh - 120px));overflow:auto;display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.45))}
.kbtg-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.kbtg-h1{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbtg-x{display:flex;align-items:center;justify-content:center;width:28px;height:28px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.kbtg-x:hover{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-primary)}
.kbtg-empty{padding:22px 8px;font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-tertiary);text-align:center}
.kbtg-crew{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:11px;background:var(--dsw-alias-bg-layer-1)}
.kbtg-crew-top{display:flex;align-items:center;gap:10px}
.kbtg-mono{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#C9A45C) 14%,transparent);color:var(--dsw-alias-brand-primary,#C9A45C);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;font-weight:600;flex:none}
.kbtg-crew-name{display:flex;flex-direction:column;min-width:0;flex:1}
.kbtg-crew-name b{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbtg-crew-name span{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.kbtg-call{display:flex;align-items:center;gap:9px;width:100%;padding:7px 9px;border:none;border-radius:8px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.kbtg-call:hover{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2))}
.kbtg-call-n{flex:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbtg-call-short{flex:1;min-width:0;font-size:12.5px;color:var(--dsw-alias-label-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbtg-st{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:10px;font-size:11px;font-weight:500}
.kbtg-st.pending{background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8B8987) 15%,transparent);color:var(--dsw-alias-label-tertiary,#8B8987)}
.kbtg-st.active{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#6CC6BC) 16%,transparent);color:var(--dsw-alias-state-business-primary,#6CC6BC)}
.kbtg-st.waiting{background:color-mix(in srgb,var(--kbtg-violet,#B99CF0) 17%,transparent);color:var(--kbtg-violet,#B99CF0)}
.kbtg-st.done{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#7FC98A) 15%,transparent);color:var(--dsw-alias-state-success-primary,#7FC98A)}
.kbtg-st.rejected{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#E9A197) 15%,transparent);color:var(--dsw-alias-state-error-primary,#E9A197)}
.kbtg-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.kbtg-row-k{flex:none;display:flex;align-items:center;gap:6px;width:84px;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.kbtg-chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.kbtg-chip-kyber{color:var(--dsw-alias-brand-primary,#C9A45C)}
.kbtg-chip-conn{color:var(--kbtg-blue,#8FB8DE)}
.kbtg-gate{display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid color-mix(in srgb,var(--kbtg-violet,#B99CF0) 45%,transparent);border-radius:10px;background:color-mix(in srgb,var(--kbtg-violet,#B99CF0) 10%,transparent)}
.kbtg-glyph-v{flex:none;font-size:15px;color:var(--kbtg-violet,#B99CF0)}
.kbtg-gate-t{flex:1;min-width:0;font-size:12.5px;color:var(--dsw-alias-label-primary)}
.kbtg-gate-act{flex:none;display:inline-flex;align-items:center;height:28px;padding:0 11px;border:none;border-radius:8px;background:var(--kbtg-violet,#B99CF0);color:#1A1918;font-size:12px;font-weight:600;cursor:pointer}
.kbtg-gate-act:hover{filter:brightness(1.08)}
.kbtg-open{display:flex;align-items:center;justify-content:center;gap:8px;height:34px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer}
.kbtg-open:hover{border-color:var(--dsw-alias-border-l2)}
.kbtg-open svg{color:var(--dsw-alias-brand-primary,#C9A45C)}
`), 'kybers: teams chip styles')
    // Unified Settings page header and column geometry (720px max width).
    ctx.effect(() => styles.insert(`
[class$="_options"] :is(h2[class*="_title"],h2[class*="_heading"],.kbhp-title){font-size:18px;font-weight:600;line-height:1.3;letter-spacing:-.01em;margin:0}
[class$="_options"] :is(p[class*="_intro"],.kbsl-sub,.kbth-sub,.kb8-sub,.kbt2-sub,.kbm-pagehead .kbm-sub){font-size:13px;font-weight:400;line-height:1.5;color:var(--dsw-alias-label-secondary);margin:6px 0 0;max-width:none}
[class$="_options"] [data-slot="settings.section"]>:where(:not([data-slot-item])),
[class$="_options"] [data-slot="settings.section"]>:where([data-slot-item])>*{width:100%;max-width:720px;margin-inline:0;box-sizing:border-box}
[class$="_options"] [class*="_section"]>p[class*="_intro"]{margin:-6px 0 8px}
[class$="_options"] .kb9-empty{border-radius:14px}
[class$="_options"] .kbm-pill{border-radius:10px}
[class$="_options"] .kbm-btn{border-radius:var(--kb-btn-r,999px)}
[class$="_options"] .kbm-pagehead{margin:0 0 20px}
html [class$="_options"] :is(.kbth-seg,.kbth-btn,.kbln-btn,.kbth-hex,.kbth-select,.kbln-select,.kbth-fsbtn,.kbfp-sw,.kbm-setfield-input,.kbm-setform-save,.kbm-in-wrap,.kbsl-tab,.kbsl-search,.kbsl-tile,.kbsl-ibtn,.kbsl-btn,.kbsl-chip,.kbo-btn,.kb8-primary,.kbt2-seg-btn,.kbt2-part,.kbt2-cmd-copy,.kb6-search-inline,.kbf-avatar,.kbmp-card-logo,.kbmh-hero-logo,.kbmp-logo-chip,.kbth-seg button,.kbth-ramp,.kbth-tok,.kbth-adv-preview,.kml-mod-chip,.kml-rangee-init,.kbth-adv-tab){border-radius:10px}
html [class$="_options"] :is(.kbp-card,.kbsl-lrow,.kb8-tile,.kbth-adv-editor,.kml-rangee){border-radius:14px}
html [class$="_options"] :is(.kbsl-head,.kbth-head){gap:0}
html [class$="_options"] :is(.kbth-head)>*+*{margin-top:8px}
html [class$="_options"] :is(.kbth-head>.kbth-sub){margin-top:6px}
html [class$="_options"] :is(.kbth-head>.kbth-sub)+*{margin-top:20px}
`), 'kybers: settings header styles')
    // Tools tab: experimental capabilities and external tools status (routes /kybernos/tools/*).
    // Ton d un badge : 'on' / 'ok' vert, 'off' gris, tout le reste orange (à faire).
    const kbToolsCouleur = (t) => ((t === 'on' || t === 'ok') ? 'var(--dsw-alias-state-success-primary)' : (t === 'off' ? 'var(--dsw-alias-label-secondary)' : 'var(--dsw-alias-state-warn-primary)'))
    // Badge d état UNIQUE de la page (02/10) : pastille + libellé dans la couleur
    // du ton, et une infobulle qui dit ce que l état veut dire et quoi faire.
    const kbToolsBadge = (txt, t, aide) => h('span', {
      className: 'kbt2-pill ' + (t === 'on' ? 'ok' : String(t)), 'data-kb': 'tool-status',
      title: (aide !== null && aide !== undefined) ? aide : null, style: { color: kbToolsCouleur(t) }
    }, h('span', { className: 'kbt2-dot', style: { background: kbToolsCouleur(t) } }), txt)
    // Phrases neuves de la page : paire inline { fr, en } (tolérée par la règle du
    // dépôt, la traduction voyage avec la donnée). Un dict traduit (ar, es…) qui
    // porte la phrase française gagne ; sinon l anglais, comme `kbt`.
    const kbToolsTxt = (p) => {
      return kbe(p.en, p.fr)
    }
    const KbToolsPage = (props) => {
      const sp = React.useState({ state: 'loading', data: null, error: null })
      const st = sp[0]
      const setSt = sp[1]
      const pp = React.useState(null)
      const prof = pp[0]
      const setProf = pp[1]
      const bp = React.useState(null)
      const busy = bp[0]
      const setBusy = bp[1]
      const np = React.useState(null)
      const note = np[0]
      const setNote = np[1]
      const dp = React.useState(null)
      const apercu = dp[0]
      const setApercu = dp[1]
      const gp = React.useState({})
      const pilotes = gp[0]
      const setPilotes = gp[1]
      // Gabarit maquette 28/09 : filtre par type (segmenté) + vue cartes/liste,
      // la vue persistée par appareil comme les autres listes du plugin.
      const fpair = React.useState('all')
      const filtre = fpair[0]
      const setFiltre = fpair[1]
      // Browser guard state (kybernos-guard /kybernos-guard/status & /settings): optional, degrades cleanly when guard is off.
      const bgPair = React.useState({ state: 'idle', mode: null, guardBrowser: true, domainsText: '', saving: false, msg: null })
      const bg = bgPair[0]
      const setBg = bgPair[1]
      const loadBrowserGuard = async () => {
        try {
          const r = await fetch('/kybernos-guard/status', { method: 'GET', credentials: 'same-origin' })
          if (!r.ok) { setBg((prev) => Object.assign({}, prev, { state: 'absent' })); return }
          const js = await r.json()
          const s = (js !== null && js !== undefined && js.settings !== undefined) ? js.settings : null
          if (s === null) { setBg((prev) => Object.assign({}, prev, { state: 'absent' })); return }
          const list = Array.isArray(s.browserAllowedDomains) ? s.browserAllowedDomains : []
          setBg({ state: 'ok', mode: String(s.mode || 'enforce'), guardBrowser: s.guardBrowser !== false, domainsText: list.join(', '), saving: false, msg: null })
        } catch (e) { setBg((prev) => Object.assign({}, prev, { state: 'absent' })) }
      }
      const saveBrowserGuard = async () => {
        setBg((prev) => Object.assign({}, prev, { saving: true, msg: null }))
        const domains = String(bg.domainsText || '').split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean)
        try {
          const r = await fetch('/kybernos-guard/settings', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ guardBrowser: true, browserAllowedDomains: domains })
          })
          const js = await r.json()
          if (r.ok && js && js.ok === true) {
            const saved = Array.isArray(js.settings && js.settings.browserAllowedDomains) ? js.settings.browserAllowedDomains : []
            setBg({ state: 'ok', mode: String((js.settings && js.settings.mode) || 'enforce'), guardBrowser: true, domainsText: saved.join(', '), saving: false, msg: kbToolsTxt({ fr: 'Domaines navigateur enregistrés.', en: 'Browser domains saved.' }) })
          } else {
            setBg((prev) => Object.assign({}, prev, { saving: false, msg: kbToolsTxt({ fr: 'Enregistrement refusé.', en: 'Save refused.' }) }))
          }
        } catch (e) {
          setBg((prev) => Object.assign({}, prev, { saving: false, msg: kbToolsTxt({ fr: 'Garde-fou injoignable.', en: 'Guard unreachable.' }) }))
        }
      }
      const tbTools = useToolbarState('settings-tools', { viewMode: 'cards' })
      const load = async (profile) => {
        setSt({ state: 'loading', data: st.data, error: null })
        try {
          const url = kbApiBase() + '/tools/state' + (profile === null || profile === undefined ? '' : '?profile=' + encodeURIComponent(profile))
          const res = await fetch(url, { method: 'GET' })
          const js = await res.json()
          if (js !== null && js !== undefined && js.ok === true) setSt({ state: 'ok', data: js, error: null })
          else setSt({ state: 'error', data: null, error: (js !== null && js !== undefined && js.error !== undefined) ? String(js.error) : kbe('cannot read') })
        } catch (e) { setSt({ state: 'error', data: null, error: String(e && e.message ? e.message : e) }) }
      }
      React.useEffect(() => { load(prof); loadBrowserGuard() }, [prof])
      const envoyer = async (family, action, dry) => {
        const cible = (st.state === 'ok' && st.data !== null) ? st.data.profile : null
        setBusy(family + ':' + action)
        setNote(null)
        if (dry !== true) setApercu(null)
        try {
          const res = await fetch(kbApiBase() + '/tools/apply', { method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ profile: cible, family: family, action: action, driver: pilotes[family] !== undefined ? pilotes[family] : null, dry: dry === true }) })
          const js = await res.json()
          if (js !== null && js !== undefined && js.ok === true) {
            if (dry === true) { setApercu({ family: family, js: js }); setNote({ tone: 'ok', texte: kbe('Dry run — nothing was written.') }) }
            else if (js.already === true) {
              const entree = ((st.data !== null && Array.isArray(st.data.entries)) ? st.data.entries : []).filter((x) => x.id === family)[0]
              setNote({ tone: 'ok', texte: action !== 'install' ? kbToolsTxt({ fr: 'Déjà dans cet état — rien à faire.', en: 'Already in that state — nothing to do.' })
                : ((entree !== undefined && entree.disabled === true) ? kbToolsTxt({ fr: 'Déjà monté, mais désactivé : utilise son interrupteur pour le réactiver.', en: 'Already mounted, but switched off: use its toggle to switch it back on.' }) : kbe('Already mounted in this profile — nothing to do.')) })
            }
            else {
              setNote({ tone: 'ok', texte: action === 'disable'
                ? kbToolsTxt({ fr: 'Désactivé : rien n’est désinstallé, la ligne reste dans la config. Kybernos l’applique dans quelques secondes.', en: 'Switched off: nothing is uninstalled, the line stays in the config. Kybernos applies it in a few seconds.' })
                : (action === 'enable'
                  ? kbToolsTxt({ fr: 'Réactivé. Kybernos l’applique dans quelques secondes.', en: 'Switched back on. Kybernos applies it in a few seconds.' })
                  : kbToolsTxt({ fr: 'Écrit. Kybernos l’applique dans quelques secondes.', en: 'Written. Kybernos applies it in a few seconds.' })) })
              setApercu(null); await load(prof)
            }
          } else setNote({ tone: 'err', texte: (js !== null && js !== undefined && js.error !== undefined) ? String(js.error) : kbe('write refused') })
        } catch (e) { setNote({ tone: 'err', texte: String(e && e.message ? e.message : e) }) }
        setBusy(null)
      }
      const preset = async () => {
        await envoyer('browser-use', 'install', false)
        await envoyer('computer-use', 'install', false)
      }
      const copier = (txt) => {
        try { navigator.clipboard.writeText(String(txt)) } catch (e) { /* presse-papiers indisponible */ }
        setNote({ tone: 'ok', texte: kbe('Command copied.') })
      }
      const commande = (e, profile) => {
        const pk = Array.isArray(e.packages) ? e.packages : []
        return pk.length === 0 ? '' : 'dsh plugin --profile ' + String(profile) + ' add ' + pk.join(' ')
      }
      // ── Rendu (maquette du 28/09, tokens DSW)
      // One glyph per tool, all from the same table (Icon: 24 grid, stroke in currentColor, so the tile's token colours it). A tool this table does
      // not know wears the neutral package, never a letter.
      const kbt2IconOf = (e) => ({ 'browser-use': 'globe', 'computer-use': 'monitor', 'auto-review': 'fileCheck', workbuddy: 'puzzle' }[e.id] || 'package')
      // Chaque état porte son explication (infobulle du badge) : le libellé seul
      // ne disait pas quoi faire d un « À installer » ou d un « Installé, non monté ».
      const kbt2Statut = (e) => {
        if (e.supported === false) return { tone: 'off', label: kbe('Not supported'),
          aide: kbToolsTxt({ fr: 'Indisponible sur cette plateforme.', en: 'Not available on this platform.' }) }
        if (e.known === false) return { tone: 'off', label: kbToolsTxt({ fr: 'Pas installable', en: 'Can’t be installed' }),
          aide: kbToolsTxt({ fr: 'Aucun paquet connu pour cet outil : rien à installer d’ici.', en: 'No known package for this tool: nothing to install from here.' }) }
        if (e.mounted === true && e.disabled === true) return { tone: 'off', label: kbToolsTxt({ fr: 'Désactivé', en: 'Disabled' }),
          aide: kbToolsTxt({ fr: 'Dans le profil mais désactivé : Kybernos ne le charge pas, et rien n’est désinstallé. Réactive-le avec l’interrupteur.', en: 'In the profile but switched off: Kybernos does not load it, and nothing is uninstalled. Switch it back on with the toggle.' }) }
        if (e.mounted === true) return { tone: 'ok', label: kbe('Active', 'Actif'),
          aide: kbToolsTxt({ fr: 'Monté dans ce profil : ses outils sont exposés au modèle.', en: 'Mounted in this profile: its tools are exposed to the model.' }) }
        if (e.installed === true) return { tone: 'warn', label: kbToolsTxt({ fr: 'Pas encore ajouté', en: 'Not added yet' }),
          aide: kbToolsTxt({ fr: 'Paquet présent, pas encore activé dans la config : « Installer & configurer » l’active.', en: 'Package present but not enabled in the config yet: “Install & configure” enables it.' }) }
        return { tone: 'warn', label: kbe('To install'),
          aide: kbToolsTxt({ fr: 'Paquet absent de ce profil : lance d’abord la commande affichée, puis installe.', en: 'Package missing from this profile: run the command shown first, then install.' }) }
      }
      const kbt2Pill = (e) => {
        const s2 = kbt2Statut(e)
        return kbToolsBadge(s2.label, s2.tone, s2.aide)
      }
      const kbt2Type = (e) => (e.group === 'exp' ? kbe('Experimental capability') : kbe('External tool'))
      const kbt2Tile = (e, small) => h('span', { className: 'kbt2-tile' + (e.mounted === true && e.disabled === true ? ' off' : '') + (small === true ? ' sm' : ''), 'aria-hidden': 'true' },
        Icon(kbt2IconOf(e), small === true ? 16 : 20))
      const kbt2CmdBlock = (e, profile) => {
        const cmd = commande(e, profile)
        if (cmd.length === 0) return null
        // Légende au-dessus du bloc : sans elle, la commande arrivait sans dire à quoi elle sert.
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
          h('span', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
            kbToolsTxt({ fr: 'Étape 1 — ajoute le paquet au profil :', en: 'Step 1 — add the package to the profile:' })),
          h('div', { className: 'kbt2-cmd', 'data-kb': 'tool-install-cmd' },
            h('code', { className: 'kbt2-cmd-txt', dir: 'ltr' }, h('span', { className: 'kbt2-cmd-ps1' }, '$ '), cmd),
            h('button', { type: 'button', className: 'kbt2-cmd-copy', 'data-kb': 'tool-copy-cmd', 'aria-label': kbe('Copy the command'), title: kbe('Copy the command'), onClick: () => copier(cmd) }, Icon('copy', 14))))
      }
      const kbt2Part = (e, total) => {
        if (e.mounted !== true || e.disabled === true || !(e.toolCount > 0) || total === 0) return null
        const part = Math.round((e.toolCount / total) * 100)
        return h('div', { className: 'kbt2-part kb-tech', 'data-kb': 'tool-share' },
          h('div', { className: 'kbt2-part-ligne' },
            h('code', { className: 'kbt2-part-ns' }, String(e.prefix !== null && e.prefix !== undefined ? e.prefix : e.id)),
            h('span', { className: 'kbt2-part-n' }, String(e.toolCount) + ' ' + kbe('tools') + ' · ' + String(part) + '%')),
          h('div', { className: 'kbt2-part-bar' }, h('span', { style: { width: Math.max(part, 3) + '%' } })))
      }
      // On/off without uninstalling: `disabled: true` in the profile's config (the loader's own option), written with a dated backup. A tool whose
      // line this page cannot edit safely (an expression, a line it does not know) shows the switch greyed, with the reason.
      const kbt2Switch = (e, compact) => {
        const on = e.disabled !== true
        const why = e.builtin === true && on !== true && e.blocked !== null && e.blocked !== undefined ? kbe(String(e.blocked)) : e.canSwitch === true ? null : (e.switchWhy === 'expression'
          ? kbToolsTxt({ fr: 'Sa ligne « disabled » est une expression dans le fichier de config : modifie-la à la main.', en: 'Its "disabled" line is an expression in the config file: edit it by hand.' })
          : kbToolsTxt({ fr: 'Cette page ne sait pas modifier la ligne de cet outil.', en: 'This page cannot edit this tool’s line.' }))
        const label = on ? kbToolsTxt({ fr: 'Activé', en: 'On' }) : kbToolsTxt({ fr: 'Désactivé', en: 'Off' })
        const title = why !== null ? why : (on
          ? kbToolsTxt({ fr: 'Désactiver sans désinstaller : Kybernos ne le charge plus, la ligne reste dans la config.', en: 'Switch off without uninstalling: Kybernos stops loading it, the line stays in the config.' })
          : kbToolsTxt({ fr: 'Réactiver : Kybernos le charge de nouveau.', en: 'Switch back on: Kybernos loads it again.' }))
        return h('button', { type: 'button', key: 'sw', className: 'kbt2-sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'data-kb': 'tool-switch',
          'aria-label': kbToolsTxt({ fr: 'Activé : ', en: 'Enabled: ' }) + String(e.label), title: title, disabled: busy !== null || e.canSwitch !== true || why !== null,
          onClick: () => envoyer(e.id, on ? 'disable' : 'enable', false) },
        h('span', { className: 'kbt2-sw-track', 'aria-hidden': 'true' }, h('span', { className: 'kbt2-sw-knob' })),
        compact === true ? null : h('span', { className: 'kbt2-sw-txt' }, busy === e.id + ':' + (on ? 'disable' : 'enable') ? '…' : label))
      }
      const kbt2Actes = (e, primaryOnly) => {
        if (e.known === false || e.supported === false) return []
        const out = []
        if (e.mounted === true) {
          out.push(kbt2Switch(e, primaryOnly === true))
          if (e.driver !== null && e.driver !== undefined) {
            const actifs = Array.isArray(e.drivers) ? e.drivers : []
            const actif = actifs.filter((d) => d.id === e.driver)[0]
            if (primaryOnly !== true) out.push(h('span', { className: 'kbt2-pilote', key: 'actif' }, kbe('Driver') + kbfSep() + kbe(String(actif !== undefined ? actif.label : e.driver))))
          }
          if (e.builtin !== true) out.push(h('button', { type: 'button', key: 'rm', className: 'kbo-btn', disabled: busy !== null, 'data-kb': 'tool-revert', title: primaryOnly === true ? kbe('Remove (restore the backup)') : null, style: { whiteSpace: 'nowrap' }, onClick: () => envoyer(e.id, 'revert', false) },
            busy === e.id + ':revert' ? kbe('Removing…') : (primaryOnly === true ? kbe('Remove') : kbe('Remove (restore the backup)'))))
          return out
        }
        const dispo = e.installed === true
        const pil = Array.isArray(e.drivers) ? e.drivers : []
        if (primaryOnly !== true && pil.length > 1) {
          const def = pil.filter((d) => d.isDefault === true)[0]
          const val = pilotes[e.id] !== undefined ? pilotes[e.id] : (def !== undefined ? def.id : pil[0].id)
          out.push(h('label', { className: 'kbo-sel', key: 'sel' }, kbe('Driver'),
            h('select', { value: val, disabled: busy !== null, onChange: (ev) => setPilotes(Object.assign({}, pilotes, { [e.id]: ev.target.value })) },
              pil.map((d) => h('option', { key: d.id, value: d.id }, kbe(String(d.label)) + (d.installed === true ? '' : ' (' + kbe('package missing') + ')'))))))
        }
        // Bouton grisé = paquet absent : l infobulle dit pourquoi au lieu de laisser deviner.
        const pourquoi = dispo === false ? kbToolsTxt({ fr: 'Ajoute d’abord le paquet au profil (commande ci-dessus).', en: 'Add the package to the profile first (command above).' }) : null
        if (primaryOnly !== true) out.push(h('button', { type: 'button', key: 'dry', className: 'kbo-btn', disabled: busy !== null || dispo === false, 'data-kb': 'tool-dry',
          title: pourquoi !== null ? pourquoi : kbToolsTxt({ fr: 'Montre ce qui serait écrit, sans rien écrire.', en: 'Shows what would be written, without writing anything.' }), onClick: () => envoyer(e.id, 'install', true) }, kbe('Dry run')))
        out.push(h('button', { type: 'button', key: 'go', className: 'kb8-primary', disabled: busy !== null || dispo === false, 'data-kb': 'tool-install', title: pourquoi, onClick: () => envoyer(e.id, 'install', false) },
          busy === e.id + ':install' ? kbe('Installing…') : kbe('Install & configure')))
        return out
      }
      const kbt2Desc = (e) => {
        const txt = (e.why !== null && e.why !== undefined) ? String(e.why) : ((e.needs !== null && e.needs !== undefined) ? String(e.needs) : '')
        return txt.length === 0 ? null : kbe(txt)
      }
      // Codex, Claude Code and ZCode are managed on one page only, Workers: install, sign-in, connection on/off, remove, and the right for the
      // main agent to call them. Tools keeps the capabilities it mounts itself, and says where the assistants went.
      const kbt2Assistants = () => h('p', { className: 'kbt2-workers', 'data-kb': 'tool-workers' },
        kbToolsTxt({ fr: 'Les assistants de code (Codex, Claude Code, ZCode) se gèrent dans ', en: 'The coding assistants (Codex, Claude Code, ZCode) are managed in ' }),
        h('button', { type: 'button', className: 'kbt2-link', 'data-kb': 'tool-open-workers', onClick: () => kbOpenSettingsPage(['kybernos-models']) }, kbToolsTxt({ fr: 'Réglages › Fournisseur IA et modèles', en: 'Settings › AI Providers and Models' })), '.')
      const kbt2BrowserGuard = (e) => {
        if (e.id !== 'browser-use') return null
        return h('div', { 'data-kb': 'tool-browser-guard', style: { marginTop: 8, padding: '10px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,128,.22))', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
            h('strong', null, kbToolsTxt({ fr: 'Navigation protégée', en: 'Protected browsing' })),
            bg.state === 'ok'
              ? h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-state-success-primary)' } }, kbToolsTxt({ fr: 'Protection active', en: 'Protection on' }))
              : null),
          h('div', { style: { color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.45 } },
            kbToolsTxt({
              fr: 'Utilise le navigateur dédié du Coffre (Réglages › Coffre › Navigateur) quand il y est allumé, sinon son propre navigateur. Kaby n’y lit ni tes fichiers ni tes mots de passe, et te demande avant de payer, d’envoyer ou de supprimer.',
              en: 'Uses the Vault\'s dedicated browser (Settings › Vault › Browser) when it is switched on there, else its own browser. There, Kaby reads neither your files nor your passwords, and asks you before it pays, sends or deletes.'
            })),
          bg.state === 'ok' ? h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 2 } },
            h('input', {
              type: 'text',
              value: bg.domainsText,
              'data-kb': 'tool-browser-domains',
              placeholder: kbToolsTxt({ fr: 'Domaines autorisés (ex. github.com, *.linear.app — vide = tous)', en: 'Allowed domains (e.g. github.com, *.linear.app — empty = all)' }),
              onChange: (ev) => setBg((prev) => Object.assign({}, prev, { domainsText: ev.target.value, msg: null })),
              style: { flex: 1, minWidth: 220, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--dsw-alias-border-subtle, rgba(128,128,128,.3))', background: 'transparent', color: 'inherit', fontSize: 12 }
            }),
            h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-browser-save', disabled: bg.saving, onClick: saveBrowserGuard },
              bg.saving ? kbToolsTxt({ fr: 'Enregistrement…', en: 'Saving…' }) : kbToolsTxt({ fr: 'Enregistrer', en: 'Save' }))) : null,
          bg.msg !== null ? h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, bg.msg) : null)
      }
      // Computer use is a beta (decided 2026-12-18): the word is on its card and on its row, in English in every language.
      const kbt2Beta = (e) => e.id !== 'computer-use' ? null : h('span', { 'data-kb': 'tool-beta', style: { marginLeft: 8, padding: '1px 7px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l1)', fontSize: 11, fontWeight: 500, color: 'var(--dsw-alias-label-secondary)', verticalAlign: 'middle' } }, 'Beta')
      const kbt2Card = (e, profile, total) => h('article', { className: 'kbt2-card', key: e.id, 'data-kb': 'tool-card' },
        h('div', { className: 'kbt2-card-tete' },
          kbt2Tile(e, false),
          h('div', { className: 'kbt2-card-nom' },
            h('div', { className: 'kbt2-card-titre' }, kbe(String(e.label)), kbt2Beta(e)),
            h('div', { className: 'kbt2-card-sous kb-tech' }, String(e.prefix !== null && e.prefix !== undefined ? e.prefix : (e.slot !== null && e.slot !== undefined ? e.slot : e.id)))),
          kbt2Pill(e)),
        h('div', { className: 'kbt2-card-desc' },
          h('span', { className: 'kbt2-card-type' }, kbt2Type(e)),
          h('p', { className: 'kbt2-card-txt' }, kbt2Desc(e))),
        kbt2BrowserGuard(e),
        (e.known !== false && e.supported !== false && e.installed !== true && e.mounted !== true ? kbt2CmdBlock(e, profile) : null),
        kbt2Part(e, total),
        // Un pied de carte sans action (outil sans paquet connu, non supporté)
        // montrait un séparateur au-dessus de rien — il disparaît (mesure du 28/09).
        (() => { const actes = kbt2Actes(e, false); return actes.length > 0 ? h('div', { className: 'kbt2-card-actes' }, actes) : null })())
      const kbt2Row = (e, profile, total) => h('div', { className: 'kbt2-lrow', key: e.id, 'data-kb': 'tool-row' },
        h('div', { className: 'kbt2-l-outil' },
          kbt2Tile(e, true),
          h('div', { className: 'kbt2-l-nom' },
            h('div', { className: 'kbt2-l-titre' }, String(e.label), kbt2Beta(e)),
            h('div', { className: 'kbt2-l-type' }, kbt2Type(e)),
            h('code', { className: 'kbt2-l-ns kb-tech' }, String(e.prefix !== null && e.prefix !== undefined ? e.prefix : e.id)))),
        h('span', { className: 'kbt2-l-statut' }, kbt2Pill(e)),
        // The share of the tools and their number are one cell: a row always fits its card, nothing scrolls sideways (owner's capture, 2026-12-23).
        h('div', { className: 'kbt2-l-part' }, e.mounted === true && e.disabled !== true && e.toolCount > 0 && total > 0
          ? [h('div', { key: 'b', className: 'kbt2-l-barre' }, h('span', { style: { width: Math.max(Math.round((e.toolCount / total) * 100), 3) + '%' } })), h('span', { key: 'n', className: 'kbt2-l-n' }, String(e.toolCount))]
          : h('span', { className: 'kbt2-l-n' }, '—')),
        h('div', { className: 'kbt2-l-action' }, kbt2Actes(e, true)))
      // En-tête commun aux trois états (lecture, erreur, prêt) : la page garde son
      // titre et son explication même quand la lecture échoue (02/10).
      // What this page is for, next to the one it is mistaken for: Tools mounts abilities in a profile, Workers runs the coding assistants. Both sentences are the card's lead (the « ? »).
      const leadTools = [kbToolsTxt({ fr: 'Ce que Kaby peut utiliser en plus : naviguer sur le web, se servir des apps de cet ordinateur, des outils externes.', en: 'Enable experimental capabilities and connect external tools to a Kybernos profile. Each change is written to the profile’s config file.' }), kbToolsTxt({ fr: 'Les outils ajoutent des capacités à un profil Kybernos : des capacités expérimentales et des connexions à des outils extérieurs. Les assistants de code (Codex, Claude Code, ZCode) se gèrent uniquement dans Workers : installation, connexion, interrupteur, retrait, droit de les appeler.', en: 'Tools add abilities to a Kybernos profile: experimental capabilities and connections to outside tools. The coding assistants (Codex, Claude Code, ZCode) are managed only in Workers: install, sign-in, on/off switch, removal, and the right to call them.' })]
      const entete = () => h('header', { className: 'kbt2-entete' },
        h('div', { className: 'kbt2-entete-txt' },
          pageHead({ as: 'h1', className: 'kbt2-h1', id: 'kybernos-plugin', page: 'tools', lead: leadTools, title: kbt('kbui.tools') }),
          leadTools.map((x, i) => kbSubFallback('kbt2-sub', x, 'p', 'lead' + i)),
          h('p', { className: 'kbt2-sub', style: { marginTop: 4, fontSize: 12, color: 'var(--dsw-alias-label-tertiary)' } }, kbToolsTxt({ fr: 'Chaque changement s’applique tout seul en quelques secondes, et peut être annulé.', en: 'Each change applies by itself within a few seconds, and can be undone.' }))))
      const colonne = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }
      // First read: the page's own head, then bones in the boxes of the profile block and of the cards (the shared skeleton helper).
      if (st.state === 'loading' && st.data === null) {
        return h('div', { className: 'kbt2-sec', 'aria-busy': 'true' }, entete(),
          kbSkelWrap(kbe('Reading the real state…'), 'kbt2-sec', [
            h('section', { key: 'prof', className: 'kbt2-stat kb-sk-row', style: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch', gap: 12, minHeight: 106, boxSizing: 'border-box' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } }, kbBone(150, 30, null, 9), kbBone('40%', 12)),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 12, borderTop: '1px solid var(--dsw-alias-border-l1)' } }, kbBone(84, 24, 'pill'), kbBone(104, 24, 'pill'), kbBone(170, 24, 'pill'))),
            h('section', { key: 'preset', className: 'kbt2-stat kb-sk-row', style: { minHeight: 116, boxSizing: 'border-box' } },
              h('div', { style: { flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 } }, kbBone(190, 14), kbBone('62%', 11)),
              kbBone(280, 44, null, 10)),
            h('div', { key: 'bar', className: 'kbt2-barre', style: { justifyContent: 'space-between', minHeight: 34, flexWrap: 'wrap' } },
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6 } }, kbBone(64, 34, 'pill'), kbBone(200, 34, 'pill'), kbBone(150, 34, 'pill')),
              kbBone(130, 34, 'pill')),
            h('div', { key: 'grp', style: { display: 'flex', flexDirection: 'column', gap: 10 } },
              h('div', { style: { height: 33, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 6, paddingBottom: 2 } }, kbBone(220, 14), kbBone(300, 11)),
              h('div', { className: 'kbt2-grid' }, [0, 1, 2, 3, 4, 5].map((i) => h('article', { key: 'c' + i, className: 'kbt2-card kb-sk-row' },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                  kbBone(38, 38, null, 12),
                  h('span', { style: { display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 0 } }, kbBone(i % 2 === 0 ? '55%' : '42%', 14), kbBone('30%', 10)),
                  kbBone(64, 22, 'pill')),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, minHeight: 60 } }, kbBone('92%', 10), kbBone('70%', 10)),
                kbBone('100%', 6, 'pill')))))]))
      }
      // Erreur de lecture : le message ET un moyen d en sortir (relire), plus de cul-de-sac.
      if (st.state === 'error') return h('div', { className: 'kbt2-sec' }, entete(),
        h('div', { className: 'kb9-empty', role: 'alert', 'data-kb': 'tool-error', style: colonne },
          h('span', null, kbt('kbui.error') + String(st.error)),
          h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-retry', onClick: () => load(prof) }, kbToolsTxt({ fr: 'Réessayer', en: 'Retry' }))))
      const data = st.data
      // The coding assistants (`worker`) are managed in Workers: not drawn, not counted here.
      const entries = (Array.isArray(data.entries) ? data.entries : []).filter((e) => e.worker !== true)
      const liste = Array.isArray(data.profiles) ? data.profiles : []
      const montes = entries.filter((e) => e.mounted === true && e.disabled !== true && e.toolCount > 0)
      const coupes = entries.filter((e) => e.mounted === true && e.disabled === true)
      const actifs = entries.filter((e) => e.mounted === true && e.disabled !== true)
      const totalOutils = montes.reduce((n, e) => n + (e.toolCount > 0 ? e.toolCount : 0), 0)
      const aInstaller = entries.filter((e) => e.known === true && e.supported === true && e.mounted !== true)
      const visibles = filtre === 'all' ? entries : entries.filter((e) => e.group === filtre)
      const plusLourd = montes.length > 0 ? montes.reduce((a, b) => (a.toolCount >= b.toolCount ? a : b)) : null
      const segBouton = (id, label, n) => h('button', {
        type: 'button', key: id, className: 'kbt2-seg-btn' + (filtre === id ? ' on' : ''),
        'aria-pressed': filtre === id, 'data-kb': 'tool-filter-' + id,
        onClick: () => setFiltre(id)
      }, label, h('span', { className: 'kbt2-seg-n' }, String(n)))
      const vueCartes = tbTools[0].viewMode !== 'list'
      const patch = String(data.patch !== null && data.patch !== undefined ? data.patch : '')
      const nomDe = (id) => { const t = entries.filter((e) => e.id === id)[0]; return t !== undefined ? String(t.label) : String(id) }
      const legende = { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' }
      // Regroupement logique de la vue cartes quand rien n est filtré : un intertitre
      // par type (compteur + une ligne d explication). Un type inconnu de l hôte
      // n est jamais perdu : il passe dans un dernier lot sans intertitre.
      const groupes = [
        { id: 'exp', label: kbe('Experimental capabilities'),
          aide: kbToolsTxt({ fr: 'Fonctions encore expérimentales, activées profil par profil.', en: 'Still-experimental features, enabled per profile.' }) },
        { id: 'ext', label: kbe('External tools'),
          aide: kbToolsTxt({ fr: 'Agents et outils tiers branchés sur le profil.', en: 'Third-party agents and tools plugged into the profile.' }) }
      ]
      const grille = (lot) => h('div', { className: 'kbt2-grid' }, lot.map((e) => kbt2Card(e, data.profile, totalOutils)))
      const autres = visibles.filter((e) => e.group !== 'exp' && e.group !== 'ext')
      const vueGroupee = () => h('div', { style: { display: 'flex', flexDirection: 'column', gap: 24 } },
        groupes.map((g) => {
          const lot = visibles.filter((e) => e.group === g.id)
          if (lot.length === 0) return null
          return h('section', { key: g.id, 'data-kb': 'tool-group-' + g.id, style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
              h('h2', { className: 'kbo-groupe', style: { margin: 0, display: 'flex', alignItems: 'center', gap: 8 } }, g.label, h('span', { className: 'kbt2-seg-n' }, String(lot.length))),
              h('span', { style: legende }, g.aide)),
            g.id === 'ext' ? kbt2Assistants() : null,
            grille(lot))
        }),
        (autres.length > 0 ? h('section', { key: 'other', 'data-kb': 'tool-group-other' }, grille(autres)) : null))
      // État vide utile : il dit pourquoi la liste est vide et propose la sortie.
      const vide = h('div', { className: 'kb9-empty', 'data-kb': 'tool-empty', style: colonne },
        h('span', null, entries.length === 0
          ? kbToolsTxt({ fr: 'Aucun outil n’est déclaré pour ce profil.', en: 'No tools are declared for this profile.' })
          : kbToolsTxt({ fr: 'Aucun outil dans cette catégorie.', en: 'No tools in this category.' })),
        (entries.length === 0
          ? h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-reload', onClick: () => load(prof) }, kbToolsTxt({ fr: 'Relire l’état', en: 'Reload state' }))
          : h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-show-all', onClick: () => setFiltre('all') }, kbt('kbui.showall'))))
      return h('div', { className: 'kbt2-sec' },
        entete(),
        // ① Profil ciblé : sélecteur + fichier de config écrit (les deux vont
        // ensemble — changer de profil change le fichier), puis le bilan chiffré.
        // (a column that wraps stretches its rows to their content width, not to its own: the config path pushed the copy
        // button 36 px past the card on a phone and the page scrolled sideways: no wrap here.)
        h('section', { className: 'kbt2-stat kb-tech', 'data-kb': 'tool-profile', 'aria-busy': st.state === 'loading' ? 'true' : 'false', style: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch', gap: 12 } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minWidth: 0 } },
            h('label', { className: 'kbt2-profil' }, kbe('Profile'),
              h('select', { value: prof === null ? '' : prof, onChange: (ev) => setProf(ev.target.value === '' ? null : ev.target.value) },
                [h('option', { key: '__auto', value: '' }, String(data.profile) + ' · ' + kbe('detected'))].concat(liste.map((n) => h('option', { key: n, value: n }, n))))),
            h('span', { className: 'kbt2-sep' }),
            h('span', { className: 'kbt2-patch', style: { flex: '1 1 160px', minWidth: 0 }, title: patch },
              kbe('Config') + (kbLangResolve() === 'kybernos' ? ' : ' : ': ') + (patch.length > 0 ? patch : '—')),
            h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-copy-patch', disabled: patch.length === 0, 'aria-label': kbe('Copy the config file path'), title: kbe('Copy the config file path'), onClick: () => copier(patch) }, Icon('copy', 14))),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 12, borderTop: '1px solid var(--dsw-alias-border-l1)' } },
            h('span', { className: 'kbt2-chip ok', 'data-kb': 'tool-count-active',
              title: kbToolsTxt({ fr: 'Outils montés dont les fonctions sont exposées au modèle.', en: 'Mounted tools whose functions are exposed to the model.' }) }, h('span', { className: 'kbt2-dot' }), kbe('Active', 'Actifs') + ' ' + String(actifs.length)),
            (coupes.length > 0 ? h('span', { className: 'kbt2-chip', 'data-kb': 'tool-count-off',
              title: kbToolsTxt({ fr: 'Dans le profil mais désactivés : Kybernos ne les charge pas, rien n’est désinstallé.', en: 'In the profile but switched off: Kybernos does not load them, nothing is uninstalled.' }) }, h('span', { className: 'kbt2-dot' }), kbToolsTxt({ fr: 'Désactivés ', en: 'Disabled ' }) + String(coupes.length)) : null),
            h('span', { className: 'kbt2-chip warn', 'data-kb': 'tool-count-todo',
              title: kbToolsTxt({ fr: 'Outils connus et supportés, pas encore montés dans ce profil.', en: 'Known, supported tools not mounted in this profile yet.' }) }, h('span', { className: 'kbt2-dot' }), kbe('To install') + ' ' + String(aInstaller.length)),
            h('span', { className: 'kbt2-chip', 'data-kb': 'tool-count-tools',
              title: kbToolsTxt({ fr: 'Nombre de fonctions que ces outils ajoutent au contexte du modèle.', en: 'Number of functions these tools add to the model’s context.' }) }, String(totalOutils) + ' ' + kbe('tools exposed to the model')),
            (st.state === 'loading' ? h('span', { style: legende, 'aria-live': 'polite' }, kbt('kbui.loading')) : null))),
        // ② Raccourci recommandé, isolé et expliqué (avant : coincé au bout de la rangée de compteurs).
        h('section', { className: 'kbt2-stat', 'data-kb': 'tool-preset-box' },
          h('div', { style: { flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 } },
            h('span', { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, kbToolsTxt({ fr: 'Réglage recommandé', en: 'Recommended setup' })),
            h('span', { style: legende }, kbToolsTxt({ fr: 'Kaby peut naviguer sur le web et se servir des apps de cet ordinateur.', en: 'Kaby can browse the web and use the apps of this computer.' }))),
          h('button', { type: 'button', className: 'kb8-primary', disabled: busy !== null, 'data-kb': 'tool-preset', onClick: preset },
            Icon('sparkles', 14), ' ' + kbToolsTxt({ fr: 'Utiliser ce réglage', en: 'Use this setup' }), h('span', { className: 'kbt2-preset-sub' }, 'Browser + Computer Use'))),
        // ③ Retours : message refermable, aperçu titré avec l écriture à portée de main.
        (note !== null ? h('div', { className: 'kbo-note ' + (note.tone === 'err' ? 'err' : 'ok'), role: note.tone === 'err' ? 'alert' : 'status', 'data-kb': 'tool-note', style: { display: 'flex', alignItems: 'center', gap: 10 } },
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } }, String(note.texte)),
          h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-note-close', onClick: () => setNote(null) }, kbt('kbui.close'))) : null),
        (apercu !== null ? h('section', { 'data-kb': 'tool-preview', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: { flex: '1 1 auto', minWidth: 0, fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
              kbToolsTxt({ fr: 'Aperçu à blanc', en: 'Dry-run preview' }) + ' · ' + nomDe(apercu.family)),
            h('button', { type: 'button', className: 'kb8-primary', disabled: busy !== null, 'data-kb': 'tool-preview-apply', onClick: () => envoyer(apercu.family, 'install', false) },
              busy === apercu.family + ':install' ? kbe('Installing…') : kbe('Install & configure')),
            h('button', { type: 'button', className: 'kbo-btn', 'data-kb': 'tool-preview-close', onClick: () => setApercu(null) }, kbt('kbui.close'))),
          h('pre', { className: 'kbo-apercu' }, String(apercu.js.path) + '\n' + String(apercu.js.block))) : null),
        // ④ Catalogue : filtre par type à gauche, vue cartes/liste à droite.
        h('div', { className: 'kbt2-barre', style: { justifyContent: 'space-between' } },
          h('div', { className: 'kbt2-seg', role: 'group', 'aria-label': kbe('Filter by type'), 'data-kb': 'tool-filters' },
            segBouton('all', kbe('All', 'Tout'), entries.length),
            segBouton('exp', kbToolsTxt({ fr: 'Expérimental', en: 'Experimental' }), entries.filter((e) => e.group === 'exp').length),
            segBouton('ext', kbToolsTxt({ fr: 'Externe', en: 'External' }), entries.filter((e) => e.group === 'ext').length)),
          h('div', { className: 'kbt2-seg', role: 'group', 'aria-label': kbe('View'), 'data-kb': 'tool-view' },
            h('button', { type: 'button', className: 'kbt2-seg-btn' + (vueCartes === true ? ' on' : ''), 'aria-pressed': vueCartes === true, onClick: () => tbTools[1]({ viewMode: 'cards' }) }, Icon('grid', 15), ' ' + kbt('kbui.cards')),
            h('button', { type: 'button', className: 'kbt2-seg-btn' + (vueCartes === true ? '' : ' on'), 'aria-pressed': vueCartes !== true, onClick: () => tbTools[1]({ viewMode: 'list' }) }, Icon('list', 15), ' ' + kbt('kbui.list')))),
        (visibles.length === 0 ? vide : (vueCartes === true
          ? (filtre === 'all' ? vueGroupee() : h(React.Fragment, null, filtre === 'ext' ? kbt2Assistants() : null, grille(visibles)))
          : h(React.Fragment, null, filtre !== 'exp' ? kbt2Assistants() : null, h('div', { className: 'kbt2-liste' },
            h('div', { className: 'kbt2-lhead' },
              h('span', null, kbt('kbui.col.name')),
              h('span', null, kbe('Status')),
              h('span', null, kbt('kbui.tools')),
              h('span', { className: 'kbt2-l-droite' }, kbe('Action'))),
            visibles.map((e) => kbt2Row(e, data.profile, totalOutils)),
            h('div', { className: 'kbt2-lfoot' },
              h('span', { className: 'kbt2-l-titre' }, kbe('Total shown')),
              h('span', { className: 'kbt2-l-note' }, plusLourd !== null ? String(plusLourd.label) + kbfSep() + String(Math.round((plusLourd.toolCount / totalOutils) * 100)) + kbToolsTxt({ fr: ' % des outils', en: '% of the tools' }) : ''),
              h('span', { className: 'kbt2-l-total' }, String(visibles.reduce((n, e) => n + (e.mounted === true && e.disabled !== true && e.toolCount > 0 ? e.toolCount : 0), 0)))))))))
    }
    // KB-MARKET-PURE-BEGIN
    // The listing's pure helpers (A7-theme-marketplace): the cards A6's catalogue route answers, the four levels it computed, the kit
    // sentence of A6's plan, the three honest states, the install gate and the report. No React, no fetch, no host helper, no key and
    // no hashing: the level a card carries is the one the verifier put on the route, and a card only CITES its archive's sha256 as a
    // field (M8: naming the ways to hash or to check a signature is what makes the circle, the field is data).
    // test-theme-market.mjs imports this block alone (the KB-OB-CORE idiom, scripts/test-onboarding.mjs:14-18), so every text is a
    // `[fr, en]` row and nothing here reads the client factory's scope.
    // A card draws the embedded manifest's own words, labelled (build contract 4). It carries no accent, no tagline and no kit count:
    // those live inside a package the person has not installed yet (INT4, INT5) and they appear in the report, from A6's plan.
    const marketSay = (row, lang) => {
      if (Array.isArray(row)) {
        const text = row[lang === 'fr' ? 0 : 1]
        return typeof text === 'string' ? text : ''
      }
      return typeof row === 'string' ? row : ''
    }
    /** A manifest field, verbatim: a plain string, or its `{ fr, en }` text (English outside French, then the other one). */
    const marketField = (value, lang) => {
      if (typeof value === 'string') return value
      if (value === null || typeof value !== 'object') return ''
      const first = lang === 'fr' ? 'fr' : 'en'
      if (typeof value[first] === 'string') return value[first]
      const other = first === 'fr' ? 'en' : 'fr'
      return typeof value[other] === 'string' ? value[other] : ''
    }
    /** The four levels of plugin-contract.md:415-421, in the order the contract states them. */
    const LEVELS = ['official', 'verified', 'community', 'local']
    const LEVEL_LABEL = {
      official: ['Officiel', 'Official'],
      verified: ['Vérifié', 'Verified'],
      community: ['Communauté', 'Community'],
      local: ['Développement local', 'Local development'],
    }
    // A chip's `title`: short enough to be read, and never a claim the route did not carry.
    const LEVEL_HELP = {
      official: ['Publication de Kybernos, signée par sa clé.', 'Shipped by Kybernos, signed with its key.'],
      verified: ['Cette version précise a été relue et contresignée.', 'This exact version was reviewed and countersigned.'],
      community: ['Signature de son auteur, sans relecture.', 'Its author signed it; nobody reviewed it.'],
      local: ['Un dossier de cet ordinateur.', 'A folder of this computer.'],
    }
    /** The label of a level: the four names above, or the raw string when the route sent one nobody knows (never mapped to a nicer one). */
    const marketLevelLabel = (level, lang) => {
      const row = LEVEL_LABEL[level]
      if (row !== undefined) return marketSay(row, lang)
      const raw = typeof level === 'string' ? level : ''
      return raw !== '' ? raw : marketSay(['Niveau inconnu', 'Unknown level'], lang)
    }
    const marketLevelHelp = (level, lang) => {
      const row = LEVEL_HELP[level]
      return row === undefined ? marketSay(['Le niveau que le vérificateur a rendu.', 'The level the verifier answered.'], lang) : marketSay(row, lang)
    }
    /** How many items a kit count holds: A6's plan gives a number, an older answer a list. */
    const marketCount = (value) => {
      if (typeof value === 'number' && isFinite(value)) return Math.max(0, Math.floor(value))
      if (Array.isArray(value)) return value.length
      return 0
    }
    const KIT_ONE = {
      skills: ['1 compétence', '1 skill'],
      teams: ['1 équipe', '1 team'],
      automations: ['1 automatisation', '1 automation'],
    }
    const KIT_MANY = {
      skills: ['{n} compétences', '{n} skills'],
      teams: ['{n} équipes', '{n} teams'],
      automations: ['{n} automatisations', '{n} automations'],
    }
    /** The kit sentence of A6's plan: plural per language, a zero count omitted, « Adds no kit yet » when the kit is empty. */
    const kitLine = (kit, lang) => {
      const k = kit !== null && typeof kit === 'object' ? kit : {}
      const parts = []
      for (const kind of ['skills', 'teams', 'automations']) {
        const n = marketCount(k[kind])
        if (n === 0) continue
        parts.push(marketSay(n === 1 ? KIT_ONE[kind] : KIT_MANY[kind], lang).replace('{n}', String(n)))
      }
      if (parts.length === 0) return marketSay(['N’ajoute encore rien au kit', 'Adds no kit yet'], lang)
      const list = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + marketSay([' et ', ' and '], lang) + parts[parts.length - 1]
      return marketSay(['Ajoute ', 'Adds '], lang) + list
    }
    /**
     * A6's answer (its GET /kybernos/themes) as cards, in the answer's order (the catalogue's own, INT3): the manifest's words as
     * the route sends them — FLAT (`name`/`description` as `{ fr, en }`, `author`, `licence`), never a `manifest` object the route
     * does not emit (F-27) — and the level the verifier computed, copied as it came, never computed, never defaulted to a
     * flattering one. An entry the verifier refused (yanked, revoked) or left without an id or a version makes no card: that is
     * the route's `refused` business.
     */
    const marketCards = (view, lang) => {
      if (view === null || typeof view !== 'object' || view.ok !== true || !Array.isArray(view.themes)) return []
      const out = []
      for (const entry of view.themes) {
        if (entry === null || typeof entry !== 'object') continue
        const id = typeof entry.id === 'string' ? entry.id : ''
        const version = typeof entry.version === 'string' ? entry.version : ''
        if (id === '' || version === '') continue
        const level = typeof entry.level === 'string' ? entry.level : ''
        // Unlisted is DSH's own door, not a marketplace level (plugin-contract.md:415-421): a catalogue entry never carries it.
        if (level === 'yanked' || level === 'revoked' || level === 'unlisted') continue
        const arc = entry.archive !== null && typeof entry.archive === 'object' ? entry.archive : {}
        const author = entry.author !== null && typeof entry.author === 'object'
          ? (entry.author.name !== undefined ? entry.author.name : entry.author.id)
          : entry.author
        out.push({
          id,
          version,
          name: marketField(entry.name, lang),
          description: marketField(entry.description, lang),
          author: marketField(author, lang),
          license: typeof entry.licence === 'string' ? entry.licence : '',
          level,
          source: typeof entry.source === 'string' ? entry.source : '',
          sha256: typeof arc.sha256 === 'string' ? arc.sha256 : '',
          size: typeof arc.size === 'number' ? arc.size : null,
          // The archive as the route sent it: the install gate (an archive hash) and A6's seam are handed the card itself, so no
          // second display record is minted for the click.
          archive: {
            url: typeof arc.url === 'string' ? arc.url : '',
            sha256: typeof arc.sha256 === 'string' ? arc.sha256 : '',
            size: typeof arc.size === 'number' ? arc.size : null,
          },
        })
      }
      return out
    }
    /** The « N entries were left out » line, when the verifier refused something (drawn with the cards too: V6). */
    const marketLeftOut = (view, lang) => {
      const refused = view !== null && typeof view === 'object' && Array.isArray(view.refused) ? view.refused : []
      if (refused.length === 0) return null
      const row = refused.length === 1 ? ['1 entrée écartée', '1 entry was left out'] : ['{n} entrées écartées', '{n} entries were left out']
      return marketSay(row, lang).replace('{n}', String(refused.length))
    }
    /** The refused lines, as the route sent them: an id and the verifier's own error code, never a sentence we invent. */
    const marketRefusals = (view) => {
      const refused = view !== null && typeof view === 'object' && Array.isArray(view.refused) ? view.refused : []
      const out = []
      for (const r of refused) {
        if (r === null || typeof r !== 'object') continue
        const code = typeof r.code === 'string' ? r.code : (typeof r.error === 'string' ? r.error : (typeof r.reason === 'string' ? r.reason : ''))
        const id = typeof r.id === 'string' ? r.id : ''
        if (id === '' && code === '') continue
        out.push({ id, code })
      }
      return out
    }
    /**
     * The three honest states, distinct on purpose: no source configured yet, a source that lists nothing, a source the verifier
     * refuses. `data-state` carries which one. A state never shows a card, a card never shows a state (a `null` here means « draw the
     * cards »); a failed READ is not one of these three and stays the page's own line.
     */
    const marketState = (view, lang) => {
      if (view === null || typeof view !== 'object' || view.ok !== true) return null
      if (marketCards(view, lang).length > 0) return null
      const sources = Array.isArray(view.sources) ? view.sources : []
      const state = sources.length === 0 ? 'no-source' : (marketRefusals(view).length > 0 ? 'refused' : 'empty')
      const row = state === 'no-source'
        ? ['Aucune source configurée pour l’instant.', 'No source configured yet.']
        : (state === 'empty'
          ? ['Cette source ne liste aucun modèle.', 'This source lists no template.']
          : ['Ce catalogue ne peut pas être vérifié.', 'This catalogue cannot be verified.'])
      return { state, text: marketSay(row, lang), leftOut: marketLeftOut(view, lang), leftOutCount: marketRefusals(view).length, refusals: marketRefusals(view) }
    }
    /** What A6's installer needs from an entry, and nothing else: an id, a version, the archive's hash (A6 §flow). */
    const marketInstallable = (entry) => {
      if (entry === null || typeof entry !== 'object') return { ok: false, reason: 'incomplete' }
      const level = typeof entry.level === 'string' ? entry.level : ''
      if (level === 'yanked' || level === 'revoked') return { ok: false, reason: 'refused' }
      const id = typeof entry.id === 'string' ? entry.id : ''
      const version = typeof entry.version === 'string' ? entry.version : ''
      const hash = entry.archive !== null && typeof entry.archive === 'object' && typeof entry.archive.sha256 === 'string' ? entry.archive.sha256 : ''
      if (id === '' || version === '' || hash === '') return { ok: false, reason: 'incomplete' }
      return { ok: true }
    }
    /**
     * ONE click, ONE call, to A6's seam and to nothing else (M3, M7): the argument is frozen on both ends — `{ source: 'catalogue', id,
     * version }` — and the installer is A6's. Only ever called from the click, so a mount makes zero calls. Never throws: an absent
     * installer, a refused entry and a seam that throws each come back as a reason the card can explain.
     */
    const marketInstall = (entry, install) => {
      try {
        const gate = marketInstallable(entry)
        if (gate.ok !== true) return { ok: false, error: gate.reason === 'refused' ? 'refused' : 'incomplete' }
        if (typeof install !== 'function') return { ok: false, error: 'no-installer' }
        const answer = install({ source: 'catalogue', id: entry.id, version: entry.version })
        // A6's seam is asynchronous: its own refusal must not surface as an unhandled rejection of the page.
        if (answer !== null && typeof answer === 'object' && typeof answer.catch === 'function') answer.catch(() => {})
        return { ok: true, id: entry.id, version: entry.version }
      } catch (e) {
        return { ok: false, error: 'installer-failed' }
      }
    }
    /** The plan's name of one item, or '' (an item without a name is dropped from the report, never invented). */
    const marketNameOf = (item, lang) => {
      if (typeof item === 'string') return item.trim()
      if (item === null || typeof item !== 'object') return ''
      return marketField(item.name, lang).trim()
    }
    /**
     * The report of one click, in A6's own vocabulary (`kbThApply` answers a count; an older answer a list of named items): the style
     * row with the plan's accent (INT4), the kit counts (INT5), then what was added, skipped and failed. The published seam answers
     * `{ ok, id, version, report }` (client.js:26192), so the counters are read from `report`; a caller that hands the report
     * itself is still read (F-27).
     */
    const marketReport = (result, plan, lang) => {
      const whole = result !== null && typeof result === 'object' ? result : {}
      const r = whole.report !== null && typeof whole.report === 'object' ? whole.report : whole
      const p = plan !== null && typeof plan === 'object' ? plan : {}
      const rows = []
      const style = p.style !== null && typeof p.style === 'object' ? p.style : null
      if (style !== null && typeof style.id === 'string' && style.id !== '') {
        const settings = style.settings !== null && typeof style.settings === 'object' ? style.settings : {}
        rows.push({ kind: 'style', text: marketSay(['Style', 'Style'], lang), id: style.id, acc: typeof settings.acc === 'string' ? settings.acc : '' })
      }
      if (p.kit !== null && typeof p.kit === 'object') rows.push({ kind: 'kit', text: kitLine(p.kit, lang) })
      const push = (kind, one, many, value) => {
        if (typeof value === 'number' && isFinite(value) && value > 0) {
          const n = Math.floor(value)
          rows.push({ kind, count: n, text: marketSay(n === 1 ? one : many, lang).replace('{n}', String(n)) })
          return
        }
        if (!Array.isArray(value)) return
        for (const item of value) {
          const name = marketNameOf(item, lang)
          if (name !== '') rows.push({ kind, text: name })
        }
      }
      push('added', ['1 élément ajouté', '1 item added'], ['{n} éléments ajoutés', '{n} items added'], r.added)
      push('skipped', ['1 élément ignoré', '1 item skipped'], ['{n} éléments ignorés', '{n} items skipped'], r.skipped)
      push('failed', ['1 étape en échec', '1 step failed'], ['{n} étapes en échec', '{n} steps failed'], r.failed)
      return { rows }
    }
    /* ── The sources row (A6:41 + INT5). Configuration, so it lives in Settings: a bounded list of https addresses (A6:289), each
     * with the key the person pinned, read from A6's own answer and written through A6's own route (`source-add` / `source-remove`,
     * theme-installer.mjs:684-702) — never a second path, never a file of its own. Everything that comes from an added source is
     * Community level (plugin-contract.md:470-473), and the key is shown with its warning. ── */
    const MARKET_SOURCES_MAX = 3
    const MARKET_KEY_ID_MAX = 64
    const MARKET_KEY_PEM_MAX = 4000
    /** The route's bounded source list, read as it came: `{ url, keyId, pinned }` per entry; the route never sends the key back. */
    const marketSources = (view) => {
      const list = view !== null && typeof view === 'object' && Array.isArray(view.sources) ? view.sources : []
      const out = []
      for (const s of list) {
        if (s === null || typeof s !== 'object') continue
        const url = typeof s.url === 'string' ? s.url.trim() : ''
        if (url === '') continue
        out.push({ url, keyId: typeof s.keyId === 'string' ? s.keyId : '', pinned: s.pinned === true })
      }
      return out
    }
    /** The route's own https rule, checked in place so a typo costs no round-trip (the route still decides, and stays the only guard). */
    const marketSourceUrlOk = (url) => /^https:\/\/[^\s]{1,2000}$/.test(String(url === null || url === undefined ? '' : url).trim())
    /** The body `source-add` takes, exactly the route's shape; `null` when the address is not one (nothing is sent). */
    const marketSourceAdd = (url, key) => {
      const u = String(url === null || url === undefined ? '' : url).trim()
      if (marketSourceUrlOk(u) !== true) return null
      const body = { action: 'source-add', url: u }
      const k = key !== null && typeof key === 'object' ? key : null
      if (k !== null) {
        const keyId = typeof k.keyId === 'string' ? k.keyId.trim() : ''
        const pem = typeof k.pem === 'string' ? k.pem.trim() : ''
        if (keyId !== '' && keyId.length <= MARKET_KEY_ID_MAX && pem !== '' && pem.length <= MARKET_KEY_PEM_MAX) body.key = { keyId, pem }
      }
      return body
    }
    /** The body `source-remove` takes; `null` for no address. */
    const marketSourceRemove = (url) => {
      const u = String(url === null || url === undefined ? '' : url).trim()
      return u === '' ? null : { action: 'source-remove', url: u }
    }
    /** The route's own refusal of a source write, in the person's words; an unknown code is shown as it came, never hidden. */
    const marketSourceError = (answer, lang) => {
      const code = answer !== null && typeof answer === 'object' && typeof answer.error === 'string' ? answer.error : ''
      if (code === 'an https address is expected') return marketSay(['Une adresse https est attendue.', 'An https address is expected.'], lang)
      if (code === 'too-many-sources') return marketSay(['Trois sources au maximum.', 'Three sources at most.'], lang)
      if (code === '') return marketSay(['La source n’a pas été enregistrée.', 'The source was not saved.'], lang)
      return code
    }
    // KB-MARKET-PURE-END

    // KB-MARKET-UI-BEGIN
    // The listing (A7's venue, INT1, INT2): ONE component, drawn inside A6's Themes page and in its own Settings section, from the ONE
    // read A6 publishes. It never reads a catalogue document, never checks a signature, never writes the profile and never applies a
    // style: the click hands `{ source: 'catalogue', id, version }` to A6's seam (M7) and the report draws A6's plan.
    const kbMarketLang = () => {
      try {
        const raw = kbLangResolve()
        const s = String(raw === null || raw === undefined ? '' : raw)
        return s === 'kybernos' || s.split(/[-_]/)[0] === 'fr' ? 'fr' : 'en'
      } catch (e) { return 'en' }
    }
    const kbMarketSeam = () => {
      try { return typeof window !== 'undefined' && typeof window.__KB_THEME_INSTALL__ === 'function' ? window.__KB_THEME_INSTALL__ : null } catch (e) { return null }
    }
    const kbMarketReasonText = (answer, lang) => {
      const error = answer !== null && typeof answer === 'object' && typeof answer.error === 'string' ? answer.error : ''
      if (error === 'no-installer') return marketSay(['Aucun installateur n’est chargé sur cette page.', 'No installer is loaded on this page.'], lang)
      if (error === 'incomplete') return marketSay(['Cette entrée n’a pas d’archive vérifiée à installer.', 'This entry has no verified archive to install.'], lang)
      if (error === 'refused') return marketSay(['Le vérificateur a écarté cette entrée.', 'The verifier refused this entry.'], lang)
      if (error === 'installer-failed') return marketSay(['L’installateur n’a pas répondu.', 'The installer did not answer.'], lang)
      return error
    }
    /**
     * The Settings row of the catalogue sources (A6:41 "a bounded field row in Settings, not on the page", INT5, A6:289): the list,
     * an add and a remove, data only. Every write is A6's own route (`source-add` / `source-remove` through `kbThApi`, the same door
     * the page reads) — no second path, no file of its own, and the listing beside it never adds or removes a source. The fields are
     * bounded (https, at most three sources, capped key fields), and the pinned key is shown with its warning. Mounts make no call.
     */
    const KbMarketSources = (props) => {
      const p = props !== null && props !== undefined && typeof props === 'object' ? props : {}
      const lang = p.lang === 'fr' ? 'fr' : 'en'
      const say = (row) => marketSay(row, lang)
      const sources = marketSources(p.view)
      const reload = typeof p.reload === 'function' ? p.reload : null
      const [url, setUrl] = React.useState('')
      const [keyId, setKeyId] = React.useState('')
      const [pem, setPem] = React.useState('')
      const [busy, setBusy] = React.useState(null)
      const [note, setNote] = React.useState(null)
      const full = sources.length >= MARKET_SOURCES_MAX
      const ready = marketSourceUrlOk(url) === true && full === false && busy === null
      // The route door A6 already publishes for the page: same origin, same signed session, no new fetch of our own.
      const route = (body) => {
        try { return typeof kbThApi === 'function' ? kbThApi(body) : Promise.resolve(null) } catch (e) { return Promise.resolve(null) }
      }
      const answerOf = (answer, done) => {
        if (answer !== null && typeof answer === 'object' && answer.ok === true) {
          setUrl('')
          setKeyId('')
          setPem('')
          setNote({ tone: 'ok', text: done })
        } else setNote({ tone: 'err', text: marketSourceError(answer, lang) })
        // The route's answer is the truth: re-read it rather than patching the list from what we just sent.
        if (reload !== null) reload()
      }
      const addSource = async () => {
        const body = marketSourceAdd(url, { keyId, pem })
        if (body === null || busy !== null || full) return
        setBusy('add')
        const answer = await route(body)
        setBusy(null)
        answerOf(answer, say(['Source ajoutée.', 'Source added.']))
      }
      const removeSource = async (source) => {
        const body = marketSourceRemove(source.url)
        if (body === null || busy !== null) return
        setBusy('remove')
        const answer = await route(body)
        setBusy(null)
        answerOf(answer, say(['Source retirée : les thèmes déjà installés restent.', 'Source removed: the themes already installed stay.']))
      }
      const pin = (s) => s.pinned === true
        ? say(['Clé épinglée', 'Key pinned']) + (s.keyId !== '' ? ' · ' + s.keyId : '')
        : say(['Aucune clé épinglée : cette source n’est pas vérifiable.', 'No key pinned: this source cannot be verified.'])
      return h('section', { className: 'kbtm-src', 'data-kb': 'kb-market-sources' },
        h('div', { className: 'kbtm-src-head' },
          h('h3', { className: 'kbtm-src-title' }, say(['Sources du catalogue', 'Catalogue sources'])),
          h('span', { className: 'kbtm-src-count', 'data-kb': 'kb-market-sources-count' }, say(['{n} sur 3', '{n} of 3']).replace('{n}', String(sources.length)))),
        h('p', { className: 'kbtm-src-warn', 'data-kb': 'kb-market-sources-warn' }, say([
          'Un catalogue que tu ajoutes est lu avec sa propre clé, épinglée à la première utilisation et affichée ci-dessous : tout ce qui en vient est de niveau Communauté, et retirer la source retire cette confiance — jamais les modèles déjà installés.',
          'A catalogue you add is read with its own key, pinned on first use and shown below: everything that comes from it is Community level, and removing the source drops that trust — never the templates already installed.'])),
        (sources.length === 0 ? null
          : h('ul', { className: 'kbtm-src-list', 'data-kb': 'kb-market-sources-list' }, sources.map((s) => h('li', { key: s.url, className: 'kbtm-src-row', 'data-kb': 'kb-market-source' },
            h('code', { className: 'kbtm-src-url', title: s.url }, s.url),
            h('span', { className: 'kbtm-src-pin', 'data-pinned': s.pinned === true ? '1' : '0' }, pin(s)),
            h('button', { type: 'button', className: 'kbtm-src-del', 'data-kb': 'kb-market-source-remove', disabled: busy !== null, onClick: () => removeSource(s) }, say(['Retirer', 'Remove'])))))),
        h('div', { className: 'kbtm-src-add' },
          h('label', { className: 'kbtm-src-field kbtm-src-wide' },
            h('span', null, say(['Adresse https du catalogue', 'Catalogue https address'])),
            h('input', { type: 'url', className: 'kbtm-src-in', 'data-kb': 'kb-market-source-url', value: url, maxLength: 2000, placeholder: 'https://example.org/catalogue.json', disabled: full, onChange: (e) => setUrl(e.target.value) })),
          h('details', { className: 'kbtm-src-adv kbtm-src-wide', 'data-kb': 'kb-market-source-adv' },
            h('summary', null, say(['Épingler une clé (avancé)', 'Pin a key (advanced)'])),
            h('div', { className: 'kbtm-src-advgrid' },
              h('label', { className: 'kbtm-src-field' },
                h('span', null, say(['Identifiant de la clé', 'Key id'])),
                h('input', { type: 'text', className: 'kbtm-src-in', 'data-kb': 'kb-market-source-keyid', value: keyId, maxLength: MARKET_KEY_ID_MAX, placeholder: 'cat-1', disabled: full, onChange: (e) => setKeyId(e.target.value) })),
              h('label', { className: 'kbtm-src-field kbtm-src-wide' },
                h('span', null, say(['Clé publique du catalogue (facultative)', 'Catalogue public key (optional)'])),
                h('textarea', { className: 'kbtm-src-in kbtm-src-pem', 'data-kb': 'kb-market-source-pem', value: pem, maxLength: MARKET_KEY_PEM_MAX, rows: 2, placeholder: '-----BEGIN PUBLIC KEY-----', disabled: full, onChange: (e) => setPem(e.target.value) })))),
          h('button', { type: 'button', className: 'kbm-btn kbtm-src-submit kbtm-primary', 'data-kb': 'kb-market-source-add', disabled: ready !== true, onClick: addSource },
            full === true ? say(['Trois sources au maximum', 'Three sources at most']) : (busy === 'add' ? say(['Ajout…', 'Adding…']) : say(['Ajouter la source', 'Add the source'])))),
        (note === null ? null : h('p', { className: note.tone === 'err' ? 'kbtm-src-note kbtm-src-err' : 'kbtm-src-note', role: note.tone === 'err' ? 'alert' : 'status', 'data-kb': 'kb-market-sources-note' }, String(note.text))))
    }
    // Settings › Templates, « From a folder »: the path is checked as it is typed (the host reads the folder and answers what is in it, nothing is installed), then
    // one button adds it through DSH's manager and hands over to the gallery, where its plan opens.
    const KbTplFolder = (props) => {
      const lang = props.lang === 'fr' ? 'fr' : 'en'
      const say = (row) => marketSay(row, lang)
      const [folder, setFolder] = React.useState('')
      const [check, setCheck] = React.useState({ phase: 'idle' })
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [recent] = React.useState(() => kbThRecent())
      const seq = React.useRef(0)
      React.useEffect(() => {
        const path = folder.trim()
        setError(null)
        if (path === '') { setCheck({ phase: 'idle' }); return undefined }
        setCheck({ phase: 'checking' })
        const mine = seq.current + 1
        seq.current = mine
        const timer = setTimeout(async () => {
          const answer = await kbThApi({ action: 'stage', folder: path })
          if (mine !== seq.current) return
          if (kbThPlain(answer) && answer.ok === true && kbThPlain(answer.stage)) setCheck({ phase: 'ok', stage: answer.stage, preview: kbThPlain(answer.preview) ? answer.preview : null })
          else setCheck({ phase: 'refused', reason: kbThReasonWords(answer) })
        }, 450)
        return () => clearTimeout(timer)
      }, [folder])
      const add = async () => {
        if (check.phase !== 'ok' || busy) return
        setBusy(true)
        setError(null)
        const r = await kbThBringIn({ action: 'stage', folder: folder.trim() })
        setBusy(false)
        if (r.ok !== true) { setError(r.error); return }
        kbThRemember(folder.trim())
        kbThPending.id = r.id
        try { window.__KB_OPEN__({ view: 'themes' }) } catch (e) { setError(say(['Ajouté. Ouvre les thèmes pour voir le plan.', 'Added. Open the themes to see the plan.'])) }
      }
      const text = (v) => (kbThPlain(v) ? (typeof v[lang] === 'string' && v[lang] !== '' ? v[lang] : (typeof v.en === 'string' ? v.en : '')) : (typeof v === 'string' ? v : ''))
      const pv = check.phase === 'ok' ? check.preview : null
      const stageName = check.phase === 'ok' ? text(check.stage.name) : ''
      const needs = pv !== null && Array.isArray(pv.needs) ? pv.needs.filter((id) => typeof id === 'string').map((id) => (KB_TH_PLUGINS[id] !== undefined ? KB_TH_PLUGINS[id].name : id)) : []
      const adds = []
      if (pv !== null && kbThPlain(pv.adds)) {
        const unit = {
          skills: (n) => (n === 1 ? say(['compétence', 'skill']) : say(['compétences', 'skills'])),
          teams: (n) => (n === 1 ? say(['équipe d’agents IA', 'AI agent team']) : say(['équipes d’agents IA', 'AI agent teams'])),
          automations: (n) => (n === 1 ? say(['automatisation', 'automation']) : say(['automatisations', 'automations'])),
          connectors: (n) => (n === 1 ? say(['connecteur', 'connector']) : say(['connecteurs', 'connectors'])),
        }
        for (const k of Object.keys(unit)) {
          const n = pv.adds[k]
          if (Number.isInteger(n) && n > 0) adds.push(String(n) + ' ' + unit[k](n))
        }
      }
      return h('div', { className: 'kbtm-folder', 'data-kb': 'kb-tpl-folder' },
        h('label', { className: 'kbtm-src-field' },
          h('span', null, say(['Dossier sur cet ordinateur', 'Folder on this computer'])),
          h('input', { type: 'text', className: 'kbtm-src-in kbtm-folder-in', 'data-kb': 'kb-tpl-folder-path', value: folder, spellCheck: false, autoCapitalize: 'off', autoCorrect: 'off', placeholder: '~/themes/acme-vet-clinic', 'aria-describedby': 'kbtm-folder-hint', onChange: (e) => setFolder(e.target.value) })),
        h('p', { id: 'kbtm-folder-hint', className: 'kbtm-note' }, say(['Le chemin complet, par exemple ~/themes/clinique-veto. Il est vérifié pendant que tu le tapes ; rien n’est installé avant ton clic.', 'The whole path, for example ~/themes/acme-vet-clinic. It is checked as you type; nothing is installed before you click.'])),
        (recent.length > 0 && folder.trim() === '' ? h('div', { className: 'kbtm-recent', 'data-kb': 'kb-tpl-recent' },
          h('span', { className: 'kbtm-note' }, say(['Récents', 'Recent'])),
          recent.map((r) => h('button', { key: r, type: 'button', className: 'kbtm-chip', title: r, onClick: () => setFolder(r) }, r))) : null),
        (check.phase === 'checking' ? h('p', { className: 'kbtm-note', 'data-kb': 'kb-tpl-checking', role: 'status' }, say(['Vérification du dossier…', 'Checking the folder…'])) : null),
        (check.phase === 'refused' ? h('p', { className: 'kbtm-src-note kbtm-src-err', 'data-kb': 'kb-tpl-refused', role: 'alert' }, check.reason) : null),
        (check.phase === 'ok' ? h('div', { className: 'kbtm-preview', 'data-kb': 'kb-tpl-preview', role: 'status' },
          h('div', { className: 'kbtm-cardhead' },
            h('span', { className: 'kbtm-prev-name' },
              (pv !== null && typeof pv.accent === 'string' ? h('span', { className: 'kbtm-swatch', 'aria-hidden': 'true', style: { background: pv.accent } }) : null),
              h('b', { className: 'kbtm-name' }, pv !== null && text(pv.name) !== '' ? text(pv.name) : (stageName !== '' ? stageName : check.stage.id))),
            h('span', { className: 'kbtm-level', 'data-level': 'local', title: marketLevelHelp('local', lang) }, marketLevelLabel('local', lang))),
          (pv !== null && text(pv.tagline) !== '' ? h('p', { className: 'kbtm-desc' }, text(pv.tagline)) : (pv !== null && text(pv.description) !== '' ? h('p', { className: 'kbtm-desc' }, text(pv.description)) : null)),
          h('div', { className: 'kbtm-facts' },
            h('span', null, check.stage.id),
            (typeof check.stage.version === 'string' ? h('span', null, 'v' + check.stage.version) : null)),
          (needs.length > 0 ? h('p', { className: 'kbtm-prev-line', 'data-kb': 'kb-tpl-needs' }, h('b', null, say(['Plugins dont il a besoin : ', 'Plugins it needs: '])), needs.join(' · ')) : null),
          (adds.length > 0 ? h('p', { className: 'kbtm-prev-line', 'data-kb': 'kb-tpl-adds' }, h('b', null, say(['Il ajoute : ', 'It adds: '])), adds.join(' · ')) : null)) : null),
        (error !== null ? h('p', { className: 'kbtm-src-note kbtm-src-err', 'data-kb': 'kb-tpl-error', role: 'alert' }, error) : null),
        h('div', { className: 'kbtm-actions' },
          h('button', { type: 'button', className: 'kbm-btn kbtm-install kbtm-primary', 'data-kb': 'kb-tpl-add', disabled: check.phase !== 'ok' || busy, onClick: add },
            busy ? say(['Ajout… (quelques secondes)', 'Adding… (a few seconds)']) : say(['Ajouter et voir le plan', 'Add and see the plan']))))
    }
    const KbThemesMarket = () => {
      const lang = kbMarketLang()
      const say = (row) => marketSay(row, lang)
      const [etat, setEtat] = React.useState({ phase: 'loading', view: null })
      const [occupe, setOccupe] = React.useState(null)
      const [reponses, setReponses] = React.useState({})
      const [motifs, setMotifs] = React.useState(false)
      const [tab, setTab] = React.useState('folder')
      // A6's route, once per mount and once after a click — never a cache, so a reload re-reads it.
      const relire = React.useCallback(() => {
        fetch('/kybernos/themes', { credentials: 'same-origin', cache: 'no-store' })
          .then((r) => (r.ok === true ? r.json() : null))
          .then((j) => setEtat(j !== null && typeof j === 'object' ? { phase: 'ready', view: j } : { phase: 'error', view: null }))
          .catch(() => setEtat({ phase: 'error', view: null }))
      }, [])
      React.useEffect(() => { relire() }, [relire])
      const installer = (entry) => {
        if (occupe !== null) return
        setOccupe(entry.id)
        const seam = kbMarketSeam()
        const tenu = { answer: null }
        const answer = marketInstall(entry, seam === null ? null : (arg) => { tenu.answer = seam(arg); return tenu.answer })
        const fixe = (extra) => setReponses((prev) => Object.assign({}, prev, { [entry.id]: Object.assign({}, answer, extra) }))
        fixe({ answer: tenu.answer })
        const fini = () => { setOccupe(null); relire() }
        if (tenu.answer !== null && typeof tenu.answer === 'object' && typeof tenu.answer.then === 'function') {
          tenu.answer.then((a) => fixe({ answer: a })).catch(() => fixe({ error: 'installer-failed' })).then(fini)
        } else { fini() }
      }
      const view = etat.phase === 'ready' ? etat.view : null
      const cards = etat.phase === 'ready' ? marketCards(view, lang) : []
      const state = etat.phase === 'ready' ? marketState(view, lang) : null
      const leftOut = etat.phase === 'ready' ? marketLeftOut(view, lang) : null
      const seamPresent = kbMarketSeam() !== null
      const plan = (answer) => (answer !== null && typeof answer === 'object' && answer.plan !== null && typeof answer.plan === 'object' ? answer.plan : null)
      const carte = (card) => {
        const gate = marketInstallable(card)
        const reponse = reponses[card.id] !== undefined ? reponses[card.id] : null
        const rows = reponse === null ? [] : marketReport(reponse.answer !== undefined && reponse.answer !== null ? reponse.answer : reponse, plan(reponse.answer), lang).rows
        const reportItems = rows.map((row, i) => h('li', { key: row.kind + i, className: 'kbtm-row ' + row.kind },
          (row.kind === 'style' && row.acc !== '' ? h('span', { className: 'kbtm-swatch', 'aria-hidden': 'true', style: { background: row.acc } }) : null),
          row.text))
        const why = gate.ok !== true ? marketSay(['Cette entrée n’a pas d’archive vérifiée à installer.', 'This entry has no verified archive to install.'], lang)
          : (seamPresent ? null : marketSay(['Aucun installateur n’est chargé sur cette page.', 'No installer is loaded on this page.'], lang))
        return h('article', { key: card.id, className: 'kbtm-card', 'data-kb': 'kb-market-card', 'data-level': card.level },
          h('div', { className: 'kbtm-cardhead' },
            h('b', { className: 'kbtm-name' }, card.name !== '' ? card.name : card.id),
            h('span', { className: 'kbtm-level', 'data-level': card.level, title: marketLevelHelp(card.level, lang) }, marketLevelLabel(card.level, lang))),
          (card.description !== '' ? h('p', { className: 'kbtm-desc' }, card.description) : null),
          h('div', { className: 'kbtm-facts' },
            (card.author !== '' ? h('span', null, marketSay(['Auteur', 'Author'], lang) + ' ' + card.author) : null),
            h('span', null, 'v' + card.version),
            (card.license !== '' ? h('span', null, card.license) : null)),
          h('div', { className: 'kbtm-actions' },
            h('button', {
              type: 'button',
              className: 'kbm-btn kbtm-install kbtm-primary',
              'data-kb': 'kb-market-install',
              'data-theme': card.id,
              disabled: gate.ok !== true || seamPresent !== true || occupe !== null,
              onClick: () => installer(card),
            }, occupe === card.id ? marketSay(['Installation…', 'Installing…'], lang) : marketSay(['Installer', 'Install'], lang))),
          (why !== null ? h('p', { className: 'kbtm-why', 'data-kb': 'kb-market-why' }, why) : null),
          (reponse !== null
            ? h('div', { className: 'kbtm-report', 'data-kb': 'kb-market-report' },
              h('b', null, marketSay(['Ce que l’installation a fait', 'What the install did'], lang)),
              (reponse.error !== undefined && reponse.error !== null ? h('p', { className: 'kbtm-why' }, kbMarketReasonText(reponse, lang)) : null),
              (reportItems.length === 0 ? null : h('ul', null, reportItems)))
            : null))
      }
      const tabButton = (id, label) => h('button', { key: id, type: 'button', role: 'tab', id: 'kbtm-tab-' + id, 'aria-selected': tab === id, 'aria-controls': 'kbtm-panel', className: 'kbtm-tab', 'data-kb': 'kb-tpl-tab-' + id, onClick: () => setTab(id) }, label)
      const catalogue = [
        h(KbMarketSources, { key: 'src', lang, view, reload: relire }),
        (etat.phase === 'loading' ? h('p', { key: 'ld', className: 'kbtm-note', 'data-kb': 'kb-market-loading' }, say(['Lecture du catalogue…', 'Reading the catalogue…'])) : null),
        (etat.phase === 'error' ? h('div', { key: 'er', className: 'kbtm-state', 'data-kb': 'kb-market-state', 'data-state': 'unreachable', role: 'status' }, say(['Le catalogue n’a pas répondu.', 'The catalogue did not answer.'])) : null),
        (leftOut !== null ? h('div', { key: 'lo', className: 'kbtm-leftout' },
          h('button', { type: 'button', className: 'kbtm-more', 'data-kb': 'kb-market-left-out', onClick: () => setMotifs(motifs !== true) }, leftOut),
          (motifs === true ? h('ul', { className: 'kbtm-reasons' }, marketRefusals(view).map((r, i) => h('li', { key: r.id + '/' + i }, r.id + (r.code !== '' ? ' · ' + r.code : '')))) : null)) : null),
        (state !== null ? h('div', { key: 'st', className: 'kbtm-state', 'data-kb': 'kb-market-state', 'data-state': state.state, role: 'status' },
          h('b', null, state.text),
          (state.leftOut !== null ? h('button', { type: 'button', className: 'kbtm-more', 'data-kb': 'kb-market-left-out', onClick: () => setMotifs(motifs !== true) }, state.leftOut) : null),
          (state.leftOut !== null && motifs === true ? h('ul', { className: 'kbtm-reasons' }, state.refusals.map((r, i) => h('li', { key: r.id + '/' + i }, r.id + (r.code !== '' ? ' · ' + r.code : '')))) : null)) : null),
        (cards.length > 0 ? h('div', { key: 'cd', className: 'kbtm-cards', 'data-kb': 'kb-market-cards' }, cards.map(carte)) : null),
      ]
      return h('div', { className: 'kbtm-page', 'data-kb': 'kb-market', 'aria-busy': etat.phase === 'loading' ? 'true' : 'false' },
        h('div', { className: 'kbtm-head' },
          h('div', { className: 'kbtm-headrow' },
            pageHead({ className: 'kbtm-h1', id: 'kybernos-plugin', page: 'templates', title: say(['Plus de thèmes', 'More themes']) }),
            h('button', { type: 'button', className: 'kbm-btn kbtm-open kbtm-secondary', 'data-kb': 'kb-tpl-open-gallery', onClick: () => { try { window.__KB_OPEN__({ view: 'themes' }) } catch (e) { /* the page is not there */ } } }, say(['Voir les thèmes', 'Browse themes']))),
          h('p', { className: 'kbtm-sub' }, say(['Ajoute des thèmes à Kybernos, depuis un dossier de cet ordinateur ou depuis un catalogue. Pour en choisir un pour ton travail, ouvre-les ici, ou crée une app depuis la page Apps.', 'Add themes to Kybernos, from a folder on this computer or from a catalogue. To pick one for your work, open them here, or start an app from the Apps page.']))),
        h('div', { className: 'kbtm-tabs', role: 'tablist', 'aria-label': say(['Ajouter un thème', 'Add a theme']) },
          tabButton('folder', say(['Depuis un dossier', 'From a folder'])),
          tabButton('catalogue', say(['Depuis un catalogue', 'From a catalogue']))),
        h('div', { id: 'kbtm-panel', role: 'tabpanel', className: 'kbtm-panel', 'aria-labelledby': 'kbtm-tab-' + tab },
          tab === 'folder' ? h(KbTplFolder, { lang }) : catalogue))
    }
    const KB_MARKET_CSS = [
      '.kbtm-page{display:flex;flex-direction:column;gap:14px;padding:0 0 24px;max-width:720px;box-sizing:border-box}',
      '.kbtm-head{display:flex;flex-direction:column;gap:6px}',
      '.kbtm-sub{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-note,.kbtm-why{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}',
      '.kbtm-card{display:flex;flex-direction:column;gap:8px;padding:14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);min-width:0}',
      '.kbtm-cardhead{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.kbtm-name{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);min-width:0}',
      '.kbtm-level{flex:none;font-size:11px;padding:2px 8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}',
      '.kbtm-desc{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-facts{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.kbtm-install{border-radius:10px}',
      '.kbtm-state,.kbtm-leftout{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:13px}',
      '.kbtm-more{align-self:flex-start;border:0;background:transparent;padding:0;font:inherit;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary);cursor:pointer;text-decoration:underline}',
      '.kbtm-reasons{margin:0;padding-left:18px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-report{display:flex;flex-direction:column;gap:6px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px}',
      '.kbtm-row{display:flex;align-items:center;gap:8px}',
      '.kbtm-swatch{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid var(--dsw-alias-border-l1)}',
      '.kbtm-src{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbtm-src-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}',
      '.kbtm-src-title{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}',
      '.kbtm-src-count{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-warn{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}',
      '.kbtm-src-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px}',
      '.kbtm-src-url{flex:1 1 220px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-primary)}',
      '.kbtm-src-pin{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-del{height:26px;padding:0 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
      '.kbtm-src-del:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kbtm-src-add{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;align-items:end}',
      '.kbtm-src-field{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-wide{grid-column:1 / -1}',
      '.kbtm-src-in{height:30px;box-sizing:border-box;min-width:0;padding:0 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}',
      '.kbtm-src-pem{height:auto;padding:6px 10px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}',
      '.kbtm-src-submit{justify-self:start}',
      '.kbtm-src-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-err{color:var(--dsw-alias-state-error-primary)}',
      '.kbtm-headrow{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
      '.kbtm-headrow .kbtm-open{flex:none;height:30px}',
      '.kbtm-primary{height:34px;padding:0 18px;border:0;border-radius:17px;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted);font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.kbtm-primary:disabled{opacity:.4;cursor:not-allowed}',
      '.kbtm-secondary{height:32px;padding:0 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;cursor:pointer}',
      '.kbtm-secondary:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kbtm-tabs{display:flex;gap:4px;padding:3px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);align-self:flex-start;max-width:100%}',
      '.kbtm-tab{height:30px;padding:0 14px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:600;cursor:pointer}',
      '.kbtm-tab[aria-selected=true]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:0 1px 2px rgba(0,0,0,.18)}',
      '.kbtm-panel{display:flex;flex-direction:column;gap:12px;min-width:0}',
      '.kbtm-folder{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}',
      '.kbtm-folder-in{height:36px;font-size:13px}',
      '.kbtm-recent{display:flex;align-items:center;gap:6px;flex-wrap:wrap}',
      '.kbtm-chip{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;height:26px;padding:0 10px;border-radius:13px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
      '.kbtm-chip:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.kbtm-preview{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:12px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2)}',
      '.kbtm-prev-name{display:flex;align-items:center;gap:8px;min-width:0}',
      '.kbtm-prev-line{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-prev-line b{color:var(--dsw-alias-label-primary);font-weight:600}',
      '.kbtm-src-adv{border-radius:10px}',
      '.kbtm-src-adv summary{cursor:pointer;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}',
      '.kbtm-src-advgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:8px}',
    ].join('\n')
    ctx.effect(() => {
      try {
        // Templates is switched on or off (features.json): the section is registered once the host has said it is on.
        let gone = false
        let leave = null
        kbFeatureOn('templates').then((on) => {
          if (on !== true || gone) return
          leave = slots.inject('settings.section', () => slots.register(
            { name: 'settings.section', id: 'kybernos-themes-market', order: 30, label: () => marketSay(['Plus de thèmes', 'More themes'], kbMarketLang()) },
            KbThemesMarket))
        }).catch(() => { /* no section: the rest of the plugin is there */ })
        return () => { gone = true; if (typeof leave === 'function') leave() }
      } catch (e) { return undefined }
    }, 'kybers: themes market settings section')
    ctx.effect(() => { try { return styles.insert(KB_MARKET_CSS) } catch (e) { return undefined } }, 'kybers: themes market styles')
    // KB-MARKET-UI-END
    ctx.effect(() => slots.inject('settings.section', () => slots.register(
      { name: 'settings.section', id: 'kybernos-tools', order: 29, label: () => kbt('kbui.tools') },
      KbToolsPage)), 'kybers: tools settings section')
    ctx.effect(() => styles.insert(`
.kbo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
/* ── Section Outils, maquette du 28/09 — mêmes tokens DSW que le reste ── */
.kbt2-sec{display:flex;flex-direction:column;gap:20px;max-width:720px}
/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */
body:not([data-ds-dark-theme]) :is(.kbt2-sec,.kba-onboard,.kbv-pop,.kb4-pick){--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
.kbt2-entete{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap}
.kbt2-entete-txt{display:flex;flex-direction:column;gap:0;min-width:0;flex:1 1 280px}
.kbt2-sub{margin:6px 0 0;max-width:640px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbt2-entete-outils{display:flex;align-items:center;gap:8px;min-width:0}
/* Tools page: the caption token is 3.8:1 on the dark cards and 2.1:1 on white; tertiary is 5.9:1 and 3.7:1. */
.kbt2-patch{max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary);direction:ltr}
.kbt2-stat{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.kbt2-profil{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbt2-profil select{height:32px;padding:0 8px;border-radius:10px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px}
.kbt2-sep{width:1px;height:22px;background:var(--dsw-alias-border-l1)}
.kbt2-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbt2-chip.ok{color:var(--dsw-alias-state-success-primary)}
.kbt2-chip.warn{color:var(--dsw-alias-state-warn-primary)}
/* Light scheme: the state tokens are fills (green 2.3:1, amber 2.2:1 on white); the ink is mixed toward the text colour. */
body:not([data-ds-dark-theme]) .kbt2-chip.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-label-primary))}
body:not([data-ds-dark-theme]) .kbt2-chip.warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}
.kbt2-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-caption);flex:0 0 auto}
.kbt2-chip.ok .kbt2-dot{background:var(--dsw-alias-state-success-primary)}
.kbt2-chip.warn .kbt2-dot{background:var(--dsw-alias-state-warn-primary)}
.kbt2-pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.kbt2-pill.ok{color:var(--dsw-alias-state-success-primary)}
.kbt2-pill.warn{color:var(--dsw-alias-state-warn-primary)}
/* !important: the badge also sets its colour inline (kbToolsBadge), which a class rule cannot beat */
body:not([data-ds-dark-theme]) .kbt2-pill.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-label-primary))!important}
body:not([data-ds-dark-theme]) .kbt2-pill.warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))!important}
.kbt2-pill.ok .kbt2-dot{background:var(--dsw-alias-state-success-primary)}
.kbt2-pill.warn .kbt2-dot{background:var(--dsw-alias-state-warn-primary)}
/* it sits INSIDE the primary button: the button's own ink, a little softer (a grey token on the brand fill was 2.2:1 on violet) */
.kbt2-preset-sub{font-weight:400;color:inherit;opacity:.85;margin-inline-start:6px}
/* the shared primary button never wraps: its second half (the sub-label) was cut by 141 px at 390 px */
.kbt2-stat > [data-kb="tool-preset"]{white-space:normal;text-align:start;overflow:visible}
.kbt2-barre{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.kbt2-seg{display:flex;gap:2px;padding:3px;background:var(--dsw-alias-bg-layer-2);border-radius:10px}
.kbt2-seg-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;cursor:pointer}
.kbt2-seg-btn.on{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 0 0 1px var(--dsw-alias-border-l1)}
.kbt2-seg-n{padding:1px 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbt2-seg-btn.on .kbt2-seg-n{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}
.kbt2-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.kbt2-card{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbt2-card-tete{display:flex;align-items:center;gap:12px}
.kbt2-card-nom{flex:1 1 auto;min-width:0}
.kbt2-card-titre{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbt2-card-sous{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbt2-tile{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);flex:0 0 auto;font-weight:700;font-size:16px}
.kbt2-tile.sm{width:30px;height:30px;border-radius:9px;font-size:13px}
.kbt2-tile.off{color:var(--dsw-alias-label-tertiary)}
.kbt2-sw{position:relative;display:inline-flex;align-items:center;gap:8px;min-height:24px;padding:0;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.kbt2-sw:disabled{opacity:.5;cursor:default}
.kbt2-sw-track{position:relative;width:34px;height:20px;border-radius:10px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);flex:none;box-sizing:border-box}
.kbt2-sw.on .kbt2-sw-track{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.kbt2-sw-knob{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:7px;background:var(--dsw-alias-label-secondary);transition:left .12s}
.kbt2-sw.on .kbt2-sw-knob{left:16px;background:var(--dsw-alias-label-primary-foreground)}
.kbt2-sw-txt{min-width:2.4em;text-align:start}
.kbt2-sw:focus-visible .kbt2-sw-track{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbt2-workers{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.kbt2-link{padding:0;border:none;background:transparent;color:var(--dsw-alias-brand-primary);font:inherit;cursor:pointer;text-decoration:underline}
.kbt2-card-desc{display:flex;flex-direction:column;gap:6px}
.kbt2-card-type{align-self:flex-start;font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--dsw-alias-label-tertiary)}
.kbt2-card-txt{margin:0;min-height:38px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.kbt2-cmd{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border-radius:10px;background:var(--dsw-alias-label-primary);min-height:48px}
.kbt2-cmd-txt{flex:1 1 auto;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.45;color:var(--dsw-alias-label-primary-foreground);word-break:break-all}
.kbt2-cmd-ps1{color:var(--dsw-alias-label-tertiary)}
.kbt2-cmd-copy{width:30px;height:30px;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer}
.kbt2-part{display:flex;flex-direction:column;gap:8px;justify-content:center;min-height:52px;box-sizing:border-box;padding:8px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.kbt2-part-ligne{display:flex;align-items:center;gap:8px}
.kbt2-part-ns{flex:1 1 auto;min-width:0;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr}
.kbt2-part-n{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary);white-space:nowrap}
.kbt2-part-bar{height:6px;border-radius:3px;background:var(--dsw-alias-border-l1);overflow:hidden}
.kbt2-part-bar span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-brand-primary)}
.kbt2-card-actes{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbt2-pilote{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbt2-liste{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);overflow:hidden;container-type:inline-size}
.kbt2-lhead,.kbt2-lrow{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr) minmax(0,1fr) 150px;gap:14px;align-items:center;padding:10px 18px}
.kbt2-lhead{background:var(--dsw-alias-bg-layer-2);border-bottom:1px solid var(--dsw-alias-border-l1);font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.kbt2-lrow{border-bottom:1px solid var(--dsw-alias-border-l1)}
.kbt2-lfoot{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;padding:12px 18px;background:var(--dsw-alias-bg-layer-2)}
.kbt2-l-part{display:flex;align-items:center;gap:10px}
.kbt2-l-statut .kbt2-pill{white-space:normal}
.kbt2-l-outil{display:flex;align-items:center;gap:10px;min-width:0}
.kbt2-l-nom{min-width:0}
.kbt2-l-ns{font-size:11px;color:var(--dsw-alias-label-tertiary);direction:ltr;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbt2-l-type{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbt2-l-barre{flex:1;max-width:110px;height:6px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.kbt2-l-barre span{display:block;height:100%;border-radius:3px;background:var(--dsw-alias-brand-primary)}
.kbt2-l-n{min-width:2ch;text-align:end;font-variant-numeric:tabular-nums;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbt2-l-droite{text-align:end}
.kbt2-l-action{display:flex;align-items:center;justify-content:flex-end;gap:10px}
.kbt2-l-titre{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbt2-l-note{font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbt2-l-total{margin-inline-start:auto;font-size:14px;font-weight:700;color:var(--dsw-alias-label-primary)}
@container (max-width:600px){.kbt2-lhead{display:none}.kbt2-lrow{grid-template-columns:minmax(0,1fr) auto}.kbt2-lrow .kbt2-l-action{grid-area:1/2;justify-self:end}.kbt2-l-part{justify-content:flex-end}.kbt2-l-barre{flex:none;width:80px}}

.kbo-card{display:flex;flex-direction:column;gap:8px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-1);min-width:0}
.kbo-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.kbo-title{font-weight:600;font-size:14px}
.kbo-why{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.kbo-needs{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.kbo-actes{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.kbo-sel{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbo-actif{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.kbo-btn{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}
.kbo-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.kbo-btn:disabled{opacity:.5;cursor:default}
.kbo-commande{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.kbo-code{display:block;width:100%;box-sizing:border-box;padding:6px 8px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;overflow-x:auto}
.kbo-groupe{margin:14px 0 8px;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbo-note{padding:8px 10px;border-radius:8px;font-size:12px;background:var(--dsw-alias-bg-layer-2)}
.kbo-note.ok{color:var(--dsw-alias-state-success-primary)}
.kbo-note.err{color:var(--dsw-alias-state-error-primary)}
.kbo-apercu{padding:10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;white-space:pre-wrap;max-height:220px;overflow:auto;margin:0}
.kbo-rows{display:flex;flex-direction:column;gap:6px}
.kbo-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.kbo-ligne{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
`), 'kybers: tools section styles')



    // SYNTHESE VOCALE — l'action « Read aloud » sur chaque reponse, et la page
    // de reglages « Voice ».
    //
    // L'hote expose /kybernos/tts/{voices,speak,config,cache,cache-trim}. Tout
    // le travail lourd (moteurs, cache disque, repli) est de son cote ; ici on
    // ne fait que choisir, demander et jouer.
    //
    // Deux regles tenues partout :
    //   - un moteur cloud est annonce comme tel AVANT qu'on l'active (la fiche
    //     dit que le texte de la reponse sort de la machine) ;
    //   - un echec est dit en clair, jamais avale.
    const KBTTS_ROUTE = '/kybernos/tts'
    // Cle : identifiant de message. Videt a chaque changement de reglage, sinon
    // on rejouerait l'audio de l'ancienne voix.
    const kbttsAudio = new Map()
