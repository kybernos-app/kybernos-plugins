// kybernos-documents: the disk half on a temporary folder, the routes behind a real HTTP server, and the page's pure helpers.
//   node packages/kybernos-documents/test-documents.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { createDocsHost, partsOf, kindOf, MAX_DEPTH } from './docs-host.mjs'
import { mountRoutes } from './routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

let n = 0
const it = async (name, fn) => { await fn(); n++; console.log('  ✓ ' + name) }

const home = mkdtempSync(join(tmpdir(), 'kb-docs-'))
const root = join(home, 'kybernos', 'kyby', 'knowledge')
const outside = join(home, 'secret.txt')
writeFileSync(outside, 'not yours')
const host = createDocsHost({ fs: fsp, home })

await it('an absent folder is an empty list, not an error', async () => {
  const r = await host.list()
  assert.deepEqual({ ok: r.ok, exists: r.exists, n: r.files.length }, { ok: true, exists: false, n: 0 })
})

mkdirSync(join(root, 'Maison', 'Travaux'), { recursive: true })
mkdirSync(join(root, '.cache'), { recursive: true })
writeFileSync(join(root, 'Maison', 'Travaux', 'devis.pdf'), '%PDF-1.4')
writeFileSync(join(root, 'Maison', 'photo.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]))
writeFileSync(join(root, 'notes.md'), '# Notes\nhello')
writeFileSync(join(root, '.env'), 'KEY=1')
writeFileSync(join(root, 'server.key'), 'x')
writeFileSync(join(root, '.cache', 'x.txt'), 'x')
symlinkSync(outside, join(root, 'link.txt'))
let deep = root
for (let i = 0; i < MAX_DEPTH + 1; i++) { deep = join(deep, 'd' + i); mkdirSync(deep) }

await it('lists folders and files, skips hidden, secret and linked entries, stops at the depth bound', async () => {
  const r = await host.list()
  assert.equal(r.exists, true)
  assert.deepEqual(r.files.map((f) => f.path).sort(), ['Maison/Travaux/devis.pdf', 'Maison/photo.jpg', 'notes.md'])
  assert.ok(r.folders.some((f) => f.path === 'Maison/Travaux' && f.parent === 'Maison'))
  assert.ok(!r.folders.some((f) => f.name === '.cache'))
  assert.equal(r.truncated, true)
  assert.ok(r.folders.some((f) => f.path === 'd0/d1/d2/d3') && !r.folders.some((f) => f.path === 'd0/d1/d2/d3/d4'), 'four levels of folders are listed, as kaby_knowledge reads them')
  assert.equal(r.files.find((f) => f.path === 'Maison/photo.jpg').kind, 'image')
})

await it('refuses every path that is not a plain relative path inside the folder', async () => {
  for (const bad of ['', '/etc/passwd', '../secret.txt', 'Maison/../../secret.txt', 'a\\b', '.env', 'server.key', 'Maison//photo.jpg', 'x\u0000y', 'link.txt']) {
    const r = await host.file(bad)
    assert.equal(r.ok, false, bad)
  }
  assert.equal(partsOf('Maison/photo.jpg').length, 2)
  assert.equal(kindOf('A.PNG'), 'image')
  assert.equal(kindOf('x.zip'), 'other')
})

await it('favourites: only a file that is there is added, taking one out always works, the list survives', async () => {
  assert.equal((await host.favorite('nope.md', true)).ok, false)
  assert.deepEqual((await host.favorite('notes.md', true)).favorites, ['notes.md'])
  assert.equal((await host.list()).files.find((f) => f.path === 'notes.md').favorite, true)
  assert.deepEqual((await host.favorite('notes.md', false)).favorites, [])
  assert.deepEqual((await host.favorite('gone.md', false)).favorites, [])
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'kybernos', 'documents', 'favorites.json'), 'utf8')), [])
})

// ── routes ──────────────────────────────────────────────────────────────────────
sessionSource.secret = () => SESSION_SECRET
const routes = new Map()
mountRoutes({ register: (r) => { routes.set(r.path, r.handler); return () => {} } }, host)
const server = createServer((req, res) => {
  const handler = routes.get(new URL(req.url, 'http://127.0.0.1').pathname)
  if (handler === undefined) { res.writeHead(404); res.end('{}'); return }
  Promise.resolve(handler(req, res)).catch(() => { try { res.writeHead(500); res.end('{}') } catch (e) { /* closed */ } })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + server.address().port
const authority = new URL(base).host
const signed = { origin: base, cookie: sessionCookie(authority) }

await it('every route, the reads included, needs the signed session on a same-origin request', async () => {
  for (const path of ['/kybernos-documents/list', '/kybernos-documents/file?path=notes.md']) {
    assert.equal((await fetch(base + path)).status, 401, path + ' with no origin and no cookie')
    assert.equal((await fetch(base + path, { headers: { origin: base } })).status, 401, path + ' with no cookie')
    assert.equal((await fetch(base + path, { headers: { origin: base, cookie: sessionCookie(authority, { secret: OTHER_SECRET }) } })).status, 401, path + ' forged')
    assert.equal((await fetch(base + path, { headers: { origin: 'http://evil.example', cookie: sessionCookie(authority) } })).status, 403, path + ' foreign origin')
  }
  const r = await fetch(base + '/kybernos-documents/favorite', { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: '{"path":"notes.md","on":true}' })
  assert.equal(r.status, 401)
})

await it('serves a file through the shared helper: a picture inline, text and anything else a download, never a document', async () => {
  const pic = await fetch(base + '/kybernos-documents/file?path=' + encodeURIComponent('Maison/photo.jpg'), { headers: signed })
  assert.equal(pic.status, 200)
  assert.equal(pic.headers.get('content-type'), 'image/jpeg')
  assert.equal(pic.headers.get('content-disposition'), null)
  assert.equal(pic.headers.get('x-content-type-options'), 'nosniff')
  assert.match(pic.headers.get('content-security-policy'), /sandbox/)
  await pic.arrayBuffer()
  const text = await fetch(base + '/kybernos-documents/file?path=notes.md', { headers: signed })
  assert.equal(await text.text(), '# Notes\nhello')
  assert.equal(text.headers.get('content-type'), 'application/octet-stream')
  assert.equal(text.headers.get('content-disposition'), 'attachment')
  const out = await fetch(base + '/kybernos-documents/file?path=' + encodeURIComponent('../secret.txt'), { headers: signed })
  assert.equal(out.status, 404)
  await out.arrayBuffer()
})

await it('a star from the page is kept', async () => {
  const r = await fetch(base + '/kybernos-documents/favorite', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, signed), body: JSON.stringify({ path: 'Maison/photo.jpg', on: true }) })
  assert.equal(r.status, 200)
  assert.deepEqual((await r.json()).favorites, ['Maison/photo.jpg'])
  const big = await fetch(base + '/kybernos-documents/favorite', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, signed), body: 'x'.repeat(5000) })
  assert.equal(big.status, 413)
})

await it('a file sent from the page lands in « Inbox », never over another file, and the route is guarded like the others', async () => {
  const up = (name, body) => fetch(base + '/kybernos-documents/upload', { method: 'POST', headers: Object.assign({ 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name) }, signed), body })
  const noSession = await fetch(base + '/kybernos-documents/upload', { method: 'POST', headers: { origin: base, 'x-file-name': 'a.pdf' }, body: 'x' })
  assert.equal(noSession.status, 401)
  const first = await up('Devis été.pdf', 'pdf one')
  assert.equal(first.status, 200)
  assert.deepEqual(await first.json(), { ok: true, path: 'Inbox/Devis été.pdf', folder: 'Inbox' })
  const second = await up('Devis été.pdf', 'pdf two')
  assert.equal((await second.json()).path, 'Inbox/Devis été (2).pdf')
  assert.equal(readFileSync(join(root, 'Inbox', 'Devis été.pdf'), 'utf8'), 'pdf one')
  const listed = await host.list()
  assert.ok(listed.files.some((f) => f.path === 'Inbox/Devis été (2).pdf') && listed.folders.some((f) => f.path === 'Inbox'))
  for (const [name, code] of [['.env', 400], ['server.key', 400], ['run.sh', 415], ['', 400], ['..', 400]]) {
    const r = await up(name, 'x')
    assert.equal(r.status, code, name)
    await r.arrayBuffer()
  }
  assert.equal((await up('a/../b.txt', 'x').then((r) => r.json())).path, 'Inbox/a-..-b.txt')
  assert.equal((await up('empty.txt', '')).status, 400)
  assert.equal(host.root !== undefined && existsSync(join(root, 'Inbox')), true)
})

await it('a link in the way of « Inbox » is never written through', async () => {
  const other = join(home, 'elsewhere')
  mkdirSync(other)
  const h2 = createDocsHost({ fs: fsp, home: join(home, 'home2') })
  mkdirSync(h2.root, { recursive: true })
  symlinkSync(other, join(h2.root, 'Inbox'))
  const r = await h2.upload('a.pdf', Buffer.from('x'))
  assert.equal(r.ok, false)
  assert.equal(readdirSync(other).length, 0)
})
server.close()

// ── the page's pure helpers ─────────────────────────────────────────────────────────
await it('the client loads as a module and its helpers shape the tree and search', async () => {
  let plugin = null
  const sandbox = { window: { __ModuleLoader__: { load: (m) => { plugin = m.factory(() => ({})) } } }, console, setTimeout, clearTimeout, URL, encodeURIComponent, localStorage: { getItem: () => null, setItem: () => {} } }
  vm.runInNewContext(readFileSync(new URL('./client.js', import.meta.url), 'utf8'), sandbox)
  const t = plugin.__test
  assert.equal(t.ROW_ID, 'kaby-docs')
  const s = t.shape({ folders: [{ path: 'A', name: 'A', parent: '' }, { path: 'A/B', name: 'B', parent: 'A' }], files: [{ path: 'A/B/x.md', name: 'x.md', parent: 'A/B' }, { path: 'y.jpg', name: 'y.jpg', parent: '', favorite: true }] })
  assert.equal(s.count.A, 1)
  assert.equal(s.count['A/B'], 1)
  assert.deepEqual(s.kids('').map((f) => f.path), ['A'])
  assert.deepEqual(s.favorites().map((f) => f.path), ['y.jpg'])
  assert.equal(t.matches('Facture Électricité.pdf', 'electricite fact'), true)
  assert.equal(t.matches('notes.md', 'devis'), false)
  assert.equal(t.fileUrl('A/é b.md'), '/kybernos-documents/file?path=A%2F%C3%A9%20b.md')
  assert.equal(t.sizeText(2048), '2 KB')
  assert.equal(t.sizeText(300), '300 B')
  assert.equal(t.sizeText(3 * 1048576), '3.0 MB')
})

console.log(`kybernos-documents: ${n} checks passed`)
