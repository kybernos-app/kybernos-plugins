import test from 'node:test'
import assert from 'node:assert/strict'
import { editorLab } from './lib-rule-editor-test.mjs'

const rule = { id: 'check', object: 'project', event: 'afterCreate', action: 'audit', when: { field: 'progress', op: 'eq', value: 0 }, message: 'Example' }
const samples = [{ event: 'afterCreate', before: null, after: { progress: 0 } }]

test('Sandbox rule editor: authenticated owner, strict scope, preview, discard, activation, audit and disable', async t => {
  const lab = await editorLab(); t.after(lab.close)
  const { origin, session, db } = lab
  const headers = { origin, cookie: 'editor=' + session, 'content-type': 'application/json' }
  const post = (path, data, change = {}) => fetch(origin + '/' + path, { method: 'POST', headers: { ...headers, ...change }, body: JSON.stringify(data) })
  const state = async () => (await fetch(origin + '/state', { headers })).json()
  assert.equal((await fetch(origin + '/state')).status, 403)
  const initial = await state()
  assert.deepEqual(initial.tables.map(t => t.key), ['project', 'project_task'])
  assert.ok(initial.tables.every(t => !t.rules.length && t.fields.length && !t.fields.some(f => ['relation', 'person'].includes(f.type))))
  const request = { version: initial.version, object: 'project', rules: [rule], samples }
  assert.equal((await post('preview', request, { origin: 'https://example.invalid' })).status, 403)
  assert.equal((await post('preview', request, { 'content-type': 'text/plain' })).status, 403)
  for (const extra of [{ actor: 'owner' }, { object: 'contact' }, { version: 0 }, { samples: [] }, { rules: [{ ...rule, script: 'no' }] }]) assert.equal((await post('preview', { ...request, ...extra })).status, 409)
  const preview = async r => (await post('preview', r)).json()
  const confirm = token => post('confirm', { token, confirm: true })
  const first = await preview(request)
  assert.equal(first.results[0].effects[0].id, rule.id); assert.deepEqual(await state(), initial)
  assert.ok((await post('cancel', { token: first.token })).ok)
  assert.equal((await confirm(first.token)).status, 409)
  const second = await preview(request)
  assert.ok((await confirm(second.token)).ok); assert.equal((await confirm(second.token)).status, 409)
  assert.equal((await preview(request)).error, 'changed')
  assert.ok(db.create('project', { title: 'Sample', progress: 0 }, 'fixture').ok)
  const next = await state()
  assert.equal(next.audit.length, 1); assert.equal(next.audit[0].rule, rule.id)
  const disable = await preview({ ...request, rules: [], samples: [], version: next.version })
  assert.deepEqual(disable.previous, [rule]); assert.ok((await confirm(disable.token)).ok)
  const last = await state()
  assert.deepEqual(last.tables[0].rules, []); assert.deepEqual(last.audit, next.audit)
  const pending = await preview({ ...request, version: last.version })
  assert.ok(pending.token); lab.revoke()
  assert.equal((await confirm(pending.token)).status, 403); assert.deepEqual(db.recordRules('project'), [])
})
