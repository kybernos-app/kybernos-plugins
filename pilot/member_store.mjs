// One private gate directory per workspace. Never derive a path from a request.
import { closeSync, lstatSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'

export function memberStore (root, workspace, create) {
  if (typeof workspace !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(workspace) ||
      typeof create !== 'boolean') throw new Error('Invalid shared store configuration')
  const dir = lstatSync(root)
  if (!dir.isDirectory() || dir.uid !== process.getuid() || (dir.mode & 0o077)) throw new Error('Expected private gate directory')
  const file = join(root, 'shares.sqlite')
  if (create) closeSync(openSync(file, 'wx', 0o600))
  const info = lstatSync(file)
  if (!info.isFile() || info.nlink !== 1 || info.uid !== dir.uid || (info.mode & 0o077)) throw new Error('Expected private database')
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA busy_timeout=500; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT')
    if (create) {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE binding (singleton INTEGER PRIMARY KEY CHECK(singleton=1), workspace TEXT NOT NULL) STRICT;
        CREATE TABLE snapshots (id TEXT PRIMARY KEY, owner TEXT NOT NULL, bytes BLOB NOT NULL CHECK(length(bytes) BETWEEN 1 AND 65536)) STRICT;
        PRAGMA user_version=1;`)
      db.prepare('INSERT INTO binding VALUES(1, ?)').run(workspace)
      db.exec('COMMIT')
    }
    if (db.prepare('PRAGMA user_version').get().user_version !== 1 ||
        db.prepare('SELECT workspace FROM binding WHERE singleton=1').get()?.workspace !== workspace ||
        db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Invalid workspace store')
    const list = db.prepare('SELECT id, owner, length(bytes) AS size FROM snapshots ORDER BY rowid')
    const read = db.prepare('SELECT bytes FROM snapshots WHERE id=?')
    const remove = db.prepare('DELETE FROM snapshots WHERE id=? AND owner=?')
    // Admission and publication share one SQLite write statement.
    const insert = db.prepare(`INSERT INTO snapshots(id,owner,bytes) SELECT ?,?,?
      WHERE (SELECT count(*) FROM snapshots)<12 AND (SELECT count(*) FROM snapshots WHERE owner=?)<4`)
    return {
      list: () => list.all(),
      get: id => read.get(id)?.bytes,
      remove: (id, owner) => remove.run(id, owner).changes === 1,
      add (owner, bytes) {
        const id = randomUUID()
        return insert.run(id, owner, bytes, owner).changes === 1 ? id : null
      },
      close: () => db.close()
    }
  } catch (error) { db.close(); throw error }
}
