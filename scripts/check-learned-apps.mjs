#!/usr/bin/env node
// « Teach Kaby an app » from end to end: the real Apps page and the real lesson tab in one Chrome, the real routes and Hands of the vault, its own Chrome beside, and a small site of our own.
// Everything a person does is a click or a key in the page: add, look, accept, sign in, show, read again, try, keep, the sheet, a change of the site, the repair. The chat is a stand-in.
//
//   KB_NODE_MODULES=<a node_modules folder with react 18 (its umd files), react-dom and playwright> [KB_OUT=<folder for the pictures>] node scripts/check-learned-apps.mjs
//
// A `check-*`, not a `test-*`: it needs packages this repo does not install, so CI does not run it.
import { createRequire } from 'node:module'
import http from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'

const NM = process.env.KB_NODE_MODULES
if (!NM) { console.log('skipped: set KB_NODE_MODULES to a node_modules folder with react, react-dom and playwright'); process.exit(0) }
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const V = join(root, 'packages', 'kybernos-vault')
const need = createRequire(join(NM, 'noop.js'))
const { chromium } = (() => { try { return need('playwright') } catch (e) { return need('playwright-core') } })()
const { createHandsServer } = await import(join(V, 'hands-server.mjs'))
const { createVaultRoutes } = await import(join(V, 'vault-routes.mjs'))
const { fileKeyStore } = await import(join(V, 'key-store.mjs'))
const { findChrome } = await import(join(V, 'browser-chrome.mjs'))
const { startLumen } = await import(join(root, 'packages', 'kybernos-vault', 'lib-learn-site.mjs'))
const { sessionSource } = await import(join(V, 'session-guard.mjs'))
const { AUTHORITY, SESSION_SECRET, browserHeaders } = await import(join(V, 'lib-session-test.mjs'))
const { CATALOG } = await import(join(root, 'packages', 'kybernos-composio', 'catalog.js'))
const { DSH_TOKENS_CSS } = await import(join(root, 'packages', 'kybernos-sessions', 'dsh-css.js'))
sessionSource.secret = () => SESSION_SECRET

const out = process.env.KB_OUT || mkdtempSync(join(tmpdir(), 'kb-learn-shots-'))
mkdirSync(out, { recursive: true })
let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)?.slice(0, 600))); if (!cond) failed += 1 }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── the vault, for real ──
const site = await startLumen()
const home = mkdtempSync(join(tmpdir(), 'kb-learn-'))
const dir = join(home, 'kybernos', 'vault')
const extra = process.getuid?.() === 0 ? ['--no-sandbox'] : []
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), browser: { proxy: { allow: [site.host, site.other] }, supervisor: { extra } } })
const hands = { gone: false, call: async (op, params = {}) => { const r = await handle({ id: 1, op, params }); if (r.ok !== true) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result } }
const relay = { view: (name, params) => hands.call('view' + name[0].toUpperCase() + name.slice(1), params) }
const routes = createVaultRoutes({ seam: { keySource: () => 'file', hands: async () => hands, browser: relay }, home })
await hands.call('add', { kind: 'login', name: 'Atelier', origins: [site.base], secret: { username: 'atelier@test.fr', password: 'Tr3s-Secret!' } })

// ── the page ──
const piece = (n) => readFileSync(join(root, 'sources', 'kybernos-plugin-client', n), 'utf8')
const icons = /\nconst LUCIDE = \{[\s\S]*?\n\}\n/.exec(piece('03-icons-session-data.js'))?.[0] ?? 'const LUCIDE = {}\n'
const shell = `
const React = window.React, h = React.createElement
const kbe = (en, fr) => (window.LANG === 'en' ? en : fr)
${icons}
const Icon = (name, size) => { const d = LUCIDE[name]; return d ? h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }, d.map((p, i) => h('path', { key: i, d: p }))) : null }
const kbPortal = (n, el) => window.ReactDOM.createPortal(n, el)
const kbOpenSettingsPage = () => {}
const styles = { insert: (css) => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); return () => s.remove() } }
let session = 'chat-1'
const kbCurrentSessionId = () => session
const kbStartChatText = (t) => { session = 'chat-2'; window.SHOW('chat', t) }
const kbChatToast = (t) => { document.title = t }
const tabs = {}
const slots = { inject: (n, f) => { f() }, register: (o, C) => { tabs[o.key] = C; return () => {} } }
const ctx = { effect: (f) => f(), get: (n) => ({ sidebarRightTabs: { register: () => () => {} }, sidebarRight: { openContent: () => window.PANE(tabs['@local/kybernos-plugin/app-lesson']) } })[n] }
`
const page0 = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Kybernos</title><style>${DSH_TOKENS_CSS}
*{box-sizing:border-box}html,body{margin:0;height:100%}body{font:14px/1.5 system-ui,sans-serif;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}button,input,select{font-family:inherit}
/* what the other bundles draw: the main button; Composio itself is not here */.kb8-primary{display:inline-flex;align-items:center;gap:7px;border:0;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}.kb6-headrow{display:flex;justify-content:space-between;align-items:flex-start}#apps .kbcp-err{display:none}#apps{padding:26px 30px;height:100%;overflow:auto}#duo{display:none;height:100%}#duo.on{display:flex}#chat{flex:1;display:flex;flex-direction:column;justify-content:flex-end;padding:22px}#chat p{border:1px solid var(--dsw-alias-border-l2);border-radius:18px;padding:16px;margin:0}
#pane{position:relative;width:58%;border-left:1px solid var(--dsw-alias-border-l1)}@media(max-width:700px){#chat{display:none}#pane{width:100%}/* what the other bundles draw: the main button; Composio itself is not here */.kb8-primary{display:inline-flex;align-items:center;gap:7px;border:0;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}.kb6-headrow{display:flex;justify-content:space-between;align-items:flex-start}#apps .kbcp-err{display:none}#apps{padding:16px}}</style>
<div id=apps></div><div id=duo><div id=chat><p></p></div><div id=pane></div></div>
<script src=/react.js></script><script src=/react-dom.js></script><script>
window.__KB_LANG_RESOLVE__=()=>window.LANG||'fr';let def;window.__ModuleLoader__={load:d=>{def=d}}
window.SHOW=(w,t)=>{apps.style.display=w==='chat'?'none':'';duo.className=w==='chat'?'on':'';if(t)chat.firstChild.textContent=t}
let paneRoot;window.PANE=C=>{paneRoot&&paneRoot.unmount();paneRoot=ReactDOM.createRoot(pane);paneRoot.render(React.createElement(C))}
</script><script src=/composio.js></script><script src=/lesson.js></script><script>
const got={};const cs={insert:css=>{const s=document.createElement('style');s.textContent=css;document.head.append(s);return()=>s.remove()}}
const slots={inject:(n,f)=>{try{f()}catch(e){console.log('slot '+e)}},register:(o,C)=>{got[o.name]=C;return()=>{}}}
const plugin=def.factory(n=>n==='react'?React:n==='react-dom'?ReactDOM:{});const ctx={effect:f=>{try{return f()}catch(e){console.log('effect '+e)}},get:n=>({slots,styles:cs})[n],inject:(a,f)=>{try{f(ctx)}catch(e){}},on:()=>()=>{},logger:console}
;(plugin.apply||plugin.default.apply)(ctx);window.GOT=got;ReactDOM.createRoot(apps).render(React.createElement(plugin.composio.page))
</script>`
const files = { '/': ['text/html', page0], '/kybernos/composio/catalog': ['application/json', JSON.stringify(CATALOG)], '/react.js': ['text/javascript', readFileSync(join(NM, 'react/umd/react.development.js'))], '/react-dom.js': ['text/javascript', readFileSync(join(NM, 'react-dom/umd/react-dom.development.js'))],
  '/composio.js': ['text/javascript', readFileSync(join(root, 'packages/kybernos-composio/client.js'))], '/lesson.js': ['text/javascript', ';(() => {' + shell + piece('25d-live-browser.js').replace(/ctx\.effect\(\(\) => \{(?![\s\S]*styles\.insert)/, 'ctx.effect(() => {') + piece('25e-app-lesson.js') + '})()'] }
const calls = []
const web = http.createServer(async (req, res) => {
  const p = req.url.split('?')[0]
  if (Object.hasOwn(files, p)) { res.writeHead(200, { 'content-type': files[p][0] + '; charset=utf-8' }); return res.end(files[p][1]) }
  let body = ''; for await (const c of req) body += c
  const r = Object.hasOwn(routes, p) ? routes[p] : undefined
  if (r === undefined) { res.writeHead(404); return res.end('{}') }
  const inner = Object.assign(Readable.from(body === '' ? [] : [Buffer.from(body)]), { method: req.method, url: req.url, headers: { ...browserHeaders(), host: AUTHORITY, ...(body === '' ? {} : { 'content-type': 'application/json' }) }, socket: { localPort: 3080 } })
  await r.handle(inner, { writeHead: (s, hd) => { res.told = s; res.writeHead(s, hd) }, end: (t) => { if (res.told !== 200) calls.push([p, res.told, String(t).slice(0, 160)]); res.end(t) } })
})
await new Promise((r) => web.listen(0, '127.0.0.1', r))

const browser = await chromium.launch({ executablePath: findChrome() ?? undefined, args: extra })
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } })
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  page.setDefaultTimeout(6_000)
  const kb = (n) => page.locator('[data-kb="' + n + '"]')
  const shot = async (n) => {
    await page.evaluate(() => document.body.removeAttribute('data-ds-dark-theme')); await sleep(120); await page.screenshot({ path: join(out, n + '-clair.png') })
    await page.evaluate(() => { document.body.setAttribute('data-ds-dark-theme', 'dark'); document.documentElement.style.colorScheme = 'dark' }); await sleep(120); await page.screenshot({ path: join(out, n + '-sombre.png') })
    await page.evaluate(() => { document.body.removeAttribute('data-ds-dark-theme'); document.documentElement.style.colorScheme = '' })
  }
  await page.goto('http://127.0.0.1:' + web.address().port + '/')
  console.log('add')
  await kb('connector-create').click()
  await kb('add-learn').waitFor(); await shot('1-ajouter')
  await kb('add-learn').click()
  await page.fill('#kbcp-ln-url', 'www.notion.so'); await kb('learn-look').click()
  await kb('learn-known').waitFor(); ok('an app of the catalogue is connected, not shown', true)
  // The window asks for https; this site of ours is on this computer, so its address is given whole.
  await page.fill('#kbcp-ln-url', site.base + '/'); await kb('learn-look').click()
  await kb('learn-ways').waitFor()
  ok('the terms forbid it: the risk is told, with the sentence, and nothing is blocked', /robot/.test(await page.locator('.kbla-quote').innerText()) && await kb('learn-go').isDisabled())
  await kb('learn-right').check(); await shot('2-risque')
  await kb('learn-go').click()

  console.log('show')
  await page.locator('[data-kb="lesson"][data-stage="open"] img').first().waitFor().catch(() => {})
  await kb('lesson-goal').waitFor()
  ok('a chat with a sentence, not sent, beside the page', /Je t’apprends « Comptoir Lumen »/.test(await page.locator('#chat').innerText()), await page.locator('#chat').innerText())
  await page.getByRole('button', { name: /Atelier/ }).waitFor(); await sleep(500); await shot('3-connexion')
  await page.getByRole('button', { name: /Atelier/ }).click()
  await page.getByRole('button', { name: /Atelier/ }).and(page.locator(':not([disabled])')).waitFor()
  await sleep(700)
  await page.fill('[data-kb="lesson-goal"]', 'Lire mes commandes'); await kb('lesson-record').click()
  await page.locator('[data-stage="record"]').waitFor(); await sleep(400)
  const at = async (x, y) => { // a point of the site, through the picture
    const v = page.locator('.kblv-screen').first(); const b = await v.boundingBox()
    await page.mouse.click(b.x + x, b.y + y)
  }
  await at(60, 32); await sleep(700)
  await shot('4a-liste')
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter')
  const option = page.getByText('Décembre', { exact: true }); if (await option.count() > 0) await option.first().click()
  await kb('lesson-steps').waitFor(); await sleep(500)
  ok('what is noted, in the words of the page', /Mois/.test(await kb('lesson-steps').innerText()), await kb('lesson-steps').innerText())
  await shot('4-montrer')
  await kb('lesson-done').click(); await kb('lesson-review').waitFor()
  ok('nothing is kept before a try', await kb('lesson-keep').isDisabled())
  await kb('lesson-try').click(); await kb('lesson-result').waitFor()
  ok('the answer of the site, for real', /LU-11/.test(await kb('lesson-result').innerText()))
  await kb('lesson-result').scrollIntoViewIfNeeded(); await shot('5-relire')
  await kb('lesson-keep').click(); await kb('lesson-kept').waitFor(); await shot('6-garde')

  console.log('an order: held, never sent')
  const go = async (path) => { const s = await hands.call('learnState'); await hands.call('viewAct', { id: s.view, acts: [{ do: 'open', url: site.base + path }] }); await sleep(900) }
  await go('/new')
  await page.fill('[data-kb="lesson-goal"]', 'Passer une commande'); await kb('lesson-record').click(); await page.locator('[data-stage="record"]').waitFor(); await sleep(300)
  const orders = () => site.orders.filter((o) => typeof o === 'object').length
  await at(60, 32); await page.keyboard.type('AMP-E27'); await at(60, 82); await page.keyboard.type('12')
  for (const y of [132, 182, 232]) { if (await kb('lesson-held').count() === 0) { await at(60, y); await sleep(500) } }
  await kb('lesson-held').waitFor(); ok('held in the browser', orders() === 0, site.orders); await shot('7-retenu')
  await kb('lesson-hold').click(); await sleep(300); await kb('lesson-done').click(); await kb('lesson-review').waitFor()
  await kb('lesson-try').click(); await kb('lesson-result').waitFor(); await shot('8-relire-ecriture')
  ok('tried without sending', orders() === 0 && /Rien n’est parti/.test(await kb('lesson-result').innerText()))
  await kb('lesson-keep').click(); await kb('lesson-kept').waitFor()
  await page.getByRole('button', { name: 'Terminer', exact: true }).click(); await kb('lesson-off').waitFor()

  console.log('the sheet')
  await page.evaluate(() => window.SHOW('apps')); await kb('subtab-yours').click(); await kb('learned-card').waitFor(); await shot('9-carte')
  await kb('learned-card').click(); await kb('learned-sheet').waitFor()
  ok('two actions, one that changes data', await kb('learned-action').count() === 2 && /Écriture/.test(await kb('learned-sheet').innerText()))
  await kb('learned-try').first().click(); await page.locator('.kbla-try input').fill('2026-12'); await kb('learned-run').click(); await page.locator('.kbla-scroll td').first().waitFor(); await shot('10-fiche')
  for (const [t, n] of [['rules', '11-regles'], ['uses', '12-utilisations'], ['access', '13-acces']]) { await kb('learned-tab-' + t).click(); await sleep(400); await shot(n) }
  await kb('learned-tab-rules').click()
  await page.locator('.kbla-row .kbcp-switch').first().click(); await sleep(400)
  ok('the form of a value is told, not the value', (await hands.call('learnedList')).apps[0].actions[0].args[0].like === 'YYYY-MM')
  ok('a rule is saved', (await hands.call('learnedList')).apps[0].unattended === false)

  console.log('the site changes')
  site.version = 2
  await kb('learned-tab-actions').click(); await kb('learned-try').first().click(); if (await kb('learned-run').count() === 0) await kb('learned-try').first().click()
  await page.locator('.kbla-try input').fill('2026-12'); await kb('learned-run').click(); await kb('learned-changed').waitFor(); await shot('14-a-revoir')
  await kb('learned-repair').click(); await kb('learned-retry').waitFor({ timeout: 20_000 }); await page.locator('.kbla-try input').last().fill('2026-12'); await kb('learned-retry').click(); await kb('learned-usenew').waitFor(); await shot('15-reparer')
  await kb('learned-usenew').click(); await sleep(600)
  ok('learned again, the version before is kept', await page.getByText('Revenir à la version d’avant').count() === 1)
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(200); await shot('16-telephone')
  ok('nothing overflows on a phone', await page.evaluate(() => { const m = document.querySelector('.kb7-modal'); return document.documentElement.scrollWidth <= innerWidth && m.scrollWidth <= m.clientWidth + 1 }))
  await page.setViewportSize({ width: 1360, height: 860 })
  await kb('learned-tab-access').click(); await kb('learned-remove').click(); await kb('learned-remove').click(); await sleep(500)
  ok('removed', (await hands.call('learnedList')).apps.length === 0 && await kb('learned-card').count() === 0)
  ok('no error in the page', errors.length === 0, errors)
} catch (e) { failed += 1; console.log('  ✗ ' + String(e).slice(0, 700), errors, calls.slice(-5)); try { await browser.contexts()[0].pages()[0].screenshot({ path: join(out, 'fail.png') }) } catch (x) { /* gone */ } }
await browser.close()
try { await hands.call('learnStop') } catch (e) { /* over */ }
web.close(); web.closeAllConnections(); site.close(); rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
console.log(failed === 0 ? '\nLearned apps, end to end: all good. Pictures: ' + out : '\n' + failed + ' failed. Pictures: ' + out)
process.exit(failed === 0 ? 0 : 1)
