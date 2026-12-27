// The gestures of Invoicing, Expenses, Bank and VAT: each one changes several rows, and all of them or none. The page, the tools of Kaby and the tests ask for them by name, so an invoice gets its
// number the same way whoever validates it.
//
//   act(db, { op, … }, by, sign) → { ok: true, op, object, id, … } (the record to look at after), or { ok: false, code, message, … } with nothing written
//
// MONEY_ACTS says, for each gesture, the module it belongs to and the table whose right it asks (api.mjs). Amounts are in the currency of the base; dates are texts like 2027-01-31.
// The numbers a person sees before they say yes come from core/money.mjs, which the page reads too. Nothing here sends anything or moves money: a payment is noted, never made.

import { booksOf } from '../core/books.mjs'
import { blank, cents, monthOf, nextTime } from '../core/money.mjs'
import { plusDays, round } from '../core/supply.mjs'
import { languageOfDb } from './engine.mjs'
import { KEEPER, createRow, kept, readMoney, refresh, refreshPaid, removeRow, titlesOf } from './finance.mjs'
import { following, has, hereToday, live, no } from './supply.mjs'

const CENT = 0.005
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-\d{2}$/
export const IMPORT_MAX = 5000
const positive = (n) => typeof n === 'number' && Number.isFinite(n) && n >= CENT
const list = (l) => (Array.isArray(l) ? l.filter((x) => x !== null && typeof x === 'object') : [])
const ids = (l) => [...new Set(Array.isArray(l) ? l.filter((x) => typeof x === 'string') : [])]
const text = (v, max = 200) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null)
const sum = (l, f) => cents(l.reduce((n, x) => n + (f(x) ?? 0), 0))

/** A refusal in the middle of a gesture: `act` gives it back as the answer. */
class Refused extends Error { constructor (r) { super(r.message); this.answer = r } }
const refuse = (code, message, extra) => { throw new Refused(no(code, message, extra)) }
const must = (r) => { if (!r.ok) throw new Refused(r); return r }

function context (db, by, sign) {
  const today = hereToday()
  const rest = following(sign)
  let first = true
  // the first row written carries the whole signature, the others what is not about one row only
  const signed = () => { const s = first ? sign : rest; first = false; return s }
  let read = null
  const wrote = (r) => { read = null; return must(r) }
  const say = (en, fr) => (languageOfDb(db) === 'fr' ? fr : en)
  const c = {
    db, by, today,
    get M () { return (read ??= readMoney(db, today)) },
    say,
    has: (object) => kept(db, object),
    add: (object, values) => wrote(db.create(object, values, by, signed())).record.id,
    /** A row written as a person would: its defaults and its totals are filled in. */
    row: (object, values) => wrote(createRow(db, object, values, by, signed())).record.id,
    put: (object, id, changes) => { wrote(db.update(object, id, changes, by, signed())) },
    drop: (object, id) => { wrote(removeRow(db, object, id, by, signed())) },
    fresh: (object, id) => { wrote(refresh(db, object, id, by, rest)) },
    paid: (parts) => { wrote(refreshPaid(db, parts, by, rest)) },
    /** The record a gesture is about, its values with its id. */
    the (object, id, states, code = 'wrong_state', message = 'this cannot be done in its state') {
      const r = live(db, object, id)
      if (r === null) return refuse('missing', 'no such record')
      if (states !== undefined && !states.includes(r.values.status)) refuse(code, message, { status: r.values.status })
      return { ...r.values, id: r.id }
    },
    open (date) { if (c.M.closedOn(date)) refuse('month_closed', 'this month is closed: open it again first', { month: monthOf(date) }) },
    date (d) { if (blank(d)) return today; if (typeof d !== 'string' || !DATE.test(d)) refuse('invalid', 'a date is written 2027-01-31'); if (d > today) refuse('dates', 'this day has not come yet'); c.open(d); return d },
  }
  return c
}

// ── invoices ─────────────────────────────────────────────────────────────────────────────────────────────────

/** What an invoice says of the two companies the day it is validated: moving house must not change last year's invoice. */
function frozen (c, i) {
  const own = c.M.company()
  const who = c.M.get('contact', i.contact) ?? {}
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => !blank(o[k])).map((k) => [k, o[k]]))
  return JSON.stringify({
    from: pick(own, ['title', 'form', 'address', 'siren', 'vat_number', 'email', 'iban', 'regime', 'nature', 'penalty', 'foot', 'color']),
    to: pick(who, ['name', 'kind', 'address', 'siren', 'vat_number', 'email', 'country']),
    notes: [...new Set(c.M.linesOf(i.id).map((l) => c.M.get('tax', l.tax)?.note).filter((x) => !blank(x)))],
  })
}
function validate (c, id) {
  const i = c.the('invoice', id, ['draft'], 'issued', 'it was already validated')
  const wrong = c.M.checks(i).filter((x) => x.stop)
  if (wrong.length > 0) refuse(wrong[0].code === 'closed' ? 'month_closed' : 'not_ready', { company: 'write the name and the address of your company first', contact: 'choose a customer', address: 'the billing address of the customer is missing', no_line: 'add at least one line', line: 'a line has no description, no quantity or no price', zero: 'the total is zero', rate: 'write the exchange rate', closed: 'this month is closed: open it again first' }[wrong[0].code], { checks: wrong.map((x) => x.code) })
  const kind = c.M.kindOf(i)
  // the numbers follow the dates: never before the last one of the series
  const last = c.M.T('invoice').filter((x) => c.M.isOut(x) && c.M.kindOf(x) === kind).reduce((d, x) => (x.issue_date > d ? x.issue_date : d), '')
  const date = i.issue_date > c.today || i.issue_date < last || c.M.closedOn(i.issue_date) ? c.today : i.issue_date
  const late = Math.round((Date.parse(i.due_date) - Date.parse(i.issue_date)) / 864e5)
  const title = c.M.numberOf(kind, date, titlesOf(c.db, 'invoice'))
  c.put('invoice', id, { title, status: 'sent', issue_date: date, ...(kind === 'credit' ? { due_date: null } : { due_date: plusDays(date, Number.isFinite(late) ? Math.max(0, late) : c.M.company().days) }), frozen: frozen(c, i) })
  c.fresh('invoice', id)
  for (const l of c.M.linesOf(id)) if (/^expense:/.test(l.source ?? '') && c.has('expense') && live(c.db, 'expense', l.source.slice(8)) !== null) c.put('expense', l.source.slice(8), { billed: title })
  return title
}
const COPIED = ['title', 'quantity', 'unit', 'price', 'discount', 'tax']
function draft (c, values, lines) {
  const id = c.row('invoice', Object.fromEntries(Object.entries({ title: 'x', contact: values.contact, subject: values.subject, currency: values.currency, notes: values.notes, order: values.order, due_date: values.due_date }).filter(([, v]) => !blank(v))))
  const more = Object.fromEntries(['kind', 'origin', 'subscription', 'rate', 'sales_order_id'].filter((k) => !blank(values[k])).map((k) => [k, values[k]]))
  if (Object.keys(more).length > 0) c.put('invoice', id, more)
  lines.forEach((l, n) => { const line = c.row('invoice_line', { title: l.title, invoice: id, quantity: l.quantity ?? 1, unit: l.unit ?? null, price: l.price, discount: l.discount ?? null, tax: l.tax ?? null, rank: n + 1 }); const own = { ...(blank(l.source) ? {} : { source: l.source }), ...(typeof l.rate === 'number' ? { rate: l.rate } : {}) }; if (Object.keys(own).length > 0) c.put('invoice_line', line, own) })
  c.fresh('invoice', id)
  return id
}
/** The rate of a price that holds its VAT, as a tax of the base; one is made when there is none. */
function taxAt (c, rate) {
  const t = c.M.T('tax').find((x) => x.scope !== 'purchase' && Math.abs((x.rate ?? 0) - rate) < 1e-6)
  return t?.id ?? c.add('tax', { title: c.say('VAT ', 'TVA ') + String(rate).replace('.', c.say('.', ',')) + ' %', rate, scope: 'both' })
}
const issued = (c, id) => c.the('invoice', id, ['sent', 'partial', 'paid'], 'draft', 'validate it first')

const invoicing = {
  /** Gives the number and freezes the invoice. */
  invoice_issue (c, a) { const title = validate(c, a.id); return { object: 'invoice', id: a.id, title } },
  invoice_copy (c, a) {
    const i = c.the('invoice', a.id)
    if (c.M.kindOf(i) === 'credit') refuse('wrong_kind', 'a credit note is not copied')
    return { object: 'invoice', id: draft(c, { contact: i.contact, subject: i.subject, currency: i.currency, rate: i.rate, notes: i.notes }, c.M.linesOf(i.id).map((l) => Object.fromEntries(COPIED.map((k) => [k, l[k]])))) }
  },
  /** Asks for a part of a draft in advance: `{ id, percent }`. It is taken off the invoice when that one is validated. */
  invoice_deposit (c, a) {
    const i = c.the('invoice', a.id, ['draft'], 'issued', 'a deposit is asked before the invoice is validated')
    if (c.M.kindOf(i) !== 'invoice') refuse('wrong_kind', 'a deposit is asked on an invoice')
    if (!(a.percent > 0 && a.percent <= 100)) refuse('invalid', 'a deposit is between 1 and 100 %')
    if (blank(i.contact) || !(i.total > 0)) refuse('not_ready', 'choose a customer and write the lines first', { checks: ['no_line'] })
    const had = sum(c.M.depositsOf(i), c.M.worth) + sum(c.M.of('invoice', 'origin', i.id).filter((x) => c.M.kindOf(x) === 'deposit' && !c.M.isOut(x)), (x) => x.total)
    if (had + i.total * a.percent / 100 > i.total + 0.02) refuse('too_much', 'the deposits would be more than the invoice', { already: cents(had) })
    const title = c.say('Deposit of ', 'Acompte de ') + String(a.percent).replace('.', c.say('.', ',')) + ' %' + (blank(i.subject) ? '' : c.say(': ', ' : ') + i.subject)
    const lines = c.M.byRate(c.M.linesOf(i.id)).map((g) => { const l = c.M.linesOf(i.id).find((x) => c.M.rateOf(x) === g.rate); return { title, quantity: 1, price: cents(g.base * a.percent / 100), tax: l.tax, rate: g.rate } })
    return { object: 'invoice', id: draft(c, { contact: i.contact, subject: title, currency: i.currency, rate: i.rate, kind: 'deposit', origin: i.id, order: i.order }, lines) }
  },
  /** Corrects a validated invoice, whole or in part: `{ id, lines?: [{ line, quantity }], why? }`. It gets its number at once. */
  invoice_credit (c, a) {
    const i = issued(c, a.id)
    if (c.M.kindOf(i) === 'credit') refuse('wrong_kind', 'a credit note is not corrected by another one: make an invoice')
    const final = i.kind === 'deposit' ? c.M.get('invoice', i.origin) : undefined
    if (final !== undefined && c.M.isOut(final)) refuse('deposit_used', 'this deposit was taken off an invoice: correct that one instead', { invoice: final.id })
    const had = new Map()
    for (const x of c.M.creditsOf(i).flatMap((y) => c.M.linesOf(y.id))) had.set(x.source, round((had.get(x.source) ?? 0) + (x.quantity ?? 0)))
    const all = c.M.linesOf(i.id)
    const said = a.lines === undefined ? all.map((l) => ({ line: l.id })) : list(a.lines)
    const lines = said.flatMap((x) => {
      const l = all.find((y) => y.id === x.line)
      if (l === undefined) return refuse('missing', 'this line is not one of this invoice')
      const left = round((l.quantity ?? 0) - (had.get('line:' + l.id) ?? 0))
      const n = x.quantity ?? left
      if (typeof n !== 'number' || n < 0 || n > left + 0.0005) return refuse('too_much', 'more than what was billed: ' + l.title, { left })
      return n > 0 ? [{ ...Object.fromEntries(COPIED.map((k) => [k, l[k]])), rate: c.M.rateOf(l), quantity: n, source: 'line:' + l.id }] : []
    })
    if (lines.length === 0) refuse('empty', 'there is nothing left to take back on this invoice')
    const id = draft(c, { contact: i.contact, subject: text(a.why) ?? c.say('Correction of ', 'Correction de ') + i.title, currency: i.currency, rate: i.rate, kind: 'credit', origin: i.id }, lines)
    const title = validate(c, id)
    return { object: 'invoice', id, title, back: c.M.backOf(c.M.get('invoice', id)) }
  },
  /** It went to the customer another way than the platform. */
  invoice_sent (c, a) { const i = issued(c, a.id); if ((i.network ?? 'none') === 'none') c.put('invoice', i.id, { network: 'mail' }); return { object: 'invoice', id: i.id } },
  invoice_reminded (c, a) {
    const i = issued(c, a.id)
    if (!(i.left >= CENT)) refuse('paid', 'this invoice is paid')
    c.put('invoice', i.id, { reminders: (i.reminders ?? 0) + 1, reminded_on: c.today })
    return { object: 'invoice', id: i.id, reminders: (i.reminders ?? 0) + 1 }
  },
  /** The invoice of an order of Sales. Its prices hold their VAT: they are written before tax. */
  invoice_order (c, a) {
    if (!has(c.db, 'orders') || !has(c.db, 'product')) refuse('no_module', 'the Sales module is not on in this app')
    const o = c.the('orders', a.order)
    if (o.stage === 'cancelled') refuse('wrong_state', 'this order is cancelled')
    // Older installations have only the protected line source. Never infer a new ID from a legacy label.
    const header = c.db.modules().some(m => m.id === 'invoicing' && m.version !== '1.0.0')
    const sources = new Map()
    for (const l of c.M.T('invoice_line')) if (l.source?.startsWith('sales-order:')) sources.set(l.invoice, l.source.slice('sales-order:'.length))
    const active = x => c.M.kindOf(x) === 'invoice' && (!c.M.isOut(x) || Math.abs(c.M.worth(x)) >= CENT)
    const source = x => (header && x.sales_order_id) || sources.get(x.id)
    const invoices = c.M.T('invoice')
    const twin = invoices.find(x => source(x) === o.id && active(x))
    if (twin !== undefined) refuse('twice', 'this order already has an invoice', { invoice: twin.id })
    if (invoices.some(x => !source(x) && x.order === o.title && active(x))) refuse('twice', 'an older invoice has this order label; verify it before invoicing')
    const lines = c.M.of('order_line', 'order', o.id)
    if (lines.length === 0) refuse('empty', 'this order has no line')
    const one = (title, quantity, gross, rate) => ({ title, quantity, price: round(gross / (1 + rate / 100), 4), tax: taxAt(c, rate) })
    const rated = lines.map((l) => [l, c.M.get('product', l.product)?.vat ?? 0])
    const out = rated.map(([l, rate]) => one(l.title, l.quantity ?? 1, l.price ?? 0, rate))
    // what is carried follows the rate of what it carries: the one that weighs most
    if (o.shipping > 0) out.push(one(c.say('Delivery', 'Livraison'), 1, o.shipping, rated.slice().sort((x, y) => (y[0].quantity ?? 1) * (y[0].price ?? 0) - (x[0].quantity ?? 1) * (x[0].price ?? 0))[0][1]))
    if (!header) for (const line of out) line.source = 'sales-order:' + o.id
    return { object: 'invoice', id: draft(c, { contact: o.contact, subject: c.say('Order ', 'Commande ') + o.title, order: o.title, sales_order_id: header ? o.id : undefined }, out) }
  },
  /** What was spent for a customer goes on their invoice, before tax: `{ id, expenses: [ids] }`. */
  invoice_expenses (c, a) {
    const i = c.the('invoice', a.id, ['draft'], 'issued', 'a validated invoice does not change any more')
    if (!c.has('expense')) refuse('no_module', 'the Expenses module is not on in this app')
    const l = ids(a.expenses).map((id) => c.the('expense', id))
    if (l.length === 0) refuse('empty', 'say which expenses')
    for (const e of l) {
      if (!blank(e.billed)) refuse('twice', 'this expense was already billed: ' + e.title)
      if (!blank(e.rebill) && e.rebill !== i.contact) refuse('wrong_contact', 'this expense is for another customer: ' + e.title)
      if (!['ok', 'repay', 'repaid'].includes(e.status)) refuse('not_approved', 'approve this expense first: ' + e.title)
      const line = c.row('invoice_line', { title: e.title + (blank(e.notes) ? '' : ', ' + e.notes.split('\n')[0].slice(0, 120)), invoice: i.id, quantity: 1, price: cents(e.amount - (e.vat ?? 0)) })
      c.put('invoice_line', line, { source: 'expense:' + e.id })
      c.put('expense', e.id, { billed: i.title })
    }
    c.fresh('invoice', i.id)
    return { object: 'invoice', id: i.id }
  },
  /** The invoice of the next period, as a draft or validated: `{ id, issue? }`. */
  sub_bill (c, a) {
    const s = c.the('subscription', a.id, ['active'], 'not_active', 'this subscription is not active')
    const id = period(c, s)
    const title = a.issue === true ? validate(c, id) : null
    return { object: 'invoice', id, title }
  },
  /** The drafts of all the subscriptions whose day has come. */
  sub_due (c) {
    const made = []
    for (const { id } of c.M.T('subscription').filter((x) => x.status === 'active')) {
      for (let n = 0; n < 24; n++) { const s = c.M.get('subscription', id); if (s.status !== 'active' || s.next_date > c.today) break; made.push(period(c, s)) }
    }
    return { object: 'invoice', id: made[0] ?? null, made }
  },
  bill_ok (c, a) {
    const b = c.the('supplier_invoice', a.id, ['check', 'dispute'], 'accepted', 'it was already accepted')
    c.open(b.issue_date)
    if (blank(b.total) || b.total === 0) refuse('no_amount', 'write the amount first')
    const gaps = c.M.tooMuch(b)
    if (gaps.length > 0 && a.anyway !== true) refuse('gap', 'it asks for more than what was ordered and received', { gaps })
    c.put('supplier_invoice', b.id, { status: 'ok', why: null, doubt: null })
    c.fresh('supplier_invoice', b.id)
    return { object: 'supplier_invoice', id: b.id }
  },
  bill_dispute (c, a) {
    const b = c.the('supplier_invoice', a.id, ['check', 'ok'], 'wrong_state', 'it is already paid or disputed')
    c.open(b.issue_date)
    if (c.M.parts('supplier_invoice', b.id).length > 0) refuse('paid', 'something was already paid on it')
    c.put('supplier_invoice', b.id, { status: 'dispute', why: text(a.why) })
    return { object: 'supplier_invoice', id: b.id }
  },
  /** The invoice of a purchase order, with what was received and not billed yet: `{ order (its number or id), title, issue_date?, due_date? }`. */
  bill_order (c, a) {
    if (!has(c.db, 'purchase_order')) refuse('no_module', 'the Purchases module is not on in this app')
    const o = c.M.purchase(a.order) ?? c.M.get('purchase_order', a.order)
    if (o === undefined) refuse('missing', 'no purchase order has this number')
    if (text(a.title) === null) refuse('invalid', 'write the number the supplier gave to its invoice')
    const rows = c.M.compare({ order: o.title }).filter((l) => l.got > l.billed)
    if (rows.length === 0) refuse('empty', 'everything that was received is already billed')
    const rate = (l) => c.M.get('product', c.M.get('purchase_line', l.line).product)?.vat ?? 0
    const lines = rows.map((l) => ({ title: l.title, quantity: round(l.got - l.billed), price: l.price ?? 0, rate: rate(l), purchase_line: l.line }))
    const by = new Map()
    for (const l of lines) by.set(l.rate, cents((by.get(l.rate) ?? 0) + l.quantity * l.price))
    const subtotal = sum([...by], ([, n]) => n)
    const id = c.row('supplier_invoice', { title: text(a.title), contact: o.contact, order: o.title, issue_date: blank(a.issue_date) ? c.today : a.issue_date, ...(blank(a.due_date) ? { due_date: plusDays(blank(a.issue_date) ? c.today : a.issue_date, { now: 0, d30: 30, d45: 45, d60: 60 }[c.M.get('contact', o.contact)?.terms] ?? 30) } : { due_date: a.due_date }), subtotal, vat: sum([...by], ([r, n]) => cents(n * r / 100)), category: 'goods' })
    for (const l of lines) c.row('supplier_invoice_line', { ...l, bill: id })
    return { object: 'supplier_invoice', id }
  },
}
/** One period of a subscription: its draft, and the date of the next one. */
function period (c, s) {
  const when = new Intl.DateTimeFormat(c.say('en', 'fr'), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s.next_date + 'T00:00:00Z'))
  const id = draft(c, { contact: s.contact, subject: s.title + ', ' + when, subscription: s.id, notes: s.notes }, [{ title: s.title + ', ' + when, quantity: 1, price: s.amount, tax: s.tax }])
  // the 31st is kept in mind through the shorter months
  const next = nextTime(s.next_date, s.every ?? 'month', '2000-01-' + String(s.day ?? Number(s.next_date.slice(8))).padStart(2, '0'))
  c.put('subscription', s.id, { next_date: next, ...(!blank(s.end_date) && next > s.end_date ? { status: 'ended' } : {}) })
  return id
}

// ── payments ─────────────────────────────────────────────────────────────────────────────────────────────────

/** What a payment pays, checked: `[{ k, id, amount }]` → the parts, the direction, the contact. */
function partsFor (c, said) {
  const parts = list(said)
  if (parts.length === 0) refuse('empty', 'say what this pays')
  const seen = new Set()
  let [direction, contact] = [null, null]
  const out = parts.map((p) => {
    const key = p.k + '|' + p.id
    if (seen.has(key)) refuse('twice', 'the same document is there twice')
    seen.add(key)
    if (!positive(p.amount)) refuse('invalid', 'an amount is more than zero')
    let [left, way, who] = [0, 'out', null]
    if (p.k === 'invoice' && c.has('invoice')) { const i = issued(c, p.id); const credit = c.M.kindOf(i) === 'credit'; [left, way, who] = [credit ? c.M.backOf(i) : i.left, credit ? 'out' : 'in', i.contact] } else if (p.k === 'supplier_invoice' && c.has('supplier_invoice')) { const b = c.the('supplier_invoice', p.id, ['check', 'ok', 'paid'], 'disputed', 'this invoice is disputed'); [left, who] = [c.M.billLeft(b), b.contact] } else if (p.k === 'expense' && c.has('expense')) {
      const e = c.the('expense', p.id)
      if (e.status === 'refused' || (e.paid_with === 'own' && !['repay', 'repaid'].includes(e.status))) refuse('not_approved', 'approve this expense first: ' + e.title)
      left = c.M.expenseLeft(e)
    } else if (p.k === 'order' && c.has('invoice')) { const o = c.M.purchase(p.id); if (o === undefined) refuse('missing', 'no purchase order has this number'); [left, who] = [c.M.orderTotal(o) - c.M.paid('order', o.title), o.contact] } else refuse('invalid', 'a payment pays an invoice, an invoice to pay, an expense or a purchase order')
    if (p.amount > left + CENT) refuse('too_much', 'more than what is left to pay', { left: cents(left), document: p.id })
    if (direction !== null && direction !== way) refuse('mixed', 'one payment does not both receive and pay')
    direction = way
    contact ??= who
    return { k: p.k, id: p.id, amount: cents(p.amount) }
  })
  return { parts: out, direction, contact }
}
/** The payment and its parts. What is over stays as an advance. */
function note (c, about, parts) {
  const payment = c.add('payment', about)
  const rows = parts.map((p, n) => ({ title: about.title + (parts.length > 1 ? ' ' + (n + 1) : ''), payment, [p.k]: p.id, amount: p.amount }))
  for (const r of rows) c.add('payment_part', r)
  c.paid(rows)
  return payment
}
const METHODS = ['transfer', 'card', 'in_person', 'online', 'direct_debit', 'check', 'cash']
const payments = {
  /** `{ parts: [{ k: invoice|supplier_invoice|expense|order, id, amount }], amount?, date?, method?, title?, ref?, notes? }`. */
  pay (c, a) {
    const { parts, direction, contact } = partsFor(c, a.parts)
    const total = sum(parts, (p) => p.amount)
    const amount = a.amount === undefined ? total : a.amount
    if (!positive(amount) || amount < total - CENT) refuse('invalid', 'the payment is less than what it pays')
    if (!blank(a.method) && !METHODS.includes(a.method)) refuse('invalid', 'the means is one of ' + METHODS.join(', '))
    if (!blank(a.ref) && c.M.T('payment').some((p) => p.ref === a.ref && p.status !== 'failed')) refuse('twice', 'this payment was already noted')
    const names = parts.map((p) => (p.k === 'order' ? p.id : c.M.get(p.k, p.id).title)).join(', ').slice(0, 200)
    const method = a.method ?? 'transfer'
    const id = note(c, { title: text(a.title) ?? c.say('Payment ', 'Paiement ') + names, direction, contact, date: c.date(a.date), amount: cents(amount), method, status: method === 'cash' ? 'cleared' : 'pending', ref: text(a.ref), notes: text(a.notes, 2000) }, parts)
    return { object: 'payment', id, ahead: cents(amount - total) }
  },
  /** An advance, or a payment that came alone, now pays something: `{ payment, parts }`. */
  pay_assign (c, a) {
    const p = c.the('payment', a.payment, ['pending', 'cleared'])
    c.open(p.date)
    const { parts, direction, contact } = partsFor(c, a.parts)
    if (direction !== (p.direction ?? 'in')) refuse('mixed', 'this payment goes the other way')
    const free = cents(p.amount - sum(c.M.of('payment_part', 'payment', p.id), (x) => x.amount))
    if (sum(parts, (x) => x.amount) > free + CENT) refuse('too_much', 'more than what this payment has left', { left: free })
    const rows = parts.map((x) => ({ title: p.title, payment: p.id, [x.k]: x.id, amount: x.amount }))
    for (const r of rows) c.add('payment_part', r)
    if (blank(p.contact) && contact !== null) c.put('payment', p.id, { contact })
    c.paid(rows)
    return { object: 'payment', id: p.id }
  },
  /** It was rejected: what it paid is due again. */
  pay_failed (c, a) {
    const p = c.the('payment', a.id, ['pending', 'cleared'])
    c.open(p.date)
    if (c.M.T('bank_line').some((l) => (l.payments ?? []).includes(p.id))) refuse('matched', 'a bank transaction is matched with it: undo it first')
    c.put('payment', p.id, { status: 'failed' })
    c.paid(c.M.of('payment_part', 'payment', p.id))
    return { object: 'payment', id: p.id }
  },
}

// ── expenses ─────────────────────────────────────────────────────────────────────────────────────────────────

const expenses = {
  /** `{ id, anyway? }`: `anyway` is said by somebody who accepts it without a receipt; its VAT is then lost. */
  expense_ok (c, a) {
    const e = c.the('expense', a.id, ['todo', 'incomplete'], 'approved', 'it was already answered')
    c.open(e.date)
    if (!positive(e.amount)) refuse('no_amount', 'write the amount first')
    const bare = (e.receipt ?? []).length === 0
    if (bare && a.anyway !== true) refuse('no_receipt', 'the receipt is missing')
    c.put('expense', e.id, { status: e.paid_with === 'own' ? 'repay' : 'ok', doubt: null, why: null, ...(bare ? { vat: 0 } : {}) })
    return { object: 'expense', id: e.id }
  },
  expense_refuse (c, a) {
    const e = c.the('expense', a.id, ['todo', 'incomplete'], 'approved', 'it was already answered')
    c.put('expense', e.id, { status: 'refused', why: text(a.why) })
    return { object: 'expense', id: e.id }
  },
  expense_reopen (c, a) {
    const e = c.the('expense', a.id, ['ok', 'repay', 'refused'], 'paid', 'it was already paid back: delete the payment first')
    c.open(e.date)
    if (c.M.parts('expense', e.id).length > 0) refuse('paid', 'it was already paid: delete the payment first')
    if (!blank(e.billed)) refuse('billed', 'it was already billed to a customer')
    c.put('expense', e.id, { status: (e.receipt ?? []).length > 0 ? 'todo' : 'incomplete', why: null })
    return { object: 'expense', id: e.id }
  },
  /** One payment gives back several expenses of the same person: `{ ids, date?, method? }`. */
  expense_repay (c, a) {
    const l = ids(a.ids).map((id) => c.the('expense', id, ['repay'], 'not_approved', 'only an approved expense is paid back'))
    if (l.length === 0) refuse('empty', 'say which expenses')
    if (new Set(l.map((e) => e.who ?? '')).size > 1) refuse('mixed', 'one payment pays one person back')
    return payments.pay(c, { parts: l.map((e) => ({ k: 'expense', id: e.id, amount: c.M.expenseLeft(e) })), date: a.date, method: a.method, title: c.say('Expenses of ', 'Notes de frais de ') + (l[0].who ?? l[0].title) })
  },
}

// ── bank ─────────────────────────────────────────────────────────────────────────────────────────────────────

const CATEGORIES = ['bank', 'taxes', 'wages', 'own', 'capital', 'refund', 'income', 'other']
/** Links a transaction with what it pays. `m`: `{ parts | payments | till | category, fee?, title? }`. */
function link (c, l, m) {
  c.open(l.date)
  const amount = Math.abs(l.amount)
  const seen = { status: 'done' }
  if (Array.isArray(m.payments)) {
    const known = ids(m.payments).map((id) => c.the('payment', id, ['pending', 'cleared']))
    if (known.length === 0) refuse('empty', 'say which payments')
    if (known.some((p) => (p.direction === 'out' ? -1 : 1) !== Math.sign(l.amount))) refuse('mixed', 'this payment goes the other way')
    if (known.some((p) => c.M.T('bank_line').some((x) => (x.payments ?? []).includes(p.id)))) refuse('twice', 'this payment is already matched with another transaction')
    const gross = sum(known, (p) => p.amount)
    const fee = cents(gross - amount)
    if (fee < -CENT || (fee > CENT && l.amount < 0)) refuse('gap', 'the amounts do not agree', { payments: gross, transaction: amount })
    if (fee > CENT && m.fee === undefined && fee > gross * 0.05 + known.length) refuse('gap', 'the amounts do not agree', { payments: gross, transaction: amount })
    for (const p of known) if (p.status !== 'cleared') c.put('payment', p.id, { status: 'cleared' })
    Object.assign(seen, { payments: known.map((p) => p.id), fee: fee > CENT ? fee : null, note: known.map((p) => p.title).join(', ').slice(0, 300) })
  } else if (m.till !== undefined) {
    const d = c.M.tillOpen().find((x) => x.day.id === m.till?.id && x.method === m.till?.method)
    if (d === undefined) refuse('missing', 'this day of the till has nothing left to receive')
    const gross = d.method === 'cash' ? amount : d.left
    const fee = cents(gross - amount)
    if (l.amount < 0 || fee < -CENT || amount > d.left + CENT || fee > gross * 0.05 + Math.max(1, d.day.totals.cards)) refuse('gap', 'the amounts do not agree', { till: d.left, transaction: amount })
    const title = d.day.title + ', ' + (d.method === 'cash' ? c.say('cash', 'espèces') : c.say('cards', 'cartes'))
    const p = c.add('payment', { title, direction: 'in', date: l.date, amount: gross, method: d.method === 'cash' ? 'cash' : 'in_person', status: 'cleared', till: d.day.id })
    Object.assign(seen, { payments: [p], made: p, fee: fee > CENT ? fee : null, note: title })
  } else if (Array.isArray(m.parts)) {
    const { parts, direction, contact } = partsFor(c, m.parts)
    if ((direction === 'out' ? -1 : 1) !== Math.sign(l.amount)) refuse('mixed', l.amount > 0 ? 'money came in: choose what a customer owes' : 'money went out: choose what you owe')
    const total = sum(parts, (p) => p.amount)
    if (total > amount + CENT) refuse('too_much', 'more than the amount of the transaction', { left: amount })
    const p = note(c, { title: l.title, direction, contact, date: l.date, amount, method: 'transfer', status: 'cleared' }, parts)
    Object.assign(seen, { payments: [p], made: p, note: parts.map((x) => (x.k === 'order' ? x.id : c.M.get(x.k, x.id).title)).join(', ').slice(0, 300) })
  } else if (CATEGORIES.includes(m.category)) Object.assign(seen, { category: m.category, note: null })
  else refuse('invalid', 'say what this transaction pays')
  c.put('bank_line', l.id, seen)
}
const bank = {
  /** The lines of a statement: `{ lines: [{ date, title, amount, key? }], account?, iban?, bank?, balance?, seen? }`. One that is already there is left out. */
  bank_import (c, a) {
    const lines = list(a.lines)
    if (lines.length === 0) refuse('empty', 'there is no transaction to add')
    if (lines.length > IMPORT_MAX) refuse('too_many', 'at most ' + IMPORT_MAX + ' transactions at a time')
    const iban = text(a.iban, 40)?.replace(/\s/g, '').toUpperCase() ?? null
    const known = c.M.T('bank_account')
    const account = (blank(a.account) ? (iban === null ? undefined : known.find((x) => x.iban === iban)) ?? (known.length === 1 && (iban === null || blank(known[0].iban)) ? known[0] : undefined) : c.the('bank_account', a.account))?.id
      ?? (known.length > 1 && iban === null ? refuse('which_account', 'say which account this statement is about', { accounts: known.map((x) => ({ id: x.id, title: x.title })) }) : c.row('bank_account', { title: text(a.bank, 120) ?? c.say('Current account', 'Compte courant'), iban }))
    const mine = c.M.of('bank_line', 'account', account)
    const keys = new Set(mine.map((l) => l.key).filter((k) => !blank(k)))
    const print = (l) => l.date + '|' + cents(l.amount) + '|' + String(l.title).toLowerCase().replace(/[^a-z0-9]/g, '')
    // the same coffee twice on the same day is two transactions: each line of the file takes one of those already there
    const there = new Map()
    for (const l of mine) there.set(print(l), (there.get(print(l)) ?? 0) + 1)
    let [added, skipped, shut] = [0, 0, 0]
    const made = []
    for (const l of lines) {
      const title = text(l.title, 300)
      if (title === null || typeof l.date !== 'string' || !DATE.test(l.date) || typeof l.amount !== 'number' || !Number.isFinite(l.amount) || cents(l.amount) === 0) refuse('invalid', 'a transaction has a date, a label and an amount', { line: lines.indexOf(l) })
      const key = text(l.key, 200)
      const p = print({ ...l, title })
      if (key !== null && keys.has(key)) { skipped++; continue }
      if ((there.get(p) ?? 0) > 0) { there.set(p, there.get(p) - 1); skipped++; continue }
      if (c.M.closedOn(l.date)) { shut++; continue }
      if (key !== null) keys.add(key)
      made.push(c.add('bank_line', { title, account, date: l.date, amount: cents(l.amount), status: 'todo', key }))
      added++
    }
    const seen = typeof a.seen === 'string' && DATE.test(a.seen) ? a.seen : lines.reduce((d, l) => (l.date > d ? l.date : d), '')
    const own = c.M.get('bank_account', account)
    if (blank(own.seen) || seen >= own.seen) c.put('bank_account', account, { seen, ...(typeof a.balance === 'number' ? { balance: a.balance } : {}), ...(iban !== null && blank(own.iban) ? { iban } : {}) })
    return { object: 'bank_line', id: made[0] ?? null, account, added, skipped, closed: shut }
  },
  /** Alone, it accepts what is proposed; or it says what the transaction pays: `{ id, parts? | payments? | till? | category? }`. */
  bank_match (c, a) {
    const l = c.the('bank_line', a.id, ['todo', 'aside'], 'matched', 'this transaction is already matched')
    const said = ['parts', 'payments', 'till', 'category'].some((k) => a[k] !== undefined)
    const m = said ? a : c.M.matchOf(l)
    if (m === null) refuse('no_match', 'nothing fits: say what it pays')
    link(c, l, m)
    return { object: 'bank_line', id: l.id }
  },
  /** Everything that is sure, one after the other: what the first one paid is not paid again. `{ ids? }`. */
  bank_match_all (c, a) {
    const only = a.ids === undefined ? null : new Set(ids(a.ids))
    const made = []
    for (const l of c.M.T('bank_line').filter((x) => x.status === 'todo' && (only === null || only.has(x.id))).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.at - y.at))) {
      if (c.M.closedOn(l.date)) continue
      const m = c.M.matchOf(l)
      if (m === null || !m.sure) continue
      link(c, l, m)
      made.push(l.id)
    }
    return { object: 'bank_line', id: made[0] ?? null, made }
  },
  /** The transaction is to be matched again; the payment it had made goes away, the one somebody had noted waits again. */
  bank_undo (c, a) {
    const l = c.the('bank_line', a.id, ['done', 'aside'], 'wrong_state', 'this transaction is not matched')
    c.open(l.date)
    c.put('bank_line', l.id, { status: 'todo', payments: null, note: null, fee: null, category: null, made: null })
    for (const p of l.payments ?? []) { if (p === l.made) c.drop('payment', p); else if (live(c.db, 'payment', p) !== null) c.put('payment', p, { status: 'pending' }) }
    return { object: 'bank_line', id: l.id }
  },
  bank_aside (c, a) {
    const l = c.the('bank_line', a.id, ['todo'], 'matched', 'this transaction is already matched')
    c.open(l.date)
    c.put('bank_line', l.id, { status: 'aside', note: text(a.why) })
    return { object: 'bank_line', id: l.id }
  },
}

// ── months ───────────────────────────────────────────────────────────────────────────────────────────────────

const monthRow = (c, m) => c.M.T('period').find((p) => monthOf(p.month) === m)
function makeMonth (c, m) {
  const name = new Intl.DateTimeFormat(c.say('en', 'fr'), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(m + '-01T00:00:00Z'))
  return c.add('period', { title: name[0].toUpperCase() + name.slice(1), month: m + '-01', status: 'open' })
}
const books = {
  /** The rows of the months that have something in them. */
  month_rows (c) { const made = booksOf(c.M).months().filter((m) => monthRow(c, m) === undefined).map((m) => makeMonth(c, m)); return { object: 'period', id: made[0] ?? null, made } },
  /** `{ month: '2027-01' | id, anyway? }`. Its figures are written, and nothing changes in it any more. */
  month_close (c, a) {
    const row = live(c.db, 'period', a.month ?? a.id)
    const m = row === null ? a.month : monthOf(row.values.month)
    if (typeof m !== 'string' || !MONTH.test(m)) refuse('invalid', 'say which month, like 2027-01')
    if (m >= monthOf(c.today)) refuse('not_over', 'this month is not over')
    const id = monthRow(c, m)?.id ?? makeMonth(c, m)
    if (c.M.get('period', id).status === 'closed') refuse('month_closed', 'this month is already closed', { month: m })
    const B = booksOf(c.M)
    const missing = B.missing(m)
    if (missing.length > 0 && a.anyway !== true) refuse('missing_documents', 'something is missing in this month', { missing: missing.slice(0, 50) })
    const v = B.vatOf(m)
    c.put('period', id, { status: 'closed', collected: v.collected, deductible: v.deductible, due: v.due })
    return { object: 'period', id, missing: missing.length }
  },
  month_reopen (c, a) { const p = c.the('period', a.id, ['closed'], 'wrong_state', 'this month is open'); c.put('period', p.id, { status: 'open', collected: null, deductible: null, due: null }); return { object: 'period', id: p.id } },
  month_sent (c, a) { const p = c.the('period', a.id); c.put('period', p.id, { sent: c.today }); return { object: 'period', id: p.id } },
}

// ── the way in ───────────────────────────────────────────────────────────────────────────────────────────────

const of = (rights, group) => Object.entries(group).map(([op, run]) => { const [object, right] = rights[op] ?? rights.all; return [op, Object.freeze({ module: KEEPER[object], object, right, run })] })
export const MONEY_ACTS = Object.freeze(Object.fromEntries([
  ...of({ all: ['invoice', 'update'], invoice_copy: ['invoice', 'create'], invoice_deposit: ['invoice', 'create'], invoice_credit: ['invoice', 'create'], invoice_order: ['invoice', 'create'], sub_bill: ['invoice', 'create'], sub_due: ['invoice', 'create'], bill_ok: ['supplier_invoice', 'update'], bill_dispute: ['supplier_invoice', 'update'], bill_order: ['supplier_invoice', 'create'] }, invoicing),
  ...of({ all: ['payment', 'create'], pay_assign: ['payment', 'update'], pay_failed: ['payment', 'update'] }, payments),
  ...of({ all: ['expense', 'update'] }, expenses),
  ...of({ all: ['bank_line', 'update'], bank_import: ['bank_line', 'create'] }, bank),
  ...of({ all: ['period', 'update'], month_rows: ['period', 'create'] }, books),
]))
export const isMoneyAct = (op) => typeof op === 'string' && Object.hasOwn(MONEY_ACTS, op)

/** What a service answered (connect/service.mjs). Neither the page nor Kaby can ask for these: « filed » is only written once the platform said it. */
const MARKS = {
  invoice_network (c, a) { const i = issued(c, a.id); c.put('invoice', i.id, Object.fromEntries(['network', 'network_ref', 'network_why'].filter((k) => k in a).map((k) => [k, a[k]]))); return { object: 'invoice', id: i.id } },
  invoice_link (c, a) { const i = issued(c, a.id); c.put('invoice', i.id, { pay_link: a.link, pay_ref: a.ref }); return { object: 'invoice', id: i.id } },
  /** An invoice a supplier sent through the platform: `{ ref, seller: { name, siren, vat_number }, values, files }`. It is there to be checked, like any other. */
  bill_received (c, a) {
    const same = (x, y) => !blank(x) && !blank(y) && String(x).replace(/\s/g, '').toUpperCase() === String(y).replace(/\s/g, '').toUpperCase()
    const l = c.M.T('contact')
    const who = l.find((x) => same(x.siren, a.seller.siren)) ?? l.find((x) => same(x.vat_number, a.seller.vat_number)) ?? l.find((x) => same(x.name, a.seller.name))
    const known = who === undefined ? undefined : c.M.T('supplier_invoice').find((b) => b.contact === who.id && same(b.title, a.values.title))
    if (known !== undefined) { if (blank(known.network_ref)) c.put('supplier_invoice', known.id, { network_ref: a.ref }); return { object: 'supplier_invoice', id: known.id, known: true } }
    const contact = who?.id ?? c.row('contact', Object.fromEntries(Object.entries({ name: a.seller.name, kind: 'company', type: 'supplier', siren: a.seller.siren, vat_number: a.seller.vat_number }).filter(([, v]) => !blank(v))))
    const id = c.row('supplier_invoice', { ...Object.fromEntries(Object.entries(a.values).filter(([, v]) => !blank(v))), contact, source: 'platform', ...(a.files?.length > 0 ? { files: a.files } : {}) })
    c.put('supplier_invoice', id, { network_ref: a.ref })
    return { object: 'supplier_invoice', id, known: false }
  },
}
const READ = ['invoice', 'invoice_line', 'supplier_invoice', 'expense', 'payment', 'payment_part', 'bank_line', 'period']

export function moneyAct (db, about, by, sign) {
  const op = about?.op
  if (!isMoneyAct(op)) return no('invalid', 'no such gesture')
  const { object, run } = MONEY_ACTS[op]
  if (!kept(db, object)) return no('no_module', 'the ' + KEEPER[object] + ' module is not on in this app')
  // a total is worked out on every row: somebody who sees some of them only would write a wrong one
  if (db.limited === true && READ.some((k) => has(db, k) && !db.rights(k).see.every((n) => n > 0))) return no('forbidden', 'your rights do not let you see all the accounts')
  return whole(db, op, run, about, by, sign)
}
const whole = (db, op, run, about, by, sign) => db.together(() => {
  try { return { ok: true, op, ...run(context(db, by, sign), about) } } catch (e) { if (e instanceof Refused) return e.answer; throw e }
})
/** One of MARKS, for the host itself. */
export const moneyMark = (db, about, by, sign = {}) => (kept(db, 'invoice') ? whole(db, about.op, MARKS[about.op], about, by, sign) : no('no_module', 'the invoicing module is not on in this app'))
