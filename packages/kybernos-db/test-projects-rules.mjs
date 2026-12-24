// Exercise the screens and agent tools against the same temporary business base.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { projectsDoor } from './modules/projects.mjs'

function ok (r) { assert.equal(r.ok, true, JSON.stringify(r)); return r }
function setup (t) {
  const root = mkdtempSync(join(tmpdir(), 'projects-rules-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const door = projectsDoor(service)
  const target = { db: ok(door.link()).db, object: 'project' }
  const db = ok(service.byId(target.db)).db
  const api = makeApi({ service, ports: { today: () => '2026-12-24' } })
  const agent = Object.fromEntries(tools(service, { today: () => '2026-12-24' }).map(tool => [tool.name, tool]))
  return { target, db, door, api, agent, service }
}

for (const path of ['project', 'screens', 'agent']) test(`Projects: ${path} validates creates and edits before writing`, async t => {
  const { target, db, door, api, agent } = setup(t)
  const create = values => path === 'project' ? door.create(values) : path === 'screens' ? api.write({ ...target, op: 'create', values }) : agent.records_create.execute({ ...target, records: [values] })
  const update = (id, values) => path === 'project' ? door.update(id, values) : path === 'screens' ? api.write({ ...target, op: 'update', id, values }) : agent.records_update.execute({ ...target, updates: [{ id, values }] })
  ok(await create({ title: 'Original', progress: 0, currency: 'EUR' }))
  const record = ok(door.list()).records[0]
  const contact = ok(db.create('contact', { name: 'Former client' }, 'test')).record.id
  ok(db.remove('contact', contact, 'test'))
  const journal = db.journal().length
  for (const bad of [{ progress: -1 }, { progress: 100.01 }, { currency: 'usd' }, { currency: 'EU' }, { health: 'done' }, { customer: contact }]) {
    const values = { title: 'Refused', ...bad }
    assert.equal((await create(values)).ok, false, JSON.stringify(bad))
    assert.equal((await update(record.id, values)).ok, false, JSON.stringify(bad))
    assert.deepEqual(ok(door.list()).records, [record])
    assert.equal(db.journal().length, journal)
  }
  ok(await update(record.id, { progress: 100, currency: null }))
  assert.equal(door.get(record.id).record.values.progress, 100)
  assert.equal(door.get(record.id).record.values.currency, null)
})

const query = { flt: JSON.stringify({ conj: 'and', items: [{ k: 'health', op: 'is', v: 'at_risk' }] }), sorts: JSON.stringify([{ k: 'budget', dir: 'desc' }]) }
test('Projects: risk is independent of status; amounts sort numerically within one currency', t => {
  const { target, door, api, service } = setup(t)
  for (const [title, status, health, budget] of [['A', 'planned', 'at_risk', 900], ['B', 'in_progress', 'on_track', 90000], ['C', 'in_progress', 'at_risk', 18000]]) {
    ok(door.create({ title, status, health, budget, currency: 'EUR' }))
  }
  const result = ok(api.records({ ...target, ...query }))
  assert.deepEqual(result.records.map(r => [r.values.title, r.values.budget]), [['C', 18000], ['A', 900]])
  // A synthetic view in a disposable database, not a save in the user's workspace.
  const state = { flt: JSON.parse(query.flt), sorts: JSON.parse(query.sorts), hidden: [] }
  const view = { name: 'Test fixture', kind: 'cards', state }
  const saved = ok(api.view({ ...target, op: 'save', view })).view
  service.close()
  const reopened = makeService({ dir: service.dir })
  try {
    const screens = makeApi({ service: reopened, ports: { today: () => '2026-12-24' } })
    const views = ok(screens.state()).dbs[0].objects.find(o => o.key === 'project').views
    assert.equal(views.length, 3)
    const restored = views.find(v => v.id === saved.id)
    assert.equal(restored.kind, 'cards')
    assert.deepEqual(restored.state, state)
    const rows = ok(screens.records({ ...target, flt: JSON.stringify(restored.state.flt), sorts: JSON.stringify(restored.state.sorts) }))
    assert.deepEqual(rows.records.map(r => r.id), result.records.map(r => r.id))
  } finally { reopened.close() }
})

test('Projects: a scoped editor can change progress but not see or write the budget', t => {
  const { target, db, door, api } = setup(t)
  const { id } = ok(door.create({ title: 'Project', budget: 58231, currency: 'CHF' })).record
  ok(db.setProfiles([{ id: 'editor', label: 'Editor', grants: [{ object: 'project', do: ['read', 'update'], fields: { title: 'read', progress: 'write', budget: 'hidden', currency: 'hidden' } }] }], 'test'))
  const editor = api.as({ kind: 'member', role: 'editor', id: 'test-editor' })
  const edit = values => editor.write({ ...target, id, op: 'update', values })
  const visible = ok(editor.records(target)).records[0].values
  assert.equal(visible.title, 'Project')
  assert.equal(Object.hasOwn(visible, 'budget'), false)
  assert.equal(Object.hasOwn(visible, 'currency'), false)
  assert.equal(edit({ budget: 5, progress: 80 }).ok, false)
  assert.equal(door.get(id).record.values.progress, null)
  assert.equal(edit({ progress: 101 }).ok, false)
  const saved = ok(edit({ progress: 20 }))
  assert.doesNotMatch(JSON.stringify([saved, ok(editor.journal({ db: target.db }))]), /58231|CHF/)
  assert.equal(door.get(id).record.values.budget, 58231)
  assert.equal(door.get(id).record.values.progress, 20)
})
