#!/usr/bin/env node
// The composer's one panel, driven for real (2026-12-24): Simple (Auto, the list, the favorites, the help), then « Advanced »: the three lines, where each works, the creations.
// The account side (computers, models that create) is a stand-in answered inside the throw-away browser: no server, no GPU, no money. The Auto
// settings are the real ones of the DSH driven, so the real one (:3080) is refused. The sandbox needs connected models with no real key
// (e.g. DEEPINFRA_API_KEY=test-not-a-real-key): no message is sent.
//
//   source scripts/sandbox/env.sh && node scripts/check-model-seat-panel-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-model-seat-panel-live.mjs  phone, touch
// One run at a time on a DSH: the Auto settings are shared by every page.
//   DARK=1 for the dark theme, SHOTS=<folder> to keep the pictures (none by default).
import { join } from 'node:path'
import { openLivePage, waitFor, chooseWorkspace } from './live-page.mjs'
if (/:3080$/.test(process.env.KB_HOST || '127.0.0.1:3080')) { console.error('refused: sandbox only (source scripts/sandbox/env.sh first)'); process.exit(3) }
const shots = process.env.SHOTS || ''
const MOBILE = !!process.env.MOBILE, DARK = !!process.env.DARK
const W = Number(process.env.W || 1400), H = Number(process.env.H || 900)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// The stand-in of the account: one computer that runs, one that is off; models that create, one on a GPU, one the plan does not open.
const STUB = `(() => {
  const real = window.fetch.bind(window), run = { computer_id: null, name: '', mode: 'local' }
  window.__SENT__ = []
  const m = (kind, id, name, more) => Object.assign({ key: 'kybernos/' + id, id, name, kind, price: '$0.03 / image' }, more)
  const creations = { ok: true, connected: true,
    image: [m('image', 'flux', 'Flux 2 Pro', { zdr: true, europe: true }), m('image', 'banana', 'Nano Banana 2', { price: '$0.04 / image' }), m('image', 'gpt', 'GPT Image 2', { off: 'plan', price: '$0.20 / image' }), m('image', 'qwen', 'Qwen Image', { key: 'kybernos-gpu/qwen', gpu: true, price: '$2.50 / hour' })],
    video: [m('video', 'kling', 'Kling 3', { price: '$0.10 / second' }), m('video', 'veo', 'Veo 4', { price: '$0.40 / second' }), m('video', 'wan', 'Wan 3', { key: 'kybernos-gpu/wan', gpu: true, price: '$2.50 / hour' })],
    audio: [m('audio', 'kokoro', 'Kokoro', { key: 'kybernos-gpu/kokoro', gpu: true, price: '$1.20 / hour' }), m('audio', 'ace', 'ACE-Step', { key: 'kybernos-gpu/ace', gpu: true, capability: 'music', price: '$1.20 / hour' }), m('audio', 'say', 'Say 1', { off: 'no_route' })],
    best: { image: ['kybernos/flux', 'kybernos/banana'], video: ['kybernos/kling', 'kybernos-gpu/wan'], audio: ['kybernos-gpu/kokoro', 'kybernos-gpu/ace'] } }
  const answer = (o) => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } }))
  const target = () => ({ ok: true, paid: true, connected: true, target: run.computer_id ? { computer_id: run.computer_id, name: run.name } : null, mode: run.mode, task_model: 'claude-haiku-5.5' })
  window.fetch = (input, init) => {
    const url = String(input && input.url ? input.url : input), post = init && init.method === 'POST'
    if (url.includes('/kybernos-cloud/creations')) return answer(creations)
    if (url.includes('/kybernos-cloud/computers')) return answer({ ok: true, connected: true, computers: [{ id: 'c1', name: 'Studio', state: 'awake' }, { id: 'c2', name: 'Archive', state: 'off' }] })
    if (url.includes('/kybernos-cloud/computer/target/set')) { const b = JSON.parse(init.body); window.__SENT__.push(['computer', b.mode, b.computer_id]); Object.assign(run, { computer_id: b.computer_id, name: b.name, mode: b.mode }); return answer(target()) }
    if (url.includes('/kybernos-cloud/computer/target')) return answer(target())
    if (post && url.includes('/kybernos-auto/')) window.__SENT__.push([url.split('/kybernos-auto/')[1], JSON.parse(init.body)])
    return real(input, init)
  }
})()`

const live = await openLivePage({ width: W, height: H, args: process.env.CHROME_ARGS ? process.env.CHROME_ARGS.split(' ') : [] })
const { page } = live
const ev = async (js) => { const r = await page.evalJs(js, 15000); if (r.err) throw new Error(r.err); return r.val }
let fails = 0
const check = (name, ok, d) => { console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || d === undefined ? '' : '  — ' + JSON.stringify(d))); if (!ok) fails += 1 }
const kb = (id) => `document.querySelector('[data-kb="${id}"]')`
const click = async (js, what) => {
  const pos = await ev(`(() => { const e = ${js}; if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }) })()`)
  if (!pos) throw new Error('not found: ' + what)
  const { x, y } = JSON.parse(pos)
  if (MOBILE) { await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) } else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  await sleep(500)
}
const press = (id) => click(kb(id), id)
let n = 0
const shot = async (name) => { n += 1; if (shots) await page.shot(join(shots, [MOBILE ? 'phone' : 'desktop', DARK ? 'dark' : 'light', n, name].join('-') + '.png')) }
const there = (id) => ev(`!!${kb(id)}`)
const text = (id) => ev(`(${kb(id)} || {}).innerText || ''`)
const checked = (id) => ev(`(${kb(id)} || document.body).getAttribute('aria-checked')`)
const sent = async () => JSON.parse(await ev('JSON.stringify(window.__SENT__.splice(0))'))
const fits = () => ev(`(() => { const p = document.querySelector('.kbmsl-v5'), b = p.getBoundingClientRect(); return JSON.stringify([...p.querySelectorAll('button, input, h2')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > b.right + 1 || r.left < b.left - 1) && !e.closest('.quiet, .hMini') }).map((e) => (e.dataset.kb || e.textContent).slice(0, 40)).slice(0, 5)) })()`)
// A new instance greets with DSH's « Preview Notice », over everything.
const seatReady = async () => { await waitFor(page, `(() => { const b = [...document.querySelectorAll('[role="dialog"][aria-label="Preview Notice"] button')].find((e) => /Continue/.test(e.textContent)); if (b) b.click(); return !b && !!${kb('model-seat')} })()`, 20000); await sleep(1200) }
const openSeat = async () => {
  if (!(await ev(`!!document.querySelector('.kbmsl-v5')`))) await press('model-seat')
  if (!(await waitFor(page, `!!document.querySelector('.kbmsl-v5 .body')`, 15000))) throw new Error('the panel did not open')
  await sleep(700)
}
const reset = async () => {
  await ev(`Promise.all([fetch('/kybernos-auto/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ autoScope: 'all', autoWhitelist: [] }) }), fetch('/kybernos-auto/routing/settings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ routingTasks: 'same', routingCreations: { image: { mode: 'ask' }, video: { mode: 'ask' }, audio: { mode: 'ask' } } }) })]).then(() => 1)`)
  await sent()
}

try {
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB })
  if (DARK) await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }) }
  await ev('location.reload(), 1'); await sleep(2000)
  if (!(await waitFor(page, `!!${kb('model-seat')}`, 15000))) await chooseWorkspace(page)
  await seatReady()
  await reset(); await ev('location.reload(), 1'); await sleep(1500); await seatReady()
  await shot('composer')

  const lit = (js) => ev(`!!(${js})`)
  const esc = async () => { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(400) }
  const clean = async (what) => check('nothing sticks out: ' + what, (await fits()) === '[]', await fits())
  const rowOf = (sel, re) => `[...document.querySelectorAll('.kbmsl-v5 ${sel}')].find((e) => ${re}.test(e.textContent))`

  console.log('Simple')
  await openSeat(); await shot('simple-auto'); await clean('Auto')
  check('Auto shows its priority, no list, no part of « Advanced »', await checked('model-seat-who-all') === 'true' && await there('auto-pane-lean') && !(await lit(`document.querySelector('.kbmsl-v5 .model')`)) && !(await there('model-seat-role-kaby')) && !(await there('model-seat-place')) && await checked('model-seat-advanced') === 'false')
  check('nothing to confirm yet', !(await there('model-seat-confirm')))
  await press('model-seat-who-me'); await shot('simple-list'); await clean('the list')
  check('« I choose » opens the search, the filters and every model', await there('model-seat-search') && await there('model-seat-chip-europe') && await ev(`document.querySelectorAll('.kbmsl-v5 .model').length >= 20`) && await lit(`!document.querySelector('.kbmsl-v5 .model .abadge')`))
  await press('model-seat-provider'); await shot('providers'); await clean('providers'); await esc()
  check('Escape closes the providers first', !(await lit(`document.querySelector('.kbmsl-v5 .popup')`)) && await there('model-seat-search'))
  const star = `[...document.querySelectorAll('.kbmsl-v5 .model')].find((e) => /Claude Opus|GPT-5/.test(e.textContent)).querySelector('.star')`
  await click(star, 'star'); await sleep(600); await shot('favorite')
  check('the star opens the level kept with the favorite, the row stays in place', await there('model-seat-fav-level') && await lit(`${kb('model-seat-fav-level')}.previousElementSibling.matches('.model')`))
  await click(`[...${kb('model-seat-fav-level')}.querySelectorAll('.lvN button')].at(-1)`, 'the highest level'); await sleep(500)
  const kept = await ev(`${kb('model-seat-fav-level')}.previousElementSibling.querySelector('.star').innerText`)
  await press('model-seat-fav-done')
  await click(`document.querySelector('.kbmsl-v5 .star.leveled').parentNode.querySelector('.pick')`, 'the favorite'); await shot('chosen'); await clean('the chosen model')
  check('picking the favorite folds the list and takes its level', await there('model-seat-chosen') && !(await there('model-seat-search')) && await ev(`document.querySelector('.kbmsl-v5 .lvN .at').innerText`) === kept && (await text('model-seat-confirm')).includes(kept), kept)
  await press('model-seat-change'); await shot('favorites-first')
  check('« Change » opens the list again, favorites first', await ev(`/Favorites|Favoris/.test(document.querySelector('.kbmsl-v5 .section').innerText)`))
  await click(`document.querySelector('.kbmsl-v5 .star.leveled')`, 'the star again'); await press('model-seat-unfav')
  if (await there('model-seat-help')) {
    await press('model-seat-help'); await sleep(900); await shot('help'); check('the help plays in the window', await there('model-seat-help-stage') && (await text('model-seat-help-says')).length > 10); await clean('the help')
    await click(`document.querySelectorAll('.kbmsl-v5 .hChap button')[6]`, 'the part « Advanced »'); await sleep(2600); await shot('help-advanced'); await esc()
    check('Escape leaves the help, not the window', !(await there('model-seat-help-stage')) && await lit(`document.querySelector('.kbmsl-v5')`))
  }

  console.log('« Advanced »')
  await press('model-seat-who-all'); await press('model-seat-advanced'); await sleep(600); await shot('advanced-auto'); await clean('Kaby on Auto')
  check('three lines, Kaby open', await there('model-seat-role-tasks') && await there('model-seat-role-make') && await ev(`${kb('model-seat-role-kaby')}.getAttribute('aria-expanded')`) === 'true')
  await press('model-seat-auto-choose'); await sleep(400); await shot('auto-models'); await clean('the models of Auto')
  const count = () => ev(`${kb('model-seat-auto-count')}.innerText`)
  const c0 = await count(); await press('model-seat-deselect-all'); const c1 = await count(); await press('model-seat-select-all'); const c2 = await count()
  check('« Deselect all » then « Select all » move the count', /^0 /.test(c1) && c1 !== c0 && c2 !== c1, [c0, c1, c2])
  await press('model-seat-page-done')
  await press('model-seat-place'); await shot('computer-menu')
  check('the computers, the one that is off cannot be chosen', await lit(`[...${kb('model-seat-place-menu')}.querySelectorAll('.op')].some((e) => /Archive/.test(e.textContent) && e.disabled)`))
  await click(rowOf('.op', '/Studio/'), 'Studio'); await shot('kaby-on-computer'); await clean('Kaby on a computer')
  check('nothing is written before Confirm', (await sent()).length === 0)
  await press('model-seat-role-tasks'); await shot('subtasks-auto')
  check('Kaby is on Studio, its subtasks too, and Auto picks for both', /Studio/.test(await text('model-seat-place-with')) && await there('model-seat-follow') && !(await there('model-seat-tasks-auto')))

  console.log('Creations')
  await press('model-seat-role-make'); await shot('creations-ask'); await clean('creations')
  await press('model-seat-make-image-auto'); await press('model-seat-make-video-one'); await shot('creations-set')
  await press('model-seat-make-choose-image'); await shot('creations-auto-models'); await clean('the models of the pictures')
  check('a model that cannot be used says why', await lit(`${rowOf('.pick', '/GPT Image/')}.getAttribute('aria-disabled') === 'true'`))
  await press('model-seat-back')
  await press('model-seat-make-choose-video'); await click(rowOf('.pick', '/Kling/'), 'Kling')
  check('« Always one » comes back with the model picked', /Kling/.test(await text('model-seat-make-video')) && !(await there('model-seat-page')))

  console.log('Leaving and Confirm')
  await press('model-seat-cancel'); check('Cancel drops the draft', (await sent()).length === 0 && !(await lit(`document.querySelector('.kbmsl-v5')`)))
  await openSeat(); check('« Advanced » is kept', await checked('model-seat-advanced') === 'true')
  await press('model-seat-role-tasks'); await press('model-seat-place'); await click(rowOf('.op', '/Studio/'), 'Studio')
  await press('model-seat-role-make'); await press('model-seat-make-image-auto'); await press('model-seat-make-video-one'); await press('model-seat-make-choose-video'); await click(rowOf('.pick', '/Kling/'), 'Kling')
  await esc(); await shot('leaving'); check('leaving with changes asks first', await there('model-seat-ask'))
  await press('model-seat-ask-apply'); await sleep(1500); await shot('confirmed')
  const w = await sent()
  check('Confirm writes the computer first, then the creations', w[0]?.join() === 'computer,hybrid,c1' && w.some((x) => x[0] === 'routing/settings' && x[1].routingCreations?.image?.mode === 'auto' && x[1].routingCreations?.video?.one === 'kybernos/kling'), w)
  const st = JSON.parse(await ev(`fetch('/kybernos-auto/seat', { cache: 'no-store' }).then((r) => r.text())`))
  check('the real host kept them', st.creations?.image?.mode === 'auto' && st.creations?.video?.one === 'kybernos/kling' && st.creations?.audio?.mode === 'ask', st.creations)
  await ev(`localStorage.setItem('kb.model.advanced.v1', '0'), location.reload(), 1`); await sleep(1500); await seatReady()
  await openSeat(); await shot('beyond'); check('Simple says what else is set', await there('model-seat-beyond'), await text('model-seat-beyond'))
  await press('model-seat-basic'); await shot('back-to-basic'); check('« Back to basic » waits for Confirm', !(await there('model-seat-beyond')) && await there('model-seat-confirm'))
  await reset()
} catch (e) { console.log('ERROR', e.message); await shot('error'); fails += 1 } finally { await live.close() }
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
