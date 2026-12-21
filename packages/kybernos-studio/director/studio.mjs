// Only fresh director projects can be assembled. User revisions are never
// reconstructed from the script; every subsequent change goes through preview.
import { createHash, randomUUID } from 'node:crypto'
import { constants, linkSync, lstatSync, realpathSync, unlinkSync } from 'node:fs'
import { copyFile, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { check, TICKS, validateProject } from '../core/model.mjs'
import { detectMedia, MEDIA_MAX_FILE, PREFIX_MAX, receiveMedia, validMediaName } from '../media.mjs'
import { probeMedia, verifyFilm } from '../render.mjs'
import { score } from './score.mjs'

const frame = TICKS / 24
const sample = n => Math.round(n * 48000) * 5
const endOf = p => Math.max(0, ...p.clips.map(x => x.start + x.duration))
const decimal = ticks => Number((ticks / TICKS).toFixed(6))
const digest = value => createHash('sha256').update(value).digest('hex')
const shotOffset = shot => Math.round((shot.offset || 0) * 24) * frame
export const describe = ({ project, rev }) => ({ rev, title: project.title, seconds: decimal(endOf(project)),
  clips: project.clips.map(x => ({ id: x.id, track: x.trackId, at: decimal(x.start), seconds: decimal(x.duration), gain: x.gain,
    fadeIn: decimal(x.fadeIn), fadeOut: decimal(x.fadeOut), linked: x.linkedId })) })

// Catch incompatible local inputs before asking for money. A stat stamp is
// cheap to recheck before each subsequent dispatch, even for long sources.
function stamp (path) {
  const s = lstatSync(path, { bigint: true })
  check(s.isFile(), 'unsafe_media_path')
  return [s.dev, s.ino, s.size, s.ctimeNs, s.mtimeNs].join(':')
}

export function checkSources (c, inputs = c.log.get('decision')?.inputs) {
  check(Array.isArray(inputs), 'approval_expired')
  for (const { file, version } of inputs) check(stamp(c.source(file)) === version, 'media_changed')
  for (const [i, shot] of c.plan.shots.entries()) {
    const receipt = shot.request && c.log.get('shot-' + i)
    if (receipt) check(stamp(c.source(receipt.file, true)) === receipt.version, 'media_changed')
  }
}

export async function inspectSources (c, rows, generated = false) {
  const seen = new Map()
  for (const row of rows) {
    if (!row.file) continue
    c.guard()
    const path = c.source(row.file, generated)
    if (!seen.has(row.file)) {
      validMediaName(basename(path))
      const version = stamp(path)
      const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
      let kind
      try {
        const { size } = await handle.stat()
        check(size <= MEDIA_MAX_FILE, 'media_too_large')
        const prefix = Buffer.alloc(Math.min(size, PREFIX_MAX))
        const { bytesRead } = await handle.read(prefix, 0, prefix.length, 0)
        kind = detectMedia(prefix.subarray(0, bytesRead), size)?.kind
        check(kind, 'unsupported_media_type')
      } finally { await handle.close() }
      const info = await probeMedia(path, { signal: c.signal })
      c.guard()
      check(stamp(c.source(row.file, generated)) === version, 'media_changed')
      seen.set(row.file, { kind, info, version })
    }
    const { kind, info } = seen.get(row.file)
    if (row.role) check(kind === 'audio' && info.hasAudio && info.duration > 0, 'audio_required')
    else {
      check((kind === 'video' || (!generated && kind === 'image')) && info.width && info.height, 'picture_required')
      const span = Math.round((kind === 'image' ? 86400 : info.duration) * TICKS)
      check(shotOffset(row) + row.frames * frame <= span, 'source_too_short')
    }
  }
  return Array.from(seen, ([file, { version }]) => ({ file, version }))
}

async function ingest (c, project, ref, expected) {
  const { host, scope, jobs, guard } = c
  const music = Buffer.isBuffer(ref)
  const handle = music ? null : await open(c.source(ref, !!expected), constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  let tempPath, stream
  try {
    const size = music ? ref.length : (await handle.stat()).size
    guard()
    tempPath = host.reserveMediaUpload(project, scope, size)
    stream = music ? Readable.from([ref]) : handle.createReadStream({ autoClose: false })
    const data = await receiveMedia(stream, tempPath)
    check(size === data.size && (!expected || expected === data.sha256), 'media_changed')
    guard()
    const { item } = host.commitMediaUpload(project, scope, { ...data, tempPath, name: music ? 'Score.wav' : basename(ref) })
    const info = item.kind === 'image' ? { duration: 86400 } : await jobs.probe(project, scope, item.id)
    guard()
    return { item, info, span: Math.round(info.duration * TICKS) }
  } finally {
    if (tempPath) host.discardMediaUpload(tempPath)
    stream?.destroy()
    await handle?.close()
  }
}

export async function assemble (c) {
  const { plan, host, scope, log, guard } = c
  if (plan.quote) checkSources(c)
  const { id } = host.create({ action: 'create', requestId: 'film_' + plan.id, title: plan.title, fps: { num: 24, den: 1 } }, scope)
  const original = host.editor(id, scope)
  // Replaying the same request after a crash must not overwrite a manual edit.
  const p = original.project
  if (original.rev !== 0) {
    check(log.get('first') === digest(JSON.stringify(p)), 'stale_revision')
    return original
  }
  p.meta = { aspect: plan.aspect }
  const duration = plan.frames * frame
  function place (key, lane, media, start, length, offset = 0, gain = 1, linkedId = null, embedded = false) {
    const assetId = (embedded ? 'sound_' : '') + media.item.id
    const kind = embedded ? 'audio' : media.item.kind
    check(offset + length <= media.span, 'source_too_short')
    if (!p.assets.some(a => a.id === assetId)) p.assets.push({ id: assetId, kind, duration: media.span })
    if (!p.tracks.some(t => t.id === lane)) p.tracks.push({ id: lane, kind: 'audio', locked: false, muted: false, gain: 1 })
    p.clips.push({ id: key, assetId, trackId: lane, start, duration: length, offset, gain, linkedId, fadeIn: 0, fadeOut: 0 })
  }
  for (const [i, shot] of plan.shots.entries()) {
    const receipt = log.get('shot-' + i)
    const media = await ingest(c, id, shot.file ?? receipt.file, receipt?.sha256)
    check(media.item.kind !== 'audio', 'picture_required')
    const start = shot.frame * frame, length = shot.frames * frame, offset = shotOffset(shot)
    const sound = shot.keepSound && media.info.hasAudio
    const key = 'shot' + (i + 1), fx = 'source' + (i + 1)
    place(key, 'v1', media, start, length, offset, 1, sound ? fx : null)
    if (sound) place(fx, 'a4', media, start, length, offset, 1, key, true)
  }
  if (plan.mood !== 'none' && !plan.tracks.some(t => t.role === 'music')) {
    const wav = score({ seconds: duration / TICKS, cuts: plan.shots.slice(1).map(s => s.frame / 24), mood: plan.mood })
    const music = await ingest(c, id, wav)
    // FFmpeg prints durations rounded to hundredths; for our own PCM the exact sample count is known.
    music.span = duration
    place('music', 'a2', music, 0, duration, 0, 0.35)
  }
  for (const [i, row] of plan.tracks.entries()) {
    const media = await ingest(c, id, row.file)
    check(media.item.kind === 'audio' && media.info.hasAudio, 'audio_required')
    const at = sample(row.at), lane = { voice: 'a1', music: 'a2', effect: 'a3' }[row.role]
    const length = Math.min(duration - at, media.span)
    const busy = p.clips.some(x => x.trackId === lane && x.start < at + length && x.start + x.duration > at)
    place(row.role + (i + 1), busy ? 'a' + (5 + i) : lane, media, at, length, 0, row.gain)
  }
  guard()
  validateProject(p)
  const fingerprint = digest(JSON.stringify(p))
  if (!log.get('first')) log.put('first', fingerprint)
  check(log.get('first') === fingerprint, 'media_changed')
  return host.edit(id, scope, { action: 'edit', base: 0, requestId: 'cut_' + plan.id, commands: [{ type: 'project.restore', id, project: p }] })
}

// Translate a narrow intent, never arbitrary model-supplied commands. A split
// for a partial gain change affects the selected audio occurrence only.
export async function change (c, state, a) {
  const { host, scope, guard } = c, { project: p, rev } = state
  check(a.action === 'preview' || a.action === 'correct', 'invalid_action')
  const x = p.clips.find(x => x.id === a.clip)
  check(x, 'missing_clip')
  const t = p.tracks.find(t => t.id === x.trackId)
  const id = x.id, commands = [], details = [p.title.slice(0, 60), `v${rev}`, id, x.trackId]
  const issue = (type, args) => commands.push({ type, id, ...args })
  const grid = x.linkedId || x.trackId === 'v1' ? frame : 5
  const snap = seconds => Math.round(seconds * TICKS / grid) * grid
  const point = n => decimal(n) + 's'
  if (a.edit === 'volume') {
    check(t.kind === 'audio' && !t.muted && t.gain > 0 && Number.isFinite(a.factor) && a.factor >= 0 && a.factor <= 4, 'invalid_gain')
    const from = a.from === undefined ? x.start : sample(a.from)
    const to = a.to === undefined ? x.start + x.duration : sample(a.to)
    check(from >= x.start && from < to && to <= x.start + x.duration, 'invalid_range')
    check(!x.linkedId || (from === x.start && to === x.start + x.duration), 'linked_audio_range')
    if (to < x.start + x.duration) issue('clip.split', { at: to, rightId: 'tail_' + rev })
    if (from > x.start) issue('clip.split', { at: from, rightId: 'range_' + rev })
    commands.push({ type: 'clip.gain', id: from > x.start ? 'range_' + rev : id, gain: x.gain * a.factor })
    details.push(`${point(from)}–${point(to)} · ${x.gain} → ${x.gain * a.factor}`)
  } else if (a.edit === 'fade') {
    check(t.kind === 'audio' && (a.fadeIn !== undefined || a.fadeOut !== undefined), 'invalid_fade')
    const fadeIn = a.fadeIn === undefined ? x.fadeIn : sample(a.fadeIn)
    const fadeOut = a.fadeOut === undefined ? x.fadeOut : sample(a.fadeOut)
    issue('clip.fade', { fadeIn, fadeOut })
    details.push(`↗ ${point(fadeIn)} · ↘ ${point(fadeOut)}`)
  } else if (a.edit === 'move' || a.edit === 'trim') {
    const start = snap(a.at)
    const span = a.edit === 'trim' ? snap(a.seconds) : x.duration
    issue('clip.' + a.edit, a.edit === 'trim' ? { start, duration: span } : { start })
    details.push(`${point(x.start)}–${point(x.start + x.duration)} → ${point(start)}–${point(start + span)}`)
    if (x.linkedId) details.push('+ ' + x.linkedId)
  } else check(false, 'invalid_change')
  const request = { base: rev, requestId: randomUUID(), commands }
  const after = host.edit(p.id, scope, { ...request, action: 'preview' })
  check(endOf(after.project) <= 120 * TICKS, 'film_too_long')
  const delta = details.join(' · ')
  if (a.action === 'preview') return { stage: 'preview', rev, delta, proposed: describe(after) }
  const expires = Date.now() + 300000
  const [fr, en] = { volume: ['volume', 'volume'], fade: ['fondu', 'fade'], move: ['déplacement', 'move'], trim: ['coupe', 'trim'] }[a.edit]
  const question = (fr, en) => ({ fr, en })
  const ok = await c.ask(question(`Appliquer cette correction (${fr}) ? ${delta}`, `Apply this ${en} change? ${delta}`))
  guard()
  check(ok === true && Date.now() < expires, 'change_not_approved')
  const saved = host.edit(p.id, scope, { ...request, action: 'edit' })
  return { stage: 'edit', ...describe(saved) }
}

async function portable (c, project, file) {
  const p = structuredClone(project)
  if (p.meta) p.meta = Object.fromEntries(Object.entries(p.meta).filter(([key]) => ['captions', 'grade', 'aspect'].includes(key)))
  p.assets = p.assets.filter(a => p.clips.some(x => x.assetId === a.id))
  const envelope = { format: 'studio.portable', version: 1, project: p, media: [] }
  const limit = (c.mission ? 25 : 40) * 1024 * 1024
  let remaining = limit - Buffer.byteLength(JSON.stringify(envelope))
  for (const id of new Set(p.assets.map(a => a.id.replace(/^sound_/, '')))) {
    const { item, path } = c.host.openMedia(p.id, id, c.scope)
    remaining -= 4 * Math.ceil(item.size / 3) + 4096
    if (remaining < 0) return false
    const bytes = await readFile(path), sha256 = digest(bytes)
    check(bytes.length === item.size && id === 'me_' + sha256.slice(0, 32), 'media_changed')
    envelope.media.push({ id, name: item.name, kind: item.kind, mime: item.mime, size: item.size, sha256, data: bytes.toString('base64') })
  }
  c.guard()
  await writeFile(file, JSON.stringify(envelope), { flag: 'wx', mode: 0o600 })
  return true
}

export async function deliver (c, { project, rev }, height) {
  const { jobs, scope, guard, host } = c, id = project.id
  check([360, 720, 1080].includes(height), 'invalid_height')
  const seconds = endOf(project) / TICKS
  check(seconds > 0 && seconds <= 120 && project.fps.num === 24 && project.fps.den === 1, 'invalid_film_range')
  let job = jobs.start(id, scope, { base: rev, start: 0, end: endOf(project), height })
  const until = Date.now() + 20000, key = job.jobId
  while (job.state === 'running' && Date.now() < until) {
    await delay(250, undefined, { signal: c.signal })
    guard()
    job = jobs.status(id, scope)
    check(job?.jobId === key, 'export_changed')
  }
  if (job.state === 'running') return { stage: 'rendering', rev, height }
  check(job.state === 'ready', job.error || 'render_failed')
  guard()
  check(host.editor(id, scope).rev === rev, 'stale_revision')
  const src = jobs.download(id, scope, key)
  if (c.mission && (await stat(src)).size > 25 * 1024 * 1024) return { stage: 'too_large', rev, height, limitMiB: 25 }
  const { review, ...checked } = await verifyFilm(src, seconds, c.signal)
  guard()
  check(host.editor(id, scope).rev === rev, 'stale_revision')
  const dir = c.output(), out = join(dir, `film-${c.mission ? c.id + '-' : ''}v${rev}-${height}p-${randomUUID().slice(0, 8)}`)
  // The runner collects out even after an interrupted turn. Do all async
  // work outside it, then expose complete, exclusive files at the checked rev.
  const parent = c.mission || dir, temp = await mkdtemp(join(parent, '.studio-'))
  const staged = join(temp, 'film')
  let backup
  try {
    await copyFile(src, staged + '.mp4', constants.COPYFILE_EXCL)
    backup = await portable(c, project, staged + '.kaby.json')
    guard()
    check(host.editor(id, scope).rev === rev, 'stale_revision')
    check(c.output() === dir && realpathSync(temp) === temp, 'unsafe_directory')
    linkSync(staged + '.mp4', out + '.mp4')
    try { if (backup) linkSync(staged + '.kaby.json', out + '.kaby.json') } catch (e) {
      if (realpathSync(out + '.mp4') === out + '.mp4' && dirname(out) === dir) unlinkSync(out + '.mp4')
      throw e
    }
  } finally {
    if (dirname(temp) === parent && basename(temp).startsWith('.studio-') && realpathSync(temp) === temp) await rm(temp, { recursive: true })
  }
  return { stage: 'ready', rev, height, checked, review, seconds: decimal(endOf(project)), video: relative(c.mission || c.cwd, out + '.mp4'),
    ...(backup ? { editable: relative(c.mission || c.cwd, out + '.kaby.json') } : { warning: 'portable_too_large' }) }
}
