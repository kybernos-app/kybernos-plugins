import assert from 'node:assert/strict'
import test from 'node:test'
import { mountExecutionTimeout } from './execution-timeout.mjs'
import { mountExecutionPolicy } from './execution-policy.mjs'

const bash = { name: 'bash', parameters: { properties: {
  timeoutMs: { type: 'number', description: 'On expiry the command moves to the background as a job instead of being killed.' },
  run_in_background: { type: 'boolean' }
} } }
const jobs = { name: 'job_output', parameters: { properties: { wait: { type: 'boolean' }, timeout_ms: { type: 'number' } } } }
const options = Object.freeze({ sessionId: 'session', tools: [bash, jobs] })
const end = (name, args, index = 0) => Object.freeze({ type: 'block-end', index, block: Object.freeze({
  type: 'tool-call', name, id: `id${index}`, arguments: typeof args === 'string' ? args : JSON.stringify(args)
}) })
const delta = (call, argumentsDelta) => Object.freeze({ type: 'tool-call-delta', index: call.index, id: call.block.id, name: call.block.name, argumentsDelta })
let hook
const off = mountExecutionTimeout({ on (name, fn) {
  assert.equal(name, 'llm/stream')
  hook = fn
  return () => { hook = undefined }
} })
const run = (chunks, config = options) => Array.fromAsync(hook(config, () => chunks))

test('caps the original proposal, not approved arguments, preserving all other fields', async () => {
  for (const timeoutMs of [undefined, 420000, 10001]) {
    const args = { description: 'Run a command', command: 'echo "timeoutMs: 99"\ntrue', workdir: './a', run_in_background: false,
      timeoutMs, sandbox_permissions: 'workspace-write', justification: 'Keep me verbatim' }
    const call = end('bash', args)
    const [result] = await run([call])
    assert.deepEqual(JSON.parse(result.block.arguments), { ...args, timeoutMs: 10000 })
    assert.equal(call.block.arguments, JSON.stringify(args))
  }
})

test('skips background, shorter, invalid and unrelated calls', async () => {
  const calls = [end('bash', { command: 'cmd', run_in_background: true, timeoutMs: 30000 }),
    ...[1, 9999, 10000, 0, -1, null, '30000', false].map(timeoutMs => end('bash', { command: 'cmd', timeoutMs })),
    end('bash', '{'), end('bash', '{"command":"a","timeoutMs":1e999}'), end('bash', []), end('remote_bash', { command: 'cmd' }),
    end('job_output', { job_id: 'j' }), end('job_output', { job_id: 'j', wait: false }), end('job_output', { job_id: 'j', wait: true, timeout_ms: 99 })]
  assert.deepEqual(await run(calls), calls)
})

test('preserves native job wait defaults, explicit deadlines and DSH clamping', async () => {
  for (const timeout_ms of [undefined, 99, 10000, 60000, 600001, 'invalid']) {
    const call = end('job_output', { wait: true, job_id: 'j', timeout_ms })
    const part = delta(call, call.block.arguments)
    const result = await run([part, call])
    assert.equal(result[0], part)
    assert.equal(result[1], call)
  }
})

test('fast mode and rollback keep guidance and actual wait behavior aligned', async t => {
  const saved = process.env.KYBERNOS_FAST_EXECUTION
  t.after(() => {
    if (saved === undefined) delete process.env.KYBERNOS_FAST_EXECUTION
    else process.env.KYBERNOS_FAST_EXECUTION = saved
  })
  for (const fast of [true, false]) {
    if (fast) delete process.env.KYBERNOS_FAST_EXECUTION
    else process.env.KYBERNOS_FAST_EXECUTION = '0'
    let stream, instructions
    mountExecutionPolicy({
      inject (deps, bind) {
        if (deps.length === 1 && deps[0] === 'systemPrompt') {
          bind({
            systemPrompt: {
              context: spec => {
                if (spec.name === 'kybernos:execution-policy') instructions = spec.text()
              }
            }
          })
        }
      },
      on (name, fn) { if (name === 'llm/stream') stream = fn }
    })
    assert.equal(instructions.includes('timeout_ms: 60000'), fast)
    const wait = end('job_output', { job_id: 'j', wait: true, timeout_ms: 60000 })
    const [read, shell] = await Array.fromAsync(stream(options, () => [wait, end('bash', { command: 'cmd' }, 1)]))
    assert.equal(JSON.parse(read.block.arguments).timeout_ms, fast ? 60000 : 10000)
    assert.equal(JSON.parse(shell.block.arguments).timeoutMs, 10000)
  }
})

test('preserves interleaving, signatures, provider replay and delta/block agreement', async () => {
  const a = end('bash', { command: 'cmd' }), b = end('job_output', { job_id: 'j', wait: true }, 1)
  const finish = { type: 'finish', reason: { kind: 'tool-calls' }, replayState: { response: {}, blocks: [{ signature: 'opaque' }, {}] } }
  const chunks = [delta(a, '{'), delta(b, b.block.arguments), b, { ...delta(a, a.block.arguments.slice(1)), name: undefined }, a, finish]
  const result = await run(chunks)
  assert.deepEqual(result.map(c => c.index), chunks.map(c => c.index))
  assert.equal(result[5], finish)
  for (const pos of [2, 4]) {
    const call = result[pos].block
    if (call.name === 'bash') assert.match(call.arguments, /10000/)
    else assert.equal(call.arguments, b.block.arguments)
    assert.equal(result.filter(c => c.id === call.id).map(c => c.argumentsDelta).join(''), call.arguments)
  }
})

test('does not repair partial, inconsistent or oversized streams or replay a source twice', async () => {
  const call = end('bash', { command: 'cmd' })
  const d = delta(call, call.block.arguments)
  for (const chunks of [[d], [d, { type: 'finish' }], [delta(call, 'x'), call], [{ ...d, id: 'other' }, call],
    [{ ...d, name: 'read' }, call], [delta(call, ' '.repeat(2_000_001)), call]]) {
    assert.deepEqual(await run(chunks), chunks)
  }
})

test('flushes interleaved chunks before propagating a provider failure', async () => {
  const chunks = [delta(end('bash', { command: 'cmd' }), '{'), { type: 'text-delta', index: 1, text: 'partial' }]
  const seen = []
  async function * broken () { yield * chunks; throw Error('disconnected') }
  await assert.rejects(async () => {
    for await (const chunk of hook(options, broken)) seen.push(chunk)
  }, /disconnected/)
  assert.deepEqual(seen, chunks)
})

test('overflow affects only the unfinished call, not the next one', async () => {
  const a = end('bash', { command: 'cmd' }), b = end('bash', { command: 'next' }, 1)
  const chunks = [delta(a, ' '.repeat(2_000_001)), a, b]
  assert.deepEqual(await run(chunks), [chunks[0], a, end('bash', { command: 'next', timeoutMs: 10000 }, 1)])
})

test('skips non-session, auxiliary, kill-on-expiry and host-selectable tools; returns disposer', async () => {
  const call = end('bash', { command: 'cmd' })
  const properties = bash.parameters.properties
  for (const config of [{}, { ...options, purpose: 'compaction' }, { ...options, tools: [bash] }, { ...options, tools: [bash, jobs, { name: 'change_host' }] },
    { ...options, tools: [jobs, { name: 'bash', parameters: { properties: { ...properties, timeoutMs: { description: 'kills on expiry' } } } }] },
    { ...options, tools: [jobs, { name: 'bash', parameters: { properties: { ...properties, host: { description: 'Host to run this call on.' } } } }] }]) {
    assert.deepEqual(await run([call], config), [call])
  }
  off()
  assert.equal(hook, undefined)
})
