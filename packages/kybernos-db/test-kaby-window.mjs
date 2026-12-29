// The window of Kaby (screens/kaby.js): when it can be shown, what it sends and what it only writes, where it says the chat goes, and the two rooms of the page around it (client.js, ScreenFrame).
// The scripts run for real; the page draws nothing and the chat is a stand-in. The real layout is tried in a browser.
//
//   node packages/kybernos-db/test-kaby-window.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const read = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8')
const settle = () => new Promise((r) => setTimeout(r, 5))

test('action tips clear the host chat, including on narrow screens and next to the sidebar', () => {
  const source = read('screens/comment.js')
  const position = vm.runInNewContext(source.slice(source.indexOf('function tipPosition('), source.indexOf('function tipOn(')) + '\ntipPosition', { innerWidth: 1104, innerHeight: 872 })
  const note = { left: 14, right: 190, top: 205, bottom: 241, width: 176, height: 36 }
  const chat = { top: 254, left: 0, right: 369, bottom: 854, height: 600 }
  assert.deepEqual([...position(note, 250, 27)], [6, 247])
  assert.deepEqual([...position(note, 250, 27, chat)], [6, 172])
  const side = { ...note, left: 375, right: 411, width: 36, top: 300, bottom: 336 }
  assert.ok(position(side, 250, 27, chat)[0] > chat.right)
  const mobile = vm.runInNewContext(`(${position})`, { innerWidth: 390, innerHeight: 845 })
  assert.deepEqual([...mobile({ ...note, left: 245, right: 375, width: 130 }, 250, 27, { ...chat, right: 390 })], [134, 172])
})

/** The window alone, with what app.js gives it. `chat`: opened by the page around it; `answer`: what the host says to `open`; `takes`: what the message box says to a draft. */
function page ({ db = 'base', app = 'products', chat = true, answer = { ok: true, session: 'ses-1', made: true }, takes = () => true } = {}) {
  const el = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => '' : el), set: () => true, apply: () => el })
  const out = { asked: [], drafts: [], fresh: [], rooms: [], toasts: [], taken: [] }
  const later = []
  const box = vm.createContext({
    QS: new URLSearchParams(chat ? 'chat=1' : ''), DB: db, APP: { id: app, name: app === 'products' ? 'Products' : 'Sales' }, S: { page: 'doc' }, A: {}, PARTS: { after: [] }, CM: [], BR: null, D: () => ({ key: 'product', plural: 'Products' }),
    $: () => null, $$: () => [], small: () => false, T: (x) => x, kt: (fr, en) => en, h: (x) => x, ic: () => '', why: (r) => r.error, isBoard: () => false, draw () {}, drawSide () {}, cOpen: () => [],
    document: { body: el, addEventListener () {} }, location: { origin: 'http://here' }, localStorage: { getItem: () => null, setItem () {} }, requestAnimationFrame () {}, setTimeout: (f) => later.push(f),
    api: async (m, u, b) => { out.asked.push([m, u, b]); return typeof answer === 'function' ? answer() : answer }, toast: (t) => out.toasts.push(t), cTake: (s) => out.taken.push(s),
    addEventListener () {}, host: (name) => ({ __KB_DRAFT__: (s, t) => { out.drafts.push([s, t]); return takes() }, __KB_ASK__: (t) => out.fresh.push(t) })[name],
  })
  box.window = box
  box.parent = chat ? { postMessage: (m, to) => out.rooms.push([m, to]) } : box
  vm.runInContext(read('screens/kaby.js') + '\ndrawKw = () => {}', box)
  return { ...out, run: (code) => vm.runInContext(code, box), wait: () => { for (const f of later.splice(0)) f() } }
}

test('docked Kaby keeps navigation and clamps the saved width without losing it', () => {
  const p = page()
  assert.equal(p.run('kwBounds(1400, 0).width'), 380)
  assert.equal(p.run('kwBounds(901, 650).width'), 320)
  assert.equal(p.run('kwBounds(2200, 900).width'), 800)
  p.run(`innerWidth = 1400; const grip = { setAttribute () {}, setPointerCapture () {} };
    document.createElement = () => grip; kwGrip({ offsetWidth: 380, append () {} });
    grip.onpointerdown({ button: 0, isPrimary: true, pointerId: 1, clientX: 385 });
    grip.onpointerup({ pointerId: 1, clientX: 505 })`)
  assert.equal(p.run('innerWidth = 980; kwSize(grip)'), 380)
  assert.equal(p.run('innerWidth = 1400; kwSize(grip)'), 500)
  assert.equal(p.run('grip.ondblclick(); kwSize(grip)'), 380)
  assert.match(read('screens/screens.css'), /body\.kwon:not\(\.kwdock\) #side\{display:none\}/)
})

test('without a chat the caller is told, and keeps its own way; a place can still be noted', () => {
  const p = page({ chat: false })
  assert.equal(p.run("kaby({ text: 'Hello' })"), false)
  assert.equal(p.run('importWithKaby()'), false)
  assert.equal(p.run('KW.open'), false)
  assert.equal(p.run("kaby({ at: { screen: 'Rules' }, label: 'Rules' })"), true)
  assert.equal(p.run('KW.tab'), 'com', 'a window without a chat shows the comments')
  assert.deepEqual([p.asked.length, p.rooms.length], [0, 0])
})

test('the knowledge of a module is escaped, read only without the right to write, and never shown for another database', async () => {
  let edit = true
  const p = page({ answer: () => ({ ok: true, on: false, edit, skills: [], items: [{ id: 'k1', kind: 'memory', text: '<img>', by: 'Nora', at: 1 }] }) })
  p.run("LANG = 'en'; h = (s) => String(s).replace(/</g, '&lt;')")
  await p.run('knowLoad()')
  assert.deepEqual(JSON.parse(JSON.stringify(p.asked)), [['POST', '/module-knowledge', { db: 'base', app: 'products', action: 'list' }]])
  assert.match(p.run('knowPanel()'), /Not shared with Kaby[\s\S]*data-a="kntoggle"[\s\S]*&lt;img>[\s\S]*data-a="knremove:k1"/)
  edit = false; await p.run('knowLoad()')
  assert.doesNotMatch(p.run('knowPanel()'), /data-a=/)
  p.run("DB = 'other'")
  assert.doesNotMatch(p.run('knowPanel()'), /img/)
})

test('Products opens in chat, waits for explicit selection and keeps the draft separate', async () => {
  const p = page()
  p.run('let BSEEN = false; const cKey = () => "products/list"; function bPicking(on) { BR = on ? { t: "", q: "" } : null } A.brush()')
  await settle()
  assert.equal(p.run('kwIcon'), 'sparkles')
  assert.equal(p.run('BR'), null)
  assert.equal(p.run('kwStrip()'), '')
  assert.match(p.run('productModes()'), /kwpick" aria-pressed="false"/)
  p.run('A.kwpick()')
  assert.match(p.run('kwStrip()'), /Click a card, column or field/)
  assert.match(p.run('productModes()'), /kwpick" aria-pressed="true"/)
  p.run('BR.t = "Status"; BR.q = "Rename this"; A.productChatView("chat")')
  assert.equal(p.run('productSelecting()'), false)
  p.run('A.kwpick()')
  assert.equal(p.run('BR.q'), 'Rename this')
  assert.match(p.run('productChatTools()'), /productChatMore/)
  p.run("A.productChatView('com')")
  assert.equal(p.run('BR'), null)
  assert.equal(p.run('KW.tab'), 'com')
  p.run("A.productChatView('chat')")
  assert.match(p.run('productModes()'), /data-a="kwpick"/)
  assert.deepEqual(p.asked.map(([, , body]) => body.op), ['open'])
  assert.equal(p.taken.length, 0)
})

test('the words go in the message box after the skill, once the chat is there, and are never sent', async () => {
  let ready = false
  const p = page({ takes: () => ready })
  assert.equal(p.run("kaby({ text: 'Bring this in: ', skill: 'app-import' })"), true)
  assert.deepEqual(p.drafts, [], 'not before the chat is known')
  await settle()
  assert.deepEqual(JSON.parse(JSON.stringify(p.asked)), [['POST', '/comment', { db: 'base', op: 'open', app: 'products', name: 'Products' }]])
  ready = true; p.wait()
  assert.deepEqual(p.drafts.at(-1), ['ses-1', '/app-import Bring this in: '])
  const n = p.drafts.length; p.wait()
  assert.equal(p.drafts.length, n, 'written once')
  assert.deepEqual([p.taken, p.fresh], [[], []])
  p.run("kaby({ text: 'Again' })"); await settle()
  assert.equal(p.asked.length, 1, 'the chat is asked for once')
})

test('about a place, the words wait in the window; they leave at once only when the caller says they were read', () => {
  const p = page()
  p.run("kaby({ at: { object: 'product', record: 'r1' }, label: 'Mug', text: 'Shorter title', skill: 'x' })")
  assert.deepEqual(JSON.parse(p.run('JSON.stringify(KW.ask)')), { at: { object: 'product', record: 'r1' }, label: 'Mug', q: 'Shorter title', q0: 13, skill: 'x' })
  assert.deepEqual([p.taken, p.drafts], [[], []])
  p.run("kaby({ at: { object: 'product' }, label: 'Products', text: 'Sort them', send: true })")
  assert.deepEqual(p.taken, [true])
  p.run('kwShut()')
  assert.deepEqual([p.run('KW.ask'), p.run('KW.open')], [null, false])
})

test('a chat that cannot be reached is said, can be tried again, and the words are not lost', async () => {
  let up = false
  const p = page({ answer: () => (up ? { ok: true, session: 'ses-2' } : { ok: false, error: 'no_chat' }) })
  p.run("kaby({ text: 'Hello' })"); await settle()
  assert.equal(p.run('KW.st'), 'bad')
  assert.deepEqual(p.fresh, ['Hello'], 'they open a new chat of their own')
  up = true; p.run('A.kwagain()'); await settle()
  assert.deepEqual([p.run('KW.st'), p.run('KW.sid')], ['on', 'ses-2'])
})

test('the page around is told of the room of Kaby, hidden once the window is shut, and only on this address', async () => {
  const p = page()
  p.run('kaby()'); await settle(); p.run('kwShut()')
  const [m, to] = p.rooms.at(-1)
  assert.equal(to, 'http://here')
  assert.deepEqual(JSON.parse(JSON.stringify(m)), { kbScreenChat: { session: 'ses-1', view: 'chat', show: false }, room: 'kaby' })
})

test('ScreenFrame keeps two rooms, one for a ticket and one for Kaby, and hears its own frame only', async () => {
  let def = null; const heard = []
  const win = { __ModuleLoader__: { load: (d) => { def = d } }, __KB_LANG_RESOLVE__: () => 'en', addEventListener: (k, f) => { if (k === 'message') heard.push(f) }, removeEventListener () {}, location: { origin: 'http://here' }, innerHeight: 900 }
  globalThis.window = win
  globalThis.document = { documentElement: { clientWidth: 1200 } }
  await import('./client.js')
  const cells = []; let i = 0; const frame = {}
  const React = {
    Fragment: 'f', createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat() }), useMemo: (f) => f(), useCallback: (f) => f, useLayoutEffect () {},
    useState: (v) => { const k = i++; if (!(k in cells)) cells[k] = v; return [cells[k], (n) => { cells[k] = typeof n === 'function' ? n(cells[k]) : n }] },
    useRef: () => { const k = i++; cells[k] ??= { current: { contentWindow: frame, getBoundingClientRect: () => ({ top: 0 }) } }; return cells[k] },
    useEffect: (f) => { const k = i++; if (!cells[k]) { cells[k] = true; f() } },
  }
  const made = def.factory(() => React).__test.build(React).parts.ScreenFrame
  const Chat = () => null
  const draw = () => { i = 0; return made({ url: '/x', chat: { Chat, runtime: {} } }).kids.slice(1).filter(Boolean).map((s) => [s.props['data-kb'], s.kids[0].props.sessionId, s.props.style.visibility === 'visible', s.props.style.left]) }
  assert.deepEqual(draw(), [])
  const say = (data, more = {}) => { for (const f of heard) f({ source: frame, origin: 'http://here', data, ...more }) }
  const at = (session, x) => ({ session, view: 'chat', show: true, x, y: 0, w: 300, h: 400 })
  say({ kbScreenChat: at('ticket', 10) }); say({ kbScreenChat: at('app', 700), room: 'kaby' })
  const both = [['screen-chat', 'ticket', true, 10], ['kaby-chat', 'app', true, 700]]
  assert.deepEqual(draw(), both)
  say({ kbScreenChat: at('evil', 0), room: 'kaby' }, { source: {} }); say({ kbScreenChat: at('evil', 0) }, { origin: 'http://there' })
  assert.deepEqual(draw(), both)
  say({ kbScreenChat: { session: 'app', view: 'chat', show: false }, room: 'kaby' })
  assert.deepEqual(draw(), [both[0], ['kaby-chat', 'app', false, 700]], 'hidden where it was, with what was being typed')
  say({ kbScreenChat: null, room: 'kaby' })
  assert.deepEqual(draw(), [both[0]])
})

test('an app without a database has the chat alone: no comments, and what is said of a part of the page goes in the message', async () => {
  const p = page({ db: '' })
  assert.equal(p.run("kaby({ text: 'Make a skill: ' })"), true); await settle()
  assert.deepEqual(JSON.parse(JSON.stringify(p.asked)), [['POST', '/comment', { db: '', op: 'open', app: 'products', name: 'Products' }]])
  assert.deepEqual(p.drafts, [['ses-1', 'Make a skill: ']])
  p.run("KW.ask = { at: {}, label: 'List', q: '', q0: 0 }")
  assert.doesNotMatch(p.run('kwStrip()'), /bnote/)
  assert.match(p.run('kwStrip()'), /Put in the message/)
  assert.match(read('screens/comment.js'), /if \(KALONE\) \{[^\n]*kaby\(\{ text: t, skill \}\)/)
  assert.equal(page().run('KALONE'), false)
  // the chat takes the focus when it opens: only a click in it ends the pointing
  assert.doesNotMatch(read('screens/kaby.js'), /addEventListener\('blur'/); assert.match(read('screens/kaby.js'), /out\.addEventListener\('pointerdown', leave, true\)/)
})

test('other apps still open without starting the picker and reuse the session', async () => {
  const p = page({ app: 'sales' })
  p.run('let BSEEN = false; A.brush()')
  await settle()
  assert.equal(p.run('KW.tab'), 'chat')
  assert.equal(p.run('kwDocked()'), true)
  assert.equal(p.run('BR'), null)
  assert.equal(p.asked.length, 1)
  assert.equal(p.taken.length, 0)
  p.run('small = () => true')
  assert.equal(p.run('kwDocked()'), false)
  p.run('A.kwshut(); A.brush()')
  assert.equal(p.asked.length, 1)
})
