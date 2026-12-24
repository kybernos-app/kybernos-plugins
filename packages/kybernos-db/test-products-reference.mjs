// The second business module shares a disposable business base with Project.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, basename } from 'node:path'
import { makeService } from './agent/service.mjs'
import { makeApi } from './api.mjs'
import { pathsOf } from './modules/host.mjs'
import { projectsDoor } from './modules/projects.mjs'
import { installProducts } from './modules/products.mjs'
import { setModuleState } from './modules/engine.mjs'
import { createRow, adjustStock } from './modules/stock.mjs'
import { stockApproval } from './modules/stock-approval.mjs'

const ok = r => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const actor = 'member-001'
function approvals (t) {
  const lab = fixture(t)
  const { db, id, service, api, mug } = lab
  const access = { active: true, published: false, time: 1000 }
  const door = stockApproval({ db: id, service, api, space: 'lab', now: () => access.time, isPublished: () => access.published,
    lookupCountGrant: q => access.active && q.id === actor ? { ...q, kind: 'member', role: 'member', status: 'active', write: true } : null })
  const input = { actor, ...mug, quantity: 8 }
  const plan = () => ok(door.preview(input))
  const save = token => door.confirm({ actor, token, confirm: true })
  return { ...lab, access, door, input, plan, save, lines: () => db.count('stock_move') }
}

test('A member approves a single -2 movement without receiving price or cost', t => {
  const { db, api, mug, plan, save, lines, door, input } = approvals(t)
  const initial = db.fingerprint()
  for (const patch of [{ quantity: -1 }, { quantity: 0.0000001 }, { quantity: '8' }, { price: 99 }, { actor: 'member-002' }]) assert.equal(door.preview({ ...input, ...patch }).ok, false)
  const { token, impact } = plan()
  assert.deepEqual(impact, { ...mug, title: 'Mug', variantTitle: 'Standard', before: 10, delta: -2, after: 8 })
  impact.after = 99
  assert.equal(door.confirm({ actor, token, confirm: false }).error, 'invalid')
  assert.equal(door.confirm({ actor: 'member-002', token, confirm: true }).error, 'expired')
  assert.equal(db.fingerprint(), initial)
  const movement = db.get('stock_move', ok(save(token)).id)
  assert.equal(movement.created.by, 'member:' + actor)
  assert.equal(movement.values.quantity, -2)
  assert.equal(movement.values.counted, 8)
  assert.equal(db.get('product', mug.product).values.stock, 8)
  assert.equal(save(token).error, 'expired')
  assert.equal(lines(), 2)
  const [entry] = api.journal({ object: 'stock_move' }).entries
  assert.equal(entry.sign.approver.id, actor)
  assert.equal(entry.sign.approved, true)
  const stored = db.journal().find(op => op.record === movement.id)
  assert.match(stored.sign.approval, /^[0-9a-f-]{36}$/)
  assert.ok(!JSON.stringify(stored).includes(token))
})

test('A hidden variant stock invalidates the pending preview and prevents another preview', t => {
  const { db, plan, save, lines, door, input } = approvals(t)
  const { token } = plan()
  const profiles = structuredClone(db.profiles())
  const grant = profiles.find(p => p.id === 'member').grants.find(g => g.object === 'product_variant')
  grant.fields = { ...grant.fields, stock: 'hidden' }
  ok(db.setProfiles(profiles, 'person'))
  assert.equal(save(token).error, 'forbidden')
  assert.deepEqual(door.preview(input), { ok: false, error: 'forbidden' })
  assert.equal(lines(), 1)
})

test('An uncounted variant stays distinct from a confirmed zero', t => {
  const { db, book, door, save } = approvals(t)
  for (const before of [null, 0]) {
    const { token, impact } = ok(door.preview({ actor, ...book, quantity: 0 }))
    assert.equal(impact.before, before)
    assert.equal(impact.delta, 0)
    ok(save(token))
    assert.equal(db.get('product_variant', book.variant).values.stock, 0)
  }
})

test('Stale counts fail even when stock returns to its original quantity on another connection', t => {
  const { db, dir, id, mug, plan, save, lines } = approvals(t)
  const first = plan(), second = plan()
  const revision = db.get('product', mug.product).rev
  const other = makeService({ dir })
  try {
    const writer = ok(other.byId(id)).db
    for (const [quantity, preview] of [[-1, first], [1, second]]) {
      ok(adjustStock(writer, { ...mug, quantity, reason: 'Correction' }, 'person'))
      assert.equal(db.get('product', mug.product).rev, revision)
      assert.equal(save(preview.token).error, 'changed')
    }
  } finally { other.close() }
  assert.equal(lines(), 3)
  assert.equal(db.get('product', mug.product).values.stock, 10)
})

test('Cancellation, expiry, revoked grant, publication, nested transaction and disabled module refuse counts', t => {
  const { db, plan, save, door, access, lines } = approvals(t)
  const cancelled = plan()
  ok(door.cancel({ actor, token: cancelled.token }))
  assert.equal(save(cancelled.token).error, 'expired')
  const expired = plan()
  access.time = expired.expiresAt
  assert.equal(save(expired.token).error, 'expired')
  const revoked = plan(); access.active = false
  assert.equal(save(revoked.token).error, 'forbidden')
  access.active = true
  const published = plan(); access.published = true
  assert.equal(save(published.token).error, 'unavailable')
  access.published = false
  const nested = plan()
  assert.equal(db.together(() => save(nested.token)).ok, false)
  const disabled = plan()
  ok(setModuleState({ db, id: 'products', on: false, by: 'person' }))
  assert.equal(save(disabled.token).error, 'unavailable')
  ok(setModuleState({ db, id: 'products', on: true, by: 'person' }))
  assert.equal(lines(), 1)
})
function fixture (t, lang = 'en') {
  const parent = realpathSync(tmpdir())
  const root = mkdtempSync(join(parent, 'products-reference-'))
  const dir = join(root, 'kybernos-db', 'dbs')
  const service = makeService({ dir })
  t.after(() => {
    service.close()
    assert.equal(realpathSync(root), root)
    assert.ok(dirname(root) === parent && basename(root).startsWith('products-reference-'))
    rmSync(root, { recursive: true })
  })
  const id = ok(projectsDoor(service).link({ lang })).db
  const db = ok(service.byId(id)).db
  const paths = pathsOf(dir)
  ok(installProducts({ db, trial: paths.trial, snapshots: paths.snapshots(id) }))
  const api = makeApi({ service, ports: { today: () => '2027-01-01' } })
  const member = api.as({ kind: 'member', role: 'member', id: actor })
  const make = (title, values) => {
    const product = ok(createRow(db, 'product', { title, ...values }, 'person')).record.id
    return { product, variant: db.list('product_variant').find(v => v.values.product === product).id }
  }
  const mug = make('Mug', { price: 12, cost: 4, stock: 10 })
  const serviceItem = make('Installation', { product_type: 'service' })
  const book = make('Book', {})
  return { db, id, service, api, member, mug, serviceItem, book, dir }
}

test('A movement must describe the same goods as its variant, through the member API too', t => {
  const { db, member, mug, serviceItem, book } = fixture(t)
  const initial = db.fingerprint()
  const line = { kind: 'adjust', reason: 'Stock check', quantity: 3 }
  for (const [left, right] of [[mug, serviceItem], [serviceItem, mug], [mug, book], [book, mug]]) {
    const values = { ...line, product: left.product, variant: right.variant }
    assert.equal(createRow(db, 'stock_move', values, 'person').ok, false)
    assert.equal(member.write({ object: 'stock_move', op: 'create', values }).ok, false)
    for (const op of ['count', 'adjust']) assert.equal(member.stock({ op, ...values }).ok, false)
    assert.equal(db.fingerprint(), initial)
  }
  assert.equal(db.get('product', serviceItem.product).values.stock, null)
  ok(member.write({ object: 'stock_move', op: 'create', values: { ...line, ...mug } }))
  assert.equal(db.get('product', mug.product).values.stock, 13)
  assert.equal(db.count('stock_move'), 2)
  const derived = ok(createRow(db, 'stock_move', { ...line, variant: book.variant }, 'person'))
  assert.equal(derived.record.values.product, book.product)
  assert.equal(createRow(db, 'product_variant', { title: 'Loose', stock: 1 }, 'person').ok, false)
  ok(db.remove('product', book.product, 'person'))
  assert.equal(createRow(db, 'stock_move', { ...line, variant: book.variant }, 'person').ok, false)
  assert.equal(member.stock({ op: 'count', variant: book.variant, quantity: 5 }).ok, false)
  ok(db.remove('product_variant', mug.variant, 'person'))
  assert.equal(createRow(db, 'stock_move', { ...line, ...mug }, 'person').ok, false)
  assert.equal(db.count('stock_move'), 3)
})

for (const lang of ['en', 'fr']) test(`Project and Products coexist across disable, enable and reopen (${lang})`, t => {
  const { db, id, member, mug, dir } = fixture(t, lang)
  const project = ok(db.create('project', { title: 'Winter', progress: 10 }, 'person')).record.id
  ok(db.replaceRules('project', [{ id: 'check_1', object: 'project', event: 'afterUpdate', action: 'audit', when: { field: 'progress', op: 'eq', value: 20 }, message: 'Progress changed' }], db.fingerprint(), 'person'))
  ok(db.update('project', project, { progress: 20 }, 'person'))
  const audit = db.ruleAudit(), projects = db.list('project')
  assert.equal(audit.length, 1)
  const item = ok(member.products({ db: id })).products.find(p => p.id === mug.product)
  assert.equal(Object.hasOwn(item, 'cost'), false)
  assert.deepEqual([item.variants[0].cost, item.variants[0].margin], [null, null])
  assert.equal(member.write({ db: id, object: 'product', op: 'update', id: mug.product, values: { price: 1 } }).error, 'forbidden')
  assert.equal(db.update('product', mug.product, { stock: 99 }, 'person').errors[0].code, 'computed')
  const move = ok(adjustStock(db, { variant: mug.variant, quantity: -1, reason: 'Broken' }, 'person')).move
  assert.equal(db.update('stock_move', move.id, { quantity: 8 }, 'person').code, 'log')
  assert.equal(db.remove('stock_move', move.id, 'person').code, 'log')
  const lines = db.list('stock_move')
  for (const on of [false, true]) {
    ok(setModuleState({ db, id: 'products', on, by: 'person' }))
    assert.deepEqual(db.list('project'), projects)
  }
  const other = makeService({ dir })
  try {
    const reopened = ok(other.byId(id)).db
    assert.deepEqual(reopened.list('stock_move'), lines)
    assert.equal(reopened.get('product', mug.product).values.stock, 9)
    assert.deepEqual(reopened.list('project'), projects)
    assert.deepEqual(reopened.ruleAudit(), audit)
    assert.deepEqual(reopened.verify().problems, [])
  } finally { other.close() }
})
