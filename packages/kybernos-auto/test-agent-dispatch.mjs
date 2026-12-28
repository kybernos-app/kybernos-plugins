import assert from 'node:assert/strict'
import { mkdtempSync, statSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAgentAccessStore } from './agent-access.mjs'
import { creerRoutage } from './index.js'

const fixture = t => {
  const home = mkdtempSync(join(tmpdir(), 'kb-model-permissions-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const directory = join(home, 'kybernos')
  const store = createAgentAccessStore(directory)
  return { home, directory, store, file: join(directory, 'agent-access.json') }
}
const grants = { providers: { a: ['desk/editor'] }, models: { 'a/org/one': ['desk/writer'] } }

test('grants survive reopening and invalid replacements leave the file intact', t => {
  const { directory, store, file } = fixture(t)
  assert.deepEqual(store.read(), { providers: {}, models: {} })
  store.write(grants)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  for (const bad of [null, {}, { ...grants, extra: true }, { ...grants, models: { a: [] } },
    ...['__proto__', 'a/b', 'constructor', '..'].map(key => ({ ...grants, providers: { [key]: [] } })),
    ...[['a/b', 'a/b'], ['a'], ['a/b/c'], 'all', null].map(list => ({ ...grants, providers: { a: list } }))]) {
    assert.throws(() => store.write(bad), TypeError)
  }
  assert.deepEqual(createAgentAccessStore(directory).read(), grants)
})

test('host checks provider, model and revocation immediately before dispatch', async t => {
  const { home, store, file } = fixture(t)
  store.write(grants)
  const { chat, fichiers } = creerRoutage({ home, lecteurLocal: null })
  writeFileSync(fichiers.decisionsFichier, JSON.stringify({ child: { team: 'desk', role: 'writer', routed: false } }))
  let calls = 0
  const dispatch = async (sessionId = 'child') => {
    const stream = chat.onLlmStream({ sessionId, provider: 'a', model: 'org/one', messages: [] }, async function * () {
      calls++
      yield { type: 'finish', reason: { kind: 'stop' } }
    })
    for await (const chunk of stream) assert.equal(chunk.type, 'finish')
  }
  await assert.rejects(dispatch(), /access denied/)
  store.write({ providers: {}, models: { 'a/org/one': [] } })
  await assert.rejects(dispatch(), /access denied/)
  assert.equal(calls, 0)
  store.write({ ...grants, providers: {} })
  // Even a matching display name in the routing journal cannot grant access.
  await assert.rejects(dispatch(), /access denied/)
  store.write({ models: {}, providers: {} })
  await dispatch()
  store.write(grants)
  await assert.rejects(dispatch(), /access denied/)
  writeFileSync(file, '{')
  await assert.rejects(dispatch(), /access denied/)
  await assert.rejects(dispatch('unrecorded'), /access denied/)
  assert.equal(calls, 1)
})

test('pre-step distinguishes owner and unnamed children even without auto routing', async t => {
  const { home, store } = fixture(t)
  store.write(grants)
  const { chat } = creerRoutage({ home, lecteurLocal: null })
  const calls = []
  const run = async (id, header, provider = 'a') => {
    const agent = { id, session: { id, header } }
    await chat.onPreStep({ agent, messages: [], step: 2 }, async () => ({}))
    for await (const chunk of chat.onLlmStream({ sessionId: id, provider, model: 'org/one', messages: [] }, async function * () {
      calls.push(id)
      yield { type: 'finish', reason: { kind: 'stop' } }
    })) assert.equal(chunk.type, 'finish')
  }
  await run('main', { origin: 'user' })
  await assert.rejects(run('anonymous', { origin: 'subagent' }), /access denied/)
  await assert.rejects(run('nested', { delegationDepth: 2 }), /access denied/)
  await assert.rejects(run('manual', { parentSession: 'main' }), /access denied/)
  await run('open', { origin: 'subagent' }, 'b')
  assert.deepEqual(calls, ['main', 'open'])
})
