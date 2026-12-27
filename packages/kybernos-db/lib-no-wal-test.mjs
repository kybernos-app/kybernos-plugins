// For the tests: `node:sqlite` as it behaves on a disk that cannot share memory between connections (the data disk of a cloud computer, virtiofs). Measured with the real SQLite, its
// `-shm` file refused (2026-12-27): the switch to WAL is accepted and marks the file, then EVERY read of that file fails with SQLITE_IOERR_SHMMAP, unless the connection asked for the
// exclusive lock before its first read. `touched` lists the files somebody tried to put in WAL.
import { closeSync, openSync, readSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

const refused = () => Object.assign(new Error('disk I/O error'), { code: 'ERR_SQLITE_ERROR', errcode: 5386, errstr: 'disk I/O error' })

/** Is the file marked WAL? (bytes 18 and 19 of its header) */
export function inWal (file) {
  const b = Buffer.alloc(20)
  let fd = null
  try { fd = openSync(file, 'r'); return readSync(fd, b, 0, 20, 0) === 20 && b[18] === 2 } catch (e) { return false } finally { if (fd !== null) closeSync(fd) }
}

export function noWalSqlite () {
  const touched = []
  class NoWal extends DatabaseSync {
    #file; #alone = false; #marked = false
    constructor (file, options) { if (options === undefined) super(file); else super(file, options); this.#file = file }
    #check () { if (!this.#alone && (this.#marked || inWal(this.#file))) throw refused() }
    exec (sql) {
      for (const one of /^\s*PRAGMA\b/i.test(sql) ? sql.split(';').map((s) => s.trim()).filter((s) => s !== '') : [sql]) { // a table or a trigger is never cut
        if (/^PRAGMA locking_mode *= *EXCLUSIVE/i.test(one)) { super.exec(one); this.#alone = true; continue }
        if (/^PRAGMA journal_mode *= *WAL/i.test(one)) { this.#check(); touched.push(this.#file); this.#marked = true; continue }
        if (/^PRAGMA (busy_timeout|synchronous|foreign_keys|secure_delete)\b/i.test(one)) { super.exec(one); continue }
        this.#check()
        super.exec(one)
      }
    }
    prepare (sql) { this.#check(); return super.prepare(sql) }
  }
  return { DatabaseSync: NoWal, touched }
}
