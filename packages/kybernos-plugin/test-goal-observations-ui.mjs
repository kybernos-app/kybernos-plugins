// Exercise the real component tree: valid JS can still return only a form footer.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const code = ['14d-goal-observations.js', '14g-goal-media-review.js'].map(file => readFileSync(new URL('../../sources/kybernos-plugin-client/' + file, import.meta.url), 'utf8')).join('\n')
const slots = [], calls = [], effects = []
let cursor = 0
const React = {
  useState (init) {
    const i = cursor++
    if (!(i in slots)) slots[i] = init
    return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v }]
  },
  useRef (current) { return slots[cursor++] ??= { current } },
  useCallback (fn) { return fn },
  useEffect (fn) { if (!slots[cursor]) effects.push(fn); slots[cursor++] = true }
}
const fixture = { ok: true, rev: 1, sources: [{ id: 's', name: 'Market', kind: 'webhook', enabled: true, available: true }], goals: [] }
const events = new EventTarget()
events.location = { hostname: 'localhost' }
let captured = 0, mediaGoal
const component = runInNewContext(code + '\nKbGoalObservations', {
  document: events, window: events,
  kbGoalReadMedia: async ({ input }) => {
    assert.equal(input, 'mic'); captured++
    return { value: -12, count: 15, privateData: 'never uploaded' }
  },
  React, AbortController, Icon: () => null, KbWsInfo: () => null, kbe: en => en, kbLangResolve: () => 'en', kbApiBase: () => '/kybernos',
  h: (tag, props, ...children) => ({ tag, props, children: children.flat() }),
  fetch: async (url, opts) => {
    if (!opts.body) return { json: async () => fixture }
    const body = JSON.parse(opts.body)
    calls.push(body)
    assert.equal(body.workspaceId, 'w')
    if (body.action === 'analyze') return { json: async () => ({ ok: true, text: 'Local summary' }) }
    if (body.rule === 'sound') mediaGoal = { ...body, id: 'b', mode: 'manual', history: [], notes: [] }
    if (mediaGoal) return { json: async () => ({ ...fixture, canFollow: true, localAI: true, rev: body.action === 'media' ? 4 : 3, goals: [mediaGoal] }) }
    assert.equal(body.action, 'create')
    return { json: async () => ({ ...fixture, rev: 2, goals: [{ ...body, id: 'a', mode: 'manual', history: [{ at: 1000, sourceId: 's', signal: { kind: 'trend', value: 105, deltaPct: 5, alert: false } }], lastAt: 1000, notes: [] }] }) }
  }
})
const nodes = new Map()
function render () {
  cursor = 0; nodes.clear()
  function visit (node) {
    if (!node?.children) return
    if (typeof node.tag === 'function') { visit(node.tag(node.props)); return }
    if (node.props?.['data-kb']) nodes.set(node.props['data-kb'], node)
    node.children.forEach(visit)
  }
  visit(component({ ws: { workspaceId: 'w' }, goals: [] }))
  for (const effect of effects.splice(0)) effect()
}
function get (key) {
  const node = nodes.get('goalobs-' + key)
  assert.ok(node, 'Missing ' + key)
  return node.props
}
render(); await new Promise(resolve => setImmediate(resolve)); render()
get('new').onClick(); render()
assert.equal(nodes.get('goalobs-form')?.tag, 'form')
get('name').onChange({ target: { value: 'Shared feed' } }); get('rule').onChange({ target: { value: 'trend' } })
get('source').onChange({ target: { checked: true } }); render()
assert.equal(get('threshold').value, '')
await get('form').onSubmit({ preventDefault () {} }); render()
assert.equal(calls[0].threshold, 0); assert.deepEqual(calls[0].sourceIds, ['s'])
assert.equal(get('item')['data-mode'], 'manual'); assert.equal(get('history-row')['data-alert'], 'false')
get('analyze').onClick(); render(); get('analyze-cancel').onClick(); render()
assert.equal(calls.length, 1)
get('analyze').onClick(); render(); await get('analyze-confirm').onClick(); render()
assert.equal(calls[1].confirmed, true); assert.equal(calls[1].id, 'a'); get('analyze-text')
get('edit').onClick(); render(); assert.equal(get('name').value, 'Shared feed'); get('cancel').onClick(); render()
assert.ok(!nodes.has('goalobs-form'))
console.log('Observation UI: form, manual default, threshold-free trend, history, consent and edit passed')
get('new').onClick(); render()
get('input').onChange({ target: { value: 'local-mic' } }); render()
assert.equal(get('threshold').value, '-30'); assert.ok(!nodes.has('goalobs-interval'))
get('name').onChange({ target: { value: 'Short check' } }); render()
await get('form').onSubmit({ preventDefault () {} }); render()
assert.deepEqual(calls.at(-1).sourceIds, ['local-mic']); assert.ok(!nodes.has('goalobs-watch'))
await get('sample').onClick(); render()
assert.equal(calls.at(-1).action, 'prepare-media'); assert.equal(captured, 0)
assert.equal(get('follow').disabled, false)
get('opt-in').onChange({ target: { checked: true } }); render()
assert.equal(get('follow').disabled, true); get('follow-hint')
get('follow').onClick(); render(); get('measure'); assert.equal(captured, 0)
get('opt-in').onChange({ target: { checked: false } }); render()
assert.equal(get('follow').disabled, false)
await get('measure').onClick(); render()
assert.equal(captured, 1); get('preview'); assert.equal(calls.at(-1).action, 'prepare-media')
assert.equal(get('follow').disabled, true); get('follow-hint')
get('follow').onClick(); render(); get('preview'); assert.equal(captured, 1)
await get('keep').onClick(); render()
assert.deepEqual(calls.at(-1), { workspaceId: 'w', action: 'media', id: 'b', sourceId: 'local-mic', value: -12, count: 15, confirmed: true, rev: 3 })
assert.ok(!nodes.has('goalobs-review'))
console.log('Media UI: explicit capture and separate aggregate-only confirmation passed')
