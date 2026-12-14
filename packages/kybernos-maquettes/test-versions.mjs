// Versions of a commented maquette: the first one when comments start, one per pass of Kaby that changed a file (and the comments she
// marked applied get it), a hand edit before a send becomes the version Kaby receives, the changes of a version element by element,
// comments that follow their element (or are lost), « go back » as a new version that deletes nothing, read-only tokens on a version,
// the editor's save, and the version routes behind the signed session.
//
//   node packages/kybernos-maquettes/test-versions.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diffPages, reanchor, elements, parseDelivered } from './comments-lib.mjs'
import { createComments, toolDefinition } from './comments-host.mjs'
import { createVersions } from './versions-host.mjs'
import { createHost } from './maquette-host.mjs'
import { mountRoutes } from './routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

sessionSource.secret = () => SESSION_SECRET
let pass = 0
let failed = 0
const ok = async (label, fn) => { try { await fn(); pass += 1; console.log('  ✓ ' + label) } catch (e) { failed += 1; console.log('  ✗ ' + label + ' — ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)) } }

console.log('Kybernos maquettes: versions')

// ── the pure part ──────────────────────────────────────────────────────────────────────────────────────────────────────
const V1 = '<!doctype html><html><head><title>Shop</title></head><body><header><h1>Welcome</h1></header><main><p class="lead">Fresh bread</p><a id="cta" href="#">Buy</a></main><footer><p>© Shop</p></footer></body></html>'
const idOf = (html, pred) => elements(html).find(pred).id
await ok('the changes of a version: an element whose text changed and one added are named, the others are not', () => {
  const v2 = V1.replace('Welcome', 'Welcome to the bakery').replace('<a id="cta"', '<p>New line</p><a id="cta"')
  const d = diffPages(V1, v2)
  const els = elements(v2)
  const names = d.changed.map((id) => els.find((e) => e.id === id)).map((e) => e.tag + ':' + (e.node.childNodes[0] && e.node.childNodes[0].value))
  assert.deepEqual(names.sort(), ['h1:Welcome to the bakery', 'p:New line'])
  assert.equal(d.removed, 1, 'the old h1 matches nothing any more')
  assert.deepEqual(diffPages(V1, V1).changed, [])
})
await ok('a comment follows its element: same element after an insertion before it, its selector when Kaby changed it, lost when it is gone', () => {
  const lead = idOf(V1, (e) => e.tag === 'p' && e.sig.includes('Fresh bread'))
  const h1 = idOf(V1, (e) => e.tag === 'h1')
  const v2 = V1.replace('<header>', '<div class="banner">Sale</div><header>').replace('Welcome', 'Hello')
  const a = reanchor({ kyId: lead, selector: 'body > main:nth-of-type(1) > p:nth-of-type(1)', excerpt: 'Fresh bread' }, V1, v2)
  assert.equal(a.how, 'same'); assert.equal(a.kyId, lead + 1, 'one element was added before it')
  const b = reanchor({ kyId: h1, selector: 'body > header:nth-of-type(1) > h1:nth-of-type(1)', excerpt: 'Welcome' }, V1, v2)
  assert.equal(b.how, 'selector'); assert.equal(elements(v2).find((e) => e.id === b.kyId).tag, 'h1')
  const v3 = V1.replace('<a id="cta" href="#">Buy</a>', '')
  assert.equal(reanchor({ kyId: idOf(V1, (e) => e.tag === 'a'), selector: '#cta', excerpt: 'Buy' }, V1, v3), null)
})

// ── the host part ──────────────────────────────────────────────────────────────────────────────────────────────────────
const base0 = mkdtempSync(join(tmpdir(), 'kb-mq-versions-'))
const home = join(base0, 'dsh')
const dir = join(base0, 'user', 'shop')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'index.html'), V1)
writeFileSync(join(dir, 'style.css'), 'h1{color:black}')
const host = createHost({ fs: fsp, home, userHome: join(base0, 'user'), log: () => {} })
const prompts = []
const controller = { list: async () => ({ items: [{ sessionId: 'session-kaby', cwd: dir }] }), prompt: async (req) => { prompts.push(req); return { ok: true } } }
const versions = createVersions({ fs: fsp, home, host })
const comments = createComments({ fs: fsp, home, host, versions, controller: () => controller })
versions.attach(comments)
const tool = toolDefinition(comments)
const vroot = join(home, 'kybernos', 'kybernos-maquettes', 'versions')
let id = null
const thread = async (cid) => (await comments.list(id)).threads.find((t) => t.id === cid)

await ok('linking a page from the preview starts the versions: v1 is the folder as it was', async () => {
  await comments.ingest('session-kaby', { type: 'tool/call', seq: 3, data: { name: 'write', arguments: JSON.stringify({ file_path: 'index.html' }) } })
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 5, data: { turn: 1 } })
  id = (await comments.attachPage('session-kaby', join(dir, 'index.html'))).id
  const list = await versions.list(id)
  assert.deepEqual(list.map((v) => [v.n, v.by]), [[1, 'init']])
  assert.equal(readFileSync(join(vroot, id, 'v1', 'index.html'), 'utf8'), V1)
  assert.equal(readFileSync(join(vroot, id, 'v1', 'style.css'), 'utf8'), 'h1{color:black}')
})
await ok('a turn that changed nothing makes no version', async () => {
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 9, data: { turn: 2 } })
  assert.equal((await versions.list(id)).length, 1)
})
await ok('a hand edit before « Send » becomes a version, and that is the version Kaby is told about', async () => {
  const h1 = idOf(V1, (e) => e.tag === 'h1'), lead = idOf(V1, (e) => e.tag === 'p' && e.sig.includes('Fresh'))
  await comments.add(id, { page: 'index.html', anchor: { kyId: h1, selector: 'body > header:nth-of-type(1) > h1:nth-of-type(1)', excerpt: 'Welcome', label: 'Title' }, text: 'Say hello' })
  await comments.add(id, { page: 'index.html', anchor: { kyId: lead, selector: 'body > main:nth-of-type(1) > p:nth-of-type(1)', excerpt: 'Fresh bread', label: 'Text' }, text: 'Keep this' })
  await comments.add(id, { page: 'index.html', anchor: { kyId: idOf(V1, (e) => e.tag === 'a'), selector: '#cta', excerpt: 'Buy', label: 'Link' }, text: 'Remove it?' })
  writeFileSync(join(dir, 'style.css'), 'h1{color:navy}')
  const r = await comments.send(id)
  assert.equal(r.version, 2)
  assert.deepEqual((await versions.list(id)).map((v) => v.by), ['init', 'me'])
  assert.equal(parseDelivered(prompts[prompts.length - 1].content[0].text).version, 2)
})
await ok('Kaby\'s pass: the file changes, she answers with the tool, the turn ends → v3, appliedIn on what she applied, comments moved or lost', async () => {
  const v3 = readFileSync(join(dir, 'index.html'), 'utf8').replace('<header>', '<div class="banner">Sale</div><header>').replace('Welcome', 'Hello').replace('<a id="cta" href="#">Buy</a>', '')
  writeFileSync(join(dir, 'index.html'), v3)
  const call = (args) => tool.execute(args, { agent: { id: 'session-kaby' } })
  assert.equal((await call({ folderId: id, commentId: 'c1', text: 'Now « Hello »', status: 'applied' })).ok, true)
  assert.equal((await call({ folderId: id, commentId: 'c3', text: 'Removed', status: 'applied' })).ok, true)
  assert.equal((await thread('c1')).appliedIn, null, 'not before the turn ends')
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 20, data: { turn: 3 } })
  const list = await versions.list(id)
  assert.deepEqual(list.map((v) => [v.n, v.by]), [[1, 'init'], [2, 'me'], [3, 'kaby']])
  const c1 = await thread('c1'), c2 = await thread('c2'), c3 = await thread('c3')
  assert.equal(c1.appliedIn, 3); assert.equal(c1.status, 'applied'); assert.equal(c1.anchor.version, 3)
  assert.equal(elements(v3).find((e) => e.id === c1.anchor.kyId).tag, 'h1')
  assert.equal(c2.status, 'sent'); assert.equal(elements(v3).find((e) => e.id === c2.anchor.kyId).sig.includes('Fresh bread'), true)
  assert.equal(c3.status, 'applied', 'removed as asked: applied, not lost'); assert.equal(c3.anchor.gone, true); assert.equal(c3.appliedIn, 3)
})
await ok('an element removed by a pass without an answer about it leaves its comment lost', async () => {
  const cur = readFileSync(join(dir, 'index.html'), 'utf8')
  writeFileSync(join(dir, 'index.html'), cur.replace('<p class="lead">Fresh bread</p>', ''))
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 30, data: { turn: 4 } })
  const c2 = await thread('c2')
  assert.equal(c2.status, 'lost'); assert.equal(c2.lostFrom, 'sent')
  writeFileSync(join(dir, 'index.html'), cur)
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 31, data: { turn: 5 } })
})
await ok('« See the changes » of v3 names the banner and the new title; the first version has nothing to compare', async () => {
  const d = await versions.diff(id, 3, 'index.html')
  const v3 = readFileSync(join(vroot, id, 'v3', 'index.html'), 'utf8')
  const tags = d.changed.map((n) => elements(v3).find((e) => e.id === n).tag).sort()
  assert.deepEqual(tags, ['div', 'h1']); assert.equal(d.from, 2); assert.equal(d.removed, 2)
  assert.equal((await versions.diff(id, 1, 'index.html')).first, true)
  assert.equal((await versions.diff(id, 9, 'index.html')).code, 'no-version')
})
await ok('while the page changes in the middle of a turn, the threads are placed on the page as it is now', async () => {
  const now0 = readFileSync(join(dir, 'index.html'), 'utf8')
  writeFileSync(join(dir, 'index.html'), now0.replace('<header>', '<nav>Menu</nav><header>'))
  const t = (await comments.list(id)).threads.find((x) => x.id === 'c1')
  assert.equal(t.kyNow, t.anchor.kyId + 1)
  writeFileSync(join(dir, 'index.html'), now0)
})
await ok('a version opens read-only: served with data-ro, every write refuses its token', async () => {
  const r = await versions.open(id, 1, 'index.html', 'fr')
  assert.equal(r.ok, true); assert.equal(r.version, 1)
  const page = await host.serve(r.token, 'index.html', { base: '/b' })
  assert.ok(page.body.toString('utf8').includes('data-ro="1" data-version="1"'))
  assert.ok(page.body.toString('utf8').includes('Welcome'), 'the page of v1, not the folder\'s')
  const h = await host.hash(r.token, 'index.html')
  assert.equal(h.ok, true)
  assert.equal((await host.apply(r.token, 'index.html', { baseHash: h.hash, patches: [{ type: 'text', id: 1, before: 'x', after: 'y' }] })).code, 'unknown-token')
  assert.equal((await host.undo(r.token)).code, 'unknown-token')
  assert.equal((await host.upload(r.token, Buffer.from('GIF89a........'), 'x.gif')).code, 'unknown-token')
})
await ok('« Go back to v1 » writes v1\'s files over the folder and records them as a new version; none is deleted', async () => {
  const r = await versions.restore(id, 1)
  assert.equal(r.ok, true); assert.equal(r.n, 6); assert.equal(r.created, true)
  assert.equal(readFileSync(join(dir, 'index.html'), 'utf8'), V1)
  assert.equal(readFileSync(join(dir, 'style.css'), 'utf8'), 'h1{color:black}')
  const list = await versions.list(id)
  assert.deepEqual(list.map((v) => [v.n, v.by, v.label]), [[1, 'init', ''], [2, 'me', ''], [3, 'kaby', ''], [4, 'kaby', ''], [5, 'kaby', ''], [6, 'restore', '= v1']])
  for (const n of [1, 2, 3, 4, 5, 6]) assert.ok(existsSync(join(vroot, id, 'v' + n, 'index.html')))
  const c1 = await thread('c1')
  assert.equal(elements(V1).find((e) => e.id === c1.anchor.kyId).tag, 'h1', 'the comment followed back')
})
await ok('a save of the editor is a version once comments started on the folder, and never for a folder without', async () => {
  const before = (await versions.list(id)).length
  writeFileSync(join(dir, 'index.html'), V1.replace('Fresh bread', 'Warm bread'))
  assert.equal((await versions.snapshot(id, 'me', { onlyIfStarted: true })).n, before + 1)
  const other = join(base0, 'user', 'plain'); mkdirSync(other); writeFileSync(join(other, 'index.html'), '<p>x</p>')
  const oid = (await host.add(other)).id
  assert.equal(await versions.snapshot(oid, 'me', { onlyIfStarted: true }), null)
  assert.ok(!existsSync(join(vroot, oid)))
})

// ── the routes ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const routes = new Map()
mountRoutes({ register: (r) => { routes.set(r.path, r.handler); return () => {} } }, host, { editorScript: () => '//', comments, versions })
const server = createServer((req, res) => {
  const h = routes.get(new URL(req.url, 'http://127.0.0.1').pathname)
  if (!h) { res.writeHead(404); res.end('{}'); return }
  Promise.resolve(h(req, res)).catch(() => { try { res.writeHead(500); res.end('{}') } catch (e) { /* closed */ } })
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + server.address().port
const signed = { origin: base, cookie: sessionCookie(base.replace('http://', '')) }
const call = async (path, { method = 'POST', headers = {}, body } = {}) => {
  const r = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: r.status, json: await r.json().catch(() => null) }
}
await ok('the version routes refuse a request without the signed session; « go back » through a forged call writes nothing', async () => {
  const before = readFileSync(join(dir, 'index.html'), 'utf8')
  for (const [path, body] of [['/kybernos-maquettes/versions/restore', { folder: id, n: 3 }], ['/kybernos-maquettes/versions/open', { folder: id, n: 1 }]]) {
    assert.equal((await call(path, { body })).status, 403)
    assert.equal((await call(path, { body, headers: { origin: base } })).status, 401)
  }
  assert.equal((await call('/kybernos-maquettes/versions/diff?folder=' + id + '&n=3', { method: 'GET' })).status, 401)
  assert.equal(readFileSync(join(dir, 'index.html'), 'utf8'), before)
})
await ok('with the signed session: open a version, its changes, and go back', async () => {
  const o = await call('/kybernos-maquettes/versions/open', { headers: signed, body: { folder: id, n: 3, page: 'index.html' } })
  assert.equal(o.status, 200); assert.match(o.json.url, /^\/kybernos-maquettes\/v\/[0-9a-f]+\/index\.html$/); assert.equal(o.json.version, 3)
  const d = await call('/kybernos-maquettes/versions/diff?folder=' + id + '&n=3&page=index.html', { method: 'GET', headers: signed })
  assert.equal(d.status, 200); assert.equal(d.json.changed.length, 2)
  assert.equal((await call('/kybernos-maquettes/versions/open', { headers: signed, body: { folder: id, n: 'x' } })).status, 400)
  const r = await call('/kybernos-maquettes/versions/restore', { headers: signed, body: { folder: id, n: 3 } })
  assert.equal(r.status, 200); assert.equal(r.json.from, 3)
  assert.ok(readFileSync(join(dir, 'index.html'), 'utf8').includes('Hello'))
})
server.close()
assert.ok(readdirSync(join(vroot, id)).includes('versions.json'))

console.log(failed === 0 ? `\nVERSIONS — ${pass} passed` : `\nVERSIONS — ${failed} failed, ${pass} passed`)
process.exit(failed === 0 ? 0 : 1)
