// Workspace documents: private per-workspace document store under the DSH home.
//
// Layout (never inside the workspace's project folder):
//   <home>/kybernos/workspace-documents/<sha256(workspaceId)>/wd-<random>.wd
//
// Each document is ONE self-describing file: one JSON header line followed by
// the raw bytes. A document is written to a hidden temporary file and renamed
// into place, so readers only ever see a complete file or nothing. Mutations of
// one workspace are serialised in-process and across processes by a lock file.
// Storage directories are 0700, files 0600. Every directory of the private
// chain and every document file is checked with lstat/O_NOFOLLOW: a symlink is
// refused (unsafe-path), never followed.
import { createHash, randomBytes } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, rename, stat, unlink } from 'node:fs/promises'
import { extname, isAbsolute, join, resolve } from 'node:path'

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_DOCUMENTS = 100
export const MAX_NAME_CHARS = 255
export const DOCUMENT_ID_PREFIX = 'wd-'

const MAX_WORKSPACE_ID_CHARS = 200
const HEADER_LIMIT = 8192
const MAX_BASE64_CHARS = 4 * Math.ceil(MAX_FILE_BYTES / 3)
const DOCUMENT_ID_RE = /^wd-[A-Za-z0-9_-]{1,64}$/
const DOCUMENT_FILE_RE = /^(wd-[A-Za-z0-9_-]{1,64})\.wd$/
const UNSAFE_NAME_RE = /[/\\\u0000-\u001f\u007f-\u009f]/
const O_NOFOLLOW = fsConstants.O_NOFOLLOW ?? 0
const LOCK_FILE = '.lock'
const LOCK_RECLAIM_FILE = '.lock-reclaim'
const LOCK_WAIT_MS = 10_000
const LOCK_UNKNOWN_STALE_MS = 30_000
const LOCK_POLL_MS = 8
const STORAGE_SEGMENTS = Object.freeze(['kybernos', 'workspace-documents'])

/** An error with a stable code and an HTTP status hint for route handlers. */
export class WorkspaceDocumentsError extends Error {
  constructor (code, message, { status, cause } = {}) {
    super(message)
    this.name = 'WorkspaceDocumentsError'
    this.code = code
    if (status !== undefined) this.status = status
    if (cause !== undefined) this.cause = cause
  }
}

const fail = (code, message, status) => new WorkspaceDocumentsError(code, message, { status })
const invalidHome = (message = 'home must be an existing absolute directory path') => fail('invalid-home', message, 400)
const invalidWorkspace = () => fail('invalid-workspace', 'workspace id is invalid', 400)
const invalidName = (message = 'document name is invalid') => fail('invalid-name', message, 400)
const invalidBase64 = () => fail('invalid-base64', 'base64 must be canonical standard base64', 400)
const invalidId = () => fail('invalid-id', 'document id is invalid', 400)
const notFound = () => fail('not-found', 'document not found', 404)
const unsafePath = (message = 'workspace document storage is not a private directory') => fail('unsafe-path', message, 500)
const corrupt = (message = 'stored document is corrupted') => fail('corrupt', message, 500)
const busy = (message = 'workspace documents are busy') => fail('busy', message, 503)

// ── pure validation ─────────────────────────────────────────────────────────

function validateHome (home) {
  if (typeof home !== 'string' || home.length === 0 || home.includes('\u0000') || !isAbsolute(home)) {
    throw invalidHome()
  }
  return resolve(home)
}

function validateWorkspaceId (workspaceId) {
  if (typeof workspaceId !== 'string' || workspaceId.length === 0 || workspaceId.length > MAX_WORKSPACE_ID_CHARS) {
    throw invalidWorkspace()
  }
  if (workspaceId.trim() !== workspaceId || workspaceId === '.' || workspaceId === '..' || workspaceId.includes('..') || UNSAFE_NAME_RE.test(workspaceId)) {
    throw invalidWorkspace()
  }
  return workspaceId
}

function validateId (id) {
  if (typeof id !== 'string' || !DOCUMENT_ID_RE.test(id)) throw invalidId()
  return id
}

function workspaceDirectoryName (workspaceId) {
  return createHash('sha256').update(workspaceId, 'utf8').digest('hex')
}

function isCleanName (name) {
  return typeof name === 'string' &&
    name.length > 0 &&
    name.length <= MAX_NAME_CHARS &&
    name === name.trim() &&
    name !== '.' &&
    name !== '..' &&
    !UNSAFE_NAME_RE.test(name)
}

function normalizeName (name) {
  if (typeof name !== 'string') throw invalidName('document name must be a string')
  const trimmed = name.trim()
  if (!isCleanName(trimmed)) throw invalidName()
  return trimmed
}

function extensionOf (name) {
  return extname(name).slice(1).toLowerCase()
}

function decodeBase64 (base64) {
  if (typeof base64 !== 'string') throw invalidBase64()
  if (base64.length > MAX_BASE64_CHARS) {
    throw fail('too-large', `a document cannot exceed ${MAX_FILE_BYTES} bytes`, 413)
  }
  // Linear scan: a grouped regex overflows the stack on a 7 MB string.
  const length = base64.length
  if (length % 4 !== 0) throw invalidBase64()
  let padding = 0
  if (length > 0 && base64.charCodeAt(length - 1) === 61) padding += 1
  if (length > 1 && base64.charCodeAt(length - 2) === 61) padding += 1
  for (let i = 0; i < length - padding; i++) {
    const c = base64.charCodeAt(i)
    const isBase64Char = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 43 || c === 47
    if (!isBase64Char) throw invalidBase64()
  }
  const size = (length / 4) * 3 - padding
  if (size > MAX_FILE_BYTES) {
    throw fail('too-large', `a document cannot exceed ${MAX_FILE_BYTES} bytes`, 413)
  }
  const bytes = Buffer.from(base64, 'base64')
  if (bytes.length !== size) throw invalidBase64()
  // Reject non-canonical encodings (non-zero pad bits, for example 'AB==').
  if (bytes.length > 0 && bytes.toString('base64') !== base64) throw invalidBase64()
  return bytes
}

function encodeDocumentFile (meta, bytes) {
  const header = Buffer.from(JSON.stringify({
    v: 1,
    id: meta.id,
    name: meta.name,
    size: meta.size,
    ext: meta.ext,
    at: meta.at,
  }) + '\n', 'utf8')
  return Buffer.concat([header, bytes])
}

/** Parse and fully validate the header line (bytes [0, newline]) of a stored file. */
function parseDocumentHeader (buffer, newline, expectedId, fileSize) {
  let raw
  try {
    raw = JSON.parse(buffer.subarray(0, newline).toString('utf8'))
  } catch (e) {
    throw new WorkspaceDocumentsError('corrupt', 'stored document header is unreadable', { status: 500, cause: e })
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw corrupt()
  const ok = raw.v === 1 &&
    raw.id === expectedId &&
    isCleanName(raw.name) &&
    typeof raw.ext === 'string' &&
    raw.ext === extensionOf(raw.name) &&
    Number.isSafeInteger(raw.size) && raw.size >= 0 && raw.size <= MAX_FILE_BYTES &&
    Number.isSafeInteger(raw.at) && raw.at >= 0
  if (!ok) throw corrupt('stored document header is invalid')
  if (fileSize !== newline + 1 + raw.size) throw corrupt('stored document size does not match its header')
  return { id: raw.id, name: raw.name, size: raw.size, ext: raw.ext, at: raw.at }
}

function copyRecord (record) {
  return { id: record.id, name: record.name, size: record.size, ext: record.ext, at: record.at }
}

// ── private storage chain ───────────────────────────────────────────────────

async function resolveHome (absHome, create) {
  if (create) {
    try {
      await mkdir(absHome, { recursive: true, mode: 0o700 })
    } catch (e) {
      throw new WorkspaceDocumentsError('invalid-home', 'home cannot be created', { status: 400, cause: e })
    }
  }
  let homeReal
  try {
    homeReal = await realpath(absHome)
  } catch (e) {
    if (!create && e.code === 'ENOENT') return null
    throw new WorkspaceDocumentsError('invalid-home', 'home is not accessible', { status: 400, cause: e })
  }
  let homeStat
  try {
    homeStat = await stat(homeReal)
  } catch (e) {
    throw new WorkspaceDocumentsError('invalid-home', 'home is not accessible', { status: 400, cause: e })
  }
  if (!homeStat.isDirectory()) throw invalidHome('home must be a directory')
  return homeReal
}

/**
 * Return the private directory of one workspace, or null when it does not
 * exist yet and `create` is false. The DSH home itself is resolved with
 * realpath (temporary directories may live under a symlink such as /var);
 * every directory created or used BELOW it must be a real directory, never a
 * symlink. Every directory is created 0700; files are created 0600.
 */
async function getStorageDirectory (absHome, workspaceId, { create }) {
  const homeReal = await resolveHome(absHome, create)
  if (homeReal === null) return null
  const segments = [...STORAGE_SEGMENTS, workspaceDirectoryName(workspaceId)]
  let current = homeReal
  for (let i = 0; i < segments.length; i++) {
    const name = segments[i]
    const next = join(current, name)
    let st
    try {
      st = await lstat(next)
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      if (!create) return null
      try {
        await mkdir(next, { mode: 0o700 })
      } catch (err) {
        if (err.code !== 'EEXIST') throw err
      }
      try {
        st = await lstat(next)
      } catch (err) {
        if (err.code === 'ENOENT') return null
        throw err
      }
    }
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw unsafePath('workspace document storage component is not a real directory')
    }
    current = next
  }
  return current
}

async function openRegularFile (path) {
  let st
  try {
    st = await lstat(path)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (st.isSymbolicLink() || !st.isFile()) throw unsafePath('document path is not a regular file')
  let fh
  try {
    fh = await open(path, fsConstants.O_RDONLY | O_NOFOLLOW)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    if (e.code === 'ELOOP') throw unsafePath('document path is a symbolic link')
    throw e
  }
  try {
    const fst = await fh.stat()
    if (!fst.isFile() || fst.dev !== st.dev || fst.ino !== st.ino) {
      throw unsafePath('document path changed while opening')
    }
    return { fh, stat: fst }
  } catch (e) {
    await fh.close().catch(() => {})
    throw e
  }
}

async function withOpenRegularFile (path, consume) {
  const opened = await openRegularFile(path)
  if (opened === null) return null
  try {
    return await consume(opened.fh, opened.stat)
  } finally {
    await opened.fh.close().catch(() => {})
  }
}

// ── serialisation: in-process queue + cross-process lock file ───────────────

const queues = new Map()

async function serialize (key, task) {
  const previous = queues.get(key) ?? Promise.resolve()
  let release
  const gate = new Promise((resolveGate) => { release = resolveGate })
  const tail = previous.then(() => gate)
  queues.set(key, tail)
  await previous
  try {
    return await task()
  } finally {
    release()
    if (queues.get(key) === tail) queues.delete(key)
  }
}

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms))

function processIsAlive (pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return e.code === 'EPERM'
  }
}

/**
 * Reclaim a lock whose owner process is gone. A small guard file serialises
 * reclamation between waiters; the lock inode must still be the one inspected
 * before it is removed, so a freshly acquired lock is never deleted.
 */
async function reclaimDeadLock (dir, lockPath) {
  let st
  try {
    st = await lstat(lockPath)
  } catch (e) {
    if (e.code === 'ENOENT') return false
    throw e
  }
  if (st.isSymbolicLink() || !st.isFile()) throw unsafePath('workspace document lock is not a regular file')

  let pid = null
  let lockHandle
  try {
    lockHandle = await open(lockPath, fsConstants.O_RDONLY | O_NOFOLLOW)
  } catch (e) {
    if (e.code === 'ENOENT') return false
    if (e.code === 'ELOOP') throw unsafePath('workspace document lock is a symbolic link')
    throw e
  }
  try {
    const openedStat = await lockHandle.stat()
    // A different inode means the lock was released and re-acquired (or
    // replaced) since our lstat: look again rather than touching it.
    if (!openedStat.isFile() || openedStat.dev !== st.dev || openedStat.ino !== st.ino) return false
    const text = await lockHandle.readFile({ encoding: 'utf8' })
    const parsed = Number.parseInt(text.trim(), 10)
    if (Number.isSafeInteger(parsed) && parsed > 0) pid = parsed
  } catch (e) {
    if (e.code === 'ENOENT') return false
    throw e
  } finally {
    await lockHandle.close().catch(() => {})
  }
  if (pid !== null) {
    // Alive or uncertain (EPERM): never steal the lock.
    if (processIsAlive(pid)) return false
  } else if (Date.now() - st.mtimeMs < LOCK_UNKNOWN_STALE_MS) {
    return false
  }

  const guardPath = join(dir, LOCK_RECLAIM_FILE)
  let guard
  try {
    guard = await open(guardPath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | O_NOFOLLOW, 0o600)
  } catch (e) {
    if (e.code === 'EEXIST' || e.code === 'ELOOP') return false
    throw e
  }
  let guardStat = null
  try {
    guardStat = await guard.stat()
    let current
    try {
      current = await lstat(lockPath)
    } catch (e) {
      if (e.code === 'ENOENT') return false
      throw e
    }
    if (current.isSymbolicLink() || !current.isFile()) throw unsafePath('workspace document lock is not a regular file')
    if (current.dev !== st.dev || current.ino !== st.ino) return false
    await unlink(lockPath)
    return true
  } finally {
    await guard.close().catch(() => {})
    if (guardStat !== null) {
      try {
        const currentGuard = await lstat(guardPath)
        if (currentGuard.dev === guardStat.dev && currentGuard.ino === guardStat.ino) await unlink(guardPath)
      } catch (e) { /* a missing or replaced guard is not ours to remove */ }
    }
  }
}

async function acquireFileLock (dir) {
  const lockPath = join(dir, LOCK_FILE)
  const deadline = Date.now() + LOCK_WAIT_MS
  for (;;) {
    let fh
    try {
      fh = await open(lockPath, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | O_NOFOLLOW, 0o600)
    } catch (e) {
      if (e.code === 'EEXIST') {
        let st
        try {
          st = await lstat(lockPath)
        } catch (err) {
          if (err.code === 'ENOENT') continue
          throw err
        }
        if (st.isSymbolicLink() || !st.isFile()) throw unsafePath('workspace document lock is not a regular file')
        if (await reclaimDeadLock(dir, lockPath)) continue
        if (Date.now() >= deadline) throw busy()
        await sleep(LOCK_POLL_MS + Math.floor(Math.random() * LOCK_POLL_MS))
        continue
      }
      if (e.code === 'ELOOP') throw unsafePath('workspace document lock is a symbolic link')
      throw e
    }
    let ownStat
    try {
      ownStat = await fh.stat()
      await fh.writeFile(`${process.pid}\n`, 'utf8')
      await fh.close()
    } catch (e) {
      await fh.close().catch(() => {})
      try { await unlink(lockPath) } catch (err) { /* nothing more to clean */ }
      throw e
    }
    return async () => {
      try {
        const current = await lstat(lockPath)
        if (current.dev === ownStat.dev && current.ino === ownStat.ino) await unlink(lockPath)
      } catch (e) { /* the lock is already gone or replaced */ }
    }
  }
}

async function withLockedStorage (absHome, workspaceId, { create }, task) {
  const key = absHome + '\u0000' + workspaceId
  return serialize(key, async () => {
    const dir = await getStorageDirectory(absHome, workspaceId, { create })
    if (dir === null) return task(null)
    const release = await acquireFileLock(dir)
    try {
      // Re-check the final directory after taking the lock: it must still be
      // a real directory, never a symlink swapped in by someone else.
      const st = await lstat(dir)
      if (st.isSymbolicLink() || !st.isDirectory()) throw unsafePath()
      return await task(dir)
    } finally {
      await release()
    }
  })
}

// ── atomic new files ────────────────────────────────────────────────────────

async function writeNewDocumentFile (dir, finalName, data) {
  let tmpPath = null
  let fh = null
  for (let attempt = 0; attempt < 4 && fh === null; attempt++) {
    const candidate = join(dir, `.tmp-${randomBytes(12).toString('hex')}`)
    try {
      fh = await open(candidate, fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL | O_NOFOLLOW, 0o600)
      tmpPath = candidate
    } catch (e) {
      if (e.code !== 'EEXIST' && e.code !== 'ELOOP') throw e
    }
  }
  if (fh === null) throw busy('could not allocate a private temporary file')
  try {
    await fh.writeFile(data)
    await fh.sync()
    await fh.close()
    fh = null
    const finalPath = join(dir, finalName)
    let exists = true
    try {
      await lstat(finalPath)
    } catch (e) {
      if (e.code === 'ENOENT') exists = false
      else throw e
    }
    if (exists) throw busy('document id collision')
    await rename(tmpPath, finalPath)
    tmpPath = null
  } finally {
    if (fh !== null) await fh.close().catch(() => {})
    if (tmpPath !== null) await unlink(tmpPath).catch(() => {})
  }
}

// ── public API ──────────────────────────────────────────────────────────────

/**
 * Documents of one workspace, newest first: [{ id, name, size, ext, at }].
 * A workspace with no documents yet yields []; storage is not created.
 */
export async function listDocuments (home, workspaceId) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  const dir = await getStorageDirectory(absHome, workspaceId, { create: false })
  if (dir === null) return []
  let names
  try {
    names = await readdir(dir)
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  const documents = []
  for (const fileName of names) {
    const match = DOCUMENT_FILE_RE.exec(fileName)
    if (match === null) continue
    const id = match[1]
    const path = join(dir, fileName)
    let document = null
    try {
      document = await withOpenRegularFile(path, async (fh, st) => {
        if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
        const length = Math.min(st.size, HEADER_LIMIT)
        const head = Buffer.alloc(length)
        const { bytesRead } = await fh.read(head, 0, length, 0)
        const newline = head.subarray(0, bytesRead).indexOf(0x0a)
        if (newline < 0) throw corrupt('stored document has no valid header')
        return parseDocumentHeader(head, newline, id, st.size)
      })
    } catch (e) {
      if (e.code === 'ENOENT') continue // removed between readdir and open: not in this snapshot
      throw e
    }
    if (document !== null) documents.push(document)
  }
  documents.sort((a, b) => (b.at - a.at) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return documents
}

/**
 * Store one document from a standard base64 string. Returns its metadata:
 * { id, name, size, ext, at }. Enforces 5 MiB, 100 documents per workspace,
 * a clean file name and canonical base64. Atomic; concurrency-safe.
 */
export async function addDocument (home, workspaceId, input) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw fail('invalid-input', 'addDocument expects { name, base64 }', 400)
  }
  const name = normalizeName(input.name)
  const bytes = decodeBase64(input.base64)
  if (bytes.length === 0) {
    throw fail('invalid-input', 'an empty document is not accepted', 400)
  }

  return withLockedStorage(absHome, workspaceId, { create: true }, async (dir) => {
    let names
    try {
      names = await readdir(dir)
    } catch (e) {
      if (e.code === 'ENOENT') names = []
      else throw e
    }
    let count = 0
    for (const fileName of names) if (DOCUMENT_FILE_RE.test(fileName)) count += 1
    if (count >= MAX_DOCUMENTS) {
      throw fail('too-many', `a workspace can hold at most ${MAX_DOCUMENTS} documents`, 409)
    }

    let id = null
    for (let attempt = 0; attempt < 8 && id === null; attempt++) {
      const candidate = DOCUMENT_ID_PREFIX + randomBytes(16).toString('hex')
      try {
        await lstat(join(dir, candidate + '.wd'))
      } catch (e) {
        if (e.code === 'ENOENT') id = candidate
        else throw e
      }
    }
    if (id === null) throw busy('could not allocate a unique document id')

    const meta = {
      id,
      name,
      size: bytes.length,
      ext: extensionOf(name),
      at: Date.now(),
    }
    await writeNewDocumentFile(dir, id + '.wd', encodeDocumentFile(meta, bytes))
    return copyRecord(meta)
  })
}

/**
 * Read one document: { document: { id, name, size, ext, at }, bytes: Buffer }.
 * Throws not-found when the document does not exist, corrupt when its stored
 * file is damaged, unsafe-path when a symlink or non-regular file is found.
 */
export async function readDocument (home, workspaceId, id) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  validateId(id)
  const dir = await getStorageDirectory(absHome, workspaceId, { create: false })
  if (dir === null) throw notFound()
  const path = join(dir, id + '.wd')
  const result = await withOpenRegularFile(path, async (fh, st) => {
    if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
    const buffer = await fh.readFile()
    if (buffer.length !== st.size) throw corrupt('stored document changed while reading')
    const newline = buffer.subarray(0, Math.min(buffer.length, HEADER_LIMIT)).indexOf(0x0a)
    if (newline < 0) throw corrupt('stored document has no valid header')
    const document = parseDocumentHeader(buffer, newline, id, buffer.length)
    if (buffer.length - newline - 1 !== document.size) throw corrupt('stored document size does not match its payload')
    return { document, bytes: Buffer.from(buffer.subarray(newline + 1)) }
  })
  if (result === null) throw notFound()
  return result
}

/**
 * Remove one document. Returns true when this call removed it, false when no
 * such document exists. Malformed ids and unsafe storage paths throw.
 */
export async function removeDocument (home, workspaceId, id) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  validateId(id)
  return withLockedStorage(absHome, workspaceId, { create: false }, async (dir) => {
    if (dir === null) return false
    const path = join(dir, id + '.wd')
    let st
    try {
      st = await lstat(path)
    } catch (e) {
      if (e.code === 'ENOENT') return false
      throw e
    }
    if (st.isSymbolicLink() || !st.isFile()) throw unsafePath('document path is not a regular file')
    try {
      await unlink(path)
    } catch (e) {
      if (e.code === 'ENOENT') return false
      throw e
    }
    return true
  })
}
