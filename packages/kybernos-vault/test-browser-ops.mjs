// Lot 4, sub-steps 1-4 together as Hands serves them: the browser operations of the owner channel (start, sign in through the one-use ledger, sign in by hand and save, hide, forget),
// on a real Chrome and two local fixture sites, with a « model » client attached through the relay's URL like Browser Use would be.
//   node packages/kybernos-vault/test-browser-ops.mjs
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandsServer, PROFILES, LONG_OPS } from './hands-server.mjs'
import { BROWSER_OPS } from './hands-ops-browser.mjs'
import { fileKeyStore } from './key-store.mjs'
import { findChrome } from './browser-chrome.mjs'
import { startFixtures } from './lib-browser-fixtures.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500)))
  if (!cond) failed += 1
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const SECRET = 'Op-' + Math.random().toString(36).slice(2, 10) + '-Q7'

console.log('who may ask')
{
  ok('every browser operation is in the owner profile and in none of the agent\'s', BROWSER_OPS.every((o) => PROFILES.owner.has(o) && !PROFILES.agent.has(o)))
  ok('all of them but the status are long operations (served beside the others)', BROWSER_OPS.filter((o) => o !== 'browserStatus').every((o) => LONG_OPS.includes(o)) && !LONG_OPS.includes('browserStatus'))
}

const dir = mkdtempSync(join(tmpdir(), 'kbo-'))
const make = (browser) => createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), browser })
const ask = (handle, op, params = {}, profile = 'owner') => handle({ id: 1, op, params }, profile)

console.log('no Chrome: said plainly, and the ledger says nothing was entered')
{
  const handle = make({ supervisor: { find: () => null } })
  const e = (await ask(handle, 'add', { kind: 'login', name: 'Site', origin: 'http://127.0.0.1:9', secret: { username: 'u', password: 'p' } })).result
  const r = await ask(handle, 'browserSignin', { entryId: e.id, useId: 'use-no-chrome-1' })
  ok('browserSignin says no_chrome in words', r.ok === false && r.error.code === 'no_chrome' && /Install Google Chrome/.test(r.error.message), r)
  ok('the use ends as not_entered', (await ask(handle, 'usesGet', { id: 'use-no-chrome-1' })).result.status === 'not_entered')
  const st = (await ask(handle, 'browserStatus')).result
  ok('the status says no Chrome was found and starts nothing', st.chrome.found === false && st.state === 'failed' && st.reasonCode === 'no_chrome', st)
  ok('the agent channel refuses every browser operation', (await ask(handle, 'browserStatus', {}, 'agent')).error.code === 'not_allowed' && (await ask(handle, 'browserSignin', { entryId: e.id, useId: 'use-agent-0001' }, 'agent')).error.code === 'not_allowed')
  await ask(handle, 'browserStop')
}

if (findChrome() === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-ops.mjs did not run')
  rmSync(dir, { recursive: true, force: true })
  console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
  process.exit(failed === 0 ? 0 : 1)
}

const fx = await startFixtures()
let service = null
// `--headless=new` in `extra` keeps the « headed » owner window invisible on a test machine (and works where there is no display).
const handle = make({ proxy: { allow: ['127.0.0.1:' + fx.pa, 'localhost:' + fx.pb] }, supervisor: { extra: ['--headless=new'] }, expose: (s) => { service = s } })
let model = null
try {
  const login = (await ask(handle, 'add', { kind: 'login', name: 'Demo A', origin: fx.a, secret: { username: 'ada', password: SECRET } })).result
  const other = (await ask(handle, 'add', { kind: 'login', name: 'Other', origin: 'https://other.example', secret: { username: 'x', password: 'y' } })).result
  const key = (await ask(handle, 'apikey' === 'x' ? 'list' : 'add', { kind: 'apikey', name: 'Key', origin: fx.a, secret: { value: 'k-123456789' } })).result
  const before = (await ask(handle, 'browserStatus')).result
  ok('before anything: stopped, no profile folder, Chrome found', before.state === 'stopped' && before.profile === false && before.chrome.found === true && before.relay.connected === false, before)

  console.log('start')
  const s1 = (await ask(handle, 'browserStart')).result
  ok('it starts headless and gives the relay URL (to the owner channel)', s1.state === 'running' && s1.headed === false && /^ws:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{30,}$/.test(s1.relayUrl), s1)
  const s1b = (await ask(handle, 'browserStart')).result
  ok('starting again changes nothing (same browser, same URL)', s1b.relayUrl === s1.relayUrl)
  const status = (await ask(handle, 'browserStatus')).result
  ok('the status says what runs, and holds no URL or token', status.state === 'running' && status.profile === true && !JSON.stringify(status).includes('ws://') && !/relayUrl/.test(JSON.stringify(status)), status)

  // the model's side: a Playwright-like client on the relay, opening a page on site A
  const WebSocketCtor = globalThis.WebSocket
  const connect = (url) => new Promise((resolve, reject) => {
    const ws = new WebSocketCtor(url)
    const c = { ws, got: [], waiters: [] }
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); c.got.push(m); for (const w of [...c.waiters]) if (w.pred(m)) { c.waiters.splice(c.waiters.indexOf(w), 1); clearTimeout(w.t); w.ok(m) } }
    ws.onopen = () => resolve(c); ws.onerror = () => reject(new Error('ws'))
    c.wait = (pred, ms = 6000) => new Promise((o, n) => { const h = c.got.find(pred); if (h) return o(h); const w = { pred, ok: o, t: setTimeout(() => n(new Error('timeout')), ms) }; c.waiters.push(w) })
    let n = 0
    c.call = (method, params = {}, sessionId) => { const id = ++n; ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); return c.wait((m) => m.id === id) }
    return c
  })
  model = await connect(s1.relayUrl)
  await model.call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
  const open = async (url) => {
    const { result } = await model.call('Target.createTarget', { url: 'about:blank' })
    const att = await model.wait((m) => m.method === 'Target.attachedToTarget' && m.params.targetInfo.targetId === result.targetId)
    const sid = att.params.sessionId
    await model.call('Page.enable', {}, sid); await model.call('Network.enable', {}, sid); await model.call('Runtime.enable', {}, sid)
    await model.call('Page.navigate', { url }, sid)
    await model.wait((m) => m.sessionId === sid && m.method === 'Page.loadEventFired')
    return { sid, targetId: result.targetId }
  }
  const evalM = async (sid, expression) => (await model.call('Runtime.evaluate', { expression, returnByValue: true }, sid)).result.result.value

  console.log('sign in through the ledger')
  let page = await open(fx.a + '/login')
  const mark = model.got.length
  const r = await ask(handle, 'browserSignin', { entryId: login.id, useId: 'use-signin-0001', task: 'task-1#1' })
  ok('the answer is the verdict and nothing else', r.ok === true && Object.keys(r.result).sort().join() === 'documentChanged,finalOrigin,navigated,note,stage' && r.result.navigated === true && r.result.finalOrigin === fx.a, r)
  ok('it holds neither the password nor the user name', !JSON.stringify(r).includes(SECRET) && !JSON.stringify(r).includes('ada'))
  ok('the site received the login (a native POST)', fx.stats.postsA.at(-1).body.includes('pw=' + encodeURIComponent(SECRET)) && fx.stats.postsA.at(-1).body.includes('user=ada'))
  ok('the browser is signed in, as the model\'s own view of the page shows', (await evalM(page.sid, "document.getElementById('who').textContent")) === 'Signed in as demo')
  const seen = JSON.stringify(model.got.slice(mark))
  ok('the model\'s client was told nothing that holds the password, a POST body or the cookie', !seen.includes(SECRET) && !seen.includes('pw=') && !seen.includes('sid=S1'), seen.length)
  const use = (await ask(handle, 'usesGet', { id: 'use-signin-0001' })).result
  ok('the one-use ledger says submitted, for this entry and site', use.status === 'submitted' && use.kind === 'signin' && use.itemId === login.id && use.origin === fx.a && use.task === 'task-1#1', use)
  const act = (await ask(handle, 'activity', { limit: 20 })).result
  ok('the activity log has a use line and a sign-in line, and no value anywhere', act.some((a) => a.action === 'use' && /sign in/.test(a.purpose)) && act.some((a) => a.action === 'signin' && a.itemId === login.id) && !JSON.stringify(act).includes(SECRET))
  const again = await ask(handle, 'browserSignin', { entryId: login.id, useId: 'use-signin-0001' })
  ok('the same use id again is refused (never replayed), and nothing more was posted', again.ok === false && again.error.code === 'already_used' && fx.stats.postsA.length === 1, again)

  console.log('refusals before anything is typed end as not_entered')
  const posts = fx.stats.postsA.length
  const cases = [
    ['an entry saved for a site that has no open page', { entryId: other.id, useId: 'use-other-0001' }, 'no_page'],
    ['an address that is not the entry\'s site', { entryId: login.id, useId: 'use-url-00001', url: 'https://evil.example/login' }, 'origin_not_allowed'],
    ['an entry that is not a login', { entryId: key.id, useId: 'use-key-000001' }, 'not_a_login'],
    ['an entry that does not exist', { entryId: 'nope', useId: 'use-nope-00001' }, 'no_entry']
  ]
  for (const [label, p, code] of cases) {
    const x = await ask(handle, 'browserSignin', p)
    const st = (await ask(handle, 'usesGet', { id: p.useId })).result
    ok(label + ' -> ' + code + ', not_entered', x.ok === false && x.error.code === code && st.status === 'not_entered', { x, st })
  }
  await model.call('Target.closeTarget', { targetId: page.targetId })
  await sleep(300)
  const noPage = await ask(handle, 'browserSignin', { entryId: login.id, useId: 'use-nopage-001' })
  ok('no page open for the site -> no_page, not_entered', noPage.ok === false && noPage.error.code === 'no_page' && (await ask(handle, 'usesGet', { id: 'use-nopage-001' })).result.status === 'not_entered', noPage)
  page = await open(fx.a + '/spa')
  const spa = await ask(handle, 'browserSignin', { entryId: login.id, useId: 'use-spa-00001' })
  ok('a login with no form -> no_form with the plain sentence, not_entered', spa.ok === false && spa.error.code === 'no_form' && /own scripts/.test(spa.error.message) && (await ask(handle, 'usesGet', { id: 'use-spa-00001' })).result.status === 'not_entered', spa)
  ok('none of these posted anything', fx.stats.postsA.length === posts)
  const spaAct = (await ask(handle, 'activity', { limit: 50 })).result
  ok('and none of them opened the secret (no use line for them)', spaAct.filter((a) => a.action === 'use').length === 1)
  await model.call('Target.closeTarget', { targetId: page.targetId })

  console.log('with an address: the page is opened for the entry')
  const viaUrl = await ask(handle, 'browserSignin', { entryId: login.id, useId: 'use-viaurl-001', url: fx.a + '/login' })
  ok('a new page is opened on the address and the login is sent', viaUrl.ok === true && viaUrl.result.navigated === true && fx.stats.postsA.length === posts + 1, viaUrl)

  console.log('sign in by hand, then save (the owner types in the window; the model is held)')
  const win = (await ask(handle, 'browserOwnerOpen', { url: fx.a + '/login', task: 'task-2#1', reason: 'the site asks for a code' })).result
  ok('the window opens on the site and the model is held', win.opened === true && win.origin === fx.a && (await ask(handle, 'browserStatus')).result.relay.held === true && (await ask(handle, 'browserStatus')).result.ownerWindow === true, win)
  ok('opening it restarted the browser in the other mode, with a new relay URL', (await ask(handle, 'browserStatus')).result.headed === true && model.ws.readyState !== 1 /* closed: the driver reconnects to the new URL */)
  const url2 = (await ask(handle, 'browserStart', { headed: true })).result.relayUrl
  ok('the URL is not the old one (a new token for a new browser)', url2 !== s1.relayUrl)
  const nothing = await ask(handle, 'browserOwnerSave', { name: 'Typed' })
  ok('saving before anything is typed says so', nothing.ok === false && nothing.error.code === 'nothing_typed', nothing)
  // the owner types (what a person does in the window)
  const cdp = service.supervisor.cdp
  const targets = (await cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page' && t.url.startsWith(fx.a + '/login'))
  const sid = (await cdp.send('Target.attachToTarget', { targetId: targets.at(-1).targetId, flatten: true })).sessionId
  const typed = 'Typed-' + Math.random().toString(36).slice(2, 8)
  await cdp.send('Runtime.evaluate', { expression: `document.getElementById('user').focus()` }, sid)
  await cdp.send('Input.insertText', { text: 'grace' }, sid)
  await cdp.send('Runtime.evaluate', { expression: `document.getElementById('pw').focus()` }, sid)
  await cdp.send('Input.insertText', { text: typed }, sid)
  const saved = await ask(handle, 'browserOwnerSave', { name: 'Grace at A' })
  ok('what was typed is saved as a login (name, site; no value in the answer)', saved.ok === true && saved.result.saved === true && saved.result.entry.name === 'Grace at A' && saved.result.entry.origins[0] === fx.a && !JSON.stringify(saved).includes(typed), saved)
  const rev = (await ask(handle, 'reveal', { id: saved.result.entry.id })).result
  ok('the vault holds exactly what the owner typed (checked with the owner\'s own reveal)', rev.secret.username === 'grace' && rev.secret.password === typed, rev)
  const dup = await ask(handle, 'browserOwnerSave', { name: 'Again' })
  ok('saving the same thing again is recognised, not duplicated', dup.ok === true && dup.result.saved === false && dup.result.duplicate === true, dup)
  const done = await ask(handle, 'browserOwnerDone')
  ok('done releases the model and closes the window\'s hold', done.ok === true && (await ask(handle, 'browserStatus')).result.relay.held === false && (await ask(handle, 'browserStatus')).result.ownerWindow === false)
  const act2 = (await ask(handle, 'activity', { limit: 50 })).result
  ok('the log has the hand sign-in, its end and the save, and not the typed password', act2.some((a) => a.action === 'signin_self' && a.reason === 'the site asks for a code') && act2.some((a) => a.action === 'signin_self_done') && act2.some((a) => a.action === 'add') && !JSON.stringify(act2).includes(typed))
  ok('a save with no window is refused', (await ask(handle, 'browserOwnerSave', { name: 'x' })).error.code === 'no_window')
  ok('hide answers even when nothing can be minimised', (await ask(handle, 'browserHide')).result.hidden === true)

  console.log('forget')
  const f = await ask(handle, 'browserForget')
  ok('forgetting stops the browser and deletes its profile folder', f.result.forgotten === true && !existsSync(join(dir, 'browser', 'profile')) && (await ask(handle, 'browserStatus')).result.state === 'stopped')
  ok('the vault entries are untouched', (await ask(handle, 'list')).result.length >= 4)
  const logText = (() => { try { return readFileSync(join(dir, 'browser', 'chrome.log'), 'utf8') } catch (e) { return '' } })()
  ok('the browser leaves a line each time it ends (how and after how long), and forgetting keeps it', /chrome ended: code=/.test(logText) && /after \d+ ms/.test(logText) && !logText.includes(SECRET), logText.slice(0, 300))
  ok('the status lists the last ends too', Array.isArray((await ask(handle, 'browserStatus')).result.exits))
  ok('the journal says so', (await ask(handle, 'activity', { limit: 5 })).result.some((a) => a.action === 'browser_forget'))
  const fresh = (await ask(handle, 'browserStart')).result
  const p2 = await (async () => {
    model = await connect(fresh.relayUrl)
    await model.call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
    return open(fx.a + '/account')
  })()
  ok('a browser started again is signed out', (await evalM(p2.sid, "document.getElementById('who').textContent")) === 'Signed out')
} catch (e) {
  ok('the real browser part ran without an error', false, String(e && e.stack ? e.stack : e))
} finally {
  try { model?.ws.close() } catch (e) { /* closed */ }
  await ask(handle, 'browserStop').catch(() => {})
  fx.close()
  rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
