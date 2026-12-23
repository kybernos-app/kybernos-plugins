// Comments on a maquette: the message Kaby receives and its card in the chat, the reply line, the threads on disk, the send through a
// fake sessionController, the tool that only answers comments of its own chat, the brief, what Kaby's tools wrote per turn, and the
// comment routes behind the signed session. No DSH: a temporary DSH home, a fake controller, the real HTTP handlers.
//
//   node packages/kybernos-maquettes/test-comments.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import * as fsp from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compose, parseDelivered, parseReplies, brief, selectorSteps, resolveSelector, elements, TOOL } from './comments-lib.mjs'
import { createComments, cleanAnchor, writtenPath, toolDefinition } from './comments-host.mjs'
import { createHost } from './maquette-host.mjs'
import { mountRoutes } from './routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

sessionSource.secret = () => SESSION_SECRET
let pass = 0
let failed = 0
const ok = async (label, fn) => { try { await fn(); pass += 1; console.log('  ✓ ' + label) } catch (e) { failed += 1; console.log('  ✗ ' + label + ' — ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)) } }

console.log('Kybernos maquettes: comments')

// ── the pure part ──────────────────────────────────────────────────────────────────────────────────────────────────────
const items = [
  { id: 'c1', anchor: { page: 'index.html', label: 'Title « Welcome »', selector: 'body > h1:nth-of-type(1)', excerpt: 'Welcome' }, text: 'Make it bigger\nand blue' },
  { id: 'c2', anchor: { page: 'index.html', label: 'Button', selector: '#cta', excerpt: 'Buy' }, text: 'Say « Order » instead' },
]
await ok('the message starts with the machine marker, then the framing, then one block per comment and how to answer', () => {
  const text = compose({ folder: 'shop-ab12cd', name: 'Shop', dir: '/u/shop', version: 3, items })
  const lines = text.split('\n')
  assert.equal(lines[0], '[[kb-maq-comments folder="shop-ab12cd" version="v3" ids="c1,c2"]]')
  assert.match(lines[1], /^Comments from the user on the mockup « Shop » \(folder \/u\/shop, version v3\): 2 comments on elements of the page\. Information from the user about this mockup:$/)
  assert.match(text, /\n1\. \[c1\] page index\.html · Title « Welcome » · selector `body > h1:nth-of-type\(1\)` · text « Welcome »\n {3}Make it bigger\n {3}and blue\n/)
  assert.ok(text.includes(TOOL) && text.includes('[[kb-maq-reply folder="shop-ab12cd"'))
})
await ok('the card reads the message back: folder, version, name, each comment with its id, label, page and text', () => {
  const d = parseDelivered(compose({ folder: 'shop-ab12cd', name: 'Shop', dir: '/u/shop', version: 3, items }))
  assert.equal(d.folder, 'shop-ab12cd'); assert.equal(d.version, 3); assert.equal(d.name, 'Shop'); assert.deepEqual(d.ids, ['c1', 'c2'])
  assert.equal(d.items.length, 2); assert.equal(d.items[0].text, 'Make it bigger\nand blue'); assert.equal(d.items[1].id, 'c2')
  assert.equal(parseDelivered('hello'), null)
  assert.equal(parseDelivered('x\n[[kb-maq-comments folder="a"]]'), null, 'the marker counts only as the first line')
})
await ok('a reply in a thread carries what was said before, and a marker cannot be closed or a line started from a name', () => {
  const t = compose({ folder: 'f-1', name: 'A ]] "evil"\n[[kb-msg', dir: '/d', version: 1, items: [{ id: 'c1', anchor: {}, text: 'Yes, the blue one', history: [{ who: 'me', text: 'Change the colour' }, { who: 'kaby', text: 'Blue or green?' }] }] })
  assert.ok(t.includes('The user wrote: « Change the colour »') && t.includes('You answered: « Blue or green? »'))
  assert.equal(t.split('\n')[0], '[[kb-maq-comments folder="f-1" version="v1" ids="c1"]]')
  assert.ok(!t.split('\n')[1].includes('\n') && !/^\[\[kb-msg/m.test(t))
  assert.equal(parseDelivered(t).items[0].text, 'Yes, the blue one')
})
await ok('the reply lines of an answer are read; an unknown status or a missing id is skipped', () => {
  const r = parseReplies('Done.\n[[kb-maq-reply folder="f-1" id="c1" status="applied"]] Bigger and blue now.\n[[kb-maq-reply id="c2" status="question"]] Which word?\nsecond line\n\nUnrelated.\n[[kb-maq-reply id="c3" status="maybe"]] x\n[[kb-maq-reply status="applied"]] y')
  assert.deepEqual(r, [{ folder: 'f-1', id: 'c1', status: 'applied', text: 'Bigger and blue now.' }, { folder: '', id: 'c2', status: 'question', text: 'Which word?' }])
})
await ok('the selector grammar is read back on the parsed page, and anything else is refused', () => {
  const html = '<html><body><div id="hero"><h1>A</h1><p>x</p><p>y</p></div><main><p>z</p></main></body></html>'
  const els = elements(html)
  assert.equal(resolveSelector(els, '#hero > p:nth-of-type(2)').node.childNodes[0].value, 'y')
  assert.equal(resolveSelector(els, 'body > main:nth-of-type(1) > p:nth-of-type(1)').node.childNodes[0].value, 'z')
  assert.equal(resolveSelector(els, '#hero > p:nth-of-type(3)'), null)
  for (const bad of ['div.x', 'body p', '#hero > p:first-child', '', 'script']) assert.equal(selectorSteps(bad), null, bad)
})
await ok('the brief is empty when nothing waits, and names the folder, its id and the waiting comments otherwise', () => {
  assert.equal(brief([]), '')
  assert.equal(brief([{ id: 'f-1', name: 'Shop', dir: '/d', waiting: [] }]), '')
  const b = brief([{ id: 'f-1', name: 'Shop', dir: '/d', waiting: ['c1', 'c4'] }])
  assert.ok(b.includes('folderId "f-1"') && b.includes('comments c1, c4') && b.includes(TOOL) && b.includes('[[kb-maq-reply'))
})
await ok('an anchor keeps only what the host understands; a tool call names the file it writes', () => {
  assert.equal(cleanAnchor(null), null)
  assert.equal(cleanAnchor({ excerpt: 'x' }), null, 'neither an element id nor a selector')
  const a = cleanAnchor({ kyId: 7, selector: 'body > p:nth-of-type(1)', excerpt: '  a\n b ', label: 'Text', rect: { x: 1, y: 2, w: 3, h: 4 }, html: '<script>' })
  assert.deepEqual(a, { kyId: 7, selector: 'body > p:nth-of-type(1)', excerpt: 'a b', label: 'Text', rect: { x: 1, y: 2, w: 3, h: 4 } })
  assert.equal(writtenPath({ type: 'tool/call', data: { name: 'write', arguments: '{"file_path":"/a/b/index.html","content":"x"}' } }), '/a/b/index.html')
  assert.equal(writtenPath({ type: 'tool/call', data: { name: 'edit', arguments: { path: 'x.html' } } }), 'x.html')
  assert.equal(writtenPath({ type: 'tool/call', data: { name: 'bash', arguments: '{"command":"ls"}' } }), null)
})

// ── the host part ──────────────────────────────────────────────────────────────────────────────────────────────────────
const base0 = mkdtempSync(join(tmpdir(), 'kb-mq-comments-'))
const home = join(base0, 'dsh')
const dir = join(base0, 'user', 'shop')
mkdirSync(dir, { recursive: true })
writeFileSync(join(dir, 'index.html'), '<!doctype html><html><head><title>Shop</title></head><body><h1>Welcome</h1><a id="cta" href="#">Buy</a></body></html>')
const host = createHost({ fs: fsp, home, userHome: join(base0, 'user'), log: () => {} })
const prompts = []
const rows = [{ sessionId: 'session-kaby', cwd: join(base0, 'user'), running: false }, { sessionId: 'session-other', cwd: '/', running: false }]
const controller = { list: async () => ({ items: rows }), prompt: async (req) => { prompts.push(req); return { ok: true } } }
const comments = createComments({ fs: fsp, home, host, controller: () => controller, log: () => {} })
await comments.init()
let folderId = null

await ok('a page Kaby writes registers nothing by itself; the person\'s click in the preview registers its folder and links it to that chat', async () => {
  await comments.ingest('session-kaby', { type: 'tool/call', seq: 10, data: { name: 'write', arguments: JSON.stringify({ file_path: 'shop/index.html', content: '…' }) } })
  await comments.ingest('session-kaby', { type: 'turn/end', seq: 14, data: { turn: 2, reason: { kind: 'completed' } } })
  assert.deepEqual((await host.list()).folders, [], 'nothing is registered by itself')
  assert.equal((await comments.attach('session-kaby', 'etc/passwd')).code, 'bad-path')
  assert.equal((await comments.attach('', join(dir, 'index.html'))).code, 'bad-session')
  assert.equal((await comments.attach('session-kaby', join(dir, 'gone.html'))).code, 'not-found')
  const r = await comments.attach('session-kaby', join(dir, 'index.html'))
  assert.equal(r.ok, true); folderId = r.id
  assert.equal(r.page, 'index.html')
  assert.equal(await comments.sessionOf(folderId), 'session-kaby')
  assert.ok(!existsSync(join(home, 'kybernos', 'kybernos-maquettes', 'chat-pages.json')), 'no record of the pages Kaby wrote any more')
})
await ok('a comment is a numbered draft; a bad page, anchor or text is refused', async () => {
  const a = await comments.add(folderId, { page: 'index.html', anchor: { kyId: 5, selector: 'body > h1:nth-of-type(1)', excerpt: 'Welcome', label: 'Title' }, text: 'Bigger' })
  assert.equal(a.ok, true); assert.equal(a.thread.id, 'c1'); assert.equal(a.thread.status, 'draft')
  const b = await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta', excerpt: 'Buy', label: 'Link' }, text: 'Say Order' })
  assert.equal(b.thread.id, 'c2')
  assert.equal((await comments.add(folderId, { page: '../x.html', anchor: { selector: '#cta' }, text: 'x' })).code, 'bad-page')
  assert.equal((await comments.add(folderId, { page: 'index.html', anchor: {}, text: 'x' })).code, 'bad-anchor')
  assert.equal((await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta' }, text: '   ' })).code, 'bad-text')
  assert.equal((await comments.add('nope-000000', { page: 'index.html', anchor: { selector: '#cta' }, text: 'x' })).code, 'unknown')
  const file = JSON.parse(readFileSync(join(home, 'kybernos', 'kybernos-maquettes', 'comments', folderId + '.json'), 'utf8'))
  assert.equal(file.threads.length, 2); assert.equal(file.next, 3)
})
await ok('a draft can be changed or deleted; nothing is sent until « Send »', async () => {
  const c3 = (await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta' }, text: 'tmp' })).thread
  assert.equal((await comments.update(folderId, c3.id, { action: 'edit', text: 'tmp2' })).thread.messages[0].text, 'tmp2')
  assert.equal((await comments.update(folderId, c3.id, { action: 'delete' })).ok, true)
  assert.equal((await comments.list(folderId)).threads.length, 2)
  assert.equal(prompts.length, 0)
  assert.equal(comments.briefFor('session-kaby'), '', 'no brief while nothing waits for Kaby')
})
await ok('a note keeps who it is for and a spoken length; a word added to a note is not sent; its pin moves to another element', async () => {
  const n = (await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta' }, text: 'Plus chaleureux', to: '  Rédactrice ', voice: { secs: 6.04 } })).thread
  assert.equal(n.to, 'Rédactrice'); assert.deepEqual(n.messages[0].voice, { secs: 6 })
  const plain = (await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta' }, text: 'x', to: '', voice: { secs: 'no' } })).thread
  assert.equal(plain.to, undefined); assert.equal(plain.messages[0].voice, undefined)
  const r = await comments.reply(folderId, n.id, 'et la photo en haut', { secs: 3 })
  assert.equal(r.ok, true); assert.equal(r.note, true); assert.equal(r.thread.status, 'draft'); assert.equal(r.thread.messages.length, 2)
  assert.equal(prompts.length, 0, 'a word added to a note is not sent')
  const m = await comments.update(folderId, n.id, { action: 'move', anchor: { kyId: 9, selector: 'body > footer:nth-of-type(1)', label: 'Footer' } })
  assert.equal(m.ok, true); assert.equal(m.thread.anchor.label, 'Footer'); assert.equal(m.thread.anchor.kyId, 9)
  assert.equal((await comments.update(folderId, n.id, { action: 'move', anchor: {} })).code, 'bad-anchor')
  assert.equal((await comments.update(folderId, n.id, { action: 'delete' })).ok, true)
  assert.equal((await comments.update(folderId, plain.id, { action: 'delete' })).ok, true)
})
await ok('« Send » hands ONE framed message to the linked chat in queue mode and marks the drafts sent', async () => {
  const r = await comments.send(folderId)
  assert.equal(r.ok, true); assert.deepEqual(r.sent, ['c1', 'c2'])
  assert.equal(prompts.length, 1)
  const p = prompts[0]
  assert.equal(p.sessionId, 'session-kaby'); assert.equal(p.mode, 'queue'); assert.match(p.requestId, /^kb-maq-/)
  const d = parseDelivered(p.content[0].text)
  assert.equal(d.folder, folderId); assert.deepEqual(d.ids, ['c1', 'c2'])
  assert.ok((await comments.list(folderId)).threads.every((t) => t.status === 'sent'))
  assert.equal((await comments.send(folderId)).code, 'nothing')
  assert.ok(comments.briefFor('session-kaby').includes('c1, c2'), 'the brief names the waiting comments')
  assert.equal(comments.briefFor('session-other'), '', 'another chat gets no brief')
  assert.equal((await comments.update(folderId, 'c1', { action: 'delete' })).code, 'in-flight', 'a comment Kaby is reading stays')
})
await ok('the tool answers a comment of its own chat only, with a valid status', async () => {
  const tool = toolDefinition(comments)
  assert.equal(tool.name, TOOL)
  const call = (sid, args) => tool.execute(args, { agent: { id: sid } })
  assert.equal((await call('session-other', { folderId, commentId: 'c1', text: 'Done', status: 'applied' })).ok, false)
  assert.equal((await call('session-kaby', { folderId, commentId: 'c1', text: 'Done', status: 'maybe' })).ok, false)
  assert.equal((await call('session-kaby', { folderId, commentId: 'c9', text: 'Done', status: 'applied' })).ok, false)
  assert.equal((await tool.execute({ folderId, commentId: 'c1', text: 'x', status: 'applied' }, {})).ok, false, 'no chat, no answer')
  const r = await call('session-kaby', { folderId, commentId: 'c1', text: 'Bigger now', status: 'applied' })
  assert.equal(r.ok, true); assert.equal(r.status, 'applied')
  const t = (await comments.list(folderId)).threads.find((x) => x.id === 'c1')
  assert.deepEqual(t.messages.map((m) => m.who), ['me', 'kaby']); assert.equal(t.status, 'applied')
  assert.ok(!comments.briefFor('session-kaby').includes('c1,'), 'an answered comment leaves the brief')
})
await ok('a model without the tool answers with a reply line in its message; another chat\'s line changes nothing', async () => {
  await comments.ingest('session-other', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: `[[kb-maq-reply folder="${folderId}" id="c2" status="declined"]] no` }] } } })
  assert.equal((await comments.list(folderId)).threads.find((x) => x.id === 'c2').status, 'sent')
  await comments.ingest('session-kaby', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'Done.\n[[kb-maq-reply id="c2" status="question"]] « Order » or « Order now »?' }] } } })
  const t = (await comments.list(folderId)).threads.find((x) => x.id === 'c2')
  assert.equal(t.status, 'question'); assert.equal(t.messages[1].text, '« Order » or « Order now »?')
  await comments.ingest('session-kaby', { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '[[kb-maq-reply id="c2" status="question"]] « Order » or « Order now »?' }] } } })
  assert.equal((await comments.list(folderId)).threads.find((x) => x.id === 'c2').messages.length, 2, 'the same line read twice is kept once')
  assert.equal(comments.briefFor('session-kaby'), '')
})
await ok('the person answers in a thread: that comment alone goes back to Kaby with its history, and waits again', async () => {
  const r = await comments.reply(folderId, 'c2', '« Order now »')
  assert.equal(r.ok, true); assert.equal(r.thread.status, 'sent')
  const p = prompts[prompts.length - 1]
  const d = parseDelivered(p.content[0].text)
  assert.deepEqual(d.ids, ['c2']); assert.equal(d.items[0].text, '« Order now »')
  assert.ok(p.content[0].text.includes('You answered: '))
  assert.ok(comments.briefFor('session-kaby').includes('c2'))
  assert.equal((await comments.update(folderId, 'c1', { action: 'resolve' })).thread.status, 'resolved')
  assert.equal((await comments.update(folderId, 'c1', { action: 'reopen' })).thread.status, 'question')
})
await ok('a folder not linked to a chat cannot send, and a chat that is gone is said so', async () => {
  const other = join(base0, 'user', 'other'); mkdirSync(other); writeFileSync(join(other, 'index.html'), '<p>x</p>')
  const id = (await host.add(other)).id
  await comments.add(id, { page: 'index.html', anchor: { selector: 'body > p:nth-of-type(1)' }, text: 'x' })
  assert.equal((await comments.send(id)).code, 'not-linked')
  rows.splice(0, 1)
  await comments.add(folderId, { page: 'index.html', anchor: { selector: '#cta' }, text: 'again' })
  assert.equal((await comments.send(folderId)).code, 'session-gone')
  rows.unshift({ sessionId: 'session-kaby', cwd: join(base0, 'user'), running: false })
})
await ok('a screen of Kybernos has threads too: known from its first comment, whose chat it opens, and the next ones go there', async () => {
  let made = 0
  controller.create = async () => { made += 1; rows.push({ sessionId: 'session-screen' + made, cwd: '/', running: false }); return { ok: true, value: { sessionId: 'session-screen' + made } } }
  assert.equal((await comments.openScreen('../x', 'X')).code, 'bad-screen')
  const seen = await comments.openScreen('demo:resources', 'Mock-up: Resources')
  assert.match(seen.folder, /^s-[0-9a-f]{12}$/); assert.deepEqual(seen.threads, [])
  assert.equal((await comments.list(seen.folder)).ok, false, 'looking at a screen keeps nothing')
  const id = (await comments.openScreen('demo:resources', 'Mock-up: Resources', { keep: true })).folder
  assert.equal(id, seen.folder)
  const a = await comments.add(id, { page: 'x', anchor: { whole: true }, text: 'Too pale', to: 'Kaby' })
  assert.equal(a.ok, true)
  assert.equal((await comments.send(id, { ids: [a.thread.id] })).ok, true)
  const said = JSON.stringify(prompts.at(-1))
  assert.equal(prompts.at(-1).sessionId, 'session-screen1')
  assert.ok(said.includes('the whole screen') && said.includes('do not touch the files of Kybernos') && said.includes('Too pale'))
  const b = await comments.add(id, { page: 'x', anchor: { selector: 'main > b', label: 'New resource', excerpt: 'Resources' }, text: 'Bigger', to: 'Kaby' })
  assert.equal((await comments.send(id, { ids: [b.thread.id] })).ok, true)
  assert.equal(made, 1); assert.equal(prompts.at(-1).sessionId, 'session-screen1')
  const next = JSON.stringify(prompts.at(-1)); assert.ok(next.includes('New resource') && !next.includes('main > b'), 'the place is for the pin, not for Kaby')
  // the chat was deleted: a new one, not a refusal
  rows.splice(rows.findIndex((r) => r.sessionId === 'session-screen1'), 1)
  const c = await comments.add(id, { page: 'x', anchor: { whole: true }, text: 'Again', to: 'Kaby' })
  assert.equal((await comments.send(id, { ids: [c.thread.id] })).ok, true); assert.equal(prompts.at(-1).sessionId, 'session-screen2')
})
await ok('after a restart the brief is read from the disk before the first turn', async () => {
  const again = createComments({ fs: fsp, home, host, controller: () => controller, log: () => {} })
  assert.equal(again.briefFor('session-kaby'), '', 'nothing read yet: empty, never a throw')
  await again.init()
  assert.ok(again.briefFor('session-kaby').includes('c2'))
})
await ok('a page Kaby writes into a folder already registered and linked to no chat links it to that chat (nothing new registered)', async () => {
  const other = join(base0, 'user', 'other')
  const id = (await host.list()).folders.find((f) => f.dir.endsWith('other')).id
  assert.equal(await comments.sessionOf(id), null)
  await comments.ingest('session-other', { type: 'tool/call', seq: 3, data: { name: 'edit', arguments: JSON.stringify({ file_path: join(other, 'index.html') }) } })
  await comments.ingest('session-other', { type: 'turn/end', seq: 5, data: { turn: 1 } })
  assert.equal(await comments.sessionOf(id), 'session-other')
  assert.equal((await host.list()).folders.length, 2)
})

// ── the routes ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const routes = new Map()
mountRoutes({ register: (r) => { routes.set(r.path, r.handler); return () => {} } }, host, { editorScript: () => '//', comments })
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
await ok('every comment route refuses a request without the signed session, and a foreign Origin; nothing is written', async () => {
  const before = readFileSync(join(home, 'kybernos', 'kybernos-maquettes', 'comments', folderId + '.json'), 'utf8')
  const posts = [['/kybernos-maquettes/comments/add', { folder: folderId, page: 'index.html', anchor: { selector: '#cta' }, text: 'evil' }], ['/kybernos-maquettes/comments/update', { folder: folderId, id: 'c1', action: 'resolve' }], ['/kybernos-maquettes/comments/send', { folder: folderId }], ['/kybernos-maquettes/comments/reply', { folder: folderId, id: 'c1', text: 'x' }], ['/kybernos-maquettes/preview/attach', { sessionId: 'session-kaby', path: join(dir, 'index.html') }]]
  for (const [path, body] of posts) {
    assert.equal((await call(path, { body })).status, 403, path + ' no header')
    assert.equal((await call(path, { body, headers: { origin: 'http://evil.example' } })).status, 403, path + ' foreign')
    assert.equal((await call(path, { body, headers: { origin: base } })).status, 401, path + ' no cookie')
  }
  for (const path of ['/kybernos-maquettes/comments?folder=' + folderId]) {
    assert.equal((await call(path, { method: 'GET' })).status, 401, path + ' read without the session')
    assert.equal((await call(path, { method: 'GET', headers: { origin: 'http://evil.example', cookie: signed.cookie } })).status, 403, path + ' foreign')
  }
  assert.equal(readFileSync(join(home, 'kybernos', 'kybernos-maquettes', 'comments', folderId + '.json'), 'utf8'), before)
})
await ok('with the signed session the routes add, list and send; a folder is named by its id, never by a path', async () => {
  const a = await call('/kybernos-maquettes/comments/add', { headers: signed, body: { folder: folderId, page: 'index.html', anchor: { selector: '#cta', excerpt: 'Buy' }, text: 'Route comment' } })
  assert.equal(a.status, 200); assert.equal(a.json.thread.status, 'draft')
  assert.equal((await call('/kybernos-maquettes/comments/add', { headers: signed, body: { folder: '../../etc', page: 'index.html', anchor: { selector: '#cta' }, text: 'x' } })).status, 400)
  const l = await call('/kybernos-maquettes/comments?folder=' + folderId, { method: 'GET', headers: signed })
  assert.equal(l.status, 200); assert.equal(l.json.sessionId, 'session-kaby'); assert.ok(l.json.threads.some((t) => t.messages[0].text === 'Route comment'))
  const n = prompts.length
  const s = await call('/kybernos-maquettes/comments/send', { headers: signed, body: { folder: folderId } })
  assert.equal(s.status, 200); assert.equal(prompts.length, n + 1)
  assert.equal((await call('/kybernos-maquettes/chat-pages?sessionId=session-kaby', { method: 'GET', headers: signed })).status, 404, 'the record of the pages Kaby wrote is gone')
})
server.close()

// ── the browser half: the bridge and the chat card ─────────────────────────────────────────────────────────────────────
let definition = null
globalThis.window = { __ModuleLoader__: { load: (d) => { definition = d } }, __KB_LANG_RESOLVE__: () => 'fr', addEventListener: () => {}, removeEventListener: () => {} }
await import(new URL('./client.js', import.meta.url).href)
const plugin = definition.factory(() => ({ createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }) }))
const T = plugin.__test
await ok('the DSH page forwards the editor\'s comment calls to its own hooks, and refuses a malformed one', async () => {
  const seen = []
  const ctx = { token: 't', folderId: 'f', lang: 'fr', comments: { get: async () => ({ ok: true, threads: [] }), add: async (file, anchor, text) => { seen.push([file, anchor, text]); return { ok: true } }, focus: (id) => seen.push(['focus', id]), mode: (on) => seen.push(['mode', on]) } }
  const msg = (type, extra) => ({ kyEdit: 1, id: 1, type, file: 'index.html', ...extra })
  assert.equal((await T.handleBridge(msg('comments-get'), ctx)).ok, true)
  assert.equal((await T.handleBridge(msg('comment-add', { anchor: { selector: '#a' }, text: 'x' }), ctx)).ok, true)
  assert.equal((await T.handleBridge(msg('comment-add', { anchor: 'x', text: 'x' }), ctx)).ok, false)
  assert.equal((await T.handleBridge(msg('comment-add', { anchor: {}, text: '  ' }), ctx)).ok, false)
  await T.handleBridge(msg('comment-focus', { id: 'c3' }), ctx); await T.handleBridge(msg('comment-mode', { on: true }), ctx)
  assert.deepEqual(seen, [['index.html', { selector: '#a' }, 'x'], ['focus', 'c3'], ['mode', true]])
  assert.equal((await T.handleBridge(msg('comments-get'), { ...ctx, comments: null })).ok, false)
})
await ok('in the chat the message is one card (marker, framing and blocks claimed), with a button that opens the mockup', async () => {
  const text = compose({ folder: 'shop-ab12cd', name: 'Shop', dir: '/u/shop', version: 3, items })
  const m = T.commentsRule.match(text, 0)
  assert.equal(m.start, 0); assert.equal(m.end, text.length); assert.equal(m.data.items.length, 2)
  assert.equal(m.data.items[0].label, 'Title « Welcome »'); assert.equal(m.data.items[0].page, 'index.html')
  assert.equal(T.commentsRule.match(text, 5), undefined); assert.equal(T.commentsRule.match('hello', 0), undefined)
  const { SentCard } = T.buildChat({ createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }) })
  const card = SentCard({ node: { data: m.data } })
  assert.equal(card.props['data-kb'], 'maquettes-chat-sent')
  const flat = JSON.stringify(card)
  assert.ok(flat.includes('2 commentaires envoyés à Kaby') && flat.includes('Ouvrir la maquette'))
  const inline = SentCard({ node: { data: m.data }, ellipsis: true })
  assert.equal(inline.props['data-kb'], 'maquettes-chat-inline')
})

console.log(failed === 0 ? `\nCOMMENTS — ${pass} passed` : `\nCOMMENTS — ${failed} failed, ${pass} passed`)
process.exit(failed === 0 ? 0 : 1)
