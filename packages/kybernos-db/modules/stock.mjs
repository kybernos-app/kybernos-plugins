// The stock of the products, as movements. A quantity is never typed: it is counted (« there are 12 ») or adjusted (« 2 broken »), and each gesture adds one line to `stock_move`, a log
// (store/catalog.mjs) whose lines are never changed. The stock of a variant and of its product are totals of those lines (store/totals.mjs), so they are always their sum.
//
// A product always has a variant, even when the person sees none: its « Standard » one carries the movements. What a variant leaves blank (price, VAT, cost, reorder level,
// reference) it takes from its product, so a product with one variant is edited as if there were no variants.
//
// A product has a type (`product_type`): goods (the default, also when blank), a service, or a combo, sold as one thing and made of choices (`product_combo`: the rows of a combo that share a
// title are what the customer picks from). Only goods have a stock. A combo is out of stock when one of its choices has nothing left to offer.
//
// Every call takes the open database; `by` and `sign` are who does it (core/sign.mjs). Refusals have the store's shape. Nothing here knows of modules being installed (products.mjs).

import { normalizeValue } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'

export const PRODUCT = 'product'
export const VARIANT = 'product_variant'
export const MOVE = 'stock_move'
export const PROMO = 'product_promo'
export const COMBO = 'product_combo'
export const DEFAULT_VARIANT = 'Standard'
export const REASON_MAX = 500
export const TICKET = 'support_ticket' // of the HelpDesk module
export const CHAT_FIELD = 'chat_session' // the chat of a ticket, written by ticket-chat.mjs alone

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

/** What a product is: `goods`, `service` or `combo`. Blank, or a value of the person's own, is goods. */
export const typeOf = (values) => (['service', 'combo'].includes(values?.product_type) ? values.product_type : 'goods')
/** The refusal of a stock for what has none, else null. */
const stockless = (db, product) => {
  const type = blank(product) ? 'goods' : typeOf(db.get(PRODUCT, product)?.values)
  return type === 'goods' ? null : no('no_stock_type', type === 'service' ? 'a service has no stock' : 'a combo has no stock of its own: count the products it is made of')
}

const kindLabel = (t, kind) => fieldOf(t.move, 'kind').options.find((o) => o.key === kind).label
const variantsOf = (db, product) => db.backlinks(PRODUCT, product, { limit: 200 }).find((g) => g.object === VARIANT && g.field === 'product').ids

/** The variant a gesture is about: the one named, or the only one of the product (made if the product has none yet). */
function target (db, { product, variant }, by, sign) {
  if (!blank(variant)) {
    const rec = db.get(VARIANT, variant)
    if (rec === null || rec.deleted !== null) return no('missing', 'no such variant')
    if (!blank(product) && product !== rec.values.product) return wrongProduct()
    if (blank(rec.values.product) || db.get(PRODUCT, rec.values.product)?.deleted !== null) return no('missing', 'no such product')
    return { ok: true, id: rec.id }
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

/** `about.at` (supply.mjs) is the place and the lot it is about, with the quantity there: a count is compared with that, not with the whole stock. */
function move (db, about, by, sign, line) {
  const t = stockTables(db)
  if (t === null) return no('no_stock', 'the Products module is not on in this app')
  return db.together(() => {
    const v = target(db, about, by, sign)
    if (!v.ok) return v
    const none = stockless(db, db.get(VARIANT, v.id).values.product)
    if (none !== null) return none
    const before = db.get(VARIANT, v.id).values.stock
    const { quantity: here, ...at } = about.at ?? {}
    const said = line(t, here ?? before ?? 0)
    if (said.ok === false) return said
    const r = db.create(MOVE, { ...said, ...at, ...aboutVariant(db, v.id), ...(blank(about.document) ? {} : { document: about.document }) }, by, sign)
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

const wrongProduct = () => {
  const message = 'the variant is not one of this product'
  return no('invalid', 'product: ' + message, { errors: [{ path: 'product', code: 'link', message }] })
}

/** Resolve the parent under the same lock as the write. A supplied product must match; an omitted one is derived from the variant. */
function moveRow (db, values, by, sign) {
  return db.together(() => {
    const variant = blank(values.variant) ? null : db.get(VARIANT, values.variant)
    const parent = variant === null ? null : variant.values.product
    const none = stockless(db, values.product) ?? stockless(db, parent)
    if (none !== null) return none
    if (variant === null || variant.deleted !== null || blank(parent) || db.get(PRODUCT, parent)?.deleted !== null) return no('invalid', 'a live variant and product are required')
    if (!blank(values.product) && values.product !== parent) return wrongProduct()
    return db.create(MOVE, { ...values, product: parent }, by, sign)
  })
}

/**
 * `db.create` for whoever lets a person, an agent or a file make rows of any table. A product gets its variant with it, and the stock given with a new product or variant becomes its
 * first movement. A product an agent makes is a draft: putting it on sale is another decision. A table that only shares the name `stock_move` is written like any other.
 */
export function createRow (db, object, values, by, sign) {
  if (object === TICKET && plain(values) && blank(values.number) && db.modules().some((m) => m.id === 'helpdesk' && m.state === 'active' && m.objects.includes(TICKET))) {
    // the next number, a deleted ticket keeping its own: people say it aloud, so it never means two requests
    const last = db.list(TICKET, { deleted: 'all' }).reduce((n, r) => Math.max(n, Number.isInteger(r.values.number) ? r.values.number : 0), 0)
    return db.create(object, { ...values, number: last + 1 }, by, sign)
  }
  if (plain(values) && object === COMBO) {
    const [combo, part] = [values.combo, values.product].map((id) => (blank(id) ? null : db.get(PRODUCT, id)))
    if (combo !== null && typeOf(combo.values) !== 'combo') return no('not_combo', 'this product is not a combo: change its type first')
    if (part !== null && typeOf(part.values) === 'combo') return no('nested_combo', 'a combo is made of goods and services, not of another combo')
  }
  if (plain(values) && object === MOVE && stockTables(db) !== null) return moveRow(db, values, by, sign)
  const t = (object === PRODUCT || object === VARIANT) && plain(values) ? stockTables(db) : null
  if (t === null) return db.create(object, values, by, sign)
  const obj = object === PRODUCT ? t.product : t.variant
  const p = parted(obj, values)
  if (!p.ok) return p
  if (object === VARIANT && p.stock !== null && blank(values.product)) return no('invalid', 'opening stock needs a product')
  const none = p.stock === null ? null : object === VARIANT ? stockless(db, values.product) : typeOf(values) === 'goods' ? null : no('no_stock_type', 'a service or a combo has no stock')
  if (none !== null) return none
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

/** The variants of a product deleted with it: those that went at the same time or after it. */
const goneWith = (db, product) => db.list(VARIANT, { deleted: 'all' }).filter((v) => v.values.product === product.id && v.deleted !== null && product.deleted !== null && v.deleted.at >= product.deleted.at)

/** `db.remove`, and a product takes its variants with it: a variant without its product shows nowhere and still counts. */
export function removeRow (db, object, id, by, sign) {
  if (object !== PRODUCT || stockTables(db) === null) return db.remove(object, id, by, sign)
  return db.together(() => {
    const live = db.list(VARIANT, {}).filter((v) => v.values.product === id)
    const r = db.remove(object, id, by, sign)
    if (!r.ok) return r
    for (const v of live) { const gone = db.remove(VARIANT, v.id, by, withoutUndo(sign)); if (!gone.ok) return gone }
    return r
  })
}

/** `db.restore`, and a product comes back with the variants that left with it. */
export function restoreRow (db, object, id, by, sign) {
  if (object !== PRODUCT || stockTables(db) === null) return db.restore(object, id, by, sign)
  return db.together(() => {
    const product = db.get(PRODUCT, id)
    const back = product === null || product.deleted === null ? [] : goneWith(db, product)
    const r = db.restore(object, id, by, sign)
    if (!r.ok) return r
    for (const v of back) { const here = db.restore(VARIANT, v.id, by, withoutUndo(sign)); if (!here.ok) return here }
    return r
  })
}
/** `undoes` names one change: only the row it is about carries it. */
const withoutUndo = (sign) => { if (!plain(sign)) return sign; const { undoes, ...rest } = sign; return rest }

// ── what is read, worked out and never stored ────────────────────────────────────────────────────────────────

/** `out` (nothing left), `low` (at the reorder level or under), `ok`, or `none` when it was never counted. What has no stock of its own is `free` (a service) or follows its choices (a combo). */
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

/** The choices of a combo: `[{ title, options: [{ id, product, title, quantity, extra, out }] }]`, and whether it can be sold. `rows` are its `product_combo` rows, `byId` the products read. */
function comboOf (rows, byId) {
  const choices = new Map()
  for (const r of rows) {
    const p = byId.get(r.product)
    if (p === undefined) continue // deleted, or hidden from this member
    const quantity = blank(r.quantity) || r.quantity <= 0 ? 1 : r.quantity
    const option = { id: r.id, product: p.id, title: p.title, quantity, extra: r.extra ?? null, out: p.type === 'goods' && !blank(p.stock) && p.stock < quantity }
    choices.set(r.title, [...(choices.get(r.title) || []), option])
  }
  const list = [...choices].map(([title, options]) => ({ title, options }))
  return { choices: list, state: list.length === 0 ? 'none' : list.some((c) => c.options.every((o) => o.out)) ? 'out' : 'ok' }
}

/**
 * The products with their variants and what is worked out from them, as a screen or a till needs them: `{ ok, products: [{ id, title, type, status, stock, state, choices?, variants: [{ id, title, sku,
 * barcode, price, regular, promo, cost, margin, stock, state }] }] }`. `may` hides what a member may not read; the margin goes with the cost.
 */
export function readProducts ({ db, today, may = SEE_ALL }) {
  const objects = db.objects()
  const t = Object.fromEntries([PRODUCT, VARIANT, PROMO, COMBO].map((k) => [k, findObject(objects, k)]))
  if (t[PRODUCT] === undefined || t[VARIANT] === undefined) return no('no_stock', 'the Products module is not on in this app')
  const seen = (key) => {
    const obj = t[key]
    if (obj === undefined || !may.object(obj)) return []
    const keys = obj.fields.filter((f) => f.protection === 'normal' && may.field(obj, f)).map((f) => f.key)
    return db.list(key).map((r) => ({ id: r.id, ...Object.fromEntries(keys.map((k) => [k, r.values[k]])) }))
  }
  const group = (rows, by = 'product') => { const m = new Map(); for (const r of rows) if (!blank(r[by])) m.set(r[by], [...(m.get(r[by]) || []), r]); return m }
  const variants = group(seen(VARIANT))
  const promos = group(seen(PROMO))
  const parts = group(seen(COMBO), 'combo')
  const products = seen(PRODUCT).map((p) => {
    const type = typeOf(p)
    const list = (variants.get(p.id) || []).map((v) => {
      const own = Object.fromEntries(TAKEN.map((k) => [k, blank(v[k]) ? p[k] ?? null : v[k]]))
      const promo = promoOn((promos.get(p.id) || []).filter((x) => blank(x.variant) || x.variant === v.id), today)
      const price = promo !== null && (blank(own.price) || promo.price < own.price) ? promo.price : own.price
      return {
        id: v.id, title: v.title, sku: own.sku, barcode: v.barcode ?? null, price, regular: own.price, promo: price === own.price ? null : { id: promo.id, title: promo.title, ends: promo.ends ?? null },
        cost: own.cost, margin: marginOf(price, own.vat, own.cost), ...(type === 'goods' ? { stock: v.stock ?? null, reorder_at: own.reorder_at, state: stockState(v.stock, own.reorder_at) } : { stock: null, reorder_at: null, state: 'free' }),
      }
    })
    if (type !== 'goods') return { ...p, type, stock: null, state: 'free', variants: list }
    const states = list.map((v) => v.state)
    const state = stockState(p.stock, null) === 'ok' && states.some((s) => s === 'low' || s === 'out') ? 'low' : stockState(p.stock, null)
    return { ...p, type, stock: p.stock ?? null, state, variants: list }
  })
  const byId = new Map(products.map((p) => [p.id, p]))
  for (const p of products) if (p.type === 'combo') Object.assign(p, comboOf(parts.get(p.id) || [], byId))
  return { ok: true, products }
}
