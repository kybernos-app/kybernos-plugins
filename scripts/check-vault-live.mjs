#!/usr/bin/env node
// The Vault page of Settings on a REAL GUI: it opens, adds a login through the form, keeps the secret out of the page until a confirmed click, takes it out again after
// 10 seconds and on navigation, asks the host for nothing outside /kybernos-vault/, and holds on a phone width, in French and in English, in the light and the dark scheme.
//
//   source scripts/sandbox/env.sh && scripts/sandbox/start.sh      # an isolated instance serving this checkout (restart it after a host edit)
//   node scripts/check-vault-live.mjs [--shots <dir>]               # the pictures are for the report: never commit them (AGENTS.md rule 4)
//
// It REFUSES to run against the real DSH (127.0.0.1:3080) or without an isolated DSH_HOME. It adds one item to the isolated instance's vault and removes it at the end
// (through the page's own route). The bundle must be switched on in the sandbox profile (it is off by default): otherwise the check is inconclusive and says so.
// Language: the page's language is read from `window.__KB_LANG_RESOLVE__`; the check overrides that function in the throw-away browser, so DSH's stored language is never touched.
// Exit code: 0 all green, 1 a check failed, 3 inconclusive (GUI down / the page did not open).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'

const args = process.argv.slice(2)
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const HOST = process.env.KB_HOST || '127.0.0.1:3080'
const DSH_HOME = process.env.DSH_HOME || ''
if (HOST === '127.0.0.1:3080') { console.error('○ inconclusive: this check writes to the DSH it talks to; use an isolated instance (scripts/sandbox/), never :3080.'); process.exit(3) }
if (!DSH_HOME.includes('.kybernos-sandbox')) { console.error('○ inconclusive: DSH_HOME is not an isolated instance (' + (DSH_HOME || 'unset') + '). Run: source scripts/sandbox/env.sh'); process.exit(3) }
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 260))) }
}

// A test secret made for this run: it is not a real one, and it is looked for in the page, never printed.
const SECRET = 'Vt-' + Math.random().toString(36).slice(2, 10) + '-Zq9'
const NAME = 'Check ' + Math.random().toString(36).slice(2, 6)

const live = await openLivePage({ width: 1400, height: 1000 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (e, ms) => (await page.evalJs(e, ms)).val
const shot = async (name) => { if (shotsDir !== null) await page.shot(join(shotsDir, name + '.png')) }
const q = (sel) => JSON.stringify(sel)
const click = async (sel) => {
  const r = await val(`(() => { const e = document.querySelector(${q(sel)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
  if (!r) return false
  for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x: r.x, y: r.y, button: 'left', clickCount: 1 })
  await sleep(250)
  return true
}
const typeInto = async (sel, text) => {
  await click(sel)
  await val(`(() => { const e = document.querySelector(${q(sel)}); e.focus(); e.select && e.select() })()`)
  await page.send('Input.insertText', { text })
  await sleep(120)
}
const present = (sel) => val(`!!document.querySelector(${q(sel)})`)
const pageText = () => val(`(document.querySelector('[data-kb="vault-page"]') || document.body).innerText`)
const pageHtml = () => val(`document.documentElement.outerHTML`)
const marker = `!!document.querySelector('[data-kb="vault-page"]') && !document.querySelector('[data-kb="vault-loading"]')`

const openVault = async (label) => {
  if (!(await openSettings(page))) return false
  return goToSettingsPage(page, label, { marker, markerMs: 15000 })
}
const resources = () => val(`JSON.stringify(performance.getEntriesByType('resource').map((r) => r.name))`).then((s) => JSON.parse(s))

let createdId = null
try {
  await sleep(1500)
  const before = await resources()
  if (!(await openVault(/^(Vault|Coffre)$/))) { console.error('○ inconclusive: the Vault page did not open (is the bundle switched on in the sandbox profile? it is off by default)'); await live.close(); process.exit(3) }
  const origin = await val('location.origin')
  const asked = (await resources()).filter((n) => !before.includes(n))

  console.log('the page opens')
  const status = await val(`fetch('/kybernos-vault/status').then((r) => r.json()).then((j) => JSON.stringify({ ok: j.ok, available: j.available, keySource: j.keySource }))`).then((s) => JSON.parse(s))
  check('the host answers /kybernos-vault/status', status.ok === true, status)
  check('the page is drawn, with its title and the Add button', (await present('[data-kb="vault-page"] [data-act="menu"]')) && /Vault|Coffre/.test(await pageText()))
  check('nothing outside the host was asked while the page loaded (no icon service, no font, no script)', asked.every((n) => n.startsWith(origin)), asked.filter((n) => !n.startsWith(origin)))
  check('and what was asked of the vault is under /kybernos-vault/ only', asked.filter((n) => /vault/i.test(n)).every((n) => n.startsWith(origin + '/kybernos-vault/')), asked.filter((n) => /vault/i.test(n)))
  await shot('01-start-en-light')
  if (status.available !== true) { check('Hands is available in this sandbox (otherwise the rest cannot run)', false, status); throw new Error('stop') }

  console.log('add a login through the form')
  await click('[data-act="menu"]')
  check('the Add menu offers all five kinds including S3', (await val(`document.querySelectorAll('[data-kb="vault-add-menu"] [data-act="new"]').length`)) === 5 && await present('[data-act="new"][data-v="s3"]'))
  await click('[data-act="new"][data-v="login"]')
  await typeInto('[data-kb="vault-in-name"]', NAME)
  await typeInto('[data-kb="vault-in-user"]', 'check@example.com')
  await typeInto('[data-kb="vault-in-pw"]', SECRET)
  await typeInto('[data-kb="vault-in-origin0"]', 'check.example.com')
  check('the password field is a password field', (await val(`document.querySelector('[data-kb="vault-in-pw"]').type`)) === 'password')
  await shot('02-form-en-light')
  await click('[data-act="save"]')
  check('the item is in the list', (await waitFor(page, `[...document.querySelectorAll('[data-kb="vault-item"]')].some((e) => e.innerText.includes(${JSON.stringify(NAME)}))`, 10000)) !== null)
  createdId = await val(`fetch('/kybernos-vault/list').then((r) => r.json()).then((j) => (j.entries.find((e) => e.name === ${JSON.stringify(NAME)}) || {}).id || null)`)
  check('the host holds it', typeof createdId === 'string', createdId)
  check('the page does not hold the password after saving (text and HTML)', !(await pageText()).includes(SECRET) && !(await pageHtml()).includes(SECRET))
  const mem = await val(`JSON.stringify(Object.keys(localStorage).concat(Object.keys(sessionStorage)).filter((k) => (localStorage.getItem(k) || sessionStorage.getItem(k) || '').includes(${JSON.stringify(SECRET)})))`)
  check('nor the browser storage', mem === '[]', mem)

  console.log('show it, with the confirmation')
  await click(`[data-kb="vault-item"]`)
  await sleep(500)
  await shot('03-detail-en-light')
  await click('[data-act="eye"][data-field="password"]')
  check('the eye asks « Confirm it is you » first, and the password is still not in the page', (await present('[data-kb="vault-confirm"]')) && /Confirm it is you|Confirme que c['’]est toi/.test(await pageText()) && !(await pageHtml()).includes(SECRET))
  check('it says plainly that it is not Touch ID', /not Touch ID|pas Touch ID/i.test(await pageText()))
  await shot('04-confirm-en-light')
  await click('[data-act="confirm"]')
  const seen = await waitFor(page, `document.documentElement.outerHTML.includes(${JSON.stringify(SECRET)})`, 5000)
  check('after the confirmation the password is in the page', seen !== null)
  await shot('05-shown-en-light')
  await sleep(10800)
  check('and 10 seconds later it is out of the page again', !(await pageHtml()).includes(SECRET))
  await click('[data-act="eye"][data-field="password"]'); await click('[data-act="confirm"]')
  await waitFor(page, `document.documentElement.outerHTML.includes(${JSON.stringify(SECRET)})`, 5000)
  // The page's own link to the documentation is always there (the Suite's « ? » only when the catalogue has a card for the page).
  await click('[data-kb="vault-doclink"] [data-act="doc"]')
  await sleep(400)
  check('leaving the item takes it out at once', !(await pageHtml()).includes(SECRET))
  check('the documentation opens in the page with its five parts', (await present('[data-kb="vault-doc"]')) && (await val(`document.querySelectorAll('[data-kb="vault-doc"] h3').length`)) === 5)
  await shot('06-doc-en-light')

  console.log('the activity says what happened, never a value')
  const act = await val(`fetch('/kybernos-vault/activity?limit=50').then((r) => r.text())`)
  check('the activity answer holds no value', !act.includes(SECRET) && !/check@example\.com/.test(act))
  check('it has the add and the reveal', /"action":"add"/.test(act) && /"action":"reveal"/.test(act))

  console.log('the phone width')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(700)
  await val(`window.dispatchEvent(new Event('resize'))`); await sleep(400)
  // On a phone width DSH shows the menu first: press the Vault cell again to reach the page.
  await goToSettingsPage(page, /^(Vault|Coffre)$/, { marker, markerMs: 12000 })
  await sleep(500)
  const over = await val(`(() => { const p = document.querySelector('[data-kb="vault-page"]'); return p && p.getBoundingClientRect().width > 0 ? { page: p.scrollWidth - p.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, narrow: p.className.includes('narrow') } : null })()`)
  check('no horizontal overflow, and the page switched to its narrow layout', over !== null && over.page <= 1 && over.doc <= 1 && over.narrow === true, over)
  await shot('07-phone-doc-en-light')
  await page.send('Emulation.clearDeviceMetricsOverride')
  await sleep(500)

  console.log('the dark scheme')
  await val(`document.body.setAttribute('data-ds-dark-theme', '')`); await sleep(500)
  const ink = await val(`(() => { const rgb = (s) => (s.match(/[\\d.]+/g) || []).slice(0, 3).map(Number); const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); const e = document.querySelector('[data-kb="vault-doc"] h2') || document.querySelector('[data-kb="vault-page"] h1'); if (!e) return null; let bg = e; let b = [0, 0, 0, 0]; while (bg && bg !== document.documentElement) { const c = getComputedStyle(bg).backgroundColor; const m = c.match(/[\\d.]+/g) || []; if (m.length >= 3 && (m.length === 3 || Number(m[3]) > 0.9)) { b = m.slice(0, 3).map(Number); break } bg = bg.parentElement } const f = rgb(getComputedStyle(e).color); const l1 = L(f); const l2 = L(b); return { ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) } })()`)
  check('the heading is readable in the dark scheme (contrast 4.5:1 at least)', ink !== null && ink.ratio >= 4.5, ink)
  await shot('08-doc-en-dark')
  await val(`document.body.removeAttribute('data-ds-dark-theme')`)

  console.log('French, without touching DSH\'s language')
  await val(`window.__KB_LANG_RESOLVE__ = () => 'fr'`)
  await click('[data-act="back"]')
  await live.close().catch(() => {})
  const live2 = await openLivePage({ width: 1400, height: 1000 })
  const p2 = live2.page
  await p2.evalJs(`window.__KB_LANG_RESOLVE__ = () => 'fr'`)
  const okFr = (await openSettings(p2)) && (await goToSettingsPage(p2, /^(Vault|Coffre)$/, { marker, markerMs: 15000 }))
  check('the page opens a second time', okFr)
  if (okFr) {
    await p2.evalJs(`window.__KB_LANG_RESOLVE__ = () => 'fr'`)
    await sleep(300)
    const t = (await p2.evalJs(`(document.querySelector('[data-kb="vault-page"]') || document.body).innerText`)).val
    check('in French the page says « Ajouter » and speaks « tu »', /Ajouter/.test(t) && !/\b(vous|votre|vos)\b/i.test(t), t.slice(0, 160))
    if (shotsDir !== null) await p2.shot(join(shotsDir, '09-start-fr-light.png'))
  }
  await live2.close().catch(() => {})
} catch (e) {
  if (e.message !== 'stop') { fail += 1; console.log('  ✗ the check stopped: ' + e.message) }
} finally {
  // Put the sandbox back: the item made here goes, through the page's own route (the vault is the sandbox's, never the real one).
  try {
    const l3 = await openLivePage({ width: 1000, height: 800 })
    if (createdId !== null) {
      const r = await l3.page.evalJs(`fetch('/kybernos-vault/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: ${JSON.stringify(createdId)} }) }).then((r) => r.status)`)
      console.log('  · cleanup: the item made by this check was removed (' + r.val + ')')
    }
    await l3.close()
  } catch (e) { console.log('  · cleanup: ' + e.message + ' (remove the item named « ' + NAME + ' » by hand in the sandbox)') }
}
try { await live.close() } catch (e) { /* closed */ }
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
