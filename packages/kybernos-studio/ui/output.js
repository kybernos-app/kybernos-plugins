const outTextPair = (fr, en) => kt(fr, en)
function Output ({ id, scope, snapshot, clip, total, close, onError, embed }) {
  const [height, setHeight] = useState(720)
  const [job, setJob] = useState(null)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const op = useRef(null)
  useEffect(() => () => op.current?.abort(), [])
  const running = job?.state === 'running'
  useEffect(() => {
    const controller = new AbortController()
    op.current = controller
    let timer
    async function poll () {
      try {
        const result = await editorCall(id, scope, { action: 'status' }, controller.signal)
        if (controller.signal.aborted) return
        setJob(result.job)
        if (result.job.state === 'running') timer = setTimeout(poll, 800)
      } catch (e) { if (!controller.signal.aborted) setError(errorText(e.message)) }
    }
    poll()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [retry])
  async function send (payload) {
    setWaiting(true); setError('')
    op.current?.abort()
    const controller = new AbortController()
    op.current = controller
    try {
      const result = await editorCall(id, scope, payload, controller.signal)
      if (embed && payload.action === 'start') followRender(id, scope, result.job.jobId, job => embed.onRender({ ...job, height: payload.height }))
      if (!controller.signal.aborted) setJob(result.job)
    } catch (e) { if (!controller.signal.aborted) onError(e.message) } finally {
      if (!controller.signal.aborted) { setRetry(n => n + 1); setWaiting(false) }
    }
  }
  const start = (start, end) => send({ action: 'start', base: snapshot.rev, start, end, height })
  const disabled = !job || waiting || !total || running
  const text = outTextPair('Seuls l’image, les sous-titres et le mixage sont exportés. Les notes et l’écoute solo restent privées.', 'Only the picture, captions and mix are exported. Notes and solo monitoring stay private.')
  return h('div', { className: 'v-stack' },
    h('p', null, text), h('strong', null, 'MP4 · H.264 / AAC · ' + (snapshot.project.meta?.aspect || '16:9')),
    h('label', null, outTextPair('Définition', 'Resolution'), h('select', { value: height, disabled: waiting || running, onChange: e => setHeight(+e.target.value) }, [360, 720, 1080].map(n => h('option', { key: n, value: n }, n + 'p')))),
    !total && h('p', null, outTextPair('Ajoute un plan ou un son pour commencer.', 'Add a shot or sound to begin.')),
    error && h('div', { role: 'alert' }, error, h('button', { onClick: () => { setError(''); setRetry(n => n + 1) } }, outTextPair('Actualiser', 'Refresh'))),
    running ? h(React.Fragment, null,
      h('strong', { role: 'status' }, outTextPair('Rendu en cours · ', 'Rendering · ') + Math.floor(100 * job.progress) + ' %'),
      h('progress', { max: 1, value: job.progress }), h('p', null, outTextPair('Tu peux fermer ce volet. Laisse Kybernos ouvert et évite de modifier le montage pendant le rendu.', 'You can close this panel. Keep Kybernos running and avoid edits until rendering finishes.')),
      h('button', { disabled: waiting, onClick: () => send({ action: 'cancel', jobId: job.jobId }) }, outTextPair('Arrêter le rendu', 'Stop render')))
      : h(React.Fragment, null,
        job?.state === 'failed' && h('p', { role: 'alert' }, errorText(job.error || 'render_failed')),
        job?.state === 'cancelled' && h('p', { role: 'status' }, outTextPair('Rendu arrêté.', 'Render stopped.')),
        job?.state === 'ready' && h('div', { className: 'v-stack' },
          h('strong', null, job.rev === snapshot.rev ? outTextPair('Dernier rendu disponible', 'Last render available') : outTextPair('Rendu d’une version précédente', 'Earlier revision render')),
          h('a', { className: 'prime', href: editorUrl(id, scope, job.jobId), download: (embed?.title || snapshot.project.title) + '.mp4' }, outTextPair('Télécharger le MP4', 'Download MP4')),
          h('small', null, embed ? outTextPair('Cette version est aussi gardée dans les exports de la création.', 'This version is also kept in the exports of the creation.') : outTextPair('Télécharge-le avant de relancer un rendu ou de quitter Kybernos.', 'Save it before starting another render or quitting Kybernos.'))),
        h('button', { className: 'prime', disabled, onClick: () => start(0, total) }, film(18), outTextPair('Film entier', 'Full movie') + ' · ' + timeText(total)),
        clip && h('button', { disabled, onClick: () => start(clip.start, endOf(clip)) }, outTextPair('Extrait sélectionné', 'Selected range') + ' · ' + timeText(clip.duration))))
}
