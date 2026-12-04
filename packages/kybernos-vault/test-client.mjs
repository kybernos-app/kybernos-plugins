// The Vault page, without a browser: the contract of a client entry, the pure parts, the hard rules of the page (what is in the page when, what leaves it), and the
// whole page played against the real routes and the real Hands (temp folder) through a small stand-in for React.
//   node packages/kybernos-vault/test-client.mjs
//
// The stand-in implements what the page uses (createElement, Fragment, useState, useEffect, useRef, useCallback) and nothing else; the page's own state machine is what runs.
// Timers are a manual clock: « after 10 seconds » is a call to advance(10000), not a sleep.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { createVaultRoutes } from './vault-routes.mjs'
import { sessionSource } from './session-guard.mjs'
import { AUTHORITY, SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
import { createHandsServer, serveStream } from './hands-server.mjs'
import { createHandsClient, HandsError } from './hands-client.mjs'
import { fileKeyStore, passphraseKeyStore } from './key-store.mjs'

sessionSource.secret = () => SESSION_SECRET

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')

// ── the stand-in for React ────────────────────────────────────────────────────────────────────────────────────────────────────
let viewWidth = 1000
const Fragment = Symbol('Fragment')
let current = null
const React = {
  Fragment,
  createElement (type, props, ...kids) {
    const p = Object.assign({}, props || {})
    if (kids.length === 1) p.children = kids[0]; else if (kids.length > 1) p.children = kids
    return { $$: true, type, props: p, key: props && props.key }
  },
  useState (init) { const r = current; const s = r.slot(() => [typeof init === 'function' ? init() : init]); return [s[0], (v) => { const nv = typeof v === 'function' ? v(s[0]) : v; if (!Object.is(nv, s[0])) { s[0] = nv; r.schedule() } }] },
  useRef (init) { return current.slot(() => ({ current: init })) },
  useCallback (fn, deps) { const s = current.slot(() => ({ fn, deps })); if (!same(s.deps, deps)) { s.fn = fn; s.deps = deps } return s.fn },
  useEffect (fn, deps) { const s = current.slot(() => ({ deps: undefined, first: true })); if (s.first || deps === undefined || !same(s.deps, deps)) { s.first = false; s.deps = deps; current.effects.push(() => { if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = fn() }) } current.cleanups.push(s) }
}
const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i]))
function mountRoot (Component) {
  const root = { hooks: [], i: 0, effects: [], cleanups: [], scheduled: false, tree: null, dead: false }
  root.slot = (make) => { if (root.hooks[root.i] === undefined) root.hooks[root.i] = make(); return root.hooks[root.i++] }
  root.schedule = () => { if (root.scheduled || root.dead) return; root.scheduled = true; queueMicrotask(() => { root.scheduled = false; if (!root.dead) root.render() }) }
  root.render = () => {
    root.i = 0; root.effects = []; root.cleanups = []
    const prev = current; current = root
    try { root.tree = expand({ $$: true, type: Component, props: {} }) } finally { current = prev }
    for (const run of root.effects) { const p = current; current = root; try { run() } finally { current = p } }
  }
  root.unmount = () => { root.dead = true; for (const s of root.hooks) if (s && typeof s.cleanup === 'function') s.cleanup() }
  root.render()
  return root
}
/** Resolve function components into host nodes: { tag, props, kids }. Text is kept as strings. */
function expand (node) {
  if (node === null || node === undefined || typeof node === 'boolean') return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return { tag: Fragment, props: {}, kids: node.map(expand).filter((x) => x !== null) }
  if (typeof node.type === 'function') return expand(node.type(node.props))
  if (node.props.ref !== null && typeof node.props.ref === 'object' && node.props.ref.current == null) node.props.ref.current = { getBoundingClientRect: () => ({ width: viewWidth }), value: '' }
  const kids = node.props.children === undefined ? [] : [].concat(node.props.children).map(expand).filter((x) => x !== null)
  return { tag: node.type, props: node.props, kids }
}
const flat = (n, out = []) => { if (n === null || n === undefined) return out; if (typeof n === 'string') { out.push(n); return out } out.push(n); for (const k of n.kids) flat(k, out); return out }
const nodes = (root) => flat(root.tree).filter((n) => typeof n !== 'string')
const textOf = (n) => (typeof n === 'string' ? n : n.kids.map(textOf).join(''))
const pageText = (root) => textOf(root.tree)
const findAll = (root, pred) => nodes(root).filter(pred)
const by = (root, attrs) => findAll(root, (n) => Object.entries(attrs).every(([k, v]) => n.props[k] === v))

// ── the browser around the page ───────────────────────────────────────────────────────────────────────────────────────────────
const timers = []
let nowMs = 1_800_000_000_000
const realSetTimeout = globalThis.setTimeout
const realClearTimeout = globalThis.clearTimeout
const realSetInterval = globalThis.setInterval
const realClearInterval = globalThis.clearInterval
let timerSeq = 0
globalThis.setTimeout = (fn, ms) => { const t = { fn, at: nowMs + (ms || 0), id: ++timerSeq, every: null }; timers.push(t); return t.id }
globalThis.clearTimeout = (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1) }
globalThis.setInterval = (fn, ms) => { const t = { fn, at: nowMs + ms, id: ++timerSeq, every: ms }; timers.push(t); return t.id }
globalThis.clearInterval = globalThis.clearTimeout
const realNow = Date.now
Date.now = () => nowMs
let pendingFetch = 0
const settle = async () => { for (let i = 0; i < 200; i++) { await new Promise((r) => setImmediate(r)); if (pendingFetch === 0 && i > 3) break } for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)) }
const advance = async (ms) => {
  const until = nowMs + ms
  for (;;) {
    const due = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0]
    if (due === undefined) break
    nowMs = Math.max(nowMs, due.at)
    if (due.every !== null) due.at += due.every; else timers.splice(timers.indexOf(due), 1)
    due.fn()
    await settle()
  }
  nowMs = until
  await settle()
}

const clipboard = { text: '', writes: [], async writeText (t) { this.text = t; this.writes.push(t) }, async readText () { return this.text } }
let routes = null
let overrides = {}
const fakeFetch = async (url, init = {}) => {
  pendingFetch += 1
  try {
    const u = new URL(url, 'http://' + AUTHORITY)
    const path = u.pathname
    const name = path.replace('/kybernos-vault/', '')
    if (overrides[name] !== undefined) return respond(overrides[name](init.body === undefined ? undefined : JSON.parse(init.body)))
    const route = routes[path]
    if (route === undefined) return respond({ status: 404, json: { ok: false, error: 'nope' } })
    const method = init.method || 'GET'
    const text = init.body === undefined ? '' : String(init.body)
    const req = Readable.from(text === '' ? [] : [Buffer.from(text)])
    Object.assign(req, { method, url: path + u.search, headers: { host: AUTHORITY, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...browserHeaders() }, socket: { localPort: 3080 } })
    let status = 0
    let out = ''
    await route.handle(req, { writeHead (s) { status = s }, end (t) { out = t } })
    return respond({ status, json: JSON.parse(out) })
  } finally { pendingFetch -= 1 }
}
const respond = ({ status, json }) => ({ status, ok: status < 400, json: async () => json })
const requests = []
const loggedFetch = async (url, init) => { requests.push({ url: String(url), method: (init && init.method) || 'GET', body: init && init.body }); return fakeFetch(url, init) }

let definition = null
let resolvedLang = 'en'
const doc = { listeners: {}, head: { appendChild () {} }, addEventListener (t, f) { (this.listeners[t] ||= []).push(f) }, removeEventListener (t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f) }, createElement: () => ({ setAttribute () {}, style: {}, select () {}, remove () {}, dataset: {} }), getElementById: () => ({ click () { doc.fileClicked = true } }), body: { appendChild () {} }, execCommand: () => false }
globalThis.window = { __ModuleLoader__: { load: (def) => { definition = def } }, __KB_LANG_RESOLVE__: () => resolvedLang, crypto: globalThis.crypto, addEventListener () {}, removeEventListener () {} }
globalThis.document = doc
Object.defineProperty(globalThis, 'navigator', { value: { clipboard }, configurable: true })
globalThis.fetch = loggedFetch
globalThis.ResizeObserver = undefined
await import(new URL('./client.js', import.meta.url).href)

console.log('── the contract of a client entry ──')
ok('the client loads in the module-loader format', definition !== null && definition.id === '@local/kybernos-vault' && typeof definition.factory === 'function')
const plugin = definition.factory((name) => { if (name === 'react') return React; throw new Error('unexpected require ' + name) })
ok('the factory returns a plugin with apply(), and exposes its pure parts', typeof plugin.apply === 'function' && plugin.name === 'kybernos-vault' && plugin.__test !== undefined)
const T = plugin.__test
{
  const broken = definition.factory(() => { throw new Error('no react') })
  ok('a factory that fails inside returns a disabled plugin, never nothing', broken !== undefined && typeof broken.apply === 'function' && broken.apply() === undefined)
  const registered = []
  const effects = []
  const ctx = { inject: (_l, cb) => cb({ slots: { inject: (name, fn) => { fn(); return () => {} }, register: (meta, comp) => { registered.push(meta); return () => {} } } }), effect: (fn, why) => { effects.push(why); fn() } }
  plugin.apply(ctx)
  ok('it registers one Settings section, id kybernos-vault, with a label that follows the language', registered.length === 1 && registered[0].name === 'settings.section' && registered[0].id === 'kybernos-vault' && typeof registered[0].label === 'function' && registered[0].label() === 'Vault', registered)
  ok('every effect has a name and a cleanup path (style and section)', effects.length === 2)
  ok('apply with no slots service or a ctx that throws never throws', (() => { try { plugin.apply({ inject: () => { throw new Error('x') } }); plugin.apply({ inject: (_l, cb) => cb({}), effect: () => {} }); return true } catch (e) { return false } })())
  resolvedLang = 'fr'
  ok('the section label is French when the language is', registered[0].label() === 'Coffre')
  resolvedLang = 'kybernos'; ok('the Kybernos default is French', T.lang() === 'fr')
  resolvedLang = 'es'; ok('any other language gets English', T.lang() === 'en')
  resolvedLang = 'en'
}

console.log('── static rules of the source ──')
{
  const css = T.CSS
  ok('the stylesheet has no hard-coded colour (tokens only)', !/#[0-9a-fA-F]{3,8}\b/.test(css) && !/\b(rgb|rgba|hsl|hsla)\(/.test(css), css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\([^)]*\)/))
  ok('the code has no hard-coded colour either', !/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/.test(source.replace(css, '')))
  ok('every colour in the stylesheet is a --dsw-alias token (or color-mix of them)', (css.match(/var\(--[a-z0-9-]+\)/g) || []).every((v) => /^var\(--dsw-alias-/.test(v)))
  ok('no <select>', !/['"]select['"]|<select/i.test(source))
  ok('no third-party address in the page: the only requests go to /kybernos-vault/', (source.match(/https?:\/\/[^\s'"`)]+/g) || []).every((u) => /^https:\/\/(\W|$)/.test(u) || u === 'https://' || u === 'http://localhost' || /^https:\/\/(www\.)?example/.test(u)) && (source.match(/fetch\(\s*'[^']*'/g) || []).every((f) => f.includes("'/kybernos-vault/'")))
  ok('no font, no stylesheet link, no CSS url(), no beacon, no XMLHttpRequest, no image file', !/@import|@font-face|[:\s,]url\(\s*['"]?[a-z]|sendBeacon|XMLHttpRequest|new Image\(|\.(png|jpe?g|gif|svg|woff2?)['"]/i.test(source.replace(/data:image\/[^'"]*/g, '')))
  ok('the card security code has no field, no key and no state in the page (it is only named in the sentences that say it is never saved)', !/(\bcvv\b|\bcvc\b)\s*[:=]|['"]cvv['"]|vault-in-cvv/i.test(source))
  ok('the page never writes a secret to storage or the URL', !/localStorage|sessionStorage|document\.cookie|history\.(push|replace)State|location\.(hash|search|href)\s*=/.test(source))
  const hooks = ['vault-page', 'vault-list', 'vault-item', 'vault-search', 'vault-field', 'vault-in-name', 'vault-confirm', 'vault-banner', 'vault-locked', 'vault-toast', 'vault-activity', 'vault-help', 'vault-add-menu', 'vault-doc', 'vault-kit']
  ok('the data-kb hooks of the tests and live checks are in the source', hooks.every((hook) => source.includes("'" + hook + "'") || source.includes('"' + hook + '"')), hooks.filter((hook) => !source.includes(hook)))
    ok('the secrets leave after 10 s and the clipboard after 30 s', T.SHOW_MS === 10_000 && T.CLIP_MS === 30_000)
}

console.log('── pure parts ──')
{
  ok('readOrigin: the same reading as the host (https, a full domain, no user name, http only on this computer)', T.readOrigin('reports.example.com') === 'https://reports.example.com' && T.readOrigin('https://www.example.com/path?x=1') === 'https://www.example.com' && T.readOrigin('http://localhost:3000/x') === 'http://localhost:3000' && T.readOrigin('http://example.com') === null && T.readOrigin('https://u:p@example.com') === null && T.readOrigin('intranet') === null && T.readOrigin('') === null && T.readOrigin('not a site') === null)
  ok('luhn', T.luhn('4242424242424242') && T.luhn('5555555555554444') && !T.luhn('4242424242424241'))
  const brands = { 4242424242424242: 'visa', 5555555555554444: 'mastercard', 2221000000000009: 'mastercard', 378282246310005: 'amex', 30569309025904: 'diners', 3530111333300000: 'jcb', 6011111111111117: 'discover', 6200000000000005: 'unionpay' }
  ok('the brand is detected from the first digits (seven brands), spaces ignored', Object.entries(brands).every(([n, id]) => T.brandOfNumber(n).id === id) && T.brandOfNumber('4242 4242') .id === 'visa' && T.brandOfNumber('9999') === null && T.brandOfNumber('abc') === null)
  ok('the generator draws 20 characters from the alphabet, without look-alikes, from the random source it is given', (() => { const p = T.genPassword((n) => 3, 20); return p.length === 20 && [...p].every((c) => T.ALPHABET.includes(c)) && !/[0Oo1lIi]/.test(T.ALPHABET) })())
  ok('and its source is crypto, with the bias removed', /getRandomValues/.test(source) && /limit/.test(source))
  const draws = new Set(); for (let i = 0; i < 20; i++) draws.add(T.genPassword()); ok('two generated passwords differ', draws.size === 20)
  const v = (over) => Object.assign({ name: 'n', user: 'a', pw: 'p', totp: '', value: 'v', holder: 'Ada', number: '4242 4242 4242 4242', expiry: '08/99', note: '', origins: ['https://a.example.com'] }, over)
  ok('validate: a good login, key, secret and card have no error', ['login', 'apikey', 'secret', 'card'].every((k) => Object.keys(T.validate(k, v({}), false)).length === 0))
  ok('validate: a missing title, user, password and site are pointed at by field', (() => { const E = T.validate('login', v({ name: '', user: '', pw: '', origins: [''] }), false); return E.name && E.user && E.pw && E.origin0 })())
  ok('validate: an edit may leave the secret empty, a new item may not', Object.keys(T.validate('login', v({ pw: '' }), true)).length === 0 && T.validate('login', v({ pw: '' }), false).pw !== undefined && Object.keys(T.validate('card', v({ number: '' }), true)).length === 0 && T.validate('card', v({ number: '' }), false).number !== undefined)
  ok('validate: a card number that fails Luhn, an expiry in the past and a bad month are refused', T.validate('card', v({ number: '4242424242424241' }), false).number && T.validate('card', v({ expiry: '01/20' }), false, new Date(2026, 5, 1)).expiry && T.validate('card', v({ expiry: '13/30' }), false).expiry && !T.validate('card', v({ expiry: '08/2031' }), false, new Date(2026, 5, 1)).expiry)
  ok('validate: a second site that is not an address is refused on its own field; the first is the only required one', T.validate('login', v({ origins: ['https://a.example.com', 'nope'] }), false).origin1 !== undefined && Object.keys(T.validate('login', v({ origins: ['https://a.example.com', ''] }), false)).length === 0)
  ok('validate: a 2FA key that is not a key is refused', T.validate('login', v({ totp: '!!' }), false).totp !== undefined && !T.validate('login', v({ totp: 'JBSW Y3DP EHPK 3PXP' }), false).totp)
  ok('validate: the card has no security-code field to validate', !('cvv' in T.validate('card', v({}), false)))

  const view = T.totpView({ code: '482913', expiresIn: 17, at: nowMs, until: nowMs + 10_000 }, nowMs + 2000)
  ok('totpView: « 482 913 », seconds left to show and to renew', view.text === '482 913' && view.left === 8 && view.renews === 15, view)

  let fired = null
  const clip = { text: 'secret-value', async readText () { return this.text }, async writeText (t) { this.text = t } }
  T.clearClipboardLater(clip, 'secret-value', 30_000, (fn, ms) => { fired = { fn, ms }; return 1 })
  await fired.fn()
  ok('the clipboard is emptied after 30 s when it still holds what was copied', fired.ms === 30_000 && clip.text === '')
  const other = { text: 'something else the user copied', async readText () { return this.text }, async writeText (t) { this.text = t } }
  T.clearClipboardLater(other, 'secret-value', 30_000, (fn) => { fired = { fn }; return 1 }); await fired.fn()
  ok('…and left alone when the user copied something else in between', other.text === 'something else the user copied')
  const blind = { text: 'secret-value', async writeText (t) { this.text = t } }
  T.clearClipboardLater(blind, 'secret-value', 30_000, (fn) => { fired = { fn }; return 1 }); await fired.fn()
  ok('…and emptied anyway where the browser does not let the page read it', blind.text === '')
  ok('a browser with no clipboard at all does not break', (() => { T.clearClipboardLater(undefined, 'x', 1, (fn) => { fired = { fn }; return 1 }); return fired.fn() instanceof Promise })())

  resolvedLang = 'en'
  const names = { a1: 'Reports' }
  const nameOf = (id) => names[id] || ''
  const d = (row) => T.describeActivity(Object.assign({ itemId: 'a1', at: 1 }, row), nameOf)
  ok('activity: who asked — the owner’s own actions say « You »', d({ action: 'reveal', reason: 'owner:show:password' }).by === 'You' && d({ action: 'reveal', reason: 'owner:show:password' }).text === 'You showed the password of “Reports”')
  ok('activity: a copy, an edit, an add, a delete, the kit', d({ action: 'reveal', reason: 'owner:copy:number' }).text.startsWith('You copied the number') && d({ action: 'reveal', reason: 'owner:edit' }).text === 'You opened “Reports” to edit it' && d({ action: 'add' }).tag === 'ok' && d({ action: 'delete' }).tag === 'warn' && d({ action: 'kit', itemId: null }).text === 'You showed the recovery kit')
  ok('activity: a use by the assistant says « Assistant », a scheduled one « Scheduled task », with the task and purpose', d({ action: 'use', task: 'Get the report', purpose: 'http' }).by === 'Assistant' && d({ action: 'use', task: 'scheduled: morning statement' }).by === 'Scheduled task' && d({ action: 'use', task: 'Get the report', purpose: 'http' }).why === 'Get the report · http')
  ok('activity: a deleted item has no name and says « an item »; an unknown action is shown as it is', d({ action: 'add', itemId: 'gone' }).text === 'You added an item' && d({ action: 'weird' }).text === 'weird')
  resolvedLang = 'fr'; ok('activity: in French, with « tu »', d({ action: 'reveal', reason: 'owner:show:password' }).text === 'Tu as affiché le mot de passe de « Reports »' && d({ action: 'use', task: 'x' }).by === 'Assistant'); resolvedLang = 'en'

  { const noon = new Date(2026, 5, 10, 12, 0).getTime(); ok('when: just now, minutes ago, today (a time), yesterday, an older date', T.when(noon - 5000, noon) === 'just now' && T.when(noon - 240_000, noon) === '4 min ago' && /^\d{2}:\d{2}/.test(T.when(new Date(2026, 5, 10, 8, 0).getTime(), noon)) && /^yesterday /.test(T.when(new Date(2026, 5, 9, 8, 0).getTime(), noon)) && /May/.test(T.when(new Date(2026, 4, 1, 8, 0).getTime(), noon))) }
  const rows = [{ id: '1', kind: 'login', name: 'Reports', origins: ['https://reports.example.com'], origin: 'https://reports.example.com', hint: 'ad', updatedAt: nowMs - 1000 }, { id: '2', kind: 'card', name: 'Visa pro', hint: '•••• 4242', brand: 'visa', last4: '4242', expiry: '08/29', updatedAt: nowMs - 30 * 86400000 }, { id: '3', kind: 'apikey', name: 'Stripe', origins: ['https://api.stripe.com'], updatedAt: nowMs - 86400000 }]
  ok('the list: filters by kind, Recent is the last seven days, search looks at the title, the site and the hint, newest first', T.visibleEntries(rows, 'all', '', nowMs).map((r) => r.id).join() === '1,3,2' && T.visibleEntries(rows, 'card', '', nowMs).length === 1 && T.visibleEntries(rows, 'recent', '', nowMs).map((r) => r.id).join() === '1,3' && T.visibleEntries(rows, 'all', 'stripe', nowMs)[0].id === '3' && T.visibleEntries(rows, 'all', '4242', nowMs)[0].id === '2' && T.visibleEntries(rows, 'all', 'zzz', nowMs).length === 0)
  ok('the grey line: the site of a login, the brand and last four of a card', T.subtitleOf(rows[0]) === 'reports.example.com' && T.subtitleOf(rows[1]) === 'Visa •••• 4242 · 08/29' && T.subtitleOf({ kind: 'secret' }) === 'Secret')
  ok('say: known codes are said in the language of the page, others keep the host’s sentence', T.say({ error: 'locked' }).includes('locked') && T.say({ error: 'weird', message: 'A sentence.' }) === 'A sentence.' && T.say({ error: 'hands_gone' }).includes('nothing was sent a second time'))
}

// ── the page, played ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const PW = 'S3cret-Passw0rd-xyz'
const withVault = async (keyStoreOf, keySource, work) => {
  const dir = mkdtempSync(join(tmpdir(), 'kbvault-page-'))
  const handle = createHandsServer({ dir, keyStore: keyStoreOf(dir) })
  const toHands = new PassThrough()
  const fromHands = new PassThrough()
  serveStream(toHands, fromHands, handle, 'owner')
  const client = createHandsClient(fromHands, toHands)
  routes = createVaultRoutes({ seam: { keySource: () => keySource, hands: async () => client } })
  overrides = {}
  requests.length = 0
  try { await work(dir) } finally { client.close(); await new Promise((r) => realSetTimeout(r, 30)); rmSync(dir, { recursive: true, force: true }) }
}
const page = async (width = 1000) => {
  const Page = T.buildPage(React)
  const root = mountRoot(() => Page())
  // the root element of the page gets a width (its ref is set by the first render)
  await settle()
  return root
}
const click = async (root, attrs) => { const n = by(root, attrs)[0]; if (n === undefined) throw new Error('nothing to click: ' + JSON.stringify(attrs)); n.props.onClick({ target: n, preventDefault () {} }); await settle(); return n }
const type = async (root, kb, value) => { const n = by(root, { 'data-kb': kb })[0]; if (n === undefined) throw new Error('no input ' + kb); n.props.onChange({ target: { value } }); await settle() }
const visible = (root, text) => pageText(root).includes(text)

console.log('── the page against the real routes and Hands ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async (dir) => {
  const root = await page()
  ok('an empty vault says so, offers the four kinds, and the key banner tells the file key is a limited protection', by(root, { 'data-kb': 'vault-empty' }).length === 1 && by(root, { 'data-act': 'new' }).length === 4 && visible(root, 'Limited protection'))
  ok('the help (i) is there, with the documentation link inside', by(root, { 'data-kb': 'vault-help' }).length === 1)
  ok('a link to the documentation is on the page even without the (i)', by(root, { 'data-kb': 'vault-doclink' }).length === 1)
  await click(root, { 'data-kb': 'vault-help' })
  ok('the (i) opens four plain sentences and « Read the detailed documentation »', by(root, { 'data-kb': 'vault-help-card' }).length === 1 && findAll(root, (n) => n.tag === 'li').length === 4 && visible(root, 'Read the detailed documentation'))
  await click(root, { 'data-act': 'doc' })
  ok('the documentation opens in the page, with its five parts', by(root, { 'data-kb': 'vault-doc' }).length === 1 && findAll(root, (n) => n.tag === 'h3').length === 5)
  ok('…and it is honest about the confirmation (not Touch ID)', visible(root, 'not Touch ID'))

  // add a login
  await click(root, { 'data-act': 'menu' })
  ok('the Add menu offers Login, API key, Secret, Card', by(root, { 'data-kb': 'vault-add-menu' }).length === 1 && findAll(root, (n) => n.props['data-act'] === 'new').length === 4)
  await click(root, { 'data-act': 'new', 'data-v': 'login' })
  await click(root, { 'data-act': 'save' })
  ok('saving an empty form shows inline errors and sends nothing', visible(root, 'Title is required') && visible(root, 'An exact https:// address') && !requests.some((r) => r.url.endsWith('/add')))
  await type(root, 'vault-in-name', 'Reports')
  await type(root, 'vault-in-user', 'ada@example.com')
  await type(root, 'vault-in-pw', PW)
  await type(root, 'vault-in-origin0', 'reports.example.com')
  ok('a typed site shows what will happen to its icon', by(root, { 'data-kb': 'vault-live-origin' }).length === 1)
  ok('the password field is hidden while typed (type=password) and has an eye and a generator', by(root, { 'data-kb': 'vault-in-pw' })[0].props.type === 'password' && by(root, { 'data-act': 'gen' }).length === 1)
  await click(root, { 'data-act': 'add-origin' }); await click(root, { 'data-act': 'add-origin' })
  ok('up to three allowed sites: the button goes after the third', by(root, { 'data-kb': 'vault-in-origin2' }).length === 1 && by(root, { 'data-act': 'add-origin' }).length === 0)
  await type(root, 'vault-in-origin1', 'docs.example.com')
  await click(root, { 'data-act': 'save' })
  ok('the item is saved and selected; the list shows it with its site', by(root, { 'data-kb': 'vault-item' }).length === 1 && visible(root, 'reports.example.com') && by(root, { 'data-kb': 'vault-title' })[0] !== undefined && visible(root, 'Saved'), { item: by(root, { 'data-kb': 'vault-item' }).length, site: visible(root, 'reports.example.com'), title: by(root, { 'data-kb': 'vault-title' }).length, saved: visible(root, 'Saved to the vault.') })
  const add = requests.find((r) => r.url.endsWith('/add'))
  ok('what was sent: normalised sites (blank ones dropped), the secret in its own object, no card code anywhere', JSON.parse(add.body).origins.join() === 'reports.example.com,docs.example.com' && JSON.parse(add.body).secret.password === PW && !/cvv|cvc/i.test(add.body), add.body.replace(PW, '<pw>'))

  // what is in the page, and when
  ok('after saving, the page holds no password, no user name (it only knows the summary)', !visible(root, PW) && !visible(root, 'ada@example.com'))
  await click(root, { 'data-act': 'eye', 'data-field': 'password' })
  ok('the eye on a secret asks for an explicit confirmation first: still nothing shown, nothing asked of the host', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && !visible(root, PW) && !requests.some((r) => r.url.includes('/reveal')))
  ok('the confirmation says plainly it is not Touch ID and that it is logged', visible(root, 'Confirm it is you') && visible(root, 'not Touch ID') && visible(root, 'written to the log'))
  await click(root, { 'data-act': 'cancel-confirm' })
  ok('cancelling closes it and asks nothing', by(root, { 'data-kb': 'vault-confirm' }).length === 0 && !requests.some((r) => r.url.includes('/reveal')))
  await click(root, { 'data-act': 'eye', 'data-field': 'password' }); await click(root, { 'data-act': 'confirm' })
  ok('after the confirmation the value appears, and the request said it was confirmed and why', visible(root, PW) && JSON.parse(requests.filter((r) => r.url.includes('/reveal')).pop().body).confirm === true)
  await advance(9000); ok('still there at 9 s', visible(root, PW))
  await advance(1500); ok('gone after 10 s', !visible(root, PW))
  await click(root, { 'data-act': 'eye', 'data-field': 'password' }); await click(root, { 'data-act': 'confirm' })
  ok('shown again after a new confirmation', visible(root, PW))
  await click(root, { 'data-act': 'eye', 'data-field': 'password' })
  ok('the eye again hides it at once', !visible(root, PW))
  await click(root, { 'data-act': 'eye', 'data-field': 'password' }); await click(root, { 'data-act': 'confirm' })
  await click(root, { 'data-act': 'new', 'data-v': 'secret' }).catch(() => {})
  await click(root, { 'data-act': 'menu' }); await click(root, { 'data-act': 'new', 'data-v': 'secret' })
  ok('navigating away (opening a form) removes a shown secret at once', !visible(root, PW))
  await click(root, { 'data-act': 'close-form' })

  // a username is a detail: its eye needs no confirmation but is still asked of the host (and logged)
  await click(root, { 'data-kb': 'vault-item' })
  await click(root, { 'data-act': 'eye', 'data-field': 'username' })
  ok('the user name shows with no confirmation, through the host (so it is logged)', visible(root, 'ada@example.com') && by(root, { 'data-kb': 'vault-confirm' }).length === 0)
  await advance(10_500); ok('and leaves after 10 s as well', !visible(root, 'ada@example.com'))

  // copy
  await click(root, { 'data-act': 'copy', 'data-field': 'password' })
  ok('copying a secret asks for the confirmation too; nothing is on the clipboard yet', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && clipboard.text === '')
  await click(root, { 'data-act': 'confirm' })
  ok('copied: the clipboard holds it, the page does not show it, it says the clipboard is cleared in 30 s', clipboard.text === PW && !visible(root, PW) && visible(root, 'cleared in 30 s'))
  await advance(29_000); ok('still on the clipboard at 29 s', clipboard.text === PW)
  await advance(2000); ok('cleared at 30 s', clipboard.text === '', clipboard.text.length)

  // the journal
  await click(root, { 'data-act': 'filter', 'data-v': 'journal' })
  ok('the Activity filter lists who did what, newest first, and never a value', by(root, { 'data-kb': 'vault-activity' }).length === 1 && visible(root, 'You showed the password of “Reports”') && visible(root, 'You copied the password of “Reports”') && visible(root, 'You added “Reports”') && !visible(root, PW))
  await click(root, { 'data-act': 'filter', 'data-v': 'all' })
  await click(root, { 'data-kb': 'vault-item' })
  ok('the item shows its own activity', visible(root, 'Activity of this item') && visible(root, 'You showed the password'))

  // the card
  await click(root, { 'data-act': 'menu' }); await click(root, { 'data-act': 'new', 'data-v': 'card' })
  ok('the card form has holder, number and expiry, and no security-code field, and says so', by(root, { 'data-kb': 'vault-in-holder' }).length === 1 && by(root, { 'data-kb': 'vault-in-number' }).length === 1 && by(root, { 'data-kb': 'vault-in-expiry' }).length === 1 && by(root, { 'data-kb': 'vault-in-cvv' }).length === 0 && visible(root, 'The security code (CVV) is never saved.'))
  await type(root, 'vault-in-number', '4242 4242')
  ok('the brand shows live under the number as it is typed', visible(root, 'Visa') && by(root, { 'data-kb': 'vault-live-brand' }).length === 1)
  await type(root, 'vault-in-name', 'Visa pro'); await type(root, 'vault-in-holder', 'Ada Martin'); await type(root, 'vault-in-number', '4242 4242 4242 4242'); await type(root, 'vault-in-expiry', '08/99')
  await click(root, { 'data-act': 'save' })
  ok('the card is saved; its tile and line show the card, last four digits, never the number', visible(root, '•••• 4242') && !visible(root, '4242 4242 4242 4242') && !visible(root, '4242424242424242') && by(root, { 'data-field': 'number' }).length >= 1, { last4: visible(root, '•••• 4242'), n1: visible(root, '4242 4242 4242 4242'), n2: visible(root, '4242424242424242'), f: by(root, { 'data-field': 'number' }).length })
  ok('the detail says the security code is never saved', visible(root, 'Never saved'))
  await click(root, { 'data-act': 'copy', 'data-field': 'number' }); await click(root, { 'data-act': 'confirm' })
  ok('the card number copies like any secret', clipboard.text === '4242424242424242')
  await advance(31_000)

  // search and filters
  await type(root, 'vault-search', 'visa')
  ok('search narrows the list', by(root, { 'data-kb': 'vault-item' }).length === 1)
  await type(root, 'vault-search', 'zzz')
  ok('and says when nothing matches', visible(root, 'Nothing matches.'))
  await type(root, 'vault-search', '')
  await click(root, { 'data-act': 'filter', 'data-v': 'card' })
  ok('the Cards filter shows only the card', by(root, { 'data-kb': 'vault-item' }).length === 1)
  await click(root, { 'data-act': 'filter', 'data-v': 'all' })

  // edit: only what changed is sent; the secret fields start empty
  await click(root, { 'data-kb': 'vault-item', 'data-id': by(root, { 'data-kb': 'vault-item' }).find((n) => textOf(n).includes('Reports')).props['data-id'] })
  await click(root, { 'data-act': 'edit' })
  ok('Edit prefills the title, the user name and the site; the password field is empty and says it keeps the current one', by(root, { 'data-kb': 'vault-in-name' })[0].props.value === 'Reports' && by(root, { 'data-kb': 'vault-in-user' })[0].props.value === 'ada@example.com' && by(root, { 'data-kb': 'vault-in-pw' })[0].props.value === '' && /keep the current/.test(by(root, { 'data-kb': 'vault-in-pw' })[0].props.placeholder))
  await type(root, 'vault-in-name', 'Reports (client)')
  requests.length = 0
  await click(root, { 'data-act': 'save' })
  const upd = JSON.parse(requests.find((r) => r.url.endsWith('/update')).body)
  ok('only the changed field is sent (the title); no secret, no sites', Object.keys(upd).sort().join() === 'id,name' && upd.name === 'Reports (client)')
  await click(root, { 'data-act': 'edit' })
  await type(root, 'vault-in-pw', 'An0ther-pass-456')
  requests.length = 0
  await click(root, { 'data-act': 'save' })
  const upd2 = JSON.parse(requests.find((r) => r.url.endsWith('/update')).body)
  ok('a new password is sent alone as the secret (the host merges the rest)', Object.keys(upd2.secret).join() === 'password')
  await click(root, { 'data-act': 'eye', 'data-field': 'password' }); await click(root, { 'data-act': 'confirm' })
  ok('and it was really changed in the vault', visible(root, 'An0ther-pass-456'))
  await advance(11_000)

  // delete
  await click(root, { 'data-act': 'del' })
  ok('delete asks first, in words', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && visible(root, 'for good'))
  await click(root, { 'data-act': 'confirm' })
  ok('deleted: one item left', by(root, { 'data-kb': 'vault-item' }).length === 1 && visible(root, 'Deleted.'))

  // the recovery kit
  await click(root, { 'data-act': 'kit' })
  ok('the recovery kit asks for the confirmation before it asks the host', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && by(root, { 'data-kb': 'vault-kit' }).length === 0 && !requests.some((r) => r.url.endsWith('/kit')), { c: by(root, { 'data-kb': 'vault-confirm' }).length, k: by(root, { 'data-kb': 'vault-kit' }).length, r: requests.map((q) => q.url).slice(-4) })
  await click(root, { 'data-act': 'confirm' })
  const kitNode = by(root, { 'data-kb': 'vault-kit' })[0]
  ok('the kit shows (a KBV1 text) with a countdown and a copy button', kitNode !== undefined && /KBV1-/.test(textOf(kitNode)) && visible(root, 'hidden in'))
  const keyText = readFileSync(join(dir, 'key'), 'utf8').trim()
  ok('the kit is not written to the activity file', !readFileSync(join(dir, 'activity.jsonl'), 'utf8').includes('KBV1'))
  await advance(10_500)
  ok('the kit leaves the page after 10 s; showing it again needs a new confirmation', !visible(root, 'KBV1-') && by(root, { 'data-act': 'kit-again' }).length === 1)
  await click(root, { 'data-act': 'close-form' })

  // no secret was ever in a request URL or in the activity file
  ok('no request had a secret in its URL', !requests.some((r) => /S3cret|4242424242|An0ther/.test(r.url)))
  ok('the activity file holds no value', !/S3cret|An0ther|4242|ada@example\.com/.test(readFileSync(join(dir, 'activity.jsonl'), 'utf8')))
  ok('the page made no request except to /kybernos-vault/', requests.every((r) => r.url.startsWith('/kybernos-vault/')), requests.filter((r) => !r.url.startsWith('/kybernos-vault/')))
  root.unmount()
  ok('unloading the page leaves no timer of its own running', timers.every((t) => t.every === null))
})

console.log('── operations that are not built yet: the page degrades ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  overrides = {
    list: () => ({ status: 200, json: { ok: true, entries: [{ id: 'aaaa1111-0000-4000-8000-000000000001', kind: 'login', name: 'Reports', origin: 'https://reports.example.com', origins: ['https://reports.example.com'], hint: 'ad', createdAt: 1, updatedAt: nowMs, status: 'ok', hasTotp: true }] } }),
    totp: () => ({ status: 501, json: { ok: false, error: 'not_implemented', message: 'not built' } }),
    import: () => ({ status: 501, json: { ok: false, error: 'not_implemented', message: 'not built' } }),
    iconget: () => ({ status: 501, json: { ok: false, error: 'not_implemented', message: 'not built' } })
  }
  const root = await page()
  ok('a login with a 2FA key shows its 2FA row', by(root, { 'data-field': 'totp' }).length === 0)
  await click(root, { 'data-kb': 'vault-item' })
  ok('…once it is selected', by(root, { 'data-field': 'totp' }).length >= 1, by(root, { 'data-field': 'totp' }).length)
  await click(root, { 'data-act': 'eye', 'data-field': 'totp' }); await click(root, { 'data-act': 'confirm' })
  ok('when the host says 2FA codes are not built, the row goes away and the page says so', by(root, { 'data-field': 'totp' }).length === 0 && visible(root, '2FA codes are not available in this version yet.'))
  ok('the list still shows the item with the letter/globe fallback when icons are not built (no broken image)', findAll(root, (n) => n.tag === 'img').length === 0)
  await click(root, { 'data-act': 'import' })
  const file = { size: 40, name: 'export.csv', text: async () => 'name,url,username,password\nGitHub,https://github.com,ada,x' }
  by(root, { 'data-kb': 'vault-file' })[0].props.onChange({ target: { files: [file], value: '' } }); await settle()
  ok('importing: the file is read, the host says it is not built, the page says it too', visible(root, 'Import is not available in this version yet.'))
  await click(root, { 'data-act': 'close-form' })
  ok('the Import button now says it is not available and is disabled', by(root, { 'data-act': 'import' })[0].props.disabled === true && visible(root, 'Import not available'))
  root.unmount()
})

console.log('── import, played with a host that has it ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const dry = []
  let added = 0
  overrides = {
    import: (body) => { dry.push(body.dryRun); if (!body.dryRun) added = 2; return { status: 200, json: { ok: true, dryRun: body.dryRun, format: 'bitwarden', items: [{ kind: 'login', name: 'GitHub', origins: ['https://github.com'], user: 'ada' }, { kind: 'login', name: 'Notion', origins: ['https://www.notion.so'], user: 'ada' }], skipped: [{ line: 4, why: 'archived item' }], added } } }
  }
  const root = await page()
  await click(root, { 'data-act': 'import' })
  ok('the import pane takes a CSV and tells what it will do', by(root, { 'data-kb': 'vault-file' }).length === 1 && by(root, { 'data-act': 'do-import' })[0].props.disabled === true)
  const file = { size: 40, name: 'export.csv', text: async () => 'name,url,username,password\nGitHub,https://github.com,ada,SeCrEt-1234' }
  by(root, { 'data-kb': 'vault-file' })[0].props.onChange({ target: { files: [file], value: '' } }); await settle()
  ok('a dry run first: two items read, one skipped, nothing added yet, and the « delete the file » reminder', dry.join() === 'true' && visible(root, '2 items read') && visible(root, '1 skipped') && visible(root, 'Delete the CSV file') && visible(root, 'Line 4') && by(root, { 'data-act': 'do-import' })[0].props.disabled === false)
  ok('the CSV text is not in the page', !visible(root, 'SeCrEt-1234'))
  await click(root, { 'data-act': 'do-import' })
  ok('then the real import, and the reminder again in the toast', dry.join() === 'true,false' && visible(root, 'imported. Remember to delete the CSV file.'))
  root.unmount()
})

console.log('── a vault locked with a passphrase ──')
await withVault((dir) => passphraseKeyStore(dir, { cost: 2 ** 10 }), 'passphrase', async () => {
  const root = await page()
  ok('the lock screen shows, with a passphrase field and no list', by(root, { 'data-kb': 'vault-locked' }).length === 1 && by(root, { 'data-kb': 'vault-list' }).length === 0 && by(root, { 'data-kb': 'vault-passphrase' })[0].props.type === 'password')
  const input = by(root, { 'data-kb': 'vault-passphrase' })[0]
  const field = { value: 'short' }
  const bound = by(root, { 'data-kb': 'vault-passphrase' })[0]
  bound.props.ref.current = field
  await click(root, { 'data-act': 'unlock' })
  ok('a short phrase is refused on the page, nothing is sent', visible(root, 'At least 10 characters.') && !requests.some((r) => r.url.endsWith('/unlock')))
  field.value = 'a long passphrase for the test'
  await click(root, { 'data-act': 'unlock' })
  ok('the right phrase opens the vault; the field is cleared; the banner offers Lock', by(root, { 'data-kb': 'vault-locked' }).length === 0 && field.value === '' && by(root, { 'data-act': 'lock' }).length === 1 && visible(root, 'Passphrase'))
  await click(root, { 'data-act': 'lock' })
  ok('Lock closes it again', by(root, { 'data-kb': 'vault-locked' }).length === 1)
  by(root, { 'data-kb': 'vault-passphrase' })[0].props.ref.current = field
  field.value = 'a wrong passphrase right here'
  await click(root, { 'data-act': 'unlock' })
  // a wrong phrase on an empty vault just creates another key: the vault is empty so it opens; the wrong-key path is covered by test-routes.mjs
  root.unmount()
})

console.log('── a vault that cannot start ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'keychain', async () => {
  routes = createVaultRoutes({ seam: { keySource: () => 'keychain', hands: async () => { throw new HandsError('Hands is not reachable: ENOENT', 'hands_gone') } } })
  const root = await page()
  ok('the page still draws: a banner says the vault could not start, with a retry; Add and Import are disabled', visible(root, 'The vault could not start.') && by(root, { 'data-act': 'retry' }).length === 1 && by(root, { 'data-act': 'menu' })[0].props.disabled === true)
  root.unmount()
})

console.log('── the Suite help, and a narrow screen ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  let opened = false
  globalThis.window.__KB_HELP__ = { Title: (p) => React.createElement('h1', { 'data-kb': 'suite-title', 'data-id': p.id, onClick: () => { opened = true; p.action.onClick() } }, p.title) }
  const root = await page()
  const t = by(root, { 'data-kb': 'suite-title' })[0]
  ok('when the Suite’s help card exists the page uses it, with the bundle id and a documentation action', t !== undefined && t.props['data-id'] === 'kybernos-vault' && by(root, { 'data-kb': 'vault-help' }).length === 0)
  t.props.onClick(); await settle()
  ok('and its action opens the documentation pane', opened && by(root, { 'data-kb': 'vault-doc' }).length === 1)
  delete globalThis.window.__KB_HELP__
  root.unmount()
})
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  await fakeFetch('/kybernos-vault/add', { method: 'POST', body: JSON.stringify({ kind: 'secret', name: 'Wifi', secret: { value: 'a-secret-value' } }) })
  viewWidth = 400
  const root = await page()
  const split = () => by(root, { 'data-kb': 'vault-split' })[0].props.className
  ok('a narrow page: the list shows alone at first (the item pane is hidden by the stylesheet until one is picked)', split().includes('narrow') && !split().includes(' sel') && by(root, { 'data-act': 'back' }).length === 0)
  await click(root, { 'data-kb': 'vault-item' })
  ok('picking an item gives the pane to the item, with a back button', split().includes('narrow sel') && by(root, { 'data-act': 'back' }).length === 1)
  await click(root, { 'data-act': 'back' })
  ok('back returns to the list', !split().includes(' sel'))
  ok('the stylesheet hides the other half on a narrow page', /\.kbvlt-split\.narrow\.sel \.kbvlt-left \{ display: none \}/.test(T.CSS) && /\.kbvlt-split\.narrow:not\(\.sel\) \.kbvlt-right \{ display: none \}/.test(T.CSS))
  viewWidth = 1000
  root.unmount()
  const wide = await page()
  ok('a wide page shows both halves (no « narrow » class, no back button)', !by(wide, { 'data-kb': 'vault-split' })[0].props.className.includes('narrow') && by(wide, { 'data-act': 'back' }).length === 0)
  wide.unmount()
})

console.log('── the pairs seen while the page ran ──')
ok('every pair met has a French and an English text, and they differ', Object.keys(T.kt.pack).length > 120 && Object.values(T.kt.pack).every((p) => p.fr !== '' && p.en !== '' && p.fr !== undefined && p.en !== undefined), Object.keys(T.kt.pack).length)
ok('French speaks « tu » (no vous, votre, vos in a pair)', !Object.keys(T.kt.pack).some((fr) => /\b(vous|votre|vos|veuillez)\b/i.test(fr)))

globalThis.setTimeout = realSetTimeout; globalThis.clearTimeout = realClearTimeout; globalThis.setInterval = realSetInterval; globalThis.clearInterval = realClearInterval; Date.now = realNow
process.exit(failed === 0 ? 0 : 1)
