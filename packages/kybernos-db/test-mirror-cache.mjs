import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { pullMirror } from './remote/mirror.mjs'
import { manifestOf, snapshotDb } from './remote/snapshot.mjs'

function fixture (t) {
  const root = mkdtempSync(join(tmpdir(), 'mirror-cache-'))
  const svc = makeService({ dir: join(root, 'host') })
  t.after(() => { svc.close(); rmSync(root, { recursive: true, force: true }) })
  const { db } = svc.create({ name: 'Shop', by: 'agent', objects: [{ key: 'item', label: 'Items', title: 'name', fields: [
    { key: 'name', label: 'Name', type: 'text' }, { key: 'docs', label: 'Docs', type: 'attachment' },
  ] }] })
  const docs = ['first', 'other'].map(name => db.attach(Buffer.from(name), { name: name + '.txt', type: 'text/plain' }).file)
  return { root, db, docs }
}

for (const deleted of [false, true]) test(`reject an omitted attachment (deleted: ${deleted})`, async t => {
  const { root, db, docs } = fixture(t)
  const row = db.create('item', { name: 'A', docs: [docs[0]] }, 'agent').record
  if (deleted) assert.ok(db.remove('item', row.id, 'agent').ok)
  const snap = snapshotDb({ db, tmpDir: root })
  // A loose file instead of the referenced file keeps the count unchanged.
  const manifest = manifestOf({ ...snap, blobs: [{ hash: docs[1].hash, size: 5 }] })
  const space = {
    fingerprint: () => ({ ok: true, fingerprint: snap.fingerprint }),
    manifest: () => ({ ok: true, manifest }),
    snapshotDb: () => ({ ok: true, fingerprint: snap.fingerprint, bytes: readFileSync(snap.file) }),
    blob: (_, h) => ({ ok: true, bytes: db.blobs.get(h) }),
  }
  const tmpRoot = join(root, 'stage')
  const current = { fingerprint: 'old', blobSize: h => h === docs[0].hash ? 5 : null, blobFile: h => join(db.blobs.dir, h) }
  const r = await pullMirror({ space, slug: 'shop', dbId: snap.id, current, tmpRoot })
  assert.deepEqual([r.ok, r.code, r.staged], [false, 'mismatch', undefined])
  assert.deepEqual(readdirSync(tmpRoot), [])
  assert.equal(db.blobs.get(docs[0].hash).toString(), 'first')
})

for (const race of [false, true]) test(race ? 'reject a cache change during download' : 'refetch same-size damaged attachments', async t => {
  const { root, db, docs } = fixture(t)
  assert.ok(db.create('item', { name: 'A', docs }, 'agent').ok)
  const snap = snapshotDb({ db, tmpDir: root })
  const cached = docs[0].hash
  const file = join(root, cached)
  writeFileSync(file, race ? 'first' : 'wrong')
  const current = { fingerprint: 'old', blobSize: h => h === cached ? 5 : null, blobFile: () => file }
  const calls = []
  const space = {
    fingerprint: () => ({ ok: true, fingerprint: snap.fingerprint }),
    manifest: () => ({ ok: true, manifest: manifestOf(snap) }),
    snapshotDb: () => ({ ok: true, fingerprint: snap.fingerprint, bytes: readFileSync(snap.file) }),
    blob: (_, h) => {
      calls.push(h)
      if (race) writeFileSync(file, 'wrong')
      return { ok: true, bytes: db.blobs.get(h) }
    },
  }
  const tmpRoot = join(root, 'stage')
  const r = await pullMirror({ space, slug: 'shop', dbId: snap.id, current, tmpRoot })
  if (race) {
    assert.deepEqual([r.ok, r.code], [false, 'mismatch'])
    assert.deepEqual(readdirSync(tmpRoot), [])
  } else {
    assert.ok(r.ok && r.changed)
    assert.deepEqual(calls.sort(), docs.map(d => d.hash).sort())
    assert.equal(readFileSync(join(r.staged.folder, 'blobs', cached), 'utf8'), 'first')
  }
  assert.equal(readFileSync(file, 'utf8'), 'wrong')
})
