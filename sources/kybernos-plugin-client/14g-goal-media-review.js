    // ── Goal media review
    // No effects start a capture. Opening the panel or choosing a file is not consent.
    const KbGoalMediaReview = ({ row, rev, busy, close, save }) => {
      const sourceId = row.sourceIds[0]
      const input = sourceId.slice(6)
      const label = kbGoalMediaNames()[sourceId]
      const accept = { images: 'image/png,image/jpeg,image/webp', audio: 'audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm', video: 'video/mp4,video/webm' }[input]
      const picker = React.useRef(null)
      const active = React.useRef(null)
      const [running, setRunning] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [error, setError] = React.useState('')
      const [ready, setReady] = React.useState(!accept)
      const cancel = () => { active.current?.abort(); close() }
      React.useEffect(() => {
        const leave = () => { if (active.current) cancel() }
        const hide = () => { if (document.hidden) leave() }
        document.addEventListener('visibilitychange', hide)
        window.addEventListener('pagehide', leave)
        return () => {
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
          const { value, count } = await kbGoalReadMedia({ input, files, signal: ctl.signal })
          if (!Number.isFinite(value) || !Number.isInteger(count) || count < 1) throw new Error('invalid')
          if (!ctl.signal.aborted) setResult({ value, count })
        } catch (e) {
          if (!ctl.signal.aborted) setError(e?.code === 'unsupported' ? kbe('This browser does not support this input.', 'Ce navigateur ne prend pas en charge cette entrée.') : accept
            ? kbe('Cannot read this selection. Check the file format and size.', 'Lecture impossible. Vérifie le format et la taille des fichiers.')
            : kbe('Permission denied or source unavailable. No reading saved.', 'Accès refusé ou source indisponible. Aucune mesure enregistrée.'))
        } finally {
          active.current = null
          if (!ctl.signal.aborted) setRunning(false)
        }
      }
      const description = input === 'images' ? kbe('Choose two PNG, JPEG or WebP images (20 MB each at most).', 'Choisis deux images PNG, JPEG ou WebP (20 Mo maximum par image).')
        : accept ? kbe('Choose one file. Only the first five seconds are measured.', 'Choisis un fichier. Seules les cinq premières secondes sont mesurées.') + (input === 'audio' ? kbe(' Limit: 64 MB.', ' Limite : 64 Mo.') : kbe(' Limit: 256 MB.', ' Limite : 256 Mo.'))
          : kbe('One check, up to 5 seconds. You can stop at any time.', 'Une seule mesure de 5 secondes maximum. Tu peux arrêter à tout moment.')
      return h('div', { className: 'kbgoalobs-confirm', 'data-kb': 'goalobs-review', role: 'group', 'aria-label': label },
        h('strong', null, label),
        result ? h('p', { role: 'status', 'data-kb': 'goalobs-preview' },
          h('strong', null, result.value + kbGoalMediaUnit(row.rule)), ' · ', result.value >= row.threshold ? kbe('Alert threshold reached', 'Seuil d’alerte atteint') : kbe('Below the alert threshold', 'Sous le seuil d’alerte'))
          : h('p', { role: 'status' }, running ? kbe('Waiting for access or measuring…', 'Autorisation ou mesure en cours…') : description),
        h('p', { className: 'kbgoalobs-hint' }, kbe('Media stays in this browser. Only the numeric result is saved if you confirm.', 'Le média reste dans ce navigateur. Seul le résultat chiffré est enregistré si tu confirmes.')),
        accept && !result ? h('input', { ref: picker, type: 'file', className: 'kbgoalobs-input', 'aria-label': label, 'data-kb': 'goalobs-file', accept, multiple: input === 'images', disabled: running, onChange: e => {
          const n = e.target.files.length
          const ok = n === (input === 'images' ? 2 : 1)
          setReady(ok); setError(ok || !n ? '' : description)
        } }) : null,
        error ? h('p', { role: 'alert' }, error) : null,
        h('div', { className: 'kbgoalobs-confirm-acts' },
          h('button', { type: 'button', className: 'kbgoalobs-btn', 'data-kb': 'goalobs-discard', disabled: busy, onClick: cancel }, running ? kbe('Stop', 'Arrêter') : result ? kbe('Discard', 'Ignorer') : kbe('Cancel', 'Annuler')),
          result ? h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-keep', disabled: busy, onClick: () => save({ rev, sourceId, confirmed: true, value: result.value, count: result.count }) }, kbe('Save reading', 'Enregistrer la mesure'))
            : running ? null : h('button', { type: 'button', className: 'kbgoalobs-btn pri', 'data-kb': 'goalobs-measure', disabled: !ready || busy, onClick: read }, accept ? kbe('Measure locally', 'Mesurer en local') : kbe('Allow once and measure', 'Autoriser une mesure'))))
    }
