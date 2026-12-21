    // ── Workspace memory panel
    // Notes saved for ONE workspace (host: workspace-memory.mjs, route /kybernos/workspace-memory). A note is only added by the
    // person; nothing here learns from chats, edits or deletes a saved note, or reads the account memory. Only the notes of the
    // workspace shown are ever loaded, and the host refuses an unknown workspace.
    const KbWorkspaceMemory = (p) => {
      const ws = p.ws
      const url = kbApiBase() + '/workspace-memory'
      const name = (ws !== null && ws !== undefined && typeof ws.title === 'string' && ws.title.trim() !== '') ? ws.title.trim() : kbe('this workspace', 'cet espace')
      const pair = React.useState({ loading: true, notes: [], useInChats: true, max: 240, error: null })
      const st = pair[0]
      const setSt = pair[1]
      const viewPair = React.useState('settings')
      const view = viewPair[0]
      const setView = viewPair[1]
      const tickPair = React.useState(0)
      const tick = tickPair[0]
      const setTick = tickPair[1]
      const qPair = React.useState('')
      const q = qPair[0]
      const setQ = qPair[1]
      const tagPair = React.useState('')
      const tag = tagPair[0]
      const setTag = tagPair[1]
      const draftPair = React.useState('')
      const draft = draftPair[0]
      const setDraft = draftPair[1]
      const draftTagPair = React.useState('')
      const draftTag = draftTagPair[0]
      const setDraftTag = draftTagPair[1]
      const busyPair = React.useState(null)
      const busy = busyPair[0]
      const setBusy = busyPair[1]
      const errPair = React.useState(null)
      const err = errPair[0]
      const setErr = errPair[1]
      const openPair = React.useState(null)
      const openId = openPair[0]
      const setOpenId = openPair[1]

      React.useEffect(() => {
        let dead = false
        setSt((x) => Object.assign({}, x, { loading: true, error: null }))
        setView('settings'); setQ(''); setTag(''); setDraft(''); setDraftTag(''); setErr(null); setOpenId(null)
        fetch(url + '?workspaceId=' + encodeURIComponent(ws.workspaceId), { cache: 'no-store' }).then((r) => r.json()).then((j) => {
          if (dead === true) return
          if (j !== null && j !== undefined && j.ok === true && Array.isArray(j.notes) === true) {
            setSt({ loading: false, notes: j.notes, useInChats: j.useInChats !== false, max: (typeof j.max === 'number' && j.max > 0) ? j.max : 240, error: null })
          } else {
            setSt({ loading: false, notes: [], useInChats: true, max: 240, error: 'load' })
          }
        }).catch(() => { if (dead === false) setSt({ loading: false, notes: [], useInChats: true, max: 240, error: 'load' }) })
        return () => { dead = true }
      }, [ws.workspaceId, tick])

      const errText = (code) => {
        if (code === 'too-long') return kbe('This note is too long (' + String(st.max) + ' characters at most).', 'Cette note est trop longue (' + String(st.max) + ' caractères au plus).')
        if (code === 'too-many') return kbe('This workspace already holds the maximum number of notes.', 'Cet espace contient déjà le nombre maximal de notes.')
        if (code === 'empty-text' || code === 'bad-text') return kbe('Write a note first.', 'Écris d’abord une note.')
        if (code === 'bad-tag') return kbe('This tag is not available.', 'Ce tag n’est pas disponible.')
        if (code === 'unknown-workspace') return kbe('This workspace is no longer known on this computer.', 'Cet espace n’est plus connu sur cet ordinateur.')
        if (code === 'pref') return kbe('The setting could not be saved. It was not changed.', 'Le réglage n’a pas pu être enregistré. Il n’a pas été modifié.')
        return kbe('The note could not be saved. Nothing was changed.', 'La note n’a pas pu être enregistrée. Rien n’a été modifié.')
      }

      const flipPref = () => {
        if (busy !== null || st.loading === true || st.error !== null) return
        const next = st.useInChats !== true
        setBusy('pref'); setErr(null)
        fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: ws.workspaceId, op: 'prefs', useInChats: next }) })
          .then((r) => r.json()).then((j) => {
            if (j !== null && j !== undefined && j.ok === true) setSt((x) => Object.assign({}, x, { useInChats: j.useInChats !== false }))
            else setErr('pref')
            setBusy(null)
          }).catch(() => { setBusy(null); setErr('pref') })
      }

      const addNote = (ev) => {
        if (ev !== null && ev !== undefined && typeof ev.preventDefault === 'function') ev.preventDefault()
        const text = draft.trim()
        if (text === '' || busy !== null) return
        setBusy('add'); setErr(null)
        fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspaceId: ws.workspaceId, text: text, tag: draftTag }) })
          .then((r) => r.json()).then((j) => {
            if (j !== null && j !== undefined && j.ok === true && j.note !== null && j.note !== undefined && typeof j.note.id === 'string') {
              const note = j.note
              setSt((x) => Object.assign({}, x, { notes: [note].concat(x.notes.filter((n) => n !== null && n !== undefined && n.id !== note.id)) }))
              setDraft(''); setDraftTag(''); setQ(''); setTag(''); setOpenId(null); setErr(null)
            } else setErr(j !== null && j !== undefined && typeof j.error === 'string' ? j.error : 'add')
            setBusy(null)
          }).catch(() => { setBusy(null); setErr('add') })
      }

      const nq = q.trim().toLowerCase()
      const shown = st.notes.filter((n) => {
        if (n === null || n === undefined || typeof n.text !== 'string') return false
        const nt = typeof n.tag === 'string' ? n.tag : ''
        if (tag !== '' && nt !== tag) return false
        if (nq === '') return true
        return (n.text + ' #' + nt).toLowerCase().indexOf(nq) >= 0
      })

      const card = { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '16px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '11px' }
      const row = { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }
      const sub = { fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary)' }
      const errStyle = { fontSize: '12.5px', color: 'var(--dsw-alias-state-error-primary)' }
      const tagName = (t) => (t === 'routing' ? '#routing' : (t === 'privacy' ? '#privacy' : ''))
      const tagWhy = (t) => t === 'privacy'
        ? kbe('#privacy · Restricts where data can be processed.', '#privacy · Restreint où les données peuvent être traitées.')
        : (t === 'routing'
          ? kbe('#routing · A preference among eligible models, not permission to bypass privacy rules.', '#routing · Une préférence entre modèles éligibles, pas une permission de contourner les règles de confidentialité.')
          : kbe('Workspace context only. Not a routing rule.', 'Contexte de l’espace uniquement. Pas une règle de routage.'))
      const whenText = (at) => {
        try {
          if (typeof at !== 'number' || Number.isFinite(at) !== true || at <= 0) return ''
          return new Date(at).toLocaleDateString(typeof kbLocaleTag === 'function' ? kbLocaleTag() : undefined, { year: 'numeric', month: 'short', day: 'numeric' })
        } catch (e) { return '' }
      }

      const settingsView = () => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' }, 'data-kb': 'project-memory' },
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('h2', { style: { fontSize: '20px', fontWeight: 600, margin: 0, lineHeight: '26px' } }, kbe('Memory', 'Mémoire')),
          h('span', { className: 'kb8-sub' }, kbe('These settings apply to « ' + name + ' » only.', 'Ces réglages s’appliquent à « ' + name + ' » uniquement.'))),
        h('div', { style: card },
          h('div', { style: row },
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1 1 200px' } },
              h('span', { style: { fontSize: '14px' } }, kbe('Use memory in chats', 'Utiliser la mémoire dans les conversations')),
              h('span', { className: 'kb8-sub' }, kbe('Let Kaby use the saved notes of this workspace in its chats here.', 'Laisse Kaby utiliser les notes enregistrées de cet espace dans ses conversations ici.'))),
            h('button', { type: 'button', role: 'switch', 'aria-checked': st.useInChats === true ? 'true' : 'false', 'aria-label': kbe('Use memory in chats', 'Utiliser la mémoire dans les conversations'), 'data-kb': 'project-memory-use', disabled: st.loading === true || st.error !== null || busy !== null, onClick: flipPref, style: { position: 'relative', flex: 'none', width: '40px', height: '22px', padding: 0, borderRadius: '11px', border: '1px solid var(--dsw-alias-border-l1)', background: st.useInChats === true ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-bg-layer-2)', cursor: (st.loading === true || st.error !== null || busy !== null) ? 'default' : 'pointer', opacity: (st.loading === true || st.error !== null) ? 0.5 : 1 } },
              h('span', { style: { position: 'absolute', top: '2px', left: st.useInChats === true ? '20px' : '2px', width: '16px', height: '16px', borderRadius: '50%', background: st.useInChats === true ? 'var(--dsw-alias-label-primary-foreground)' : 'var(--dsw-alias-label-secondary)' } }))),
          (err === 'pref' ? h('span', { role: 'alert', style: errStyle }, errText('pref')) : null)),
        h('div', { style: card },
          h('div', { style: row },
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1 1 200px' } },
              h('span', { style: { fontSize: '14px' } }, kbe('Workspace memory', 'Mémoire de l’espace')),
              h('span', { className: 'kb8-sub' }, st.loading === true
                ? kbe('Loading…', 'Chargement…')
                : (st.error !== null
                  ? kbe('The saved notes could not be read. Nothing is used in chats.', 'Les notes enregistrées n’ont pas pu être lues. Rien n’est utilisé dans les conversations.')
                  : (String(st.notes.length) + ' ' + (st.notes.length === 1 ? kbe('note', 'note') : kbe('notes', 'notes')) + ' · ' + kbe('Search notes and review routing and privacy rules.', 'Recherche les notes et revois les règles de routage et de confidentialité.'))))),
            (st.error !== null
              ? h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'project-memory-retry', onClick: () => setTick((n) => n + 1) }, kbe('Try again', 'Réessayer'))
              : h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'project-memory-manage', disabled: st.loading === true, onClick: () => { setErr(null); setView('notes') } }, kbe('Manage', 'Gérer'))))),
        h('p', { style: { margin: 0, display: 'flex', alignItems: 'flex-start', gap: '7px', fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary)' } },
          Icon('lock', 14),
          h('span', null, kbe('Only this workspace’s notes are shown. Your personal memory is not displayed or changed. Notes are added by hand: Kaby does not learn from chats on its own.', 'Seules les notes de cet espace sont affichées. Ta mémoire personnelle n’est ni affichée ni modifiée. Les notes s’ajoutent à la main : Kaby n’apprend pas seul des conversations.'))))

      const notesView = () => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' }, 'data-kb': 'project-memory-notes' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
          h('button', { type: 'button', className: 'kb8-chip', 'data-kb': 'project-memory-back', onClick: () => { setView('settings'); setOpenId(null) } }, Icon('arrowLeft', 14), kbe('Memory', 'Mémoire'))),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
          h('h2', { style: { fontSize: '20px', fontWeight: 600, margin: 0, lineHeight: '26px' } }, kbe('Workspace memory', 'Mémoire de l’espace')),
          h('span', { className: 'kb8-sub' }, kbe('Notes for « ' + name + ' ». Kept on this computer, for this workspace only.', 'Notes pour « ' + name + ' ». Conservées sur cet ordinateur, pour cet espace uniquement.'))),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
          h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 200px', maxWidth: '340px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '12px', padding: '8px 12px', background: 'var(--dsw-alias-bg-layer-1)' } },
            Icon('search', 15),
            h('input', { type: 'search', value: q, placeholder: kbe('Search memory', 'Rechercher dans la mémoire'), 'aria-label': kbe('Search memory', 'Rechercher dans la mémoire'), 'data-kb': 'project-memory-search', onChange: (ev) => setQ(ev.target.value), style: { border: '0', outline: 'none', background: 'transparent', flex: 1, minWidth: 0, fontSize: '14px', color: 'var(--dsw-alias-label-primary)' } })),
          ['', 'routing', 'privacy'].map((t) => h('button', { key: t === '' ? 'all' : t, type: 'button', className: 'kb8-chip' + (tag === t ? ' on' : ''), 'aria-pressed': tag === t ? 'true' : 'false', 'data-kb': 'project-memory-tag-' + (t === '' ? 'all' : t), onClick: () => setTag(t) }, t === '' ? kbe('All tags', 'Tous les tags') : '#' + t))),
        h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } },
          h('span', { className: 'kb8-parent' }, kbe('About this workspace', 'À propos de cet espace')),
          (st.loading === true
            ? h('span', { className: 'kb8-sub' }, kbe('Loading…', 'Chargement…'))
            : (st.error !== null
              ? h('span', { role: 'alert', style: errStyle }, kbe('The saved notes could not be read. Nothing is used in chats.', 'Les notes enregistrées n’ont pas pu être lues. Rien n’est utilisé dans les conversations.'))
              : (shown.length === 0
                ? h('span', { className: 'kb8-sub' }, st.notes.length === 0 ? kbe('No notes saved in this workspace yet.', 'Aucune note enregistrée dans cet espace pour le moment.') : kbe('No note matches.', 'Aucune note ne correspond.'))
                : h('div', { style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '14px', overflow: 'hidden', background: 'var(--dsw-alias-bg-layer-1)' } },
                  shown.map((n, i) => {
                    const open = openId === n.id
                    return h('div', { key: n.id, 'data-kb': 'project-memory-item', style: { borderBottom: i === shown.length - 1 ? '0' : '1px solid var(--dsw-alias-border-l1)' } },
                      h('button', { type: 'button', 'aria-expanded': open === true ? 'true' : 'false', 'data-kb': 'project-memory-note', onClick: () => setOpenId(open === true ? null : n.id), style: { display: 'flex', alignItems: 'flex-start', gap: '10px', width: '100%', textAlign: 'left', padding: '11px 12px', border: '0', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: '14px' } },
                        h('span', { style: { flex: 1, overflowWrap: 'anywhere', lineHeight: '1.45' } }, n.text),
                        (tagName(n.tag) !== '' ? h('span', { className: 'kb8-parent', style: { flex: 'none', fontSize: '12.5px' } }, tagName(n.tag)) : null),
                        Icon('chevronRight', 15)),
                      (open === true ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '0 12px 12px 12px' } },
                        h('span', { className: 'kb8-sub' }, tagWhy(n.tag)),
                        h('span', { style: sub }, (whenText(n.at) !== '' ? whenText(n.at) + ' · ' : '') + kbe('Saved in this workspace only. Notes are not edited or removed here.', 'Enregistrée dans cet espace uniquement. Les notes ne sont ni modifiées ni supprimées ici.'))) : null))
                  }))))))
        ,
        h('form', { onSubmit: addNote, 'data-kb': 'project-memory-form', style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '14px', padding: '8px 10px 8px 14px', background: 'var(--dsw-alias-bg-layer-1)' } },
            h('input', { value: draft, maxLength: st.max, placeholder: kbe('Tell Kaby something to remember…', 'Dis à Kaby quelque chose à retenir…'), 'aria-label': kbe('New note', 'Nouvelle note'), 'data-kb': 'project-memory-text', disabled: st.loading === true || st.error !== null, onChange: (ev) => { setDraft(ev.target.value); if (err !== null && err !== 'pref') setErr(null) }, style: { border: '0', outline: 'none', background: 'transparent', flex: '1 1 180px', minWidth: 0, fontSize: '14px', color: 'var(--dsw-alias-label-primary)' } }),
            h('select', { value: draftTag, 'aria-label': kbe('Tag', 'Tag'), 'data-kb': 'project-memory-tag-select', disabled: st.loading === true || st.error !== null, onChange: (ev) => setDraftTag(ev.target.value), style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)', fontSize: '13px', padding: '6px 8px' } },
              h('option', { value: '' }, kbe('No tag', 'Sans tag')),
              h('option', { value: 'routing' }, '#routing'),
              h('option', { value: 'privacy' }, '#privacy')),
            h('button', { type: 'submit', className: 'kb8-chip', disabled: draft.trim() === '' || busy !== null || st.loading === true || st.error !== null, 'aria-label': kbe('Add note', 'Ajouter la note'), 'data-kb': 'project-memory-add' }, Icon('plus', 14), kbe('Add', 'Ajouter'))),
          (err !== null && err !== 'pref' ? h('span', { role: 'alert', style: errStyle }, errText(err)) : null),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
            h('span', { className: 'kb8-sub', style: { fontSize: '12.5px', flex: 1 } }, kbe('Notes are added by hand; Kaby never learns from chats on its own. Existing notes are not changed here.', 'Les notes sont ajoutées à la main ; Kaby n’apprend jamais seul des conversations. Les notes existantes ne sont pas modifiées ici.')),
            h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, String(draft.length) + '/' + String(st.max)))))

      return view === 'notes' ? notesView() : settingsView()
    }
