import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { TICKS, validateProject } from './core/model.mjs'

const source = readFileSync(new URL('./ui/portable.js', import.meta.url), 'utf8')
assert.equal(/^\s*(?:import|export)\b/m.test(source), false, 'portable fragment must not contain imports or exports')
assert.equal(/https?:\/\//i.test(source), false, 'portable fragment must not contain URLs')
assert.equal(/0x6a09e667|0x428a2f98|portableSha256Sync/.test(source), false, 'native WebCrypto SHA-256 only')

const error = code => Object.assign(new Error(code), { code })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value)

const allowedExtensions = ['.mp4', '.webm', '.mov', '.mp3', '.wav', '.m4a', '.ogg', '.jpg', '.jpeg', '.png', '.webp', '.gif']
const fileErrorMock = file => {
  if (!file.name || !file.size) return 'invalid_media'
  if (file.name.length > 255 || file.name !== file.name.trim() || /[\x00-\x1f\x7f-\x9f/\\]/.test(file.name)) return 'invalid_name'
  if (file.size > 512 * 1048576) return 'media_too_large'
  if (!allowedExtensions.some(ext => file.name.toLowerCase().endsWith(ext))) return 'unsupported_media'
  return ''
}

const state = {
  writes: [], fetches: [], uploads: [], edits: [], createdIds: [], uploadMap: new Map(),
  fetchFiles: new Map(), failFetch: new Map(), failUpload: '', failEditor: '', failCreate: ''
}
function resetState () {
  state.writes = []
  state.fetches = []
  state.uploads = []
  state.edits = []
  state.createdIds = []
  state.uploadMap = new Map()
  state.fetchFiles = new Map()
  state.failFetch = new Map()
  state.failUpload = ''
  state.failEditor = ''
  state.failCreate = ''
}
const abort = () => {
  try { return new DOMException('Aborted', 'AbortError') } catch { return Object.assign(new Error('Aborted'), { name: 'AbortError' }) }
}

async function requestMock (body, signal, scope) {
  if (signal?.aborted) throw abort()
  state.writes.push({ kind: 'create', body, scope })
  if (body?.action !== 'create') throw error('invalid_request')
  if (state.failCreate) throw error(state.failCreate)
  return {
    id: state.createdIds.shift() || 'st_' + 'd'.repeat(32),
    title: body.title,
    fps: { ...body.fps },
    rev: 0,
    clips: 0,
    duration: 0,
    updatedAt: 2000
  }
}

async function mediaRequestMock (projectId, scope, signal, file) {
  if (signal?.aborted) throw abort()
  if (!file) return { items: [] }
  if (state.failUpload) throw error(state.failUpload)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const digest = sha(bytes)
  state.uploads.push({ projectId, scope, name: file.name, bytes: bytes.slice() })
  state.writes.push({ kind: 'upload', projectId, scope, name: file.name })
  const id = state.uploadMap.get(digest) || 'me_' + digest.slice(0, 32)
  const ext = file.name.toLowerCase().split('.').pop()
  const kind = ext === 'mp4' || ext === 'webm' || ext === 'mov' ? 'video' : ext === 'png' || ext === 'jpg' ? 'image' : 'audio'
  const mime = ext === 'mp4' ? 'video/mp4' : ext === 'png' ? 'image/png' : ext === 'wav' ? 'audio/wav' : file.type
  return { item: { id, name: file.name, kind, mime, size: bytes.length, createdAt: 1 }, duplicate: false }
}

function mediaUrlMock (project, scope, id) {
  if (!project || !scope) throw error('workspace_changed')
  return '/kybernos-studio/media?project=' + encodeURIComponent(project) + '&scope=' + encodeURIComponent(scope) +
    (id ? '&id=' + encodeURIComponent(id) : '')
}

async function fetchMock (url, opts) {
  if (opts?.signal?.aborted) throw abort()
  state.fetches.push({ url, opts })
  const query = new URLSearchParams(url.split('?')[1] || '')
  assert.equal(url.split('?')[0], '/kybernos-studio/media')
  const id = query.get('id')
  if (state.failFetch.has(id)) {
    const failure = state.failFetch.get(id)
    if (failure === 'http404') return new Response('', { status: 404 })
    return new Response(failure, { status: 200 })
  }
  if (!state.fetchFiles.has(id)) return new Response('', { status: 404 })
  const bytes = state.fetchFiles.get(id)
  return new Response(bytes, { status: 200, headers: { 'content-length': String(bytes.length), 'content-type': 'application/octet-stream' } })
}

async function editorCallMock (projectId, scope, payload, signal) {
  if (signal?.aborted) throw abort()
  state.writes.push({ kind: 'edit', projectId, scope })
  state.edits.push({ projectId, scope, payload: JSON.parse(JSON.stringify(payload)) })
  if (state.failEditor) throw error(state.failEditor)
  const snapshot = payload.commands[0].project
  return { ok: true, project: snapshot, rev: 1, updatedAt: 3000, canUndo: true, canRedo: true }
}

const make = new Function(
  'h', 'kt', 'request', 'mediaRequest', 'mediaUrl', 'fileError', 'studioValidate', 'editorCall', 'fetch',
  source + '\nreturn { studioBackup, studioRestore };'
)
const api = make(
  () => null, (fr) => fr, requestMock, mediaRequestMock, mediaUrlMock, fileErrorMock,
  validateProject, editorCallMock, fetchMock
)

const bytesA = Uint8Array.from([0, 1, 2, 3, 240, 255, 65, 66, 67])
const bytesB = Uint8Array.from({ length: 257 }, (_, i) => (i * 13) & 255)
const bytesC = new TextEncoder().encode('portable image placeholder bytes')
const bytesD = new TextEncoder().encode('unused library item')
const digestA = sha(bytesA)
const digestB = sha(bytesB)
const digestC = sha(bytesC)
const digestD = sha(bytesD)
const idA = 'me_' + digestA.slice(0, 32)
const idB = 'me_' + digestB.slice(0, 32)
const idC = 'me_' + digestC.slice(0, 32)
const idD = 'me_' + digestD.slice(0, 32)
const aliasB = 'sound_' + idB
const nameA = 'clip vidéo 1.mp4'
const nameB = 'source vidéo 2.mp4'
const nameC = 'photo test.png'
const nameD = 'autre.mp4'
const item = (id, name, kind, mime, bytes) => ({ id, name, kind, mime, size: bytes.length, createdAt: 42 })
const items = [
  item(idA, nameA, 'video', 'video/mp4', bytesA),
  item(idB, nameB, 'video', 'video/mp4', bytesB),
  item(idC, nameC, 'image', 'image/png', bytesC),
  item(idD, nameD, 'video', 'video/mp4', bytesD)
]
const meta = {
  captions: [{ id: 'cap1', text: 'Bonjour été', at: 0, end: TICKS }],
  grade: { brightness: 5, contrast: 110, saturation: 90 },
  aspect: '16:9',
  notes: [{ id: 'n1', text: 'private production note', at: 0, end: TICKS, clipId: 'c1', box: null, resolved: false }],
  favorites: [idC]
}
const project = {
  version: 1,
  id: 'st_' + '1'.repeat(32),
  title: 'Essai portable été',
  fps: { num: 24, den: 1 },
  assets: [
    { id: idA, kind: 'video', duration: TICKS * 2 },
    { id: aliasB, kind: 'audio', duration: TICKS * 2 },
    { id: idC, kind: 'image', duration: TICKS * 2 }
  ],
  tracks: [
    { id: 'v1', kind: 'video', locked: false, gain: 1, muted: false },
    { id: 'a1', kind: 'audio', locked: false, gain: 1, muted: false }
  ],
  clips: [
    { id: 'c1', trackId: 'v1', assetId: idA, start: 0, offset: 0, duration: TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 },
    { id: 'c2', trackId: 'a1', assetId: aliasB, start: 0, offset: 0, duration: TICKS, linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0 }
  ],
  meta,
  history: [{ at: 1, label: 'must not travel' }],
  notes: 'top-level private note'
}
validateProject({
  version: project.version, id: project.id, title: project.title, fps: project.fps,
  assets: project.assets, tracks: project.tracks, clips: project.clips
})
validateProject({
  version: project.version, id: project.id, title: project.title, fps: project.fps,
  assets: project.assets, tracks: project.tracks, clips: project.clips,
  meta: { captions: meta.captions, grade: meta.grade, aspect: meta.aspect }
})

resetState()
state.fetchFiles = new Map([[idA, bytesA], [idB, bytesB], [idC, bytesC], [idD, bytesD]])
const blob = await api.studioBackup(project, { items }, 'scope-A', undefined)
assert.ok(blob instanceof Blob)
assert.equal(blob.type, 'application/json')
assert.ok(blob.size > 0 && blob.size <= 40 * 1024 * 1024)
const archiveText = await blob.text()
const archive = JSON.parse(archiveText)
assert.deepEqual(Object.keys(archive).sort(), ['format', 'media', 'project', 'version'])
assert.equal(archive.format, 'studio.portable')
assert.equal(archive.version, 1)
assert.deepEqual(Object.keys(archive.project).sort(), ['assets', 'clips', 'fps', 'id', 'meta', 'title', 'tracks', 'version'])
assert.equal(archive.project.id, project.id)
assert.equal(archive.project.title, project.title)
assert.deepEqual(archive.project.fps, project.fps)
assert.deepEqual(archive.project.assets, project.assets.slice(0, 2), 'only clip-used assets are exported, with sound_ aliases preserved')
assert.deepEqual(archive.project.tracks, project.tracks)
assert.deepEqual(archive.project.clips, project.clips, 'clip asset references keep sound_ aliases')
assert.deepEqual(archive.project.meta, {
  captions: meta.captions,
  grade: meta.grade,
  aspect: meta.aspect
})
assert.equal('notes' in archive.project, false)
assert.equal('history' in archive.project, false)
assert.equal('notes' in archive.project.meta, false)
assert.equal('favorites' in archive.project.meta, false)
assert.deepEqual(project.meta, meta, 'input project metadata is not mutated')
assert.equal(project.assets.length, 3, 'input project assets are not mutated')
assert.equal(archive.media.length, 2, 'only media used by clip-referenced assets are embedded')
assert.deepEqual(archive.media.map(entry => entry.id), [idA, idB])
for (const entry of archive.media) {
  assert.deepEqual(Object.keys(entry).sort(), ['data', 'id', 'kind', 'mime', 'name', 'sha256', 'size'])
  const expected = entry.id === idA ? bytesA : bytesB
  const decoded = Buffer.from(entry.data, 'base64')
  assert.deepEqual(new Uint8Array(decoded), expected)
  assert.equal(entry.sha256, sha(expected))
  assert.equal(entry.size, expected.length)
  assert.ok(!('url' in entry) && !('path' in entry))
}
assert.equal(archive.media.some(entry => entry.id === idD), false)
assert.equal(archive.media.some(entry => entry.id === idC), false, 'unreferenced image media is excluded')
assert.equal(state.fetches.length, 2, 'unused library and unreferenced project media are never fetched')
const firstFetch = state.fetches[0]
assert.equal(firstFetch.opts.method, 'GET')
assert.equal(firstFetch.opts.credentials, 'same-origin')
assert.equal(firstFetch.opts.cache, 'no-store')
assert.equal(firstFetch.opts.redirect, 'error')
assert.match(firstFetch.url, /project=st_/)
assert.match(firstFetch.url, /scope=scope-A/)

// The {items} list form is accepted too.
resetState()
state.fetchFiles = new Map([[idA, bytesA], [idB, bytesB]])
assert.ok((await api.studioBackup(project, { items }, 'scope-A')) instanceof Blob)

// Restore into a NEW project; uploaded media get new ids and asset/clip aliases follow them.
resetState()
const newIdA = 'me_' + 'a1'.repeat(16)
const newIdB = 'me_' + 'b2'.repeat(16)
state.uploadMap = new Map([[digestA, newIdA], [digestB, newIdB]])
const restoreFile = new File([archiveText], 'Essai.kaby.json', { type: 'application/json' })
const restored = await api.studioRestore(restoreFile, 'scope-A')
const created = state.writes.find(entry => entry.kind === 'create')
assert.ok(created)
assert.deepEqual(created.body.title, project.title)
assert.deepEqual(created.body.fps, project.fps)
assert.match(created.body.requestId, /^[A-Za-z0-9_-]{1,96}$/)
assert.equal(created.scope, 'scope-A')
assert.equal(state.writes[0].kind, 'create', 'validation completes before the first write')
assert.deepEqual(state.writes.map(entry => entry.kind), ['create', 'upload', 'upload', 'edit'])
assert.equal(state.uploads.length, 2)
for (const upload of state.uploads) {
  assert.equal(upload.projectId, restored.id)
  assert.equal(upload.scope, 'scope-A')
}
const uploadedBytes = new Map(state.uploads.map(entry => [entry.name, entry.bytes]))
assert.deepEqual(uploadedBytes.get(nameA), bytesA)
assert.deepEqual(uploadedBytes.get(nameB), bytesB)
assert.equal(uploadedBytes.has(nameC), false)
const restoredSummary = restored
assert.equal(restoredSummary.id, 'st_' + 'd'.repeat(32))
assert.equal(restoredSummary.title, project.title)
assert.deepEqual(restoredSummary.fps, project.fps)
assert.equal(restoredSummary.rev, 1)
assert.equal(restoredSummary.clips, 2)
assert.equal(restoredSummary.updatedAt, 3000)
assert.equal(state.edits.length, 1)
const edit = state.edits[0]
assert.equal(edit.projectId, restoredSummary.id)
assert.equal(edit.scope, 'scope-A')
assert.equal(edit.payload.action, 'edit')
assert.equal(edit.payload.base, 0)
assert.match(edit.payload.requestId, /^[A-Za-z0-9_-]{1,96}$/)
assert.notEqual(edit.payload.requestId, created.body.requestId)
assert.equal(edit.payload.commands.length, 1)
const command = edit.payload.commands[0]
assert.equal(command.type, 'project.restore')
assert.equal(command.id, restoredSummary.id)
assert.equal(command.project.id, restoredSummary.id)
assert.deepEqual(command.project.assets, [
  { id: newIdA, kind: 'video', duration: TICKS * 2 },
  { id: 'sound_' + newIdB, kind: 'audio', duration: TICKS * 2 }
])
assert.deepEqual(command.project.clips.map(clip => clip.assetId), [newIdA, 'sound_' + newIdB])
assert.deepEqual(command.project.tracks, project.tracks)
assert.deepEqual(command.project.meta, {
  captions: meta.captions,
  grade: meta.grade,
  aspect: meta.aspect
})
assert.equal(JSON.stringify(command.project).includes('private production note'), false)
assert.equal(JSON.stringify(command.project).includes('favorite'), false)

// Restore-time metadata cleanup: notes/favorites in an imported meta are dropped before the edit.
resetState()
const dirtyArchive = JSON.parse(archiveText)
dirtyArchive.project.meta.notes = [{ id: 'n2', text: 'imported private note', at: 0, end: TICKS, clipId: 'c1', box: null, resolved: false }]
dirtyArchive.project.meta.favorites = [idA]
const dirtyFile = new File([JSON.stringify(dirtyArchive)], 'dirty.kaby.json', { type: 'application/json' })
await api.studioRestore(dirtyFile, 'scope-A')
assert.deepEqual(state.edits[0].payload.commands[0].project.meta, {
  captions: meta.captions,
  grade: meta.grade,
  aspect: meta.aspect
})

const rejectRestore = async (payload, expectedCode, label) => {
  resetState()
  const textPayload = typeof payload === 'string' ? payload : JSON.stringify(payload)
  const file = new File([textPayload], 'invalid.kaby.json', { type: 'application/json' })
  await assert.rejects(api.studioRestore(file, 'scope-A'), error => {
    assert.equal(error.code, expectedCode, label)
    return true
  }, label)
  assert.deepEqual(state.writes, [], 'no write before validation: ' + label)
}
await rejectRestore('{', 'invalid_backup', 'malformed JSON')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.format = 'other'; return bad })(), 'unsupported_backup', 'unknown format')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.version = 2; return bad })(), 'unsupported_backup', 'unknown version')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.extra = true; return bad })(), 'invalid_backup', 'extra envelope key')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.project.notes = 'nope'; return bad })(), 'invalid_backup', 'extra project key')
await rejectRestore((() => { const bad = JSON.parse(archiveText); delete bad.project.tracks; return bad })(), 'invalid_backup', 'invalid snapshot')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.project.assets[0].extra = true; return bad })(), 'invalid_backup', 'extra asset key')
await rejectRestore((() => {
  const bad = JSON.parse(archiveText)
  bad.project.assets.push({ id: idC, kind: 'image', duration: TICKS * 2 })
  bad.media.push({
    id: idC, name: nameC, kind: 'image', mime: 'image/png', size: bytesC.length,
    sha256: digestC, data: Buffer.from(bytesC).toString('base64')
  })
  return bad
})(), 'invalid_backup', 'asset not referenced by any clip')
await rejectRestore((() => {
  const bad = JSON.parse(archiveText)
  bad.media[0].kind = 'audio'
  bad.media[0].mime = 'audio/mp4'
  return bad
})(), 'invalid_backup', 'direct asset kind does not match source media')
await rejectRestore((() => {
  const bad = JSON.parse(archiveText)
  bad.media[1].kind = 'audio'
  bad.media[1].mime = 'audio/mp4'
  return bad
})(), 'invalid_backup', 'sound alias must come from video media')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.project.meta.grade.contrast = 1.5; return bad })(), 'invalid_backup', 'invalid meta shape')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.project.meta.aspect = '4:3'; return bad })(), 'invalid_backup', 'unsupported meta aspect')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media[0].data = '*' + bad.media[0].data.slice(1); return bad })(), 'portable_corrupt', 'invalid base64')
await rejectRestore((() => {
  const bad = JSON.parse(archiveText)
  const data = bad.media[0].data
  bad.media[0].data = (data[0] === 'A' ? 'B' : 'A') + data.slice(1)
  return bad
})(), 'portable_corrupt', 'hash mismatch')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media[0].sha256 = '0'.repeat(64); return bad })(), 'portable_corrupt', 'declared hash mismatch')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media[0].size += 1; return bad })(), 'portable_corrupt', 'size mismatch')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media.splice(1, 1); return bad })(), 'missing_media', 'asset media missing')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media.push({ ...bad.media[0], id: idD, data: '' }); return bad })(), 'invalid_backup', 'unused media metadata')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media.push({ ...bad.media[0] }); return bad })(), 'invalid_backup', 'duplicate media id')
await rejectRestore((() => { const bad = JSON.parse(archiveText); bad.media[0].name = 'not-media.exe'; return bad })(), 'invalid_backup', 'unsupported file name')
await assert.rejects(api.studioRestore({
  size: 40 * 1024 * 1024 + 1,
  text: async () => { throw new Error('oversize file must not be read') }
}, 'scope-A'), error => error.code === 'portable_too_large')
assert.deepEqual(state.writes, [])

// An aborted operation never starts validation writes or media fetches.
resetState()
const aborted = new AbortController()
aborted.abort()
await assert.rejects(api.studioRestore(restoreFile, 'scope-A', aborted.signal), error => error.name === 'AbortError')
await assert.rejects(api.studioBackup(project, items, 'scope-A', aborted.signal), error => error.name === 'AbortError')
assert.deepEqual(state.writes, [])
assert.deepEqual(state.fetches, [])

// Backup failures are clean and happen before any fetch where possible.
resetState()
state.fetchFiles = new Map([[idA, bytesA], [idB, bytesB], [idC, bytesC]])
await assert.rejects(api.studioBackup(project, { items: items.filter(entry => entry.id !== idB) }, 'scope-A'), error => error.code === 'missing_media')
assert.deepEqual(state.fetches, [])
resetState()
await assert.rejects(api.studioBackup(project, items.map(entry => entry.id === idA ? { ...entry, kind: 'audio', mime: 'audio/mp4' } : entry), 'scope-A'), error => error.code === 'invalid_project')
assert.deepEqual(state.fetches, [])
resetState()
const hugeItems = items.map(entry => entry.id === idA ? { ...entry, size: 40 * 1024 * 1024 } : entry)
await assert.rejects(api.studioBackup(project, hugeItems, 'scope-A'), error => error.code === 'portable_too_large')
assert.deepEqual(state.fetches, [])
resetState()
state.fetchFiles = new Map([[idA, bytesA], [idB, bytesB], [idC, bytesC]])
state.failFetch.set(idA, 'http404')
await assert.rejects(api.studioBackup(project, items, 'scope-A'), error => error.code === 'media_unavailable')
resetState()
state.fetchFiles = new Map([[idA, bytesA.subarray(0, 2)], [idB, bytesB], [idC, bytesC]])
await assert.rejects(api.studioBackup(project, items, 'scope-A'), error => error.code === 'media_changed')
// An empty project still exports without media, and its meta is omitted when only private fields existed.
const emptyProject = {
  version: 1, id: 'st_' + '2'.repeat(32), title: 'Vide', fps: { num: 25, den: 1 },
  assets: [], tracks: [{ id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }], clips: [],
  meta: { notes: [], favorites: [] }
}
const emptyBlob = await api.studioBackup(emptyProject, items, 'scope-A')
const emptyArchive = JSON.parse(await emptyBlob.text())
assert.equal('meta' in emptyArchive.project, false)
assert.deepEqual(emptyArchive.media, [])

// Upload failure after creation carries the new project id so the caller can reconcile the partial project.
resetState()
state.failUpload = 'media_quota'
await assert.rejects(api.studioRestore(restoreFile, 'scope-A'), error => {
  assert.equal(error.code, 'media_quota')
  assert.equal(error.projectId, 'st_' + 'd'.repeat(32))
  return true
})
assert.equal(state.edits.length, 0)
assert.equal(state.writes[0].kind, 'create')

// Editor refusal after upload attaches the same recovery id.
resetState()
state.failEditor = 'stale_revision'
await assert.rejects(api.studioRestore(restoreFile, 'scope-A'), error => {
  assert.equal(error.code, 'stale_revision')
  assert.equal(error.projectId, 'st_' + 'd'.repeat(32))
  return true
})
assert.equal(state.edits.length, 1)

// A valid project whose restore command would exceed the 900 KiB editor budget is refused before any write.
resetState()
state.fetchFiles = new Map([[idA, bytesA]])
const bigClips = []
for (let i = 0; i < 9000; i++) {
  bigClips.push({
    id: 'bigclip-' + String(i).padStart(6, '0'),
    trackId: 'v1', assetId: idA, start: i * 10000, offset: 0, duration: 10000,
    linkedId: null, gain: 1, fadeIn: 0, fadeOut: 0
  })
}
const bigProject = {
  version: 1, id: 'st_' + '3'.repeat(32), title: 'Projet volumineux',
  fps: { num: 24, den: 1 },
  assets: [{ id: idA, kind: 'video', duration: TICKS * 2 }],
  tracks: [{ id: 'v1', kind: 'video', locked: false, gain: 1, muted: false }],
  clips: bigClips
}
validateProject(bigProject)
const bigBlob = await api.studioBackup(bigProject, { items }, 'scope-A')
assert.ok(bigBlob.size > 900 * 1024, 'fixture exceeds the editor payload budget')
resetState()
await assert.rejects(api.studioRestore(new File([await bigBlob.text()], 'big.kaby.json', { type: 'application/json' }), 'scope-A'), error => {
  assert.equal(error.code, 'request_too_large')
  return true
})
assert.deepEqual(state.writes, [], 'oversized restore payload is refused before writes')

console.log('Studio portable: clip-used backup, privacy sanitization, alias restore, native hashes and write guards passed')
