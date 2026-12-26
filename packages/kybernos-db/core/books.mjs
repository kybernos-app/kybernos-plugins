// kybernos/db#books — a month for the accountant: its VAT, what is missing, its entries, and the file that accounting software reads. Pure: no disk, no clock.
//
//   const B = booksOf(M)          M is core/money.mjs
//   B.vatOf('2027-01')            { rows: [{ rate, base, vat }], bills, expenses, collected, deductible, due }
//   B.missing('2027-01')          [{ code, object, id, title, amount }]
//   B.entries('2027-01')          [{ doc, journal, date, ref, text, account, name, aux, auxName, debit, credit }], each document balanced
//   fecOf(entries, '2027-01')     the text of the French FEC, eighteen columns
//
// The accounts are a proposal (the French plan) and the VAT an estimate: the accountant has the last word.

import { blank, cents, monthOf } from './money.mjs'

const sum = (l, f) => cents(l.reduce((n, x) => n + (f(x) ?? 0), 0))
/** The account of each category, for an expense or an invoice to pay. */
export const ACCOUNTS = Object.freeze({
  goods: ['607000', 'Achats de marchandises'], works: ['611000', 'Sous-traitance'], rent: ['613200', 'Locations immobilières'], tools: ['651000', 'Redevances et logiciels'], supplies: ['606400', 'Fournitures administratives'],
  meals: ['625700', 'Réceptions'], travel: ['625100', 'Voyages et déplacements'], lodging: ['625100', 'Voyages et déplacements'], phone: ['626000', 'Frais postaux et télécommunications'], insurance: ['616000', 'Primes d’assurance'],
  fees: ['622600', 'Honoraires'], bank: ['627000', 'Services bancaires'], other: ['628000', 'Divers'],
})
/** The account of a transaction that has no document. */
export const PLAIN = Object.freeze({ bank: ['627000', 'Services bancaires'], taxes: ['447000', 'Impôts et taxes'], wages: ['421000', 'Personnel, rémunérations dues'], own: ['580000', 'Virements internes'], capital: ['455000', 'Associés, comptes courants'], refund: ['471000', 'Compte d’attente'], income: ['758000', 'Produits divers'], other: ['471000', 'Compte d’attente'] })
export const JOURNALS = Object.freeze({ VT: 'Ventes', AC: 'Achats', ND: 'Notes de frais', CA: 'Caisse', BQ: 'Banque' })
const [CLIENTS, SUPPLIERS, BANK, CASH, CARDS, AHEAD_IN, AHEAD_OUT, STAFF] = [['411000', 'Clients'], ['401000', 'Fournisseurs'], ['512000', 'Banque'], ['530000', 'Caisse'], ['511500', 'Cartes à encaisser'], ['419100', 'Clients, avances et acomptes reçus'], ['409100', 'Fournisseurs, avances versées'], ['467000', 'Frais à rembourser']]
const [VAT_OUT, VAT_WAIT, VAT_IN] = [['445710', 'TVA collectée'], ['445740', 'TVA sur les ventes en attente'], ['445660', 'TVA déductible']]

export function booksOf (M) {
  const { T, get } = M
  const cash = () => M.regime() !== 'debit'
  const inside = (d, m) => !blank(d) && monthOf(d) === monthOf(m)
  const moved = (p) => p.status !== 'failed'
  const partsOf = (p) => M.of('payment_part', 'payment', p.id)
  const counted = (e) => ['repay', 'repaid', 'ok'].includes(e.status)
  const proven = (e) => (e.receipt ?? []).length > 0
  /** The VAT inside what was paid on an invoice, rate by rate. */
  const shareOf = (part, sign) => { const i = get('invoice', part.invoice); if (i === undefined || !i.total) return []; const q = part.amount / Math.abs(i.total) * sign; return M.ratesIn(i).map((g) => ({ rate: g.rate, base: Math.abs(g.base) * q, vat: Math.abs(g.vat) * q })) }

  function vatOf (m) {
    const by = new Map()
    const push = (rate, base, vat) => { const x = by.get(rate) ?? { rate, base: 0, vat: 0 }; x.base += base; x.vat += vat; by.set(rate, x) }
    if (cash()) {
      for (const p of T('payment')) if (moved(p) && inside(p.date, m)) for (const x of partsOf(p)) if (!blank(x.invoice)) for (const g of shareOf(x, p.direction === 'out' ? -1 : 1)) push(g.rate, g.base, g.vat)
    } else {
      for (const i of T('invoice')) if (M.isOut(i) && inside(i.issue_date, m)) {
        for (const g of M.ratesIn(i)) push(g.rate, g.base, g.vat)
        // the deposits were declared on their own date
        for (const d of M.depositsOf(i)) for (const x of [d, ...M.creditsOf(d)]) for (const g of M.ratesIn(x)) push(g.rate, -g.base, -g.vat)
      }
    }
    for (const d of M.tillDays()) if (inside(d.date, m)) for (const r of d.totals.rates) push(r.rate, r.net, r.vat)
    const rows = [...by.values()].map((r) => ({ rate: r.rate, base: cents(r.base), vat: cents(r.vat) })).filter((r) => r.base !== 0 || r.vat !== 0).sort((a, b) => b.rate - a.rate)
    const bills = T('supplier_invoice').filter((b) => inside(b.issue_date, m) && ['ok', 'paid'].includes(b.status))
    const expenses = T('expense').filter((e) => inside(e.date, m) && counted(e) && proven(e))
    const collected = sum(rows, (r) => r.vat)
    const deductible = M.regime() === 'none' ? 0 : cents(sum(bills, (b) => b.vat) + sum(expenses, (e) => e.vat))
    return { rows, bills, expenses, collected, deductible, due: cents(collected - deductible) }
  }

  /** What an accountant would ask for, each with the record that settles it. */
  function missing (m) {
    const out = []
    const put = (code, object, r, amount) => out.push({ code, object, id: r.id, title: r.title, amount: amount ?? null })
    for (const e of T('expense')) if (inside(e.date, m)) { if (!proven(e) && e.status !== 'refused') put('receipt', 'expense', e, e.amount); else if (e.status === 'todo') put('expense', 'expense', e, e.amount) }
    for (const b of T('supplier_invoice')) if (inside(b.issue_date, m) && ['check', 'dispute'].includes(b.status)) put('bill', 'supplier_invoice', b, b.total)
    for (const l of T('bank_line')) if (inside(l.date, m) && l.status === 'todo') put('bank', 'bank_line', l, l.amount)
    for (const d of T('till_session')) if (inside(d.date, m) && d.status === 'open') put('till', 'till_session', d)
    return out
  }

  function entries (m) {
    const all = []
    let doc = 0
    const put = (journal, date, ref, text, aux, rows) => {
      const l = rows.filter((r) => Math.abs(r[1]) >= 0.005 || Math.abs(r[2] ?? 0) >= 0.005).map(([[account, name], debit, credit = 0]) => { let [d, c] = [cents(debit), cents(credit)]; if (d < 0) [d, c] = [0, cents(c - d)]; if (c < 0) [d, c] = [cents(d - c), 0]; return { account, name, debit: d, credit: c } })
      if (l.length === 0) return
      const gap = cents(sum(l, (x) => x.debit) - sum(l, (x) => x.credit))
      if (gap !== 0) l.push(gap < 0 ? { account: '658000', name: 'Écart d’arrondi', debit: -gap, credit: 0 } : { account: '758000', name: 'Écart d’arrondi', debit: 0, credit: gap })
      doc++
      for (const x of l) { const who = ['411000', '401000', '419100', '409100', '467000'].includes(x.account) ? aux : null; all.push({ doc, journal, date, ref: String(ref ?? ''), text, ...x, aux: who?.[0] ?? '', auxName: who?.[1] ?? '' }) }
    }
    const person = (id) => (blank(id) ? null : [String(id).slice(-8), M.nameOf(id)])
    const vat = () => (cash() ? VAT_WAIT : VAT_OUT)
    const depositLike = (i) => M.kindOf(i) === 'deposit' || (M.kindOf(i) === 'credit' && M.kindOf(get('invoice', i.origin) ?? {}) === 'deposit')
    for (const i of T('invoice')) if (M.isOut(i) && inside(i.issue_date, m)) {
      const dep = M.depositsOf(i).flatMap((d) => [d, ...M.creditsOf(d)])
      const [ds, dv] = [sum(dep, (d) => d.subtotal), sum(dep, (d) => d.vat)]
      const sold = M.company().nature === 'goods' ? ['707000', 'Ventes de marchandises'] : ['706000', 'Prestations de services']
      put('VT', i.issue_date, i.title, M.nameOf(i.contact), person(i.contact), [[CLIENTS, cents(i.total - ds - dv)], [AHEAD_IN, ds], [vat(), dv], [depositLike(i) ? AHEAD_IN : sold, 0, i.subtotal], [vat(), 0, i.vat]])
    }
    for (const d of M.tillDays()) if (inside(d.date, m)) {
      const x = d.totals
      put('CA', d.date, d.title, 'Ventes du jour', null, [[CARDS, x.card], [CASH, x.cash], [['511200', 'Autres moyens à encaisser'], x.other], ...x.rates.flatMap((r) => [[['707000', 'Ventes de marchandises'], 0, r.net], [VAT_OUT, 0, r.vat]])])
      if (d.gap) put('CA', d.date, d.title, 'Écart de caisse', null, [[CASH, d.gap], d.gap < 0 ? [['658000', 'Écart de caisse'], -d.gap] : [['758000', 'Écart de caisse'], 0, d.gap]])
    }
    for (const b of T('supplier_invoice')) if (inside(b.issue_date, m) && ['ok', 'paid'].includes(b.status)) {
      const ahead = cents(b.total - M.paid('supplier_invoice', b.id) - M.billLeft(b))
      put('AC', b.issue_date, b.title, M.nameOf(b.contact), person(b.contact), [[ACCOUNTS[b.category] ?? ACCOUNTS.other, b.subtotal], [VAT_IN, b.vat ?? 0], [SUPPLIERS, 0, b.total]])
      if (ahead > 0) put('AC', b.issue_date, b.title, 'Avance déduite', person(b.contact), [[SUPPLIERS, ahead], [AHEAD_OUT, 0, ahead]])
    }
    for (const e of T('expense')) if (inside(e.date, m) && counted(e)) {
      const v = proven(e) ? e.vat ?? 0 : 0
      put('ND', e.date, e.title, e.who ?? '', blank(e.who) ? null : [e.who.slice(0, 12).toUpperCase(), e.who], [[ACCOUNTS[e.category] ?? ACCOUNTS.other, cents(e.amount - v)], [VAT_IN, v], [e.paid_with === 'own' ? STAFF : BANK, 0, e.amount]])
    }
    for (const p of T('payment')) if (moved(p) && inside(p.date, m)) {
      const at = p.method === 'cash' && blank(p.till) ? CASH : BANK
      if (!blank(p.till)) { put('BQ', p.date, p.title, 'Caisse', null, [[BANK, p.amount], [p.method === 'cash' ? CASH : CARDS, 0, p.amount]]); continue }
      const s = p.direction === 'out' ? -1 : 1
      const l = partsOf(p)
      const rows = []
      let left = p.amount
      for (const x of l) {
        left = cents(left - x.amount)
        const e = get('expense', x.expense)
        // what the company's card paid was already written with the expense
        if (e !== undefined && e.paid_with !== 'own') { if (at === CASH) rows.push([BANK, x.amount], [CASH, 0, x.amount]); continue }
        rows.push([at, x.amount * s], [!blank(x.invoice) ? CLIENTS : e !== undefined ? STAFF : !blank(x.order) ? AHEAD_OUT : SUPPLIERS, 0, x.amount * s])
        if (!blank(x.invoice) && cash()) { const v = sum(shareOf(x, s), (g) => g.vat); rows.push([VAT_WAIT, v], [VAT_OUT, 0, v]) }
      }
      if (left > 0) rows.push([at, left * s], [s > 0 ? AHEAD_IN : AHEAD_OUT, 0, left * s])
      const same = new Map()
      for (const [a, d, c = 0] of rows) { const x = same.get(a[0]) ?? [a, 0, 0]; x[1] = cents(x[1] + d); x[2] = cents(x[2] + c); same.set(a[0], x) }
      put('BQ', p.date, p.title, M.nameOf(p.contact) || (get('expense', l[0]?.expense)?.who ?? ''), person(p.contact), [...same.values()].map(([a, d, c]) => (d !== 0 && c !== 0 ? [a, cents(d - c)] : [a, d, c])))
    }
    for (const b of T('bank_line')) if (inside(b.date, m)) {
      if (b.fee > 0) put('BQ', b.date, b.title, 'Frais retenus', null, [[PLAIN.bank, b.fee], [BANK, 0, b.fee]])
      if (b.status === 'done' && !blank(b.category)) put('BQ', b.date, b.title, '', null, [[BANK, b.amount], [PLAIN[b.category] ?? PLAIN.other, 0, b.amount]])
    }
    // each document stays together, in the order of the days
    return all.map((x, n) => [x, n]).sort((a, b) => (a[0].date < b[0].date ? -1 : a[0].date > b[0].date ? 1 : a[1] - b[1])).map(([x]) => x)
  }
  /** The months that have something in them, and today's: `['2027-01', …]`, the latest first. */
  function months () {
    const dates = [['invoice', 'issue_date'], ['supplier_invoice', 'issue_date'], ['expense', 'date'], ['payment', 'date'], ['bank_line', 'date'], ['till_session', 'date']].flatMap(([k, f]) => T(k).map((r) => r[f])).filter((d) => !blank(d) && d <= M.today).map(monthOf)
    let m = dates.reduce((a, b) => (a < b ? a : b), monthOf(M.today))
    const out = []
    while (m <= monthOf(M.today) && out.length < 120) { out.unshift(m); const [y, n] = m.split('-').map(Number); m = n === 12 ? (y + 1) + '-01' : y + '-' + String(n + 1).padStart(2, '0') }
    return out
  }
  return { vatOf, missing, entries, months }
}

const COLUMNS = ['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'CompAuxLib', 'PieceRef', 'PieceDate', 'EcritureLib', 'Debit', 'Credit', 'EcritureLet', 'DateLet', 'ValidDate', 'Montantdevise', 'Idevise']
export function fecOf (entries, month) {
  const money = (n) => n.toFixed(2).replace('.', ',')
  const clean = (s) => String(s ?? '').replace(/[\t\r\n|]+/g, ' ').trim()
  let [n, doc] = [0, null]
  const lines = entries.map((e) => {
    if (e.doc !== doc) { doc = e.doc; n++ }
    const day = e.date.replaceAll('-', '')
    return [e.journal, JOURNALS[e.journal], month.replace('-', '') + '-' + String(n).padStart(4, '0'), day, e.account, e.name, e.aux, e.auxName, e.ref, day, e.text || e.ref, money(e.debit), money(e.credit), '', '', day, '', ''].map(clean).join('\t')
  })
  return [COLUMNS.join('\t'), ...lines].join('\r\n') + '\r\n'
}
