// kybernos-db — the shared Projects module: one business base, projects linked to core contacts, the customer's name read when asked and the
// contact's projects found by query. Real SQLite in a temp folder, no real data.

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { contactsDoor } from './modules/contacts.mjs'
import { readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { PROJECTS_MODULE, projectsDoor, projectsManifest } from './modules/projects.mjs'
import { signaturesDoor } from './modules/signatures.mjs'
import { validateModule } from './modules/spec.mjs'
import { makeFacade } from './remote/facade.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-proj-'))
process.on('exit', () => rmSync(root, { recursive: true, force: true }))
let n = 0
const dirFor = () => join(root, 'h' + (n++), 'kybernos-db', 'dbs')
const fresh = () => makeService({ dir: dirFor() })
const businessOf = (service) => service.byId(readBusiness(pathsOf(service.dir).business).db)
const GHOST = '01ARZ3NDEKTSV4RRFFQ69G5FAV'

await ok('the manifest checks in both languages; reads never make a base and link installs once', () => {
  const service = fresh()
  const door = projectsDoor(service)
  for (const read of [() => door.list(), () => door.get(GHOST), () => door.customerOf(GHOST), () => door.projectsOf(GHOST)]) assert.equal(read().error, 'not_linked')
  assert.equal(service.list().length, 0, 'a read makes no base')
  assert.equal(existsSync(pathsOf(service.dir).business), false, 'and no business file')
  const first = door.link({ lang: 'en', by: 'test' })
  assert.equal(first.ok, true, JSON.stringify(first))
  assert.equal(first.installed, true)
  assert.equal(service.list().length, 1, 'one business base')
  const second = door.link({ lang: 'en', by: 'test' })
  assert.deepEqual([second.ok, second.installed, second.db], [true, false, first.db], 'installing again is a no-op')
  const db = service.byId(first.db).db
  assert.deepEqual(db.modules().map((m) => m.id + ':' + m.state), ['core:active', PROJECTS_MODULE + ':active'])
  assert.deepEqual(db.verify().problems, [])
  assert.ok(readdirSync(pathsOf(service.dir).snapshots(first.db)).length >= 1, 'a copy was kept before the module')
  const coreOnly = db.objects({ all: true }).filter((o) => o.key === 'contact')
  const manifest = projectsManifest()
  for (const lang of ['en', 'fr']) assert.equal(validateModule(manifest, coreOnly, { lang }).ok, true, lang + ': ' + JSON.stringify(validateModule(manifest, coreOnly, { lang }).errors))
  assert.deepEqual(manifest.requires, ['core'])
  const project = manifest.objects.find((o) => o.key === 'project')
  const customer = project.fields.find((f) => f.key === 'customer')
  assert.deepEqual([customer.type, customer.to, customer.many === true], ['relation', 'contact', false])
  assert.deepEqual(door.list().records, [])
  service.close()
})

await ok('Projects and Signatures never restore an archived CRM base implicitly', () => {
  const service = fresh()
  const crm = contactsDoor(service).link()
  const db = service.byId(crm.db).db
  const doors = [projectsDoor(service), signaturesDoor(service)]
  for (const door of doors) assert.equal(door.link().db, crm.db)
  db.archive('test')
  const archived = db.info().archived
  assert.notEqual(archived, null)
  for (const door of doors) {
    assert.equal(door.link().error, 'archived')
    assert.equal(door.list().ok, false)
    assert.deepEqual(db.info().archived, archived)
  }
  db.unarchive('test')
  for (const door of doors) assert.deepEqual(door.link(), { ok: true, db: crm.db, installed: false })
  assert.equal(service.list().length, 1)
  service.close()
})

await ok('a project keeps its customer id; a CRM rename shows after reopen, with no copy and no duplicate', () => {
  const service = fresh()
  const door = projectsDoor(service)
  assert.equal(door.link({ lang: 'en', by: 'test' }).ok, true)
  const contacts = contactsDoor(service)
  const crm = contacts.link({ lang: 'en', by: 'test' })
  assert.equal(crm.ok, true, JSON.stringify(crm))
  const C = contacts.create({ name: 'Atelier Horizon', kind: 'company' }, 'test').record.id
  const P = contacts.create({ name: 'Camille Test', kind: 'person', company: C }, 'test').record.id
  const J = door.create({ title: 'Website redesign', customer: C, status: 'planned', start_date: '2026-12-23' }, 'test')
  assert.equal(J.ok, true, JSON.stringify(J))
  assert.equal(J.record.values.customer, C)
  assert.equal(door.customerOf(J.record.id).customer.name, 'Atelier Horizon')
  assert.deepEqual(door.projectsOf(C).projects.map((p) => p.id), [J.record.id])
  assert.equal(door.projectsOf(C).contact.name, 'Atelier Horizon')
  const forPerson = door.create({ title: 'Portfolio', customer: P }, 'test')
  assert.equal(forPerson.ok, true)
  assert.deepEqual(door.projectsOf(P).projects.map((p) => p.id), [forPerson.record.id], 'a person is a contact too')
  const alone = door.create({ title: 'Internal work' }, 'test')
  assert.equal(alone.ok, true)
  assert.equal(door.customerOf(alone.record.id).customer, null, 'a project may have no customer')
  const listed = door.list()
  assert.equal(listed.ok, true)
  assert.equal(listed.records.length, 3)
  const row = listed.records.find((r) => r.id === J.record.id)
  assert.equal(Object.keys(row.values).includes('customer_name'), false, 'no copy of the contact name in the project')
  const renamed = contacts.update(C, { name: 'Atelier Horizon Renamed' }, 'crm')
  assert.equal(renamed.ok, true, JSON.stringify(renamed))
  service.close()
  const again = makeService({ dir: service.dir })
  const reopened = projectsDoor(again)
  const read = reopened.get(J.record.id)
  assert.equal(read.ok, true, JSON.stringify(read))
  assert.equal(read.record.values.customer, C, 'the project kept the id')
  assert.equal(reopened.customerOf(J.record.id).customer.name, 'Atelier Horizon Renamed')
  assert.equal(reopened.projectsOf(C).contact.name, 'Atelier Horizon Renamed')
  const db = again.byId(J.db).db
  assert.equal(db.list('contact').length, 2, 'no duplicate contact on rename')
  assert.equal(db.list('project').length, 3)
  again.close()
})

await ok('projects work with the core alone: no CRM is needed to pick or show a contact', () => {
  const service = fresh()
  const door = projectsDoor(service)
  assert.equal(door.link({ lang: 'fr', by: 'test' }).ok, true)
  const db = businessOf(service).db
  assert.deepEqual(db.modules().map((m) => m.id + ':' + m.state), ['core:active', PROJECTS_MODULE + ':active'])
  assert.equal(contactsDoor(service).list().error, 'not_linked', 'the CRM door still wants the CRM')
  const C = db.create('contact', { name: 'Atelier Horizon', kind: 'company' }, 'test').record
  const J = door.create({ title: 'Website redesign', customer: C.id, status: 'in_progress' }, 'test')
  assert.equal(J.ok, true, JSON.stringify(J))
  assert.equal(door.customerOf(J.record.id).customer.name, 'Atelier Horizon')
  assert.deepEqual(door.projectsOf(C.id).projects.map((p) => p.id), [J.record.id])
  assert.equal(db.update('contact', C.id, { name: 'Atelier Renommé' }, 'test').ok, true)
  assert.equal(door.customerOf(J.record.id).customer.name, 'Atelier Renommé')
  const none = door.create({ title: 'Sans client' }, 'test')
  assert.equal(none.ok, true)
  assert.equal(door.customerOf(none.record.id).customer, null)
  service.close()
})

await ok('a customer must be a live contact of this base; another base is refused, never guessed', () => {
  const a = fresh()
  const b = fresh()
  const doorA = projectsDoor(a)
  const doorB = projectsDoor(b)
  assert.equal(doorA.link({ lang: 'en', by: 'test' }).ok, true)
  assert.equal(doorB.link({ lang: 'en', by: 'test' }).ok, true)
  const dbA = businessOf(a).db
  const dbB = businessOf(b).db
  const ca = dbA.create('contact', { name: 'Atelier Horizon', kind: 'company' }, 'test').record
  const cb = dbB.create('contact', { name: 'Atelier Horizon', kind: 'company' }, 'test').record
  const ja = doorA.create({ title: 'Website redesign', customer: ca.id }, 'test')
  const jb = doorB.create({ title: 'Website redesign', customer: cb.id }, 'test')
  assert.equal(ja.ok, true)
  assert.equal(jb.ok, true)
  assert.equal(doorA.create({ title: 'Ghost', customer: GHOST }, 'test').error, 'missing_contact')
  assert.equal(doorA.create({ title: 'Cross-base', customer: cb.id }, 'test').error, 'missing_contact', 'a contact id of another base is not found')
  assert.equal(doorA.update(ja.record.id, { customer: cb.id }, 'test').error, 'missing_contact')
  assert.equal(doorA.projectsOf(cb.id).error, 'missing_contact')
  assert.equal(dbA.remove('contact', ca.id, 'test').ok, true)
  assert.equal(doorA.customerOf(ja.record.id).customer, null, 'a deleted contact reads as absent, not as a stale name')
  assert.equal(doorA.projectsOf(ca.id).error, 'missing_contact')
  assert.deepEqual(doorA.list().records.map((p) => p.id), [ja.record.id])
  assert.deepEqual(doorB.list().records.map((p) => p.id), [jb.record.id])
  const bound = projectsDoor(a, { db: jb.db })
  assert.equal(bound.list().error, 'wrong_base')
  assert.equal(bound.create({ title: 'X' }, 'test').error, 'wrong_base')
  assert.equal(bound.link({ by: 'test' }).error, 'wrong_base')
  assert.equal(dbA.list('project').length, 1, 'nothing was written through the wrong binding')
  a.close()
  b.close()
})

await ok('a published mirror is read only: reads answer, writes and link never touch the copy on this computer', () => {
  const dir = dirFor()
  const published = new Set()
  const forwarded = []
  const ports = {
    published: (id) => published.has(id),
    facade: (id, rawOf) => makeFacade({ rawOf, row: (op) => { forwarded.push(op); return Promise.resolve({ ok: false, code: 'published', message: 'no' }) } }),
  }
  const service = makeService({ dir, ports })
  const door = projectsDoor(service)
  const linked = door.link({ lang: 'en', by: 'test' })
  assert.equal(linked.ok, true, JSON.stringify(linked))
  const raw = service.raw(linked.db).db
  const C = raw.create('contact', { name: 'Atelier Horizon', kind: 'company' }, 'test').record
  const J = door.create({ title: 'Website redesign', customer: C.id }, 'test')
  assert.equal(J.ok, true)
  const before = raw.fingerprint()
  published.add(linked.db)
  assert.equal(service.byId(linked.db).db.published, true)
  assert.deepEqual(door.list().records.map((p) => p.id), [J.record.id], 'reads still come from the mirror')
  assert.equal(door.customerOf(J.record.id).customer.name, 'Atelier Horizon')
  assert.deepEqual(door.projectsOf(C.id).projects.map((p) => p.id), [J.record.id])
  assert.equal(door.create({ title: 'Written while published' }, 'test').error, 'published')
  assert.equal(door.update(J.record.id, { title: 'Changed' }, 'test').error, 'published')
  assert.equal(door.remove(J.record.id, 'test').error, 'published')
  assert.equal(door.link({ by: 'test' }).error, 'published')
  assert.equal(forwarded.length, 0, 'the hosted row forwarder was never called')
  assert.equal(raw.fingerprint(), before, 'the copy on this computer did not change')
  assert.equal(raw.list('project').length, 1)
  service.close()
})

console.log('\nkybernos-db shared projects: ' + count + ' checks passed')
