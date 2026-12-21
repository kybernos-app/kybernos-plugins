const trTextPair = (fr, en) => kt(fr, en)
// V7 timeline fragment. This file is concatenated inside build(React): it has no
// imports or exports and uses h, useState/useRef/useEffect, kt and icon from there.
const trTicksPerSecond = 240000
const trMaxTime = 24 * 3600 * trTicksPerSecond
const trMinAudioDuration = trTicksPerSecond / 48000
const trFilmPath = 'M3 5h18v14H3zM7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4'
const trEyePath = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'
const trEyeOffPath = 'M3 3l18 18M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a18 18 0 0 1-3.1 3.9M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8M9.9 9.9a3 3 0 0 0 4.2 4.2'
const trSpeakerPath = 'M11 5 6 9H2v6h4l5 4V5ZM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13'
const trMutePath = 'M11 5 6 9H2v6h4l5 4V5ZM22 9l-6 6M16 9l6 6'
const trLockPath = 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3'
const trUnlockPath = 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 7.5-2'
const trMicPath = 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8'
const trMusicPath = 'M9 18V5l11-2v13M9 9l11-2M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM17 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'
const trFxPath = 'M4 10v4M8 7v10M12 4v16M16 8v8M20 10v4'

const trClamp = (value, low, high) => Math.min(high, Math.max(low, value))

function trFps (fps) {
  if (fps && Number.isFinite(fps.num) && Number.isFinite(fps.den) && fps.num > 0 && fps.den > 0) return fps
  return { num: 25, den: 1 }
}

function trFrameTicks (fps) {
  const f = trFps(fps)
  return trTicksPerSecond * f.den / f.num
}

function trQuantize (ticks, step) {
  if (!Number.isFinite(step) || step <= 0) return ticks
  return Math.round(ticks / step) * step
}

/** mm:ss:ff with frame zero padded. */
function trTime (ticks, fps) {
  const f = trFps(fps)
  const frame = trFrameTicks(f)
  const total = Math.max(0, Math.round(Number(ticks) || 0))
  const seconds = Math.floor(total / trTicksPerSecond)
  const maxFrame = Math.max(0, Math.ceil(f.num / f.den) - 1)
  const frameNumber = Math.min(maxFrame, Math.floor((total % trTicksPerSecond) / frame))
  const minutes = Math.floor(seconds / 60)
  return String(minutes).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0') + ':' + String(frameNumber).padStart(2, '0')
}

/** sound_me_… is the audio alias of media item me_… */
function trMediaId (assetId) {
  if (typeof assetId !== 'string') return ''
  if (assetId.startsWith('sound_')) {
    const rest = assetId.slice(6)
    if (rest.startsWith('me_')) return rest
  }
  return assetId
}

function trAliasIds (assetId) {
  if (typeof assetId !== 'string' || !assetId) return []
  const media = trMediaId(assetId)
  return Array.from(new Set([assetId, media, 'sound_' + media].filter(Boolean)))
}

function trInfoFor (info, assetId) {
  if (!info || typeof info !== 'object') return null
  for (const id of trAliasIds(assetId)) {
    const found = info[id]
    if (found && typeof found === 'object') return found
  }
  return null
}

function trItemFor (items, assetId) {
  if (!Array.isArray(items)) return null
  const aliases = trAliasIds(assetId)
  for (const id of aliases) {
    const found = items.find(item => item && item.id === id)
    if (found) return found
  }
  const media = trMediaId(assetId)
  return items.find(item => item && trMediaId(item.id) === media) || null
}

function trAssetFor (project, assetId) {
  if (!project || !Array.isArray(project.assets)) return null
  const media = trMediaId(assetId)
  return project.assets.find(asset => asset && (asset.id === assetId || trMediaId(asset.id) === media)) || null
}

function trTrackList (project) {
  const existing = new Map((project && Array.isArray(project.tracks) ? project.tracks : []).map(track => [track.id, track]))
  const base = [
    { id: 'v1', kind: 'video', role: 'video' },
    { id: 'a1', kind: 'audio', role: 'voice' },
    { id: 'a2', kind: 'audio', role: 'music' },
    { id: 'a3', kind: 'audio', role: 'sfx' }
  ]
  const tracks = base.map(def => {
    const track = existing.get(def.id)
    return { id: def.id, kind: def.kind, role: def.role, locked: track?.locked === true, muted: track?.muted === true, gain: typeof track?.gain === 'number' ? track.gain : 1, missing: !track }
  })
  for (const track of project?.tracks || []) {
    if (!base.some(def => def.id === track.id)) tracks.push({ ...track, role: 'extra', missing: false })
  }
  return tracks
}

function trTone (role) {
  if (role === 'video') return 'accent'
  if (role === 'music') return 'music'
  if (role === 'sfx') return 'fx'
  return 'voice'
}

function trClipGroup (project, clip) {
  if (!clip) return []
  const peer = clip.linkedId ? (project?.clips || []).find(item => item.id === clip.linkedId) : null
  return peer ? [clip, peer] : [clip]
}

function trGroupLocked (project, clip) {
  const tracks = new Map((project?.tracks || []).map(track => [track.id, track]))
  return trClipGroup(project, clip).some(item => tracks.get(item.trackId)?.locked === true)
}

function trClipKind (project, clip, items) {
  const asset = trAssetFor(project, clip?.assetId)
  const item = trItemFor(items, clip?.assetId)
  const kind = asset?.kind || item?.kind
  if (kind === 'image' || kind === 'audio' || kind === 'video') return kind
  const track = (project?.tracks || []).find(item => item.id === clip?.trackId)
  return track?.kind === 'audio' ? 'audio' : 'video'
}

function trClipName (project, clip, items) {
  const item = trItemFor(items, clip?.assetId)
  const asset = trAssetFor(project, clip?.assetId)
  return item?.name || trMediaId(asset?.id || clip?.assetId || '')
}

/** Fit shows the whole film; leave a short tail for dropping new media. */
function trSpanTicks (project) {
  let end = 0
  for (const clip of project?.clips || []) {
    if (Number.isFinite(clip.start) && Number.isFinite(clip.duration)) end = Math.max(end, clip.start + clip.duration)
  }
  const base = 30 * trTicksPerSecond
  return Math.min(trMaxTime, Math.max(base, end > 0 ? end + 2 * trTicksPerSecond : 0))
}

/** Graduated ruler: labeled major ticks and four minor ticks between them. */
function trRulerTicks (spanTicks, widthPx, fps) {
  const span = Math.max(1, Number(spanTicks) || 1)
  const frame = trFrameTicks(fps)
  const candidates = Array.from(new Set([
    frame, frame * 2, frame * 5, frame * 10,
    trTicksPerSecond, 2 * trTicksPerSecond, 5 * trTicksPerSecond, 10 * trTicksPerSecond,
    15 * trTicksPerSecond, 30 * trTicksPerSecond, 60 * trTicksPerSecond,
    120 * trTicksPerSecond, 300 * trTicksPerSecond, 600 * trTicksPerSecond,
    900 * trTicksPerSecond, 1800 * trTicksPerSecond, 3600 * trTicksPerSecond
  ].filter(value => Number.isFinite(value) && value > 0))).sort((a, b) => a - b)
  const pxPerTick = Math.max(1, Number(widthPx) || 1) / span
  const needed = 68 / pxPerTick
  const step = candidates.find(value => value >= needed) || candidates[candidates.length - 1]
  const major = []
  for (let ticks = 0; ticks <= span && major.length < 500; ticks += step) {
    major.push({ ticks, pct: ticks / span * 100, label: trTime(ticks, fps) })
  }
  const minor = []
  for (const mark of major) {
    for (let part = 1; part < 5; part++) {
      const ticks = mark.ticks + step * part / 5
      if (ticks < span) minor.push({ ticks, pct: ticks / span * 100 })
    }
  }
  return { step, major, minor }
}

function trSnapCandidates (project, clip) {
  const excluded = new Set(trClipGroup(project, clip).map(item => item.id))
  const candidates = [0]
  for (const item of project?.clips || []) {
    if (excluded.has(item.id)) continue
    if (Number.isFinite(item.start)) candidates.push(item.start)
    if (Number.isFinite(item.start) && Number.isFinite(item.duration)) candidates.push(item.start + item.duration)
  }
  return candidates
}

function trSnap (value, candidates, threshold) {
  if (!Number.isFinite(value)) return value
  const limit = Math.max(0, Number(threshold) || 0)
  let best = null
  let distance = limit
  for (const candidate of candidates || []) {
    if (!Number.isFinite(candidate)) continue
    const d = Math.abs(candidate - value)
    if (d <= limit && (best === null || d < distance || (d === distance && candidate < best))) {
      best = candidate
      distance = d
    }
  }
  return best === null ? value : best
}

function trMoveStart (project, clip, start) {
  if (!clip) return 0
  const group = trClipGroup(project, clip)
  const tracks = new Map((project?.tracks || []).map(track => [track.id, track]))
  const hasVideo = group.some(item => tracks.get(item.trackId)?.kind === 'video')
  const step = hasVideo ? trFrameTicks(project?.fps) : 1
  const duration = Number.isFinite(clip.duration) ? clip.duration : 0
  const raw = Number.isFinite(start) ? start : 0
  const quantized = step > 1 ? Math.round(raw / step) * step : Math.round(raw)
  const maxStart = Math.max(0, trMaxTime - duration)
  const limit = step > 1 ? Math.floor(maxStart / step) * step : Math.floor(maxStart)
  return trClamp(quantized, 0, limit)
}

/** Clamp and quantize a trim; returns {start, duration} or null when no valid move exists. */
function trTrim (project, clip, side, delta) {
  if (!clip) return null
  const group = trClipGroup(project, clip)
  const tracks = new Map((project?.tracks || []).map(track => [track.id, track]))
  const assets = new Map((project?.assets || []).map(asset => [asset.id, asset]))
  const hasVideo = group.some(item => tracks.get(item.trackId)?.kind === 'video')
  const step = hasVideo ? trFrameTicks(project?.fps) : 1
  const minDuration = hasVideo ? step : trMinAudioDuration
  const oldStart = clip.start
  const oldDuration = clip.duration
  const members = group.map(item => {
    const asset = assets.get(item.assetId) || trAssetFor(project, item.assetId)
    return { clip: item, assetDuration: asset?.duration }
  })
  let low, high
  if (side === 'left') {
    low = Math.max(-oldStart, ...members.map(member => -member.clip.offset))
    high = oldDuration - minDuration
  } else {
    low = minDuration - oldDuration
    high = Math.min(
      ...members.map(member => Number.isFinite(member.assetDuration) ? member.assetDuration - member.clip.offset - oldDuration : Infinity),
      trMaxTime - oldStart - oldDuration
    )
  }
  if (!Number.isFinite(low)) low = 0
  if (!Number.isFinite(high)) high = 0
  if (high < low) return null
  let change = Number.isFinite(delta) ? delta : 0
  if (step > 1) {
    const lowQ = Math.ceil(low / step) * step
    const highQ = Math.floor(high / step) * step
    if (lowQ > highQ) return null
    change = trClamp(Math.round(change / step) * step, lowQ, highQ)
  } else {
    const lowI = Math.ceil(low)
    const highI = Math.floor(high)
    if (lowI > highI) return null
    change = trClamp(Math.round(change), lowI, highI)
  }
  return {
    start: side === 'left' ? oldStart + change : oldStart,
    duration: side === 'left' ? oldDuration - change : oldDuration + change
  }
}

/** Apply a live move/trim preview to the linked group as the host edit would. */
function trPreviewClips (project, drag) {
  const clips = project?.clips || []
  if (!drag || !drag.id) return clips
  const clip = clips.find(item => item.id === drag.id)
  if (!clip) return clips
  const group = new Set(trClipGroup(project, clip).map(item => item.id))
  const start = Number.isFinite(drag.start) ? drag.start : clip.start
  const duration = Number.isFinite(drag.duration) ? drag.duration : clip.duration
  const delta = start - clip.start
  return clips.map(item => {
    if (!group.has(item.id)) return item
    if (drag.kind === 'move') return { ...item, start }
    return { ...item, start, duration, offset: item.offset + delta }
  })
}

function trWaveBars (widthPx) {
  return Math.max(20, Math.min(96, Math.round((Number(widthPx) || 0) / 3)))
}

/** Sample real normalized peaks for the visible source slice, never synthetic noise. */
function trWavePeaks (peaks, offsetTicks, durationTicks, durationSec, bars) {
  if (!Array.isArray(peaks) || peaks.length === 0 || !Number.isFinite(durationSec) || durationSec <= 0) return []
  const count = Math.max(1, Math.min(192, Math.round(Number(bars) || 48)))
  const total = peaks.length
  const offset = Number.isFinite(offsetTicks) ? offsetTicks : 0
  const duration = Number.isFinite(durationTicks) ? durationTicks : 0
  const startSec = Math.max(0, offset / trTicksPerSecond)
  const endSec = Math.min(durationSec, (offset + duration) / trTicksPerSecond)
  if (!(endSec > startSec)) return []
  const result = []
  for (let i = 0; i < count; i++) {
    const a = startSec + (endSec - startSec) * i / count
    const b = startSec + (endSec - startSec) * (i + 1) / count
    let from = Math.floor(a / durationSec * total)
    let to = Math.ceil(b / durationSec * total)
    if (to <= from) to = from + 1
    from = trClamp(from, 0, total - 1)
    to = trClamp(to, from + 1, total)
    let peak = 0
    for (let j = from; j < to; j++) {
      const value = Number(peaks[j])
      if (Number.isFinite(value)) peak = Math.max(peak, Math.abs(value))
    }
    result.push(trClamp(peak, 0, 1))
  }
  return result
}

function trWavePath (amplitudes) {
  if (!Array.isArray(amplitudes) || amplitudes.length === 0) return ''
  const count = amplitudes.length
  const slot = 100 / count
  const width = Math.max(0.35, slot * 0.62)
  return amplitudes.map((value, i) => {
    const amplitude = trClamp(Number(value) || 0, 0, 1)
    const height = amplitude * 88
    const x = i * slot + (slot - width) / 2
    const y = 50 - height / 2
    return 'M' + x.toFixed(2) + ' ' + y.toFixed(2) + 'h' + width.toFixed(2) + 'v' + height.toFixed(2) + 'h-' + width.toFixed(2) + 'Z'
  }).join('')
}

/** Allocate a bounded thumbnail budget, favouring wider clips. */
function trFilmstripCounts (clips, laneWidth, spanTicks, maxTotal = 24, maxPerClip = 6) {
  const budget = Math.max(0, Math.floor(Number(maxTotal) || 0))
  const perClip = Math.max(1, Math.floor(Number(maxPerClip) || 1))
  const counts = new Map()
  if (!Array.isArray(clips) || clips.length === 0 || budget === 0) return counts
  const width = Math.max(1, Number(laneWidth) || 1)
  const span = Math.max(1, Number(spanTicks) || 1)
  const list = clips.map(clip => ({
    id: clip.id,
    width: width * (Number(clip.duration) || 0) / span
  })).sort((a, b) => b.width - a.width || String(a.id).localeCompare(String(b.id)))
  let remaining = budget
  for (const clip of list) {
    if (remaining <= 0) break
    counts.set(clip.id, 1)
    remaining--
  }
  let progress = true
  while (remaining > 0 && progress) {
    progress = false
    for (const clip of list) {
      if (remaining <= 0) break
      const current = counts.get(clip.id) || 0
      const desired = Math.max(1, Math.min(perClip, Math.ceil(clip.width / 110)))
      if (current < desired) {
        counts.set(clip.id, current + 1)
        remaining--
        progress = true
      }
    }
  }
  return counts
}

function trFilmstripTimes (clip, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0))
  if (!clip || n === 0) return []
  const start = Number.isFinite(clip.offset) ? clip.offset : 0
  const duration = Number.isFinite(clip.duration) ? clip.duration : 0
  return Array.from({ length: n }, (_, i) => (start + duration * (i + 0.5) / n) / trTicksPerSecond)
}

function trWithTime (url, seconds) {
  if (typeof url !== 'string' || !url) return ''
  const base = url.split('#')[0]
  const at = Math.max(0, Number(seconds) || 0)
  return base + '#t=' + at.toFixed(3)
}

function trErrorCode (error) {
  if (error && typeof error === 'object') {
    if (typeof error.message === 'string' && error.message) return error.message
    if (typeof error.code === 'string') return error.code
  }
  return String(error || 'failed')
}

const trCss = `
  .sv7 .tr-root{position:relative;display:flex;flex-direction:column;flex:1 1 0;min-width:0;min-height:0;height:100%;overflow:hidden;background:var(--s-panel,#19191c);color:var(--s-text,#f6f5f2);font-size:12px;line-height:1.2;border-top:1px solid var(--s-line,#333338);--tr-label:127px;--tr-ruler:38px;--tr-gap:6px;user-select:none}
  .sv7 .tr-root *{box-sizing:border-box}
  .sv7 .tr-root button{font:inherit;color:inherit;background:transparent;border:0;padding:0;min-height:0;line-height:1;gap:0;cursor:pointer}
  .sv7 .tr-root svg{display:block}
  .sv7 .tr-root img,.sv7 .tr-root video{display:block}
  .sv7 .tr-root :focus-visible{outline:2px solid var(--s-accent,#e4fa8b);outline-offset:-2px}
  .sv7 .tr-scroll{position:relative;flex:1 1 auto;min-width:0;min-height:0;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:var(--s-line,#333338) transparent;-webkit-overflow-scrolling:touch}
  .sv7 .tr-scroll.tr-multitrack{overflow-y:auto;overscroll-behavior-y:contain}
  .sv7 .tr-scroll::-webkit-scrollbar{height:8px}
  .sv7 .tr-scroll::-webkit-scrollbar-track{background:transparent}
  .sv7 .tr-scroll::-webkit-scrollbar-thumb{background:var(--s-line,#333338);border-radius:8px}
  .sv7 .tr-canvas{position:relative;display:flex;flex-direction:column;height:100%;min-height:100%;gap:var(--tr-gap,6px)}
  .sv7 .tr-canvas.tr-multitrack{height:auto;min-height:100%}
  .sv7 .tr-row{display:grid;min-width:0;width:100%}
  .sv7 .tr-rulerrow{position:sticky;top:0;z-index:8;height:var(--tr-ruler,38px);flex:none;align-items:stretch;background:var(--s-panel,#19191c)}
  .sv7 .tr-corner{position:sticky;left:0;z-index:7;display:flex;align-items:flex-end;justify-content:space-between;gap:4px;min-width:0;padding:0 6px 7px 2px;background:var(--s-panel,#19191c);color:var(--s-dim,#b6b5bd);font-size:10px;font-weight:650;letter-spacing:.07em;border-bottom:1px solid var(--s-line,#333338);user-select:none}
  .sv7 .tr-corner-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .sv7 .tr-zoom{font-variant-numeric:tabular-nums;letter-spacing:0;font-size:10px;opacity:.8}
  .sv7 .tr-ruler{position:relative;height:100%;min-width:0;cursor:ew-resize;touch-action:none;user-select:none;border-bottom:1px solid var(--s-line,#333338);overflow:visible;background:var(--s-panel,#19191c)}
  .sv7 .tr-ruler:focus-visible{box-shadow:inset 0 0 0 1px var(--s-accent,#e4fa8b)}
  .sv7 .tr-tick{position:absolute;bottom:0;width:1px;height:5px;background:var(--s-line,#333338);pointer-events:none;opacity:.85}
  .sv7 .tr-tick-major{height:10px;background:var(--s-dim,#b6b5bd);opacity:.65}
  .sv7 .tr-tick-label{position:absolute;bottom:11px;color:var(--s-dim,#b6b5bd);font-size:10.5px;font-weight:520;font-variant-numeric:tabular-nums;letter-spacing:.08px;line-height:1;white-space:nowrap;pointer-events:none;user-select:none}
  .sv7 .tr-tracks{flex:1 1 auto;min-width:0;min-height:0;display:grid;gap:var(--tr-gap,6px);width:100%}
  .sv7 .tr-tracks.tr-multitrack{min-height:min-content}
  .sv7 .tr-trackrow{display:grid;height:100%;min-height:0;align-items:stretch}
  .sv7 .tr-label{position:sticky;left:0;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:4px;min-width:0;padding:0 5px 0 2px;background:var(--s-panel,#19191c);border-radius:8px;color:var(--s-dim,#b6b5bd);font-size:12px;font-weight:520;user-select:none}
  .sv7 .tr-label:hover{background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
  .sv7 .tr-lname{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;white-space:nowrap}
  .sv7 .tr-lname span{overflow:hidden;text-overflow:ellipsis}
  .sv7 .tr-lname svg{flex:none;color:var(--tr-tone,var(--s-accent,#e4fa8b))}
  .sv7 .tr-lcontrols{display:inline-flex;align-items:center;gap:1px;flex:none}
  .sv7 .tr-ctl{display:inline-flex;align-items:center;justify-content:center;width:21px;height:21px;min-width:21px;min-height:0;border-radius:6px;color:var(--s-dim,#b6b5bd)}
  .sv7 .tr-ctl:hover:not(:disabled){background:var(--s-hover,#2a2a2f);color:var(--s-text,#f6f5f2)}
  .sv7 .tr-ctl[aria-pressed=true]{color:var(--s-accent,#e4fa8b);background:color-mix(in srgb,var(--s-accent,#e4fa8b) 11%,transparent)}
  .sv7 .tr-ctl:disabled{opacity:.32;cursor:default}
  .sv7 .tr-label.tr-missing{color:var(--s-dim,#b6b5bd);opacity:.72}
  .sv7 .tr-lane{position:relative;min-width:0;height:100%;overflow:hidden;border-radius:8px;background:color-mix(in srgb,var(--s-panel,#19191c) 68%,var(--s-hover,#2a2a2f));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--s-line,#333338) 55%,transparent);cursor:default;isolation:isolate}
  .sv7 .tr-lane.tr-hidden .tr-clip{opacity:.4}
  .sv7 .tr-lane.tr-muted .tr-clip{opacity:.55}
  .sv7 .tr-lane.tr-dropping{box-shadow:inset 0 0 0 1px var(--s-accent,#e4fa8b);background:color-mix(in srgb,var(--s-accent,#e4fa8b) 6%,var(--s-panel,#19191c))}
  .sv7 .tr-tone-accent{--tr-tone:var(--s-accent,#e4fa8b)}
  .sv7 .tr-tone-voice{--tr-tone:var(--s-voice,#c7afff)}
  .sv7 .tr-tone-music{--tr-tone:var(--s-music,#87d8c6)}
  .sv7 .tr-tone-fx{--tr-tone:var(--s-fx,#f2b28f)}
  .sv7 .tr-clip{position:absolute;top:3px;bottom:3px;min-width:6px;display:block;padding:0;text-align:left;border-radius:7px;overflow:hidden;isolation:isolate;background:color-mix(in srgb,var(--tr-tone,#e4fa8b) 20%,var(--s-panel,#202023));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--tr-tone,#e4fa8b) 42%,var(--s-line,#333338));cursor:grab;user-select:none;touch-action:none;outline:none;z-index:1}
  .sv7 .tr-clip:hover{z-index:2}
  .sv7 .tr-clip.tr-selected{outline:2px solid var(--s-accent,#e4fa8b);outline-offset:-2px;z-index:3;box-shadow:inset 0 0 0 3px color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent)}
  .sv7 .tr-clip.tr-dragging{cursor:grabbing;z-index:4;outline:2px solid var(--s-accent,#e4fa8b);outline-offset:-2px}
  .sv7 .tr-clip.tr-locked{cursor:not-allowed}
  .sv7 .tr-clip.tr-locked .tr-handle{display:none}
  .sv7 .tr-clip-media{position:absolute;inset:0;display:block;overflow:hidden;pointer-events:none;background:var(--s-panel,#202023)}
  .sv7 .tr-filmstrip{position:absolute;inset:0;display:flex;overflow:hidden}
  .sv7 .tr-filmcell{flex:1 1 0;min-width:0;width:100%;height:100%;object-fit:cover;pointer-events:none;background:var(--s-panel,#202023);border-right:1px solid color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent)}
  .sv7 .tr-filmcell:last-child{border-right:0}
  .sv7 .tr-clip-fallback{position:absolute;inset:0;display:grid;place-items:center;color:var(--tr-tone,#e4fa8b);opacity:.32;pointer-events:none}
  .sv7 .tr-clip-empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--tr-tone,#e4fa8b);opacity:.35}
  .sv7 .tr-clip-shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(to top,color-mix(in srgb,var(--s-bg,#19191c) 80%,transparent),transparent 58%)}
  .sv7 .tr-clip-name{position:absolute;left:6px;bottom:5px;z-index:2;max-width:calc(100% - 12px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 5px;border-radius:4px;background:color-mix(in srgb,var(--s-bg,#19191c) 80%,transparent);color:var(--s-text,#f6f5f2);font-size:10px;font-weight:620;line-height:1.25;pointer-events:none}
  .sv7 .tr-clip.tr-audio .tr-clip-name{top:4px;bottom:auto}
  .sv7 .tr-wave{position:absolute;inset:4px 0 3px;width:100%;height:calc(100% - 7px);color:var(--tr-tone,#c7afff);opacity:.92;pointer-events:none}
  .sv7 .tr-wave path{fill:currentColor}
  .sv7 .tr-wave-wait{position:absolute;left:8px;right:8px;top:50%;height:1px;background:var(--s-line,#333338);opacity:.65;pointer-events:none}
  .sv7 .tr-handle{position:absolute;top:0;bottom:0;width:10px;z-index:4;cursor:ew-resize;touch-action:none;opacity:0;transition:opacity .12s}
  .sv7 .tr-handle.tr-left{left:0}
  .sv7 .tr-handle.tr-right{right:0}
  .sv7 .tr-handle::after{content:"";position:absolute;top:6px;bottom:6px;width:3px;border-radius:2px;background:var(--s-accent,#e4fa8b);box-shadow:0 0 0 1px color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent)}
  .sv7 .tr-handle.tr-left::after{left:2px}
  .sv7 .tr-handle.tr-right::after{right:2px}
  .sv7 .tr-clip:hover .tr-handle,.sv7 .tr-clip.tr-selected .tr-handle,.sv7 .tr-clip:focus-visible .tr-handle{opacity:1}
  .sv7 .tr-needle{position:absolute;top:0;bottom:0;z-index:9;width:1.6px;background:var(--s-accent,#e4fa8b);transform:translateX(-50%);pointer-events:none;box-shadow:0 0 0 .4px color-mix(in srgb,var(--s-bg,#19191c) 45%,transparent)}
  .sv7 .tr-needle-dot{position:absolute;left:50%;top:calc(var(--tr-ruler,38px) * .58);width:8px;height:8px;border-radius:50%;background:var(--s-accent,#e4fa8b);transform:translate(-50%,-50%);box-shadow:0 0 0 2px var(--s-bg,#19191c)}
  .sv7 .tr-headtime{position:absolute;top:0;z-index:10;transform:translateX(-50%);padding:3px 7px;border-radius:8px;background:var(--s-accent,#e4fa8b);color:var(--s-ink,#1a1d0d);font-size:10.5px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.02em;line-height:1.2;white-space:nowrap;pointer-events:none;box-shadow:0 1px 4px color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent)}
  .sv7 .tr-headtime.tr-playing{box-shadow:0 0 0 2px color-mix(in srgb,var(--s-accent,#e4fa8b) 22%,transparent),0 1px 4px color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent)}
  .sv7 .tr-drop-line{position:absolute;top:0;bottom:0;z-index:7;width:2px;background:var(--s-accent,#e4fa8b);transform:translateX(-50%);pointer-events:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--s-accent,#e4fa8b) 18%,transparent)}
  .sv7 .tr-error{position:absolute;left:8px;bottom:10px;z-index:12;max-width:calc(100% - 16px);padding:5px 9px;border-radius:7px;border:1px solid color-mix(in srgb,var(--s-fx,#f2b28f) 55%,var(--s-line,#333338));background:var(--s-panel,#202023);color:var(--s-text,#f6f5f2);font-size:11px;box-shadow:0 2px 8px color-mix(in srgb,var(--s-bg,#19191c) 55%,transparent);cursor:pointer}
  .sv7 .tr-root.tr-busy .tr-clip{cursor:progress}
  @container (max-width:760px){
    .sv7 .tr-root{--tr-label:108px}
    .sv7 .tr-label{font-size:11.5px;padding-right:3px}
    .sv7 .tr-lname{gap:4px}
    .sv7 .tr-ctl{width:20px;height:20px;min-width:20px}
    .sv7 .tr-clip-name{font-size:9.5px;left:4px}
  }
  @container (max-width:580px){
    .sv7 .tr-root{--tr-label:80px;--tr-ruler:34px;--tr-gap:5px}
    .sv7 .tr-label{flex-direction:column;justify-content:center;gap:2px;padding:2px 2px 2px 0;font-size:10px}
    .sv7 .tr-lname{gap:3px;max-width:100%}
    .sv7 .tr-lname svg{width:12px;height:12px}
    .sv7 .tr-lcontrols{gap:0}
    .sv7 .tr-ctl{width:19px;height:19px;min-width:19px}
    .sv7 .tr-ctl svg{width:13px;height:13px}
    .sv7 .tr-corner-title{display:none}
    .sv7 .tr-corner{justify-content:flex-end;padding-right:3px}
    .sv7 .tr-tick-label{font-size:9.5px;bottom:9px}
    .sv7 .tr-handle{width:9px}
    .sv7 .tr-headtime{font-size:10px;padding:2px 6px}
  }
  @container (max-width:390px){
    .sv7 .tr-root{--tr-label:68px}
    .sv7 .tr-label{font-size:9.5px}
    .sv7 .tr-ctl{width:18px;height:18px;min-width:18px}
    .sv7 .tr-clip-name{font-size:9px;padding:1px 4px}
    .sv7 .tr-tick-label{font-size:9px}
  }
  @media (max-height:660px){
    .sv7 .tr-root{--tr-ruler:32px;--tr-gap:4px}
    .sv7 .tr-tick-label{bottom:6px;font-size:9.5px}
    .sv7 .tr-headtime{font-size:10px;padding:2px 6px}
    .sv7 .tr-handle::after{top:4px;bottom:4px}
  }
  @media (max-height:540px){
    .sv7 .tr-root{--tr-ruler:28px;--tr-gap:3px}
    .sv7 .tr-tick-label{bottom:3px;font-size:9px}
    .sv7 .tr-headtime{font-size:9px;padding:1px 5px}
    .sv7 .tr-handle::after{top:2px;bottom:2px}
  }
`

function Tracks ({ project, items, info, time, selected, select, seek, commit, zoom, urlFor, hidden, toggleVideo, addMedia, inspect, busy, playing }) {
  const safeProject = project && typeof project === 'object'
    ? project
    : { version: 1, id: '', title: '', fps: { num: 25, den: 1 }, assets: [], tracks: [], clips: [] }
  const safeItems = Array.isArray(items) ? items : []
  const safeInfo = info && typeof info === 'object' ? info : {}
  const tracks = trTrackList(safeProject)
  const fps = trFps(safeProject.fps)
  const frameTicks = trFrameTicks(fps)
  const spanTicks = trSpanTicks(safeProject)
  const rootRef = useRef(null)
  const scrollRef = useRef(null)
  const gesture = useRef(null)
  const scrub = useRef(null)
  const pending = useRef(false)
  const timeRef = useRef(time)
  const prevZoom = useRef(zoom)
  const [viewport, setViewport] = useState({ width: 900, label: 0 })
  const [scrollLeft, setScrollLeft] = useState(0)
  const [drag, setDrag] = useState(null)
  const [dropHint, setDropHint] = useState(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  timeRef.current = time
  const busyNow = !!busy || working
  const currentTime = Number.isFinite(Number(time)) ? Number(time) : 0
  const currentZoom = trClamp(Number(zoom) || 1, 1, 32)
  const labelWidth = viewport.label > 0 ? viewport.label : 127
  const laneWidth = Math.max(1, viewport.width - labelWidth) * currentZoom
  const totalWidth = labelWidth + laneWidth
  const pxPerTick = laneWidth / spanTicks
  const ruler = trRulerTicks(spanTicks, laneWidth, fps)
  const effectiveClips = trPreviewClips(safeProject, drag)
  const videoClips = effectiveClips.filter(clip => trClipKind(safeProject, clip, safeItems) === 'video')
  const stripCounts = trFilmstripCounts(videoClips, laneWidth, spanTicks, 24, 6)
  const ratio = trClamp(currentTime / spanTicks, 0, 1)
  const needleX = labelWidth + ratio * laneWidth
  const maxBadge = Math.max(28, viewport.width - 28)
  const minBadge = Math.min(Math.max(28, labelWidth + 28), maxBadge)
  const badgeX = trClamp(needleX - scrollLeft, minBadge, maxBadge)
  const needleScreenX = needleX - scrollLeft
  const showNeedle = needleScreenX >= labelWidth - 0.5 && needleScreenX <= viewport.width + 0.5
  const zoomText = String(Math.round(currentZoom * 10) / 10)

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return undefined
    const measure = () => {
      const root = rootRef.current || element
      const raw = getComputedStyle(root).getPropertyValue('--tr-label').trim()
      const parsed = Number.parseFloat(raw)
      const label = element.querySelector('.tr-label')
      const measured = Number.isFinite(parsed) && parsed > 0 ? parsed : (label ? label.getBoundingClientRect().width : 127)
      const next = { width: element.clientWidth || 900, label: measured || 127 }
      setViewport(previous => Math.abs(previous.width - next.width) < 0.5 && Math.abs(previous.label - next.label) < 0.5 ? previous : next)
    }
    measure()
    let observer = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(element)
    }
    window.addEventListener('resize', measure)
    return () => {
      if (observer) observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useEffect(() => {
    if (prevZoom.current === zoom) return
    prevZoom.current = zoom
    const element = scrollRef.current
    if (!element) return
    const center = labelWidth + trClamp((Number(timeRef.current) || 0) / spanTicks, 0, 1) * laneWidth
    const maxScroll = Math.max(0, totalWidth - viewport.width)
    element.scrollLeft = trClamp(center - viewport.width / 2, 0, maxScroll)
    setScrollLeft(element.scrollLeft)
  }, [zoom, labelWidth, laneWidth, spanTicks, viewport.width, totalWidth])

  useEffect(() => {
    if (!playing) return
    const element = scrollRef.current
    if (!element) return
    const maxScroll = Math.max(0, totalWidth - viewport.width)
    if (maxScroll <= 0) return
    const x = labelWidth + trClamp(currentTime / spanTicks, 0, 1) * laneWidth
    const margin = Math.min(84, Math.max(28, (viewport.width - labelWidth) * 0.16))
    const leftEdge = element.scrollLeft + labelWidth + margin
    const rightEdge = element.scrollLeft + viewport.width - margin
    if (x < leftEdge || x > rightEdge) {
      const target = trClamp(x - (labelWidth + (viewport.width - labelWidth) * 0.35), 0, maxScroll)
      element.scrollLeft = target
      setScrollLeft(target)
    }
  }, [playing, currentTime, labelWidth, laneWidth, spanTicks, totalWidth, viewport.width])

  useEffect(() => {
    setDrag(null)
    setDropHint(null)
    setError('')
    gesture.current = null
    scrub.current = null
  }, [safeProject.id])

  useEffect(() => () => {
    gesture.current = null
    scrub.current = null
  }, [])

  const errorText = code => code === 'locked'
    ? trTextPair('Piste verrouillée.', 'Track locked.')
    : code === 'stale_revision' || code === 'request_conflict'
      ? trTextPair('Le montage a changé. Réessaie.', 'The edit changed. Try again.')
      : code === 'workspace_changed'
        ? trTextPair('Ton espace a changé. Actualise Studio.', 'Your workspace changed. Refresh Studio.')
        : trTextPair('Modification refusée.', 'Edit refused.')

  async function runCommit (edits, nextSelectedId) {
    if (busyNow || pending.current || typeof commit !== 'function') return false
    pending.current = true
    setWorking(true)
    setError('')
    try {
      const ok = await Promise.resolve(commit(edits, nextSelectedId))
      return ok !== false
    } catch (error) {
      setError(errorText(trErrorCode(error)))
      return false
    } finally {
      pending.current = false
      setWorking(false)
    }
  }

  function selectClip (id) {
    if (typeof select === 'function') select(id)
  }

  function seekTo (ticks) {
    if (typeof seek === 'function') seek(trClamp(Math.round(ticks), 0, spanTicks))
  }

  function startGesture (event, clip, mode) {
    if (event.button !== 0) return
    event.stopPropagation()
    selectClip(clip.id)
    if (busyNow || trGroupLocked(safeProject, clip)) return
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* unavailable */ }
    gesture.current = {
      pointerId: event.pointerId,
      clipId: clip.id,
      mode,
      startX: event.clientX,
      originalStart: clip.start,
      originalDuration: clip.duration,
      moved: false,
      preview: null
    }
    setError('')
  }

  function moveGesture (event) {
    const active = gesture.current
    if (!active || active.pointerId !== event.pointerId) return
    const clip = safeProject.clips?.find(item => item.id === active.clipId)
    if (!clip) return
    const dx = event.clientX - active.startX
    if (!active.moved && Math.abs(dx) < 3) return
    active.moved = true
    const candidates = trSnapCandidates(safeProject, clip)
    if (Number.isFinite(currentTime)) candidates.push(currentTime)
    const threshold = 8 / pxPerTick
    let preview
    if (active.mode === 'move') {
      let start = trMoveStart(safeProject, clip, active.originalStart + dx / pxPerTick)
      start = trMoveStart(safeProject, clip, trSnap(start, candidates, threshold))
      preview = { id: clip.id, kind: 'move', start, duration: clip.duration }
    } else {
      const side = active.mode === 'trim-left' ? 'left' : 'right'
      let delta = dx / pxPerTick
      if (side === 'left') {
        const snapped = trSnap(active.originalStart + delta, candidates, threshold)
        delta = snapped - active.originalStart
      } else {
        const end = active.originalStart + active.originalDuration
        const snapped = trSnap(end + delta, candidates, threshold)
        delta = snapped - end
      }
      const trimmed = trTrim(safeProject, clip, side, delta)
      if (!trimmed) return
      preview = { id: clip.id, kind: side === 'left' ? 'trim-left' : 'trim-right', start: trimmed.start, duration: trimmed.duration }
    }
    active.preview = preview
    setDrag(preview)
  }

  async function endGesture (event, cancelled) {
    const active = gesture.current
    if (!active || active.pointerId !== event.pointerId) return
    gesture.current = null
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    } catch { /* already released */ }
    const preview = active.preview
    setDrag(null)
    if (cancelled || !active.moved || !preview || busyNow) return
    const clip = safeProject.clips?.find(item => item.id === active.clipId)
    if (!clip) return
    const edit = preview.kind === 'move'
      ? { type: 'clip.move', id: clip.id, start: preview.start }
      : { type: 'clip.trim', id: clip.id, start: preview.start, duration: preview.duration }
    await runCommit([edit], clip.id)
  }

  function seekFromPointer (event, element) {
    const rect = element.getBoundingClientRect()
    const x = trClamp(event.clientX - rect.left, 0, rect.width)
    const ticks = rect.width > 0 ? x / rect.width * spanTicks : 0
    seekTo(ticks)
  }

  function rulerDown (event) {
    if (event.button !== 0) return
    event.preventDefault()
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* unavailable */ }
    scrub.current = event.pointerId
    seekFromPointer(event, event.currentTarget)
  }

  function rulerMove (event) {
    if (scrub.current !== event.pointerId) return
    seekFromPointer(event, event.currentTarget)
  }

  function rulerUp (event) {
    if (scrub.current !== event.pointerId) return
    scrub.current = null
    try {
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    } catch { /* already released */ }
  }

  function rulerKey (event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const step = frameTicks * (event.shiftKey ? 10 : 1)
      seekTo(currentTime + (event.key === 'ArrowRight' ? step : -step))
    } else if (event.key === 'Home') {
      event.preventDefault()
      seekTo(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      seekTo(spanTicks)
    }
  }

  function laneDown (event) {
    if (event.target !== event.currentTarget || event.button !== 0) return
    selectClip(null)
    seekFromPointer(event, event.currentTarget)
  }

  function hasMediaDrag (event) {
    const types = Array.from(event.dataTransfer?.types || [])
    return types.includes('text/x-studio-media')
  }

  function dropTicks (event, element, kind) {
    const rect = element.getBoundingClientRect()
    const x = trClamp(event.clientX - rect.left, 0, rect.width)
    let ticks = rect.width > 0 ? Math.round(x / rect.width * spanTicks) : 0
    const candidates = [0]
    for (const clip of safeProject.clips || []) {
      if (Number.isFinite(clip.start)) candidates.push(clip.start)
      if (Number.isFinite(clip.start) && Number.isFinite(clip.duration)) candidates.push(clip.start + clip.duration)
    }
    if (Number.isFinite(currentTime)) candidates.push(currentTime)
    ticks = trSnap(ticks, candidates, 8 / pxPerTick)
    if (kind === 'audio') return trClamp(Math.round(ticks), 0, trMaxTime)
    return trClamp(Math.round(ticks / frameTicks) * frameTicks, 0, trMaxTime)
  }

  function dropTarget (track, item) {
    if (item?.kind === 'audio') return track.kind === 'audio' ? track.id : 'a1'
    return 'v1'
  }

  function dragOverLane (event, track) {
    if (!hasMediaDrag(event) || busyNow || pending.current) return
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    let mediaId = ''
    try { mediaId = event.dataTransfer?.getData('text/x-studio-media') || '' } catch { /* unavailable while dragging */ }
    const item = mediaId ? trItemFor(safeItems, mediaId) : null
    const targetId = item ? dropTarget(track, item) : track.id
    const targetTrack = tracks.find(candidate => candidate.id === targetId) || track
    const ticks = dropTicks(event, event.currentTarget, targetTrack.kind === 'audio' ? 'audio' : 'video')
    setDropHint({ trackId: targetTrack.id, ticks, mediaId })
  }

  function dragLeaveLane (event) {
    if (!event.currentTarget.contains(event.relatedTarget)) setDropHint(null)
  }

  function dropOnLane (event, track) {
    if (!hasMediaDrag(event) || busyNow || pending.current) return
    event.preventDefault()
    event.stopPropagation()
    setDropHint(null)
    let mediaId = ''
    try { mediaId = (event.dataTransfer?.getData('text/x-studio-media') || '').trim() } catch { /* unavailable */ }
    if (!mediaId) return
    const item = trItemFor(safeItems, mediaId)
    const targetId = dropTarget(track, item)
    const targetTrack = tracks.find(candidate => candidate.id === targetId) || track
    const ticks = dropTicks(event, event.currentTarget, targetTrack.kind === 'audio' ? 'audio' : 'video')
    const canonical = item?.id || mediaId
    setError('')
    Promise.resolve().then(() => addMedia?.(canonical, targetId, ticks)).catch(error => {
      setError(errorText(trErrorCode(error)))
    })
  }

  function toggleLock (track) {
    if (track.missing || busyNow) return
    runCommit([{ type: 'track.lock', id: track.id, locked: !track.locked }])
  }

  function toggleMute (track) {
    if (track.missing || track.kind !== 'audio' || busyNow) return
    runCommit([{ type: 'track.mute', id: track.id, muted: !track.muted }])
  }

  function trackLabel (track) {
    const tone = trTone(track.role)
    const isVideo = track.kind === 'video'
    const title = track.role === 'video'
      ? trTextPair('Vidéo', 'Video')
      : track.role === 'voice'
        ? trTextPair('Voix', 'Voice')
        : track.role === 'music'
          ? trTextPair('Musique', 'Music')
          : track.role === 'sfx'
            ? trTextPair('Effets', 'SFX')
            : trTextPair('Piste', 'Track') + ' ' + track.id
    const roleIcon = track.role === 'video'
      ? trFilmPath
      : track.role === 'voice'
        ? trMicPath
        : track.role === 'music'
          ? trMusicPath
          : trMicPath
    const eye = isVideo ? h('button', {
      type: 'button',
      className: 'tr-ctl',
      'aria-label': hidden ? trTextPair('Afficher la vidéo', 'Show video') : trTextPair('Masquer la vidéo', 'Hide video'),
      'aria-pressed': !!hidden,
      title: hidden ? trTextPair('Afficher la vidéo', 'Show video') : trTextPair('Masquer la vidéo', 'Hide video'),
      disabled: busyNow || typeof toggleVideo !== 'function',
      onClick: event => { event.stopPropagation(); if (typeof toggleVideo === 'function') toggleVideo() }
    }, icon(hidden ? trEyeOffPath : trEyePath, 14)) : null
    const mute = !isVideo ? h('button', {
      type: 'button',
      className: 'tr-ctl',
      'aria-label': track.muted ? trTextPair('Rétablir le son', 'Unmute track') : trTextPair('Couper le son', 'Mute track'),
      'aria-pressed': !!track.muted,
      title: track.missing ? trTextPair('Ajoute un média pour activer cette piste.', 'Add media to enable this track.') : track.muted ? trTextPair('Rétablir le son', 'Unmute track') : trTextPair('Couper le son', 'Mute track'),
      disabled: busyNow || track.missing || typeof commit !== 'function',
      onClick: event => { event.stopPropagation(); toggleMute(track) }
    }, icon(track.muted ? trMutePath : trSpeakerPath, 14)) : null
    const lock = h('button', {
      type: 'button',
      className: 'tr-ctl',
      'aria-label': track.locked ? trTextPair('Déverrouiller la piste', 'Unlock track') : trTextPair('Verrouiller la piste', 'Lock track'),
      'aria-pressed': !!track.locked,
      title: track.missing ? trTextPair('Ajoute un média pour activer cette piste.', 'Add media to enable this track.') : track.locked ? trTextPair('Déverrouiller la piste', 'Unlock track') : trTextPair('Verrouiller la piste', 'Lock track'),
      disabled: busyNow || track.missing || typeof commit !== 'function',
      onClick: event => { event.stopPropagation(); toggleLock(track) }
    }, icon(track.locked ? trLockPath : trUnlockPath, 14))
    return h('div', { className: 'tr-label tr-tone-' + tone + (track.missing ? ' tr-missing' : ''), 'data-track-label': track.id },
      h('span', { className: 'tr-lname' }, icon(roleIcon, 15), h('span', null, title)),
      h('span', { className: 'tr-lcontrols' }, eye, mute, lock))
  }

  function renderClip (clip, track) {
    const kind = trClipKind(safeProject, clip, safeItems)
    const tone = trTone(track.role)
    const selectedClip = selected === clip.id
    const locked = trGroupLocked(safeProject, clip)
    const asset = trAssetFor(safeProject, clip.assetId)
    const item = trItemFor(safeItems, clip.assetId)
    const name = trClipName(safeProject, clip, safeItems)
    const url = typeof urlFor === 'function' ? urlFor(clip.assetId) : ''
    const widthPx = Math.max(1, (Number(clip.duration) || 0) / spanTicks * laneWidth)
    const left = (Number(clip.start) || 0) / spanTicks * 100
    const width = (Number(clip.duration) || 0) / spanTicks * 100
    const classes = ['tr-clip', 'tr-tone-' + tone, kind === 'audio' ? 'tr-audio' : 'tr-video', selectedClip ? 'tr-selected' : '', locked ? 'tr-locked' : '', drag?.id === clip.id ? 'tr-dragging' : ''].filter(Boolean).join(' ')
    let media = null
    if (kind === 'audio') {
      const metadata = trInfoFor(safeInfo, clip.assetId)
      const durationSec = Number(metadata?.duration) || (asset?.duration ? asset.duration / trTicksPerSecond : 0)
      const amplitudes = trWavePeaks(metadata?.peaks, clip.offset, clip.duration, durationSec, trWaveBars(widthPx))
      const path = trWavePath(amplitudes)
      media = path
        ? h('svg', { className: 'tr-wave', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': true }, h('path', { d: path }))
        : h('span', { className: 'tr-wave-wait', 'aria-hidden': true })
    } else if (kind === 'image') {
      media = url
        ? h('img', { className: 'tr-filmcell', src: url, alt: '', draggable: false, loading: 'lazy' })
        : h('span', { className: 'tr-clip-empty', 'aria-hidden': true }, icon(trFilmPath, 18))
    } else {
      const count = stripCounts.get(clip.id) || 0
      const times = trFilmstripTimes(clip, count)
      media = url && times.length
        ? h('span', { className: 'tr-filmstrip', 'aria-hidden': true }, times.map((seconds, index) => h('video', {
          key: index, className: 'tr-filmcell', src: trWithTime(url, seconds), muted: true, playsInline: true, preload: 'metadata', 'aria-hidden': true, tabIndex: -1
        })))
        : h('span', { className: 'tr-clip-empty', 'aria-hidden': true }, icon(trFilmPath, 18))
    }
    const pointer = {
      onPointerMove: moveGesture,
      onPointerUp: event => endGesture(event, false),
      onPointerCancel: event => endGesture(event, true)
    }
    return h('div', {
      key: clip.id,
      className: classes,
      style: { left: left + '%', width: width + '%' },
      role: 'button',
      tabIndex: 0,
      'aria-label': name + ' · ' + trTime(clip.duration, fps),
      'aria-pressed': selectedClip,
      'data-clip': clip.id,
      onPointerDown: event => startGesture(event, clip, 'move'),
      onClick: event => event.stopPropagation(),
      onDoubleClick: event => {
        event.preventDefault()
        event.stopPropagation()
        selectClip(clip.id)
        if (typeof inspect === 'function') inspect(clip.id, clip)
      },
      onKeyDown: event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          selectClip(clip.id)
        }
      },
      ...pointer
    },
    kind === 'audio' ? null : h('span', { className: 'tr-clip-fallback', 'aria-hidden': true }, icon(trFilmPath, 18)),
    kind === 'audio' ? media : h('span', { className: 'tr-clip-media', 'aria-hidden': true }, media),
    kind === 'audio' ? null : h('span', { className: 'tr-clip-shade', 'aria-hidden': true }),
    h('span', { className: 'tr-clip-name', dir: 'auto' }, name),
    !locked && !busyNow && h(React.Fragment, null,
      h('span', { className: 'tr-handle tr-left', 'aria-hidden': true, onPointerDown: event => startGesture(event, clip, 'trim-left'), ...pointer }),
      h('span', { className: 'tr-handle tr-right', 'aria-hidden': true, onPointerDown: event => startGesture(event, clip, 'trim-right'), ...pointer })))
  }

  const hasExtras = tracks.length > 4
  const rowTemplate = tracks.map((track, index) => hasExtras
    ? (index === 0 ? 'minmax(64px,1.77fr)' : 'minmax(38px,1fr)')
    : (index === 0 ? 'minmax(0,1.77fr)' : 'minmax(0,1fr)')).join(' ')
  const rowsMinHeight = hasExtras ? 64 + (tracks.length - 1) * 38 + (tracks.length - 1) * 6 : undefined
  const rulerRow = h('div', { className: 'tr-row tr-rulerrow', style: { gridTemplateColumns: labelWidth + 'px ' + laneWidth + 'px' } },
    h('div', { className: 'tr-corner' },
      h('span', { className: 'tr-corner-title' }, trTextPair('Timeline', 'Timeline')),
      h('span', { className: 'tr-zoom' }, '×' + zoomText)),
    h('div', {
      className: 'tr-ruler',
      role: 'slider',
      tabIndex: 0,
      'aria-label': trTextPair('Tête de lecture', 'Playhead'),
      'aria-valuemin': 0,
      'aria-valuemax': spanTicks,
      'aria-valuenow': Math.round(currentTime),
      'aria-valuetext': trTime(currentTime, fps),
      onPointerDown: rulerDown,
      onPointerMove: rulerMove,
      onPointerUp: rulerUp,
      onPointerCancel: rulerUp,
      onKeyDown: rulerKey
    },
    ruler.major.map(mark => h('span', { key: 'm' + mark.ticks, className: 'tr-tick tr-tick-major', style: { left: mark.pct + '%' }, 'aria-hidden': true })),
    ruler.minor.map(mark => h('span', { key: 'n' + mark.ticks, className: 'tr-tick', style: { left: mark.pct + '%' }, 'aria-hidden': true })),
    ruler.major.map(mark => h('span', {
      key: 'l' + mark.ticks,
      className: 'tr-tick-label',
      style: { left: mark.pct + '%', transform: mark.pct < 1 ? 'translateX(0)' : mark.pct > 99 ? 'translateX(-100%)' : 'translateX(-50%)' }
    }, mark.label))))

  const trackRows = tracks.map(track => {
    const laneClips = effectiveClips.filter(clip => clip.trackId === track.id).sort((a, b) => a.start - b.start)
    const classes = ['tr-lane', 'tr-tone-' + trTone(track.role), track.kind === 'video' && hidden ? 'tr-hidden' : '', track.muted ? 'tr-muted' : '', track.locked ? 'tr-locked' : '', dropHint?.trackId === track.id ? 'tr-dropping' : ''].filter(Boolean).join(' ')
    return h('div', { key: track.id, className: 'tr-row tr-trackrow', style: { gridTemplateColumns: labelWidth + 'px ' + laneWidth + 'px' } },
      trackLabel(track),
      h('div', {
        className: classes,
        'data-track': track.id,
        onPointerDown: laneDown,
        onDragOver: event => dragOverLane(event, track),
        onDragLeave: dragLeaveLane,
        onDrop: event => dropOnLane(event, track)
      },
      laneClips.map(clip => renderClip(clip, track)),
      dropHint?.trackId === track.id && h('span', { className: 'tr-drop-line', style: { left: trClamp(dropHint.ticks / spanTicks * 100, 0, 100) + '%' }, 'aria-hidden': true })))
  })

  return h(React.Fragment, null,
    h('style', null, trCss),
    h('div', { ref: rootRef, className: 'tr-root' + (busyNow ? ' tr-busy' : '') + (playing ? ' tr-playing' : ''), 'aria-busy': busyNow },
      h('div', { ref: scrollRef, className: 'tr-scroll' + (hasExtras ? ' tr-multitrack' : ''), onScroll: event => setScrollLeft(event.currentTarget.scrollLeft) },
        h('div', { className: 'tr-canvas' + (hasExtras ? ' tr-multitrack' : ''), style: { width: totalWidth + 'px' } },
          rulerRow,
          h('div', { className: 'tr-tracks' + (hasExtras ? ' tr-multitrack' : ''), style: { gridTemplateRows: rowTemplate, minHeight: rowsMinHeight } }, trackRows),
          showNeedle && h('span', { className: 'tr-needle', style: { left: needleX + 'px' }, 'aria-hidden': true }, h('span', { className: 'tr-needle-dot' })))),
      h('div', { className: 'tr-headtime' + (playing ? ' tr-playing' : ''), style: { left: badgeX + 'px' }, 'aria-hidden': true }, trTime(currentTime, fps)),
      error && h('div', { className: 'tr-error', role: 'alert', title: trTextPair('Cliquer pour fermer', 'Click to dismiss'), onClick: () => setError('') }, error)))
}
