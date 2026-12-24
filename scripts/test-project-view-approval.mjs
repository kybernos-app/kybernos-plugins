import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'
import { makeApi } from '../packages/kybernos-db/api.mjs'
import { projectsDoor } from '../packages/kybernos-db/modules/projects.mjs'
import { makeProjectViews } from '../packages/kybernos-db/modules/project-views.mjs'
import { projectViewSpec, proposeProjectView } from '../packages/kybernos-plugin/project-view-native.mjs'

const actor = 'test-owner'
const text = 'Affiche en cartes les projets à risque, par budget décroissant.'
const patch = { name: 'Budget', mode: 5, filters: [['statut', '=', 'À risque']], sort: [['budget', -1]] }
const spec = extra => projectViewSpec(JSON.stringify({ ...patch, ...extra }))
const ok = r => { assert.equal(r.ok, true, r.error); return r }
function fixture (t, currency = 'EUR', manage = false) {
  const root = mkdtempSync(join(tmpdir(), 'project-views-'))
  const dir = join(root, 'kybernos-db', 'dbs')
  const service = makeService({ dir })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const door = projectsDoor(service)
  const target = { db: ok(door.link()).db, object: 'project' }
  const db = ok(service.byId(target.db)).db
  const ids = [900, 90000, 18000].map((budget, i) => ok(door.create({ title: 'Private-' + i, status: i ? 'in_progress' : 'planned', health: i === 1 ? 'on_track' : 'at_risk', budget, currency: i === 0 ? currency : i === 1 ? 'CHF' : 'EUR' })).record.id)
  const auth = { active: true, time: 1000 }
  const views = makeProjectViews({ db, manage, authorize: a => auth.active && a.actor === actor && a.db === target.db, now: () => auth.time })
  const preview = (view = spec()) => views.preview({ actor, view })
  const confirm = (token, extra) => views.confirm({ actor, token, confirm: true, ...extra })
  return { db, dir, service, door, target, ids, auth, views, preview, confirm }
}

test('Only portable Project semantics: split health/status, keep currency, reject ambiguous or executable patches', () => {
  for (const p of [{ mode: 1 }, { mode: 4 }, { favs: true }, { group: 'statut' }, { logic: 'or' }, { cols: ['nom', 'id'] }, { sort: [['statut', 1]] }, { filters: [['date', '=', '2026-01-01']] }, { filters: [['budget', '>', 1]] }, { save: true }, { name: '' }]) assert.equal(spec(p), null)
  assert.deepEqual(spec({ cols: ['nom'], filters: [['statut', '=', 'En cours']] }).filter.items, [{ k: 'status', op: 'is', v: 'in_progress' }])
  assert.deepEqual(spec({ cols: ['nom'] }).columns, ['title', 'budget', 'currency'])
})

test('Simulated model to a new view: exact order after SQLite restart, no change to records or defaults', async t => {
  const { db, dir, service, target, ids, preview, confirm } = fixture(t)
  const before = db.fingerprint(), records = db.list('project'), initial = db.listViews('project')
  const llm = { async * stream (args) {
    assert.doesNotMatch(JSON.stringify(args), /Private-|90000|18000/)
    yield { type: 'text-delta', text: JSON.stringify(patch) }
  } }
  const proposal = ok(await proposeProjectView({ text, llm, selectModel: () => ({ provider: 'mock', model: 'mock' }), local: true }))
  const plan = ok(preview(proposal.view))
  assert.deepEqual(plan.ids, [ids[2], ids[0]])
  assert.equal(db.fingerprint(), before)
  plan.view.sorts[0].dir = 'asc'; plan.ids.reverse()
  const saved = ok(confirm(plan.token)).view
  assert.equal(saved.fav, false); assert.equal(saved.kind, 'cards')
  assert.equal(confirm(plan.token).error, 'expired')
  assert.equal(preview({ ...proposal.view, name: saved.name.toUpperCase() }).error, 'name-taken')
  service.close()
  const reopened = makeService({ dir })
  try {
    const base = ok(reopened.byId(target.db)).db
    assert.deepEqual(base.list('project'), records)
    const all = base.listViews('project')
    assert.deepEqual(all.filter(v => v.id !== saved.id), initial)
    assert.equal(all.length, initial.length + 1)
    const restored = all.find(v => v.id === saved.id)
    assert.deepEqual(restored, saved)
    const api = makeApi({ service: reopened, ports: { today: () => '2026-12-24' } })
    const rows = ok(api.records({ ...target, flt: JSON.stringify(restored.state.flt), sorts: JSON.stringify(restored.state.sorts) })).records
    assert.deepEqual(rows.map(r => r.values.budget), [18000, 900])
  } finally { reopened.close() }
})

test('Cancel, replace, revoke, expire, nested transaction and stale state cannot save', t => {
  const { db, auth, views, preview, confirm, door, ids } = fixture(t)
  const before = db.fingerprint()
  const token = () => ok(preview()).token
  let key = token()
  assert.equal(confirm(key, { actor: 'other' }).ok, false)
  ok(views.cancel({ actor, token: key })); assert.equal(confirm(key).error, 'expired')
  key = token(); token(); assert.equal(confirm(key).error, 'expired')
  key = token(); assert.equal(confirm(key, { confirm: 1 }).error, 'unconfirmed'); assert.equal(confirm(key).ok, false)
  key = token(); auth.active = false; assert.equal(confirm(key).error, 'forbidden'); auth.active = true
  key = token(); auth.time += 300000; assert.equal(confirm(key).error, 'expired')
  key = token(); db.together(() => { assert.equal(confirm(key).error, 'nested'); return { ok: true } })
  assert.equal(db.fingerprint(), before)
  key = token(); ok(door.update(ids[0], { budget: 20000 })); assert.equal(confirm(key).error, 'changed')
  assert.equal(db.listViews('project').length, 2)
})

test('A suggestion cannot displace the synthetic Tables fallback when all views were removed', t => {
  const { db, preview } = fixture(t)
  for (const { id } of db.listViews('project')) ok(db.removeView('project', id))
  assert.equal(preview().error, 'default-protected')
  assert.deepEqual(db.listViews('project'), [])
})

test('Shared actions recheck the record set, revision, owner, expiration and Tables fallback', t => {
  const { db, preview, confirm, views, door, ids, auth } = fixture(t, 'EUR', true)
  const saved = ok(confirm(ok(preview()).token)).view
  const id = saved.id
  const act = (op, name, revision = 1) => views.manage({ actor, id, revision, op, name })
  const open = () => ok(views.open({ actor, id }))
  assert.deepEqual(open().management, { revision: 1, pinned: false })
  for (const name of ['', 'a'.repeat(61), 'A\u202eB', 'X\n']) assert.equal(act('rename', name).error, 'invalid-view')
  assert.equal(act('rename', saved.name).error, 'unchanged')
  assert.equal(act('duplicate', saved.name).error, 'name-taken')
  assert.equal(act('rename', db.listViews('project')[0].name).error, 'name-taken')
  assert.equal(act('unpin').error, 'unchanged')
  const plan = ok(act('pin'))
  ok(door.update(ids[0], { budget: 20000 }))
  assert.equal(confirm(plan.token).error, 'changed')
  const revoked = ok(act('duplicate', 'New'))
  auth.active = false; assert.equal(confirm(revoked.token).error, 'forbidden'); auth.active = true
  const expired = ok(act('rename', 'New')); auth.time += 300000
  assert.equal(confirm(expired.token).error, 'expired')
  const other = ok(act('pin')); ok(preview(spec({ name: 'Another' })))
  assert.equal(confirm(other.token).error, 'expired')
  const rename = ok(act('rename', ' New '))
  rename.impact.after.name = 'Injected'; rename.view.name = 'Injected'
  assert.deepEqual(ok(confirm(rename.token)).view, { ...saved, name: 'New' })
  assert.equal(act('pin').error, 'changed')
  const first = db.listViews('project')[0]
  ok(db.saveView('project', { ...first, fav: false }, actor))
  assert.equal(act('pin', undefined, 2).error, 'default-protected')
  ok(db.saveView('project', first, actor))
  ok(confirm(ok(act('pin', undefined, 2)).token))
  assert.deepEqual(open().management, { revision: 3, pinned: true })
  const copy = ok(confirm(ok(act('duplicate', 'Copy', 3)).token)).view
  assert.notEqual(copy.id, id); assert.deepEqual(copy, { ...saved, id: copy.id, name: 'Copy' })
  ok(confirm(ok(act('unpin', undefined, 3)).token))
  assert.deepEqual(open().management, { revision: 4, pinned: false })
})

test('Opening a saved suggestion recomputes membership, order and currency scope', t => {
  const { views, preview, confirm, ids, door } = fixture(t)
  const id = ok(confirm(ok(preview()).token)).view.id
  const open = () => views.open({ actor, id })
  assert.deepEqual(ok(open()).ids, [ids[2], ids[0]])
  ok(door.update(ids[0], { budget: 20000 }))
  assert.deepEqual(ok(open()).ids, [ids[0], ids[2]])
  ok(door.update(ids[1], { health: 'at_risk' }))
  assert.equal(open().error, 'mixed-currencies')
  ok(door.update(ids[1], { currency: 'EUR' }))
  assert.deepEqual(ok(open()).ids, [ids[1], ids[0], ids[2]])
})

test('Reject foreign keys, authority by promise, duplicate sorts and unlabelled amounts', t => {
  const { db, preview } = fixture(t)
  for (const bad of [{ id: 'existing' }, { owner: 'me' }, { fav: true }, { columns: ['title', 'budget'] }, { columns: ['title', 'customer'] }, { sorts: [...spec().sorts, ...spec().sorts] }]) assert.equal(preview({ ...spec(), ...bad }).error, 'invalid-view')
  assert.equal(makeProjectViews({ db, authorize: async () => true }).preview({ actor, view: spec() }).error, 'forbidden')
})
for (const currency of ['USD', null]) test(`Reject budget comparisons with currency ${currency}`, t => {
  const { preview } = fixture(t, currency)
  assert.equal(preview().error, 'mixed-currencies')
  assert.equal(preview(spec({ sort: [], filters: [...patch.filters, ['budget', '=', 900]] })).error, 'mixed-currencies')
  ok(preview(spec({ sort: [] })))
})
