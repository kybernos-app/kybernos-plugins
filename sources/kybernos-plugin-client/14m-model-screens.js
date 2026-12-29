    // ── AI Providers & Models, for the screens of kybernos-db
    // The page is a module of kybernos-db (screens/models.html). What the providers and the models are is read and written through the seam of kybernos-models (`__KB_MODEL_SCREEN__`); what only
    // this page knows (the chats and their workspace, the agents, the favourites, a new chat with a model) goes through `window.__KB_MODELS_PAGE__(op, args)`. Without either bundle the pages of
    // Settings stand in, as before.
    const kbModelScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Models; return typeof S === 'function' && typeof window.__KB_MODEL_SCREEN__ === 'function' ? S : null } catch (e) { return null } }
    const KB_MODEL_PAGES = { 'kybernos-models': 'prov|', 'kybernos-workers': 'prov|', 'kybernos-auto-page': 'page|automode' }
    const KB_MODEL_FAVS = 'kb.model.favorites.v1'
    let kbModelsWant = { to: 'page|home', n: 0 }
    /** Opens the module on `to` (« table|id » or « page|name »); false when its screens are not there. */
    const kbOpenModels = (to) => {
      if (kbModelScreens() === null) return false
      kbModelsWant = { to: to, n: kbModelsWant.n + 1 }
      const host = document.querySelector('[data-shortcut-modal="settings"]')
      if (host !== null) {
        const close = host.querySelector(':scope > [class$="_header"] button[class$="_close"]')
        if (close !== null) close.click()
        else if (typeof kbCloseSettings === 'function') kbCloseSettings()
      }
      set({ view: 'ai-models', modelsGo: kbModelsWant.n })
      try { if (typeof layoutSvc !== 'undefined' && layoutSvc !== null && typeof layoutSvc.selectPanel === 'function') layoutSvc.selectPanel('kybers') } catch (e) { /* the panel stays available */ }
      return true
    }
    // A link that asks for one of these pages of Settings opens the module; what the page of before was told in the session (which of its tabs) is kept.
    ctx.effect(() => {
      const go = (names) => {
        const id = (Array.isArray(names) ? names : [names])[0]
        if (id === 'kybernos-vault') return kbOpenVault()
        if (!Object.hasOwn(KB_MODEL_PAGES, String(id))) return false
        let to = KB_MODEL_PAGES[id]
        try { const tab = window.sessionStorage.getItem('kybernos.models.tab'); if (tab === 'local') to = 'page|local'; if (tab === 'models') to = 'mod|'; if (tab !== null && kbModelScreens() !== null) window.sessionStorage.removeItem('kybernos.models.tab') } catch (e) { /* no storage */ }
        return kbOpenModels(to)
      }
      kbModelsPageOpen = go
      const onClick = (ev) => {
        const cell = ev.target instanceof Element ? ev.target.closest('nav button') : null
        if (cell === null) return
        let key = null
        try { key = kbNavKeyOf(cell) } catch (e) { key = null }
        if (key !== null && Object.hasOwn(KB_MODEL_PAGES, key) && go([key])) { ev.preventDefault(); ev.stopImmediatePropagation() }
      }
      document.addEventListener('click', onClick, true)
      return () => { if (kbModelsPageOpen === go) kbModelsPageOpen = null; document.removeEventListener('click', onClick, true) }
    }, 'kybers: AI Providers and Models open in their module')
    // The model of a chat is the engine's own directory, as for the selector under the message.
    let kbModelDirs = null
    try { ctx.inject(['modelDirectories', 'remote.session'], (scope) => { kbModelDirs = scope.modelDirectories; scope.effect(() => () => { kbModelDirs = null }) }) } catch (e) { /* an engine without it: the chat opens with its usual model */ }
    const kbFavModels = () => { try { const l = JSON.parse(window.localStorage.getItem(KB_MODEL_FAVS) || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [] } catch (e) { return [] } }
    const KbModelsView = (props) => {
      const s = useStore()
      const screens = useKbScreens(kbModelScreens)
      const shown = screens !== undefined && screens !== null
      const pick = (use) => (typeof use === 'function' ? use((st) => st) : null)
      const live = React.useRef({})
      live.current = { snapW: pick(props.useWorkspaces), snapS: pick(props.useSessions) }
      const want = typeof s.modelsGo === 'number' ? kbModelsWant : { to: 'page|home', n: 0 }
      React.useEffect(() => {
        if (shown === false) return undefined
        const ops = {
          /** The chats behind the lines of Usage: their title and their workspace. */
          chats: () => {
            const S = live.current.snapS || {}
            const W = live.current.snapW
            const out = {}
            for (const w of (W !== null && W !== undefined && Array.isArray(W.items) ? W.items : [])) for (const id of (Array.isArray(w.sessionIds) ? w.sessionIds : [])) out[id] = { t: String(((S.byId || {})[id] || {}).displayTitle || ''), w: String(w.name || w.title || ''), id: w.workspaceId }
            return out
          },
          agents: () => {
            const out = {}
            for (const root of (state.data && Array.isArray(state.data.roots) ? state.data.roots : [])) for (const k of (Array.isArray(root.kybers) ? root.kybers : [])) out[String(k.id || '')] = k.ui && typeof k.ui.name === 'string' && k.ui.name !== '' ? k.ui.name : String(k.id || '')
            return out
          },
          favourites: kbFavModels,
          favourite: async (provider, model) => {
            const key = 'llm|' + provider + '|' + model
            const l = kbFavModels()
            const add = l.indexOf(key) < 0
            // Where the workers keep the favourites for every device, they are told first, as the selector does.
            try {
              const st = await fetch('/kybernos-workers/harness', { cache: 'no-store', headers: { accept: 'application/json' } }).then((r) => r.json())
              const hs = st && st.harness ? st.harness : st
              if (hs && typeof hs.revision === 'number' && Array.isArray(hs.favorites) && hs.favorites.some((f) => f.kind === 'llm' && f.ownerId === provider && f.modelId === model) !== add) {
                const r = await fetch('/kybernos-workers/harness/policy', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ kind: 'favorite', targetKind: 'llm', ownerId: provider, modelId: model, expectedRevision: hs.revision }) }).then((q) => q.json())
                if (!r || r.ok !== true) return null
              }
            } catch (e) { /* no workers: the favourites live here */ }
            const next = add ? [key].concat(l).slice(0, 64) : l.filter((x) => x !== key)
            try { window.localStorage.setItem(KB_MODEL_FAVS, JSON.stringify(next)) } catch (e) { return null }
            return add
          },
          /** A new chat with this model chosen. */
          chat: (provider, model) => {
            let before = []
            try { before = sessionsSvc.list.getSnapshot().ids.slice() } catch (e) { before = [] }
            if (kbShellStartSession() !== true) return false
            set({ view: null })
            const choose = (sid) => {
              if (kbModelDirs === null || typeof kbModelDirs.directoryFor !== 'function') return
              const dir = kbModelDirs.directoryFor(sid)
              if (dir === null || dir === undefined) return
              Promise.resolve(dir.load()).then(() => dir.select({ provider: provider, model: model })).then(() => fetch('/kybernos-auto/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: sid, on: false }) })).catch(() => { /* the chat keeps its model: the selector shows it */ })
            }
            kbAwaitNewSession(before, choose, () => { /* the chat opened without telling its id: its selector is there */ })
            return true
          },
          openChat: (sid) => { try { uiWorkspaceSvc.openSession(sid); return true } catch (e) { return false } },
          open: (view) => { if (view === 'memory') return kbOpenSettingsPage(['kybernos-memory', 'memory & lessons']); set(view === 'agents' ? kbAgentsAt('agents') : { view: view }); return true },
        }
        const f = (op, args) => (Object.hasOwn(ops, op) ? ops[op](...(Array.isArray(args) ? args : [])) : undefined)
        window.__KB_MODELS_PAGE__ = f
        if (state.data === null && state.loading === false) load()
        return () => { if (window.__KB_MODELS_PAGE__ === f) delete window.__KB_MODELS_PAGE__ }
      }, [shown])
      if (screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (shown === false) return h('div', { className: 'kbg-root', 'data-kb-page': 'ai-models' }, h('p', { className: 'kbg-empty' }, h('button', { type: 'button', className: 'btn', onClick: () => kbOpenSettingsPage(['kybernos-models', 'models']) }, kbe('Open in Settings', 'Ouvrir dans les Réglages'))))
      return h('div', { className: 'kbg-root', 'data-kb-page': 'ai-models' }, h(screens, { chat: kbScreenChat(props), go: { to: want.to, n: want.n } }))
    }
