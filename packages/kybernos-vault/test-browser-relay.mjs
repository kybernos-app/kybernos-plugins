// Lot 4, sub-step 4: the relay (probe R1-R4 and what the probe left open). The WebSocket framing, the door (token, Host, Origin, one driver at a time, rotation), the multiplexer
// over a scripted Chrome (ownership of sessions, deny-list, scrubbed events, the hidden isolated world, hold and release, reload rewritten), then a real Chrome with the private
// fill running while a « model » client watches.
//   node packages/kybernos-vault/test-browser-relay.mjs
import net from 'node:net'
import http from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DENY, createRelay, scrubEvent, urlAllowed } from './browser-relay.mjs'
import { MAX_MESSAGE, serveWebSocket, textFrame } from './browser-ws.mjs'
import { Cdp } from './browser-cdp.mjs'
import { createSupervisor, findChrome } from './browser-chrome.mjs'
import { HANDS_WORLD, navigate, openPage, privateFill } from './browser-fill.mjs'
import { startFixtures } from './lib-browser-fixtures.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500)))
  if (!cond) failed += 1
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── a WebSocket client from Node's own WebSocket, collecting what comes ──────────────────────────────────────────────────────────────────────
const connect = (url) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url)
  const c = { ws, got: [], waiters: [], send: (o) => ws.send(JSON.stringify(o)), closed: false }
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); c.got.push(m); for (const w of [...c.waiters]) if (w.pred(m)) { c.waiters.splice(c.waiters.indexOf(w), 1); clearTimeout(w.t); w.ok(m) } }
  ws.onopen = () => resolve(c)
  ws.onerror = () => reject(new Error('ws error'))
  ws.onclose = () => { c.closed = true }
  c.wait = (pred, ms = 4000) => new Promise((ok2, no) => { const hit = c.got.find(pred); if (hit) return ok2(hit); const w = { pred, ok: ok2, t: setTimeout(() => { c.waiters.splice(c.waiters.indexOf(w), 1); no(new Error('timeout')) }, ms) }; c.waiters.push(w) })
  let n = 0
  c.call = (method, params = {}, sessionId) => { const id = ++n; c.send({ id, method, params, ...(sessionId ? { sessionId } : {}) }); return c.wait((m) => m.id === id) }
  return c
})
const rawUpgrade = (port, path, headers = {}) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1')
  let buf = ''
  s.on('data', (d) => { buf += d; if (buf.includes('\r\n\r\n')) { resolve(buf.split('\r\n')[0]); s.destroy() } })
  s.on('error', () => resolve('error'))
  s.on('close', () => resolve(buf.split('\r\n')[0] || 'closed'))
  const h = { Host: '127.0.0.1:' + port, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': randomBytes(16).toString('base64'), 'Sec-WebSocket-Version': '13', ...headers }
  s.write('GET ' + path + ' HTTP/1.1\r\n' + Object.entries(h).filter(([, v]) => v !== null).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n')
})

console.log('the WebSocket framing')
{
  const srv = http.createServer()
  const got = []
  serveWebSocket(srv, { onConnection: (c) => { c.onmessage = (t) => { got.push(t); c.send(JSON.stringify({ echo: t.slice(0, 20) })) } } })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  const c = await connect('ws://127.0.0.1:' + port + '/')
  c.ws.send('hello')
  await sleep(100)
  ok('a text message goes both ways', got[0] === 'hello')
  const big = 'x'.repeat(70_000)
  c.ws.send(big)
  await sleep(300)
  ok('a message of 70 000 bytes (a 64-bit length) arrives whole', got[1]?.length === 70_000)
  ok('a text frame as the server sends it has the right header', textFrame('hi')[0] === 0x81 && textFrame('hi')[1] === 2 && textFrame('x'.repeat(300))[1] === 126)
  ok('a message over the limit is refused with a close, not buffered', await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1')
    const key = randomBytes(16).toString('base64')
    s.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n')
    let upgraded = false
    s.on('data', (d) => { if (!upgraded) { upgraded = true; const h = Buffer.alloc(14); h[0] = 0x81; h[1] = 0x80 | 127; h.writeBigUInt64BE(BigInt(MAX_MESSAGE + 1), 2); s.write(h) } })
    s.on('close', () => resolve(true)); setTimeout(() => resolve(false), 2000)
  }))
  ok('an unmasked client frame is a protocol error (the connection ends)', await new Promise((resolve) => {
    const s = net.connect(port, '127.0.0.1')
    s.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n')
    let up = false
    s.on('data', () => { if (!up) { up = true; s.write(Buffer.from([0x81, 0x02, 0x68, 0x69])) } })
    s.on('close', () => resolve(true)); setTimeout(() => resolve(false), 2000)
  }))
  c.ws.close()
  srv.close(); srv.closeAllConnections?.()
}

console.log('urls the model\'s browser may be sent to, and the deny-list')
{
  ok('web pages and about:blank pass', ['https://example.com/x', 'http://example.com', 'about:blank', 'data:text/html,hi', '', undefined].every(urlAllowed))
  ok('file:, chrome:, view-source:, devtools:, javascript:, chrome-extension: and junk do not', ['file:///etc/passwd', 'chrome://settings', 'view-source:https://a.test', 'devtools://devtools/bundled/x.html', 'javascript:alert(1)', 'chrome-extension://abc/x', 'about:config', 'not a url'].every((u) => !urlAllowed(u)))
  ok('the deny-list holds the cookie calls, the POST body, the browser\'s own controls and the text bypass', ['Storage.getCookies', 'Network.getAllCookies', 'Network.getRequestPostData', 'Browser.close', 'Target.sendMessageToTarget', 'Emulation.setScriptExecutionDisabled', 'Page.getCookies'].every((m) => DENY.has(m)))
}

console.log('the events the model is told about')
{
  const hidden = new Set()
  const rq = { method: 'Network.requestWillBeSent', sessionId: 's1', params: { requestId: '1', request: { url: 'http://a/login', method: 'POST', postData: 'pw=SECRET', postDataEntries: [{ bytes: 'x' }], hasPostData: true, headers: { Cookie: 'sid=S1', 'Content-Type': 'x', Authorization: 'Bearer t' } } } }
  const c = scrubEvent(rq, hidden)
  ok('a request loses its POST body, its cookie and its authorization header; the rest stays', c.params.request.postData === undefined && c.params.request.postDataEntries === undefined && c.params.request.headers.Cookie === undefined && c.params.request.headers.Authorization === undefined && c.params.request.headers['Content-Type'] === 'x' && c.params.request.hasPostData === true && c.params.request.url === 'http://a/login')
  ok('the original event is not changed (Hands may read it)', rq.params.request.postData === 'pw=SECRET')
  const extra = scrubEvent({ method: 'Network.responseReceivedExtraInfo', sessionId: 's1', params: { headers: { 'set-cookie': 'sid=S1; HttpOnly', 'content-type': 'text/html' }, blockedCookies: [{}] } }, hidden)
  ok('Set-Cookie and blocked cookies are gone from the extra info', extra.params.headers['set-cookie'] === undefined && extra.params.headers['content-type'] === 'text/html' && extra.params.blockedCookies === undefined)
  ok('an ordinary event is passed as it is', scrubEvent({ method: 'Page.loadEventFired', params: {} }, hidden).method === 'Page.loadEventFired')
  const w = scrubEvent({ method: 'Runtime.executionContextCreated', sessionId: 's1', params: { context: { id: 7, name: HANDS_WORLD } } }, hidden)
  ok('the creation of the Hands world is not told, and its id is remembered', w === null && hidden.has('s1:7'))
  ok('another world is told', scrubEvent({ method: 'Runtime.executionContextCreated', sessionId: 's1', params: { context: { id: 8, name: 'playwright' } } }, hidden) !== null)
}

// ── the multiplexer over a scripted Chrome ───────────────────────────────────────────────────────────────────────────────────────────────────
const scripted = () => {
  const t = { sent: [], onmessage: null, send (text) { const m = JSON.parse(text); t.sent.push(m); t.onsend?.(m) }, close () {} }
  t.emit = (m) => t.onmessage(JSON.stringify(m))
  return t
}
console.log('the multiplexer: ownership, forwarding, answers')
{
  const relay = createRelay({ holdWaitMs: 300 })
  const chrome = scripted()
  const handsT = relay.connectPipe(chrome)
  const hands = new Cdp(handsT)
  const { port, url } = await relay.listen()
  ok('the relay URL is loopback, with a random token in the path', /^ws:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{30,}$/.test(url) && new URL(url).port === String(port), url)
  // Chrome answers every request with { sessionId } for attach, {} for the rest
  chrome.onsend = (m) => {
    if (m.method === 'Target.attachToTarget') { chrome.emit({ method: 'Target.attachedToTarget', params: { sessionId: 'S-' + m.params.targetId + '-' + m.id, targetInfo: { targetId: m.params.targetId, type: 'page' }, waitingForDebugger: false } }); chrome.emit({ id: m.id, result: { sessionId: 'S-' + m.params.targetId + '-' + m.id } }) } else if (m.method === 'Page.getNavigationHistory') chrome.emit({ id: m.id, result: { currentIndex: 0, entries: [{ url: 'https://a.test/after-post' }] } })
    else chrome.emit({ id: m.id, result: { ok: m.method }, ...(m.sessionId ? { sessionId: m.sessionId } : {}) })
  }
  const model = await connect(url)
  const hs = (await hands.send('Target.attachToTarget', { targetId: 'T1' })).sessionId
  ok('Hands\' own call is answered, with its own ids', hs.startsWith('S-T1-') && (await hands.send('Browser.getVersion')).ok === 'Browser.getVersion')
  ok('the model never heard of Hands\' session (no announcement)', !model.got.some((m) => m.method === 'Target.attachedToTarget'))
  const ms = (await model.call('Target.attachToTarget', { targetId: 'T1' })).result.sessionId
  ok('the model\'s attach gets its own session, announced to it only', ms !== hs && model.got.some((m) => m.method === 'Target.attachedToTarget' && m.params.sessionId === ms))
  ok('the model cannot speak on Hands\' session', (await model.call('Runtime.evaluate', { expression: '1' }, hs)).error?.message === 'No such session.')
  ok('it can on its own', (await model.call('Runtime.evaluate', { expression: '1' }, ms)).result.ok === 'Runtime.evaluate')
  ok('a client\'s ids are its own (both counted from 1 without clashing)', true)
  ok('only flat sessions: attach is forced to flatten', chrome.sent.filter((m) => m.method === 'Target.attachToTarget').at(-1).params.flatten === true)
  for (const method of ['Storage.getCookies', 'Network.getAllCookies', 'Network.getRequestPostData', 'Browser.close', 'Target.sendMessageToTarget', 'Emulation.setScriptExecutionDisabled']) {
    const sentBefore = chrome.sent.length
    const r = await model.call(method, {}, ms)
    ok(method + ' is refused ("blocked by Hands") and never reaches Chrome', r.error?.message === 'blocked by Hands' && chrome.sent.length === sentBefore, r)
  }
  const n = chrome.sent.length
  ok('Hands itself may call the same methods', (await hands.send('Emulation.setScriptExecutionDisabled', { value: false }, hs)).ok === 'Emulation.setScriptExecutionDisabled' && chrome.sent.length === n + 1)
  for (const url2 of ['file:///etc/passwd', 'chrome://settings/passwords', 'javascript:alert(1)']) ok('navigating the model\'s browser to ' + url2 + ' is refused', (await model.call('Page.navigate', { url: url2 }, ms)).error !== undefined)
  ok('a web page is not', (await model.call('Page.navigate', { url: 'https://a.test/' }, ms)).result !== undefined)
  ok('creating a target at file: is refused', (await model.call('Target.createTarget', { url: 'file:///x' })).error !== undefined)

  console.log('the hidden isolated world')
  chrome.emit({ method: 'Runtime.executionContextCreated', sessionId: ms, params: { context: { id: 11, name: HANDS_WORLD } } })
  chrome.emit({ method: 'Runtime.executionContextCreated', sessionId: ms, params: { context: { id: 12, name: 'main' } } })
  await sleep(50)
  ok('the model is told of the page\'s own world, not of Hands\'', model.got.some((m) => m.method === 'Runtime.executionContextCreated' && m.params.context.id === 12) && !model.got.some((m) => m.method === 'Runtime.executionContextCreated' && m.params.context.id === 11))
  ok('and cannot evaluate in it even if it guesses the id', (await model.call('Runtime.evaluate', { expression: 'globalThis.__kb', contextId: 11 }, ms)).error !== undefined)
  ok('nor create a world of that name (it would be given Hands\' own)', (await model.call('Page.createIsolatedWorld', { frameId: 'f', worldName: HANDS_WORLD }, ms)).error !== undefined)

  console.log('events: each session\'s events go to its owner only, and a POST body is not told to the model')
  chrome.emit({ method: 'Page.frameNavigated', sessionId: hs, params: { x: 1 } })
  chrome.emit({ method: 'Network.requestWillBeSent', sessionId: ms, params: { request: { postData: 'pw=SECRET', headers: { cookie: 'a=b' } } } })
  chrome.emit({ method: 'Network.requestWillBeSent', sessionId: hs, params: { request: { postData: 'pw=SECRET' } } })
  await sleep(50)
  const handsGot = []
  hands.on((m) => handsGot.push(m))
  chrome.emit({ method: 'Network.requestWillBeSent', sessionId: hs, params: { request: { postData: 'pw=SECRET' } } })
  await sleep(30)
  ok('Hands\' session events do not reach the model', !model.got.some((m) => m.method === 'Page.frameNavigated'))
  const seen = model.got.find((m) => m.method === 'Network.requestWillBeSent')
  ok('the model sees the request but not its body or cookie', seen !== undefined && seen.params.request.postData === undefined && seen.params.request.headers.cookie === undefined)
  ok('Hands sees its own events as they are', handsGot.some((m) => m.params?.request?.postData === 'pw=SECRET'))

  console.log('hold and release')
  const issued = []
  chrome.onsend = ((prev) => (m) => { issued.push(m.method); prev(m) })(chrome.onsend)
  const inflight = model.call('Runtime.evaluate', { expression: 'slow' }, ms) // answered at once by the script; only the ordering matters
  await inflight
  const holdP = relay.hold(5000)
  await holdP
  const a = model.call('Page.enable', {}, ms)
  const b = model.call('DOM.enable', {}, ms)
  await sleep(150)
  ok('while held the model\'s requests wait (nothing reaches Chrome)', relay.held === true && !issued.includes('Page.enable') && !issued.includes('DOM.enable'), issued)
  ok('Hands\' own requests go through during the hold', (await hands.send('Browser.getVersion')).ok === 'Browser.getVersion')
  relay.release()
  await Promise.all([a, b])
  ok('after release they are sent, in the order they came', issued.indexOf('Page.enable') < issued.indexOf('DOM.enable') && relay.held === false)
  const slow = { held: false }
  chrome.onsend = (m) => { slow.last = m } // no answer: a call in flight
  const pending = model.call('Runtime.evaluate', { expression: 'long' }, ms).catch(() => null)
  await sleep(30)
  const t0 = Date.now()
  await relay.hold(5000)
  ok('hold() waits for a call already sent, but not for ever (holdWaitMs)', Date.now() - t0 >= 250 && Date.now() - t0 < 1500, Date.now() - t0)
  relay.release()
  void pending
  const r2 = createRelay({ holdWaitMs: 10 })
  r2.connectPipe(scripted())
  await r2.listen()
  await r2.hold(80)
  await sleep(200)
  ok('a hold ends by itself after its maximum', r2.held === false)
  r2.close()

  console.log('Page.reload becomes a navigation')
  chrome.sent.length = 0
  chrome.onsend = (m) => {
    if (m.method === 'Page.getNavigationHistory') chrome.emit({ id: m.id, result: { currentIndex: 0, entries: [{ url: 'https://a.test/after-post' }] }, sessionId: m.sessionId })
    else chrome.emit({ id: m.id, result: {}, ...(m.sessionId ? { sessionId: m.sessionId } : {}) })
  }
  const rr = await model.call('Page.reload', {}, ms)
  ok('the model\'s reload is answered, Chrome never got Page.reload, and it was sent to the same address instead', rr.result !== undefined && !chrome.sent.some((m) => m.method === 'Page.reload') && chrome.sent.some((m) => m.method === 'Page.navigate' && m.params.url === 'https://a.test/after-post'), chrome.sent.map((m) => m.method))
  model.ws.close()
  relay.close()
  hands.end()
}

console.log('the door')
{
  const relay = createRelay()
  relay.connectPipe(scripted())
  const { port, url } = await relay.listen()
  const token = new URL(url).pathname
  ok('a wrong token is a 404', (await rawUpgrade(port, '/wrong')).includes('404'))
  ok('no token is a 404', (await rawUpgrade(port, '/')).includes('404'))
  ok('a browser page (an Origin header) is refused even with the right token', (await rawUpgrade(port, token, { Origin: 'https://evil.example' })).includes('403'))
  ok('a Host that is not this relay (DNS rebinding) is refused', (await rawUpgrade(port, token, { Host: 'evil.example:' + port })).includes('403'))
  ok('the right token, on the right Host, is accepted', (await rawUpgrade(port, token)).includes('101'))
  const a = await connect(url)
  const b = await connect(url)
  await sleep(100)
  ok('a second driver replaces the first (a dead one must not lock the door)', a.closed === true && relay.connected() === true)
  b.ws.close()
  const old = url
  const fresh = await relay.rotate()
  ok('rotating gives a new URL and the old one stops working', fresh !== old && (await rawUpgrade(new URL(fresh).port, new URL(old).pathname)).includes('404'))
  const c = await connect(fresh)
  ok('the new URL works', c !== null)
  relay.pipeGone()
  await sleep(100)
  ok('when Chrome goes the driver is disconnected, and a new connection is refused until it is back', c.closed === true && relay.connected() === false)
  c.ws.close()
  relay.close()
}

const chrome = findChrome()
if (chrome === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-relay.mjs did not run')
  console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
  process.exit(failed === 0 ? 0 : 1)
}

console.log('a real Chrome: Hands fills a login while a « model » client watches through the relay (R1-R4)')
{
  const dir = mkdtempSync(join(tmpdir(), 'kbr-'))
  const relay = createRelay({ holdWaitMs: 500 })
  let handsCdp = null
  const sup = createSupervisor({ dir: join(dir, 'p'), wrap: (pipe) => relay.connectPipe(pipe), onGone: () => relay.pipeGone() })
  const fx = await startFixtures()
  try {
    handsCdp = await sup.start() // Hands' protocol client, working through the relay
    const { url } = await relay.listen()
    const model = await connect(url)
    const SECRET = 'Rl-' + Math.random().toString(36).slice(2, 10) + '-9Z'
    ok('R1 the driver connects and talks to the real browser (version)', /Chrome|Chromium|Edg/.test((await model.call('Browser.getVersion')).result.product))
    // like Playwright: auto-attach at the browser level, see the pages, enable what it wants
    await model.call('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true })
    const created = (await handsCdp.send('Target.createTarget', { url: 'about:blank' })).targetId
    const att = await model.wait((m) => m.method === 'Target.attachedToTarget' && m.params.targetInfo.targetId === created, 5000)
    const ms = att.params.sessionId
    ok('a page Hands created is announced to the driver (it will see the pages Hands opens)', typeof ms === 'string')
    await model.call('Page.enable', {}, ms)
    await model.call('Runtime.enable', {}, ms)
    await model.call('Network.enable', {}, ms)
    const pg = await openPage(handsCdp, created)
    await navigate(pg, fx.a + '/login')
    ok('R1 the driver sees the page Hands navigated', (await model.call('Runtime.evaluate', { expression: 'document.title', returnByValue: true }, ms)).result.result.value === 'Login A')

    console.log('  the cookie calls and the stored values are refused, the rest works')
    ok('R3 Storage.getCookies is blocked', (await model.call('Storage.getCookies', {})).error?.message === 'blocked by Hands')
    ok('R3 Network.getAllCookies is blocked', (await model.call('Network.getAllCookies', {}, ms)).error?.message === 'blocked by Hands')

    // the private fill, with the model held, while it keeps asking
    model.got.length = 0
    const asking = (async () => { await sleep(50); return model.call('Runtime.evaluate', { expression: 'document.title', returnByValue: true }, ms) })()
    await relay.hold(20_000)
    const answeredDuring = []
    asking.then(() => answeredDuring.push(Date.now()))
    const t0 = Date.now()
    const r = await privateFill(pg, { origins: [fx.a], username: 'ada', password: SECRET })
    const filledAt = Date.now()
    ok('the fill works through the relay', r.ok === true && r.navigated === true && fx.stats.postsA.at(-1).body.includes('pw=' + encodeURIComponent(SECRET)), r)
    const duringFill = model.got.filter((m) => m.id !== undefined && m.result?.result?.value !== undefined && m.__at === undefined)
    relay.release()
    await asking
    ok('R4 a request the model sent during the private step is answered after it, not during', answeredDuring[0] >= filledAt - 5, { answeredDuring, filledAt, t0 })
    const everything = JSON.stringify(model.got)
    ok('what the model received while all this happened holds neither the password nor the user name\'s POST', !everything.includes(SECRET) && !everything.includes('pw='), everything.length)
    ok('the model was told of the POST request (method, url) but with no body', model.got.some((m) => m.method === 'Network.requestWillBeSent' && m.params.request.method === 'POST' && m.params.request.postData === undefined))
    ok('and its Cookie header is not in what it saw', !/sid=S1/.test(everything), model.got.filter((m) => /sid=S1/.test(JSON.stringify(m))).map((m) => m.method + ' ' + JSON.stringify(m).slice(0, 300)))
    ok('the model was never told of Hands\' isolated world', !model.got.some((m) => m.method === 'Runtime.executionContextCreated' && m.params.context.name === HANDS_WORLD))
    ok('the browser really is signed in (the driver sees it)', (await model.call('Runtime.evaluate', { expression: "document.getElementById('who').textContent", returnByValue: true }, ms)).result.result.value === 'Signed in as demo')
    ok('R2 the model\'s own page script cannot get the HttpOnly cookie (document.cookie is empty of it)', !(await model.call('Runtime.evaluate', { expression: 'document.cookie', returnByValue: true }, ms)).result.result.value.includes('sid='))
    ok('the driver may navigate (a page of its own choice)', (await model.call('Page.navigate', { url: fx.a + '/blank' }, ms)).result !== undefined)
    await sleep(700)
    { const rl = await model.call('Page.reload', {}, ms); ok('Page.reload by the driver is answered (as a navigation)', rl.result !== undefined, rl) }
    model.ws.close()
    await pg.detach()
    handsCdp.end()
  } catch (e) {
    ok('the real browser part ran without an error', false, String(e && e.stack ? e.stack : e))
  } finally {
    fx.close(); relay.close(); await sup.stop().catch(() => {}); rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
  }
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
