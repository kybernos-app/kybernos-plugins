#!/usr/bin/env node
// The composer's model picker and Auto Mode, driven for real (Auto Mode lot 2, 2026-12-18): the « A » badge of each model row (orange: Auto Mode
// may use it; grey: never) toggles the list kybernos-auto routes among (`autoWhitelist`/`autoScope`), « Select all » / « Deselect all » act on
// the models shown and never empty the list, « A only » narrows the list, the chips filter it and, while Auto Mode is on, are its constraints.
// Sandbox only: it rewrites the Auto settings of the DSH it drives, so it refuses the real one (:3080). The sandbox needs connected models
// with no real key: start it with a placeholder, e.g. DEEPINFRA_API_KEY=test-not-a-real-key (no chat is sent, so no call is made).
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-auto-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-auto-live.mjs  phone, touch
//
// SHOTS=<folder> keeps the screenshots (none by default).
import { join } from 'node:path'
import { openLivePage, waitFor, chooseWorkspace } from './live-page.mjs'
if (/:3080$/.test(process.env.KB_HOST || '127.0.0.1:3080')) { console.error('refused: sandbox only (source scripts/sandbox/env.sh first)'); process.exit(3) }
const shots = process.env.SHOTS || ''
const W = Number(process.env.W || 1400), H = Number(process.env.H || 900), MOBILE = !!process.env.MOBILE
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const live = await openLivePage({ width: W, height: H })
const { page } = live
const ev = async (js) => { const r = await page.evalJs(js, 15000); if (r.err) throw new Error(r.err); return r.val }
const click = async (js, what) => {
  const pos = await ev(`(() => { const e = ${js}; if (!e) return null; e.scrollIntoView({block:'nearest', inline:'nearest'}); const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }) })()`)
  if (!pos) throw new Error('not found: ' + what)
  const { x, y } = JSON.parse(pos)
  if (MOBILE) { await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  await sleep(900)
}
let fails = 0
const check = (name, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  — ' + JSON.stringify(d))); if (!ok) fails++ }
const post = (path, body) => ev(`fetch(${JSON.stringify(path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.json()).then(j => JSON.stringify(j).slice(0, 300))`)
const seatState = async () => JSON.parse(await ev(`fetch('/kybernos-auto/seat', { cache: 'no-store' }).then(r => r.text())`))
const seat = `document.querySelector('[data-kb="model-seat"]')`
const menu = `document.querySelector('.kbmsl-v5')`
const rowsJs = `JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .model')].map(m => { const a = m.querySelector('[data-kb="model-seat-auto"]'); return { choice: m.querySelector('.pick').dataset.choice, a: a ? (a.disabled && !a.querySelector('.abadge.on') && a.getAttribute('aria-pressed') === 'false' && a.title.indexOf('cannot') >= 0 ? 'na' : a.getAttribute('aria-pressed')) : null } }))`
const rows = async () => JSON.parse(await ev(rowsJs))
const badge = (choice) => `[...document.querySelectorAll('.kbmsl-v5 .model')].find(m => m.querySelector('.pick').dataset.choice === ${JSON.stringify(choice)})?.querySelector('[data-kb="model-seat-auto"]')`
const count = () => ev(`document.querySelector('[data-kb="model-seat-auto-count"]')?.textContent || ''`)
const reload = async () => { await ev('location.reload(), 1'); await sleep(1800); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const cleOf = (choice) => { const [, owner, id] = JSON.parse(choice); return owner + '/' + id }
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  // A known start: every model, no constraint, no declared ZDR route.
  await post('/kybernos-auto/settings', { autoScope: 'all', autoWhitelist: [] })
  await post('/kybernos-auto/routing/settings', { routingFreeOnly: false, routingLocalOnlyAuto: false, routingZdrAll: false, routingEuOnly: false, routingZdr: [] })
  await reload(); await openSeat()
  const st0 = await seatState()
  check('the Auto host answers the picker (models known: ' + st0.models.length + ')', st0.ok === true && st0.models.length > 0, st0)
  const r0 = await rows()
  const known = r0.filter(r => r.a === 'true' || r.a === 'false')
  check('every model row has an « A » badge, a worker row none', r0.every(r => r.a !== null || JSON.parse(r.choice)[0] === 'worker'), r0.slice(0, 4))
  check('« all models »: every reachable model reads « A » on', known.length > 0 && known.every(r => r.a === 'true'), known.slice(0, 4))
  check('the line says how many are shown and how many are in Auto Mode', new RegExp('^' + r0.length + ' shown · ' + known.length + ' in Auto Mode$').test(await count()), await count())
  if (shots) await page.shot(join(shots, (MOBILE ? 'phone' : 'desktop') + '-auto-1.png'))
  // One click: out of Auto Mode, as a typed list of the others.
  const t = known[0].choice
  await click(badge(t), 'badge')
  const st1 = await seatState()
  check('a click on « A » leaves the model out (typed list, the others kept)', st1.scope === 'custom' && st1.whitelist.indexOf(cleOf(t)) < 0 && st1.whitelist.length === known.length - 1, { scope: st1.scope, n: st1.whitelist.length })
  check('the badge turns grey', (await rows()).find(r => r.choice === t).a === 'false')
  // « A only »
  await click(`document.querySelector('[data-kb="model-seat-a-only"]')`, 'a only')
  const r2 = await rows()
  check('« A only » shows only the models Auto Mode may use', r2.length === known.length - 1 && r2.every(r => r.a === 'true'), r2.length)
  await click(`document.querySelector('[data-kb="model-seat-a-only"]')`, 'a only off')
  await click(badge(t), 'badge back')
  check('a second click allows it again', (await seatState()).whitelist.indexOf(cleOf(t)) >= 0)
  // « Deselect all » on everything shown would empty the list: refused, said.
  await click(`document.querySelector('[data-kb="model-seat-deselect-all"]')`, 'deselect all')
  check('« Deselect all » never empties Auto Mode: refused with a reason', (await seatState()).whitelist.length === known.length && /at least one model/.test(await ev(`document.querySelector('[data-kb="model-seat-auto-err"]')?.textContent || ''`)))
  // On a search: only the models shown.
  const q = MOBILE ? 'glm' : 'qwen'
  await ev(`(() => { const i = document.querySelector('.kbmsl-v5 .kbmsl-q'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(q)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
  await sleep(500)
  const shown = (await rows()).filter(r => r.a === 'true').map(r => cleOf(r.choice))
  await click(`document.querySelector('[data-kb="model-seat-deselect-all"]')`, 'deselect shown')
  const st3 = await seatState()
  check('« Deselect all » removes only the models shown (' + shown.length + ' for « ' + q + ' »)', shown.length > 0 && shown.every(c => st3.whitelist.indexOf(c) < 0) && st3.whitelist.length === known.length - shown.length, { shown: shown.length, left: st3.whitelist.length })
  await click(`document.querySelector('[data-kb="model-seat-select-all"]')`, 'select shown')
  check('« Select all » puts them back', (await seatState()).whitelist.length === known.length)
  await ev(`(() => { const i = document.querySelector('.kbmsl-v5 .kbmsl-q'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ''); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`)
  await sleep(400)
  // A chip: one route declared zero-retention, the chip keeps only its models.
  const zroute = cleOf(t).split('/')[0]
  await post('/kybernos-auto/routing/settings', { routingZdr: [zroute] })
  const autoOn = await ev(`${menu}.dataset.autoEnabled === 'true'`)
  await reload(); await openSeat()
  await click(`document.querySelector('[data-kb="model-seat-chip-zdr"]')`, 'zdr chip')
  const r4 = await rows()
  const stz = await seatState()
  check('the ZDR chip keeps only the models of a zero-retention route', r4.length > 0 && r4.every(r => cleOf(r.choice).split('/')[0] === zroute), r4.slice(0, 3))
  check(autoOn ? 'Auto Mode on: the chip is also its rule (routingZdrAll)' : 'Auto Mode off: the chip only filters (no setting written)', autoOn ? stz.contraintes.zdr === true : stz.contraintes.zdr === false, stz.contraintes)
  if (shots) await page.shot(join(shots, (MOBILE ? 'phone' : 'desktop') + '-auto-2-chip.png'))
  await click(`document.querySelector('[data-kb="model-seat-chip-zdr"]')`, 'zdr chip off')
  check('the chip off brings the list back', (await rows()).length === r0.length && (await seatState()).contraintes.zdr === false)
  if (MOBILE) {
    const fits = await ev(`(() => { const m = document.querySelector('.kbmsl-v5 .model'); const a = m.querySelector('[data-kb="model-seat-auto"]').getBoundingClientRect(); const r = m.getBoundingClientRect(); return a.width >= 20 && a.right <= r.right + 0.5 })()`)
    check('on a phone the badge fits in the row', fits)
  }
  await post('/kybernos-auto/routing/settings', { routingZdr: [], routingZdrAll: false })
  await post('/kybernos-auto/settings', { autoScope: 'all', autoWhitelist: [] })
} catch (e) { console.log('ERROR', e.message); fails++ } finally { await live.close() }
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
