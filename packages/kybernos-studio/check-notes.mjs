// Pure logic and source checks for the notes, captions and grade panel fragment.
// No React, DOM or browser APIs are executed here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./ui/notes.js', import.meta.url), 'utf8')
const start = source.indexOf('// nt-pure:start')
const end = source.indexOf('// nt-pure:end')
assert.ok(start >= 0 && end > start, 'pure helper markers are present')
const pure = source.slice(start, end)
const exported = [
  'NT_TICKS', 'NT_ASPECTS', 'NT_BOX_UNITS', 'NT_DRAG_EPS', 'NT_POINT_BOX', 'NT_NOTE_TEXT', 'NT_CAPTION_TEXT',
  'ntClamp', 'ntNumeric', 'ntTicks', 'ntParseSeconds', 'ntSecondsInput', 'ntClock', 'ntBox', 'ntStrictBox',
  'ntSaveBox', 'ntUnitPair', 'ntPoint', 'ntGesture', 'ntAspect', 'ntGrade', 'ntSameGrade', 'ntNote', 'ntCaption',
  'ntMeta', 'ntMetaKey', 'ntTimedDraft', 'ntDraftFromTimed', 'ntSpanLabel', 'ntNextId', 'ntUpsert', 'ntRemove',
  'ntByTime', 'ntClipValues'
]
const P = new Function('"use strict";\n' + pure + '\nreturn { ' + exported.join(', ') + ' }')()
let passed = 0
let failed = 0
function check (label, fn) {
  try {
    fn()
    passed += 1
  } catch (error) {
    failed += 1
    console.log('FAIL ' + label + ' — ' + (error?.message || error))
  }
}

check('fragment compiles with the declared build(React) helpers and has no module syntax', () => {
  new Function('h', 'useState', 'useRef', 'useEffect', 'kt', 'icon', source)
  assert.equal(/^\s*(import|export)\b/m.test(source), false)
  assert.match(source, /function NoteLayer\s*\(/)
  assert.match(source, /function ReviewPane\s*\([^)]*\bonBox\b/)
})

check('defaults are complete and immutable', () => {
  const defaults = {
    notes: [], captions: [],
    grade: { brightness: 100, contrast: 100, saturation: 100 },
    aspect: '16:9'
  }
  assert.deepEqual(P.ntMeta(undefined), defaults)
  assert.deepEqual(P.ntMeta(null), defaults)
  assert.deepEqual(P.ntMeta({ notes: 'bad', captions: null, grade: 4, aspect: 'wide' }), defaults)
  assert.equal(P.ntMetaKey(undefined), P.ntMetaKey(defaults))
})

check('grade clamps percentages without mutating and comparisons use normalized values', () => {
  assert.deepEqual(P.ntGrade({ brightness: 0, contrast: 200, saturation: 150.6 }), { brightness: 0, contrast: 200, saturation: 151 })
  assert.deepEqual(P.ntGrade({ brightness: '-5', contrast: '201', saturation: '50' }), { brightness: 0, contrast: 200, saturation: 50 })
  assert.deepEqual(P.ntGrade({ brightness: 120 }), { brightness: 120, contrast: 100, saturation: 100 })
  assert.equal(P.ntSameGrade({ brightness: 100 }, null), true)
  assert.equal(P.ntSameGrade({ brightness: 101 }, null), false)
  assert.equal(P.ntAspect('9:16'), '9:16')
  assert.equal(P.ntAspect('4:3'), '16:9')
})

check('boxes clamp to the frame and points become positive clamped boxes', () => {
  assert.deepEqual(P.ntBox([0.1, 0.2, 0.3, 0.4]), [0.1, 0.2, 0.3, 0.4])
  assert.deepEqual(P.ntBox([0.8, 0.8, 0.5, 0.5]), [0.8, 0.8, 0.2, 0.2])
  assert.deepEqual(P.ntBox([-0.2, 0.2, 0.5, 0.5]), [0, 0.2, 0.5, 0.5])
  assert.deepEqual(P.ntBox([0.25, 0.75, 0, 0]), [0.25, 0.75, 0, 0])
  assert.equal(P.ntStrictBox([0.25, 0.75, 0, 0]), null)
  assert.equal(P.ntBox([0.2, 0.2, 0.3]), null)
  assert.equal(P.ntBox([0.2, 'x', 0.3, 0.4]), null)
  const center = P.ntSaveBox([0.25, 0.75, 0, 0])
  assert.deepEqual(center, [0.24, 0.74, 0.02, 0.02])
  assert.ok(P.ntStrictBox(center))
  assert.deepEqual(P.ntSaveBox([0, 1, 0, 0]), [0, 0.98, 0.02, 0.02])
  assert.deepEqual(P.ntSaveBox([1, 0, 0, 0]), [0.98, 0, 0.02, 0.02])
  assert.deepEqual(P.ntSaveBox([0.2, 0.3, 0.25, 0.1]), [0.2, 0.3, 0.25, 0.1])
  assert.equal(P.ntSaveBox(null), null)
  assert.equal(P.ntSaveBox([0.2, 0.2, 0.2]), null)
})

check('pointer positions normalize and clamp inside the display rectangle', () => {
  const rect = { left: 10, top: 20, width: 200, height: 100 }
  assert.deepEqual(P.ntPoint(60, 45, rect), [0.25, 0.25])
  assert.deepEqual(P.ntPoint(0, 0, rect), [0, 0])
  assert.deepEqual(P.ntPoint(999, 999, rect), [1, 1])
  assert.equal(P.ntPoint(10, 10, { left: 0, top: 0, width: 0, height: 10 }), null)
  assert.equal(P.ntPoint(10, 10, null), null)
})

check('click and drag gestures always produce positive boxes inside the frame', () => {
  const click = P.ntGesture([0.5, 0.5], [0.5, 0.5])
  assert.deepEqual(click, [0.49, 0.49, 0.02, 0.02])
  assert.ok(P.ntStrictBox(click))
  assert.deepEqual(P.ntGesture([0, 1], [0, 1]), [0, 0.98, 0.02, 0.02])
  assert.deepEqual(P.ntGesture([0.2, 0.3], [0.6, 0.8]), [0.2, 0.3, 0.4, 0.5])
  assert.deepEqual(P.ntGesture([0.6, 0.8], [0.2, 0.3]), [0.2, 0.3, 0.4, 0.5])
  const horizontal = P.ntGesture([0.2, 0.4], [0.6, 0.4])
  assert.equal(horizontal[0], 0.2)
  assert.equal(horizontal[1], 0.39)
  assert.equal(horizontal[2], 0.4)
  assert.equal(horizontal[3], 0.02)
  assert.ok(P.ntStrictBox(horizontal))
  assert.equal(P.ntGesture([0.2, 0.2], null), null)
})

check('timestamps convert between ticks, seconds and clock labels', () => {
  assert.equal(P.ntTicks(240000), 240000)
  assert.equal(P.ntTicks(-2), 0)
  assert.equal(P.ntParseSeconds('1,5'), 360000)
  assert.equal(P.ntParseSeconds('0'), 0)
  assert.equal(P.ntParseSeconds('-1'), null)
  assert.equal(P.ntParseSeconds(''), null)
  assert.equal(P.ntParseSeconds('abc'), null)
  assert.equal(P.ntSecondsInput(360000), '1.5')
  assert.equal(P.ntClock(0), '00:00.0')
  assert.equal(P.ntClock(360000), '00:01.5')
  assert.equal(P.ntClock(61.3 * 240000), '01:01.3')
  assert.equal(P.ntClock(3601 * 240000), '01:00:01.0')
  assert.deepEqual(P.ntDraftFromTimed({ text: 'x', at: 240000, end: 720000 }), { text: 'x', at: '1', end: '3' })
  assert.deepEqual(P.ntDraftFromTimed(null), { text: '', at: '0', end: '0' })
})

check('timed draft validation trims text, checks ranges and enforces limits', () => {
  assert.deepEqual(P.ntTimedDraft({ text: '  hello  ', at: '1.5', end: '' }), { ok: true, text: 'hello', at: 360000, end: 360000 })
  assert.deepEqual(P.ntTimedDraft({ text: 'hello', at: '1', end: '3' }), { ok: true, text: 'hello', at: 240000, end: 720000 })
  assert.equal(P.ntTimedDraft({ text: 'hello', at: '3', end: '1' }).error, 'range')
  assert.equal(P.ntTimedDraft({ text: '   ', at: '0', end: '1' }).error, 'text')
  assert.equal(P.ntTimedDraft({ text: 'hello', at: '-1', end: '1' }).error, 'start')
  assert.equal(P.ntTimedDraft({ text: 'hello', at: '0', end: 'x' }).error, 'end')
  assert.equal(P.ntTimedDraft({ text: 'a'.repeat(4001), at: '0', end: '1' }).error, 'long')
  assert.equal(P.ntTimedDraft({ text: 'a'.repeat(4000), at: '0', end: '1' }).ok, true)
  assert.equal(P.ntTimedDraft({ text: 'a'.repeat(1001), at: '0', end: '1' }, 1000).error, 'long')
  assert.equal(P.ntTimedDraft({ text: 'hello', at: '1,25', end: '1,5' }).at, 300000)
})

check('notes and captions normalize exact keys, boxes and identifiers', () => {
  const note = P.ntNote({
    id: 'note_1', text: 'Watch', at: 240000, end: 480000,
    clipId: 'clip_7', box: [0.5, 0.5, 0, 0], resolved: true, ignored: 'x'
  })
  assert.deepEqual(note, {
    id: 'note_1', text: 'Watch', at: 240000, end: 480000,
    clipId: 'clip_7', box: [0.49, 0.49, 0.02, 0.02], resolved: true
  })
  assert.deepEqual(Object.keys(note), ['id', 'text', 'at', 'end', 'clipId', 'box', 'resolved'])
  assert.equal(P.ntNote({ id: 'bad id', text: 'x', at: 0, end: 0 }), null)
  assert.equal(P.ntNote({ id: 'note_2', text: '', at: 0, end: 0 }), null)
  assert.equal(P.ntNote({ id: 'note_2', text: 'a'.repeat(4001), at: 0, end: 0 }), null)
  assert.equal(P.ntNote({ id: 'note_2', text: 'x', at: 0, end: 0, resolved: 1 }).resolved, false)
  assert.equal(P.ntNote({ id: 'note_2', text: 'x', at: 0, end: 0, clipId: '' }).clipId, null)
  const caption = P.ntCaption({ id: 'cap_1', text: 'Hello', at: 240000, end: 720000, extra: true })
  assert.deepEqual(caption, { id: 'cap_1', text: 'Hello', at: 240000, end: 720000 })
  assert.deepEqual(Object.keys(caption), ['id', 'text', 'at', 'end'])
  assert.equal(P.ntCaption({ id: 'c', text: 'a'.repeat(1001), at: 0, end: 0 }), null)
})

check('meta normalization is pure, deduplicates ids and changes keys with content', () => {
  const input = {
    notes: [
      { id: 'n1', text: 'One', at: 240000, end: 240000, clipId: null, box: null, resolved: false },
      { id: 'n1', text: 'Duplicate', at: 0, end: 0, clipId: null, box: null, resolved: false },
      { id: 'n2', text: 'Two', at: 480000, end: 240000, clipId: null, box: [0.1, 0.1, 0.2, 0.2], resolved: true }
    ],
    captions: [
      { id: 'c1', text: 'Hello', at: 0, end: 240000 },
      { id: 'c1', text: 'Duplicate', at: 0, end: 240000 }
    ],
    grade: { brightness: 110 },
    aspect: '1:1',
    favorites: ['m1']
  }
  const snapshot = JSON.parse(JSON.stringify(input))
  const meta = P.ntMeta(input)
  assert.deepEqual(input, snapshot)
  assert.deepEqual(Object.keys(meta), ['notes', 'captions', 'grade', 'aspect'])
  assert.equal(meta.notes.length, 2)
  assert.equal(meta.notes[1].end, 480000)
  assert.equal(meta.captions.length, 1)
  assert.equal(meta.grade.brightness, 110)
  assert.equal(meta.aspect, '1:1')
  assert.notEqual(P.ntMetaKey(input), P.ntMetaKey({ ...input, grade: { brightness: 120 } }))
  assert.equal(P.ntMetaKey({ aspect: '1:1' }), P.ntMetaKey({ aspect: '1:1', notes: [], captions: [] }))
})

check('ids avoid collisions and CRUD helpers do not mutate their inputs', () => {
  const first = P.ntNextId('note', [], 1700000000000)
  assert.match(first, /^nt_note_[a-z0-9]+$/)
  assert.ok(first.length <= 96 && /^[A-Za-z0-9_-]{1,96}$/.test(first))
  assert.equal(P.ntNextId('note', [{ id: first }], 1700000000000), first + '_2')
  assert.match(P.ntNextId('caption', [], 1), /^nt_cap_1$/)
  const notes = [
    { id: 'b', text: 'Two', at: 480000 },
    { id: 'a', text: 'One', at: 240000 }
  ]
  const snapshot = JSON.parse(JSON.stringify(notes))
  const updated = P.ntUpsert(notes, { id: 'a', text: 'Changed', at: 240000 })
  assert.equal(updated.length, 2)
  assert.equal(updated[1].text, 'Changed')
  assert.deepEqual(notes, snapshot)
  assert.equal(P.ntUpsert(notes, { id: 'c', text: 'New', at: 0 }).length, 3)
  assert.deepEqual(P.ntRemove(notes, 'a').map(n => n.id), ['b'])
  assert.deepEqual(notes, snapshot)
  assert.deepEqual(P.ntByTime(notes).map(n => n.id), ['a', 'b'])
  assert.deepEqual(notes, snapshot)
  assert.equal(P.ntByTime([{ id: 'b', at: 0 }, { id: 'a', at: 0 }])[0].id, 'a')
  assert.deepEqual(P.ntClipValues(null, null), [null])
  assert.deepEqual(P.ntClipValues('clip1', 'clip1'), [null, 'clip1'])
  assert.deepEqual(P.ntClipValues('clip1', 'clip2'), [null, 'clip1', 'clip2'])
})

check('span labels show point notes once and ranges with an arrow', () => {
  assert.equal(P.ntSpanLabel({ at: 240000, end: 240000 }), '00:01.0')
  assert.equal(P.ntSpanLabel({ at: 240000, end: 720000 }), '00:01.0 → 00:03.0')
})

check('fragment never sends metadata or notes and only copies drafts explicitly', () => {
  assert.match(source, /\.clipboard\.writeText\(/)
  assert.match(source, /onBox\?\.\(note\.box\)/)
  assert.match(source, /onBox\?\.\(nextNote\.box\)/)
  assert.equal(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|sendMessage|\.send\s*\(/.test(source), false)
  assert.equal(/\bpreviewGrade\?\.\(null\)|previewRef\.current\?\.\(null\)/.test(source), true)
  assert.equal((source.match(/nt-pure:start/g) || []).length, 1)
  assert.equal((source.match(/nt-pure:end/g) || []).length, 1)
})

console.log(`notes fragment: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exitCode = 1
