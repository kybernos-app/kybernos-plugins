// The bases of the apps this bundle makes, on a disk that refuses the WAL (the data disk of a cloud computer): the mini base of an app (templates/web/db.js) and the accounts of a
// team space (templates/tables/lib/auth-db.mjs) open, keep what is written and open again. Where WAL works they stay in WAL.
//   node packages/kybernos-webapp-creator/test-no-wal.mjs
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { inWal, noWalSqlite } from '../kybernos-db/lib-no-wal-test.mjs'
import { openAuthDb } from './templates/tables/lib/auth-db.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-app-no-wal-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const require = createRequire(import.meta.url)
const code = readFileSync(new URL('./templates/web/db.js', import.meta.url), 'utf8')
/** The app's db.js, in the folder `name`, with the SQLite given. */
const appDb = (name, lib) => {
  const dir = join(root, name)
  mkdirSync(join(dir, 'migrations'), { recursive: true })
  writeFileSync(join(dir, 'migrations', '001.sql'), 'CREATE TABLE notes (t TEXT);')
  const out = {}
  new Function('require', 'exports', '__dirname', code)((n) => (n === 'node:sqlite' ? lib : require(n)), out, dir)
  return { ...out, dir, file: join(dir, 'donnees.sqlite') }
}
const rows = (h) => h.prepare('SELECT count(*) AS n FROM notes').get().n
const probes = (dir) => readdirSync(dir).filter((f) => /\.wal-/.test(f))

test('the mini base of an app: opens, writes, opens again, and never tries the real file', () => {
  const lib = noWalSqlite()
  const app = appDb('refused', lib)
  app.open().exec("INSERT INTO notes VALUES ('a')"); app.close()
  assert.equal(rows(app.open()), 1); app.close()
  assert.equal(inWal(app.file), false)
  assert.deepEqual(lib.touched.filter((f) => !/\.wal-/.test(f)), [])
  assert.deepEqual(probes(app.dir), [])
})

test('the mini base of an app: made in WAL elsewhere, it opens with everything', () => {
  const a = appDb('usual', { DatabaseSync }); const b = appDb('moved', noWalSqlite())
  a.open().exec("INSERT INTO notes VALUES ('a')")
  assert.equal(inWal(a.file), true, 'where WAL works nothing changes')
  copyFileSync(a.file, b.file); copyFileSync(a.file + '-wal', b.file + '-wal'); a.close()
  assert.equal(rows(b.open()), 1); b.close()
})

test('the mini base of an app: another disk error stays an error', () => {
  class Broken extends DatabaseSync { prepare (sql) { if (/journal_mode/.test(sql)) throw Object.assign(new Error('disk I/O error'), { errcode: 266 }); return super.prepare(sql) } }
  assert.throws(() => appDb('broken', { DatabaseSync: Broken }).open(), (e) => e.errcode === 266)
})

test('the accounts of a team space', () => {
  const refused = join(root, 'auth-refused.sqlite'); const usual = join(root, 'auth-usual.sqlite')
  for (const [file, lib, wal] of [[refused, noWalSqlite(), false], [usual, { DatabaseSync }, true]]) {
    const h = openAuthDb(file, lib)
    h.exec('CREATE TABLE notes (t TEXT)'); h.exec("INSERT INTO notes VALUES ('a')")
    assert.equal(h.prepare('PRAGMA secure_delete').get().secure_delete, 1)
    assert.equal(h.prepare('PRAGMA synchronous').get().synchronous, 2)
    h.close()
    assert.equal(inWal(file), wal)
    const again = openAuthDb(file, lib); assert.equal(rows(again), 1); again.close()
  }
})
