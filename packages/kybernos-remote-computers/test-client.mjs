// The page and the « Run on » menu, rendered for real (react-dom/server) where React is at hand; the source checks run everywhere.
//   KB_REACT_DIR=<node_modules with react> node packages/kybernos-remote-computers/test-client.mjs
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(join(here, 'client.js'), 'utf8')
let failed = 0
const check = (name, ok, detail) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!ok) failed += 1 }

console.log('the source')
const codes = new Set(['http.mjs', 'host.mjs', 'runtime.mjs', 'provider-e2b.mjs', 'provider-opensandbox.mjs'].flatMap((f) => [...readFileSync(join(here, f), 'utf8').matchAll(/new RemoteError\('(\w+)'/g)].map((m) => m[1])))
const said = SOURCE.slice(SOURCE.indexOf('const ERR = {'), SOURCE.indexOf('const say = '))
const silent = [...codes].filter((c) => !new RegExp('\\b' + c + ': \\[').test(said) && !['bad_request', 'internal', 'stopped', 'missing', 'not_chosen', 'no_task', 'too_many_computers', 'too_large'].includes(c))
check('every refusal of the host has its sentence on the page', silent.length === 0, silent)
check('colours come from the theme, with a fallback', !/[:,( ]#[0-9a-f]{3,8}/i.test(SOURCE.slice(SOURCE.indexOf('const CSS'), SOURCE.indexOf('// ── Words')).replace(/var\([^;]*/g, '')))

const reactDir = [process.env.KB_REACT_DIR, '/opt/homebrew/lib/node_modules/@openhands/agent-canvas/node_modules', join(here, 'node_modules')].filter(Boolean).find((d) => existsSync(join(d, 'react', 'package.json')) && existsSync(join(d, 'react-dom', 'package.json')))
if (reactDir === undefined) {
  console.log('\nSKIPPED: the render half of the kybernos-remote-computers client test: React not found (set KB_REACT_DIR to a node_modules that holds react and react-dom). The source checks above ran.')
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
const { View, Menu, optionsOf, say, NEW_FORM, formOf } = plugin.__test
const act = new Proxy({}, { get: () => () => {} })
const ui0 = { failed: null, form: null, ask: null, busy: null, says: {} }
const render = (data, ui = {}) => renderToStaticMarkup(React.createElement(View, { data, ui: { ...ui0, ...ui }, act }))
const LAB = { id: 'r1', type: 'opensandbox', name: 'Lab <b>', address: 'http://10.0.0.5:8080', computersAddress: '', image: '', cpu: 16, memoryGb: 64, gpu: 1, idleMin: 10, aloneHours: 4 }
const BOX = { id: 'c1', server: 'r1', state: 'awake', startedAt: Date.now() - 3600000, cpu: 16, memoryGb: 64, gpu: 'NVIDIA A10G', tasks: [{ id: 't1', command: 'python train.py', startedAt: Date.now() - 600000 }] }
const of = (servers, computers = []) => ({ servers, computers })

console.log('the page')
check('loading, then failed', /Loading/.test(render(null)) && /role="alert"/.test(render(null, { failed: 'no' })))
check('empty: what is needed, and one button', /No server connected/.test(render(of([]))) && (render(of([])).match(/data-kb="remote-add"/g) || []).length === 1)
const page = render(of([LAB], [BOX]))
check('a server: its name as text, its size, its computer at work', page.includes('Lab &lt;b&gt;') && page.includes('16 CPU · 64 GB of memory · 1 GPU') && page.includes('Working for 10 min') && page.includes('python train.py'))
check('E2B\'s sleeping computer says its files are kept', /its files are kept/.test(render(of([LAB], [{ ...BOX, state: 'asleep', tasks: [] }]))))
const form = (over) => render(of([LAB]), { form: { ...NEW_FORM(), ...over } })
check('OpenSandbox CPU profile asks for an address, a key and a size, without a GPU field', ['address', 'key', 'cpu', 'memoryGb'].every((f) => form({}).includes('data-kb="remote-' + f + '"')) && !form({}).includes('data-kb="remote-gpu"'))
check('two profile cards CPU/GPU replace the three kind cards', form({}).includes('CPU server') && form({}).includes('GPU server') && form({}).includes('data-kb="remote-profile-cpu"') && form({}).includes('data-kb="remote-profile-gpu"') && !form({}).includes('remote-kind-'))
check('the GPU profile forces OpenSandbox and asks for a GPU', form({ profile: 'gpu' }).includes('data-kb="remote-gpu"') && form({ profile: 'gpu' }).includes('OpenSandbox · GPU') && form({ profile: 'gpu' }).includes('aria-checked="true"'))
check('the form offers the two on-prem services and keeps hosted E2B online', /<option value="opensandbox"/.test(form({})) && /<option value="e2b-own"/.test(form({})) && /<option value="e2b"/.test(form({})) && form({}).includes('data-kb="remote-example"'))
check('editing an OpenSandbox server picks its CPU or GPU profile', formOf(LAB).profile === 'gpu' && formOf({ ...LAB, gpu: 0 }).profile === 'cpu')
check('E2B online asks for a key only', !form({ type: 'e2b' }).includes('remote-address') && !form({ type: 'e2b' }).includes('remote-gpu') && form({ type: 'e2b' }).includes('remote-key'))
check('E2B never offers a GPU, even with more settings', !form({ type: 'e2b-own', more: true }).includes('remote-gpu') && form({ type: 'e2b-own', more: true }).includes('remote-computersAddress'))
check('the key is a password field, and editing never shows the one kept', /type="password"[^>]*data-kb="remote-key"|data-kb="remote-key"[^>]*type="password"/.test(form({})) && formOf(LAB).key === '')
check('removing warns when a computer is on', /files are lost/.test(render(of([LAB], [BOX]), { ask: { server: LAB, running: 1, busy: false } })) && /Nothing changes on the server/.test(render(of([LAB]), { ask: { server: LAB, running: 0, busy: false } })))
check('what the server said is added to the sentence', say({ error: 'refused', detail: 'no capacity' }) === 'The server refused. (no capacity)')
lang = 'fr'
check('in French', /Ordinateurs distants/.test(render(of([LAB]))) && /Connecter un serveur/.test(render(of([LAB]))))
lang = 'en'

console.log('the menu')
const cloud = [{ id: 'k', name: '', state: 'asleep' }, { id: 'w', name: 'New', state: 'waking' }]
const ids = (paid) => optionsOf({ servers: [LAB], cloud, paid }).map((o) => o.id + (o.disabled ? '!' : ''))
check('this machine, the servers, then the cloud computers; one that is not ready cannot be chosen', JSON.stringify(ids(true)) === '["here","remote:r1","cloud:k","cloud:w!"]', ids(true))
check('without a subscription the cloud computers are shown and locked, the servers are not', JSON.stringify(ids(false)) === '["here","remote:r1","cloud:k!","cloud:w!"]', ids(false))
const menu = (chosen) => renderToStaticMarkup(React.createElement(Menu, { options: optionsOf({ servers: [LAB], cloud: [], paid: false }), chosen, open: true, act }))
check('the choice is the one that is checked', (menu('remote:r1').match(/aria-checked="true"/g) || []).length === 1 && /data-on="true"/.test(menu('remote:r1')))
check('a choice that no longer exists falls back to this machine', /data-on="false"/.test(menu('remote:gone')))
const hybrid = renderToStaticMarkup(React.createElement(Menu, { options: optionsOf({ servers: [LAB], cloud, paid: true }), chosen: 'cloud:k', open: true, act, hybrid: true }))
check('the shared picker offers one goal action, not an autonomy switch', hybrid.includes('Hybrid · Cloud Computer') && hybrid.includes('data-kb="remote-hybrid"') && hybrid.includes('data-kb="remote-goal"') && !hybrid.includes('remote-pilot') && menu('remote:r1').includes('Prepare a goal') && !menu('remote:r1').includes('remote-hybrid'))

console.log('mounting')
const broken = { effect () { throw new Error('no') }, slots: {} }
let threw = false
const err = console.error
console.error = () => {}
try { plugin.apply(broken) } catch (e) { threw = true }
console.error = err
check('a DSH whose slots changed only loses this plugin', threw === false)
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
