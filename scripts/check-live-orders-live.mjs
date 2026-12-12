#!/usr/bin/env node
// « Live orders » (kybernos-db/live) on the REAL GUI of a SANDBOX, end to end, as each of the three who touch an order:
//   the person    sets the feed up from « New app », saves the shop's key and the call back address, sends a test order, moves an order by dragging its card and from the drawer;
//   the shop      a real HTTP server here, which posts Shopify-signed orders to the sandbox's public address (and unsigned or badly signed ones) and receives the call back;
//   Kaby          the agent's write path (the store, actor « agent », from another process, as Kaby's tool does): the page must show it without a reload.
// Every step is read back from the host (records, the journal of calls) and the page (what is drawn), with the time a new order takes to appear.
//
//   source scripts/sandbox/env.sh && scripts/sandbox/start.sh && node scripts/check-live-orders-live.mjs [--shots <dir>]
//
// SANDBOX ONLY (exit 3 against :3080 or without a sandbox DSH_HOME). --shots <dir>: one PNG per state, kept outside git. Exit: 0 green, 1 a check failed, 3 not run.
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { cookieDeSession } from './cdp-lib.mjs'
import { openLivePage } from './live-page.mjs'
import { makeService } from '../packages/kybernos-db/agent/service.mjs'

const args = process.argv.slice(2)
const shotsDir = args.indexOf('--shots') >= 0 ? args[args.indexOf('--shots') + 1] : null
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })
const host = process.env.KB_HOST || ''
const dshHome = process.env.DSH_HOME || ''
if (host === '' || /:3080$/.test(host)) { console.error('○ not run: sandbox only. `source scripts/sandbox/env.sh` first'); process.exit(3) }
if (!dshHome.includes('.kybernos-sandbox')) { console.error('○ not run: DSH_HOME is not a sandbox\'s'); process.exit(3) }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => { if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 400))) } }
const cookie = cookieDeSession(host)
if (cookie === null) { console.error('○ not run: the sandbox\'s session secret is unreadable'); process.exit(3) }
const page_ = { cookie: cookie.nom + '=' + cookie.valeur, origin: 'http://' + host }
const get = async (path) => (await fetch('http://' + host + path, { headers: page_ })).json()
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100) } return last }
const st0 = await get('/kybernos-db/state').catch(() => null)
if (st0 === null || st0.ok !== true) { console.error('○ not run: the sandbox does not answer'); process.exit(3) }

// ── the test shop ──
const SHOP_KEY = 'shpss_e2e_' + Date.now().toString(36)
const calls = []
const shopServer = createServer((req, res) => {
  let t = ''
  req.on('data', (d) => { t += d })
  req.on('end', () => { calls.push({ path: req.url, headers: req.headers, body: t }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}') })
})
await new Promise((r) => shopServer.listen(0, '127.0.0.1', r))
const shopPort = shopServer.address().port
const signed = (body) => createHmac('sha256', SHOP_KEY).update(body).digest('base64')
const order = (n, total, extra = {}) => JSON.stringify({ id: 9000 + n, name: '#' + n, total_price: String(total), email: 'buyer' + n + '@example.com', customer: { first_name: 'Ana', last_name: 'Buyer ' + n }, line_items: [{ title: 'Mug « Kaby »', quantity: 2 }, { title: 'Tee-shirt', quantity: 1 }], created_at: new Date().toISOString(), ...extra })
let feedPath = ''
const shopPost = (body, headers) => fetch('http://' + host + feedPath, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-shopify-topic': 'orders/create', ...headers } })

const live = await openLivePage({ width: 1440, height: 900 }).catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
const { page } = live
await page.send('Runtime.enable', {})
const ev = async (js, ms) => { const r = await page.evalJs(js, ms || 10000); return r.err ? { err: r.err } : r.val }
const shot = async (name) => { if (shotsDir !== null) { try { await page.shot(join(shotsDir, name + '.png')) } catch (e) { console.log('     (no screenshot ' + name + ')') } } }
const kb = (name, extra = '') => `[data-kb="${name}"]${extra}`
const count = (sel) => ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
const exists = async (sel) => (await count(sel)) > 0
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e === null) return null; e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, shown: r.width > 0 && r.height > 0 } })()`)
const click = async (sel, wait = 350) => {
  const r = await rect(sel)
  if (r === null || r.err || r.shown !== true) return false
  const x = r.x + r.w / 2
  const y = r.y + r.h / 2
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await sleep(wait)
  return true
}
const type = async (sel, s) => { await ev(`document.querySelector(${JSON.stringify(sel)}).focus()`); await page.send('Input.insertText', { text: s }); await sleep(200) }
const cardOf = (n) => `[data-kb="tables-card"][data-id="${n}"]`
const cardIdByTitle = (title) => ev(`(() => { const e = [...document.querySelectorAll('[data-kb="tables-card"]')].find((c) => c.querySelector('.kbtb-bt') && c.querySelector('.kbtb-bt').textContent.trim() === ${JSON.stringify(title)}); return e ? e.getAttribute('data-id') : null })()`)
const columnOf = (id) => ev(`(() => { const c = document.querySelector('[data-kb="tables-card"][data-id="${id}"]'); return c ? c.closest('.kbtb-col').getAttribute('data-col') : null })()`)
await ev(`window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(String(e.message))); window.addEventListener('unhandledrejection', (e) => window.__errs.push(String(e.reason))); 1`)

let dbId = ''
const records = async (object) => (await get('/kybernos-db/records?db=' + dbId + '&object=' + object)).records || []
const rowOf = async (num) => (await records('live_orders')).find((r) => r.values.number === num)

try {
  console.log('── the person sets the feed up ──')
  await sleep(2500)
  check('the Apps page opens', (await page.evalJs("window.__KB_OPEN__({ view: 'tables' }) === true", 8000)).val === true && (await until(() => exists(kb('apps-new')), 8000)) === true)
  check('« New app » offers « Live orders » under « Connected live »', (await click(kb('apps-new'))) && (await until(() => exists(kb('apps-live-orders')), 5000)) === true)
  await shot('01-new-app-live-card')
  check('the card opens the setup: four shops, Shopify chosen and marked recommended', (await click(kb('apps-live-orders'))) && (await until(() => exists(kb('live-shops')), 4000)) === true && (await count(kb('live-shop'))) === 4 && (await ev(`document.querySelector('[data-shop="shopify"]').checked`)) === true)
  await shot('02-setup-dialog')
  check('Create makes the tables and opens the orders board behind the feed settings', (await click(kb('live-create'), 800)) && (await until(() => exists(kb('live-url')), 8000)) === true && (await until(() => exists(kb('tables-board')), 6000)) === true)
  const url = await ev(`document.querySelector('[data-kb="live-url"]').value`)
  feedPath = typeof url === 'string' ? url.replace(/^https?:\/\/[^/]+/, '') : ''
  check('the address is this computer\'s public route, and the page says it only answers here', /^\/kybernos-db\/feed\?id=fd_[a-z0-9]{20}$/.test(feedPath) && (await exists(kb('live-local-note'))), url)
  const st = await get('/kybernos-db/state')
  const base = st.dbs.find((d) => d.objects.some((o) => o.key === 'live_orders'))
  dbId = base ? base.id : ''
  check('« My business » holds the Orders and Calls to the shop tables', base !== undefined && base.objects.some((o) => o.key === 'live_orders_sends'), st.dbs.map((d) => d.name))
  await type(kb('live-key'), SHOP_KEY)
  check('the shop\'s key is saved, then never shown again', (await click(kb('live-key-save'), 600)) && /✓/.test(String(await ev(`document.querySelector('[data-kb="live-key-state"]').textContent`))) && (await ev(`document.querySelector('[data-kb="live-key"]').value`)) === '' && !JSON.stringify(await get('/kybernos-db/live')).includes(SHOP_KEY))
  await type(kb('live-out-url'), 'http://127.0.0.1:' + shopPort + '/kybernos/shipped')
  await type(kb('live-out-token'), 'tok_e2e')
  check('the call back address and token are saved', (await click(kb('live-out-save'), 600)) && /enregistr|saved/i.test(String(await ev(`(document.querySelector('[data-kb="live-msg"]') || {}).textContent`))))
  check('« Send a test order » lands a row through the public path', (await click(kb('live-test'), 900)) && (await until(async () => (await records('live_orders')).some((r) => /^TEST-/.test(r.values.number)), 4000)) === true)
  await shot('03-feed-settings')
  await click(kb('live-close'), 500)
  check('the strip says live, today\'s count and total', (await until(async () => /1/.test(String(await ev(`(document.querySelector('[data-kb="live-today"]') || {}).textContent`))), 4000)) === true && (await ev(`document.querySelector('[data-kb="live-strip"]').getAttribute('data-state')`)) === 'on')
  await shot('04-board-test-order')

  console.log('── the shop sends orders ──')
  const secret = (await get('/kybernos-db/live-secret?id=' + feedPath.split('=')[1])).secret
  const bad1 = await shopPost(order(1001, '19.90'), {})
  const bad2 = await shopPost(order(1001, '19.90'), { 'x-shopify-hmac-sha256': signed(order(1001, '99')) })
  check('unsigned and badly signed orders get 401 and write nothing', bad1.status === 401 && bad2.status === 401 && (await rowOf('#1001')) === undefined)
  const body = order(1001, '19.90')
  const t0 = Date.now()
  const r1 = await shopPost(body, { 'x-shopify-hmac-sha256': signed(body) })
  const seen = await until(() => cardIdByTitle('#1001'), 3000)
  const ms = Date.now() - t0
  check('a Shopify-signed order answers 201 and its card is on the board in under 1.5 s (' + ms + ' ms)', r1.status === 201 && typeof seen === 'string' && ms < 1500)
  check('it sits in « New », with its amount, and the customer is a contact found by e-mail', (await columnOf(seen)) === 'new' && (await rowOf('#1001')).values.amount === 19.9 && typeof (await rowOf('#1001')).values.customer === 'string')
  const body2 = order(1001, '24.90')
  const r2 = await shopPost(body2, { 'x-shopify-hmac-sha256': signed(body2) })
  check('the same order again updates the row: still one card, new amount', r2.status === 200 && (await until(async () => (await rowOf('#1001')).values.amount === 24.9, 3000)) === true && (await count(kb('tables-card'))) === 2)
  for (const n of [1002, 1003]) { const b = order(n, n === 1002 ? '8' : '120.5'); await shopPost(b, { 'x-shopify-hmac-sha256': signed(b) }) }
  await until(async () => (await count(kb('tables-card'))) === 4, 3000)
  await sleep(400)
  await shot('05-board-four-orders')

  console.log('── the person moves an order ──')
  const id1001 = (await rowOf('#1001')).id
  // a real drag: the browser's own drag and drop, intercepted and replayed at the target column (CDP Input.setInterceptDrags)
  await page.send('Input.setInterceptDrags', { enabled: true })
  let dragData = null
  page.on('Input.dragIntercepted', (p) => { dragData = p.data })
  const from = await rect(cardOf(id1001))
  const to = await rect('.kbtb-col[data-col="shipped"]')
  const fx = from.x + from.w / 2; const fy = from.y + from.h / 2; const tx = to.x + to.w / 2; const ty = to.y + 60
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fx, y: fy })
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: fx, y: fy, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 6; i++) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: fx + (tx - fx) * i / 6, y: fy + (ty - fy) * i / 6, button: 'left', buttons: 1 })
  await until(async () => dragData !== null, 2000)
  let dragged = false
  if (dragData !== null) {
    for (const type2 of ['dragEnter', 'dragOver']) await page.send('Input.dispatchDragEvent', { type: type2, x: tx, y: ty, data: dragData })
    await sleep(150)
    await shot('06-drag-over')
    await page.send('Input.dispatchDragEvent', { type: 'drop', x: tx, y: ty, data: dragData })
    dragged = true
  }
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: tx, y: ty, button: 'left', clickCount: 1 })
  await page.send('Input.setInterceptDrags', { enabled: false })
  check('dragging the card of #1001 onto « Shipped » moves it (real browser drag and drop)', dragged && (await until(async () => (await rowOf('#1001')).values.status === 'shipped', 3000)) === true && (await until(async () => (await columnOf(id1001)) === 'shipped', 2000)) === true)
  check('a toast says the shop is told, with Undo', (await until(async () => /prévenue|told/.test(String(await ev(`(document.querySelector('[data-kb="tables-toast"]') || {}).textContent`))), 3000)) === true && (await exists(kb('tables-toast-action'))))
  const call = await until(() => calls.find((c) => c.path === '/kybernos/shipped'), 4000)
  check('the shop receives one POST, signed with the feed\'s secret, with the bearer token and the order', call !== undefined && call.headers['x-kybernos-signature'] === 'sha256=' + createHmac('sha256', secret).update(call.body).digest('hex') && call.headers.authorization === 'Bearer tok_e2e' && JSON.parse(call.body).order.number === '#1001')
  const sends = await until(async () => { const l = await records('live_orders_sends'); return l.length > 0 ? l : null }, 4000)
  check('the call is a row of « Calls to the shop »: Delivered, HTTP 200', Array.isArray(sends) && sends[0].values.order_number === '#1001' && sends[0].values.result === 'ok' && sends[0].values.http_status === 200)
  await shot('07-shipped')
  const id1002 = (await rowOf('#1002')).id
  check('from the drawer, the status buttons move #1002 to « Prepared » (the keyboard\'s way)', (await click(cardOf(id1002) + ' .kbtb-bt', 600)) && (await until(() => exists(kb('live-move')), 3000)) === true && (await click(kb('live-move-to', '[data-to="prepared"]'), 700)) && (await until(async () => (await rowOf('#1002')).values.status === 'prepared', 3000)) === true)
  await shot('08-drawer-status')
  await click(kb('tables-drawer-close'))
  check('« Prepared » calls nobody', (await sleep(1500), calls.length === 1))

  console.log('── Kaby writes, the page follows ──')
  const svc = makeService({ dir: join(dshHome, 'kybernos', 'kybernos-db', 'dbs') })
  const id1003 = (await rowOf('#1003')).id
  const k0 = Date.now()
  const w = svc.byId(dbId).db.update('live_orders', id1003, { status: 'shipped', tracking: 'LP-778899' }, 'agent')
  const moved = await until(async () => (await columnOf(id1003)) === 'shipped', 3000)
  check('Kaby\'s write (actor « agent », another process) shows on the board with no reload in under 1.5 s (' + (Date.now() - k0) + ' ms)', w.ok === true && moved === true && Date.now() - k0 < 1500)
  check('and the shop is told about #1003 too', (await until(() => calls.some((c) => JSON.parse(c.body).order.number === '#1003'), 4000)) === true)
  svc.close()

  console.log('── the rest ──')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 900, deviceScaleFactor: 1, mobile: false })
  await sleep(600)
  await shot('09-narrow')
  check('narrow (640 px): the page does not scroll sideways', (await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0)
  await page.send('Emulation.clearDeviceMetricsOverride', {})
  await sleep(300)
  check('the journal tab shows the calls', (await click(kb('tables-tab', '[data-object="live_orders_sends"]'), 900)) && /#1001/.test(String(await ev('document.body.innerText'))))
  await shot('10-journal')
  const errs = await ev('window.__errs')
  check('no error in the page', Array.isArray(errs) && errs.length === 0, errs)
} finally {
  await live.close()
  shopServer.close()
}
console.log('\n' + pass + ' passed, ' + fail + ' failed')
process.exit(fail === 0 ? 0 : 1)
