// Host routes for the Studio projects page. No UI, tools or engine changes.
import { writeGuard } from './session-guard.mjs'
import { createStudioHost } from './studio-host.mjs'

export const name = 'kybernos-studio'
export const ROUTE = '/kybernos-studio/projects'
export const BODY_MAX = 16 * 1024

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
  video_track_count: 400, invalid_range: 400, source_bounds: 400, invalid_fade: 400,
  not_audio: 400, off_frame: 400, subsample_clip: 400, invalid_link: 400, overlap: 400,
  batch_size: 400, invalid_cut: 400, cut_in_fade: 400, track_in_use: 400, already_linked: 400,
  not_linked: 400, locked: 400, invalid_split_ids: 400, invalid_gain: 400, missing_track: 400,
  missing_clip: 400, missing_asset: 400, wrong_project: 400, duplicate_id: 400,
  project_not_found: 404, missing_revision: 404,
  stale_revision: 409, request_conflict: 409, unchanged: 409, project_exists: 409, studio_busy: 409,
  workspace_changed: 409,
  sqlite_unavailable: 503, unsupported_store: 503, not_studio: 503,
  workspace_unavailable: 503, storage_unavailable: 503
}

const sendJson = (res, status, body, headers = {}) => {
  if (res.headersSent || res.writableEnded) return
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers })
    res.end(JSON.stringify(body))
  } catch { try { res.end() } catch { /* socket closed */ } }
}
const refuse = (res, status, error, headers) => sendJson(res, status, { ok: false, error }, headers)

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
      if (size > limit) { tooLarge = true; chunks.length = 0; return }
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

/** Mount the exact route and return the disposers given by the host. */
export function mountRoutes (webServer, host) {
  const off = webServer.register({ kind: 'exact', path: ROUTE, auth: 'required', handler: projectsHandler(host) })
  return typeof off === 'function' ? [off] : []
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
    const start = (webServer) => {
      if (disposed || host !== null || webServer === undefined || webServer === null || typeof webServer.register !== 'function') return
      host = createStudioHost({ home: options.home, scopeOf: options.scopeOf, now: options.now })
      offs = mountRoutes(webServer, host)
    }
    if (typeof ctx?.get === 'function' && ctx.get('webServer') !== undefined) start(ctx.get('webServer'))
    else if (typeof ctx?.inject === 'function') ctx.inject(['webServer'], scope => {
      const server = scope !== null && scope !== undefined && typeof scope.get === 'function' ? scope.get('webServer') : scope?.webServer
      start(server)
    })
  } catch {
    try { console.log('[kybernos-studio] routes not mounted') } catch { /* console unavailable */ }
    dispose()
  }
}

export { createStudioHost, activeScope } from './studio-host.mjs'
