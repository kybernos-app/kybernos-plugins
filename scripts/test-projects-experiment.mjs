import assert from 'node:assert/strict'
import { experiment } from './projects-experiment.mjs'

const db = 'fictional-base'
const comments = ['one', 'two'].map(id => ({ id, status: 'sent', text: 'private', at: { object: 'project', field: 'customer' } }))
const screenComments = async args => {
  assert.deepEqual(args, { db })
  return { ok: true, db, comments }
}
const input = { db, screenComments, hypothesis: 'missing-customer-view' }
assert.equal((await experiment({ ...input, hypothesis: undefined })).evidence, undefined)
assert.equal((await experiment({ ...input, attempts: 2 })).reason, 'manual-review-required')
assert.equal((await experiment({ ...input, failures: [{ db, module: 'projects', check: 'customer-link' }] })).reason, 'failed-check')
assert.equal((await experiment({ ...input, screenComments: () => ({ ok: true, comments: comments.slice(1) }) })).reason, 'insufficient-evidence')
const result = await experiment(input)
assert.equal(result.action, 'propose', result.reason)
assert.ok(result.approvalRequired && result.simulationOnly)
assert.deepEqual(result.evidence, { originalRows: 2, filteredRows: 1, preservedLinks: true, deniedUnprofiledMember: true, rollback: true })
assert.deepEqual(await experiment(input), result)
assert.doesNotMatch(JSON.stringify(result), /private|fictional-base|Example company/)
console.log(JSON.stringify(result))
