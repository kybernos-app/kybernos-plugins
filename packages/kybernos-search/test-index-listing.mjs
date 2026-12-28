// Pure I/O: no DSH profile or host. Run with node test-index-listing.mjs.
import assert from 'node:assert/strict'
import { zstdCompressSync } from 'node:zlib'
import { createIndex } from './store.mjs'

const data = Array.from({ length: 10 }, (_, i) => zstdCompressSync(Buffer.from(JSON.stringify({ type: 'user/message', time: 12, data: { content: `fruitword${i}` } }) + '\n')))
const original = data.map(b => Buffer.from(b))
const all = data.map((b, i) => ({ file: i, id: String(i), size: b.length, mtimeMs: 200 }))
const modes = ['exception', 'incomplete', 'empty', 'read-error', 'many', 'invalid-list']
for (const mode of modes) {
  let outage = false, cache = null, reads = 0, mid = null
  const io = {
    listSessions (report) {
      if (!outage) return all
      if (mode === 'exception') throw new Error('injected error')
      if (mode === 'invalid-list') return null
      if (mode === 'empty') return []
      if (mode === 'read-error') return all.map(f => f.file === 0 ? { ...f, mtimeMs: 201 } : f)
      for (let i = 0; i < (mode === 'many' ? 23 : 1); i++) report(null)
      return all.slice(1)
    },
    readFile (i) {
      if (outage && mode === 'read-error' && i === 0) throw Object.assign(new Error('unreadable'), { code: 'EIO' })
      reads++; return data[i]
    },
    readCache: () => structuredClone(cache), writeCache: v => { cache = structuredClone(v) },
    sources: () => [], now: () => 12345,
    tick: async () => { if (outage) mid = idx.query({ q: 'fruitword0' }).results.length },
  }
  const idx = createIndex(io)
  await idx.start()
  assert.equal(idx.status().chats, 10)
  outage = true
  await idx.start()
  const missing = ['exception', 'empty', 'invalid-list'].includes(mode) ? 10 : 1
  const state = mode === 'empty' ? 'ready' : 'partial'
  const errors = mode === 'empty' ? 0 : mode === 'many' ? 23 : 1
  const s = idx.status()
  assert.equal(s.state, state, `${mode}: never report a failed scan as ready`)
  assert.equal(s.errors, errors)
  assert.equal(s.failed.length, Math.min(20, errors))
  if (errors) assert.equal(s.failed[0].code, mode === 'read-error' ? 'EIO' : 'listing-failed')
  if (missing === 1) assert.equal(mid, 0)
  const warm = createIndex(io)
  for (const index of [idx, warm]) {
    assert.equal(index.status().state, state)
    assert.equal(index.asks(0).length, 10 - missing)
    assert.equal(index.query({ q: 'fruitword0' }).results.length, 0)
    assert.equal(index.query({ q: 'fruitword9' }).results.length, missing === 1 ? 1 : 0)
  }
  outage = false
  await warm.start()
  assert.equal(warm.status().state, 'ready')
  assert.equal(warm.status().errors, 0)
  assert.equal(warm.status().chats, 10)
  assert.equal(warm.query({ q: 'fruitword0' }).results.length, 1)
  assert.equal(reads, 10 + missing)
  assert.deepEqual(data, original)
  console.log(`PASS ${mode}: ${10 - missing} visible during scan, 10 after recovery`)
}
