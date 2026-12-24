import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateRules } from './core/rules.mjs'

const object = { key: 'project', fields: [
  { key: 'progress', type: 'number', protection: 'normal' },
  { key: 'title', type: 'text', protection: 'normal' },
  { key: 'status', type: 'choice', protection: 'normal', options: [{ key: 'planned', label: 'Planned' }, { key: 'done', label: 'Done' }] },
  { key: 'flag', type: 'checkbox', protection: 'normal' },
  { key: 'start_date', type: 'date', protection: 'normal' },
  { key: 'private_note', type: 'text', protection: 'personal' },
  { key: 'sum', type: 'number', protection: 'normal', total: { of: 'items' } },
] }
const before = { progress: 5, title: 'Old', status: 'planned', flag: true, start_date: null }
const after = { progress: 0, title: 'New', status: 'done', flag: false, start_date: '2028-02-29' }
const rule = { id: 'zero', object: 'project', event: 'beforeUpdate', when: { field: 'progress', op: 'eq', value: 0 }, action: 'block', message: 'Test only' }
const run = (rules, extra) => evaluateRules({ object, rules, before, after, event: 'beforeUpdate', ...extra })
const effects = (...rules) => ({ ok: true, effects: rules.map(({ id, action, message }) => ({ id, action, message })) })
const invalid = { ok: false, error: 'invalid-rules' }

test('Typed conditions produce only ordered effects, without touching the draft', () => {
  const rules = [rule, ...['flag', 'status', 'start_date', 'title'].map(field => ({ ...rule, id: field, when: { field, op: 'eq', value: after[field] } }))]
  const copy = structuredClone({ rules, object, before, after })
  assert.deepEqual(run(rules), effects(...rules))
  assert.deepEqual(run([rule], { after: { ...after, progress: null } }), effects())
  assert.deepEqual({ rules, object, before, after }, copy)
  for (const [op, value] of [['gt', -1], ['lt', 1]]) assert.deepEqual(run([{ ...rule, when: { field: 'progress', op, value } }]), effects(rule))
})

test('Load and change hints cannot read a hidden value or fire on a neighbouring edit', () => {
  for (const event of ['load', 'change']) {
    const hint = { ...rule, event, action: 'hint' }
    const ctx = { event, readable: ['progress'], before: event === 'load' ? null : before }
    assert.deepEqual(run([hint], ctx), effects(hint))
    const hidden = { get progress () { throw Error('unreadable') } }
    assert.deepEqual(run([hint], { ...ctx, readable: [], after: hidden }), effects())
    assert.equal(run([hint], { event }).ok, false)
    if (event === 'change') assert.deepEqual(run([hint], { ...ctx, before: { ...before, progress: 0 } }), effects())
  }
})

test('Create, update and audit events are separate; changed counts a cleared field', () => {
  const create = { ...rule, id: 'new_row', event: 'beforeCreate' }
  const audit = { ...rule, id: 'edited', event: 'afterUpdate', action: 'audit', when: { field: 'progress', op: 'changed' } }
  const inserted = { ...create, id: 'created', event: 'afterCreate', action: 'audit' }
  for (const r of [create, inserted]) assert.deepEqual(run([create, inserted, audit], { event: r.event, before: null }), effects(r))
  assert.deepEqual(run([audit, rule], { event: 'afterUpdate', after: { ...after, progress: null } }), effects(audit))
  assert.deepEqual(run([audit], { event: 'afterUpdate', after: before }), effects())
})

test('Reject malformed or executable rules, even if a different event was requested', () => {
  for (const patch of [{ action: 'eval' }, { script: 'arbitrary' }, { id: '../foo' }, { message: '  ' }, { message: 'a'.repeat(241) }, { object: 'other' }, { event: 'load' }, { event: 'beforeDelete' }]) assert.deepEqual(run([{ ...rule, ...patch }]), invalid)
  for (const [field, op, value] of [['progress', 'eq', '0'], ['progress', 'gt', Infinity], ['progress', 'changed', 0], ['status', 'eq', 'bad'], ['flag', 'eq', null], ['title', 'gt', 1], ['start_date', 'eq', '2027-02-29'], ['sum', 'eq', 0], ['private_note', 'eq', 'a'], ['unknown', 'eq', 0]]) {
    assert.deepEqual(run([{ ...rule, when: { field, op, value } }]), invalid, field)
  }
  assert.deepEqual(run([rule, rule]), invalid)
  assert.deepEqual(run(Array.from({ length: 33 }, (_, i) => ({ ...rule, id: `rule_${i}` }))), invalid)
  for (const values of [{}, { progress: '0' }, { progress: NaN }]) assert.deepEqual(run([rule], { after: values }), { ok: false, error: 'invalid-input' })
})
