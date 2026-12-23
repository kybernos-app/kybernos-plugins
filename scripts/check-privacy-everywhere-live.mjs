// A #privacy note holds everywhere, driven for real (Auto Mode lot 5, owner decision 2026-12-18 « Oui, partout »): with a cloud model picked
// by hand and Auto Mode off, a message with patient data is not sent; the chat reads why and which models fit. A message without such data
// goes to the model as usual (on the sandbox its fake key fails: what counts is that nothing was held).
// Sandbox only: it adds one lesson to the sandbox's `default` team and deletes it at the end; it refuses the real DSH (:3080).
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
const autoOn = () => ev(`document.querySelector('[data-kb="model-seat-who-all"]')?.getAttribute('aria-checked') === 'true'`)
const newChat = `[...document.querySelectorAll('button, a, [role=button]')].find(b => b.getBoundingClientRect().width > 0 && /^(New chat|Nouveau chat)$/.test((b.innerText || b.getAttribute('aria-label') || '').trim()))`
const PRIV = 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.'
const made = []
const held = `document.body.innerText.split('nothing was sent to').length - 1`
const typeAndSend = async (text) => {
  const at = await ev(`(() => { const t = document.querySelector('[data-slot=main] textarea, [data-slot=main] [contenteditable="true"], textarea, [contenteditable="true"]'); if (!t) return null; t.focus(); const r = t.getBoundingClientRect(); return JSON.stringify({ x: r.left + 40, y: r.top + 20 }) })()`)
  if (typeof at !== 'string') throw new Error('no composer')
  const { x, y } = JSON.parse(at)
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await sleep(200)
  await page.send('Input.insertText', { text })
  await sleep(300)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
}
const before = await getJ('/kybernos-auto/routing').then(j => j.reglages || {}).catch(() => ({}))
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  const r = await post('/kybernos-memory/lessons/add', { kyber: 'default', text: PRIV, tags: ['privacy'] })
  if (r.ok === true && r.lesson) made.push(r.lesson.id)
  check('a #privacy note is in the memory', made.length === 1)
  // A cloud model picked by hand, Auto Mode off, in a new chat (the page may open on a chat of another check).
  await reload()
  if (MOBILE) { await click(`document.querySelector('.kbmob-menu')`, 'menu'); await sleep(800) }
  await click(newChat, 'new chat')
  await sleep(1500)
  await openSeat()
  if (await autoOn()) { await click(`document.querySelector('[data-kb="model-seat-who-same"]')`, 'My model for everything'); await click(`document.querySelector('[data-kb="model-seat-confirm"]')`, 'confirm'); await sleep(600); await openSeat() }
  const pickByHand = async () => {
  const row = await ev(`(() => { const rows = [...document.querySelectorAll('.kbmsl-v5 .model .pick')].filter(b => /deepinfra|gpt-oss/i.test(b.dataset.choice || '') && !/bge|embed|rerank/i.test(b.dataset.choice || '')); const d = rows.find(b => /deepinfra.*gpt-oss/i.test(b.dataset.choice || '')); return d ? d.dataset.choice : (rows.length ? rows[0].dataset.choice : '') })()`)
  await click(`[...document.querySelectorAll('.kbmsl-v5 .model .pick')].find(b => b.dataset.choice === ${JSON.stringify(row)})`, 'a cloud model')
  await sleep(600)
  if (await ev(`!!${menu}`)) { const c = await ev(`!!document.querySelector('[data-kb="model-seat-confirm"]')`); if (c) await click(`document.querySelector('[data-kb="model-seat-confirm"]')`, 'use model'); await sleep(400) }
  if (await ev(`!!${menu}`)) { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(300) }
  return row
  }
  const row = await pickByHand()
  const short = (() => { try { return JSON.parse(row)[2] } catch { return '' } })()
  // The seat reads the model alone once the pick is applied (it may take a moment after the picker closes).
  // (a real profile shows the model's display name, « GPT OSS 120B » for gpt-oss-120b: the seat no longer says Auto)
  const seatIs = () => waitFor(page, `(() => { const t = (${seat}?.innerText || '').trim(); return t !== '' && !/^Auto/.test(t) })()`, 6000)
  check('a cloud model is picked by hand, Auto Mode off', short !== '' && await seatIs(short) && !(await autoOn()), [row, await ev(`${seat}.innerText`)])
  // Case 1: patient data → held, the chat says why and which models fit.
  await typeAndSend('Résume le dossier de ma patiente Mme Durand : diagnostic et ordonnance.')
  const h1 = await waitFor(page, `${held} >= 1`, 60000)
  const txt = await ev(`document.body.innerText`)
  check('patient data, a cloud model picked by hand: nothing is sent, the chat says why', h1 && /Les données de mes patients/.test(txt), txt.slice(-600))
  check('...and proposes what fits (this computer, « My GPU », a ZDR provider, or Auto Mode)', /ZDR|Auto Mode/.test(txt.slice(txt.lastIndexOf('nothing was sent to') - 600)))
  if (shots) { await sleep(500); await page.shot(join(shots, tag + '-privacy-held.png')) }
  // Case 2, in a new chat (the first one's history holds the patient data, so it stays held there): no such data → it goes; the sandbox's
  // fake key then fails, what counts is that nothing is held.
  // On a phone « New chat » is in the menu.
  if (MOBILE) { await click(`document.querySelector('.kbmob-menu')`, 'menu'); await sleep(800) }
  await click(newChat, 'new chat')
  await sleep(1500)
  await openSeat()
  if (await autoOn()) { await click(`document.querySelector('[data-kb="model-seat-who-same"]')`, 'My model for everything'); await click(`document.querySelector('[data-kb="model-seat-confirm"]')`, 'confirm'); await sleep(600); await openSeat() }
  await pickByHand()
  check('a new chat, the same model picked by hand', (await ev(held)) === 0 && await seatIs(short) && !(await autoOn()), await ev(`${seat}.innerText`))
  await typeAndSend('Écris un haïku sur la mer.')
  await sleep(12000)
  check('a message without such data is not held', (await ev(held)) === 0 && /haïku/.test(await ev(`document.body.innerText`)), await ev(`document.body.innerText.slice(-500)`))
  if (shots) await page.shot(join(shots, tag + '-privacy-passes.png'))
} catch (e) { console.log('ERROR', e.message); fails++; if (shots) { try { await page.shot(join(shots, tag + '-error.png')) } catch { /* no page */ } } } finally {
  for (const id of made) { try { await post('/kybernos-memory/lessons/delete', { id }) } catch { /* the page is gone */ } }
  try { if (before.auto === true) await post('/kybernos-auto/routing/settings', { routingAuto: true }) } catch { /* the page is gone */ }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
