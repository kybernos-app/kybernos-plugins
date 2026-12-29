// Active-space team permissions for Cloud & Computers: who may open a machine (`access`), and which members may
// create their own computer (`who_creates` / `creators`). The server remains the authority; this host helper only
// reads the ACTIVE team workspace, never accepts a workspace id from the page, and never changes any other policy
// field. A change is shown as a preview first; the confirm ticket is short-lived, single-use and bound to the exact
// state that was shown. The state is read again, and authorization checked again, right before the write.
import { randomUUID } from 'node:crypto'

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
const ACCESS = Object.freeze(['me', 'some', 'admins', 'all'])
const WHO = Object.freeze(['admins', 'any', 'chosen'])
const ROLES = Object.freeze(['owner', 'admin', 'member'])
const REFUSAL_CODES = new Set(['invalid_members', 'not_a_member', 'too_many_members', 'invalid_request'])
const READ_TIMEOUT_MS = 8000
const WRITE_TIMEOUT_MS = 25000
const fail = error => ({ ok: false, error })
const isAdmin = role => role === 'owner' || role === 'admin'
const enc = encodeURIComponent

export const ACCESS_MEMBERS_MAX = 100
export const CREATORS_MAX = 500
export const TICKET_TTL_MS = 60000
const MAX_PENDING = 64

function refusal(r) {
  if (r?.status === 403 || r?.status === 404) return fail('forbidden')
  if (r?.status === 429) return fail('rate_limited')
  const code = typeof r?.body?.error === 'string' ? r.body.error : ''
  return fail(REFUSAL_CODES.has(code) ? code : 'refused')
}

const cleanName = (value, max = 60) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f<>]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, max)
  : ''

/* Only the active team workspace: a personal workspace, a missing role, an unknown space or an unwritable state fails closed. */
function bind({ readState, isConnected, activeSpace, server }) {
  let state
  try { state = readState() } catch { return fail('not_connected') }
  if (!isConnected(state)) return fail('not_connected')
  if (!state || typeof state !== 'object' || typeof state.token !== 'string' || state.token === '') return fail('not_connected')
  if (!UUID.test(state.user?.id ?? '')) return fail('forbidden')
  let space = ''
  try { space = activeSpace(state) } catch { return fail('forbidden') }
  if (typeof space !== 'string' || !UUID.test(space)) return fail('forbidden')
  const entry = (Array.isArray(state.workspaces) ? state.workspaces : [])
    .find(w => w !== null && typeof w === 'object' && w.id === space)
  if (!entry || entry.personal !== false || !ROLES.includes(entry.role)) return fail('forbidden')
  let base
  try { base = server() } catch { return fail('forbidden') }
  if (typeof base !== 'string' || base === '') return fail('forbidden')
  return { ok: true, token: state.token, space, base, userId: state.user.id, role: entry.role, admin: isAdmin(entry.role) }
}

const sameBind = (a, b) => a !== null && b.ok === true &&
  a.token === b.token && a.space === b.space && a.base === b.base && a.userId === b.userId && a.role === b.role

function parseMembers(body) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.members)) return null
  const out = []
  const seen = new Set()
  for (const raw of body.members) {
    if (!raw || typeof raw !== 'object') continue
    const id = raw.user_id
    if (typeof id !== 'string' || !UUID.test(id) || seen.has(id)) continue
    if (raw.status !== 'active') continue
    const role = ROLES.includes(raw.role) ? raw.role : 'member'
    seen.add(id)
    // Names are for display only; e-mail addresses are not kept here.
    out.push({ user_id: id, name: cleanName(raw.name, 120), role })
  }
  return out
}

function parsePolicy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (!WHO.includes(raw.who_creates) || !Array.isArray(raw.creators) || raw.creators.length > CREATORS_MAX) return null
  const creators = []
  const seen = new Set()
  for (const id of raw.creators) {
    if (typeof id !== 'string' || !UUID.test(id)) return null
    if (!seen.has(id)) { seen.add(id); creators.push(id) }
  }
  return { who_creates: raw.who_creates, creators }
}

function parseComputer(row, b, requireMembers) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null
  if (typeof row.id !== 'string' || !UUID.test(row.id)) return null
  if (typeof row.owner_user_id !== 'string' || !UUID.test(row.owner_user_id)) return null
  if (row.workspace_id !== undefined && row.workspace_id !== b.space) return null
  if (row.kind !== undefined && row.kind !== 'cloud') return null
  if (!ACCESS.includes(row.access)) return null
  let members = null
  if (row.access_members !== undefined) {
    if (!Array.isArray(row.access_members)) return null
    members = []
    const seen = new Set()
    for (const id of row.access_members) {
      if (typeof id !== 'string' || !UUID.test(id)) return null
      if (!seen.has(id)) { seen.add(id); members.push(id) }
    }
    if (members.length > ACCESS_MEMBERS_MAX) return null
  }
  if (requireMembers && members === null) return null
  return {
    id: row.id,
    name: cleanName(row.name, 60),
    workspace_id: b.space,
    owner_user_id: row.owner_user_id,
    access: row.access,
    access_members: members,
    has_access_members: members !== null,
    can_manage: isAdmin(b.role) || row.owner_user_id === b.userId,
  }
}

function parseSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid_request')
  const allowed = new Set(['id', 'access', 'access_members', 'policy', 'who_creates', 'creators', 'confirm', 'ticket'])
  for (const key of Object.keys(raw)) if (!allowed.has(key)) return fail('invalid_request')
  if (raw.confirm !== true && raw.confirm !== false) return fail('invalid_request')
  if (raw.ticket !== undefined && (typeof raw.ticket !== 'string' || raw.ticket.length < 1 || raw.ticket.length > 100)) return fail('invalid_request')
  const hasNested = raw.policy !== undefined
  const hasTop = raw.who_creates !== undefined || raw.creators !== undefined
  if (hasNested && hasTop) return fail('invalid_request')

  if (raw.id !== undefined) {
    if (hasNested || hasTop) return fail('invalid_request')
    if (typeof raw.id !== 'string' || !UUID.test(raw.id)) return fail('invalid_request')
    if (raw.access === undefined && raw.access_members === undefined) return fail('invalid_request')
    if (raw.access !== undefined && !ACCESS.includes(raw.access)) return fail('invalid_request')
    let members = null
    if (raw.access_members !== undefined) {
      if (!Array.isArray(raw.access_members)) return fail('invalid_members')
      const ids = []
      const seen = new Set()
      for (const id of raw.access_members) {
        if (typeof id !== 'string' || !UUID.test(id)) return fail('invalid_members')
        if (!seen.has(id)) { seen.add(id); ids.push(id) }
      }
      if (ids.length === 0 || ids.length > ACCESS_MEMBERS_MAX) return fail('invalid_members')
      if (raw.access !== undefined && raw.access !== 'some') return fail('invalid_members')
      members = ids
    }
    return { ok: true, req: { kind: 'computer', id: raw.id, access: raw.access, membersProvided: members !== null, members, confirm: raw.confirm, ticket: raw.ticket } }
  }

  if (raw.access !== undefined || raw.access_members !== undefined) return fail('invalid_request')
  let p
  if (hasNested) {
    if (!raw.policy || typeof raw.policy !== 'object' || Array.isArray(raw.policy)) return fail('invalid_request')
    for (const key of Object.keys(raw.policy)) if (key !== 'who_creates' && key !== 'creators') return fail('invalid_request')
    p = raw.policy
  } else {
    p = {}
    if (raw.who_creates !== undefined) p.who_creates = raw.who_creates
    if (raw.creators !== undefined) p.creators = raw.creators
  }
  if (p.who_creates === undefined && p.creators === undefined) return fail('invalid_request')
  if (p.who_creates !== undefined && !WHO.includes(p.who_creates)) return fail('invalid_request')
  let creators = null
  if (p.creators !== undefined) {
    if (!Array.isArray(p.creators)) return fail('invalid_request')
    if (p.creators.length > CREATORS_MAX) return fail('too_many_members')
    const ids = []
    const seen = new Set()
    for (const id of p.creators) {
      if (typeof id !== 'string' || !UUID.test(id)) return fail('not_a_member')
      if (!seen.has(id)) { seen.add(id); ids.push(id) }
    }
    creators = ids
  }
  return { ok: true, req: { kind: 'policy', who_creates: p.who_creates, creatorsProvided: creators !== null, creators, confirm: raw.confirm, ticket: raw.ticket } }
}

/**
 * deps: `readState`, `isConnected`, `activeSpace`, `apiCall`, `server`, `changed()`. `clock` is optional for tests.
 * get(id) reads the active team's members, who-creates policy and, when `id` is a UUID, one computer's access.
 * set(body) previews (`confirm: false`) a change and applies it with the one-time `ticket` (`confirm: true`).
 */
export function createFleetAccess({ readState, isConnected, activeSpace, apiCall, server, changed = () => {}, clock = Date.now }) {
  const pending = new Map()
  const busy = new Set()

  async function readMembers(b) {
    const r = await apiCall(`/v1/workspaces/${enc(b.space)}/members`, { method: 'GET', token: b.token, base: b.base, timeoutMs: READ_TIMEOUT_MS })
    if (r?.status !== 200) return refusal(r)
    const members = parseMembers(r.body)
    return members === null ? fail('unavailable') : { ok: true, members }
  }

  async function readComputer(b, id) {
    const r = await apiCall(`/v1/workspaces/${enc(b.space)}/computers/${enc(id)}`, { method: 'GET', token: b.token, base: b.base, timeoutMs: READ_TIMEOUT_MS })
    if (r?.status !== 200) return refusal(r)
    const row = r.body?.computer
    if (!row || typeof row !== 'object' || row.id !== id) return fail('unavailable')
    return { ok: true, row }
  }

  async function readPolicy(b) {
    // The server has no policy-only GET: the workspace list carries `policy` beside the computers (the list's other fields are ignored).
    const r = await apiCall(`/v1/workspaces/${enc(b.space)}/computers`, { method: 'GET', token: b.token, base: b.base, timeoutMs: READ_TIMEOUT_MS })
    if (r?.status !== 200) return refusal(r)
    if (!r.body || typeof r.body !== 'object' || !Array.isArray(r.body.computers)) return fail('unavailable')
    const policy = parsePolicy(r.body?.policy)
    return policy === null ? fail('unavailable') : { ok: true, policy }
  }

  async function get(id) {
    const b = bind({ readState, isConnected, activeSpace, server })
    if (!b.ok) return b
    const hasId = id !== undefined && id !== null && id !== ''
    if (hasId && (typeof id !== 'string' || !UUID.test(id))) return fail('invalid_request')
    try {
      const [membersRes, policyRes, computerRes] = await Promise.all([
        readMembers(b),
        readPolicy(b),
        hasId ? readComputer(b, id) : Promise.resolve(null),
      ])
      const cur = bind({ readState, isConnected, activeSpace, server })
      if (!sameBind(b, cur)) return fail('stale')
      if (!membersRes.ok) return membersRes
      if (!policyRes.ok) return policyRes
      if (hasId && !computerRes.ok) return computerRes
      let computer
      if (hasId) {
        const row = parseComputer(computerRes.row, cur, false)
        if (row === null) return fail('unavailable')
        // The manager's view must carry the member list; a non-manager's view may omit it, and nothing is invented.
        if (row.can_manage && !row.has_access_members) return fail('unavailable')
        computer = {
          id: row.id, name: row.name, owner_user_id: row.owner_user_id,
          access: row.access,
          ...(row.has_access_members ? { access_members: row.access_members } : {}),
          can_manage: row.can_manage,
        }
      }
      return {
        ok: true,
        workspace_id: b.space,
        members: membersRes.members,
        policy: policyRes.policy,
        can_manage_policy: cur.admin,
        ...(computer ? { computer } : {}),
      }
    } catch {
      return fail('unavailable')
    }
  }

  async function set(raw) {
    const parsed = parseSet(raw)
    if (!parsed.ok) return parsed
    const req = parsed.req
    const b = bind({ readState, isConnected, activeSpace, server })
    if (!b.ok) return b
    if (req.kind === 'policy' && !b.admin) return fail('forbidden')
    const key = req.kind === 'computer' ? `${b.space}:computer:${req.id}` : `${b.space}:policy`
    if (busy.has(key)) return fail('busy')
    busy.add(key)
    let sent = false
    try {
      for (const [k, item] of pending) if (item.until <= clock()) pending.delete(k)
      let preview = null
      if (req.confirm) {
        if (typeof req.ticket !== 'string' || req.ticket === '') return fail('stale')
        preview = pending.get(req.ticket)
        if (!preview) return fail('stale')
        const target = req.kind === 'computer' ? req.id : null
        if (preview.token !== b.token || preview.base !== b.base || preview.space !== b.space || preview.userId !== b.userId ||
            preview.kind !== req.kind ||
            preview.id !== target || preview.until <= clock()) {
          pending.delete(req.ticket)
          return fail('stale')
        }
        // Consumed before any read or write: a failed attempt never leaves a reusable confirmation.
        pending.delete(req.ticket)
      }

      if (req.kind === 'computer') {
        const [computerRes, membersRes] = await Promise.all([readComputer(b, req.id), readMembers(b)])
        const cur = bind({ readState, isConnected, activeSpace, server })
        if (!sameBind(b, cur)) return fail('stale')
        if (!computerRes.ok) return computerRes
        if (!membersRes.ok) return membersRes
        const row = parseComputer(computerRes.row, cur, false)
        if (row === null) return fail('unavailable')
        if (!row.can_manage) return fail('forbidden')
        if (!row.has_access_members) return fail('unavailable')

        const currentList = row.access_members
        const nextAccess = req.access !== undefined ? req.access : row.access
        const active = new Set(membersRes.members.map(m => m.user_id))
        let nextList
        if (req.membersProvided) {
          if (nextAccess !== 'some') return fail('invalid_members')
          // The owner always opens the machine, so the server never stores the owner in the list.
          const others = req.members.filter(id => id !== row.owner_user_id)
          if (others.length === 0) return fail('invalid_members')
          if (others.some(id => !active.has(id))) return fail('not_a_member')
          nextList = others
        } else if (nextAccess === 'some') {
          if (row.access !== 'some') return fail('invalid_members')
          const others = currentList.filter(id => id !== row.owner_user_id)
          if (others.length === 0) return fail('invalid_members')
          if (others.some(id => !active.has(id))) return fail('not_a_member')
          nextList = others
        } else {
          nextList = []
        }

        const before = { access: row.access, access_members: row.access === 'some' ? currentList : [] }
        const after = { access: nextAccess, access_members: nextAccess === 'some' ? nextList : [] }
        const operation = { access: nextAccess, access_members: nextAccess === 'some' ? nextList : null }
        const fingerprint = JSON.stringify([
          'computer-access', req.id, operation, row.owner_user_id, row.access,
          [...currentList].sort(), [...active].sort(),
        ])
        if (req.confirm && preview.fingerprint !== fingerprint) return fail('stale')
        if (!req.confirm) return mint(b, req, fingerprint, { name: row.name, before, after })

        sent = true
        const patch = nextAccess === 'some' ? { access: nextAccess, access_members: nextList } : { access: nextAccess }
        const result = await apiCall(`/v1/workspaces/${enc(b.space)}/computers/${enc(req.id)}`, {
          method: 'PATCH', body: patch, token: b.token, base: b.base, timeoutMs: WRITE_TIMEOUT_MS,
        })
        const afterBind = bind({ readState, isConnected, activeSpace, server })
        if (!sameBind(b, afterBind) || !result?.status || result.status >= 500) return fail('uncertain')
        if (result.status !== 200) return refusal(result)
        const saved = parseComputer(result.body?.computer, afterBind, true)
        if (saved === null || saved.id !== req.id || saved.access !== nextAccess) return fail('uncertain')
        changed()
        return {
          ok: true, accepted: true, kind: 'computer',
          computer: { id: saved.id, name: saved.name, access: saved.access, access_members: saved.access_members ?? [] },
        }
      }

      // Team policy: who may create their own computer.
      const [policyRes, membersRes] = await Promise.all([readPolicy(b), readMembers(b)])
      const cur = bind({ readState, isConnected, activeSpace, server })
      if (!sameBind(b, cur)) return fail('stale')
      if (!cur.admin) return fail('forbidden')
      if (!policyRes.ok) return policyRes
      if (!membersRes.ok) return membersRes
      const current = policyRes.policy
      const active = new Set(membersRes.members.map(m => m.user_id))
      const nextWho = req.who_creates !== undefined ? req.who_creates : current.who_creates
      let nextCreators
      if (req.creatorsProvided) {
        if (req.creators.some(id => !active.has(id))) return fail('not_a_member')
        nextCreators = req.creators
      } else {
        nextCreators = current.creators
      }
      const before = { who_creates: current.who_creates, creators: current.creators }
      const after = { who_creates: nextWho, creators: nextCreators }
      const patch = {}
      if (req.who_creates !== undefined) patch.who_creates = nextWho
      if (req.creatorsProvided) patch.creators = nextCreators
      const fingerprint = JSON.stringify([
        'team-policy', after, current.who_creates, current.creators, [...active].sort(),
      ])
      if (req.confirm && preview.fingerprint !== fingerprint) return fail('stale')
      if (!req.confirm) return mint(b, req, fingerprint, { before, after })

      sent = true
      const result = await apiCall(`/v1/workspaces/${enc(b.space)}/computers/policy`, {
        method: 'PUT', body: patch, token: b.token, base: b.base, timeoutMs: WRITE_TIMEOUT_MS,
      })
      const afterBind = bind({ readState, isConnected, activeSpace, server })
      if (!sameBind(b, afterBind) || !result?.status || result.status >= 500) return fail('uncertain')
      if (result.status !== 200) return refusal(result)
      const saved = parsePolicy(result.body)
      if (saved === null) return fail('uncertain')
      changed()
      return { ok: true, accepted: true, kind: 'policy', policy: saved }
    } catch {
      return fail(sent ? 'uncertain' : 'unavailable')
    } finally {
      busy.delete(key)
    }
  }

  function mint(b, req, fingerprint, view) {
    const ticket = randomUUID()
    if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value)
    pending.set(ticket, {
      token: b.token, base: b.base, space: b.space, userId: b.userId,
      kind: req.kind, id: req.kind === 'computer' ? req.id : null,
      fingerprint, until: clock() + TICKET_TTL_MS,
    })
    return {
      ok: true, ticket, kind: req.kind, workspace_id: b.space, expiresIn: TICKET_TTL_MS,
      ...(view.name !== undefined ? { name: view.name } : {}),
      before: view.before, after: view.after,
    }
  }

  return { get, set }
}
