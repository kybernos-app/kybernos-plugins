// Versioned JSON checkpoints for the orchestrator, stored in a private SQLite file.
// A scope (tenant, workspace, user, machine) plus runId is the isolation boundary.
// Every save is one atomic SQLite statement, so two handles (or processes) can never
// both win the same expected version. The path is trusted, owner-controlled storage:
// it never comes from a scope value, nothing here logs, and state stays out of errors.
import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SCOPE_FIELDS = ['tenant', 'workspace', 'user', 'machine']
const BUSY_TIMEOUT_MS = 5000

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS orchestrator_checkpoints (
    tenant TEXT NOT NULL,
    workspace TEXT NOT NULL,
    "user" TEXT NOT NULL,
    machine TEXT NOT NULL,
    run_id TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 1),
    state TEXT NOT NULL,
    PRIMARY KEY (tenant, workspace, "user", machine, run_id)
  ) STRICT
`

const SELECT_SQL = `
  SELECT version, state FROM orchestrator_checkpoints
  WHERE tenant = ? AND workspace = ? AND "user" = ? AND machine = ? AND run_id = ?
`

// Create-only: a conflicting row yields no RETURNING row, which the caller reports as CONFLICT.
const INSERT_SQL = `
  INSERT INTO orchestrator_checkpoints (tenant, workspace, "user", machine, run_id, version, state)
  VALUES (?, ?, ?, ?, ?, 1, ?)
  ON CONFLICT (tenant, workspace, "user", machine, run_id) DO NOTHING
  RETURNING version
`

// Compare-and-swap: the version predicate and the write happen in the same statement.
const UPDATE_SQL = `
  UPDATE orchestrator_checkpoints
  SET version = version + 1, state = ?
  WHERE tenant = ? AND workspace = ? AND "user" = ? AND machine = ? AND run_id = ? AND version = ?
  RETURNING version
`

function conflictError() {
  const error = new Error('checkpoint version conflict')
  error.name = 'CheckpointConflictError'
  error.code = 'CONFLICT'
  return error
}

function closedError() {
  const error = new Error('checkpoint store is closed')
  error.code = 'CLOSED'
  return error
}

function scopeValues(scope) {
  if (scope === null || typeof scope !== 'object' || Array.isArray(scope)) {
    throw new TypeError('scope must be an object with tenant, workspace, user and machine')
  }
  const values = []
  for (const field of SCOPE_FIELDS) {
    const value = scope[field]
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new TypeError(`scope.${field} must be a non-empty string`)
    }
    values.push(value)
  }
  return values
}

function runIdValue(runId) {
  if (typeof runId !== 'string' || runId.trim().length === 0) {
    throw new TypeError('runId must be a non-empty string')
  }
  return runId
}

function encodeState(state) {
  let json
  try {
    json = JSON.stringify(state)
  } catch {
    throw new TypeError('state must be JSON-serializable')
  }
  if (json === undefined) throw new TypeError('state must be JSON-serializable')
  return json
}

function decodeState(text) {
  try {
    return JSON.parse(text)
  } catch {
    // Do not echo stored text: it may hold data the caller considers private.
    const error = new Error('stored checkpoint state is not valid JSON')
    error.code = 'CORRUPT_STATE'
    throw error
  }
}

function checkpointFile(path) {
  if (typeof path !== 'string' || path.trim().length === 0) {
    throw new TypeError('checkpoint store path must be a non-empty string')
  }
  if (path.includes('\0')) throw new TypeError('checkpoint store path must not contain NUL')
  if (path === ':memory:') return path
  // Only a filesystem path is accepted; SQLite URI filenames and their options are refused.
  if (path.startsWith('file:')) throw new TypeError('checkpoint store path must be a filesystem path')
  return resolve(path)
}

// Create missing parents as owner-only and make sure the file itself is owner-only.
// Existing directories are left alone; SQLite then creates its journal beside a 0600 file.
function preparePrivateFile(file) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const descriptor = openSync(file, 'a', 0o600)
  closeSync(descriptor)
  chmodSync(file, 0o600)
}

/**
 * Open a checkpoint store at a trusted private filesystem path (or ':memory:').
 * All methods are synchronous:
 *   read(scope, runId) -> null | { version, state }
 *   save(scope, runId, expectedVersion, state) -> new numeric version
 *     expectedVersion === 0 creates only; a stale or missing expected version throws code CONFLICT.
 *   close() (idempotent; later calls throw code CLOSED).
 */
export function openCheckpointStore(path) {
  const file = checkpointFile(path)
  if (file !== ':memory:') preparePrivateFile(file)

  let db = null
  let selectStatement
  let insertStatement
  let updateStatement
  try {
    db = new DatabaseSync(file)
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`)
    db.exec(SCHEMA_SQL)
    selectStatement = db.prepare(SELECT_SQL)
    insertStatement = db.prepare(INSERT_SQL)
    updateStatement = db.prepare(UPDATE_SQL)
  } catch (error) {
    if (db !== null) {
      try { db.close() } catch { /* keep the original error */ }
    }
    throw error
  }

  let closed = false
  const ensureOpen = () => { if (closed) throw closedError() }

  function read(scope, runId) {
    ensureOpen()
    const [tenant, workspace, user, machine] = scopeValues(scope)
    const id = runIdValue(runId)
    const row = selectStatement.get(tenant, workspace, user, machine, id)
    if (row === undefined) return null
    return { version: Number(row.version), state: decodeState(row.state) }
  }

  function save(scope, runId, expectedVersion, state) {
    ensureOpen()
    const [tenant, workspace, user, machine] = scopeValues(scope)
    const id = runIdValue(runId)
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      throw new TypeError('expectedVersion must be a non-negative safe integer')
    }
    const json = encodeState(state)
    const row = expectedVersion === 0
      ? insertStatement.get(tenant, workspace, user, machine, id, json)
      : updateStatement.get(json, tenant, workspace, user, machine, id, expectedVersion)
    if (row === undefined) throw conflictError()
    return Number(row.version)
  }

  function close() {
    if (closed) return
    closed = true
    db.close()
  }

  return Object.freeze({ read, save, close })
}
