// The private agent bubble: its isolated widget, the session-gated local demo page and
// the agent record's draft wiring. The widget is exercised with a tiny DOM stub; no browser,
// no network and no public runtime are involved.
//
//   node packages/kybernos-db/test-agent-bubble.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { AUTHORITY, browserHeaders, installSession } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'kb-agent-bubble-'))
process.env.DSH_HOME = join(home, 'dsh')
installSession(process.env.DSH_HOME)
const { SCREEN_FILES, SCREENS_ROUTE, screensHandler } = await import('./routes.mjs')
test.after(() => rmSync(home, { recursive: true, force: true }))

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const src = (f) => read('./screens/' + f)
const between = (s, a, b) => { const i = s.indexOf(a); const j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j) }
const get = async (url, headers = browserHeaders()) => {
  let status = 200
  const out = { headers: {}, body: '' }
  const res = { setHeader () {}, writeHead (s, h) { status = s; out.headers = h ?? {} }, end (b) { out.body = b === undefined ? '' : String(b) } }
  await screensHandler()({ method: 'GET', url, headers: { host: AUTHORITY, ...headers }, socket: { localPort: Number(AUTHORITY.split(':')[1]), remoteAddress: '127.0.0.1' } }, res)
  return { status, ...out }
}

class FakeClassList {
  constructor () { this.set = new Set() }
  add (...xs) { for (const x of xs) this.set.add(x) }
  remove (...xs) { for (const x of xs) this.set.delete(x) }
  contains (x) { return this.set.has(x) }
  toggle (x, force) { const on = force === undefined ? !this.set.has(x) : !!force; if (on) this.set.add(x); else this.set.delete(x); return on }
}

class FakeElement {
  constructor (tag, doc, ns = null) {
    this.tagName = String(tag).toLowerCase()
    this.ownerDocument = doc
    this.namespaceURI = ns
    this.children = []
    this.parentNode = null
    this.attributes = {}
    this.listeners = {}
    this.classList = new FakeClassList()
    this.className = ''
    this.textContent = ''
    this.value = ''
    this.hidden = false
    this.style = {}
    this.id = ''
    this.src = ''
    this.type = ''
    this.shadowRoot = null
  }
  setAttribute (k, v) { this.attributes[String(k)] = String(v); if (k === 'class') this.className = String(v); if (k === 'id') this.id = String(v) }
  getAttribute (k) { return Object.hasOwn(this.attributes, k) ? this.attributes[k] : null }
  hasAttribute (k) { return Object.hasOwn(this.attributes, k) }
  removeAttribute (k) { delete this.attributes[k] }
  appendChild (child) { if (child.parentNode) child.parentNode.removeChild(child); this.children.push(child); child.parentNode = this; return child }
  removeChild (child) { const i = this.children.indexOf(child); if (i >= 0) { this.children.splice(i, 1); child.parentNode = null } return child }
  remove () { if (this.parentNode) this.parentNode.removeChild(this) }
  addEventListener (type, fn) { (this.listeners[type] ||= []).push(fn) }
  removeEventListener (type, fn) { const l = this.listeners[type] || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1) }
  dispatch (type, ev = {}) { ev.target = ev.target || this; for (const fn of [...(this.listeners[type] || [])]) fn(ev); return ev }
  attachShadow () { const root = new FakeElement('#shadow-root', this.ownerDocument); root.host = this; this.shadowRoot = root; return root }
  focus () { this.ownerDocument.activeElement = this }
}

function makeEnv ({ currentScript = null, hash = '', storage = {} } = {}) {
  const doc = {
    currentScript,
    title: '',
    listeners: {},
    activeElement: null,
    createElement (tag) { return new FakeElement(tag, doc) },
    createElementNS (ns, tag) { return new FakeElement(tag, doc, ns) },
    addEventListener (type, fn) { (doc.listeners[type] ||= []).push(fn) },
    removeEventListener (type, fn) { const l = doc.listeners[type] || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1) },
    dispatch (type, ev = {}) { for (const fn of [...(doc.listeners[type] || [])]) fn(ev) },
  }
  doc.documentElement = new FakeElement('html', doc)
  doc.documentElement.lang = 'en'
  doc.body = new FakeElement('body', doc)
  doc.documentElement.appendChild(doc.body)
  const localStorage = {
    store: { ...storage },
    calls: [],
    getItem (k) { this.calls.push(k); return Object.hasOwn(this.store, k) ? this.store[k] : null },
    setItem () { throw new Error('the demo must not write storage') },
    removeItem () { throw new Error('the demo must not remove storage') },
  }
  const win = {
    document: doc,
    location: { hash },
    localStorage,
    listeners: {},
    addEventListener (type, fn) { (win.listeners[type] ||= []).push(fn) },
    removeEventListener (type, fn) { const l = win.listeners[type] || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1) },
    dispatch (type, ev = {}) { for (const fn of [...(win.listeners[type] || [])]) fn(ev) },
  }
  win.window = win
  return { doc, win, sandbox: { window: win, document: doc, localStorage, URLSearchParams, encodeURIComponent, decodeURIComponent, setTimeout, clearTimeout } }
}

const byClass = (root, cls) => {
  const found = []
  const walk = (el) => { if (el.className === cls) found.push(el); for (const c of el.children || []) walk(c) }
  walk(root)
  return found[0] || null
}

test('the bubble assets are served only with the local session and keep the screens CSP', async () => {
  for (const name of ['agent-bubble.js', 'agent-bubble-demo.html', 'agent-bubble-demo.css', 'agent-bubble-demo.js']) {
    assert.ok(SCREEN_FILES[name], name + ' is registered for the screens route')
    assert.equal((await get(SCREENS_ROUTE + name, {})).status, 401, name + ' refuses a visitor without the session')
    assert.equal((await get(SCREENS_ROUTE + name, { ...browserHeaders(), host: 'evil.test:3080' })).status, 403, name + ' refuses another host')
    const ok = await get(SCREENS_ROUTE + name)
    assert.equal(ok.status, 200, name + ' is served with the session')
    assert.ok(ok.body.length > 0)
    assert.match(ok.headers['content-security-policy'], /default-src 'none'/)
    assert.match(ok.headers['content-security-policy'], /frame-ancestors 'self'/)
    assert.match(ok.headers['content-security-policy'], /script-src 'self'/)
  }
  const html = src('agent-bubble-demo.html')
  assert.doesNotMatch(html, /<script>|\son[a-z]+=/i, 'the demo page has no inline script or handler')
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(refs.sort(), ['agent-bubble-demo.css', 'agent-bubble-demo.js', 'agent-bubble.js'])
  assert.doesNotMatch(html, /https?:\/\//i, 'the demo page never points at an external address')
})

test('the widget is local-only: no network, storage, HTML injection or public runtime', () => {
  const widget = src('agent-bubble.js')
  for (const bad of [
    /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bEventSource\b/, /\bsendBeacon\b/,
    /\blocalStorage\b/, /\bsessionStorage\b/, /document\.cookie/, /\.innerHTML\b/, /\.outerHTML\b/,
    /insertAdjacentHTML/, /\beval\s*\(/, /\bnew\s+Function\b/, /\bpostMessage\b/, /window\.(?:top|parent)/,
    /\bopen\s*\(/, /\bscenario\b/,
  ]) assert.doesNotMatch(widget, bad)
  assert.doesNotMatch(widget.replaceAll('http://www.w3.org/2000/svg', ''), /https?:\/\//i, 'only the SVG namespace is a URL')
  const demo = src('agent-bubble-demo.js')
  for (const bad of [/\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bsendBeacon\b/, /setItem\s*\(/, /removeItem\s*\(/, /\.innerHTML\b/, /document\.cookie/]) assert.doesNotMatch(demo, bad)
  assert.match(demo, /kb\.agent-bubble\.v1:/)
  assert.match(demo, /indexOf\(PREFIX\) !== 0/)
  const flag = read('../../sources/kybernos-plugin-client/19-widget-tab.js')
  assert.match(flag, /const KBW_PUBLIC_RUNTIME = false\b/, 'the public widget runtime stays off')
  assert.doesNotMatch(read('./routes.mjs'), /kybernos\/widget/, 'no public widget API is mounted by this change')
})

test('the widget mounts, toggles accessibly and reports that a message is not sent', () => {
  const { doc, sandbox } = makeEnv()
  runInNewContext(src('agent-bubble.js'), sandbox)
  const api = sandbox.window.KybernosAgentBubble
  assert.equal(typeof api.mount, 'function')
  assert.equal(typeof api.update, 'function')
  assert.equal(typeof api.unmount, 'function')
  assert.deepEqual(JSON.parse(JSON.stringify(api.normalize({ name: '  Nora   X ', greeting: '  Salut\r\n!  ', position: 'left', lang: 'fr' }))), { name: 'Nora X', greeting: 'Salut\n!', position: 'left', lang: 'fr' })
  assert.deepEqual(JSON.parse(JSON.stringify(api.normalize({ lang: 'fr', position: 'top', name: 42, greeting: 9 }))), { name: 'Assistant IA', greeting: 'Bonjour, comment puis-je t’aider ?', position: 'right', lang: 'fr' })
  assert.equal(api.normalize({ greeting: 'x'.repeat(300) }).greeting.length, 200)
  assert.equal(api.normalize({ name: 'x'.repeat(120) }).name.length, 80)

  assert.equal(api.mount({ name: 'Nora', greeting: 'Bonjour !', position: 'left', lang: 'fr' }), true)
  assert.equal(doc.body.children.length, 1)
  const host = doc.body.children[0]
  assert.equal(host.getAttribute('data-kybernos-agent-bubble'), '')
  assert.equal(host.getAttribute('data-side'), 'left')
  const shadow = host.shadowRoot
  assert.ok(shadow, 'a shadow root isolates the widget from the host page')
  const launcher = byClass(shadow, 'kab-launcher')
  const panel = byClass(shadow, 'kab-panel')
  const greeting = byClass(shadow, 'kab-greeting')
  const title = byClass(shadow, 'kab-name')
  const badge = byClass(shadow, 'kab-badge')
  const input = byClass(shadow, 'kab-input')
  const form = byClass(shadow, 'kab-form')
  const status = byClass(shadow, 'kab-status')
  const note = byClass(shadow, 'kab-note')
  assert.ok(launcher && panel && greeting && title && badge && input && form && status && note)
  assert.equal(panel.hidden, true)
  assert.equal(launcher.getAttribute('aria-expanded'), 'false')
  assert.equal(title.textContent, 'Nora')
  assert.equal(badge.textContent, 'Aperçu privé')
  assert.equal(greeting.textContent, 'Bonjour !')
  assert.match(note.textContent, /Aperçu local — aucun message/)
  assert.match(launcher.getAttribute('aria-label'), /Ouvrir l’aperçu/)
  assert.ok(shadow.children.some((x) => x.tagName === 'style' && /kab-panel/.test(x.textContent)), 'the stylesheet is inside the shadow root')

  launcher.dispatch('click')
  assert.equal(panel.hidden, false)
  assert.equal(launcher.getAttribute('aria-expanded'), 'true')
  assert.equal(host.getAttribute('data-open'), 'true')
  assert.equal(doc.activeElement, input, 'opening moves focus to the preview input')
  doc.dispatch('keydown', { key: 'Escape', preventDefault () {} })
  assert.equal(panel.hidden, true)
  assert.equal(launcher.getAttribute('aria-expanded'), 'false')
  assert.equal(doc.activeElement, launcher, 'Escape gives focus back to the launcher')

  launcher.dispatch('click')
  input.value = '   '
  form.dispatch('submit', { preventDefault () {} })
  assert.equal(status.textContent, 'Écris d’abord un message.')
  input.value = 'Bonjour'
  form.dispatch('submit', { preventDefault () {} })
  assert.equal(status.textContent, 'Non envoyé : aucun service de discussion n’est relié à cet aperçu.')
  assert.equal(input.value, '', 'the unsent text is not presented as a sent message')
  assert.equal(greeting.textContent, 'Bonjour !', 'nothing is added to the conversation')

  api.update({ name: 'Team', greeting: 'Hello', position: 'right', lang: 'en' })
  assert.equal(panel.hidden, true)
  assert.equal(host.getAttribute('data-side'), 'right')
  assert.equal(title.textContent, 'Team')
  assert.equal(badge.textContent, 'Private preview')
  assert.equal(greeting.textContent, 'Hello')
  assert.match(note.textContent, /Local preview — no messages are sent/)
  assert.match(input.getAttribute('aria-label'), /preview only/)
  assert.equal(doc.body.children.length, 1, 'updating reuses the single host')

  launcher.dispatch('click')
  byClass(shadow, 'kab-x').dispatch('click')
  assert.equal(panel.hidden, true)
  assert.equal(doc.activeElement, launcher)
  api.unmount()
  assert.equal(doc.body.children.length, 0)
  assert.equal(doc.listeners.keydown.length, 0, 'unmount removes the keyboard listener')
  assert.equal(api.mount({ name: 'Again', greeting: 'Hi', lang: 'en' }), true)
  assert.equal(doc.body.children.length, 1)
})

test('a script tag with config attributes mounts itself once', () => {
  const { doc, sandbox } = makeEnv()
  const script = new FakeElement('script', doc)
  script.setAttribute('data-agent-bubble', '')
  script.setAttribute('data-name', 'Auto')
  script.setAttribute('data-greeting', 'Hi from attributes')
  script.setAttribute('data-position', 'left')
  script.setAttribute('data-lang', 'en')
  doc.currentScript = script
  runInNewContext(src('agent-bubble.js'), sandbox)
  assert.equal(doc.body.children.length, 1)
  const host = doc.body.children[0]
  assert.equal(host.getAttribute('data-side'), 'left')
  assert.equal(byClass(host.shadowRoot, 'kab-name').textContent, 'Auto')
  assert.equal(byClass(host.shadowRoot, 'kab-greeting').textContent, 'Hi from attributes')
})

test('the local demo reads only the draft key passed in its hash and updates from the hash', () => {
  const key = 'kb.agent-bubble.v1:demo#1'
  const { doc, win, sandbox } = makeEnv({
    hash: '#key=' + encodeURIComponent(key) + '&name=Nora&lang=fr',
    storage: { [key]: JSON.stringify({ greeting: 'Bonjour depuis le brouillon', position: 'left' }) },
  })
  runInNewContext(src('agent-bubble.js'), sandbox)
  runInNewContext(src('agent-bubble-demo.js'), sandbox)
  const host = doc.body.children[0]
  assert.ok(host)
  assert.equal(host.getAttribute('data-side'), 'left')
  assert.equal(byClass(host.shadowRoot, 'kab-name').textContent, 'Nora')
  assert.equal(byClass(host.shadowRoot, 'kab-greeting').textContent, 'Bonjour depuis le brouillon')
  assert.deepEqual(win.localStorage.calls, [key])
  assert.equal(doc.documentElement.lang, 'fr')
  assert.equal(doc.title, 'Aperçu local de la bulle — Nora')

  win.location.hash = '#embed=1&name=Nora&greeting=Salut&position=right&lang=fr'
  win.dispatch('hashchange')
  assert.equal(host.getAttribute('data-side'), 'right')
  assert.equal(byClass(host.shadowRoot, 'kab-greeting').textContent, 'Salut')
  assert.equal(doc.documentElement.classList.contains('embed'), true)
  assert.equal(doc.body.classList.contains('embed'), true)
  assert.equal(doc.title, 'Aperçu local de la bulle — Nora')

  const before = win.localStorage.calls.length
  win.location.hash = '#key=another-app-secret&name=Nora&lang=en'
  win.dispatch('hashchange')
  assert.equal(win.localStorage.calls.length, before, 'a key without the bubble prefix is never read')
  assert.equal(byClass(host.shadowRoot, 'kab-greeting').textContent, 'Hi, how can I help?', 'missing values fall back without echoing anything')
})

test('the agent record builds the saved-draft link and the safe preview hash', () => {
  const ours = src('agents-pages.js')
  const slice = between(ours, 'const aeBubbleQS =', 'const aeBubble =')
  const api = runInNewContext(slice + '\n;({ aeBubbleQS, aeBubbleSavedUrl, aeBubblePreviewHash })', { aeDraftKey: (r) => 'kb.agent-bubble.v1:' + (r.t ? r.t.key + '#' + (r.role || '') : r.name), LANG: 'fr', encodeURIComponent })
  const saved = api.aeBubbleSavedUrl({ name: 'one', title: 'Nora & Co' })
  assert.match(saved, /^agent-bubble-demo\.html#/)
  assert.match(saved, /key=kb\.agent-bubble\.v1%3Aone/)
  assert.match(saved, /name=Nora%20%26%20Co/)
  assert.match(saved, /lang=fr/)
  assert.doesNotMatch(saved, /greeting=|position=/, 'the saved draft is read from this browser, not copied into the address')
  const preview = api.aeBubblePreviewHash({ title: 'Nora' }, { greeting: 'Hi <script>alert(1)</script>', position: 'left' })
  assert.match(preview, /^#embed=1&/)
  assert.match(preview, /greeting=Hi%20%3Cscript%3Ealert\(1\)%3C%2Fscript%3E/)
  assert.match(preview, /position=left/)
  assert.doesNotMatch(preview, /<script>/, 'config values are URL-encoded in the preview hash')
  assert.match(ours, /id="aebframe"/)
  assert.match(ours, /src="\$\{h\(frameSrc\)\}"/)
  assert.match(ours, /id="aebgreeting">\$\{h\(d\.greeting\)\}<\/textarea>/)
  assert.match(ours, /aebdemo: \(\) => \{ const r = aeMe\(\); if \(r\) window\.open\(aeBubbleSavedUrl\(r\)/)
  assert.match(ours, /localStorage\.setItem\(aeDraftKey\(r\), JSON\.stringify\(\{ greeting, position: \$\('#aebside'\)\.value \}\)\)/)
  assert.match(ours, /Brouillon dans ce navigateur uniquement\. Aperçu local : aucun message n’est envoyé et aucune adresse publique n’est créée\./)
})
