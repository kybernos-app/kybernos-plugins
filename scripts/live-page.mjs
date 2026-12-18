// A headless Chrome signed in to the LIVE DSH GUI, for tests that need the real
// app (not a harness). See docs/dev/live-testing.md.
//
//   import { openLivePage } from './live-page.mjs'
//   const live = await openLivePage()           // 127.0.0.1:3080 by default
//   (the page never writes translations to the user's disk unless { hostStore: true } — see below)
//   await live.page.evalJs('document.title')    // { val } or { err }
//   await live.close()
//
// Sign-in uses the signed browser-session cookie (scripts/cdp-lib.mjs), never the
// token of ~/.dsh/logs/dsh-web.url: that file keeps a stale token once `dsh web`
// is restarted by hand, and the GUI then answers 401. Nothing here ever prints
// the secret or the cookie.
//
// Environment: KB_HOST (default 127.0.0.1:3080), KB_CHROME (Chrome binary).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect, poserCookie, cookieDeSession } from './cdp-lib.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const freePort = (from) => new Promise((resolve) => {
  const tryPort = (p) => {
    const s = createServer()
    s.once('error', () => tryPort(p + 1))
    s.listen(p, '127.0.0.1', () => { s.close(() => resolve(p)) })
  }
  tryPort(from)
})

// Injected in every page of a throw-away browser on a fresh instance (see openLivePage). DSH 0.2.1-alpha.4 has no « Configure later »
// button any more: its « Get started » dialog only has a Close cross (aria-label « Close »), pressed first. The older engines' button
// is still looked for, so a checkout that runs both keeps working. Exported so a test can run it against a stub page.
export const KEY_DIALOG_SCRIPT = `(() => {
  const press = () => {
    const dialog = document.querySelector("[role=dialog][aria-label='Get started']")
    const cross = dialog ? dialog.querySelector("button[aria-label='Close']") : null
    if (cross) { cross.click(); return }
    const e = Array.from(document.querySelectorAll('button, [role=button], a, span, div')).find((x) => x.children.length === 0 && (x.innerText || '').replace(/[⟦⟧]/g, '').trim() === 'Configure later')
    if (e) (e.closest('button') || e).click()
  }
  new MutationObserver(press).observe(document, { childList: true, subtree: true })
})()`

// A check killed at its limit (check-all-live.mjs sends SIGTERM) never reaches close(): its throw-away profile, about 170 MB, stayed in the
// temp folder (116 of them, 20 GB, on 2026-11-04). Every open page is remembered here and swept when the process ends, however it ends.
const OPEN = new Set()
let swept = false
function sweepOpen () {
  for (const o of OPEN) {
    try { o.chrome.kill() } catch (e) { /* gone */ }
    try { rmSync(o.profile, { recursive: true, force: true }) } catch (e) { /* busy */ }
  }
  OPEN.clear()
}
function hookSweep () {
  if (swept) return
  swept = true
  process.once('exit', sweepOpen)
  for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => process.exit(1))
}

/** `{ page, close }`, or throws a readable error (no Chrome, GUI down, 401). */
export async function openLivePage(opts = {}) {
  const authority = opts.authority || process.env.KB_HOST || '127.0.0.1:3080'
  const chromePath = process.env.KB_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (!existsSync(chromePath)) throw new Error('Chrome not found: ' + chromePath + ' (set KB_CHROME)')
  if (cookieDeSession(authority) === null) throw new Error('browser-session secret unreadable in ~/.dsh/.credentials.yaml')

  const port = await freePort(9360)
  const profile = mkdtempSync(join(tmpdir(), 'kb-live-'))
  const chrome = spawn(chromePath, [
    '--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    // A throw-away profile must never reach for the macOS keychain (it pops "Keychain Not Found" on every run).
    '--use-mock-keychain', '--password-store=basic',
    '--no-first-run', '--no-default-browser-check', '--window-size=' + (opts.width || 1400) + ',' + (opts.height || 900),
    // Extra switches a check needs (a fake microphone: --use-fake-device-for-media-stream, never the real one).
    ...(Array.isArray(opts.args) ? opts.args.filter((a) => typeof a === 'string' && a.startsWith('--')) : []), 'about:blank',
  ], { stdio: 'ignore' })
  const mine = { chrome, profile }
  OPEN.add(mine)
  hookSweep()
  const base = 'http://127.0.0.1:' + port
  let target = null
  for (let i = 0; i < 60 && target === null; i += 1) {
    await sleep(500)
    try {
      const list = await (await fetch(base + '/json/list')).json()
      target = list.find((t) => t.type === 'page') || null
    } catch (e) { /* Chrome still starting */ }
  }
  const close = async () => {
    try { await Promise.race([page.send('Browser.close', {}), sleep(2500)]) } catch (e) { /* already gone */ }
    try { chrome.kill() } catch (e) { /* gone */ }
    await sleep(300)
    try { rmSync(profile, { recursive: true, force: true }) } catch (e) { /* busy */ }
    OPEN.delete(mine)
  }
  if (target === null) { await close(); throw new Error('Chrome did not start (port ' + port + ')') }

  const page = await connect(target)
  await page.send('Page.enable', {})
  // The language runtime keeps a copy of every translation on the user's DISK, through the
  // host: a test must never write there (a pseudo-translation would replace a real one).
  // Off in every page of the test browser, unless the test asks for it (opts.hostStore).
  if (opts.hostStore !== true) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__KB_I18N_HOST_STORE__ = false' })
  // The translation run belongs to the host now: a test browser keeps it in the page (where its pseudo-translating stub is),
  // unless the test asks for the host's own run (opts.hostJob) — which would call the real model.
  if (opts.hostJob !== true) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__KB_I18N_HOST_JOB__ = false' })
  // The language page treats a ⟦…⟧ text as a test mark, not as a translation (it would be one a user never wants).
  // The checks that translate with the pseudo-translating stub need it to count as real: say so, unless a check
  // is about that very guard (`pseudoOk: false`, and it then sets the flag itself).
  if (opts.pseudoOk !== false) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__KB_I18N_PSEUDO_OK__ = true' })
  // A fresh instance (the sandbox, any host but the user's own :3080) opens on DSH's « Get started » (sign in or add an
  // API key) dialog that covers the page after EVERY load and swallows every click. A check that reloads would meet it again,
  // so it is pressed away by the page itself, whenever it shows up. The user's own DSH never shows it: left alone.
  if (authority !== '127.0.0.1:3080' && opts.keepKeyDialog !== true) {
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: KEY_DIALOG_SCRIPT })
  }
  // A browser language (opts.lang or KB_LANG, e.g. 'fr-FR'): DSH follows navigator.languages while no language was chosen in Settings,
  // so this is how a French first load is seen without writing the instance's settings.
  const lang = opts.lang || process.env.KB_LANG || ''
  if (/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(lang)) {
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try{Object.defineProperty(Navigator.prototype,"language",{get:()=>' + JSON.stringify(lang) + '});Object.defineProperty(Navigator.prototype,"languages",{get:()=>[' + JSON.stringify(lang) + ']})}catch(e){}' })
  }
  if (await poserCookie(page, authority) !== true) { page.close(); await close(); throw new Error('the browser refused the session cookie') }
  await page.send('Page.navigate', { url: 'http://' + authority + '/' })
  // The GUI is up once the DSH shell has rendered something.
  let ready = false
  for (let i = 0; i < 60 && !ready; i += 1) {
    await sleep(500)
    const r = await page.evalJs('document.body ? document.body.innerText.length : 0', 4000)
    ready = typeof r.val === 'number' && r.val > 40
  }
  if (!ready) {
    const r = await page.evalJs('document.body ? document.body.innerText.slice(0, 120) : ""', 4000)
    page.close(); await close()
    throw new Error('the GUI did not render' + (r.val ? ' — it says: ' + r.val : ''))
  }
  return { page, close: async () => { page.close(); await close() }, authority }
}

/** Poll an expression until it is truthy; resolves its value or `null` on timeout. */
export async function waitFor(page, expression, ms = 15000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const r = await page.evalJs(expression, 4000)
    if (r.val) return r.val
    await sleep(300)
  }
  return null
}

/** DSH 0.2.2 raises an « Update available » toast over the lower left corner some time after it starts (it compares itself with npm's `latest` tag, which sits on a
 *  lower line than the alpha): it covers the Settings nav and takes the click meant for a cell. Press its « Later » (a script click: nothing real is under it). */
export async function dismissUpdateToast(page) {
  try {
    await page.evalJs(`(() => {
      for (const b of document.querySelectorAll('button')) {
        if ((b.innerText || '').trim() !== 'Later') continue
        let up = b.parentElement
        for (let i = 0; i < 4 && up !== null; i += 1, up = up.parentElement) {
          if (/Update available/.test(up.innerText || '')) { b.click(); return true }
        }
      }
      return false
    })()`, 3000)
  } catch (e) { /* no page yet: nothing covers anything */ }
}

/** Click the first visible element whose own text matches (exact, trimmed, case-insensitive),
 *  with a real mouse event at its centre. Resolves `true` when something was clicked. */
export async function clickText(page, text, opts = {}) {
  const wanted = JSON.stringify(String(text).trim().toLowerCase())
  const scope = opts.within ? JSON.stringify(opts.within) : 'null'
  await dismissUpdateToast(page)
  const r = await page.evalJs(`(() => {
    const root = ${scope} ? document.querySelector(${scope}) : document
    if (!root) return null
    const want = ${wanted}
    const els = Array.from(root.querySelectorAll('*'))
    const hit = els.find((e) => {
      const r = e.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) return false
      const own = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/[⟦⟧]/g, '').trim().toLowerCase()
      const lines = (e.innerText || '').replace(/[⟦⟧]/g, '').trim().toLowerCase().split('\\n').map((l) => l.trim())
      // A small element may show a count before or after its label (« 77 » then « Ressources »).
      return own === want || (e.children.length <= 3 && lines.length <= 3 && lines.indexOf(want) >= 0)
    })
    if (!hit) return null
    hit.scrollIntoView({ block: 'center' })
    // A real press on a control that has no focus lets the engine's own focus handling run first: DSH 0.2.2 gives the focus back to the active Settings cell,
    // whose onFocus scrolls the list back to it, and the target is gone from under the pointer before the button goes down. Focus it first, without scrolling.
    const f = hit.closest('button, a[href], [role="button"], [tabindex]')
    if (f !== null) { try { f.focus({ preventScroll: true }) } catch (e) { /* not focusable */ } }
    const r = hit.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`, 6000)
  if (!r.val) return false
  const { x, y } = r.val
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  return true
}

/**
 * The new-chat composer takes no first message until a workspace is chosen (« Choose a workspace to start »). Opens the chooser under the composer and picks the first
 * workspace that is not the dedicated Automations one. Resolves `true` when nothing needs choosing (the composer is usable already) or the choice was made.
 */
export async function chooseWorkspace(page) {
  const needs = async () => (await page.evalJs(`/Choose a workspace to start/.test(document.body.innerText)`, 4000)).val === true
  // a page still loading has neither the composer nor the chooser: wait for one of them before deciding that nothing needs choosing
  await waitFor(page, `document.querySelector('[contenteditable="true"], textarea') !== null || [...document.querySelectorAll('button')].some((e) => e.getAttribute('aria-label') === 'Choose workspace')`, 10000)
  if (!(await needs())) return true
  const press = async (expr) => {
    const pos = (await page.evalJs(expr, 4000)).val
    if (typeof pos !== 'string') return false
    const { x, y } = JSON.parse(pos)
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
    return true
  }
  const centre = `const r = b.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 })`
  if (!(await press(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.getAttribute('aria-label') === 'Choose workspace'); if (!b) return null; ${centre} })()`))) return false
  if ((await waitFor(page, `document.querySelector('[role="menu"] [role="menuitem"]') !== null`, 8000)) === null) return false
  const picked = await press(`(() => { const b = [...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((e) => { const t = (e.innerText || '').trim(); return t !== '' && t !== 'Automations' && !/^Add workspace/.test(t) }); if (!b) return null; ${centre} })()`)
  if (!picked) return false
  return (await waitFor(page, `!/Choose a workspace to start/.test(document.body.innerText)`, 12000)) !== null
}

/**
 * Make sure the DSH holds at least one conversation, for a check that opens one (the phone tour, the phone measures). A fresh sandbox has none: a first message is
 * typed into the empty composer and sent (no model is configured there, so the turn fails; what matters is that DSH now holds a real session, titled `text`).
 * Never on the user's own DSH (:3080): that one has its conversations and a check must not write there. Resolves `true` when a conversation is there.
 */
export async function ensureConversation(page, opts = {}) {
  const text = opts.text || 'Greeting'
  const authority = opts.authority || process.env.KB_HOST || '127.0.0.1:3080'
  const rows = async () => (await page.evalJs(`document.querySelectorAll('[data-row-key^="session:"]').length`, 4000)).val
  // the list of sessions arrives a moment after the page
  for (let i = 0; i < 20; i += 1) { if ((await rows()) > 0) return true; await sleep(400) }
  if (authority === '127.0.0.1:3080') return false
  if ((await chooseWorkspace(page)) !== true) return false
  const pos = (await page.evalJs(`(() => { const e = document.querySelector('[contenteditable="true"], textarea'); if (!e) return null; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + 40, y: r.y + r.height / 2 }) })()`, 4000)).val
  if (typeof pos !== 'string') return false
  const { x, y } = JSON.parse(pos)
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
  await sleep(300)
  await page.send('Input.insertText', { text })
  await sleep(300)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  return (await waitFor(page, `document.body.innerText.indexOf(${JSON.stringify(text)}) >= 0`, 20000)) !== null
}

/**
 * Have every page of the Settings menu drawn. The menu is an accordion (one group open at a time), and a check that reaches a page by its cell with a
 * real mouse needs the cell drawn: `data-kb-all-pages` on <html> shows them all. The flag lives in the throw-away browser's page only: nothing of the
 * person's DSH changes. Resolves `true` once the flag is set (a menu without groups, an older core plugin, ignores it).
 */
export async function showAllSettingsPages(page) {
  await page.evalJs(`document.documentElement.setAttribute('data-kb-all-pages', '1')`, 4000)
  return true
}

/** Open DSH's Settings dialog; resolves `true` once its navigation cells are there.
 *  The signed-in user's DSH has an account chip (« My workspace ») that leads to it; a fresh instance (the
 *  sandbox) has no account, so the dialog opens from the settings trigger of the sidebar instead. */
export async function openSettings(page, opts = {}) {
  const minCells = opts.minCells === undefined ? 3 : opts.minCells
  const chipJs = `(() => { const e = [...document.querySelectorAll('button')].find((x) => ['Team', 'My workspace'].includes(x.getAttribute('aria-label')) || /Switch team|Switch workspace|^MW|^PE/.test((x.textContent || '').trim())); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })()`
  const click = async (x, y) => { for (const t of ['mouseMoved', 'mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type: t, x, y, button: 'left', clickCount: 1 }) }
  for (let attempt = 1; attempt <= (opts.tries || 4); attempt += 1) {
    await waitFor(page, `document.readyState === 'complete'`, 15000)
    await sleep(1500)
    const chip = (await page.evalJs(chipJs, 4000)).val
    const trigger = () => page.evalJs(`(() => { const b = document.querySelector('[class*="settingsArea"] button[class*="trigger"]'); if (b) b.click() })()`, 4000)
    if (opts.timing) opts.timing.pressedAt = Date.now() // a timing is taken from the press, not from the waits before it
    if (chip) { await click(chip.x, chip.y); await sleep(1000); await clickText(page, 'Settings') }
    else await trigger()
    let cells = await waitFor(page, `document.querySelectorAll('[class*="navCell"]').length > ${minCells}`, 6000)
    // On a phone the account chip sits in the closed drawer, off screen: a press on it opens nothing. The sidebar's own trigger is then pressed.
    if (cells === null && chip) { await trigger(); cells = await waitFor(page, `document.querySelectorAll('[class*="navCell"]').length > ${minCells}`, 6000) }
    if (cells !== null) {
      if (opts.timing) opts.timing.shownAt = Date.now()
      if (opts.fold !== 'keep') await showAllSettingsPages(page) // `fold: 'keep'`: the check is about the accordion itself
      return true
    }
    await page.send('Page.reload', { ignoreCache: true })
    await sleep(3500)
  }
  return false
}

/**
 * Press a cell of DSH's Settings navigation and wait for the page it opens. Plugins retitle and add cells a moment after the dialog opens, and a busy
 * machine only makes that moment longer, so a check never reads the menu once after a fixed delay: the cell is awaited (`cellMs`), pressed, and the page is
 * awaited by `opts.marker` (a JS expression that turns truthy when the page is drawn); when the marker never comes (the press landed on a cell that was
 * about to be redrawn) the cell is pressed again, `opts.tries` times in all. Without a marker it resolves once the cell was pressed and `settleMs` passed.
 * `label` is the first line of the cell's text, or a RegExp tested against it. Resolves `true` when the page is there.
 */
export async function goToSettingsPage(page, label, opts = {}) {
  const test = label instanceof RegExp ? `new RegExp(${JSON.stringify(label.source)}, ${JSON.stringify(label.flags)}).test(first)` : `first === ${JSON.stringify(String(label))}`
  const press = `(() => { const b = Array.from(document.querySelectorAll('button[class*="navCell"]')).find((x) => { const first = (x.innerText || '').trim().split('\\n')[0]; return ${test} }); if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true })()`
  for (let attempt = 0; attempt < (opts.tries || 3); attempt += 1) {
    if ((await waitFor(page, press, opts.cellMs || 10000)) === null) continue
    if (opts.marker === undefined) { await sleep(opts.settleMs === undefined ? 600 : opts.settleMs); return true }
    if ((await waitFor(page, opts.marker, opts.markerMs || 8000)) !== null) return true
  }
  return false
}

/** Settings › Theme opens on the twelve themes; the editor (the studio and what is folded under it) is behind « Personnaliser ». Asks for it with the window event the
 *  settings search sends, and waits until it is drawn. Resolves true when it is. */
export async function openThemeEditor(page) {
  return (await waitFor(page, `(() => { if (document.querySelector('.kbth-page')) return true; if (document.querySelector('[data-kb="theme-hub"]')) window.dispatchEvent(new CustomEvent('kb-theme-editor')); return false })()`, 15000)) !== null
}

/** The editor opens on its simple view (the look studio); the editor of the nine tabs, with the mode cards, the shipped themes and the tabs, sits folded under it.
 *  Opens both and waits until the tabs are drawn, so a script can reach them. Resolves true when they are. */
export async function openThemeAdvanced(page) {
  await openThemeEditor(page)
  await page.evalJs(`(() => { const d = document.querySelector('[data-kb="theme-classic"]'); if (d && !d.open) { d.open = true; d.dispatchEvent(new Event('toggle')) } })()`, 5000)
  return (await waitFor(page, `(() => { const d = document.querySelector('[data-kb="theme-classic"]'); const t = d && d.querySelector('.kbth-adv-tab'); return !!d && d.open && !!t && t.getBoundingClientRect().width > 0 })()`, 8000)) !== null
}


/**
 * Serve the working tree's `file` in place of the browser half of plugin `id` in the page's combined /plugins/??…
 * bundle (the response is rewritten in this throw-away browser; nothing on disk or on the server changes). The page
 * must be reloaded for it to apply. Returns `{ swapped }`, a live counter: 0 after a reload means the bundle did not
 * hold the plugin's text where expected (the check then runs on what is deployed, and must say so).
 */
export async function swapPluginClient(page, id, file) {
  const mine = readFileSync(file, 'utf8')
  const open = 'window.__ModuleLoader__.load({'
  const mineAt = mine.indexOf(open)
  const state = { swapped: 0 }
  if (mineAt < 0) return state
  const text = mine.slice(mineAt).replace(/\s+$/, '')
  page.on('Fetch.requestPaused', async (p) => {
    try {
      if (p.responseStatusCode !== 200) { await page.send('Fetch.continueRequest', { requestId: p.requestId }); return }
      const got = (await page.send('Fetch.getResponseBody', { requestId: p.requestId })).result || {}
      if (typeof got.body !== 'string') { await page.send('Fetch.continueRequest', { requestId: p.requestId }); return }
      const raw = got.base64Encoded ? Buffer.from(got.body, 'base64').toString('utf8') : got.body
      const at = raw.indexOf("id: '" + id + "'")
      const start = at < 0 ? -1 : raw.lastIndexOf(open, at)
      const end = at < 0 ? -1 : raw.indexOf('\n})', at)
      if (start < 0 || end < 0) { await page.send('Fetch.continueRequest', { requestId: p.requestId }); return }
      const out = raw.slice(0, start) + text + raw.slice(end + 3)
      const headers = (p.responseHeaders || []).filter((h) => !/^(content-length|content-encoding|etag)$/i.test(h.name))
      state.swapped += 1
      await page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: headers, body: Buffer.from(out, 'utf8').toString('base64') })
    } catch (e) { try { await page.send('Fetch.continueRequest', { requestId: p.requestId }) } catch (e2) { /* gone */ } }
  })
  // a bundle served from the HTTP cache never reaches the response stage: the page must go to the network
  await page.send('Network.enable', {})
  await page.send('Network.setCacheDisabled', { cacheDisabled: true })
  await page.send('Fetch.enable', { patterns: [{ urlPattern: '*plugins/??*', requestStage: 'Response' }] })
  return state
}
