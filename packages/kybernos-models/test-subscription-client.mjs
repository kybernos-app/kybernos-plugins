#!/usr/bin/env node
// Exercise the real drawer and model picker with in-memory hooks. No CLI, network or live profile.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setImmediate } from 'node:timers/promises'

const src = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const part = (from, to) => {
  const start = src.indexOf(from)
  const end = src.indexOf(to, start)
  assert.ok(start > 0 && end > start, from)
  return src.slice(start, end)
}
const build = new Function('React', 'h', 'window', 'fetch', 'kbMRefresh', [
  part('// ── language:', '// ── icons: exact paths of the mock-up'),
  part('const subscriptions =', 'let KB_CAT_CHARGE'),
  part('const kbFetchFilter =', 'const kbFetchApply ='),
  part('const PvModelPicker =', 'const PvSheetBody ='),
  part('const SubscriptionDrawer =', '// The cloud plugin owns'),
  `const LogoTile = 'logo', PvDrawer = 'drawer', CliInstall = 'cli-install', CliKey = 'cli-key', CliTasks = 'cli-tasks'
   return (id, opts) => SubscriptionDrawer({ provider: subscriptionFor(id), ...opts })`
].join('\n'))

const sample = { ok: true, connected: true, installed: true, supported: true, plan: 'Max', selected: [], enabled: false,
  models: [{ id: 'm1', name: 'One' }, { id: 'm2', name: 'Two' }], quotas: [{ label: 'Weekly', remainingPct: 0 }, { label: '5-hour', remainingPct: null }] }
const drawer = async (id, response = sample, ro = false) => {
  let cursor, effect, cleanup, tree, confirmed = false, refresh = 0
  const state = [], calls = [], notices = []
  const React = {
    useState (initial) {
      const i = cursor++
      if (!(i in state)) state[i] = initial
      return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value }]
    },
    useRef (current) { return this.useState({ current })[0] },
    useEffect (fn) { effect = fn }
  }
  const h = (type, props, ...children) => typeof type === 'function' ? type(props) : { type, props: props || {}, children }
  const fetch = async (url, opts) => {
    assert.equal(url, '/kybernos-models/subscriptions')
    assert.equal(opts.method, 'POST')
    assert.deepEqual(opts.headers, { 'content-type': 'application/json' })
    calls.push(JSON.parse(opts.body))
    return { ok: true, json: async () => response }
  }
  const render = build(React, h, { confirm: () => confirmed }, fetch, () => { refresh++ })
  const draw = () => { cursor = 0; tree = render(id, { ro, done: msg => notices.push(msg), close: () => cleanup() }) }
  const flat = item => Array.isArray(item) ? item.flatMap(flat) : item?.type ? [item, ...flat(item.props.footer), ...flat(item.children)] : [item]
  const nodes = () => flat(tree)
  const get = (key, value) => {
    const node = nodes().find(el => el?.props?.[key] === value)
    assert.ok(node, `${key}=${value}`)
    return node.props
  }
  draw(); cleanup = effect(); await setImmediate(); draw()
  assert.deepEqual(calls, [{ provider: id, action: 'status' }])
  return { calls, notices, draw, get, nodes, refresh: () => refresh, respond: data => { response = data }, confirm: () => { confirmed = true },
    action: name => get('data-ky-sub-action', name), toggle: () => get('role', 'switch'), byId: name => get('data-kbm', name) }
}

const ui = await drawer('claude-local')
assert.ok(ui.nodes().includes('0% left'))
assert.ok(ui.nodes().some(t => typeof t === 'string' && t.includes('Anthropic receives text history excerpts across models') && t.includes('OpenCode Go') && t.includes('cloud budget')))
assert.ok(!ui.nodes().includes('null% left'))
ui.toggle().onClick(); ui.draw()
assert.equal(ui.action('save').disabled, true)
ui.byId('pv-search').onChange({ target: { value: 'Two' } }); ui.draw()
ui.byId('pv-sel-all').onClick(); ui.draw()
assert.equal(ui.action('save').disabled, false)
await ui.nodes().find(n => n?.children?.includes('Refresh models')).props.onClick(); ui.draw()
assert.equal(ui.get('type', 'checkbox').checked, true)
await ui.action('save').onClick()
assert.deepEqual(ui.calls.at(-1), { provider: 'claude-local', action: 'save', enabled: true, selected: ['m2'] })
assert.equal(ui.refresh(), 1)

const unsupported = await drawer('agy-local', { ...sample, supported: false, enabled: true, selected: ['m1'] })
assert.ok(unsupported.action('save').disabled)
unsupported.toggle().onClick(); unsupported.draw()
assert.ok(unsupported.toggle().disabled)
assert.equal(unsupported.action('save').disabled, false)
await unsupported.action('save').onClick()
assert.deepEqual(unsupported.calls.at(-1), { provider: 'agy-local', action: 'save', enabled: false, selected: ['m1'] })

for (const [id, command] of [['agy-local', 'agy login'], ['claude-local', 'claude auth login']]) {
  const offline = await drawer(id, { ...sample, connected: false, models: [] })
  assert.ok(offline.nodes().includes(command))
  assert.ok(offline.toggle().disabled && offline.action('save').disabled)
  await offline.action('delete').onClick()
  assert.equal(offline.calls.length, 1)
  offline.confirm(); await offline.action('delete').onClick()
  assert.deepEqual(offline.calls[1], { provider: id, action: 'delete' })
}
const readonly = await drawer('claude-local', sample, true)
assert.ok(readonly.action('save').disabled && readonly.action('delete').disabled && readonly.toggle().disabled && readonly.byId('pv-sel-all').disabled)
const failure = await drawer('claude-local')
failure.respond({ ok: false, error: 'internal' }); await failure.action('save').onClick(); failure.draw()
assert.ok(failure.get('role', 'alert'))
assert.equal(failure.refresh(), 0)
assert.equal(failure.notices.length, 0)
assert.ok(!failure.nodes().includes('internal'))
// The Workers' cards: what each state asks of the person.
const has = (view, type) => view.nodes().some(n => n?.type === type)
const cli = (id, patch) => drawer(id, { ...sample, quotas: [], plan: '', ...patch })
{
  const missing = await cli('gemini-local', { installed: false, connected: false, models: [] })
  assert.ok(has(missing, 'cli-install') && !has(missing, 'cli-key') && !has(missing, 'cli-tasks'))
  const noKey = await cli('qwen-local', { connected: false, models: [] })
  assert.ok(has(noKey, 'cli-key') && has(noKey, 'cli-tasks') && !has(noKey, 'cli-install'))
  assert.ok(noKey.toggle().disabled && noKey.action('save').disabled)
  const refused = await cli('qwen-local', { connected: false, refused: true, models: [] })
  assert.ok(refused.nodes().some(t => typeof t === 'string' && t.startsWith('Key refused')))
  const old = await cli('opencode-local', { connected: false, outdated: true, models: [] })
  assert.ok(has(old, 'cli-install') && old.nodes().some(t => typeof t === 'string' && t.includes('version 2')) && !old.nodes().includes('opencode auth login'))
  assert.ok((await cli('opencode-local', { connected: false, models: [] })).nodes().includes('opencode auth login'))
  const ready = await cli('hermes-local', { selected: ['m1'], enabled: true })
  assert.ok(!has(ready, 'cli-install') && has(ready, 'cli-tasks') && !ready.action('save').disabled)
  for (const id of ['claude-local', 'agy-local']) assert.ok(!['cli-install', 'cli-key', 'cli-tasks'].some(t => has(ui, t)), id)
}

// The two switches of « Tasks » write what the Workers page writes, and only for a line that is ours.
const tasksOf = async (provider, row) => {
  const posts = [], state = []
  let cursor, effects, tree
  const React = {
    useState (initial) { const i = cursor++; if (!(i in state)) state[i] = initial; return [state[i], v => { state[i] = v }] },
    useEffect (fn) { effects.push(fn) }
  }
  const h = (type, props, ...children) => ({ type, props: props || {}, children })
  const fetch = async (url, opts = {}) => {
    if (opts.method === 'POST') { posts.push([url, JSON.parse(opts.body)]); return { json: async () => ({ ok: true }) } }
    return { json: async () => ({ ok: true, profil: 'web', workers: [{ id: provider.worker, ...row }] }) }
  }
  const CliTasks = new Function('React', 'h', 'fetch', 'm', part('const workerPost =', 'const CliInstall =') + part('const CliTasks =', 'const TasksDrawer =') + 'return CliTasks')(React, h, fetch, key => key)
  const draw = () => { cursor = 0; effects = []; tree = CliTasks({ provider, ro: false }) }
  draw(); effects[0](); await setImmediate(); await setImmediate(); draw()
  const flat = item => Array.isArray(item) ? item.flatMap(flat) : item?.type ? [item, ...flat(item.children)] : [item]
  const toggle = name => flat(tree).find(n => n?.props?.['data-ky-cli-switch'] === name)?.props
  return { posts, toggle, click: async name => { await toggle(name).onClick(); await setImmediate() } }
}
{
  const gemini = { app: 'Gemini CLI', worker: 'gemini' }
  const off = await tasksOf(gemini, { connexion: false })
  assert.equal(off.toggle('task')['aria-checked'], false)
  assert.ok(off.toggle('background').disabled)
  await off.click('task')
  assert.deepEqual(off.posts, [['/kybernos-workers/activate', { worker: 'gemini', profile: 'web' }], ['/kybernos-workers/policy', { worker: 'gemini', expose: true, background: false, profile: 'web' }]])
  const on = await tasksOf(gemini, { connexion: true, ligne: { nous: true, expose: true, arrierePlan: true } })
  assert.ok(on.toggle('task')['aria-checked'] && on.toggle('background')['aria-checked'])
  await on.click('task')
  assert.deepEqual(on.posts, [['/kybernos-workers/policy', { worker: 'gemini', expose: false, background: false, profile: 'web' }]])
  assert.ok((await tasksOf(gemini, { connexion: true, ligne: { nous: false, expose: true } })).toggle('task').disabled, 'a line written by hand is left alone')
  const zcode = await tasksOf({ app: 'ZCode', worker: 'zcode', tasksOnly: true }, { connexion: true })
  assert.equal(zcode.toggle('background'), undefined)
  await zcode.click('task')
  assert.deepEqual(zcode.posts, [['/kybernos/tools/apply', { family: 'zcode', profile: 'web', action: 'disable' }]])
}
console.log('Subscription drawer: CLI cards, selection, refresh, guard, auth guidance, failure, disable and deletion passed')
