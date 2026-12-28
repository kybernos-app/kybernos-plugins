// Workspace documents: private per-workspace document store under the DSH home.
//
// Layout (never inside the workspace's project folder):
//   <home>/kybernos/workspace-documents/<sha256(workspaceId)>/wd-<random>.wd
//
// Each document is ONE self-describing file: one JSON header line followed by
// the raw bytes. The header carries the explicit per-document `context` opt-in
// (false by default, including for documents written before the flag existed).
// A document is written to a hidden temporary file and renamed into place, so
// readers only ever see a complete file or nothing. Mutations of one workspace
// are serialised in-process and across processes by a lock file.
// Storage directories are 0700, files 0600. Every directory of the private
// chain and every document file is checked with lstat/O_NOFOLLOW: a symlink is
// refused (unsafe-path), never followed.
import { createHash, randomBytes } from 'node:crypto'
import { closeSync, constants as fsConstants, fstatSync, lstatSync, openSync, readSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, rename, stat, unlink } from 'node:fs/promises'
import { extname, isAbsolute, join, resolve } from 'node:path'
import { TextDecoder } from 'node:util'

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_DOCUMENTS = 100
export const MAX_NAME_CHARS = 255
export const DOCUMENT_ID_PREFIX = 'wd-'
export const MAX_CONTEXT_CHARS = 6000
export const MAX_CONTEXT_FILES = 5
/** Extensions whose non-binary UTF-8 content may be opted into automatic context. */
export const CONTEXT_EXTENSIONS = Object.freeze(['txt', 'md', 'markdown', 'text'])

const MAX_WORKSPACE_ID_CHARS = 200
const HEADER_LIMIT = 8192
const HEADER_SCAN_BYTES = 4096
// Worst case for 6000 UTF-16 code units of strict UTF-8 is 3 bytes each
// (18000); 24000 keeps a margin while remaining a small, fixed read per file.
const MAX_CONTEXT_READ_BYTES = 4 * MAX_CONTEXT_CHARS
const MAX_BASE64_CHARS = 4 * Math.ceil(MAX_FILE_BYTES / 3)
const DOCUMENT_ID_RE = /^wd-[A-Za-z0-9_-]{1,64}$/
const DOCUMENT_FILE_RE = /^(wd-[A-Za-z0-9_-]{1,64})\.wd$/
const UNSAFE_NAME_RE = /[/\\\u0000-\u001f\u007f-\u009f]/
const CONTEXT_EXTENSION_SET = new Set(CONTEXT_EXTENSIONS)
// Plain text may contain tabs and line breaks, never other C0/C1 controls or NUL.
const CONTEXT_CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/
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
const notEligible = () => fail('not-eligible', 'only UTF-8 text, markdown or txt documents can be used as context', 415)
const tooManyContext = () => fail('too-many-context', `at most ${MAX_CONTEXT_FILES} documents can be opted into automatic context`, 409)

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
    context: meta.context === true,
    canUseContext: meta.canUseContext === true,
  }) + '\n', 'utf8')
  return Buffer.concat([header, bytes])
}

/**
 * Parse and fully validate the header line (bytes [0, newline]) of a stored
 * file. Headers written before the context flag existed have no `context`
 * field: they read as false (opt-in is never assumed). A present non-boolean
 * value is corruption.
 *
 * `canUseContext` is persisted at upload/grant time (`true` or `false`).
 * Legacy headers lack it: it reads as null and callers run a bounded check.
 */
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
    Number.isSafeInteger(raw.at) && raw.at >= 0 &&
    (raw.context === undefined || typeof raw.context === 'boolean') &&
    (raw.canUseContext === undefined || typeof raw.canUseContext === 'boolean')
  if (!ok) throw corrupt('stored document header is invalid')
  if (fileSize !== newline + 1 + raw.size) throw corrupt('stored document size does not match its header')
  return {
    id: raw.id,
    name: raw.name,
    size: raw.size,
    ext: raw.ext,
    at: raw.at,
    context: raw.context === true,
    canUseContext: typeof raw.canUseContext === 'boolean' ? raw.canUseContext : null,
  }
}

function isContextExtension (ext) {
  return CONTEXT_EXTENSION_SET.has(ext)
}

/** Full, strict check of a document's complete bytes (used when listing and when granting). */
function contextTextOf (meta, bytes) {
  if (!isContextExtension(meta.ext) || bytes.length === 0) return null
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch (e) {
    return null
  }
  if (CONTEXT_CONTROL_RE.test(text)) return null
  if (text.trim().length === 0) return null
  return text
}

/** Strict decode of a bounded payload chunk (used for context reads and legacy checks). */
function decodeBoundedText (chunk, truncated) {
  let text
  try {
    // stream: true tolerates a cut multi-byte sequence at the fixed read
    // boundary; invalid bytes still throw with fatal: true.
    text = new TextDecoder('utf-8', { fatal: true }).decode(chunk, { stream: truncated })
  } catch (e) {
    return null
  }
  if (CONTEXT_CONTROL_RE.test(text) || text.trim().length === 0) return null
  return text
}

function truncateContextText (text, maxLength) {
  if (maxLength <= 0) return ''
  if (text.length <= maxLength) return text
  let end = maxLength
  const last = text.charCodeAt(end - 1)
  // Never leave half of a surrogate pair at the end of an excerpt.
  if (last >= 0xd800 && last <= 0xdbff) end -= 1
  return text.slice(0, end)
}

/** The public view shared by add, list, read and setDocumentContext. */
function publicDocumentRecord (meta, canUseContext) {
  const canUse = canUseContext === true
  return {
    id: meta.id,
    name: meta.name,
    size: meta.size,
    ext: meta.ext,
    at: meta.at,
    // A real grant always persists both flags together; a hand-edited
    // `context: true` without persisted eligibility is not an active grant.
    context: meta.context === true && meta.canUseContext === true && canUse,
    canUseContext: canUse,
  }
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

// ── synchronous bounded readers (used by the per-step context path) ─────────

function resolveHomeSync (absHome) {
  let homeReal
  try {
    homeReal = realpathSync(absHome)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw new WorkspaceDocumentsError('invalid-home', 'home is not accessible', { status: 400, cause: e })
  }
  let homeStat
  try {
    homeStat = statSync(homeReal)
  } catch (e) {
    throw new WorkspaceDocumentsError('invalid-home', 'home is not accessible', { status: 400, cause: e })
  }
  if (!homeStat.isDirectory()) throw invalidHome('home must be a directory')
  return homeReal
}

/** Read-only counterpart of getStorageDirectory: never creates anything. */
function getStorageDirectorySync (absHome, workspaceId) {
  const homeReal = resolveHomeSync(absHome)
  if (homeReal === null) return null
  const segments = [...STORAGE_SEGMENTS, workspaceDirectoryName(workspaceId)]
  let current = homeReal
  for (const name of segments) {
    const next = join(current, name)
    let st
    try {
      st = lstatSync(next)
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw unsafePath('workspace document storage component is not a real directory')
    }
    current = next
  }
  return current
}

function openRegularFileSync (path) {
  let st
  try {
    st = lstatSync(path)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (st.isSymbolicLink() || !st.isFile()) throw unsafePath('document path is not a regular file')
  let fd
  try {
    fd = openSync(path, fsConstants.O_RDONLY | O_NOFOLLOW)
  } catch (e) {
    if (e.code === 'ENOENT') return null
    if (e.code === 'ELOOP') throw unsafePath('document path is a symbolic link')
    throw e
  }
  try {
    const fst = fstatSync(fd)
    if (!fst.isFile() || fst.dev !== st.dev || fst.ino !== st.ino) {
      throw unsafePath('document path changed while opening')
    }
    return { fd, stat: fst }
  } catch (e) {
    try { closeSync(fd) } catch (closeError) { /* already failing */ }
    throw e
  }
}

function readExactlySync (fd, buffer, position) {
  let offset = 0
  while (offset < buffer.length) {
    const bytesRead = readSync(fd, buffer, offset, buffer.length - offset, position + offset)
    if (bytesRead === 0) throw corrupt('stored document is truncated')
    offset += bytesRead
  }
}

/** Bounded header read: at most HEADER_SCAN_BYTES from the start of the file. */
function readHeaderSync (path, id) {
  const opened = openRegularFileSync(path)
  if (opened === null) return null
  try {
    const st = opened.stat
    if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
    if (st.size < 1) throw corrupt('stored document has no valid header')
    const length = Math.min(st.size, HEADER_SCAN_BYTES)
    const head = Buffer.allocUnsafe(length)
    readExactlySync(opened.fd, head, 0)
    const newline = head.indexOf(0x0a)
    if (newline < 0) throw corrupt('stored document has no valid header')
    return parseDocumentHeader(head, newline, id, st.size)
  } finally {
    try { closeSync(opened.fd) } catch (e) { /* nothing left to read */ }
  }
}

/**
 * Fresh bounded read of one candidate: header + at most
 * MAX_CONTEXT_READ_BYTES of payload. A truncated prefix is decoded with the
 * UTF-8 stream decoder so an incomplete final sequence is withheld, while any
 * invalid sequence or text control still fails closed (null).
 */
function readContextPrefixSync (path, id) {
  const opened = openRegularFileSync(path)
  if (opened === null) return null
  try {
    const st = opened.stat
    if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
    if (st.size < 1) throw corrupt('stored document has no valid header')
    const headLength = Math.min(st.size, HEADER_SCAN_BYTES)
    const head = Buffer.allocUnsafe(headLength)
    readExactlySync(opened.fd, head, 0)
    const newline = head.indexOf(0x0a)
    if (newline < 0) throw corrupt('stored document has no valid header')
    const meta = parseDocumentHeader(head, newline, id, st.size)
    const payloadOffset = newline + 1
    const payloadLength = st.size - payloadOffset
    if (payloadLength !== meta.size) throw corrupt('stored document size does not match its payload')
    // A legitimate grant always persists both flags together. A bare
    // `context: true` without `canUseContext: true` (hand-edited header or a
    // stale legacy grant) is never honoured.
    if (meta.context !== true || meta.canUseContext !== true || !isContextExtension(meta.ext)) return { meta, text: null }
    if (payloadLength === 0) return { meta, text: null }
    const readLength = Math.min(payloadLength, MAX_CONTEXT_READ_BYTES)
    const chunk = Buffer.allocUnsafe(readLength)
    readExactlySync(opened.fd, chunk, payloadOffset)
    const truncated = readLength < payloadLength
    const text = decodeBoundedText(chunk, truncated)
    if (text === null) return { meta, text: null }
    return { meta, text }
  } finally {
    try { closeSync(opened.fd) } catch (e) { /* nothing left to read */ }
  }
}

// ── asynchronous file readers ───────────────────────────────────────────────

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

async function readExactlyAsyncAt (fh, buffer, position) {
  let offset = 0
  while (offset < buffer.length) {
    const { bytesRead } = await fh.read(buffer, offset, buffer.length - offset, position + offset)
    if (bytesRead === 0) throw corrupt('stored document is truncated')
    offset += bytesRead
  }
}

async function readHeaderFromHandle (fh, st, id) {
  if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
  if (st.size < 1) throw corrupt('stored document has no valid header')
  const length = Math.min(st.size, HEADER_SCAN_BYTES)
  const head = Buffer.alloc(length)
  await readExactlyAsyncAt(fh, head, 0)
  const newline = head.indexOf(0x0a)
  if (newline < 0) throw corrupt('stored document has no valid header')
  return { meta: parseDocumentHeader(head, newline, id, st.size), payloadOffset: newline + 1 }
}

/** Async whole-file read for add/read/setDocumentContext; never used per step. */
async function readWholeDocumentAt (path, id) {
  return withOpenRegularFile(path, async (fh, st) => {
    if (st.size > HEADER_LIMIT + MAX_FILE_BYTES) throw corrupt('stored document is larger than allowed')
    if (st.size < 1) throw corrupt('stored document has no valid header')
    const buffer = Buffer.allocUnsafe(st.size)
    let offset = 0
    while (offset < st.size) {
      const { bytesRead } = await fh.read(buffer, offset, st.size - offset, offset)
      if (bytesRead === 0) throw corrupt('stored document is truncated')
      offset += bytesRead
    }
    const newline = buffer.subarray(0, Math.min(buffer.length, HEADER_LIMIT)).indexOf(0x0a)
    if (newline < 0) throw corrupt('stored document has no valid header')
    const meta = parseDocumentHeader(buffer, newline, id, buffer.length)
    const payload = buffer.subarray(newline + 1)
    if (payload.length !== meta.size) throw corrupt('stored document size does not match its payload')
    return { meta, payload }
  })
}

async function inspectListDocument (path, id) {
  return withOpenRegularFile(path, async (fh, st) => {
    const { meta, payloadOffset } = await readHeaderFromHandle(fh, st, id)
    if (!isContextExtension(meta.ext)) return { meta, canUseContext: false }
    // New headers carry eligibility computed at upload/grant: no payload read.
    if (meta.canUseContext !== null) return { meta, canUseContext: meta.canUseContext === true }
    // Legacy header without a persisted flag: bounded prefix check only.
    const payloadLength = st.size - payloadOffset
    if (payloadLength !== meta.size) throw corrupt('stored document size does not match its payload')
    if (payloadLength === 0) return { meta, canUseContext: false }
    const readLength = Math.min(payloadLength, MAX_CONTEXT_READ_BYTES)
    const chunk = Buffer.allocUnsafe(readLength)
    await readExactlyAsyncAt(fh, chunk, payloadOffset)
    const canUseContext = decodeBoundedText(chunk, readLength < payloadLength) !== null
    return { meta, canUseContext }
  })
}

async function readHeaderOnlyAt (path, id) {
  const opened = await openRegularFile(path)
  if (opened === null) return null
  try {
    return (await readHeaderFromHandle(opened.fh, opened.stat, id)).meta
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

// ── atomic files ────────────────────────────────────────────────────────────

async function writeDocumentFile (dir, finalName, data, { replace = false } = {}) {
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
    if (!replace) {
      let exists = true
      try {
        await lstat(finalPath)
      } catch (e) {
        if (e.code === 'ENOENT') exists = false
        else throw e
      }
      if (exists) throw busy('document id collision')
    }
    await rename(tmpPath, finalPath)
    tmpPath = null
  } finally {
    if (fh !== null) await fh.close().catch(() => {})
    if (tmpPath !== null) await unlink(tmpPath).catch(() => {})
  }
}

// ── public API ──────────────────────────────────────────────────────────────

const byNewest = (a, b) => (b.at - a.at) ||
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * Documents of one workspace, newest first:
 * [{ id, name, size, ext, at, context, canUseContext }].
 * `context` is the effective opt-in (explicit grant AND eligible content);
 * `canUseContext` says whether this document's type and bytes qualify as
 * strict UTF-8 text/markdown/txt. Old and new documents default to off.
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
    let entry = null
    try {
      entry = await inspectListDocument(join(dir, fileName), match[1])
    } catch (e) {
      if (e.code === 'ENOENT') continue // removed between readdir and open: not in this snapshot
      throw e
    }
    if (entry !== null) documents.push(publicDocumentRecord(entry.meta, entry.canUseContext))
  }
  documents.sort(byNewest)
  return documents
}

/**
 * Store one document from a standard base64 string. Returns its metadata:
 * { id, name, size, ext, at, context, canUseContext }. The opt-in is always
 * off for a new document. Enforces 5 MiB, 100 documents per workspace, a clean
 * non-empty payload, a clean file name and canonical base64. Atomic and
 * concurrency-safe.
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
      context: false,
      canUseContext: false,
    }
    const canUseContext = contextTextOf(meta, bytes) !== null
    meta.canUseContext = canUseContext
    await writeDocumentFile(dir, id + '.wd', encodeDocumentFile(meta, bytes))
    return publicDocumentRecord(meta, canUseContext)
  })
}

/**
 * Read one document: { document: { id, name, size, ext, at, context,
 * canUseContext }, bytes: Buffer }. Throws not-found when the document does not
 * exist, corrupt when its stored file is damaged, unsafe-path when a symlink or
 * non-regular file is found.
 */
export async function readDocument (home, workspaceId, id) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  validateId(id)
  const dir = await getStorageDirectory(absHome, workspaceId, { create: false })
  if (dir === null) throw notFound()
  const loaded = await readWholeDocumentAt(join(dir, id + '.wd'), id)
  if (loaded === null) throw notFound()
  const canUseContext = contextTextOf(loaded.meta, loaded.payload) !== null
  return {
    document: publicDocumentRecord(loaded.meta, canUseContext),
    bytes: Buffer.from(loaded.payload),
  }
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

/**
 * Explicitly opt one document into (enabled === true) or out of automatic
 * context. True is accepted only for an eligible strict UTF-8 text, markdown
 * or txt document; false always revokes an existing document. Returns the
 * updated public record. Throws invalid-input for a non-boolean `enabled`,
 * not-found when the document is absent, not-eligible when enabling a
 * non-text or invalid-UTF-8 document, and corrupt/unsafe-path on a damaged
 * or unsafe stored file.
 */
export async function setDocumentContext (home, workspaceId, id, enabled) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  validateId(id)
  if (typeof enabled !== 'boolean') throw fail('invalid-input', 'enabled must be true or false', 400)
  return withLockedStorage(absHome, workspaceId, { create: false }, async (dir) => {
    if (dir === null) throw notFound()
    const path = join(dir, id + '.wd')
    const loaded = await readWholeDocumentAt(path, id)
    if (loaded === null) throw notFound()
    const canUseContext = contextTextOf(loaded.meta, loaded.payload) !== null
    if (enabled && !canUseContext) throw notEligible()
    if (enabled) {
      // Count the OTHER active grants under the same workspace lock: at most
      // MAX_CONTEXT_FILES may be opted in, and a revocation frees a slot.
      let otherGrants = 0
      let names
      try {
        names = await readdir(dir)
      } catch (e) {
        if (e.code === 'ENOENT') throw notFound()
        throw e
      }
      for (const fileName of names) {
        const match = DOCUMENT_FILE_RE.exec(fileName)
        if (match === null || match[1] === id) continue
        let other = null
        try {
          other = await readHeaderOnlyAt(join(dir, fileName), match[1])
        } catch (e) {
          if (e.code === 'ENOENT') continue
          if (e instanceof WorkspaceDocumentsError && (e.code === 'corrupt' || e.code === 'unsafe-path')) continue
          throw e
        }
        if (other !== null && other.context === true && other.canUseContext === true) otherGrants += 1
      }
      if (otherGrants >= MAX_CONTEXT_FILES) throw tooManyContext()
    }
    const nextMeta = { ...loaded.meta, context: enabled, canUseContext }
    if (loaded.meta.context !== enabled || loaded.meta.canUseContext !== canUseContext) {
      await writeDocumentFile(dir, id + '.wd', encodeDocumentFile(nextMeta, loaded.payload), { replace: true })
    }
    return publicDocumentRecord(nextMeta, canUseContext)
  })
}

/**
 * Synchronous, bounded, cache-free read for the per-step system-prompt seam.
 * Returns [{ id, name, text }] for at most MAX_CONTEXT_FILES (5) explicitly
 * opted-in documents of THIS workspace, total text length at most
 * MAX_CONTEXT_CHARS (6000). Only strict UTF-8 text/markdown/txt content is
 * returned, as a prefix when truncation is needed.
 *
 * Every call re-reads the directory, each small header (at most 4096 bytes)
 * and at most 24000 payload bytes per candidate. It never scans a whole 5 MiB
 * file and keeps no cache, so a revocation or deletion takes effect at once.
 * Old headers without `context` are treated as not granted. Corrupt, unsafe
 * or now-ineligible documents are silently omitted (fail closed); invalid
 * home/workspace arguments and an unsafe storage chain throw.
 */
export function readDocumentContext (home, workspaceId) {
  const absHome = validateHome(home)
  validateWorkspaceId(workspaceId)
  const dir = getStorageDirectorySync(absHome, workspaceId)
  if (dir === null) return []
  let names
  try {
    names = readdirSync(dir)
  } catch (e) {
    if (e.code === 'ENOENT') return []
    throw e
  }
  const candidates = []
  for (const fileName of names) {
    const match = DOCUMENT_FILE_RE.exec(fileName)
    if (match === null) continue
    let meta = null
    try {
      meta = readHeaderSync(join(dir, fileName), match[1])
    } catch (e) {
      continue // corrupt, symlinked or unreadable: never contributes anything
    }
    if (meta === null) continue
    if (meta.context !== true || meta.canUseContext !== true || !isContextExtension(meta.ext)) continue
    candidates.push(meta)
  }
  candidates.sort(byNewest)

  const accepted = []
  // Hard cap on content reads per call: at most five shortlisted documents,
  // each read with a fixed-size payload bound.
  for (const candidate of candidates.slice(0, MAX_CONTEXT_FILES)) {
    let entry = null
    try {
      entry = readContextPrefixSync(join(dir, candidate.id + '.wd'), candidate.id)
    } catch (e) {
      continue // damaged or replaced between header scan and read: omit
    }
    if (entry === null) continue
    // Fresh re-check: a revocation that happened since the scan wins.
    if (entry.meta.context !== true || entry.meta.canUseContext !== true || !isContextExtension(entry.meta.ext)) continue
    if (entry.text === null) continue
    accepted.push({ id: entry.meta.id, name: entry.meta.name, text: entry.text })
  }

  const excerpts = []
  let remaining = MAX_CONTEXT_CHARS
  for (let i = 0; i < accepted.length; i++) {
    const share = Math.floor(remaining / (accepted.length - i))
    const text = truncateContextText(accepted[i].text, share)
    if (text.length === 0) continue
    excerpts.push({ id: accepted[i].id, name: accepted[i].name, text })
    remaining -= text.length
  }
  return excerpts
}
