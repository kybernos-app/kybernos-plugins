// kybernos-db: the business rules of the HelpDesk on real SQLite. Every starting rule both ways (it stops or acts, it lets the rest pass), what a draft does, an older base, and that a rule a person
// changed is never put back.
//
//   node packages/kybernos-db/test-helpdesk-rules.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ruleTool } from './agent/rule-tools.mjs'
import { makeService } from './agent/service.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { APP_SUBJECTS, checkSpec, missingOf, readRule, sayRule } from './core/business-rules.mjs'
import { readAnswer, rulePrompt } from './core/rule-model.mjs'
import { makeHeld } from './held.mjs'
import { ensureBusiness, installModule } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { installProducts } from './modules/products.mjs'
import { FOUR, HELPDESK_START, makeRules } from './modules/rules.mjs'
import { installShipped, shippedManifest } from './modules/shipped.mjs'
import { validateModule } from './modules/spec.mjs'
import { createRow } from './modules/stock.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-helpdesk-rules-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const NORA = { name: 'Nora' }
const T = 'support_ticket'
const NEW = ['answer', 'answer_source', 'refund', 'angry', 'security']
const DAY = 86400000
let n = 0
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }

/** A HelpDesk of `version`, in a business base; `rules` are not there yet unless `on`. */
function world ({ version = null, lang = 'en', on = true, ask = null } = {}) {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang })
  const { db } = b
  if (version === null) good(installShipped(service, { id: 'helpdesk', lang, snapshots: paths.snapshots }))
  else {
    const old = structuredClone(shippedManifest('helpdesk')); old.version = version
    old.objects[0].fields = old.objects[0].fields.filter((f) => !NEW.includes(f.key) && (version !== '1.0.0' || f.key !== 'chat_session'))
    for (const m of [shippedManifest('crm'), shippedManifest('crm-activities'), old]) { const v = good(validateModule(m, db.objects({ all: true }), { lang })); good(installModule({ db, module: v.resolved, snapshots: paths.snapshots(b.id) })) }
  }
  const clock = { shift: 0 }
  const now = () => Date.now() + clock.shift
  const planned = []
  const crm = { deals: () => [], plan: (x) => { planned.push(x); return { ok: true } } }
  const make = () => makeRules({ service, paths, file: join(home, 'rules.json'), crm: () => crm, ask, now })
  const rules = make()
  const held = makeHeld({ service, file: join(home, 'approvals.json'), now, seam: () => ({ open: true }), rules, heard: rules.waiting })
  const signer = () => ({ via: 'chat', agent: { id: 'main' }, person: NORA, chat: 'ses-1', batch: 'b' + (n++) })
  const K = Object.fromEntries([...tools(service, { signer, hold: held.call, importsDir: home }), ruleTool(rules, signer)].map((t) => [t.name, t]))
  const api = makeApi({ service })
  const act = (op, more = {}, app = 'helpdesk') => rules.act({ op, app, lang, ...more }, NORA)
  const w = {
    home, service, paths, id: b.id, db, clock, rules, make, held, api, act, planned, K,
    page: (values, id) => api.write({ db: b.id, object: T, op: id === undefined ? 'create' : 'update', ...(id === undefined ? {} : { id }), values }, { via: 'page' }),
    kaby: (id, values) => K.records_update.execute({ object: T, updates: [{ id, values }] }),
    ticket: (values = {}) => good(createRow(db, T, { title: 'Broken lamp', ...values }, 'person')).record.id,
    add: (object, values) => good(createRow(db, object, values, 'person')).record.id,
    get: (id) => db.get(T, id).values,
    rule: (key) => act('list').rules.find((r) => r.origin === 'helpdesk-' + key),
    runs: (key) => act('list').runs.filter((r) => key === undefined || r.rule === w.rule(key).id),
    waiting: () => held.source.list().items,
    write (text) { const { card } = good(act('read', { text })); return good(act('create', { card, active: true })).rule },
  }
  if (on) { good(rules.ensure()); rules.tick() }
  return w
}
const later = () => new Promise((r) => setTimeout(r, 12))

test('the sentences of the starting rules say exactly what they do, in both languages', () => {
  for (const [key, t] of Object.entries(HELPDESK_START)) {
    const specs = ['fr', 'en'].map((l) => { const r = readRule(t[l], { app: 'helpdesk' }); assert.deepEqual([r.unread, missingOf(r)], [[], []], key + ' ' + l); return checkSpec(r.spec) })
    assert.deepEqual({ ...specs[0], act: '' }, { ...specs[1], act: '' }, key)
    if (specs[0].eff === 'guide') continue
    for (const [i, l] of ['fr', 'en'].entries()) { const r = readRule(sayRule(specs[i], l), { app: 'helpdesk' }); assert.deepEqual([r.spec.conds, r.spec.eff, r.spec.kind, r.unread], [specs[i].conds, specs[i].eff, specs[i].kind, []], sayRule(specs[i], l)) }
  }
  assert.doesNotMatch(JSON.stringify(readRule('Si le stock est sous 5, confier à une personne', { app: 'products' }).spec), /"person"/, 'only a ticket is handed over')
  assert.equal(checkSpec({ on: 'product', eff: 'act', act: 'x', kind: 'person', conds: [{ k: 'stock', op: '<', v: 5 }] }).kind, 'task')
})

test('seven rules are put once: five on, two drafts; what a person did to one stays', () => {
  const w = world()
  const rows = () => w.act('open').rules.map((r) => [r.origin.slice(9), r.status, r.card.spec.eff])
  assert.deepEqual(rows(), [['refund', 'active', 'ask'], ['source', 'active', 'block'], ['security', 'active', 'act'], ['angry', 'active', 'act'], ['identity', 'active', 'guide'], ['followup', 'draft', 'act'], ['callback', 'draft', 'act']])
  good(w.act('pause', { id: w.rule('angry').id }))
  good(w.act('remove', { id: w.rule('source').id }))
  good(w.act('edit', { id: w.rule('refund').id, text: 'If Kaby refunds more than 50 €, ask for my approval' })); good(w.act('activate', { id: w.rule('refund').id }))
  good(w.rules.ensure()); good(w.make().ensure())
  assert.deepEqual(rows().map((r) => r.slice(0, 2)), [['refund', 'active'], ['security', 'active'], ['angry', 'paused'], ['identity', 'active'], ['followup', 'draft'], ['callback', 'draft']])
  assert.deepEqual(w.rule('refund').card.spec.conds, [{ k: 'refunded', op: '>', v: 50 }])
  assert.deepEqual(w.db.verify().problems, [])
})

test('refund: Kaby waits for the approval whatever the amount, small steps included; the rest of the ticket and a person go through', async () => {
  const w = world(); const id = w.ticket()
  assert.equal((await w.kaby(id, { request_type: 'refund', priority: 'high' })).updated.length, 1, 'saying what is asked for is not refunding')
  const r = await w.kaby(id, { refund: 59 })
  assert.deepEqual([r.updated.length, r.waiting?.changes, w.get(id).refund], [0, 1, null], JSON.stringify(r))
  const [item] = w.waiting()
  assert.match(item.why.en, /your rule: “Before Kaby refunds a customer/)
  assert.deepEqual([item.records, item.objects, item.facts[0].now.en, item.module.en], [[id], [T], '€59.00', 'Tickets'])
  assert.equal(w.runs('refund')[0].outcome, 'asked')
  good(w.held.source.decide({ id: item.id, decision: 'allowed', by: NORA }))
  assert.equal(w.get(id).refund, 59)
  assert.equal((await w.kaby(id, { refund: 60 })).waiting?.changes, 1, 'one euro more is a new refund')
  w.held.source.decide({ id: w.waiting()[0].id, decision: 'denied', by: NORA })
  assert.equal(w.get(id).refund, 59, 'refused, nothing changes')
  assert.equal((await w.kaby(id, { status: 'solved' })).updated.length, 1)
  const made = await w.K.records_create.execute({ object: T, records: [{ title: 'Other', refund: 5 }] })
  assert.equal(made.waiting?.changes, 1, 'a ticket created with a refund waits too: ' + JSON.stringify(made))
  assert.equal(good(w.page({ refund: 80 }, id)).record.values.refund, 80)
  good(w.act('pause', { id: w.rule('refund').id }))
  assert.equal((await w.kaby(id, { refund: 90 })).updated.length, 1, 'paused, it asks nothing')
})

test('« more than 50 € » lets a small refund go', async () => {
  const w = world(); const id = w.ticket()
  good(w.act('pause', { id: w.rule('refund').id })); w.write('If Kaby refunds more than 50 €, ask for my approval')
  assert.equal((await w.kaby(id, { refund: 50 })).updated.length, 1)
  assert.equal((await w.kaby(id, { refund: 51 })).waiting?.changes, 1)
})

test('source: Kaby cannot write an answer without one, nor change it; with one it goes, and a person is free', async () => {
  const w = world(); const id = w.ticket()
  const no = await w.kaby(id, { answer: 'We are open on Sunday.' })
  assert.deepEqual([no.updated?.length ?? 0, w.get(id).answer], [0, null]); assert.match(JSON.stringify(no), /without a source/)
  assert.deepEqual([w.runs('source')[0].outcome, w.waiting().length], ['blocked', 0])
  assert.equal((await w.kaby(id, { answer: 'We are open on Saturday.', answer_source: 'Article « Opening hours »' })).updated.length, 1)
  assert.equal((await w.kaby(id, { answer_source: null })).updated?.length ?? 0, 0, 'the source cannot be taken away')
  assert.equal(good(w.page({ answer: 'Hello.', answer_source: null }, id)).record.values.answer, 'Hello.')
  assert.equal((await w.kaby(id, { answer: 'Hello again.' })).updated?.length ?? 0, 0, 'an answer already bare is not a way round')
  assert.equal((await w.kaby(id, { priority: 'low' })).updated.length, 1)
  const back = good(w.act('list')).rules.find((r) => r.origin === 'helpdesk-source')
  good(w.act('edit', { id: back.id, change: { part: 'who', value: 'all' } })); good(w.act('activate', { id: back.id }))
  assert.equal(w.page({ answer: 'No source.' }, id).ok, false, 'for everybody once the person says so')
})

for (const [key, field] of [['security', 'security'], ['angry', 'angry']]) {
  test(key + ': the ticket goes to a person, once, whoever ticks the box; nothing without it', async () => {
    const w = world()
    await later()
    const [a, b, c] = [w.ticket({ acting: 'kaby' }), w.ticket({ acting: 'kaby' }), w.ticket({ acting: 'kaby', priority: 'urgent' })]
    assert.equal((await w.kaby(a, { [field]: true })).updated.length, 1)
    good(w.page({ [field]: true }, b))
    assert.equal(w.rules.tick(), 2)
    assert.deepEqual([a, b, c].map((i) => w.get(i).acting), ['person', 'person', 'kaby'])
    assert.deepEqual(w.runs(key).map((r) => [r.outcome, r.kind, r.record]).sort(), [['todo', 'person', a], ['todo', 'person', b]].sort())
    good(w.page({ [field]: false }, a)); good(w.page({ [field]: true, acting: 'kaby' }, a))
    assert.equal(w.rules.tick() + w.make().tick(), 0, 'never twice on one ticket')
    assert.equal(w.runs(key).length, 2)
    assert.equal(w.planned.length, 0)
    good(w.act('pause', { id: w.rule(key).id }))
    good(w.page({ [field]: true }, c)); assert.equal(w.rules.tick(), 0)
  })
}

test('identity on the phone is only read by the agents', () => {
  const w = world()
  assert.deepEqual(w.rules.guide(), [HELPDESK_START.identity.en])
  good(w.act('pause', { id: w.rule('identity').id })); assert.deepEqual(w.rules.guide(), [])
})

test('the two drafts do nothing; switched on, they plan one step in the CRM when the time is reached', async () => {
  const w = world()
  const ada = w.add('contact', { name: 'Ada', kind: 'person' })
  const at = (h) => ({ happened_at: new Date(Date.now() - h * 3600000).toISOString() })
  const [waits, silent, done] = ['Waits', 'Silent', 'Done'].map((title) => w.ticket({ title, contact: ada, status: title === 'Done' ? 'solved' : 'in_progress' }))
  for (const t of [waits, silent, done]) w.add('activity', { title: 'In', type: 'email', ticket: t, direction: 'Inbound', ...at(3) })
  w.add('activity', { title: 'Out', type: 'email', ticket: silent, direction: 'Outbound', ...at(2) })
  w.clock.shift = 5 * DAY
  assert.deepEqual([w.rules.tick(), w.planned.length], [0, 0], 'a draft does nothing')
  w.clock.shift = 0
  for (const k of ['followup', 'callback']) good(w.act('activate', { id: w.rule(k).id }))
  const again = w.make() // the clock went back: the hour is counted anew
  const daily = (days) => { w.clock.shift = days * DAY; return again.tick() }
  assert.equal(daily(0.5), 0)
  assert.equal(daily(1.1), 1)
  assert.deepEqual(w.planned.map((p) => [p.kind, p.contact, p.about]), [['call', ada, 'Waits']])
  assert.equal(daily(2.5), 0)
  assert.equal(daily(3.1), 1)
  assert.deepEqual(w.planned.map((p) => [p.kind, p.about]), [['call', 'Waits'], ['message', 'Silent']])
  assert.equal(daily(9), 0, 'once per ticket')
  const nobody = world(); nobody.ticket(); good(nobody.act('activate', { id: nobody.rule('callback').id })); nobody.clock.shift = 2 * DAY
  assert.equal(nobody.rules.tick(), 1)
  assert.deepEqual([nobody.planned.length, nobody.runs('callback')[0].outcome], [0, 'todo'], 'without a customer it is a line to do')
})

test('a card says what it would have met today, or over 30 days for a gesture', () => {
  const w = world(); w.ticket({ priority: 'urgent' }); const b = w.ticket(); good(w.page({ refund: 12 }, b))
  const trial = (text) => good(w.act('read', { text })).card.trial
  const urgent = trial('If a ticket is urgent, hand it over to a person'); assert.deepEqual([urgent.past, urgent.n, urgent.of], [false, 1, 2])
  const paid = trial('When a refund is entered, tell me'); assert.deepEqual([paid.past, paid.n, paid.records[0].text, paid.records[0].on], [true, 1, '€12', T])
})

test('priority, status, kind, channel and owner are choices of a sentence; the channel comes from the exchanges', async () => {
  const w = world()
  await later()
  w.write('If the channel is Call, tell me')
  for (const [text, cond] of [['If the priority is High, tell me', { n: 'priority', v: 'high', l: 'High' }], ['If the status is Solved, tell me', { n: 'status', v: 'solved', l: 'Solved' }], ['If the request type is Complaint, tell me', { n: 'request_type', v: 'complaint', l: 'Complaint' }]]) assert.deepEqual(good(w.act('read', { text })).card.spec.conds, [cond])
  await later()
  const id = w.ticket(); w.add('activity', { title: 'Mail', type: 'email', ticket: id }); assert.equal(w.rules.tick(), 0)
  w.add('activity', { title: 'Call', type: 'call', ticket: id, happened_at: new Date().toISOString() }); assert.equal(w.rules.tick(), 1)
})

test('the model is asked about the choices of a ticket and its answer is held to them (a stand-in: no real model here)', async () => {
  const asked = []
  let answer = null
  const w = world({ ask: async (p) => { asked.push(p); return JSON.stringify(answer) } })
  const form = { on: T, ev: 'save', conds: [{ n: 'priority', v: 'urgent' }], eff: 'act', who: 'all', act: 'hand it over to a person', kind: 'person', search: false, unread: [] }
  const tell = (text) => w.rules.tell({ op: 'read', app: 'helpdesk', lang: 'en', text }, NORA)
  answer = form
  const r = await tell('Anything urgent should land on a human desk')
  assert.deepEqual([r.by, r.card.missing, r.card.spec.kind, r.card.spec.conds], ['model', [], 'person', [{ n: 'priority', v: 'urgent', l: 'Urgent' }]])
  for (const word of ['"urgent":"Urgent"', '"complaint":"Complaint"', '"waiting_customer"', '"call":"Call"', 'call|message|task|person']) assert.ok(asked[0].includes(word), word)
  assert.equal(asked[0].includes('"note"'), false)
  answer = { ...form, conds: [{ n: 'priority', v: 'huge' }] }
  assert.equal((await tell('If a ticket is urgent, hand it over to a person')).by, 'grammar')
  assert.doesNotMatch(rulePrompt('x', { app: 'products' }), /person"/)
  assert.equal(readAnswer(JSON.stringify({ ...form, on: 'deal', conds: [{ k: 'amount', op: '>', v: 5 }] }), 'over 5', { app: 'crm' }).spec.kind, 'task')
})

test('Kaby drafts a rule of the HelpDesk and switches none on', async () => {
  const w = world()
  const d = await w.K.rule_draft.execute({ app: 'helpdesk', phrase: 'If a ticket is urgent, hand it over to a person', lang: 'en' }); good(d)
  assert.equal(w.act('list').rules.find((r) => r.id === d.id).status, 'draft')
  await w.K.records_update.execute({ object: 'business_rule', updates: [{ id: w.rule('refund').id, values: { status: 'paused' } }] })
  assert.equal(w.rule('refund').status, 'active')
})

for (const version of ['1.0.0', '1.1.0']) {
  test('a base with HelpDesk ' + version + ' gets the fields and the rules, its tickets unchanged', async () => {
    const w = world({ version, on: false }); const id = w.ticket({ title: 'Old', priority: 'high' }); const before = w.get(id)
    assert.equal('refund' in before, false)
    good(w.rules.ensure())
    assert.equal(w.db.modules().find((m) => m.id === 'helpdesk').version, shippedManifest('helpdesk').version)
    for (const [k, v] of Object.entries(before)) assert.deepEqual(w.get(id)[k], v, k)
    assert.equal(w.act('list').rules.length, 7)
    assert.equal((await w.kaby(id, { refund: 5 })).waiting?.changes, 1)
    assert.deepEqual(w.db.verify().problems, [])
  })
}

test('a field of the person under one of these names is never taken over: no rule pretends to protect', () => {
  const w = world({ version: '1.1.0', on: false })
  good(w.db.addField(T, { key: 'refund', type: 'text', label: 'Mine' }, 'person'))
  good(w.rules.ensure())
  assert.deepEqual([w.act('list').rules.length, w.db.modules().find((m) => m.id === 'helpdesk').version], [0, '1.1.0'])
})

test('Products first, its rules in the base before tickets had any: both keep their own', () => {
  const home = join(root, 'both'); const service = makeService({ dir: join(home, 'dbs') }); const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  good(installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) }))
  const rules = makeRules({ service, paths, file: join(home, 'rules.json'), crm: () => null })
  const list = (app) => rules.act({ op: 'list', app, lang: 'en' }, NORA).rules
  good(rules.ensure())
  const four = list('products').map((r) => [r.origin, r.status, r.card.phrase])
  assert.deepEqual(four.map((x) => x[0]), Object.keys(FOUR))
  assert.equal(list('helpdesk').length, 0)
  rules.tick()
  good(installShipped(service, { id: 'helpdesk', snapshots: paths.snapshots }))
  rules.tick()
  assert.equal(list('helpdesk').length, 7, 'turned on while Kybernos runs, it is protected without anybody opening the page')
  assert.deepEqual(list('products').map((r) => [r.origin, r.status, r.card.phrase]), four)
  assert.deepEqual(rules.four(), { price: 20, stock: 10, sale: true, remove: true })
  assert.deepEqual(APP_SUBJECTS.products, ['product'])
})

test('the starting rules are said in the language of the page, until a person writes one again', () => {
  for (const base of ['en', 'fr']) {
    const w = world({ lang: base })
    const at = (lang, key) => w.act('list', { lang }).rules.find((r) => r.origin === 'helpdesk-' + key)
    for (const [key, t] of Object.entries(HELPDESK_START)) for (const lang of ['fr', 'en']) {
      const r = at(lang, key)
      assert.deepEqual([r.title, r.card.phrase, r.card.spec.act], [t.name[lang], t[lang], readRule(t[lang], { app: 'helpdesk' }).spec.act], base + ' base, ' + lang + ' page, ' + key)
      assert.deepEqual([r.card.missing, r.card.spec.conds], [[], checkSpec(readRule(t[base], { app: 'helpdesk' }).spec).conds], key)
    }
    good(w.act('rename', { id: w.rule('angry').id, title: 'Mine' }))
    good(w.act('edit', { id: w.rule('callback').id, text: 'If a customer has been waiting for an answer for at least 2 days, call them back' }))
    for (const lang of ['fr', 'en']) {
      assert.equal(at(lang, 'angry').title, 'Mine')
      assert.equal(at(lang, 'callback').card.phrase, 'If a customer has been waiting for an answer for at least 2 days, call them back.', 'the words of a person are never changed')
    }
  }
})

test('« or » between two cases of a ticket keeps no case and cannot be switched on; an exception is said', () => {
  const w = world()
  const read = (text, lang) => good(w.act('read', { text, lang })).card
  for (const [lang, text] of [['fr', 'Si un ticket est urgent ou si le client est en colère, le confier à une personne'], ['fr', 'Si un client est en colère ou signale un problème de sécurité, confier le ticket à une personne'], ['fr', 'Si Kaby rembourse plus de 50 € ou si le client est en colère, demander mon accord'], ['en', 'If a ticket is urgent or the customer is angry, hand it over to a person'], ['en', 'If Kaby refunds more than €50 or the customer is angry, ask for my approval']]) {
    const card = read(text, lang)
    assert.deepEqual([card.knot, card.spec.conds, card.missing], ['or', [], ['case', 'words']], text)
    assert.equal(w.act('tweak', { card, change: { part: 'words' } }).ok, false, text)
    assert.equal(w.act('create', { card, active: true }).error, 'incomplete', text)
  }
  for (const [lang, text] of [['fr', 'Si un ticket est urgent sauf le week-end, le confier à une personne'], ['en', 'If a ticket is urgent except at the weekend, hand it over to a person']]) assert.deepEqual([read(text, lang).knot, read(text, lang).missing], ['except', ['words']], text)
  for (const [lang, text] of [['fr', 'Si Kaby rembourse 50 € ou plus, demander mon accord'], ['en', 'If Kaby refunds €50 or more, ask for my approval']]) assert.deepEqual([read(text, lang).knot, read(text, lang).spec.conds, read(text, lang).missing], ['', [{ k: 'refunded', op: '>=', v: 50 }], []], text)
})
