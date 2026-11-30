// The view route the sandboxed editors read through, tested over a real HTTP listener plus the pre-auth seam.
//
// Why this file exists: from DSH 0.2.3 the engine answers 403 to a request a browser marks `Sec-Fetch-Site: cross-site`, and a
// frame sandboxed without `allow-same-origin` sends every sub-resource that way. The editor's page still loaded (200) while its
// style sheet and scripts were refused, so the pane showed a blank sheet on « Opening… ». The fix serves `<ROUTE>/v/…` from
// DSH's `webserver/request` seam, which runs before `authorize`; this test holds both halves: the route, and the seam that
// preempts it.
//
//   node packages/kybernos-office/test-view-route.mjs
import { createServer } from 'node:http'
import { request } from 'node:http'
import { ROUTE, serveView } from './routes.mjs'
import { mountViewSeam } from './index.js'

let failed = 0
const check = (label, ok, detail) => {
  console.log((ok ? '  ok   ' : '  FAIL ') + label + (ok || detail === undefined ? '' : '  -- ' + detail))
  if (!ok) failed += 1
}
// `fetch` is no use here: it refuses to set `Host` (the fence is what we test). A raw `http.request` sends exactly what we write.
const call = (port, path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }))
  })
  req.on('error', reject)
  req.end()
})

// A host that answers one token: `tok` owns `/md/index.html` (the editor's page) and its bytes, any other token is unknown.
const host = {
  async serve (token, rel) {
    if (token !== 'tok') return { ok: false, status: 404, code: 'unknown-token' }
    if (rel === 'md/index.html') return { ok: true, type: 'text/html; charset=utf-8', body: Buffer.from('<!doctype html><p>editor</p>') }
    if (rel === 'md/app.css') return { ok: true, type: 'text/css; charset=utf-8', body: Buffer.from('body{color:red}') }
    return { ok: false, status: 404, code: 'not-found' }
  },
  async bytes (token) {
    if (token !== 'tok') return { ok: false, status: 404, code: 'unknown-token' }
    return { ok: true, bytes: Buffer.from('# the file'), hash: 'abc123' }
  },
  async status () { return { editors: { md: { installed: true } } } }
}

// ── the route itself, over a listener ──────────────────────────────────────────
{
  const server = createServer((req, res) => { serveView(host, () => {})(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const get = async (path, headers = {}) => {
    const r = await call(port, path, { headers })
    return { status: r.status, csp: String(r.headers['content-security-policy'] || ''), type: String(r.headers['content-type'] || ''), text: r.text, hash: String(r.headers['x-office-hash'] || '') }
  }
  try {
    const page = await get(`${ROUTE}/v/tok/md/index.html`, { 'Sec-Fetch-Site': 'cross-site' })
    check('a cross-site request with the token gets the editor page', page.status === 200 && page.text.includes('editor'), `${page.status} ${page.text.slice(0, 40)}`)
    check('the answer still carries the sandbox CSP', page.csp.includes("sandbox allow-scripts"), page.csp.slice(0, 60))
    const css = await get(`${ROUTE}/v/tok/md/app.css`, { 'Sec-Fetch-Site': 'cross-site' })
    check('a cross-site style sheet is served, not refused', css.status === 200 && css.type.startsWith('text/css'), `${css.status} ${css.type}`)
    const file = await get(`${ROUTE}/v/tok/__file`, { 'Sec-Fetch-Site': 'cross-site' })
    check('the file bytes come back with their hash', file.status === 200 && file.text === '# the file' && file.hash === 'abc123', `${file.status} ${file.hash}`)
    const noToken = await get(`${ROUTE}/v/nope/md/index.html`, { 'Sec-Fetch-Site': 'cross-site' })
    check('an unknown token is refused, never the disk', noToken.status === 404, String(noToken.status))
    const foreign = await get(`${ROUTE}/v/tok/md/index.html`, { Host: 'evil.example', 'Sec-Fetch-Site': 'cross-site' })
    check('a foreign Host is refused', foreign.status === 403, String(foreign.status))
    const post = await call(port, `${ROUTE}/v/tok/md/index.html`, { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })
    check('only GET and HEAD are answered', post.status === 405, String(post.status))
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

// ── the pre-auth seam: it answers `/v` and leaves every other path alone ───────
{
  const listeners = new Map()
  let disposed = 0
  const ctx = {
    on (name, fn) { listeners.set(name, fn); return () => { listeners.delete(name); disposed += 1 } },
    effect (fn) { const off = fn(); return off }
  }
  let logged = ''
  mountViewSeam(ctx, host, () => { logged += 'x' })
  const seam = listeners.get('webserver/request')
  check('the seam is mounted on webserver/request', typeof seam === 'function', String(typeof seam))
  check('mounting it needs no DSH service', true)

  const call = async (url, method = 'GET') => {
    let nexted = 0
    const out = { status: 0, csp: '', body: '' }
    const res = {
      headersSent: false,
      writeHead (code, headers) { out.status = code; out.csp = String((headers && headers['Content-Security-Policy']) || ''); this.headersSent = true },
      end (chunk) { if (chunk !== undefined) out.body = Buffer.isBuffer(chunk) ? chunk.toString() : String(chunk) },
      once () {},
      off () {}
    }
    const req = { url, method, headers: { host: '127.0.0.1:3080', 'sec-fetch-site': 'cross-site' }, socket: { localPort: 3080, destroyed: false } }
    await seam(req, res, async () => { nexted += 1 })
    return { ...out, nexted }
  }

  const page = await call(`${ROUTE}/v/tok/md/index.html`)
  check('the seam answers the editor page before any authorization', page.status === 200 && page.body.includes('editor'), `${page.status} next=${page.nexted}`)
  check('the seam never hands the editor page back to the engine', page.nexted === 0, String(page.nexted))
  check('the seam keeps the sandbox CSP', page.csp.includes('sandbox allow-scripts'), page.csp.slice(0, 40))
  const other = await call('/kybernos-office/status')
  check('any other path goes on to the engine', other.nexted === 1 && other.status === 0, `next=${other.nexted} status=${other.status}`)
  const root = await call(ROUTE + '/v')
  check('the bare prefix is the seam\'s too', root.nexted === 0, String(root.nexted))
}

process.exit(failed === 0 ? 0 : 1)
