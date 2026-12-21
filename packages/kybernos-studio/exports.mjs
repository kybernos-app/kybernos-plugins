// Background exports and bounded media probing for Studio.
//
// This module owns no HTTP route and never accepts a filesystem path from a
// caller. The host supplies the active workspace stamp, the project revision
// and the media path for an asset. Jobs are scoped by workspace and project.
import { createHash, randomBytes } from 'node:crypto'
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync,
  renameSync, unlinkSync, writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { MAX_TIME, TICKS, validateProject } from './core/model.mjs'
import { dshHome } from './session-guard.mjs'

export const MAX_ACTIVE_EXPORTS = 2
export const MAX_EXPORTS_PER_PROJECT = 5
export const MAX_EXPORT_FILE_BYTES = 2 * 1024 * 1024 * 1024
export const MAX_EXPORT_QUOTA_BYTES = 4 * 1024 * 1024 * 1024
export const MAX_EXPORT_SECONDS = 6 * 3600
export const MAX_EXPORT_TICKS = MAX_EXPORT_SECONDS * TICKS
export const MAX_PEAKS = 200
export const MAX_PROBE_CONCURRENCY = 2
export const PROBE_TIMEOUT_MS = 60 * 1000
export const PROBE_CACHE_MS = 60 * 1000
export const MAX_PROBE_CACHE = 64

const PROJECT_ID = /^[a-zA-Z0-9_-]{1,96}$/
const JOB_ID = /^ex_[0-9a-f]{32}$/
const JOB_FILE = /^ex_[0-9a-f]{32}\.mp4$/
const PART_FILE = /^ex_[0-9a-f]{32}\.part\.mp4$/
const RENDER_TEMP = /^\.ex_[0-9a-f]{32}\.part\.mp4\.\d+\.[0-9a-f]{16}\.part\.mp4$/
const MANIFEST_TEMP = /^\.jobs\.[0-9a-f]{24}\.tmp$/
const SAFE_ERROR = /^[a-z][a-z0-9_]{0,47}$/
const STATES = new Set(['running', 'ready', 'cancelled', 'failed'])
const HEIGHTS = new Set([360, 720, 1080])
const MAX_DIMENSION = 100000
const MAX_MANIFEST_JOBS = 100
const MANIFEST = 'jobs.json'

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype

function fail (code) {
  throw Object.assign(new Error(code), { code })
}

function safeCode (error, fallback) {
  return typeof error?.code === 'string' && SAFE_ERROR.test(error.code) ? error.code : fallback
}

function apiError (error, fallback) {
  const code = safeCode(error, fallback)
  return Object.assign(new Error(code), { code })
}

function callHost (fn, fallback) {
  try {
    return fn()
  } catch (error) {
    throw apiError(error, fallback)
  }
}

function clampProgress (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  return Math.min(1, Math.max(0, number))
}

function signatureOf (job) {
  return job.rev + ':' + job.start + ':' + job.end + ':' + job.height
}

function isJobId (value) {
  return typeof value === 'string' && JOB_ID.test(value)
}

function checkProjectId (id) {
  if (typeof id !== 'string' || !PROJECT_ID.test(id)) fail('invalid_id')
  return id
}

function publicJob (job) {
  const out = {
    jobId: job.jobId,
    state: job.state,
    progress: clampProgress(job.progress)
  }
  if (job.error !== null && job.error !== undefined) out.error = job.error
  if (Number.isSafeInteger(job.rev)) out.rev = job.rev
  return out
}

function ownPath (dir, name) {
  const root = resolve(dir)
  const file = resolve(root, name)
  if (dirname(file) !== root) return null
  if (!JOB_FILE.test(name) && !PART_FILE.test(name) && !RENDER_TEMP.test(name) && !MANIFEST_TEMP.test(name)) return null
  return file
}

function removeOwn (dir, name) {
  const file = ownPath(dir, name)
  if (file === null) return false
  try {
    unlinkSync(file)
    return true
  } catch (error) {
    return error?.code === 'ENOENT'
  }
}

function statOwn (dir, name) {
  const file = ownPath(dir, name)
  if (file === null) return null
  try { return lstatSync(file) } catch (error) {
    if (error?.code === 'ENOENT') return null
    fail('storage_unavailable')
  }
}

function ensureDirectory (dir) {
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const stat = lstatSync(dir)
    if (!stat.isDirectory()) fail('storage_unavailable')
  } catch (error) {
    if (error?.code === 'storage_unavailable') throw error
    fail('storage_unavailable')
  }
}

function cleanupOwnTemps (dir, jobId) {
  let names
  try { names = readdirSync(dir) } catch (error) {
    if (error?.code === 'ENOENT') return
    fail('storage_unavailable')
  }
  for (const name of names) {
    if (RENDER_TEMP.test(name) && (jobId === undefined || name.startsWith('.' + jobId + '.part.mp4.'))) {
      removeOwn(dir, name)
    } else if (MANIFEST_TEMP.test(name)) {
      removeOwn(dir, name)
    }
  }
}

function validMetadataNumber (value, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
}

function sanitizeMetadata (raw) {
  if (!plain(raw)) fail('probe_failed')
  const { duration, width, height, hasAudio, peaks } = raw
  if (!validMetadataNumber(duration, MAX_TIME / TICKS)) fail('probe_failed')
  if (!Number.isSafeInteger(width) || width < 0 || width > MAX_DIMENSION) fail('probe_failed')
  if (!Number.isSafeInteger(height) || height < 0 || height > MAX_DIMENSION) fail('probe_failed')
  if (typeof hasAudio !== 'boolean') fail('probe_failed')
  if (!Array.isArray(peaks) || peaks.length > MAX_PEAKS) fail('probe_failed')
  const cleanPeaks = []
  for (const value of peaks) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) fail('probe_failed')
    cleanPeaks.push(value)
  }
  return { duration, width, height, hasAudio, peaks: cleanPeaks }
}

function cloneMetadata (metadata) {
  return {
    duration: metadata.duration,
    width: metadata.width,
    height: metadata.height,
    hasAudio: metadata.hasAudio,
    peaks: metadata.peaks.slice()
  }
}

function scopeHash (scope) {
  return 'ex_' + createHash('sha256')
    .update('kybernos-studio/exports/scope/v1\0' + scope)
    .digest('hex')
    .slice(0, 32)
}

function recordProblem (record) {
  if (!plain(record)) return true
  const keys = ['jobId', 'state', 'progress', 'error', 'rev', 'start', 'end', 'height', 'createdAt', 'finishedAt']
  if (Object.keys(record).length !== keys.length || !keys.every(key => Object.hasOwn(record, key))) return true
  if (!isJobId(record.jobId) || !STATES.has(record.state)) return true
  if (typeof record.progress !== 'number' || !Number.isFinite(record.progress) || record.progress < 0 || record.progress > 1) return true
  if (record.error !== null && (typeof record.error !== 'string' || !SAFE_ERROR.test(record.error))) return true
  if (!Number.isSafeInteger(record.rev) || record.rev < 0) return true
  if (!Number.isSafeInteger(record.start) || record.start < 0) return true
  if (!Number.isSafeInteger(record.end) || record.end <= record.start) return true
  if (!HEIGHTS.has(record.height)) return true
  if (!Number.isSafeInteger(record.createdAt) || record.createdAt < 0) return true
  if (record.finishedAt !== null && (!Number.isSafeInteger(record.finishedAt) || record.finishedAt < 0)) return true
  return false
}

function serializableJob (job) {
  return {
    jobId: job.jobId,
    state: job.state,
    progress: clampProgress(job.progress),
    error: job.error ?? null,
    rev: job.rev,
    start: job.start,
    end: job.end,
    height: job.height,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt ?? null
  }
}

/**
 * Create the export service around a Studio host.
 * `renderer` is optional and accepts { renderMovie, probeMedia } for isolated
 * tests; by default ./render.mjs is loaded lazily on the first use.
 */
export function createExports (host, options = {}) {
  if (host === null || typeof host !== 'object' || typeof host.scope !== 'function' ||
    typeof host.editor !== 'function' || typeof host.openMedia !== 'function') {
    fail('storage_unavailable')
  }
  const opts = plain(options) ? options : {}
  const home = opts.home === undefined ? dshHome() : opts.home
  if (typeof home !== 'string' || home.length === 0) fail('storage_unavailable')
  const root = resolve(home, 'kybernos', 'studio', 'exports')
  const rendererInjected = plain(opts.renderer) ? opts.renderer : null
  const limits = plain(opts.limits) ? opts.limits : {}
  const positive = (value, fallback) => Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
  const maxActive = positive(limits.maxActive, MAX_ACTIVE_EXPORTS)
  const maxJobs = Math.max(1, positive(limits.maxJobs, MAX_EXPORTS_PER_PROJECT))
  const maxFile = positive(limits.maxFileBytes, MAX_EXPORT_FILE_BYTES)
  const maxQuota = positive(limits.maxQuotaBytes, MAX_EXPORT_QUOTA_BYTES)
  const maxProbes = positive(limits.maxProbes, MAX_PROBE_CONCURRENCY)
  const probeTimeoutMs = positive(opts.probeTimeoutMs, PROBE_TIMEOUT_MS)
  const probeCacheMs = Number.isFinite(opts.probeCacheMs) && opts.probeCacheMs >= 0 ? opts.probeCacheMs : PROBE_CACHE_MS
  const maxProbeCache = positive(limits.maxProbeCache, MAX_PROBE_CACHE)

  const states = new Map()
  const active = new Map() // job -> state, until renderer settles
  const probeInFlight = new Map()
  const probeCache = new Map()
  const probeControllers = new Set()
  let activeProbes = 0
  let closed = false
  let rendererPromise = null

  function assertOpen () {
    if (closed) fail('storage_unavailable')
  }

  function boundScope (expected) {
    assertOpen()
    if (typeof expected !== 'string' || expected.length === 0 || expected.length > 256) fail('invalid_request')
    const current = callHost(() => host.scope(), 'workspace_unavailable')
    if (typeof current !== 'string' || current.length === 0) fail('workspace_unavailable')
    if (current !== expected) fail('workspace_changed')
    return current
  }

  function editorState (id, scope) {
    checkProjectId(id)
    const editor = callHost(() => host.editor(id, scope), 'storage_unavailable')
    if (editor === null || typeof editor !== 'object' || !Number.isSafeInteger(editor.rev) || editor.rev < 0) {
      fail('storage_unavailable')
    }
    return editor
  }

  function projectSnapshot (id, editor) {
    if (!plain(editor.project)) fail('storage_unavailable')
    const { meta, ...core } = editor.project
    if (core.id !== id) fail('wrong_project')
    try {
      validateProject(core)
    } catch {
      fail('storage_unavailable')
    }
    let project
    try { project = structuredClone(editor.project) } catch { fail('storage_unavailable') }
    const duration = core.clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0)
    return { project, core, duration }
  }

  function dirFor (scope, id) {
    return join(root, scopeHash(scope), checkProjectId(id))
  }

  function readManifest (dir, projectId) {
    const file = join(dir, MANIFEST)
    let stat
    try { stat = lstatSync(file) } catch (error) {
      if (error?.code === 'ENOENT') return []
      fail('storage_unavailable')
    }
    if (!stat.isFile()) fail('storage_unavailable')
    let data
    try { data = JSON.parse(readFileSync(file, 'utf8')) } catch { fail('storage_unavailable') }
    if (!plain(data) || data.version !== 1 || data.projectId !== projectId ||
      !Array.isArray(data.jobs) || data.jobs.length > MAX_MANIFEST_JOBS) fail('storage_unavailable')
    const jobs = []
    const ids = new Set()
    for (const record of data.jobs) {
      if (recordProblem(record) || ids.has(record.jobId)) fail('storage_unavailable')
      ids.add(record.jobId)
      jobs.push(record)
    }
    return jobs
  }

  function writeManifest (state) {
    ensureDirectory(state.dir)
    const tmpName = '.jobs.' + randomBytes(12).toString('hex') + '.tmp'
    const tmp = join(state.dir, tmpName)
    const target = join(state.dir, MANIFEST)
    const raw = JSON.stringify({
      version: 1,
      projectId: state.id,
      jobs: [...state.jobs.values()].map(serializableJob)
    })
    let fd
    try {
      fd = openSync(tmp, 'wx', 0o600)
      writeFileSync(fd, raw)
      fsyncSync(fd)
      closeSync(fd)
      fd = undefined
      renameSync(tmp, target)
    } catch {
      if (fd !== undefined) { try { closeSync(fd) } catch { /* already closed */ } }
      removeOwn(state.dir, tmpName)
      fail('storage_unavailable')
    }
  }

  function persistQuiet (state) {
    try { writeManifest(state) } catch { /* a later load reconciles the interrupted job */ }
  }

  function outputFits (dir, jobId) {
    const stat = statOwn(dir, jobId + '.mp4')
    return stat !== null && stat.isFile() && stat.size > 0 && stat.size <= maxFile
  }

  function loadState (scope, id) {
    const key = scope + '\0' + id
    const cached = states.get(key)
    if (cached !== undefined) return cached
    const dir = dirFor(scope, id)
    const state = { scope, id, dir, jobs: new Map(), loaded: true }
    let directory = false
    try {
      const stat = lstatSync(dir)
      if (!stat.isDirectory()) fail('storage_unavailable')
      directory = true
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        if (error?.code === 'storage_unavailable') throw error
        fail('storage_unavailable')
      }
    }
    const records = directory ? readManifest(dir, id) : []
    let changed = false
    const deleteAfterSave = []
    for (const record of records) {
      const job = {
        ...record,
        signature: signatureOf(record),
        controller: null,
        cancelRequested: false
      }
      if (job.state === 'running') {
        job.state = 'failed'
        job.error = 'render_failed'
        job.finishedAt = Math.max(0, Date.now())
        changed = true
        deleteAfterSave.push(job.jobId + '.part.mp4')
        deleteAfterSave.push(job.jobId + '.mp4')
      } else if (job.state === 'ready') {
        const stat = statOwn(dir, job.jobId + '.mp4')
        if (stat === null || !stat.isFile() || stat.size <= 0) {
          job.state = 'failed'
          job.error = 'export_not_ready'
          job.finishedAt = Math.max(0, Date.now())
          changed = true
        } else if (stat.size > maxFile) {
          job.state = 'failed'
          job.error = 'export_limit'
          job.finishedAt = Math.max(0, Date.now())
          changed = true
          deleteAfterSave.push(job.jobId + '.mp4')
        }
      }
      state.jobs.set(job.jobId, job)
    }
    if (state.jobs.size > maxJobs) {
      for (const [jobId, job] of state.jobs) {
        if (state.jobs.size <= maxJobs) break
        if (job.state === 'running') continue
        state.jobs.delete(jobId)
        deleteAfterSave.push(jobId + '.mp4', jobId + '.part.mp4')
        changed = true
      }
    }
    if (directory) {
      let names = []
      try { names = readdirSync(dir) } catch { fail('storage_unavailable') }
      for (const name of names) {
        if (JOB_FILE.test(name)) {
          const jobId = name.slice(0, -4)
          const job = state.jobs.get(jobId)
          const referenced = job !== undefined && job.state === 'ready' && job.jobId + '.mp4' === name
          if (!referenced && !deleteAfterSave.includes(name)) {
            deleteAfterSave.push(name)
            changed = true
          }
        } else if (PART_FILE.test(name)) {
          deleteAfterSave.push(name)
          changed = true
        } else if (RENDER_TEMP.test(name) || MANIFEST_TEMP.test(name)) {
          deleteAfterSave.push(name)
          changed = true
        }
      }
      if (changed) {
        writeManifest(state)
        for (const name of deleteAfterSave) removeOwn(dir, name)
      }
    } else if (changed) {
      writeManifest(state)
    }
    states.set(key, state)
    return state
  }

  function scopeUsage (scope, exclude) {
    const scopeDir = join(root, scopeHash(scope))
    let entries
    try { entries = readdirSync(scopeDir, { withFileTypes: true }) } catch (error) {
      if (error?.code === 'ENOENT') return 0
      fail('storage_unavailable')
    }
    let total = 0
    for (const entry of entries) {
      if (!entry.isDirectory() || !PROJECT_ID.test(entry.name)) continue
      const dir = join(scopeDir, entry.name)
      let files
      try { files = readdirSync(dir) } catch (error) {
        if (error?.code === 'ENOENT') continue
        fail('storage_unavailable')
      }
      for (const name of files) {
        if (!JOB_FILE.test(name)) continue
        const file = join(dir, name)
        if (exclude && exclude.has(file)) continue
        try {
          const stat = lstatSync(file)
          if (stat.isFile()) total += stat.size
        } catch (error) { if (error?.code !== 'ENOENT') fail('storage_unavailable') }
      }
    }
    return total
  }

  async function getRenderer () {
    if (rendererInjected !== null) return rendererInjected
    if (rendererPromise !== null) return rendererPromise
    rendererPromise = import('./render.mjs').then(module => {
      if (typeof module.renderMovie !== 'function' || typeof module.probeMedia !== 'function') {
        throw apiError(null, 'render_failed')
      }
      return module
    }).catch(error => {
      rendererPromise = null
      throw error?.code ? error : apiError(null, 'render_failed')
    })
    return rendererPromise
  }

  function sameJob (a, b) {
    return a.signature === b.signature
  }

  function start (id, scope, options) {
    assertOpen()
    const activeScope = boundScope(scope)
    checkProjectId(id)
    if (!plain(options) || Object.keys(options).some(key => !['base', 'start', 'end', 'height'].includes(key))) {
      fail('invalid_request')
    }
    const { base, start: from, end: to, height } = options
    if (!Number.isSafeInteger(base) || base < 0) fail('invalid_revision')
    if (!HEIGHTS.has(height)) fail('invalid_height')
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) fail('invalid_export')
    const editor = editorState(id, activeScope)
    if (editor.rev !== base) fail('stale_revision')
    const snapshot = projectSnapshot(id, editor)
    if (from < 0 || to <= from || to > snapshot.duration || to - from > MAX_EXPORT_TICKS) fail('invalid_export')
    const signature = base + ':' + from + ':' + to + ':' + height
    const state = loadState(activeScope, id)

    for (const job of state.jobs.values()) {
      if (job.state !== 'running') continue
      if (sameJob(job, { signature })) return publicJob(job)
      fail('export_busy')
    }
    for (const job of active.keys()) {
      if (job.scope === activeScope && job.id === id) fail('export_busy')
    }
    for (const job of state.jobs.values()) {
      if (job.state === 'ready' && sameJob(job, { signature }) && outputFits(state.dir, job.jobId)) {
        // Status must keep pointing to the requested render, even on a cache hit.
        state.jobs.delete(job.jobId)
        state.jobs.set(job.jobId, job)
        persistQuiet(state)
        return publicJob(job)
      }
    }
    if (active.size >= maxActive) fail('export_limit')

    // Evict the oldest completed jobs before writing the new manifest. Their
    // files remain until the manifest no longer references them.
    const originalJobs = new Map(state.jobs)
    const evicted = []
    while (state.jobs.size + 1 > maxJobs) {
      let victim = null
      for (const [jobId, job] of state.jobs) {
        if (job.state === 'running' || job.controller !== null) continue
        victim = [jobId, job]
        break
      }
      if (victim === null) break
      state.jobs.delete(victim[0])
      evicted.push(victim[1])
    }
    const ignored = new Set()
    for (const job of evicted) {
      const final = join(state.dir, job.jobId + '.mp4')
      ignored.add(final)
    }
    let usage = 0
    try { usage = scopeUsage(activeScope, ignored) } catch (error) {
      state.jobs = originalJobs
      throw error
    }
    if (usage >= maxQuota) {
      state.jobs = originalJobs
      fail('export_limit')
    }

    let jobId
    do {
      jobId = 'ex_' + randomBytes(16).toString('hex')
    } while (state.jobs.has(jobId) || statOwn(state.dir, jobId + '.mp4') !== null || statOwn(state.dir, jobId + '.part.mp4') !== null)
    const job = {
      jobId,
      id,
      scope: activeScope,
      state: 'running',
      progress: 0,
      error: null,
      rev: base,
      start: from,
      end: to,
      height,
      createdAt: Math.max(0, Date.now()),
      finishedAt: null,
      signature,
      controller: new AbortController(),
      cancelRequested: false
    }
    state.jobs.set(jobId, job)
    try {
      writeManifest(state)
    } catch (error) {
      state.jobs = originalJobs
      throw error
    }
    for (const evictedJob of evicted) {
      removeOwn(state.dir, evictedJob.jobId + '.mp4')
      removeOwn(state.dir, evictedJob.jobId + '.part.mp4')
    }
    active.set(job, state)
    // The renderer runs outside the request lifecycle. `run` catches every
    // failure and settles the job into a public state.
    void run(job, state, snapshot)
    return publicJob(job)
  }

  async function run (job, state, snapshot) {
    let resolverFailure = null
    try {
      const renderer = await getRenderer()
      if (closed || job.state !== 'running' || job.cancelRequested || job.controller.signal.aborted) return
      if (typeof renderer?.renderMovie !== 'function') fail('render_failed')
      boundScope(job.scope)
      const current = editorState(job.id, job.scope)
      if (current.rev !== job.rev) fail('stale_revision')
      const assets = new Map(snapshot.core.assets.map(asset => [asset.id, asset]))
      const resolved = new Map()
      const resolveMedia = assetId => {
        try {
          if (closed || job.state !== 'running' || job.cancelRequested || job.controller.signal.aborted) fail('aborted')
          boundScope(job.scope)
          if (typeof assetId !== 'string' || !assetId) fail('invalid_asset')
          const asset = assets.get(assetId)
          if (asset === undefined) fail('missing_asset')
          if (resolved.has(assetId)) return resolved.get(assetId)
          let mediaId = assetId
          let alias = false
          if (assetId.startsWith('sound_')) {
            if (!assetId.startsWith('sound_me_')) fail('invalid_asset')
            if (asset.kind !== 'audio') fail('invalid_asset')
            mediaId = assetId.slice(6)
            alias = true
          }
          const opened = callHost(() => host.openMedia(job.id, mediaId, job.scope), 'media_not_found')
          if (opened === null || typeof opened !== 'object' || typeof opened.path !== 'string' ||
            !isAbsolute(opened.path) || opened.path.length > 4096 || opened.path.includes('\0')) {
            fail('storage_unavailable')
          }
          if (alias && (opened.item === null || typeof opened.item !== 'object' || opened.item.kind !== 'video')) {
            fail('invalid_asset')
          }
          const value = opened.path
          resolved.set(assetId, value)
          return value
        } catch (error) {
          const code = safeCode(error, 'missing_media')
          resolverFailure = code
          throw apiError(error, 'missing_media')
        }
      }
      const controller = job.controller
      await renderer.renderMovie({
        project: snapshot.project,
        resolveMedia,
        output: join(state.dir, job.jobId + '.part.mp4'),
        start: job.start,
        end: job.end,
        signal: controller.signal,
        maxBytes: maxFile,
        height: job.height,
        onProgress: value => {
          if (closed || job.state !== 'running' || job.cancelRequested || controller.signal.aborted) return
          job.progress = Math.max(job.progress, clampProgress(value))
        }
      })
      if (closed || job.state !== 'running' || job.cancelRequested || controller.signal.aborted) return
      boundScope(job.scope)
      const latest = editorState(job.id, job.scope)
      if (latest.rev !== job.rev) fail('stale_revision')
      const partStat = statOwn(state.dir, job.jobId + '.part.mp4')
      if (partStat === null || !partStat.isFile() || partStat.size <= 0) fail('render_failed')
      if (partStat.size > maxFile) fail('export_limit')
      const used = scopeUsage(job.scope, new Set([join(state.dir, job.jobId + '.mp4')]))
      if (used + partStat.size > maxQuota) fail('export_limit')
      try {
        renameSync(join(state.dir, job.jobId + '.part.mp4'), join(state.dir, job.jobId + '.mp4'))
      } catch {
        fail('storage_unavailable')
      }
      job.state = 'ready'
      job.progress = 1
      job.error = null
      job.finishedAt = Math.max(0, Date.now())
      try {
        writeManifest(state)
      } catch {
        job.state = 'failed'
        job.error = 'storage_unavailable'
        job.finishedAt = Math.max(0, Date.now())
        fail('storage_unavailable')
      }
    } catch (error) {
      if (job.state === 'running') {
        if (closed) {
          job.state = 'cancelled'
          job.error = null
          job.finishedAt = Math.max(0, Date.now())
        } else {
          let code
          if (error?.code === 'missing_media' && resolverFailure !== null) code = resolverFailure
          else if (['ffmpeg_unavailable', 'storage_unavailable', 'workspace_changed', 'project_not_found', 'stale_revision', 'export_limit'].includes(error?.code)) code = error.code
          else code = 'render_failed'
          if (!['ffmpeg_unavailable', 'storage_unavailable', 'workspace_changed', 'project_not_found', 'stale_revision', 'export_limit', 'missing_asset', 'invalid_asset', 'invalid_id', 'media_not_found', 'render_failed'].includes(code)) code = 'render_failed'
          job.state = 'failed'
          job.error = code
          job.finishedAt = Math.max(0, Date.now())
        }
      }
    } finally {
      if (job.state !== 'ready') {
        removeOwn(state.dir, job.jobId + '.mp4')
      }
      removeOwn(state.dir, job.jobId + '.part.mp4')
      cleanupOwnTemps(state.dir, job.jobId)
      job.controller = null
      active.delete(job)
      if (!closed) persistQuiet(state)
    }
  }

  function status (id, scope) {
    assertOpen()
    const activeScope = boundScope(scope)
    checkProjectId(id)
    editorState(id, activeScope)
    const state = loadState(activeScope, id)
    let latest = null
    for (const job of state.jobs.values()) latest = job
    if (latest === null) return { jobId: null, state: 'idle', progress: 0 }
    if (latest.state === 'ready' && !outputFits(state.dir, latest.jobId)) {
      latest.state = 'failed'
      latest.error = 'export_not_ready'
      latest.finishedAt = Math.max(0, Date.now())
      persistQuiet(state)
    }
    return publicJob(latest)
  }

  function cancel (id, scope, jobId) {
    assertOpen()
    const activeScope = boundScope(scope)
    checkProjectId(id)
    editorState(id, activeScope)
    if (!isJobId(jobId)) fail('invalid_id')
    const state = loadState(activeScope, id)
    const job = state.jobs.get(jobId)
    if (job === undefined) fail('export_not_found')
    if (job.state === 'running') {
      job.cancelRequested = true
      job.state = 'cancelled'
      job.error = null
      job.finishedAt = Math.max(0, Date.now())
      try { job.controller?.abort() } catch { /* already aborted */ }
      removeOwn(state.dir, job.jobId + '.mp4')
      removeOwn(state.dir, job.jobId + '.part.mp4')
      cleanupOwnTemps(state.dir, job.jobId)
      persistQuiet(state)
    }
    return publicJob(job)
  }

  function download (id, scope, jobId) {
    assertOpen()
    const activeScope = boundScope(scope)
    checkProjectId(id)
    editorState(id, activeScope)
    if (!isJobId(jobId)) fail('invalid_id')
    const state = loadState(activeScope, id)
    const job = state.jobs.get(jobId)
    if (job === undefined) fail('export_not_found')
    if (job.state !== 'ready') fail('export_not_ready')
    const stat = statOwn(state.dir, jobId + '.mp4')
    if (stat === null || !stat.isFile() || stat.size <= 0 || stat.size > maxFile) {
      job.state = 'failed'
      job.error = 'export_not_ready'
      job.finishedAt = Math.max(0, Date.now())
      persistQuiet(state)
      fail('export_not_ready')
    }
    // The returned path is derived from internal IDs and a per-workspace
    // directory; it never comes from a record or a caller.
    return resolve(state.dir, jobId + '.mp4')
  }

  function normalizeMediaId (mediaId) {
    if (typeof mediaId !== 'string' || mediaId.length === 0 || mediaId.length > 160) fail('invalid_id')
    if (mediaId.startsWith('sound_')) {
      if (!mediaId.startsWith('sound_me_')) fail('invalid_id')
      return { mediaId: mediaId.slice(6), alias: true }
    }
    return { mediaId, alias: false }
  }

  function lookupMedia (id, scope, mediaId) {
    const normalized = normalizeMediaId(mediaId)
    const opened = callHost(() => host.openMedia(id, normalized.mediaId, scope), 'media_not_found')
    if (opened === null || typeof opened !== 'object' || typeof opened.path !== 'string' ||
      !isAbsolute(opened.path) || opened.path.length > 4096 || opened.path.includes('\0')) {
      fail('storage_unavailable')
    }
    if (normalized.alias && (opened.item === null || typeof opened.item !== 'object' || opened.item.kind !== 'video')) {
      fail('invalid_id')
    }
    return { path: opened.path, mediaId: normalized.mediaId }
  }

  async function probe (id, scope, mediaId) {
    assertOpen()
    const activeScope = boundScope(scope)
    checkProjectId(id)
    editorState(id, activeScope)
    const located = lookupMedia(id, activeScope, mediaId)
    const key = activeScope + '\0' + id + '\0' + located.mediaId
    const cached = probeCache.get(key)
    if (cached !== undefined && Date.now() - cached.at <= probeCacheMs) {
      probeCache.delete(key)
      probeCache.set(key, cached)
      return cloneMetadata(cached.value)
    }
    if (cached !== undefined) probeCache.delete(key)
    const pending = probeInFlight.get(key)
    if (pending !== undefined) {
      const value = await pending
      boundScope(scope)
      return cloneMetadata(value)
    }
    if (activeProbes >= maxProbes) fail('probe_busy')
    activeProbes++
    const controller = new AbortController()
    probeControllers.add(controller)
    let timedOut = false
    let timer = null
    let onAbort = null
    const task = (async () => {
      try {
        const renderer = await getRenderer()
        if (closed) fail('storage_unavailable')
        if (typeof renderer?.probeMedia !== 'function') fail('probe_failed')
        boundScope(scope)
        const stopped = new Promise((_, reject) => {
          onAbort = () => reject(apiError(null, closed ? 'storage_unavailable' : 'probe_failed'))
          controller.signal.addEventListener('abort', onAbort, { once: true })
          if (controller.signal.aborted) onAbort()
        })
        timer = setTimeout(() => {
          timedOut = true
          try { controller.abort() } catch { /* already aborted */ }
        }, probeTimeoutMs)
        const raw = await Promise.race([
          Promise.resolve().then(() => renderer.probeMedia(located.path, { signal: controller.signal })),
          stopped
        ])
        if (closed) fail('storage_unavailable')
        if (timedOut || controller.signal.aborted) fail('probe_failed')
        boundScope(scope)
        const value = sanitizeMetadata(raw)
        probeCache.set(key, { at: Date.now(), value })
        while (probeCache.size > maxProbeCache) {
          const oldest = probeCache.keys().next().value
          probeCache.delete(oldest)
        }
        return value
      } catch (error) {
        if (closed) throw apiError(null, 'storage_unavailable')
        if (timedOut) throw apiError(null, 'probe_failed')
        try { boundScope(scope) } catch (scopeError) { throw apiError(scopeError, 'workspace_changed') }
        if (['ffmpeg_unavailable', 'media_not_found', 'workspace_changed', 'project_not_found', 'storage_unavailable', 'invalid_id', 'probe_failed', 'probe_busy'].includes(error?.code)) throw apiError(error, 'probe_failed')
        throw apiError(null, 'probe_failed')
      } finally {
        if (timer !== null) clearTimeout(timer)
        if (onAbort !== null) controller.signal.removeEventListener('abort', onAbort)
        activeProbes = Math.max(0, activeProbes - 1)
        probeControllers.delete(controller)
        if (probeInFlight.get(key) === task) probeInFlight.delete(key)
      }
    })()
    probeInFlight.set(key, task)
    try {
      const value = await task
      boundScope(scope)
      return cloneMetadata(value)
    } catch (error) {
      throw apiError(error, 'probe_failed')
    }
  }

  function close () {
    if (closed) return
    closed = true
    for (const controller of probeControllers) {
      try { controller.abort() } catch { /* already aborted */ }
    }
    probeControllers.clear()
    probeInFlight.clear()
    probeCache.clear()
    const touchedStates = new Set()
    for (const [job, state] of active) {
      if (job.state === 'running') {
        job.cancelRequested = true
        job.state = 'cancelled'
        job.error = null
        job.finishedAt = Math.max(0, Date.now())
        try { job.controller?.abort() } catch { /* already aborted */ }
        touchedStates.add(state)
      }
      removeOwn(state.dir, job.jobId + '.mp4')
      removeOwn(state.dir, job.jobId + '.part.mp4')
      cleanupOwnTemps(state.dir, job.jobId)
    }
    for (const state of states.values()) {
      for (const job of state.jobs.values()) {
        if (job.state !== 'running') continue
        job.cancelRequested = true
        job.state = 'cancelled'
        job.error = null
        job.finishedAt = Math.max(0, Date.now())
        try { job.controller?.abort() } catch { /* already aborted */ }
        removeOwn(state.dir, job.jobId + '.mp4')
        removeOwn(state.dir, job.jobId + '.part.mp4')
        cleanupOwnTemps(state.dir, job.jobId)
        touchedStates.add(state)
      }
    }
    for (const state of touchedStates) {
      persistQuiet(state)
    }
    active.clear()
    states.clear()
  }

  return { start, status, cancel, download, probe, close }
}
