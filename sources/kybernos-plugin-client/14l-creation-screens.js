    // ── Creations, Dashboards and Documents, for the screens of kybernos-db
    // The three pages are one module of kybernos-db (screens/made.html). It reads the routes that own the files; what only this page knows (the list of the creations, the pins, the pages online) and
    // what only it can do (draw a preview, open an editor, share, publish, start a chat) go through `window.__KB_MADE__(op, args)`. Without that bundle the three pages of before stand in.
    const kbMadeScreens = () => { try { const S = window.__KB_TABLES__ && window.__KB_TABLES__.Creations; return typeof S === 'function' ? S : null } catch (e) { return null } }
    const KB_MADE_VIEWS = { artifacts: 'made', dashboards: 'dash', documents: 'file', 'kaby-docs': 'file' }
    const kbMadeIsView = (view) => Object.hasOwn(KB_MADE_VIEWS, String(view)) && (KB_MADE_VIEWS[view] !== 'file' || kbBizMenu.has('kaby-docs'))
    const kbDashSeam = () => { try { const d = window.__KB_DASHBOARDS__; return d !== null && d !== undefined && typeof d.Show === 'function' ? d : null } catch (e) { return null } }
    /** One creation as the screens list it. */
    const kbMadeItem = (a) => {
      const name = String(a.name || '')
      const editor = kbFileEditors.forName(name)
      return { path: String(a.path || ''), name: name, size: typeof a.size === 'number' ? a.size : 0, at: a.mtimeMs || 0, ws: typeof a.workspace === 'string' ? a.workspace : '', wsId: typeof a.workspaceId === 'string' ? a.workspaceId : '', store: a.store === true, storeId: a.store === true ? String(a.storeId) : '', kind: kbArtType(name).id, fam: kbArtFamille(name) || '', page: kbIsPage(name), edit: editor !== null && a.store !== true }
    }
    const kbMadeList = () => {
      const seen = {}
      const out = []
      for (const a of (state.data !== null && state.data !== undefined && Array.isArray(state.data.artifacts) ? state.data.artifacts : [])) {
        if (a === null || typeof a !== 'object' || typeof a.path !== 'string' || seen[a.path] === true) continue
        seen[a.path] = true
        out.push(kbMadeItem(a))
      }
      return out
    }
    /** A creation as the popup draws it, without its frame. */
    const KbMadeArt = ({ path, name, rev }) => h(ArtBody, { name: name, load: useArtLoad(path, rev), path: path, rev: rev })
    const KbMadeView = (props) => {
      const s = useStore()
      const screens = useKbScreens(kbMadeScreens)
      const shown = screens !== undefined && screens !== null
      const [share, setShare] = React.useState(null)
      const [pub, setPub] = React.useState(null)
      const [popup, setPopup] = React.useState(null)
      // What is drawn over the page of the module, in the place it leaves for it: a creation or a dashboard. The module says where at each frame (`place`), straight on the element.
      const [view, setView] = React.useState(null)
      const roomRef = React.useRef(null)
      const at = React.useRef('')
      const wantId = React.useRef('')
      const table = kbMadeIsView(s.view) ? KB_MADE_VIEWS[s.view] : 'made'
      const [asked, setAsked] = React.useState(0)
      const go = React.useRef(null)
      if (table === 'dash') { const d = kbDashSeam(); const id = d !== null ? d.wanted() : null; if (typeof id === 'string' && id !== '') wantId.current = id }
      const want = table + '|' + (table === 'dash' ? wantId.current : '')
      if (go.current === null) go.current = { to: want, n: 0, asked: asked }
      else if (go.current.asked !== asked || (go.current.table !== table && at.current !== table)) go.current = { to: want, n: go.current.n + 1, asked: asked }
      go.current.table = table
      React.useEffect(() => { const f = () => setAsked((n) => n + 1); window.addEventListener('kb-dashboards-open', f); return () => window.removeEventListener('kb-dashboards-open', f) }, [])
      React.useEffect(() => {
        if (shown === false) return undefined
        const act = async (action, path, name) => {
          if (action === 'delete') return { ok: false, error: '' }
          const r = await host.call('kybers/art-action', Object.assign({ action: action, path: path }, name === undefined ? {} : { name: name })).catch(() => null)
          if (r === null || r === undefined || r.ok !== true) return { ok: false, error: r !== null && r !== undefined ? String(r.error || '') : '' }
          if (action !== 'reveal') await load(undefined, true)
          return { ok: true, path: r.path || path }
        }
        const itemOf = (path) => kbMadeList().find((x) => x.path === path)
        const stopSites = kbSites.subscribe(() => {})
        const ops = {
          list: () => {
            const st = kbSites.state()
            const favs = kbFavRead()
            return {
              ready: state.data !== null && state.data !== undefined, error: state.error ? String(state.error) : '', cut: state.data !== null && state.data !== undefined && state.data.artifactsCut === true, items: kbMadeList(), pins: Array.isArray(favs.creations) ? favs.creations : Object.keys(favs.creations || {}),
              net: kbSites.shown(), sites: st.sites.filter((x) => x.state !== 'taken_down').map((x) => ({ slug: x.slug, url: x.url, at: Date.parse(x.updated_at) || 0, paths: Array.isArray(x.paths) ? x.paths : [] })),
              has: { dash: kbDashSeam() !== null, docs: kbBizMenu.has('kaby-docs') },
            }
          },
          sources: async () => {
            const out = []
            for (const x of kbCreationSources.list()) {
              if (x.id === 'dashboards') continue
              let l = []
              try { l = kbSrcItems(await x.load()) } catch (e) { l = [] }
              for (const i of l) out.push({ src: x.id, id: String(i.id), name: String(i.title || i.id), sub: String(i.sub || ''), at: i.mtimeMs || 0, label: x.label })
            }
            return out
          },
          openSource: (src, id) => { const x = kbCreationSources.list().find((y) => y.id === src); if (x === undefined) return false; try { x.open(id) } catch (e) { return false } return true },
          reload: async () => { kbSites.load(true); await load(undefined, true); return true },
          pin: (path) => { kbFavToggle('creations', path); return true },
          rename: async (path, name) => {
            const pinned = kbFavOn(kbFavRead(), 'creations', path) === true
            const r = await act('rename', path, name)
            if (r.ok === true && pinned === true && r.path !== path) { kbFavToggle('creations', path); kbFavToggle('creations', r.path) }
            return r
          },
          copy: (path) => act('duplicate', path),
          reveal: (path) => act('reveal', path),
          previews: async (paths) => { const r = await host.call('kybers/art-previews', { paths: paths }).catch(() => null); return r !== null && r !== undefined && r.ok === true && r.previews ? r.previews : {} },
          share: (path) => { const x = itemOf(path); if (x === undefined) return false; setShare({ kind: 'deliverable', id: x.path, titre: x.name, path: x.path, anchor: null }); return true },
          publish: (path, how) => { const x = itemOf(path); if (x === undefined) return false; setPub({ path: x.path, name: x.name, view: how === 'confirm' ? 'confirm' : null, anchor: null }); return true },
          update: async (path) => { const on = kbSites.siteOf(path); if (on === null) return kbSites.words('not_found'); const r = await kbSites.publish(path, on.slug); if (r.ok === true) { await kbSites.load(true); return true } return r.error === 'not_connected' ? kbe('You are not signed in to Kybernos. Pages are put online from your account.') : kbSites.words(r.error, r) },
          full: (path) => { const x = itemOf(path); if (x === undefined) return false; setPopup({ path: x.path, name: x.name }); return true },
          edit: (path) => { const x = itemOf(path); const e = x === undefined ? null : kbFileEditors.forName(x.name); if (e === null) return false; try { e.open(x.path, x.name) } catch (err) { return false } return true },
          store: async (path) => {
            const x = itemOf(path)
            if (x === undefined || x.store !== true) return false
            const r = await fetch('/kybernos-cloud/artifacts/detail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: x.storeId }) }).then((q) => q.json()).catch(() => null)
            return r !== null && r.ok === true && r.artifact && typeof r.artifact.url === 'string' ? r.artifact.url : false
          },
          chat: (text) => { try { kbStartChatText(text) } catch (e) { return false } return true },
          openChat: (sid) => { try { uiWorkspaceSvc.openSession(sid); return true } catch (e) { return false } },
          space: (id) => { set({ view: 'project', projectId: id, projectTab: 'over' }); return true },
          word: (text) => { const d = kbDashSeam(); return d === null ? text : d.word(text) },
          askDash: (id, name) => { const d = kbDashSeam(); return d === null ? false : id === undefined ? d.askCreate() : d.askImprove(id, name) },
          view: (v) => { setView(v !== null && typeof v === 'object' ? v : null); return true },
          // `r` is where the room stands in the window, `path` the shape that leaves what is over it (a menu, the window of Kaby) in sight. No answer when nothing is drawn yet.
          place: (r, path) => {
            const el = roomRef.current
            if (el === null) return false
            if (r === null) { el.style.visibility = 'hidden'; return true }
            el.style.left = r.x + 'px'; el.style.top = r.y + 'px'; el.style.width = r.w + 'px'; el.style.height = r.h + 'px'; el.style.clipPath = path; el.style.visibility = 'visible'
            return true
          },
          at: (key) => {
            at.current = key
            wantId.current = ''
            const v = key === 'dash' ? 'dashboards' : key === 'file' ? 'kaby-docs' : 'artifacts'
            if (kbMadeIsView(state.view) && KB_MADE_VIEWS[state.view] !== key) set({ view: v })
            return true
          },
        }
        const f = (op, args) => (Object.hasOwn(ops, op) ? ops[op](...(Array.isArray(args) ? args : [])) : undefined)
        window.__KB_MADE__ = f
        if (state.data === null && state.loading === false) load()
        return () => { stopSites(); if (window.__KB_MADE__ === f) delete window.__KB_MADE__ }
      }, [shown])
      if (screens === undefined) return h('p', { className: 'kbg-empty', role: 'status' }, kbt('kbui.loading'))
      if (shown === false) return h(table === 'dash' ? KbDashboardsView : table === 'file' ? KbBusinessView : ArtifactsPage, table === 'file' ? Object.assign({}, props, { id: 'kaby-docs' }) : props)
      const Show = view !== null && view.kind === 'dash' && kbDashSeam() !== null ? kbDashSeam().Show : null
      return h('div', { className: 'kbg-root', 'data-kb-page': 'creations' },
        h(screens, { chat: kbScreenChat(props), go: go.current }),
        view === null ? null : h('section', { ref: roomRef, 'data-kb': 'made-room', 'data-kb-kind': view.kind, 'aria-label': view.label || '', style: { position: 'fixed', visibility: 'hidden', overflow: 'auto', zIndex: 1, boxSizing: 'border-box', borderRadius: '14px', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', overscrollBehavior: 'contain' } },
          view.kind === 'dash' ? (Show === null ? null : h(Show, { key: view.id, id: view.id, edit: view.edit === true, tick: view.rev || 0, onRev: view.onRev })) : h(KbMadeArt, { key: view.path, path: view.path, name: view.name, rev: view.rev || 0 })),
        popup === null ? null : h(KbArtPopup, { path: popup.path, name: popup.name, onClose: () => setPopup(null) }),
        share === null ? null : h(KbShareDialog, { item: share, onClose: () => setShare(null) }),
        pub === null ? null : h(KbPublishDialog, { item: pub, onClose: () => setPub(null) }))
    }
