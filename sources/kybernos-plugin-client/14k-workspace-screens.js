    // ── Workspaces, for the screens of kybernos-db
    // The page Workspaces is the module of kybernos-db (screens/spaces.html). It reads the routes that own the notes, the folders, the sources, the environments; what only this page knows (the list DSH
    // keeps, the state of a chat, the store of names and pictures) and what only it can do (open a chat, choose a folder) go through `window.__KB_SPACES__(op, args)`. Without that bundle the pages
    // ProjectsHub and ProjectDetail stand in.
    const kbSpaceScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Workspaces; return typeof S === 'function' ? S : null } catch (e) { return null } }
    /** The page of the module a tab of the old page became. Empty for a name nobody knows: the record then opens on its first page. */
    const kbSpacePageOf = (tab) => {
      if (typeof tab !== 'string' || tab === '') return ''
      const pages = { over: 'over', chats: 'chats', ctx: 'ctx', made: 'made', abil: 'abil', comp: 'comp', access: 'access', set: 'set', Threads: 'chats', Deliverables: 'made', Sources: 'abil', details: 'ctx' }
      const put = (names, page) => { for (const n of names) pages[n] = page }
      put([kbt('kbui.details'), kbt('kbui.instructions'), kbt('kbui.documents'), kbe('Memory', 'Mémoire')], 'ctx')
      put([kbt('kbui.objectifs')], 'chats')
      put([kbt('kbui.skills'), kbt('kbui.connecteurs'), kbe('Vault', 'Coffre')], 'abil')
      put([kbt('kbui.devices'), kbe('Environment', 'Environnement')], 'comp')
      put([kbt('kbui.dangerzone')], 'set')
      return Object.hasOwn(pages, tab) ? pages[tab] : ''
    }
    const kbSpaceUi = (id) => { const all = state.data !== null && state.data !== undefined && state.data.workspaceUi !== null && typeof state.data.workspaceUi === 'object' ? state.data.workspaceUi : {}; const u = all[id]; return u !== null && typeof u === 'object' ? u : {} }
    /**
     * The creations of one workspace, from the host's explicit receipts only
     * (GET /kybernos/workspace-creations: { sessionId, workspaceId, path, name, size, mtimeMs }).
     * A receipt belongs to a workspace only when it names that workspace AND its chat is a
     * unique member of that workspace's sessionIds. Folder scans, path prefixes, the active
     * chat and the selection of the moment never grant membership.
     */
    const kbSpaceMade = (ws, items, creations) => {
      const list = Array.isArray(creations) ? creations : []
      if (ws === null || ws === undefined || typeof ws !== 'object') return []
      const wid = typeof ws.workspaceId === 'string' && ws.workspaceId !== '' ? ws.workspaceId : null
      if (wid === null || Array.isArray(ws.sessionIds) !== true || ws.sessionIds.length === 0) return []
      const all = Array.isArray(items) ? items : []
      const ownersOf = (sid) => all.filter((w) => w !== null && w !== undefined && typeof w === 'object' &&
        Array.isArray(w.sessionIds) === true && w.sessionIds.indexOf(sid) >= 0)
      const picked = new Map()
      for (const a of list) {
        if (a === null || typeof a !== 'object' || Array.isArray(a)) continue
        if (typeof a.workspaceId !== 'string' || a.workspaceId !== wid) continue
        if (typeof a.sessionId !== 'string' || a.sessionId === '') continue
        if (ws.sessionIds.indexOf(a.sessionId) < 0) continue
        const owners = ownersOf(a.sessionId)
        if (owners.length !== 1 || owners[0].workspaceId !== wid) continue
        const key = typeof a.path === 'string' && a.path !== '' ? a.path : null
        if (key === null || typeof a.name !== 'string' || a.name === '') continue
        const prev = picked.get(key)
        const at = (x) => typeof x.mtimeMs === 'number' && Number.isFinite(x.mtimeMs) ? x.mtimeMs : 0
        if (prev === undefined || at(a) > at(prev)) picked.set(key, a)
      }
      return Array.from(picked.values())
    }
    let kbSpaceLast = Promise.resolve()
    /** What the person sees of a workspace: one write at a time, each from what the store holds then (the route takes the four words together). */
    const kbSpaceSave = (id, patch) => {
      const go = async () => {
        const u = Object.assign({}, kbSpaceUi(id), patch)
        const word = (v) => (typeof v === 'string' ? v : '')
        const res = await host.call('kybers/workspace-ui-save', Object.assign({ workspaceId: id, name: word(u.name), icon: word(u.icon), color: word(u.color), desc: word(u.desc) }, patch.archived === undefined ? {} : { archived: patch.archived === true }))
        if (res === null || res === undefined || res.ok !== true) return false
        if (patch.archived !== undefined) kbWorkspaceUiLocal(id, patch.archived === true)
        if (typeof patch.name === 'string' && patch.name.trim() !== '') { try { const svc = ctx.get('workspaces'); if (svc && typeof svc.rename === 'function') await svc.rename(id, patch.name.trim()) } catch (e) { /* the name shown is the one just saved */ } }
        await load(undefined, true)
        return true
      }
      const turn = kbSpaceLast.then(go, go).catch(() => false)
      kbSpaceLast = turn
      return turn
    }
    /** A new chat in one workspace, with `text` already typed when there is one: the person reads it and sends it. */
    const kbSpaceChat = (id, text) => {
      if (uiWorkspaceSvc === null || uiWorkspaceSvc === undefined || typeof uiWorkspaceSvc.startSession !== 'function') return false
      let before = []
      try { before = sessionsSvc.list.getSnapshot().ids.slice() } catch (e) { before = [] }
      try { uiWorkspaceSvc.startSession(id) } catch (e) { return false }
      set({ view: null })
      if (typeof text === 'string' && text !== '') kbAwaitNewSession(before, (sid, isNew) => kbPrefillDraft(text, 0, sid, isNew === false), () => { if (kbCurrentWorkspaceId() === id) kbPrefillDraft(text, 0) })
      return true
    }
    const KbSpacesView = (props) => {
      const s = useStore()
      const screens = useKbScreens(kbSpaceScreens)
      const shown = screens !== undefined && screens !== null
      const pick = (use) => (typeof use === 'function' ? use((st) => st) : null)
      const live = React.useRef({})
      live.current = { snapW: pick(props.useWorkspaces), snapS: pick(props.useSessions) }
      // Receipts of this mounted view only: never shared in a module global or state.data.
      const creations = React.useRef({ rows: [], partial: false, status: 'loading', revision: 0 })
      const [share, setShare] = React.useState(null)
      const [watch, setWatch] = React.useState(null)
      const cats = React.useRef({})
      // Where the screens are, as they last said: the menu moves them only when it asks for something else.
      const at = React.useRef('')
      const want = s.view === 'project' && typeof s.projectId === 'string' ? s.projectId + '|' + kbSpacePageOf(s.projectTab) : '|'
      const go = React.useRef({ to: want, n: 0 })
      if (go.current.to !== want) go.current = { to: want, n: go.current.n + (at.current === want ? 0 : 1) }
      React.useEffect(() => {
        if (shown === false) return undefined
        let alive = true
        let fetchSeq = 0
        const finishCreations = (seq, rows, partial, status) => {
          if (!alive || seq !== fetchSeq) return
          const prev = creations.current !== null && creations.current !== undefined && typeof creations.current.revision === 'number' ? creations.current.revision : 0
          creations.current = { rows: Array.isArray(rows) ? rows : [], partial: partial === true, status: status, revision: prev + 1 }
        }
        const loadCreations = () => {
          const seq = ++fetchSeq
          const prev = creations.current !== null && creations.current !== undefined && typeof creations.current.revision === 'number' ? creations.current.revision : 0
          creations.current = { rows: [], partial: false, status: 'loading', revision: prev }
          try {
            Promise.resolve(fetch('/kybernos/workspace-creations', { credentials: 'same-origin', cache: 'no-store' }))
              .then((r) => (r === null || r === undefined || r.ok === false || typeof r.json !== 'function') ? null : r.json())
              .then((j) => {
                const ok = j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.workspaceCreations)
                if (ok) finishCreations(seq, j.workspaceCreations, j.partial === true, j.partial === true ? 'partial' : 'ready')
                else finishCreations(seq, [], false, 'error')
              })
              .catch(() => finishCreations(seq, [], false, 'error'))
          } catch (e) { finishCreations(seq, [], false, 'error') }
        }
        loadCreations()
        kbWsCats().then((c) => { cats.current = c })
        try { kbWsHealthReload() } catch (e) { /* unknown is never « gone » */ }
        const items = () => { const w = live.current.snapW; return w !== null && w !== undefined && Array.isArray(w.items) ? w.items : [] }
        const one = (id) => items().find((w) => w.workspaceId === id)
        const creationRows = () => creations.current !== null && creations.current !== undefined && Array.isArray(creations.current.rows) ? creations.current.rows : []
        const chatsOf = (w) => {
          const S = live.current.snapS || {}
          const src = kbPinsStatusSource()
          const st = src === null ? new Map() : src.getSnapshot()
          return (Array.isArray(w.sessionIds) ? w.sessionIds : []).map((id) => (S.byId || {})[id]).filter((c) => c && c.blank !== true).map((c) => {
            const dot = kbPinsStateOf(kbPinsPick(st, c.id), c.running, kbPinsSubagentsRunning(S, st, c.id))
            const cat = kbWsCatOf(cats.current[c.id] === undefined ? null : cats.current[c.id].cat)
            return { id: c.id, t: String(c.displayTitle || c.id), at: c.updatedAt || 0, st: dot === null ? '' : dot.state, why: dot === null ? '' : dot.label, cat: cat.known === true ? cat.label : '' }
          }).sort((a, b) => b.at - a.at)
        }
        const teams = () => {
          const out = {}
          for (const root of (state.data && Array.isArray(state.data.roots) ? state.data.roots : [])) for (const k of (Array.isArray(root.kybers) ? root.kybers : [])) {
            const id = String(k.id || '').toLowerCase()
            if (id === '' || out[id] !== undefined) continue
            const tools = []
            for (const r of (Array.isArray(k.roles) ? k.roles : [])) for (const t of (Array.isArray(r.tools) ? r.tools : [])) if (tools.indexOf(String(t).toLowerCase()) < 0) tools.push(String(t).toLowerCase())
            out[id] = { name: k.ui && typeof k.ui.name === 'string' && k.ui.name !== '' ? k.ui.name : String(k.id), tools: tools, skills: (Array.isArray(k.skills) ? k.skills : []).concat(Array.isArray(k.skillsDeclared) ? k.skillsDeclared : []).map(String) }
          }
          return out
        }
        // The two choices of a workspace, each saved whole.
        const choose = async (what, id, list) => {
          const res = await host.call('kybers/workspace-' + what, { workspaceId: id, [what]: list })
          if (res === null || res === undefined || res.ok !== true) return false
          await load(undefined, true)
          return true
        }
        const ops = {
          list: () => {
            const w = live.current.snapW
            const favs = kbFavRead()
            const rows = creationRows()
            const its = items()
            const cs = creations.current
            const creationsStatus = cs !== null && cs !== undefined && ['loading', 'ready', 'partial', 'error'].indexOf(cs.status) >= 0 ? cs.status : 'loading'
            const creationsRevision = cs !== null && cs !== undefined && typeof cs.revision === 'number' && Number.isFinite(cs.revision) ? cs.revision : 0
            return {
              ready: w !== null && w !== undefined && (w.phase === undefined || w.phase === 'ready' || w.state === 'error') && state.data !== null,
              error: w !== null && w !== undefined && w.state === 'error',
              creationsStatus: creationsStatus, creationsRevision: creationsRevision,
              items: its.map((x) => ({
                id: x.workspaceId, title: String(x.title || x.workspaceId), path: typeof x.path === 'string' ? x.path : '', at: typeof x.createdAt === 'number' ? x.createdAt : Date.parse(x.createdAt) || 0,
                ui: Object.assign({}, kbSpaceUi(x.workspaceId)), runs: kbIsRunsWorkspace(x), missing: kbWsMissing(x.workspaceId), fav: kbFavOn(favs, 'workspaces', x.workspaceId) === true,
                made: kbSpaceMade(x, its, rows).length, chats: chatsOf(x),
              })),
            }
          },
          made: (id) => {
            const w = one(id)
            if (w === undefined) return []
            return kbSpaceMade(w, items(), creationRows()).map((a) => { const t = kbArtType(a.name); return { name: String(a.name || ''), path: String(a.path || ''), size: a.size, at: typeof a.mtimeMs === 'number' && Number.isFinite(a.mtimeMs) ? a.mtimeMs : 0, kind: t.id, label: String(t.label) } })
          },
          teams: teams,
          skills: () => kbSkillCatalog(),
          apps: (id, tools) => {
            const real = kbConnMerge(tools, true)
            if (real === null) return null
            const by = {}
            for (const r of kbConnRowsOf(real, tools.map((t) => ({ key: t, slug: t, name: t, role: '', kyber: '' })), () => true, kbSpaceUi(id).connectors).connRows) {
              const row = by[r.slug] === undefined ? (by[r.slug] = { slug: r.slug, name: kbAppName(r.slug), accounts: [], states: [], on: r.attached === true, needed: r.declared === true }) : by[r.slug]
              if (r.real === true && r.account !== null) { row.accounts.push(r.label); row.states.push(r.state) }
            }
            return { rows: Object.values(by), offline: real.offline === true || real.missing === true }
          },
          setSkills: (id, list) => choose('skills', id, list),
          setApps: (id, list) => choose('connectors', id, list),
          save: (id, patch) => kbSpaceSave(id, patch),
          remove: async (id) => { const res = await host.call('kybers/workspace-delete', { workspaceId: id }); if (!res || res.ok !== true) return false; try { load(undefined, true) } catch (e) { /* the list follows */ } return true },
          favourite: (id) => { kbFavToggle('workspaces', id); return true },
          share: (id, title) => { setShare({ kind: 'workspace', id: id, titre: title, anchor: null }); return true },
          watch: (id, goals) => { const w = one(id); setWatch(w === undefined ? null : { ws: w, goals: Array.isArray(goals) ? goals : [] }); return w !== undefined },
          open: (sid) => { try { uiWorkspaceSvc.openSession(sid); return true } catch (e) { return false } },
          chat: (id, text) => kbSpaceChat(id, text),
          pick: async () => { if (!uiWorkspaceSvc || typeof uiWorkspaceSvc.pickDirectory !== 'function') return null; const dir = await uiWorkspaceSvc.pickDirectory(); return dir === null || dir === undefined ? '' : String(dir) },
          make: async (path) => { const svc = ctx.get('workspaces'); if (!svc || typeof svc.create !== 'function') return ''; const w = await svc.create({ path: String(path) }); return w && typeof w.workspaceId === 'string' ? w.workspaceId : '' },
          search: (q) => host.call('kybers/search-content', { q: q, limit: 25 }),
          health: () => {
            let res = null
            try { res = kbWsHealthReload() } catch (e) { /* health is best effort */ }
            loadCreations()
            return res
          },
          view: (name) => { set(name === 'vault' || name === 'phone' ? {} : { view: name }); if (name === 'vault') kbOpenSettingsPage(['kybernos-vault']); if (name === 'phone') kbOpenSettingsPage(['kybernos-mobile']); return true },
          at: (id, page) => {
            const v = id === '' ? { view: 'projects', projectId: null, projectTab: null } : { view: 'project', projectId: id, projectTab: page }
            at.current = id === '' ? '|' : id + '|' + page
            if ((state.view === 'project' || state.view === 'projects') && (state.view !== v.view || (id !== '' && (state.projectId !== id || kbSpacePageOf(state.projectTab) !== page)))) set(v)
            return true
          },
        }
        const f = (op, args) => (Object.hasOwn(ops, op) ? ops[op](...(Array.isArray(args) ? args : [])) : undefined)
        window.__KB_SPACES__ = f
        if (state.data === null && state.loading === false) load()
        return () => { alive = false; if (window.__KB_SPACES__ === f) delete window.__KB_SPACES__ }
      }, [shown])
      if (screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (shown === false) return h(s.view === 'project' ? ProjectDetail : ProjectsHub, props)
      return h('div', { className: 'kbg-root', 'data-kb-page': 'workspaces' },
        h(screens, { chat: kbScreenChat(props), go: go.current }),
        share === null ? null : h(KbShareDialog, { item: share, onClose: () => setShare(null) }),
        watch === null ? null : h('div', { 'data-kb': 'space-watch', style: { position: 'fixed', inset: 0, zIndex: 1000, padding: '16px', background: 'rgba(0,0,0,.32)', display: 'flex', alignItems: 'center', justifyContent: 'center' }, onMouseDown: (e) => { if (e.target === e.currentTarget) setWatch(null) }, onKeyDown: (e) => { if (e.key === 'Escape') setWatch(null) } },
          h('div', { className: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': kbe('Follow a source', 'Suivre une source'), style: { width: '720px', maxWidth: '100%', maxHeight: '86vh', overflow: 'auto', boxSizing: 'border-box', padding: '20px', borderRadius: '16px', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' } },
            h('div', { className: 'kb9v-dlg-h' }, h('strong', null, kbe('Follow a source', 'Suivre une source')), h('span', { style: { flex: 1 } }), h('button', { type: 'button', autoFocus: true, style: { border: 0, background: 'none', color: 'inherit', cursor: 'pointer', padding: '12px' }, 'aria-label': kbe('Close', 'Fermer'), onClick: () => setWatch(null) }, Icon('x', 16))),
            h(KbGoalObservations, { key: watch.ws.workspaceId, ws: watch.ws, goals: watch.goals, openSources: () => { setWatch(null); set({ view: 'project', projectId: watch.ws.workspaceId, projectTab: 'abil' }) } }))))
    }
