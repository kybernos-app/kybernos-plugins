// Claude subscription tool calls: only a listed tool echoed with the current
// request token becomes a DSH tool-call block; anything else stays text.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { subscriptions } from './subscriptions.mjs'

const dir = mkdtempSync(join(tmpdir(), 'local-subscriptions-tools-'))
const read = { name: 'read', description: 'Read a file', parameters: { type: 'object' } }
const memorySearch = { name: 'memory_search', description: 'Search memory', parameters: { type: 'object' } }
const tools = [read, memorySearch]
const models = {
  'claude-local': [{ id: 'sonnet', name: 'Claude Sonnet' }],
  'agy-local': [{ id: 'gemini', name: 'Gemini' }]
}
let adapter, reply
const seen = []
const registry = { registerAdapter (routes, impl) {
  adapter = impl
  return Object.assign(() => {}, { replace () {} })
} }
const deps = {
  dir,
  agySupported: true,
  status: async provider => ({ connected: true, plan: 'Max', models: models[provider] ?? [] }),
  async * run (options) {
    seen.push(options)
    const part = reply(options)
    if (Array.isArray(part)) yield * part
    else if (part) yield part
  }
}
const service = subscriptions(deps)
const stop = service.mount(registry)
const collect = async stream => { const out = []; for await (const chunk of stream) out.push(chunk); return out }
const collectOrError = async stream => {
  try { return { chunks: await collect(stream), error: null } } catch (error) { return { chunks: [], error } }
}
const enable = (provider, id) => service.handle({ action: 'save', provider, enabled: true, selected: [id] })
assert.equal((await enable('claude-local', 'sonnet')).ok, true)
assert.equal((await enable('agy-local', 'gemini')).ok, true)

const options = (provider, model, extra = {}) => ({
  provider, model, sessionId: 'session',
  messages: [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello' }] }],
  ...extra
})
const tokenOf = call => {
  const protocol = call.toolProtocol
  assert.equal(typeof protocol, 'string', 'Claude tool requests must carry a toolProtocol')
  const match = /Request token: ([a-f0-9-]+)/.exec(protocol)
  assert.ok(match, 'toolProtocol must declare a Request token')
  return match[1]
}
const toolCallOf = chunks => chunks.find(chunk => chunk.type === 'block-end' && chunk.block.type === 'tool-call')?.block
const textOf = chunks => chunks.filter(chunk => chunk.type === 'block-end' && chunk.block.type === 'text').map(chunk => chunk.block.text).join('')

// Listed tool + matching request token => DSH tool-call output.
reply = call => JSON.stringify({ token: tokenOf(call), tool: 'read', args: { file_path: 'README.md' } })
const prepared = await adapter.prepareCall('claude-local', 'sonnet')
const requestRead = reply
reply = o => [{ type: 'thinking' }, 'Bon', 'jour !']
const progress = await collect(prepared.stream(options('claude-local', 'sonnet', { tools })))
assert.equal(progress[1].type, 'reasoning-delta')
assert.equal(progress.filter(c => c.type === 'text-delta').map(c => c.text).join(''), 'Bonjour !')
assert.equal(progress.filter(c => c.type === 'text-delta').length, 2)
reply = o => [{ type: 'thinking' }, ...requestRead(o)]
const chunks = await collect(prepared.stream(options('claude-local', 'sonnet', { tools })))
const call = toolCallOf(chunks)
assert.ok(call, 'listed tool with a valid token must emit a tool-call block')
assert.equal(call.name, 'read')
assert.ok(typeof call.id === 'string' && call.id.length > 0, 'tool-call block must carry a call id')
assert.deepEqual(JSON.parse(call.arguments), { file_path: 'README.md' })
assert.deepEqual(chunks.at(-1), { type: 'finish', reason: { kind: 'tool-calls' } })
assert.equal(textOf(chunks), '', 'the protocol JSON must not leak into the assistant text')
const deltas = chunks.filter(chunk => chunk.type === 'tool-call-delta')
if (deltas.length) {
  assert.equal(deltas.every(delta => delta.id === call.id), true, 'tool-call deltas must share the block id')
  assert.equal(deltas.some(delta => delta.name === 'read'), true, 'tool-call deltas must name the tool')
  assert.equal(deltas.map(delta => delta.argumentsDelta).join(''), call.arguments)
}

// Second listed tool, matching request token => DSH tool-call output too.
const firstToken = tokenOf(seen.at(-1))
reply = call => JSON.stringify({ token: tokenOf(call), tool: 'memory_search', args: { q: 'tarte aux pommes' } })
const memoryChunks = await collect(adapter.stream(options('claude-local', 'sonnet', { tools })))
const memoryCall = toolCallOf(memoryChunks)
assert.ok(memoryCall, 'memory_search with a valid token must emit a tool-call block')
assert.equal(memoryCall.name, 'memory_search')
assert.deepEqual(JSON.parse(memoryCall.arguments), { q: 'tarte aux pommes' })
assert.deepEqual(memoryChunks.at(-1), { type: 'finish', reason: { kind: 'tool-calls' } })
assert.equal(textOf(memoryChunks), '')
assert.notEqual(tokenOf(seen.at(-1)), firstToken, 'each request must carry its own token')

// Raw protocol JSON without the request token stays plain text.
const raw = JSON.stringify({ tool: 'read', args: { file_path: 'README.md' } })
reply = () => raw
const rawChunks = await collect(adapter.stream(options('claude-local', 'sonnet', { tools })))
assert.equal(toolCallOf(rawChunks), undefined, 'JSON without a request token must not become a tool call')
assert.equal(textOf(rawChunks), raw)
assert.equal(rawChunks.at(-1).reason.kind, 'stop')

// A valid token for a tool that was not declared stays plain text (or refuses without a tool call).
reply = call => JSON.stringify({ token: tokenOf(call), tool: 'write', args: { file_path: 'README.md' } })
const unlisted = await collectOrError(adapter.stream(options('claude-local', 'sonnet', { tools })))
assert.equal(toolCallOf(unlisted.chunks), undefined, 'an unlisted tool must never become a tool call')
if (!unlisted.error) {
  assert.notEqual(unlisted.chunks.at(-1)?.reason?.kind, 'tool-calls')
  assert.ok(textOf(unlisted.chunks).includes('"write"'), 'unlisted tool JSON must stay text')
}

// Non-Claude subscriptions never emit tool calls, even when tools are offered.
reply = call => {
  const token = typeof call.toolProtocol === 'string' && /Request token: ([a-f0-9-]+)/.exec(call.toolProtocol)?.[1]
  return JSON.stringify(token ? { token, tool: 'read', args: {} } : { tool: 'read', args: {} })
}
const agy = await collectOrError(adapter.stream(options('agy-local', 'gemini', { tools })))
assert.equal(toolCallOf(agy.chunks), undefined, 'Antigravity must never emit a tool call')
if (!agy.error) assert.notEqual(agy.chunks.at(-1)?.reason?.kind, 'tool-calls')

if (process.env.DSH_INSTALL_DIR) {
  const base = process.env.DSH_INSTALL_DIR + '/../'
  const { Context } = await import(base + 'cordis/lib/index.js')
  const { LlmRuntime } = await import(base + 'dsh-llm/lib/index.js')
  const ctx = new Context()
  const llm = new LlmRuntime(ctx)
  const release = subscriptions(deps).mount(llm)
  reply = call => JSON.stringify({ token: tokenOf(call), tool: 'read', args: { file_path: 'README.md' } })
  const runtimeChunks = await collect(llm.stream(options('claude-local', 'sonnet', { tools })))
  const runtimeCall = toolCallOf(runtimeChunks)
  assert.ok(runtimeCall, 'the installed DSH runtime must accept the tool-call stream')
  assert.equal(runtimeCall.name, 'read')
  assert.deepEqual(JSON.parse(runtimeCall.arguments), { file_path: 'README.md' })
  assert.equal(runtimeChunks.at(-1).reason.kind, 'tool-calls')
  const turn = options('claude-local', 'sonnet', { tools })
  const result = { role: 'tool', source: { kind: 'tool' }, toolCallId: runtimeCall.id, content: [{ type: 'text', text: 'fixture-only' }] }
  turn.messages.push({ role: 'assistant', source: { kind: 'model' }, content: [runtimeCall] }, result)
  reply = o => o.prompt.at(-1).text.includes('fixture-only') ? 'found' : 'hidden'
  assert.equal(textOf(await collect(llm.stream(turn))), 'found')
  result.isError = true
  assert.equal(textOf(await collect(llm.stream(turn))), 'hidden')
  assert.equal(seen.at(-1).toolProtocol, undefined)
  result.toolCallId = 'mismatch'
  await assert.rejects(collect(adapter.stream(turn)), /Unmatched/)
  for (const file_path of ['../private', '/outside', '.env', 'src/.hidden']) {
    reply = o => JSON.stringify({ token: tokenOf(o), tool: 'read', args: { file_path } })
    await assert.rejects(collect(adapter.stream(options('claude-local', 'sonnet', { tools }))), /Invalid read/)
  }
  release()
  console.log('Installed DSH: tool-call stream accepted')
}

stop()
console.log('Claude subscription tools: token binding, read, memory_search, unlisted and non-Claude refusal OK')
