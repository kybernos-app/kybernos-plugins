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
  mkdirSync(join(home, 'wa'))
  mkdirSync(join(home, 'wb'))
  const teams = { a: { path: join(home, 'wa'), sessionIds: ['alpha', 'shared'] }, b: { path: join(home, 'wb'), sessionIds: ['beta', 'shared'] } }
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

  // ── scoped nativeGoalResolver persistence contract (legacy {size} and RC1 {sizeBytes, revision}) ──
  {
    const goal = { id: 'goal-stat', phase: 'active', objective: 'Stat contract' }
    const MAX_BYTES = 32 * 1024 * 1024
    const makeResolver = ({ stats, scope = () => 'a', onOpen, onRead }) => {
      let statCalls = 0
      let opens = 0
      let reads = 0
      let closes = 0
      const persistence = {
        stat: async () => {
          const i = statCalls++
          const entry = stats[Math.min(i, stats.length - 1)]
          return typeof entry === 'function' ? entry(i) : entry
        },
        open: async () => {
          opens++
          if (onOpen) await onOpen()
          return {
            header: {},
            read: async () => {
              reads++
              if (onRead) await onRead()
              return { events: [{ type: 'goal/change', data: { kind: 'goal/change', goal } }] }
            },
            close: async () => { closes++ },
          }
        },
      }
      const resolve = nativeGoalResolver({
        sources: { scope: () => scope() },
        agentsSvc: { get: () => null },
        goalsSvc: { get: () => goal },
        persistence,
      })
      return { resolve, counts: () => ({ statCalls, opens, reads, closes }) }
    }
    const accepted = async (stats, label) => {
      const r = makeResolver({ stats })
      const out = await r.resolve('a', 'sid-stat')
      assert.equal(out?.id, goal.id, label)
      assert.deepEqual(r.counts(), { statCalls: 2, opens: 1, reads: 1, closes: 1 }, label + ': complete read')
    }
    const refused = async (stats, label, { scope, onOpen, onRead, expected } = {}) => {
      const r = makeResolver({ stats, scope, onOpen, onRead })
      assert.equal(await r.resolve('a', 'sid-stat'), null, label)
      assert.deepEqual(r.counts(), expected ?? { statCalls: 2, opens: 1, reads: 1, closes: 1 }, label + ': handle lifecycle')
    }

    // Both stat shapes are accepted when the snapshot stays the same.
    await accepted([{ size: 80 }, { size: 80 }], 'legacy {size}')
    await accepted([{ sizeBytes: 80, revision: 'r1' }, { sizeBytes: 80, revision: 'r1' }], 'RC1 {sizeBytes, revision}')
    await accepted([{ sizeBytes: 80, revision: 1 }, { sizeBytes: 80, revision: 1 }], 'RC1 numeric revision')
    await accepted([{ size: 80, sizeBytes: 80, revision: 'r1' }, { sizeBytes: 80, size: 80, revision: 'r1' }], 'equal size and sizeBytes')
    await accepted([{ sizeBytes: MAX_BYTES, revision: 'max' }, { sizeBytes: MAX_BYTES, revision: 'max' }], 'largest accepted size')

    // Drift: size or opaque revision changing over the awaited read refuses the snapshot.
    await refused([{ sizeBytes: 80, revision: 'r1' }, { sizeBytes: 80, revision: 'r2' }], 'same-size RC1 revision drift')
    await refused([{ sizeBytes: 80, revision: 1 }, { sizeBytes: 80, revision: 2 }], 'same-size numeric revision drift')
    await refused([{ sizeBytes: 80, revision: 'r1' }, { sizeBytes: 81, revision: 'r1' }], 'size drift with equal revision')
    await refused([{ size: 80 }, { size: 81 }], 'legacy size drift')
    await refused([{ size: 80 }, { sizeBytes: 80, revision: 'r1' }], 'legacy shape turning into RC1 cannot prove sameness')

    // Unsafe or malformed stats fail closed before any handle is opened.
    const unsafe = [
      null, undefined, {}, [], { size: 0 }, { size: -1 }, { size: 1.5 }, { size: NaN }, { size: Infinity },
      { size: '80' }, { size: 2 ** 53 }, { size: MAX_BYTES + 1 },
      { sizeBytes: 0, revision: 'r1' }, { sizeBytes: -1, revision: 'r1' }, { sizeBytes: 1.5, revision: 'r1' },
      { sizeBytes: NaN, revision: 'r1' }, { sizeBytes: Infinity, revision: 'r1' }, { sizeBytes: '80', revision: 'r1' },
      { sizeBytes: 2 ** 53, revision: 'r1' }, { sizeBytes: MAX_BYTES + 1, revision: 'r1' },
      { sizeBytes: 80 }, { sizeBytes: 80, revision: '' }, { sizeBytes: 80, revision: null },
      { sizeBytes: 80, revision: {} }, { sizeBytes: 80, revision: -1 }, { sizeBytes: 80, revision: 1.5 },
      { sizeBytes: 80, size: 81, revision: 'r1' },
    ]
    for (const bad of unsafe) {
      await refused([bad, { sizeBytes: 80, revision: 'r1' }], 'unsafe stat before read: ' + String(JSON.stringify(bad)), {
        expected: { statCalls: 1, opens: 0, reads: 0, closes: 0 },
      })
    }
    // An unsafe post-read stat refuses the already read snapshot (handle closed).
    for (const bad of [null, { sizeBytes: 0, revision: 'r1' }, { sizeBytes: MAX_BYTES + 1, revision: 'r1' }, { sizeBytes: 80 }]) {
      await refused([{ sizeBytes: 80, revision: 'r1' }, bad], 'unsafe stat after read: ' + String(JSON.stringify(bad)))
    }

    // Membership lost during any await refuses the snapshot; a handle already opened is closed.
    {
      let current = 'a'
      const r = makeResolver({
        stats: [() => { current = null; return { sizeBytes: 80, revision: 'r1' } }, { sizeBytes: 80, revision: 'r1' }],
        scope: () => current,
      })
      assert.equal(await r.resolve('a', 'sid-stat'), null, 'membership lost during initial stat')
      assert.deepEqual(r.counts(), { statCalls: 1, opens: 0, reads: 0, closes: 0 })
    }
    {
      let current = 'a'
      const r = makeResolver({
        stats: [{ sizeBytes: 80, revision: 'r1' }, { sizeBytes: 80, revision: 'r1' }],
        scope: () => current,
        onOpen: () => { current = null },
      })
      assert.equal(await r.resolve('a', 'sid-stat'), null, 'membership lost during open')
      assert.deepEqual(r.counts(), { statCalls: 1, opens: 1, reads: 1, closes: 1 })
    }
    {
      let current = 'a'
      const r = makeResolver({
        stats: [{ sizeBytes: 80, revision: 'r1' }, { sizeBytes: 80, revision: 'r1' }],
        scope: () => current,
        onRead: () => { current = 'b' },
      })
      assert.equal(await r.resolve('a', 'sid-stat'), null, 'membership moved during read')
      assert.deepEqual(r.counts(), { statCalls: 1, opens: 1, reads: 1, closes: 1 })
    }
    {
      let current = 'a'
      const r = makeResolver({
        stats: [{ sizeBytes: 80, revision: 'r1' }, () => { current = null; return { sizeBytes: 80, revision: 'r1' } }],
        scope: () => current,
      })
      assert.equal(await r.resolve('a', 'sid-stat'), null, 'membership lost while awaiting the confirming stat')
      assert.deepEqual(r.counts(), { statCalls: 2, opens: 1, reads: 1, closes: 1 })
    }
    console.log('nativeGoalResolver stat contract passed: legacy and RC1 stats, unsafe sizes, same-size revision drift, lost membership.')
  }
  console.log('Offline financial pilot passed: two goals, pause, restart, linked chat completion, webhook, scoped local summary.')
} finally {
  stop?.()
  if (realpathSync(home) === home && dirname(home) === root && home.startsWith(join(root, 'kb-goals-pilot-'))) rmSync(home, { recursive: true })
}
