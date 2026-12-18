#!/usr/bin/env node
// « Who picks the models », driven for real (Auto Mode lot 5, 2026-12-18): with a model picked by hand, the detail pane shows « 1 · Main chat »
// with the model and its level, and « 2 · Tasks · subagents and teams » with Auto Mode / Same as main chat and an i; the choice is written to
// the routing settings (`routingTasks`). With Auto Mode as the chat's choice, that choice is not shown (the Auto Mode pane says the two levels).
// Sandbox only: it changes `routingTasks` and puts it back; it refuses the real DSH (:3080).
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-tasks-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-tasks-live.mjs  phone, touch
//
// SHOTS=<folder> keeps the screenshots (none by default).
import { join } from 'node:path'
import { openLivePage, waitFor, chooseWorkspace } from './live-page.mjs'
if (/:3080$/.test(process.env.KB_HOST || '127.0.0.1:3080')) { console.error('refused: sandbox only (source scripts/sandbox/env.sh first)'); process.exit(3) }
const shots = process.env.SHOTS || ''
const W = Number(process.env.W || 1400), H = Number(process.env.H || 900), MOBILE = !!process.env.MOBILE
const tag = MOBILE ? 'phone' : 'desktop'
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
const post = async (path, body) => JSON.parse(await ev(`fetch(${JSON.stringify(path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.text())`))
const getJ = async (path) => JSON.parse(await ev(`fetch(${JSON.stringify(path)}, { cache: 'no-store' }).then(r => r.text())`))
const seat = `document.querySelector('[data-kb="model-seat"]')`
const menu = `document.querySelector('.kbmsl-v5')`
const pane = `document.querySelector('[data-kb="model-seat-auto-pane"]')`
const visible = (js) => ev(`(() => { const e = ${js}; if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 10 && r.height > 10 && s.visibility !== 'hidden' && s.display !== 'none' })()`)
const reload = async () => { await ev('location.reload(), 1'); await sleep(1800); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const autoOn = () => ev(`${menu}?.dataset.autoEnabled === 'true'`)
const who = `document.querySelector('[data-kb="model-seat-who"]')`
const before = await getJ('/kybernos-auto/routing').then(j => j.reglages || {}).catch(() => ({}))
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  await post('/kybernos-auto/routing/settings', { routingTasks: 'same' })
  await reload(); await openSeat()
  // Auto Mode as the chat's choice: no « Tasks » choice anywhere.
  if (!(await autoOn())) { await click(`document.querySelector('[data-kb="auto-chip-toggle"]')`, 'auto row'); await sleep(600); await openSeat() }
  check('a chat on Auto Mode: no « Tasks » choice, the pane says the two levels', !(await ev(`!!${who}`)) && (MOBILE || /Tasks/.test(await ev(`document.querySelector('[data-kb="model-seat-auto-pane"]')?.innerText || ''`))))
  // A model picked by hand (its detail, before confirming).
  const row = await ev(`(() => { const rows = [...document.querySelectorAll('.kbmsl-v5 .model .pick')]; return rows.length ? rows[Math.min(3, rows.length - 1)].dataset.choice : '' })()`)
  await click(`[...document.querySelectorAll('.kbmsl-v5 .model .pick')].find(b => b.dataset.choice === ${JSON.stringify(row)})`, 'a model')
  // A model with no thinking level is taken at once and the picker closes: opened again, the detail is that model's.
  await sleep(600)
  if (!(await ev(`!!${menu}`))) await openSeat()
  await waitFor(page, `!!${who}`, 6000)
  // On a phone the list comes first: the detail opens from the footer.
  if (MOBILE && !(await visible(who))) { await click(`document.querySelector('.kbmsl-v5 .foot .mobileEdit')`, 'details'); await waitFor(page, `!!${who}`, 6000) }
  check('a model picked by hand: the detail shows « 1 · Main chat » with the model and its level', await visible(who) && /Main chat · .+/.test(await ev(`document.querySelector('[data-kb="model-seat-who-main"]').innerText`)), await ev(`document.querySelector('[data-kb="model-seat-who-main"]')?.innerText`))
  check('...« 2 · Tasks · subagents and teams », « Same as main chat » chosen (the default)', /Tasks · subagents and teams/.test(await ev(`${who}.innerText`)) && await ev(`document.querySelector('[data-kb="model-seat-who-same"]').getAttribute('aria-checked') === 'true'`))
  await click(`document.querySelector('[data-kb="model-seat-who-i"]')`, 'i')
  check('its i explains the two choices', /Same as main chat: the tasks run on this model/.test(await ev(`document.querySelector('[data-kb="model-seat-who-tip"]')?.innerText || ''`)))
  check('no example helpers in the real pane', !/Researcher|Coder|Tester|example/i.test(await ev(`${who}.innerText`)))
  if (shots) { await ev(`${who}.scrollIntoView({ block: 'center' }), 1`); await sleep(300); await page.shot(join(shots, tag + '-tasks.png')) }
  await click(`document.querySelector('[data-kb="model-seat-who-auto"]')`, 'Auto Mode for tasks')
  await sleep(500)
  check('« Auto Mode » is written to the routing settings', (await getJ('/kybernos-auto/routing')).reglages.taches === 'auto' && await ev(`document.querySelector('[data-kb="model-seat-who-auto"]').getAttribute('aria-checked') === 'true'`))
  await click(`document.querySelector('[data-kb="model-seat-who-same"]')`, 'Same for tasks')
  await sleep(500)
  check('« Same as main chat » puts it back', (await getJ('/kybernos-auto/routing')).reglages.taches === 'same')
  check('the touch targets are big enough on this screen', await ev(`[...document.querySelectorAll('[data-kb="model-seat-who-tasks"] button')].every(b => b.getBoundingClientRect().height >= ${MOBILE ? 40 : 26})`))
} catch (e) { console.log('ERROR', e.message); fails++; if (shots) { try { await page.shot(join(shots, tag + '-error.png')) } catch { /* no page */ } } } finally {
  try { await post('/kybernos-auto/routing/settings', { routingTasks: before.taches === 'auto' ? 'auto' : 'same' }) } catch { /* the page is gone */ }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
