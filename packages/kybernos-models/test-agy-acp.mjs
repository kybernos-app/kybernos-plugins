import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { streamAgy } from './agy-acp.mjs'

const model = 'gemini-4-neon-low'
const prompt = [{ type: 'text', text: 'Example' }]
function fixture (t, mode, model = 'gemini-4-neon-low') {
  const requests = []
  const launch = (bin, args, opts) => {
    assert.equal(bin, 'agy')
    assert.equal(args[0], 'acp')
    assert.ok(args.includes('--sandbox') && args.includes('--include-default-customizations=false'))
    assert.equal(opts.shell, false)
    assert.ok(!Object.keys(opts.env).some(k => /KEY|TOKEN|SECRET|DSH/.test(k)))
    const config = readFileSync(join(opts.cwd, '.agents', 'agents', args[2] + '.md'), 'utf8')
    assert.match(config, /excludeDefaultComponents: true\ntools: \[\]/)
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), exitCode: null, signalCode: null })
    child.kill = () => { child.signalCode = 'SIGKILL'; child.stdout.end(); child.emit('close') }
    t.after(() => { assert.ok(!existsSync(opts.cwd)); assert.equal(child.signalCode, 'SIGKILL') })
    const send = msg => child.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
    const update = (kind, text, sessionId = 'a') => send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: kind, content: { type: 'text', text } } } })
    child.stdin.on('data', data => {
      const { id, method, params } = JSON.parse(data)
      if (!method) return
      requests.push(method)
      if (id === 1) {
        if (mode === 'early-tool') update('tool_call', 'private')
        send({ id, result: { protocolVersion: 1, agentInfo: { version: '1.5.32' }, agentCapabilities: { promptCapabilities: { image: true } } } })
      }
      if (id === 2) {
        send({ id, result: { sessionId: mode === 'bad-session-id' ? {} : 'a', _meta: mode === 'unsigned' ? {} : { antigravity: { tier: { id: 'test' } } }, modes: { currentModeId: mode === 'auto' ? 'auto' : 'default' }, models: { currentModelId: mode === 'selected' ? model : undefined, availableModels: mode === 'missing' ? [] : [{ modelId: model }] } } })
        if (mode === 'wrong-session-tool') update('tool_call_update', 'private', 'b')
        if (mode === 'fs-read') send({ id: 20, method: 'fs/read_text_file', params: { sessionId: 'a', path: '/etc/passwd' } })
        if (mode === 'terminal-create') send({ id: 21, method: 'terminal/create', params: { sessionId: 'a', command: 'id' } })
      }
      if (id === 3) {
        assert.equal(params.modelId, model)
        if (mode === 'missing-set-result') return send({ id })
        send({ id, result: {} })
      }
      if (id === 4) {
        assert.deepEqual(params.prompt, prompt)
        if (mode === 'permission') return send({ id: 20, method: 'session/request_permission' })
        if (mode === 'tool') return update('tool_call', 'private')
        if (mode === 'quota') return send({ id, error: { code: 429, message: 'private' } })
        update('agent_thought_chunk', 'private'); update('agent_message_chunk', 'private', 'b')
        update('agent_message_chunk', 'O'); update('agent_message_chunk', 'K')
        send({ id, result: { stopReason: 'end_turn' } })
      }
    })
    return child
  }
  const run = async () => {
    let text = ''
    for await (const chunk of streamAgy({ model, prompt }, launch)) text += chunk
    return text
  }
  return { requests, run }
}
test('ACP streams only visible text from the active session', async t => {
  const f = fixture(t)
  assert.equal(await f.run(), 'OK')
  assert.deepEqual(f.requests, ['initialize', 'session/new', 'session/set_model', 'session/prompt'])
})
test('only skip model selection when the validated session already selected it', async t => {
  const f = fixture(t, 'selected')
  assert.equal(await f.run(), 'OK')
  assert.deepEqual(f.requests, ['initialize', 'session/new', 'session/prompt'])
})
test('Antigravity routes versioned Claude efforts through agy only', async t => {
  for (const id of ['claude-opus-5-5-high', 'claude-sonnet-5-5-low']) assert.equal(await fixture(t, '', id).run(), 'OK')
  for (const id of ['opus', '--help', 'claude-opus\nfoo']) await assert.rejects(fixture(t, '', id).run())
})
for (const mode of ['unsigned', 'auto', 'missing', 'permission', 'tool', 'quota']) {
  test('ACP fails closed: ' + mode, async t => {
    const f = fixture(t, mode)
    await assert.rejects(f.run(), e => !e.message.includes('private') && (mode !== 'quota' || e.code === 'RATE_LIMIT'))
    assert.equal(f.requests.filter(m => m === 'session/prompt').length, ['unsigned', 'auto', 'missing'].includes(mode) ? 0 : 1)
  })
}
for (const [mode, name] of [
  ['early-tool', 'tool_call before session/new'],
  ['wrong-session-tool', 'tool_call_update on another session'],
  ['fs-read', 'reverse fs/read_text_file request'],
  ['terminal-create', 'reverse terminal/create request'],
  ['bad-session-id', 'object session id'],
  ['missing-set-result', 'missing result on set_model']
]) {
  test('ACP fails closed before prompting: ' + name, async t => {
    const f = fixture(t, mode)
    await assert.rejects(f.run())
    assert.equal(f.requests.filter(m => m === 'session/prompt').length, 0)
  })
}
