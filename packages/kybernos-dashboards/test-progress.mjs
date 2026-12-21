import assert from 'node:assert/strict'
import { progressMonitor, localReview } from './progress.mjs'

const listeners = {}
const calls = []
let time = 0
const request = async (url, opts) => {
  if (url.endsWith('/api/show')) return { ok: true, json: async () => ({ model_info: { 'general.architecture': 'fixture' } }) }
  calls.push({ url, opts })
  return { ok: true, json: async () => ({ response: 'review' }) }
}
const read = progressMonitor({ on: (name, fn) => { listeners[name] = fn } }, { now: () => time, escalate: localReview('fixture', request) })
const session = { id: 'private-id' }
const start = (s = session) => listeners['agent/status']({ agent: { session: s }, status: 'running' })
const result = (isError = true) => listeners['session/event'](session, { type: 'tool/result', data: { message: { isError, content: 'private-body' } } })
const settle = () => new Promise(resolve => setImmediate(resolve))
assert.equal(localReview(undefined), undefined)
assert.equal(localReview('model:cloud'), undefined)
assert.equal(localReview('http://other'), undefined)
assert.equal(await localReview('alias', async url => {
  assert.ok(url.endsWith('/api/show'))
  return { ok: true, json: async () => ({ remote_host: 'remote', model_info: { 'general.architecture': 'fixture' } }) }
})({}), 'watch')
assert.deepEqual(read(), [])
start()
time += 600000
assert.equal(read()[0].quiet, 1)
assert.equal(read()[0].alerts, 0)
result(); result(); result(false); result(); result()
await settle()
assert.equal(calls.length, 0)
start(); result(); result()
await settle()
assert.equal(calls.length, 1)
assert.equal(calls[0].url, 'http://127.0.0.1:11434/api/generate')
assert.equal(calls[0].opts.redirect, 'error')
assert.doesNotMatch(JSON.stringify([read(), calls]), /private/)
assert.equal(read()[0].state, 'review')
assert.equal(read()[0].steps, 7)
listeners['session/event'](session, { type: 'turn/end', data: { reason: { kind: 'done' } } })
result(false)
assert.equal(read()[0].steps, 8)
assert.equal(read()[0].state, 'running')
listeners['session/event'](session, { type: 'turn/end', data: { reason: { kind: 'error' } } })
listeners['agent/disposed']({ agent: { session } })
assert.equal(read()[0].state, 'failed')
start(); result(); result(); result()
await settle()
assert.equal(calls.length, 1)
listeners['agent/disposed']({ agent: { session } })
time += 3600000
assert.deepEqual(read(), [])
for (let i = 0; i < 600; i++) start({ id: String(i) })
assert.equal(read().length, 512)
console.log('progress: lifecycle, privacy, no periodic calls, threshold, recovery and rate limit passed')
