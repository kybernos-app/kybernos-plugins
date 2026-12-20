// Standalone checks for the background export service. No HTTP server, real
// profile or user media is touched. All files live under a temporary folder.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createExports, MAX_ACTIVE_EXPORTS, MAX_EXPORTS_PER_PROJECT, MAX_EXPORT_FILE_BYTES, MAX_EXPORT_QUOTA_BYTES, MAX_PEAKS } from './exports.mjs'

const T = 240000
const S = 'sc_scope_a'
const P1 = 'st_' + '1'.repeat(32)
const P2 = 'st_' + '2'.repeat(32)
const P3 = 'st_' + '3'.repeat(32)
const VID = 'me_' + 'a'.repeat(32)
const SND = 'me_' + 'b'.repeat(32)
const IMG = 'me_' + 'c'.repeat(32)
const JOB_ID = /^ex_[0-9a-f]{32}$/
const base = realpathSync(tmpdir())
const root = mkdtempSync(join(base, 'studio-exports-check-'))
const media = join(root, 'media')
mkdirSync(media, { recursive: true })
const paths = {
  [VID]: join(media, 'video.mp4'),
  [SND]: join(media, 'sound.wav'),
  [IMG]: join(media, 'image.png')
}
for (const [name, file] of Object.entries(paths)) writeFileSync(file, 'fixture-' + name)

const services = []
function service (host, options) {
  const jobs = createExports(host, options)
  services.push(jobs)
  return jobs
}

const code = (value, message = value) => Object.assign(new Error(message), { code: value })
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const tick = () => new Promise(resolve => setImmediate(resolve))
async function until (check, label = 'condition', timeout = 2000) {
  const started = Date.now()
  for (;;) {
    let value
    try { value = check() } catch { value = false }
    if (value) return
    if (Date.now() - started > timeout) throw new Error('timeout waiting for ' + label)
    await sleep(5)
  }
}
async function waitDone (jobs, id, scope, expected) {
  let view
  await until(() => {
    view = jobs.status(id, scope)
    return view.state !== 'running'
  }, 'job completion')
  if (expected !== undefined) assert.equal(view.state, expected)
  return view
}
function deferred () {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

function sampleProject (id, { long = false } = {}) {
  const duration = long ? 7 * 3600 * T : 4 * T
  const assets = [
    { id: VID, kind: 'video', duration: long ? duration : 2 * T },
    { id: SND, kind: 'audio', duration: 3 * T },
    { id: IMG, kind: 'image', duration: T },
    { id: 'sound_' + VID, kind: 'audio', duration: 2 * T },
    { id: 'sound_' + IMG, kind: 'image', duration: T },
    { id: 'sound_' + SND, kind: 'audio', duration: 3 * T }
  ]
  const clips = long
    ? [{ id: 'long-v', trackId: 'v1', assetId: VID, start: 0, offset: 0, duration, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }]
    : [
        { id: 'v-clip', trackId: 'v1', assetId: VID, start: 0, offset: 0, duration: 2 * T, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
        { id: 'a-clip', trackId: 'a1', assetId: 'sound_' + VID, start: 0, offset: 0, duration: 2 * T, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
        { id: 's-clip', trackId: 'a2', assetId: SND, start: 2 * T, offset: 0, duration: T, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
        { id: 'i-clip', trackId: 'v1', assetId: IMG, start: 3 * T, offset: 0, duration: T, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }
      ]
  return {
    version: 1,
    id,
    title: 'Export checks',
    fps: { num: 24, den: 1 },
    assets,
    tracks: [
      { id: 'v1', kind: 'video', locked: false, gain: 1, muted: false },
      { id: 'a1', kind: 'audio', locked: false, gain: 1, muted: false },
      { id: 'a2', kind: 'audio', locked: false, gain: 1, muted: false }
    ],
    clips,
    meta: {
      aspect: '16:9',
      grade: { brightness: 100, contrast: 100, saturation: 90 },
      captions: [],
      favorites: ['kept-in-snapshot']
    }
  }
}

function makeWorld () {
  const projects = new Map()
  const scopeState = { value: S }
  const calls = { editor: 0, openMedia: [] }
  const mediaMap = new Map([
    [VID, { path: paths[VID], item: { id: VID, kind: 'video', mime: 'video/mp4' } }],
    [SND, { path: paths[SND], item: { id: SND, kind: 'audio', mime: 'audio/wav' } }],
    [IMG, { path: paths[IMG], item: { id: IMG, kind: 'image', mime: 'image/png' } }]
  ])
  const host = {
    scope () { return scopeState.value },
    editor (id, stamp) {
      calls.editor++
      if (stamp !== scopeState.value) throw code('workspace_changed')
      const entry = projects.get(id)
      if (entry === undefined) throw code('project_not_found')
      return { project: structuredClone(entry.project), rev: entry.rev }
    },
    openMedia (id, mediaId, stamp) {
      calls.openMedia.push({ id, mediaId, stamp })
      if (stamp !== scopeState.value) throw code('workspace_changed')
      if (!projects.has(id)) throw code('project_not_found')
      const entry = mediaMap.get(mediaId)
      if (entry === undefined) throw code('media_not_found')
      if (entry.error) throw entry.error
      return { path: entry.path, item: { ...entry.item }, size: statSync(entry.path).size }
    }
  }
  return {
    host,
    calls,
    mediaMap,
    add (id, options) { projects.set(id, { project: sampleProject(id, options), rev: 0 }); return id },
    setScope (value) { scopeState.value = value },
    setRev (id, value) { projects.get(id).rev = value }
  }
}

function makeRenderer () {
  let movie = async ({ output }) => { writeFileSync(output, 'movie') }
  let probe = async () => ({ duration: 1.5, width: 160, height: 90, hasAudio: true, peaks: [0.1, 0.5] })
  const counts = { movie: 0, probe: 0 }
  return {
    renderer: {
      renderMovie (args) { counts.movie++; return movie(args) },
      probeMedia (path, options) { counts.probe++; return probe(path, options) }
    },
    counts,
    setMovie (fn) { movie = fn },
    setProbe (fn) { probe = fn }
  }
}

function filesIn (dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir).sort()
}

try {
  // Constants stay within the documented local bounds.
  assert.ok(MAX_ACTIVE_EXPORTS >= 1)
  assert.ok(MAX_EXPORTS_PER_PROJECT >= 1)
  assert.ok(MAX_EXPORT_FILE_BYTES > 0 && MAX_EXPORT_QUOTA_BYTES >= MAX_EXPORT_FILE_BYTES)
  assert.equal(MAX_PEAKS, 200)

  // 1. Validation, scope binding, idle status and input bounds.
  {
    const home = join(root, 'home-validate')
    const world = makeWorld()
    world.add(P1)
    world.add(P3, { long: true })
    const ctl = makeRenderer()
    const jobs = service(world.host, { home, renderer: ctl.renderer })
    assert.throws(() => jobs.status(P1, 'wrong'), { code: 'workspace_changed' })
    assert.deepEqual(jobs.status(P1, S), { jobId: null, state: 'idle', progress: 0 })
    assert.throws(() => jobs.status('bad id', S), { code: 'invalid_id' })
    assert.throws(() => jobs.status('st_' + 'f'.repeat(32), S), { code: 'project_not_found' })
    assert.throws(() => jobs.download(P1, S, 'ex_bad'), { code: 'invalid_id' })
    assert.throws(() => jobs.download(P1, S, 'ex_' + '0'.repeat(32)), { code: 'export_not_found' })
    assert.throws(() => jobs.cancel(P1, S, 'ex_' + '0'.repeat(32)), { code: 'export_not_found' })
    assert.throws(() => jobs.start(P1, 'wrong', { base: 0, start: 0, end: T, height: 720 }), { code: 'workspace_changed' })
    assert.throws(() => jobs.start(P1, S, { base: 1, start: 0, end: T, height: 720 }), { code: 'stale_revision' })
    assert.throws(() => jobs.start(P1, S, { base: -1, start: 0, end: T, height: 720 }), { code: 'invalid_revision' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: 0, end: T, height: 480 }), { code: 'invalid_height' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: T, end: T, height: 720 }), { code: 'invalid_export' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: -1, end: T, height: 720 }), { code: 'invalid_export' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: 0, end: 4 * T + 1, height: 720 }), { code: 'invalid_export' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: 0, end: T, height: 720, extra: true }), { code: 'invalid_request' })
    assert.throws(() => jobs.start(P3, S, { base: 0, start: 0, end: 7 * 3600 * T, height: 360 }), { code: 'invalid_export' })
    await assert.rejects(jobs.probe(P1, 'wrong', VID), { code: 'workspace_changed' })
    await assert.rejects(jobs.probe('st_' + 'f'.repeat(32), S, VID), { code: 'project_not_found' })
    await assert.rejects(jobs.probe(P1, S, 'me_' + 'f'.repeat(32)), { code: 'media_not_found' })
    assert.equal(ctl.counts.movie, 0)
    assert.equal(ctl.counts.probe, 0)
  }

  // 2. Synchronous start, progress, resolver aliases, ready download, dedupe.
  {
    const home = join(root, 'home-main')
    const world = makeWorld()
    world.add(P1)
    const ctl = makeRenderer()
    const started = deferred()
    const gate = deferred()
    const payload = Buffer.from('fake-mp4-payload')
    let seen = null
    const resolver = {}
    ctl.setMovie(async args => {
      seen = args
      resolver.alias = args.resolveMedia('sound_' + VID)
      resolver.direct = args.resolveMedia(SND)
      for (const [assetId, name] of [['ghost', 'unknown'], ['sound_' + IMG, 'imageAlias'], ['sound_' + SND, 'audioAlias'], ['audio_' + VID, 'badPrefix']]) {
        try { args.resolveMedia(assetId); resolver[name] = 'NO_ERROR' } catch (error) { resolver[name] = error.code }
      }
      args.onProgress(0.4)
      args.onProgress(0.2)
      args.onProgress(-99)
      started.resolve()
      await gate.promise
      if (args.signal.aborted) throw code('aborted')
      writeFileSync(args.output, payload)
      args.onProgress(1)
    })
    const jobs = service(world.host, { home, renderer: ctl.renderer })
    const input = { base: 0, start: T, end: 3 * T, height: 720 }
    const first = jobs.start(P1, S, input)
    assert.equal(first.state, 'running')
    assert.equal(first.progress, 0)
    assert.equal(first.rev, 0)
    assert.match(first.jobId, JOB_ID)
    await started.promise
    await until(() => jobs.status(P1, S).progress === 0.4, 'progress update')
    const running = jobs.status(P1, S)
    assert.deepEqual(running, { jobId: first.jobId, state: 'running', progress: 0.4, rev: 0 })
    assert.equal(seen.project.id, P1)
    assert.deepEqual(seen.project.meta.favorites, ['kept-in-snapshot'])
    assert.equal(seen.output, join(dirname(seen.output), first.jobId + '.part.mp4'))
    assert.ok(isAbsolute(seen.output))
    assert.equal(seen.start, T)
    assert.equal(seen.end, 3 * T)
    assert.equal(seen.height, 720)
    assert.equal(resolver.alias, paths[VID])
    assert.equal(resolver.direct, paths[SND])
    assert.equal(resolver.unknown, 'missing_asset')
    assert.equal(resolver.imageAlias, 'invalid_asset')
    assert.equal(resolver.audioAlias, 'invalid_asset')
    assert.equal(resolver.badPrefix, 'missing_asset')
    const opened = world.calls.openMedia.map(entry => entry.mediaId)
    assert.ok(opened.includes(VID))
    assert.ok(opened.includes(SND))
    assert.ok(!opened.includes('sound_' + VID))
    assert.equal(JSON.stringify(running).includes(home), false)

    const duplicate = jobs.start(P1, S, input)
    assert.equal(duplicate.jobId, first.jobId)
    assert.equal(ctl.counts.movie, 1)
    assert.throws(() => jobs.start(P1, S, { base: 0, start: 0, end: T, height: 720 }), { code: 'export_busy' })
    gate.resolve()
    const ready = await waitDone(jobs, P1, S, 'ready')
    assert.deepEqual(ready, { jobId: first.jobId, state: 'ready', progress: 1, rev: 0 })
    assert.equal('error' in ready, false)
    const download = jobs.download(P1, S, first.jobId)
    assert.ok(isAbsolute(download))
    assert.equal(download, join(dirname(seen.output), first.jobId + '.mp4'))
    assert.deepEqual(readFileSync(download), payload)
    assert.equal(existsSync(seen.output), false)
    assert.equal(existsSync(download), true)
    assert.equal(jobs.cancel(P1, S, first.jobId).state, 'ready')
    assert.equal(jobs.start(P1, S, input).jobId, first.jobId)
    assert.equal(ctl.counts.movie, 1)
    assert.equal(JSON.stringify(jobs.status(P1, S)).includes(home), false)

    // Same project id in another workspace stamp never exposes this workspace's job.
    world.setScope('sc_other')
    assert.throws(() => jobs.status(P1, S), { code: 'workspace_changed' })
    assert.deepEqual(jobs.status(P1, 'sc_other'), { jobId: null, state: 'idle', progress: 0 })
    assert.throws(() => jobs.download(P1, 'sc_other', first.jobId), { code: 'export_not_found' })
    world.setScope(S)
    assert.equal(jobs.status(P1, S).state, 'ready')
  }

  // 3. Cancellation, late output cleanup, safe failures and revision/scope changes.
  {
    const home = join(root, 'home-errors')
    const world = makeWorld()
    world.add(P1)
    const ctl = makeRenderer()
    const jobs = service(world.host, { home, renderer: ctl.renderer })

    const started = deferred()
    const gate = deferred()
    let part = null
    let signalSeen = null
    ctl.setMovie(async args => {
      part = args.output
      signalSeen = args.signal
      started.resolve()
      await gate.promise
      writeFileSync(args.output, 'late-output')
    })
    const cancelled = jobs.start(P1, S, { base: 0, start: 0, end: T, height: 720 })
    await started.promise
    const stop = jobs.cancel(P1, S, cancelled.jobId)
    assert.deepEqual(stop, { jobId: cancelled.jobId, state: 'cancelled', progress: 0, rev: 0 })
    assert.equal(signalSeen.aborted, true)
    assert.deepEqual(jobs.cancel(P1, S, cancelled.jobId), stop)
    assert.throws(() => jobs.download(P1, S, cancelled.jobId), { code: 'export_not_ready' })
    assert.equal(jobs.status(P1, S).state, 'cancelled')
    assert.throws(() => jobs.start(P1, S, { base: 0, start: T, end: 2 * T, height: 720 }), { code: 'export_busy' })
    gate.resolve()
    await until(() => !existsSync(part) && !existsSync(part.replace(/\.part\.mp4$/, '.mp4')), 'cancelled output cleanup')
    await tick()

    ctl.setMovie(async args => {
      writeFileSync(args.output, 'partial')
      throw code('ffmpeg_failed', '/private/secret/should-not-leak')
    })
    const failed = jobs.start(P1, S, { base: 0, start: 0, end: T, height: 720 })
    assert.notEqual(failed.jobId, cancelled.jobId)
    const failure = await waitDone(jobs, P1, S, 'failed')
    assert.equal(failure.error, 'render_failed')
    assert.equal(JSON.stringify(failure).includes('secret'), false)
    assert.equal(JSON.stringify(failure).includes(home), false)
    assert.throws(() => jobs.download(P1, S, failed.jobId), { code: 'export_not_ready' })
    assert.equal(filesIn(dirname(part)).filter(name => name.includes(failed.jobId)).length, 0)

    ctl.setMovie(async () => { throw code('ffmpeg_unavailable', '/usr/bin/ffmpeg') })
    const unavailable = jobs.start(P1, S, { base: 0, start: T, end: 2 * T, height: 720 })
    const missing = await waitDone(jobs, P1, S, 'failed')
    assert.equal(missing.error, 'ffmpeg_unavailable')
    assert.equal(filesIn(dirname(part)).filter(name => name.includes(unavailable.jobId)).length, 0)

    ctl.setMovie(async () => {})
    const empty = jobs.start(P1, S, { base: 0, start: 2 * T, end: 3 * T, height: 720 })
    const noOutput = await waitDone(jobs, P1, S, 'failed')
    assert.equal(noOutput.error, 'render_failed')
    assert.equal(filesIn(dirname(part)).filter(name => name.includes(empty.jobId)).length, 0)

    // A revision change while rendering makes the result stale and removes it.
    const revStarted = deferred()
    const revGate = deferred()
    let stalePart = null
    ctl.setMovie(async args => {
      stalePart = args.output
      revStarted.resolve()
      await revGate.promise
      writeFileSync(args.output, 'stale-output')
    })
    const staleJob = jobs.start(P1, S, { base: 0, start: 0, end: T, height: 360 })
    await revStarted.promise
    world.setRev(P1, 1)
    revGate.resolve()
    const stale = await waitDone(jobs, P1, S, 'failed')
    assert.equal(stale.error, 'stale_revision')
    assert.equal(stale.rev, 0)
    await until(() => !existsSync(stalePart) && !existsSync(stalePart.replace(/\.part\.mp4$/, '.mp4')), 'stale cleanup')
    assert.throws(() => jobs.download(P1, S, staleJob.jobId), { code: 'export_not_ready' })
    assert.throws(() => jobs.start(P1, S, { base: 0, start: 0, end: T, height: 360 }), { code: 'stale_revision' })

    ctl.setMovie(async args => { writeFileSync(args.output, 'fresh-one') })
    const fresh = jobs.start(P1, S, { base: 1, start: 0, end: T, height: 360 })
    await waitDone(jobs, P1, S, 'ready')
    assert.equal(jobs.status(P1, S).jobId, fresh.jobId)
    assert.deepEqual(readFileSync(jobs.download(P1, S, fresh.jobId)), Buffer.from('fresh-one'))

    // Changing workspace while rendering fails the job and never publishes its file.
    const scopeStarted = deferred()
    const scopeGate = deferred()
    const scopeWritten = deferred()
    let scopePart = null
    ctl.setMovie(async args => {
      scopePart = args.output
      scopeStarted.resolve()
      await scopeGate.promise
      writeFileSync(args.output, 'wrong-workspace')
      scopeWritten.resolve()
    })
    const scopeJob = jobs.start(P1, S, { base: 1, start: T, end: 2 * T, height: 360 })
    await scopeStarted.promise
    world.setScope('sc_other')
    scopeGate.resolve()
    await scopeWritten.promise
    await until(() => !existsSync(scopePart) && !existsSync(scopePart.replace(/\.part\.mp4$/, '.mp4')), 'scope cleanup')
    world.setScope(S)
    const afterScope = await waitDone(jobs, P1, S, 'failed')
    assert.equal(afterScope.error, 'workspace_changed')
    assert.throws(() => jobs.download(P1, S, scopeJob.jobId), { code: 'export_not_ready' })

    // A resolver that notices a workspace change records that reason even when
    // the renderer collapses resolver errors into missing_media.
    const resolverDone = deferred()
    let resolverError = null
    ctl.setMovie(async args => {
      world.setScope('sc_other')
      const before = world.calls.openMedia.length
      try { args.resolveMedia(VID) } catch (error) { resolverError = error.code }
      assert.equal(world.calls.openMedia.length, before)
      resolverDone.resolve()
      throw code('missing_media')
    })
    jobs.start(P1, S, { base: 1, start: 2 * T, end: 3 * T, height: 360 })
    await resolverDone.promise
    await until(() => !filesIn(dirname(scopePart)).some(name => /\.part\.mp4$/.test(name)), 'resolver cleanup')
    world.setScope(S)
    const resolverStatus = await waitDone(jobs, P1, S, 'failed')
    assert.equal(resolverError, 'workspace_changed')
    assert.equal(resolverStatus.error, 'workspace_changed')

    // A ready file that disappears is reported as unavailable rather than downloaded.
    ctl.setMovie(async args => { writeFileSync(args.output, 'last-ready') })
    const missingReady = jobs.start(P1, S, { base: 1, start: 3 * T, end: 4 * T, height: 360 })
    await waitDone(jobs, P1, S, 'ready')
    const missingPath = jobs.download(P1, S, missingReady.jobId)
    rmSync(missingPath)
    assert.throws(() => jobs.download(P1, S, missingReady.jobId), { code: 'export_not_ready' })
    assert.equal(jobs.status(P1, S).state, 'failed')
    assert.equal(jobs.status(P1, S).error, 'export_not_ready')

    // Closing the service aborts an active render and removes its file.
    const closeStarted = deferred()
    const closeGate = deferred()
    let closePart = null
    let closeSignal = null
    ctl.setMovie(async args => {
      closePart = args.output
      closeSignal = args.signal
      closeStarted.resolve()
      await closeGate.promise
      writeFileSync(args.output, 'after-close')
    })
    const closingRender = jobs.start(P1, S, { base: 1, start: 3 * T, end: 4 * T, height: 360 })
    await closeStarted.promise
    jobs.close()
    assert.equal(closeSignal.aborted, true)
    assert.throws(() => jobs.status(P1, S), { code: 'storage_unavailable' })
    closeGate.resolve()
    await tick()
    await until(() => !existsSync(closePart) && !existsSync(closePart.replace(/\.part\.mp4$/, '.mp4')), 'disposed render cleanup')
    assert.equal(filesIn(dirname(closePart)).filter(name => name.includes(closingRender.jobId)).length, 0)
  }

  // 4. Concurrency limits, queue refusal after cancel, retention and unrelated files.
  {
    const home = join(root, 'home-concurrency')
    const world = makeWorld()
    world.add(P1)
    world.add(P2)
    const ctl = makeRenderer()
    const jobs = service(world.host, {
      home, renderer: ctl.renderer, limits: { maxActive: 1, maxJobs: 2 }
    })
    const gate = deferred()
    const started = deferred()
    let firstPart = null
    ctl.setMovie(async args => {
      firstPart = args.output
      started.resolve()
      await gate.promise
      writeFileSync(args.output, 'slow')
    })
    const first = jobs.start(P1, S, { base: 0, start: 0, end: T, height: 360 })
    await started.promise
    assert.equal(jobs.start(P1, S, { base: 0, start: 0, end: T, height: 360 }).jobId, first.jobId)
    assert.throws(() => jobs.start(P2, S, { base: 0, start: 0, end: T, height: 360 }), { code: 'export_limit' })
    jobs.cancel(P1, S, first.jobId)
    assert.throws(() => jobs.start(P2, S, { base: 0, start: 0, end: T, height: 360 }), { code: 'export_limit' })
    gate.resolve()
    await until(() => !existsSync(firstPart), 'late cleanup')
    await tick()

    let next = Buffer.from('00000000')
    ctl.setMovie(async args => { writeFileSync(args.output, next) })
    const doneP2 = []
    for (const [index, start] of [0, T, 2 * T].entries()) {
      next = Buffer.from('content-' + index)
      const job = jobs.start(P2, S, { base: 0, start, end: start + T, height: 360 })
      const view = await waitDone(jobs, P2, S, 'ready')
      assert.equal(view.jobId, job.jobId)
      doneP2.push(job)
    }
    assert.equal(jobs.status(P2, S).jobId, doneP2[2].jobId)
    const p2Downloads = []
    for (const job of doneP2) {
      try { p2Downloads.push(jobs.download(P2, S, job.jobId)) } catch (error) { p2Downloads.push(error.code) }
    }
    assert.equal(p2Downloads[0], 'export_not_found')
    assert.ok(isAbsolute(p2Downloads[1]) && existsSync(p2Downloads[1]))
    assert.ok(isAbsolute(p2Downloads[2]) && existsSync(p2Downloads[2]))
    const p2Dir = dirname(p2Downloads[2])
    writeFileSync(join(p2Dir, 'keep.txt'), 'keep')
    // A fourth export evicts the oldest retained job, not the unrelated file.
    next = Buffer.from('content-3')
    const fourth = jobs.start(P2, S, { base: 0, start: 3 * T, end: 4 * T, height: 360 })
    await waitDone(jobs, P2, S, 'ready')
    assert.equal(existsSync(p2Downloads[1]), false)
    assert.equal(existsSync(p2Downloads[2]), true)
    assert.equal(existsSync(join(p2Dir, 'keep.txt')), true)
    assert.equal(jobs.download(P2, S, fourth.jobId), join(p2Dir, fourth.jobId + '.mp4'))
    assert.equal(jobs.download(P2, S, doneP2[2].jobId), p2Downloads[2])
    assert.equal(jobs.status(P2, S).jobId, fourth.jobId)
    const before = ctl.counts.movie
    assert.equal(jobs.start(P2, S, { base: 0, start: 3 * T, end: 4 * T, height: 360 }).jobId, fourth.jobId)
    const again = jobs.start(P2, S, { base: 0, start: 2 * T, end: 3 * T, height: 360 })
    assert.equal(again.jobId, doneP2[2].jobId)
    assert.equal(jobs.status(P2, S).jobId, again.jobId)
    assert.equal(ctl.counts.movie, before)
  }

  // 5. Per-file and workspace quotas.
  {
    const home = join(root, 'home-quota')
    const world = makeWorld()
    world.add(P1)
    const ctl = makeRenderer()
    const jobs = service(world.host, {
      home, renderer: ctl.renderer, limits: { maxFileBytes: 20, maxQuotaBytes: 30, maxJobs: 5 }
    })
    let bytes = Buffer.alloc(10, 'a')
    ctl.setMovie(async args => { writeFileSync(args.output, bytes) })
    const first = jobs.start(P1, S, { base: 0, start: 0, end: T, height: 360 })
    await waitDone(jobs, P1, S, 'ready')
    assert.equal(jobs.download(P1, S, first.jobId).endsWith('.mp4'), true)
    bytes = Buffer.alloc(15, 'b')
    const second = jobs.start(P1, S, { base: 0, start: T, end: 2 * T, height: 360 })
    await waitDone(jobs, P1, S, 'ready')
    assert.equal(existsSync(jobs.download(P1, S, second.jobId)), true)
    bytes = Buffer.alloc(10, 'c')
    const overQuota = jobs.start(P1, S, { base: 0, start: 2 * T, end: 3 * T, height: 360 })
    const quota = await waitDone(jobs, P1, S, 'failed')
    assert.equal(quota.jobId, overQuota.jobId)
    assert.equal(quota.error, 'export_limit')
    assert.equal(filesIn(dirname(jobs.download(P1, S, first.jobId))).filter(name => name.includes(overQuota.jobId)).length, 0)
    assert.equal(existsSync(jobs.download(P1, S, first.jobId)), true)
    assert.equal(existsSync(jobs.download(P1, S, second.jobId)), true)
    bytes = Buffer.alloc(25, 'd')
    const tooBig = jobs.start(P1, S, { base: 0, start: 3 * T, end: 4 * T, height: 360 })
    const single = await waitDone(jobs, P1, S, 'failed')
    assert.equal(single.jobId, tooBig.jobId)
    assert.equal(single.error, 'export_limit')
    assert.equal(filesIn(dirname(jobs.download(P1, S, first.jobId))).filter(name => name.includes(tooBig.jobId)).length, 0)
    assert.equal(existsSync(jobs.download(P1, S, first.jobId)), true)
  }

  // 6. Persistence, ready reuse, interrupted-running reconciliation and safe cleanup.
  {
    const home = join(root, 'home-persist')
    const world = makeWorld()
    world.add(P1)
    const ctl = makeRenderer()
    ctl.setMovie(async args => { writeFileSync(args.output, 'persisted-output') })
    const firstService = service(world.host, { home, renderer: ctl.renderer })
    const first = firstService.start(P1, S, { base: 0, start: 0, end: T, height: 360 })
    await waitDone(firstService, P1, S, 'ready')
    const outputPath = firstService.download(P1, S, first.jobId)
    const dir = dirname(outputPath)
    writeFileSync(join(dir, 'keep.txt'), 'unrelated')
    writeFileSync(join(dir, 'keep-other.txt'), 'also unrelated')
    writeFileSync(join(dir, 'ex_nothex.mp4'), 'foreign look-alike')
    firstService.close()
    assert.throws(() => firstService.status(P1, S), { code: 'storage_unavailable' })
    firstService.close()

    const secondCtl = makeRenderer()
    let secondCalls = 0
    secondCtl.setMovie(async args => { secondCalls++; writeFileSync(args.output, 'must-not-render') })
    const secondService = service(world.host, { home, renderer: secondCtl.renderer })
    assert.deepEqual(secondService.status(P1, S), { jobId: first.jobId, state: 'ready', progress: 1, rev: 0 })
    assert.equal(secondService.download(P1, S, first.jobId), outputPath)
    assert.deepEqual(readFileSync(outputPath), Buffer.from('persisted-output'))
    assert.equal(secondService.start(P1, S, { base: 0, start: 0, end: T, height: 360 }).jobId, first.jobId)
    assert.equal(secondCalls, 0)
    assert.equal(existsSync(join(dir, 'keep.txt')), true)
    assert.equal(existsSync(join(dir, 'keep-other.txt')), true)
    assert.equal(existsSync(join(dir, 'ex_nothex.mp4')), true)
    secondService.close()

    // Simulate a crash during rendering: save a running manifest, close, restore
    // it with a partial file and orphaned own-pattern files, then reload.
    const crashStarted = deferred()
    const crashGate = deferred()
    ctl.setMovie(async args => {
      crashStarted.resolve()
      await crashGate.promise
      writeFileSync(args.output, 'late-after-close')
    })
    const crashService = service(world.host, { home, renderer: ctl.renderer })
    const interrupted = crashService.start(P1, S, { base: 0, start: T, end: 2 * T, height: 360 })
    await crashStarted.promise
    const manifestText = readFileSync(join(dir, 'jobs.json'), 'utf8')
    crashService.close()
    crashGate.resolve()
    await tick()
    writeFileSync(join(dir, 'jobs.json'), manifestText)
    const partial = join(dir, interrupted.jobId + '.part.mp4')
    writeFileSync(partial, 'interrupted-part')
    const orphan = join(dir, 'ex_' + 'a'.repeat(32) + '.mp4')
    writeFileSync(orphan, 'orphan')
    const hiddenTemp = join(dir, '.' + interrupted.jobId + '.part.mp4.123.' + 'b'.repeat(16) + '.part.mp4')
    writeFileSync(hiddenTemp, 'hidden temp')

    const reloadCtl = makeRenderer()
    const reloaded = service(world.host, { home, renderer: reloadCtl.renderer })
    const afterCrash = reloaded.status(P1, S)
    assert.equal(afterCrash.jobId, interrupted.jobId)
    assert.equal(afterCrash.state, 'failed')
    assert.equal(afterCrash.error, 'render_failed')
    assert.throws(() => reloaded.download(P1, S, interrupted.jobId), { code: 'export_not_ready' })
    assert.deepEqual(reloaded.status(P1, S, undefined), afterCrash)
    assert.equal(reloaded.download(P1, S, first.jobId), outputPath)
    assert.equal(existsSync(partial), false)
    assert.equal(existsSync(orphan), false)
    assert.equal(existsSync(hiddenTemp), false)
    assert.equal(existsSync(join(dir, 'keep.txt')), true)
    assert.equal(existsSync(join(dir, 'keep-other.txt')), true)
    assert.equal(existsSync(join(dir, 'ex_nothex.mp4')), true)
    reloaded.close()
  }

  // 7. Bounded, deduplicated and cacheable metadata probing.
  {
    const home = join(root, 'home-probe')
    const world = makeWorld()
    world.add(P1)
    world.add(P2)
    const ctl = makeRenderer()
    const jobs = service(world.host, {
      home, renderer: ctl.renderer, probeTimeoutMs: 80, limits: { maxProbes: 1, maxProbeCache: 2 }
    })
    const metadata = { duration: 1.5, width: 160, height: 90, hasAudio: true, peaks: [0.1, 0.5] }
    let seenPath = null
    let seenSignal = null
    ctl.setProbe(async (path, options) => {
      seenPath = path
      seenSignal = options.signal
      return metadata
    })
    const one = await jobs.probe(P1, S, VID)
    assert.deepEqual(one, metadata)
    assert.equal(seenPath, paths[VID])
    assert.equal(seenSignal instanceof AbortSignal, true)
    one.width = 999
    one.peaks.push(1)
    const cached = await jobs.probe(P1, S, VID)
    assert.deepEqual(cached, metadata)
    assert.equal(ctl.counts.probe, 1)
    const alias = await jobs.probe(P1, S, 'sound_' + VID)
    assert.deepEqual(alias, metadata)
    assert.equal(ctl.counts.probe, 1)
    assert.equal(world.calls.openMedia.at(-1).mediaId, VID)
    await assert.rejects(jobs.probe(P1, S, 'sound_' + SND), { code: 'invalid_id' })
    await assert.rejects(jobs.probe(P1, S, 'sound_bad'), { code: 'invalid_id' })
    await assert.rejects(jobs.probe(P1, S, 'me_' + 'f'.repeat(32)), { code: 'media_not_found' })

    // One in-flight probe is shared; a different concurrent probe is refused.
    const gate = deferred()
    const started = deferred()
    const concurrentMeta = { duration: 2.5, width: 320, height: 180, hasAudio: true, peaks: [0.2, 0.8] }
    ctl.setProbe(async () => {
      started.resolve()
      await gate.promise
      return concurrentMeta
    })
    const p1 = jobs.probe(P1, S, SND)
    await started.promise
    const p2 = jobs.probe(P1, S, SND)
    await assert.rejects(jobs.probe(P1, S, IMG), { code: 'probe_busy' })
    gate.resolve()
    const [a, b] = await Promise.all([p1, p2])
    assert.deepEqual(a, concurrentMeta)
    assert.deepEqual(b, concurrentMeta)
    assert.notEqual(a, b)
    assert.notEqual(a.peaks, b.peaks)

    // The cache is bounded: adding a third key evicts the oldest cached one.
    let probes = 0
    ctl.setProbe(async () => { probes++; return metadata })
    await jobs.probe(P1, S, IMG)
    await jobs.probe(P1, S, VID)
    assert.equal(probes, 2)
    assert.equal(ctl.counts.probe, 4)

    // A renderer failure is reported without its message or path.
    ctl.setProbe(async () => { throw code('media_decode_failed', '/private/secret') })
    await assert.rejects(jobs.probe(P2, S, VID), { code: 'probe_failed' })
    // A timeout wins even when the renderer ignores its abort signal.
    const hung = deferred()
    ctl.setProbe(async () => { await hung.promise; return metadata })
    const beforeTimeout = Date.now()
    await assert.rejects(jobs.probe(P2, S, VID), { code: 'probe_failed' })
    assert.ok(Date.now() - beforeTimeout < 1000)
    await assert.rejects(jobs.probe(P2, S, IMG), { code: 'probe_failed' })

    // A workspace change while probing rejects instead of returning metadata.
    const scopeGate = deferred()
    const scopeStarted = deferred()
    ctl.setProbe(async () => {
      scopeStarted.resolve()
      await scopeGate.promise
      return metadata
    })
    const scopeProbe = jobs.probe(P2, S, SND)
    await scopeStarted.promise
    world.setScope('sc_other')
    scopeGate.resolve()
    await assert.rejects(scopeProbe, { code: 'workspace_changed' })
    world.setScope(S)

    // Close rejects an in-flight probe immediately and stops all further work.
    const closeStarted = deferred()
    ctl.setProbe(async () => { closeStarted.resolve(); await new Promise(() => {}); return metadata })
    const closingProbe = jobs.probe(P2, S, SND)
    await closeStarted.promise
    jobs.close()
    jobs.close()
    await assert.rejects(closingProbe, { code: 'storage_unavailable' })
    await assert.rejects(jobs.probe(P2, S, SND), { code: 'storage_unavailable' })
    assert.throws(() => jobs.status(P2, S), { code: 'storage_unavailable' })
    assert.throws(() => jobs.start(P2, S, { base: 0, start: 0, end: T, height: 360 }), { code: 'storage_unavailable' })
  }

  console.log('Studio exports: validation, rendering, cancellation, quotas, persistence and probing passed')
} finally {
  for (const jobs of services.reverse()) {
    try { jobs.close() } catch { /* already closed */ }
  }
  const resolvedRoot = realpathSync(root)
  assert.equal(dirname(resolvedRoot), base)
  assert.ok(resolvedRoot.split('/').pop().startsWith('studio-exports-check-'))
  rmSync(resolvedRoot, { recursive: true, force: true })
}
