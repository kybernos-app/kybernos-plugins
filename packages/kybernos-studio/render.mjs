// Local, bounded FFmpeg probing and rendering for Studio. Paths come from the
// trusted host; user data never becomes a shell command or a filter option.
import { spawn } from 'node:child_process'
import { accessSync, constants, existsSync, lstatSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, basename, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { MAX_TIME, TICKS, sampleAt, validateProject } from './core/model.mjs'
import { playbackPlan } from './core/plan.mjs'

export const MAX_PEAKS = 200
export const MAX_RENDER_SECONDS = 6 * 3600
export const RENDER_SAMPLE_RATE = 48000
const MAX_RENDER_TICKS = MAX_RENDER_SECONDS * TICKS
const MAX_PROBE_AUDIO_SECONDS = 3600
const MAX_PROBE_AUDIO_BYTES = 64 * 1024 * 1024
const MAX_PROBE_META_BYTES = 1024 * 1024
const MAX_PROBE_META_MS = 15000
const MAX_PROBE_AUDIO_MS = 30000
const MAX_RENDER_MS = MAX_RENDER_SECONDS * 1000
const MAX_RENDER_CLIPS = 500
const MAX_CAPTIONS = 200
const MAX_STDERR_BYTES = 128 * 1024
// Deny network, pipe, concat, playlist and device demuxers. Only the media
// containers Studio accepts can be opened, from a local file path.
const SAFE_FORMATS = 'mov,matroska,webm,mp3,wav,ogg,gif,image2,image2pipe,jpeg_pipe,png_pipe,webp_pipe'
const FONT_CANDIDATES = [
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/System/Library/Fonts/Helvetica.ttc',
  '/System/Library/Fonts/Supplemental/Helvetica.ttc',
  '/Library/Fonts/Arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf'
]

function fail (code, message) {
  const error = new Error(message || code)
  error.code = code
  return error
}

function abortedError () {
  const error = new Error('aborted')
  error.name = 'AbortError'
  error.code = 'aborted'
  return error
}

function throwIfAborted (signal) {
  if (signal?.aborted) throw abortedError()
}

function ffmpegBinary () {
  try {
    accessSync('/opt/homebrew/bin/ffmpeg', constants.X_OK)
    return '/opt/homebrew/bin/ffmpeg'
  } catch {
    return 'ffmpeg'
  }
}

function mediaPath (value) {
  if (typeof value !== 'string' || !value || value.length > 4096 || value.includes('\0') || !isAbsolute(value)) {
    throw fail('invalid_path')
  }
  if (/^(?:file|pipe|concat|subfile|http|https|tcp|udp|rtmp|rtmps|data):/i.test(value)) throw fail('invalid_path')
  let stat
  try { stat = statSync(value) } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') throw fail('media_not_found')
    throw fail('invalid_path')
  }
  if (!stat.isFile()) throw fail('invalid_path')
  return resolve(value)
}

function plain (value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function finite (value) {
  return typeof value === 'number' && Number.isFinite(value)
}

/** Run one bounded FFmpeg process; no shell and no inherited stdin. */
function runFFmpeg (args, { signal, timeoutMs, failureCode = 'media_decode_failed', onStdout, maxStdoutBytes = 1024 * 1024 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) { rejectPromise(abortedError()); return }
    let child
    try {
      child = spawn(ffmpegBinary(), args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      rejectPromise(error?.code === 'ENOENT' ? fail('ffmpeg_unavailable') : fail('ffmpeg_failed'))
      return
    }
    let settled = false
    let aborted = false
    let timedOut = false
    let killed = false
    let stderr = ''
    let stdoutBytes = 0
    let stdoutText = ''
    let callbackError = null
    let timer = null
    let killTimer = null
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      signal?.removeEventListener?.('abort', onAbort)
    }
    const stop = () => {
      if (killed || child.exitCode !== null || child.signalCode !== null) return
      killed = true
      try { child.kill('SIGTERM') } catch { /* already gone */ }
      killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) {
          try { child.kill('SIGKILL') } catch { /* already gone */ }
        }
      }, 1000)
    }
    const onAbort = () => { aborted = true; stop() }
    const finish = (error, value) => {
      if (settled) return
      settled = true
      cleanup()
      if (error) rejectPromise(error); else resolvePromise(value)
    }
    signal?.addEventListener?.('abort', onAbort, { once: true })
    timer = setTimeout(() => { timedOut = true; stop() }, timeoutMs)
    child.on('error', error => {
      finish(error?.code === 'ENOENT' ? fail('ffmpeg_unavailable') : fail('ffmpeg_failed'))
    })
    child.stderr.on('data', chunk => {
      stderr += chunk.toString('utf8')
      if (stderr.length > MAX_STDERR_BYTES) stderr = stderr.slice(-MAX_STDERR_BYTES)
    })
    child.stdout.on('data', chunk => {
      if (settled) return
      stdoutBytes += chunk.length
      if (stdoutBytes > maxStdoutBytes) {
        callbackError = fail('ffmpeg_output_too_large')
        stop()
        return
      }
      try {
        if (onStdout) onStdout(chunk)
        else {
          stdoutText += chunk.toString('utf8')
          if (stdoutText.length > maxStdoutBytes) stdoutText = stdoutText.slice(-maxStdoutBytes)
        }
      } catch (error) {
        callbackError = error instanceof Error ? error : fail('callback_failed')
        stop()
      }
    })
    child.on('close', (code, childSignal) => {
      if (aborted) { finish(abortedError()); return }
      if (timedOut) { finish(fail(timeoutMs >= MAX_RENDER_MS ? 'render_timeout' : 'probe_timeout')); return }
      if (callbackError) { finish(callbackError); return }
      if (code === 0) { finish(null, { stderr, stdout: stdoutText }); return }
      const lower = stderr.toLowerCase()
      if (failureCode === 'film_decode_failed' && /no such filter: ['"]?(blackdetect|freezedetect|silencedetect|ebur128)\b/.test(lower)) {
        finish(fail('review_filter_unavailable')); return
      }
      const mapped = failureCode === 'media_decode_failed' && /no such file or directory|not a file/.test(lower)
        ? 'media_not_found'
        : failureCode === 'media_decode_failed' && /stream specifier .* matches no streams|does not contain any stream/.test(lower)
          ? 'missing_stream'
          : failureCode
      finish(fail(mapped))
    })
  })
}

// Fail before requesting a paid shot if this machine cannot finish the edit.
export async function checkFilmEncoders (signal) {
  const { stdout } = await runFFmpeg(['-nostdin', '-hide_banner', '-encoders'], { signal, timeoutMs: 10000 })
  if (!/\blibx264\s/.test(stdout) || !/\baac\s/.test(stdout)) throw fail('film_encoders_unavailable')
}

// Technical cues, not a verdict on a creative choice. Only emit numbers and
// fixed tags; neither filenames nor raw FFmpeg diagnostics belong in the chat.
function reviewSignals (log) {
  const integrated = /^\s*I:\s*(-?\d+(?:\.\d+)?) LUFS/m.exec(log)
  const peak = /^\s*Peak:\s*(-?\d+(?:\.\d+)?|-inf) dBFS/m.exec(log)
  if (!integrated || !peak || log.length >= MAX_STDERR_BYTES) return { status: 'unavailable' }
  const cues = []
  for (const m of log.matchAll(/^\[[^\]\n]+\] (?:lavfi\.freezedetect\.)?(black|freeze|silence)_start:\s*(\d+(?:\.\d+)?)/gm)) {
    if (Number.isFinite(Number(m[2]))) cues.push({ kind: m[1], at: Number(m[2]) })
  }
  const peakDb = peak[1] === '-inf' ? null : Number(peak[1])
  return { status: 'measured', integratedLufs: Number(integrated[1]), truePeakDb: peakDb,
    cues: cues.sort((a, b) => a.at - b.at).slice(0, 24), omitted: Math.max(0, cues.length - 24) }
}

// MP4 duration alone can describe the soundtrack while the last video frame
// is missing. Decode both tracks, counting original frames without duplication.
export async function verifyFilm (file, seconds, signal) {
  const decode = filters => runFFmpeg(['-nostdin', '-hide_banner', '-v', filters.length ? 'info' : 'error', '-xerror', '-nostats', '-progress', 'pipe:1',
    '-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2', '-i', mediaPath(file),
    '-map', '0:v:0', '-map', '0:a:0', ...filters, '-fps_mode', 'passthrough', '-f', 'null', '-'],
  { signal, timeoutMs: 120000, failureCode: 'film_decode_failed' })
  const { stdout, stderr } = await decode(['-vf', 'blackdetect=d=0.04:pix_th=0.04:pic_th=0.98,freezedetect=n=-50dB:d=0.5',
    '-af', 'silencedetect=n=-50dB:d=0.5,ebur128=peak=true:framelog=verbose']).catch(error => {
    // A lean build may omit an analysis filter. Never waive the full decode,
    // repeat a generation, or turn a corrupt stream into a successful review.
    if (error.code !== 'review_filter_unavailable') throw error
    return decode([])
  })
  const frames = Number([...stdout.matchAll(/^frame=\s*(\d+)/gm)].at(-1)?.[1])
  if (!stdout.includes('progress=end') || frames !== Math.ceil(seconds * 24 - 1e-8)) throw fail('film_duration_mismatch')
  return { frames, fps: 24, audio: true, review: reviewSignals(stderr) }
}

function parseProbeMetadata (text) {
  const input = text.split(/\nOutput #0/)[0]
  let duration = 0
  const durationMatch = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(input)
  if (durationMatch) duration = Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3])
  let width = 0
  let height = 0
  let hasAudio = false
  let rotation = 0
  for (const line of input.split(/\r?\n/)) {
    if (/Stream #\d+:\d+.*\bAudio:/.test(line)) hasAudio = true
    if (!width && /Stream #\d+:\d+.*\bVideo:/.test(line)) {
      const dimensions = /(?:^|[\s,])(\d{1,5})x(\d{1,5})(?=[\s,\[])/.exec(line)
      if (dimensions) { width = Number(dimensions[1]); height = Number(dimensions[2]) }
    }
    const turn = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(line)
    if (turn) rotation = Number(turn[1])
  }
  if (Math.abs(Math.round(rotation / 90)) % 2 === 1) [width, height] = [height, width]
  return { duration: Number.isFinite(duration) && duration >= 0 ? duration : 0, width, height, hasAudio }
}

function probeArgs (path) {
  return [
    '-hide_banner', '-nostdin', '-v', 'info', '-nostats',
    '-protocol_whitelist', 'file', '-format_whitelist', SAFE_FORMATS,
    '-i', path, '-map', '0:v:0?', '-map', '0:a:0?', '-t', '0', '-f', 'null', '-'
  ]
}

/** Probe a local extensionless file without ffprobe. Peaks cover at most the first hour. */
export async function probeMedia (path, { signal } = {}) {
  throwIfAborted(signal)
  const file = mediaPath(path)
  const meta = await runFFmpeg(probeArgs(file), {
    signal, timeoutMs: MAX_PROBE_META_MS, failureCode: 'media_decode_failed', maxStdoutBytes: MAX_PROBE_META_BYTES
  })
  const parsed = parseProbeMetadata(meta.stderr)
  if (!parsed.hasAudio) return { ...parsed, peaks: [] }
  const peaks = new Array(MAX_PEAKS).fill(0)
  const waveDuration = parsed.duration > 0 ? Math.min(parsed.duration, MAX_PROBE_AUDIO_SECONDS) : MAX_PROBE_AUDIO_SECONDS
  const bucketSamples = Math.max(1, Math.floor(waveDuration * 8000 / MAX_PEAKS))
  let carry = null
  let sampleIndex = 0
  const consume = bytes => {
    if (carry !== null) {
      bytes = Buffer.concat([Buffer.from([carry]), bytes])
      carry = null
    }
    let at = 0
    for (; at + 1 < bytes.length; at += 2) {
      const sample = bytes.readInt16LE(at)
      const bucket = Math.min(MAX_PEAKS - 1, Math.floor(sampleIndex / bucketSamples))
      const value = Math.min(1, Math.abs(sample) / 32768)
      if (value > peaks[bucket]) peaks[bucket] = value
      sampleIndex++
    }
    if (at < bytes.length) carry = bytes[at]
  }
  await runFFmpeg([
    '-hide_banner', '-nostdin', '-v', 'error', '-nostats',
    '-protocol_whitelist', 'file', '-format_whitelist', SAFE_FORMATS,
    '-i', file, '-vn', '-sn', '-dn', '-map', '0:a:0',
    '-t', String(MAX_PROBE_AUDIO_SECONDS), '-ac', '1', '-ar', '8000', '-f', 's16le', '-'
  ], {
    signal, timeoutMs: MAX_PROBE_AUDIO_MS, failureCode: 'media_decode_failed',
    maxStdoutBytes: MAX_PROBE_AUDIO_BYTES, onStdout: consume
  })
  return { ...parsed, peaks }
}

function validateMeta (meta) {
  if (meta === undefined) return { aspect: '16:9', grade: { brightness: 100, contrast: 100, saturation: 100 }, captions: [] }
  if (!plain(meta)) throw fail('invalid_meta')
  const aspect = meta.aspect ?? '16:9'
  if (!['16:9', '9:16', '1:1'].includes(aspect)) throw fail('invalid_aspect')
  const rawGrade = meta.grade ?? {}
  if (!plain(rawGrade)) throw fail('invalid_grade')
  const grade = {}
  for (const [key, fallback] of [['brightness', 100], ['contrast', 100], ['saturation', 100]]) {
    const value = rawGrade[key] ?? fallback
    if (!finite(value) || value < 0 || value > 200) throw fail('invalid_grade')
    grade[key] = value
  }
  const rawCaptions = meta.captions ?? []
  if (!Array.isArray(rawCaptions) || rawCaptions.length > MAX_CAPTIONS) throw fail('invalid_captions')
  const captions = []
  for (const caption of rawCaptions) {
    if (!plain(caption) || typeof caption.id !== 'string' || !caption.id || caption.id.length > 96 ||
      typeof caption.text !== 'string' || !caption.text || caption.text.length > 2000 || caption.text.includes('\0') ||
      !Number.isSafeInteger(caption.at) || !Number.isSafeInteger(caption.end) ||
      caption.at < 0 || caption.end > MAX_TIME || caption.end <= caption.at) throw fail('invalid_captions')
    captions.push({ id: caption.id, text: caption.text, at: caption.at, end: caption.end })
  }
  return { aspect, grade, captions }
}

function dimensions (aspect, height) {
  const short = height
  if (aspect === '16:9') return { width: Math.round(short * 16 / 9), height: short }
  if (aspect === '9:16') return { width: short, height: Math.round(short * 16 / 9) }
  return { width: short, height: short }
}

function seconds (value) {
  return Number((value / TICKS).toFixed(9)).toString()
}

function sampleSeconds (samples) {
  return Number((samples / RENDER_SAMPLE_RATE).toFixed(9)).toString()
}

function escapeFilterValue (value) {
  return String(value).replace(/([\\':,\[\];])/g, '\\$1')
}

function captionFont () {
  for (const candidate of FONT_CANDIDATES) {
    try {
      accessSync(candidate, constants.R_OK)
      if (statSync(candidate).isFile()) return candidate
    } catch { /* try the next installed font */ }
  }
  return null
}

function audioGainFilter (event, clip, segStart, gain) {
  const fadeIn = clip ? clip.fadeIn / TICKS : 0
  const fadeOut = clip ? clip.fadeOut / TICKS : 0
  if (gain === 0) return 'volume=0'
  if (fadeIn <= 0 && fadeOut <= 0) return 'volume=' + gain
  const pre = (segStart - event.start) / TICKS
  const remainingOut = (event.end - segStart) / TICKS
  const inPart = fadeIn > 0 ? `min(1,max(0,(t+${pre})/${fadeIn}))` : '1'
  const outPart = fadeOut > 0 ? `min(1,max(0,(${remainingOut}-t)/${fadeOut}))` : '1'
  return `volume=volume='${gain}*${inPart}*${outPart}':eval=frame`
}

/**
 * Render an absolute tick range of a Studio project as a local H.264/AAC MP4.
 * Resolution happens only after the complete, faststart MP4 is renamed to output.
 */
export async function renderMovie ({ project, resolveMedia, output, start, end, signal, onProgress, height = 720, maxBytes = 2 ** 31 } = {}) {
  throwIfAborted(signal)
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw fail('invalid_output')
  if (!plain(project)) throw fail('invalid_project')
  const { meta: rawMeta, ...core } = project
  try { validateProject(core) } catch (error) { throw fail(error?.code || 'invalid_project') }
  const meta = validateMeta(rawMeta)
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > MAX_TIME || end <= start) throw fail('invalid_range')
  if (end - start > MAX_RENDER_TICKS) throw fail('range_too_large')
  if (typeof height !== 'number' || ![360, 720, 1080].includes(height)) throw fail('invalid_height')
  if (typeof resolveMedia !== 'function') throw fail('invalid_resolver')
  if (typeof output !== 'string' || !output || output.length > 4096 || output.includes('\0') || !isAbsolute(output)) throw fail('invalid_output')
  const outputPath = resolve(output)
  const outDir = dirname(outputPath)
  try { if (!statSync(outDir).isDirectory()) throw new Error('not a directory') } catch { throw fail('storage_unavailable') }
  if (existsSync(outputPath) && statSync(outputPath).isDirectory()) throw fail('invalid_output')
  const plan = playbackPlan(core)
  const clipsById = new Map(core.clips.map(clip => [clip.id, clip]))
  const { width, height: outHeight } = dimensions(meta.aspect, height)
  const fps = `${core.fps.num}/${core.fps.den}`
  const rangeSec = (end - start) / TICKS
  const outputCanonical = existsSync(outputPath) ? realpathSync(outputPath) : join(realpathSync(outDir), basename(outputPath))

  const resolvePath = (assetId) => {
    let value
    try { value = resolveMedia(assetId) } catch { throw fail('missing_media') }
    if (typeof value !== 'string') throw fail('missing_media')
    const file = mediaPath(value)
    let canonical
    try { canonical = realpathSync(file) } catch { throw fail('missing_media') }
    if (canonical === outputCanonical) {
      throw fail('output_conflict')
    }
    return file
  }

  const selectedPicture = []
  for (const event of plan.picture) {
    const segStart = Math.max(event.start, start)
    const segEnd = Math.min(event.end, end)
    if (segEnd <= segStart) continue
    selectedPicture.push({ event, segStart, segEnd })
  }
  const selectedAudio = []
  for (const event of plan.audio) {
    const segStart = Math.max(event.start, start)
    const segEnd = Math.min(event.end, end)
    if (segEnd <= segStart) continue
    const startSample = sampleAt(segStart)
    const endSample = sampleAt(segEnd)
    if (endSample <= startSample) continue
    const sourceSample = event.sourceSample + Math.round((segStart - event.start) * RENDER_SAMPLE_RATE / TICKS)
    selectedAudio.push({
      event, clip: clipsById.get(event.id), segStart, startSample, endSample,
      sourceSample, relativeStartSample: Math.max(0, startSample - sampleAt(start)),
      gain: event.gain
    })
  }
  if (selectedPicture.length + selectedAudio.length > MAX_RENDER_CLIPS) throw fail('too_many_clips')

  const inputs = []
  const filters = []
  const captionDirs = []
  let tempOut = null
  let renamed = false
  try {
    // Resolve all media before creating temporary output or starting FFmpeg.
    for (const segment of selectedPicture) {
      segment.path = resolvePath(segment.event.assetId)
    }
    for (const segment of selectedAudio) {
      segment.path = resolvePath(segment.event.assetId)
    }
    // Picture composition: a black base plus per-clip overlays at absolute timeline positions.
    let inputIndex = 0
    let last = 'vbase'
    // The base and every normalized overlay have the same frame clock. A
    // rounded decimal time (73/24 for example) can exclude the first frame.
    const ticksPerFrame = TICKS * core.fps.den / core.fps.num
    const frameAt = t => Math.ceil((t - start) / ticksPerFrame)
    filters.push(`color=c=black:s=${width}x${outHeight}:r=${fps}:duration=${seconds(end - start)}[vbase]`)
    let pictureIndex = 0
    for (const segment of selectedPicture) {
      const { event, segStart, segEnd, path } = segment
      const sourceOffsetTicks = event.offset + (segStart - event.start)
      const sourceOffsetSec = sourceOffsetTicks / TICKS
      const segDurSec = (segEnd - segStart) / TICKS
      const isImage = event.kind === 'image'
      if (isImage) {
        inputs.push(['-protocol_whitelist', 'file', '-format_whitelist', SAFE_FORMATS, '-stream_loop', '-1', '-i', path])
      } else {
        inputs.push([
          '-protocol_whitelist', 'file', '-format_whitelist', SAFE_FORMATS,
          ...(sourceOffsetTicks > 0 ? ['-ss', seconds(sourceOffsetTicks)] : []), '-i', path
        ])
      }
      const source = inputIndex++
      const eq = []
      if (meta.grade.brightness !== 100) eq.push('brightness=' + ((meta.grade.brightness - 100) / 200))
      if (meta.grade.contrast !== 100) eq.push('contrast=' + (meta.grade.contrast / 100))
      if (meta.grade.saturation !== 100) eq.push('saturation=' + (meta.grade.saturation / 100))
      const trim = isImage
        ? `trim=start=${sourceOffsetSec}:duration=${segDurSec}`
        : `trim=duration=${segDurSec}`
      const clipFilter = [
        trim, 'setpts=PTS-STARTPTS', `fps=${fps}`,
        `scale=${width}:${outHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
        ...(eq.length ? ['eq=' + eq.join(':')] : []),
        `pad=${width}:${outHeight}:(ow-iw)/2:(oh-ih)/2:color=black`,
        'setsar=1', 'format=yuv420p',
        `setpts=PTS-STARTPTS+${frameAt(segStart)}`
      ].join(',')
      filters.push(`[${source}:v:0]${clipFilter}[p${pictureIndex}]`)
      const next = `v${pictureIndex}`
      const relStart = frameAt(segStart)
      const relEnd = frameAt(segEnd)
      filters.push(`[${last}][p${pictureIndex}]overlay=0:0:eof_action=pass:repeatlast=0:shortest=0:enable='gte(n,${relStart})*lt(n,${relEnd})'[${next}]`)
      last = next
      pictureIndex++
    }

    // Audio mix: a silent stereo base guarantees gaps and an AAC track even when no clip is audible.
    const durationText = seconds(end - start)
    let audioInputs = 0
    const audioLabels = []
    filters.push(`anullsrc=r=${RENDER_SAMPLE_RATE}:cl=stereo,atrim=duration=${durationText},aformat=sample_fmts=fltp:channel_layouts=stereo[silence]`)
    let audioIndex = 0
    for (const segment of selectedAudio) {
      const { event, clip, path } = segment
      const segmentStartSample = segment.startSample
      const segmentEndSample = segment.endSample
      const segDurSamples = segmentEndSample - segmentStartSample
      const sourceStartSec = sampleSeconds(segment.sourceSample)
      inputs.push([
        '-protocol_whitelist', 'file', '-format_whitelist', SAFE_FORMATS,
        ...(segment.sourceSample > 0 ? ['-ss', sourceStartSec] : []), '-i', path
      ])
      const source = inputIndex++
      const gainFilter = audioGainFilter(event, clip, segment.segStart, segment.gain)
      const delay = segment.relativeStartSample > 0
        ? `,adelay=delays=${segment.relativeStartSample}S:all=1`
        : ''
      filters.push(`[${source}:a:0]atrim=duration=${sampleSeconds(segDurSamples)},asetpts=PTS-STARTPTS,aresample=${RENDER_SAMPLE_RATE},aformat=sample_fmts=fltp:channel_layouts=stereo,${gainFilter}${delay}[a${audioIndex}]`)
      audioLabels.push(`[a${audioIndex}]`)
      audioInputs++
      audioIndex++
    }
    if (audioInputs === 0) {
      filters.push(`[silence]atrim=duration=${durationText},asetpts=PTS-STARTPTS[aout]`)
    } else {
      filters.push(`[silence]${audioLabels.join('')}amix=inputs=${audioInputs + 1}:duration=longest:dropout_transition=0:normalize=0,atrim=duration=${durationText},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:channel_layouts=stereo[aout]`)
    }

    // Final video normalization and optional captions.
    // Do not resample the already CFR composite: fps can discard the last
    // frame when framesync emits EOF at its timestamp rather than one later.
    filters.push(`[${last}]trim=end_frame=${frameAt(end)},setpts=PTS-STARTPTS,format=yuv420p[vclean]`)
    let videoLabel = 'vclean'
    const rangeCaptions = meta.captions.filter(caption => Math.min(caption.end, end) > Math.max(caption.at, start))
    if (rangeCaptions.length > 0) {
      const font = captionFont()
      if (!font) throw fail('captions_unavailable')
      const captionTempDir = mkdtempSync(join(tmpdir(), 'kybernos-studio-captions-'))
      captionDirs.push(captionTempDir)
      const fontSize = Math.max(14, Math.round(outHeight * 0.055))
      const margin = Math.max(10, Math.round(outHeight * 0.06))
      const border = Math.max(1, Math.round(fontSize / 16))
      let captionIndex = 0
      for (const caption of rangeCaptions) {
        const capStart = Math.max(caption.at, start)
        const capEnd = Math.min(caption.end, end)
        if (capEnd <= capStart) continue
        const textFile = join(captionTempDir, `caption-${captionIndex}.txt`)
        writeFileSync(textFile, caption.text.replace(/\r\n?/g, '\n') + '\n', 'utf8')
        const next = `vc${captionIndex}`
        filters.push(`[${videoLabel}]drawtext=fontfile=${escapeFilterValue(font)}:textfile=${escapeFilterValue(textFile)}:expansion=none:fontsize=${fontSize}:fontcolor=white:borderw=${border}:bordercolor=black@0.85:x=(w-text_w)/2:y=h-text_h-${margin}:enable='between(t,${seconds(capStart - start)},${seconds(capEnd - start)})'[${next}]`)
        videoLabel = next
        captionIndex++
      }
    }
    filters.push(`[${videoLabel}]format=yuv420p[vout]`)

    tempOut = join(outDir, `.${basename(outputPath)}.${process.pid}.${randomBytes(8).toString('hex')}.part.mp4`)
    if (existsSync(tempOut)) throw fail('storage_unavailable')
    const ffArgs = [
      '-hide_banner', '-nostdin', '-v', 'error', '-nostats', '-progress', 'pipe:1', '-y',
      ...inputs.flat(),
      '-filter_complex', filters.join(';'),
      '-map', '[vout]', '-map', '[aout]',
      // Give the final packet a full frame duration. Otherwise MP4's edit
      // list can hide frame 49 of 49 even though the encoder reports 49.
      '-r', fps, '-fps_mode', 'cfr',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ar', String(RENDER_SAMPLE_RATE), '-ac', '2',
      '-map_metadata', '-1', '-movflags', '+faststart', '-f', 'mp4',
      '-t', durationText, '-fs', String(maxBytes),
      tempOut
    ]
    let lastProgress = -1
    let progressBuffer = ''
    const progress = chunk => {
      progressBuffer += chunk.toString('utf8')
      let newline
      while ((newline = progressBuffer.indexOf('\n')) >= 0) {
        const line = progressBuffer.slice(0, newline).trim()
        progressBuffer = progressBuffer.slice(newline + 1)
        const match = /^out_time_us=(\d+)$/.exec(line)
        const matchMs = match ? null : /^out_time_ms=(\d+)$/.exec(line)
        const micros = match ? Number(match[1]) : matchMs ? Number(matchMs[1]) : NaN
        if (Number.isFinite(micros) && typeof onProgress === 'function') {
          const fraction = Math.max(0, Math.min(1, micros / 1000000 / rangeSec))
          if (fraction !== lastProgress) { lastProgress = fraction; onProgress(fraction) }
        }
      }
      if (progressBuffer.length > 4096) progressBuffer = progressBuffer.slice(-4096)
    }
    await runFFmpeg(ffArgs, {
      signal, timeoutMs: MAX_RENDER_MS, failureCode: 'media_decode_failed', onStdout: progress, maxStdoutBytes: 2 * 1024 * 1024
    })
    throwIfAborted(signal)
    let stat
    try { stat = lstatSync(tempOut) } catch { throw fail('render_output_failed') }
    if (!stat.isFile() || stat.size <= 0) throw fail('render_output_failed')
    if (stat.size >= maxBytes) throw fail('export_limit')
    try { renameSync(tempOut, outputPath) } catch { throw fail('storage_unavailable') }
    renamed = true
    tempOut = null
    if (typeof onProgress === 'function' && lastProgress !== 1) onProgress(1)
    return { output: outputPath, width, height: outHeight, duration: rangeSec, fps: { ...core.fps } }
  } finally {
    if (tempOut && !renamed) {
      try { rmSync(tempOut, { force: true }) } catch { /* best effort cleanup of our exact temp */ }
    }
    for (const dir of captionDirs) {
      if (typeof dir === 'string' && basename(dir).startsWith('kybernos-studio-captions-')) {
        try { rmSync(dir, { recursive: true, force: true }) } catch { /* best effort cleanup */ }
      }
    }
  }
}
