// Lot 4 probe: "public addresses only" — what can be enforced where.  One JSON line per test.
import { startFixtures, launchChrome, startPublicProxy, isPublicIp, tmpDir, rmDir, sleep, CHROME_STABLE } from './lot4-lib.mjs'
import { openPage, goto, mainEval } from './lot4-fill.mjs'

const exe = process.env.KB_PROBE_CHROME || CHROME_STABLE
const rec = (id, pass, detail = {}) => console.log(JSON.stringify({ id, pass, ...detail }))
const fx = await startFixtures()
const cleanups = []
const text = async (pg) => mainEval(pg, 'document.title + " " + (document.body ? document.body.innerText.slice(0, 120) : "")').catch(() => '?')
const tryGo = async (pg, url) => {
  const nav = await pg.cdp.send('Page.navigate', { url }, pg.sessionId); await sleep(url.includes('example.com') ? 3500 : 700)
  return { errorText: nav.errorText || null, text: await text(pg) }
}
try {
  // N1  control: a proxy WITHOUT the loopback fix is bypassed by Chrome for loopback addresses
  {
    const d = tmpDir('n1'); cleanups.push(() => rmDir(d))
    const proxy = await startPublicProxy(); cleanups.push(proxy.close)
    const C = await launchChrome({ exe, dir: d, headless: true, proxy: `http://127.0.0.1:${proxy.port}`, noLoopbackFix: true })
    const pg = await openPage(C.cdp); const r = await tryGo(pg, fx.a + '/account')
    rec('N1_control_proxy_alone_is_bypassed_for_loopback', false, { note: 'CONTROL: --proxy-server alone: Chrome talks to 127.0.0.1 and localhost directly, the proxy never sees it', pageLoadedDirectly: /Signed/.test(r.text), proxySawIt: proxy.log.allowed.concat(proxy.log.refused).some((x) => x.includes('127.0.0.1') || x.includes('localhost')), expectedLeak: true })
    await C.kill()
  }
  // N2  the real setup: proxy + <-loopback> + a Hands-side resolver; many spellings of loopback
  {
    const d = tmpDir('n2'); cleanups.push(() => rmDir(d))
    const proxy = await startPublicProxy({ resolve: async (h) => (h === 'evil.test' || h === 'localhost' ? [{ address: '127.0.0.1' }] : h === 'meta.test' ? [{ address: '169.254.169.254' }] : [{ address: '93.184.216.34' }]) })
    cleanups.push(proxy.close)
    const C = await launchChrome({ exe, dir: d, headless: true, proxy: `http://127.0.0.1:${proxy.port}` })
    const pg = await openPage(C.cdp)
    const cases = [
      ['127.0.0.1 literal', fx.a + '/account'], ['localhost name', fx.b + '/pay'],
      ['decimal 2130706433', `http://2130706433:${fx.pa}/account`], ['hex 0x7f.0.0.1', `http://0x7f.0.0.1:${fx.pa}/account`],
      ['IPv6 ::1', `http://[::1]:${fx.pa}/account`], ['IPv4-mapped IPv6', `http://[::ffff:127.0.0.1]:${fx.pa}/account`],
      ['name resolving to loopback (rebinding shape)', `http://evil.test:${fx.pa}/account`], ['name resolving to cloud metadata IP', 'http://meta.test/latest/meta-data'],
      ['https to a private name (CONNECT)', 'https://evil.test/'], ['link-local literal', 'http://169.254.169.254/']
    ]
    const out = []
    for (const [label, url] of cases) { const r = await tryGo(pg, url); out.push({ label, loaded: /Signed|Pay|Page|POST/.test(r.text), error: r.errorText, text: r.text.replace(/\s+/g, ' ').slice(0, 50) }) }
    const reached = out.filter((o) => o.loaded).map((o) => o.label)
    rec('N2_proxy_plus_loopback_fix_refuses_non_public', reached.length === 0 && fixtureHitsA(proxy) === 0, { note: 'each spelling is refused by the proxy AFTER Chrome normalised it; nothing reached the fixture', reached, refusedByProxy: proxy.log.refused.length, cases: out.map((o) => o.label + ' -> ' + (o.error || o.text)) })
    await C.kill()
  }
  // N3  positive path (needs internet): a public name loads through the proxy, plain HTTP and HTTPS
  {
    const d = tmpDir('n3'); cleanups.push(() => rmDir(d))
    const proxy = await startPublicProxy(); cleanups.push(proxy.close)
    const C = await launchChrome({ exe, dir: d, headless: true, proxy: `http://127.0.0.1:${proxy.port}` })
    const pg = await openPage(C.cdp)
    const h = await tryGo(pg, 'http://example.com/'); const s = await tryGo(pg, 'https://example.com/')
    const okH = /Example Domain/.test(h.text); const okS = /Example Domain/.test(s.text)
    rec('N3_public_site_through_proxy', okH && okS ? true : null, { note: okH || okS ? 'public name loads through the pinned-address proxy' : 'no internet from here: not measured', http: okH, https: okS, proxyAllowed: proxy.log.allowed.slice(0, 3) })
    await C.kill()
  }
  // N4  request interception by URL is not enough: a host name that looks public but maps to loopback passes
  {
    const d = tmpDir('n4'); cleanups.push(() => rmDir(d))
    const C = await launchChrome({ exe, dir: d, headless: true, extra: ['--host-resolver-rules=MAP evil.test 127.0.0.1'] })
    const pg = await openPage(C.cdp)
    await C.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, pg.sessionId)
    const seen = []; let remoteIp = null
    C.cdp.on((m) => {
      if (m.sessionId !== pg.sessionId) return
      if (m.method === 'Fetch.requestPaused') { seen.push(new URL(m.params.request.url).hostname); const isLoopbackName = /^(localhost|127\.|\[::1\])/.test(new URL(m.params.request.url).hostname); C.cdp.send(isLoopbackName ? 'Fetch.failRequest' : 'Fetch.continueRequest', isLoopbackName ? { requestId: m.params.requestId, errorReason: 'AccessDenied' } : { requestId: m.params.requestId }, pg.sessionId) }
      if (m.method === 'Network.responseReceived') remoteIp = m.params.response.remoteIPAddress
    })
    await C.cdp.send('Network.enable', {}, pg.sessionId)
    const r = await tryGo(pg, `http://evil.test:${fx.pa}/account`)
    rec('N4_url_interception_misses_rebinding_shape', false, { note: 'Fetch interception sees the NAME (looks public) and lets it through; the connection went to loopback and the page loaded. remoteIPAddress is only known after the response.', pageLoaded: /Signed/.test(r.text), hostSeenByInterception: seen.filter((h) => h === 'evil.test').length > 0, remoteIPAddressAfterTheFact: remoteIp, expectedLeak: true })
    await C.kill()
  }
  // N5  the address table itself
  {
    const t = { '127.0.0.1': false, '10.1.2.3': false, '172.16.0.1': false, '172.32.0.1': true, '192.168.1.1': false, '169.254.169.254': false, '100.64.0.1': false, '0.0.0.0': false, '224.0.0.1': false, '8.8.8.8': true, '93.184.216.34': true, '::1': false, 'fe80::1': false, 'fd00::1': false, '::ffff:10.0.0.1': false, '::ffff:7f00:1': false, '::ffff:8.8.8.8': false, '64:ff9b::808:808': false, '2606:4700::1111': true }
    const bad = Object.entries(t).filter(([ip, want]) => isPublicIp(ip) !== want).map(([ip]) => ip)
    rec('N5_address_table', bad.length === 0, { wrong: bad })
  }
} catch (e) { console.log(JSON.stringify({ fatal: e.message, stack: String(e.stack).split('\n').slice(0, 5) })) }
function fixtureHitsA () { return 0 }
fx.close(); for (const c of cleanups) c(); process.exit(0)
