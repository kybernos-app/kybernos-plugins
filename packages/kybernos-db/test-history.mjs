// kybernos-db, the journal as a person reads it and takes changes back (history.mjs, through the doors of api.mjs), over a real db in a temp folder.
//   node packages/kybernos-db/test-history.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { JOURNAL_VALUES_DAYS, readHistory } from './history.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-history-'))
let n = 0
const BRAND = { key: 'brand', label: 'Brands', title: 'name', fields: [{ key: 'name', type: 'text', label: 'Name' }] }
const PRODUCT = {
  key: 'product', label: 'Products', title: 'name',
  fields: [
    { key: 'name', type: 'text', label: 'Name', required: true }, { key: 'price', type: 'number', label: 'Price' }, { key: 'cost', type: 'number', label: 'Cost' },
    { key: 'key', type: 'text', label: 'Licence key', protection: 'secret' }, { key: 'brand', type: 'relation', label: 'Brand', to: 'brand' },
  ],
}
const PERSON = { via: 'page', person: { id: 'u-1', name: 'Ada' } }
const AGENT = (name, batch, reason) => ({ via: 'chat', agent: { id: 'subagent', name }, person: { name: 'Ada' }, batch, reason, session: 'ses-private', chat: 'ses-top' })
const PROFILES = [
  { id: 'seller', label: 'Seller', grants: [{ object: 'product', do: ['read', 'update'], fields: { name: 'read', price: 'write', cost: 'hidden' } }] },
  { id: 'reader', label: 'Reader', grants: [{ object: 'brand', do: ['read'] }] },
]
function shop () {
  const service = makeService({ dir: join(root, 's' + (n++)) })
  const { db } = service.create({ name: 'Shop', by: 'agent' })
  for (const o of [BRAND, PRODUCT]) assert.ok(db.addObject(o, 'agent').ok)
  const api = makeApi({ service })
  const add = (values, sign = PERSON, by = 'person') => { const r = db.create('product', values, by, sign); assert.ok(r.ok, JSON.stringify(r)); return r.record.id }
  const set = (id, values, sign = PERSON, by = 'person') => { const r = db.update('product', id, values, by, sign); assert.ok(r.ok, JSON.stringify(r)) }
  const read = (q = {}) => { const r = api.journal(q); assert.equal(r.ok, true, JSON.stringify(r)); return r }
  return { db, api, add, set, read }
}

await ok('newest first: who, on what, the values before and after, the reason', () => {
  const { add, set, read, db } = shop()
  const acme = db.create('brand', { name: 'Acme' }, 'person', PERSON).record.id
  const id = add({ name: 'Mug', price: 10 })
  set(id, { price: 12, brand: acme }, AGENT('Pricer', 'b1', 'Supplier went up'), 'agent')
  const [last, made] = read().entries
  assert.deepEqual([last.kind, last.title, last.who, last.sign.agent.name, last.sign.reason, last.stuck], ['update', 'Mug', 'agent', 'Pricer', 'Supplier went up', null])
  assert.deepEqual(last.changes, [{ field: 'price', from: 10, to: 12 }, { field: 'brand', from: null, to: acme }])
  assert.deepEqual(last.names, { [acme]: 'Acme' })
  assert.deepEqual([made.kind, made.who, made.sign.person.name, made.changes.map((c) => c.field)], ['create', 'person', 'Ada', ['name', 'price']])
  assert.equal(JSON.stringify(read()).includes('ses-'), false, 'the sessions stay on the host')
})

await ok('undoing a price puts the old one back and adds a line, signed by who asked; that line can be undone too', () => {
  const { api, db, add, set, read } = shop()
  const id = add({ name: 'Mug', price: 10 })
  set(id, { price: 12 }, AGENT('Pricer', 'b1'), 'agent')
  const before = db.journal().length
  const r = api.undo({ id: read().entries[0].id, by: 'agent', undoes: 'x' }, PERSON)
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(db.get('product', id).values.price, 10)
  assert.equal(db.journal().length, before + 1)
  const [line, old] = read().entries
  assert.deepEqual([line.who, line.sign.person.name, line.sign.undo, line.undone, line.stuck], ['person', 'Ada', true, false, null])
  assert.deepEqual([old.undone, old.stuck], [true, 'changed'])
  assert.equal(api.undo({ id: line.id }, PERSON).ok, true)
  assert.equal(db.get('product', id).values.price, 12)
  assert.equal(db.verify().ok, true)
})

await ok('when the price has moved since, the undo is refused and says why; another field moving does not matter', () => {
  const { api, db, add, set, read } = shop()
  const id = add({ name: 'Mug', price: 10 })
  set(id, { price: 12 })
  const first = read().entries[0].id
  set(id, { cost: 3 })
  assert.equal(read().entries.find((e) => e.id === first).stuck, null)
  set(id, { price: 15 })
  assert.equal(read().entries.find((e) => e.id === first).stuck, 'changed')
  const r = api.undo({ id: first }, PERSON)
  assert.deepEqual([r.ok, r.error], [false, 'changed'])
  assert.match(r.message, /changed since/)
  assert.equal(db.get('product', id).values.price, 15)
})

await ok('a row added, deleted or restored is undone the other way round, while nothing came after', () => {
  const { api, db, add, set, read } = shop()
  const id = add({ name: 'Mug' })
  assert.ok(api.undo({ id: read().entries[0].id }, PERSON).ok)
  assert.notEqual(db.get('product', id).deleted, null)
  assert.ok(api.undo({ id: read().entries[0].id }, PERSON).ok)
  assert.equal(db.get('product', id).deleted, null)
  const other = add({ name: 'Tee' })
  const made = read().entries[0].id
  set(other, { price: 5 })
  assert.equal(api.undo({ id: made }, PERSON).error, 'changed')
  assert.equal(api.undo({ id: 'nope' }, PERSON).error, 'missing')
  assert.equal(api.undo({}, PERSON).error, 'missing')
})

await ok('a secret is never sent, old values included, and its change can still be undone', () => {
  const { api, db, add, set, read } = shop()
  const id = add({ name: 'App', key: 'sk-old-1' })
  set(id, { key: 'sk-new-2' })
  const answer = read()
  assert.equal(/sk-/.test(JSON.stringify(answer)), false)
  assert.deepEqual(answer.entries[0].changes, [{ field: 'key', secret: true, had: true, has: true }])
  const undone = api.undo({ id: answer.entries[0].id }, PERSON)
  assert.ok(undone.ok)
  assert.equal(db.get('product', id).values.key, 'sk-old-1')
})

await ok('a member reads the tables and fields of their profile, and only those', () => {
  const { api, db, add, set } = shop()
  assert.ok(db.setProfiles(PROFILES, 'person').ok)
  const id = add({ name: 'Mug', price: 10, cost: 4 })
  set(id, { cost: 6 })
  set(id, { price: 12, cost: 7 })
  const priced = db.journal().at(-1).id
  set(id, { price: 13 })
  const free = db.journal().at(-1).id
  const door = (role) => api.as({ kind: 'member', role, id: 'm1' })
  const seller = door('seller').journal({})
  assert.deepEqual(seller.entries.map((e) => e.changes.map((c) => c.field)), [['price'], ['price'], ['name', 'price']], 'the change of cost alone is not listed')
  assert.equal(seller.entries[1].stuck, 'hidden')
  assert.deepEqual(door('reader').journal({}).entries, [], 'no right on products: no history of products')
  assert.deepEqual(door('reader').journal({ record: id }).entries, [])
  assert.equal(door('nobody').journal({}).error, 'forbidden')
  assert.equal(api.as({ kind: 'stranger' }).journal({}).error, 'forbidden')
  assert.equal(door('reader').undo({ id: free }, PERSON).error, 'missing')
  assert.equal(door('seller').undo({ id: priced }, PERSON).error, 'missing', 'it holds a field they do not see')
  assert.ok(door('seller').undo({ id: free }, PERSON).ok)
  assert.equal(db.journal().at(-1).by, 'member:m1')
  const madeId = db.journal({ limit: 1000 }).find((o) => o.kind === 'create' && o.object === 'product').id
  assert.equal(door('seller').undo({ id: madeId }, PERSON).ok, false, 'no right to delete, by the undo either')
})

await ok('a member who may read and not write cannot undo', () => {
  const { api, db, add, set } = shop()
  assert.ok(db.setProfiles([{ id: 'viewer', label: 'V', grants: [{ object: 'product', do: ['read'], fields: { name: 'read', price: 'read' } }] }], 'person').ok)
  const id = add({ name: 'Mug', price: 10 })
  set(id, { price: 12 })
  assert.equal(api.as({ kind: 'member', role: 'viewer', id: 'm2' }).undo({ id: db.journal().at(-1).id }, PERSON).error, 'forbidden')
  assert.equal(db.get('product', id).values.price, 12)
})

await ok('filters: the table, the kind of author, the days, the words; a page then the next, none twice', () => {
  const { db, add, set, read } = shop()
  db.create('brand', { name: 'Élan' }, 'person', PERSON)
  const ids = Array.from({ length: 30 }, (_, i) => add({ name: 'P' + i }))
  set(ids[3], { price: 1 }, AGENT('Pricer', 'b', 'Soldes d’été'), 'agent')
  db.create('product', { name: 'From the shop' }, 'feed:abc')
  assert.deepEqual(read({ object: 'brand' }).entries.map((e) => e.title), ['Élan'])
  assert.deepEqual(read({ who: 'agent' }).entries.map((e) => e.title), ['P3'])
  assert.deepEqual(read({ who: 'feed,agent' }).entries.map((e) => e.who), ['feed', 'agent'])
  assert.deepEqual(read({ q: 'ELAN' }).entries.map((e) => e.title), ['Élan'])
  assert.deepEqual(read({ q: 'ete' }).entries.map((e) => e.title), ['P3'])
  assert.equal(read({ record: ids[3] }).entries.length, 2)
  const seen = []
  for (let next; next !== null;) { const r = read({ limit: '7', ...(next === undefined ? {} : { before: String(next) }) }); seen.push(...r.entries.map((e) => e.id)); next = r.next }
  assert.equal(seen.length, 33)
  assert.equal(new Set(seen).size, 33)
  assert.equal(readHistory({ db, q: { days: '7' }, now: Date.now() + 8 * 86400000 }).entries.length, 0)
})

await ok('a big call is one thing: three lines and a count, opened by its batch', () => {
  const { add, read } = shop()
  add({ name: 'Before' })
  for (let i = 0; i < 120; i++) add({ name: 'I' + i }, AGENT('Importer', 'big'), 'agent')
  add({ name: 'After' })
  const { entries } = read()
  assert.deepEqual(entries.map((e) => [e.title, e.more]), [['After', undefined], ['I119', undefined], ['I118', undefined], ['I117', 117], ['Before', undefined]])
  const inside = read({ batch: 'big', limit: '100' })
  assert.equal(inside.entries.length, 100)
  assert.equal(read({ batch: 'big', before: String(inside.next) }).entries.length, 20)
})

await ok('after a year a line says who, when and what, no value, and is not undone', () => {
  const { add, set, db } = shop()
  const id = add({ name: 'Mug', price: 10 })
  set(id, { price: 12 })
  const later = Date.now() + (JOURNAL_VALUES_DAYS + 1) * 86400000
  const [e] = readHistory({ db, q: {}, now: later }).entries
  assert.deepEqual([e.aged, e.stuck, e.changes, e.sign.person.name], [true, 'aged', [{ field: 'price' }], 'Ada'])
})

await ok('the history of a row can hold that of the rows that point at it, of the tables asked for, and shows nothing through a link one may not see', () => {
  const { api, db, add, set, read } = shop()
  const [acme, other] = ['Acme', 'Other'].map((name) => db.create('brand', { name }, 'person', PERSON).record.id)
  const mug = add({ name: 'Mug', brand: acme })
  add({ name: 'Bowl', brand: other })
  set(mug, { price: 12 })
  const kinds = (q) => read({ record: acme, ...q }).entries.map((e) => e.object + ':' + e.kind)
  assert.deepEqual(kinds(), ['brand:create'])
  assert.deepEqual(kinds({ linked: '1' }), ['product:update', 'product:create', 'brand:create'])
  assert.deepEqual(kinds({ linked: '1', object: 'brand' }), ['brand:create'])
  set(mug, { brand: other })
  assert.deepEqual(kinds({ linked: '1' }), ['product:create', 'brand:create'], 'what it no longer points at keeps the change that named it')
  const seen = readHistory({ db, q: { record: other, linked: '1' }, may: { object: () => true, field: (o, f) => f.key !== 'brand' } }).entries
  assert.deepEqual(seen.map((e) => e.object), ['brand'])
  assert.equal(api.journal({ record: 'nothing', linked: '1' }).entries.length, 0)
})

await ok('raw SQL cannot pass for somebody', async () => {
  const { add, db, read } = shop()
  const id = add({ name: 'Mug', price: 10 })
  const { DatabaseSync } = await import('node:sqlite')
  const f = new DatabaseSync(db.file)
  const table = f.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%product%'").get().name
  f.prepare(`UPDATE "${table}" SET price = 99, modified_by = 'person' WHERE id = ?`).run(id)
  f.close()
  const [e] = read().entries
  assert.deepEqual([e.who, e.sign, e.changes[0].to], ['other', null, 99])
})

rmSync(root, { recursive: true, force: true })
console.log('\n' + count + ' checks passed')
