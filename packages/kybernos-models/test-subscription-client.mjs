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
  `const LogoTile = 'logo', PvDrawer = 'drawer'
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
console.log('Subscription drawer: selection, refresh, guard, auth guidance, failure, disable and deletion passed')
