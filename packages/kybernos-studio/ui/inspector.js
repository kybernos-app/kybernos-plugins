const insTextPair = (fr, en) => kt(fr, en)
const insTicks = 240000
const insMaxTime = 24 * 3600 * insTicks
const insAudioStep = 5
const insLaneDefs = [
  { id: 'a1', fr: 'Voix', en: 'Voices', css: 'var(--s-voice,#b9a6ff)' },
  { id: 'a2', fr: 'Musique', en: 'Music', css: 'var(--s-music,#8bb8ff)' },
  { id: 'a3', fr: 'Bruitages', en: 'SFX', css: 'var(--s-fx,#f2b28f)' }
]
const insIcons = {
  mute: 'M11 5 6 9H2v6h4l5 4V5zM22 9l-6 6m0-6 6 6',
  volume: 'M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18 6a8 8 0 0 1 0 12',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  link: 'M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1',
  unlink: 'M9 15l-2 2a4 4 0 0 1-6-6l2-2M15 9l2-2a4 4 0 0 1 6 6l-2 2M8 2v3M2 8h3M16 19v3M19 16h3',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6',
  play: 'M8 5l11 7-11 7z',
  plus: 'M12 5v14M5 12h14'
}

function insFrame (project) {
  const fps = project && project.fps
  if (!fps || !Number.isInteger(fps.num) || !Number.isInteger(fps.den) || fps.num <= 0 || fps.den <= 0) return null
  const value = insTicks * fps.den / fps.num
  return Number.isInteger(value) && value > 0 ? value : null
}

function insSnap (value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return null
  return Math.round(value / step) * step
}

function insItemId (assetId) {
  return typeof assetId === 'string' && assetId.startsWith('sound_me_') ? assetId.slice(6) : assetId
}

function insItem (items, assetId) {
  const wanted = insItemId(assetId)
  if (!Array.isArray(items)) return null
  return items.find(item => item && (item.id === wanted || item.id === assetId)) || null
}

function insAsset (project, clip) {
  if (!project || !clip || !Array.isArray(project.assets)) return null
  return project.assets.find(asset => asset && asset.id === clip.assetId) || null
}

function insClip (project, clipId) {
  if (!project || !Array.isArray(project.clips)) return null
  return project.clips.find(clip => clip && clip.id === clipId) || null
}

function insTrack (project, trackId) {
  if (!project || !Array.isArray(project.tracks)) return null
  return project.tracks.find(track => track && track.id === trackId) || null
}

function insGroup (project, clip) {
  if (!clip) return []
  const group = [clip]
  if (clip.linkedId !== null && clip.linkedId !== undefined) {
    const peer = insClip(project, clip.linkedId)
    if (peer) group.push(peer)
  }
  return group
}

function insStep (project, clip) {
  const group = insGroup(project, clip)
  const hasVideo = group.some(item => {
    const track = insTrack(project, item.trackId)
    return track && track.kind === 'video'
  })
  return hasVideo ? insFrame(project) : insAudioStep
}

function insGroupLocked (project, group) {
  return (Array.isArray(group) ? group : []).some(item => {
    const track = insTrack(project, item.trackId)
    return !!(track && track.locked)
  })
}

function insLanes (project) {
  const tracks = project && Array.isArray(project.tracks) ? project.tracks : []
  const known = new Set(insLaneDefs.map(lane => lane.id))
  const lanes = insLaneDefs.map(def => {
    const track = tracks.find(item => item && item.id === def.id) || null
    return { ...def, track, missing: !track }
  })
  const extras = tracks.filter(track => track && track.kind === 'audio' && !known.has(track.id))
  extras.forEach((track, index) => {
    lanes.push({
      id: track.id,
      fr: 'Piste ' + (index + 4),
      en: 'Track ' + (index + 4),
      css: 'var(--s-accent,#e4fa8b)',
      track,
      missing: false
    })
  })
  return lanes
}

function insTrackLabel (trackId, translate) {
  const t = (fr, en) => typeof translate === 'function' ? translate(fr, en) : en
  const def = insLaneDefs.find(lane => lane.id === trackId)
  if (def) return t(def.fr, def.en)
  if (trackId === 'v1') return t('Vidéo', 'Video')
  if (typeof trackId === 'string' && /^a\d+$/.test(trackId)) return t('Piste ' + trackId.slice(1), 'Track ' + trackId.slice(1))
  return t('Piste audio', 'Audio track')
}

function insKindLabel (kind, translate) {
  const t = (fr, en) => typeof translate === 'function' ? translate(fr, en) : en
  if (kind === 'image') return t('Image', 'Image')
  if (kind === 'audio') return t('Audio', 'Audio')
  return t('Vidéo', 'Video')
}

function insClipName (project, clip, items, translate) {
  const t = (fr, en) => typeof translate === 'function' ? translate(fr, en) : en
  const item = clip ? insItem(items, clip.assetId) : null
  if (item && typeof item.name === 'string' && item.name.trim()) return item.name
  const asset = insAsset(project, clip)
  return asset ? insKindLabel(asset.kind, t) : t('Clip', 'Clip')
}

function insFpsText (project) {
  const fps = project && project.fps
  if (!fps || !Number.isFinite(fps.num) || !Number.isFinite(fps.den) || fps.den <= 0) return ''
  return String(Math.round((fps.num / fps.den) * 1000) / 1000)
}

function insClock (ticks) {
  if (!Number.isFinite(ticks)) return ''
  const ms = Math.max(0, Math.round(ticks / 240))
  const hours = Math.floor(ms / 3600000)
  const minutes = Math.floor(ms / 60000) % 60
  const seconds = Math.floor(ms / 1000) % 60
  const rest = ms % 1000
  return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0') + '.' + String(rest).padStart(3, '0')
}

function insSecondsText (ticks) {
  if (!Number.isFinite(ticks)) return ''
  const seconds = ticks / insTicks
  return seconds.toFixed(6).replace(/\.?0+$/, '') || '0'
}

function insParseSeconds (value, step, base) {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().replace(',', '.') : ''
  if (!raw) return null
  const seconds = Number(raw)
  if (!Number.isFinite(seconds) || seconds < 0) return null
  if (step !== undefined && step !== null && (!Number.isFinite(step) || step <= 0)) return null
  let ticks = Math.round(seconds * insTicks)
  if (step) {
    const anchor = Number.isFinite(base) ? base : 0
    ticks = anchor + Math.round((ticks - anchor) / step) * step
  }
  if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > insMaxTime) return null
  return ticks
}

function insNumberText (value) {
  if (!Number.isFinite(value)) return ''
  return String(Math.round(value * 100) / 100)
}

function insGainPercent (gain) {
  if (!Number.isFinite(gain)) return null
  return Math.round(gain * 10000) / 100
}

function insGainFromPercent (percent) {
  if (!Number.isFinite(percent) || percent < 0 || percent > 400) return null
  return Math.round(percent * 100) / 10000
}

function insReason (code, translate) {
  const t = (fr, en) => typeof translate === 'function' ? translate(fr, en) : en
  if (code === 'locked') return t('Cette piste est verrouillée. Déverrouille-la pour modifier le clip.', 'This track is locked. Unlock it to edit the clip.')
  if (code === 'off_grid') return t('La valeur doit être alignée sur une image ou une milliseconde.', 'The value must be aligned to a frame or a millisecond.')
  if (code === 'range') return t('Le clip dépasserait les limites de la timeline (24 h max).', 'The clip would go past the timeline limits (24 h max).')
  if (code === 'source_bounds') return t('Cette plage dépasse la durée du média source.', 'This range exceeds the source media duration.')
  if (code === 'overlap') return t('Un autre clip occupe déjà cette place sur la piste.', 'Another clip already occupies this spot on the track.')
  if (code === 'invalid_duration') return t('La durée doit être supérieure à zéro.', 'Duration must be greater than zero.')
  if (code === 'invalid_time') return t('Cette valeur de temps n’est pas valide.', 'This time value is invalid.')
  if (code === 'invalid_gain') return t('Le volume doit être compris entre 0 et 400 %.', 'Volume must be between 0% and 400%.')
  if (code === 'invalid_fade') return t('Les fondus dépassent la durée du clip.', 'Fades exceed the clip duration.')
  if (code === 'not_audio') return t('Ce réglage est réservé aux pistes audio.', 'This setting is for audio tracks only.')
  if (code === 'already_linked') return t('Ce clip est déjà lié.', 'This clip is already linked.')
  if (code === 'not_linked') return t('Ce clip n’est pas lié.', 'This clip is not linked.')
  if (code === 'invalid_link') return t('Ces clips ne peuvent pas être liés : ils doivent avoir le même début et la même durée.', 'These clips cannot be linked: they must share the same start and duration.')
  if (code === 'missing_asset') return t('Le média source de ce clip est introuvable.', 'The source media for this clip is missing.')
  if (code === 'missing_track') return t('La piste de ce clip est introuvable.', 'The clip’s track is missing.')
  if (code === 'invalid_clip') return t('Ce clip n’est plus disponible. Recharge le projet.', 'This clip is no longer available. Reload the project.')
  if (code === 'unsupported_rate') return t('La cadence du projet n’est pas prise en charge.', 'The project frame rate is not supported.')
  if (code === 'track_in_use') return t('Cette piste contient encore des clips.', 'This track still contains clips.')
  if (code === 'commit_failed') return t('Modification non enregistrée. Réessaie.', 'Change not saved. Try again.')
  return t('Action impossible. Vérifie la valeur et réessaie.', 'Could not complete the action. Check the value and try again.')
}

function insCheckState (project, group, start, duration, delta) {
  if (!Number.isSafeInteger(start) || start < 0 || start + duration > insMaxTime) return 'range'
  if (!Number.isSafeInteger(duration) || duration <= 0) return 'invalid_duration'
  const groupIds = new Set(group.map(item => item.id))
  for (const item of group) {
    const track = insTrack(project, item.trackId)
    const asset = insAsset(project, item)
    if (!track) return 'missing_track'
    if (!asset) return 'missing_asset'
    const offset = item.offset + delta
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + duration > asset.duration) return 'source_bounds'
    if (track.kind === 'audio' && duration < 5) return 'invalid_duration'
    if (track.kind === 'video') {
      const frame = insFrame(project)
      if (!frame) return 'unsupported_rate'
      if (start % frame !== 0 || duration % frame !== 0 || offset % frame !== 0) return 'off_grid'
    }
    const others = Array.isArray(project.clips) ? project.clips.filter(other => other && other.trackId === track.id && !groupIds.has(other.id)) : []
    for (const other of others) {
      if (start < other.start + other.duration && other.start < start + duration) return 'overlap'
    }
  }
  return null
}

function insTargetValid (project, clipId, target) {
  const clip = insClip(project, clipId)
  if (!clip) return 'invalid_clip'
  const track = insTrack(project, clip.trackId)
  if (!track) return 'missing_track'
  const group = insGroup(project, clip)
  if (clip.linkedId !== null && clip.linkedId !== undefined && (group.length < 2 || group[1].linkedId !== clip.id)) return 'invalid_link'
  if (insGroupLocked(project, group)) return 'locked'
  if (!target || !Number.isSafeInteger(target.start) || !Number.isSafeInteger(target.offset) || !Number.isSafeInteger(target.duration)) return 'invalid_time'
  if (target.duration <= 0) return 'invalid_duration'
  const step = insStep(project, clip)
  if (!step) return 'unsupported_rate'
  const delta = target.offset - clip.offset
  if (!Number.isSafeInteger(delta)) return 'invalid_time'
  if (target.start % step !== 0 || target.duration % step !== 0 || delta % step !== 0) return 'off_grid'
  return insCheckState(project, group, target.start, target.duration, delta)
}

function insClipCommands (project, clipId, target) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  const error = insTargetValid(project, clipId, target)
  if (error) return { ok: false, error }
  const group = insGroup(project, clip)
  const delta = target.offset - clip.offset
  if (target.start === clip.start && delta === 0 && target.duration === clip.duration) return { ok: true, commands: [], adjustedFades: false }
  const commands = []
  let adjustedFades = false
  if (target.duration !== clip.duration) {
    for (const item of group) {
      const track = insTrack(project, item.trackId)
      if (!track || track.kind !== 'audio') continue
      const fadeIn = Math.min(item.fadeIn, target.duration)
      const fadeOut = Math.min(item.fadeOut, target.duration - fadeIn)
      if (fadeIn !== item.fadeIn || fadeOut !== item.fadeOut) {
        commands.push({ type: 'clip.fade', id: item.id, fadeIn, fadeOut })
        adjustedFades = true
      }
    }
  }
  const trimNeeded = delta !== 0 || target.duration !== clip.duration
  if (trimNeeded) {
    const trimStart = clip.start + delta
    const trimCommand = { type: 'clip.trim', id: clip.id, start: trimStart, duration: target.duration }
    const trimError = insCheckState(project, group, trimStart, target.duration, delta)
    if (trimError === null) {
      commands.push(trimCommand)
      if (target.start !== trimStart) commands.push({ type: 'clip.move', id: clip.id, start: target.start })
    } else {
      const moveStart = target.start - delta
      const moveError = insCheckState(project, group, moveStart, clip.duration, 0)
      if (moveError !== null) return { ok: false, error: moveError }
      commands.push({ type: 'clip.move', id: clip.id, start: moveStart })
      commands.push({ type: 'clip.trim', id: clip.id, start: target.start, duration: target.duration })
    }
  } else if (target.start !== clip.start) {
    commands.push({ type: 'clip.move', id: clip.id, start: target.start })
  }
  return { ok: true, commands, adjustedFades }
}

function insClipGainCommands (project, clipId, percent) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  const track = insTrack(project, clip.trackId)
  if (!track) return { ok: false, error: 'missing_track' }
  if (track.kind !== 'audio') return { ok: false, error: 'not_audio' }
  if (track.locked) return { ok: false, error: 'locked' }
  const gain = insGainFromPercent(percent)
  if (gain === null) return { ok: false, error: 'invalid_gain' }
  if (clip.gain === gain) return { ok: true, commands: [] }
  return { ok: true, commands: [{ type: 'clip.gain', id: clip.id, gain }] }
}

function insClipFadeCommands (project, clipId, fadeIn, fadeOut) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  const track = insTrack(project, clip.trackId)
  if (!track) return { ok: false, error: 'missing_track' }
  if (track.kind !== 'audio') return { ok: false, error: 'not_audio' }
  if (track.locked) return { ok: false, error: 'locked' }
  if (!Number.isSafeInteger(fadeIn) || !Number.isSafeInteger(fadeOut) || fadeIn < 0 || fadeOut < 0 || fadeIn + fadeOut > clip.duration) return { ok: false, error: 'invalid_fade' }
  if (clip.fadeIn === fadeIn && clip.fadeOut === fadeOut) return { ok: true, commands: [] }
  return { ok: true, commands: [{ type: 'clip.fade', id: clip.id, fadeIn, fadeOut }] }
}

function insLinkCandidates (project, clipId) {
  const clip = insClip(project, clipId)
  if (!clip || (clip.linkedId !== null && clip.linkedId !== undefined)) return []
  const track = insTrack(project, clip.trackId)
  if (!track) return []
  return (Array.isArray(project.clips) ? project.clips : []).filter(other => {
    if (!other || other.id === clip.id || (other.linkedId !== null && other.linkedId !== undefined)) return false
    const peerTrack = insTrack(project, other.trackId)
    if (!peerTrack || peerTrack.kind === track.kind || peerTrack.locked) return false
    return other.start === clip.start && other.duration === clip.duration
  }).sort((a, b) => String(a.trackId).localeCompare(String(b.trackId)) || String(a.id).localeCompare(String(b.id)))
}

function insLinkPlan (project, clipId, otherId) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  if (clip.linkedId !== null && clip.linkedId !== undefined) return { ok: false, error: 'already_linked' }
  if (insGroupLocked(project, [clip])) return { ok: false, error: 'locked' }
  const other = insClip(project, otherId)
  if (!other || other.id === clip.id) return { ok: false, error: 'invalid_link' }
  if (other.linkedId !== null && other.linkedId !== undefined) return { ok: false, error: 'already_linked' }
  const track = insTrack(project, clip.trackId)
  const peerTrack = insTrack(project, other.trackId)
  if (!track || !peerTrack) return { ok: false, error: 'missing_track' }
  if (peerTrack.locked) return { ok: false, error: 'locked' }
  if (track.kind === peerTrack.kind) return { ok: false, error: 'invalid_link' }
  if (other.start !== clip.start || other.duration !== clip.duration) return { ok: false, error: 'invalid_link' }
  return { ok: true, commands: [{ type: 'clip.link', id: clip.id, otherId: other.id }] }
}

function insUnlinkPlan (project, clipId) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  if (clip.linkedId === null || clip.linkedId === undefined) return { ok: false, error: 'not_linked' }
  const peer = insClip(project, clip.linkedId)
  if (!peer) return { ok: false, error: 'invalid_link' }
  if (insGroupLocked(project, [clip, peer])) return { ok: false, error: 'locked' }
  return { ok: true, commands: [{ type: 'clip.unlink', id: clip.id }] }
}

function insLiftPlan (project, clipId) {
  const clip = insClip(project, clipId)
  if (!clip) return { ok: false, error: 'invalid_clip' }
  const group = insGroup(project, clip)
  if (clip.linkedId !== null && clip.linkedId !== undefined && group.length < 2) return { ok: false, error: 'invalid_link' }
  if (insGroupLocked(project, group)) return { ok: false, error: 'locked' }
  return { ok: true, commands: [{ type: 'clip.lift', id: clip.id }] }
}

function insMixCommands (project, trackId, patch) {
  if (!project || typeof trackId !== 'string' || !/^[a-zA-Z0-9_-]{1,96}$/.test(trackId)) return { ok: false, error: 'invalid_track' }
  const existing = insTrack(project, trackId)
  if (existing && existing.kind !== 'audio') return { ok: false, error: 'not_audio' }
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'invalid_request' }
  const keys = ['gain', 'muted', 'locked'].filter(key => Object.hasOwn(patch, key))
  if (keys.length !== 1) return { ok: false, error: 'invalid_request' }
  const key = keys[0]
  const value = patch[key]
  if (key === 'gain' && (!Number.isFinite(value) || value < 0 || value > 4)) return { ok: false, error: 'invalid_gain' }
  if (key === 'muted' && typeof value !== 'boolean') return { ok: false, error: 'invalid_request' }
  if (key === 'locked' && typeof value !== 'boolean') return { ok: false, error: 'invalid_request' }
  if (existing && existing.locked && key !== 'locked') return { ok: false, error: 'locked' }
  const commandType = key === 'gain' ? 'track.gain' : key === 'muted' ? 'track.mute' : 'track.lock'
  if (existing) {
    if (existing[key] === value) return { ok: true, commands: [] }
    return { ok: true, commands: [{ type: commandType, id: trackId, [key]: value }] }
  }
  const commands = [{ type: 'track.addAudio', id: trackId }]
  if (key === 'locked' && value === false) return { ok: true, commands }
  commands.push({ type: commandType, id: trackId, [key]: value })
  return { ok: true, commands }
}

const insStyle = `
.sv7 .in-panel{display:flex;flex-direction:column;gap:12px;min-width:0;container-type:inline-size;color:var(--s-text,#f6f5f2);font-size:13px;line-height:1.45;-webkit-font-smoothing:antialiased}
.sv7 .in-panel *{box-sizing:border-box}
.sv7 .in-panel button,.sv7 .in-panel input,.sv7 .in-panel select{font:inherit;color:inherit}
.sv7 .in-panel button{cursor:pointer}
.sv7 .in-panel button:disabled{opacity:.42;cursor:default}
.sv7 .in-panel :is(button,input,select):focus-visible{outline:2px solid var(--s-accent,#e4fa8b);outline-offset:2px}
.sv7 .in-stack{display:flex;flex-direction:column;gap:14px;min-width:0}
.sv7 .in-section{display:flex;flex-direction:column;gap:8px;min-width:0}
.sv7 .in-title{margin:0;font-size:11px;font-weight:650;letter-spacing:.08em;color:var(--s-dim,#b6b5bd)}
.sv7 .in-card{border:1px solid var(--s-line,#333338);border-radius:10px;background:var(--s-panel,#202023);padding:12px;min-width:0}
.sv7 .in-summary{display:grid;gap:7px}
.sv7 .in-summarytop{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.sv7 .in-kind{font-size:11px;font-weight:650;color:var(--s-dim,#b6b5bd);letter-spacing:.04em}
.sv7 .in-badge{display:inline-flex;align-items:center;min-height:22px;padding:2px 7px;border:1px solid var(--s-line,#333338);border-radius:999px;background:var(--s-bg,#19191c);color:var(--s-dim,#b6b5bd);font-size:10.5px;font-weight:600;white-space:nowrap}
.sv7 .in-badge.in-missing{color:var(--s-accent,#e4fa8b)}
.sv7 .in-name{margin:0;font-size:14px;line-height:1.35;font-weight:650;overflow-wrap:anywhere}
.sv7 .in-meta{margin:0;font-size:11.5px;color:var(--s-dim,#b6b5bd);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.sv7 .in-hint{margin:0;font-size:11.5px;color:var(--s-dim,#b6b5bd);overflow-wrap:anywhere}
.sv7 .in-error{margin:0;font-size:11.5px;color:var(--s-fx,#f2b28f);overflow-wrap:anywhere}
.sv7 .in-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;min-width:0}
.sv7 .in-field{display:grid;gap:4px;min-width:0}
.sv7 .in-label{font-size:11.5px;font-weight:600;color:var(--s-dim,#b6b5bd)}
.sv7 .in-inputwrap{display:flex;align-items:center;gap:4px;min-width:0}
.sv7 .in-input,.sv7 .in-select{width:100%;min-width:0;height:36px;padding:0 9px;border:1px solid var(--s-line,#333338);border-radius:8px;background:var(--s-bg,#19191c);color:var(--s-text,#f6f5f2);font-size:13px;font-variant-numeric:tabular-nums}
.sv7 .in-input:hover:not(:disabled),.sv7 .in-select:hover:not(:disabled){border-color:var(--s-dim,#b6b5bd)}
.sv7 .in-input:focus,.sv7 .in-select:focus{border-color:var(--s-accent,#e4fa8b);outline:none}
.sv7 .in-unit{flex:none;font-size:11.5px;color:var(--s-dim,#b6b5bd)}
.sv7 .in-select{padding-right:24px;text-overflow:ellipsis}
.sv7 .in-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:34px;padding:0 10px;border:1px solid var(--s-line,#333338);border-radius:8px;background:transparent;color:var(--s-text,#f6f5f2);font-size:12px;font-weight:600;white-space:nowrap}
.sv7 .in-btn:hover:not(:disabled){background:var(--s-hover,#2a2a2f)}
.sv7 .in-btn.prime,.sv7 .in-panel .prime{background:var(--s-accent,#e4fa8b);border-color:transparent;color:var(--s-ink,#1a1d0d)}
.sv7 .in-btn.prime:hover:not(:disabled),.sv7 .in-panel .prime:hover:not(:disabled){background:var(--s-accent,#e4fa8b);filter:brightness(1.06)}
.sv7 .in-btn.in-danger{color:var(--s-fx,#f2b28f)}
.sv7 .in-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0}
.sv7 .in-notice{display:flex;align-items:flex-start;gap:8px;min-width:0;padding:9px 10px;border:1px solid var(--s-line,#333338);border-radius:9px;background:var(--s-panel,#202023);font-size:12px;overflow-wrap:anywhere}
.sv7 .in-notice.in-lock{border-color:var(--s-fx,#f2b28f)}
.sv7 .in-notice.in-solo-note{border-color:var(--s-accent,#e4fa8b);align-items:center;flex-wrap:wrap}
.sv7 .in-grow{display:grid;gap:3px;min-width:0;flex:1 1 120px}
.sv7 .in-lane{display:grid;gap:9px;min-width:0;border-left:3px solid var(--in-color,var(--s-line,#333338));padding:11px 11px 11px 12px;border-radius:9px;background:var(--s-panel,#202023);border-top:1px solid var(--s-line,#333338);border-right:1px solid var(--s-line,#333338);border-bottom:1px solid var(--s-line,#333338)}
.sv7 .in-lane[data-lane="a1"]{--in-color:var(--s-voice,#b9a6ff)}
.sv7 .in-lane[data-lane="a2"]{--in-color:var(--s-music,#8bb8ff)}
.sv7 .in-lane[data-lane="a3"]{--in-color:var(--s-fx,#f2b28f)}
.sv7 .in-lanehead{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;flex-wrap:wrap}
.sv7 .in-lanename{display:flex;align-items:center;gap:7px;min-width:0;flex-wrap:wrap}
.sv7 .in-dot{width:8px;height:8px;border-radius:50%;background:var(--in-color,var(--s-accent,#e4fa8b));flex:none}
.sv7 .in-lanecontrols{display:grid;gap:8px;min-width:0}
.sv7 .in-lanebtns{display:flex;gap:6px;flex-wrap:wrap;min-width:0}
.sv7 .in-lanebtns .in-btn{flex:1 1 auto}
.sv7 .in-toggle[aria-pressed=true]{border-color:var(--s-accent,#e4fa8b);color:var(--s-accent,#e4fa8b)}
.sv7 .in-solo[aria-pressed=true]{background:var(--s-accent,#e4fa8b);border-color:transparent;color:var(--s-ink,#1a1d0d)}
.sv7 .in-linked{display:grid;gap:6px;min-width:0}
.sv7 .in-linkbox{display:grid;gap:10px;min-width:0}
.sv7 .in-empty{display:grid;gap:6px;padding:16px;border:1px dashed var(--s-line,#333338);border-radius:10px;color:var(--s-dim,#b6b5bd);background:var(--s-panel,#202023);min-width:0}
@container (max-width:260px){.sv7 .in-grid{grid-template-columns:minmax(0,1fr)}.sv7 .in-lanehead{align-items:flex-start}.sv7 .in-actions{width:100%}}
`

function InsTimeField ({ label, ticks, step, min, max, base, onCommit, disabled, busy, ariaLabel }) {
  const [text, setText] = useState(insSecondsText(ticks))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  useEffect(() => { setText(insSecondsText(ticks)); setError('') }, [ticks])
  async function submit () {
    if (disabled || busy || saving) return
    if (text.trim() === insSecondsText(ticks)) {
      setError('')
      return
    }
    const parsed = insParseSeconds(text, step, base)
    if (parsed === null) {
      setError(insReason('off_grid', kt))
      return
    }
    if (parsed === ticks) {
      setText(insSecondsText(ticks))
      setError('')
      return
    }
    setSaving(true)
    setError('')
    const ok = await onCommit(parsed)
    if (!live.current) return
    setSaving(false)
    if (ok === false) {
      setText(insSecondsText(ticks))
      setError(insTextPair('Modification refusée.', 'Change refused.'))
    } else {
      setText(insSecondsText(parsed))
      setError('')
    }
  }
  return h('label', { className: 'in-field' },
    h('span', { className: 'in-label' }, label),
    h('div', { className: 'in-inputwrap' },
      h('input', {
        className: 'in-input',
        type: 'number',
        inputMode: 'decimal',
        step: step / insTicks,
        min: Math.max(0, min) / insTicks,
        max: Math.max(0, max) / insTicks,
        value: text,
        disabled: disabled || busy || saving,
        'aria-label': ariaLabel || label,
        onChange: event => { setText(event.target.value); setError('') },
        onBlur: submit,
        onKeyDown: event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          if (event.key === 'Escape') { setText(insSecondsText(ticks)); setError('') }
        }
      }),
      h('span', { className: 'in-unit', 'aria-hidden': true }, 's')),
    error ? h('small', { className: 'in-error', role: 'alert' }, error) : null)
}

function InsPercentField ({ label, value, onCommit, disabled, busy, ariaLabel }) {
  const [text, setText] = useState(insNumberText(value))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  useEffect(() => { setText(insNumberText(value)); setError('') }, [value])
  async function submit () {
    if (disabled || busy || saving) return
    const parsed = Number(String(text).trim().replace(',', '.'))
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 400) {
      setError(insTextPair('Entre 0 et 400 %.', 'Enter 0 to 400%.'))
      return
    }
    if (parsed === value) {
      setText(insNumberText(value))
      setError('')
      return
    }
    setSaving(true)
    setError('')
    const ok = await onCommit(parsed)
    if (!live.current) return
    setSaving(false)
    if (ok === false) {
      setText(insNumberText(value))
      setError(insTextPair('Modification refusée.', 'Change refused.'))
    } else {
      setText(insNumberText(parsed))
      setError('')
    }
  }
  return h('label', { className: 'in-field' },
    h('span', { className: 'in-label' }, label),
    h('div', { className: 'in-inputwrap' },
      h('input', {
        className: 'in-input',
        type: 'number',
        inputMode: 'decimal',
        step: 1,
        min: 0,
        max: 400,
        value: text,
        disabled: disabled || busy || saving,
        'aria-label': ariaLabel || label,
        onChange: event => { setText(event.target.value); setError('') },
        onBlur: submit,
        onKeyDown: event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
          if (event.key === 'Escape') { setText(insNumberText(value)); setError('') }
        }
      }),
      h('span', { className: 'in-unit', 'aria-hidden': true }, '%')),
    error ? h('small', { className: 'in-error', role: 'alert' }, error) : null)
}

function InsLinkSection ({ project, items, clip, locked, working, applyPlan, run, setError, setNotice }) {
  const [choice, setChoice] = useState('')
  const peer = clip.linkedId === null || clip.linkedId === undefined ? null : insClip(project, clip.linkedId)
  if (peer) {
    const plan = insUnlinkPlan(project, clip.id)
    return h('div', { className: 'in-section' },
      h('h3', { className: 'in-title' }, insTextPair('Liaison', 'Link')),
      h('div', { className: 'in-card in-linked' },
        h('span', { className: 'in-meta' }, insTextPair('Lié à', 'Linked to')),
        h('strong', { className: 'in-name', dir: 'auto' }, insClipName(project, peer, items, kt)),
        h('span', { className: 'in-meta' }, insTrackLabel(peer.trackId, kt)),
        h('div', { className: 'in-actions' },
          h('button', {
            type: 'button',
            className: 'in-btn',
            disabled: working || !plan.ok,
            onClick: async () => {
              if (!plan.ok) { setError(insReason(plan.error, kt)); return }
              const ok = await run(plan.commands)
              if (ok) setNotice(insTextPair('Clips déliés.', 'Clips unlinked.'))
            }
          }, icon(insIcons.unlink, 15), insTextPair('Délier', 'Unlink')))))
  }
  const candidates = insLinkCandidates(project, clip.id)
  const chosen = candidates.some(candidate => candidate.id === choice) ? choice : candidates[0] ? candidates[0].id : ''
  if (!candidates.length) {
    return h('div', { className: 'in-section' },
      h('h3', { className: 'in-title' }, insTextPair('Liaison', 'Link')),
      h('p', { className: 'in-hint' }, insTextPair('Aucun clip compatible : il faut un clip non lié, sur une autre piste, avec le même début et la même durée.', 'No compatible clip: it must be unlinked, on another track, with the same start and duration.')))
  }
  return h('div', { className: 'in-section' },
    h('h3', { className: 'in-title' }, insTextPair('Liaison', 'Link')),
    h('div', { className: 'in-card in-linkbox' },
      h('label', { className: 'in-field' },
        h('span', { className: 'in-label' }, insTextPair('Lier à', 'Link to')),
        h('select', {
          className: 'in-select',
          value: chosen,
          disabled: working || locked,
          onChange: event => setChoice(event.target.value)
        }, candidates.map(candidate => h('option', { key: candidate.id, value: candidate.id },
          insClipName(project, candidate, items, kt) + ' · ' + insTrackLabel(candidate.trackId, kt))))),
      h('div', { className: 'in-actions' },
        h('button', {
          type: 'button',
          className: 'in-btn prime',
          disabled: working || locked,
          onClick: async () => {
            const plan = insLinkPlan(project, clip.id, chosen)
            if (!plan.ok) { setError(insReason(plan.error, kt)); return }
            const ok = await run(plan.commands)
            if (ok) setNotice(insTextPair('Clips liés.', 'Clips linked.'))
          }
        }, icon(insIcons.link, 15), insTextPair('Lier', 'Link')))))
}

function InsClip ({ project, items, clipId, working, applyClip, applyPlan, run, seek, setError, setNotice }) {
  const clip = insClip(project, clipId)
  if (!clip) {
    return h('div', { className: 'in-empty' },
      h('strong', null, insTextPair('Aucun clip sélectionné', 'No clip selected')),
      h('span', { className: 'in-hint' }, insTextPair('Choisis un clip sur la timeline pour régler son timing, son audio et ses liaisons.', 'Select a clip on the timeline to adjust its timing, audio and links.')))
  }
  const track = insTrack(project, clip.trackId)
  const asset = insAsset(project, clip)
  if (!track || !asset) {
    return h('div', { className: 'in-empty' },
      h('strong', null, insTextPair('Clip indisponible', 'Clip unavailable')),
      h('span', { className: 'in-hint' }, insReason(!track ? 'missing_track' : 'missing_asset', kt)))
  }
  const group = insGroup(project, clip)
  const locked = insGroupLocked(project, group)
  const step = insStep(project, clip) || insAudioStep
  const name = insClipName(project, clip, items, kt)
  const isAudio = track.kind === 'audio'
  const sourceOut = clip.offset + clip.duration
  const maxStart = Math.max(0, insMaxTime - clip.duration)
  const maxDuration = Math.max(step, Math.min(insMaxTime - clip.start, asset.duration - clip.offset))
  const maxSourceIn = Math.max(0, sourceOut - step)
  const maxSourceOut = Math.max(step, asset.duration)
  const disabled = working || locked
  const hint = asset.kind === 'image'
    ? insTextPair('Image : durée jusqu’à 24 h, alignée sur les images du projet.', 'Image: duration up to 24 h, aligned to project frames.')
    : isAudio
      ? insTextPair('Précision audio : 1 échantillon (48 kHz).', 'Audio precision: 1 sample (48 kHz).')
      : insTextPair('Aligné sur les images du projet (' + insFpsText(project) + ' i/s).', 'Aligned to project frames (' + insFpsText(project) + ' fps).')
  const unlockCommands = group.map(item => insTrack(project, item.trackId)).filter(t => t && t.locked).map(t => ({ type: 'track.lock', id: t.id, locked: false }))
  return h('div', { className: 'in-stack' },
    h('div', { className: 'in-card in-summary' },
      h('div', { className: 'in-summarytop' },
        h('span', { className: 'in-kind' }, insKindLabel(asset.kind, kt)),
        h('span', { className: 'in-badge' }, insTrackLabel(clip.trackId, kt))),
      h('strong', { className: 'in-name', dir: 'auto' }, name),
      h('p', { className: 'in-meta' }, insTextPair('Début ', 'Start ') + insClock(clip.start) + ' · ' + insTextPair('Durée ', 'Duration ') + insClock(clip.duration)),
      h('div', { className: 'in-actions' },
        h('button', {
          type: 'button',
          className: 'in-btn',
          disabled: typeof seek !== 'function',
          onClick: () => { if (typeof seek === 'function') seek(clip.start) }
        }, icon(insIcons.play, 15), insTextPair('Lire ici', 'Play from here')))),
    locked ? h('div', { className: 'in-notice in-lock' },
      icon(insIcons.lock, 15),
      h('div', { className: 'in-grow' },
        h('strong', null, insTextPair('Lecture seule', 'Read only')),
        h('span', { className: 'in-hint' }, insTextPair('Une piste de ce clip est verrouillée. Déverrouille-la pour modifier.', 'One of this clip’s tracks is locked. Unlock it to edit.'))),
      h('button', {
        type: 'button',
        className: 'in-btn',
        disabled: working || !unlockCommands.length,
        onClick: async () => {
          const ok = await run(unlockCommands)
          if (ok) setNotice(insTextPair('Piste déverrouillée.', 'Track unlocked.'))
        }
      }, insTextPair('Déverrouiller', 'Unlock'))) : null,
    h('div', { className: 'in-section' },
      h('h3', { className: 'in-title' }, insTextPair('Timing', 'Timing')),
      h('div', { className: 'in-grid' },
        h(InsTimeField, {
          label: insTextPair('Début', 'Start'),
          ticks: clip.start,
          step,
          min: 0,
          max: maxStart,
          disabled,
          busy: working,
          onCommit: ticks => applyClip(clip.id, { start: ticks, offset: clip.offset, duration: clip.duration })
        }),
        h(InsTimeField, {
          label: insTextPair('Durée', 'Duration'),
          ticks: clip.duration,
          step,
          min: step,
          max: maxDuration,
          disabled,
          busy: working,
          onCommit: ticks => applyClip(clip.id, { start: clip.start, offset: clip.offset, duration: ticks })
        }),
        h(InsTimeField, {
          label: insTextPair('Entrée source', 'Source in'),
          ticks: clip.offset,
          step,
          min: 0,
          max: maxSourceIn,
          base: clip.offset,
          disabled,
          busy: working,
          onCommit: ticks => applyClip(clip.id, { start: clip.start, offset: ticks, duration: sourceOut - ticks })
        }),
        h(InsTimeField, {
          label: insTextPair('Sortie source', 'Source out'),
          ticks: sourceOut,
          step,
          min: clip.offset + step,
          max: maxSourceOut,
          base: sourceOut,
          disabled,
          busy: working,
          onCommit: ticks => applyClip(clip.id, { start: clip.start, offset: clip.offset, duration: ticks - clip.offset })
        })),
      h('p', { className: 'in-hint' }, hint)),
    isAudio ? h('div', { className: 'in-section' },
      h('h3', { className: 'in-title' }, insTextPair('Audio du clip', 'Clip audio')),
      h('div', { className: 'in-grid' },
        h(InsPercentField, {
          label: insTextPair('Volume du clip', 'Clip volume'),
          value: insGainPercent(clip.gain),
          disabled,
          busy: working,
          onCommit: percent => applyPlan(insClipGainCommands(project, clip.id, percent))
        }),
        h(InsTimeField, {
          label: insTextPair('Fondu entrant', 'Fade in'),
          ticks: clip.fadeIn,
          step: insAudioStep,
          min: 0,
          max: clip.duration,
          disabled,
          busy: working,
          onCommit: ticks => applyPlan(insClipFadeCommands(project, clip.id, ticks, clip.fadeOut))
        }),
        h(InsTimeField, {
          label: insTextPair('Fondu sortant', 'Fade out'),
          ticks: clip.fadeOut,
          step: insAudioStep,
          min: 0,
          max: clip.duration,
          disabled,
          busy: working,
          onCommit: ticks => applyPlan(insClipFadeCommands(project, clip.id, clip.fadeIn, ticks))
        })),
      h('p', { className: 'in-hint' }, insTextPair('Fondu entrant + sortant ≤ durée du clip.', 'Fade in + fade out ≤ clip duration.'))) : null,
    h(InsLinkSection, { project, items, clip, locked, working, applyPlan, run, setError, setNotice }),
    h('div', { className: 'in-section' },
      h('button', {
        type: 'button',
        className: 'in-btn in-danger',
        disabled: working || !insLiftPlan(project, clip.id).ok,
        onClick: async () => {
          const plan = insLiftPlan(project, clip.id)
          if (!plan.ok) { setError(insReason(plan.error, kt)); return }
          const ok = await run(plan.commands)
          if (ok) setNotice(insTextPair('Clip retiré.', 'Clip removed.'))
        }
      }, icon(insIcons.trash, 15), insTextPair('Retirer le clip', 'Remove clip'))))
}

function InsLane ({ project, lane, solo, setSolo, working, applyPlan, run, setError, setNotice }) {
  const track = lane.track
  const missing = !track
  const gain = track ? track.gain : 1
  const muted = !!(track && track.muted)
  const locked = !!(track && track.locked)
  const label = insTextPair(lane.fr, lane.en)
  const soloOn = solo === lane.id
  const count = (project && Array.isArray(project.clips) ? project.clips : []).filter(clip => clip && clip.trackId === lane.id).length
  async function mix (patch) {
    const plan = insMixCommands(project, lane.id, patch)
    if (!plan.ok) { setError(insReason(plan.error, kt)); return false }
    if (!plan.commands.length) return true
    const ok = await applyPlan(plan)
    if (ok && missing) setNotice(insTextPair('Piste « ' + label + ' » ajoutée au mixage.', '“' + label + '” track added to the mix.'))
    return ok
  }
  return h('div', { className: 'in-lane', 'data-lane': lane.id, style: { '--in-color': lane.css } },
    h('div', { className: 'in-lanehead' },
      h('div', { className: 'in-lanename' },
        h('span', { className: 'in-dot', 'aria-hidden': true }),
        h('strong', null, label),
        missing
          ? h('span', { className: 'in-badge in-missing' }, insTextPair('Piste absente', 'Track missing'))
          : h('span', { className: 'in-meta' }, count ? insTextPair(count + ' clip' + (count > 1 ? 's' : ''), count + ' clip' + (count > 1 ? 's' : '')) : insTextPair('Vide', 'Empty'))),
      h('button', {
        type: 'button',
        className: 'in-btn in-solo',
        'aria-pressed': soloOn,
        disabled: missing || working || typeof setSolo !== 'function',
        onClick: () => { if (typeof setSolo === 'function') setSolo(soloOn ? null : lane.id) }
      }, icon(insIcons.volume, 15), insTextPair('Solo', 'Solo'))),
    h('div', { className: 'in-lanecontrols' },
      h(InsPercentField, {
        label: insTextPair('Volume', 'Volume'),
        value: insGainPercent(gain),
        disabled: working || (!!track && locked),
        busy: working,
        ariaLabel: label + ' — ' + insTextPair('Volume', 'Volume'),
        onCommit: percent => mix({ gain: insGainFromPercent(percent) })
      }),
      h('div', { className: 'in-lanebtns' },
        h('button', {
          type: 'button',
          className: 'in-btn in-toggle',
          'aria-pressed': muted,
          disabled: working || (!!track && locked),
          onClick: () => mix({ muted: !muted })
        }, icon(insIcons.mute, 15), muted ? insTextPair('Muet', 'Muted') : insTextPair('Muet', 'Mute')),
        h('button', {
          type: 'button',
          className: 'in-btn in-toggle',
          'aria-pressed': locked,
          disabled: working,
          onClick: () => mix({ locked: !locked })
        }, icon(insIcons.lock, 15), locked ? insTextPair('Verrouillée', 'Locked') : insTextPair('Verrouiller', 'Lock')))),
    missing ? h('p', { className: 'in-hint' }, insTextPair('Piste créée automatiquement au premier réglage.', 'Track created automatically on first change.')) : null)
}

function InsMix ({ project, solo, setSolo, working, applyPlan, run, setError, setNotice }) {
  const lanes = insLanes(project)
  const soloLane = solo ? lanes.find(lane => lane.id === solo) : null
  return h('div', { className: 'in-stack' },
    solo ? h('div', { className: 'in-notice in-solo-note' },
      icon(insIcons.volume, 15),
      h('span', { className: 'in-grow' },
        h('strong', null, insTextPair('Écoute isolée : ', 'Isolated listening: ') + (soloLane ? insTextPair(soloLane.fr, soloLane.en) : insTrackLabel(solo, kt))),
        h('span', { className: 'in-hint' }, insTextPair('Le solo est temporaire et n’est pas enregistré.', 'Solo is temporary and not saved.'))),
      h('button', {
        type: 'button',
        className: 'in-btn',
        onClick: () => { if (typeof setSolo === 'function') setSolo(null) }
      }, insTextPair('Tout écouter', 'Listen to all'))) : null,
    lanes.map(lane => h(InsLane, {
      key: lane.id,
      project,
      lane,
      solo,
      setSolo,
      working,
      applyPlan,
      run,
      setError,
      setNotice
    })))
}

function Inspector ({ panel, project, items, selected, commit, seek, solo, setSolo, busy, close }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const lock = useRef(false)
  const live = useRef(true)
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  useEffect(() => { setError(''); setNotice('') }, [panel, selected, project && project.id])
  const working = !!busy || pending
  async function run (commands, nextSelectedId) {
    if (lock.current || busy || typeof commit !== 'function' || !Array.isArray(commands) || !commands.length) return false
    lock.current = true
    setPending(true)
    setError('')
    setNotice('')
    try {
      const ok = await commit(commands, nextSelectedId)
      if (!live.current) return false
      if (ok === false) setError(insReason('commit_failed', kt))
      return ok !== false
    } catch (err) {
      if (live.current) {
        const code = err && typeof err === 'object' && typeof err.code === 'string' ? err.code : err && typeof err === 'object' && typeof err.message === 'string' ? err.message : 'commit_failed'
        setError(insReason(code, kt))
      }
      return false
    } finally {
      lock.current = false
      if (live.current) setPending(false)
    }
  }
  async function applyPlan (plan) {
    if (!plan || !plan.ok) {
      setNotice('')
      if (plan) setError(insReason(plan.error, kt))
      return false
    }
    if (!plan.commands.length) return true
    return run(plan.commands)
  }
  async function applyClip (clipId, target) {
    const plan = insClipCommands(project, clipId, target)
    if (!plan.ok) {
      setNotice('')
      setError(insReason(plan.error, kt))
      return false
    }
    if (!plan.commands.length) return true
    const ok = await run(plan.commands)
    if (ok && plan.adjustedFades) setNotice(insTextPair('Les fondus ont été ajustés pour tenir dans la nouvelle durée.', 'Fades were adjusted to fit the new duration.'))
    return ok
  }
  let content
  if (!project) {
    content = h('div', { className: 'in-empty' }, h('span', { className: 'in-hint' }, insTextPair('Aucun projet ouvert.', 'No project open.')))
  } else if (panel === 'mix') {
    content = h(InsMix, { key: 'mix:' + project.id, project, solo, setSolo, working, applyPlan, run, setError, setNotice })
  } else {
    content = h(InsClip, {
      key: 'clip:' + project.id + ':' + (selected || ''),
      project,
      items,
      clipId: selected,
      working,
      applyClip,
      applyPlan,
      run,
      seek,
      setError,
      setNotice
    })
  }
  return h('div', { className: 'sv7' },
    h('style', null, insStyle),
    h('div', { className: 'in-panel', 'aria-busy': working || undefined },
      error ? h('div', { className: 'in-notice in-lock', role: 'alert' }, icon(insIcons.lock, 15), h('span', { className: 'in-grow' }, error)) : null,
      notice ? h('div', { className: 'in-notice', role: 'status' }, icon(insIcons.plus, 15), h('span', { className: 'in-grow' }, notice)) : null,
      content))
}
