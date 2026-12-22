// Lot 4, sub-step 3: the public-addresses-only forward proxy (probe N1-N4). Pure first (the table of addresses, resolve-once, the allowance seam), then a real Chrome through it.
//   node packages/kybernos-vault/test-browser-proxy.mjs
import http from 'node:http'
import net from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSupervisor, findChrome } from './browser-chrome.mjs'
import { isPublicIp, startPublicProxy } from './browser-proxy.mjs'
import { navigate, openPage, frames } from './browser-fill.mjs'
import { startFixtures } from './lib-browser-fixtures.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 400)))
  if (!cond) failed += 1
}

console.log('which addresses are public')
{
  const no = ['127.0.0.1', '127.9.9.9', '0.0.0.0', '10.1.2.3', '172.16.0.1', '172.31.255.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '255.255.255.255', '198.18.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '::127.0.0.1', '::7f00:1', '64:ff9b::7f00:1', '64:ff9b:1::7f00:1', 'fec0::1', '2002:7f00:1::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2']
  ok('private, loopback, link-local, CGNAT, multicast, reserved and every embedded-IPv4 spelling are refused', no.every((a) => isPublicIp(a) === false), no.filter((a) => isPublicIp(a)))
  const yes = ['8.8.8.8', '93.184.216.34', '172.15.0.1', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111', '2a00:1450:4007:80d::200e']
  ok('ordinary public addresses pass', yes.every((a) => isPublicIp(a) === true), yes.filter((a) => !isPublicIp(a)))
  ok('a name or junk is not an address', isPublicIp('example.com') === false && isPublicIp('') === false && isPublicIp('999.1.1.1') === false)
}

// A tiny server that stands for « a public site » (the proxy's dial is redirected to it).
const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>public</title><p id=who>public site for ' + req.headers.host + '</p>') })
await new Promise((r) => site.listen(0, '127.0.0.1', r))
const SITE_PORT = site.address().port
const dialed = []
const PUBLIC_IP = '93.184.216.34'
const table = { 'public.test': [{ address: PUBLIC_IP }], 'evil.test': [{ address: '127.0.0.1' }], 'meta.test': [{ address: '169.254.169.254' }], 'mixed.test': [{ address: PUBLIC_IP }, { address: '10.0.0.5' }], 'v6map.test': [{ address: '::ffff:7f00:1' }] }
const lookups = []
const resolve = async (h) => { lookups.push(h); if (table[h] === undefined) throw new Error('ENOTFOUND'); return table[h] }
const dial = ({ host, port }) => { dialed.push(host + ':' + port); return net.connect({ host: '127.0.0.1', port: SITE_PORT }) } // whatever address was checked, the test lands on the fixture
const proxy = await startPublicProxy({ resolve, dial })

const viaProxy = (target, { method = 'GET' } = {}) => new Promise((resolveReq) => {
  const r = http.request({ host: '127.0.0.1', port: proxy.port, method, path: target, headers: { host: new URL(target).host } }, (res) => { let b = ''; res.on('data', (d) => { b += d }); res.on('end', () => resolveReq({ status: res.statusCode, body: b })) })
  r.on('error', (e) => resolveReq({ error: e.code })); r.end()
})
const connectVia = (hostport) => new Promise((resolveReq) => {
  const r = http.request({ host: '127.0.0.1', port: proxy.port, method: 'CONNECT', path: hostport })
  r.on('connect', (res, sock) => { sock.destroy(); resolveReq({ status: res.statusCode }) })
  r.on('response', (res) => resolveReq({ status: res.statusCode }))
  r.on('error', (e) => resolveReq({ error: e.code })); r.end()
})

console.log('the proxy resolves once and connects to what it checked')
{
  const r = await viaProxy('http://public.test/x')
  ok('a public name is served (HTTP)', r.status === 200 && /public site for public.test/.test(r.body), r)
  ok('the connection went to the address that was checked, once', dialed.at(-1) === PUBLIC_IP + ':80' && lookups.filter((h) => h === 'public.test').length === 1, { dialed, lookups })
  const c = await connectVia('public.test:443')
  ok('a public name is tunnelled (HTTPS)', c.status === 200, c)
  // a name that changes its answer after the first lookup: the second answer must never be used
  let n = 0
  const flip = await startPublicProxy({ resolve: async () => (++n === 1 ? [{ address: PUBLIC_IP }] : [{ address: '127.0.0.1' }]), dial })
  const before = dialed.length
  const f = await new Promise((rr) => { const q = http.request({ host: '127.0.0.1', port: flip.port, path: 'http://flip.test/', headers: { host: 'flip.test' } }, (res) => { res.resume(); res.on('end', () => rr(res.statusCode)) }); q.on('error', () => rr(0)); q.end() })
  ok('DNS rebinding: a second, private answer is never asked for or used', f === 200 && n === 1 && dialed.slice(before).every((d) => d.startsWith(PUBLIC_IP)), { f, n, dialed: dialed.slice(before) })
  flip.close()
}

console.log('N2 what is refused (HTTP and HTTPS tunnels), and nothing is dialled')
{
  const before = dialed.length
  const targets = ['127.0.0.1', 'localhost', '2130706433', '0x7f.0.0.1', '[::1]', '[::ffff:127.0.0.1]', '[::ffff:7f00:1]', 'evil.test', 'meta.test', 'mixed.test', 'v6map.test', '169.254.169.254', '10.0.0.1', '192.168.1.10', 'unknown.test']
  for (const t of targets) {
    const h = await viaProxy('http://' + t + ':8080/secret')
    const c = await connectVia(t + ':443')
    ok(t + ' is refused over HTTP (403) and HTTPS (403)', h.status === 403 && c.status === 403, { h, c })
  }
  ok('no connection was made for any of them', dialed.length === before, dialed.slice(before))
  ok('one private answer among public ones refuses the name', proxy.log.refused.some((x) => x.target.startsWith('mixed.test')))
  ok('the log names the host and the reason, and counts', proxy.log.counts.refused >= targets.length && proxy.log.refused.every((x) => typeof x.why === 'string' && !/secret/.test(x.target)), proxy.log.refused.slice(-2))
  ok('a refusal says why, in plain words', (await viaProxy('http://127.0.0.1:1/')).body.includes('not a public address'))
}

console.log('the allowance seam: one name and one port, nothing else')
{
  const p2 = await startPublicProxy({ resolve, dial, allow: ['evil.test:8080', 'bad-spec', '[::1]:3000'] })
  const get = (target) => new Promise((rr) => { const q = http.request({ host: '127.0.0.1', port: p2.port, path: target, headers: { host: new URL(target).host } }, (res) => { res.resume(); res.on('end', () => rr(res.statusCode)) }); q.on('error', () => rr(0)); q.end() })
  ok('the allowed name and port pass', (await get('http://evil.test:8080/')) === 200)
  ok('the same name on another port is refused', (await get('http://evil.test:8081/')) === 403)
  ok('another private name is refused', (await get('http://meta.test:8080/')) === 403)
  ok('junk entries are ignored; an IPv6 literal with a port is kept', p2.allowed().length === 2 && p2.allowed().includes('::1:3000'), p2.allowed())
  p2.allow('meta.test:8080')
  ok('allow() adds at run time, disallow() takes it away', (await get('http://meta.test:8080/')) === 200 && (p2.disallow('meta.test:8080'), (await get('http://meta.test:8080/')) === 403))
  p2.close()
}

const chrome = findChrome()
if (chrome === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-proxy.mjs did not run')
} else {
  console.log('a real Chrome through the proxy (N1, N3)')
  const dir = mkdtempSync(join(tmpdir(), 'kbp-'))
  const fx = await startFixtures()
  // N2 with real Chrome: the proxy that the browser really uses. The fixture sites are on loopback: they are exactly what must be refused.
  const real = await startPublicProxy({ resolve, dial })
  const sup = createSupervisor({ dir: join(dir, 'p'), proxy: real.host })
  try {
    const cdp = await sup.start()
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' })
    const pg = await openPage(cdp, targetId)
    const text = async () => (await cdp.send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true }, pg.sessionId)).result.value
    const before = fx.stats.getsA.length + fx.stats.getsB
    const seen = []
    for (const url of [fx.a + '/login', fx.b + '/pay', 'http://localhost:' + fx.pa + '/login', 'http://[::1]:' + fx.pa + '/', 'http://[::ffff:127.0.0.1]:' + fx.pa + '/login', 'http://2130706433:' + fx.pa + '/login', 'http://0x7f.0.0.1:' + fx.pa + '/login', 'http://evil.test:' + fx.pa + '/login', 'http://meta.test/latest/meta-data/']) {
      await navigate(pg, url, 6000)
      seen.push(url + ' -> ' + (await text()).slice(0, 60).replace(/\s+/g, ' '))
    }
    ok('N2 nine spellings of this computer (and a name that points to it) were tried in Chrome: nothing reached either fixture site', fx.stats.getsA.length + fx.stats.getsB === before && !seen.some((x) => /Sign in|Pay/.test(x)), { before, now: fx.stats.getsA.length + fx.stats.getsB, seen })
    await navigate(pg, 'http://public.test/hello', 8000)
    ok('N3 a public name loads through the proxy', /public site for public.test/.test(await text()), await text())
    // the allowance by name lets the fixture be reached on purpose (what the live check will use)
    real.allow('127.0.0.1:' + fx.pa)
    await navigate(pg, fx.a + '/blank', 8000)
    ok('an allowed name and port is reachable (the live check relies on it; here the proxy\'s dial lands on the stand-in site)', /public site for 127.0.0.1:/.test(await text()), await text())
    // N1 control: the same browser WITHOUT the proxy flags goes straight to loopback, and the proxy never hears of it
    await sup.stop()
    const open = createSupervisor({ dir: join(dir, 'q') })
    const c2 = await open.start()
    const t2 = await c2.send('Target.createTarget', { url: 'about:blank' })
    const pg2 = await openPage(c2, t2.targetId)
    const lookupsBefore = real.log.counts.lookups
    await navigate(pg2, fx.a + '/blank', 8000)
    ok('N1 (control) without the proxy flags Chrome reaches loopback directly, and the proxy saw nothing', /nothing to sign in to/.test((await c2.send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true }, pg2.sessionId)).result.value) && real.log.counts.lookups === lookupsBefore)
    await open.stop()
  } catch (e) {
    ok('the browser part ran without an error', false, String(e && e.stack ? e.stack : e))
  } finally {
    fx.close(); real.close(); await sup.stop().catch(() => {}); rmSync(dir, { recursive: true, force: true })
  }
}
proxy.close(); site.close(); site.closeAllConnections?.()
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
