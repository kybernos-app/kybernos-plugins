import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { makeService } from './agent/service.mjs'
import { ensureBusiness, snapshot } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'

function fixture (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-retention-'))
  const service = makeService({ dir: join(root, 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const { db } = ensureBusiness({ service, file: pathsOf(service.dir).business })
  return { db, dir: join(root, 'copies') }
}

test('a failed same-time backup preserves the previous SQLite file', t => {
  const { db, dir } = fixture(t)
  const file = join(dir, snapshot(db, dir, 'notes', 500))
  const before = readFileSync(file)
  db.together(() => {
    assert.throws(() => snapshot(db, dir, 'notes', 500), /not inside a write/)
    return { ok: true }
  })
  assert.deepEqual(readFileSync(file), before)
})

test('a partial write cannot displace a completed snapshot on retry', t => {
  const { db, dir } = fixture(t)
  const names = Array.from({ length: 5 }, (_, i) => snapshot(db, dir, 'notes', 500 + i))
  const failing = { backup (file) {
    writeFileSync(file, 'partial', { flag: 'wx' })
    throw new Error('injected failure')
  } }
  assert.throws(() => snapshot(failing, dir, 'notes', 504), /injected failure/)
  assert.deepEqual(readdirSync(dir).sort(), names)
  const next = snapshot(db, dir, 'notes', 504)
  assert.deepEqual(readdirSync(dir).sort(), [...names.slice(1), next])
})

test('retention keeps the last five successful backups across ties and clock rollback', t => {
  const { db, dir } = fixture(t)
  const names = []
  for (const now of [500, 501, 502, 503, 504, 490, 490, 489]) {
    names.push(snapshot(db, dir, 'notes', now))
    assert.deepEqual(readdirSync(dir).sort(), names.slice(-5).sort())
  }
  assert.equal(new Set(names).size, names.length)
  for (const name of names.slice(-5)) {
    const copy = new DatabaseSync(join(dir, name), { readOnly: true })
    try {
      assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
      assert.ok(copy.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n > 0)
    } finally { copy.close() }
  }
})
