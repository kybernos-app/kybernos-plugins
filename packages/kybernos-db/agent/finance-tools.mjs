// kybernos-db — the agent's hands in Invoicing, Expenses, Bank and VAT (modules/finance-acts.mjs):
//
//   money_look     what the numbers say: what customers owe, what is to be paid, what the bank shows and what it pays, a month for the accountant. Changes nothing.
//   money_do       one gesture: validate an invoice, note a payment, match a transaction… The rows it writes are refused to records_create and records_update.
//   document_add   a receipt or an invoice sent in the chat becomes an expense or an invoice to pay, with its file. Always to be approved by a person.
//
// Saying yes to an expense or to an invoice to pay is not here: a person does. Nothing here moves money or sends anything.

import { booksOf } from '../core/books.mjs'
import { blank, cents, flat, monthOf } from '../core/money.mjs'
import { MONEY_ACTS, moneyAct } from '../modules/finance-acts.mjs'
import { MONEY_WORDS } from '../modules/finance-words.mjs'
import { createRow, kept, readMoney } from '../modules/finance.mjs'
import { makeSigner } from './signer.mjs'
import { NOT_HELD, WAITING } from './tools.mjs'

export const MONEY_NAMES = ['money_look', 'money_do', 'document_add']
const BY = 'agent'
const LINES_MAX = 100
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const problem = (error, detail, more) => ({ ok: false, error, detail, ...more })
const DB = { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' }
export const DOABLE = Object.keys(MONEY_ACTS).filter((op) => !['expense_ok', 'bill_ok'].includes(op))
const LOOKS = { owed: 'invoice', to_pay: 'supplier_invoice', expenses: 'expense', bank: 'bank_line', month: 'period', entries: 'period' }
const cut = (l) => ({ rows: l.slice(0, LINES_MAX), ...(l.length > LINES_MAX ? { more: l.length - LINES_MAX } : {}) })
const total = (l, f) => cents(l.reduce((n, x) => n + (f(x) ?? 0), 0))

/** The answer of each look, on the numbers of core/money.mjs and core/books.mjs. */
export function moneyLook (db, { what, id, month }) {
  const M = readMoney(db)
  switch (what) {
    case 'owed': {
      const l = M.openInvoices(id)
      return { left: total(l, (i) => i.left), late: total(l.filter(M.isLate), (i) => i.left), ...cut(l.map((i) => ({ id: i.id, title: i.title, customer: M.nameOf(i.contact), total: i.total, left: i.left, due_date: i.due_date ?? null, state: M.stateOf(i), reminders: i.reminders ?? 0, reminded_on: i.reminded_on ?? null }))) }
    }
    case 'to_pay': {
      const l = M.T('supplier_invoice').filter((b) => b.status !== 'paid' && (blank(id) || b.contact === id)).sort((a, b) => ((a.due_date ?? '9') < (b.due_date ?? '9') ? -1 : 1))
      return { left: total(l, M.billLeft), ...cut(l.map((b) => ({ id: b.id, title: b.title, supplier: M.nameOf(b.contact), total: b.total, left: M.billLeft(b), due_date: b.due_date ?? null, late: !blank(b.due_date) && b.due_date < M.today, status: b.status, ...(M.tooMuch(b).length > 0 ? { more_than_ordered_or_received: M.tooMuch(b) } : {}) }))) }
    }
    case 'expenses': {
      const l = M.T('expense').filter((e) => ['incomplete', 'todo', 'repay'].includes(e.status))
      return { to_pay_back: total(l.filter((e) => e.status === 'repay'), M.expenseLeft), ...cut(l.map((e) => ({ id: e.id, title: e.title, who: e.who ?? null, amount: e.amount ?? null, date: e.date ?? null, status: e.status, receipt: (e.receipt ?? []).length > 0, doubt: e.doubt ?? null }))) }
    }
    case 'bank': {
      const l = M.T('bank_line').filter((b) => b.status === 'todo' && (blank(id) || b.id === id)).sort((a, b) => (a.date < b.date ? 1 : -1))
      return { accounts: M.T('bank_account').map((a) => ({ id: a.id, title: a.title, balance: a.balance ?? null, seen: a.seen ?? null })), ...cut(l.map((b) => { const p = M.matchOf(b); return { id: b.id, title: b.title, date: b.date, amount: b.amount, proposed: p === null ? null : { sure: p.sure, why: p.why, title: p.title ?? null, ...(p.parts ? { parts: p.parts } : {}), ...(p.category ? { category: p.category } : {}), ...(p.fee ? { fee: p.fee } : {}) } } })) }
    }
    default: {
      const B = booksOf(M)
      const m = monthOf(month) || monthOf(M.today)
      if (what === 'entries') return { month: m, ...cut(B.entries(m)) }
      const { rows, collected, deductible, due } = B.vatOf(m)
      return { month: m, closed: M.closedOn(m + '-01'), vat: { rows, collected, deductible, due }, missing: B.missing(m).slice(0, LINES_MAX) }
    }
  }
}

export function moneyTools (service, ports = {}) {
  const signer = typeof ports.signer === 'function' ? ports.signer : makeSigner()
  const hold = typeof ports.hold === 'function' ? ports.hold : () => NOT_HELD
  const { documents } = ports
  const output = (render) => ({ schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (args, v) => [{ type: 'text', text: render(v) }] })
  const failed = (v) => { const { ok, error, detail, ...more } = v; return 'Not done: ' + error + (detail ? ' — ' + detail : '') + (Object.keys(more).length > 0 ? ' ' + JSON.stringify(more) : '') }
  const open = (a) => {
    const t = service.resolve(a.db)
    if (!t.ok) return { err: problem(t.code, t.message) }
    return t.db.published === true ? { err: problem('published', 'This app is published: work in the web app.') } : t
  }
  const said = (render) => output((v) => (v.ok ? render(v) : v.waiting ? 'Nothing is changed yet.' + WAITING(v) : failed(v)))
  return [{
    name: 'money_look',
    description: 'Works out what the invoices, the expenses and the bank say, without changing anything. what = owed (what customers still owe and what is late; `id` of a contact for one of them), to_pay (invoices of suppliers, what is left on each, what is billed above the order), expenses (to complete, to approve, to pay back), bank (transactions that match nothing yet, with what is proposed for each and why), month (`month` like 2027-01: its VAT, and what is missing before it is closed), entries (the accounting entries of a month). Use it instead of adding up rows yourself. The VAT is an estimate: the accountant has the last word.',
    parameters: { type: 'object', additionalProperties: false, required: ['what'], properties: { db: DB, what: { type: 'string', enum: Object.keys(LOOKS) }, id: { type: 'string', description: 'A contact (owed, to_pay) or a transaction (bank).' }, month: { type: 'string', description: 'Like 2027-01. This month when left out.' } } },
    output: output((v) => (v.ok ? JSON.stringify(v) : failed(v))),
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = open(a)
      if (t.err) return t.err
      if (!Object.hasOwn(LOOKS, a.what)) return problem('invalid', '`what` is one of ' + Object.keys(LOOKS).join(', '))
      if (a.month !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month)) return problem('invalid', '`month` is written like 2027-01')
      if (!kept(t.db, LOOKS[a.what])) return problem('no_module', 'this module is not on in this app')
      return { ok: true, what: a.what, ...moneyLook(t.db, a) }
    },
  }, {
    name: 'money_do',
    description: 'One gesture of Invoicing, Expenses, Bank or VAT. It writes every row it needs, or none: the states, the numbers and the totals it changes are refused to records_create and records_update. A validated invoice never changes again: it is corrected by a credit note. Validate an invoice, close a month or note a payment only when the person asked for it. It moves no money and sends nothing: never say that a payment was made or that an invoice was sent. Approving an expense or an invoice to pay is for a person, on the page. Never make up an amount, a date or a reason: ask. The gestures and what they are given:\n' +
      DOABLE.map((op) => op + ': ' + MONEY_WORDS[op].en.replace(/:$/, '') + ' — ' + MONEY_WORDS[op].args).join('\n') +
      '\nA draft invoice is an ordinary row, written with records_create: invoice (contact, subject), then its invoice_line (invoice, title, quantity, price before tax). A subscription and a supplier_invoice too.',
    parameters: {
      type: 'object', additionalProperties: false, required: ['op', 'about'],
      properties: { db: DB, op: { type: 'string', enum: DOABLE }, about: { type: 'object', additionalProperties: true, description: 'What the gesture is given, as listed.' }, reason: { type: 'string', description: 'Why, in a few of the person’s words. It stays in the Journal.' } },
    },
    output: said((v) => 'Done. ' + JSON.stringify(v) + WAITING(v)),
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const t = open(a)
      if (t.err) return t.err
      if (!DOABLE.includes(a.op)) return problem('invalid', ['expense_ok', 'bill_ok'].includes(a.op) ? 'a person approves it, on the page' : 'no such gesture')
      const about = { ...(plain(a.about) ? a.about : {}), op: a.op }
      if (about.anyway === true && blank(a.reason)) return problem('invalid', '`anyway` is the choice of the person: say theirs in `reason`')
      const sign = signer(exec, a.reason)
      const held = hold(t.db, sign, a.reason)
      const wait = held.take({ op: 'supply', object: MONEY_ACTS[a.op].object, about })
      if (wait !== null) return wait.held ? { ok: false, error: 'waiting', ...held.close() } : problem(wait.error, wait.detail)
      const r = moneyAct(t.db, about, BY, sign)
      if (r.ok) return r
      const { ok, code, message, ...more } = r
      return problem(code, message, more)
    },
  }, ...(documents === undefined ? [] : [{
    name: 'document_add',
    description: 'A receipt, a ticket or an invoice from a supplier that the person sent in this chat becomes a record with its file: an expense (« to approve »), or an invoice to pay (« to check »). Call it when they ask to add, scan or put away such a document. It reads the file itself; give in `fields` only what the person said (who paid, why, the category) or what you read on the picture yourself when it answers that it could not be read. What was not found is left empty and what is doubtful is written in « To check »: say it. It refuses a document that is already there. One call for each document.',
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        db: DB, file: { type: 'string', description: 'The name of the file in the chat. The last one sent when left out.' },
        kind: { type: 'string', enum: ['expense', 'bill'], description: 'expense: already paid. bill: an invoice from a supplier, to be paid. What the document says when left out.' },
        fields: { type: 'object', additionalProperties: true, description: 'Expense: title (the seller), amount (with tax), vat, date, category, who (who paid it), paid_with (own: their own money, company), notes (why, with whom). Bill: contact (the id of the supplier), title (its number), issue_date, due_date, subtotal, vat, total, category, subject.' },
        again: { type: 'boolean', description: 'True only when the person said that it is not the same as the one already there.' },
      },
    },
    output: said((v) => 'Added. ' + JSON.stringify(v)),
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const t = open(a)
      if (t.err) return t.err
      const { db } = t
      const files = documents.sent(exec)
      const file = blank(a.file) ? files[0] : files.find((f) => f.name === a.file) ?? files.find((f) => flat(f.name).includes(flat(a.file)))
      if (file === undefined) return problem('no_file', files.length === 0 ? 'no file was sent in this chat' : 'no file of that name in this chat', { files: files.map((f) => f.name) })
      let bytes
      try { bytes = await file.bytes() } catch (e) { return problem('unread', 'the file could not be opened') }
      const given = plain(a.fields) ? { ...a.fields } : {}
      let r = await documents.understand(bytes)
      if (!r.ok && r.error === 'other' && a.kind === undefined) return problem('other', r.detail)
      // not readable here: what the agent saw on the picture will do, and is to be checked
      if (!r.ok) { if (blank(given.amount) && blank(given.total)) return problem(r.error, r.detail); r = { ok: true, kind: a.kind ?? 'expense', values: {}, doubts: ['total', 'date'], missing: [], by: 'agent' } }
      if (a.kind !== undefined) r = { ...r, kind: a.kind }
      const p = documents.placed(db, r, given)
      if (!p.ok) return p
      if (p.twin !== null && a.again !== true) return problem('already', 'this document is already there', { twin: p.twin })
      const row = { ...p.row }
      if (p.object === 'supplier_invoice' && blank(row.contact)) {
        const name = flat(p.seller)
        const same = db.list('contact').filter((c) => !blank(c.values.name) && name !== '' && (flat(c.values.name) === name || name.includes(flat(c.values.name)) || flat(c.values.name).includes(name)))
        if (same.length !== 1) return problem('supplier', 'which contact is the supplier? give fields.contact, after creating it with records_create if it is not there', { seller: p.seller, contacts: same.slice(0, 10).map((c) => ({ id: c.id, name: c.values.name })), read: row })
        row.contact = same[0].id
      }
      const put = db.attach(bytes, { name: file.name, type: file.type })
      if (!put.ok) return problem(put.code, put.message)
      const values = { ...row, [p.object === 'expense' ? 'receipt' : 'files']: [put.file] }
      const sign = signer(exec, a.reason)
      const held = hold(db, sign, a.reason)
      const wait = held.take({ op: 'create', object: p.object, values })
      if (wait !== null) return wait.held ? { ok: false, error: 'waiting', ...held.close() } : problem(wait.error, wait.detail)
      const saved = createRow(db, p.object, values, BY, sign)
      if (!saved.ok) return problem(saved.code, saved.message)
      return { ok: true, object: p.object, id: saved.record.id, title: saved.record.values.title, amount: saved.record.values.amount ?? saved.record.values.total ?? null, status: saved.record.values.status, to_check: p.doubt, read_by: r.by }
    },
  }])]
}
