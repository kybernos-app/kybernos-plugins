// The main chat of a subtask is found and loaded, and only that one.   node packages/kybernos-plugin/test-chat-wake.mjs
import assert from 'node:assert/strict'
import { mainChatOf, wakeMainChat } from './chat-wake.mjs'

const headers = {
  main: { origin: 'user' }, fork: { origin: 'user', parentSession: 'main' },
  child: { origin: 'subagent', parentSession: 'main' }, grandchild: { origin: 'subagent', parentSession: 'child' },
  orphan: { origin: 'subagent' }, a: { origin: 'subagent', parentSession: 'b' }, b: { origin: 'subagent', parentSession: 'a' },
}
let open = 0
const query = { observeSession: async (id) => { if (!headers[id]) throw new Error('not found'); open += 1; return { header: headers[id], [Symbol.dispose]: () => { open -= 1 } } } }
const woken = []
const controller = { resolveAgent: async (id) => { woken.push(id); return { agent: { id } } } }
const wake = (sessionId, more) => wakeMainChat({ controller, query, sessionId, ...more })

assert.equal(await mainChatOf(query, 'child'), 'main')
assert.equal(await mainChatOf(query, 'grandchild'), 'main')
for (const id of ['main', 'fork', 'orphan', 'a']) assert.equal(await mainChatOf(query, id), '', id)
assert.deepEqual(await wake('grandchild'), { ok: true })
assert.deepEqual(woken, ['main'])
for (const id of ['main', 'fork', 'orphan', 'a', '', undefined, 'x'.repeat(201)]) assert.deepEqual(await wake(id), { ok: false, error: 'not-a-subtask' })
assert.deepEqual(await wake('gone'), { ok: false, error: 'failed' })
assert.deepEqual(await wake('child', { controller: { resolveAgent: async () => ({ error: new Error('held') }) } }), { ok: false, error: 'failed' })
assert.deepEqual(await wake('child', { controller: undefined }), { ok: false, error: 'unavailable' })
assert.deepEqual(await wake('child', { query: undefined }), { ok: false, error: 'unavailable' })
assert.deepEqual(woken, ['main'])
assert.equal(open, 0, 'every session read is given back')
console.log('chat-wake: ok')
