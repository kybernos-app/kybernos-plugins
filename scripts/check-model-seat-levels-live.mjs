#!/usr/bin/env node
// The composer's model seat, driven for real: a favorite keeps its thinking level (« ★ High »), and on a phone the level of ANY model is set in the
// review and applied by Confirm (Auto Mode lot 1, 2026-12-18). Sandbox only: it clears the favorites of the browser it opens and changes the model of
// the sandbox's session, so it refuses the real DSH (:3080).
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-levels-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-levels-live.mjs  phone, touch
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
const ev = async (js) => { const r = await page.evalJs(js, 8000); if (r.err) throw new Error(r.err); return r.val }
const click = async (js, what) => {
  const pos = await ev(`(() => { const e = ${js}; if (!e) return null; e.scrollIntoView({block:'nearest'}); const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }) })()`)
  if (!pos) throw new Error('not found: ' + what)
  const { x, y } = JSON.parse(pos)
  if (MOBILE) { await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
  else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  await sleep(450)
}
let fails = 0
const check = (name, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  — ' + JSON.stringify(d))); if (!ok) fails++ }
const seat = `document.querySelector('[data-kb="model-seat"]')`
const menu = `document.querySelector('.kbmsl-v5')`
const rowsJs = `JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .model')].map(m => ({ choice: m.querySelector('.pick').dataset.choice, sel: m.classList.contains('selected'), star: m.querySelector('[data-kb="model-seat-fav"]').textContent, pressed: m.querySelector('[data-kb="model-seat-fav"]').getAttribute('aria-pressed') })))`
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000) }
const rowSel = (choice) => `[...document.querySelectorAll('.kbmsl-v5 .model .pick')].find(b => b.dataset.choice === ${JSON.stringify(choice)})`
const detailVisible = `(() => { const d = document.querySelector('.kbmsl-v5 .detail'); if (!d) return false; const r = d.getBoundingClientRect(); return getComputedStyle(d).display !== 'none' && r.width > 0 && r.height > 0 })()`
const pill = `document.querySelector('.kbmsl-v5 .detail .reason .pill')?.textContent || ''`
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  // start clean: no favorites, no levels
  await ev(`localStorage.removeItem('kb.model.favorites.v1'), localStorage.removeItem('kb.model.favoriteLevels.v1'), 1`)
  await ev('location.reload(), 1'); await sleep(1500); await waitFor(page, `!!${seat}`, 20000)
  console.log('seat:', await ev(`${seat}.getAttribute('aria-label')`))
  await openSeat()
  const rows = JSON.parse(await ev(rowsJs))
  console.log('rows', rows.length, 'menu width', await ev(`${menu}.getBoundingClientRect().width`))
  // find a non-current row that has levels: click each until the detail shows a scale
  let target = null, levels = []
  // Not the current model, and not a favorite already (the workers plugin keeps favorites of its own, server side).
  for (const r of rows.filter(r => !r.sel && r.pressed !== 'true').slice(0, 12)) {
    await click(rowSel(r.choice), r.choice)
    const n = await ev(`document.querySelectorAll('.kbmsl-v5 .detail .levels button').length`)
    if (n >= 2 && await ev(detailVisible)) { target = r.choice; levels = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].map(b => b.firstChild.textContent))`)); break }
    // back (mobile review) or keep going
    if (MOBILE) { await click(`document.querySelector('.kbmsl-v5 .detail .heading .mobile')`, 'back') }
  }
  check('a non-current model with levels opens its level scale (' + (MOBILE ? 'phone' : 'desktop') + ')', target !== null, rows.slice(0, 5))
  if (target === null) throw new Error('no target')
  console.log('target', target, levels)
  const pickName = levels[0] === (await ev(pill)) ? levels[levels.length - 1] : levels[0]
  await click(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.firstChild.textContent === ${JSON.stringify(pickName)})`, 'level')
  check('the level changes to ' + pickName, (await ev(pill)) === pickName, await ev(pill))
  if (shots) await page.shot(join(shots, (MOBILE ? 'phone' : 'desktop') + '-1-level.png'))
  const [kind, owner, id] = JSON.parse(target)
  const favKey = kind + '|' + owner + '|' + id
  if (!MOBILE) {
    // star it: the shown level is kept
    await click(`${rowSel(target)}.parentElement.querySelector('[data-kb="model-seat-fav"]')`, 'star')
    const favs = JSON.parse(await ev(`localStorage.getItem('kb.model.favorites.v1') || '[]'`))
    const lv = JSON.parse(await ev(`localStorage.getItem('kb.model.favoriteLevels.v1') || '{}'`))
    check('the favorites list stays plain strings', favs.length === 1 && favs[0] === favKey, favs)
    check('the favorite keeps the level shown', !!lv[favKey], lv)
    const star = await ev(`${rowSel(target)}.parentElement.querySelector('[data-kb="model-seat-fav"]').textContent`)
    check('the row reads « ★ ' + pickName + ' »', star === pickName, star)
    if (shots) await page.shot(join(shots, 'desktop-2-star-level.png'))
    // reload: the level comes back when the favorite is chosen
    await ev('location.reload(), 1'); await sleep(1500); await waitFor(page, `!!${seat}`, 20000)
    await openSeat()
    await click(`document.querySelector('.kbmsl-v5 .favoriteToggle')`, 'favorites')
    await click(rowSel(target), 'fav row')
    check('after a reload, choosing the favorite brings its level back', (await ev(pill)) === pickName, await ev(pill))
    // change the level of the favorite: it is kept
    const other = levels.find(l => l !== pickName)
    await click(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.firstChild.textContent === ${JSON.stringify(other)})`, 'level2')
    const lv2 = JSON.parse(await ev(`localStorage.getItem('kb.model.favoriteLevels.v1') || '{}'`))
    const star2 = await ev(`${rowSel(target)}.parentElement.querySelector('[data-kb="model-seat-fav"]').textContent`)
    check('changing the level of a favorite keeps the new one', star2 === other, { star2, lv2 })
    if (shots) await page.shot(join(shots, 'desktop-3-fav-view.png'))
    // an old entry without a level: plain star, default level
    await ev(`localStorage.setItem('kb.model.favorites.v1', JSON.stringify([${JSON.stringify(favKey)}])), localStorage.removeItem('kb.model.favoriteLevels.v1'), 1`)
    await ev('location.reload(), 1'); await sleep(1500); await waitFor(page, `!!${seat}`, 20000)
    await openSeat()
    await click(`document.querySelector('.kbmsl-v5 .favoriteToggle')`, 'favorites')
    const r3 = JSON.parse(await ev(rowsJs))
    const old = r3.find(r => r.choice === target)
    check('an old favorite without a level is still a favorite, plain star', !!old && old.pressed === 'true' && old.star === '', r3)
    await click(rowSel(target), 'fav row')
    const def = await ev(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.querySelector('.pill'))?.firstChild.textContent || ''`)
    check('it opens on the model default level', (await ev(pill)) === def, { pill: await ev(pill), def })
  } else {
    // phone: Confirm applies the chosen level to this other model
    check('the review covers the list on the phone', await ev(detailVisible))
    await click(`document.querySelector('.kbmsl-v5 [data-kb="model-seat-confirm"]')`, 'confirm')
    await sleep(1500)
    const label = await ev(`${seat}.getAttribute('aria-label')`)
    console.log('seat after confirm:', label)
    check('the model and its level are applied on the phone', label.includes('reasoning effort ' + pickName) && !label.includes('deepseek-v4.1-flash'), label)
    // reopen: the mobile edit button adjusts the current one
    await openSeat()
    if (shots) await page.shot(join(shots, 'phone-2-after.png'))
    const hasEdit = await ev(`(() => { const b = document.querySelector('.kbmsl-v5 .mobileEdit'); return !!b && getComputedStyle(b).display !== 'none' })()`)
    check('the phone footer offers the level of the current model', hasEdit)
    // a favorite on the phone: star from the list, then set its level in the review; the star shows it
    const other = levels.find(l => l !== pickName)
    const t2 = JSON.parse(await ev(rowsJs)).find(r => !r.sel && r.choice !== target && r.pressed !== 'true')
    await click(`${rowSel(t2.choice)}.parentElement.querySelector('[data-kb="model-seat-fav"]')`, 'star')
    await click(rowSel(t2.choice), 'row2')
    const lv2 = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].map(b => b.firstChild.textContent))`))
    const want = lv2[1] || lv2[0]
    await click(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.firstChild.textContent === ${JSON.stringify(want)})`, 'level')
    await click(`document.querySelector('.kbmsl-v5 .detail .heading .mobile')`, 'back')
    const star = await ev(`${rowSel(t2.choice)}.parentElement.querySelector('[data-kb="model-seat-fav"]').textContent`)
    check('on the phone the favorite shows the level set for it (« ★ ' + want + ' »)', star === want, star)
    const fits = await ev(`(() => { const m = ${rowSel(t2.choice)}.parentElement; const s = m.querySelector('[data-kb="model-seat-fav"]').getBoundingClientRect(); const r = m.getBoundingClientRect(); return s.right <= r.right + 0.5 && s.left >= r.left })()`)
    check('the « ★ level » pill fits in the row', fits)
    if (shots) await page.shot(join(shots, 'phone-3-fav-level.png'))
  }
} catch (e) { console.log('ERROR', e.message); fails++ } finally { await live.close() }
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
