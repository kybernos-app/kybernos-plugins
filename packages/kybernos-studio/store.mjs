// Internal host adapter. Its caller owns the database path and workspace boundary.
// Only the trusted editor side should receive write methods, never an agent tool.
import { createRequire } from 'node:module'
import { check, fields, id, validateProject } from './core/model.mjs'
import { applyEdits, createProject, previewEdits } from './core/timeline.mjs'

const schema = `
  CREATE TABLE IF NOT EXISTS snapshots (
    project TEXT NOT NULL, version INTEGER NOT NULL, parent INTEGER, body TEXT NOT NULL,
    PRIMARY KEY (project, version),
    FOREIGN KEY (project, parent) REFERENCES snapshots(project, version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS revisions (
    project TEXT NOT NULL, rev INTEGER NOT NULL, version INTEGER NOT NULL,
    request TEXT, payload TEXT, PRIMARY KEY (project, rev), UNIQUE (project, request),
    FOREIGN KEY (project, version) REFERENCES snapshots(project, version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS redo (
    project TEXT NOT NULL, seq INTEGER NOT NULL, version INTEGER NOT NULL,
    PRIMARY KEY (project, seq), FOREIGN KEY (project, version) REFERENCES snapshots(project, version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS activity (
    project TEXT NOT NULL, rev INTEGER NOT NULL, at INTEGER NOT NULL,
    PRIMARY KEY (project, rev),
    FOREIGN KEY (project, rev) REFERENCES revisions(project, rev)
  ) STRICT;`

export function openStudio (file, { now = Date.now } = {}) {
  let DatabaseSync
  try { ({ DatabaseSync } = createRequire(import.meta.url)('node:sqlite')) } catch {
    check(false, 'sqlite_unavailable')
  }
  const db = new DatabaseSync(file)
  const one = (sql, ...args) => db.prepare(sql).get(...args)
  const run = (sql, ...args) => db.prepare(sql).run(...args)
  function write (fn) {
    try {
      db.exec('BEGIN IMMEDIATE')
      try {
        const result = fn()
        db.exec('COMMIT')
        return result
      } catch (error) {
        // Node versions before isTransaction still need an explicit rollback.
        if (db.isTransaction !== false) db.exec('ROLLBACK')
        throw error
      }
    } catch (error) {
      if (error.errcode === 5 || error.errcode === 6) check(false, 'studio_busy')
      throw error
    }
  }
  try {
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 100')
    write(() => {
      const version = one('PRAGMA user_version').user_version
      check(version === 0 || version === 1 || version === 2, 'unsupported_store')
      if (!version) {
        check(!one('PRAGMA application_id').application_id && !one('SELECT 1 FROM sqlite_schema LIMIT 1'), 'not_studio')
        db.exec(schema + 'PRAGMA user_version = 2; PRAGMA application_id = 1263752277;')
      }
      check(one('PRAGMA application_id').application_id === 1263752277, 'not_studio')
      if (version === 1) {
        db.exec(`CREATE TABLE IF NOT EXISTS activity (
          project TEXT NOT NULL, rev INTEGER NOT NULL, at INTEGER NOT NULL,
          PRIMARY KEY (project, rev),
          FOREIGN KEY (project, rev) REFERENCES revisions(project, rev)
        ) STRICT;`)
        run('INSERT OR IGNORE INTO activity SELECT project, rev, ? FROM revisions', now())
        db.exec('PRAGMA user_version = 2')
      }
    })
  } catch (error) {
    db.close()
    throw error
  }

  const head = key => one('SELECT rev, version FROM revisions WHERE project=? ORDER BY rev DESC LIMIT 1', id(key))
  function read (key, rev) {
    const sql = `SELECT r.rev, s.body FROM revisions r JOIN snapshots s
      ON s.project=r.project AND s.version=r.version WHERE r.project=?`
    if (rev !== undefined) check(Number.isSafeInteger(rev) && rev >= 0, 'invalid_revision')
    const row = rev === undefined ? one(sql + ' ORDER BY r.rev DESC LIMIT 1', id(key)) : one(sql + ' AND r.rev=?', id(key), rev)
    check(row, 'missing_revision')
    const project = validateProject(JSON.parse(row.body))
    check(project.id === key, 'wrong_project')
    return { rev: row.rev, project }
  }
  function updatedAt (key, rev) {
    const row = one('SELECT at FROM activity WHERE project=? AND rev=?', id(key), rev)
    check(row, 'missing_revision')
    return row.at
  }
  function history (key) {
    const current = head(key)
    check(current, 'missing_revision')
    const snapshot = one('SELECT parent FROM snapshots WHERE project=? AND version=?', key, current.version)
    check(snapshot, 'missing_revision')
    return {
      canUndo: snapshot.parent !== null,
      canRedo: Boolean(one('SELECT 1 AS present FROM redo WHERE project=? LIMIT 1', key))
    }
  }

  function create (options) {
    const project = createProject(options)
    const body = JSON.stringify(project)
    return write(() => {
      check(!head(project.id), 'project_exists')
      run('INSERT INTO snapshots VALUES (?,0,NULL,?)', project.id, body)
      run('INSERT INTO revisions VALUES (?,0,0,NULL,NULL)', project.id)
      run('INSERT INTO activity VALUES (?,0,?)', project.id, now())
      return { rev: 0, project }
    })
  }

  function list () {
    const heads = db.prepare('SELECT project, MAX(rev) AS rev FROM revisions GROUP BY project').all()
    return heads.map(row => ({ ...read(row.project, row.rev), updatedAt: updatedAt(row.project, row.rev) }))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.project.id.localeCompare(b.project.id))
  }

  // Preview never takes a write lock, nor is a caller-supplied snapshot writable.
  function preview (key, base, commands) {
    const { rev, project } = read(key)
    check(base === rev, 'stale_revision')
    return { base, project: previewEdits(project, commands) }
  }

  function commit (key, request, validate = undefined) {
    id(key)
    const { requestId, base, action, commands } = request
    const editing = action === 'edit'
    fields(request, editing ? ['requestId', 'base', 'action', 'commands'] : ['requestId', 'base', 'action'])
    id(requestId)
    check(Number.isSafeInteger(base) && base >= 0, 'invalid_revision')
    check(editing || action === 'undo' || action === 'redo', 'invalid_action')
    const payload = JSON.stringify([base, action, commands])
    function previous () {
      const receipt = one('SELECT rev, payload FROM revisions WHERE project=? AND request=?', key, requestId)
      if (receipt) check(receipt.payload === payload, 'request_conflict')
      return receipt?.rev
    }
    const replay = previous()
    if (replay !== undefined) return read(key, replay)

    // Validate and serialize outside the write transaction. Recheck both the
    // request and the head under the lock, including after an undo/redo cycle.
    let body
    if (editing) {
      const { project } = read(key, base)
      const next = applyEdits(project, commands)
      if (validate !== undefined) validate(next)
      body = JSON.stringify(next)
      check(body !== JSON.stringify(project), 'unchanged')
    }
    const saved = write(() => {
      const prior = previous()
      if (prior !== undefined) return prior
      const current = head(key)
      check(current && current.rev === base, 'stale_revision')
      const rev = base + 1
      let version
      if (editing) {
        version = rev
        run('INSERT INTO snapshots VALUES (?,?,?,?)', key, version, current.version, body)
        run('DELETE FROM redo WHERE project=?', key)
      } else if (action === 'undo') {
        version = one('SELECT parent FROM snapshots WHERE project=? AND version=?', key, current.version).parent
        check(version !== null, 'nothing_to_undo')
        run('INSERT INTO redo VALUES (?,?,?)', key, rev, current.version)
      } else {
        const next = one('SELECT seq, version FROM redo WHERE project=? ORDER BY seq DESC LIMIT 1', key)
        check(next, 'nothing_to_redo')
        version = next.version
        run('DELETE FROM redo WHERE project=? AND seq=?', key, next.seq)
      }
      if (!editing && validate !== undefined) validate(read(key, version).project)
      run('INSERT INTO revisions VALUES (?,?,?,?,?)', key, rev, version, requestId, payload)
      run('INSERT INTO activity VALUES (?,?,?)', key, rev, now())
      return rev
    })
    return read(key, saved)
  }
  return { create, read, preview, commit, list, updatedAt, history, close: () => db.close() }
}
