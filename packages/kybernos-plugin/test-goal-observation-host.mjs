// Offline source → observer → journal round trip, including a real V2 webhook.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createWorkspaceSources } from './workspace-sources.mjs'
import { createObservationHost, nativeGoalResolver } from './goal-observation-host.mjs'

const root = realpathSync(tmpdir())
const home = mkdtempSync(join(root, 'kb-goals-pilot-'))
let stop
try {
  mkdirSync(join(home, 'storages'))
  const teams = { a: { sessionIds: ['alpha', 'shared'] }, b: { sessionIds: ['beta', 'shared'] } }
  writeFileSync(join(home, 'storages/workspace.json'), JSON.stringify({ tables: { workspaces: teams } }))
  writeFileSync(join(home, '.kyber-workspaces.json'), JSON.stringify({ a: { connectors: ['mail'] } }))
  let time = 1700000000000
  let reads = 0
  let price = 100
  const now = () => time
  const feeds = [
    { id: 'quotes', name: 'Quote', kind: 'web-stream', url: 'https://quote.example/', updatedAt: 'v1' },
    { id: 'market', name: 'Second market', kind: 'webhook', secret: 'b'.repeat(48), updatedAt: 'v2' }
  ]
  const catalog = () => ({ get: id => feeds.find(f => f.id === id), list: () => feeds })
  const read = async () => { reads++; return { ok: true, text: JSON.stringify({ price, ignored: 'untrusted' }) } }
  const loadSources = () => createWorkspaceSources({ home, catalog, read, now })
  let sources = loadSources()
  const link = (ref, wid = 'a') => {
    const inventory = sources.get(wid)
    const { name, revision } = inventory.choices.find(c => c.ref === ref)
    const result = sources.update({ action: 'add', workspaceId: wid, rev: inventory.rev, ref, name, revision })
    const { id } = result.rows.at(-1)
    assert.ok(sources.update({ action: 'edit', workspaceId: wid, rev: result.rev, id, name, enabled: true }).ok)
    return id
  }
  const quote = link('web-stream:quotes')
  const market = link('webhook:market')
  link('app:mail')
  const outside = link('web-stream:quotes', 'b')
  const native = { id: 'goal-1', phase: 'active', objective: 'Detect a move' }
  let active = true
  const agentsSvc = { get: sid => active ? { session: { id: sid } } : null, currentInitiator: () => assert.fail('wrong scope') }
  const goalsSvc = { get: () => native }
  const events = [{ type: 'goal/change', data: { kind: 'goal/change', goal: native } }]
  let closed = 0
  const persistence = { stat: async () => ({ size: 80 }), open: async () => ({ header: {}, read: async () => ({ events }), close: async () => { closed++ } }) }
  const resolve = nativeGoalResolver({ sources, agentsSvc, goalsSvc, persistence })
  assert.equal(await resolve('a', 'beta'), null)
  assert.equal(await resolve('a', 'shared'), null)
  assert.equal((await resolve('a', 'alpha')).id, 'goal-1')
  active = false
  assert.equal((await resolve('a', 'alpha')).id, 'goal-1')
  events.push({ type: 'goal/change', data: { kind: 'goal/change', operation: 'clear' } })
  assert.equal(await resolve('a', 'alpha'), null)
  events.pop()
  assert.equal(closed, 2)
  active = true
  let calls = 0
  const analyze = async ({ goal }) => {
    calls++
    assert.equal(goal.name, 'Trend')
    assert.equal(goal.notes.length, 0)
    return { ok: true, text: 'Trend only' }
  }
  const launch = () => createObservationHost({ home, sources, now, agentsSvc, goalsSvc, persistence, analyze })
  let host = launch()
  stop = host.start()
  const view = () => host.get('a')
  const post = (action, data) => host.update({ workspaceId: 'a', rev: view().rev, action, ...data })
  const byId = id => view().goals.find(g => g.id === id)
  assert.equal(view().sources.length, 2)
  assert.equal(host.get('missing').ok, false)
  assert.equal((await post('create', { name: 'Wrong workspace', sourceIds: [outside] })).ok, false)
  const config = { intervalSec: 60, sourceIds: [quote] }
  const a = (await post('create', { ...config, name: 'Variation', rule: 'variation', threshold: 1, sessionId: 'alpha', goalId: native.id })).goals[0].id
  const b = (await post('create', { ...config, name: 'Trend', rule: 'trend', threshold: 0 })).goals[1].id
  await post('note', { id: a, text: 'Only A' })
  await host.tick()
  assert.equal(reads, 0)
  for (const id of [a, b]) assert.ok((await post('watch', { id })).ok)
  const step = async value => { time += 61000; price = value; await host.tick() }
  await step(100)
  assert.equal(reads, 1, 'one shared transport request')
  await step(102)
  assert.equal(byId(a).history.at(-1).signal.alert, true)
  assert.equal(byId(b).history.at(-1).signal.kind, 'trend')
  assert.equal(byId(b).history.at(-1).signal.alert, false)
  assert.ok((await post('pause', { id: a })).ok)
  await step(105)
  assert.equal(byId(a).history.length, 2)
  assert.equal(byId(b).history.length, 3)
  stop()
  sources = loadSources(); host = launch(); stop = host.start()
  await step(105)
  assert.equal(byId(b).history.length, 3, 'no duplicate on restart')
  assert.equal(byId(a).mode, 'paused')
  await step(108)
  assert.equal(byId(b).history.at(-1).signal.deltaPct, 8)
  assert.equal(byId(a).notes[0].text, 'Only A')
  assert.equal(host.get('b').goals.length, 0)
  assert.equal(calls, 0)
  assert.equal((await post('analyze', { id: b })).ok, false)
  assert.equal(calls, 0)
  assert.equal((await post('analyze', { id: b, confirmed: true, goal: byId(a) })).text, 'Trend only')
  assert.equal(calls, 1)
  assert.ok((await post('watch', { id: a })).ok)
  native.phase = 'complete'
  await step(109)
  assert.equal(byId(a).mode, 'paused')
  assert.equal(byId(a).history.length, 2)
  assert.equal(byId(b).history.length, 5)
  const cfg = { id: b, sourceIds: [quote, market] }
  assert.ok((await post('edit', cfg)).ok)
  assert.equal(byId(b).mode, 'manual')
  assert.equal(await sources.receive({ method: 'POST', headers: { authorization: 'Bearer ' + feeds[1].secret, 'content-type': 'application/json' } }, async () => Buffer.from('{"price":78}')), 202)
  assert.ok((await post('sample', { id: b })).ok)
  assert.equal(byId(b).history.at(-1).sourceId, market)
  assert.equal(byId(b).history.at(-1).signal.kind, 'baseline', 'no cross-market comparison')
  assert.equal(byId(b).history.length, 6)
  assert.doesNotMatch(JSON.stringify(view()), /untrusted|quote\.example|bbbbbbbb/)
  assert.equal((await post('watch', { id: b })).ok, true)
  const file = join(home, 'kybernos', 'workspace-goals.json')
  const broken = JSON.parse(readFileSync(file, 'utf8'))
  const watch = broken.items.a.goals.find(g => g.id === b)
  watch.sessionId = ['invalid']
  writeFileSync(file, JSON.stringify(broken))
  const previous = reads
  await step(120)
  assert.equal(reads, previous, 'a damaged link must not become a standalone watch')
  assert.equal(view().error, 'invalid-store')
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), broken)
  console.log('Offline financial pilot passed: two goals, pause, restart, linked chat completion, webhook, scoped local summary.')
} finally {
  stop?.()
  if (realpathSync(home) === home && dirname(home) === root && home.startsWith(join(root, 'kb-goals-pilot-'))) rmSync(home, { recursive: true })
}
