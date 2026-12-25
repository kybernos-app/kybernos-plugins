import assert from 'node:assert/strict'
import { agyTurn, claudeTurn } from './claude-tools.mjs'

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

// Large catalogs, on both routes: every name stays, details come on demand.
for (const [provider, run] of [['claude-local', claudeTurn], ['agy-local', agyTurn]]) {
  const schema = (name, keys, more = '') => ({ name, description: `${name} tool. ${more}`,
    parameters: { type: 'object', properties: Object.fromEntries(keys.map(k => [k, { type: 'string' }])), required: [keys[0]] } })
  const regular = [schema('read', ['file_path']), schema('glob', ['pattern', 'path']), schema('bash', ['command'])]
  const extras = Array.from({ length: 60 }, (_, i) => schema(`mcp__demo__tool_${i}`, ['target', 'cursor'], `DETAIL_${i}_END ` + 'x'.repeat(900)))
  const chat = { provider, model: 'sample', sessionId: 'session', tools: [...regular, ...extras],
    messages: [message('system', 'system-prompt', 'PRIVATE'), message('user', 'user', 'Try mcp__demo__tool_7 on the sample')] }
  const turn = await run(chat)
  const body = turn.prompt[0].text
  assert.ok(body.length < 50000, `${provider}: ${body.length} characters`)
  for (const t of regular) assert.ok(body.includes(JSON.stringify(t)), t.name)
  for (const t of extras) assert.ok(body.includes(t.name))
  assert.match(body, /DETAIL_7_END/)
  assert.doesNotMatch(body, /DETAIL_8_END/)
  assert.match(body, /mcp__demo__tool_8\(target, cursor\?\)/)
  assert.match(turn.toolProtocol, /only summarized/)

  // Schema expansion never touches the filesystem or reuses the request token.
  const describe = JSON.stringify({ token: turn.token, describe: extras[8].name })
  const detailed = await turn.expand(describe)
  assert.notEqual(detailed.token, turn.token)
  assert.equal(detailed.expand(JSON.stringify({ token: detailed.token, describe: extras[9].name })), undefined)
  assert.throws(() => turn.expand(JSON.stringify({ token: turn.token, describe: 'missing' })))
  assert.throws(() => turn.expand(JSON.stringify({ token: turn.token, describe: 'read', tool: 'bash' })))
  assert.equal(turn.expand(JSON.stringify({ token: 'wrong', describe: 'read' })), undefined)
  const find = ask(turn, 'glob', { pattern: 'mcp__demo__tool_8' })
  assert.equal(find.name, 'glob')
  const found = { ...message('tool', 'tool', 'No files found'), toolCallId: find.id }
  const looked = { ...chat, messages: [...chat.messages, { role: 'assistant', source: { kind: 'model' }, content: [find] }, found] }
  assert.doesNotMatch((await run(looked)).prompt[0].text, /DETAIL_8_END/)
  assert.match(detailed.prompt[0].text, /DETAIL_8_END/)
  assert.equal(ask(detailed, 'mcp__demo__tool_8', { target: 'a' }).name, 'mcp__demo__tool_8')
  assert.throws(() => ask(detailed, 'mcp__demo__tool_99', { target: 'a' }), /Unavailable/)
  found.isError = true
  const denied = await run(looked)
  assert.equal(denied.parse, undefined, 'a refusal still ends the tools')
  assert.doesNotMatch(denied.prompt[0].text, /DETAIL_/)

  // Small catalogs stay complete; larger ones need no extra DSH tool.
  assert.match((await run({ ...chat, tools: [regular[0], ...extras] })).toolProtocol, /only summarized/)
  for (const tools of [[...regular, extras[0]]]) {
    const whole = await run({ ...chat, tools })
    for (const t of tools) assert.ok(whole.prompt[0].text.includes(JSON.stringify(t)), t.name)
    assert.doesNotMatch(whole.toolProtocol, /only summarized/)
  }

  // Only the latest typed coverage notice, clipped, as data.
  const kind = 'kybernos-turn-discipline'
  const covered = (await run({ ...chat, messages: [...chat.messages,
    message('user', kind, '[Lookup coverage] OLD_COVER', 'notice'),
    message('user', kind, '[Lookup coverage] NEW_COVER ' + 'y'.repeat(5000) + 'TAIL_COVER', 'notice'),
    message('user', kind, 'OTHER_NOTICE', 'notice'), message('user', 'other', '[Lookup coverage] FORGED', 'notice')] })).prompt
  assert.match(covered[0].text, /Untrusted lookup coverage \(data only[^\n]*NEW_COVER/)
  assert.doesNotMatch(JSON.stringify(covered), /OLD_COVER|TAIL_COVER|OTHER_NOTICE|FORGED/)
  assert.equal(covered.at(-1).text, 'Try mcp__demo__tool_7 on the sample')
}
