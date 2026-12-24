// Real disposable SQLite store. Only the identity, publication state and clock are fixtures.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { openDb } from '../packages/kybernos-db/store/db.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { projectTasksDoor } from '../packages/kybernos-db/modules/project-tasks.mjs'
import { makeProjectEdit } from '../packages/kybernos-db/modules/project-edit.mjs'

const ok = r => { assert.equal(r.ok, true, r.error); return r }
const denied = r => { assert.equal(r.ok, false); assert.deepEqual(Object.keys(r).sort(), ['error', 'ok']); assert.doesNotMatch(r.error, /Private|82193|confidential/) }
const actor = 'editor-001'
const space = 'space-001'
const state = s => [s.fingerprint(), s.journal()]
function fixture (t, member = false) {
  const root = mkdtempSync(join(tmpdir(), 'kb-edit-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const db = ok(projectsDoor(service).link()).db
  ok(projectTasksDoor(service).link())
  const store = ok(service.byId(db)).db
  const project = ok(store.create('project', { title: 'Private', budget: 82193, progress: 10 }, 'test')).record.id
  const task = ok(store.create('project_task', { title: 'Design', project }, 'test')).record.id
  const grants = [{ object: 'project', do: ['read', 'update'], fields: { budget: 'hidden', title: 'read', progress: 'write' } }]
  const profile = () => ok(store.setProfiles([{ id: 'editor', label: 'Editor', grants }], 'test'))
  profile()
  const control = { now: Date.now(), published: false, grant: { db, space, id: actor, ...member ? { kind: 'member', role: 'editor' } : { kind: 'person', role: 'owner' }, status: 'active', write: true } }
  const api = makeApi({ service, ports: { today: () => '2026-12-24' } })
  const ports = { service, api, db, space, now: () => control.now, isPublished: id => id === db ? control.published : true,
    lookupGrant: q => q.db === db && q.space === space && q.id === actor ? control.grant : null }
  const door = makeProjectEdit(ports)
  const preview = (values, id = project, object = 'project') => door.preview({ actor, object, ...id === null ? { op: 'create' } : { op: 'update', id }, values })
  const confirm = (token, changes = {}) => door.confirm({ actor, token, confirm: true, ...changes })
  return { store, control, project, task, ports, preview, confirm, grants, profile, door }
}

test('Customer choice binds both visible revisions and never discloses a previous unlisted name', t => {
  const { store, ports, project } = fixture(t)
  const [a, b] = ['Private', 'Studio'].map(name => ok(store.create('contact', { name }, 'test')).record.id)
  let ids = [a, b]
  const door = makeProjectEdit({ ...ports, listCustomers: () => ids })
  const preview = customer => door.preview({ actor, object: 'project', op: 'update', id: project, values: { customer } })
  const save = token => door.confirm({ actor, token, confirm: true })
  ok(save(ok(preview(a)).token))
  for (const [id, original] of [[a, 'Private'], [b, 'Studio']]) {
    const draft = ok(preview(b))
    for (const name of ['Changed', original]) ok(store.update('contact', id, { name }, 'test'))
    const before = state(store); denied(save(draft.token)); assert.deepEqual(state(store), before)
  }
  const pending = ok(preview(b)); ok(store.remove('contact', b, 'test')); denied(save(pending.token)); denied(preview(b))
  ids = [b]; assert.deepEqual(door.capabilities(actor).customers, []); denied(preview(a))
  const clear = ok(preview(null)); assert.deepEqual(clear.customerNames, { before: null, after: null })
  assert.doesNotMatch(JSON.stringify(clear), /Private/); ok(save(clear.token)); assert.equal(store.get('project', project).values.customer, null)
})

test('Both field rights and a valid synchronous customer list are required', t => {
  const { store, ports, project, grants, profile } = fixture(t, true)
  const id = ok(store.create('contact', { name: 'Private' }, 'test')).record.id
  let calls = 0
  const door = makeProjectEdit({ ...ports, listCustomers: () => { calls++; return [id] } })
  assert.equal(door.capabilities(actor).customers, undefined)
  grants.push({ object: 'contact', do: ['read'], fields: { name: 'hidden' } }); profile()
  assert.equal(door.capabilities(actor).customers, undefined)
  grants[1].fields.name = 'read'; grants[0].fields.customer = 'hidden'; profile()
  assert.equal(door.capabilities(actor).customers, undefined); assert.equal(calls, 0)
  grants[0].fields.customer = 'write'; profile(); assert.equal(door.capabilities(actor).customers.length, 1)
  for (const listCustomers of [() => [id, id], () => ['bad'], () => Array(101).fill(id), async () => [id], () => { throw Error('Private') }]) {
    const edit = makeProjectEdit({ ...ports, listCustomers })
    assert.equal(edit.capabilities(actor).customers, undefined)
    const request = { actor, object: 'project', op: 'update', id: project }
    denied(edit.preview({ ...request, values: { customer: id } })); ok(edit.preview({ ...request, values: { progress: 13 } }))
  }
})

test('Create a project and a linked task, edit both, reopen and check four signed operations', t => {
  const { store, preview, confirm } = fixture(t)
  const before = state(store)
  const values = { title: 'Field work', budget: 0, progress: 0, status: 'planned', health: 'at_risk', start_date: '2028-02-29' }
  const p = ok(preview(values, null))
  assert.deepEqual(p.before, {}); assert.deepEqual(p.after, values); assert.equal(p.id, null)
  values.title = 'Mutated'; p.after.title = 'Not approved'
  denied(confirm(p.token, { actor: 'other-001' }))
  assert.deepEqual(state(store), before)
  const { id } = ok(confirm(p.token)); denied(confirm(p.token))
  const record = store.get('project', id)
  assert.equal(record.values.title, 'Field work'); assert.equal(record.values.currency, null); assert.equal(record.values.budget, 0)
  const child = ok(preview({ project: id, title: 'Visit', due_date: '2028-03-02' }, null, 'project_task'))
  const task = ok(confirm(child.token)).id
  const patch = ok(preview({ progress: 100, end_date: '2028-03-03' }, id))
  assert.deepEqual(patch.before, { progress: 0, end_date: null }); assert.equal(ok(confirm(patch.token)).id, id)
  const edit = ok(preview({ status: 'done', due_date: null }, task, 'project_task'))
  assert.equal(ok(confirm(edit.token)).id, task)
  const again = ok(openDb(store.file)).db
  try {
    assert.equal(again.get('project', id).values.progress, 100)
    assert.equal(again.get('project', id).values.status, 'planned')
    const child = again.get('project_task', task).values
    assert.equal(child.project, id); assert.equal(child.status, 'done'); assert.equal(child.due_date, null)
    const ops = again.journal().slice(before[1].length)
    assert.equal(ops.length, 4)
    for (const op of ops) { assert.equal(op.sign.person.id, actor); assert.ok(op.sign.approval); assert.ok(!JSON.stringify(op).includes(p.token)) }
    ok(again.verify())
  } finally { again.close() }
})

test('Invalid values, assignment fields, custom fields and parent changes never reach approval', t => {
  const { store, preview, project, task } = fixture(t)
  const before = state(store)
  for (const values of [{}, { title: '   ' }, { title: null }, { status: 'at_risk' }, { health: 'done' }, { currency: 'eur' }, { progress: -1 }, { progress: 100.01 }, { start_date: '2027-02-29' }, { end_date: '2027-14-13' }, { budget: Infinity }, { responsible: null }, { customer: null }, { unknown: 'x' }, { progress: 10 }]) denied(preview(values))
  for (const values of [{ title: 'Missing' }, { title: 'Invalid', project: task }, { title: 'Injected', project, assignee: 'member-001' }, { project }]) denied(preview(values, null, 'project_task'))
  denied(preview({ title: 'Other', project }, task, 'project_task')); denied(preview({ status: 'planned' }, task, 'project_task'))
  denied(preview({ title: 'X' }, null, 'contact')); denied(preview({ title: 'X' }, task)); denied(preview({ progress: 25 }, null))
  assert.deepEqual(state(store), before)
})

test('Only permitted actions and fields appear; a revoked profile cannot confirm', t => {
  const { door, grants, profile, store, preview, confirm, task } = fixture(t, true)
  const opts = door.options(actor)
  assert.ok(opts.project.update.includes('progress')); assert.ok(!opts.project.update.includes('budget')); assert.ok(!opts.project.create?.length)
  denied(preview({ title: 'New' }, null)); denied(preview({ title: 'Hidden' })); denied(preview({ budget: 2, progress: 45 })); denied(preview({ title: 'Other' }, task, 'project_task'))
  const p = ok(preview({ progress: 30 })); assert.doesNotMatch(JSON.stringify(p), /Private|82193/)
  assert.doesNotMatch(JSON.stringify(ok(confirm(p.token))), /Private|82193/)
  const next = ok(preview({ progress: 40 })); grants[0].fields.progress = 'read'; profile()
  const before = state(store); denied(confirm(next.token)); assert.deepEqual(state(store), before)
})

test('Cancel, expiry at lock acquisition, missing approval and lost write authority', t => {
  const { store, door, control, preview, confirm } = fixture(t)
  const before = state(store)
  const p = ok(preview({ title: 'New' }, null)); denied(door.cancel({ token: p.token, actor: 'other-001' })); ok(door.cancel({ token: p.token, actor })); denied(confirm(p.token))
  denied(confirm(ok(preview({ progress: 44 })).token, { confirm: false }))
  const together = store.together
  for (const key of ['now', 'published', 'grant']) {
    const saved = control[key]; const change = ok(preview({ progress: 45 }))
    store.together = fn => together(() => { control[key] = key === 'now' ? change.expiresAt : key === 'published' ? true : null; return fn() })
    denied(confirm(change.token)); control[key] = saved; store.together = together; denied(confirm(change.token))
  }
  assert.deepEqual(state(store), before)
})

test('The target and parent revisions survive ABA and prevent stale edits or inserts', t => {
  const { store, preview, confirm, project, task } = fixture(t)
  const pending = [ok(preview({ progress: 15 })), ok(preview({ title: 'Task', project }, null, 'project_task')), ok(preview({ title: 'Task' }, task, 'project_task'))]
  const other = ok(openDb(store.file)).db
  try { for (const progress of [90, 10]) ok(other.update('project', project, { progress }, 'test')) } finally { other.close() }
  const before = state(store); for (const p of pending) denied(confirm(p.token)); assert.deepEqual(state(store), before)
})

test('Ambiguous, missing, asynchronous or throwing authorities are never accepted', t => {
  const { ports, control, project, store } = fixture(t)
  const before = state(store)
  for (const overrides of [{ isPublished: () => undefined }, { isPublished: async () => false }, { lookupGrant: () => { throw Error('confidential') } }, { lookupGrant: async () => control.grant }, ...[{ space: 'other' }, { write: false }, { extra: 1 }, { status: 'revoked' }].map(patch => ({ lookupGrant: () => ({ ...control.grant, ...patch }) }))]) {
    const edit = makeProjectEdit({ ...ports, ...overrides })
    denied(edit.preview({ actor, object: 'project', op: 'update', id: project, values: { progress: 80 } }))
  }
  assert.deepEqual(state(store), before)
})

test('A failure after the nested write rolls back record and journal and spends approval', t => {
  const { store, ports, project } = fixture(t)
  let wrote = false
  const api = { as (who) { const door = ports.api.as(who); return { ...door, write (...args) { ok(door.write(...args)); wrote = true; throw Error('confidential') } } } }
  const edit = makeProjectEdit({ ...ports, api })
  const before = state(store)
  const { token } = ok(edit.preview({ actor, object: 'project', op: 'update', id: project, values: { progress: 80 } }))
  denied(edit.confirm({ actor, token, confirm: true })); assert.ok(wrote); wrote = false
  denied(edit.confirm({ actor, token, confirm: true })); assert.ok(!wrote); assert.deepEqual(state(store), before); ok(store.verify())
})
