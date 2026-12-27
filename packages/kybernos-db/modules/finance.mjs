// The company, the payments, the invoices, the expenses, the bank and the months (finance.json and the modules that need it): what a row of them must hold, whoever writes it. The gestures that change
// several of them at once (validate, credit, pay, match, close…) are in finance-acts.mjs.
//
// These are the ways in for whoever writes rows of any table: the same calls as orders.mjs, which they carry on to; appointments.mjs is built on them.
//
//   an invoice that was validated never changes, nor do its lines: a credit note corrects it. Its number is given when it is validated, one after the other, so it is never typed
//   totals, what is left and the states that follow from payments are worked out (core/money.mjs) and written after each change; nobody types them
//   a payment says what it pays through its parts, which only a gesture writes. Taken away, what it paid is due again
//   nothing changes in a month that was closed
//
// `readMoney(db, today)` is core/money.mjs on this base. Nothing here knows of modules being installed (shipped.mjs).

import { blank, cents, moneyOf, monthOf } from '../core/money.mjs'
import { languageOfDb } from './engine.mjs'
import * as orders from './orders.mjs'
import { following, has, hereToday, live, no, tablesOf } from './supply.mjs'

export * from './orders.mjs'

export const FINANCE = 'finance'
/** The module that owns each table: a table of the same name somebody made is left alone. */
export const KEEPER = Object.freeze({
  own_company: FINANCE, tax: FINANCE, payment: FINANCE, payment_part: FINANCE,
  invoice: 'invoicing', invoice_line: 'invoicing', subscription: 'invoicing', supplier_invoice: 'invoicing', supplier_invoice_line: 'invoicing',
  expense: 'expenses', bank_account: 'bank', bank_line: 'bank', period: 'books',
})
/** What only a gesture writes; null: the whole row. */
const GUARDED = Object.freeze({
  payment_part: null, period: null, payment: ['status', 'till'], invoice: ['status', 'kind', 'subtotal', 'vat', 'total', 'left', 'origin', 'subscription', 'sales_order_id', 'network', 'network_ref', 'network_why', 'pay_link', 'pay_ref', 'reminders', 'reminded_on', 'frozen'],
  subscription: ['day'], invoice_line: ['rate', 'source'], supplier_invoice: ['status', 'left', 'network_ref'], expense: ['status', 'billed'], bank_line: ['status', 'payments', 'note', 'fee', 'category', 'key', 'made'],
})
const FIRST = Object.freeze({
  own_company: { regime: 'cash', nature: 'both', days: 30 }, tax: { scope: 'both' }, payment: { direction: 'in', method: 'transfer', status: 'pending' },
  invoice: { kind: 'invoice', status: 'draft', currency: 'eur', network: 'none', subtotal: 0, vat: 0, total: 0, left: 0 }, invoice_line: { quantity: 1 }, subscription: { every: 'month', status: 'active' },
  supplier_invoice: { status: 'check', source: 'hand' }, supplier_invoice_line: { quantity: 1 }, expense: { paid_with: 'company' }, bank_account: { how: 'import' }, bank_line: { status: 'todo' },
})
/** The date that puts a row in a month. */
const DATED = Object.freeze({ payment: 'date', supplier_invoice: 'issue_date', expense: 'date', bank_line: 'date' })
/** What still changes on an invoice to pay that was accepted, and on an expense that was approved. */
const STILL = Object.freeze({ supplier_invoice: ['notes', 'subject', 'category', 'files', 'due_date', 'doubt'], expense: ['notes', 'category', 'rebill', 'doubt'], payment: ['title', 'notes', 'ref', 'method', 'contact'] })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** The table is there and it is the module's. */
export const kept = (db, object) => Object.hasOwn(KEEPER, object) && db.published !== true && db.modules().some((m) => m.id === KEEPER[object] && m.state === 'active' && m.objects.includes(object))
export const readMoney = (db, today = hereToday()) => moneyOf(tablesOf(db), { today, orders: kept(db, 'invoice') })

const orderPrefix = 'sales-order:'
const orderLine = line => line?.source?.startsWith(orderPrefix) === true
// A 1.0 installation may have its own custom field with the same name. Only trust our header.
export function orderInvoices (db, M) {
  const version = db.modules().find(m => m.id === 'invoicing')?.version
  const header = version === '1.1.0' && db.objects().find(o => o.key === 'invoice')?.fields.some(f => f.key === 'sales_order_id' && f.type === 'text') === true
  const sources = new Map()
  const add = (id, order) => {
    if (!sources.has(id)) sources.set(id, new Set())
    sources.get(id).add(order)
  }
  for (const l of M.T('invoice_line')) if (orderLine(l)) add(l.invoice, l.source.slice(orderPrefix.length))
  const active = M.T('invoice').filter(x => M.kindOf(x) === 'invoice' && (!M.isOut(x) || Math.abs(M.worth(x)) >= 0.005))
  if (header) for (const x of active) if (x.sales_order_id) add(x.id, x.sales_order_id)
  const matching = order => active.filter(x => sources.get(x.id)?.has(order))
  const legacy = active.filter(x => !sources.has(x.id) && !blank(x.order))
  // Labels are evidence of possible duplicates, never authority to assign an order ID.
  function ambiguous (order, candidates = legacy) {
    if (!candidates.length) return false
    const overlaps = (title, contact) => candidates.some(x => x.order === title && (blank(x.contact) || blank(contact) || x.contact === contact))
    if (overlaps(order.title, order.contact)) return true
    // Keep each title paired with the customer at that revision, not every past customer.
    let title, contact
    for (let after = 0; ; ) {
      const page = db.journal({ object: 'orders', record: order.id, after, limit: 500 })
      if (!page.length) return false
      for (const { set } of page) {
        if (!set || !('title' in set || 'contact' in set)) continue
        if ('title' in set) title = set.title
        if ('contact' in set) contact = set.contact
        if (overlaps(title, contact)) return true
      }
      if (page.length < 500) return false
      if (!(page.at(-1).seq > after)) return true
      after = page.at(-1).seq
    }
  }
  function conflictsOnRestore (parent) {
    const old = legacy.find(x => x.id === parent)
    if (!legacy.length || (!old && !sources.has(parent))) return false
    for (const x of active) {
      if (!old && x.id !== parent) continue
      for (const id of sources.get(x.id) ?? []) {
        const order = has(db, 'orders') ? db.get('orders', id)?.values : null
        const candidates = old ? [old] : legacy
        if (candidates.some(l => l.order === x.order && (blank(l.contact) || blank(x.contact) || l.contact === x.contact))) return true
        if (order && ambiguous({ ...order, id }, candidates)) return true
      }
    }
    return false
  }
  return { header, supported: header || version === '1.0.0', sources, matching, ambiguous, conflictsOnRestore }
}
/** Every number ever given in a table: a deleted record keeps its own. */
export const titlesOf = (db, object) => db.list(object, { deleted: 'all' }).map((r) => r.values.title)
const shut = (date) => no('month_closed', 'this month is closed: open it again first', { month: monthOf(date) })
/** A bank transaction is matched with this payment. */
const banked = (M, id) => M.T('bank_line').some((l) => (l.payments ?? []).includes(id))
const idNumber = (v) => String(v).replace(/[\s.]/g, '').toUpperCase()

/** The changes made right: `{ ok: true, changes }`, or the refusal. `was` is the values before, null for a new row. */
function settled (db, object, id, was, given) {
  if (GUARDED[object] === null) return no('by_gesture', object === 'period' ? 'a month is closed or opened again, not typed' : 'what a payment pays is said when it is noted: use the gesture')
  const changes = { ...given }
  for (const k of GUARDED[object] ?? []) {
    if (!(k in changes)) continue
    if (k === 'sales_order_id' && db.modules().some(m => m.id === 'invoicing' && m.version === '1.0.0')) continue // custom field, not ours
    if (was === null ? blank(changes[k]) || same(changes[k], FIRST[object]?.[k]) : same(changes[k], was[k])) { if (was !== null || blank(changes[k])) delete changes[k]; continue }
    return no('by_gesture', '"' + k + '" is not typed: use the gesture that does it (validate, credit, pay, approve, match…)', { field: k })
  }
  if (was !== null) for (const k of Object.keys(changes)) if (same(changes[k], was[k])) delete changes[k]
  const first = was === null ? Object.fromEntries(Object.entries(FIRST[object] ?? {}).filter(([k]) => blank(changes[k]))) : {}
  const v = { ...was, ...first, ...changes }
  const out = { ...first, ...changes }
  const set = (more) => { Object.assign(out, more); Object.assign(v, more) }
  const today = hereToday()
  const M = readMoney(db, today)
  const say = (en, fr) => (languageOfDb(db) === 'fr' ? fr : en)
  if (was !== null && Object.keys(changes).length === 0) return { ok: true, changes: {} }
  const dated = DATED[object]
  if (dated !== undefined) {
    if (was === null && blank(v[dated])) set({ [dated]: today })
    for (const d of [was?.[dated], v[dated]]) if (M.closedOn(d)) return shut(d)
  }

  switch (object) {
    case 'own_company':
      if (was === null && db.count(object) > 0) return no('one_company', 'there is one company in an app: change it')
      for (const k of ['invoice_prefix', 'deposit_prefix', 'credit_prefix']) if (!blank(changes[k]) && /\d$/.test(changes[k])) return no('invalid', 'the start of a number does not end with a figure')
      if (typeof changes.days === 'number' && !(changes.days >= 0 && changes.days <= 120)) return no('invalid', 'a delay is between 0 and 120 days')
      for (const k of ['siren', 'vat_number', 'iban']) if (!blank(changes[k])) set({ [k]: idNumber(changes[k]) })
      break
    case 'tax': if (!(typeof v.rate === 'number' && v.rate >= 0 && v.rate <= 100)) return no('invalid', 'a rate is between 0 and 100 %'); break
    case 'payment': {
      if (!(v.amount > 0)) return no('invalid', 'the amount of a payment is more than zero')
      if (was === null) break
      const bound = M.of('payment_part', 'payment', id).length > 0 || banked(M, id)
      const field = bound ? Object.keys(changes).find((k) => !STILL.payment.includes(k)) : undefined
      if (field !== undefined) return no('fixed', 'this payment already pays something: delete it and note it again', { field })
      break
    }
    case 'invoice': {
      if (was !== null && was.status !== 'draft') return no('issued', 'a validated invoice does not change any more: make a credit note', { field: Object.keys(changes)[0] })
      if (was === null) set({ title: say('Draft', 'Brouillon') })
      else if ('title' in changes) return no('by_gesture', 'the number is given when the invoice is validated', { field: 'title' })
      if (blank(v.issue_date)) set({ issue_date: today })
      if (blank(v.due_date) || (was !== null && 'contact' in changes && !('due_date' in changes))) set({ due_date: M.dueFor(v.contact, v.issue_date) })
      if (v.due_date < v.issue_date) return no('dates', 'it cannot be due before its own date')
      if (blank(v.currency) || v.currency === 'eur') set({ rate: null })
      else if ('rate' in changes && !blank(changes.rate) && !(changes.rate > 0)) return no('invalid', 'an exchange rate is more than zero')
      break
    }
    case 'invoice_line': {
      if (orderLine(was) && v.invoice !== was.invoice) return no('order_source', 'an order line cannot transfer its source to another draft')
      for (const pid of new Set([was?.invoice, v.invoice].filter((x) => !blank(x)))) { const p = live(db, 'invoice', pid); if (p !== null && p.values.status !== 'draft') return no('issued', 'a validated invoice does not change any more: make a credit note') }
      const inv = live(db, 'invoice', v.invoice)
      if (inv === null) return no('no_parent', 'this line belongs to nothing: say which invoice it is for')
      if (typeof changes.discount === 'number' && !(changes.discount >= 0 && changes.discount <= 100)) return no('invalid', 'a discount is between 0 and 100 %')
      if (typeof changes.quantity === 'number' && changes.quantity < 0) return no('invalid', 'a quantity is zero or more: a credit note gives back')
      if (typeof changes.price === 'number' && changes.price < 0) return no('invalid', 'a price is zero or more: use a discount or a credit note')
      if (blank(v.tax) && was === null) { const t = M.taxFor(inv.values.contact); if (t !== undefined) set({ tax: t.id }) }
      set({ rate: M.get('tax', v.tax)?.rate ?? 0 })
      if (was === null && blank(v.rank)) set({ rank: M.linesOf(v.invoice).reduce((n, l) => Math.max(n, l.rank ?? 0), 0) + 1 })
      break
    }
    case 'subscription':
      if (!(v.amount > 0)) return no('invalid', 'the amount is more than zero')
      if (blank(v.next_date)) set({ next_date: today })
      if (was === null || 'next_date' in changes) set({ day: Number(v.next_date.slice(8)) })
      if (blank(v.tax)) set({ tax: M.taxFor(v.contact)?.id ?? null })
      break
    case 'supplier_invoice': {
      if (was !== null && !['check', 'dispute'].includes(was.status)) { const f = Object.keys(changes).find((k) => !STILL.supplier_invoice.includes(k)); if (f !== undefined) return no('accepted', 'this invoice was accepted: dispute it to change it', { field: f }) }
      if (M.T(object).some((b) => b.id !== id && b.contact === v.contact && idNumber(b.title) === idNumber(v.title))) return no('twice', 'this supplier already sent an invoice with this number')
      if ('order' in changes && !blank(v.order) && has(db, 'purchase_order')) { const o = M.purchase(v.order); if (o === undefined) return no('missing', 'no purchase order has this number'); if (o.contact !== v.contact) return no('wrong_supplier', 'this order is for another supplier') }
      // two of the three amounts give the third one
      const [a, b, t] = [v.subtotal, v.vat, v.total]
      if ('total' in changes && !('subtotal' in changes) && !blank(t)) set({ subtotal: cents(t - (b ?? 0)) })
      else if (blank(a) && !blank(t)) set({ subtotal: cents(t - (b ?? 0)) })
      else if (!blank(a)) set({ total: cents(a + (b ?? 0)) })
      if (!blank(v.total) && Math.abs(v.vat ?? 0) > Math.abs(v.total)) return no('invalid', 'the VAT is more than the total')
      if (blank(v.due_date)) set({ due_date: v.issue_date })
      break
    }
    case 'supplier_invoice_line': {
      const bill = live(db, 'supplier_invoice', v.bill)
      if (bill === null) return no('no_parent', 'this line belongs to nothing: say which invoice it is for')
      if (!['check', 'dispute'].includes(bill.values.status)) return no('accepted', 'this invoice was accepted: dispute it to change it')
      break
    }
    case 'expense': {
      if (was !== null && !['incomplete', 'todo', 'refused'].includes(was.status)) {
        // a receipt that comes later is welcome, one that was read is not taken away
        const f = Object.keys(changes).find((k) => !STILL.expense.includes(k) && !(k === 'receipt' && (was.receipt ?? []).length === 0))
        if (f !== undefined) return no('approved', 'this expense was approved: open it again to change it', { field: f })
        break
      }
      if (!blank(v.amount) && !(v.amount > 0)) return no('invalid', 'the amount is more than zero')
      if (!blank(v.vat) && !(v.vat >= 0 && v.vat <= (v.amount ?? 0))) return no('invalid', 'the VAT is between zero and the amount')
      if (v.date > today) return no('dates', 'an expense is not in the future')
      if ((was?.status ?? 'todo') !== 'refused') set({ status: (v.receipt ?? []).length > 0 ? 'todo' : 'incomplete' })
      break
    }
    case 'bank_line':
      if (was !== null && was.status !== 'todo') { const f = Object.keys(changes)[0]; return no('matched', 'this transaction is matched: undo it first', { field: f }) }
      if (typeof v.amount !== 'number' || v.amount === 0) return no('invalid', 'a transaction has an amount')
      if (blank(v.account)) set({ account: M.T('bank_account')[0]?.id ?? null })
      break
    default:
  }
  return { ok: true, changes: out }
}

/** The totals of an invoice, and of the one it is about, written when they changed. */
export function refresh (db, object, id, by, sign) {
  if (blank(id) || !kept(db, object)) return { ok: true }
  const M = readMoney(db)
  const row = M.get(object, id)
  if (row === undefined) return { ok: true }
  const want = object === 'invoice' ? M.figures(row)
    : object === 'supplier_invoice' ? (() => { const left = M.billLeft(row); return { left, ...(['ok', 'paid'].includes(row.status) ? { status: left === 0 && (row.total ?? 0) !== 0 ? 'paid' : 'ok' } : {}) } })()
      : object === 'expense' && row.paid_with === 'own' && ['repay', 'repaid'].includes(row.status) ? { status: M.expenseLeft(row) === 0 ? 'repaid' : 'repay' } : {}
  const changes = Object.fromEntries(Object.entries(want).filter(([k, v]) => !same(v, row[k])))
  if (Object.keys(changes).length > 0) { const r = db.update(object, id, changes, by, sign); if (!r.ok) return r }
  return object === 'invoice' ? refresh(db, object, row.origin, by, sign) : { ok: true }
}
/** What a payment pays, worked out again; an order paid ahead is shared between its invoices. */
export function refreshPaid (db, parts, by, sign) {
  for (const p of parts) {
    for (const k of ['invoice', 'supplier_invoice', 'expense']) { const r = refresh(db, k, p[k], by, sign); if (!r.ok) return r }
    if (!blank(p.order)) for (const b of readMoney(db).T('supplier_invoice').filter((x) => x.order === p.order)) { const r = refresh(db, 'supplier_invoice', b.id, by, sign); if (!r.ok) return r }
  }
  return { ok: true }
}

/** What follows a write. */
function after (db, object, rec, was, by, sign) {
  const s = following(sign)
  const v = rec.values
  if (object === 'invoice_line') { for (const id of new Set([v.invoice, was?.invoice])) { const r = refresh(db, 'invoice', id, by, s); if (!r.ok) return r } return { ok: true } }
  if (object === 'invoice') {
    // another customer may have another VAT: the lines that nobody chose one for would be wrong, so they follow
    if (was !== null && was.contact !== v.contact) {
      const M = readMoney(db)
      const [old, now] = [M.taxFor(was.contact), M.taxFor(v.contact)]
      if (old !== undefined && now !== undefined && old.id !== now.id) for (const l of M.linesOf(rec.id)) if (l.tax === old.id) { const r = db.update('invoice_line', l.id, { tax: now.id, rate: now.rate ?? 0 }, by, s); if (!r.ok) return r }
    }
    return refresh(db, object, rec.id, by, s)
  }
  if (object === 'supplier_invoice') return refresh(db, object, rec.id, by, s)
  if (object === 'tax') {
    if (v.usual === true && was?.usual !== true) for (const t of db.list(object)) if (t.id !== rec.id && t.values.usual === true) { const r = db.update(object, t.id, { usual: false }, by, s); if (!r.ok) return r }
    if (was !== null && was.rate !== v.rate && kept(db, 'invoice_line')) {
      const M = readMoney(db)
      for (const l of M.of('invoice_line', 'tax', rec.id)) if (M.get('invoice', l.invoice)?.status === 'draft') { const r = db.update('invoice_line', l.id, { rate: v.rate }, by, s); if (!r.ok) return r; const q = refresh(db, 'invoice', l.invoice, by, s); if (!q.ok) return q }
    }
  }
  return { ok: true }
}

const neat = (db, object, values) => {
  if (object !== 'contact' || !plain(values) || !kept(db, 'own_company')) return { ok: true, values }
  const out = { ...values }
  for (const k of ['siren', 'vat_number']) if (!blank(out[k])) out[k] = idNumber(out[k])
  if (!blank(out.siren) && (out.country ?? 'fr') === 'fr' && /^\d+$/.test(out.siren) && ![9, 14].includes(out.siren.length)) return no('siren', 'a SIREN has 9 figures')
  if (/^\d{14}$/.test(out.siren ?? '')) out.siren = out.siren.slice(0, 9)
  return { ok: true, values: out }
}

// ── the ways in ──────────────────────────────────────────────────────────────────────────────────────────────

export function createRow (db, object, values, by, sign) {
  if (!plain(values) || !kept(db, object)) { const n = neat(db, object, values); return n.ok ? orders.createRow(db, object, n.values, by, sign) : n }
  return db.together(() => {
    const s = settled(db, object, undefined, null, values)
    if (!s.ok) return s
    const r = db.create(object, s.changes, by, sign)
    if (!r.ok) return r
    const a = after(db, object, r.record, null, by, sign)
    return a.ok ? { ...r, record: db.get(object, r.record.id) } : a
  })
}
const changed = (go) => (db, object, id, changes, by, sign, reason) => {
  if (!plain(changes) || !kept(db, object)) { const n = neat(db, object, changes); return n.ok ? go(db, object, id, n.values, by, sign, reason) : n }
  return db.together(() => {
    const was = db.get(object, id)
    const s = was === null ? { ok: true, changes } : settled(db, object, id, was.values, changes)
    if (!s.ok) return s
    const r = db.update(object, id, s.changes, by, sign)
    if (!r.ok) return r
    const a = after(db, object, db.get(object, id), was.values, by, sign)
    return a.ok ? { ...r, record: db.get(object, id) } : a
  })
}
export const changeRow = changed(orders.changeRow)
export const updateRow = changed(orders.updateRow)

/** Why a record stays. */
function stays (db, object, rec) {
  const v = rec.values
  const M = readMoney(db)
  if (GUARDED[object] === null) return no('by_gesture', object === 'period' ? 'a month is never deleted' : 'take away the payment, not what it pays')
  if (M.closedOn(v[DATED[object]])) return shut(v[DATED[object]])
  switch (object) {
    case 'own_company': return no('one_company', 'the company stays: change it')
    case 'tax': return M.of('invoice_line', 'tax', rec.id).some((l) => M.get('invoice', l.invoice)?.status === 'draft') ? no('tax_used', 'a draft uses this rate') : null
    case 'invoice':
      if (v.status !== 'draft') return no('issued', 'a validated invoice is never deleted: make a credit note')
      return M.of('invoice', 'origin', rec.id).some(M.isOut) ? no('has_deposit', 'a deposit was asked on this draft: it stays') : null
    case 'invoice_line': {
      const parent = M.get('invoice', v.invoice)
      if (parent && parent.status !== 'draft') return no('issued', 'a validated invoice does not change any more: make a credit note')
      if (parent && orderLine(v) && !M.linesOf(v.invoice).some(l => l.id !== rec.id && l.source === v.source)) return no('order_source', 'edit the last source line or remove the entire draft')
      return null
    }
    case 'supplier_invoice': return !['check', 'dispute'].includes(v.status) || M.parts('supplier_invoice', rec.id).length > 0 ? no('accepted', 'this invoice was accepted: it stays') : null
    case 'supplier_invoice_line': return !['check', 'dispute', undefined].includes(M.get('supplier_invoice', v.bill)?.status) ? no('accepted', 'this invoice was accepted: dispute it to change it') : null
    case 'expense': return M.parts('expense', rec.id).length > 0 ? no('paid', 'it was already paid: delete the payment first') : ['ok', 'repay', 'repaid'].includes(v.status) ? no('approved', 'this expense was approved: open it again first') : null
    case 'payment': return banked(M, rec.id) ? no('matched', 'a bank transaction is matched with it: undo it first') : null
    case 'bank_account': return M.of('bank_line', 'account', rec.id).length > 0 ? no('account_used', 'this account has transactions: it stays') : null
    case 'bank_line': return v.status !== 'todo' ? no('matched', 'this transaction is matched: undo it first') : null
    default: return null
  }
}
/** The lines each record takes with it. */
const CHILDREN = Object.freeze({ invoice: [['invoice_line', 'invoice']], supplier_invoice: [['supplier_invoice_line', 'bill']], payment: [['payment_part', 'payment']] })

export function removeRow (db, object, id, by, sign) {
  if (!kept(db, object)) return orders.removeRow(db, object, id, by, sign)
  return db.together(() => {
    const rec = db.get(object, id)
    if (rec === null || rec.deleted !== null) return db.remove(object, id, by, sign)
    const why = stays(db, object, rec)
    if (why !== null) return why
    const s = following(sign)
    const lines = (CHILDREN[object] ?? []).flatMap(([key, field]) => db.list(key).filter((l) => l.values[field] === id).map((l) => [key, l]))
    const gone = lines.map(([, l]) => l.values)
    const r = db.remove(object, id, by, sign)
    if (!r.ok) return r
    for (const [key, l] of lines) { const q = db.remove(key, l.id, by, s); if (!q.ok) return q }
    // what a deleted draft had billed can be billed again
    for (const l of object === 'invoice' ? gone : object === 'invoice_line' ? [rec.values] : []) if (/^expense:/.test(l.source ?? '') && kept(db, 'expense') && live(db, 'expense', l.source.slice(8)) !== null) { const e = db.update('expense', l.source.slice(8), { billed: null }, by, s); if (!e.ok) return e }
    if (object === 'payment') { const p = refreshPaid(db, gone, by, s); if (!p.ok) return p }
    if (object === 'invoice_line') { const p = refresh(db, 'invoice', rec.values.invoice, by, s); if (!p.ok) return p }
    if (object === 'invoice') { const p = refresh(db, 'invoice', rec.values.origin, by, s); if (!p.ok) return p }
    return r
  })
}
/** A record comes back with the lines that went with it. */
export function restoreRow (db, object, id, by, sign) {
  if (!kept(db, object)) return orders.restoreRow(db, object, id, by, sign)
  return db.together(() => {
    const rec = db.get(object, id)
    if (rec === null || rec.deleted === null) return db.restore(object, id, by, sign)
    const M = readMoney(db)
    if (GUARDED[object] === null) return no('by_gesture', 'take back the gesture instead')
    if (M.closedOn(rec.values[DATED[object]])) return shut(rec.values[DATED[object]])
    if (object === 'invoice_line' && M.get('invoice', rec.values.invoice)?.status !== 'draft') return no('issued', 'a validated invoice does not change any more: make a credit note')
    const s = following(sign)
    const r = db.restore(object, id, by, sign)
    if (!r.ok) return r
    const back = []
    for (const [key, field] of CHILDREN[object] ?? []) for (const l of db.list(key, { deleted: true })) if (l.values[field] === id && l.deleted.at >= rec.deleted.at) { const q = db.restore(key, l.id, by, s); if (!q.ok) return q; back.push(l.values) }
    if (object === 'payment') {
      // something else may have paid it since
      const N = readMoney(db)
      for (const p of back) for (const [k, total] of [['invoice', (x) => Math.abs(x.total)], ['supplier_invoice', (x) => x.total ?? 0], ['expense', (x) => x.amount ?? 0]]) { const x = N.get(k, p[k]); if (x !== undefined && N.paid(k, x.id) > total(x) + 0.005) return no('paid', 'it was paid another way since') }
      const p = refreshPaid(db, back, by, s)
      if (!p.ok) return p
    }
    if (object === 'invoice' || (object === 'invoice_line' && orderLine(rec.values))) {
      // Check the restored family inside the transaction so a refusal rolls back children too.
      const parent = object === 'invoice' ? id : rec.values.invoice
      const { supported, sources, matching, conflictsOnRestore } = orderInvoices(db, readMoney(db))
      if (!supported) return no('unexpected_shape', 'verify the invoicing module before restoring')
      const ids = sources.get(parent)
      if (ids && (ids.size > 1 || matching([...ids][0]).some(x => x.id !== parent))) return no('twice', 'verify the order: another invoice or conflicting source prevents restoration')
      if (conflictsOnRestore(parent)) return no('twice', 'verify the older invoice before restoring a possible duplicate')
    }
    if (object === 'invoice') { const p = refresh(db, object, id, by, s); if (!p.ok) return p }
    if (object === 'invoice_line') { const p = refresh(db, 'invoice', rec.values.invoice, by, s); if (!p.ok) return p }
    return { ...r, record: db.get(object, id) }
  })
}
