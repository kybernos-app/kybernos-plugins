// Workspace members seam: eligibility, owner/admin match, filtering, recheck after await and disposal.
//   node packages/kybernos-cloud/test-workspace-members.mjs
import assert from 'node:assert/strict'
import { WORKSPACE_MEMBERS_SEAM, publishWorkspaceMembersSeam, readWorkspaceMembers } from './index.js'

const TEAM_ID = '11111111-1111-4111-8111-111111111111'
const OTHER_TEAM = '22222222-2222-4222-8222-222222222222'
const OWNER_ID = '33333333-3333-4333-8333-333333333333'
const OWNER2_ID = '44444444-4444-4444-8444-444444444444'
const ADMIN_ID = '55555555-5555-4555-8555-555555555555'
const MEMBER_ID = '66666666-6666-4666-8666-666666666666'
const OTHER_USER_ID = '77777777-7777-4777-8777-777777777777'
const REMOVED_ID = '88888888-8888-4888-8888-888888888888'
const INACTIVE_ID = '99999999-9999-4999-8999-999999999999'
const EMAIL_NAME_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const UNNAMED_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const TOKEN = 'tok-fixture'

const row = (user_id, role, name, extra = {}) => ({
  user_id, role, status: 'active', name, email: 'member-' + user_id.slice(0, 8) + '@example.test', ...extra,
})
const ownerRow = row(OWNER_ID, 'owner', 'Alice Owner')
const adminRow = row(ADMIN_ID, 'admin', ' Bob   Admin ')
const memberRow = row(MEMBER_ID, 'member', 'Carol Member')
const secondOwnerRow = row(OWNER2_ID, 'owner', 'Second Owner')

const stateOf = (extra = {}) => ({
  token: TOKEN,
  user: { id: OWNER_ID, name: 'Alice Owner', email: 'alice@example.test' },
  workspaces: [{ id: TEAM_ID, name: 'Team One', personal: false, role: 'owner' }],
  active_workspace_id: TEAM_ID,
  ...extra,
})

let passed = 0
const ok = (label) => { passed += 1; console.log('  ✓ ' + label) }
const deps = (state, api) => ({ readState: () => state, api })
const response = (members) => ({ status: 200, body: { members } })

// Happy path: owner reads active non-owner members; owner, second owner, inactive and malformed rows excluded.
{
  const calls = []
  const out = await readWorkspaceMembers(deps(stateOf(), async (path, opts) => {
    calls.push({ path, opts })
    return response([
      ownerRow,
      adminRow,
      memberRow,
      secondOwnerRow,
      row(REMOVED_ID, 'member', 'Removed Member', { status: 'removed' }),
      row(INACTIVE_ID, 'admin', 'Inactive Admin', { status: 'inactive' }),
    ])
  }))
  const freshCalls = calls.splice(0)
  assert.deepEqual(freshCalls, [{ path: '/v1/workspaces/' + TEAM_ID + '/members', opts: { token: TOKEN } }])
  assert.deepEqual(out, {
    teamId: TEAM_ID,
    members: [{ id: ADMIN_ID, name: 'Bob Admin' }, { id: MEMBER_ID, name: 'Carol Member' }],
  })
  for (const m of out.members) assert.deepEqual(Object.keys(m).sort(), ['id', 'name'])
  const text = JSON.stringify(out)
  assert.equal(text.includes(TOKEN), false)
  assert.equal(text.includes('@example.test'), false)
  assert.equal(text.includes('alice'), false)
  assert.equal(text.includes('Second Owner'), false)
  ok('owner gets only active non-owner members; token, email and owner rows are not exposed')
}

// Admin is allowed when the server confirms the signed-in account as an active admin with the same name.
{
  const adminState = stateOf({
    user: { id: ADMIN_ID, name: 'Bob Admin', email: 'bob@example.test' },
    workspaces: [{ id: TEAM_ID, name: 'Team One', personal: false, role: 'admin' }],
  })
  const out = await readWorkspaceMembers(deps(adminState, async () => response([ownerRow, adminRow, memberRow])))
  assert.deepEqual(out, {
    teamId: TEAM_ID,
    members: [{ id: MEMBER_ID, name: 'Carol Member' }],
  })
  ok('admin may read when active admin row matches id and name; owner and signed-in admin are excluded')
}

// Local context preconditions fail closed before any network call.
{
  const cases = [
    ['not connected', null],
    ['empty token', stateOf({ token: '' })],
    ['personal active space', stateOf({ workspaces: [{ id: TEAM_ID, name: 'Me', personal: true, role: 'owner' }] })],
    ['personal field missing', stateOf({ workspaces: [{ id: TEAM_ID, name: 'Team', role: 'owner' }] })],
    ['personal field unknown', stateOf({ workspaces: [{ id: TEAM_ID, name: 'Team', personal: 'no', role: 'owner' }] })],
    ['no active team in list', stateOf({ workspaces: [], active_workspace_id: TEAM_ID })],
    ['active id not UUID', stateOf({ workspaces: [{ id: 'team-1', name: 'Team', personal: false, role: 'owner' }], active_workspace_id: 'team-1' })],
    ['local role member', stateOf({ workspaces: [{ id: TEAM_ID, name: 'Team', personal: false, role: 'member' }] })],
    ['local role missing', stateOf({ workspaces: [{ id: TEAM_ID, name: 'Team', personal: false }] })],
    ['user missing', stateOf({ user: null })],
    ['user name blank', stateOf({ user: { id: OWNER_ID, name: '   ', email: 'x@example.test' } })],
    ['user name email-like', stateOf({ user: { id: OWNER_ID, name: 'alice@example.test' } })],
    ['user id not UUID', stateOf({ user: { id: 'owner-1', name: 'Alice Owner' } })],
    ['missing package user name', stateOf({ user: { id: OWNER_ID, email: 'alice@example.test' } })],
  ]
  for (const [label, state] of cases) {
    let called = 0
    const out = await readWorkspaceMembers(deps(state, async () => { called += 1; return response([ownerRow, adminRow]) }))
    assert.equal(out, null, label)
    assert.equal(called, 0, label + ': no network call')
  }
  ok('disconnected, personal, missing/unknown team, non-admin/member role or unnamed/invalid account make no call')
}

// Server answer validation fails closed; malformed or ambiguous member data is refused.
{
  const badResponses = [
    { status: 403, body: { error: 'forbidden' } },
    { status: 404, body: { error: 'not_found' } },
    { status: 500, body: null },
    { status: 0, body: null, error: 'network' },
    { status: 200, body: null },
    { status: 200, body: [] },
    { status: 200, body: {} },
    response([ownerRow, row(ADMIN_ID, 'admin', 'Bob Admin'), ownerRow]),
    response([ownerRow, row(ADMIN_ID, 'admin', 'Bob Admin'), { ...memberRow, user_id: 'not-a-uuid' }]),
    response([{ ...ownerRow, status: 'removed' }]),
    response([{ ...ownerRow, status: 'inactive' }]),
    response([{ ...ownerRow, role: 'admin' }]),
    response([{ ...ownerRow, role: 'member' }]),
    response([{ ...ownerRow, name: 'Alice Other' }]),
    response([{ ...ownerRow, name: '   ' }]),
    response([{ ...ownerRow, name: undefined }]),
    response([ownerRow, { ...ownerRow, role: 'owner' }]),
  ]
  for (const res of badResponses) {
    const out = await readWorkspaceMembers(deps(stateOf(), async () => res))
    assert.equal(out, null, JSON.stringify(res.status))
  }
  // Missing/unknown status or role, unnamed or email-like names are excluded, never guessed from email.
  const out = await readWorkspaceMembers(deps(stateOf(), async () => response([
    ownerRow,
    adminRow,
    memberRow,
    row(REMOVED_ID, 'member', 'Missing Status', { status: undefined }),
    row(INACTIVE_ID, 'member', 'Unknown Status', { status: 'invited' }),
    row(OTHER_USER_ID, 'guest', 'Unknown Role'),
    row(EMAIL_NAME_ID, 'admin', 'someone@example.test'),
    row(UNNAMED_ID, 'member', undefined, { name: undefined, email: 'carol@example.test' }),
  ])))
  assert.deepEqual(out, { teamId: TEAM_ID, members: [{ id: ADMIN_ID, name: 'Bob Admin' }, { id: MEMBER_ID, name: 'Carol Member' }] })
  assert.equal(JSON.stringify(out).includes('@example.test'), false)
  ok('HTTP errors, malformed/duplicate ids and invalid requester are refused; missing/unknown status/role and unnamed/email-like names are excluded')
}

// Account and active team are re-read after the await: any change makes the answer unavailable.
{
  const changedCases = [
    ['user switched', (s) => ({ ...s, user: { ...s.user, id: OTHER_USER_ID } })],
    ['user renamed', (s) => ({ ...s, user: { ...s.user, name: 'Alicia Owner' } })],
    ['token changed', (s) => ({ ...s, token: 'tok-other' })],
    ['signed out', (s) => ({ ...s, token: '' })],
    ['active team switched', (s) => ({ ...s, active_workspace_id: OTHER_TEAM, workspaces: [...s.workspaces, { id: OTHER_TEAM, name: 'Other', personal: false, role: 'owner' }] })],
    ['active team removed', (s) => ({ ...s, workspaces: [] })],
    ['active team became personal', (s) => ({ ...s, workspaces: [{ ...s.workspaces[0], personal: true }] })],
    ['role downgraded', (s) => ({ ...s, workspaces: [{ ...s.workspaces[0], role: 'member' }] })],
  ]
  for (const [label, mutate] of changedCases) {
    let current = stateOf()
    let start
    const started = new Promise((resolve) => { start = resolve })
    const api = () => {
      start()
      return new Promise((resolve) => { setImmediate(() => resolve(response([ownerRow, adminRow, memberRow]))) })
    }
    const pending = readWorkspaceMembers({ readState: () => current, api })
    await started
    current = mutate(current)
    const out = await pending
    assert.equal(out, null, label)
  }
  // Unchanged state over the await still returns the member list.
  const current = stateOf()
  let start
  const started = new Promise((resolve) => { start = resolve })
  const api = async () => { start(); return response([ownerRow, adminRow]) }
  const pending = readWorkspaceMembers({ readState: () => current, api })
  await started
  assert.deepEqual(await pending, { teamId: TEAM_ID, members: [{ id: ADMIN_ID, name: 'Bob Admin' }] })
  ok('switching account, token, team, role or personal state during the await returns null')
}

// Exceptions never escape.
{
  assert.equal(await readWorkspaceMembers({ readState: () => { throw new Error('state') }, api: async () => response([]) }), null)
  assert.equal(await readWorkspaceMembers({ readState: () => stateOf(), api: async () => { throw new Error('network') } }), null)
  ok('throwing state or API is reported as unavailable, never thrown')
}

// Seam publication: frozen v1 object, no call on publish, read only when requested, disposer removes only its own seam.
{
  const target = {}
  let calls = 0
  const dispose = publishWorkspaceMembersSeam(target, async () => {
    calls += 1
    return { teamId: TEAM_ID, members: [{ id: MEMBER_ID, name: 'Carol Member' }] }
  })
  const seam = target[WORKSPACE_MEMBERS_SEAM]
  assert.equal(seam.version, 1)
  assert.equal(Object.isFrozen(seam), true)
  assert.deepEqual(Object.keys(seam).sort(), ['read', 'version'])
  assert.equal(calls, 0, 'publishing the seam does not call read')
  assert.deepEqual(await seam.read(), { teamId: TEAM_ID, members: [{ id: MEMBER_ID, name: 'Carol Member' }] })
  assert.equal(calls, 1)
  const first = seam
  const dispose2 = publishWorkspaceMembersSeam(target, async () => ({ teamId: TEAM_ID, members: [] }))
  dispose()
  assert.notEqual(target[WORKSPACE_MEMBERS_SEAM], first, 'an older disposer never removes a newer seam')
  dispose2()
  assert.equal(target[WORKSPACE_MEMBERS_SEAM], undefined)
  const frozen = Object.freeze({})
  const noop = publishWorkspaceMembersSeam(frozen, async () => null)
  assert.equal(typeof noop, 'function')
  assert.doesNotThrow(() => noop())
  ok('seam is frozen version 1, read-only on demand, and its disposer is ownership-safe')
}

console.log(`\n${passed} workspace-members checks passed`)
