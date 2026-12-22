// Client source and React SSR checks for kybernos-phone-usb.
//   KB_REACT_DIR=<node_modules with react> node packages/kybernos-phone-usb/test-client.mjs
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(here, 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}

console.log('the source')
check('every CSS color uses a theme variable with a fallback', !/[:,( ]#[0-9a-f]{3,8}/i.test(SOURCE.slice(SOURCE.indexOf('const CSS'), SOURCE.indexOf('const ERR')).replace(/var\([^;]*/g, '')))
check('registers settings.section kybernos-phone-usb and composer pill', /id:\s*'kybernos-phone-usb'/.test(SOURCE) && /conversation\.input\.left/.test(SOURCE))
check('the composer API carries the chat session id and the page is scoped', /status.*sessionId/.test(SOURCE) && /api\('choose', \{ serial \}, sessionId\)/.test(SOURCE) && /validChatId\(props && props\.sessionId\)/.test(SOURCE))

const reactDir = [
  process.env.KB_REACT_DIR,
  '/opt/homebrew/lib/node_modules/@openhands/agent-canvas/node_modules',
  join(here, 'node_modules'),
].filter(Boolean).find((d) => existsSync(join(d, 'react', 'package.json')) && existsSync(join(d, 'react-dom', 'package.json')))

if (reactDir === undefined) {
  console.log('\nSKIPPED: the render half of the kybernos-phone-usb client test: React not found (set KB_REACT_DIR to a node_modules that holds react and react-dom). The source checks above ran.')
  process.exit(failed === 0 ? 0 : 1)
}

const req = createRequire(join(reactDir, 'x.js'))
const React = req('react')
const { renderToStaticMarkup } = req('react-dom/server')
let def = null
let lang = 'en'
const win = { __KB_LANG_RESOLVE__: () => lang, __ModuleLoader__: { load: (d) => { def = d } } }
globalThis.window = win
new Function('window', 'document', SOURCE)(win, {})
const plugin = def.factory(() => React)
const { View, PillMenu, say, ComposerPill, validChatId } = plugin.__test
const act = new Proxy({}, { get: () => () => {} })
const ui0 = { failed: null, busy: false, note: null, screen: null, logs: null, apkPath: '', pkg: '', typeText: '', adbPath: '' }
const render = (data, ui = {}, scoped = true) => renderToStaticMarkup(React.createElement(View, { data, ui: { ...ui0, ...ui }, act, scoped }))

const DEV = { serial: 'USB123', state: 'device', model: 'Pixel <8>', androidVersion: '15', sdk: '35', screen: { width: 1080, height: 2400 }, battery: 82 }
const CFG = { adbPath: '', requireApproval: { install: true, uninstall: true, shell: true, input: false } }

console.log('the page')
check('loading and error states', /Detecting/.test(render(null)) && /role="alert"/.test(render(null, { failed: 'err' })))
check('missing ADB shows install guidance', /ADB not found/.test(render({ adb: { available: false, version: '' }, devices: [], chosen: null, config: CFG })))
check('empty state when ADB is present with no phone', /No Android phone connected/.test(render({ adb: { available: true, version: 'adb 1.0.41' }, devices: [], chosen: null, config: CFG })))

const activeHtml = render({ adb: { available: true, version: 'adb 1.0.41' }, devices: [DEV], chosen: 'USB123', config: CFG })
check('connected & selected phone escapes HTML model name and shows direct control panel', activeHtml.includes('Pixel &lt;8&gt;') && activeHtml.includes('Direct control and quick test') && activeHtml.includes('phone-usb-disconnect'))
const anonymousHtml = render({ adb: { available: true, version: 'adb 1.0.41' }, devices: [DEV], chosen: 'USB123', config: CFG }, {}, false)
check('the settings page without a chat identity offers no selection or direct control', !anonymousHtml.includes('phone-usb-choose') && !anonymousHtml.includes('phone-usb-control') && anonymousHtml.includes('phone-usb-chat-scope'))
check('say translates error codes and appends detail', say({ error: 'device_unauthorized', detail: 'tap allow' }).includes('USB debugging') && say({ error: 'device_unauthorized', detail: 'tap allow' }).includes('tap allow'))

lang = 'fr'
const frHtml = render({ adb: { available: true, version: 'adb 1.0.41' }, devices: [DEV], chosen: 'USB123', config: CFG })
check('renders cleanly in French', /Contrôle direct et test rapide/.test(frHtml) && /Déconnecter/.test(frHtml))
lang = 'en'

console.log('the composer pill')
const pillHtml = renderToStaticMarkup(React.createElement(PillMenu, { devices: [DEV], chosen: 'USB123', open: true, act }))
check('pill marks selected device as active and checked', /data-on="true"/.test(pillHtml) && (pillHtml.match(/aria-checked="true"/g) || []).length === 1)
check('a pill without a reliable chat identity renders nothing', renderToStaticMarkup(React.createElement(ComposerPill, {})) === '' && validChatId('__proto__') === false && validChatId('chat-a') === true)

console.log('mounting')
const broken = { effect () { throw new Error('no') }, slots: {} }
let threw = false
const origErr = console.error
console.error = () => {}
try { plugin.apply(broken) } catch { threw = true }
console.error = origErr
check('broken slots never crash DSH startup', threw === false)

console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
