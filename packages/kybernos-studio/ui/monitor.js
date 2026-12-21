const monTextPair = (fr, en) => kt(fr, en)
/* mon:pure:start */
const MON_TICKS_PER_SECOND = 240000
const MON_TICKS_PER_MS = 240
const MON_MAX_TIME = 24 * 3600 * MON_TICKS_PER_SECOND
// A parent may echo a recent clock value through state a frame or two later,
// including rounding to a video frame. A larger jump is an external seek.
const MON_ECHO_TICKS = 12000
const MON_DRIFT_SECONDS = 0.12

function monFinite (value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function monClamp (value, low, high) {
  return Math.max(low, Math.min(high, value))
}

function monSafeTick (value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(MON_MAX_TIME, Math.round(value)))
}

function monGrade (meta) {
  const raw = meta && typeof meta === 'object' && meta.grade && typeof meta.grade === 'object' ? meta.grade : {}
  const channel = name => {
    const value = Number(raw[name])
    return Number.isFinite(value) ? monClamp(value, 0, 200) : 100
  }
  return { brightness: channel('brightness'), contrast: channel('contrast'), saturation: channel('saturation') }
}

function monFilterStyle (meta) {
  const grade = monGrade(meta)
  return 'brightness(' + grade.brightness + '%) contrast(' + grade.contrast + '%) saturate(' + grade.saturation + '%)'
}

function monCompileProject (project) {
  const source = project && typeof project === 'object' ? project : {}
  const assets = Array.isArray(source.assets) ? source.assets : []
  const tracks = Array.isArray(source.tracks) ? source.tracks : []
  const clips = Array.isArray(source.clips) ? source.clips : []
  const assetsById = new Map()
  for (const asset of assets) {
    if (asset && typeof asset.id === 'string') assetsById.set(asset.id, asset)
  }
  const trackById = new Map()
  const lanes = new Map()
  for (const track of tracks) {
    if (!track || typeof track.id !== 'string') continue
    trackById.set(track.id, track)
    lanes.set(track.id, [])
  }
  const clipById = new Map()
  let duration = 0
  for (const clip of clips) {
    if (!clip || typeof clip.id !== 'string' || typeof clip.trackId !== 'string') continue
    const lane = lanes.get(clip.trackId)
    if (!lane) continue
    lane.push(clip)
    clipById.set(clip.id, clip)
    duration = Math.max(duration, monFinite(clip.start, 0) + Math.max(0, monFinite(clip.duration, 0)))
  }
  for (const lane of lanes.values()) {
    lane.sort((a, b) => monFinite(a.start, 0) - monFinite(b.start, 0))
  }
  const visualTrack = tracks.find(track => track && track.kind === 'video') || null
  const rawCaptions = source.meta && Array.isArray(source.meta.captions) ? source.meta.captions : []
  const captions = []
  for (let index = 0; index < rawCaptions.length; index++) {
    const caption = rawCaptions[index]
    if (!caption || typeof caption !== 'object' || typeof caption.text !== 'string' || caption.text.length === 0) continue
    const at = monFinite(caption.at, NaN)
    const end = monFinite(caption.end, NaN)
    if (!Number.isFinite(at) || !Number.isFinite(end) || end <= at) continue
    captions.push({
      id: typeof caption.id === 'string' && caption.id !== '' ? caption.id : 'caption-' + index,
      text: caption.text,
      at,
      end
    })
  }
  captions.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return {
    assetsById,
    trackById,
    clipById,
    lanes,
    tracks,
    visualTrack,
    duration,
    grade: monGrade(source.meta),
    captions
  }
}

function monClipAt (lane, tick) {
  if (!Array.isArray(lane) || lane.length === 0) return null
  let low = 0
  let high = lane.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const clip = lane[middle]
    const start = monFinite(clip.start, 0)
    const end = start + Math.max(0, monFinite(clip.duration, 0))
    if (tick < start) high = middle - 1
    else if (tick >= end) low = middle + 1
    else return clip
  }
  return null
}

function monActiveVisual (index, tick, hidden) {
  if (!index || hidden || !index.visualTrack) return null
  const lane = index.lanes.get(index.visualTrack.id)
  const clip = monClipAt(lane, tick)
  if (!clip) return null
  const asset = index.assetsById.get(clip.assetId)
  if (!asset || (asset.kind !== 'image' && asset.kind !== 'video')) return null
  return { clip, track: index.visualTrack, asset }
}

function monGainAt (track, clip, tick, options) {
  const opts = options || {}
  if (!track || track.kind !== 'audio' || !clip) return 0
  if (opts.muted) return 0
  if (opts.solo !== null && opts.solo !== undefined && opts.solo !== track.id) return 0
  if (track.muted) return 0
  const trackGain = Math.max(0, monFinite(track.gain, 1))
  const clipGain = Math.max(0, monFinite(clip.gain, 1))
  let gain = trackGain * clipGain
  if (!(gain > 0)) return 0
  const duration = Math.max(0, monFinite(clip.duration, 0))
  const local = monClamp(monFinite(tick, 0) - monFinite(clip.start, 0), 0, duration)
  const fadeIn = Math.max(0, monFinite(clip.fadeIn, 0))
  const fadeOut = Math.max(0, monFinite(clip.fadeOut, 0))
  if (fadeIn > 0) gain *= monClamp(local / fadeIn, 0, 1)
  if (fadeOut > 0) gain *= monClamp((duration - local) / fadeOut, 0, 1)
  return gain
}

function monActiveAudio (index, tick, options) {
  const result = []
  if (!index) return result
  for (const track of index.tracks) {
    if (!track || track.kind !== 'audio') continue
    const clip = monClipAt(index.lanes.get(track.id), tick)
    if (!clip) continue
    const asset = index.assetsById.get(clip.assetId) || null
    result.push({ clip, track, asset, gain: monGainAt(track, clip, tick, options) })
  }
  return result
}

function monSourceSeconds (clip, tick) {
  const local = monClamp(
    monFinite(tick, 0) - monFinite(clip && clip.start, 0),
    0,
    Math.max(0, monFinite(clip && clip.duration, 0))
  )
  return Math.max(0, (monFinite(clip && clip.offset, 0) + local) / MON_TICKS_PER_SECOND)
}

function monCaptionsAt (index, tick, showCaptions) {
  if (!index || showCaptions === false) return []
  const result = []
  for (const caption of index.captions) {
    if (tick >= caption.at && tick < caption.end) result.push(caption)
  }
  return result
}

function monBounds (index, range) {
  const fallbackEnd = Math.max(0, monSafeTick(index ? index.duration : 0))
  if (!Array.isArray(range) || range.length < 2) return { start: 0, end: fallbackEnd }
  const rawStart = Number(range[0])
  const rawEnd = Number(range[1])
  if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) return { start: 0, end: fallbackEnd }
  const start = monClamp(Math.round(rawStart), 0, MON_MAX_TIME)
  const end = monClamp(Math.round(rawEnd), 0, MON_MAX_TIME)
  if (!(end > start)) return { start: 0, end: fallbackEnd }
  return { start, end }
}

function monPlayStart (tick, bounds) {
  const safe = monSafeTick(tick)
  if (safe < bounds.start || safe >= bounds.end) return bounds.start
  return safe
}

function monAdvanceTime (candidate, bounds, loop) {
  if (!(bounds.end > bounds.start)) return { tick: bounds.start, ended: true, looped: false }
  if (!Number.isFinite(candidate) || candidate < bounds.start) {
    return { tick: bounds.start, ended: false, looped: false }
  }
  if (candidate < bounds.end) {
    return {
      tick: Math.max(bounds.start, Math.min(bounds.end - 1, Math.floor(candidate))),
      ended: false,
      looped: false
    }
  }
  if (loop) {
    const span = bounds.end - bounds.start
    const wrapped = bounds.start + ((candidate - bounds.start) % span)
    return {
      tick: Math.max(bounds.start, Math.min(bounds.end - 1, Math.floor(wrapped))),
      ended: false,
      looped: true
    }
  }
  return { tick: bounds.end, ended: true, looped: false }
}

function monIsEcho (value, reported, tolerance) {
  if (!Number.isFinite(value) || !Number.isFinite(reported)) return false
  const limit = Number.isFinite(tolerance) ? Math.max(0, tolerance) : MON_ECHO_TICKS
  return Math.abs(value - reported) <= limit
}

function monFrameKey (index, tick, options) {
  const opts = options || {}
  const visual = monActiveVisual(index, tick, opts.hidden)
  const audio = monActiveAudio(index, tick, { muted: opts.muted, solo: opts.solo })
  const captions = monCaptionsAt(index, tick, opts.showCaptions !== false)
  return [
    visual ? 'v:' + visual.clip.id : 'v:-',
    'a:' + audio.map(entry => entry.clip.id + '@' + entry.track.id).join(','),
    'c:' + captions.map(caption => caption.id + ':' + caption.text).join('|')
  ].join(';')
}

function monAudioIsVideo (asset, clip) {
  if (asset && asset.kind === 'video') return true
  return Boolean(clip && typeof clip.assetId === 'string' && clip.assetId.startsWith('sound_me_'))
}
/* mon:pure:end */

const monStageStyle = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  minWidth: 0,
  minHeight: 0,
  overflow: 'hidden',
  background: '#000',
  lineHeight: 0,
  userSelect: 'none',
  isolation: 'isolate',
  containerType: 'inline-size'
}
const monMediaStyle = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  objectFit: 'contain',
  display: 'block',
  background: '#000',
  pointerEvents: 'none'
}
const monHiddenMediaStyle = {
  position: 'absolute',
  width: '1px',
  height: '1px',
  left: 0,
  top: 0,
  opacity: 0,
  pointerEvents: 'none'
}
const monCaptionsStyle = {
  position: 'absolute',
  left: '6%',
  right: '6%',
  bottom: '6%',
  zIndex: 2,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: '4px',
  textAlign: 'center',
  pointerEvents: 'none',
  lineHeight: 1.35
}
const monCaptionStyle = {
  maxWidth: '92%',
  padding: '4px 10px',
  borderRadius: '6px',
  background: 'rgba(0,0,0,.72)',
  color: '#fff',
  fontSize: 'clamp(13px,4.2cqi,28px)',
  fontWeight: 600,
  lineHeight: 1.35,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  textShadow: '0 1px 2px #000'
}

const monNow = () => (typeof globalThis !== 'undefined' && globalThis.performance && typeof globalThis.performance.now === 'function')
  ? globalThis.performance.now()
  : Date.now()
const monRaf = callback => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(callback) : setTimeout(callback, 16))
const monCancelRaf = id => {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id)
  else clearTimeout(id)
}

function Monitor ({
  project,
  time,
  playing,
  onTime,
  onStop,
  urlFor,
  solo = null,
  muted = false,
  hidden = false,
  loop = false,
  range,
  showCaptions = true,
  onError
}) {
  const [, setFrame] = useState(0)
  const latestRef = useRef(null)
  const indexRef = useRef(null)
  const indexKeyRef = useRef(null)
  const sourceMeta = project && project.meta
  const sourceGrade = sourceMeta && sourceMeta.grade
  const sourceCaptions = sourceMeta && sourceMeta.captions
  if (
    !indexKeyRef.current ||
    indexKeyRef.current.project !== project ||
    indexKeyRef.current.assets !== (project && project.assets) ||
    indexKeyRef.current.tracks !== (project && project.tracks) ||
    indexKeyRef.current.clips !== (project && project.clips) ||
    indexKeyRef.current.meta !== sourceMeta ||
    indexKeyRef.current.grade !== sourceGrade ||
    indexKeyRef.current.captions !== sourceCaptions
  ) {
    indexRef.current = monCompileProject(project)
    indexKeyRef.current = {
      project,
      assets: project && project.assets,
      tracks: project && project.tracks,
      clips: project && project.clips,
      meta: sourceMeta,
      grade: sourceGrade,
      captions: sourceCaptions
    }
  }
  const index = indexRef.current
  latestRef.current = {
    project, index, time, playing, onTime, onStop, urlFor,
    solo, muted, hidden, loop, range, showCaptions, onError
  }

  const initialTick = monSafeTick(time)
  const clockRef = useRef(initialTick)
  const reportedRef = useRef(initialTick)
  const propHandledRef = useRef(time)
  const anchorRef = useRef({ tick: initialTick, perf: 0 })
  const rafRef = useRef(0)
  const activePlayRef = useRef(false)
  const sigRef = useRef('')
  const audioElsRef = useRef(new Map())
  const visualElsRef = useRef(new Map())
  const refCallbacksRef = useRef(new Map())
  const audioRecordsRef = useRef(new Map())
  const audioCtxRef = useRef(null)
  const audioFallbackRef = useRef(false)
  const errorKeysRef = useRef(new Set())
  const visualViewRef = useRef(null)

  const viewTick = playing ? clockRef.current : monSafeTick(time)
  const activeVisual = monActiveVisual(index, viewTick, hidden)
  const activeAudioAll = monActiveAudio(index, viewTick, { muted, solo })
  const activeAudio = playing ? activeAudioAll : []
  const activeCaptions = monCaptionsAt(index, viewTick, showCaptions)
  visualViewRef.current = activeVisual
  const visualClip = activeVisual ? activeVisual.clip : null
  const visualAsset = activeVisual ? activeVisual.asset : null
  const visualId = visualClip ? visualClip.id : ''
  const visualLayoutSig = visualClip
    ? [visualClip.start, visualClip.offset, visualClip.duration, visualAsset && visualAsset.kind].join(':')
    : ''
  const urlOf = assetId => {
    try {
      const lookup = latestRef.current && latestRef.current.urlFor
      const value = typeof lookup === 'function' ? lookup(assetId) : ''
      return typeof value === 'string' ? value : ''
    } catch {
      return ''
    }
  }
  const visualSrc = visualClip ? urlOf(visualClip.assetId) : ''
  const audioEntries = activeAudio.map(entry => {
    const src = urlOf(entry.clip.assetId)
    const assetKind = monAudioIsVideo(entry.asset, entry.clip) ? 'video' : 'audio'
    return { clip: entry.clip, track: entry.track, asset: entry.asset, gain: entry.gain, src, assetKind }
  })
  const audioSig = audioEntries.map(entry => entry.clip.id + '@' + entry.track.id + ':' + entry.assetKind).join('|')
  const audioSrcSig = audioEntries.map(entry => entry.src).join('|')
  const currentSig = monFrameKey(index, viewTick, { muted, solo, hidden, showCaptions })
  sigRef.current = currentSig

  const elementRef = (mapRef, kind, clipId) => {
    const key = kind + ':' + clipId
    let fn = refCallbacksRef.current.get(key)
    if (!fn) {
      let mounted = null
      fn = el => {
        if (el) {
          mounted = el
          mapRef.current.set(clipId, el)
        } else {
          const old = mounted
          mounted = null
          if (old) pauseElement(old)
          if (old && mapRef.current.get(clipId) === old) mapRef.current.delete(clipId)
        }
      }
      refCallbacksRef.current.set(key, fn)
    }
    return fn
  }

  const safeInvoke = (fn, value) => {
    if (typeof fn !== 'function') return
    try { fn(value) } catch { /* a parent callback must not stop media scheduling */ }
  }

  const report = (key, text) => {
    const keys = errorKeysRef.current
    if (keys.has(key)) return
    if (keys.size >= 128) keys.clear()
    keys.add(key)
    const latest = latestRef.current
    if (latest) safeInvoke(latest.onError, text)
  }

  const pauseElement = el => {
    if (!el) return
    try { if (!el.paused) el.pause() } catch { /* detached element */ }
  }

  const pauseAll = () => {
    for (const el of visualElsRef.current.values()) pauseElement(el)
    for (const el of audioElsRef.current.values()) pauseElement(el)
  }

  const stopForFailure = () => {
    const wasPlaying = activePlayRef.current
    activePlayRef.current = false
    if (rafRef.current) {
      try { monCancelRaf(rafRef.current) } catch { /* already cancelled */ }
      rafRef.current = 0
    }
    pauseAll()
    if (wasPlaying) safeInvoke(latestRef.current && latestRef.current.onStop)
  }

  const requestPlay = el => {
    if (!el) return
    const mounted = () => {
      const id = el.getAttribute('data-mon-clip') || ''
      return Boolean(id) && (audioElsRef.current.get(id) === el || visualElsRef.current.get(id) === el)
    }
    try {
      const result = el.play()
      if (result && typeof result.then === 'function') {
        result.catch(error => {
          if (!error || error.name === 'AbortError') return
          if (!activePlayRef.current) return
          if (!mounted()) return
          const id = el.getAttribute('data-mon-clip') || ''
          const blocked = error.name === 'NotAllowedError'
          const text = blocked
            ? monTextPair('La lecture a été bloquée par le navigateur. Relance-la depuis le bouton de lecture.', 'Playback was blocked by the browser. Start it again with the play button.')
            : monTextPair('Lecture impossible pour ce média. Le format ou le décodage natif n’est pas disponible.', 'Playback is unavailable for this media. The format or native decoder is not available.')
          report((blocked ? 'blocked:' : 'play:') + id, text)
          stopForFailure()
        })
      }
    } catch (error) {
      if (error && error.name === 'AbortError') return
      if (!activePlayRef.current) return
      if (!mounted()) return
      const id = el.getAttribute('data-mon-clip') || ''
      report('play:' + id, monTextPair('Lecture impossible pour ce média. Le format ou le décodage natif n’est pas disponible.', 'Playback is unavailable for this media. The format or native decoder is not available.'))
      stopForFailure()
    }
  }

  const syncElement = (el, clipId, tick, force, shouldPlay) => {
    if (!el || el.tagName === 'IMG') return
    const clip = indexRef.current.clipById.get(clipId)
    if (!clip) { pauseElement(el); return }
    const target = monSourceSeconds(clip, tick)
    const ready = el.readyState >= 1
    const current = Number(el.currentTime)
    const drift = Math.abs((Number.isFinite(current) ? current : 0) - target)
    const limit = shouldPlay ? MON_DRIFT_SECONDS : 0.015
    if (ready && (force || drift > limit) && drift > 0.002) {
      try { el.currentTime = target } catch { /* not seekable before metadata */ }
    }
    if (shouldPlay) {
      if (el.playbackRate !== 1) { try { el.playbackRate = 1 } catch { /* read-only */ } }
      if (el.paused) requestPlay(el)
    } else {
      pauseElement(el)
    }
  }

  const ensureAudioContext = () => {
    if (audioCtxRef.current) return audioCtxRef.current
    if (audioFallbackRef.current) return null
    const Ctor = typeof globalThis !== 'undefined' ? (globalThis.AudioContext || globalThis.webkitAudioContext) : null
    if (!Ctor) { audioFallbackRef.current = true; return null }
    try {
      audioCtxRef.current = new Ctor()
      return audioCtxRef.current
    } catch {
      audioFallbackRef.current = true
      return null
    }
  }

  const fallbackNotice = () => {
    report('audio:fallback', monTextPair('Le mixage Web Audio est indisponible ; le volume natif prend le relais.', 'Web Audio mixing is unavailable; using native volume instead.'))
  }

  const resumeAudioContext = () => {
    const context = audioCtxRef.current
    if (!context || context.state !== 'suspended') return
    const blocked = () => {
      if (!activePlayRef.current || audioCtxRef.current !== context || context.state !== 'suspended') return
      report('audio:resume', monTextPair('La lecture audio a été bloquée par le navigateur. Relance la lecture avec le bouton.', 'Audio playback was blocked by the browser. Start playback again with the play button.'))
      stopForFailure()
    }
    try {
      const result = context.resume()
      if (result && typeof result.catch === 'function') result.catch(error => {
        if (error && error.name === 'AbortError') return
        blocked()
      })
    } catch { blocked() }
  }

  const attachAudio = (id, el, makeGraph) => {
    let record = audioRecordsRef.current.get(id)
    if (!record) {
      record = { el, source: null, gainNode: null, fallback: false, src: null }
      audioRecordsRef.current.set(id, record)
    }
    if (makeGraph && !record.gainNode && !record.fallback) {
      const context = ensureAudioContext()
      if (!context) {
        record.fallback = true
        fallbackNotice()
      } else {
        let source = null
        let gainNode = null
        try {
          gainNode = context.createGain()
          source = context.createMediaElementSource(el)
          source.connect(gainNode)
          gainNode.connect(context.destination)
          record.source = source
          record.gainNode = gainNode
        } catch {
          try { if (source) source.disconnect() } catch { /* disconnected */ }
          try { if (gainNode) gainNode.disconnect() } catch { /* disconnected */ }
          if (source) {
            // A created source already owns the element's output. Keep it audible at unity.
            try { source.connect(context.destination) } catch { /* disconnected */ }
            record.source = source
          } else {
            record.source = null
          }
          record.gainNode = null
          record.fallback = true
          fallbackNotice()
        }
      }
    } else if (!makeGraph && audioFallbackRef.current && !record.gainNode) {
      record.fallback = true
    }
    return record
  }

  const disposeAudio = record => {
    if (!record) return
    try { if (record.source) record.source.disconnect() } catch { /* already disconnected */ }
    try { if (record.gainNode) record.gainNode.disconnect() } catch { /* already disconnected */ }
    pauseElement(record.el)
    record.source = null
    record.gainNode = null
  }

  const setRecordGain = (record, el, gain) => {
    const value = Number.isFinite(gain) ? Math.max(0, gain) : 0
    if (record && record.gainNode) {
      try { record.gainNode.gain.value = value } catch { /* context closed */ }
      return
    }
    if (el) {
      try { el.volume = Math.min(1, value) } catch { /* detached element */ }
    }
  }

  const syncVisual = (force, tick, shouldPlay) => {
    const latest = latestRef.current
    const active = monActiveVisual(indexRef.current, tick, latest.hidden)
    for (const [id, el] of visualElsRef.current) {
      if (!active || active.clip.id !== id || active.asset.kind !== 'video') { pauseElement(el); continue }
      if (!el.muted) { try { el.muted = true } catch { /* muted property */ } }
      syncElement(el, id, tick, force, shouldPlay)
    }
  }

  const syncAudio = (force, tick, shouldPlay) => {
    const latest = latestRef.current
    const entries = monActiveAudio(indexRef.current, tick, { muted: latest.muted, solo: latest.solo })
    const byId = new Map(entries.map(entry => [entry.clip.id, entry]))
    for (const [id, el] of audioElsRef.current) {
      const entry = byId.get(id)
      if (!entry) { pauseElement(el); continue }
      let record = audioRecordsRef.current.get(id)
      if (shouldPlay && (!record || (!record.gainNode && !record.fallback))) record = attachAudio(id, el, true)
      syncElement(el, id, tick, force, shouldPlay)
      if (record) setRecordGain(record, el, entry.gain)
    }
  }

  const recordEmit = tick => {
    reportedRef.current = tick
    safeInvoke(latestRef.current && latestRef.current.onTime, tick)
  }

  const updateSignature = tick => {
    const latest = latestRef.current
    const key = monFrameKey(indexRef.current, tick, { muted: latest.muted, solo: latest.solo, hidden: latest.hidden, showCaptions: latest.showCaptions })
    if (key !== sigRef.current) {
      sigRef.current = key
      setFrame(value => value + 1)
    }
  }

  const startLoop = () => {
    if (rafRef.current) return
    const loopStep = () => {
      rafRef.current = 0
      const latest = latestRef.current
      if (!activePlayRef.current || !latest.playing) return
      const now = monNow()
      const anchor = anchorRef.current
      const candidate = anchor.tick + (now - anchor.perf) * MON_TICKS_PER_MS
      const bounds = monBounds(indexRef.current, latest.range)
      const advance = monAdvanceTime(candidate, bounds, latest.loop)
      if (advance.ended) {
        clockRef.current = advance.tick
        activePlayRef.current = false
        pauseAll()
        recordEmit(advance.tick)
        updateSignature(advance.tick)
        safeInvoke(latest.onStop)
        return
      }
      clockRef.current = advance.tick
      if (advance.looped) anchorRef.current = { tick: advance.tick, perf: now }
      syncVisual(advance.looped, advance.tick, true)
      syncAudio(advance.looped, advance.tick, true)
      recordEmit(advance.tick)
      updateSignature(advance.tick)
      if (activePlayRef.current) rafRef.current = monRaf(loopStep)
    }
    rafRef.current = monRaf(loopStep)
  }

  const onMediaReady = el => {
    if (!el) return
    const latest = latestRef.current
    const indexNow = indexRef.current
    const id = el.getAttribute('data-mon-clip') || ''
    if (!id) return
    const isAudio = audioElsRef.current.get(id) === el
    const isVisual = visualElsRef.current.get(id) === el
    if (!isAudio && !isVisual) return
    const tick = clockRef.current
    const shouldPlay = Boolean(latest.playing && activePlayRef.current)
    if (shouldPlay) {
      if (isAudio) {
        const record = attachAudio(id, el, true)
        const entry = monActiveAudio(indexNow, tick, { muted: latest.muted, solo: latest.solo }).find(item => item.clip.id === id)
        if (entry) setRecordGain(record, el, entry.gain)
        resumeAudioContext()
      }
      syncElement(el, id, tick, true, true)
    } else if (!latest.playing) {
      syncElement(el, id, tick, true, false)
    }
  }

  const onMediaError = el => {
    if (!el) return
    const id = el.getAttribute('data-mon-clip') || ''
    const isAudio = Boolean(id) && audioElsRef.current.get(id) === el
    const isVisual = Boolean(id) && visualElsRef.current.get(id) === el
    const active = visualViewRef.current
    const isImage = el.tagName === 'IMG' && Boolean(active) && active.clip.id === id
    if (!isAudio && !isVisual && !isImage) return
    const code = el.error && el.error.code
    const text = isImage
      ? monTextPair('Impossible d’afficher cette image. Le fichier est peut-être illisible.', 'Unable to display this image. The file may be unreadable.')
      : code === 2
        ? monTextPair('La lecture du média a échoué. Vérifie le fichier ou le stockage local.', 'Loading the media failed. Check the file or local storage.')
        : code === 3
          ? monTextPair('Le décodage du média a échoué. Le navigateur ne peut pas lire ce fichier.', 'Decoding the media failed. The browser cannot play this file.')
          : code === 4
            ? monTextPair('Ce média n’est pas pris en charge par ce navigateur.', 'This media is not supported by this browser.')
            : monTextPair('La lecture du média a échoué.', 'Media playback failed.')
    report('media-error:' + id + ':' + (code || 'image'), text)
    stopForFailure()
  }

  useEffect(() => {
    const latest = latestRef.current
    propHandledRef.current = latest.time
    if (!playing) {
      activePlayRef.current = false
      if (rafRef.current) { monCancelRaf(rafRef.current); rafRef.current = 0 }
      pauseAll()
      const tick = monSafeTick(latest.time)
      clockRef.current = tick
      reportedRef.current = tick
      syncVisual(true, tick, false)
      if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
        try {
          const result = audioCtxRef.current.suspend()
          if (result && typeof result.catch === 'function') result.catch(() => { /* already suspended */ })
        } catch { /* context closed */ }
      }
      return
    }
    const bounds = monBounds(indexRef.current, latest.range)
    const start = monPlayStart(latest.time, bounds)
    clockRef.current = start
    anchorRef.current = { tick: start, perf: monNow() }
    reportedRef.current = start
    activePlayRef.current = true
    syncVisual(true, start, true)
    if (!(bounds.end > bounds.start)) {
      activePlayRef.current = false
      pauseAll()
      safeInvoke(latest.onTime, start)
      safeInvoke(latest.onStop)
      return
    }
    if (start !== monSafeTick(latest.time)) {
      recordEmit(start)
      updateSignature(start)
    }
    startLoop()
    return () => {
      if (rafRef.current) { monCancelRaf(rafRef.current); rafRef.current = 0 }
      activePlayRef.current = false
    }
  }, [playing])

  useEffect(() => {
    if (propHandledRef.current === time) return
    propHandledRef.current = time
    const latest = latestRef.current
    const tick = monSafeTick(time)
    if (latest.playing) {
      if (monIsEcho(tick, reportedRef.current)) return
      clockRef.current = tick
      reportedRef.current = tick
      anchorRef.current = { tick, perf: monNow() }
      activePlayRef.current = true
      syncVisual(true, tick, true)
      syncAudio(true, tick, true)
      updateSignature(tick)
      if (!rafRef.current) startLoop()
    } else {
      clockRef.current = tick
      reportedRef.current = tick
      syncVisual(true, tick, false)
      updateSignature(tick)
    }
  }, [time])

  useEffect(() => {
    const latest = latestRef.current
    syncVisual(true, clockRef.current, Boolean(latest.playing && activePlayRef.current))
  }, [playing, visualId, visualSrc, visualLayoutSig])

  useEffect(() => {
    const latest = latestRef.current
    const elements = audioElsRef.current
    const records = audioRecordsRef.current
    for (const [id, record] of Array.from(records.entries())) {
      if (!elements.has(id)) {
        disposeAudio(record)
        records.delete(id)
      }
    }
    if (!playing) {
      for (const el of elements.values()) pauseElement(el)
      return
    }
    if (!elements.size) return
    const context = ensureAudioContext()
    if (context && context.state === 'suspended') resumeAudioContext()
    const tick = clockRef.current
    const entries = monActiveAudio(indexRef.current, tick, { muted: latest.muted, solo: latest.solo })
    const byId = new Map(entries.map(entry => [entry.clip.id, entry]))
    for (const [id, el] of elements) {
      const entry = byId.get(id)
      if (!entry) { pauseElement(el); continue }
      const record = attachAudio(id, el, true)
      const rawSrc = el.getAttribute('src') || ''
      const changed = record.src !== rawSrc
      record.src = rawSrc
      syncElement(el, id, tick, changed, true)
      setRecordGain(record, el, entry.gain)
    }
  }, [playing, audioSig, audioSrcSig, muted, solo])

  useEffect(() => () => {
    activePlayRef.current = false
    if (rafRef.current) {
      try { monCancelRaf(rafRef.current) } catch { /* already cancelled */ }
      rafRef.current = 0
    }
    pauseAll()
    for (const record of audioRecordsRef.current.values()) disposeAudio(record)
    audioRecordsRef.current.clear()
    const context = audioCtxRef.current
    audioCtxRef.current = null
    if (context && typeof context.close === 'function') {
      try {
        const result = context.close()
        if (result && typeof result.catch === 'function') result.catch(() => { /* already closed */ })
      } catch { /* already closed */ }
    }
  }, [])

  const visualStyle = { ...monMediaStyle, filter: monFilterStyle(project && project.meta) }
  let visualNode = null
  if (visualClip && visualAsset && visualSrc) {
    const clipId = visualClip.id
    const common = {
      key: clipId,
      'data-mon-clip': clipId,
      src: visualSrc,
      draggable: false,
      style: visualStyle,
      onError: event => onMediaError(event.currentTarget)
    }
    if (visualAsset.kind === 'image') {
      visualNode = h('img', { ...common, alt: '', decoding: 'async' })
    } else if (visualAsset.kind === 'video') {
      visualNode = h('video', {
        ...common,
        ref: elementRef(visualElsRef, 'v', clipId),
        muted: true,
        playsInline: true,
        preload: 'metadata',
        controls: false,
        disablePictureInPicture: true,
        onLoadedMetadata: event => onMediaReady(event.currentTarget),
        onLoadedData: event => onMediaReady(event.currentTarget),
        onCanPlay: event => onMediaReady(event.currentTarget)
      })
    }
  }
  const audioNodes = []
  if (playing) {
    for (const entry of audioEntries) {
      if (!entry.src) continue
      const clipId = entry.clip.id
      const common = {
        key: clipId,
        'data-mon-clip': clipId,
        src: entry.src,
        ref: elementRef(audioElsRef, 'a', clipId),
        preload: 'metadata',
        controls: false,
        tabIndex: -1,
        'aria-hidden': true,
        style: monHiddenMediaStyle,
        onLoadedMetadata: event => onMediaReady(event.currentTarget),
        onLoadedData: event => onMediaReady(event.currentTarget),
        onCanPlay: event => onMediaReady(event.currentTarget),
        onError: event => onMediaError(event.currentTarget)
      }
      audioNodes.push(entry.assetKind === 'video'
        ? h('video', { ...common, playsInline: true, disablePictureInPicture: true })
        : h('audio', common))
    }
  }
  return h('div', {
    className: 'mon-monitor',
    style: monStageStyle,
    'aria-label': monTextPair('Aperçu du montage', 'Editing preview')
  },
  visualNode,
  audioNodes,
  activeCaptions.length > 0
    ? h('div', { className: 'mon-captions', style: monCaptionsStyle, 'aria-live': 'off' },
      activeCaptions.map(caption => h('span', { key: caption.id, className: 'mon-caption', dir: 'auto', style: monCaptionStyle }, caption.text)))
    : null)
}
