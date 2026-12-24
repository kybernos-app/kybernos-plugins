#!/usr/bin/env node
// « Why this model » and the demo, driven for real (Auto Mode lot 6, 2026-12-18): « ▶ Watch Auto Mode in a chat » in the Auto Mode pane lists
// the recorded scenarios; one plays in a new chat marked « demo », with no model call. The demo bar sends the next question; the Session
// panel's Model row reads « Auto · <model> · why › » and opens « Why this model », turn by turn, with the return to model 1 for its warm cache.
// On a phone the pane takes the whole screen. Sandbox only: it refuses the real DSH (:3080).
//
//   source scripts/sandbox/env.sh && node scripts/check-why-demo-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-why-demo-live.mjs  phone, touch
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
const reload = async () => { await ev('location.reload(), 1'); await sleep(6000); if (!(await ev(`!!${seat}`))) await chooseWorkspace(page); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const why = `document.querySelector('[data-kb="why-pane"]')`
const bar = `document.querySelector('[data-kb="demo-bar"]')`
const answered = (n) => `document.querySelectorAll('[data-kb="demo-bar"]').length > 0 && (document.querySelector('[data-kb="demo-bar"]').innerText.indexOf('step ${n}/') >= 0 || document.querySelector('[data-kb="demo-bar"]').innerText.indexOf('étape ${n}/') >= 0)`
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  check('the demo lists three recorded scenarios', (await getJ('/kybernos-auto/demo?lang=en')).scenarios.length === 3)
  // The Auto Mode pane, its « Watch » link, a scenario.
  await openSeat()
  await click(`document.querySelector('[data-kb="model-seat-who-all"]')`, 'Auto for everything')
  if (MOBILE) await click(`document.querySelector('[data-kb="model-seat-mobile-details"]')`, 'Auto Mode settings')
  await waitFor(page, `!!${pane}`, 8000)
  await click(`document.querySelector('[data-kb="auto-pane-watch"]')`, 'watch')
  check('« ▶ Watch Auto Mode in a chat » opens the scenarios', await waitFor(page, `document.querySelectorAll('[data-kb^="auto-pane-demo-"]').length === 3`, 8000))
  await click(`document.querySelector('[data-kb="auto-pane-demo-dev-then-question"]')`, 'scenario')
  check('a new chat plays it: the first recorded answer, the bar says demo', await waitFor(page, answered(1), 40000) && /Redo the session panel/.test(await ev(`document.body.innerText`)) && /On it\. I read the panel/.test(await ev(`document.body.innerText`)), await ev(`(document.querySelector('[data-kb="demo-bar"]')||{}).innerText || document.body.innerText.slice(-300)`))
  check('...the picker is closed', !(await ev(`!!${menu}`)))
  await click(`document.querySelector('[data-kb="demo-bar-next"]')`, 'next')
  check('« Next question » sends the second one: the small model answers', await waitFor(page, answered(2), 30000) && /satellite positioning system/.test(await ev(`document.body.innerText`)))
  await click(`document.querySelector('[data-kb="demo-bar-next"]')`, 'next')
  check('...the third: back on the panel work', await waitFor(page, answered(3), 30000) && await waitFor(page, `!!document.querySelector('[data-kb="demo-bar-done"]')`, 5000))
  if (shots) await page.shot(join(shots, tag + '-demo-chat.png'))
  // The Session panel: the Model row (on a phone the panel is behind the header's button).
  if (MOBILE) {
    await click(`document.querySelector('[data-kb="demo-bar-why"]')`, 'why from the bar')
  } else {
    await waitFor(page, `!!document.querySelector('[data-kb="chat-metrics-why-m"]')`, 20000)
    check('the Session panel\'s Model row: « Auto · <model> · why »', /^Auto · Strong coder \(demo\) · why/.test(await ev(`document.querySelector('[data-kb="chat-metrics-why-m"]')?.innerText || ''`)), await ev(`document.querySelector('[data-kb="chat-metrics"]')?.innerText`))
    await click(`document.querySelector('[data-kb="chat-metrics-why-m"]')`, 'model row')
  }
  check('« Why this model » opens, marked demo, on the last turn', await waitFor(page, `!!${why}`, 8000) && /Q3 of 3/.test(await ev(`${why}.innerText`)) && await ev(`!!document.querySelector('[data-kb="why-demo"]')`))
  const t3 = await ev(`${why}.innerText`)
  check('...what Kaby read, the filters and the A list, the pick and its cost', /Kaby reads it/.test(t3) && /A recorded demo has no chart/.test(t3) && /Field\s*coding/.test(t3) && /12 models of the A list weighed/.test(t3) && /Strong coder \(demo\)/.test(t3) && /Estimated cost: \$3 \/ M tokens/.test(t3), t3)
  check('...the return to model 1 for its warm cache', /Back to model 1 \(Strong coder \(demo\)\) for its warm cache: 18900 tokens read from the cache/.test(t3), t3)
  if (shots) await page.shot(join(shots, tag + '-why-cache.png'))
  await click(`[...${why}.querySelectorAll('.kwy-nav button')][0]`, 'previous turn')
  const t2 = await ev(`${why}.innerText`)
  check('the previous turn: the small model, the cheapest good enough, no cache return', /Q2 of 3/.test(t2) && /Small fast model \(demo\)/.test(t2) && /The cheapest of the 6 models good enough/.test(t2) && !/warm cache/.test(t2), t2)
  if (MOBILE) check('on a phone the pane takes the whole screen', await ev(`(() => { const r = ${why}.getBoundingClientRect(); return r.left <= 1 && r.top <= 1 && r.width >= innerWidth - 1 && r.height >= innerHeight - 1 })()`), await ev(`JSON.stringify([${why}.getBoundingClientRect(), innerWidth, innerHeight, ${why}.parentElement.getBoundingClientRect(), getComputedStyle(${why}).marginLeft, getComputedStyle(${why}).width, getComputedStyle(${why}).maxWidth, getComputedStyle(${why}.parentElement).paddingLeft])`))
  else check('on a desktop the pane is a sheet on the right', await ev(`(() => { const r = ${why}.getBoundingClientRect(); return r.width <= 421 && Math.abs(r.right - innerWidth) < 2 })()`))
  await click(`document.querySelector('[data-kb="why-close"]')`, 'close')
  check('its × closes it', !(await ev(`!!${why}`)))
} catch (e) { console.log('ERROR', e.message); fails++; if (shots) { try { await page.shot(join(shots, tag + '-error.png')) } catch { /* no page */ } } } finally {
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
