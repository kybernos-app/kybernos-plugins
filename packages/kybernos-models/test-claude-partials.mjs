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
const line = event => JSON.stringify(event) + '\n'
const lines = (...events) => events.map(line).join('')
const result = (text = 'Bonjour') => ({ type: 'result', subtype: 'success', is_error: false, result: text })
const streamEvent = event => ({ type: 'stream_event', event })
const thinkingStart = streamEvent({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } })
const thinkingDelta = thinking => streamEvent({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking } })
const signatureDelta = streamEvent({ type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'private-signature' } })
const textStart = streamEvent({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } })
const textDelta = text => streamEvent({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } })
const blockStop = streamEvent({ type: 'content_block_stop', index: 0 })

// Intercept every process launch: never touch a real subscription.
function fixture (t, { status = auth, answer = lines(init, result('OK')), code = 0, onTurn } = {}) {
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
      if (preflight) {
        const data = JSON.stringify(status, null, 2)
        child.stdout.write(data.slice(0, 7))
        setImmediate(() => {
          child.stdout.write(data.slice(7))
          child.stdout.end()
          child.exitCode = 0
          child.emit('close', 0)
        })
        return
      }
      if (onTurn) {
        onTurn(child, call)
        return
      }
      child.stdout.write(answer.slice(0, 7))
      setImmediate(() => {
        child.stdout.write(answer.slice(7))
        child.stdout.end()
        child.exitCode = code
        child.emit('close', code)
      })
    })
    return child
  })
  t.after(() => {
    for (const { opts } of calls) assert.equal(existsSync(opts.cwd), false)
  })
  return calls
}

const finish = (child, code = 0) => {
  child.stdout.end()
  child.exitCode = code
  child.emit('close', code)
}

const collect = async fields => {
  const parts = []
  for await (const part of streamCli({ ...request, ...fields })) parts.push(part)
  return parts
}

test('partial text is yielded immediately, once, before the process closes', async t => {
  const calls = fixture(t, {
    onTurn (child) {
      child.stdout.write(line(init))
      child.stdout.write(line(textStart))
      child.stdout.write(line(textDelta('Bon')))
    }
  })
  const iterator = streamCli({ ...request })
  assert.deepEqual(await iterator.next(), { value: 'Bon', done: false })
  const turn = calls[1]
  assert.ok(turn.args.includes('--include-partial-messages'))
  assert.equal(turn.args[turn.args.indexOf('--output-format') + 1], 'stream-json')
  turn.child.stdout.write(line(textDelta('jour')))
  assert.deepEqual(await iterator.next(), { value: 'jour', done: false })
  turn.child.stdout.write(line(result('Bonjour')))
  finish(turn.child)
  assert.deepEqual(await iterator.next(), { value: undefined, done: true })
})

test('result-only clients still use the final fallback', async t => {
  fixture(t, { answer: lines(init, result('OK')) })
  assert.deepEqual(await collect(), ['OK'])
  assert.deepEqual(await collect({ activityEvents: true }), ['OK'])
})

test('thinking blocks never leak and signal once when activityEvents is enabled', async t => {
  const answer = lines(
    init,
    thinkingStart,
    thinkingDelta('private chain'),
    thinkingDelta('more private chain'),
    signatureDelta,
    blockStop,
    textStart,
    textDelta('Bon'),
    textDelta('jour'),
    result('Bonjour')
  )
  fixture(t, { answer })
  assert.deepEqual(await collect(), ['Bon', 'jour'])
  assert.deepEqual(await collect({ activityEvents: false }), ['Bon', 'jour'])
  const parts = await collect({ activityEvents: true })
  assert.deepEqual(parts, [{ type: 'thinking' }, 'Bon', 'jour'])
  assert.equal(JSON.stringify(parts).includes('private'), false)
})

test('activity event is emitted on the first thinking block, immediately and only once', async t => {
  const calls = fixture(t, {
    onTurn (child) {
      child.stdout.write(line(init))
      child.stdout.write(line(thinkingStart))
    }
  })
  const iterator = streamCli({ ...request, activityEvents: true })
  assert.deepEqual(await iterator.next(), { value: { type: 'thinking' }, done: false })
  const child = calls[1].child
  child.stdout.write(line(thinkingDelta('private')))
  child.stdout.write(line(blockStop))
  child.stdout.write(line(thinkingStart))
  child.stdout.write(line(textStart))
  child.stdout.write(line(textDelta('A')))
  child.stdout.write(line(result('A')))
  finish(child)
  assert.deepEqual(await iterator.next(), { value: 'A', done: false })
  assert.deepEqual(await iterator.next(), { value: undefined, done: true })
})

test('thinking_delta without a start block signals without content', async t => {
  fixture(t, {
    answer: lines(init, thinkingDelta('private start'), textStart, textDelta('A'), result('A'))
  })
  assert.deepEqual(await collect({ activityEvents: true }), [{ type: 'thinking' }, 'A'])
})

test('assistant thinking blocks signal without content and assistant text is not replayed', async t => {
  const assistant = {
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'private assistant block' }, { type: 'text', text: 'Hello' }] }
  }
  fixture(t, { answer: lines(init, assistant, result('Hello')) })
  assert.deepEqual(await collect(), ['Hello'])
  const parts = await collect({ activityEvents: true })
  assert.deepEqual(parts, [{ type: 'thinking' }, 'Hello'])
  assert.equal(JSON.stringify(parts).includes('private'), false)
})

for (const [label, event] of Object.entries({
  'tool_use start': streamEvent({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool-1', name: 'Bash', input: {} } }),
  'server tool start': streamEvent({ type: 'content_block_start', index: 0, content_block: { type: 'server_tool_use', id: 'tool-2', name: 'WebSearch' } }),
  'input_json delta': streamEvent({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"command":"secret"}' } }),
  'assistant tool block': { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'tool-3', name: 'Bash', input: { command: 'secret' } }] } },
  'nested tool stream': { ...streamEvent({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'nested' } }), parent_tool_use_id: 'tool-4' }
})) {
  test(`no tool leakage and sanitized failure: ${label}`, async t => {
    fixture(t, { answer: lines(init, event, textDelta('should-not-reach'), result('should-not-reach')) })
    const parts = []
    const iterator = streamCli({ ...request, activityEvents: true })
    await assert.rejects(async () => {
      for await (const part of iterator) parts.push(part)
    }, { message: 'Claude Code did not complete the request.' })
    assert.deepEqual(parts, [])
  })
}
