import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { subscriptions } from './subscriptions.mjs'

const provider = 'claude-local'
const model = 'claude-sonnet-4-5-20250929'
const low = model + '~low'
const dir = mkdtempSync(join(tmpdir(), 'claude-title-'))
let adapter, last, reply = ['OK'], calls = 0, updates = 0
const service = subscriptions({
  dir, agySupported: true,
  status: async () => ({ connected: true, plan: 'Max', models: [{ id: model, name: 'Claude Sonnet' }, { id: low, name: 'Claude Sonnet · Low' }] }),
  async * run (request) {
    calls++
    last = request
    for (const part of reply) yield part
  }
})
const stop = service.mount({ registerAdapter (routes, impl) {
  assert.deepEqual(routes, ['claude-local', 'agy-local', 'gemini-local', 'qwen-local', 'opencode-local', 'hermes-local'])
  adapter = impl
  return Object.assign(() => {}, { replace () { updates++ } })
} })
assert.equal((await service.handle({ action: 'save', provider, enabled: true, selected: [model, low] })).ok, true)
assert.equal(updates, 1)

const collect = async stream => { const out = []; for await (const chunk of stream) out.push(chunk); return out }
const titleText = 'Generate the session title from this JSON array of human messages:\n[{"seq":1,"text":"Fix the login redirect loop"}]'
const titleMessage = (overrides = {}) => ({
  id: 'msg-1', role: 'user', source: { kind: 'dsh-session-title-llm' },
  content: [{ type: 'text', text: titleText }], ...overrides
})
const titleOptions = (overrides = {}) => ({
  provider, model, sessionId: 'session-1', purpose: 'session-title',
  system: 'SECRET_SYSTEM_PROMPT Create a concise title for an AI coding-assistant session.',
  messages: [titleMessage()], reasoningEffort: 'low', maxTokens: 64, ...overrides
})

// Accepted contract: one synthetic title prompt, bounded, no tools, no protocol.
reply = ['Fix ', 'login']
let chunks = await collect(adapter.stream(titleOptions()))
assert.equal(chunks.at(-1).reason.kind, 'stop')
assert.equal(chunks.at(-2).block.text, 'Fix login')
assert.equal(calls, 1)
assert.equal(last.provider, provider)
assert.equal(last.model, low)
assert.equal(last.toolProtocol, undefined)
assert.equal(last.activityEvents, false)
assert.equal(last.tools, undefined)
assert.equal(last.token, undefined)
assert.equal(last.parse, undefined)
assert.equal(last.prompt.length, 1)
assert.equal(last.prompt[0].type, 'text')
assert.match(last.prompt[0].text, /Fix the login redirect loop/)
assert.match(last.prompt[0].text, /Create a concise title/)
assert.ok(Buffer.byteLength(last.prompt[0].text, 'utf8') <= 8192)
assert.doesNotMatch(last.prompt[0].text, /SECRET_SYSTEM_PROMPT/)
assert.doesNotMatch(last.prompt[0].text, /Create a concise title for an AI coding-assistant session/)
// A minimal request without the optional provider system prompt is accepted.
await collect(adapter.stream(titleOptions({ system: undefined })))
assert.equal(calls, 2)

// A large but admissible title input is clipped to the fixed synthetic budget.
reply = ['Title']
const longInput = 'Generate the session title from this JSON array of human messages:\n' + 'x'.repeat(12000)
await collect(adapter.stream(titleOptions({ messages: [{ id: 'm', role: 'user', source: { kind: 'dsh-session-title-llm' }, content: [{ type: 'text', text: longInput }] }] })))
assert.equal(calls, 3)
assert.ok(Buffer.byteLength(last.prompt[0].text, 'utf8') <= 8192)

// Rejected shapes, other purposes, tools/protocol and hidden prompts never reach run.
const hidden = { id: 'sys', role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'HIDDEN_PROMPT' }] }
const developer = { id: 'dev', role: 'developer', source: { kind: 'user' }, content: [{ type: 'text', text: 'HIDDEN_PROMPT' }] }
const rejects = [
  { purpose: 'title' },
  { purpose: 'other' },
  { purpose: null },
  { provider: 'agy-local' },
  { sessionId: '' },
  { sessionId: null },
  { sessionId: 'x'.repeat(513) },
  { tools: [{ name: 'read' }] },
  { tools: 'read' },
  { toolHistory: { tools: [] } },
  { system: 42 },
  { system: 'x'.repeat(4097) },
  { messages: [] },
  { messages: [titleMessage(), hidden] },
  { messages: [hidden] },
  { messages: [developer] },
  { messages: [titleMessage({ role: 'system' })] },
  { messages: [titleMessage({ role: 'developer' })] },
  { messages: [titleMessage({ source: { kind: 'user' } })] },
  { messages: [titleMessage({ source: {} })] },
  { messages: [titleMessage({ source: null })] },
  { messages: [titleMessage({ content: [] })] },
  { messages: [titleMessage({ content: [{ type: 'image' }] })] },
  { messages: [titleMessage({ content: [{ type: 'text', text: titleText }, { type: 'text', text: 'again' }] })] },
  { messages: [titleMessage({ content: [{ type: 'text', text: '' }] })] },
  { messages: [titleMessage({ content: [{ type: 'text', text: '   ' }] })] },
  { messages: [titleMessage({ content: [{ type: 'text', text: 'bad\0text' }] })] },
  { messages: [titleMessage({ content: [{ type: 'text', text: 'x'.repeat(16385) }] })] },
  { reasoningEffort: 'high' },
  { model: 'not-enabled' },
  { signal: AbortSignal.abort() }
]
for (const patch of rejects) {
  if (patch.signal) {
    await assert.rejects(collect(adapter.stream(titleOptions(patch))))
    continue
  }
  await assert.rejects(collect(adapter.stream(titleOptions(patch))), undefined, JSON.stringify(patch))
}
assert.equal(calls, 3)

// Antigravity stays direct-chat only, even for a session-title purpose.
assert.equal((await service.handle({ action: 'save', provider: 'agy-local', enabled: true, selected: [model] })).ok, true)
await assert.rejects(collect(adapter.stream({
  provider: 'agy-local', model, sessionId: 'session-1', purpose: 'session-title',
  messages: [titleMessage()]
})))
assert.equal(calls, 3)

// Direct chat keeps filtering hidden prompts and keeps activity events.
reply = ['OK']
chunks = await collect(adapter.stream({
  sessionId: 'session-1', provider, model,
  messages: [hidden, { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello' }] }]
}))
assert.equal(chunks.at(-1).reason.kind, 'stop')
assert.equal(chunks.at(-2).block.text, 'OK')
assert.equal(calls, 4)
assert.equal(last.activityEvents, true)
assert.deepEqual(last.prompt, [{ type: 'text', text: 'Hello' }])
assert.doesNotMatch(JSON.stringify(last.prompt), /HIDDEN_PROMPT/)

// Compaction keeps its bounded checkpoint path and ignores hidden prompts.
reply = ['Summary']
chunks = await collect(adapter.stream({
  sessionId: 'session-1', provider, model, purpose: 'compaction',
  messages: [hidden, { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'Prior work' }] },
    { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Summarize' }] }]
}))
assert.equal(chunks.at(-1).reason.kind, 'stop')
assert.equal(chunks.at(-2).block.text, 'Summary')
assert.equal(calls, 5)
assert.ok(last.toolProtocol)
assert.match(last.prompt[0].text, /Prior work/)
assert.doesNotMatch(JSON.stringify(last.prompt), /HIDDEN_PROMPT/)

if (process.env.DSH_INSTALL_DIR) {
  const base = process.env.DSH_INSTALL_DIR + '/../'
  const { Context } = await import(base + 'cordis/lib/index.js')
  const { LlmRuntime } = await import(base + 'dsh-llm/lib/index.js')
  const llm = new LlmRuntime(new Context())
  const release = llm.registerAdapter([provider], adapter)
  try {
    reply = ['Fix login']
    const output = await collect(llm.stream(titleOptions({ system: 'PRIVATE\nAim for about 6 words in non-CJK languages or 12 CJK characters.' })))
    assert.equal(output.at(-1).reason.kind, 'stop')
    assert.equal(output.at(-2).block.text, 'Fix login')
    assert.match(last.prompt[0].text, /at most 6 words or 12 CJK/)
    assert.doesNotMatch(last.prompt[0].text, /PRIVATE/)
    assert.equal(last.toolProtocol, undefined)
  } finally { release() }
}

stop()
console.log('Claude session titles: trusted shape, bounded synthetic text, no tools/protocol, direct chat and compaction OK')
