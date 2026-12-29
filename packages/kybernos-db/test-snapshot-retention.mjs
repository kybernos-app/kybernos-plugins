import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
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

test('retry removes only staging files from exited local writers', t => {
  const { db, dir } = fixture(t)
  const engine = new URL('./modules/engine.mjs', import.meta.url).href
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { snapshot } from ${JSON.stringify(engine)}
    import { writeFileSync } from 'node:fs'
    snapshot({ backup (file) { writeFileSync(file, 'interrupted'); process.exit(23) } }, process.argv[1], 'notes')
  `, dir], { encoding: 'utf8' })
  assert.equal(child.status, 23, child.stderr)
  const [orphan] = readdirSync(dir)
  assert.equal(readFileSync(join(dir, orphan), 'utf8'), 'interrupted')
  const host = createHash('sha256').update(hostname()).digest('hex').slice(0, 16)
  const live = `.snapshot-${host}-${process.pid}-${randomUUID()}.tmp`
  const foreign = `.snapshot-0000000000000000-${child.pid}-${randomUUID()}.tmp`
  const parent = `.snapshot-${host}-${process.ppid}-${randomUUID()}.tmp`
  const keep = [live, parent, foreign, `.snapshot-${randomUUID()}.tmp`, 'unrelated.tmp', 'manual.sqlite']
  for (const name of keep) writeFileSync(join(dir, name), 'keep', { flag: 'wx' })
  if (process.platform !== 'win32') {
    const link = `.snapshot-${host}-${child.pid}-${randomUUID()}.tmp`
    symlinkSync('manual.sqlite', join(dir, link))
    keep.push(link)
  }
  const kill = process.kill
  const probe = t.mock.method(process, 'kill', (pid, signal) => {
    assert.equal(signal, 0)
    if (pid === child.pid) throw Object.assign(new Error('uncertain'), { code: 'EPERM' })
    return kill(pid, signal)
  })
  const first = snapshot(db, dir, 'notes')
  assert.equal(readFileSync(join(dir, orphan), 'utf8'), 'interrupted')
  assert.ok(probe.mock.calls.some(c => c.arguments[0] === child.pid))
  probe.mock.restore()
  const next = snapshot(db, dir, 'notes')
  assert.deepEqual(readdirSync(dir).sort(), [...keep, first, next].sort())
  for (const name of keep) assert.equal(readFileSync(join(dir, name), 'utf8'), 'keep')
})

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

for (const label of ['notes', 'sales']) test(`overlapping ${label} publication keeps both snapshots within the limit`, t => {
  const { db, dir } = fixture(t)
  const prior = Array.from({ length: 5 }, (_, i) => snapshot(db, dir, 'initial', 500 + i))
  let inner
  const outer = snapshot({ backup (file) {
    db.backup(file)
    inner = snapshot(db, dir, label, 500)
  } }, dir, 'notes', 500)
  assert.notEqual(outer, inner)
  assert.deepEqual(readdirSync(dir).sort(), [...prior.slice(2), inner, outer].sort())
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
