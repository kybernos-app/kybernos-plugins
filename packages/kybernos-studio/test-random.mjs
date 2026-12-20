import assert from 'node:assert/strict'
import { applyEdits, createProject } from './core/timeline.mjs'

// Deterministic stress test. All times produced here are whole 24 fps frames;
// source windows, links and placement are checked independently of the model.
const frame = 10000
const windowEnd = 480 * frame
const sourceEnd = 100000000
let seed = 0x5eed1234
function pick (items) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return items[Math.floor(seed / 2 ** 32 * items.length)]
}
const frames = Array.from({ length: 480 }, (_, i) => i * frame)
const assets = [{ id: 'src', kind: 'video', duration: sourceEnd }, { id: 'aud', kind: 'audio', duration: sourceEnd }]
let state = createProject({ id: 'p', title: 'Test', assets })
let serial = 0
const fresh = () => `c${++serial}`
const peerOf = c => state.clips.find(other => other.id === c.linkedId)

function checkState () {
  assert.ok(state.clips.length <= 24)
  assert.equal(new Set(state.clips.map(c => c.id)).size, state.clips.length)
  for (const c of state.clips) {
    assert.ok(['v1', 'a1'].includes(c.trackId))
    assert.equal(c.assetId, c.trackId === 'v1' ? 'src' : 'aud')
    for (const t of [c.start, c.offset, c.duration]) assert.ok(Number.isSafeInteger(t) && t >= 0 && t % frame === 0)
    assert.ok(c.duration > 0 && c.start + c.duration <= windowEnd && c.offset + c.duration <= sourceEnd)
    if (c.linkedId !== null) {
      const peer = peerOf(c)
      assert.equal(peer.linkedId, c.id)
      assert.notEqual(peer.trackId, c.trackId)
      assert.equal(peer.start, c.start)
      assert.equal(peer.duration, c.duration)
    }
  }
  for (const t of state.tracks) {
    const lane = state.clips.filter(c => c.trackId === t.id).sort((a, b) => a.start - b.start)
    for (let i = 1; i < lane.length; i++) assert.ok(lane[i - 1].start + lane[i - 1].duration <= lane[i].start)
  }
}

function free (tracks, duration, moving) {
  const occupied = state.clips.filter(c => tracks.includes(c.trackId) && c !== moving && c.id !== moving?.linkedId)
  return pick(frames.filter(t => t !== moving?.start && t + duration <= windowEnd &&
    occupied.every(c => c.start + c.duration <= t || t + duration <= c.start)))
}
function place (trackId, start, duration) {
  return { type: 'clip.place', id: fresh(), trackId, assetId: trackId === 'v1' ? 'src' : 'aud', start, offset: pick(frames), duration }
}
function generate () {
  const n = state.clips.length
  const c = pick(state.clips)
  const choice = pick(['place', 'pair', 'move', 'move', 'split', 'lift', 'unlink'])
  if (!n || (n <= 22 && ['place', 'pair'].includes(choice))) {
    const duration = pick([2, 4, 8, 12]) * frame
    const pair = choice === 'pair'
    const tracks = pair ? ['v1', 'a1'] : [pick(['v1', 'a1'])]
    const start = free(tracks, duration)
    if (start !== undefined) {
      const batch = tracks.map(t => place(t, start, duration))
      if (pair) batch.push({ type: 'clip.link', id: batch[0].id, otherId: batch[1].id })
      return batch
    }
  }
  const peer = peerOf(c)
  if (choice === 'unlink' && peer) return [{ type: 'clip.unlink', id: c.id }]
  if (choice === 'split' && c.duration > frame && n + (peer ? 2 : 1) <= 24) {
    const at = c.start + pick(frames.filter(t => t > 0 && t < c.duration))
    return [{ type: 'clip.split', id: c.id, at, rightId: fresh(), ...(peer ? { peerRightId: fresh() } : {}) }]
  }
  if (choice === 'move') {
    const start = free([c.trackId, peer?.trackId], c.duration, c)
    if (start !== undefined) return [{ type: 'clip.move', id: c.id, start }]
  }
  return [{ type: 'clip.lift', id: c.id }]
}

const counts = new Map()
let refused = 0
for (let i = 0; i < 1000; i++) {
  const commands = generate()
  const before = structuredClone(state)
  const next = applyEdits(state, commands)
  assert.deepEqual(state, before)
  assert.notDeepEqual(next, before)
  assert.deepEqual(applyEdits(before, commands), next)
  for (const { type } of commands) counts.set(type, (counts.get(type) ?? 0) + 1)
  state = next
  checkState()
  if (i % 19 !== 0 || !state.clips.length) continue
  const c = pick(state.clips)
  const saved = structuredClone(state)
  const lock = { type: 'track.lock', id: c.trackId, locked: true }
  const collision = place(c.trackId, c.start, c.duration)
  assert.throws(() => applyEdits(state, [collision]), { code: 'overlap' })
  assert.throws(() => applyEdits(state, [lock, { type: 'clip.lift', id: c.id }]), { code: 'locked' })
  assert.deepEqual(state, saved)
  refused += 2
}
assert.equal(counts.size, 6)
assert.ok(refused > 0)
console.log('Studio stress: 1000 deterministic batches,', refused, 'atomic refusals;', Object.fromEntries(counts))
