// Real HTTP acceptance check for the Studio editor. It needs ffmpeg to make and
// decode actual media. It uses only an isolated loopback server and temporary
// storage; it never touches the live app, profile or a person's projects.
import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { sessionCookie, installSession } from './lib-session-test.mjs'

const bundle = process.argv[2] ? pathToFileURL(join(realpathSync(process.argv[2]), 'index.js')) : new URL('./index.js', import.meta.url)
const { apply, ROUTE, MEDIA_ROUTE } = await import(bundle)
const EDITOR_ROUTE = '/kybernos-studio/editor'
const FPS = { num: 24, den: 1 }
const TICKS = 240000
const FRAME = TICKS / FPS.num
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

const ffmpegCheck = spawnSync('ffmpeg', ['-hide_banner', '-version'], { encoding: 'utf8', timeout: 10000 })
if (ffmpegCheck.error || ffmpegCheck.status !== 0) {
  console.log('SKIP Studio e2e: ffmpeg is not on PATH; no real media could be generated or decoded.')
  process.exit(0)
}

const baseTmp = realpathSync(tmpdir())
const workRoot = mkdtempSync(join(baseTmp, 'studio-e2e-'))
const home = join(workRoot, 'home')
const fixtureDir = join(workRoot, 'media')
mkdirSync(home, { recursive: true })
mkdirSync(fixtureDir, { recursive: true })
const previousHome = process.env.DSH_HOME
const previousCloud = globalThis[Symbol.for('kybernos.cloud')]
const cloudKey = Symbol.for('kybernos.cloud')
let workspace = 'e2e-A'
globalThis[cloudKey] = { version: 1, workspace: () => workspace }
process.env.DSH_HOME = home
installSession(home)

let app = null
const cleanup = async () => {
  try { if (app) await app.close() } catch { /* best effort during teardown */ }
  app = null
  if (previousCloud === undefined) delete globalThis[cloudKey]
  else globalThis[cloudKey] = previousCloud
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  if (existsSync(workRoot)) {
    const resolved = realpathSync(workRoot)
    assert.equal(dirname(resolved), baseTmp)
    assert.match(basename(resolved), /^studio-e2e-/)
    rmSync(resolved, { recursive: true, force: true })
  }
}

function runFfmpeg (args, label) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8', timeout: 30000 })
  assert.equal(result.error, undefined, label + ': ' + String(result.error))
  assert.equal(result.status, 0, label + ': ' + String(result.stderr).slice(0, 600))
}

function makeFixtures () {
  const mp4Path = join(fixtureDir, 'film-sound.mp4')
  const wavPath = join(fixtureDir, 'voice.wav')
  const pngPath = join(fixtureDir, 'still.png')
  runFfmpeg([
    '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', '2', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', mp4Path
  ], 'generate MP4 with picture and sound')
  runFfmpeg([
    '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=48000', '-t', '2', '-c:a', 'pcm_s16le', wavPath
  ], 'generate WAV')
  runFfmpeg([
    '-f', 'lavfi', '-i', 'color=c=0x336699:size=320x180', '-frames:v', '1', pngPath
  ], 'generate PNG')
  for (const file of [mp4Path, wavPath, pngPath]) {
    assert.ok(existsSync(file), 'fixture missing: ' + basename(file))
    const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { encoding: 'utf8', timeout: 30000 })
    assert.equal(decoded.status, 0, 'fixture does not decode: ' + basename(file) + ' ' + String(decoded.stderr).slice(0, 300))
  }
  return { mp4Path, wavPath, pngPath }
}

async function start () {
  const routes = new Map()
  const webServer = {
    register (route) {
      assert.equal(route.kind, 'exact')
      assert.equal(route.auth, 'required')
      assert.equal(routes.has(route.path), false, 'duplicate route: ' + route.path)
      routes.set(route.path, route.handler)
      return () => routes.delete(route.path)
    }
  }
  let dispose = null
  const ctx = {
    get (name) { return name === 'webServer' ? webServer : undefined },
    inject () {},
    effect (fn) { dispose = fn() }
  }
  apply(ctx, { home })
  if (!routes.has(EDITOR_ROUTE)) {
    if (typeof dispose === 'function') dispose()
    assert.fail('editor route is not registered by the installed module')
  }
  const server = http.createServer((req, res) => {
    let path
    try { path = new URL(req.url, 'http://127.0.0.1').pathname } catch { res.writeHead(400); res.end(); return }
    const handler = routes.get(path)
    if (!handler) { res.writeHead(404); res.end(); return }
    Promise.resolve(handler(req, res)).catch(() => {
      if (!res.headersSent) { res.writeHead(500); res.end() }
      else if (!res.writableEnded) res.end()
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  function call (method, path, body, headers = {}) {
    if (path === undefined) path = ROUTE
    let raw
    const h = { host: authority, ...headers }
    if (body !== undefined) {
      if (Buffer.isBuffer(body)) raw = body
      else if (typeof body === 'string') raw = Buffer.from(body)
      else {
        raw = Buffer.from(JSON.stringify(body))
        h['content-type'] = h['content-type'] ?? 'application/json'
      }
      h['content-length'] = h['content-length'] ?? String(raw.length)
    }
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path, method, headers: h, agent: false }, res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => {
          const responseBody = Buffer.concat(chunks)
          const text = responseBody.toString('utf8')
          let json = null
          try { json = JSON.parse(text) } catch { /* binary or non-JSON response */ }
          resolve({ status: res.statusCode, headers: res.headers, json, body: responseBody })
        })
      })
      req.setTimeout(30000, () => req.destroy(new Error('HTTP request timed out: ' + path)))
      req.on('error', reject)
      req.end(raw)
    })
  }
  const browser = (extra = {}) => ({ host: authority, origin: 'http://' + authority, cookie: sessionCookie(authority), ...extra })
  const close = async () => {
    if (dispose) dispose()
    dispose = null
    await new Promise(resolve => server.close(resolve))
  }
  return { call, browser, close, port, authority, routes }
}

const query = values => new URLSearchParams(values).toString()
const mediaPath = (project, scope, id) => MEDIA_ROUTE + '?' + query(id === undefined ? { project, scope } : { project, scope, id })
const editorPath = (project, scope, extra = {}) => EDITOR_ROUTE + '?' + query({ project, scope, ...extra })
const projectsGet = async target => {
  const r = await target.call('GET', undefined, undefined, target.browser())
  assert.equal(r.status, 200, 'GET projects: ' + JSON.stringify(r.json))
  assert.equal(r.json.ok, true)
  return r.json
}
const projectPost = (target, stamp, body) => target.call('POST', ROUTE, body, target.browser({ 'x-studio-scope': stamp }))
const upload = async (target, project, stamp, name, bytes) => {
  const r = await target.call('POST', mediaPath(project, stamp), bytes, target.browser({
    'x-studio-scope': stamp, 'x-studio-name': encodeURIComponent(name), 'content-type': 'application/octet-stream'
  }))
  assert.equal(r.status, 200, 'upload ' + name + ': ' + JSON.stringify(r.json))
  assert.equal(r.json.ok, true)
  assert.equal(r.json.duplicate, false)
  assert.equal(r.json.item.name, name)
  return r.json.item
}
const editorGet = target => target.call('GET', editorPath(projectId, stampA), undefined, target.browser())
const editorPost = (target, stamp, body, extraHeaders = {}) => target.call('POST', editorPath(projectId, stamp), body,
  target.browser({ 'x-studio-scope': stamp, 'content-type': 'application/json', ...extraHeaders }))
const editorShape = (json, label) => {
  assert.equal(json?.ok, true, label + ': ok must be true')
  assert.ok(json.project && typeof json.project === 'object', label + ': project is missing')
  assert.ok(Number.isSafeInteger(json.rev) && json.rev >= 0, label + ': invalid rev')
  assert.equal(typeof json.canUndo, 'boolean', label + ': canUndo must be boolean')
  assert.equal(typeof json.canRedo, 'boolean', label + ': canRedo must be boolean')
  assert.ok(Number.isFinite(json.updatedAt), label + ': updatedAt must be finite')
}
const clipsById = project => new Map(project.clips.map(clip => [clip.id, clip]))

let projectId = ''
let stampA = ''
let stampB = ''
let fixtures

try {
  fixtures = makeFixtures()
  app = await start()
  const firstList = await projectsGet(app)
  stampA = firstList.scope
  assert.match(stampA, /^sc_[0-9a-f]{32}$/)

  // An existing project created and renamed through the 0.2 routes, before any editor request.
  const created = await projectPost(app, stampA, { action: 'create', title: 'Ancien projet E2E', fps: FPS, requestId: 'e2e-create-old' })
  assert.equal(created.status, 200, JSON.stringify(created.json))
  projectId = created.json.project.id
  const renamed = await projectPost(app, stampA, { action: 'rename', id: projectId, title: 'Ancien projet renommé', base: 0, requestId: 'e2e-rename-old' })
  assert.equal(renamed.status, 200, JSON.stringify(renamed.json))
  assert.equal(renamed.json.project.rev, 1)
  let r = await editorGet(app)
  assert.equal(r.status, 200, 'GET editor for old project: ' + JSON.stringify(r.json))
  editorShape(r.json, 'old project editor')
  assert.equal(r.json.rev, 1)
  assert.equal(r.json.project.id, projectId)
  assert.equal(r.json.project.title, 'Ancien projet renommé')
  assert.deepEqual(r.json.project.assets, [])
  assert.deepEqual(r.json.project.clips, [])
  console.log('  ok   old project opens in the editor without editor history')

  const mp4 = await upload(app, projectId, stampA, 'film été.mp4', readFileSync(fixtures.mp4Path))
  const wav = await upload(app, projectId, stampA, 'voix.wav', readFileSync(fixtures.wavPath))
  const png = await upload(app, projectId, stampA, 'image.png', readFileSync(fixtures.pngPath))
  assert.equal(mp4.kind, 'video')
  assert.equal(mp4.mime, 'video/mp4')
  assert.equal(wav.kind, 'audio')
  assert.equal(png.kind, 'image')
  const listed = await app.call('GET', mediaPath(projectId, stampA), undefined, app.browser())
  assert.equal(listed.status, 200)
  assert.equal(listed.json.items.length, 3)
  console.log('  ok   uploaded actual MP4 (with sound), WAV and PNG')

  const probedVideo = await editorPost(app, stampA, { action: 'probe', mediaId: mp4.id })
  assert.equal(probedVideo.status, 200, 'probe MP4: ' + JSON.stringify(probedVideo.json))
  assert.equal(probedVideo.json.ok, true)
  const videoInfo = probedVideo.json.info
  assert.ok(videoInfo && typeof videoInfo === 'object')
  assert.ok(Number.isFinite(videoInfo.duration) && Math.abs(videoInfo.duration - 2) < 0.4, 'video duration: ' + videoInfo.duration)
  assert.equal(videoInfo.hasAudio, true)
  assert.equal(videoInfo.width, 320)
  assert.equal(videoInfo.height, 180)
  assert.ok(Array.isArray(videoInfo.peaks) && videoInfo.peaks.length > 0, 'video peaks must be a non-empty array')
  assert.ok(videoInfo.peaks.every(n => Number.isFinite(n) && n >= 0), 'video peaks must be finite non-negative numbers')
  const probedWav = await editorPost(app, stampA, { action: 'probe', mediaId: wav.id })
  assert.equal(probedWav.status, 200, 'probe WAV: ' + JSON.stringify(probedWav.json))
  assert.equal(probedWav.json.ok, true)
  const wavInfo = probedWav.json.info
  assert.ok(Math.abs(wavInfo.duration - 2) < 0.4, 'WAV duration: ' + wavInfo.duration)
  assert.equal(wavInfo.hasAudio, true)
  assert.ok(Array.isArray(wavInfo.peaks) && wavInfo.peaks.length > 0)
  const probedPng = await editorPost(app, stampA, { action: 'probe', mediaId: png.id })
  assert.equal(probedPng.status, 200, 'probe PNG: ' + JSON.stringify(probedPng.json))
  assert.equal(probedPng.json.ok, true)
  assert.equal(probedPng.json.info.width, 320)
  assert.equal(probedPng.json.info.height, 180)
  assert.equal(probedPng.json.info.hasAudio, false)
  console.log('  ok   probe returned duration, sound, dimensions and waveform peaks')

  const videoTicks = Math.floor(videoInfo.duration * TICKS)
  const wavTicks = Math.floor(wavInfo.duration * TICKS)
  const clipTicks = 36 * FRAME // 1.5 s at 24 fps
  const soundAlias = 'sound_' + mp4.id
  r = await editorPost(app, stampA, {
    action: 'edit', base: 1, requestId: 'e2e-assets',
    commands: [
      { type: 'asset.add', id: mp4.id, kind: 'video', duration: videoTicks },
      { type: 'asset.add', id: soundAlias, kind: 'audio', duration: videoTicks },
      { type: 'asset.add', id: wav.id, kind: 'audio', duration: wavTicks },
      { type: 'asset.add', id: png.id, kind: 'image', duration: TICKS }
    ]
  })
  assert.equal(r.status, 200, 'add assets: ' + JSON.stringify(r.json))
  editorShape(r.json, 'add assets')
  assert.equal(r.json.rev, 2)
  assert.equal(r.json.canUndo, true)
  const assets = new Map(r.json.project.assets.map(asset => [asset.id, asset]))
  assert.equal(assets.size, 4)
  assert.equal(assets.get(mp4.id)?.kind, 'video')
  assert.equal(assets.get(soundAlias)?.kind, 'audio')
  assert.equal(assets.get(soundAlias)?.duration, videoTicks)
  assert.equal(assets.get(wav.id)?.kind, 'audio')
  assert.equal(assets.get(png.id)?.kind, 'image')
  console.log('  ok   asset.add registered MP4, sound_me_… alias, WAV and image')

  r = await editorPost(app, stampA, {
    action: 'edit', base: 2, requestId: 'e2e-place',
    commands: [
      { type: 'clip.place', id: 'vclip-1', trackId: 'v1', assetId: mp4.id, start: 0, offset: 0, duration: clipTicks },
      { type: 'clip.place', id: 'aclip-1', trackId: 'a1', assetId: soundAlias, start: 0, offset: 0, duration: clipTicks },
      { type: 'clip.link', id: 'vclip-1', otherId: 'aclip-1' },
      { type: 'clip.place', id: 'wclip-1', trackId: 'a1', assetId: wav.id, start: 480000, offset: 0, duration: 240000 }
    ]
  })
  assert.equal(r.status, 200, 'place clips: ' + JSON.stringify(r.json))
  editorShape(r.json, 'place clips')
  assert.equal(r.json.rev, 3)
  let clips = clipsById(r.json.project)
  assert.equal(clips.get('vclip-1').trackId, 'v1')
  assert.equal(clips.get('vclip-1').assetId, mp4.id)
  assert.equal(clips.get('aclip-1').trackId, 'a1')
  assert.equal(clips.get('aclip-1').assetId, soundAlias)
  assert.equal(clips.get('vclip-1').linkedId, 'aclip-1')
  assert.equal(clips.get('aclip-1').linkedId, 'vclip-1')
  assert.equal(clips.get('vclip-1').start, 0)
  assert.equal(clips.get('aclip-1').start, 0)
  assert.equal(clips.get('vclip-1').duration, clipTicks)
  assert.equal(clips.get('aclip-1').duration, clipTicks)
  console.log('  ok   linked video and sound placed on v1 and a1')

  const previewMove = {
    action: 'preview', base: 3, requestId: 'e2e-preview-move',
    commands: [{ type: 'clip.move', id: 'vclip-1', start: FRAME }]
  }
  r = await editorPost(app, stampA, previewMove)
  assert.equal(r.status, 200, 'preview edit: ' + JSON.stringify(r.json))
  assert.equal(r.json.ok, true)
  assert.ok(r.json.project, 'preview must return the proposed project')
  const proposed = clipsById(r.json.project)
  assert.equal(proposed.get('vclip-1').start, FRAME)
  assert.equal(proposed.get('aclip-1').start, FRAME)
  let check = await editorGet(app)
  assert.equal(check.status, 200)
  assert.equal(check.json.rev, 3)
  assert.equal(clipsById(check.json.project).get('vclip-1').start, 0, 'preview must not persist')
  console.log('  ok   preview changed both linked clips without writing the project')

  r = await editorPost(app, stampA, {
    action: 'edit', base: 3, requestId: 'e2e-move',
    commands: [{ type: 'clip.move', id: 'vclip-1', start: FRAME }]
  })
  assert.equal(r.status, 200, 'move clips: ' + JSON.stringify(r.json))
  editorShape(r.json, 'move clips')
  assert.equal(r.json.rev, 4)
  clips = clipsById(r.json.project)
  assert.equal(clips.get('vclip-1').start, FRAME)
  assert.equal(clips.get('aclip-1').start, FRAME)

  r = await editorPost(app, stampA, { action: 'undo', base: 4, requestId: 'e2e-undo' })
  assert.equal(r.status, 200, 'undo: ' + JSON.stringify(r.json))
  editorShape(r.json, 'undo')
  assert.equal(clipsById(r.json.project).get('vclip-1').start, 0)
  assert.equal(clipsById(r.json.project).get('aclip-1').start, 0)
  assert.equal(r.json.canRedo, true)
  const undoRev = r.json.rev
  r = await editorPost(app, stampA, { action: 'redo', base: undoRev, requestId: 'e2e-redo' })
  assert.equal(r.status, 200, 'redo: ' + JSON.stringify(r.json))
  editorShape(r.json, 'redo')
  assert.equal(clipsById(r.json.project).get('vclip-1').start, FRAME)
  assert.equal(clipsById(r.json.project).get('aclip-1').start, FRAME)
  assert.equal(r.json.canRedo, false)
  const beforeRestart = r.json
  console.log('  ok   edit, undo and redo kept linked clips consistent')

  await app.close()
  app = null
  app = await start()
  const afterRestartList = await projectsGet(app)
  assert.equal(afterRestartList.scope, stampA)
  assert.ok(afterRestartList.projects.some(p => p.id === projectId && p.title === 'Ancien projet renommé'))
  r = await editorGet(app)
  assert.equal(r.status, 200, 'GET editor after restart: ' + JSON.stringify(r.json))
  editorShape(r.json, 'after restart')
  assert.equal(r.json.rev, beforeRestart.rev)
  assert.equal(r.json.updatedAt, beforeRestart.updatedAt)
  assert.deepEqual(r.json.project, beforeRestart.project)
  assert.equal(r.json.canRedo, false)
  console.log('  ok   project, media links and editor history survived restart')

  // Cross-workspace attempts must not expose or mutate another scope's project.
  r = await app.call('GET', editorPath(projectId, 'sc_' + '0'.repeat(32)), undefined, app.browser())
  assert.ok([400, 403, 404, 409].includes(r.status), 'wrong query scope accepted: ' + r.status)
  assert.equal(r.json?.ok, false)
  assert.equal(r.json?.project, undefined)
  workspace = 'e2e-B'
  const listB = await projectsGet(app)
  stampB = listB.scope
  assert.notEqual(stampB, stampA)
  assert.deepEqual(listB.projects, [])
  r = await app.call('GET', editorPath(projectId, stampB), undefined, app.browser())
  assert.ok([403, 404, 409].includes(r.status))
  assert.equal(r.json?.ok, false)
  assert.equal(r.json?.project, undefined)
  r = await app.call('GET', editorPath(projectId, stampA), undefined, app.browser())
  assert.equal(r.status, 409)
  assert.equal(r.json?.error, 'workspace_changed')
  r = await editorPost(app, stampB, {
    action: 'edit', base: beforeRestart.rev, requestId: 'e2e-cross-edit',
    commands: [{ type: 'clip.move', id: 'vclip-1', start: 0 }]
  })
  assert.ok([403, 404, 409].includes(r.status), 'cross-scope edit accepted: ' + r.status)
  assert.equal(r.json?.ok, false)
  r = await app.call('GET', mediaPath(projectId, stampB, mp4.id), undefined, app.browser())
  assert.ok([403, 404, 409].includes(r.status))
  assert.equal(r.json?.ok, false)
  const bytes = r.body.length
  assert.ok(bytes < 10000, 'cross-scope media returned bytes')
  workspace = 'e2e-A'
  r = await editorGet(app)
  assert.equal(r.status, 200)
  assert.equal(r.json.rev, beforeRestart.rev)
  assert.equal(clipsById(r.json.project).get('vclip-1').start, FRAME)
  console.log('  ok   another workspace and a stale scope cannot read or edit the project')

  r = await editorPost(app, stampA, { action: 'status' })
  assert.equal(r.status, 200, 'status: ' + JSON.stringify(r.json))
  assert.equal(r.json.ok, true)
  assert.ok(r.json.job && typeof r.json.job.state === 'string')
  const started = await editorPost(app, stampA, { action: 'start', base: beforeRestart.rev, start: 0, end: clipTicks, height: 360 })
  assert.equal(started.status, 200, 'start export: ' + JSON.stringify(started.json))
  assert.equal(started.json.ok, true)
  const jobId = started.json.job?.jobId ?? started.json.jobId
  assert.ok(typeof jobId === 'string' && jobId.length > 0, 'start must return a jobId')
  let finalJob = null
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    r = await editorPost(app, stampA, { action: 'status' })
    assert.equal(r.status, 200, 'status poll: ' + JSON.stringify(r.json))
    assert.equal(r.json.ok, true)
    const job = r.json.job
    assert.ok(job && typeof job.jobId === 'string')
    assert.ok(['idle', 'running', 'ready', 'failed', 'cancelled'].includes(job.state), 'unexpected job state: ' + job.state)
    assert.ok(Number.isFinite(job.progress), 'job progress must be finite')
    if (job.jobId === jobId) {
      assert.notEqual(job.state, 'failed', 'export failed: ' + JSON.stringify(job))
      assert.notEqual(job.state, 'cancelled', 'export was cancelled')
      if (job.state === 'ready') { finalJob = job; break }
    }
    await delay(120)
  }
  assert.ok(finalJob, 'export did not become ready within 30 s')
  assert.equal(finalJob.jobId, jobId)
  console.log('  ok   export status reached ready')

  const download = await app.call('GET', editorPath(projectId, stampA, { download: jobId }), undefined, app.browser())
  assert.equal(download.status, 200, 'download export: ' + JSON.stringify(download.json))
  assert.equal(download.headers['content-type'], 'video/mp4')
  assert.match(download.headers['content-disposition'], /^\s*attachment(?:\s*;|$)/i)
  assert.equal(download.headers['content-length'], String(download.body.length))
  assert.ok(download.body.length > 2048, 'exported MP4 is unexpectedly small')
  assert.equal(download.body.toString('latin1', 4, 8), 'ftyp')
  const downloadedFile = join(fixtureDir, 'render.mp4')
  writeFileSync(downloadedFile, download.body, { mode: 0o600 })
  const decoded = spawnSync('ffmpeg', ['-v', 'error', '-i', downloadedFile, '-f', 'null', '-'], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024
  })
  assert.equal(decoded.status, 0, 'exported MP4 does not decode: ' + String(decoded.stderr).slice(0, 500))
  assert.equal(String(decoded.stderr).trim(), '', 'ffmpeg reported errors decoding the exported MP4')
  const inspected = spawnSync('ffmpeg', ['-hide_banner', '-i', downloadedFile], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024
  })
  const description = String(inspected.stderr)
  assert.match(description, /Video:/, 'exported MP4 has no video stream')
  assert.match(description, /Audio:/, 'exported MP4 has no sound stream')
  assert.match(description, /\b\d+x360\b/, 'exported MP4 was not rendered at height 360')
  const partial = await app.call('GET', editorPath(projectId, stampA, { download: jobId }), undefined, app.browser({ range: 'bytes=0-1023' }))
  assert.equal(partial.status, 206, 'range download: ' + JSON.stringify(partial.json))
  assert.equal(partial.headers['content-type'], 'video/mp4')
  assert.match(partial.headers['content-disposition'], /^\s*attachment(?:\s*;|$)/i)
  assert.equal(partial.headers['content-range'], `bytes 0-1023/${download.body.length}`)
  assert.equal(partial.headers['content-length'], '1024')
  assert.deepEqual(partial.body, download.body.subarray(0, 1024))
  console.log('  ok   downloaded whole MP4 and byte range decode as attached video with sound')

  workspace = 'e2e-B'
  r = await app.call('GET', editorPath(projectId, stampB, { download: jobId }), undefined, app.browser())
  assert.ok([403, 404, 409].includes(r.status), 'cross-scope download accepted: ' + r.status)
  assert.notEqual(r.headers['content-type'], 'video/mp4')
  r = await editorPost(app, stampB, { action: 'status' })
  assert.ok([403, 404, 409].includes(r.status), 'cross-scope status accepted: ' + r.status)
  assert.equal(r.json?.ok, false)
  workspace = 'e2e-A'
  console.log('  ok   export download and job status stay inside their workspace')

  // Use the shipped client's pure transport against the same signed HTTP server.
  let client
  const loader = { load: ({ factory }) => { client = factory().__test } }
  const send = (path, init = {}) => {
    assert.match(path, /^\/kybernos-studio\//)
    return fetch('http://' + app.authority + path, { ...init, headers: { ...app.browser(), ...init.headers }, signal: AbortSignal.timeout(10000) })
  }
  new Function('window', 'fetch', readFileSync(new URL('client.js', bundle), 'utf8'))({ __ModuleLoader__: loader }, send)
  const source = await client.editorCall(projectId, stampA)
  const backup = await client.studioBackup(source.project, await client.mediaRequest(projectId, stampA), stampA)
  const copy = await client.studioRestore(backup, stampA)
  assert.notEqual(copy.id, projectId)
  const restored = await client.editorCall(copy.id, stampA)
  assert.deepEqual(restored.project.clips, source.project.clips)
  assert.equal((await client.mediaRequest(copy.id, stampA)).items.length, 2, 'unused image must remain private')
  const placed = client.placement(restored.project, mp4, (await client.editorCall(copy.id, stampA, { action: 'probe', mediaId: mp4.id })).info, 'v1')
  const appended = await client.editorCall(copy.id, stampA, { action: 'edit', base: restored.rev, requestId: crypto.randomUUID(), commands: placed.commands })
  assert.equal(appended.project.clips.length, restored.project.clips.length + 2)
  assert.equal((await client.editorCall(projectId, stampA)).rev, source.rev)
  console.log('  ok   shipped client backup, restore, linked insertion and unchanged original')
  if (process.env.STUDIO_CHECK_ARCHIVE) {
    const bytes = readFileSync(process.env.STUDIO_CHECK_ARCHIVE)
    const archive = JSON.parse(bytes)
    const imported = await client.studioRestore(new Blob([bytes]), stampA)
    const state = await client.editorCall(imported.id, stampA)
    assert.deepEqual(state.project.clips, archive.project.clips)
    assert.equal((await client.mediaRequest(imported.id, stampA)).items.length, archive.media.length)
    console.log('  ok   director archive opened by shipped Studio:', state.project.clips.length, 'clips')
  }

  console.log('PASS Studio e2e: old project, media upload/probe, edit/preview/undo/redo, restart, isolation, MP4 export/range/decode')
} catch (error) {
  console.error('FAIL Studio e2e: ' + (error?.stack ?? error))
  process.exitCode = 1
} finally {
  await cleanup()
}
