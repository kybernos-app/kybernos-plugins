// kybernos-db/live — the routes of « Live orders » and the real-time stream of the Apps page.
//
//   POST /kybernos-db/feed?id=fd_…        PUBLIC BY DESIGN: the shop calls it from another machine with no DSH session. Its fence is the feed's secret (`x-hook-secret`) or the shop's
//                                         own signature over the body (service.mjs, core.mjs). 256 KB at most. Answers 201 (new row), 200 (same order again, or an event that is not an order).
//   GET  /kybernos-db/live                the feeds, without their secrets (signed-in page)
//   GET  /kybernos-db/live-secret?id=     the secret of one feed, for the copy button (signed-in page)
//   POST /kybernos-db/live                { op: setup | update | remove | test, … } (signed-in page)
//   GET  /kybernos-db/stream?db=          Server-Sent Events: `change` with the db's fingerprint each time it moves (checked every 250 ms), a comment every 20 s (signed-in page)
//
// The signed-in routes carry the same guards as every other route of this bundle (this listener's Host, DSH's signed session cookie).

import { hostOk } from '../routes.mjs'
import { writeGuard } from '../session-guard.mjs'
import { BODY_MAX } from './service.mjs'

export const STREAM_EVERY_MS = 250
export const STREAM_BEAT_MS = 20000
export const STREAMS_MAX = 32

const send = (res, status, payload, extra) => {
  try {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(extra || {}) })
    res.end(JSON.stringify(payload))
  } catch (e) { try { res.end() } catch (e2) { /* socket closed */ } }
}
const queryOf = (req) => { try { return Object.fromEntries(new URL(req.url, 'http://127.0.0.1').searchParams) } catch (e) { return {} } }
/** The raw body, or null past `max` (the rest is read and dropped so the answer reaches the sender). */
const rawBody = (req, max) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  let over = false
  req.on('data', (d) => { if (over) return; const b = typeof d === 'string' ? Buffer.from(d) : d; size += b.length; if (size > max) { over = true; chunks.length = 0 } else chunks.push(b) })
  req.on('end', () => resolve(over ? null : Buffer.concat(chunks)))
  req.on('error', () => resolve(null))
})
const guarded = (req, res) => {
  if (hostOk(req) !== true) { send(res, 403, { ok: false, error: 'origin refused' }); return false }
  const denied = writeGuard(req)
  if (denied !== null) { send(res, denied.status, { ok: false, error: denied.error }); return false }
  return true
}
const STATUS = { invalid: 400, missing: 404, failed: 500, requires: 409, exists: 409, published: 409, no_connector: 503, call_failed: 502, no_list: 422 }

export const feedHandler = (live) => async (req, res) => {
  try {
    if (String(req.method || 'GET').toUpperCase() !== 'POST') return send(res, 405, { ok: false, error: 'POST expected' }, { allow: 'POST' })
    const id = String(queryOf(req).id || '')
    const length = Number(req.headers && req.headers['content-length'])
    if (Number.isFinite(length) && length > BODY_MAX) return send(res, 413, { ok: false, error: 'body too large (256 KB maximum)' }, { connection: 'close' })
    const raw = await rawBody(req, BODY_MAX)
    const r = live.receive(id, raw, req.headers || {})
    return send(res, r.status, r.body)
  } catch (e) {
    try { console.log('[kybernos-db] feed failed: ' + String((e && e.message) || e).slice(0, 200)) } catch (e2) { /* console unavailable */ }
    return send(res, 500, { ok: false, error: 'internal error' })
  }
}

export const liveHandler = (live) => async (req, res) => {
  try {
    if (!guarded(req, res)) return undefined
    const method = String(req.method || 'GET').toUpperCase()
    if (method === 'GET') { const l = live.links ? live.links.list() : { links: [], connector: false }; return send(res, 200, { ...live.list(), links: l.links, connector: l.connector }) }
    if (method !== 'POST') return send(res, 405, { ok: false, error: 'method not allowed' }, { allow: 'GET, POST' })
    const type = String((req.headers && req.headers['content-type']) || '').toLowerCase()
    if (type.indexOf('application/json') !== 0) return send(res, 415, { ok: false, error: 'application/json content-type expected' })
    const raw = await rawBody(req, 16 * 1024)
    if (raw === null) return send(res, 413, { ok: false, error: 'request body too large' })
    let body = null
    try { body = JSON.parse(raw.toString('utf8') || '{}') } catch (e) { return send(res, 400, { ok: false, error: 'body is not JSON' }) }
    const op = body !== null && typeof body === 'object' ? body.op : undefined
    const L = live.links || null
    const fn = { setup: live.setup, update: live.update, remove: live.remove, test: live.test, ...(L ? { 'link-pause': L.pause, 'link-remove': L.remove, 'link-run': L.runNow } : {}) }[op]
    if (fn === undefined) return send(res, 400, { ok: false, error: 'op is setup, update, remove, test, link-pause, link-remove or link-run' })
    const answer = await fn(body)
    return send(res, answer.ok === true ? 200 : (STATUS[answer.error] || 400), answer)
  } catch (e) {
    try { console.log('[kybernos-db] live failed: ' + String((e && e.message) || e).slice(0, 200)) } catch (e2) { /* console unavailable */ }
    return send(res, 500, { ok: false, error: 'failed' })
  }
}

export const secretHandler = (live) => async (req, res) => {
  try {
    if (!guarded(req, res)) return undefined
    if (String(req.method || 'GET').toUpperCase() !== 'GET') return send(res, 405, { ok: false, error: 'GET expected' }, { allow: 'GET' })
    const r = live.reveal(queryOf(req))
    return send(res, r.ok ? 200 : 404, r)
  } catch (e) { return send(res, 500, { ok: false, error: 'failed' }) }
}

/** `fingerprintOf(id)` answers the db's fingerprint or null. One timer per open page; at most STREAMS_MAX at once. */
export function streamHandler (fingerprintOf, { everyMs = STREAM_EVERY_MS, beatMs = STREAM_BEAT_MS, max = STREAMS_MAX } = {}) {
  const open = new Set()
  const handler = async (req, res) => {
    try {
      if (!guarded(req, res)) return undefined
      if (String(req.method || 'GET').toUpperCase() !== 'GET') return send(res, 405, { ok: false, error: 'GET expected' }, { allow: 'GET' })
      const id = String(queryOf(req).db || '')
      let last = fingerprintOf(id)
      if (last === null) return send(res, 404, { ok: false, error: 'unknown_db' })
      if (open.size >= max) return send(res, 503, { ok: false, error: 'too many streams' })
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' })
      res.write('retry: 2000\nevent: hello\ndata: ' + JSON.stringify({ fingerprint: last }) + '\n\n')
      let beat = Date.now()
      const tick = setInterval(() => {
        try {
          const fp = fingerprintOf(id)
          if (fp !== null && fp !== last) { last = fp; beat = Date.now(); res.write('event: change\ndata: ' + JSON.stringify({ fingerprint: fp }) + '\n\n') } else if (Date.now() - beat >= beatMs) { beat = Date.now(); res.write(': beat\n\n') }
        } catch (e) { drop() }
      }, everyMs)
      if (tick && typeof tick.unref === 'function') tick.unref()
      const entry = { res, tick }
      open.add(entry)
      const drop = () => { clearInterval(tick); open.delete(entry); try { res.end() } catch (e) { /* gone */ } }
      req.on('close', drop)
      res.on('close', drop)
      return undefined
    } catch (e) { return send(res, 500, { ok: false, error: 'failed' }) }
  }
  handler.closeAll = () => { for (const e of [...open]) { clearInterval(e.tick); open.delete(e); try { e.res.end() } catch (x) { /* gone */ } } }
  handler.count = () => open.size
  return handler
}

/** Mounts the five routes; answers what takes them off. */
export function mountLiveRoutes (webServer, live, fingerprintOf) {
  const off = []
  const stream = streamHandler(fingerprintOf)
  const rows = [
    [{ kind: 'exact', path: '/kybernos-db/feed', auth: 'anonymous', handler: feedHandler(live) }],
    [{ kind: 'exact', path: '/kybernos-db/live', handler: liveHandler(live) }],
    [{ kind: 'exact', path: '/kybernos-db/live-secret', handler: secretHandler(live) }],
    [{ kind: 'exact', path: '/kybernos-db/stream', handler: stream }],
  ]
  for (const [route] of rows) { const r = webServer.register(route); if (typeof r === 'function') off.push(r) }
  off.push(() => stream.closeAll())
  return off
}
