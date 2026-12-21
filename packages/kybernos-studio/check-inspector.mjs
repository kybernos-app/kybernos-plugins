// Pure contract checks for the V7 Inspector fragment. No browser, React or DOM mocks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { applyEdits } from './core/timeline.mjs'
import { MAX_TIME, TICKS, validateProject } from './core/model.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(root, 'ui/inspector.js'), 'utf8')
let checks = 0
const check = (label, fn) => {
  fn()
  checks++
  console.log('  ok   ' + label)
}

new vm.Script(source, { filename: 'ui/inspector.js' })
const exposed = [
  'Ticks', 'MaxTime', 'AudioStep', 'Frame', 'Snap', 'ItemId', 'Item', 'Asset', 'Clip', 'Track',
  'Group', 'Step', 'Lanes', 'TrackLabel', 'KindLabel', 'ClipName', 'FpsText', 'Clock',
  'SecondsText', 'ParseSeconds', 'NumberText', 'GainPercent', 'GainFromPercent', 'Reason',
  'TargetValid', 'ClipCommands', 'ClipGainCommands', 'ClipFadeCommands', 'LinkCandidates',
  'LinkPlan', 'UnlinkPlan', 'LiftPlan', 'MixCommands', 'Style', 'Inspector', 'InsClip',
  'InsMix', 'InsLane', 'InsLinkSection', 'InsTimeField', 'InsPercentField'
]
const lookup = {
  Ticks: 'insTicks', MaxTime: 'insMaxTime', AudioStep: 'insAudioStep', Style: 'insStyle',
  Inspector: 'Inspector', InsClip: 'InsClip', InsMix: 'InsMix', InsLane: 'InsLane',
  InsLinkSection: 'InsLinkSection', InsTimeField: 'InsTimeField', InsPercentField: 'InsPercentField'
}
const lib = new Function(source + '\nreturn {' +
  exposed.map(name => `"${name}": ${lookup[name] || 'ins' + name}`).join(',') + '};')()
const english = (fr, en) => en
const french = fr => fr

const video = { id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }
const audio = id => ({ id, kind: 'audio', locked: false, gain: 1, muted: false })
const videoAsset = { id: 'me_video', kind: 'video', duration: 10 * TICKS }
const audioAsset = { id: 'sound_me_audio', kind: 'audio', duration: 10 * TICKS }
const imageAsset = { id: 'me_image', kind: 'image', duration: MAX_TIME }
const clip = (id, trackId, assetId, start, offset, duration, extra = {}) => ({
  id, trackId, assetId, start, offset, duration, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0, ...extra
})
const project = (extra = {}) => validateProject({
  version: 1, id: 'p', title: 'Project', fps: { num: 24, den: 1 },
  assets: [], tracks: [video, audio('a1')], clips: [], ...extra
})
const items = [
  { id: 'me_video', name: 'Film été.mp4', kind: 'video' },
  { id: 'me_audio', name: 'Voix off.wav', kind: 'audio' },
  { id: 'me_image', name: 'Paysage.jpg', kind: 'image' }
]

check('fragment is plain JS with no imports, exports or browser calls at load', () => {
  assert.doesNotMatch(source, /^\s*(import|export)\b/m)
  assert.doesNotMatch(source, /\b(fetch|document|window)\b/)
  assert.match(source, /function Inspector \(\{ panel, project, items, selected, commit, seek, solo, setSolo, busy, close \}\)/)
  assert.match(source, /h\('style', null, insStyle\)/)
})

check('every helper and component uses the agreed unique prefix', () => {
  const names = [...source.matchAll(/^(?:async )?function ([A-Za-z0-9_]+)/gm)].map(match => match[1])
  assert.ok(names.length > 20)
  assert.ok(names.every(name => name === 'Inspector' || name.startsWith('ins') || name.startsWith('Ins')), names.join(', '))
})

check('style is inserted inline and scoped under .sv7 with the V7 palette', () => {
  const css = lib.Style
  assert.match(css, /\.sv7 \.in-panel\{/)
  assert.match(css, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css, /@container \(max-width:260px\)/)
  for (const name of ['--s-bg', '--s-panel', '--s-text', '--s-dim', '--s-line', '--s-hover', '--s-accent', '--s-ink', '--s-voice', '--s-music', '--s-fx']) {
    assert.ok(css.includes(name), name)
  }
  assert.match(css, /\.sv7 \.in-panel \.prime\{/)
  assert.match(css, /\.sv7 \.in-btn\.prime/)
})

check('sound_me_ alias resolves to the matching media item and friendly labels never expose ids', () => {
  assert.equal(lib.ItemId('sound_me_audio'), 'me_audio')
  assert.equal(lib.ItemId('me_video'), 'me_video')
  assert.equal(lib.Item(items, 'sound_me_audio').name, 'Voix off.wav')
  assert.equal(lib.Item(null, 'me_video'), null)
  const p = project({ assets: [videoAsset], clips: [clip('c1', 'v1', 'me_video', TICKS, 0, 2 * TICKS)] })
  assert.equal(lib.ClipName(p, p.clips[0], items, english), 'Film été.mp4')
  assert.equal(lib.ClipName(p, { ...p.clips[0], assetId: 'other' }, items, english), 'Clip')
  assert.equal(lib.TrackLabel('a1', french), 'Voix')
  assert.equal(lib.TrackLabel('a2', english), 'Music')
  assert.equal(lib.TrackLabel('a3', english), 'SFX')
  assert.equal(lib.TrackLabel('v1', english), 'Video')
  assert.equal(lib.TrackLabel('a4', english), 'Track 4')
  assert.doesNotMatch(lib.TrackLabel('a1', english), /a1/)
})

check('a1, a2 and a3 always render, including missing lanes, plus any extra audio track', () => {
  const p = project()
  const lanes = lib.Lanes(p)
  assert.deepEqual(Array.from(lanes, lane => lane.id), ['a1', 'a2', 'a3'])
  assert.equal(lanes[0].missing, false)
  assert.equal(lanes[1].missing, true)
  assert.equal(lanes[2].missing, true)
  assert.equal(lanes[1].track, null)
  const extra = project({ tracks: [video, audio('a1'), audio('a4')] })
  const all = lib.Lanes(extra)
  assert.deepEqual(Array.from(all, lane => lane.id), ['a1', 'a2', 'a3', 'a4'])
  assert.equal(all[3].en, 'Track 4')
  assert.deepEqual(Array.from(lib.Lanes(null), lane => lane.missing), [true, true, true])
})

check('frame, snap, time text and parsing keep exact frame and sample grids', () => {
  assert.equal(lib.Frame(project()), 10000)
  assert.equal(lib.Frame({ fps: { num: 30000, den: 1001 } }), 8008)
  assert.equal(lib.Frame({ fps: { num: 0, den: 1 } }), null)
  assert.equal(lib.Snap(12345, 10000), 10000)
  assert.equal(lib.SecondsText(TICKS), '1')
  assert.equal(lib.ParseSeconds('1.000', 10000), TICKS)
  assert.equal(lib.ParseSeconds('0.041667', 10000), 10000)
  assert.equal(lib.AudioStep, 5)
  assert.equal(lib.SecondsText(5), '0.000021')
  assert.equal(lib.ParseSeconds('0.000021', 5), 5)
  assert.equal(lib.ParseSeconds('0.001', 5), 240)
  assert.equal(lib.ParseSeconds('0.001', 10000, 240), 240)
  assert.equal(lib.ParseSeconds('-1', 10000), null)
  assert.equal(lib.ParseSeconds('abc', 10000), null)
  assert.equal(lib.ParseSeconds('90000', 10000), null)
  assert.equal(lib.Clock(TICKS), '00:00:01.000')
  assert.equal(lib.FpsText(project()), '24')
  assert.equal(lib.NumberText(12.5), '12.5')
})

check('move is a single clip.move command and off-grid video edits are refused', () => {
  const p = project({ assets: [videoAsset], clips: [clip('c1', 'v1', 'me_video', TICKS, 0, 2 * TICKS)] })
  const target = { start: 2 * TICKS, offset: 0, duration: 2 * TICKS }
  const plan = lib.ClipCommands(p, 'c1', target)
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.commands, [{ type: 'clip.move', id: 'c1', start: 2 * TICKS }])
  assert.equal(applyEdits(p, plan.commands).clips[0].start, 2 * TICKS)
  assert.equal(lib.ClipCommands(p, 'c1', { ...target, start: TICKS + 1 }).error, 'off_grid')
  assert.equal(lib.ClipCommands(p, 'c1', { ...target, offset: 1 }).error, 'off_grid')
  assert.equal(lib.ClipCommands(p, 'c1', { ...target, duration: 2 * TICKS + 1 }).error, 'off_grid')
  assert.equal(lib.TargetValid(p, 'c1', { ...target, start: 12345 }), 'off_grid')
  assert.equal(lib.ClipCommands(p, 'c1', { start: TICKS, offset: 0, duration: 2 * TICKS }).commands.length, 0)
  assert.equal(lib.ClipCommands(p, 'missing', target).error, 'invalid_clip')
})

check('source in/out edits preserve timeline start through trim then move', () => {
  const p = project({ assets: [videoAsset], clips: [clip('c1', 'v1', 'me_video', TICKS, 0, 2 * TICKS)] })
  const plan = lib.ClipCommands(p, 'c1', { start: TICKS, offset: 10000, duration: 2 * TICKS - 10000 })
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.commands.map(command => command.type), ['clip.trim', 'clip.move'])
  const next = applyEdits(p, plan.commands)
  assert.equal(next.clips[0].start, TICKS)
  assert.equal(next.clips[0].offset, 10000)
  assert.equal(next.clips[0].duration, 2 * TICKS - 10000)
  const outPlan = lib.ClipCommands(p, 'c1', { start: TICKS, offset: 0, duration: TICKS })
  assert.equal(outPlan.ok, true)
  assert.equal(applyEdits(p, outPlan.commands).clips[0].duration, TICKS)
  assert.equal(lib.ClipCommands(p, 'c1', { start: TICKS, offset: 0, duration: 11 * TICKS }).error, 'source_bounds')
})

check('image clips can extend to 24 hours but not one frame beyond', () => {
  const p = project({ assets: [imageAsset], clips: [clip('i1', 'v1', 'me_image', 0, 0, TICKS)] })
  const plan = lib.ClipCommands(p, 'i1', { start: 0, offset: 0, duration: MAX_TIME })
  assert.equal(plan.ok, true)
  assert.equal(applyEdits(p, plan.commands).clips[0].duration, MAX_TIME)
  assert.equal(lib.ClipCommands(p, 'i1', { start: 0, offset: 0, duration: MAX_TIME + 10000 }).error, 'range')
  const late = project({ assets: [imageAsset], clips: [clip('i1', 'v1', 'me_image', TICKS, 0, TICKS)] })
  assert.equal(lib.ClipCommands(late, 'i1', { start: TICKS, offset: 0, duration: MAX_TIME }).error, 'range')
})

check('linked video and audio move, trim and align together as one command group', () => {
  const p = project({
    assets: [videoAsset, audioAsset],
    clips: [
      clip('v', 'v1', 'me_video', TICKS, 0, 2 * TICKS, { linkedId: 'a' }),
      clip('a', 'a1', 'sound_me_audio', TICKS, 0, 2 * TICKS, { linkedId: 'v' })
    ]
  })
  const target = { start: 2 * TICKS, offset: 120000, duration: 360000 }
  const plan = lib.ClipCommands(p, 'a', target)
  assert.equal(plan.ok, true)
  const next = applyEdits(p, plan.commands)
  for (const row of next.clips) {
    assert.equal(row.start, target.start)
    assert.equal(row.offset, target.offset)
    assert.equal(row.duration, target.duration)
  }
  assert.equal(lib.ClipCommands(p, 'a', { ...target, offset: 120000 + 240 }).error, 'off_grid')
  assert.equal(lib.ClipCommands(p, 'a', { ...target, duration: 360000 + 240 }).error, 'off_grid')
  const locked = structuredClone(p)
  locked.tracks.find(track => track.id === 'v1').locked = true
  validateProject(locked)
  assert.equal(lib.ClipCommands(locked, 'a', target).error, 'locked')
})

check('overlap is refused and fades are clamped before a shortening trim', () => {
  const p = project({
    assets: [videoAsset],
    clips: [
      clip('c1', 'v1', 'me_video', TICKS, 0, 2 * TICKS),
      clip('c2', 'v1', 'me_video', 3 * TICKS, 0, 2 * TICKS)
    ]
  })
  assert.equal(lib.ClipCommands(p, 'c1', { start: 2 * TICKS, offset: 0, duration: 2 * TICKS }).error, 'overlap')
  const pAudio = project({
    assets: [audioAsset],
    clips: [clip('a', 'a1', 'sound_me_audio', TICKS, 0, 2 * TICKS, { fadeIn: TICKS, fadeOut: TICKS })]
  })
  const plan = lib.ClipCommands(pAudio, 'a', { start: TICKS, offset: 0, duration: TICKS })
  assert.equal(plan.ok, true)
  assert.equal(plan.adjustedFades, true)
  assert.deepEqual(plan.commands.map(command => command.type), ['clip.fade', 'clip.trim'])
  assert.deepEqual(plan.commands[0], { type: 'clip.fade', id: 'a', fadeIn: TICKS, fadeOut: 0 })
  const next = applyEdits(pAudio, plan.commands)
  assert.equal(next.clips[0].duration, TICKS)
  assert.equal(next.clips[0].fadeIn, TICKS)
  assert.equal(next.clips[0].fadeOut, 0)
  const pLinked = project({
    assets: [videoAsset, audioAsset],
    clips: [
      clip('v', 'v1', 'me_video', TICKS, 0, 2 * TICKS, { linkedId: 'a' }),
      clip('a', 'a1', 'sound_me_audio', TICKS, 0, 2 * TICKS, { linkedId: 'v', fadeIn: TICKS, fadeOut: TICKS })
    ]
  })
  const linkedPlan = lib.ClipCommands(pLinked, 'v', { start: TICKS, offset: 0, duration: TICKS })
  assert.equal(linkedPlan.ok, true)
  assert.deepEqual(linkedPlan.commands[0], { type: 'clip.fade', id: 'a', fadeIn: TICKS, fadeOut: 0 })
  const linkedNext = applyEdits(pLinked, linkedPlan.commands)
  assert.equal(linkedNext.clips.find(row => row.id === 'a').fadeOut, 0)
  assert.equal(linkedNext.clips.find(row => row.id === 'v').duration, TICKS)
})

check('a negative trim start falls back to move-then-trim without an invalid intermediate', () => {
  const p = project({ assets: [audioAsset], clips: [clip('a', 'a1', 'sound_me_audio', 0, TICKS, TICKS)] })
  const plan = lib.ClipCommands(p, 'a', { start: 0, offset: 0, duration: TICKS })
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.commands, [
    { type: 'clip.move', id: 'a', start: TICKS },
    { type: 'clip.trim', id: 'a', start: 0, duration: TICKS }
  ])
  const next = applyEdits(p, plan.commands)
  assert.equal(next.clips[0].start, 0)
  assert.equal(next.clips[0].offset, 0)
  assert.equal(next.clips[0].duration, TICKS)
})

check('link candidates require another track kind, same start and duration, and unlocked peer', () => {
  const p = project({
    assets: [videoAsset, audioAsset],
    tracks: [video, audio('a1'), audio('a2')],
    clips: [
      clip('v', 'v1', 'me_video', TICKS, 0, 2 * TICKS),
      clip('a', 'a1', 'sound_me_audio', TICKS, 0, 2 * TICKS),
      clip('aShort', 'a2', 'sound_me_audio', TICKS, 0, TICKS),
      clip('aOther', 'a2', 'sound_me_audio', 4 * TICKS, 0, 2 * TICKS)
    ]
  })
  assert.deepEqual(Array.from(lib.LinkCandidates(p, 'v'), row => row.id), ['a'])
  const plan = lib.LinkPlan(p, 'v', 'a')
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.commands, [{ type: 'clip.link', id: 'v', otherId: 'a' }])
  const linked = applyEdits(p, plan.commands)
  assert.equal(linked.clips.find(row => row.id === 'v').linkedId, 'a')
  assert.equal(linked.clips.find(row => row.id === 'a').linkedId, 'v')
  assert.equal(lib.LinkPlan(linked, 'v', 'aShort').error, 'already_linked')
  assert.deepEqual(Array.from(lib.LinkCandidates(linked, 'v')), [])
  assert.equal(lib.UnlinkPlan(linked, 'v').ok, true)
  const unlinked = applyEdits(linked, lib.UnlinkPlan(linked, 'v').commands)
  assert.equal(unlinked.clips.find(row => row.id === 'v').linkedId, null)
  assert.equal(unlinked.clips.find(row => row.id === 'a').linkedId, null)
  assert.equal(lib.LinkPlan(p, 'a', 'aShort').error, 'invalid_link')
  const locked = structuredClone(p)
  locked.tracks.find(track => track.id === 'a1').locked = true
  validateProject(locked)
  assert.deepEqual(Array.from(lib.LinkCandidates(locked, 'v')), [])
})

check('clip gain, fades and lift build valid model commands and refuse wrong targets', () => {
  const p = project({ assets: [audioAsset], clips: [clip('a', 'a1', 'sound_me_audio', TICKS, 0, 2 * TICKS)] })
  const gain = lib.ClipGainCommands(p, 'a', 50)
  assert.equal(gain.ok, true)
  assert.deepEqual(gain.commands, [{ type: 'clip.gain', id: 'a', gain: 0.5 }])
  assert.equal(applyEdits(p, gain.commands).clips[0].gain, 0.5)
  assert.equal(lib.ClipGainCommands(p, 'a', 401).error, 'invalid_gain')
  const fade = lib.ClipFadeCommands(p, 'a', TICKS, 0)
  assert.equal(fade.ok, true)
  assert.equal(applyEdits(p, fade.commands).clips[0].fadeIn, TICKS)
  assert.equal(lib.ClipFadeCommands(p, 'a', TICKS + 240, TICKS).error, 'invalid_fade')
  assert.equal(lib.ClipFadeCommands(p, 'a', -1, 0).error, 'invalid_fade')
  const videoProject = project({ assets: [videoAsset], clips: [clip('v', 'v1', 'me_video', TICKS, 0, 2 * TICKS)] })
  assert.equal(lib.ClipGainCommands(videoProject, 'v', 50).error, 'not_audio')
  assert.equal(lib.ClipFadeCommands(videoProject, 'v', 0, 0).error, 'not_audio')
  const locked = structuredClone(p)
  locked.tracks.find(track => track.id === 'a1').locked = true
  validateProject(locked)
  assert.equal(lib.ClipGainCommands(locked, 'a', 50).error, 'locked')
  const lift = lib.LiftPlan(p, 'a')
  assert.equal(lift.ok, true)
  assert.equal(applyEdits(p, lift.commands).clips.length, 0)
  assert.equal(lib.LiftPlan(locked, 'a').error, 'locked')
})

check('missing mix lanes are added by track.addAudio on first gain, mute or lock use', () => {
  const p = project()
  let plan = lib.MixCommands(p, 'a2', { gain: 0.5 })
  assert.equal(plan.ok, true)
  assert.deepEqual(plan.commands, [
    { type: 'track.addAudio', id: 'a2' },
    { type: 'track.gain', id: 'a2', gain: 0.5 }
  ])
  let next = applyEdits(p, plan.commands)
  assert.equal(next.tracks.find(track => track.id === 'a2').gain, 0.5)
  plan = lib.MixCommands(p, 'a2', { muted: true })
  assert.deepEqual(plan.commands.map(command => command.type), ['track.addAudio', 'track.mute'])
  next = applyEdits(p, plan.commands)
  assert.equal(next.tracks.find(track => track.id === 'a2').muted, true)
  plan = lib.MixCommands(p, 'a3', { locked: true })
  assert.deepEqual(plan.commands.map(command => command.type), ['track.addAudio', 'track.lock'])
  next = applyEdits(p, plan.commands)
  assert.equal(next.tracks.find(track => track.id === 'a3').locked, true)
  plan = lib.MixCommands(p, 'a1', { locked: true })
  assert.deepEqual(plan.commands, [{ type: 'track.lock', id: 'a1', locked: true }])
  next = applyEdits(p, plan.commands)
  assert.equal(lib.MixCommands(next, 'a1', { gain: 0.5 }).error, 'locked')
  assert.equal(lib.MixCommands(next, 'a1', { muted: true }).error, 'locked')
  assert.equal(lib.MixCommands(next, 'a1', { locked: false }).ok, true)
  assert.equal(lib.MixCommands(p, 'v1', { gain: 0.5 }).error, 'not_audio')
  assert.equal(lib.MixCommands(p, 'a2', { gain: 4.5 }).error, 'invalid_gain')
  assert.equal(lib.MixCommands(p, 'a2', {}).error, 'invalid_request')
  assert.deepEqual(lib.MixCommands(p, 'a1', { gain: 1 }).commands, [])
})

check('gain percentages are bounded and error reasons are friendly', () => {
  assert.equal(lib.GainPercent(1), 100)
  assert.equal(lib.GainPercent(0.125), 12.5)
  assert.equal(lib.GainFromPercent(12.5), 0.125)
  assert.equal(lib.GainFromPercent(400), 4)
  assert.equal(lib.GainFromPercent(401), null)
  assert.equal(lib.GainFromPercent(-1), null)
  assert.match(lib.Reason('locked', english), /locked/)
  assert.match(lib.Reason('source_bounds', french), /source/)
  assert.match(lib.Reason('invalid_fade', english), /Fades/)
  assert.doesNotMatch(lib.Reason('locked', english), /^locked$/)
  assert.match(lib.Reason('something_else', english), /Could not complete/)
})

check('interaction contract is wired to the supplied callbacks and real commands', () => {
  assert.match(source, /commit\(commands, nextSelectedId\)/)
  assert.match(source, /seek\(clip\.start\)/)
  assert.match(source, /setSolo\(soloOn \? null : lane\.id\)/)
  assert.match(source, /setSolo\(null\)/)
  assert.match(source, /insClipCommands\(project, clipId, target\)/)
  assert.match(source, /insMixCommands\(project, lane\.id, patch\)/)
  assert.match(source, /insLinkCandidates\(project, clip\.id\)/)
  assert.match(source, /type: 'clip\.lift'/)
  assert.match(source, /type: 'track\.addAudio'/)
  assert.match(source, /aria-pressed/)
  assert.match(source, /onBlur: submit/)
  assert.match(source, /'aria-busy'/)
  assert.doesNotMatch(source, /disabled: true/)
})

console.log(`Inspector: ${checks} checks passed`)
