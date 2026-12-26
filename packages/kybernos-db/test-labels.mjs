// The words of a shipped table in the language of the reader, whatever language the base was made in; what the person renamed stays theirs, and nothing is written.
//
//   node packages/kybernos-db/test-labels.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dbTemplates, readDbTemplate } from '../kybernos-plugin/themes-shipped.mjs'
import { fileURLToPath } from 'node:url'

const root = mkdtempSync(join(tmpdir(), 'kb-labels-'))
process.env.DSH_HOME = join(root, 'home')
const themes = fileURLToPath(new URL('../kybernos-plugin/themes', import.meta.url))
globalThis[Symbol.for('kybernos.dbTemplates')] = dbTemplates(themes)
const { makeService } = await import('./agent/service.mjs')
const { makeApi } = await import('./api.mjs')
const { installShipped } = await import('./modules/shipped.mjs')
const { installTemplateModule, pathsOf } = await import('./modules/host.mjs')

let failed = 0
const ok = (label, fn) => { try { fn(); console.log('  ok   ' + label) } catch (e) { failed += 1; console.log('  FAIL ' + label + ' : ' + (e && e.message)) } }
const made = (lang) => {
  const service = makeService({ dir: join(root, lang) })
  const paths = pathsOf(service.dir)
  const shop = readDbTemplate(join(themes, 'ecommerce'))
  const r = installTemplateModule({ service, template: shop.template, sample: shop.sample, lang, photo: () => null })
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(installShipped(service, { id: 'inventory', lang, snapshots: paths.snapshots }).ok, true)
  return { db: service.byId(r.db).db, id: r.db, api: makeApi({ service, ports: { paths } }) }
}
const en = made('en')
const fr = made('fr')
const read = (base, lang) => base.api.state({ lang }).dbs.find((d) => d.id === base.id)
const table = (d, key) => d.objects.find((o) => o.key === key)
const words = (d) => d.objects.map((o) => [o.key, o.label, o.fields.map((f) => [f.key, f.label, (f.options || []).map((c) => c.label)])])

ok('a base made in English is read in French: tables, columns, choices, views, name', () => {
  const d = read(en, 'fr')
  const orders = table(d, 'orders')
  assert.equal(d.name, 'Mon entreprise')
  assert.equal(orders.label, 'Commandes')
  assert.equal(orders.fields.find((f) => f.key === 'stage').label, 'Étape')
  assert.equal(orders.fields.find((f) => f.key === 'stage').options.find((c) => c.key === 'new').label, 'Nouvelle')
  assert.ok(orders.views.some((v) => v.name === 'Liste'))
})
ok('a table of a module added later follows too', () => assert.equal(table(read(en, 'fr'), 'stock_transfer').label, 'Transferts'))
ok('a base made in French is read in English', () => assert.equal(table(read(fr, 'en'), 'orders').label, 'Orders'))
ok('both bases read the same in one language', () => { for (const lang of ['en', 'fr']) assert.deepEqual(words(read(en, lang)), words(read(fr, lang))) })
ok('with no language asked, the words are those of the base', () => assert.equal(table(read(en, undefined), 'orders').label, 'Orders'))
ok('nothing is written to the base', () => assert.equal(en.db.objects().find((o) => o.key === 'orders').label, 'Orders'))
ok('a word the person changed stays as they wrote it, in both languages', () => {
  assert.equal(en.db.updateField('orders', 'stage', { label: 'Where it is' }, 'person').ok, true)
  for (const lang of ['en', 'fr']) assert.equal(table(read(en, lang), 'orders').fields.find((f) => f.key === 'stage').label, 'Where it is')
})
ok('the rows are never touched', () => {
  const rows = en.db.list('orders').map((r) => r.id + r.title)
  read(en, 'fr')
  assert.deepEqual(en.db.list('orders').map((r) => r.id + r.title), rows)
})

rmSync(root, { recursive: true, force: true })
if (failed > 0) { console.log('\n' + failed + ' failed'); process.exit(1) }
console.log('\nall passed')
