#!/usr/bin/env node
// « Who picks the models? », driven for real (2026-12-23): the three choices (Auto for everything / My model, Auto for tasks / My model for
// everything), written only by Confirm (`routingTasks`, and Auto Mode on or off for the chat), the words of the message bar, the filters that
// filter the list, the « Usage » panel, and the question asked when leaving with something not confirmed.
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
const visible = (js) => ev(`(() => { const e = ${js}; if (!e) return false; const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 10 && r.height > 10 && s.visibility !== 'hidden' && s.display !== 'none' })()`)
// A chat that was never started can lose its workspace a few seconds after a reload: pick it again.
const reload = async () => { await ev('location.reload(), 1'); await sleep(6000); if (!(await ev(`!!${seat}`))) await chooseWorkspace(page); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const Q = (k) => `document.querySelector('[data-kb="model-seat-${k}"]')`
const checked = (k) => ev(`${Q('who-' + k)}?.getAttribute('aria-checked') === 'true'`)
const who = () => ev(`${seat}.dataset.who`)
const tasks = async () => (await getJ('/kybernos-auto/routing')).reglages.taches
const before = await getJ('/kybernos-auto/routing').then(j => j.reglages || {}).catch(() => ({}))
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  await post('/kybernos-auto/routing/settings', { routingTasks: 'same' })
  await reload(); await openSeat()
  await click(Q('who-tasks'), 'My model, Auto for tasks')
  check('a choice is a draft: chosen on screen, nothing written', await checked('tasks') && (await tasks()) === 'same')
  if (shots) await page.shot(join(shots, tag + '-who.png'))
  await click(Q('close'), 'close')
  check('leaving with something not confirmed asks first', await ev(`!!${Q('ask')}`) && await ev(`!!${menu}`))
  if (shots) await page.shot(join(shots, tag + '-ask.png'))
  await click(Q('ask-leave'), 'leave without changing')
  check('« Leave without changing » closes and writes nothing', !(await ev(`!!${menu}`)) && (await tasks()) === 'same')
  await openSeat(); await click(Q('close'), 'close')
  check('leaving with nothing changed asks nothing', !(await ev(`!!${menu}`)))
  for (const [k, expected, word] of [['tasks', 'auto', /Tasks: Auto|Tâches : Auto/], ['same', 'same', /orchestrator \+ tasks|orchestrateur \+ tâches/], ['all', 'same', /Auto Mode/]]) {
    await openSeat(); await click(Q('who-' + k), k); await click(Q('confirm'), 'confirm'); await sleep(900)
    check('« ' + k + ' » confirmed: closed, written, said in the message bar', !(await ev(`!!${menu}`)) && (await tasks()) === expected && (await who()) === k && word.test(await ev(`${seat}.textContent`)), [await tasks(), await who(), await ev(`${seat}.textContent`)])
  }
  await openSeat()
  const count = async () => Number((await ev(`${Q('auto-count')}.innerText`)).match(/^\d+/)[0])
  const total = await count(), zdr = Number(await ev(`${Q('chip-zdr')}.querySelector('.n').textContent`))
  await click(Q('chip-zdr'), 'No data kept')
  check('a filter filters the list to the number it says, also in full Auto Mode', (await count()) === zdr && zdr <= total && (await getJ('/kybernos-auto/routing')).reglages.zdrTout !== true, [await count(), zdr, total])
  await click(Q('chip-zdr'), 'No data kept off')
  await click(Q('usage-button'), 'Usage')
  check('« Usage » opens its panel', await visible(Q('usage')))
  check('the touch targets are big enough on this screen', await ev(`[...document.querySelectorAll('.kbmsl-v5 .modes button')].every(b => b.getBoundingClientRect().height >= ${MOBILE ? 44 : 26})`))
} catch (e) { console.log('ERROR', e.message); fails++; if (shots) { try { await page.shot(join(shots, tag + '-error.png')) } catch { /* no page */ } } } finally {
  try { await post('/kybernos-auto/routing/settings', { routingTasks: before.taches === 'auto' ? 'auto' : 'same' }) } catch { /* the page is gone */ }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
