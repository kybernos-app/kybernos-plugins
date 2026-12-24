    // ── colonne 1 : navigation Kybernos
    const navCounts = (data) => {
      const c = { kybers: 0, conns: 0, docs: 0, skills: 0 }
      const seen = {}
      if (data !== null && data !== undefined) {
        for (const root of data.roots || []) {
          for (const k of root.kybers || []) {
            c.kybers += 1
            for (const r of (k.roles || [])) for (const t of (Array.isArray(r.tools) === true ? r.tools : [])) { if (seen[t] !== true) { seen[t] = true; c.conns += 1 } }
            c.docs += Array.isArray(k.docs) === true ? k.docs.length : 0
            c.skills += Array.isArray(k.skills) === true ? k.skills.length : 0
          }
        }
      }
      return c
    }
    // ── pages principales : Projets, Livrables & Ressources
    const ProjectsHub = (p0) => {
      const s = useStore()
      const uw = (p0 !== null && p0 !== undefined) ? p0.useWorkspaces : null
      const snapW = (typeof uw === 'function') ? uw((st) => st) : null
      const items = (snapW !== null && snapW !== undefined && Array.isArray(snapW.items) === true) ? snapW.items : []
      // Le store de workspaces est asynchrone : tant qu'il n'a pas publié sa
      // première base (`phase === 'ready'`), `items: []` veut dire « pas encore
      // lu », pas « aucun projet ». Annoncer « aucun workspace » dans cette
      // fenêtre — ou quand le store est en erreur — faisait disparaître la
      // liste, et seul un rechargement la faisait revenir.
      const wsPhase = (snapW !== null && snapW !== undefined && typeof snapW.phase === 'string') ? snapW.phase : null
      const wsState = (snapW !== null && snapW !== undefined && typeof snapW.state === 'string') ? snapW.state : null
      const wsFailed = (wsState === 'error')
      const wsUnread = (wsFailed === false && (typeof uw !== 'function' || snapW === null || snapW === undefined || wsPhase !== 'ready'))
      const wsFailMsg = (wsFailed === true && snapW.error !== null && snapW.error !== undefined && typeof snapW.error.message === 'string') ? snapW.error.message : null
      // Which of those folders still exists on disk — the snapshot cannot know. One host read on mount
      // and on every workspace change; the cards and the page banner then tell the truth (bêta 93953fad).
      const wsHp = React.useState(0)
      const bumpWsHealth = wsHp[1]
      React.useEffect(() => {
        let alive = true
        const refresh = () => { kbWsHealthReload().then(() => { if (alive === true) bumpWsHealth((n) => n + 1) }) }
        refresh()
        try { window.addEventListener('kb-domain-change', refresh) } catch (e) { /* no window */ }
        return () => { alive = false; try { window.removeEventListener('kb-domain-change', refresh) } catch (e) { /* gone */ } }
      }, [])
      // Barre unifiee Projects : recherche et tri persistes via useToolbarState.
      const tbProjects = useToolbarState('projects', { sort: 'name', viewMode: 'cards' })
      const pq = tbProjects[0].query
      const pSort = tbProjects[0].sort
      // Recherche plein texte : dès que la pilule porte ≥ 3 caractères, on
      // interroge le contenu de TOUS les chats en plus des titres de projets.
      // Debounce 350 ms — la première requête décompresse les journaux côté
      // host (puis le cache répond), on ne tape pas à chaque frappe.
      const csPair = React.useState(null)
      const csResult = csPair[0]
      const setCsResult = csPair[1]
      // Dépliage par chat : sessionId → undefined (plié) | null (en vol) |
      // tableau de hits (tous les messages du chat).
      const csExpandedPair = React.useState({})
      const csExpanded = csExpandedPair[0]
      const setCsExpanded = csExpandedPair[1]
      const csSeq = React.useRef(0)
      React.useEffect(() => {
        const q = pq.trim()
        const seq = csSeq.current + 1
        csSeq.current = seq
        setCsExpanded({})
        if (q.length < 3) { setCsResult(null); return undefined }
        // État « recherche en cours » posé tout de suite : la PREMIÈRE requête
        // d'une génération de cache décompresse tous les journaux côté host
        // (des dizaines de secondes sont possibles) — l'UI ne reste jamais
        // vide sans dire pourquoi.
        setCsResult({ q: q, out: null })
        const timer = setTimeout(async () => {
          try {
            const out = await host.call('kybers/search-content', { q: q, limit: 25 })
            if (csSeq.current === seq) setCsResult({ q: q, out: out })
          } catch (e) { if (csSeq.current === seq) setCsResult({ q: q, out: null }) }
        }, 350)
        return () => clearTimeout(timer)
      }, [pq])
      const arts = (s.data !== null && s.data !== undefined && Array.isArray(s.data.artifacts) === true) ? s.data.artifacts : []
      const wsUi = (s.data !== null && s.data !== undefined && s.data.workspaceUi !== null && s.data.workspaceUi !== undefined && typeof s.data.workspaceUi === 'object') ? s.data.workspaceUi : {}
      kbUseIconsRev()
      React.useEffect(() => { kbLoadIconNodes() }, [])
      // Sens effectif. La barre part sur « desc » — base commune a toutes les
      // pages — et le comparateur ci-dessous l'ignorait : le bandeau annoncait
      // « Nom Z → A » pendant que la liste restait A → Z, et cliquer Ascendant ou
      // Descendant ne changeait rien. Maintenant que le sens est honore, l'ancien
      // defaut retournerait la liste : on ne l'applique donc que si l'utilisateur
      // ne l'a jamais exprime (dirTouched). Un tri par nom part de A → Z, les
      // tris par compteur du plus grand au plus petit (la promesse des options).
      const pDir = (tbProjects[0].dirTouched === true)
        ? (tbProjects[0].dir === 'asc' ? 'asc' : 'desc')
        : (pSort === 'name' ? 'asc' : 'desc')
      const tbProjectsView = Object.assign({}, tbProjects[0], { dir: pDir })
      const onProjectsUpdate = (patch) => {
        const next = (patch !== null && patch !== undefined && typeof patch === 'object' && patch.dir !== undefined)
          ? Object.assign({}, patch, { dirTouched: true })
          : patch
        tbProjects[1](next)
      }
      // La page Projets listait tout, sans recherche ni tri : avec 100 threads
      // dans un projet et plusieurs projets, retrouver le sien demandait de
      // compter les cartes des yeux.
      const labelOfProject = (w) => {
        const u = (wsUi[w.workspaceId] !== null && wsUi[w.workspaceId] !== undefined && typeof wsUi[w.workspaceId] === 'object') ? wsUi[w.workspaceId] : {}
        return (typeof u.name === 'string' && u.name.length > 0) ? u.name : (w.title || w.workspaceId)
      }
      const threadsOfProject = (w) => (Array.isArray(w.sessionIds) === true ? w.sessionIds.length : 0)
      // Les livrables de l'espace de la session courante arrivent SANS
      const artTrace = (s.data !== null && s.data !== undefined && s.data.artifactTrace !== null && s.data.artifactTrace !== undefined && typeof s.data.artifactTrace === 'object') ? s.data.artifactTrace : {}
      const scanRoot = typeof artTrace.scanRoot === 'string' ? artTrace.scanRoot : null
      const loadSid = (s.data !== null && s.data !== undefined && typeof s.data.sessionId === 'string') ? s.data.sessionId : null
      const curWs = (loadSid === null) ? null : (items.filter((w) => Array.isArray(w.sessionIds) === true && w.sessionIds.indexOf(loadSid) >= 0)[0] || null)
      const artCounts = (s.data !== null && s.data !== undefined && s.data.artifactCounts !== null && s.data.artifactCounts !== undefined && typeof s.data.artifactCounts === 'object') ? s.data.artifactCounts : null
      const artsOfProject = (w) => {
        // Compteur fourni par le host des qu'il est la : il n'est pas plafonne a
        // 24 artefacts, contrairement a la liste `artifacts`.
        if (artCounts !== null && typeof artCounts[w.workspaceId] === 'number') return artCounts[w.workspaceId]
        return arts.filter((a) => {
          if (a === null || a === undefined) return false
          const wid = (a.workspaceId === null || a.workspaceId === undefined) ? '' : String(a.workspaceId)
          if (wid !== '') return wid === String(w.workspaceId)
          if (a.store === true) return false
          if (curWs === null || curWs.workspaceId !== w.workspaceId) return false
          if (scanRoot === null) return true
          return typeof a.path === 'string' && a.path.indexOf(scanRoot) === 0
        }).length
      }
      // Favoris (étoile) des projets : map localStorage lue au rendu, rechargée
      // après chaque bascule pour repeindre les cartes et le tri.
      const wsFavPair = React.useState(() => kbFavRead())
      const wsFavs = wsFavPair[0]
      const setWsFavs = wsFavPair[1]
      const wsFavToggle = (id) => { setWsFavs(kbFavToggle('workspaces', id)) }
      const wsFavOf = (w) => kbFavOn(wsFavs, 'workspaces', w.workspaceId) === true
      // Archived workspaces (lot 4): the flag lives in the workspace UI store
      // (`archived` in `.kyber-workspaces.json`) — the DSH registry exposes no
      // workspace archive, and deleting the registration is not reversible.
      // An archived workspace leaves the default list; the toggle beside the
      // create button shows only the archived ones, from where the project
      // page offers Restore (Danger zone tab).
      const wsArchPair = React.useState(false)
      const showArchived = wsArchPair[0] === true
      const archivedOf = (w) => { const u = (wsUi[w.workspaceId] !== null && wsUi[w.workspaceId] !== undefined && typeof wsUi[w.workspaceId] === 'object') ? wsUi[w.workspaceId] : {}; return u.archived === true }
      const nArchived = items.filter(archivedOf).length
      const projectsVisible = items.filter((w) => {
        if (archivedOf(w) !== showArchived) return false
        // L’étoile de la barre (showFav désormais actif) filtre le MÊME magasin
        // que les étoiles de cartes : scope `workspaces` de
        // kybernos.favorites.v1. Le tri « favoris d’abord » reste en place.
        if (tbProjects[0].fav === true && wsFavOf(w) !== true) return false
        if (pq === '') return true
        const u = (wsUi[w.workspaceId] !== null && wsUi[w.workspaceId] !== undefined && typeof wsUi[w.workspaceId] === 'object') ? wsUi[w.workspaceId] : {}
        // kbNorm (et non toLowerCase) : « reglages » doit trouver « Réglages ».
        return kbNorm(labelOfProject(w) + ' ' + (typeof u.desc === 'string' ? u.desc : '')).indexOf(kbNorm(pq)) >= 0
      }).sort((x, y) => {
        // Favoris en premier : tri stable, l’ordre relatif des non-favoris est
        // conservé quel que soit le critère actif.
        const fx = wsFavOf(x) === true ? 1 : 0
        const fy = wsFavOf(y) === true ? 1 : 0
        if (fx !== fy) return fy - fx
        const m = pDir === 'asc' ? 1 : -1
        if (pSort === 'threads') return (threadsOfProject(x) - threadsOfProject(y)) * m
        if (pSort === 'deliverables') return (artsOfProject(x) - artsOfProject(y)) * m
        return labelOfProject(x).localeCompare(labelOfProject(y), undefined, { sensitivity: 'base' }) * m
      })
      const vp = usePagedView(projectsVisible.length, 9, tbProjects[0].viewMode, (m) => tbProjects[1]({ viewMode: m }))
      const shown = (vp.mode === 'cards') ? vp.slice(projectsVisible) : projectsVisible
      const wUiOf = (w) => (wsUi[w.workspaceId] !== null && wsUi[w.workspaceId] !== undefined && typeof wsUi[w.workspaceId] === 'object') ? wsUi[w.workspaceId] : {}
      const openProject = (w) => set({ view: 'project', projectId: w.workspaceId })
      // Exporter un workspace (28/09, gabarit) : métadonnées seulement (id,
      // titre, réglages ui). Aucune création de workspace côté client — donc
      // pas de bouton Cloner ici (l'écart est documenté).
      const exportWorkspace = (w) => {
        const u = wUiOf(w)
        try {
          const payload = {
            id: w.workspaceId,
            title: (typeof u.name === 'string' && u.name.length > 0) ? u.name : (w.title || w.workspaceId),
            ui: { name: u.name, icon: u.icon, color: u.color, desc: u.desc },
          }
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
          const url = URL.createObjectURL(blob)
          const dl = document.createElement('a')
          dl.href = url
          dl.download = String(w.workspaceId || 'workspace') + '.workspace.json'
          document.body.appendChild(dl)
          dl.click()
          dl.remove()
          try { URL.revokeObjectURL(url) } catch (e2) { /* fuite bénigne */ }
        } catch (e) { /* le navigateur signale lui-même l'échec du téléchargement */ }
      }
      // The badge a card or a row wears when the host said its folder is gone (bêta 93953fad, 28/10).
      const kbWsMissingTag = () => h('span', { className: 'kb8-wsmiss', 'data-kb': 'project-missing', title: kbt('kbui.wspace.missing.hint'), style: { display: 'inline-flex', alignItems: 'center', flex: 'none', gap: '4px', fontSize: '11px', lineHeight: '16px', padding: '1px 8px', borderRadius: '999px', background: 'var(--dsw-alias-state-warn-tertiary)', color: 'var(--dsw-alias-state-warn-label)', whiteSpace: 'nowrap' } }, kbt('kbui.wspace.missing.tag'))
      const archTag = () => h('span', { className: 'kb8-wsmiss', 'data-kb': 'project-archived-tag', style: { display: 'inline-flex', alignItems: 'center', flex: 'none', gap: '4px', fontSize: '11px', lineHeight: '16px', padding: '1px 8px', borderRadius: '999px', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' } }, kbe('Archived', 'Archivé'))
      const projectCard = (w, i) => {
        const u = wUiOf(w)
        const label = (typeof u.name === 'string' && u.name.length > 0) ? u.name : (w.title || w.workspaceId)
        const nThreads = threadsOfProject(w)
        const nArts = artsOfProject(w)
        const ic = (typeof u.icon === 'string' && u.icon.length > 0) ? u.icon : 'folder'
        const co = (typeof u.color === 'string' && u.color.length > 0) ? u.color : null
        // An empty description is no line at all (« No description yet. » said nothing and cost a line on most cards).
        const d = kbShortDesc(u.desc, '')
        const wordT = kbt(nThreads === 1 ? 'kbui.pill.thread.one' : 'kbui.pill.thread.many').toLowerCase()
        const wordA = kbt(nArts === 1 ? 'kbui.pill.deliv.one' : 'kbui.pill.deliv.many').toLowerCase()
        return h('div', { className: 'kb8-card kb8-cmp kb8-cmp-top kb8-project kb8-cf' + kbIn(i), key: w.workspaceId, 'data-kb': 'project-card', style: kbCfVars(co) === null ? undefined : kbCfVars(co), onClick: () => openProject(w) },
          kbCfWatermark(ic),
          h('div', { className: 'kb8-cf-top' }, kbCfIcon(co, ic), h('span', { className: 'kb8-cf-txt' }, h('span', { className: 'kb8-name' }, label), d === '' ? null : h('p', { className: 'kb8-desc' }, d))),
          h('div', { className: 'kb8-cf-foot' },
            (kbWsMissing(w.workspaceId) === true ? kbWsMissingTag() : null),
            (archivedOf(w) === true ? archTag() : null),
            // The foot: two quiet figures, both checkable from the payload (the project's threads and its deliverables; the « docs » and
            // « goals » counters were invented: they live in their own tab, from the host's data). The word shows on hover.
            h('span', { className: 'kb8-cf-stats', 'data-kb': 'project-counts' },
              kbCfFig(Icon('messageSquare', 13), String(nThreads), wordT, nThreads + ' ' + wordT),
              kbCfFig(Icon('sparkles', 13), String(nArts), wordA, nArts + ' ' + wordA)),
            // The actions (star, share, export) show on hover or keyboard focus, and always without a hover device.
            h('div', { className: 'kb8-cardacts', 'data-kb': 'project-card-actions' },
            h('button', { type: 'button', className: 'kb-favbtn' + (wsFavOf(w) === true ? ' on' : ''), 'data-kb': 'favorite-star', 'data-scope': 'workspaces', 'data-id': w.workspaceId, title: kbt(wsFavOf(w) === true ? 'kbui.unfav' : 'kbui.fav'), 'aria-label': kbt(wsFavOf(w) === true ? 'kbui.unfav' : 'kbui.fav'), onClick: (e2) => { e2.stopPropagation(); wsFavToggle(w.workspaceId) } }, Icon('star', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-share', title: kbt('kbui.share'), 'aria-label': kbt('kbui.share'), onClick: (e2) => { e2.stopPropagation(); setWsShare({ kind: 'workspace', id: w.workspaceId, titre: label, anchor: kbAncreDe(e2.currentTarget) }) } }, Icon('share', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-export', title: kbt('kbui.action.export'), 'aria-label': kbt('kbui.action.export'), onClick: (e2) => { e2.stopPropagation(); exportWorkspace(w) } }, Icon('download', 13)))))
      }
      // Workspaces list row: the face of the card laid flat. The two figures (threads, deliverables) are in fixed columns; the star, share and
      // export actions are the card's, and show on hover. One grey line, the description, or nothing.
      const projectRow = (w, i) => {
        const u = wUiOf(w)
        const label = (typeof u.name === 'string' && u.name.length > 0) ? u.name : (w.title || w.workspaceId)
        const nThreads = threadsOfProject(w)
        const nArts = artsOfProject(w)
        const ic = (typeof u.icon === 'string' && u.icon.length > 0) ? u.icon : 'folder'
        const co = (typeof u.color === 'string' && u.color.length > 0) ? u.color : null
        const d = kbShortDesc(u.desc, '')
        const wordT = kbt(nThreads === 1 ? 'kbui.pill.thread.one' : 'kbui.pill.thread.many').toLowerCase()
        const wordA = kbt(nArts === 1 ? 'kbui.pill.deliv.one' : 'kbui.pill.deliv.many').toLowerCase()
        const fav = wsFavOf(w) === true
        return h('div', { className: 'kb8-row kb8-rf' + kbIn(i), key: w.workspaceId, 'data-kb': 'project-row', style: kbCfVars(co) === null ? undefined : kbCfVars(co), onClick: () => openProject(w) },
          kbCfIcon(co, ic, undefined, false, 34),
          (kbWsMissing(w.workspaceId) === true ? kbWsMissingTag() : null),
          (archivedOf(w) === true ? archTag() : null),
          h('span', { className: 'kb8-rf-txt' }, h('span', { className: 'kb8-name' }, label), d === '' ? null : h('span', { className: 'kb8-rf-sub' }, d)),
          h('span', { className: 'kb8-rf-figs', 'data-kb': 'project-row-counts' },
            kbCfFig(Icon('messageSquare', 13), String(nThreads), wordT, nThreads + ' ' + wordT, { className: 'kb8-rf-c1' }),
            kbCfFig(Icon('sparkles', 13), String(nArts), wordA, nArts + ' ' + wordA, { className: 'kb8-rf-c1' })),
          h('span', { className: 'kb8-rf-acts' },
            h('button', { type: 'button', className: 'kb-favbtn' + (fav ? ' on' : ''), 'data-kb': 'favorite-star', 'data-scope': 'workspaces', 'data-id': w.workspaceId, title: kbt(fav ? 'kbui.unfav' : 'kbui.fav'), 'aria-label': kbt(fav ? 'kbui.unfav' : 'kbui.fav'), onClick: (e2) => { e2.stopPropagation(); wsFavToggle(w.workspaceId) } }, Icon('star', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-share', title: kbt('kbui.share'), 'aria-label': kbt('kbui.share'), onClick: (e2) => { e2.stopPropagation(); setWsShare({ kind: 'workspace', id: w.workspaceId, titre: label, anchor: kbAncreDe(e2.currentTarget) }) } }, Icon('share', 13)),
            h('button', { type: 'button', className: 'kb-favbtn', 'data-kb': 'action-export', title: kbt('kbui.action.export'), 'aria-label': kbt('kbui.action.export'), onClick: (e2) => { e2.stopPropagation(); exportWorkspace(w) } }, Icon('download', 13))),
          Icon('chevronRight', 14))
      }
      // Fiche « Partager » d'un projet : rendue en portail à la fin de la page.
      const wsSharePair = React.useState(null)
      const wsShare = wsSharePair[0]
      const setWsShare = wsSharePair[1]
      // « Nouveau projet » : un projet DSH EST un espace de travail — un dossier
      const createPair = React.useState(null)
      const projCreate = createPair[0]
      const setProjCreate = createPair[1]
      const createErrPair = React.useState(null)
      const projCreateErr = createErrPair[0]
      const setProjCreateErr = createErrPair[1]
      const createOkPair = React.useState(null)
      const projCreateOk = createOkPair[0]
      const setProjCreateOk = createOkPair[1]
      const newProject = async () => {
        if (projCreate !== null) return
        setProjCreateErr(null)
        setProjCreateOk(null)
        const picker = (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.pickDirectory === 'function') ? uiWorkspaceSvc : null
        // The multi-device satellite offers one dialog: no folder (a private folder it creates) or a folder of the
        // computer. Absent, or unable to show it, the native chooser is the whole flow, as before.
        let mdSeam = null
        try { mdSeam = globalThis[Symbol.for('kybernos.multiDevice')] } catch (e) { mdSeam = null }
        const mdOk = mdSeam !== null && mdSeam !== undefined && typeof mdSeam.choose === 'function'
        if (picker === null && mdOk !== true) { setProjCreateErr(kbt('kbui.new.project.nopicker')); return }
        let dir = null
        try {
          setProjCreate('picking')
          if (mdOk === true) {
            try { dir = await mdSeam.choose() } catch (e) { dir = picker !== null ? await picker.pickDirectory() : null }
          } else {
            dir = await picker.pickDirectory()
          }
        } catch (e) {
          setProjCreate(null)
          setProjCreateErr(errText(e))
          return
        }
        // Annulation du sélecteur natif : rien à créer, rien à dire.
        if (dir === null || dir === undefined || String(dir).length === 0) { setProjCreate(null); return }
        setProjCreate('creating')
        try {
          const wsSvc = ctx.get('workspaces')
          if (wsSvc === null || wsSvc === undefined || typeof wsSvc.create !== 'function') throw new Error(kbt('kbui.new.project.noworkspaces'))
          const created = await wsSvc.create({ path: String(dir) })
          const wid = (created !== null && created !== undefined && typeof created.workspaceId === 'string' && created.workspaceId.length > 0) ? created.workspaceId : null
          if (wid === null) throw new Error(kbt('kbui.new.project.noid'))
          setProjCreate(null)
          setProjCreateOk(typeof created.title === 'string' && created.title.length > 0 ? created.title : String(dir))
          // Le store des espaces de travail est la source de la fiche : on
          // n'ouvre le projet que s'il y est deja, sinon la fiche dirait
          // « projet introuvable ».
          let known = false
          try {
            const snap2 = wsSvc.list.getSnapshot()
            known = (snap2 !== null && snap2 !== undefined && Array.isArray(snap2.items) === true && snap2.items.some((w2) => w2 !== null && w2 !== undefined && w2.workspaceId === wid))
          } catch (e2) { known = false }
          if (known === true) set({ view: 'project', projectId: wid, projectTab: kbt('kbui.details') })
        } catch (e) {
          setProjCreate(null)
          setProjCreateErr(errText(e))
        }
      }
      // Action primaire de la page : `trailing` de la barre (même section que
      // partout), et seule dans `.kb6-headacts` quand la liste est vide, donc
      // sans barre.
      const projCreateBtn = h('button', {
        type: 'button', className: 'kb8-primary', 'data-kb': 'project-create',
        disabled: projCreate !== null,
        title: kbt('kbui.new.project.hint'),
        onClick: () => { newProject() },
      },
        Icon('plus', 16),
        kbt(projCreate === 'creating' ? 'kbui.new.project.creating' : (projCreate === 'picking' ? 'kbui.new.project.picking' : 'kbui.create')))
      const archToggleBtn = (nArchived > 0 || showArchived === true)
        ? h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'projects-archived-toggle', 'aria-pressed': showArchived, title: kbe('Show archived workspaces only', 'Afficher uniquement les espaces archivés'), onClick: () => wsArchPair[1](showArchived !== true) }, kbe('Archived', 'Archivés') + ' (' + nArchived + ')')
        : null
      return h('div', { className: 'kb8-page' },
        h('div', { className: 'kb6-headrow' },
          h('div', { className: 'kb6-headcol' },
            h('div', { className: 'kb6-titlerow' }, h(KbHomeButton), h('h1', { className: 'kb6-title' }, kbDomainTitle('projects', kbt('kbui.projects'))), kbPagePill('workspaces', kbt('kbui.project.holds'), kbDomainTitle('projects', kbt('kbui.projects')))),
            kbSubFallback('kb8-sub', kbt('kbui.project.holds'))),
          h(KbModuleActions, { id: 'projects', title: kbDomainTitle('projects', kbt('kbui.projects')) }),
          (items.length > 0
            ? h(KbToolbar, { page: true, barScope: 'projects', state: tbProjectsView, onUpdate: onProjectsUpdate, searchPlaceholder: kbt('kbui.search.project'), sortOptions: [{ id: 'name', label: kbt('kbui.sort.az') }, { id: 'threads', label: kbt('kbui.sort.mostthreads') }, { id: 'deliverables', label: kbt('kbui.sort.mostdeliverables') }], total: items.length, shown: projectsVisible.length, trailing: h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, archToggleBtn, projCreateBtn) })
            : h('div', { className: 'kb6-headacts' }, archToggleBtn, projCreateBtn))),
        (projCreateErr !== null
          ? h('div', { role: 'alert', className: 'kb8-sub', 'data-kb': 'project-create-error', style: { color: 'var(--dsw-alias-state-error-primary)' } }, kbt('kbui.error') + projCreateErr)
          : null),
        (projCreateOk !== null
          ? h('div', { role: 'status', className: 'kb8-sub', 'data-kb': 'project-create-ok' }, kbt('kbui.new.project.created') + projCreateOk)
          : null),
        (items.length === 0 && wsFailed === true ? h('div', { className: 'kb9-empty' }, kbt('kbui.workspaces.unavailable') + (wsFailMsg === null ? '.' : ' — ' + wsFailMsg)) : null),
        // Not read yet: bones the size of the real cards or rows (it used to be a line of text that the list then pushed down).
        (items.length === 0 && wsUnread === true
          ? kbSkelWrap(kbt('kbui.loading'), '', vp.mode === 'list'
            ? h('div', { className: 'kb8-rows' }, [0, 1, 2, 3].map((i) => h('div', { className: 'kb8-row kb-sk-row', key: 'pr' + i },
              kbBone(36, 36, null, 12),
              h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '6px' } }, kbBone(i % 2 === 0 ? '28%' : '20%', 13), kbBone('18%', 10)),
              kbBone(150, 22, 'pill'))))
            : h('div', { className: 'kb8-grid kb8-cmp' }, [0, 1, 2].map((i) => h('div', { className: 'kb8-card kb8-cmp kb8-project kb-sk-row', key: 'pc' + i },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
                kbBone(38, 38, null, 13),
                h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '6px' } }, kbBone(i % 2 === 0 ? '50%' : '38%', 14), kbBone('30%', 11))),
              h('div', { style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8px', height: 36 } }, kbBone('92%', 10), kbBone('60%', 10))))))
          : null),
        (items.length === 0 && wsFailed === false && wsUnread === false ? h('div', { className: 'kb9-empty' }, kbt('ui.noworkspace')) : null),
        (items.length > 0 && projectsVisible.length === 0 ? h('div', { className: 'kb9-empty' }, kbt('kbui.no.project.match') + pq + '\u201d.') : null),
        (vp.mode === 'list'
          ? h('div', { className: 'kb8-rows', 'data-kb': 'project-rows' }, shown.map((w, i) => projectRow(w, i)))
          : h('div', { className: 'kb8-grid kb8-cmp', ref: vp.gridRef }, shown.map((w, i) => projectCard(w, i)))),
        // Section « trouvé dans les chats » : elle vit sous la grille de
        // projets, visible seulement quand une requête de ≥ 3 caractères est
        // en vol ou servie. Chaque ligne ouvre VRAIMENT le chat
        // (uiWorkspaceSvc.openSession).
        (() => {
          if (csResult === null) return null
          const out = csResult.out
          const sessions = (out !== null && out !== undefined && Array.isArray(out.sessions) === true) ? out.sessions : []
          const excerptOf = (hit) => {
            const s0 = Math.max(0, hit.matchStart)
            const s1 = Math.min(hit.excerpt.length, s0 + hit.matchLen)
            return h('span', { className: 'kbcs-excerpt' },
              h('span', null, hit.excerpt.slice(0, s0)),
              h('mark', { className: 'kbcs-mark' }, hit.excerpt.slice(s0, s1)),
              h('span', null, hit.excerpt.slice(s1)))
          }
          const dateOf = (t) => {
            if (typeof t !== 'number' || Number.isFinite(t) !== true) return ''
            try { return new Date(t).toLocaleDateString(undefined, { day: '2-digit', month: 'short' }) } catch (e) { return '' }
          }
          // Compteur exact par chat : N messages trouvés (M occurrences),
          // pluriels réels par clés — jamais « (s) » mécanique.
          const countLabel = (ses) => {
            const n = typeof ses.messageCount === 'number' ? ses.messageCount : (Array.isArray(ses.hits) === true ? ses.hits.length : 0)
            const o = typeof ses.occurrences === 'number' ? ses.occurrences : null
            let base = n + ' ' + kbt(n === 1 ? 'kbcs.msg.one' : 'kbcs.msg.many')
            if (o !== null) base += ' · ' + o + ' ' + kbt(o === 1 ? 'kbcs.occ.one' : 'kbcs.occ.many')
            return base
          }
          const rowOf = (ses) => {
            const expanded = csExpanded[ses.sessionId]
            // Échantillon par défaut, liste complète une fois déplié.
            const hits = Array.isArray(expanded) === true ? expanded : (Array.isArray(ses.hits) === true ? ses.hits.slice(0, 2) : [])
            const shown = hits.length
            const total = typeof ses.messageCount === 'number' ? ses.messageCount : shown
            const canMore = (expanded === undefined) && (ses.hitsTruncated === true || total > shown)
            return h('div', { className: 'kb8-row kbcs-row', key: ses.sessionId, 'data-kb': 'content-search-row' },
              h('div', { className: 'kbcs-cell' },
                h('div', { className: 'kbcs-head' },
                  h('button', {
                    type: 'button', className: 'kbcs-chatname', 'data-kb': 'content-search-open',
                    title: kbt('kbcs.open'),
                    onClick: () => { try { uiWorkspaceSvc.openSession(ses.sessionId) } catch (e) { /* navigation indisponible */ } },
                  }, (typeof ses.title === 'string' && ses.title.length > 0 ? ses.title : ses.sessionId.slice(0, 8))),
                  h('span', { className: 'kbcs-count' }, countLabel(ses)),
                  (typeof ses.workspace === 'string' && ses.workspace.length > 0 ? h('span', { className: 'kbcs-ws' }, ses.workspace.split('/').filter((x) => x.length > 0).slice(-1)[0]) : null)),
                hits.map((hit, i) => h('div', { className: 'kbcs-line', key: i },
                  h('span', { className: 'kbcs-role' }, kbt('kbcs.role.' + (hit.role === 'user' ? 'user' : 'assistant')) + (dateOf(hit.time) !== '' ? ' · ' + dateOf(hit.time) : '') + ' —'),
                  excerptOf(hit))),
                (canMore === true
                  ? h('button', {
                      type: 'button', className: 'kbcs-more', 'data-kb': 'content-search-more',
                      disabled: csExpanded[ses.sessionId] === null,
                      onClick: async (ev) => {
                        ev.stopPropagation()
                        setCsExpanded(Object.assign({}, csExpanded, { [ses.sessionId]: null }))
                        try {
                          const more = await host.call('kybers/search-content', { q: csResult.q, sessionId: ses.sessionId })
                          const ses2 = (more !== null && more !== undefined && Array.isArray(more.sessions) === true && more.sessions.length > 0) ? more.sessions[0] : null
                          setCsExpanded(Object.assign({}, csExpanded, { [ses.sessionId]: (ses2 !== null && Array.isArray(ses2.hits) === true) ? ses2.hits : [] }))
                        } catch (e) { setCsExpanded(Object.assign({}, csExpanded, { [ses.sessionId]: [] })) }
                      },
                    }, kbt('kbcs.see.all'))
                  : null),
                (csExpanded[ses.sessionId] === null ? h('div', { className: 'kbcs-line' }, h('span', { className: 'kbcs-role' }, kbt('kbcs.loading'))) : null)))
          }
          return h('div', { className: 'kbcs-block', 'data-kb': 'content-search-results' },
            h('h2', { className: 'kbcs-title' }, kbt('kbcs.title')),
            h('p', { className: 'kb8-sub' }, kbt('kbcs.hint')),
            h('div', { className: 'kb8-rows' }, sessions.map(rowOf)),
            (out === null ? h('p', { className: 'kb8-sub' }, kbt('kbcs.loading')) : null),
            (out !== null && sessions.length === 0 ? h('p', { className: 'kb8-sub' }, kbt('kbcs.empty')) : null),
            (out !== null && out.truncated === true ? h('p', { className: 'kb8-sub' }, kbt('kbcs.truncated')) : null))
        })(),
        h(KbPager, { page: vp.page, setPage: vp.setPage, pages: vp.pages }),
        (wsShare !== null ? h(KbShareDialog, { item: wsShare, onClose: () => setWsShare(null) }) : null))
    }
    // The multi-device satellite's cards for the Details tab (`part`: 'folder' or 'advanced'). Null when it is off or fails.
    const kbMdExtras = (part, wsItem, openEnvironments) => {
      try {
        const md = globalThis[Symbol.for('kybernos.multiDevice')]
        if (md === undefined || md === null || typeof md.detailsExtras !== 'function' || wsItem === null || wsItem === undefined) return null
        return md.detailsExtras({ part: part, workspaceId: wsItem.workspaceId, title: wsItem.title, path: typeof wsItem.path === 'string' ? wsItem.path : null, openEnvironments: openEnvironments })
      } catch (e) { return null }
    }
    // ── Instructions of a workspace: a text sent with the prompt of its sessions (host: workspace-instructions.mjs) ──
    const KbWsInstructions = (p) => {
      const ws = p.ws
      const pair = React.useState({ loading: true, text: '', saved: '', also: false, savedAlso: false, max: 4000, folder: '', error: null, busy: false })
      const st = pair[0]
      const setSt = pair[1]
      const url = kbApiBase() + '/workspace-instructions'
      React.useEffect(() => {
        let dead = false
        setSt((x) => Object.assign({}, x, { loading: true, error: null }))
        fetch(url + '?workspaceId=' + encodeURIComponent(ws.workspaceId), { cache: 'no-store' }).then((r) => r.json()).then((j) => {
          if (dead === true) return
          if (j !== null && j !== undefined && j.ok === true) setSt({ loading: false, text: j.text, saved: j.text, also: j.alsoAgents === true, savedAlso: j.alsoAgents === true, max: j.max || 4000, folder: j.folder || '', error: null, busy: false })
          else setSt((x) => Object.assign({}, x, { loading: false, error: 'generic' }))
        }).catch(() => { if (dead === false) setSt((x) => Object.assign({}, x, { loading: false, error: 'generic' })) })
        return () => { dead = true }
      }, [ws.workspaceId])
      const dirty = st.text !== st.saved || st.also !== st.savedAlso
      const save = () => {
        if (st.busy === true) return
        setSt((x) => Object.assign({}, x, { busy: true, error: null }))
        fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: ws.workspaceId, text: st.text, alsoAgents: st.also }) })
          .then((r) => r.json()).then((j) => {
            if (j !== null && j !== undefined && j.ok === true) setSt((x) => Object.assign({}, x, { busy: false, saved: j.text, text: j.text, savedAlso: j.alsoAgents === true, also: j.alsoAgents === true, error: null }))
            else setSt((x) => Object.assign({}, x, { busy: false, error: j !== null && j !== undefined && typeof j.error === 'string' ? j.error : 'generic' }))
          }).catch(() => setSt((x) => Object.assign({}, x, { busy: false, error: 'generic' })))
      }
      const card = { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '11px' }
      const errKey = st.error === null ? null : (['too-long', 'folder-missing', 'agents-write-failed'].indexOf(st.error) >= 0 ? 'kbwi.err.' + st.error : 'kbwi.err.generic')
      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' }, 'data-kb': 'project-instructions' },
        h('div', { style: card },
          h('span', { className: 'kb8-parent' }, kbt('kbwi.head')),
          h('span', { className: 'kb8-sub' }, kbt('kbwi.lead')),
          h('textarea', {
            value: st.text, rows: 9, maxLength: st.max, disabled: st.loading === true, 'data-kb': 'project-instructions-text',
            'aria-label': kbt('kbwi.head'), placeholder: kbt('kbwi.ph'),
            onChange: (e) => { const v = e.target.value; setSt((x) => Object.assign({}, x, { text: v, error: null })) },
            style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', background: 'var(--dsw-alias-bg-layer-1)', padding: '12px 14px', fontSize: '14px', lineHeight: '1.5', color: 'var(--dsw-alias-label-primary)', resize: 'vertical', fontFamily: 'inherit', minHeight: '160px' }
          }),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
            h('span', { className: 'kb8-sub', style: { flex: 1 } }, kbt('kbwi.order') + ' (' + String(st.text.length) + '/' + String(st.max) + ')'),
            h('span', { style: { fontSize: '12.5px', color: errKey !== null ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-label-secondary)' }, role: errKey !== null ? 'alert' : undefined },
              errKey !== null ? kbt(errKey) : (st.loading === true ? kbt('kbwi.loading') : (st.busy === true ? kbt('kbwi.saving') : (dirty === true ? kbt('kbwi.unsaved') : kbt('kbwi.saved'))))),
            h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'project-instructions-save', disabled: dirty !== true || st.busy === true || st.loading === true, onClick: save }, kbt('kbwi.save')))),
        h('label', { style: Object.assign({}, card, { flexDirection: 'row', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }) },
          h('input', { type: 'checkbox', checked: st.also === true, disabled: st.loading === true, 'data-kb': 'project-instructions-agents', onChange: (e) => { const v = e.target.checked; setSt((x) => Object.assign({}, x, { also: v, error: null })) }, style: { marginTop: '3px' } }),
          h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px' } },
            h('span', { style: { fontSize: '14px' } }, kbt('kbwi.also')),
            h('span', { className: 'kb8-sub' }, kbt('kbwi.also.sub') + (st.folder !== '' ? ' (' + st.folder + '/AGENTS.md)' : '')))))
    }
    const ProjectDetail = (p0) => {
      const s = useStore()
      const uw = (p0 !== null && p0 !== undefined) ? p0.useWorkspaces : null
      const snapW = (typeof uw === 'function') ? uw((st) => st) : null
      const items = (snapW !== null && snapW !== undefined && Array.isArray(snapW.items) === true) ? snapW.items : []
      const ws = items.filter((w) => w.workspaceId === s.projectId)[0] || null
      const us = (p0 !== null && p0 !== undefined) ? p0.useSessions : null
      const snapS = (typeof us === 'function') ? us((st) => st) : null
      const byId = (snapS !== null && snapS !== undefined && snapS.byId !== null && snapS.byId !== undefined) ? snapS.byId : {}
      const currentSid = (snapS !== null && snapS !== undefined) ? snapS.current : undefined
      const tabPair = React.useState(typeof s.projectTab === 'string' && s.projectTab.length > 0 && kbProjectTabHidden(s.projectTab) === false ? s.projectTab : 'Threads')
      const tab = tabPair[0]
      const setTab = tabPair[1]
      const qPair = React.useState('')
      const q = qPair[0]
      const setQ = qPair[1]
      const wsUiAll = (s.data !== null && s.data !== undefined && s.data.workspaceUi !== null && s.data.workspaceUi !== undefined && typeof s.data.workspaceUi === 'object') ? s.data.workspaceUi : {}
      const wsUi = (ws !== null && wsUiAll[ws.workspaceId] !== null && wsUiAll[ws.workspaceId] !== undefined && typeof wsUiAll[ws.workspaceId] === 'object') ? wsUiAll[ws.workspaceId] : {}
      const namePair = React.useState('')
      const nameDraft = namePair[0]
      const setNameDraft = namePair[1]
      const iconPair = React.useState('')
      const iconDraft = iconPair[0]
      const setIconDraft = iconPair[1]
      const colorPair = React.useState('')
      const colorDraft = colorPair[0]
      const setColorDraft = colorPair[1]
      // Description courte du projet : elle s'affiche sur la carte et se regle
      // ici. Meme magasin que le nom/l'icone/la couleur (.kyber-workspaces.json).
      const descPair = React.useState('')
      const descDraft = descPair[0]
      const setDescDraft = descPair[1]
      // Sélection de skills rattachées au projet (onglet Skills) : elle vit
      const savePair = React.useState(null)
      const saveState = savePair[0]
      const setSaveState = savePair[1]
      const timerRef = React.useRef(null)
      const lookPair = React.useState(false)
      kbUseIconsRev()
      React.useEffect(() => { kbLoadIconNodes() }, [])
      React.useEffect(() => { if (typeof s.projectTab === 'string' && s.projectTab !== '' && kbProjectTabHidden(s.projectTab) === false) setTab(s.projectTab) }, [s.projectTab, s.projectId])
      // The drafts follow the saved values: when the project opens, and again when they arrive late (the page keeps the project open while its settings load)
      // or change from elsewhere; never while the person has an edit that is not saved yet.
      const savedSig = JSON.stringify([wsUi.name, wsUi.icon, wsUi.color, wsUi.desc])
      React.useEffect(() => {
        if (ws === null) return undefined
        if (saveState === 'pending' || saveState === 'saving') return undefined
        const u = (wsUiAll[ws.workspaceId] !== null && wsUiAll[ws.workspaceId] !== undefined) ? wsUiAll[ws.workspaceId] : {}
        setNameDraft(typeof u.name === 'string' && u.name.length > 0 ? u.name : (ws.title || ws.workspaceId))
        setIconDraft(typeof u.icon === 'string' && u.icon.length > 0 ? u.icon : 'folder')
        setColorDraft(typeof u.color === 'string' && u.color.length > 0 ? u.color : '')
        setDescDraft(typeof u.desc === 'string' ? u.desc : '')
        return undefined
      }, [s.projectId, savedSig])
      React.useEffect(() => () => { if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* deja nettoye */ } } }, [])
      // The multi-device satellite saves the name and goal of a new workspace after the page has opened: it says so, the settings are read again.
      React.useEffect(() => { const f = () => { try { load() } catch (e) { /* reload */ } }; try { window.addEventListener('kybernos:workspace-ui', f) } catch (e) { return undefined } return () => { try { window.removeEventListener('kybernos:workspace-ui', f) } catch (e) { /* gone */ } } }, [])
      // A tab whose data is not read yet passes PROJ_LOADING instead of a sentence: bones in the box of the rows, not a line of text.
      const PROJ_LOADING = 'kb:project-loading'
      const projSkel = () => kbSkelWrap(kbt('kbui.loading'), '', h('div', { className: 'kb8-rows' }, [0, 1, 2, 3].map((i) => h('div', { key: 'sk' + i, className: 'kb8-row kb-sk-row' },
        kbBone(36, 36, null, 12),
        h('span', { style: { display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, gap: '6px' } }, kbBone(i % 2 === 0 ? '34%' : '26%', 13), kbBone('52%', 10)),
        kbBone(70, 22, 'pill')))))
      const empty = (label) => (label === PROJ_LOADING ? projSkel() : h('div', { className: 'kb9-empty' }, label))
      // An empty tab: the drawing, what lives here, and the way to add the first one. Bones while the project is still being read.
      const emptyX = (o) => (projLoading === true ? projSkel() : KbEmptyState(o))
      const startChatHere = () => {
        try { if (uiWorkspaceSvc !== null && uiWorkspaceSvc !== undefined && typeof uiWorkspaceSvc.startSession === 'function' && ws !== null) { uiWorkspaceSvc.startSession(ws.workspaceId); set({ view: null }) } } catch (e) { /* no chat opened */ }
      }
      const chatAction = (label) => ({ act: 'new-chat', label: label, run: startChatHere })
      const hit = (t) => q === '' || String(t).toLowerCase().indexOf(q.toLowerCase()) >= 0
      // ── Donnees du projet absentes de la charge utile
      // Trois choses ne sont connues que du host : quels kybers ont tourne dans
      // les threads du projet (`.active/<sessionId>`), ou en sont leurs objectifs
      // et quels documents l'utilisateur y a envoyes. Une route dediee y repond —
      // `load` ne paie pas ce cout. Les hooks de pagination sont appeles ici,
      // inconditionnellement, avant le retour anticipe « projet introuvable ».
      const projSids = (ws !== null && Array.isArray(ws.sessionIds) === true) ? ws.sessionIds.filter((x) => typeof x === 'string').slice(0, 40) : []
      const projSidKey = projSids.join(',')
      kbUseProjRev()
      const projData = kbProjectData(projSidKey, projSids)
      React.useEffect(() => { if (tab === kbt('kbui.objectifs')) kbProjRefresh(projSidKey, projSids) }, [tab, projSidKey])
      const projLoading = (projData === null && projSidKey !== '')
      // Kybers du projet = ceux declares actifs dans au moins un de ses threads.
      const projActiveIds = []
      if (projData !== null && projData !== undefined && projData.active !== null && typeof projData.active === 'object') {
        for (const sid of Object.keys(projData.active)) {
          const list = Array.isArray(projData.active[sid]) === true ? projData.active[sid] : []
          for (const id of list) if (typeof id === 'string' && projActiveIds.indexOf(id) < 0) projActiveIds.push(id)
        }
      }
      const projKybers = []
      const kbRoots = (s.data !== null && s.data !== undefined && Array.isArray(s.data.roots) === true) ? s.data.roots : []
      for (const root of kbRoots) {
        for (const k of (Array.isArray(root.kybers) === true ? root.kybers : [])) {
          const kid = String(k.id === null || k.id === undefined ? '' : k.id).toLowerCase()
          if (projActiveIds.indexOf(kid) >= 0) projKybers.push({ rootLabel: root.label, k: k })
        }
      }
      const kbNameOf = (k) => (typeof k.ui === 'object' && k.ui !== null && typeof k.ui.name === 'string' && k.ui.name.length > 0) ? k.ui.name : String(k.id)
      // ── Skills : catalogue COCHABLE de la fiche projet
      // La maquette demande des cases à cocher : on liste donc toutes les
      // compétences connues de l'environnement (chaque kyber installé, dossier
      // `skills/` + bloc kyber.yml), pas seulement celles des kybers déjà
      // actifs du projet — sinon rien ne serait rattachable. `skills` est la
      // sélection persistée du projet (host `workspace-skills`, même magasin
      // `.kyber-workspaces.json` que nom/icône/couleur) ; une ligne « fantôme »
      // reste affichée pour pouvoir détacher une skill plus détectée.
      // Sélection effective : la superposition du store si elle existe pour ce
      // workspace (écriture optimiste en cours), sinon la sélection du host.
      const skillsOverlay = (s.skillsSel !== null && s.skillsSel !== undefined && typeof s.skillsSel === 'object') ? s.skillsSel : {}
      const skillsErr = (typeof s.skillsErr === 'string') ? s.skillsErr : null
      const skillsBusy = (s.skillsBusy === true)
      const skillWid = (ws !== null && ws !== undefined) ? ws.workspaceId : null
      const skillSelList = ((skillWid !== null && skillsOverlay[skillWid] !== undefined && Array.isArray(skillsOverlay[skillWid]) === true)
        ? skillsOverlay[skillWid]
        : (Array.isArray(wsUi.skills) === true ? wsUi.skills : [])).filter((x) => typeof x === 'string')
      const skillIsAttached = (rowKey) => skillSelList.some((x) => x.toLowerCase() === rowKey)
      const skillRows = []
      {
        const seenSkill = {}
        const pushSkill = (rawName, where, kyberLabel) => {
          const n = String(rawName === null || rawName === undefined ? '' : rawName).trim()
          if (n.length === 0) return
          const rowKey = n.toLowerCase()
          if (seenSkill[rowKey] === true) return
          seenSkill[rowKey] = true
          // La recherche de l'onglet filtre nom + kyber porteur.
          if (hit(n + ' ' + kyberLabel) === false) return
          skillRows.push({ key: rowKey, name: n, where: where, kyber: kyberLabel, ghost: false, attached: skillIsAttached(rowKey) })
        }
        for (const root of kbRoots) {
          for (const k of (Array.isArray(root.kybers) === true ? root.kybers : [])) {
            const label = kbNameOf(k)
            for (const s1 of (Array.isArray(k.skills) === true ? k.skills : [])) pushSkill(s1, kbe('skills folder', 'dossier de compétences'), label)
            for (const s2 of (Array.isArray(k.skillsDeclared) === true ? k.skillsDeclared : [])) pushSkill(s2, kbe('team file', 'fichier d’équipe'), label)
          }
        }
        for (const g of skillSelList) {
          const rowKey = g.trim().toLowerCase()
          if (rowKey.length === 0 || seenSkill[rowKey] === true) continue
          seenSkill[rowKey] = true
          if (hit(g) === false) continue
          skillRows.push({ key: rowKey, name: g.trim(), where: null, kyber: null, ghost: true, attached: true })
        }
        // Comme la maquette : les rattachées d'abord, puis l'ordre alphabétique.
        skillRows.sort((a, b) => ((b.attached === true ? 1 : 0) - (a.attached === true ? 1 : 0)) || a.name.localeCompare(b.name))
      }
      // Rattachement/détachement d'une skill : superposition optimiste dans le
      // store, écriture host immédiate (POST workspace-skills), retour arrière
      // + message si la route échoue ; en cas de succès la superposition est
      // levée APRÈS que `load()` a rapporté la vérité du host (aucun clignotement).
      const toggleSkill = async (row) => {
        if (ws === null || skillsBusy === true) return
        const cur = skillSelList.slice()
        const next = (cur.some((x) => x.toLowerCase() === row.key) === true)
          ? cur.filter((x) => x.toLowerCase() !== row.key)
          : cur.concat([row.name])
        const overlayAfter = Object.assign({}, skillsOverlay)
        overlayAfter[skillWid] = next
        set({ skillsErr: null, skillsSel: overlayAfter, skillsBusy: true })
        try {
          const res = await host.call('kybers/workspace-skills', { workspaceId: ws.workspaceId, skills: next })
          if (res === null || res === undefined || res.ok !== true) {
            const revert = Object.assign({}, skillsOverlay)
            if (cur.length > 0) revert[skillWid] = cur
            else delete revert[skillWid]
            set({ skillsSel: revert, skillsBusy: false, skillsErr: (res !== null && res !== undefined && typeof res.error === 'string' && res.error.length > 0) ? res.error : kbe('unknown error') })
          } else {
            try { await load() } catch (e2) { /* resynchronisation best effort */ }
            const overlayClear = Object.assign({}, skillsOverlay)
            delete overlayClear[skillWid]
            set({ skillsSel: overlayClear, skillsBusy: false })
          }
        } catch (e) {
          const revert = Object.assign({}, skillsOverlay)
          if (cur.length > 0) revert[skillWid] = cur
          else delete revert[skillWid]
          set({ skillsSel: revert, skillsBusy: false, skillsErr: errText(e) })
        }
      }
      // The apps ticked for this project (Connectors tab): the same mechanics as the skills above, an overlay in the store over `wsUi.connectors`
      // (host `workspace-connectors`, same file as the skills). The selection is by app, never by account: ticking Gmail is for every Gmail account.
      const connPickOverlay = (s.connPick !== null && s.connPick !== undefined && typeof s.connPick === 'object') ? s.connPick : {}
      const connPickErr = (typeof s.connPickErr === 'string') ? s.connPickErr : null
      const connPickBusy = (s.connPickBusy === true)
      const connPickList = ((skillWid !== null && connPickOverlay[skillWid] !== undefined && Array.isArray(connPickOverlay[skillWid]) === true)
        ? connPickOverlay[skillWid]
        : (Array.isArray(wsUi.connectors) === true ? wsUi.connectors : [])).filter((x) => typeof x === 'string')
      const toggleConn = async (row) => {
        if (ws === null || connPickBusy === true || row.declared === true || typeof row.slug !== 'string' || row.slug === '') return
        const cur = connPickList.slice()
        const next = cur.indexOf(row.slug) >= 0 ? cur.filter((x) => x !== row.slug) : cur.concat([row.slug])
        const withOverlay = (list) => { const o = Object.assign({}, connPickOverlay); if (list === null) delete o[skillWid]; else o[skillWid] = list; return o }
        set({ connPickErr: null, connPick: withOverlay(next), connPickBusy: true })
        try {
          const res = await host.call('kybers/workspace-connectors', { workspaceId: ws.workspaceId, connectors: next })
          if (res === null || res === undefined || res.ok !== true) {
            set({ connPick: withOverlay(cur.length > 0 ? cur : null), connPickBusy: false, connPickErr: (res !== null && res !== undefined && typeof res.error === 'string' && res.error.length > 0) ? res.error : kbe('unknown error') })
          } else {
            try { await load() } catch (e2) { /* resynchronisation best effort */ }
            set({ connPick: withOverlay(null), connPickBusy: false })
          }
        } catch (e) {
          set({ connPick: withOverlay(cur.length > 0 ? cur : null), connPickBusy: false, connPickErr: errText(e) })
        }
      }
      // Connectors : deux sources, jamais melangees a l'aveugle.
      //  1) les outils que les roles des kybers du projet declarent pouvoir
      //     appeler (kyber.yml) ;
      //  2) les connexions Composio REELLES, lues par la route du plugin
      //     `kybernos-composio` — la cle ne quitte jamais le host.
      const declaredTools = []
      for (const entry of projKybers) {
        for (const role of (Array.isArray(entry.k.roles) === true ? entry.k.roles : [])) {
          for (const t of (Array.isArray(role.tools) === true ? role.tools : [])) {
            const key = String(t) + '/' + String(role.id)
            if (declaredTools.filter((r) => r.key === key).length > 0) continue
            declaredTools.push({
              key: key, slug: String(t).toLowerCase(), name: String(t), role: String(role.id), kyber: kbNameOf(entry.k),
              declared: role.status === 'ok' ? 'READY' : (role.status === 'fail' ? 'FAILED' : (role.status === 'absent' ? 'ABSENT' : 'DECLARED')),
            })
          }
        }
      }
      kbUseConnRev()
      // La requete ne part que si l'onglet est ouvert : aucun appel reseau pour
      // un projet qu'on ne regarde pas.
      const declaredSlugs = []
      for (const d of declaredTools) if (declaredSlugs.indexOf(d.slug) < 0) declaredSlugs.push(d.slug)
      // L'onglet montre les deux verites reunies : ce que les kybers du projet
      // declarent, puis ce que le compte a connecte en plus (sans doublon).
      const connsReal = kbConnMerge(declaredSlugs, tab === kbt('kbui.connecteurs') || tab === 'Sources')
      const connRows = kbConnRowsOf(connsReal, declaredTools, hit, connPickList).connRows
      const connSelCount = connRows.reduce((acc, x) => (x.selected === true && acc.indexOf(x.slug) < 0 ? acc.concat([x.slug]) : acc), []).length
      // Objectifs : ceux des threads du projet (service `goals` du host).
      const goalRows = (projData !== null && projData !== undefined && Array.isArray(projData.goals) === true)
        ? projData.goals.filter((g) => hit(String(g.objective === null || g.objective === undefined ? '' : g.objective)))
        : []
      // Documents : ceux envoyes par l'utilisateur dans les threads du projet.
      const docsRows = (projData !== null && projData !== undefined && Array.isArray(projData.docs) === true)
        ? projData.docs.filter((d) => hit(String(d.name === null || d.name === undefined ? '' : d.name)))
        : []
      // Threads du projet : les vraies sessions du store, plus jamais de maquette.
      const threadsRows = ((ws !== null && Array.isArray(ws.sessionIds) === true)
        ? ws.sessionIds.map((id) => byId[id]).filter((sn) => sn !== null && sn !== undefined && sn.blank !== true)
        : []).filter((sn) => hit(sn.displayTitle || sn.id || '')).sort((a, b) => ((b.updatedAt || 0) - (a.updatedAt || 0)))
      // Budget : la somme des budgets declares par les kybers du projet.
      const budgetRows = []
      for (const entry of projKybers) {
        const b = entry.k.budget
        if (b === null || b === undefined || typeof b !== 'object') continue
        if (typeof b.total !== 'number' || Number.isNaN(b.total) === true) continue
        budgetRows.push({
          kyber: kbNameOf(entry.k), total: b.total,
          currency: typeof b.currency === 'string' && b.currency.length > 0 ? b.currency : 'EUR',
          deadline: typeof b.deadline === 'string' && b.deadline.length > 0 ? b.deadline : null,
        })
      }
      const budgetTotal = budgetRows.reduce((sum, r) => sum + r.total, 0)
      const budgetDeadlines = budgetRows.map((r) => r.deadline).filter((d) => d !== null).sort()
      const budgetDeadline = budgetDeadlines.length > 0 ? budgetDeadlines[0] : null
      const usageNow = (s.data !== null && s.data !== undefined && s.data.usage !== null && s.data.usage !== undefined && typeof s.data.usage === 'object') ? s.data.usage : null
      const spentNow = (usageNow !== null && typeof usageNow.spentEur === 'number' && Number.isNaN(usageNow.spentEur) !== true) ? usageNow.spentEur : null
      const budgetCurrency = budgetRows.length > 0 ? budgetRows[0].currency : 'EUR'
      // Une page par onglet : les listes d'un projet peuvent etre longues.
      const threadsVp = usePagedView(threadsRows.length, 9)
      // Documents : la LISTE d'abord (le nom seul ne suffit pas a reconnaitre une
      // piece : la date d'envoi et le thread sont dans la ligne), la grille reste
      // offerte par la bascule. Ces deux etats sont declares ICI : le rendu de
      // l'onglet, lui, est conditionnel — un hook y serait illegal.
      const docViewPair = React.useState('list')
      const docOpenPair = React.useState(null)
      const docOpen = docOpenPair[0]
      const setDocOpen = docOpenPair[1]
      // Une seule sonde pour la route doc-raw, au montage de la fiche projet :
      // 404 = pas montee (aucun octet de piece jointe n'est lisible), tout autre
      // statut = montee. Le rendu s'y adapte au lieu d'afficher une image cassee.
      const docRawPair = React.useState(null)
      React.useEffect(() => {
        let vivant = true
        try {
          fetch('/kybernos/doc-raw?probe=1')
            .then((r) => { if (vivant === true) docRawPair[1](r.status !== 404) })
            .catch(() => { if (vivant === true) docRawPair[1](false) })
        } catch (e) { docRawPair[1](false) }
        return () => { vivant = false }
      }, [])
      const docRaw = docRawPair[0]
      const docsVp = usePagedView(docsRows.length, 9, docViewPair[0], docViewPair[1])
      const goalsVp = usePagedView(goalRows.length, 9)
      const skillsVp = usePagedView(skillRows.length, 9)
      // La fiche d'une competence : ce qu'elle est, qui la porte, ou elle est
      // declaree, et son etat. Le clic de ligne bascule le rattachement — la
      // fiche est donc un bouton a part, qui n'herite pas de ce geste.
      const skillOpenPair = React.useState(null)
      const skillOpen = skillOpenPair[0]
      const setSkillOpen = skillOpenPair[1]
      // The catalogue of skills (description, when to use, folder), read when the Skills tab is on screen; and the instructions of the skill whose sheet asked for them.
      const skillCatPair = React.useState(undefined)
      const skillsTabOn = tab === kbt('kbui.skills')
      React.useEffect(() => {
        if (skillsTabOn !== true) return undefined
        let dead = false
        kbSkillCatalog().then((m) => { if (dead === false) skillCatPair[1](m) })
        return () => { dead = true }
      }, [skillsTabOn])
      const skillTextPair = React.useState(null)
      const readSkillText = async (info, key) => {
        skillTextPair[1]({ key: key, loading: true, text: '', err: null })
        try {
          const res = await fetch('/kybernos-skills/skill/read', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ root: info.root, name: info.name }) })
          const j = await res.json()
          if (j !== null && j !== undefined && j.ok === true && typeof j.text === 'string') skillTextPair[1]({ key: key, loading: false, text: j.text, err: null })
          else skillTextPair[1]({ key: key, loading: false, text: '', err: (j !== null && j !== undefined && typeof j.error === 'string') ? j.error : 'unavailable' })
        } catch (e) { skillTextPair[1]({ key: key, loading: false, text: '', err: errText(e) }) }
      }
      // Une connexion s'active ou se desactive depuis la page projet. La
      // desactivation se fait en deux temps : la connexion est globale.
      const connActionPair = React.useState(null)
      const connAction = connActionPair[0]
      const setConnAction = connActionPair[1]
      const connArmPair = React.useState(null)
      const connArm = connArmPair[0]
      const setConnArm = connArmPair[1]
      const connAgir = async (c) => kbConnActionOf(c, connArm, setConnArm, setConnAction)
      const connsVp = usePagedView(connRows.length, 9)
      // Suppression du workspace (onglet Danger zone depuis le lot 4, écart E1 de la recette
      // 20/10) : deux clics — le premier ARME le bouton, le second confirme.
      // Le registre conserve le dossier et les journaux : rien n'est détruit
      // sur le disque, l'espace quitte juste la liste.
      const wsDelArmPair = React.useState(false)
      const wsDelArm = wsDelArmPair[0]
      const setWsDelArm = wsDelArmPair[1]
      const wsDelBusyPair = React.useState(false)
      const wsDelBusy = wsDelBusyPair[0]
      const setWsDelBusy = wsDelBusyPair[1]
      // Archive / restore (lot 4, Danger zone tab): one flag in the UI store.
      const wsArchBusyPair = React.useState(false)
      const wsArchBusy = wsArchBusyPair[0]
      const setWsArchBusy = wsArchBusyPair[1]
      const wsArchivedNow = wsUi.archived === true
      // Catégories des sessions du projet (vignettes de l'onglet Threads) :
      // une lecture, un cache — revalider quand le workspace change.
      const wsCatsPair = React.useState({})
      const wsCats = wsCatsPair[0]
      const setWsCats = wsCatsPair[1]
      React.useEffect(() => {
        let dead = false
        kbWsCats().then((cats) => { if (dead === false) setWsCats(cats) })
        return () => { dead = true }
      }, [])
      // V1-09 (video review): « suppression sans confirmation nommée » — the armed chip said « Confirm deletion » and
      // nothing said WHAT it deletes. It names the workspace now (its title, the field the page renames), and falls back
      // to no name rather than to « undefined ».
      const nomDuProjet = ws !== null && ws !== undefined && typeof ws.title === 'string' && ws.title.trim() !== '' ? ws.title.trim() : kbe('this workspace', 'cet espace')
      const wsDelete = async () => {
        if (wsDelBusy === true) return
        setWsDelBusy(true)
        try {
          const res = await host.call('kybers/workspace-delete', { workspaceId: ws.workspaceId })
          if (res !== null && res !== undefined && res.ok === true) { set({ view: 'projects' }); try { load() } catch (e) { /* rechargement */ } return }
          setWsDelArm(false)
        } catch (e) { setWsDelArm(false) }
        setWsDelBusy(false)
      }
      // Archive / restore writes only the `archived` flag, through
      // workspace-ui-save with the saved details restated (that route rewrites
      // name/icon/color/desc from the body, so omitting them would erase them).
      // No session is archived, moved or deleted: archiving hides the
      // workspace from the projects list, restoring brings it back as it was.
      const wsSetArchived = async (arch) => {
        if (wsArchBusy === true) return
        setWsArchBusy(true)
        try {
          const res = await host.call('kybers/workspace-ui-save', { workspaceId: ws.workspaceId, name: typeof wsUi.name === 'string' ? wsUi.name : '', icon: typeof wsUi.icon === 'string' ? wsUi.icon : '', color: typeof wsUi.color === 'string' ? wsUi.color : '', desc: typeof wsUi.desc === 'string' ? wsUi.desc : '', archived: arch === true })
          if (res !== null && res !== undefined && res.ok === true) {
            // The sidebar reads the engine registry, not this store: reflect the flag now so its row disappears (or comes back on restore) without waiting for the reload.
            kbWorkspaceUiLocal(ws.workspaceId, arch === true)
            try { load(undefined, true) } catch (e) { /* reload */ }
            if (arch === true) set({ view: 'projects' })
            else setWsArchBusy(false)
            return
          }
        } catch (e) { /* the button comes back below */ }
        setWsArchBusy(false)
      }
      // Livrables : le host en sert jusqu'a 24, et l'onglet les affichait tous
      // d'un bloc — seul onglet sans pagination. `mine` est donc calcule AVANT
      // les hooks (qui sont inconditionnels, y compris quand la fiche annonce
      // « projet introuvable »), avec un `ws` encore potentiellement nul.
      const delivArts = (s.data !== null && s.data !== undefined && Array.isArray(s.data.artifacts) === true) ? s.data.artifacts : []
      const delivMine = delivArts.filter((a) => ws !== null && ws !== undefined && a.workspaceId === ws.workspaceId && (q === '' || a.name.toLowerCase().includes(q.toLowerCase())))
      // Deliverables : la LISTE d'abord (un nom seul ne dit ni le type ni l'age),
      // la grille et la fiche par livrable sont offertes par la bascule. Etats
      // declares ICI : le rendu de l'onglet, lui, est conditionnel.
      const delivViewPair = React.useState('list')
      const delivOpenPair = React.useState(null)
      const delivOpen = delivOpenPair[0]
      const setDelivOpen = delivOpenPair[1]
      const delivVp = usePagedView(delivMine.length, 9, delivViewPair[0], delivViewPair[1])
      // What is inside each creation of the visible page: the same previews as the Creations page (kybers/art-previews, first 900 characters).
      const delivPrevPair = React.useState({})
      React.useEffect(() => {
        if (tab !== 'Deliverables') return undefined
        const paths = delivVp.slice(delivMine).map((x) => x.path).filter((pth) => typeof pth === 'string' && delivPrevPair[0][pth] === undefined)
        if (paths.length === 0) return undefined
        let dead = false
        host.call('kybers/art-previews', { paths: paths }).then((res) => {
          if (dead === false && res !== null && res !== undefined && res.ok === true && res.previews !== null && res.previews !== undefined) delivPrevPair[1]((old) => Object.assign({}, old, res.previews))
        }).catch(() => { /* previews unavailable: the type's drawing stays */ })
        return () => { dead = true }
      }, [tab, delivVp.page, delivVp.per, delivMine.length])
      const pageOf = (rows, vp) => vp.slice(rows)
      const pagerOf = (vp) => h(KbPager, { page: vp.page, setPage: vp.setPage, pages: vp.pages })
      // La liste peut depasser la fenetre : la pagination est rappelee EN HAUT
      // aussi, sinon elle reste sous la ligne de flottaison et l'onglet semble
      // encore tronque.
      const pagerTop = (vp) => (vp.pages > 1 ? h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, pagerOf(vp)) : null)
      if (ws === null) return h('div', { className: 'kb9-empty' }, kbt('kbui.project.notfound'))
      const saveDetails = async (patch) => {
        // « Save now » calls saveDetails() with no argument: without a guard,
        // patch.name throws a TypeError on undefined (recette 2026-10-20).
        if (patch === null || patch === undefined) patch = {}
        const n = patch.name !== undefined ? patch.name : nameDraft
        const ic = patch.icon !== undefined ? patch.icon : iconDraft
        const co = patch.color !== undefined ? patch.color : colorDraft
        const de = patch.desc !== undefined ? patch.desc : descDraft
        setSaveState('saving')
        const res = await host.call('kybers/workspace-ui-save', { workspaceId: ws.workspaceId, name: n, icon: ic, color: co, desc: de })
        const ok = res !== null && res !== undefined && res.ok === true
        setSaveState(ok ? 'ok' : 'err')
        if (ok === true) {
          try {
            const wsSvc = ctx.get('workspaces')
            if (wsSvc !== null && wsSvc !== undefined && typeof wsSvc.rename === 'function' && typeof n === 'string' && n.trim().length > 0 && n.trim() !== (ws.title || '')) await wsSvc.rename(ws.workspaceId, n.trim())
          } catch (e) { /* renommage natif optionnel */ }
          try { load() } catch (e) { /* rechargement */ }
        }
      }
      const updateDetails = (patch) => {
        if (patch.name !== undefined) setNameDraft(patch.name)
        if (patch.icon !== undefined) setIconDraft(patch.icon)
        if (patch.color !== undefined) setColorDraft(patch.color)
        if (patch.desc !== undefined) setDescDraft(patch.desc)
        setSaveState('pending')
        if (timerRef.current !== null) { try { clearTimeout(timerRef.current) } catch (e) { /* deja nettoye */ } }
        timerRef.current = setTimeout(() => { try { saveDetails(patch) } catch (e) { /* sauvegarde auto */ } }, 800)
      }
      const nThreads = (Array.isArray(ws.sessionIds) === true ? ws.sessionIds.length : 0)
      // Meme liste que celle des hooks : les livrables du projet, filtre de
      // recherche compris.
      const mine = delivMine
      const memoryTab = kbe('Memory', 'Mémoire')
      const environmentTab = kbe('Environment', 'Environnement')
      const allTabs = ['Threads', kbt('kbui.details'), kbt('kbui.instructions'), memoryTab, kbt('kbui.documents'), kbt('kbui.objectifs'), 'Deliverables', kbt('kbui.skills'), kbt('kbui.connecteurs'), 'Sources', kbe('Vault', 'Coffre'), kbt('kbui.devices'), environmentTab, kbt('kbui.budget'), kbt('kbui.insight'), kbt('kbui.dangerzone')]
      const tabIcons = ['message-square', 'settings-2', 'scroll-text', 'brain', 'folder', 'target', 'gallery-horizontal-end', 'puzzle', 'blocks', 'radio', 'vault', 'monitor-smartphone', 'container', 'wallet', 'chart-bar', 'shield-check']
      const TABS = allTabs.filter((t) => kbProjectTabHidden(t) === false && (t !== kbt('kbui.devices') || kbMdExtras('devices', ws) !== null))
      const chooseTab = (t) => { setTab(t); setQ(''); try { set({ projectTab: t }) } catch (e) { /* store unavailable */ } }
      const openApps = () => set({ view: 'connectors' })
      const rowStyle = { display: 'flex', alignItems: 'center', gap: '13px', padding: '14px 16px', borderBottom: '1px solid var(--dsw-alias-border-l1)' }
      const pillStyle = { fontFamily: 'ui-monospace,monospace', fontSize: '10px', letterSpacing: '.06em', borderRadius: '999px', padding: '4px 10px', border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' }
      const editing = saveState === 'pending' || saveState === 'saving'
      const saveLabel = saveState === 'saving' ? kbt('kbui.saving') : (saveState === 'pending' ? kbt('kbui.unsaved') : (saveState === 'ok' ? kbt('kbui.saved.check') : (saveState === 'err' ? kbt('kbui.retry.save') : kbt('kbui.autosave'))))
      const saveColor = saveState === 'err' ? 'var(--dsw-alias-state-error-primary)' : (saveState === 'ok' ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-label-secondary)')
      const pane = (() => {
        if (tab === memoryTab) return h(KbWorkspaceMemory, { key: ws.workspaceId, ws })
        if (tab === 'Sources') return h(KbWorkspaceSources, { key: ws.workspaceId, ws, connsReal, openApps, startChatHere })
        if (tab === kbt('kbui.insight')) return h(KbiProjetWsInsight, { variante: 'projet', sessionIds: (Array.isArray(ws.sessionIds) === true ? ws.sessionIds : []), kyberId: null, rootId: null, sessionId: currentSid })
        if (tab === kbt('kbui.instructions')) return h(KbWsInstructions, { ws: ws })
        if (tab === kbt('kbui.dangerzone')) {
          // Danger zone (lot 4): Archive and Delete, separated in one visually
          // distinct place. Archive needs no confirmation — it only hides the
          // workspace and restores losslessly. Delete keeps its two-click
          // armed confirmation naming the workspace (moved here from Details).
          return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
            h('div', { className: 'kbpd-danger', 'data-kb': 'ws-archive-zone' },
              h('span', { className: 'kb8-sub', style: { flex: 1, minWidth: '220px', maxWidth: 'none' } },
                h('b', { style: { fontWeight: 600 } }, wsArchivedNow === true ? kbe('Restore workspace', 'Restaurer l’espace') : kbe('Archive workspace', 'Archiver l’espace')),
                ' — ' + (wsArchivedNow === true
                  ? kbe('this workspace is archived: hidden from the projects list, its chats and files kept. Restoring brings it back exactly as it was.', 'cet espace est archivé : masqué dans la liste des projets, ses chats et fichiers sont conservés. La restauration le ramène exactement comme avant.')
                  : kbe('hides it from the projects list. Its chats, files and logs are kept; nothing is moved or deleted, and restoring brings it back exactly as it was.', 'le masque dans la liste des projets. Ses chats, fichiers et journaux sont conservés ; rien n’est déplacé ni supprimé, et la restauration le ramène exactement comme avant.'))),
              h('button', { type: 'button', className: 'kb8-chip', 'data-kb': wsArchivedNow === true ? 'ws-restore-btn' : 'ws-archive-btn', disabled: wsArchBusy === true, onClick: () => wsSetArchived(wsArchivedNow !== true) }, wsArchBusy === true ? kbe('Saving…', 'Enregistrement…') : (wsArchivedNow === true ? kbe('Restore workspace', 'Restaurer l’espace') : kbe('Archive workspace', 'Archiver l’espace')))),
            h('div', { className: 'kbpd-danger', 'data-kb': 'ws-danger-zone' },
              h('span', { className: 'kb8-sub', style: { flex: 1, minWidth: '220px', maxWidth: 'none' } },
                h('b', { style: { color: 'var(--dsw-alias-state-error-primary)', fontWeight: 600 } }, kbe('Delete workspace', 'Supprimer l’espace')),
                ' — ' + kbe('removes it from the list. The folder on disk and the session logs are kept; nothing is destroyed.', 'le retire de la liste. Le dossier sur disque et les journaux de sessions sont conservés ; rien n’est détruit.')),
              h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } },
                h('button', { type: 'button', className: 'kb8-chip', disabled: wsDelBusy === true, style: (wsDelArm === true ? { borderColor: 'var(--dsw-alias-state-error-primary)', color: 'var(--dsw-alias-state-error-primary)' } : null), onClick: () => (wsDelArm === true ? wsDelete() : setWsDelArm(true)) }, wsDelBusy === true ? kbe('Deleting…', 'Suppression…') : (wsDelArm === true ? kbe('Delete « ' + nomDuProjet + ' »?', 'Supprimer « ' + nomDuProjet + ' » ?') : kbe('Delete workspace…', 'Supprimer l’espace…'))),
                (wsDelArm === true && wsDelBusy !== true ? h('button', { type: 'button', className: 'kb8-chip', onClick: () => setWsDelArm(false) }, kbe('Cancel', 'Annuler')) : null))))
        }
        if (tab === kbt('kbui.details')) {
          // Laid out like the Identity tab of an Agent Team: one card, the save controls in the page header, the project's icon only once (up there).
          const field = { height: '44px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', background: 'var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1))', padding: '0 14px', fontSize: '14px', color: 'var(--dsw-alias-label-primary)', outline: 'none', width: '100%', boxSizing: 'border-box' }
          return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
            // Name, description, then the context of the multi-device satellite; the icon and colour are picked on the tile beside the title.
            h('div', { className: 'kbpd-card', 'data-kb': 'project-details-card' },
              h('span', { className: 'kb8-parent' }, kbt('kbui.col.name')),
              h('input', { value: nameDraft, onChange: (e) => updateDetails({ name: e.target.value }), style: field }),
              h('span', { className: 'kb8-sub' }, kbt('kbui.shown.project')),
              // Short description: the project card only shows its start, the whole text is set and read here.
              h('span', { className: 'kbpd-lh' }, h('span', { className: 'kb8-parent' }, kbt('ui.description')), h('span', { className: 'kb8-parent' }, String(descDraft.length) + ' / 280')),
              h('textarea', {
                value: descDraft, rows: 3, maxLength: 280, 'data-kb': 'project-description',
                'aria-label': kbt('ui.description'),
                onChange: (e) => updateDetails({ desc: e.target.value }),
                placeholder: kbt('ui.description.ph'),
                style: Object.assign({}, field, { height: 'auto', minHeight: '76px', padding: '11px 14px', lineHeight: '1.5', resize: 'vertical', fontFamily: 'inherit' }),
              }),
              // The context of the multi-device satellite: the folders (nothing when it is off).
              kbMdExtras('folder', ws)),
            // Archive and Delete live in the Danger zone tab (lot 4): Details only edits identity.
            null)
        }
        // The body of the Devices tab comes from the multi-device satellite (the tab is only listed when it is there).
        if (tab === kbt('kbui.devices')) return kbMdExtras('devices', ws, () => chooseTab(environmentTab))
        if (tab === environmentTab) return h(KbWorkspaceEnvironments, { key: ws.workspaceId, ws, goTab: chooseTab })
        if (tab === kbe('Vault', 'Coffre')) return kbVaultScope('workspace', ws.workspaceId, ws.title)
        if (tab === 'Threads') {
          // Plus de maquette : soit de vrais threads, soit un etat vide explicite.
          if (threadsRows.length === 0) {
            // V1-11 (video review): searching « vercel » showed « No thread yet / Chats you open in this project show up
            // here » — a lie. The project HAD chats; the search matched none. An empty list caused by the filter says so,
            // and says how to get the list back; only a project with no chat at all offers to open one.
            const recherche = typeof q === 'string' && q.trim() !== ''
            if (recherche) return emptyX({ kb: 'project-threads-empty-search', title: kbe('No thread matches « ' + q.trim() + ' »', 'Aucun fil ne correspond à « ' + q.trim() + ' »'), text: kbe('Clear the search to see every chat of this project.', 'Vide la recherche pour voir tous les chats de ce projet.'), action: null })
            return emptyX({ kb: 'project-threads-empty', title: kbe('No thread yet', 'Aucun fil pour l’instant'), text: kbe('Chats you open in this project show up here.', 'Les chats ouverts dans ce projet apparaissent ici.'), action: chatAction(kbe('New chat in this project', 'Nouveau chat dans ce projet')) })
          }
          return h(React.Fragment, null,
            pagerTop(threadsVp),
            h('div', { className: 'kb8-rows' }, pageOf(threadsRows, threadsVp).map((sn) => {
              // Vignette de catégorie (maquette 20/10) : le sidebar classe déjà
              // chaque session — l'onglet Threads reprend la même sémantique.
              const cat = kbWsCatOf(wsCats !== null && wsCats[sn.id] !== undefined ? wsCats[sn.id].cat : null)
              const catBg = cat.known === true ? ('color-mix(in srgb, ' + cat.color + ' 16%, transparent)') : 'var(--dsw-alias-bg-layer-2)'
              return h('div', { className: 'kb8-row', key: sn.id, style: { minHeight: '52px' }, onClick: () => { try { uiWorkspaceSvc.openSession(sn.id) } catch (e) { } } },
                h('span', { className: 'kb8-tile', style: { width: '36px', height: '36px', borderRadius: '10px', background: catBg, color: cat.color, display: 'grid', placeItems: 'center', flex: 'none' } }, Icon(cat.icon, 17)),
                h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1, gap: '3px' } },
                  h('span', { className: 'kb8-name' }, sn.displayTitle || sn.id),
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 } },
                    (cat.known === true ? h('span', { style: { fontSize: '11px', lineHeight: '16px', fontWeight: 500, letterSpacing: '.01em', color: cat.color, background: catBg, border: '1px solid color-mix(in srgb, ' + cat.color + ' 30%, transparent)', borderRadius: '999px', padding: '0 8px', whiteSpace: 'nowrap' } }, cat.label) : null),
                    (sn.running === true ? h('span', { style: { fontSize: '11px', lineHeight: '16px', fontWeight: 500, color: 'var(--dsw-alias-state-success-primary)', display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' } }, h('span', { style: { width: '6px', height: '6px', borderRadius: '50%', background: 'currentColor', flex: 'none' } }), kbt('kbui.frag.running').trim()) : null),
                    h('span', { className: 'kb8-parent', style: { whiteSpace: 'nowrap' } }, fmtAge(sn.updatedAt, Date.now())))),
                (currentSid === sn.id ? h('span', { style: pillStyle }, 'Current') : null))
            })),
            pagerOf(threadsVp))
        }
        if (tab === kbt('kbui.documents')) {
          // Les documents ENVOYES par l'utilisateur dans les threads du projet.
          if (docsRows.length === 0) {
            return emptyX({ kb: 'project-docs-empty', title: kbe('No document yet', 'Aucun document'), text: kbe('Files you send in this project’s chats show up here.', 'Les fichiers envoyés dans les chats de ce projet apparaissent ici.'), action: chatAction(kbe('Open a chat in this project', 'Ouvrir un chat dans ce projet')) })
          }
          // Reconnaitre une piece : six « image.png » identiques cohabitaient dans
          // cette liste. Le host connait la date d'envoi et le thread d'origine —
          // ils n'etaient pas affiches — et le type reel (mediaType) non plus.
          const docType = (d) => {
            const ext = (typeof d.ext === 'string' && d.ext.length > 0) ? d.ext.toUpperCase() : ''
            if (ext.length > 0) return ext
            return d.kind === 'image' ? kbt('kbui.doc.image') : kbt('kbui.doc.file')
          }
          const docMeta = (d) => [
            d.thread, docType(d),
            (typeof d.size === 'number' ? kbFmtSize(d.size) : null),
            (d.at === null || d.at === undefined ? null : fmtAge(d.at)),
          ].filter((x) => typeof x === 'string' && x.length > 0).join(' · ')
          const docField = (lab, val, k) => (val === null || val === undefined || String(val).length === 0
            ? null
            : h('div', { className: 'kb8-docfield', key: k }, h('span', { className: 'kb8-parent' }, lab), h('span', { className: 'kb8-docval', title: String(val) }, String(val))))
          // Route montee = la piece se MONTRE (vignette pour une image,
          // telechargement pour le reste) ; sinon la fiche dit ce qui manque.
          const docVue = (d) => {
            const ext = (typeof d.ext === 'string' ? d.ext.toLowerCase() : '')
            if (KB_DOC_IMAGE_EXTS.indexOf(ext) >= 0) {
              return h('img', { className: 'kb8-docimg', 'data-kb': 'project-doc-img', src: KB_DOC_RAW_URL(d), alt: String(d.name), loading: 'lazy', onError: (e) => { try { e.target.style.display = 'none' } catch (e2) { /* image illisible */ } } })
            }
            return h('a', { className: 'kb8-docdl', 'data-kb': 'project-doc-download', href: KB_DOC_RAW_URL(d), download: String(d.name) }, kbt('kbui.doc.download'))
          }
          const docFiche = (d) => h('div', { className: 'kb8-docfiche', 'data-kb': 'project-doc-sheet' },
            (docRaw === true ? docVue(d) : null),
            h('div', { className: 'kb8-docfields' }, [
              docField(kbt('kbui.doc.type'), d.type, 't'),
              docField(kbt('kbui.doc.size'), (typeof d.size === 'number' ? kbFmtSize(d.size) : null), 's'),
              docField(kbt('kbui.doc.sent'), (d.at === null || d.at === undefined ? null : fmtAge(d.at)), 'a'),
              docField(kbt('kbui.doc.thread'), d.thread, 'th'),
              docField(kbt('kbui.doc.id'), d.id, 'i'),
            ].filter((x) => x !== null)),
            (docRaw === true
              ? null
              : h('div', { className: 'kb8-sub', style: { marginTop: '8px' }, 'data-kb': 'project-doc-note' }, kbt('kbui.doc.nopreview'))))
          const docRow = (d) => h('div', {
            className: 'kb8-row', 'data-kb': 'project-doc-row', 'data-open': docOpen === d.id ? '1' : '0',
            key: String(d.id === undefined ? d.name : d.id),
            onClick: () => setDocOpen(docOpen === d.id ? null : d.id),
            style: { flexDirection: 'column', alignItems: 'stretch', gap: '0' },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '13px', width: '100%' } },
              h('span', { className: 'kb8-tile' }, Icon('fileText', 16)),
              h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 } },
                h('span', { className: 'kb8-name' }, String(d.name)),
                h('span', { className: 'kb8-parent' }, docMeta(d)))),
            (docOpen === d.id ? docFiche(d) : null))
          const docCard = (d) => h('div', {
            className: 'kb8-doccard', 'data-kb': 'project-doc-card', 'data-open': docOpen === d.id ? '1' : '0',
            key: String(d.id === undefined ? d.name : d.id),
            onClick: () => setDocOpen(docOpen === d.id ? null : d.id),
          },
            h('div', { className: 'kb8-docthumb' },
              (docRaw === true && KB_DOC_IMAGE_EXTS.indexOf(String(d.ext === undefined || d.ext === null ? '' : d.ext).toLowerCase()) >= 0
                ? h('img', { className: 'kb8-docthumbimg', src: KB_DOC_RAW_URL(d), alt: '', loading: 'lazy', onError: (e) => { try { e.target.style.display = 'none' } catch (e2) { /* image illisible */ } } })
                : h(React.Fragment, null, Icon('fileText', 22), h('span', { className: 'kb8-docxt' }, docType(d))))),
            h('span', { className: 'kb8-name', title: String(d.name) }, String(d.name)),
            h('span', { className: 'kb8-parent' }, docMeta(d)),
            (docOpen === d.id ? docFiche(d) : null))
          return h(React.Fragment, null,
            h('div', { className: 'kb8-docbar' }, h(KbViewCtl, { mode: docsVp.mode, setMode: docsVp.setMode })),
            pagerTop(docsVp),
            (docsVp.mode === 'list'
              ? h('div', { className: 'kb8-rows', 'data-kb': 'project-docs-list' }, pageOf(docsRows, docsVp).map(docRow))
              : h('div', { className: 'kb8-docgrid', 'data-kb': 'project-docs-grid', ref: docsVp.gridRef }, pageOf(docsRows, docsVp).map(docCard))),
            pagerOf(docsVp))
        }
        if (tab === kbt('kbui.objectifs')) {
          // The goals of the project's chats: the ones running in this DSH, and the ones the engine kept in the session logs (a goal set in a chat
          // that is not open any more is still there). A goal is set with /goal in a chat.
          const phaseOf = (g) => {
            const p = String(g.phase === null || g.phase === undefined ? '' : g.phase)
            if (p === 'active') return { word: kbe('Active', 'En cours'), color: 'var(--dsw-alias-state-success-primary)' }
            if (p === 'blocked') return { word: kbe('Blocked', 'Bloqué'), color: 'var(--dsw-alias-state-error-primary)' }
            if (p === 'paused') return { word: kbe('Paused', 'En pause'), color: null }
            if (p === 'complete') return { word: kbe('Done', 'Terminé'), color: null }
            return { word: p === '' ? kbe('Kybernos goal') : p, color: null }
          }
          return goalRows.length === 0
            ? q.trim()
              ? emptyX({ kb: 'project-goals-empty-search', title: kbe('No matching chat goal', 'Aucun objectif de chat correspondant'), text: kbe('Try another search.', 'Essaie un autre terme.'), action: null })
              : emptyX({ kb: 'project-goals-empty', title: kbe('No chat goal yet', 'Aucun objectif de chat'), text: kbe('Type /goal followed by what you want done in a workspace chat.', 'Tape /goal suivi de ce que tu veux obtenir dans un chat de cet espace.'), action: chatAction(kbe('Open a chat in this project', 'Ouvrir un chat dans ce projet')) })
            : h(React.Fragment, null,
              pagerTop(goalsVp),
              h('div', { className: 'kb8-rows', 'data-kb': 'project-goals-list' }, pageOf(goalRows, goalsVp).map((g) => {
                const max = typeof g.maxGoalRounds === 'number' && g.maxGoalRounds > 0 ? g.maxGoalRounds : null
                const done = typeof g.roundsStarted === 'number' ? g.roundsStarted : null
                const pct = (max !== null && done !== null) ? Math.max(4, Math.min(100, Math.round((done / max) * 100))) : null
                const ph = phaseOf(g)
                return h('div', { className: 'kb8-row', key: g.sessionId, 'data-kb': 'project-goal-row', 'data-phase': String(g.phase), title: kbe('Open this chat', 'Ouvrir ce chat'), style: Object.assign({}, rowStyle, { flexDirection: 'column', alignItems: 'stretch', gap: '8px' }), onClick: () => { try { uiWorkspaceSvc.openSession(g.sessionId) } catch (e) { /* the chat is not available */ } } },
                  h('span', { style: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 } },
                    h('span', { className: 'kb8-name', style: { flex: 1, minWidth: 0 } }, g.objective === null || g.objective === undefined || g.objective === '' ? kbe('(untitled goal)') : String(g.objective)),
                    h('span', { style: Object.assign({}, pillStyle, ph.color === null ? null : { color: ph.color, borderColor: ph.color }), 'data-kb': 'project-goal-phase' }, ph.word)),
                  h('span', { className: 'kb8-parent' }, [
                    (byId[g.sessionId] !== undefined && byId[g.sessionId] !== null && byId[g.sessionId].displayTitle) ? byId[g.sessionId].displayTitle : (typeof g.thread === 'string' && g.thread !== '' ? g.thread : null),
                    done !== null && max !== null ? (kbe('turn ') + done + '/' + max) : null,
                    typeof g.updatedAt === 'number' ? fmtAge(g.updatedAt, Date.now()) : null,
                  ].filter((x) => x !== null).join(' · ') || kbe('Kybernos goal')),
                  (typeof g.blockedReason === 'string' && g.blockedReason !== '' ? h('span', { className: 'kb8-parent', style: { color: 'var(--dsw-alias-state-error-primary)' }, 'data-kb': 'project-goal-blocked' }, g.blockedReason) : null),
                  pct === null || g.phase === 'complete' ? null : h('div', { className: 'kb9-bar' }, h('span', { style: { width: pct + '%' } })))
              })),
              pagerOf(goalsVp))
        }
        if (tab === 'Deliverables') {
          if (mine.length === 0) return emptyX({ kb: 'project-deliv-empty', title: kbe('No creation yet', 'Aucune création'), text: kbe('Pages, files and decks your AI Agent Teams make in this project show up here.', 'Les pages, fichiers et présentations créés par tes équipes d’agents IA dans ce projet apparaissent ici.'), action: chatAction(kbe('Open a chat in this project', 'Ouvrir un chat dans ce projet')) })
          // Le nom d'un livrable ne dit ni son type ni son age : les deux sont
          // affiches, et la fiche dit ou il vit sur le disque (avec de quoi
          // l'ouvrir ou le telecharger). `docField` appartient a l'onglet
          // Documents et n'est pas visible ici : d'ou le champ local.
          const delivExt = (a) => {
            const n = String(a.name === undefined || a.name === null ? '' : a.name)
            const p = n.lastIndexOf('.')
            return p > 0 ? n.slice(p + 1).toLowerCase() : ''
          }
          const delivType = (a) => { const e = delivExt(a); return e.length > 0 ? e.toUpperCase() : kbt('kbui.doc.file') }
          const delivMeta = (a) => [kbArtType(a.name).label, (typeof a.size === 'number' ? kbFmtSize(a.size) : null), (typeof a.mtimeMs === 'number' ? fmtAge(a.mtimeMs) : null)].filter((x) => typeof x === 'string' && x.length > 0).join(' · ')
          const delivUrl = (a) => '/kybernos/art-raw?path=' + encodeURIComponent(String(a.path === undefined || a.path === null ? '' : a.path))
          // Opened in a tab, not downloaded: art-raw serves those types inline (no content-disposition), an image, a PDF
          // or a text renders. A zip, a docx or a binary keeps the download; the label follows the real gesture.
          const delivPreviewable = (a) => /\.(png|jpe?g|gif|webp|avif|bmp|ico|pdf|txt|md|html?|json|csv)$/i.test(String(a.name === undefined || a.name === null ? '' : a.name))
          const delivField = (lab, val, k) => (val === null || val === undefined || String(val).length === 0
            ? null
            : h('div', { className: 'kb8-docfield', key: k }, h('span', { className: 'kb8-parent' }, lab), h('span', { className: 'kb8-docval', title: String(val) }, String(val))))
          // What the creation looks like: the picture itself for an image, its real preview once read, the type's drawing until then.
          const delivThumbInner = (a) => {
            const t = kbArtType(a.name)
            const pv = delivPrevPair[0][a.path]
            if (KB_DOC_IMAGE_EXTS.indexOf(delivExt(a)) >= 0) return h('img', { className: 'kb8-docthumbimg', 'data-kb': 'project-deliv-thumb', src: delivUrl(a), alt: '', loading: 'lazy', onError: (e) => { try { e.target.style.display = 'none' } catch (e2) { /* image absente */ } } })
            if (pv !== undefined && pv !== null) return h('div', { className: 'kb6-prev kb6-prev-' + t.id, 'data-kb': 'project-deliv-prev' }, previewContent(t, a.name, pv, a.path, a.size))
            return h('span', { className: 'kb8-sl-stage', 'data-kb': 'project-deliv-art' }, kbTiArt(kbTiOfName(a.name)))
          }
          const delivFiche = (a) => h('div', { className: 'kb8-docfiche', 'data-kb': 'project-deliv-sheet' },
            h('div', { className: 'kb8-docfields' }, [
              delivField(kbt('kbui.doc.type'), delivType(a), 't'),
              delivField(kbt('kbui.doc.size'), (typeof a.size === 'number' ? kbFmtSize(a.size) : null), 's'),
              delivField(kbt('kbui.deliv.date'), (typeof a.mtimeMs === 'number' ? fmtAge(a.mtimeMs) : null), 'd'),
              delivField(kbt('kbui.deliv.path'), a.path, 'p'),
            ].filter((x) => x !== null)),
            h('a', { className: 'kb8-docdl', 'data-kb': 'project-deliv-open', href: delivUrl(a), target: delivPreviewable(a) ? '_blank' : undefined, rel: delivPreviewable(a) ? 'noopener' : undefined, download: delivPreviewable(a) ? undefined : String(a.name) }, kbt(delivPreviewable(a) ? 'kbui.deliv.open' : 'kbui.doc.download')))
          const delivRow = (a) => h('div', {
            className: 'kb8-row', 'data-kb': 'project-deliv-row', 'data-open': delivOpen === a.path ? '1' : '0', key: a.path,
            onClick: () => setDelivOpen(delivOpen === a.path ? null : a.path),
            style: { flexDirection: 'column', alignItems: 'stretch', gap: '0' },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '13px', width: '100%' } },
              h('span', { className: 'kb8-delthumb kb8-delthumb-row' }, delivThumbInner(a)),
              h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 } },
                h('span', { className: 'kb8-name' }, String(a.name)),
                h('span', { className: 'kb8-parent' }, delivMeta(a)))),
            (delivOpen === a.path ? delivFiche(a) : null))
          const delivCard = (a) => h('div', {
            className: 'kb8-doccard', 'data-kb': 'project-deliv-card', 'data-open': delivOpen === a.path ? '1' : '0', key: a.path,
            onClick: () => setDelivOpen(delivOpen === a.path ? null : a.path),
          },
            h('div', { className: 'kb8-docthumb kb8-delthumb-card' }, delivThumbInner(a)),
            h('span', { className: 'kb8-name', title: String(a.name) }, String(a.name)),
            h('span', { className: 'kb8-parent' }, delivMeta(a)),
            (delivOpen === a.path ? delivFiche(a) : null))
          return h(React.Fragment, null,
            h('div', { className: 'kb8-docbar' }, h(KbViewCtl, { mode: delivVp.mode, setMode: delivVp.setMode })),
            pagerTop(delivVp),
            (delivVp.mode === 'list'
              ? h('div', { className: 'kb8-rows', 'data-kb': 'project-deliv-list' }, pageOf(mine, delivVp).map(delivRow))
              : h('div', { className: 'kb8-docgrid', 'data-kb': 'project-deliv-grid', ref: delivVp.gridRef }, pageOf(mine, delivVp).map(delivCard))),
            pagerOf(delivVp))
        }
        if (tab === kbt('kbui.skills')) {
          // Catalogue cochable : cocher = rattacher la skill au projet, décocher
          // = détacher. Persisté côté host (workspace-skills), comme les
          // détails de la fiche — aucun état purement local.
          if (skillRows.length === 0) {
            return emptyX({ kb: 'project-skills-empty', title: kbe('No skill yet', 'Aucune compétence'),
              text: projActiveIds.length === 0
                ? kbe('No AI agent team has run in this project’s threads yet.')
                : kbe('No skill detected in the environment — install an AI agent team that declares one, or import one from the repository.'),
              action: { act: 'browse-skills', label: kbt('kbui.skills.browse'), run: () => { try { set({ view: 'skills' }) } catch (e) { /* page unavailable */ } } } })
          }
          const attachedCount = skillRows.filter((r) => r.attached === true).length
          const countLabel = String(attachedCount) + ' ' + kbt(attachedCount === 1 ? 'kbui.skills.one' : 'kbui.skills.many')
          const pillAttached = Object.assign({}, pillStyle, { borderColor: 'var(--dsw-alias-state-success-primary)', color: 'var(--dsw-alias-state-success-primary)' })
          // Champ de fiche local : `docField` vit dans l'onglet Documents, et
          // `delivField` dans celui des livrables.
          const skillField = (lab, val, k) => (val === null || val === undefined || String(val).length === 0
            ? null
            : h('div', { className: 'kb8-docfield', key: k }, h('span', { className: 'kb8-parent' }, lab), h('span', { className: 'kb8-docval', title: String(val) }, String(val))))
          return h(React.Fragment, null,
            (projActiveIds.length === 0 ? h('div', { className: 'kb8-sub', style: { marginBottom: '8px' }, 'data-kb': 'project-skills-emptynote' },
              kbe('No AI agent team has run in this project’s threads yet.') + ' ' + kbe('The list below is the environment’s skill catalog.')) : null),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px', flexWrap: 'wrap' } },
              h('span', { className: 'kb8-sub', style: { flex: 1, minWidth: '220px' }, 'data-kb': 'project-skills-hint' },
                kbt('kbui.skills.hint') + ' (' + countLabel + ')'),
              h('button', { type: 'button', className: 'kb8-primary', style: { padding: '8px 14px', height: 'auto', marginInlineStart: 'auto' }, 'data-kb': 'project-skills-browse', title: kbt('kbui.skill.repo'), onClick: () => { try { set({ view: 'skills' }) } catch (e) { /* store unavailable */ } } },
                '+ ' + kbt('kbui.skills.browse'))),
            (skillsErr !== null ? h('div', { role: 'alert', className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-error-primary)', marginBottom: '8px' }, 'data-kb': 'project-skills-error' }, kbt('kbui.skills.savefail') + skillsErr) : null),
            pagerTop(skillsVp),
            h('div', { className: 'kb8-rows', 'data-kb': 'project-skills-list' }, pageOf(skillRows, skillsVp).map((k) => h('div', {
              className: 'kb8-row', key: k.key, 'data-kb': 'project-skill-row', 'data-attached': k.attached === true ? '1' : '0',
              onClick: () => { toggleSkill(k) },
              style: Object.assign({ flexWrap: 'wrap' }, k.attached === true ? { background: 'var(--dsw-alias-bg-layer-2)' } : {}),
            },
              h('input', {
                type: 'checkbox', checked: k.attached === true,
                'aria-label': (k.attached === true ? kbe('Detach ') : kbe('Attach ')) + k.name,
                'data-kb': 'project-skill-check',
                onClick: (e) => { e.stopPropagation(); toggleSkill(k) },
                onChange: () => { /* bascule portée par onClick ; évite l'avertissement React sur `checked` */ },
                style: { width: '18px', height: '18px', margin: 0, flex: '0 0 auto', cursor: 'pointer', accentColor: 'var(--dsw-alias-brand-primary)' },
              }),
              h('span', { className: 'kb8-tile' }, Icon('zap', 16)),
              h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 } },
                h('span', { className: 'kb8-name' }, k.name),
                h('span', { className: 'kb8-parent' }, k.ghost === true ? kbt('kbui.skills.ghost') : (k.kyber + ' · ' + k.where))),
              (k.attached === true ? h('span', { style: pillAttached, 'data-kb': 'project-skill-pill' }, 'Attached') : null),
              h('button', {
                type: 'button', className: 'kb8-iconbtn', 'data-kb': 'project-skill-info',
                title: kbt('kbui.skill.info'), 'aria-label': kbt('kbui.skill.info') + kbfSep() + k.name,
                onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); setSkillOpen(skillOpen === k.key ? null : k.key) },
                // 28 px au lieu des 40 px de la classe : cette ligne est dense.
                style: { width: '28px', height: '28px', flex: '0 0 auto' },
              }, Icon('info', 15)),
              (skillOpen === k.key
                ? h('div', {
                  className: 'kb8-docfiche', 'data-kb': 'project-skill-sheet',
                  style: { flexBasis: '100%', width: '100%' },
                  onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation() },
                },
                  (() => {
                    const cat = skillCatPair[0]
                    const info = cat !== undefined && cat !== null ? cat[k.key] : undefined
                    const txt = skillTextPair[0] !== null && skillTextPair[0].key === k.key ? skillTextPair[0] : null
                    return h(React.Fragment, null,
                      info !== undefined && typeof info.description === 'string' && info.description.trim() !== ''
                        ? h('p', { className: 'kb8-skdesc', 'data-kb': 'project-skill-desc' }, info.description.trim()) : null,
                      info !== undefined && typeof info.whenToUse === 'string' && info.whenToUse.trim() !== ''
                        ? h('p', { className: 'kb8-skwhen', 'data-kb': 'project-skill-when' }, h('b', null, kbt('kbui.skill.when')), ' ', info.whenToUse.trim()) : null,
                      cat === undefined ? h('p', { className: 'kb8-sub', role: 'status' }, kbt('kbui.skill.loading')) : null,
                      cat !== undefined && cat !== null && info === undefined && k.ghost !== true
                        ? h('p', { className: 'kb8-sub', 'data-kb': 'project-skill-unknown' }, kbe('Not found in the skills catalog: ', 'Introuvable dans le catalogue des compétences : ') + (k.kyber === null ? '' : k.kyber + kbe(' declares it, but no skills folder holds it.', ' la déclare, mais aucun dossier de compétences ne la porte.'))) : null,
                      h('div', { className: 'kb8-docfields' }, [
                        skillField(kbt('kbui.skill.state'), k.attached === true ? kbt('kbui.skill.stateon') : kbt('kbui.skill.stateoff'), 'e'),
                        skillField(kbt('kbui.skill.by'), k.kyber, 'k'),
                        skillField(kbt('kbui.skill.declared'), k.where, 'w'),
                        info === undefined ? null : skillField(kbt('kbui.skill.source'), kbSkillSourceLabel(info.source), 's'),
                        info === undefined ? null : skillField(kbt('kbui.skill.folder'), info.folder, 'f'),
                        info === undefined || Number.isFinite(kbSkillTime(info.modifiedAt)) === false ? null : skillField(kbt('kbui.skill.modified'), fmtAge(kbSkillTime(info.modifiedAt)), 'm'),
                      ].filter((x) => x !== null)),
                      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' } },
                        h('button', {
                          type: 'button', className: 'kb8-docdl', style: { marginBottom: 0 }, 'data-kb': 'project-skill-sheet-toggle',
                          onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); toggleSkill(k) },
                        }, k.attached === true ? kbt('kbui.skill.detach') : kbt('kbui.skill.attach')),
                        info === undefined ? null : h('button', {
                          type: 'button', className: 'kb8-docdl', style: { marginBottom: 0 }, 'data-kb': 'project-skill-read',
                          'aria-expanded': txt !== null,
                          onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); if (txt !== null) skillTextPair[1](null); else readSkillText(info, k.key) },
                        }, txt !== null ? kbt('kbui.skill.hide') : kbt('kbui.skill.read'))),
                      txt === null ? null : (txt.loading === true ? h('p', { className: 'kb8-sub', role: 'status' }, kbt('kbui.skill.loading'))
                        : (txt.err !== null ? h('p', { className: 'kb8-sub', role: 'alert', style: { color: 'var(--dsw-alias-state-error-primary)' } }, kbt('kbui.skill.readfail') + txt.err)
                          : h('pre', { className: 'kb8-skpre', 'data-kb': 'project-skill-text', tabIndex: 0 }, txt.text))))
                  })())
                : null)))),
            pagerOf(skillsVp))
        }
        if (tab === kbt('kbui.connecteurs')) {
          // Deux verites cote a cote, jamais confondues : ce que les kybers du
          // projet DECLARENT appeler, et ce qui est REELLEMENT connecte sur
          // Composio. Le bandeau dit d'ou vient la seconde.
          const connsNote = connsReal === null
            ? kbe('Reading the Composio connections…')
            : (connsReal.missing === true
              ? kbe('Composio is not loaded (restart Kybernos once): only declared tools are listed.')
              : (connsReal.offline === true
                ? kbe('Composio unreachable: only declared tools are listed.')
                : (connsReal.configured === false
                  ? kbe('No Composio key configured on this machine: no real connection can be listed.')
                  : (() => {
                    const n = (Array.isArray(connsReal.connections) === true ? connsReal.connections : []).filter((c) => Array.isArray(c.accounts) === true && c.accounts.length > 0).length
                    return kbe('Real Composio connections — ') + n + (n === 1 ? kbe(' connected tool') : kbe(' connected tools')) + (connsReal.scan === true ? kbe(' (whole account, not only what this project declares)') : '') + (connsReal.stale === true ? kbe(' (last known state)') : '') + '.'
                  })())))
          // While the account is being read (the first time, or again after a connect / disconnect) the page says so: an empty-state card would claim there is nothing.
          if (connRows.length === 0 && connsReal === null) return h('span', { className: 'kb8-parent', 'data-kb': 'connectors-source' }, connsNote)
          if (connRows.length === 0) {
            return h(React.Fragment, null,
              h('span', { className: 'kb8-parent', 'data-kb': 'connectors-source' }, connsNote),
              emptyX({ kb: 'project-conns-empty', title: kbe('No connector yet', 'Aucun connecteur'),
                text: connsReal !== null && connsReal.configured === true
                  ? kbe('No declared tool and no real connection for this project.')
                  : (projActiveIds.length === 0 ? kbe('No AI agent team has run in this project’s threads yet.') : kbe('This project’s AI agent teams declare no tool (connector).')),
                action: KB_CP === true ? { act: 'open-connectors', label: kbe('Open Connectors', 'Ouvrir les connecteurs'), run: () => { try { set({ view: 'connectors' }) } catch (e) { /* page unavailable */ } } } : null }))
          }
          // The connectors the project's agent teams declare come first, under their own heading, in a tinted row that says who uses them.
          // Removing an account is global (every project, the whole Composio account): the armed step says so in words, with a way back.
          const connPage = pageOf(connRows, connsVp)
          const connAnySel = connRows.some((x) => x.selected === true)
          const pillOn = Object.assign({}, pillStyle, { borderColor: 'var(--dsw-alias-state-success-primary)', color: 'var(--dsw-alias-state-success-primary)' })
          const connNodes = []
          connPage.forEach((c, i) => {
            const prev = i > 0 ? connPage[i - 1] : null
            if (prev === null || prev.selected !== c.selected) {
              const n = connRows.filter((x) => (x.selected === true) === (c.selected === true)).length
              connNodes.push(h('div', {
                key: 'grp/' + (c.selected === true ? 'sel' : 'acc'), className: 'kb8-parent', 'data-kb': 'project-conn-group', 'data-group': c.selected === true ? 'selected' : 'account',
                style: { padding: '12px 16px 6px', fontWeight: 600, borderBottom: '1px solid var(--dsw-alias-border-l1)' },
              }, (c.selected === true ? kbe('Selected for this project', 'Sélectionnés pour ce projet') : (connAnySel === true ? kbe('Also connected on your account', 'Aussi connectés sur ton compte') : kbe('Connected on your account', 'Connectés sur ton compte'))) + ' · ' + n))
            }
            const isReal = c.real === true && c.account !== null && c.account !== undefined && c.account !== ''
            const armed = connArm === c.key
            const live = c.state === 'ACTIVE' || c.state === 'READY'
            const appName = kbAppName(c.slug)
            connNodes.push(h('div', {
              className: 'kb8-row', key: c.key, 'data-kb': 'project-conn-row', 'data-selected': c.selected === true ? '1' : '0', 'data-declared': c.declared === true ? '1' : '0',
              onClick: () => { toggleConn(c) },
              style: Object.assign({ flexWrap: 'wrap' }, c.selected === true ? { background: 'var(--dsw-alias-bg-layer-2)', boxShadow: 'inset 3px 0 0 var(--dsw-alias-state-success-primary)' } : {}),
            },
              h('input', {
                type: 'checkbox', checked: c.selected === true, disabled: c.declared === true,
                'aria-label': (c.selected === true ? kbe('Remove from this project: ', 'Retirer du projet : ') : kbe('Use in this project: ', 'Utiliser dans ce projet : ')) + appName,
                title: c.declared === true ? kbe('Required by ', 'Requis par ') + c.usedBy : undefined,
                'data-kb': 'project-conn-check',
                onClick: (e) => { e.stopPropagation(); toggleConn(c) },
                onChange: () => { /* the toggle is carried by onClick; avoids React's warning on `checked` */ },
                style: { width: '18px', height: '18px', margin: 0, flex: '0 0 auto', cursor: c.declared === true ? 'default' : 'pointer', accentColor: 'var(--dsw-alias-brand-primary)' },
              }),
              h(KbConnTile, { slug: c.slug, name: c.name }),
              h('span', { style: { display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 } },
                h(KbConnName, { slug: c.slug }),
                h('span', { className: 'kb8-parent' }, (c.real === true && c.label !== undefined) ? c.label + (c.isDefault === true ? kbe(' · default', ' · par défaut') : '') : c.meta),
                (c.selected === true && c.usedBy !== '' ? h('span', { className: 'kb8-parent', 'data-kb': 'project-conn-usedby' }, kbe('Used by ', 'Utilisé par ') + c.usedBy) : null)),
              (live === true
                ? (c.selected === true ? h('span', { style: pillOn, 'data-kb': 'project-conn-pill' }, kbe('In use', 'Utilisé')) : null)
                : h('span', { style: Object.assign({}, pillStyle, c.state === 'FAILED' ? { color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' } : null) }, String(c.state).charAt(0) + String(c.state).slice(1).toLowerCase())),
              (isReal === true && armed === true
                ? h('span', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                  h('button', {
                    type: 'button', className: 'kb8-chip', 'data-kb': 'project-conn-toggle', 'data-arm': '1',
                    title: kbe('Removes this account from your whole Composio account, for every project.', 'Retire ce compte de tout ton compte Composio, pour tous les projets.'),
                    'aria-label': kbt('kbui.conn.confirm') + kbfSep() + appName,
                    onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); connAgir(c) },
                    style: { padding: '5px 12px', borderColor: 'var(--dsw-alias-state-error-primary)', color: 'var(--dsw-alias-state-error-primary)' },
                  }, kbe('Disconnect everywhere?', 'Déconnecter partout ?')),
                  h('button', {
                    type: 'button', className: 'kb8-chip', 'data-kb': 'project-conn-cancel', style: { padding: '5px 12px' },
                    'aria-label': kbe('Cancel', 'Annuler') + kbfSep() + appName,
                    onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); setConnArm(null) },
                  }, kbe('Cancel', 'Annuler')))
                : h('button', {
                  type: 'button', className: 'kb8-iconbtn', 'data-kb': 'project-conn-toggle', 'data-arm': '0',
                  title: isReal === true ? kbe('Disconnect from your account (every project)', 'Déconnecter de ton compte (tous les projets)') : kbt('kbui.conn.enable'),
                  'aria-label': (isReal === true ? kbt('kbui.conn.disable') : kbt('kbui.conn.enable')) + kbfSep() + appName,
                  onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation(); connAgir(c) },
                  // 28 px au lieu des 40 px de la classe : cette ligne est dense.
                  style: { width: '28px', height: '28px', flex: '0 0 auto' },
                }, Icon(isReal === true ? 'x' : 'plus', 15))),
              (connAction !== null && connAction.key === c.key
                ? h('div', {
                  className: 'kb8-docfiche', 'data-kb': 'project-conn-etat',
                  style: { flexBasis: '100%', width: '100%' },
                  onClick: (e) => { if (e !== undefined && e.stopPropagation !== undefined) e.stopPropagation() },
                },
                  h('span', { className: 'kb8-parent', style: connAction.etat === 'err' ? { color: 'var(--dsw-alias-state-error-primary)' } : undefined },
                    connAction.message + (connAction.etat === 'ok' && isReal === true ? kbt('kbui.conn.global') : '')),
                  (connAction.lien === null || connAction.lien === undefined)
                    ? null
                    : h('a', { className: 'kb8-docdl', 'data-kb': 'project-conn-link', href: connAction.lien, target: '_blank', rel: 'noopener' }, Icon('link', 14), kbt('kbui.conn.openlink')))
                : null)))
          })
          return h(React.Fragment, null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px', flexWrap: 'wrap' } },
              h('span', { className: 'kb8-sub', style: { flex: 1, minWidth: '220px' }, 'data-kb': 'project-conns-hint' },
                kbe('Tick the connectors this project works with — the selection saves automatically. Connecting or disconnecting an app applies to your whole account.', 'Coche les connecteurs avec lesquels ce projet travaille — la sélection est enregistrée automatiquement. Connecter ou déconnecter une app vaut pour tout ton compte.')
                + ' (' + String(connSelCount) + kbe(' selected', ' sélectionné' + (connSelCount > 1 ? 's' : '')) + ')'),
              (KB_CP === true
                ? h('button', { type: 'button', className: 'kb8-primary', style: { padding: '8px 14px', height: 'auto', marginInlineStart: 'auto' }, 'data-kb': 'project-conns-browse', onClick: () => { try { set({ view: 'connectors' }) } catch (e) { /* store unavailable */ } } }, '+ ' + kbe('Connect an app', 'Connecter une app'))
                : null)),
            (connPickErr !== null ? h('div', { role: 'alert', className: 'kb8-sub', style: { color: 'var(--dsw-alias-state-error-primary)', marginBottom: '8px' }, 'data-kb': 'project-conns-error' }, kbe('The selection could not be saved: ', 'La sélection n’a pas pu être enregistrée : ') + connPickErr) : null),
            h('span', { className: 'kb8-parent', 'data-kb': 'connectors-source' }, connsNote),
            pagerTop(connsVp),
            h('div', { className: 'kb8-rows', 'data-kb': 'project-conns-list' }, connNodes),
            pagerOf(connsVp))
        }
        // ── Budget : uniquement des chiffres reels, aucun graphe invente
        if (budgetRows.length === 0 && spentNow === null) {
          return emptyX({ kb: 'project-budget-empty', title: kbe('No budget set', 'Aucun budget défini'), text: kbe('A budget is set by an AI Agent Team. Once one of this project’s teams has one, its spending is followed here.', 'Un budget est défini par une équipe d’agents IA. Dès qu’une équipe de ce projet en a un, ses dépenses sont suivies ici.'),
            action: { act: 'open-agent-teams', label: kbe('Open AI Agent Teams', 'Ouvrir les équipes d’agents IA'), run: () => { try { set({ nav: 'kybers', view: 'gallery', detailPath: null, detailRoot: null }) } catch (e) { /* page unavailable */ } } } })
        }
        const cardBoxB = { flex: 1, minWidth: '220px', background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '8px' }
        const remaining = spentNow === null ? null : Math.max(0, budgetTotal - spentNow)
        const usedPct = (spentNow !== null && budgetTotal > 0) ? Math.max(0, Math.min(100, Math.round((spentNow / budgetTotal) * 100))) : null
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } },
          h('div', { style: { display: 'flex', gap: '14px', flexWrap: 'wrap' } },
            h('div', { style: cardBoxB },
              h('span', { className: 'kb8-parent' }, kbe('Budget declared by the project AI agent teams')),
              h('span', { className: 'kb8-h1' }, budgetRows.length === 0 ? '—' : (kbMoney(budgetTotal, budgetCurrency))),
              usedPct === null ? null : h('div', { className: 'kb9-bar' }, h('span', { style: { width: usedPct + '%' } })),
              h('span', { className: 'kb8-parent' }, budgetRows.length === 0 ? kbe('No budget section in the project’s team files.') : (budgetRows.length + (budgetRows.length === 1 ? ' AI agent team' : ' AI agent teams') + ' · ' + budgetRows.map((r) => r.kyber).join(', '))),
              h('span', { className: 'kb8-parent' }, budgetDeadline === null ? kbe('No declared deadline.') : (kbe('Closest deadline: ') + budgetDeadline))),
            h('div', { style: cardBoxB },
              h('span', { className: 'kb8-parent' }, kbe('Usage of this session')),
              h('span', { className: 'kb8-h1' }, spentNow === null ? '—' : (kbMoney(spentNow, budgetCurrency))),
              h('span', { className: 'kb8-parent' }, spentNow === null ? kbe('The host does not report any usage for this session yet.') : (budgetTotal > 0 ? (kbe('Remaining ') + kbMoney(remaining, budgetCurrency) + kbe(' of the declared budget')) : kbe('No declared budget to report this spend against.'))),
              h('span', { className: 'kb8-parent' }, usageNow !== null && typeof usageNow.spentUsd === 'number' ? kbMoney(usageNow.spentUsd, 'USD') : ''))),
          h('div', { style: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' } },
            h('span', { className: 'kb8-name' }, kbe('Detail by AI agent team')),
            h('div', { className: 'kb8-rows' }, budgetRows.map((r) => h('div', { className: 'kb8-row', key: r.kyber },
              h('span', { className: 'kb8-tile' }, Icon('chart', 16)),
              h('span', { className: 'kb8-name', style: { flex: 1 } }, r.kyber),
              h('span', { className: 'kb8-parent' }, kbMoney(r.total, r.currency) + (r.deadline === null ? '' : ' · ' + r.deadline)))))),
          h('div', { style: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '10px' } },
            h('span', { className: 'kb8-name' }, kbe('How these figures are obtained')),
            h('span', { className: 'kb8-parent' }, kbe('Budget: the budget section of the team files of the AI Agent Teams that ran in the threads of this project. Usage: real usage reported by the host for the current session. No estimate, no invented graph.'))))
      })()
      return h('div', { className: 'kb8-page' },
        h('button', { type: 'button', className: 'kb8-primary', style: { alignSelf: 'flex-start', background: 'transparent', border: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-primary)' }, onClick: () => set({ view: 'projects' }) }, '‹ ' + kbe('Back to Workspaces', 'Retour aux Workspaces')),
        h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' } },
          // The saved icon and colour (the draft while an edit is not saved yet). The tile is the picker's button, the same « Icon and color » popup as a pinned app.
          h('div', { className: 'kbpd-look' },
            h('button', { type: 'button', className: 'kbpd-lookbtn', 'data-kb': 'project-look', 'aria-label': kbe('Icon and color', 'Icône et couleur'), title: kbe('Icon and color', 'Icône et couleur'), 'aria-expanded': lookPair[0], onClick: () => { kbPinnedEnsureCss(); lookPair[1](!lookPair[0]) } },
              kbCfIcon(editing ? colorDraft : (typeof wsUi.color === 'string' ? wsUi.color : ''), editing ? (iconDraft || 'folder') : (typeof wsUi.icon === 'string' && wsUi.icon.length > 0 ? wsUi.icon : 'folder'), undefined, false, 56)),
            lookPair[0] === true ? h(React.Fragment, null,
              h('div', { className: 'kbpd-lookbg', onClick: () => lookPair[1](false) }),
              h(KbPinIconPicker, { icon: iconDraft, color: colorDraft, onIcon: (n) => updateDetails({ icon: n }), onColor: (c) => updateDetails({ color: c }), onReset: () => updateDetails({ icon: '', color: '' }) })) : null),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 220 } },
            h('h1', { className: 'kb8-h1 kb8-hd-h1' }, nameDraft || ws.title || ws.workspaceId),
            // La description du projet s'affiche ici, sur tous les onglets —
            // meme role que la mission sur la fiche d'un Kyber.
            h('p', { className: 'kb8-sub', 'data-kb': 'project-description-line' },
              (typeof wsUi.desc === 'string' && wsUi.desc.length > 0)
                ? wsUi.desc
                : kbt('kbui.project.sub'))),
          (tab === kbt('kbui.details')
            ? h('div', { className: 'kbpd-save', 'data-kb': 'project-save' },
              h('span', { style: { fontSize: '12.5px', color: saveColor } }, saveLabel),
              h('button', { type: 'button', className: 'kb8-chip', onClick: () => saveDetails() }, kbt('kbui.save.now')))
            : null)),
        h('style', null, kbWorkspaceStyles),
        h('div', { className: 'kbprojectv2-frame' },
          h(KbWorkspaceTabs, { tabs: TABS, tab, chooseTab, icon: (t) => tabIcons[allTabs.indexOf(t)] }),
          h('div', { className: 'kbprojectv2-panel' },
            tab === kbt('kbui.objectifs') ? h(React.Fragment, null,
              h(KbGoalObservations, { key: ws.workspaceId, ws, goals: projData && Array.isArray(projData.goals) ? projData.goals : [], openSources: () => chooseTab('Sources') }),
              h('h3', { style: { fontSize: '15px', margin: '22px 0 10px' } }, kbe('Chat goals', 'Objectifs des chats'))) : null,
            tab === kbt('kbui.connecteurs') ? h(KbWorkspaceApps, { key: ws.workspaceId, ws, openApps, sources: () => chooseTab('Sources') }) : null,
            ((tab === 'Sources' || tab === memoryTab || (tab === kbt('kbui.objectifs') && !projData?.goals?.length) || tab === kbt('kbui.budget') || tab === kbt('kbui.details') || tab === kbt('kbui.devices') || tab === environmentTab || tab === kbt('kbui.dangerzone') || tab === kbe('Vault', 'Coffre')) ? null : h('div', { className: 'kb8-search' }, Icon('search', 15), h('input', { value: q, onChange: (e) => setQ(e.target.value), placeholder: kbt('kbui.search') + tab.toLowerCase() + kbt('kbui.frag.inproject') }))),
            pane)))
    }
    // La langue est resolue a l'APPEL, jamais a la definition : `kbCtx` n'est
    // renseigne qu'apres apply(), et le service `locale` peut ne pas etre injecte.
    kbLocaleRead = () => {
      try {
        if (kbCtx === null || kbCtx === undefined || typeof kbCtx.get !== 'function') return 'en'
        const svc = kbCtx.get('locale')
        if (svc !== null && svc !== undefined && typeof svc.getLocale === 'function') {
          // Until DSH has read its stored language it sits on the browser's: the host hands the stored one with the page (V.13).
          if (svc.host && typeof svc.host.getSnapshot === 'function' && svc.host.getSnapshot().value === undefined) {
            const b = document.getElementById('kybernos-locale')
            const p = b === null ? null : JSON.parse(b.textContent).preference
            if (typeof p === 'string' && p !== '') return p
          }
          const snap = svc.getLocale()
          if (snap !== null && snap !== undefined && snap.active !== null && snap.active !== undefined) return String(snap.active)
        }
      } catch (e) { /* langue par defaut : en */ }
      return 'en'
    }
