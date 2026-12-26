// The routes of the dedicated browser on the Vault page (/kybernos-vault/browser/*), over a FAKE browser host: the same fences as every route of the page (Host, Origin + DSH's
// signed session, the phone link, JSON only), what the page may see (never an address, a token, a path or a value), what needs a confirmation, and what a failure looks like.
//   node packages/kybernos-vault/test-browser-routes.mjs
import { Readable } from 'node:stream'
import { createVaultRoutes } from './vault-routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { AUTHORITY, SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'

sessionSource.secret = () => SESSION_SECRET
let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 300))); if (!cond) failed += 1 }

async function request (routes, path, { method = 'GET', body, headers, contentType = 'application/json' } = {}) {
  const route = routes[path]
  if (route === undefined) throw new Error('no such route ' + path)
  const text = body === undefined ? '' : JSON.stringify(body)
  const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
  Object.assign(req, { method, url: path, headers: { host: AUTHORITY, ...(method === 'POST' ? { 'content-type': contentType } : {}), ...(headers ?? browserHeaders()) }, socket: { localPort: 3080 } })
  let status = 0
  let out = ''
  await route.handle(req, { writeHead (s) { status = s }, end (t) { out = t } })
  let json = null
  try { json = JSON.parse(out) } catch (e) { /* not JSON */ }
  return { status, json, text: out }
}
const GET = (r, p, o) => request(r, p, { method: 'GET', ...o })
const POST = (r, p, b, o) => request(r, p, { method: 'POST', body: b ?? {}, ...o })

const calls = []
let fail = null
const browser = {
  async status () { calls.push('status'); return { ok: true, browser: { state: 'running', headed: false, chrome: { found: true, path: '/Applications/Google Chrome.app/x' }, restarts: 0, profile: true, relay: { connected: true, held: false, url: 'ws://127.0.0.1:1/TOKENTOKENTOKEN' }, ownerWindow: false }, browserUse: { ok: true, installed: true, mounted: true, attached: true, disabled: false, endpoint: 'ws://127.0.0.1:1/TOKENTOKENTOKEN' } } },
  async connect () { calls.push('connect'); if (fail) throw fail; return { ok: true, browserUse: 'on', changed: true } },
  async disconnect () { calls.push('disconnect'); return { ok: true, browserUse: 'off' } },
  async forget () { calls.push('forget'); return { ok: true, forgotten: true } },
  async hide () { calls.push('hide'); return { hidden: true } },
  async ownerOpen (p) { calls.push(['ownerOpen', p]); if (fail) throw fail; return { opened: true, origin: new URL(p.url).origin } },
  async ownerSave (p) { calls.push(['ownerSave', p]); return p.name === 'dup' ? { saved: false, duplicate: true } : { saved: true, entry: { id: 'x1', name: p.name, origins: ['https://shop.example.com'], secret: { password: 'LEAK' } } } },
  async ownerDone () { calls.push('ownerDone'); return { done: true } },
  async view (name, p) { calls.push(['view', name, p]); if (fail) throw fail; return { list: { state: 'running', pages: [] }, open: { id: 'v1-abc', own: true }, frame: { seq: 3, data: 'AAAA' }, act: { copied: 'x' }, close: { closed: true } }[name] }
}
const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({ call: async () => ({}) }), browser } })
const isRead = (p) => /\/(status|view\/list|view\/frame)$/.test(p)
const PATHS = ['status', 'connect', 'disconnect', 'forget', 'hide', 'owner-open', 'owner-save', 'owner-done', 'view/list', 'view/open', 'view/frame', 'view/act', 'view/close'].map((n) => '/kybernos-vault/browser/' + n)

console.log('the routes are there and fenced like the others')
ok('every browser route exists', PATHS.every((p) => routes[p] !== undefined))
{
  const before = calls.length
  const bodies = { '/kybernos-vault/browser/owner-open': { url: 'https://shop.example.com/login' }, '/kybernos-vault/browser/owner-save': { name: 'Shop' }, '/kybernos-vault/browser/forget': { confirm: true } }
  for (const p of PATHS) {
    const method = isRead(p) ? 'GET' : 'POST'
    const a = await request(routes, p, { method, body: bodies[p] ?? {}, headers: {} })
    const b = await request(routes, p, { method, body: bodies[p] ?? {}, headers: { origin: 'http://evil.example', cookie: browserHeaders().cookie } })
    const c = await request(routes, p, { method, body: bodies[p] ?? {}, headers: { origin: 'http://' + AUTHORITY } })
    ok(p.slice(24) + ': no header → 403, a foreign Origin → 403, no cookie → 401', (method === 'GET' ? a.status === 401 : a.status === 403) && b.status === 403 && c.status === 401, [a.status, b.status, c.status])
  }
  const phone = { ...browserHeaders(), 'x-kybernos-tunnel': '1' }
  for (const p of PATHS.filter((x) => !isRead(x))) {
    const r = await POST(routes, p, bodies[p] ?? {}, { headers: phone })
    ok(p.slice(24) + ': through the phone link → refused_on_phone', r.status === 403 && r.json.error === 'refused_on_phone')
  }
  ok('every refusal left the browser alone', calls.length === before)
  ok('the wrong method is 405', (await POST(routes, '/kybernos-vault/browser/status', {})).status === 405 && (await GET(routes, '/kybernos-vault/browser/connect')).status === 405)
}

console.log('the live view')
{
  const base = '/kybernos-vault/browser/view/'
  const opened = await POST(routes, base + 'open', { url: 'https://a.example/', width: 800, height: 600, scale: 2, headed: true })
  ok('open: only what a view takes is passed on', opened.json.id === 'v1-abc' && JSON.stringify(calls.at(-1)) === JSON.stringify(['view', 'open', { url: 'https://a.example/', width: 800, height: 600, scale: 2 }]), calls.at(-1))
  const req = { method: 'GET', url: base + 'frame?id=v1-abc&after=2&wait=500', headers: { host: AUTHORITY, ...browserHeaders() }, socket: { localPort: 3080 } }
  let out = ''
  await routes[base + 'frame'].handle(req, { writeHead () {}, end (t) { out = t } })
  ok('frame: the picture, after the one the page has', JSON.parse(out).data === 'AAAA' && calls.at(-1)[2].after === 2 && calls.at(-1)[2].waitMs === 500, out)
  ok('an id that is not one is refused before the browser is asked', (await POST(routes, base + 'act', { id: '../x', acts: [] })).status === 400 && (await POST(routes, base + 'open', { targetId: 'a b' })).status === 400)
  fail = Object.assign(new Error('This page is no longer open.'), { code: 'view_gone' })
  const gone = await POST(routes, base + 'act', { id: 'v1-abc', acts: [{ do: 'copy' }] })
  fail = null
  ok('a page that left says so', gone.status === 410 && gone.json.error === 'view_gone')
}

console.log('status: what the page may see')
{
  const r = await GET(routes, '/kybernos-vault/browser/status')
  ok('state, mode, whether Chrome is found, whether Browser Use is on', r.status === 200 && r.json.browser.state === 'running' && r.json.browser.chromeFound === true && r.json.browserUse.on === true && r.json.browserUse.installed === true, r.json)
  ok('no address, no token, no path of the program', !/ws:\/\/|TOKEN|Applications/.test(r.text), r.text)
}

console.log('the buttons')
{
  calls.length = 0
  ok('connect switches the assistant\'s use on', (await POST(routes, '/kybernos-vault/browser/connect')).json.browserUse === 'on' && calls.includes('connect'))
  ok('disconnect switches it off', (await POST(routes, '/kybernos-vault/browser/disconnect')).json.browserUse === 'off')
  const noConfirm = await POST(routes, '/kybernos-vault/browser/forget', {})
  ok('forgetting the sessions needs the owner\'s confirmation', noConfirm.status === 400 && noConfirm.json.error === 'confirm_required' && !calls.includes('forget'))
  ok('with it, the sessions are forgotten', (await POST(routes, '/kybernos-vault/browser/forget', { confirm: true })).json.forgotten === true && calls.includes('forget'))
  ok('hide minimises', (await POST(routes, '/kybernos-vault/browser/hide')).json.hidden === true)
}

console.log('signing in by hand')
{
  calls.length = 0
  const open = await POST(routes, '/kybernos-vault/browser/owner-open', { url: 'https://shop.example.com/login' })
  ok('opens a window on a public address', open.json.opened === true && open.json.origin === 'https://shop.example.com' && calls[0][1].url === 'https://shop.example.com/login')
  for (const bad of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.example.com', 'https://user:pw@x.example.com/', 12, undefined]) {
    const r = await POST(routes, '/kybernos-vault/browser/owner-open', bad === undefined ? {} : { url: bad })
    ok('refused before the browser is asked: ' + JSON.stringify(bad), r.status === 400 && r.json.error === 'bad_url' && r.json.field === 'url', r.json)
  }
  const n = calls.length
  const save = await POST(routes, '/kybernos-vault/browser/owner-save', { name: 'Shop' })
  ok('saves what was typed under a name, and answers the entry\'s id, name and sites only', save.json.saved === true && save.json.entry.id === 'x1' && Object.keys(save.json.entry).sort().join() === 'id,name,origins' && !/LEAK/.test(save.text))
  ok('a duplicate is said, not hidden', (await POST(routes, '/kybernos-vault/browser/owner-save', { name: 'dup' })).json.duplicate === true)
  const noName = await POST(routes, '/kybernos-vault/browser/owner-save', {})
  ok('a name is required', noName.status === 400 && noName.json.error === 'bad_name' && calls.length === n + 2)
  ok('done releases the assistant', (await POST(routes, '/kybernos-vault/browser/owner-done')).json.done === true && calls.includes('ownerDone'))
}

console.log('failures read as sentences')
{
  fail = Object.assign(new Error('No Chrome was found on this computer. Install Google Chrome, then try again.'), { code: 'no_chrome' })
  const r = await POST(routes, '/kybernos-vault/browser/connect')
  ok('no Chrome: 503 with the reason and its code', r.status === 503 && r.json.error === 'no_chrome' && /Install Google Chrome/.test(r.json.message), r.json)
  fail = Object.assign(new Error('The browser\'s folder is in use by another Chrome.'), { code: 'profile_in_use' })
  const p = await POST(routes, '/kybernos-vault/browser/owner-open', { url: 'https://shop.example.com/' })
  ok('profile in use: 409', p.status === 409 && p.json.error === 'profile_in_use')
  fail = Object.assign(new Error('boom: /srv/someone/secret/path'), { code: 'weird' })
  const w = await POST(routes, '/kybernos-vault/browser/connect')
  ok('an unknown failure is a generic sentence (no path leaks), never repeated', w.status === 500 && w.json.error === 'error' && !/someone/.test(w.text))
  fail = null
  const none = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => ({}) } })
  const g = await GET(none, '/kybernos-vault/browser/status')
  ok('a seam with no browser answers hands_unavailable (503), the rest of the page is unaffected', g.status === 503 && g.json.error === 'hands_unavailable')
}

console.log('')
if (failed > 0) { console.log(failed + ' check(s) failed'); process.exit(1) }
console.log('all green')
