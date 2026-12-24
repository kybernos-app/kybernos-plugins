import assert from 'node:assert/strict'
import { claudeTurn } from './claude-tools.mjs'

const message = (role, kind, text, form) => ({ role, source: { kind, form }, content: [{ type: 'text', text }] })
const messages = [message('system', 'system-prompt', 'PRIVATE'), message('user', 'workspace', 'project rules', 'instructions'), message('developer', 'context', 'current folder', 'snapshot'), message('user', 'user', 'Test the build')]
const tool = name => ({ name, description: name, parameters: { type: 'object', properties: { value: { type: 'string' } }, required: ['value'] } })
const opts = { provider: 'claude-local', sessionId: 'session', tools: ['bash', 'edit', 'write', 'read_image', 'subagent', 'mcp__demo__check'].map(tool), messages }
const step = await claudeTurn(opts)
const shown = JSON.stringify(step.prompt)
assert.match(shown, /project rules/)
assert.match(shown, /current folder/)
assert.doesNotMatch(shown, /PRIVATE/)
const ask = (turn, name, args = { value: 'sample' }) => turn.parse(JSON.stringify({ token: turn.token, tool: name, args }))
for (const { name } of opts.tools) assert.equal(ask(step, name).name, name)
assert.throws(() => ask(step, 'bash', {}))
assert.throws(() => ask(step, 'other'))
const call = ask(step, 'read_image')
messages.push({ role: 'assistant', source: { kind: 'model', provider: 'claude-local' }, content: [call] })
const result = { ...message('tool', 'tool', 'observed'), toolCallId: call.id }
result.content.push({ type: 'image', attachment: { attachmentId: 'test' } })
messages.push(result)
const store = { readImageRequest: async () => ({ bytes: 1, data: Buffer.from('x'), mediaType: 'image/png', width: 1, height: 1 }) }
const next = await claudeTurn({ ...opts, tools: [tool('new_tool')] }, store)
assert.equal(next.prompt.at(-1).type, 'image')
assert.match(JSON.stringify(next.prompt), /observed/)
assert.throws(() => ask(next, 'bash'))
assert.equal(ask(next, 'new_tool').name, 'new_tool')
result.isError = true
assert.equal((await claudeTurn(opts)).parse, undefined)
result.toolCallId = 'mismatch'
await assert.rejects(claudeTurn(opts), /Unmatched/)

const readOptions = { ...opts, tools: [{ name: 'read' }], messages: messages.slice(0, 4) }
const read = ask(await claudeTurn(readOptions), 'read', { file_path: 'sample.txt' })
const answer = { ...message('tool', 'tool', 'Error: cannot read "/project/sample.txt": not found'), toolCallId: read.id, isError: true }
readOptions.messages.push({ role: 'assistant', source: { kind: 'model', provider: 'claude-local' }, content: [read] }, answer)
assert.match((await claudeTurn(readOptions)).toolProtocol, /Request token/)
answer.content[0].text += '\nPermission denied'
assert.equal((await claudeTurn(readOptions)).parse, undefined)
answer.isError = false
answer.content[0].text = 'PRIVATE FILE CONTENT'
readOptions.messages.push(message('user', 'user', 'continue'))
const resumed = JSON.stringify((await claudeTurn(readOptions)).prompt)
assert.match(resumed, /sample\.txt/)
assert.doesNotMatch(resumed, /PRIVATE FILE CONTENT/)

for (const [kind, form] of [['subagent-settled', 'notice'], ['agent-message', 'relay']]) {
  const notice = message('user', kind, 'CHILD_RESULT_19', form)
  notice.source.senderSessionId = 'child'
  const options = { ...opts, messages: [...messages.slice(0, 4), notice] }
  const turn = await claudeTurn(options)
  assert.match(turn.prompt[0].text, /CHILD_RESULT_19/)
  assert.equal(turn.prompt.at(-1).text, 'Test the build')
  delete notice.source.senderSessionId
  assert.doesNotMatch(JSON.stringify((await claudeTurn(options)).prompt), /CHILD_RESULT_19/)
}

const task = message('user', 'agent-message', '[worker deepseek] Inspect the fixture', 'relay')
const child = { ...opts, messages: [messages[0], task], tools: [tool('read')] }
await assert.rejects(claudeTurn(child), /Direct Claude chat/)
task.source.senderSessionId = 'parent'
const delegated = await claudeTurn(child)
assert.equal(delegated.direct, undefined)
assert.equal(ask(delegated, 'read').name, 'read')
assert.throws(() => ask(delegated, 'bash'))
await assert.rejects(claudeTurn({ ...child, messages: [task] }), /Direct Claude chat/)
