// kybernos/db#till — the basket of the till and the figures of its day. Pure: no disk, no clock. The page shows what these say and the host writes what these say (modules/supply-acts.mjs).
//
//   ringUp(S, products, items, { cut, warehouse, places })   the lines and the total of a basket
//   dayTotals(S, day)                                        what a day sold: by means of payment, by VAT rate, with the refunds taken off. The accounts read it once the day is closed
//
// Prices hold their VAT. `S` is core/supply.mjs, `places` the decimals of the currency.

import { EPS, round } from './supply.mjs'

const blank = (v) => v === undefined || v === null || v === ''
const add = (l, f) => l.reduce((n, x) => n + (f(x) ?? 0), 0)
const list = (l) => (Array.isArray(l) ? l.filter((x) => x !== null && typeof x === 'object') : [])
const positive = (n) => typeof n === 'number' && Number.isFinite(n) && n > EPS
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const refuse = (code, message, extra) => { throw Object.assign(new Error(message), { answer: no(code, message, extra) }) }

/** The totals of lines by VAT rate: `[{ rate, total, net, vat }]`, the highest rate first. */
export function byRate (lines, places = 2) {
  const m = new Map()
  for (const l of lines) m.set(l.vat ?? 0, round((m.get(l.vat ?? 0) ?? 0) + l.total, places))
  return [...m].sort((a, b) => b[0] - a[0]).map(([rate, total]) => { const net = round(total / (1 + rate / 100), places); return { rate, total, net, vat: round(total - net, places) } })
}
/** `{ tickets, refunds, value, net, vat, rates, cash, card, cards, other }`; `cards` is how many card payments there were, refunds included. */
export function dayTotals (S, day, places = 2) {
  const sales = S.of('till_sale', 'session', day.id)
  const paid = sales.flatMap((s) => S.of('till_payment', 'sale', s.id))
  // the VAT of a day is the sum of what its tickets say, not worked out again on the total
  const m = new Map()
  for (const s of sales) for (const r of byRate(S.of('till_line', 'sale', s.id), places)) { const x = m.get(r.rate) ?? { rate: r.rate, total: 0, net: 0, vat: 0 }; for (const k of ['total', 'net', 'vat']) x[k] = round(x[k] + r[k], places); m.set(r.rate, x) }
  const rates = [...m.values()].sort((a, b) => b.rate - a.rate)
  const by = (method) => round(add(paid.filter((p) => p.method === method), (p) => p.amount), places)
  return {
    tickets: sales.filter((s) => s.kind !== 'refund').length, refunds: sales.filter((s) => s.kind === 'refund').length, value: round(add(sales, (s) => s.value), places),
    net: round(add(rates, (r) => r.net), places), vat: round(add(rates, (r) => r.vat), places), rates, cash: by('cash'), card: by('card'), cards: paid.filter((p) => p.method === 'card').length, other: by('other'),
  }
}
export const openDay = (S) => S.T('till_session').find((x) => x.status === 'open')
/** What the drawer of a day should hold. */
export const cashOf = (S, day) => {
  const sales = S.of('till_sale', 'session', day.id)
  return round((day.fund ?? 0) + add(sales.flatMap((s) => S.of('till_payment', 'sale', s.id)), (p) => (p.method === 'cash' ? p.amount : 0)) + add(S.of('till_cash', 'session', day.id), (x) => x.amount), 4)
}

/**
 * The lines and the total of a basket: `{ ok, lines, value, vat, cut, rates }`, or a refusal. `sold` is what GET /products answers: the prices of today. `items`: `[{ product | variant, quantity, cut?, price?, parts?: [{ variant | product, quantity }] }]`. A combo is
 * sold as its parts, its price shared between them in proportion to their own, so each part gives back what it cost. A price is only said for a product that has none.
 */
export function ringUp (S, sold, items, about) {
  try { return ring(S, sold, items, about) } catch (e) { if (e.answer !== undefined) return e.answer; throw e }
}
function ring (S, sold, items, { cut = 0, warehouse, places = 2 } = {}) {
  const products = new Map(sold.map((p) => [p.id, p]))
  const owner = new Map(sold.flatMap((p) => p.variants.map((v) => [v.id, p])))
  const find = (x) => {
    const p = blank(x.variant) ? products.get(x.product) : owner.get(x.variant)
    if (p === undefined || p.status === 'archived') return refuse('missing', 'no such product')
    const v = blank(x.variant) ? (p.variants.length > 1 ? refuse('which_variant', 'this product has several variants: ' + p.title, { variants: p.variants.map((y) => ({ id: y.id, title: y.title })) }) : p.variants[0]) : p.variants.find((y) => y.id === x.variant)
    return { p, v, price: v?.price ?? p.price ?? null, title: v === undefined || p.variants.length < 2 ? p.title : p.title + ', ' + v.title }
  }
  const lines = []
  const taken = new Map()
  let regular = 0
  /** One product of the basket: a line for each lot it leaves from, the last one taking what the rounding leaves. */
  const put = (f, quantity, price, off, total) => {
    const parts = []
    let left = quantity
    if (f.p.type === 'goods') {
      const id = f.v?.id ?? refuse('missing', 'no such variant')
      const used = taken.get(id) ?? new Map()
      taken.set(id, used)
      for (const x of S.pick(id, quantity + add([...used.values()], (n) => n), warehouse).out) {
        const n = round(Math.min(left, x.q - (used.get(x.lot) ?? 0)))
        if (n <= EPS) continue
        used.set(x.lot, round((used.get(x.lot) ?? 0) + n))
        parts.push({ lot: x.lot, quantity: n })
        left = round(left - n)
      }
    }
    // what is here is blocked, recalled or out of date: it is not sold, whatever the counter says
    if (left > EPS && f.p.type === 'goods') { const bad = S.cellsOf(f.v.id, { place: warehouse }).find((c) => c.q > EPS && S.lotState(c.lot) !== null); if (bad !== undefined) refuse('lot_blocked', 'the lots of it here cannot be sold: ' + f.title, { variant: f.v.id, state: S.lotState(bad.lot) }) }
    // sold though the stock does not know it: it is on the counter. The stock goes under zero and says so
    if (left > EPS) parts.push({ lot: null, quantity: left })
    let rest = total
    parts.forEach((x, i) => {
      const t = i === parts.length - 1 ? rest : round(total * x.quantity / quantity, places)
      rest = round(rest - t, places)
      lines.push({ title: f.title, product: f.p.id, variant: f.v?.id ?? null, lot: x.lot, quantity: x.quantity, price: round(price, 4), cut: off, vat: f.p.vat ?? 0, total: t, goods: f.p.type === 'goods' })
    })
  }
  for (const x of list(items)) {
    if (!positive(x.quantity)) return no('invalid', 'a quantity is more than zero')
    const own = x.cut ?? 0
    if (typeof own !== 'number' || own < 0 || own > 100 || typeof cut !== 'number' || cut < 0 || cut > 100) return no('invalid', 'a discount is between 0 and 100 %')
    const off = round(100 - (100 - own) * (100 - cut) / 100, 4)
    const f = find(x)
    if (f.price === null && !(typeof x.price === 'number' && x.price >= 0)) return no('no_price', 'this product has no price: ' + f.title, { product: f.p.id })
    let unit = f.price ?? x.price
    if (f.p.type !== 'combo') {
      regular += unit * x.quantity
      put(f, x.quantity, unit, off, round(unit * x.quantity * (1 - off / 100), places))
      continue
    }
    const parts = list(x.parts).map((y) => ({ ...find(y), n: y.quantity ?? 1 }))
    for (const g of f.p.choices ?? []) {
      const chosen = parts.filter((y) => g.options.some((z) => z.product === y.p.id && !y.used && (y.used = true) && ((y.n = z.quantity ?? 1), (unit += z.extra ?? 0), true)))
      if (chosen.length !== 1) return no('choose_parts', 'choose what goes in it: ' + f.title + ', ' + g.title, { product: f.p.id, choice: g.title })
    }
    if (parts.length === 0 || parts.some((y) => !y.used)) return no('choose_parts', 'choose what goes in it: ' + f.title, { product: f.p.id })
    regular += unit * x.quantity
    const total = round(unit * x.quantity * (1 - off / 100), places)
    const worth = add(parts, (y) => (y.price ?? 0) * y.n)
    let rest = total
    let full = unit
    parts.forEach((y, i) => {
      const last = i === parts.length - 1
      const share = worth > 0 ? (y.price ?? 0) * y.n / worth : 1 / parts.length
      const t = last ? rest : round(total * share, places)
      const p = last ? full : round(unit * share, 4)
      rest = round(rest - t, places)
      full = round(full - p, 4)
      put({ ...y, title: f.title + ' : ' + y.title }, y.n * x.quantity, p / y.n, off, t)
    })
  }
  if (lines.length === 0) return no('empty', 'the ticket is empty')
  const value = round(add(lines, (l) => l.total), places)
  const rates = byRate(lines, places)
  return { ok: true, lines, value, vat: round(add(rates, (r) => r.vat), places), cut: regular > 0 ? round((1 - value / regular) * 100, 2) : 0, rates }
}
