// kybernos-maquettes in DSH's file preview (the right-hand pane of a chat): the host side (a page opened by its path, read-only until the
// person's click; a whole file commented on; the bytes of a shared file) and the browser side (the bar's three actions, the HTML renderer's
// entry, the share flow against fake cloud routes). Outside a browser: a temporary folder, a real HTTP listener, a fake fetch, a small React.
//
//   node packages/kybernos-maquettes/test-preview.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compose, brief } from './comments-lib.mjs'
import { createComments, toolDefinition } from './comments-host.mjs'
import { createHost, MAX_SHARE } from './maquette-host.mjs'
import { createVersions } from './versions-host.mjs'
import { mountRoutes } from './routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

sessionSource.secret = () => SESSION_SECRET
let pass = 0
let failed = 0
const ok = async (label, fn) => { try { await fn(); pass += 1; console.log('  ✓ ' + label) } catch (e) { failed += 1; console.log('  ✗ ' + label + ' — ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)) } }
console.log('Kybernos maquettes: the file preview')

const base0 = mkdtempSync(join(tmpdir(), 'kb-mq-preview-'))
const home = join(base0, 'dsh')
const user = join(base0, 'user')
const shop = join(user, 'shop')
mkdirSync(shop, { recursive: true })
writeFileSync(join(shop, 'index.html'), '<!doctype html><html><head><title>Shop</title></head><body><h1>Welcome</h1><a id="cta" href="#">Buy</a></body></html>')
writeFileSync(join(user, 'report.pdf'), '%PDF-1.4 fake')
writeFileSync(join(user, 'loose.html'), '<!doctype html><html><body><p>In the home folder</p></body></html>')
mkdirSync(join(user, '.ssh'), { recursive: true })
writeFileSync(join(user, '.ssh', 'notes.txt'), 'secret')
writeFileSync(join(user, '.env'), 'KEY=1')
writeFileSync(join(user, 'big.bin'), Buffer.alloc(MAX_SHARE + 1))

const host = createHost({ fs: fsp, home, userHome: user, log: () => {} })
const prompts = []
const rows = [{ sessionId: 'session-kaby', cwd: user }, { sessionId: 'session-other', cwd: user }]
const controller = { list: async () => ({ items: rows }), prompt: async (req) => { prompts.push(req); return { ok: true } } }
let comments = null
const versions = createVersions({ fs: fsp, home, host, comments: () => comments, log: () => {} })
comments = createComments({ fs: fsp, home, host, controller: () => controller, versions, log: () => {} })
await comments.init()

// ── a page opened by its path ───────────────────────────────────────────────────────────────────────────────────────────
await ok('a page not registered opens read-only: the page as it is, no editor, nothing registered or written', async () => {
  const r = await host.openPath(join(shop, 'index.html'), 'fr')
  assert.equal(r.ok, true); assert.equal(r.registered, false); assert.equal(r.page, 'index.html'); assert.equal(r.id, null)
  const s = await host.serve(r.token, 'index.html', { base: '/b' })
  const html = s.body.toString('utf8')
  assert.ok(html.includes('data-ro="1"') && html.includes('data-bar="1"'), 'read-only, driven by the bar')
  assert.equal((await host.apply(r.token, 'index.html', { patches: [] })).ok, false, 'a write with that token')
  assert.deepEqual((await host.list()).folders, [])
  assert.ok(!existsSync(join(home, 'kybernos', 'kybernos-maquettes', 'comments')), 'no comment store yet')
})
await ok('opening by path refuses what is not a page on the disk', async () => {
  assert.equal((await host.openPath('shop/index.html')).code, 'bad-path')
  assert.equal((await host.openPath(join(user, 'report.pdf'))).code, 'bad-path')
  assert.equal((await host.openPath(join(shop, 'gone.html'))).code, 'not-found')
  assert.equal((await host.openPath(join(shop, 'index.html') + '\0x')).code, 'bad-path')
})

// ── the consent click, a page ───────────────────────────────────────────────────────────────────────────────────────────
let pageId = null
await ok('before the click the state says « not attached »; the click registers the folder, links it to the chat, starts the versions', async () => {
  const before = await comments.stateOf('session-kaby', join(shop, 'index.html'))
  assert.deepEqual([before.ok, before.attached, before.kind], [true, false, 'page'])
  const r = await comments.attach('session-kaby', join(shop, 'index.html'))
  assert.equal(r.ok, true); assert.equal(r.kind, 'page'); pageId = r.id
  assert.equal(await comments.sessionOf(pageId), 'session-kaby')
  assert.equal((await versions.list(pageId)).length, 1)
  const after = await comments.stateOf('session-kaby', join(shop, 'index.html'))
  assert.deepEqual([after.attached, after.kind, after.id, after.here], [true, 'page', pageId, true])
  assert.equal((await comments.stateOf('session-other', join(shop, 'index.html'))).here, false, 'another chat sees it belongs elsewhere')
})
await ok('once registered, the page opens with the editor (writable token), still driven by the bar', async () => {
  const r = await host.openPath(join(shop, 'index.html'), 'en')
  assert.equal(r.registered, true); assert.equal(r.id, pageId)
  const html = (await host.serve(r.token, 'index.html', { base: '/b' })).body.toString('utf8')
  assert.ok(html.includes('data-bar="1"') && !html.includes('data-ro="1"') && html.includes('data-m="' + pageId + '"'))
})
await ok('a page in the home folder (no folder can be registered there) is commented on as a whole file', async () => {
  const r = await comments.attach('session-kaby', join(user, 'loose.html'))
  assert.equal(r.ok, true); assert.equal(r.kind, 'file'); assert.match(r.id, /^f-[0-9a-f]{12}$/)
  assert.ok(!(await host.list()).folders.some((f) => f.dir === user), 'the home folder is not registered')
})

// ── a whole file ────────────────────────────────────────────────────────────────────────────────────────────────────────
let fileId = null
await ok('a PDF gets threads of its own, on the whole file: no element, no page check, no versions', async () => {
  const r = await comments.attach('session-kaby', join(user, 'report.pdf'))
  assert.equal(r.ok, true); assert.equal(r.kind, 'file'); fileId = r.id
  assert.equal((await comments.attach('session-kaby', join(user, 'report.pdf'))).id, fileId, 'the same id again')
  const a = await comments.add(fileId, { page: '../anything', anchor: null, text: 'Put the totals on page 1' })
  assert.equal(a.ok, true); assert.equal(a.thread.page, 'report.pdf'); assert.equal(a.thread.anchor.whole, true)
  assert.ok(!existsSync(join(home, 'kybernos', 'kybernos-maquettes', 'versions', fileId)), 'no versions for a file')
  const files = JSON.parse(readFileSync(join(home, 'kybernos', 'kybernos-maquettes', 'files.json'), 'utf8')).files
  assert.equal(files.filter((f) => f.id === fileId).length, 1)
  const st = await comments.stateOf('session-kaby', join(user, 'report.pdf'))
  assert.deepEqual([st.attached, st.kind, st.threads.length], [true, 'file', 1])
})
await ok('« Send » tells Kaby it is a file, the whole file, with its path; the tool answers it like a mockup comment', async () => {
  const n = prompts.length
  const s = await comments.send(fileId)
  assert.equal(s.ok, true); assert.equal(prompts.length, n + 1)
  const text = prompts[n].content[0].text
  assert.match(text, /^\[\[kb-maq-comments folder="f-[0-9a-f]{12}" version="v0" ids="c1"\]\]\nComments from the user on the file « report\.pdf » \(.*report\.pdf\): 1 comment on the whole file\./)
  assert.ok(text.includes('1. [c1] the whole file') && text.includes('Change the file'))
  assert.ok(comments.briefFor('session-kaby').includes('file ' + realpathSync(join(user, 'report.pdf'))), 'the brief names the file')
  const tool = toolDefinition(comments)
  const out = await tool.execute({ folderId: fileId, commentId: 'c1', text: 'Done: totals first.', status: 'applied' }, { agent: { id: 'session-kaby' } })
  assert.equal(out.ok, true)
  assert.equal((await tool.execute({ folderId: fileId, commentId: 'c1', text: 'x', status: 'applied' }, { agent: { id: 'session-other' } })).ok, false, 'another chat')
  const t = (await comments.list(fileId)).threads[0]
  assert.equal(t.status, 'applied'); assert.equal(t.messages[1].who, 'kaby')
})
await ok('the end of a turn makes no version for a file of that chat', async () => {
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 9, data: { turn: 3 } })
  assert.ok(!existsSync(join(home, 'kybernos', 'kybernos-maquettes', 'versions', fileId)))
})
await ok('the framing and the brief keep the mockup wording for a folder', () => {
  const t = compose({ folder: 'shop-ab12cd', name: 'Shop', dir: '/u/shop', version: 2, items: [{ id: 'c1', anchor: { page: 'index.html', label: 'Title' }, text: 'x' }] })
  assert.ok(t.includes('on the mockup « Shop » (folder /u/shop, version v2)'))
  assert.ok(brief([{ id: 'shop-ab12cd', name: 'Shop', dir: '/u/shop', waiting: ['c1'] }]).includes('folder /u/shop'))
})

// ── the bytes of a shared file ──────────────────────────────────────────────────────────────────────────────────────────
await ok('« Share » reads a regular file of at most 3 MB, base64 with its type; never where keys live', async () => {
  const r = await host.shareBytes(join(user, 'report.pdf'))
  assert.equal(r.ok, true); assert.equal(r.mime, 'application/pdf'); assert.equal(Buffer.from(r.b64, 'base64').toString(), '%PDF-1.4 fake')
  assert.equal((await host.shareBytes(join(user, '.ssh', 'notes.txt'))).code, 'secret-place')
  assert.equal((await host.shareBytes(join(user, '.env'))).code, 'secret-place')
  assert.equal((await host.shareBytes(join(user, 'big.bin'))).code, 'too-big')
  assert.equal((await host.shareBytes(shop)).code, 'not-a-file')
  assert.equal((await host.shareBytes('report.pdf')).code, 'bad-path')
})

// ── the routes ──────────────────────────────────────────────────────────────────────────────────────────────────────────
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
await ok('the preview routes refuse a request without the signed session, and a foreign Origin', async () => {
  const posts = [['/kybernos-maquettes/preview/open', { path: join(shop, 'index.html') }], ['/kybernos-maquettes/preview/share-bytes', { path: join(user, 'report.pdf') }], ['/kybernos-maquettes/preview/attach', { sessionId: 'session-kaby', path: join(user, 'report.pdf') }]]
  for (const [path, body] of posts) {
    assert.equal((await call(path, { body })).status, 403, path + ' no header')
    assert.equal((await call(path, { body, headers: { origin: 'http://evil.example' } })).status, 403, path + ' foreign')
    assert.equal((await call(path, { body, headers: { origin: base } })).status, 401, path + ' no cookie')
  }
  const q = '/kybernos-maquettes/preview/state?sessionId=session-kaby&path=' + encodeURIComponent(join(user, 'report.pdf'))
  assert.equal((await call(q, { method: 'GET' })).status, 401)
  assert.equal((await call(q, { method: 'GET', headers: { origin: 'http://evil.example', cookie: signed.cookie } })).status, 403)
})
await ok('with the signed session: the state, a page\'s frame url, the bytes', async () => {
  const st = await call('/kybernos-maquettes/preview/state?sessionId=session-kaby&path=' + encodeURIComponent(join(user, 'report.pdf')), { method: 'GET', headers: signed })
  assert.equal(st.status, 200); assert.equal(st.json.id, fileId)
  const o = await call('/kybernos-maquettes/preview/open', { headers: signed, body: { path: join(shop, 'index.html'), lang: 'fr' } })
  assert.equal(o.status, 200); assert.equal(o.json.registered, true); assert.match(o.json.url, /^\/kybernos-maquettes\/v\/[0-9a-f]{32}\/index\.html$/)
  const b = await call('/kybernos-maquettes/preview/share-bytes', { headers: signed, body: { path: join(user, '.env') } })
  assert.equal(b.status, 403); assert.equal(b.json.error, 'secret-place')
})
server.close()

// ── the browser half ────────────────────────────────────────────────────────────────────────────────────────────────────
let definition = null
const fetched = []
let answers = {}
globalThis.window = { __ModuleLoader__: { load: (d) => { definition = d } }, __KB_LANG_RESOLVE__: () => 'fr', addEventListener: () => {}, removeEventListener: () => {}, innerWidth: 1200 }
globalThis.fetch = async (url, init) => {
  const body = init && typeof init.body === 'string' ? JSON.parse(init.body) : null
  fetched.push([String(url), body])
  const a = answers[String(url).split('?')[0]]
  return { status: 200, json: async () => (typeof a === 'function' ? a(body) : (a || { ok: false, error: 'network' })) }
}
await import(new URL('./client.js', import.meta.url).href)
const el = (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false) })
let seed = {}
let idx = 0
const React = { createElement: el, useState: (v) => { const i = idx++; return [seed[i] !== undefined ? seed[i] : (typeof v === 'function' ? v() : v), () => {}] }, useRef: (v) => ({ current: v === undefined ? null : v }), useEffect: () => {}, useMemo: (fn) => fn(), useCallback: (fn) => fn }
const plugin = definition.factory(() => React)
const T = plugin.__test
const ui = T.buildPreview(React)
/** A component tree down to host elements (function components called with their props). */
const render = (n) => {
  if (n === null || n === undefined || typeof n !== 'object') return n
  if (typeof n.type === 'function') return render(n.type(Object.assign({}, n.props, { children: n.kids })))
  return { type: n.type, props: n.props, kids: n.kids.map(render) }
}
const all = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); for (const k of n.kids || []) all(k, pred, out) } return out }
const kb = (tree, name) => all(tree, (n) => n.props && n.props['data-kb'] === name)
const act = (tree, name) => all(tree, (n) => n.props && n.props['data-act'] === name)

await ok('the HTML renderer is ranked above DSH\'s own HTML view, for .html and .htm, and says what it is', () => {
  const d = T.pageDefinition()
  assert.deepEqual([d.id, d.priority, d.loading, d.extensions.join(',')], ['@local/kybernos-maquettes/page', 'extension', 'bytes-complete', 'html,htm'])
  assert.equal(d.title(), 'Maquette (commentable)')
  assert.equal(T.ACTIONS_SLOT, 'sidebar.right.tab.document.actions')
  assert.equal(T.isPagePath('/a/b/index.html'), true); assert.equal(T.isPagePath('/a/slides.deck.html'), false); assert.equal(T.isPagePath('/a/r.pdf'), false)
})
await ok('the bar shows its three actions for any file: Edit ▾, Comment ▾ (with the open count), Share', () => {
  idx = 0; seed = {}
  const e = T.previews.entry('session-kaby', '/u/report.pdf')
  T.previews.set(e, { attached: true, here: true, kind: 'file', id: 'f-000000000000', threads: [{ id: 'c1', status: 'sent', page: 'report.pdf' }, { id: 'c2', status: 'resolved', page: 'report.pdf' }] })
  const tree = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'preview-bar')[0].props['data-kind'], 'file')
  assert.equal(kb(tree, 'preview-edit').length, 1); assert.equal(kb(tree, 'preview-comment').length, 1); assert.equal(kb(tree, 'preview-share').length, 1)
  assert.ok(JSON.stringify(kb(tree, 'preview-comment')[0]).includes('"1"'), 'one open comment')
  assert.ok(JSON.stringify(tree).includes('Partager') && JSON.stringify(tree).includes('Modifier'))
  assert.equal(render(el(ui.FileBar, { absolutePath: '', sessionId: 'x' })), null, 'no path: no bar')
})
await ok('Edit ▾ on a page offers editing on the page; on an Office file the Kybernos Office editor; always « Ask Kaby »', () => {
  const opened = []
  window.__KB_EDITORS__ = { forName: (name) => (/\.(docx|pdf)$/.test(name) ? { open: (p, n) => opened.push([p, n]) } : null) }
  idx = 0; seed = { 1: 'edit' }
  const pageTree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(act(pageTree, 'edit-page').length, 1); assert.equal(act(pageTree, 'ask-kaby').length, 1)
  idx = 0; seed = { 1: 'edit' }
  const pdfTree = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby' }))
  assert.equal(act(pdfTree, 'edit-page').length, 0)
  act(pdfTree, 'edit-editor')[0].props.onClick()
  assert.deepEqual(opened, [['/u/report.pdf', 'report.pdf']])
  idx = 0; seed = { 1: 'edit' }
  const pngTree = render(el(ui.FileBar, { absolutePath: '/u/photo.png', sessionId: 'session-kaby' }))
  assert.deepEqual([act(pngTree, 'edit-editor').length, act(pngTree, 'ask-kaby').length], [0, 1])
  idx = 0; seed = {}
  const inOffice = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby', noEdit: true }))
  assert.deepEqual([kb(inOffice, 'preview-edit').length, kb(inOffice, 'preview-comment').length, kb(inOffice, 'preview-share').length], [0, 1, 1], 'above Office\'s editor: no second Edit')
  delete window.__KB_EDITORS__
})
await ok('Comment ▾ before the click explains where the comments go and asks for it; after, a whole file gets a box to write in', async () => {
  idx = 0; seed = { 1: 'comment' }
  const fresh = T.previews.entry('session-kaby', '/u/new.png')
  T.previews.set(fresh, { loaded: true })
  const t1 = render(el(ui.FileBar, { absolutePath: '/u/new.png', sessionId: 'session-kaby' }))
  assert.equal(act(t1, 'attach').length, 1)
  assert.ok(JSON.stringify(t1).includes('Tes commentaires partent dans cette conversation'))
  answers = { '/kybernos-maquettes/preview/attach': { ok: true, kind: 'file', id: 'f-111111111111', name: 'new.png' }, '/kybernos-maquettes/preview/state': { ok: true, attached: true, kind: 'file', id: 'f-111111111111', here: true, threads: [] } }
  fetched.length = 0
  await act(t1, 'attach')[0].props.onClick()
  assert.deepEqual(fetched[0], ['/kybernos-maquettes/preview/attach', { sessionId: 'session-kaby', path: '/u/new.png' }])
  assert.deepEqual([fresh.st.attached, fresh.st.kind, fresh.st.id], [true, 'file', 'f-111111111111'])
  idx = 0; seed = { 1: 'comment' }
  const t2 = render(el(ui.FileBar, { absolutePath: '/u/new.png', sessionId: 'session-kaby' }))
  assert.equal(kb(t2, 'preview-compose').length, 1)
  assert.equal(kb(t2, 'preview-comment').length, 1, 'the box does not share its data-kb with the bar\'s button')
  assert.equal(kb(t2, 'preview-comment-text').length, 1)
  assert.equal(act(t2, 'attach').length, 0)
})
await ok('a page\'s Comment panel offers pins on the page, and the way to its versions on the Mockups page', () => {
  const e = T.previews.entry('session-kaby', '/u/shop/index.html')
  T.previews.set(e, { attached: true, here: true, kind: 'page', id: 'shop-ab12cd', threads: [{ id: 'c1', status: 'draft', page: 'index.html', anchor: { label: 'Title' }, messages: [{ who: 'me', text: 'Bigger' }] }, { id: 'c2', status: 'draft', page: 'about.html', anchor: {}, messages: [{ who: 'me', text: 'x' }] }] })
  idx = 0; seed = { 1: 'comment' }
  const tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(act(tree, 'pins').length, 1); assert.equal(act(tree, 'open-maquettes').length, 1)
  assert.equal(kb(tree, 'maquettes-thread').length, 1, 'only this page\'s threads')
  assert.ok(JSON.stringify(act(tree, 'send')[0]).includes('Envoyer 1 commentaire à Kaby'))
})
await ok('Share says first what happens (uploaded to Kybernos Cloud, public link, 7 days; a page alone), and does nothing before the click', () => {
  idx = 0; seed = { 1: 'share' }
  fetched.length = 0
  const tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  const what = JSON.stringify(kb(tree, 'preview-share-what'))
  assert.ok(what.includes('Kybernos Cloud') && what.includes('7 jours') && what.includes('page HTML est montrée seule'))
  assert.equal(act(tree, 'share').length, 1)
  assert.equal(fetched.length, 0, 'nothing sent by opening the panel')
  assert.equal(T.SHARE_TTL_S, 604800)
})
await ok('the share flow: bytes, push to the account, link for 7 days, the server\'s web address; the errors in words', async () => {
  answers = {
    '/kybernos-maquettes/preview/share-bytes': { ok: true, name: 'report.pdf', mime: 'application/pdf', b64: 'JVBERg==' },
    '/kybernos-cloud/artifacts/push': { ok: true, artifact: { id: 'art-1' } },
    '/kybernos-cloud/shares/set': { ok: true, share: { slug: 'abcDEF1234567890abcdef' } },
    '/kybernos-cloud/server': { ok: true, server: { web: 'https://dev.example/' } },
  }
  fetched.length = 0
  const r = await T.shareFile('/u/report.pdf', 'session-kaby')
  assert.deepEqual(r.ok && r.link, 'https://dev.example/s/abcDEF1234567890abcdef')
  assert.deepEqual(fetched.map((f) => f[0]), ['/kybernos-maquettes/preview/share-bytes', '/kybernos-cloud/artifacts/push', '/kybernos-cloud/shares/set', '/kybernos-cloud/server'])
  assert.deepEqual(fetched[1][1], { content_b64: 'JVBERg==', filename: 'report.pdf', title: 'report.pdf', mime: 'application/pdf', session_id: 'session-kaby' })
  assert.deepEqual(fetched[2][1], { resource_type: 'artifact', resource_id: 'art-1', audience: 'link', expires_in: '604800' })
  answers['/kybernos-cloud/artifacts/push'] = { ok: false, connected: false }
  assert.equal((await T.shareFile('/u/report.pdf', 's')).error, 'not-connected')
  answers['/kybernos-cloud/artifacts/push'] = { ok: true, artifact: { id: 'art-1' } }
  answers['/kybernos-cloud/shares/set'] = (b) => (b.acknowledge_secrets === true ? { ok: true, share: { slug: 's1' } } : { ok: false, error: 'share_has_secrets', kinds: ['openai_key'] })
  const refused = await T.shareFile('/u/report.pdf', 's')
  assert.deepEqual([refused.error, refused.kinds], ['share_has_secrets', ['openai_key']])
  assert.equal((await T.shareFile('/u/report.pdf', 's', true)).ok, true, 'share anyway')
  assert.ok(T.shareError({ error: 'not-connected' }).includes('Kybernos Cloud'))
  answers['/kybernos-maquettes/preview/share-bytes'] = { ok: false, error: 'secret-place' }
  assert.ok(T.shareError(await T.shareFile('/u/.env', 's')).includes('clés'))
})
await ok('the editor in the preview says when its Edit mode starts and ends', async () => {
  const seen = []
  const r = await T.handleBridge({ kyEdit: 1, id: 1, type: 'edit-mode', on: true }, { editMode: (on) => seen.push(on) })
  assert.equal(r.ok, true); assert.deepEqual(seen, [true])
})
await ok('the HTML body opens the page by its path and answers only its own frame', () => {
  idx = 0; seed = { 1: { token: 't'.repeat(32), url: '/kybernos-maquettes/v/tok/index.html', page: 'index.html', registered: true, name: 'shop' } }
  const tree = render(el(ui.PageBody, { resourceAddress: 'dsh-resource://file/session/s/x', useResource: () => ({ value: { absolutePath: '/u/shop/index.html', version: '1' } }), sessionId: 'session-kaby' }))
  const frame = kb(tree, 'preview-frame')[0]
  assert.equal(frame.props.sandbox, 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox')
  assert.ok(!frame.props.sandbox.includes('allow-same-origin'))
  assert.equal(kb(tree, 'preview-page')[0].props['data-registered'], '1')
  idx = 0; seed = {}
  assert.equal(kb(render(el(ui.PageBody, { resourceAddress: '', sessionId: 's' })), 'preview-wait').length, 1)
})

await ok('in the chat, comments on a whole file are one card too, with no mockup to open and no version', () => {
  const m = T.commentsRule.match(compose({ folder: 'f-0123456789ab', name: 'report.pdf', dir: '/u/report.pdf', version: 0, kind: 'file', items: [{ id: 'c1', anchor: { whole: true }, text: 'Totals first' }] }), 0)
  assert.equal(m.data.items[0].label, '', 'no English label for the whole file')
  const card = render(T.buildChat({ createElement: el }).SentCard({ node: { data: m.data } }))
  assert.equal(act(card, 'open-mockup').length, 0)
  assert.ok(JSON.stringify(card).includes('« report.pdf »') && !JSON.stringify(card).includes('v0'))
})

console.log(failed === 0 ? `\nPREVIEW — ${pass} passed` : `\nPREVIEW — ${failed} failed, ${pass} passed`)
process.exit(failed === 0 ? 0 : 1)
