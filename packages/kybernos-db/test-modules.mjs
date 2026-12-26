// kybernos-db — the modules of the business base: the format (spec), the engine (install, off/on, take back, trial copy), the move of the old template apps
// into one base (host), and Kaby's tools with their approval cards. Real SQLite in a temp folder, the shipped shop and real-estate themes.

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODULE_NAMES, moduleGate, moduleTools } from './agent/module-tools.mjs'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { installTemplate, readMarkers, writeSample } from './instantiate.mjs'
import { dryRun, readBusiness, rollbackModule, setModuleState } from './modules/engine.mjs'
import { installTemplateModule, migrateTemplateApps, pathsOf } from './modules/host.mjs'
import { validateModule } from './modules/spec.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-mod-'))
let n = 0
const fresh = () => { const home = join(root, 'h' + (n++)); return makeService({ dir: join(home, 'kybernos-db', 'dbs') }) }
const THEMES = join(dirname(fileURLToPath(import.meta.url)), '..', 'kybernos-plugin', 'themes')
const theme = (id) => ({
  template: JSON.parse(readFileSync(join(THEMES, id, 'db', id + '.json'), 'utf8')),
  sample: JSON.parse(readFileSync(join(THEMES, id, 'demo', 'db-sample.json'), 'utf8')),
  photo: (spec) => { const [d, name] = spec.split('/'); const f = join(THEMES, d, 'demo', 'photos', name + '.jpg'); return existsSync(f) ? readFileSync(f) : null },
})
const keys = (db) => db.objects().map((o) => o.key).sort()
const business = (service) => service.byId(readBusiness(pathsOf(service.dir).business).db).db

await ok('a shipped theme lands as a module of one business base, the second one beside it, and again is a no-op', () => {
  const service = fresh()
  const shop = installTemplateModule({ service, ...theme('ecommerce'), lang: 'fr' })
  assert.equal(shop.ok, true, JSON.stringify(shop))
  assert.ok(shop.counts.rows > 30 && shop.counts.photos > 10, JSON.stringify(shop.counts))
  const home = installTemplateModule({ service, ...theme('real-estate'), lang: 'fr' })
  assert.equal(home.ok, true, JSON.stringify(home))
  assert.equal(home.db, shop.db, 'one base for both trades')
  const db = business(service)
  assert.deepEqual(db.modules().map((m) => m.id + ':' + m.state), ['core:active', 'ecommerce:active', 'products:active', 'real-estate:active'])
  assert.ok(keys(db).includes('contact') && keys(db).includes('product') && keys(db).includes('property'), keys(db).join(','))
  assert.deepEqual(db.verify().problems, [])
  const markers = readMarkers(pathsOf(service.dir).markers)
  assert.equal(markers.ecommerce, shop.db, 'the dashboards still find the shop by its template')
  assert.equal(markers['real-estate'], shop.db)
  const again = installTemplateModule({ service, ...theme('ecommerce'), lang: 'fr' })
  assert.equal(again.skipped, true)
  assert.equal(service.list().length, 1, 'no second base')
  assert.ok(readdirSync(pathsOf(service.dir).snapshots(shop.db)).length >= 1, 'a copy of the base was kept before each module')
  service.close()
})

await ok('the old template apps move into the business base once: rows copied, contacts merged by e-mail, the old apps archived', () => {
  const service = fresh()
  const made = {}
  for (const id of ['ecommerce', 'real-estate']) {
    const r = installTemplate({ service, ...theme(id), lang: 'fr' })
    assert.equal(r.ok, true)
    made[id] = r
  }
  const want = made.ecommerce.counts.rows + made['real-estate'].counts.rows
  const out = migrateTemplateApps({ service })
  assert.deepEqual(out.map((o) => o.template + ':' + o.ok), ['ecommerce:true', 'real-estate:true'], JSON.stringify(out))
  const db = business(service)
  const added = db.modules().find((m) => m.id === 'products').objects // the variants and movements the products got (test-products.mjs)
  const total = db.objects().filter((o) => !added.includes(o.key)).reduce((s, o) => s + db.count(o.key), 0)
  const merged = out.reduce((s, o) => s + o.counts.merged, 0)
  assert.equal(total, want - merged, 'every row came in, contacts with the same e-mail once')
  for (const r of Object.values(made)) assert.notEqual(service.byId(r.db).db.info().archived, null, 'the old app is archived, not deleted')
  assert.deepEqual(db.verify().problems, [])
  const markers = readMarkers(pathsOf(service.dir).markers)
  assert.equal(markers.ecommerce, db.info().id)
  assert.deepEqual(migrateTemplateApps({ service }), [], 'a second pass has nothing to do')
  service.close()
})

await ok('a module turns off (tables archived, nothing deleted) and on again; the core never turns off', () => {
  const service = fresh()
  installTemplateModule({ service, ...theme('real-estate'), lang: 'en' })
  const db = business(service)
  const rows = db.count('property')
  const off = setModuleState({ db, id: 'real-estate', on: false, by: 'test' })
  assert.equal(off.ok, true)
  assert.ok(!keys(db).includes('property'))
  assert.equal(setModuleState({ db, id: 'real-estate', on: true, by: 'test' }).ok, true)
  assert.deepEqual(db.modules().map((m) => m.id), ['core', 'real-estate'], 'a module keeps its place in the list')
  assert.equal(db.count('property'), rows, 'the rows came back')
  assert.equal(setModuleState({ db, id: 'core', on: false, by: 'test' }).code, 'core')
  assert.equal(rollbackModule({ db, id: 'real-estate', by: 'test', cascade: true }).ok, true)
  assert.equal(db.modules().find((m) => m.id === 'real-estate').state, 'removed')
  assert.equal(db.listViews('contact').length >= 1, true, 'the core keeps its views')
  service.close()
})

const REPAIRS = {
  id: 'repairs',
  version: '1.0.0',
  name: { en: 'Repairs', fr: 'Réparations' },
  requires: ['core'],
  objects: [{
    key: 'repairs',
    label: { en: 'Repairs', fr: 'Réparations' },
    title: 'name',
    fields: [
      { key: 'name', type: 'text', label: { en: 'Name', fr: 'Nom' }, required: true },
      { key: 'stage', type: 'choice', label: { en: 'Stage', fr: 'Étape' }, options: [{ key: 'new', label: { en: 'New', fr: 'Nouvelle' } }, { key: 'done', label: { en: 'Done', fr: 'Faite' } }] },
      { key: 'client', type: 'relation', to: 'contact', label: { en: 'Client', fr: 'Client' } },
    ],
  }],
  views: [{ object: 'repairs', id: 'repairs-board', name: { en: 'Board', fr: 'Tableau' }, kind: 'board', by: 'stage' }],
  sample: { rows: { repairs: [{ values: { name: 'Boiler', stage: 'new' } }, { values: { name: 'Window', stage: 'done' } }] } },
}

await ok('a module Kaby writes is checked: its tables are named after it, links stay inside the base', () => {
  const service = fresh()
  installTemplateModule({ service, ...theme('ecommerce'), lang: 'en' })
  const db = business(service)
  const { sample, ...mod } = REPAIRS
  assert.equal(validateModule(mod, db.objects({ all: true }), { custom: true, lang: 'en' }).ok, true)
  const bad = { ...mod, objects: [{ ...mod.objects[0], key: 'tickets' }], views: [] }
  assert.equal(validateModule(bad, db.objects({ all: true }), { custom: true, lang: 'en' }).ok, false, 'a table not named after the module is refused')
  const nowhere = { ...mod, objects: [{ ...mod.objects[0], fields: [...mod.objects[0].fields, { key: 'site', type: 'relation', to: 'ghost', label: { en: 'Site' } }] }] }
  assert.equal(validateModule(nowhere, db.objects({ all: true }), { custom: true, lang: 'en' }).ok, false, 'a link to a table that does not exist is refused')
  service.close()
})

await ok('the trial copy leaves the base untouched', () => {
  const service = fresh()
  installTemplateModule({ service, ...theme('ecommerce'), lang: 'en' })
  const db = business(service)
  const before = JSON.stringify({ o: keys(db), m: db.modules() })
  const { sample, ...mod } = REPAIRS
  const v = validateModule(mod, db.objects({ all: true }), { custom: true, lang: 'en' })
  const r = dryRun({ db, module: v.resolved, source: 'kaby', tmpDir: pathsOf(service.dir).trial, sample, writeSample })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.deepEqual(r.would.tables, ['repairs'])
  assert.equal(r.rows, 2)
  assert.equal(JSON.stringify({ o: keys(db), m: db.modules() }), before)
  assert.deepEqual(readdirSync(pathsOf(service.dir).trial), [], 'the copy is gone')
  service.close()
})

await ok('Kaby\'s tools: list, draft (free), apply / turn / take back behind a card in plain words', async () => {
  const service = fresh()
  const paths = pathsOf(service.dir)
  const tools = Object.fromEntries(moduleTools(service, { paths }).map((t) => [t.name, t]))
  assert.deepEqual(Object.keys(tools), MODULE_NAMES)
  assert.equal((await tools.module_list.execute({})).error, 'no_business')
  installTemplateModule({ service, ...theme('ecommerce'), lang: 'fr' })
  const listed = await tools.module_list.execute({})
  assert.deepEqual(listed.modules.map((m) => m.id), ['core', 'ecommerce', 'products'])
  assert.equal(moduleGate(service, { name: 'module_draft', arguments: { module: REPAIRS } }, paths), null, 'a draft writes nothing: no card')
  const draft = await tools.module_draft.execute({ module: REPAIRS })
  assert.equal(draft.ok, true, JSON.stringify(draft))
  assert.deepEqual((await tools.module_list.execute({})).drafts, ['repairs'])
  assert.equal(business(service).modules().length, 3, 'the base is not written by a draft')
  assert.equal((await tools.module_draft.execute({ module: { ...REPAIRS, id: 'ecommerce' } })).error, 'exists')
  const card = moduleGate(service, { name: 'module_apply', arguments: { id: 'repairs' } }, paths)
  assert.equal(card.kind, 'ask')
  assert.match(card.displayReason.fr, /Ajouter le module « Réparations »/)
  const applied = await tools.module_apply.execute({ id: 'repairs', sample: true })
  assert.equal(applied.ok, true, JSON.stringify(applied))
  assert.equal(applied.rows, 2)
  const db = business(service)
  assert.equal(db.count('repairs'), 2)
  assert.equal(db.modules().find((m) => m.id === 'repairs').source, 'kaby')
  assert.deepEqual((await tools.module_list.execute({})).drafts, [], 'the draft is used up')
  const off = moduleGate(service, { name: 'module_turn', arguments: { id: 'ecommerce', on: false } }, paths)
  assert.match(off.displayReason.fr, /Ranger le module/)
  assert.equal((await tools.module_turn.execute({ id: 'ecommerce', on: false })).ok, true)
  assert.ok(!keys(db).includes('product'))
  assert.equal((await tools.module_turn.execute({ id: 'ecommerce', on: true })).ok, true)
  assert.equal((await tools.module_turn.execute({ id: 'core', on: false })).error, 'core')
  assert.equal((await tools.module_rollback.execute({ id: 'repairs' })).ok, true)
  assert.ok(!keys(db).includes('repairs'))
  for (const t of Object.values(tools)) assert.ok(Array.isArray(t.output.render({}, { ok: false, error: 'x' })))
  service.close()
})

await ok('the Apps page sees the modules and both templates of the base, and the owner alone turns a module off and on', () => {
  const service = fresh()
  installTemplateModule({ service, ...theme('ecommerce'), lang: 'en' })
  installTemplateModule({ service, ...theme('real-estate'), lang: 'en' })
  const api = makeApi({ service, ports: { markers: () => readMarkers(pathsOf(service.dir).markers) } })
  const st = api.state()
  assert.equal(st.dbs.length, 1)
  assert.deepEqual([...st.dbs[0].templates].sort(), ['ecommerce', 'real-estate'], 'the dashboards find either trade in the one base')
  assert.deepEqual(st.dbs[0].modules.map((m) => m.id), ['core', 'ecommerce', 'products', 'real-estate'])
  const id = st.dbs[0].id
  assert.equal(api.module({ db: id, id: 'real-estate', op: 'sideways' }).error, 'invalid')
  const off = api.module({ db: id, id: 'real-estate', op: 'off' })
  assert.equal(off.ok, true, JSON.stringify(off))
  assert.ok(!api.state().dbs[0].objects.some((o) => o.key === 'property'))
  assert.equal(api.module({ db: id, id: 'real-estate', op: 'on' }).ok, true)
  assert.equal(api.module({ db: id, id: 'core', op: 'off' }).error, 'core')
  assert.equal(api.as({ kind: 'member', role: 'member', id: 'x' }).module({ db: id, id: 'ecommerce', op: 'off' }).error, 'forbidden')
  assert.equal(api.as({ kind: 'stranger' }).module({ db: id, id: 'ecommerce', op: 'off' }).error, 'forbidden')
  service.close()
})

await ok('planning a shipped module says exactly what installing it adds, and writes nothing', () => {
  for (const id of ['knowledge', 'notes', 'helpdesk', 'products', 'sales', 'properties', 'alm-fixes', 'creative', 'people', 'appointments', 'website', 'forms', 'blog', 'shop']) {
    const service = fresh()
    const paths = pathsOf(service.dir)
    const api = makeApi({ service, ports: { paths } })
    const plan = api.module({ op: 'plan', id })
    assert.equal(plan.ok, true, id + ': ' + JSON.stringify(plan))
    assert.ok(plan.adds.length > 0 && plan.adds.every((a) => typeof a.id === 'string' && a.name && a.name.en && a.name.fr), id + ': every module added has a name in both languages')
    assert.equal(service.list().length, 0, id + ': the plan creates nothing')
    assert.equal(readBusiness(paths.business).db, undefined, id + ': no business base is made by a plan')
    const r = api.module({ op: 'add', id, lang: 'en' })
    assert.equal(r.ok, true, id + ': ' + JSON.stringify(r))
    const active = business(service).modules().filter((m) => m.state === 'active' && m.id !== 'core').map((m) => m.id)
    assert.deepEqual(active, plan.adds.map((a) => a.id), id + ': the plan is what the install added')
    assert.deepEqual(api.module({ op: 'plan', id }).adds, [], id + ': active, nothing more to add')
    service.close()
  }
  const service = fresh()
  const paths = pathsOf(service.dir)
  const api = makeApi({ service, ports: { paths } })
  assert.equal(api.module({ op: 'plan', id: 'nope' }).error, 'unknown_module')
  assert.equal(makeApi({ service }).module({ op: 'plan', id: 'knowledge' }).error, 'unavailable')
  service.close()
})

rmSync(root, { recursive: true, force: true })
console.log('\nkybernos-db modules: ' + count + ' checks passed')
