// The CLI chat drivers against fake peers: isolation, tool requests, cleanup, statuses. No CLI, network or key.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { cliProviders, cliStatus, hermesStatus, isCliProvider, qwenUrl, QWEN_PLAN_URL, QWEN_USAGE_URL, streamCliChat } from './cli-chat.mjs'

const KEY = 'test-key-value'
const readKey = async name => (['GEMINI_API_KEY', 'DASHSCOPE_API_KEY'].includes(name) ? KEY : undefined)
const prompt = [{ type: 'text', text: '/help' }]
const enoent = () => {
  const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), exitCode: null, signalCode: null })
  child.kill = () => { child.signalCode = 'SIGKILL' }
  queueMicrotask(() => { child.exitCode = -2; child.emit('error', Object.assign(new Error('missing'), { code: 'ENOENT' })); child.emit('close', -2) })
  return child
}

/** An ACP peer. `mode` picks the misbehaviour. */
function peer (t, mode = '', { remove = true } = {}) {
  const seen = { methods: [] }
  const launch = (command, args, opts) => {
    Object.assign(seen, { command, args, opts })
    if (existsSync(join(opts.cwd, '.gemini'))) seen.settings = JSON.parse(readFileSync(join(opts.cwd, '.gemini', 'settings.json'), 'utf8'))
    if (existsSync(join(opts.cwd, '.qwen'))) seen.settings = JSON.parse(readFileSync(join(opts.cwd, '.qwen', 'settings.json'), 'utf8'))
    assert.ok(!args.join(' ').includes(KEY), 'a key never reaches the command line')
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), exitCode: null, signalCode: null })
    child.kill = () => { child.signalCode ??= 'SIGKILL'; child.stdout.end(); child.emit('close') }
    child.stdin.on('finish', () => child.kill())
    opts.signal?.addEventListener('abort', () => child.kill(), { once: true })
    t.after(() => assert.ok(!existsSync(opts.cwd), 'the temporary folder is removed'))
    const send = msg => child.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
    const update = u => send({ method: 'session/update', params: { sessionId: 's', update: u } })
    child.stdin.on('data', data => {
      for (const line of String(data).split('\n').filter(Boolean)) {
        const { id, method, params } = JSON.parse(line)
        if (!method) continue
        seen.methods.push(method)
        if (method === 'initialize') send({ id, result: { protocolVersion: 1, agentCapabilities: { sessionCapabilities: remove ? { delete: {} } : {} } } })
        else if (method === 'session/new') {
          assert.deepEqual(params.mcpServers, [])
          send({ id, result: { sessionId: 's', models: { availableModels: [{ modelId: 'gemini-3-flash', name: 'Gemini 3 Flash' }, { modelId: '--bad' }] },
            modes: { currentModeId: mode === 'yolo' ? 'yolo' : 'default' },
            configOptions: [{ id: 'model', options: [{ value: 'opencode/big-pickle', name: 'opencode/Big Pickle' }] }] } })
        } else if (method === 'session/prompt') {
          seen.prompt = params.prompt
          if (mode === 'tool') return update({ sessionUpdate: 'tool_call', title: 'rm' })
          if (mode === 'permission') return send({ id: 90, method: 'session/request_permission', params: {} })
          if (mode === 'retry') {
            for (let n = 1; n < 6; n++) {
              update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: `[Retry ${n}/10] {"error":{"code":429}}` } })
              send({ method: 'qwen/notify/session/retry-status', params: { sessionId: 's', attempt: n, statusCode: 429 } })
            }
            return
          }
          if (mode === 'quota') return send({ id, error: { code: 429, message: KEY } })
          if (mode === 'key') return send({ id, error: { code: -32000, message: 'bad ' + KEY } })
          update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'OK' } })
          if (mode !== 'hang') send({ id, result: { stopReason: 'end_turn' } })
        } else if (method !== 'session/cancel') send({ id, result: {} })
      }
    })
    return child
  }
  return { seen, launch }
}
const ask = async (provider, model, launch, extra = {}) => {
  let text = ''
  for await (const chunk of streamCliChat({ provider, model, prompt, ...extra }, { readKey, launch })) { text += chunk; extra.onText?.(text) }
  return text
}

const ACP = [['gemini-local', 'gemini', 'gemini-3-flash'], ['qwen-local', 'qwen', 'qwen3-coder-plus'], ['opencode-local', 'opencode', 'opencode/big-pickle']]
for (const [provider, command, model] of ACP) {
  test(`${provider}: answers, starts no tool, leaves nothing`, async t => {
    const f = peer(t)
    assert.equal(await ask(provider, model, f.launch), 'OK')
    assert.equal(f.seen.command, command)
    assert.equal(f.seen.opts.shell, false)
    assert.ok(!f.seen.prompt[0].text.startsWith('/') && f.seen.prompt.at(-1).text === '/help', 'our text comes first: /help is not a command')
    assert.equal(f.seen.methods.includes('session/delete'), provider === 'opencode-local')
  })
  for (const mode of ['tool', 'permission']) test(`${provider}: a ${mode} request ends the turn`, async t => {
    await assert.rejects(ask(provider, model, peer(t, mode).launch), /tool use|outside this chat/)
  })
  test(`${provider}: quota and refused key, without the detail`, async t => {
    await assert.rejects(ask(provider, model, peer(t, 'quota').launch), e => e.code === 'RATE_LIMIT' && !e.message.includes(KEY))
    await assert.rejects(ask(provider, model, peer(t, 'key').launch), e => /did not complete/.test(e.message) && !e.message.includes(KEY))
  })
  test(`${provider}: stop in the middle`, async t => {
    const stop = new AbortController()
    await assert.rejects(ask(provider, model, peer(t, 'hang').launch, { signal: stop.signal, onText: () => stop.abort() }), { name: 'AbortError' })
  })
  test(`${provider}: a model that looks like an option is refused`, async t => {
    await assert.rejects(ask(provider, '--yolo', () => assert.fail('nothing starts')))
  })
}

test('Gemini and Qwen run in an empty home, with their tools off', async t => {
  const g = peer(t); await ask('gemini-local', 'gemini-3-flash', g.launch)
  assert.deepEqual(g.seen.settings.tools.core, [])
  assert.equal(g.seen.opts.env.HOME, g.seen.opts.cwd)
  assert.equal(g.seen.opts.env.GEMINI_API_KEY, KEY)
  const q = peer(t); await ask('qwen-local', 'qwen3-coder-plus', q.launch)
  assert.equal(q.seen.settings.ui.enableFollowupSuggestions, false)
  assert.equal(q.seen.opts.env.HOME, q.seen.opts.cwd)
  assert.ok(q.seen.args.includes('--bare') && /run_shell_command/.test(q.seen.args.join(' ')))
  assert.ok(!Object.keys(g.seen.opts.env).some(k => /DSH/.test(k)))
  await assert.rejects(ask('gemini-local', 'gemini-3-flash', peer(t, 'yolo').launch), /default mode/)
})
test('Gemini and Qwen: a quota retried again and again is a spent quota', async t => {
  for (const [provider, , model] of ACP.slice(0, 2)) await assert.rejects(ask(provider, model, peer(t, 'retry').launch), { code: 'RATE_LIMIT' })
})
test('OpenCode keeps its sign-in, not its configuration', async t => {
  const f = peer(t); await ask('opencode-local', 'opencode/big-pickle', f.launch)
  const config = JSON.parse(f.seen.opts.env.OPENCODE_CONFIG_CONTENT)
  assert.deepEqual(config.permission, { '*': 'deny' })
  assert.equal(f.seen.opts.env.XDG_CONFIG_HOME, join(f.seen.opts.cwd, '.config'))
  await assert.rejects(ask('opencode-local', 'opencode/gone', peer(t).launch), /Refresh OpenCode models/)
  await assert.rejects(ask('opencode-local', 'opencode/big-pickle', peer(t, '', { remove: false }).launch), { code: 'OUTDATED' })
})
test('no key: said before anything starts', async () => {
  const run = async () => { for await (const _ of streamCliChat({ provider: 'gemini-local', model: 'x', prompt }, { readKey: async () => { throw new Error('store') }, launch: () => assert.fail('nothing starts') })); }
  await assert.rejects(run(), /Add the API key of Gemini CLI/)
})
test('Qwen: each kind of key goes to its own address', () => {
  assert.equal(qwenUrl('sk-sp-1'), QWEN_PLAN_URL)
  assert.equal(qwenUrl('sk-1'), QWEN_USAGE_URL)
})

const hermes = (answer, report, seen = {}) => (command, args, opts) => {
  Object.assign(seen, { command, args, opts })
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill () {} })
  if (report) writeFileSync(args[args.indexOf('--usage-file') + 1], JSON.stringify(report))
  child.stdout.end(answer); child.stdout.on('end', () => child.emit('close', 0))
  return child
}
test('Hermes: one answer, no toolset, and an error printed as an answer is an error', async () => {
  const seen = {}
  assert.equal(await ask('hermes-local', 'anthropic/x', hermes('Hello\n', { completed: true }, seen)), 'Hello')
  assert.equal(seen.args[seen.args.indexOf('-t') + 1], 'context_engine')
  assert.ok(seen.args.at(-1).startsWith('--oneshot='))
  assert.ok(!existsSync(seen.opts.cwd))
  await assert.rejects(ask('hermes-local', 'x', hermes('HTTP 429: slow down', { completed: false, failed: true })), { code: 'RATE_LIMIT' })
  await assert.rejects(ask('hermes-local', 'x', hermes('HTTP 401: ' + KEY, { completed: true, failed: true })), e => !e.message.includes(KEY))
  await assert.rejects(ask('hermes-local', 'x', hermes('No report')), /did not complete/)
  await assert.rejects(ask('hermes-local', 'x', () => assert.fail('nothing starts'), { prompt: [{ type: 'image', data: '' }] }), /text only/)
})
test('Hermes status: the model it is set to, and whether an account is behind it', () => {
  const text = '◆ Environment\n  Model:        qwen/q3\n  Provider:     OpenRouter\n◆ API Keys\n  OpenRouter    ✓ sk-…\n◆ Other\n  Telegram ✓ configured'
  assert.deepEqual(hermesStatus(text), { connected: true, models: [{ id: 'qwen/q3', name: 'qwen/q3' }] })
  assert.equal(hermesStatus(text.replace('OpenRouter    ✓', 'OpenRouter    ✗')).connected, false)
  assert.equal(hermesStatus('').connected, false)
})

test('status: missing, outdated, no key, refused, connected', async t => {
  const version = () => { const c = Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill () {} }); c.stdout.end('1.0'); c.stdout.on('end', () => c.emit('close', 0)); return c }
  for (const id of cliProviders) assert.equal((await cliStatus(id, { readKey, launch: enoent })).installed, false, id)
  assert.equal((await cliStatus('opencode-local', { readKey, launch: peer(t, '', { remove: false }).launch })).outdated, true)
  assert.deepEqual((await cliStatus('opencode-local', { readKey, launch: peer(t).launch })).models, [{ id: 'opencode/big-pickle', name: 'Big Pickle' }])
  const none = await cliStatus('qwen-local', { readKey: async () => undefined, launch: version, fetcher: () => assert.fail('no request without a key') })
  assert.ok(none.installed && !none.connected)
  const reply = (status, data) => async () => ({ status, ok: status === 200, json: async () => ({ data }) })
  assert.equal((await cliStatus('qwen-local', { readKey, launch: version, fetcher: reply(401) })).refused, true)
  assert.deepEqual((await cliStatus('qwen-local', { readKey, launch: version, fetcher: reply(200, [{ id: 'qwen-max' }, { id: 'qwen-tts' }]) })).models, [{ id: 'qwen-max', name: 'qwen-max' }])
  assert.equal((await cliStatus('qwen-local', { readKey, launch: version, fetcher: async () => { throw new Error('offline') } })).models.length, 3)
  const f = peer(t)
  const gem = await cliStatus('gemini-local', { readKey, launch: (c, a, o) => (a[0] === '--version' ? version() : f.launch(c, a, o)) })
  assert.deepEqual(gem.models, [{ id: 'gemini-3-flash', name: 'Gemini 3 Flash' }])
  assert.ok(!f.seen.methods.includes('session/prompt'), 'a status sends no message')
})
test('only our four routes', () => { assert.ok(!isCliProvider('__proto__') && !isCliProvider('claude-local') && cliProviders.length === 4) })
