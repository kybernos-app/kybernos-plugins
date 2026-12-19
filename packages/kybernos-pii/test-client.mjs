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
const { T, advice, REFUSED, countOf, countText } = plugin.__test
ok('it loads as a plugin that waits for the slots', entry.id === '@local/kybernos-pii' && plugin.inject.join() === 'slots' && typeof plugin.apply === 'function')
const error = console.error; console.error = () => {}
ok('a broken page is an empty plugin, not a broken app', typeof entry.factory(() => { throw new Error('x') }).apply === 'function'); console.error = error
ok('every sentence is in French and in English', Object.values(T).every((x) => x.fr.length > 3 && x.en.length > 3))
ok('without a model the state reads « Protection par règles seulement »', T.rules.fr === 'Protection par règles seulement' && T.rules.en === 'Protection by rules only')
const at = (more) => advice({ mode: 'rules', canInstall: true, ...more })
ok('no model: install it; a model that did not answer: said, no useless button', at({ reason: 'MODEL_ABSENT' }).button === 'install' && ['TOO_SLOW', 'ENGINE', 'ENGINE_MOVED'].every((reason) => at({ reason }).text === 'slow' && at({ reason }).button === null))
ok('« Local models » off: said, no button; names read: nothing to install', advice({ mode: 'rules', canInstall: false, reason: 'MODEL_ABSENT' }).text === 'noSeam' && advice({ mode: 'names' }).button === null)
ok('under a message: the number, one or many, and nothing when nothing is known', countText(1) === '1 donnée masquée' && countText(2) === '2 données masquées' && countOf({ messages: { a: { items: 2 } } }, 'a') === 2 && countOf({ messages: {} }, 'a') === null && countOf(null, 'a') === null)
ok('every refusal has its sentence', Object.values(REFUSED).concat(Object.values(['slow', 'failed', 'host'])).every((k) => T[k] !== undefined))
ok('colours come from the theme', !/#[0-9a-f]{3,8}\b|rgba?\(/i.test(source.slice(source.indexOf('const CSS'), source.indexOf('const ask'))))
ok('the menu name is read at render time: the language is not known yet when the bundle loads', /label: \(\) => t\('title'\)/.test(source))
ok('the hooks of the live check are there', ['pii-page', 'pii-state', 'pii-progress', 'pii-error'].every((k) => source.includes("'data-kb': '" + k + "'")) && source.includes("'data-act': 'pii-install'"))
console.log(bad === 0 ? 'all green' : bad + ' failed'); process.exit(bad === 0 ? 0 : 1)
