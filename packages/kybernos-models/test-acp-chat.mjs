import assert from 'node:assert/strict'
import { test } from 'node:test'
import { streamAcpChat } from './acp-chat.mjs'

// Offline contract only. This fixture does not attest Claude credentials or
// claim that an upstream adapter can disable all native tools.
const peer = `
  const send = frame => console.log(JSON.stringify({ jsonrpc: '2.0', ...frame }))
  require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
    const { id, method, params } = JSON.parse(line)
    if (method === 'initialize') send({ id, result: { protocolVersion: 1, agentInfo: { name: 'fixture' } } })
    if (method === 'session/new') {
      const options = params._meta.claudeCode.options
      if (params.mcpServers.length || options.tools.length || options.settingSources.length || options.permissionMode !== 'dontAsk') process.exit(1)
      send({ id, result: { sessionId: 'demo', models: { availableModels: [{ modelId: 'claude-fixture' }] } } })
    }
    if (method === 'session/set_model') send({ id, result: {} })
    if (method === 'session/prompt') {
      send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_message_chunk', content: params.prompt[0] } } })
      send({ id, result: { stopReason: 'end_turn' } })
    }
  })`
const fixture = {
  label: 'Offline', fail: () => Error('invalid fixture'),
  sessionMeta: { claudeCode: { options: { tools: [], settingSources: [], permissionMode: 'dontAsk' } } },
  validModel: id => id === 'claude-fixture',
  prepare: () => ({ command: process.execPath, args: ['--input-type=commonjs', '-e', peer] }),
  checkInit: r => assert.equal(r.agentInfo.name, 'fixture'),
  checkSession: (r, model) => assert.equal(r.models.availableModels[0].modelId, model)
}
const run = async (driver, model = 'claude-fixture') => {
  const prompt = [{ type: 'text', text: 'isolated' }]
  return Array.fromAsync(streamAcpChat(driver, { model, prompt, signal: AbortSignal.timeout(5000) }))
}
test('alternate driver: real stdio without Antigravity metadata or subscription calls', async () => {
  assert.deepEqual(await run(fixture), ['isolated'])
  await assert.rejects(run(fixture, 'gemini-4-neon-low'), /invalid fixture/)
  await assert.rejects(run({ ...fixture, async checkSession () { throw Error('unverified plan') } }), /unverified plan/)
})
test('a model that goes silent ends the turn with a clear message; one that keeps talking does not', async () => {
  const talking = body => ({ ...fixture, quiet: 400, prepare: () => ({ command: process.execPath, args: ['--input-type=commonjs', '-e', peer.replace("send({ id, result: { stopReason: 'end_turn' } })", body)] }) })
  await assert.rejects(run(talking('')), /Offline sent nothing for a minute/)
  const chunk = "send({ method: 'session/update', params: { sessionId: params.sessionId, update: { sessionUpdate: 'agent_thought_chunk', content: params.prompt[0] } } })"
  assert.deepEqual(await run(talking(`let n = 0; const t = setInterval(() => { ${chunk}; if (++n === 6) { clearInterval(t); send({ id, result: { stopReason: 'end_turn' } }) } }, 150)`)), ['isolated'])
})
