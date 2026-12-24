// Exercise the optional extension through the same records, links and grants as the screens.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { rollbackModule } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { projectsDoor } from './modules/projects.mjs'
import { projectTasksDoor, projectTasksManifest } from './modules/project-tasks.mjs'
import { checkModule, resolveModule } from './modules/spec.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const ghost = '01ARZ3NDEKTSV4RRFFQ69G5FAV'
const screens = service => makeApi({ service, ports: { today: () => '2026-12-24' } })
function setup (t, lang = 'en') {
  const root = mkdtempSync(join(tmpdir(), 'kb-project-tasks-'))
  const dir = join(root, 'kybernos-db', 'dbs')
  const service = makeService({ dir })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const extension = projectTasksDoor(service)
  assert.equal(extension.link().ok, false)
  assert.equal(service.list().length, 0)
  const id = ok(projectsDoor(service).link({ lang })).db
  const db = ok(service.byId(id)).db
  const project = { db: id, object: 'project' }
  const task = { db: id, object: 'project_task' }
  return { dir, service, db, project, task, extension, api: screens(service) }
}
const create = (api, target, values) => ok(api.write({ ...target, op: 'create', values })).record.id
const linked = (api, project, id) => ok(api.links({ ...project, id })).groups.filter(g => g.object === 'project_task' && g.field === 'project').flatMap(g => g.records.map(r => r.id))

for (const lang of ['en', 'fr']) test(`Project tasks (${lang}): install once, move a task, delete and restore, reopen`, t => {
  const { dir, service, db, project, task, extension, api } = setup(t, lang)
  const first = create(api, project, { title: 'North', budget: 1200, currency: 'EUR' })
  const snapshots = () => readdirSync(pathsOf(dir).snapshots(project.db))
  const before = snapshots()
  assert.equal(projectTasksDoor(service, { db: ghost }).link().ok, false)
  assert.equal(ok(extension.link()).installed, true)
  const after = snapshots()
  assert.equal(after.filter(n => !before.includes(n)).length, 1)
  assert.equal(ok(extension.link()).installed, false)
  assert.deepEqual(snapshots(), after)
  const objects = ok(api.state()).dbs[0].objects
  const tasks = objects.find(o => o.key === task.object)
  assert.deepEqual(tasks.views.map(v => v.kind).sort(), ['board', 'table'])
  assert.equal(tasks.fields.find(f => f.key === 'assignee').type, 'person')
  assert.equal(objects.find(o => o.key === project.object).fields.find(f => f.key === 'responsible').type, 'person')
  assert.equal(db.get('project', first).values.budget, 1200)
  const second = create(api, project, { title: 'South', responsible: 'member-A' })
  for (const values of [{ title: 'Missing' }, { title: 'Unknown', project: ghost }, { project: first, title: 'Invalid', status: 'invalid' }]) {
    assert.equal(api.write({ ...task, op: 'create', values }).ok, false)
  }
  const id = create(api, task, { title: 'Plan', project: first, assignee: 'member-B', status: 'todo', due_date: '2027-01-05' })
  assert.deepEqual(linked(api, project, first), [id])
  assert.equal(api.write({ ...task, op: 'update', id, values: { project: null } }).ok, false)
  ok(api.write({ ...task, op: 'update', id, values: { project: second, status: 'in_progress' } }))
  assert.deepEqual(linked(api, project, first), [])
  assert.deepEqual(linked(api, project, second), [id])
  ok(api.write({ ...task, op: 'delete', id }))
  assert.deepEqual(linked(api, project, second), [])
  ok(api.write({ ...task, op: 'restore', id }))
  ok(api.write({ ...project, op: 'delete', id: first }))
  assert.equal(api.write({ ...task, op: 'update', id, values: { project: first } }).ok, false)
  ok(api.write({ ...project, op: 'delete', id: second }))
  assert.equal(ok(api.records(task)).records[0].values.project, second)
  assert.equal(api.write({ ...task, op: 'create', values: { title: 'Late', project: second } }).ok, false)
  ok(api.write({ ...project, op: 'restore', id: second }))
  assert.deepEqual(linked(api, project, second), [id])
  service.close()
  const next = makeService({ dir })
  try {
    const again = screens(next)
    assert.deepEqual(linked(again, project, second), [id])
    const rows = ok(again.records(task)).records
    assert.equal(rows.length, 1)
    assert.equal(rows[0].values.assignee, 'member-B')
    assert.equal(rows[0].values.project, second)
    assert.equal(ok(again.records(project)).records[0].values.responsible, 'member-A')
    assert.deepEqual(next.byId(project.db).db.verify().problems, [])
  } finally { next.close() }
})

test('Assignment never grants access; a project-only reader sees no task backlinks', t => {
  const { extension, db, api, project, task } = setup(t)
  ok(extension.link())
  const id = create(api, project, { title: 'Visible', responsible: 'member-A' })
  const tid = create(api, task, { title: 'Restricted', project: id, assignee: 'member-A', status: 'todo' })
  ok(db.setProfiles([{ id: 'reader', label: 'Reader', grants: [{ object: 'project', do: ['read'] }] }], 'test'))
  const reader = api.as({ kind: 'member', role: 'reader', id: 'member-A' })
  assert.equal(ok(reader.records(project)).total, 1)
  assert.deepEqual(linked(reader, project, id), [])
  assert.equal(reader.records(task).error, 'forbidden')
  assert.equal(reader.write({ ...task, id: tid, op: 'update', values: { status: 'done' } }).error, 'forbidden')
  assert.equal(db.get(task.object, tid).values.status, 'todo')
})

test('Only a shipped table can require an existing active parent', t => {
  const { db } = setup(t)
  const mod = resolveModule(projectTasksManifest(), 'en')
  const ctx = db.objects()
  const plan = ok(checkModule(mod, ctx)).plan
  assert.equal(plan.create[0].fields.find(f => f.key === 'project').required, true)
  const rejected = result => assert.ok(result.errors.some(e => e.includes('a required link needs')), JSON.stringify(result))
  rejected(checkModule({ ...mod, id: 'project-task' }, ctx, { custom: true }))
  rejected(checkModule(mod, ctx.map(o => o.key === 'project' ? { ...o, archived: 'test' } : o)))
  mod.objects[0].fields.find(f => f.key === 'project').to = 'project_task'
  rejected(checkModule(mod, ctx))
})

test('A failure on the second view rolls back the entire extension', t => {
  const { db, service, extension } = setup(t)
  const state = () => [db.objects({ all: true }), db.modules(), db.journal(), db.listViews('project')]
  const before = state()
  let writes = 0
  const broken = { ...db, saveView (...args) {
    if (++writes === 2) return { ok: false, message: 'simulated failure' }
    return db.saveView(...args)
  } }
  const door = projectTasksDoor({ dir: service.dir, byId: id => ({ ...service.byId(id), db: broken }) })
  assert.equal(door.link().error, 'failed')
  assert.equal(writes, 2)
  assert.deepEqual(state(), before)
  assert.equal(ok(extension.link()).installed, true)
})

test('Reactivating a removed extension restores both views and existing tasks', t => {
  const { db, extension, api, project, task } = setup(t)
  ok(extension.link())
  const id = create(api, project, { title: 'Original' })
  const tid = create(api, task, { title: 'Keep', project: id })
  ok(rollbackModule({ db, id: 'project-tasks' }))
  assert.equal(ok(extension.link()).reactivated, true)
  assert.equal(db.listViews(task.object).length, 2)
  assert.deepEqual(linked(api, project, id), [tid])
})

for (const collision of ['field', 'table', 'view']) test(`Project tasks: refuse a custom ${collision} without partial installation`, t => {
  const { db, extension } = setup(t)
  if (collision === 'view') ok(db.saveView('project', { id: 'project-task-all', name: 'Custom', kind: 'table' }, 'test'))
  else if (collision === 'field') ok(db.addField('project', { key: 'responsible', type: 'text', label: 'Custom' }, 'test'))
  else ok(db.addObject({ key: 'project_task', label: 'Custom', title: 'name', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] }, 'test'))
  const state = [db.objects({ all: true }), db.modules()]
  assert.equal(extension.link().ok, false)
  assert.deepEqual([db.objects({ all: true }), db.modules()], state)
})
