// The gestures of Purchases, Inventory, Manufacturing, Quality, Maintenance and the till: each one changes several rows, and all of them or none. The page, the tools of Kaby and the tests ask
// for them by name, so a receipt adds the same movements whoever makes it.
//
//   act(db, { op, … }, by, sign) → { ok: true, op, object, id, … } (the record to look at after), or { ok: false, code, message, … } with nothing written
//
// ACTS says, for each gesture, the module it belongs to and the table whose right it asks (api.mjs). Quantities are in the unit of the product, never in packs; dates are texts like 2027-01-31.
// The numbers a person sees before they say yes come from core/supply.mjs, which the page reads too.

import { createHash } from 'node:crypto'
import { careLeft, downAt, downJob, hoursRun, spentOf } from '../core/schedule.mjs'
import { byRate, cashOf, dayTotals, openDay, ringUp } from '../core/till.mjs'
import { EPS, loops, nextNumber, plusDays, round } from '../core/supply.mjs'
import { findObject } from '../store/catalog.mjs'
import { languageOfDb } from './engine.mjs'
import { HOLDER, LOT, MOVE, PLACE, blank, createRow, following, hereToday, live, moveOne, nameOf, no, numberFor, readProducts, readSupply, totalOf, waitingChecks, watched } from './supply.mjs'

const positive = (n) => typeof n === 'number' && Number.isFinite(n) && n > EPS
const zeroUp = (n) => blank(n) || (typeof n === 'number' && Number.isFinite(n) && n >= 0)
const list = (l) => (Array.isArray(l) ? l.filter((x) => x !== null && typeof x === 'object') : [])
const text = (v, max = 200) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null)
const add = (l, f) => l.reduce((n, x) => n + (f(x) ?? 0), 0)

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
  const say = (en, fr) => (languageOfDb(db) === 'fr' ? fr : en)
  const c = {
    db, by, today,
    get S () { return readSupply(db, today) },
    say,
    has: (object) => watched(db, object),
    add: (object, values) => must(db.create(object, values, by, signed())).record.id,
    /** A row written as a person would: its number, its name, its lines are filled in. */
    row: (object, values) => must(createRow(db, object, values, by, signed())).record.id,
    put: (object, id, changes) => { must(db.update(object, id, changes, by, signed())) },
    drop: (object, id) => { must(db.remove(object, id, by, signed())) },
    move: (m) => { if (Math.abs(m.quantity) > EPS) must(moveOne(db, { date: today, ...m }, by, signed())) },
    /** The record a gesture is about, its values with its id. */
    the (object, id, states, code = 'wrong_state', message = 'this cannot be done in its state') {
      const r = live(db, object, id)
      if (r === null) return refuse('missing', 'no such record')
      if (states !== undefined && !states.includes(r.values.status)) refuse(code, message, { status: r.values.status })
      return { ...r.values, id: r.id }
    },
    place (id, S) {
      if (blank(id)) return S.main() ?? refuse('no_place', 'there is no location yet')
      const w = live(db, PLACE, id)
      return w !== null && (w.values.kind || 'store') === 'store' ? id : refuse('missing', 'no such location')
    },
    refused: (S) => S.placeOf('refused') ?? c.add(PLACE, { title: c.say('Refused', 'Refusés'), kind: 'refused' }),
    transit: (S) => S.placeOf('transit') ?? c.add(PLACE, { title: c.say('On the way', 'En route'), kind: 'transit' }),
    name: (variant) => nameOf(db, variant),
    /** The lot with this number, made when it is new; no number and `auto` gives the next one of the day. */
    lot (variant, title, more, auto = false) {
      const all = db.list(LOT, { deleted: 'all' })
      const said = text(title, 80)
      if (said === null && !auto) return null
      const name = said ?? nextNumber(all.map((l) => l.values.title), 'L' + today.slice(2).replaceAll('-', '') + '-', 1)
      const there = all.find((l) => l.deleted === null && l.values.variant === variant && l.values.title.trim().toLowerCase() === name.toLowerCase())
      if (there !== undefined) return there.id
      return c.add(LOT, { title: name, product: db.get('product_variant', variant).values.product, variant, status: 'free', ...Object.fromEntries(Object.entries(more).filter(([, v]) => !blank(v))) })
    },
    /** The checks somebody planned for a product at a moment. */
    points: (S, variant, moment) => (c.has('quality_point') ? S.T('quality_point').filter((q) => q.moment === moment && (q.variant === variant || (blank(q.variant) && (blank(q.product) || q.product === S.variantOf(variant).product)))) : []),
    check: (q, variant, lot, document) => c.add('quality_check', { title: q.title, point: q.id, product: db.get('product_variant', variant).values.product, variant, lot, status: 'todo', document, date: today }),
  }
  return c
}
const heldBy = (c, points) => (points.some((q) => q.block === true) ? { status: 'hold', why: c.say('Waits for its check', 'Attend son contrôle') } : { status: 'free' })

// ── purchases ────────────────────────────────────────────────────────────────────────────────────────────────

const purchases = {
  /** Asks the supplier for a price. */
  order_ask (c, a) {
    const o = c.the('purchase_order', a.id, ['draft'])
    if (c.S.purchaseLines(o.id).length === 0) refuse('empty', 'add at least one line')
    c.put('purchase_order', o.id, { status: 'asked', date: c.today })
    return { object: 'purchase_order', id: o.id }
  },
  /** The same request to other suppliers, so their prices are compared: `{ id, contacts }`. Choosing one is sending its order. */
  order_compare (c, a) {
    const o = c.the('purchase_order', a.id, ['draft', 'asked'])
    const S = c.S
    const lines = S.purchaseLines(o.id)
    if (lines.length === 0) refuse('empty', 'add at least one line')
    const group = o.group || o.title
    const asked = [o, ...S.T('purchase_order').filter((x) => x.group === group && x.id !== o.id)].map((x) => x.contact)
    const contacts = [...new Set(Array.isArray(a.contacts) ? a.contacts : [])].filter((x) => !asked.includes(x))
    if (contacts.length === 0) refuse('no_supplier', 'say which other suppliers to ask')
    if (o.group !== group) c.put('purchase_order', o.id, { group })
    const made = contacts.map((contact) => {
      const id = c.row('purchase_order', { contact, group, requester: o.requester ?? null, note: o.note ?? null })
      for (const l of lines) {
        const own = S.suppliersOf(l.variant).find((s) => s.contact === contact)
        const pack = S.packOf(own ?? l)
        c.row('purchase_line', { title: l.title, order: id, product: l.product, variant: l.variant, quantity: Math.ceil(S.askedOf(l) / pack - 1e-6), pack, price: own?.price ?? null })
      }
      return id
    })
    return { object: 'purchase_order', id: made[0], made }
  },
  /** The order goes to the supplier: it is expected from now on. The other offers of the same request are put away. */
  order_send (c, a) {
    const o = c.the('purchase_order', a.id, ['draft', 'asked'], 'sent', 'it was already sent')
    const S = c.S
    const lines = S.purchaseLines(o.id)
    if (lines.length === 0) refuse('empty', 'add at least one line')
    const bad = lines.find((l) => !(l.quantity > 0) || blank(l.variant))
    if (bad !== undefined) refuse('no_quantity', 'a line has no quantity: ' + bad.title, { line: bad.id })
    const lead = S.get('contact', o.contact)?.lead
    c.put('purchase_order', o.id, { status: 'ordered', date: c.today, ...(blank(o.due) || o.due < c.today ? { due: plusDays(c.today, lead > 0 ? lead : 7) } : {}) })
    for (const x of blank(o.group) ? [] : S.T('purchase_order')) if (x.group === o.group && x.id !== o.id && ['draft', 'asked'].includes(x.status)) c.put('purchase_order', x.id, { status: 'cancelled' })
    // what was agreed is proposed the next time
    for (const l of lines) if (l.price > 0 && !S.suppliersOf(l.variant).some((s) => s.contact === o.contact)) c.row('product_supplier', { title: l.title, product: l.product, variant: l.variant, contact: o.contact, price: l.price, pack: l.pack })
    return { object: 'purchase_order', id: o.id }
  },
  /** What came: `{ id, slip?, place?, lines: [{ line, accepted, refused?, why?, lot?, expires? }] }`. */
  order_receive (c, a) {
    const o = c.the('purchase_order', a.id, ['ordered'], 'not_sent', 'only an order that was sent can be received')
    const S = c.S
    const place = c.place(a.place, S)
    const said = list(a.lines).filter((l) => positive(l.accepted) || positive(l.refused))
    if (said.length === 0) refuse('empty', 'say what came')
    const title = numberFor(c.db, 'receipt')
    const receipt = c.add('receipt', { title, order: o.id, kind: 'in', date: c.today, slip: text(a.slip, 80), by_name: text(a.by_name, 80) })
    let checks = 0
    let over = 0
    for (const x of said) {
      const l = S.get('purchase_line', x.line)
      if (l === undefined || l.order !== o.id) refuse('missing', 'this line is not one of this order')
      if (!zeroUp(x.accepted) || !zeroUp(x.refused)) refuse('invalid', 'a quantity is zero or more')
      const [ok, bad] = [x.accepted ?? 0, x.refused ?? 0]
      const points = ok > 0 ? c.points(S, l.variant, 'receipt') : []
      const state = heldBy(c, points)
      const lot = ok > 0 ? c.lot(l.variant, x.lot, { ...state, expires: x.expires, contact: o.contact, source: title }, S.byLot(l.variant) || state.status === 'hold') : null
      // more of a lot that was already checked waits again
      if (lot !== null && state.status === 'hold' && live(c.db, LOT, lot).values.status === 'free') c.put(LOT, lot, state)
      if (ok > S.lineLeft(l) + EPS) over++
      c.add('receipt_line', { title: l.title, receipt, line: l.id, product: l.product, variant: l.variant, accepted: ok, refused: bad, why: bad > 0 ? text(x.why) : null, lot })
      const cost = l.price > 0 ? l.price / S.packOf(l) : null
      c.move({ variant: l.variant, quantity: ok, kind: 'receipt', reason: title, place, lot, cost, document: title })
      if (bad > 0) {
        c.move({ variant: l.variant, quantity: bad, kind: 'receipt', reason: title + ', ' + c.say('refused', 'refusé'), place: c.refused(c.S), document: title })
        if (c.has('quality_issue')) c.row('quality_issue', { title: l.title + ' : ' + (text(x.why) ?? c.say('refused on arrival', 'refusé à l’arrivée')), product: l.product, variant: l.variant, contact: o.contact, quantity: bad, date: c.today })
      }
      for (const q of points) { c.check(q, l.variant, lot, title); checks++ }
    }
    return { object: 'purchase_order', id: o.id, receipt, title, checks, over, state: c.S.gotState(o.id) }
  },
  /** Goods accepted before go back: `{ id, line, quantity, why?, lot?, again }`. `again`: others are expected in their place, else they are taken off the order. */
  order_return (c, a) {
    const o = c.the('purchase_order', a.id, ['ordered', 'closed'], 'not_sent', 'nothing was received yet')
    const S = c.S
    const l = S.get('purchase_line', a.line)
    if (l === undefined || l.order !== o.id) refuse('missing', 'this line is not one of this order')
    if (!positive(a.quantity) || a.quantity > S.gotOf(l) + EPS) refuse('too_many', 'more than what was received', { max: S.gotOf(l) })
    const title = numberFor(c.db, 'receipt')
    const lots = new Set(S.of('receipt_line', 'line', l.id).map((r) => r.lot ?? null))
    let left = a.quantity
    const receipt = c.add('receipt', { title, order: o.id, kind: 'back', date: c.today, by_name: text(a.by_name, 80) })
    // the lots that came with this order first: a blocked one goes back too
    const cells = S.cellsOf(l.variant).filter((x) => x.q > EPS && S.kindOf(x.place) === 'store' && (blank(a.lot) ? lots.has(x.lot) : x.lot === a.lot))
    for (const x of cells) {
      const q = round(Math.min(left, x.q))
      if (q <= 0) continue
      c.move({ variant: l.variant, quantity: -q, kind: 'back', reason: text(a.why) ?? title, place: x.place, lot: x.lot, document: title })
      c.add('receipt_line', { title: l.title, receipt, line: l.id, product: l.product, variant: l.variant, accepted: -q, refused: 0, why: text(a.why), lot: x.lot })
      left = round(left - q)
    }
    if (left > EPS) refuse('short', 'there is not that much left in stock', { max: round(a.quantity - left) })
    if (a.again !== true) c.put('purchase_line', l.id, { dropped: round((l.dropped ?? 0) + a.quantity) })
    else if (o.status === 'closed') c.put('purchase_order', o.id, { status: 'ordered' })
    return { object: 'purchase_order', id: o.id, receipt, title }
  },
  /** The rest is not expected any more. */
  order_drop (c, a) {
    const o = c.the('purchase_order', a.id, ['ordered'])
    const S = c.S
    const lines = S.purchaseLines(o.id).filter((l) => (blank(a.line) || l.id === a.line) && S.lineLeft(l) > EPS)
    if (lines.length === 0) refuse('nothing_left', 'nothing is expected any more')
    for (const l of lines) c.put('purchase_line', l.id, { dropped: round((l.dropped ?? 0) + S.lineLeft(l)) })
    return { object: 'purchase_order', id: o.id }
  },
  order_close (c, a) {
    const o = c.the('purchase_order', a.id, ['ordered'])
    if (c.S.gotState(o.id) !== 'all') refuse('still_expected', 'something is still expected: say it is not any more first')
    c.put('purchase_order', o.id, { status: 'closed' })
    return { object: 'purchase_order', id: o.id }
  },
  order_cancel (c, a) {
    const o = c.the('purchase_order', a.id, ['draft', 'asked', 'ordered'])
    if (c.S.of('receipt', 'order', o.id).length > 0) refuse('received', 'something was already received: say that the rest is not expected any more')
    c.put('purchase_order', o.id, { status: 'cancelled' })
    return { object: 'purchase_order', id: o.id }
  },
  order_reopen (c, a) {
    const o = c.the('purchase_order', a.id, ['closed', 'cancelled'])
    c.put('purchase_order', o.id, { status: o.status === 'closed' ? 'ordered' : 'draft' })
    return { object: 'purchase_order', id: o.id }
  },
  /** Puts products in the orders being prepared, one for each supplier: `{ items: [{ variant, quantity, contact? }], note? }`. */
  buy (c, a) {
    const items = list(a.items).filter((x) => positive(x.quantity))
    if (items.length === 0) refuse('empty', 'say what to buy')
    const made = new Map()
    for (const x of items) {
      const S = c.S
      if (S.variantOf(x.variant) === undefined) refuse('missing', 'no such product')
      const s = blank(x.contact) ? S.supplierOf(x.variant) : S.suppliersOf(x.variant).find((y) => y.contact === x.contact) ?? { contact: x.contact }
      if (s === undefined || blank(s.contact)) refuse('no_supplier', 'no supplier is known for ' + c.name(x.variant), { variant: x.variant })
      const order = S.T('purchase_order').find((o) => o.contact === s.contact && o.status === 'draft' && blank(o.group))?.id ?? c.row('purchase_order', { contact: s.contact, note: text(a.note, 500), requester: text(a.by_name, 80) })
      const pack = S.packOf(s)
      const n = Math.ceil(x.quantity / pack - 1e-6)
      const was = S.purchaseLines(order).find((l) => l.variant === x.variant)
      if (was === undefined) c.row('purchase_line', { title: c.name(x.variant), order, variant: x.variant, product: S.variantOf(x.variant).product, quantity: n, pack, price: s.price ?? null })
      else if (was.quantity < n) { c.put('purchase_line', was.id, { quantity: n }); must(totalOf(c.db, order, c.by, undefined)) }
      made.set(s.contact, order)
    }
    return { object: 'purchase_order', id: [...made.values()][0], made: [...made.values()] }
  },
}

// ── stock ────────────────────────────────────────────────────────────────────────────────────────────────────

const inventory = {
  /** `{ from, dest, items: [{ variant, quantity, lot? }] }`: a transfer ready to send. */
  transfer_new (c, a) {
    const items = list(a.items).filter((x) => positive(x.quantity))
    if (items.length === 0) refuse('empty', 'say what to move')
    const id = c.row('stock_transfer', { from: c.place(a.from, c.S), dest: blank(a.dest) ? refuse('no_place', 'say where it goes') : c.place(a.dest, c.S), note: text(a.note, 500) })
    for (const x of items) c.row('transfer_line', { transfer: id, variant: x.variant, lot: x.lot ?? null, sent: x.quantity, title: '' })
    return { object: 'stock_transfer', id }
  },
  /** It leaves: nobody can use it until it arrives. A line without a lot takes the one that expires first. */
  transfer_send (c, a) {
    const t = c.the('stock_transfer', a.id, ['draft'], 'sent', 'it already left')
    if (blank(t.from) || blank(t.dest)) refuse('no_place', 'say where it leaves from and where it goes')
    if (t.from === t.dest) refuse('same_place', 'a transfer goes from one place to another one')
    const lines = c.S.of('transfer_line', 'transfer', t.id)
    if (lines.every((l) => !positive(l.sent))) refuse('empty', 'say what to move')
    const road = c.transit(c.S)
    for (const l of lines) {
      if (!positive(l.sent)) { c.drop('transfer_line', l.id); continue }
      const S = c.S
      const out = blank(l.lot) ? S.pick(l.variant, l.sent, t.from) : { out: [{ lot: l.lot, q: l.sent }], miss: Math.max(0, l.sent - S.at(l.variant, t.from, l.lot)) }
      if (out.miss > EPS) refuse('short', 'there is not enough of it there: ' + l.title, { variant: l.variant, miss: round(out.miss) })
      out.out.forEach((x, i) => {
        c.move({ variant: l.variant, quantity: -x.q, kind: 'transfer', reason: t.title, place: t.from, lot: x.lot, document: t.title })
        c.move({ variant: l.variant, quantity: x.q, kind: 'transfer', reason: t.title, place: road, lot: x.lot, document: t.title })
        if (i === 0) c.put('transfer_line', l.id, { sent: x.q, lot: x.lot })
        else c.add('transfer_line', { title: l.title, transfer: t.id, product: l.product, variant: l.variant, lot: x.lot, sent: x.q })
      })
    }
    c.put('stock_transfer', t.id, { status: 'sent', date: c.today })
    return { object: 'stock_transfer', id: t.id }
  },
  /** It arrived: `{ id, lines?: [{ line, got }] }`. What is not said arrived whole; what is missing was lost on the way. */
  transfer_receive (c, a) {
    const t = c.the('stock_transfer', a.id, ['sent'], 'not_sent', 'it did not leave yet')
    const road = c.transit(c.S)
    let lost = 0
    for (const l of c.S.of('transfer_line', 'transfer', t.id)) {
      const got = list(a.lines).find((x) => x.line === l.id)?.got ?? l.sent
      if (!zeroUp(got) || got > l.sent + EPS) refuse('too_many', 'more than what was sent: ' + l.title, { max: l.sent })
      c.move({ variant: l.variant, quantity: -got, kind: 'transfer', reason: t.title, place: road, lot: l.lot, document: t.title })
      c.move({ variant: l.variant, quantity: got, kind: 'transfer', reason: t.title, place: t.dest, lot: l.lot, document: t.title })
      if (l.sent - got > EPS) { c.move({ variant: l.variant, quantity: got - l.sent, kind: 'adjust', reason: t.title + ', ' + c.say('lost on the way', 'perdu pendant le trajet'), place: road, lot: l.lot, document: t.title }); lost = round(lost + l.sent - got) }
      c.put('transfer_line', l.id, { got })
    }
    c.put('stock_transfer', t.id, { status: 'done', got_on: c.today })
    return { object: 'stock_transfer', id: t.id, lost }
  },
  /** A count of a place, with a line for each thing that should be there: `{ warehouse?, blind?, variants? }`. */
  count_new (c, a) {
    const S = c.S
    const warehouse = c.place(a.warehouse, S)
    const only = Array.isArray(a.variants) && a.variants.length > 0 ? a.variants : null
    const id = c.row('stock_count', { title: S.get(PLACE, warehouse).title + ', ' + c.today, warehouse, date: c.today, blind: a.blind !== false })
    c.put('stock_count', id, { status: 'doing' })
    let lines = 0
    for (const v of S.goods()) for (const x of S.cellsOf(v, { place: warehouse })) if (Math.abs(x.q) > EPS && (only === null || only.includes(v))) { c.row('count_line', { title: '', count: id, variant: v, lot: x.lot }); lines++ }
    return { object: 'stock_count', id, lines }
  },
  /** The gaps go in the stock: `{ id, partial? }`. A line nobody counted changes nothing, once that was said yes to. */
  count_apply (c, a) {
    const n = c.the('stock_count', a.id, ['draft', 'doing'], 'sent', 'this count was already applied')
    const S = c.S
    const lines = S.of('count_line', 'count', n.id)
    const counted = lines.filter((l) => !blank(l.counted))
    if (counted.length === 0) refuse('empty', 'nothing was counted yet')
    if (counted.length < lines.length && a.partial !== true) refuse('not_counted', 'some lines were not counted', { missing: lines.length - counted.length })
    let value = 0
    let gaps = 0
    for (const l of counted) {
      const gap = round(l.counted - (l.seen ?? 0))
      if (Math.abs(gap) <= EPS) continue
      gaps++
      value += gap * S.costOf(l.variant)
      c.move({ variant: l.variant, quantity: gap, kind: 'count', reason: n.title, place: n.warehouse, lot: l.lot, document: n.title })
    }
    c.put('stock_count', n.id, { status: 'done', date: c.today, gap: round(value, 2) })
    return { object: 'stock_count', id: n.id, gaps, value: round(value, 2) }
  },
}

const supply = {
  /** A lot is dangerous: it and all that was made with it stop at once. `{ id, why? }`; `sold` is what already left. */
  lot_recall (c, a) {
    const l = c.the(LOT, a.id)
    const S = c.S
    const family = S.family(l.id)
    const why = text(a.why) ?? c.say('Recall of lot ', 'Rappel du lot ') + l.title
    for (const x of family) if (live(c.db, LOT, x.lot) !== null) c.put(LOT, x.lot, { status: 'blocked', why })
    const sold = S.soldFrom(family.map((x) => x.lot))
    return { object: LOT, id: l.id, lots: family.map((x) => x.lot), orders: [...new Set(sold.map((m) => m.order).filter((x) => !blank(x)))], sold: round(-add(sold, (m) => m.quantity)) }
  },
}

// ── manufacturing ────────────────────────────────────────────────────────────────────────────────────────────

const CLOCK = (c, step, status) => c.put('production_step', step.id, { spent: Math.round(spentOf(step, Date.now())), since: null, status })
const endWork = (c, id) => { for (const s of c.S.stepsOf(id)) if (s.status !== 'done') CLOCK(c, s, 'done'); c.put('production', id, { status: 'done' }) }

const manufacturing = {
  /** A copy to change: the one in use stays as it was. */
  bom_version (c, a) {
    const b = c.the('bom', a.id)
    const S = c.S
    const id = c.row('bom', { title: b.title, product: b.product, variant: b.variant, quantity: b.quantity, rest: b.rest ?? null, keeps: b.keeps ?? null, note: b.note ?? null })
    const copy = (object, l) => { const { id: _, at, ...v } = l; c.add(object, { ...v, bom: id }) }
    for (const l of S.bomLines(b.id)) copy('bom_line', l)
    for (const s of S.bomSteps(b.id)) copy('bom_step', s)
    return { object: 'bom', id }
  },
  /** It is the one in use from now on; the work orders already there keep theirs. */
  bom_live (c, a) {
    const b = c.the('bom', a.id, ['draft', 'old'])
    const S = c.S
    const lines = S.bomLines(b.id)
    if (lines.length === 0) refuse('empty', 'add at least one component')
    const bad = lines.find((l) => !(l.quantity > 0))
    if (bad !== undefined) refuse('no_quantity', 'a component has no quantity: ' + bad.title, { line: bad.id })
    if (loops(S, b.variant, lines)) refuse('loop', 'this bill of materials ends up inside itself')
    for (const x of S.T('bom')) if (x.variant === b.variant && x.status === 'live') c.put('bom', x.id, { status: 'old' })
    c.put('bom', b.id, { status: 'live' })
    return { object: 'bom', id: b.id }
  },
  /** Work orders: `{ items: [{ variant, quantity, due?, source? }], confirm? }`. */
  make (c, a) {
    const items = list(a.items).filter((x) => positive(x.quantity))
    if (items.length === 0) refuse('empty', 'say what to make')
    const made = items.map((x) => {
      const id = c.row('production', { title: '', variant: x.variant, quantity: x.quantity, due: x.due ?? null, source: text(x.source), start: c.today })
      if (a.confirm === true) c.put('production', id, { status: 'ready' })
      return id
    })
    return { object: 'production', id: made[0], made }
  },
  /** `{ id, status }`: ready (its parts are kept for it), draft, doing, done, cancelled. */
  work_state (c, a) {
    const o = c.the('production', a.id, ['draft', 'ready', 'doing'], 'finished', 'this work order is finished')
    const S = c.S
    if (!['draft', 'ready', 'doing', 'done', 'cancelled'].includes(a.status)) refuse('invalid', 'status is draft, ready, doing, done or cancelled')
    const made = S.madeOf(o.id)
    if (['draft', 'cancelled'].includes(a.status) && S.runsOf(o.id).length > 0 && made > 0) refuse('declared', 'something was already made: finish it instead', { made })
    if (a.status === 'done') { endWork(c, o.id); return { object: 'production', id: o.id, made } }
    if (a.status === 'doing') {
      const first = S.stepsOf(o.id).find((s) => s.status !== 'done')
      if (first !== undefined && downAt(S, first.center) !== undefined) refuse('center_down', 'this work center is down: ' + S.get('work_center', first.center).title)
    } else for (const s of S.stepsOf(o.id)) if (s.status === 'doing') CLOCK(c, s, 'paused')
    c.put('production', o.id, { status: a.status, ...(a.status === 'doing' ? { start: c.today } : {}) })
    return { object: 'production', id: o.id }
  },
  /**
   * What was made: `{ id, good, scrap?, why?, lot?, expires?, short? }`. Its components leave the main place, the ones thrown away included, the lot that expires first going first; the pieces
   * enter with what they cost. `short: true` accepts that a component is missing in the stock: the movement goes under zero and shows it.
   */
  declare (c, a) {
    const o = c.the('production', a.id, ['draft', 'ready', 'doing'], 'finished', 'this work order is finished')
    const S = c.S
    const [good, scrap] = [a.good ?? 0, a.scrap ?? 0]
    if (!zeroUp(good) || !zeroUp(scrap) || good + scrap <= EPS) refuse('empty', 'say how many were made')
    const bom = S.get('bom', o.bom) ?? refuse('no_bom', 'this work order has no bill of materials')
    const main = S.main()
    // what is thrown away at the start is counted once for the whole order: only what is added is taken
    const before = add(S.standing(o.id), (r) => (r.good ?? 0) + (r.scrap ?? 0))
    const uses = S.bomLines(bom.id).filter((l) => !blank(l.variant)).map((l) => { const q = round(S.needOf(l, bom, before + good + scrap) - (before > 0 ? S.needOf(l, bom, before) : 0)); return { line: l, q } }).filter((u) => u.q > EPS)
    // two lines may take the same component: they share what is there
    const need = new Map()
    for (const u of uses) need.set(u.line.variant, round((need.get(u.line.variant) ?? 0) + u.q))
    const picks = new Map([...need].map(([v, q]) => [v, S.pick(v, q, main)]))
    const missing = [...picks].filter(([, p]) => p.miss > EPS).map(([variant, p]) => ({ variant, title: c.name(variant), miss: p.miss, elsewhere: round(S.usable(variant) - S.usable(variant, main)) }))
    if (missing.length > 0 && a.short !== true) refuse('short', 'a component is missing: ' + missing.map((m) => m.title).join(', '), { missing })
    const points = good > 0 ? c.points(S, o.variant, 'run') : []
    const state = heldBy(c, points)
    const rest = bom.rest > 0 ? plusDays(c.today, Math.ceil(bom.rest)) : null
    const lot = good > 0 ? c.lot(o.variant, a.lot, { ...state, ready: rest, expires: blank(a.expires) ? (bom.keeps > 0 ? plusDays(c.today, bom.keeps) : null) : a.expires, source: o.title }, S.byLot(o.variant) || state.status === 'hold' || rest !== null) : null
    if (lot !== null && state.status === 'hold' && live(c.db, LOT, lot).values.status === 'free') c.put(LOT, lot, state)
    const parts = add([...need], ([v, q]) => q * S.costOf(v))
    const work = add(S.bomSteps(bom.id), (s) => ((before > 0 ? 0 : s.setup ?? 0) + (s.minutes ?? 0) * (good + scrap)) / 60 * (S.get('work_center', s.center)?.rate ?? 0))
    const unit = good > 0 ? round((parts + work) / good, 4) : 0
    const run = c.add('production_run', { title: o.title + ', ' + good, production: o.id, kind: 'make', good, scrap, loss: round((parts + work) / (good + scrap) * scrap, 2), why: scrap > 0 ? text(a.why) : null, lot, date: c.today, unit })
    for (const [variant, p] of picks) {
      for (const x of [...p.out, ...(p.miss > EPS ? [{ lot: null, q: p.miss }] : [])]) {
        c.add('run_use', { title: c.name(variant), run, product: S.variantOf(variant).product, variant, lot: x.lot, quantity: x.q })
        c.move({ variant, quantity: -x.q, kind: 'use', reason: o.title, place: main, lot: x.lot, document: o.title })
      }
    }
    c.move({ variant: o.variant, quantity: good, kind: 'make', reason: o.title, place: main, lot, cost: unit > 0 ? unit : null, document: o.title })
    for (const q of points) c.check(q, o.variant, lot, o.title)
    const made = c.S.madeOf(o.id)
    const finished = made >= o.quantity - EPS
    if (finished) endWork(c, o.id)
    else if (o.status !== 'doing') c.put('production', o.id, { status: 'doing', start: c.today })
    return { object: 'production', id: o.id, run, lot, unit, made, finished, checks: points.length }
  },
  /** Takes the declaration `id` back: another one says so, and the goods go the other way. */
  undo_run (c, a) {
    const r = c.the('production_run', a.id)
    const S = c.S
    if (r.kind === 'undo' || S.undone().has(r.id)) refuse('undone', 'it was already taken back')
    const o = c.the('production', r.production)
    let left = r.good ?? 0
    const main = S.main()
    const cells = S.cellsOf(o.variant, { lot: r.lot ?? null }).filter((x) => x.q > EPS && S.kindOf(x.place) === 'store').sort((x, y) => (y.place === main) - (x.place === main))
    if (add(cells, (x) => x.q) < left - EPS) refuse('left', 'some of these pieces already left: correct the stock instead')
    const run = c.add('production_run', { title: c.say('Taken back: ', 'Annulé : ') + r.title, production: o.id, kind: 'undo', of: r.id, good: r.good, scrap: r.scrap, why: text(a.why), lot: r.lot ?? null, date: c.today, unit: r.unit ?? null })
    for (const x of cells) { const q = round(Math.min(left, x.q)); if (q > 0) c.move({ variant: o.variant, quantity: -q, kind: 'make', reason: o.title, place: x.place, lot: x.lot, document: o.title }); left = round(left - q) }
    for (const u of S.of('run_use', 'run', r.id)) c.move({ variant: u.variant, quantity: u.quantity, kind: 'use', reason: o.title, place: main, lot: u.lot, document: o.title })
    // the checks nobody did yet have nothing to look at any more, unless another declaration went in the same lot
    if (!blank(r.lot) && S.runOf(r.lot).every((x) => x.id === r.id)) for (const q of c.has('quality_check') ? S.of('quality_check', 'lot', r.lot) : []) if (q.status === 'todo') c.drop('quality_check', q.id)
    if (o.status === 'done') c.put('production', o.id, { status: 'doing' })
    return { object: 'production', id: o.id, run }
  },
  /** The clock of a step: `{ id, do: start | pause | end }`. */
  step (c, a) {
    const s = c.the('production_step', a.id)
    const S = c.S
    const o = c.the('production', s.production, ['draft', 'ready', 'doing'], 'finished', 'this work order is finished')
    if (!['start', 'pause', 'end'].includes(a.do)) refuse('invalid', 'do is start, pause or end')
    if (a.do === 'start') {
      if (s.status === 'doing') refuse('running', 'it is already running')
      if (downAt(S, s.center) !== undefined) refuse('center_down', 'this work center is down: ' + S.get('work_center', s.center).title)
      const other = blank(s.center) ? undefined : S.of('production_step', 'center', s.center).find((x) => x.status === 'doing' && x.id !== s.id)
      if (other !== undefined) refuse('center_busy', 'this work center is already busy: ' + (S.get('production', other.production)?.title ?? '') + ', ' + other.title, { step: other.id })
      c.put('production_step', s.id, { status: 'doing', since: new Date().toISOString() })
      if (o.status !== 'doing') c.put('production', o.id, { status: 'doing', start: c.today })
    } else {
      if (a.do === 'pause' && s.status !== 'doing') refuse('not_running', 'it is not running')
      CLOCK(c, s, a.do === 'end' ? 'done' : 'paused')
    }
    return { object: 'production', id: o.id, next: c.S.stepsOf(o.id).find((x) => x.status !== 'done')?.id ?? null }
  },
}

// ── quality ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Takes a quantity out of the refused goods, then out of the lot wherever it is. */
function takeOut (c, i, kind) {
  const S = c.S
  let left = i.quantity ?? 0
  const cells = [...S.cellsOf(i.variant).filter((x) => S.kindOf(x.place) === 'refused'), ...(blank(i.lot) ? [] : S.cellsOf(i.variant, { lot: i.lot }).filter((x) => S.kindOf(x.place) === 'store'))]
  for (const x of cells) { const q = round(Math.min(left, x.q)); if (q > 0) { c.move({ variant: i.variant, quantity: -q, kind, reason: i.title, place: x.place, lot: x.lot, document: i.title }); left = round(left - q) } }
  return round((i.quantity ?? 0) - left)
}
const quality = {
  /** A check asked for by hand: `{ point, lot? }`. */
  check_new (c, a) {
    const q = c.the('quality_point', a.point)
    const lot = blank(a.lot) ? null : c.the(LOT, a.lot)
    return { object: 'quality_check', id: c.row('quality_check', { title: q.title, point: q.id, product: lot?.product ?? q.product ?? null, variant: lot?.variant ?? q.variant ?? null, lot: lot?.id ?? null, date: c.today }) }
  },
  /** `{ id, passed | value, photo? }`. A measure passes when it is inside its limits. */
  check_result (c, a) {
    const k = c.the('quality_check', a.id, ['todo'], 'already_checked', 'this check already has its result: do another one')
    const q = c.the('quality_point', k.point)
    if (q.type === 'measure' && (typeof a.value !== 'number' || !Number.isFinite(a.value))) refuse('no_value', 'write the value you measured')
    if (q.type !== 'measure' && typeof a.passed !== 'boolean') refuse('no_value', 'say whether it passed')
    if (q.type === 'photo' && blank(a.photo) && blank(k.photo)) refuse('no_photo', 'this check needs a photo')
    const ok = q.type === 'measure' ? (blank(q.min) || a.value >= q.min) && (blank(q.max) || a.value <= q.max) : a.passed
    c.put('quality_check', k.id, { status: ok ? 'ok' : 'ko', date: c.today, by_name: text(a.by_name, 80), ...(q.type === 'measure' ? { value: a.value } : {}), ...(blank(a.photo) ? {} : { photo: a.photo }) })
    const lot = blank(k.lot) ? null : live(c.db, LOT, k.lot)
    const failed = q.title + ' : ' + c.say('failed', 'raté')
    let issue = null
    let state = lot?.values.status ?? null
    if (ok) {
      // the last result of each compulsory check counts, and a lot somebody blocked for another reason stays blocked
      if (lot !== null && (state === 'hold' || (state === 'blocked' && lot.values.why === failed)) && waitingChecks(c.db, lot.id).length === 0) {
        const last = new Map()
        for (const x of c.S.of('quality_check', 'lot', lot.id).slice().sort((x, y) => x.at - y.at)) if (x.status !== 'todo') last.set(x.point, x)
        if ([...last.values()].every((x) => x.status === 'ok' || x.point === k.point || live(c.db, 'quality_point', x.point)?.values.block !== true)) { state = 'free'; c.put(LOT, lot.id, { status: 'free', why: null }) }
      }
    } else {
      if (lot !== null && q.block === true) { state = 'blocked'; c.put(LOT, lot.id, { status: 'blocked', why: failed }) }
      issue = c.row('quality_issue', { title: failed + (q.type === 'measure' ? ' (' + a.value + ')' : ''), product: k.product ?? null, variant: k.variant ?? null, lot: k.lot ?? null, quantity: lot === null || blank(k.variant) ? null : round(add(c.S.cellsOf(k.variant, { lot: lot.id }), (x) => x.q)), date: c.today })
    }
    return { object: 'quality_check', id: k.id, passed: ok, lot: state, issue }
  },
  check_again (c, a) {
    const k = c.the('quality_check', a.id)
    if (k.status === 'todo') return { object: 'quality_check', id: k.id }
    return { object: 'quality_check', id: c.row('quality_check', { title: k.title, point: k.point, product: k.product ?? null, variant: k.variant ?? null, lot: k.lot ?? null, document: k.document ?? null, date: c.today }) }
  },
  /** What becomes of it: `{ id, decision: keep | fix | scrap | back, cause? }`. */
  issue_decide (c, a) {
    const i = c.the('quality_issue', a.id, ['open', 'doing'], 'finished', 'this one is settled')
    if (!['keep', 'fix', 'scrap', 'back'].includes(a.decision)) refuse('invalid', 'decision is keep, fix, scrap or back')
    let out = 0
    if (a.decision === 'keep' && !blank(i.lot)) c.put(LOT, i.lot, { status: 'free', why: null })
    if (a.decision === 'fix' && !blank(i.lot)) c.put(LOT, i.lot, { status: 'blocked', why: c.say('Being fixed', 'Retouche en cours') })
    if (a.decision === 'scrap' && !blank(i.variant)) out = takeOut(c, i, 'adjust')
    c.put('quality_issue', i.id, { decision: a.decision, status: ['keep', 'scrap'].includes(a.decision) ? 'done' : 'doing', ...(text(a.cause, 2000) === null ? {} : { cause: text(a.cause, 2000) }) })
    return { object: 'quality_issue', id: i.id, out }
  },
  /** The fixing is over, or the goods left for the supplier. */
  issue_done (c, a) {
    const i = c.the('quality_issue', a.id, ['doing'], 'wrong_state', 'decide what becomes of it first')
    const out = i.decision === 'back' && !blank(i.variant) ? takeOut(c, i, 'back') : 0
    if (i.decision === 'fix' && !blank(i.lot)) c.put(LOT, i.lot, { status: 'hold', why: c.say('Fixed, to check again', 'Retouché, à contrôler') })
    c.put('quality_issue', i.id, { status: 'done' })
    return { object: 'quality_issue', id: i.id, out }
  },
}

// ── maintenance ──────────────────────────────────────────────────────────────────────────────────────────────

const maintenance = {
  /** `{ equipment, title }`: it is down until somebody says it runs again. What runs on its work center is paused. */
  breakdown (c, a) {
    const e = c.the('equipment', a.equipment)
    const S = c.S
    if (downJob(S, e.id) !== undefined) refuse('already_down', 'it is already down')
    const id = c.row('care_job', { title: text(a.title) ?? c.say('Breakdown', 'Panne'), equipment: e.id, kind: 'down', date: c.today })
    c.put('care_job', id, { status: 'doing', stopped: new Date().toISOString() })
    const paused = blank(e.center) ? [] : S.of('production_step', 'center', e.center).filter((s) => s.status === 'doing')
    for (const s of paused) CLOCK(c, s, 'paused')
    return { object: 'care_job', id, paused: paused.map((s) => s.id) }
  },
  /** `{ id, cost?, notes? }`: it runs again. */
  repaired (c, a) {
    const j = c.the('care_job', a.id, ['todo', 'doing'], 'finished', 'this one is finished')
    if (j.kind !== 'down') refuse('wrong_state', 'this is a planned care')
    c.put('care_job', j.id, { status: 'done', back: new Date().toISOString(), by_name: text(a.by_name, 80), ...(zeroUp(a.cost) && !blank(a.cost) ? { cost: a.cost } : {}), ...(text(a.notes, 2000) === null ? {} : { notes: text(a.notes, 2000) }) })
    return { object: 'care_job', id: j.id }
  },
  /** A planned care is done: `{ plan | id, cost?, notes? }`. Its next date counts from today. */
  care_done (c, a) {
    const S = c.S
    const job = blank(a.id) ? null : c.the('care_job', a.id, ['todo', 'doing'], 'finished', 'this one is finished')
    if (job !== null && job.kind === 'down') refuse('wrong_state', 'this is a breakdown')
    const plan = blank(job?.plan ?? a.plan) ? null : c.the('care_plan', job?.plan ?? a.plan)
    if (job === null && plan === null) refuse('missing', 'say which care was done')
    const id = job?.id ?? c.row('care_job', { title: plan.title, equipment: plan.equipment, kind: 'care', plan: plan.id, date: c.today })
    c.put('care_job', id, { status: 'done', date: c.today, by_name: text(a.by_name, 80), ...(zeroUp(a.cost) && !blank(a.cost) ? { cost: a.cost } : {}), ...(text(a.notes, 2000) === null ? {} : { notes: text(a.notes, 2000) }) })
    if (plan === null) return { object: 'care_job', id }
    const e = S.get('equipment', plan.equipment)
    c.put('care_plan', plan.id, { last: c.today, ...(plan.unit === 'hours' && e !== undefined ? { last_hours: hoursRun(S, e) } : {}) })
    return { object: 'care_job', id, next: careLeft(c.S, c.S.get('care_plan', plan.id)).next }
  },
}

// ── the till ─────────────────────────────────────────────────────────────────────────────────────────────────

const sha = (t) => createHash('sha256').update(t).digest('hex')
const START = 'kybernos'
const plainV = (v) => (v === undefined || v === '' ? null : v)
const pickKeys = (keys, v) => keys.map((k) => plainV(v[k]))
const SALE_KEYS = ['number', 'kind', 'session', 'date', 'time', 'by_name', 'value', 'vat', 'pay', 'contact', 'origin', 'cut']
const LINE_KEYS = ['title', 'variant', 'product', 'lot', 'quantity', 'price', 'cut', 'vat', 'total', 'of']
const PAY_KEYS = ['method', 'amount', 'given', 'ref']
const DAY_KEYS = ['title', 'warehouse', 'date', 'by_name', 'fund', 'value', 'expected', 'counted', 'gap', 'why', 'forever']
/** The mark of a ticket: the one before it, then all that it says. Changing a ticket, or taking one away, breaks every mark after it. */
const sorted = (l) => l.map((x) => JSON.stringify(x)).sort()
export const ticketMark = (before, sale, lines, payments) => sha(JSON.stringify([before, pickKeys(SALE_KEYS, sale), sorted(lines.map((l) => pickKeys(LINE_KEYS, l))), sorted(payments.map((p) => pickKeys(PAY_KEYS, p)))]))
export const dayMark = (before, day, last) => sha(JSON.stringify([before, pickKeys(DAY_KEYS, day), last]))
const inTurn = (l) => l.slice().sort((a, b) => a.number - b.number)
/** Reads the whole chain again: `{ ok, tickets, days, broken: [{ object, id, title }] }`. */
export function checkTill (db) {
  const S = readSupply(db)
  const broken = []
  let mark = START
  let number = 0
  const sales = inTurn(S.T('till_sale'))
  for (const s of sales) {
    if (s.number !== ++number || s.mark !== ticketMark(mark, s, S.of('till_line', 'sale', s.id), S.of('till_payment', 'sale', s.id))) broken.push({ object: 'till_sale', id: s.id, title: s.title })
    mark = s.mark
    number = s.number
  }
  let day = START
  const closed = S.T('till_session').filter((x) => x.status === 'closed').sort((a, b) => a.at - b.at)
  for (const d of closed) {
    if (d.mark !== dayMark(day, d, inTurn(S.of('till_sale', 'session', d.id)).at(-1)?.mark ?? null)) broken.push({ object: 'till_session', id: d.id, title: d.title })
    day = d.mark
  }
  return { ok: broken.length === 0, tickets: sales.length, days: closed.length, broken }
}
/** The days, the tickets, their lines and their payments, in turn, with the marks and how to work them out again: what a control asks for, readable without Kybernos. */
export function tillArchive (db) {
  const S = readSupply(db)
  const own = ({ at, ...x }) => x
  return {
    made: new Date().toISOString(), start: START, marks: { how: 'SHA-256 of JSON [mark before, sale, lines sorted, payments sorted] for a ticket, and of [mark before, day, mark of its last ticket] for a day', sale: SALE_KEYS, line: LINE_KEYS, payment: PAY_KEYS, day: DAY_KEYS },
    days: S.T('till_session').slice().sort((a, b) => a.at - b.at).map((d) => ({ ...own(d), totals: dayTotals(S, d, placesOf(db)), cash: S.of('till_cash', 'session', d.id).map(own) })),
    tickets: inTurn(S.T('till_sale')).map((s) => ({ ...own(s), lines: S.of('till_line', 'sale', s.id).map(own), payments: S.of('till_payment', 'sale', s.id).map(own) })),
  }
}
const placesOf = (db) => { const f = findObject(db.objects(), 'till_sale')?.fields.find((x) => x.key === 'value'); return f?.precision ?? 2 }
const clockNow = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') }
function writeTicket (c, day, head, lines, payments) {
  const before = c.S.T('till_sale').reduce((x, y) => (x === null || y.number > x.number ? y : x), null)
  const number = (before?.number ?? 0) + 1
  const title = 'T1-' + number
  const methods = [...new Set(payments.map((p) => p.method))]
  const sale = { title, number, session: day.id, date: c.today, time: clockNow(), pay: methods.length > 1 ? 'split' : methods[0] ?? 'other', ...head }
  const clean = lines.map(({ goods, ...l }) => ({ ...l, of: l.of ?? null }))
  sale.mark = ticketMark(before?.mark ?? START, sale, clean, payments)
  const id = c.add('till_sale', sale)
  for (const l of clean) c.add('till_line', { ...l, sale: id })
  for (const p of payments) c.add('till_payment', { ...p, title, sale: id })
  return { id, title, number }
}
/** The payments of a ticket, checked against its total: `{ payments, back }`, `back` the change to give. */
function paid (places, value, said) {
  const payments = list(said).map((p) => ({ method: ['cash', 'card', 'other'].includes(p.method) ? p.method : refuse('invalid', 'a payment is in cash, by card or other'), amount: round(p.amount, places), given: p.method === 'cash' && !blank(p.given) ? round(p.given, places) : null, ref: text(p.ref) })).filter((p) => p.amount !== 0)
  if (payments.some((p) => !(p.amount > 0))) refuse('invalid', 'a payment is more than zero')
  if (Math.abs(add(payments, (p) => p.amount) - value) > 1e-6) refuse('not_paid', 'the payments do not make the total', { value, paid: round(add(payments, (p) => p.amount), places) })
  if (payments.some((p) => p.given !== null && p.given < p.amount - 1e-6)) refuse('not_enough', 'less was given than what is due')
  return { payments, back: round(add(payments, (p) => (p.given === null ? 0 : p.given - p.amount)), places) }
}
const pos = {
  till_open (c, a) {
    const S = c.S
    if (openDay(S) !== undefined) refuse('already_open', 'the till is already open')
    if (!zeroUp(a.fund)) refuse('invalid', 'the cash in the drawer is zero or more')
    const warehouse = c.place(a.warehouse, S)
    return { object: 'till_session', id: c.add('till_session', { title: S.get(PLACE, warehouse).title + ', ' + c.today, status: 'open', warehouse, date: c.today, by_name: text(a.by_name, 80), fund: a.fund ?? 0 }) }
  },
  /** `{ items, cut?, contact?, payments: [{ method, amount, given?, ref? }], total? }`. `total` is what the customer was shown: another one means that a price changed since. */
  till_sell (c, a) {
    const S = c.S
    const day = openDay(S) ?? refuse('till_closed', 'open the till first')
    const basket = must(ringUp(S, must(readProducts({ db: c.db, today: c.today })).products, a.items, { cut: a.cut ?? 0, warehouse: day.warehouse, places: placesOf(c.db) }))
    if (!blank(a.total) && Math.abs(a.total - basket.value) > 1e-6) refuse('price_changed', 'a price changed since: look at the total again', { value: basket.value })
    const { payments, back } = paid(placesOf(c.db), basket.value, a.payments)
    const t = writeTicket(c, day, { kind: 'sale', by_name: text(a.by_name, 80), value: basket.value, vat: basket.vat, contact: blank(a.contact) ? null : c.the('contact', a.contact).id, origin: null, cut: basket.cut }, basket.lines, payments)
    for (const l of basket.lines) if (l.goods) c.move({ variant: l.variant, quantity: -l.quantity, kind: 'sale', reason: t.title, place: day.warehouse, lot: l.lot, document: t.title })
    return { object: 'till_sale', id: t.id, title: t.title, value: basket.value, back }
  },
  /** `{ id, lines: [{ line, quantity }], method, stock? }`: a ticket of its own. `stock: false` puts what comes back with the refused goods. */
  till_refund (c, a) {
    const S = c.S
    const day = openDay(S) ?? refuse('till_closed', 'open the till first')
    const from = c.the('till_sale', a.id)
    if (from.kind === 'refund') refuse('wrong_state', 'this ticket is a refund')
    const places = placesOf(c.db)
    const lines = list(a.lines).filter((x) => positive(x.quantity)).map((x) => {
      const l = S.get('till_line', x.line)
      if (l === undefined || l.sale !== from.id) return refuse('missing', 'this line is not one of this ticket')
      const done = S.of('till_line', 'of', l.id)
      const left = round(l.quantity + add(done, (y) => y.quantity))
      if (x.quantity > left + EPS) refuse('too_many', 'more than what is left to refund: ' + l.title, { max: left })
      const rest = round(l.total + add(done, (y) => y.total), places)
      const total = x.quantity >= left - EPS ? rest : Math.min(rest, round(l.total * x.quantity / l.quantity, places))
      return { title: l.title, product: l.product, variant: l.variant ?? null, lot: l.lot ?? null, quantity: -x.quantity, price: l.price, cut: l.cut ?? 0, vat: l.vat ?? 0, total: -total, of: l.id }
    })
    if (lines.length === 0) refuse('empty', 'say what comes back')
    if (new Set(lines.map((l) => l.of)).size < lines.length) refuse('invalid', 'the same line is there twice')
    const value = round(add(lines, (l) => l.total), places)
    const vat = round(add(byRate(lines, places), (r) => r.vat), places)
    const method = ['cash', 'card', 'other'].includes(a.method) ? a.method : from.pay === 'split' ? 'cash' : from.pay
    if (method === 'cash' && -value > cashOf(S, day) + 1e-6) refuse('no_cash', 'there is not enough cash in the drawer')
    const t = writeTicket(c, day, { kind: 'refund', by_name: text(a.by_name, 80), value, vat, contact: from.contact ?? null, origin: from.id, cut: 0 }, lines, value === 0 ? [] : [{ method, amount: value, given: null, ref: text(a.ref) }])
    const place = a.stock === false ? c.refused(c.S) : day.warehouse
    for (const l of lines) if (S.isGoods(S.get('product', l.product))) c.move({ variant: l.variant, quantity: -l.quantity, kind: 'sale', reason: t.title, place, lot: l.lot, document: t.title })
    return { object: 'till_sale', id: t.id, title: t.title, value }
  },
  /** Cash put in (`amount` over zero) or taken out: `{ amount, title }`. */
  till_cash (c, a) {
    const day = openDay(c.S) ?? refuse('till_closed', 'open the till first')
    if (typeof a.amount !== 'number' || !Number.isFinite(a.amount) || a.amount === 0) refuse('invalid', 'say how much')
    if (text(a.title) === null) refuse('no_reason', 'say why')
    if (cashOf(c.S, day) + a.amount < -1e-6) refuse('no_cash', 'there is not enough cash in the drawer')
    return { object: 'till_session', id: day.id, line: c.add('till_cash', { title: text(a.title), session: day.id, amount: round(a.amount, placesOf(c.db)), by_name: text(a.by_name, 80) }) }
  },
  /** `{ counted, why? }`: the day is closed for good. The expected amount is not told before the count. */
  till_close (c, a) {
    const S = c.S
    const day = openDay(S) ?? refuse('till_closed', 'the till is already closed')
    if (blank(a.counted) || !zeroUp(a.counted)) refuse('not_counted', 'count the drawer first')
    const places = placesOf(c.db)
    const expected = round(cashOf(S, day), places)
    const gap = round(a.counted - expected, places)
    if (gap !== 0 && text(a.why) === null) refuse('gap', 'the drawer does not have what was expected: say why', { expected, gap })
    const value = round(add(S.of('till_sale', 'session', day.id), (s) => s.value), places)
    const before = S.T('till_session').filter((x) => x.status === 'closed').sort((x, y) => x.at - y.at).at(-1)
    const end = { value, expected, counted: round(a.counted, places), gap, why: gap === 0 ? null : text(a.why), forever: round((before?.forever ?? 0) + value, places) }
    const mark = dayMark(before?.mark ?? START, { ...day, ...end }, inTurn(S.of('till_sale', 'session', day.id)).at(-1)?.mark ?? null)
    c.put('till_session', day.id, { ...end, status: 'closed', mark })
    return { object: 'till_session', id: day.id, expected, gap, totals: dayTotals(S, day, places) }
  },
}

/** Each gesture: its module, the table whose right it asks and which one (`create` or `update`), and what it does. */
const of = (module, rights, doors) => Object.entries(doors).map(([op, run]) => [op, { module, object: rights[op]?.[0] ?? rights.all[0], right: rights[op]?.[1] ?? rights.all[1], run }])
export const ACTS = Object.freeze(Object.fromEntries([
  ...of('purchases', { all: ['purchase_order', 'update'], order_receive: ['receipt', 'create'], order_return: ['receipt', 'create'], buy: ['purchase_order', 'create'] }, purchases),
  ...of('inventory', { all: ['stock_transfer', 'update'], transfer_new: ['stock_transfer', 'create'], count_new: ['stock_count', 'create'], count_apply: ['stock_count', 'update'] }, inventory),
  ...of('supply', { all: ['stock_lot', 'update'] }, supply),
  ...of('manufacturing', { all: ['production', 'update'], bom_version: ['bom', 'create'], bom_live: ['bom', 'update'], make: ['production', 'create'], declare: ['production_run', 'create'], undo_run: ['production_run', 'create'], step: ['production_step', 'update'] }, manufacturing),
  ...of('quality', { all: ['quality_check', 'update'], check_new: ['quality_check', 'create'], check_again: ['quality_check', 'create'], issue_decide: ['quality_issue', 'update'], issue_done: ['quality_issue', 'update'] }, quality),
  ...of('maintenance', { all: ['care_job', 'update'], breakdown: ['care_job', 'create'] }, maintenance),
  ...of('pos', { all: ['till_session', 'update'], till_open: ['till_session', 'create'], till_sell: ['till_sale', 'create'], till_refund: ['till_sale', 'create'], till_cash: ['till_cash', 'create'] }, pos),
]))
export const isAct = (op) => typeof op === 'string' && Object.hasOwn(ACTS, op)

export function act (db, about, by, sign) {
  const op = about?.op
  if (!isAct(op)) return no('invalid', 'no such gesture')
  const { object, run } = ACTS[op]
  // the lots are chosen on what is in stock: somebody who cannot see all of it would take what is not there
  if (db.limited === true && HOLDER[object] !== 'maintenance' && [MOVE, LOT, PLACE].some((k) => !db.rights(k).see.every((n) => n > 0))) return no('forbidden', 'your rights do not let you see the stock')
  if (!watched(db, object)) return no('no_module', 'the ' + HOLDER[object] + ' module is not on in this app')
  const done = db.together(() => {
    try { return { ok: true, op, ...run(context(db, by, sign), { ...about, by_name: about.by_name ?? sign?.person?.name }) } } catch (e) { if (e instanceof Refused) return e.answer; throw e }
  })
  return done
}
