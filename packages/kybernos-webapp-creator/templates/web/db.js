// db.js — the mini base of the app: one SQLite file beside this folder's brief, opened with
// node:sqlite, and a tiny versioned migration runner (foundation piece: every schema change is a
// numbered file in migrations/, applied once and recorded in _migrations).
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

const BASE = path.join(__dirname, 'donnees.sqlite')
const MIGRATIONS = path.join(__dirname, 'migrations')

let db = null

// The journal of the base: WAL where the disk can hold it, else SQLite's own rollback journal (the shared disk of a cloud computer refuses the
// memory file WAL needs: SQLITE_IOERR_SHMMAP). A throw-away file finds out, never the base: SQLite would mark it, then fail at every read.
const NO_WAL = 5386
const walWorks = () => {
  const essai = BASE + '.wal-' + process.pid
  let b = null
  try {
    b = new DatabaseSync(essai)
    b.exec('PRAGMA journal_mode = WAL; CREATE TABLE t (x)')
    return true
  } catch (e) { return e.errcode !== NO_WAL } finally {
    try { if (b !== null) b.close() } catch (e) { /* already closed */ }
    for (const fin of ['', '-wal', '-shm', '-journal']) fs.rmSync(essai + fin, { force: true })
  }
}
const openBase = () => {
  let b = new DatabaseSync(BASE)
  let mode = null
  try { mode = b.prepare('PRAGMA journal_mode').get().journal_mode } catch (e) {
    b.close()
    if (e.errcode !== NO_WAL || walWorks()) throw e
    // made in WAL on another disk: alone on the file, SQLite can read that journal and put everything back in the base
    b = new DatabaseSync(BASE)
    b.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = DELETE')
    b.close()
    b = new DatabaseSync(BASE)
    mode = 'delete'
  }
  if (mode !== 'wal' && walWorks()) b.exec('PRAGMA journal_mode = WAL')
  return b
}

const open = () => {
  if (db !== null) return db
  db = openBase()
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applique_le TEXT NOT NULL)')
  const faites = new Set(db.prepare('SELECT id FROM _migrations').all().map((r) => r.id))
  const fichiers = fs.existsSync(MIGRATIONS) === true ? fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort() : []
  for (const fichier of fichiers) {
    const id = fichier.replace(/\.sql$/, '')
    if (faites.has(id) === true) continue
    db.exec('BEGIN')
    try {
      db.exec(fs.readFileSync(path.join(MIGRATIONS, fichier), 'utf8'))
      db.prepare('INSERT INTO _migrations (id, applique_le) VALUES (?, ?)').run(id, new Date().toISOString())
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw new Error('migration ' + id + ' failed: ' + String((e && e.message) || e).slice(0, 120))
    }
  }
  return db
}

exports.open = open
exports.close = () => { if (db !== null) { try { db.close() } catch (e) { /* already closed */ } db = null } }
