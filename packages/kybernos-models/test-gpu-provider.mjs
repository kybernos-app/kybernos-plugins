// Exercise the real drawer handlers with a local, deterministic cloud adapter.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('const gpuRequest ='), source.indexOf('/** Read the full models.dev catalogue'))
let state = [], cursor, requests = [], refreshes = 0, reject = false
const React = {
  Fragment: 'fragment', useEffect () {},
  useState (initial) {
    const i = cursor++
    if (i >= state.length) state.push(initial)
    return [state[i], (next) => { state[i] = next }]
  },
  useRef (initial) { return React.useState({ current: initial })[0] },
}
const record = { ok: true, connected: true, enabled: true, configured: false, scope: 'workspace', selected: ['alpha'], models: ['alpha', 'beta'].map((id) => ({ id, name: id, contextWindow: 8192 })) }
const window = { fetch: async (url, opts) => {
  assert.equal(url, '/kybernos-cloud/gpu/provider')
  requests.push(opts.method)
  if (reject) return { ok: false, json: async () => ({ ok: false }) }
  if (opts.method === 'POST') {
    const body = JSON.parse(opts.body)
    assert.deepEqual(Object.keys(body).sort(), ['enabled', 'scope', 'selected'])
    Object.assign(record, body, { configured: true })
  }
  return { ok: true, json: async () => structuredClone(record) }
} }
const component = runInNewContext(code + '\nGpuProvider', {
  window, React, AbortController, PvDrawer: 'drawer', CardSwitch: 'switch', kbPvCardOpen: (open) => open, kbFetchSize: String, kbMRefresh: () => { refreshes++ },
  m: (key) => key, h: (tag, props, ...children) => ({ tag, ...props, children: [props?.footer, ...children].flat() }),
})
const visit = (node) => !node?.tag ? [] : [node, ...node.children.flatMap(visit)]
const render = (ro = false) => { cursor = 0; return visit(component({ ro })) }
const get = (key, ro) => render(ro).find((el) => el['data-kbm'] === key)
const press = async (key) => { const el = get(key); assert.ok(el && !el.disabled, key); await el.onClick(); await new Promise((resolve) => setImmediate(resolve)) }
await press('gpu-card')
assert.deepEqual(requests, [])
await press('kb.gpu.connect')
assert.equal(get('kb.pv.apply', true).disabled, true)
render().find((el) => el.key === 'api').onClick()
assert.ok(!render().some((el) => el.tag === 'input'))
assert.equal(get('kb.pv.apply').disabled, true)
render().find((el) => el.key === 'account').onClick()
await press('kb.sh.m.none')
assert.equal(get('kb.pv.apply').disabled, true)
render().find((el) => el.type === 'search').onChange({ target: { value: 'beta' } })
await press('kb.sh.m.all')
await press('kb.fetch.refresh')
await press('kb.pv.apply')
assert.deepEqual(record.selected, ['beta'])
assert.equal(refreshes, 1)
await press('gpu-card')
assert.ok(get('kb.pv.apply'))
await press('kb.sh.m.all')
await press('kb.pv.cancel')
assert.deepEqual(record.selected, ['beta'])
await press('gpu-card')
reject = true
await press('kb.pv.apply')
assert.ok(render().some((el) => el.role === 'alert'))
assert.equal(refreshes, 1)
console.log('GPU provider: account, key unavailable, read-only, refresh, apply, cancel, error and reopen OK')
