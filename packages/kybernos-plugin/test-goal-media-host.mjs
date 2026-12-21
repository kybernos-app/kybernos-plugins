// Exercise the signed route's handler without opening devices, files or models.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createObservationHost } from './goal-observation-host.mjs'
import { sanitizeGoal } from './goal-analysis.mjs'

const tmp = realpathSync(tmpdir())
const home = mkdtempSync(join(tmp, 'goal-media-'))
let phase = 'active', reads = 0, summaries = 0
const options = {
  home, now: () => 12345,
  sources: {
    get: w => ({ ok: w === 'ws' || w === 'other', rows: [] }),
    scope: id => id === 'chat' ? 'ws' : null,
    sample: async () => { reads++; return { ok: false } }
  },
  agentsSvc: { get: id => ({ id }) }, goalsSvc: { get: () => ({ id: 'target', phase }) },
  analyze: async ({ goal }) => { summaries++; return sanitizeGoal(goal) }
}
let host = createObservationHost(options)
let dispose = host.start()
const snapshot = () => host.get('ws')
const act = (action, data = {}) => host.update({ workspaceId: 'ws', rev: snapshot().rev, action, ...data })
const image = { name: 'Light', sourceIds: ['local-images'], rule: 'vision', threshold: 10, sessionId: 'chat', goalId: 'target' }
const audio = { name: 'Level', sourceIds: ['local-audio'], rule: 'sound', threshold: -30 }
try {
  for (const invalid of [{ ...image, threshold: 0 }, { ...image, threshold: 101 }, { ...audio, threshold: -100 }, { ...audio, threshold: 1 }, { ...audio, sourceIds: image.sourceIds }, { ...image, path: 'file' }, { ...image, rule: 'variation' }, { ...image, sourceIds: ['local-screen', 'local-camera'] }, { ...image, workspaceId: 'other' }]) assert.equal((await act('create', invalid)).ok, false)
  const a = (await act('create', image)).goals[0]
  const b = (await act('create', audio)).goals[1]
  for (const [source, rule] of [['mic', 'sound'], ['camera', 'vision'], ['screen', 'vision'], ['video', 'vision']]) {
    const made = await act('create', { name: source, sourceIds: ['local-' + source], rule, threshold: rule === 'vision' ? 12 : -24 })
    assert.equal(made.goals.at(-1).mode, 'manual')
  }
  const reading = { id: a.id, sourceId: a.sourceIds[0], count: 1, value: 10, confirmed: true }
  const prepare = { id: a.id, sourceId: a.sourceIds[0] }
  const rev = snapshot().rev
  assert.equal((await act('prepare-media', prepare)).rev, rev)
  for (const action of ['sample', 'watch']) assert.equal((await act(action, { id: a.id })).ok, false)
  for (const invalid of [{ confirmed: false }, { sourceId: 'local-screen' }, { value: NaN }, { value: -1 }, { value: '10' }, { count: 2 }, { count: 0 }, { raw: 'private' }, { name: 'private' }, { alert: false }, { workspaceId: 'other' }]) assert.equal((await act('media', { ...reading, ...invalid })).ok, false)
  for (const edit of [{ rule: 'change' }, { sourceIds: ['local-camera'] }, { threshold: 0 }]) assert.equal((await act('edit', { id: a.id, ...edit })).ok, false)
  assert.equal(snapshot().rev, rev)
  phase = 'complete'
  assert.equal((await act('prepare-media', prepare)).error, 'goal-inactive')
  assert.equal((await act('media', reading)).error, 'goal-inactive')
  phase = 'active'
  const pair = await Promise.all([act('media', reading), act('media', reading)])
  assert.equal(pair.filter(x => x.ok).length, 1)
  assert.equal(pair.find(x => !x.ok).error, 'changed')
  assert.deepEqual(snapshot().goals[0].history, [{ at: 12345, sourceId: 'local-images', signal: { kind: 'vision', count: 1, value: 10, alert: true } }])
  await act('note', { id: a.id, text: 'Visible only on A' })
  await act('pause', { id: a.id })
  assert.equal((await act('media', reading)).ok, false)
  await host.tick()
  for (const v of [-101, 2, -100, -30.01, -30, 0]) {
    const saved = await act('media', { ...reading, id: b.id, sourceId: 'local-audio', count: 8, value: v })
    assert.equal(saved.ok, v >= -100 && v <= 0)
  }
  dispose(); host = createObservationHost(options); dispose = host.start()
  await host.tick()
  const [first, second] = snapshot().goals
  assert.equal(reads, 0); assert.equal(first.mode, 'paused'); assert.equal(first.history.length, 1)
  assert.deepEqual(second.history.map(h => h.signal.alert), [false, false, true, true])
  assert.equal(second.notes.length, 0); assert.equal(first.notes.length, 1)
  assert.equal((await act('analyze', { id: b.id })).ok, false); assert.equal(summaries, 0)
  const summary = await act('analyze', { id: b.id, confirmed: true })
  assert.equal(summaries, 1); assert.equal(summary.data.stats.alerts, 2); assert.match(summary.data.measure, /dBFS/)
  assert.doesNotMatch(JSON.stringify(summary), /Visible only on A/)
  assert.doesNotMatch(readFileSync(join(home, 'kybernos/workspace-goals.json'), 'utf8'), /private/)
  assert.equal((await act('manual', { id: a.id })).ok, true)
  assert.equal((await act('edit', { id: a.id, ...image, threshold: 20 })).ok, true)
  assert.equal((await act('media', reading)).ok, true)
  assert.deepEqual(snapshot().goals[0].history.map(h => h.signal.alert), [true, false])
  console.log('Media host: six input types, manual-only, scope, revision, thresholds, pause, restart and summary passed')
} finally {
  dispose()
  assert.equal(dirname(realpathSync(home)), tmp); assert.ok(home.startsWith(join(tmp, 'goal-media-')))
  rmSync(home, { recursive: true, force: true })
}
