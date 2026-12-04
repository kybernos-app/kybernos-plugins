// The icon of a site: the SSRF guard, the redirects, the image checks, the cache and the 7-day miss. The network is a stub (a fake world of names and pages);
// the real transport is tried once against a local fake server on 127.0.0.1. Nothing reaches the internet.
//   node packages/kybernos-vault/test-favicon.mjs
import { createServer } from 'node:http'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createIconStore, isPublicAddress, sniffImage, iconLinks, makeTransport, MAX_ICON_BYTES, MAX_HTML_BYTES, MISS_TTL_MS } from './vault-favicon.mjs'

let failed = 0
let total = 0
const ok = (name, cond, detail) => {
  total += 1
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const tmp = () => mkdtempSync(join(tmpdir(), 'kbicon-'))

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 1)])
const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0]), Buffer.alloc(60, 2)])
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
const html = (body) => Buffer.from('<!doctype html><html><head>' + body + '</head><body></body></html>')
const res = (status, body = Buffer.alloc(0), headers = {}) => ({ status, body, headers })

/** A fake world. `dns`: host -> addresses; `pages`: url -> response or function. Every call is recorded. */
function world ({ dns, pages, failHosts = [] }) {
  const calls = []
  const lookups = []
  return {
    calls,
    lookups,
    lookup: async (host) => { lookups.push(host); if (dns[host] === undefined) throw new Error('ENOTFOUND'); return dns[host].map((address) => ({ address, family: address.includes(':') ? 6 : 4 })) },
    transport: async ({ url, address, family, maxBytes, timeoutMs }) => {
      calls.push({ url: url.href, address, family, maxBytes, timeoutMs })
      if (failHosts.includes(url.hostname)) throw new Error('socket hang up')
      const p = pages[url.href]
      const r = typeof p === 'function' ? p() : (p ?? res(404))
      const body = r.body.length > maxBytes ? r.body.subarray(0, maxBytes) : r.body
      return { status: r.status, headers: r.headers ?? {}, body, truncated: r.body.length > maxBytes }
    }
  }
}
const DNS = { 'example.com': ['93.184.216.34'], 'www.example.com': ['93.184.216.34'], 'cdn.example.net': ['151.101.1.1', '2606:4700::1111'] }

console.log('addresses')
{
  const publicIps = ['93.184.216.34', '8.8.8.8', '1.1.1.1', '151.101.1.1', '2606:4700::1111', '2a00:1450:4007:80f::200e', '::ffff:8.8.8.8', '2002:0808:0808::1']
  const privateIps = ['127.0.0.1', '127.1.2.3', '10.0.0.1', '10.255.255.255', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '169.254.0.1', '100.64.0.1', '0.0.0.0', '0.1.2.3', '224.0.0.1', '240.0.0.1', '255.255.255.255', '198.18.0.1', '192.0.2.1', '198.51.100.1', '203.0.113.1',
    '::', '::1', '::2', 'fe80::1', 'fd00:ec2::254', 'fc00::1', 'fec0::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:169.254.169.254', '::ffff:a00:1', '64:ff9b::7f00:1', '2002:7f00:1::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '2001:db8::1', '::127.0.0.1', 'not an ip', '999.1.1.1']
  ok('public addresses are accepted', publicIps.every(isPublicAddress), publicIps.filter((a) => !isPublicAddress(a)))
  ok('private, loopback, link-local, metadata, reserved and tunnelled addresses are refused', privateIps.every((a) => !isPublicAddress(a)), privateIps.filter(isPublicAddress))
  ok('172.15 and 172.32 are public', isPublicAddress('172.15.0.1') && isPublicAddress('172.32.0.1'))
}

console.log('images and links')
{
  ok('png, ico, jpeg, gif and webp are recognised by their first bytes', sniffImage(PNG) === 'image/png' && sniffImage(ICO) === 'image/x-icon' && sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0])) === 'image/jpeg' && sniffImage(Buffer.from('GIF89a......')) === 'image/gif' && sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')) === 'image/webp')
  ok('svg, html, an empty file and a zero-image ico are not images', sniffImage(SVG) === null && sniffImage(html('')) === null && sniffImage(Buffer.alloc(0)) === null && sniffImage(Buffer.from([0, 0, 1, 0, 0, 0, 0, 0])) === null)
  ok('a page gives its icon links, plain icons before touch icons, quotes of any kind', iconLinks('<link rel="apple-touch-icon" href="/t.png"><link rel=\'shortcut icon\' href=\'/a.ico\'><LINK REL=icon HREF=/b.png><link rel="stylesheet" href="/x.css"><link rel="mask-icon" href="/m.svg">').join() === '/a.ico,/b.png,/t.png')
}

console.log('finding the icon')
{
  const dir = tmp()
  const w = world({ dns: DNS, pages: { 'https://example.com/favicon.ico': res(200, PNG) } })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  ok('the site\'s own /favicon.ico is asked, at the address that was resolved', (await icons.fetchIcon('https://example.com/some/path?q=1')).found === true && w.calls.length === 1 && w.calls[0].url === 'https://example.com/favicon.ico' && w.calls[0].address === '93.184.216.34')
  const got = icons.get('https://example.com')
  ok('the icon comes back as a data URI of the same bytes', got.dataUri === 'data:image/png;base64,' + PNG.toString('base64'))
  ok('it is kept in <dir>/icons under a hash, not under the site name, with a small meta file', (() => { const f = readdirSync(join(dir, 'icons')).sort(); return f.length === 2 && f.every((n) => /^[0-9a-f]{32}\.(img|json)$/.test(n)) && !JSON.stringify(f).includes('example') })())
  ok('the meta has the time and found, and no site name', (() => { const f = readdirSync(join(dir, 'icons')).find((n) => n.endsWith('.json')); const m = JSON.parse(readFileSync(join(dir, 'icons', f), 'utf8')); return m.found === true && typeof m.fetchedAt === 'number' && !JSON.stringify(m).includes('example') })())
  ok('the files are mode 0600', process.platform === 'win32' || readdirSync(join(dir, 'icons')).every((n) => (statSync(join(dir, 'icons', n)).mode & 0o777) === 0o600))
  await icons.fetchIcon('https://example.com')
  ok('a second ask is answered from the disk: the site is asked once', w.calls.length === 1)
  ok('the same site written another way (case, path) is the same icon', icons.get('HTTPS://Example.com/other').dataUri === got.dataUri)
  ok('a site with no icon kept answers null; an invalid address too', icons.get('https://other.example.org').dataUri === null && icons.get('not a url').dataUri === null && icons.get(undefined).dataUri === null)
  ok('no cookie and no credential can be sent: the transport has no place for one, and the request carries only a URL and an address', Object.keys(w.calls[0]).sort().join() === 'address,family,maxBytes,timeoutMs,url' && w.calls[0].maxBytes === MAX_ICON_BYTES + 1)
  rmSync(dir, { recursive: true, force: true })
}
{
  // The page's own link when /favicon.ico gives nothing usable.
  const dir = tmp()
  const w = world({
    dns: DNS,
    pages: {
      'https://example.com/favicon.ico': res(200, html('<h1>not an image</h1>')),
      'https://example.com/': res(200, html('<link rel="stylesheet" href="/s.css"><link rel="icon" type="image/svg+xml" href="/logo.svg"><link rel="icon" href="assets/fav.png">')),
      'https://example.com/logo.svg': res(200, SVG),
      'https://example.com/assets/fav.png': res(200, PNG)
    }
  })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  ok('a /favicon.ico that is HTML is refused and the home page\'s icon link is used (relative, after an svg that is refused)', (await icons.fetchIcon('https://example.com')).found === true && icons.get('https://example.com').dataUri.startsWith('data:image/png;base64,') && w.calls.map((c) => new URL(c.url).pathname).join() === '/favicon.ico,/,/logo.svg,/assets/fav.png', w.calls.map((c) => c.url))
  ok('the home page is read up to 256 KiB only', w.calls[1].maxBytes === MAX_HTML_BYTES)
  rmSync(dir, { recursive: true, force: true })
}
{
  const dir = tmp()
  const inline = 'data:image/png;base64,' + PNG.toString('base64')
  const w = world({ dns: DNS, pages: { 'https://example.com/': res(200, html('<link rel="icon" href="' + inline + '">')) } })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  ok('an icon inlined as a data URI in the page is taken with no further request', (await icons.fetchIcon('https://example.com')).found === true && w.calls.length === 2)
  rmSync(dir, { recursive: true, force: true })
}
{
  // An icon link on another host: followed (the site chose it), checked like the first.
  const dir = tmp()
  const w = world({ dns: DNS, pages: { 'https://example.com/': res(200, html('<link rel="icon" href="https://cdn.example.net/i.ico">')), 'https://cdn.example.net/i.ico': res(200, ICO) } })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  ok('an icon the page declares on its own CDN host is found, at the first resolved address of that host', (await icons.fetchIcon('https://example.com')).found === true && w.calls.at(-1).address === '151.101.1.1' && icons.get('https://example.com').dataUri.startsWith('data:image/x-icon'))
  rmSync(dir, { recursive: true, force: true })
}
{
  // Sizes and cap.
  const dir = tmp()
  const big = Buffer.concat([PNG, Buffer.alloc(MAX_ICON_BYTES, 3)])
  const exact = Buffer.concat([PNG, Buffer.alloc(MAX_ICON_BYTES - PNG.length, 3)])
  const w = world({ dns: DNS, pages: { 'https://example.com/favicon.ico': res(200, big), 'https://www.example.com/favicon.ico': res(200, exact) } })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  ok('an image above 16 KiB is refused', (await icons.fetchIcon('https://example.com')).found === false)
  ok('an image of exactly 16 KiB is kept', (await icons.fetchIcon('https://www.example.com')).found === true && Buffer.from(icons.get('https://www.example.com').dataUri.split(',')[1], 'base64').length === MAX_ICON_BYTES)
  const long = html('<!-- ' + 'x'.repeat(MAX_HTML_BYTES) + ' --><link rel="icon" href="/late.png">')
  const w2 = world({ dns: DNS, pages: { 'https://example.com/': res(200, long), 'https://example.com/late.png': res(200, PNG) } })
  ok('an icon link after the first 256 KiB of the page is not read', (await createIconStore({ dir: tmp(), lookup: w2.lookup, transport: w2.transport }).fetchIcon('https://example.com')).found === false && !w2.calls.some((c) => c.url.endsWith('late.png')))
  rmSync(dir, { recursive: true, force: true })
}

console.log('a miss is not retried for 7 days')
{
  const dir = tmp()
  let t = 1_000_000
  const w = world({ dns: DNS, pages: {} })
  const icons = createIconStore({ dir, now: () => t, lookup: w.lookup, transport: w.transport })
  ok('a site with no icon gives found false and the miss is written', (await icons.fetchIcon('https://example.com')).found === false && readdirSync(join(dir, 'icons')).length === 1)
  const n = w.calls.length
  t += MISS_TTL_MS - 1000
  await icons.fetchIcon('https://example.com')
  ok('it is not asked again before 7 days', w.calls.length === n)
  t += 2000
  w.calls.length = 0
  await icons.fetchIcon('https://example.com')
  ok('it is asked again after 7 days', w.calls.length > 0)
  const w2 = world({ dns: DNS, pages: {}, failHosts: ['example.com'] })
  const dir2 = tmp()
  const offline = createIconStore({ dir: dir2, lookup: w2.lookup, transport: w2.transport })
  ok('a network failure is not a miss: nothing is written, the next try goes out', (await offline.fetchIcon('https://example.com')).found === false && !readdirSync(dir2).includes('icons') && ((await offline.fetchIcon('https://example.com')), w2.calls.length === 4))
  const w3 = world({ dns: DNS, pages: { 'https://example.com/favicon.ico': () => { throw new Error('boom') } } })
  const dir3 = tmp()
  const slow = { ...w3, transport: async (a) => { await new Promise((r) => setTimeout(r, 20)); return w3.transport(a) } }
  const parallel = createIconStore({ dir: dir3, lookup: slow.lookup, transport: slow.transport })
  await Promise.all([parallel.fetchIcon('https://example.com'), parallel.fetchIcon('https://example.com')])
  ok('two asks at once for one site share one lookup', w3.calls.length === 2 /* favicon + home page, once */, w3.calls.map((c) => c.url))
  rmSync(dir, { recursive: true, force: true }); rmSync(dir2, { recursive: true, force: true }); rmSync(dir3, { recursive: true, force: true })
}

console.log('the SSRF guard')
{
  const dir = tmp()
  const evilDns = { 'internal.example.com': ['10.0.0.5'], 'loop.example.com': ['127.0.0.1'], 'meta.example.com': ['169.254.169.254'], 'v6.example.com': ['::1'], 'meta6.example.com': ['fd00:ec2::254'], 'mapped.example.com': ['::ffff:10.0.0.1'], 'mixed.example.com': ['93.184.216.34', '10.0.0.5'], 'mixed2.example.com': ['10.0.0.5', '93.184.216.34'] }
  const pages = {}
  for (const h of Object.keys(evilDns)) { pages['https://' + h + '/favicon.ico'] = res(200, PNG); pages['https://' + h + '/'] = res(200, html('<link rel="icon" href="/i.png">')) }
  const w = world({ dns: { ...DNS, ...evilDns }, pages })
  const icons = createIconStore({ dir, lookup: w.lookup, transport: w.transport })
  const results = []
  for (const h of Object.keys(evilDns)) results.push((await icons.fetchIcon('https://' + h)).found)
  ok('a name that resolves to a private, loopback, metadata or mapped address is never connected to', results.every((r) => r === false) && w.calls.length === 0, w.calls)
  ok('one private address among the answers is enough to refuse the name (in any order)', w.lookups.includes('mixed.example.com') && w.lookups.includes('mixed2.example.com'))
  const literal = []
  for (const o of ['https://10.0.0.1', 'https://192.168.0.10', 'https://169.254.169.254', 'https://[::1]', 'https://[fd00:ec2::254]', 'https://2130706433', 'https://0x7f.1', 'https://127.1']) { try { literal.push((await icons.fetchIcon(o)).found) } catch (e) { literal.push(false) } }
  ok('an address typed as a number (decimal, hex, short forms, IPv6) is judged by what it is, with no lookup and no connection', literal.every((r) => r === false) && w.calls.length === 0, literal)
  ok('a local address is never asked, http or https, and nothing is written', (await icons.fetchIcon('http://localhost:3000')).found === false && (await icons.fetchIcon('https://localhost')).found === false && (await icons.fetchIcon('http://127.0.0.1:8080')).found === false && (await icons.fetchIcon('https://app.localhost')).found === false && w.calls.length === 0 && w.lookups.every((h) => !/localhost/.test(h)))
  ok('http for another site is refused by the origin rule', await (async () => { try { await icons.fetchIcon('http://example.com'); return false } catch (e) { return /https/.test(e.message) } })())
  ok('the home page\'s icon link to a private host is refused', await (async () => {
    const w1 = world({ dns: { ...DNS, 'intranet.example.com': ['10.1.1.1'] }, pages: { 'https://example.com/': res(200, html('<link rel="icon" href="https://intranet.example.com/i.png"><link rel="icon" href="http://example.com/i.png"><link rel="icon" href="https://10.0.0.1/i.png">')) } })
    const r = await createIconStore({ dir: tmp(), lookup: w1.lookup, transport: w1.transport }).fetchIcon('https://example.com')
    return r.found === false && !w1.calls.some((c) => /intranet|10\.0\.0\.1|^http:/.test(c.url))
  })())
  rmSync(dir, { recursive: true, force: true })
}

console.log('redirects')
{
  const redirect = (to) => res(302, Buffer.alloc(0), { location: to })
  const run = async (pages, dns = { ...DNS, 'evil.example.org': ['192.168.1.1'], 'good.example.org': ['203.0.114.7'], 'meta.example.org': ['169.254.169.254'] }) => {
    const w = world({ dns, pages })
    const icons = createIconStore({ dir: tmp(), lookup: w.lookup, transport: w.transport })
    const r = await icons.fetchIcon('https://example.com')
    return { r, w, icons }
  }
  let o = await run({ 'https://example.com/favicon.ico': redirect('https://good.example.org/i.png'), 'https://good.example.org/i.png': res(200, PNG) })
  ok('a redirect to another public host is followed and its address pinned', o.r.found === true && o.w.calls.at(-1).address === '203.0.114.7')
  o = await run({ 'https://example.com/favicon.ico': redirect('https://evil.example.org/i.png'), 'https://evil.example.org/i.png': res(200, PNG), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect to a private address is refused before any connection to it', o.r.found === false && !o.w.calls.some((c) => c.address === '192.168.1.1'))
  o = await run({ 'https://example.com/favicon.ico': redirect('https://169.254.169.254/latest/meta-data/'), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect to the metadata address is refused', o.r.found === false && !o.w.calls.some((c) => c.address === '169.254.169.254'))
  o = await run({ 'https://example.com/favicon.ico': redirect('http://good.example.org/i.png'), 'http://good.example.org/i.png': res(200, PNG), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect to another scheme (http) is refused', o.r.found === false && !o.w.calls.some((c) => c.url.startsWith('http:')))
  o = await run({ 'https://example.com/favicon.ico': redirect('ftp://good.example.org/i.png'), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect to ftp is refused', o.r.found === false)
  o = await run({ 'https://example.com/favicon.ico': redirect('/a'), 'https://example.com/a': redirect('/b'), 'https://example.com/b': redirect('/c'), 'https://example.com/c': res(200, PNG) })
  ok('three redirects are followed (relative ones too)', o.r.found === true)
  o = await run({ 'https://example.com/favicon.ico': redirect('/a'), 'https://example.com/a': redirect('/b'), 'https://example.com/b': redirect('/c'), 'https://example.com/c': redirect('/d'), 'https://example.com/d': res(200, PNG), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a fourth redirect is refused', o.r.found === false && !o.w.calls.some((c) => c.url.endsWith('/d')))
  o = await run({ 'https://example.com/favicon.ico': redirect('/favicon.ico'), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect loop ends', o.r.found === false && o.w.calls.length < 10)
  o = await run({ 'https://example.com/favicon.ico': res(302), 'https://example.com/': res(200, Buffer.alloc(0)) })
  ok('a redirect with no destination ends in a miss', o.r.found === false)
}

console.log('the real transport, against a local fake server')
{
  const seen = []
  const server = createServer((req, rsp) => {
    seen.push({ url: req.url, headers: req.headers })
    if (req.url === '/favicon.ico') { rsp.setHeader('Set-Cookie', 'a=b'); rsp.end(PNG); return }
    if (req.url === '/big') { rsp.write(Buffer.alloc(40000, 1)); setTimeout(() => rsp.end(Buffer.alloc(40000, 1)), 10); return }
    if (req.url === '/slow') return // never answers
    rsp.statusCode = 404; rsp.end('no')
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  const t = makeTransport({ allowHttp: true })
  const base = (path) => ({ url: new URL('http://icons.test:' + port + path), address: '127.0.0.1', family: 4 })
  const r1 = await t({ ...base('/favicon.ico'), maxBytes: MAX_ICON_BYTES + 1, timeoutMs: 2000 })
  ok('it connects to the given address and sends the site name as Host', r1.status === 200 && r1.body.equals(PNG) && seen[0].headers.host === 'icons.test:' + port)
  ok('the request has a generic User-Agent, no cookie, no authorization and no compression', /^Mozilla\/5\.0 \(compatible; IconFetch/.test(seen[0].headers['user-agent']) && seen[0].headers.cookie === undefined && seen[0].headers.authorization === undefined && seen[0].headers['accept-encoding'] === 'identity' && !JSON.stringify(seen[0].headers).includes(process.env.USER ?? '\u0000no-user'))
  const r2 = await t({ ...base('/big'), maxBytes: 1000, timeoutMs: 2000 })
  ok('the body stops at the cap and says it was cut', r2.truncated === true && r2.body.length === 1000)
  const r3 = await t({ ...base('/slow'), maxBytes: 1000, timeoutMs: 150 }).then(() => 'answered', (e) => e.message)
  ok('a server that never answers is dropped at the timeout', r3 === 'timeout', r3)
  ok('http is refused by the transport unless the test asks for it', await makeTransport()({ ...base('/favicon.ico'), maxBytes: 100, timeoutMs: 500 }).then(() => false, (e) => /https/.test(e.message)))
  ok('a connection error is an error, not a hang', await t({ url: new URL('http://icons.test:1/'), address: '127.0.0.1', family: 4, maxBytes: 100, timeoutMs: 500 }).then(() => false, () => true))
  server.close()
}

console.log('\n' + (total - failed) + ' ✓  ' + failed + ' ✗')
process.exit(failed === 0 ? 0 : 1)
