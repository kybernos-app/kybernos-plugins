// Synchronous RC1 `llm-pi-ai/request-headers` binder: one opaque request id per eligible Kybernos model call.
//
// Eligible only when: provider === 'kybernos'; request.baseURL exactly equals a secure expectedBaseURL()
// (https, or http on loopback; no userinfo, query or hash); headers carry a valid UUID
// `x-kybernos-workspace`; no `x-request-id` already exists; resolveOwner(sessionId) yields a valid local
// workspaceId (string, or { workspaceId, billingAccountId? } whose account matches the header).
// The new x-request-id is attached ONLY after the local row is persisted.
//
// Storage: <home>/kybernos/workspace-attribution.json (0600, dir 0700), bounded to MAX_RECORDS recent rows
// and MAX_AGE_MS. This 500-call / 35-day retention is deliberately incomplete (older calls are dropped):
// missing attribution must be treated as unavailable by callers, never as zero.
// Rows contain exactly { requestId, workspaceId, billingAccountId, funding, at }; never a session id,
// model or prompt. Symlinked store/parent, corrupt JSON, wrong version, invalid rows, duplicate ids,
// oversized files and oversized row counts are refused (null internally; only ENOENT is empty), and a
// refused store is never overwritten. list() is read-only and matches `at >= startMs && at < endMs`
// plus retention. Nothing here throws or blocks a model call.
import { randomUUID } from 'node:crypto'
import { closeSync, fchmodSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const STORE_VERSION = 1
export const MAX_RECORDS = 500 // 500 calls retained at most: incomplete by design, evicted calls are unattributable
export const MAX_AGE_MS = 35 * 24 * 60 * 60 * 1000
export const MAX_FILE_BYTES = 256 * 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v, max = 200) => typeof v === 'string' && v.length > 0 && v.length <= max && v.trim() === v && !/[\u0000-\u001f\u007f]/.test(v)
const isUuid = (v) => typeof v === 'string' && UUID.test(v)
const isTime = (v) => Number.isSafeInteger(v) && v >= 0
const copyRow = (r) => ({ requestId: r.requestId, workspaceId: r.workspaceId, billingAccountId: r.billingAccountId, funding: r.funding, at: r.at })
const ROW_KEYS = ['requestId', 'workspaceId', 'billingAccountId', 'funding', 'at']

const validRow = (r) => {
  if (!isRecord(r)) return false
  const keys = Object.keys(r)
  if (keys.length !== ROW_KEYS.length || !ROW_KEYS.every((k) => Object.prototype.hasOwnProperty.call(r, k))) return false
  return isUuid(r.requestId) && isId(r.workspaceId) && isUuid(r.billingAccountId) &&
    (r.funding === 'plan' || r.funding === 'byok') && isTime(r.at)
}

const fileOf = (home) => join(home, 'kybernos', 'workspace-attribution.json')

const parentState = (home) => {
  if (typeof home !== 'string' || home === '') return 'invalid'
  try {
    const st = lstatSync(dirname(fileOf(home)))
    return st.isSymbolicLink() || !st.isDirectory() ? 'invalid' : 'ok'
  } catch (e) {
    return e !== null && typeof e === 'object' && e.code === 'ENOENT' ? 'missing' : 'invalid'
  }
}

function readStore (home) {
  const parent = parentState(home)
  if (parent !== 'ok') return parent === 'missing' ? [] : null
  try {
    const file = fileOf(home)
    let st
    try { st = lstatSync(file) } catch (e) {
      return e !== null && typeof e === 'object' && e.code === 'ENOENT' ? [] : null
    }
    if (st.isSymbolicLink() || !st.isFile() || st.size > MAX_FILE_BYTES) return null
    const doc = JSON.parse(readFileSync(file, 'utf8'))
    if (!isRecord(doc) || doc.version !== STORE_VERSION || !Array.isArray(doc.rows) || doc.rows.length > MAX_RECORDS) return null
    const rows = []
    const seen = new Set()
    for (const row of doc.rows) {
      if (!validRow(row) || seen.has(row.requestId)) return null
      seen.add(row.requestId)
      rows.push(copyRow(row))
    }
    return rows
  } catch (e) { return null }
}

function appendStore (home, row, nowMs) {
  const existing = readStore(home)
  if (existing === null) return false
  const file = typeof home === 'string' && home !== '' ? fileOf(home) : null
  if (file === null) return false
  try {
    if (parentState(home) === 'missing') {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    }
    if (parentState(home) !== 'ok') return false
    const rows = existing.filter((r) => r.at >= nowMs - MAX_AGE_MS && r.at <= nowMs)
    rows.push(row)
    const kept = rows.length > MAX_RECORDS ? rows.slice(rows.length - MAX_RECORDS) : rows
    const payload = Buffer.from(JSON.stringify({ version: STORE_VERSION, rows: kept }), 'utf8')
    if (payload.length > MAX_FILE_BYTES) return false
    const tmp = file + '.' + process.pid + '.' + randomUUID() + '.tmp'
    let fd = null
    try {
      fd = openSync(tmp, 'wx', 0o600)
      try { fchmodSync(fd, 0o600) } catch (e) { /* exotic FS */ }
      let offset = 0
      while (offset < payload.length) {
        const n = writeSync(fd, payload, offset, payload.length - offset)
        if (n <= 0) throw new Error('incomplete attribution write')
        offset += n
      }
      fsyncSync(fd)
    } catch (e) {
      if (fd === null) return false
      try { if (fd !== null) closeSync(fd) } catch (e2) { /* already closed */ }
      fd = null
      try { rmSync(tmp, { force: true }) } catch (e2) { /* gone */ }
      return false
    } finally {
      if (fd !== null) { try { closeSync(fd) } catch (e) { /* already closed */ } }
    }
    try {
      if (parentState(home) !== 'ok') { rmSync(tmp, { force: true }); return false }
      try {
        const dst = lstatSync(file)
        if (dst.isSymbolicLink() || !dst.isFile()) { rmSync(tmp, { force: true }); return false }
      } catch (e) {
        if (!(e !== null && typeof e === 'object' && e.code === 'ENOENT')) { rmSync(tmp, { force: true }); return false }
      }
      renameSync(tmp, file)
      return true
    } catch (e) {
      try { rmSync(tmp, { force: true }) } catch (e2) { /* gone */ }
      return false
    }
  } catch (e) { return false }
}

const cloneHeaders = (input) => {
  try { return new Headers(input === undefined || input === null ? undefined : input) }
  catch (e) {
    try { return new Headers() } catch (e2) { return null }
  }
}

function secureEndpoint (raw) {
  if (typeof raw !== 'string' || raw === '' || raw.length > 300 || raw.trim() !== raw) return false
  if (raw.includes('?') || raw.includes('#')) return false
  let u
  try { u = new URL(raw) } catch (e) { return false }
  if (u.username !== '' || u.password !== '' || u.search !== '' || u.hash !== '') return false
  if (u.protocol === 'https:') return true
  if (u.protocol !== 'http:') return false
  return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]' || u.hostname === '::1'
}

export function createWorkspaceAttribution ({ home, resolveOwner, expectedBaseURL, now = Date.now } = {}) {
  const clock = () => {
    try {
      const raw = typeof now === 'function' ? now() : Date.now()
      const ms = raw instanceof Date ? raw.getTime() : raw
      return isTime(ms) ? ms : null
    } catch (e) { return null }
  }

  return {
    prepare (request, headers) {
      const out = cloneHeaders(headers)
      if (out === null) return null
      try {
        if (!isRecord(request) || request.provider !== 'kybernos') return out
        if (!isId(request.model, 300) || !isId(request.sessionId, 300)) return out
        let expected
        try { expected = typeof expectedBaseURL === 'function' ? expectedBaseURL() : null } catch (e) { expected = null }
        if (!secureEndpoint(expected) || request.baseURL !== expected) return out
        const account = out.get('x-kybernos-workspace')
        if (!isUuid(account) || out.has('x-request-id')) return out
        let owner
        try { owner = typeof resolveOwner === 'function' ? resolveOwner(request.sessionId) : null } catch (e) { owner = null }
        let workspaceId = ''
        if (typeof owner === 'string') {
          if (isId(owner)) workspaceId = owner
        } else if (isRecord(owner)) {
          if (isId(owner.workspaceId) && (owner.billingAccountId === undefined || owner.billingAccountId === account)) {
            workspaceId = owner.workspaceId
          }
        }
        if (workspaceId === '') return out
        const at = clock()
        if (at === null) return out
        const requestId = randomUUID()
        const row = { requestId, workspaceId, billingAccountId: account, funding: request.model.startsWith('byok/') ? 'byok' : 'plan', at }
        if (!appendStore(home, row, at)) return out
        out.set('x-request-id', requestId)
        return out
      } catch (e) { return out }
    },
    list (billingAccountId, startMs, endMs) {
      try {
        if (!isUuid(billingAccountId) || !isTime(startMs) || !isTime(endMs) || startMs >= endMs) return []
        const nowMs = clock()
        if (nowMs === null) return []
        const minAt = Math.max(startMs, nowMs - MAX_AGE_MS)
        return readStore(home)
          .filter((r) => r.billingAccountId === billingAccountId && r.at >= minAt && r.at < endMs && r.at <= nowMs)
          .map(copyRow)
      } catch (e) { return [] }
    },
  }
}
