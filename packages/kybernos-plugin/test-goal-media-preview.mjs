import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createObservationHost } from './goal-observation-host.mjs'

const tmp = realpathSync(tmpdir()), home = mkdtempSync(join(tmp, 'goal-preview-'))
const calls = []
let phase = 'active', available = true, wait
const fake = kind => ({ available: () => available, run: async input => {
  calls.push({ kind, ...input })
  if (wait) await wait()
  return { ok: true, text: '  Test\u0000draft  ', private: 'do not echo' }
} })
const options = {
  home, sources: { get: w => ({ ok: ['ws', 'other'].includes(w), rows: [] }), scope: () => 'ws', sample: () => assert.fail('Unexpected feed access') },
  agentsSvc: { get: id => ({ id }) }, goalsSvc: { get: () => ({ id: 'target', phase }) },
  mediaEngines: { sound: fake('sound'), vision: fake('vision') }
}
let host = createObservationHost(options), dispose = host.start()
const state = () => host.get('ws')
const update = data => host.update({ workspaceId: 'ws', rev: state().rev, ...data })
const stored = () => readFileSync(join(home, 'kybernos/workspace-goals.json'), 'utf8')
try {
  const a = (await update({ action: 'create', name: 'Audio', sourceIds: ['local-mic'], rule: 'sound', threshold: -22, sessionId: 'chat', goalId: 'target' })).goals[0]
  const b = (await update({ action: 'create', name: 'Scene', sourceIds: ['local-images'], rule: 'vision', threshold: 10 })).goals[1]
  const scoped = { workspaceId: 'ws', rev: state().rev, id: a.id, sourceId: 'local-mic', confirmed: true }
  const base = { ...scoped, action: 'preview-media', lang: 'fr', sample: { pcm: 'AQIDBA==' } }
  // Header-only test double. No decoder or installed model is used.
  const jpeg = Buffer.from('ffd8ffc0000b080100020001011100ffda0002ffd9', 'hex').toString('base64')
  const scene = { ...base, id: b.id, sourceId: 'local-images', sample: { frames: [jpeg, jpeg] } }
  const before = stored()
  for (const change of [{ rev: 0 }, { confirmed: 1 }, { id: b.id }, { workspaceId: 'other' }, { action: 'media' }, { path: '/test' }, { sample: scene.sample }, { sample: { pcm: 'AA==' } }, { sample: { pcm: 'bad!' } }, { sample: { pcm: 'AAAB', url: 'outside' } }, { sample: { pcm: Buffer.alloc(160002).toString('base64') } }]) {
    assert.equal((await host.preview({ ...base, ...change })).ok, false)
  }
  for (const frames of [[jpeg], ['not images', jpeg], [jpeg, jpeg, jpeg], [jpeg, 'x'.repeat(220001)]]) assert.equal((await host.preview({ ...scene, sample: { frames } })).ok, false)
  assert.equal((await host.update(base)).ok, false)
  phase = 'complete'; assert.equal((await host.preview(base)).error, 'goal-inactive'); phase = 'active'
  available = false; assert.equal((await host.preview(scene)).error, 'model-unavailable'); available = true
  assert.equal(calls.length, 0)
  for (const body of [base, scene]) assert.deepEqual(await host.preview(body), { ok: true, text: 'Test draft' })
  assert.deepEqual(calls.map(c => c.kind), ['sound', 'vision']); assert.deepEqual(calls[0].pcm, Buffer.from([1, 2, 3, 4]))
  assert.deepEqual(calls[1].frames, [jpeg, jpeg]); assert.equal(stored(), before)
  wait = async () => { phase = 'paused' }
  assert.equal((await host.preview(base)).ok, false); phase = 'active'
  const ctl = new AbortController()
  wait = async () => { ctl.abort() }
  assert.equal((await host.preview(base, ctl.signal)).ok, false); assert.ok(calls.at(-1).signal.aborted)
  wait = async () => { throw Error('private data') }
  assert.deepEqual(await host.preview(scene), { ok: false, error: 'analysis-unavailable' })
  const save = { ...scoped, action: 'media-note', value: -12, count: 15, keepText: true, text: 'Reviewed text' }
  for (const change of [{ confirmed: false }, { keepText: undefined }, { text: '' }, { text: 'a'.repeat(1001) }, { sample: base.sample }, { action: 'media' }]) assert.equal((await host.update({ ...save, ...change })).ok, false)
  assert.equal(stored(), before)
  wait = async () => {
    assert.equal((await host.preview(scene)).error, 'busy')
    assert.equal((await host.update(save)).ok, true)
  }
  assert.equal((await host.preview(base)).error, 'changed')
  assert.equal((await host.update(save)).ok, false)
  dispose(); host = createObservationHost(options); dispose = host.start()
  const [first, second] = state().goals
  assert.equal(first.notes[0].text, save.text); assert.equal(first.notes.length, 1)
  assert.equal(first.history.length, 1); assert.equal(first.notes[0].at, first.history[0].at)
  assert.equal(second.notes.length, 0); assert.equal(second.history.length, 0)
  assert.doesNotMatch(stored(), /AQIDBA|draft|do not echo|frames/)
  console.log('Goal preview: strict consent, bounded input, no write, race guards and scoped atomic save passed')
} finally {
  dispose()
  assert.equal(dirname(realpathSync(home)), tmp); assert.ok(home.startsWith(join(tmp, 'goal-preview-')))
  rmSync(home, { recursive: true, force: true })
}
