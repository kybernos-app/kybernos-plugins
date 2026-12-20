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

// Also used before trusting a persisted snapshot. Only JSON data belongs here.
export function validateProject (p) {
  fields(p, ['version', 'id', 'title', 'fps', 'assets', 'tracks', 'clips'])
  check(p.version === 1, 'unsupported_version')
  id(p.id)
  check(typeof p.title === 'string' && p.title.trim() && p.title.length <= 160 && !/[\x00-\x1f]/.test(p.title), 'invalid_title')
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
