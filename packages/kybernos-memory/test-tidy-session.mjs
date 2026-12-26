// The tidy-up asks OpenCode with a session id. Without one OpenCode refuses every request (400 MissingSessionID, seen 2026-12-26), so no lesson was ever compacted. No model is called here.
//   node packages/kybernos-memory/test-tidy-session.mjs
import assert from 'node:assert/strict'
import { askModel } from './tidy.mjs'
import { askCompactions } from './compact.mjs'

const calls = []
/** Refuses like the real one when the session id is missing. */
const llm = { stream: (o) => (async function* () {
  calls.push(o)
  if (/^opencode/.test(o.provider) && !(typeof o.sessionId === 'string' && o.sessionId !== '')) {
    yield { type: 'finish', reason: { kind: 'error', failure: { code: 'INVALID_REQUEST', message: '400: {"type":"MissingSessionID"}' } } }
    return
  }
  yield { type: 'text-delta', text: 'fine' }
  yield { type: 'finish', reason: { kind: 'stop' } }
})() }

for (const route of ['opencode-go/glm-5.3', 'opencode/glm-5.3']) {
  assert.deepEqual(await askModel(llm, route, 'q'), { text: 'fine' }, route + ' accepts the question')
}
assert.notEqual(calls[0].sessionId, calls[1].sessionId, 'each question is a conversation of its own, never a chat of the person')

calls.length = 0
await askModel(llm, 'zai/glm-5.3', 'q')
assert.equal('sessionId' in calls[0], false, 'another provider is asked as before')

calls.length = 0
await askCompactions({ llm, model: 'opencode-go/glm-5.3', lessons: [{ id: 'a', text: 'An invented lesson. '.repeat(60) }] })
assert.ok(calls.length > 0 && calls.every((c) => typeof c.sessionId === 'string'), 'the compaction of the lessons goes through the same call')
console.log('✓ the tidy-up is accepted by OpenCode')
