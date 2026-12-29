import { mkdirSync, openSync, closeSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

// Store identifiers only. No prompts, policy decisions, credentials or grants.
// A claim must atomically consume the exact pending pair and bind its turn.
export function createAutomationWorkerScope(getSession, fileOf = () => ':memory:') {
  let db, broken = false
  const sid = agent => agent?.session?.id ?? agent?.id
  const open = create => {
    if (db) return db
    const file = fileOf()
    if (file !== ':memory:') {
      if (!create && !statSync(file, { throwIfNoEntry: false })) return null
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
      closeSync(openSync(file, 'a', 0o600))
    }
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
    db = new DatabaseSync(file)
    db.exec(`PRAGMA busy_timeout=1000; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS pending(requestId TEXT PRIMARY KEY, sessionId TEXT NOT NULL, taskId TEXT NOT NULL, local INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS active(id TEXT PRIMARY KEY, requestId TEXT NOT NULL, sessionId TEXT NOT NULL, taskId TEXT NOT NULL, local INTEGER NOT NULL, turn INTEGER, child INTEGER NOT NULL) STRICT;`)
    return db
  }
  const run = (fn, write = false, enqueue = false) => {
    if (!broken) try {
      if (!open(enqueue)) return null
      if (write) db.exec('BEGIN IMMEDIATE')
      const result = fn()
      if (write) db.exec('COMMIT')
      return result
    } catch {
      try { if (db?.isTransaction) db.exec('ROLLBACK') } catch { /* fail closed */ }
      broken = true
    }
    if (enqueue) throw new Error('Automation worker scope unavailable')
    return { unavailable: true }
  }
  const current = id => db.prepare('SELECT * FROM active WHERE id=?').get(id)
  const lookup = agent => {
    if (!db.prepare('SELECT 1 FROM active LIMIT 1').get()) return null
    let id = sid(agent)
    const seen = new Set()
    while (typeof id === 'string' && !seen.has(id) && seen.size < 64) {
      const row = current(id)
      if (row) return { ...row, local: !!row.local, child: !!row.child }
      seen.add(id)
      id = (getSession(id) ?? (id === sid(agent) ? agent.session : null))?.header?.parentSession
    }
    return null
  }
  const bind = (id, row, turn, child) => db.prepare('INSERT OR REPLACE INTO active VALUES(?,?,?,?,?,?,?)')
    .run(id, row.requestId, row.sessionId, row.taskId, Number(row.local), turn ?? null, Number(child))
  const clear = agent => {
    const id = sid(agent)
    if (id) run(() => db.prepare('DELETE FROM active WHERE id=?').run(id))
  }
  const binding = agent => run(() => lookup(agent))
  return {
    enqueue(sessionId, requestId, taskId, local = false) {
      if (!sessionId || !requestId || !taskId || !run(() => {
        if (db.prepare('SELECT count(*) AS n FROM pending').get().n >= 4096) return false
        return db.prepare('INSERT OR IGNORE INTO pending VALUES(?,?,?,?)').run(requestId, sessionId, taskId, Number(local)).changes === 1
      }, true, true)) throw new Error('Automation worker scope unavailable')
    },
    cancel(requestId) { run(() => db.prepare('DELETE FROM pending WHERE requestId=?').run(requestId)) },
    discard({ agent, message }) {
      const request = message?.source?.rpcId
      if (request && sid(agent)) run(() => db.prepare('DELETE FROM pending WHERE requestId=? AND sessionId=?').run(request, sid(agent)))
    },
    claim({ agent, message, turn }) {
      const id = sid(agent)
      if (!id) return
      run(() => {
        const request = message?.source?.rpcId
        const match = request && db.prepare('DELETE FROM pending WHERE requestId=? AND sessionId=? RETURNING *').get(request, id)
        if (match) return bind(id, match, turn, false)
        const row = current(id)
        if (row && !row.child && row.requestId !== request && Number.isFinite(turn) && (row.turn === null || turn > row.turn)) db.prepare('DELETE FROM active WHERE id=?').run(id)
      }, true)
    },
    status({ agent, status }) {
      const id = sid(agent)
      if (!id) return
      if (status === 'running') run(() => {
        if (current(id)) return
        const parent = lookup(agent)
        if (parent) bind(id, parent, parent.turn, true)
      }, true)
      else if (['idle', 'stopped', 'failed'].includes(status)) clear(agent)
    },
    dispose: clear,
    close() { db?.close(); db = undefined },
    binding,
    resolve(agent) { return binding(agent)?.taskId ?? null },
    unavailable() { return broken },
  }
}
