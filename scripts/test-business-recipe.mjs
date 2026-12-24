// Keep the portable design examples honest against the two independent host adapters.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { businessLab, ok } from './lib-business-lab.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { makeProjectEdit } from '../packages/kybernos-db/modules/project-edit.mjs'
import { pathsOf } from '../packages/kybernos-db/modules/host.mjs'
import { installProducts } from '../packages/kybernos-db/modules/products.mjs'
import { createRow } from '../packages/kybernos-db/modules/stock.mjs'
import { stockApproval } from '../packages/kybernos-db/modules/stock-approval.mjs'
import { plan } from '../skills/business-recipe/plan.mjs'

const [edit, ledger] = ['project', 'stock'].map(name => JSON.parse(readFileSync(new URL('../skills/business-recipe/' + name + '.json', import.meta.url))))
test('The two skill previews match the shipped services on a disposable base', async t => {
  const lab = await businessLab('stock-count', ({ service, db, id }) => {
    const paths = pathsOf(service.dir)
    ok(installProducts({ db, trial: paths.trial, snapshots: paths.snapshots(id) }))
    const profiles = structuredClone(db.profiles())
    const profile = profiles.find(p => p.id === edit.role)
    profile.grants.push({ object: 'project', do: ['read', 'update'], fields: { budget: 'hidden' } })
    ok(db.setProfiles(profiles, 'person'))
    for (const sheet of [edit, ledger]) {
      assert.equal(db.modules().find(m => m.id === sheet.module).version, sheet.version)
      const grant = profile.grants.find(g => g.object === sheet.object)
      for (const field of sheet.hidden) assert.equal(grant.fields[field], 'hidden')
    }
    const project = ok(db.create('project', { title: 'Winter', progress: edit.before }, 'person')).record.id
    const product = ok(createRow(db, 'product', { title: 'Cup', stock: ledger.before }, 'person')).record.id
    const variant = db.list('product_variant')[0].id
    const actor = 'fixture-member'
    const ports = { service, db: id, api: makeApi({ service, ports: { today: () => '2027-01-01' } }), space: 'fixture', isPublished: () => false }
    const grant = q => q.id === actor ? { ...q, kind: 'member', role: 'member', status: 'active', write: true } : null
    const editor = makeProjectEdit({ ...ports, lookupGrant: grant })
    const counter = stockApproval({ ...ports, lookupCountGrant: grant })
    const initial = db.fingerprint()
    const a = ok(editor.preview({ actor, object: edit.object, op: 'update', id: project, values: { [edit.field]: edit.after } }))
    const b = ok(counter.preview({ actor, product, variant, quantity: ledger.after }))
    assert.equal(db.fingerprint(), initial)
    const before = a.before.progress, after = a.after.progress
    assert.deepEqual(ok(plan(edit)).impact, { before, after, delta: after - before })
    for (const key of ['before', 'after', 'delta']) assert.equal(ok(plan(ledger)).impact[key], b.impact[key])
    ok(counter.confirm({ actor, token: b.token, confirm: true }))
    ok(editor.confirm({ actor, token: a.token, confirm: true }))
    assert.equal(db.get(edit.object, project).values[edit.field], edit.after)
    assert.equal(db.get(ledger.object, variant).values[ledger.field], ledger.after)
    assert.equal(db.count('stock_move'), 2)
    return { get: {}, post: [] }
  })
  t.after(lab.close)
})
