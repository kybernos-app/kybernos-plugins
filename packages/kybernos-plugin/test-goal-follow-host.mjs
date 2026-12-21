import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createObservationHost } from './goal-observation-host.mjs'

const tmp = realpathSync(tmpdir()), home = mkdtempSync(join(tmp, 'goal-follow-'))
let phase = 'active'
const options = {
  home, sources: { get: w => ({ ok: w === 'ws' || w === 'other', rows: [] }), scope: () => 'ws', sample: () => assert.fail('Unexpected read') },
  agentsSvc: { get: id => ({ id }) }, goalsSvc: { get: () => ({ id: 'target', phase }) },
  analyze: () => assert.fail('Unexpected inference')
}
let host = createObservationHost(options), dispose = host.start()
const state = () => host.get('ws')
const send = (action, data) => host.update({ workspaceId: 'ws', rev: state().rev, action, ...data })
const stored = () => readFileSync(join(home, 'kybernos/workspace-goals.json'), 'utf8')
try {
  const add = name => send('create', { name, sourceIds: ['local-' + name], rule: 'vision', threshold: 25, sessionId: 'chat', goalId: 'target' })
  const a = (await add('camera')).goals[0], b = (await add('video')).goals[1]
  const scope = { id: a.id, rev: state().rev, sourceId: 'local-camera' }
  const data = { ...scope, confirmed: true, seconds: 15, policy: 'sustained', readings: [0, 40, 20].map(value => ({ value, count: 10 })) }
  const before = stored()
  assert.deepEqual(await send('check-follow', scope), { ok: true })
  assert.equal((await send('check-follow', data)).ok, false)
  assert.deepEqual(await send('review-follow', data), { ok: true, decision: { value: 40, windows: 3, count: 10, hits: 1, streak: 1, match: false, suggestion: 'continue' } })
  assert.equal((await send('review-follow', { ...data, text: 'not approved', keepText: true })).ok, false)
  for (const change of [{ seconds: 60 }, { rev: 0 }, { confirmed: 'yes' }, { readings: data.readings.slice(0, 2) }, { policy: 'send' }, { alert: true }, { value: 2 }, { workspaceId: 'other' }, { id: b.id, sourceId: 'local-video' }, { sourceId: 'local-screen' }, { sample: 'raw' }, { text: 'not approved' }, { keepText: true, text: ' ' }]) {
    assert.equal((await send('save-follow', { ...data, ...change })).ok, false)
  }
  phase = 'complete'
  for (const action of ['check-follow', 'review-follow', 'save-follow']) assert.equal((await send(action, action === 'check-follow' ? scope : data)).error, 'goal-inactive')
  phase = 'active'
  assert.equal(stored(), before)
  const pair = await Promise.all([send('save-follow', data), send('save-follow', data)])
  assert.equal(pair.filter(r => r.ok).length, 1)
  assert.equal((await send('check-follow', scope)).error, 'changed')
  const next = { ...data, rev: state().rev, policy: 'recovery', keepText: true, text: 'Review approved' }
  assert.ok((await send('save-follow', next)).ok)
  assert.ok((await send('edit', { id: a.id, threshold: 60 })).ok)
  assert.ok((await send('pause', { id: a.id })).ok)
  assert.equal((await send('check-follow', { ...scope, rev: state().rev })).error, 'manual-mode-required')
  dispose(); host = createObservationHost(options); dispose = host.start()
  const [first, second] = state().goals
  assert.equal(first.notes.length, 1); assert.equal(first.notes[0].text, next.text)
  assert.equal(second.history.length, 0); assert.equal(second.notes.length, 0)
  assert.deepEqual(first.history.map(h => h.signal.alert), [false, true])
  assert.deepEqual(first.history[1].signal.follow, { policy: 'recovery', seconds: 15, hits: 1, streak: 1, threshold: 25 })
  assert.doesNotMatch(stored(), /readings|sample|not approved|suggestion/)
  console.log('Timed checks: scoped review, no preview writes, exact windows, atomic save, pause and restart passed')
} finally {
  dispose()
  assert.equal(dirname(realpathSync(home)), tmp); assert.ok(home.startsWith(join(tmp, 'goal-follow-')))
  rmSync(home, { recursive: true, force: true })
}
