// kybernos-db/live — « Live orders »: a shop writes its orders into a table by API, with no model in the way, and the shop is called back when an order ships.
//
//   setup({ shop, lang })            the business base gets the `live-orders` module (tables Orders and Calls to the shop) and one feed: an address and a secret
//   receive(id, raw, headers)        what the public route does with one request: sender checked, order mapped (core.mjs), one row per order number, customer linked by e-mail
//   tick()                           every second: the orders that just became « shipped » (by the person, Kaby or a member, never by the feed itself) call the shop back
//
// The feeds live in `<DSH home>/kybernos/kybernos-db/live-feeds.json` (mode 0600, written whole or not at all): the secret, the key the shop signs with and the token of the
// call back are in no answer of `list()`; `reveal(id)` gives the secret alone, to the signed-in page. Each call back is a row of « Calls to the shop » (the journal the person sees).
// Nothing here throws to the host: every answer is `{ ok, … }`.

import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHIP_STATUS, SHOPS, checkSender, localStamp, orderOf, outboundOk, shippedCall, valuesOf } from './core.mjs'
import { ensureBusiness, installModule, languageOfDb } from '../modules/engine.mjs'
import { pathsOf } from '../modules/host.mjs'
import { validateModule } from '../modules/spec.mjs'

export const FEEDS_FILE = 'live-feeds.json'
export const MODULE_ID = 'live-orders'
export const ORDERS = 'live_orders'
export const SENDS = 'live_orders_sends'
export const BODY_MAX = 256 * 1024
export const PER_MINUTE = 600
export const EVENTS_KEPT = 20
const FEED_ID = /^fd_[a-z0-9]{20}$/
const HERE = dirname(fileURLToPath(import.meta.url))
export const liveManifest = () => JSON.parse(readFileSync(join(HERE, '..', 'modules', 'live-orders.json'), 'utf8'))

const fail = (error, message, extra) => ({ ok: false, error, message, ...(extra || {}) })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const newId = () => 'fd_' + randomBytes(15).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(20, '0').slice(0, 20)
const newSecret = () => randomBytes(24).toString('base64url')

/** A sample order in the shape the feed's shop sends, for the « send a test order » button. */
export function sampleFor (shop, n, ms) {
  const at = new Date(ms).toISOString()
  if (shop === 'shopify') return { name: n, total_price: '42.50', email: 'client.test@example.com', customer: { first_name: 'Client', last_name: 'Test' }, line_items: [{ title: 'Article test', quantity: 2 }], created_at: at }
  if (shop === 'woocommerce') return { id: 1, number: n, status: 'processing', total: '42.50', billing: { first_name: 'Client', last_name: 'Test', email: 'client.test@example.com' }, line_items: [{ name: 'Article test', quantity: 2 }], date_created: at }
  if (shop === 'stripe') return { type: 'checkout.session.completed', data: { object: { id: 'cs_test_' + n, client_reference_id: n, amount_total: 4250, customer_details: { email: 'client.test@example.com', name: 'Client Test' }, metadata: { items: '2 × Article test' }, created: Math.floor(ms / 1000) } } }
  return { number: n, amount: 42.5, customer_name: 'Client Test', customer_email: 'client.test@example.com', items: [{ title: 'Article test', quantity: 2 }], received_at: at }
}

/** What the page may know of a feed: never the secret, the shop's key or the call back's token. */
export const publicFeed = (f) => ({
  id: f.id, db: f.db, object: f.object, shop: f.shop, paused: f.paused === true, createdAt: f.createdAt, path: '/kybernos-db/feed?id=' + f.id,
  signingKey: typeof f.signingKey === 'string' && f.signingKey !== '', outbound: f.outbound === null ? null : { url: f.outbound.url, token: typeof f.outbound.token === 'string' && f.outbound.token !== '' },
  received: f.received || 0, events: (f.events || []).slice(-EVENTS_KEPT).reverse(),
})

/**
 * `{ service, now?, fetch?, tzMinutes?, timers? }`: `service` is the dbs service (the deferred one is fine). `tzMinutes()` answers the computer's offset from UTC, so the date
 * a row is received on is the person's day.
 */
export function makeLive ({ service, now = Date.now, fetch = globalThis.fetch, tzMinutes = () => -new Date().getTimezoneOffset(), log = () => {}, sleep = (ms) => new Promise((res) => { const t = setTimeout(res, ms); if (t && typeof t.unref === 'function') t.unref() }) }) {
  const file = () => join(pathsOf(service.dir).root, FEEDS_FILE)
  const read = () => { try { const d = JSON.parse(readFileSync(file(), 'utf8')); return plain(d) && Array.isArray(d.feeds) ? d.feeds.filter((f) => plain(f) && FEED_ID.test(f.id)) : [] } catch (e) { return [] } }
  const write = (feeds) => {
    const f = file()
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
    const tmp = f + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, feeds }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, f)
  }
  const change = (id, fn) => { const all = read(); const f = all.find((x) => x.id === id); if (f === undefined) return null; fn(f); write(all); return f }
  const hits = new Map()
  const inFlight = new Set()

  const lastSeq = (db) => { const j = db.journal({ after: 0, limit: 1 }); let seq = 0; let page = j; while (page.length > 0) { seq = page[page.length - 1].seq; page = db.journal({ after: seq, limit: 10000 }) } return seq }

  /** The business base with the module on; makes both when needed. */
  const ensureModule = (lang) => {
    const p = pathsOf(service.dir)
    const b = ensureBusiness({ service, file: p.business, lang, by: 'live-orders', snapshotsRoot: join(p.root, 'versions') })
    if (!b.ok) return fail('failed', b.message || b.code)
    const there = b.db.modules().find((m) => m.id === MODULE_ID)
    if (there !== undefined && there.state === 'active') return { ok: true, id: b.id, db: b.db, installed: false }
    const v = validateModule(liveManifest(), b.db.objects({ all: true }), { lang: languageOfDb(b.db) })
    if (!v.ok) return fail('invalid', String(v.errors[0] || 'the module does not fit'))
    const r = installModule({ db: b.db, module: v.resolved, source: 'shipped', by: 'live-orders', snapshots: p.snapshots(b.id) })
    return r.ok ? { ok: true, id: b.id, db: b.db, installed: r.installed === true || r.reactivated === true } : fail(r.code || 'failed', r.message)
  }

  const record = (id, event) => { try { change(id, (f) => { f.events = (f.events || []).concat([{ at: new Date(now()).toISOString(), ...event }]).slice(-EVENTS_KEPT); if (event.ok === true) f.received = (f.received || 0) + 1 }) } catch (e) { /* the log is best effort */ } }

  /** Links the order to a contact of the base by e-mail, making the contact when there is none. Answers the contact's id or null. */
  const contactFor = (db, email, name, by) => {
    if (email === '' || !db.objects().some((o) => o.key === 'contact')) return null
    const found = db.list('contact').find((r) => typeof r.values.email === 'string' && r.values.email.toLowerCase() === email)
    if (found !== undefined) return found.id
    const values = { name: name !== '' ? name : email, email }
    const fields = db.objects().find((o) => o.key === 'contact').fields
    const kind = fields.find((f) => f.key === 'kind'); if (kind && (kind.options || []).some((o) => o.key === 'person')) values.kind = 'person'
    const type = fields.find((f) => f.key === 'type'); if (type && (type.options || []).some((o) => o.key === 'customer')) values.type = 'customer'
    const r = db.create('contact', values, by)
    return r.ok ? r.record.id : null
  }

  const live = {
    shops: () => SHOPS.slice(),
    list () { return { ok: true, feeds: read().map(publicFeed) } },

    setup (body) {
      const a = plain(body) ? body : {}
      const shop = SHOPS.includes(a.shop) ? a.shop : null
      if (shop === null) return fail('invalid', 'shop is one of ' + SHOPS.join(', '))
      const m = ensureModule(a.lang === 'fr' ? 'fr' : 'en')
      if (!m.ok) return m
      const all = read()
      const there = all.find((f) => f.db === m.id && f.object === ORDERS)
      if (there !== undefined) { if (there.shop !== shop) { there.shop = shop; there.signingKey = ''; write(all) } return { ok: true, feed: publicFeed(there), db: m.id, installed: m.installed } }
      const feed = { id: newId(), db: m.id, object: ORDERS, shop, secret: newSecret(), signingKey: '', outbound: null, paused: false, createdAt: new Date(now()).toISOString(), lastSeq: lastSeq(m.db), received: 0, events: [] }
      write(all.concat([feed]))
      return { ok: true, feed: publicFeed(feed), db: m.id, installed: m.installed }
    },

    update (body) {
      const a = plain(body) ? body : {}
      if (!FEED_ID.test(String(a.id))) return fail('missing', 'no such feed')
      if (a.shop !== undefined && !SHOPS.includes(a.shop)) return fail('invalid', 'shop is one of ' + SHOPS.join(', '))
      if (a.signingKey !== undefined && (typeof a.signingKey !== 'string' || a.signingKey.length > 200)) return fail('invalid', 'the shop key is text, 200 characters at most')
      if (a.outboundUrl !== undefined && a.outboundUrl !== '' && a.outboundUrl !== null && !outboundOk(a.outboundUrl)) return fail('invalid', 'the address is https (or http to this computer)')
      if (a.outboundToken !== undefined && (typeof a.outboundToken !== 'string' || a.outboundToken.length > 500)) return fail('invalid', 'the token is text, 500 characters at most')
      const f = change(a.id, (x) => {
        if (a.shop !== undefined) x.shop = a.shop
        if (a.signingKey !== undefined) x.signingKey = a.signingKey.trim()
        if (a.paused !== undefined) x.paused = a.paused === true
        if (a.outboundUrl === '' || a.outboundUrl === null) x.outbound = null
        else if (a.outboundUrl !== undefined) x.outbound = { url: String(a.outboundUrl), token: x.outbound && x.outbound.token ? x.outbound.token : '' }
        if (a.outboundToken !== undefined && x.outbound !== null) x.outbound.token = a.outboundToken.trim()
        if (a.rotate === true) x.secret = newSecret()
      })
      return f === null ? fail('missing', 'no such feed') : { ok: true, feed: publicFeed(f) }
    },

    remove (body) {
      const id = plain(body) ? String(body.id) : ''
      const all = read()
      const rest = all.filter((f) => f.id !== id)
      if (rest.length === all.length) return fail('missing', 'no such feed')
      write(rest)
      return { ok: true }
    },

    /** The secret alone, for the page's copy button. */
    reveal (q) { const f = read().find((x) => x.id === (plain(q) ? q.id : '')); return f === undefined ? fail('missing', 'no such feed') : { ok: true, secret: f.secret } },

    /**
     * One request on the public address. `{ status, body }` for the route to send. The order of the checks: feed (404), body size (413), sender (401), paused (409), rate (429),
     * then the write. A request that does not prove the sender learns nothing but « 401 ».
     */
    receive (id, raw, headers) {
      const feed = FEED_ID.test(String(id)) ? read().find((f) => f.id === id) : undefined
      if (feed === undefined) return { status: 404, body: { ok: false, error: 'unknown feed' } }
      if (!Buffer.isBuffer(raw)) return { status: 413, body: { ok: false, error: 'body too large (256 KB maximum)' } }
      if (!checkSender(feed, raw, headers, now()).ok) return { status: 401, body: { ok: false, error: 'not signed' } }
      if (feed.paused === true) return { status: 409, body: { ok: false, error: 'feed paused' } }
      const t = now()
      const recent = (hits.get(feed.id) || []).filter((x) => t - x < 60000)
      if (recent.length >= PER_MINUTE) return { status: 429, body: { ok: false, error: 'limit reached (' + PER_MINUTE + '/min)' } }
      recent.push(t); hits.set(feed.id, recent)
      let body = null
      const text = raw.toString('utf8')
      const type = String((headers && headers['content-type']) || '').toLowerCase()
      if (type.indexOf('application/x-www-form-urlencoded') >= 0) body = Object.fromEntries(new URLSearchParams(text))
      else { try { body = text.trim() === '' ? {} : JSON.parse(text) } catch (e) { record(feed.id, { ok: false, code: 'json' }); return { status: 400, body: { ok: false, error: 'body is not JSON' } } } }
      const o = orderOf(feed.shop, body, t)
      if (!o.ok) { record(feed.id, { ok: false, code: o.code }); return { status: 422, body: { ok: false, error: o.message } } }
      if (o.ignore) return { status: 200, body: { ok: true, ignored: o.ignore } }
      const r = service.byId(feed.db)
      if (!r.ok) { record(feed.id, { ok: false, code: 'db' }); return { status: 503, body: { ok: false, error: 'the table is not reachable' } } }
      const db = r.db
      if (db.published === true) { record(feed.id, { ok: false, code: 'published' }); return { status: 409, body: { ok: false, error: 'the app is published: the feed writes into the web app only once it is moved there' } } }
      if (!db.objects().some((x) => x.key === feed.object)) { record(feed.id, { ok: false, code: 'table' }); return { status: 503, body: { ok: false, error: 'the orders table is turned off' } } }
      const by = 'feed:' + feed.id
      const existing = db.list(feed.object).find((row) => row.values.number === o.order.number)
      const values = valuesOf(o.order, { shop: feed.shop, tzMinutes: tzMinutes(), isNew: existing === undefined })
      if (existing === undefined || existing.values.customer === undefined || existing.values.customer === null) {
        const c = contactFor(db, o.order.email, o.order.name, by)
        if (c !== null) values.customer = c
      }
      const w = existing === undefined ? db.create(feed.object, values, by) : db.update(feed.object, existing.id, values, by)
      if (!w.ok) { record(feed.id, { ok: false, code: w.code || 'write', number: o.order.number }); return { status: 422, body: { ok: false, error: w.message || 'the row was refused' } } }
      const created = existing === undefined
      record(feed.id, { ok: true, number: o.order.number, op: created ? 'created' : w.applied === false ? 'same' : 'updated' })
      return { status: created ? 201 : 200, body: { ok: true, id: w.record.id, created, number: o.order.number } }
    },

    /** A sample order through the very path a shop takes, signed with the feed's own secret. */
    test (body) {
      const f = read().find((x) => x.id === (plain(body) ? body.id : ''))
      if (f === undefined) return fail('missing', 'no such feed')
      const n = 'TEST-' + String(now()).slice(-6)
      const r = live.receive(f.id, Buffer.from(JSON.stringify(sampleFor(f.shop, n, now()))), { 'content-type': 'application/json', 'x-hook-secret': f.secret })
      return r.status < 300 ? { ok: true, number: n, created: r.body.created === true } : fail('failed', r.body.error)
    },

    /** Finds the orders that just shipped and calls the shop back for each. Answers the promises started (a test awaits them). */
    tick () {
      const started = []
      for (const feed of read()) {
        if (feed.paused === true) continue
        const r = service.byId(feed.db)
        if (!r.ok || r.db.published === true) continue
        let ops = []
        try { ops = r.db.journal({ after: Number.isInteger(feed.lastSeq) ? feed.lastSeq : 0, object: feed.object, limit: 500 }) } catch (e) { continue }
        if (ops.length === 0) continue
        const shipped = ops.filter((op) => (op.kind === 'update' || op.kind === 'create') && plain(op.set) && op.set.status === SHIP_STATUS && !String(op.by).startsWith('feed:') && !(plain(op.prev) && op.prev.status === SHIP_STATUS))
        change(feed.id, (x) => { x.lastSeq = ops[ops.length - 1].seq })
        for (const op of shipped) {
          const key = feed.id + ':' + op.record + ':' + op.seq
          if (inFlight.has(key)) continue
          inFlight.add(key)
          started.push(live.callBack(feed, r.db, op.record).finally(() => inFlight.delete(key)))
        }
      }
      return started
    },

    async callBack (feed, db, recordId) {
      const rec = db.get(feed.object, recordId)
      if (rec === null) return null
      const by = 'feed:' + feed.id
      const stamp = localStamp(now(), tzMinutes())
      const row = { order_number: String(rec.values.number || '?'), order: rec.id, sent_on: stamp.date, sent_at: stamp.time }
      const fresh = read().find((x) => x.id === feed.id) || feed
      if (fresh.outbound === null || !outboundOk(fresh.outbound.url)) {
        return db.create(SENDS, { ...row, result: 'skipped', detail: 'no shop address set' }, by)
      }
      const call = shippedCall(fresh, rec, new Date(now()).toISOString())
      const headers = { 'content-type': 'application/json', 'x-kybernos-signature': call.signature, 'user-agent': 'Kybernos-LiveOrders/1' }
      if (fresh.outbound.token) headers.authorization = 'Bearer ' + fresh.outbound.token
      let last = { status: 0, detail: '' }
      for (const wait of [0, 2000, 8000]) {
        if (wait > 0) await sleep(wait)
        try {
          const res = await fetch(fresh.outbound.url, { method: 'POST', headers, body: call.body, redirect: 'error', signal: AbortSignal.timeout(10000) })
          last = { status: res.status, detail: res.ok ? 'ok' : 'HTTP ' + res.status }
          if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) break
        } catch (e) { last = { status: 0, detail: String((e && e.name) || 'error').slice(0, 60) } }
      }
      const host = (() => { try { return new URL(fresh.outbound.url).host } catch (e) { return '' } })()
      const w = db.create(SENDS, { ...row, result: last.status >= 200 && last.status < 300 ? 'ok' : 'failed', ...(last.status > 0 ? { http_status: last.status } : {}), target: host, detail: last.detail }, by)
      if (!w.ok) log('call back not journalled: ' + w.message)
      return w
    },
  }
  return live
}
