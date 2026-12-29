// Maintenance of one cloud computer in the active workspace: read its version, previous version and
// backups; preview then confirm an update, rollback or restore. Only existing server routes are used.
// Writes need explicit confirm:true and a single-use ticket bound to the machine and the active
// account, server, workspace and role.
import { randomUUID } from 'node:crypto'
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
const TICKET_TTL_MS = 60_000
const MAX_PENDING = 64
const ACTIONS = Object.freeze(['update', 'rollback', 'restore'])
const SET_KEYS = new Set(['id', 'action', 'confirm', 'ticket', 'backup', 'backup_id'])
export const MAINTENANCE_ERRORS = Object.freeze([
  'invalid_request', 'not_connected', 'forbidden', 'not_found', 'stale', 'busy', 'uncertain',
  'unavailable', 'refused', 'rate_limited', 'computer_deleting', 'computer_busy',
  'update_unsupported', 'update_running', 'up_to_date', 'no_previous_version', 'update_unavailable',
])
const KNOWN = new Set(MAINTENANCE_ERRORS)
const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = error => ({ ok: false, error: KNOWN.has(error) ? error : 'refused' })
const strOrNull = v => typeof v === 'string' ? v.slice(0, 80) : null
const isoOrNull = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null
function parseComputer(raw, id) {
  if (!isPlain(raw) || raw.id !== id || (raw.kind !== undefined && raw.kind !== 'cloud')) return null
  return {
    id, name: typeof raw.name === 'string' ? raw.name.slice(0, 80) : '',
    owner_user_id: typeof raw.owner_user_id === 'string' ? raw.owner_user_id : null,
    state: strOrNull(raw.state), desired: strOrNull(raw.desired), paused_reason: strOrNull(raw.paused_reason),
    mode: raw.mode === 'always' ? 'always' : raw.mode === 'sleep' ? 'sleep' : null,
    shape: strOrNull(raw.shape), disk_gb: Number.isInteger(raw.disk_gb) ? raw.disk_gb : null,
    region: strOrNull(raw.region), resizing: raw.resizing === true,
    repair: raw.repair === 'auto' || raw.repair === 'team' ? raw.repair : null,
    manual_control: raw.manual_control === true, backup_at: isoOrNull(raw.backup_at),
  }
}
function parseUpdate(raw) {
  if (!isPlain(raw)) return null
  if (!['supported', 'available', 'updating', 'checking'].every(k => typeof raw[k] === 'boolean')) return null
  for (const k of ['target', 'version', 'latest_version']) if (raw[k] !== null && raw[k] !== undefined && typeof raw[k] !== 'string') return null
  let previous = null
  if (raw.previous !== null && raw.previous !== undefined) {
    if (!isPlain(raw.previous) || typeof raw.previous.version !== 'string' || typeof raw.previous.until !== 'string') return null
    previous = { version: raw.previous.version, until: raw.previous.until }
  }
  let rolledBack = null
  if (raw.rolled_back !== null && raw.rolled_back !== undefined) {
    if (!isPlain(raw.rolled_back) || typeof raw.rolled_back.at !== 'string') return null
    rolledBack = { at: raw.rolled_back.at }
  }
  let notes = null
  if (raw.notes !== null && raw.notes !== undefined) {
    if (!isPlain(raw.notes) || typeof raw.notes.version !== 'string' || !Array.isArray(raw.notes.lines) ||
        !raw.notes.lines.every(l => typeof l === 'string') || !(raw.notes.url === null || typeof raw.notes.url === 'string')) return null
    notes = { version: raw.notes.version, lines: raw.notes.lines.slice(0, 200), url: raw.notes.url }
  }
  return {
    supported: raw.supported, available: raw.available, updating: raw.updating, checking: raw.checking,
    target: raw.target ?? null, version: raw.version ?? null, latest_version: raw.latest_version ?? null, previous, rolled_back: rolledBack, notes,
  }
}
function parseBackups(raw) {
  if (!isPlain(raw) || typeof raw.kept !== 'boolean' || !Array.isArray(raw.backups)) return null
  const backups = []
  for (const x of raw.backups) {
    if (!isPlain(x) || typeof x.id !== 'string' || x.id === '' || x.id.length > 40 || isoOrNull(x.at) === null ||
        (x.kind !== 'night' && x.kind !== 'before')) return null
    backups.push({ id: x.id, at: x.at, kind: x.kind })
  }
  return { kept: raw.kept, backups }
}
const canManage = (b, c) => b.role === 'owner' || b.role === 'admin' || (b.account !== null && c.owner_user_id === b.account)
export function createFleetMaintenance({ readState, isConnected, apiCall, server, activeSpace, changed = () => {}, clock = Date.now }) {
  const pending = new Map()
  const busy = new Set()
  const prune = now => { for (const [k, v] of pending) if (v.until <= now) pending.delete(k) }
  const bind = () => {
    let state
    try { state = readState() } catch { return fail('not_connected') }
    if (!isConnected(state) || !isPlain(state) || typeof state.token !== 'string' || state.token === '') return fail('not_connected')
    const account = typeof state.user?.id === 'string' && state.user.id !== '' ? state.user.id : null
    let space, base
    try { space = activeSpace(state) } catch { return fail('forbidden') }
    if (typeof space !== 'string' || !UUID.test(space)) return fail('forbidden')
    try { base = server() } catch { return fail('unavailable') }
    if (typeof base !== 'string' || base === '') return fail('unavailable')
    const entry = (Array.isArray(state.workspaces) ? state.workspaces : []).find(w => isPlain(w) && w.id === space)
    return { ok: true, token: state.token, account, space, base, role: entry && typeof entry.role === 'string' ? entry.role : null }
  }
  const fresh = b => {
    try {
      const cur = readState()
      if (!isConnected(cur) || cur.token !== b.token) return false
      if ((typeof cur.user?.id === 'string' && cur.user.id !== '' ? cur.user.id : null) !== b.account) return false
      if (activeSpace(cur) !== b.space || server() !== b.base) return false
      const entry = (Array.isArray(cur.workspaces) ? cur.workspaces : []).find(w => isPlain(w) && w.id === b.space)
      return (entry && typeof entry.role === 'string' ? entry.role : null) === b.role
    } catch { return false }
  }
  const refusal = (r, readOnly) => {
    const code = typeof r?.body?.error === 'string' ? r.body.error : ''
    if (KNOWN.has(code)) return fail(code)
    if (r?.status === 401) return fail('not_connected')
    if (r?.status === 403) return fail('forbidden')
    if (r?.status === 404) return fail(readOnly ? 'not_found' : 'forbidden')
    if (r?.status === 429) return fail('rate_limited')
    return fail(readOnly ? 'unavailable' : 'refused')
  }
  const read = async (b, id, suffix) => {
    let r
    try {
      r = await apiCall('/v1/workspaces/' + encodeURIComponent(b.space) + '/computers/' + encodeURIComponent(id) + suffix, {
        method: 'GET', token: b.token, base: b.base, timeoutMs: 8000,
      })
    } catch { return fail('unavailable') }
    return r?.status === 200 ? { ok: true, body: r.body } : refusal(r, true)
  }
  // Machine detail first (permissions recheck), then only the status this action needs.
  const snapshot = async (b, id, action) => {
    const base = await read(b, id, '')
    if (!base.ok) return base
    const computer = parseComputer(base.body?.computer, id)
    if (computer === null) return fail('unavailable')
    if (!canManage(b, computer)) return fail('forbidden')
    if (action === 'update' || action === 'rollback') {
      const u = await read(b, id, '/update')
      if (!u.ok) return u
      const update = parseUpdate(u.body?.update)
      return update === null ? fail('unavailable') : { ok: true, computer, update }
    }
    if (action === 'restore') {
      const x = await read(b, id, '/backups')
      if (!x.ok) return x
      const backups = parseBackups(x.body)
      return backups === null ? fail('unavailable') : { ok: true, computer, backups }
    }
    const [u, x] = await Promise.all([read(b, id, '/update'), read(b, id, '/backups')])
    if (!u.ok) return u
    if (!x.ok) return x
    const update = parseUpdate(u.body?.update), backups = parseBackups(x.body)
    return update === null || backups === null ? fail('unavailable') : { ok: true, computer, update, backups }
  }
  const fingerprint = s => JSON.stringify([s.computer, s.update ?? null, s.backups ?? null])
  const validate = (s, action, backup) => {
    if (s.computer.desired === 'deleted' || s.computer.state === 'deleting') return fail('computer_deleting')
    if (action !== 'restore') {
      const u = s.update
      if (u.supported !== true) return fail('update_unsupported')
      if (u.updating === true) return fail('update_running')
      if (action === 'update') {
        if (u.available !== true) return fail('up_to_date')
        return { ok: true, fields: { version: u.version, latest_version: u.latest_version, target: u.target }, changes: null }
      }
      if (u.previous === null) return fail('no_previous_version')
      return { ok: true, fields: { version: u.version, previous: { ...u.previous } }, changes: null }
    }
    const found = s.backups.kept === true ? s.backups.backups.find(x => x.id === backup) : null
    return found ? { ok: true, fields: { backup: { ...found } }, changes: { id: backup } } : fail('not_found')
  }
  /** Read-only maintenance state of one machine: detail, update status and backups. */
  async function get(id) {
    if (typeof id !== 'string' || !UUID.test(id)) return fail('invalid_request')
    const b = bind()
    if (!b.ok) return b
    try {
      const s = await snapshot(b, id, 'get')
      if (!s.ok) return s
      if (!fresh(b)) return fail('stale')
      const c = s.computer
      return {
        ok: true,
        computer: {
          id: c.id, name: c.name, state: c.state, desired: c.desired, paused_reason: c.paused_reason,
          mode: c.mode, shape: c.shape, disk_gb: c.disk_gb, region: c.region, resizing: c.resizing,
          repair: c.repair, manual_control: c.manual_control, backup_at: c.backup_at,
        },
        update: s.update, backups: s.backups,
      }
    } catch { return fail('unavailable') }
  }
  /** Preview (confirm absent/false) or apply (confirm true + ticket). body: {id,action,backup?|backup_id?,confirm?,ticket?}. */
  async function set(raw) {
    if (!isPlain(raw) || Object.keys(raw).some(k => !SET_KEYS.has(k))) return fail('invalid_request')
    if (raw.confirm !== undefined && typeof raw.confirm !== 'boolean') return fail('invalid_request')
    if (typeof raw.id !== 'string' || !UUID.test(raw.id) || !ACTIONS.includes(raw.action)) return fail('invalid_request')
    const action = raw.action
    if (raw.backup !== undefined && raw.backup_id !== undefined && raw.backup !== raw.backup_id) return fail('invalid_request')
    const backupRaw = raw.backup !== undefined ? raw.backup : raw.backup_id
    let backup = null
    if (action === 'restore') {
      if (typeof backupRaw !== 'string' || backupRaw === '' || backupRaw.length > 40) return fail('invalid_request')
      backup = backupRaw
    } else if (backupRaw !== undefined) return fail('invalid_request')
    const confirm = raw.confirm === true
    if (confirm && (typeof raw.ticket !== 'string' || raw.ticket === '')) return fail('stale')
    const b = bind()
    if (!b.ok) return b
    const key = 'maintenance:' + b.space + ':' + raw.id
    if (busy.has(key)) return fail('busy')
    busy.add(key)
    let sent = false
    try {
      let now = clock(), record = null
      if (confirm) {
        prune(now)
        const t = pending.get(raw.ticket)
        if (!t || t.token !== b.token || t.account !== b.account || t.space !== b.space || t.base !== b.base ||
            t.role !== b.role || t.machineId !== raw.id || t.action !== action || t.backup !== backup || t.until <= now) return fail('stale')
        record = t
        pending.delete(raw.ticket) // consumed before any read or write: a failure never leaves a reusable ticket
      }
      const s = await snapshot(b, raw.id, action)
      if (!s.ok) return fail(s.error)
      if (!fresh(b)) return fail('stale')
      const fp = fingerprint(s)
      if (confirm && (record.until <= clock() || record.fingerprint !== fp)) return fail('stale')
      const checked = validate(s, action, backup)
      if (!checked.ok) return fail(checked.error)
      if (!confirm) {
        now = clock()
        prune(now)
        if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value)
        const ticket = randomUUID()
        pending.set(ticket, {
          token: b.token, account: b.account, space: b.space, base: b.base, role: b.role,
          machineId: raw.id, action, backup, fingerprint: fp, until: now + TICKET_TTL_MS,
        })
        return { ok: true, ticket, action, id: s.computer.id, name: s.computer.name, ...checked.fields, changes: checked.changes }
      }
      if (record.until <= clock() || !fresh(b)) return fail('stale')
      const path = '/v1/workspaces/' + encodeURIComponent(b.space) + '/computers/' + encodeURIComponent(raw.id) +
        (action === 'update' ? '/update' : action === 'rollback' ? '/rollback' : '/backups/restore')
      const opts = action === 'restore'
        ? { method: 'POST', token: b.token, base: b.base, body: { id: backup }, timeoutMs: 25000 }
        : { method: 'POST', token: b.token, base: b.base, timeoutMs: 25000 }
      sent = true
      let res
      try { res = await apiCall(path, opts) } catch { return fail('uncertain') }
      if (!fresh(b) || !res || !res.status) return fail('uncertain')
      const known = typeof res.body?.error === 'string' && KNOWN.has(res.body.error)
      if (res.status >= 500 && !known) return fail('uncertain')
      if (res.status !== 202) return refusal(res, false)
      const okBody = action === 'restore' ? res.body?.ok === true : res.body?.started === true
      if (!okBody) return fail('uncertain')
      changed?.()
      return { ok: true, accepted: true, action }
    } catch { return fail(sent ? 'uncertain' : 'unavailable') } finally { busy.delete(key) }
  }
  return { get, set }
}
