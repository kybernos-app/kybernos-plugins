// Antigravity runs the DSH tool loop: a request becomes a DSH tool call and its result feeds the next round.
// After an error, only a missing read or a glob overflow keeps the tools: any other one ends them. No CLI is started.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { streamAgy } from './agy-acp.mjs'
import { agyTurn } from './claude-tools.mjs'
import { subscriptions } from './subscriptions.mjs'

const message = (role, kind, text, form) => ({ role, source: { kind, form }, content: [{ type: 'text', text }] })
const tool = name => ({ name, description: name, parameters: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] } })
const options = () => ({
  provider: 'agy-local', model: 'gemini', sessionId: 'session',
  tools: ['bash', 'read', 'edit', 'write', 'apply_patch', 'glob', 'grep', 'subagent', 'mcp__demo__check'].map(tool),
  messages: [message('system', 'system-prompt', 'PRIVATE'), message('user', 'workspace', 'project rules', 'instructions'), message('developer', 'context', 'current folder', 'snapshot'), message('user', 'user', 'Test the build')]
})
const request = (turn, name, args = { value: 'sample' }) => JSON.stringify({ token: turn.token, tool: name, args })
// What DSH adds to the chat once the call is settled.
const settle = (chat, call, text, isError = false) => chat.messages.push(
  { role: 'assistant', source: { kind: 'model', provider: 'agy-local' }, content: [call] },
  { ...message('tool', 'tool', text), toolCallId: call.id, isError })
const after = async (name, text, isError = true, chat = options()) => {
  const turn = await agyTurn(chat)
  settle(chat, turn.parse(request(turn, name)), text, isError)
  return agyTurn(chat)
}

const first = await agyTurn(options())
assert.match(JSON.stringify(first.prompt), /project rules/)
assert.doesNotMatch(JSON.stringify(first.prompt), /PRIVATE/)
for (const { name } of options().tools) assert.equal(first.parse(request(first, name)).name, name)
assert.equal(first.parse('```json\n' + request(first, 'bash') + '\n```').name, 'bash')
assert.equal(first.parse('Done.'), undefined)
for (const text of [
  'Sure: ' + request(first, 'bash'), 'Sure:\n```json\n' + request(first, 'bash') + '\n```',
  request(first, 'bash') + '\n' + request(first, 'read'), request(first, 'other'), request(first, 'bash', {})
]) assert.throws(() => first.parse(text), /Malformed tool request|Unavailable tool/, text)
assert.equal((await agyTurn({ ...options(), tools: [] })).parse, undefined)

// Valid rounds: each result feeds the next request, which has a token of its own.
const chat = options()
const second = await after('bash', 'BUILD_OK_7', false, chat)
assert.match(JSON.stringify(second.prompt), /BUILD_OK_7/)
assert.equal(second.parse(request(second, 'edit')).name, 'edit')
assert.equal(second.parse(request(first, 'edit')), undefined, 'an earlier token asks for nothing')
const third = await after('read', 'SOURCE_8', false, chat)
assert.match(JSON.stringify(third.prompt), /SOURCE_8.*BUILD_OK_7/, 'newest first')
assert.equal(third.parse(request(third, 'bash')).name, 'bash')

// The only two errors that keep the tools.
const overflow = 'Error: glob produced more raw output than the subprocess seam retained within the 20000000-byte cap; narrow pattern, path, or include and retry'
for (const [name, text, hint] of [
  ['read', 'Error: cannot read "/p/a.mjs": not found', /File not found\./],
  ['glob', overflow, /never repeat that glob/]
]) {
  const turn = await after(name, text)
  assert.equal(turn.parse?.(request(turn, 'grep')).name, 'grep', text)
  assert.match(JSON.stringify(turn.prompt), hint)
}

// Any other error leaves a prompt with no protocol, token or parser.
for (const [name, text] of [
  // Errors a model could correct.
  ['edit', 'Error: cannot modify "/p/a.mjs": file has not been read — read the file, then retry'],
  ['edit', 'Error: cannot edit "/p/a.mjs": not found'],
  ['bash', 'Error: invalid arguments: command is required'],
  ['grep', 'Error: grep pattern rejected by ripgrep: unclosed group'],
  ['apply_patch', "Error: Invalid patch at line 1: Expected '*** Begin Patch'"],
  ['apply_patch', 'Error: Patch rejected before any change (1 problems):\n- operation 1 (update a.mjs, patch line 2): cannot update "/p/a.mjs": not found'],
  // Close to the two exceptions: another tool, or more text.
  ['bash', 'Error: cannot read "/p/a.mjs": not found'],
  ['read', 'Error: cannot read "/p/a.mjs": not found — check the path'],
  ['grep', overflow],
  ['glob', overflow + '\nPermission denied'],
  // Refusals and unknown errors.
  ['read', 'Error: cannot read "/p/a.mjs": permission denied'],
  ['bash', 'Error: the user rejected tool "bash"'],
  ['write', 'Error: cannot write "/p/a.mjs": file access denied under workspace-write mode'],
  ['mcp__demo__check', 'Unknown failure']
]) {
  const turn = await after(name, text)
  assert.deepEqual(Object.keys(turn), ['prompt'], text)
  assert.match(JSON.stringify(turn.prompt), /No further tools available\..*Failed or denied\. Do not retry\./, text)
}

// A later success does not give the tools back; an unmatched or missing result stops the turn.
const refused = options()
settle(refused, { type: 'tool-call', id: 'a', name: 'bash', arguments: '{}' }, 'Error: the user rejected tool "bash"', true)
settle(refused, { type: 'tool-call', id: 'b', name: 'read', arguments: '{}' }, 'LATER')
assert.deepEqual(Object.keys(await agyTurn(refused)), ['prompt'])
refused.messages.at(-1).toolCallId = 'c'
await assert.rejects(agyTurn(refused), /Unmatched tool result/)
refused.messages.pop()
await assert.rejects(agyTurn(refused), /Pending tool result/)

// The same loop through the adapter: the client's text becomes a DSH tool call, an answer or an error.
const dir = mkdtempSync(join(tmpdir(), 'agy-harness-'))
let adapter, reply, sent
const service = subscriptions({
  dir, agySupported: true,
  status: async () => ({ connected: true, plan: '', models: [{ id: 'gemini', name: 'Gemini' }] }),
  async * run (options) {
    sent = options
    yield * reply({ token: options.toolProtocol?.split('Request token: ')[1] })
  }
})
const stop = service.mount({ registerAdapter (routes, impl) {
  adapter = impl
  return Object.assign(() => {}, { replace () {} })
} })
assert.equal((await service.handle({ action: 'save', provider: 'agy-local', enabled: true, selected: ['gemini'] })).ok, true)
const stream = o => Array.fromAsync(adapter.stream(o))

const read = { tool: 'read', args: { value: 'a' } }
const search = { tool: 'grep', args: { value: 'b' } }
for (const calls of [[], [read], Array(5).fill(read), [read, null], [read, { ...search, args: {} }],
  ...['bash', 'write', 'subagent', 'mcp__demo__check', 'unknown'].map(tool => [read, { ...search, tool }])]) {
  reply = ({ token }) => [JSON.stringify({ token, calls })]
  await assert.rejects(adapter.stream(options()).next(), /Malformed tool request|Unavailable tool/)
}
const grouped = options()
reply = ({ token }) => JSON.stringify({ token, calls: [read, search] }).match(/[^]{1,7}/g)
const events = await stream(grouped)
assert.deepEqual(events.map(e => e.index), [0, 0, 0, 1, 1, 1, undefined])
assert.deepEqual(events.at(-1), { type: 'finish', reason: { kind: 'tool-calls' } })
const blocks = events.filter(e => e.type === 'block-end').map(e => e.block)
assert.deepEqual(blocks.map(b => b.name), ['read', 'grep'])
assert.notEqual(blocks[0].id, blocks[1].id)
grouped.messages.push({ role: 'assistant', source: { kind: 'model', provider: 'agy-local' }, content: blocks })
for (const i of [1, 0]) grouped.messages.push({ ...message('tool', 'tool', `answer-${i}`), toolCallId: blocks[i].id })
assert.match((await agyTurn(grouped)).prompt[0].text, /answer-0.*answer-1/)

const loop = options()
reply = turn => ('```json\n' + request(turn, 'bash') + '\n```').match(/[^]{1,9}/g)
const asked = await stream(loop)
assert.deepEqual(asked.map(c => c.type), ['block-start', 'tool-call-delta', 'block-end', 'finish'], 'no protocol text is shown')
assert.equal(asked[2].block.name, 'bash')
assert.deepEqual(JSON.parse(asked[2].block.arguments), { value: 'sample' })
assert.equal(asked[3].reason.kind, 'tool-calls')

settle(loop, asked[2].block, 'BUILD_OK_9')
reply = () => ['The build ', JSON.stringify(sent.prompt).includes('BUILD_OK_9') ? 'passes.' : 'is unknown.']
const answered = await stream(loop)
assert.equal(answered.at(-2).block.text, 'The build passes.')
assert.equal(answered.at(-1).reason.kind, 'stop')

loop.messages.at(-1).isError = true
reply = () => [request(first, 'bash')]
const ended = await stream(loop)
assert.equal(sent.toolProtocol, undefined)
assert.equal(ended.at(-1).reason.kind, 'stop', 'after a refusal a request is only text')

loop.messages.length = 4 // back to the user's message
for (const write of [turn => 'Sure: ' + request(turn, 'bash'), turn => request(turn, 'other')]) {
  reply = turn => [write(turn)]
  await assert.rejects(stream(loop), /Malformed tool request|Unavailable tool/)
}
const large = options()
large.tools.push({ ...tool('rare'), description: 'A tool. ' + 'x'.repeat(33000) })
let sentCount = 0
reply = turn => {
  if (++sentCount === 1) return [JSON.stringify({ token: turn.token, describe: 'rare' })]
  assert.ok(sent.prompt[0].text.includes('x'.repeat(33000)))
  return [request(turn, 'rare')]
}
const clarified = await stream(large)
assert.equal(sentCount, 2)
assert.deepEqual(clarified.filter(e => e.type === 'block-end').map(e => e.block.name), ['rare'])
sentCount = 0
reply = ({ token }) => { sentCount++; return [JSON.stringify({ token, describe: 'rare' })] }
await assert.rejects(stream(large), /Unavailable|Malformed/)
assert.equal(sentCount, 2)
stop()
rmSync(dir, { recursive: true, force: true })

// The agent written for the run carries the protocol, and never a native tool.
for (const [toolProtocol, rules] of [[first.toolProtocol, /Request token: /], [undefined, /Never use tools/]]) {
  let agent
  const launch = (command, args, { cwd }) => {
    agent = readFileSync(join(cwd, '.agents', 'agents', args[2] + '.md'), 'utf8')
    throw new Error('not started')
  }
  await assert.rejects(Array.fromAsync(streamAgy({ model: 'gemini-4-neon-low', prompt: first.prompt, toolProtocol }, launch)), /not started/)
  assert.match(agent, /excludeDefaultComponents: true\ntools: \[\]\nmcpServers: \[\]/)
  assert.match(agent, rules)
}

// Reads are paged and older lookups shrink, as on the Claude route.
{
  const paged = { ...options(), tools: [{ name: 'read', parameters: { type: 'object', properties: { file_path: { type: 'string' }, limit: { type: 'integer' } }, required: ['file_path'] } }] }
  const turn = await agyTurn(paged)
  assert.equal(JSON.parse(turn.parse(request(turn, 'read', { file_path: 'a', limit: 450 })).arguments).limit, 450)
  for (let i = 0; i < 6; i++) {
    const call = turn.parse(request(turn, 'read', { file_path: `sample${i}` }))
    assert.equal(JSON.parse(call.arguments).limit, 120)
    settle(paged, call, 'x'.repeat(12000) + `end${i}`)
  }
  const replay = (await agyTurn(paged)).prompt[0].text
  assert.match(replay, /sample0/)
  assert.doesNotMatch(replay, /end[01]/)
  for (let i = 2; i < 6; i++) assert.ok(replay.includes(`end${i}`))
}

console.log('Antigravity harness: valid rounds, exact recoveries, refusals and dispatch OK')
