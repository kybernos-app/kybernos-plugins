// May a site be drawn in the Browser tab's frame (frame-check.mjs)? No network: the names and the answers are given.
//   node packages/kybernos-plugin/test-frame-check.mjs
import http from 'node:http'
import { framable, frameCheck } from './frame-check.mjs'

let failed = 0
const ok = (name, cond, detail) => { console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail))); if (!cond) failed += 1 }
const APP = 'http://127.0.0.1:3080'
const SITE = 'https://shop.example/'
const csp = (v) => ({ 'content-security-policy': v })

console.log('what the headers say')
for (const [name, headers, want] of [
  ['nothing said', {}, true],
  ['X-Frame-Options: DENY', { 'x-frame-options': 'DENY' }, false],
  ['X-Frame-Options: SAMEORIGIN', { 'x-frame-options': 'SameOrigin' }, false],
  ['a value no browser knows', { 'x-frame-options': 'ALLOWALL' }, true],
  ["frame-ancestors 'none'", csp("default-src 'self'; frame-ancestors 'none'"), false],
  ["frame-ancestors 'self'", csp("frame-ancestors 'self'"), false],
  ['frame-ancestors with nothing', csp('frame-ancestors'), false],
  ['frame-ancestors *', csp('frame-ancestors *'), true],
  ['frame-ancestors * wins over DENY', { ...csp('frame-ancestors *'), 'x-frame-options': 'DENY' }, true],
  ['another site only', csp('frame-ancestors https://partner.example'), false],
  ['this app, by name and any port', csp('frame-ancestors http://127.0.0.1:*'), true],
  ['this app, by name and port', csp('frame-ancestors http://127.0.0.1:3080'), true],
  ['this app, another port', csp('frame-ancestors http://127.0.0.1:4000'), false],
  ['https only', csp('frame-ancestors https:'), false],
  ['two policies: both must accept', csp("frame-ancestors *, frame-ancestors 'none'"), false],
  ['a policy that says nothing of frames', csp("default-src 'none'"), true]
]) ok(name + ' → ' + (want ? 'yes' : 'no'), framable(headers, APP, SITE) === want)
ok('a wildcard of sub-domains', framable(csp('frame-ancestors https://*.kybernos.app'), 'https://pc.kybernos.app', SITE) && !framable(csp('frame-ancestors https://*.kybernos.app'), 'https://kybernos.app.evil.example', SITE))

console.log('asking')
const asked = []
const world = { 'a.example': { status: 301, headers: { location: 'https://b.example/x' } }, 'b.example': { status: 200, headers: { 'x-frame-options': 'DENY' } }, 'in.example': { status: 302, headers: { location: 'http://intranet.example/' } }, 'loop.example': { status: 302, headers: { location: '/again' } }, 'open.example': { status: 200, headers: {} } }
const opts = { appOrigin: APP, lookup: async (h) => { if (h === 'nowhere.example') throw new Error('ENOTFOUND'); return [{ address: h === 'intranet.example' ? '192.168.1.4' : h === 'mixed.example' ? '10.0.0.1' : '93.184.216.34', family: 4 }] }, ask: async ({ url }) => { asked.push(url.href); const a = world[url.hostname]; if (a === undefined) throw new Error('refused'); return a } }
const say = async (u) => { const r = await frameCheck(u, opts); return (r.frame ? 'yes ' : 'no ') + r.why }
ok('a redirection is followed, the last page decides', await say('https://a.example/') === 'no refuses' && asked.join() === 'https://a.example/,https://b.example/x', asked)
ok('a site that accepts', await say('https://open.example/') === 'yes accepts')
asked.length = 0
for (const u of ['http://localhost:5173/', 'http://127.0.0.1/', 'http://[::1]:3000/', 'http://192.168.1.4/', 'http://169.254.169.254/latest/', 'https://mixed.example/', 'http://[::ffff:127.0.0.1]/']) {
  const r = await frameCheck(u, { ...opts, lookup: async (h) => (h === 'localhost' ? [{ address: '127.0.0.1', family: 4 }] : opts.lookup(h)) })
  ok(u + ' is left to the frame, never asked', r.frame === true && r.why === 'local' && asked.length === 0, r)
}
ok('a redirection to this network is not followed', await say('https://in.example/') === 'yes local' && asked.join() === 'https://in.example/', asked)
ok('a loop ends', await say('https://loop.example/') === 'yes no-answer' && asked.length < 9)
ok('no answer, no such name, another scheme, credentials, not an address: left to the frame', await say('https://down.example/') === 'yes no-answer' && await say('https://nowhere.example/') === 'yes no-answer' && await say('file:///etc/passwd') === 'yes not-asked' && await say('https://u:p@b.example/') === 'yes not-asked' && await say('nope') === 'yes not-an-address')

console.log('the real request, to a site of this test')
{
  let sawCookie = false
  const site = http.createServer((req, res) => { sawCookie ||= req.headers.cookie !== undefined; if (req.url === '/slow') return; res.writeHead(200, { 'x-frame-options': 'SAMEORIGIN' }); res.write('x'.repeat(1000)) })
  await new Promise((r) => site.listen(0, '127.0.0.1', r))
  const port = site.address().port
  // The name is public for the check; the connection is sent to the test's site by the port alone.
  const { request } = await import('node:http')
  const ask = ({ url, timeoutMs }) => new Promise((resolve, reject) => { const q = request({ host: '127.0.0.1', port, path: url.pathname, timeout: timeoutMs }, (r) => { resolve({ status: r.statusCode, headers: r.headers }); r.destroy() }); q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', reject); q.end() })
  ok('the headers of a page that never ends', (await frameCheck('http://site.example/', { ...opts, ask })).frame === false && sawCookie === false)
  const t0 = Date.now()
  ok('a site that never answers does not hold the pane', (await frameCheck('http://site.example/slow', { ...opts, ask, timeoutMs: 300 })).why === 'no-answer' && Date.now() - t0 < 2000)
  site.close(); site.closeAllConnections()
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
