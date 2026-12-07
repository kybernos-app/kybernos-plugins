#!/usr/bin/env node
// The Modules tab of the business base (kybernos-db) on the REAL GUI of a sandbox or of the development install: the base opens, the Modules tab lists the
// core and the trades, turning a trade off asks first and archives its tables (read back from /kybernos-db/state), turning it on brings them back, and the page
// has no overflow at 390 px. The base must exist already (a theme seeded, or older template apps moved in at start).
//
//   KB_HOST=127.0.0.1:3098 DSH_HOME=~/.kybernos-dev/home/.dsh node scripts/check-modules-live.mjs [--shots <dir>]
//
// Never against :3080 (the owner's app). --shots <dir>: one PNG per state (kept outside git). Exit code: 0 all green, 1 a check failed, 3 not run.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { cookieDeSession } from './cdp-lib.mjs'
import { openLivePage } from './live-page.mjs'

const args = process.argv.slice(2)
const shotsDir = args.indexOf('--shots') >= 0 ? args[args.indexOf('--shots') + 1] : null
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })
const host = process.env.KB_HOST || ''
const dshHome = process.env.DSH_HOME || ''
if (host === '' || /:3080$/.test(host)) { console.error('○ not run: never the owner\'s app; KB_HOST is "' + host + '"'); process.exit(3) }
if (!/\.kybernos-(sandbox|dev)/.test(dshHome)) { console.error('○ not run: DSH_HOME is not a sandbox\'s or the development install\'s'); process.exit(3) }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 400))) }
}
const cookie = cookieDeSession(host)
if (cookie === null) { console.error('○ not run: the session secret is unreadable'); process.exit(3) }
const headers = { cookie: cookie.nom + '=' + cookie.valeur }
const state = async () => (await fetch('http://' + host + '/kybernos-db/state', { headers })).json()
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(150) } return last }

const first = await state().catch(() => null)
if (first === null || first.ok !== true) { console.error('○ not run: nothing answers on ' + host); process.exit(3) }
const base = first.dbs.find((d) => Array.isArray(d.modules) && d.modules.length > 1)
if (base === undefined) { console.error('○ not run: no business base with a trade module yet'); process.exit(3) }
const trade = base.modules.find((m) => m.source !== 'core' && m.state === 'active' && m.objects.length > 0)
const tablesOf = async () => (await state()).dbs.find((d) => d.id === base.id).objects.map((o) => o.key)

const live = await openLivePage({ width: 1400, height: 900 }).catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
const { page } = live
const ev = async (js, ms) => { const r = await page.evalJs(js, ms || 10000); return r.err ? { err: r.err } : r.val }
const shot = async (name) => { if (shotsDir !== null) { try { await page.shot(join(shotsDir, name + '.png')) } catch (e) { console.log('     (no screenshot ' + name + ')') } } }
const kb = (name, extra = '') => `[data-kb="${name}"]${extra}`
const exists = async (sel) => (await ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`)) > 0
const click = async (sel, wait = 400) => {
  await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e !== null) e.scrollIntoView({ block: 'nearest', behavior: 'instant' }); return 1 })()`)
  await sleep(150)
  const r = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e === null) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: r.width > 0 } })()`)
  if (r === null || r.err || r.shown !== true) return false
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 })
  await sleep(wait)
  return true
}
await ev(`window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(String(e.message))); 1`)

try {
  await sleep(2500)
  check('the Apps page opens', (await page.evalJs("window.__KB_OPEN__({ view: 'tables' }) === true", 8000)).val === true && (await until(() => exists(kb('apps-gallery')), 8000)) === true)
  await sleep(500)
  await shot('01-gallery')
  check('the base « ' + base.name + ' » has its card', await click(kb('apps-card', `[data-db="${base.id}"] button`)) || await click(kb('apps-card', `[data-db="${base.id}"]`)))
  check('the Modules tab is there', (await until(() => exists(kb('tables-tab-modules')), 6000)) === true)
  await click(kb('tables-tab-modules'))
  const cards = await ev(`[...document.querySelectorAll('[data-kb="modules-card"]')].map((e) => e.getAttribute('data-id') + ':' + e.getAttribute('data-state'))`)
  check('a card per module', Array.isArray(cards) && cards.length === base.modules.length && cards.includes('core:active'), cards)
  await shot('02-modules')
  const sw = kb('modules-card', `[data-id="${trade.id}"] [data-kb="modules-switch"]`)
  await click(sw)
  check('turning « ' + trade.name + ' » off asks first', (await until(() => exists(kb('apps-dialog')), 3000)) === true)
  await shot('03-confirm')
  await click(kb('modules-confirm'), 900)
  const off = await until(async () => { const t = await tablesOf(); return trade.objects.every((k) => !t.includes(k)) ? t : false }, 6000)
  check('its tables are archived (state)', Array.isArray(off), off)
  check('the card shows it off', (await until(() => exists(kb('modules-card', `[data-id="${trade.id}"][data-state="archived"]`)), 4000)) === true)
  await shot('04-off')
  await click(sw, 900)
  const on = await until(async () => { const t = await tablesOf(); return trade.objects.every((k) => t.includes(k)) ? t : false }, 6000)
  check('turning it on brings its tables back', Array.isArray(on), on)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(700)
  await shot('05-phone')
  check('no sideways scroll at 390 px', (await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0)
  const errs = await ev('window.__errs')
  check('no page error', Array.isArray(errs) && errs.length === 0, errs)
} finally {
  await live.close()
}
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
