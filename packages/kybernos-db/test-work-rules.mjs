// kybernos-db: the business rules of Sales, Real estate, ALM, Knowledge, Creative Studio, People, Appointments, Website, Forms, Blog, Shop, Projects, Time, Leave, Payroll and the modules of the office on real SQLite: what a sentence becomes, and each effect on real records.
//
//   node packages/kybernos-db/test-work-rules.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeService } from './agent/service.mjs'
import { tools } from './agent/tools.mjs'
import { APP_SUBJECTS, SUBJECTS, checkSpec, missingOf, readRule, sayRule } from './core/business-rules.mjs'
import { rulePrompt } from './core/rule-model.mjs'
import { WORK } from './core/rule-subjects.mjs'
import { moneyTools } from './agent/finance-tools.mjs'
import { supplyTools } from './agent/supply-tools.mjs'
import { makeHeld } from './held.mjs'
import { almManifest } from './modules/alm.mjs'
import { ensureBusiness, installModule } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { makeRules } from './modules/rules.mjs'
import { installShipped } from './modules/shipped.mjs'
import { validateModule } from './modules/spec.mjs'
import { createRow, updateRow } from './modules/appointments.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-work-rules-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const NORA = { name: 'Nora' }
const DAY = 86400000
const APPS = ['sales', 'properties', 'alm', 'knowledge', 'creative', 'people', 'appointments', 'website', 'blog', 'forms', 'shop', 'inventory', 'purchases', 'manufacturing', 'quality', 'maintenance', 'pos', 'invoicing', 'expenses', 'bank', 'books', 'project-work', 'time', 'leave', 'payroll', 'contracts', 'recruiting', 'discussions', 'calls', 'resources', 'fleet', 'events', 'courses']
/** Every module whose tables these apps have rules on: the projects and their tasks are modules of their own. */
const MODULES = [...APPS, 'supply', 'finance', 'projects', 'project-tasks']
let n = 0
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const later = () => new Promise((r) => setTimeout(r, 12))

function world (t, { lang = 'en', apps = APPS, before = () => {}, ask = null } = {}) {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  t.after(() => {
    try { service.close() } finally { rmSync(home, { recursive: true, force: true }) }
  })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang })
  for (const id of apps) good(installShipped(service, { id, lang, snapshots: paths.snapshots }))
  before(b.db, paths.snapshots(b.id))
  const clock = { shift: 0 }
  const now = () => Date.now() + clock.shift
  const planned = []
  const rules = makeRules({ service, paths, ask, file: join(home, 'rules.json'), crm: () => ({ deals: () => [], plan: (x) => { planned.push(x); return { ok: true } } }), now })
  const held = makeHeld({ service, file: join(home, 'approvals.json'), now, seam: () => ({ open: true }), rules, heard: rules.waiting })
  const act = (app, op, more = {}) => rules.act({ op, app, lang, ...more }, NORA)
  good(rules.ensure()); rules.tick()
  const signer = () => ({ via: 'chat', agent: { id: 'main' }, person: NORA, chat: 'ses-1', batch: 'b' + (n++) })
  const K = Object.fromEntries(tools(service, { signer, hold: held.call, importsDir: home }).map((t) => [t.name, t]))
  return { K, db: b.db, id: b.id, rules, held, act, clock, planned,
    add: (object, values) => createRow(b.db, object, values, 'person'),
    set: (object, id, values) => updateRow(b.db, object, id, values, 'person'),
    write (app, text) { const { card } = good(act(app, 'read', { text })); assert.deepEqual(card.missing, [], text); return good(act(app, 'create', { card, active: true })).rule },
    runs: (app) => act(app, 'list').runs }
}

test('every subject is a table of its app, with its fields, and the module that keeps the rules knows it', () => {
  const tables = Object.fromEntries(MODULES.flatMap((id) => JSON.parse(readFileSync(new URL('./modules/' + id + '.json', import.meta.url), 'utf8')).objects).map((o) => [o.key, o.fields.map((f) => f.key)]))
  for (const [on, S] of Object.entries(WORK)) {
    assert.ok(APP_SUBJECTS[S.app].includes(on) && tables[on], on)
    for (const f of [...S.n, ...S.f.filter((y) => y.to).map((y) => y.to[0]), ...(S.due ? [S.due] : []), ...(S.open ? [S.open[0]] : [])]) assert.ok(tables[on].includes(f), on + '.' + f)
  }
  for (const o of almManifest('rules').objects) assert.deepEqual(o.fields.find((f) => f.key === 'subject').options.map((x) => x.key).sort(), Object.keys(SUBJECTS).sort(), o.key)
})

test('the examples the pages propose are read whole, in both languages, and mean the same thing', () => {
  const src = readFileSync(new URL('./screens/rules.js', import.meta.url), 'utf8')
  const at = src.indexOf('const REX = {')
  const REX = new Function('const rkt = (fr, en) => [fr, en]; ' + src.slice(at, src.indexOf('\n};', at) + 3) + ' return REX')()
  const words = { fr: {}, en: {} }
  for (const id of MODULES) for (const o of JSON.parse(readFileSync(new URL('./modules/' + id + '.json', import.meta.url), 'utf8')).objects) if (SUBJECTS[o.key]) for (const l of ['fr', 'en']) words[l][o.key] = Object.fromEntries(SUBJECTS[o.key].n.map((k) => [k, (o.fields.find((f) => f.key === k)?.options ?? []).map((x) => ({ key: x.key, label: x.label[l] }))]))
  for (const app of APPS) {
    assert.equal(REX[app].length, 3, app)
    for (const [pair] of REX[app]) {
      const [fr, en] = ['fr', 'en'].map((l, i) => { const r = readRule(pair[i], { app, words: words[l] }); assert.deepEqual([r.unread, missingOf(r), r.guessed], [[], [], false], pair[i]); const s = checkSpec(r.spec); assert.ok(sayRule(s, l).length > 20); return { ...s, act: '', conds: s.conds.map(({ l: _, ...c }) => c).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1) } })
      assert.deepEqual(fr, en, pair[0])
    }
    assert.ok(!rulePrompt('x', { app }).includes('islate'))
  }
  // what is refused is part of the case, and what is not known is said
  const read = (app, text) => readRule(text, { app, words: words.en })
  assert.deepEqual(read('sales', 'Block shipping an order if it has no address').spec.conds.map((c) => c.f).sort(), ['noaddress', 'ship'])
  assert.deepEqual(read('alm', 'Block deleting a bug if its severity is P1').unread, ['deleting'])
  assert.deepEqual(read('alm', 'If a P9 bug is created, tell me').unread, ['p9'])
  // a gesture is a moment: it never waits for days
  assert.equal(checkSpec({ on: 'knowledge_article', eff: 'act', act: 'x', conds: [{ f: 'publish' }, { k: 'stale', op: '>', v: 3 }] }), null)
  assert.equal(checkSpec({ on: 'orders', eff: 'act', act: 'x', conds: [{ f: 'islate' }] }), null)
})

test('a rule that blocks stops the write, and lets the rest pass', (t) => {
  const w = world(t)
  w.write('sales', 'Block shipping an order without an address')
  const order = good(w.add('orders', { title: 'O-1', stage: 'paid' })).record.id
  const no = w.set('orders', order, { stage: 'shipped' })
  assert.deepEqual([no.ok, no.code], [false, 'rule'])
  assert.equal(w.db.get('orders', order).values.stage, 'paid')
  good(w.set('orders', order, { address: '1 High St' })); good(w.set('orders', order, { stage: 'shipped' }))
  assert.equal(w.runs('sales')[0].outcome, 'blocked')

  w.write('properties', 'Block a property put on sale without a photo')
  assert.equal(w.add('property', { title: 'Loft', status: 'for-sale' }).code, 'rule')
  good(w.add('property', { title: 'Loft', status: 'mandate-draft' }))

  w.write('alm', 'Block a failed test without evidence')
  assert.equal(w.add('test_result', { title: 'Pay', verdict: 'failed' }).code, 'rule')
  good(w.add('test_result', { title: 'Pay', verdict: 'failed', evidence: 'screen' })); good(w.add('test_result', { title: 'Pay', verdict: 'passed' }))

  w.write('knowledge', 'Block an article that is published without text')
  const page = good(w.add('knowledge_article', { title: 'Start', status: 'draft' })).record.id
  assert.equal(w.set('knowledge_article', page, { status: 'published' }).code, 'rule')
  good(w.set('knowledge_article', page, { status: 'published', body: 'Hello' }))

  w.write('people', 'Refuse a time off of more than 5 days')
  const who = good(w.add('staff', { title: 'Sarah' })).record.id
  assert.equal(w.add('time_off', { title: 'Holiday', staff: who, date: '2027-02-01', until: '2027-02-07' }).code, 'rule')
  good(w.add('time_off', { title: 'Holiday', staff: who, date: '2027-02-01', until: '2027-02-05', status: 'ok' }))

  w.write('appointments', 'Block an appointment over 90 € without an employee')
  const visit = { title: 'Lea', date: '2027-02-10', time: '10:00', price: 95 }
  assert.equal(w.add('appointment', visit).code, 'rule')
  good(w.add('appointment', { ...visit, price: 90 })); good(w.add('appointment', { ...visit, staff: who }))

  w.write('creative', 'Block a creation that is published with rights to check')
  const asset = good(w.add('creative_asset', { title: 'Song', rights: 'to_check' })).record.id
  const film = good(w.add('creation', { title: 'Film', status: 'approved', assets: [asset] })).record.id
  assert.equal(w.set('creation', film, { status: 'published' }).code, 'rule')
  good(w.set('creative_asset', asset, { rights: 'owned' })); good(w.set('creation', film, { status: 'published' }))
})

test('a rule on the team counts who is already off, and hours are confirmed with their project', (ctx) => {
  const w = world(ctx)
  w.write('leave', 'Block a time off if 2 employees are already off that day')
  const [a, b, c] = ['Ana', 'Ben', 'Cleo'].map((title) => good(w.add('staff', { title, hours: 'mon 09:00-17:00\ntue 09:00-17:00' })).record.id)
  const off = (staff, date, until, status = 'ok') => w.add('time_off', { title: 'Holiday', staff, date, until, status, period: 'day' })
  good(off(a, '2027-03-01', '2027-03-02')); good(off(b, '2027-03-02', '2027-03-03'))
  assert.equal(off(c, '2027-03-01', '2027-03-05').code, 'rule', 'Tuesday already has two')
  good(off(c, '2027-03-03', '2027-03-05')) // Wednesday has one
  w.write('time', 'Block hours that are confirmed without a project')
  const t = good(w.add('time_entry', { title: 'Quote', staff: a, date: '2027-01-04', hours: 2 })).record.id
  assert.equal(w.set('time_entry', t, { status: 'sent' }).code, 'rule')
  const p = good(w.add('project', { title: 'Kitchen', budget: 100, spent: 95 })).record.id
  good(w.set('time_entry', t, { project: p, status: 'sent' }))
})

test('registration consent before the action survives short and long replies without another model call', async (t) => {
  let calls = 0
  const w = world(t, { apps: ['sales', 'events'], ask: async () => { calls++; return null } })
  const plain = good(w.act('events', 'read', { text: 'When a registration is cancelled' })).card
  assert.equal(plain.spec.eff, '')
  const card = { ...plain, phrase: 'When a registration is cancelled only with marketing consent', unread: [] }
  const tell = (text, card) => w.rules.tell({ app: 'events', op: 'read', lang: 'en', text, card }, NORA)
  for (const text of ['call the customer', 'For that cancelled registration, call the customer tomorrow morning']) {
    const r = good(await tell(text, card))
    assert.equal(r.did, 'held')
    assert.equal(r.card.phrase, card.phrase)
    assert.ok(r.card.missing.includes('words'))
    assert.equal(w.act('events', 'create', { card: r.card, active: true }).error, 'incomplete')
  }
  assert.equal(w.act('events', 'tweak', { card, change: { part: 'eff', value: 'act' } }).error, 'invalid')
  assert.equal((await tell('call the customer', {})).error, 'invalid')
  assert.equal(good(await tell('call the customer', plain)).did, 'effect')
  assert.equal(calls, 0)
  w.write('events', 'When a registration is cancelled, call the customer')
})

test('unsupported registration consent conditions cannot become unconditional CRM tasks', (t) => {
  const w = world(t, { apps: ['sales', 'events'] })
  for (const text of [
    'When a registration is created, send a message to the customer only with marketing consent',
    'Quand une inscription est créée, envoyer un message au client uniquement avec son consentement marketing',
    'When a registration is created, call the customer only with explicit consent',
    'Quand une inscription est créée, appeler le client seulement avec son consentement'
  ]) {
    const { card } = good(w.act('events', 'read', { text }))
    assert.ok(card.missing.includes('words'), text)
    const stripped = { ...card, unread: [], missing: [] }
    assert.equal(w.act('events', 'create', { card: stripped, active: true }).error, 'incomplete')
    assert.equal(w.act('events', 'tweak', { card, change: { part: 'words' } }).ok, false)
    const shortened = { ...stripped, spec: { ...card.spec, act: 'call the customer' } }
    assert.equal(w.act('events', 'create', { card: shortened, active: true }).error, 'incomplete')
    for (const follow of ['When a registration is cancelled', 'En liste d’attente']) {
      const { card: next } = good(w.act('events', 'read', { card: shortened, text: follow }))
      assert.equal(next.phrase, shortened.phrase)
      assert.ok(next.missing.includes('words'))
      assert.equal(w.act('events', 'create', { card: next, active: true }).error, 'incomplete')
    }
    const { id } = good(w.act('events', 'create', { card: shortened, active: false })).rule
    for (const change of [{ part: 'who', value: 'agents' }, { part: 'act', value: 'call the customer tomorrow' }]) {
      assert.equal(w.act('events', 'tweak', { card: shortened, change }).error, 'invalid')
      assert.equal(w.act('events', 'edit', { id, change }).error, 'invalid')
      assert.equal(w.act('events', 'activate', { id }).error, 'incomplete')
    }
    good(w.act('events', 'edit', { id, text: 'When a registration is created, call the customer to request consent' }))
    assert.equal(good(w.act('events', 'activate', { id })).rule.status, 'active')
    const draft = good(w.act('events', 'create', { card, active: false })).rule
    assert.equal(w.act('events', 'activate', { id: draft.id }).error, 'incomplete')
  }
  w.write('events', 'When a registration is created, call the customer to request consent')
})

test('registration consent edits remain pending when the model repeats the stored action', (t) => {
  const w = world(t, { apps: ['sales', 'events'] })
  for (const status of ['active', 'paused']) {
    const text = 'When a registration is created, call the customer'
    const { id } = w.write('events', text)
    if (status === 'paused') good(w.act('events', 'pause', { id }))
    const row = () => w.db.get('business_rule', id).values
    const original = row().phrase
    const edit = phrase => good(w.rules.act({ app: 'events', lang: 'en', op: 'edit', id, text: phrase }, NORA, { phrase, spec: JSON.parse(row().spec), unread: [] }))
    const qualified = text + ' only with marketing consent'
    edit(qualified)
    assert.equal(JSON.parse(row().pending)?.phrase, qualified)
    assert.equal(w.act('events', 'activate', { id }).error, 'incomplete')
    assert.deepEqual([row().status, row().phrase], [status, original])
    edit(original)
    assert.ok(!row().pending)
    good(w.db.update('business_rule', id, { phrase: qualified }, 'person'))
    edit(original)
    assert.equal(JSON.parse(row().pending)?.phrase, original)
    assert.equal(row().phrase, qualified)
    good(w.act('events', 'activate', { id }))
    assert.deepEqual([row().status, row().phrase], ['active', original])
  }
})

test('legacy registration consent in the original phrase prevents execution without mutating the rule', async (t) => {
  const w = world(t, { apps: ['sales', 'events'] })
  const event = good(w.add('event', { title: 'Workshop', date: '2030-01-01', status: 'open' })).record.id
  const contact = good(w.add('contact', { name: 'Participant', kind: 'person' })).record.id
  const text = 'When a registration is created, send a message to the customer'
  const { id } = w.write('events', text)
  const phrase = text + ' only with marketing consent'
  good(w.db.update('business_rule', id, { phrase }, 'person'))
  w.write('events', 'When a registration is created, call the customer')
  await later()
  good(w.add('attendee', { title: 'Example', contact, event, status: 'ok', email: 'example@example.invalid' }))
  w.rules.tick()
  assert.deepEqual(w.planned.map(p => p.kind), ['call'])
  assert.equal(w.rules.tick(), 0)
  assert.equal(w.db.businessRules().find(r => r.id === id).phrase, phrase)
})

for (const [kind, action] of [['message', 'send a message to the customer'], ['call', 'call the customer']]) {
  test(`event cancellation skips welcome ${kind} but retains explicit cancellation tasks`, async (t) => {
    const w = world(t, { apps: ['sales', 'events'] })
    const event = good(w.add('event', { title: 'Workshop', date: '2030-01-01', status: 'open' })).record.id
    const contact = good(w.add('contact', { name: 'Participant', kind: 'person' })).record.id
    w.write('events', `When a registration is created, ${action}`)
    w.write('events', `When a registration is created and cancelled, ${action}`)
    await later()
    for (const status of ['ok', 'cancelled']) good(w.add('attendee', { title: status, contact, event, status, email: `${status}@example.invalid` }))
    good(w.set('event', event, { status: 'cancelled' }))
    w.rules.tick()
    assert.deepEqual(w.planned.map(p => [p.about, p.kind, p.contact]), [['cancelled', kind, contact]])
    assert.equal(w.runs('events').length, 1)
    assert.equal(w.rules.tick(), 0)
  })

  test(`a cancelled registration skips the stale creation ${kind}, not the cancellation rule`, async (t) => {
    const w = world(t, { apps: ['sales', 'events'] })
    const event = good(w.add('event', { title: 'Workshop', date: '2030-01-01', status: 'open' })).record.id
    const contact = good(w.add('contact', { name: 'Participant', kind: 'person' })).record.id
    const other = kind === 'message' ? 'call' : 'message'
    w.write('events', `When a registration is created, ${action}`)
    w.write('events', `When a registration is cancelled, ${other === 'call' ? 'call the customer' : 'send a message to the customer'}`)
    await later()
    const add = title => good(w.add('attendee', { title, contact, event, status: 'ok', email: 'guest@example.invalid' })).record.id
    const id = add('First')
    good(w.set('attendee', id, { status: 'cancelled' }))
    add('New')
    w.rules.tick()
    assert.deepEqual(w.planned.map(p => [p.about, p.kind, p.contact]), [['First', other, contact], ['New', kind, contact]])
    assert.equal(w.runs('events').length, 2)
    assert.equal(w.rules.tick(), 0)
    assert.equal(w.planned.length, 2)
  })
}

test('a rule that acts plays once per record, for what comes after it, and a customer is followed up in the CRM', async (t) => {
  const w = world(t)
  good(w.add('bug', { title: 'Old', severity: 'p1' }))
  w.write('alm', 'When a P1 bug is created, tell me')
  await later()
  const bug = good(w.add('bug', { title: 'Cart', severity: 'p1' })).record.id
  good(w.add('bug', { title: 'Colour', severity: 'p3' }))
  assert.equal(w.rules.tick(), 1)
  good(w.set('bug', bug, { summary: 'more' }))
  assert.equal(w.rules.tick(), 0)
  assert.deepEqual(w.runs('alm').map((r) => [r.title, r.outcome, r.on]), [['Cart', 'todo', 'bug']])

  const ines = good(w.add('contact', { name: 'Ines', kind: 'person' })).record.id
  w.write('sales', 'When an order is late, call the customer')
  await later()
  good(w.add('orders', { title: 'O-2', stage: 'paid', contact: ines, due: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10) }))
  good(w.add('orders', { title: 'O-3', stage: 'delivered', contact: ines, due: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10) }))
  assert.equal(w.rules.tick(), 0)
  w.clock.shift = 4 * DAY
  assert.equal(w.rules.tick(), 1)
  assert.deepEqual(w.planned.map((p) => [p.kind, p.about, p.contact]), [['call', 'O-2', ines]])
})

test('what is left on a mandate, and an article nobody touched, are seen as the days go by', async (t) => {
  const w = world(t)
  w.write('properties', 'When the mandate ends in less than 30 days, tell me')
  w.write('knowledge', 'If a published article has not been updated for more than 180 days, tell me')
  await later()
  const day = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10)
  good(w.add('property', { title: 'House', status: 'for-sale', mandate_until: day(40) })); good(w.add('property', { title: 'Sold', status: 'sold', mandate_until: day(40) }))
  good(w.add('knowledge_article', { title: 'Start', status: 'published' })); good(w.add('knowledge_article', { title: 'Later', status: 'draft' }))
  w.clock.shift = 5 * DAY; assert.equal(w.rules.tick(), 0)
  w.clock.shift = 13 * DAY; assert.equal(w.rules.tick(), 1)
  w.clock.shift = 182 * DAY; assert.equal(w.rules.tick(), 1)
  assert.deepEqual([w.runs('properties')[0].title, w.runs('knowledge')[0].title], ['House', 'Start'])
})

test('Kaby waits for the approval the rule asks for; a person does not', (t) => {
  const w = world(t)
  w.write('knowledge', 'Before Kaby publishes an article, ask for my approval')
  w.write('properties', 'If Kaby lowers the price of a property by more than 5%, ask for my approval')
  const page = good(w.add('knowledge_article', { title: 'Start', status: 'draft' })).record.id
  const home = good(w.add('property', { title: 'House', status: 'for-sale', price: 100000 })).record.id
  const kaby = (object, id, values) => w.K.records_update.execute({ object, updates: [{ id, values }] })
  kaby('knowledge_article', page, { status: 'published' }); kaby('property', home, { price: 90000 })
  assert.deepEqual([w.db.get('knowledge_article', page).values.status, w.db.get('property', home).values.price, w.held.source.list().items.length], ['draft', 100000, 2])
  kaby('property', home, { price: 98000 })
  assert.equal(w.db.get('property', home).values.price, 98000)
  good(w.set('knowledge_article', page, { status: 'published' })); good(w.set('property', home, { price: 90000 }))
})

test('an app without the CRM or the products gets its rules too, and an older base learns the new subjects', (t) => {
  const old = structuredClone(almManifest('rules'))
  for (const o of old.objects) { const f = o.fields.find((x) => x.key === 'subject'); f.options = f.options.filter((x) => ['product', 'deal'].includes(x.key)) }
  const choices = (w) => w.db.objects().find((o) => o.key === 'business_rule').fields.find((x) => x.key === 'subject').options.map((x) => x.key)
  for (const before of [undefined, (db, snapshots) => good(installModule({ db, module: good(validateModule(old, db.objects({ all: true }), { lang: 'fr' })).resolved, snapshots }))]) {
    const w = world(t, { apps: ['knowledge'], lang: 'fr', ...(before ? { before } : {}) })
    assert.equal(good(w.act('knowledge', 'list')).rules.length, 0)
    assert.deepEqual(choices(w).sort(), Object.keys(SUBJECTS).sort())
    w.write('knowledge', 'Empêcher de publier un article sans texte')
  }
})

test('Purchases, stock, workshop and till: Kaby waits for the gesture a rule asks about, the till blocks a discount, a journal line counts', async (t) => {
  const w = world(t)
  w.write('purchases', 'If Kaby sends an order over €500, ask for my approval')
  w.write('pos', 'Block a ticket with a discount of more than 20%')
  w.write('quality', 'Before Kaby releases a lot, ask for my approval')
  w.write('manufacturing', 'When more than 5% of the pieces are thrown away, tell me')
  w.write('products', 'If Kaby corrects a stock by 10 units or more, ask for my approval')
  await later()
  const who = good(w.add('contact', { name: 'Wax & Co', kind: 'company' })).record.id
  const product = good(w.add('product', { title: 'Candle', status: 'live', product_type: 'goods', price: 10, vat: 20 })).record.id
  const variant = w.db.list('product_variant')[0].id
  const order = (quantity) => { const id = good(w.add('purchase_order', { title: '', contact: who })).record.id; const line = good(w.add('purchase_line', { title: '', order: id, product, quantity, price: 6 })).record.id; return { id, line } }
  const signer = () => ({ via: 'chat', agent: { id: 'main' }, person: NORA, chat: 'ses-1', batch: 'b' + (n++) })
  const kaby = supplyTools({ resolve: () => ({ ok: true, db: w.db }) }, { signer, hold: w.held.call })[1].execute
  const [small, big] = [order(10), order(100)]
  assert.equal((await kaby({ op: 'order_send', about: { id: small.id } })).ok, true)
  assert.equal((await kaby({ op: 'order_send', about: { id: big.id } })).error, 'waiting')
  assert.equal(w.db.get('purchase_order', big.id).values.status, 'draft')
  const [item] = w.held.source.list().items
  assert.equal(item.title.fr, 'Envoyer la commande au fournisseur : PO-0002')
  assert.deepEqual(w.held.source.decide({ id: item.id, decision: 'allowed', by: NORA }), { ok: true })
  assert.equal(w.db.get('purchase_order', big.id).values.status, 'ordered')
  // a receipt is the work itself, not a correction of the stock; and a request whose record moved since is not made
  assert.equal((await kaby({ op: 'order_receive', about: { id: big.id, lines: [{ line: big.line, accepted: 60 }] } })).ok, true)
  const { act: go } = await import('./modules/supply-acts.mjs')
  good(go(w.db, { op: 'till_open', fund: 0 }, 'person', {}))
  assert.equal(go(w.db, { op: 'till_sell', items: [{ variant, quantity: 1, cut: 30 }], payments: [{ method: 'cash', amount: 7 }] }, 'person', {}).code, 'rule')
  assert.equal(w.db.list('till_sale').length, 0)
  good(go(w.db, { op: 'till_sell', items: [{ variant, quantity: 1, cut: 20 }], payments: [{ method: 'cash', amount: 8 }] }, 'person', {}))
  const bom = good(w.add('bom', { title: 'Candle', product, quantity: 1 })).record.id
  const wax = good(w.add('product', { title: 'Wax', status: 'live', product_type: 'goods' })).record.id
  good(w.add('bom_line', { title: '', bom, product: wax, quantity: 1 })); good(go(w.db, { op: 'bom_live', id: bom }, 'person', {}))
  const work = good(go(w.db, { op: 'make', items: [{ variant, quantity: 20 }] }, 'person', {})).id
  good(go(w.db, { op: 'declare', id: work, good: 10, short: true }, 'person', {})); good(go(w.db, { op: 'declare', id: work, good: 9, scrap: 1, short: true }, 'person', {}))
  w.rules.tick()
  assert.deepEqual(w.runs('manufacturing').map((r) => r.on), ['production_run'])
})

test('Invoicing, expenses, bank and VAT: Kaby waits above an amount, an expense without its receipt is refused, a late invoice counts', async (t) => {
  const w = world(t)
  w.write('invoicing', 'Avant que Kaby valide une facture de plus de 1 000 €, demander mon accord')
  w.write('expenses', 'Empêcher de valider une dépense sans reçu')
  w.write('invoicing', 'Quand une facture a plus de 10 jours de retard, me prévenir')
  w.write('books', 'Before Kaby closes a month, ask for my approval')
  w.write('bank', 'Quand une opération attend depuis plus de 5 jours, me prévenir')
  await later()
  good(w.add('own_company', { title: 'Rivage', address: '12 quai Imaginaire' }))
  const contact = good(w.add('contact', { name: 'North Workshop', kind: 'company', address: '14 rue des Essais' })).record.id
  const draft = (price) => { const id = good(w.add('invoice', { title: '', contact })).record.id; good(w.add('invoice_line', { title: 'Advice', invoice: id, quantity: 1, price })); return id }
  const signer = () => ({ via: 'chat', agent: { id: 'main' }, person: NORA, chat: 'ses-1', batch: 'b' + (n++) })
  const kaby = moneyTools({ resolve: () => ({ ok: true, db: w.db }) }, { signer, hold: w.held.call })[1].execute
  const [small, big] = [draft(100), draft(2000)]
  assert.equal((await kaby({ op: 'invoice_issue', about: { id: small } })).ok, true)
  assert.equal((await kaby({ op: 'invoice_issue', about: { id: big } })).error, 'waiting')
  const [item] = w.held.source.list().items
  assert.match(item.title.fr, /^Valider la facture/)
  assert.deepEqual(w.held.source.decide({ id: item.id, decision: 'allowed', by: NORA }), { ok: true })
  assert.equal(w.db.get('invoice', big).values.status, 'sent')
  const { act: go } = await import('./modules/acts.mjs')
  const e = good(w.add('expense', { title: 'Taxi', amount: 20, vat: 0, date: '2026-01-05', category: 'travel', paid_with: 'company' })).record.id
  assert.equal(go(w.db, { op: 'expense_ok', id: e, anyway: true }, 'person', {}).code, 'rule')
  assert.deepEqual((await kaby({ op: 'expense_ok', about: { id: e } })).error, 'invalid')
})
