import assert from 'node:assert/strict'
import { playbackPlan } from './core/plan.mjs'
import { frameTicks, sampleAt, TICKS, validateProject } from './core/model.mjs'
import { createProject, applyEdits, previewEdits, proposalTypes } from './core/timeline.mjs'

const fps = { num: 30000, den: 1001 }
const f = frameTicks(fps)
assert.equal(f, 8008)
assert.equal(frameTicks({ num: 24000, den: 1001 }), 10010)
assert.equal(frameTicks({ num: 60000, den: 1001 }), 4004)
assert.throws(() => frameTicks({ num: 0, den: 1 }), { code: 'unsupported_rate' })
let samples = 0
for (let i = 0; i < 30000; i++) samples += sampleAt((i + 1) * f) - sampleAt(i * f)
assert.equal(samples, 48000 * 1001)

const empty = createProject({ id: 'p', title: 'Untitled', fps, assets: [
  { id: 'v', kind: 'video', duration: TICKS * 60 }, { id: 'a', kind: 'audio', duration: TICKS * 60 },
  { id: 'i', kind: 'image', duration: TICKS * 60 }
] })
const cmd = (type, id, fields) => ({ type, id, ...fields })
const place = (id, assetId, trackId, start = 0) => cmd('clip.place', id, { assetId, trackId, start, offset: f, duration: f * 20 })
const linked = [place('x', 'v', 'v1'), place('y', 'a', 'a1'), cmd('clip.link', 'x', { otherId: 'y' })]
for (let i = 1; i <= 100; i++) {
  const start = f * i
  const clip = { ...place('a', 'a', 'a1', start), offset: 0 }
  const parts = applyEdits(empty, [clip, cmd('clip.split', 'a', { at: start + f, rightId: 'b' })])
  const [left, right] = playbackPlan(parts).audio
  assert.equal(left.sourceSample + left.endSample - left.startSample, right.sourceSample)
  assert.equal(left.endSample, right.startSample)
}
const p = applyEdits(empty, linked)
assert.deepEqual(p, previewEdits(empty, linked))
assert.equal(empty.clips.length, 0)
assert.equal(p.clips[0].linkedId, 'y')
const reject = (state, code, ...commands) => {
  const before = structuredClone(state)
  assert.throws(() => applyEdits(state, commands), { code })
  assert.deepEqual(state, before)
}
const gain = cmd('track.gain', 'a1', { gain: 0.75 })
const lock = cmd('track.lock', 'a1', { locked: true })
const move = cmd('clip.move', 'x', { start: 5 * f })
const split = cmd('clip.split', 'y', { at: 10 * f, rightId: 'r', peerRightId: 's' })
const fade = cmd('clip.fade', 'y', { fadeIn: 100, fadeOut: 200 })
const trim = cmd('clip.trim', 'x', { start: f, duration: 18 * f })
const lift = cmd('clip.lift', 'x')
const muted = cmd('track.mute', 'a1', { muted: true })
const unlink = cmd('clip.unlink', 'y')
const level = cmd('clip.gain', 'y', { gain: 0.5 })
const changed = previewEdits(p, [gain, muted, level, fade, trim, split])
assert.equal(changed.tracks[1].gain, 0.75)
assert.equal(changed.tracks[1].muted, true)
const plan = playbackPlan(changed)
assert.equal(plan.duration, 19 * f)
assert.equal(plan.picture[0].start, f)
assert.equal(plan.audio[0].endSample, plan.audio[1].startSample)
assert.equal(plan.audio[0].gain, 0)
assert.equal(plan.audio[1].fadeOutStart, sampleAt(19 * f - 200))
assert.equal(playbackPlan(applyEdits(p, [gain, level])).audio[0].gain, 0.375)
assert.deepEqual(playbackPlan(empty).picture, [])
assert.deepEqual(changed.clips.map(c => [c.id, c.start / f, c.offset / f, c.duration / f, c.linkedId, c.fadeIn, c.fadeOut, c.gain]), [
  ['x', 1, 2, 9, 'y', 0, 0, 1], ['y', 1, 2, 9, 'x', 100, 0, 0.5],
  ['r', 10, 11, 9, 's', 0, 200, 0.5], ['s', 10, 11, 9, 'r', 0, 0, 1]
])
assert.deepEqual(previewEdits(p, [move]).clips.map(c => c.start), [5 * f, 5 * f])
assert.deepEqual(previewEdits(p, [lift]), empty)
assert.deepEqual(previewEdits(p, [unlink, lift]).clips.map(c => c.linkedId), [null])
assert.deepEqual(new Set(proposalTypes), new Set([...linked, gain, muted, level, fade, trim, split, move, lift, unlink].map(c => c.type)))
const add = cmd('track.addAudio', 'more')
const remove = cmd('track.removeEmpty', 'more')
assert.deepEqual(applyEdits(p, [add, remove]), p)
assert.equal(applyEdits(p, [add, place('extra', 'a', 'more'), place('photo', 'i', 'v1', 20 * f)]).clips.length, 4)
for (const c of [lock, add, remove, cmd('project.rename', 'p', { title: 'Other' }), cmd('history.undo', 'p'), cmd('proposal.accept', 'p')]) {
  assert.throws(() => previewEdits(p, [move, c]), { code: 'unsupported_command' })
}
reject(p, 'track_in_use', add, place('extra', 'a', 'more'), remove)
reject(p, 'invalid_fields', { ...move, approve: true })
reject(p, 'locked', lock, move)
reject(p, 'locked', lock, lift)
reject(p, 'overlap', place('next', 'a', 'a1', 20 * f), move)
reject(p, 'cut_in_fade', { ...fade, fadeIn: 11 * f }, split)
reject(p, 'invalid_split_ids', cmd('clip.split', 'x', { at: 2 * f, rightId: 'z' }))
reject(p, 'duplicate_id', { ...split, peerRightId: 'r' })
reject(p, 'off_frame', { ...move, start: 1 })
reject(p, 'source_bounds', { ...trim, duration: 60 * TICKS })
reject(p, 'invalid_fade', { ...fade, fadeOut: 20 * f })
reject(p, 'invalid_gain', { ...level, gain: NaN })
reject(p, 'not_audio', { ...muted, id: 'v1' })
reject(p, 'wrong_track', place('bad', 'v', 'a1'))
reject(p, 'missing_asset', place('bad', 'unknown', 'a1'))
reject(p, 'batch_size', ...Array(21).fill(gain))
reject(p, 'batch_size')
assert.throws(() => validateProject({ ...p, clips: p.clips.slice(1) }), { code: 'invalid_link' })
console.log('Studio timeline: edit catalogue, linked changes, atomic refusals and fractional boundaries passed')
