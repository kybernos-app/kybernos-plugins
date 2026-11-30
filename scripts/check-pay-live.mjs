// Offers, payment and added budget on a REAL page, against the sandbox's REAL host routes and a FAKE Kybernos server (mock-up v6, lot C).
//
//   source scripts/sandbox/env.sh && node scripts/check-pay-live.mjs [--shots /tmp/shots] [--keep]
//   --keep: leave the sandbox running afterwards
//
// What is real: the DSH page, the sidebar footer and its menu, the offers and payment pages, « My subscription », every click and key (CDP input events), the host
// routes of kybernos-cloud, the state file. What is answered by this script: the Kybernos API, a stand-in started here on a local port (scripts/fake-kybernos.mjs
// with scripts/fake-billing.mjs; the sandbox is restarted with KYBERNOS_CLOUD_API and KYBERNOS_CLOUD_STATE pointing at it). No payment provider exists: a payment
// page is an address of the stand-in, and the script decides what became of it. The system browser is never opened: a stand-in `open` command, first on the
// sandbox's PATH, writes the address to a file.
//
// Sandbox only: it refuses :3080 (exit 3) and any DSH home that is not under .kybernos-sandbox. It restarts the sandbox and stops it when it ends.
// Exit 0 all good, 1 a check failed, 3 not run.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openLivePage, waitFor } from './live-page.mjs'
import { DEVICE_TOKEN, ME, PERSONAL as P, startFakeKybernos } from './fake-kybernos.mjs'
import { createFakeBilling } from './fake-billing.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host.endsWith(':3080')) { console.error('○ not run: this check must run against the sandbox (source scripts/sandbox/env.sh), never the real DSH on :3080'); process.exit(3) }
const DSH_HOME = process.env.DSH_HOME || ''
if (!DSH_HOME.includes('.kybernos-sandbox')) { console.error('○ not run: DSH_HOME is not an isolated instance (' + (DSH_HOME || 'unset') + '): source scripts/sandbox/env.sh'); process.exit(3) }
if (process.platform !== 'darwin') { console.error('○ not run: the stand-in browser opener is written for macOS'); process.exit(3) }
const shotsAt = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null
if (shotsAt !== null) mkdirSync(shotsAt, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
const failures = []
const check = (label, cond, detail) => {
  if (cond === true) { pass += 1; console.log('  ✓ ' + label) } else { failures.push(label); console.log('  ✗ ' + label + (detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500))) }
}
const section = (name) => console.log('\n' + name)

// ── The stand-in browser opener: the host's `open` writes the address to a file ──────────────────────────────────────────────────────
const openDir = mkdtempSync(join(tmpdir(), 'kb-fake-open-'))
const openLog = join(openDir, 'opened.log')
writeFileSync(join(openDir, 'open'), '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "' + openLog + '"\n')
chmodSync(join(openDir, 'open'), 0o755)
const openedByHost = () => (existsSync(openLog) ? readFileSync(openLog, 'utf8').split('\n').filter((l) => l !== '') : [])
const PATH = openDir + ':' + (process.env.PATH || '')
const found = spawnSync('sh', ['-c', 'command -v open'], { env: Object.assign({}, process.env, { PATH }), encoding: 'utf8' }).stdout.trim()
if (found !== join(openDir, 'open')) { console.error('○ not run: the stand-in opener is not the first « open » on PATH'); process.exit(3) }

// ── The stand-in Kybernos, and the sandbox pointed at it ─────────────────────────────────────────────────────────────
const billing = createFakeBilling(P.id)
const fake = await startFakeKybernos({ spaces: [P], routes: billing.routes })
const stateFile = join(DSH_HOME, 'kybernos-cloud-pay-check.json')
const writeState = (connected) => {
  mkdirSync(dirname(stateFile), { recursive: true })
  writeFileSync(stateFile, JSON.stringify(connected
    ? { token: DEVICE_TOKEN, api: fake.url, user: Object.assign({}, ME, { plan: 'free' }), workspaces: [P], active_workspace_id: P.id, device_label: 'Sandbox', refreshed_at: new Date().toISOString() }
    : { api: fake.url }, null, 2), { mode: 0o600 })
}
const sandbox = (script, env) => spawnSync('bash', [join(here, 'sandbox', script)], { env, encoding: 'utf8', timeout: 240000 })
const cleanEnv = () => { const e = Object.assign({}, process.env); delete e.KYBERNOS_CLOUD_API; delete e.KYBERNOS_CLOUD_STATE; return e }

let live = null
try {
  writeState(true)
  sandbox('stop.sh', cleanEnv())
  const started = sandbox('start.sh', Object.assign(cleanEnv(), { PATH, KYBERNOS_CLOUD_API: fake.url, KYBERNOS_CLOUD_STATE: stateFile }))
  check('the sandbox restarts, connected to the stand-in server', started.status === 0, (started.stderr || '').slice(-300))
  if (started.status !== 0) throw new Error('the sandbox did not restart')

  live = await openLivePage({ width: 1280, height: 713 }).catch((e) => { console.error('○ not run: ' + e.message); process.exit(3) })
  const { page } = live
  const errors = []
  await page.send('Runtime.enable', {})
  page.on('Runtime.exceptionThrown', (p) => { errors.push(String((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text).slice(0, 200)) })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__kbOpened = []; window.open = (u) => { window.__kbOpened.push(String(u)); return {} }` })
  const val = async (js) => { const r = await page.evalJs(js, 9000); return r.err !== undefined ? { err: r.err } : r.val }
  const mouse = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) }
  const KEY_CODES = { Escape: 27, Enter: 13, Tab: 9 }
  const pressKey = async (k) => {
    await page.send('Input.dispatchKeyEvent', Object.assign({ type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: KEY_CODES[k] }, k === 'Enter' ? { text: '\r' } : {}))
    await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEY_CODES[k] })
  }
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(60) } }
  const centre = async (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return r.width === 0 ? null : { x: r.left + r.width / 2, y: r.top + r.height / 2, off: e.disabled === true } })()`)
  // A click for real: the target exists, holds still, is enabled, and is what a finger at that point would touch.
  const press = async (sel, ms = 5000) => {
    let last = null
    const c = await until(async () => {
      const r = await centre(sel)
      if (r === null || r === undefined || r.err !== undefined || r.off === true) { last = null; return null }
      const still = last !== null && last.x === r.x && last.y === r.y
      last = r
      return still ? r : null
    }, ms)
    if (!c) { check('« ' + sel + ' » can be pressed', false); return false }
    const hit = await val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const h = document.elementFromPoint(${c.x}, ${c.y}); return !!h && (e === h || e.contains(h)) })()`)
    if (hit !== true) { check('nothing covers « ' + sel + ' »', false); return false }
    await mouse(c.x, c.y)
    return true
  }
  const kb = (name) => '[data-kb="' + name + '"]'
  const exists = async (sel) => (await val(`document.querySelector(${JSON.stringify(sel)}) !== null`)) === true
  const seen = (sel) => until(() => exists(sel))
  const gone = (sel) => until(async () => !(await exists(sel)))
  const text = async (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? (e.innerText || '').replace(/[\\u00a0\\u202f]/g, ' ').replace(/\\s+/g, ' ').trim() : null })()`)
  const screen = () => val(`(() => { const e = document.querySelector('.kbpay'); return e ? e.getAttribute('data-screen') : null })()`)
  const onScreen = async (name, ms) => (await until(async () => (await screen()) === name, ms)) === true
  const settle = () => val(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 120))))`)
  const shot = async (name) => { if (shotsAt !== null) { await settle(); await page.shot(join(shotsAt, name + '.png')) } }
  const dismissGetStarted = () => val(`(() => { const d = Array.from(document.querySelectorAll('[role="dialog"]')).find((x) => /get started/i.test(x.innerText || '')); if (!d) return false; const c = Array.from(d.querySelectorAll('button')).find((b) => /close/i.test((b.getAttribute('aria-label') || '') + b.textContent)); if (c) c.click(); return true })()`)
  const FOOT = '[data-kb="foot-signin"], [data-kb="workspace-card"]'
  const reload = async () => {
    await val('window.__kbStale = true')
    await page.send('Page.reload', { ignoreCache: true })
    await waitFor(page, `window.__kbStale === undefined && document.readyState === 'complete' && document.querySelector('${FOOT}') !== null && typeof window.__KB_UPGRADE__ === 'object'`, 40000)
    await dismissGetStarted()
    await settle()
  }
  const forgetPayment = () => val(`localStorage.removeItem('kybernos-cloud.payment')`)
  const size = async (width, height) => { await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await settle() }
  const scheme = (name) => page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: name }] })
  const language = async (id) => { await val(`localStorage.setItem('kybernos.theme.lang', '${id}')`); await reload() }
  const openMenu = async () => { if (!(await exists('.kbfp-menu'))) await press('[data-kb="workspace-card"] .kbfp-cardmain'); return seen('.kbfp-menu') }
  const openFromPill = async () => { await openMenu(); await press('.kbfp-menu [data-kb="menu-plan-cta"]'); return seen('.kbpay') }
  const openBySeam = async () => { await val(`window.__KB_UPGRADE__.open()`); return seen('.kbpay') }
  const offersReady = () => seen(kb('pay-card-solo'))
  // Escape goes one step back from « Add budget » reached from the offers, then closes.
  const closePage = async () => { for (let i = 0; i < 3 && (await exists('.kbpay')); i += 1) { await pressKey('Escape'); await settle() } return gone('.kbpay') }
  // « I have paid », unless the page has already found out by itself (it asks every few seconds).
  const askNow = () => val(`(() => { const b = document.querySelector('[data-kb="pay-check"]'); if (b) b.click() })()`)
  const lastSession = () => billing.sessions[billing.sessions.length - 1]
  // The scheme the page is really drawn in, and DSH's own switch of it (the sun and the moon of the account menu).
  const schemeNow = async () => ((await val(`document.body.hasAttribute('data-ds-dark-theme')`)) === true ? 'dark' : 'light')
  const switchScheme = async (want) => {
    for (const to of [want, want === 'dark' ? 'light' : 'dark', want]) {
      if ((await schemeNow()) === want) break
      await openMenu()
      await val(`(() => { const b = document.querySelectorAll('.kbfp-menu [data-kb="menu-appearance"] .kbfp-seg button')[${to === 'light' ? 0 : 1}]; if (b) b.click() })()`)
      await until(async () => (await schemeNow()) === to, 3000)
      await pressKey('Escape')
      await gone('.kbfp-menu')
    }
    return (await schemeNow()) === want
  }
  // A spinner or a tick the shell's rounded-square corners would turn into a squircle.
  const corners = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const s = getComputedStyle(e); return [s.borderTopLeftRadius, s.cornerTopLeftShape || 'round'] })()`)
  const checkRound = async (label, sel) => { const c = await corners(sel); check(label, Array.isArray(c) && c[0] === '50%' && (c[1] === 'round' || c[1] === 'superellipse(1)'), c) }
  // What a screen must hold whatever its size: nothing wider than the page, every control inside it and tall enough to touch.
  const layout = (sel) => val(`(() => { const p = document.querySelector(${JSON.stringify(sel)}); if (!p) return null; const w = p.clientWidth
    const bad = [], small = []
    for (const e of p.querySelectorAll('button, input, a, h2, h3, p, li, dt, dd, section')) { const r = e.getBoundingClientRect(); if (r.width === 0) continue; if (r.left < -1 || r.right > window.innerWidth + 1) bad.push((e.getAttribute('data-kb') || e.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right))
      if ((e.tagName === 'BUTTON' || e.tagName === 'INPUT') && r.height < 31.5) small.push((e.getAttribute('data-kb') || e.tagName) + ' ' + Math.round(r.height))
      if ((e.tagName === 'BUTTON' || e.tagName === 'H2') && e.scrollWidth > e.clientWidth + 1) bad.push('cut ' + (e.getAttribute('data-kb') || e.tagName)) }
    return { wide: p.scrollWidth > w + 1, bad: bad.slice(0, 6), small: small.slice(0, 6) } })()`)
  const checkLayout = async (label) => { const l = await layout('.kbpay'); check(label + ': nothing wider than the window, nothing cut, controls tall enough', l !== null && l.wide === false && l.bad.length === 0 && l.small.length === 0, l) }
  // Text against what is really behind it, as the eye sees it.
  const contrast = (sel) => val(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null
    const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true })
    const pixel = (layers) => { g.clearRect(0, 0, 1, 1); for (const c of layers) { g.fillStyle = c; g.fillRect(0, 0, 1, 1) } const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]] }
    const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
    const bg = pixel(['#808080'].concat(chain)); const fg = pixel(chain.concat([getComputedStyle(el).color]))
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
    const a = lum(bg); const b = lum(fg); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 })()`)
  const READABLE = ['.kbpay h2', '.kbpay-card[data-first="true"] .kbpay-muted', '.kbpay-card[data-first="true"] li small', '.kbpay-card[data-first="true"] .kbpay-btn', '.kbpay-btn[data-tone="line"]', '.kbpay-seg button[aria-pressed="false"]', '.kbpay-save', '.kbpay-foot .kbpay-muted', '.kbpay-chip[aria-pressed="true"]']
  const checkContrast = async (label) => {
    const low = []
    for (const sel of READABLE) { const c = await contrast(sel); if (typeof c !== 'number' || c < 4.5) low.push(sel + ' ' + c) }
    check(label + ': every text reads at 4.5 to 1 or better', low.length === 0, low)
  }

  await size(1280, 713)
  await scheme('dark')
  await language('kybernos')
  check('(the dark scheme is on)', await switchScheme('dark'))

  section('On Free, in French: the pill of the account menu opens the offers here')
  await openFromPill()
  await offersReady()
  check('the offers open in the app, and no browser was asked', (await screen()) === 'offers' && openedByHost().length === 0)
  const plus = await text(kb('pay-card-solo'))
  check('Plus: its price per month, paid each month, its budget and how it is split', ['Plus', '24 €', 'Payé chaque mois', '19 $', 'IA 13 $'].every((s) => plus.includes(s)), plus)
  check('Pro and Free are beside it, Free marked as the current plan', (await text(kb('pay-card-studio'))).includes('49 €') && (await val(`document.querySelector('${kb('pay-choose-free')}').disabled`)) === true)
  const row = await val(`Array.from(document.querySelectorAll('.kbpay-card')).map((c) => ({ t: Math.round(c.getBoundingClientRect().top), w: Math.round(c.getBoundingClientRect().width), b: Math.round(c.querySelector('.kbpay-btn').getBoundingClientRect().top) }))`)
  check('three cards side by side, same width, their buttons on one line', row.length === 3 && new Set(row.map((c) => c.t)).size === 1 && new Set(row.map((c) => c.w)).size === 1 && new Set(row.map((c) => c.b)).size === 1, row)
  check('the month is chosen first, the saving of the year is said', (await val(`document.querySelector('${kb('pay-month')}').getAttribute('aria-pressed')`)) === 'true' && (await text(kb('pay-year'))).includes('20'), await text(kb('pay-year')))
  check('added budget under the cards, the smallest amount picked', (await val(`document.querySelector('${kb('pay-amount-10')}').getAttribute('aria-pressed')`)) === 'true' && (await text(kb('pay-more'))).includes('Ajouter'), await text(kb('pay-more')))
  check('no word of credits anywhere', !/cr[ée]dit/i.test(await text('.kbpay')))
  await checkLayout('offers')
  await checkContrast('offers, dark')
  await shot('s8-offers-fr')
  await press(kb('pay-year'))
  const yearly = await text(kb('pay-card-solo'))
  check('by the year: the price per month and what is taken once', yearly.includes('19 €') && yearly.includes('228 €'), yearly)
  await checkLayout('offers by the year')
  await shot('s8a-offers-year-fr')
  await press(kb('pay-month'))
  await press(kb('pay-currency'))
  check('the prices can be seen in dollars', (await text(kb('pay-card-solo'))).includes('24 $'), await text(kb('pay-card-solo')))
  await press(kb('pay-currency'))
  check('and in euros again', (await text(kb('pay-card-solo'))).includes('24 €'))
  for (let i = 0; i < 24; i += 1) await pressKey('Tab')
  check('Tab stays on the page', (await val(`document.querySelector('.kbpay').contains(document.activeElement)`)) === true)
  check('Escape closes it', (await closePage()) === true)

  section('Buying Plus: the payment page, the wait, the success')
  await openFromPill()
  await offersReady()
  await press(kb('pay-choose-solo'))
  check('the page waits for the payment', await onScreen('wait'))
  const asked = billing.sessions[0] || { body: {} }
  check('the server was asked for Plus by the month in euros, with no return address', asked.body.plan === 'solo' && asked.body.component === 'solo' && asked.body.quantity === 1 && asked.body.interval === 'month' && asked.body.currency === 'EUR' && Object.keys(asked.body).length === 5, asked.body)
  const checkoutCall = fake.calls.find((c) => c.method === 'POST' && c.path.endsWith('/billing/checkout'))
  check('with this computer\'s token, for the person\'s own space', checkoutCall !== undefined && checkoutCall.auth === 'Bearer ' + DEVICE_TOKEN && checkoutCall.path.includes(P.id))
  check('the payment page was opened by the host, in the system browser', openedByHost().length === 1 && openedByHost()[0].endsWith('/pay/cs_fake_1') && (await val('window.__kbOpened.length')) === 0, openedByHost())
  const kept = await val(`localStorage.getItem('kybernos-cloud.payment')`)
  check('the wait is kept without any address', typeof kept === 'string' && kept.includes('cs_fake_1') && !/https?:/.test(kept), kept)
  check('it says what is about to be paid', (await text(kb('pay-order'))).includes('24 €'), await text(kb('pay-order')))
  await checkLayout('wait')
  await shot('s9-wait-fr')
  await press(kb('pay-check'))
  check('« I have paid » while it is not: said, without calling it failed', await onScreen('notyet'))
  await checkRound('the waiting ring is a circle', '.kbpay-spin')
  await shot('m3-not-yet-fr')
  await press(kb('pay-reopen'))
  await until(() => openedByHost().length === 2)
  check('the same payment page opens again', openedByHost().length === 2 && openedByHost()[1] === openedByHost()[0], openedByHost())
  await press(kb('upgrade-close'))
  await gone('.kbpay')
  await openFromPill()
  check('closed and opened again: it still waits for that payment, instead of selling it twice', await onScreen('wait'))
  billing.pay('cs_fake_1')
  check('paid: the page finds out by itself', await onScreen('done', 12000))
  await checkRound('the tick is in a circle', '.kbpay-tick')
  await until(async () => (await exists('[data-row="next"]')))
  const done = await text('.kbpay')
  check('it says the plan, its budgets and the next payment', ['Plus', '19 $', '13 $', '24 €'].every((s) => done.includes(s)), done)
  check('nothing is kept any more', (await val(`localStorage.getItem('kybernos-cloud.payment')`)) === null)
  await checkLayout('success')
  await shot('m2-paid-fr')
  await press(kb('pay-see'))
  check('« See my subscription » opens it', (await seen('.kbmysub')) === true && (await gone('.kbpay')) === true)
  await seen(kb('sub-budget'))
  await shot('sub-active-fr')

  section('Added budget, from « My subscription »')
  await press(kb('sub-budget'))
  check('the top-up screen opens', await onScreen('topup'))
  await seen(kb('pay-amount-25'))
  check('four amounts, 25 picked, used after the limits of the plan', (await val(`document.querySelectorAll('.kbpay-form .kbpay-chip').length`)) === 4 && (await text(kb('pay-pay'))).includes('25 €') && /limite/i.test(await text('.kbpay')), await text('.kbpay'))
  await checkLayout('top-up')
  await shot('g3-topup-fr')
  const type = async (words) => { await val(`(() => { const e = document.querySelector('${kb('pay-custom')}'); e.focus(); e.select() })()`); await page.send('Input.insertText', { text: words }); await settle() }
  await type('5')
  check('too little: said, and nothing to pay', (await exists(kb('pay-custom-bad'))) && (await val(`document.querySelector('${kb('pay-pay')}').disabled`)) === true, await text('.kbpay'))
  await shot('g3-topup-too-little-fr')
  await type('40')
  check('another amount: the button says it', (await text(kb('pay-pay'))).includes('40 €') && !(await exists(kb('pay-custom-bad'))), await text(kb('pay-pay')))
  await pressKey('Enter')
  check('Enter pays: the wait', await onScreen('wait'))
  check('the server was asked for 40 of budget', lastSession().body.plan === 'topup' && lastSession().body.quantity === 40 && lastSession().body.component === undefined, lastSession().body)
  await shot('s9-wait-topup-fr')
  await press(kb('pay-cancel'))
  check('« Cancel » closes the payment page and says so', (await onScreen('closed')) && lastSession().state === 'abandoned')
  await shot('closed-cancelled-fr')
  await press(kb('pay-offers'))
  await offersReady()
  check('with a subscription: its card is marked, the other one changes it', (await val(`document.querySelector('${kb('pay-choose-solo')}').disabled`)) === true && (await val(`document.querySelector('${kb('pay-choose-studio')}').disabled`)) === false && !(await exists(kb('pay-currency'))))
  await shot('offers-subscriber-fr')
  await press(kb('pay-add'))
  check('« Add » under the cards pays the picked amount', (await onScreen('wait')) && lastSession().body.quantity === 10, lastSession().body)
  billing.pay(lastSession().id)
  await press(kb('pay-cancel'))
  check('cancelled too late: it is paid, and said so', await onScreen('done', 12000))
  check('the added budget and until when', (await text('.kbpay')).includes('10 $') && (await exists('[data-row="until"]')), await text('.kbpay'))
  await shot('m2-paid-topup-fr')
  await press(kb('pay-done'))
  check('the green button goes back', (await gone('.kbpay')) === true)

  section('A payment page that ran out, and one the server no longer knows')
  await openBySeam()
  await offersReady()
  await press(kb('pay-other'))
  await press(kb('pay-pay'))
  await onScreen('wait')
  billing.expire(lastSession().id)
  await askNow()
  check('ran out: nothing taken, and the offers are one press away', await onScreen('closed', 12000))
  await shot('closed-expired-fr')
  await press(kb('pay-offers'))
  await offersReady()
  await press(kb('pay-add'))
  await onScreen('wait')
  billing.refuse['GET session'] = [404, 'not_found']
  await askNow()
  check('unknown to the server: said, with « My subscription » to look', await onScreen('gone', 12000))
  await shot('gone-fr')
  delete billing.refuse['GET session']
  await press(kb('pay-mine'))
  check('it opens the subscription', (await seen('.kbmysub')) === true)
  await pressKey('Escape')
  await gone('.kbmysub')

  section('Refusals, each in words, and nothing sold twice')
  billing.subscription = Object.assign({}, billing.subscription, { state: 'none', managed_by: null, level: null, plan: null, currency: null, price: null, next_payment: null, interval: null, actions: {} })
  await openBySeam()
  await offersReady()
  const noteAfter = async (status, code, button = 'pay-choose-solo') => {
    billing.refuse['POST checkout'] = [status, code]
    const before = billing.sessions.length
    await press(kb(button))
    await seen(kb('pay-note'))
    await settle()
    const said = await text(kb('pay-note'))
    check(code + ': said, the offers stay, nothing is waiting', (await screen()) === 'offers' && typeof said === 'string' && said.length > 20 && billing.sessions.length === before, said)
    delete billing.refuse['POST checkout']
    return said
  }
  await noteAfter(409, 'subscription_exists')
  check('already subscribed: « My subscription » is offered', await exists(kb('pay-note-mine')))
  await shot('error-subscribed-fr')
  await noteAfter(502, 'provider_error', 'pay-choose-studio')
  await noteAfter(429, 'rate_limited')
  await noteAfter(501, 'billing_disabled')
  check('payments off here: the website is offered', await exists(kb('pay-note-web')))
  await noteAfter(403, 'forbidden')
  await noteAfter(422, 'not_purchasable')
  billing.hang = true
  await press(kb('pay-choose-solo'))
  await seen(kb('pay-note'))
  check('a server that does not answer: said', /répond/i.test(await text(kb('pay-note'))), await text(kb('pay-note')))
  await shot('error-network-fr')
  billing.hang = false
  await noteAfter(409, 'currency_locked')
  check('the account pays in another currency: the prices switch to it', (await text(kb('pay-card-solo'))).includes('$'), await text(kb('pay-card-solo')))
  await closePage()

  section('A server that does not answer, then does; a server from before')
  billing.hang = true
  await openBySeam()
  await seen(kb('pay-unsold'))
  check('the offers cannot be read: said, with « Try again » and the website', (await exists(kb('pay-retry'))) && (await exists(kb('pay-web'))))
  await shot('unsold-network-fr')
  billing.hang = false
  await press(kb('pay-retry'))
  check('« Try again » shows them', (await offersReady()) === true)
  await closePage()
  billing.old = true
  await openBySeam()
  await seen(kb('pay-unsold'))
  check('a server without these screens: said, no « Try again », the website instead', (await val(`document.querySelector('${kb('pay-unsold')}').getAttribute('data-error')`)) === 'unsupported' && !(await exists(kb('pay-retry'))) && (await exists(kb('pay-web'))), await text('.kbpay'))
  await shot('unsold-old-server-fr')
  await press(kb('pay-web'))
  await sleep(800)
  await closePage()
  billing.old = false

  section('A narrow window (390 × 844)')
  await size(390, 844)
  await reload()
  await forgetPayment()
  await openBySeam()
  await offersReady()
  check('Free becomes one line above the parent line', (await val(`(() => { const f = document.querySelector('.kbpay-freeline').getBoundingClientRect(); const c = document.querySelector('.kbpay-cards').getBoundingClientRect(); const p = Array.from(document.querySelectorAll('.kbpay-page p')).find((x) => /18/.test(x.innerText)); return !!p && f.height > 0 && f.top < p.getBoundingClientRect().top && f.bottom <= c.top })()`)) === true)
  check('Free becomes one line, the cards are one under the other', (await val(`(() => { const free = document.querySelector('${kb('pay-card-free')}'); const line = document.querySelector('${kb('pay-freeline')}'); const a = document.querySelector('${kb('pay-card-solo')}').getBoundingClientRect(); const b = document.querySelector('${kb('pay-card-studio')}').getBoundingClientRect(); return getComputedStyle(free).display === 'none' && getComputedStyle(line).display !== 'none' && b.top > a.bottom && Math.round(a.left) === Math.round(b.left) })()`)) === true)
  await checkLayout('narrow offers')
  await shot('narrow-s8-offers-fr')
  await val(`document.querySelector('.kbpay').scrollTo(0, 100000)`)
  await shot('narrow-s8-offers-fr-bottom')
  await press(kb('pay-other'))
  await seen(kb('pay-pay'))
  await checkLayout('narrow top-up')
  await shot('narrow-g3-topup-fr')
  await press(kb('pay-pay'))
  await onScreen('wait')
  await checkLayout('narrow wait')
  await shot('narrow-s9-wait-fr')
  await press(kb('pay-check'))
  await onScreen('notyet')
  await checkLayout('narrow not yet')
  await shot('narrow-m3-not-yet-fr')
  billing.pay(lastSession().id)
  await press(kb('pay-check'))
  await onScreen('done', 12000)
  await checkLayout('narrow success')
  await shot('narrow-m2-paid-fr')
  await press(kb('pay-done'))
  await gone('.kbpay')

  section('Right to left (Arabic), and the light scheme')
  await size(1280, 713)
  await language('ar')
  await openBySeam()
  await offersReady()
  check('the page reads right to left: ✕ on the left, the first card on the right', (await val(`(() => { const x = document.querySelector('${kb('upgrade-close')}').getBoundingClientRect(); const f = document.querySelector('${kb('pay-card-free')}').getBoundingClientRect(); const p = document.querySelector('${kb('pay-card-studio')}').getBoundingClientRect(); return getComputedStyle(document.querySelector('.kbpay')).direction === 'rtl' && x.left < 100 && f.left > p.left })()`)) === true)
  await checkLayout('right to left')
  await shot('rtl-s8-offers')
  await press(kb('pay-other'))
  await seen(kb('pay-back'))
  check('the back arrow is on the right and points right', (await val(`(() => { const b = document.querySelector('${kb('pay-back')}'); return b.getBoundingClientRect().right > window.innerWidth - 100 && getComputedStyle(b.querySelector('span')).transform !== 'none' })()`)) === true)
  await shot('rtl-g3-topup')
  await press(kb('pay-back'))
  check('back to the offers', await onScreen('offers'))
  await size(390, 844)
  await checkLayout('right to left, narrow')
  await shot('rtl-narrow-offers')
  await closePage()
  await size(1280, 713)
  await language('kybernos')
  await scheme('light')
  check('(the light scheme is on)', await switchScheme('light'))
  await openBySeam()
  await offersReady()
  await checkContrast('offers, light')
  await shot('light-s8-offers-fr')
  await press(kb('pay-other'))
  await shot('light-g3-topup-fr')
  await closePage()
  await scheme('dark')
  check('(and the dark one is back)', await switchScheme('dark'))

  section('Signed out')
  await forgetPayment()
  writeState(false)
  await language('kybernos')
  await seen(kb('foot-signin'))
  await press(kb('foot-signin'))
  await press(kb('menu-plans'))
  await offersReady()
  check('the offers open signed out, Free offers to start', (await val(`document.querySelector('${kb('pay-choose-free')}').disabled`)) === false)
  await shot('signed-out-offers-fr')
  const calls = fake.calls.filter((c) => c.path.endsWith('/billing/checkout')).length
  await press(kb('pay-choose-solo'))
  check('choosing a plan asks to sign in first, and buys nothing', (await until(() => exists('.kbsi, .kbc-card'), 15000)) === true && (await gone('.kbpay')) === true && fake.calls.filter((c) => c.path.endsWith('/billing/checkout')).length === calls)
  await shot('signed-out-sign-in-fr')

  section('No script error')
  check('no exception during the whole run', errors.length === 0, errors)
  check('every address opened is the stand-in server\'s', openedByHost().every((u) => u.startsWith(fake.url)), openedByHost())
} catch (e) {
  failures.push('the script itself: ' + (e && e.message))
  console.log('  ✗ the script stopped: ' + (e && e.stack))
} finally {
  if (live !== null) await live.close()
  if (!process.argv.includes('--keep')) sandbox('stop.sh', cleanEnv())
  await Promise.race([fake.close(), sleep(1000)])
  rmSync(openDir, { recursive: true, force: true })
}
console.log('\n' + pass + ' checks passed, ' + failures.length + ' failed' + (failures.length > 0 ? ': ' + failures.join(' | ') : ''))
process.exit(failures.length > 0 ? 1 : 0)
