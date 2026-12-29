import test from 'node:test'
import assert from 'node:assert/strict'
import { SEAM, repeatInfo, forgetCache } from './learned-repeat.mjs'
const now = Date.parse('2026-11-03T23:00:00Z')
const rows = [-2,-1,0].map((n,i) => ({ id: `chat${i}`, at: now+n*86400000, text: 'weekly invoice supplier inventory comparison' }))
const info = () => repeatInfo({ sessionId: 'chat2', now })
test.afterEach(() => { delete globalThis[SEAM]; forgetCache() })
test('index replacement invalidates evidence even with matching ids', async () => {
  let reads = 0
  globalThis[SEAM] = { asks: () => { reads++; return rows } }
  assert.equal((await info()).n, 3)
  assert.equal((await info()).n, 3)
  assert.equal(reads, 1)
  globalThis[SEAM] = { asks: () => rows.slice(-1) }
  assert.equal(await info(), null)
})
test('a delayed refresh from an old index cannot return evidence or replace the current cache', async () => {
  const gate = Promise.withResolvers()
  let reads = 0
  globalThis[SEAM] = { refresh: () => gate.promise, asks: () => rows }
  const late = info()
  await Promise.resolve()
  globalThis[SEAM] = { asks: () => { reads++; return rows.slice(-1) } }
  assert.equal(await info(), null)
  gate.resolve()
  assert.equal(await late, null)
  assert.equal(await info(), null)
  assert.equal(reads, 1)
})
test('explicit invalidation cancels an outstanding refresh', async () => {
  const gate = Promise.withResolvers()
  globalThis[SEAM] = { refresh: () => gate.promise, asks: () => rows }
  const late = info()
  await Promise.resolve()
  forgetCache()
  gate.resolve()
  assert.equal(await late, null)
})
test('a different home reads the current index even with a shared adapter', async () => {
  let sample = rows
  globalThis[SEAM] = { asks: () => sample }
  assert.equal((await repeatInfo({ dsh: 'a', sessionId: 'chat2', now })).n, 3)
  sample = rows.slice(-1)
  assert.equal(await repeatInfo({ dsh: 'b', sessionId: 'chat2', now }), null)
})
test('concurrent reads wait for a single refresh', async () => {
  let refreshes = 0, reads = 0
  const gate = Promise.withResolvers()
  globalThis[SEAM] = { refresh: () => { refreshes++; return gate.promise }, asks: () => { reads++; return rows } }
  const both = Promise.all([info(), info()])
  await Promise.resolve()
  assert.deepEqual([refreshes, reads], [1, 0])
  gate.resolve()
  assert.deepEqual((await both).map(x => x.n), [3, 3])
  assert.equal(reads, 1)
})
