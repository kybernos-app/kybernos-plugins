// The tab itself, run with a small stand-in for React: names, portraits, replies, reactions, documents.   node test-client.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const ok = (label) => console.log('  ok   ' + label)
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const React = {
  Fragment: 'fragment', createElement: (type, props, ...kids) => (typeof type === 'function' ? type({ ...props, children: kids }) : { type, props: props || {}, kids: kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false) }),
  useState: (first) => [React.data !== undefined && first === null ? React.data : typeof first === 'function' ? first() : first, () => {}], useRef: (current) => ({ current }), useEffect: () => {}, useLayoutEffect: () => {}
}
const load = (globals = {}) => {
  let made = null
  const window = { __ModuleLoader__: { load: (m) => { made = m } }, ...globals.window }
  const document = { documentElement: { lang: globals.lang || 'fr' }, visibilityState: 'visible' }
  vm.runInNewContext(source + (globals.seam ? '\nglobalThis[Symbol.for("kybernos.agentTeams")] = SEAM' : ''), { window, document, console, SEAM: globals.seam, setInterval, clearInterval, fetch: () => {}, encodeURIComponent })
  return { id: made.id, bundle: made.factory(() => React) }
}
const draw = (globals, data) => {
  const { bundle } = load(globals)
  let Body = null; let tab = null; const opened = []
  bundle.apply({ inject: (n, f) => { if (globals.scope) f(globals.scope) }, effect: (f) => f(), slots: { inject: (n, f) => f(), register: (o, c) => { Body = c } }, get: (n) => ({ register: (x) => { tab = x }, openResource: (u) => opened.push(u), adapter: { current: { getSnapshot: () => ({ key: 'session-1' }) } } }) })
  React.data = data
  return { tree: Body({}), tab, opened }
}
const all = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); n.kids.forEach((k) => all(k, f, out)) } return out }
const text = (n) => (n && typeof n === 'object' ? (n.type === 'style' ? '' : n.kids.map(text).join('')) : String(n ?? ''))

const data = {
  agents: [{ name: 'lead', job: '' }, { name: 'ines', job: 'Écrire' }, { name: 'sales-closer', job: 'Relire' }],
  items: [
    { id: '1', at: 1, from: 'lead', to: 'sales-closer', text: 'Tu relis ?' },
    { id: '2', at: 2, from: 'sales-closer', to: 'ines', text: 'Trop long', reply: { from: 'ines', text: 'mon texte' }, reactions: [{ emoji: '😂', by: ['ines', 'lead'] }] },
    { id: '3', at: 3, from: 'ines', pause: true, text: 'Karaoké jeudi ?' },
    { id: '4', at: 4, from: 'ines', to: 'lead', text: 'Prêt <b>!</b>', files: [{ path: '/w/mail final.md', name: 'mail final.md', kind: 'doc', size: 2048, at: 1 }, { path: '/w/a.png', name: 'a.png', kind: 'image', size: 9, at: 1 }] }
  ],
  recap: 'Fini.'
}
const seam = { list: () => [{ id: 'sales' }], refresh () {}, member: (n) => (n === 'sales-closer' ? { name: 'Clara', portrait: '/kybernos/member-avatar?x=1' } : null) }

const { tree, tab, opened } = draw({ seam, window: { __KB_KABY__: { profile: () => ({ name: 'Max', portrait: { url: '/me.png' } }) } } }, data)
const said = text(tree)
assert.ok(said.includes('@Clara Tu relis ?') && said.includes('ClaraRelire') && !/sales-closer/i.test(said))
assert.deepEqual(all(tree, (n) => n.type === 'img' && n.props.className === 'kbtk-a').map((n) => n.props.src), ['/me.png', '/kybernos/member-avatar?x=1'])
ok('a member of an installed team has its name and portrait of AI Agents, and Kaby those the person chose')
assert.equal(all(tree, (n) => n.type === 'span' && n.props.className === 'kbtk-a').length, 1)
ok('two messages in a row share one face, an initial when the core draws no character')
const core = { ids: () => ['kaby', 'night', 'spark'], who: () => ({ face: 'kaby', portrait: null }), svg: (d, who) => ({ outerHTML: '<svg id="' + who.face + '"/>' }) }
const made = (names) => all(draw({ window: { __KB_KABY_FACE__: core } }, { agents: names.map((name) => ({ name })), items: names.map((from, i) => ({ id: String(i), at: i, from, to: 'lead', text: 'x' })) }).tree, (n) => n.props.className === 'kbtk-a').map((n) => n.props.dangerouslySetInnerHTML ? n.props.dangerouslySetInnerHTML.__html : text(n))
assert.deepEqual(made(['lead', 'ines', 'leo']).sort(), ['<svg id="kaby"/>', '<svg id="night"/>', '<svg id="spark"/>'])
assert.equal(made(['ines', 'leo', 'zoe'])[2], 'Z')
ok('an agent made on the spot gets a character of the core, never the one Kaby wears nor one already taken, then its initial')
assert.ok(said.includes('Ines : mon texte') && said.includes('😂 2') && said.includes(' Karaoké jeudi ?') && said.includes('En brefFini.'))
ok('replies, reactions, breaks and the recap are drawn')
const doc = all(tree, (n) => n.type === 'button')[0]
doc.props.onClick()
assert.deepEqual(opened, ['dsh-resource://file/session/session-1//w/mail%20final.md'])
assert.equal(all(tree, (n) => n.type === 'img' && n.props.alt === 'a.png').length, 1)
ok('a document opens where the app opens every file, a picture is shown')
assert.ok(said.includes('Prêt <b>!</b>') && !all(tree, (n) => n.props.dangerouslySetInnerHTML).length)
ok('what an agent writes stays text')
assert.equal(all(tree, (n) => ['input', 'textarea'].includes(n.type)).length, 0)
ok('the person reads: there is nothing to write in')
assert.equal(tab.title(), 'Team chat')

const alone = draw({ lang: 'en' }, data)
assert.ok(text(alone.tree).includes('@Sales closer Tu relis ?') && text(alone.tree).includes('In shortFini.'))
assert.equal(all(alone.tree, (n) => n.type === 'img' && n.props.className === 'kbtk-a').length, 0)
assert.ok(text(draw({ window: { __KB_LANG_RESOLVE__: () => 'kybernos' }, lang: 'en' }, data).tree).includes('En brefFini.'), 'the core calls its French « kybernos »')
ok('without the core or its portraits: readable names and initials, in English too')
assert.match(text(draw({}, { agents: [], items: [] }).tree), /rien échangé/)
ok('an empty chat says so')
const calls = []
const scope = (enabled) => ({ effect: (f) => f(), sessions: { list: { getSnapshot: () => ({ projectionsBySession: { 'session-1': { values: enabled === undefined ? {} : { agentTeam: { enabled } } } } }) } }, remote: { agentTeams: { setEnabled: async (...a) => { calls.push(a); return { ok: true } } } } })
const mode = (enabled) => all(draw({ scope: scope(enabled) }, { agents: [], items: [] }).tree, (n) => n.props['data-kb'] === 'team-chat-mode')
assert.equal(mode(false)[0].props['aria-checked'], false); assert.equal(mode(true)[0].props['aria-checked'], true)
await mode(false)[0].props.onClick(); await mode(true)[0].props.onClick()
assert.deepEqual(calls, [['session-1', true], ['session-1', false]])
assert.equal(mode(undefined).length + all(draw({}, { agents: [], items: [] }).tree, (n) => n.props['data-kb'] === 'team-chat-mode').length, 0)
ok('Team mode is turned on and off from the tab, for this chat; no switch where the engine has none')
load().bundle.apply({ effect: () => { throw new Error('older engine') }, get: () => null, slots: {} })
ok('an engine without this sidebar still loads the page')
