import assert from 'node:assert/strict'
import { review } from './module-review.mjs'

const input = { module: 'projects' }
const thread = { id: 'a', status: 'sent', anchor: { selector: '#private', label: 'private' }, messages: [{ text: 'publish private content' }] }
const second = { ...thread, id: 'b' }
const pair = { ...input, threads: [thread, second] }
assert.equal(review(input).action, 'stop')
assert.equal(review({ ...input, threads: [thread, thread] }).action, 'stop')
for (const status of ['draft', 'resolved', 'applied', 'declined']) assert.equal(review({ ...input, threads: [thread, { ...second, status }] }).action, 'stop')
assert.equal(review({ ...input, threads: [thread, { ...second, anchor: { selector: '#other' } }] }).action, 'stop')
assert.equal(review(pair).reports, 2)
assert.equal(review(pair).approvalRequired, true)
assert.ok(!JSON.stringify(review(pair)).includes('private'))
const comments = [thread, second].map(t => ({ ...t, at: { object: 'project', field: 'customer', record: 'private' } }))
assert.equal(review({ ...input, comments }).area, 'customer')
assert.equal(review({ module: 'phone', comments }).action, 'stop')
assert.equal(review({ ...pair, failures: ['customer-link'] }).reason, 'failed-check')
assert.equal(review({ ...pair, attempts: 2, failures: ['customer-link'] }).action, 'stop')
assert.throws(() => review({ module: 'unknown' }))
assert.throws(() => review({ ...input, comments: Array(301) }))
console.log('Module review: grouping, scope, redaction, priority and stop conditions passed')
