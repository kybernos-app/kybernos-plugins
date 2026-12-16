import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { chatGPTAccount } from './chatgpt.mjs'

const id = randomUUID()
let grant = { configured: false }
let pending
const services = {
  credentials: {
    describeRecord: async key => {
      assert.equal(key, 'llm-pi-ai/openai-codex')
      return grant
    },
    deleteRecord: async key => {
      assert.equal(key, 'llm-pi-ai/openai-codex')
      grant = { configured: false }
    },
  },
  authorization: {
    describe: () => ({ methods: [{ id: 'oauth' }] }),
    begin: request => new Promise(resolve => { pending = { ...request, resolve } }),
  },
}
const account = chatGPTAccount(name => services[name])
const call = action => account.handle({ action, id })
try {
  assert.equal((await call('status')).connected, false)
  assert.equal((await call('start')).state, 'waiting')
  assert.equal(pending.key, 'llm-pi-ai/openai-codex')
  assert.equal(pending.method, 'oauth')
  assert.equal(await pending.interaction.prompt({ kind: 'select', options: [{ id: 'browser' }] }), 'browser')
  assert.equal((await call('disconnect')).error, 'busy')
  pending.interaction.notify({ url: 'https://example.org/oauth/authorize' })
  assert.equal((await call('poll')).url, undefined)
  const url = 'https://auth.openai.com/oauth/authorize?example=1'
  pending.interaction.notify({ url, message: 'not public' })
  assert.equal((await account.handle({ action: 'poll', id: randomUUID() })).ok, false)
  assert.deepEqual(await call('poll'), { ok: true, state: 'waiting', url })
  grant = { configured: true, kind: 'grant', private: 'omitted' }
  pending.resolve({ status: 'authorized' })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal((await call('poll')).state, 'authorized')
  assert.deepEqual(await call('status'), { ok: true, connected: true, available: true })
  await call('start')
  await call('cancel')
  assert.equal(pending.signal.aborted, true)
  assert.equal((await call('status')).connected, true)
  assert.equal((await call('disconnect')).connected, false)
  grant = { configured: true, kind: 'api-key' }
  assert.equal((await call('disconnect')).ok, false)
  assert.equal(grant.configured, true)
  console.log('ChatGPT: native handoff, isolated polling, cancellation, disconnect and non-grant protection passed')
} finally { account.stop() }
