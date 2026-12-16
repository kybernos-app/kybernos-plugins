// kybernos-documents: the disk half on a temporary folder, the routes behind a real HTTP server, and the page's pure helpers.
//   node packages/kybernos-documents/test-documents.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'
import { createDocsHost, partsOf, kindOf, cleanName, READABLE, MAX_DEPTH } from './docs-host.mjs'
import { KINDS as KABY_READS } from '../kybernos-cloud/kyby-knowledge.mjs'
import { mountRoutes } from './routes.mjs'
import { createKnowledgeLink } from './knowledge-link.mjs'
import { createKnowledgeStore } from '../kybernos-knowledge/knowledge-store.mjs'
import { publishKnowledgeSeam } from '../kybernos-knowledge/knowledge-host.mjs'
import { sessionSource } from './session-guard.mjs'
import { OTHER_SECRET, SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

let n = 0
const rmSyncSafe = (p) => { try { rmSync(p, { recursive: true, force: true }) } catch (e) { /* gone */ } }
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

// ── the person's own changes ────────────────────────────────────────────────────────
const call = (path, body, method = 'POST') => fetch(base + '/kybernos-documents' + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, signed), body: body === undefined ? undefined : JSON.stringify(body) }).then(async (r) => Object.assign({ status: r.status }, await r.json()))
const listPaths = async () => { const l = await host.list(); return { files: l.files.map((f) => f.path).sort(), folders: l.folders.map((f) => f.path).sort() } }

await it('names are cleaned the same way for every change, and what Kaby can read is what the page says', async () => {
  assert.equal(cleanName('  Dupont / 2026 '), 'Dupont - 2026')
  for (const bad of ['', '.', '..', '.env', 'a.key', '.hidden']) assert.equal(cleanName(bad), null, bad)
  assert.deepEqual([...READABLE].sort(), [...KABY_READS.keys()].sort(), 'the extensions kaby_knowledge reads')
  assert.equal((await host.list()).files.find((f) => f.path === 'notes.md').readable, true)
  assert.equal((await host.list()).files.find((f) => f.path === 'Maison/photo.jpg').readable, false)
})

await it('a folder is made, never over another, never too deep, never from a bad name', async () => {
  const a = await call('/mkdir', { parent: '', name: 'Clients' })
  assert.deepEqual([a.status, a.path], [200, 'Clients'])
  assert.equal((await call('/mkdir', { parent: '', name: 'Clients' })).error, 'exists')
  assert.equal((await call('/mkdir', { parent: 'Clients', name: 'Dupont' })).path, 'Clients/Dupont')
  assert.equal((await call('/mkdir', { parent: 'Clients/Dupont', name: '2026' })).path, 'Clients/Dupont/2026')
  assert.equal((await call('/mkdir', { parent: 'Clients/Dupont/2026', name: 'Factures' })).path, 'Clients/Dupont/2026/Factures')
  assert.equal((await call('/mkdir', { parent: 'Clients/Dupont/2026/Factures', name: 'Trop' })).error, 'too-deep', 'five levels are refused: kaby_knowledge reads four')
  for (const [body, code] of [[{ parent: '', name: '.env' }, 'bad-name'], [{ parent: '', name: '' }, 'bad-name'], [{ parent: '../x', name: 'a' }, 'bad-path'], [{ parent: 'Nope', name: 'a' }, 'not-found']]) assert.equal((await call('/mkdir', body)).error, code, JSON.stringify(body))
})

await it('a file moves into a folder under a free name, a folder moves with what is in it, never into itself, never over a folder', async () => {
  writeFileSync(join(root, 'Clients', 'notes.md'), 'a taken name')
  const m = await call('/move', { path: 'notes.md', to: 'Clients' })
  assert.equal(m.path, 'Clients/notes (2).md', 'the name was taken: numbered, nothing overwritten')
  assert.equal(readFileSync(join(root, 'Clients', 'notes.md'), 'utf8'), 'a taken name')
  assert.equal((await call('/move', { path: 'Clients/notes (2).md', to: '' })).path, 'notes (2).md', 'a moved file keeps its name')
  assert.equal((await call('/rename', { path: 'notes (2).md', name: 'notes.md' })).path, 'notes.md')
  assert.equal((await call('/move', { path: 'Maison', to: 'Maison/Travaux' })).error, 'into-itself')
  assert.equal((await call('/move', { path: 'Maison', to: 'Maison' })).error, 'into-itself')
  const f = await call('/move', { path: 'Maison', to: 'Clients' })
  assert.equal(f.path, 'Clients/Maison')
  assert.ok((await listPaths()).files.includes('Clients/Maison/Travaux/devis.pdf'))
  assert.equal((await call('/move', { path: 'Clients/Maison', to: '' })).path, 'Maison')
  mkdirSync(join(root, 'Clients', 'Maison'))
  assert.equal((await call('/move', { path: 'Maison', to: 'Clients' })).error, 'exists', 'a folder is never merged or replaced')
  assert.equal((await call('/move', { path: 'Clients/Dupont', to: 'Clients/Dupont/2026' })).error, 'into-itself')
  assert.equal((await call('/move', { path: 'Maison', to: 'Clients/Dupont/2026/Factures' })).error, 'too-deep')
  for (const [body, code] of [[{ path: '../secret.txt', to: '' }, 'bad-path'], [{ path: 'Inbox', to: 'Clients' }, 'protected'], [{ path: 'link.txt', to: 'Clients' }, 'not-found'], [{ path: 'notes.md', to: 'nope' }, 'not-found']]) assert.equal((await call('/move', body)).error, code, JSON.stringify(body))
  rmSyncSafe(join(root, 'Clients', 'Maison'))
})

await it('a file or folder is renamed in place; a taken name, a hidden name and a program name are refused; a favourite follows', async () => {
  await host.favorite('notes.md', true)
  assert.equal((await call('/rename', { path: 'notes.md', name: 'Notes 2026.md' })).path, 'Notes 2026.md')
  const favs = (await host.list()).favorites
  assert.ok(favs.includes('Notes 2026.md') && !favs.includes('notes.md'), 'the star followed the file')
  assert.equal((await call('/rename', { path: 'Notes 2026.md', name: 'Maison' })).error, 'exists')
  writeFileSync(join(root, 'taken.md'), 'x')
  assert.equal((await call('/rename', { path: 'Notes 2026.md', name: 'taken.md' })).error, 'exists')
  assert.equal(readFileSync(join(root, 'taken.md'), 'utf8'), 'x', 'never replaced')
  assert.equal((await call('/rename', { path: 'Notes 2026.md', name: 'run.sh' })).error, 'not-allowed')
  assert.equal((await call('/rename', { path: 'Notes 2026.md', name: '.env' })).error, 'bad-name')
  assert.equal((await call('/rename', { path: 'Notes 2026.md', name: 'notes.md' })).path, 'notes.md')
  assert.equal((await call('/rename', { path: 'Clients/Dupont', name: 'Durand' })).path, 'Clients/Durand')
  assert.ok((await listPaths()).folders.includes('Clients/Durand/2026'))
  assert.equal((await call('/rename', { path: 'Inbox', name: 'Autre' })).error, 'protected')
  assert.equal((await call('/rename', { path: 'notes.md', name: 'NOTES.md' })).path, 'NOTES.md', 'only the case changes')
  await call('/rename', { path: 'NOTES.md', name: 'notes.md' })
  await host.favorite('notes.md', false)
})

await it('a file goes to the trash, out of what Kaby reads, comes back to its folder, and only emptying the trash erases it', async () => {
  const t = await call('/trash', { path: 'Maison/photo.jpg' })
  assert.equal(t.status, 200)
  assert.ok(!(await listPaths()).files.includes('Maison/photo.jpg'))
  assert.ok(existsSync(join(home, 'kybernos', 'documents', 'trash', t.id, 'photo.jpg')))
  assert.ok(!existsSync(join(root, 'Maison', 'photo.jpg')))
  const l = await call('/trash-list', undefined, 'GET')
  assert.deepEqual(l.items.map((i) => [i.name, i.from]), [['photo.jpg', 'Maison']])
  writeFileSync(join(root, 'Maison', 'photo.jpg'), 'a new one')
  const back = await call('/restore', { id: t.id })
  assert.equal(back.path, 'Maison/photo (2).jpg', 'the old name was taken again: numbered')
  assert.equal((await call('/trash-list', undefined, 'GET')).items.length, 0)
  const t2 = await call('/trash', { path: 'Maison/photo (2).jpg' })
  assert.equal((await call('/restore', { id: 'x'.repeat(36) })).error, 'not-found')
  const gone = await call('/empty-trash', {})
  assert.equal(gone.erased, 1)
  assert.ok(!existsSync(join(home, 'kybernos', 'documents', 'trash', t2.id)))
  assert.equal((await call('/trash', { path: 'Maison' })).error, 'not-empty', 'a folder with something in it is never trashed')
  mkdirSync(join(root, 'Vide'))
  assert.equal((await call('/trash', { path: 'Vide' })).removed, 'folder')
  assert.ok(!existsSync(join(root, 'Vide')))
  assert.equal((await call('/trash', { path: 'Inbox' })).error, 'protected')
})

await it('a restored file whose folder is gone goes to Inbox', async () => {
  mkdirSync(join(root, 'Temp'))
  writeFileSync(join(root, 'Temp', 'a.txt'), 'a')
  const t = await call('/trash', { path: 'Temp/a.txt' })
  await call('/trash', { path: 'Temp' })
  assert.equal((await call('/restore', { id: t.id })).path, 'Inbox/a.txt')
  await call('/trash', { path: 'Inbox/a.txt' }); await call('/empty-trash', {})
})

await it('folders keep the order the person gave them, and it follows a rename and a move', async () => {
  for (const n of ['A1', 'B1', 'C1']) mkdirSync(join(root, n))
  const o = await call('/order', { parent: '', names: ['C1', 'A1', 'Ghost', 'B1', 'A1'] })
  assert.deepEqual(o.order[''], ['C1', 'A1', 'B1'], 'only folders that are there, once each')
  assert.deepEqual((await host.list()).order[''], ['C1', 'A1', 'B1'])
  await call('/rename', { path: 'A1', name: 'A2' })
  assert.deepEqual((await host.list()).order[''], ['C1', 'A2', 'B1'])
  await call('/move', { path: 'C1', to: 'B1' })
  assert.deepEqual((await host.list()).order[''], ['A2', 'B1'])
  assert.equal((await call('/order', { parent: 'Nope', names: [] })).error, 'not-found')
  assert.equal((await call('/order', { parent: '', names: 'x' })).error, 'bad-body')
  for (const n of ['A2', 'B1/C1', 'B1']) await call('/trash', { path: n })
})

await it('the search reads the inside of the text files, accents and case ignored, and says where', async () => {
  writeFileSync(join(root, 'Clients', 'Devis chaudière.md'), 'Remplacement de la chaudière Saunier Duval, total 3 420 €.')
  const r = await call('/search?q=' + encodeURIComponent('CHAUDIERE saunier'), undefined, 'GET')
  assert.deepEqual(r.hits.map((h) => h.path), ['Clients/Devis chaudière.md'])
  assert.equal(r.hits[0].match.toLowerCase(), 'chaudière')
  assert.match(r.hits[0].after, /Saunier/)
  assert.deepEqual((await call('/search?q=zzzz', undefined, 'GET')).hits, [])
  assert.deepEqual((await call('/search?q=', undefined, 'GET')).hits, [])
})

await it('a file is added into any folder of the knowledge folder, not outside it', async () => {
  const up = (name, folder, body = 'x') => fetch(base + '/kybernos-documents/upload', { method: 'POST', headers: Object.assign({ 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name), 'x-folder': encodeURIComponent(folder) }, signed), body }).then((r) => r.json())
  assert.equal((await up('a.pdf', 'Clients')).path, 'Clients/a.pdf')
  assert.equal((await up('a.pdf', 'Clients')).path, 'Clients/a (2).pdf')
  assert.equal((await up('top.pdf', '')).path, 'top.pdf')
  assert.equal((await up('a.pdf', 'Nope')).error, 'not-found')
  assert.equal((await up('a.pdf', '../x')).error, 'bad-path')
  assert.equal((await up('a.pdf', 'link.txt')).ok, false, 'a link or a file is not a folder')
  assert.equal(existsSync(join(home, 'a.pdf')), false)
})

await it('every change needs the signed session too', async () => {
  for (const [path, method] of [['/mkdir', 'POST'], ['/move', 'POST'], ['/rename', 'POST'], ['/trash', 'POST'], ['/restore', 'POST'], ['/empty-trash', 'POST'], ['/order', 'POST'], ['/trash-list', 'GET'], ['/search?q=a', 'GET'], ['/index-state', 'GET'], ['/index', 'POST']]) {
    assert.equal((await fetch(base + '/kybernos-documents' + path, { method, headers: { origin: base, 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined })).status, 401, path)
    assert.equal((await fetch(base + '/kybernos-documents' + path, { method, headers: { origin: 'http://evil.example', cookie: sessionCookie(authority), 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined })).status, 403, path + ' foreign origin')
  }
})
await it('without the Knowledge Base plugin there is nothing to link', async () => {
  const st = await call('/index-state', undefined, 'GET')
  assert.deepEqual({ ok: st.ok, available: st.available, linked: st.linked }, { ok: true, available: false, linked: false })
  const r = await fetch(base + '/kybernos-documents/index', { method: 'POST', headers: { origin: base, cookie: sessionCookie(authority), 'content-type': 'application/json' }, body: '{"on":true}' })
  assert.equal(r.status, 409)
})
server.close()

await it('the link: offered only with the plugin, linked on request, kept up to date, unlinked cleanly', async () => {
  const kroot = join(home, 'linkroot')
  mkdirSync(kroot, { recursive: true })
  writeFileSync(join(kroot, 'a.md'), '# Contrat\nLe loyer est de neuf cents euros par mois.')
  const store = createKnowledgeStore({ dir: join(home, 'kbstore') })
  const link = createKnowledgeLink({ root: kroot, seam: () => undefined, wait: 20 })
  assert.equal(link.state().available, false, 'no seam, no switch')
  assert.equal(link.set(true).code, 'knowledge-off')
  const off = publishKnowledgeSeam(store)
  try {
    const l = createKnowledgeLink({ root: kroot, wait: 20 })
    assert.deepEqual({ a: l.state().available, k: l.state().linked }, { a: true, k: false })
    const on = l.set(true)
    assert.equal(on.linked, true)
    assert.equal(on.docs, 1)
    assert.equal(l.set(true).docs, 1, 'asking twice links once')
    assert.equal(store.listCollections().length, 1)
    writeFileSync(join(kroot, 'b.md'), '# Notes\nrien')
    l.touch(); l.touch()
    await new Promise((r) => setTimeout(r, 120))
    assert.equal(l.state().docs, 2, 'a change is indexed a moment later')
    assert.deepEqual(l.deep('loyer'), [], 'only PDF and Word are added to the page search')
    const off1 = l.set(false)
    assert.equal(off1.linked, false)
    assert.equal(store.listCollections().length, 0)
    assert.equal(existsSync(join(kroot, 'a.md')), true, 'unlinking never touches the files')
    const before = store.listCollections().length
    l.touch(); await new Promise((r) => setTimeout(r, 80))
    assert.equal(store.listCollections().length, before, 'a change while unlinked indexes nothing')
  } finally { off() }
})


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

await it('the page\'s drag rules: where a drop falls, how folders are put in order, what is refused', async () => {
  let plugin = null
  const sandbox = { window: { __ModuleLoader__: { load: (m) => { plugin = m.factory(() => ({})) } } }, console, setTimeout, clearTimeout, URL, encodeURIComponent, localStorage: { getItem: () => null, setItem: () => {} } }
  vm.runInNewContext(readFileSync(new URL('./client.js', import.meta.url), 'utf8'), sandbox)
  const t = plugin.__test
  assert.deepEqual([0, 0.2, 0.28, 0.5, 0.72, 0.9, 1].map(t.zoneOf), ['before', 'before', 'into', 'into', 'into', 'after', 'after'])
  assert.deepEqual(t.reorderNames(['A', 'B', 'C'], 'C', 'A', 'before'), ['C', 'A', 'B'])
  assert.deepEqual(t.reorderNames(['A', 'B', 'C'], 'A', 'C', 'after'), ['B', 'C', 'A'])
  assert.deepEqual(t.reorderNames(['A', 'B'], 'X', 'B', 'before'), ['A', 'X', 'B'], 'a folder coming from elsewhere is inserted')
  assert.deepEqual(t.reorderNames(['A', 'B'], 'A', 'Gone', 'before'), ['A', 'B'], 'an unknown target changes nothing')
  const folders = [{ path: 'A', name: 'A', parent: '' }, { path: 'A/B', name: 'B', parent: 'A' }, { path: 'A/B/C', name: 'C', parent: 'A/B' }, { path: 'D', name: 'D', parent: '' }, { path: 'D/B', name: 'B', parent: 'D' }, { path: 'Inbox', name: 'Inbox', parent: '' }]
  assert.equal(t.folderMoveError(folders, 'A', 'A/B'), 'into-itself')
  assert.equal(t.folderMoveError(folders, 'A', 'A'), 'into-itself')
  assert.equal(t.folderMoveError(folders, 'A/B', 'D'), 'exists', 'D already has a B')
  assert.equal(t.folderMoveError(folders, 'A/B', ''), null)
  assert.equal(t.folderMoveError(folders, 'A', 'D'), null, 'three levels under one is four: the limit')
  assert.equal(t.folderMoveError(folders, 'A', 'D/B'), 'too-deep', 'three levels under two is five')
  assert.equal(t.folderMoveError(folders.concat([{ path: 'D/B/E', name: 'E', parent: 'D/B' }, { path: 'D/B/E/F', name: 'F', parent: 'D/B/E' }]), 'A', 'D/B/E/F'), 'too-deep')
  assert.equal(t.folderMoveError(folders, 'Inbox', 'D'), 'protected')
  assert.equal(t.folderMoveError(folders, 'D', ''), null, 'already at the top: nothing to refuse')
  const s = t.shape({ folders: [{ path: 'B', name: 'B', parent: '' }, { path: 'A', name: 'A', parent: '' }, { path: 'C', name: 'C', parent: '' }], files: [], order: { '': ['C', 'A'] } })
  assert.deepEqual(s.kids('').map((f) => f.name), ['C', 'A', 'B'], 'the person\'s order first, the others after')
  assert.equal(t.addTarget(''), 'Inbox')
  assert.equal(t.addTarget(t.FAV), 'Inbox')
  assert.equal(t.addTarget('Clients/Dupont'), 'Clients/Dupont')
  assert.equal(t.shownName('Inbox'), 'To file')
  assert.equal(t.shownName('Clients/Dupont'), 'Dupont')
})

// Batch 4 (2026-12-08): Settings › Knowledge Base moved here, as « Indexed folders »
await it('the indexed folders open from the folder list and from the empty page, through the knowledge seam', async () => {
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  assert.match(src, /window\.__KB_KNOWLEDGE__/, 'the page reads the seam of kybernos-knowledge')
  assert.equal((src.match(/'data-kb': 'documents-knowledge'/g) || []).length, 2, 'a row in the folder list and a button on the empty page')
  assert.match(src, /s\.folders\.length === 0 && cwd !== KNOW\)/, 'an empty Documents still opens the indexed folders')
  assert.match(src, /onClick: \(\) => setCwd\(KNOW\)/, 'the empty page goes there with setCwd (go is declared after its early return)')
  assert.match(src, /h\(knowPage\(\), \{ embedded: true \}\)/, 'the knowledge page is drawn embedded')
})

await it('icon-only controls keep an accessible name in both languages on narrow pages', async () => {
  const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
  const line = (marker) => src.split('\n').find((l) => l.includes(marker)) || ''
  assert.match(line("'data-kb': 'documents-new-folder'"), /'aria-label': kt\('Nouveau dossier', 'New folder'\)/, 'New folder is named once its visible label is hidden')
  assert.match(line("'data-kb': 'documents-add'"), /'aria-label': busy \? kt\('Envoi…', 'Sending…'\) : kt\('Ajouter', 'Add'\)/, 'Add is named, and says it is sending while busy')
})

console.log(`kybernos-documents: ${n} checks passed`)
