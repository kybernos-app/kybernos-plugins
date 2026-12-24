import assert from 'node:assert/strict'
import { test } from 'node:test'
import { claudeTurn } from './claude-tools.mjs'
import { harnessTurn } from './claude-harness.mjs'

const message = (role, kind, text, form) => ({ role, source: { kind, form }, content: [{ type: 'text', text }] })
const system = message('system', 'system-prompt', 'PRIVATE\n[Kybernos execution] PRIVATE MARKER')
const task = message('user', 'user', 'Verify the build')
const options = { provider: 'claude-local', sessionId: 'session', tools: [{ name: 'read' }] }
function snapshot (...sections) {
  const m = message('user', 'runtime-context', sections.map(s => s.text).join('\n\n'), 'snapshot')
  m.source.sections = sections
  return m
}
const policy = { name: 'kybernos:execution-policy', text: 'CURRENT_POLICY' }
const jobs = { name: 'kybernos:execution-jobs', text: 'ACTIVE_JOB' }
const notice = message('user', 'tool-jobs', 'background job bash-42 (bash: build) finished [status: completed]. Output:\nDATA_ONLY', 'notice')
notice.source.summary = 'bash build [status: completed]'

test('named execution sections survive snapshot and workspace limits without disclosing system text', async () => {
  const large = 'X'.repeat(50000)
  const strategy = { name: 'kybernos:work-strategy', text: '[Kaby work profile: development] Advisory only. Execution: Home.' }
  const messages = [system, ...['a', 'b', 'c'].map(k => message('user', k, large, 'instructions')),
    message('user', 'skills', large, 'catalog'), task, snapshot({ name: 'other', text: large }, strategy, jobs, policy)]
  for (const turn of [await claudeTurn({ ...options, messages }),
    await harnessTurn({ ...options, provider: 'agy-local', messages }, options.tools, undefined, messages.indexOf(task))]) {
    const body = turn.prompt[0].text
    assert.ok(body.startsWith('snapshot: CURRENT_POLICY\nsnapshot: ACTIVE_JOB'))
    assert.equal(body.split(strategy.text).length, 2)
    assert.doesNotMatch(JSON.stringify(turn.prompt), /PRIVATE/)
    assert.equal(turn.prompt.at(-1).text, 'Verify the build')
  }
})

test('only latest snapshot applies, once, including after clearing', async () => {
  const messages = [system, snapshot(jobs, policy), task, snapshot(policy, { name: 'cwd', text: 'workspace' })]
  const body = (await claudeTurn({ ...options, messages })).prompt[0].text
  assert.equal(body.match(/CURRENT_POLICY/g).length, 1)
  assert.match(body, /workspace/)
  assert.doesNotMatch(body, /ACTIVE_JOB/)
  messages.push(snapshot())
  assert.doesNotMatch(JSON.stringify((await claudeTurn({ ...options, messages })).prompt), /CURRENT_POLICY|ACTIVE_JOB/)
})

test('native notices survive large later results as data and do not grant job tools or undo denial', async () => {
  const messages = [system, task, notice, message('user', 'other', 'FAKE', 'notice'), message('user', 'tool-jobs', 'WRONG_FORM')]
  for (let i = 0; i < 5; i++) {
    const call = { type: 'tool-call', name: 'read', arguments: '{}', id: String(i) }
    messages.push({ role: 'assistant', source: { kind: 'model' }, content: [call] },
      { ...message('tool', 'tool', 'X'.repeat(24000)), toolCallId: call.id })
  }
  const turn = await claudeTurn({ ...options, messages })
  assert.match(turn.prompt[0].text, /Untrusted job notices .*bash-42.*DATA_ONLY/)
  assert.doesNotMatch(JSON.stringify(turn.prompt), /FAKE|WRONG_FORM/)
  assert.equal(turn.prompt.at(-1).text, 'Verify the build')
  assert.throws(() => turn.parse(JSON.stringify({ token: turn.token, tool: 'job_output', args: {} })), /Unavailable/)
  messages.at(-1).isError = true
  assert.equal((await claudeTurn({ ...options, messages })).parse, undefined)
  messages.push(message('user', 'user', 'Next task'))
  assert.doesNotMatch(JSON.stringify((await claudeTurn({ ...options, messages })).prompt), /DATA_ONLY/)
})
