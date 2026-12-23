import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { subscriptions } from './subscriptions.mjs'

const dir = mkdtempSync(join(tmpdir(), 'local-subscriptions-'))
const provider = 'claude-local'
let adapter, updates = 0, calls = 0, connected = true
const registry = { registerAdapter (routes, impl) {
  assert.deepEqual(routes, [provider, 'agy-local', 'gemini-local', 'qwen-local', 'opencode-local', 'hermes-local'])
  adapter = impl
  return Object.assign(() => {}, { replace () { updates++ } })
} }
const deps = {
  dir, agySupported: false,
  status: async () => ({ connected, plan: 'Max', models: [{ id: 'sonnet', name: 'Claude Sonnet' }] }),
  async * run (o) {
    calls++
    assert.deepEqual(o.prompt, [{ type: 'text', text: 'Hello' }])
    yield 'O'; yield 'K'
  }
}
const service = subscriptions(deps)
const stop = service.mount(registry)
const save = { action: 'save', provider, enabled: true, selected: ['sonnet'] }
assert.deepEqual(await adapter.listModels(provider), [])
for (const patch of [{ provider: '__proto__' }, { provider: 'agy-local' }, { selected: ['--help'] }, { enabled: 'true' }]) {
  assert.equal((await service.handle({ ...save, ...patch })).ok, false)
}
assert.equal((await service.handle(save)).ok, true)
assert.equal(updates, 1)
assert.deepEqual(JSON.parse(readFileSync(join(dir, provider + '.json'))), { enabled: true, models: [{ id: 'sonnet', name: 'Claude Sonnet' }] })
const opts = { provider, model: 'sonnet', sessionId: 'session', messages: [
  { role: 'system', content: [{ type: 'text', text: 'Not for the CLI' }] },
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello' }] },
  { role: 'user', source: { kind: 'notice' }, content: [{ type: 'text', text: 'Not for the CLI' }] }
] }
const collect = async stream => { const out = []; for await (const chunk of stream) out.push(chunk); return out }
const prepared = await adapter.prepareCall(provider, 'sonnet')
assert.deepEqual(prepared.model.inputModalities, ['text', 'image'])
assert.equal((await adapter.listModels(provider))[0].badge.text.en, 'Recent context + images')
assert.equal((await collect(prepared.stream(opts))).at(-2).block.text, 'OK')
for (const patch of [{ purpose: 'title' }, { model: 'opus' }, { sessionId: null }, { signal: AbortSignal.abort() }, { messages: [] }, ...[[{ type: 'image' }], [{ type: 'text', text: 'x'.repeat(16001) }]].map(content => ({ messages: [{ role: 'user', source: { kind: 'user' }, content }] }))]) {
  await assert.rejects(collect(adapter.stream({ ...opts, ...patch })))
}
assert.equal(calls, 1)
if (process.env.DSH_INSTALL_DIR) {
  const base = process.env.DSH_INSTALL_DIR + '/../'
  const { Context } = await import(base + 'cordis/lib/index.js')
  const { LlmRuntime } = await import(base + 'dsh-llm/lib/index.js')
  const ctx = new Context()
  const llm = new LlmRuntime(ctx)
  const release = subscriptions(deps).mount(llm)
  assert.equal(await llm.isModelInCatalog(provider, 'sonnet'), true)
  const chunks = await collect(llm.stream(opts))
  assert.equal(chunks.at(-1).reason.kind, 'stop', JSON.stringify(chunks))
  assert.equal(chunks.at(-2).block.text, 'OK')
  release()
  console.log('Installed DSH: catalog, prepare, streaming and release OK')
}
connected = false
assert.equal((await service.handle({ ...save, enabled: false })).ok, true)
assert.deepEqual(await adapter.listModels(provider), [])
await assert.rejects(collect(prepared.stream(opts)))
assert.equal((await service.handle(save)).ok, false)
assert.deepEqual((await service.handle({ action: 'delete', provider })).selected, [])
stop()
console.log('Local subscriptions: opt-in, selection, context, persistence and disable OK')
