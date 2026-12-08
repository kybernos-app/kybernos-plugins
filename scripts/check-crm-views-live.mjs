#!/usr/bin/env node
// The pinned CRM app with the business base on the REAL GUI of a sandbox or of the development install: the contacts page offers the base's views beside its own
// list, a trade's table shows its saved views (list, cards, board, map), a filter set from the CRM narrows the rows and is saved in the view (read back from
// /kybernos-db/state, then put back), and no page error. The CRM must be pinned (url /kybernos/apps/crm) and the base must have a trade.
//
//   KB_HOST=127.0.0.1:3098 DSH_HOME=~/.kybernos-dev/home/.dsh node scripts/check-crm-views-live.mjs [--shots <dir>]
//
// The CRM runs in a sandboxed srcdoc frame, out of process: it is driven through its own DevTools target (type 'iframe'), not from the page.
// Never against :3080 (the owner's app). Exit code: 0 all green, 1 a check failed, 3 not run.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { connect, cookieDeSession } from './cdp-lib.mjs'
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
const headers = { cookie: cookie.nom + '=' + cookie.valeur, origin: 'http://' + host }
const get = async (path) => (await fetch('http://' + host + path, { headers })).json()
const pinned = await get('/kybernos/pinned-apps').catch(() => null)
const crm = pinned && Array.isArray(pinned.apps) ? pinned.apps.find((a) => a.url === '/kybernos/apps/crm') : undefined
if (crm === undefined) { console.error('○ not run: the CRM is not pinned here'); process.exit(3) }
const st = await get('/kybernos-db/state')
const base = st.dbs.find((d) => Array.isArray(d.modules) && d.modules.some((m) => m.source !== 'core' && m.state === 'active' && m.objects.length > 0))
if (base === undefined) { console.error('○ not run: no business base with a trade yet'); process.exit(3) }
const trade = base.modules.find((m) => m.source !== 'core' && m.state === 'active' && m.objects.length > 0)
const key = trade.objects[0]
const obj = base.objects.find((o) => o.key === key)
const choice = obj.fields.find((f) => f.type === 'choice' && Array.isArray(f.options) && f.options.length > 0)
const table = obj.views.find((v) => v.kind === 'table')

const live = await openLivePage({ width: 1400, height: 900 }).catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
const { page } = live
let frame = null
const shot = async (name) => { if (shotsDir !== null) { try { await page.shot(join(shotsDir, name + '.png')) } catch (e) { console.log('     (no screenshot ' + name + ')') } } }
const fe = async (js) => { const r = await frame.evalJs('(async () => { ' + js + ' })()', 15000); return r.err ? { err: r.err } : r.val }
const change = (sel, value) => `const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); return true`
try {
  await sleep(2500)
  await page.evalJs(`window.__KB_OPEN__({ view: 'pinned-app', pinnedAppId: ${JSON.stringify(crm.id)} })`, 8000)
  await sleep(9000)
  const port = new URL(page.info.webSocketDebuggerUrl).port
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
  const ifr = targets.filter((t) => t.type === 'iframe')
  check('the CRM frame is there', ifr.length > 0)
  if (ifr.length === 0) throw new Error('no frame')
  frame = await connect(ifr[ifr.length - 1])
  await fe(`window.__errs = []; window.addEventListener('error', (e) => window.__errs.push(String(e.message))); return 1`)
  const tabs = await fe(`document.querySelector('[data-page=contacts]').click(); return [...document.querySelectorAll('.bv-tab')].map((e) => e.innerText)`)
  check('the contacts page has the CRM list and the base\'s views', Array.isArray(tabs) && tabs[0] === 'CRM' && tabs.length > 1, tabs)
  await sleep(800)
  await fe(`document.querySelectorAll('.bv-tab')[1].click(); return 1`)
  await sleep(3000)
  check('a base view of the contacts draws its rows', (await fe(`return document.querySelectorAll('.bv-table tbody tr, .bv-card').length`)) > 0)
  await shot('01-contacts')
  await fe(`document.querySelector('[data-page="biz:${key}"]').click(); return 1`)
  await sleep(3500)
  const kinds = await fe(`return [...document.querySelectorAll('.bv-tab')].length`)
  check('« ' + obj.label + ' » has a tab per saved view', kinds === obj.views.length, { kinds, views: obj.views.length })
  for (const [i, v] of obj.views.entries()) {
    await fe(`document.querySelectorAll('.bv-tab')[${i}].click(); return 1`)
    await sleep(2500)
    const drawn = await fe(`return document.querySelectorAll('.bv-table, .bv-cards, .bv-board, .bv-cal, .bv-map, .lempty').length`)
    check('the view « ' + v.name + ' » (' + v.kind + ') draws', drawn > 0)
    if (v.kind === 'map') {
      await sleep(7000)
      const real = await fe(`return { canvas: !!document.querySelector('.bv-geo .maplibregl-canvas'), pins: document.querySelectorAll('.bv-mpin').length }`)
      check('the map is the street map with its pins', real && real.canvas === true && real.pins > 0, real)
    }
    await shot('02-' + v.kind + '-' + i)
  }
  await fe(`document.querySelector('[data-open-biz]').click(); return 1`)
  await sleep(2500)
  const sheet = await fe(`return { head: !!document.querySelector('.rec-head .rec-title'), grid: document.querySelectorAll('.rec-grid .rec-f').length, edit: !!document.getElementById('edit-biz-btn') }`)
  check('a row opens as a sheet: title, details in a grid, Edit', sheet && sheet.head && sheet.grid > 0 && sheet.edit, sheet)
  await shot('03-sheet')
  // the form edits every field of the row: its photos as a gallery that takes new ones, its tags and its links as pickers (nothing is saved here)
  await fe(`document.getElementById('edit-biz-btn').click(); return 1`)
  await sleep(3000)
  const form = await fe(`return { gallery: document.querySelectorAll('.bz-gal [data-bz-up]').length, linked: document.querySelectorAll('#biz-form .bz-opts, #biz-form select').length, aside: /on the Apps page/.test(document.getElementById('biz-form').textContent) }`)
  const editable = obj.fields.filter((f) => f.type === 'attachment').length
  check('the form edits the photos, the tags and the links of the row', form && form.gallery === editable && form.aside === false, form)
  await fe(`document.getElementById('cancel-biz').click(); return 1`)
  await fe(`document.querySelector('[data-page="biz:${key}"]').click(); return 1`)
  await sleep(2000)
  if (choice && table) {
    const at = obj.views.indexOf(table)
    await fe(`document.querySelectorAll('.bv-tab')[${at}].click(); return 1`)
    await sleep(2500)
    const all = await fe(`return document.querySelectorAll('.bv-table tbody tr').length`)
    await fe(`document.querySelector('[data-bv-pop=filter]').click(); document.querySelector('[data-bv-add-cond]').click(); return 1`)
    await sleep(600)
    await fe(change('[data-bv=fk]', choice.key))
    await sleep(800)
    await fe(change('[data-bv=fv]', choice.options[0].key))
    await sleep(3500)
    const some = await fe(`return document.querySelectorAll('.bv-table tbody tr').length`)
    check('a filter on « ' + choice.label + ' » narrows the list', some < all || all === 0, { all, some })
    const saved = (await get('/kybernos-db/state')).dbs.find((d) => d.id === base.id).objects.find((o) => o.key === key).views.find((v) => v.id === table.id)
    check('the filter is saved in the view', saved.state.flt.items.some((c) => c.k === choice.key), saved.state)
    await shot('04-filtered')
    await fetch('http://' + host + '/kybernos-db/view', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ db: base.id, object: key, op: 'save', view: table }) })
  }
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(1200)
  check('no sideways scroll at 390 px', (await fe('return document.documentElement.scrollWidth - document.documentElement.clientWidth')) <= 0)
  await shot('05-phone')
  const errs = await fe('return window.__errs')
  check('no page error in the CRM', Array.isArray(errs) && errs.length === 0, errs)
} finally {
  if (frame !== null) frame.close()
  await live.close()
}
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
