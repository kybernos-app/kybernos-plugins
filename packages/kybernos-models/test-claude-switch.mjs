import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { subscriptions } from './subscriptions.mjs'

const provider = 'claude-local', model = 'claude-opus-5-5', low = model + '~low'
const models = [model, model + '~high', low].map(id => ({ id, name: id }))
let last, adapter
const service = subscriptions({ dir: mkdtempSync(join(tmpdir(), 'switch-')),
  status: async () => ({ connected: true, plan: 'Max', models }),
  async * run (request) { last = request; yield 'checkpoint' } })
let llm = { registerAdapter (_, a) { adapter = a; return Object.assign(() => {}, { replace () {} }) } }
if (process.env.DSH_INSTALL_DIR) {
  const base = process.env.DSH_INSTALL_DIR + '/../'
  const { Context } = await import(base + 'cordis/lib/index.js')
  const { LlmRuntime } = await import(base + 'dsh-llm/lib/index.js')
  llm = new LlmRuntime(new Context())
}
const stop = service.mount(llm)
const save = selected => service.handle({ action: 'save', provider, enabled: true, selected })
assert.ok((await save(models.map(m => m.id))).ok)
const info = id => adapter ? adapter.resolveModel(provider, id) : llm.resolveModelInfo(provider, id)
assert.equal((await info(low)).context.contextWindow, 200000)
assert.equal((await info(low)).reasoning.defaultEffort, 'low')
assert.deepEqual((await info(model)).reasoning.efforts.map(e => e.id), ['low', 'high'])
const messages = [{ role: 'system', content: [{ type: 'text', text: 'hidden' }] }, { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'project' }] }]
async function check (extra) {
  const chunks = []
  for await (const chunk of (adapter ?? llm).stream({ sessionId: 'fixture', provider, model, messages, ...extra })) chunks.push(chunk)
  assert.equal(chunks.at(-1).reason.kind, 'stop', JSON.stringify(chunks))
}
await check({ model: low, reasoningEffort: 'high' })
assert.equal(last.model, model + '~high')
await check({ model: low, purpose: 'compaction', messages: [...messages, { role: 'user', content: [{ type: 'text', text: 'summarize' }] }] })
assert.equal(last.model, low)
assert.match(last.prompt[0].text, /project/)
assert.doesNotMatch(last.prompt[0].text, /hidden/)
assert.ok((await save([low])).ok)
await check({})
assert.equal(last.model, low)
stop()
