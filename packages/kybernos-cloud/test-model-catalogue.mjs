// Offline contract: both wire formats and the existing public host exports.
import assert from 'node:assert/strict'
import * as host from './index.js'
import * as catalogue from './model-catalogue.mjs'

for (const name of ['chatFacts', 'chatPrices', 'cheapestChat', 'creationEntry', 'reasoningEffortsOf']) {
  assert.equal(typeof host[name], 'function')
  assert.equal(host[name], catalogue[name])
}

const { parseCatalogIds, dimsKey, reasoningKey, visionIds } = catalogue
assert.equal(parseCatalogIds({ models: [] }), null)
const legacy = { 'kybernos/chat': { max_input_tokens: '512', max_tokens: 512 }, 'kybernos/chat-fb1': {}, 'kybernos/embed': {}, raw: {} }
const expected = { models: [{ id: 'kybernos/chat', name: 'Kybernos Chat', contextWindow: 512 }], embed: null, creation: [] }
assert.deepEqual(parseCatalogIds({ models: legacy }), expected)
assert.deepEqual(parseCatalogIds({ data: [null, { id: 'kybernos/chat' }, ...Object.entries(legacy).map(([id, info]) => ({ id, ...info }))] }), expected)

const pricing = { input_usd_per_million: '1', output_usd_per_million: '2', cache_read_usd_per_million: '0.1' }
const result = parseCatalogIds({ data: [
  { id: 'blocked', kind: 'chat', pricing, provider: { acceptance: 'required' } },
  { id: 'gemini-example', kind: 'chat', pricing, capabilities: ['tools', 'vision', 'reasoning'], context_length: 4096, max_tokens: 128 },
  { id: 'embed', kind: 'embeddings' },
  { id: 'image', kind: 'image', available: false },
] })
assert.equal(result.cheapest, 'gemini-example')
assert.deepEqual(result.prices['gemini-example'], ['1', '2', '0.1'])
assert.deepEqual(result.facts, { blocked: { blocked: true } })
assert.equal(result.embed, 'embed')
assert.deepEqual(result.creation, [{ id: 'image', name: 'image', kind: 'image', unit: null, usd: null, blocked: true }])
assert.deepEqual(dimsKey(result.models), ['blocked||', 'gemini-example|4096|128'])
assert.deepEqual(reasoningKey(result.models), ['gemini-example|low,high'])
assert.deepEqual(visionIds(result.models), ['gemini-example'])
console.log('Model catalogue: host exports, legacy routes and typed models passed.')
