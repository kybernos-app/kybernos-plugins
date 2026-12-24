// Claude tool catalog: only the tools DSH supplied, a bounded summary, strict shape checks.
import assert from 'node:assert/strict'
import { toolCatalog } from './claude-tool-catalog.mjs'

const read = {
  name: 'read',
  description: 'Read a file\nfrom the workspace. Second sentence.',
  parameters: {
    type: 'object',
    properties: {
      limit: { type: 'number', default: 98765 },
      file_path: { type: 'string', description: 'Path', examples: ['SAMPLE_VALUE'] }
    },
    required: ['file_path']
  }
}
const catalog = toolCatalog([read, { name: 'ping' }])
assert.deepEqual([...catalog.names], ['read', 'ping'])
assert.equal(catalog.summary, 'read(file_path, limit?): Read a file from the workspace.\nping()')
assert.deepEqual(JSON.parse(catalog.describe('read')), read)
assert.deepEqual(JSON.parse(catalog.describe('ping')), { name: 'ping', description: '', parameters: {} })
for (const name of ['write', 'Read', 'read ', '__proto__', 'constructor', undefined]) {
  assert.throws(() => catalog.describe(name), /Unknown tool/)
  assert.equal(catalog.accepts(name, { file_path: 'a' }), false)
}
assert.equal(toolCatalog([]).summary, '')
assert.equal(toolCatalog().names.size, 0)
assert.throws(() => toolCatalog([read, read]), /duplicate/)
for (const name of ['', 'a\nb', 7]) assert.throws(() => toolCatalog([{ name }]), /Invalid/)

// Samples and defaults in prose stay out of the summary, but not out of describe.
for (const description of ['Fetch a page (e.g. SAMPLE_VALUE)', 'Fetch a page, default SAMPLE_VALUE', 'Fetch a page. Defaults to SAMPLE_VALUE.', 'Fetch a page. Example: SAMPLE_VALUE', 'Fetch a page for example SAMPLE_VALUE']) {
  const one = toolCatalog([{ name: 'fetch', description }])
  assert.match(one.summary, /^fetch\(\): Fetch a page\.?$/)
  assert.match(one.describe('fetch'), /SAMPLE_VALUE/)
}
assert.equal(toolCatalog([{ name: 'pick', description: 'Set the default model' }]).summary, 'pick(): Set the default model')
assert.equal(toolCatalog([{ name: 'any', parameters: { oneOf: [] } }]).summary, 'any(…)')

// One hundred verbose tools: one line each, every key, within the budget.
const props = keys => Object.fromEntries(keys.map(k => [k, { type: 'string', default: 'SAMPLE_VALUE' }]))
const many = (count, optional) => Array.from({ length: count }, (_, i) => ({
  name: `mcp__server__tool_${i}`,
  description: `Tool ${i} ` + 'does something long '.repeat(60),
  parameters: { type: 'object', properties: props(['target', ...optional]), required: ['target'] }
}))
const big = toolCatalog(many(100, ['cursor', 'limit', 'filter']))
const lines = big.summary.split('\n')
assert.equal(lines.length, 100)
assert.ok(big.summary.length <= 18000, `summary is ${big.summary.length} characters`)
lines.forEach((line, i) => assert.ok(line.startsWith(`mcp__server__tool_${i}(target, cursor?, limit?, filter?): Tool ${i} does`), line))
assert.ok(!big.summary.includes('SAMPLE_VALUE'))

// Too many keys: names, required keys and a description remain; "…" marks the cut.
const wide = toolCatalog(many(100, Array.from({ length: 40 }, (_, i) => `optional_key_${i}`)))
assert.ok(wide.summary.length <= 18000, `summary is ${wide.summary.length} characters`)
wide.summary.split('\n').forEach((line, i) => {
  assert.ok(line.startsWith(`mcp__server__tool_${i}(target, `), line)
  assert.match(line, /, …\): Tool/)
})

const ok = args => catalog.accepts('read', args)
assert.equal(ok({ file_path: 'a', limit: 2 }), true)
assert.equal(ok({ file_path: 'a', nested: [{ x: null }, true] }), true, 'other schema rules belong to DSH')
assert.equal(catalog.accepts('ping', {}), true)
for (const args of [undefined, null, 'a', [], ['a'], {}, { limit: 1 }, { file_path: undefined }, new Map(), new Date(), Object.create({ file_path: 'a' })]) assert.equal(ok(args), false)
for (const bad of [() => {}, NaN, Infinity, 1n, Symbol('x'), new Date(), [undefined], new Array(1e9)]) assert.equal(ok({ file_path: 'a', bad }), false)
assert.equal(ok({ get file_path () { throw new Error('must not run') } }), false)

// Prototype pollution is refused at any depth.
for (const json of ['{"file_path":"a","__proto__":{"x":1}}', '{"file_path":"a","n":[{"__proto__":{"x":1}}]}', '{"file_path":"a","constructor":{"prototype":{"x":1}}}']) assert.equal(ok(JSON.parse(json)), false)
assert.equal({}.x, undefined)

// {"file_path":""} takes 16 characters of the 64000 allowed.
assert.equal(ok({ file_path: 'x'.repeat(63984) }), true)
assert.equal(ok({ file_path: 'x'.repeat(63985) }), false)
const cycle = { file_path: 'a' }
cycle.left = cycle.right = cycle
assert.equal(ok(cycle), false)

// Later changes by a caller never widen or alter the catalog.
const source = structuredClone(read)
const frozen = toolCatalog([source])
source.parameters.required.length = 0
frozen.names.add('write')
assert.equal(frozen.accepts('write', {}), false)
assert.equal(frozen.accepts('read', {}), false)
assert.deepEqual(JSON.parse(frozen.describe('read')), read)

console.log('Claude tool catalog: supplied tools only, bounded summary, strict arguments OK')
