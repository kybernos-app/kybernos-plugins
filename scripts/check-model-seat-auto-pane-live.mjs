#!/usr/bin/env node
// The picker's « Auto Mode settings » pane, driven for real (Auto Mode lot 3, 2026-12-18): with the Auto Mode row as the choice, the right side
// shows the two levels, the summary sentence, the scope (« This chat » not offered yet), the « Kaby leans to » triangle with its presets, the
// decision model, « From memory » (read only) and « Use Auto Mode »; the old Mode / Sensitive data / paid image / Chat fallback are not there.
// The sliders button of the Auto Mode row opens it too, on a phone as a full screen with a way back.
// Sandbox only: it changes the routing settings of the DSH it drives (and puts them back), so it refuses the real one (:3080). Start the
// sandbox with a placeholder key for connected models, e.g. DEEPINFRA_API_KEY=test-not-a-real-key (no chat is sent, so no call is made).
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-auto-pane-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-auto-pane-live.mjs  phone, touch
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
const getJ = async (path) => JSON.parse(await ev(`fetch(${JSON.stringify(path)}, { cache: 'no-store' }).then(r => r.text())`))
const seat = `document.querySelector('[data-kb="model-seat"]')`
const menu = `document.querySelector('.kbmsl-v5')`
const pane = `document.querySelector('[data-kb="model-seat-auto-pane"]')`
const visible = (js) => ev(`(() => { const e = ${js}; if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 40 && r.height > 24 && s.visibility !== 'hidden' && s.display !== 'none' })()`)
const paneText = () => ev(`${pane}?.innerText || ''`)
const reload = async () => { await ev('location.reload(), 1'); await sleep(1800); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const autoOn = () => ev(`${menu}?.dataset.autoEnabled === 'true'`)
const before = await getJ('/kybernos-auto/routing').then(j => j.reglages || {}).catch(() => ({}))
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  await post('/kybernos-auto/settings', { autoScope: 'all', autoWhitelist: [] })
  await post('/kybernos-auto/routing/settings', { routingFreeOnly: false, routingLocalOnlyAuto: false, routingZdrAll: false, routingEuOnly: false, routingTriangle: [34, 33, 33] })
  await reload(); await openSeat()
  // Auto Mode as the choice of this chat: a click on its row (the menu closes), then open again.
  if (!(await autoOn())) { await click(`document.querySelector('[data-kb="auto-chip-toggle"]')`, 'auto row'); await sleep(600); await openSeat() }
  check('Auto Mode is the choice of this chat', await autoOn())
  if (MOBILE) {
    check('on a phone the list comes first, the pane waits', !(await visible(pane)) && await visible(`document.querySelector('.kbmsl-v5 .model')`))
    await click(`document.querySelector('[data-kb="auto-open-settings"]')`, 'auto sliders')
  }
  await waitFor(page, `!!${pane}`, 8000)
  check('the right side is « Auto Mode settings »', await visible(pane) && /Auto Mode settings/.test(await paneText()), (await paneText()).slice(0, 80))
  await waitFor(page, `!!document.querySelector('[data-kb="auto-pane-decider"] select')`, 8000)
  const txt = await paneText()
  check('the two levels, numbered: main chat, tasks', await ev(`${pane}.querySelectorAll('[data-kb="auto-pane-levels"] li').length`) === 2 && /Main chat/.test(txt) && /Tasks/.test(txt))
  const st = await getJ('/kybernos-auto/seat')
  const n = new Set(st.whitelist.filter(c => st.models.some(m => m.cle === c))).size
  const sum = await ev(`document.querySelector('[data-kb="auto-pane-summary"]').textContent`)
  check('the sentence counts the « A » models the routing can reach and says where it leans', new RegExp('^Auto Mode picks among ' + n + ' models? with the A badge, and leans to balanced\\. For every chat\\.$').test(sum), sum)
  check('« This chat » is not offered yet (said in its tooltip); every chat is', await ev(`(() => { const c = document.querySelector('[data-kb="auto-pane-scope-chat"]'); const a = document.querySelector('[data-kb="auto-pane-scope-all"]'); return c.disabled && /Not yet/.test(c.title) && a.getAttribute('aria-checked') === 'true' })()`))
  check('the triangle of AI Routing is there, with Better, Balanced, Cheaper, Faster', await ev(`!!${pane}.querySelector('[data-kb="routing-triangle"] svg')`) && await ev(`['better','balanced','cheaper','faster'].every(k => !!document.querySelector('[data-kb="auto-pane-lean-' + k + '"]'))`))
  await click(`document.querySelector('[data-kb="auto-pane-lean-cheaper"]')`, 'cheaper')
  const tri = (await getJ('/kybernos-auto/routing')).reglages.triangle
  check('« Cheaper » writes the routing triangle', Array.isArray(tri) && tri.join() === '10,80,10', tri)
  check('...and the sentence follows', /leans to cheaper\./.test(await ev(`document.querySelector('[data-kb="auto-pane-summary"]').textContent`)))
  check('the decision model is a menu of the routing\'s own choices', await ev(`document.querySelector('[data-kb="auto-pane-decider"] select').options.length`) >= 1)
  await click(`document.querySelector('[data-kb="auto-pane-i-decider"]')`, 'decider info')
  check('its ⓘ explains it', /reads each message first/.test(await paneText()))
  check('« From memory »: the routing notes, or « No routing notes yet », and « Open Memory »', /From memory/.test(await paneText()) && await ev(`!!document.querySelector('[data-kb="auto-pane-memory"] li') || !!document.querySelector('[data-kb="auto-pane-memory-empty"]')`) && await ev(`!!document.querySelector('[data-kb="auto-pane-open-memory"]')`))
  check('« ▶ Watch Auto Mode in a chat » is shown (lot 6; scripts/check-why-demo-live.mjs plays it)', await ev(`!!document.querySelector('[data-kb="auto-pane-watch"]')`))
  check('no Mode, Sensitive data, paid image or Chat fallback in the pane', !/Sensitive data|Private data|paid image|Chat fallback|Best answer|Free first/.test(await paneText()), await paneText())
  check('« Use Auto Mode » at the bottom', await visible(`document.querySelector('[data-kb="auto-pane-use"]')`))
  if (shots) {
    await ev(`(() => { const d = ${pane}; d.scrollTop = d.scrollHeight; return 1 })()`); await sleep(300)
    await page.shot(join(shots, (MOBILE ? 'phone' : 'desktop') + '-pane-bottom.png'))
    await ev(`(() => { const d = ${pane}; d.scrollTop = 0; return 1 })()`); await sleep(300)
    await page.shot(join(shots, (MOBILE ? 'phone' : 'desktop') + '-pane.png'))
  }
  if (MOBILE) {
    await click(`document.querySelector('[data-kb="model-seat-auto-pane-back"]')`, 'back')
    check('the way back shows the list again', !(await visible(pane)) && await visible(`document.querySelector('.kbmsl-v5 .model')`))
  }
  // Another model as the choice, then « Use Auto Mode » from the sliders button.
  const plain = await ev(`(() => { const rows = [...document.querySelectorAll('.kbmsl-v5 .model .pick')]; return rows.length ? rows[rows.length - 1].dataset.choice : '' })()`)
  await click(`[...document.querySelectorAll('.kbmsl-v5 .model .pick')].find(b => b.dataset.choice === ${JSON.stringify(plain)})`, 'a model')
  if (await ev(`!!document.querySelector('[data-kb="model-seat-confirm"]')`)) await click(`document.querySelector('[data-kb="model-seat-confirm"]')`, 'confirm')
  await sleep(800); await openSeat()
  check('a model picked by hand: Auto Mode is no longer the choice', !(await autoOn()))
  check('...and the right side is not the Auto Mode pane', !(await visible(pane)))
  await click(`document.querySelector('[data-kb="auto-open-settings"]')`, 'auto sliders')
  check('the sliders button of the Auto Mode row opens the pane', await waitFor(page, `!!${pane}`, 6000) && await visible(pane))
  await click(`document.querySelector('[data-kb="auto-pane-use"]')`, 'use auto')
  await sleep(800)
  check('« Use Auto Mode » makes Auto Mode the choice and closes the picker', !(await ev(`!!${menu}`)))
  await openSeat()
  check('open again: Auto Mode is the choice', await autoOn())
} catch (e) { console.log('ERROR', e.message); fails++ } finally {
  try { await post('/kybernos-auto/routing/settings', { routingTriangle: Array.isArray(before.triangle) ? before.triangle : [34, 33, 33] }) } catch { /* the page is gone */ }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
