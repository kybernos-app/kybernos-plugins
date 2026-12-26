import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_TIME, META_MAX_BYTES, META_MAX_NOTES, TICKS, validateProject } from './core/model.mjs'
import { applyEdits, createProject, previewEdits, proposalTypes } from './core/timeline.mjs'
import { createStudioHost } from './studio-host.mjs'

const fps = { num: 24, den: 1 }
const f = TICKS / fps.num
const cmd = (type, id, rest = {}) => ({ type, id, ...rest })
const place = (id, assetId, trackId, start, duration) => cmd('clip.place', id, {
  assetId, trackId, start, offset: 0, duration
})
const lock = (trackId, locked) => cmd('track.lock', trackId, { locked })
const mediaAssets = [
  { id: 'video', kind: 'video', duration: 20 * TICKS },
  { id: 'sound', kind: 'audio', duration: 20 * TICKS },
  { id: 'image', kind: 'image', duration: 60 * TICKS }
]
const empty = createProject({ id: 'p', title: 'Base', fps, assets: mediaAssets })
const p = applyEdits(empty, [
  place('first', 'video', 'v1', 0, 4 * f),
  place('firstSound', 'sound', 'a1', 0, 4 * f),
  cmd('clip.link', 'first', { otherId: 'firstSound' }),
  place('second', 'video', 'v1', 4 * f, 6 * f),
  place('secondSound', 'sound', 'a1', 4 * f, 6 * f),
  cmd('clip.link', 'second', { otherId: 'secondSound' }),
  place('third', 'video', 'v1', 10 * f, 2 * f)
])

const reject = (state, code, ...commands) => {
  const before = structuredClone(state)
  assert.throws(() => applyEdits(state, commands), { code })
  assert.deepEqual(state, before)
}

// Manual assets, including the audio side of a video and the full image duration.
{
  const alias = 'sound_me_' + '1'.repeat(32)
  assert.deepEqual(applyEdits(empty, [
    cmd('asset.add', alias, { kind: 'audio', duration: 4 * TICKS }),
    cmd('asset.add', 'still', { kind: 'image', duration: MAX_TIME }),
    cmd('clip.place', 'stillClip', {
      assetId: 'still', trackId: 'v1', start: 0, offset: 0, duration: MAX_TIME
    })
  ]).assets.filter(a => a.id === alias || a.id === 'still'), [
    { id: alias, kind: 'audio', duration: 4 * TICKS },
    { id: 'still', kind: 'image', duration: MAX_TIME }
  ])
  reject(empty, 'duplicate_id', cmd('asset.add', 'video', { kind: 'video', duration: TICKS }))
  reject(empty, 'invalid_asset', cmd('asset.add', 'wrong', { kind: 'text', duration: TICKS }))
  reject(empty, 'invalid_time', cmd('asset.add', 'late', { kind: 'video', duration: MAX_TIME + 1 }))
  assert.throws(() => previewEdits(empty, [cmd('asset.add', 'x', { kind: 'video', duration: TICKS })]), { code: 'unsupported_command' })
}

// Optional metadata, strict schema and whole replacement.
const meta = {
  notes: [
    { id: 'n1', text: 'Hello\nworld', at: 0, end: 2 * f, clipId: 'first', box: [0.1, 0.2, 0.3, 0.4], resolved: false },
    { id: 'n2', text: 'Point', at: f, end: f, clipId: null, box: null, resolved: true }
  ],
  captions: [{ id: 'c1', text: 'Bonjour', at: 0, end: 2 * f }],
  favorites: ['me_' + 'a'.repeat(32)],
  grade: { brightness: 100, contrast: 120, saturation: 80 },
  aspect: '16:9'
}
{
  const withMeta = applyEdits(p, [cmd('project.meta', 'p', { meta })])
  assert.deepEqual(withMeta.meta, meta)
  assert.equal(p.meta, undefined)
  assert.deepEqual(applyEdits(withMeta, [cmd('project.meta', 'p', { meta: {} })]).meta, {})
  assert.deepEqual(applyEdits(withMeta, [cmd('project.meta', 'p', {
    meta: { grade: { brightness: 20 }, aspect: '9:16' }
  })]).meta, { grade: { brightness: 20 }, aspect: '9:16' })
  assert.deepEqual(applyEdits(withMeta, [cmd('project.meta', 'p', {
    meta: { grade: {}, aspect: '1:1' }
  })]).meta, { grade: {}, aspect: '1:1' })
  assert.throws(() => applyEdits(withMeta, [cmd('project.meta', 'other', { meta })]), { code: 'wrong_project' })
  assert.throws(() => previewEdits(p, [cmd('project.meta', 'p', { meta })]), { code: 'unsupported_command' })
  const note = meta.notes[0]
  const badMeta = (value, code = 'invalid_meta') => reject(withMeta, code, cmd('project.meta', 'p', { meta: value }))
  for (const value of [null, [], 'bad', { unknown: true }, { notes: null }, { notes: Array(META_MAX_NOTES + 1) }]) badMeta(value)
  for (const value of [
    { notes: [{ ...note, extra: 1 }] },
    { notes: [{ ...note, extra: undefined }] },
    { notes: [{ ...note, text: '' }] },
    { notes: [{ ...note, text: 'x'.repeat(4001) }] },
    { notes: [{ ...note, text: 'bad\0text' }] },
    { notes: [{ ...note, at: 2 * f, end: f }] },
    { notes: [{ ...note, box: [0.8, 0, 0.3, 0.1] }] },
    { notes: [{ ...note, box: [0, 0, 0, 1] }] },
    { notes: [{ ...note, box: [0, 0, 1] }] },
    { notes: [{ ...note, resolved: 1 }] },
    { notes: [{ ...note, clipId: 4 }] },
    { captions: [{ id: 'c', text: '', at: 0, end: 1 }] },
    { captions: [{ id: 'c', text: 'x'.repeat(1001), at: 0, end: 1 }] },
    { captions: [{ id: 'c', text: 'x', at: 1, end: 0 }] },
    { captions: [{ id: 'c', text: 'x', at: 0, end: 1, extra: true }] },
    { favorites: 'me_x' },
    { grade: null },
    { grade: { brightness: 2.5 } },
    { grade: { contrast: 201 } },
    { grade: { saturation: -1 } },
    { grade: { brightness: 100, exposure: 10 } },
    { grade: { brightness: () => 100 } },
    { aspect: '4:3' }
  ]) badMeta(value)
  badMeta({ notes: [note, note] }, 'duplicate_id')
  badMeta({ captions: [{ id: 'c', text: 'a', at: 0, end: 1 }, { id: 'c', text: 'b', at: 0, end: 1 }] }, 'duplicate_id')
  badMeta({ favorites: ['me_a', 'me_a'] }, 'duplicate_id')
  badMeta({ notes: [{ ...note, at: -1 }] }, 'invalid_time')
  badMeta({ notes: [{ ...note, end: -1 }] }, 'invalid_time')
  badMeta({ notes: [{ ...note, clipId: 'bad id' }] }, 'invalid_id')
  badMeta({ favorites: ['bad id'] }, 'invalid_id')
  const large = { captions: Array.from({ length: 2000 }, (_, i) => ({ id: 'c' + i, text: 'x'.repeat(1000), at: 0, end: 1 })) }
  assert.ok(Buffer.byteLength(JSON.stringify(large)) > META_MAX_BYTES)
  badMeta(large)
}

// Manual swap keeps adjacency with differing clip lengths and moves linked partners.
{
  const swapped = applyEdits(p, [cmd('clip.swap', 'first', { otherId: 'second' })])
  const rows = swapped.clips.map(c => [c.id, c.start / f, c.duration / f, c.linkedId])
  assert.deepEqual(rows, [
    ['first', 6, 4, 'firstSound'],
    ['firstSound', 6, 4, 'first'],
    ['second', 0, 6, 'secondSound'],
    ['secondSound', 0, 6, 'second'],
    ['third', 10, 2, null]
  ])
  assert.deepEqual(applyEdits(swapped, [cmd('clip.swap', 'first', { otherId: 'second' })]), p)
  assert.equal(validateProject(swapped), swapped)
  assert.throws(() => previewEdits(p, [cmd('clip.swap', 'first', { otherId: 'second' })]), { code: 'unsupported_command' })
  reject(p, 'invalid_swap', cmd('clip.swap', 'first', { otherId: 'third' }))
  reject(p, 'invalid_swap', cmd('clip.swap', 'first', { otherId: 'first' }))
  reject(p, 'invalid_swap', cmd('clip.swap', 'firstSound', { otherId: 'secondSound' }))
  reject(p, 'locked', lock('v1', true), cmd('clip.swap', 'first', { otherId: 'second' }))
  reject(p, 'locked', lock('a1', true), cmd('clip.swap', 'first', { otherId: 'second' }))
  const locked = applyEdits(p, [lock('v1', true)])
  reject(locked, 'locked', cmd('clip.swap', 'first', { otherId: 'second' }))
  // Unlinked secondSound stays at 4f-10f while firstSound would move to 6f-10f.
  const crowded = applyEdits(p, [cmd('clip.unlink', 'second')])
  reject(crowded, 'overlap', cmd('clip.swap', 'first', { otherId: 'second' }))
}

// Portable restore validates snapshots, requires the same project and cannot edit locked tracks.
{
  const old = applyEdits(p, [cmd('project.rename', 'p', { title: 'Old' }), cmd('project.meta', 'p', { meta: { aspect: '1:1' } })])
  const current = applyEdits(p, [cmd('project.rename', 'p', { title: 'Current' }), cmd('project.meta', 'p', { meta: { aspect: '16:9' } })])
  const restored = applyEdits(current, [cmd('project.restore', 'p', { project: old })])
  assert.deepEqual(restored, old)
  assert.notEqual(restored, old)
  const legacy = applyEdits(current, [cmd('project.restore', 'p', { project: p })])
  assert.equal(Object.hasOwn(legacy, 'meta'), false)
  assert.throws(() => previewEdits(current, [cmd('project.restore', 'p', { project: old })]), { code: 'unsupported_command' })
  reject(current, 'wrong_project', cmd('project.restore', 'p', { project: { ...old, id: 'other' } }))
  reject(current, 'unsupported_version', cmd('project.restore', 'p', { project: { ...old, version: 2 } }))
  const missingTracks = structuredClone(old)
  delete missingTracks.tracks
  reject(current, 'invalid_fields', cmd('project.restore', 'p', { project: missingTracks }))
  reject(current, 'invalid_link', cmd('project.restore', 'p', { project: { ...old, clips: old.clips.slice(1) } }))

  const first = applyEdits(empty, [
    place('vclip', 'video', 'v1', 0, 4 * f),
    place('aclip', 'sound', 'a1', 0, 4 * f),
    cmd('clip.link', 'vclip', { otherId: 'aclip' })
  ])
  const locked = applyEdits(first, [lock('a1', true)])
  const unlockedTarget = applyEdits(locked, [lock('a1', false)])
  const noAudioTarget = applyEdits(first, [
    cmd('clip.unlink', 'vclip'),
    cmd('clip.lift', 'aclip'),
    lock('a1', true)
  ])
  const changedGainTarget = applyEdits(first, [
    cmd('track.gain', 'a1', { gain: 0.5 }),
    lock('a1', true)
  ])
  const changedClipTarget = applyEdits(first, [
    cmd('clip.gain', 'aclip', { gain: 0.5 }),
    lock('a1', true)
  ])
  const noAudioTrackTarget = applyEdits(empty, [place('vonly', 'video', 'v1', 0, 4 * f)])
  for (const target of [unlockedTarget, noAudioTarget, changedGainTarget, changedClipTarget, noAudioTrackTarget]) {
    reject(locked, 'locked', cmd('project.restore', 'p', { project: target }))
  }
  const otherTitle = applyEdits(locked, [cmd('project.rename', 'p', { title: 'Locked but renamed' })])
  assert.equal(applyEdits(locked, [cmd('project.restore', 'p', { project: otherTitle })]).title, 'Locked but renamed')
  // An explicit unlock earlier in the same batch is not a bypass.
  assert.deepEqual(applyEdits(locked, [
    lock('a1', false),
    cmd('project.restore', 'p', { project: unlockedTarget })
  ]), unlockedTarget)
}

assert.ok(proposalTypes.every(type => !['asset.add', 'project.meta', 'project.restore', 'clip.swap'].includes(type)))

// Host editor/edit API: workspace binding, media checks, idempotency, preview and restart.
const home = mkdtempSync(join(tmpdir(), 'studio-edits-'))
let clock = 1000
const scopeOf = () => 'ws-EDIT'
let host = createStudioHost({ home, scopeOf, now: () => clock })
const make = ids => ({ action: 'create', title: 'Edited', fps, requestId: ids })
const stamp = host.scope()
const created = host.create(make('create-edited'), stamp)
const id = created.id
const request = (base, requestId, commands) => ({ action: 'edit', base, requestId, commands })
const run = (...commands) => {
  const base = host.editor(id, stamp).rev
  clock += 1
  return host.edit(id, stamp, request(base, 'r' + clock, commands))
}
const preview = commands => {
  const base = host.editor(id, stamp).rev
  return host.edit(id, stamp, { action: 'preview', base, requestId: 'p' + clock, commands })
}
const update = (action, base, requestId) => host.edit(id, stamp, { action, base, requestId })
const mp4 = (() => {
  const box = Buffer.alloc(24)
  box.writeUInt32BE(24, 0)
  box.write('ftyp', 4, 'latin1')
  box.write('isom', 8, 'latin1')
  box.writeUInt32BE(0, 12)
  box.write('isom', 16, 'latin1')
  return box
})()
const mp3 = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]), Buffer.alloc(8, 0x55)])
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)])
function addMedia (bytes, name) {
  const base = host.editor(id, stamp).rev
  const temp = host.reserveMediaUpload(id, stamp, bytes.length)
  writeFileSync(temp, bytes, { mode: 0o600 })
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const result = host.commitMediaUpload(id, stamp, { tempPath: temp, name, size: bytes.length, sha256, prefix: bytes.subarray(0, 8192) })
  assert.equal(host.editor(id, stamp).rev, base)
  return result.item
}

try {
  assert.deepEqual(host.editor(id, stamp), {
    project: { version: 1, id, title: 'Edited', fps, assets: [], tracks: [
      { id: 'v1', kind: 'video', locked: false, gain: 1, muted: false },
      { id: 'a1', kind: 'audio', locked: false, gain: 1, muted: false }
    ], clips: [] },
    rev: 0, canUndo: false, canRedo: false, updatedAt: 1000
  })
  const badStamp = 'sc_' + '0'.repeat(32)
  assert.throws(() => host.editor(id, badStamp), { code: 'workspace_changed' })
  assert.throws(() => host.editor(id, undefined), { code: 'workspace_changed' })
  assert.throws(() => host.editor('bad', stamp), { code: 'invalid_id' })
  assert.throws(() => host.editor('st_' + '0'.repeat(32), stamp), { code: 'project_not_found' })
  assert.throws(() => host.edit(id, badStamp, request(0, 'scope', [])), { code: 'workspace_changed' })
  assert.throws(() => host.edit('st_' + '0'.repeat(32), stamp, request(0, 'missing', [])), { code: 'project_not_found' })

  const video = addMedia(mp4, 'clip.mp4')
  const audio = addMedia(mp3, 'sound.mp3')
  const image = addMedia(png, 'photo.png')
  assert.equal(video.kind, 'video')
  assert.equal(audio.kind, 'audio')
  assert.equal(image.kind, 'image')

  clock = 1100
  let state = host.edit(id, stamp, request(0, 'add-video', [
    cmd('asset.add', video.id, { kind: 'video', duration: 10 * TICKS })
  ]))
  assert.equal(state.rev, 1)
  assert.equal(state.canUndo, true)
  assert.equal(state.canRedo, false)
  assert.equal(state.updatedAt, 1100)
  assert.deepEqual(state.project.assets, [{ id: video.id, kind: 'video', duration: 10 * TICKS }])
  assert.equal(host.editor(id, stamp).rev, 1)

  const aliasId = 'sound_' + video.id
  assert.throws(() => host.edit(id, stamp, request(1, 'bad-alias-kind', [
    cmd('asset.add', aliasId, { kind: 'video', duration: TICKS })
  ])), { code: 'invalid_asset' })
  assert.equal(host.editor(id, stamp).rev, 1)
  state = run(
    cmd('asset.add', aliasId, { kind: 'audio', duration: 10 * TICKS }),
    cmd('asset.add', image.id, { kind: 'image', duration: MAX_TIME })
  )
  assert.equal(state.rev, 2)

  for (const [code, commands] of [
    ['missing_media', [cmd('asset.add', 'me_' + 'f'.repeat(32), { kind: 'image', duration: TICKS })]],
    ['invalid_asset', [cmd('asset.add', audio.id, { kind: 'video', duration: TICKS })]],
    ['invalid_asset', [cmd('asset.add', 'sound_' + audio.id, { kind: 'audio', duration: TICKS })]],
    ['invalid_asset', [cmd('asset.add', 'sound_' + image.id, { kind: 'audio', duration: TICKS })]]
  ]) {
    const base = host.editor(id, stamp).rev
    assert.throws(() => host.edit(id, stamp, request(base, 'bad-' + code + clock, commands)), { code })
    assert.equal(host.editor(id, stamp).rev, base)
  }
  {
    const base = host.editor(id, stamp).rev
    assert.throws(() => host.edit(id, stamp, request(base, 'bad-favorite', [
      cmd('project.meta', id, { meta: { favorites: ['me_' + 'f'.repeat(32)] } })
    ])), { code: 'missing_media' })
    assert.equal(host.editor(id, stamp).rev, base)
  }

  state = run(cmd('asset.add', audio.id, { kind: 'audio', duration: 10 * TICKS }))
  assert.equal(state.project.assets.length, 4)
  const early = structuredClone(state.project)

  state = run(
    place('vA', video.id, 'v1', 0, 4 * f),
    place('aA', aliasId, 'a1', 0, 4 * f),
    cmd('clip.link', 'vA', { otherId: 'aA' }),
    place('vB', video.id, 'v1', 4 * f, 6 * f),
    place('aB', audio.id, 'a1', 4 * f, 6 * f),
    cmd('clip.link', 'vB', { otherId: 'aB' }),
    place('vC', video.id, 'v1', 10 * f, 2 * f)
  )
  const clips = state.project.clips.map(c => c.id).sort()
  assert.deepEqual(clips, ['aA', 'aB', 'vA', 'vB', 'vC'])

  state = run(cmd('project.meta', id, {
    meta: {
      notes: [{ id: 'note-1', text: 'Focus', at: 0, end: f, clipId: 'vA', box: [0.1, 0.2, 0.3, 0.4], resolved: false }],
      captions: [{ id: 'cap-1', text: 'Hello', at: 0, end: f }],
      favorites: [video.id, image.id],
      grade: { brightness: 105, contrast: 100, saturation: 90 },
      aspect: '9:16'
    }
  }))
  assert.deepEqual(state.project.meta.favorites, [video.id, image.id])
  assert.deepEqual(host.editor(id, stamp), state)

  clock += 1
  const beforeSwap = host.editor(id, stamp)
  const swapRequest = request(state.rev, 'swap-once', [cmd('clip.swap', 'vA', { otherId: 'vB' })])
  state = host.edit(id, stamp, swapRequest)
  assert.equal(state.rev, beforeSwap.rev + 1)
  assert.deepEqual(state.project.clips.map(c => [c.id, c.start / f, c.duration / f]), [
    ['vA', 6, 4], ['aA', 6, 4], ['vB', 0, 6], ['aB', 0, 6], ['vC', 10, 2]
  ])
  const swappedState = structuredClone(state)
  // Idempotent retry returns the same revision and snapshot.
  assert.deepEqual(host.edit(id, stamp, swapRequest), swappedState)
  assert.equal(host.editor(id, stamp).rev, swappedState.rev)
  assert.throws(() => host.edit(id, stamp, { ...swapRequest, commands: [cmd('project.rename', id, { title: 'Conflict' })] }), { code: 'request_conflict' })
  assert.throws(() => host.edit(id, stamp, request(swappedState.rev - 1, 'stale-edit', [
    cmd('project.rename', id, { title: 'Stale' })
  ])), { code: 'stale_revision' })

  // Preview computes without taking a revision or changing persisted editor state.
  const stable = host.editor(id, stamp)
  const previewed = preview([cmd('clip.gain', 'aA', { gain: 0.5 }), cmd('track.mute', 'a1', { muted: true })])
  assert.equal(previewed.project.clips.find(c => c.id === 'aA').gain, 0.5)
  assert.equal(previewed.project.tracks.find(t => t.id === 'a1').muted, true)
  assert.equal(previewed.rev, stable.rev)
  assert.equal(previewed.canUndo, stable.canUndo)
  assert.equal(previewed.canRedo, stable.canRedo)
  assert.equal(previewed.updatedAt, stable.updatedAt)
  assert.deepEqual(host.editor(id, stamp), stable)
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev, commands: [] }), { code: 'invalid_request' })
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev, requestId: 'extra', commands: [], x: 1 }), { code: 'invalid_request' })
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev, requestId: 'bad id', commands: [] }), { code: 'invalid_id' })
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev - 1, requestId: 'stale-preview', commands: [cmd('project.rename', id, { title: 'Stale preview' })] }), { code: 'stale_revision' })
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev, requestId: 'manual-preview', commands: [cmd('project.meta', id, { meta: {} })] }), { code: 'unsupported_command' })
  assert.throws(() => preview([cmd('project.rename', id, { title: 'Manual rename' })]), { code: 'unsupported_command' })
  assert.throws(() => host.edit(id, stamp, { action: 'preview', base: stable.rev, requestId: 'manual-preview-add', commands: [
    cmd('asset.add', 'me_' + 'f'.repeat(32), { kind: 'video', duration: TICKS })
  ] }), { code: 'unsupported_command' })
  assert.throws(() => preview([place('missing', 'me_' + 'f'.repeat(32), 'v1', 0, f)]), { code: 'missing_asset' })
  assert.throws(() => host.edit(id, stamp, { action: 'something', base: stable.rev, requestId: 'bad-action' }), { code: 'invalid_action' })
  assert.throws(() => host.edit(id, stamp, null), { code: 'invalid_request' })

  // Undo and redo persist across a new host instance; idempotency survives restart.
  clock += 1
  const undone = update('undo', state.rev, 'undo-swap')
  assert.equal(undone.rev, state.rev + 1)
  assert.deepEqual(undone.project, beforeSwap.project)
  assert.equal(undone.canRedo, true)
  clock += 1
  const redone = update('redo', undone.rev, 'redo-swap')
  assert.equal(redone.rev, undone.rev + 1)
  assert.deepEqual(redone.project, swappedState.project)
  assert.equal(redone.canRedo, false)
  assert.throws(() => update('undo', redone.rev - 1, 'stale-undo'), { code: 'stale_revision' })

  // Restore requires same project and imported media; locked tracks cannot be bypassed.
  {
    const current = host.editor(id, stamp)
    const missingSnapshot = structuredClone(early)
    missingSnapshot.assets.push({ id: 'me_' + 'e'.repeat(32), kind: 'video', duration: TICKS })
    assert.throws(() => host.edit(id, stamp, request(current.rev, 'restore-missing', [
      cmd('project.restore', id, { project: missingSnapshot })
    ])), { code: 'missing_media' })
    const wrongSnapshot = { ...structuredClone(early), id: 'other' }
    assert.throws(() => host.edit(id, stamp, request(current.rev, 'restore-wrong', [
      cmd('project.restore', id, { project: wrongSnapshot })
    ])), { code: 'wrong_project' })
    assert.equal(host.editor(id, stamp).rev, current.rev)
  }
  state = run(lock('a1', true))
  assert.equal(state.project.tracks.find(t => t.id === 'a1').locked, true)
  {
    const current = host.editor(id, stamp)
    assert.throws(() => host.edit(id, stamp, request(current.rev, 'restore-locked', [
      cmd('project.restore', id, { project: early })
    ])), { code: 'locked' })
    assert.equal(host.editor(id, stamp).rev, current.rev)
  }
  state = run(lock('a1', false), cmd('project.restore', id, { project: early }))
  assert.deepEqual(state.project, early)

  // A new host on the same storage keeps state and history.
  const last = host.editor(id, stamp)
  host.close()
  assert.throws(() => host.editor(id, stamp), { code: 'storage_unavailable' })
  clock += 1
  host = createStudioHost({ home, scopeOf, now: () => clock })
  assert.deepEqual(host.editor(id, stamp), last)
  assert.equal(last.canUndo, true)
  const after = update('undo', last.rev, 'undo-after-restart')
  assert.equal(after.rev, last.rev + 1)
  assert.equal(after.canRedo, true)

  // A media goes to another project without a second file, and is counted once.
  const other = host.create(make('create-other'), stamp)
  const shared = host.shareMedia(other.id, stamp, id, video.id)
  assert.deepEqual([shared.duplicate, shared.item.id, shared.item.name], [false, video.id, video.name])
  const files = [host.openMedia(id, video.id, stamp), host.openMedia(other.id, video.id, stamp)].map(m => statSync(m.path))
  assert.equal(files[0].ino, files[1].ino)
  assert.equal(files[0].nlink, 2)
  assert.equal(host.shareMedia(other.id, stamp, id, video.id).duplicate, true)
  assert.equal(host.listMedia(other.id, stamp).length, 1)
  assert.throws(() => host.shareMedia(other.id, stamp, id, 'me_' + '0'.repeat(32)), { code: 'media_not_found' })
  assert.throws(() => host.shareMedia(other.id, badStamp, id, video.id), { code: 'workspace_changed' })

  // Nothing to undo on a fresh project is a clean conflict error, not corruption.
  const fresh = host.create(make('create-empty'), stamp)
  assert.throws(() => host.edit(fresh.id, stamp, { action: 'undo', base: 0, requestId: 'empty-undo' }), { code: 'nothing_to_undo' })
  assert.equal(host.editor(fresh.id, stamp).rev, 0)
} finally {
  try { host.close() } catch { /* close is idempotent */ }
  rmSync(home, { recursive: true, force: true })
}

console.log('Studio edits: metadata, assets, swap, restore, media checks, preview, idempotency, undo/redo and restart passed')
