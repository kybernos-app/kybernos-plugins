// Temporary business bases and an isolated HTTP listener; no user account or real grants.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { makeFacade } from '../packages/kybernos-db/remote/facade.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { projectTasksDoor } from '../packages/kybernos-db/modules/project-tasks.mjs'
import { ensureBusiness, installModule } from '../packages/kybernos-db/modules/engine.mjs'
import { validateModule } from '../packages/kybernos-db/modules/spec.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'
import { readProjects, READ_PROJECTS_MAX } from '../packages/kybernos-db/modules/project-read.mjs'
import { projectReadHandler } from '../packages/kybernos-db/routes.mjs'
import { sessionSource } from '../packages/kybernos-db/session-guard.mjs'
import { SESSION_SECRET, OTHER_SECRET, sessionCookie } from '../packages/kybernos-db/lib-session-test.mjs'
import { personHeader, PERSON_HEADER } from '../packages/kybernos-gate/core/person-header.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const owner = { kind: 'person', role: 'owner', id: 'owner-001' }
const reader = { kind: 'member', role: 'reader', id: 'reader-001' }
const other = '01ARZ3NDEKTSV4RRFFQ69G5FAV'
function empty (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-read-project-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  return { service, api: makeApi({ service, ports: { today: () => '2026-12-24' } }) }
}
function setup (t) {
  const ctx = empty(t)
  const db = ok(projectsDoor(ctx.service).link()).db
  const store = ok(ctx.service.byId(db)).db
  const read = actor => readProjects({ ...ctx, actor, db })
  ok(store.addField('project', { key: 'internal', type: 'text', label: 'Internal' }, 'test'))
  const project = ok(store.create('project', { title: 'North', health: 'at_risk', status: 'in_progress', budget: 48239, currency: 'CHF', internal: 'Private' }, 'test')).record.id
  assert.equal(ok(read(owner)).tasks, null)
  ok(projectTasksDoor(ctx.service).link())
  const task = ok(store.create('project_task', { title: 'Restricted', project, assignee: 'person-009' }, 'test')).record.id
  const grant = { object: 'project', do: ['read'], fields: { budget: 'hidden', currency: 'hidden' } }
  ok(store.setProfiles([{ id: 'reader', label: 'Reader', grants: [grant] }, { id: 'limited', label: 'Limited', grants: [grant, { object: 'project_task', do: ['read'], fields: { project: 'hidden' } }] }], 'test'))
  return { ...ctx, db, store, read, project, task }
}
const state = store => [store.fingerprint(), store.modules(), store.journal(), store.objects({ all: true })]

test('Opening without a base or with Projects 1.0 does not install or migrate', t => {
  const ctx = empty(t)
  assert.equal(readProjects({ ...ctx, db: other, actor: owner }).ok, false)
  assert.deepEqual(ctx.service.list(), [])
  const paths = pathsOf(ctx.service.dir)
  const { db, id } = ok(ensureBusiness({ service: ctx.service, file: paths.business, snapshotsRoot: join(paths.root, 'versions') }))
  const spec = JSON.parse(readFileSync(new URL('../packages/kybernos-db/fixtures/projects-v1.json', import.meta.url), 'utf8'))
  ok(installModule({ db, module: ok(validateModule(spec, db.objects(), { lang: 'en' })).resolved, snapshots: paths.snapshots(id) }))
  const before = state(db)
  assert.equal(readProjects({ ...ctx, db: id, actor: owner }).ok, false)
  assert.deepEqual(state(db), before)
})

test('Read only the shipped fields in scope; no task without a visible parent', t => {
  const { read, store, project, task, api, db } = setup(t)
  const before = state(store)
  const full = ok(read(owner))
  assert.deepEqual(full.projects.map(r => [r.id, r.values.status, r.values.health]), [[project, 'in_progress', 'at_risk']])
  assert.deepEqual(full.tasks.map(r => [r.id, r.values.project]), [[task, project]])
  assert.doesNotMatch(JSON.stringify(full), /Private|internal|modified|fingerprint/)
  for (const role of ['reader', 'limited']) {
    const view = ok(read({ ...reader, role }))
    assert.equal(view.projects[0].values.title, 'North')
    assert.doesNotMatch(JSON.stringify(view), /48239|CHF|budget|currency|Restricted|person-009|Private/)
  }
  assert.equal(read(reader).tasks, null)
  assert.deepEqual(state(store), before)
  ok(api.write({ db, object: 'project', op: 'delete', id: project }))
  assert.deepEqual(ok(read(owner)).tasks, [])
  assert.equal(ok(read(reader)).tasks, null)
})

test('A bounded response never includes tasks of projects outside the page', t => {
  const { store, read } = setup(t)
  ok(store.together(() => {
    for (let i = 0; i < READ_PROJECTS_MAX; i++) ok(store.create('project', { title: `Sample ${i}` }, 'test'))
    return { ok: true }
  }))
  const page = ok(read(owner))
  assert.equal(page.truncated, true)
  assert.equal(page.projects.length, READ_PROJECTS_MAX)
  const visible = new Set(page.projects.map(p => p.id))
  const omitted = store.list('project', {}).find(p => !visible.has(p.id))
  ok(store.create('project_task', { title: 'Outside', project: omitted.id }, 'test'))
  ok(store.create('project_task', { title: 'Inside', project: page.projects.at(-1).id }, 'test'))
  const tasks = ok(read(owner)).tasks
  assert.ok(tasks.some(r => r.values.title === 'Inside'))
  assert.ok(tasks.every(r => visible.has(r.values.project)))
})

test('A published mirror reads through the facade without forwarding a write', t => {
  const { service, store, db, project } = setup(t)
  const before = state(store)
  let writes = 0
  const mirror = makeService({ dir: service.dir, ports: { published: id => id === db, facade: (id, rawOf) => makeFacade({ rawOf, row: () => { writes++ } }) } })
  t.after(() => mirror.close())
  const api = makeApi({ service: mirror, ports: { today: () => '2026-12-24' } })
  const view = ok(readProjects({ service: mirror, api, actor: reader, db }))
  assert.equal(view.published, true)
  assert.equal(view.projects[0].id, project)
  assert.equal(view.tasks, null)
  assert.equal(writes, 0)
  assert.deepEqual(state(store), before)
})

test('No implicit owner, database selection, stale rights or archived access', t => {
  const ctx = setup(t)
  for (const actor of [undefined, null, {}, { ...owner, id: '' }, { ...reader, role: 'unknown' }, { ...owner, role: 'reader' }]) assert.equal(ctx.read(actor).ok, false)
  assert.equal(readProjects({ ...ctx, db: other, actor: owner }).ok, false)
  ok(ctx.read(reader))
  ok(ctx.store.setProfiles([], 'test'))
  assert.equal(ctx.read(reader).ok, false)
  ok(ctx.store.archive('test'))
  assert.equal(ctx.read(owner).ok, false)
})

test('HTTP: require a session, signed identity and live app grant on each GET', async t => {
  const ctx = setup(t)
  const before = state(ctx.store)
  const active = { ...reader, db: ctx.db, status: 'active' }
  let grant = active
  const old = sessionSource.secret
  sessionSource.secret = () => SESSION_SECRET
  t.after(() => { sessionSource.secret = old })
  const server = createServer(projectReadHandler({ ...ctx, lookupGrant: async ({ id, db }) => {
    if (grant instanceof Error) throw grant
    return id === reader.id && db === ctx.db ? grant : null
  } }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const host = '127.0.0.1:' + server.address().port
  const origin = 'http://' + host
  const headers = { origin, cookie: sessionCookie(host), [PERSON_HEADER]: personHeader(reader.id, SESSION_SECRET, Date.now()) }
  async function get (status, changes = {}, suffix = '', method = 'GET') {
    const res = await fetch(origin + '/projects' + suffix, { headers: { ...headers, ...changes }, method })
    const body = await res.json()
    assert.equal(res.status, status, JSON.stringify(body))
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.doesNotMatch(JSON.stringify(body), /48239|CHF|Restricted|Private|sensitive/)
    if (status !== 200) assert.equal(body.projects, undefined)
    return body
  }
  await get(401, { cookie: '' })
  await get(403, { origin: 'https://example.invalid' })
  await get(405, {}, '', 'POST')
  for (const value of ['', personHeader(reader.id, OTHER_SECRET, Date.now()), personHeader(reader.id, SESSION_SECRET, Date.now() - 600000)]) await get(403, { [PERSON_HEADER]: value })
  await get(403, {}, '?role=owner')
  assert.equal((await get(200)).projects[0].values.title, 'North')
  for (grant of [null, { ...active, status: undefined }, { ...active, status: 'disabled' }, { ...active, id: owner.id }, { ...active, db: other }, { ...active, role: 'owner' }, new Error('sensitive')]) await get(403)
  assert.deepEqual(state(ctx.store), before)
})
