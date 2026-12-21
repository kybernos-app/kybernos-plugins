// NAV-05 (campaign 2026-12-20, suite-gui-06): browser Back from a Kybernos page (Skills…) must
// return to the Conversation it was opened from, not to Kaby's own chat. The page is a main
// panel (`layout.selectPanel('kybers')`), so the current session, its workspace and its typed
// draft are still there; pressing the Kaby row switched to Kaby's session and lost the draft.
// The drawer is opened only once the Conversation is really shown (bounded wait, simulated timers).
//   node packages/kybernos-mobile/test-page-back.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400)))
  if (!ok) failed += 1
}
const here = fileURLToPath(new URL('.', import.meta.url))
const SOURCE = readFileSync(join(here, 'client.js'), 'utf8')

/** Deterministic timers: nothing runs until tick(), in `at` then id order. */
const makeClock = () => {
  let now = 0
  let seq = 0
  const timers = []
  const scheduled = []
  const set = (fn, ms) => {
    const delay = Math.max(0, Number(ms) || 0)
    const id = ++seq
    scheduled.push(delay)
    timers.push({ id, at: now + delay, delay, fn })
    timers.sort((a, b) => a.at - b.at || a.id - b.id)
    return id
  }
  const clear = (id) => {
    const i = timers.findIndex((t) => t.id === id)
    if (i >= 0) timers.splice(i, 1)
  }
  const tick = (ms) => {
    const end = now + ms
    for (;;) {
      const t = timers[0]
      if (t === undefined || t.at > end) break
      timers.shift()
      now = t.at
      t.fn()
    }
    now = end
  }
  return { set, clear, tick, pending: () => timers.slice(), scheduled: () => scheduled.slice(), now: () => now }
}

const el = (tag) => ({
  tag, attrs: {}, children: [], className: '', id: '', removed: false,
  setAttribute (k, v) { this.attrs[k] = String(v) },
  getAttribute (k) { return this.attrs[k] },
  removeAttribute (k) { delete this.attrs[k] },
  hasAttribute (k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) },
  appendChild (c) { this.children.push(c); c.parent = this; return c },
  addEventListener (ev, fn) { this.listeners = (this.listeners || []).concat([{ ev, fn }]) },
  removeEventListener () {},
  remove () { this.removed = true },
  getBoundingClientRect: () => ({ width: 300, height: 200, left: 0, top: 0, right: 300, bottom: 200 }),
  querySelector: () => null,
  querySelectorAll: () => [],
  contains: () => false
})

/** Mounts the real client on a minimal fake phone page. `page` shows a Kybernos page (`.kb6-headrow`) in main. */
const mount = ({ page = true, seam = true, kabyRow = true, openChat = false, drawerOpen = false } = {}) => {
  const clock = makeClock()
  const calls = { kabyRow: 0, conversation: 0, openChat: 0, toggle: 0 }
  const state = { page, conversation: false }
  const root = el('html')
  const kaby = el('button')
  kaby.attrs['data-kb-row'] = 'kyber'
  kaby.click = () => { calls.kabyRow += 1 }
  const head = el('div')
  head.className = 'kb6-headrow'
  const composer = el('div')
  composer.attrs['data-composer-card'] = ''
  const frame = el('div')
  if (!drawerOpen) frame.attrs['data-sidebar-collapsed'] = 'true'
  const toggle = el('button')
  toggle.click = () => {
    calls.toggle += 1
    if (frame.hasAttribute('data-sidebar-collapsed')) frame.removeAttribute('data-sidebar-collapsed')
    else frame.setAttribute('data-sidebar-collapsed', 'true')
  }
  const body = el('body')
  const headEl = el('head')
  const meta = el('meta')
  meta.attrs.content = 'width=device-width, initial-scale=1'
  const doc = {
    body, head: headEl, documentElement: root, activeElement: null,
    createElement: (t) => el(t), createElementNS: (ns, t) => el(t),
    getElementById: (id) => (id === 'kbmob-sheet' ? el('style') : null),
    querySelector: (sel) => {
      if (sel === '[data-slot="root"] > div') return frame
      if (sel === '[data-slot="main"] .kb6-headrow') return state.page ? head : null
      if (sel === '[data-composer-card]') return state.conversation ? composer : null
      if (sel === '[data-kb-row="kyber"]') return kabyRow ? kaby : null
      if (sel === 'meta[name="viewport"]') return meta
      if (sel === 'button[aria-keyshortcuts$="+B"]:not([aria-keyshortcuts*="Shift"])') return toggle
      return null
    },
    querySelectorAll: () => [],
    baseURI: 'http://127.0.0.1:3080/',
    addEventListener: () => {},
    removeEventListener: () => {}
  }
  const history = { state: null, pushes: [], go (n) { this.gos = (this.gos || []).concat(n) }, pushState (s) { this.state = s; this.pushes.push(s) } }
  const winListeners = []
  const win = {
    __ModuleLoader__: { load: (d) => { win.def = d } },
    matchMedia: () => ({ matches: true }),
    __KB_LANG_RESOLVE__: () => 'en',
    setInterval: () => 0, clearInterval: () => {},
    innerWidth: 390, innerHeight: 844, history,
    setTimeout: clock.set, clearTimeout: clock.clear,
    requestAnimationFrame: (fn) => fn(),
    addEventListener: (ev, fn) => winListeners.push({ ev, fn }),
    removeEventListener: () => {},
    getComputedStyle: () => ({ zIndex: 'auto', position: 'static', willChange: 'auto', isolation: 'auto', display: 'block', visibility: 'visible', opacity: '1', fontSize: '14px' }),
    KeyboardEvent: class { constructor (type, init) { this.type = type; Object.assign(this, init) } },
    MutationObserver: class { observe () {} disconnect () {} },
    document: doc, navigator: { userAgent: 'Mozilla/5.0' }
  }
  if (seam) win.__KB_OPEN__ = { conversation: () => { calls.conversation += 1; return true } }
  if (openChat) win.__KB_KYBER__ = { openChat: () => { calls.openChat += 1; return true } }
  globalThis.window = win
  globalThis.document = doc
  // Bare setTimeout/clearTimeout inside the bundle are parameters too: the clock stays deterministic.
  new Function('window', 'document', 'setTimeout', 'clearTimeout', SOURCE)(win, doc, clock.set, clock.clear)
  const plugin = win.def.factory()
  plugin.apply({ effect: (fn) => { try { fn() } catch (e) { /* every mount piece is guarded in client.js */ } } })
  return { win, root, frame, history, calls, winListeners, clock, state, drawerOpen: () => !frame.hasAttribute('data-sidebar-collapsed') }
}

const pressBack = (m) => { for (const l of m.winListeners) if (l.ev === 'popstate') l.fn({}) }
/** The Kybernos page is gone, the Conversation (composer) is shown: what the engine renders after selectPanel(null). */
const showConversation = (m) => {
  m.state.page = false
  m.state.conversation = true
  m.root.attrs['data-kbmob-view'] = 'chat'
}

console.log('browser Back on a Kybernos page')
{
  const m = mount({ page: true, seam: true })
  check('the page is detected as a phone page layer', m.root.attrs['data-kbmob-view'] === 'page' && m.history.pushes.length === 1, { view: m.root.attrs['data-kbmob-view'], pushes: m.history.pushes })
  pressBack(m)
  check('Back returns to the Conversation it was opened from: the seam is called', m.calls.conversation === 1, m.calls)
  check('…and the Kaby row is NOT pressed (which switched workspace and lost the draft)', m.calls.kabyRow === 0, m.calls)
}
console.log('the Kaby row stays the fallback when the seam is absent or refuses')
{
  const m = mount({ page: true, seam: false, kabyRow: true })
  pressBack(m)
  check('no seam: the Kaby row is pressed as before', m.calls.kabyRow === 1, m.calls)
}
{
  const m = mount({ page: true, seam: false, kabyRow: false, openChat: true })
  pressBack(m)
  check('no seam and no Kaby row: the Kaby plugin\'s openChat is used', m.calls.openChat === 1, m.calls)
}
{
  const m = mount({ page: true, seam: true })
  m.win.__KB_OPEN__.conversation = () => { m.calls.conversation += 1; return false }
  pressBack(m)
  check('a seam that refuses falls back to the old way', m.calls.conversation === 1 && m.calls.kabyRow === 1, m.calls)
}
{
  const m = mount({ page: false, seam: true, kabyRow: true })
  pressBack(m)
  check('Back outside a page changes nothing', m.calls.conversation === 0 && m.calls.kabyRow === 0 && m.calls.toggle === 0, m.calls)
}
console.log('leaving a page: the drawer opens over the Conversation, with bounded simulated timers')
{
  const m = mount({ page: true, seam: true })
  pressBack(m)
  showConversation(m)
  m.clock.tick(299)
  check('conversation shown: no drawer tap before 300 ms', m.calls.toggle === 0 && !m.drawerOpen(), { calls: m.calls, now: m.clock.now() })
  m.clock.tick(1)
  check('conversation shown: the drawer opens once at 300 ms', m.calls.toggle === 1 && m.drawerOpen(), { calls: m.calls, open: m.drawerOpen() })
  m.clock.tick(5000)
  check('conversation shown: no extra drawer tap afterwards', m.calls.toggle === 1 && m.drawerOpen(), m.calls)
}
{
  const m = mount({ page: true, seam: true })
  pressBack(m)
  m.clock.tick(420)
  check('slow exit: while the page is still shown, the drawer stays shut', m.calls.toggle === 0 && !m.drawerOpen(), { calls: m.calls, now: m.clock.now() })
  showConversation(m)
  m.clock.tick(60)
  check('slow exit: once the Conversation shows, the drawer opens once', m.calls.toggle === 1 && m.drawerOpen(), { calls: m.calls, open: m.drawerOpen() })
  m.clock.tick(5000)
  check('slow exit: no further drawer tap after it opened', m.calls.toggle === 1, m.calls)
}
{
  const m = mount({ page: true, seam: true })
  pressBack(m)
  m.clock.tick(5000)
  check('persistent page: the drawer never opens over the page', m.calls.toggle === 0 && !m.drawerOpen(), m.calls)
  check('persistent page: the wait is bounded (no retry or reveal timer left)', m.clock.pending().every((t) => t.delay !== 60 && t.delay !== 300), { pending: m.clock.pending().map((t) => t.delay) })
}
{
  const m = mount({ page: true, seam: true })
  pressBack(m)
  showConversation(m)
  // The person opens the drawer during the 300 ms wait (or something else did): reveal must not toggle it shut.
  m.frame.removeAttribute('data-sidebar-collapsed')
  m.clock.tick(5000)
  check('drawer already open: reveal taps nothing and leaves it open', m.calls.toggle === 0 && m.drawerOpen(), { calls: m.calls, open: m.drawerOpen() })
}
console.log(failed === 0 ? '\npage back: all green' : '\npage back: ' + failed + ' red')
process.exit(failed === 0 ? 0 : 1)
