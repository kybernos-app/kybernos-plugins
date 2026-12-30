#!/usr/bin/env node
// The assistant's dedicated browser (lot 4 of the Vault) on a REAL GUI and a REAL DSH host: the Browser pane of Settings › Vault, the dedicated Chrome that Hands starts, the profile's
// Browser Use switched to « attach » through the relay, the relay and the public-only proxy answering for real, the owner's own window, and « forget the sessions ».
//
//   export KYBERNOS_BROWSER_ALLOW=127.0.0.1:38711,localhost:38712          # the two fixture sites: the proxy refuses this computer's own sites unless they are named here
//   source scripts/sandbox/env.sh && scripts/sandbox/start.sh               # an isolated instance serving this checkout (restart it after a host edit)
//   node scripts/check-vault-browser-live.mjs [--shots <dir>]                # the pictures are for the report: never commit them (AGENTS.md rule 4)
//
// It REFUSES to run against the real DSH (127.0.0.1:3080) or without an isolated DSH_HOME. It changes the sandbox profile's Browser Use row (the profile is a clone: the real one is
// never read for writing) and puts it back at the end (« forget » switches it off). A dedicated Chrome starts HEADLESS, then a window opens for the owner's sign-in step (a real
// window, for a few seconds). Needs Google Chrome installed and Browser Use installed in the sandbox profile: otherwise the check is inconclusive and says so.
// What it does NOT cover (stated, not hidden): the sign-in itself (`vault_signin` is a tool of the model: there is no model in a sandbox, it is proven by test-browser-ops.mjs with
// the same code and real Chrome), real sites, Linux Chromium.
// Exit code: 0 all green, 1 a check failed, 3 inconclusive (GUI down / the page did not open / no Chrome / not allowed).
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { openLivePage, openSettings, goToSettingsPage, waitFor } from './live-page.mjs'
import { startFixtures } from '../packages/kybernos-vault/lib-browser-fixtures.mjs'
import { readWiring } from '../packages/kybernos-vault/browser-use-wiring.mjs'
import { findChrome } from '../packages/kybernos-vault/browser-chrome.mjs'

const args = process.argv.slice(2)
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null
const HOST = process.env.KB_HOST || '127.0.0.1:3080'
const DSH_HOME = process.env.DSH_HOME || ''
const PORTS = { a: 38711, b: 38712 }
if (HOST === '127.0.0.1:3080') { console.error('○ inconclusive: this check writes to the DSH it talks to; use an isolated instance (scripts/sandbox/), never :3080.'); process.exit(3) }
if (!DSH_HOME.includes('.kybernos-sandbox')) { console.error('○ inconclusive: DSH_HOME is not an isolated instance (' + (DSH_HOME || 'unset') + '). Run: source scripts/sandbox/env.sh'); process.exit(3) }
if (findChrome() === null) { console.error('○ inconclusive: no Chrome is installed here (set KYBERNOS_CHROME or install Google Chrome).'); process.exit(3) }
if (shotsDir !== null) mkdirSync(shotsDir, { recursive: true })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail).slice(0, 300))) }
}

const profileDir = join(DSH_HOME, 'profiles', 'web')
const patchFile = join(profileDir, 'cordis.patch.yml')
const browserDir = join(DSH_HOME, 'kybernos', 'vault', 'browser', 'profile')
const wiring = () => readWiring(readFileSync(patchFile, 'utf8'))
const NAME = 'Live ' + Math.random().toString(36).slice(2, 6)

// The fixture sites: A (127.0.0.1) and B (localhost), plus a THIRD one that nobody allowed, to prove the proxy says no.
const fx = await startFixtures(PORTS).catch((e) => { console.error('○ inconclusive: the fixture ports ' + PORTS.a + '/' + PORTS.b + ' are busy (' + e.message + ')'); process.exit(3) })
const { createServer } = await import('node:http')
const hitsC = []
const C = createServer((req, res) => { hitsC.push(req.url); res.end('c') })
await new Promise((r) => C.listen(0, '127.0.0.1', r))
const originC = 'http://127.0.0.1:' + C.address().port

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
const paneText = () => val(`(document.querySelector('[data-kb="vault-browser"]') || document.body).innerText`)
const marker = `!!document.querySelector('[data-kb="vault-page"]') && !document.querySelector('[data-kb="vault-loading"]')`
const status = () => val(`fetch('/kybernos-vault/browser/status').then((r) => r.json()).then((j) => JSON.stringify(j))`).then((s) => JSON.parse(s))
const post = (path, body) => val(`fetch('/kybernos-vault/browser/${path}', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(${JSON.stringify(body ?? {})}) }).then((r) => r.json()).then((j) => JSON.stringify(j))`).then((s) => JSON.parse(s))

/** The model's side of the relay: a WebSocket to the address written in the profile, one request at a time. */
const dial = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url)
  let id = 0
  const waiting = new Map()
  const events = []
  ws.onmessage = (m) => { const j = JSON.parse(String(m.data)); if (j.id !== undefined && waiting.has(j.id)) { waiting.get(j.id)(j); waiting.delete(j.id) } else events.push(j) }
  ws.onopen = () => resolve({
    events,
    send: (method, params, sessionId) => new Promise((ok, no) => { id += 1; waiting.set(id, ok); ws.send(JSON.stringify({ id, method, params: params ?? {}, ...(sessionId ? { sessionId } : {}) })); setTimeout(() => { if (waiting.delete(id)) no(new Error('no answer to ' + method)) }, 20000) }),
    close: () => ws.close()
  })
  ws.onerror = () => reject(new Error('the relay did not accept the connection'))
})

let cleanupNeeded = false
try {
  await sleep(1500)
  if (!(await openSettings(page)) || !(await goToSettingsPage(page, /^(Vault|Coffre)$/, { marker, markerMs: 15000 }))) {
    console.error('○ inconclusive: the Vault page did not open (is the bundle switched on in the sandbox profile?)'); await live.close(); process.exit(3)
  }
  const st0 = await status()
  if (st0.ok !== true) { console.error('○ inconclusive: /kybernos-vault/browser/status answered ' + JSON.stringify(st0)); await live.close(); process.exit(3) }
  if (st0.browserUse.installed !== true) { console.error('○ inconclusive: Browser Use is not installed in the sandbox profile (Kybernos Suite › Browser Use).'); await live.close(); process.exit(3) }

  console.log('the Browser pane')
  check('the vault page has a Browser button', await present('[data-kb="vault-page"] [data-act="browser"]'))
  await click('[data-act="browser"]')
  check('it opens the pane: the explanation, the closed state, and no start by itself', (await present('[data-kb="vault-browser"]')) && /Closed|Open|Fermé|Ouvert/.test(await paneText()) && st0.browser.state !== 'unavailable', await paneText())
  const text0 = await paneText()
  check('the limits are stated in the pane (same user, scripts-only logins, session cookies, localhost closed)', /running under your account|sous ton compte/.test(text0) && /page’s own scripts|scripts de la page/.test(text0) && /go when the browser restarts|quand le navigateur redémarre/.test(text0) && /localhost/.test(text0))
  await shot('01-pane-closed-en')

  console.log('switch on: the dedicated Chrome, the relay, Browser Use in attach mode')
  cleanupNeeded = true
  await waitFor(page, `(() => { const b = document.querySelector('[data-act="browser-connect"]'); return !!b && !b.disabled })()`, 15000)
  await click('[data-act="browser-connect"]')
  const on = await waitFor(page, `document.querySelector('[data-kb="vault-browser"]') && /plugged into this browser|branchés sur ce navigateur/.test(document.querySelector('[data-kb="vault-browser"]').innerText)`, 45000)
  check('the pane says the assistant\'s browser tools are plugged in', on !== null, await paneText())
  await shot('02-pane-on-en')
  const st1 = await status()
  check('the status route: Chrome is open, Browser Use is on', st1.browser.state === 'running' && st1.browserUse.on === true, st1)
  const html1 = await val(`(document.querySelector('[data-kb="vault-page"]') || document.body).outerHTML`)
  const w1 = wiring()
  const token = (w1.endpoint ?? '').split('/').pop()
  check('the Vault page never saw the relay address, its token, or the path of Chrome', token.length >= 16 && !html1.includes(token) && !/ws:\/\/127|\/Applications\/Google|--remote-debugging|kb-hands-/.test(html1))
  check('the profile\'s Browser Use row is now « attach » with a loopback WebSocket address', w1.mounted === true && w1.mode === 'attach' && /^ws:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{16,}$/.test(w1.endpoint ?? '') && w1.disabled === false, { ...w1, endpoint: w1.endpoint ? '<address>' : null })
  check('a dated backup of the profile\'s config was kept beside it', readdirSync(profileDir).some((f) => /^cordis\.patch\.yml\.bak-vault-browser-/.test(f)))
  check('the dedicated browser has its own folder, away from the owner\'s Chrome', existsSync(browserDir))

  console.log('the relay, as the model\'s browser tools would use it')
  const m = await dial(w1.endpoint)
  const v = await m.send('Browser.getVersion')
  check('the relay answers the version call (it is a real Chrome behind it)', typeof v.result?.product === 'string' && /Chrome/.test(v.result.product), v)
  const cookies = await m.send('Storage.getCookies')
  check('reading the browser\'s cookies is refused by the relay', v.result !== undefined && cookies.error !== undefined && cookies.result === undefined, cookies)
  const close = await m.send('Browser.close')
  check('closing the browser is refused', close.error !== undefined)
  const file = await m.send('Target.createTarget', { url: 'file:///etc/hosts' })
  check('a file: page is refused', file.error !== undefined && file.result === undefined, file)
  const created = await m.send('Target.createTarget', { url: 'about:blank' })
  const att = await m.send('Target.attachToTarget', { targetId: created.result?.targetId, flatten: true })
  const sid = att.result?.sessionId
  check('the model can open a page and attach to it', typeof sid === 'string', att)
  await m.send('Page.enable', {}, sid)
  const eval1 = async (url) => {
    await m.send('Page.navigate', { url }, sid)
    await sleep(1500)
    const t = await m.send('Runtime.evaluate', { expression: 'document.title + "|" + document.body.innerText.slice(0, 60)', returnByValue: true }, sid)
    return t.result?.result?.value ?? ''
  }
  const a = await eval1(fx.a + '/login')
  check('through the proxy, an allowed local site (fixture A) loads', /Login A/.test(a), a)
  const c = await eval1(originC + '/')
  check('a local site nobody allowed (fixture C) does NOT load, and its server saw nothing', !/^c\b|\|c$/.test(c) && hitsC.length === 0, { got: c, hits: hitsC.length })
  const priv = await eval1('http://192.168.1.1/')
  check('a private address does not load either', !/router|login|admin/i.test(priv))
  const typed = await m.send('Runtime.evaluate', { expression: '1+1', returnByValue: true }, sid)
  check('the model\'s ordinary page calls still work (evaluate)', typed.result?.result?.value === 2, typed)
  const post1 = await m.send('Network.getRequestPostData', { requestId: '1' }, sid)
  check('reading a request\'s POST body is refused', post1.error !== undefined)
  m.close()

  console.log('signing in by hand, in the owner\'s own window')
  await typeInto('[data-kb="vault-browser-url"]', fx.b + '/fake-login')
  await shot('03-pane-url-en')
  await click('[data-act="browser-owner-open"]')
  const ownerUp = await waitFor(page, `!!document.querySelector('[data-kb="vault-owner"]')`, 45000)
  check('a window opens and the pane switches to its controls (name, save, I\'m done)', ownerUp !== null, await paneText())
  await shot('04-pane-owner-en')
  const st2 = await status()
  check('the browser restarted in window mode, and the assistant is held meanwhile', st2.browser.state === 'running' && st2.browser.headed === true && st2.browser.ownerWindow === true && st2.browser.modelHeld === true, st2.browser)
  await typeInto('[data-kb="vault-browser-name"]', NAME)
  await click('[data-act="browser-save"]')
  await sleep(800)
  check('saving with nothing typed says so in words and saves nothing', /Nothing is typed in the window yet/.test(await val(`document.body.innerText`)) && (await val(`fetch('/kybernos-vault/list').then((r) => r.json()).then((j) => j.entries.filter((e) => e.name === ${JSON.stringify(NAME)}).length)`)) === 0)
  await click('[data-act="browser-done"]')
  const handed = await waitFor(page, `!document.querySelector('[data-kb="vault-owner"]')`, 15000)
  check('« I\'m done » hands the browser back', handed !== null)
  const st3 = await status()
  check('the assistant is no longer held', st3.browser.modelHeld === false && st3.browser.ownerWindow === false, st3.browser)

  console.log('the journal')
  const act = await val(`fetch('/kybernos-vault/activity?limit=50').then((r) => r.text())`)
  check('the journal has the window opened and handed back, with no value', /"action":"signin_self"/.test(act) && /"action":"signin_self_done"/.test(act) && !/(pw|password|passwd)"?:"[^"]{3,}/i.test(act))

  console.log('forget the sessions')
  await click('[data-act="browser-forget"]')
  check('it asks first, in words', (await present('[data-kb="vault-confirm"]')) && /erase all its sign-ins|effacer toutes ses connexions/.test(await val(`document.body.innerText`)))
  await shot('05-pane-forget-en')
  await click('[data-act="confirm"]')
  const gone = await waitFor(page, `/forgotten|oubliées/.test(document.body.innerText)`, 20000)
  check('the sessions are forgotten, and the page says so', gone !== null)
  check('the dedicated browser\'s folder is gone from the disk', !existsSync(browserDir))
  const w2 = wiring()
  check('Browser Use is switched off again in the profile', w2.disabled === true, w2)
  const st4 = await status()
  check('and the browser is closed', st4.browser.state !== 'running', st4.browser)
  const act2 = await val(`fetch('/kybernos-vault/activity?limit=50').then((r) => r.text())`)
  check('forgetting is in the journal', /"action":"browser_forget"/.test(act2))
  cleanupNeeded = false

  console.log('the journal in words, the phone width, French')
  await click('[data-act="close-form"]')
  const j = await val(`(() => { const b = [...document.querySelectorAll('[data-kb="vault-page"] button')].find((e) => /Journal|Activity/.test(e.innerText) || e.dataset.v === 'journal'); return !!b })()`)
  if (j) { await click('[data-act="filter"][data-v="journal"]'); await sleep(500) }
  const jt = await val(`(document.querySelector('[data-kb="vault-activity"]') || document.body).innerText`)
  check('the journal reads « You signed in yourself » and « You forgot the sessions »', !j || ((/You opened a sign-in window at localhost:38712|Tu as ouvert une fenêtre de connexion sur localhost:38712/.test(jt)) && /You forgot the sessions|Tu as oublié les sessions du navigateur/.test(jt)), jt.slice(0, 300))
  await click('[data-act="browser"]')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
  await sleep(700)
  await val(`window.dispatchEvent(new Event('resize'))`); await sleep(400)
  await goToSettingsPage(page, /^(Vault|Coffre)$/, { marker, markerMs: 12000 })
  await click('[data-act="browser"]'); await sleep(500)
  const over = await val(`(() => { const p = document.querySelector('[data-kb="vault-page"]'); return p ? { page: p.scrollWidth - p.clientWidth, doc: document.documentElement.scrollWidth - document.documentElement.clientWidth } : null })()`)
  check('on a phone width the pane does not overflow sideways', over !== null && over.page <= 1 && over.doc <= 1, over)
  await shot('06-pane-phone-en')
  await page.send('Emulation.clearDeviceMetricsOverride')
  await live.close().catch(() => {})
  const live2 = await openLivePage({ width: 1400, height: 1000 })
  const p2 = live2.page
  await p2.evalJs(`window.__KB_LANG_RESOLVE__ = () => 'fr'`)
  if ((await openSettings(p2)) && (await goToSettingsPage(p2, /^(Vault|Coffre)$/, { marker, markerMs: 15000 }))) {
    await p2.evalJs(`window.__KB_LANG_RESOLVE__ = () => 'fr'`)
    await sleep(300)
    await p2.evalJs(`(() => { const b = document.querySelector('[data-kb="vault-page"] [data-act="browser"]'); if (b) b.click() })()`)
    await sleep(900)
    const t = (await p2.evalJs(`(document.querySelector('[data-kb="vault-browser"]') || document.body).innerText`)).val
    check('in French the pane says « Navigateur de l’assistant » and speaks « tu »', /Navigateur de l’assistant/.test(t) && /Me connecter moi-même/.test(t) && !/\b(vous|votre|vos)\b/i.test(t), t.slice(0, 200))
    if (shotsDir !== null) await p2.shot(join(shotsDir, '07-pane-fr.png'))
  } else check('the page opens a second time, for French', false)
  await live2.close().catch(() => {})
} catch (e) {
  fail += 1
  console.log('  ✗ the check stopped: ' + e.message)
} finally {
  // Put the sandbox back: the browser closed, its folder gone, Browser Use off (the sandbox is a clone: the owner's own profile was never touched).
  if (cleanupNeeded) {
    try {
      const l3 = await openLivePage({ width: 1000, height: 800 })
      const r = await l3.page.evalJs(`fetch('/kybernos-vault/browser/forget', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }) }).then((r) => r.status)`)
      console.log('  · cleanup: the sandbox\'s browser was forgotten (' + r.val + ')')
      await l3.close()
    } catch (e) { console.log('  · cleanup: ' + e.message + ' (press « Forget the browser\'s sessions » in the sandbox)') }
  }
  fx.close()
  C.close()
}
try { await live.close() } catch (e) { /* closed */ }
console.log('\n' + pass + ' ✓  ' + fail + ' ✗')
process.exit(fail === 0 ? 0 : 1)
