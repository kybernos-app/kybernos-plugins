// The shop (modules/shop.json): the products of « Products » a person sells on their site, and the orders of « Sales » a visitor makes. No table is copied; the module only adds how an order reaches
// the customer (`shop_delivery`) and the box « Sold online » on a product.
//
//   shopCopy(t, rec)              what is added to the published copy of a product: its variants with a name, its promotional prices with their dates, its currency
//   priceOf(values, variant, day) what a visitor pays for one: the price of the copy they read, or the promotion that runs that day
//   leftOf(db, day)(id, variant)  the units that can still be sold: the stock, without what the orders not sent yet hold. null when nobody counts it
//   quote(...) and order(...)     the cart worked out here, never in the page: its names, prices, quantities and delivery; then the order, with its lines and its customer

import { createRow } from '../modules/appointments.mjs'
import { LINE, ORDER } from '../modules/orders.mjs'
import { DEFAULT_VARIANT, PLACE, PRODUCT, PROMO, VARIANT, promoOn, readProducts, readSupply, watched } from '../modules/supply.mjs'

export const DELIVERY = 'shop_delivery'
export const CART_MAX = 50
export const UNITS_MAX = 99
const HOLDING = Object.freeze(['new', 'paid', 'packed'])
const blank = (v) => v === undefined || v === null || v === ''
const cents = (n) => Math.round(n * 100) / 100
const rows = (db, object) => (db.objects().some((o) => o.key === object) ? db.list(object) : [])

export function shopCopy (t, rec) {
  const field = (k) => t.field(PRODUCT, k)
  const category = field('category')
  return {
    category: category?.options?.find((o) => o.key === rec.values.category && o.key !== 'other')?.label ?? null,
    currency: field('price')?.currency ?? 'EUR',
    variants: rows(t.db, VARIANT).filter((v) => v.values.product === rec.id && v.values.title !== DEFAULT_VARIANT).map((v) => ({ id: v.id, title: v.values.title, price: v.values.price ?? null })),
    promos: rows(t.db, PROMO).filter((p) => p.values.product === rec.id && typeof p.values.price === 'number').map(({ values: p }) => ({ variant: p.variant ?? null, price: p.price, starts: p.starts ?? null, ends: p.ends ?? null })),
  }
}

/** `{ price, was }`: `was` is the usual price when a promotion runs; `price` is null when the product has none. */
export function priceOf (values, variant, day) {
  const own = values.variants?.find((v) => v.id === variant)?.price ?? values.price ?? null
  const promo = promoOn((values.promos ?? []).filter((p) => blank(p.variant) || p.variant === variant), day)
  return promo !== null && (own === null || promo.price < own) ? { price: promo.price, was: own } : { price: own, was: null }
}

/**
 * The stock is read where a till reads it (`readProducts`), never summed here. What the orders not sent yet hold is taken off it, in this one place: a line without a variant is about the only one of
 * its product. A service has no stock; a combo is sold out when one of its choices has nothing left. With places and lots (supply.json) the engine says what is free: it already takes off the orders
 * and the workshop's needs, and leaves out what is on the way, refused, held or past its date.
 */
export function leftOf (db, day) {
  const read = readProducts({ db, today: day })
  const products = new Map((read.ok ? read.products : []).map((p) => [p.id, p]))
  const only = (id) => { const l = products.get(id)?.variants ?? []; return l.length === 1 ? l[0].id : id }
  const goods = watched(db, PLACE) ? readSupply(db, day) : null
  const held = new Map()
  const open = new Set(rows(db, ORDER).filter((o) => HOLDING.includes(o.values.stage ?? 'new')).map((o) => o.id))
  for (const { values: l } of rows(db, LINE)) if (open.has(l.order)) { const at = l.variant || only(l.product); held.set(at, (held.get(at) ?? 0) + (l.quantity ?? 1)) }
  return (product, variant) => {
    const p = products.get(product)
    if (p === undefined) return 0
    if (p.type !== 'goods') return p.state === 'out' ? 0 : null
    const at = variant || only(product)
    const stock = (p.variants.find((v) => v.id === at) ?? p).stock
    return blank(stock) ? null : Math.max(0, Math.floor(goods !== null && goods.variantOf(at) !== undefined ? goods.free(at) : stock - (held.get(at) ?? 0)))
  }
}

/** The ways to receive an order. A shop where nobody wrote one agrees on it with the customer. */
export const choicesOf = (db, lang) => {
  const l = rows(db, DELIVERY).filter((d) => d.values.status !== 'off').sort((a, b) => (a.values.order ?? 1e9) - (b.values.order ?? 1e9) || String(a.created.at).localeCompare(String(b.created.at)))
    .map(({ id, values: v }) => ({ id, title: v.title, delivery: v.kind === 'delivery', price: v.price ?? 0, free: v.free_from ?? null, info: v.info ?? '' }))
  return l.length > 0 ? l : [{ id: '', title: { en: 'To agree on with us', fr: 'À convenir avec nous' }[lang === 'en' ? 'en' : 'fr'], delivery: false, price: 0, free: null, info: '' }]
}

/**
 * The cart as it can be ordered now: `{ lines: [{ id, variant, title, price, n, max }], sum, gone }`. `asked` comes from a page: what is not published is dropped, and a quantity never goes over what
 * is left. `gone` says that something had to be changed.
 */
export function quote ({ db, shown, asked, day }) {
  const left = leftOf(db, day)
  const seen = new Map() // variant or product → units already in this cart
  const lines = []
  let gone = false
  for (const a of (Array.isArray(asked) ? asked : []).slice(0, CART_MAX)) {
    const x = typeof a?.id === 'string' && Object.hasOwn(shown, a.id) && shown[a.id].object === PRODUCT ? shown[a.id].values : undefined
    const variant = blank(a?.variant) ? null : a.variant
    const named = x?.variants?.find((v) => v.id === variant)
    if (x === undefined || (x.variants.length > 0 ? named === undefined : variant !== null) || !Number.isInteger(a.n) || a.n < 1) { gone = true; continue }
    const { price } = priceOf(x, variant, day)
    const key = variant ?? a.id
    const rest = left(a.id, variant)
    const max = Math.min(UNITS_MAX, rest === null ? UNITS_MAX : rest) - (seen.get(key) ?? 0)
    const n = Math.min(a.n, max)
    if (n < a.n) gone = true
    if (price === null || n < 1) { gone = true; continue }
    seen.set(key, (seen.get(key) ?? 0) + n)
    lines.push({ id: a.id, variant, title: x.title + (named ? ', ' + named.title : ''), price, n, max })
  }
  return { lines, sum: cents(lines.reduce((s, l) => s + l.price * l.n, 0)), gone }
}
export const feeOf = (choice, sum) => (choice.free !== null && sum >= choice.free ? 0 : choice.price)

/** « #1042 » after « #1041 »: the next name in the way this base numbers its orders. */
function nextName (db) {
  let best = null
  for (const o of db.list(ORDER, { deleted: 'all' })) { const m = /^(\D{0,8})(\d{1,9})$/.exec(String(o.values.title ?? '').trim()); if (m && (best === null || +m[2] > +best[2])) best = m }
  return best === null ? '#1001' : best[1] + String(+best[2] + 1).padStart(best[2].length, '0')
}

/** Writes the order, all or nothing: `{ ok: true, title, choice }`, or the refusal of the base. `who` is checked by the caller. */
export function order ({ db, cart, choice, who, day, sign }) {
  return db.together(() => {
    const known = rows(db, 'contact').find((c) => String(c.values.email ?? '').toLowerCase() === who.email.toLowerCase())
    const c = known === undefined ? createRow(db, 'contact', { name: who.name, email: who.email, ...(who.phone ? { phone: who.phone } : {}) }, 'person', sign) : { ok: true, record: known }
    if (!c.ok) return c
    const o = createRow(db, ORDER, {
      title: nextName(db), stage: 'new', source: 'website', ordered: day, contact: c.record.id, shipping: feeOf(choice, cart.sum),
      ...(choice.id ? { delivery: choice.id } : {}), ...(who.address ? { address: who.address } : {}), ...(who.note ? { note: who.note } : {}),
    }, 'person', sign)
    if (!o.ok) return o
    for (const l of cart.lines) { const r = createRow(db, LINE, { title: l.title, order: o.record.id, product: l.id, ...(l.variant ? { variant: l.variant } : {}), quantity: l.n, price: l.price }, 'person', sign); if (!r.ok) return r }
    return { ok: true, title: o.record.values.title }
  })
}
