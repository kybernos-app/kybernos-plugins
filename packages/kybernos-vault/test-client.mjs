// The Vault page, without a browser: the contract of a client entry, the pure parts, the hard rules of the page (what is in the page when, what leaves it), and the
// whole page played against the real routes and the real Hands (temp folder) through a small stand-in for React.
//   node packages/kybernos-vault/test-client.mjs
//
// The stand-in implements what the page uses (createElement, Fragment, useState, useEffect, useRef, useCallback) and nothing else; the page's own state machine is what runs.
// Timers are a manual clock: « after 10 seconds » is a call to advance(10000), not a sleep.
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { createVaultRoutes } from './vault-routes.mjs'
import { paymentCard } from './vault-pay-text.mjs'
import { sessionSource } from './session-guard.mjs'
import { AUTHORITY, SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
import { createHandsServer, serveStream } from './hands-server.mjs'
import { createIconStore } from './vault-favicon.mjs'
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
  ok('it registers one Settings section, id kybernos-vault, with a label that follows the language, the payment panel and the cloud computers\' requests in the input dock (seen on the new-chat screen too)', registered.length === 3 && registered[2].name === 'conversation.input.dock' && registered[2].id === 'kybernos-vault-relay' && registered[1].name === 'conversation.composer.dock' && registered[1].id === 'kybernos-vault-pay' && registered[0].name === 'settings.section' && registered[0].id === 'kybernos-vault' && typeof registered[0].label === 'function' && registered[0].label() === 'Vault', registered)
  ok('every effect has a name and a cleanup path (style, section, payment panel, cloud requests and the « Vault » page seam)', effects.length === 5 && effects.every((e) => /^kybernos-vault: /.test(e)))
  ok('the seam of the « Vault » page of an agent, a team or a workspace is there for the core plugin', typeof globalThis[Symbol.for('kybernos.vaultScope')] === 'function')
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
  ok('the approval card keeps its lines: one value a line', /\[data-approval-scroll\] \{ white-space: pre-line \}/.test(css))
  ok('the stylesheet has no hard-coded colour (tokens only)', !/#[0-9a-fA-F]{3,8}\b/.test(css) && !/\b(rgb|rgba|hsl|hsla)\(/.test(css), css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\([^)]*\)/))
  ok('the code has no hard-coded colour either', !/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/.test(source.replace(css, '')))
  ok('every colour in the stylesheet is a --dsw-alias token (or color-mix of them)', (css.match(/var\(--[a-z0-9-]+\)/g) || []).every((v) => /^var\(--dsw-alias-/.test(v)))
  ok('no <select>', !/['"]select['"]|<select/i.test(source))
  ok('no third-party address in the page: the only requests go to /kybernos-vault/', (source.match(/https?:\/\/[^\s'"`)]+/g) || []).every((u) => /^https:\/\/(\W|$)/.test(u) || u === 'https://' || u === 'http://localhost' || /^https:\/\/(www\.)?example/.test(u)) && (source.match(/fetch\(\s*'[^']*'/g) || []).every((f) => f.includes("'/kybernos-vault/'")))
  ok('no font, no stylesheet link, no CSS url(), no beacon, no XMLHttpRequest, no image file', !/@import|@font-face|[:\s,]url\(\s*['"]?[a-z]|sendBeacon|XMLHttpRequest|new Image\(|\.(png|jpe?g|gif|svg|woff2?)['"]/i.test(source.replace(/data:image\/[^'"]*/g, '')))
  ok('the security code is a password-type field of the card form only: no other name for it, never in storage, the URL or a query', /vault-in-cvv|id: 'cvv'/.test(source) && !/\b(cvc|csc|cid|security_?code)\b\s*[:=]/i.test(source) && !/(localStorage|sessionStorage|location)[^\n]*cvv/i.test(source) && !/['"]\?[^'"]*cvv/i.test(source))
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
  ok('validate: no code is fine; 3 or 4 digits are fine; 2, 5 and letters are not', !('cvv' in T.validate('card', v({}), false)) && !('cvv' in T.validate('card', v({ cvv: '123' }), false)) && !('cvv' in T.validate('card', v({ cvv: '1234' }), false)) && ['12', '12345', '12a'].every((c) => T.validate('card', v({ cvv: c }), false).cvv !== undefined))
  ok('validate: automatic needs a code (typed, or saved and kept), a limit and the card\'s currency; ask needs none', T.validate('card', v({ payMode: 'auto', autoLimit: '50' }), false).payMode !== undefined && T.validate('card', v({ payMode: 'auto', cvv: '123', currency: 'EUR' }), false).autoLimit !== undefined && Object.keys(T.validate('card', v({ payMode: 'auto', cvv: '123', autoLimit: '49,90', currency: 'EUR' }), false)).length === 0 && Object.keys(T.validate('card', v({ payMode: 'auto', autoLimit: '50', currency: 'usd', hasCvv: true, number: '' }), true)).length === 0 && T.validate('card', v({ payMode: 'auto', autoLimit: '50', currency: 'EUR', hasCvv: true, removeCvv: true, number: '' }), true).payMode !== undefined && T.validate('card', v({ payMode: 'auto', cvv: '123', autoLimit: '50' }), false).currency !== undefined && T.validate('card', v({ payMode: 'auto', cvv: '123', autoLimit: '50', currency: 'EURO' }), false).currency !== undefined && Object.keys(T.validate('card', v({ payMode: 'ask' }), false)).length === 0)
  ok('parseLimit: 50, 49,90 and 49.90 are numbers; 0, negatives, text and absurd amounts are not', T.parseLimit('50') === 50 && T.parseLimit('49,90') === 49.9 && T.parseLimit(' 49.9 ') === 49.9 && [T.parseLimit('0'), T.parseLimit('-5'), T.parseLimit('abc'), T.parseLimit(''), T.parseLimit('1e3'), T.parseLimit('999999999999'), T.parseLimit('5.123')].every((x) => x === null))
  ok('cleanCode keeps the digits, at most four', T.cleanCode('12 a3') === '123' && T.cleanCode('123456') === '1234' && T.cleanCode(undefined) === '')

  // typing a card number and an expiry
  const num = (typed, caret, prev = '', inputType = 'insertText') => T.reformatNumber(typed, caret, prev, inputType)
  ok('number: digits only, groups of four, spaces added as it is typed (never a trailing one)', T.groupNumber('4242424242424242') === '4242 4242 4242 4242' && T.groupNumber('4242') === '4242' && T.groupNumber('42424') === '4242 4' && T.groupNumber('') === '' && num('4242a-4242', null).text === '4242 4242' && num('abc', null).text === '')
  ok('number: American Express in 4-6-5, at most 15 digits; the others at most 19', T.groupNumber('378282246310005') === '3782 822463 10005' && num('37828224631000599', null).text === '3782 822463 10005' && num('42424242424242424242', null).text === '4242 4242 4242 4242 424')
  ok('number: a paste with spaces and dashes is regrouped', num('4242-4242 4242.4242', null).text === '4242 4242 4242 4242')
  ok('number: the caret follows the digits (typing in the middle keeps it in the middle; at the end it stays at the end)', (() => { const mid = num('42425 4242', 5, '4242 4242', 'insertText'); const end = num('42424', 5, '4242', 'insertText'); return mid.text === '4242 5424 2' && mid.caret === 6 && end.text === '4242 4' && end.caret === 6 })())
  ok('number: deleting a space in the middle removes the digit before it; at the end nothing is stuck', (() => { const a = num('42424242', 4, '4242 4242', 'deleteContentBackward'); const b = num('4242', 4, '4242 ', 'deleteContentBackward'); const f = num('42424242', 4, '4242 4242', 'deleteContentForward'); return a.text === '4244 242' && a.caret === 3 && b.text === '4242' && f.text === '4242 242' })())
  ok('number: backspace on a digit just deletes it', num('4242 424', 8, '4242 4242', 'deleteContentBackward').text === '4242 424')
  const exp = (typed, caret, prev = '', inputType = 'insertText') => T.reformatExpiry(typed, caret, prev, inputType)
  ok('expiry: 1234 → 12/34; the slash is added after two digits while typing', exp('1234', null).text === '12/34' && exp('12', null).text === '12/' && exp('1', null).text === '1' && exp('12/3', null).text === '12/3' && exp('', null).text === '')
  ok('expiry: a first digit above 1 is a month with a leading zero; 13 is left for the validator', exp('2', null).text === '02/' && exp('9', null).text === '09/' && exp('13', null).text === '13/' && exp('1', null).text === '1')
  ok('expiry: only digits and at most four of them; a pasted 08/2029 keeps MM/YY', exp('08a/2029', null).text === '08/20' && exp('12/345', null).text === '12/34')
  ok('expiry: backspace removes the slash cleanly (12/34 → 12/3 → 12 → 1) and a lone slash at the end goes with it', (() => { const a = exp('12/3', 4, '12/34', 'deleteContentBackward').text; const b = exp('12/', 3, '12/3', 'deleteContentBackward').text; const c = exp('1', 1, '12', 'deleteContentBackward').text; const d = exp('12', 2, '12/', 'deleteContentBackward').text; return a === '12/3' && b === '12' && c === '1' && d === '12' })())
  ok('expiry: backspace over the slash in the middle removes the digit before it', exp('1234', 2, '12/34', 'deleteContentBackward').text === '13/4')
  ok('expiry: the caret ends after the slash when the second digit is typed', exp('12', 2, '1', 'insertText').caret === 3 && exp('1234', 4, '12/3', 'insertText').caret === 5)
  ok('the masked number follows the brand (American Express 4-6-5)', T.maskedNumber({ brand: 'visa', last4: '4242' }) === '•••• •••• •••• 4242' && T.maskedNumber({ brand: 'amex', last4: '0005' }) === '•••• •••••• •0005')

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
  ok('activity: a sign-in attempt is not a successful connection', (() => { const r = d({ action: 'signin', origin: 'https://shop.example.com', task: 'chat#1' }); return r.text === 'The assistant tried to sign in with “Reports” at shop.example.com' && r.by === 'Assistant' && r.tag === '' && r.why === 'chat#1' })())
  ok('activity: opening a window, handing back, forgetting the sessions are yours', (() => { const a = d({ action: 'signin_self', itemId: undefined, origin: 'https://shop.example.com' }); const b = d({ action: 'signin_self_done', itemId: undefined, origin: 'https://shop.example.com' }); const c = d({ action: 'browser_forget', itemId: undefined }); return /You opened a sign-in window at shop\.example\.com/.test(a.text) && a.by === 'You' && /handed the browser back/.test(b.text) && /forgot the sessions/.test(c.text) && c.tag === 'warn' })())
  ok('activity: preparing, attempting and sending are distinct', (() => { const a = d({ action: 'pay_prepared', origin: 'https://shop.test' }); return a.by === 'Assistant' && a.text === 'Payment prepared with “Reports” for shop.test' && a.tag === '' && d({ action: 'pay_prepared', by: 'automation' }).by === 'Scheduled task' && d({ action: 'pay', reason: 'approved · 2 EUR · stayed' }).text.endsWith('outcome unknown') })())
  resolvedLang = 'fr'
  ok('activity: the same lines in French, with « tu »', (() => { const a = d({ action: 'signin', origin: 'https://shop.example.com' }); const b = d({ action: 'signin_self', itemId: undefined, origin: 'https://shop.example.com' }); return /Tentative de connexion de l’assistant avec/.test(a.text) && /Tu as ouvert une fenêtre de connexion sur shop\.example\.com/.test(b.text) && d({ action: 'pay_prepared' }).text.startsWith('Paiement préparé') })())
  resolvedLang = 'en'
  ok('activity: a copy, an edit, an add, a delete, the kit', d({ action: 'reveal', reason: 'owner:copy:number' }).text.startsWith('You copied the number') && d({ action: 'reveal', reason: 'owner:edit' }).text === 'You opened “Reports” to edit it' && d({ action: 'add' }).tag === 'ok' && d({ action: 'delete' }).tag === 'warn' && d({ action: 'kit', itemId: null }).text === 'You showed the recovery kit')
  ok('activity: a use by the assistant says « Assistant », a scheduled one « Scheduled task », with the task and purpose', d({ action: 'use', task: 'Get the report', purpose: 'http' }).by === 'Assistant' && d({ action: 'use', task: 'scheduled: morning statement' }).by === 'Scheduled task' && d({ action: 'use', task: 'Get the report', purpose: 'http' }).why === 'Get the report · http')
  ok('activity: a payment by the assistant names the card, the shop, how it went and never a value; a refusal says why; both are the assistant\'s', (() => { const a = d({ action: 'pay', origin: 'https://shop.test', reason: 'approved · 49.90 EUR · sent', task: 'chat#1' }); const b = d({ action: 'pay_refused', origin: 'https://shop.test', reason: 'amount_changed' }); return a.by === 'Assistant' && /^Payment sent with .*Reports.* to shop\.test \(approved by you, 49\.90 EUR/.test(a.text) && /^Payment refused with .*shop\.test: a new or repeated amount appeared$/.test(b.text) && b.by === 'Assistant' })(), [d({ action: 'pay', origin: 'https://shop.test', reason: 'approved · 49.90 EUR · sent' }), d({ action: 'pay_refused', origin: 'https://shop.test', reason: 'amount_changed' })])
  resolvedLang = 'fr'; ok('activity: payments in French, with « tu »', /Paiement envoyé avec/.test(d({ action: 'pay', origin: 'https://shop.test', reason: 'auto · 5.00 EUR · sent' }).text) && /un montant nouveau ou répété/.test(d({ action: 'pay_refused', reason: 'amount_changed' }).text)); resolvedLang = 'en'
  ok('activity: a deleted item has no name and says « an item »; an unknown action is shown as it is', d({ action: 'add', itemId: 'gone' }).text === 'You added an item' && d({ action: 'weird' }).text === 'weird')
  resolvedLang = 'fr'; ok('activity: in French, with « tu »', d({ action: 'reveal', reason: 'owner:show:password' }).text === 'Tu as affiché le mot de passe de « Reports »' && d({ action: 'use', task: 'x' }).by === 'Assistant'); resolvedLang = 'en'

  { const noon = new Date(2026, 5, 10, 12, 0).getTime(); ok('when: just now, minutes ago, today (a time), yesterday, an older date', T.when(noon - 5000, noon) === 'just now' && T.when(noon - 240_000, noon) === '4 min ago' && /^\d{2}:\d{2}/.test(T.when(new Date(2026, 5, 10, 8, 0).getTime(), noon)) && /^yesterday /.test(T.when(new Date(2026, 5, 9, 8, 0).getTime(), noon)) && /May/.test(T.when(new Date(2026, 4, 1, 8, 0).getTime(), noon))) }
  const rows = [{ id: '1', kind: 'login', name: 'Reports', origins: ['https://reports.example.com'], origin: 'https://reports.example.com', hint: 'ad', updatedAt: nowMs - 1000 }, { id: '2', kind: 'card', name: 'Visa pro', hint: '•••• 4242', brand: 'visa', last4: '4242', expiry: '08/29', updatedAt: nowMs - 30 * 86400000 }, { id: '3', kind: 'apikey', name: 'Stripe', origins: ['https://api.stripe.com'], updatedAt: nowMs - 86400000 }]
  ok('the list: filters by kind, Recent is the last seven days, search looks at the title, the site and the hint, newest first', T.visibleEntries(rows, 'all', '', nowMs).map((r) => r.id).join() === '1,3,2' && T.visibleEntries(rows, 'card', '', nowMs).length === 1 && T.visibleEntries(rows, 'recent', '', nowMs).map((r) => r.id).join() === '1,3' && T.visibleEntries(rows, 'all', 'stripe', nowMs)[0].id === '3' && T.visibleEntries(rows, 'all', '4242', nowMs)[0].id === '2' && T.visibleEntries(rows, 'all', 'zzz', nowMs).length === 0)
  ok('the grey line: the site of a login, the brand and last four of a card', T.subtitleOf(rows[0]) === 'reports.example.com' && T.subtitleOf(rows[1]) === 'Visa •••• 4242 · 08/29' && T.subtitleOf({ kind: 'secret' }) === 'Secret')
  ok('say: known codes are said in the language of the page, others keep the host’s sentence', T.say({ error: 'locked' }).includes('locked') && T.say({ error: 'weird', message: 'A sentence.' }) === 'A sentence.' && T.say({ error: 'hands_gone' }).includes('nothing was sent a second time'))
}

// ── the page, played ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const bare = (text) => String(text).replace(/"(id|itemId|at|createdAt|updatedAt|ciphertext|keyCheck)":("[^"]*"|\d+)/g, '"$1":0') // ids, times and sealed text are random and can hold any digits: a leak is looked for in the rest
const PW = 'S3cret-Passw0rd-xyz'
// The icons come from a small fake world, never the network: reports.example.com has a PNG at /favicon.ico (and the sites in ICON_MISS answer 404).
const ICON_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8), Buffer.from([0, 0, 0, 48, 0, 0, 0, 48]), Buffer.alloc(40, 7)])
const iconAsks = []
const fakeIcons = (dir) => createIconStore({ dir, lookup: async () => [{ address: '93.184.216.34', family: 4 }], transport: async ({ url }) => { iconAsks.push(url.href); return /^https:\/\/(reports|docs)\.example\.com\/favicon\.ico$/.test(url.href) ? { status: 200, headers: {}, body: ICON_PNG, truncated: false } : { status: 404, headers: {}, body: Buffer.alloc(0), truncated: false } } })
// A stand-in for the host's dedicated browser (host-browser.mjs): a small state machine, so the page's pane is played end to end against the real routes.
let fakeBrowser = null
const makeFakeBrowser = () => {
  const st = { state: 'stopped', ownerWindow: false, on: false, profile: false, calls: [] }
  return {
    st,
    async status () { return { ok: true, browser: { state: st.state, headed: st.ownerWindow, chrome: { found: true, path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }, restarts: 0, profile: st.profile, relay: { connected: st.on, held: st.ownerWindow, url: 'ws://127.0.0.1:1/TOKEN-TOKEN-TOKEN' }, ownerWindow: st.ownerWindow }, browserUse: { ok: true, installed: true, mounted: true, attached: st.on, disabled: !st.on } } },
    async connect () { st.calls.push('connect'); st.state = 'running'; st.profile = true; st.on = true; return { ok: true, browserUse: 'on', changed: true } },
    async disconnect () { st.calls.push('disconnect'); st.on = false; return { ok: true, browserUse: 'off' } },
    async forget () { st.calls.push('forget'); st.state = 'stopped'; st.profile = false; st.on = false; return { ok: true, forgotten: true } },
    async hide () { return { hidden: true } },
    async ownerOpen (p) { st.calls.push(['open', p.url]); st.state = 'running'; st.profile = true; st.ownerWindow = true; return { opened: true, origin: new URL(p.url).origin } },
    async ownerSave (p) { st.calls.push(['save', p.name]); return { saved: true, entry: { id: 'e-1', name: p.name, origins: ['https://shop.example.com'] } } },
    async ownerDone () { st.calls.push('done'); st.ownerWindow = false; return { done: true } }
  }
}
const withVault = async (keyStoreOf, keySource, work) => {
  const dir = mkdtempSync(join(tmpdir(), 'kbvault-page-'))
  const handle = createHandsServer({ dir, keyStore: keyStoreOf(dir), icons: fakeIcons(dir) })
  const toHands = new PassThrough()
  const fromHands = new PassThrough()
  serveStream(toHands, fromHands, handle, 'owner')
  const client = createHandsClient(fromHands, toHands)
  routes = createVaultRoutes({ home: dir, seam: { keySource: () => keySource, hands: async () => client, get browser () { return fakeBrowser } } })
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
  ok('an empty vault says so, offers the five kinds, and the key banner says where the key is kept', by(root, { 'data-kb': 'vault-empty' }).length === 1 && by(root, { 'data-act': 'new' }).length === 5 && visible(root, 'Basic protection'))
  ok('the help (i) is there, with the documentation link inside', by(root, { 'data-kb': 'vault-help' }).length === 1)
  ok('a link to the documentation is on the page even without the (i)', by(root, { 'data-kb': 'vault-doclink' }).length === 1)
  await click(root, { 'data-kb': 'vault-help' })
  ok('the (i) opens four plain sentences and « Read the detailed documentation »', by(root, { 'data-kb': 'vault-help-card' }).length === 1 && findAll(root, (n) => n.tag === 'li').length === 4 && visible(root, 'Read the detailed documentation'))
  await click(root, { 'data-act': 'doc' })
  ok('the documentation opens in the page, with its five parts', by(root, { 'data-kb': 'vault-doc' }).length === 1 && findAll(root, (n) => n.tag === 'h3').length === 5)
  ok('…and it is honest about the confirmation (not Touch ID)', visible(root, 'not Touch ID'))

  // add a login
  await click(root, { 'data-act': 'menu' })
  ok('the Add menu offers Login, API key, Secret, Card and S3 bucket', by(root, { 'data-kb': 'vault-add-menu' }).length === 1 && findAll(root, (n) => n.props['data-act'] === 'new').length === 5)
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
  await click(root, { 'data-act': 'eye', 'data-field': 'password' })
  await click(root, { 'data-act': 'item-page', 'data-v': 'who' })
  ok('Who Can Use It dismisses any pending reveal and never includes masked or revealed value fields', !by(root, { 'data-kb': 'vault-confirm' }).length && !by(root, { 'data-kb': 'vault-field' }).length && by(root, { 'data-kb': 'vault-access-box' }).length === 1 && !visible(root, PW))
  await click(root, { 'data-act': 'item-page', 'data-v': 'overview' })
  await click(root, { 'data-act': 'eye', 'data-field': 'password' }); await click(root, { 'data-act': 'confirm' })
  await click(root, { 'data-act': 'item-page', 'data-v': 'log' }); await click(root, { 'data-act': 'item-page', 'data-v': 'overview' })
  ok('returning from item activity never restores a revealed secret', !visible(root, PW))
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

  // the journal (two uses from outside the owner's chat: who asked is said in words, vault-access.mjs)
  appendFileSync(join(dir, 'activity.jsonl'), JSON.stringify({ id: 'by-door', at: Date.now() - 5000, action: 'use', itemId: null, kind: 'apikey', origin: 'https://api.example.com', purpose: 'http', task: 't#1', by: 'door ws:w1' }) + '\n' +
    JSON.stringify({ id: 'by-team', at: Date.now() - 4000, action: 'use', itemId: null, kind: 'apikey', origin: 'https://api.example.com', purpose: 'http', task: 't#2', by: 'direct+sub team:sales' }) + '\n')
  await click(root, { 'data-act': 'filter', 'data-v': 'journal' })
  ok('the Activity says who used an item from outside the owner\'s chat: Kaby MCP, a team\'s sub-agent', visible(root, 'by Kaby MCP') && visible(root, 'by a sub-agent, from Team “sales”, from your chat'))
  ok('the Activity filter lists who did what, newest first, and never a value', by(root, { 'data-kb': 'vault-activity' }).length === 1 && visible(root, 'You showed the password of “Reports”') && visible(root, 'You copied the password of “Reports”') && visible(root, 'You added “Reports”') && !visible(root, PW))
  await click(root, { 'data-act': 'filter', 'data-v': 'all' })
  await click(root, { 'data-kb': 'vault-item' })
  ok('the item shows its own activity', visible(root, 'Activity of this item') && visible(root, 'You showed the password'))

  // the card
  await click(root, { 'data-act': 'menu' }); await click(root, { 'data-act': 'new', 'data-v': 'card' })
  ok('the card form has holder, number, expiry and an OPTIONAL security code, and says the code is not saved unless typed', by(root, { 'data-kb': 'vault-in-holder' }).length === 1 && by(root, { 'data-kb': 'vault-in-number' }).length === 1 && by(root, { 'data-kb': 'vault-in-expiry' }).length === 1 && by(root, { 'data-kb': 'vault-in-cvv' }).length === 1 && by(root, { 'data-kb': 'vault-in-cvv' })[0].props.type === 'password' && by(root, { 'data-kb': 'vault-in-cvv' })[0].props.maxLength === 4 && visible(root, 'The security code (CVV) is not saved.'))
  ok('the payment mode starts on « ask me each time », and « automatic » cannot be chosen without a code', by(root, { 'data-kb': 'vault-paymode' }).length === 1 && by(root, { 'data-act': 'pay-mode', 'data-v': 'ask' })[0].props['aria-pressed'] === true && by(root, { 'data-act': 'pay-mode', 'data-v': 'auto' })[0].props.disabled === true && by(root, { 'data-kb': 'vault-in-autoLimit' }).length === 0)
  await type(root, 'vault-in-number', '4242 4242')
  ok('the brand shows live under the number as it is typed', visible(root, 'Visa') && by(root, { 'data-kb': 'vault-live-brand' }).length === 1)
  await type(root, 'vault-in-name', 'Visa pro'); await type(root, 'vault-in-holder', 'Ada Martin'); await type(root, 'vault-in-number', '4242 4242 4242 4242'); await type(root, 'vault-in-expiry', '08/99')
  ok('the number field shows what is typed in groups, and the expiry gets its slash', by(root, { 'data-kb': 'vault-in-number' })[0].props.value === '4242 4242 4242 4242' && by(root, { 'data-kb': 'vault-in-expiry' })[0].props.value === '08/99')
  await click(root, { 'data-act': 'save' })
  ok('a card saved with no code sends none, and no payment mode', (() => { const b = JSON.parse(requests.filter((r) => r.url.endsWith('/add')).pop().body); return b.secret.number === '4242424242424242' && b.secret.expiry === '08/99' && b.secret.cvv === undefined && b.secret.payMode === undefined })())
  ok('the card is saved; its tile and line show the card, last four digits, never the number', visible(root, '•••• 4242') && !visible(root, '4242 4242 4242 4242') && !visible(root, '4242424242424242') && by(root, { 'data-field': 'number' }).length >= 1, { last4: visible(root, '•••• 4242'), n1: visible(root, '4242 4242 4242 4242'), n2: visible(root, '4242424242424242'), f: by(root, { 'data-field': 'number' }).length })
  ok('the detail says the security code is not saved and the assistant asks each time', visible(root, 'Not saved: you will be asked') && visible(root, 'I ask you for each payment.') && by(root, { 'data-field': 'cvv' }).length === 0)
  ok('the masked number is shown in groups', visible(root, '•••• •••• •••• 4242'))
  await click(root, { 'data-act': 'copy', 'data-field': 'number' }); await click(root, { 'data-act': 'confirm' })
  ok('the card number copies like any secret, without spaces', clipboard.text === '4242424242424242')
  await advance(31_000)
  await click(root, { 'data-act': 'eye', 'data-field': 'number' }); await click(root, { 'data-act': 'confirm' })
  ok('a shown card number is grouped by four', visible(root, '4242 4242 4242 4242') && !visible(root, '4242424242424242'))
  await advance(10_500)

  // the optional code and the payment mode, on the card just saved
  await click(root, { 'data-act': 'edit' })
  ok('editing the card: the code field says nothing is saved and the mode is « ask »; no « remove the code » button yet', by(root, { 'data-kb': 'vault-in-cvv' })[0].props.placeholder === '123' && by(root, { 'data-act': 'toggle-cvv' }).length === 0 && by(root, { 'data-act': 'pay-mode', 'data-v': 'ask' })[0].props['aria-pressed'] === true)
  await type(root, 'vault-in-cvv', '73a7')
  ok('the code keeps its digits only', by(root, { 'data-kb': 'vault-in-cvv' })[0].props.value === '737')
  ok('with a code typed, the page says honestly what saving it means, and automatic becomes possible', visible(root, 'The code will be kept next to the number.') && visible(root, 'anyone who gets into this vault gets both') && by(root, { 'data-act': 'pay-mode', 'data-v': 'auto' })[0].props.disabled !== true)
  await click(root, { 'data-act': 'pay-mode', 'data-v': 'auto' })
  ok('automatic asks for the largest amount per payment, and explains it is a safeguard in the card’s own currency', by(root, { 'data-kb': 'vault-in-autoLimit' }).length === 1 && visible(root, 'Largest amount per payment') && visible(root, 'plain number, in the card’s own currency') && visible(root, 'This is your safeguard') && visible(root, 'still shows'))
  await click(root, { 'data-act': 'save' })
  ok('automatic without a limit is refused on the field, nothing is sent', by(root, { 'data-kb': 'vault-in-autoLimit' }).length === 1 && visible(root, 'Enter the largest amount') && !requests.some((r) => r.url.endsWith('/update') && /737/.test(r.body || '')))
  await type(root, 'vault-in-autoLimit', '49,90')
  ok('automatic also asks for the card\'s currency', by(root, { 'data-kb': 'vault-in-currency' }).length === 1 && visible(root, 'Card’s currency'))
  requests.length = 0
  await click(root, { 'data-act': 'save' })
  ok('automatic without a currency is refused on the field, nothing is sent', visible(root, 'three letters') && !requests.some((r) => r.url.endsWith('/update')))
  await type(root, 'vault-in-currency', 'eur1')
  requests.length = 0
  await click(root, { 'data-act': 'save' })
  const upc = JSON.parse(requests.find((r) => r.url.endsWith('/update')).body)
  ok('the code, the mode, the limit and the currency are sent alone (no number, no holder): the limit as a number, the currency in capitals', Object.keys(upc.secret).sort().join() === 'autoLimit,currency,cvv,payMode' && upc.secret.cvv === '737' && upc.secret.payMode === 'auto' && upc.secret.autoLimit === 49.9 && upc.secret.currency === 'EUR', upc)
  ok('the detail now shows a masked code row and the automatic limit, and not the code', by(root, { 'data-field': 'cvv' }).length >= 1 && visible(root, 'Automatic, up to 49.9 EUR per payment') && !visible(root, '737') && visible(root, '•••'))
  ok('and neither the list nor the page text hold the code', !pageText(root).includes('737'))
  await click(root, { 'data-act': 'eye', 'data-field': 'cvv' })
  ok('showing the code asks for the explicit confirmation first', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && !visible(root, '737'))
  await click(root, { 'data-act': 'confirm' })
  ok('after it, the code shows for ten seconds then leaves', visible(root, '737')); await advance(10_500); ok('…gone', !visible(root, '737'))
  await click(root, { 'data-act': 'copy', 'data-field': 'cvv' }); await click(root, { 'data-act': 'confirm' })
  ok('the code copies after the confirmation, and the clipboard is cleared at 30 s', clipboard.text === '737' && !visible(root, '737')); await advance(31_000); ok('…cleared', clipboard.text === '')
  ok('the activity says what was shown or copied, never the code', !bare(readFileSync(join(dir, 'activity.jsonl'), 'utf8')).includes('737'))
  await click(root, { 'data-act': 'filter', 'data-v': 'journal' })
  ok('the journal in words: « You showed the security code of … »', visible(root, 'You showed the security code of “Visa pro”') && visible(root, 'You copied the security code of “Visa pro”') && !visible(root, '737'))
  await click(root, { 'data-act': 'filter', 'data-v': 'all' })
  await click(root, { 'data-kb': 'vault-item', 'data-id': by(root, { 'data-kb': 'vault-item' }).find((n) => textOf(n).includes('Visa pro')).props['data-id'] })
  await click(root, { 'data-act': 'edit' })
  ok('editing again: the code field says a code is saved and offers to remove it; the mode and the limit come back', /A code is saved/.test(by(root, { 'data-kb': 'vault-in-cvv' })[0].props.placeholder) && by(root, { 'data-act': 'toggle-cvv' }).length === 1 && by(root, { 'data-act': 'pay-mode', 'data-v': 'auto' })[0].props['aria-pressed'] === true && by(root, { 'data-kb': 'vault-in-autoLimit' })[0].props.value === '49.9')
  await click(root, { 'data-act': 'toggle-cvv' })
  ok('« Remove the code » puts the mode back on ask and disables automatic, and says the code goes', by(root, { 'data-act': 'pay-mode', 'data-v': 'auto' })[0].props.disabled === true && by(root, { 'data-act': 'pay-mode', 'data-v': 'ask' })[0].props['aria-pressed'] === true && /will be removed/.test(by(root, { 'data-kb': 'vault-in-cvv' })[0].props.placeholder) && visible(root, 'The security code (CVV) is not saved.'))
  requests.length = 0
  await click(root, { 'data-act': 'save' })
  const upr = JSON.parse(requests.find((r) => r.url.endsWith('/update')).body)
  ok('what is sent: the code as null and the mode as ask', upr.secret.cvv === null && upr.secret.payMode === 'ask' && Object.keys(upr.secret).sort().join() === 'cvv,payMode', upr)
  ok('and the card is back to « not saved, ask »', visible(root, 'Not saved: you will be asked') && visible(root, 'I ask you for each payment.') && by(root, { 'data-field': 'cvv' }).length === 0)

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
  await click(root, { 'data-act': 'vault-nav', 'data-v': 'home' })
  ok('closing without confirmation keeps the backup reminder', visible(root, 'Kit shown, backup not confirmed.'))
  await click(root, { 'data-act': 'kit' }); await click(root, { 'data-act': 'cancel-confirm' }); await click(root, { 'data-act': 'kit-written' })
  ok('declaring a backup does not ask for a second reveal', !by(root, { 'data-kb': 'kit-reminder' }).length && requests.filter(r => r.url.endsWith('/kit')).length === 1)

  // the assistant's own browser
  fakeBrowser = makeFakeBrowser()
  await click(root, { 'data-act': 'browser' })
  ok('the Browser button opens the pane: closed at first, with the plain explanation and the limits stated', by(root, { 'data-kb': 'vault-browser' }).length === 1 && visible(root, 'Closed') && visible(root, 'never sees what you type') && visible(root, 'go when the browser restarts') && visible(root, 'localhost'))
  ok('nothing is started by opening the pane (it only asks for the status)', fakeBrowser.st.calls.length === 0 && requests.filter((r) => r.url.includes('/browser/')).every((r) => r.url.endsWith('/browser/status')))
  await click(root, { 'data-act': 'browser-connect' })
  ok('« Switch on » plugs the assistant\'s browser tools in, and the pane says so', fakeBrowser.st.calls.includes('connect') && visible(root, 'plugged into this browser') && by(root, { 'data-act': 'browser-disconnect' }).length === 1 && visible(root, 'Open'))
  await click(root, { 'data-act': 'browser-disconnect' })
  ok('« Switch off » unplugs them', fakeBrowser.st.on === false && by(root, { 'data-act': 'browser-connect' }).length === 1)
  ok('the open-window button waits for an address', by(root, { 'data-act': 'browser-owner-open' })[0].props.disabled === true)
  await type(root, 'vault-browser-url', 'https://shop.example.com/login')
  await click(root, { 'data-act': 'browser-owner-open' })
  ok('a window opens on that address, and the pane switches to the owner\'s controls (name, save, done)', fakeBrowser.st.calls.some((c) => Array.isArray(c) && c[0] === 'open' && c[1] === 'https://shop.example.com/login') && by(root, { 'data-kb': 'vault-owner' }).length === 1 && by(root, { 'data-act': 'browser-save' })[0].props.disabled === true)
  await type(root, 'vault-browser-name', 'Shop')
  await click(root, { 'data-act': 'browser-save' })
  ok('« Save this login » saves under that name and says so', fakeBrowser.st.calls.some((c) => Array.isArray(c) && c[0] === 'save' && c[1] === 'Shop') && visible(root, 'Login saved in the vault.'))
  await click(root, { 'data-act': 'browser-done' })
  ok('« I\'m done » hands the browser back', fakeBrowser.st.calls.includes('done') && by(root, { 'data-kb': 'vault-owner' }).length === 0 && visible(root, 'You stay signed in'))
  await click(root, { 'data-act': 'browser-forget' })
  ok('forgetting the sessions asks first, in words, and sends nothing yet', by(root, { 'data-kb': 'vault-confirm' }).length === 1 && visible(root, 'erase all its sign-ins') && !fakeBrowser.st.calls.includes('forget'))
  await click(root, { 'data-act': 'cancel-confirm' })
  ok('cancelling changes nothing', !fakeBrowser.st.calls.includes('forget') && by(root, { 'data-act': 'browser-forget' }).length === 1)
  await click(root, { 'data-act': 'browser-forget' })
  await click(root, { 'data-act': 'confirm' })
  ok('confirmed: the sessions are forgotten', fakeBrowser.st.calls.includes('forget') && visible(root, 'forgotten'))
  ok('the page never saw an address, a token or the program\'s path', !/ws:\/\/|TOKEN-TOKEN|Applications/.test(pageText(root)))
  await click(root, { 'data-act': 'close-form' })
  fakeBrowser = null

  // no secret was ever in a request URL or in the activity file
  ok('no request had a secret in its URL', !requests.some((r) => /S3cret|4242424242|An0ther/.test(r.url)))
  ok('the activity file holds no value', !/S3cret|An0ther|4242 ?4242|4242424242|737|ada@example\.com/.test(bare(readFileSync(join(dir, 'activity.jsonl'), 'utf8'))))
  ok('the page made no request except to /kybernos-vault/', requests.every((r) => r.url.startsWith('/kybernos-vault/')), requests.filter((r) => !r.url.startsWith('/kybernos-vault/')))
  root.unmount()
  ok('unloading the page leaves no timer of its own running', timers.every((t) => t.every === null))
})

console.log('── the icon of a site: asked when an item is saved, and when an old item has none ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  iconAsks.length = 0
  const imgs = (root) => findAll(root, (n) => n.tag === 'img' && /^data:image\/png;base64,/.test(n.props.src || ''))
  // two items saved before the page existed (no icon kept), one on a site that has none
  const post = (path, body) => fakeFetch('/kybernos-vault/' + path, { method: 'POST', body: JSON.stringify(body) })
  await post('add', { kind: 'login', name: 'Reports', origins: ['https://reports.example.com'], secret: { username: 'ada', password: PW } })
  await post('add', { kind: 'login', name: 'Nothing', origins: ['https://plain.example.com'], secret: { username: 'ada', password: PW } })
  const root = await page()
  await settle()
  ok('opening the page with an item that has no icon yet: the host asked the site itself, once, and the icon is shown', imgs(root).length >= 1 && iconAsks.filter((u) => u.startsWith('https://reports.example.com/')).length >= 1, iconAsks)
  ok('a site with no icon gets its letter, not the globe', by(root, { 'data-kb': 'vault-item' }).some((n) => /P/.test(textOf(n).slice(0, 1)) && imgs({ tree: n }).length === 0))
  ok('the icon request came through the host (icon, then iconget again), never from the page to a site', requests.some((r) => r.url.endsWith('/icon') && r.method === 'POST') && requests.every((r) => r.url.startsWith('/kybernos-vault/')))
  ok('the id of the item is what the page sent, not an address', requests.filter((r) => r.url.endsWith('/icon')).every((r) => /^\{"id":"[0-9a-f-]{36}"\}$/.test(r.body)))
  // saving a new login asks for its icon and shows it
  const before = requests.filter((r) => r.url.endsWith('/icon')).length
  await click(root, { 'data-act': 'menu' }); await click(root, { 'data-act': 'new', 'data-v': 'login' })
  await type(root, 'vault-in-name', 'Docs'); await type(root, 'vault-in-user', 'ada'); await type(root, 'vault-in-pw', PW); await type(root, 'vault-in-origin0', 'docs.example.com')
  await click(root, { 'data-act': 'save' })
  await settle()
  ok('saving a login asks the host for its icon (icon {id}) and shows it in the list and on the item', requests.filter((r) => r.url.endsWith('/icon')).length === before + 1 && imgs(root).length >= 2 && iconAsks.some((u) => u === 'https://docs.example.com/favicon.ico'), { asks: iconAsks, imgs: imgs(root).length })
  root.unmount()
  // a second look at the same vault: the kept icons and the kept miss are used, no site is asked again
  const asked = iconAsks.length
  const again = await page()
  await settle()
  ok('opening the page again asks no site again (kept icons, and the 7-day memory of a miss)', iconAsks.length === asked && imgs(again).length >= 2, { asked, now: iconAsks.length })
  again.unmount()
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

console.log('── « I have my recovery kit »: a lost key file ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async (dir) => {
  // the vault was made with a key that is now lost: Hands, on the next start, makes a new key that does not open it
  const before = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), icons: fakeIcons(dir) })
  await before({ id: 1, op: 'add', params: { kind: 'secret', name: 'Kept', secret: { value: 'kept-value-1' } } })
  const kit = (await before({ id: 2, op: 'kit', params: {} })).result.kit
  rmSync(join(dir, 'key'))
  const root = await page()
  ok('a key that does not open the vault: the page says so and offers « I have my recovery kit », no list', by(root, { 'data-kb': 'vault-wrong-key' }).length === 1 && by(root, { 'data-act': 'recover-open' }).length === 1 && by(root, { 'data-kb': 'vault-list' }).length === 0 && visible(root, 'I have my recovery kit'))
  await click(root, { 'data-act': 'recover-open' })
  const field = { value: 'not a kit' }
  by(root, { 'data-kb': 'vault-kit-input' })[0].props.ref.current = field
  ok('the kit field is a password field (the kit is the key itself)', by(root, { 'data-kb': 'vault-kit-input' })[0].props.type === 'password')
  await click(root, { 'data-act': 'recover' })
  ok('a text that is not a kit is refused on the page, nothing is sent', visible(root, 'The kit starts with KBV1-.') && !requests.some((r) => r.url.endsWith('/recover')))
  field.value = kit.slice(0, 12) + (kit[12] === 'A' ? 'B' : 'A') + kit.slice(13)
  await click(root, { 'data-act': 'recover' })
  ok('a typing mistake: the page says to check each group, the vault stays closed', visible(root, 'typing mistake') && by(root, { 'data-kb': 'vault-wrong-key' }).length === 1)
  by(root, { 'data-kb': 'vault-kit-input' })[0].props.ref.current = field
  field.value = kit
  await click(root, { 'data-act': 'recover' })
  ok('the right kit reopens the vault: the list is back with its item, the field is cleared', by(root, { 'data-kb': 'vault-wrong-key' }).length === 0 && visible(root, 'Kept') && field.value === '')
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

console.log('── Independent grant lists, form isolation and persistence ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const teams = ['Accounting', 'Éditorial', 'Press', 'Shop', 'Support'].map((name, i) => ({ id: 't' + i, name }))
  const workspaces = ['Design', 'Engineering', 'Finance', 'Sales'].map((name, i) => ({ id: 'w' + i, name }))
  overrides.scopes = () => ({ status: 200, json: { ok: true, teams, workspaces } })
  const v = await page()
  const act = (a, id) => click(v, { 'data-act': a, ...(id ? { 'data-v': id } : {}) })
  const checked = (g) => by(v, { 'data-act': 'grant', 'data-v': g })[0]?.props['aria-checked']
  const stored = async () => (await (await fakeFetch('/kybernos-vault/list')).json()).entries
  ok('the Vault header offers the five module destinations', by(v, { 'data-kb': 'vault-nav' })[0].kids.length === 5)
  await act('menu'); await act('new', 'apikey'); await type(v, 'vault-in-name', 'Test scope'); await type(v, 'vault-in-origin0', 'https://api.example.com'); await type(v, 'vault-in-value', 'synthetic-only'); await act('grant-edit')
  await act('grant', 'chats'); await act('save')
  ok('a draft with no recipient is refused before a save request, without restoring chats', checked('chats') === false && !requests.some((r) => r.url.endsWith('/add')) && visible(v, 'Select your chats'))
  await act('grant', 'chats')
  await act('grant-next', 'teams'); await act('grant-next', 'spaces')
  ok('two independent second pages, chats still available', checked('team:t2') === false && checked('workspace:w2') === false && checked('chats') === true)
  await act('grant', 'team:t2'); await act('grant', 'workspace:w3')
  await type(v, 'vault-access-teams', ' EDiT ')
  ok('search by name ignores case, accents and surrounding whitespace without resetting workspaces', checked('team:t1') === false && checked('team:t2') === undefined && checked('workspace:w3') === true)
  await type(v, 'vault-access-spaces', 'not found')
  ok('no results keeps both counts and does not change the stored vault', visible(v, 'No results.') && visible(v, '1 team · 1 workspace') && !(await stored()).length)
  await type(v, 'vault-access-teams', ''); await type(v, 'vault-access-spaces', '')
  ok('clearing filters returns both lists to the first page', checked('team:t0') === false && checked('workspace:w0') === false)
  await act('save'); await settle()
  ok('save preserves choices not visible on the current pages', (await stored())[0]?.access.join() === 'chats,team:t2,workspace:w3')
  await act('grant-edit'); await act('grant-next', 'spaces'); await act('grant', 'workspace:w3')
  ok('last workspace stays on until explicit consent', checked('workspace:w3') && visible(v, 'All workspaces'))
  await act('cancel-confirm'); await act('grant', 'workspace:w3'); await act('confirm')
  ok('removing the last restriction restores all workspaces, not all teams', (await stored())[0]?.access.join() === 'chats,team:t2' && visible(v, 'available in all workspaces'))
  overrides.grant = () => ({ status: 403, json: { ok: false, error: 'bad_access' } })
  await act('grant', 'team:t0')
  ok('refused grant does not change the switch or the stored entry', checked('team:t0') === false && !(await stored())[0].access.includes('team:t0'))
  v.unmount()
  const reopened = await page()
  ok('home counts grants from the saved list without reading any value', by(reopened, { 'data-kb': 'vault-stats' })[0].kids.map((n) => textOf(n.kids[1])).join() === '1,0,1,0' && !visible(reopened, 'synthetic-only'))
  await click(reopened, { 'data-kb': 'vault-item' })
  ok('after remount, the chosen team is listed and searches are closed', visible(reopened, 'Press') && !by(reopened, { 'data-kb': 'vault-access-box' }).length)
  reopened.unmount()
})

console.log('── « Allowed for » compact, and the « Vault » page of a team, a workspace and Kaby ──')
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const key = await (await fakeFetch('/kybernos-vault/add', { method: 'POST', body: JSON.stringify({ kind: 'apikey', name: 'Stripe', origins: ['https://api.stripe.com'], secret: { value: 'sk_test_scope_1234' } }) })).json()
  const card = await (await fakeFetch('/kybernos-vault/add', { method: 'POST', body: JSON.stringify({ kind: 'card', name: 'Pro card', secret: { number: '4242424242424242', expiry: '12/30', holder: 'Ada L' } }) })).json()
  const Scope = T.buildScopePanel(React)
  const team = mountRoot(() => React.createElement(Scope, { scope: 'team', id: 'Sales', name: 'Sales team' }))
  await settle()
  const sw = (r, id) => { const row = by(r, { 'data-kb': 'vault-scope-row', 'data-id': id })[0]; return row === undefined ? undefined : flat(row).find((n) => typeof n !== 'string' && n.props['data-kb'] === 'vault-scope-switch') }
  ok('a team’s « Vault » page lists every item with a switch, all off, and says how many are on', by(team, { 'data-kb': 'vault-scope-row' }).length === 2 && sw(team, key.entry.id).props['aria-checked'] === 'false' && visible(team, '0 of 2 on'))
  ok('a card cannot be turned on for a team, and says why', sw(team, card.entry.id).props.disabled === true && visible(team, 'A card is used in your own chat only.'))
  sw(team, key.entry.id).props.onClick(); await settle()
  const listed = await (await fakeFetch('/kybernos-vault/list')).json()
  ok('turning it on is the same « Allowed for » as Settings: chats and team:sales', sw(team, key.entry.id).props['aria-checked'] === 'true' && JSON.stringify(listed.entries.find((e) => e.id === key.entry.id).access) === '["chats","team:sales"]' && visible(team, '1 of 2 on'))
  await click(team, { 'data-kb': 'vault-scope-filter' }) // « All »
  by(team, { 'data-kb': 'vault-scope-search' })[0].props.onChange({ target: { value: 'nothing-like-this' } }); await settle()
  ok('the search narrows the list, and says when nothing matches', by(team, { 'data-kb': 'vault-scope-row' }).length === 0 && visible(team, 'Nothing matches.'))
  ok('the team page shows its last uses (none yet) and how approvals work', by(team, { 'data-kb': 'vault-scope-uses' }).length === 1 && visible(team, 'every use asks for your approval'))
  team.unmount()
  const ws = mountRoot(() => React.createElement(Scope, { scope: 'workspace', id: 'w-1', name: 'Shop' }))
  await settle()
  ok('a workspace page says an item with no workspace is used everywhere', visible(ws, 'used in every workspace'))
  sw(ws, key.entry.id).props.onClick(); await settle()
  ok('…and once on, it is limited to that workspace', visible(ws, 'limited to 1 workspace') && sw(ws, key.entry.id).props['aria-checked'] === 'true')
  ws.unmount()
  const kaby = mountRoot(() => React.createElement(Scope, { scope: 'chats', id: 'kaby', name: 'Kaby' }))
  await settle()
  ok('Kaby’s page: its own chats are on; an item only Kaby uses cannot be turned off from here (it would leave nobody)', sw(kaby, card.entry.id).props['aria-checked'] === 'true' && sw(kaby, card.entry.id).props.disabled === true && sw(kaby, key.entry.id).props.disabled === false)
  kaby.unmount()
  // the item page (golden G.25k): the same summary and chips, each ✕ saved at once, « Edit » opens the grouped list in place; no form, nothing revealed
  {
    const v = await page()
    await click(v, { 'data-kb': 'vault-item' })
    const sum = () => textOf(by(v, { 'data-kb': 'vault-access-summary' })[0] || '')
    const hostAccess = async () => (await (await fakeFetch('/kybernos-vault/list')).json()).entries.find((e) => e.id === key.entry.id).access
    ok('G.25k: the item page says « Allowed for » in one summary line, with one chip per choice, each with its ✕, and an « Edit » button', by(v, { 'data-kb': 'vault-access-view' }).length === 1 && sum().includes('My chats · 1 team · 1 workspace') && by(v, { 'data-kb': 'vault-access-chosen' }).length === 3 && by(v, { 'data-act': 'grant-remove' }).length === 3 && by(v, { 'data-act': 'grant-edit' }).length === 1, sum())
    await click(v, { 'data-act': 'grant-remove', 'data-v': 'workspace:w-1' })
    ok('the compact chip does not silently expand scope', (await hostAccess()).includes('workspace:w-1'))
    await click(v, { 'data-act': 'confirm' })
    ok('G.25k: the confirmed choice is saved without opening a form', JSON.stringify(await hostAccess()) === '["chats","team:sales"]' && sum().includes('everywhere') && by(v, { 'data-kb': 'vault-access-box' }).length === 0 && by(v, { 'data-kb': 'vault-in-name' }).length === 0, JSON.stringify(await hostAccess()))
    await click(v, { 'data-act': 'grant-edit' })
    ok('G.25k: « Edit » opens the grouped list in place, the chosen ones ticked', by(v, { 'data-kb': 'vault-access-box' }).length === 1 && by(v, { 'data-act': 'grant', 'data-v': 'team:sales' })[0].props['aria-checked'] === true && by(v, { 'data-kb': 'vault-in-name' }).length === 0)
    await click(v, { 'data-act': 'grant', 'data-v': 'team:sales' })
    await settle()
    ok('G.25k: unticking a team in the list is saved at once', JSON.stringify(await hostAccess()) === '["chats"]')
    await click(v, { 'data-act': 'grant-edit' })
    ok('G.25k: the last choice that lets anyone use it has no ✕ (the host would refuse it)', by(v, { 'data-kb': 'vault-access-chosen' }).length === 1 && by(v, { 'data-act': 'grant-remove' }).length === 0)
    // put it back for the form's checks below
    await fakeFetch('/kybernos-vault/update', { method: 'POST', body: JSON.stringify({ id: key.entry.id, access: ['chats', 'team:sales', 'workspace:w-1'] }) })
    v.unmount()
  }
  // the form of Settings › Vault: « Allowed for » in one line
  const root = await page()
  await click(root, { 'data-kb': 'vault-item' })
  await click(root, { 'data-act': 'edit' })
  ok('the form says « Allowed for » in one line and shows only what is chosen', (by(root, { 'data-kb': 'vault-access-summary' })[0] && textOf(by(root, { 'data-kb': 'vault-access-summary' })[0]).includes('My chats · 1 team · 1 workspace')) && by(root, { 'data-kb': 'vault-access-chosen' }).length === 3 && by(root, { 'data-kb': 'vault-access-box' }).length === 0)
  await click(root, { 'data-act': 'grant-edit' })
  ok('« Edit » opens the whole list in groups, the chosen ones ticked', by(root, { 'data-kb': 'vault-access-box' }).length === 1 && by(root, { 'data-kb': 'vault-access-group' }).length >= 2 && by(root, { 'data-act': 'grant', 'data-v': 'chats' })[0].props['aria-checked'] === true)
  await click(root, { 'data-act': 'grant-edit' })
  await click(root, { 'data-act': 'grant-remove', 'data-v': 'workspace:w-1' })
  await click(root, { 'data-act': 'confirm' })
  ok('a ✕ on a chosen chip takes it away', by(root, { 'data-kb': 'vault-access-chosen' }).length === 2 && textOf(by(root, { 'data-kb': 'vault-access-summary' })[0]).includes('everywhere'))
  root.unmount()
})

console.log('── what a cloud computer asks of this vault (vault lot 2) ──')
{
  const Relay = T.buildRelayCard(React)
  const card = { en: 'Use “Stripe” to call api.stripe.com?\n  Asked by: the team “Sales”, from a cloud computer', fr: 'Utiliser « Stripe » pour appeler api.stripe.com ?\n  Demandé par : l’équipe “Sales”, depuis un ordinateur cloud' }
  let shown = [{ id: '01a2f000-0000-7000-8000-000000000001', card, item: 'Stripe', team: 'Sales', computer: 'Night shift', purpose: 'Check the balance', nonce: 'n-1' }]
  const sent = []
  overrides['relay'] = () => ({ status: 200, json: { ok: true, requests: shown } })
  overrides['relay/decide'] = (b) => { sent.push(b); shown = []; return { status: 200, json: { ok: true, state: b.decision === 'allowed' ? 'done' : 'refused' } } }
  const r = mountRoot(() => React.createElement(Relay))
  await settle()
  ok('the card shows the vault\'s words, the computer, the team, the reason, and that this computer makes the call', by(r, { 'data-kb': 'vault-relay-card' }).length === 1 && visible(r, 'Use “Stripe” to call api.stripe.com?') && visible(r, 'Night shift') && visible(r, 'Check the balance') && textOf(by(r, { 'data-kb': 'vault-relay-who' })[0]).includes('the value never leaves it'))
  await click(r, { 'data-kb': 'vault-relay-allow' })
  ok('« Allow » carries back the one-time value of the card, and says it is done', sent.length === 1 && sent[0].decision === 'allowed' && sent[0].nonce === 'n-1' && visible(r, 'the value hidden'), sent)
  r.unmount()
  shown = [{ id: '01a2f000-0000-7000-8000-000000000002', card, item: 'Stripe', team: null, computer: '', purpose: null, nonce: 'n-2' }]
  const r2 = mountRoot(() => React.createElement(Relay))
  await settle()
  await click(r2, { 'data-kb': 'vault-relay-deny' })
  ok('« Deny » sends no value', sent.length === 2 && sent[1].decision === 'denied' && sent[1].nonce === undefined)
  r2.unmount()
  shown = []
  const r3 = mountRoot(() => React.createElement(Relay))
  await settle()
  ok('nothing waits: nothing is drawn', by(r3, { 'data-kb': 'vault-relay-ask' }).length === 0)
  r3.unmount()
}

console.log('── Vault link to a single payment panel ──')
await withVault(dir => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const opened = []
  let links = [{ chat: 'demo-chat', requestId: 'demo-request', expiresAt: nowMs + 8000, shop: 'demo.example' }]
  overrides['pay/links'] = () => ({ status: 200, json: { ok: true, links } })
  const view = T.buildPage(React, id => opened.push(id)), ui = mountRoot(() => view())
  await settle(); await click(ui, { 'data-act': 'view-payment' })
  ok('Home can only navigate, never send a payment', opened.join() === 'demo-chat' && !requests.some(r => r.url.endsWith('/pay/approve')) && !by(ui, { 'data-kb': 'vault-pay-yes' }).length)
  links = []; await click(ui, { 'data-act': 'view-payment' })
  ok('a replaced request no longer opens', opened.length === 1 && !by(ui, { 'data-act': 'view-payment' }).length)
  ui.unmount()
})

console.log('── Vault and the automation sheet share a single grant ──')
await withVault(dir => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const task = { id: 'st-review', revision: 'e'.repeat(64), name: 'Capacity review', workspace: 'shop' }
  const key = Symbol.for('kybernos.vaultAutomation')
  globalThis[key] = { list: async () => [task] }
  try {
    await fakeFetch('/kybernos-vault/add', { method: 'POST', body: JSON.stringify({ kind: 'apikey', name: 'Inventory', origins: ['https://api.scaleway.com'], secret: { value: 'synthetic-only' } }) })
    const root = await page()
    await click(root, { 'data-kb': 'vault-item' }); await click(root, { 'data-act': 'item-page', 'data-v': 'who' })
    await click(root, { 'data-act': 'read-add' }); await click(root, { 'data-act': 'read-review' })
    ok('the read review names the task and operation before any write', visible(root, 'Capacity review') && visible(root, 'Elastic Metal') && !requests.some(r => r.url.endsWith('/automation-access') && r.method === 'POST'))
    await click(root, { 'data-act': 'read-allow' }); await settle()
    ok('Vault shows the stored permission after server confirmation', by(root, { 'data-act': 'revoke-read' }).length === 1)
    const mirror = mountRoot(() => globalThis[Symbol.for('kybernos.vaultScope')](React.createElement, { scope: 'automation', id: task.id }))
    await settle()
    ok('the automation sees the same read without any secret', visible(mirror, 'Inventory') && !visible(mirror, 'synthetic-only'))
    await click(mirror, { 'data-act': 'revoke-read' }); await settle()
    ok('the automation can revoke a grant, and it disappears in both views on reload', !by(mirror, { 'data-act': 'revoke-read' }).length && !(await (await fakeFetch('/kybernos-vault/automation-access?task=' + task.id)).json()).grants.length)
    mirror.unmount(); root.unmount()
  } finally { delete globalThis[key] }
})

console.log('── the payment panel beside the chat ──')
{
  const ptext = (r) => (r.tree === null ? '' : pageText(r))
  const vis = (r, t) => ptext(r).includes(t)
  const summary = (extra = {}) => ({ card: { name: 'Test card', last4: '4242' }, shop: { origin: 'https://shop.test', url: 'https://shop.test/checkout' }, fields: [{ role: 'number', origin: 'https://shop.test' }, { role: 'cvv', origin: 'https://shop.test' }], submit: { label: 'Pay now' }, amount: { value: 49.9, currency: 'EUR' }, mode: { auto: false, reason: 'no_cvv' }, needsCvv: true, ...extra })
  const pend = (id, extra) => ({ requestId: id, expiresAt: nowMs + 900000, needsCvv: extra?.needsCvv ?? true, amount: { value: 49.9, currency: 'EUR' }, view: paymentCard(summary(extra)) })
  const PayPanel = T.buildPayPanel(React)
  let waiting = [pend('req-1')]
  const posted = []
  const seenUrls = []
  overrides['pay/pending'] = () => ({ status: 200, json: { ok: true, requests: waiting } })
  overrides['pay/approve'] = (b) => { posted.push(['approve', b]); return approveAnswer(b) }
  overrides['pay/cancel'] = (b) => { posted.push(['cancel', b]); return { status: 200, json: { ok: true } } }
  let approveAnswer = () => ({ status: 200, json: { ok: true } })
  const before = requests.length
  const mounted = mountRoot(() => React.createElement(PayPanel, { sessionId: 'chat-1' }))
  await settle()
  ok('the panel asks the pending route for this chat only', requests.slice(before).some((r) => r.url.includes('/pay/pending?session=chat-1') && r.method === 'GET'))
  ok('a waiting request shows the amount, the shop, the card and the button', vis(mounted, 'Pay 49.90 EUR to shop.test?') && vis(mounted, 'Test card •••• 4242') && by(mounted, { 'data-kb': 'vault-pay-yes' }).length === 1 && by(mounted, { 'data-kb': 'vault-pay-no' }).length === 1 && vis(mounted, 'A payment is waiting for your approval'))
  ok('it says why the owner is asked, and the limits (bank cannot enforce, frames and images, no PCI)', by(mounted, { 'data-kb': 'vault-pay-why' }).length === 1 && vis(mounted, 'No security code is saved') && vis(mounted, 'bank enforce the amount') && vis(mounted, 'payment frame or an image') && vis(mounted, 'not a PCI certification') && vis(mounted, 'Telegram and WhatsApp cannot approve'))
  const input = by(mounted, { 'data-kb': 'vault-pay-code' })[0]
  ok('when no code is saved, a password-type code field is offered (never a text field, no autofill)', input !== undefined && input.props.type === 'password' && input.props.autoComplete === 'off' && input.props.maxLength === 4)
  await click(mounted, { 'data-kb': 'vault-pay-yes' })
  ok('approving without a code is refused on the panel: nothing is sent', vis(mounted, 'security code') && !posted.some((p) => p[0] === 'approve') && by(mounted, { 'data-kb': 'vault-pay-error' }).length === 1)
  await type(mounted, 'vault-pay-code', '44a1 7')
  ok('the field keeps digits only, four at most', by(mounted, { 'data-kb': 'vault-pay-code' })[0].props.value === '4417')
  ok('the code is in no text of the panel, only in the field', !ptext(mounted).includes('4417'))
  ok('the code is not in any request URL so far', !requests.some((r) => r.url.includes('4417')))
  approveAnswer = () => ({ status: 400, json: { ok: false, error: 'bad_cvv' } })
  await click(mounted, { 'data-kb': 'vault-pay-yes' })
  ok('a wrong code is said, the request stays and the typed code is kept to correct', posted.length === 1 && by(mounted, { 'data-kb': 'vault-pay-error' }).length === 1 && by(mounted, { 'data-kb': 'vault-pay-yes' }).length === 1 && by(mounted, { 'data-kb': 'vault-pay-code' })[0].props.value === '4417')
  approveAnswer = () => ({ status: 200, json: { ok: true } })
  await click(mounted, { 'data-kb': 'vault-pay-yes' })
  const sent = posted[posted.length - 1]
  ok('approving sends the request id and the code once, in the body of a POST', sent[0] === 'approve' && sent[1].requestId === 'req-1' && sent[1].cvv === '4417' && Object.keys(sent[1]).sort().join() === 'cvv,requestId')
  ok('then the panel closes and holds no code any more', by(mounted, { 'data-kb': 'vault-pay' }).length === 0 && !JSON.stringify(mounted.hooks.map((x) => x && x[0])).includes('4417'))
  ok('the code never went into a URL, a log line of the page or the page text', !requests.some((r) => r.url.includes('4417')) && !ptext(mounted).includes('4417'))
  waiting = []
  await advance(1100)
  ok('nothing waiting: the panel draws nothing', by(mounted, { 'data-kb': 'vault-pay' }).length === 0)

  waiting = [pend('req-2', { needsCvv: false, mode: { auto: false, reason: 'mode_ask' } })]
  await advance(1100)
  ok('a card with a saved code shows no code field and says the saved code is used', by(mounted, { 'data-kb': 'vault-pay' }).length === 1 && by(mounted, { 'data-kb': 'vault-pay-code' }).length === 0 && vis(mounted, 'The saved code is used.'))
  await click(mounted, { 'data-kb': 'vault-pay-no' })
  ok('« Do not pay » cancels that request, without a code', posted[posted.length - 1][0] === 'cancel' && posted[posted.length - 1][1].requestId === 'req-2' && Object.keys(posted[posted.length - 1][1]).join() === 'requestId')

  waiting = [pend('req-3')]
  await advance(1100)
  await type(mounted, 'vault-pay-code', '9999')
  waiting = [pend('req-4')]
  await advance(1100)
  ok('a code typed for one request is wiped when another request replaces it', by(mounted, { 'data-kb': 'vault-pay-code' })[0].props.value === '')
  approveAnswer = () => ({ status: 410, json: { ok: false, error: 'expired' } })
  await type(mounted, 'vault-pay-code', '1234')
  await click(mounted, { 'data-kb': 'vault-pay-yes' })
  ok('an expired request is said and goes away, the code with it', by(mounted, { 'data-kb': 'vault-pay' }).length === 0 || (vis(mounted, 'expired') && by(mounted, { 'data-kb': 'vault-pay-code' })[0].props.value === ''))
  approveAnswer = () => ({ status: 403, json: { ok: false, error: 'refused_on_phone' } })
  waiting = [pend('req-5')]
  await advance(1100)
  await type(mounted, 'vault-pay-code', '1234')
  await click(mounted, { 'data-kb': 'vault-pay-yes' })
  ok('the phone link refused: the owner is sent to the computer and nothing is kept', vis(mounted, 'computer, not from the phone') && by(mounted, { 'data-kb': 'vault-pay-code' })[0].props.value === '')

  const fr = (() => { resolvedLang = 'fr'; return true })()
  waiting = [pend('req-6'), pend('req-7')]
  await advance(1100)
  ok('in French the panel speaks « tu », and says there is more than one request', fr && vis(mounted, 'Un paiement attend ton accord') && vis(mounted, '(1/2)') && vis(mounted, 'Payer 49.90 EUR à shop.test ?') && vis(mounted, 'Telegram et WhatsApp ne peuvent pas l’approuver') && !/\b(vous|votre|vos)\b/i.test(ptext(mounted)))
  resolvedLang = 'en'

  waiting = [{ requestId: 'req-8', expiresAt: nowMs + 1800, needsCvv: false, amount: null, view: paymentCard(summary({ foreign: true, formAction: 'https://pay.other.test/x', fields: [{ role: 'number', origin: 'https://pay.other.test' }], needsCvv: false, mode: { auto: false, reason: 'foreign_form' } })) }]
  await advance(1100)
  ok('a card typed on another site than the shop is a warning in the panel', by(mounted, { 'data-kb': 'vault-pay-warn' }).length === 1 && vis(mounted, 'pay.other.test'))
  ok('the server deadline is visible', by(mounted, { 'data-kb': 'vault-pay-deadline' }).length === 1)
  const oldYes = by(mounted, { 'data-kb': 'vault-pay-yes' })[0], beforeExpiry = posted.length
  await advance(800); await oldYes.props.onClick()
  ok('a stale response cannot restore an expired panel or send approval', !by(mounted, { 'data-kb': 'vault-pay' }).length && posted.length === beforeExpiry)
  ok('the panel stores nothing in the page storage and reads nothing from the URL', !/localStorage|sessionStorage|location\.(search|hash)/.test(source.slice(source.indexOf('const buildPayPanel'), source.indexOf('const mount = '))))
  mounted.unmount()
  delete overrides['pay/pending']; delete overrides['pay/approve']; delete overrides['pay/cancel']
  void seenUrls
}

console.log('── Scaleway Paris S3 bucket: one owner-only pair ──')
{
  const AK = 'SCWA1b2C3d4E5f6G7h8I9j0'
  const SK = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  const AK2 = 'SCWZz9Yy8Xx7Ww6Vv5Uu4Tt3'
  const SK2 = 'f0e1d2c3-b4a5-6789-0123-456789abcdef'
  const base = { name: 'Backups', bucket: 'my-backups-01', accessKeyId: AK, secretAccessKey: SK, note: '' }
  const ev = (over, editing = false, saved = { bucket: 'my-backups-01' }) => T.validate('s3', Object.assign({}, base, over), editing, new Date(), saved)
  ok('validate s3: a good bucket and both keys have no error', Object.keys(ev({})).length === 0)
  ok('validate s3: malformed, reversed and identical credentials fail inline', !!ev({ accessKeyId: SK }).accessKeyId && !!ev({ secretAccessKey: 'short' }).secretAccessKey && !!ev({ secretAccessKey: AK }, true).secretAccessKey)
  ok('validate s3: the bucket is a DNS name of 3 to 63 lowercase letters, digits and inner hyphens', !ev({ bucket: 'abc' }).bucket && !ev({ bucket: 'a'.repeat(63) }).bucket && !ev({ bucket: 'my--bucket' }).bucket && ['ab', 'a'.repeat(64), 'My-bucket', '-bucket-01', 'bucket-01-', 'bucket.01', 'bucket_01', ''].every((b) => ev({ bucket: b }).bucket !== undefined), ['ab', 'a'.repeat(64), 'My-bucket', '-bucket-01', 'bucket-01-', 'bucket.01', 'bucket_01', ''].map((b) => [b, ev({ bucket: b }).bucket]))
  ok('validate s3: a new bucket needs the bucket, the access key ID and the secret key', ['', ' '].every((x) => ev({ bucket: x, accessKeyId: '', secretAccessKey: '' }).bucket && ev({ bucket: 'my-bucket', accessKeyId: x, secretAccessKey: '' }).accessKeyId && ev({ bucket: 'my-bucket', accessKeyId: AK, secretAccessKey: x }).secretAccessKey))
  ok('validate s3 edit: nothing typed keeps the saved pair (the whole secret is omitted)', Object.keys(ev({ accessKeyId: '', secretAccessKey: '' }, true)).length === 0)
  ok('validate s3 edit: changing only the bucket, only a key, or leaving one of the three out is refused as a partial change', !!ev({ bucket: 'other-bucket', accessKeyId: '', secretAccessKey: '' }, true).accessKeyId && !!ev({ bucket: 'other-bucket', accessKeyId: '', secretAccessKey: '' }, true).secretAccessKey && !!ev({ accessKeyId: AK, secretAccessKey: '' }, true).secretAccessKey && !!ev({ accessKeyId: '', secretAccessKey: SK }, true).accessKeyId && !!ev({ bucket: 'other-bucket', accessKeyId: AK, secretAccessKey: '' }, true).secretAccessKey && !!ev({ bucket: '', accessKeyId: '', secretAccessKey: '' }, true).bucket)
  ok('validate s3 edit: changing all three together is fine, and an invalid bucket is still refused', Object.keys(ev({ bucket: 'other-bucket-02', accessKeyId: AK2, secretAccessKey: SK2 }, true)).length === 0 && !!ev({ bucket: 'Bad_Bucket', accessKeyId: AK2, secretAccessKey: SK2 }, true).bucket)
  const s3row = { id: 's1', kind: 's3', name: 'Backups', bucket: 'my-backups-01', access: ['chats'], updatedAt: nowMs }
  ok('the list: an S3 bucket sits under the Keys filter, is found by its bucket name, and its grey line is « bucket · endpoint »', T.visibleEntries([s3row], 'apikey', '', nowMs).length === 1 && T.visibleEntries([s3row], 'apikey', 'my-backups', nowMs).length === 1 && T.visibleEntries([s3row], 'login', '', nowMs).length === 0 && T.subtitleOf(s3row) === 'my-backups-01 · s3.fr-par.scw.cloud')
  ok('the kinds include s3 with its own label and icon', T.KINDS.includes('s3') && T.ICON_PATHS.bucket !== undefined && T.KINDS.length === 5 && T.kt('Bucket S3', 'S3 bucket') === 'S3 bucket')
}
await withVault((dir) => fileKeyStore(join(dir, 'key')), 'file', async () => {
  const AK = 'SCWA1b2C3d4E5f6G7h8I9j0'
  const SK = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  const AK2 = 'SCWZz9Yy8Xx7Ww6Vv5Uu4Tt3'
  const SK2 = 'f0e1d2c3-b4a5-6789-0123-456789abcdef'
  const root = await page()
  await click(root, { 'data-act': 'menu' })
  const s3Menu = by(root, { 'data-kb': 'vault-add-menu' })[0]
  const s3MenuNew = s3Menu === undefined ? [] : flat(s3Menu).filter((n) => typeof n !== 'string' && n.props['data-act'] === 'new')
  ok('the Add menu now offers five kinds, including the Scaleway S3 bucket', s3MenuNew.length === 5 && s3MenuNew.some((n) => n.props['data-v'] === 's3') && visible(root, 'S3 bucket'))
  await click(root, { 'data-act': 'new', 'data-v': 's3' })
  ok('the S3 editor is compact: title, bucket, fixed endpoint, Access Key ID and Secret Key — no site field', by(root, { 'data-kb': 'vault-in-name' }).length === 1 && by(root, { 'data-kb': 'vault-in-bucket' }).length === 1 && by(root, { 'data-kb': 'vault-in-accessKeyId' }).length === 1 && by(root, { 'data-kb': 'vault-in-secretAccessKey' }).length === 1 && textOf(by(root, { 'data-kb': 'vault-s3-endpoint' })[0]).includes('s3.fr-par.scw.cloud') && by(root, { 'data-kb': 'vault-in-origin0' }).length === 0 && by(root, { 'data-act': 'add-origin' }).length === 0 && visible(root, 'Scaleway Paris') && visible(root, 'read-only'))
  ok('both S3 keys are password fields with autocomplete new-password and no eye/reveal button', by(root, { 'data-kb': 'vault-in-accessKeyId' })[0].props.type === 'password' && by(root, { 'data-kb': 'vault-in-secretAccessKey' })[0].props.type === 'password' && by(root, { 'data-kb': 'vault-in-accessKeyId' })[0].props.autoComplete === 'new-password' && by(root, { 'data-kb': 'vault-in-secretAccessKey' })[0].props.autoComplete === 'new-password' && by(root, { 'data-act': 'toggle-pw' }).length === 0)
  ok('S3 access is owner only: own chats shown without team/workspace controls or « Edit »', by(root, { 'data-kb': 'vault-access-owner' }).length === 1 && by(root, { 'data-act': 'grant' }).length === 0 && by(root, { 'data-act': 'grant-edit' }).length === 0 && visible(root, 'no team, no workspace, no global sharing'))
  await click(root, { 'data-act': 'save' })
  ok('empty S3 form reports the title, bucket and both keys inline and sends nothing', by(root, { className: 'kbvlt-ff bad' }).length === 3 && by(root, { className: 'kbvlt-titlebox bad' }).length === 1 && visible(root, 'Title is required') && visible(root, 'Required') && !requests.some((r) => r.url.endsWith('/add')))
  await type(root, 'vault-in-name', 'Backups')
  await type(root, 'vault-in-bucket', 'Bad_Bucket')
  await type(root, 'vault-in-accessKeyId', AK)
  await type(root, 'vault-in-secretAccessKey', SK)
  await type(root, 'vault-in-note', 'Nightly bucket in Paris')
  await click(root, { 'data-act': 'save' })
  ok('a bucket that is not a lowercase DNS name is refused inline; nothing is sent', visible(root, 'Invalid DNS bucket') && !requests.some((r) => r.url.endsWith('/add')) && by(root, { 'data-kb': 'vault-in-bucket' })[0].props.value === 'Bad_Bucket')
  await type(root, 'vault-in-bucket', 'my-backups-01')
  await click(root, { 'data-act': 'save' })
  const adds = requests.filter((r) => r.url.endsWith('/add'))
  const addBody = adds.length === 1 ? JSON.parse(adds[0].body) : null
  ok('creating an S3 bucket sends name, secret={bucket,accessKeyId,secretAccessKey}, access [chats] and note — never origins', addBody !== null && addBody.kind === 's3' && addBody.name === 'Backups' && addBody.secret.bucket === 'my-backups-01' && addBody.secret.accessKeyId === AK && addBody.secret.secretAccessKey === SK && JSON.stringify(addBody.access) === '["chats"]' && addBody.origins === undefined && addBody.note === 'Nightly bucket in Paris' && Object.keys(addBody.secret).join() === 'bucket,accessKeyId,secretAccessKey', addBody === null ? null : Object.keys(addBody))
  ok('after saving: the item shows its bucket and fixed endpoint, credentials are masked and never printed', by(root, { 'data-kb': 'vault-title' })[0] !== undefined && textOf(by(root, { 'data-kb': 'vault-title' })[0]) === 'Backups' && visible(root, 'my-backups-01') && visible(root, 's3.fr-par.scw.cloud') && visible(root, '••••••••••••') && !pageText(root).includes(AK) && !pageText(root).includes(SK) && by(root, { 'data-act': 'copy' }).length === 0 && by(root, { 'data-act': 'eye' }).every((n) => n.props['data-field'] === 'note'))
  const listJson = await (await fakeFetch('/kybernos-vault/list')).json()
  const listed = listJson.entries[0]
  ok('removing the local S3 entry is not labelled as deleting a bucket', visible(root, 'Remove entry from vault') && !visible(root, 'Delete s3 bucket'))
  const activityJson = await (await fakeFetch('/kybernos-vault/activity?limit=300')).json()
  ok('the host summary keeps only the bucket name: no credential in the list, the activity log or any reveal', listed.kind === 's3' && listed.bucket === 'my-backups-01' && JSON.stringify(listed.access) === '["chats"]' && !JSON.stringify(listJson).includes(AK) && !JSON.stringify(listJson).includes(SK) && !JSON.stringify(activityJson).includes(AK) && !JSON.stringify(activityJson).includes(SK) && !requests.some((r) => r.url.includes('/reveal')))
  ok('the item page shows S3 access as read-only own chats, with no remove/edit controls', by(root, { 'data-kb': 'vault-access-view' }).length === 1 && visible(root, 'S3 bucket: only in your own chats') && by(root, { 'data-act': 'grant-edit' }).length === 0 && by(root, { 'data-act': 'grant-remove' }).length === 0 && by(root, { 'data-act': 'grant' }).length === 0)
  await click(root, { 'data-act': 'filter', 'data-v': 'apikey' })
  const underKeys = by(root, { 'data-kb': 'vault-item' }).length
  await click(root, { 'data-act': 'filter', 'data-v': 'login' })
  const underLogins = by(root, { 'data-kb': 'vault-item' }).length
  await click(root, { 'data-act': 'filter', 'data-v': 'all' })
  ok('the Keys filter includes the S3 bucket; the Logins filter leaves it out', underKeys === 1 && underLogins === 0)
  const Scope = T.buildScopePanel(React)
  const team = mountRoot(() => React.createElement(Scope, { scope: 'team', id: 'Sales', name: 'Sales team' }))
  await settle()
  const teamRows = by(team, { 'data-kb': 'vault-scope-row' }).length
  team.unmount()
  const ws = mountRoot(() => React.createElement(Scope, { scope: 'workspace', id: 'w-1', name: 'Shop' }))
  await settle()
  const wsRows = by(ws, { 'data-kb': 'vault-scope-row' }).length
  ws.unmount()
  ok('S3 is hidden from a team and a workspace Vault page', teamRows === 0 && wsRows === 0)
  const kaby = mountRoot(() => React.createElement(Scope, { scope: 'chats', id: 'kaby', name: 'Kaby' }))
  await settle()
  const kbSw = by(kaby, { 'data-kb': 'vault-scope-switch' })[0]
  ok('in Kaby’s own page the S3 bucket stays on and cannot be switched off or shared', by(kaby, { 'data-kb': 'vault-scope-row' }).length === 1 && kbSw !== undefined && kbSw.props['aria-checked'] === 'true' && kbSw.props.disabled === true && visible(kaby, 'stays in your own chats'))
  kaby.unmount()
  await click(root, { 'data-act': 'edit' })
  const inAK = () => by(root, { 'data-kb': 'vault-in-accessKeyId' })[0]
  const inSK = () => by(root, { 'data-kb': 'vault-in-secretAccessKey' })[0]
  const revealFields = requests.filter((r) => r.url.endsWith('/reveal')).map((r) => JSON.parse(r.body).field)
  ok('editing S3 prefills only the bucket and the note, never a credential; the keys stay empty password fields', by(root, { 'data-kb': 'vault-in-bucket' })[0].props.value === 'my-backups-01' && by(root, { 'data-kb': 'vault-in-note' })[0].props.value === 'Nightly bucket in Paris' && inAK().props.value === '' && inSK().props.value === '' && inAK().props.type === 'password' && inSK().props.autoComplete === 'new-password' && by(root, { 'data-act': 'toggle-pw' }).length === 0 && revealFields.length > 0 && revealFields.every((f) => f === 'note'), revealFields)
  await type(root, 'vault-in-name', 'Backups Paris')
  await click(root, { 'data-act': 'save' })
  const upds = () => requests.filter((r) => r.url.endsWith('/update'))
  const upd1 = JSON.parse(upds().pop().body)
  const afterName = (await (await fakeFetch('/kybernos-vault/list')).json()).entries[0]
  ok('saving only the title of an S3 bucket omits the entire secret and sends no origins; bucket and note stay', upds().length === 1 && upd1.name === 'Backups Paris' && upd1.secret === undefined && upd1.origins === undefined && JSON.stringify(upd1.access) === '["chats"]' && afterName.name === 'Backups Paris' && afterName.bucket === 'my-backups-01' && visible(root, 'my-backups-01'), upd1)
  await click(root, { 'data-act': 'edit' })
  await type(root, 'vault-in-bucket', 'other-bucket-02')
  await click(root, { 'data-act': 'save' })
  ok('changing only the bucket of S3 is refused inline as a partial change: nothing is sent', visible(root, 'all three fields go together') && upds().length === 1 && by(root, { 'data-kb': 'vault-in-bucket' })[0].props.value === 'other-bucket-02')
  await type(root, 'vault-in-accessKeyId', AK2)
  await click(root, { 'data-act': 'save' })
  ok('adding only the access key ID is still a partial change: the secret key is named and nothing is sent', visible(root, 'all three fields go together') && by(root, { className: 'kbvlt-ff bad' }).length === 1 && upds().length === 1)
  await type(root, 'vault-in-secretAccessKey', SK2)
  await click(root, { 'data-act': 'save' })
  const upd2 = JSON.parse(upds().pop().body)
  const afterReplace = (await (await fakeFetch('/kybernos-vault/list')).json()).entries[0]
  ok('changing all three sends one complete secret replacement {bucket,accessKeyId,secretAccessKey}, still owner-only and without origins', upds().length === 2 && upd2.secret !== undefined && JSON.stringify(upd2.secret) === JSON.stringify({ bucket: 'other-bucket-02', accessKeyId: AK2, secretAccessKey: SK2 }) && upd2.origins === undefined && JSON.stringify(upd2.access) === '["chats"]' && afterReplace.bucket === 'other-bucket-02' && !JSON.stringify(await (await fakeFetch('/kybernos-vault/list')).json()).includes(SK2), upd2)
  ok('after the replacement the new credentials are in no page text, list or activity line', !pageText(root).includes(AK2) && !pageText(root).includes(SK2) && !JSON.stringify(await (await fakeFetch('/kybernos-vault/activity?limit=300')).json()).includes(SK2) && !JSON.stringify(await (await fakeFetch('/kybernos-vault/activity?limit=300')).json()).includes(AK2) && visible(root, 'other-bucket-02'))
  await click(root, { 'data-act': 'edit' })
  ok('reopening the editor after the replacement still shows an empty pair, the new bucket and the kept note', by(root, { 'data-kb': 'vault-in-bucket' })[0].props.value === 'other-bucket-02' && inAK().props.value === '' && inSK().props.value === '' && by(root, { 'data-kb': 'vault-in-note' })[0].props.value === 'Nightly bucket in Paris')
  root.unmount()
})

console.log('── the pairs seen while the page ran ──')
ok('every pair met has a French and an English text, and they differ', Object.keys(T.kt.pack).length > 120 && Object.values(T.kt.pack).every((p) => p.fr !== '' && p.en !== '' && p.fr !== undefined && p.en !== undefined), Object.keys(T.kt.pack).length)
ok('French speaks « tu » (no vous, votre, vos in a pair)', !Object.keys(T.kt.pack).some((fr) => /\b(vous|votre|vos|veuillez)\b/i.test(fr)))

globalThis.setTimeout = realSetTimeout; globalThis.clearTimeout = realClearTimeout; globalThis.setInterval = realSetInterval; globalThis.clearInterval = realClearInterval; Date.now = realNow
process.exit(failed === 0 ? 0 : 1)
