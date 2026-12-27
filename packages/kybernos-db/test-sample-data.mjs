// kybernos-db: the sample data of the modules (modules/sample-data.mjs): one click puts it in, another takes it out, and what a person wrote is never touched.
//
//   node packages/kybernos-db/test-sample-data.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { createRow } from './modules/appointments.mjs'
import { act } from './modules/acts.mjs'
import { pathsOf } from './modules/host.mjs'
import { SAMPLED, eraseSample, loadSample, samplesOf } from './modules/sample-data.mjs'
import { OFFERED, installShipped } from './modules/shipped.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-sample-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
let n = 0
function world (ids, lang = 'fr') {
  const service = makeService({ dir: join(root, String(n++), 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const { db, id } = ensureBusiness({ service, file: paths.business, lang })
  for (const m of ids) { const r = installShipped(service, { id: m, lang, snapshots: paths.snapshots }); assert.equal(r.ok, true, m + ': ' + JSON.stringify(r)) }
  return { service, paths, db, id, api: makeApi({ service, ports: { paths } }) }
}
const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
/** Every row of every table, as text. */
const all = (db) => JSON.stringify(db.objects({ all: true }).map((o) => [o.key, db.list(o.key, { deleted: 'all' })]))
const sound = (db) => { const v = db.verify(); assert.deepEqual(v.problems.slice(0, 5), []) }

test('every module of the page has sample data', () => assert.deepEqual([...OFFERED].filter((m) => !SAMPLED.includes(m)), ['alm-fixes']))

for (const lang of ['fr', 'en']) {
  test('all the modules together, ' + lang + ': everything goes in, nothing is left out, and everything goes out', () => {
    const { db } = world(OFFERED, lang)
    const before = all(db)
    for (const id of SAMPLED) { const left = []; const r = ok(loadSample(db, { id, left })); assert.ok(r.rows > 0, id); assert.deepEqual(left, [], id) }
    sound(db)
    assert.deepEqual(Object.keys(samplesOf(db)).sort(), [...SAMPLED].sort())
    for (const id of SAMPLED) assert.deepEqual(ok(eraseSample(db, { id })).kept, [], id)
    assert.equal(all(db), before)
    assert.deepEqual(db.samples(), {})
    sound(db)
  })
}

test('each module alone, with only what it needs', () => {
  for (const id of SAMPLED.filter((m) => m !== 'crm')) {
    const { db } = world([id])
    const before = all(db)
    ok(loadSample(db, { id })); sound(db)
    assert.equal(loadSample(db, { id }).code, 'sample_there')
    assert.deepEqual(ok(eraseSample(db, { id })).kept, [], id)
    assert.equal(all(db), before, id)
    assert.equal(eraseSample(db, { id }).code, 'sample_gone')
  }
})

test('two modules share the same customers: they leave with the last one', () => {
  const { db } = world(['sales', 'appointments'])
  ok(loadSample(db, { id: 'sales' }))
  const people = db.count('contact')
  ok(loadSample(db, { id: 'appointments' }))
  assert.equal(db.count('contact'), people)
  ok(eraseSample(db, { id: 'sales' }))
  assert.equal(db.count('contact'), people); assert.equal(db.count('product'), 0)
  ok(eraseSample(db, { id: 'appointments' }))
  assert.equal(db.count('contact'), 0)
})

test('a module turned on later completes the people who are already there', () => {
  const { service, paths, db } = world(['sales'])
  ok(loadSample(db, { id: 'sales' }))
  installShipped(service, { id: 'purchases', lang: 'fr', snapshots: paths.snapshots })
  ok(loadSample(db, { id: 'purchases' }))
  assert.equal(db.list('contact').find((c) => c.values.name === 'Scierie du Chêne').values.lead, 7)
  assert.equal(db.list('contact').filter((c) => c.values.name === 'Scierie du Chêne').length, 1)
})

test('what a person wrote stays, with the samples it needs, and the rest goes', () => {
  const { db, api, id } = world(['sales'])
  const mine = ok(createRow(db, 'contact', { name: 'Vrai client', kind: 'person' }, 'person')).record.id
  ok(api.module({ op: 'sample', db: id, id: 'sales' }))
  const lamp = db.list('product').find((p) => p.values.sku === 'EX-ARC')
  const variant = db.list('product_variant').find((v) => v.values.product === lamp.id)
  const real = ok(createRow(db, 'orders', { title: 'Vraie', contact: mine, product: lamp.id }, 'person')).record.id
  const line = ok(createRow(db, 'order_line', { title: 'Arc', order: real, product: lamp.id, variant: variant.id, quantity: 1, price: 200 }, 'person')).record.id
  // a line added to a sample order goes with the order
  const sample = db.list('orders').find((o) => o.values.title === 'EX-1006')
  const added = ok(createRow(db, 'order_line', { title: 'Ajout', order: sample.id, product: lamp.id, variant: variant.id, quantity: 1, price: 1 }, 'person')).record.id
  const r = ok(api.module({ op: 'unsample', db: id, id: 'sales' }))
  assert.ok(r.kept.some((k) => k.id === lamp.id))
  for (const [k, x] of [['contact', mine], ['orders', real], ['order_line', line], ['product', lamp.id], ['product_variant', variant.id]]) assert.equal(db.get(k, x)?.deleted, null, k)
  assert.equal(db.get('order_line', added), null)
  assert.deepEqual(db.list('orders').map((o) => o.id), [real], 'the moves of the product that stays do not hold the sample orders')
  assert.deepEqual([...new Set(db.list('product').map((p) => p.id))], [lamp.id])
  assert.deepEqual(db.list('contact').map((c) => c.id), [mine])
  sound(db)
})

test('no sample beside real money, and real numbers do not follow the samples', () => {
  const { db } = world(['invoicing', 'expenses'])
  ok(loadSample(db, { id: 'invoicing' }))
  const status = Object.fromEntries(db.list('invoice').map((i) => [i.values.title, i.values.status + ' ' + i.values.left]))
  assert.deepEqual(status, { 'EX-F-001': 'paid 0', 'EX-F-002': 'partial 672.8', 'EX-F-003': 'sent 355.2', 'EX-F-004': 'sent 2016', Brouillon: 'draft 1034.4' })
  ok(createRow(db, 'own_company', { title: 'Vraie société', address: 'Lyon' }, 'person'))
  const inv = ok(createRow(db, 'invoice', { contact: ok(createRow(db, 'contact', { name: 'Réel', address: 'Paris' }, 'person')).record.id }, 'person')).record.id
  ok(createRow(db, 'invoice_line', { title: 'Vrai', invoice: inv, quantity: 1, price: 10 }, 'person'))
  const v = act(db, { op: 'invoice_issue', id: inv }, 'person', { via: 'page', person: { id: '01J00000000000000000000000' } })
  if (v.ok) assert.match(db.get('invoice', inv).values.title, /1$/); else assert.fail(JSON.stringify(v))
  ok(eraseSample(db, { id: 'invoicing' }))
  assert.equal(db.get('invoice', inv).values.status, 'sent')
  assert.equal(loadSample(db, { id: 'expenses' }).code, 'real_money')
})

test('no till ticket is ever made up', () => {
  const { db } = world(['pos'])
  ok(loadSample(db, { id: 'pos' }))
  for (const k of ['till_session', 'till_sale', 'till_line', 'till_payment', 'till_cash']) assert.equal(db.count(k), 0, k)
})

test('the page is told, and the store takes nothing else than samples', () => {
  const { db, api, id } = world(['blog'])
  ok(createRow(db, 'blog_post', { title: 'À moi' }, 'person'))
  assert.deepEqual(api.state({}).dbs[0].samples, {})
  assert.equal(ok(api.module({ op: 'sample', db: id, id: 'blog' })).samples.blog, 4)
  assert.equal(api.state({}).dbs[0].samples.blog, 4)
  assert.equal(api.module({ op: 'sample', db: id, id: 'nope' }).ok, false)
  const mine = db.list('blog_post').find((p) => p.values.title === 'À moi').id
  assert.equal(db.eraseSamples([{ object: 'blog_post', id: mine }], 'person').code, 'not-sample')
  const was = db.fingerprint()
  ok(api.module({ op: 'unsample', db: id, id: 'blog' }))
  assert.notEqual(db.fingerprint(), was)
  assert.deepEqual(db.list('blog_post').map((p) => p.id), [mine])
})
