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
