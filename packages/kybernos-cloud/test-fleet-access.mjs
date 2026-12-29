import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createFleetAccess, TICKET_TTL_MS } from './fleet-access.mjs'

const uid = () => randomUUID()
const enc = encodeURIComponent

/* The simulated server follows the contracts read in kybernos-server:
   GET    /v1/workspaces/{ws}/members
   GET    /v1/workspaces/{ws}/computers                -> { computers, policy, standing }
   GET    /v1/workspaces/{ws}/computers/{id}           -> { computer }
   PATCH  /v1/workspaces/{ws}/computers/{id}           -> { computer }
   PUT    /v1/workspaces/{ws}/computers/policy         -> policy View directly */
function setup(opts = {}) {
  const space = opts.space || uid(), personal = opts.personal || uid(), me = uid()
  const role = opts.role || 'admin'
  const ids = {
    owner: role === 'owner' ? me : uid(),
    admin: role === 'admin' ? me : uid(),
    alice: role === 'member' ? me : uid(),
    bob: uid(),
    gone: uid(),
  }
  const members = [
    { user_id: ids.owner, role: 'owner', status: 'active', name: 'Owner', email: 'owner@example.test' },
    { user_id: ids.admin, role: 'admin', status: 'active', name: 'Admin', email: 'admin@example.test' },
    { user_id: ids.alice, role: 'member', status: 'active', name: 'Alice', email: 'alice@example.test' },
    { user_id: ids.bob, role: 'member', status: 'active', name: 'Bob', email: 'bob@example.test' },
    { user_id: ids.gone, role: 'member', status: 'removed', name: 'Gone', email: 'gone@example.test' },
  ]
  const row = {
    id: opts.computerId || uid(), workspace_id: space, owner_user_id: opts.ownerUserId || (role === 'member' ? me : ids.owner),
    kind: 'cloud', name: 'Home', mode: 'sleep', state: 'running', network: { mode: 'closed', allow: [] },
    access: 'admins', access_members: [], ...(opts.row || {}),
  }
  const policy = {
    enabled: true, who_creates: 'admins', creators: [], member_limits: null, rotate_days: null, approval_ttl_hours: 24,
    ...(opts.policy || {}),
  }
  const state = {
    token: 'fixture-token', user: { id: me }, active_workspace_id: space,
    workspaces: [
      { id: space, name: 'Team', role, personal: false },
      { id: personal, name: 'My workspace', role: 'owner', personal: true },
    ],
  }
  const env = {
    space, personal, me, role, ids, members, row, policy, state, active: space, base: 'https://fixture.test',
    now: 1_000_000, calls: [], changedCount: 0, onCall: null,
  }
  const canManage = () => role === 'owner' || role === 'admin' || env.row.owner_user_id === env.me
  const visible = () => role === 'owner' || role === 'admin' || env.row.owner_user_id === env.me ||
    env.row.access === 'all' || (env.row.access === 'some' && env.row.access_members.includes(env.me))
  const view = () => {
    const out = { ...env.row }
    if (Array.isArray(env.row.access_members)) out.access_members = [...env.row.access_members]
    if (!canManage()) delete out.access_members
    return out
  }
  const refuse = (status, error) => ({ status, body: { error } })
  env.apiCall = async (path, options = {}) => {
    const method = options.method || 'GET'
    env.calls.push({ path, method, body: options.body === undefined ? undefined : structuredClone(options.body), options })
    if (env.onCall) {
      const override = await env.onCall(path, options, method)
      if (override !== undefined) return override
    }
    const ws = `/v1/workspaces/${enc(env.space)}`
    if (path === `${ws}/members` && method === 'GET') return { status: 200, body: { members: env.members } }
    if (path === `${ws}/computers` && method === 'GET') {
      const computers = visible() ? [view()] : []
      return { status: 200, body: { computers, policy: { ...env.policy }, standing: { can_create: true, reason: null } } }
    }
    if (path === `${ws}/computers/${env.row.id}` && method === 'GET') {
      if (!visible()) return refuse(404, 'not_found')
      return { status: 200, body: { computer: view() } }
    }
    if (path === `${ws}/computers/${env.row.id}` && method === 'PATCH') {
      const body = options.body || {}
      if (Object.keys(body).some(k => !['access', 'access_members'].includes(k))) return refuse(400, 'invalid_request')
      if (body.access !== undefined && !['me', 'some', 'admins', 'all'].includes(body.access)) return refuse(400, 'invalid_request')
      if (body.access !== undefined && body.access !== 'some' && body.access_members !== undefined) return refuse(400, 'invalid_members')
      const nextAccess = body.access !== undefined ? body.access : env.row.access
      if (body.access_members !== undefined) {
        if (!Array.isArray(body.access_members) || body.access_members.length === 0) return refuse(400, 'invalid_members')
        const others = [...new Set(body.access_members)].filter(id => id !== env.row.owner_user_id)
        if (others.length === 0) return refuse(400, 'invalid_members')
        const active = new Set(env.members.filter(m => m.status === 'active').map(m => m.user_id))
        if (others.some(id => !active.has(id))) return refuse(400, 'not_a_member')
        if (nextAccess !== 'some') return refuse(400, 'invalid_members')
        env.row.access_members = others
      } else if (nextAccess === 'some' && env.row.access !== 'some') return refuse(400, 'invalid_members')
      else if (nextAccess !== 'some') env.row.access_members = []
      env.row.access = nextAccess
      return { status: 200, body: { computer: { ...env.row, access_members: [...env.row.access_members] } } }
    }
    if (path === `${ws}/computers/policy` && method === 'PUT') {
      const body = options.body || {}
      const nextWho = body.who_creates !== undefined ? body.who_creates : env.policy.who_creates
      if (!['admins', 'any', 'chosen'].includes(nextWho)) return refuse(400, 'invalid_request')
      let nextCreators = env.policy.creators
      if (body.creators !== undefined) {
        if (!Array.isArray(body.creators)) return refuse(400, 'invalid_request')
        if (body.creators.length > 500) return refuse(400, 'too_many_members')
        if (body.creators.some(id => typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))) return refuse(400, 'not_a_member')
        const active = new Set(env.members.filter(m => m.status === 'active').map(m => m.user_id))
        if (body.creators.some(id => !active.has(id))) return refuse(400, 'not_a_member')
        nextCreators = [...new Set(body.creators)]
      }
      env.policy = { ...env.policy, who_creates: nextWho, creators: nextCreators }
      return { status: 200, body: { ...env.policy } }
    }
    return refuse(404, 'not_found')
  }
  env.access = createFleetAccess({
    readState: () => env.state,
    isConnected: s => Boolean(s?.token),
    activeSpace: () => env.active,
    apiCall: env.apiCall,
    server: () => env.base,
    changed: () => { env.changedCount += 1 },
    clock: () => env.now,
  })
  env.get = id => env.access.get(id)
  env.preview = body => env.access.set({ ...body, confirm: false })
  env.apply = (body, ticket) => env.access.set({ ...body, confirm: true, ticket })
  env.writes = () => env.calls.filter(c => c.method !== 'GET')
  return env
}

test('get() reads only the active team workspace: active members (no e-mails) and the who-creates policy', async () => {
  const e = setup({ policy: { who_creates: 'chosen', creators: [uid()] } })
  const out = await e.get()
  assert.equal(out.ok, true)
  assert.equal(out.workspace_id, e.space)
  assert.equal(out.can_manage_policy, true)
  assert.deepEqual(out.policy, { who_creates: 'chosen', creators: e.policy.creators })
  assert.deepEqual(out.members.map(m => m.user_id), [e.ids.owner, e.ids.admin, e.ids.alice, e.ids.bob])
  assert.equal(out.members.find(m => m.user_id === e.ids.gone), undefined, 'removed members are not available')
  assert.equal(JSON.stringify(out).includes('@example.test'), false, 'e-mail addresses are not kept')
  assert.deepEqual(e.calls.map(c => c.path).sort(), [
    `/v1/workspaces/${enc(e.space)}/computers`, `/v1/workspaces/${enc(e.space)}/members`,
  ])
  assert.equal(e.writes().length, 0)

  // Personal workspaces and unknown/missing state never fall back to a personal list or another workspace.
  for (const mutate of [
    env => { env.active = env.personal },
    env => { env.state.workspaces[0].personal = true },
    env => { delete env.state.workspaces[0].personal },
    env => { env.state.workspaces[0].role = 'intruder' },
    env => { env.state.workspaces = [env.state.workspaces[1]] },
    env => { env.active = 'not-a-uuid' },
    env => { env.state.user = null },
  ]) {
    const x = setup()
    mutate(x)
    const before = x.calls.length
    assert.equal((await x.get()).error, 'forbidden')
    assert.equal(x.calls.length, before, 'no request is sent for a non-team or malformed scope')
  }
  const off = setup()
  off.state.token = ''
  assert.equal((await off.get()).error, 'not_connected')
  assert.equal(off.calls.length, 0)
  const bad = setup()
  assert.equal((await bad.get('not-a-uuid')).error, 'invalid_request')
  assert.equal(bad.calls.length, 0)
})

test('get(id) returns one machine with its access only to those allowed, and never invents missing access_members', async () => {
  const e = setup({ row: { access: 'some', access_members: [] } })
  e.row.access_members = [e.ids.alice]
  const admin = await e.get(e.row.id)
  assert.equal(admin.ok, true)
  assert.equal(admin.computer.id, e.row.id)
  assert.equal(admin.computer.access, 'some')
  assert.deepEqual(admin.computer.access_members, [e.ids.alice])
  assert.equal(admin.computer.can_manage, true)
  assert.deepEqual(e.calls.map(c => c.path).sort(), [
    `/v1/workspaces/${enc(e.space)}/computers`,
    `/v1/workspaces/${enc(e.space)}/computers/${e.row.id}`,
    `/v1/workspaces/${enc(e.space)}/members`,
  ])
  assert.ok(e.calls.every(c => c.options.token === 'fixture-token' && c.options.base === e.base))

  // A plain member sees a computer opened to everyone (`all`), cannot manage it, and receives no list field.
  const m = setup({ role: 'member', row: { access: 'all' }, ownerUserId: null })
  m.row.owner_user_id = m.ids.owner
  const seen = await m.get(m.row.id)
  assert.equal(seen.ok, true)
  assert.equal(seen.can_manage_policy, false)
  assert.equal(seen.computer.can_manage, false)
  assert.equal('access_members' in seen.computer, false, 'omitted by the server stays omitted')
  assert.equal(m.writes().length, 0)

  // A manager view without the member list is not treated as an empty list.
  const broken = setup()
  delete broken.row.access_members
  broken.onCall = async (path, options, method) => {
    if (method === 'GET' && path.endsWith(`/computers/${broken.row.id}`)) return { status: 200, body: { computer: { ...broken.row } } }
    return undefined
  }
  assert.equal((await broken.get(broken.row.id)).error, 'unavailable')

  const missing = setup()
  assert.equal((await missing.get(uid())).error, 'forbidden')
})

test('machine access preview and apply: exact PATCH body, owner excluded from `some`, no other setting sent', async () => {
  const e = setup()
  const body = { id: e.row.id, access: 'some', access_members: [e.row.owner_user_id, e.ids.alice, e.ids.alice, e.ids.bob] }
  const preview = await e.preview(body)
  assert.equal(preview.ok, true)
  assert.equal(preview.kind, 'computer')
  assert.equal(preview.workspace_id, e.space)
  assert.equal(preview.expiresIn, TICKET_TTL_MS)
  assert.equal(preview.name, 'Home')
  assert.deepEqual(preview.before, { access: 'admins', access_members: [] })
  assert.deepEqual(preview.after, { access: 'some', access_members: [e.ids.alice, e.ids.bob] })
  assert.equal(e.writes().length, 0, 'a preview never writes')

  const done = await e.apply(body, preview.ticket)
  assert.deepEqual(done, {
    ok: true, accepted: true, kind: 'computer',
    computer: { id: e.row.id, name: 'Home', access: 'some', access_members: [e.ids.alice, e.ids.bob] },
  })
  assert.equal(e.changedCount, 1)
  assert.equal(e.writes().length, 1)
  const write = e.writes()[0]
  assert.equal(write.method, 'PATCH')
  assert.equal(write.path, `/v1/workspaces/${enc(e.space)}/computers/${e.row.id}`)
  assert.deepEqual(write.body, { access: 'some', access_members: [e.ids.alice, e.ids.bob] }, 'only access and its member list')
  assert.equal(write.options.token, 'fixture-token')
  assert.equal(write.options.base, e.base)
  assert.equal(JSON.stringify(write.body).includes('name'), false)
  assert.equal(JSON.stringify(write.body).includes('network'), false)
  assert.equal(e.row.access, 'some')
  assert.deepEqual(e.row.access_members, [e.ids.alice, e.ids.bob])

  // Replaying the consumed ticket changes nothing.
  assert.equal((await e.apply(body, preview.ticket)).error, 'stale')
  assert.equal(e.writes().length, 1)
})

test('machine access: me, admins and all clear the list; updating members while staying `some` keeps the list current', async () => {
  for (const access of ['me', 'admins', 'all']) {
    const e = setup({ row: { access: 'some' } })
    e.row.access_members = [e.ids.alice]
    const preview = await e.preview({ id: e.row.id, access })
    assert.equal(preview.ok, true)
    assert.deepEqual(preview.after, { access, access_members: [] })
    const done = await e.apply({ id: e.row.id, access }, preview.ticket)
    assert.equal(done.ok, true)
    assert.deepEqual(e.writes()[0].body, { access }, 'no access_members field when the access is not `some`')
    assert.equal(e.row.access, access)
    assert.deepEqual(e.row.access_members, [])
  }

  // Current access is `some`, switching to `some` or omitting access keeps the current list and can replace it.
  const e = setup({ row: { access: 'some' } })
  e.row.access_members = [e.ids.alice]
  const keep = await e.preview({ id: e.row.id, access: 'some' })
  assert.equal(keep.ok, true)
  assert.deepEqual(keep.after.access_members, [e.ids.alice])
  assert.equal((await e.apply({ id: e.row.id, access: 'some' }, keep.ticket)).ok, true)
  assert.deepEqual(e.writes()[0].body, { access: 'some', access_members: [e.ids.alice] })

  const replace = await e.preview({ id: e.row.id, access_members: [e.ids.bob] })
  assert.equal(replace.ok, true)
  assert.deepEqual(replace.after, { access: 'some', access_members: [e.ids.bob] })
  const applied = await e.apply({ id: e.row.id, access_members: [e.ids.bob] }, replace.ticket)
  assert.equal(applied.ok, true)
  assert.deepEqual(e.writes()[1].body, { access: 'some', access_members: [e.ids.bob] })
})

test('machine access validation fails closed: bad ids, bad lists, non-members, wrong access and non-managers', async () => {
  const e = setup()
  const cases = [
    [{ id: 'nope', access: 'all' }, 'invalid_request'],
    [{ id: e.row.id }, 'invalid_request'],
    [{ id: e.row.id, access: 'everyone' }, 'invalid_request'],
    [{ id: e.row.id, access: 'all', access_members: [e.ids.alice] }, 'invalid_members'],
    [{ id: e.row.id, access: 'some', access_members: [] }, 'invalid_members'],
    [{ id: e.row.id, access: 'some', access_members: 'alice' }, 'invalid_members'],
    [{ id: e.row.id, access: 'some', access_members: ['bad'] }, 'invalid_members'],
    [{ id: e.row.id, access: 'some', access_members: [e.row.owner_user_id] }, 'invalid_members'],
    [{ id: e.row.id, access: 'some', access_members: [e.ids.gone] }, 'not_a_member'],
    [{ id: e.row.id, access: 'some', access_members: Array.from({ length: 101 }, () => uid()) }, 'invalid_members'],
    [{ id: e.row.id, access: 'all', name: 'Other', mode: 'always' }, 'invalid_request'],
    [{ id: e.row.id, access: 'all', mode: 'always' }, 'invalid_request'],
    [{ id: e.row.id, access: 'all', workspace_id: uid() }, 'invalid_request'],
  ]
  for (const [body, want] of cases) {
    const before = e.writes().length
    const out = await e.preview(body)
    assert.equal(out.error, want, JSON.stringify(body).slice(0, 120))
    assert.equal(e.writes().length, before)
  }
  // Changing to `some` without a list from another access is refused.
  assert.equal((await e.preview({ id: e.row.id, access: 'some' })).error, 'invalid_members')
  // A member cannot manage somebody else's machine; an admin or the owner can.
  const member = setup({ role: 'member', row: { access: 'all' }, ownerUserId: null })
  member.row.owner_user_id = member.ids.owner
  assert.equal((await member.preview({ id: member.row.id, access: 'me' })).error, 'forbidden')
  assert.equal(member.writes().length, 0)
  const own = setup({ role: 'member' })
  const ownPreview = await own.preview({ id: own.row.id, access: 'me' })
  assert.equal(ownPreview.ok, true)
  assert.equal((await own.apply({ id: own.row.id, access: 'me' }, ownPreview.ticket)).ok, true)
  const admin = setup({ role: 'admin' })
  const other = await admin.preview({ id: admin.row.id, access: 'me' })
  assert.equal(other.ok, true, 'an admin may manage a computer owned by another member')
})

test('team who-creates policy: preview and apply send only who_creates/creators; response is the policy object itself', async () => {
  const e = setup({ role: 'owner' })
  const body = { policy: { who_creates: 'chosen', creators: [e.ids.alice, e.ids.alice, e.ids.bob] } }
  const preview = await e.preview(body)
  assert.equal(preview.ok, true)
  assert.equal(preview.kind, 'policy')
  assert.deepEqual(preview.before, { who_creates: 'admins', creators: [] })
  assert.deepEqual(preview.after, { who_creates: 'chosen', creators: [e.ids.alice, e.ids.bob] })
  assert.equal(e.writes().length, 0)
  const done = await e.apply(body, preview.ticket)
  assert.deepEqual(done, { ok: true, accepted: true, kind: 'policy', policy: { who_creates: 'chosen', creators: [e.ids.alice, e.ids.bob] } })
  assert.equal(e.changedCount, 1)
  const write = e.writes()[0]
  assert.equal(write.method, 'PUT')
  assert.equal(write.path, `/v1/workspaces/${enc(e.space)}/computers/policy`)
  assert.deepEqual(write.body, { who_creates: 'chosen', creators: [e.ids.alice, e.ids.bob] })
  assert.deepEqual(Object.keys(write.body).sort(), ['creators', 'who_creates'])
  assert.equal('enabled' in write.body, false)
  assert.equal('member_limits' in write.body, false)
  assert.equal('rotate_days' in write.body, false)
  assert.equal('approval_ttl_hours' in write.body, false)
  assert.equal(e.policy.enabled, true)
  assert.equal(e.policy.approval_ttl_hours, 24)

  // Top-level form and a partial update (`creators` only) are accepted; the current who_creates is kept.
  const top = setup()
  const p2 = await top.preview({ who_creates: 'any' })
  assert.equal(p2.ok, true)
  assert.deepEqual(p2.after, { who_creates: 'any', creators: [] })
  assert.deepEqual((await top.apply({ who_creates: 'any' }, p2.ticket)).policy, { who_creates: 'any', creators: [] })
  assert.deepEqual(top.writes()[0].body, { who_creates: 'any' })
  const p3 = await top.preview({ creators: [top.ids.bob] })
  assert.equal(p3.ok, true)
  assert.deepEqual(p3.after, { who_creates: 'any', creators: [top.ids.bob] })
  await top.apply({ creators: [top.ids.bob] }, p3.ticket)
  assert.deepEqual(top.writes()[1].body, { creators: [top.ids.bob] })

  // Members who are not administrators cannot read/write this policy through set; invalid shapes never reach the server.
  const m = setup({ role: 'member' })
  assert.equal((await m.preview({ who_creates: 'any' })).error, 'forbidden')
  assert.equal(m.calls.length, 0)
  const invalid = [
    [{}, 'invalid_request'],
    [{ policy: {} }, 'invalid_request'],
    [{ policy: { who_creates: 'any', enabled: false } }, 'invalid_request'],
    [{ who_creates: 'any', workspace_id: e.space }, 'invalid_request'],
    [{ policy: { who_creates: 'any' }, who_creates: 'any' }, 'invalid_request'],
    [{ id: e.row.id, policy: { who_creates: 'any' } }, 'invalid_request'],
    [{ who_creates: 'everyone' }, 'invalid_request'],
    [{ creators: 'alice' }, 'invalid_request'],
    [{ creators: ['bad'] }, 'not_a_member'],
    [{ creators: [uid()] }, 'not_a_member'],
    [{ creators: [e.ids.gone] }, 'not_a_member'],
    [{ creators: Array.from({ length: 501 }, () => uid()) }, 'too_many_members'],
    [{ enabled: false }, 'invalid_request'],
    [{ member_limits: null }, 'invalid_request'],
    [{ rotate_days: 30 }, 'invalid_request'],
    [{ approval_ttl_hours: 4 }, 'invalid_request'],
    [{ policy: { who_creates: 'any' }, confirm: false, ticket: 'x'.repeat(101) }, 'invalid_request'],
  ]
  const writesBeforeInvalid = e.writes().length
  for (const [body, want] of invalid) assert.equal((await e.preview(body)).error, want, JSON.stringify(body).slice(0, 120))
  assert.equal(e.writes().length, writesBeforeInvalid, 'none of the refused policy shapes writes anything')
  // Confirm is mandatory and must be a boolean.
  assert.equal((await e.access.set({ who_creates: 'any' })).error, 'invalid_request')
})

test('a ticket is short-lived, single-use, bound to the active workspace/account/base and never written twice', async () => {
  const e = setup()
  const body = { id: e.row.id, access: 'me' }
  const preview = await e.preview(body)
  e.now += TICKET_TTL_MS + 1
  assert.equal((await e.apply(body, preview.ticket)).error, 'stale')
  assert.equal(e.writes().length, 0, 'an expired ticket does not write')

  const f = setup()
  const fbody = { id: f.row.id, access: 'me' }
  const p = await f.preview(fbody)
  const [a, b] = await Promise.all([f.apply(fbody, p.ticket), f.apply(fbody, p.ticket)])
  assert.equal([a, b].filter(r => r.accepted).length, 1)
  assert.equal(f.writes().length, 1)
  assert.equal([a, b].map(r => r.error).filter(Boolean).every(code => code === 'busy' || code === 'stale'), true)
  assert.equal((await f.apply(fbody, p.ticket)).error, 'stale')

  // Unknown, malformed and missing tickets never write.
  for (const ticket of ['', 'not-a-ticket', undefined]) {
    const x = setup()
    const out = await x.access.set({ id: x.row.id, access: 'me', confirm: true, ticket })
    assert.equal(out.error, ticket === '' ? 'invalid_request' : 'stale')
    assert.equal(x.writes().length, 0)
  }

  // Token, workspace or base changes between preview and confirm make the ticket stale.
  for (const mutate of [
    env => { env.state.token = 'another-token' },
    env => { env.active = env.personal },
    env => { env.base = 'https://other.test' },
    env => { env.state.user = { id: uid() } },
  ]) {
    const x = setup()
    const xbody = { id: x.row.id, access: 'me' }
    const pv = await x.preview(xbody)
    mutate(x)
    assert.equal((await x.apply(xbody, pv.ticket)).ok, false)
    assert.equal(x.writes().length, 0)
  }

  // A ticket for one machine does not apply to another; a policy ticket does not apply to a machine.
  const x = setup()
  const xbody = { id: x.row.id, access: 'me' }
  const pv = await x.preview(xbody)
  const otherId = uid()
  assert.equal((await x.apply({ id: otherId, access: 'me' }, pv.ticket)).error, 'stale')
  assert.equal((await x.apply({ who_creates: 'any' }, pv.ticket)).error, 'stale')
  assert.equal(x.writes().length, 0)
  const py = await x.preview({ who_creates: 'any' })
  assert.equal((await x.apply({ id: x.row.id, access: 'me' }, py.ticket)).error, 'stale')
  assert.equal(x.writes().length, 0)

  // At most 64 tickets are kept; the oldest is forgotten.
  const many = setup()
  const first = await many.preview({ id: many.row.id, access: 'me' })
  const tickets = [first.ticket]
  for (let i = 0; i < 64; i++) tickets.push((await many.preview({ id: many.row.id, access: 'me' })).ticket)
  assert.equal((await many.apply({ id: many.row.id, access: 'me' }, first.ticket)).error, 'stale')
  assert.equal((await many.apply({ id: many.row.id, access: 'me' }, tickets[tickets.length - 1])).ok, true)
  assert.equal(many.writes().length, 1)
})

test('recheck state before writes: changed machine access, owner, policy or member list makes the confirmation stale', async () => {
  const machineMutations = [
    env => { env.row.access = 'all' },
    env => { env.row.access_members = [env.ids.alice] },
    env => { env.row.owner_user_id = env.ids.bob },
    env => { env.members.find(m => m.user_id === env.ids.bob).status = 'removed' },
    env => { env.members.splice(2, 1) },
  ]
  for (const mutate of machineMutations) {
    const e = setup()
    const body = { id: e.row.id, access: 'me' }
    const pv = await e.preview(body)
    mutate(e)
    const out = await e.apply(body, pv.ticket)
    assert.equal(out.ok, false)
    assert.equal(e.writes().length, 0)
  }
  const policyMutations = [
    env => { env.policy.who_creates = 'any' },
    env => { env.policy.creators = [env.ids.bob] },
    env => { env.members.find(m => m.user_id === env.ids.bob).status = 'removed' },
  ]
  for (const mutate of policyMutations) {
    const e = setup()
    const body = { policy: { who_creates: 'chosen', creators: [e.ids.alice] } }
    const pv = await e.preview(body)
    mutate(e)
    assert.equal((await e.apply(body, pv.ticket)).ok, false)
    assert.equal(e.writes().length, 0)
  }
  // State can change during the fresh read itself: fail stale, never write into another workspace.
  const e = setup()
  const pv = await e.preview({ id: e.row.id, access: 'me' })
  e.onCall = async (path, options, method) => {
    if (method === 'GET' && path.endsWith(`/computers/${e.row.id}`)) e.active = e.personal
    return undefined
  }
  assert.equal((await e.apply({ id: e.row.id, access: 'me' }, pv.ticket)).error, 'stale')
  assert.equal(e.writes().length, 0)

  // A role downgrade between preview and apply is re-checked before the write.
  const m = setup()
  m.row.owner_user_id = m.ids.owner
  const pm = await m.preview({ id: m.row.id, access: 'me' })
  m.state.workspaces[0].role = 'member'
  assert.equal((await m.apply({ id: m.row.id, access: 'me' }, pm.ticket)).error, 'forbidden')
  assert.equal(m.writes().length, 0)
  const p = setup({ role: 'owner' })
  const pp = await p.preview({ who_creates: 'any' })
  p.state.workspaces[0].role = 'member'
  assert.equal((await p.apply({ who_creates: 'any' }, pp.ticket)).error, 'forbidden')
  assert.equal(p.writes().length, 0)
})

test('server refusals, malformed reads and unknown write outcomes fail closed without fallback', async () => {
  // Server validation refusals keep their closed code.
  for (const [status, code, want] of [
    [400, 'invalid_members', 'invalid_members'],
    [400, 'not_a_member', 'not_a_member'],
    [400, 'too_many_members', 'too_many_members'],
    [403, 'forbidden', 'forbidden'],
    [404, 'not_found', 'forbidden'],
    [429, 'rate_limited', 'rate_limited'],
    [400, 'something_else', 'refused'],
  ]) {
    const e = setup()
    const body = { id: e.row.id, access: 'me' }
    const pv = await e.preview(body)
    e.onCall = async (path, options, method) => method === 'PATCH' ? { status, body: { error: code } } : undefined
    assert.equal((await e.apply(body, pv.ticket)).error, want)
    assert.equal(e.changedCount, 0)
  }
  // Unknown outcome: 0, 5xx or a malformed success body -> uncertain, no retry and no success claim.
  for (const reply of [
    { status: 0, body: null },
    { status: 503, body: { error: 'unavailable' } },
    { status: 200, body: { computer: { id: 'wrong' } } },
    { status: 200, body: null },
  ]) {
    const e = setup()
    const body = { id: e.row.id, access: 'me' }
    const pv = await e.preview(body)
    e.onCall = async (path, options, method) => method === 'PATCH' ? reply : undefined
    const out = await e.apply(body, pv.ticket)
    assert.equal(out.error, 'uncertain')
    assert.equal(e.changedCount, 0)
    assert.equal((await e.apply(body, pv.ticket)).error, 'stale', 'the ticket was consumed and is never retried')
  }
  // Malformed / failed reads never become empty lists or default settings.
  for (const [hook, want] of [
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/members') ? { status: 200, body: { members: 'nope' } } : undefined }, 'unavailable'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/computers') ? { status: 200, body: { computers: [], policy: { who_creates: 'admins' } } } : undefined }, 'unavailable'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/members') ? { status: 403, body: { error: 'x' } } : undefined }, 'forbidden'],
    [env => { env.onCall = async () => { throw new Error('network down') } }, 'unavailable'],
  ]) {
    const e = setup()
    hook(e)
    const out = await e.access.get()
    assert.equal(out.ok, false)
    assert.equal(out.error, want)
  }
  const refusedGet = setup()
  refusedGet.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/members') ? { status: 429, body: { error: 'rate_limited' } } : undefined
  assert.equal((await refusedGet.get()).error, 'rate_limited')
  // A failed read during a confirmed attempt consumes the ticket and never writes.
  const failure = setup()
  const pv = await failure.preview({ id: failure.row.id, access: 'me' })
  failure.onCall = async (p, o, m) => m === 'GET' ? { status: 500, body: { error: 'boom' } } : undefined
  assert.equal((await failure.apply({ id: failure.row.id, access: 'me' }, pv.ticket)).ok, false)
  assert.equal(failure.writes().length, 0)
  assert.equal(failure.changedCount, 0)
})

test('policy ticket covers only who-creates; machine ticket never reaches another machine, and get requires a team role', async () => {
  // Preview + confirm end-to-end keeps the preview values in the answer.
  const e = setup()
  const p = await e.preview({ policy: { who_creates: 'chosen', creators: [e.ids.alice] } })
  assert.deepEqual(p.before, { who_creates: 'admins', creators: [] })
  assert.deepEqual(p.after, { who_creates: 'chosen', creators: [e.ids.alice] })
  const out = await e.apply({ policy: { who_creates: 'chosen', creators: [e.ids.alice] } }, p.ticket)
  assert.equal(out.accepted, true)
  assert.equal(e.changedCount, 1)
  assert.equal(e.calls.filter(c => c.method === 'PUT').length, 1)
  assert.ok(e.calls.every(c => c.options.base === e.base && c.options.token === 'fixture-token'))

  // Confirm body differing from the preview body is stale, even when both are individually valid.
  const x = setup()
  const pv = await x.preview({ who_creates: 'chosen', creators: [x.ids.alice] })
  assert.equal((await x.apply({ who_creates: 'chosen', creators: [x.ids.bob] }, pv.ticket)).error, 'stale')
  assert.equal((await x.apply({ who_creates: 'any' }, pv.ticket)).error, 'stale')
  assert.equal(x.writes().length, 0)

  // No access/policy at all is refused before calling anything.
  const y = setup()
  assert.equal((await y.access.set({ confirm: false })).error, 'invalid_request')
  assert.equal((await y.access.set({ confirm: true, ticket: 'x' })).error, 'invalid_request')
  assert.equal(y.calls.length, 0)
})
