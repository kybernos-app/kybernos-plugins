// kybernos-db — roles, profiles, people and agents (core/roles.mjs, access/): what each may see and do, at the page and through the agents' tools, and what waits for an approval.
// Real SQLite in a temp folder.
//
//   node packages/kybernos-db/test-rights.mjs

import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeAccess, isReserved } from './access/index.mjs'
import { ADMIN_CALLS } from './access/guard.mjs'
import { almTools } from './agent/alm-tools.mjs'
import { makeService } from './agent/service.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { EVERYTHING, NOTHING, ROLE_ACTIONS, agentRights, answerOf, emptyPolicy, normalizePolicy, rightsOf } from './core/index.mjs'
import { makeHeld } from './held.mjs'
import { apply, dbsDir, publishSeam } from './index.js'
import { AUTHORITY, SESSION_SECRET, browserHeaders, installSession } from './lib-session-test.mjs'
import { ensureBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installProducts } from './modules/products.mjs'
import { installShipped } from './modules/shipped.mjs'
import { PERSON_HEADER, pageSeat } from './page-person.mjs'
import { sessionSource } from './session-guard.mjs'
import { crmClosedTo, guardedCrmTool } from '../kybernos-plugin/crm-store.mjs'
import { publishedArticles } from '../kybernos-knowledge/articles.mjs'
import { renderBrief } from '../kybernos-knowledge/knowledge-brief.mjs'
import { createKnowledgeStore } from '../kybernos-knowledge/knowledge-store.mjs'
import { buildKnowledgeTools } from '../kybernos-knowledge/knowledge-tools.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-rights-'))
let n = 0
const ID = (name) => name.toLowerCase() + '-00000000'
const NORA = ID('Nora'), SAM = ID('Sam'), LEA = ID('Lea'), OWNER = ID('Owner')
const text = (key, label, more) => ({ key, type: 'text', label, ...more })

/** The rights of the example company, over the app `db`. */
const policyFor = (db, more = {}) => ({
  on: true,
  roles: [
    { id: 'support', label: 'Support', grants: [{ db, object: 'issue', see: 'yes', create: 'yes', edit: 'mix', delete: 'ask' }, { db, object: 'customer', see: 'yes' }] },
    { id: 'sales', label: 'Sales', grants: [{ db, object: 'customer', see: 'yes', create: 'yes', edit: 'yes' }, { db, object: 'lead', see: 'own', create: 'yes', edit: 'own' }] },
    { id: 'approver', label: 'Approver', grants: [{ db, object: '*', see: 'yes', approve: 'yes' }] },
    { id: 'shop', label: 'Shop', grants: [{ db, object: 'product', see: 'yes', create: 'ask', edit: 'yes' }, { db, object: 'product_variant', see: 'yes', create: 'yes', edit: 'yes' }, { db, object: 'stock_move', see: 'yes', create: 'ask' }] },
    { id: 'assistant', label: 'AI Assistant', grants: [{ db, object: 'issue', see: 'yes', create: 'yes', edit: 'yes', delete: 'ask', approve: 'yes' }, { db, object: 'customer', see: 'yes', create: 'ask' }] },
  ],
  profiles: [
    { id: 'support-team', label: 'Support Team', roles: ['support'] }, { id: 'sales-team', label: 'Sales Team', roles: ['sales'] }, { id: 'manager', label: 'Manager', roles: ['support', 'approver'] },
    { id: 'shop-team', label: 'Shop Team', roles: ['shop'] }, { id: 'ai', label: 'AI Assistant', roles: ['assistant'] },
  ],
  people: [{ id: NORA, name: 'Nora', profiles: ['support-team'] }, { id: SAM, name: 'Sam', profiles: ['sales-team', 'shop-team'] }, { id: LEA, name: 'Léa', profiles: ['manager'] }],
  agents: { default: ['ai'], named: [] },
  ...more,
})

const world = (policy = policyFor) => {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  assert.equal(installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) }).ok, true)
  const add = (o) => { const r = b.db.addObject(o, 'person'); assert.equal(r.ok, true, JSON.stringify(r)) }
  add({ key: 'customer', label: 'Customers', title: 'title', fields: [text('title', 'Name'), text('token', 'Token', { protection: 'secret' })] })
  add({ key: 'issue', label: 'Issues', title: 'title', fields: [text('title', 'Title'), text('note', 'Note'), { key: 'agent', type: 'person', label: 'Assigned to' }, { key: 'customer', type: 'relation', label: 'Customer', to: 'customer' }] })
  add({ key: 'lead', label: 'Leads', title: 'title', fields: [text('title', 'Name'), { key: 'customer', type: 'relation', label: 'Customer', to: 'customer' }] })
  const file = join(home, 'kybernos-db', 'rights.json')
  const account = () => ({ id: OWNER, name: 'Miled' })
  const seat = (req) => (req.id === undefined ? null : { owner: req.id === OWNER, person: { id: req.id } })
  const signer = (exec, reason) => ({ via: 'chat', agent: { id: exec?.agent?.id ?? 'main' }, person: account(), chat: 'ses-1', session: 'ses-1', batch: 'b' + (n++), reason })
  const access = makeAccess({ file, account, seat, signer })
  const seen = access.guardService(service)
  const held = makeHeld({ service, access, file: join(home, 'approvals.json'), seam: () => ({ open: true }) })
  const api = makeApi({ service: seen, ports: { hold: held.call } })
  const T = Object.fromEntries([...tools(seen, { signer, hold: held.call }), ...stockTools(seen, { signer, hold: held.call }), ...almTools(seen, { signer })].map((t) => [t.name, access.guardTool(t)]))
  if (policy !== null) { const r = access.save({ id: OWNER }, { policy: policy(b.id), revision: 'none' }); assert.equal(r.ok, true, JSON.stringify(r)) }
  /** A call of the page made by somebody. */
  const as = (id) => Object.fromEntries(Object.keys(api).filter((k) => k !== 'as').map((k) => [k, (q) => access.asPage({ id }, () => api[k](k === 'records' || k === 'write' || k === 'links' || k === 'journal' || k === 'undo' || k === 'stock' ? { db: b.id, ...q } : q, { via: 'page', person: { id } }))]))
  const row = (object, values, by = OWNER) => { const r = b.db.create(object, values, 'person', { via: 'page', person: { id: by } }); assert.equal(r.ok, true, JSON.stringify(r)); return r.record.id }
  return { db: b.db, id: b.id, service, access, seen, held, api, T, file, as, row, waiting: () => held.source.list().items, titles: (r) => r.records.map((x) => x.values.title).sort() }
}
const NOW = { decision: 'allowed' }

// ── the rules themselves ─────────────────────────────────────────────────────────────────────────────────────
await ok('a policy is checked whole, and nothing in it is guessed', () => {
  const good = policyFor('A')
  assert.equal(normalizePolicy(good).ok, true)
  assert.equal(normalizePolicy(emptyPolicy()).ok, true)
  const bad = (change) => { const p = structuredClone(good); change(p); const r = normalizePolicy(p); assert.equal(r.ok, false); return r.errors[0].path }
  assert.equal(bad((p) => { p.roles[0].grants[0].see = 'maybe' }), 'roles.0.grants.0.see')
  assert.equal(bad((p) => { p.roles[0].grants[0].see = 'ask' }), 'roles.0.grants.0.see', 'looking does not wait')
  assert.equal(bad((p) => { p.roles[0].grants[0].approve = 'own' }), 'roles.0.grants.0.approve')
  assert.equal(bad((p) => { p.roles[0].id = 'administrator' }), 'roles.0.id', 'built in')
  assert.equal(bad((p) => { p.profiles[0].roles = ['nobody'] }), 'profiles.0.roles')
  assert.equal(bad((p) => { p.people.push(p.people[0]) }), 'people.3.id')
  assert.equal(bad((p) => { p.extra = 1 }), '.extra')
  assert.equal(bad((p) => { p.on = 'yes' }), 'on')
  for (const v of [null, [], 'x', 3]) assert.equal(normalizePolicy(v).ok, false)
})

await ok('several profiles add up and the widest wins; a role’s own line for a table wins over its « * »', () => {
  const { policy } = normalizePolicy(policyFor('A'))
  const r = rightsOf(policy, ['support-team', 'sales-team'], 'A', 'customer')
  assert.deepEqual([r.see, r.create, r.edit, r.delete], [[2, 2], [2, 2], [2, 2], [0, 0]])
  assert.deepEqual(rightsOf(policy, ['support-team'], 'A', 'issue').edit, [2, 1])
  assert.deepEqual(rightsOf(policy, ['support-team'], 'B', 'issue'), NOTHING, 'another app')
  assert.deepEqual(rightsOf(policy, [], 'A', 'issue'), NOTHING)
  assert.deepEqual(rightsOf(policy, ['administrator'], 'B', 'anything'), EVERYTHING)
  const p = normalizePolicy({ ...policyFor('A'), roles: [{ id: 'x', label: 'X', grants: [{ db: 'A', object: '*', see: 'yes', edit: 'yes' }, { db: 'A', object: 'issue', see: 'own', edit: 'yes' }] }], profiles: [{ id: 'p', label: 'P', roles: ['x'] }], people: [], agents: { default: [], named: [] } }).policy
  assert.deepEqual([rightsOf(p, ['p'], 'A', 'issue').see, rightsOf(p, ['p'], 'A', 'issue').edit], [[2, 0], [2, 0]], 'what is out of sight cannot be edited')
  assert.deepEqual(rightsOf(p, ['p'], 'A', 'other').edit, [2, 2])
})

await ok('an agent never has more than its person, and never approves', () => {
  const words = ['no', 'own', 'ask', 'mix', 'yes']
  for (const a of words) for (const b of words) {
    const of = (w) => { const g = { see: 'yes', edit: w, delete: w, approve: 'yes' }; return rightsOf(normalizePolicy({ on: true, roles: [{ id: 'r', label: 'R', grants: [{ db: 'A', object: 't', ...g }] }], profiles: [{ id: 'p', label: 'P', roles: ['r'] }] }).policy, ['p'], 'A', 't') }
    const r = agentRights(of(a), of(b))
    for (const k of ROLE_ACTIONS) for (const side of [0, 1]) assert.ok(r[k][side] <= of(a)[k][side] && r[k][side] <= of(b)[k][side])
    assert.equal(answerOf(r, 'approve', true), 'deny')
  }
})

// ── off ──────────────────────────────────────────────────────────────────────────────────────────────────────
await ok('off: nothing changes for anybody, whoever they are', async () => {
  const w = world(null)
  const id = w.row('issue', { title: 'A' })
  assert.equal(w.as(undefined).records({ object: 'issue' }).records.length, 1)
  assert.equal(w.as(NORA).write({ object: 'issue', op: 'delete', id }).ok, true)
  assert.equal((await w.T.records_create.execute({ object: 'lead', records: [{ title: 'L' }] })).created.length, 1)
  assert.equal(w.as(NORA).state().dbs[0].objects[0].rights, undefined)
  assert.equal(w.access.guardService(w.service).byId(w.id).db, w.db, 'the store’s own handle')
})

// ── people ───────────────────────────────────────────────────────────────────────────────────────────────────
await ok('the owner keeps everything; somebody not listed, or whom nobody can name, has nothing', () => {
  const w = world()
  w.row('issue', { title: 'A' })
  assert.ok(w.as(OWNER).state().dbs[0].objects.length > 5)
  assert.equal(w.as(OWNER).records({ object: 'issue' }).records.length, 1)
  for (const id of [undefined, ID('Stranger')]) {
    assert.deepEqual([w.as(id).state().dbs, w.as(id).state().archived], [[], []])
    for (const k of ['records', 'journal', 'products']) assert.equal(w.as(id)[k]({ object: 'issue', db: w.id }).ok, false, k)
    assert.equal(w.as(id).write({ object: 'issue', op: 'create', values: { title: 'x' } }).ok, false)
  }
  assert.equal(w.db.count('issue'), 1)
})

await ok('a table without a right is not there: not in the state, the records, the links, the journal', () => {
  const w = world()
  const customer = w.row('customer', { title: 'Acme' })
  const lead = w.row('lead', { title: 'Hidden lead', customer })
  w.row('issue', { title: 'Seen', customer })
  const nora = w.as(NORA)
  assert.deepEqual(nora.state().dbs[0].objects.map((o) => o.key).sort(), ['customer', 'issue'])
  assert.equal(nora.records({ object: 'lead' }).error, 'unknown_object')
  assert.deepEqual(nora.links({ object: 'customer', id: customer }).groups.map((g) => g.object), ['issue'])
  assert.equal(JSON.stringify(nora.journal({ limit: 100 })).includes('Hidden'), false)
  const { id } = w.db.journal({ object: 'lead', record: lead })[0]
  assert.equal(nora.undo({ id }).error, 'missing')
  assert.equal(JSON.stringify(nora.journal({ record: customer, linked: '1' })).includes('Hidden'), false)
})

await ok('« own »: made by them, made for them by an agent, or assigned to them; the counts, the links and the journal agree', () => {
  const w = world()
  const customer = w.row('customer', { title: 'Acme' })
  w.row('lead', { title: 'Of the owner', customer })
  const sam = w.as(SAM)
  const mine = sam.write({ object: 'lead', op: 'create', values: { title: 'Of Sam', customer } }).record.id
  const made = w.db.create('lead', { title: 'By an agent for Sam', customer }, 'agent', { via: 'chat', agent: { id: 'main' }, person: { id: SAM } }).record.id
  const old = w.db.create('lead', { title: 'Before signatures', customer }, 'person').record.id
  assert.deepEqual(w.titles(sam.records({ object: 'lead' })), ['By an agent for Sam', 'Of Sam'])
  assert.equal(sam.records({ object: 'lead' }).total, 2)
  assert.equal(sam.state().dbs[0].objects.find((o) => o.key === 'lead').count, 2)
  const [g] = sam.links({ object: 'customer', id: customer }).groups.filter((x) => x.object === 'lead')
  assert.deepEqual([g.count, g.records.map((r) => r.id).sort()], [2, [mine, made].sort()])
  const told = JSON.stringify(sam.journal({ limit: 100 }))
  assert.deepEqual([told.includes('Of Sam'), told.includes('Of the owner'), told.includes('Before')], [true, false, false])
  assert.equal(sam.write({ object: 'lead', op: 'update', id: old, values: { title: 'x' } }).error, 'missing', 'not even that it is there')
  assert.equal(sam.write({ object: 'lead', op: 'update', id: mine, values: { title: 'Mine' } }).ok, true)
  assert.equal(sam.write({ object: 'lead', op: 'delete', id: mine }).error, 'forbidden')
  // assigned: by id, or by the name an administrator gave them
  const nora = w.as(NORA)
  for (const agent of [NORA, 'nora ']) assert.equal(nora.write({ object: 'issue', op: 'update', id: w.row('issue', { title: 'A', agent }), values: { note: 'n' } }).ok, true)
  assert.equal(nora.write({ object: 'issue', op: 'update', id: w.row('issue', { title: 'A', agent: SAM }), values: { note: 'n' } }).error, 'waiting')
})

await ok('the pages of the journal are filled after what is left out', () => {
  const w = world()
  const first = w.row('issue', { title: 'Oldest' })
  w.db.together(() => { for (let i = 0; i < 1200; i++) w.db.create('lead', { title: 'L' + i }, 'person'); return { ok: true } })
  const r = w.as(NORA).journal({ limit: 40 })
  assert.deepEqual(r.entries.map((e) => e.record), [first])
})

await ok('a secret value is an administrator’s', () => {
  const w = world()
  const id = w.row('customer', { title: 'Acme', token: 's3cret' })
  assert.equal(w.as(OWNER).records({ object: 'customer' }).records[0].values.token, 's3cret')
  const sam = w.as(SAM)
  assert.equal(sam.records({ object: 'customer' }).records[0].values.token, null)
  assert.equal(JSON.stringify(sam.write({ object: 'customer', op: 'update', id, values: { title: 'Acme 2' } })).includes('s3cret'), false)
  assert.equal(sam.write({ object: 'customer', op: 'update', id, values: { token: 'mine' } }).error, 'forbidden')
  assert.equal(w.db.get('customer', id).values.token, 's3cret')
  assert.equal(sam.records({ object: 'customer', q: 's3cret' }).matched, 0)
})

await ok('the structure, the views, the modules and the app belong to an administrator', () => {
  const w = world()
  const lea = w.as(LEA)
  const before = w.db.fingerprint()
  assert.equal(lea.app({ db: w.id, op: 'archive' }).error, 'forbidden')
  assert.equal(lea.app({ db: w.id, object: 'issue', op: 'archive' }).error, 'forbidden')
  assert.equal(lea.module({ db: w.id, id: 'products', op: 'off' }).error, 'forbidden')
  assert.equal(lea.impact({ db: w.id }).error, 'forbidden')
  assert.equal(lea.view({ db: w.id, object: 'issue', op: 'save', view: { name: 'V', kind: 'table' } }).error, 'forbidden')
  assert.equal(w.db.fingerprint(), before)
  w.access.asPage({ id: LEA }, () => {
    const { db } = w.seen.byId(w.id)
    for (const name of ADMIN_CALLS) assert.equal(db[name]('issue', {}, 'x').code, 'forbidden', name)
    for (const [name, go] of [['create', () => w.seen.create({ name: 'x', by: 'y' })], ['archive', () => w.seen.archive(w.id, 'x')], ['remove', () => w.seen.remove(w.id)]]) assert.equal(go().code, 'forbidden', name)
    assert.equal(w.seen.raw(w.id).db.limited, true, 'no way round')
  })
})

await ok('every call of the store is either thought about for a limited person, or not there', () => {
  const w = world()
  const KEPT_OUT = ['file', 'backup', 'referenced', 'ruleAudit', 'hasRuleHistory', 'seal', 'verify', 'gc', 'ruleViews', 'onRule', 'samples', 'eraseSamples']
  const view = w.access.asPage({ id: LEA }, () => w.seen.byId(w.id).db)
  assert.deepEqual(Object.keys(w.db).filter((k) => !(k in view)).sort(), KEPT_OUT.sort())
})

// ── with an approval ─────────────────────────────────────────────────────────────────────────────────────────
await ok('« ask » from a person: nothing is written, whoever may approve answers, the change is theirs with the approver beside', () => {
  const w = world()
  const id = w.row('issue', { title: 'Invoice sent twice' })
  const nora = w.as(NORA)
  const r = nora.write({ object: 'issue', op: 'delete', id })
  assert.deepEqual([r.ok, r.error, r.waiting.changes], [false, 'waiting', 1])
  assert.equal(w.db.get('issue', id).deleted, null)
  const [item] = w.waiting()
  assert.deepEqual([item.title.en, item.title.fr, item.module.en, item.kind], ['Delete: Invoice sent twice', 'Supprimer : Invoice sent twice', 'Issues', 'rights'])
  assert.deepEqual([item.person, item.agent], ['Nora', null], 'who asks')
  assert.equal(nora.write({ object: 'issue', op: 'delete', id }).waiting.id, r.waiting.id, 'asked twice, waiting once')
  const list = (person) => w.held.source.list({ viewer: { person } }).items.length
  assert.deepEqual([list({ id: NORA }), list({ id: SAM }), list(undefined), list({ id: LEA }), list({ id: OWNER, owner: true })], [0, 0, 0, 1, 1])
  for (const by of [{ id: NORA }, { id: SAM }, undefined, { id: ID('Stranger') }]) for (const decision of ['allowed', 'denied']) assert.equal(w.held.source.decide({ id: item.id, decision, by }).error, 'forbidden')
  assert.equal(w.waiting().length, 1, 'still there for who may answer')
  assert.deepEqual(w.held.source.decide({ id: item.id, ...NOW, by: { id: LEA } }), { ok: true })
  assert.notEqual(w.db.get('issue', id).deleted, null)
  const op = w.db.journal({ record: id, newest: true, limit: 1 })[0]
  assert.deepEqual([op.by, op.sign.person.id, op.sign.approver.id, op.sign.approval], ['person', NORA, LEA, item.id])
})

await ok('refused, changed meanwhile, or their own record: each as it should be', () => {
  const w = world()
  const nora = w.as(NORA)
  const id = w.row('issue', { title: 'A' })
  nora.write({ object: 'issue', op: 'update', id, values: { title: 'B' } })
  assert.equal(w.held.source.decide({ id: w.waiting()[0].id, decision: 'denied', by: { id: LEA } }).ok, true)
  assert.equal(w.db.get('issue', id).values.title, 'A')
  nora.write({ object: 'issue', op: 'update', id, values: { title: 'B' } })
  w.db.update('issue', id, { title: 'C' }, 'person')
  assert.equal(w.held.source.decide({ id: w.waiting()[0].id, ...NOW, by: { id: LEA } }).error, 'changed')
  const mine = nora.write({ object: 'issue', op: 'create', values: { title: 'Mine' } }).record.id
  assert.equal(nora.write({ object: 'issue', op: 'update', id: mine, values: { title: 'Mine 2' } }).ok, true)
  // taking a change back is a change: the same rights
  const op = w.db.journal({ record: id, newest: true, limit: 1 })[0]
  assert.equal(nora.undo({ id: op.id }).error, 'waiting')
  assert.equal(w.as(SAM).undo({ id: op.id }).error, 'missing')
})

await ok('a gesture that writes in several tables waits whole, and a part of it that is refused refuses it all', () => {
  const w = world()
  const sam = w.as(SAM)
  const r = sam.write({ object: 'product', op: 'create', values: { title: 'Mug', price: 20, stock: 5 } })
  assert.equal(r.error, 'waiting')
  assert.deepEqual([w.db.count('product'), w.db.count('product_variant'), w.db.count('stock_move')], [0, 0, 0])
  assert.equal(w.held.source.decide({ id: w.waiting()[0].id, ...NOW, by: { id: OWNER, owner: true } }).ok, true)
  assert.deepEqual([w.db.count('product'), w.db.count('product_variant'), w.db.count('stock_move')], [1, 1, 1])
  const product = w.db.list('product')[0].id
  assert.equal(sam.write({ object: 'product', op: 'update', id: product, values: { price: 30 } }).ok, true)
  assert.equal(sam.stock({ op: 'count', product, quantity: 9 }).error, 'waiting')
  assert.equal(w.db.list('product')[0].values.stock, 5)
  assert.equal(w.held.source.decide({ id: w.waiting()[0].id, ...NOW, by: { id: LEA } }).ok, true)
  assert.equal(w.db.list('product')[0].values.stock, 9)
  assert.equal(w.as(NORA).stock({ op: 'count', product, quantity: 1 }).ok, false)
  assert.equal(sam.write({ object: 'product', op: 'delete', id: product }).error, 'forbidden')
  assert.deepEqual(w.db.verify().problems, [])
})

// ── agents ───────────────────────────────────────────────────────────────────────────────────────────────────
const alone = (id) => ({ ...policyFor(id), people: [] })
await ok('an agent, with its owner alone here: its profile is its limit, building still goes through the owner’s card', async () => {
  const w = world(alone)
  const issue = w.row('issue', { title: 'A' })
  w.row('lead', { title: 'Hidden' })
  assert.deepEqual((await w.T.db_list.execute({})).dbs[0].objects.map((o) => o.key).sort(), ['customer', 'issue'])
  assert.equal((await w.T.records_list.execute({ object: 'lead' })).error, 'unknown_object')
  assert.equal((await w.T.records_update.execute({ object: 'issue', updates: [{ id: issue, values: { title: 'B' } }] })).updated.length, 1)
  const c = await w.T.records_create.execute({ object: 'customer', records: [{ title: 'Acme' }, { title: 'Beta' }], reason: 'New' })
  assert.deepEqual([c.created.length, c.waiting.changes, w.db.count('customer')], [0, 2, 0])
  const d = await w.T.records_delete.execute({ object: 'issue', ids: [issue] })
  assert.deepEqual([d.done, d.waiting.changes], [0, 1])
  assert.equal(w.held.source.decide({ id: d.waiting.id, ...NOW, by: { id: OWNER, owner: true } }).ok, true)
  assert.notEqual(w.db.get('issue', issue).deleted, null)
  assert.equal((await w.T.object_define.execute({ key: 'thing', label: 'Things', title: 'title', fields: [text('title', 'T')] })).ok, true)
  assert.equal((await w.T.records_create.execute({ object: 'thing', records: [{ title: 'x' }] })).ok, false, 'a new table is not in its profile')
})

await ok('an agent that somebody else could be using has what everybody has, and builds nothing', async () => {
  const w = world((id) => ({ ...policyFor(id), people: [{ id: NORA, profiles: ['support-team'] }] }))
  const id = w.row('issue', { title: 'A' })
  assert.equal((await w.T.records_create.execute({ object: 'customer', records: [{ title: 'Acme' }] })).failed[0].error, 'forbidden')
  const r = await w.T.records_update.execute({ object: 'issue', updates: [{ id, values: { title: 'B' } }] })
  assert.deepEqual([r.updated.length, r.waiting.changes], [0, 1], 'Nora would have to ask')
  for (const [name, args] of [['db_create', { name: 'x' }], ['object_define', { key: 'k', label: 'K', fields: [] }], ['db_archive', {}], ['view_save', { object: 'issue', view: {} }]]) assert.equal((await w.T[name].execute(args)).error, 'forbidden', name)
  const both = world()
  assert.deepEqual((await both.T.db_list.execute({})).dbs[0].objects.map((o) => o.key), ['customer'], 'the only table Nora, Sam, Léa and the agent all see')
  const admin = world((db) => ({ ...policyFor(db), people: [{ id: LEA, profiles: ['administrator'] }] }))
  assert.equal((await admin.T.records_create.execute({ object: 'issue', records: [{ title: 'x' }] })).created.length, 1, 'another administrator limits nobody')
})

await ok('an agent’s stock and its test runs go through the same door; the products’ own rules still hold', async () => {
  const w = world((db) => ({ ...alone(db), agents: { default: ['ai'], named: [{ id: 'clerk', profiles: ['shop-team'] }] } }))
  const clerk = { agent: { id: 'clerk' } }
  const p = w.api.write({ db: w.id, object: 'product', op: 'create', values: { title: 'Mug', price: 20, status: 'live', stock: 5 } }).record.id
  assert.equal((await w.T.stock_count.execute({ lines: [{ product: p, quantity: 4 }] })).ok, false, 'Kaby has no right on the products')
  assert.equal((await w.T.stock_count.execute({ lines: [{ product: p, quantity: 4 }] }, clerk)).waiting.changes, 1)
  assert.equal(w.db.get('product', p).values.stock, 5)
  const r = await w.T.records_update.execute({ object: 'product', updates: [{ id: p, values: { price: 5 } }] }, clerk)
  assert.equal(r.waiting.changes, 1)
  assert.equal(w.waiting().at(-1).kind, 'price', 'allowed by its rights, held by the rule')
  assert.equal((await w.T.alm_run_start.execute({ title: 'R', version: p })).ok, false)
})

// ── the rights themselves ────────────────────────────────────────────────────────────────────────────────────
await ok('the rights are read and written by an administrator, over what they read', () => {
  const w = world()
  const view = (id) => w.access.view({ id })
  assert.deepEqual([view(NORA).on, view(NORA).me.name, view(NORA).me.administrator, view(NORA).me.owner, view(NORA).policy], [true, 'Nora', false, false, undefined])
  const { policy, revision } = view(OWNER)
  assert.equal(policy.people.length, 3)
  for (const id of [undefined, NORA, LEA]) assert.equal(w.access.save({ id }, { policy, revision }).error, 'forbidden')
  assert.equal(w.access.save({ id: OWNER }, { policy, revision: 'none' }).error, 'changed')
  assert.equal(w.access.save({ id: OWNER }, { policy: { ...policy, agents: { default: [], named: [] } }, revision }).error, 'invalid', 'the agents need a profile')
  const next = structuredClone(policy)
  next.people.find((p) => p.id === LEA).profiles = ['administrator']
  assert.equal(w.access.save({ id: OWNER }, { policy: next, revision }).ok, true)
  assert.equal(w.as(LEA).state().dbs[0].objects.length, w.as(OWNER).state().dbs[0].objects.length)
  if (process.platform !== 'win32') assert.equal(statSync(w.file).mode & 0o777, 0o600)
  const fresh = world(null)
  assert.deepEqual([fresh.access.view({ id: NORA }).policy, fresh.access.view({ id: OWNER }).revision], [undefined, 'none'])
  assert.equal(fresh.access.save({ id: NORA }, { policy: policyFor(fresh.id), revision: 'none' }).error, 'forbidden', 'only the owner turns them on')
})

await ok('a damaged file opens nothing, and never locks the owner out', async () => {
  const w = world()
  w.row('issue', { title: 'A' })
  for (const text of ['{', '[]', '{"version":2}', JSON.stringify({ ...JSON.parse(readFileSync(w.file, 'utf8')), roles: 'x' })]) {
    writeFileSync(w.file, text)
    assert.equal(w.as(NORA).records({ object: 'issue' }).ok, false)
    assert.equal((await w.T.records_list.execute({ object: 'issue' })).error === undefined, false)
    assert.equal(w.as(OWNER).records({ object: 'issue' }).records.length, 1)
    assert.equal(w.access.view({ id: OWNER }).broken, true)
  }
  const { revision } = w.access.view({ id: OWNER })
  assert.equal(w.access.save({ id: OWNER }, { policy: policyFor(w.id), revision }).ok, true, 'put right by the owner')
  assert.equal(w.as(NORA).records({ object: 'issue' }).records.length, 1)
})

await ok('two requests at once keep their own rights', async () => {
  const w = world()
  w.row('lead', { title: 'L' })
  const slow = (id) => w.access.asPage({ id }, async () => { const out = []; for (let i = 0; i < 20; i++) { await new Promise((r) => setImmediate(r)); out.push(w.api.records({ db: w.id, object: 'lead' }).ok) } return out })
  const [a, b] = await Promise.all([slow(OWNER), slow(NORA)])
  assert.deepEqual([a.every((x) => x), b.some((x) => x)], [true, false])
})

await ok('the routes that are an administrator’s, and those that are not', () => {
  for (const p of ['app', 'module', 'publish', 'live', 'live-secret', 'contract', 'esign/send', 'esign/list']) assert.equal(isReserved('/kybernos-db/' + p), true, p)
  for (const p of ['state', 'records', 'write', 'upload', 'file', 'view', 'rights', 'stream', 'esign/owner.mjs', 'core']) assert.equal(isReserved('/kybernos-db/' + p), false, p)
})

// ── the bundle as DSH mounts it, over signed requests ────────────────────────────────────────────────────────
const sessionHome = join(root, 'session')
installSession(sessionHome)
process.env.DSH_HOME = sessionHome
const named = (id, at = Date.now()) => `v1.${id}.${at}.${createHmac('sha256', SESSION_SECRET).update(`kybernos-person\n${id}\n${at}`).digest('base64url')}`

await ok('who is at the page: the owner on this computer, whoever the gate names elsewhere, and nobody it does not', () => {
  assert.deepEqual(sessionSource.secret(), SESSION_SECRET)
  const account = () => ({ id: OWNER, name: 'Miled' })
  const seat = (headers, a = account) => pageSeat({ headers }, a)
  assert.deepEqual(seat({ host: AUTHORITY }), { owner: true, person: account() })
  assert.deepEqual(seat({ host: AUTHORITY }, () => undefined), { owner: true }, 'signed out of the account, it is still their computer')
  assert.deepEqual(seat({ host: 'desk.example.com', [PERSON_HEADER]: named(NORA) }), { owner: false, person: { id: NORA } })
  assert.deepEqual(seat({ host: 'desk.example.com', [PERSON_HEADER]: named(OWNER) }).owner, true)
  assert.equal(seat({ host: 'desk.example.com' }), null)
  assert.equal(seat({ host: AUTHORITY, [PERSON_HEADER]: 'v1.' + OWNER + '.1.x' }), null, 'a header that does not hold is nobody, even on this address')
  assert.equal(pageSeat(undefined), null)
})

await ok('through apply(): the routes and the tools all carry the rights, a public route stays public', async () => {
  const home = join(root, 'full')
  const routes = new Map()
  const T = new Map()
  const handlers = new Map()
  const services = { tools: { register: (t) => { T.set(t.name, t); return () => {} } }, webServer: { register: (r) => { routes.set(r.path, r); return () => {} } } }
  const effects = []
  const sections = []
  const agentCtx = { inject: (names, fn) => { fn({ systemPrompt: { section: (s) => sections.push(s) } }); return { dispose () {} } } }
  services.agents = { list: () => [{ ctx: agentCtx }] }
  const account = () => ({ id: OWNER, name: 'Miled' })
  const log = console.log
  console.log = () => {}
  try { apply({ get: (s) => services[s], inject: () => ({ dispose () {} }), on: (e, fn) => { handlers.set(e, fn); return () => {} }, effect: (fn) => effects.push(fn) }, { home, migrate: false, accessPorts: { account } }) } finally { console.log = log }
  const call = async (id, name, input, method = 'GET') => {
    const headers = { host: AUTHORITY, ...browserHeaders(), 'content-type': 'application/json', ...(id === OWNER ? {} : { [PERSON_HEADER]: named(id) }) }
    const url = '/kybernos-db/' + name + (method === 'GET' && input ? '?' + new URLSearchParams(input) : '')
    const listeners = {}
    const req = { method, url, headers, socket: { localPort: 3080 }, on: (e, fn) => { listeners[e] = fn; return req } }
    let status
    let text = ''
    const done = new Promise((resolve) => {
      const res = { writeHead: (s) => { status = s }, setHeader () {}, end: (t) => { text = t ?? ''; resolve() }, once () {}, off () {} }
      Promise.resolve(routes.get('/kybernos-db/' + name).handler(req, res)).then(resolve)
    })
    if (method === 'POST') { await null; listeners.data?.(Buffer.from(JSON.stringify(input))); listeners.end?.() }
    await done
    return { status, ...(text === '' ? {} : JSON.parse(text)) }
  }
  const { db: { id: db } } = await T.get('db_create').execute({ name: 'Desk' })
  for (const [key, label] of [['issue', 'Issues'], ['lead', 'Leads'], ['customer', 'Customers']]) assert.equal((await T.get('object_define').execute({ key, label, title: 'title', fields: [text('title', 'T')] })).ok, true)
  assert.equal((await call(NORA, 'state')).dbs[0].objects.length, 3, 'the rights are off')
  const off = await call(OWNER, 'rights')
  assert.deepEqual([off.on, off.revision], [false, 'none'])
  assert.equal((await call(NORA, 'rights-save', { policy: policyFor(db), revision: 'none' }, 'POST')).status, 403)
  assert.equal((await call(OWNER, 'rights-save', { policy: { ...policyFor(db), people: [{ id: NORA, profiles: ['support-team'] }] }, revision: 'none' }, 'POST')).on, true)
  assert.ok(statSync(join(dbsDir(home), '..', 'rights.json')).isFile())

  assert.deepEqual((await call(NORA, 'state')).dbs[0].objects.map((o) => o.key), ['issue', 'customer'])
  assert.equal((await call(OWNER, 'state')).dbs[0].objects.length, 3)
  const made = await call(NORA, 'write', { db, object: 'issue', op: 'create', values: { title: 'Mine' } }, 'POST')
  assert.equal(made.status, 200)
  const remove = { db, object: 'issue', op: 'delete', id: made.record.id }
  assert.equal((await call(NORA, 'write', remove, 'POST')).error, 'needs_person', 'no thread to ask in: refused, never lost')
  globalThis[Symbol.for('kybernos.approvals')].open = true
  const gone = await call(NORA, 'write', remove, 'POST')
  assert.deepEqual([gone.status, gone.error], [202, 'waiting'])
  assert.equal((await call(NORA, 'write', { db, object: 'lead', op: 'create', values: { title: 'x' } }, 'POST')).status, 404)
  for (const [name, method] of [['impact', 'GET'], ['live', 'GET'], ['esign/list', 'GET'], ['publish-check', 'GET'], ['app', 'POST'], ['module', 'POST']]) assert.equal((await call(NORA, name, { db }, method)).status, 403, name)
  assert.equal(routes.get('/kybernos-db/feed').auth, 'anonymous')
  const stranger = await call(ID('Stranger'), 'records', { db, object: 'issue' })
  assert.equal(stranger.status, 404)

  const source = globalThis[Symbol.for('kybernos.approvals')].sources.get('products')
  assert.equal(source.list().items.length, 1)
  assert.deepEqual(source.who({ headers: { host: AUTHORITY } }), { ...account(), owner: true })
  assert.deepEqual(source.who({ headers: { host: AUTHORITY, [PERSON_HEADER]: named(NORA) } }), { id: NORA })
  assert.equal(source.decide({ id: gone.waiting.id, decision: 'allowed', by: source.who({ headers: { host: AUTHORITY, [PERSON_HEADER]: named(NORA) } }) }).error, 'forbidden')
  assert.throws(() => source.rules.set({ price: null }, { id: NORA }))
  assert.equal(source.decide({ id: gone.waiting.id, decision: 'allowed', by: source.who({ headers: { host: AUTHORITY } }) }).ok, true)

  assert.deepEqual((await T.get('db_list').execute({})).dbs[0].objects.map((o) => o.key), ['issue', 'customer'])
  assert.equal((await T.get('live_link_list').execute({})).error, 'forbidden')
  assert.equal((await T.get('signature_status').execute({})).error, 'forbidden')
  assert.equal((await T.get('import_source').execute({ tool: 'HUBSPOT_LIST_CONTACTS', columns: { ID: 'id' } })).error, 'forbidden', 'the owner’s connected account is not read for somebody else')
  const prompt = sections[0].text()
  assert.deepEqual([prompt.includes('issue'), prompt.includes('lead')], [true, false], 'the prompt does not name what the agent may not see')
  const next = async () => 'next'
  assert.equal(await handlers.get('tools/pre-execute')({ name: 'object_define', arguments: { key: 'z', label: 'Z', fields: [] } }, next), 'next', 'no card for what will be refused')
  effects[0]()()
})

await ok('the other bundles: what they read follows who asks, and a call that names nobody sees nothing once somebody is limited', async () => {
  const w = world()
  w.row('lead', { title: 'L' }); w.row('issue', { title: 'A' })
  const off = publishSeam(w.service, () => w.api, w.access)
  const S = globalThis[Symbol.for('kybernos.db')]
  try {
    const keys = () => S.shape().flatMap((d) => d.objects.map((o) => o.key)).sort()
    assert.deepEqual(S.rights.as({ id: NORA }, keys), ['customer', 'issue'])
    assert.ok(S.rights.as({ id: OWNER }, keys).length > 5)
    assert.deepEqual([keys(), S.read.state().dbs, S.read.records({ db: w.id, object: 'issue' }).ok], [[], [], false])
    assert.equal(S.rights.as({ id: NORA }, () => S.read.records({ db: w.id, object: 'issue' })).records.length, 1)
    assert.deepEqual([S.rights.closed({ id: NORA }), S.rights.closed({}), S.rights.closed({ id: OWNER }), S.rights.shared()], [true, true, false, true])
    let ran = 0
    const crm = guardedCrmTool({ name: 'crm_list_contacts', execute: async () => { ran++; return { ok: true } } })
    assert.deepEqual([(await crm.execute({})).error, ran, crmClosedTo({ id: NORA }), crmClosedTo({ id: OWNER })], ['forbidden', 0, true, false])
    // nobody limited is listed any more: the host's own reads and the tools of the CRM are back
    const { policy, revision } = w.access.view({ id: OWNER })
    assert.equal(w.access.save({ id: OWNER }, { policy: { ...policy, people: [] }, revision }).ok, true)
    assert.ok(keys().length > 5)
    assert.deepEqual([S.rights.shared(), (await crm.execute({})).ok, S.rights.closed({ id: NORA })], [false, true, true])
  } finally { off() }
  assert.equal(crmClosedTo({ id: NORA }), false, 'without this bundle the CRM is as it was')
})
await ok('a role and a profile keep the words that describe them', () => {
  const p = policyFor('A'); p.roles[0].description = ' Answers customers '; p.profiles[0].description = ''
  const r = normalizePolicy(p)
  assert.deepEqual([r.policy.roles[0].description, 'description' in r.policy.profiles[0]], ['Answers customers', false])
  p.roles[0].description = 'x'.repeat(161)
  assert.equal(normalizePolicy(p).errors[0].path, 'roles.0.description')
})

await ok('every change of the rights is kept: who, when, and what, for an administrator alone', () => {
  const w = world(null)
  const save = (policy) => { const { revision } = w.access.view({ id: OWNER }); const r = w.access.save({ id: OWNER }, { policy, revision }); assert.equal(r.ok, true, JSON.stringify(r)); return r }
  const first = policyFor(w.id, { on: false })
  save(first)
  assert.equal(w.access.history({ id: OWNER }, {}).entries.length, 1)
  const next = structuredClone(first)
  next.on = true
  next.roles[0].grants[1].edit = 'ask'
  next.people[0].profiles = ['sales-team']
  next.people.pop()
  next.agents.named.push({ id: 'Writer', profiles: ['ai'] })
  save(next)
  save(next)
  const { entries, next: more } = w.access.history({ id: OWNER }, {})
  assert.deepEqual([entries.length, more], [2, null], 'a save that changes nothing leaves no line')
  assert.deepEqual([entries[0].who.owner, entries[0].who.id, Math.abs(Date.now() - entries[0].at) < 5000], [true, OWNER, true])
  assert.deepEqual(entries[0].changes, [
    { what: 'rights', op: 'on' },
    { what: 'role', id: 'support', name: 'Support', op: 'changed', fields: [{ field: 'grant', db: w.id, object: 'customer', right: 'edit', was: 'no', now: 'ask' }] },
    { what: 'person', id: NORA, name: 'Nora', op: 'changed', fields: [{ field: 'profiles', was: ['support-team'], now: ['sales-team'] }] },
    { what: 'person', id: LEA, name: 'Léa', op: 'removed', fields: [{ field: 'profiles', was: ['manager'], now: [] }] },
    { what: 'agent', id: 'Writer', name: 'Writer', op: 'added', fields: [{ field: 'profiles', was: [], now: ['ai'] }] },
  ])
  assert.deepEqual([w.access.history({ id: NORA }, {}).error, w.access.history({}, {}).error], ['forbidden', 'forbidden'])
  const one = w.access.history({ id: OWNER }, { limit: '1' })
  assert.deepEqual([one.entries.length, w.access.history({ id: OWNER }, { limit: '1', before: one.next }).entries[0].changes.length > 1], [1, true])
})
await ok('Knowledge: a shipped module anybody asks for by name, and its articles follow the rights', () => {
  const w = world(null)
  const paths = pathsOf(w.service.dir)
  const put = () => installShipped(w.service, { id: 'knowledge', lang: 'fr', snapshots: paths.snapshots })
  assert.deepEqual([put().installed, put().installed, installShipped(w.service, { id: 'nope' }).code], [['knowledge'], [], 'unknown_module'])
  const article = (title, status, audience, body) => assert.equal(w.db.create('knowledge_article', { title, status, audience, body }, 'person').ok, true)
  article('Refund a customer', 'published', 'team', '# Refund\n\nWithin 30 days. Above 50 euros ask a manager.')
  article('Opening hours', 'published', 'customers', 'Open from nine to six.')
  article('Refund policy to come', 'draft', 'team', 'Refund: not decided.')
  const off = publishSeam(w.service, () => w.api, w.access)
  try {
    const [search, list] = buildKnowledgeTools({ search: createKnowledgeStore({ dir: join(root, 'k' + (n++)) }).search, listCollections: () => [], listDocuments: () => ({ ok: false }) })
    return (async () => {
      const found = async (args) => (await search.execute(args, {})).results.map((r) => r.title)
      assert.deepEqual([await found({ query: 'refund' }), await found({ query: 'refund', frontDeskOnly: true }), await found({ query: 'open nine', frontDeskOnly: true })], [['Refund a customer'], [], ['Opening hours']], 'a draft is never found, nor what is for the team when a customer asks')
      assert.match(search.render({}, await search.execute({ query: 'manager' }, {})), /\[Articles\] Refund a customer/)
      assert.deepEqual([(await list.execute({}, {})).articleCount, (await list.execute({ collection: 'articles' }, {})).articles.length], [2, 2])
      assert.match(renderBrief(() => [], () => publishedArticles().length), /2 published articles/)
      // the profile of the agents does not name the table: it finds nothing there
      assert.equal(w.access.save({ id: OWNER }, { policy: policyFor(w.id), revision: 'none' }).ok, true)
      assert.deepEqual([await found({ query: 'refund' }), publishedArticles().length], [[], 0])
    })().finally(off)
  } catch (e) { off(); throw e }
})

rmSync(root, { recursive: true, force: true })
console.log('\n' + count + ' checks passed')
