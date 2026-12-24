// Temporary business bases only. No configured rule is shipped or activated by default.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { makeService } from './agent/service.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { projectsDoor } from './modules/projects.mjs'
import { ruleAdmin } from './modules/rule-admin.mjs'
import { openDb } from './store/db.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const actor = 'test-owner'
const object = 'project'
const sample = { progress: 13 }
const events = ['beforeCreate', 'beforeUpdate', 'afterCreate', 'afterUpdate']
const rules = events.map((event, i) => ({ id: 'check_' + i, event, object, when: { field: 'progress', op: 'eq', value: i < 2 ? 13 : 7 }, action: i < 2 ? 'block' : 'audit', message: 'Private fixture' }))
const samples = events.map(event => ({ event, before: event.endsWith('Create') ? null : { progress: 0 }, after: sample }))
function fixture (t) {
  const root = mkdtempSync(join(tmpdir(), 'record-rules-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const door = projectsDoor(service)
  const target = { db: ok(door.link()).db, object }
  const db = ok(service.byId(target.db)).db
  const access = { enabled: true, time: Date.now() }
  const admin = ruleAdmin({ db, authorize: q => q.actor === actor && q.db === target.db && access.enabled, now: () => access.time })
  const preview = (patch = {}) => admin.preview({ actor, object, rules, samples, ...patch })
  const confirm = (token, patch = {}) => admin.confirm({ actor, token, confirm: true, ...patch })
  return { db, preview, confirm, admin, access, service, door, target }
}

test('A hidden condition cannot be probed by a writer, in either configuration order', t => {
  const { db } = fixture(t)
  const profiles = [{ id: 'editor', label: 'Editor', grants: [{ object, do: ['read', 'update'], fields: { progress: 'hidden' } }] }]
  ok(db.setProfiles(profiles, actor))
  assert.equal(db.replaceRules(object, rules, db.fingerprint(), actor).code, 'invalid-rules')
  ok(db.setProfiles([], actor)); ok(db.replaceRules(object, rules, db.fingerprint(), actor))
  assert.equal(db.setProfiles(profiles, actor).code, 'invalid-rules')
  assert.deepEqual(db.profiles(), [])
})

test('Simulation is inert, cancel and refusal consume tokens; recheck authority, time and database changes', t => {
  const { db, preview, confirm, admin, access } = fixture(t)
  const initial = db.fingerprint()
  assert.equal(preview({ samples: [] }).error, 'missing-sample')
  assert.equal(preview({ actor: 'member' }).ok, false)
  const draft = ok(preview())
  assert.deepEqual(draft.results.map(r => r.effects.length), [1, 1, 0, 0])
  ok(admin.cancel({ token: draft.token, actor })); assert.equal(confirm(draft.token).ok, false)
  const a = ok(preview()); assert.equal(confirm(a.token, { confirm: false }).ok, false); assert.equal(confirm(a.token).ok, false)
  const b = ok(preview()); access.enabled = false; assert.equal(confirm(b.token).ok, false); access.enabled = true
  const c = ok(preview()); access.time = c.expiresAt; assert.equal(confirm(c.token).ok, false)
  assert.equal(db.fingerprint(), initial); assert.equal(db.hasRuleHistory(), false)
  const d = ok(preview()); ok(db.create(object, { title: 'New' }, actor)); assert.equal(confirm(d.token).ok, false)
  assert.deepEqual(db.recordRules(object), [])
})

test('Owner-approved rules survive reopening and govern Project, API and Kaby without leaking the condition', async t => {
  const { db, service, target, door, preview, confirm } = fixture(t)
  const draft = ok(preview()); draft.next[0].when.value = 42
  ok(confirm(draft.token)); assert.equal(confirm(draft.token).ok, false)
  const peer = ok(openDb(db.file)).db
  try {
    assert.deepEqual(peer.recordRules(object), rules)
    assert.equal(peer.create(object, { title: 'Denied', ...sample }, actor).ok, false)
  } finally { peer.close() }
  const ports = { today: () => '2026-12-24' }
  const api = makeApi({ service, ports })
  const agent = Object.fromEntries(tools(service, ports).map(tool => [tool.name, tool]))
  const id = ok(db.create(object, { title: 'Original', progress: 7 }, actor)).record.id
  const initial = db.fingerprint()
  const values = { title: 'Refused', ...sample }
  for (const result of [door.create(values), door.update(id, values), api.write({ ...target, op: 'create', values }), api.write({ ...target, op: 'update', id, values }),
    await agent.records_create.execute({ ...target, records: [values] }), await agent.records_update.execute({ ...target, updates: [{ id, values }] })]) {
    assert.equal(result.ok, false); assert.doesNotMatch(JSON.stringify(result), /Private fixture|check_[0-3]/)
  }
  assert.equal(db.fingerprint(), initial); assert.equal(db.ruleAudit().length, 1)
  const raw = new DatabaseSync(db.file)
  try { assert.throws(() => raw.exec('UPDATE r_project SET progress=13'), /record API/) } finally { raw.close() }
  ok(confirm(ok(preview({ rules: [], samples: [] })).token))
  ok(door.update(id, sample)); assert.equal(db.get(object, id).values.progress, 13); ok(db.verify())
})

test('Unrelated catalogue changes keep rules, and a failed activation leaves no guards or history', t => {
  const { db, preview, confirm } = fixture(t)
  const first = ok(preview())
  const state = db.fingerprint()
  db.together(() => {
    assert.equal(confirm(first.token).code, 'nested')
    ok(db.replaceRules(object, rules, state, actor))
    return { ok: false, message: 'rollback' }
  })
  assert.equal(db.fingerprint(), state); assert.equal(db.hasRuleHistory(), false)
  assert.deepEqual(db.recordRules(object), []); assert.equal(confirm(first.token).ok, false)
  ok(confirm(ok(preview()).token))
  ok(db.addField(object, { key: 'misc', label: 'Extra', type: 'text' }, actor))
  assert.deepEqual(db.recordRules(object), rules)
  assert.equal(db.updateField(object, 'progress', { protection: 'personal' }, actor).ok, false)
  assert.equal(db.create(object, { title: 'Denied', ...sample }, actor).ok, false)
  ok(db.create('contact', { name: 'Unaffected' }, actor)); ok(db.verify())
})

test('Audit is commit-only, replay-safe and atomic with the record and journal', t => {
  const { db, preview, confirm } = fixture(t)
  ok(confirm(ok(preview()).token))
  const id = ok(db.create(object, { title: 'Start', progress: 1 }, actor)).record.id
  const initial = db.fingerprint()
  const aborted = db.together(() => {
    ok(db.update(object, id, { progress: 7 }, actor)); assert.deepEqual(db.ruleAudit(), [])
    return { ok: false, message: 'rollback' }
  })
  assert.equal(aborted.ok, false); assert.deepEqual(db.ruleAudit(), []); assert.equal(db.fingerprint(), initial)
  ok(db.update(object, id, { progress: 7 }, actor))
  const { seq, source, ...op } = db.journal().at(-1)
  assert.equal(ok(db.apply(op)).applied, false)
  assert.equal(db.apply({ ...op, id: '01ARZ3NDEKTSV4RRFFQ69G5FAV', set: sample, prev: { progress: 7 } }).code, 'rule')
  assert.deepEqual(db.ruleAudit(), [{ op: op.id, version: db.info().version, rule: 'check_3', seq }]); ok(db.verify())
})
