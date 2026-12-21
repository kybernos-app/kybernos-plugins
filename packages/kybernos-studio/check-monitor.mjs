import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./ui/monitor.js', import.meta.url), 'utf8')
assert.ok(source.includes('/* mon:pure:start */') && source.includes('/* mon:pure:end */'))
assert.equal(/^\s*(?:import|export)\s/m.test(source), false, 'monitor must be a fragment without imports/exports')
assert.doesNotThrow(() => new Function('h', 'useState', 'useRef', 'useEffect', 'kt', 'icon', source), 'fragment syntax')

const start = source.indexOf('/* mon:pure:start */') + '/* mon:pure:start */'.length
const end = source.indexOf('/* mon:pure:end */')
const pure = source.slice(start, end)
const names = [
  'monFilterStyle', 'monGrade', 'monCompileProject', 'monClipAt', 'monActiveVisual',
  'monGainAt', 'monActiveAudio', 'monSourceSeconds', 'monCaptionsAt', 'monBounds',
  'monPlayStart', 'monAdvanceTime', 'monIsEcho', 'monFrameKey', 'monAudioIsVideo'
]
const M = new Function(pure + '\nreturn {' + names.join(',') + '}')()
const t = seconds => Math.round(seconds * 240000)
let checks = 0
const check = (condition, message) => { checks++; assert.ok(condition, message) }

check(M.monGrade({}).brightness === 100, 'default brightness')
check(M.monGrade({ grade: { brightness: -5, contrast: 999, saturation: '150' } }).brightness === 0, 'brightness clamp low')
check(M.monGrade({ grade: { brightness: -5, contrast: 999, saturation: '150' } }).contrast === 200, 'contrast clamp high')
check(M.monGrade({ grade: { brightness: -5, contrast: 999, saturation: '150' } }).saturation === 150, 'saturation numeric string')
check(M.monFilterStyle({ grade: { brightness: 150, contrast: 80, saturation: 200 } }) === 'brightness(150%) contrast(80%) saturate(200%)', 'filter string')
check(M.monFilterStyle(null) === 'brightness(100%) contrast(100%) saturate(100%)', 'filter default')

const project = {
  version: 1,
  id: 'p1',
  title: 'Monitor fixture',
  fps: { num: 25, den: 1 },
  assets: [
    { id: 'v1', kind: 'video', duration: t(10) },
    { id: 'v2', kind: 'image', duration: t(5) },
    { id: 'a1', kind: 'audio', duration: t(10) }
  ],
  tracks: [
    { id: 'tv', kind: 'video', locked: false, gain: 1, muted: false },
    { id: 'ta', kind: 'audio', locked: false, gain: 0.8, muted: false },
    { id: 'tb', kind: 'audio', locked: false, gain: 0.5, muted: true },
    { id: 'tc', kind: 'audio', locked: false, gain: 1, muted: false }
  ],
  clips: [
    { id: 'cv1', trackId: 'tv', assetId: 'v1', start: 0, offset: t(1), duration: t(4), linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
    { id: 'cv2', trackId: 'tv', assetId: 'v2', start: t(5), offset: 0, duration: t(3), linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
    { id: 'ca1', trackId: 'ta', assetId: 'a1', start: t(1), offset: t(2), duration: t(3), linkedId: null, gain: 0.5, fadeIn: t(1), fadeOut: t(1) },
    { id: 'cb1', trackId: 'tb', assetId: 'a1', start: t(1), offset: 0, duration: t(2), linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
    { id: 'cc1', trackId: 'tc', assetId: 'sound_me_alias', start: t(2), offset: 0, duration: t(2), linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }
  ],
  meta: {
    grade: { brightness: 150, contrast: 80, saturation: 200 },
    captions: [
      { id: 'c2', text: 'Fin', at: t(2.5), end: t(4) },
      { id: 'c1', text: 'Bonjour', at: t(1), end: t(2.5) }
    ]
  }
}
const index = M.monCompileProject(project)
check(index.duration === t(8), 'project duration')
check(index.captions.length === 2 && index.captions[0].id === 'c1' && index.captions[1].id === 'c2', 'captions sorted')
check(M.monCompileProject(null).duration === 0 && M.monCompileProject(null).captions.length === 0, 'missing project safe')

check(M.monActiveVisual(index, t(0), false).clip.id === 'cv1', 'visual at clip start')
check(M.monActiveVisual(index, t(4) - 1, false).clip.id === 'cv1', 'visual before exclusive end')
check(M.monActiveVisual(index, t(4), false) === null, 'gap after video clip')
check(M.monActiveVisual(index, t(5), false).clip.id === 'cv2', 'image clip')
check(M.monActiveVisual(index, t(5), false).asset.kind === 'image', 'image asset kind')
check(M.monActiveVisual(index, t(8), false) === null, 'end of image clip')
check(M.monActiveVisual(index, t(5), true) === null, 'hidden video track')
check(M.monActiveVisual(index, -1, false) === null, 'negative time')
check(M.monClipAt(index.lanes.get('tv'), t(4)) === null, 'binary search gap')
check(M.monClipAt([], 0) === null, 'empty lane')

check(M.monSourceSeconds(index.clipById.get('cv1'), t(2)) === 3, 'source offset plus local time')
check(M.monSourceSeconds(index.clipById.get('ca1'), t(2.5)) === 3.5, 'audio source seconds')
check(M.monSourceSeconds(index.clipById.get('ca1'), t(0.5)) === 2, 'source clamped before clip')
check(M.monSourceSeconds(index.clipById.get('cv1'), t(4)) === 5, 'source end')
check(M.monActiveAudio(index, t(1.5), {}).map(entry => entry.clip.id).join(',') === 'ca1,cb1', 'active audio before third track')
check(M.monActiveAudio(index, t(2.5), {}).map(entry => entry.clip.id).join(',') === 'ca1,cb1,cc1', 'active audio at three tracks')
check(M.monActiveAudio(index, t(0.5), {}).length === 0, 'audio gap')
check(M.monActiveAudio(index, t(4), {}).length === 0, 'audio exclusive ends')
const sourceA = index.clipById.get('ca1')
const trackA = index.trackById.get('ta')
const trackB = index.trackById.get('tb')
const clipC = index.clipById.get('cc1')
const trackC = index.trackById.get('tc')
const clipB = index.clipById.get('cb1')
check(M.monGainAt(trackA, sourceA, t(0.5), {}) === 0, 'fade-in before clip')
check(M.monGainAt(trackA, sourceA, t(1), {}) === 0, 'fade-in starts at zero')
check(Math.abs(M.monGainAt(trackA, sourceA, t(1.5), {}) - 0.2) < 1e-12, 'fade-in half')
check(Math.abs(M.monGainAt(trackA, sourceA, t(2.5), {}) - 0.4) < 1e-12, 'full gain')
check(Math.abs(M.monGainAt(trackA, sourceA, t(3.5), {}) - 0.2) < 1e-12, 'fade-out half')
check(M.monGainAt(trackA, sourceA, t(4), {}) === 0, 'fade-out ends at zero')
check(M.monGainAt(trackA, sourceA, t(2), { muted: true }) === 0, 'master mute')
check(M.monGainAt(trackB, clipB, t(1.5), {}) === 0, 'track mute')
check(M.monGainAt(trackB, clipB, t(1.5), { solo: 'ta' }) === 0, 'solo leaves other track silent')
check(Math.abs(M.monGainAt(trackA, sourceA, t(2), { solo: 'ta' }) - 0.4) < 1e-12, 'solo keeps selected track')
check(M.monGainAt(trackA, sourceA, t(2), { solo: 'tv' }) === 0, 'solo on video silences audio')
check(M.monGainAt(trackC, clipC, t(2.5), { solo: 'ta' }) === 0, 'solo excludes video-audio alias track')
check(M.monGainAt(trackC, clipC, t(2.5), { solo: 'tc' }) === 1, 'solo selected alias track')
check(M.monGainAt({ id: 'x', kind: 'audio', gain: 2, muted: false }, { start: 0, duration: t(1), gain: 0.5, fadeIn: 0, fadeOut: 0 }, t(0.5), {}) === 1, 'gain multiplication')
check(M.monAudioIsVideo(index.assetsById.get('v1'), index.clipById.get('cv1')) === true, 'video alias is video')
check(M.monAudioIsVideo(index.assetsById.get('a1'), sourceA) === false, 'audio asset is audio')
check(M.monAudioIsVideo(null, clipC) === true, 'sound_me alias infers video element')
check(M.monAudioIsVideo({ kind: 'audio' }, clipC) === true, 'registered audio alias still uses the original video container')
check(M.monAudioIsVideo(null, clipB) === false, 'missing non-alias stays audio')

check(M.monCaptionsAt(index, t(1), true).map(caption => caption.id).join(',') === 'c1', 'caption starts at boundary')
check(M.monCaptionsAt(index, t(2.5), true).map(caption => caption.id).join(',') === 'c2', 'caption handoff exclusive')
check(M.monCaptionsAt(index, t(4), true).length === 0, 'caption end exclusive')
check(M.monCaptionsAt(index, t(1.5), false).length === 0, 'captions hidden')

check(M.monBounds(index).start === 0 && M.monBounds(index).end === t(8), 'default playback bounds')
const bounded = M.monBounds(index, [t(1), t(4)])
check(bounded.start === t(1) && bounded.end === t(4), 'explicit ranged bounds')
check(M.monBounds(index, [t(4), t(1)]).end === t(8), 'invalid range fallback')
check(M.monBounds(index, [t(1), t(20)]).end === t(20), 'explicit bounds can exceed project duration')
check(M.monBounds(index, ['x', t(4)]).end === t(8), 'non-finite range fallback')
check(M.monPlayStart(t(0), bounded) === t(1), 'play before range starts at range start')
check(M.monPlayStart(t(4), bounded) === t(1), 'play at range end restarts at range start')
check(M.monPlayStart(t(2), bounded) === t(2), 'play inside range keeps position')
check(M.monAdvanceTime(t(2.5), bounded, false).tick === t(2.5), 'advance inside range')
check(M.monAdvanceTime(t(4), bounded, false).ended === true && M.monAdvanceTime(t(4), bounded, false).tick === t(4), 'stop at range end')
check(M.monAdvanceTime(t(4), bounded, true).looped === true && M.monAdvanceTime(t(4), bounded, true).tick === t(1), 'loop at range end')
check(M.monAdvanceTime(t(5.5), bounded, true).tick === t(2.5), 'loop wraps overshoot')
check(M.monAdvanceTime(t(10), bounded, true).tick === t(1), 'loop after whole spans')
check(M.monAdvanceTime(t(0.5), bounded, false).tick === t(1), 'advance before range clamps start')
check(M.monAdvanceTime(t(2), { start: t(1), end: t(1) }, true).ended === true, 'empty range ends')

check(M.monIsEcho(t(2), t(2)) === true, 'echo matches reported')
check(M.monIsEcho(t(2) + 4000, t(2)) === true, 'echo tolerance covers a delayed parent commit')
check(M.monIsEcho(t(2) + 13000, t(2)) === false, 'echo outside tolerance')
check(M.monIsEcho(t(3), t(2)) === false, 'external seek is not echo')
check(M.monIsEcho(0, t(3)) === false, 'rewind while playing is not echo')
check(M.monIsEcho(t(2), t(2), 0) === true, 'exact tolerance zero')
check(M.monIsEcho(t(2) + 1, t(2), 0) === false, 'exact tolerance rejects one tick')

const key1 = M.monFrameKey(index, t(1.5), { muted: false, solo: null, hidden: false, showCaptions: true })
const key2 = M.monFrameKey(index, t(2.5), { muted: false, solo: null, hidden: false, showCaptions: true })
check(key1.includes('v:cv1') && key1.includes('ca1@ta') && key1.includes('c:c1:Bonjour'), 'frame key includes video/audio/caption')
check(key2.includes('cc1@tc') && key2.includes('c:c2:Fin'), 'frame key changes at sound and caption boundary')
check(M.monFrameKey(index, t(1.5), { muted: false, solo: null, hidden: true, showCaptions: true }).startsWith('v:-'), 'frame key hidden video')
check(!M.monFrameKey(index, t(1.5), { muted: false, solo: null, hidden: false, showCaptions: false }).includes('Bonjour'), 'frame key captions disabled')
check(M.monFrameKey(index, t(4), { muted: false, solo: null, hidden: false, showCaptions: true }) === 'v:-;a:;c:', 'frame key empty at gap')

console.log('Monitor pure logic: ' + checks + ' checks passed')
