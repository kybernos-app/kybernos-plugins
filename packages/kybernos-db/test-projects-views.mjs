// kybernos-db — Projects acceptance through the API the screens use (api.mjs): a throwaway business base, link, state and records,
// the shipped table and board views, a contact renamed and read again after reopening, and a member without a profile refused.
// Real SQLite in a temp folder, invented data only.

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { PROJECTS_MODULE, projectsDoor } from './modules/projects.mjs'

let count = 0
const ok = (label, fn) => { fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-proj-views-'))
process.on('exit', () => rmSync(root, { recursive: true, force: true }))
const dir = join(root, 'kybernos-db', 'dbs')
const today = () => '2026-12-23'

let service = makeService({ dir })
let api = makeApi({ service, ports: { today } })
const door = projectsDoor(service)

ok('link makes one isolated business base; the screens API sees its modules, table fields and shipped views', () => {
  assert.equal(existsSync(pathsOf(service.dir).business), false, 'a read before link makes no base')
  assert.deepEqual(api.state().dbs, [], 'no app before link')
  assert.equal(service.list().length, 0)
  const linked = door.link({ lang: 'en', by: 'recette' })
  assert.equal(linked.ok, true, JSON.stringify(linked))
  assert.equal(linked.installed, true)
  assert.equal(pathsOf(service.dir).business.startsWith(root), true, 'the base lives under the throwaway folder')
  assert.equal(readBusiness(pathsOf(service.dir).business).db, linked.db)
  assert.equal(service.list().length, 1, 'one business base')
  const state = api.state()
  assert.equal(state.ok, true, JSON.stringify(state))
  assert.equal(state.dbs.length, 1)
  const db = state.dbs[0]
  assert.equal(db.id, linked.db)
  assert.deepEqual(db.modules.map((m) => m.id + ':' + m.state), ['core:active', PROJECTS_MODULE + ':active'])
  const table = db.objects.find((o) => o.key === 'project')
  assert.ok(table, 'the projects table is listed')
  assert.deepEqual(table.fields.map((f) => f.key), ['title', 'customer', 'status', 'start_date', 'end_date', 'budget', 'currency', 'progress', 'health'])
  const customer = table.fields.find((f) => f.key === 'customer')
  assert.deepEqual([customer.type, customer.to, customer.many === true], ['relation', 'contact', false])
  const status = table.fields.find((f) => f.key === 'status')
  assert.deepEqual(status.options.map((o) => o.key), ['planned', 'in_progress', 'done', 'cancelled'])
  const views = Object.fromEntries(table.views.map((v) => [v.id, v]))
  assert.deepEqual(Object.keys(views).sort(), ['project-all', 'project-by-status'])
  assert.deepEqual([views['project-all'].name, views['project-all'].kind, views['project-all'].fav], ['All projects', 'table', true])
  assert.deepEqual([views['project-by-status'].name, views['project-by-status'].kind, views['project-by-status'].by], ['By status', 'board', 'status'])
  assert.ok(table.stamps['project-all'] && table.stamps['project-by-status'], 'both views are stamped for the screens')
  assert.deepEqual(api.records({ db: db.id, object: 'project' }).records, [])
})

let dbId, C, P1, P2, P3
ok('the screens API creates a fictional contact and projects, then reads them back for the table and the board', () => {
  dbId = api.state().dbs[0].id
  const contact = api.write({ db: dbId, object: 'contact', op: 'create', values: { name: 'Atelier Fictif', kind: 'company' } })
  assert.equal(contact.ok, true, JSON.stringify(contact))
  C = contact.record.id
  const add = (values) => {
    const r = api.write({ db: dbId, object: 'project', op: 'create', values })
    assert.equal(r.ok, true, JSON.stringify(r))
    return r.record
  }
  P1 = add({ title: 'Refonte fictive', customer: C, status: 'planned', start_date: '2026-12-23' })
  P2 = add({ title: 'Campagne fictive', customer: C, status: 'in_progress' })
  P3 = add({ title: 'Interne fictif', status: 'done' })
  assert.deepEqual([P1.values.customer, P2.values.customer, P3.values.customer], [C, C, null])
  const all = api.records({ db: dbId, object: 'project' })
  assert.equal(all.ok, true, JSON.stringify(all))
  assert.deepEqual([all.total, all.matched, all.truncated], [3, 3, false])
  assert.deepEqual(all.records.map((r) => r.id).sort(), [P1.id, P2.id, P3.id].sort())
  const byId = Object.fromEntries(all.records.map((r) => [r.id, r]))
  assert.deepEqual([byId[P1.id].values.title, byId[P1.id].values.customer, byId[P1.id].values.status], ['Refonte fictive', C, 'planned'])
  assert.equal(Object.keys(byId[P1.id].values).includes('customer_name'), false, 'the project copies no contact name')
  const sorted = api.records({ db: dbId, object: 'project', sorts: JSON.stringify([{ k: 'title', dir: 'asc' }]) })
  assert.equal(sorted.ok, true, JSON.stringify(sorted))
  assert.deepEqual(sorted.records.map((r) => r.values.title), ['Campagne fictive', 'Interne fictif', 'Refonte fictive'], 'the table reads sorted records')
  const counts = {}
  for (const r of all.records) counts[r.values.status || ''] = (counts[r.values.status || ''] || 0) + 1
  assert.deepEqual(counts, { planned: 1, in_progress: 1, done: 1 }, 'the board groups records by its choice field')
  const linked = api.links({ db: dbId, object: 'contact', id: C })
  assert.equal(linked.ok, true, JSON.stringify(linked))
  const group = linked.groups.find((g) => g.object === 'project' && g.field === 'customer')
  assert.ok(group, 'the contact links to its projects')
  assert.equal(group.count, 2)
  assert.deepEqual(group.records.map((r) => r.id).sort(), [P1.id, P2.id].sort())
  assert.equal(group.inverse, 'Projects')
  assert.deepEqual(group.records.map((r) => r.title).sort(), ['Campagne fictive', 'Refonte fictive'])
})

ok('a contact renamed is read with the new name after reopening, through the screens API, with no copy and no duplicate', () => {
  const renamed = api.write({ db: dbId, object: 'contact', op: 'update', id: C, values: { name: 'Atelier Fictif Renommé' } })
  assert.equal(renamed.ok, true, JSON.stringify(renamed))
  service.close()
  service = makeService({ dir })
  api = makeApi({ service, ports: { today } })
  const state = api.state()
  assert.equal(state.ok, true, JSON.stringify(state))
  assert.equal(state.dbs.length, 1, 'still the one base')
  const db = state.dbs[0]
  assert.equal(db.id, dbId)
  assert.deepEqual(db.modules.map((m) => m.id + ':' + m.state), ['core:active', PROJECTS_MODULE + ':active'])
  const table = db.objects.find((o) => o.key === 'project')
  const views = Object.fromEntries(table.views.map((v) => [v.id, v.kind]))
  assert.deepEqual(views, { 'project-all': 'table', 'project-by-status': 'board' }, 'both views survive reopening')
  const projects = api.records({ db: dbId, object: 'project' })
  assert.equal(projects.ok, true, JSON.stringify(projects))
  assert.equal(projects.total, 3)
  const kept = projects.records.find((r) => r.id === P1.id)
  assert.equal(kept.values.customer, C, 'the project kept the contact id, not a copy of the name')
  const contacts = api.records({ db: dbId, object: 'contact' })
  assert.equal(contacts.ok, true, JSON.stringify(contacts))
  assert.equal(contacts.total, 1, 'no duplicate contact on rename')
  assert.equal(contacts.records[0].values.name, 'Atelier Fictif Renommé')
  const contactById = Object.fromEntries(contacts.records.map((r) => [r.id, r]))
  assert.equal(contactById[kept.values.customer].values.name, 'Atelier Fictif Renommé', 'the project screen resolves its customer to the renamed contact')
  const linked = api.links({ db: dbId, object: 'contact', id: C })
  assert.equal(linked.ok, true, JSON.stringify(linked))
  const group = linked.groups.find((g) => g.object === 'project' && g.field === 'customer')
  assert.equal(group.count, 2)
  assert.deepEqual(group.records.map((r) => r.id).sort(), [P1.id, P2.id].sort())
})

ok('a member without a profile is refused on every screens call and sees no base', () => {
  const member = api.as({ kind: 'member', role: 'member', id: 'recette-member' })
  const refused = (r) => {
    assert.equal(r.ok, false, JSON.stringify(r))
    assert.equal(r.error, 'forbidden', JSON.stringify(r))
    assert.equal(r.reason, 'no-profile', JSON.stringify(r))
  }
  refused(member.records({ db: dbId, object: 'project' }))
  refused(member.records({ db: dbId, object: 'contact' }))
  refused(member.links({ db: dbId, object: 'contact', id: C }))
  refused(member.write({ db: dbId, object: 'project', op: 'create', values: { title: 'Membre fictif' } }))
  refused(member.write({ db: dbId, object: 'contact', op: 'update', id: C, values: { name: 'Interdit' } }))
  const state = member.state()
  assert.equal(state.ok, true, JSON.stringify(state))
  assert.deepEqual(state.dbs, [], 'a member without a profile is shown no base')
  assert.equal(JSON.stringify(state).includes('Atelier Fictif'), false)
  const view = member.view({ db: dbId, object: 'project', op: 'save', view: { name: 'Membre', kind: 'table' } })
  assert.equal(view.ok, false)
  assert.equal(view.error, 'forbidden')
  assert.equal(api.records({ db: dbId, object: 'project' }).total, 3, 'nothing was written by the refused member')
  assert.equal(api.records({ db: dbId, object: 'contact' }).records[0].values.name, 'Atelier Fictif Renommé')
})

service.close()
rmSync(root, { recursive: true, force: true })
console.log('\nkybernos-db projects views: ' + count + ' checks passed')
