const vTextPair = (fr, en) => kt(fr, en)
const vPaths = {
  cut: 'M8 8l13 13M21 3 8 16m1-11a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  bin: 'M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
  undo: 'M9 5 3 11l6 6M3 11h12a5 5 0 1 1 0 10h-2', redo: 'M15 5l6 6-6 6m6-6H9a5 5 0 1 0 0 10h2',
  left: 'M20 12H4m7-7-7 7 7 7', right: 'M4 12h16m-7-7 7 7-7 7',
  frames: 'M3 5.5h8v5H3zM14 5.5h7v5h-7zM3 14h4v4.5H3zm7 0h11v4.5H10z',
  library: 'M3 3h7v7H3zM3 14h7v7H3zM14 14h7v7h-7zM17.5 2l4.5 4.5-4.5 4.5L13 6.5z',
  mark: 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M7 17l1-4 7-7 3 3-7 7z',
  grid: 'M2 4h20v16H2zM9 4v16m6-16v16M2 10h20M2 14h20', grade: 'M17.5 8a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0M13.5 15a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0M21.5 15a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0',
  notes: 'M4 3h16v15h-9l-5 3v-3H4zM8 8h8m-8 5h5', mix: 'M5 3v10m0 5v3M12 3v3m0 5v10M19 3v8m0 5v5M2.5 15.5h5m2-7h5m2 5h5',
  settings: 'M2 7h3m6 0h11M2 17h11m6 0h3M11 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M19 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  spark: 'M2.5 11.5c5.8-.9 7.7-2.6 9-9 1.3 6.4 3.2 8.1 9 9-5.8 1.2-7.7 2.9-9 9-1.3-6.1-3.2-7.8-9-9ZM18.5 2v5M16 4.5h5m-17 12v4M2 18.5h4',
  back: 'M21 5v14l-8-7zM12 5v14l-8-7z', next: 'M3 5v14l8-7zM12 5v14l8-7z', prev: 'M7 12 16 5v14z', forward: 'M17 12 8 5v14z',
  play: 'M6 4.8c0-1.4 1-2 2.2-1.3L20 10.7q1.7 1.3 0 2.6L8.2 20.5C7 21.2 6 20.6 6 19.2Z', pause: 'M5 4h5v16H5zm9 0h5v16h-5z',
  fit: 'M3 4v16M21 4v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3', expand: 'M4 14v6h6M14 4h6v6M4 20l6-6m4-4 6-6',
  loop: 'M3 10V8a2 2 0 0 1 2-2h15l-4-4m4 4-4 4M21 14v2a2 2 0 0 1-2 2H4l4 4m-4-4 4-4', cc: 'M2 5h20v14H2zM6 11h2m4 0h5m-11 4h7m3 0h2',
  sound: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14', mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6',
  minus: 'M5 12h14', plus: 'M5 12h14M12 5v14', close: 'M5 5l14 14M5 19 19 5', projects: 'M2 6h8l2 3h10v11H2z'
}
function vButton (symbol, label, onClick, options = {}) {
  const { text, pressed, disabled, cls = '', child } = options
  return h('button', { type: 'button', title: label, 'aria-label': label, className: 'v-button ' + cls, onClick, disabled, 'aria-pressed': pressed },
    symbol && icon(vPaths[symbol]), text && h('span', null, typeof text === 'string' ? text : label), child)
}
function Editor ({ id, scope, initial, consumed, onBack, onRename, reload, embed }) {
  const [snapshot, setSnapshot] = useState(null), [items, setItems] = useState([]), [info, setInfo] = useState({})
  const [panel, setPanel] = useState(''), [assetsOpen, setLibrary] = useState(false), [busy, setBusy] = useState(false)
  const [error, setError] = useState(''), [progress, setProgress] = useState(null), [toast, setToast] = useState('')
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(false), [selected, setSelected] = useState(null)
  const [zoom, setZoom] = useState(1), [solo, setSolo] = useState(null), [muted, setMuted] = useState(false), [hidden, setHidden] = useState(false)
  const [loop, setLoop] = useState(false), [grid, setGrid] = useState(false), [expanded, setExpanded] = useState(false)
  const [box, setBox] = useState(null), [marking, setMarking] = useState(false), [grade, setGrade] = useState(null)
  const [proposal, compare] = useState(null), [split, setSplit] = useState(38)
  const library = assetsOpen && !embed
  const root = useRef(null), body = useRef(null), upload = useRef(null), current = useRef(null), guard = useRef(false)
  const lifetime = useRef(null), probes = useRef(new Map()), startFiles = useRef(initial)
  const urlFor = React.useCallback(assetId => mediaUrl(id, scope, realId(assetId)), [id, scope])
  const call = (data, signal = lifetime.current?.signal) => editorCall(id, scope, data, signal)
  const fail = code => { setError(errorText(code)); setPlaying(false) }
  const project = snapshot?.project, view = proposal || project
  const total = view ? lengthOf(view.clips) : 0, frame = view ? stepOf(view) : 1
  const clip = view?.clips.find(c => c.id === selected)
  const loopClip = loop && clip
  const range = React.useMemo(() => loopClip ? [clip.start, endOf(clip)] : [0, total], [loopClip, total])
  const stop = React.useCallback(() => setPlaying(false), [])
  const playerError = React.useCallback(text => { setError(text); setPlaying(false) }, [])
  const seek = t => { stop(); setTime(Math.max(0, Math.min(total, Math.round(t / frame) * frame))); setBox(null) }
  const toggle = () => {
    if (!total || library || marking) return
    if (!playing && (time >= range[1] || time < range[0])) setTime(range[0])
    setPlaying(!playing)
  }
  function pane (name) {
    stop(); setPanel(name); setMarking(false); setBox(null); setGrade(null)
    if (name !== 'recipes') compare(null)
    if (name) setLibrary(false)
  }
  function navigate (assets) { pane(''); setLibrary(assets); setExpanded(false) }
  const close = () => pane('')
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(timer)
  }, [toast])
  function probe (item) {
    if (probes.current.has(item.id)) return probes.current.get(item.id)
    const op = call({ action: 'probe', mediaId: item.id }).then(({ info }) => {
      setInfo(prev => ({ ...prev, [item.id]: info }))
      return info
    }).catch(e => { probes.current.delete(item.id); throw e })
    probes.current.set(item.id, op)
    return op
  }
  async function save (commands, choice, action = 'edit') {
    const base = current.current.rev
    const result = await call({ action, requestId: crypto.randomUUID(), base, ...(commands && { commands }) })
    current.current = result; setSnapshot(result); compare(null)
    embed?.onChange(result, action === 'edit' ? commands : action)
    const clips = result.project.clips
    setSelected(old => clips.some(c => c.id === (choice ?? old)) ? choice ?? old : null)
    setTime(t => Math.min(t, lengthOf(clips)))
    setSolo(old => result.project.tracks.some(t => t.id === old) ? old : null)
    return true
  }
  async function run (fn) {
    if (guard.current) return false
    guard.current = true; setBusy(true); stop(); setError('')
    try { return await fn() } catch (e) { if (e.name !== 'AbortError') fail(e.message); return false } finally { guard.current = false; setBusy(false) }
  }
  function commit (commands, choice) { return run(() => save(commands, choice)) }
  const preview = React.useCallback(async commands => (await editorCall(id, scope, { action: 'preview', base: snapshot.rev, commands, requestId: crypto.randomUUID() }, lifetime.current.signal)).project, [id, scope, snapshot?.rev])
  async function place (item, lane, at, signal) {
    const savedAssets = current.current.project.assets
    const known = savedAssets.find(a => a.id === item.id)
    const meta = item.kind === 'image' ? null : await probe(item).catch(e => {
      if (!known || !['probe_failed', 'ffmpeg_unavailable'].includes(e.message)) throw e
      return { duration: known.duration / hz, hasAudio: savedAssets.some(a => a.id === 'sound_' + item.id) }
    })
    if (signal?.aborted || lifetime.current.signal.aborted) return
    const edit = placement(current.current.project, item, meta, lane, at)
    await save(edit.commands, edit.id); setTime(edit.start)
  }
  function addMedia (mediaId, lane, at) {
    return run(async () => {
      const item = items.find(m => m.id === mediaId)
      if (!item) throw new Error('missing_media')
      await place(item, lane, at); navigate(false); return true
    })
  }
  // An asset chosen in the page around the editor: `load` brings it into this project first.
  function addAsset (load, lane) {
    return run(async () => {
      const item = await load()
      setItems(rows => mergeItem(rows, item))
      await place(item, lane)
      root.current?.focus({ preventScroll: true })
      return true
    })
  }
  function importFiles (files, assemble = false) {
    return run(async () => {
      const controller = new AbortController(), failures = []
      upload.current = controller
      let added = 0
      try {
        for (const [i, file] of Array.from(files).entries()) {
          if (controller.signal.aborted) break
          setProgress({ i, count: files.length, name: file.name, size: file.size })
          let stored = false
          try {
            const { item } = await mediaRequest(id, scope, controller.signal, file)
            if (controller.signal.aborted) break
            setItems(rows => mergeItem(rows, item)); added++; stored = true
            embed?.onFile(item, file)
            if (assemble) await place(item, item.kind === 'audio' ? 'a2' : 'v1', undefined, controller.signal)
            else if (item.kind !== 'image') await probe(item)
          } catch (e) {
            if (controller.signal.aborted) break
            const hint = !stored ? '' : assemble ? vTextPair('Importé dans Assets, non placé. ', 'Imported into Assets, not placed. ') : vTextPair('Importé, analyse indisponible. ', 'Imported, analysis unavailable. ')
            failures.push(file.name + ' · ' + hint + errorText(e.message))
            if (['workspace_changed', 'unauthorized', 'stale_revision'].includes(e.message)) break
          }
        }
      } finally { setProgress(null); upload.current = null }
      if (assemble) { setTime(0); setLibrary(!current.current.project.clips.length) }
      if (failures.length) setError(failures.join(' · '))
      if (controller.signal.aborted) setToast(vTextPair('Import arrêté.', 'Import stopped.'))
      return added === files.length && !controller.signal.aborted
    })
  }
  useEffect(() => {
    const c = new AbortController(); lifetime.current = c
    Promise.all([call(null, c.signal), mediaRequest(id, scope, c.signal)]).then(async ([state, bin]) => {
      if (c.signal.aborted) return
      current.current = state; setSnapshot(state); setItems(bin.items)
      const first = state.project.clips.filter(c => c.trackId === 'v1').sort((a, b) => a.start - b.start)[0]
      setSelected(first?.id || state.project.clips[0]?.id || null)
      if (startFiles.current.length) {
        const files = startFiles.current; startFiles.current = []; consumed(); await importFiles(files, true)
      }
      for (const item of bin.items) {
        if (c.signal.aborted) return
        if (item.kind !== 'image') await probe(item).catch(() => {})
      }
    }).catch(e => { if (!c.signal.aborted) fail(e.message) })
    return () => { c.abort(); upload.current?.abort(); probes.current.clear() }
  }, [id, scope])
  useEffect(() => { if (snapshot && !library) root.current?.focus({ preventScroll: true }) }, [!!snapshot, library])
  useEffect(() => { stop(); setTime(t => Math.min(t, total)) }, [proposal, total, stop])
  useEffect(() => {
    if (!expanded) return
    const esc = e => { if (e.key === 'Escape') setExpanded(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [expanded])
  if (!project) return h('div', { className: 'panel' }, error || vTextPair('Ouverture du montage…', 'Opening editor…'), error && action(vTextPair('Actualiser', 'Refresh'), reload), !embed && action(vTextPair('Mes projets', 'My projects'), onBack))
  const visuals = view.clips.filter(c => c.trackId === 'v1').sort((a, b) => a.start - b.start)
  const shot = visuals.find(c => c.start <= time && time < endOf(c))
  const shotIndex = visuals.indexOf(shot)
  const shotName = items.find(m => m.id === shot?.assetId)?.name
  const shots = shot ? vTextPair('Plan ', 'Shot ') + String(shotIndex + 1).padStart(2, '0') : vTextPair('Montage', 'Edit')
  const fixed = busy || !!proposal
  const linked = clip?.linkedId && view.clips.find(c => c.id === clip.linkedId)
  const visual = clip?.trackId === 'v1' ? clip : linked?.trackId === 'v1' ? linked : null
  const neighbor = dir => visual && visuals[visuals.indexOf(visual) + dir]
  const swap = dir => commit([{ type: 'clip.swap', id: visual.id, otherId: neighbor(dir).id }]).then(ok => { if (ok) setTime(current.current.project.clips.find(c => c.id === visual.id).start) })
  const cutAt = Math.round(time / frame) * frame
  const canCut = !fixed && clip && cutAt > clip.start && cutAt < endOf(clip)
  const cut = () => {
    if (!canCut) return
    const rightId = crypto.randomUUID()
    commit([{ type: 'clip.split', id: clip.id, at: cutAt, rightId, ...(linked && { peerRightId: crypto.randomUUID() }) }], rightId)
  }
  const lift = () => { if (clip && !fixed) commit([{ type: 'clip.lift', id: clip.id }]) }
  const history = redo => { if (!fixed && (redo ? snapshot.canRedo : snapshot.canUndo)) run(() => save(null, null, redo ? 'redo' : 'undo')) }
  function jump (dir) {
    const next = shot ? visuals[shotIndex + dir] : dir > 0 ? visuals.find(c => c.start > time) : [...visuals].reverse().find(c => c.start < time)
    seek(next?.start ?? (dir > 0 ? total : 0)); if (next) setSelected(next.id)
  }
  function keys (e) {
    if (e.defaultPrevented || library || e.target.closest('input, textarea, select, [contenteditable=true]')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') history(e.shiftKey)
    else if (e.key === 'Escape') { close(); setExpanded(false) }
    else if (e.key === ' ' && !e.target.closest('button,a,[role=button]')) toggle()
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') seek(time + (e.key === 'ArrowLeft' ? -frame : frame))
    else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) cut()
    else if (e.key === 'Delete' || e.key === 'Backspace') lift()
    else return
    e.preventDefault(); e.stopPropagation()
  }
  const setMeta = patch => commit([{ type: 'project.meta', id, meta: { ...project.meta, ...patch } }])
  const backup = () => run(async () => {
    const blob = await studioBackup(project, items, scope, lifetime.current.signal)
    const url = URL.createObjectURL(blob), a = document.createElement('a')
    a.href = url; a.download = project.title + '.kaby.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000)
    return true
  })
  const titles = { project: vTextPair('Projet', 'Project'), settings: vTextPair('Réglages', 'Settings'), clip: vTextPair('Modifier le clip', 'Edit clip'), mix: vTextPair('Mixage', 'Mixer'), notes: vTextPair('Annotations', 'Annotations'), grade: vTextPair('Couleur', 'Color'), captions: vTextPair('Sous-titres', 'Captions'), recipes: vTextPair('Monter avec Kaby', 'Edit with Kaby'), export: vTextPair('Exporter la vidéo', 'Export movie') }
  const montage = vTextPair('Montage', 'Edit'), projects = vTextPair('Mes projets', 'My projects'), expandText = expanded ? vTextPair('Réduire', 'Collapse') : vTextPair('Agrandir', 'Expand')
  const b = vButton, notes = project.meta?.notes?.filter(n => !n.resolved).length || 0
  const tabs = h('nav', { className: 'v-tabs' }, b('frames', montage, () => navigate(false), { text: true, pressed: !library }), b('library', 'Assets', () => navigate(true), { text: true, pressed: library }))
  const pick = e => embed.pick(e.currentTarget, { add: addAsset, files: files => importFiles(files, true) })
  const exportButton = h('button', { className: 'prime', onClick: () => pane('export'), disabled: busy }, uploadIcon(), vTextPair('Exporter', 'Export'))
  const header = embed ? h('header', { className: 'v-head v-embedded' }, h('strong', { className: 'v-title', dir: 'auto' }, embed.title || project.title),
    h('div', { className: 'v-row' }, b('plus', vTextPair('Ajouter un asset', 'Add an asset'), pick, { text: true, disabled: fixed }), b('settings', titles.settings, () => pane('settings')), exportButton)) : h('header', { className: 'v-head' },
    h('button', { className: 'v-title', title: projects, onClick: () => pane('project') }, h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'currentColor', 'aria-hidden': true }, h('path', { d: 'M2 5 7 2v8l-5 5zM2 18 17 2h6L5 22H2zM11 18l3.45-3.85L22 22h-7z' })), h('span', null, project.title), icon('M6 9l6 6 6-6', 15)), tabs,
    h('div', { className: 'v-row' }, b('notes', titles.notes, () => pane('notes'), { child: notes > 0 && h('sup', null, notes) }), b('settings', titles.settings, () => pane('settings')),
      b('spark', 'Kaby', () => pane('recipes'), { text: true, cls: 'v-kaby' }), exportButton))
  const transport = h('div', { className: 'v-row v-transport' },
    b('back', vTextPair('Plan précédent', 'Previous shot'), () => jump(-1), { disabled: !time }),
    b('prev', vTextPair('Image précédente', 'Previous frame'), () => seek(time - frame), { cls: 'v-step', disabled: !time }),
    b(playing ? 'pause' : 'play', playing ? vTextPair('Pause', 'Pause') : vTextPair('Lire', 'Play'), toggle, { cls: 'v-play', disabled: !total || marking }),
    b('forward', vTextPair('Image suivante', 'Next frame'), () => seek(time + frame), { cls: 'v-step', disabled: time >= total }),
    b('next', vTextPair('Plan suivant', 'Next shot'), () => jump(1), { disabled: time >= total }))
  const annotate = () => { close(); setMarking(!marking) }
  const gradeButton = b('grade', titles.grade, () => pane('grade'), { text: true })
  const mixButton = b('mix', titles.mix, () => pane('mix'), { text: true })
  const captionButton = b('cc', titles.captions, () => pane('captions'), { text: true })
  const ratio = ({ '9:16': 9 / 16, '1:1': 1 })[view.meta?.aspect] || 16 / 9
  const viewer = h('div', { className: 'v-viewer' },
    h('div', { className: 'v-stage' }, total ? h('div', { className: 'v-screen', style: { '--film-ratio': ratio } },
      h(Monitor, { project: grade ? { ...view, meta: { ...view.meta, grade } } : view, time, playing, onTime: setTime, onStop: stop, onError: playerError, muted, solo, hidden, loop, range, urlFor, showCaptions: true }),
      grid && h('div', { className: 'v-grid' }),
      h(NoteLayer, { marking, box, onBox: value => { setBox(value); setMarking(false); setPanel('notes') } }))
      : h('div', { className: 'v-empty' }, film(32), h('strong', null, vTextPair('Ton premier plan', 'Your first shot')), h('p', null, embed ? vTextPair('Glisse des fichiers ici ou choisis un asset du projet.', 'Drop files here or choose an asset of the project.') : vTextPair('Glisse des fichiers ici ou choisis un média dans Assets.', 'Drop files here or choose media in Assets.')),
        embed ? b('plus', vTextPair('Ajouter un asset', 'Add an asset'), pick, { text: true, cls: 'prime' }) : b('library', vTextPair('Ouvrir les assets', 'Open assets'), () => navigate(true), { text: true, cls: 'prime' }))),
    total > 0 && h('div', { className: 'v-row v-top' }, b('mark', vTextPair('Annoter', 'Annotate'), annotate, { text: true, pressed: marking }), b('grid', vTextPair('Grille de cadrage', 'Framing grid'), () => setGrid(!grid), { pressed: grid }), gradeButton),
    marking && h('span', { className: 'v-hint' }, vTextPair('Clique ou trace une zone sur l’image.', 'Click or draw a region on the image.')),
    h('div', { className: 'v-status' }, h('button', { onClick: () => { if (shot) setSelected(shot.id); pane('clip') }, disabled: !shot && !clip, className: 'v-label' }, h('strong', null, shots), h('span', null, shotName)), transport,
      h('div', { className: 'v-row' }, h('span', { className: 'v-time' }, timeText(time), h('span', null, ' / ' + timeText(total))), b('loop', clip ? vTextPair('Boucler la sélection', 'Loop selection') : vTextPair('Boucler le film', 'Loop movie'), () => setLoop(!loop), { pressed: loop, cls: 'v-large' }), h('div', { className: 'v-large' }, captionButton), b(muted ? 'mute' : 'sound', vTextPair('Couper l’écoute', 'Mute monitor'), () => setMuted(!muted), { pressed: muted }), !embed && b('expand', expandText, () => setExpanded(!expanded), { pressed: expanded }))),
    h('input', { className: 'v-scrub', type: 'range', min: 0, max: total || 1, step: 1, value: time, style: { '--at': 100 * time / (total || 1) + '%' }, disabled: !total, 'aria-label': vTextPair('Position de lecture', 'Playback position'), onChange: e => seek(+e.target.value) }))
  const tools = h('div', { className: 'v-tools' }, h('div', { className: 'v-row' },
    b('undo', vTextPair('Annuler', 'Undo'), () => history(false), { disabled: fixed || !snapshot.canUndo }), b('redo', vTextPair('Rétablir', 'Redo'), () => history(true), { disabled: fixed || !snapshot.canRedo }),
    b('cut', vTextPair('Scinder', 'Split'), cut, { text: true, disabled: !canCut }), b('bin', vTextPair('Retirer le clip', 'Remove clip'), lift, { disabled: fixed || !clip }),
    b('left', vTextPair('Déplacer avant', 'Move earlier'), () => swap(-1), { disabled: fixed || !neighbor(-1) }), b('right', vTextPair('Déplacer après', 'Move later'), () => swap(1), { disabled: fixed || !neighbor(1) })), transport,
    h('div', { className: 'v-row' }, mixButton, b('fit', vTextPair('Tout afficher', 'Fit to view'), () => setZoom(1)), b('minus', vTextPair('Dézoomer', 'Zoom out'), () => setZoom(Math.max(1, zoom / 1.5)), { disabled: zoom <= 1 }),
      h('input', { type: 'range', className: 'v-zoom', value: zoom, min: 1, max: 32, step: 0.1, 'aria-label': 'Zoom', onChange: e => setZoom(+e.target.value) }), b('plus', vTextPair('Zoomer', 'Zoom in'), () => setZoom(Math.min(32, zoom * 1.5)), { disabled: zoom >= 32 })))
  const sequence = h('div', { className: 'v-sequence', style: { flexBasis: split + '%' } }, tools,
    h(Tracks, { project: view, items, info, time, selected, select: setSelected, inspect: () => { if (!fixed) pane('clip') }, seek, commit, zoom, urlFor, hidden, toggleVideo: () => setHidden(!hidden), addMedia, busy: fixed, playing }))
  let content
  if (panel === 'clip' || panel === 'mix') content = h(Inspector, { panel, project, items, selected, commit, seek, solo, setSolo, busy, close })
  else if (panel === 'export') content = h(Output, { id, scope, snapshot, clip, total, close, onError: fail, embed })
  else if (panel === 'recipes') content = h(Recipes, { project, selected, time, preview, commit, close, busy, compare })
  else if (['notes', 'grade', 'captions'].includes(panel)) content = h(ReviewPane, { key: panel, panel, project, time, selected, box, onBox: setBox, seek, saveMeta: setMeta, busy, close, previewGrade: setGrade })
  else if (panel === 'project') content = h('div', { className: 'v-stack' },
    h('strong', null, project.title), h('small', null, rateText(project.fps) + ' · ' + vTextPair('Enregistré le ', 'Saved ') + stamp(snapshot.updatedAt)),
    b('projects', projects, onBack, { text: true, disabled: busy }),
    b('settings', vTextPair('Renommer', 'Rename'), () => onRename({ id, title: project.title, rev: snapshot.rev }), { text: true, disabled: busy }),
    b('library', vTextPair('Exporter le projet', 'Export project'), backup, { text: true, disabled: busy }),
    h('p', null, vTextPair('Copie modifiable avec les originaux utilisés, sans notes ni historique. 40 Mio maximum.', 'Editable copy including used originals, without notes or history. 40 MiB maximum.')))
  else if (panel === 'settings') content = h('div', { className: 'v-stack' },
    b('frames', titles.clip, () => pane('clip'), { text: true, disabled: !clip }), mixButton, gradeButton, captionButton,
    b('grid', vTextPair('Grille de cadrage', 'Framing grid'), () => setGrid(!grid), { pressed: grid, text: true }),
    b('loop', vTextPair('Lecture en boucle', 'Loop playback'), () => setLoop(!loop), { pressed: loop, text: true }),
    b('prev', vTextPair('Image précédente', 'Previous frame'), () => seek(time - frame), { text: true }), b('forward', vTextPair('Image suivante', 'Next frame'), () => seek(time + frame), { text: true }),
    !embed && b('expand', expandText, () => { close(); setExpanded(!expanded) }, { text: true }),
    h('p', null, vTextPair('Espace : lecture · S : scinder · ← → : image par image · ⌘/Ctrl Z : annuler.', 'Space: play · S: split · ← →: step · ⌘/Ctrl Z: undo.')))
  const splitter = h('div', { className: 'v-divider', onPointerDown: e => e.currentTarget.setPointerCapture(e.pointerId), onPointerMove: e => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const rect = body.current.getBoundingClientRect(); setSplit(Math.max(25, Math.min(68, 100 * (rect.bottom - e.clientY) / rect.height)))
  }, onDoubleClick: () => setSplit(38) })
  return h('div', { ref: root, className: 'sv7 v-editor' + (expanded ? ' v-expanded' : ''), tabIndex: -1, onKeyDown: keys,
    onDragOver: e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() }, onDrop: e => {
      if (library || !e.dataTransfer.files.length) return
      e.preventDefault(); if (!fixed) importFiles(e.dataTransfer.files, true)
    } }, h('style', null, studioCss), header,
    library ? h(Assets, { project, items, info, urlFor, addMedia, importFiles, commit, busy, back: () => navigate(false), recipes: () => pane('recipes') })
      : h('div', { className: 'v-work' }, h('div', { className: 'v-body', ref: body }, viewer, splitter, sequence,
        h('div', { className: 'v-mobiletools' }, gradeButton, mixButton, captionButton)),
      panel && h('aside', { className: 'v-drawer' }, h('div', { className: 'v-row' }, h('strong', null, titles[panel]), b('close', vTextPair('Fermer', 'Close'), close)), content)),
    !embed && h('nav', { className: 'v-mobile' }, b('projects', vTextPair('Projets', 'Projects'), onBack, { text: true, disabled: busy }), b('library', 'Assets', () => navigate(true), { text: true, pressed: library }), b('frames', montage, () => navigate(false), { text: true, pressed: !library }), b('spark', 'Kaby', () => pane('recipes'), { text: true })),
    progress && h('div', { className: 'v-banner' }, h(Transfer, { progress, stop: () => upload.current?.abort() })),
    !progress && (error || toast) && h('div', { className: 'v-banner v-row', role: error ? 'alert' : 'status' }, h('span', null, error || toast), error && b('redo', vTextPair('Actualiser', 'Refresh'), reload, { disabled: busy }), b('close', vTextPair('Fermer', 'Close'), () => { setError(''); setToast('') })))
}
