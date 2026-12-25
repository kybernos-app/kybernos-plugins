import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const bundle = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const phase = runInNewContext(bundle.slice(bundle.indexOf('const kbReceiptPhase ='), bundle.indexOf('const KbReceipt =')) + '\nkbReceiptPhase')
const location = { turn: { status: 'open' } }
const user = { kind: 'user', location, data: { source: { kind: 'user', rpcId: 'msg' } } }
const step = (kind, text = '') => ({ location, kind: 'assistant-step', data: { blocks: [{ kind, text }] } })
assert.equal(phase([], 'msg', false), 'sending')
assert.equal(phase([user], 'other', true), 'preparing')
assert.equal(phase([user], 'msg', true), 'received')
assert.equal(phase([user], null, true), 'received')
assert.equal(phase([user, step('tool-call')], null, true), 'working')
assert.equal(phase([user, step('reasoning', 'x')], null, true), 'working')
assert.equal(phase([user, step('text', 'x'), step('tool-call')], null, true), 'text')
assert.equal(phase([user, { location, kind: 'compaction', data: { status: 'running' } }], null, true), 'compacting')
assert.equal(phase([user], null, false), '')
assert.equal(phase([{ ...user, location: { turn: { status: 'closed' } } }], null, true), '')
assert.equal(phase([], null, true), '')
