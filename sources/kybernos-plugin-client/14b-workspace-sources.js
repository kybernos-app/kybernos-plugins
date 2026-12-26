    // ── Workspace sources panel
    // A compact navigation when the actual workspace column is narrow, including split view.
    const kbWorkspaceStyles = `
.kbprojectv2-frame{container:kbws / inline-size;display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px clamp(20px,4vw,48px);min-width:0;width:100%}
.kbprojectv2-nav{width:177px;flex:none;position:sticky;top:0;display:grid;gap:6px;max-height:calc(100dvh - 100px);overflow:auto}
.kbprojectv2-nav .kb8-tab{font-size:calc(var(--kb-fs)*14/15);border-radius:calc(var(--dsw-radius-md,12px)*11/12);font-weight:500;gap:10px;text-align:left;min-height:36px;padding:7px 14px;line-height:1.35;overflow-wrap:anywhere}
.kbprojectv2-nav .kb8-tab.on,.kbprojectv2-nav .kb8-tab:hover,.kbprojectv2-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbprojectv2-nav .kb8-tab.on{font-weight:600;border-color:transparent;background:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 12%,var(--dsw-alias-bg-base));color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 55%,var(--dsw-alias-label-primary))}
.kbprojectv2-nav .kbprojectv2-select{display:none}
.kbprojectv2-panel,.kbprojectv2-stack{display:flex;flex-direction:column;gap:18px;min-width:0;flex:1;color:var(--dsw-alias-label-primary)}
.kbprojectv2-panel{--kb-bar-r:calc(var(--dsw-radius-md,12px)*11/12);container:kbpanel / inline-size}.kbprojectv2-stack{gap:24px;flex:auto;font-size:calc(var(--kb-fs)*14/15)}
@container kbpanel (max-width:480px){.kbprojectv2-panel [data-kb=project-memory-text]{flex-basis:100%!important;min-height:32px}.kbprojectv2-panel [data-kb=project-memory-tag-select]{flex:1}.kbprojectv2-panel [data-kb=project-memory-search]{max-width:100%}}
.kbprojectv2-line{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:space-between}
.kbprojectv2-info{flex:1 1 175px;min-width:0;overflow-wrap:anywhere}.kbprojectv2-title{font-size:calc(var(--kb-fs)*22/15);line-height:1.25;font-weight:640;letter-spacing:-.012em}
.kbprojectv2-sub,.kbprojectv2-note,.kbprojectv2-state{font-size:calc(var(--kb-fs)*13/15);line-height:1.5;color:var(--dsw-alias-label-secondary)}.kbprojectv2-sub{margin-top:3px}.kbprojectv2-note{display:flex;align-items:center;gap:8px;margin-top:10px}.kbprojectv2-note svg{flex:none}
.kbprojectv2-group{display:flex;align-items:center;gap:4px;font-weight:680;font-size:calc(var(--kb-fs)*15/15);letter-spacing:-.2px}.kbprojectv2-group small{font-weight:500;margin-left:7px;color:var(--dsw-alias-label-secondary)}
.kbprojectv2-stack .kb8-rows{margin-top:11px}.kbprojectv2-stack .kb8-row{cursor:default;min-height:70px;box-sizing:border-box;gap:13px;text-align:left}.kbprojectv2-stack .kb8-row:last-child{border-bottom:0}
.kbprojectv2-stack .kb8-row .kbprojectv2-info{flex:1 1 0}.kbprojectv2-stack .kb8-row strong{font-weight:650}.kbprojectv2-state{font-size:calc(var(--kb-fs)*12/15);display:inline-flex;align-items:center;gap:6px}
.kbprojectv2-state:before{content:'';width:6px;height:6px;flex:none;background:currentColor;border-radius:50%}.kbprojectv2-state.on:before{background:var(--dsw-alias-success-primary,currentColor)}
.kbprojectv2-ico{height:36px;width:36px;flex:none;display:grid;place-items:center;border-radius:calc(var(--dsw-radius-md,12px)*11/12);color:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 70%,var(--dsw-alias-label-primary));background:color-mix(in srgb,var(--kybernos-accent,var(--dsw-alias-brand-primary)) 12%,var(--dsw-alias-bg-base))}
.kbprojectv2-btn,.kbprojectv2-source-link,.kbprojectv2-field{font:inherit;font-size:calc(var(--kb-fs)*13/15);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:calc(var(--dsw-radius-md,12px)*11/12);min-height:35px;padding:7px 13px;box-sizing:border-box;max-width:100%;min-width:0}
.kbprojectv2-btn,.kbprojectv2-source-link{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:600;cursor:pointer}.kbprojectv2-source-link{background:none;color:var(--dsw-alias-label-secondary);border:0;padding:5px 2px}.kbprojectv2-source-link:hover{text-decoration:underline}
.kbprojectv2-stack .kb8-primary,.kbprojectv2-line .kb8-primary{border-radius:calc(var(--dsw-radius-md,12px)*11/12);min-height:36px;padding:0 15px;gap:8px;background:var(--kybernos-accent,var(--dsw-alias-brand-primary));color:var(--kybernos-on-accent,var(--dsw-alias-label-primary-foreground));font-size:calc(var(--kb-fs)*15/15);font-weight:560}.kbprojectv2-stack button:disabled{opacity:.55;cursor:default}
.kbprojectv2-stack .kb8-search{width:min(100%,182px);box-sizing:border-box;padding:0 10px;height:36px;border-radius:calc(var(--dsw-radius-md,12px)*11/12)}.kbprojectv2-stack .kb8-search input{font-size:calc(var(--kb-fs)*13/15);width:100%;min-width:0}
.kbprojectv2-form{padding:16px;display:grid;gap:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:calc(var(--dsw-radius-md,12px)*4/3);background:var(--dsw-alias-bg-layer-1)}
.kbprojectv2-form label{display:grid;gap:5px;font-weight:600;font-size:calc(var(--kb-fs)*13/15);min-width:0}.kbprojectv2-form .kbprojectv2-field{background:var(--dsw-alias-bg-layer-2);width:100%;font-weight:400}.kbprojectv2-form select option,.kbprojectv2-select option{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
@container kbws (max-width:740px){.kbprojectv2-nav{position:static;width:100%;overflow:visible}.kbprojectv2-nav .kb8-tab{display:none}.kbprojectv2-nav .kbprojectv2-select{display:block;width:100%;height:39px;font-size:calc(var(--kb-fs)*14/15);font-weight:600}.kbprojectv2-panel{flex-basis:100%}}
@container kbpanel (max-width:480px){.kbprojectv2-stack .kb8-row{padding:12px;gap:10px;flex-wrap:wrap}.kbprojectv2-stack .kb8-row .kbprojectv2-info{flex-basis:calc(100% - 58px)}.kbprojectv2-stack .kb8-row .kbprojectv2-state{margin-left:46px}.kbprojectv2-stack .kb8-row button{margin-left:auto}.kbprojectv2-stack .kb8-search{width:100%}.kbprojectv2-stack{gap:20px}.kbprojectv2-title{font-size:calc(var(--kb-fs)*18/15)}.kbprojectv2-stack .kbprojectv2-line>.kbprojectv2-info{flex-basis:100%}}
/* The head of a section is the one of the pages and of the modules: the title, the number, the help, the action in the accent, then a line. */
.kbwsh{flex-wrap:nowrap;padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l1)}.kbwsh .kb8-primary,.kbwsh .kbprojectv2-btn,.kbwsh .kb-bar-search{flex:none}
.kbwsh-t{display:flex;align-items:center;gap:8px}.kbwsh-t .kbprojectv2-title{margin:0;min-width:0}.kbwsh-n{padding:2px 9px;border-radius:calc(var(--dsw-radius-md,12px)*2/3);background:var(--kb-soft);font-size:calc(var(--kb-fs)*14/15);font-weight:560;line-height:1.35;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.kbwsh-i{appearance:none;display:inline-grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:calc(var(--dsw-radius-md,12px)*2/3);background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbwsh-i:hover,.kbwsh-i[aria-expanded=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}.kbwsh-i:focus-visible{outline:2px solid var(--dsw-alias-label-primary);outline-offset:-2px}
.kbprojectv2-panel .kb-bar-search:focus-within{width:min(245px,45cqw)}
.kbwsh-edit{appearance:none;display:block;box-sizing:border-box;width:100%;margin:0 -8px;padding:2px 7px;border:1px solid transparent;border-radius:calc(var(--dsw-radius-md,12px)*2/3);background:none;color:inherit;font:inherit;letter-spacing:inherit;resize:none;overflow:hidden;text-overflow:ellipsis;outline:none}
textarea.kbwsh-edit{font-family:inherit;font-size:calc(var(--kb-fs)*14/15);line-height:1.5;color:var(--dsw-alias-label-secondary)}.kbwsh-edit::placeholder{color:var(--dsw-alias-label-tertiary)}
.kbwsh-edit:hover{background:var(--dsw-alias-bg-layer-2)}.kbwsh-edit:focus{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l3,var(--dsw-alias-label-secondary))}
.kbprojectv2-panel>.kb6-pager{margin-top:0}
@container kbpanel (max-width:480px){.kbwsh{flex-wrap:wrap}.kbwsh .kb-bar-search{width:120px}}
`
    const KbWorkspaceTabs = ({ tabs, tab, chooseTab, icon }) => {
      const label = t => t === 'Threads' ? kbe('Threads', 'Fils') : t === 'Deliverables' ? kbt('menu.deliverables') : t === kbt('kbui.details') ? kbe('Context', 'Contexte') : t
      const title = kbe('Workspace sections', 'Rubriques de l’espace')
      return h('nav', { className: 'kbprojectv2-nav', 'aria-label': title },
        h('select', { className: 'kbprojectv2-field kbprojectv2-select', 'aria-label': title, 'data-kb': 'project-section', value: tab, onChange: e => chooseTab(e.target.value) }, tabs.map(t => h('option', { key: t, value: t }, label(t)))),
        tabs.map(t => h('button', { type: 'button', key: t, className: 'kb8-tab' + (tab === t ? ' on' : ''), 'aria-current': tab === t ? 'page' : undefined, 'data-kb': 'project-tab-' + t.toLowerCase(), onClick: () => chooseTab(t) }, h(KbDynIcon, { name: icon(t), size: 15 }), label(t))))
    }
    const kbWsAction = (key, text, click, cls, icon, disabled) => h('button', { type: 'button', className: cls || 'kbprojectv2-btn', 'data-kb': 'ws-' + key, onClick: click, disabled: !!disabled }, icon ? h(KbDynIcon, { name: icon, size: 15 }) : null, text)
    // What a page explains stays behind its (i): one line of title, then the list (owner, 2026-12-25).
    const KbWsInfo = ({ about, text }) => h(KbHoverCard, { className: 'kbwsh-i', dataKb: 'ws-help', label: kbe('About ', 'À propos de ') + about, card: () => h('p', { style: { margin: 0 } }, text) }, Icon('info', 15))
    const kbWsTitle = (title, help, count) => h('div', { className: 'kbprojectv2-info kbwsh-t' }, h('h2', { className: 'kbprojectv2-title' }, title), typeof count === 'number' && count > 0 ? h('span', { className: 'kbwsh-n' }, String(count)) : null, help ? h(KbWsInfo, { about: title, text: help }) : null)
    // The small search of the Workspaces page: it grows while it is used.
    const kbWsSearch = (value, onChange, label, dataKb) => h('label', { className: 'kb-bar-search' }, Icon('search', 15), h('input', { type: 'search', value, 'data-kb': dataKb, 'aria-label': label, placeholder: kbt('tb.search.toggle') + '…', onChange: (e) => onChange(e.target.value) }))
    /** The one line on top of a section: title, count, (i), search, then its action. `search` = { value, onChange, label, dataKb }. */
    const kbWsHead = (o) => h('div', { className: 'kbprojectv2-line kbwsh', 'data-kb': 'ws-head' }, kbWsTitle(o.title, o.help, o.count), o.search ? kbWsSearch(o.search.value, o.search.onChange, o.search.label, o.search.dataKb) : null, o.action || null)
    /** The name and the description of the workspace, written where they are read. Enter leaves the field, Escape puts back what was there. */
    const KbWsIdentity = ({ name, desc, onName, onDesc }) => {
      const before = React.useRef('')
      const area = React.useRef(null)
      React.useLayoutEffect(() => {
        const el = area.current
        if (el === null) return undefined
        const fit = () => { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px' }
        fit()
        window.addEventListener('resize', fit)
        return () => window.removeEventListener('resize', fit)
      }, [desc])
      const field = (value, change, needed) => ({
        value, onChange: (e) => change(e.target.value), onFocus: () => { before.current = value },
        onBlur: () => { if (needed && value.trim() === '' && before.current !== '') change(before.current) },
        onKeyDown: (e) => {
          if (e.nativeEvent && e.nativeEvent.isComposing) return
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
          else if (e.key === 'Escape') { e.stopPropagation(); if (value !== before.current) change(before.current); e.currentTarget.blur() }
        },
      })
      return h(React.Fragment, null,
        h('h1', { className: 'kb8-h1 kb8-hd-h1' }, h('input', { ...field(name, onName, true), className: 'kbwsh-edit', maxLength: 80, 'data-kb': 'project-name', 'aria-label': kbt('kbui.col.name') })),
        h('textarea', { ...field(desc, (v) => onDesc(v.replace(/\s*\n\s*/g, ' ')), false), ref: area, rows: 1, maxLength: 280, className: 'kb8-sub kbwsh-edit', 'data-kb': 'project-description', 'aria-label': kbt('ui.description'), placeholder: kbt('ui.description.ph') }))
    }
    const KbWorkspaceSources = ({ ws, connsReal, openApps, startChatHere }) => {
      const [data, setData] = React.useState(null)
      const [error, setError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [draft, setDraft] = React.useState(null)
      const [search, setSearch] = React.useState('')
      const [reload, setReload] = React.useState(0)
      const wid = ws.workspaceId
      const url = kbApiBase() + '/workspace-sources'
      const retry = () => { setError(''); setDraft(null); setReload(x => x + 1) }
      React.useEffect(() => {
        const ctl = new AbortController()
        fetch(url + '?workspaceId=' + encodeURIComponent(wid), { signal: ctl.signal, cache: 'no-store' }).then(r => r.json()).then(j => {
          if (!ctl.signal.aborted) { if (j.ok) setData(j); else setError('read') }
        }).catch(() => { if (!ctl.signal.aborted) setError('read') })
        return () => ctl.abort()
      }, [wid, reload])
      const save = async change => {
        if (busy || !data) return
        setBusy(true); setError('')
        try {
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...change, workspaceId: wid, rev: data.rev }) })
          const j = await r.json()
          if (!j.ok) { setError(j.error || 'write'); return }
          setData(j); setDraft(null); setSearch('')
        } catch { setError('write') } finally { setBusy(false) }
      }
      const kinds = { app: kbe('App', 'Appli'), api: 'API', mcp: 'MCP', 'web-stream': kbe('Web stream', 'Flux web'), 'audio-stream': kbe('Audio stream · metadata only', 'Flux audio · métadonnées uniquement'), mqtt: 'MQTT', webhook: 'Webhook' }
      const icons = { app: 'blocks', api: 'braces', mcp: 'plug', 'web-stream': 'globe', 'audio-stream': 'audio-lines', mqtt: 'radio', webhook: 'webhook' }
      const connected = c => c.kind !== 'app' || (connsReal && !connsReal.stale && !connsReal.offline && (connsReal.connections || []).some(a => a.toolkit === c.name && (a.accounts || []).some(b => ['active', 'connected'].includes(String(b.status || a.status).toLowerCase()))))
      const rows = data ? data.rows : []
      const choices = data ? data.choices.filter(c => connected(c) && !rows.some(r => r.ref === c.ref)) : []
      const selected = choices.find(c => draft && c.ref === draft.ref) || (draft && !draft.id && choices[0])
      const describe = c => c.name + ' · ' + kinds[c.kind]
      const row = (key, icon, name, sub, actions) => h('div', { key, className: 'kb8-row' }, h('span', { className: 'kbprojectv2-ico' }, h(KbDynIcon, { name: icon, size: 18 })), h('div', { className: 'kbprojectv2-info' }, h('strong', null, name), h('div', { className: 'kbprojectv2-sub' }, sub)), actions)
      const device = (icon, name, sub) => row(icon, icon, name, sub)
      const manage = kbWsAction('manage-apps', kbe('Manage connections in Apps', 'Gérer les connexions dans Apps'), openApps, 'kbprojectv2-source-link', 'arrow-up-right')
      const filtered = rows.filter(r => (r.name + ' ' + r.ref.split(':')[0]).toLowerCase().includes(search.trim().toLowerCase()))
      const form = !draft ? null : h('form', { className: 'kbprojectv2-form', 'data-kb': 'source-form', onSubmit: e => {
        e.preventDefault()
        if (draft.remove) return
        if (draft.id) save({ action: 'edit', id: draft.id, name: draft.name, enabled: draft.enabled })
        else if (selected) save({ action: 'add', name: draft.name, ref: selected.ref, revision: selected.revision })
      } },
        h('div', { className: 'kbprojectv2-line' }, h('strong', null, draft.id ? kbe('Edit source', 'Modifier la source') : kbe('Add a source', 'Ajouter une source')), kbWsAction('cancel', kbe('Cancel', 'Annuler'), () => { setDraft(null); setError('') }, 'kbprojectv2-source-link', null, busy)),
        draft.id ? null : choices.length ? h('label', null, kbe('Connection', 'Connexion'), h('select', { className: 'kbprojectv2-field', 'data-kb': 'source-connection', value: draft.ref, onChange: e => { const c = choices.find(a => a.ref === e.target.value); setDraft({ ref: c.ref, name: c.name }) } }, choices.map(c => h('option', { key: c.ref, value: c.ref }, describe(c))))) : h('div', { className: 'kbprojectv2-sub' }, kbe('No unused connection. Select a connected app in this workspace’s Apps tab, or add an API, MCP, web or audio stream, MQTT or webhook in Apps.', 'Aucune connexion disponible. Sélectionne une appli connectée dans l’onglet Apps de cet espace, ou ajoute une API, un MCP, un flux web ou audio, MQTT ou un webhook dans Apps.')),
        draft.id || selected ? h(React.Fragment, null,
          h('label', null, kbe('Source name', 'Nom de la source'), h('input', { className: 'kbprojectv2-field', 'data-kb': 'source-name', value: draft.name, required: true, maxLength: 72, onChange: e => setDraft({ ...draft, name: e.target.value }) })),
          draft.id ? null : h('div', { className: 'kbprojectv2-sub' }, kbe('Added paused. Enable it when you want Kaby to use it on request.', 'Ajout en pause. Active la source pour que Kaby puisse la consulter à la demande.')),
          draft.remove ? h('div', { className: 'kbprojectv2-line' }, kbe('Unlink from this workspace? The connection stays in Apps.', 'Retirer de cet espace ? La connexion reste dans Apps.'), kbWsAction('confirm-remove', kbe('Unlink', 'Retirer'), () => save({ action: 'remove', id: draft.id }), null, null, busy)) : h('div', { className: 'kbprojectv2-line' },
            draft.id ? kbWsAction('remove-source', kbe('Unlink source', 'Retirer la source'), () => setDraft({ ...draft, remove: true }), 'kbprojectv2-source-link', 'unlink', busy) : manage,
            h('button', { className: 'kb8-primary', 'data-kb': 'save-source', type: 'submit', disabled: busy || !draft.name.trim() }, draft.id ? kbe('Save', 'Enregistrer') : kbe('Add source', 'Ajouter la source')))) : manage)
      const sourceRow = r => {
        const c = data.choices.find(a => a.ref === r.ref)
        const available = r.available && c && connected(c)
        const detail = c ? describe(c) : kinds[r.ref.split(':')[0]]
        const state = !available ? kbe('Unavailable', 'Indisponible') : r.enabled ? kbe('Enabled', 'Activée') : kbe('Paused', 'En pause')
        const toggle = () => save({ action: 'edit', id: r.id, name: r.name, enabled: !r.enabled })
        return row(r.id, icons[r.ref.split(':')[0]], r.name, detail,
          h(React.Fragment, null, h('span', { className: 'kbprojectv2-state' + (available && r.enabled ? ' on' : '') }, state),
            available ? kbWsAction('toggle-source', r.enabled ? kbe('Pause', 'Suspendre') : kbe('Enable', 'Activer'), toggle, null, null, busy || !!draft) : null,
            kbWsAction('edit-source', kbe('Edit', 'Modifier'), () => { setDraft(r); setError('') }, 'kbprojectv2-source-link', 'pencil', busy || !!draft)))
      }
      return h('section', { className: 'kbprojectv2-stack', 'data-kb': 'project-sources' },
        h('div', { className: 'kbprojectv2-line kbwsh' }, kbWsTitle('Sources', kbe('What Kaby can read in this workspace.', 'Ce que Kaby peut consulter dans cet espace.')),
          kbWsAction('add-source', kbe('Add source', 'Ajouter une source'), () => { const c = choices[0]; setDraft({ ref: c ? c.ref : '', name: c ? c.name : '' }); setError('') }, 'kb8-primary', 'plus', !data || busy || !!draft)),
        error ? h('div', { className: 'kbprojectv2-line', role: 'alert' }, error === 'duplicate' ? kbe('This source or name is already in use.', 'Cette source ou ce nom existe déjà.') : error === 'changed' ? kbe('Sources changed. Reload before editing.', 'Les sources ont changé. Actualise avant de modifier.') : kbe('Cannot load or save sources.', 'Impossible de charger ou d’enregistrer les sources.'), kbWsAction('retry', kbe('Reload', 'Actualiser'), retry)) : null,
        form,
        h('div', null, h('div', { className: 'kbprojectv2-line' }, h('div', { className: 'kbprojectv2-group' }, kbe('On your devices', 'Sur tes appareils'), h(KbWsInfo, { about: kbe('devices', 'tes appareils'), text: kbe('No setup here. Kaby asks for your approval in the thread before each capture.', 'Rien à configurer ici. Kaby te demande ton accord dans le fil avant chaque capture.') })), kbWsAction('source-chat', kbe('New thread', 'Nouveau fil'), startChatHere, 'kbprojectv2-source-link', 'message-square')),
          h('div', { className: 'kb8-rows' },
            device('monitor', kbe('Computer', 'Ordinateur'), kbe('One screenshot of a tab, a window or the entire screen', 'Une capture d’un onglet, d’une fenêtre ou de l’écran entier')),
            device('smartphone', kbe('Phone or tablet', 'Téléphone ou tablette'), kbe('One screenshot of the selected Android device over USB', 'Une capture de l’appareil Android sélectionné en USB')),
            device('mic', kbe('Microphone', 'Microphone'), kbe('A short audio clip from your microphone', 'Un court extrait audio du microphone')))),
        h('div', null, h('div', { className: 'kbprojectv2-line' }, h('div', { className: 'kbprojectv2-group' }, kbe('From Apps', 'Depuis Apps'), data ? h('small', null, rows.length) : null, h(KbWsInfo, { about: kbe('sources', 'les sources'), text: kbe('Enabled does not mean listening. Kaby reads on request. Webhooks keep only the latest event in memory until paused or restarted. App, API and MCP permissions stay unchanged.', 'Activée ne signifie pas en écoute. Kaby lit à la demande. Les webhooks gardent le dernier événement en mémoire jusqu’à la pause ou au redémarrage. Les droits Apps, API et MCP restent inchangés.') })),
          rows.length ? kbWsSearch(search, setSearch, kbe('Search sources', 'Rechercher une source')) : null),
          h('div', { className: 'kb8-rows' }, filtered.length ? filtered.map(sourceRow) : h('div', { className: 'kb8-row kbprojectv2-sub' }, !data ? (error ? '—' : kbt('kbui.loading')) : rows.length ? kbe('No matching sources.', 'Aucune source trouvée.') : kbe('No sources linked to this workspace yet.', 'Aucune source associée à cet espace pour le moment.'))),
          h('div', { className: 'kbprojectv2-note' }, manage)))
    }
