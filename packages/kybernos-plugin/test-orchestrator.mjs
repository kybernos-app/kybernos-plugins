// Local orchestration contract, never a live model or remote execution test.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runTeam } from './orchestrator/run.mjs'
import { openCheckpointStore } from './orchestrator/checkpoint.mjs'

const scope = { tenant: 'demo', workspace: 'trial', user: 'tester', machine: 'local' }
const roles = ['maker', 'critic', 'editor'].map(id => ({ id, prompt: `Act as ${id}`, provider: 'fixture', model: 'offline' }))
const stage = (id, role, inputs = [], more = {}) => ({ id, roles: [role], inputs, mode: 'once', ...more })
const make = stage('make', 'maker')
const check = stage('check', 'critic', ['make'])
function fixture (t, topology, stages, extra = {}) {
  const store = openCheckpointStore(':memory:')
  t.after(() => store.close())
  return { team: { id: 'example', specVersion: '2', roles, topology, stages }, scope, store, runId: 'demo', objective: 'test',
    authorize: () => true, validate: ({ result }) => typeof result.output === 'string',
    execute: async ({ role }) => ({ output: role.id }), ...extra }
}

test('pool: bounded fanout and stable order, completed work is never replayed', async t => {
  let busy = 0; let high = 0; let calls = 0
  const options = fixture(t, 'pool', [{ ...make, roles: roles.map(r => r.id) }], { execute: async ({ role }) => {
    calls++; high = Math.max(high, ++busy); await new Promise(resolve => setImmediate(resolve)); busy--; return { output: role.id }
  } })
  const result = await runTeam(options)
  assert.equal(result.status, 'completed'); assert.equal(high, 2)
  assert.deepEqual(result.results.make, roles.map(r => r.id))
  assert.equal((await runTeam(options)).status, 'completed'); assert.equal(calls, 3)
  await assert.rejects(runTeam({ ...options, objective: 'different' }), /changed/)
})
test('pipeline: a decision is correlated to one question; else runs once', async t => {
  const opts = fixture(t, 'pipeline', [make, { ...check, when: 'needs review' }, stage('publish', 'editor', ['make'], { when: 'else' })], {
    decide: ({ answer }) => answer === 'no' ? false : undefined
  })
  const pending = await runTeam(opts)
  assert.equal(pending.status, 'waiting')
  assert.equal((await runTeam({ ...opts, answer: { id: 'wrong', text: 'no' } })).status, 'waiting')
  const done = await runTeam({ ...opts, answer: { id: pending.question.id, text: 'no' } })
  assert.equal(done.calls, 2); assert.deepEqual(done.results.check, []); assert.deepEqual(done.results.publish, ['editor'])
})
test('adversarial: critic gets the target, rejection stops downstream', async t => {
  const opts = fixture(t, 'adversarial', [make, { ...check, adversarial: true }, stage('final', 'editor', ['check'])], {
    execute: async ({ role, prompt }) => {
      if (role.id === 'critic') assert.deepEqual(JSON.parse(prompt).inputs.make, ['maker'])
      return { output: role.id }
    }, validate: ({ role }) => role.id !== 'critic'
  })
  const result = await runTeam(opts)
  assert.equal(result.status, 'failed'); assert.equal(result.calls, 2)
})
test('mapreduce: one item per invocation, stable reduction', async t => {
  const opts = fixture(t, 'mapreduce', [make, { ...check, mode: 'forEach' }, stage('reduce', 'editor', ['check'])], {
    execute: async ({ role, prompt }) => {
      const { inputs, item } = JSON.parse(prompt)
      return { output: role.id === 'maker' ? '{"items":[1,2,3]}' : role.id === 'critic' ? String(item) : inputs.check.join(':') }
    }
  })
  const result = await runTeam(opts)
  assert.equal(result.calls, 5); assert.deepEqual(result.results.reduce, ['1:2:3'])
})
test('loop: independent verdict resumes without replay, exhaustion is failure', async t => {
  const opts = fixture(t, 'loop', [make, { ...check, mode: 'untilConverged', loopBack: 'make', until: 'approved', maxRounds: 2 }], {
    decide: ({ answer }) => answer ? false : undefined
  })
  const first = await runTeam(opts)
  assert.equal(first.status, 'waiting'); assert.equal(first.calls, 2)
  const second = await runTeam({ ...opts, answer: { id: first.question.id, text: 'reject' } })
  assert.equal(second.status, 'waiting'); assert.equal(second.calls, 4)
  const final = await runTeam({ ...opts, answer: { id: second.question.id, text: 'reject' } })
  assert.equal(final.status, 'failed'); assert.equal(final.calls, 4)
})
test('no automatic replay of ambiguous external effects', async t => {
  const opts = fixture(t, 'pipeline', [make, check], { maxAttempts: 3, execute: async () => { throw new Error('lost receipt') } })
  assert.equal((await runTeam(opts)).status, 'blocked'); assert.equal((await runTeam(opts)).calls, 1)
})
test('retry only confirmed pre-dispatch failures; authorization always precedes dispatch', async t => {
  let count = 0
  const opts = fixture(t, 'pipeline', [make, check], { maxAttempts: 2, authorize: ({ role }) => role.id === 'maker', execute: async () => {
    if (++count === 1) throw Object.assign(new Error('offline'), { code: 'NOT_DISPATCHED' })
    return { output: 'ok' }
  } })
  const result = await runTeam(opts)
  assert.equal(result.status, 'blocked'); assert.equal(count, 2)
})
test('a second coordinator cannot take over an active run', async t => {
  let release
  const wait = new Promise(resolve => { release = resolve })
  const opts = fixture(t, 'pool', [make], { execute: async () => { await wait; return { output: 'done' } } })
  const first = runTeam(opts)
  assert.equal((await runTeam(opts)).reason, 'RECONCILE_OWNER')
  release(); assert.equal((await first).status, 'completed')
})
test('cancellation never starts a downstream stage', async t => {
  const ctrl = new AbortController()
  const opts = fixture(t, 'pipeline', [make, check], { signal: ctrl.signal, execute: async () => { ctrl.abort(); return { output: 'late' } } })
  const result = await runTeam(opts)
  assert.equal(result.status, 'cancelled'); assert.equal(result.calls, 1)
})
test('a non-cooperative executor times out and cannot be retried', async t => {
  const opts = fixture(t, 'pool', [make], { timeoutMs: 20, maxAttempts: 3, execute: () => new Promise(() => {}) })
  const guard = setTimeout(() => {}, 500)
  t.after(() => clearTimeout(guard))
  const result = await runTeam(opts)
  assert.equal(result.events.at(-1).reason, 'TIMEOUT'); assert.equal(result.calls, 1)
})
test('mismatched route fails closed', async t => {
  const opts = fixture(t, 'pool', [make], { execute: () => ({ output: 'bad', actualRoute: { provider: 'unapproved', model: 'offline' } }) })
  const result = await runTeam(opts)
  assert.equal(result.status, 'blocked'); assert.equal(result.events.at(-1).reason, 'ROUTE_MISMATCH')
})
test('a crash after the first result needs ownership proof and never replays it', async t => {
  const opts = fixture(t, 'pipeline', [make, check])
  const snapshot = opts.store
  let interrupted = false
  const store = { read: snapshot.read, save (...args) {
    const state = args[3]
    if (state.events.at(-1).type === 'stage-completed' && !interrupted) { interrupted = true; throw new Error('simulated shutdown') }
    return snapshot.save(...args)
  } }
  await assert.rejects(runTeam({ ...opts, store }), /shutdown/)
  assert.equal((await runTeam(opts)).reason, 'RECONCILE_OWNER')
  const calls = []
  const done = await runTeam({ ...opts, reconcile: ({ version }) => ({ version, ownerStopped: true }),
    execute: ({ role }) => { calls.push(role.id); return { output: 'ok' } } })
  assert.equal(done.status, 'completed'); assert.deepEqual(calls, ['critic'])
})
test('a validator cannot authorize replay after an effect', async t => {
  const opts = fixture(t, 'pool', [make], { maxAttempts: 3, validate () { throw Object.assign(new Error(), { code: 'NOT_DISPATCHED' }) } })
  const state = await runTeam(opts)
  assert.equal(state.calls, 1); assert.equal(state.status, 'blocked')
})
test('inactive branches do not execute descendants or bypass a check', async t => {
  const opts = fixture(t, 'pipeline', [make, { ...check, when: 'needed' }, stage('edit', 'editor', ['check']), stage('review', 'critic', ['edit'], { gate: true })], { decide: () => false })
  const state = await runTeam(opts)
  assert.equal(state.calls, 1); assert.equal(state.events.at(-1).reason, 'EMPTY_CHECK_INPUT')
})
test('a waiting decision can be cancelled without a reply', async t => {
  const opts = fixture(t, 'pipeline', [make, { ...check, when: 'needed' }])
  assert.equal((await runTeam(opts)).status, 'waiting')
  assert.equal((await runTeam({ ...opts, signal: AbortSignal.abort() })).status, 'cancelled')
})
