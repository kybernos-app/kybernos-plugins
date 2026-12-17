import assert from 'node:assert/strict'
import { claudeTurn } from './claude-tools.mjs'

const options = text => ({
  provider: 'claude-local', sessionId: 'fixture',
  tools: ['read', 'edit', 'write', 'workflow', 'cloud_computer_task'].map(name => ({ name })),
  messages: [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] }]
})
const ask = (turn, tool, args) => turn.parse(JSON.stringify({ token: turn.toolProtocol.split('Request token: ')[1], tool, args }))
const add = (o, call, text, isError = false) => o.messages.push(
  { role: 'assistant', source: { kind: 'model' }, content: [call] },
  { role: 'tool', source: { kind: 'tool' }, toolCallId: call.id, isError, content: [{ type: 'text', text }] })
const o = options('[edit doc.md] Change title')
const args = { file_path: 'doc.md', old_string: 'Old', new_string: 'New\nTitle' }
const initial = await claudeTurn(o)
assert.throws(() => ask(initial, 'edit', args))
add(o, ask(initial, 'read', { file_path: 'doc.md' }), 'Old')
const next = await claudeTurn(o)
assert.throws(() => ask(next, 'edit', { ...args, file_path: 'other' }))
const edit = ask(next, 'edit', args)
assert.deepEqual(JSON.parse(edit.arguments), args)
add(o, edit, 'Success')
assert.equal((await claudeTurn(o)).parse, undefined)
const write = await claudeTurn(options('[write doc.md] Replace file'))
assert.equal(ask(write, 'write', { file_path: 'doc.md', content: 'first\nsecond' }).name, 'write')
for (const path of ['../foo', '/root', '.env', 'a/.git/config']) await assert.rejects(claudeTurn(options(`[write ${path}] Replace`)))
for (const [prefix, name] of [['worker deepseek', 'workflow'], ['cloud-team dev-team', 'cloud_computer_task']]) {
  const task = 'Review the spec; `return false`'
  const opts = options(`[${prefix}] ${task}`)
  await assert.rejects(claudeTurn({ ...opts, tools: [] }))
  const { direct } = await claudeTurn(opts)
  assert.equal(direct.name, name)
  const input = JSON.parse(direct.arguments)
  if (name === 'workflow') {
    assert.equal(input.args.task, task)
    assert.ok(!input.script.includes(task))
  } else assert.deepEqual(input, { team: 'dev-team', mission: task })
  add(opts, direct, 'fixture output')
  const final = await claudeTurn(opts)
  assert.equal(final.parse, undefined)
  assert.match(final.prompt.at(-1).text, /fixture output/)
}
