// « Free with your own key » (Free models tab of Settings › AI Providers and Models), checked on a running GUI: the eight provider
// cards are drawn with their quota, note and key link; Connect stays off with no key; a key the provider refuses (Groq answers 401)
// is said as a key problem and writes nothing. With --write, a junk key on Kilo Gateway (whose model list is public) goes the whole way:
// route created with only its free models, key stored, then the proof call refused; the route is removed afterwards.
// Run it on the development install or a sandbox, never on :3080:
//   KB_SANDBOX_ROOT=~/.kybernos-dev bash -c 'source scripts/sandbox/env.sh && node scripts/check-free-keys-live.mjs --shots /tmp/shots'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host === '127.0.0.1:3080') { console.error('○ inconclusive: run it on the development install or a sandbox (KB_HOST), not on :3080.'); process.exit(3) }
const shotsAt = process.argv.indexOf('--shots')
const shotDir = shotsAt > 0 ? process.argv[shotsAt + 1] : null
if (shotDir !== null) mkdirSync(shotDir, { recursive: true })
const write = process.argv.includes('--write')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let fails = 0
const check = (label, cond, detail) => { if (cond) console.log('  ✓ ' + label); else { fails++; console.log('  ✗ ' + label + (detail !== undefined ? ' — ' + JSON.stringify(detail).slice(0, 400) : '')) } }

const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (js) => { const r = await page.evalJs(js); return r.val }
const shot = async (name) => { if (shotDir !== null) { try { await page.shot(join(shotDir, name + '.png')) } catch (e) { /* none */ } } }
// React reads the value through the native setter, then an input event.
const type = (sel, text) => val(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
// The declared routes: the provider cards of the Providers tab (the catalogue route lists every known provider, declared or not).
const routes = async () => {
  await val(`document.querySelector('[data-kbm="tab-providers"]').click(); true`)
  await sleep(1200)
  const r = await val(`Array.from(document.querySelectorAll('[data-kbm="prov-card"]')).map((c) => c.getAttribute('data-prov')).sort().join(',')`)
  await val(`document.querySelector('[data-kbm="tier-free"]').click(); true`)
  await sleep(1200)
  return r
}
const card = (id) => `[data-kbm="fk-card"][data-prov="${id}"]`
const waitDone = async (id, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const s = await val(`(() => { const c = document.querySelector('${card(id)}'); return c === null ? null : { busy: !!c.querySelector('[data-kbm="fk-go"]') && /…/.test(c.querySelector('[data-kbm="fk-go"]').innerText), err: (c.querySelector('[data-kbm="fk-err"]') || {}).innerText || null, done: (c.querySelector('[data-kbm="fk-done"]') || {}).innerText || null, proof: (c.querySelector('[data-kbm="fk-done"]') || { getAttribute: () => null }).getAttribute('data-proof') } })()`); if (s !== null && s.busy !== true && (s.err !== null || s.done !== null)) return s; await sleep(500) } return null }

try {
  await waitFor(page, `document.readyState === 'complete'`, 20000)
  await sleep(2500)
  // `--without-cloud` plays the owner's case: the Free LLMs module switched off. The tab and its own-key cards must still be there.
  const withoutCloud = process.argv.includes('--without-cloud')
  if (withoutCloud) await val(`(() => { delete window.__KB_FREE_LLMS__; return true })()`)
  const cloudOn = (await val(`!!window.__KB_FREE_LLMS__`)) === true
  check('Settings opens', (await openSettings(page)) === true)
  check('AI Providers and Models opens', (await goToSettingsPage(page, 'AI Providers and Models', { marker: `!!document.querySelector('[data-kbm="tabs"]')` })) === true)
  await val(`document.querySelector('[data-kbm="tier-free"]').click(); true`)
  await sleep(1500)
  const cards = await val(`Array.from(document.querySelectorAll('[data-kbm="fk-card"]')).map((c) => ({ id: c.getAttribute('data-prov'), quota: (c.querySelector('[data-kbm="fk-quota"]') || {}).innerText || '', note: (c.querySelector('[data-kbm="fk-note"]') || {}).innerText || '', link: (c.querySelector('[data-kbm="fk-make"]') || {}).href || '', go: (c.querySelector('[data-kbm="fk-go"]') || {}).disabled }))`)
  if (cloudOn) check('the « Free with your own key » section is under the Free LLMs panel', (await val(`(() => { const p = document.querySelector('[data-kfl="panneau"]'); const s = document.querySelector('[data-kbm="free-keys"]'); return p !== null && s !== null && (p.compareDocumentPosition(s) & 4) !== 0 })()`)) === true)
  else check('with Free LLMs off: the tab is there and draws the own-key cards alone', (await val(`!document.querySelector('[data-kfl="panneau"]') && !!document.querySelector('[data-kbm="free-keys"]')`)) === true)
  check('nine provider cards', Array.isArray(cards) && cards.length === 9, cards && cards.map((c) => c.id))
  check('every card says its quota and its note, never a raw key', Array.isArray(cards) && cards.every((c) => c.quota.length > 5 && c.note.length > 10 && !/kb\.fk\./.test(c.quota + c.note)), cards)
  check('every card links to the page that makes the key (https)', Array.isArray(cards) && cards.every((c) => /^https:\/\//.test(c.link)), cards && cards.map((c) => c.link))
  check('Connect stays off while no key is typed', Array.isArray(cards) && cards.every((c) => c.go === true || c.go === undefined))
  // The logos come from the provider catalogue, read once by the tab (kbCatLoad): a card left on its initial is a catalogue that never loaded.
  const logos = async () => val(`Array.from(document.querySelectorAll('[data-kbm="fk-card"]')).map((c) => ({ id: c.getAttribute('data-prov'), chip: !!c.querySelector('.kbmp-logo-chip') }))`)
  let seen = null
  for (let i = 0; i < 16; i += 1) { seen = await logos(); if (Array.isArray(seen) && seen.filter((x) => x.chip).length <= 2) break; await sleep(500) }
  check('the cards show the providers\' logos, not their initials (at most two without a logo in the catalogue)', Array.isArray(seen) && seen.filter((x) => x.chip).length <= 2, seen && seen.filter((x) => x.chip).map((x) => x.id))
  await val(`document.querySelector('[data-kbm="free-keys"]').scrollIntoView(); true`)
  await sleep(300)
  await shot('free-keys-1400')

  // A key the provider refuses: Groq answers 401 on its model list. Nothing is written.
  const routesBefore = await routes()
  await type(card('groq') + ' [data-kbm="fk-key"]', 'gsk_kybernos-check-0000')
  await sleep(200)
  await val(`document.querySelector('${card('groq')} [data-kbm="fk-go"]').click(); true`)
  const g = await waitDone('groq', 30000)
  check('a refused key is said as a key problem', g !== null && g.err !== null && /401|key|clé/i.test(g.err), g)
  const routesAfter = await routes()
  check('and nothing is written', routesBefore === routesAfter, { routesBefore, routesAfter })
  await shot('free-keys-refused')

  if (write) {
    const had = String(routesAfter).split(',').indexOf('kilo') >= 0
    if (had === true) console.log('  ○ Kilo Gateway already declared here: the write path is skipped (it would change a real route).')
    else {
      await type(card('kilo') + ' [data-kbm="fk-key"]', 'kilo-kybernos-check-0000')
      await sleep(200)
      await val(`document.querySelector('${card('kilo')} [data-kbm="fk-go"]').click(); true`)
      const o = await waitDone('kilo', 90000)
      check('a key on Kilo Gateway goes the whole way: free models added', o !== null && o.done !== null && /\d+/.test(o.done), o)
      check('and the proof call says the key was refused', o !== null && o.proof === 'key', o)
      await sleep(800)
      const rows = await val(`(() => { const c = document.querySelector('${card('kilo')}'); return c === null ? null : (c.querySelector('[data-kbm="fk-linked"]') || {}).innerText || '' })()`)
      check('the card now says « Connected · n models »', typeof rows === 'string' && /\d/.test(rows), rows)
      await shot('free-keys-written')
      const now = String(await routes()).split(',')
      check('the route is declared, with the free models it found', now.indexOf('kilo') >= 0, now)
      // A provider switched off earlier keeps its name (« parked »): connecting a key again must switch it back on, not answer
      // « This provider already exists » (Groq and NVIDIA in the owner's app, 2026-12-08).
      await val(`document.querySelector('[data-kbm="tab-providers"]').click(); true`)
      await sleep(1200)
      await val(`document.querySelector('[data-kbm="prov-card"][data-prov="kilo"] [data-kbm="prov-switch"]').click(); true`)
      await sleep(400)
      await val(`document.querySelector('[data-kbm="prov-off-ok"]').click(); true`)
      await sleep(3000)
      const off = await val(`!!document.querySelector('[data-kbm="prov-card-off"][data-prov="kilo"]')`)
      check('switched off on the Providers tab (parked)', off === true, off)
      await val(`document.querySelector('[data-kbm="tier-free"]').click(); true`)
      await sleep(1500)
      await val(`(() => { const b = document.querySelector('${card('kilo')} [data-kbm="fk-again"]'); if (b) b.click(); return true })()`)
      await sleep(300)
      await type(card('kilo') + ' [data-kbm="fk-key"]', 'kilo-kybernos-check-0000')
      await sleep(200)
      await val(`document.querySelector('${card('kilo')} [data-kbm="fk-go"]').click(); true`)
      const again = await waitDone('kilo', 90000)
      check('a key on a switched-off provider switches it back on and connects (no « already exists »)', again !== null && again.done !== null && !/already exists|existe déjà/i.test(JSON.stringify(again)), again)
      const back = String(await routes()).split(',')
      check('and the route is active again', back.indexOf('kilo') >= 0, back)
      // Clean up: delete the route through the page's own Delete dialog (type the slug, confirm).
      await val(`document.querySelector('[data-kbm="tab-providers"]').click(); true`)
      await sleep(1200)
      await val(`document.querySelector('[data-kbm="prov-card"][data-prov="kilo"] [data-kbm="prov-more"]').click(); true`)
      await sleep(300)
      await val(`document.querySelector('[data-kbm="prov-delete"]').click(); true`)
      await sleep(400)
      await type('[data-kbm="prov-del-type"]', 'kilo')
      await sleep(300)
      await val(`document.querySelector('[data-kbm="prov-del-ok"]').click(); true`)
      await sleep(3000)
      const gone = await val(`!document.querySelector('[data-kbm="prov-card"][data-prov="kilo"]')`)
      check('the test route is removed again', gone === true)
    }
  }
  const errs = await val(`(window.__kbErrors || []).length`)
  check('no error caught by the page', errs === undefined || errs === 0, errs)
} finally {
  await live.close()
}
console.log('\n' + (fails === 0 ? 'FREE KEYS — all checks pass' : 'FREE KEYS — ' + fails + ' failure(s)'))
process.exit(fails === 0 ? 0 : 1)
