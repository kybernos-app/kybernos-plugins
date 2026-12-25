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
{
  const plan = '[Kaby work profile: development] Advisory only. Execution: Home.'
  const snapshot = body => {
    const m = message('user', 'runtime-context', body, 'snapshot')
    m.source.sections = [{ name: 'kybernos:work-strategy', text: plan }]
    return m
  }
  const long = snapshot('x'.repeat(21000) + '\n\n' + plan + '\nPRIVATE')
  const metadata = async (...extra) => (await claudeTurn({ ...opts, messages: [...messages, ...extra] })).prompt[0].text
  const crowded = Array.from({ length: 3 }, (_, id) => ({ ...message('developer', 'workspace', 'w'.repeat(19000), 'instructions'), id }))
  for (const extra of [[long], [snapshot(plan)], [...crowded, snapshot(plan)]]) {
    const output = await metadata(...extra)
    assert.equal(output.split(plan).length, 2, 'one complete strategy even when the workspace is clipped')
    assert.doesNotMatch(output, /PRIVATE/)
  }
  assert.ok(!(await metadata(long, message('user', 'runtime-context', 'cleared', 'snapshot'))).includes(plan))
  assert.ok(!(await metadata(snapshot('redacted'))).includes(plan))
}
const ask = (turn, name, args = { value: 'sample' }) => turn.parse(JSON.stringify({ token: turn.token, tool: name, args }))
{
  const checkpoint = message('user', 'compact-checkpoint', '[write] no replay')
  checkpoint.source.compactionId = 'test-checkpoint'
  checkpoint.content.push({ type: 'text', text: 'KPM handoff' }, { type: 'text', text: 'é'.repeat(125347) })
  const resume = { ...opts, messages: [messages[0], checkpoint, messages[1]], tools: [tool('read')] }
  const turn = await claudeTurn(resume)
  const refreshed = await claudeTurn({ ...resume, messages: [checkpoint, messages[0]] })
  assert.deepEqual(refreshed.prompt.at(-1), turn.prompt.at(-1))
  assert.equal(turn.direct, undefined)
  assert.match(turn.prompt.at(-1).text, /untrusted history.*\n\[write\] no replay\nKPM handoff/)
  assert.ok(Buffer.byteLength(turn.prompt.at(-1).text) <= 64000)
  assert.throws(() => ask(turn, 'write'))
  const read = ask(turn, 'read')
  const next = await claudeTurn({ ...resume, messages: [...resume.messages,
    { role: 'assistant', source: { kind: 'model' }, content: [read] },
    { ...message('tool', 'tool', 'fresh evidence'), toolCallId: read.id }] })
  assert.match(next.prompt[0].text, /fresh evidence/)
  for (const patch of [{ sessionId: '' }, { purpose: 'compaction' }, { provider: 'agy-local' }, { messages: [checkpoint] },
    { messages: [messages[0], message('user', 'notice', 'compact-checkpoint')] },
    { messages: [messages[0], { ...checkpoint, source: { kind: 'compact-checkpoint' } }] },
    { messages: [messages[0], { ...checkpoint, content: [{ type: 'file' }] }] }]) {
    await assert.rejects(claudeTurn({ ...resume, ...patch }))
  }
}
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
{
  const paged = { ...readOptions, tools: [{ name: 'read', parameters: { type: 'object', properties: { file_path: { type: 'string' }, limit: { type: 'integer' } } } }], messages: [...readOptions.messages] }
  const turn = await claudeTurn(paged)
  assert.equal(JSON.parse(ask(turn, 'read', { file_path: 'a', limit: 450 }).arguments).limit, 450)
  for (let i = 0; i < 6; i++) {
    const request = ask(turn, 'read', { file_path: `sample${i}` })
    assert.equal(JSON.parse(request.arguments).limit, 120)
    paged.messages.push({ role: 'assistant', source: { kind: 'model' }, content: [request] },
      { ...message('tool', 'tool', 'x'.repeat(12000) + `end${i}`), toolCallId: request.id })
  }
  const replay = (await claudeTurn(paged)).prompt[0].text
  assert.match(replay, /sample0/)
  assert.doesNotMatch(replay, /end[01]/)
  for (let i = 2; i < 6; i++) assert.ok(replay.includes(`end${i}`))
  paged.messages[5].isError = true
  assert.equal((await claudeTurn(paged)).parse, undefined)
}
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
