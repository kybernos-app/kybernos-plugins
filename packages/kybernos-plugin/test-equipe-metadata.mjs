import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../../sources/kybernos-plugin-client/26-chat-header-tools.js', import.meta.url), 'utf8')
const block = /\/\/ <equipe-tree:begin>[^\n]*\n([\s\S]*?)\/\/ <equipe-tree:end>/.exec(source)
assert.ok(block, 'the pure tree block is present')
const build = new Function(block[1] + '\nreturn kbEquipeModel')()
const pv = (projectionValues) => ({ projectionValues })
const now = 1000000
const child = { id: 'child', mode: 'continuable', createdAt: 1 }
const route = { provider: 'actual', model: 'used' }
const store = {
  root: pv({ subagentCatalog: [{ id: 'parent' }] }),
  parent: pv({ subagentCatalog: [child], modelSelection: { lastUsed: null, next: route } }),
}
const row = (subagentTiming, at = now) => {
  store.child = pv({ subagentTiming, modelSelection: { lastUsed: route, next: { provider: 'future', model: 'pending' } } })
  const parent = build(store, 'root', (k) => k, at).items[0]
  assert.equal(parent.model, '', 'do not borrow a pending or child model')
  assert.equal(parent.provider, '')
  return parent.children[0]
}
const closed = { lastTurnCompleted: true, lastTurnEndedAt: now - 1000, settledMs: 12000 }
const done = row(closed)
assert.equal(done.model, route.model)
assert.equal(done.provider, route.provider)
assert.equal(done.elapsedMs, 12000)
assert.equal(row(closed, now + 60000).elapsedMs, 12000, 'finished time remains frozen')
assert.equal(row({ settledMs: 12000, active: { since: now - 3000 } }).elapsedMs, 15000, 'resume excludes idle gaps')
assert.equal(row({ ...closed, lastTurnCompleted: false, settledMs: 0 }).elapsedMs, 0)
for (const settledMs of [undefined, -1, Infinity, '1500']) assert.equal(row({ ...closed, settledMs }).elapsedMs, null)
assert.equal(row({ settledMs: 0 }).elapsedMs, null, 'no turn yet')
assert.equal(row({ running: true, settledMs: 12000 }).elapsedMs, null, 'no start known on resume')
child.mode = 'external'
assert.equal(row(closed).elapsedMs, null)
console.log('Subagent metadata: own route and cumulative working time verified')

const catalog = [{ id: 'a', label: '[audit] Lead' }, { id: 'b', name: 'audit-independent' }]
for (const entries of [catalog, [...catalog].reverse()]) {
  const groups = build({ root: pv({ subagentCatalog: entries }) }, 'root', k => k, now).items
  assert.equal(new Set(groups.map(g => g.key)).size, 2)
  assert.deepEqual(groups.find(g => g.labelled).agents.map(a => a.id), ['a'])
}
