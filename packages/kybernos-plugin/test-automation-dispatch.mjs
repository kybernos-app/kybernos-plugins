import { strict as assert } from 'node:assert'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAutomationWorkerScope } from './automation-worker-scope.mjs'
import { chargeFor, modelDispatchGuard } from './automation-dispatch.mjs'

const file = join(mkdtempSync(join(tmpdir(), 'kb-call-limits-')), 'meter.sqlite')
let clock = Date.parse('2026-12-29T23:59:50Z')
let limits = { run: 2, day: 3 }
let sent = 0
const scope = createAutomationWorkerScope(() => null)
const register = (id, task, request) => {
  scope.enqueue(id, request, task, true)
  scope.claim({ agent: { id }, message: { source: { rpcId: request } }, turn: 1 })
}
const guard = modelDispatchGuard({ scope, readLimits: async () => ({ callLimits: limits }), ledgerFile: async () => file, now: () => clock })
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

// Synthetic exact route, no network and no provider charges. 100 tokens at the
// fixture ceiling hold 50 microdollars; a 20-token receipt consumes only 10.
const moneyLimits = { provider: 'fixture', model: 'exact', rate: 500000, run: 60, day: 100 }
const callLimits = { run: 3, day: 4 }
let capacity = 100, requests = 0
const priced = modelDispatchGuard({ scope, readLimits: async () => ({ moneyLimits, callLimits }), ledgerFile: async () => file, resolveContext: async () => capacity, now: () => clock })
const spend = async (sessionId, model = 'exact', usage = null) => {
  const chunks = []
  const next = () => { requests++; return [...(usage ? [{ type: 'usage', usage }] : []), { type: 'finish', reason: { kind: 'stop' } }] }
  for await (const chunk of priced({ sessionId, provider: 'fixture', model }, next)) chunks.push(chunk)
  return chunks.at(-1).reason.failure?.code ?? 'ok'
}
register('price', 'C', 'req-4')
register('price2', 'C', 'req-5')
assert.equal(await spend('price', 'other'), 'AUTOMATION_UNPRICED')
capacity = undefined
assert.equal(await spend('price'), 'AUTOMATION_UNPRICED')
capacity = 100
assert.equal(requests, 0)
assert.equal(await spend('price', 'exact', { inputTokens: 10, outputTokens: 5, cacheReadTokens: 5, totalTokens: 20 }), 'ok')
assert.equal(await spend('price'), 'ok')
assert.equal(await spend('price'), 'AUTOMATION_USD_LIMIT')
assert.equal(await spend('price2'), 'AUTOMATION_USD_LIMIT')
assert.equal(requests, 2)
clock += 86400000
assert.equal(await spend('price2', 'exact', { inputTokens: 2, outputTokens: 3, totalTokens: 4 }), 'ok')
assert.equal(await spend('price2'), 'AUTOMATION_USD_LIMIT')
assert.equal(requests, 3)
console.log('Monetary dispatch: exact route, unknown capacity, mixed caps, reported usage shape, missing and inconsistent receipts passed')

assert.equal(chargeFor(1, 1), 1)
assert.equal(chargeFor(1000001, 1000001), 1000003)
assert.equal(chargeFor(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), null)
assert.equal(chargeFor(0, 100), null)
