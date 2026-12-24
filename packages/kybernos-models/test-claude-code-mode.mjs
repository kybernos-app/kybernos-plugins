import assert from 'node:assert/strict'
import { claudeTurn } from './claude-tools.mjs'

const tools = [{ name: 'read' }, { name: 'bash', parameters: { properties: { description: {}, command: {}, sandbox_permissions: {}, run_in_background: {} }, required: ['description', 'command'] } }, { name: 'apply_patch', parameters: { properties: { input: {} }, required: ['input'] } }]
const user = text => ({ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
const opts = { provider: 'claude-local', sessionId: 'fixture', tools, messages: [user('[code] Test the project')] }
const ask = (turn, tool, args) => turn.parse(JSON.stringify({ token: turn.token, tool, args }))
const args = { description: 'Check the working directory', command: 'pwd' }
const t = await claudeTurn(opts)
assert.match(t.toolProtocol, /bash\(description, command\)/)
assert.throws(() => ask(t, 'bash', { command: 'pwd' }))
for (const key of ['sandbox_permissions', 'run_in_background', 'other']) assert.throws(() => ask(t, 'bash', { ...args, [key]: true }))
assert.throws(() => ask(t, 'subagent', {}))
const call = ask(t, 'bash', args)
assert.equal(call.name, 'bash')
const messages = [...opts.messages, { role: 'assistant', source: { kind: 'model' }, content: [call] }, { role: 'tool', source: { kind: 'tool' }, toolCallId: call.id, content: [{ type: 'text', text: 'project' }] }]
const next = await claudeTurn({ ...opts, messages })
assert.equal(ask(next, 'apply_patch', { input: '*** Begin Patch\n*** Add File: a\n+ok\n*** End Patch' }).name, 'apply_patch')
const normal = await claudeTurn({ ...opts, messages: [...messages, user('continue')] })
assert.throws(() => ask(normal, 'bash', args))
assert.throws(() => ask(normal, 'apply_patch', { input: 'x' }))
const hidden = await claudeTurn({ ...opts, tools: tools.slice(0, 1) })
assert.throws(() => ask(hidden, 'bash', args))
messages.at(-1).isError = true
assert.equal((await claudeTurn({ ...opts, messages })).parse, undefined)
