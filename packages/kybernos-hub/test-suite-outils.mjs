// Browser Use and Computer Use in the Suite: the card each state of the profile gives, which route switches it, and why it cannot go on. Played without DSH or a browser.
//   node packages/kybernos-hub/test-suite-outils.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
let def
new Function('window', source)({ __ModuleLoader__: { load: (d) => { def = d } } })
const T = def.factory().__test
const PLAYWRIGHT = '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'
const browser = (more = {}, installed = true) => ({ id: 'browser-use', supported: true, installed, mounted: true, disabled: false, canSwitch: true, driver: 'browser-use-playwright', drivers: [{ id: 'browser-use-playwright', name: PLAYWRIGHT, isDefault: true, installed }, { id: 'browser-use-devtools', name: 'other', isDefault: false, installed: false }], ...more })
const computer = (more = {}) => ({ id: 'computer-use', supported: true, builtin: true, mounted: true, disabled: true, canSwitch: true, blocked: null, drivers: [], ...more })
const vault = (chromeFound = true) => ({ ok: true, browser: { chromeFound } })
const cards = (entries, coffre = null) => T.modulesOutils({ profile: 'web', entries }, coffre)
const one = (entry, coffre) => cards([entry], coffre)[0]

assert.deepEqual(T.modulesOutils(null, null), [], 'no route: no card')
assert.deepEqual(cards([browser(), computer(), { id: 'codex' }]).map((m) => m.id), ['browser-use', 'computer-use'], 'the coding assistants stay in AI Providers and Models')
assert.deepEqual([one(browser()).outil, one(browser({ disabled: true })).outil, one(browser({ mounted: false, driver: null })).outil], ['active', 'off', 'off'])

assert.equal(one(browser({ mounted: false, driver: null }, false)).outil, 'available')
assert.equal(one(browser({ installed: false })).outil, 'available', 'the driver without its registry does not run')
assert.equal(one(browser({}, false)).outil, 'available', 'a row whose package is gone is not « active »')

assert.equal(one(browser({ disabled: true }), vault()).parCoffre, true, 'with the Vault, its browser is the one')
assert.equal(one(browser({ disabled: true }), null).parCoffre, false)
assert.equal(one(browser({ driver: 'browser-use-devtools', drivers: [{ id: 'browser-use-devtools', installed: true }] }), vault()).parCoffre, false, 'another driver keeps its own switch')
assert.match(one(browser({ disabled: true }), vault(false)).bloque[1], /Chrome/)
assert.equal(one(browser(), vault(false)).bloque, null, 'what is on can always be switched off')
assert.match(one(browser({ disabled: true, canSwitch: false })).bloque[1], /by hand/)

assert.deepEqual([one(computer()).outil, one(computer()).bloque], ['off', null])
assert.match(one(computer({ blocked: 'guard' })).bloque[1], /guard/)
assert.match(one(computer({ blocked: 'driver' })).bloque[1], /version/)
assert.deepEqual([one(computer({ supported: false })).outil, one(computer({ supported: false })).bloque[1]], ['indispo', 'Mac only'])

const state = (m) => T.etatCarte({ module: m, bundle: null, occupe: false, enAttente: false, securite: false })
assert.equal(state(one(browser())), 'active')
const all = cards([browser({ disabled: true }), computer({ supported: false })])
for (const [filtre, ids] of [['installed', ['browser-use']], ['available', []]]) assert.deepEqual(T.filtrer({ modules: all, filtre, requete: '', installes: new Map() }).map((m) => m.id), ids, filtre)
for (const o of T.OUTILS) for (const text of [o.promesse, o.bon, ...o.points]) assert.ok(text.fr.length > 8 && text.en.length > 8, o.id)
assert.ok(T.OUTILS.every((o) => Object.hasOwn(T.GLYPHES, o.glyphe)))

assert.deepEqual(T.listeSites(' GitHub.com, *.linear.app\ngithub.com ; '), ['github.com', '*.linear.app'])
assert.deepEqual(T.listeSites(''), [])
console.log('Browser Use and Computer Use in the Suite: states, routes, reasons, sites: ok')
