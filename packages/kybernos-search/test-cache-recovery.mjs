// Run with node test-cache-recovery.mjs. Only the index is exercised, with in-memory I/O.
import assert from 'node:assert/strict'
import { zstdCompressSync } from 'node:zlib'
import { createIndex } from './store.mjs'

const files = ['pebble', 'orchard'].map((word, i) => {
  const data = zstdCompressSync(Buffer.from(JSON.stringify({ type: 'user/message', time: 12, data: { content: word } }) + '\n'))
  return { id: String(i), file: i, size: data.length, mtimeMs: 100, data }
})
const initial = files.map(f => Buffer.from(f.data))
let cache = null
const reads = []
const io = {
  listSessions: () => files, readFile: i => { reads.push(i); return files[i].data },
  readCache: () => structuredClone(cache), writeCache: v => { cache = structuredClone(v) },
  sources: () => [], now: () => 12345,
}
await createIndex(io).start()
assert.deepEqual(reads, [0, 1])
const clean = structuredClone(cache)
const find = (idx, q) => idx.query({ q }).results.map(r => r.id)
const defects = [
  { msgs: [null] }, { msgs: [['u', 12, 4]] }, { msgs: [{}] }, { msgs: [['u']] },
  { msgs: [['other', 12, 'stale']] }, { msgs: [['a', {}, 'stale']] }, { title: {} }, { cwd: {} },
]
for (const defect of defects) {
  cache = structuredClone(clean)
  Object.assign(cache.sessions[0], defect)
  reads.length = 0
  const idx = createIndex(io)
  assert.deepEqual(find(idx, 'orchard'), ['1'])
  assert.equal(idx.status().state, 'partial')
  assert.equal(idx.status().errors, 1)
  assert.deepEqual(find(idx, 'stale'), [])
  assert.equal(idx.asks(0).length, 1)
  assert.deepEqual(reads, [])
  await idx.start()
  assert.equal(idx.status().state, 'ready')
  assert.equal(idx.status().errors, 0)
  assert.deepEqual(reads, [0])
  assert.deepEqual(find(idx, 'pebble'), ['0'])
  // The repaired session is appended to the map. Compare all fields by ID, not insertion order.
  assert.deepEqual({ ...cache, sessions: cache.sessions.toSorted((a, b) => a.id.localeCompare(b.id)) }, clean)
  reads.length = 0
  const warm = createIndex(io)
  await warm.start()
  assert.deepEqual(reads, [])
  assert.equal(warm.asks(0).length, 2)
  assert.deepEqual(files.map(f => f.data), initial)
}
console.log(`PASS ${defects.length} malformed cache entries; selective recovery, warm restart, journal integrity`)
