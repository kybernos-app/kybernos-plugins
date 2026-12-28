// Per-workspace chat policy for automatic DSH workspace context.
//
// A workspace with no stored policy is a legacy workspace and stays open
// (`mode: 'all'`). Otherwise the owner chooses `all`, `selected` (only the
// listed sessions; an empty list is valid) or `off`. Sessions are accepted
// only when `workspace-path.mjs` resolves them to THIS workspace as their one
// and only workspace: a foreign or ambiguous id is never granted.
//
// The policy lives privately in `<DSH home>/kybernos/workspace-chat-policy.json`
// (0600 file, 0700 directory, atomic temp-file + rename, versioned `v: 1`).
// Every call reads the file and the DSH workspace registry afresh, so an update
// or a membership change is visible at once. A missing file is the legacy
// default; a damaged file, a wrong version or a symlinked store fails closed
// (reads answer `store-unreadable`, `allows` answers false, writes refuse to
// overwrite it). A write carries the exact revision it read: a stale revision
// is refused with `changed` and leaves the file untouched.
import { randomBytes } from 'node:crypto'
import { closeSync, constants as fsConstants, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { normalizeWorkspaceHosts, workspaceOfSession } from './workspace-path.mjs'

export const CHAT_POLICY_MODES = Object.freeze(['all', 'selected', 'off'])

const STORE_FILE = 'workspace-chat-policy.json'
const MAX_SESSIONS = 5000
const MAX_ID_CHARS = 200
const MAX_SESSION_CHARS = 512
const UNSAFE_ID = /[\u0000-\u001f\u007f]/
const O_NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID_CHARS && !UNSAFE_ID.test(v) && !PROTO_KEYS.has(v)
const isSession = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_SESSION_CHARS && !UNSAFE_ID.test(v)
const emptyTable = () => Object.create(null)
const fail = (error) => ({ ok: false, error })

/** A session is grantable only when it belongs uniquely to a usable workspace (workspace-path error is null). */
function isUniqueMember (table, workspaceId, sessionId) {
  const workspace = Object.hasOwn(table, workspaceId) ? table[workspaceId] : undefined
  return workspace !== undefined && workspace.error === null && workspaceOfSession(table, sessionId) === workspaceId
}

/** Fresh realpath of the home directory (an ancestor symlink such as /var is an anchor, not an escape). */
function homeRealOf (absHome) {
  if (absHome === null) return null
  try {
    const real = realpathSync(absHome)
    return statSync(real).isDirectory() ? real : null
  } catch (e) {
    return null
  }
}

/** Read the DSH workspace registry afresh and normalize it through workspace-path.mjs. */
function readWorkspaceTable (homeReal) {
  if (homeReal === null) return { ok: true, table: emptyTable() }
  let text
  try {
    text = readFileSync(join(homeReal, 'storages', 'workspace.json'), 'utf8')
  } catch (e) {
    return e.code === 'ENOENT' ? { ok: true, table: emptyTable() } : { ok: false }
  }
  let doc
  try {
    doc = JSON.parse(text)
  } catch (e) {
    return { ok: false }
  }
  const snapshot = normalizeWorkspaceHosts(doc)
  return snapshot.valid ? { ok: true, table: snapshot.workspaces } : { ok: false }
}

/** Strict validation of the versioned policy file; null means damaged. */
function normalizeStore (raw) {
  if (!isPlain(raw) || raw.v !== 1 || !isPlain(raw.workspaces)) return null
  if (Object.keys(raw).some((k) => k !== 'v' && k !== 'workspaces')) return null
  const workspaces = emptyTable()
  for (const [workspaceId, record] of Object.entries(raw.workspaces)) {
    if (!isId(workspaceId) || !isPlain(record)) return null
    if (Object.keys(record).some((k) => k !== 'rev' && k !== 'mode' && k !== 'sessionIds')) return null
    if (!Number.isSafeInteger(record.rev) || record.rev < 0) return null
    if (!CHAT_POLICY_MODES.includes(record.mode)) return null
    if (!Array.isArray(record.sessionIds) || record.sessionIds.length > MAX_SESSIONS) return null
    const seen = new Set()
    const sessionIds = []
    for (const sessionId of record.sessionIds) {
      if (!isSession(sessionId) || seen.has(sessionId)) return null
      seen.add(sessionId)
      sessionIds.push(sessionId)
    }
    if (record.mode !== 'selected' && sessionIds.length !== 0) return null
    workspaces[workspaceId] = { rev: record.rev, mode: record.mode, sessionIds }
  }
  return workspaces
}

/** Fresh read of the private store. Missing directory/file is the empty (legacy) store. */
function readPolicyStore (absHome) {
  const homeReal = homeRealOf(absHome)
  if (homeReal === null) return { ok: true, exists: false, workspaces: emptyTable(), homeReal: null }
  const dir = join(homeReal, 'kybernos')
  let dirStat
  try {
    dirStat = lstatSync(dir)
  } catch (e) {
    if (e.code === 'ENOENT') return { ok: true, exists: false, workspaces: emptyTable(), homeReal }
    return { ok: false }
  }
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return { ok: false }
  const file = join(dir, STORE_FILE)
  let fileStat
  try {
    fileStat = lstatSync(file)
  } catch (e) {
    if (e.code === 'ENOENT') return { ok: true, exists: false, workspaces: emptyTable(), homeReal }
    return { ok: false }
  }
  if (fileStat.isSymbolicLink() || !fileStat.isFile()) return { ok: false }
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch (e) {
    return e.code === 'ENOENT' ? { ok: true, exists: false, workspaces: emptyTable(), homeReal } : { ok: false }
  }
  let raw
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false }
  }
  const workspaces = normalizeStore(raw)
  return workspaces === null ? { ok: false } : { ok: true, exists: true, workspaces, homeReal }
}

/** Atomic private replace: hidden temp file in the verified real directory, fsync, rename. */
function writePolicyStore (absHome, workspaces) {
  const homeReal = homeRealOf(absHome)
  if (homeReal === null) return fail('store-write-failed')
  const dir = join(homeReal, 'kybernos')
  try {
    mkdirSync(dir, { mode: 0o700 })
  } catch (e) {
    if (e.code !== 'EEXIST') return fail('store-write-failed')
  }
  let dirStat
  try {
    dirStat = lstatSync(dir)
  } catch (e) {
    return fail('store-write-failed')
  }
  if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) return fail('store-unreadable')
  const file = join(dir, STORE_FILE)
  let current = null
  try {
    current = lstatSync(file)
  } catch (e) {
    if (e.code !== 'ENOENT') return fail('store-write-failed')
  }
  if (current !== null && (current.isSymbolicLink() || !current.isFile())) return fail('store-unreadable')

  const payload = Buffer.from(JSON.stringify({ v: 1, workspaces }) + '\n', 'utf8')
  let tmp = null
  let fd = null
  try {
    for (let attempt = 0; attempt < 4 && fd === null; attempt++) {
      const candidate = join(dir, '.workspace-chat-policy.tmp-' + process.pid + '-' + randomBytes(8).toString('hex'))
      try {
        fd = openSync(candidate, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | O_NOFOLLOW, 0o600)
        tmp = candidate
      } catch (e) {
        if (e.code !== 'EEXIST' && e.code !== 'ELOOP') throw e
      }
    }
    if (fd === null) throw new Error('could not create a temporary policy file')
    let offset = 0
    while (offset < payload.length) offset += writeSync(fd, payload, offset, payload.length - offset)
    fsyncSync(fd)
    closeSync(fd)
    fd = null
    // Refuse a symlink swapped in after the first check; rename would replace
    // the link itself, but this store must never silently replace a link.
    let again = null
    try {
      again = lstatSync(file)
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
    if (again !== null && (again.isSymbolicLink() || !again.isFile())) {
      return fail('store-unreadable')
    }
    renameSync(tmp, file)
    tmp = null
    return { ok: true }
  } catch (e) {
    if (e.code === 'ELOOP') return fail('store-unreadable')
    return fail('store-write-failed')
  } finally {
    if (fd !== null) { try { closeSync(fd) } catch (e) { /* closed by the failure */ } }
    if (tmp !== null) { try { unlinkSync(tmp) } catch (e) { /* already gone */ } }
  }
}

/**
 * Create the synchronous chat-policy store for one DSH home.
 * All methods are synchronous; `get`/`set` return plain objects and `allows`
 * returns a boolean. Nothing is cached between calls.
 */
export function createWorkspaceChatPolicy ({ home } = {}) {
  const absHome = typeof home === 'string' && home.trim() !== '' && !home.includes('\u0000') && isAbsolute(home) ? resolve(home) : null

  function workspacesNow () {
    if (absHome === null) return { ok: false, error: 'invalid-home' }
    const table = readWorkspaceTable(homeRealOf(absHome))
    return table.ok ? { ok: true, table: table.table } : { ok: false, error: 'store-unreadable' }
  }

  return {
    /** `{ ok: true, rev, mode, sessionIds }` or `{ ok: false, error }`. Missing record = legacy `all`, rev 0. */
    get (workspaceId) {
      if (absHome === null) return fail('invalid-home')
      if (!isId(workspaceId)) return fail('unknown-workspace')
      const ws = workspacesNow()
      if (!ws.ok) return fail(ws.error)
      if (!Object.hasOwn(ws.table, workspaceId)) return fail('unknown-workspace')
      const store = readPolicyStore(absHome)
      if (!store.ok) return fail('store-unreadable')
      const record = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
      if (record === null) return { ok: true, rev: 0, mode: 'all', sessionIds: [] }
      // Never reveal or hand back a session that moved out, vanished or is
      // now ambiguous; only the still-valid members of a usable workspace.
      const sessionIds = record.mode === 'selected'
        ? record.sessionIds.filter((sessionId) => isUniqueMember(ws.table, workspaceId, sessionId))
        : []
      return { ok: true, rev: record.rev, mode: record.mode, sessionIds }
    },

    /** Write a policy over the exact revision read; stale writes are refused with `changed`. */
    set (input) {
      if (absHome === null) return fail('invalid-home')
      if (!isPlain(input)) return fail('bad-request')
      const { workspaceId, rev, mode, sessionIds } = input
      if (!isId(workspaceId)) return fail('unknown-workspace')
      if (!Number.isSafeInteger(rev) || rev < 0) return fail('bad-rev')
      if (!CHAT_POLICY_MODES.includes(mode)) return fail('bad-mode')
      if (mode === 'selected') {
        if (!Array.isArray(sessionIds) || sessionIds.length > MAX_SESSIONS) return fail('bad-session-ids')
      } else if (sessionIds !== undefined && (!Array.isArray(sessionIds) || sessionIds.length > MAX_SESSIONS)) {
        return fail('bad-session-ids')
      }
      const ws = workspacesNow()
      if (!ws.ok) return fail(ws.error)
      if (!Object.hasOwn(ws.table, workspaceId)) return fail('unknown-workspace')
      const store = readPolicyStore(absHome)
      if (!store.ok) return fail('store-unreadable')
      const current = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
      const currentRev = current === null ? 0 : current.rev
      if (rev !== currentRev) return fail('changed')

      let kept = []
      if (mode === 'selected') {
        const seen = new Set()
        for (const sessionId of sessionIds) {
          if (!isSession(sessionId)) return fail('bad-session-ids')
          if (seen.has(sessionId)) continue
          seen.add(sessionId)
          // Unique membership through workspace-path.mjs: a session owned by
          // another workspace, by two workspaces or by none is never granted.
          // A workspace with an error (invalid/pending environment…) grants nothing.
          if (!isUniqueMember(ws.table, workspaceId, sessionId)) return fail('foreign-session')
          kept.push(sessionId)
        }
      } else if (sessionIds !== undefined) {
        for (const sessionId of sessionIds) if (!isSession(sessionId)) return fail('bad-session-ids')
        kept = []
      }

      const next = emptyTable()
      if (store.exists) {
        for (const [id, record] of Object.entries(store.workspaces)) next[id] = record
      }
      const nextRev = currentRev + 1
      next[workspaceId] = { rev: nextRev, mode, sessionIds: kept }
      const written = writePolicyStore(absHome, next)
      if (!written.ok) return written
      return { ok: true, rev: nextRev, mode, sessionIds: kept.slice() }
    },

    /**
     * True only when workspaceOfSession resolves this session to one unique
     * workspace and that workspace's policy allows it. Any unreadable or
     * damaged store, unknown/ambiguous membership fails closed.
     */
    allows (sessionId) {
      try {
        if (absHome === null || !isSession(sessionId)) return false
        const table = readWorkspaceTable(homeRealOf(absHome))
        if (!table.ok) return false
        const workspaceId = workspaceOfSession(table.table, sessionId)
        if (workspaceId === null) return false
        const workspace = Object.hasOwn(table.table, workspaceId) ? table.table[workspaceId] : undefined
        if (workspace === undefined || workspace.error !== null) return false
        const store = readPolicyStore(absHome)
        if (!store.ok) return false
        const record = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
        if (record === null) return true // legacy workspace: default all
        if (record.mode === 'all') return true
        if (record.mode === 'off') return false
        return record.sessionIds.includes(sessionId)
      } catch (e) {
        return false
      }
    },
  }
}
