import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { TICKS, validateProject } from './core/model.mjs'
import { playbackPlan } from './core/plan.mjs'
import { applyEdits, createProject, previewEdits, proposalTypes } from './core/timeline.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(root, 'ui', 'recipes.js'), 'utf8')

// The fragment is concatenated inside build(React): syntax-check it in isolation,
// without React, DOM or a browser. The pure helpers run with the real timeline engine.
new vm.Script(source, { filename: 'ui/recipes.js' })
const start = source.indexOf('/* rc:pure-start */')
const end = source.indexOf('/* rc:builders-end */')
assert.ok(start >= 0 && end > start, 'recipe helper markers are present')
const helpers = new Function(source.slice(start, end) + '\nreturn { rcPlanDuck, rcPlanTrailer, rcFrameTicks, rcRevisionOf, rcAllocateFrames, rcTICKS };')()
const { rcPlanDuck, rcPlanTrailer, rcRevisionOf, rcAllocateFrames } = helpers
assert.equal(helpers.rcTICKS, TICKS)
assert.match(source, /function Recipes\s*\(/)
assert.match(source, /\.sv7 \.rc-/)
assert.match(source, /\.prime/)
assert.equal(/^\s*(?:import|export)\b/m.test(source), false, 'recipes fragment has no module imports or exports')
for (const token of ['bg', 'panel', 'text', 'dim', 'line', 'hover', 'accent', 'ink']) {
  assert.ok(source.includes('var(--s-' + token + ')'), 'style uses --s-' + token)
}

const FPS = { num: 25, den: 1 }
const FRAME = TICKS / FPS.num
const T = TICKS
const place = (id, assetId, trackId, start, duration, offset = 0) => ({ type: 'clip.place', id, assetId, trackId, start, offset, duration })
const addAudio = id => ({ type: 'track.addAudio', id })
const link = (id, otherId) => ({ type: 'clip.link', id, otherId })
const gain = (id, value) => ({ type: 'clip.gain', id, gain: value })
const fade = (id, fadeIn, fadeOut) => ({ type: 'clip.fade', id, fadeIn, fadeOut })
const lock = (id, locked) => ({ type: 'track.lock', id, locked })
const assets = {
  voice: { id: 'voice', kind: 'audio', duration: 120 * T },
  music: { id: 'music', kind: 'audio', duration: 120 * T },
  video: { id: 'video', kind: 'video', duration: 120 * T },
  image: { id: 'image', kind: 'image', duration: 20 * T }
}
const blank = (fps = FPS) => createProject({ id: 'recipe-test', title: 'Recipe test', fps, assets: Object.values(assets) })
const run = (state, commands) => {
  let next = state
  for (let i = 0; i < commands.length; i += 20) next = applyEdits(next, commands.slice(i, i + 20))
  return next
}
const expectCode = (fn, code) => assert.throws(fn, error => error?.code === code, code)
const assertAllowed = commands => {
  assert.ok(Array.isArray(commands) && commands.length > 0 && commands.length <= 20, '1..20 commands')
  for (const command of commands) assert.ok(proposalTypes.includes(command.type), 'existing proposal type: ' + command.type)
}
const assertLinkedPairs = project => {
  const byId = new Map(project.clips.map(clip => [clip.id, clip]))
  for (const clip of project.clips) {
    if (clip.linkedId === null) continue
    const peer = byId.get(clip.linkedId)
    assert.ok(peer, 'linked peer exists')
    assert.equal(peer.linkedId, clip.id, 'link is mutual')
    assert.equal(peer.start, clip.start, 'linked start stays equal')
    assert.equal(peer.duration, clip.duration, 'linked duration stays equal')
  }
}

// ── Duck recipe: split around the reply, preserve linked pairs, half the clip gain ─
{
  const base = run(blank(), [
    addAudio('a2'),
    place('music-clip', 'music', 'a2', 0, 25 * T),
    gain('music-clip', 0.8),
    place('reply', 'voice', 'a1', 10 * T, 2 * T),
    place('rc_dsk_1', 'voice', 'a2', 30 * T, 1 * T)
  ])
  const before = structuredClone(base)
  const plan = rcPlanDuck(base, 'reply')
  assert.deepEqual(base, before, 'planning never mutates the project')
  assert.equal(plan.kind, 'duck')
  assert.equal(plan.commands.length, 3)
  assert.deepEqual(plan.commands.map(command => command.type), ['clip.split', 'clip.split', 'clip.gain'])
  assertAllowed(plan.commands)
  const existing = new Set(base.clips.map(clip => clip.id))
  for (const command of plan.commands.filter(command => command.type === 'clip.split')) {
    assert.equal(existing.has(command.rightId), false, 'fresh right id avoids collisions')
    assert.match(command.rightId, /^rc_dsk_\d+$/)
  }
  assert.equal(plan.commands[0].rightId, 'rc_dsk_2', 'existing rc_dsk_1 is skipped')
  assert.equal(plan.changes.length, 1)
  assert.equal(plan.changes[0].before, 0.8)
  assert.equal(plan.changes[0].after, 0.4)
  const preview = previewEdits(base, plan.commands)
  const applied = applyEdits(base, plan.commands)
  assert.deepEqual(preview, applied)
  validateProject(applied)
  const music = applied.clips.filter(clip => clip.trackId === 'a2' && clip.id !== 'rc_dsk_1').sort((a, b) => a.start - b.start)
  assert.deepEqual(music.map(clip => [clip.start, clip.duration, clip.gain]), [
    [0, 10 * T, 0.8], [10 * T, 2 * T, 0.4], [12 * T, 13 * T, 0.8]
  ])
  assert.deepEqual(applied.clips.find(clip => clip.id === 'reply'), base.clips.find(clip => clip.id === 'reply'))
  assert.deepEqual(base, before)
}

// Whole clip overlap: one gain, no split. Boundaries at the clip start or end are not cut.
{
  const base = run(blank(), [
    addAudio('a2'),
    place('music-clip', 'music', 'a2', 10 * T, 2 * T),
    place('reply', 'voice', 'a1', 10 * T, 2 * T)
  ])
  const plan = rcPlanDuck(base, 'reply')
  assert.deepEqual(plan.commands, [{ type: 'clip.gain', id: 'music-clip', gain: 0.5 }])
  assert.equal(plan.cutCount, 0)
  const result = applyEdits(base, plan.commands)
  assert.equal(result.clips.find(clip => clip.id === 'music-clip').gain, 0.5)
}

// Linked video/audio background pair is split together; only its audio overlap is lowered.
{
  const base = run(blank(), [
    addAudio('a2'),
    place('m-video', 'video', 'v1', 2 * T, 10 * T),
    place('m-audio', 'voice', 'a1', 2 * T, 10 * T),
    link('m-video', 'm-audio'),
    gain('m-audio', 0.5),
    place('reply', 'voice', 'a2', 4 * T, 2 * T)
  ])
  const plan = rcPlanDuck(base, 'reply')
  assertAllowed(plan.commands)
  const splits = plan.commands.filter(command => command.type === 'clip.split')
  assert.equal(splits.length, 2)
  assert.ok(splits.every(command => command.id === 'm-audio' || command.id.startsWith('rc_')))
  assert.ok(splits.every(command => typeof command.peerRightId === 'string'))
  const result = previewEdits(base, plan.commands)
  validateProject(result)
  assertLinkedPairs(result)
  const music = result.clips.filter(clip => clip.trackId === 'a1').sort((a, b) => a.start - b.start)
  assert.deepEqual(music.map(clip => [clip.start, clip.duration, clip.gain]), [
    [2 * T, 2 * T, 0.5], [4 * T, 2 * T, 0.25], [6 * T, 6 * T, 0.5]
  ])
  const pictures = result.clips.filter(clip => clip.trackId === 'v1').sort((a, b) => a.start - b.start)
  assert.deepEqual(pictures.map(clip => [clip.start, clip.duration]), [
    [2 * T, 2 * T], [4 * T, 2 * T], [6 * T, 6 * T]
  ])
  assert.ok(pictures.every(clip => clip.gain === 1))
  assert.equal(result.clips.find(clip => clip.id === 'reply').gain, 1)
}

// A selected video reply with linked source audio is a valid voice interval; its pair is untouched.
{
  const base = run(blank(), [
    addAudio('a2'),
    place('call-video', 'video', 'v1', 10 * T, 2 * T),
    place('call-audio', 'voice', 'a1', 10 * T, 2 * T),
    link('call-video', 'call-audio'),
    place('music-clip', 'music', 'a2', 0, 30 * T)
  ])
  const plan = rcPlanDuck(base, 'call-video')
  const result = previewEdits(base, plan.commands)
  assert.deepEqual(result.clips.filter(clip => ['call-video', 'call-audio'].includes(clip.id)), base.clips.filter(clip => ['call-video', 'call-audio'].includes(clip.id)))
  const lowered = result.clips.find(clip => clip.trackId === 'a2' && clip.start === 10 * T)
  assert.equal(lowered.gain, 0.5)
  assert.equal(lowered.duration, 2 * T)
}

// Rejections: no selection, selected video without linked sound, nothing to lower, locks, fades, command cap.
{
  expectCode(() => rcPlanDuck(blank(), null), 'no_selection')
  const silentVideo = run(blank(), [place('silent', 'video', 'v1', 0, 2 * T)])
  expectCode(() => rcPlanDuck(silentVideo, 'silent'), 'voice_required')
  const alone = run(blank(), [place('reply', 'voice', 'a1', 2 * T, 2 * T)])
  expectCode(() => rcPlanDuck(alone, 'reply'), 'no_music')

  const locked = run(blank(), [addAudio('a2'), place('music-clip', 'music', 'a2', 0, 20 * T), place('reply', 'voice', 'a1', 5 * T, 2 * T), lock('a2', true)])
  expectCode(() => rcPlanDuck(locked, 'reply'), 'locked')

  const fading = run(blank(), [addAudio('a2'), place('music-clip', 'music', 'a2', 0, 10 * T), fade('music-clip', 6 * T, 0), place('reply', 'voice', 'a1', 4 * T, 2 * T)])
  expectCode(() => rcPlanDuck(fading, 'reply'), 'cut_in_fade')

  const many = [addAudio('a2'), addAudio('a3'), addAudio('a4'), addAudio('a5'), addAudio('a6'), addAudio('a7'), addAudio('a8'),
    ...['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'].map((track, i) => place('m' + i, 'music', track, 0, 40 * T)),
    place('reply', 'voice', 'a1', 10 * T, 20 * T)]
  const wide = run(blank(), many)
  expectCode(() => rcPlanDuck(wide, 'reply'), 'too_many_commands')
}

// Muted background lanes do nothing; nothing to halve in that case.
{
  const base = run(blank(), [addAudio('a2'), place('music-clip', 'music', 'a2', 0, 20 * T), place('reply', 'voice', 'a1', 5 * T, 2 * T)])
  const muted = applyEdits(base, [{ type: 'track.mute', id: 'a2', muted: true }])
  expectCode(() => rcPlanDuck(muted, 'reply'), 'no_music')
}

// ── Trailer recipe: up to five excerpts, <= 20 s, linked audio follows, other clips are left out ─
{
  const setup = [addAudio('a2')]
  for (let i = 0; i < 6; i++) setup.push(place('v' + i, 'video', 'v1', i * 10 * T, 10 * T))
  for (let i = 0; i < 6; i++) setup.push(place('a' + i, 'voice', 'a1', i * 10 * T, 10 * T))
  for (let i = 0; i < 6; i++) setup.push(link('v' + i, 'a' + i))
  setup.push(place('still', 'image', 'v1', 70 * T, 5 * T), place('music-bed', 'music', 'a2', 0, 80 * T))
  const base = run(blank(), setup)
  const before = structuredClone(base)
  const plan = rcPlanTrailer(base)
  assert.deepEqual(base, before, 'planning never mutates the project')
  assert.equal(plan.kind, 'trailer')
  assert.equal(plan.mode, 'trailer')
  assertAllowed(plan.commands)
  assert.ok(plan.commands.length <= 20)
  assert.equal(plan.excerpts.length, 5)
  assert.equal(plan.linkedAudio, 5)
  assert.equal(plan.dropped, 4)
  assert.equal(plan.duration, 20 * T)
  const preview = previewEdits(base, plan.commands)
  const applied = applyEdits(base, plan.commands)
  assert.deepEqual(preview, applied)
  validateProject(applied)
  assertLinkedPairs(applied)
  assert.deepEqual(applied.clips.filter(clip => clip.trackId === 'v1').sort((a, b) => a.start - b.start).map(clip => [clip.id, clip.start, clip.duration]), [
    ['v0', 0, 4 * T], ['v1', 4 * T, 4 * T], ['v2', 8 * T, 4 * T], ['v3', 12 * T, 4 * T], ['v4', 16 * T, 4 * T]
  ])
  assert.deepEqual(applied.clips.filter(clip => clip.trackId === 'a1').sort((a, b) => a.start - b.start).map(clip => [clip.id, clip.start, clip.duration, clip.offset]), [
    ['a0', 0, 4 * T, 0], ['a1', 4 * T, 4 * T, 0], ['a2', 8 * T, 4 * T, 0], ['a3', 12 * T, 4 * T, 0], ['a4', 16 * T, 4 * T, 0]
  ])
  assert.equal(applied.clips.some(clip => ['v5', 'a5', 'still', 'music-bed'].includes(clip.id)), false)
  assert.equal(playbackPlan(applied).duration, 20 * T)
  assert.deepEqual(base, before)
}

// Fractional frame rate: every excerpt boundary stays on a frame and under 20 s.
{
  const fps = { num: 30000, den: 1001 }
  const frame = TICKS * fps.den / fps.num
  assert.equal(frame, 8008)
  const base = createProject({
    id: 'recipe-fractional', title: 'Fractional', fps,
    assets: [{ id: 'video', kind: 'video', duration: 60 * T }]
  })
  const project = applyEdits(base, [place('v0', 'video', 'v1', 150 * frame, 1500 * frame)])
  const plan = rcPlanTrailer(project)
  assert.equal(plan.mode, 'trailer')
  assertAllowed(plan.commands)
  const result = previewEdits(project, plan.commands)
  validateProject(result)
  assert.equal(result.clips[0].start, 0)
  assert.equal(result.clips[0].duration % frame, 0, 'duration is frame aligned')
  assert.ok(result.clips[0].duration <= 20 * T, 'at most 20 seconds')
  assert.equal(result.clips[0].offset, 0, 'source offset is preserved')
  assert.ok(result.clips[0].duration > 19 * T, 'uses the 20 s budget')
}

// Too many commands for a full trailer: safe in-place excerpt, no lifting or moving.
{
  const setup = []
  for (let i = 0; i < 5; i++) setup.push(place('v' + i, 'video', 'v1', i * 10 * T, 10 * T))
  for (let i = 0; i < 12; i++) setup.push(place('a' + i, 'voice', 'a1', i * 4 * T, 4 * T))
  const base = run(blank(), setup)
  const before = structuredClone(base)
  const plan = rcPlanTrailer(base)
  assert.equal(plan.mode, 'excerpt')
  assertAllowed(plan.commands)
  assert.equal(plan.commands.length, 1)
  assert.deepEqual(plan.commands, [{ type: 'clip.trim', id: 'v0', start: 0, duration: 4 * T }])
  assert.equal(plan.excerpt.id, 'v0')
  assert.equal(plan.excerpt.start, 0)
  assert.equal(plan.excerpt.end, 4 * T)
  const result = previewEdits(base, plan.commands)
  validateProject(result)
  assert.equal(result.clips.length, base.clips.length, 'no clip is removed by the fallback')
  assert.deepEqual(result.clips.filter(clip => clip.id !== 'v0'), base.clips.filter(clip => clip.id !== 'v0'))
  assert.equal(result.clips.find(clip => clip.id === 'v0').duration, 4 * T)
  assert.equal(result.clips.filter(clip => clip.trackId === 'v1').length, 5)
  assert.deepEqual(base, before)

  const selected = rcPlanTrailer(base, 'v3', 0)
  assert.equal(selected.mode, 'excerpt')
  assert.equal(selected.commands[0].id, 'v3')
  assert.equal(selected.commands[0].start, 30 * T)
  assert.equal(selected.commands[0].duration, 4 * T)

  const underPlayhead = rcPlanTrailer(base, null, 35 * T)
  assert.equal(underPlayhead.commands[0].id, 'v3')
}

// The fallback refuses to invent an edit when every excerpt is already its full short duration.
{
  const setup = []
  for (let i = 0; i < 5; i++) setup.push(place('v' + i, 'video', 'v1', i * T, T))
  for (let i = 0; i < 21; i++) setup.push(place('a' + i, 'voice', 'a1', i * 48000, 48000))
  const base = run(blank(), setup)
  expectCode(() => rcPlanTrailer(base), 'excerpt_unavailable')
}

// Rejections: no video, locked track, no change.
{
  const audioOnly = run(blank(), [place('voice', 'voice', 'a1', 0, 5 * T)])
  expectCode(() => rcPlanTrailer(audioOnly), 'no_video')
  const imageOnly = run(blank(), [place('still', 'image', 'v1', 0, 5 * T)])
  expectCode(() => rcPlanTrailer(imageOnly), 'no_video')
  const already = run(blank(), [place('v0', 'video', 'v1', 0, 5 * T)])
  expectCode(() => rcPlanTrailer(already), 'no_change')
  const locked = run(blank(), [place('v0', 'video', 'v1', 0, 10 * T), lock('v1', true)])
  expectCode(() => rcPlanTrailer(locked), 'locked')
}

// Frame budget allocation and revision signatures.
assert.deepEqual(rcAllocateFrames(5, [100, 100, 100, 100, 100], 500), [100, 100, 100, 100, 100])
assert.deepEqual(rcAllocateFrames(2, [50, 750], 500), [50, 450])
assert.equal(rcAllocateFrames(3, [100, 100, 100], 500).reduce((a, b) => a + b, 0), 300)
assert.notEqual(rcRevisionOf({ rev: 0 }), rcRevisionOf({ rev: 1 }))
const revA = { id: 'p', title: 'T', fps: FPS, assets: [], tracks: [], clips: [{ id: 'c', start: 0, duration: 10 }] }
const revB = structuredClone(revA)
revB.clips[0].duration = 11
assert.notEqual(rcRevisionOf(revA), rcRevisionOf(revB), 'structural change invalidates without a rev field')

console.log('Studio recipes: duck, trailer, fallback, linked audio, caps and revision checks passed')
