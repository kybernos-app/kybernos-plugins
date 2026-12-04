// Lot 4 probe, shared pieces: two local fixture sites on different origins, a small CDP client (WebSocket or pipe),
// a Chrome launcher, a public-addresses-only forward proxy. Node built-ins only (Node 22+: global WebSocket).
// A PROBE, not product code: see docs/dev/vault-and-payments/lot4-browser-probe.md.
import http from 'node:http'
import net from 'node:net'
import dns from 'node:dns'
import { spawn } from 'node:child_process'
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── Fixture sites ───────────────────────────────────────────────────────────────────────────────────────────────
// Site A = http://127.0.0.1:<pa>   Site B = http://localhost:<pb>   (two different sites: cookies and site isolation differ)
// A "spy" stands for what the MODEL can install in the main world (browser_evaluate / init script): it records which
// events fired and what a listener could read.
const SPY = `<script>
window.__spy = { events: [], getterReads: 0 };
for (const t of ['keydown','keypress','keyup','beforeinput','input','change','focus','submit']) {
  document.addEventListener(t, (e) => { const v = e.target && 'value' in e.target ? e.target.value : null;
    window.__spy.events.push({ type: t, trusted: e.isTrusted, sawValue: v }) }, true);
}
const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
Object.defineProperty(HTMLInputElement.prototype, 'value', { configurable: true, get() { window.__spy.getterReads++; return d.get.call(this) }, set(v) { d.set.call(this, v) } });
</script>`

const page = (title, body) => `<!doctype html><meta charset=utf-8><title>${title}</title>${body}`

export async function startFixtures () {
  const stats = { postsA: [], postsB: [], getsB: 0, reloadPosts: 0 }
  const cookieOf = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).map((x) => x.split('=')).find((x) => x[0] === n); return m ? m[1] : null }
  let pa = 0; let pb = 0
  const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c }); req.on('end', () => ok(b)) })
  const A = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    const html = (s, code = 200, h = {}) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', ...h }); res.end(s) }
    if (u.pathname === '/login') return html(page('Login A', `<form id=f method=post action=/login>
      <input id=user name=user autocomplete=off><input id=pw name=pw type=password><button id=go type=submit>Sign in</button></form>${SPY}`))
    if (u.pathname === '/spa') return html(page('SPA login', `<div><input id=user><input id=pw type=password><button id=go type=button>Sign in</button></div>
      <script>document.getElementById('go').onclick=()=>fetch('/spa-login',{method:'POST',body:document.getElementById('pw').value})</script>${SPY}`))
    if (u.pathname === '/account') {
      const ok = cookieOf(req, 'sid') === 'S1'
      return html(page('Account', ok ? '<p id=who>Signed in as demo</p>' : '<p id=who>Signed out</p>'))
    }
    if (u.pathname === '/embed') return html(page('Embed', `<h1>Page A</h1>
      <iframe id=xo src="http://localhost:${pb}/pay" width=400 height=200></iframe>
      <iframe id=so src="/login" width=400 height=200></iframe>${SPY}`))
    if (u.pathname === '/hop') return html(page('Hop', `<h1>Page A with a frame that changes origin</h1>
      <iframe id=hop src="/login" width=400 height=200></iframe>
      <script>setTimeout(()=>{document.getElementById('hop').src='http://localhost:${pb}/fake-login'}, +(new URL(location).searchParams.get('t')||300))</script>`))
    if (u.pathname === '/postform') return html(page('Post form', '<form method=post action=/result><input name=x value=1><button id=go>Go</button></form>'))
    if (u.pathname === '/result') return html(page('Result', '<p>GET result</p>'))
    if (u.pathname === '/count') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(stats)) }
    res.writeHead(404); res.end('nf')
  })
  const handlePostA = async (req, res) => {
    const body = await readBody(req)
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/login' || u.pathname === '/spa-login') {
      stats.postsA.push(body)
      if (u.pathname === '/spa-login') { res.writeHead(200); return res.end('ok') }
      res.writeHead(303, { location: '/account', 'set-cookie': ['sid=S1; Path=/; HttpOnly; Max-Age=3600', 'ssid=S2; Path=/; HttpOnly'] })
      return res.end()
    }
    if (u.pathname === '/result') { stats.reloadPosts++; res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<p>posted</p>') }
    res.writeHead(404); res.end()
  }
  const origA = A.emit.bind(A)
  A.emit = function (ev, req, res) {
    if (ev === 'request' && req.method === 'POST') { handlePostA(req, res); return true }
    return origA(ev, req, res)
  }
  const B = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x')
    stats.getsB++
    if (req.method === 'POST') { stats.postsB.push(await readBody(req)); res.writeHead(200); return res.end('b-posted') }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    if (u.pathname === '/pay') return res.end(page('Pay B', `<form method=post action=/pay><input id=card name=card autocomplete=off><input id=pw name=pw type=password><button id=go>Pay</button></form>${SPY}`))
    if (u.pathname === '/fake-login') return res.end(page('Fake login B', `<form id=f method=post action=/fake><input id=user name=user><input id=pw name=pw type=password><button id=go>Sign in</button></form>${SPY}`))
    res.end(page('B', 'b'))
  })
  await new Promise((ok) => B.listen(0, '127.0.0.1', ok)); pb = B.address().port
  await new Promise((ok) => A.listen(0, '127.0.0.1', ok)); pa = A.address().port
  return {
    a: `http://127.0.0.1:${pa}`, b: `http://localhost:${pb}`, pa, pb, stats,
    close: () => { A.close(); B.close(); A.closeAllConnections?.(); B.closeAllConnections?.() }
  }
}

// ── CDP client (WebSocket or pipe) ──────────────────────────────────────────────────────────────────────────────
export class Cdp {
  constructor (transport) {
    this.t = transport; this.id = 0; this.pending = new Map(); this.handlers = []
    transport.onmessage = (txt) => {
      const m = JSON.parse(txt)
      if (m.id !== undefined) {
        const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id)
        if (m.error) p.rej(Object.assign(new Error(m.error.message), { code: m.error.code })); else p.ok(m.result)
      } else for (const h of this.handlers) h(m)
    }
  }
  send (method, params = {}, sessionId) {
    const id = ++this.id
    const msg = { id, method, params }; if (sessionId) msg.sessionId = sessionId
    return new Promise((ok, rej) => { this.pending.set(id, { ok, rej }); this.t.send(JSON.stringify(msg)) })
  }
  on (fn) { this.handlers.push(fn); return () => { this.handlers = this.handlers.filter((x) => x !== fn) } }
  waitFor (pred, ms = 8000) {
    return new Promise((ok, rej) => {
      const to = setTimeout(() => { off(); rej(new Error('timeout')) }, ms)
      const off = this.on((m) => { if (pred(m)) { clearTimeout(to); off(); ok(m) } })
    })
  }
}
export const wsTransport = (url) => new Promise((ok, rej) => {
  const ws = new WebSocket(url); const t = { send: (s) => ws.send(s), onmessage: null, close: () => ws.close() }
  ws.onmessage = (e) => t.onmessage && t.onmessage(String(e.data)); ws.onopen = () => ok(t); ws.onerror = () => rej(new Error('ws error'))
})
export const pipeTransport = (child) => {
  const t = { send: (s) => child.stdio[3].write(s + '\0'), onmessage: null, close: () => {} }
  let buf = ''
  child.stdio[4].on('data', (d) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\0')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 1); if (t.onmessage) t.onmessage(m) } })
  return t
}

// ── Chrome launcher ────────────────────────────────────────────────────────────────────────────────────────────
export const CHROME_STABLE = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const CHROME_TESTING = join(process.env.HOME || '', 'Library/Caches/ms-playwright/chromium-1228/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')
export const tmpDir = (p) => mkdtempSync(join(tmpdir(), 'kb-probe-' + p + '-'))
export const rmDir = (d) => { try { rmSync(d, { recursive: true, force: true }) } catch {} }

// opts: { exe, dir, headless, pipe, proxy, extra[] }
export async function launchChrome (o) {
  const args = ['--user-data-dir=' + o.dir, '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
    '--password-store=basic', '--use-mock-keychain', '--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-pings']
  if (o.headless !== false) args.push('--headless=new')
  if (o.pipe) args.push('--remote-debugging-pipe'); else args.push('--remote-debugging-port=0')
  if (o.proxy) args.push('--proxy-server=' + o.proxy)
  if (o.proxy && o.noLoopbackFix !== true) args.push('--proxy-bypass-list=<-loopback>')
  for (const x of o.extra || []) args.push(x)
  args.push('about:blank')
  try { rmSync(join(o.dir, 'DevToolsActivePort')) } catch {}
  const child = spawn(o.exe || CHROME_STABLE, args, { stdio: o.pipe ? ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] : ['ignore', 'ignore', 'pipe'] })
  let err = ''; child.stderr.on('data', (d) => { err += d })
  const exited = new Promise((ok) => child.on('exit', (code, sig) => ok({ code, sig })))
  const out = { child, exited, dir: o.dir, getErr: () => err, kill: async () => { try { child.kill('SIGTERM') } catch {} ; await Promise.race([exited, sleep(4000)]) } }
  if (o.pipe) { out.cdp = new Cdp(pipeTransport(child)); return out }
  const f = join(o.dir, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !existsSync(f); i++) { await sleep(100); if (child.exitCode !== null) break }
  if (!existsSync(f)) { out.failed = true; return out }
  const [port, path] = readFileSync(f, 'utf8').trim().split('\n')
  out.port = +port; out.http = `http://127.0.0.1:${port}`; out.wsUrl = `ws://127.0.0.1:${port}${path}`
  out.cdp = new Cdp(await wsTransport(out.wsUrl))
  return out
}

// ── Public-addresses-only forward proxy ────────────────────────────────────────────────────────────────────────
// Chrome sends the HOSTNAME to the proxy; the proxy resolves it ONCE, refuses non-public addresses, and connects to
// that same address (so a DNS answer that changes between check and use cannot matter).
// Special-purpose ranges (IANA), one list per family (Node matches an IPv4 address against ::ffff:0:0/96 rules, so they cannot share a list).
// IPv4-mapped IPv6 (whatever the spelling: Chrome sends ::ffff:7f00:1), NAT64, 6to4 and Teredo embed an IPv4 address: refused outright,
// no honest public site needs them.
const NOT_PUBLIC_4 = new net.BlockList(); const NOT_PUBLIC_6 = new net.BlockList()
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) NOT_PUBLIC_4.addSubnet(a, n, 'ipv4')
for (const [a, n] of [['::', 128], ['::1', 128], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) NOT_PUBLIC_6.addSubnet(a, n, 'ipv6')
export const isPublicIp = (ip) => net.isIPv4(ip) ? !NOT_PUBLIC_4.check(ip, 'ipv4') : net.isIPv6(ip) ? !NOT_PUBLIC_6.check(ip, 'ipv6') : false
export async function startPublicProxy ({ resolve = (h) => dns.promises.lookup(h, { all: true }), allowIp = () => false } = {}) {
  const log = { allowed: [], refused: [], lookups: 0 }
  const check = async (host) => {
    log.lookups++
    const list = net.isIP(host) ? [{ address: host }] : await resolve(host)
    if (!list.length) return { ok: false, why: 'no address' }
    const bad = list.find((x) => !isPublicIp(x.address) && !allowIp(x.address))  // ONE private answer among public ones refuses the name
    if (bad) return { ok: false, why: 'not public: ' + bad.address }
    const ip = (list.find((x) => net.isIPv4(x.address)) || list[0]).address
    return { ok: true, ip }
  }
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url); const v = await check(u.hostname.replace(/^\[|\]$/g, ''))
      if (!v.ok) { log.refused.push(u.host + ' ' + v.why); res.writeHead(403); return res.end('refused: ' + v.why) }
      log.allowed.push(u.host + ' ' + v.ip)
      const up = http.request({ host: v.ip, port: u.port || 80, path: u.pathname + u.search, method: req.method, headers: { ...req.headers, host: u.host } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
      up.on('error', () => { res.writeHead(502); res.end() }); req.pipe(up)
    } catch { res.writeHead(400); res.end() }
  })
  server.on('connect', async (req, sock, head) => {
    try {
      const [h, p] = req.url.split(/:(?=\d+$)/); const v = await check(h.replace(/^\[|\]$/g, ''))
      if (!v.ok) { log.refused.push(req.url + ' ' + v.why); sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
      log.allowed.push(req.url + ' ' + v.ip)
      const up = net.connect(+p || 443, v.ip, () => { sock.write('HTTP/1.1 200 Connection Established\r\n\r\n'); up.write(head); up.pipe(sock); sock.pipe(up) })
      up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy())
    } catch { sock.destroy() }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return { port: server.address().port, log, close: () => { server.close(); server.closeAllConnections?.() } }
}
