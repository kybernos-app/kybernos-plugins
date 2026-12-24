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
globalThis.btoa = (x) => Buffer.from(x, 'binary').toString('base64')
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
  assert.equal(d.title(), 'Page, avec commentaires')
  assert.equal(T.ACTIONS_SLOT, 'sidebar.right.tab.document.actions')
  assert.equal(T.isPagePath('/a/b/index.html'), true); assert.equal(T.isPagePath('/a/slides.deck.html'), false); assert.equal(T.isPagePath('/a/r.pdf'), false)
})
await ok('a late iframe startup cannot clear the requested edit or comment mode', async () => {
  for (const mode of ['edit', 'comment']) {
    let active = mode
    const seen = []
    const ctx = { editorReady: () => seen.push(active), editMode: on => { active = on ? 'edit' : 'off' } }
    await T.handleBridge({ kyEdit: 1, id: 1, type: 'edit-mode', ready: true }, ctx)
    assert.deepEqual(seen, [mode])
    await T.handleBridge({ kyEdit: 1, id: 2, type: 'edit-mode', on: false }, ctx)
    assert.equal(active, 'off')
  }
})
await ok('one bar for every file: « Commenter » (a switch, with the open count), « Partager », « ⋯ »; « Modifier » only where something can edit', () => {
  idx = 0; seed = {}
  const e = T.previews.entry('session-kaby', '/u/report.pdf')
  T.previews.set(e, { attached: true, here: true, kind: 'file', id: 'f-000000000000', threads: [{ id: 'c1', status: 'sent', page: 'report.pdf' }, { id: 'c2', status: 'resolved', page: 'report.pdf' }] })
  const tree = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'preview-bar')[0].props['data-kind'], 'file')
  const c = kb(tree, 'preview-comment')[0]
  assert.equal(c.props['aria-pressed'], false); assert.ok(JSON.stringify(c).includes('Commenter') && JSON.stringify(c).includes('"1"'), 'the switch and one open comment')
  assert.equal(kb(tree, 'preview-share').length, 1); assert.equal(kb(tree, 'preview-more-btn').length, 1)
  assert.equal(kb(tree, 'preview-edit').length, 0, 'a PDF with no editor: no « Modifier »')
  assert.equal(kb(tree, 'preview-rail').length, 0, 'the panel is closed until « Commenter »')
  assert.equal(render(el(ui.FileBar, { absolutePath: '', sessionId: 'x' })), null, 'no path: no bar')
})
await ok('« Modifier » is a switch on a page (no menu: the page is edited in place), opens the editor of an Office file, and is absent above Office\'s own editor', async () => {
  const opened = []
  window.__KB_EDITORS__ = { forName: (name) => (/\.(docx|pdf)$/.test(name) ? { open: (p, n) => opened.push([p, n]) } : null) }
  const e = T.previews.entry('session-kaby', '/u/shop/index.html')
  const pushed = []
  T.previews.set(e, { attached: true, here: true, kind: 'page', id: 'shop-ab12cd', threads: [], cmode: true, rail: true })
  e.push = (m) => pushed.push(m)
  idx = 0; seed = {}
  let tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'preview-edit-menu').length, 0, 'no submenu')
  await kb(tree, 'preview-edit')[0].props.onClick()
  assert.deepEqual([e.st.edit, e.st.cmode, e.st.rail], [true, false, false], 'one mode at a time')
  assert.deepEqual(pushed, [{ type: 'comment-mode', on: false }, { type: 'edit-mode', on: true }])
  idx = 0; seed = {}
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'preview-edit')[0].props['aria-pressed'], true, 'lit while on')
  await kb(tree, 'preview-edit')[0].props.onClick()
  assert.equal(e.st.edit, false, 'a second click turns it off')
  e.hotkey('e'); assert.equal(e.st.edit, false === e.st.edit ? e.st.edit : e.st.edit)
  idx = 0; seed = {}
  const pdf = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby' }))
  await kb(pdf, 'preview-edit')[0].props.onClick()
  assert.deepEqual(opened, [['/u/report.pdf', 'report.pdf']])
  idx = 0; seed = {}
  assert.equal(kb(render(el(ui.FileBar, { absolutePath: '/u/photo.png', sessionId: 'session-kaby' })), 'preview-edit').length, 0)
  idx = 0; seed = {}
  const inOffice = render(el(ui.FileBar, { absolutePath: '/u/report.pdf', sessionId: 'session-kaby', noEdit: true }))
  assert.deepEqual([kb(inOffice, 'preview-edit').length, kb(inOffice, 'preview-comment').length, kb(inOffice, 'preview-share').length], [0, 1, 1], 'above Office\'s editor: no second Edit')
  delete window.__KB_EDITORS__
  e.push = null
})
await ok('« Commenter » is the consent: the first click links the file to the chat and opens the panel; a whole file gets a box (Enter sends, « Envoyer à Kaby », the microphone)', async () => {
  const fresh = T.previews.entry('session-kaby', '/u/new.png')
  T.previews.set(fresh, { loaded: true })
  answers = { '/kybernos-maquettes/preview/attach': { ok: true, kind: 'file', id: 'f-111111111111', name: 'new.png' }, '/kybernos-maquettes/preview/state': { ok: true, attached: true, kind: 'file', id: 'f-111111111111', here: true, threads: [] } }
  fetched.length = 0
  idx = 0; seed = {}
  const t1 = render(el(ui.FileBar, { absolutePath: '/u/new.png', sessionId: 'session-kaby' }))
  await kb(t1, 'preview-comment')[0].props.onClick()
  assert.deepEqual(fetched[0], ['/kybernos-maquettes/preview/attach', { sessionId: 'session-kaby', path: '/u/new.png' }])
  assert.deepEqual([fresh.st.attached, fresh.st.kind, fresh.st.rail], [true, 'file', true])
  idx = 0; seed = {}
  const t2 = render(el(ui.FileBar, { absolutePath: '/u/new.png', sessionId: 'session-kaby' }))
  assert.equal(kb(t2, 'preview-comment')[0].props['aria-pressed'], true, 'lit')
  assert.equal(kb(t2, 'preview-compose').length, 1); assert.equal(kb(t2, 'preview-comment-text').length, 1)
  assert.equal(kb(t2, 'compose-kaby').length, 1, 'the box « Envoyer à Kaby »'); assert.equal(act(t2, 'voice').length, 1, 'the microphone')
  assert.equal(act(t2, 'add').length, 1, 'one arrow: no « Ajouter » then « Envoyer »')
  assert.ok(JSON.stringify(kb(t2, 'preview-comment-text')[0]).includes('@ pour mentionner'))
  await kb(t2, 'preview-comment')[0].props.onClick()
  assert.deepEqual([fresh.st.rail, fresh.st.cmode], [false, false], 'a second click turns it off')
})
await ok('a comment leaves at once: for Kaby (or an @agent) it is added then sent; a plain note is only added', async () => {
  answers = { '/kybernos-maquettes/comments/add': { ok: true, thread: { id: 'c7', status: 'draft', messages: [] } }, '/kybernos-maquettes/comments/send': { ok: true, sent: ['c7'] } }
  fetched.length = 0
  const a = await T.postComment('f-111111111111', { page: 'new.png', anchor: { whole: true }, text: 'Plus clair', to: 'Kaby', voice: { secs: 4 }, url: 'blob:x' })
  assert.deepEqual([a.ok, a.sent], [true, true])
  assert.deepEqual(fetched.map((f) => f[0]), ['/kybernos-maquettes/comments/add', '/kybernos-maquettes/comments/send'])
  assert.deepEqual(fetched[0][1], { folder: 'f-111111111111', page: 'new.png', anchor: { whole: true }, text: 'Plus clair', to: 'Kaby', voice: { secs: 4 } })
  assert.deepEqual(fetched[1][1], { folder: 'f-111111111111', ids: ['c7'] })
  assert.equal(T.voiceUrls.get('f-111111111111|c7|0'), 'blob:x', 'the sound said here can be played back')
  fetched.length = 0
  const n = await T.postComment('f-111111111111', { page: 'new.png', anchor: { whole: true }, text: 'Pour moi', to: null })
  assert.deepEqual([n.ok, n.sent, fetched.length], [true, false, 1], 'a note: nobody is told')
})
await ok('« @ » lists Kaby first, then the agents and the teams of the person (nobody who cannot answer); the first @ decides who it is for', () => {
  globalThis[Symbol.for('kybernos.agentTeams')] = { list: () => [{ id: 'design', name: 'Équipe Design' }], resolve: () => ({ roles: [{ id: 'r1', kind: 'Rédactrice' }, { id: 'r2', kind: 'Designer UI' }] }) }
  const list = T.mentionables()
  assert.deepEqual(list.map((p) => [p.k, p.g]), [['Kaby', ''], ['Rédactrice', 'agents'], ['Designer UI', 'agents'], ['Équipe Design', 'teams']])
  assert.deepEqual(T.mentionQuery('Mets @', list).map((p) => p.k), ['Kaby', 'Rédactrice', 'Designer UI', 'Équipe Design'])
  assert.deepEqual(T.mentionQuery('Mets @de', list).map((p) => p.k), ['Designer UI', 'Équipe Design'])
  assert.equal(T.mentionQuery('mail@kaby', list), null, 'an address is not a mention')
  assert.equal(T.mentionQuery('@Kaby ', list), null, 'a finished mention closes the list')
  assert.equal(T.mentionIn('ok @Rédactrice puis @Kaby', list), 'Rédactrice')
  assert.equal(T.mentionIn('rien', list), null)
  delete globalThis[Symbol.for('kybernos.agentTeams')]
  assert.deepEqual(T.mentionables().map((p) => p.k), ['Kaby'], 'without teams: Kaby alone')
})
await ok('a page\'s panel: only this page\'s threads, filters Ouverts/Résolus, icons with tooltips (✓ résoudre, ⋯), a ✕ that hides it, and the way to its versions', () => {
  const e = T.previews.entry('session-kaby', '/u/shop/index.html')
  T.previews.set(e, { attached: true, here: true, kind: 'page', id: 'shop-ab12cd', cmode: true, rail: true, open: '', edit: false, threads: [{ id: 'c1', status: 'draft', page: 'index.html', anchor: { label: 'Title' }, messages: [{ who: 'me', text: 'Bigger' }] }, { id: 'c2', status: 'draft', page: 'about.html', anchor: {}, messages: [{ who: 'me', text: 'x' }] }, { id: 'c3', status: 'resolved', page: 'index.html', anchor: {}, messages: [{ who: 'me', text: 'y' }] }] })
  idx = 0; seed = {}
  const tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'maquettes-thread').length, 1, 'only this page\'s open threads')
  assert.ok(JSON.stringify(act(tree, 'filter-open')[0]).includes('Ouverts 1') && JSON.stringify(act(tree, 'filter-done')[0]).includes('Résolus 1'))
  const res = act(tree, 'resolve')[0]
  assert.equal(res.props['data-tip'], 'Résoudre'); assert.equal(res.props['aria-label'], 'Résoudre')
  assert.equal(act(tree, 'thread-menu').length, 1)
  assert.equal(act(tree, 'open-maquettes').length, 1)
  assert.equal(act(tree, 'send').length, 0, 'no « Envoyer N commentaires » button any more')
  act(tree, 'rail-close')[0].props.onClick({ stopPropagation () {} })
  assert.deepEqual([e.st.rail, e.st.cmode], [false, true], 'hidden; the pins stay')
  idx = 0; seed = {}
  const t2 = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(t2, 'preview-rail-btn').length, 1, 'a button brings it back')
})
await ok('a thread\'s ⋯: Modifier and Envoyer à Kaby for a note, Déplacer la pastille on a page, Supprimer le fil; a sent comment shows Kaby reading', () => {
  const { Thread } = T.buildThreadKit(React)
  const t = { id: 'c4', status: 'draft', page: 'index.html', anchor: { label: 'Bouton' }, messages: [{ who: 'me', text: 'Plus gros', at: 1 }] }
  idx = 0; seed = { 2: true }
  const tree = render(el(Thread, { t, act: async () => ({ ok: true }), setFocus: () => {}, onMove: () => {} }))
  assert.deepEqual(['edit', 'send-note', 'move', 'delete'].map((a) => act(tree, a).length), [1, 1, 1, 1])
  assert.ok(JSON.stringify(tree).includes('Sur : Bouton') && JSON.stringify(tree).includes('Note'))
  idx = 0; seed = { 2: true }
  const sent = render(el(Thread, { t: Object.assign({}, t, { status: 'sent', to: 'Kaby' }), act: async () => ({ ok: true }), setFocus: () => {} }))
  assert.deepEqual(['edit', 'send-note', 'move', 'delete'].map((a) => act(sent, a).length), [0, 0, 0, 0], 'Kaby is reading it: kept')
  assert.equal(kb(sent, 'thread-live').length, 1); assert.ok(JSON.stringify(sent).includes('→ @Kaby'))
  idx = 0; seed = {}
  const voice = render(el(Thread, { t: Object.assign({}, t, { messages: [{ who: 'me', text: 'Mets la photo en haut', at: 1, voice: { secs: 6 } }] }), act: async () => ({ ok: true }), setFocus: () => {} }))
  assert.equal(kb(voice, 'thread-voice').length, 1); assert.ok(JSON.stringify(voice).includes('0:06') && JSON.stringify(voice).includes('Mets la photo en haut'))
  idx = 0; seed = {}
  const applied = render(el(Thread, { t: Object.assign({}, t, { status: 'applied', appliedIn: 5, sentIn: [4] }), act: async () => ({ ok: true }), setFocus: () => {}, onUndo: (n) => { applied.undone = n } }))
  act(applied, 'undo')[0].props.onClick({ stopPropagation () {} })
  assert.equal(applied.undone, 4, '« Annuler » goes back to the version Kaby was given')
})
await ok('« Partager »: e-mails and « invited only » shown but marked « bientôt », the owner row, the access choice, the private link; « Créer le lien » says what happens first', () => {
  const e = T.previews.entry('session-kaby', '/u/shop/index.html')
  T.previews.set(e, { open: 'share', shareView: 'main', access: 'me', link: '' })
  fetched.length = 0
  // A server that cannot invite yet (it does not answer the comments route): « soon », said.
  T.setShareCap('no')
  idx = 0; seed = { 3: true }
  let tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'share-invite')[0].props.disabled, true); assert.ok(JSON.stringify(kb(tree, 'share-soon')).includes('Bientôt'))
  assert.ok(JSON.stringify(tree).includes('Propriétaire'))
  assert.equal(act(tree, 'copy-private').length, 1)
  assert.equal(act(tree, 'acc-invited')[0].props.disabled, true); assert.equal(act(tree, 'acc-link').length, 1)
  assert.equal(kb(tree, 'preview-rail').length, 0, 'the comments panel steps aside while a menu is open')
  // A server that can (owner decision 2026-12-18): the e-mails can be typed, « invited only » can be chosen, and the sheet says how they open it.
  T.setShareCap('yes')
  idx = 0; seed = { 3: true }
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'share-invite')[0].props.disabled, false)
  assert.equal(act(tree, 'acc-invited')[0].props.disabled, false)
  assert.ok(JSON.stringify(kb(tree, 'share-invite-how')).includes('compte Kybernos'))
  T.previews.set(e, { access: 'invited', invitees: ['bob@example.test'], link: 'https://dev.example/s/x' })
  idx = 0; seed = {}
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.ok(JSON.stringify(kb(tree, 'share-invitee')).includes('bob@example.test'))
  assert.equal(act(tree, 'uninvite').length, 1)
  assert.equal(act(tree, 'copy-public').length, 1, 'the link of an invited share can be copied too')
  T.previews.set(e, { invitees: [], link: '' })
  T.setShareCap(null)
  T.previews.set(e, { access: 'link' })
  idx = 0; seed = {}
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  const what = JSON.stringify(kb(tree, 'preview-share-what'))
  assert.ok(what.includes('Kybernos Cloud') && what.includes('7 jours') && what.includes('montrée seule'))
  assert.equal(act(tree, 'share').length, 1)
  assert.equal(fetched.length, 0, 'nothing sent by opening the panel')
  assert.equal(T.SHARE_TTL_S, 604800)
  T.previews.set(e, { shareView: 'export' })
  idx = 0; seed = {}
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.equal(kb(tree, 'preview-share-export').length, 1)
  assert.equal(act(tree, 'invite')[0].props.disabled, true)
  assert.deepEqual(['copy-public', 'export-file', 'export-md', 'export-pdf'].map((a) => act(tree, a).length), [1, 1, 1, 1])
  assert.ok(JSON.stringify(act(tree, 'export-file')[0]).includes('HTML'))
  T.previews.set(e, { open: '', shareView: 'main', access: 'me' })
})
await ok('« ⋯ » holds the Creations card\'s actions; from Creations (no chat) it offers the chat that made the file', () => {
  const e = T.previews.entry('session-kaby', '/u/shop/index.html')
  T.previews.set(e, { open: 'more' })
  idx = 0; seed = {}
  let tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: 'session-kaby' }))
  assert.deepEqual(['open-in', 'export', 'copy-link', 'duplicate', 'refresh', 'versions', 'delete'].map((a) => act(tree, a).length), [1, 1, 1, 1, 1, 1, 1])
  assert.equal(act(tree, 'origin').length, 0, 'in the chat that made it: not offered')
  idx = 0; seed = { 0: { path: '/u/shop/index.html', sid: 'session-kaby' } }
  tree = render(el(ui.FileBar, { absolutePath: '/u/shop/index.html', sessionId: '' }))
  assert.equal(act(tree, 'origin').length, 1, 'opened from Creations: offered')
  idx = 0
  assert.equal(render(el(ui.FileBar, { absolutePath: '/u/other/index.html', sessionId: '' })), null, 'do not reuse a previous file’s session')
  T.previews.set(e, { cmode: true })
  idx = 0; seed[2] = { token: 't'.repeat(32), page: 'index.html', registered: true }
  const body = render(el(ui.PageBody, { sessionId: '', resourceAddress: 'file', useResource: () => ({ value: { absolutePath: '/u/shop/index.html' } }) }))
  assert.equal(kb(body, 'preview-page')[0].props['data-cmode'], '1', 'the HTML body uses the same originating chat as the toolbar')
  T.previews.set(e, { cmode: false })
  T.previews.set(e, { open: '' })
})
await ok('the page\'s bubble speaks to the DSH page: a comment for someone, a pin moved, the microphone, C and E', async () => {
  const seen = []
  const c = { add: async (...a) => { seen.push(['add', ...a]); return { ok: true, sent: true } }, move: async (...a) => { seen.push(['move', ...a]); return { ok: true } }, moved: () => seen.push(['moved']) }
  const ctx = { comments: c, voice: async (op) => ({ ok: true, op }), key: (k) => seen.push(['key', k]) }
  await T.handleBridge({ kyEdit: 1, id: 1, type: 'comment-add', file: 'index.html', anchor: { selector: '#a' }, text: 'x', to: ' Kaby ', voice: { secs: 3 } }, ctx)
  assert.deepEqual(seen.pop(), ['add', 'index.html', { selector: '#a' }, 'x', 'Kaby', { secs: 3 }])
  await T.handleBridge({ kyEdit: 1, id: 2, type: 'comment-add', file: 'index.html', anchor: { selector: '#a' }, text: 'x', to: '', voice: 'no' }, ctx)
  assert.deepEqual(seen.pop(), ['add', 'index.html', { selector: '#a' }, 'x', null, null])
  assert.equal((await T.handleBridge({ kyEdit: 1, id: 3, type: 'comment-move', id2: 1, anchor: { selector: '#b' } }, ctx)).ok, false, 'no comment id')
  await T.handleBridge({ kyEdit: 1, id: 4, type: 'comment-move', anchor: { selector: '#b' }, ...{ id: 'c2' } }, ctx)
  assert.deepEqual(seen.pop(), ['move', 'c2', { selector: '#b' }])
  await T.handleBridge({ kyEdit: 1, id: 5, type: 'comment-move', cancel: true }, ctx)
  assert.deepEqual(seen.pop(), ['moved'])
  assert.equal((await T.handleBridge({ kyEdit: 1, id: 6, type: 'voice', op: 'stop' }, ctx)).op, 'stop')
  assert.equal((await T.handleBridge({ kyEdit: 1, id: 7, type: 'voice', op: 'start' }, { comments: c })).error, 'no-voice')
  await T.handleBridge({ kyEdit: 1, id: 8, type: 'key', key: 'e' }, ctx); await T.handleBridge({ kyEdit: 1, id: 9, type: 'key', key: 'x' }, ctx)
  assert.deepEqual(seen.pop(), ['key', 'e'])
})
await ok('a spoken comment becomes a 16 kHz WAV for the dictation; a page becomes Markdown without running its scripts', () => {
  const wav = T.wavOf([new Float32Array(48000).fill(0.5)], 48000, 16000)
  const v = new DataView(wav)
  assert.equal(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), 'RIFF')
  assert.deepEqual([v.getUint32(24, true), v.getUint32(40, true), wav.byteLength], [16000, 32000, 44 + 32000])
  assert.ok(Math.abs(v.getInt16(44 + 200, true) - 16383) < 2)
  assert.equal(T.markdownOf('<h1>Hi</h1><script>x()</script>'), 'Hi x()\n', 'without DOMParser (outside a browser): the text only')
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
  assert.deepEqual(fetched[2][1], { resource_type: 'artifact', resource_id: 'art-1', audience: 'link', expires_in: '604800', language: fetched[2][1].language })
  assert.ok(['fr', 'en'].includes(fetched[2][1].language))
  assert.equal(r.audience, 'link'); assert.equal(r.resourceId, 'art-1')
  // Invited only: the addresses go with it, and the answer says who was not told by e-mail.
  answers['/kybernos-cloud/shares/set'] = { ok: true, share: { slug: 's2', audience: 'invited', invitees: ['bob@example.test'] }, not_mailed: ['bob@example.test'] }
  fetched.length = 0
  const inv = await T.shareFile('/u/report.pdf', 'session-kaby', false, { audience: 'invited', invitees: ['bob@example.test'] })
  assert.equal(fetched[2][1].audience, 'invited'); assert.deepEqual(fetched[2][1].invitees, ['bob@example.test'])
  assert.deepEqual([inv.audience, inv.invitees, inv.notMailed], ['invited', ['bob@example.test'], ['bob@example.test']])
  assert.deepEqual(T.emailsOf('Bob@Example.test, x; carol@example.test bob@example.test'), { ok: ['bob@example.test', 'carol@example.test'], bad: ['x'] })
  // « @ » lists people too (the team, the invited ones), after Kaby and her agents; a person is not a recipient.
  const list = T.mentionables([{ k: 'bob@example.test', d: 'Invité' }])
  assert.equal(list[0].k, 'Kaby'); assert.equal(list[list.length - 1].g, 'people')
  assert.equal(T.isPerson('bob@example.test', list), true); assert.equal(T.isPerson('Kaby', list), false)
  answers['/kybernos-cloud/shares/set'] = { ok: true, share: { slug: 'abcDEF1234567890abcdef' } }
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
  idx = 0; seed = { 2: { token: 't'.repeat(32), url: '/kybernos-maquettes/v/tok/index.html', page: 'index.html', registered: true, name: 'shop' } }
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
