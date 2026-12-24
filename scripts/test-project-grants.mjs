// An administrator's explicit app grants, never a user's account or a live profile.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, existsSync, linkSync, renameSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { apply, dbsDir } from '../packages/kybernos-db/index.js'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { projectGrants } from '../packages/kybernos-db/modules/project-grants.mjs'
import { sessionSource } from '../packages/kybernos-db/session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from '../packages/kybernos-db/lib-session-test.mjs'
import { personHeader, PERSON_HEADER } from '../packages/kybernos-gate/core/person-header.mjs'

const member = { id: 'tester-001', kind: 'member', role: 'reader', status: 'active' }
const owner = { id: 'tester-002', kind: 'person', role: 'owner', status: 'active' }
const other = '01ARZ3NDEKTSV4RRFFQ69G5FAV'
const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const unix = { skip: process.platform === 'win32' }
function fixture () {
  const root = mkdtempSync(join(tmpdir(), 'kb-project-grants-'))
  const home = join(root, 'home')
  const file = join(root, 'grants.json')
  const service = makeService({ dir: dbsDir(home) })
  const db = ok(projectsDoor(service).link()).db
  const store = ok(service.byId(db)).db
  ok(store.setProfiles([{ id: 'reader', label: 'Reader', grants: [{ object: 'project', do: ['read'], fields: { budget: 'hidden' } }] }], 'test'))
  ok(store.create('project', { title: 'Bridge', budget: 17293 }, 'test'))
  service.close()
  const write = value => writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value), { mode: 0o600 })
  const policy = (...grants) => write({ db, version: 1, grants })
  return { db, home, file, write, policy, clean: () => rmSync(root, { recursive: true, force: true }) }
}

test('An exact active app grant is required, including after a file replacement or revocation', unix, t => {
  const { db, file, home, policy, write, clean } = fixture()
  t.after(clean)
  const lookup = projectGrants({ file, db, home })
  const read = () => lookup({ db, id: member.id })
  assert.equal(read(), null)
  assert.equal(existsSync(file), false)
  policy(member, owner)
  assert.deepEqual(read(), { ...member, db })
  assert.deepEqual(lookup({ db, id: owner.id }), { ...owner, db })
  assert.equal(lookup({ db: other, id: member.id }), null)
  assert.equal(lookup({ db, id: 'unknown-001' }), null)
  for (const change of [{ status: undefined }, { status: 'revoked' }, { role: 'owner' }, { kind: 'person' }, { role: 'Reader' }, { extra: 'unexpected' }]) {
    policy({ ...member, ...change })
    assert.equal(read(), null)
  }
  write(JSON.stringify({ db, version: 1, grants: [member] }).replace('"status":"active"', '"status":"revoked","status":"active"'))
  assert.equal(read(), null)
  policy(member, { ...member, status: 'revoked' })
  assert.equal(read(), null)
  for (const value of ['{', ' '.repeat(65536) + JSON.stringify({ db, version: 1, grants: [member] }), { db: other, version: 1, grants: [member] }, { db, version: 2, grants: [member] }]) {
    write(value)
    assert.equal(read(), null)
  }
  policy(member)
  assert.deepEqual(read(), { ...member, db })
  symlinkSync(file, file + '.link')
  assert.equal(projectGrants({ file: file + '.link', db, home })({ db, id: member.id }), null)
  const inside = join(dbsDir(home), 'policy.json')
  const content = JSON.stringify({ db, version: 1, grants: [member] })
  writeFileSync(inside, content, { mode: 0o600 })
  assert.equal(projectGrants({ file: inside, db, home })({ db, id: member.id }), null)
  chmodSync(file, 0o640)
  assert.equal(read(), null)
  chmodSync(file, 0o400)
  assert.deepEqual(read(), { ...member, db })
  linkSync(file, file + '.hardlink')
  assert.equal(read(), null)
  writeFileSync(file + '.new', content, { mode: 0o600 })
  renameSync(file + '.new', file)
  assert.deepEqual(read(), { ...member, db })
})

function registrar () {
  const routes = new Map()
  return { routes, register (route) { routes.set(route.path, route); return () => routes.delete(route.path) } }
}
function start (home, projectRead, main) {
  const dispose = []
  const ctx = { get: key => key === 'webServer' ? main : undefined, inject () {}, effect: fn => dispose.push(fn()), on () {} }
  apply(ctx, { home, projectRead, migrate: false, delays: [], esignReplayMs: 60000 })
  return () => { for (const fn of dispose.reverse()) fn() }
}
const path = '/kybernos-db/projects'
test('Project read access is off by default and cannot share the owner registrar', t => {
  const { db, home, file, clean } = fixture()
  t.after(clean)
  const main = registrar()
  for (const config of [undefined, { db, file, server: main }]) {
    const stop = start(home, config, main)
    try {
      assert.equal(main.routes.has(path), false)
      assert.ok(main.routes.has('/kybernos-db/records'))
    } finally { stop() }
  }
})

test('Plugin on an isolated listener: live policy, restricted fields, immediate revocation, unload', unix, async t => {
  const { db, home, file, policy, clean } = fixture()
  const main = registrar()
  const server = registrar()
  const old = sessionSource.secret
  sessionSource.secret = () => SESSION_SECRET
  const stop = start(home, { db, file, server }, main)
  const listener = createServer((req, res) => {
    const route = server.routes.get(req.url)
    if (!route) { res.writeHead(404); res.end(); return }
    return route.handler(req, res)
  })
  let stopped = false
  t.after(() => {
    listener.closeAllConnections(); listener.close()
    if (!stopped) stop()
    sessionSource.secret = old
    clean()
  })
  assert.deepEqual([...server.routes.keys()], [path])
  assert.equal(main.routes.has(path), false)
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const host = '127.0.0.1:' + listener.address().port
  const origin = 'http://' + host
  const request = (id, url = path) => fetch(origin + url, { headers: { origin, cookie: sessionCookie(host), [PERSON_HEADER]: personHeader(id, SESSION_SECRET, Date.now()) } })
  assert.equal((await request(member.id)).status, 403)
  assert.equal(existsSync(file), false)
  policy(member, owner)
  assert.equal((await request(member.id, '/kybernos-db/records')).status, 404)
  const visible = ok(await (await request(member.id)).json())
  assert.equal(visible.projects[0].values.title, 'Bridge')
  assert.doesNotMatch(JSON.stringify(visible), /17293|budget/)
  assert.equal(ok(await (await request(owner.id)).json()).projects[0].values.budget, 17293)
  policy({ ...member, status: 'revoked' }, owner)
  assert.equal((await request(member.id)).status, 403)
  const stale = server.routes.get(path)
  stop(); stopped = true
  assert.equal((await request(owner.id)).status, 404)
  server.routes.set(path, stale)
  assert.equal((await request(owner.id)).status, 403)
})
