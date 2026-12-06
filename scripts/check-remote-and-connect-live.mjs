#!/usr/bin/env node
// Settings › « Remote control » (packages/kybernos-mobile: the phone link) and Settings › « Kybernos Connect » (packages/kybernos-kyber: Kaby's messaging apps
// and its computer), in a real GUI. They replaced the « Phone and channels » window and its account-menu entry (2026-11-27).
//
//   scripts/sandbox/setup.sh && scripts/sandbox/start.sh
//   source scripts/sandbox/env.sh && node scripts/check-remote-and-connect-live.mjs [--shots <dir>]
//
// Run it against the sandbox (docs/dev/live-testing.md), never the user's own :3080 (exit 3). What is real: the DSH page, DSH's Settings dialog, its nav
// cells and the two pages. What is faked, by replacing the page's `fetch` for `/kybernos-cloud/*` and `/kybernos-mobile/remote/*` before any script runs: the
// account (signed in), what the phone link and Kaby's doors say, and the pairing gestures; nothing is sent to any server and nothing is paired.
//
// It plays: the two pages in the Settings nav; the phone link's page in every state (nothing linked, a code to scan, a phone asking for the check, a code that
// ran out, a phone connected, its on/off switch, not in the plan, a server without the feature), its « ? » card, a code nobody scanned withdrawn when the person
// leaves the page or closes Settings (a phone waiting for the check is kept); Kybernos Connect with Telegram (not linked, a code, linked, a blocked bot with the
// dot on the nav cell, no bot on this server), WhatsApp that is not available on this server, WeChat and iMessage « soon »; light and dark, a phone width,
// right to left. Exit code 0 / 1 / 3 (not run).
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, waitFor } from './live-page.mjs'
import { encodeQr } from '../packages/kybernos-cloud/qr.mjs'

const args = process.argv.slice(2)
const shotDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))) }
}

const W = '11111111-1111-4111-8111-111111111111'
const CLOUD = { ok: true, connected: true, state: {
  user: { email: 'dev@example.test', name: 'Dev Person', plan: 'free' },
  workspaces: [{ id: W, name: 'Personal', personal: true, role: 'owner' }],
  active_workspace_id: W, space_plan: { key: 'free', label: 'Free', workspace_id: W }, web_url: 'https://dev.kybernos.app', device_label: 'This computer' } }
const LINK = 'https://t.me/kybernos_bot?start=pair_0123456789abcdefghij0123'
const PAIR = '33333333-3333-4333-8333-333333333333'
const tgQr = encodeQr(LINK, { ecc: 'M' })
const phoneUrl = 'https://remote.example.test/p/7KQ2M9XA'
const phoneQr = encodeQr(phoneUrl, { ecc: 'M' })
const SERVER = { ok: true, server: { id: 'dev', api: 'https://server-dev.example.test', web: 'https://dev.kybernos.app' } }
const KYBER = {
  ok: true, connected: true,
  telegram: { configured: true, enabled: true, bot: 'kybernos_bot', linked: null },
  pairing: 'supported', server: { name: 'Kybernos Cloud', host: 'api.kybernos.app', can_switch: true },
  computers: [], home: null,
}
const REMOTE = { ok: true, available: true, running: true, enabled: true, connected: true, configured: true, entitled: true, computer: 'MacBook-de-test', max_devices: 3, relay: 'up', refused: 0, error: null, pairing: null, devices: [] }

// Installed before any script of the page. `window.__pcMock` is what the check drives.
const MOCK = `(() => {
  const m = window.__pcMock = { cloud: ${JSON.stringify(CLOUD)}, kyber: ${JSON.stringify(KYBER)}, server: ${JSON.stringify(SERVER)}, remote: ${JSON.stringify(REMOTE)},
    tgState: { ok: true, state: 'waiting', reason: null, sender: '' }, calls: [],
    tgQr: ${JSON.stringify({ size: tgQr.size, modules: tgQr.modules })}, phoneQr: ${JSON.stringify({ size: phoneQr.size, modules: phoneQr.modules })} }
  const real = window.fetch.bind(window)
  const json = (v) => Promise.resolve(new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json' } }))
  window.fetch = (url, init) => {
    const u = new URL(String(url), location.origin)
    const p = u.pathname
    const method = ((init && init.method) || 'GET').toUpperCase()
    let body = null
    try { body = init && init.body ? JSON.parse(init.body) : null } catch (e) { body = null }
    const rec = () => m.calls.push({ path: p, method, body })
    if (p === '/kybernos-cloud/status') return json(m.cloud)
    if (p === '/kybernos-cloud/kyber') return json(m.kyber)
    if (p === '/kybernos-cloud/server') return json(m.server)
    if (p === '/kybernos-cloud/telegram/pairing' && method === 'POST') { rec(); return json({ ok: true, id: ${JSON.stringify(PAIR)}, link: ${JSON.stringify(LINK)}, bot: 'kybernos_bot', expires_at: new Date(Date.now() + 300000).toISOString(), qr: m.tgQr }) }
    if (p === '/kybernos-cloud/telegram/pairing/state') return json(Object.assign({}, m.tgState, { expires_at: new Date(Date.now() + 200000).toISOString() }))
    if (p === '/kybernos-cloud/telegram/pairing/cancel') { rec(); return json({ ok: true }) }
    if (p === '/kybernos-cloud/telegram/unlink') { rec(); m.kyber.telegram.linked = null; return json({ ok: true }) }
    if (p === '/kybernos-cloud/console/link') { rec(); return json({ ok: true, opened: true }) }
    if (p === '/kybernos-mobile/remote/status') return json(m.remote)
    if (p.indexOf('/kybernos-mobile/remote/') === 0 && method === 'POST') {
      rec()
      const name = p.slice('/kybernos-mobile/remote/'.length)
      if (name === 'pair') m.remote.pairing = { state: 'waiting', expires_at: Date.now() + 300000, qr: m.phoneQr, url: ${JSON.stringify(phoneUrl)}, sas: null, phone_label: null, verify_until: null }
      if (name === 'pair/cancel') m.remote.pairing = null
      if (name === 'pair/approve') { m.remote.pairing = null; m.remote.devices = [{ id: 'd1', label: 'iPhone de test', created_at: Date.now(), last_seen_at: Date.now(), online: true, state: 'serving' }] }
      if (name === 'pair/deny') m.remote.pairing = null
      if (name === 'enable') { m.remote.enabled = body.on === true; if (!m.remote.enabled) m.remote.pairing = null; return json({ ok: true, enabled: m.remote.enabled }) }
      if (name === 'devices/revoke') m.remote.devices = m.remote.devices.filter((d) => d.id !== body.id)
      if (name === 'devices/revoke-all') m.remote.devices = []
      return json({ ok: true })
    }
    return real(url, init)
  }
})()`

const host = process.env.KB_HOST || '127.0.0.1:3080'
if (host === '127.0.0.1:3080') { console.error('○ inconclusive: run this check against the sandbox (scripts/sandbox/*.sh, then `source scripts/sandbox/env.sh`), never the user\'s own DSH.'); process.exit(3) }
const live = await openLivePage({ width: 1400, height: 950 }).catch((e) => { console.error('○ inconclusive: ' + e.message); process.exit(3) })
const { page } = live
const val = async (expr, ms) => (await page.evalJs(expr, ms)).val
const shot = async (name) => { if (shotDir !== null) { try { mkdirSync(shotDir, { recursive: true }); await page.shot(join(shotDir, name + '.png')) } catch (e) { /* no screenshot */ } } }
const poll = async (fn, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(250) } }
const has = (sel) => val(`!!document.querySelector(${JSON.stringify(sel)})`)
const text = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : null })()`)
const click = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true })()`)
const setMock = (expr) => val(`(() => { const m = window.__pcMock; ${expr}; return true })()`)
const calls = (path) => val(`window.__pcMock.calls.filter((c) => c.path === ${JSON.stringify(path)})`)
const key = async (k, code, vk) => { await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }) }
const box = (sel) => val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom } })()`)
const setTheme = async (to) => { await val(`window.dispatchEvent(new CustomEvent('kybernos:menu:theme', { detail: { to: ${JSON.stringify(to)} } }))`); await sleep(400) }
const viewport = async (w, h) => { await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(500) }

const settingsOpen = () => val(`document.querySelectorAll('[class*="navCell"]').length > 3`)
const closeSettings = async () => { for (let i = 0; i < 3 && (await val(`!!document.querySelector('[role="dialog"]')`)) === true; i += 1) { await key('Escape', 'Escape', 27); await sleep(400) } return (await poll(async () => (await has('[data-kb="mobile-page"]')) === false && (await has('[data-kb="kybernos-kyber-connect"]')) === false, 5000)) === true }
// A Settings page, opened the way the other bundles open it (the Kybernos plugin's seam), by the id of its section. Drawn, not only in the document:
// at a phone's width Settings shows its list until the page's own cell is pressed. Pressed again if need be (the cell may not be registered yet).
const drawn = (mark) => val(`(() => { const e = document.querySelector(${JSON.stringify(mark)}); return !!e && e.getClientRects().length > 0 })()`)
const openSettingsPage = async (id, mark) => {
  for (let i = 0; i < 3; i += 1) {
    if ((await drawn(mark)) === true) return true
    await val(`window.__KB_SETTINGS_PAGE__([${JSON.stringify(id)}])`)
    if ((await poll(() => drawn(mark), 5000)) === true) return true
  }
  return false
}
const openRemote = () => openSettingsPage('kybernos-mobile', '[data-kb="mobile-page"]')
const openConnect = () => openSettingsPage('kybernos-kyber', '[data-kb="kybernos-kyber-connect"]')
// Luminance (0..255) of what is painted behind `sel`: its background and its ancestors', composited in order.
const lum = (sel) => val(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true }); const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor); for (const c of ['#808080'].concat(chain)) { g.fillStyle = c; g.fillRect(0, 0, 1, 1) } const d = g.getImageData(0, 0, 1, 1).data; return Math.round((d[0] * 299 + d[1] * 587 + d[2] * 114) / 1000) })()`)

try {
  await page.send('Runtime.enable', {})
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK })
  await page.send('Page.reload', { ignoreCache: true })
  await sleep(2500)
  await waitFor(page, 'document.body && document.body.innerText.length > 80', 30000)
  console.log('Remote control and Kybernos Connect — ' + host + ' (the sandbox serves this checkout; the account and the doors are faked)')
  await poll(() => has('[data-kb="workspace-card"]'), 30000)
  // The sandbox's first-run dialog sits over the page: Escape closes it.
  for (let i = 0; i < 3 && (await val(`!!document.querySelector('[role="dialog"]')`)) === true; i++) { await key('Escape', 'Escape', 27); await sleep(400) }

  await setTheme('light')
  console.log('── 1. the two pages in the Settings menu ──')
  await val(`window.__kbOpenDshSettings && window.__kbOpenDshSettings()`)
  await poll(settingsOpen, 10000)
  await val(`document.documentElement.setAttribute('data-kb-all-pages', '1')`)
  const cells = await val(`Array.from(document.querySelectorAll('button[class*="navCell"]')).map((e) => { const n = Object.keys(e).find((k) => k.indexOf('__reactFiber$') === 0); return { key: n ? e[n].key : null, t: (e.innerText || '').trim().split('\\n')[0] } })`)
  const cellOf = (id) => (Array.isArray(cells) ? cells.find((c) => c.key === id) : undefined)
  check('« Remote control » and « Kybernos Connect » are there, and no « Phone and channels »', !!cellOf('kybernos-mobile') && cellOf('kybernos-mobile').t === 'Remote control' && !!cellOf('kybernos-kyber') && cellOf('kybernos-kyber').t === 'Kybernos Connect' && !cells.some((c) => /phone and channels/i.test(c.t)), cells)

  console.log('── 2. Settings › Remote control ──')
  check('the page opens, titled « Remote control », tagged « Full control », with the plan chip', (await openRemote()) === true && (await poll(async () => /Included in your plan/.test((await text('[data-kb="mobile-page"]')) || ''), 8000)) === true && /^Remote control/.test(await text('[data-kb="mobile-page"] .kbpc-page-title')) && /Full control/.test(await text('[data-kb="phone-remote-tag"]')), await text('[data-kb="mobile-page"]'))
  const left = await text('[data-kb="phone-remote"]')
  // The heads and their sentences are two columns of one grid: the text read from the page has no space between them.
  check('the card says what it does, what it needs and what to be careful about', /It does\s*Shows this computer’s Kybernos on your phone/.test(left) && /It needs\s*This computer switched on and online\./.test(left) && /Be careful\s*Full control of this computer \(MacBook-de-test\)\. Use it only on a phone that is yours\./.test(left), left)
  check('opening the page asked for no code', (await calls('/kybernos-mobile/remote/pair')).length === 0)
  await shot('2-remote-idle-light')

  console.log('── 2b. the « ? How it works » card ──')
  const PILL = '[data-kb="mobile-page"] [data-kb="help-button"][data-id="kybernos-mobile"]'
  await poll(() => has(PILL), 8000)
  await click(PILL)
  check('the pill opens the card of help.json', (await poll(() => has('[data-kb="help-panel"]'), 5000)) === true)
  // The card opens at once with the page's own line; its body follows when the host has answered (slow on a new instance).
  await poll(async () => (await val(`document.querySelectorAll('[data-kb="help-panel"] ol li').length`)) >= 2, 20000)
  const hc = await text('[data-kb="help-panel"]')
  // The words come from the catalogue the Suite shows: the signed online one wins over the shipped help.json, so the card may still carry older words until a release.
  // What is asserted is that it has a body (packages/kybernos-mobile/test-help.mjs checks what help.json says).
  check('the card has its text (what it is, the steps, where to find it)', typeof hc === 'string' && hc.length > 120 && /phone/i.test(hc) && (await val(`document.querySelectorAll('[data-kb="help-panel"] ol li').length`)) >= 2, hc)
  const seen = await val(`(() => { const e = document.querySelector('[data-kb="help-panel"]'); if (!e) return null; const r = e.getBoundingClientRect(); const at = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && e.contains(t) }; return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, topLeft: at(r.left + 8, r.top + 8), right: at(r.right - 8, r.top + r.height / 2), bottomRight: at(r.right - 8, r.bottom - 8) } })()`)
  check('it is wholly on screen, and nothing cuts or covers it', seen !== null && seen.inside === true && seen.topLeft === true && seen.right === true && seen.bottomRight === true, seen)
  await shot('2b-help-card')
  await click('[data-kb="help-panel"] .kbhp-x')
  check('its cross closes the card and leaves the page', (await poll(async () => (await has('[data-kb="help-panel"]')) === false, 4000)) === true && (await has('[data-kb="mobile-page"]')) === true)

  console.log('── 3. the phone link, state by state ──')
  check('nothing linked: the chip says it is ready to pair, the card says nothing can reach this computer, one button adds a phone', /Ready to pair/.test(await text('[data-kb="mobile-chip"]')) && /so nothing can reach this computer/.test(await text('[data-kb="phone-remote"]')) && (await has('[data-kb="mobile-pair"]')) === true)
  await click('[data-kb="mobile-pair"]')
  check('« Add a phone » asks the host for a code (one POST) and shows the QR', (await poll(() => has('[data-kb="mobile-qr"]'), 6000)) === true && (await calls('/kybernos-mobile/remote/pair')).length === 1)
  check('the chip says it is waiting for the phone', /Waiting for the phone/.test(await text('[data-kb="mobile-chip"]')))
  check('three steps, the check of the 4 digits among them', (await val(`document.querySelectorAll('[data-kb="mobile-pairing"] ol li').length`)) === 3 && /4-digit code is the same/.test(await text('[data-kb="mobile-pairing"]')))
  check('Refresh, Copy and Stop are offered', (await has('[data-kb="mobile-new-code"]')) === true && (await has('[data-kb="mobile-copy"]')) === true && (await has('[data-kb="mobile-stop"]')) === true)
  check('the QR is black on white whatever the theme', (await val(`(() => { const s = document.querySelector('[data-kb="mobile-qr"]'); return !!s && getComputedStyle(s).backgroundColor === 'rgb(255, 255, 255)' })()`)) === true)
  await shot('3a-phone-waiting-light')
  await click('[data-kb="mobile-stop"]')
  check('Stop withdraws the code', (await poll(async () => !(await has('[data-kb="mobile-qr"]')), 6000)) === true && (await calls('/kybernos-mobile/remote/pair/cancel')).length === 1)

  await setMock(`m.remote.pairing = { state: 'verify', expires_at: Date.now() + 120000, qr: null, url: null, sas: '4821', phone_label: 'iPhone de test', verify_until: Date.now() + 120000 }`)
  check('a phone asks for the check: the 4 digits, Refuse, Allow', (await poll(() => has('[data-kb="mobile-sas"]'), 6000)) === true && (await text('[data-kb="mobile-sas"]')) === '4821' && /Waiting for your OK/.test(await text('[data-kb="mobile-chip"]')) && /A phone asks for access/.test(await text('[data-kb="mobile-verify"]')) && (await has('[data-kb="mobile-approve"]')) === true && (await has('[data-kb="mobile-deny"]')) === true)
  await shot('3b-phone-verify-light')
  await click('[data-kb="mobile-approve"]')
  check('Allow links the phone: the chip says it is connected, the phone is in the list with a way to disconnect it', (await poll(async () => /Phone connected/.test((await text('[data-kb="mobile-chip"]')) || ''), 6000)) === true && /iPhone de test/.test(await text('[data-kb="mobile-devices"]')) && (await has('[data-kb="mobile-revoke"]')) === true)
  await shot('3c-phone-connected-light')
  await click('[data-kb="mobile-revoke"]')
  await click('[data-kb="mobile-revoke-confirm"]')
  check('Disconnect asks to confirm, then the phone is gone', (await poll(async () => /Ready to pair/.test((await text('[data-kb="mobile-chip"]')) || ''), 6000)) === true)

  // the switch: on by default, off cuts everything
  check('the switch is on by default, and named', (await val(`(() => { const e = document.querySelector('[data-kb="phone-remote-switch"]'); return !!e && e.getAttribute('role') === 'switch' && e.getAttribute('aria-checked') === 'true' && !!e.getAttribute('aria-label') })()`)) === true)
  await click('[data-kb="phone-remote-switch"]')
  check('turning it off asks the host (on: false) and the card says no phone can connect, with a button to turn it on and no way to pair', (await poll(() => has('[data-kb="phone-remote-off"]'), 6000)) === true && /Off\. No phone can connect to this computer\./.test(await text('[data-kb="phone-remote"]')) && (await has('[data-kb="mobile-pair"]')) === false && (await has('[data-kb="phone-remote-turn-on"]')) === true && (await calls('/kybernos-mobile/remote/enable')).some((c) => c.body && c.body.on === false))
  await shot('3f-remote-off-light')
  await click('[data-kb="phone-remote-turn-on"]')
  check('« Turn on » brings the pairing button back', (await poll(() => has('[data-kb="mobile-pair"]'), 6000)) === true && (await calls('/kybernos-mobile/remote/enable')).some((c) => c.body && c.body.on === true))

  await setMock(`m.remote.pairing = { state: 'waiting', expires_at: Date.now() + 1500, qr: m.phoneQr, url: ${JSON.stringify(phoneUrl)}, sas: null, phone_label: null, verify_until: null }`)
  check('a code that runs out says so, and offers a new one', (await poll(async () => /Code expired/.test((await text('[data-kb="mobile-chip"]')) || ''), 8000)) === true && /no longer valid/.test(await text('[data-kb="mobile-pairing"]')) && (await has('[data-kb="mobile-new-code"]')) === true && (await has('[data-kb="mobile-qr"]')) === false)
  await shot('3d-phone-expired-light')
  await setMock(`m.remote.pairing = null`)

  await setMock(`m.remote.entitled = false`)
  check('a plan without the phone link: the card says so, and the switch is off and greyed (it claims no link)', (await poll(() => has('[data-kb="mobile-paywall"]'), 6000)) === true && (await val(`(() => { const e = document.querySelector('[data-kb="phone-remote-switch"]'); return e.disabled === true && e.getAttribute('aria-checked') === 'false' })()`)) === true)
  await shot('3e-phone-paywall-light')
  await setMock(`m.remote.entitled = true; m.remote.configured = false`)
  check('a server without the phone link: the card says so honestly, in the same box as the other states (a chip, one sentence)', (await poll(() => has('[data-kb="mobile-not-offered"]'), 6000)) === true && (await has('[data-kb="mobile-not-offered"] .kbpc-state [data-kb="mobile-chip"]')) === true && /Nothing can be linked for now/.test(await text('[data-kb="mobile-not-offered"]')))
  check('the switch still works there: it is this computer\'s own', (await val(`document.querySelector('[data-kb="phone-remote-switch"]').disabled === false && document.querySelector('[data-kb="phone-remote-switch"]').getAttribute('aria-checked') === 'true'`)) === true)
  await shot('3e2-phone-not-offered-light')
  await click('[data-kb="phone-remote-switch"]')
  check('pressing it switches the remote control off, even then', (await poll(() => has('[data-kb="phone-remote-off"]'), 6000)) === true && (await val(`document.querySelector('[data-kb="phone-remote-switch"]').getAttribute('aria-checked')`)) === 'false')
  await click('[data-kb="phone-remote-turn-on"]')
  check('and « Turn on » brings the not-offered state back', (await poll(() => has('[data-kb="mobile-not-offered"]'), 6000)) === true)
  await setMock(`m.remote.configured = true`)
  await poll(() => has('[data-kb="mobile-pair"]'), 6000)

  console.log('── 3b. leaving the page ──')
  const cancels = async () => (await calls('/kybernos-mobile/remote/pair/cancel')).length
  await click('[data-kb="mobile-pair"]')
  await poll(() => has('[data-kb="mobile-qr"]'), 6000)
  let was = await cancels()
  check('going to another page of Settings withdraws a code nobody scanned', (await openConnect()) === true && (await poll(async () => (await cancels()) === was + 1, 5000)) === true)
  await openRemote()
  await click('[data-kb="mobile-pair"]')
  await poll(() => has('[data-kb="mobile-qr"]'), 6000)
  was = await cancels()
  check('closing Settings withdraws it too', (await closeSettings()) === true && (await poll(async () => (await cancels()) === was + 1, 5000)) === true)
  await openRemote()
  await setMock(`m.remote.pairing = { state: 'verify', expires_at: Date.now() + 120000, qr: null, url: null, sas: '4821', phone_label: 'iPhone de test', verify_until: Date.now() + 120000 }`)
  await poll(() => has('[data-kb="mobile-sas"]'), 6000)
  was = await cancels()
  await openConnect()
  await sleep(800)
  check('a phone waiting for the check is not withdrawn by leaving the page: it can still be allowed', (await cancels()) === was)
  await setMock(`m.remote.pairing = null`)

  console.log('── 4. Settings › Kybernos Connect, state by state ──')
  check('the page is titled « Kybernos Connect », with Kaby\'s messaging apps (what they do, what they never do) and its computer', /^Kybernos Connect/.test(await text('[data-kb="kybernos-kyber-connect"] .kbky-page-title')) && (await poll(() => has('[data-kb="kybernos-kyber-messaging"]'), 8000)) === true && (await has('[data-kb="kybernos-kyber-computer"]')) === true && /Always asks first/.test(await text('[data-kb="kybernos-kyber-column-tag"]')) && /Messaging apps/.test(await text('[data-kb="kybernos-kyber-connect"]')) && /even when this computer is off/.test(await text('[data-kb="kybernos-kyber-column-rights"]')) && /never controls this computer/.test(await text('[data-kb="kybernos-kyber-column-rights"]')) && /Kaby’s computer/.test(await text('[data-kb="kybernos-kyber-computer"]')), await text('[data-kb="kybernos-kyber-connect"]'))
  check('opening it asked for no code, of the phone or of Telegram', (await calls('/kybernos-cloud/telegram/pairing')).length === 0 && (await has('[data-kb="kybernos-kyber-qr"]')) === false)
  check('four rows in this order: Telegram, WhatsApp, WeChat, iMessage', JSON.stringify(await val(`Array.from(document.querySelectorAll('[data-kb="kybernos-kyber-connect"] .kbky-crow b')).map((e) => e.firstChild.textContent)`)) === JSON.stringify(['Telegram', 'WhatsApp', 'WeChat', 'iMessage']), await val(`Array.from(document.querySelectorAll('[data-kb="kybernos-kyber-connect"] .kbky-crow b')).map((e) => e.innerText)`))
  check('Telegram: not linked, its switch is off and works', /Not connected/.test(await text('[data-kb="kybernos-kyber-tg-row"]')) && (await val(`document.querySelector('[data-kb="kybernos-kyber-tg-switch"]').getAttribute('aria-checked')`)) === 'false' && (await val(`document.querySelector('[data-kb="kybernos-kyber-tg-switch"]').disabled`)) === false)
  const wa = await text('[data-kb="kybernos-kyber-chan-whatsapp"]')
  check('WhatsApp: a beta that says it is not available on this server', /Beta/.test(wa) && /Not available on this server yet/.test(wa), wa)
  check('WhatsApp, WeChat and iMessage have a switch that is off and cannot be pressed', (await val(`['whatsapp','wechat','imessage'].every((id) => { const s = document.querySelector('[data-kb="kybernos-kyber-' + id + '-switch"]'); return !!s && s.disabled && s.getAttribute('aria-checked') === 'false' })`)) === true)
  check('WeChat and iMessage say « Soon »; iMessage says it is for Macs', /Soon/.test(await text('[data-kb="kybernos-kyber-chan-wechat"]')) && /Soon/.test(await text('[data-kb="kybernos-kyber-chan-imessage"]')) && /Mac only/.test(await text('[data-kb="kybernos-kyber-chan-imessage"]')))
  await shot('4a-channels-idle-light')
  await click('[data-kb="kybernos-kyber-tg-switch"]')
  check('the Telegram switch asks the host for a code (one POST)', (await poll(async () => (await calls('/kybernos-cloud/telegram/pairing')).length === 1, 6000)) === true)
  check('the code (QR, three steps, Open Telegram) shows under the Telegram row, above WhatsApp', (await poll(() => has('[data-kb="kybernos-kyber-qr"]'), 6000)) === true && (await val(`(() => { const rows = document.querySelector('[data-kb="kybernos-kyber-connect"]'); const p = rows.querySelector('[data-kb="kybernos-kyber-telegram"]'); const t = rows.querySelector('[data-kb="kybernos-kyber-tg-row"]'); const w = rows.querySelector('[data-kb="kybernos-kyber-chan-whatsapp"]'); return !!p && !!t && !!w && (t.compareDocumentPosition(p) & 4) !== 0 && (p.compareDocumentPosition(w) & 4) !== 0 })()`)) === true)
  await shot('4b-telegram-code-light')
  await setMock(`m.tgState = { ok: true, state: 'scanned', reason: null, sender: 'Dev (@dev)' }`)
  check('scanned: the panel names who Telegram says it is, and waits', (await poll(async () => /Dev \(@dev\)/.test((await text('[data-kb="kybernos-kyber-telegram"]')) || ''), 8000)) === true)
  await setMock(`m.kyber.telegram.linked = { display: 'Dev (@dev)', linked_at: '2026-10-19T12:00:00.000Z', paused: false, blocked: false }; m.tgState = { ok: true, state: 'done', reason: null, sender: '' }`)
  check('connected: the row says who it is, the switch is on, the code is gone', (await poll(async () => /Dev \(@dev\)/.test((await text('[data-kb="kybernos-kyber-tg-row"]')) || ''), 10000)) === true && (await val(`document.querySelector('[data-kb="kybernos-kyber-tg-switch"]').getAttribute('aria-checked')`)) === 'true' && (await has('[data-kb="kybernos-kyber-qr"]')) === false)
  await shot('4c-telegram-linked-light')
  const dot = () => val(`(() => { const e = document.querySelector('[data-kb-t="kybernos connect"]'); return { broken: document.documentElement.getAttribute('data-kb-kaby-broken'), content: e ? getComputedStyle(e, '::after').content : null } })()`)
  const noDot = await dot()
  check('a working link puts no dot on the Settings row', !!noDot && noDot.broken === null && noDot.content === 'none', noDot)
  await setMock(`m.kyber.telegram.linked.blocked = true`)
  await val('window.__KB_KYBER__.refresh()')
  check('a blocked bot is a broken link: « Reconnect » and « Disconnect » on the row, and the dot on Settings › Kybernos Connect', (await poll(() => has('[data-kb="kybernos-kyber-tg-reconnect"]'), 8000)) === true && (await has('[data-kb="kybernos-kyber-tg-disconnect"]')) === true && (await poll(async () => { const d = await dot(); return !!d && d.broken === '1' && d.content !== null && d.content !== 'none' }, 5000)) === true, await dot())
  await shot('4c2-telegram-blocked')
  await setMock(`m.kyber.telegram.linked.blocked = false`)
  await val('window.__KB_KYBER__.refresh()')
  check('unblocked: the switch comes back and the dot goes', (await poll(async () => (await has('[data-kb="kybernos-kyber-tg-switch"]')) === true && (await dot()).broken === null, 8000)) === true, await dot())
  await click('[data-kb="kybernos-kyber-tg-switch"]')
  check('turning it off asks first', (await poll(() => has('[data-kb="kybernos-kyber-unlink-yes"]'), 4000)) === true)
  await click('[data-kb="kybernos-kyber-unlink-no"]')
  await setMock(`m.kyber.telegram = { configured: false, enabled: false, bot: null, linked: null }`)
  // On Kybernos Cloud (the built-in server's name) a missing bot only means « not switched on yet »; on any other server the row sends the person to one that has a bot.
  check('Kybernos Cloud without a Telegram bot says it is not switched on yet, on the row, and the switch is greyed', (await poll(async () => { await val('window.__KB_KYBER__.refresh()'); return /not switched on yet/.test((await text('[data-kb="kybernos-kyber-tg-row"]')) || '') }, 8000)) === true && (await val(`document.querySelector('[data-kb="kybernos-kyber-tg-switch"]').disabled`)) === true)
  await shot('4d-telegram-no-bot-light')
  await setMock(`m.kyber.server = { name: 'Dev server', host: 'server-dev.example.test', can_switch: true }`)
  check('another server without a Telegram bot says it has none, and where to find one', (await poll(async () => { await val('window.__KB_KYBER__.refresh()'); const t = (await text('[data-kb="kybernos-kyber-tg-row"]')) || ''; return /no Telegram bot/.test(t) && /Kybernos Cloud/.test(t) }, 8000)) === true && (await val(`document.querySelector('[data-kb="kybernos-kyber-tg-switch"]').disabled`)) === true)
  await setMock(`m.kyber.server = ${JSON.stringify(KYBER.server)}`)
  await setMock(`m.kyber.telegram = { configured: true, enabled: true, bot: 'kybernos_bot', linked: null }`)
  await val('window.__KB_KYBER__.refresh()')

  console.log('── 5. light and dark ──')
  for (const scheme of ['dark', 'light']) {
    await setTheme(scheme)
    await openRemote()
    const rc = await lum('[data-kb="phone-remote"]')
    await shot('5-remote-' + scheme)
    await openConnect()
    const kc = await lum('[data-kb="kybernos-kyber-computer"]')
    await shot('5-connect-' + scheme)
    check(scheme + ': both pages are drawn in the scheme', scheme === 'dark' ? rc < 90 && kc < 90 : rc > 200 && kc > 200, { remote: rc, connect: kc })
  }

  console.log('── 5b. a phone width ──')
  await viewport(390, 844)
  await sleep(800)
  const inside = async (sel) => { const b = await box(sel); return b !== null && b.w > 0 && b.x >= 0 && b.r <= 390.5 }
  const noSideways = () => val(`document.documentElement.scrollWidth <= 390 && Array.from(document.querySelectorAll('[role="dialog"], [data-slot="settings.section"]')).every((e) => e.scrollWidth <= e.clientWidth + 1)`)
  check('390 px: Remote control fits the screen, nothing scrolls sideways', (await openRemote()) === true && (await inside('[data-kb="phone-remote"]')) === true && (await noSideways()) === true, await box('[data-kb="phone-remote"]'))
  await shot('5b-remote-phone')
  await click('[data-kb="mobile-pair"]')
  await poll(() => has('[data-kb="mobile-qr"]'), 6000)
  await val(`document.querySelector('[data-kb="mobile-qr"]').scrollIntoView({ block: 'center' })`)
  await sleep(300)
  check('390 px: the QR code is not cropped', (await inside('[data-kb="mobile-qr"]')) === true, await box('[data-kb="mobile-qr"]'))
  await shot('5b-remote-phone-qr')
  await click('[data-kb="mobile-stop"]')
  check('390 px: Kybernos Connect fits the screen, nothing scrolls sideways', (await openConnect()) === true && (await inside('[data-kb="kybernos-kyber-messaging"]')) === true && (await inside('[data-kb="kybernos-kyber-computer"]')) === true && (await noSideways()) === true, [await box('[data-kb="kybernos-kyber-messaging"]'), await box('[data-kb="kybernos-kyber-computer"]')])
  await shot('5b-connect-phone')
  await viewport(1400, 950)
  await sleep(800)

  console.log('── 5c. right to left (Arabic) ──')
  await val(`document.documentElement.setAttribute('dir', 'rtl')`)
  for (const [name, open, sel] of [['Remote control', openRemote, '[data-kb="phone-remote"]'], ['Kybernos Connect', openConnect, '[data-kb="kybernos-kyber-computer"]']]) {
    await open()
    await sleep(400)
    const b = await box(sel)
    check('right to left: ' + name + ' does not overflow the window', (await val(`document.documentElement.scrollWidth <= innerWidth`)) === true && b !== null && b.x >= 0 && b.r <= 1400, b)
    await shot('5c-rtl-' + (name === 'Remote control' ? 'remote' : 'connect'))
  }
  await val(`document.documentElement.setAttribute('dir', 'ltr')`)
  await closeSettings()
} catch (e) {
  fail += 1
  console.log('  ✗ the check stopped: ' + String(e && e.stack ? e.stack : e).slice(0, 600))
} finally {
  await live.close()
}

console.log(`\n${pass} ✓  ${fail} ✗`)
process.exit(fail === 0 ? 0 : 1)
