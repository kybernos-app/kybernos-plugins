// The Free LLMs page checks the free tier before it offers to connect (audit A3-14): when the tier is locked it says so in a
// sentence, the models are not drawn as available, Connect is off, and « Re-check » (V-43) gives a sentence, not a code.
// The real Panel runs here on a tiny synchronous renderer (useState / useEffect / useCallback), with a scripted host.
//
//   node packages/kybernos-free-llms/test-panel.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fakeHelp } from '../kybernos-hub/fake-help.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const SOURCE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'client.js'), 'utf8')

// ── the renderer ──────────────────────────────────────────────────────────────
const makeRenderer = () => {
  const store = new Map()
  let current = null
  let dirty = false
  const slot = () => { const k = current.i; current.i += 1; if (current.hooks[k] === undefined) current.hooks[k] = {}; return current.hooks[k] }
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const React = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids: kids.flat(Infinity) }),
    useState: (init) => {
      const s = slot()
      if (!('v' in s)) s.v = typeof init === 'function' ? init() : init
      return [s.v, (n) => { const nv = typeof n === 'function' ? n(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; dirty = true } }]
    },
    useCallback: (f, deps) => { const s = slot(); if (!same(s.deps, deps)) { s.deps = deps; s.f = f } return s.f },
    useEffect: (f, deps) => { const s = slot(); if (s.deps === undefined || !same(s.deps, deps)) { s.deps = deps; current.effects.push(() => { if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = f() }) } },
  }
  const expand = (node, path) => {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (typeof node.type === 'function') {
      const key = path + '/' + node.type.name
      let inst = store.get(key)
      if (inst === undefined) { inst = { hooks: [], i: 0, effects: [] }; store.set(key, inst) }
      inst.i = 0; inst.effects = []
      current = inst
      const out = node.type({ ...node.props, children: node.kids })
      const effects = inst.effects
      const tree = expand(out, key)
      for (const e of effects) e()
      return tree
    }
    return { tag: node.type, props: node.props, kids: node.kids.map((k, n) => expand(k, path + '.' + n)).filter((k) => k !== null) }
  }
  const textOf = (t) => (t === null ? '' : typeof t === 'string' ? t : (t.kids || []).map(textOf).join(' '))
  const findAll = (t, pred, out = []) => { if (t === null || typeof t === 'string') return out; if (pred(t)) out.push(t); for (const k of t.kids) findAll(k, pred, out); return out }
  const mount = (rootEl) => {
    const view = { tree: null }
    const pass = () => { view.tree = expand(rootEl, 'root') }
    pass()
    view.settle = async () => { for (let n = 0; n < 12; n += 1) { await new Promise((r) => setImmediate(r)); if (dirty) { dirty = false; pass() } } }
    view.text = () => textOf(view.tree)
    view.all = (pred) => findAll(view.tree, pred)
    view.one = (pred) => findAll(view.tree, pred)[0] || null
    return view
  }
  return { React, mount }
}

// ── a scripted host ───────────────────────────────────────────────────────────
const MODELS = Array.from({ length: 13 }, (_, i) => 'free-model-' + (i + 1))
const calls = []
let healthAnswer = { ok: true, model: MODELS[0], code: 'ok' }
let statusState = { wired: false, acknowledged: false }
let postAnswer = { ok: true }
let cloudAnswer = { ok: true, connected: false, status: 'none' }
let autoAnswer = { ok: true, switched: true }
let accAnswer = { ok: true, connected: true, providers: [] }
let acceptAnswer = { ok: true }
const posts = []
globalThis.fetch = async (url, init) => {
  calls.push(String(url))
  const u = String(url)
  if (init && init.method === 'POST') posts.push({ url: u, body: JSON.parse(init.body) })
  if (u.startsWith('/kybernos-cloud/models')) return { json: async () => cloudAnswer }
  if (u.startsWith('/kybernos-cloud/llm/acceptances')) return { json: async () => accAnswer }
  if (u.startsWith('/kybernos-cloud/llm/accept')) return { json: async () => acceptAnswer }
  if (u.startsWith('/kybernos/model/auto')) return { json: async () => autoAnswer }
  if (u.startsWith('/free-llms/status')) return { json: async () => ({ ok: true, models: MODELS, catalogOk: true, state: statusState }) }
  if (u.startsWith('/free-llms/health')) return { json: async () => healthAnswer }
  if (u.startsWith('/free-llms/enable') || u.startsWith('/free-llms/disable')) return { json: async () => postAnswer }
  return { json: async () => ({ ok: true }) }
}
globalThis.document = { documentElement: { lang: 'en' }, head: { append () {} }, createElement: () => ({ dataset: {}, remove () {} }) }
// The Suite's « ? » card, as a stand-in that records what the page asks of it (it draws nothing).
const helpAsked = []
const Help = function Help (props) { helpAsked.push(props); return null }
const open = async (answer, suite) => {
  healthAnswer = answer
  calls.length = 0
  helpAsked.length = 0
  const r = makeRenderer()
  let def = null
  globalThis.window = { __ModuleLoader__: { load: (d) => { def = d } } }
  if (suite === true) globalThis.window.__KB_HELP__ = { version: 1, ...fakeHelp(r.React, Help) }
  new Function('window', 'document', SOURCE)(globalThis.window, globalThis.document)
  const plugin = def.factory((name) => (name === 'react' ? r.React : undefined))
  globalThis.window.dispatchEvent = () => true
  plugin.apply({ get: (n) => (n === 'locale' ? 'en' : undefined), effect: (fn) => fn() })
  // Since 2026-12-07 the panel is the « Free models » tab of AI provider and models: the bundle publishes it on window, no Settings page of its own.
  const Panel = globalThis.window.__KB_FREE_LLMS__.Panel
  const view = r.mount(r.React.createElement(Panel))
  await view.settle()
  return view
}
const connectButton = (view) => view.one((n) => n.props && n.props['data-kfl'] === 'connecter')
const acknowledge = async (view) => { view.one((n) => n.tag === 'input' && n.props.type === 'checkbox').props.onChange({ target: { checked: true } }); await view.settle() }
const dots = (view) => view.all((n) => n.props && n.props.className === 'kbm-dot').map((n) => n.props['data-state'])

console.log('one door, inside AI provider and models (2026-12-07)')
{
  check('the bundle registers no Settings page of its own any more', !/settings\.section/.test(SOURCE) && !/inject: \['slots'/.test(SOURCE))
  check('it publishes its panel for the « Free models » tab and takes it back when switched off', /window\.__KB_FREE_LLMS__ = seam/.test(SOURCE) && /delete window\.__KB_FREE_LLMS__/.test(SOURCE) && /kybernos-free-llms:ready/.test(SOURCE))
}

console.log('the free tier is locked (the answer of 2026-10-16: 403 free_tier_locked)')
{
  const view = await open({ ok: false, code: 'free_tier_locked', status: 403 })
  check('the page asks the host for the tier on open, with the cached form', calls.includes('/free-llms/health?cached=1'), calls)
  check('13 models are listed', dots(view).length === 13, dots(view).length)
  check('the list says, in a sentence, that the tier is unavailable', /The free tier is unavailable right now/.test(view.text()) && view.one((n) => n.props && n.props['data-kfl'] === 'tier-locked') !== null, view.text())
  check('...and not with a code or the word « Gate »', !/free_tier_locked|Gate/.test(view.text()))
  check('the models are not drawn as available (no green dot)', dots(view).every((d) => d === 'error'), dots(view))
  await acknowledge(view)
  check('Connect to DSH stays off even once the retention notice is acknowledged', connectButton(view).props.disabled === true)
  check('...and its tooltip says why', /locked it/.test(connectButton(view).props.title || ''), connectButton(view).props.title)
}

console.log('the free tier answers')
{
  const view = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('no warning, green dots', view.one((n) => n.props && n.props['data-kfl'] === 'tier-locked') === null && dots(view).every((d) => d === 'done'), dots(view))
  check('Connect is off until the notice is acknowledged, then on', connectButton(view).props.disabled === true && (await acknowledge(view), connectButton(view).props.disabled === false))
}

console.log('the check has not answered yet, or failed for a reason that says nothing about the tier')
{
  const view = await open({ ok: false, code: 'network' })
  await acknowledge(view)
  check('a network failure does not block Connect (the tier is not known to be locked)', connectButton(view).props.disabled === false && view.one((n) => n.props && n.props['data-kfl'] === 'tier-locked') === null)
}

console.log('« Re-check » (V-43): a small button on the list, a fresh probe each time, and the time of the last check')
{
  const clock = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const view = await open({ ok: true, model: MODELS[0], code: 'ok', checkedAt: '2026-10-16T08:15:00.000Z', cached: true })
  const recheck = () => view.one((n) => n.props && n.props['data-kfl'] === 'recheck')
  check('the button sits in the header of the list, not below the fold', recheck() !== null && view.one((n) => n.props && n.props.className === 'kfl-tete' && (n.kids || []).includes(recheck())) !== null)
  check('it is a small button labelled Re-check', recheck() !== null && /kbm-btn-sm/.test(recheck().props.className) && /Re-check/.test(view.text()))
  check('on open the page shows when the tier was last checked (the host\'s own stamp)', view.one((n) => n.props && n.props['data-kfl'] === 'verifie') !== null && view.text().includes('Last checked ' + clock('2026-10-16T08:15:00.000Z')), view.text().slice(0, 300))
  healthAnswer = { ok: false, code: 'free_tier_locked', status: 403, checkedAt: '2026-10-16T08:21:00.000Z', cached: false }
  calls.length = 0
  recheck().props.onClick()
  await view.settle()
  check('it asks for a fresh probe (no cached form)', calls.includes('/free-llms/health'), calls)
  check('...and reads the list of models again', calls.includes('/free-llms/status'), calls)
  check('the time of the last check moves to the new check', view.text().includes('Last checked ' + clock('2026-10-16T08:21:00.000Z')) && !view.text().includes(clock('2026-10-16T08:15:00.000Z')), view.text().slice(0, 300))
  check('a refusal is worded as a sentence, never as « Gate refused: free_tier_locked »', /The free tier is unavailable right now/.test(view.text()) && !/Gate refused|free_tier_locked/.test(view.text()), view.text())
  check('the probe also tells the page the tier is locked: Connect goes off', view.one((n) => n.props && n.props['data-kfl'] === 'tier-locked') !== null)
  check('...and the sentence is said once, not once by the list and once by the check', (view.text().match(/The free tier is unavailable right now/g) || []).length === 1, view.text().slice(0, 400))
  healthAnswer = { ok: false, code: 'upstream_500', checkedAt: '2026-10-16T08:30:00.000Z' }
  recheck().props.onClick()
  await view.settle()
  check('an unknown code is still a sentence with the code in brackets', /The test failed \(upstream_500\)/.test(view.text()), view.text())
  check('there is one button that probes: the old « Probe a model » is gone', !/Probe a model/.test(view.text()))
}
{
  const view = await open({ ok: false, code: 'error' })
  check('an answer without a stamp shows no time (the page never invents a check)', view.one((n) => n.props && n.props['data-kfl'] === 'verifie') === null)
}

{
  // UX audit 2026-10-20: the page lists the free models, so a « free » tag on every row (10 of 10) said nothing.
  check('a model row does not repeat the word free on every row', !/'data-tone': 'neutral' \}, 'free'\)/.test(SOURCE))
  check('...and its skeleton row has no bone for it', !/bone\(34, 18, 'pill'\)/.test(SOURCE))
}

console.log('the host could not keep the choice (state-not-saved): the page says so, for Connect and for Remove')
{
  const view = await open({ ok: true, model: MODELS[0], code: 'ok' })
  postAnswer = { ok: false, error: 'state-not-saved', routeWritten: true }
  await acknowledge(view)
  connectButton(view).props.onClick()
  await view.settle()
  check('Connect: a refusal to save is a sentence, not « Error: state-not-saved »', /could not be saved on this disk/.test(view.text()) && !/state-not-saved/.test(view.text()), view.text().slice(0, 300))
  statusState = { wired: true, acknowledged: true }
  const wired = await open({ ok: true, model: MODELS[0], code: 'ok' })
  const inner = (n) => (n === null || n === undefined ? '' : typeof n === 'string' ? n : (n.kids || []).map(inner).join(' '))
  const remove = wired.one((n) => n.tag === 'button' && /^\s*Remove\s*$/.test(inner(n)))
  check('a wired page offers Remove', remove !== null)
  remove.props.onClick()
  await wired.settle()
  check('Remove: the same sentence (the disable answer was ignored before)', /could not be saved on this disk/.test(wired.text()) && !/state-not-saved/.test(wired.text()), wired.text().slice(0, 300))
  postAnswer = { ok: true }; statusState = { wired: false, acknowledged: false }
}

console.log('the page\'s description lives in the « ? » card, not under the title')
{
  const DESCRIPTION = 'Free models, no account or API key.'
  const withSuite = await open({ ok: true, model: MODELS[0], code: 'ok' }, true)
  const asked = helpAsked.filter((p) => p.id === 'kybernos-free-llms')
  check('with the Suite: one « ? » card, given the description as `lead` and the page name as `title`', asked.length >= 1 && asked.every((p) => p.lead === DESCRIPTION && p.title === 'Free LLMs'), asked)
  check('...and the description is no longer drawn under the title', withSuite.one((n) => n.props && n.props.className === 'kfl-soustitre') === null && !withSuite.text().includes(DESCRIPTION))
  check('...the title and the « ? » are one head (the Suite\'s Title), the title in the shared class with no row of its own', withSuite.one((n) => n.props && n.props.className === 'kbhp-head') !== null && withSuite.one((n) => n.props && n.props.className === 'kbhp-title kfl-titre') !== null && !/kbhp-row/.test(SOURCE) && /pageHead\(\{ id: 'kybernos-free-llms'/.test(SOURCE))
  check('...and the page title carries no size, weight or font of its own: the Settings frame sets them (no `.kfl-titre` declaration)', !/\.kfl-titre\s*\{/.test(SOURCE))
  check('...but the privacy warning stays on the page (it is not a description)', withSuite.one((n) => n.props && n.props.className === 'kfl-avertis') !== null)
  const without = await open({ ok: true, model: MODELS[0], code: 'ok' })
  const sub = without.one((n) => n.props && n.props.className === 'kfl-soustitre')
  check('without the Suite: no card is asked for, and the description stays under the title', helpAsked.length === 0 && sub !== null && without.text().includes(DESCRIPTION))
}

console.log('the free models of Kybernos Cloud (Vercel AI Gateway at $0, 2026-12-07)')
{
  const has = (view, name) => view.one((n) => n.props && n.props['data-kfl'] === name) !== null
  cloudAnswer = { ok: true, connected: false, status: 'none' }
  const out = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('signed out: the section says to sign in, with a button, before the OpenCode list', has(out, 'cloud-signin') && /Sign in to Kybernos Cloud/.test(out.text()) && out.text().indexOf('Kybernos Cloud free models') < out.text().indexOf('OpenCode Zen'), out.text().slice(0, 300))
  check('...and it warns that the providers may keep what is sent', /may keep what you send them/.test(out.text()))
  cloudAnswer = { ok: true, connected: true, models: { provider: 'kybernos', ids: ['stealth/glyph-cluster', 'openai/gpt-5.5-mini', 'recursive/flint-v1.1', 'gone/free', 'vercel/toolcall'], prices: { 'vercel/toolcall': ['0', '0'], 'stealth/glyph-cluster': ['0', '0.00'], 'recursive/flint-v1.1': ['0.00', '0'], 'openai/gpt-5.5-mini': ['0.25', '2'], 'gone/free': ['0', '0'], 'half/free': ['0', '1'], 'bad/price': ['free', 'free'] } } }
  cloudAnswer.models.ids = cloudAnswer.models.ids.filter((id) => id !== 'gone/free')
  const view = await open({ ok: true, model: MODELS[0], code: 'ok' })
  const rows = view.all((n) => n.props && n.props['data-kfl'] === 'cloud-mod')
  check('signed in: only the models priced $0 in and out, and listed, are shown', rows.length === 2 && /stealth\/glyph-cluster/.test(view.text()) && /recursive\/flint-v1\.1/.test(view.text()) && !/gpt-5\.5-mini|half\/free|bad\/price|gone\/free|toolcall/.test(view.text()), view.text().slice(0, 400))
  const useBtn = () => view.one((n) => n.props && n.props['data-kfl'] === 'cloud-use')
  check('« Use » is off until « I understand » is ticked', useBtn().props.disabled === true)
  view.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await view.settle()
  check('...then on', useBtn().props.disabled === false)
  posts.length = 0
  useBtn().props.onClick()
  await view.settle()
  const asked = posts.find((p) => p.url === '/kybernos/model/auto')
  check('it asks for that exact model of the Kybernos route, as the person\'s choice', asked !== undefined && asked.body.provider === 'kybernos' && asked.body.model === 'recursive/flint-v1.1' && asked.body.chosen === true, posts)
  check('...and the row then says it is the default model', /Default model/.test(view.text()))
  autoAnswer = { ok: true, switched: false, reason: 'no-model' }
  const again = await open({ ok: true, model: MODELS[0], code: 'ok' })
  again.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await again.settle()
  again.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await again.settle()
  check('a switch that did not happen is said in a sentence', /could not become the default/.test(again.text()))
  cloudAnswer = { ok: true, connected: true, models: { provider: 'kybernos', ids: ['openai/gpt-5.5-mini'], prices: { 'openai/gpt-5.5-mini': ['0.25', '2'] } } }
  const none = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('a catalogue with no free model says so', has(none, 'cloud-vide'))
  cloudAnswer = { ok: false, error: 'hote' }
  const absent = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('no Kybernos Cloud on this install: no section at all', !has(absent, 'cloud') && !/Kybernos Cloud/.test(absent.text()))
  cloudAnswer = { ok: true, connected: false, status: 'none' }; autoAnswer = { ok: true, switched: true }
}

console.log('the provider of a free model the workspace has not accepted yet (server ADR 0048, option C of 2026-12-07)')
{
  const D = 'a'.repeat(64)
  cloudAnswer = { ok: true, connected: true, models: { provider: 'kybernos', ids: ['stealth/glyph-cluster'], prices: { 'stealth/glyph-cluster': ['0', '0'] } } }
  accAnswer = { ok: true, connected: true, providers: [
    { provider_id: 'vercel-gateway-retained', status: 'required', statement: 'Vercel may retain and train on what you send.', digest: D, models: ['stealth/glyph-cluster'] },
    { provider_id: 'anthropic', status: 'required', statement: 'Unrelated paid provider.', digest: D, models: ['claude-x'] },
  ] }
  const view = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('the server\'s own statement of that provider is shown, and only that one', /Vercel may retain and train/.test(view.text()) && !/Unrelated paid provider/.test(view.text()), view.text().slice(0, 500))
  view.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await view.settle()
  posts.length = 0
  view.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await view.settle()
  const order = posts.map((p) => p.url)
  check('« Use » sends the agreement (provider and digest) before it switches the model', order[0] === '/kybernos-cloud/llm/accept' && posts[0].body.provider_id === 'vercel-gateway-retained' && posts[0].body.digest === D && order.indexOf('/kybernos/model/auto') > 0, posts)
  acceptAnswer = { ok: false, error: 'reauth_required', status: 401 }
  const refused = await open({ ok: true, model: MODELS[0], code: 'ok' })
  refused.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await refused.settle()
  posts.length = 0
  refused.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await refused.settle()
  check('a refused agreement is said in a sentence with its code, and the model is not switched', /could not record your agreement \(reauth_required\)/.test(refused.text()) && !posts.some((p) => p.url === '/kybernos/model/auto'), posts)
  accAnswer = { ok: true, connected: true, providers: [{ provider_id: 'vercel-gateway-retained', status: 'accepted', statement: 'Vercel may retain and train on what you send.', digest: D, models: ['stealth/glyph-cluster'] }] }
  const done = await open({ ok: true, model: MODELS[0], code: 'ok' })
  check('an accepted provider shows no statement and asks nothing more', done.one((n) => n.props && n.props['data-kfl'] === 'cloud-statement') === null)
  cloudAnswer = { ok: true, connected: false, status: 'none' }; accAnswer = { ok: true, connected: true, providers: [] }; acceptAnswer = { ok: true }
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
