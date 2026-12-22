// kybernos-db — what an agent may not change alone in the products (held.mjs): which changes a rule catches, that nothing is written while one waits, and what an answer does.
// Real SQLite in a temp folder.
//
//   node packages/kybernos-db/test-held.mjs

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IMPORT_KIND } from './agent/import.mjs'
import { makeService } from './agent/service.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { DEFAULT_RULES, HELD_MS, joinThread, makeHeld, normalizeRules } from './held.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installProducts } from './modules/products.mjs'
import { createRow } from './modules/stock.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-held-'))
let n = 0

const world = ({ open = true } = {}) => {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  assert.equal(installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) }).ok, true)
  const clock = { at: Date.now() }
  const file = join(home, 'approvals.json')
  const seam = () => ({ open })
  const held = makeHeld({ service, file, now: () => clock.at, seam })
  const signer = (exec, reason) => ({ via: 'chat', agent: { id: 'main' }, person: { name: 'Nora' }, chat: 'ses-1', batch: 'b' + (n++), reason })
  const importsDir = join(home, 'imports')
  mkdirSync(importsDir, { recursive: true })
  const T = Object.fromEntries([...tools(service, { signer, hold: held.call, importsDir }), ...stockTools(service, { signer, hold: held.call })].map((t) => [t.name, t]))
  const mug = createRow(b.db, 'product', { title: 'Mug', status: 'live', price: 20, stock: 40 }, 'person').record
  const update = (id, values, object = 'product') => T.records_update.execute({ object, updates: [{ id, values }], reason: 'Sales' })
  const said = (name, r) => T[name].output.render({}, r)[0].text
  const waiting = () => held.source.list().items
  return { db: b.db, service, held, clock, file, seam, T, mug, update, said, waiting, importsDir, value: (id, key, object = 'product') => b.db.get(object, id).values[key], answer: (decision = 'allowed') => held.source.decide({ id: waiting()[0].id, decision, by: { name: 'Ana' } }) }
}

await ok('a price lowered a lot waits: nothing is written, the agent is told, the person reads the exact values', async () => {
  const w = world()
  const r = await w.update(w.mug.id, { price: 12.5, category: 'other' })
  assert.deepEqual([r.ok, r.updated.length, r.waiting.changes], [true, 0, 1])
  assert.match(w.said('records_update', r), /0 record\(s\) changed\. 1 change\(s\) NOT made: they wait for the person/)
  assert.deepEqual([w.value(w.mug.id, 'price'), w.value(w.mug.id, 'category')], [20, null], 'not even the harmless half')
  const [item] = w.waiting()
  assert.equal(item.title.en, 'Lower the price of Mug')
  assert.deepEqual(item.facts.map((f) => [f.label.en, f.was?.en ?? null, f.now.en]), [['Price', '€20.00', '€12.50'], ['Category', null, 'Other']])
  assert.match(item.facts[0].now.fr, /^12,50\s€$/u)
  assert.deepEqual([item.agent, item.person, item.reason, item.why.fr], ['main', 'Nora', 'Sales', 'un prix baisse de 20 % ou plus.'])
  assert.equal(item.expiresAt, w.clock.at + HELD_MS)
})

await ok('a small change goes through, and small ones add up; a person’s own change starts again from there', async () => {
  const w = world()
  assert.equal((await w.update(w.mug.id, { price: 17 })).updated.length, 1)
  assert.equal((await w.update(w.mug.id, { price: 15 })).waiting.changes, 1, '20 to 15, in two steps')
  assert.equal((await w.update(w.mug.id, { price: 25 })).updated.length, 1, 'up is not down')
  assert.equal(makeApi({ service: w.service }).write({ object: 'product', op: 'update', id: w.mug.id, values: { price: 10 } }, { via: 'page' }).ok, true, 'a person is never held')
  assert.equal((await w.update(w.mug.id, { price: 9 })).updated.length, 1)
})

await ok('approved: made with the agent’s signature and the person beside it, once', async () => {
  const w = world()
  await w.update(w.mug.id, { price: 10 })
  const { id } = w.waiting()[0]
  assert.deepEqual(w.answer(), { ok: true })
  assert.equal(w.value(w.mug.id, 'price'), 10)
  assert.equal(w.waiting().length, 0)
  assert.equal(w.held.source.decide({ id, decision: 'allowed' }).error, 'late')
  const [last] = makeApi({ service: w.service }).journal({}).entries
  assert.deepEqual([last.who, last.sign.agent.id, last.sign.person.name, last.sign.approved, last.sign.approver.name, last.sign.reason], ['agent', 'main', 'Nora', true, 'Ana', 'Sales'])
  assert.equal((await w.update(w.mug.id, { price: 9 })).updated.length, 1, 'measured from what the person approved')
  assert.deepEqual(w.db.verify().problems, [])
})

await ok('refused, or run out: nothing is written; the row changed meanwhile: nothing either, and it is said', async () => {
  const w = world()
  await w.update(w.mug.id, { price: 10 })
  assert.deepEqual(w.answer('denied'), { ok: true })
  assert.equal(w.waiting().length, 0)
  await w.update(w.mug.id, { price: 10 })
  const { id } = w.waiting()[0]
  w.clock.at += HELD_MS
  assert.equal(w.waiting().length, 0)
  assert.equal(w.held.source.decide({ id, decision: 'allowed' }).error, 'late')
  await w.update(w.mug.id, { price: 10 })
  w.db.update('product', w.mug.id, { price: 30 }, 'person')
  assert.equal(w.answer().error, 'changed')
  assert.equal(w.value(w.mug.id, 'price'), 30)
  assert.equal(w.waiting().length, 0)
})

await ok('variants, promotions and imports are the same price', async () => {
  const w = world()
  const v = (await w.T.records_create.execute({ object: 'product_variant', records: [{ title: 'Large', product: w.mug.id, price: 5 }, { title: 'Small', product: w.mug.id, price: 19 }] }))
  assert.deepEqual([v.created.length, v.waiting.changes], [1, 1])
  assert.equal(w.waiting()[0].title.en, 'Lower the price of Large, Mug')
  assert.equal((await w.update(v.created[0].id, { price: 8 }, 'product_variant')).waiting.changes, 1)
  assert.equal((await w.T.records_create.execute({ object: 'product_promo', records: [{ title: 'Winter', product: w.mug.id, price: 10 }] })).waiting.changes, 1)
  assert.equal(w.db.list('product_promo').length, 0)
  writeFileSync(join(w.importsDir, 'prices-1.jsonl'), [{ kind: IMPORT_KIND, version: 1, columns: ['t', 'p', 's'], source: 'p.csv' }, { r: 1, c: ['Mug', '2', '40'] }, { r: 2, c: ['Bowl', '3', '7'] }].map((x) => JSON.stringify(x)).join('\n'))
  const r = await w.T.records_import.execute({ object: 'product', import: 'prices-1', columns: { t: 'title', p: 'price', s: 'stock' }, key: 'title' })
  assert.deepEqual([r.ok, r.created, r.updated, r.waiting?.changes], [true, 1, 0, 1], JSON.stringify(r))
  assert.match(w.said('records_import', r), /1 change\(s\) NOT made/)
  assert.equal(w.value(w.mug.id, 'price'), 20)
})

await ok('the stock: a big gap waits, in one step or several; a first count does not; approved, the movement is there', async () => {
  const w = world()
  const c = await w.T.stock_count.execute({ lines: [{ product: w.mug.id, quantity: 28 }], reason: 'Counted' })
  assert.deepEqual([c.ok, c.done.length, c.waiting.changes], [true, 0, 1])
  assert.deepEqual(w.waiting()[0].facts[0], { label: { en: 'Stock', fr: 'Stock' }, was: { en: '40', fr: '40' }, now: { en: '28', fr: '28' } })
  assert.equal(w.answer().ok, true)
  assert.equal(w.value(w.mug.id, 'stock'), 28)
  assert.equal((await w.T.stock_adjust.execute({ lines: [{ product: w.mug.id, quantity: -6 }], reason: 'Broken' })).done.length, 1)
  assert.equal((await w.T.stock_adjust.execute({ lines: [{ product: w.mug.id, quantity: -6 }], reason: 'Broken' })).waiting.changes, 1)
  const [variant] = w.db.list('product_variant')
  assert.equal((await w.T.records_create.execute({ object: 'stock_move', records: [{ reason: 'x', kind: 'adjust', quantity: -20, product: w.mug.id, variant: variant.id }] })).waiting.changes, 1, 'nor by writing the movement by hand')
  assert.equal((await w.T.stock_adjust.execute({ lines: [{ product: w.mug.id, quantity: -60 }] })).failed[0].error, 'reason', 'what would be refused anyway is not asked')
  const bowl = createRow(w.db, 'product', { title: 'Bowl', status: 'live' }, 'person').record
  assert.equal((await w.T.stock_count.execute({ lines: [{ product: bowl.id, quantity: 500 }] })).done.length, 1)
  // the stock moved on: a count is no longer what was counted
  await w.T.stock_count.execute({ lines: [{ product: bowl.id, quantity: 3 }] })
  w.db.together(() => w.db.create('stock_move', { reason: 'Sold', kind: 'adjust', quantity: -1, product: bowl.id, variant: w.db.list('product_variant').find((x) => x.values.product === bowl.id).id }, 'person'))
  assert.equal(w.held.source.decide({ id: w.waiting().at(-1).id, decision: 'allowed' }).error, 'changed')
  assert.equal(w.value(bowl.id, 'stock'), 499)
})

await ok('on sale, off sale, deleted: each waits, and going back to a draft is no way around', async () => {
  const w = world()
  const tea = createRow(w.db, 'product', { title: 'Tea', price: 4 }, 'agent').record
  assert.equal(tea.values.status, 'draft')
  assert.equal((await w.update(tea.id, { price: 1 })).updated.length, 1, 'a draft is the agent’s to prepare')
  assert.equal((await w.update(tea.id, { status: 'live' })).waiting.changes, 1)
  assert.deepEqual(w.waiting()[0].facts.map((f) => [f.label.en, f.was?.en ?? null, f.now.en]), [['Status', 'Draft', 'Active'], ['Price', null, '€1.00']])
  for (const status of ['archived', 'draft']) assert.equal((await w.update(w.mug.id, { status })).waiting.changes, 1, status)
  const d = await w.T.records_delete.execute({ object: 'product', ids: [w.mug.id] })
  assert.deepEqual([d.done, d.waiting.changes], [0, 1])
  assert.equal(w.db.get('product', w.mug.id).deleted, null)
})

await ok('one call is one request, asked twice it is there once; it survives a restart; the file is private', async () => {
  const w = world()
  const bowl = createRow(w.db, 'product', { title: 'Bowl', status: 'live', price: 8 }, 'person').record
  const both = { object: 'product', updates: [{ id: w.mug.id, values: { price: 10 } }, { id: bowl.id, values: { price: 4 } }] }
  const [a, b] = [await w.T.records_update.execute(both), await w.T.records_update.execute(both)]
  assert.equal(a.waiting.id, b.waiting.id)
  assert.equal(w.waiting().length, 1)
  assert.deepEqual(w.waiting()[0].facts.map((f) => f.label.en), ['Mug, Price', 'Bowl, Price'])
  if (process.platform !== 'win32') assert.equal(statSync(w.file).mode & 0o777, 0o600)
  const again = makeHeld({ service: w.service, file: w.file, now: () => w.clock.at, seam: w.seam })
  // one of the two moved: neither is made
  w.db.update('product', bowl.id, { price: 9 }, 'person')
  assert.equal(again.source.decide({ id: a.waiting.id, decision: 'allowed' }).error, 'changed')
  assert.deepEqual([w.value(w.mug.id, 'price'), w.value(bowl.id, 'price')], [20, 9])
})

await ok('without a thread to ask in, it is refused with what to tell the person', async () => {
  const w = world({ open: false })
  const r = await w.update(w.mug.id, { price: 1 })
  assert.deepEqual([r.ok, r.failed[0].error], [false, 'needs_person'])
  assert.match(r.failed[0].detail, /ask them to do it on the Products screen/)
  assert.equal(w.waiting().length, 0)
})

await ok('the rules: a person changes them, a bad value is the default, off is off; no tool reaches them', async () => {
  assert.deepEqual(normalizeRules({ price: 0, stock: 'x', sale: 1, remove: null }), { ...DEFAULT_RULES })
  const w = world()
  assert.deepEqual(w.held.source.rules.set({ price: null, stock: 100 }), { ...DEFAULT_RULES, price: null, stock: 100 })
  assert.equal((await w.update(w.mug.id, { price: 1 })).updated.length, 1)
  assert.equal(JSON.parse(readFileSync(w.file, 'utf8')).rules.stock, 100)
  assert.equal(Object.keys(w.T).some((name) => /rule|approv/.test(name)), false)
  writeFileSync(w.file, '{ broken')
  assert.deepEqual(makeHeld({ service: w.service, file: w.file }).source.rules.view(), { ...DEFAULT_RULES }, 'a file that cannot be read asks, never lets through')
})

await ok('the register: a source comes and goes, whoever made it', () => {
  const key = Symbol.for('kybernos.approvals')
  delete globalThis[key]
  const off = joinThread({ name: 'x' })
  assert.deepEqual([globalThis[key].open, globalThis[key].sources.size], [false, 1])
  off()
  assert.equal(globalThis[key].sources.size, 0)
  delete globalThis[key]
})

rmSync(root, { recursive: true, force: true })
console.log('\n' + count + ' checks passed')
