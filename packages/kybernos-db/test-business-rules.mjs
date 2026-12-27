// kybernos-db — the business rules: a sentence read without any AI (core/business-rules.mjs), then on real SQLite what a rule prevents whoever writes, what waits for the person, what is
// done once a record is written, the four settings of « To approve », and the deals of the CRM's own file.
//
//   node packages/kybernos-db/test-business-rules.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crmDoor, crmToolDefinitions, handleCrmRequest, listJournal, readCrmData } from '../kybernos-plugin/crm-store.mjs'
import { renderBlock } from './agent/context.mjs'
import { ruleTool } from './agent/rule-tools.mjs'
import { makeService } from './agent/service.mjs'
import { stockTools } from './agent/stock-tools.mjs'
import { tools } from './agent/tools.mjs'
import { makeApi } from './api.mjs'
import { makeAskOnce } from './agent/ask-once.mjs'
import { knotOf, missingOf, readRule, sayRule } from './core/business-rules.mjs'
import { readAnswer, rulePrompt } from './core/rule-model.mjs'
import { joinThread, makeHeld } from './held.mjs'
import { publishSeam } from './index.js'
import { ensureBusiness, readBusiness } from './modules/engine.mjs'
import { installTemplateModule, pathsOf } from './modules/host.mjs'
import { installProducts } from './modules/products.mjs'
import { makeRules } from './modules/rules.mjs'
import { createRow } from './modules/stock.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
const root = mkdtempSync(join(tmpdir(), 'kb-db-rules-'))
const NORA = { name: 'Nora' }
let n = 0

const world = ({ had = null, crm = null, ask = null } = {}) => {
  const home = join(root, 'h' + (n++))
  const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
  const paths = pathsOf(service.dir)
  const b = ensureBusiness({ service, file: paths.business, lang: 'en' })
  assert.equal(installProducts({ db: b.db, trial: paths.trial, snapshots: paths.snapshots(b.id) }).ok, true)
  const clock = { at: Date.now() }
  const now = () => clock.at
  let held = null
  const make = () => makeRules({ service, paths, file: join(home, 'rules.json'), four: () => had ?? held?.kept() ?? null, crm: () => crm, ask, now })
  const rules = make()
  held = makeHeld({ service, file: join(home, 'approvals.json'), now, seam: () => ({ open: true }), rules, heard: rules.waiting })
  assert.equal(rules.ensure().ok, true)
  const signer = () => ({ via: 'chat', agent: { id: 'main' }, person: NORA, chat: 'ses-1', batch: 'b' + (n++) })
  const T = Object.fromEntries([...tools(service, { signer, hold: held.call, importsDir: home }), ...stockTools(service, { signer, hold: held.call }), ruleTool(rules, signer)].map((t) => [t.name, t]))
  const api = makeApi({ service })
  const page = (values, id, object = 'product') => api.write({ object, op: id === undefined ? 'create' : 'update', ...(id === undefined ? {} : { id }), values }, { via: 'page' })
  const act = (op, more = {}, app = 'products', lang = 'en') => rules.act({ op, app, lang, ...more }, NORA)
  /** A sentence of a person, at once active. */
  const rule = (text, app, lang) => {
    const read = act('read', { text }, app, lang)
    assert.equal(read.ok, true, JSON.stringify(read))
    const made = act('create', { card: read.card, active: true }, app, lang)
    assert.equal(made.ok, true, JSON.stringify([made, read.card]))
    clock.at += 5
    return made.rule
  }
  const runs = (app) => act('list', {}, app).runs
  return { home, service, db: b.db, clock, rules, make, held, T, api, page, act, rule, runs, waiting: () => held.source.list().items }
}
/** The clock of the journal is the real one: a rule switched on a few milliseconds ago must be older than what follows. */
const later = () => new Promise((r) => setTimeout(r, 12))

try {
  await ok('module queue: administrator only, paid transition and company changes', async () => {
    const { moduleActions } = await import('./modules/module-actions.mjs')
    const ops = [], db = { journal: ({ newest, after }) => newest ? ops.slice(-1) : ops.slice(after) }
    const q = moduleActions({ base: () => ({ db, id: 'demo' }), file: join(root, 'queue'), mayWrite: p => p === NORA })
    const call = (app, action, data = {}) => q.act({ db: 'demo', app, action, ...data }, NORA)
    assert.equal(q.act({ db: 'demo', app: 'crm', action: 'list' }, null).error, 'forbidden')
    for (const [app, event] of [['sales', 'paid'], ['crm', 'company']]) {
      const [row] = call(app, 'create', { event, kind: 'automation', text: 'Review' }).items
      assert.equal(call(app, 'toggle', { id: row.id, active: true }).ok, true)
    }
    const append = (object, kind, set, prev) => ops.push({ seq: ops.length + 1, record: 'fixture', object, kind, set, prev })
    append('orders', 'update', { stage: 'paid' }, { stage: 'new' })
    append('orders', 'update', { stage: 'paid' }, { stage: 'paid' })
    append('contact', 'create', { kind: 'person' }); append('contact', 'create', { kind: 'company' }); append('contact', 'update', { kind: 'company' })
    q.tick(); q.tick()
    assert.deepEqual(call('sales', 'list').items.map(i => i.kind), ['draft', 'automation'])
    assert.deepEqual(call('crm', 'list').items.map(i => i.kind), ['draft', 'draft', 'automation'])
  })
  await ok('module queue: real stock crossings, pause, restart and app isolation', async () => {
    const w = world(), db = w.db.info().id
    const { adjustStock } = await import('./modules/stock.mjs')
    const call = (action, data = {}) => w.rules.tell({ db, app: 'products', op: 'actions', action, ...data }, NORA)
    const product = w.db.create('product', { title: 'Lamp', reorder_at: 4 }, 'person', { via: 'page' }).record.id
    const move = quantity => { const r = adjustStock(w.db, { product, quantity, reason: 'Fixture' }, 'person', { via: 'page' }); assert.equal(r.ok, true, JSON.stringify(r)) }
    const row = { kind: 'automation', event: 'low', text: 'Restock' }
    assert.equal((await call('create', { ...row, db: 'wrong' })).ok, false)
    assert.equal((await call('create', { ...row, event: 'paid' })).ok, false)
    const [item] = (await call('create', row)).items
    assert.equal(item.active, false)
    move(10); move(-6); w.rules.tick(); move(6)
    assert.equal((await call('toggle', { id: item.id, active: true })).ok, true)
    move(-6); move(-1); move(5); move(-4); w.rules.tick(); w.make().tick()
    const drafts = (await call('list')).items.filter(i => i.kind === 'draft')
    assert.equal(drafts.length, 2); assert.equal(drafts[0].ref, 'product / ' + product)
    assert.deepEqual((await call('list', { app: 'sales' })).items, [])
    assert.equal((await call('remove', { id: item.id })).ok, false)
    await call('toggle', { id: item.id, active: false }); move(5); move(-5); w.rules.tick()
    assert.equal((await call('list')).items.length, 3)
    w.service.close()
  })
  await ok('a sentence is read without any AI, in French and in English', () => {
    const read = (text, app = 'crm') => { const r = readRule(text, { app }); return [r.spec.on, r.spec.eff, r.spec.conds, r.spec.kind, missingOf(r)] }
    assert.deepEqual(read('Deal de plus de 2 000 € → programmer un appel téléphonique'), ['deal', 'act', [{ k: 'amount', op: '>', v: 2000 }], 'call', []])
    assert.deepEqual(read('If a deal is over $2,000, schedule a call'), ['deal', 'act', [{ k: 'amount', op: '>', v: 2000 }], 'call', []])
    assert.deepEqual(read('Empêcher un prix si la marge est sous 30 %', 'products'), ['product', 'block', [{ k: 'margin', op: '<', v: 30 }], '', []])
    assert.deepEqual(read('Il pleut', 'crm')[4].length > 0, true)
  })
  await ok('an « or » between two cases keeps no case, and an exception is never lost in silence', () => {
    const of = (text, app = 'crm') => { const r = readRule(text, { app }); return [r.spec.conds, knotOf(r.unread), missingOf(r).includes('words')] }
    for (const text of ['Si une affaire dépasse 5 000 € ou chances sous 20 %, me prévenir', 'Si le montant dépasse 5 000 € ou si les chances sont sous 20 %, me prévenir', 'If a deal is over $5,000 or the odds are under 20%, tell me', 'Prévenir si une affaire dépasse 5 000 € ou que les chances sont sous 20 %', 'Si une affaire dépasse 5 000 €, me prévenir ou si les chances sont sous 20 %', 'Si une affaire a 3 contacts ou plus de 5 000 €, me prévenir']) assert.deepEqual(of(text), [[], 'or', true], text)
    assert.equal(readRule('Quand une entreprise est créée ou si elle a moins de 2 contacts, me prévenir', { app: 'crm' }).spec.ev, 'save')
    const amount = [{ k: 'amount', op: '>', v: 2000 }]
    for (const text of ['Si une affaire dépasse 2 000 € sauf en août, me prévenir', 'Si une affaire dépasse 2 000 €, me prévenir sauf en août', 'If a deal is over €2,000, tell me except in August', 'Si une affaire dépasse 2 000 € sauf si les chances sont sous 20 %, me prévenir']) assert.deepEqual(of(text), [amount, 'except', true], text)
    // « unless » turned round would be the opposite rule
    for (const text of ['Block a deal unless its amount is over $500', 'Empêcher une affaire sauf si son montant est sous 500 €', 'Empêcher une affaire à moins que son montant dépasse 500 €']) assert.deepEqual(of(text), [[], 'except', true], text)
    for (const [text, app, cond] of [['Si Kaby baisse un prix de 15 % ou plus, demander mon accord', 'products', { k: 'drop', op: '>=', v: 15 }], ['Avant que Kaby retire ou supprime un produit, demander mon accord', 'products', { f: 'gone' }], ['Before Kaby takes off or deletes a product, ask for my approval', 'products', { f: 'gone' }], ['Quand le stock est à moins de 8 pièces, me prévenir', 'products', { k: 'stock', op: '<', v: 8 }], ['Quand une affaire de 4 000 € ou plus est créée ou modifiée, me prévenir', 'crm', { k: 'amount', op: '>=', v: 4000 }], ['Si une affaire est supérieure ou égale à 5 000 €, me prévenir', 'crm', { k: 'amount', op: '>=', v: 5000 }], ['Dans le cas où une affaire dépasse 2 000 €, me prévenir', 'crm', amount[0]]]) assert.deepEqual(of(text, app), [[cond], '', false], text)
  })
  await ok('what one rule cannot say is not switched on by leaving words out', () => {
    const w = world()
    const read = (text) => w.act('read', { text }, 'crm').card
    const or = read('If a deal is over €5,000 or the odds are under 20%, tell me')
    assert.equal(or.knot, 'or')
    assert.equal(w.act('tweak', { card: or, change: { part: 'words' } }, 'crm').ok, false)
    assert.equal(w.act('create', { card: or, active: true }, 'crm').error, 'incomplete')
    const but = read('If a deal is over €2,000 except in August, tell me')
    assert.equal(w.act('create', { card: but, active: true }, 'crm').error, 'incomplete')
    const without = w.act('tweak', { card: but, change: { part: 'words' } }, 'crm').card
    assert.deepEqual([without.missing, /August/.test(without.phrase)], [[], false], 'the sentence then says what will really be done')
  })
  await ok('what a rule says is read again as the same rule', () => {
    for (const [app, text] of [['crm', 'Si une affaire dépasse 5 000 €, programmer un appel'], ['products', 'Block a price if the margin is under 30%'], ['products', 'If Kaby lowers a price by 15% or more, ask for my approval']]) {
      const lang = /^Si /.test(text) ? 'fr' : 'en'
      const a = readRule(text, { app }).spec
      assert.deepEqual(readRule(sayRule(a, lang, 'EUR'), { app }).spec, a, text)
    }
  })

  await ok('the four settings of « To approve » become four rules, once, with the values they had', () => {
    const w = world({ had: { price: 35, stock: null, sale: true, remove: true } })
    const rows = w.act('open').rules
    assert.deepEqual(rows.map((r) => [r.origin, r.status]), [['price', 'active'], ['stock', 'paused'], ['sale', 'active'], ['remove', 'active']])
    assert.deepEqual(w.rules.four(), { price: 35, stock: null, sale: true, remove: true })
    w.rules.ensure()
    assert.equal(w.act('open').rules.length, 4)
    assert.equal(w.act('remove', { id: rows[0].id }).ok, true)
    w.rules.ensure()
    assert.equal(w.act('open').rules.length, 3, 'one a person took away stays away')
  })
  await ok('the four are said in the language of the page, until a person writes one again', () => {
    const w = world({ had: { price: 15, stock: 5, sale: true, remove: true } })
    const at = (lang, origin) => { const r = w.act('list', { lang }).rules.find((x) => x.origin === origin); return [r.title, r.card.phrase] }
    w.act('open')
    assert.deepEqual(at('fr', 'price'), ['Grosse baisse de prix', 'Si Kaby baisse un prix de 15 % ou plus, demander mon accord.'])
    assert.deepEqual(at('en', 'price'), ['Big price drop', 'If Kaby lowers a price by 15% or more, ask for my approval.'])
    assert.deepEqual(at('fr', 'sale'), ['Mise en vente', 'Avant que Kaby mette un produit en vente, demander mon accord.'])
    const { id } = w.act('list').rules.find((x) => x.origin === 'stock')
    assert.equal(w.act('rename', { id, title: 'My stock' }).ok, true)
    assert.equal(at('fr', 'stock')[0], 'My stock', 'the words of a person are never changed')
  })
  await ok('what a rule refuses names what it is about', () => {
    for (const [text, on] of [['Empêcher une affaire si son montant dépasse 50 000 €', 'deal'], ['Block a company if its yearly revenue is under €1,000', 'company']]) {
      const r = readRule(text, { app: 'crm' })
      assert.deepEqual([r.spec.on, r.guessed], [on, false], text)
    }
    assert.equal(readRule('Si le montant dépasse 5 000 €, appeler le client', { app: 'crm' }).guessed, true, 'who is called is not what it is about')
  })
  await ok('the switches of « To approve » and the rules are the same thing, both ways', async () => {
    const w = world()
    const r = w.held.source.rules
    assert.deepEqual(r.view(), { price: 20, stock: 10, sale: true, remove: true })
    r.set({ price: 50 }, NORA)
    assert.match(w.act('list').rules.find((x) => x.origin === 'price').card.phrase, /50%/)
    const sale = w.act('list').rules.find((x) => x.origin === 'sale')
    assert.equal(w.act('pause', { id: sale.id }).ok, true)
    assert.equal(r.view().sale, false)
    const mug = createRow(w.db, 'product', { title: 'Mug', status: 'live', price: 20 }, 'person').record
    const cut = await w.T.records_update.execute({ object: 'product', updates: [{ id: mug.id, values: { price: 12 } }] })
    assert.deepEqual([cut.ok, cut.updated.length], [true, 1], '40% is under the 50 asked')
  })

  await ok('« block » holds for a person, for Kaby and for several records at once; nothing is written and it is noted', async () => {
    const w = world()
    w.rule('Block a price if the margin is under 30%')
    const good = w.page({ title: 'Mug', status: 'live', price: 24, cost: 10, vat: 20 })
    assert.equal(good.ok, true, JSON.stringify(good))
    const id = good.record.id
    const no = w.page({ price: 15 }, id)
    assert.deepEqual([no.ok, no.rule?.phrase !== undefined], [false, true], JSON.stringify(no))
    assert.match(no.message, /margin/i)
    const kaby = await w.T.records_update.execute({ object: 'product', updates: [{ id, values: { price: 14 } }] })
    assert.equal(kaby.updated?.length ?? 0, 0)
    assert.equal(w.waiting().length, 0, 'what a rule prevents is not asked')
    assert.equal(w.db.get('product', id).values.price, 24)
    assert.equal(w.page({ title: 'Mug, blue' }, id).ok, true, 'the rest goes on')
    const [run] = w.runs()
    assert.deepEqual([run.outcome, run.on, run.record, run.title.startsWith('Mug')], ['blocked', 'product', id, true])
  })
  await ok('a record that was already wrong can still be put right, or changed elsewhere', () => {
    const w = world()
    const old = createRow(w.db, 'product', { title: 'Old', status: 'live', price: 12, cost: 10, vat: 20 }, 'person').record
    w.rule('Block a price if the margin is under 30%')
    assert.equal(w.page({ title: 'Old one' }, old.id).ok, true)
    assert.equal(w.page({ price: 30 }, old.id).ok, true)
  })

  await ok('« ask »: Kaby’s change waits with the words of the rule, a person’s goes through', async () => {
    const w = world()
    const rule = w.rule('If Kaby lowers a price by 5% or more, ask for my approval')
    const mug = createRow(w.db, 'product', { title: 'Mug', status: 'live', price: 20 }, 'person').record
    const r = await w.T.records_update.execute({ object: 'product', updates: [{ id: mug.id, values: { price: 18 } }] })
    assert.deepEqual([r.updated.length, r.waiting?.changes], [0, 1], JSON.stringify(r))
    const [item] = w.waiting()
    assert.match(item.why.en, /your rule: “If Kaby lowers a price by 5%/)
    assert.deepEqual(item.rules, [rule.id])
    assert.equal(w.runs()[0].outcome, 'asked')
    assert.equal(w.page({ price: 10 }, mug.id).ok, true)
  })

  await ok('« act »: done once per record, only for what is written after it was switched on, and never twice after a restart', async () => {
    const w = world()
    w.rules.tick()
    createRow(w.db, 'product', { title: 'Before', status: 'live', price: 20, stock: 2 }, 'person')
    await later()
    w.clock.at = Date.now()
    w.rule('If the stock of a product is under 5, order more')
    await later()
    const p = w.page({ title: 'Mug', status: 'live', price: 20, stock: 3 }).record
    w.clock.at = Date.now() + 1000
    assert.equal(w.rules.tick(), 1)
    assert.equal(w.rules.tick(), 0)
    assert.equal(w.page({ price: 21 }, p.id).ok, true)
    assert.equal(w.rules.tick(), 0, 'once per record')
    assert.equal(w.make().tick(), 0, 'after a restart')
    const [run] = w.runs()
    assert.deepEqual([run.outcome, run.title.includes('Mug') || run.note.includes('Mug'), run.record], ['todo', true, p.id])
    assert.equal(w.act('done', { id: run.id }).ok, true)
    assert.equal(w.runs()[0].outcome, 'done')
  })
  await ok('a file imported makes no rule act', async () => {
    const w = world()
    w.rules.tick()
    w.rule('If the price of a product is under 5 €, tell me')
    await later()
    const sign = { via: 'page', batch: 'import-1' }
    for (let i = 0; i < 60; i++) { const r = w.db.create('product', { title: 'P' + i, status: 'live', price: 1 }, 'person', sign); assert.equal(r.ok, true, JSON.stringify(r)) }
    w.clock.at = Date.now() + 1000
    assert.equal(w.rules.tick(), 0)
  })

  await ok('a rule that is on keeps its words until the change is switched on', () => {
    const w = world()
    const r = w.rule('Block a price if the margin is under 30%')
    const e = w.act('edit', { id: r.id, change: { part: 'v', i: 0, value: 50 } })
    assert.equal(e.ok, true, JSON.stringify(e))
    assert.deepEqual([e.rule.card.spec.conds[0].v, e.rule.pending.spec.conds[0].v], [30, 50])
    assert.equal(w.page({ title: 'A', status: 'live', price: 20, cost: 10, vat: 0 }).ok, true, '50% is over 30')
    assert.equal(w.act('activate', { id: r.id }).rule.pending, null)
    assert.equal(w.page({ title: 'B', status: 'live', price: 20, cost: 11, vat: 0 }).ok, false)
    w.act('pause', { id: r.id })
    assert.equal(w.page({ title: 'C', status: 'live', price: 20, cost: 11, vat: 0 }).ok, true)
    assert.equal(w.act('remove', { id: r.id }).ok, true)
  })

  await ok('Kaby writes a draft and nothing more', async () => {
    const w = world()
    const d = await w.T.rule_draft.execute({ app: 'products', phrase: 'Block a price if the margin is under 40%', lang: 'en' })
    assert.equal(d.ok, true, JSON.stringify(d))
    const row = w.act('list').rules.find((r) => r.title === d.title)
    assert.equal(row.status, 'draft')
    assert.match(w.T.rule_draft.output.render({}, d)[0].text, /does nothing yet/)
    const on = await w.T.records_update.execute({ object: 'business_rule', updates: [{ id: row.id, values: { status: 'active' } }] })
    assert.equal(w.db.get('business_rule', row.id).values.status, 'draft', JSON.stringify(on))
    const price = w.act('list').rules.find((r) => r.origin === 'price')
    await w.T.records_update.execute({ object: 'business_rule', updates: [{ id: price.id, values: { status: 'paused' } }] })
    assert.equal(w.db.get('business_rule', price.id).values.status, 'active')
    const bad = await w.T.rule_draft.execute({ app: 'products', phrase: 'It rains', lang: 'en' })
    assert.equal(bad.ok, false)
    assert.match(w.T.rule_draft.output.render({}, bad)[0].text, /^No draft/)
  })
  await ok('« guide » is read by Kaby with the tables', () => {
    const w = world()
    w.rule('Never share our costs with a customer')
    assert.deepEqual(w.rules.guide(), ['Never share our costs with a customer'])
    assert.match(renderBlock([{ id: 'x', name: 'X', objects: [] }], w.rules.guide()), /Never share our costs/)
  })

  // ── the CRM ────────────────────────────────────────────────────────────────────────────────────────────
  await ok('the CRM: a deal over 2,000 € plans one call; a rule can stop a deal; companies and contacts follow', async () => {
    const w = world({ crm: undefined })
    const file = join(w.home, 'crm-data.json')
    const door = crmDoor(file)
    const rules = makeRules({ service: w.service, paths: pathsOf(w.service.dir), file: join(w.home, 'rules.json'), crm: () => door })
    const off = publishSeam(w.service, undefined, undefined, rules.deals, w.held.call)
    try {
      const act = (op, more) => rules.act({ op, app: 'crm', lang: 'fr', ...more }, NORA)
      readCrmData(file)
      const rule = (text) => { const { card } = act('read', { text }); const r = act('create', { card, active: true }); assert.equal(r.ok, true, JSON.stringify([r, card])); return r.rule }
      const post = (deal, author = 'person') => handleCrmRequest(file, 'POST', '/kybernos/crm/deals', deal, { author })
      rule('Si une affaire dépasse 2 000 €, programmer un appel téléphonique')
      const made = handleCrmRequest(file, 'POST', '/kybernos/crm/companies', { name: 'Banque du Port' }, { author: 'person' })
      assert.equal(made.status, 200, JSON.stringify(made.body).slice(0, 300))
      const company = readCrmData(file).companies[0]
      const small = post({ title: 'Petit', amount: 2000, stage: 'Lead', odds: 20, companyId: company.id })
      assert.equal(small.status, 200, JSON.stringify(small.body).slice(0, 300))
      const calls = () => readCrmData(file).activities.filter((a) => a.source === 'plan_call')
      assert.equal(calls().length, 0, 'strictly over')
      const big = post({ title: 'Grand', amount: 2500, stage: 'Lead', odds: 20, companyId: company.id })
      assert.equal(calls().length, 1)
      assert.equal(post({ ...big.body.deal, amount: 9000 }).status, 200)
      assert.equal(calls().length, 1, 'once per deal')
      rule('Empêcher une affaire si son montant dépasse 50 000 €')
      const stop = post({ title: 'Énorme', amount: 60000, stage: 'Lead', odds: 20, companyId: company.id })
      assert.deepEqual([stop.status, stop.body.error], [409, 'rule'], JSON.stringify(stop.body))
      assert.match(stop.body.message, /50/)
      assert.equal(readCrmData(file).deals.some((d) => d.title === 'Énorme'), false)
      assert.equal(act('list').runs[0].outcome, 'blocked')
      assert.equal(listJournal(file, {}).entries?.some?.((e) => /Énorme/.test(JSON.stringify(e))) ?? false, false)
    } finally { off() }
  })
  await ok('a new sentence is read once by the model; an answer that does not hold leaves it to the grammar', async () => {
    const asked = []
    let answer = null
    const w = world({ ask: async (p) => { asked.push(p); return typeof answer === 'string' || answer === null ? answer : JSON.stringify(answer) } })
    const tell = (op, more = {}, app = 'crm') => w.rules.tell({ op, app, lang: 'fr', ...more }, NORA)
    const form = { on: 'deal', ev: 'save', conds: [{ k: 'amount', op: '>', v: 2000 }], eff: 'act', who: 'all', act: 'me passer un coup de fil', kind: 'call', search: false, unread: [] }
    const text = 'Dès qu’une affaire pèse plus de 2 000 €, il faut que je passe un coup de fil'
    answer = 'Voici : ' + JSON.stringify(form)
    const r = await tell('read', { text })
    assert.deepEqual([r.ok, r.by, r.card.missing, r.card.spec.kind, r.card.spec.conds], [true, 'model', [], 'call', [{ k: 'amount', op: '>', v: 2000 }]], JSON.stringify(r))
    assert.match(asked[0], /2 000 €/)
    assert.equal(asked[0].includes('Nora'), false)
    const made = await tell('create', { card: r.card, active: true })
    assert.equal(made.rule.status, 'active')
    await tell('list')
    await tell('tweak', { card: r.card, change: { part: 'v', i: 0, value: '3000' } })
    assert.equal(asked.length, 1, 'only a sentence costs a call')
    // a number, a field, a subject the sentence or the app does not have; not JSON; nothing
    for (const bad of [{ ...form, conds: [{ k: 'amount', op: '>', v: 5000 }] }, { ...form, conds: [{ k: 'price', op: '>', v: 2000 }] }, { ...form, on: 'product' }, { ...form, conds: [{ n: 'stage', v: 'Nope' }] }, { ...form, act: '' }, { ...form, eff: 'delete' }, 'no', null]) {
      answer = bad
      const g = await tell('read', { text: 'Si une affaire dépasse 2 000 €, programmer un appel' })
      assert.deepEqual([g.ok, g.by, g.card.spec.conds[0].v], [true, 'grammar', 2000], JSON.stringify([bad, g]))
    }
    // what the form cannot say keeps the rule from being switched on
    answer = { ...form, unread: ['sauf en août'] }
    const part = await tell('read', { text: text + ', sauf en août' })
    assert.deepEqual([part.by, part.card.missing], ['model', ['words']])
    assert.equal((await tell('create', { card: part.card, active: true })).error, 'incomplete')
    answer = form
    const mute = await tell('read', { text: 'Si une affaire dépasse 2 000 € sauf en août, me prévenir' })
    assert.deepEqual([mute.by, mute.card.knot], ['grammar', 'except'], 'an exception the model dropped without a word')
    // a short answer the grammar understands costs nothing
    const n0 = asked.length
    assert.equal((await tell('read', { text: '3500', card: r.card })).card.spec.conds[0].v, 3500)
    assert.equal(asked.length, n0)
    // a rule that is on keeps its version while the new sentence waits
    answer = { ...form, conds: [{ k: 'amount', op: '>=', v: 4000 }] }
    const e = await tell('edit', { id: made.rule.id, text: 'Une affaire de 4 000 € ou plus mérite que je passe un coup de fil' })
    assert.deepEqual([e.by, e.rule.card.spec.conds[0].v, e.rule.pending.spec.conds[0].v], ['model', 2000, 4000], JSON.stringify(e))
    assert.equal(readAnswer(JSON.stringify({ ...form, conds: [{ k: 'amount', op: '>', v: 2000 }] }), 'plus de deux mille euros', { app: 'crm' })?.spec.conds[0].v, 2000)
    assert.match(rulePrompt('x', { app: 'products', words: { product: { category: [{ key: 'soap', label: 'Savon' }] } } }), /"soap":"Savon"/)
  })
  await ok('one question to the model: its text, or null when it is absent, fails or is too slow', async () => {
    const on = (stream, ms) => makeAskOnce({ get: (k) => ({ llm: { stream }, agentDefaultModel: { currentSelection: () => ({ provider: 'p', model: 'm' }) } })[k], purpose: 't', ms })('hello')
    assert.equal(await on(async function * () { yield { type: 'text-delta', text: 'a' }; yield { type: 'text-delta', text: 'b' }; yield { type: 'finish', reason: { kind: 'stop' } } }), 'ab')
    assert.equal(await on(async function * () { yield { type: 'text-delta', text: 'a' }; yield { type: 'finish', reason: { kind: 'error' } } }), null)
    assert.equal(await on(() => { throw new Error('down') }), null)
    assert.equal(await on(async function * () { await new Promise(() => {}) }, 30), null)
    assert.equal(await makeAskOnce({ get: () => { throw new Error('none') }, purpose: 't' })('hello'), null)
  })
  console.log(`\n${count} checks passed`)
} finally { rmSync(root, { recursive: true, force: true }) }
