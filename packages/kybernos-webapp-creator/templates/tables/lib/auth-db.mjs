// auth-db.mjs — opens the file of the accounts, the sessions and the activity log (auth.sqlite).
import { DatabaseSync } from 'node:sqlite'
import { openReading, settleJournal } from './db.mjs'

/** The open handle. In WAL where the disk can hold it, else on SQLite's rollback journal (see kybernos-db/store/sqlite.mjs); every write reaches the disk before it is answered in both. */
export function openAuthDb (file, lib = { DatabaseSync }) {
  const { handle } = openReading(lib, file, undefined, (h) => h.prepare('PRAGMA user_version').get())
  try {
    settleJournal(lib, handle, file)
    // secure_delete: what is deleted is overwritten, not left in a free page (an erased person's address must not linger in the file)
    handle.exec('PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON')
    return handle
  } catch (e) {
    handle.close()
    throw e
  }
}
