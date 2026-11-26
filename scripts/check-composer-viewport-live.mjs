#!/usr/bin/env node
// The composer and its Send button must be entirely inside the visible viewport,
// at every width a person actually uses. Read-only: it opens the GUI, emulates
// viewports and measures; it never clicks a control that writes.
//
//   node scripts/check-composer-viewport-live.mjs [--shots <dir>]
//
// Needs a DSH that serves this checkout (a sandbox, or :3080 read-only).
// Exit 0 all green, 1 a check failed, 3 inconclusive (GUI down).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, waitFor } from './live-page.mjs'

const args = process.argv.slice(2)
const shotsDir = args.indexOf('--shots') >= 0 ? args[args.indexOf('--shots') + 1] : null
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}

const DEVICES = [
  ['desktop-1400x900', 1400, 900, false],
  ['small-desktop-1024x768', 1024, 768, false],
  ['phone-390x844', 390, 844, true],
  ['small-phone-375x667', 375, 667, true],
  ['tiny-phone-320x568', 320, 568, true],
  ['landscape-844x390', 844, 390, true],
]

const live = await openLivePage({ width: 1400, height: 900 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const ev = async (js, ms = 12000) => { const r = await page.evalJs(js, ms); return r.err ? null : r.val }

const MEASURE = `(() => {
  const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) } }
  const input = document.querySelector('[data-composer-input]')
  const send = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || '') === 'Send message' && b.getBoundingClientRect().width > 20 && b.getBoundingClientRect().height > 20)
  let card = input
  for (let i = 0; i < 8 && card && card.parentElement; i += 1) {
    const r = card.getBoundingClientRect()
    if (r.height >= 100 && r.width >= 200) break
    card = card.parentElement
  }
  const sb = send ? send.getBoundingClientRect() : null
  let hit = null
  if (sb) { const el = document.elementFromPoint(sb.left + sb.width / 2, sb.top + sb.height / 2); hit = el !== null && (el === send || send.contains(el)) }
  return JSON.stringify({
    vw: innerWidth, vh: innerHeight, scrollW: document.documentElement.scrollWidth,
    input: box(input), send: box(send), card: box(card), hit,
    sendInView: sb !== null && sb.top >= -1 && sb.bottom <= innerHeight + 1,
    cardInView: card !== null && card.getBoundingClientRect().top >= -1 && card.getBoundingClientRect().bottom <= innerHeight + 1
  })
})()`

for (const [label, width, height, mobile] of DEVICES) {
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile })
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 })
  await page.send('Page.navigate', { url: 'http://' + live.authority + '/' })
  await sleep(4200)
  await waitFor(page, `document.body && document.body.innerText.length > 40`, 15000)
  await sleep(700)
  const raw = await ev(MEASURE)
  const m = raw ? JSON.parse(raw) : null
  if (shotsDir !== null) await page.shot(join(shotsDir, label + '.png'))
  console.log('\n' + label + (m ? '' : ' — measures unavailable'))
  if (!m) { fail += 1; continue }
  check('no sideways scroll', m.scrollW <= m.vw, { scrollW: m.scrollW, vw: m.vw })
  check('the composer card is entirely inside the viewport', m.cardInView, m.card)
  check('the Send button is entirely inside the viewport', m.sendInView, m.send)
  check('the Send button is hit-testable at its centre', m.hit === true, { hit: m.hit, send: m.send })
}

console.log('\n' + pass + ' passed, ' + fail + ' failed')
await live.close()
process.exit(fail === 0 ? 0 : 1)
