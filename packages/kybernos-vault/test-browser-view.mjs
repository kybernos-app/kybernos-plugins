// The live view of the dedicated browser (hands-ops-view.mjs) as Hands serves it, on a real Chrome and a local site that refuses to be framed: pictures, mouse, keyboard, lists, dialogs,
// new tabs, copy; what the assistant is never told (the person's pages) and what the person is never shown (a private step).
//   node packages/kybernos-vault/test-browser-view.mjs
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandsServer, LONG_OPS, PROFILES } from './hands-server.mjs'
import { VIEW_OPS } from './hands-ops-view.mjs'
import { createRelay } from './browser-relay.mjs'
import { fileKeyStore } from './key-store.mjs'
import { findChrome } from './browser-chrome.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + String(JSON.stringify(detail)).slice(0, 400)))
  if (!cond) failed += 1
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('who may ask')
ok('the owner channel only, and beside the others', VIEW_OPS.every((o) => PROFILES.owner.has(o) && !PROFILES.agent.has(o) && LONG_OPS.includes(o)))

console.log('the relay: a page of the person, over a scripted Chrome')
{
  const relay = createRelay({ holdWaitMs: 10 })
  const chrome = { sent: [], onmessage: null, close () {}, send (text) { const m = JSON.parse(text); chrome.sent.push(m); chrome.onsend?.(m) } }
  const emit = (m) => chrome.onmessage(JSON.stringify(m))
  relay.connectPipe(chrome)
  const { url } = await relay.listen()
  const ws = new WebSocket(url)
  const got = []
  ws.onmessage = (e) => got.push(JSON.parse(String(e.data)))
  await new Promise((r) => { ws.onopen = r })
  let n = 0
  const call = async (method, params = {}) => { const id = ++n; ws.send(JSON.stringify({ id, method, params })); for (let i = 0; i < 60; i++) { const m = got.find((x) => x.id === id); if (m) return m; await sleep(10) } return null }
  const info = (targetId, openerId) => ({ targetId, type: 'page', url: 'https://p.test/', ...(openerId ? { openerId } : {}) })
  const attached = (sessionId, targetInfo) => emit({ method: 'Target.attachedToTarget', params: { sessionId, targetInfo, waitingForDebugger: true } })
  chrome.onsend = (m) => {
    if (m.method === 'Target.createTarget') { // Chrome announces a page before it answers the call that made it
      emit({ method: 'Target.targetCreated', params: { targetInfo: info('MINE') } })
      attached('S-auto', info('MINE'))
      attached('S-other', info('THEIRS'))
      emit({ id: m.id, result: { targetId: 'MINE' } })
    } else if (m.method === 'Target.getTargets') emit({ id: m.id, result: { targetInfos: [info('MINE'), info('THEIRS'), info('POPUP', 'MINE')] } })
    else emit({ id: m.id, result: {} })
  }
  await call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })
  ok('it is created', await relay.createHidden({ url: 'about:blank' }) === 'MINE')
  await sleep(40)
  ok('the assistant is told of the other page that came at the same moment, never of this one', got.some((m) => m.params?.targetInfo?.targetId === 'THEIRS') && !JSON.stringify(got).includes('MINE'), got)
  ok('and the hidden page is let run, then left', chrome.sent.some((m) => m.method === 'Runtime.runIfWaitingForDebugger' && m.sessionId === 'S-auto') && chrome.sent.some((m) => m.method === 'Target.detachFromTarget' && m.params.sessionId === 'S-auto'))
  ok('the list leaves it out, with the page it opened', JSON.stringify((await call('Target.getTargets')).result.targetInfos.map((t) => t.targetId)) === '["THEIRS"]')
  for (const m of ['Target.attachToTarget', 'Target.closeTarget', 'Target.getTargetInfo', 'Target.activateTarget']) ok(m + ' on it: no such target', (await call(m, { targetId: 'MINE' })).error !== undefined)
  attached('S-pop', info('POPUP2', 'MINE'))
  await sleep(20)
  ok('a page it opens is hidden the same way', !JSON.stringify(got).includes('POPUP2'))
  relay.yieldTo(150)
  const sentBefore = chrome.sent.length
  const waiting = call('Browser.getVersion')
  await sleep(60)
  ok('while the person acts the assistant\'s calls wait, and that is not a private step', chrome.sent.length === sentBefore && relay.held === false)
  ok('then they are sent', (await waiting)?.result !== undefined)
  await relay.hold(5000)
  relay.yieldTo(30)
  const kept = call('Browser.getVersion')
  await sleep(120)
  ok('the end of the person\'s turn never ends a private step', !got.some((m) => m.id === n) && relay.held === true)
  relay.release()
  ok('its own end does', (await kept)?.result !== undefined)
  ws.close(); relay.close()
}

if (findChrome() === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-view.mjs did not run')
  console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
  process.exit(failed === 0 ? 0 : 1)
}

const PAGES = {
  '/': '<title>Home</title><style>body{margin:0;height:3000px}a,button,input,select{position:absolute;left:0;width:200px;height:40px;font-size:20px}</style>' +
    '<input id=t style="top:0"><select id=s style="top:50px"><option>One<option>Two<option disabled>Off</select><button style="top:100px" onclick="confirm(\'Sure?\')?document.title=\'Yes\':document.title=\'No\'">Ask</button>' +
    '<a style="top:150px" href="/next">Next</a><a style="top:200px" href="/tab" target="_blank">New tab</a><input type=password id=p style="top:250px"><input type=file style="top:300px">' +
    '<script>s.onchange=()=>{document.title="Picked "+s.value};t.oninput=()=>{document.title="Typed "+t.value};onscroll=()=>{document.title="Scrolled"}</script>',
  '/next': '<title>Next page</title><p>next</p>',
  '/tab': '<title>The new tab</title><button style="position:absolute;left:0;top:0;width:200px;height:40px" onclick="window.close()">Close</button>',
  '/theirs': '<title>Assistant</title><style>body{margin:0}button{width:200px;height:40px}</style><button onclick="document.title=\'Pressed\'">Press</button>'
}
const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' }); res.end('<!doctype html>' + (PAGES[req.url.split('?')[0]] ?? 'none')) })
await new Promise((r) => site.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + site.address().port
const dir = mkdtempSync(join(tmpdir(), 'kbv-'))
let service = null
const handle = createHandsServer({ dir, keyStore: fileKeyStore(join(dir, 'key')), browser: { proxy: { allow: [new URL(base).host] }, supervisor: { extra: process.getuid?.() === 0 ? ['--no-sandbox'] : [] }, expose: (s) => { service = s } } })
const ask = async (op, params = {}) => { const r = await handle({ id: 1, op, params }); if (r.ok !== true) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result }
const refused = async (op, params) => { try { await ask(op, params); return null } catch (e) { return e.code } }
/** Look at the page until `pred(state)`, like the pane does. The last picture is kept. */
const until = async (id, pred, ms = 8000) => {
  const end = Date.now() + ms
  let after = 0
  let last = null
  while (Date.now() < end) {
    const r = await ask('viewFrame', { id, after, waitMs: 400 })
    if (r.gone) return r
    if (r.data === undefined && last?.data !== undefined) r.data = last.data
    last = r
    after = r.seq
    if (pred(r)) return r
  }
  return { ...last, data: undefined, timedOut: true }
}
const SIZE = { width: 800, height: 600, scale: 1 }
const at = (y) => ({ x: 50 / 800, y: y / 600 })
const click = (id, y) => ask('viewAct', { id, acts: [{ do: 'mouse', type: 'down', ...at(y) }, { do: 'mouse', type: 'up', ...at(y) }] })
const jpegSize = (b64) => { const b = Buffer.from(b64, 'base64'); for (let i = 2; i < b.length;) { const c = b[i + 1]; if (c >= 0xc0 && c <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2) } return null }
let model = null
try {
  console.log('nothing runs until a page is asked for')
  ok('the list starts nothing', (await ask('viewList')).state === 'stopped' && (await ask('browserStatus')).state === 'stopped')
  ok('only web addresses', await refused('viewOpen', { url: 'file:///etc/passwd', ...SIZE }) === 'bad_url' && await refused('viewOpen', { url: 'javascript:1', ...SIZE }) === 'bad_url')
  const { relayUrl } = await ask('browserStart')

  // the assistant's driver, connected like Playwright: it asks to be attached to every page
  model = { got: [], ws: new WebSocket(relayUrl) }
  model.ws.onmessage = (e) => model.got.push(JSON.parse(String(e.data)))
  await new Promise((r) => { model.ws.onopen = r })
  let n = 0
  model.call = async (method, params = {}, sessionId) => { const id = ++n; model.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); for (let i = 0; i < 300; i++) { const m = model.got.find((x) => x.id === id); if (m) return m; await sleep(20) } return null }
  await model.call('Target.setDiscoverTargets', { discover: true })
  await model.call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })

  console.log('a site that refuses frames, seen and used')
  const { id } = await ask('viewOpen', { url: base + '/', ...SIZE })
  const first = await until(id, (r) => r.title === 'Home' && String(jpegSize(r.data ?? '')) === '800,600' && r.loading === false)
  ok('its picture comes, with its address and title, at the size of the pane', first.url === base + '/' && first.title === 'Home' && first.width === 800 && first.height === 600 && String(jpegSize(first.data ?? '')) === '800,600', { ...first, data: first.data?.length })
  ok('nothing to go back to (the blank page it started on does not count)', first.back === false && first.forward === false)
  await click(id, 20)
  await ask('viewAct', { id, acts: [{ do: 'text', text: 'hé' }, { do: 'key', type: 'down', key: 'b', code: 'KeyB', keyCode: 66, text: 'b' }, { do: 'key', type: 'up', key: 'b', code: 'KeyB', keyCode: 66 }] })
  ok('text and keys arrive in the field', (await until(id, (r) => r.title === 'Typed héb')).title === 'Typed héb')
  await ask('viewAct', { id, acts: [{ do: 'key', type: 'down', key: 'a', code: 'KeyA', keyCode: 65, mods: 4, command: 'selectAll' }, { do: 'key', type: 'up', key: 'a', code: 'KeyA', keyCode: 65, mods: 4 }] })
  ok('select all, then copy', (await ask('viewAct', { id, acts: [{ do: 'copy' }] })).copied === 'héb')
  await click(id, 270)
  await ask('viewAct', { id, acts: [{ do: 'text', text: 'hunter2' }, { do: 'key', type: 'down', key: 'a', code: 'KeyA', keyCode: 65, mods: 4, command: 'selectAll' }] })
  ok('a password field is never copied', (await ask('viewAct', { id, acts: [{ do: 'copy' }] })).copied === '')
  const list = await click(id, 70)
  ok('a list is told, for the pane to draw it', list.select?.index === 0 && list.select.options.map((o) => o.text).join() === 'One,Two,Off' && list.select.options[2].off === true, list)
  await ask('viewAct', { id, acts: [{ do: 'choose', index: 1 }] })
  ok('and the choice reaches the page', (await until(id, (r) => r.title === 'Picked Two')).title === 'Picked Two')
  ok('a file field is told', (await click(id, 320)).file === true)
  await click(id, 120)
  const asked = await until(id, (r) => r.dialog !== null)
  ok('a question of the page is told', asked.dialog?.type === 'confirm' && asked.dialog.message === 'Sure?', asked.dialog)
  await ask('viewAct', { id, acts: [{ do: 'dialog', accept: true }] })
  ok('and answered', (await until(id, (r) => r.title === 'Yes' && r.dialog === null)).title === 'Yes')
  ok('what is under a point, for a comment', (await ask('viewAct', { id, acts: [{ do: 'under', ...at(170) }] })).under?.text === 'Next')
  await ask('viewAct', { id, acts: [{ do: 'mouse', type: 'wheel', ...at(400), dy: 300 }] })
  ok('the wheel scrolls', (await until(id, (r) => r.title === 'Scrolled')).title === 'Scrolled')
  await ask('viewAct', { id, acts: [{ do: 'mouse', type: 'wheel', ...at(400), dy: -900 }] })
  await sleep(400)
  await click(id, 170)
  const next = await until(id, (r) => r.title === 'Next page' && r.back)
  ok('a link is followed, and « back » is there', next.url === base + '/next' && next.back === true && next.forward === false)
  await ask('viewAct', { id, acts: [{ do: 'go', to: 'back' }] })
  ok('back', (await until(id, (r) => r.url === base + '/' && r.forward)).forward === true)
  await ask('viewAct', { id, acts: [{ do: 'size', width: 400, height: 500, scale: 2 }] })
  const small = await until(id, (r) => r.width === 400 && String(jpegSize(r.data ?? '')) === '800,1000')
  ok('the pane gets narrower: the page is laid out again, sharp on a dense screen', small.width === 400 && small.height === 500 && small.timedOut !== true, { w: small.width, size: small.data && jpegSize(small.data) })
  await ask('viewAct', { id, acts: [{ do: 'size', ...SIZE }] })
  await until(id, (r) => r.width === 800)
  await ask('viewAct', { id, acts: [{ do: 'open', url: base + '/?again' }] }) // from the top
  await until(id, (r) => r.url === base + '/?again' && r.title === 'Home' && r.loading === false)
  await sleep(300)
  await click(id, 220)
  const tab = await until(id, (r) => r.title === 'The new tab')
  ok('a link in a new tab takes its place', tab.title === 'The new tab', tab.title)
  await sleep(300)
  await click(id, 20)
  ok('and the first page comes back when it closes', (await until(id, (r) => r.url === base + '/?again')).url === base + '/?again')
  await sleep(300)
  await click(id, 220)
  ok('the arrow goes back out of a new tab too', (await until(id, (r) => r.title === 'The new tab' && r.back === true)).back === true)
  await ask('viewAct', { id, acts: [{ do: 'go', to: 'back' }] })
  ok('and closes it', (await until(id, (r) => r.url === base + '/?again')).url === base + '/?again')
  let lost = null // the arrow pressed while the view is still going to the new tab, several times: neither lost nor at another size
  for (let i = 0; i < 8 && lost === null; i++) {
    await sleep(100 + (i % 4) * 40)
    await click(id, 220)
    const there = await until(id, (r) => r.title === 'The new tab' && r.back === true, 3000)
    await ask('viewAct', { id, acts: [{ do: 'go', to: 'back' }] })
    const home = await until(id, (r) => r.url === base + '/?again' && r.width === 800 && r.height === 600, 3000)
    if (there.timedOut || home.timedOut || home.gone) lost = { i, there: there.url, home: { ...home, data: undefined } }
  }
  ok('as often as one likes, without waiting', lost === null, lost)

  console.log('what the assistant knows of it')
  const told = JSON.stringify(model.got)
  ok('nothing: neither the page, nor the tab it opened', !told.includes(base), told.slice(0, 300))
  ok('nor in the list it can ask for', !JSON.stringify((await model.call('Target.getTargets')).result).includes(base))
  ok('and the pane does not take it for one of the assistant\'s', (await ask('viewList')).pages.length === 0)

  console.log('the assistant\'s page, watched and taken over')
  const made = (await model.call('Target.createTarget', { url: base + '/theirs' })).result.targetId
  for (let i = 0; i < 50 && !model.got.some((m) => m.method === 'Target.attachedToTarget' && m.params.targetInfo.targetId === made); i++) await sleep(20)
  const sid = model.got.find((m) => m.method === 'Target.attachedToTarget' && m.params.targetInfo.targetId === made)?.params.sessionId
  await model.call('Runtime.runIfWaitingForDebugger', {}, sid)
  await sleep(500)
  const pages = (await ask('viewList')).pages
  ok('it is in the list', pages.length === 1 && pages[0].targetId === made && pages[0].title === 'Assistant', pages)
  const w = await ask('viewOpen', { targetId: made, ...SIZE })
  const seen = await until(w.id, (r) => r.data !== undefined && r.title === 'Assistant')
  ok('its picture comes, and its own size is left alone', w.own === false && seen.data !== undefined && !(seen.width === 800 && seen.height === 600), { w: seen.width, h: seen.height })
  const press = { x: 50 / seen.width, y: 20 / seen.height }
  await ask('viewAct', { id: w.id, acts: [{ do: 'mouse', type: 'down', ...press }, { do: 'mouse', type: 'up', ...press }] })
  const t0 = Date.now()
  const read = await model.call('Runtime.evaluate', { expression: 'document.title', returnByValue: true }, sid)
  ok('a press works, and the assistant waits for its turn', read.result.result.value === 'Pressed' && Date.now() - t0 > 1500, [read, Date.now() - t0])
  await service.relay.hold(60_000)
  const during = await ask('viewFrame', { id: w.id, after: 0, waitMs: 0 })
  ok('a private step: no picture, and the person cannot act', during.held === true && during.data === undefined && await refused('viewAct', { id: w.id, acts: [{ do: 'text', text: 'x' }] }) === 'private_step', during)
  ok('the person\'s own page is not concerned', (await ask('viewFrame', { id, after: 0, waitMs: 0 })).data !== undefined)
  service.relay.release()
  ok('then the pictures come back', (await until(w.id, (r) => r.data !== undefined && r.held !== true)).data !== undefined)
  await ask('viewClose', { id: w.id })
  ok('to stop watching does not close the assistant\'s page', (await ask('viewList')).pages.length === 1)

  console.log('the end')
  await ask('viewClose', { id })
  for (let i = 0; i < 40 && (await service.supervisor.cdp.send('Target.getTargets')).targetInfos.some((t) => t.url === base + '/?again'); i++) await sleep(50)
  ok('the person\'s page is closed', !(await service.supervisor.cdp.send('Target.getTargets')).targetInfos.some((t) => t.url === base + '/?again'))
  ok('and said so', (await ask('viewFrame', { id })).gone === true && await refused('viewAct', { id, acts: [{ do: 'copy' }] }) === 'view_gone')
  const bad = await ask('viewOpen', { url: 'http://127.0.0.1:9/', ...SIZE })
  const refusedPage = await until(bad.id, (r) => r.loading === false && r.data !== undefined)
  ok('an address of this computer stays refused by the browser\'s proxy', refusedPage.gone !== true && refusedPage.title !== 'Home', { ...refusedPage, data: 0 })
  await ask('browserStop')
  ok('the browser stops: the view is gone', (await ask('viewFrame', { id: bad.id })).gone === true)
} catch (e) { failed += 1; console.log('  ✗ the test stopped: ' + (e.stack ?? e)) } finally {
  try { model?.ws.close() } catch (e) { /* closed */ }
  await handle({ id: 9, op: 'browserStop', params: {} })
  site.close(); site.closeAllConnections()
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
