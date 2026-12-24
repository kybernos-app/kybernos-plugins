// Local Project assignments: synthetic authority, disposable business base, real SQLite transactions.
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
import { makeProjectAssign } from '../packages/kybernos-db/modules/project-assign.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const denied = r => { assert.equal(r.ok, false); assert.doesNotMatch(JSON.stringify(r), /Private|82193|confidential|member-002/) }
const actor = 'editor-001'
const person = 'member-002'
const space = 'space-001'
const state = s => [s.fingerprint(), s.journal()]
function fixture (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-assign-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const db = ok(projectsDoor(service).link()).db
  ok(projectTasksDoor(service).link())
  const store = ok(service.byId(db)).db
  const project = ok(store.create('project', { title: 'Private', budget: 82193 }, 'test')).record.id
  const task = ok(store.create('project_task', { title: 'Design', project }, 'test')).record.id
  const grants = [{ object: 'project', do: ['read', 'update'], fields: { budget: 'hidden', responsible: 'write' } }, { object: 'project_task', do: ['read', 'update'], fields: { assignee: 'write' } }]
  const profile = () => ok(store.setProfiles([{ id: 'editor', label: 'Editor', grants }], 'test'))
  profile()
  const control = { now: Date.now(), published: false, grant: { db, space, id: actor, kind: 'member', role: 'editor', status: 'active', write: true }, member: { space, id: person, status: 'active' } }
  const api = makeApi({ service, ports: { today: () => '2026-12-24' } })
  const ports = { service, api, db, space, now: () => control.now, isPublished: id => id === db ? control.published : true,
    lookupGrant: q => q.db === db && q.space === space && q.id === actor ? control.grant : null,
    lookupMember: q => q.space === space && q.id === person ? control.member : null }
  const door = makeProjectAssign(ports)
  const preview = (changes = {}) => door.preview({ actor, field: 'responsible', id: project, person, ...changes })
  const confirm = (token, changes = {}) => door.confirm({ actor, token, confirm: true, ...changes })
  return { store, control, project, task, ports, preview, confirm, grants, profile }
}

test('Preview is read-only; only the approving editor can commit once and reopen the signed change', t => {
  const { store, project, preview, confirm, control } = fixture(t)
  const before = state(store)
  const p = ok(preview())
  assert.deepEqual([p.field, p.id, p.before, p.after, p.expiresAt], ['responsible', project, null, person, control.now + 300000])
  assert.doesNotMatch(JSON.stringify(p), /82193|Private/)
  denied(confirm(p.token, { actor: 'other-001' }))
  assert.deepEqual(state(store), before)
  const result = ok(confirm(p.token))
  assert.doesNotMatch(JSON.stringify(result), /82193|Private/)
  denied(confirm(p.token)); denied(preview())
  const again = ok(openDb(store.file)).db
  try {
    assert.equal(again.get('project', project).values.responsible, person)
    const ops = again.journal().slice(before[1].length)
    assert.equal(ops.length, 1)
    assert.equal(ops[0].sign.person.id, actor)
    assert.ok(ops[0].sign.approval)
    assert.ok(!JSON.stringify(ops).includes(p.token))
    ok(again.verify())
  } finally { again.close() }
})

test('An owner may assign a task and explicitly remove its assignee', t => {
  const { control, task, store, preview, confirm } = fixture(t)
  Object.assign(control.grant, { kind: 'person', role: 'owner' })
  const input = { field: 'assignee', id: task }
  ok(confirm(ok(preview(input)).token))
  assert.equal(store.get('project_task', task).values.assignee, person)
  const p = ok(preview({ ...input, person: null }))
  assert.deepEqual([p.before, p.after], [person, null])
  ok(confirm(p.token))
  assert.equal(store.get('project_task', task).values.assignee, null)
  ok(store.verify())
})

test('No implicit approval, wrong target, unknown identity, expired token or cross-instance confirmation', t => {
  const { preview, confirm, store, control, task, ports } = fixture(t)
  const before = state(store)
  for (const changes of [{ field: 'budget' }, { id: task }, { person: '' }, { person: 'member-003' }, { actor: undefined }, { actor: { role: 'owner' } }]) denied(preview(changes))
  for (const value of [false, undefined, 'true', 1]) denied(confirm(ok(preview()).token, { confirm: value }))
  const p = ok(preview())
  denied(makeProjectAssign(ports).confirm({ actor, token: p.token, confirm: true }))
  control.now = p.expiresAt
  denied(confirm(p.token))
  assert.deepEqual(state(store), before)
})

test('Publication, membership and write grants are checked again, never inferred', t => {
  const { preview, confirm, store, control } = fixture(t)
  const before = state(store)
  for (const [key, values] of [
    ['published', [true, null, undefined, Promise.resolve(false)]],
    ['member', [null, {}, { ...control.member, space: 'space-002' }, { ...control.member, id: actor }, { ...control.member, status: 'revoked' }, [control.member], Promise.resolve(control.member)]],
    ['grant', [null, { ...control.grant, status: 'revoked' }, { ...control.grant, write: undefined }, { ...control.grant, space: 'space-002' }, { ...control.grant, db: 'wrong' }, { ...control.grant, kind: 'agent' }, Promise.resolve(control.grant)]]
  ]) {
    const good = control[key]
    for (const value of values) {
      const p = ok(preview())
      control[key] = value
      denied(preview()); denied(confirm(p.token))
      control[key] = good
      denied(confirm(p.token))
    }
  }
  assert.deepEqual(state(store), before)
})

test('A second SQLite connection changing a value and restoring it invalidates the preview', t => {
  const { store, project, preview, confirm } = fixture(t)
  const p = ok(preview())
  const other = ok(openDb(store.file)).db
  try {
    for (const title of ['Changed', 'Private']) ok(other.update('project', project, { title }, 'test'))
  } finally { other.close() }
  const before = state(store)
  denied(confirm(p.token)); assert.deepEqual(state(store), before)
})

test('A task needs an accessible live parent and a readable relation', t => {
  const { store, project, task, preview, confirm, grants, profile } = fixture(t)
  const input = { field: 'assignee', id: task }
  const p = ok(preview(input))
  grants[1].fields.project = 'hidden'; profile()
  denied(preview(input)); denied(confirm(p.token))
  delete grants[1].fields.project; profile()
  const next = ok(preview(input))
  ok(store.remove('project', project, 'test'))
  const before = state(store)
  denied(preview(input)); denied(confirm(next.token)); assert.deepEqual(state(store), before)
})

test('Field restrictions, a changed role and archival stop pending writes', t => {
  const { store, preview, confirm, grants, profile, control } = fixture(t)
  for (const mode of ['read', 'hidden']) {
    const p = ok(preview())
    grants[0].fields.responsible = mode; profile()
    denied(preview()); denied(confirm(p.token))
    grants[0].fields.responsible = 'write'; profile()
  }
  const p = ok(preview())
  Object.assign(control.grant, { kind: 'person', role: 'owner' })
  denied(confirm(p.token))
  const next = ok(preview())
  ok(store.archive('test'))
  denied(preview()); denied(confirm(next.token))
  assert.equal(store.journal().filter(o => o.kind === 'update').length, 0)
})

test('A revocation at lock acquisition or an unavailable authority prevents any change', t => {
  const { control, store, preview, confirm, project, ports } = fixture(t)
  const before = state(store)
  const p = ok(preview())
  const together = store.together
  store.together = fn => together(() => { control.member.status = 'revoked'; return fn() })
  denied(confirm(p.token))
  control.member.status = 'active'
  for (const key of ['lookupGrant', 'lookupMember', 'isPublished']) {
    const door = makeProjectAssign({ ...ports, [key]: () => { throw new Error('confidential') } })
    denied(door.preview({ actor, field: 'responsible', id: project, person }))
  }
  assert.deepEqual(state(store), before)
})

test('Two outstanding approvals for the same change cannot duplicate the operation', t => {
  const { store, preview, confirm } = fixture(t)
  const count = store.journal().length
  const first = ok(preview()); const second = ok(preview())
  assert.notEqual(first.token, second.token)
  ok(confirm(second.token)); denied(confirm(first.token))
  assert.equal(store.journal().length, count + 1)
})

test('A preview expiring while acquiring the SQLite lock cannot commit', t => {
  const { control, store, preview, confirm } = fixture(t)
  const before = state(store)
  const p = ok(preview())
  const together = store.together
  // Advance the clock only after BEGIN IMMEDIATE; no wall-clock delay or flaky lock race.
  store.together = fn => together(() => { control.now = p.expiresAt; return fn() })
  denied(confirm(p.token))
  assert.deepEqual(state(store), before)
})

test('The project parent revision and active extension must still match at confirmation', t => {
  const { store, task, project, preview, confirm } = fixture(t)
  const input = { field: 'assignee', id: task }
  const p = ok(preview(input))
  ok(store.update('project', project, { title: 'Revised' }, 'test'))
  denied(confirm(p.token))
  const next = ok(preview())
  const modules = store.modules
  store.modules = () => modules().filter(m => m.id !== 'project-tasks')
  denied(preview()); denied(confirm(next.token))
  store.modules = () => [...modules(), ...modules()]
  denied(preview())
  assert.equal(store.get('project', project).values.responsible, null)
})

test('A failure after the nested write rolls back both row and journal; approval is spent', t => {
  const { ports, store, project } = fixture(t)
  let wrote = false
  const api = { as (who) {
    const door = ports.api.as(who)
    return { ...door, write (...args) { wrote = door.write(...args).ok; throw new Error('confidential') } }
  } }
  const service = makeProjectAssign({ ...ports, api })
  const before = state(store)
  const { token } = ok(service.preview({ actor, field: 'responsible', id: project, person }))
  denied(service.confirm({ actor, token, confirm: true })); assert.equal(wrote, true)
  wrote = false
  denied(service.confirm({ actor, token, confirm: true })); assert.equal(wrote, false)
  assert.deepEqual(state(store), before); ok(store.verify())
})
