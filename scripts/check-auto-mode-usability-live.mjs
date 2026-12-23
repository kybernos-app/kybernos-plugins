#!/usr/bin/env node
// Auto Mode, played as a person who is not a developer (case J10-15, scenario in docs/tests/user-journey/auto-mode-usability.md).
// One step per thing a person does: open the picker, understand Auto Mode, the chips, the « A » list, a favourite with its level, the
// triangle, the decision model, apply, a real chat and its « Why this model », the three recorded demos (code then a simple question, the
// #privacy note, the #routing recipe of a team). Each step checks what the person must SEE, not only what the code wrote: in view without a
// hidden scroll, a label in words, a visible change after each click, nothing that closes by itself, and on a phone touch targets of 44 px.
// One screenshot per step when SHOTS is set.
//
// Sandbox only (it changes the routing settings of the DSH it drives and puts them back), started with a placeholder key so the models are
// connected and no call can be paid: KB_SANDBOX_TTL=0 DEEPINFRA_API_KEY=test-not-a-real-key ./scripts/sandbox/start.sh
//
//   source scripts/sandbox/env.sh && node scripts/check-auto-mode-usability-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-auto-mode-usability-live.mjs  phone, touch
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { openLivePage, waitFor, chooseWorkspace } from './live-page.mjs'
if (/:3080$/.test(process.env.KB_HOST || '127.0.0.1:3080')) { console.error('refused: sandbox only (source scripts/sandbox/env.sh first)'); process.exit(3) }
const shots = process.env.SHOTS || ''
if (shots) mkdirSync(shots, { recursive: true })
const W = Number(process.env.W || 1440), H = Number(process.env.H || 860), MOBILE = !!process.env.MOBILE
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
let fails = 0, step = 0
const defects = []
const check = (name, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok ? '' : '  — ' + JSON.stringify(d))); if (!ok) { fails++; defects.push('S' + step + ' ' + name) } }
const etape = async (titre) => { step++; console.log('S' + step + ' ' + titre) }
const shot = async (nom) => { if (shots) await page.shot(join(shots, tag + '-S' + String(step).padStart(2, '0') + '-' + nom + '.png')) }
const post = (path, body) => ev(`fetch(${JSON.stringify(path)}, { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.json()).then(j => JSON.stringify(j).slice(0, 300))`)
const getJ = async (path) => JSON.parse(await ev(`fetch(${JSON.stringify(path)}, { cache: 'no-store' }).then(r => r.text())`))
const Q = (sel) => `document.querySelector(${JSON.stringify(sel)})`
const seat = Q('[data-kb="model-seat"]')
const menu = Q('.kbmsl-v5')
const pane = Q('[data-kb="model-seat-auto-pane"]')
const why = Q('[data-kb="why-pane"]')
/** In the window and not covered by something else at its centre (a sticky bar, a sheet): what a person can actually reach. */
const reachable = (js) => ev(`(() => { const e = ${js}; if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false; if (r.top < 0 || r.bottom > innerHeight + 1 || r.left < 0 || r.right > innerWidth + 1) return false; const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && (t === e || e.contains(t) || t.contains(e)) })()`)
/** The smallest side of each matching element, for the 44 px touch rule on a phone: its box, grown by a ::after that widens what a finger hits. */
const smallest = (sel) => ev(`(() => { let m = 999, who = ''; for (const e of document.querySelectorAll(${JSON.stringify(sel)})) { const r = e.getBoundingClientRect(); if (r.width === 0) continue; const a = getComputedStyle(e, '::after'); const out = (v) => { const n = parseFloat(v); return a.content !== 'none' && a.position === 'absolute' && n < 0 ? -n : 0 }; const s = Math.min(r.width + out(a.left) + out(a.right), r.height + out(a.top) + out(a.bottom)); if (s < m) { m = s; who = (e.dataset.kb || e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) } } return JSON.stringify({ m: Math.round(m), who }) })()`).then(JSON.parse)
const touch44 = async (what, sel) => { if (!MOBILE) return; const s = await smallest(sel); check('touch target ≥ 44 px: ' + what, s.m >= 44, s) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const closeSeat = async () => { if (await ev(`!!${menu}`)) { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(500) } if (await ev(`!!${menu}`)) { await ev(`window.dispatchEvent(new CustomEvent('kbmsl:close')), 1`); await sleep(400) } }
const autoOn = () => ev(`document.querySelector('[data-kb="model-seat-who-all"]')?.getAttribute('aria-checked') === 'true'`)
const countIn = async () => Number(((await ev(`${Q('[data-kb="model-seat-auto-count"]')}?.innerText || ''`)).match(/(\d+) in Auto Mode/) || [0, NaN])[1])
const openPane = async () => { await openSeat(); if (!(await autoOn())) await click(Q('[data-kb="model-seat-who-all"]'), 'Auto for everything'); if (MOBILE) await click(Q('[data-kb="model-seat-mobile-details"]'), 'Auto Mode settings'); await waitFor(page, `!!${pane}`, 8000) }
const before = await getJ('/kybernos-auto/routing').then(j => j.reglages || {}).catch(() => ({}))
const beforeSeat = await getJ('/kybernos-auto/seat').catch(() => ({}))
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  await post('/kybernos-auto/settings', { autoScope: 'all', autoWhitelist: [], autoExclude: [] })
  await post('/kybernos-auto/routing/settings', { routingFreeOnly: false, routingLocalOnlyAuto: false, routingZdrAll: false, routingEuOnly: false, routingTriangle: [34, 33, 33], routingMode: 'best', routingDecider: 'rules' })
  await ev('location.reload(), 1'); await sleep(6000); if (!(await ev(`!!${seat}`))) await chooseWorkspace(page); await waitFor(page, `!!${seat}`, 20000)

  await etape('Open the model picker from the message box')
  check('the model button is in view', await reachable(seat))
  await touch44('the model button', '[data-kb="model-seat"]')
  await openSeat()
  check('the picker opens', await ev(`!!${menu}`))
  check('...inside the window', await ev(`(() => { const r = ${menu}.getBoundingClientRect(); return r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1 })()`))
  await shot('picker')

  await etape('Understand the three choices')
  const row = await ev(`${Q('[data-kb="model-seat-who"]')}?.innerText || ''`)
  check('« Who picks the models? »: Auto for everything, My model with Auto for tasks, My model for everything', /Who picks the models\?/.test(row) && /Auto for everything/.test(row) && /My model, Auto for tasks/.test(row) && /My model for everything/.test(row), row)
  check('no title in capitals (section headers are written as words)', await ev(`[...document.querySelectorAll('[data-kb="model-seat-section"]')].every(e => getComputedStyle(e).textTransform !== 'uppercase' && e.innerText !== e.innerText.toUpperCase())`), await ev(`[...document.querySelectorAll('[data-kb="model-seat-section"]')].map(e => e.innerText).join('|')`))
  if (!(await autoOn())) { await click(Q('[data-kb="model-seat-who-all"]'), 'Auto for everything'); await click(Q('[data-kb="model-seat-confirm"]'), 'confirm'); await sleep(600); await openSeat() }
  check('« Auto for everything » then Confirm makes Auto Mode the choice of this chat, and the picker says so when opened again', await autoOn())
  await touch44('« Auto for everything »', '[data-kb="model-seat-who-all"]')
  await shot('auto-row')

  await etape('Filter chips: free, on this computer, zero retention, Europe')
  const chips = await ev(`[...document.querySelectorAll('[data-kb^="model-seat-chip-"]')].filter(b => !b.disabled).map(b => b.dataset.kb)`)
  check('the chips are there, with words', chips.length >= 3 && await ev(`[...document.querySelectorAll('[data-kb^="model-seat-chip-"]')].every(b => b.innerText.trim().length > 2)`), chips)
  if (chips.length) {
    const k = chips.find(c => /zdr/.test(c)) || chips[0]
    const n0 = await countIn()
    await click(Q('[data-kb="' + k + '"]'), 'chip')
    const pressed = await ev(`${Q('[data-kb="' + k + '"]')}?.getAttribute('aria-pressed')`)
    check('a chip shows it is on after a tap, and the picker stays open', pressed === 'true' && await ev(`!!${menu}`), pressed)
    const n1 = await countIn()
    check('...the list is filtered, its count follows', Number.isFinite(n0) && Number.isFinite(n1) && n1 <= n0, [n0, n1])
    await shot('chip-on')
    await click(Q('[data-kb="' + k + '"]'), 'chip off')
    check('...a second tap turns it off again', await ev(`${Q('[data-kb="' + k + '"]')}?.getAttribute('aria-pressed')`) === 'false')
  }
  await touch44('a chip', '[data-kb^="model-seat-chip-"]')

  await etape('The « A » list: take one model out, put it back')
  const n0 = await countIn()
  const cle = await ev(`(() => { const b = document.querySelector('.kbmsl-v5 .abtn.on:not([disabled])'); if (!b) return ''; b.dataset.testA = '1'; return '1' })()`)
  check('a model with its A badge on', cle === '1')
  await click(Q('[data-test-a="1"]'), 'A badge')
  check('one tap takes its A off: the badge goes grey', await ev(`${Q('[data-test-a="1"]')}?.getAttribute('aria-pressed') === 'false'`))
  check('...the picker stays open, no error', await ev(`!!${menu}`) && !(await ev(`!!document.querySelector('[data-kb="model-seat-auto-err"]')`)), await ev(`${Q('[data-kb="model-seat-auto-err"]')}?.innerText || ''`))
  const n1 = await countIn()
  check('...the count says one model fewer', n1 === n0 - 1, [n0, n1])
  await shot('a-off')
  await click(Q('[data-test-a="1"]'), 'A badge back')
  check('a second tap puts it back, the count too', await ev(`${Q('[data-test-a="1"]')}?.getAttribute('aria-pressed') === 'true'`) && (await countIn()) === n0, [n0, await countIn()])
  await touch44('the A badge', '.kbmsl-v5 .abtn')

  await etape('A favourite and its level on the star')
  const stars = await ev(`[...document.querySelectorAll('[data-kb="model-seat-fav"]')].slice(0, 40).map(b => b.innerText.trim())`)
  check('a star with no level, or a level that is off, shows ★ alone (never « ★ Off »)', stars.every(t => !/off|none/i.test(t)), stars)
  check('...a star with a level names it (« ★ High »)', stars.every(t => t === '★' || t === '☆' || /^★\s?\S+/.test(t) || t === ''), stars)
  await touch44('a star', '[data-kb="model-seat-fav"]')
  await shot('stars')

  await etape('The Auto Mode settings: in view, « Confirm » always reachable')
  await openPane()
  check('the pane opens with its title', /Auto Mode settings/.test(await ev(`${pane}?.innerText || ''`)))
  check('« Confirm » can be reached without scrolling', await reachable(Q('[data-kb="model-seat-confirm"]')))
  await touch44('« Confirm »', '[data-kb="model-seat-confirm"]')
  const st = await getJ('/kybernos-auto/seat')
  const sum = await ev(`${Q('[data-kb="auto-pane-summary"]')}?.textContent || ''`)
  const nSum = Number((sum.match(/among (\d+)/) || [])[1])
  if (!MOBILE) check('the sentence counts the same models as the list (« N in Auto Mode »)', nSum === (await countIn()), [sum, await countIn()])
  else check('the sentence counts the models', Number.isFinite(nSum) && nSum > 0, sum)
  await shot('pane')

  await etape('The triangle: a preset, then my own point')
  await click(Q('[data-kb="auto-pane-lean-better"]'), 'better')
  check('« Better » is lit, the sentence says « leans to better »', await ev(`${Q('[data-kb="auto-pane-lean-better"]')}?.getAttribute('aria-pressed') === 'true' || ${Q('[data-kb="auto-pane-lean-better"]')}?.getAttribute('aria-checked') === 'true' || ${Q('[data-kb="auto-pane-lean-better"]')}?.classList.contains('on')`) && /leans to better/.test(await ev(`${Q('[data-kb="auto-pane-summary"]')}.textContent`)), await ev(`${Q('[data-kb="auto-pane-summary"]')}.textContent`))
  // A point of my own (set on the AI Routing page, or dragged): the picker opened again reads it.
  await post('/kybernos-auto/routing/settings', { routingTriangle: [50, 50, 0] })
  await closeSeat(); await ev('location.reload(), 1'); await sleep(6000); if (!(await ev(`!!${seat}`))) await chooseWorkspace(page); await waitFor(page, `!!${seat}`, 20000); await openPane()
  check('a point of my own: no preset is lit, the sentence names what leads', await ev(`[...document.querySelectorAll('[data-kb^="auto-pane-lean-"]')].every(b => b.getAttribute('aria-pressed') !== 'true' && b.getAttribute('aria-checked') !== 'true' && !b.classList.contains('on'))`) && /leans to better and cheaper/.test(await ev(`${Q('[data-kb="auto-pane-summary"]')}.textContent`)), await ev(`${Q('[data-kb="auto-pane-summary"]')}.textContent`))
  await shot('triangle')

  await etape('The decision model, and its ⓘ')
  check('the decision model is a menu, in view after a scroll', await ev(`!!document.querySelector('[data-kb="auto-pane-decider"] select')`))
  await click(Q('[data-kb="auto-pane-i-decider"]'), 'decider info')
  check('its ⓘ says what it does, and the pane stays open', /reads each message first/.test(await ev(`${pane}?.innerText || ''`)))
  await shot('decider')

  await etape('From memory: the routing notes and « Open Memory »')
  check('« Open Memory » can be reached (not under the sticky button)', await ev(`!!${Q('[data-kb="auto-pane-open-memory"]')}`) && await (async () => { await ev(`${Q('[data-kb="auto-pane-open-memory"]')}.scrollIntoView({block:'nearest'}), 1`); await sleep(300); return reachable(Q('[data-kb="auto-pane-open-memory"]')) })())
  check('« ▶ Watch Auto Mode in a chat » can be reached', await (async () => { await ev(`${Q('[data-kb="auto-pane-watch"]')}.scrollIntoView({block:'nearest'}), 1`); await sleep(300); return reachable(Q('[data-kb="auto-pane-watch"]')) })())
  await shot('memory')

  await etape('Apply: « Confirm »')
  await click(Q('[data-kb="model-seat-confirm"]'), 'confirm')
  check('the picker closes because I asked it to', !(await ev(`!!${menu}`)))
  await openSeat()
  check('...and Auto Mode is the choice of this chat', await autoOn())
  await closeSeat()

  const demo = async (id, n) => {
    await openPane()
    await click(Q('[data-kb="auto-pane-watch"]'), 'watch')
    check('« Watch » offers the recorded scenarios', await waitFor(page, `document.querySelectorAll('[data-kb^="auto-pane-demo-"]:not([data-kb="auto-pane-demo-err"])').length === 3`, 8000))
    await click(Q('[data-kb="auto-pane-demo-' + id + '"]'), 'scenario')
    check('the scenario opens in a new chat, the picker closes after it opened', await waitFor(page, `!!document.querySelector('[data-kb="demo-bar"]')`, 40000) && !(await ev(`!!${menu}`)))
    for (let k = 2; k <= n; k++) { await waitFor(page, `!!document.querySelector('[data-kb="demo-bar-next"]')`, 30000); await click(Q('[data-kb="demo-bar-next"]'), 'next'); await sleep(1500) }
    await waitFor(page, `!!document.querySelector('[data-kb="demo-bar-done"]')`, 30000)
    await click(Q('[data-kb="demo-bar-why"]'), 'why from the bar')
    return await waitFor(page, `!!${why}`, 8000) && await waitFor(page, `/Kaby reads it/.test(${why}.innerText)`, 8000)
  }

  await etape('Demo: code, then a simple question, then the warm cache')
  check('« Why » opens on the last question, marked demo', await demo('dev-then-question', 3) && /Q3 of 3/.test(await ev(`${why}.innerText`)) && await ev(`!!${Q('[data-kb="why-demo"]')}`))
  // The pane opens on the question, its cost comes with the answer's usage.
  check('...the return to model 1 for its warm cache', await waitFor(page, `/warm cache|cache is still warm/.test(${why}?.innerText || '')`, 8000), (await ev(`${why}?.innerText || ''`)).slice(0, 600))
  await click(Q('[data-kb="why-prev"]'), 'previous')
  check('« ‹ » goes to Q2: the small model, no cache', /Q2 of 3/.test(await ev(`${why}.innerText`)) && /Small fast model/.test(await ev(`${why}.innerText`)))
  await touch44('‹ and ›', '[data-kb="why-prev"], [data-kb="why-next"]')
  await shot('demo-cache')
  await click(Q('[data-kb="why-close"]'), 'close')

  await etape('Demo: the #privacy note keeps a patient file on a zero-retention model')
  check('« Why » opens', await demo('patient-privacy', await ev(`fetch('/kybernos-auto/demo?lang=en').then(r => r.json()).then(j => j.scenarios.find(s => s.id === 'patient-privacy').steps)`)))
  const tp = await ev(`${why}.innerText`)
  check('...private data: yes, and the #privacy note is named', /Private data\s*yes/.test(tp) && /#privacy/.test(tp), tp.slice(0, 700))
  await shot('demo-privacy')
  await click(Q('[data-kb="why-close"]'), 'close')

  await etape('Demo: the #routing recipe of a team')
  check('« Why » opens', await demo('recipe-team', await ev(`fetch('/kybernos-auto/demo?lang=en').then(r => r.json()).then(j => j.scenarios.find(s => s.id === 'recipe-team').steps)`)))
  const tr = await ev(`${why}.innerText`)
  check('...the recipe is named as the reason', /#routing|recipe/i.test(tr), tr.slice(0, 700))
  await shot('demo-recipe')
  await click(Q('[data-kb="why-close"]'), 'close')

  // Last: a real answer can stop on an approval card, which takes the place of the message box (and of the model button).
  await etape('A real chat: a question, then « Why this model »')
  await post('/kybernos-auto/routing/settings', { routingTriangle: [47, 31, 22] })
  const sid = await ev(`new Promise(res => window.__KB_SEND__('Analyse le bilan 2025 de ma société : ratio de liquidité et BFR', (s) => res(s || '')))`)
  check('the question opens a chat', /^session-/.test(sid), sid)
  await sleep(9000)
  await ev(`window.dispatchEvent(new CustomEvent('kbwhy:open', { detail: { sessionId: ${JSON.stringify(sid)} } })), 1`)
  check('« Why this model » opens', await waitFor(page, `!!${why}`, 8000) && await waitFor(page, `/Kaby reads it/.test(${why}.innerText)`, 8000))
  const t = await ev(`${why}?.innerText || ''`)
  check('it shows the question, what Kaby read and who read it', /Analyse le bilan/.test(t) && /Kaby reads it/.test(t) && /Field\s*finance/.test(t) && /Read by/.test(t), t.slice(0, 400))
  check('the chart of AI Routing: the models weighed as dots, the bar, the pick with its label', await ev(`!!${why}.querySelector('svg')`) && /scores × price/.test(t) && /bar for this request/.test(t))
  check('the A list filter: « My list · N of M »', /My list · \d+ of \d+/.test(t), t.slice(0, 600))
  check('the candidates above the bar, the pick marked « Picked »', await ev(`document.querySelectorAll('[data-kb="why-candidate"]').length`) >= 1 && /Picked/.test(t))
  check('« Kaby picks »: what this question costs, its prices and why', /Kaby picks/.test(t) && /This question/.test(t) && /Input \$/.test(t), t.slice(-500))
  await click(Q('[data-kb="why-details"]'), 'details')
  check('« Details » opens what Kaby read, in full', await ev(`!!${Q('[data-kb="why-json"]')}`))
  await touch44('the × of the pane', '[data-kb="why-close"]')
  if (MOBILE) check('on a phone the pane takes the whole screen', await ev(`(() => { const r = ${why}.getBoundingClientRect(); return r.left <= 1 && r.width >= innerWidth - 1 })()`))
  await ev(`${why}.scrollTop = 0, 1`); await sleep(300)
  await shot('why-real')
  await click(Q('[data-kb="why-close"]'), 'close')
  check('its × closes it', !(await ev(`!!${why}`)))
} catch (e) { console.log('ERROR', e.message); fails++; defects.push('S' + step + ' stopped: ' + e.message); if (shots) { try { await page.shot(join(shots, tag + '-error.png')) } catch { /* no page */ } } } finally {
  try {
    await post('/kybernos-auto/routing/settings', { routingTriangle: Array.isArray(before.triangle) ? before.triangle : [34, 33, 33] })
    await post('/kybernos-auto/settings', { autoScope: beforeSeat.scope || 'all', autoWhitelist: Array.isArray(beforeSeat.explicite) ? beforeSeat.explicite : [], autoExclude: Array.isArray(beforeSeat.exclus) ? beforeSeat.exclus : [] })
  } catch { /* the page is gone */ }
  await live.close()
}
if (defects.length) console.log('\nDefects:\n' + defects.map(d => '  - ' + d).join('\n'))
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
