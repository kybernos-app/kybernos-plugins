import assert from 'node:assert/strict'
import { automationProof } from './automation-vault-proof.mjs'

const task = { id: 'st-test-01', name: 'Report', prompt: 'Count servers', workspaceHint: 'w1', runsOn: 'local', sessionMode: 'new', active: true, schedule: { mode: 'cron', cron: '0 8 * * *' } }
const claim = { sessionId: 'session-local', rpcId: 'kb-task-st-test-01-now' }
let active = true, current = [task], stops = 0, clock = 5000
const proofs = automationProof({ read: async () => current, workspaces: () => ['w1', 'w2'], now: () => clock,
  running: (s, id) => s === claim.sessionId && id === task.id && active,
  stop: (s, id) => { assert.equal(s, claim.sessionId); assert.equal(id, task.id); stops++; return { ok: true } } })
const { list, verify, stop } = proofs.api
const [approved] = await list()
assert.equal(approved.revision.length, 64); assert(!JSON.stringify(approved).includes(task.prompt))
assert.equal(await verify(claim), null)
const begin = (workspace = 'w1') => proofs.begin(task, claim.sessionId, claim.rpcId, workspace)
begin('w2'); assert.equal(await verify(claim), null)
begin(); assert.deepEqual(await verify(claim), approved)
for (const patch of [{ sessionId: 'other' }, { rpcId: 'kb-task-st-test-01-another' }]) {
  assert.equal(await verify({ ...claim, ...patch }), null); assert.equal(await stop({ ...claim, ...patch }), false)
}
current = [{ ...task, name: 'Updated label', lastRun: 'just now', history: [{}], nextRun: 'next', updatedAt: 123 }]
assert.equal((await verify(claim)).revision, approved.revision)
for (const patch of [{ id: 'st-copy' }, { active: false }, { sessionMode: 'home' }, { team: {} }, { agentTeam: 'ops' }, { runsOn: 'cloud' }, { published: {} }, { cloud: {} }, { trigger: {} }, { workspaceHint: 'unknown' }, { workspaceHint: 'w2' }, { prompt: 'Change' }, { agentId: 'new' }, { schedule: { mode: 'webhook' } }]) {
  current = [{ ...task, ...patch }]; assert.equal(await verify(claim), null)
}
current = [task, task]; await assert.rejects(list); current = [task]
active = false; assert.equal(await verify(claim), null); active = true
assert(await stop(claim)); assert.equal(stops, 1); assert.equal(await verify(claim), null)
begin(); proofs.forget(claim.sessionId); assert.equal(await verify(claim), null)
begin(); clock += 21600000; assert.equal(await verify(claim), null)
console.log('OK: scheduler binding, task changes, workspace, expiry, cancellation and cleanup')
