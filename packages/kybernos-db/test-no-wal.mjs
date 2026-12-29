// kybernos-db on a disk that refuses the WAL (the data disk of a cloud computer): every app of the Applications page installs, and the base opens again after a restart.
//
//   node packages/kybernos-db/test-no-wal.mjs
//
// The disk is played by lib-no-wal-test.mjs, over the real SQLite. On such a disk nobody may even TRY the switch on a real file: `touched` says who did.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { inWal, noWalSqlite } from './lib-no-wal-test.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { OFFERED, installShipped } from './modules/shipped.mjs'
import { createDb, openDb, openRegistry } from './store/index.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const root = mkdtempSync(join(tmpdir(), 'kb-no-wal-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const DEF = { name: 'Shop', by: 'noor', objects: [{ key: 'item', label: 'Items', title: 'name', fields: [{ key: 'name', type: 'text', label: 'Name', required: true }] }] }
const filesUnder = (dir) => readdirSync(dir, { recursive: true }).map(String)
const real = (touched) => touched.filter((f) => !basename(f).startsWith('.wal-'))
const pragma = (file, name) => { const h = new DatabaseSync(file); try { return h.prepare('PRAGMA ' + name).get() } finally { h.close() } }
const add = (db, name) => { const r = db.create('item', { name }, 'noor'); assert.equal(r.ok, true, JSON.stringify(r)) }

for (const id of OFFERED) {
  test('« Install » works for ' + id + ' alone, and the base opens again', () => {
    const { DatabaseSync: NoWal, touched } = noWalSqlite()
    const ports = { sqlite: { DatabaseSync: NoWal } }
    const dir = join(root, 'one-' + id, 'kybernos-db', 'dbs')
    const service = makeService({ dir, ports })
    const paths = pathsOf(service.dir)
    const { db } = ensureBusiness({ service, file: paths.business, lang: 'fr' })
    const r = installShipped(service, { id, lang: 'fr', snapshots: paths.snapshots })
    assert.equal(r.ok, true, JSON.stringify(r))
    const before = { id: db.info().id, objects: db.objects({ all: true }).length, print: db.fingerprint(), on: db.modules().filter((m) => m.state === 'active').map((m) => m.id) }
    assert.ok(before.on.includes(id))
    service.close()
    const again = makeService({ dir, ports }).byId(before.id)
    assert.equal(again.ok, true, JSON.stringify(again))
    assert.deepEqual({ id: again.db.info().id, objects: again.db.objects({ all: true }).length, print: again.db.fingerprint(), on: again.db.modules().filter((m) => m.state === 'active').map((m) => m.id) }, before)
    assert.notEqual(again.db.verify().ok, false)
    assert.deepEqual(real(touched), [], 'no real file was put in WAL')
    assert.deepEqual(filesUnder(dir).filter((f) => /\.wal-/.test(f)), [], 'no throw-away file is left')
    again.db.close()
  })
}

test('all of them in one base, and it opens again', () => {
  const { DatabaseSync: NoWal, touched } = noWalSqlite()
  const ports = { sqlite: { DatabaseSync: NoWal } }
  const dir = join(root, 'all', 'kybernos-db', 'dbs')
  const service = makeService({ dir, ports }); const paths = pathsOf(service.dir)
  const { db } = ensureBusiness({ service, file: paths.business, lang: 'fr' })
  for (const id of OFFERED) { const r = installShipped(service, { id, lang: 'fr', snapshots: paths.snapshots }); assert.equal(r.ok, true, id + ': ' + JSON.stringify(r)) }
  const id = db.info().id; const print = db.fingerprint()
  service.close()
  const next = makeService({ dir, ports }).byId(id)
  assert.equal(next.ok, true)
  assert.equal(next.db.fingerprint(), print)
  const active = new Set(next.db.modules().filter((m) => m.state === 'active').map((m) => m.id))
  assert.deepEqual(OFFERED.filter((m) => !active.has(m)), [])
  assert.deepEqual(real(touched), [])
  next.db.close()
})

test('writes are as safe: the rollback journal, synchronous FULL; where WAL works nothing changes', () => {
  const seen = []
  const spy = (Base) => class extends Base { exec (sql) { if (/synchronous/.test(sql)) seen.push(sql); return super.exec(sql) } }
  const { DatabaseSync: NoWal } = noWalSqlite()
  const a = join(root, 'safe', 'db.sqlite'); const b = join(root, 'usual', 'db.sqlite')
  const one = createDb(a, DEF, { sqlite: { DatabaseSync: spy(NoWal) } }); assert.equal(one.ok, true)
  assert.equal(inWal(a), false)
  const two = createDb(b, DEF, { sqlite: { DatabaseSync: spy(DatabaseSync) } }); assert.equal(two.ok, true)
  assert.equal(inWal(b), true)
  assert.deepEqual(seen, ['PRAGMA synchronous = FULL', 'PRAGMA synchronous = NORMAL'])
  one.db.close(); two.db.close()
})

test('a base made in WAL elsewhere and moved here opens with everything its journal held, and is listed', () => {
  const id = '01ARYZ6S410000000000000001'
  const from = join(root, 'elsewhere', 'db.sqlite'); const dir = join(root, 'moved'); const to = join(dir, id, 'db.sqlite')
  const made = createDb(from, { ...DEF, id }); assert.equal(made.ok, true)
  add(made.db, 'Only in the journal')
  mkdirSync(dirname(to), { recursive: true })
  assert.ok(existsSync(from + '-wal'))
  copyFileSync(from, to); copyFileSync(from + '-wal', to + '-wal')
  const print = made.db.fingerprint(); made.db.close()
  const { DatabaseSync: NoWal, touched } = noWalSqlite(); const ports = { sqlite: { DatabaseSync: NoWal } }
  assert.deepEqual(openRegistry(dir, ports).list().map((d) => d.id), [id], 'it is listed, not lost')
  assert.equal(inWal(to), false)
  const o = openDb(to, ports); assert.equal(o.ok, true, JSON.stringify(o))
  assert.equal(o.db.fingerprint(), print)
  o.db.close()
  assert.deepEqual(real(touched), [])
})

test('the list of the apps reads the base in one go: a lock for every small read made the Applications page wait 20 s', () => {
  const { DatabaseSync: NoWal } = noWalSqlite()
  let alone = 0; let began = 0
  class Counting extends NoWal {
    exec (sql) { if (/^BEGIN$/.test(sql)) began += 1; return super.exec(sql) }
    prepare (sql) { if (/^\s*(SELECT|WITH)/i.test(sql) && this.isTransaction !== true) alone += 1; return super.prepare(sql) }
  }
  const ports = { sqlite: { DatabaseSync: Counting } }
  const service = makeService({ dir: join(root, 'list', 'kybernos-db', 'dbs'), ports }); const paths = pathsOf(service.dir)
  const { db } = ensureBusiness({ service, file: paths.business, lang: 'fr' })
  for (const id of OFFERED) installShipped(service, { id, lang: 'fr', snapshots: paths.snapshots })
  const api = makeApi({ service, ports: { by: 'noor' } })
  alone = 0; began = 0
  const r = api.state({ lang: 'fr' })
  assert.equal(r.ok, true); assert.equal(r.dbs.length, 1); assert.ok(r.dbs[0].objects.length > 50)
  assert.equal(began, 1); assert.ok(alone < 10, alone + ' reads outside of it')
  // it is over once it has answered, or has failed: the next write goes through
  assert.throws(() => db.reading(() => { throw new Error('stop') }), /stop/)
  assert.equal(db.reading(() => db.reading(() => 7)), 7)
  assert.equal(createDb(join(root, 'list', 'other.sqlite'), DEF, ports).db.reading(() => 1), 1)
})

test('two connections write the same base in turn', () => {
  const ports = { sqlite: { DatabaseSync: noWalSqlite().DatabaseSync } }
  const file = join(root, 'two', 'db.sqlite')
  const a = createDb(file, DEF, ports).db; const b = openDb(file, ports).db
  for (let i = 0; i < 20; i += 1) add(i % 2 ? a : b, 'n' + i)
  assert.equal(a.fingerprint(), b.fingerprint()); assert.notEqual(a.verify().ok, false)
  a.close(); b.close()
})

test('a writer killed in the middle leaves a base that opens, whole', async () => {
  const file = join(root, 'killed', 'db.sqlite'); const script = join(root, 'writer.mjs')
  const ports = { sqlite: { DatabaseSync: noWalSqlite().DatabaseSync } }
  createDb(file, DEF, ports).db.close()
  const url = (f) => JSON.stringify(new URL(f, import.meta.url).href)
  writeFileSync(script, `import { openDb } from ${url('./store/index.mjs')}; import { noWalSqlite } from ${url('./lib-no-wal-test.mjs')}
const { db } = openDb(${JSON.stringify(file)}, { sqlite: { DatabaseSync: noWalSqlite().DatabaseSync } })
for (let i = 0; ; i += 1) { if (!db.create('item', { name: 'w' + i }, 'noor').ok) throw new Error('not written'); if (i === 30) process.stdout.write('going') }`)
  let rows = 0
  for (let round = 0; round < 4; round += 1) {
    const child = spawn(process.execPath, ['--no-warnings', script], { cwd: HERE, stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise((resolve) => child.stdout.once('data', resolve))
    const gone = new Promise((resolve) => child.once('exit', resolve)); child.kill('SIGKILL'); await gone
    const o = openDb(file, ports); assert.equal(o.ok, true); assert.notEqual(o.db.verify().ok, false)
    const n = Number(new DatabaseSync(file, { readOnly: true }).prepare('SELECT count(*) n FROM ops').get().n)
    assert.ok(n >= rows + 31, 'what was answered as written is there: ' + n); rows = n
    o.db.close()
    assert.equal(pragma(file, 'quick_check').quick_check, 'ok')
  }
})

test('any other disk error stays an error, and no half-made file is left', () => {
  for (const errcode of [10, 266, 778, 4618, 13]) { // I/O error, read, write, the -shm file cannot be opened, disk full
    class Broken extends DatabaseSync { exec (sql) { if (/journal_mode *= *WAL/i.test(sql)) throw Object.assign(new Error('disk I/O error'), { errcode }); return super.exec(sql) } }
    const file = join(root, 'broken-' + errcode, 'db.sqlite')
    assert.throws(() => createDb(file, DEF, { sqlite: { DatabaseSync: Broken } }), (e) => e.errcode === errcode)
    assert.deepEqual(readdirSync(dirname(file)), [])
  }
})
