// The Free LLMs panel (the « Free models » tab): Kybernos Cloud's free models, its « ? » card, and no trace of the old OpenCode gateway.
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
const calls = []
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
  return { json: async () => ({ ok: true }) }
}
globalThis.document = { documentElement: { lang: 'en' }, head: { append () {} }, createElement: () => ({ dataset: {}, remove () {} }) }
// The Suite's « ? » card, as a stand-in that records what the page asks of it (it draws nothing).
const helpAsked = []
const Help = function Help (props) { helpAsked.push(props); return null }
const open = async (suite) => {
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
  // Since 2026-12-07 the panel is the « Free models » tab of AI Providers and Models: the bundle publishes it on window, no Settings page of its own.
  const Panel = globalThis.window.__KB_FREE_LLMS__.Panel
  const view = r.mount(r.React.createElement(Panel))
  await view.settle()
  return view
}

console.log('one door, inside AI Providers and Models (2026-12-07)')
{
  check('the bundle registers no Settings page of its own any more', !/settings\.section/.test(SOURCE) && !/inject: \['slots'/.test(SOURCE))
  check('it publishes its panel for the « Free models » tab and takes it back when switched off', /window\.__KB_FREE_LLMS__ = seam/.test(SOURCE) && /delete window\.__KB_FREE_LLMS__/.test(SOURCE) && /kybernos-free-llms:ready/.test(SOURCE))
}

console.log('the old OpenCode gateway is gone (owner\'s call 2026-12-07: « on garde la v2 »)')
{
  const view = await open()
  check('the page asks the host for no /free-llms route any more', !calls.some((u) => u.startsWith('/free-llms')), calls)
  check('...and neither names OpenCode nor offers Connect to DSH', !/OpenCode|Connect to DSH/.test(view.text()) && !/opencode/i.test(SOURCE.replace(/^\s*\/\/.*$/gm, '')))
}

console.log('the page\'s description lives in the « ? » card, not under the title')
{
  const DESCRIPTION = 'Free models: Kybernos Cloud’s, and the ones you plug in with a free key of your own.'
  const withSuite = await open(true)
  const asked = helpAsked.filter((p) => p.id === 'kybernos-free-llms')
  check('with the Suite: one « ? » card, given the description as `lead` and the page name as `title`', asked.length >= 1 && asked.every((p) => p.lead === DESCRIPTION && p.title === 'Free LLMs'), asked)
  check('...and the description is no longer drawn under the title', withSuite.one((n) => n.props && n.props.className === 'kfl-soustitre') === null && !withSuite.text().includes(DESCRIPTION))
  check('...the title and the « ? » are one head (the Suite\'s Title), the title in the shared class with no row of its own', withSuite.one((n) => n.props && n.props.className === 'kbhp-head') !== null && withSuite.one((n) => n.props && n.props.className === 'kbhp-title kfl-titre') !== null && !/kbhp-row/.test(SOURCE) && /pageHead\(\{ id: 'kybernos-free-llms'/.test(SOURCE))
  check('...and the page title carries no size, weight or font of its own: the Settings frame sets them (no `.kfl-titre` declaration)', !/\.kfl-titre\s*\{/.test(SOURCE))
  check('...but the privacy warning stays on the page (it is not a description)', withSuite.one((n) => n.props && n.props.className === 'kfl-avertis') !== null)
  const without = await open()
  const sub = without.one((n) => n.props && n.props.className === 'kfl-soustitre')
  check('without the Suite: no card is asked for, and the description stays under the title', helpAsked.length === 0 && sub !== null && without.text().includes(DESCRIPTION))
}

console.log('the free models of Kybernos Cloud (Vercel AI Gateway at $0, 2026-12-07)')
{
  const has = (view, name) => view.one((n) => n.props && n.props['data-kfl'] === name) !== null
  cloudAnswer = { ok: true, connected: false, status: 'none' }
  const out = await open()
  check('signed out: the section says to sign in, with a button', has(out, 'cloud-signin') && /Sign in to Kybernos Cloud/.test(out.text()), out.text().slice(0, 300))
  check('...and it warns that the providers may keep what is sent', /may keep what you send them/.test(out.text()))
  cloudAnswer = { ok: true, connected: true, models: { provider: 'kybernos', ids: ['stealth/glyph-cluster', 'openai/gpt-5.5-mini', 'recursive/flint-v1.1', 'gone/free', 'vercel/toolcall'], prices: { 'vercel/toolcall': ['0', '0'], 'stealth/glyph-cluster': ['0', '0.00'], 'recursive/flint-v1.1': ['0.00', '0'], 'openai/gpt-5.5-mini': ['0.25', '2'], 'gone/free': ['0', '0'], 'half/free': ['0', '1'], 'bad/price': ['free', 'free'] } } }
  cloudAnswer.models.ids = cloudAnswer.models.ids.filter((id) => id !== 'gone/free')
  const view = await open()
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
  const again = await open()
  again.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await again.settle()
  again.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await again.settle()
  check('a switch that did not happen is said in a sentence', /could not become the default/.test(again.text()))
  cloudAnswer = { ok: true, connected: true, models: { provider: 'kybernos', ids: ['openai/gpt-5.5-mini'], prices: { 'openai/gpt-5.5-mini': ['0.25', '2'] } } }
  const none = await open()
  check('a catalogue with no free model says so', has(none, 'cloud-vide'))
  cloudAnswer = { ok: false, error: 'hote' }
  const absent = await open()
  check('no Kybernos Cloud on this install: no section at all', !has(absent, 'cloud') && !/Kybernos Cloud free models|Sign in to Kybernos Cloud/.test(absent.text()))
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
  const view = await open()
  check('the server\'s own statement of that provider is shown, and only that one', /Vercel may retain and train/.test(view.text()) && !/Unrelated paid provider/.test(view.text()), view.text().slice(0, 500))
  view.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await view.settle()
  posts.length = 0
  view.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await view.settle()
  const order = posts.map((p) => p.url)
  check('« Use » sends the agreement (provider and digest) before it switches the model', order[0] === '/kybernos-cloud/llm/accept' && posts[0].body.provider_id === 'vercel-gateway-retained' && posts[0].body.digest === D && order.indexOf('/kybernos/model/auto') > 0, posts)
  acceptAnswer = { ok: false, error: 'reauth_required', status: 401 }
  const refused = await open()
  refused.one((n) => n.props && n.props['data-kfl'] === 'cloud-ack').props.onChange({ target: { checked: true } })
  await refused.settle()
  posts.length = 0
  refused.one((n) => n.props && n.props['data-kfl'] === 'cloud-use').props.onClick()
  await refused.settle()
  check('a refused agreement is said in a sentence with its code, and the model is not switched', /could not record your agreement \(reauth_required\)/.test(refused.text()) && !posts.some((p) => p.url === '/kybernos/model/auto'), posts)
  accAnswer = { ok: true, connected: true, providers: [{ provider_id: 'vercel-gateway-retained', status: 'accepted', statement: 'Vercel may retain and train on what you send.', digest: D, models: ['stealth/glyph-cluster'] }] }
  const done = await open()
  check('an accepted provider shows no statement and asks nothing more', done.one((n) => n.props && n.props['data-kfl'] === 'cloud-statement') === null)
  cloudAnswer = { ok: true, connected: false, status: 'none' }; accAnswer = { ok: true, connected: true, providers: [] }; acceptAnswer = { ok: true }
}

console.log(failed === 0 ? '\nOK' : `\n${failed} failure(s)`)
process.exit(failed === 0 ? 0 : 1)
