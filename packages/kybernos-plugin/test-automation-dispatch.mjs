import { strict as assert } from 'node:assert'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAutomationWorkerScope } from './automation-worker-scope.mjs'
import { modelDispatchGuard } from './automation-dispatch.mjs'

const file = join(mkdtempSync(join(tmpdir(), 'kb-call-limits-')), 'meter.sqlite')
let clock = Date.parse('2026-12-29T23:59:50Z')
let limits = { run: 2, day: 3 }
let sent = 0
const scope = createAutomationWorkerScope(() => null)
const register = (id, task, request) => {
  scope.enqueue(id, request, task, true)
  scope.claim({ agent: { id }, message: { source: { rpcId: request } }, turn: 1 })
}
const guard = modelDispatchGuard({ scope, readLimits: async () => limits, ledgerFile: async () => file, now: () => clock })
async function attempt(sessionId) {
  const chunks = []
  for await (const chunk of guard({ sessionId }, () => { sent++; return [{ type: 'finish', reason: { kind: 'stop' } }] })) chunks.push(chunk)
  return chunks[0].reason.failure?.code ?? 'ok'
}
register('one', 'A', 'req-1')
register('two', 'A', 'req-2')
register('other', 'B', 'req-3')
const race = await Promise.all(Array.from({ length: 10 }, () => attempt('one')))
assert.equal(race.filter(r => r === 'ok').length, 2)
assert.equal(sent, 2)
assert.equal(await attempt('two'), 'ok')
assert.equal(await attempt('two'), 'AUTOMATION_CALL_LIMIT')
assert.equal(await attempt('other'), 'ok')
clock += 60000
assert.equal(await attempt('two'), 'ok')
assert.equal(await attempt('two'), 'AUTOMATION_CALL_LIMIT')
limits = { run: 10, day: 1 }
assert.equal(await attempt('other'), 'AUTOMATION_METER_UNAVAILABLE')
assert.equal(sent, 5)
assert.equal(await attempt('human'), 'ok')
limits = null
assert.equal(await attempt('one'), 'ok')
console.log('Dispatch: concurrency, run/day boundary, invalid limits, unrelated chats and opt-out passed')
