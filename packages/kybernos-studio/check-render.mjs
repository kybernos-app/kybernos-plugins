import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { probeMedia, renderMovie } from './render.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const TICKS = 240000
const ffmpeg = (() => {
  try { return existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg' } catch { return 'ffmpeg' }
})()
const base = realpathSync(tmpdir())
const dir = mkdtempSync(join(base, 'studio-render-check-'))
const out = join(dir, 'out.mp4')
const make = (name, args) => {
  const file = join(dir, name)
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args, file], { timeout: 30000, encoding: 'utf8' })
  if (r.status !== 0) throw new Error('fixture failed: ' + (r.stderr || r.error || r.status))
  return file
}
const decode = async (file) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', file, '-map', '0:v:0', '-map', '0:a:0', '-f', 'null', '-'], { timeout: 30000, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
}
const frameRgb = (file, at) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { timeout: 30000 })
  assert.equal(r.status, 0)
  const rgb = r.stdout
  assert.ok(rgb.length > 0)
  let sum = [0, 0, 0]
  for (let i = 0; i + 2 < rgb.length; i += 3) { sum[0] += rgb[i]; sum[1] += rgb[i + 1]; sum[2] += rgb[i + 2] }
  const pixels = rgb.length / 3
  return sum.map(value => value / pixels)
}
const audioPeak = (file, at, duration) => {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-ss', String(at), '-t', String(duration), '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { timeout: 30000 })
  assert.equal(r.status, 0)
  let peak = 0
  for (let i = 0; i + 1 < r.stdout.length; i += 2) peak = Math.max(peak, Math.abs(r.stdout.readInt16LE(i)) / 32768)
  return peak
}
const project = (extra = {}) => ({
  version: 1, id: 'render-test', title: 'Render test', fps: { num: 24, den: 1 },
  assets: [
    { id: 'video', kind: 'video', duration: 2 * TICKS },
    { id: 'silent', kind: 'video', duration: 2 * TICKS },
    { id: 'image', kind: 'image', duration: TICKS },
    { id: 'sound', kind: 'audio', duration: 2 * TICKS },
    { id: 'sound_me_video', kind: 'audio', duration: 2 * TICKS }
  ],
  tracks: [
    { id: 'v1', kind: 'video', locked: false, gain: 1, muted: false },
    { id: 'a1', kind: 'audio', locked: false, gain: 1, muted: false },
    { id: 'a2', kind: 'audio', locked: false, gain: 1, muted: false }
  ],
  clips: [
    { id: 'v1-clip', trackId: 'v1', assetId: 'video', start: 0, offset: 0, duration: 2 * TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
    { id: 'audio-clip', trackId: 'a1', assetId: 'sound_me_video', start: 0, offset: 0, duration: 2 * TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }
  ],
  ...extra
})
const paths = {}
let failed = 0
try {
  paths.video = make('video.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=24:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-shortest'
  ])
  paths.silent = make('silent.mp4', [
    '-f', 'lavfi', '-i', 'testsrc2=size=128x72:rate=25:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an'
  ])
  paths.image = make('image.png', ['-f', 'lavfi', '-i', 'color=c=orange:size=320x240:duration=1', '-frames:v', '1'])
  paths.sound = make('sound.wav', ['-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=48000:duration=2'])
  paths.note = join(dir, 'not-media.bin')
  writeFileSync(paths.note, 'plain text, not a media container')
  paths.videoBlob = join(dir, 'video-blob')
  copyFileSync(paths.video, paths.videoBlob)

  const videoProbe = await probeMedia(paths.video)
  assert.ok(videoProbe.hasAudio)
  assert.ok(Math.abs(videoProbe.duration - 2) < 0.2, String(videoProbe.duration))
  assert.equal(videoProbe.width, 160)
  assert.equal(videoProbe.height, 90)
  assert.ok(videoProbe.peaks.length === 200 && videoProbe.peaks.some(p => p > 0.01) && videoProbe.peaks.every(p => p >= 0 && p <= 1))
  assert.deepEqual(await probeMedia(paths.videoBlob), videoProbe)
  const audioFormats = [
    ['sound.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=0.5', '-c:a', 'libmp3lame']],
    ['sound.m4a', ['-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=0.5', '-c:a', 'aac']],
    ['sound.ogg', ['-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=0.5', '-c:a', 'libvorbis']],
    ['sound.webm', ['-f', 'lavfi', '-i', 'sine=frequency=500:sample_rate=48000:duration=0.5', '-c:a', 'libopus']]
  ]
  for (const [name, args] of audioFormats) {
    const file = make(name, args)
    const probed = await probeMedia(file)
    assert.equal(probed.hasAudio, true, name)
    assert.ok(probed.peaks.some(p => p > 0.01), name)
  }
  const imageFormats = [
    ['picture.jpg', ['-f', 'lavfi', '-i', 'testsrc2=size=80x60:duration=1', '-frames:v', '1', '-q:v', '5']],
    ['picture.webp', ['-f', 'lavfi', '-i', 'testsrc2=size=80x60:duration=1', '-frames:v', '1', '-c:v', 'libwebp']],
    ['picture.gif', ['-f', 'lavfi', '-i', 'testsrc2=size=80x60:duration=1:rate=2', '-t', '0.5']]
  ]
  for (const [name, args] of imageFormats) {
    const file = make(name, args)
    const probed = await probeMedia(file)
    assert.equal(probed.hasAudio, false, name)
    assert.equal(probed.width, 80, name)
    assert.equal(probed.height, 60, name)
  }
  const silentProbe = await probeMedia(paths.silent)
  assert.equal(silentProbe.hasAudio, false)
  assert.deepEqual(silentProbe.peaks, [])
  assert.equal(silentProbe.width, 128)
  const imageProbe = await probeMedia(paths.image)
  assert.equal(imageProbe.width, 320)
  assert.equal(imageProbe.height, 240)
  assert.equal(imageProbe.hasAudio, false)
  const soundProbe = await probeMedia(paths.sound)
  assert.equal(soundProbe.hasAudio, true)
  assert.ok(soundProbe.peaks.some(p => p > 0.01))
  await assert.rejects(probeMedia(paths.note), error => error.code === 'media_decode_failed')
  await assert.rejects(probeMedia(join(dir, 'missing.mp4')), error => error.code === 'media_not_found')
  await assert.rejects(probeMedia('relative.mp4'), error => error.code === 'invalid_path')

  // Single video + linked audio resolved through sound_me alias.
  const result = await renderMovie({
    project: project(), resolveMedia: id => id === 'sound_me_video' || id === 'video' ? paths.videoBlob : paths[id],
    output: out, start: TICKS, end: 3 * TICKS, height: 360, onProgress: p => { assert.ok(p >= 0 && p <= 1) }
  })
  assert.equal(result.width, 640)
  assert.equal(result.height, 360)
  assert.equal(existsSync(out), true)
  await decode(out)
  const rendered = await probeMedia(out)
  assert.equal(rendered.width, 640)
  assert.equal(rendered.height, 360)
  assert.ok(rendered.hasAudio && rendered.peaks.some(p => p > 0.01))
  assert.ok(Math.abs(rendered.duration - 2) < 0.25, String(rendered.duration))
  assert.ok(audioPeak(out, 0.5, 0.5) > 0.01)
  assert.ok(audioPeak(out, 1.5, 0.25) < 0.02)
  assert.deepEqual(readdirSync(dir).filter(name => name.includes('.part.mp4')), [])

  // Multiple clips, a gap, image fitting, portrait aspect, grade, gain/fade and captions.
  const multi = project({
    meta: { aspect: '9:16', grade: { brightness: 120, contrast: 95, saturation: 80 }, captions: [{ id: 'cap1', text: 'Bonjour Studio', at: TICKS, end: 2 * TICKS }] },
    clips: [
      { id: 'v1-clip', trackId: 'v1', assetId: 'video', start: 0, offset: 0, duration: 2 * TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
      { id: 'v2-clip', trackId: 'v1', assetId: 'image', start: 3 * TICKS, offset: 0, duration: TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
      { id: 'audio-clip', trackId: 'a1', assetId: 'sound_me_video', start: 0, offset: 0, duration: 2 * TICKS, linkedId: null, gain: 0.5, fadeIn: TICKS / 4, fadeOut: TICKS / 4 },
      { id: 'sound-clip', trackId: 'a2', assetId: 'sound', start: 2 * TICKS, offset: 0, duration: TICKS, linkedId: null, gain: 0.2, fadeIn: 0, fadeOut: 0 }
    ]
  })
  const multiOut = join(dir, 'multi.mp4')
  await renderMovie({ project: multi, resolveMedia: id => id === 'sound_me_video' ? paths.video : paths[id], output: multiOut, start: 0, end: 4 * TICKS, height: 360 })
  await decode(multiOut)
  const mp = await probeMedia(multiOut)
  assert.equal(mp.width, 360)
  assert.equal(mp.height, 640)
  assert.ok(mp.hasAudio && mp.peaks.some(p => p > 0.01))
  assert.ok(frameRgb(multiOut, 0.5).some(v => v > 20))
  assert.ok(frameRgb(multiOut, 2.5).every(v => v < 12))
  const imageFrame = frameRgb(multiOut, 3.5)
  assert.ok(imageFrame[0] > imageFrame[1] && imageFrame[1] > imageFrame[2] && imageFrame[0] > 40)
  assert.ok(audioPeak(multiOut, 0.5, 0.5) > 0.01)
  assert.ok(audioPeak(multiOut, 2.25, 0.5) > 0.002)
  assert.ok(audioPeak(multiOut, 3.2, 0.5) < 0.02)

  // Fractional frame rate: 29.97 fps and a range whose end is frame-aligned.
  const frame = 240000 * 1001 / 30000
  const fractionalProject = {
    version: 1, id: 'fractional-test', title: 'Fractional', fps: { num: 30000, den: 1001 },
    assets: [{ id: 'video', kind: 'video', duration: 7 * 240000 }],
    tracks: [{ id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }],
    clips: [{ id: 'f1', trackId: 'v1', assetId: 'video', start: 0, offset: 0, duration: 60 * frame, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }]
  }
  const fractionalOut = join(dir, 'fractional.mp4')
  await renderMovie({ project: fractionalProject, resolveMedia: () => paths.video, output: fractionalOut, start: 0, end: 60 * frame, height: 360 })
  await decode(fractionalOut)
  const fp = await probeMedia(fractionalOut)
  assert.ok(Math.abs(fp.duration - 2.002) < 0.15, String(fp.duration))
  assert.equal(fp.width, 640)
  assert.equal(fp.height, 360)

  // Silent source: output still carries a silent AAC track and decodes.
  const silentProject = {
    version: 1, id: 'silent-test', title: 'Silent', fps: { num: 25, den: 1 }, assets: [{ id: 'silent', kind: 'video', duration: 2 * TICKS }],
    tracks: [{ id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }],
    clips: [{ id: 's1', trackId: 'v1', assetId: 'silent', start: 0, offset: 0, duration: 2 * TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }]
  }
  const silentOut = join(dir, 'rendered-silent.mp4')
  await renderMovie({ project: silentProject, resolveMedia: () => paths.silent, output: silentOut, start: 0, end: 2 * TICKS, height: 360 })
  await decode(silentOut)
  const sp = await probeMedia(silentOut)
  assert.equal(sp.hasAudio, true)
  assert.ok(sp.peaks.every(p => p < 0.02))

  // An empty timeline is still a valid black/silent movie of the requested range.
  const emptyProject = {
    version: 1, id: 'empty-test', title: 'Empty', fps: { num: 24, den: 1 }, assets: [],
    tracks: [{ id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }], clips: []
  }
  const emptyOut = join(dir, 'empty.mp4')
  await renderMovie({ project: emptyProject, resolveMedia: () => { throw new Error('unused') }, output: emptyOut, start: 0, end: 2 * TICKS, height: 360 })
  await decode(emptyOut)
  const ep = await probeMedia(emptyOut)
  assert.equal(ep.width, 640)
  assert.equal(ep.height, 360)
  assert.ok(ep.hasAudio && ep.peaks.every(p => p < 0.02))
  assert.ok(frameRgb(emptyOut, 1).every(v => v < 12))

  // Abort is bounded and removes our temporary output.
  const controller = new AbortController()
  const abortOut = join(dir, 'aborted.mp4')
  const abortPromise = renderMovie({
    project: multi, resolveMedia: id => id === 'sound_me_video' ? paths.video : paths[id],
    output: abortOut, start: 0, end: 4 * TICKS, height: 720, signal: controller.signal,
    onProgress: () => controller.abort()
  })
  await assert.rejects(abortPromise, error => error.code === 'aborted')
  assert.equal(existsSync(abortOut), false)
  assert.deepEqual(readdirSync(dir).filter(name => name.includes('.part.mp4')), [])
  const pre = new AbortController(); pre.abort()
  await assert.rejects(renderMovie({ project: project(), resolveMedia: id => paths[id], output: abortOut, start: 0, end: TICKS, signal: pre.signal }), error => error.code === 'aborted')
  await assert.rejects(renderMovie({ project: project(), resolveMedia: id => paths[id], output: paths.video, start: 0, end: TICKS }), error => error.code === 'output_conflict')
  await assert.rejects(renderMovie({ project: project(), resolveMedia: id => paths[id], output: abortOut, start: 0, end: 0 }), error => error.code === 'invalid_range')
  await assert.rejects(renderMovie({ project: project({ meta: { aspect: '4:3' } }), resolveMedia: id => paths[id], output: abortOut, start: 0, end: TICKS }), error => error.code === 'invalid_aspect')
  const missingAudioProject = project({
    clips: [
      { id: 'video-clip', trackId: 'v1', assetId: 'video', start: 0, offset: 0, duration: TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
      { id: 'audio-clip', trackId: 'a1', assetId: 'sound_me_video', start: 0, offset: 0, duration: TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }
    ]
  })
  await assert.rejects(renderMovie({ project: missingAudioProject, resolveMedia: id => id === 'sound_me_video' ? paths.silent : paths[id], output: abortOut, start: 0, end: TICKS }), error => error.code === 'missing_stream', 'missing audio should report missing_stream')
  console.log('Studio render: probe, mixed audio, linked sound alias, gap, image, portrait, grade, fades, captions, silent AAC, abort and safety refusals passed')
} catch (error) {
  failed = 1
  console.error(error)
} finally {
  assert.equal(dirname(realpathSync(dir)), base)
  assert.ok(dir.split('/').pop().startsWith('studio-render-check-'))
  rmSync(dir, { recursive: true, force: true })
}
process.exitCode = failed
