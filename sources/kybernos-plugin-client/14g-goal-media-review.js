    // ── Goal media review
    const kbGoalLocalPreview = async (scope, sample, signal) => {
      const body = JSON.stringify({ ...scope, action: 'preview-media', confirmed: true, lang: kbe('en', 'fr'), sample })
      const response = await fetch('/kybernos/goal-observations', { method: 'POST', mode: 'same-origin', redirect: 'error', cache: 'no-store', signal,
        headers: { 'Content-Type': 'application/json', 'X-Kybernos-Preview': '1' }, body })
      return response.json()
    }
    // No effects start a capture. Opening the panel or choosing a file is not consent.
    const KbGoalMediaReview = ({ row, rev, wid, localAI, canFollow, busy, close, save }) => {
      const sourceId = row.sourceIds[0]
      const input = sourceId.slice(6)
      const label = kbGoalMediaNames()[sourceId]
      const accept = { images: 'image/png,image/jpeg,image/webp', audio: 'audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm', video: 'video/mp4,video/webm' }[input]
      const picker = React.useRef(null)
      const active = React.useRef(null)
      const sample = React.useRef(null)
      const speech = row.rule === 'sound'
      const [optIn, setOptIn] = React.useState(false)
      const [follow, setFollow] = React.useState(false)
      const [draft, setDraft] = React.useState(null)
      const canUseAI = localAI && ['127.0.0.1', 'localhost', '[::1]'].includes(window.location?.hostname)
      const [running, setRunning] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState('')
      const [ready, setReady] = React.useState(!accept)
      const cancel = () => { sample.current = null; active.current?.abort(); close() }
      React.useEffect(() => {
        const leave = () => { if (active.current || sample.current) cancel() }
        const hide = () => { if (document.hidden) leave() }
        document.addEventListener('visibilitychange', hide)
        window.addEventListener('pagehide', leave)
        return () => {
          sample.current = null
          active.current?.abort()
          document.removeEventListener('visibilitychange', hide)
          window.removeEventListener('pagehide', leave)
        }
      }, [])
      const read = async () => {
        if (busy || active.current || document.hidden || !ready || result) return
        const ctl = new AbortController()
        active.current = ctl
        setRunning(true); setError('')
        try {
          const files = Array.from(picker.current?.files || [])
          if (picker.current) { picker.current.value = ''; setReady(false) }
          const includeSample = canUseAI && optIn
          const reading = await kbGoalReadMedia({ input, files, signal: ctl.signal, includeSample })
          const { value, count } = reading
          if (!Number.isFinite(value) || !Number.isInteger(count) || count < 1) throw new Error('invalid')
          if (!ctl.signal.aborted) {
            sample.current = includeSample ? reading.sample : null
            setResult({ value, count })
          }
        } catch (e) {
          if (!ctl.signal.aborted) setError(e?.code === 'unsupported' ? kbe('This browser does not support this input.', 'Ce navigateur ne prend pas en charge cette entrée.') : accept
            ? kbe('Cannot read this selection. Check the file format and size.', 'Lecture impossible. Vérifie le format et la taille des fichiers.')
            : kbe('Permission denied or source unavailable. No reading saved.', 'Accès refusé ou source indisponible. Aucune mesure enregistrée.'))
        } finally {
          active.current = null
          if (!ctl.signal.aborted) setRunning(false)
        }
      }
      const interpret = async () => {
        if (busy || active.current || document.hidden || !canUseAI || !optIn || !sample.current) return
        const ctl = new AbortController()
        active.current = ctl
        setRunning(true); setError('')
        try {
          const pending = kbGoalLocalPreview({ workspaceId: wid, id: row.id, rev, sourceId }, sample.current, ctl.signal)
          sample.current = null
          const j = await pending
          if (ctl.signal.aborted) return
          if (j?.ok === true && typeof j.text === 'string' && j.text.trim()) setDraft(j.text)
          else if (j?.error === 'no-speech') setError(kbe('No clear speech detected.', 'Aucune parole distincte détectée.'))
          else if (j?.error === 'no-scene') setError(kbe('No clear visual clues detected.', 'Aucun indice visuel assez net.'))
          else setError(kbGoalErrMessage(j?.error) || kbe('Local analysis unavailable. Nothing saved.', 'Analyse locale indisponible. Rien n’a été enregistré.'))
        } catch {
          if (!ctl.signal.aborted) setError(kbe('Local analysis failed. Nothing saved.', 'Échec de l’analyse locale. Rien n’a été enregistré.'))
        } finally {
          active.current = null
          if (!ctl.signal.aborted) setRunning(false)
        }
      }
      const keep = withText => {
        if (busy || active.current || !result) return
        sample.current = null
        return save({ rev, sourceId, confirmed: true, value: result.value, count: result.count,
          ...(withText ? { keepText: true, text: draft.trim() } : {}) })
      }
      if (follow) return h(KbGoalFollow, { row, rev, wid, input, label, busy, close, save, canUseAI })
      const followBlocked = !!(busy || running || result || optIn)
      const followHint = running ? kbe('Wait for the current check to finish.', 'Attends la fin de la mesure en cours.')
        : result ? kbe('Save or discard this reading, then reopen the panel for a timed check.', 'Enregistre ou ignore cette mesure, puis rouvre le panneau pour configurer le suivi.')
          : optIn ? kbe('Uncheck local analysis first. You can choose it again in the timed check.', 'Décoche l’analyse locale. Tu pourras la réactiver dans le suivi.') : ''
      const description = input === 'images' ? kbe('Choose two PNG, JPEG or WebP images (20 MB each at most).', 'Choisis deux images PNG, JPEG ou WebP (20 Mo maximum par image).')
        : accept ? kbe('Choose one file. Only the first five seconds are measured.', 'Choisis un fichier. Seules les cinq premières secondes sont mesurées.') + (input === 'audio' ? kbe(' Limit: 64 MB.', ' Limite : 64 Mo.') : kbe(' Limit: 256 MB.', ' Limite : 256 Mo.'))
          : kbe('One check, up to 5 seconds. You can stop at any time.', 'Une seule mesure de 5 secondes maximum. Tu peux arrêter à tout moment.')
      return h('div', { className: 'kbgoalobs-confirm', 'data-kb': 'goalobs-review', role: 'group', 'aria-label': label },
        h('strong', null, label),
        canFollow ? h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-follow', disabled: followBlocked,
          onClick: () => { if (!followBlocked && !active.current && !sample.current) setFollow(true) } }, kbe('Set up a longer check · 15–60 s', 'Configurer un suivi de 15 à 60 s')) : null,
        canFollow && followHint ? h('p', { className: 'kbgoalobs-hint', 'data-kb': 'goalobs-follow-hint' }, followHint) : null,
        result ? h('p', { role: 'status', 'data-kb': 'goalobs-preview' },
          h('strong', null, result.value + kbGoalMediaUnit(row.rule)), ' · ', result.value >= row.threshold ? kbe('Alert threshold reached', 'Seuil d’alerte atteint') : kbe('Below the alert threshold', 'Sous le seuil d’alerte'))
          : h('p', { role: 'status' }, running ? kbe('Waiting for access or measuring…', 'Autorisation ou mesure en cours…') : description),
        !result && canUseAI ? h('label', { className: 'kbgoalobs-check' },
          h('input', { type: 'checkbox', 'data-kb': 'goalobs-opt-in', checked: optIn, disabled: running, onChange: e => setOptIn(e.target.checked) }),
          speech ? kbe('Prepare a local transcript', 'Préparer une transcription locale') : kbe('Prepare a local scene comparison', 'Préparer une comparaison de scènes en local')) : null,
        !result && !canUseAI ? h('p', { className: 'kbgoalobs-hint' }, speech ? kbe('Local transcription unavailable. The reading still works.', 'Transcription locale indisponible. La mesure reste possible.') : kbe('Local scene analysis unavailable. The reading still works.', 'Analyse de scène locale indisponible. La mesure reste possible.')) : null,
        running && result ? h('p', { role: 'status' }, speech ? kbe('Transcribing locally…', 'Transcription en cours sur cet ordinateur…') : kbe('Comparing scenes locally…', 'Comparaison en cours sur cet ordinateur…'))
          : draft !== null ? h('label', { className: 'kbgoalobs-field' }, speech ? kbe('Transcript · check and edit', 'Transcription · à vérifier et corriger') : kbe('Scene comparison · check and edit', 'Comparaison de scènes · à vérifier et corriger'),
            h('textarea', { className: 'kbgoalobs-input', 'data-kb': 'goalobs-draft', rows: 4, maxLength: 1000, value: draft, disabled: busy, spellCheck: false, onChange: e => setDraft(e.target.value) }),
            h('span', { className: 'kbgoalobs-hint' }, kbe('Only “Save both” adds this text to the observation’s notes. No media is saved.', 'Seul « Enregistrer les deux » ajoute ce texte aux notes de cette observation. Aucun média n’est enregistré.')))
          : h('p', { className: 'kbgoalobs-hint' }, (optIn && (!result || sample.current))
            ? speech ? kbe('Only after you click Transcribe will Whisper receive up to 5 seconds of sound on this computer. No cloud.', 'Après ton clic sur « Transcrire », Whisper recevra jusqu’à 5 secondes de son sur cet ordinateur. Aucun envoi vers le cloud.')
              : kbe('Only after you click Compare will Apple Vision receive two reduced images on this Mac, including visible text. No cloud.', 'Après ton clic sur « Comparer », Apple Vision recevra deux images réduites sur ce Mac, texte visible compris. Aucun envoi vers le cloud.')
            : kbe('Only the numeric result is saved if you confirm.', 'Seul le résultat chiffré est enregistré si tu confirmes.')),
        accept && !result ? h('input', { ref: picker, type: 'file', className: 'kbgoalobs-input', 'aria-label': label, 'data-kb': 'goalobs-file', accept, multiple: input === 'images', disabled: running, onChange: e => {
          const n = e.target.files.length
          const ok = n === (input === 'images' ? 2 : 1)
          setReady(ok); setError(ok || !n ? '' : description)
        } }) : null,
        error ? h('p', { role: 'alert' }, error) : null,
        h('div', { className: 'kbgoalobs-confirm-acts' },
          h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-discard', disabled: busy, onClick: cancel }, running ? kbe('Stop', 'Arrêter') : result ? kbe('Discard', 'Ignorer') : kbe('Cancel', 'Annuler')),
          running ? null : result ? h('button', { type: 'button', className: 'kbgoalobs-btn' + (sample.current || draft !== null ? '' : ' pri'), 'data-kb': 'goalobs-keep', disabled: busy, onClick: () => keep(false) }, draft !== null ? kbe('Save number only', 'Mesure seule') : kbe('Save reading', 'Enregistrer la mesure'))
            : h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-measure', disabled: !ready || busy, onClick: read }, accept ? kbe('Measure locally', 'Mesurer en local') : kbe('Allow once and measure', 'Autoriser une mesure')),
          !running && sample.current ? h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-interpret', disabled: busy, onClick: interpret }, speech ? kbe('Transcribe', 'Transcrire') : kbe('Compare', 'Comparer')) : null,
          draft !== null ? h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-keep-both', disabled: busy || !draft.trim(), onClick: () => keep(true) }, kbe('Save both', 'Enregistrer les deux')) : null))
    }
