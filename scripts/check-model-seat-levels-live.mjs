#!/usr/bin/env node
// The composer's model seat, driven for real: a favorite keeps its thinking level (« ★ High »), and on a phone the level of ANY model is set in the
// review and applied by Confirm (Auto Mode lot 1, 2026-12-18). Sandbox only: it clears the favorites of the browser it opens and changes the model of
// the sandbox's session, so it refuses the real DSH (:3080).
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-levels-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-levels-live.mjs  phone, touch
//
// SHOTS=<folder> keeps the screenshots (none by default). QUERY=<text> narrows the list first (e.g. QUERY=gpt) when the first models have no level.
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
  const query = process.env.QUERY || ''
  const narrow = async () => { if (query) { await ev(`(() => { const i = document.querySelector('.kbmsl-v5 .kbmsl-q'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(query)}); i.dispatchEvent(new Event('input', { bubbles: true })); return 1 })()`); await sleep(500) } }
  await narrow()
  const rows = JSON.parse(await ev(rowsJs))
  console.log('rows', rows.length, 'menu width', await ev(`${menu}.getBoundingClientRect().width`))
  // find a non-current row that has levels: click each until the detail shows a scale
  let target = null, levels = []
  // Not the current model, and not a favorite already (the workers plugin keeps favorites of its own, server side).
  // In full Auto Mode no row is selected, yet the chat has a model of its own (named by the seat): that one is left out too.
  const currentLabel = String(await ev(`${seat}.getAttribute('aria-label')`))
  const plain = (t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, '')
  const isCurrent = (choice) => plain(currentLabel).includes('current' + plain(JSON.parse(choice)[2]))
  for (const r of rows.filter(r => !r.sel && r.pressed !== 'true' && !isCurrent(r.choice)).slice(0, 40)) {
    if (!(await ev(`!!${menu}`))) { await openSeat(); await narrow() }
    if (!(await ev(`!!${rowSel(r.choice)}`))) continue
    await click(rowSel(r.choice), r.choice)
    if (!(await ev(`!!${menu}`))) continue
    const n = await ev(`document.querySelectorAll('.kbmsl-v5 .detail .levels button').length`)
    if (n >= 2 && await ev(detailVisible)) { target = r.choice; levels = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].map(b => b.firstChild.textContent))`)); break }
    // back (mobile review) or keep going
    if (MOBILE && await ev(detailVisible)) { await click(`document.querySelector('.kbmsl-v5 .detail .heading .mobile')`, 'back') }
  }
  check('a non-current model with levels opens its level scale (' + (MOBILE ? 'phone' : 'desktop') + ')', target !== null, rows.slice(0, 5))
  if (target === null) throw new Error('no target')
  console.log('target', target, levels)
  // a level the star names: « Off » is shown as a plain star
  const shownPill = await ev(pill), named = levels.filter(l => !/^(off|none)$/i.test(l))
  const pickName = named.find(l => l !== shownPill) || levels.find(l => l !== shownPill)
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
    // change the level of the favorite: it is kept
    const other = named.find(l => l !== pickName) || levels.find(l => l !== pickName)
    await click(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.firstChild.textContent === ${JSON.stringify(other)})`, 'level2')
    // Everything is a draft until Confirm, the level of a favorite too.
    const draft = JSON.parse(await ev(`localStorage.getItem('kb.model.favoriteLevels.v1') || '{}'`))
    check('the new level of a favorite waits for Confirm', draft[favKey] === undefined, draft)
    await click(`document.querySelector('.kbmsl-v5 [data-kb="model-seat-confirm"]')`, 'confirm'); await sleep(1200); await openSeat()
    const lv2 = JSON.parse(await ev(`localStorage.getItem('kb.model.favoriteLevels.v1') || '{}'`))
    const star2 = await ev(`${rowSel(target)}.parentElement.querySelector('[data-kb="model-seat-fav"]').textContent`)
    check('changing the level of a favorite, once confirmed, keeps the new one', star2 === other, { star2, lv2 })
    if (shots) await page.shot(join(shots, 'desktop-3-fav-view.png'))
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
    await narrow()
    if (shots) await page.shot(join(shots, 'phone-2-after.png'))
    const hasEdit = await ev(`(() => { const b = document.querySelector('.kbmsl-v5 .mobileEdit'); return !!b && getComputedStyle(b).display !== 'none' })()`)
    check('the phone footer offers the level of the current model', hasEdit)
    // a favorite on the phone: star from the list, then set its level in the review; the star shows it
    // The first plain row whose model has levels (one with none has nothing to set).
    let t2 = null, lv2 = []
    for (const r of JSON.parse(await ev(rowsJs)).filter(r => !r.sel && r.choice !== target && r.pressed !== 'true').slice(0, 12)) {
      await click(rowSel(r.choice), 'row2')
      if (!(await ev(detailVisible)) && await ev(`!!document.querySelector('.kbmsl-v5 .mobileEdit')`)) await click(`document.querySelector('.kbmsl-v5 .mobileEdit')`, 'details')
      lv2 = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].map(b => b.firstChild.textContent))`))
      if (lv2.length < 2) { if (await ev(detailVisible)) await click(`document.querySelector('.kbmsl-v5 .detail .heading .mobile')`, 'back'); continue }
      await click(`document.querySelector('.kbmsl-v5 .detail .heading .mobile')`, 'back')
      await click(`${rowSel(r.choice)}.parentElement.querySelector('[data-kb="model-seat-fav"]')`, 'star')
      await click(`document.querySelector('.kbmsl-v5 .mobileEdit')`, 'details')
      t2 = r; break
    }
    if (t2 === null) throw new Error('no second model with levels')
    const want = lv2[1] || lv2[0]
    await click(`[...document.querySelectorAll('.kbmsl-v5 .detail .levels button')].find(b => b.firstChild.textContent === ${JSON.stringify(want)})`, 'level')
    await click(`document.querySelector('.kbmsl-v5 [data-kb="model-seat-confirm"]')`, 'confirm'); await sleep(1500); await openSeat()
    const star = await ev(`${rowSel(t2.choice)}.parentElement.querySelector('[data-kb="model-seat-fav"]').textContent`)
    check('on the phone the favorite shows the level set for it (« ★ ' + want + ' »)', star === want, star)
    const fits = await ev(`(() => { const m = ${rowSel(t2.choice)}.parentElement; const s = m.querySelector('[data-kb="model-seat-fav"]').getBoundingClientRect(); const r = m.getBoundingClientRect(); return s.right <= r.right + 0.5 && s.left >= r.left })()`)
    check('the « ★ level » pill fits in the row', fits)
    if (shots) await page.shot(join(shots, 'phone-3-fav-level.png'))
  }
} catch (e) { console.log('ERROR', e.message); fails++ } finally {
  // The favorites made here are kept by the host too: take them off, or the next run has no plain row left.
  try {
    await ev(`(async () => {
      const read = async () => (await (await fetch('/kybernos-workers/harness', { cache: 'no-store' })).json())
      for (const key of JSON.parse(localStorage.getItem('kb.model.favorites.v1') || '[]')) {
        const [targetKind, ownerId, ...rest] = key.split('|'); const j = await read(); const h = j.harness || j
        await fetch('/kybernos-workers/harness/policy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'favorite', targetKind, ownerId, modelId: rest.join('|'), expectedRevision: h.revision }) })
      }
      return 1
    })()`)
  } catch { /* the page is gone */ }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
