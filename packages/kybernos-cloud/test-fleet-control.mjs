import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createFleetControl, fleetActions } from './fleet-control.mjs'

function setup() {
  const space = randomUUID(), id = randomUUID(), user = { id: randomUUID() }
  const state = { user, token: 'fixture', space, workspaces: [{ id: space, role: 'member' }] }
  const row = { id, workspace_id: space, owner_user_id: user.id, kind: 'cloud', state: 'running', mode: 'sleep', manual_control: true, name: 'Work' }
  const writes = []
  const env = { state, row, writes, now: 0, data: { id, action: 'suspend', confirm: false } }
  env.control = createFleetControl({ readState: () => state, activeSpace: s => s.space, server: () => 'fixture', clock: () => env.now,
    isConnected: s => Boolean(s?.token), apiCall: async (path, options) => {
      assert.equal(options.base, 'fixture')
      if (options.method === 'GET') { env.onRead?.(); return { status: 200, body: { computer: row } } }
      writes.push({ path, ...options })
      return env.result || { status: 200, body: { computer: row } }
    } })
  env.preview = async () => ({ ...env.data, ticket: (await env.control(env.data)).ticket, confirm: true })
  return env
}
test('only the owner or a workspace administrator may manage a machine', async () => {
  const { row, state, data, control, writes } = setup()
  row.owner_user_id = randomUUID()
  assert.equal((await control(data)).error, 'forbidden')
  state.workspaces[0].role = 'admin'
  assert.ok((await control(data)).ticket)
  row.manual_control = false; row.state = 'suspended'
  assert.ok(!fleetActions(row, state, state.space).includes('resume'))
  assert.equal(writes.length, 0)
})
test('a confirmed verb is scoped to the current machine, used once and never retried', async () => {
  for (const action of ['resume', 'suspend', 'stop', 'mode', 'network']) {
    const e = setup(); e.data.action = action
    if (action === 'resume') e.row.state = 'suspended'
    if (action === 'mode') e.data.mode = 'always'
    if (action === 'network') e.data.network = { mode: 'list', allow: ['https://Example.org/path'] }
    const payload = await e.preview()
    assert.equal(e.writes.length, 0)
    const results = await Promise.all([e.control(payload), e.control(payload)])
    assert.equal(results.filter(r => r.accepted).length, 1)
    assert.equal((await e.control(payload)).error, 'stale')
    assert.equal(e.writes.length, 1)
    const write = e.writes[0], patch = ['network', 'mode'].includes(action)
    assert.equal(write.path, `/v1/workspaces/${e.state.space}/computers/${e.row.id}` + (patch ? '' : '/' + action))
    assert.equal(write.method, patch ? 'PATCH' : 'POST')
    if (action === 'network') assert.deepEqual(write.body.network.allow, ['example.org'])
  }
})
test('stale machine, account, workspace, expired preview and invalid hosts fail closed', async () => {
  for (const mutate of [e => { e.row.name = 'New' }, e => { e.now = 60001 }, e => { e.state.token = 'other' }, e => { e.state.space = randomUUID() }, e => { e.onRead = () => { e.state.space = randomUUID() } }]) {
    const e = setup(), payload = await e.preview(); mutate(e)
    assert.equal((await e.control(payload)).ok, false); assert.equal(e.writes.length, 0)
  }
  const e = setup()
  for (const allow of [[], ['localhost'], ['bad name']]) assert.equal((await e.control({ ...e.data, action: 'network', network: { mode: 'list', allow } })).error, 'invalid_request')
  assert.equal((await e.control({ ...e.data, action: 'unknown' })).error, 'invalid_request')
})
test('unknown write outcome is not presented as success or safe to retry', async () => {
  const e = setup(); e.result = { status: 0 }
  assert.equal((await e.control(await e.preview())).error, 'uncertain')
  assert.equal(e.writes.length, 1)
})
test('delete requires matching name and billing acknowledgement; no subscription request', async () => {
  const e = setup()
  e.data.action = 'delete'
  assert.equal((await e.control({ ...await e.preview(), typedName: 'Work' })).error, 'invalid_request')
  e.data.acknowledgeBilling = true
  const bad = await e.preview()
  assert.equal((await e.control({ ...bad, typedName: 'Another' })).error, 'invalid_request')
  assert.equal(e.writes.length, 0)
  const good = { ...await e.preview(), typedName: 'Work' }
  e.result = { status: 200, body: { ok: true, gone: false, still_paid: 2 } }
  assert.deepEqual(await e.control(good), { ok: true, accepted: true, gone: false, paid: 2 })
  assert.equal((await e.control(good)).error, 'stale')
  assert.equal(e.writes.length, 1)
  assert.equal(e.writes[0].method, 'DELETE')
  assert.equal(e.writes[0].path, `/v1/workspaces/${e.state.space}/computers/${e.row.id}`)
})
