// « Try on past requests »: what was asked and answered in a conversation, which ones a trial takes, and what the agent is told.  node packages/kybernos-plugin/test-agent-trial.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { pick, requestsOf, trialPrompt, trialSystem } from './agent-trial.mjs'

const T = (...t) => t.map((text) => ({ type: 'text', text }))
const ask = (text, at = 1, source = { kind: 'user' }) => ({ type: 'user/message', time: at, data: { source, content: T(text) } })
const say = (text) => ({ type: 'assistant/message', data: { message: { content: T(text) } } })
const tool = { type: 'tool/call', data: { name: 'read' } }

test('the answer is what was said after the last action, and only a person asks', () => {
  const l = requestsOf([ask('How much for two city bikes?', 5), say('I look.'), tool, say('900 each.'), say('Shall I write the quote?'), ask('<system-reminder>', 6, { kind: 'runtime-context', form: 'snapshot' }), ask('Yes please, by email today', 7), say('Written.')])
  assert.deepEqual(l.map((x) => [x.at, x.question, x.answer, x.before.length]), [[5, 'How much for two city bikes?', '900 each.\n\nShall I write the quote?', 0], [7, 'Yes please, by email today', 'Written.', 2]])
})
test('a request without an answer, or too short to mean anything alone, is not tried; a short one still tells the next what was said', () => {
  const l = requestsOf([ask('Hello'), say('Hi.'), ask('Is the workshop open on Saturday?'), say('Yes.'), ask('And one nobody answered')])
  assert.deepEqual(l.map((x) => x.question), ['Is the workshop open on Saturday?'])
  assert.deepEqual(l[0].before.map((x) => x.text), ['Hello', 'Hi.'])
})
test('a member: the task of its lead, without the sentences of the engine', () => {
  const e = { type: 'user/message', time: 3, data: { source: { kind: 'agent-message', form: 'relay' }, content: T('Agent lead sent a message: ', 'Write the page of the new bike', 'Your final answer is delivered automatically if your parent is still online.') } }
  assert.equal(requestsOf([e, say('Done.')], { member: true })[0].question, 'Write the page of the new bike')
  assert.deepEqual(requestsOf([e, say('Done.')]), [])
})
test('the latest first, two of one conversation at most, no question twice', () => {
  const q = (question, at) => ({ question, at })
  assert.deepEqual(pick([[q('a', 1), q('b', 2), q('c', 3)], [q('C', 9), q('d', 4)]]).map((x) => x.at), [4, 3, 2])
  assert.equal(pick(Array.from({ length: 9 }, (_, i) => [q('q' + i, i)])).length, 5)
})
test('the agent is told who it is, what it learned, and that nothing is sent', () => {
  const role = { id: 'nora', prompt: 'You are warm.' }
  const s = trialSystem({ name: 'Nora', mission: 'Answer customers', roles: [role] }, role, ['Returns are 14 days.'])
  for (const w of ['« Nora »', 'Answer customers', 'You are warm.', '- Returns are 14 days.', 'nothing is sent', 'no tool']) assert.ok(s.includes(w), w)
  // Too many lessons: the latest stay.
  const many = trialSystem({ name: 'Nora', mission: '', roles: [role] }, role, Array.from({ length: 40 }, (_, i) => 'L' + i + ' ' + 'x'.repeat(400)))
  assert.ok(many.includes('L39 ') && !many.includes('L0 '))
  assert.match(trialPrompt({ question: 'And two?', before: [{ role: 'user', text: 'One bike?' }, { role: 'assistant', text: '900.' }] }), /They: One bike\?\nYou: 900\.\n\nThe request to answer now:\nAnd two\?$/)
})
