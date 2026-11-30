// The maquette editor's view route, tested over a real HTTP listener plus the pre-auth seam.
//
// Why this file exists: from DSH 0.2.3 the engine answers 403 to a request a browser marks `Sec-Fetch-Site: cross-site`, and a
// frame sandboxed without `allow-same-origin` sends every sub-resource that way. The maquette's page loaded while its files were
// refused, so the editor stayed empty. The fix serves `<ROUTE>/v/…` from DSH's `webserver/request` seam, which runs before
// `authorize`; this test holds both halves.
//
//   node packages/kybernos-maquettes/test-view-route.mjs
import { createServer, request } from 'node:http'
import { ROUTE, serveView } from './routes.mjs'
import { mountViewSeam } from './index.js'

let failed = 0
const check = (label, ok, detail) => {
  console.log((ok ? '  ok   ' : '  FAIL ') + label + (ok || detail === undefined ? '' : '  -- ' + detail))
  if (!ok) failed += 1
}

// A host that answers one token: it owns a maquette page and the frame's editor script.
const host = {
  who (token) { return token === 'tok' ? { id: 'm1' } : null },
  async serve (token, rel) {
    if (token !== 'tok') return { ok: false, status: 404, code: 'unknown-token' }
    if (rel === '' || rel === 'index.html') return { ok: true, type: 'text/html; charset=utf-8', body: Buffer.from('<!doctype html><p>maquette</p>') }
    if (rel === 'assets/app.css') return { ok: true, type: 'text/css; charset=utf-8', body: Buffer.from('body{margin:0}') }
    return { ok: false, status: 404, code: 'not-found' }
  }
}
const EDITOR_JS = 'document.documentElement.dataset.kb = "1"'
const editorScript = () => EDITOR_JS

// `fetch` refuses to set `Host`, and the Host fence is exactly what we test: a raw `http.request` sends what we write.
const call = (port, path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }))
  })
  req.on('error', reject)
  req.end()
})

// ── the route itself, over a listener ──────────────────────────────────────────
{
  const server = createServer((req, res) => { serveView(host, editorScript, () => {})(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const get = async (path, headers = {}) => {
    const r = await call(port, path, { headers })
    return { status: r.status, csp: String(r.headers['content-security-policy'] || ''), type: String(r.headers['content-type'] || ''), text: r.text }
  }
  try {
    const page = await get(`${ROUTE}/v/tok/index.html`, { 'Sec-Fetch-Site': 'cross-site' })
    check('a cross-site request with the token gets the maquette page', page.status === 200 && page.text.includes('maquette'), `${page.status} ${page.text.slice(0, 40)}`)
    check('the answer still carries the sandbox CSP', page.csp.includes('sandbox'), page.csp.slice(0, 60))
    const css = await get(`${ROUTE}/v/tok/assets/app.css`, { 'Sec-Fetch-Site': 'cross-site' })
    check('a cross-site style sheet is served, not refused', css.status === 200 && css.type.startsWith('text/css'), `${css.status} ${css.type}`)
    const editor = await get(`${ROUTE}/v/tok/__ky/edit.js`, { 'Sec-Fetch-Site': 'cross-site' })
    check('the frame\'s own editor script is served', editor.status === 200 && editor.text === EDITOR_JS && editor.type.startsWith('text/javascript'), `${editor.status} ${editor.type}`)
    const noToken = await get(`${ROUTE}/v/nope/index.html`, { 'Sec-Fetch-Site': 'cross-site' })
    check('an unknown token is refused, never the disk', noToken.status === 404, String(noToken.status))
    const noEditor = await get(`${ROUTE}/v/nope/__ky/edit.js`, { 'Sec-Fetch-Site': 'cross-site' })
    check('the editor script needs a live token too', noEditor.status === 404, String(noEditor.status))
    const foreign = await get(`${ROUTE}/v/tok/index.html`, { Host: 'evil.example', 'Sec-Fetch-Site': 'cross-site' })
    check('a foreign Host is refused', foreign.status === 403, String(foreign.status))
    const post = await call(port, `${ROUTE}/v/tok/index.html`, { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' } })
    check('only GET and HEAD are answered', post.status === 405, String(post.status))
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
}

// ── the pre-auth seam: it answers `/v` and leaves every other path alone ───────
{
  const listeners = new Map()
  const ctx = {
    on (name, fn) { listeners.set(name, fn); return () => { listeners.delete(name) } },
    effect (fn) { return fn() }
  }
  const mounted = mountViewSeam(ctx, host, editorScript)
  const seam = listeners.get('webserver/request')
  check('the seam is mounted on webserver/request', mounted === true && typeof seam === 'function', String(typeof seam))

  const call2 = async (url, method = 'GET') => {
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

  const page = await call2(`${ROUTE}/v/tok/index.html`)
  check('the seam answers the maquette page before any authorization', page.status === 200 && page.body.includes('maquette'), `${page.status} next=${page.nexted}`)
  check('the seam never hands it back to the engine', page.nexted === 0, String(page.nexted))
  check('the seam keeps the sandbox CSP', page.csp.includes('sandbox'), page.csp.slice(0, 40))
  const other = await call2(ROUTE + '/status')
  check('any other path goes on to the engine', other.nexted === 1 && other.status === 0, `next=${other.nexted} status=${other.status}`)
  const bare = await call2(ROUTE + '/v')
  check('the bare prefix is the seam\'s too', bare.nexted === 0, String(bare.nexted))
  const offPath = await call2(ROUTE + '/vault')
  check('a longer word that only starts the same is not ours', offPath.nexted === 1, String(offPath.nexted))
}

// ── a context that has no seam: logged, never thrown ──────────────────────────
{
  const quiet = []
  const log = console.log
  console.log = (...a) => quiet.push(a.join(' '))
  let a = false
  let b = false
  try {
    a = mountViewSeam(undefined, host, editorScript)
    b = mountViewSeam({}, host, editorScript)
  } finally { console.log = log }
  check('a context without `on` mounts nothing and throws nothing', a === false && b === false)
}

process.exit(failed === 0 ? 0 : 1)
