// kybernos-mobile, Settings › Remote control: what it draws when the status poll fails (audit A5-08), and its states.
//   node packages/kybernos-mobile/test-remote-ui.mjs
// A tiny synchronous renderer (useState / useRef / useCallback / useEffect) stands in for React so the real components run.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const SOURCE = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), 'client.js'), 'utf8')

// ── the renderer ──────────────────────────────────────────────────────────────
const timers = []
globalThis.setInterval = (f) => { timers.push(f); return timers.length }
globalThis.clearInterval = () => {}
const makeRenderer = () => {
  const store = new Map()
  let current = null
  let dirty = false
  const slot = () => { const k = current.i; current.i += 1; if (current.hooks[k] === undefined) current.hooks[k] = {}; return current.hooks[k] }
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }),
    useState: (init) => {
      const s = slot()
      if (!('v' in s)) s.v = typeof init === 'function' ? init() : init
      return [s.v, (n) => { const nv = typeof n === 'function' ? n(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; dirty = true } }]
    },
    useRef: (init) => { const s = slot(); if (!('r' in s)) s.r = { current: init }; return s.r },
    useCallback: (f, deps) => { const s = slot(); if (!same(s.deps, deps)) { s.deps = deps; s.f = f } return s.f },
    useEffect: (f, deps) => { const s = slot(); if (s.deps === undefined || !same(s.deps, deps)) { s.deps = deps; current.effects.push(() => { if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = f() }) } },
  }
  const seen = new Set()
  const expand = (node, path) => {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (typeof node.type === 'function') {
      const key = path + '/' + node.type.name + (node.props.key !== undefined ? '#' + node.props.key : '')
      seen.add(key)
      let inst = store.get(key)
      if (inst === undefined) { inst = { hooks: [], i: 0, effects: [] }; store.set(key, inst) }
      inst.i = 0; inst.effects = []
      current = inst
      const out = node.type({ ...node.props, children: node.kids })
      const effects = inst.effects
      const tree = expand(out, key)
      for (const e of effects) e()
      return tree
    }
    return { tag: node.type, props: node.props, kids: node.kids.map((k, n) => expand(k, path + '.' + n)).filter((k) => k !== null) }
  }
  const textOf = (t) => (t === null ? '' : typeof t === 'string' ? t : (t.kids || []).map(textOf).join(' '))
  const find = (t, pred) => { if (t === null || typeof t === 'string') return null; if (pred(t)) return t; for (const k of t.kids) { const f = find(k, pred); if (f !== null) return f } return null }
  const mount = (rootEl) => {
    const view = { tree: null }
    const pass = () => { seen.clear(); view.tree = expand(rootEl, 'root'); for (const [k, inst] of store) if (!seen.has(k)) { inst.hooks.forEach((h) => { if (typeof h.cleanup === 'function') h.cleanup() }); store.delete(k) } }
    pass()
    // everything that was scheduled (state changes, fetches) has landed
    view.settle = async () => { for (let n = 0; n < 12; n += 1) { await new Promise((r) => setImmediate(r)); if (dirty) { dirty = false; pass() } } }
    view.text = () => textOf(view.tree)
    view.find = (pred) => find(view.tree, pred)
    return view
  }
  return { React, mount }
}

// ── the page under test ───────────────────────────────────────────────────────
const GOOD = { ok: true, available: true, running: true, connected: true, configured: true, entitled: true, pairing: null, devices: [], refused: 0, relay: 'up' }
let answer = null // what the status route says next: an object, or a function that throws
let pairAnswer = { ok: true } // what the pairing route says next
const calls = []
const enableBodies = [] // what the switch sent
let enableAnswer = null // what the switch route says next (null: echo the request)
globalThis.fetch = async (url, init) => {
  calls.push(String(url))
  if (String(url).endsWith('/remote/enable')) { const b = JSON.parse(init.body); enableBodies.push(b); return { json: async () => (enableAnswer !== null ? enableAnswer : { ok: true, enabled: b.on }) } }
  if (String(url).includes('kybernos-cloud/status')) return { json: async () => ({ state: {} }) }
  if (String(url).includes('/remote/status')) {
    if (typeof answer === 'function') return answer()
    return { json: async () => answer }
  }
  if (String(url).endsWith('/remote/pair')) return { json: async () => pairAnswer }
  return { json: async () => ({ ok: true }) } // pair, cancel: nothing to see
}
globalThis.document = { baseURI: 'http://127.0.0.1:3080/', visibilityState: 'visible', body: null, head: { appendChild: (c) => c }, createElement: () => ({ dataset: {}, remove () {} }), addEventListener () {}, querySelector: () => null }
const events = [] // the window events the page dispatched
const listeners = [] // [type, fn, capture] the window was asked to listen to, and not yet told to stop
const load = (renderer, opts = {}) => {
  let def = null
  listeners.length = 0
  globalThis.window = {
    __ModuleLoader__: { load: (d) => { def = d } }, matchMedia: () => ({ matches: false }), __KB_LANG_RESOLVE__: () => opts.lang || 'en', dispatchEvent: (ev) => { events.push(ev.type); return true },
    addEventListener: (t, f, c) => { listeners.push([t, f, c]) },
    removeEventListener: (t, f) => { const i = listeners.findIndex((l) => l[0] === t && l[1] === f); if (i >= 0) listeners.splice(i, 1) },
  }
  new Function('window', 'document', SOURCE)(globalThis.window, globalThis.document)
  const plugin = def.factory((name) => (name === 'react' ? renderer.React : undefined))
  let page = null
  const slots = { inject: (n, fn) => fn(), register: (spec, comp) => { page = comp; return () => {} } }
  plugin.apply({ effect: (fn) => fn(), inject: (names, cb) => cb({ slots }) })
  return { page }
}
const poll = async (view) => { for (const f of [...timers]) f(); await view.settle() }

console.log('Settings › Remote control: one failed poll')
for (const [label, make] of [
  ['the network fails', () => { throw new Error('offline') }],
  ['an HTTP 500 with an HTML body', () => ({ json: async () => { throw new SyntaxError('Unexpected token <') } })],
  ['the route answers {}', () => ({ json: async () => ({}) })],
  ['the route answers {ok:false,error:server_unavailable}', () => ({ json: async () => ({ ok: false, error: 'server_unavailable' }) })],
]) {
  const r = makeRenderer()
  timers.length = 0
  const { page } = load(r)
  answer = GOOD
  const view = r.mount(r.React.createElement(page))
  await view.settle()
  check(label + ': the page first shows the pairing start button', view.find((n) => n.props && n.props['data-kb'] === 'mobile-pair') !== null, view.text())
  answer = make
  let threw = null
  try { await poll(view) } catch (e) { threw = e }
  check(label + ': the render does not throw', threw === null, threw && String(threw.message))
  check(label + ': the page still shows what it had', view.find((n) => n.props && n.props['data-kb'] === 'mobile-pair') !== null, view.text())
  check(label + ': and says the poll failed', view.find((n) => n.props && n.props['data-kb'] === 'mobile-poll-error') !== null, view.text())
  answer = GOOD
  await poll(view)
  check(label + ': the next good poll clears the message', view.find((n) => n.props && n.props['data-kb'] === 'mobile-poll-error') === null && view.find((n) => n.props && n.props['data-kb'] === 'mobile-pair') !== null, view.text())
}

console.log('the status route does not exist (the phone app\'s own engine has no phone link)')
{
  const r = makeRenderer()
  timers.length = 0
  calls.length = 0
  const { page } = load(r)
  answer = () => ({ status: 404, json: async () => { throw new SyntaxError('Unexpected token < in JSON') } })
  const view = r.mount(r.React.createElement(page))
  await view.settle()
  const asked = () => calls.filter((u) => u.includes('/remote/status')).length
  check('the first read is made, and the page says it failed (as for any failed poll)', asked() === 1 && view.find((n) => n.props && n.props['data-kb'] === 'mobile-poll-error') !== null, asked())
  await poll(view); await poll(view); await poll(view)
  check('a 404 is final: three more ticks of the timer ask nothing', asked() === 1, asked())
  answer = GOOD
  const r2 = makeRenderer()
  const view2 = r2.mount(r2.React.createElement(load(r2).page))
  await view2.settle()
  check('a page opened again asks again (the first one was only its own)', asked() === 2, asked())
}

console.log('the very first poll fails')
{
  const r = makeRenderer()
  timers.length = 0
  const { page } = load(r)
  answer = () => { throw new Error('offline') }
  const view = r.mount(r.React.createElement(page))
  await view.settle()
  check('it says it cannot reach Kybernos instead of loading for ever', /Cannot reach Kybernos/.test(view.text()), view.text())
  answer = GOOD
  await poll(view)
  check('and recovers on the next good poll', view.find((n) => n.props && n.props['data-kb'] === 'mobile-pair') !== null, view.text())
}

console.log('a code in progress')
{
  const r = makeRenderer()
  timers.length = 0
  const { page: screen } = load(r)
  answer = { ...GOOD, pairing: { state: 'waiting', expires_at: Date.now() + 60000, qr: null, url: 'https://x.example/p' } }
  const view = r.mount(r.React.createElement(screen, {}))
  await view.settle()
  check('with a code in progress the page shows the pairing', view.find((n) => n.props && n.props['data-kb'] === 'mobile-pairing') !== null, view.text())
  answer = () => { throw new Error('offline') }
  let threw = null
  try { await poll(view) } catch (e) { threw = e }
  check('a failed poll does not crash the page', threw === null, threw && String(threw.message))
  check('the code is still there', view.find((n) => n.props && n.props['data-kb'] === 'mobile-pairing') !== null, view.text())
}

// The server does not answer when a code is asked for: the sentence names the server (its label and host) and, when the registry has another one, offers to
// switch (audit V-41).
console.log('the server does not answer: it is named, and another one can be chosen')
const press = (view, key) => { const n = view.find((x) => x.props && x.props['data-kb'] === key); if (n !== null) n.props.onClick() }
for (const where of ['page']) {
  for (const [label, server, wantButton] of [
    ['another server exists', { name: 'Kybernos (local)', host: 'localhost:8791', can_switch: true }, true],
    ['it is the only server', { name: 'Kybernos Cloud', host: 'api.kybernos.app', can_switch: false }, false],
  ]) {
    const r = makeRenderer()
    timers.length = 0
    events.length = 0
    const { page } = load(r)
    answer = GOOD
    pairAnswer = { ok: false, error: 'server_unavailable', server }
    const view = r.mount(r.React.createElement(page, {}))
    await view.settle()
    press(view, 'mobile-pair')
    await view.settle()
    const said = view.text()
    check(where + ' (' + label + '): the sentence names the server: label and host', said.includes(server.name) && said.includes(server.host) && /does not answer/.test(said), said)
    check(where + ' (' + label + '): it is not the sentence that fits any server', !/The Kybernos server does not answer/.test(said), said)
    const sw = view.find((n) => n.props && n.props['data-kb'] === 'mobile-switch-server')
    check(where + ' (' + label + '): « Switch server » ' + (wantButton ? 'is offered' : 'is not (nothing to switch to)'), (sw !== null) === wantButton, said)
    if (wantButton && sw !== null) {
      sw.props.onClick()
      check(where + ': « Switch server » asks the footer to open Settings › Servers', events.includes('kybernos-cloud:servers'), events)

    }
  }
  // A seam that named no server: the old sentence, and nothing to switch to.
  const r = makeRenderer()
  timers.length = 0
  const { page } = load(r)
  answer = GOOD
  pairAnswer = { ok: false, error: 'server_unavailable' }
  const view = r.mount(r.React.createElement(page, {}))
  await view.settle()
  press(view, 'mobile-pair')
  await view.settle()
  check(where + ' (no server named): the sentence stays the generic one, with no switch', /The Kybernos server does not answer/.test(view.text()) && view.find((n) => n.props && n.props['data-kb'] === 'mobile-switch-server') === null, view.text())
}
pairAnswer = { ok: true }

// ── the screen: two columns, and the states of the left one ───────────────────────────────────────────────
const kb = (view, name) => view.find((n) => n.props && n.props['data-kb'] === name)
const kbAll = (view, name) => { const out = []; const walk = (t) => { if (t === null || typeof t === 'string') return; if (t.props && t.props['data-kb'] === name) out.push(t); t.kids.forEach(walk) }; walk(view.tree); return out }
const mountDialog = async (status, opts = {}) => {
  const r = makeRenderer()
  timers.length = 0
  calls.length = 0
  const { page } = load(r, opts)
  answer = status
  const view = r.mount(r.React.createElement(page, {}))
  await view.settle()
  return view
}
const chipOf = (view) => { const c = kb(view, 'mobile-chip'); return c === null ? null : { kind: c.props.className, face: c.props['data-face'], text: view.text && (function t (n) { return typeof n === 'string' ? n : n.kids.map(t).join(' ') })(c).replace(/\s+/g, ' ').trim() } }

console.log('the screen: the left column says it is full control of THIS computer')
{
  const view = await mountDialog({ ...GOOD, computer: 'DESKTOP-4F2K' })
  const text = view.text().replace(/\s+/g, ' ')
  check('the page is titled « Remote control » and says one thing about itself', /Remote control/.test(text) && /Open this computer from your phone\./.test(text) && !/messaging apps/.test(text), text.slice(0, 160))
  check('it is tagged « Full control » and its switch card is named « Phone link »', kb(view, 'phone-remote-tag') !== null && /Full control/.test(text) && /Phone link/.test(text))
  check('left: what it does, what it needs, what to be careful about', /It does Shows this computer’s Kybernos on your phone/.test(text) && /It needs This computer switched on and online\./.test(text) && /Be careful Full control of this computer/.test(text) && kb(view, 'phone-remote-does') !== null)
  check('left: full control of this computer, named, only on a phone that is the person\'s', /Full control of this computer \(DESKTOP-4F2K\)\. Use it only on a phone that is yours\./.test(text), text)
  const noName = await mountDialog(GOOD)
  check('without a computer name the sentence still reads', /Full control of this computer\. Use it only on a phone that is yours\./.test(noName.text().replace(/\s+/g, ' ')))
  check('it asks for no code by itself (a code is a way into this computer)', !calls.some((u) => /\/remote\/pair$/.test(u)) && kb(view, 'mobile-pairing') === null && kb(view, 'mobile-pair') !== null)
  check('the page holds the phone link alone: no messaging block', kb(view, 'phone-remote') !== null && kb(view, 'phone-channels-card') === null && kb(view, 'phone-channels-off') === null)
}

console.log('the screen: every state of the phone link has its chip and its way forward')
{
  const waiting = () => ({ state: 'waiting', expires_at: Date.now() + 120000, qr: null, url: 'https://x.example/p' })
  const dev = (o) => ({ id: 'a', label: 'iPhone', online: false, state: 'offline', last_seen_at: Date.now(), ...o })
  const cases = [
    ['nothing linked', GOOD, 'none', /Ready to pair/, ['mobile-pair'], ['mobile-pairing', 'mobile-verify']],
    ['a code to scan', { ...GOOD, pairing: waiting() }, 'waiting', /Waiting for the phone/, ['mobile-pairing', 'mobile-new-code', 'mobile-copy', 'mobile-stop'], ['mobile-pair', 'mobile-verify']],
    ['a phone asks for the check', { ...GOOD, pairing: { state: 'verify', expires_at: Date.now() + 60000, qr: null, url: null, sas: '4821', phone_label: 'iPhone', verify_until: Date.now() + 60000 } }, 'verify', /Waiting for your OK/, ['mobile-verify', 'mobile-sas', 'mobile-approve', 'mobile-deny'], ['mobile-pair', 'mobile-pairing']],
    ['a code that ran out', { ...GOOD, pairing: { ...waiting(), expires_at: Date.now() - 1000 } }, 'expired', /Code expired/, ['mobile-pairing', 'mobile-new-code', 'mobile-stop'], ['mobile-copy', 'mobile-qr']],
    ['a phone connected now', { ...GOOD, devices: [dev({ online: true, state: 'serving' })] }, 'connected', /Phone connected/, ['mobile-pair', 'mobile-devices', 'mobile-revoke'], ['mobile-pairing']],
    ['linked phones that are off', { ...GOOD, devices: [dev({})] }, 'offline', /Phone linked · offline/, ['mobile-pair', 'mobile-devices'], ['mobile-pairing']],
  ]
  for (const [label, status, face, words, present, absent] of cases) {
    const view = await mountDialog(status)
    const c = chipOf(view)
    check(label + ': the chip says ' + face, c !== null && c.face === face && words.test(c.text), c)
    check(label + ': ' + present.join(', ') + ' are there', present.every((k) => kb(view, k) !== null), present.filter((k) => kb(view, k) === null))
    check(label + ': ' + absent.join(', ') + ' are not', absent.every((k) => kb(view, k) === null), absent.filter((k) => kb(view, k) !== null))
  }
  const ok = await mountDialog({ ...GOOD, pairing: waiting(), devices: [] })
  check('a code to scan has the three steps, the 4-digit check among them', /same here and on the phone/.test(ok.text()) && kbAll(ok, 'mobile-pairing').length === 1)
  const connected = await mountDialog({ ...GOOD, devices: [dev({ online: true, state: 'serving' })] })
  check('with a phone connected « Add a phone » is not the main button any more (another phone is the exception)', !/kbmr-primary/.test(kb(connected, 'mobile-pair').props.className))
  check('with none it is', /kbmr-primary/.test(kb(await mountDialog(GOOD), 'mobile-pair').props.className))
  const two = await mountDialog({ ...GOOD, devices: [dev({ id: 'a', online: true, state: 'serving' }), dev({ id: 'b', label: 'iPad', online: true, state: 'serving' })] })
  check('two phones connected: the chip says phones, « Disconnect all » is offered', /Phones connected/.test(chipOf(two).text) && kb(two, 'mobile-revoke-all') !== null)
  const stop = await mountDialog({ ...GOOD, pairing: waiting() })
  kb(stop, 'mobile-stop').props.onClick()
  await stop.settle()
  check('« Stop » asks the host to withdraw the code, once', calls.filter((u) => /\/remote\/pair\/cancel$/.test(u)).length === 1, calls)
  const wall = await mountDialog({ ...GOOD, entitled: false })
  check('a plan without the link: the paywall, and no way to add a phone', kb(wall, 'mobile-paywall') !== null && kb(wall, 'mobile-pair') === null)
  const fr = await mountDialog({ ...GOOD, computer: 'MAC' }, { lang: 'kybernos' })
  check('in French: the title and the full-control sentence', /Contrôle à distance/.test(fr.text()) && /Contrôle complet de cet ordinateur \(MAC\)\. À utiliser seulement sur un téléphone à toi\./.test(fr.text().replace(/\s+/g, ' ')), fr.text().slice(0, 200))
}

console.log('the screen: the switch of the remote control (on by default = ready to pair)')
{
  const view = await mountDialog(GOOD)
  const sw = kb(view, 'phone-remote-switch')
  check('the switch is there, ON when the host sends no word of it (a host from before the switch)', sw !== null && sw.props.role === 'switch' && sw.props['aria-checked'] === 'true' && sw.props.disabled === false)
  check('ON: the card shows the pairing way forward (Add a phone), no « off » state', kb(view, 'mobile-pair') !== null && kb(view, 'phone-remote-off') === null && kb(view, 'phone-remote').props['data-enabled'] === 'true')
  check('with nothing linked it says nothing can reach this computer', kb(view, 'mobile-none-note') !== null && /so nothing can reach this computer/.test(view.text().replace(/\s+/g, ' ')))
  enableBodies.length = 0
  sw.props.onClick()
  await view.settle()
  check('turning it off asks the host, once, with on: false', enableBodies.length === 1 && enableBodies[0].on === false, JSON.stringify(enableBodies))
  const off = await mountDialog({ ...GOOD, enabled: false, devices: [{ id: 'a', label: 'iPhone', online: false, state: 'offline', last_seen_at: Date.now() }] })
  check('OFF: the switch is off, the card says no phone can connect, one button turns it on', kb(off, 'phone-remote-switch').props['aria-checked'] === 'false' && /Off\. No phone can connect to this computer\./.test(off.text().replace(/\s+/g, ' ')) && kb(off, 'phone-remote-turn-on') !== null)
  check('OFF: no way to pair, but the linked phones stay listed and can be disconnected', kb(off, 'mobile-pair') === null && kb(off, 'mobile-devices') !== null && kb(off, 'mobile-revoke') !== null)
  enableBodies.length = 0
  kb(off, 'phone-remote-turn-on').props.onClick()
  await off.settle()
  check('« Turn on » asks the host with on: true', enableBodies.length === 1 && enableBodies[0].on === true)
  const none = await mountDialog({ ...GOOD, configured: false })
  check('a server that does not offer the phone link: the SWITCH STILL WORKS (it is this computer\'s own), and the card says nothing can be linked for now, in the same box as the other states, with a chip', kb(none, 'phone-remote-switch').props.disabled === false && kb(none, 'phone-remote-switch').props['aria-checked'] === 'true' && kb(none, 'mobile-not-offered') !== null && /Not offered yet/.test(none.text()) && /Nothing can be linked for now/.test(none.text().replace(/\s+/g, ' ')) && chipOf(none) !== null && chipOf(none).face === 'not-offered')
  enableBodies.length = 0
  kb(none, 'phone-remote-switch').props.onClick()
  await none.settle()
  check('and pressing it asks the host to switch off, as anywhere else', enableBodies.length === 1 && enableBodies[0].on === false)
  // L1-104 (recette 2026-10-25): on a plan without the link the card drew the paywall AND a green, active switch for « Open this computer on your phone ».
  const wallSw = await mountDialog({ ...GOOD, entitled: false })
  const lockedSwitch = kb(wallSw, 'phone-remote-switch')
  check('a plan without the phone link: the switch is OFF and greyed, with the paywall\'s words as its title (nothing to switch on)', lockedSwitch !== null && lockedSwitch.props['aria-checked'] === 'false' && lockedSwitch.props.disabled === true && lockedSwitch.props.title === 'Not included in your plan' && kb(wallSw, 'mobile-paywall') !== null)
  for (const known of [true, null]) {
    const inPlan = await mountDialog({ ...GOOD, entitled: known })
    const live = kb(inPlan, 'phone-remote-switch')
    check('entitled ' + known + ' (in the plan, or not known yet): the switch is as before, ON and live', live.props['aria-checked'] === 'true' && live.props.disabled === false && live.props.title === undefined)
  }
  // The card shows the paywall only when nothing before it in the window applies (a DSH that cannot, a server that does not offer the link, a signed-out account): the switch follows.
  for (const [label, extra] of [['a server that does not offer the link', { configured: false }], ['a signed-out account', { connected: false }], ['a DSH that cannot do the phone link', { available: false }]]) {
    const other = await mountDialog({ ...GOOD, entitled: false, ...extra })
    check(label + ' AND a plan without the link: the card says the first, the switch is not greyed for the plan', kb(other, 'mobile-paywall') === null && kb(other, 'phone-remote-switch').props.title === undefined && kb(other, 'phone-remote-switch').props['aria-checked'] === 'true')
  }
  const frWall = await mountDialog({ ...GOOD, entitled: false }, { lang: 'kybernos' })
  check('in French the greyed switch says « Non inclus dans ton offre »', kb(frWall, 'phone-remote-switch').props.title === 'Non inclus dans ton offre')
  const unavailable = await mountDialog({ ...GOOD, available: false })
  check('a DSH that cannot do the phone link: the switch is greyed (nothing to switch), and the card says so in the same box', kb(unavailable, 'phone-remote-switch').props.disabled === true && kb(unavailable, 'mobile-unavailable') !== null && chipOf(unavailable).face === 'unavailable')
  const signedOut = await mountDialog({ ...GOOD, connected: false })
  check('signed out: the same box, a chip « Sign in needed » and the sentence; the switch still works', kb(signedOut, 'mobile-signin') !== null && chipOf(signedOut).face === 'signin' && kb(signedOut, 'phone-remote-switch').props.disabled === false)
  const failing = await mountDialog(GOOD)
  enableAnswer = { ok: false, error: 'network' }
  kb(failing, 'phone-remote-switch').props.onClick()
  await failing.settle()
  enableAnswer = null
  check('a refusal of the host is said under the switch', kb(failing, 'phone-remote-error') !== null)
  const frOff = await mountDialog({ ...GOOD, enabled: false }, { lang: 'kybernos' })
  check('in French the off state reads', /Désactivé : aucun téléphone ne peut se connecter/.test(frOff.text()) && /Activer/.test(frOff.text()))
}

console.log('leaving the page, and what leaving leaves behind')
{
  const r1 = makeRenderer()
  timers.length = 0
  calls.length = 0
  const first = load(r1)
  answer = { ...GOOD, pairing: { state: 'waiting', expires_at: Date.now() + 60000, qr: null, url: 'https://x.example/p' } }
  const v1 = r1.mount(r1.React.createElement(first.page, {}))
  await v1.settle()
  r1.mount(r1.React.createElement('div', null))
  check('leaving withdraws a code nobody scanned, once', calls.filter((u) => /\/remote\/pair\/cancel$/.test(u)).length === 1, calls)

  const r2 = makeRenderer()
  timers.length = 0
  calls.length = 0
  const again = load(r2)
  answer = { ...GOOD, pairing: { state: 'verify', expires_at: Date.now() + 60000, qr: null, url: null, sas: '4821', phone_label: 'iPhone', verify_until: Date.now() + 60000 } }
  const v2 = r2.mount(r2.React.createElement(again.page, {}))
  await v2.settle()
  r2.mount(r2.React.createElement('div', null))
  check('and one a phone is waiting on is NOT withdrawn (the check can still be approved)', calls.filter((u) => /\/remote\/pair\/cancel$/.test(u)).length === 0, calls)

  const r3 = makeRenderer()
  timers.length = 0
  calls.length = 0
  const idle = load(r3)
  answer = GOOD
  const v3 = r3.mount(r3.React.createElement(idle.page, {}))
  await v3.settle()
  r3.mount(r3.React.createElement('div', null))
  check('and with no code at all nothing is sent', calls.filter((u) => /\/remote\/pair\/cancel$/.test(u)).length === 0, calls)
}

console.log('the plan chip')
{
  const page = await mountDialog({ ...GOOD, entitled: true })
  check('the title and the card', /Remote control/.test(page.text()) && kb(page, 'phone-remote') !== null)
  check('the plan chip says it is included', /Included in your plan/.test(page.text()))
  check('and the page asks for no code either', !calls.some((u) => /\/remote\/pair$/.test(u)))
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
