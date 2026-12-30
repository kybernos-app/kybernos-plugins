// What the live checks of the payment screens share (scripts/check-pay-live.mjs, scripts/check-budget-live.mjs): a fake Kybernos server with its billing routes
// (scripts/fake-kybernos.mjs, scripts/fake-billing.mjs), the sandbox restarted and connected to it, a stand-in `open` command so that no system browser starts,
// and a headless page driven with real CDP input events.
//
//   await runPayLive(async (kit) => { await kit.openBySeam(); kit.check('…', cond) })
//
// Options, for a check of another screen (scripts/check-share-team-live.mjs): `spaces` the account is in (the personal one first), `active` the id of the one it
// stands in, and `routes` of its own, asked before the billing ones.
//
// Sandbox only: it refuses :3080 (exit 3) and any DSH home that is not under .kybernos-sandbox. It restarts the sandbox and stops it when it ends
// (`--keep` leaves it running). `--shots <dir>` saves the pictures. Exit 0 all good, 1 a check failed, 3 not run.
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openLivePage, waitFor } from './live-page.mjs'
import { DEVICE_TOKEN, ME, PERSONAL as P, startFakeKybernos } from './fake-kybernos.mjs'
import { createFakeBilling } from './fake-billing.mjs'

// The sandbox keeps the last model picked, for its chats and for new ones: a run that picks a stand-in model starts on, and goes back to, a model of the
// person's own (the sandbox's own files only).
const OWN_MODEL = { provider: 'opencode-go', model: 'deepseek-v4.1-flash' }
export const ownModelFirst = () => {
  const patchFile = join(process.env.DSH_HOME || '', 'profiles', 'web', 'cordis.patch.yml')
  if (!patchFile.includes('.kybernos-sandbox') || !existsSync(patchFile)) return
  for (const dir of [join('sessions'), join('storages', 'session_projcache')]) rmSync(join(process.env.DSH_HOME, dir), { recursive: true, force: true })
  const before = readFileSync(patchFile, 'utf8')
  const after = before.replace(/(- id: agent-default-model\n(?:  .*\n)*?    provider: ).*(\n    model: ).*/, '$1' + OWN_MODEL.provider + '$2' + OWN_MODEL.model)
  if (after !== before) writeFileSync(patchFile, after)
}

export async function runPayLive(scenes, options = {}) {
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
  const spaces = options.spaces || [P]
  const routes = options.routes === undefined ? billing.routes : (...a) => options.routes(...a) === true || billing.routes(...a)
  const fake = await startFakeKybernos({ spaces, routes })
  const stateFile = join(DSH_HOME, 'kybernos-cloud-pay-check.json')
  const writeState = (connected, active = options.active || P.id) => {
    mkdirSync(dirname(stateFile), { recursive: true })
    writeFileSync(stateFile, JSON.stringify(connected
      ? { token: DEVICE_TOKEN, api: fake.url, user: Object.assign({}, ME, { plan: 'free' }), workspaces: spaces, active_workspace_id: active, device_label: 'Sandbox', refreshed_at: new Date().toISOString() }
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
    // A click for real: the target exists, holds still, is enabled, and is what a finger at that point would touch (a dim layer on its way out is waited for).
    const press = async (sel, ms = 5000) => {
      let last = null
      let covered = null
      const c = await until(async () => {
        const r = await centre(sel)
        if (r === null || r === undefined || r.err !== undefined || r.off === true) { last = null; return null }
        const still = last !== null && last.x === r.x && last.y === r.y
        last = r
        if (!still) return null
        covered = await val(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const h = document.elementFromPoint(${r.x}, ${r.y}); return !!h && !!e && (e === h || e.contains(h)) ? null : [h ? h.tagName : null, h ? String(h.className).slice(0, 80) : '', ${r.x}, ${r.y}] })()`)
        return covered === null ? r : null
      }, ms)
      if (!c) { check(covered === null ? '« ' + sel + ' » can be pressed' : 'nothing covers « ' + sel + ' »', false, covered === null ? undefined : covered); return false }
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
    // The model picker of the message box (v5), as a person uses it: Auto Mode first opens on its pane, « I choose » shows
    // the list, a click on a row only drafts the choice, and the host receives it on « Confirm » (or on the extra « Apply » step).
    const pickModel = async (name) => {
      if ((await text('.kbmsl-trigger')) === name) return true
      await press('.kbmsl-trigger')
      await settle()
      const chooseMe = '[data-kb="model-seat-who-me"]'
      if (await until(() => exists(chooseMe), 1500)) {
        if (!(await press(chooseMe))) return false
        await settle()
      }
      const mark = () => val(`(() => {
        const rows = Array.from(document.querySelectorAll('[data-kbmsl-row]')).filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
        let e = rows.find((x) => String((x.querySelector('.name b') || {}).textContent || '').trim() === ${JSON.stringify(name)})
        if (!e) e = rows.find((x) => String(x.innerText || '').trim().split('\\n')[0].trim() === ${JSON.stringify(name)})
        if (!e) return false
        e.setAttribute('data-x-model', ${JSON.stringify(name)})
        return true
      })()`)
      if ((await until(mark, 4000)) !== true) {
        await press('[data-kb="model-seat-search"]')
        await page.send('Input.insertText', { text: name })
        await settle()
        await until(mark, 4000)
      }
      if (!(await press('[data-x-model="' + name + '"]'))) return false
      await settle()
      const confirm = '[data-kb="model-seat-confirm"]'
      if (await until(() => exists(confirm), 3000)) {
        if (!(await press(confirm))) return false
        await settle()
      }
      const askApply = '[data-kb="model-seat-ask-apply"]'
      if (await until(async () => (await exists(askApply)) || !(await exists('.kbmsl-menu')), 2500)) {
        if (await exists(askApply)) {
          if (!(await press(askApply))) return false
          await settle()
        }
      }
      const picked = (await until(async () => (await text('.kbmsl-trigger')) === name, 10000)) === true
      if (!picked && await exists('.kbmsl-menu')) await pressKey('Escape')
      return picked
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
    const checkLayout = async (label, root = '.kbpay') => { const l = await layout(root); check(label + ': nothing wider than the window, nothing cut, controls tall enough', l !== null && l.wide === false && l.bad.length === 0 && l.small.length === 0, l) }
    // Text against what is really behind it, as the eye sees it.
    const contrast = (sel) => val(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null
      const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const g = cv.getContext('2d', { willReadFrequently: true })
      const pixel = (layers) => { g.clearRect(0, 0, 1, 1); for (const c of layers) { g.fillStyle = c; g.fillRect(0, 0, 1, 1) } const d = g.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]] }
      const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor)
      const bg = pixel(['#808080'].concat(chain)); const fg = pixel(chain.concat([getComputedStyle(el).color]))
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
      const a = lum(bg); const b = lum(fg); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 })()`)
    const READABLE = ['.kbpay h2', '.kbpay-card[data-first="true"] .kbpay-muted', '.kbpay-card[data-first="true"] li small', '.kbpay-card[data-first="true"] .kbpay-btn', '.kbpay-btn[data-tone="line"]', '.kbpay-seg button[aria-pressed="false"]', '.kbpay-save', '.kbpay-foot .kbpay-muted', '.kbpay-chip[aria-pressed="true"]']
    const checkContrast = async (label, selectors = READABLE) => {
      const low = []
      for (const sel of selectors) { const c = await contrast(sel); if (typeof c !== 'number' || c < 4.5) low.push(sel + ' ' + c) }
      check(label + ': every text reads at 4.5 to 1 or better', low.length === 0, low)
    }

    await scenes({ billing, fake, page, errors, check, section, openedByHost, writeState, val, pressKey, until, press, kb, exists, seen, gone, text, screen, onScreen, settle, shot, reload, forgetPayment,
      size, scheme, language, openMenu, openFromPill, openBySeam, pickModel, offersReady, closePage, askNow, lastSession, schemeNow, switchScheme, checkRound, layout, checkLayout, contrast, checkContrast, sleep })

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
}
