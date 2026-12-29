import assert from 'node:assert/strict'
import test from 'node:test'
import { mountExecutionJobs } from './execution-jobs.mjs'

function mountFixture () {
  let context
  let injectedNames
  mountExecutionJobs({
    inject (names, setup) {
      injectedNames = names
      setup({
        systemPrompt: {
          context (spec) {
            context = spec
          }
        }
      })
    }
  })
  return { context, injectedNames }
}

test('registers a static kybernos:execution-jobs section without requiring scope.jobs', () => {
  const { context, injectedNames } = mountFixture()
  assert.deepEqual(injectedNames, ['systemPrompt'])
  assert.ok(context)
  assert.equal(context.name, 'kybernos:execution-jobs')
  assert.equal(context.order, 20)
  assert.equal(context.interpolate, false)

  const text = context.text()
  assert.equal(typeof text, 'string')
  assert.ok(text.length > 0)
  assert.match(text, /^\[Kybernos execution\]/)
  assert.match(text, /\bjob_list\b/)
  assert.match(text, /\bjob_output\b/)
  assert.match(text, /busy-poll/i)
})

test('returns identical text across job states, agents, and model selections', () => {
  const { context } = mountFixture()
  const baseline = context.text()
  const states = [
    undefined,
    { agent: { id: 'a' }, modelSelection: 'codex' },
    { agent: { id: 'a' }, modelSelection: 'claude', jobState: 'registered' },
    { agent: { id: 'a' }, modelSelection: 'claude', jobState: 'running' },
    { agent: { id: 'a' }, modelSelection: 'claude', jobState: 'silent' },
    { agent: { id: 'a' }, modelSelection: 'claude', jobState: 'completed' },
    { agent: { id: 'b' }, modelSelection: 'gemini', jobs: [] }
  ]
  for (const input of states) {
    assert.equal(context.text(input), baseline)
  }
})

test('degrades safely when ctx or systemPrompt services are missing or throw', () => {
  assert.doesNotThrow(() => mountExecutionJobs(undefined))
  assert.doesNotThrow(() => mountExecutionJobs({}))
  assert.doesNotThrow(() => mountExecutionJobs({ inject: (_, setup) => setup({}) }))
  assert.doesNotThrow(() => mountExecutionJobs({
    inject () { throw new Error('inject unavailable') }
  }))
  assert.doesNotThrow(() => mountExecutionJobs({
    inject: (_, setup) => setup({
      systemPrompt: { context () { throw new Error('context unavailable') } }
    })
  }))
})
