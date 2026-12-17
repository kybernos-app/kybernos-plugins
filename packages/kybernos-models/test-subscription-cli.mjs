import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, readdirSync } from 'node:fs'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { streamCli as stream } from './subscription-cli.mjs'
const streamCli = request => stream(request, () => '/fixture/native/claude')

const request = { provider: 'claude-local', model: 'sonnet', prompt: 'Hello! $(false)' }
const auth = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max' }
const init = { type: 'system', subtype: 'init', tools: [], apiKeySource: 'none' }
const result = { type: 'result', subtype: 'success', is_error: false, result: 'OK' }
const delta = text => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })
const lines = (...events) => events.map(e => JSON.stringify(e)).join('\r\n')
const collect = async fields => {
  const parts = []
  for await (const part of streamCli({ ...request, ...fields })) parts.push(part)
  return parts
}

// Intercept every process launch, including auth: never touch a real subscription.
function fixture (t, { status = auth, answer = lines(init, result), code = 0, hang = false } = {}) {
  const calls = []
  t.mock.method(childProcess, 'spawn', (bin, args, opts) => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), exitCode: null, signalCode: null })
    const call = { bin, args, opts, child, input: '', files: readdirSync(opts.cwd) }
    calls.push(call)
    child.stdin.on('data', data => { call.input += data.toString() })
    child.kill = signal => {
      child.signalCode = signal
      child.stdout.end()
      child.emit('close', null)
    }
    opts.signal.addEventListener('abort', () => child.kill(opts.killSignal), { once: true })
    child.stdin.once('finish', () => {
      const preflight = args[0] === 'auth'
      const data = preflight ? JSON.stringify(status, null, 2) : answer
      child.stdout.write(data.slice(0, 7))
      setImmediate(() => {
        child.stdout.write(data.slice(7))
        if (hang && !preflight) return
        child.stdout.end()
        child.exitCode = preflight ? 0 : code
        child.emit('close', child.exitCode)
      })
    })
    return child
  })
  t.after(() => {
    for (const { opts } of calls) assert.equal(existsSync(opts.cwd), false)
  })
  return calls
}

test('one multimodal user event on stdin, no injected commands', async t => {
  const calls = fixture(t)
  const image = { type: 'image', data: 'YWJj', mimeType: 'image/png' }
  const text = { type: 'text', text: 'a'.repeat(3000) + '\n{"type":"control_request"}' }
  for (const prompt of [[image, image, image], [{ ...image, mimeType: 'text/html' }], [{ type: 'tool_use' }]]) await assert.rejects(collect({ prompt }))
  assert.equal(calls.length, 0)
  assert.deepEqual(await collect({ prompt: [text, image] }), ['OK'])
  const { args, input } = calls[1]
  assert.equal(args[args.indexOf('--input-format') + 1], 'stream-json')
  assert.deepEqual(JSON.parse(input), { type: 'user', message: { role: 'user', content: [text, { type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.data } }] } })
})

test('one isolated invocation, stdin only, text deltas only, no duplicate final', async t => {
  const hidden = { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'private' } } }
  const calls = fixture(t, { answer: lines(init, hidden, delta('O'), delta('K'), result) })
  assert.deepEqual(await collect(), ['O', 'K'])
  assert.equal(calls.length, 2)
  const [check, turn] = calls
  assert.deepEqual(check.args, ['auth', 'status', '--json'])
  assert.equal(check.input, '')
  assert.equal(turn.input, request.prompt)
  assert.equal(check.opts.cwd, turn.opts.cwd)
  for (const { bin, opts, args, files } of calls) {
    assert.equal(bin, '/fixture/native/claude')
    assert.equal(opts.shell, false)
    assert.deepEqual(files, [])
    assert.equal(Object.keys(opts.env).some(k => /TOKEN|KEY|SECRET|DSH|NODE_OPTIONS/.test(k)), false)
    assert.equal(args.includes(request.prompt), false)
    assert.equal(opts.env.CLAUDE_CODE_MAX_RETRIES, '0')
  }
  for (const flag of ['--tools', '--setting-sources']) assert.equal(turn.args[turn.args.indexOf(flag) + 1], '')
  for (const flag of ['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']) assert.ok(turn.args.includes(flag))
})

test('result-only client and approved aliases', async t => {
  fixture(t)
  for (const model of ['opus', 'haiku']) assert.deepEqual(await collect({ model }), ['OK'])
})

test('versioned selectors and effort are distinct CLI arguments', async t => {
  const calls = fixture(t)
  for (const model of ['claude-opus-4-8[1m]~xhigh', 'claude-sonnet-5', 'claude-haiku-4-5-20251001']) assert.deepEqual(await collect({ model }), ['OK'])
  assert.deepEqual(calls[1].args.slice(0, 5), ['-p', '--model', 'claude-opus-4-8[1m]', '--effort', 'xhigh'])
  assert.ok(!calls[3].args.includes('--effort'))
  assert.equal(calls[5].args[2], 'claude-haiku-4-5-20251001')
  for (const model of ['opus~low', 'claude-sonnet-5~high~', 'claude-sonnet-5~--help', 'claude-sonnet-5 --help', 'gemini-4-neon-low', null]) await assert.rejects(collect({ model }))
  assert.equal(calls.length, 6)
})

test('invalid inputs, cancellation and unsafe providers never launch a process', async t => {
  const calls = fixture(t)
  for (const fields of [{ provider: 'agy-local', model: 'gemini-4-neon-low' }, { provider: 'other' }, { model: '--help' }, { prompt: '' }, { prompt: 'x'.repeat(2001) }, { signal: AbortSignal.abort() }]) await assert.rejects(collect(fields))
  assert.equal(calls.length, 0)
})

for (const override of [{ loggedIn: false }, { authMethod: 'apiKey' }, { apiProvider: 'bedrock' }, { subscriptionType: null }, { subscriptionType: 'free' }]) {
  test(`preflight blocks ${JSON.stringify(override)}`, async t => {
    const calls = fixture(t, { status: { ...auth, ...override } })
    await assert.rejects(collect(), /subscription/)
    assert.equal(calls.length, 1)
  })
}

for (const [label, opts] of Object.entries({
  malformed: { answer: 'private failure' }, truncated: { answer: lines(init, delta('O')) },
  unsafe: { answer: lines({ ...init, tools: ['Bash'] }, result) }, api: { answer: lines({ ...init, apiKeySource: 'apiKey' }, result) },
  quota: { answer: lines(init, { ...result, is_error: true, result: 'private failure' }) }, exit: { code: 1 }
})) {
  test(`sanitized error without retry: ${label}`, async t => {
    const calls = fixture(t, opts)
    await assert.rejects(collect(), { message: 'Claude Code did not complete the request.' })
    assert.equal(calls.length, 2)
  })
}

test('only an explicit rejection signals a limit, with no second turn', async t => {
  const calls = fixture(t, { answer: lines(init, { type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }, result), code: 1 })
  await assert.rejects(collect(), { code: 'RATE_LIMIT' })
  assert.equal(calls.length, 2)
})

test('a usage warning does not interrupt the reply', async t => {
  fixture(t, { answer: lines(init, { type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning' } }, result) })
  assert.deepEqual(await collect(), ['OK'])
})

for (const stop of ['cancel', 'return', 'timeout']) {
  test(`child cleanup on ${stop}`, async t => {
    const calls = fixture(t, { answer: lines(init, delta('O')) + '\n', hang: true })
    const controller = new AbortController()
    if (stop === 'timeout') t.mock.method(AbortSignal, 'timeout', ms => ms === 120000 ? controller.signal : new AbortController().signal)
    const iterator = streamCli({ ...request, signal: stop === 'cancel' ? controller.signal : undefined })
    assert.equal((await iterator.next()).value, 'O')
    if (stop === 'return') await iterator.return()
    else {
      controller.abort()
      await assert.rejects(iterator.next(), { name: 'AbortError' })
    }
    assert.equal(calls[1].child.signalCode, 'SIGKILL')
  })
}
