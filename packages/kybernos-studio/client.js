// Studio contributes its own page, not an iframe or an override of the sidebar.
window.__ModuleLoader__.load({
  id: '@local/kybernos-studio',
  factory: (require) => {
    try {
      const SLOT = 'main.kybernos-business'
      const ROW = { id: 'studio', group: 'business', icon: 'video', label: { en: 'Studio', fr: 'Studio' }, order: 45 }
      const rates = [[24, 1], [25, 1], [30, 1], [50, 1], [60, 1], [24000, 1001], [30000, 1001], [60000, 1001]]
      const lang = () => {
        try {
          const code = window.__KB_LANG_RESOLVE__?.() || document.documentElement.lang
          return /^(kybernos|fr)([-_]|$)/i.test(code) ? 'fr' : 'en'
        } catch { return 'en' }
      }
      const kt = (fr, en) => lang() === 'fr' ? fr : en
      const rateText = ({ num, den }) => (num / den).toLocaleString(lang(), { maximumFractionDigits: 3 }) + kt(' i/s', ' fps')
      const stamp = time => time ? new Date(time).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' }) : '—'
      const duration = ticks => {
        const seconds = Math.floor(ticks / 240000)
        return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
      }
      const visible = (projects, query) => projects.filter(p => p.title.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title))
      const message = code => {
        if (code === 'stale_revision') return kt('Ce projet a changé dans une autre fenêtre. Actualise avant de le renommer.', 'This project changed in another window. Refresh before renaming it.')
        if (code === 'workspace_changed') return kt('Ton espace a changé. Actualise la liste des projets.', 'Your workspace changed. Refresh your projects.')
        if (code === 'refused_on_phone') return kt('Ouvre Studio sur ton ordinateur.', 'Open Studio on your computer.')
        if (code === 'storage_unavailable' || code === 'sqlite_unavailable') return kt('Stockage local indisponible. Vérifie l’installation de Studio.', 'Local storage unavailable. Check your Studio installation.')
        if (code === 'unsupported_store') return kt('Cette bibliothèque nécessite une autre version de Studio.', 'This library needs a different version of Studio.')
        if (code === 'not_studio') return kt('Studio ne reconnaît pas la bibliothèque locale. Vérifie les données du projet.', 'Studio cannot recognize the local library. Check the project data.')
        if (code === 'workspace_unavailable') return kt('Ton espace de travail est indisponible. Vérifie le compte actif.', 'Your workspace is unavailable. Check your active account.')
        if (code === 'invalid_title') return kt('Vérifie le nom du projet.', 'Check the project name.')
        if (code === 'unauthorized') return kt('Reconnecte-toi pour accéder à tes projets.', 'Sign back in to access your projects.')
        if (code === 'studio_busy') return kt('Studio est occupé. Réessaie dans un instant.', 'Studio is busy. Try again shortly.')
        return kt('Studio ne répond pas. Vérifie ta connexion et réessaie.', 'Studio is not responding. Check your connection and try again.')
      }
      async function request (body, signal, scope) {
        if (body && !scope) throw new Error('workspace_changed')
        const res = await fetch('/kybernos-studio/projects', {
          method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal,
          headers: body ? { 'Content-Type': 'application/json', 'X-Studio-Scope': scope } : {}, body: body ? JSON.stringify(body) : undefined
        })
        if (res.status === 401) throw new Error('unauthorized')
        const result = await res.json()
        if (!res.ok || !result?.ok) throw new Error(result?.error || 'unavailable')
        if (body ? !result.project?.id : (!Array.isArray(result.projects) || !result.scope)) throw new Error('invalid_response')
        return body ? result.project : result
      }

      const css = `
        .kbst{container-type:inline-size;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5;min-width:0}
        .kbst *{box-sizing:border-box}
        .kbst>header{align-items:center;gap:12px;margin-bottom:20px}
        .kbst p,.kbst h2,.kbst dl,.kbst dd{margin:0}
        .kbst h2{font-size:18px;line-height:1.35;overflow-wrap:anywhere;letter-spacing:-.02em}
        .kbst .sub,.kbst dt{color:var(--dsw-alias-label-secondary);font-size:13px}
        .kbst .actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        .kbst button,.kbst input,.kbst select{font:inherit;color:inherit}
        .kbst button{cursor:pointer}
        .kbst :is(button,input,select):focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:3px}
        .kbst :disabled{opacity:.55;cursor:default}
        .kbst .action{border-radius:var(--kb-btn-r,999px);border:1px solid var(--dsw-alias-border-l2);background:transparent;display:inline-flex;align-items:center;justify-content:center;min-height:38px;gap:7px;padding:7px 15px;font-weight:600;font-size:13px}
        .kbst .action:hover:not(:disabled),.kbst .item:hover{background:var(--dsw-alias-interactive-bg-hover)}
        .kbst .action.primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground);border-color:transparent}
        .kbst .action.primary:hover:not(:disabled){background:var(--dsw-alias-brand-primary);filter:brightness(.92)}
        .kbst .panel,.kbst .item{border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1)}
        .kbst .panel{display:grid;gap:20px;padding:clamp(16px,4cqi,32px)}
        .kbst .intro{padding-block:clamp(32px,8cqi,80px);place-items:center;gap:12px;text-align:center}
        .kbst .intro p{max-width:42ch;margin-bottom:8px}
        .kbst .art{display:grid;place-items:center;color:var(--dsw-alias-state-business-primary);background:var(--dsw-alias-bg-layer-2);width:64px;height:64px;border-radius:20px;margin-bottom:6px}
        .kbst .fields{display:flex;flex-wrap:wrap;gap:16px}
        .kbst label{display:grid;gap:7px;min-width:0;font-size:13px;font-weight:600;flex:2 1 270px}
        .kbst label.rate{flex:1 1 150px}
        .kbst .field{font-weight:400;border-radius:9px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);padding:9px 12px;width:100%;min-width:0;min-height:40px}
        .kbst .grid{margin-top:16px;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:14px}
        .kbst .item{padding:18px;text-align:start;min-width:0;display:grid;gap:10px;align-content:start}
        .kbst .item strong{overflow-wrap:anywhere;font-size:16px;line-height:1.35}
        .kbst .item .actions{justify-content:space-between;margin-bottom:4px}
        .kbst .current{overflow-wrap:anywhere}
        .kbst .item svg{color:var(--dsw-alias-state-business-primary)}
        .kbst .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,145px),1fr));gap:16px;border-top:1px solid var(--dsw-alias-border-l1);padding-top:18px}
        .kbst dd{font-weight:600;margin-top:3px;font-variant-numeric:tabular-nums}
        .kbst [role=alert]{color:var(--dsw-alias-state-error-primary)}
        @container (max-width:480px){.kbst>header{flex-wrap:wrap}.kbst .action{min-height:42px}.kbst .field{font-size:16px}.kbst .panel{gap:16px}.kbst .intro{gap:12px}}
      `
      function build (React) {
        const { createElement: h, useState, useRef, useEffect } = React
        const icon = (path, size = 17) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: path }))
        const film = size => icon('M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Zm0 0L2 5l18-3 1 4L3 9Zm4-5 3 3m3-4 3 3M10 13l4 2-4 2z', size)
        const action = (label, onClick, primary = false, symbol) => h('button', { type: 'button', className: 'action' + (primary ? ' primary' : ''), onClick }, symbol, label)
        const stat = (title, value) => h('div', null, h('dt', null, title), h('dd', null, value))
        function Form ({ project, onDone, onCancel, reload, scope, refreshProjects }) {
          const [name, setName] = useState(project?.title || '')
          const [rate, setRate] = useState(0)
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState(null)
          const [outdated, setOutdated] = useState(false)
          const [refreshed, setRefreshed] = useState(false)
          const pending = useRef(null)
          const last = useRef(null)
          useEffect(() => () => pending.current?.abort(), [])
          const title = name.trim()
          const conflict = outdated || error === 'workspace_changed'
          const canSave = title && title !== project?.title && !busy && !conflict
          async function submit (event) {
            event.preventDefault()
            if (pending.current || (!canSave && !conflict)) return
            if (error === 'workspace_changed') return reload()
            const controller = new AbortController()
            pending.current = controller
            setBusy(true); setError(null)
            const timeout = setTimeout(() => controller.abort(), 15000)
            try {
              if (outdated) {
                const view = await request(null, controller.signal)
                if (controller.signal.aborted) return
                if (view.scope !== scope || !view.projects.some(p => p.id === project.id)) return reload()
                refreshProjects(view.projects)
                setRefreshed(true); setOutdated(false)
                return
              }
              const [num, den] = rates[rate]
              const data = project ? { action: 'rename', id: project.id, base: project.rev, title } : { action: 'create', title, fps: { num, den } }
              const payload = JSON.stringify(data)
              if (last.current?.payload !== payload) last.current = { payload, requestId: crypto.randomUUID() }
              const result = await request({ ...data, requestId: last.current.requestId }, controller.signal, scope)
              if (!controller.signal.aborted) onDone(result)
            } catch (e) {
              if (e.message === 'stale_revision') { setOutdated(true); setRefreshed(false) }
              setError(e.message)
            } finally {
              clearTimeout(timeout); pending.current = null; setBusy(false)
            }
          }
          return h('form', { className: 'panel', onSubmit: submit, 'aria-busy': busy, onKeyDown: e => { if (!busy && e.key === 'Escape') onCancel() } },
            h('div', { className: 'fields' },
              h('label', null, kt('Nom du projet', 'Project name'), h('input', { className: 'field', autoFocus: true, required: true, maxLength: 160, value: name, disabled: busy, onChange: e => setName(e.target.value) })),
              !project && h('label', { className: 'rate' }, kt('Cadence', 'Frame rate'), h('select', { className: 'field', value: rate, disabled: busy, onChange: e => setRate(Number(e.target.value)) },
                rates.map(([num, den], i) => h('option', { key: i, value: i }, rateText({ num, den }))))),
            ),
            !project && h('p', { className: 'sub' }, kt('La cadence est fixe une fois le projet créé.', 'You cannot change the frame rate after creating the project.')),
            refreshed && h('p', { className: 'current', role: 'status' }, kt('Nom actuel : ', 'Current name: '), h('bdi', null, project.title), kt('. Ton brouillon est conservé.', '. Your draft has been kept.')),
            error && h('p', { role: 'alert' }, message(error)),
            h('div', { className: 'actions' },
              conflict ? h('button', { type: 'submit', className: 'action primary', disabled: busy }, busy ? kt('Chargement…', 'Loading…') : kt('Actualiser', 'Refresh'))
                : h('button', { type: 'submit', className: 'action primary', disabled: !canSave }, busy ? kt('Enregistrement…', 'Saving…') : project ? kt('Enregistrer', 'Save') : kt('Créer le projet', 'Create project')),
              h('button', { type: 'button', className: 'action', disabled: busy, onClick: onCancel }, kt('Annuler', 'Cancel'))))
        }

        return function Studio ({ toolbar }) {
          const [projects, setProjects] = useState(null)
          const [scope, setScope] = useState(null)
          const [error, setError] = useState(null)
          const [version, setVersion] = useState(0)
          const [selected, setSelected] = useState(null)
          const [editing, setEditing] = useState(false)
          const [query, setQuery] = useState('')
          const [notice, setNotice] = useState('')
          const heading = useRef(null)
          const project = projects?.find(p => p.id === selected)
          const reload = () => { setEditing(false); setNotice(''); setProjects(null); setError(null); setVersion(v => v + 1) }
          useEffect(() => {
            const controller = new AbortController()
            let active = true
            const timer = setTimeout(() => controller.abort(), 15000)
            request(null, controller.signal).then(data => {
              if (active) { setScope(data.scope); setProjects(data.projects) }
            }, e => { if (active) setError(e.message) }).finally(() => clearTimeout(timer))
            return () => { active = false; clearTimeout(timer); controller.abort() }
          }, [version])
          useEffect(() => {
            const reset = () => { setScope(null); setSelected(null); setQuery(''); reload() }
            window.addEventListener('kybernos-cloud:profile-changed', reset)
            return () => window.removeEventListener('kybernos-cloud:profile-changed', reset)
          }, [])
          useEffect(() => { if (!editing) heading.current?.focus() }, [editing, selected])
          const done = saved => {
            setProjects(prev => prev && [saved, ...prev.filter(p => p.id !== saved.id)])
            setNotice(project ? kt('Projet renommé.', 'Project renamed.') : kt('Projet créé.', 'Project created.'))
            setEditing(false); setSelected(saved.id); setQuery('')
          }
          const newLabel = kt('Nouveau projet', 'New project')
          const rename = kt('Renommer', 'Rename')
          const create = action(newLabel, () => setEditing(true), true, icon('M12 5v14M5 12h14'))
          const home = kt('Mes projets', 'My projects')
          const title = editing ? (project ? kt('Renommer le projet', 'Rename project') : newLabel) : project ? kt('Projet', 'Project') : home
          const back = () => { setSelected(null); reload() }
          const search = kt('Rechercher un projet', 'Search projects')
          let body
          if (error) body = h('div', { className: 'panel' }, h('p', { role: 'alert' }, message(error)), h('div', null, action(kt('Réessayer', 'Try again'), reload)))
          else if (!projects) body = h('p', { role: 'status' }, kt('Chargement des projets…', 'Loading projects…'))
          else if (editing) body = h(Form, { project, onDone: done, reload, scope, refreshProjects: setProjects, onCancel: () => setEditing(false) })
          else if (project) body = h('section', { className: 'panel' },
            h('div', { className: 'actions' }, film(26), h('h2', { dir: 'auto' }, project.title)),
            h('dl', { className: 'stats' }, stat(kt('Cadence', 'Frame rate'), rateText(project.fps)), stat(kt('Durée', 'Duration'), duration(project.duration)),
              stat(kt('Extraits', 'Clips'), project.clips), stat(kt('Dernière modification', 'Last modified'), stamp(project.updatedAt))),
            h('div', { className: 'actions' }, action(rename, () => { setNotice(''); setEditing(true) }), h('span', { className: 'sub', role: 'status' }, notice)))
          else if (!projects.length) body = h('section', { className: 'panel intro' }, h('div', { className: 'art' }, film(32)),
            h('h2', null, kt('Crée ton premier projet vidéo', 'Create your first video project')),
            h('p', { className: 'sub' }, kt('Choisis un nom et une cadence. Tu retrouveras tes projets ici.', 'Choose a name and a frame rate. Your projects will appear here.')), create)
          else {
            const rows = visible(projects, query)
            const refresh = action(kt('Actualiser', 'Refresh'), reload, false, icon('M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M4 13a8 8 0 0 0 15 3'))
            body = h(React.Fragment, null,
              toolbar?.KbToolbar ? h(toolbar.KbToolbar, { state: { query }, onUpdate: patch => { if (typeof patch?.query === 'string') setQuery(patch.query) }, searchPlaceholder: search, hideSort: true, hideView: true, showFav: false, trailing: refresh })
                : h('div', { className: 'actions' }, h('input', { type: 'search', className: 'field', 'aria-label': search, placeholder: search, value: query, onChange: e => setQuery(e.target.value) }), refresh),
              rows.length ? h('div', { className: 'grid' }, rows.map(p => h('button', { key: p.id, type: 'button', className: 'item', 'aria-label': kt('Ouvrir le projet : ', 'Open project: ') + p.title, onClick: () => setSelected(p.id) },
                h('span', { className: 'actions sub' }, film(21), rateText(p.fps)), h('strong', { dir: 'auto' }, p.title),
                h('span', { className: 'actions sub' }, kt('Modifié le ', 'Modified ') + stamp(p.updatedAt), icon('M9 5l7 7-7 7', 15)))))
                : h('div', { className: 'panel intro' }, h('p', { role: 'status' }, kt('Aucun projet trouvé.', 'No projects found.')), action(kt('Effacer la recherche', 'Clear search'), () => setQuery(''))))
          }
          return h('section', { className: 'kbst', 'data-kb': 'studio' }, h('style', null, css),
            h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-headcol' }, h('div', { className: 'kb6-titlerow' }, h('h1', { className: 'kb6-title', tabIndex: -1, ref: heading }, title),
              typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-studio' }) : null)),
              !editing && (project ? action(home, back, false, icon('M20 12H4m7-7-7 7 7 7')) : projects?.length ? create : null)), body)
        }
      }

      function menu () {
        let off, timer, attempts = 0
        function register () {
          try {
            if (window.__KB_MENU__?.register) off = window.__KB_MENU__.register(ROW)
            else if (++attempts < 100) timer = setTimeout(register, 100)
          } catch { console.warn('[kybernos-studio] Menu unavailable') }
        }
        register()
        return () => { clearTimeout(timer); off?.() }
      }
      return {
        name: 'kybernos-studio', inject: ['slots'],
        apply (ctx) {
          try {
            const Page = build(require('react'))
            ctx.effect(() => ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, key: ROW.id }, Page)), 'studio: projects')
            ctx.effect(menu, 'studio: menu')
          } catch { console.warn('[kybernos-studio] Project page unavailable') }
        },
        __test: { visible, duration, rateText, request, message }
      }
    } catch { return { apply () {} } }
  }
})
