import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAutomationWorkerScope, automationToolGuard } from './automation-worker-scope.mjs'
import { modelDispatchGuard } from './automation-dispatch.mjs'

const dir = process.argv[3] || mkdtempSync(join(tmpdir(), 'kb-restart-'))
const file = join(dir, 'scope.sqlite')
const root = { id: 'root' }, child = { id: 'child' }
const event = (rpcId, turn = 1, agent = root) => ({ agent, message: { source: { rpcId } }, turn })
const scope = createAutomationWorkerScope(id => id === 'child' ? { header: { parentSession: 'root' } } : null, () => file)
let sent = 0
const guard = modelDispatchGuard({ scope, ledgerFile: async () => join(dir, 'meter.sqlite'), resolveContext: async () => 100,
  readLimits: async () => ({ moneyLimits: { provider: 'fake', model: 'exact', run: 100, day: 300, rate: 1000000 } }) })
const attempt = async agent => {
  for await (const chunk of guard({ sessionId: agent.id, provider: 'fake', model: 'exact' }, () => { sent++; return [{ type: 'finish' }] })) return chunk.reason?.failure?.code ?? 'ok'
}
if (process.argv[2] === 'queue') {
  for (const id of ['a','b','c']) scope.enqueue(root.id, id, 'task-' + id, true, ['read'])
  scope.discard(event('a'))
  scope.discard(event('b', 1, child))
  scope.cancel('c')
  scope.dispose(root)
} else if (process.argv[2] === 'claim') {
  assert.equal(statSync(file).mode & 0o077, 0)
  scope.claim(event('a')); scope.claim(event('c')); scope.claim(event('b', 1, child))
  assert.equal(scope.resolve(root), null)
  assert.equal(scope.resolve(child), null)
  scope.claim(event('b'))
  assert.equal(scope.resolve(root), 'task-b')
  scope.status({ agent: child, status: 'running' })
  assert.equal(await attempt(root), 'ok')
  // Process exits without idle, disposal or a usage receipt.
} else {
  for (const phase of ['queue','claim']) execFileSync(process.execPath, [process.argv[1], phase, dir])
  assert.equal(await attempt(root), 'AUTOMATION_USD_LIMIT')
  let tasks = [{ id: 'task-b', deniedTools: ['write'] }]
  const tool = automationToolGuard(scope, async () => tasks)
  const check = async (agent, name) => (await tool({ agent, name }, () => ({ kind: 'next' }))).kind
  for (const agent of [root, child]) {
    assert.equal(await check(agent, 'read'), 'deny')
    assert.equal(await check(agent, 'write'), 'deny')
    assert.equal(await check(agent, 'read_image'), 'next')
  }
  tasks = []
  assert.equal(await check(root, 'read_image'), 'deny')
  tasks = [{ id: 'task-b', deniedTools: null }]
  assert.equal(await check(child, 'read_image'), 'deny')
  tasks = [{ id: 'task-b' }]
  scope.claim(event('same-turn'))
  assert.equal(scope.resolve(root), 'task-b')
  scope.claim(event('human', 2))
  assert.equal(await attempt(root), 'ok')
  assert.equal(await check(root, 'read'), 'next')
  assert.equal(await check(child, 'read'), 'deny')
  assert.equal(await attempt(child), 'AUTOMATION_USD_LIMIT')
  assert.equal(sent, 1)
  scope.status({ agent: child, status: 'idle' })
  scope.close()
  assert.equal(scope.resolve(child), null)
  assert.equal(scope.resolve(root), null)
  const legacyFile = join(dir, 'legacy.sqlite')
  const { DatabaseSync } = await import('node:sqlite')
  const legacy = new DatabaseSync(legacyFile)
  legacy.exec(`CREATE TABLE pending(requestId TEXT PRIMARY KEY, sessionId TEXT NOT NULL, taskId TEXT NOT NULL, local INTEGER NOT NULL) STRICT;
    CREATE TABLE active(id TEXT PRIMARY KEY, requestId TEXT NOT NULL, sessionId TEXT NOT NULL, taskId TEXT NOT NULL, local INTEGER NOT NULL, turn INTEGER, child INTEGER NOT NULL) STRICT;
    INSERT INTO pending VALUES('queued','root','task-b',1);
    INSERT INTO active VALUES('child','previous','root','task-b',1,1,1);`)
  legacy.close()
  const migrated = createAutomationWorkerScope(() => null, () => legacyFile)
  migrated.claim(event('queued'))
  assert.equal(migrated.resolve(root), 'task-b')
  assert.equal(migrated.resolve(child), 'task-b')
  assert.equal(migrated.binding(child).exclusions, '[]')
  migrated.enqueue('root', 'second', 'other', true)
  migrated.claim(event('second'))
  assert.equal(migrated.binding(root).unavailable, true, 'ambiguous batched requests cannot select the less restrictive run')
  migrated.claim(event('person', 2))
  assert.equal(migrated.binding(root), null)
  migrated.close()
  const damaged = join(dir, 'damaged.sqlite')
  writeFileSync(damaged, 'not a database')
  const fail = createAutomationWorkerScope(() => null, () => damaged)
  assert.throws(() => fail.enqueue('root', 'r', 'task', true), /unavailable/)
  for await (const chunk of modelDispatchGuard({ scope: fail })({ sessionId: 'root' }, () => assert.fail('unexpected dispatch'))) assert.equal(chunk.reason.failure.code, 'AUTOMATION_METER_UNAVAILABLE')
  fail.close(); scope.close()
  console.log('Restart: three processes, discard, cancellation, USD hold, child isolation, human handoff and damaged store passed')
}
