import { mkdirSync, openSync, closeSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

// Store identifiers and exact tool exclusions only. No prompts, credentials or grants.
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
    if (db.prepare('PRAGMA user_version').get().user_version === 0) {
      db.exec('BEGIN IMMEDIATE')
      if (db.prepare('PRAGMA user_version').get().user_version === 0) db.exec(`
        ALTER TABLE pending ADD COLUMN exclusions TEXT NOT NULL DEFAULT '[]';
        ALTER TABLE active ADD COLUMN exclusions TEXT NOT NULL DEFAULT '[]';
        PRAGMA user_version=1;`)
      db.exec('COMMIT')
    }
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
      if (row) return { ...row, local: !!row.local, child: !!row.child, unavailable: row.exclusions === 'mixed' }
      seen.add(id)
      id = (getSession(id) ?? (id === sid(agent) ? agent.session : null))?.header?.parentSession
    }
    return null
  }
  const bind = (id, row, turn, child) => db.prepare('INSERT OR REPLACE INTO active VALUES(?,?,?,?,?,?,?,?)')
    .run(id, row.requestId, row.sessionId, row.taskId, Number(row.local), turn ?? null, Number(child), row.exclusions)
  const clear = agent => {
    const id = sid(agent)
    if (id) run(() => db.prepare('DELETE FROM active WHERE id=?').run(id))
  }
  const binding = agent => run(() => lookup(agent))
  return {
    enqueue(sessionId, requestId, taskId, local = false, deniedTools = []) {
      if (!sessionId || !requestId || !taskId || !validToolExclusions(deniedTools) || !run(() => {
        if (db.prepare('SELECT count(*) AS n FROM pending').get().n >= 4096) return false
        return db.prepare('INSERT OR IGNORE INTO pending VALUES(?,?,?,?,?)').run(requestId, sessionId, taskId, Number(local), JSON.stringify(deniedTools)).changes === 1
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
        const row = current(id)
        if (match) {
          // A batched turn cannot safely spend against two different runs.
          if (row && (row.child || row.turn === turn) && row.requestId !== request) match.exclusions = 'mixed'
          return bind(id, match, turn, false)
        }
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

export const validToolExclusions = names => Array.isArray(names) && names.length <= 64 &&
  new Set(names).size === names.length && names.every(name => typeof name === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,159}$/.test(name))

// A later restriction applies immediately. Removing one cannot upgrade a run
// already queued or its surviving children. This hook never authorizes a tool.
export function automationToolGuard(scope, readTasks) {
  const unavailable = () => ({ kind: 'deny', reason: 'Automation permissions unavailable.' })
  return async (exec, next) => {
    const binding = scope.binding(exec?.agent)
    if (!binding) return next()
    if (binding.unavailable) return unavailable()
    if (!binding.local) return next()
    try {
      const pinned = JSON.parse(binding.exclusions)
      const matches = (await readTasks()).filter(t => t?.id === binding.taskId)
      if (matches.length !== 1 || matches[0].cloud || matches[0].published) return unavailable()
      const { deniedTools = [] } = matches[0]
      if (!validToolExclusions(pinned) || !validToolExclusions(deniedTools) || !exec.name) return unavailable()
      if (pinned.includes(exec.name) || deniedTools.includes(exec.name)) return { kind: 'deny', reason: 'This tool is disabled for this automation.' }
    } catch { return unavailable() }
    return next()
  }
}
