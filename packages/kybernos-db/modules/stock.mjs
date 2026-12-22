// The stock of the products, as movements. A quantity is never typed: it is counted (« there are 12 ») or adjusted (« 2 broken »), and each gesture adds one line to `stock_move`, a log
// (store/catalog.mjs) whose lines are never changed. The stock of a variant and of its product are totals of those lines (store/totals.mjs), so they are always their sum.
//
// A product always has a variant, even when the person sees none: its « Standard » one carries the movements. What a variant leaves blank (price, VAT, cost, reorder level,
// reference) it takes from its product, so a product with one variant is edited as if there were no variants.
//
// Every call takes the open database; `by` and `sign` are who does it (core/sign.mjs). Refusals have the store's shape. Nothing here knows of modules being installed (products.mjs).

import { normalizeValue } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'

export const PRODUCT = 'product'
export const VARIANT = 'product_variant'
export const MOVE = 'stock_move'
export const PROMO = 'product_promo'
export const DEFAULT_VARIANT = 'Standard'
export const REASON_MAX = 500

const no = (code, message, extra) => ({ ok: false, code, message, ...extra })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v) => v === undefined || v === null
const round6 = (n) => { const r = Math.round(n * 1e6) / 1e6; return r === 0 ? 0 : r }
const fieldOf = (obj, key) => obj.fields.find((f) => f.key === key)

/** The tables of the stock when this database keeps it as movements, else null. A published app's writes go to its web copy, which does this itself. */
export function stockTables (db) {
  if (db.published === true) return null
  const objects = db.objects()
  const [product, variant, move] = [PRODUCT, VARIANT, MOVE].map((k) => findObject(objects, k))
  if (product === undefined || variant === undefined || move === undefined) return null
  return fieldOf(product, 'stock')?.total?.of === VARIANT && fieldOf(variant, 'stock')?.total?.of === MOVE ? { product, variant, move } : null
}

const kindLabel = (t, kind) => fieldOf(t.move, 'kind').options.find((o) => o.key === kind).label
const variantsOf = (db, product) => db.backlinks(PRODUCT, product, { limit: 200 }).find((g) => g.object === VARIANT && g.field === 'product').ids

/** The variant a gesture is about: the one named, or the only one of the product (made if the product has none yet). */
function target (db, { product, variant }, by, sign) {
  if (!blank(variant)) {
    const rec = db.get(VARIANT, variant)
    return rec === null || rec.deleted !== null ? no('missing', 'no such variant') : { ok: true, id: rec.id }
  }
  const rec = blank(product) ? null : db.get(PRODUCT, product)
  if (rec === null || rec.deleted !== null) return no('missing', 'no such product')
  const ids = variantsOf(db, rec.id)
  if (ids.length > 1) return no('which_variant', 'this product has several variants: say which one', { variants: ids.map((id) => ({ id, title: db.get(VARIANT, id).values.title })) })
  if (ids.length === 1) return { ok: true, id: ids[0] }
  const made = db.create(VARIANT, { title: DEFAULT_VARIANT, product: rec.id }, by, sign)
  return made.ok ? { ok: true, id: made.record.id } : made
}

const quantityOf = (v) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9 ? round6(v) : null)

/** What a movement is about. The product is written beside the variant so a line reads on its own; the totals only follow the variant. */
const aboutVariant = (db, id) => ({ variant: id, product: db.get(VARIANT, id).values.product })

function move (db, about, by, sign, line) {
  const t = stockTables(db)
  if (t === null) return no('no_stock', 'the Products module is not on in this app')
  return db.together(() => {
    const v = target(db, about, by, sign)
    if (!v.ok) return v
    const before = db.get(VARIANT, v.id).values.stock
    const said = line(t, before ?? 0)
    if (said.ok === false) return said
    const r = db.create(MOVE, { ...said, ...aboutVariant(db, v.id), ...(blank(about.document) ? {} : { document: about.document }) }, by, sign)
    return r.ok ? { ok: true, move: r.record, variant: v.id, before, after: db.get(VARIANT, v.id).values.stock } : r
  })
}

const reasonOf = (reason) => (typeof reason === 'string' ? reason.trim().slice(0, REASON_MAX) : '')

/** « There are `quantity` »: the line holds the difference with what was thought, zero included (a count that agrees is worth knowing). `about` is `{ product | variant, document? }`. */
export function countStock (db, { quantity, reason, ...about }, by, sign) {
  const counted = quantityOf(quantity)
  if (counted === null || counted < 0) return no('invalid', 'a counted quantity is a number, zero or more')
  return move(db, about, by, sign, (t, now) => ({ reason: reasonOf(reason) || kindLabel(t, 'count'), kind: 'count', quantity: round6(counted - now), counted }))
}

/** « `quantity` more, or fewer », and why: without a reason there is no line. */
export function adjustStock (db, { quantity, reason, ...about }, by, sign) {
  const delta = quantityOf(quantity)
  if (delta === null || delta === 0) return no('invalid', 'an adjustment is a number of units to add, or to take off with a minus sign')
  const why = reasonOf(reason)
  if (why === '') return no('reason', 'say why the stock is adjusted (broken, lost, given…)')
  return move(db, about, by, sign, () => ({ reason: why, kind: 'adjust', quantity: delta }))
}

/** Splits off the stock of the values of a new or changed row, or refuses it. */
function parted (obj, values) {
  const { stock, ...rest } = values
  const r = normalizeValue(fieldOf(obj, 'stock'), stock)
  if (!r.ok) return no('invalid', 'stock: ' + r.message, { errors: [{ path: 'stock', code: r.code, message: r.message }] })
  return { ok: true, rest, stock: r.value }
}

/**
 * `db.create` for whoever lets a person, an agent or a file make rows of any table. A product gets its variant with it, and the stock given with a new product or variant becomes its
 * first movement. A product an agent makes is a draft: putting it on sale is another decision.
 */
export function createRow (db, object, values, by, sign) {
  const t = (object === PRODUCT || object === VARIANT) && plain(values) ? stockTables(db) : null
  if (t === null) return db.create(object, values, by, sign)
  const obj = object === PRODUCT ? t.product : t.variant
  const p = parted(obj, values)
  if (!p.ok) return p
  const draft = by === 'agent' && object === PRODUCT && fieldOf(obj, 'status')?.options?.some((o) => o.key === 'draft') === true
  return db.together(() => {
    const r = db.create(object, draft ? { ...p.rest, status: 'draft' } : p.rest, by, sign)
    if (!r.ok) return r
    const v = object === VARIANT ? { ok: true, id: r.record.id } : target(db, { product: r.record.id }, by, sign)
    if (!v.ok) return v
    if (p.stock !== null) {
      const m = db.create(MOVE, { reason: kindLabel(t, 'opening'), kind: 'opening', quantity: p.stock, ...aboutVariant(db, v.id) }, by, sign)
      if (!m.ok) return m
    }
    return { ...r, record: db.get(object, r.record.id) }
  })
}

/** `db.update` for a file of rows: a stock that differs is a count, whose reason is `reason` (« Import … »). An empty cell says nothing about the stock. */
export function updateRow (db, object, id, changes, by, sign, reason) {
  const t = (object === PRODUCT || object === VARIANT) && plain(changes) && 'stock' in changes ? stockTables(db) : null
  if (t === null) return db.update(object, id, changes, by, sign)
  const p = parted(object === PRODUCT ? t.product : t.variant, changes)
  if (!p.ok) return p
  return db.together(() => {
    const r = db.update(object, id, p.rest, by, sign)
    if (!r.ok || p.stock === null) return r
    const c = countStock(db, { [object === PRODUCT ? 'product' : 'variant']: id, quantity: p.stock, reason }, by, sign)
    return c.ok ? { ...r, record: db.get(object, id), applied: true } : c
  })
}

// ── what is read, worked out and never stored ────────────────────────────────────────────────────────────────

/** `out` (nothing left), `low` (at the reorder level or under), `ok`, or `none` when the stock is not followed. */
export const stockState = (stock, level) => (blank(stock) ? 'none' : stock <= 0 ? 'out' : !blank(level) && stock <= level ? 'low' : 'ok')

/** The promotional price that runs on `today` (the lowest when several do), or null. Both ends are included; a missing end is open. */
export function promoOn (promos, today) {
  const on = promos.filter((p) => !blank(p.price) && (blank(p.starts) || p.starts <= today) && (blank(p.ends) || p.ends >= today))
  return on.length === 0 ? null : on.reduce((a, b) => (b.price < a.price ? b : a))
}

/** What is left of a price once the VAT it includes and the cost are taken off: `{ amount, percent }`, or null when the price or the cost is not known. */
export function marginOf (price, vat, cost) {
  if (blank(price) || blank(cost)) return null
  const net = price / (1 + (vat ?? 0) / 100)
  return { amount: Math.round((net - cost) * 100) / 100, percent: net > 0 ? Math.round((net - cost) / net * 1000) / 10 : null }
}

const SEE_ALL = Object.freeze({ object: () => true, field: () => true })
const TAKEN = Object.freeze(['sku', 'price', 'vat', 'cost', 'reorder_at'])

/**
 * The products with their variants and what is worked out from them, as a screen or a till needs them: `{ ok, products: [{ id, title, status, stock, state, variants: [{ id, title, sku,
 * barcode, price, regular, promo, cost, margin, stock, state }] }] }`. `may` hides what a member may not read; the margin goes with the cost.
 */
export function readProducts ({ db, today, may = SEE_ALL }) {
  const objects = db.objects()
  const t = Object.fromEntries([PRODUCT, VARIANT, PROMO].map((k) => [k, findObject(objects, k)]))
  if (t[PRODUCT] === undefined || t[VARIANT] === undefined) return no('no_stock', 'the Products module is not on in this app')
  const seen = (key) => {
    const obj = t[key]
    if (obj === undefined || !may.object(obj)) return []
    const keys = obj.fields.filter((f) => f.protection === 'normal' && may.field(obj, f)).map((f) => f.key)
    return db.list(key).map((r) => ({ id: r.id, ...Object.fromEntries(keys.map((k) => [k, r.values[k]])) }))
  }
  const group = (rows) => { const m = new Map(); for (const r of rows) if (!blank(r.product)) m.set(r.product, [...(m.get(r.product) || []), r]); return m }
  const variants = group(seen(VARIANT))
  const promos = group(seen(PROMO))
  const products = seen(PRODUCT).map((p) => {
    const list = (variants.get(p.id) || []).map((v) => {
      const own = Object.fromEntries(TAKEN.map((k) => [k, blank(v[k]) ? p[k] ?? null : v[k]]))
      const promo = promoOn((promos.get(p.id) || []).filter((x) => blank(x.variant) || x.variant === v.id), today)
      const price = promo !== null && (blank(own.price) || promo.price < own.price) ? promo.price : own.price
      return {
        id: v.id, title: v.title, sku: own.sku, barcode: v.barcode ?? null, price, regular: own.price, promo: price === own.price ? null : { id: promo.id, title: promo.title, ends: promo.ends ?? null },
        cost: own.cost, margin: marginOf(price, own.vat, own.cost), stock: v.stock ?? null, reorder_at: own.reorder_at, state: stockState(v.stock, own.reorder_at),
      }
    })
    const states = list.map((v) => v.state)
    const state = stockState(p.stock, null) === 'ok' && states.some((s) => s === 'low' || s === 'out') ? 'low' : stockState(p.stock, null)
    return { ...p, stock: p.stock ?? null, state, variants: list }
  })
  return { ok: true, products }
}
