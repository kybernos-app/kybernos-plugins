// kybernos-db/live — the pure part of « Live orders »: what a shop's order looks like once it is a row, and whether a request really comes from the shop.
//
// No disk, no network, no clock: the receiver (receiver.mjs) reads the body and the feed, this file turns them into values and answers yes or no on the signature.
// Every shop has its own shape (Shopify, WooCommerce, Stripe) and one plain shape (« generic ») is offered for any other sender; nothing here is configured by the
// person, so a wrong mapping is a bug in this file, covered by test-live.mjs, never a setting to get wrong.

import { createHmac, timingSafeEqual } from 'node:crypto'

export const SHOPS = ['shopify', 'woocommerce', 'stripe', 'generic']
export const STATUSES = ['new', 'prepared', 'shipped', 'cancelled']
/** The status a row must reach for the shop to be called back. */
export const SHIP_STATUS = 'shipped'
/** How old a Stripe signature may be (its own default tolerance). */
export const STRIPE_TOLERANCE_S = 300

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const num = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; return Number.isFinite(n) && Math.abs(n) <= 1e12 ? Math.round(n * 100) / 100 : null }
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/
const email = (v) => { const s = str(v, 254).toLowerCase(); return EMAIL.test(s) ? s : '' }
const join = (...parts) => parts.map((p) => str(p, 80)).filter((p) => p !== '').join(' ')
const itemsOf = (list, title, qty) => (Array.isArray(list) ? list.slice(0, 50).map((it) => (plain(it) ? (num(it[qty]) || 1) + ' × ' + (str(it[title], 120) || '?') : '')).filter((s) => s !== '').join('\n').slice(0, 4000) : '')

/** The local date (YYYY-MM-DD) and time (HH:MM) of a moment; `tz` is minutes east of UTC (the computer's), so a test does not depend on where it runs. */
export function localStamp (ms, tzMinutes) {
  const d = new Date(ms + tzMinutes * 60000)
  const p = (n) => String(n).padStart(2, '0')
  return { date: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()), time: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) }
}
const momentOf = (v, fallback) => { const t = typeof v === 'number' ? v * 1000 : Date.parse(str(v, 40)); return Number.isFinite(t) && t > 0 ? t : fallback }

/**
 * One order from a shop's body. `{ ok: true, order: { number, amount, email, name, items, status?, at } }`, `{ ok: true, ignore: '<why>' }` for an event that is not an order
 * (a WooCommerce ping, a Stripe event of another kind), or `{ ok: false, code: 'shape', message }`. `status` is only set when the shop says something about it (a cancel, a
 * fulfilment): a plain new order leaves it to the receiver, which writes « new » on a new row and leaves the status of a row it already has alone.
 */
export function orderOf (shop, body, now) {
  if (!plain(body)) return { ok: false, code: 'shape', message: 'the body is not a JSON object' }
  let o = null
  if (shop === 'shopify') {
    const c = plain(body.customer) ? body.customer : {}
    const ship = plain(body.shipping_address) ? body.shipping_address : {}
    o = {
      number: str(body.name, 40) || str(body.order_number, 40) || str(body.id, 40),
      amount: num(body.current_total_price !== undefined ? body.current_total_price : body.total_price),
      email: email(body.email) || email(body.contact_email) || email(c.email),
      name: join(c.first_name, c.last_name) || str(ship.name, 120),
      items: itemsOf(body.line_items, 'title', 'quantity'),
      status: str(body.cancelled_at, 40) !== '' ? 'cancelled' : body.fulfillment_status === 'fulfilled' ? 'shipped' : null,
      at: momentOf(body.created_at, now),
    }
  } else if (shop === 'woocommerce') {
    if (body.webhook_id !== undefined && body.id === undefined) return { ok: true, ignore: 'ping' }
    const b = plain(body.billing) ? body.billing : {}
    const st = str(body.status, 30)
    o = {
      number: str(body.number, 40) || str(body.id, 40),
      amount: num(body.total),
      email: email(b.email),
      name: join(b.first_name, b.last_name) || str(b.company, 120),
      items: itemsOf(body.line_items, 'name', 'quantity'),
      status: st === 'completed' ? 'shipped' : st === 'cancelled' || st === 'refunded' || st === 'failed' ? 'cancelled' : null,
      at: momentOf(body.date_created_gmt ? str(body.date_created_gmt) + 'Z' : body.date_created, now),
    }
  } else if (shop === 'stripe') {
    const type = str(body.type, 80)
    const obj = plain(body.data) && plain(body.data.object) ? body.data.object : null
    if (obj === null) return { ok: false, code: 'shape', message: 'a Stripe event has data.object' }
    if (type === 'checkout.session.completed') {
      const cd = plain(obj.customer_details) ? obj.customer_details : {}
      o = { number: str(obj.client_reference_id, 40) || str(obj.id, 80), amount: num(typeof obj.amount_total === 'number' ? obj.amount_total / 100 : null), email: email(cd.email), name: str(cd.name, 120), items: str(plain(obj.metadata) ? obj.metadata.items : '', 4000), status: null, at: momentOf(obj.created, now) }
    } else if (type === 'charge.refunded' || type === 'checkout.session.expired') {
      o = { number: str(obj.client_reference_id, 40) || str(obj.id, 80), amount: null, email: '', name: '', items: '', status: 'cancelled', at: momentOf(obj.created, now) }
    } else return { ok: true, ignore: 'event ' + (type || '?') }
  } else if (shop === 'generic') {
    const c = plain(body.customer) ? body.customer : {}
    const st = str(body.status, 20)
    o = {
      number: str(body.number, 40) || str(body.id, 40),
      amount: num(body.amount !== undefined ? body.amount : body.total),
      email: email(body.customer_email) || email(c.email),
      name: str(body.customer_name, 120) || str(c.name, 120),
      items: Array.isArray(body.items) ? itemsOf(body.items, 'title', 'quantity') : str(body.items, 4000),
      status: STATUSES.includes(st) ? st : null,
      at: momentOf(body.received_at !== undefined ? body.received_at : body.created_at, now),
    }
  } else return { ok: false, code: 'shop', message: 'unknown shop' }
  if (o.number === '') return { ok: false, code: 'shape', message: 'the order has no number' }
  return { ok: true, order: o }
}

/** The values of a row from an order; `isNew` says whether the row is being made (only then are the status « new » and the moment of receipt written). */
export function valuesOf (order, { shop, tzMinutes, isNew }) {
  const v = { number: order.number }
  if (order.amount !== null) v.amount = order.amount
  if (order.email !== '') v.customer_email = order.email
  if (order.name !== '') v.customer_name = order.name
  if (order.items !== '') v.items = order.items
  if (order.status !== null) v.status = order.status
  if (isNew) {
    const s = localStamp(order.at, tzMinutes)
    v.received_on = s.date
    v.received_at = s.time
    v.source = shop
    if (v.status === undefined) v.status = 'new'
  }
  return v
}

const eq = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y) }
const header = (headers, name) => { const v = plain(headers) ? headers[name] : undefined; return typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '' }

/**
 * Does the request come from the feed's sender? Either our own secret in `x-hook-secret` (any sender that can set a header), or the shop's own signature over the raw body with
 * the key the shop gave (Shopify and WooCommerce: base64 HMAC-SHA256; Stripe: `t=…,v1=…` over `t.body`, five minutes at most). `{ ok, via }`, never throws.
 */
export function checkSender (feed, raw, headers, nowMs) {
  try {
    const own = header(headers, 'x-hook-secret')
    if (own !== '' && typeof feed.secret === 'string' && feed.secret.length >= 16 && eq(own, feed.secret)) return { ok: true, via: 'secret' }
    const key = typeof feed.signingKey === 'string' ? feed.signingKey : ''
    if (key.length < 8) return { ok: false }
    if (feed.shop === 'shopify' || feed.shop === 'woocommerce') {
      const given = header(headers, feed.shop === 'shopify' ? 'x-shopify-hmac-sha256' : 'x-wc-webhook-signature')
      if (given === '') return { ok: false }
      return eq(given, createHmac('sha256', key).update(raw).digest('base64')) ? { ok: true, via: 'signature' } : { ok: false }
    }
    if (feed.shop === 'stripe') {
      const parts = Object.create(null)
      const v1 = []
      for (const kv of header(headers, 'stripe-signature').split(',')) { const i = kv.indexOf('='); if (i > 0) { const k = kv.slice(0, i).trim(); const val = kv.slice(i + 1).trim(); if (k === 'v1') v1.push(val); else parts[k] = val } }
      const t = Number(parts.t)
      if (!Number.isInteger(t) || v1.length === 0 || Math.abs(nowMs / 1000 - t) > STRIPE_TOLERANCE_S) return { ok: false }
      const want = createHmac('sha256', key).update(t + '.').update(raw).digest('hex')
      return v1.some((s) => eq(s, want)) ? { ok: true, via: 'signature' } : { ok: false }
    }
    return { ok: false }
  } catch (e) { return { ok: false } }
}

/** The body of the call sent back to the shop when an order ships, and its signature (`x-kybernos-signature: sha256=<hex>` with the feed's secret). */
export function shippedCall (feed, record, atIso) {
  const v = record.values || {}
  const body = JSON.stringify({ event: 'order.shipped', at: atIso, order: { number: v.number, status: v.status, amount: v.amount === undefined ? null : v.amount, tracking: v.tracking || null, shop: v.source || feed.shop } })
  return { body, signature: 'sha256=' + createHmac('sha256', feed.secret).update(body).digest('hex') }
}

/** An outbound address the person may give: https, or http to this computer only (a test shop). Never a credential in the address. */
export function outboundOk (url) {
  try {
    const u = new URL(String(url))
    if (u.username !== '' || u.password !== '') return false
    if (u.protocol === 'https:') return true
    return u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
  } catch (e) { return false }
}
