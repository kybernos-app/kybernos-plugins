// kybernos/db#money — what an invoice is worth, what is left to pay on it, and what a bank transaction pays. Pure: no disk, no clock. The page shows what these say and the host writes what these say
// (modules/finance.mjs, modules/finance-acts.mjs).
//
//   const M = moneyOf(T, { today })      T(table) → [{ id, at, ...values }], as for core/supply.mjs. A table that is not there is [], so each module works without the others.
//                                        `orders`: a payment can name an order of Purchases, which needs Invoicing.
//
// The lines of an invoice are in its own currency; its totals are in the currency of the base (`rate`: what one unit is worth). A credit note has totals under zero.
// The VAT is worked out once per rate, on the sum of the lines, as it is printed.

import { isDate } from './dates.mjs'
import { dayTotals } from './till.mjs'
import { nextNumber, plusDays, round } from './supply.mjs'

const CENT = 0.005
export const blank = (v) => v === undefined || v === null || v === ''
/** An amount to the cent, half away from zero, whatever the binary fraction says (1.005 is 1.01). */
export const cents = (n) => { const r = Math.sign(n) * Math.round((Math.abs(n) + 1e-9) * 100) / 100; return r === 0 || !Number.isFinite(r) ? 0 : r }
const sum = (l, f) => cents(l.reduce((n, x) => n + (f(x) ?? 0), 0))
const near = (a, b) => Math.abs(a - b) < CENT
export const monthOf = (d) => String(d ?? '').slice(0, 7)
export const PAY_DAYS = Object.freeze({ now: 0, d15: 15, d30: 30, d45: 45, d60: 60 })
export const COMPANY = Object.freeze({ days: 30, regime: 'cash', nature: 'both', invoice_prefix: 'FAC-{Y}-', deposit_prefix: 'AC-{Y}-', credit_prefix: 'AV-{Y}-' })
export const KINDS = Object.freeze(['invoice', 'deposit', 'credit'])

/** Text without accents nor capitals, to compare what a bank writes with a name. */
export const flat = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const COMMON = ['sarl', 'sasu', 'eurl', 'societe', 'company', 'maison', 'studio', 'atelier', 'groupe', 'virement', 'prlv', 'inst', 'paiement', 'payment', 'transfer', 'facture', 'invoice', 'carte', 'from', 'avec', 'pour', 'chez', 'hotel']
const words = (s) => { const l = flat(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3); const own = l.filter((w) => !COMMON.includes(w)); return own.length > 0 ? own : l }
/** The label of a transaction names somebody or something. */
const says = (label, name) => { const l = ' ' + flat(label).replace(/[^a-z0-9]+/g, ' ') + ' '; return words(name).some((w) => l.includes(' ' + w + ' ')) }
/** A number of ours is in the label: its last digits, as a word or at the end of one, zeros of the front or not. */
const cites = (label, title) => { const own = /(\d+)\D*$/.exec(String(title ?? ''))?.[1]; if (own === undefined || own.length < 3) return false; return (String(label).match(/\d+/g) ?? []).some((d) => d === own || (d.length > own.length && d.endsWith(own)) || (Number(own) > 99 && d === String(Number(own)))) }
/** Some of `list` whose `left` add up to the amount, the first ones tried first; at most ten are looked at. */
function adding (list, amount) {
  const l = list.slice(0, 10)
  for (let m = 1; m < 1 << l.length; m++) { const p = l.filter((_, i) => m >> i & 1); if (p.length > 1 && near(sum(p, (x) => x.left), amount)) return p }
  return null
}

/** The next date of something that comes back every month, quarter or year; the 31st becomes the last day of a shorter month. `anchor` keeps the day that was first asked. */
export function nextTime (date, every, anchor = date) {
  const [y, m] = date.split('-').map(Number)
  let d = Number(anchor.slice(8))
  const n = y * 12 + m - 1 + ({ month: 1, quarter: 3, year: 12 }[every] ?? 1)
  const [yy, mm] = [Math.floor(n / 12), n % 12 + 1]
  const at = () => yy + '-' + String(mm).padStart(2, '0') + '-' + String(d).padStart(2, '0')
  while (!isDate(at())) d--
  return at()
}

export function moneyOf (T, { today, orders = true }) {
  const ids = new Map()
  const get = (key, id) => { if (blank(id)) return undefined; if (!ids.has(key)) ids.set(key, new Map(T(key).map((r) => [r.id, r]))); return ids.get(key).get(id) }
  const links = new Map()
  const of = (key, field, id) => { const k = key + '.' + field; if (!links.has(k)) { const m = new Map(); for (const r of T(key)) if (!blank(r[field])) m.get(r[field])?.push(r) ?? m.set(r[field], [r]); links.set(k, m) } return links.get(k).get(id) ?? [] }
  const company = () => { const c = T('own_company')[0] ?? {}; return { ...COMPANY, ...Object.fromEntries(Object.entries(c).filter(([, v]) => !blank(v))) } }
  /** VAT is due when the customer pays, unless the company chose otherwise or sells goods only. */
  const regime = () => { const c = company(); return c.regime === 'cash' && c.nature === 'goods' ? 'debit' : c.regime }

  // ── an invoice ─────────────────────────────────────────────────────────────────────────────────────────────
  const linesOf = (id) => of('invoice_line', 'invoice', id).slice().sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || a.at - b.at)
  const rateOf = (l) => l.rate ?? get('tax', l.tax)?.rate ?? 0
  const net = (l) => cents((l.quantity ?? 0) * (l.price ?? 0) * (1 - (l.discount ?? 0) / 100))
  const kindOf = (i) => i.kind || 'invoice'
  const isOut = (i) => (i.status || 'draft') !== 'draft'
  /** `[{ rate, base, vat }]` in the currency of the invoice, the highest rate first. */
  const byRate = (lines) => { const m = new Map(); for (const l of lines) m.set(rateOf(l), cents((m.get(rateOf(l)) ?? 0) + net(l))); return [...m].sort((a, b) => b[0] - a[0]).map(([rate, base]) => ({ rate, base, vat: cents(base * rate / 100) })) }
  /** The same in the currency of the base, with the sign of what it is. */
  const ratesIn = (i) => { const s = (kindOf(i) === 'credit' ? -1 : 1) * (i.rate > 0 ? i.rate : 1); return byRate(linesOf(i.id)).map((g) => ({ rate: g.rate, base: cents(g.base * s), vat: cents(g.vat * s) })) }
  const parts = (field, id) => of('payment_part', field, id).filter((p) => { const y = get('payment', p.payment); return y !== undefined && y.status !== 'failed' })
  const paid = (field, id) => sum(parts(field, id), (p) => p.amount)
  const linked = (i, kind) => of('invoice', 'origin', i.id).filter((x) => kindOf(x) === kind && isOut(x))
  const creditsOf = (i) => linked(i, 'credit')
  /** What a deposit still counts for: less its own credit notes. */
  const worth = (i) => cents(i.total + sum(creditsOf(i), (x) => x.total))
  const depositsOf = (i) => (kindOf(i) === 'invoice' ? linked(i, 'deposit').filter((d) => Math.abs(worth(d)) >= CENT) : [])
  /** `{ subtotal, vat, total, left, status }` as they should be written on the invoice. */
  function figures (i) {
    const g = ratesIn(i)
    const subtotal = sum(g, (x) => x.base)
    const vat = sum(g, (x) => x.vat)
    const total = cents(subtotal + vat)
    if (kindOf(i) === 'credit') return { subtotal, vat, total, left: 0, status: isOut(i) ? 'paid' : 'draft' }
    const got = paid('invoice', i.id)
    const left = Math.max(0, cents(total - sum(depositsOf(i), worth) + sum(creditsOf(i), (x) => x.total) - got))
    return { subtotal, vat, total, left, status: !isOut(i) ? 'draft' : left < CENT ? 'paid' : got > 0 ? 'partial' : 'sent' }
  }
  const isLate = (i) => isOut(i) && kindOf(i) !== 'credit' && (i.left ?? 0) >= CENT && !blank(i.due_date) && i.due_date < today
  /** What a person reads: « late » depends on the day, so it is never written. */
  const stateOf = (i) => (isLate(i) ? 'late' : i.status || 'draft')
  const openInvoices = (contact) => T('invoice').filter((i) => isOut(i) && kindOf(i) !== 'credit' && (i.left ?? 0) >= CENT && (blank(contact) || i.contact === contact)).sort((a, b) => ((a.due_date ?? '9') < (b.due_date ?? '9') ? -1 : 1))
  /** What a credit note gives back: only what the customer paid over what is left to charge. */
  function backOf (c) {
    const o = kindOf(c) === 'credit' && isOut(c) ? get('invoice', c.origin) : undefined
    if (o === undefined) return 0
    const over = cents(paid('invoice', o.id) + sum(depositsOf(o), worth) + sum(creditsOf(o), (x) => -x.total) - o.total - sum(creditsOf(o), (x) => paid('invoice', x.id)))
    return Math.max(0, Math.min(-c.total - paid('invoice', c.id), over))
  }
  const dueFor = (contact, from) => plusDays(from, PAY_DAYS[get('contact', contact)?.pay_within] ?? company().days)
  /** The number a validated invoice takes: one after the last of its series, never before the first one the company asked for. `all`: the titles ever given, deleted ones included. */
  function numberOf (kind, date, all = T('invoice').map((i) => i.title)) {
    const c = company()
    const prefix = String(c[kind + '_prefix']).replaceAll('{Y}', date.slice(0, 4)).replaceAll('{M}', date.slice(5, 7))
    const next = nextNumber(all, prefix)
    const first = Math.max(1, Math.round(c[kind + '_first'] ?? 1))
    return Number(next.slice(prefix.length)) >= first ? next : prefix + String(first).padStart(4, '0')
  }
  /** The VAT proposed on a new line. */
  function taxFor (contact) {
    const l = T('tax').filter((t) => t.scope !== 'purchase')
    const away = ['eu', 'world'].includes(get('contact', contact)?.country)
    if (regime() === 'none' || away) { const none = l.filter((t) => t.rate === 0); return (away ? none.find((t) => /hors|outside|autoliq|reverse/i.test(t.title)) : none.find((t) => /franchise|293|exempt/i.test(t.title + ' ' + (t.note ?? '')))) ?? none[0] }
    return l.find((t) => t.usual === true) ?? l.slice().sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))[0]
  }
  const closedOn = (date) => !blank(date) && T('period').some((p) => p.status === 'closed' && monthOf(p.month) === monthOf(date))
  /** What stops an invoice from being validated (`stop`), and what is only said: `[{ code, stop }]`. */
  function checks (i) {
    const c = get('contact', i.contact)
    const own = T('own_company')[0]
    const l = linesOf(i.id)
    const out = []
    const say = (code, stop) => out.push({ code, stop })
    if (own === undefined || blank(own.title) || blank(own.address)) say('company', true)
    else if (blank(own.siren)) say('company_siren', false)
    if (c === undefined) say('contact', true)
    else {
      if (blank(c.address)) say('address', true)
      if (c.kind !== 'person' && !['eu', 'world'].includes(c.country) && blank(c.siren)) say('siren', false)
      if (c.country === 'eu' && c.kind !== 'person' && blank(c.vat_number)) say('vat_number', false)
    }
    if (l.length === 0) say('no_line', true)
    else if (l.some((x) => blank(x.title) || !(x.quantity > 0) || blank(x.price))) say('line', true)
    else if (kindOf(i) !== 'credit' && !(sum(byRate(l), (g) => g.base) > 0)) say('zero', true)
    if (!blank(i.currency) && i.currency !== 'eur' && !(i.rate > 0)) say('rate', true)
    if (closedOn(today)) say('closed', true)
    return out
  }

  // ── what is owed to others ─────────────────────────────────────────────────────────────────────────────────
  const billLines = (id) => of('supplier_invoice_line', 'bill', id)
  /** Left on an invoice to pay: less what was paid on it, and what was paid ahead on its order, given to its invoices in turn. */
  function billLeft (b) {
    const own = cents((b.total ?? 0) - paid('supplier_invoice', b.id))
    if (blank(b.order) || own < CENT) return Math.max(0, own)
    let ahead = paid('order', b.order)
    for (const x of T('supplier_invoice').filter((y) => y.order === b.order && y.contact === b.contact).sort((p, q) => p.at - q.at || (p.id < q.id ? -1 : 1))) {
      const left = Math.max(0, cents((x.total ?? 0) - paid('supplier_invoice', x.id)))
      const used = Math.min(ahead, left)
      if (x.id === b.id) return cents(left - used)
      ahead = cents(ahead - used)
    }
    return own
  }
  const purchase = (number) => (blank(number) ? undefined : T('purchase_order').find((o) => o.title === number))
  /** What was ordered, received and billed, line by line: `[{ line, title, ordered, got, billed, price, asked }]`. The quantities are packs, as on the order. */
  function compare (b) {
    const o = purchase(b.order)
    if (o === undefined) return []
    return of('purchase_line', 'order', o.id).map((l) => {
      const pack = l.pack > 0 ? l.pack : 1
      const got = round(of('receipt_line', 'line', l.id).reduce((n, r) => n + (r.accepted ?? 0), 0) / pack)
      const mine = T('supplier_invoice_line').filter((x) => x.purchase_line === l.id && get('supplier_invoice', x.bill)?.status !== 'dispute')
      return { line: l.id, title: l.title, ordered: l.quantity ?? 0, got, billed: round(mine.reduce((n, x) => n + (x.quantity ?? 0), 0)), price: l.price ?? null, asked: mine.at(-1)?.price ?? null }
    })
  }
  const tooMuch = (b) => compare(b).filter((x) => x.billed > x.got + 0.0005 || (x.asked !== null && x.price !== null && x.asked > x.price + 0.0005))
  /** Orders sent to a supplier that no invoice names yet: a payment can be made ahead on them. */
  const openOrders = () => T('purchase_order').filter((o) => o.status === 'ordered' && !T('supplier_invoice').some((b) => b.order === o.title))
  /** An order with the VAT of its products: it is written before tax. */
  const orderTotal = (o) => sum(of('purchase_line', 'order', o.id), (l) => cents((l.quantity ?? 0) * (l.price ?? 0) * (1 + (get('product', l.product)?.vat ?? 0) / 100)))
  const expenseLeft = (e) => Math.max(0, cents((e.amount ?? 0) - paid('expense', e.id)))

  // ── the till ───────────────────────────────────────────────────────────────────────────────────────────────
  const S = { T, of, get }
  const tillDays = () => T('till_session').filter((d) => d.status === 'closed').map((d) => ({ ...d, totals: dayTotals(S, d) }))
  /** What the till took and the bank has not shown yet: `[{ day, method, left }]`. */
  let left = null
  const tillOpen = () => (left ??= tillDays().flatMap((d) => ['card', 'cash'].map((method) => ({ day: d, method, left: cents(d.totals[method] - sum(T('payment').filter((p) => p.till === d.id && p.method === (method === 'card' ? 'in_person' : 'cash') && p.status !== 'failed'), (p) => p.amount)) }))).filter((x) => x.left >= CENT))

  // ── the bank ───────────────────────────────────────────────────────────────────────────────────────────────
  const nameOf = (id) => get('contact', id)?.name ?? ''
  /** Everything a transaction may pay, by its direction: `[{ k, id, title, sub, who, contact, left, group }]`. `k` is the field of payment_part. */
  const found = new Map()
  const candidates = (sign) => { if (!found.has(sign)) found.set(sign, search(sign)); return found.get(sign) }
  function search (sign) {
    const out = []
    const put = (k, id, x) => { if (x.left >= CENT) out.push({ k, id, group: k, contact: null, sub: '', who: '', ...x, left: cents(x.left) }) }
    if (sign > 0) { for (const i of openInvoices()) put('invoice', i.id, { title: i.title, sub: i.subject ?? '', who: nameOf(i.contact), contact: i.contact, left: i.left }); return out }
    for (const b of T('supplier_invoice')) if (['ok', 'check'].includes(b.status)) put('supplier_invoice', b.id, { title: b.title, sub: b.subject ?? '', who: nameOf(b.contact), contact: b.contact, left: billLeft(b), sure: b.status === 'ok' })
    if (orders) for (const o of openOrders()) put('order', o.title, { title: o.title, who: nameOf(o.contact), contact: o.contact, left: orderTotal(o) - paid('order', o.title) })
    for (const i of T('invoice')) if (kindOf(i) === 'credit') put('invoice', i.id, { title: i.title, sub: i.subject ?? '', who: nameOf(i.contact), contact: i.contact, left: backOf(i), group: 'back' })
    for (const e of T('expense')) {
      const own = e.paid_with === 'own'
      if (e.status === 'refused' || (own && e.status !== 'repay')) continue
      put('expense', e.id, { title: e.title, sub: e.notes ?? '', who: e.who ?? '', left: expenseLeft(e), group: own ? 'own' : 'expense', own })
    }
    return out
  }
  /** Payments written by hand, or made online, that the bank has not shown yet. */
  const waiting = (sign) => T('payment').filter((p) => p.status === 'pending' && (p.direction === 'out' ? -1 : 1) === sign && blank(p.till))
  const FEES = { online: [0.05, 1], card: [0.03, 0] }
  /**
   * What is proposed for a transaction, or null when nothing fits: `{ sure, why, parts | payments | till | category, fee?, contact?, title }`. `why` is a code the page has words for (`x` is what it speaks of).
   * Sure means that two things agree: the number or the name, and the amount. No model is asked.
   */
  function matchOf (line) {
    const a = cents(line.amount ?? 0)
    const t = line.title ?? ''
    const amount = Math.abs(a)
    if (amount < CENT) return null
    const one = (x, why, sure = true, more = {}) => ({ sure, why, parts: [{ k: x.k, id: x.id, amount: cents(Math.min(amount, x.left)) }], contact: x.contact, title: [x.title, x.who].filter((s) => s !== '').join(', '), left: x.left, ...more })
    const several = (l, why) => ({ sure: true, why, parts: l.map((x) => ({ k: x.k, id: x.id, amount: x.left })), contact: l[0].contact, title: l.map((x) => x.title).join(', '), who: l[0].who })
    // a payment somebody already wrote is confirmed: it is never counted twice
    const known = waiting(Math.sign(a))
    const same = known.filter((p) => near(p.amount, amount) && (says(t, nameOf(p.contact)) || (!blank(p.ref) && t.includes(p.ref))))
    if (same.length > 0) return { sure: true, why: 'known', payments: [same[0].id], contact: same[0].contact, title: same[0].title }
    if (a > 0) {
      const provider = /stripe|sumup|paypal|payout|zettle|adyen/i.test(t)
      const online = known.filter((p) => ['online', 'card', 'in_person'].includes(p.method)).sort((x, y) => (x.date < y.date ? -1 : 1))
      if (provider) {
        const groups = [...online.map((p) => ({ payments: [p.id], gross: p.amount, title: p.title, n: 1 })), ...(online.length > 1 ? online.map((_, i) => ({ payments: online.slice(0, i + 1).map((p) => p.id), gross: sum(online.slice(0, i + 1), (p) => p.amount), n: i + 1 })).slice(1) : []), ...tillOpen().filter((x) => x.method === 'card').map((x) => ({ till: { id: x.day.id, method: 'card', amount: x.left }, gross: x.left, title: x.day.title, n: Math.max(1, x.day.totals.cards) }))]
        const fits = groups.filter((g) => g.gross >= a - CENT && g.gross - a <= g.gross * FEES.online[0] + g.n * FEES.online[1]).sort((x, y) => x.gross - y.gross)
        // two that fit as well as each other: a person says which one
        if (fits.length > 0) { const g = fits[0]; return { sure: fits.length === 1, why: 'payout', ...(g.till ? { till: g.till } : { payments: g.payments }), gross: g.gross, fee: cents(g.gross - a), title: g.title ?? null, n: g.n } }
      }
      if (/esp[eè]ces|cash|remise|versement|depot|dépôt/i.test(t)) { const d = tillOpen().find((x) => x.method === 'cash' && near(x.left, a)); if (d !== undefined) return { sure: true, why: 'till_cash', till: { id: d.day.id, method: 'cash', amount: d.left }, title: d.day.title } }
      const l = candidates(1)
      const cited = l.find((x) => cites(t, x.title) && (says(t, x.who) || near(x.left, a)) && a <= x.left + CENT)
      if (cited !== undefined) return one(cited, near(cited.left, a) ? 'number_amount' : 'number_part')
      const who = l.filter((x) => says(t, x.who))
      const exact = who.find((x) => near(x.left, a))
      if (exact !== undefined) return one(exact, 'name_amount')
      const many = adding(who.filter((x) => x.contact === who[0]?.contact), a)
      if (many !== null) return several(many, 'adding')
      const alone = l.filter((x) => near(x.left, a))
      if (alone.length === 1) return one(alone[0], 'amount_only', false)
    } else {
      const l = candidates(-1)
      const bills = l.filter((x) => x.k === 'supplier_invoice')
      const cited = bills.find((x) => near(x.left, amount) && (says(t, x.who) || cites(t, x.title)))
      if (cited !== undefined) return one(cited, 'name_amount', cited.sure)
      const order = l.find((x) => x.k === 'order' && cites(t, x.title) && says(t, x.who) && amount <= x.left + CENT)
      if (order !== undefined) return one(order, 'order_ahead')
      const own = l.filter((x) => x.own && says(t, x.who))
      const back = own.find((x) => near(x.left, amount))
      if (back !== undefined) return one(back, 'pay_back')
      const ours = own.length > 1 ? adding(own.filter((x) => x.who === own[0].who), amount) : null
      if (ours !== null) return several(ours, 'adding')
      const theirs = bills.filter((x) => says(t, x.who))
      const sums = theirs.length > 1 ? adding(theirs.filter((x) => x.contact === theirs[0].contact && x.sure), amount) : null
      if (sums !== null) return several(sums, 'adding')
      const card = l.find((x) => x.group === 'expense' && near(x.left, amount) && says(t, x.title))
      if (card !== undefined) return one(card, 'expense_card')
      const credit = l.find((x) => x.group === 'back' && near(x.left, amount) && (says(t, x.who) || cites(t, x.title)))
      if (credit !== undefined) return one(credit, 'credit_back')
      if (/\bfrais\b|cotisation carte|tenue de compte|commission|bank fee|account fee/i.test(t)) return { sure: true, why: 'label', category: 'bank', title: null }
      if (/urssaf|dgfip|impot|tva\b|tax office|hmrc|social security/i.test(flat(t))) return { sure: false, why: 'label', category: 'taxes', title: null }
      if (/salaire|\bpaie\b|wages|payroll/i.test(t)) return { sure: false, why: 'label', category: 'wages', title: null }
      const alone = l.filter((x) => near(x.left, amount))
      if (alone.length === 1) return one(alone[0], 'amount_only', false)
    }
    return null
  }

  return { T, S, get, of, today, company, regime, linesOf, rateOf, net, byRate, ratesIn, kindOf, isOut, parts, paid, depositsOf, creditsOf, worth, figures, isLate, stateOf, openInvoices, backOf, dueFor, numberOf, taxFor, closedOn, checks, billLines, billLeft, purchase, compare, tooMuch, openOrders, orderTotal, expenseLeft, tillDays, tillOpen, nameOf, candidates, matchOf }
}
