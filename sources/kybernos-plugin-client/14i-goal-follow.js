    // ── Goal follow review
    const kbGoalFollowLabel = policy => policy === 'any' ? kbe('Threshold reached', 'Seuil atteint')
      : policy === 'sustained' ? kbe('Two consecutive peaks', 'Deux pics consécutifs') : kbe('Back below threshold', 'Retour sous le seuil')
    const kbGoalFollowTip = suggestion => {
      switch (suggestion) {
        case 'review-sound': return kbe('Check the sound source before adjusting the level.', 'Vérifie la source sonore avant de régler le niveau.')
        case 'review-visual': return kbe('Check the view for motion or a lighting change.', 'Vérifie si la scène a bougé ou si la lumière a changé.')
        case 'confirm-recovery': return kbe('Check that the level stays below the threshold.', 'Vérifie que la mesure reste sous le seuil.')
        default: return kbe('No match. Repeat only if you need more readings.', 'Critère non atteint. Refais une mesure si nécessaire.')
      }
    }
    const KbGoalFollow = ({ row, rev, wid, input, label, busy, close, save }) => {
      const [seconds, setSeconds] = React.useState(15)
      const [policy, setPolicy] = React.useState('any')
      const [phase, setPhase] = React.useState('checking')
      const [rows, setRows] = React.useState([])
      const [decision, setDecision] = React.useState(null)
      const [draft, setDraft] = React.useState('')
      const [error, setError] = React.useState('')
      const live = React.useRef(null)
      const scope = { workspaceId: wid, rev, sourceId: row.sourceIds[0], id: row.id }
      const unit = kbGoalMediaUnit(row.rule)
      const active = phase === 'running'
      const total = seconds / 5
      const request = async (ctl, action, fields) => {
        const response = await fetch('/kybernos/goal-observations', { method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store',
          headers: { 'Content-Type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ ...scope, action, ...fields }) })
        const result = await response.json()
        if (!response.ok || !result?.ok) throw new Error('unavailable')
        return result
      }
      const fail = (ctl, message) => {
        if (ctl.signal.aborted) return
        ctl.abort(); setRows([]); setError(message); setPhase('failed')
      }
      const cancel = () => { live.current?.abort(); close() }
      React.useEffect(() => {
        const ctl = new AbortController()
        live.current = ctl
        const hide = () => { if (document.hidden) cancel() }
        const lost = () => fail(ctl, kbe('The observation can no longer be verified. Nothing saved.', 'Impossible de vérifier l’observation. Rien n’a été enregistré.'))
        // Refresh the grant's scope, never the device grant. Fail closed even while waiting for permission.
        const check = async () => {
          const limit = setTimeout(lost, 3000)
          try {
            await request(ctl, 'check-follow')
            if (!ctl.signal.aborted) setPhase(prev => prev === 'checking' ? 'ready' : prev)
          } catch { lost() } finally { clearTimeout(limit) }
        }
        const timer = setInterval(check, 4000)
        ctl.signal.addEventListener('abort', () => clearInterval(timer), { once: true })
        window.addEventListener('pagehide', cancel)
        document.addEventListener('visibilitychange', hide)
        check()
        return () => {
          ctl.abort()
          window.removeEventListener('pagehide', cancel)
          document.removeEventListener('visibilitychange', hide)
        }
      }, [])
      const start = async event => {
        const ctl = live.current
        if (!event.isTrusted || !ctl || ctl.signal.aborted || phase !== 'ready' || busy || document.hidden || ctl.started) return
        ctl.started = true
        const readings = []
        setPhase('running')
        try {
          await kbGoalFollowStream({ input, seconds, signal: ctl.signal, confirmed: true, onReading: reading => {
            readings.push(reading); setRows(readings.slice())
          } })
          if (ctl.signal.aborted) return
          if (readings.length !== total) return fail(ctl, kbe('Incomplete session. No result saved.', 'Suivi incomplet. Aucun résultat enregistré.'))
          setPhase('reviewing')
          const timer = setTimeout(() => fail(ctl, kbe('Review timed out. Nothing saved.', 'Délai de vérification dépassé. Rien n’a été enregistré.')), 5000)
          try {
            const result = await request(ctl, 'review-follow', { policy, seconds, readings, confirmed: true })
            if (ctl.signal.aborted) return
            if (result.decision?.windows !== total) throw new Error('invalid')
            setDecision(result.decision); setDraft(kbGoalFollowTip(result.decision.suggestion)); setPhase('done')
            ctl.abort()
          } finally { clearTimeout(timer) }
        } catch (e) {
          fail(ctl, e?.code === 'denied' ? kbe('Access denied. Nothing saved.', 'Accès refusé. Rien n’a été enregistré.')
            : kbe('Session interrupted or source unavailable. Nothing saved.', 'Suivi interrompu ou source indisponible. Rien n’a été enregistré.'))
        }
      }
      const keep = withNote => save({ rev, sourceId: scope.sourceId, seconds, policy, readings: rows, confirmed: true,
        ...(withNote ? { keepText: true, text: draft.trim() } : {}) })
      const button = (key, title, action, primary, disabled) => h('button', { type: 'button', className: 'kbgoalobs-btn' + (primary ? ' pri' : ''),
        'data-kb': 'goalobs-follow-' + key, disabled: busy || !!disabled, onClick: action }, title)
      const select = (key, title, value, change, choices, text) => h('label', { className: 'kbgoalobs-field' }, title,
        h('select', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-follow-' + key, value, onChange: e => change(e.target.value) },
          choices.map(v => h('option', { key: v, value: v }, text(v)))))
      const ready = phase === 'ready' || phase === 'checking'
      return h('div', { className: 'kbgoalobs-confirm', 'data-kb': 'goalobs-follow-panel', role: 'group', 'aria-label': label },
        h('strong', null, label + ' · ' + (active ? kbe('Access requested or tracking', 'Autorisation demandée ou suivi en cours') : kbe('Timed check', 'Suivi limité'))),
        ready ? h('div', { className: 'kbgoalobs-row' },
          select('duration', kbe('Duration', 'Durée'), seconds, v => setSeconds(Number(v)), [15, 30, 60], v => v + ' s'),
          select('policy', kbe('Look for', 'Critère'), policy, setPolicy, ['any', 'sustained', 'recovery'], kbGoalFollowLabel)) : null,
        ready ? h('p', null, kbe('One peak every 5 s. ', 'Un pic toutes les 5 s. '),
          policy === 'recovery' ? kbe('The last peak must drop below ', 'Le dernier pic doit repasser sous ')
            : policy === 'sustained' ? kbe('Two consecutive peaks must reach ', 'Deux pics consécutifs doivent atteindre ') : kbe('One peak must reach ', 'Un pic doit atteindre '), row.threshold + unit + '.') : null,
        ready || active ? h('p', { className: 'kbgoalobs-hint' }, kbe('Stay on this tab. Hiding it stops the check. Only numbers go to the local app. No recording or AI.', 'Reste sur cet onglet. Le masquer arrête le suivi. Seuls les chiffres passent à l’appli locale. Ni enregistrement média ni IA.')) : null,
        active || decision ? h('div', { className: 'kbgoalobs-strip', 'aria-hidden': true }, Array.from({ length: total }, (_, i) => h('span', { key: i, className: !rows[i] ? '' : rows[i].value >= row.threshold ? 'hit' : 'measured' }))) : null,
        active ? h('p', { role: 'status', 'data-kb': 'goalobs-follow-progress' }, rows.length + '/' + total + ' · ' + seconds + ' s', rows.length ? ' · ' + rows[rows.length - 1].value + unit : '') : null,
        phase === 'reviewing' ? h('p', { role: 'status' }, kbe('Device stopped. Checking results…', 'Appareil arrêté. Vérification des résultats…')) : null,
        error ? h('p', { role: 'alert' }, error) : null,
        decision ? h('div', { className: 'kbgoalobs-block', 'data-kb': 'goalobs-follow-result' },
          h('strong', { role: 'status' }, kbGoalFollowLabel(policy), ' · ', decision.match ? kbe('Match', 'Critère atteint') : kbe('No match', 'Critère non atteint')),
          h('p', null, kbe('Peak: ', 'Pic : '), decision.value + unit + ' · ' + decision.hits + '/' + total + ' ≥ ' + row.threshold + unit + ' · ' + seconds + ' s'),
          h('p', { className: 'kbgoalobs-hint' }, rows.map((r, i) => (i + 1) * 5 + ' s : ' + r.value + unit).join(' · ')),
          h('label', { className: 'kbgoalobs-field' }, kbe('Suggested note · no action taken', 'Note proposée · aucune action lancée'),
            h('textarea', { className: 'kbgoalobs-input', rows: 2, maxLength: 1000, disabled: busy, spellCheck: false, value: draft, 'data-kb': 'goalobs-follow-draft', onChange: e => setDraft(e.target.value) }))) : null,
        h('div', { className: 'kbgoalobs-confirm-acts' },
          button('cancel', active ? kbe('Stop and discard', 'Arrêter et ignorer') : decision ? kbe('Discard', 'Ignorer') : kbe('Close', 'Fermer'), cancel),
          ready ? button('start', kbe('Allow once · ', 'Autoriser une fois · ') + seconds + ' s', start, true, phase !== 'ready') : null,
          decision ? button('keep', kbe('Save summary only', 'Bilan seul'), () => keep(false)) : null,
          decision ? button('note', kbe('Save summary and note', 'Enregistrer bilan et note'), () => keep(true), true, !draft.trim()) : null))
    }
