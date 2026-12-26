// kybernos/db#supply — what is worked out from the stock, the purchases and the bills of materials. Pure: no disk, no clock. The host, the tests and the screens (which import this file from
// the host) read the same numbers, so what a screen proposes is what the host accepts.
//
//   const S = supplyOf(T, { today })      T(table) → [{ id, at, ...values }], choices as their keys, `at` the time the row was made (ms). A table that is not there is [].
//
// Everything is counted by VARIANT: a product without variants has one, its « Standard ». Nothing here is stored: the stock is the sum of its movements, by place and by lot.
//
//   places      a movement that names no place is in the main one (a base that had a stock before it had places)
//   lots        a lot that is held, not ready yet or past its date is there but cannot be used; the one that expires first goes first
//   cost        the average of what came in with a cost; without one, the bill of materials, then the supplier's price, then the cost somebody typed
//   needs       the work orders are served in their order of priority, each one seeing what the ones before left
//
// `needPlan` goes down the bills of materials from the orders to what must be made and bought.

import { addDays, dayNumber } from './dates.mjs'

const blank = (v) => v === undefined || v === null || v === ''
export const round = (n, places = 3) => { const k = 10 ** places; const r = Math.round(n * k) / k; return r === 0 ? 0 : r }
const sum = (list, f) => list.reduce((n, x) => n + (Number(f(x)) || 0), 0)
/** Under this, nothing is missing: quantities are kept to the thousandth. */
export const EPS = 0.0005
/** The units that are cut, poured or weighed; anything else is counted whole. */
const DIVIDED = Object.freeze(['kg', 'g', 'l', 'ml', 'm', 'm2', 'h'])
/** The stages of an order that has not left: it holds what it asks for. */
export const HOLDING = Object.freeze(['new', 'paid', 'packed'])
export const OPEN_WORK = Object.freeze(['draft', 'ready', 'doing'])
const DEPTH = 8

/** `n` days after a date; both are texts like 2027-01-31. */
export const plusDays = (date, n) => addDays(date, Math.round(n)) ?? date
/** Dates in order, those nobody said last. */
export const byDate = (a, b) => { const [x, y] = [a ?? '9', b ?? '9']; return x < y ? -1 : x > y ? 1 : 0 }
/** The days from `b` to `a`. */
export const daysFrom = (a, b) => dayNumber(a) - dayNumber(b)

export function supplyOf (T, { today }) {
  const byId = new Map()
  const index = (key) => { if (!byId.has(key)) byId.set(key, new Map(T(key).map((r) => [r.id, r]))); return byId.get(key) }
  const get = (key, id) => (blank(id) ? undefined : index(key).get(id))
  const groups = new Map()
  /** The rows of a table that point at a record through a field. */
  const of = (key, field, id) => {
    const at = key + '.' + field
    if (!groups.has(at)) { const m = new Map(); for (const r of T(key)) if (!blank(r[field])) m.get(r[field])?.push(r) || m.set(r[field], [r]); groups.set(at, m) }
    return groups.get(at).get(id) ?? []
  }
  const once = (fn) => { let v; let done = false; return () => { if (!done) { v = fn(); done = true } return v } }

  // ── products ───────────────────────────────────────────────────────────────────────────────────────────────
  const variantOf = (id) => get('product_variant', id)
  const productOf = (variant) => get('product', variantOf(variant)?.product)
  /** The only variant of a product, or null when it has none or several. */
  const onlyVariant = (product) => { const l = of('product_variant', 'product', product); return l.length === 1 ? l[0].id : null }
  const isGoods = (p) => p !== undefined && !['service', 'combo'].includes(p.product_type)
  const goods = once(() => T('product_variant').filter((v) => isGoods(get('product', v.product))).map((v) => v.id))
  /** What a variant leaves blank it takes from its product. */
  const own = (variant, key) => { const v = variantOf(variant); return blank(v?.[key]) ? productOf(variant)?.[key] : v[key] }
  const divided = (variant) => DIVIDED.includes(productOf(variant)?.unit)
  /** A quantity of it that exists: whole pieces, or to the thousandth. */
  const whole = (variant, q) => (divided(variant) ? round(q) : Math.ceil(q - 1e-6))
  const byLot = (variant) => productOf(variant)?.track === 'lot'

  // ── places, lots, cells ────────────────────────────────────────────────────────────────────────────────────
  const kindOf = (place) => get('warehouse', place)?.kind || 'store'
  const stores = once(() => T('warehouse').filter((w) => (w.kind || 'store') === 'store').sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)))
  const main = once(() => (stores().find((w) => w.main === true) ?? stores()[0])?.id ?? null)
  const placeOf = (kind) => T('warehouse').filter((w) => w.kind === kind).sort((a, b) => a.at - b.at)[0]?.id ?? null
  const cells = once(() => {
    const m = new Map()
    for (const x of T('stock_move')) {
      if (blank(x.variant)) continue
      const place = blank(x.warehouse) ? main() : x.warehouse
      const lot = blank(x.lot) ? null : x.lot
      let l = m.get(x.variant)
      if (l === undefined) m.set(x.variant, l = [])
      const c = l.find((y) => y.place === place && y.lot === lot)
      if (c) c.q = round(c.q + Number(x.quantity || 0))
      else l.push({ place, lot, q: round(Number(x.quantity || 0)) })
    }
    return m
  })
  /** Where a variant is: `[{ place, lot, q }]`; `lot: null` asks for what has no lot. */
  const cellsOf = (variant, { place, lot } = {}) => (cells().get(variant) ?? []).filter((c) => (blank(place) || c.place === place) && (lot === undefined || c.lot === lot))
  const at = (variant, place, lot) => round(sum(cellsOf(variant, { place, lot }), (c) => c.q))
  /** Why a lot cannot be used: `blocked`, `hold`, `drying`, `expired`, or null. */
  const lotState = (id) => {
    const l = get('stock_lot', id)
    if (l === undefined) return null
    if (l.status === 'blocked' || l.status === 'hold') return l.status
    if (!blank(l.ready) && l.ready > today) return 'drying'
    return !blank(l.expires) && l.expires < today ? 'expired' : null
  }
  const inStore = (c) => c.place === null || kindOf(c.place) === 'store'
  const usable = (variant, place) => round(sum(cellsOf(variant, { place }).filter((c) => inStore(c) && lotState(c.lot) === null), (c) => c.q))
  const onHand = (variant) => round(sum(cellsOf(variant).filter(inStore), (c) => c.q))
  /** Takes a quantity from a place, the lot that expires first going first: `{ out: [{ lot, q }], miss }`. */
  const pick = (variant, quantity, place) => {
    const out = []
    let left = quantity
    const when = (c) => { const l = get('stock_lot', c.lot); return (blank(l?.expires) ? '9' : l.expires) + '|' + String(l?.at ?? 0).padStart(16, '0') }
    const from = cellsOf(variant, { place }).filter((c) => c.q > EPS && inStore(c) && lotState(c.lot) === null).sort((a, b) => (when(a) < when(b) ? -1 : 1))
    for (const c of from) {
      if (left <= EPS) break
      const n = Math.min(left, c.q)
      out.push({ lot: c.lot, place: c.place, q: round(n) })
      left -= n
    }
    return { out, miss: left > EPS ? round(left) : 0 }
  }

  // ── purchases ──────────────────────────────────────────────────────────────────────────────────────────────
  const packOf = (row) => (row?.pack > 0 ? row.pack : 1)
  const gotOf = (line) => round(sum(of('receipt_line', 'line', line.id), (r) => r.accepted))
  const refusedOf = (line) => round(sum(of('receipt_line', 'line', line.id), (r) => r.refused))
  const askedOf = (line) => round((line.quantity ?? 0) * packOf(line))
  const lineLeft = (line) => Math.max(0, round(askedOf(line) - gotOf(line) - (line.dropped || 0)))
  const purchaseLines = (order) => of('purchase_line', 'order', order)
  const purchaseSum = (order) => round(sum(purchaseLines(order), (l) => (l.quantity ?? 0) * (l.price ?? 0)), 2)
  /** `none`, `part` or `all` of an order has come. */
  const gotState = (order) => { const l = purchaseLines(order); return sum(l, lineLeft) <= EPS && l.length > 0 ? 'all' : l.some((x) => gotOf(x) > 0) ? 'part' : 'none' }
  const suppliersOf = (variant) => of('product_supplier', 'variant', variant).slice().sort((a, b) => (b.first === true) - (a.first === true) || (a.price ?? 1e12) / packOf(a) - (b.price ?? 1e12) / packOf(b))
  const supplierOf = (variant) => suppliersOf(variant)[0]

  // ── bills of materials, work orders ────────────────────────────────────────────────────────────────────────
  const bomOf = (variant) => of('bom', 'variant', variant).filter((b) => b.status === 'live').sort((a, b) => (b.version ?? 1) - (a.version ?? 1))[0]
  const bomLines = (bom) => of('bom_line', 'bom', bom)
  const bomSteps = (bom) => of('bom_step', 'bom', bom).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.at - b.at)
  const batchOf = (bom) => (bom.quantity > 0 ? bom.quantity : 1)
  /** What a line of a bill of materials takes for `n` pieces, the loss included. */
  const needOf = (line, bom, n) => {
    const batch = batchOf(bom)
    const q = (line.fixed === true ? (line.quantity ?? 0) * Math.ceil(n / batch - 1e-9) : (line.quantity ?? 0) / batch * n) / (1 - Math.min(90, line.loss || 0) / 100)
    return whole(line.variant, q)
  }
  const stepsOf = (order) => of('production_step', 'production', order).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || a.at - b.at)
  const runsOf = (order) => of('production_run', 'production', order).slice().sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  /** The declarations that still stand: neither undone nor the undoing itself. */
  const undone = once(() => new Set(T('production_run').filter((r) => r.kind === 'undo').map((r) => r.of)))
  const standing = (order) => runsOf(order).filter((r) => r.kind !== 'undo' && !undone().has(r.id))
  const madeOf = (order) => round(sum(standing(order), (r) => r.good))
  const leftOf = (o) => (OPEN_WORK.includes(o.status || 'draft') ? Math.max(0, round((o.quantity ?? 0) - madeOf(o.id))) : 0)
  const openWork = once(() => T('production').filter((o) => leftOf(o) > 0))

  // ── cost ───────────────────────────────────────────────────────────────────────────────────────────────────
  const averages = once(() => {
    const cost = new Map()
    const held = new Map()
    for (const m of T('stock_move').slice().sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))) {
      const q = held.get(m.variant) ?? 0
      const n = Number(m.quantity || 0)
      if (n > 0 && m.cost > 0) cost.set(m.variant, (Math.max(0, q) * (cost.get(m.variant) ?? m.cost) + n * m.cost) / (Math.max(0, q) + n))
      held.set(m.variant, q + n)
    }
    return cost
  })
  const averageOf = (variant) => averages().get(variant) ?? 0
  const costOf = (variant, deep = 0) => {
    const average = averageOf(variant)
    if (average > 0) return average
    const bom = deep < DEPTH ? bomOf(variant) : undefined
    const made = bom === undefined ? 0 : bomCost(bom, batchOf(bom), deep + 1).unit
    if (made > 0) return made
    const s = supplierOf(variant)
    return s?.price > 0 ? s.price / packOf(s) : own(variant, 'cost') ?? 0
  }
  /** `{ parts, work, unit }` for `n` pieces: the components at their cost, then the time of the work centers. */
  const bomCost = (bom, n = batchOf(bom), deep = 0) => {
    const parts = sum(bomLines(bom.id), (l) => needOf(l, bom, n) * costOf(l.variant, deep))
    const work = sum(bomSteps(bom.id), (s) => ((s.setup || 0) + (s.minutes || 0) * n) / 60 * (get('work_center', s.center)?.rate || 0))
    return { parts, work, unit: n > 0 ? (parts + work) / n : 0 }
  }
  /** What is left of the price once its VAT and the cost are off, in percent; null when one of them is not known. */
  const marginOf = (variant, cost) => { const price = own(variant, 'price'); if (!(price > 0) || !(cost > 0)) return null; const net = price / (1 + (own(variant, 'vat') || 0) / 100); return Math.round((net - cost) / net * 100) }

  // ── what the orders of the customers hold ──────────────────────────────────────────────────────────────────
  /** `[{ order, line, title, due, variant, q }]`; `variant: null` when the line does not say which one of several is meant. */
  const demands = once(() => T('orders').filter((o) => HOLDING.includes(o.stage || 'new')).flatMap((o) => of('order_line', 'order', o.id)
    .filter((l) => !blank(l.product) && isGoods(get('product', l.product)))
    .map((l) => ({ order: o.id, line: l.id, title: l.title, due: o.due ?? null, product: l.product, variant: blank(l.variant) ? onlyVariant(l.product) : l.variant, q: l.quantity ?? 1 }))))

  // ── reserved, expected, free ───────────────────────────────────────────────────────────────────────────────
  const flows = once(() => {
    const need = new Map()
    const coming = new Map()
    const add = (m, k, n) => m.set(k, round((m.get(k) ?? 0) + n))
    for (const o of T('purchase_order')) if (o.status === 'ordered') for (const l of purchaseLines(o.id)) if (!blank(l.variant)) add(coming, l.variant, lineLeft(l))
    const rank = (o) => o.rank ?? 1e9
    const firm = openWork().filter((o) => o.status === 'ready' || o.status === 'doing').sort((a, b) => rank(a) - rank(b) || a.at - b.at)
    for (const o of firm) add(coming, o.variant, leftOf(o))
    const left = new Map()
    const have = (v) => (left.has(v) ? left.get(v) : usable(v))
    const needs = []
    const parts = new Map()
    const drafts = openWork().filter((o) => (o.status || 'draft') === 'draft').sort((a, b) => rank(a) - rank(b) || a.at - b.at)
    for (const o of [...firm, ...drafts]) {
      const bom = get('bom', o.bom)
      let state = 'ok'
      for (const l of bom === undefined ? [] : bomLines(bom.id)) {
        if (blank(l.variant)) continue
        const n = needOf(l, bom, leftOf(o))
        const now = have(l.variant)
        const k = now >= n - EPS ? 'ok' : now + (coming.get(l.variant) ?? 0) >= n - EPS ? 'soon' : 'short'
        needs.push({ order: o.id, line: l.id, variant: l.variant, n, have: Math.max(0, round(now)), state: k })
        if (firm.includes(o)) { add(need, l.variant, n); left.set(l.variant, now - n) }
        if (k === 'short' || (k === 'soon' && state === 'ok')) state = k
      }
      parts.set(o.id, state)
    }
    const sold = new Map()
    for (const d of demands()) if (d.variant !== null) add(sold, d.variant, d.q)
    return { need, coming, needs, parts, sold }
  })
  const reserved = (variant) => round((flows().need.get(variant) ?? 0) + (flows().sold.get(variant) ?? 0))
  const coming = (variant) => flows().coming.get(variant) ?? 0
  const free = (variant) => round(usable(variant) - reserved(variant))
  const needsOf = (order) => flows().needs.filter((n) => n.order === order)
  const partsOf = (order) => flows().parts.get(order) ?? 'used'

  // ── to buy again ───────────────────────────────────────────────────────────────────────────────────────────
  /** What goes under its minimum once the reserved and the expected are counted: `[{ variant, n, pack, supplier?, bom?, free, coming, low }]`, in whole packs or batches. */
  const rebuy = () => goods().flatMap((variant) => {
    const low = own(variant, 'reorder_at')
    const [f, c] = [free(variant), coming(variant)]
    if (f + c >= (low > 0 ? low : 0) - EPS || (blank(low) && f + c >= -EPS)) return []
    const bom = bomOf(variant)
    const supplier = supplierOf(variant)
    const pack = bom !== undefined ? batchOf(bom) : packOf(supplier)
    const want = Math.max(productOf(variant)?.high || 0, low || 0) - f - c
    return [{ variant, n: round(Math.ceil(want / pack - 1e-6) * pack), pack, supplier, bom, free: f, coming: c, low: low ?? 0 }]
  })

  // ── from the orders to what must be made and bought ────────────────────────────────────────────────────────
  const minutesFor = (bom, n) => sum(bomSteps(bom.id), (s) => (s.setup || 0) + (s.minutes || 0) * n)
  /**
   * `{ orders: [{ order, lines: [node] }], base: [node], low: [node], make: [...], buy: [...], unsure: [...] }`. A node is `{ variant, q, level, stock, work, bought, boughtOn, make?, buy?, minutes?, centers?, kids }`:
   * how much is taken from the stock, from the work orders already there and from what is expected, then what is left to make (and what that takes) or to buy. `reserve` also refills the products to their maximum.
   */
  const needPlan = ({ reserve = false } = {}) => {
    const stock = new Map()
    const work = new Map()
    const bought = new Map()
    const boughtOn = new Map()
    const read = (m, v) => m.get(v) ?? 0
    // what the work orders already there still need comes first: it is not offered to the orders of the customers
    for (const v of goods()) {
      let s = usable(v)
      let o = sum(openWork().filter((x) => x.variant === v), leftOf)
      let n = sum(flows().needs.filter((x) => x.variant === v), (x) => x.n)
      const a = Math.min(Math.max(0, s), n)
      s -= a; n -= a
      const b = Math.min(o, n)
      o -= b; n -= b
      stock.set(v, s); work.set(v, o); bought.set(v, -n)
    }
    for (const o of T('purchase_order')) {
      if (o.status !== 'ordered') continue
      for (const l of purchaseLines(o.id)) {
        const q = lineLeft(l)
        if (q <= 0 || blank(l.variant)) continue
        bought.set(l.variant, read(bought, l.variant) + q)
        if (!blank(o.due) && !(boughtOn.get(l.variant) <= o.due)) boughtOn.set(l.variant, o.due)
      }
    }
    const make = new Map()
    const buy = new Map()
    const out = (m, variant, q, due, source, level) => {
      const x = m.get(variant) ?? { variant, q: 0, due, sources: [], level }
      x.q = round(x.q + q)
      if (due < x.due) x.due = due
      x.level = Math.max(x.level, level)
      if (!x.sources.includes(source)) x.sources.push(source)
      m.set(variant, x)
    }
    const take = (m, v, q) => { const a = round(Math.max(0, Math.min(q, read(m, v)))); m.set(v, read(m, v) - a); return a }
    const down = (variant, q0, due, source, level, seen) => {
      const x = { variant, q: round(q0), level, kids: [] }
      let q = q0
      x.stock = take(stock, variant, q); q -= x.stock
      x.work = take(work, variant, q); q -= x.work
      x.bought = take(bought, variant, q); q -= x.bought
      x.boughtOn = boughtOn.get(variant) ?? null
      if (q <= EPS) return x
      const bom = bomOf(variant)
      if (bom === undefined || seen.includes(variant)) { x.buy = whole(variant, q); out(buy, variant, x.buy, due, source, level); return x }
      x.make = whole(variant, q)
      x.minutes = minutesFor(bom, x.make)
      x.centers = [...new Set(bomSteps(bom.id).map((s) => s.center).filter((c) => !blank(c)))]
      out(make, variant, x.make, due, source, level)
      const before = plusDays(due, -Math.max(1, Math.ceil(x.minutes / 420)))
      x.kids = bomLines(bom.id).filter((l) => !blank(l.variant)).map((l) => down(l.variant, needOf(l, bom, x.make), before < today ? today : before, source, level + 1, [...seen, variant]))
      return x
    }
    const base = goods().filter((v) => read(bought, v) < -EPS).map((v) => { const q = -read(bought, v); bought.set(v, 0); return down(v, q, plusDays(today, 3), 'work', 0, []) })
    const orders = []
    for (const d of demands().filter((x) => x.variant !== null).sort((a, b) => byDate(a.due, b.due))) {
      let o = orders.find((x) => x.order === d.order)
      if (o === undefined) orders.push(o = { order: d.order, due: d.due, lines: [] })
      o.lines.push(down(d.variant, d.q, d.due ?? plusDays(today, 7), d.order, 0, []))
    }
    const low = !reserve ? [] : goods().filter((v) => own(v, 'reorder_at') > 0 && bomOf(v) !== undefined && read(stock, v) + read(work, v) < own(v, 'reorder_at')).map((v) => down(v, productOf(v).high || own(v, 'reorder_at'), plusDays(today, 14), 'reserve', 0, []))
    return { orders, base, low, make: [...make.values()].sort((a, b) => b.level - a.level), buy: [...buy.values()], unsure: demands().filter((d) => d.variant === null) }
  }

  // ── where a lot comes from, where it went ──────────────────────────────────────────────────────────────────
  const runOf = (lot) => T('production_run').filter((r) => r.lot === lot && r.kind !== 'undo' && !undone().has(r.id))
  const madeFrom = (lot) => runOf(lot).flatMap((r) => of('run_use', 'run', r.id).filter((u) => !blank(u.lot)))
  const usedIn = (lot) => [...new Set(of('run_use', 'lot', lot).map((u) => get('production_run', u.run)).filter((r) => r !== undefined && r.kind !== 'undo' && !undone().has(r.id) && !blank(r.lot)).map((r) => r.lot))]
  /** A lot and all that came out of it, at every level: `[{ lot, level }]`. */
  const family = (lot) => {
    const out = []
    const seen = new Set()
    const go = (id, level) => { if (seen.has(id)) return; seen.add(id); out.push({ lot: id, level }); for (const x of usedIn(id)) go(x, level + 1) }
    go(lot, 0)
    return out
  }
  /** What of these lots left with a customer: the movements of kind `sale`, those given back taken off. */
  const soldFrom = (lots) => T('stock_move').filter((m) => lots.includes(m.lot) && (m.kind === 'sale'))

  return {
    today, T, get, of,
    variantOf, productOf, onlyVariant, goods, own, whole, divided, byLot, isGoods,
    main, stores, placeOf, kindOf, cellsOf, at, lotState, usable, onHand, pick,
    packOf, gotOf, refusedOf, askedOf, lineLeft, purchaseLines, purchaseSum, gotState, suppliersOf, supplierOf,
    bomOf, bomLines, bomSteps, batchOf, needOf, stepsOf, runsOf, standing, undone, madeOf, leftOf, openWork,
    averageOf, costOf, bomCost, marginOf, minutesFor,
    demands, reserved, coming, free, needsOf, partsOf, rebuy, needPlan,
    runOf, madeFrom, usedIn, family, soldFrom,
  }
}

/** Would a bill of materials end up inside itself? `variant` is what it makes, `lines` its components. */
export function loops (S, variant, lines) {
  const seen = new Set()
  const has = (list) => list.some((l) => l.variant === variant || (!seen.has(l.variant) && seen.add(l.variant) && has((() => { const b = S.bomOf(l.variant); return b === undefined ? [] : S.bomLines(b.id) })())))
  return has(lines)
}

/** The next number of a series: `BC-0046` after `BC-0045`. A deleted record keeps its own. */
export const nextNumber = (titles, prefix, width = 4) => prefix + String(titles.reduce((n, t) => { const m = String(t ?? '').startsWith(prefix) ? /^(\d+)$/.exec(String(t).slice(prefix.length)) : null; return m === null ? n : Math.max(n, Number(m[1])) }, 0) + 1).padStart(width, '0')
