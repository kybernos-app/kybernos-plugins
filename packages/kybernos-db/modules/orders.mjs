// The orders and their lines (modules/sales.json). Three things follow the lines, so that nobody has to remember them:
//
//   the total of an order is the sum of its lines and its delivery. An order without a line keeps the total somebody typed: the shop theme and older bases have such orders;
//   the stock goes down when the order leaves (« Shipped » or « Delivered »), as `sale` movements that name it. Sent back to « Packed », cancelled or deleted, the goods come back;
//   a line takes the name and the price of its product at the time it is added, and keeps them when the product changes later.
//
// The movements of an order are compared with its lines after each change, and only the difference is written: saying twice that an order left takes nothing twice. Only goods whose stock was
// counted at least once move; the choices of a combo are not known, so a combo moves nothing.
//
// These are the ways in for whoever writes rows of any table: the same calls as supply.mjs (and stock.mjs under it), with the orders kept right in the same transaction.

import { findObject } from '../store/catalog.mjs'
import * as stock from './supply.mjs'

export const ORDER = 'orders'
export const LINE = 'order_line'
export const SALE = 'sale'
/** The stages where the goods have left. */
const GONE = Object.freeze(['shipped', 'delivered'])

const no = (code, message, extra) => ({ ok: false, code, message, ...extra })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v) => v === undefined || v === null || v === ''
const round = (n, places = 6) => { const k = 10 ** places; const r = Math.round(n * k) / k; return r === 0 ? 0 : r }
const live = (r) => r !== null && r.deleted === null
/** `undoes` names one change: only the row it is about carries it. */
const following = (sign) => { if (!plain(sign)) return sign; const { undoes, ...rest } = sign; return rest }

/** The tables of the orders when this base has order lines, else null. */
export function orderTables (db) {
  if (db.published === true) return null
  const objects = db.objects()
  const [order, line] = [ORDER, LINE].map((k) => findObject(objects, k))
  return order === undefined || line === undefined || !line.fields.some((f) => f.key === 'order') ? null : { order, line }
}
const watched = (db, object) => ((object === ORDER || object === LINE) ? orderTables(db) : null)

function pointing (db, order, object) {
  const at = db.backlinks(ORDER, order, { limit: 200 }).find((g) => g.object === object && g.field === 'order')
  if (at === undefined) return []
  return at.count > at.ids.length ? db.list(object).filter((r) => r.values.order === order) : at.ids.map((id) => db.get(object, id))
}
export const linesOf = (db, order) => pointing(db, order, LINE)
export const linesTotal = (lines, places = 2) => round(lines.reduce((n, l) => n + (l.values.quantity ?? 1) * (l.values.price ?? 0), 0), places)

/** What a unit of a product is sold at today: its variant's price, else its own, or the promotion that runs. */
function priceOf (db, product, variant, today) {
  const own = variant?.values.price ?? product.values.price ?? null
  const promos = findObject(db.objects(), stock.PROMO) === undefined ? [] : db.list(stock.PROMO).map((r) => r.values)
    .filter((p) => (p.product === product.id && blank(p.variant)) || (variant !== null && p.variant === variant.id))
  const promo = stock.promoOn(promos, today)
  return promo !== null && (own === null || promo.price < own) ? promo.price : own
}

/** The values of a new line, or of one whose product changes: what is left blank comes from the product. */
function lineOf (db, values) {
  const order = blank(values.order) ? null : db.get(ORDER, values.order)
  if (!live(order)) return no('invalid', 'a line belongs to an order', { errors: [{ path: 'order', code: 'required', message: 'a line belongs to an order' }] })
  if (typeof values.quantity === 'number' && values.quantity <= 0) return no('invalid', 'the quantity of a line is more than zero')
  const variant = blank(values.variant) ? null : db.get(stock.VARIANT, values.variant)
  const id = values.product ?? variant?.values.product
  const product = blank(id) ? null : db.get(stock.PRODUCT, id)
  if (variant !== null && product !== null && variant.values.product !== product.id) return no('invalid', 'the variant is not one of this product')
  if (product === null) return { ok: true, values: { ...values, quantity: values.quantity ?? 1 } }
  const named = variant !== null && variant.values.title !== stock.DEFAULT_VARIANT ? ', ' + variant.values.title : ''
  return {
    ok: true,
    values: {
      ...values, product: product.id, quantity: values.quantity ?? 1, title: blank(values.title) ? product.values.title + named : values.title,
      price: values.price ?? priceOf(db, product, variant, new Date().toISOString().slice(0, 10)),
    },
  }
}

/** What the lines of an order that left take from each variant: `Map(variant id → units)`, or a refusal when it cannot be told which variant leaves. */
function leaving (db, order, lines) {
  const out = new Map()
  if (!live(order) || !GONE.includes(order.values.stage)) return { ok: true, out }
  for (const l of lines) {
    const product = blank(l.values.product) ? null : db.get(stock.PRODUCT, l.values.product)
    if (!live(product) || stock.typeOf(product.values) !== 'goods') continue
    let variant = l.values.variant
    if (blank(variant)) {
      const ids = db.backlinks(stock.PRODUCT, product.id, { limit: 200 }).find((g) => g.object === stock.VARIANT && g.field === 'product')?.ids ?? []
      if (ids.length > 1) return no('which_variant', '"' + l.values.title + '" has several variants: say on the line which one is sold')
      if (ids.length === 0) continue
      variant = ids[0]
    }
    if (blank(db.get(stock.VARIANT, variant)?.values.stock)) continue
    out.set(variant, round((out.get(variant) ?? 0) + (l.values.quantity ?? 1)))
  }
  return { ok: true, out }
}

/** Writes what differs between the lines of an order and its total, then its movements. `leaves`: it is about to be deleted, and gives back all it took while it can still be named. */
function settle (db, id, by, sign, { emptied = false, leaves = false } = {}) {
  const order = db.get(ORDER, id)
  if (order === null) return { ok: true }
  const lines = linesOf(db, id)
  if (!leaves && live(order) && (lines.length > 0 || emptied)) {
    const field = orderTables(db).order.fields.find((f) => f.key === 'value')
    const value = round(linesTotal(lines) + (order.values.shipping ?? 0), field?.precision ?? 2)
    if (field !== undefined && value !== order.values.value) { const r = db.update(ORDER, id, { value }, by, sign); if (!r.ok) return r }
  }
  const move = stock.stockTables(db)?.move
  if (move === undefined || !move.fields.some((f) => f.key === 'order')) return { ok: true }
  const due = leaves ? { ok: true, out: new Map() } : leaving(db, order, lines)
  if (!due.ok) return due
  const gone = new Map()
  const moves = pointing(db, id, stock.MOVE)
  for (const m of moves) gone.set(m.values.variant, round((gone.get(m.values.variant) ?? 0) - m.values.quantity))
  for (const variant of new Set([...due.out.keys(), ...gone.keys()])) {
    const quantity = round((gone.get(variant) ?? 0) - (due.out.get(variant) ?? 0))
    if (quantity === 0) continue
    const r = stock.moveForOrder(db, { reason: order.values.title, kind: SALE, quantity, variant, product: db.get(stock.VARIANT, variant).values.product, order: id, document: order.values.title }, moves.filter((m) => m.values.variant === variant), by, sign)
    if (!r.ok) return r
  }
  return { ok: true }
}

/** Runs `go` and keeps the orders it touches right, all or nothing. `ids` are the orders known before; those the row names after are added. */
function kept (db, object, id, by, sign, go) {
  return db.together(() => {
    const before = id === undefined ? null : db.get(object, id)
    const r = go()
    if (!r.ok) return r
    const after = db.get(object, r.record?.id ?? id)
    const orders = object === ORDER ? [after.id] : [...new Set([before, after].map((x) => x?.values.order).filter((x) => !blank(x)))]
    for (const order of orders) { const s = settle(db, order, by, following(sign), { emptied: object === LINE }); if (!s.ok) return s }
    return { ...r, record: db.get(object, after.id) }
  })
}

export function createRow (db, object, values, by, sign) {
  if (watched(db, object) === null || !plain(values)) return stock.createRow(db, object, values, by, sign)
  return kept(db, object, undefined, by, sign, () => {
    if (object === ORDER) return db.create(object, values, by, sign)
    const l = lineOf(db, values)
    return l.ok ? db.create(object, l.values, by, sign) : l
  })
}

/** One change of a row by somebody at a screen, or by an agent: `db.update`, with the orders kept right. */
export function changeRow (db, object, id, changes, by, sign) {
  if (watched(db, object) === null || !plain(changes)) return stock.changeRow(db, object, id, changes, by, sign)
  return kept(db, object, id, by, sign, () => {
    const was = object === LINE ? db.get(LINE, id) : null
    if (was === null) return db.update(object, id, changes, by, sign)
    // another product: what described the first one goes, unless it is said too
    const other = 'product' in changes && changes.product !== was.values.product ? { variant: null, title: null, price: null } : {}
    const l = lineOf(db, { ...was.values, ...other, ...changes })
    if (!l.ok) return l
    return db.update(object, id, Object.fromEntries(Object.keys({ ...other, ...changes }).map((k) => [k, l.values[k]])), by, sign)
  })
}

/** The same for a row of a file, where a stock that differs is a count (stock.mjs). */
export const updateRow = (db, object, id, changes, by, sign, reason) => (watched(db, object) === null ? stock.updateRow(db, object, id, changes, by, sign, reason) : changeRow(db, object, id, changes, by, sign))

const goneWith = (db, order) => db.list(LINE, { deleted: 'all' }).filter((l) => l.values.order === order.id && l.deleted !== null && order.deleted !== null && l.deleted.at >= order.deleted.at)

/** An order takes its lines with it, and what it had taken from the stock comes back. */
export function removeRow (db, object, id, by, sign) {
  if (watched(db, object) === null) return stock.removeRow(db, object, id, by, sign)
  return kept(db, object, id, by, sign, () => {
    const lines = object === ORDER ? linesOf(db, id) : []
    const given = object === ORDER ? settle(db, id, by, following(sign), { leaves: true }) : { ok: true }
    if (!given.ok) return given
    const r = db.remove(object, id, by, sign)
    if (r.ok) for (const l of lines) { const gone = db.remove(LINE, l.id, by, following(sign)); if (!gone.ok) return gone }
    return r
  })
}

export function restoreRow (db, object, id, by, sign) {
  if (watched(db, object) === null) return stock.restoreRow(db, object, id, by, sign)
  return kept(db, object, id, by, sign, () => {
    const order = object === ORDER ? db.get(ORDER, id) : null
    const lines = order === null ? [] : goneWith(db, order)
    const r = db.restore(object, id, by, sign)
    if (r.ok) for (const l of lines) { const back = db.restore(LINE, l.id, by, following(sign)); if (!back.ok) return back }
    return r
  })
}
