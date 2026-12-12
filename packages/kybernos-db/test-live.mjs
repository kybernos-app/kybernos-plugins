// kybernos-db — « Live orders » (live/): the shapes of the shops, the signatures, the feed over a real base (one row per order number, the customer linked by e-mail,
// the status of a row the shop says nothing about left alone), the call back when an order ships (and never for the feed's own writes), and the routes over a real
// HTTP server: the public address, the signed-in ones, and the stream that tells the page about a change in less than a second.
//
//   node packages/kybernos-db/test-live.mjs
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeService } from './agent/service.mjs'
import { checkSender, localStamp, orderOf, outboundOk, valuesOf } from './live/core.mjs'
import { mountLiveRoutes } from './live/routes.mjs'
import { FEEDS_FILE, ORDERS, SENDS, makeLive, sampleFor } from './live/service.mjs'
import { readBusiness } from './modules/engine.mjs'
import { pathsOf } from './modules/host.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'

let count = 0
const ok = async (label, fn) => { await fn(); count++; console.log('ok  ', label) }
sessionSource.secret = () => SESSION_SECRET
const root = mkdtempSync(join(tmpdir(), 'kb-db-live-'))
let n = 0
const T0 = Date.UTC(2026, 11, 12, 9, 30, 0)
const fresh = (opts = {}) => {
  const service = makeService({ dir: join(root, 'h' + (n++), 'kybernos-db', 'dbs') })
  const live = makeLive({ service, now: () => T0, tzMinutes: () => 60, ...opts })
  return { service, live }
}
const base = (service) => service.byId(readBusiness(pathsOf(service.dir).business).db).db
const post = (live, id, body, headers = {}) => live.receive(id, Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), { 'content-type': 'application/json', ...headers })
const secretOf = (live, id) => live.reveal({ id }).secret

// ---------------------------------------------------------------- pure
await ok('each shop shape becomes an order; a plain new order says nothing of its status', () => {
  const s = orderOf('shopify', sampleFor('shopify', '#1001', T0), T0)
  assert.deepEqual({ ...s.order, at: undefined }, { number: '#1001', amount: 42.5, email: 'client.test@example.com', name: 'Client Test', items: '2 × Article test', status: null, at: undefined })
  assert.equal(orderOf('woocommerce', sampleFor('woocommerce', '77', T0), T0).order.number, '77')
  assert.equal(orderOf('woocommerce', { webhook_id: '12' }, T0).ignore, 'ping')
  assert.equal(orderOf('stripe', sampleFor('stripe', 'S-1', T0), T0).order.amount, 42.5)
  assert.match(orderOf('stripe', { type: 'customer.created', data: { object: {} } }, T0).ignore, /customer\.created/)
  assert.equal(orderOf('generic', sampleFor('generic', 'G-1', T0), T0).order.items, '2 × Article test')
  assert.equal(orderOf('shopify', { name: '#2', cancelled_at: '2026-12-12T10:00:00Z' }, T0).order.status, 'cancelled')
  assert.equal(orderOf('shopify', { name: '#3', fulfillment_status: 'fulfilled' }, T0).order.status, 'shipped')
  assert.equal(orderOf('woocommerce', { id: 4, status: 'completed' }, T0).order.status, 'shipped')
  assert.equal(orderOf('generic', { amount: 3 }, T0).ok, false, 'no number, no row')
  assert.equal(orderOf('generic', [1], T0).ok, false)
  assert.equal(orderOf('shopify', { name: '#5', email: 'not an email' }, T0).order.email, '', 'a bad e-mail is dropped, not written')
})

await ok('the day and time a row is received on are the computer\'s, and only a new row gets them and the status « new »', () => {
  assert.deepEqual(localStamp(Date.UTC(2026, 11, 12, 23, 30), 60), { date: '2026-12-13', time: '00:30' })
  const o = orderOf('generic', { number: 'A', amount: 1 }, T0).order
  assert.equal(valuesOf(o, { shop: 'generic', tzMinutes: 60, isNew: true }).status, 'new')
  assert.equal(valuesOf(o, { shop: 'generic', tzMinutes: 60, isNew: false }).status, undefined)
  assert.equal(valuesOf(o, { shop: 'generic', tzMinutes: 60, isNew: false }).received_on, undefined)
})

await ok('the sender: our secret in the header, or the shop\'s own signature (Shopify, WooCommerce, Stripe within five minutes); anything else is refused', () => {
  const raw = Buffer.from('{"name":"#1"}')
  const feed = { shop: 'shopify', secret: 's'.repeat(32), signingKey: 'shpss_key_123' }
  assert.equal(checkSender(feed, raw, { 'x-hook-secret': 's'.repeat(32) }, T0).via, 'secret')
  assert.equal(checkSender(feed, raw, { 'x-hook-secret': 's'.repeat(31) + 't' }, T0).ok, false)
  const shop = createHmac('sha256', 'shpss_key_123').update(raw).digest('base64')
  assert.equal(checkSender(feed, raw, { 'x-shopify-hmac-sha256': shop }, T0).via, 'signature')
  assert.equal(checkSender(feed, Buffer.from('{"name":"#2"}'), { 'x-shopify-hmac-sha256': shop }, T0).ok, false, 'a body changed on the way')
  assert.equal(checkSender({ ...feed, signingKey: '' }, raw, { 'x-shopify-hmac-sha256': shop }, T0).ok, false, 'no key given: no signature counts')
  const woo = { ...feed, shop: 'woocommerce' }
  assert.equal(checkSender(woo, raw, { 'x-wc-webhook-signature': shop }, T0).ok, true)
  const stripe = { ...feed, shop: 'stripe' }
  const t = Math.floor(T0 / 1000)
  const sig = createHmac('sha256', 'shpss_key_123').update(t + '.' + raw.toString()).digest('hex')
  assert.equal(checkSender(stripe, raw, { 'stripe-signature': 't=' + t + ',v1=' + sig }, T0).ok, true)
  assert.equal(checkSender(stripe, raw, { 'stripe-signature': 't=' + t + ',v1=' + sig }, T0 + 301000).ok, false, 'too old')
  assert.equal(checkSender(stripe, raw, {}, T0).ok, false)
})

await ok('the call back goes to https, or to this computer only, never with a password in the address', () => {
  assert.equal(outboundOk('https://shop.example/hooks'), true)
  assert.equal(outboundOk('http://127.0.0.1:9000/x'), true)
  assert.equal(outboundOk('http://10.0.0.2/x'), false)
  assert.equal(outboundOk('https://u:p@shop.example/'), false)
  assert.equal(outboundOk('file:///etc/passwd'), false)
})

// ---------------------------------------------------------------- the feed over a real base
await ok('setup makes the business base, the module and one feed; again changes nothing; the file is private and the page never sees the secret', () => {
  const { service, live } = fresh()
  const a = live.setup({ shop: 'shopify', lang: 'fr' })
  assert.equal(a.ok, true, JSON.stringify(a))
  assert.equal(a.installed, true)
  assert.match(a.feed.path, /^\/kybernos-db\/feed\?id=fd_[a-z0-9]{20}$/)
  const db = base(service)
  assert.ok(db.objects().some((o) => o.key === ORDERS && o.label === 'Commandes'))
  assert.ok(db.objects().some((o) => o.key === SENDS))
  assert.deepEqual(db.modules().map((m) => m.id + ':' + m.state), ['core:active', 'live-orders:active'])
  const b = live.setup({ shop: 'shopify', lang: 'fr' })
  assert.equal(b.feed.id, a.feed.id)
  assert.equal(b.installed, false)
  const file = join(pathsOf(service.dir).root, FEEDS_FILE)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  const text = JSON.stringify(live.list())
  assert.ok(!text.includes(secretOf(live, a.feed.id)), 'the list never holds the secret')
  assert.ok(readFileSync(file, 'utf8').includes(secretOf(live, a.feed.id)))
  assert.equal(live.setup({ shop: 'amazon' }).ok, false)
})

await ok('an order lands as one row, the same order again updates it, the customer is a contact found or made by e-mail, the status the person set stays', () => {
  const { service, live } = fresh()
  const { feed } = live.setup({ shop: 'shopify', lang: 'fr' })
  const secret = secretOf(live, feed.id)
  const db = base(service)
  db.create('contact', { name: 'Ana Lopez', email: 'ana@example.com' }, 'person')
  const first = post(live, feed.id, { name: '#1001', total_price: '19.90', email: 'Ana@Example.com', line_items: [{ title: 'Mug', quantity: 1 }], created_at: '2026-12-12T08:10:00Z' }, { 'x-hook-secret': secret })
  assert.equal(first.status, 201, JSON.stringify(first))
  const rows = () => db.list(ORDERS)
  assert.equal(rows().length, 1)
  const row = rows()[0].values
  assert.equal(row.status, 'new')
  assert.equal(row.received_on, '2026-12-12')
  assert.equal(row.received_at, '09:10')
  assert.equal(db.get('contact', row.customer).values.name, 'Ana Lopez', 'linked to the contact that has the e-mail, whatever its case')
  db.update(ORDERS, rows()[0].id, { status: 'prepared' }, 'person')
  const again = post(live, feed.id, { name: '#1001', total_price: '21.90', email: 'ana@example.com' }, { 'x-hook-secret': secret })
  assert.equal(again.status, 200)
  assert.equal(again.body.created, false)
  assert.equal(rows().length, 1, 'one row per order number')
  assert.equal(rows()[0].values.amount, 21.9)
  assert.equal(rows()[0].values.status, 'prepared', 'the shop said nothing of the status: the person\'s stays')
  const newcomer = post(live, feed.id, { name: '#1002', total_price: '5', email: 'new@example.com', customer: { first_name: 'Noé', last_name: 'Martin' } }, { 'x-hook-secret': secret })
  assert.equal(newcomer.status, 201)
  const c = db.get('contact', rows().find((r) => r.values.number === '#1002').values.customer)
  assert.deepEqual([c.values.name, c.values.email, c.values.type], ['Noé Martin', 'new@example.com', 'customer'])
  const cancelled = post(live, feed.id, { name: '#1002', cancelled_at: '2026-12-12T09:00:00Z' }, { 'x-hook-secret': secret })
  assert.equal(cancelled.status, 200)
  assert.equal(rows().find((r) => r.values.number === '#1002').values.status, 'cancelled')
  assert.equal(db.journal({ object: ORDERS }).every((op) => op.by === 'feed:' + feed.id || op.by === 'person'), true, 'the journal says who wrote')
  assert.deepEqual(db.verify().problems, [])
  const ev = live.list().feeds[0]
  assert.equal(ev.received, 4)
  assert.deepEqual(ev.events.map((e) => e.op), ['updated', 'created', 'updated', 'created'])
})

await ok('refusals: an unknown feed 404, no proof 401 (nothing written, nothing told), paused 409, not JSON 400, no number 422, the rate 429', () => {
  const { service, live } = fresh()
  const { feed } = live.setup({ shop: 'generic', lang: 'en' })
  const secret = secretOf(live, feed.id)
  const db = base(service)
  assert.equal(post(live, 'fd_' + 'a'.repeat(20), { number: '1' }, { 'x-hook-secret': secret }).status, 404)
  assert.equal(post(live, '../etc', { number: '1' }).status, 404)
  const unsigned = post(live, feed.id, { number: '1' })
  assert.deepEqual([unsigned.status, unsigned.body], [401, { ok: false, error: 'not signed' }])
  assert.equal(live.receive(feed.id, null, {}).status, 413)
  assert.equal(post(live, feed.id, '{nope', { 'x-hook-secret': secret }).status, 400)
  assert.equal(post(live, feed.id, { amount: 3 }, { 'x-hook-secret': secret }).status, 422)
  assert.equal(db.list(ORDERS).length, 0)
  live.update({ id: feed.id, paused: true })
  assert.equal(post(live, feed.id, { number: '1' }, { 'x-hook-secret': secret }).status, 409)
  live.update({ id: feed.id, paused: false })
  const old = live.update({ id: feed.id, rotate: true })
  assert.equal(old.ok, true)
  assert.equal(post(live, feed.id, { number: '1' }, { 'x-hook-secret': secret }).status, 401, 'a rotated secret stops the old one')
  const s2 = secretOf(live, feed.id)
  let last = null
  for (let i = 0; i < 601; i++) last = post(live, feed.id, { number: 'R' + (i % 3) }, { 'x-hook-secret': s2 })
  assert.equal(last.status, 429)
  assert.equal(db.list(ORDERS).length, 3)
})

await ok('settings: the shop key and the call back token are kept but never shown; a bad address is refused; remove forgets the feed', () => {
  const { live } = fresh()
  const { feed } = live.setup({ shop: 'woocommerce', lang: 'en' })
  assert.equal(live.update({ id: feed.id, outboundUrl: 'http://192.168.1.4/x' }).ok, false)
  const r = live.update({ id: feed.id, signingKey: 'wc-key-0001', outboundUrl: 'https://shop.example/kb', outboundToken: 'tok_abc' })
  assert.equal(r.ok, true)
  assert.deepEqual([r.feed.signingKey, r.feed.outbound], [true, { url: 'https://shop.example/kb', token: true }])
  assert.ok(!JSON.stringify(live.list()).includes('wc-key-0001') && !JSON.stringify(live.list()).includes('tok_abc'))
  assert.equal(live.update({ id: feed.id, outboundUrl: '' }).feed.outbound, null)
  assert.equal(live.remove({ id: feed.id }).ok, true)
  assert.equal(live.list().feeds.length, 0)
  assert.equal(live.remove({ id: feed.id }).ok, false)
})

await ok('« send a test order » goes through the very path a shop takes, for each shop', () => {
  for (const shop of ['shopify', 'woocommerce', 'stripe', 'generic']) {
    const { service, live } = fresh()
    const { feed } = live.setup({ shop, lang: 'en' })
    const r = live.test({ id: feed.id })
    assert.equal(r.ok, true, shop + ': ' + JSON.stringify(r))
    const row = base(service).list(ORDERS)[0].values
    assert.deepEqual([row.number, row.amount, row.status, row.source], [r.number, 42.5, 'new', shop], shop)
  }
})

// ---------------------------------------------------------------- the call back
await ok('an order the person ships calls the shop once, signed, and the call is a row of the journal; the feed\'s own « shipped » and old history never call', async () => {
  const calls = []
  const fakeFetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200 } }
  const { service, live } = fresh({ fetch: fakeFetch })
  const db0 = (() => { const r = live.setup({ shop: 'generic', lang: 'fr' }); return r })()
  const feed = db0.feed
  const secret = secretOf(live, feed.id)
  const db = base(service)
  live.update({ id: feed.id, outboundUrl: 'https://shop.example/kb', outboundToken: 'tok_1' })
  post(live, feed.id, { number: 'A-1', amount: 10 }, { 'x-hook-secret': secret })
  post(live, feed.id, { number: 'A-2', amount: 20, status: 'shipped' }, { 'x-hook-secret': secret })
  await Promise.all(live.tick())
  assert.equal(calls.length, 0, 'the shop itself said « shipped »: no call back')
  const id = db.list(ORDERS).find((r) => r.values.number === 'A-1').id
  db.update(ORDERS, id, { status: 'prepared' }, 'person')
  await Promise.all(live.tick())
  assert.equal(calls.length, 0)
  db.update(ORDERS, id, { status: 'shipped' }, 'person')
  await Promise.all(live.tick())
  await Promise.all(live.tick())
  assert.equal(calls.length, 1, 'once')
  const c = calls[0]
  assert.equal(c.url, 'https://shop.example/kb')
  assert.equal(c.init.headers.authorization, 'Bearer tok_1')
  assert.equal(c.init.headers['x-kybernos-signature'], 'sha256=' + createHmac('sha256', secret).update(c.init.body).digest('hex'))
  assert.equal(JSON.parse(c.init.body).order.number, 'A-1')
  const sends = db.list(SENDS)
  assert.equal(sends.length, 1)
  assert.deepEqual([sends[0].values.order_number, sends[0].values.result, sends[0].values.http_status, sends[0].values.target, sends[0].values.order], ['A-1', 'ok', 200, 'shop.example', id])
  db.update(ORDERS, id, { tracking: 'XY123' }, 'agent')
  await Promise.all(live.tick())
  assert.equal(calls.length, 1, 'a later change of the shipped row does not call again')
})

await ok('no address: the journal says « not set up »; a shop that keeps failing: three tries, then « failed » with the status', async () => {
  let tries = 0
  const { service, live } = fresh({ fetch: async () => { tries += 1; return { ok: false, status: 503 } }, sleep: async () => {} })
  const { feed } = live.setup({ shop: 'generic', lang: 'en' })
  const secret = secretOf(live, feed.id)
  const db = base(service)
  post(live, feed.id, { number: 'B-1' }, { 'x-hook-secret': secret })
  db.update(ORDERS, db.list(ORDERS)[0].id, { status: 'shipped' }, 'person')
  await Promise.all(live.tick())
  assert.equal(db.list(SENDS)[0].values.result, 'skipped')
  live.update({ id: feed.id, outboundUrl: 'https://shop.example/x' })
  post(live, feed.id, { number: 'B-2' }, { 'x-hook-secret': secret })
  db.update(ORDERS, db.list(ORDERS).find((r) => r.values.number === 'B-2').id, { status: 'shipped' }, 'agent')
  await Promise.all(live.tick())
  assert.equal(tries, 3)
  const failed = db.list(SENDS).find((r) => r.values.order_number === 'B-2').values
  assert.deepEqual([failed.result, failed.http_status], ['failed', 503])
})

// ---------------------------------------------------------------- over HTTP
const serve = async (live, service) => {
  const routes = new Map()
  const web = { register: (r) => { routes.set(r.path, r); return () => routes.delete(r.path) } }
  const off = mountLiveRoutes(web, live, (id) => { const r = service.byId(id); return r.ok ? r.db.fingerprint() : null })
  const server = createServer((req, res) => { const p = new URL(req.url, 'http://x').pathname; const r = routes.get(p); if (r === undefined) { res.writeHead(404); res.end() } else r.handler(req, res) })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  const signed = { origin: 'http://' + authority, cookie: sessionCookie(authority) }
  const call = (method, path, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, method, path, headers: { host: authority, ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers } }, (res) => { let t = ''; res.on('data', (d) => { t += d }); res.on('end', () => resolve({ status: res.statusCode, body: t ? JSON.parse(t) : null })) })
    req.on('error', reject)
    req.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body))
  })
  return { routes, port, authority, signed, call, close: () => { for (const o of off) o(); server.close() } }
}

await ok('routes: the public address writes with the secret alone; every other route needs the signed-in page', async () => {
  const { service, live } = fresh()
  const s = await serve(live, service)
  try {
    assert.equal(s.routes.get('/kybernos-db/feed').auth, 'anonymous')
    assert.equal(s.routes.get('/kybernos-db/live').auth, undefined)
    assert.equal((await s.call('GET', '/kybernos-db/live')).status, 401)
    assert.equal((await s.call('POST', '/kybernos-db/live', { body: { op: 'setup', shop: 'generic' }, headers: { origin: s.signed.origin } })).status, 401)
    assert.equal((await s.call('POST', '/kybernos-db/live', { body: { op: 'setup', shop: 'generic' }, headers: { ...s.signed, host: 'evil.example' } })).status, 403)
    const setup = await s.call('POST', '/kybernos-db/live', { body: { op: 'setup', shop: 'generic', lang: 'fr' }, headers: s.signed })
    assert.equal(setup.status, 200, JSON.stringify(setup.body))
    const id = setup.body.feed.id
    assert.equal((await s.call('GET', '/kybernos-db/live-secret?id=' + id)).status, 401)
    const secret = (await s.call('GET', '/kybernos-db/live-secret?id=' + id, { headers: s.signed })).body.secret
    assert.equal((await s.call('GET', '/kybernos-db/feed?id=' + id)).status, 405)
    assert.equal((await s.call('POST', '/kybernos-db/feed?id=' + id, { body: { number: 'H-1' } })).status, 401)
    const w = await s.call('POST', '/kybernos-db/feed?id=' + id, { body: { number: 'H-1', amount: 3 }, headers: { 'x-hook-secret': secret, host: 'shop-proxy.example' } })
    assert.equal(w.status, 201, 'the public address answers whatever the Host (a shop calls it through a proxy)')
    const big = await s.call('POST', '/kybernos-db/feed?id=' + id, { body: '{"number":"' + 'x'.repeat(300 * 1024) + '"}', headers: { 'x-hook-secret': secret } })
    assert.equal(big.status, 413)
    assert.equal((await s.call('POST', '/kybernos-db/live', { body: { op: 'drop' }, headers: s.signed })).status, 400)
    assert.equal((await s.call('POST', '/kybernos-db/live', { body: { op: 'test', id }, headers: s.signed })).status, 200)
    assert.equal(base(service).list(ORDERS).length, 2)
  } finally { s.close() }
})

await ok('the stream: signed-in only, and a row written by the feed reaches the page in less than a second', async () => {
  const { service, live } = fresh()
  const { feed } = live.setup({ shop: 'generic', lang: 'en' })
  const secret = secretOf(live, feed.id)
  const dbId = readBusiness(pathsOf(service.dir).business).db
  const s = await serve(live, service)
  try {
    assert.equal((await s.call('GET', '/kybernos-db/stream?db=' + dbId)).status, 401)
    assert.equal((await s.call('GET', '/kybernos-db/stream?db=nope', { headers: s.signed })).status, 404)
    const events = []
    let sentAt = 0
    const got = new Promise((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: s.port, path: '/kybernos-db/stream?db=' + dbId, headers: { host: s.authority, ...s.signed } }, (res) => {
        assert.equal(res.headers['content-type'], 'text/event-stream; charset=utf-8')
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          for (const block of chunk.split('\n\n')) { const m = /^event: (\w+)/m.exec(block); if (m) events.push(m[1]) }
          if (events.includes('hello') && sentAt === 0) { sentAt = Date.now(); post(live, feed.id, { number: 'S-1' }, { 'x-hook-secret': secret }) }
          if (events.includes('change')) { const ms = Date.now() - sentAt; req.destroy(); resolve(ms) }
        })
      })
      req.on('error', (e) => { if (events.includes('change')) return; reject(e) })
      req.end()
      setTimeout(() => reject(new Error('no change event within 3 s')), 3000).unref()
    })
    const ms = await got
    assert.ok(ms < 1000, 'the change arrived after ' + ms + ' ms')
  } finally { s.close() }
})

console.log('\n' + count + ' checks passed')
