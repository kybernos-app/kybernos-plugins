import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { openStudio } from './store.mjs'

const root = mkdtempSync(join(tmpdir(), 'studio-core-'))
const file = join(root, 'projects.db')
const request = (base, requestId, ...commands) => ({ base, requestId, commands, action: 'edit' })
const back = (base, requestId) => ({ base, requestId, action: 'undo' })
const forward = (base, requestId) => ({ base, requestId, action: 'redo' })
const rename = title => ({ type: 'project.rename', id: 'one', title })
const place = { type: 'clip.place', id: 'item', assetId: 'music', trackId: 'a1', start: 0, offset: 0, duration: 240000 }
const adjust = { type: 'clip.gain', id: 'item', gain: 0.5 }
const edit = request(0, 'batch', place, adjust)
const options = { id: 'one', title: 'Initial', assets: [{ id: 'music', kind: 'audio', duration: 480000 }] }
const a = openStudio(file)
const b = openStudio(file)
const raw = new DatabaseSync(file)
try {
  const initial = a.create(options)
  const second = b.create({ id: 'two', title: 'Separate' })
  assert.throws(() => a.create(options), { code: 'project_exists' })
  assert.throws(() => a.commit('one', back(0, 'u0')), { code: 'nothing_to_undo' })
  const preview = a.preview('one', 0, edit.commands)
  assert.deepEqual(b.read('one'), initial)
  assert.throws(() => a.commit('one', request(0, 'bad', place, place)), { code: 'duplicate_id' })
  assert.throws(() => a.commit('one', request(0, 'bad', rename('Initial'))), { code: 'unchanged' })
  assert.throws(() => a.commit('one', request(0, 'bad', { ...rename('New'), id: 'two' })), { code: 'wrong_project' })
  // Fail between writing the snapshot and recording the revision. No partial version may survive.
  raw.exec(`CREATE TRIGGER fail BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT,'fault'); END`)
  assert.throws(() => a.commit('one', edit), /fault/)
  raw.exec('DROP TRIGGER fail')
  assert.equal(raw.prepare('SELECT count(*) AS n FROM snapshots').get().n, 2)
  assert.deepEqual(a.read('one'), initial)
  raw.exec('BEGIN IMMEDIATE')
  assert.throws(() => a.commit('one', edit), { code: 'studio_busy' })
  raw.exec('ROLLBACK')
  const first = a.commit('one', edit)
  assert.deepEqual(first, { rev: 1, project: preview.project })
  assert.deepEqual(b.read('one'), first)
  assert.throws(() => b.commit('one', request(0, 'concurrent', rename('Lost'))), { code: 'stale_revision' })
  assert.throws(() => b.preview('one', 0, edit.commands), { code: 'stale_revision' })
  assert.throws(() => b.commit('one', request(0, 'batch', rename('Reused'))), { code: 'request_conflict' })
  const next = b.commit('one', request(1, 'title', rename('Changed')))
  assert.equal(next.rev, 2)
  assert.equal(next.project.title, 'Changed')
  assert.deepEqual(a.commit('one', edit), first)
  assert.deepEqual(b.read('one'), next)
  assert.equal(a.commit('one', back(2, 'u1')).project.title, 'Initial')
  assert.deepEqual(a.read('two'), second)
} finally {
  a.close(); b.close(); raw.close()
}

// Reopen in a separate process: no in-memory state, editor or chat context survives.
const child = `import { openStudio } from '${new URL('./store.mjs', import.meta.url).href}'
  const s = openStudio(process.argv[1]); console.log(JSON.stringify(s.commit('one', ${JSON.stringify(back(3, 'u2'))}))); s.close()`
const restored = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', child, file], { encoding: 'utf8' }))
const s = openStudio(file)
try {
  assert.equal(restored.rev, 4)
  assert.deepEqual(restored.project, s.read('one', 0).project)
  assert.deepEqual(s.read('one'), restored)
  assert.equal(s.commit('one', forward(4, 'r1')).project.clips[0].gain, 0.5)
  assert.equal(s.commit('one', forward(5, 'r2')).project.title, 'Changed')
  s.commit('one', back(6, 'u3'))
  s.commit('one', request(7, 'branch', rename('New head')))
  assert.throws(() => s.commit('one', forward(8, 'r3')), { code: 'nothing_to_redo' })
  assert.equal(s.read('one', 2).project.title, 'Changed')
  assert.equal(s.read('one').project.title, 'New head')
  assert.equal(s.read('two').rev, 0)
} finally {
  s.close()
  rmSync(root, { recursive: true, force: true })
}
console.log('Studio store: SQLite rollback, conflict, replay, restart, undo, redo and branch passed')
