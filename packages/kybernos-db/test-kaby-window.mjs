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
function page ({ db = 'base', chat = true, app = 'products', answer = { ok: true, session: 'ses-1', made: true }, takes = () => true } = {}) {
  const el = new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => '' : el), set: () => true, apply: () => el })
  const out = { asked: [], drafts: [], fresh: [], rooms: [], toasts: [], taken: [] }
  const later = []
  const box = vm.createContext({
    QS: new URLSearchParams(chat ? 'chat=1' : ''), DB: db, APP: { id: app, name: app === 'products' ? 'Products' : app }, S: { page: 'doc' }, A: {}, PARTS: { after: [] }, CM: [], BR: null, D: () => ({ key: 'product', plural: 'Products' }),
    $: () => null, $$: () => [], small: () => false, innerWidth: 1200, cKey: () => 'list', wider: () => null, bTools: () => '', T: (x) => x, kt: (fr, en) => en, h: (x) => x, ic: () => '', why: (r) => r.error, isBoard: () => false, draw () {}, drawSide () {}, cOpen: () => [],
    document: { body: el, addEventListener () {} }, location: { origin: 'http://here' }, localStorage: { getItem: () => null, setItem () {} }, requestAnimationFrame () {}, setTimeout: (f) => later.push(f),
    api: async (m, u, b) => { out.asked.push([m, u, b]); return typeof answer === 'function' ? answer() : answer }, toast: (t) => out.toasts.push(t), cTake: (s) => out.taken.push(s),
    addEventListener () {}, host: (name) => ({ __KB_DRAFT__: (s, t) => { out.drafts.push([s, t]); return takes() }, __KB_ASK__: (t) => out.fresh.push(t) })[name],
  })
  box.window = box
  box.parent = chat ? { postMessage: (m, to) => out.rooms.push([m, to]) } : box
  box.bPicking = (on) => { box.BR = on ? { t: '', q: '', el: null, all: false, k: '' } : null }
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

test('standalone Products keeps its compact picker and options without a host chat', () => {
  const p = page({ chat: false, app: 'products' })
  p.run('let BSEEN = false; A.brush()')
  assert.equal(p.run('kabyTabs()'), '')
  assert.equal(p.run('kabyModes()'), '')
  assert.equal(p.run('kabySelecting()'), true)
  assert.match(p.run('kabyTools()'), /data-a="kabyMore"/)
  assert.doesNotMatch(p.run('kabyTools()'), /kabyview:chat|kwpick/)
  assert.match(p.run('kwStrip()'), /Click a card, column or field/)
  assert.doesNotMatch(p.run('kwStrip()'), /class="cmb"/)
  p.run('A.kabyview("com")')
  assert.equal(p.run('kabySelecting()'), false)
  assert.equal(p.run('KW.tab'), 'com')
  assert.deepEqual([p.asked.length, p.rooms.length, p.taken.length], [0, 0, 0])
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
  assert.match(p.run('kabyModes()'), /kwpick" aria-pressed="false"/)
  p.run('A.kwpick()')
  assert.match(p.run('kwStrip()'), /Click a card, column or field/)
  assert.match(p.run('kabyModes()'), /kwpick" aria-pressed="true"/)
  p.run('BR.t = "Status"; BR.q = "Rename this"; A.kabyview("chat")')
  assert.equal(p.run('kabySelecting()'), false)
  p.run('A.kwpick()')
  assert.equal(p.run('BR.q'), 'Rename this')
  assert.match(p.run('kabyTools()'), /kabyMore/)
  assert.equal(p.run('kabyTabs()'), '')
  p.run("A.kabyview('com')")
  assert.equal(p.run('BR'), null)
  assert.equal(p.run('KW.tab'), 'com')
  assert.equal(p.run('kabyModes()'), '')
  assert.match(p.run('kabyTools()'), /kabyview:chat/)
  p.run("A.kabyview('chat')")
  assert.match(p.run('kabyModes()'), /data-a="kwpick"/)
  p.run('A.kwpick()')
  assert.equal(p.run('BR.q'), 'Rename this')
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

test('a generic DB app gets the chat mode switch, explicit selection, hints and one editor', async () => {
  const p = page({ app: 'sales' })
  p.run('let BSEEN = false; A.kabyopen()')
  await settle()
  assert.equal(p.run('KW.tab'), 'chat')
  assert.equal(p.run('BR'), null)
  assert.equal(p.run('kabySelecting()'), false)
  assert.equal(p.asked.length, 1)
  assert.equal(p.run('kabyChat()'), true)
  const modes = p.run('kabyModes()')
  assert.match(modes, /class="kaby-modes"/)
  assert.equal((modes.match(/data-a="kabyview:chat"/g) || []).length, 1)
  assert.match(modes, /data-a="kabyview:chat" aria-pressed="true"/)
  assert.match(modes, /data-a="kwpick" aria-pressed="false"/)
  assert.match(modes, /Select element/)
  p.run('A.kwpick()')
  assert.equal(p.run('kabySelecting()'), true)
  assert.match(p.run('kabyModes()'), /data-a="kwpick" aria-pressed="true"/)
  const hint = p.run('kwStrip()')
  assert.match(hint, /class="kaby-hint" role="status"/)
  assert.match(hint, /Click a card, column or field on the page, then describe the change\./)
  assert.doesNotMatch(hint, /<textarea/)
  assert.match(hint, /data-a="bwhole"/)
  assert.match(p.run('isBoard = () => true; const BOARDS = {}, bkey = () => "home"; kwStrip()'), /data-a="badd"/)
  p.run('isBoard = () => false')
  p.run('small = () => true')
  assert.match(p.run('kwStrip()'), /Tap a card, column or field, then describe the change\./)
  p.run('small = () => false; BR.t = "Stage"; BR.q = "Rename this field"')
  const editor = p.run('kwStrip()')
  assert.equal((editor.match(/<textarea/g) || []).length, 1)
  assert.match(editor, /id="brq"/)
  assert.match(editor, /data-a="bnote"[^>]*>.*Save note/)
  assert.match(editor, /data-a="brgo"/)
  assert.match(p.run('kabyModes()'), /data-a="kwpick" aria-pressed="true"/)
  p.run('A.kabyview("chat")')
  assert.equal(p.run('kabySelecting()'), false)
  assert.equal(p.run('KW.tab'), 'chat')
  p.run('A.kwpick()')
  assert.equal(p.run('BR.t'), 'Stage')
  assert.equal(p.run('BR.q'), 'Rename this field')
  assert.equal(p.run('KW.tab'), 'chat')
  assert.deepEqual(p.asked.map(([, , body]) => body.op), ['open'])
  assert.equal(p.taken.length, 0)
  assert.equal(p.drafts.length, 0)
  assert.equal(p.fresh.length, 0)
})

test('a recycled target must not inherit a draft; a retained target restores editor focus', () => {
  const p = page({ app: 'crm' })
  p.run(`let node = { isConnected: true, name: 'Stage', path: [1, 3] }, focused = 0;
    const bName = e => e.name, pathOf = e => e.path;
    $ = s => s === '#main' ? { contains: e => e === node } : s === '#brq' ? { focus: () => focused++ } : null;
    A.kwpick(); Object.assign(BR, { t: 'Stage', el: node, path: [1, 3], q: 'Draft' }); A.kabyview('chat'); A.kwpick()`)
  assert.equal(p.run('focused'), 1)
  assert.equal(p.run('BR.q'), 'Draft')
  p.run(`A.kabyview('chat'); node.name = 'City'; A.kwpick()`)
  assert.equal(p.run('BR.q'), '')
  p.run(`Object.assign(BR, { t: 'City', el: node, path: [1, 3], q: 'Draft' }); A.kabyview('chat'); node.path = [2, 3]; A.kwpick()`)
  assert.equal(p.run('BR.q'), '')
  assert.equal(p.run('focused'), 1)
})

test('keyboard shortcuts distinguish typing, composed text, removal, picker exit and close', () => {
  const src = read('screens/comment.js')
  const events = [], ctx = { BR: null, KW: { open: true }, popAt: null, kwShut: () => events.push('close'),
    bPicking: on => events.push(on), A: { brush: () => events.push('toggle'), brgo: () => events.push('submit'), bshut: () => events.push('remove') },
    document: { addEventListener: (type, f) => { ctx.keydown = f } }, $: id => id === '#dlg' ? { open: false } : ctx.editor }
  vm.runInNewContext(src.slice(src.indexOf("document.addEventListener('keydown'"), src.indexOf('/* ---------- a tip')), ctx)
  const press = (key, id = '', extra = {}) => ctx.keydown({ key, target: { id, matches: () => !!id }, preventDefault () {}, stopImmediatePropagation () {}, ...extra })
  press('c'); press('C', 'brq'); press('c', '', { ctrlKey: true }); press('Enter', 'brq', { isComposing: true }); press('Enter', 'brq', { shiftKey: true }); press('Enter', 'brq')
  ctx.BR = {}; ctx.editor = true; press('Escape', 'brq'); ctx.editor = false; press('Escape'); ctx.BR = null; press('Escape')
  assert.deepEqual(events, ['toggle', 'submit', 'remove', false, 'close'])
})

test('the generic draft resets on navigation, secondary tabs and close, and never auto-sends', async () => {
  const p = page({ app: 'crm' })
  p.run('let BSEEN = false, pageKey = "list"; cKey = () => pageKey; A.brush()')
  await settle()
  p.run('A.kwpick(); BR.t = "Stage"; BR.q = "Rename this field"; A.kabyview("chat")')
  assert.equal(p.run('KW.paused.key'), 'list')
  assert.equal(p.run('KW.tab'), 'chat')
  p.run('pageKey = "other"; A.kwpick()')
  assert.equal(p.run('KW.paused'), null)
  assert.equal(p.run('BR.t'), '')
  assert.equal(p.run('BR.q'), '')
  p.run('BR.el = { isConnected: false }; BR.t = "Stage"; BR.q = "Detached"; A.kabyview("chat"); A.kwpick()')
  assert.equal(p.run('KW.paused'), null)
  assert.equal(p.run('BR.q'), '')
  p.run('BR.el = null; BR.t = "Stage"; BR.q = "Leave to comments"; A.kwtab("com")')
  assert.equal(p.run('KW.tab'), 'com')
  assert.equal(p.run('BR'), null)
  assert.equal(p.run('KW.paused'), null)
  p.run('A.kabyview("chat"); A.kwpick()')
  assert.equal(p.run('BR.q'), '')
  p.run('BR.t = "Stage"; BR.q = "Close draft"; A.kabyview("chat")')
  assert.equal(p.run('KW.paused.key'), 'other')
  p.run('A.kwshut()')
  assert.equal(p.run('KW.paused'), null)
  assert.equal(p.run('KW.open'), false)
  p.run('A.brush()')
  await settle()
  p.run('A.kwpick()')
  assert.equal(p.run('BR.q'), '')
  assert.equal(p.asked.length, 1)
  assert.equal(p.taken.length, 0)
  assert.equal(p.drafts.length, 0)
  assert.equal(p.fresh.length, 0)
})

test('eligible apps keep one Chat control, Comments Actions Knowledge tabs, and kwShut restores the new launcher', async () => {
  const p = page({ app: 'sales' })
  p.run('let BSEEN = false; APP.rules = true; A.brush()')
  await settle()
  const tabs = p.run('kabyTabs()')
  assert.doesNotMatch(tabs, /kwtab:chat/)
  assert.match(tabs, /data-a="kwtab:com"/)
  assert.match(tabs, /data-a="kwtab:actions"/)
  assert.match(tabs, /data-a="kwtab:know"/)
  assert.match(tabs, /role="tab"/)
  assert.equal((p.run('kabyModes()').match(/data-a="kabyview:chat"/g) || []).length, 1)
  p.run(`window.focused = []; innerWidth = 1200;
    $ = s => s === '#side [data-a="kabyopen"]' ? { getClientRects: () => [1], focus: () => window.focused.push(s) } : null;
    A.kwshut()`)
  assert.deepEqual(JSON.parse(JSON.stringify(p.run('window.focused'))), ['#side [data-a="kabyopen"]'])
  p.run(`window.focused = []; KW.open = true;
    $ = s => s === '#main .burger' ? { focus: () => window.focused.push(s) } : null;
    A.kwshut()`)
  assert.deepEqual(JSON.parse(JSON.stringify(p.run('window.focused'))), ['#main .burger'])
  const k = page({ db: '', app: 'skills' })
  assert.equal(k.run('kabyChat()'), false)
  assert.equal(k.run('kabyModes()'), '')
  assert.equal(k.run('kabyTabs()'), '')
  const n = page({ chat: false })
  assert.equal(n.run('kabyChat()'), false)
  assert.equal(n.run('kabyModes()'), '')
  assert.doesNotMatch(n.run('kabyTabs()'), /kwtab:chat/)
})

test('mode tooltips stay above the embedded host chat and inside the frame', () => {
  const src = read('screens/comment.js')
  const position = vm.runInNewContext(src.slice(src.indexOf('function tipPosition('), src.indexOf('function tipOn(')) + '\ntipPosition', { innerWidth: 332, innerHeight: 740 })
  const [x, y] = position({ top: 105, bottom: 141, left: 164, width: 140 }, 220, 42, { left: 0, right: 332, top: 150, bottom: 740, height: 590 }, false)
  assert.ok(x >= 0 && x + 220 <= 332 && y >= 0 && y + 42 <= 105)
})

test('the labelled Kaby launcher follows Home, leads without Home and is wired to the generic action', () => {
  const source = read('screens/app.js')
  const start = source.indexOf('/* ---------- Kaby launcher ---------- */')
  const end = source.indexOf('function drawSide()', start)
  assert.ok(start >= 0 && end > start)
  const h = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const ic = (n) => `<svg data-ic="${n}"></svg>`
  const ctx = vm.createContext({ h, ic })
  vm.runInContext(source.slice(start, end) + '\nthis.api = { kabyLaunch, kabySideRows }', ctx)
  const launch = ctx.api.kabyLaunch('Ask Kaby', 2, false, false)
  assert.match(launch, /^<button type="button" class="kaby-launch(?: on| wink)*"/)
  assert.match(launch, /data-a="kabyopen"/)
  assert.match(launch, /aria-label="Ask Kaby"/)
  assert.match(launch, /title="Ask Kaby"/)
  assert.match(launch, /<svg data-ic="kaby-comment"><\/svg><span class="kaby-launch-label">Ask Kaby<\/span><b class="cnt">2<\/b>/)
  assert.deepEqual([...ctx.api.kabySideRows([{ html: '<home>', home: true }, { html: '<list>' }], launch)], ['<home>', launch, '<list>'])
  assert.deepEqual([...ctx.api.kabySideRows([{ html: '<a>', home: false }, { html: '<b>' }], launch)], [launch, '<a>', '<b>'])
  assert.deepEqual([...ctx.api.kabySideRows([{ html: '<home>', home: true }], '')], ['<home>'])
  assert.match(source, /data-a="kabyopen"/)
  assert.match(read('screens/kaby.js'), /kabyopen:\s*\(\)\s*=>\s*A\.brush\(\)/, 'the launcher action is wired')
  assert.doesNotMatch(read('screens/app.js'), /products-screen/)
  assert.doesNotMatch(read('screens/kaby.js'), /productChat|products-screen/)
})
