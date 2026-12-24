#!/usr/bin/env node
// Memory notes that steer AI Routing, driven for real (Auto Mode lot 4, 2026-12-18): a lesson tagged #privacy is read once into a rule
// that locks its chip in the model picker (the tooltip quotes the note) and shows in the Auto Mode pane's « From memory »; a #routing
// lesson is a recipe there too. On the Memory page: the tag filter, the #routing / #privacy tags a click puts or takes away, and the
// « How Kaby uses it » line.
// Sandbox only: it adds two lessons to the sandbox's `default` team and deletes them at the end; it refuses the real DSH (:3080).
//
//   source scripts/sandbox/env.sh && node scripts/check-memory-routing-live.mjs                      desktop, mouse
//   source scripts/sandbox/env.sh && MOBILE=1 W=390 H=780 node scripts/check-memory-routing-live.mjs  phone, touch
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
// A chat that was never started can lose its workspace a few seconds after a reload: pick it again.
const reload = async () => { await ev('location.reload(), 1'); await sleep(6000); if (!(await ev(`!!${seat}`))) await chooseWorkspace(page); await waitFor(page, `!!${seat}`, 20000) }
const openSeat = async () => { if (!(await ev(`!!${menu}`))) await click(seat, 'seat'); await waitFor(page, `!!document.querySelector('.kbmsl-v5 .model')`, 15000); await waitFor(page, `!!document.querySelector('[data-kb="model-seat-auto-bar"]')`, 8000) }
const autoOn = () => ev(`document.querySelector('[data-kb="model-seat-who-all"]')?.getAttribute('aria-checked') === 'true'`)
const PRIV = 'Les données de mes patients ne doivent jamais être gardées par un fournisseur.'
const RECI = 'Pour le code, je préfère Opus qui pilote des workers DeepSeek.'
const made = []
try {
  if (MOBILE) { await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await page.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await ev('location.reload(), 1'); await sleep(1500) }
  let ok = await waitFor(page, `!!${seat}`, 20000)
  if (!ok) { await chooseWorkspace(page); ok = await waitFor(page, `!!${seat}`, 20000) }
  check('the seat is there', ok)
  // Two lessons, as a person would write them in Memory.
  for (const [text, tags] of [[PRIV, ['privacy']], [RECI, ['routing', 'code']]]) {
    const r = await post('/kybernos-memory/lessons/add', { kyber: 'default', text, tags })
    if (r.ok === true && r.lesson) made.push(r.lesson.id)
    check('a lesson tagged ' + tags.map(t => '#' + t).join(' ') + ' is saved with what Kaby reads in it', r.ok === true && (tags[0] === 'privacy' ? r.lesson.privacyRule && r.lesson.privacyRule.when.join() === 'health' : r.lesson.routingRecipe && r.lesson.routingRecipe.main.join() === 'opus'), r)
  }
  const mem = await getJ('/kybernos-auto/routing/memory')
  check('AI Routing reads the rule and the recipe', mem.ok === true && mem.regles.some(x => x.text === PRIV && x.rule.require.join() === 'zdr') && mem.recettes.some(x => x.text === RECI && x.uses === 0), mem)

  // The picker: « No data kept · ZDR » locked by the note, the tooltip quoting it.
  await reload(); await openSeat()
  if (!(await autoOn())) { await click(`document.querySelector('[data-kb="model-seat-who-all"]')`, 'Auto for everything'); await click(`document.querySelector('[data-kb="model-seat-confirm"]')`, 'confirm'); await sleep(600); await openSeat() }
  const chip = `document.querySelector('[data-kb="model-seat-chip-zdr"]')`
  check('the ZDR chip is locked by the memory', await ev(`${chip}?.dataset.locked === 'true'`) && await ev(`!!${chip}.querySelector('.lock svg')`))
  check('...its tooltip quotes the note', await ev(`(${chip}.getAttribute('title') || '').includes('Locked by your memory') && (${chip}.getAttribute('title') || '').includes(${JSON.stringify(PRIV)})`), await ev(`${chip}?.getAttribute('title')`))
  check('...the lock is an icon of 11 px, not stretched by the picker', await ev(`(() => { const r = ${chip}.querySelector('.lock svg').getBoundingClientRect(); return r.width <= 12 && r.height <= 12 })()`))
  check('...the other chips are not locked', await ev(`['free','local','europe'].every(k => document.querySelector('[data-kb="model-seat-chip-' + k + '"]')?.dataset.locked !== 'true')`))
  if (shots) await page.shot(join(shots, tag + '-chip.png'))
  if (MOBILE) await click(`document.querySelector('[data-kb="auto-open-settings"]')`, 'auto sliders')
  await waitFor(page, `document.querySelectorAll('[data-kb="auto-pane-memory-note"]').length >= 2`, 8000)
  const notes = await ev(`JSON.stringify([...document.querySelectorAll('[data-kb="auto-pane-memory-note"]')].map(li => li.innerText))`)
  check('« From memory » shows the rule in plain words', /Health data → this computer, My GPU or ZDR only/.test(notes), notes)
  check('...and the recipe with its count', /Coding → Claude Opus leads, DeepSeek for subagents and team members\.\s*·\s*recipe · 0×/.test(notes), notes)
  if (shots) { await ev(`(() => { const d = ${pane}; d.scrollTop = d.scrollHeight; return 1 })()`); await sleep(300); await page.shot(join(shots, tag + '-pane-memory.png')) }
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1`); await sleep(400)
  if (await ev(`!!${menu}`)) { await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 1`); await sleep(400) }

  // The Memory page: the tag filter, a note's tags, « How Kaby uses it ».
  await ev(`(window.__KB_SETTINGS_PAGE__ && window.__KB_SETTINGS_PAGE__(['kybernos-memory', 'memory'])), 1`)
  await waitFor(page, `!!document.querySelector('[data-act="manage"]')`, 15000)
  await sleep(800)
  await click(`document.querySelector('[data-sec="memory"] [data-act="manage"]')`, 'manage')
  // On the sandbox the « Manage » button does not answer a click (the same before lot 4, 2026-12-18): its own handler opens the list then.
  if (!(await waitFor(page, `!!document.querySelector('[data-kb="memory-tag-filter"]')`, 4000))) {
    console.log('  · « Manage » did not answer the click: its handler is called (known, not lot 4)')
    await ev(`(() => { const b = document.querySelector('button[data-act="manage"]'); const k = Object.keys(b).find(x => x.startsWith('__reactProps')); b[k].onClick(); return 1 })()`)
    await waitFor(page, `!!document.querySelector('[data-kb="memory-tag-filter"]')`, 10000)
  }
  check('the tag filter: all tags, #routing, #privacy', await ev(`['all','routing','privacy'].every(t => !!document.querySelector('[data-kb="memory-tag-filter"] [data-tag="' + t + '"]'))`))
  await click(`document.querySelector('[data-kb="memory-tag-filter"] [data-tag="privacy"]')`, 'privacy filter')
  await sleep(800)
  const ids = await ev(`JSON.stringify([...document.querySelectorAll('.kbmem-nrow[data-id]')].map(r => r.dataset.id))`)
  check('#privacy shows that lesson only', JSON.parse(ids).length === 1 && JSON.parse(ids)[0] === made[0], ids)
  if (shots) await page.shot(join(shots, tag + '-memory-filter.png'))
  await click(`document.querySelector('.kbmem-nrow[data-id]')`, 'the lesson')
  await waitFor(page, `!!document.querySelector('[data-kb="memory-how"]')`, 8000)
  const how = () => ev(`document.querySelector('[data-kb="memory-how"]').innerText`)
  check('« How Kaby uses it » gives the frozen rule', /Privacy rule, frozen: Health data → this computer, My GPU or ZDR only\. A chat cannot loosen it\./.test(await how()), await how())
  check('#privacy is on, #routing off', await ev(`document.querySelector('[data-kb="memory-note-tags"] [data-tag="privacy"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-kb="memory-note-tags"] [data-tag="routing"]').getAttribute('aria-pressed') === 'false'`))
  if (shots) { await ev(`document.querySelector('[data-kb="memory-how"]').scrollIntoView({ block: 'end' }), 1`); await sleep(300); await page.shot(join(shots, tag + '-memory-note.png')) }
  await click(`document.querySelector('[data-kb="memory-note-tags"] [data-tag="privacy"]')`, 'privacy off')
  await sleep(600)
  check('a click takes #privacy away: the note is context only, the rule is gone', /Not used for routing/.test(await how()) && !(await getJ('/kybernos-auto/routing/memory')).regles.some(x => x.text === PRIV), await how())
  await click(`document.querySelector('[data-kb="memory-note-tags"] [data-tag="privacy"]')`, 'privacy on')
  await sleep(600)
  const back = await getJ('/kybernos-auto/routing/memory')
  check('another click puts it back, read again from the same words', /Health data/.test(await how()) && back.regles.some(x => x.text === PRIV && x.rule.require.join() === 'zdr'))
} catch (e) { console.log('ERROR', e.message); fails++; if (shots) { try { await page.shot(join(shots, tag + '-error.png')); console.log(await ev(`document.querySelector('.kbmem-m')?.dataset.nv + ' | ' + (document.querySelector('[data-slot=main]')?.innerText || document.body.innerText).slice(0, 400)`)) } catch { /* no page */ } } } finally {
  for (const id of made) { try { const cur = (await getJ('/kybernos-memory/lessons?limit=200')).items.find(x => x.text === PRIV || x.text === RECI); if (cur) await post('/kybernos-memory/lessons/delete', { id: cur.id }) } catch { /* the page is gone */ } }
  await live.close()
}
console.log(fails ? fails + ' failed' : 'OK'); process.exit(fails ? 1 : 0)
