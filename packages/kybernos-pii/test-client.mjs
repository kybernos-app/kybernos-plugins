// The « Personal data » page, read without a browser: it loads, says the right state in both languages, and offers the installation when it helps.
import { readFileSync } from 'node:fs'

let bad = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : ' — ' + JSON.stringify(detail))); if (!cond) bad++ }
const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let entry = null
globalThis.window = { __ModuleLoader__: { load: (e) => { entry = e } }, __KB_LANG_RESOLVE__: () => 'fr' }
new Function(source)()
const React = { createElement: (...a) => a }
const plugin = entry.factory(() => React)
const { T, advice, REFUSED, countOf, countText, gateOf, mentionOf, placeOf, sayOf } = plugin.__test
ok('it loads as a plugin that waits for the slots', entry.id === '@local/kybernos-pii' && plugin.inject.join() === 'slots' && typeof plugin.apply === 'function')
const error = console.error; console.error = () => {}
ok('a broken page is an empty plugin, not a broken app', typeof entry.factory(() => { throw new Error('x') }).apply === 'function'); console.error = error
ok('every sentence is in French and in English', Object.values(T).every((x) => x.fr.length >= 3 && x.en.length >= 3))
ok('without a model the state reads « Protection par règles seulement »', T.rules.fr === 'Protection par règles seulement' && T.rules.en === 'Protection by rules only')
const at = (more) => advice({ mode: 'rules', canInstall: true, ...more })
ok('no model: install it; a model that did not answer: said, no useless button', at({ reason: 'MODEL_ABSENT' }).button === 'install' && ['TOO_SLOW', 'ENGINE', 'ENGINE_MOVED'].every((reason) => at({ reason }).text === 'slow' && at({ reason }).button === null))
ok('« Local models » off: said, no button; names read: nothing to install', advice({ mode: 'rules', canInstall: false, reason: 'MODEL_ABSENT' }).text === 'noSeam' && advice({ mode: 'names' }).button === null)
ok('under a message: the number, one or many, and nothing when nothing is known', countText(1) === '1 donnée masquée' && countText(2) === '2 données masquées' && countOf({ messages: { a: { items: 2 } } }, 'a') === 2 && countOf({ messages: {} }, 'a') === null && countOf(null, 'a') === null)
const pic = (state, more = {}) => ({ state, boxes: [], warned: false, saving: 0, ...more })
ok('« Send » waits for a picture being read or a box being recorded, is held once by an unread one, else goes', gateOf([pic('read'), pic('reading')]) === 'wait' && gateOf([undefined]) === 'wait' && gateOf([pic('read', { saving: 1 })]) === 'wait' && gateOf([pic('unread')]) === 'hold' && gateOf([pic('unread', { warned: true })]) === 'go' && gateOf([pic('read'), pic('local'), pic('none')]) === 'go' && gateOf([]) === 'go')
const zone = (open) => ({ sure: false, open })
ok('a withheld picture prompts once to continue without it', gateOf([pic('withheld')]) === 'hold' && gateOf([pic('withheld', { warned: true })]) === 'go' && sayOf([pic('withheld')]).includes('sans'))
ok('a mixed draft warns about both risks and waits for pending readings', gateOf([pic('withheld'), undefined]) === 'wait' && sayOf([pic('withheld'), pic('unread')]).includes('sans masquage') && sayOf([pic('withheld'), pic('unread')]).includes('exclu'))
ok('what is said beside a thumbnail: nothing when all was read; the doubtful zones; the unread page first', sayOf([pic('read', { boxes: [{ sure: true }] })]) === '' && sayOf([pic('read', { boxes: [zone(false), zone(true)] })]).startsWith('1 zone incertaine') && sayOf([pic('read', { boxes: [zone(false), zone(false)] })]).startsWith('2 zones') && sayOf([pic('read', { boxes: [zone(false)] }), pic('unread')]) === T.unread.fr)
const msg = (items, ...states) => ({ messages: { a: { items, pictures: states.map((state) => ({ state })) } } })
ok('under a message with a picture: the number, else « sent as it is », else nothing', mentionOf(msg(3, 'read'), 'a') === '3 données masquées' && mentionOf(msg(0, 'unread'), 'a') === 'Image envoyée telle quelle' && mentionOf(msg(0, 'none'), 'a') === 'Image envoyée telle quelle' && mentionOf(msg(0, 'withheld'), 'a') === 'Image non envoyée' && mentionOf(msg(0, 'read'), 'a') === null && mentionOf(msg(0), 'b') === null)
const near = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9)
ok('a box falls at its place on a thumbnail that crops the picture, and on the whole one', near(placeOf([0.25, 0.5, 0.5, 0.1], [64, 64], [200, 100], 'cover', [0.5, 0.5]), [0, 32, 64, 6.4]) && near(placeOf([0, 0, 1, 1], [100, 100], [200, 100], 'contain', [0.5, 0.5]), [0, 25, 100, 50]) && near(placeOf([0, 0, 0.5, 1], [64, 64], [200, 100], 'cover', [0, 0.5]), [0, 0, 64, 64]))
ok('every refusal has its sentence', Object.values(REFUSED).concat(Object.values(['slow', 'failed', 'host'])).every((k) => T[k] !== undefined))
ok('colours come from the theme', !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(source.slice(source.indexOf('const CSS'), source.indexOf('const ask'))))
ok('the menu name is read at render time: the language is not known yet when the bundle loads', /label: \(\) => t\('title'\)/.test(source))
ok('the hooks of the live check are there', ['pii-page', 'pii-state', 'pii-progress', 'pii-error', 'picture-box', 'picture-boxes', 'picture-ring', 'picture-say', 'picture-see', 'picture-caption'].every((k) => source.includes("'data-kb': '" + k + "'")) && source.includes("'data-act': 'pii-install'"))
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
