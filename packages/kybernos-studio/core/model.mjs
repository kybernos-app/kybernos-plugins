// Project time is independent of the playback device. 240 kHz represents both
// 48 kHz audio samples and common integer and fractional video frames exactly.
export const TICKS = 240000
export const AUDIO_RATE = 48000
export const MAX_TIME = 24 * 3600 * TICKS

export function check (condition, code) {
  if (!condition) throw Object.assign(new Error(code), { code })
}

export function id (value) {
  check(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value), 'invalid_id')
  return value
}

export function fields (obj, names) {
  check(obj && Object.getPrototypeOf(obj) === Object.prototype &&
    Object.keys(obj).length === names.length && names.every(k => Object.hasOwn(obj, k)), 'invalid_fields')
}

export function ticks (n) {
  check(Number.isSafeInteger(n) && n >= 0 && n <= MAX_TIME, 'invalid_time')
  return n
}

export function frameTicks (fps) {
  fields(fps, ['num', 'den'])
  check(Number.isInteger(fps.num) && Number.isInteger(fps.den) && fps.den >= 1 && fps.den <= 1001 &&
    fps.num >= fps.den && fps.num <= fps.den * 240 && (TICKS * fps.den) % fps.num === 0, 'unsupported_rate')
  return TICKS * fps.den / fps.num
}

// Round absolute boundaries, never a sum of rounded clip lengths.
export const sampleAt = t => Math.round(ticks(t) / (TICKS / AUDIO_RATE))

function index (rows, max) {
  check(Array.isArray(rows) && rows.length <= max, 'invalid_collection')
  const map = new Map()
  for (const row of rows) {
    const key = id(row?.id)
    check(!map.has(key), 'duplicate_id')
    map.set(key, row)
  }
  return map
}

function gain (n) {
  check(Number.isFinite(n) && n >= 0 && n <= 4, 'invalid_gain')
}

export const META_MAX_BYTES = 256 * 1024
export const META_MAX_NOTES = 2000
export const META_MAX_CAPTIONS = 2000
export const META_MAX_FAVORITES = 10000
const META_FIELDS = ['notes', 'captions', 'favorites', 'grade', 'aspect']
const GRADE_FIELDS = ['brightness', 'contrast', 'saturation']
const ASPECTS = ['16:9', '9:16', '1:1']
const metaPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

function metaFields (value, names) {
  check(metaPlain(value) && Object.keys(value).length === names.length && names.every(key => Object.hasOwn(value, key)), 'invalid_meta')
}

function metaText (value, max) {
  check(typeof value === 'string' && value.trim().length > 0 && value.length <= max && !value.includes('\0'), 'invalid_meta')
}

function metaBox (value) {
  check(value === null || (Array.isArray(value) && value.length === 4), 'invalid_meta')
  if (value === null) return
  check(value.every(n => typeof n === 'number' && Number.isFinite(n)), 'invalid_meta')
  const [x, y, w, h] = value
  check(x >= 0 && y >= 0 && x <= 1 && y <= 1 && w > 0 && h > 0 && w <= 1 && h <= 1 &&
    x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9, 'invalid_meta')
}

/** Validate optional project annotations and display preferences. */
export function validateMeta (meta) {
  check(metaPlain(meta), 'invalid_meta')
  const keys = Object.keys(meta)
  check(keys.every(key => META_FIELDS.includes(key)), 'invalid_meta')
  if (Object.hasOwn(meta, 'notes')) {
    check(Array.isArray(meta.notes) && meta.notes.length <= META_MAX_NOTES, 'invalid_meta')
    const seen = new Set()
    for (const note of meta.notes) {
      metaFields(note, ['id', 'text', 'at', 'end', 'clipId', 'box', 'resolved'])
      check(!seen.has(id(note.id)), 'duplicate_id')
      seen.add(note.id)
      metaText(note.text, 4000)
      const at = ticks(note.at)
      const end = ticks(note.end)
      check(end >= at, 'invalid_meta')
      check(note.clipId === null || typeof note.clipId === 'string', 'invalid_meta')
      if (note.clipId !== null) id(note.clipId)
      metaBox(note.box)
      check(typeof note.resolved === 'boolean', 'invalid_meta')
    }
  }
  if (Object.hasOwn(meta, 'captions')) {
    check(Array.isArray(meta.captions) && meta.captions.length <= META_MAX_CAPTIONS, 'invalid_meta')
    const seen = new Set()
    for (const caption of meta.captions) {
      metaFields(caption, ['id', 'text', 'at', 'end'])
      check(!seen.has(id(caption.id)), 'duplicate_id')
      seen.add(caption.id)
      metaText(caption.text, 1000)
      check(ticks(caption.end) >= ticks(caption.at), 'invalid_meta')
    }
  }
  if (Object.hasOwn(meta, 'favorites')) {
    check(Array.isArray(meta.favorites) && meta.favorites.length <= META_MAX_FAVORITES, 'invalid_meta')
    const seen = new Set()
    for (const mediaId of meta.favorites) {
      check(typeof mediaId === 'string', 'invalid_meta')
      id(mediaId)
      check(!seen.has(mediaId), 'duplicate_id')
      seen.add(mediaId)
    }
  }
  if (Object.hasOwn(meta, 'grade')) {
    check(metaPlain(meta.grade) && Object.keys(meta.grade).every(key => GRADE_FIELDS.includes(key)), 'invalid_meta')
    for (const key of Object.keys(meta.grade)) {
      check(Number.isInteger(meta.grade[key]) && meta.grade[key] >= 0 && meta.grade[key] <= 200, 'invalid_meta')
    }
  }
  if (Object.hasOwn(meta, 'aspect')) check(ASPECTS.includes(meta.aspect), 'invalid_meta')
  const bytes = new TextEncoder().encode(JSON.stringify(meta)).length
  check(bytes <= META_MAX_BYTES, 'invalid_meta')
  return meta
}

const PROJECT_FIELDS = ['version', 'id', 'title', 'fps', 'assets', 'tracks', 'clips']

// Also used before trusting a persisted snapshot. Only JSON data belongs here.
export function validateProject (p) {
  check(metaPlain(p) && PROJECT_FIELDS.every(key => Object.hasOwn(p, key)) &&
    Object.keys(p).every(key => PROJECT_FIELDS.includes(key) || key === 'meta'), 'invalid_fields')
  check(p.version === 1, 'unsupported_version')
  id(p.id)
  check(typeof p.title === 'string' && p.title.trim() && p.title.length <= 160 && !/[\x00-\x1f]/.test(p.title), 'invalid_title')
  if (Object.hasOwn(p, 'meta')) validateMeta(p.meta)
  const frame = frameTicks(p.fps)
  const assets = index(p.assets, 10000)
  const tracks = index(p.tracks, 65)
  const clips = index(p.clips, 10000)
  for (const a of p.assets) {
    fields(a, ['id', 'kind', 'duration'])
    check(['video', 'audio', 'image'].includes(a.kind) && ticks(a.duration) > 0, 'invalid_asset')
  }
  check(p.tracks.filter(t => t.kind === 'video').length === 1, 'video_track_count')
  const lanes = new Map()
  for (const t of p.tracks) {
    fields(t, ['id', 'kind', 'locked', 'gain', 'muted'])
    check(['video', 'audio'].includes(t.kind) && typeof t.locked === 'boolean' && typeof t.muted === 'boolean', 'invalid_track')
    gain(t.gain)
    if (t.kind === 'video') check(!t.muted && t.gain === 1, 'not_audio')
    lanes.set(t.id, [])
  }
  for (const c of p.clips) {
    fields(c, ['id', 'trackId', 'assetId', 'start', 'offset', 'duration', 'linkedId', 'gain', 'fadeIn', 'fadeOut'])
    const t = tracks.get(c.trackId)
    const asset = assets.get(c.assetId)
    check(t, 'missing_track')
    check(asset, 'missing_asset')
    check((t.kind === 'audio') === (asset.kind === 'audio'), 'wrong_track')
    check(ticks(c.duration) > 0 && ticks(c.start) + c.duration <= MAX_TIME, 'invalid_range')
    check(ticks(c.offset) + c.duration <= asset.duration, 'source_bounds')
    gain(c.gain)
    check(ticks(c.fadeIn) + ticks(c.fadeOut) <= c.duration, 'invalid_fade')
    if (t.kind === 'video') {
      check(c.gain === 1 && !c.fadeIn && !c.fadeOut, 'not_audio')
      check([c.start, c.duration, c.offset].every(v => v % frame === 0), 'off_frame')
    } else {
      check(c.duration >= TICKS / AUDIO_RATE, 'subsample_clip')
    }
    if (c.linkedId !== null) {
      const peer = clips.get(c.linkedId)
      check(peer?.linkedId === c.id && tracks.get(peer.trackId)?.kind !== t.kind &&
        peer.start === c.start && peer.duration === c.duration, 'invalid_link')
    }
    lanes.get(c.trackId).push(c)
  }
  for (const lane of lanes.values()) {
    lane.sort((a, b) => a.start - b.start)
    for (let i = 1; i < lane.length; i++) {
      check(lane[i - 1].start + lane[i - 1].duration <= lane[i].start, 'overlap')
    }
  }
  return p
}
