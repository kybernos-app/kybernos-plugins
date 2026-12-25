import assert from 'node:assert/strict'
import { mountTurnDiscipline } from './turn-discipline.mjs'

const listeners = {}
const session = {}
const available = new Set(['subagent', 'timeline_tasks'])
const agent = { session, ctx: { get: () => ({ get: name => available.has(name) ? {} : undefined }) } }
const human = (text, rpcId = 'local') => ({ source: { kind: 'user', rpcId }, content: [{ type: 'text', text }] })
let turn = 0
mountTurnDiscipline({ on: (name, fn) => { listeners[name] = fn } }, { isChild: a => a.child, guidance: () => 'Private instructions: tasks tree' })
const event = (type, name) => listeners['session/event'](session, { type, data: { name } })
const call = name => event('tool/call', name)
async function enter(step, messages = [], kind = 'enter') {
  if (step === 1) turn++
  const result = await listeners['agent/pre-step']({ step, turn, agent, messages }, async () => ({ kind, messages, startsRequestSeries: true }))
  assert.equal(result.startsRequestSeries, true)
  assert.equal(result.kind, kind)
  const extra = result.messages.slice(messages.length)
  assert.ok(extra.length <= 1)
  return extra[0]?.content[0].text || ''
}
const request = [human('Audit')]
assert.match(await enter(1, request), /before the first call/)
call('read')
const check = await enter(2)
assert.match(check, /Timeline/)
assert.match(check, /dedicated thread/)
assert.doesNotMatch(check, /Private instructions/)
assert.equal(await enter(3), '')
await enter(1, request); call('timeline_tasks'); call('send_message')
assert.equal(await enter(2), '')
await enter(1, [human('Sans délégation')]); call('read')
assert.doesNotMatch(await enter(2), /thread/)
await enter(1, [human('No timeline')]); call('read')
assert.doesNotMatch(await enter(2), /Timeline/)
await enter(1, request); call('workflow'); available.delete('timeline_tasks')
assert.equal(await enter(2), '')
await enter(1, request); call('read'); event('turn/end')
assert.equal(await enter(2), '')
await enter(1, request); call('read')
assert.equal(await enter(2, [human('stop')]), '')
assert.equal(await enter(3), '')
assert.equal(await enter(1, request, 'reject'), '')
assert.equal(await enter(1, [human('No reminders')]), '')
assert.equal(await enter(1, [human('Audit', 'kb-task-test')]), '')
assert.equal(await enter(1, [{ source: { kind: 'automation' } }]), '')
agent.child = true
assert.equal(await enter(1, request), '')
agent.child = false
const lookup = (step, path = 'src/a.js', offset = 1, isError = false) => {
  const callId = `c${step}`
  const emit = (type, data) => listeners['session/event'](session, { type, data: { turn, step, ...data } })
  emit('tool/call', { callId, name: 'read', arguments: JSON.stringify({ file_path: path, offset }) })
  emit('tool/result', { message: { role: 'tool', toolCallId: callId, isError, content: [{ type: 'text',
    text: `<content>\n${offset}: private data\n${offset + 1}: more\n</content>` }] } })
}
await enter(1, request)
lookup(1); await enter(2); lookup(2, 'src/a.js', 3)
assert.equal(await enter(3), '')
lookup(3, 'bad\npath'); const hint = await enter(4)
assert.match(hint, /^\[Lookup coverage\]/)
assert.ok(hint.includes('["src/a.js",[[1,4]]]'))
assert.doesNotMatch(hint, /private data|bad|Timeline/)
let hints = 1
for (let i = 4; i <= 16; i++) { lookup(i); if (await enter(i + 1)) hints++ }
assert.equal(hints, 3)
await enter(1, request); lookup(1); await enter(2); lookup(2)
assert.match(await enter(3), /Lookup coverage/)
listeners['session/event'](session, { type: 'tool/call', data: { turn, step: 3, name: 'edit' } })
for (let i = 4; i <= 6; i++) lookup(i, 'other.js', 1, true)
assert.doesNotMatch(await enter(7), /src\/a|other\.js/)
await enter(1, [human('No reminders')]); lookup(1); lookup(2); lookup(3)
assert.equal(await enter(4), '')
