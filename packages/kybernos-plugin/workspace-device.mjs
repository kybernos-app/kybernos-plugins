// Workspace device request: ONE one-shot, workspace-scoped device capture requested by Kaby and approved by the person in the requesting chat.
//
//  - The tool `workspace_device` runs only in a chat that belongs to a workspace (DSH's own workspace table), resolves THAT chat's working folder
//    through the engine's `workingDirectory.ensure`, and creates one pending request bound to its session id. One request per chat at a time.
//  - The request waits above the message box of that chat only (`sources/kybernos-plugin-client/14c-workspace-device.js`). The first visible dock that
//    claims it keeps a short claim lease; another tab, a hidden tab or the paired-phone tunnel cannot read its details or answer it.
//  - The person's click on Allow is the consent, and for `screen` / `mic` it is the native browser user gesture that opens the screen picker or asks for
//    the microphone. `screen`: one PNG frame (the browser picker chooses screen, window or tab), then every track is stopped. `mic`: about 5 s of WAV
//    audio (16 kHz mono 16-bit), stopped by the client itself, then every track is stopped. `phone`: ONE screenshot of the Android USB phone already
//    selected by the person in THAT chat, taken through the current host seam
//    `globalThis[Symbol.for('kybernos.workspacePhone')] = { selected(sessionId), lease(sessionId), screenshot(serial, signal, sessionId) }`;
//    the session id and selection lease are required on every call, so another chat's phone is never used and an
//    old global seam without a lease is refused. No USB command, tap, swipe, type or other tool is exposed.
//  - Files are written atomically (temp then rename) ONLY inside the requesting chat's working folder, under `device/`, at the exact relative path shown
//    in the request. No client-supplied path, name or folder is ever used. Denial, cancellation, browser-chooser refusal, timeout, changed phone or a bad
//    file save nothing. There is no continuous capture, no background capture and no stream kept open.
//  - The browser-to-host upload is a same-origin loopback HTTP POST to DSH's local web server: it never leaves this computer and is not presented as
//    end-to-end encrypted. Routes require DSH's signed session cookie and strict same-origin (writeGuard from session-guard.mjs), and refuse anything
//    carrying the paired-phone tunnel marker `x-kybernos-tunnel`.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, closeSync, constants as fsConstants, copyFileSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { dshHomeSync } from './dsh-home.mjs'
import { writeGuard } from './session-guard.mjs'

export const TOOL_NAME = 'workspace_device'
export const ROUTE_BASE = '/kybernos/workspace-device'
export const PHONE_SEAM = 'kybernos.workspacePhone'
export const KINDS = Object.freeze(['screen', 'mic', 'phone'])
export const DEVICE_DIR = 'device'
export const REQUEST_TIMEOUT_MS = 120000
export const CAPTURE_TIMEOUT_MS = 60000
export const PHONE_TIMEOUT_MS = 15000
export const LEASE_MS = 4000
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024
export const MAX_AUDIO_BYTES = 1024 * 1024
export const MAX_PURPOSE_CHARS = 160
export const MAX_PENDING = 8
export const MIC_MS = 5000
export const MAX_MIC_SECONDS = 5.5
export const TUNNEL_HEADER = 'x-kybernos-tunnel'

const ID_RE = /^[A-Za-z0-9_.:-]{1,160}$/u
const CLIENT_RE = /^[A-Za-z0-9_-]{8,80}$/u
const TOKEN_RE = /^[a-f0-9]{32,128}$/u
const SERIAL_RE = /^[A-Za-z0-9_.:-]{1,128}$/u

export const failText = Object.freeze({
  'no-workspace': 'This chat is not in a workspace, so no device capture was requested.',
  'no-session': 'The request could not be tied to this chat.',
  'no-folder': 'This chat has no working folder to save into.',
  'workspace-changed': 'This chat is no longer in the same workspace. Nothing was captured or saved.',
  'no-phone': 'No Android USB phone is selected for capture. The person can choose one in Settings › Android USB first.',
  'invalid-kind': 'kind must be screen, mic or phone.',
  'busy': 'This chat already has a pending device request. Wait for the person to answer it first.',
  'too-many': 'Too many device requests are pending on this computer. Try again in a moment.',
  'denied': 'The person refused the request. Nothing was captured.',
  'timeout': 'The person did not answer in time. Nothing was captured or saved.',
  'cancelled': 'The capture was cancelled or refused in the browser. Nothing was saved.',
  'capture-failed': 'The capture failed or returned nothing usable. Nothing was saved.',
  'phone-changed': 'The selected Android USB phone changed before capture. Nothing was captured.',
  'too-large': 'The capture was too large and was not saved.',
  'bad-type': 'The capture had an unexpected format and was not saved.',
  'bad-file': 'The capture was unreadable or empty and was not saved.',
  'unsafe-folder': 'The device folder is not a safe folder in this chat\'s working folder. Nothing was saved.',
  'exists': 'A file with that destination already exists, so nothing was overwritten.',
  'save-failed': 'The file could not be saved in this chat\'s working folder. Nothing was saved.',
  'stale': 'This request can no longer be answered.',
  'bad-request': 'The request was malformed.'
})

/** One short reason shown to the person: no control characters, one line, at most MAX_PURPOSE_CHARS. */
export function cleanPurpose (v) {
  if (typeof v !== 'string') return ''
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_PURPOSE_CHARS)
}

const validId = (v) => typeof v === 'string' && ID_RE.test(v)
const validClient = (v) => typeof v === 'string' && CLIENT_RE.test(v)
const validToken = (v) => typeof v === 'string' && TOKEN_RE.test(v)
const validSerial = (v) => typeof v === 'string' && SERIAL_RE.test(v)
const sameToken = (a, b) => {
  if (!validToken(a) || !validToken(b)) return false
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** PNG signature plus at least an IHDR header; enough to refuse text or a JPEG renamed .png. */
export function isPng (buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return false
  return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
}

/** Duration in seconds of a PCM 16-bit RIFF/WAVE file, or null when it is not a readable WAVE under our limits. */
export function wavSeconds (buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return null
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return null
  let at = 12
  let fmt = null
  let dataBytes = null
  while (at + 8 <= buf.length) {
    const id = buf.toString('ascii', at, at + 4)
    const size = buf.readUInt32LE(at + 4)
    if (id === 'fmt ' && at + 8 + 16 <= buf.length) {
      fmt = {
        format: buf.readUInt16LE(at + 8),
        channels: buf.readUInt16LE(at + 10),
        rate: buf.readUInt32LE(at + 12),
        byteRate: buf.readUInt32LE(at + 16),
        bits: buf.readUInt16LE(at + 22)
      }
    } else if (id === 'data') {
      dataBytes = Math.min(size, Math.max(0, buf.length - at - 8))
      break
    }
    const step = 8 + size + (size % 2)
    if (step <= 8 || at + step > buf.length) return null
    at += step
  }
  if (fmt === null || dataBytes === null) return null
  if (fmt.format !== 1 || (fmt.channels !== 1 && fmt.channels !== 2) || fmt.bits !== 16) return null
  if (!(fmt.rate >= 8000 && fmt.rate <= 96000)) return null
  const expected = fmt.rate * fmt.channels * 2
  if (fmt.byteRate !== expected || dataBytes <= 0) return null
  return dataBytes / fmt.byteRate
}

function stampOf (ms) {
  try { return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') } catch (e) { return '00000000T000000Z' }
}

const json = (res, status, payload) => {
  try {
    const text = JSON.stringify(payload === undefined ? null : payload)
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(text)
  } catch (e) { try { res.writeHead(500); res.end('{}') } catch (e2) { /* closed */ } }
}

const readLimited = async (req, cap) => {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += b.length
    if (size > cap) throw Object.assign(new Error('too-large'), { code: 'too-large' })
    chunks.push(b)
  }
  return Buffer.concat(chunks)
}

/**
 * @param {object} deps
 * @param {string} [deps.home] DSH home (DSH's workspace table lives under it)
 * @param {(exec: object) => Promise<string|null>} [deps.folderOf] the requesting chat's working folder (workingDirectory.ensure)
 * @param {() => ({ selected: () => string|null, screenshot: (serial: string, signal: AbortSignal) => Promise<Buffer> } | null)} [deps.phone]
 * @param {() => number} [deps.now]
 * @param {{ setTimeout: Function, clearTimeout: Function }} [deps.timers]
 * @param {(req: object) => ({ status: number, error: string } | null)} [deps.guard] writeGuard in production
 */
export function createWorkspaceDevice (deps = {}) {
  const home = typeof deps.home === 'string' && deps.home !== '' ? deps.home : dshHomeSync()
  const folderOf = typeof deps.folderOf === 'function' ? deps.folderOf : null
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now()
  const timers = deps.timers ?? { setTimeout, clearTimeout }
  const requestTimeoutMs = Number.isFinite(deps.requestTimeoutMs) && deps.requestTimeoutMs > 0 ? deps.requestTimeoutMs : REQUEST_TIMEOUT_MS
  const captureTimeoutMs = Number.isFinite(deps.captureTimeoutMs) && deps.captureTimeoutMs > 0 ? deps.captureTimeoutMs : CAPTURE_TIMEOUT_MS
  const phoneTimeoutMs = Number.isFinite(deps.phoneTimeoutMs) && deps.phoneTimeoutMs > 0 ? deps.phoneTimeoutMs : PHONE_TIMEOUT_MS
  const leaseMs = Number.isFinite(deps.leaseMs) && deps.leaseMs > 0 ? deps.leaseMs : LEASE_MS
  const maxUploadBytes = Number.isFinite(deps.maxUploadBytes) && deps.maxUploadBytes > 0 ? deps.maxUploadBytes : MAX_UPLOAD_BYTES
  const maxAudioBytes = Number.isFinite(deps.maxAudioBytes) && deps.maxAudioBytes > 0 ? deps.maxAudioBytes : MAX_AUDIO_BYTES
  const maxPending = Number.isFinite(deps.maxPending) && deps.maxPending > 0 ? deps.maxPending : MAX_PENDING
  const guard = typeof deps.guard === 'function' ? deps.guard : writeGuard
  const newId = typeof deps.newId === 'function' ? deps.newId : () => randomBytes(16).toString('hex')
  const newToken = typeof deps.newToken === 'function' ? deps.newToken : () => randomBytes(16).toString('hex')
  const phoneSeam = () => {
    try {
      if (typeof deps.phone === 'function') return deps.phone()
      return globalThis[Symbol.for(PHONE_SEAM)] ?? null
    } catch (e) { return null }
  }

  const pending = new Map() // request id -> request
  const bySession = new Map() // session id -> request id
  const finished = new Map() // request id -> last error (a short-lived tombstone for a late upload or click)

  const workspaceOf = (sessionId) => {
    if (!validId(sessionId)) return null
    try {
      const j = JSON.parse(readFileSync(join(home, 'storages', 'workspace.json'), 'utf8'))
      const table = j !== null && typeof j === 'object' && j.tables !== null && typeof j.tables === 'object' ? j.tables.workspaces : null
      if (table === null || typeof table !== 'object' || Array.isArray(table)) return null
      const matches = Object.entries(table).filter(([, w]) => Array.isArray(w?.sessionIds) && w.sessionIds.includes(sessionId))
      return matches.length === 1 ? matches[0][0] : null
    } catch (e) { /* missing or unreadable table: this chat is not known as a workspace chat */ }
    return null
  }

  const clearRequestTimers = (req) => {
    if (req.timer !== null) { try { timers.clearTimeout(req.timer) } catch (e) { /* gone */ } req.timer = null }
    if (req.deadline !== null) { try { timers.clearTimeout(req.deadline) } catch (e) { /* gone */ } req.deadline = null }
  }

  const finalize = (req, outcome) => {
    if (req.done === true) return
    req.done = true
    req.state = 'done'
    if (outcome !== null && outcome !== undefined && outcome.ok !== true && typeof outcome.error === 'string') {
      finished.set(req.id, { error: outcome.error, at: now() })
      if (finished.size > 64) { const first = finished.keys().next().value; try { finished.delete(first) } catch (e) { /* gone */ } }
    }
    clearRequestTimers(req)
    if (pending.get(req.id) === req) pending.delete(req.id)
    if (bySession.get(req.sessionId) === req.id) bySession.delete(req.sessionId)
    if (req.onAbort !== null && req.signal !== null && req.signal !== undefined) {
      try { req.signal.removeEventListener('abort', req.onAbort) } catch (e) { /* gone */ }
    }
    req.onAbort = null
    try { req.resolve(outcome) } catch (e) { /* caller gone */ }
  }

  const fail = (req, error) => finalize(req, { ok: false, error, kind: req.kind })

  const claimMatches = (req, body) => {
    if (req.done === true || req.claim === null) return false
    if (typeof body !== 'object' || body === null) return false
    return body.sessionId === req.sessionId && body.clientId === req.claim.clientId && sameToken(body.claimToken, req.claim.token)
  }

  const stillInWorkspace = (req) => workspaceOf(req.sessionId) === req.workspaceId

  const goneError = (id) => {
    const f = finished.get(id)
    return f !== undefined ? f.error : 'stale'
  }

  const expireIfNeeded = (req) => {
    if (req.state === 'pending' && req.expiresAt <= now()) { fail(req, 'timeout'); return true }
    return req.done === true
  }

  // Writes ONLY into <requesting chat folder>/device/, atomically:
  //  - the chat folder is resolved to its real path; `device/` is refused when it is a symlink or resolves anywhere else;
  //  - the temporary file is opened with `wx` (exclusive create) in that same folder, mode 0600;
  //  - the final name is created without overwriting anything: `link` (or COPYFILE_EXCL where links are unavailable) fails with EEXIST.
  const writeSaved = (req, buf) => {
    let temp = null
    try {
      let realRoot
      try { realRoot = realpathSync(resolve(req.folder)) } catch (e) { return { ok: false, error: 'save-failed' } }
      const dest = resolve(realRoot, req.relPath)
      const rel = relative(realRoot, dest)
      if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return { ok: false, error: 'unsafe-folder' }
      const dir = dirname(dest)
      let st = null
      try { st = lstatSync(dir) } catch (e) { if (e === null || e === undefined || e.code !== 'ENOENT') return { ok: false, error: 'save-failed' } }
      if (st === null) {
        try { mkdirSync(dir, { mode: 0o700 }) } catch (e) { /* EEXIST below checks what is there */ }
        try { st = lstatSync(dir) } catch (e) { return { ok: false, error: 'save-failed' } }
      }
      if (!st.isDirectory() || st.isSymbolicLink()) return { ok: false, error: 'unsafe-folder' }
      let realDir
      try { realDir = realpathSync(dir) } catch (e) { return { ok: false, error: 'unsafe-folder' } }
      if (realDir !== join(realRoot, DEVICE_DIR)) return { ok: false, error: 'unsafe-folder' }
      const safeDest = join(realDir, basename(dest))
      temp = join(realDir, '.kbdev-' + req.id.slice(0, 8) + '-' + randomBytes(4).toString('hex') + '.tmp')
      let fd
      try { fd = openSync(temp, 'wx', 0o600) } catch (e) { return { ok: false, error: 'save-failed' } }
      try {
        writeFileSync(fd, buf)
        try { chmodSync(temp, 0o600) } catch (e) { /* mode already 0600 at creation */ }
      } finally { try { closeSync(fd) } catch (e) { /* closed */ } }
      try {
        linkSync(temp, safeDest)
      } catch (e) {
        if (e !== null && e !== undefined && e.code === 'EEXIST') return { ok: false, error: 'exists' }
        // Some filesystems refuse hard links: an exclusive copy still never replaces a file.
        try {
          copyFileSync(temp, safeDest, fsConstants.COPYFILE_EXCL)
          try { chmodSync(safeDest, 0o600) } catch (e2) { /* best effort */ }
        } catch (e2) {
          return { ok: false, error: e2 !== null && e2 !== undefined && e2.code === 'EEXIST' ? 'exists' : 'save-failed' }
        }
      }
      return { ok: true }
    } catch (e) {
      return { ok: false, error: 'save-failed' }
    } finally {
      if (temp !== null) { try { unlinkSync(temp) } catch (e) { /* not created or already gone */ } }
    }
  }

  const upload = async (body = {}) => {
    const req = pending.get(body.id)
    if (req === undefined) return { ok: false, error: goneError(body.id) }
    if (!claimMatches(req, body)) return { ok: false, error: 'stale' }
    if (req.state !== 'approved') return { ok: false, error: 'stale' }
    const reject = (error) => { fail(req, error); return { ok: false, error } }
    if (!stillInWorkspace(req)) return reject('workspace-changed')
    if (req.captureUntil !== null && req.captureUntil <= now()) return reject('timeout')
    const raw = body.bytes
    const buf = Buffer.isBuffer(raw) ? raw : (raw instanceof Uint8Array ? Buffer.from(raw) : null)
    const mime = String(body.mime ?? '').split(';')[0].trim().toLowerCase()
    if (buf === null || buf.length === 0) return reject('bad-file')
    if (req.kind === 'screen') {
      if (mime !== 'image/png') return reject('bad-type')
      if (buf.length > maxUploadBytes) return reject('too-large')
      if (!isPng(buf)) return reject('bad-file')
    } else if (req.kind === 'mic') {
      if (mime !== 'audio/wav') return reject('bad-type')
      if (buf.length > maxAudioBytes) return reject('too-large')
      const seconds = wavSeconds(buf)
      if (seconds === null || seconds <= 0.05 || seconds > MAX_MIC_SECONDS) return reject('bad-file')
    } else {
      return reject('bad-request')
    }
    const saved = writeSaved(req, buf)
    if (!saved.ok) return reject(saved.error)
    finalize(req, { ok: true, kind: req.kind, relPath: req.relPath })
    return { ok: true, kind: req.kind, relPath: req.relPath }
  }

  const capturePhone = async (req) => {
    if (!stillInWorkspace(req)) { fail(req, 'workspace-changed'); return { ok: false, error: 'workspace-changed' } }
    const seam = phoneSeam()
    let selected = ''
    let selectedLease = null
    try { selected = seam !== null && typeof seam === 'object' && typeof seam.selected === 'function' ? seam.selected(req.sessionId) : null } catch (e) { selected = null }
    try { selectedLease = seam !== null && typeof seam === 'object' && typeof seam.lease === 'function' ? seam.lease(req.sessionId) : null } catch (e) { selectedLease = null }
    if (seam === null || typeof seam.lease !== 'function' || typeof seam.screenshot !== 'function' || selected !== req.serial ||
      req.lease === null || selectedLease === null ||
      selectedLease.serial !== req.serial || selectedLease.version !== req.lease.version ||
      selectedLease.transportId !== req.lease.transportId) {
      fail(req, 'phone-changed')
      return { ok: false, error: 'phone-changed' }
    }
    const ctl = new AbortController()
    req.phoneController = ctl
    let onOuter = null
    if (req.signal !== null && req.signal !== undefined) {
      onOuter = () => { try { ctl.abort() } catch (e) { /* gone */ } }
      if (req.signal.aborted) ctl.abort()
      else { try { req.signal.addEventListener('abort', onOuter, { once: true }) } catch (e) { /* gone */ } }
    }
    let timer = null
    let shot = null
    try {
      timer = timers.setTimeout(() => { ctl.abort(); if (!req.done) fail(req, 'timeout') }, phoneTimeoutMs)
      shot = await seam.screenshot(req.serial, ctl.signal, req.sessionId)
    } catch (e) { shot = null } finally {
      if (timer !== null) { try { timers.clearTimeout(timer) } catch (e) { /* gone */ } }
      if (onOuter !== null && req.signal !== null && req.signal !== undefined) { try { req.signal.removeEventListener('abort', onOuter) } catch (e) { /* gone */ } }
    }
    if (req.done === true) return { ok: false, error: 'stale' }
    if (ctl.signal.aborted) {
      const error = req.signal !== null && req.signal !== undefined && req.signal.aborted ? 'cancelled' : 'capture-failed'
      fail(req, error)
      return { ok: false, error }
    }
    let stillSelected = ''
    let stillLease = null
    try { stillSelected = seam !== null && typeof seam === 'object' && typeof seam.selected === 'function' ? seam.selected(req.sessionId) : null } catch (e) { stillSelected = null }
    try { stillLease = seam !== null && typeof seam === 'object' && typeof seam.lease === 'function' ? seam.lease(req.sessionId) : null } catch (e) { stillLease = null }
    if (typeof seam.lease !== 'function' || stillSelected !== req.serial ||
      req.lease === null || stillLease === null ||
      stillLease.serial !== req.serial || stillLease.version !== req.lease.version ||
      stillLease.transportId !== req.lease.transportId) {
      fail(req, 'phone-changed')
      return { ok: false, error: 'phone-changed' }
    }
    const buf = Buffer.isBuffer(shot) ? shot : (shot instanceof Uint8Array ? Buffer.from(shot) : null)
    if (buf === null || buf.length === 0 || buf.length > maxUploadBytes || !isPng(buf)) {
      fail(req, 'capture-failed')
      return { ok: false, error: 'capture-failed' }
    }
    if (!stillInWorkspace(req)) {
      fail(req, 'workspace-changed')
      return { ok: false, error: 'workspace-changed' }
    }
    if (req.captureUntil !== null && req.captureUntil <= now()) {
      fail(req, 'timeout')
      return { ok: false, error: 'timeout' }
    }
    const saved = writeSaved(req, buf)
    if (!saved.ok) {
      fail(req, saved.error)
      return { ok: false, error: saved.error }
    }
    finalize(req, { ok: true, kind: 'phone', relPath: req.relPath })
    return { ok: true, kind: 'phone', relPath: req.relPath }
  }

  /** The person's answer on this chat's card. */
  const allow = async (body = {}) => {
    const req = pending.get(body.id)
    if (req === undefined) return { ok: false, error: goneError(body.id) }
    if (req.state !== 'pending' || !claimMatches(req, body) || req.claim.leaseUntil <= now()) return { ok: false, error: 'stale' }
    if (!stillInWorkspace(req)) { fail(req, 'workspace-changed'); return { ok: false, error: 'workspace-changed' } }
    if (expireIfNeeded(req)) return { ok: false, error: 'timeout' }
    if (req.kind === 'phone') {
      req.state = 'saving'
      req.captureUntil = now() + phoneTimeoutMs + 1000
      clearRequestTimers(req)
      return await capturePhone(req)
    }
    req.state = 'approved'
    req.captureUntil = now() + captureTimeoutMs
    if (req.timer !== null) { try { timers.clearTimeout(req.timer) } catch (e) { /* gone */ } req.timer = null }
    req.deadline = timers.setTimeout(() => { if (req.done !== true) fail(req, 'timeout') }, captureTimeoutMs)
    return req.kind === 'screen'
      ? { ok: true, kind: 'screen', relPath: req.relPath, mime: 'image/png', maxBytes: maxUploadBytes }
      : { ok: true, kind: 'mic', relPath: req.relPath, mime: 'audio/wav', maxBytes: maxAudioBytes, maxMs: MIC_MS }
  }

  const deny = (body = {}) => {
    const req = pending.get(body.id)
    if (req === undefined) return { ok: false, error: goneError(body.id) }
    if (req.state !== 'pending' || !claimMatches(req, body)) return { ok: false, error: 'stale' }
    fail(req, 'denied')
    return { ok: true }
  }

  const cancel = (body = {}) => {
    const req = pending.get(body.id)
    if (req === undefined) return { ok: false, error: goneError(body.id) }
    if (!['pending', 'approved', 'saving'].includes(req.state) || !claimMatches(req, body)) return { ok: false, error: 'stale' }
    req.phoneController?.abort()
    const reason = typeof body.reason === 'string' ? body.reason : ''
    fail(req, reason === 'cancelled' || reason === 'chooser-cancelled' || reason === 'permission-denied' ? 'cancelled' : 'capture-failed')
    return { ok: true }
  }

  const claim = (body = {}) => {
    const sessionId = body.sessionId
    const clientId = body.clientId
    if (!validId(sessionId) || !validClient(clientId)) return { ok: false, error: 'bad-request' }
    const id = bySession.get(sessionId)
    const req = id !== undefined ? pending.get(id) : undefined
    if (req === undefined || req.state !== 'pending') return { ok: true, pending: null }
    if (expireIfNeeded(req)) return { ok: true, pending: null }
    const held = req.claim
    if (held !== null && held.clientId !== clientId && held.leaseUntil > now()) return { ok: true, pending: null }
    if (held === null || held.clientId !== clientId) req.claim = { clientId, token: newToken(), leaseUntil: 0 }
    req.claim.leaseUntil = now() + leaseMs
    if (!validToken(req.claim.token)) return { ok: false, error: 'internal' }
    return {
      ok: true,
      pending: {
        id: req.id,
        kind: req.kind,
        purpose: req.purpose,
        relPath: req.relPath,
        expiresAt: req.expiresAt,
        claimToken: req.claim.token,
        maxBytes: req.kind === 'screen' ? maxUploadBytes : (req.kind === 'mic' ? maxAudioBytes : 0),
        maxMs: req.kind === 'mic' ? MIC_MS : 0
      }
    }
  }

  const release = (body = {}) => {
    const req = pending.get(body.id)
    if (req === undefined || req.state !== 'pending' || !claimMatches(req, body)) return { ok: false, error: 'stale' }
    req.claim = null
    return { ok: true }
  }

  const dispose = () => {
    for (const req of [...pending.values()]) {
      if (req.done !== true) fail(req, 'cancelled')
    }
    pending.clear()
    bySession.clear()
    finished.clear()
  }

  const tool = {
    name: TOOL_NAME,
    description: 'Ask the person, in THIS workspace chat, to allow ONE one-shot device capture. ' +
      'kind "screen": one PNG screenshot — the browser\'s native picker lets the person choose a screen, window or tab, one frame is taken, then capture stops. ' +
      'kind "mic": about 5 seconds of microphone audio, stops by itself and releases the microphone. ' +
      'kind "phone": one screenshot of the Android USB phone already selected in Settings › Android USB (no tap, no swipe, no typing, no shell, no other phone operation). ' +
      'The request appears only in this chat and waits for the person to click Allow; refusal, cancellation or timeout captures nothing. ' +
      'The file is saved only in this chat\'s working folder under device/ and the answer gives its relative path. ' +
      'No continuous or background capture, no destination or filename parameter.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['kind'],
      properties: {
        kind: { type: 'string', enum: ['screen', 'mic', 'phone'], description: 'What single capture to request.' },
        purpose: { type: 'string', description: 'Optional short reason shown to the person, at most ' + MAX_PURPOSE_CHARS + ' characters. Never a password, key or other secret.' }
      }
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (_args, value) => [{ type: 'text', text: value !== null && typeof value === 'object' && typeof value.text === 'string' ? value.text : '' }]
    },
    async execute (args, exec) {
      const refused = (error) => ({ ok: false, error, text: failText[error] ?? 'The device request was refused.' })
      if (args === null || typeof args !== 'object' || Array.isArray(args)) return refused('bad-request')
      const kind = args.kind
      if (KINDS.indexOf(kind) < 0) return refused('invalid-kind')
      // Screen and mic keep the original workspace request scope. Only the phone capture bridge requires a
      // reliable chat session id (never agent.id) and refuses DSH subagents, even with the parent's session id.
      let sessionId = exec !== null && exec !== undefined && exec.agent !== null && exec.agent !== undefined
        ? (exec.agent.session !== null && exec.agent.session !== undefined && exec.agent.session.id !== undefined ? exec.agent.session.id : exec.agent.id)
        : null
      if (kind === 'phone') {
        const session = exec !== null && exec !== undefined && exec.agent !== null && exec.agent !== undefined ? exec.agent.session : null
        const isSubagent = session !== null && session !== undefined && session.header !== null &&
          session.header !== undefined && session.header.origin === 'subagent'
        sessionId = isSubagent ? null : (session !== null && session !== undefined && session.id !== undefined ? session.id : null)
      }
      if (!validId(sessionId)) return refused('no-session')
      const workspaceId = workspaceOf(sessionId)
      if (workspaceId === null) return refused('no-workspace')
      if (folderOf === null) return refused('no-folder')
      let folder = null
      try { folder = await folderOf(exec) } catch (e) { folder = null }
      if (typeof folder !== 'string' || folder === '' || !isAbsolute(folder)) return refused('no-folder')
      if (bySession.has(sessionId)) return refused('busy')
      if (pending.size >= maxPending) return refused('too-many')
      let serial = ''
      let phoneLease = null
      if (kind === 'phone') {
        const seam = phoneSeam()
        try { serial = seam !== null && typeof seam === 'object' && typeof seam.selected === 'function' ? seam.selected(sessionId) : null } catch (e) { serial = null }
        if (seam === null || typeof seam.lease !== 'function' || typeof seam.screenshot !== 'function' || !validSerial(serial)) return refused('no-phone')
        try { phoneLease = seam.lease(sessionId) } catch (e) { phoneLease = null }
        if (phoneLease === null || typeof phoneLease !== 'object' || phoneLease.serial !== serial ||
          !Number.isInteger(phoneLease.version) || phoneLease.version < 0 ||
          typeof phoneLease.transportId !== 'string') return refused('no-phone')
      }
      const id = newId()
      if (!validId(id) || pending.has(id) || !/[A-Za-z0-9]/.test(id)) return refused('bad-request')
      const purpose = cleanPurpose(args.purpose)
      const ext = kind === 'mic' ? 'wav' : 'png'
      const relPath = DEVICE_DIR + '/' + kind + '-' + stampOf(now()) + '-' + id.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) + '.' + ext
      let resolveTool = null
      const promise = new Promise((r) => { resolveTool = r })
      const req = {
        id, kind, purpose, sessionId, workspaceId, folder, relPath,
        state: 'pending', createdAt: now(), expiresAt: now() + requestTimeoutMs,
        claim: null, serial: kind === 'phone' ? serial : '', lease: kind === 'phone' ? phoneLease : null, captureUntil: null,
        done: false, resolve: resolveTool, signal: exec.signal ?? null, onAbort: null,
        timer: null, deadline: null
      }
      pending.set(id, req)
      bySession.set(sessionId, id)
      req.timer = timers.setTimeout(() => { if (req.state === 'pending' && req.done !== true) fail(req, 'timeout') }, requestTimeoutMs)
      if (req.signal !== null && req.signal !== undefined) {
        req.onAbort = () => { fail(req, 'cancelled') }
        if (req.signal.aborted) { fail(req, 'cancelled'); return { ok: false, error: 'cancelled', text: failText.cancelled } }
        try { req.signal.addEventListener('abort', req.onAbort, { once: true }) } catch (e) { /* signal already gone */ }
      }
      const outcome = await promise
      if (outcome.ok === true) {
        const text = outcome.kind === 'screen'
          ? 'One screenshot saved for this chat: ' + outcome.relPath + ' (inside this chat\'s working folder). Capture has stopped.'
          : outcome.kind === 'mic'
            ? 'One short microphone recording saved for this chat: ' + outcome.relPath + ' (inside this chat\'s working folder). The microphone has been released.'
            : 'One screenshot of the selected Android USB phone saved for this chat: ' + outcome.relPath + ' (inside this chat\'s working folder).'
        return { ok: true, kind: outcome.kind, relPath: outcome.relPath, text }
      }
      return { ok: false, error: outcome.error, text: failText[outcome.error] ?? failText['capture-failed'] }
    }
  }

  // ── Routes: every one is POST, same-origin + DSH signed session + never the paired-phone tunnel ──
  const pre = (req, res) => {
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'method-not-allowed' }); return false }
    try {
      const headers = req.headers !== null && req.headers !== undefined ? req.headers : {}
      if (headers[TUNNEL_HEADER] !== undefined) { json(res, 403, { ok: false, error: 'phone_refused' }); return false }
    } catch (e) { json(res, 403, { ok: false, error: 'phone_refused' }); return false }
    let refused = null
    try { refused = guard(req) } catch (e) { refused = { status: 403, error: 'origin refused' } }
    if (refused !== null && refused !== undefined) { json(res, refused.status, { ok: false, error: refused.error }); return false }
    return true
  }
  const jsonRoute = (handler) => async (req, res) => {
    if (!pre(req, res)) return
    let body = null
    try {
      const buf = await readLimited(req, 16384)
      body = buf.length === 0 ? {} : JSON.parse(buf.toString('utf8'))
    } catch (e) {
      return json(res, e.code === 'too-large' ? 413 : 400, { ok: false, error: e.code === 'too-large' ? 'too-large' : 'bad-request' })
    }
    if (body === null || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { ok: false, error: 'bad-request' })
    try { json(res, 200, await handler(body)) } catch (e) { json(res, 500, { ok: false, error: 'internal' }) }
  }
  const uploadRoute = async (req, res) => {
    if (!pre(req, res)) return
    const headers = req.headers !== null && req.headers !== undefined ? req.headers : {}
    const id = typeof headers['x-kb-device-id'] === 'string' ? headers['x-kb-device-id'] : ''
    const sessionId = typeof headers['x-kb-device-session'] === 'string' ? headers['x-kb-device-session'] : ''
    const clientId = typeof headers['x-kb-device-client'] === 'string' ? headers['x-kb-device-client'] : ''
    const claimToken = typeof headers['x-kb-device-claim'] === 'string' ? headers['x-kb-device-claim'] : ''
    const mime = typeof headers['content-type'] === 'string' ? headers['content-type'] : ''
    let bytes = null
    try { bytes = await readLimited(req, maxUploadBytes) } catch (e) {
      return json(res, e.code === 'too-large' ? 413 : 400, { ok: false, error: e.code === 'too-large' ? 'too-large' : 'bad-request' })
    }
    try { json(res, 200, await upload({ id, sessionId, clientId, claimToken, mime, bytes })) } catch (e) { json(res, 500, { ok: false, error: 'internal' }) }
  }
  const routes = [
    { action: 'claim', path: ROUTE_BASE + '/claim', handler: jsonRoute((body) => claim(body)) },
    { action: 'release', path: ROUTE_BASE + '/release', handler: jsonRoute((body) => release(body)) },
    { action: 'allow', path: ROUTE_BASE + '/allow', handler: jsonRoute((body) => allow(body)) },
    { action: 'deny', path: ROUTE_BASE + '/deny', handler: jsonRoute((body) => deny(body)) },
    { action: 'cancel', path: ROUTE_BASE + '/cancel', handler: jsonRoute((body) => cancel(body)) },
    { action: 'upload', path: ROUTE_BASE + '/upload', handler: uploadRoute }
  ]

  return {
    tool, routes, claim, release, allow, deny, cancel, upload, dispose,
    activeCount: () => pending.size,
    hasPending: (sessionId) => bySession.has(sessionId)
  }
}

/**
 * Mounts the tool and routes on the plugin context. Options are those of createWorkspaceDevice plus
 * `kbFenced` (the plugin's own Host fence from index.js) and `workingDirectory` (a service when the
 * bundle supplies one instead of resolving it from ctx).
 * Returns the controller (dispose() cancels any pending request).
 */
export function mountWorkspaceDevice (ctx, options = {}) {
  let workingDirectory = options.workingDirectory ?? null
  try {
    if (workingDirectory === null && ctx !== null && typeof ctx.inject === 'function') {
      ctx.inject(['workingDirectory'], (scope) => { workingDirectory = scope !== null && scope !== undefined ? scope.workingDirectory ?? null : null })
    }
  } catch (e) { /* no working directory service: the tool refuses with no-folder */ }
  const folderOf = typeof options.folderOf === 'function'
    ? options.folderOf
    : async (exec) => {
      if (workingDirectory === null || typeof workingDirectory.ensure !== 'function') return null
      try { const dir = await workingDirectory.ensure(exec.agent, exec.signal); return typeof dir === 'string' && dir !== '' ? dir : null } catch (e) { return null }
    }
  const device = createWorkspaceDevice(Object.assign({}, options, { folderOf }))
  if (ctx !== null && typeof ctx === 'object') {
    try {
      if (typeof ctx.inject === 'function') {
        ctx.inject(['tools'], (scope) => {
          try {
            if (scope !== null && scope !== undefined && scope.tools !== undefined && scope.tools !== null && typeof scope.tools.register === 'function') scope.tools.register(device.tool)
          } catch (e) { /* tools unavailable on this profile */ }
        })
      }
    } catch (e) { /* no tools seam: routes still mount */ }
    try {
      if (typeof ctx.inject === 'function') {
        ctx.inject(['webServer'], (scope) => {
          const raw = scope !== null && scope !== undefined ? scope.webServer : null
          if (raw === null || raw === undefined || typeof raw.register !== 'function') return
          const server = typeof options.kbFenced === 'function' ? options.kbFenced(raw) : raw
          if (server === null || server === undefined || typeof server.register !== 'function') return
          for (const route of device.routes) {
            try {
              if (typeof ctx.effect === 'function') ctx.effect(() => server.register({ kind: 'exact', path: route.path, handler: route.handler }), 'kybernos: route workspace-device/' + route.action)
              else server.register({ kind: 'exact', path: route.path, handler: route.handler })
            } catch (e) { /* one route fails: the others still mount */ }
          }
        })
      }
    } catch (e) { /* no web server: the tool will time out unanswered rather than break boot */ }
    try {
      if (typeof ctx.effect === 'function') ctx.effect(() => () => { try { device.dispose() } catch (e) { /* gone */ } }, 'kybernos: workspace device pending requests')
    } catch (e) { /* no effect seam */ }
  }
  return device
}
