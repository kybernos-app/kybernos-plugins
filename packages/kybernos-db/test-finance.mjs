// Invoicing, Expenses, Bank and VAT on real SQLite: what an invoice is worth, what each gesture writes, and what it refuses. A small design studio.
//
//   node packages/kybernos-db/test-finance.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { makeApi } from './api.mjs'
import { makeService } from './agent/service.mjs'
import { booksOf, fecOf } from './core/books.mjs'
import { cents, monthOf, nextTime } from './core/money.mjs'
import { readAmount, readDate, readStatement } from './core/statement.mjs'
import { plusDays } from './core/supply.mjs'
import { act } from './modules/acts.mjs'
import { changeRow, createRow, removeRow, restoreRow } from './modules/appointments.mjs'
import { readMoney } from './modules/finance.mjs'
import { pathsOf } from './modules/host.mjs'
import { MONEY, installShipped, shippedManifest } from './modules/shipped.mjs'
import { installModule } from './modules/engine.mjs'
import { validateModule } from './modules/spec.mjs'
import { hereToday } from './modules/supply.mjs'

const root = mkdtempSync(join(tmpdir(), 'kb-money-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
const good = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const code = (r) => { assert.equal(r.ok, false, JSON.stringify(r)); return r.code }
const TODAY = hereToday()
const Y = TODAY.slice(0, 4)
const FILE = [{ name: 'receipt.pdf', size: 3, type: 'application/pdf', hash: 'a'.repeat(64) }]
let n = 0

function office ({ modules = MONEY, lang = 'en', company = true } = {}) {
  const service = makeService({ dir: join(root, 'w' + n++) })
  let on
  for (const id of modules) on = good(installShipped(service, { id, lang, snapshots: pathsOf(service.dir).snapshots }))
  const db = service.byId(on.db).db
  const add = (o, v) => createRow(db, o, v, 'person')
  const id = (o, v) => good(add(o, v)).record.id
  const get = (o, i) => db.get(o, i).values
  const set = (o, i, v) => changeRow(db, o, i, v, 'person')
  const go = (op, about = {}) => act(db, { op, ...about }, 'person', {})
  const M = () => readMoney(db)
  if (company) id('own_company', { title: 'Rivage', address: '12 quai Imaginaire\n44000 Nantes', siren: '900 000 000' })
  const tax = (rate) => db.list('tax').find((t) => t.values.rate === rate).id
  const client = (name = 'North Workshop', more = {}) => id('contact', { name, kind: 'company', address: '14 rue des Essais\n59000 Lille', siren: '900000001', ...more })
  const draft = (contact, lines = [[4, 600]], more = {}) => { const i = id('invoice', { title: '', contact, ...more }); for (const [quantity, price, rate, discount] of lines) id('invoice_line', { title: 'Advice', invoice: i, quantity, price, ...(rate === undefined ? {} : { tax: tax(rate) }), ...(discount ? { discount } : {}) }); return i }
  const issue = (...a) => { const i = draft(...a); good(go('invoice_issue', { id: i })); return i }
  const line = (title, amount, more = {}) => id('bank_line', { title, amount, date: TODAY, ...more })
  return { service, db, add, id, get, set, go, M, tax, client, draft, issue, line }
}

test('each module goes in alone, with the company and the rates it needs', () => {
  for (const id of MONEY) {
    const o = office({ modules: [id], lang: 'fr', company: false })
    const on = o.db.modules().filter((m) => m.state === 'active').map((m) => m.id)
    assert.ok(on.includes(id) && on.includes('finance'))
    assert.deepEqual(MONEY.filter((m) => on.includes(m)), [id])
    assert.equal(o.db.list('tax').length, 6)
    assert.equal(o.db.count('payment'), 0)
  }
})

test('an invoice: its totals, its number, and nothing changes after', () => {
  const o = office()
  const c = o.client()
  const i = o.draft(c, [[4, 600], [3, 24, 5.5, 10]])
  assert.deepEqual([o.get('invoice', i).subtotal, o.get('invoice', i).vat, o.get('invoice', i).total, o.get('invoice', i).status], [2464.8, 483.56, 2948.36, 'draft'])
  assert.equal(o.get('invoice', i).title, 'Draft')
  assert.equal(o.get('invoice', i).due_date, plusDays(TODAY, 30))
  assert.equal(good(o.go('invoice_issue', { id: i })).title, `FAC-${Y}-0001`)
  const v = o.get('invoice', i)
  assert.deepEqual([v.status, v.left, JSON.parse(v.frozen).to.name], ['sent', 2948.36, 'North Workshop'])
  for (const r of [o.set('invoice', i, { subject: 'x' }), o.set('invoice', i, { contact: o.client('Other') }), o.add('invoice_line', { title: 'x', invoice: i, quantity: 1, price: 1 }), o.set('invoice_line', o.M().linesOf(i)[0].id, { price: 1 }), removeRow(o.db, 'invoice', i, 'person'), removeRow(o.db, 'invoice_line', o.M().linesOf(i)[0].id, 'person')]) assert.equal(code(r), 'issued')
  assert.equal(code(o.go('invoice_issue', { id: i })), 'issued')
  // the company moves, the invoice keeps what it said
  good(o.set('own_company', o.db.list('own_company')[0].id, { address: 'elsewhere' }))
  assert.match(JSON.parse(o.get('invoice', i).frozen).from.address, /Imaginaire/)
})

test('a number is never typed, never twice, and follows the first one the company asked for', () => {
  const o = office({ lang: 'fr' })
  good(o.set('own_company', o.db.list('own_company')[0].id, { invoice_first: 146, credit_prefix: 'A{Y}{M}-' }))
  const c = o.client()
  const a = o.issue(c)
  const gone = o.draft(c)
  good(removeRow(o.db, 'invoice', gone, 'person'))
  const b = o.issue(c)
  assert.deepEqual([o.get('invoice', a).title, o.get('invoice', b).title], [`FAC-${Y}-0146`, `FAC-${Y}-0147`])
  assert.equal(code(o.set('invoice', o.draft(c), { title: 'FAC-1' })), 'by_gesture')
  assert.equal(code(o.add('invoice', { title: 'x', contact: c, status: 'paid' })), 'by_gesture')
  assert.equal(code(o.set('invoice', o.draft(c), { total: 1 })), 'by_gesture')
  const credit = good(o.go('invoice_credit', { id: a }))
  assert.equal(credit.title, `A${TODAY.slice(0, 7).replace('-', '')}-0001`)
  // an older date than the last invoice takes today's: the numbers follow the dates
  const old = o.draft(c, [[1, 10]], { issue_date: plusDays(TODAY, -5), due_date: plusDays(TODAY, 5) })
  good(o.go('invoice_issue', { id: old }))
  assert.deepEqual([o.get('invoice', old).issue_date, o.get('invoice', old).due_date], [TODAY, plusDays(TODAY, 10)])
})

test('what stops an invoice', () => {
  const o = office({ company: false })
  const c = o.client('No address', { address: null })
  const i = o.id('invoice', { title: '', contact: c })
  const r = o.go('invoice_issue', { id: i })
  assert.deepEqual([code(r), r.checks], ['not_ready', ['company', 'address', 'no_line']])
  assert.equal(code(o.set('contact', c, { siren: '123' })), 'siren')
  good(o.set('contact', c, { siren: '900 000 001 00012' }))
  assert.equal(o.get('contact', c).siren, '900000001')
  assert.equal(code(o.set('invoice', i, { due_date: plusDays(TODAY, -40) })), 'dates')
  assert.equal(code(o.add('invoice_line', { title: 'x', invoice: i, quantity: 1, price: -3 })), 'invalid')
})

test('payments: in part, on several invoices, too much, taken away and brought back', () => {
  const o = office()
  const c = o.client()
  const [a, b] = [o.issue(c, [[1, 100]]), o.issue(c, [[1, 200]])]
  good(o.go('pay', { parts: [{ k: 'invoice', id: a, amount: 50 }] }))
  assert.deepEqual([o.get('invoice', a).left, o.get('invoice', a).status], [70, 'partial'])
  assert.equal(code(o.go('pay', { parts: [{ k: 'invoice', id: a, amount: 71 }] })), 'too_much')
  const p = good(o.go('pay', { parts: [{ k: 'invoice', id: a, amount: 70 }, { k: 'invoice', id: b, amount: 240 }], amount: 330, method: 'check' }))
  assert.equal(p.ahead, 20)
  assert.deepEqual([a, b].map((x) => o.get('invoice', x).status), ['paid', 'paid'])
  assert.equal(code(o.set('payment', p.id, { amount: 5 })), 'fixed')
  good(o.set('payment', p.id, { notes: 'cheque 12' }))
  assert.equal(code(o.add('payment_part', { title: 'x', payment: p.id, amount: 1 })), 'by_gesture')
  // the advance pays something else
  const d = o.issue(c, [[1, 10]])
  assert.equal(code(o.go('pay_assign', { payment: p.id, parts: [{ k: 'invoice', id: d, amount: 12 }, { k: 'invoice', id: d, amount: 1 }] })), 'twice')
  good(o.go('pay_assign', { payment: p.id, parts: [{ k: 'invoice', id: d, amount: 12 }] }))
  assert.equal(o.get('invoice', d).status, 'paid')
  good(removeRow(o.db, 'payment', p.id, 'person'))
  assert.deepEqual([a, b, d].map((x) => o.get('invoice', x).left), [70, 240, 12])
  good(restoreRow(o.db, 'payment', p.id, 'person'))
  assert.deepEqual([a, b, d].map((x) => o.get('invoice', x).left), [0, 0, 0])
  good(removeRow(o.db, 'payment', p.id, 'person'))
  good(o.go('pay', { parts: [{ k: 'invoice', id: b, amount: 240 }] }))
  assert.equal(code(restoreRow(o.db, 'payment', p.id, 'person')), 'paid')
  assert.equal(o.db.get('payment', p.id).deleted === null, false)
  good(o.go('pay_failed', { id: o.M().parts('invoice', b)[0].payment }))
  assert.equal(o.get('invoice', b).left, 240)
  good(o.go('pay', { parts: [{ k: 'invoice', id: b, amount: 1 }], ref: 'pi_1' }))
  assert.equal(code(o.go('pay', { parts: [{ k: 'invoice', id: b, amount: 1 }], ref: 'pi_1' })), 'twice')
})

test('a deposit is taken off the invoice, a credit note gives back what was paid in excess', () => {
  const o = office()
  const c = o.client()
  const i = o.draft(c, [[1, 1000]])
  const d = good(o.go('invoice_deposit', { id: i, percent: 30 })).id
  assert.equal(code(o.go('invoice_deposit', { id: i, percent: 80 })), 'too_much')
  assert.equal(good(o.go('invoice_issue', { id: d })).title, `AC-${Y}-0001`)
  assert.equal(o.get('invoice', d).total, 360)
  assert.equal(code(removeRow(o.db, 'invoice', i, 'person')), 'has_deposit')
  good(o.go('invoice_issue', { id: i }))
  assert.deepEqual([o.get('invoice', i).total, o.get('invoice', i).left], [1200, 840])
  assert.equal(code(o.go('invoice_credit', { id: d })), 'deposit_used')
  good(o.go('pay', { parts: [{ k: 'invoice', id: d, amount: 360 }, { k: 'invoice', id: i, amount: 840 }] }))
  const l = o.M().linesOf(i)[0].id
  assert.equal(code(o.go('invoice_credit', { id: i, lines: [{ line: l, quantity: 2 }] })), 'too_much')
  const k = good(o.go('invoice_credit', { id: i, lines: [{ line: l, quantity: 0.25 }], why: 'Late' }))
  assert.deepEqual([o.get('invoice', k.id).total, k.back, o.get('invoice', i).left, o.get('invoice', i).status], [-300, 300, 0, 'paid'])
  good(o.go('pay', { parts: [{ k: 'invoice', id: k.id, amount: 300 }] }))
  assert.equal(o.db.list('payment').at(-1).values.direction, 'out')
  assert.equal(code(o.go('pay', { parts: [{ k: 'invoice', id: k.id, amount: 1 }] })), 'too_much')
  const rest = good(o.go('invoice_credit', { id: i }))
  assert.equal(o.get('invoice', rest.id).total, -900)
  assert.equal(code(o.go('invoice_credit', { id: i })), 'empty')
})

test('a deposit that was cancelled counts for nothing', () => {
  const o = office()
  const i = o.draft(o.client(), [[1, 1000]])
  const d = good(o.go('invoice_deposit', { id: i, percent: 30 })).id
  good(o.go('invoice_issue', { id: d }))
  good(o.go('invoice_credit', { id: d }))
  good(o.go('invoice_issue', { id: i }))
  assert.equal(o.get('invoice', i).left, 1200)
})

test('another currency, another country, another rate', () => {
  const o = office()
  const c = o.client('Galerie Leman', { country: 'world' })
  const i = o.draft(c, [[1, 2400]], { currency: 'chf' })
  assert.equal(o.M().linesOf(i)[0].rate, 0)
  assert.deepEqual(o.go('invoice_issue', { id: i }).checks, ['rate'])
  good(o.set('invoice', i, { rate: 1.07 }))
  good(o.go('invoice_issue', { id: i }))
  assert.equal(o.get('invoice', i).total, 2568)
  assert.match(JSON.parse(o.get('invoice', i).frozen).notes[0], /outside France/)
  // the draft follows its customer, then its rate
  const j = o.draft(o.client(), [[1, 100]])
  good(o.set('invoice', j, { contact: c }))
  assert.equal(o.get('invoice', j).vat, 0)
  const k = o.draft(o.client(), [[1, 100]])
  good(o.set('tax', o.tax(20), { rate: 21 }))
  assert.equal(o.get('invoice', k).total, 121)
})

test('subscriptions: one invoice for each period that has come, the 31st kept in mind', () => {
  assert.deepEqual([nextTime('2027-01-31', 'month'), nextTime('2027-02-28', 'month', '2000-01-31'), nextTime('2027-11-30', 'quarter', '2000-01-31'), nextTime('2024-02-29', 'year')], ['2027-02-28', '2027-03-31', '2028-02-29', '2025-02-28'])
  const o = office()
  const s = o.id('subscription', { title: 'Care', contact: o.client(), amount: 600, next_date: plusDays(TODAY, -40) })
  const r = good(o.go('sub_due'))
  assert.equal(r.made.length, 2)
  assert.deepEqual(r.made.map((i) => [o.get('invoice', i).status, o.get('invoice', i).total, o.get('invoice', i).subscription]), [['draft', 720, s], ['draft', 720, s]])
  assert.ok(o.get('subscription', s).next_date > TODAY)
  assert.equal(good(o.go('sub_due')).made.length, 0)
  assert.match(good(o.go('sub_bill', { id: s, issue: true })).title, /-0001$/)
  good(o.set('subscription', s, { status: 'paused' }))
  assert.equal(code(o.go('sub_bill', { id: s })), 'not_active')
})

test('an invoice to pay: its amounts, its double, its approval', () => {
  const o = office()
  const c = o.client('Hebergeo')
  const b = o.id('supplier_invoice', { title: 'HB-77', contact: c, total: 89.9, vat: 14.98 })
  assert.deepEqual([o.get('supplier_invoice', b).subtotal, o.get('supplier_invoice', b).left, o.get('supplier_invoice', b).status], [74.92, 89.9, 'check'])
  assert.equal(code(o.add('supplier_invoice', { title: 'hb 77'.replace(' ', '-'), contact: c, total: 1 })), 'twice')
  good(o.go('bill_ok', { id: b }))
  assert.equal(code(o.set('supplier_invoice', b, { total: 5 })), 'accepted')
  good(o.set('supplier_invoice', b, { category: 'tools' }))
  good(o.go('pay', { parts: [{ k: 'supplier_invoice', id: b, amount: 89.9 }] }))
  assert.equal(o.get('supplier_invoice', b).status, 'paid')
  assert.equal(code(o.go('bill_dispute', { id: b })), 'wrong_state')
})

test('an invoice to pay is compared with what was ordered and received', () => {
  const o = office({ modules: ['purchases', ...MONEY] })
  const c = o.client('Vidal')
  const p = o.id('product', { title: 'Oak table', product_type: 'goods', vat: 20, status: 'live' })
  const order = o.id('purchase_order', { title: '', contact: c })
  const l = o.id('purchase_line', { title: '', order, product: p, quantity: 3, price: 360 })
  good(o.go('order_send', { id: order }))
  const number = o.get('purchase_order', order).title
  // paid ahead, before any invoice
  good(o.go('pay', { parts: [{ k: 'order', id: number, amount: 288 }] }))
  assert.equal(code(o.go('bill_order', { order: number, title: 'V-1' })), 'empty')
  good(o.go('order_receive', { id: order, lines: [{ line: l, accepted: 2 }] }))
  const b = good(o.go('bill_order', { order: number, title: 'V-1' })).id
  assert.deepEqual([o.get('supplier_invoice', b).total, o.get('supplier_invoice', b).left], [864, 576])
  const x = o.db.list('supplier_invoice_line')[0].id
  good(o.set('supplier_invoice_line', x, { quantity: 3 }))
  const r = o.go('bill_ok', { id: b })
  assert.deepEqual([code(r), r.gaps[0].got, r.gaps[0].billed], ['gap', 2, 3])
  good(o.go('bill_ok', { id: b, anyway: true }))
  good(o.go('pay', { parts: [{ k: 'supplier_invoice', id: b, amount: 576 }] }))
  assert.equal(o.get('supplier_invoice', b).status, 'paid')
})

test('the invoice of an order of Sales is before tax, and is made once', () => {
  const o = office({ modules: ['sales', ...MONEY] })
  const c = o.client()
  const p = o.id('product', { title: 'Book', product_type: 'goods', price: 21.1, vat: 5.5, status: 'live' })
  const order = o.id('orders', { title: '#1001', contact: c })
  o.id('order_line', { title: 'Book', order, product: p, quantity: 2, price: 21.1 })
  const i = good(o.go('invoice_order', { order })).id
  assert.deepEqual([o.get('invoice', i).subtotal, o.get('invoice', i).total, o.get('invoice', i).order], [40, 42.2, '#1001'])
  assert.equal(code(o.go('invoice_order', { order })), 'twice')
  assert.equal(o.get('invoice', i).sales_order_id, order)
  assert.equal(code(o.set('invoice', i, { sales_order_id: null })), 'by_gesture')
  good(o.set('orders', order, { title: 'Revised' }))
  const replay = o.go('invoice_order', { order })
  assert.equal(code(replay), 'twice')
  assert.equal(replay.invoice, i)
  const other = o.id('orders', { title: '#1001', contact: c })
  o.id('order_line', { title: 'Book', order: other, product: p, quantity: 1, price: 21.1 })
  assert.notEqual(good(o.go('invoice_order', { order: other })).id, i)
})

function olderOffice () {
  const o = office({ modules: ['sales', 'expenses'] })
  const old = structuredClone(shippedManifest('invoicing'))
  old.version = '1.0.0'
  const table = old.objects.find(x => x.key === 'invoice')
  table.fields = table.fields.filter(f => f.key !== 'sales_order_id')
  const snapshots = pathsOf(o.service.dir).snapshots
  const module = good(validateModule(old, o.db.objects(), { lang: 'en' })).resolved
  good(installModule({ db: o.db, module, snapshots: snapshots('legacy'), source: 'shipped' }))
  return { o, snapshots }
}

for (const mode of ['legacy', 'upgraded', 'current']) for (const edit of ['move', 'delete', 'restore']) {
  test(`order provenance ${edit} ${mode}`, () => {
    const { o, snapshots } = mode === 'current' ? { o: office({ modules: ['sales', 'invoicing'] }) } : olderOffice()
    const contact = o.client(), product = o.id('product', { title: 'Book', price: 12, status: 'live' })
    const order = o.id('orders', { title: 'Sale', contact })
    const invoice = () => o.go('invoice_order', { order })
    o.id('order_line', { order, product, quantity: 1, price: 12 })
    const first = good(invoice()).id
    const line = o.M().linesOf(first)[0].id
    good(o.set('orders', order, { title: 'Renamed' }))
    if (mode === 'upgraded') good(installShipped(o.service, { id: 'invoicing', snapshots }))
    let expected = first
    if (edit === 'restore') {
      good(removeRow(o.db, 'invoice', first, 'person'))
      good(restoreRow(o.db, 'invoice', first, 'person'))
      good(removeRow(o.db, 'invoice', first, 'person'))
      expected = good(invoice()).id
      assert.equal(code(restoreRow(o.db, 'invoice', first, 'person')), 'twice')
      assert.equal(o.db.list('invoice').length, 1)
      assert.equal(o.M().linesOf(first).length, 0)
    } else {
      const result = edit === 'delete' ? removeRow(o.db, 'invoice_line', line, 'person') : o.set('invoice_line', line, { invoice: o.draft(o.client('Other')) })
      if (mode === 'current') good(result)
      else {
        assert.equal(code(result), 'order_source')
        assert.equal(o.M().linesOf(first)[0].id, line)
      }
    }
    const replay = invoice()
    assert.deepEqual([replay.code, replay.invoice === expected], ['twice', true])
    assert.deepEqual(o.db.verify().problems, [])
  })
}

test('older invoicing: a custom order field neither claims an order nor gets overwritten', () => {
  const { o, snapshots } = olderOffice()
  good(o.db.addField('invoice', { key: 'sales_order_id', type: 'text', label: 'Custom' }, 'person'))
  const contact = o.client(), product = o.id('product', { title: 'Book', price: 12, status: 'live' })
  const order = o.id('orders', { title: 'Sale', contact })
  for (let i = 0; i < 2; i++) o.id('order_line', { order, product, quantity: 1, price: 12 })
  const unrelated = o.draft(contact)
  good(o.set('invoice', unrelated, { sales_order_id: order }))
  const first = good(o.go('invoice_order', { order })).id
  const [a, b] = o.M().linesOf(first)
  good(removeRow(o.db, 'invoice_line', a.id, 'person'))
  assert.equal(code(removeRow(o.db, 'invoice_line', b.id, 'person')), 'order_source')
  good(restoreRow(o.db, 'invoice_line', a.id, 'person'))
  assert.equal(code(installShipped(o.service, { id: 'invoicing', snapshots })), 'field_collision')
  assert.equal(o.get('invoice', unrelated).sales_order_id, order)
  assert.equal(o.go('invoice_order', { order }).invoice, first)
  assert.deepEqual(o.db.verify().problems, [])
})

test('legacy order labels: guard historical pairs without assigning IDs or mixing customers', () => {
  const o = office({ modules: ['sales', 'invoicing'] })
  const a = o.client(), b = o.client('Other'), product = o.id('product', { title: 'Book', price: 12, status: 'live' })
  const order = o.id('orders', { title: 'First', contact: a })
  o.id('order_line', { order, product, quantity: 1, price: 12 })
  const old = o.draft(a, [[1, 12]], { order: 'First' })
  good(o.set('orders', order, { title: 'Second', contact: b }))
  const invoice = () => o.go('invoice_order', { order })
  const blocked = invoice()
  assert.equal(code(blocked), 'twice')
  assert.equal(blocked.invoice, undefined)
  good(removeRow(o.db, 'invoice', old, 'person'))
  o.draft(a, [[1, 12]], { order: 'Second' })
  const replacement = good(invoice()).id
  assert.equal(code(restoreRow(o.db, 'invoice', old, 'person')), 'twice')
  assert.equal(invoice().invoice, replacement)
  assert.deepEqual(o.db.verify().problems, [])
})

test('older invoicing: preserve drafts and order provenance through a snapshot upgrade', () => {
  const { o, snapshots } = olderOffice()
  const contact = o.client(), product = o.id('product', { title: 'Book', price: 12, status: 'live' })
  const order = o.id('orders', { title: 'Sale', contact })
  o.id('order_line', { order, product, quantity: 1, price: 12 })
  const legacy = o.draft(contact, [[1, 12]], { order: 'Sale' })
  const blocked = o.go('invoice_order', { order })
  assert.equal(code(blocked), 'twice')
  assert.equal(blocked.invoice, undefined)
  const other = o.id('orders', { title: 'Second', contact })
  o.id('order_line', { order: other, product, quantity: 1, price: 12 })
  const draft = good(o.go('invoice_order', { order: other })).id
  good(o.set('orders', other, { title: 'Renamed' }))
  assert.equal(code(installShipped(o.service, { id: 'invoicing' })), 'snapshot')
  const upgrade = () => installShipped(o.service, { id: 'invoicing', snapshots })
  assert.deepEqual(good(upgrade()).upgraded, { from: '1.0.0', to: '1.1.0' })
  assert.equal(good(upgrade()).upgraded, undefined)
  assert.equal(o.get('invoice', legacy).order, 'Sale')
  assert.equal(o.go('invoice_order', { order: other }).invoice, draft)
  assert.deepEqual(o.db.verify().problems, [])
})

test('expenses: a receipt, an answer, a payment back, an invoice to the customer', () => {
  const o = office()
  const c = o.client()
  const e = o.id('expense', { title: 'Rail Ouest', amount: 118, vat: 10.73, who: 'Yanis', paid_with: 'own', rebill: c })
  assert.equal(o.get('expense', e).status, 'incomplete')
  assert.equal(code(o.go('expense_ok', { id: e })), 'no_receipt')
  good(o.set('expense', e, { receipt: FILE }))
  assert.equal(o.get('expense', e).status, 'todo')
  assert.equal(code(o.set('expense', e, { status: 'ok' })), 'by_gesture')
  assert.equal(code(o.set('expense', e, { vat: 200 })), 'invalid')
  good(o.go('expense_ok', { id: e }))
  assert.equal(o.get('expense', e).status, 'repay')
  assert.equal(code(o.set('expense', e, { amount: 5 })), 'approved')
  const f = o.id('expense', { title: 'Taxi', amount: 24, who: 'Yanis', paid_with: 'own' })
  good(o.go('expense_ok', { id: f, anyway: true }))
  const p = good(o.go('expense_repay', { ids: [e, f] }))
  assert.deepEqual([o.get('payment', p.id).amount, o.get('expense', e).status, o.get('expense', f).status], [142, 'repaid', 'repaid'])
  assert.equal(code(o.go('expense_reopen', { id: e })), 'paid')
  good(removeRow(o.db, 'payment', p.id, 'person'))
  assert.equal(o.get('expense', e).status, 'repay')
  const i = o.draft(c)
  good(o.go('invoice_expenses', { id: i, expenses: [e] }))
  assert.equal(code(o.go('invoice_expenses', { id: i, expenses: [e] })), 'twice')
  good(o.go('invoice_issue', { id: i }))
  assert.equal(o.get('expense', e).billed, `FAC-${Y}-0001`)
  const j = o.draft(c)
  good(o.go('invoice_expenses', { id: j, expenses: [f] }))
  good(removeRow(o.db, 'invoice', j, 'person'))
  assert.equal(o.get('expense', f).billed, null)
  const g = o.id('expense', { title: 'Spa', amount: 90, who: 'Yanis' })
  good(o.go('expense_refuse', { id: g, why: 'Not for work' }))
  assert.equal(code(o.go('pay', { parts: [{ k: 'expense', id: g, amount: 90 }] })), 'not_approved')
})

test('statements: the ways a bank writes them', () => {
  assert.deepEqual(['1 234,56', '-1.234,56', '1,234.56', '(12.00)', '12,00-', '1.234', '+5', 'abc', '−3,5'].map(readAmount), [1234.56, -1234.56, 1234.56, -12, -12, 1234, 5, null, -3.5])
  assert.deepEqual([readDate('13/02/2027'), readDate('02/13/2027', false), readDate('20270213120000'), readDate('31/02/2027'), readDate('3.2.27')], ['2027-02-13', '2027-02-13', '2027-02-13', null, '2027-02-03'])
  const a = good(readStatement('Compte 001;;;\nDate opération;Libellé;Débit;Crédit;Solde\n02/12/2026;"VIR ""NORD""; NOV";;2 880,00;5 000,00\n03/12/2026;PRLV HEBERGEO;89,90;;4 910,10\n;Total;;;'))
  assert.deepEqual([a.lines, a.balance, a.seen, a.skipped], [[{ date: '2026-12-02', title: 'VIR "NORD"; NOV', amount: 2880 }, { date: '2026-12-03', title: 'PRLV HEBERGEO', amount: -89.9 }], 4910.1, '2026-12-03', 1])
  assert.deepEqual(good(readStatement('Date,Description,Amount\n12/25/2026,Coffee,-3.50\n01/02/2026,Client,10')).lines.map((l) => l.date), ['2026-12-25', '2026-01-02'])
  const x = good(readStatement('OFXHEADER:100\n<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203<TRNAMT>-89.90<FITID>A1<NAME>PRLV HEBERGEO</STMTTRN><LEDGERBAL><BALAMT>10.5<DTASOF>20261203</LEDGERBAL></OFX>'))
  assert.deepEqual([x.lines[0], x.balance], [{ date: '2026-12-03', title: 'PRLV HEBERGEO', amount: -89.9, key: 'A1' }, 10.5])
  const k = good(readStatement('<Document><BkToCstmrStmt><Stmt><Acct><Id><IBAN>FR001</IBAN></Id></Acct><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">50.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Dt><Dt>2026-12-04</Dt></Dt></Bal><Ntry><Amt Ccy="EUR">12.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><BookgDt><Dt>2026-12-04</Dt></BookgDt><AcctSvcrRef>R9</AcctSvcrRef><NtryDtls><TxDtls><RmtInf><Ustrd>Rent &amp; costs</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry></Stmt></BkToCstmrStmt></Document>'))
  assert.deepEqual([k.lines[0], k.iban, k.balance, k.seen], [{ date: '2026-12-04', title: 'Rent & costs', amount: -12, key: 'R9' }, 'FR001', 50, '2026-12-04'])
  assert.equal(readStatement('hello').code, 'unread')
  assert.equal(readStatement('a;b;c\n1;2;3').code, 'no_columns')
})

test('a statement given twice adds nothing, the same coffee twice is two transactions', () => {
  const o = office()
  const lines = [{ date: TODAY, title: 'CB COFFEE', amount: -3 }, { date: TODAY, title: 'CB COFFEE', amount: -3 }, { date: TODAY, title: 'VIR NORD', amount: 10, key: 'k1' }]
  const r = good(o.go('bank_import', { lines, balance: 100, bank: 'My bank' }))
  assert.deepEqual([r.added, r.skipped], [3, 0])
  assert.deepEqual([o.db.list('bank_account')[0].values.title, o.db.list('bank_account')[0].values.balance], ['My bank', 100])
  const s = good(o.go('bank_import', { lines: [...lines, { date: TODAY, title: 'NEW', amount: 1 }] }))
  assert.deepEqual([s.added, s.skipped], [1, 3])
  assert.equal(code(o.go('bank_import', { lines: [{ date: 'x', title: 'a', amount: 1 }] })), 'invalid')
  assert.equal(o.db.count('bank_line'), 4)
})

test('matching: the number, the name, several at once, what was already noted, and undoing it', () => {
  const o = office()
  const [nord, iris, leman] = [o.client('Atelier Nord'), o.client('Maison Iris'), o.client('Galerie Leman')]
  const [a, b, c, d] = [o.issue(nord, [[2, 600]]), o.issue(nord, [[1, 900]]), o.issue(iris, [[1, 1850]]), o.issue(leman, [[1, 50]])]
  const both = o.line('VIR INST ATELIER NORD DECEMBRE', 2520)
  const cited = o.line(`VIR MAISON IRIS REF FAC ${Y} 0003`, 1000)
  const other = o.line('VIR M DUPONT', 60)
  const none = o.line('VIR M MARTIN', 77)
  const m = (l) => o.M().matchOf({ ...o.get('bank_line', l), id: l })
  assert.deepEqual([m(both).why, m(both).parts.length, m(cited).why, m(cited).sure, m(other).why, m(other).sure, m(none)], ['adding', 2, 'number_part', true, 'amount_only', false, null])
  assert.equal(good(o.go('bank_match_all')).made.length, 2)
  assert.deepEqual([a, b, c, d].map((i) => o.get('invoice', i).left), [0, 0, 1220, 60])
  assert.equal(code(o.go('bank_match', { id: none })), 'no_match')
  good(o.go('bank_match', { id: none, category: 'income' }))
  assert.equal(code(o.set('bank_line', both, { amount: 1 })), 'matched')
  const made = o.get('bank_line', both).payments[0]
  assert.equal(code(removeRow(o.db, 'payment', made, 'person')), 'matched')
  good(o.go('bank_undo', { id: both }))
  assert.deepEqual([o.get('invoice', a).left, o.db.get('payment', made).deleted === null, o.get('bank_line', both).payments], [1440, false, null])
  // noted by hand before the bank shows it: confirmed, not counted twice
  const p = good(o.go('pay', { parts: [{ k: 'invoice', id: a, amount: 1440 }] })).id
  const l = o.line('VIREMENT NORD', 1440)
  assert.deepEqual([m(l).why, m(l).payments], ['known', [p]])
  good(o.go('bank_match', { id: l }))
  assert.deepEqual([o.get('payment', p).status, o.db.count('payment'), o.get('invoice', a).left], ['cleared', 2, 0])
  good(o.go('bank_undo', { id: l }))
  assert.deepEqual([o.get('payment', p).status, o.get('invoice', a).left], ['pending', 0])
  assert.equal(code(o.go('bank_match', { id: other, parts: [{ k: 'invoice', id: b, amount: 100 }] })), 'too_much')
})

test('matching what goes out: a supplier, an expense, a person paid back, bank fees', () => {
  const o = office()
  const c = o.client('Regie des Tilleuls')
  const b = o.id('supplier_invoice', { title: 'QT-12', contact: c, total: 1140, vat: 190 })
  const e = o.id('expense', { title: 'Pixelgrid', amount: 29, receipt: FILE })
  const y = o.id('expense', { title: 'Rail Ouest', amount: 118, who: 'Yanis Morel', paid_with: 'own', receipt: FILE })
  good(o.go('expense_ok', { id: y }))
  const l = [o.line('PRLV REGIE DES TILLEULS LOYER', -1140), o.line('CB PIXELGRID', -29), o.line('VIR YANIS MOREL', -118), o.line('FRAIS DE TENUE DE COMPTE', -12)]
  const m = (x) => o.M().matchOf({ ...o.get('bank_line', x), id: x })
  // not approved yet: proposed, not sure
  assert.deepEqual(l.map((x) => m(x).why), ['name_amount', 'expense_card', 'pay_back', 'label'])
  assert.deepEqual(l.map((x) => m(x).sure), [false, true, true, true])
  good(o.go('bill_ok', { id: b }))
  assert.equal(good(o.go('bank_match_all')).made.length, 4)
  assert.deepEqual([o.get('supplier_invoice', b).status, o.get('expense', y).status, o.get('bank_line', l[3]).category], ['paid', 'repaid', 'bank'])
  assert.equal(o.M().expenseLeft({ ...o.get('expense', e), id: e }), 0)
})

test('a payout is the payments less the fees, and the day of a till reaches the bank', () => {
  const o = office({ modules: ['pos', ...MONEY] })
  const i = o.issue(o.client(), [[1, 780]])
  const p = good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 936 }], method: 'online', ref: 'pi_9' })).id
  const l = o.line('STRIPE PAYOUT 7Q2', 921.71)
  good(o.go('bank_match', { id: l }))
  assert.deepEqual([o.get('bank_line', l).fee, o.get('payment', p).status], [14.29, 'cleared'])
  const product = o.id('product', { title: 'Mug', product_type: 'service', price: 12, vat: 20, status: 'live' })
  const day = good(o.go('till_open', { fund: 50 })).id
  good(o.go('till_sell', { items: [{ product, quantity: 10 }], payments: [{ method: 'cash', amount: 120 }] }))
  good(o.go('till_sell', { items: [{ product, quantity: 5 }], payments: [{ method: 'card', amount: 60 }] }))
  assert.deepEqual(o.M().tillOpen(), [])
  good(o.go('till_close', { counted: 170 }))
  const cash = o.line('VERSEMENT ESPECES AGENCE', 120)
  const card = o.line('SUMUP PAYOUT', 58.95)
  assert.equal(good(o.go('bank_match_all')).made.length, 2)
  assert.deepEqual([o.get('bank_line', card).fee, o.M().tillOpen(), o.get('payment', o.get('bank_line', cash).payments[0]).till], [1.05, [], day])
  const B = booksOf(o.M())
  const v = B.vatOf(TODAY)
  assert.deepEqual([v.collected, v.rows], [186, [{ rate: 20, base: 930, vat: 186 }]])
  const e = B.entries(TODAY)
  assert.equal(cents(e.reduce((s, x) => s + x.debit - x.credit, 0)), 0)
  // what waits for the bank is back to nothing
  for (const a of ['511500', '445740']) assert.equal(cents(e.filter((x) => x.account === a).reduce((s, x) => s + x.debit - x.credit, 0)), 0, a)
})

/** An office whose documents are of last month. */
function lastMonth () {
  const o = office()
  const day = TODAY.slice(0, 8) + '01'
  const when = plusDays(day, -3)
  const c = o.client()
  const i = o.draft(c, [[1, 1000]], { issue_date: when, due_date: when })
  good(o.go('invoice_issue', { id: i }))
  good(o.go('pay', { parts: [{ k: 'invoice', id: i, amount: 600 }], date: when }))
  const e = o.id('expense', { title: 'Paper', amount: 38.4, vat: 6.4, date: when, receipt: FILE, category: 'supplies' })
  return { ...o, when, month: monthOf(when), c, i, e }
}

test('a month: its VAT, what is missing, and nothing changes once it is closed', () => {
  const o = lastMonth()
  const B = () => booksOf(o.M())
  assert.deepEqual([B().vatOf(o.month).collected, B().vatOf(o.month).deductible], [100, 0])
  assert.deepEqual(B().missing(o.month).map((x) => x.code), ['expense'])
  const r = o.go('month_close', { month: o.month })
  assert.deepEqual([code(r), r.missing.length], ['missing_documents', 1])
  assert.equal(code(o.go('month_close', { month: monthOf(TODAY) })), 'not_over')
  good(o.go('expense_ok', { id: o.e }))
  assert.equal(good(o.go('month_rows')).made.length, 2)
  const p = good(o.go('month_close', { month: o.month })).id
  assert.deepEqual([o.get('period', p).due, o.db.count('period')], [93.6, 2])
  const paid = o.db.list('payment')[0].id
  for (const x of [o.set('expense', o.e, { notes: 'x' }), o.add('expense', { title: 'x', amount: 1, date: o.when }), removeRow(o.db, 'payment', paid, 'person'), o.go('pay', { parts: [{ k: 'invoice', id: o.i, amount: 1 }], date: o.when }), o.go('expense_reopen', { id: o.e }), o.add('bank_line', { title: 'x', amount: 1, date: o.when })]) assert.equal(code(x), 'month_closed')
  assert.equal(code(o.add('period', { title: 'x' })), 'by_gesture')
  // an old draft takes the date of today
  const d = o.draft(o.c, [[1, 1]], { issue_date: o.when })
  good(o.go('invoice_issue', { id: d }))
  assert.equal(o.get('invoice', d).issue_date, TODAY)
  assert.deepEqual([good(o.go('bank_import', { lines: [{ date: o.when, title: 'x', amount: 1 }, { date: TODAY, title: 'y', amount: 1 }] })).closed], [1])
  good(o.go('month_reopen', { id: p }))
  good(o.set('expense', o.e, { notes: 'x' }))
})

test('the entries are balanced document by document, and the file has its eighteen columns', () => {
  const o = lastMonth()
  good(o.go('expense_ok', { id: o.e }))
  const e = booksOf(o.M()).entries(o.month)
  const by = new Map()
  for (const x of e) by.set(x.journal + x.ref, cents((by.get(x.journal + x.ref) ?? 0) + x.debit - x.credit))
  assert.deepEqual([...by.values()].filter((v) => v !== 0), [])
  assert.deepEqual(e.filter((x) => x.journal === 'VT').map((x) => [x.account, x.debit, x.credit]), [['411000', 1200, 0], ['706000', 0, 1000], ['445740', 0, 200]])
  assert.deepEqual(e.filter((x) => x.journal === 'BQ').map((x) => [x.account, x.debit, x.credit]), [['512000', 600, 0], ['411000', 0, 600], ['445740', 100, 0], ['445710', 0, 100]])
  const f = fecOf(e, o.month).replace(/\r\n$/, '').split('\r\n').map((l) => l.split('\t'))
  assert.ok(f.every((l) => l.length === 18))
  assert.deepEqual([f[0][0], new Set(f.slice(1).map((l) => l[2])).size, f[1][11]], ['JournalCode', 3, '1200,00'])
})

test('VAT on the date of the invoice: a deposit is declared once', () => {
  const o = office()
  good(o.set('own_company', o.db.list('own_company')[0].id, { regime: 'debit' }))
  const i = o.draft(o.client(), [[1, 1000]])
  const d = good(o.go('invoice_deposit', { id: i, percent: 30 })).id
  good(o.go('invoice_issue', { id: d }))
  good(o.go('invoice_issue', { id: i }))
  assert.deepEqual(booksOf(o.M()).vatOf(TODAY).rows, [{ rate: 20, base: 1000, vat: 200 }])
  good(o.go('invoice_credit', { id: i }))
  assert.equal(booksOf(o.M()).vatOf(TODAY).collected, 0)
  const e = booksOf(o.M()).entries(TODAY)
  assert.equal(cents(e.reduce((s, x) => s + x.debit - x.credit, 0)), 0)
})

test('the page asks for a gesture, and a refusal writes nothing', async () => {
  const o = office()
  const api = makeApi({ service: o.service })
  const i = o.draft(o.client())
  const db = o.service.list()[0].id
  const r = await api.supply({ db, op: 'invoice_issue', id: i }, { via: 'page' })
  assert.deepEqual([r.ok, r.title], [true, `FAC-${Y}-0001`])
  const before = o.db.journal({ newest: true, limit: 1 })[0].seq
  const bad = await api.supply({ db, op: 'pay', parts: [{ k: 'invoice', id: i, amount: 10 }, { k: 'invoice', id: i, amount: 10 }] }, { via: 'page' })
  assert.deepEqual([bad.ok, bad.error], [false, 'twice'])
  assert.equal(o.db.journal({ newest: true, limit: 1 })[0].seq, before)
})
