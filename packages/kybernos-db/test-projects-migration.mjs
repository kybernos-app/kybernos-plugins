// Exercise a real 1.0 installation, not the current manifest with a rewritten version.
import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { openDb } from './store/index.mjs'
import { ensureBusiness, installModule, setModuleState } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { projectsDoor, projectsManifest } from './modules/projects.mjs'
import { upgradeProjects } from './modules/projects-upgrade.mjs'
import { projectTasksDoor } from './modules/project-tasks.mjs'
import { validateModule } from './modules/spec.mjs'

function check (r) { assert.equal(r.ok, true, r.message || r.error); return r }
const version = db => db.modules().find(m => m.id === 'projects').version
const fields = db => db.objects().find(o => o.key === 'project').fields.map(f => f.key)
function legacy (t, lang = 'fr', release = '1.0.0') {
  const root = mkdtempSync(join(tmpdir(), 'projects-migration-'))
  const dir = join(root, 'kybernos-db', 'dbs')
  const service = makeService({ dir })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const paths = pathsOf(dir)
  const { db, id } = check(ensureBusiness({ service, file: paths.business, lang, snapshotsRoot: join(paths.root, 'versions') }))
  const spec = JSON.parse(readFileSync(new URL('./fixtures/projects-v1.json', import.meta.url), 'utf8'))
  assert.equal(spec.version, '1.0.0')
  const mod = check(validateModule({ ...spec, version: release }, db.objects(), { lang })).resolved
  const snapshots = paths.snapshots(id)
  check(installModule({ db, module: mod, snapshots }))
  return { db, id, service, dir, root, snapshots, door: projectsDoor(service) }
}

for (const lang of ['en', 'fr']) test(`Projects: upgrade and restore a populated ${lang} base`, t => {
  const { db, id, service, dir, root, snapshots, door } = legacy(t, lang)
  const customer = check(db.create('contact', { name: 'Studio Test', kind: 'company' }, 'test')).record.id
  check(db.addField('project', { key: 'reference', type: 'text', label: 'Ref' }, 'test'))
  const original = check(door.create({ title: 'Bridge', status: 'in_progress', customer, reference: 'R1' }, 'test')).record
  const view = check(db.saveView('project', { name: 'Private list', kind: 'table', state: { hidden: ['reference'] } }, 'test')).view
  const old = fields(db), before = readdirSync(snapshots)
  check(door.list()); check(door.get(original.id))
  assert.equal(version(db), '1.0.0'); assert.deepEqual(readdirSync(snapshots), before)
  assert.equal(check(door.link({ lang })).db, id)
  assert.equal(version(db), '1.1.0')
  const expected = [...old, 'budget', 'currency', 'progress', 'health'].sort()
  assert.deepEqual(fields(db).sort(), expected)
  const migrated = { ...original, values: { ...original.values, budget: null, currency: null, progress: null, health: null } }
  assert.deepEqual(check(door.get(original.id)).record, migrated)
  assert.deepEqual(db.getView('project', view.id), view)
  const copies = readdirSync(snapshots).filter(n => !before.includes(n))
  assert.equal(copies.length, 1)
  const restore = join(root, 'restore.sqlite')
  copyFileSync(join(snapshots, copies[0]), restore)
  const copy = check(openDb(restore)).db
  try {
    assert.equal(version(copy), '1.0.0'); assert.deepEqual(fields(copy), old)
    assert.deepEqual(copy.get('project', original.id).values, original.values)
    assert.deepEqual(copy.getView('project', view.id), view)
    assert.deepEqual(copy.verify().problems, [])
  } finally { copy.close() }
  const state = db.modules(), files = readdirSync(snapshots)
  check(door.link({ lang })); assert.deepEqual(db.modules(), state); assert.deepEqual(readdirSync(snapshots), files)
  for (const bad of [{ progress: -1 }, { progress: 101 }, { currency: 'eu' }, { health: 'in_progress' }]) {
    assert.equal(door.update(original.id, bad).ok, false)
    assert.deepEqual(check(door.get(original.id)).record, migrated)
  }
  const change = { budget: 18000, currency: 'EUR', progress: 20, health: 'at_risk' }
  check(door.update(original.id, change, 'test'))
  service.close()
  const next = makeService({ dir })
  try {
    const again = projectsDoor(next)
    assert.deepEqual(check(again.get(original.id)).record.values, { ...original.values, ...change })
    assert.equal(check(again.customerOf(original.id)).customer.name, 'Studio Test')
    assert.deepEqual(check(again.projectsOf(customer)).projects.map(r => r.id), [original.id])
    assert.deepEqual(check(next.byId(id)).db.verify().problems, [])
  } finally { next.close() }
})

test('Projects: a failed backup or a failed second field leaves no partial change', t => {
  const { db, snapshots, door } = legacy(t)
  const before = [db.objects(), db.modules()]
  const manifest = projectsManifest()
  assert.equal(upgradeProjects({ db, manifest }).code, 'snapshot')
  assert.deepEqual([db.objects(), db.modules()], before)
  let writes = 0
  const broken = { ...db, addField (...args) {
    if (++writes === 2) return { ok: false, message: 'simulated failure' }
    return db.addField(...args)
  } }
  assert.equal(upgradeProjects({ db: broken, manifest, snapshots }).code, 'failed')
  assert.equal(writes, 2)
  assert.deepEqual([db.objects(), db.modules()], before)
  check(door.link())
  assert.equal(version(db), '1.1.0')
})

test('Project tasks never implicitly upgrade an existing Projects installation', t => {
  const { db, service, snapshots } = legacy(t)
  const state = () => [db.objects(), db.modules(), readdirSync(snapshots)]
  const before = state()
  assert.equal(projectTasksDoor(service).link().error, 'incompatible_version')
  assert.deepEqual(state(), before)
})

test('Projects: custom fields on a legacy project keep their own semantics', t => {
  const { db, door } = legacy(t)
  check(db.addField('project', { key: 'progress', type: 'number', label: 'Distance' }, 'test'))
  check(db.addField('project', { key: 'currency', type: 'text', label: 'Unit' }, 'test'))
  const row = check(door.create({ title: 'Legacy', progress: 230, currency: 'points' })).record
  assert.equal(door.link().error, 'field_collision')
  assert.equal(version(db), '1.0.0')
  assert.deepEqual(check(door.get(row.id)).record, row)
})

test('Projects: an archived legacy module cannot report success with an outdated schema', t => {
  const { db, door } = legacy(t)
  check(setModuleState({ db, id: 'projects', on: false }))
  const result = door.link()
  if (!result.ok) {
    assert.equal(db.modules().find(m => m.id === 'projects').state, 'archived')
    return
  }
  assert.equal(version(db), '1.1.0')
  assert.ok(fields(db).includes('health'))
})

for (const scenario of ['collision', 'future']) test(`Projects: reject ${scenario} before changing the schema`, t => {
  const { db, door } = legacy(t, 'en', scenario === 'future' ? '9.0.0' : '1.0.0')
  if (scenario === 'collision') check(db.addField('project', { key: 'health', label: 'Custom', type: 'text' }, 'test'))
  const before = [db.objects(), db.modules()]
  assert.equal(door.link().ok, false)
  assert.deepEqual([db.objects(), db.modules()], before)
})
