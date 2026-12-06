// The web layer of the Documents page. Every route, the reads included, takes the Host fence and DSH's signed session cookie on a same-origin request
// (`writeGuard`, the terminal's own code): these are the person's own files, and DSH before 0.2.3 serves plugin routes before its own login.
// A file goes out through sendUserFile: inline only for a picture or a sound its first bytes name, a download otherwise, never a document of this origin.
import { readFile } from 'node:fs/promises'
import { sendUserFile } from './serve-user-file.mjs'
import { MAX_FILE } from './docs-host.mjs'
import { writeGuard } from './session-guard.mjs'

export const ROUTE = '/kybernos-documents'

const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
export const hostOk = (req) => {
  try {
    const host = typeof (req.headers && req.headers.host) === 'string' ? req.headers.host : null
    const sock = req.socket
    if (host === null || sock === null || sock === undefined || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].includes(host) || kbTrusted(host)
  } catch (e) { return false }
}

const send = (res, code, obj) => {
  try {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(obj))
  } catch (e) { /* socket closed */ }
}

export function mountRoutes (webServer, host, { log = () => {} } = {}) {
  const route = (suffix, method, run) => webServer.register({ kind: 'exact', path: ROUTE + suffix, handler: async (req, res) => {
    try {
      if (hostOk(req) === false) return send(res, 403, { ok: false, error: 'origin-refused' })
      if (req.method !== method) return send(res, 405, { ok: false, error: 'method-not-allowed' })
      const refus = writeGuard(req)
      if (refus !== null) return send(res, refus.status, { ok: false, error: refus.error })
      return await run(req, res)
    } catch (e) { log(`${suffix}: ${e?.message ?? e}`); return send(res, 500, { ok: false, error: 'host-error' }) }
  } })

  route('/list', 'GET', async (req, res) => send(res, 200, await host.list()))

  // A person's file: answered through sendUserFile (serve-user-file.mjs, a copy compared by test), whose type comes from the first bytes and never from the
  // name: a picture or a sound inline, anything else a download, always `nosniff` and a document shut by its CSP. The page reads a note's text with fetch.
  route('/file', 'GET', async (req, res) => {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams
    const r = await host.file(q.get('path'))
    if (!r.ok) return send(res, r.status, { ok: false, error: r.code })
    return sendUserFile(res, await readFile(r.real))
  })

  route('/favorite', 'POST', async (req, res) => {
    const chunks = []
    let size = 0
    for await (const c of req) { size += c.length; if (size > 4096) return send(res, 413, { ok: false, error: 'too-large' }); chunks.push(c) }
    let body
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (e) { return send(res, 400, { ok: false, error: 'bad-body' }) }
    if (body === null || typeof body !== 'object') return send(res, 400, { ok: false, error: 'bad-body' })
    const r = await host.favorite(body.path, body.on === true)
    return r.ok ? send(res, 200, r) : send(res, r.status, { ok: false, error: r.code })
  })

  // A file the person sends to Kaby from the page: the bytes are the body, the name is in `x-file-name` (percent-encoded). It lands in the « Inbox » folder, never over another file.
  route('/upload', 'POST', async (req, res) => {
    let name = ''
    try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')) } catch (e) { return send(res, 400, { ok: false, error: 'bad-name' }) }
    const chunks = []
    let size = 0
    for await (const c of req) { size += c.length; if (size > MAX_FILE) return send(res, 413, { ok: false, error: 'too-large' }); chunks.push(c) }
    const r = await host.upload(name, Buffer.concat(chunks))
    return r.ok ? send(res, 200, r) : send(res, r.status, { ok: false, error: r.code })
  })
}
