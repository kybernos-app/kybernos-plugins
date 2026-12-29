// Per-workspace document viewers: the people allowed to see the workspace's
// private notes, instructions and direct documents.
//
// A viewer grant is always tied to ONE host-provided team directory:
//   { teamId, members: [{ id, name }] }
// Only the viewer ids are stored — never a name, an e-mail or any other
// personal data. A grant allows a person only while:
//   - the workspace still exists in the current normalized DSH registry
//     (createWorkspaceHosts; pending/invalid records fail closed),
//   - the person is listed in the stored viewerIds of that workspace,
//   - the stored teamId matches the active directory's teamId, and
//   - the person is a current member of that directory's team.
//
// The store is private (`<DSH home>/kybernos/workspace-document-viewers.json`,
// 0600, directory 0700), versioned (`v: 1`), atomic (temp file + fsync +
// rename) and read afresh on every call. A missing store is the empty default
// (`rev: 0`, `teamId: null`, `viewerIds: []`); a damaged store, a wrong version
// or a symlinked store/directory fails closed and is never overwritten.
// Writes carry the exact revision read; a stale revision is refused unchanged.
import { randomBytes } from 'node:crypto'
import {
  closeSync,
  constants as fsConstants,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync
} from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { createWorkspaceHosts } from './workspace-path.mjs'

const STORE_FILE = 'workspace-document-viewers.json'
const MAX_VIEWERS = 1000
const MAX_MEMBERS = 5000
const MAX_ID_CHARS = 200
const UNSAFE_ID = /[\u0000-\u001f\u007f]/
const O_NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0
const PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v) => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID_CHARS && v.trim() !== '' && !UNSAFE_ID.test(v) && !PROTO_KEYS.has(v)
const emptyTable = () => Object.create(null)
const fail = (error) => ({ ok: false, error })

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

/** A host-supplied team directory, validated and reduced to ids/teamId (names are never stored). */
function parseDirectory (directory) {
  if (!isPlain(directory) || !isId(directory.teamId)) return null
  if (!Array.isArray(directory.members) || directory.members.length > MAX_MEMBERS) return null
  const ids = new Set()
  for (const member of directory.members) {
    if (!isPlain(member) || !isId(member.id) || typeof member.name !== 'string') return null
    if (ids.has(member.id)) return null
    ids.add(member.id)
  }
  return { teamId: directory.teamId, ids }
}

/** Strict validation of the versioned store; null means damaged. */
function normalizeStore (raw) {
  if (!isPlain(raw) || raw.v !== 1 || !isPlain(raw.workspaces)) return null
  if (Object.keys(raw).some((k) => k !== 'v' && k !== 'workspaces')) return null
  const workspaces = emptyTable()
  for (const [workspaceId, record] of Object.entries(raw.workspaces)) {
    if (!isId(workspaceId) || !isPlain(record)) return null
    if (Object.keys(record).some((k) => k !== 'rev' && k !== 'teamId' && k !== 'viewerIds')) return null
    if (!Number.isSafeInteger(record.rev) || record.rev < 0) return null
    if (record.teamId !== null && !isId(record.teamId)) return null
    if (!Array.isArray(record.viewerIds) || record.viewerIds.length > MAX_VIEWERS) return null
    const seen = new Set()
    const viewerIds = []
    for (const viewerId of record.viewerIds) {
      if (!isId(viewerId) || seen.has(viewerId)) return null
      seen.add(viewerId)
      viewerIds.push(viewerId)
    }
    if (record.teamId === null && viewerIds.length !== 0) return null
    workspaces[workspaceId] = { rev: record.rev, teamId: record.teamId, viewerIds }
  }
  return workspaces
}

/** Fresh read of the private store. Missing directory/file is the empty store. */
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
      const candidate = join(dir, '.workspace-document-viewers.tmp-' + process.pid + '-' + randomBytes(8).toString('hex'))
      try {
        fd = openSync(candidate, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | O_NOFOLLOW, 0o600)
        tmp = candidate
      } catch (e) {
        if (e.code !== 'EEXIST' && e.code !== 'ELOOP') throw e
      }
    }
    if (fd === null) throw new Error('could not create a temporary viewers file')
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
    if (again !== null && (again.isSymbolicLink() || !again.isFile())) return fail('store-unreadable')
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
 * Create the synchronous document-viewers store for one DSH home.
 * All methods are synchronous; get/set return plain objects and allows
 * returns a boolean. Workspace validity is read fresh through
 * createWorkspaceHosts on every call; nothing is cached.
 */
export function createDocumentViewers ({ home } = {}) {
  const absHome = typeof home === 'string' && home.trim() !== '' && !home.includes('\u0000') && isAbsolute(home) ? resolve(home) : null

  function currentWorkspace (workspaceId) {
    if (absHome === null) return fail('invalid-home')
    if (!isId(workspaceId)) return fail('unknown-workspace')
    const hosts = createWorkspaceHosts({ home: absHome })
    let snapshot
    try {
      snapshot = hosts.snapshot()
    } catch (e) {
      return fail('store-unreadable')
    }
    if (!snapshot.valid) {
      return snapshot.error === 'missing' ? fail('unknown-workspace') : fail('store-unreadable')
    }
    const workspace = Object.hasOwn(snapshot.workspaces, workspaceId) ? snapshot.workspaces[workspaceId] : undefined
    if (workspace === undefined || workspace.error !== null) return fail('unknown-workspace')
    return { ok: true, workspace }
  }

  return {
    /** `{ ok: true, rev, teamId, viewerIds }` or `{ ok: false, error }`. */
    get (workspaceId) {
      if (absHome === null) return fail('invalid-home')
      const current = currentWorkspace(workspaceId)
      if (!current.ok) return current
      const store = readPolicyStore(absHome)
      if (!store.ok) return fail('store-unreadable')
      const record = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
      if (record === null) return { ok: true, rev: 0, teamId: null, viewerIds: [] }
      return { ok: true, rev: record.rev, teamId: record.teamId, viewerIds: record.viewerIds.slice() }
    },

    /**
     * Replace one workspace's grant over the exact revision read.
     * Additions require a host-supplied, team-matched directory and must name
     * known members; existing ids can be removed offline, and clearing all with
     * `teamId: null, viewerIds: []` works even when no directory is available.
     */
    set (input, directory) {
      if (absHome === null) return fail('invalid-home')
      if (!isPlain(input)) return fail('bad-request')
      const { workspaceId, rev, teamId, viewerIds } = input
      if (!isId(workspaceId)) return fail('unknown-workspace')
      if (!Number.isSafeInteger(rev) || rev < 0) return fail('bad-rev')
      if (teamId !== null && !isId(teamId)) return fail('bad-team')
      if (!Array.isArray(viewerIds) || viewerIds.length > MAX_VIEWERS) return fail('bad-viewer-ids')
      const asked = []
      const seen = new Set()
      for (const viewerId of viewerIds) {
        if (!isId(viewerId)) return fail('bad-viewer-ids')
        if (seen.has(viewerId)) continue
        seen.add(viewerId)
        asked.push(viewerId)
      }
      if (teamId === null && asked.length > 0) return fail('bad-viewer-ids')

      const current = currentWorkspace(workspaceId)
      if (!current.ok) return current
      const store = readPolicyStore(absHome)
      if (!store.ok) return fail('store-unreadable')
      const previous = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
      const currentRev = previous === null ? 0 : previous.rev
      if (rev !== currentRev) return fail('changed')
      const currentTeam = previous === null ? null : previous.teamId
      const currentViewers = previous === null ? [] : previous.viewerIds
      const additions = teamId === null ? [] : asked.filter((id) => currentTeam !== teamId || !currentViewers.includes(id))
      if (additions.length > 0) {
        if (directory === null || directory === undefined) return fail('directory-required')
        const parsed = parseDirectory(directory)
        if (parsed === null) return fail('bad-directory')
        if (parsed.teamId !== teamId) return fail('team-mismatch')
        for (const id of additions) if (!parsed.ids.has(id)) return fail('unknown-viewer')
      }

      const next = emptyTable()
      if (store.exists) for (const [id, record] of Object.entries(store.workspaces)) next[id] = record
      const nextRev = currentRev + 1
      next[workspaceId] = { rev: nextRev, teamId, viewerIds: asked }
      const written = writePolicyStore(absHome, next)
      if (!written.ok) return written
      return { ok: true, rev: nextRev, teamId, viewerIds: asked.slice() }
    },

    /**
     * True only when the workspace is currently valid, the person has a stored
     * grant, and the grant's team matches the active directory where the person
     * is still a member. Corrupt stores and invalid directories fail closed.
     */
    allows (workspaceId, personId, directory) {
      try {
        if (absHome === null || !isId(workspaceId) || !isId(personId)) return false
        const current = currentWorkspace(workspaceId)
        if (!current.ok) return false
        const store = readPolicyStore(absHome)
        if (!store.ok) return false
        const record = store.exists && Object.hasOwn(store.workspaces, workspaceId) ? store.workspaces[workspaceId] : null
        if (record === null || record.teamId === null || record.viewerIds.indexOf(personId) < 0) return false
        const parsed = parseDirectory(directory)
        if (parsed === null) return false
        if (parsed.teamId !== record.teamId) return false
        return parsed.ids.has(personId)
      } catch (e) {
        return false
      }
    }
  }
}
