// kybernos-reactions — client half, without a browser: the bundle is evaluated against a stub loader and a small hook harness.
// It also holds the row's promise to the owner (2026-12-07): tidying the row under the answers removes no existing action.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { targetFor as hostTargetFor, compose } from './reactions.mjs'

let fail = 0
const ok = (name, cond, detail = '') => { if (cond) console.log('ok   ' + name); else { fail++; console.log('FAIL ' + name + (detail !== '' ? ' — ' + detail : '')) } }

let LANG = 'fr'
let captured = null
globalThis.window = { __ModuleLoader__: { load: (m) => { captured = m } }, __KB_LANG_RESOLVE__: () => LANG, innerWidth: 1200, innerHeight: 800 }
globalThis.document = { documentElement: { lang: 'fr' }, head: { appendChild () {} }, body: {}, visibilityState: 'visible', createElement: () => ({ setAttribute () {}, remove () {} }), addEventListener () {}, removeEventListener () {} }
const posts = []
globalThis.fetch = async (url, opts = {}) => {
  if (opts.method === 'POST') { posts.push({ url, body: JSON.parse(opts.body) }); return { ok: true, status: 200, json: async () => ({ ok: true, reaction: {}, delivered: true }) } }
  if (url.startsWith('/kybernos-reactions/list')) return { ok: true, status: 200, json: async () => ({ ok: true, reactions: [] }) }
  return { ok: true, status: 200, json: async () => ([]) }
}

const hooks = { cells: [], i: 0, effects: [] }
const React = {
  Fragment: 'Fragment',
  createElement: (type, props, ...kids) => ({ type, props: props === null || props === undefined ? {} : props, kids: kids.flat(9) }),
  useState: (init) => { const i = hooks.i++; if (!(i in hooks.cells)) hooks.cells[i] = typeof init === 'function' ? init() : init; return [hooks.cells[i], (v) => { hooks.cells[i] = typeof v === 'function' ? v(hooks.cells[i]) : v }] },
  useEffect: (fn) => { hooks.effects.push(fn) },
  useRef: (v) => { const i = hooks.i++; if (!(i in hooks.cells)) hooks.cells[i] = { current: v }; return hooks.cells[i] },
}
const walk = (node, out = []) => {
  if (node === null || node === undefined || node === false) return out
  if (Array.isArray(node)) { for (const k of node) walk(k, out); return out }
  if (typeof node === 'object' && node.type !== undefined) { out.push(node); for (const k of node.kids) walk(k, out) }
  return out
}
const render = (Comp, props) => { hooks.i = 0; return Comp(props) }

const src = readFileSync(join(import.meta.dirname, 'client.js'), 'utf8')
// eslint-disable-next-line no-new-func
new Function(src)()
ok('registers one module with the loader', captured !== null && captured.id === '@local/kybernos-reactions')
const plugin = captured.factory((n) => (n === 'react' ? React : n === 'react-dom' ? null : undefined))
ok('the factory returns a plugin that waits for slots', typeof plugin.apply === 'function' && plugin.inject.includes('slots'))
const X = plugin.__test

// ── strings ─────────────────────────────────────────────────────────────────
ok('every string has a French and an English side', Object.values(X.S).every((p) => Array.isArray(p) && p.length === 2 && p[0] !== '' && p[1] !== ''))
LANG = 'en'; const en = X.T('react'); LANG = 'fr'; const fr = X.T('react')
ok('the language follows the page', en === 'React' && fr === 'Réagir')
ok('every category of the picker has a name', X.GROUPS.every(([g]) => X.S['g' + g] !== undefined))
ok('no hard-coded theme colour without a token before it', !/(?<!,)#[0-9a-fA-F]{3,6}\)/.test(X.CSS.replace(/var\(--[a-z0-9-]+,#[0-9a-fA-F]{3,6}\)/g, '')))

// ── pure helpers ────────────────────────────────────────────────────────────
const line = compose({ emoji: '🇫🇷', name: 'drapeau : France', excerptText: 'Quelle langue ?', messageId: 'm1' })
const parsed = X.parseReaction(line)
ok('the chat reads the host\'s reaction line', parsed !== null && parsed.emoji === '🇫🇷' && parsed.excerpt === 'Quelle langue ?')
ok('the rule matches a reaction and nothing else', X.reactionRule.match(line, 0) !== undefined && X.reactionRule.match('bonjour', 0) === undefined && X.reactionRule.match(line, 3) === undefined)
const msgs = [{ messageId: 'a', text: 'Prépare les relances' }, { messageId: 'b', text: 'Ajoute Mme Laurent' }, { messageId: 'c', text: 'merci' }]
ok('the chat picks the same message as the host would', ['', 'laurent', 'prepare', 'rien'].every((q) => X.targetFor(q, msgs) === hostTargetFor(q, msgs)))
const rows = [{ by: 'person', emoji: '👍', messageId: 'm' }, { by: 'agent', emoji: '👍', messageId: 'm' }, { by: 'person', emoji: '🇫🇷', messageId: 'm' }, { by: 'person', emoji: '❤️', messageId: 'x' }]
const g = X.groupChips(rows, 'm')
ok('chips are grouped by emoji, mine marked', g.length === 2 && g[0].count === 2 && g[0].mine === true && g[0].byAgent === true && g[1].emoji === '🇫🇷')
const list = [['😀', 0, 'visage rieur', 'sourire'], ['🇫🇷', 9, 'drapeau : France', 'FR drapeau'], ['🚀', 5, 'fusée', 'espace']]
ok('search finds by name and keyword, accents ignored', X.searchEmojis(list, 'fusee')[0][0] === '🚀' && X.searchEmojis(list, 'france')[0][0] === '🇫🇷' && X.searchEmojis(list, 'espace').length === 1 && X.searchEmojis(list, '').length === 0)

// ── the React button ────────────────────────────────────────────────────────
hooks.cells = []
let tree = render(X.ReactButton, { sessionId: 's1', messageId: 'm1' })
const btn = walk(tree).find((n) => n.props['data-kb'] === 'reactions-react')
ok('the button is there, named, with its hook', btn !== undefined && btn.props['aria-label'] === 'Réagir' && btn.type === 'button')
btn.props.onClick()
tree = render(X.ReactButton, { sessionId: 's1', messageId: 'm1' })
ok('a click opens the picker (the row stays shown meanwhile)', walk(tree).find((n) => n.props['data-kb'] === 'reactions-react').props['aria-expanded'] === 'true' && walk(tree).find((n) => n.props['data-kb'] === 'reactions-react').props['data-action-ongoing'] === '1')
ok('no button without a message id', render(X.ReactButton, { sessionId: 's1', messageId: '' }) === null)

// ── the row's promise: no existing action disappears ───────────────────────
// What sits in that row today, and how each one is found: the engine's Copy (first child) and Branch, kybernos-plugin's Read aloud, rating and
// Cite (now Reply), kybernos-slash's own actions and its « + ». Only « + » and Branch are hidden, and « … » must offer exactly those two.
const plug = readFileSync(join(import.meta.dirname, '..', 'kybernos-plugin', 'client.js'), 'utf8')
const slash = readFileSync(join(import.meta.dirname, '..', 'kybernos-slash', 'client.js'), 'utf8')
ok('Read aloud still carries its hook', /h\('div', \{ className: 'kbt-act', 'data-kb': 'read-aloud' \}/.test(plug))
ok('Reply (ex Cite) still carries its hook', /className: 'kbq-cite', 'data-kb': 'msg-cite'/.test(plug))
ok('the rating still carries its class', /className: 'kbq-rating'/.test(plug) || /'kbq-rating' \+/.test(plug))
ok('the « + » of the actions is still the one « … » looks for', /className: 'kbsl-abtn-add'/.test(slash) && /className: 'kbsl-scope kbsl-acts'/.test(slash))
const hides = X.CSS.split('\n').filter((r) => /display:none/.test(r) && /\[data-clock="end"\]/.test(r))
const hidden = hides.map((r) => r.replace(/^.*\[data-clock="end"\]\s*/, '').replace(/\{.*$/, '').trim())
ok('the tidied row hides only « + », Branch, the rating\'s question and four of its stars', hidden.length === 4 && hidden.includes('.kbsl-awrap:has(> .kbsl-abtn-add)') && hidden.includes('> button:not(:first-child):not([data-kb])') && hidden.includes('.kbq-rating-question') && hidden.some((h) => /kbq-rating-etoile:not\(:first-child\)/.test(h) && /:not\(:hover\):not\(:focus-within\)/.test(h)), JSON.stringify(hidden))
ok('nothing hides Copy, Read aloud, Reply, the rating, the person\'s actions or the time', !hidden.some((h) => /read-aloud|msg-cite|kbsl-acts|kbsl-abtn(?!-add)|first-child\)?$|span:last-child/.test(h) && !/kbq-rating-etoile/.test(h)) && !/\.kbq-rating\{[^}]*display:none/.test(X.CSS))
ok('« … » reaches the two hidden ones, with the same selectors', /querySelector\('\.kbsl-abtn-add'\)/.test(src) && /const BRANCH = ':scope > button:not\(:first-child\):not\(\[data-kb\]\)'/.test(src))
ok('every action entry of the row is not a bare button (Branch\'s selector cannot hide one)', ['kybernos-tts', 'kybernos-quality-vote', 'kybernos-cite'].every((id) => plug.includes("id: '" + id + "'")) && !/assistant-actions[\s\S]{0,400}h\('button', \{ type: 'button', className: 'kbsl-abtn'/.test(slash.slice(slash.indexOf('function KbMessageActions'), slash.indexOf('function KbMessageActions') + 200)))
ok('the phone\'s tap row is left alone', hides.every((r) => r.includes('html:not([data-kb-msg-actions="tap"])')))

// ── apply ───────────────────────────────────────────────────────────────────
const registered = []
const effects = []
const ctx = {
  effect: (fn, label) => { effects.push(label); try { fn() } catch (e) { /* stubs */ } },
  slots: { inject: (name, fn) => fn(), register: (spec) => { registered.push(spec); return () => {} } },
  get: () => ({ userText: { register: () => () => {} } }),
  inject: () => {},
}
plugin.apply(ctx)
ok('it registers React, « … », the agent\'s chips and the reaction line', ['kybernos-reactions-react', 'kybernos-reactions-more', 'kybernos-reactions-mine'].every((id) => registered.some((r) => r.id === id)) && registered.some((r) => r.key === 'kb-react'))
ok('React comes first among the bundle entries', registered.find((r) => r.id === 'kybernos-reactions-react').order === 1)
let threw = false
try { plugin.apply({ effect: (fn) => fn(), slots: { inject: () => { throw new Error('no slot') } }, get: () => { throw new Error('x') }, inject: () => { throw new Error('y') } }) } catch (e) { threw = true }
ok('apply never throws when the GUI lacks something', threw === false)

process.exit(fail ? 1 : 0)
