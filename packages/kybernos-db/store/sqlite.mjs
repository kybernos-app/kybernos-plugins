// What every connection to a db file needs: the SQLite binding (loaded lazily), and the journal the disk can hold.
//
// A db is in WAL wherever the disk allows it. WAL needs a small file the connections share in memory (`-shm`), and some shared folders refuse to share it: the data disk of a cloud
// computer (virtiofs) answers SQLITE_IOERR_SHMMAP, and no db could be made there (2026-12-27: every « Install » of the Applications page failed). On such a disk, and only there, the
// db keeps SQLite's own rollback journal with `synchronous = FULL`: as safe, a writer and the readers just wait for each other (BUSY_MS). Any other error stays an error.
//
// The real file is never the one that finds out: SQLite says yes to the switch, marks the file, and fails at the next read, for every connection. A throw-away file beside it does.

import { randomBytes } from 'node:crypto'
import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

export const BUSY_MS = 3000

/** A few milliseconds of real waiting, in the one place a busy timeout does not reach (see `enterWal`). */
const pause = (ms) => { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch (e) { /* no way to wait here: the next try comes at once */ } }

/** `node:sqlite`, or null: a Node without it must not stop the bundle from loading. */
export function loadSqlite () {
  try { return createRequire(import.meta.url)('node:sqlite') } catch (e) { return null }
}

/** The binding the ports ask for: `sqlite` is `{ DatabaseSync }`, a function giving it, or null (tests). Anything unusable gives null. */
export function sqliteOf (ports) {
  const lib = ports.sqlite === undefined ? loadSqlite() : (typeof ports.sqlite === 'function' ? ports.sqlite() : ports.sqlite)
  return lib !== null && lib !== undefined && typeof lib.DatabaseSync === 'function' ? lib : null
}

/** The one error of a disk that cannot share the WAL's index between connections: SQLITE_IOERR_SHMMAP. */
export const noSharedIndex = (e) => e !== null && e !== undefined && e.errcode === 5386

const remove = (file) => { for (const end of ['', '-wal', '-shm', '-journal']) { try { rmSync(file + end, { force: true }) } catch (e) { /* nothing left to remove */ } } }

/** Can the disk that holds `file` keep a db in WAL? Asked with a throw-away file beside it. Only the refusal above is a no: whatever else goes wrong is for the real file to say. */
function walWorks (lib, file) {
  const probe = join(dirname(file), '.wal-' + process.pid + '-' + randomBytes(6).toString('hex'))
  let handle = null
  try {
    handle = new lib.DatabaseSync(probe)
    handle.exec('PRAGMA journal_mode = WAL')
    handle.exec('CREATE TABLE t (x)')
    return true
  } catch (e) {
    return !noSharedIndex(e)
  } finally {
    try { if (handle !== null) handle.close() } catch (e) { /* already closed */ }
    remove(probe)
  }
}

/** Runs `work` again for a while when SQLite answers « locked » or « busy » at once, whatever `busy_timeout` says (two connections switching the SAME file together). */
function patiently (work) {
  for (let attempt = 0; ; attempt += 1) {
    try { return work() } catch (e) {
      if (!/locked|busy/i.test(String(e && e.message)) || attempt >= 60) throw e
      pause(10 + Math.min(attempt * 5, 90))
    }
  }
}

/**
 * A db left in WAL (made on another disk, then moved here) on a disk that cannot hold it: puts it back on the rollback journal, with everything its `-wal` holds. Alone on the file
 * while it does (the exclusive lock is what lets SQLite read a WAL without the shared index), and only when the disk really refuses: `false` when it does not.
 */
function leaveWal (lib, file) {
  if (walWorks(lib, file)) return false
  patiently(() => {
    const handle = new lib.DatabaseSync(file)
    try {
      handle.exec('PRAGMA busy_timeout = 50')
      handle.exec('PRAGMA locking_mode = EXCLUSIVE')
      const mode = handle.prepare('PRAGMA journal_mode = DELETE').get().journal_mode
      if (mode !== 'delete') throw new Error('database is locked')
    } finally { handle.close() }
  })
  return true
}

/** Opens a db file and reads it once with `read(handle)`: `{ handle, value }`. A file left in WAL on a disk that refuses it is put right first. Throws what SQLite says, the handle closed. */
export function openReading (lib, file, options, read) {
  const once = () => {
    const handle = options === undefined ? new lib.DatabaseSync(file) : new lib.DatabaseSync(file, options)
    try {
      handle.exec('PRAGMA busy_timeout = ' + BUSY_MS)
      return { handle, value: read(handle) }
    } catch (e) {
      try { handle.close() } catch (e2) { /* already closed */ }
      throw e
    }
  }
  try { return once() } catch (e) {
    if (!noSharedIndex(e) || !leaveWal(lib, file)) throw e
    return once()
  }
}

/**
 * Settles the journal of a db that `openReading` opened: WAL, with `synchronous = NORMAL`, where the disk can hold it; else the rollback journal, with `synchronous = FULL`. The switch
 * is only needed once, so: look first.
 */
export function settleJournal (lib, handle, file) {
  const mode = () => handle.prepare('PRAGMA journal_mode').get().journal_mode
  let wal = mode() === 'wal'
  if (!wal && walWorks(lib, file)) {
    patiently(() => { if (mode() !== 'wal') handle.exec('PRAGMA journal_mode = WAL') })
    wal = true
  }
  handle.exec('PRAGMA synchronous = ' + (wal ? 'NORMAL' : 'FULL'))
}
