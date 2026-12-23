import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { moduleTriggers } from './module-triggers.mjs'

const ledger = new DatabaseSync(':memory:')
const options = { ledger, workspace: 'test', db: 'base', releases: new Map() }
const expected = 'Project|Discussions|eCommerce|Point of Sale|Website|Blog|Requests|Live Chat|Phone|Appointments|Knowledge|Purchases|Contracts|People|Expenses|Signatures|Forms|Recruiting|Resources'.split('|')
const first = moduleTriggers(options)
const plans = first.scan()
assert.deepEqual(plans.map(p => p.name), expected)
assert.ok(plans.every(p => p.approvalRequired && p.kind === 'initial'))
assert.deepEqual(moduleTriggers(options).scan(), [])
const event = { workspace: 'test', db: 'base', module: 'projects', version: '1.0.0', batch: 'sample' }
const comments = ['one', 'two'].map(id => ({ id, status: 'sent', text: 'not for forwarding', at: { object: 'project', field: 'customer' } }))
const read = async scope => ({ ok: true, ...scope, comments })
await assert.rejects(first.feedback(event, read), /Unbound/)
const shipped = { ...options, releases: new Map([['projects', '1.0.0']]) }
const next = moduleTriggers(shipped)
for (const bad of [{ workspace: 'else' }, { db: 'else' }, { version: '0.1' }]) {
  await assert.rejects(next.feedback({ ...event, ...bad }, read), /Unbound/)
}
await assert.rejects(next.feedback(event, scope => ({ ...scope, version: '0.1', ok: true, comments })), /Mixed batch/)
assert.equal((await next.feedback(event, scope => ({ ...scope, ok: true, comments: [] }))).action, 'stop')
const proposal = await next.feedback(event, read)
assert.ok(proposal.simulationOnly && proposal.approvalRequired && proposal.evidence.rollback)
assert.equal((await moduleTriggers(shipped).feedback(event, () => assert.fail('Duplicate read'))).reason, 'duplicate')
const separate = moduleTriggers({ ...shipped, db: 'other' }).scan()
assert.equal(separate.length, 18)
assert.ok(!separate.some(p => p.module === 'projects'))
assert.doesNotMatch(JSON.stringify(ledger.prepare('SELECT * FROM module_intents').all()), /not for forwarding/)
ledger.close()
console.log('PASS: 19 mock-ups in launcher order; scoped, deduplicated planning and one versioned Projects simulation, no dispatch.')
