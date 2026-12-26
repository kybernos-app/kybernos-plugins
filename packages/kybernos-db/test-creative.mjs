// The Creative Studio module: put in the business base beside the ALM, on the shared projects, with or without products, turned off and on again without a loss.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { makeService } from './agent/service.mjs'
import { installAlm } from './modules/alm.mjs'
import { makeApi } from './api.mjs'
import { installShipped } from './modules/shipped.mjs'
import { CREATIVE, creativeManifest, installCreative } from './modules/creative.mjs'
import { setModuleState } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const OWN = ['campaign', 'creation', 'creation_export', 'creative_asset']

function setup (t) {
  const root = mkdtempSync(join(tmpdir(), 'kb-creative-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  return { service, paths: pathsOf(service.dir) }
}
const fieldsOf = (db, key) => db.objects().find((o) => o.key === key).fields.map((f) => f.key)

test('the module goes in once, on the shared projects, and leaves the ALM as it is', (t) => {
  const { service, paths } = setup(t)
  const alm = ok(installAlm(service, { snapshots: paths.snapshots }))
  const db = service.byId(alm.db).db
  const bug = fieldsOf(db, 'bug')
  const r = ok(installCreative(service, { snapshots: paths.snapshots }))
  assert.deepEqual([r.db, r.installed], [alm.db, [CREATIVE]])
  assert.deepEqual(ok(installCreative(service, { snapshots: paths.snapshots })).installed, [])
  assert.deepEqual(ok(installShipped(service, { id: CREATIVE, snapshots: paths.snapshots })).installed, [], 'the way Kaby asks for it')
  const keys = db.objects().map((o) => o.key)
  for (const k of OWN) assert.equal(keys.filter((x) => x === k).length, 1, k)
  assert.equal(keys.filter((x) => x === 'project').length, 1)
  assert.deepEqual(fieldsOf(db, 'bug'), bug)
  assert.ok(fieldsOf(db, 'project').includes('code_source') && fieldsOf(db, 'project').includes('campaign'))
  assert.equal(fieldsOf(db, 'project').includes('product'), false, 'a base that sells nothing has no link to products')
})

test('two creations of a project share an asset, and an export names its creation', (t) => {
  const { service, paths } = setup(t)
  const db = service.byId(ok(installCreative(service, { snapshots: paths.snapshots })).db).db
  const add = (object, values) => ok(db.create(object, values, 'me')).record
  const project = add('project', { title: 'Winter launch' }).id
  const asset = add('creative_asset', { title: 'dawn.mp4', project, kind: 'video', rights: 'to_check' }).id
  const film = add('creation', { title: 'Film', project, kind: 'video', status: 'to_approve', assets: [asset] })
  const poster = add('creation', { title: 'Poster', project, kind: 'image', assets: [asset] })
  assert.deepEqual([film.values.assets, poster.values.assets], [[asset], [asset]])
  assert.equal(add('creation_export', { title: 'film-v1.mp4', creation: film.id, version: 1 }).values.creation, film.id)
  assert.equal(db.update('creation', film.id, { status: 'changes_requested' }, 'me').ok, true)
  assert.equal(db.create('creation', { title: 'x', status: 'nowhere' }, 'me').ok, false)
})

test('the person puts the module in from the page, once, and somebody with limited rights cannot', (t) => {
  const { service, paths } = setup(t)
  const added = []
  const api = makeApi({ service, ports: { paths, added: (id) => added.push(id) } })
  const r = ok(api.module({ op: 'add', id: CREATIVE, lang: 'en' }))
  assert.deepEqual([r.installed, added], [[CREATIVE], [CREATIVE]])
  assert.deepEqual(ok(api.module({ op: 'add', id: CREATIVE, lang: 'en' })).installed, [])
  assert.equal(service.byId(r.db).db.modules().find((m) => m.id === CREATIVE).state, 'active')
  assert.equal(api.module({ op: 'add', id: 'nope' }).error, 'unknown_module')
  assert.equal(makeApi({ service }).module({ op: 'add', id: CREATIVE }).error, 'unavailable')
  const limited = { ...service, byId: (id) => { const x = service.byId(id); return x.ok ? { ...x, db: { ...x.db, limited: true } } : x } }
  assert.equal(makeApi({ service: limited, ports: { paths } }).module({ op: 'add', id: 'knowledge' }).error, 'forbidden')
  assert.equal(service.byId(r.db).db.modules().some((m) => m.id === 'knowledge'), false)
})

test('turned off then on again, the creations are still there', (t) => {
  const { service, paths } = setup(t)
  const id = ok(installCreative(service, { snapshots: paths.snapshots })).db
  const db = service.byId(id).db
  const row = ok(db.create('creation', { title: 'Jingle', kind: 'audio' }, 'me')).record.id
  ok(setModuleState({ db, id: CREATIVE, on: false, by: 'me', snapshots: paths.snapshots(id) }))
  assert.equal(db.objects().some((o) => o.key === 'creation'), false)
  assert.deepEqual(ok(installCreative(service, { snapshots: paths.snapshots })).installed, [CREATIVE])
  assert.equal(db.get('creation', row).values.title, 'Jingle')
})

test('every label is there in English and in French', () => {
  const missing = []
  const walk = (v, at) => { if (v === null || typeof v !== 'object') return; for (const [k, x] of Object.entries(v)) { if (['label', 'name', 'inverse', 'description'].includes(k) && !(x.en && x.fr)) missing.push(at + '.' + k); walk(x, at + '.' + k) } }
  walk(creativeManifest(), 'creative')
  assert.deepEqual(missing, [])
})

test('what the screens of the app name exists: tables, fields, statuses, icons and scripts', () => {
  const dir = new URL('./screens/', import.meta.url)
  const src = (f) => readFileSync(new URL(f, dir), 'utf8')
  const objects = Object.fromEntries(creativeManifest().objects.map((o) => [o.key, o]))
  const files = readdirSync(dir).filter((f) => /^creative.*\.js$/.test(f))
  assert.deepEqual(files, ['creative-image.js', 'creative-sound.js', 'creative-tools.js', 'creative-video.js', 'creative.js'])
  const html = src('index.html')
  for (const f of files) assert.ok(html.includes(`<script src="${f}"></script>`), f)
  assert.ok(html.indexOf('creative.js') < html.indexOf('creative-tools.js') && html.indexOf('creative-video.js') < html.indexOf('comment.js'))

  const LAY = {}
  const main = src('creative.js')
  runInNewContext(main.slice(main.indexOf('Object.assign(LAY'), main.indexOf('if (CREATIVE)')), { LAY, Object })
  for (const [key, l] of Object.entries(LAY)) {
    const has = objects[key].fields.map((f) => f.key)
    const named = [...l.main.flat(), ...l.secs.flatMap((s) => s[2].flat()), ...l.cols, ...l.std, ...(l.hide || []), ...(l.mute || [])]
    assert.deepEqual(named.filter((k) => !has.includes(k)), [], key)
    const states = objects[key].fields.find((f) => f.key === (l.status || 'status')).options.map((o) => o.key)
    assert.deepEqual([...(l.done || [])].filter((k) => !states.includes(k)), [], key)
  }
  const icons = runInNewContext(src('icons.js') + '; ICONS')
  const code = files.map(src).join('\n')
  const used = [...code.matchAll(/\bic\('([a-z0-9-]+)'|\beb\([^,]+, '([a-z0-9-]+)'|\bact\('[a-z]+', '([a-z0-9-]+)'/g)].map((m) => m[1] || m[2] || m[3])
  assert.ok(used.length > 25)
  assert.deepEqual([...new Set(used)].filter((n) => !Object.hasOwn(icons, n)), [])
})
