// The web layer of the Documents page. Every route, the reads included, takes the Host fence and DSH's signed session cookie on a same-origin request
// (`writeGuard`, the terminal's own code): these are the person's own files, and DSH before 0.2.3 serves plugin routes before its own login.
// The person's changes (add, make a folder, move, rename, trash, restore, empty the trash, order) all go through the same guard and name a path relative to the folder; none of them can write
// outside it or over another file (docs-host.mjs). A file goes out through sendUserFile: inline only for a picture or a sound its first bytes name, a download otherwise, never a document of this origin.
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

export function mountRoutes (webServer, host, { log = () => {}, link = null } = {}) {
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

  /** A small JSON body (4 KB, 32 KB for an order), or null after the answer was sent. */
  const jsonBody = async (req, res, max = 4096) => {
    const chunks = []
    let size = 0
    for await (const c of req) { size += c.length; if (size > max) { send(res, 413, { ok: false, error: 'too-large' }); return null }; chunks.push(c) }
    let body
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (e) { send(res, 400, { ok: false, error: 'bad-body' }); return null }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) { send(res, 400, { ok: false, error: 'bad-body' }); return null }
    return body
  }
  const answer = (res, r) => (r.ok ? send(res, 200, r) : send(res, r.status, { ok: false, error: r.code }))
  // A change of the files: the Knowledge Base index (when the person linked it) is brought up to date a few seconds later.
  const changed = (r) => { if (r && r.ok && link !== null) link.touch(); return r }
  const post = (suffix, run, max) => route(suffix, 'POST', async (req, res) => { const body = await jsonBody(req, res, max); if (body !== null) return answer(res, changed(await run(body))) })

  post('/favorite', (b) => host.favorite(b.path, b.on === true))
  post('/mkdir', (b) => host.mkdir(typeof b.parent === 'string' ? b.parent : '', b.name))
  post('/move', (b) => host.move(b.path, typeof b.to === 'string' ? b.to : ''))
  post('/rename', (b) => host.rename(b.path, b.name))
  post('/trash', (b) => host.trash(b.path))
  post('/restore', (b) => host.restore(b.id))
  post('/empty-trash', () => host.emptyTrash())
  post('/order', (b) => host.setOrder(typeof b.parent === 'string' ? b.parent : '', b.names), 32768)
  route('/trash-list', 'GET', async (req, res) => answer(res, await host.trashList()))
  route('/search', 'GET', async (req, res) => {
    const q = new URL(req.url, 'http://127.0.0.1').searchParams.get('q')
    const r = await host.search(q)
    // With the Knowledge Base linked, the passages it finds inside PDF and Word files are added (the page's own search reads plain text only).
    if (r.ok && link !== null && Array.isArray(r.hits)) {
      const seen = new Set(r.hits.map((h) => h.path))
      for (const d of link.deep(q)) if (!seen.has(d.path) && r.hits.length < 60) { seen.add(d.path); r.hits.push(d) }
    }
    return answer(res, r)
  })

  // The switch « Kaby can search inside my documents »: only offered when the Knowledge Base plugin is on, and only linked on the person's request.
  route('/index-state', 'GET', async (req, res) => send(res, 200, link === null ? { ok: true, available: false, linked: false } : link.state()))
  post('/index', (b) => (link === null ? { ok: false, status: 409, code: 'knowledge-off' } : link.set(b.on === true)))

  // A file the person adds from the page: the bytes are the body, the name is in `x-file-name` and the folder in `x-folder` (both percent-encoded; no folder means « Inbox »). Never over another file.
  route('/upload', 'POST', async (req, res) => {
    let name = ''
    try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')) } catch (e) { return send(res, 400, { ok: false, error: 'bad-name' }) }
    const chunks = []
    let size = 0
    for await (const c of req) { size += c.length; if (size > MAX_FILE) return send(res, 413, { ok: false, error: 'too-large' }); chunks.push(c) }
    let folder
    try { folder = req.headers['x-folder'] === undefined ? undefined : decodeURIComponent(String(req.headers['x-folder'])) } catch (e) { return send(res, 400, { ok: false, error: 'bad-path' }) }
    const r = changed(await host.upload(name, Buffer.concat(chunks), folder))
    return r.ok ? send(res, 200, r) : send(res, r.status, { ok: false, error: r.code })
  })
}
