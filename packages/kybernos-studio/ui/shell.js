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
        if (code === 'unsupported_media' || code === 'invalid_media') return kt('Format non reconnu ou fichier endommagé.', 'Unrecognized format or damaged file.')
        if (code === 'media_too_large') return kt('Taille maximale : 512 Mio par fichier.', 'Maximum size: 512 MiB per file.')
        if (code === 'too_many_uploads') return kt('Deux imports sont déjà en cours. Réessaie dans un instant.', 'Two uploads are already running. Try again shortly.')
        if (code === 'media_quota') return kt('Ce fichier dépasserait la limite de 2 Gio de médias par espace.', 'This file would exceed the 2 GiB workspace media limit.')
        if (code === 'invalid_length' || code === 'upload_interrupted') return kt('Transfert incomplet. Réessaie avec le même fichier.', 'Incomplete transfer. Retry with the same file.')
        if (code === 'media_unavailable') return kt('La bibliothèque de médias est indisponible. Actualise Studio.', 'Media library unavailable. Refresh Studio.')
        if (code === 'invalid_name') return kt('Renomme ce fichier avant de réessayer.', 'Rename this file and try again.')
        if (code === 'project_not_found') return kt('Projet introuvable. Reviens à la liste des projets.', 'Project not found. Return to the project list.')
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

      const accept = '.mp4,.webm,.mov,.mp3,.wav,.m4a,.ogg,.jpg,.jpeg,.png,.webp,.gif'
      const fileError = file => {
        if (!file.name || !file.size) return 'invalid_media'
        if (file.name.length > 255 || file.name !== file.name.trim() || /[\x00-\x1f\x7f-\x9f/\\]/.test(file.name)) return 'invalid_name'
        if (file.size > 512 * 1048576) return 'media_too_large'
        if (!accept.split(',').some(ext => file.name.toLowerCase().endsWith(ext))) return 'unsupported_media'
        return ''
      }
      const mediaUrl = (project, scope, id) => {
        if (!project || !scope) throw new Error('workspace_changed')
        return '/kybernos-studio/media?project=' + encodeURIComponent(project) + '&scope=' + encodeURIComponent(scope) + (id ? '&id=' + encodeURIComponent(id) : '')
      }
      const bytes = size => {
        const mb = size >= 1048576
        return (size / (mb ? 1048576 : 1024)).toLocaleString(lang(), { maximumFractionDigits: 1 }) + (mb ? kt(' Mio', ' MiB') : kt(' Kio', ' KiB'))
      }
      const mediaKind = kind => kind === 'image' ? kt('Image', 'Image') : kind === 'audio' ? kt('Audio', 'Audio') : kt('Vidéo', 'Video')
      const mergeItem = (items, item) => [item, ...items.filter(p => p.id !== item.id)]
      const fileTitle = file => file?.name.replace(/\.[^.]+$/, '').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 160) || ''
      async function mediaRequest (project, scope, signal, file) {
        const url = mediaUrl(project, scope)
        const problem = file && fileError(file)
        if (problem) throw new Error(problem)
        const res = await fetch(url, {
          method: file ? 'POST' : 'GET', signal, credentials: 'same-origin', cache: 'no-store', redirect: 'error',
          headers: file ? { 'X-Studio-Scope': scope, 'X-Studio-Name': encodeURIComponent(file.name), 'Content-Type': 'application/octet-stream' } : {},
          body: file || undefined
        })
        if (res.status === 401) throw new Error('unauthorized')
        const data = await res.json().catch(() => null)
        if (!res.ok || !data?.ok) throw new Error(data?.error || (res.status === 413 ? 'media_too_large' : 'media_unavailable'))
        if (file ? !data.item?.id : !Array.isArray(data.items)) throw new Error('media_unavailable')
        return data
      }

      const css = `
        .kbst{container-type:inline-size;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.5;min-width:0}
        .kbst *{box-sizing:border-box}
        .kbst>header{align-items:center;gap:12px;margin-bottom:20px}
        .kbst p,.kbst h2{margin:0}
        .kbst h2{font-size:18px;line-height:1.35;overflow-wrap:anywhere;letter-spacing:-.02em}
        .kbst .sub{color:var(--dsw-alias-label-secondary);font-size:13px}
        .kbst .actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        .kbst button,.kbst input,.kbst select{font:inherit;color:inherit}
        .kbst button{cursor:pointer}
        .kbst :is(button,input,select):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
        .kbst :disabled{opacity:.55;cursor:default}
        .kbst .action{border-radius:var(--kb-btn-r,999px);border:1px solid var(--dsw-alias-border-l2);background:transparent;display:inline-flex;align-items:center;justify-content:center;min-height:38px;gap:7px;padding:7px 15px;font-weight:600;font-size:13px}
        .kbst .action:hover:not(:disabled),.kbst .item:hover{background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-2))}
        .kbst .action.primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base));border-color:transparent}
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
        .kbst [role=alert]{color:var(--dsw-alias-state-error-primary)}
        .kbst .spread{justify-content:space-between}
        .kbst .projectName{min-width:0;flex:1 1 200px}
        .kbst .monitor{min-width:0;display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
        .kbst .screen{border-radius:14px;background:var(--dsw-alias-bg-layer-2);display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center;overflow:hidden;aspect-ratio:16/9;width:100%;max-height:52vh;min-height:150px}
        .kbst .screen video,.kbst .screen img{width:100%;height:100%;min-height:0;object-fit:contain;display:block}
        .kbst .sound{width:min(90%,420px);text-align:center;display:grid;gap:12px;justify-items:center;color:var(--dsw-alias-brand-primary)}
        .kbst .sound audio{width:100%;min-width:0}
        .kbst .feedback{overflow-wrap:anywhere;max-height:160px;overflow:auto}
        .kbst .load{width:100%;accent-color:var(--dsw-alias-brand-primary)}
        @container (max-width:480px){.kbst>header{flex-wrap:wrap}.kbst .action{min-height:42px}.kbst .field{font-size:16px}.kbst .panel{gap:16px}.kbst .intro{gap:12px}}
        @media (max-width:600px){
          .kbst>.kb6-headrow>.kb6-headcol>.kb6-titlerow:has(>.kb-home){padding-inline-end:88px}
          .kbst>.kb6-headrow>.kb6-headcol>.kb6-titlerow>.kb6-title{flex:0 0 auto}
        }
      `
      // @studio-logic
      function build (React) {
        const { createElement: h, useState, useRef, useEffect } = React
        const icon = (path, size = 17) => h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: path }))
        const film = size => icon('M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9Zm0 0L2 5l18-3 1 4L3 9Zm4-5 3 3m3-4 3 3M10 13l4 2-4 2z', size)
        const action = (label, onClick, primary = false, symbol) => h('button', { type: 'button', className: 'action' + (primary ? ' primary' : ''), onClick }, symbol, label)
        const uploadIcon = () => icon('M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4')
        const audioIcon = size => icon('M3 10v4m4-8v12m5-15v18m5-14v10m4-8v6', size)
        const picker = (ref, pick) => h('input', { type: 'file', hidden: true, multiple: true, ref, accept, onChange: e => {
          const files = Array.from(e.target.files || [])
          e.target.value = ''
          if (files.length) pick(files)
        } })
        function Preview ({ item, src }) {
          const [detail, setDetail] = useState('')
          const [failed, setFailed] = useState(false)
          const dimensions = (w, h) => w && h ? w + ' × ' + h : ''
          const metadata = e => {
            const el = e.currentTarget
            const length = Number.isFinite(el.duration) ? duration(el.duration * 240000) : ''
            setDetail([dimensions(el.videoWidth, el.videoHeight), length].filter(Boolean).join(' · '))
          }
          const props = { src, controls: true, preload: 'metadata', onLoadedMetadata: metadata, onError: () => setFailed(true), 'aria-label': item.name }
          const player = item.kind === 'image'
            ? h('img', { src, alt: item.name, onError: props.onError, onLoad: e => setDetail(dimensions(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)) })
            : item.kind === 'audio' ? h('div', { className: 'sound' }, audioIcon(44), h('audio', props))
              : h('video', { ...props, playsInline: true })
          return h('div', { className: 'monitor' }, h('div', { className: 'screen' }, failed
            ? h('div', { className: 'panel' }, h('p', { className: 'sub', role: 'status' }, kt('Aperçu indisponible. Le fichier reste dans le projet.', 'Preview unavailable. The file is still in the project.')),
              action(kt('Réessayer', 'Try again'), () => { setDetail(''); setFailed(false) })) : player),
          h('strong', { className: 'current', dir: 'auto' }, item.name),
          h('p', { className: 'sub' }, [mediaKind(item.kind), bytes(item.size), detail].filter(Boolean).join(' · ')))
        }

        function Transfer ({ progress, stop }) {
          const [elapsed, setElapsed] = useState(0)
          useEffect(() => {
            const start = Date.now()
            const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000)
            return () => clearInterval(timer)
          }, [])
          return h('div', null, h('div', { className: 'actions spread' },
            h('span', { className: 'current', role: 'status' }, kt('Import ', 'Importing ') + (progress.i + 1) + ' / ' + progress.count + ' · ' + progress.name),
            h('span', { className: 'sub' }, bytes(progress.size) + ' · ' + elapsed + ' s'),
            action(kt('Arrêter', 'Stop'), stop)), h('progress', { className: 'load', 'aria-label': kt('Import en cours', 'Import in progress') }))
        }
        // @studio-components

        function Form ({ project, onDone, onCancel, reload, scope, refreshProjects, files }) {
          const rejected = files.filter(fileError)
          const accepted = files.filter(file => !fileError(file))
          const [name, setName] = useState(project?.title || fileTitle(accepted[0]))
          const [rate, setRate] = useState(2) // 30 images per second
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState(null)
          const [outdated, setOutdated] = useState(false)
          const [refreshed, setRefreshed] = useState(false)
          const pending = useRef(null)
          const last = useRef(null)
          useEffect(() => () => pending.current?.abort(), [])
          const title = name.trim()
          const conflict = outdated || error === 'workspace_changed'
          const canSave = title && title !== project?.title && !busy && !conflict && (!files.length || accepted.length > 0)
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
              if (!controller.signal.aborted) onDone(result, accepted)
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
              !project && h('details', { className: 'sub' }, h('summary', null, kt('Réglage avancé : images par seconde', 'Advanced: frames per second')), h('label', { className: 'rate' }, kt('30 convient à presque toutes les vidéos', '30 suits almost every video'), h('select', { className: 'field', value: rate, disabled: busy, onChange: e => setRate(Number(e.target.value)) },
                rates.map(([num, den], i) => h('option', { key: i, value: i }, rateText({ num, den }))))), h('p', null, kt('Ce choix est fixe une fois le projet créé.', 'You cannot change it after creating the project.')))
            ),
            accepted.length > 0 && h('p', { className: 'current' }, kt('Fichiers à importer à la création : ', 'Files to import on creation: ') + accepted.length + ' · ' + accepted[0].name + (accepted.length > 1 ? '…' : '')),
            rejected.length > 0 && h('div', { className: 'feedback', role: 'alert' }, h('strong', null, kt('Ces fichiers ne seront pas importés :', 'These files will not be imported:')), rejected.map((file, i) => h('p', { key: i }, file.name + ' — ' + message(fileError(file))))),
            refreshed && h('p', { className: 'current', role: 'status' }, kt('Nom actuel : ', 'Current name: '), h('bdi', null, project.title), kt('. Ton brouillon est conservé.', '. Your draft has been kept.')),
            error && h('p', { role: 'alert' }, message(error)),
            h('div', { className: 'actions' },
              conflict ? h('button', { type: 'submit', className: 'action primary', disabled: busy }, busy ? kt('Chargement…', 'Loading…') : kt('Actualiser', 'Refresh'))
                : h('button', { type: 'submit', className: 'action primary', disabled: !canSave }, busy ? kt('Enregistrement…', 'Saving…') : project ? kt('Enregistrer', 'Save') : kt('Créer le projet', 'Create project')),
              h('button', { type: 'button', className: 'action', disabled: busy, onClick: onCancel }, kt('Annuler', 'Cancel'))))
        }

        function Studio ({ toolbar }) {
          const [projects, setProjects] = useState(null)
          const [scope, setScope] = useState(null)
          const [error, setError] = useState(null)
          const [version, setVersion] = useState(0)
          const [selected, setSelected] = useState(null)
          const [editing, setEditing] = useState(false)
          const [query, setQuery] = useState('')
          const [files, setFiles] = useState([])
          const startPicker = useRef(null)
          const restorePicker = useRef(null)
          const restoring = useRef(null)
          const [restoreStatus, setRestoreStatus] = useState('')
          useEffect(() => { setRestoreStatus(''); return () => { restoring.current?.abort(); restoring.current = null } }, [scope])
          async function restore (file) {
            if (!file || restoring.current) return
            const op = new AbortController()
            restoring.current = op
            setRestoreStatus(kt('Restauration en cours…', 'Restoring…'))
            try {
              const saved = await studioRestore(file, scope, op.signal)
              if (!op.signal.aborted) { setRestoreStatus(''); done(saved, []) }
            } catch (e) {
              if (!op.signal.aborted) {
                setRestoreStatus(errorText(e.message) + (e.projectId ? kt(' Une copie partielle figure dans Mes projets.', ' A partial copy is listed under My projects.') : ''))
                if (e.projectId) reload()
              }
            } finally { if (restoring.current === op) restoring.current = null }
          }
          const heading = useRef(null)
          const project = projects?.find(p => p.id === selected)
          const reload = () => { setFiles([]); setEditing(false); setProjects(null); setError(null); setVersion(v => v + 1) }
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
          // The app of the shared screens takes the place of this list once its module is in the base: a click puts it there.
          const [offer, setOffer] = useState(null)
          useEffect(() => {
            let active = true
            Promise.resolve(window.__KB_TABLES__?.modules?.offered('creative')).then(yes => { if (active && yes === true) setOffer({}) }, () => {})
            return () => { active = false }
          }, [])
          const turnOn = async () => {
            setOffer({ busy: true })
            try {
              const r = await window.__KB_TABLES__.modules.add('creative')
              if (!r.ok) return setOffer({ error: r.message })
              setOffer(null)
              await window.__KB_TABLES__.modules.open('creative')
            } catch { setOffer({ error: kt('L’activation n’a pas abouti. Réessaie dans un instant.', 'It could not be turned on. Try again in a moment.') }) }
          }
          const offered = offer && !editing && !selected && h('div', { className: 'panel', 'data-kb': 'studio-offer' },
            h('strong', null, kt('Le nouveau Creative Studio est prêt', 'The new Creative Studio is ready')),
            h('p', { className: 'sub' }, kt('Projets, vidéos, images et sons au même endroit. Tes montages actuels sont gardés.', 'Projects, videos, images and sounds in one place. Your current edits are kept.')),
            offer.error && h('p', { role: 'alert' }, offer.error),
            h('div', null, h('button', { type: 'button', className: 'action primary', disabled: offer.busy === true, onClick: turnOn }, offer.busy ? kt('Activation…', 'Turning on…') : kt('Activer', 'Turn on'))))
          const done = (saved, accepted) => {
            setFiles(accepted)
            setProjects(prev => prev && [saved, ...prev.filter(p => p.id !== saved.id)])
            setEditing(false); setSelected(saved.id); setQuery('')
          }
          const newLabel = kt('Nouveau projet', 'New project')
          const create = action(newLabel, () => setEditing(true), true, icon('M12 5v14M5 12h14'))
          const start = restoring.current ? h('span', { role: 'status' }, restoreStatus) : h('div', { className: 'actions' },
            h('input', { type: 'file', hidden: true, accept: '.json', ref: restorePicker, onChange: e => { const f = e.target.files?.[0]; e.target.value = ''; restore(f) } }),
            action(kt('Importer un projet', 'Import project'), () => restorePicker.current?.click()), picker(startPicker, rows => { setFiles(rows); setEditing(true) }),
            action(kt('Partir de fichiers', 'Start from files'), () => startPicker.current?.click(), false, uploadIcon()), create)
          const home = kt('Mes projets', 'My projects')
          const title = editing ? (project ? kt('Renommer le projet', 'Rename project') : newLabel) : project ? kt('Projet', 'Project') : home
          const back = () => { setSelected(null); reload() }
          const search = kt('Rechercher un projet', 'Search projects')
          let body
          if (error) body = h('div', { className: 'panel' }, h('p', { role: 'alert' }, message(error)), h('div', null, action(kt('Réessayer', 'Try again'), reload)))
          else if (!projects) body = h('p', { role: 'status' }, kt('Chargement des projets…', 'Loading projects…'))
          else if (editing) body = h(Form, { project, files, onDone: done, reload, scope, refreshProjects: setProjects, onCancel: () => { setFiles([]); setEditing(false) } })
          else if (project) return h('section', { className: 'kbst', 'data-kb': 'studio' }, h('style', null, css),
            h(Editor, { key: scope + project.id, id: project.id, scope, initial: files, consumed: () => setFiles([]),
              onBack: back, reload, onRename: current => {
                setProjects(prev => prev.map(p => p.id === current.id ? { ...p, ...current } : p))
                setEditing(true)
              } }))
          else if (!projects.length) body = h('section', { className: 'panel intro' }, h('div', { className: 'art' }, film(32)),
            h('h2', null, kt('Crée ton premier projet vidéo', 'Create your first video project')),
            h('p', { className: 'sub' }, kt('Choisis des vidéos, des sons ou des images, ou commence avec un projet vide.', 'Choose videos, audio or images, or start with an empty project.')), start)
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
            h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-headcol' }, h('div', { className: 'kb6-titlerow' }, typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null, h('h1', { className: 'kb6-title', tabIndex: -1, ref: heading }, title),
              typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-studio' }) : null)),
              typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'studio', title: kt('Studio', 'Studio') }) : null,
              !editing && projects?.length ? start : null), restoreStatus && !restoring.current && h('p', { role: 'alert' }, restoreStatus), offered, body)
        }
        return { Studio, Embedded }
      }

      /* What the Creative Studio app (kybernos-db) uses from its frame of the same origin: the store of the edits and the editor itself. */
      function bridge (React, Embedded) {
        const roots = () => {
          for (const name of ['react-dom/client', 'react-dom']) {
            try { const dom = require(name); if (typeof dom?.createRoot === 'function') return dom } catch { /* not offered */ }
          }
          return null
        }
        return {
          version: 1, message: errorText, url: mediaUrl, download: editorUrl,
          projects: () => request(null),
          create: (scope, title, requestId) => request({ action: 'create', title, fps: { num: 30, den: 1 }, requestId }, undefined, scope),
          state: (id, scope) => editorCall(id, scope),
          job: async (id, scope) => (await editorCall(id, scope, { action: 'status' })).job,
          items: async (id, scope) => (await mediaRequest(id, scope)).items,
          send: async (id, scope, file) => (await mediaRequest(id, scope, undefined, file)).item,
          attach: async (id, scope, from, mediaId) => (await editorCall(id, scope, { action: 'attach', from, mediaId })).item,
          mount (el, props) {
            const root = roots()?.createRoot(el)
            if (!root) return null
            const draw = props => root.render(React.createElement(Embedded, props))
            draw(props)
            return { draw, stop: () => setTimeout(() => root.unmount(), 0) }
          }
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
            const React = require('react'), { Studio: Page, Embedded } = build(React)
            ctx.effect(() => ctx.slots.inject(SLOT, () => ctx.slots.register({ name: SLOT, key: ROW.id }, Page)), 'studio: projects')
            ctx.effect(menu, 'studio: menu')
            ctx.effect(() => {
              const studio = window.__KB_STUDIO__ = bridge(React, Embedded)
              return () => { if (window.__KB_STUDIO__ === studio) delete window.__KB_STUDIO__ }
            }, 'studio: editor for the apps')
          } catch { console.warn('[kybernos-studio] Project page unavailable') }
        },
        __test: { visible, duration, rateText, request, message, mediaRequest, mediaUrl, mergeItem, fileTitle, fileError, bytes, editorCall, placement, studioValidate, editorUrl, studioBackup, studioRestore }
      }
    } catch { return { apply () {} } }
  }
})
