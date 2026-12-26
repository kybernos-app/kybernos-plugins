// Studio host: the editor and film director share a single project authority.
import { open } from 'node:fs/promises'
import { constants } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { MEDIA_MAX_FILE, MEDIA_QUOTA, PREFIX_MAX, detectMedia, parseByteRange, parseMediaName, receiveMedia } from './media.mjs'
import { sendUserFile, userFileHeaders } from './serve-user-file.mjs'
import { writeGuard } from './session-guard.mjs'
import { createStudioHost } from './studio-host.mjs'
import { createExports } from './exports.mjs'
import { fields } from './core/model.mjs'
import { mountDirector } from './director/tool.mjs'

export const name = 'kybernos-studio'
export const ROUTE = '/kybernos-studio/projects'
export const MEDIA_ROUTE = '/kybernos-studio/media'
export const EDITOR_ROUTE = '/kybernos-studio/editor'
const EDITOR_LIMIT = 1024 * 1024
export const BODY_MAX = 16 * 1024
export { MEDIA_MAX_FILE, MEDIA_QUOTA } from './media.mjs'

const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }

/** Reject DNS rebinding before the session guard: only this listener or a trusted public authority. */
export const hostOk = (req) => {
  try {
    const host = req?.headers?.host
    const sock = req?.socket
    if (typeof host !== 'string' || !sock || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].includes(host) || kbTrusted(host)
  } catch { return false }
}

const STATUS = {
  invalid_request: 400, invalid_fields: 400, invalid_title: 400, invalid_id: 400,
  invalid_revision: 400, invalid_time: 400, invalid_collection: 400, unsupported_rate: 400,
  unsupported_command: 400, unsupported_version: 400, invalid_asset: 400, invalid_track: 400,
  video_track_count: 400, source_bounds: 400, invalid_fade: 400,
  wrong_track: 400, invalid_meta: 400, invalid_swap: 400, missing_media: 400, invalid_action: 400,
  nothing_to_undo: 409, nothing_to_redo: 409, invalid_export: 400, invalid_height: 400,
  export_busy: 409, export_not_found: 404, export_not_ready: 409, ffmpeg_unavailable: 503,
  probe_failed: 422, probe_busy: 429, render_failed: 422, export_limit: 422,
  not_audio: 400, off_frame: 400, subsample_clip: 400, invalid_link: 400, overlap: 400,
  batch_size: 400, invalid_cut: 400, cut_in_fade: 400, track_in_use: 400, already_linked: 400,
  not_linked: 400, locked: 400, invalid_split_ids: 400, invalid_gain: 400, missing_track: 400,
  missing_clip: 400, missing_asset: 400, wrong_project: 400, duplicate_id: 400,
  project_not_found: 404, missing_revision: 404,
  media_not_found: 404,
  stale_revision: 409, request_conflict: 409, unchanged: 409, project_exists: 409, studio_busy: 409,
  workspace_changed: 409,
  invalid_name: 400, invalid_media: 400, invalid_length: 400, upload_interrupted: 400,
  unsupported_media_type: 415, media_too_large: 413, invalid_range: 416, too_many_uploads: 429, media_quota: 507,
  sqlite_unavailable: 503, unsupported_store: 503, not_studio: 503,
  workspace_unavailable: 503, storage_unavailable: 503
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

const sendJson = (res, status, body, headers = {}) => {
  if (res.headersSent || res.writableEnded) return
  try {
    res.writeHead(status, { ...JSON_HEADERS, ...headers })
    res.end(JSON.stringify(body))
  } catch { try { res.end() } catch { /* socket closed */ } }
}
const refuse = (res, status, error, headers) => sendJson(res, status, { ok: false, error }, headers)
const sendHeadJson = (res, status, body, headers = {}) => {
  if (res.headersSent || res.writableEnded) return
  try {
    const raw = JSON.stringify(body)
    res.writeHead(status, { ...JSON_HEADERS, ...headers, 'content-length': String(Buffer.byteLength(raw)) })
    res.end()
  } catch { try { res.end() } catch { /* socket closed */ } }
}
const mediaFail = (code) => { throw Object.assign(new Error(code), { code }) }

function parseMediaUrl (req, allowId) {
  let url
  try { url = new URL(String(req.url || ''), 'http://127.0.0.1') } catch { mediaFail('invalid_request') }
  if (url.pathname !== MEDIA_ROUTE) mediaFail('invalid_request')
  const allowed = allowId ? new Set(['project', 'scope', 'id']) : new Set(['project', 'scope'])
  const values = new Map()
  for (const [key, value] of url.searchParams) {
    if (!allowed.has(key) || values.has(key)) mediaFail('invalid_request')
    values.set(key, value)
  }
  const project = values.get('project')
  const scope = values.get('scope')
  if (typeof project !== 'string' || project === '' || typeof scope !== 'string' || scope === '') mediaFail('invalid_request')
  const id = values.get('id')
  if (id !== undefined && id === '') mediaFail('invalid_request')
  return { project, scope, id }
}

function mediaContentType (req) {
  return String(req.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase()
}

function declaredLength (req) {
  const raw = req.headers?.['content-length']
  if (raw === undefined) return null
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) mediaFail('invalid_length')
  const value = Number(raw.trim())
  if (!Number.isSafeInteger(value) || value < 0) mediaFail('invalid_length')
  return value
}

async function streamMedia (media, res, range, head) {
  // Sniff the actual file again, even for a seek. The manifest never supplies an HTTP type.
  const file = await open(media.path, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size !== media.size) mediaFail('storage_unavailable')
    const prefix = Buffer.alloc(Math.min(media.size, PREFIX_MAX))
    const { bytesRead } = await file.read(prefix, 0, prefix.length, 0)
    const type = detectMedia(prefix, media.size)
    if (bytesRead !== prefix.length || !type || type.mime !== media.item.mime) mediaFail('invalid_media')
    const headers = userFileHeaders(prefix)
    if (headers['content-disposition']) mediaFail('invalid_media')
    // The shared audio helper labels both ISO containers as audio/mp4 and WebM as audio/webm.
    // Only upgrade these three video signatures. Keep its no-script sandbox on every response.
    if (type.mime === 'video/mp4') headers['content-type'] = 'video/mp4'
    if (type.mime === 'video/quicktime') headers['content-type'] = 'video/quicktime'
    if (type.mime === 'video/webm') headers['content-type'] = 'video/webm'
    if (headers['content-type'] !== type.mime) mediaFail('invalid_media')
    if (!head && !range && type.kind === 'image' && prefix.length === media.size) {
      res.setHeader('accept-ranges', 'bytes')
      return sendUserFile(res, prefix)
    }
    const { start, end } = range || { start: 0, end: media.size - 1 }
    headers['content-length'] = String(end - start + 1)
    headers['accept-ranges'] = 'bytes'
    headers['cache-control'] = 'private, no-store'
    if (range) headers['content-range'] = `bytes ${start}-${end}/${media.size}`
    res.writeHead(range ? 206 : 200, headers)
    if (head) return res.end()
    await pipeline(file.createReadStream({ start, end }), res)
  } finally { await file.close() }
}

const jsonContent = (req) => String(req?.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase() === 'application/json'

function readJson (req, limit) {
  return new Promise(resolve => {
    const chunks = []
    let size = 0
    let tooLarge = false
    let settled = false
    const finish = (result) => { if (settled) return; settled = true; resolve(result) }
    req.on('data', chunk => {
      if (tooLarge) return
      const part = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      size += part.length
      if (size > limit) { tooLarge = true; chunks.length = 0; finish({ ok: false, status: 413, error: 'request_too_large' }); return }
      chunks.push(part)
    })
    req.on('end', () => {
      if (tooLarge) return finish({ ok: false, status: 413, error: 'request_too_large' })
      const raw = Buffer.concat(chunks).toString('utf8')
      try {
        const value = raw === '' ? null : JSON.parse(raw)
        if (value === null || typeof value !== 'object' || Array.isArray(value)) return finish({ ok: false, status: 400, error: 'invalid_request' })
        finish({ ok: true, value })
      } catch { finish({ ok: false, status: 400, error: 'invalid_json' }) }
    })
    req.on('error', () => finish({ ok: false, status: 400, error: 'invalid_request' }))
    req.on('aborted', () => finish({ ok: false, status: 400, error: 'invalid_request' }))
  })
}

/** The guarded HTTP handler for GET/POST /kybernos-studio/projects. */
export function projectsHandler (host) {
  return async (req, res) => {
    try {
      if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
      const method = String(req.method || 'GET').toUpperCase()
      if (method !== 'GET' && method !== 'POST') return refuse(res, 405, 'method not allowed', { allow: 'GET, POST' })
      const denied = writeGuard(req)
      if (denied !== null) return refuse(res, denied.status, denied.error)
      if (method === 'GET') {
        const view = host.list()
        return sendJson(res, 200, { ok: true, scope: view.scope, projects: view.projects })
      }
      if (!jsonContent(req)) return refuse(res, 415, 'application/json content-type expected')
      const length = Number(req.headers['content-length'])
      if (Number.isFinite(length) && length > BODY_MAX) { req.resume(); return refuse(res, 413, 'request_too_large') }
      const parsed = await readJson(req, BODY_MAX)
      if (!parsed.ok) return refuse(res, parsed.status, parsed.error)
      // The body read is asynchronous: bind the mutation to the workspace the
      // caller listed, after the read and before any synchronous store work.
      const currentScope = host.scope()
      const suppliedScope = req.headers['x-studio-scope']
      if (typeof suppliedScope !== 'string' || suppliedScope !== currentScope) return refuse(res, 409, 'workspace_changed')
      const action = parsed.value.action
      let project
      if (action === 'create') project = host.create(parsed.value, currentScope)
      else if (action === 'rename') project = host.rename(parsed.value, currentScope)
      else return refuse(res, 400, 'invalid_request')
      return sendJson(res, 200, { ok: true, project })
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : 'failed'
      const status = STATUS[code] || 500
      const answer = status === 500 ? 'failed' : code
      // Only unexpected failures are logged, without titles, workspace ids, paths or payloads.
      if (status === 500) try { console.log('[kybernos-studio] request failed: internal error') } catch { /* console unavailable */ }
      return refuse(res, status, answer)
    }
  }
}

/** The guarded HTTP handler for /kybernos-studio/media. */
export function mediaHandler (host) {
  return async (req, res) => {
    const method = String(req.method || 'GET').toUpperCase()
    try {
      if (hostOk(req) !== true) return refuse(res, 403, 'origin refused')
      if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return refuse(res, 405, 'method not allowed', { allow: 'GET, HEAD, POST' })
      const denied = writeGuard(req)
      if (denied !== null) return refuse(res, denied.status, denied.error)

      if (method === 'POST') {
        const query = parseMediaUrl(req, false)
        const current = host.scope()
        if (query.scope !== current) mediaFail('workspace_changed')
        const headerScope = req.headers?.['x-studio-scope']
        if (typeof headerScope !== 'string' || headerScope !== current) mediaFail('workspace_changed')
        if (mediaContentType(req) !== 'application/octet-stream') mediaFail('unsupported_media_type')
        const name = parseMediaName(req.headers?.['x-studio-name'])
        const declared = declaredLength(req)
        if (declared !== null && declared > MEDIA_MAX_FILE) mediaFail('media_too_large')
        if (declared === 0) mediaFail('invalid_media')
        const tempPath = host.reserveMediaUpload(query.project, current, declared === null ? undefined : declared)
        try {
          const file = await receiveMedia(req, tempPath, MEDIA_MAX_FILE)
          if (declared !== null && file.size !== declared) mediaFail('invalid_length')
          if (file.size === 0) mediaFail('invalid_media')
          const result = host.commitMediaUpload(query.project, current, {
            tempPath, name, size: file.size, sha256: file.sha256, prefix: file.prefix
          })
          return sendJson(res, 200, { ok: true, item: result.item, duplicate: result.duplicate === true })
        } finally {
          host.discardMediaUpload(tempPath)
        }
      }

      const query = parseMediaUrl(req, true)
      const current = host.scope()
      if (query.scope !== current) mediaFail('workspace_changed')
      if (query.id === undefined) {
        const body = { ok: true, items: host.listMedia(query.project, current) }
        return method === 'HEAD' ? sendHeadJson(res, 200, body) : sendJson(res, 200, body)
      }

      const media = host.openMedia(query.project, query.id, current)
      let range = null
      if (req.headers?.range !== undefined) {
        try { range = parseByteRange(req.headers.range, media.size) } catch (error) {
          if (error?.code !== 'invalid_range') throw error
          const headers = { 'accept-ranges': 'bytes', 'content-range': `bytes */${media.size}` }
          if (method === 'HEAD') {
            res.writeHead(416, { ...JSON_HEADERS, ...headers })
            res.end()
            return
          }
          return sendJson(res, 416, { ok: false, error: 'invalid_range' }, headers)
        }
      }
      await streamMedia(media, res, range, method === 'HEAD')
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : 'failed'
      const status = STATUS[code] || 500
      const answer = status === 500 ? 'failed' : code
      if (status === 500) try { console.log('[kybernos-studio] media request failed: internal error') } catch { /* console unavailable */ }
      if (method === 'POST') { try { req.resume() } catch { /* already closed */ } }
      if (res.destroyed) return
      if (res.headersSent || res.writableEnded) {
        try { if (!res.writableEnded) res.end() } catch { /* socket closed */ }
        return
      }
      const headers = status === 413 ? { connection: 'close' } : undefined
      if (method === 'HEAD') return sendHeadJson(res, status, { ok: false, error: answer }, headers)
      return refuse(res, status, answer, headers)
    }
  }
}

// Only completed, workspace-bound renders are downloadable. No client-supplied path or name.
async function sendRender (req, res, jobs, id, scope, jobId) {
  const file = await open(jobs.download(id, scope, jobId), constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    const stat = await file.stat()
    if (!stat.isFile() || !stat.size) mediaFail('export_not_ready')
    jobs.download(id, scope, jobId)
    let range
    try { if (req.headers.range !== undefined) range = parseByteRange(req.headers.range, stat.size) } catch { return refuse(res, 416, 'invalid_range', { 'content-range': `bytes */${stat.size}` }) }
    const { start, end } = range || { start: 0, end: stat.size - 1 }
    res.writeHead(range ? 206 : 200, {
      'accept-ranges': 'bytes', ...(range && { 'content-range': `bytes ${start}-${end}/${stat.size}` }),
      'content-disposition': 'attachment; filename="studio.mp4"', 'content-type': 'video/mp4',
      'content-length': String(end - start + 1), 'cache-control': 'private, no-store',
      'content-security-policy': "default-src 'none'; sandbox", 'x-content-type-options': 'nosniff'
    })
    await pipeline(file.createReadStream({ start, end }), res)
  } finally { await file.close() }
}

export function editorHandler (host, jobs) {
  return async (req, res) => {
    try {
      if (!hostOk(req)) return refuse(res, 403, 'origin refused')
      const denied = writeGuard(req)
      if (denied) return refuse(res, denied.status, denied.error)
      if (!['GET', 'POST'].includes(req.method)) return refuse(res, 405, 'method not allowed', { allow: 'GET, POST' })
      const { pathname, searchParams: params } = new URL(req.url, 'http://127.0.0.1')
      if (pathname !== EDITOR_ROUTE) mediaFail('invalid_request')
      const id = params.get('project'), scope = params.get('scope'), download = params.get('download')
      if (!id || !scope || params.size !== (download ? 3 : 2)) mediaFail('invalid_request')
      if (scope !== host.scope()) mediaFail('workspace_changed')
      if (req.method === 'GET') {
        if (download) return await sendRender(req, res, jobs, id, scope, download)
        return sendJson(res, 200, { ok: true, ...host.editor(id, scope) })
      }
      if (download || !jsonContent(req)) mediaFail('invalid_request')
      if (req.headers['x-studio-scope'] !== scope) mediaFail('workspace_changed')
      if (declaredLength(req) > EDITOR_LIMIT) { req.resume(); return refuse(res, 413, 'request_too_large', { connection: 'close' }) }
      const parsed = await readJson(req, EDITOR_LIMIT)
      if (!parsed.ok) return refuse(res, parsed.status, parsed.error, { connection: 'close' })
      if (scope !== host.scope()) mediaFail('workspace_changed')
      const body = parsed.value
      let job
      switch (body.action) {
        case 'edit': case 'preview': case 'undo': case 'redo':
          return sendJson(res, 200, { ok: true, ...host.edit(id, scope, body) })
        case 'probe': {
          fields(body, ['action', 'mediaId'])
          const info = await jobs.probe(id, scope, body.mediaId)
          if (scope !== host.scope()) mediaFail('workspace_changed')
          return sendJson(res, 200, { ok: true, info })
        }
        case 'attach':
          fields(body, ['action', 'from', 'mediaId'])
          return sendJson(res, 200, { ok: true, ...host.shareMedia(id, scope, body.from, body.mediaId) })
        case 'start': {
          fields(body, ['action', 'base', 'start', 'end', 'height'])
          const { base, start, end, height } = body
          job = jobs.start(id, scope, { base, start, end, height })
          break
        }
        case 'status': fields(body, ['action']); job = jobs.status(id, scope); break
        case 'cancel': fields(body, ['action', 'jobId']); job = jobs.cancel(id, scope, body.jobId); break
        default: mediaFail('invalid_action')
      }
      return sendJson(res, 200, { ok: true, job })
    } catch (error) {
      if (res.destroyed || res.writableEnded || res.headersSent) return
      const code = error?.code
      if (typeof code !== 'string' || !Object.hasOwn(STATUS, code)) return refuse(res, 500, 'failed')
      return refuse(res, STATUS[code], code)
    }
  }
}

/** Mount the exact routes and return the disposers given by the host. */
export function mountRoutes (webServer, host, options = {}) {
  const offs = []
  try {
    const jobs = options.jobs ?? createExports(host, { home: options.home })
    if (!options.jobs) offs.push(() => jobs.close())
    const first = webServer.register({ kind: 'exact', path: ROUTE, auth: 'required', handler: projectsHandler(host) })
    if (typeof first === 'function') offs.push(first)
    const second = webServer.register({ kind: 'exact', path: MEDIA_ROUTE, auth: 'required', handler: mediaHandler(host) })
    if (typeof second === 'function') offs.push(second)
    const editor = webServer.register({ kind: 'exact', path: EDITOR_ROUTE, auth: 'required', handler: editorHandler(host, jobs) })
    if (typeof editor === 'function') offs.push(editor)
  } catch (error) {
    for (const off of offs.splice(0).reverse()) { try { off() } catch { /* already removed */ } }
    throw error
  }
  return offs
}

export function apply (ctx, options = {}) {
  let host = null
  let offs = []
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    for (const off of offs.splice(0).reverse()) { try { off() } catch { /* already removed */ } }
    if (host !== null) { try { host.close() } catch { /* already closed */ } }
    host = null
  }
  try {
    if (typeof ctx?.effect === 'function') ctx.effect(() => dispose, 'kybernos-studio: routes')
    host = createStudioHost({ home: options.home, scopeOf: options.scopeOf, now: options.now, mediaQuota: options.mediaQuota })
    const jobs = createExports(host, { home: options.home })
    offs.push(() => jobs.close())
    let mounted = false
    const start = (webServer) => {
      if (disposed || mounted || typeof webServer?.register !== 'function') return
      offs.push(...mountRoutes(webServer, host, { jobs }))
      mounted = true
    }
    if (typeof ctx?.get === 'function' && ctx.get('webServer') !== undefined) start(ctx.get('webServer'))
    else if (typeof ctx?.inject === 'function') ctx.inject(['webServer'], scope => {
      const server = scope !== null && scope !== undefined && typeof scope.get === 'function' ? scope.get('webServer') : scope?.webServer
      start(server)
    })
    if (typeof ctx?.inject === 'function') mountDirector(ctx, { host, jobs, home: options.home, now: options.now }, offs, () => disposed)
  } catch {
    try { console.log('[kybernos-studio] routes not mounted') } catch { /* console unavailable */ }
    dispose()
  }
}

export { createStudioHost, activeScope } from './studio-host.mjs'
