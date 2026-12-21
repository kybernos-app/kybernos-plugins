    // ── Workspace sources panel
    // A compact navigation when the actual workspace column is narrow, including split view.
    const kbWorkspaceStyles = `
.kbprojectv2-frame{container:kbws / inline-size;display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px clamp(20px,4vw,48px);min-width:0;width:100%}
.kbprojectv2-nav{width:177px;flex:none;position:sticky;top:0;display:grid;gap:6px;max-height:calc(100dvh - 100px);overflow:auto}
.kbprojectv2-nav .kb8-tab{border-radius:13px;font-weight:500;gap:10px;text-align:left;min-height:36px;padding:7px 14px;line-height:1.35;overflow-wrap:anywhere}
.kbprojectv2-nav .kb8-tab.on,.kbprojectv2-nav .kb8-tab:hover,.kbprojectv2-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.kbprojectv2-nav .kb8-tab.on{font-weight:650;border-color:var(--dsw-alias-label-primary)}
.kbprojectv2-nav .kbprojectv2-select{display:none}
.kbprojectv2-panel,.kbprojectv2-stack{display:flex;flex-direction:column;gap:18px;min-width:0;flex:1;color:var(--dsw-alias-label-primary)}
.kbprojectv2-panel{container:kbpanel / inline-size}.kbprojectv2-stack{gap:24px;flex:auto;font-size:14px}
@container kbpanel (max-width:480px){.kbprojectv2-panel [data-kb=project-memory-text]{flex-basis:100%!important;min-height:32px}.kbprojectv2-panel [data-kb=project-memory-tag-select]{flex:1}.kbprojectv2-panel [data-kb=project-memory-search]{max-width:100%}}
.kbprojectv2-line{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;justify-content:space-between}
.kbprojectv2-info{flex:1 1 175px;min-width:0;overflow-wrap:anywhere}.kbprojectv2-title{font-size:20px;line-height:1.35;font-weight:700;letter-spacing:-.4px}
.kbprojectv2-sub,.kbprojectv2-note,.kbprojectv2-state{font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary)}.kbprojectv2-sub{margin-top:3px}.kbprojectv2-note{display:flex;align-items:center;gap:8px;margin-top:10px}.kbprojectv2-note svg{flex:none}
.kbprojectv2-group{font-weight:680;font-size:15px;letter-spacing:-.2px}.kbprojectv2-group small{font-weight:500;margin-left:7px;color:var(--dsw-alias-label-secondary)}
.kbprojectv2-stack .kb8-rows{margin-top:11px}.kbprojectv2-stack .kb8-row{cursor:default;min-height:70px;box-sizing:border-box;gap:13px;text-align:left}.kbprojectv2-stack .kb8-row:last-child{border-bottom:0}
.kbprojectv2-stack .kb8-row .kbprojectv2-info{flex:1 1 0}.kbprojectv2-stack .kb8-row strong{font-weight:650}.kbprojectv2-state{font-size:12px;display:inline-flex;align-items:center;gap:6px}
.kbprojectv2-state:before{content:'';width:6px;height:6px;flex:none;background:currentColor;border-radius:50%}.kbprojectv2-state.on:before{background:var(--dsw-alias-success-primary,currentColor)}
.kbprojectv2-ico{height:36px;width:36px;flex:none;display:grid;place-items:center;border-radius:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.kbprojectv2-btn,.kbprojectv2-source-link,.kbprojectv2-field{font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:11px;min-height:35px;padding:7px 13px;box-sizing:border-box;max-width:100%;min-width:0}
.kbprojectv2-btn,.kbprojectv2-source-link{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:600;cursor:pointer}.kbprojectv2-source-link{background:none;color:var(--dsw-alias-label-secondary);border:0;padding:5px 2px}.kbprojectv2-source-link:hover{text-decoration:underline}
.kbprojectv2-stack .kb8-primary,.kbprojectv2-line .kb8-primary{border-radius:11px;min-height:36px;padding:8px 15px;font-size:13px}.kbprojectv2-stack button:disabled{opacity:.55;cursor:default}
.kbprojectv2-stack .kb8-search{width:min(100%,182px);box-sizing:border-box;padding:0 10px;height:36px;border-radius:11px}.kbprojectv2-stack .kb8-search input{font-size:13px;width:100%;min-width:0}
.kbprojectv2-form{padding:16px;display:grid;gap:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-layer-1)}
.kbprojectv2-form label{display:grid;gap:5px;font-weight:600;font-size:13px;min-width:0}.kbprojectv2-form .kbprojectv2-field{background:var(--dsw-alias-bg-layer-2);width:100%;font-weight:400}.kbprojectv2-form select option,.kbprojectv2-select option{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
@container kbws (max-width:740px){.kbprojectv2-nav{position:static;width:100%;overflow:visible}.kbprojectv2-nav .kb8-tab{display:none}.kbprojectv2-nav .kbprojectv2-select{display:block;width:100%;height:39px;font-size:14px;font-weight:600}.kbprojectv2-panel{flex-basis:100%}}
@container kbpanel (max-width:480px){.kbprojectv2-stack .kb8-row{padding:12px;gap:10px;flex-wrap:wrap}.kbprojectv2-stack .kb8-row .kbprojectv2-info{flex-basis:calc(100% - 58px)}.kbprojectv2-stack .kb8-row .kbprojectv2-state{margin-left:46px}.kbprojectv2-stack .kb8-row button{margin-left:auto}.kbprojectv2-stack .kb8-search{width:100%}.kbprojectv2-stack{gap:20px}.kbprojectv2-title{font-size:18px}.kbprojectv2-stack .kbprojectv2-line>.kbprojectv2-info{flex-basis:100%}}
`
    const KbWorkspaceTabs = ({ tabs, tab, chooseTab, icon }) => {
      const label = t => t === 'Deliverables' ? kbt('menu.deliverables') : t
      const title = kbe('Workspace sections', 'Rubriques de l’espace')
      return h('nav', { className: 'kbprojectv2-nav', 'aria-label': title },
        h('select', { className: 'kbprojectv2-field kbprojectv2-select', 'aria-label': title, 'data-kb': 'project-section', value: tab, onChange: e => chooseTab(e.target.value) }, tabs.map(t => h('option', { key: t, value: t }, label(t)))),
        tabs.map(t => h('button', { type: 'button', key: t, className: 'kb8-tab' + (tab === t ? ' on' : ''), 'aria-current': tab === t ? 'page' : undefined, 'data-kb': 'project-tab-' + t.toLowerCase(), onClick: () => chooseTab(t) }, h(KbDynIcon, { name: icon(t), size: 15 }), label(t))))
    }
    const kbWsAction = (key, text, click, cls, icon, disabled) => h('button', { type: 'button', className: cls || 'kbprojectv2-btn', 'data-kb': 'ws-' + key, onClick: click, disabled: !!disabled }, icon ? h(KbDynIcon, { name: icon, size: 15 }) : null, text)
    const kbWsTitle = (title, sub) => h('div', { className: 'kbprojectv2-info' }, h('div', { className: 'kbprojectv2-title' }, title), h('div', { className: 'kbprojectv2-sub' }, sub))
    const KbWorkspaceApps = ({ openApps, sources }) => h('div', { className: 'kbprojectv2-line' },
      kbWsTitle(kbt('kbui.connecteurs'), kbe('Connect once, then choose which inputs this workspace can use.', 'Connecte tes services, puis choisis les sources de cet espace.')),
      kbWsAction('to-sources', 'Sources', sources), kbWsAction('add-connection', kbe('Manage connections', 'Gérer les connexions'), openApps, 'kb8-primary', 'blocks'))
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
        h('div', { className: 'kbprojectv2-line' }, kbWsTitle('Sources', kbe('What Kaby can read in this workspace.', 'Ce que Kaby peut consulter dans cet espace.')),
          kbWsAction('add-source', kbe('Add source', 'Ajouter une source'), () => { const c = choices[0]; setDraft({ ref: c ? c.ref : '', name: c ? c.name : '' }); setError('') }, 'kb8-primary', 'plus', !data || busy || !!draft)),
        error ? h('div', { className: 'kbprojectv2-line', role: 'alert' }, error === 'duplicate' ? kbe('This source or name is already in use.', 'Cette source ou ce nom existe déjà.') : error === 'changed' ? kbe('Sources changed. Reload before editing.', 'Les sources ont changé. Actualise avant de modifier.') : kbe('Cannot load or save sources.', 'Impossible de charger ou d’enregistrer les sources.'), kbWsAction('retry', kbe('Reload', 'Actualiser'), retry)) : null,
        form,
        h('div', null, h('div', { className: 'kbprojectv2-line' }, h('div', { className: 'kbprojectv2-group' }, kbe('On your devices', 'Sur tes appareils')), kbWsAction('source-chat', kbe('New thread', 'Nouveau fil'), startChatHere, 'kbprojectv2-source-link', 'message-square')),
          h('div', { className: 'kb8-rows' },
            device('monitor', kbe('Computer', 'Ordinateur'), kbe('One screenshot of a tab, a window or the entire screen', 'Une capture d’un onglet, d’une fenêtre ou de l’écran entier')),
            device('smartphone', kbe('Phone or tablet', 'Téléphone ou tablette'), kbe('One screenshot of the selected Android device over USB', 'Une capture de l’appareil Android sélectionné en USB')),
            device('mic', kbe('Microphone', 'Microphone'), kbe('A short audio clip from your microphone', 'Un court extrait audio du microphone'))),
          h('div', { className: 'kbprojectv2-note' }, Icon('lock', 15), kbe('No setup here. Kaby asks for your approval in the thread before each capture.', 'Rien à configurer ici. Kaby te demande ton accord dans le fil avant chaque capture.'))),
        h('div', null, h('div', { className: 'kbprojectv2-line' }, h('div', { className: 'kbprojectv2-group' }, kbe('From Apps', 'Depuis Apps'), data ? h('small', null, rows.length) : null),
          rows.length ? h('div', { className: 'kb8-search' }, Icon('search', 15), h('input', { type: 'search', 'aria-label': kbe('Search sources', 'Rechercher une source'), placeholder: kbe('Search sources', 'Rechercher une source'), value: search, onChange: e => setSearch(e.target.value) })) : null),
          h('div', { className: 'kb8-rows' }, filtered.length ? filtered.map(sourceRow) : h('div', { className: 'kb8-row kbprojectv2-sub' }, !data ? (error ? '—' : kbt('kbui.loading')) : rows.length ? kbe('No matching sources.', 'Aucune source trouvée.') : kbe('No sources linked to this workspace yet.', 'Aucune source associée à cet espace pour le moment.'))),
          h('div', { className: 'kbprojectv2-note' }, manage),
          rows.length ? h('div', { className: 'kbprojectv2-sub' }, kbe('Enabled does not mean listening. Kaby reads on request. Webhooks keep only the latest event in memory until paused or restarted. App, API and MCP permissions stay unchanged.', 'Activée ne signifie pas en écoute. Kaby lit à la demande. Les webhooks gardent le dernier événement en mémoire jusqu’à la pause ou au redémarrage. Les droits Apps, API et MCP restent inchangés.')) : null))
    }
