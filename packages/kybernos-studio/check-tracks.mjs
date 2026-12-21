// Pure checks for the V7 timeline fragment. No DOM, browser or React renderer
// is started here: the fragment is evaluated only to reach its pure helpers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const source = readFileSync(fileURLToPath(new URL('./ui/tracks.js', import.meta.url)), 'utf8')
assert.equal(/^\s*(?:import|export)\s/m.test(source), false, 'the fragment must stay import/export free')
assert.ok(source.includes('.sv7 .tr-root'), 'the CSS must be scoped under .sv7')
assert.ok(source.includes('function Tracks ('), 'the Tracks component must exist')
assert.ok(source.includes("className: 'tr-row tr-trackrow'"), 'track rows must share the grid row class')
assert.ok(source.includes("getPropertyValue('--tr-label')"), 'the component must measure the CSS label width')
assert.ok(source.includes('tr-multitrack'), 'extra tracks must use the vertical-scroll layout')
assert.ok(source.includes('onDoubleClick') && source.includes('typeof inspect ==='), 'double click must select and call inspect')

const api = new Function('h', 'useState', 'useRef', 'useEffect', 'kt', 'icon', source + `
  return {
    Tracks, trTime, trFrameTicks, trQuantize, trMediaId, trAliasIds, trInfoFor, trItemFor,
    trAssetFor, trTrackList, trTone, trClipGroup, trGroupLocked, trClipKind, trClipName,
    trSpanTicks, trRulerTicks, trSnapCandidates, trSnap, trMoveStart, trTrim, trPreviewClips,
    trWaveBars, trWavePeaks, trWavePath, trFilmstripCounts, trFilmstripTimes, trWithTime,
    trErrorCode, trTicksPerSecond, trMaxTime, trMinAudioDuration
  }
`)(undefined, undefined, undefined, undefined, (fr) => fr, () => null)

const TICKS = api.trTicksPerSecond
const fps25 = { num: 25, den: 1 }
const fps2997 = { num: 30000, den: 1001 }
let passed = 0
function test (name, fn) {
  try {
    fn()
    passed++
  } catch (error) {
    console.error('FAIL ' + name)
    throw error
  }
}

test('component is a function and helpers are pure', () => {
  assert.equal(typeof api.Tracks, 'function')
  assert.equal(api.trTicksPerSecond, 240000)
  assert.equal(api.trFrameTicks(fps25), 9600)
})

test('mm:ss:ff formatting handles seconds, frames and fractional rates', () => {
  assert.equal(api.trTime(0, fps25), '00:00:00')
  assert.equal(api.trTime(240000, fps25), '00:01:00')
  assert.equal(api.trTime(240000 + 9600 * 2, fps25), '00:01:02')
  assert.equal(api.trTime(240000 * 60 + 9600 * 3, fps25), '01:00:03')
  assert.equal(api.trTime(239999, fps2997), '00:00:29')
  assert.equal(api.trTime(240000, fps2997), '00:01:00')
  assert.equal(api.trTime(-10, fps25), '00:00:00')
})

test('media aliases map sound_me_ to me_ for info, items, assets and names', () => {
  assert.equal(api.trMediaId('sound_me_abc'), 'me_abc')
  assert.equal(api.trMediaId('me_abc'), 'me_abc')
  assert.equal(api.trMediaId('sound_other'), 'sound_other')
  assert.deepEqual(api.trAliasIds('sound_me_abc'), ['sound_me_abc', 'me_abc'])
  const info = { me_abc: { duration: 2, peaks: [0.2, 0.8] } }
  assert.equal(api.trInfoFor(info, 'sound_me_abc'), info.me_abc)
  const items = [{ id: 'me_abc', name: 'Voix été', kind: 'audio' }]
  assert.equal(api.trItemFor(items, 'sound_me_abc').name, 'Voix été')
  const project = { assets: [{ id: 'me_abc', kind: 'audio', duration: 480000 }] }
  assert.equal(api.trAssetFor(project, 'sound_me_abc').id, 'me_abc')
  assert.equal(api.trClipName(project, { assetId: 'sound_me_abc' }, items), 'Voix été')
})

test('track list always exposes Video, Voice, Music and SFX plus extra audio tracks', () => {
  const project = {
    tracks: [
      { id: 'v1', kind: 'video', locked: false, muted: false, gain: 1 },
      { id: 'a1', kind: 'audio', locked: true, muted: true, gain: 0.5 },
      { id: 'a4', kind: 'audio', locked: false, muted: false, gain: 1 }
    ]
  }
  const tracks = api.trTrackList(project)
  assert.deepEqual(tracks.map(track => track.id), ['v1', 'a1', 'a2', 'a3', 'a4'])
  assert.equal(tracks[1].locked, true)
  assert.equal(tracks[1].muted, true)
  assert.equal(tracks[2].missing, true)
  assert.equal(tracks[2].role, 'music')
  assert.equal(tracks[3].missing, true)
  assert.equal(tracks[4].role, 'extra')
  assert.equal(api.trTone('video'), 'accent')
  assert.equal(api.trTone('voice'), 'voice')
  assert.equal(api.trTone('music'), 'music')
  assert.equal(api.trTone('sfx'), 'fx')
})

test('fit span is at least 30 seconds and leaves a short tail after the film', () => {
  assert.equal(api.trSpanTicks({ clips: [] }), 30 * TICKS)
  assert.equal(api.trSpanTicks({ clips: [{ start: 0, duration: 5 * TICKS }] }), 30 * TICKS)
  assert.equal(api.trSpanTicks({ clips: [{ start: 10 * TICKS, duration: 50 * TICKS }] }), 62 * TICKS)
})

test('graduated ruler has bounded labels and minor ticks', () => {
  const ruler = api.trRulerTicks(30 * TICKS, 600, fps25)
  assert.equal(ruler.step, 5 * TICKS)
  assert.equal(ruler.major.length, 7)
  assert.equal(ruler.minor.length, 24)
  assert.equal(ruler.major[0].label, '00:00:00')
  assert.equal(ruler.major[1].label, '00:05:00')
  assert.equal(ruler.major.at(-1).pct, 100)
  assert.equal(ruler.minor[0].pct > 0 && ruler.minor[0].pct < ruler.major[1].pct, true)
  const short = api.trRulerTicks(2 * TICKS, 600, fps25)
  assert.ok(short.step >= short.major[1].ticks)
  assert.ok(short.major.length <= 500)
})

test('snap chooses the closest edge and respects the threshold', () => {
  assert.equal(api.trSnap(100, [0, 110], 20), 110)
  assert.equal(api.trSnap(100, [0, 110], 5), 100)
  assert.equal(api.trSnap(100, [90, 110], 20), 90)
  assert.equal(api.trSnap(100, [100], 0), 100)
  assert.equal(api.trSnap(100, [101], 0), 100)
})

test('move clamps at zero and keeps video on the frame grid', () => {
  const project = {
    fps: fps25,
    tracks: [
      { id: 'v1', kind: 'video' },
      { id: 'a1', kind: 'audio' }
    ],
    assets: [{ id: 'v', kind: 'video', duration: 10 * TICKS }],
    clips: []
  }
  const video = { id: 'cv', trackId: 'v1', assetId: 'v', start: 2 * TICKS, duration: 4 * TICKS, offset: 0, linkedId: null }
  const audio = { id: 'ca', trackId: 'a1', assetId: 'sound_me_a', start: 2 * TICKS, duration: 4 * TICKS, offset: 0, linkedId: null }
  project.clips = [video, audio]
  assert.equal(api.trMoveStart(project, video, 10000), 9600)
  assert.equal(api.trMoveStart(project, video, -5), 0)
  const far = api.trMoveStart(project, video, api.trMaxTime)
  assert.equal(far % 9600, 0)
  assert.ok(far + video.duration <= api.trMaxTime)
  assert.equal(api.trMoveStart(project, audio, 10001), 10001)
  const linked = { ...audio, id: 'cl', linkedId: 'cv2', trackId: 'a1' }
  const peer = { ...video, id: 'cv2', linkedId: 'cl' }
  const linkedProject = { ...project, clips: [linked, peer] }
  assert.equal(api.trMoveStart(linkedProject, linked, 10000), 9600)
  assert.deepEqual(api.trSnapCandidates({ ...project, clips: [video] }, video), [0])
  assert.equal(api.trSnapCandidates(project, video).includes(audio.start), true)
})

test('trim clamps source bounds, minimum duration and video frames', () => {
  const project = {
    fps: fps25,
    tracks: [
      { id: 'v1', kind: 'video', locked: false, muted: false, gain: 1 },
      { id: 'a1', kind: 'audio', locked: false, muted: false, gain: 1 }
    ],
    assets: [
      { id: 'v', kind: 'video', duration: 10 * TICKS },
      { id: 'me_a', kind: 'audio', duration: 10 * TICKS }
    ],
    clips: []
  }
  const video = { id: 'cv', trackId: 'v1', assetId: 'v', start: 2 * TICKS, duration: 4 * TICKS, offset: 1 * TICKS, linkedId: null }
  const audio = { id: 'ca', trackId: 'a1', assetId: 'sound_me_a', start: 2 * TICKS, duration: 4 * TICKS, offset: 1 * TICKS, linkedId: null }
  project.clips = [video, audio]
  assert.deepEqual(api.trTrim(project, audio, 'right', 5 * TICKS), { start: 2 * TICKS, duration: 9 * TICKS })
  assert.deepEqual(api.trTrim(project, audio, 'right', 100 * TICKS), { start: 2 * TICKS, duration: 9 * TICKS })
  assert.deepEqual(api.trTrim(project, audio, 'left', -2 * TICKS), { start: 1 * TICKS, duration: 5 * TICKS })
  assert.deepEqual(api.trTrim(project, audio, 'left', 100 * TICKS), { start: 2 * TICKS + 4 * TICKS - api.trMinAudioDuration, duration: api.trMinAudioDuration })
  assert.equal(api.trTrim(project, audio, 'right', 10000).duration % 1, 0)
  assert.deepEqual(api.trTrim(project, video, 'left', 10000), { start: 2 * TICKS + 9600, duration: 4 * TICKS - 9600 })
  assert.deepEqual(api.trTrim(project, video, 'right', 10000), { start: 2 * TICKS, duration: 4 * TICKS + 9600 })
  assert.equal(api.trTrim(project, video, 'left', 0).start, 2 * TICKS)
  const linkedAudio = { ...audio, id: 'ca2', linkedId: 'cv2' }
  const linkedVideo = { ...video, id: 'cv2', linkedId: 'ca2' }
  const linkedProject = { ...project, clips: [linkedAudio, linkedVideo] }
  assert.deepEqual(api.trTrim(linkedProject, linkedAudio, 'left', 9600), { start: 2 * TICKS + 9600, duration: 4 * TICKS - 9600 })
  assert.equal(api.trGroupLocked(project, video), false)
  assert.equal(api.trGroupLocked({ ...project, tracks: project.tracks.map(track => track.id === 'a1' ? { ...track, locked: true } : track) }, linkedAudio), true)
})

test('live preview applies move and trim to both linked clips only', () => {
  const project = {
    fps: fps25,
    tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }],
    assets: [],
    clips: [
      { id: 'v', trackId: 'v1', start: 2 * TICKS, duration: 4 * TICKS, offset: 1 * TICKS, linkedId: 'a' },
      { id: 'a', trackId: 'a1', start: 2 * TICKS, duration: 4 * TICKS, offset: 3 * TICKS, linkedId: 'v' },
      { id: 'other', trackId: 'a1', start: 8 * TICKS, duration: TICKS, offset: 0, linkedId: null }
    ]
  }
  const moved = api.trPreviewClips(project, { id: 'v', kind: 'move', start: 3 * TICKS, duration: 4 * TICKS })
  assert.equal(moved[0].start, 3 * TICKS)
  assert.equal(moved[1].start, 3 * TICKS)
  assert.equal(moved[1].offset, 3 * TICKS)
  assert.equal(moved[2].start, 8 * TICKS)
  const trimmed = api.trPreviewClips(project, { id: 'v', kind: 'trim-left', start: 1 * TICKS, duration: 5 * TICKS })
  assert.equal(trimmed[0].start, 1 * TICKS)
  assert.equal(trimmed[0].duration, 5 * TICKS)
  assert.equal(trimmed[0].offset, 0)
  assert.equal(trimmed[1].start, 1 * TICKS)
  assert.equal(trimmed[1].duration, 5 * TICKS)
  assert.equal(trimmed[1].offset, 2 * TICKS)
  assert.equal(trimmed[2].duration, TICKS)
})

test('waveform uses real peaks for the visible slice and never invents data', () => {
  const peaks = [0, 0.5, 1, 0.5]
  assert.deepEqual(api.trWavePeaks(peaks, 0, TICKS, 1, 4), [0, 0.5, 1, 0.5])
  assert.deepEqual(api.trWavePeaks(peaks, 0, 2 * TICKS, 2, 2), [0.5, 1])
  assert.deepEqual(api.trWavePeaks(peaks, 2 * TICKS, TICKS, 1, 4), [])
  assert.deepEqual(api.trWavePeaks(null, 0, TICKS, 1, 4), [])
  const path = api.trWavePath([0, 0.5, 1])
  assert.equal((path.match(/M/g) || []).length, 3)
  assert.ok(path.endsWith('Z'))
  assert.equal(api.trWavePath([]), '')
  assert.equal(api.trWaveBars(300), 96)
  assert.equal(api.trWaveBars(10), 20)
})

test('filmstrip budget is bounded and preview URLs target real source times', () => {
  const clips = Array.from({ length: 50 }, (_, i) => ({ id: 'c' + i, duration: 10 * TICKS }))
  const counts = api.trFilmstripCounts(clips, 1000, 500 * TICKS, 24, 6)
  const total = Array.from(counts.values()).reduce((sum, value) => sum + value, 0)
  assert.ok(total <= 24)
  assert.ok(Array.from(counts.values()).every(value => value >= 1 && value <= 6))
  const long = api.trFilmstripCounts([{ id: 'long', duration: 500 * TICKS }], 10000, 500 * TICKS, 24, 6)
  assert.equal(long.get('long'), 6)
  const times = api.trFilmstripTimes({ offset: TICKS, duration: 4 * TICKS }, 4)
  assert.deepEqual(times, [1.5, 2.5, 3.5, 4.5])
  assert.ok(times.every(seconds => seconds >= 1 && seconds <= 5))
  assert.equal(api.trWithTime('http://localhost/media?id=1#old', 2.5), 'http://localhost/media?id=1#t=2.500')
  assert.equal(api.trWithTime('', 2.5), '')
})

test('clip kind and error codes are explicit', () => {
  const project = { assets: [{ id: 'me_img', kind: 'image', duration: 5 * TICKS }], tracks: [{ id: 'v1', kind: 'video' }, { id: 'a1', kind: 'audio' }] }
  assert.equal(api.trClipKind(project, { trackId: 'v1', assetId: 'me_img' }, []), 'image')
  assert.equal(api.trClipKind(project, { trackId: 'a1', assetId: 'sound_me_audio' }, []), 'audio')
  assert.equal(api.trClipKind(project, { trackId: 'v1', assetId: 'unknown' }, []), 'video')
  assert.equal(api.trErrorCode(new Error('locked')), 'locked')
  assert.equal(api.trErrorCode({ code: 'stale_revision' }), 'stale_revision')
  assert.equal(api.trErrorCode('failed'), 'failed')
})

console.log('Tracks: ' + passed + ' pure checks passed')
