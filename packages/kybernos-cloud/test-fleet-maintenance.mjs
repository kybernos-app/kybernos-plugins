// Maintenance helper tests (fleet-maintenance.mjs) against a fake server.   node packages/kybernos-cloud/test-fleet-maintenance.mjs
import assert from 'node:assert/strict'
import { createFleetMaintenance, MAINTENANCE_ERRORS } from './fleet-maintenance.mjs'

const WS = '11111111-1111-4111-8111-111111111111'
const OTHER_WS = '22222222-2222-4222-8222-222222222222'
const USER = '33333333-3333-4333-8333-333333333333'
const OTHER = '44444444-4444-4444-8444-444444444444'
const ID = '55555555-5555-4555-8555-555555555555'
const OTHER_ID = '66666666-6666-4666-8666-666666666666'
const BASE = 'https://fixture.test'
const BACKUP = 'night-20261229030000'
const BEFORE = 'before-20261228120000'
const known = new Set(MAINTENANCE_ERRORS)

const machineOf = (over = {}) => ({
  id: ID, workspace_id: WS, owner_user_id: USER, name: 'Work', kind: 'cloud', state: 'running',
  desired: 'running', paused_reason: null, mode: 'sleep', shape: '1x2g', disk_gb: 10, region: 'cdg',
  resizing: false, repair: null, manual_control: true, backup_at: '2026-12-29T03:00:00.000Z', ...over,
})
const updateOf = (over = {}) => ({
  supported: true, available: true, updating: false, target: 'dev-a11c202e', version: 'v0.1.4',
  latest_version: 'v0.1.5', previous: { version: 'v0.1.3', until: '2027-01-28T00:00:00.000Z' },
  checking: false, rolled_back: null, notes: { version: 'v0.1.5', lines: ['Faster'], url: 'https://releases.test/v0.1.5' }, ...over,
})
const backupsOf = (over = {}) => ({
  kept: true,
  backups: [{ id: BACKUP, at: '2026-12-29T03:00:00.000Z', kind: 'night' }, { id: BEFORE, at: '2026-12-28T12:00:00.000Z', kind: 'before' }],
  ...over,
})

function makeFake(opts = {}) {
  const fake = {
    now: 1_000_000,
    base: BASE,
    changed: 0,
    calls: [],
    writes: [],
    machine: machineOf(opts.machine),
    update: updateOf(opts.update),
    backups: backupsOf(opts.backups),
    readStatus: { detail: 200, update: 200, backups: 200 },
    readBody: {},
    writeStatus: 202,
    writeBody: null,
    onWrite: null,
  }
  fake.state = { token: 'fixture-token', user: { id: opts.account ?? USER }, workspaces: [{ id: WS, role: opts.role ?? 'owner' }], active_workspace_id: WS, ...(opts.state ?? {}) }
  fake.provision = createFleetMaintenance({
    readState: () => fake.state,
    isConnected: s => s !== null && typeof s === 'object' && typeof s.token === 'string' && s.token !== '',
    activeSpace: s => s.active_workspace_id,
    server: () => fake.base,
    clock: () => fake.now,
    changed: () => { fake.changed += 1 },
    apiCall: async (path, options = {}) => {
      fake.calls.push({ method: options.method, path, body: options.body, token: options.token, base: options.base, timeoutMs: options.timeoutMs })
      if (options.token !== fake.state.token) return { status: 401, body: { error: 'unauthorized' } }
      const prefix = `/v1/workspaces/${fake.state.active_workspace_id}/computers/${ID}`
      if (options.method === 'GET') {
        const kind = path === prefix ? 'detail' : path === prefix + '/update' ? 'update' : path === prefix + '/backups' ? 'backups' : null
        if (kind === null) return { status: 404, body: { error: 'not_found' } }
        const status = fake.readStatus[kind]
        if (status !== 200) return { status, body: fake.readBody[kind] ?? { error: 'raw_words' } }
        if (fake.readBody[kind] !== undefined) return { status: 200, body: fake.readBody[kind] }
        if (fake.onRead) fake.onRead(kind, fake)
        return { status: 200, body: kind === 'detail' ? { computer: fake.machine } : kind === 'update' ? { update: fake.update } : fake.backups }
      }
      if (options.method === 'POST') {
        const action = path === prefix + '/update' ? 'update' : path === prefix + '/rollback' ? 'rollback' : path === prefix + '/backups/restore' ? 'restore' : null
        if (action === null) return { status: 404, body: { error: 'not_found' } }
        fake.writes.push({ action, path, body: options.body, token: options.token, base: options.base })
        if (fake.onWrite) return fake.onWrite(action, options, fake)
        if (fake.writeStatus !== 202) return { status: fake.writeStatus, body: fake.writeBody ?? { error: 'raw_words' } }
        if (fake.writeBody !== null) return { status: 202, body: fake.writeBody }
        return { status: 202, body: action === 'restore' ? { ok: true } : { started: true } }
      }
      return { status: 404, body: { error: 'not_found' } }
    },
  })
  return fake
}

const ok = (res, label = '') => assert.equal(res.ok, true, `${label}: ${JSON.stringify(res)}`)
const err = (res, code, label = '') => {
  assert.equal(res.ok, false, `${label}: expected error, got ${JSON.stringify(res)}`)
  assert.equal(res.error, code, label)
  assert.ok(known.has(res.error), `${label}: error not allowlisted`)
}

// 1. get(id): real detail + update + backups paths, sanitized result, permissions first.
{
  const f = makeFake()
  const res = await f.provision.get(ID)
  ok(res)
  assert.deepEqual(f.calls.map(c => [c.method, c.path]), [
    ['GET', `/v1/workspaces/${WS}/computers/${ID}`],
    ['GET', `/v1/workspaces/${WS}/computers/${ID}/update`],
    ['GET', `/v1/workspaces/${WS}/computers/${ID}/backups`],
  ])
  assert.equal(f.calls.every(c => c.token === 'fixture-token' && c.base === BASE && c.timeoutMs === 8000), true)
  assert.equal(res.update.version, 'v0.1.4')
  assert.equal(res.update.target, 'dev-a11c202e')
  assert.deepEqual(res.backups, backupsOf())
  assert.equal(res.computer.name, 'Work')
  assert.equal(res.computer.owner_user_id, undefined, 'owner id is not exposed by get')
  assert.equal(JSON.stringify(res).includes('fixture-token'), false)
  assert.equal(JSON.stringify(res).includes(WS), false)

  const no = makeFake()
  err(await no.provision.get('bad'), 'invalid_request')
  assert.equal(no.calls.length, 0)
  err(await no.provision.get(OTHER_ID), 'not_found')
  assert.equal(no.calls.length, 1, 'valid unknown id is asked to the server detail route')

  const out = makeFake()
  out.state.token = ''
  err(await out.provision.get(ID), 'not_connected')
  assert.equal(out.calls.length, 0)

  const space = makeFake()
  space.state.active_workspace_id = 'bad'
  err(await space.provision.get(ID), 'forbidden')
  assert.equal(space.calls.length, 0)

  // A member who does not own the computer is refused after the detail read; no update/backups read.
  const member = makeFake({ role: 'member', machine: machineOf({ owner_user_id: OTHER }) })
  err(await member.provision.get(ID), 'forbidden')
  assert.deepEqual(member.calls.map(c => c.path), [`/v1/workspaces/${WS}/computers/${ID}`])

  // Own computer: member allowed. Administrator: another member's computer allowed. Owner role: allowed.
  const own = makeFake({ role: 'member' })
  ok(await own.provision.get(ID))
  const admin = makeFake({ role: 'admin', machine: machineOf({ owner_user_id: OTHER }) })
  ok(await admin.provision.get(ID))
  const otherOwner = makeFake({ role: 'owner', machine: machineOf({ owner_user_id: OTHER }) })
  ok(await otherOwner.provision.get(ID))
}

// 2. Update: preview then explicit confirm, exact POST /update, one use, no guessed fields.
{
  const f = makeFake()
  const pv = await f.provision.set({ id: ID, action: 'update' })
  ok(pv)
  assert.equal(pv.action, 'update')
  assert.equal(pv.id, ID)
  assert.equal(pv.name, 'Work')
  assert.equal(pv.version, 'v0.1.4')
  assert.equal(pv.latest_version, 'v0.1.5')
  assert.equal(pv.target, 'dev-a11c202e')
  assert.equal(pv.changes, null)
  assert.equal(typeof pv.ticket, 'string')
  assert.equal(f.writes.length, 0)
  assert.deepEqual(f.calls.map(c => c.path), [`/v1/workspaces/${WS}/computers/${ID}`, `/v1/workspaces/${WS}/computers/${ID}/update`])
  assert.equal(f.calls.every(c => c.method === 'GET'), true)

  const done = await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket })
  ok(done)
  assert.equal(done.accepted, true)
  assert.equal(done.action, 'update')
  assert.equal(f.changed, 1)
  assert.equal(f.writes.length, 1)
  assert.deepEqual(f.writes[0], { action: 'update', path: `/v1/workspaces/${WS}/computers/${ID}/update`, body: undefined, token: 'fixture-token', base: BASE })
  const last = f.calls.at(-1)
  assert.equal(last.method, 'POST')
  assert.equal(last.timeoutMs, 25000)

  const replay = await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket })
  err(replay, 'stale')
  assert.equal(f.writes.length, 1)
  const pv2 = await f.provision.set({ id: ID, action: 'update' })
  ok(pv2)
  err(await f.provision.set({ id: ID, action: 'update', confirm: 'true', ticket: pv2.ticket }), 'invalid_request')
  err(await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv2.ticket, extra: 1 }), 'invalid_request')
  err(await f.provision.set({ id: ID, action: 'rollback', confirm: true, ticket: pv2.ticket }), 'stale', 'ticket is for another action')
  assert.equal(f.writes.length, 1)
}

// 3. Update preconditions: unsupported, running, up to date, deleting; nothing is written.
{
  const cases = [
    [f => { f.update.supported = false }, 'update_unsupported'],
    [f => { f.update.updating = true }, 'update_running'],
    [f => { f.update.available = false }, 'up_to_date'],
    [f => { f.machine.state = 'deleting' }, 'computer_deleting'],
    [f => { f.machine.desired = 'deleted' }, 'computer_deleting'],
  ]
  for (const [mutate, code] of cases) {
    const f = makeFake()
    mutate(f)
    err(await f.provision.set({ id: ID, action: 'update' }), code)
    assert.equal(f.writes.length, 0)
  }
  const f = makeFake()
  f.update = updateOf({ version: 'v0.1.5', latest_version: 'v0.1.5', available: false })
  err(await f.provision.set({ id: ID, action: 'update' }), 'up_to_date')
  assert.equal((await f.provision.get(ID)).update.available, false)
}

// 4. Rollback: offered only with a previous version; exact POST /rollback.
{
  const f = makeFake()
  const pv = await f.provision.set({ id: ID, action: 'rollback' })
  ok(pv)
  assert.deepEqual(pv.previous, { version: 'v0.1.3', until: '2027-01-28T00:00:00.000Z' })
  assert.equal(pv.version, 'v0.1.4')
  assert.equal(pv.changes, null)
  assert.equal(f.writes.length, 0)
  const done = await f.provision.set({ id: ID, action: 'rollback', confirm: true, ticket: pv.ticket })
  ok(done)
  assert.equal(done.action, 'rollback')
  assert.deepEqual(f.writes[0], { action: 'rollback', path: `/v1/workspaces/${WS}/computers/${ID}/rollback`, body: undefined, token: 'fixture-token', base: BASE })
  err(await f.provision.set({ id: ID, action: 'rollback', confirm: true, ticket: pv.ticket }), 'stale')

  for (const [mutate, code] of [
    [x => { x.update.previous = null }, 'no_previous_version'],
    [x => { x.update.supported = false }, 'update_unsupported'],
    [x => { x.update.updating = true }, 'update_running'],
    [x => { x.machine.state = 'deleting' }, 'computer_deleting'],
  ]) {
    const x = makeFake()
    mutate(x)
    err(await x.provision.set({ id: ID, action: 'rollback' }), code)
    assert.equal(x.writes.length, 0)
  }
}

// 5. Restore: backup list is read; preview; exact POST /backups/restore {id}; kept:false is not a backup.
{
  const f = makeFake()
  const pv = await f.provision.set({ id: ID, action: 'restore', backup: BACKUP })
  ok(pv)
  assert.equal(pv.action, 'restore')
  assert.deepEqual(pv.backup, { id: BACKUP, at: '2026-12-29T03:00:00.000Z', kind: 'night' })
  assert.deepEqual(pv.changes, { id: BACKUP })
  assert.equal(f.writes.length, 0)
  assert.deepEqual(f.calls.map(c => c.path), [`/v1/workspaces/${WS}/computers/${ID}`, `/v1/workspaces/${WS}/computers/${ID}/backups`])

  const done = await f.provision.set({ id: ID, action: 'restore', backup: BACKUP, confirm: true, ticket: pv.ticket })
  ok(done)
  assert.equal(done.accepted, true)
  assert.equal(done.action, 'restore')
  assert.deepEqual(f.writes[0], { action: 'restore', path: `/v1/workspaces/${WS}/computers/${ID}/backups/restore`, body: { id: BACKUP }, token: 'fixture-token', base: BASE })
  assert.equal(f.changed, 1)
  err(await f.provision.set({ id: ID, action: 'restore', backup: BACKUP, confirm: true, ticket: pv.ticket }), 'stale')

  // backup_id alias is accepted and bound to the same backup.
  const alias = makeFake()
  const ap = await alias.provision.set({ id: ID, action: 'restore', backup_id: BEFORE })
  ok(ap)
  assert.deepEqual(ap.changes, { id: BEFORE })
  ok(await alias.provision.set({ id: ID, action: 'restore', backup_id: BEFORE, confirm: true, ticket: ap.ticket }))
  assert.deepEqual(alias.writes[0].body, { id: BEFORE })
  err(await alias.provision.set({ id: ID, action: 'restore', backup: BEFORE, backup_id: BACKUP }), 'invalid_request')

  const bad = makeFake()
  err(await bad.provision.set({ id: ID, action: 'restore' }), 'invalid_request')
  err(await bad.provision.set({ id: ID, action: 'restore', backup: '' }), 'invalid_request')
  err(await bad.provision.set({ id: ID, action: 'restore', backup: 'nope' }), 'not_found')
  err(await bad.provision.set({ id: ID, action: 'update', backup: BACKUP }), 'invalid_request')
  const unkept = makeFake({ backups: backupsOf({ kept: false }) })
  err(await unkept.provision.set({ id: ID, action: 'restore', backup: BACKUP }), 'not_found')
  const empty = makeFake({ backups: backupsOf({ kept: true, backups: [] }) })
  err(await empty.provision.set({ id: ID, action: 'restore', backup: BACKUP }), 'not_found')
  assert.equal(bad.writes.length + unkept.writes.length + empty.writes.length, 0)
}

// 6. Stale machine, account, workspace, server, role, state and backup list; permissions recheck.
{
  const mutates = [
    ['machine state', f => { f.machine.state = 'suspended' }],
    ['machine name', f => { f.machine.name = 'Renamed' }],
    ['update status', f => { f.update.latest_version = 'v0.1.6' }],
    ['expired ticket', f => { f.now += 60_001 }],
    ['token', f => { f.state.token = 'other-token' }],
    ['account', f => { f.state.user.id = OTHER }],
    ['workspace', f => { f.state.active_workspace_id = OTHER_WS }],
    ['server', f => { f.base = 'https://other.test' }],
    ['role', f => { f.state.workspaces[0].role = 'member' }],
    ['other machine', f => { /* confirmed with OTHER_ID below */ }],
  ]
  for (const [label, mutate] of mutates) {
    const f = makeFake()
    const pv = await f.provision.set({ id: ID, action: 'update' })
    ok(pv, label)
    mutate(f)
    const input = label === 'other machine'
      ? { id: OTHER_ID, action: 'update', confirm: true, ticket: pv.ticket }
      : { id: ID, action: 'update', confirm: true, ticket: pv.ticket }
    err(await f.provision.set(input), 'stale', label)
    assert.equal(f.writes.length, 0, label)
  }

  // Restore preview becomes stale when the backup list changes before confirmation.
  const r = makeFake()
  const rp = await r.provision.set({ id: ID, action: 'restore', backup: BEFORE })
  ok(rp)
  r.backups.backups = r.backups.backups.filter(b => b.id !== BEFORE)
  err(await r.provision.set({ id: ID, action: 'restore', backup: BEFORE, confirm: true, ticket: rp.ticket }), 'stale')
  assert.equal(r.writes.length, 0)

  // Permission recheck: owner changed on the machine between preview and confirmation.
  const p = makeFake({ role: 'member' })
  const pp = await p.provision.set({ id: ID, action: 'update' })
  ok(pp)
  p.machine.owner_user_id = OTHER
  err(await p.provision.set({ id: ID, action: 'update', confirm: true, ticket: pp.ticket }), 'forbidden')
  assert.equal(p.writes.length, 0)

  // State changing while the confirmation reads is caught by the fresh recheck before any write.
  const mid = makeFake()
  const mp = await mid.provision.set({ id: ID, action: 'update' })
  ok(mp)
  mid.onRead = kind => { if (kind === 'update') mid.state.token = 'other-token' }
  err(await mid.provision.set({ id: ID, action: 'update', confirm: true, ticket: mp.ticket }), 'stale')
  assert.equal(mid.writes.length, 0)

  // A member cannot preview another member's machine, and no update/backups read is made.
  const denied = makeFake({ role: 'member', machine: machineOf({ owner_user_id: OTHER }) })
  err(await denied.provision.set({ id: ID, action: 'update' }), 'forbidden')
  assert.deepEqual(denied.calls.map(c => c.path), [`/v1/workspaces/${WS}/computers/${ID}`])
  assert.equal(denied.writes.length, 0)

  // Admin may preview and confirm another owner's machine.
  const admin = makeFake({ role: 'admin', machine: machineOf({ owner_user_id: OTHER }) })
  const ap = await admin.provision.set({ id: ID, action: 'update' })
  ok(ap)
  ok(await admin.provision.set({ id: ID, action: 'update', confirm: true, ticket: ap.ticket }))
}

// 7. Repeated clicks: overlapping confirm gets busy; one write; replay is stale.
{
  let release
  const gate = new Promise(resolve => { release = resolve })
  const f = makeFake()
  const pv = await f.provision.set({ id: ID, action: 'update' })
  ok(pv)
  f.onWrite = async () => { await gate; return { status: 202, body: { started: true } } }
  const first = f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket })
  await new Promise(resolve => setImmediate(resolve))
  err(await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket }), 'busy')
  release()
  ok(await first)
  assert.equal(f.changed, 1)
  assert.equal(f.writes.length, 1)
  err(await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket }), 'stale')
  assert.equal(f.writes.length, 1)
}

// 8. Refusals and unknown outcomes: allowlist only, no retry, no false success.
{
  const cases = [
    [async () => ({ status: 409, body: { error: 'update_running' } }), 'update_running'],
    [async () => ({ status: 409, body: { error: 'update_unsupported' } }), 'update_unsupported'],
    [async () => ({ status: 409, body: { error: 'computer_busy' } }), 'computer_busy'],
    [async () => ({ status: 503, body: { error: 'update_unavailable' } }), 'update_unavailable'],
    [async () => ({ status: 429, body: { error: 'rate_limited' } }), 'rate_limited'],
    [async () => ({ status: 403, body: { error: 'some raw words' } }), 'forbidden'],
    [async () => ({ status: 409, body: { error: 'not allowed here' } }), 'refused'],
    [async () => ({ status: 500, body: {} }), 'uncertain'],
    [async () => ({ status: 0, body: null }), 'uncertain'],
    [async () => { throw new Error('socket reset') }, 'uncertain'],
    [async () => ({ status: 202, body: {} }), 'uncertain'],
    [async () => ({ status: 202, body: { started: false } }), 'uncertain'],
    [async () => ({ status: 200, body: { started: true } }), 'refused'],
  ]
  for (const [respond, code] of cases) {
    const f = makeFake()
    const pv = await f.provision.set({ id: ID, action: 'update' })
    ok(pv)
    f.onWrite = respond
    err(await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket }), code)
    assert.equal(f.writes.length, 1)
    assert.equal(f.changed, 0)
    // Never retried: the ticket was consumed.
    err(await f.provision.set({ id: ID, action: 'update', confirm: true, ticket: pv.ticket }), 'stale')
    assert.equal(f.writes.length, 1)
  }
  const restore = makeFake()
  const rp = await restore.provision.set({ id: ID, action: 'restore', backup: BACKUP })
  ok(rp)
  restore.onWrite = async () => ({ status: 409, body: { error: 'computer_busy' } })
  err(await restore.provision.set({ id: ID, action: 'restore', backup: BACKUP, confirm: true, ticket: rp.ticket }), 'computer_busy')
  const missing = makeFake()
  const mp = await missing.provision.set({ id: ID, action: 'restore', backup: BACKUP })
  missing.onWrite = async () => ({ status: 404, body: { error: 'not_found' } })
  err(await missing.provision.set({ id: ID, action: 'restore', backup: BACKUP, confirm: true, ticket: mp.ticket }), 'not_found')
}

// 9. Read failures and malformed answers never look like a clean machine.
{
  const cases = [
    ['detail', 500, undefined, 'unavailable'], ['detail', 403, undefined, 'forbidden'], ['detail', 404, undefined, 'not_found'],
    ['update', 503, { error: 'unavailable' }, 'unavailable'], ['update', 429, undefined, 'rate_limited'],
    ['backups', 403, { error: 'forbidden' }, 'forbidden'], ['backups', 401, undefined, 'not_connected'],
  ]
  for (const [kind, status, body, code] of cases) {
    const f = makeFake()
    f.readStatus[kind] = status
    if (body !== undefined) f.readBody[kind] = body
    err(await f.provision.get(ID), code, `${kind} ${status}`)
  }
  for (const [kind, body] of [
    ['detail', { computer: { ...machineOf(), id: OTHER_ID } }],
    ['update', { update: { ...updateOf(), checking: 'no' } }],
    ['backups', { kept: true, backups: [{ id: BACKUP, at: 'never', kind: 'night' }] }],
    ['backups', { backups: [] }],
  ]) {
    const f = makeFake()
    f.readBody[kind] = body
    err(await f.provision.get(ID), 'unavailable')
  }
  const setRead = makeFake()
  setRead.readStatus.update = 500
  err(await setRead.provision.set({ id: ID, action: 'update' }), 'unavailable')
  setRead.readStatus.update = 200
  setRead.readStatus.backups = 503
  err(await setRead.provision.set({ id: ID, action: 'restore', backup: BACKUP }), 'unavailable')
  assert.equal(setRead.writes.length, 0)
}

console.log('fleet-maintenance: get, update, rollback, restore, stale/rights rechecks, busy guard and error allowlist passed')
