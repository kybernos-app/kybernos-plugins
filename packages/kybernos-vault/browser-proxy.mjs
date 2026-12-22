// kybernos-vault — the forward proxy of the dedicated Chrome: PUBLIC ADDRESSES ONLY (lot 4, probe N1-N4).
//
// Chrome is started with `--proxy-server=http://127.0.0.1:<port>` and `--proxy-bypass-list=<-loopback>` (browser-chrome.mjs): every request, loopback included, comes here with the
// NAME it wants. The proxy resolves that name ONCE, refuses it when any answer is not a public address, and connects to the address it checked: a DNS answer that changes between
// the check and the connection cannot matter. Why not a check by URL in the browser: a name that looks public but maps to 127.0.0.1 passes it (probe N4).
//
// Refused whatever the spelling: loopback, private, link-local (cloud metadata), CGNAT, multicast, reserved, and every IPv4-mapped / NAT64 / 6to4 / Teredo IPv6 address (they embed an
// IPv4 address; Chrome sends `[::ffff:127.0.0.1]` as `::ffff:7f00:1`: a first version of the probe let it through). The owner's own sites (localhost, a private range, his own app on :3080)
// are therefore refused by default.
//
// Allowances: `allow('host:port')` lets ONE name and port reach a non-public address (a per-task allowance by name is a later option; there is no screen for it, and the seam is here so
// that it does not need a rewrite). `KYBERNOS_BROWSER_ALLOW` (a comma list) seeds it, read by Hands' environment, which the model cannot set.
import http from 'node:http'
import net from 'node:net'
import dns from 'node:dns'

// Special-purpose ranges (IANA), one list per family (Node matches an IPv4 address against ::ffff:0:0/96 rules, so they cannot share a list).
const NOT_PUBLIC_4 = new net.BlockList()
const NOT_PUBLIC_6 = new net.BlockList()
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) NOT_PUBLIC_4.addSubnet(a, n, 'ipv4')
for (const [a, n] of [['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) NOT_PUBLIC_6.addSubnet(a, n, 'ipv6')

/** Is this a literal address that anyone on the internet can be reached at? Anything that is not an address at all is `false`. */
export const isPublicIp = (ip) => net.isIPv4(ip) ? !NOT_PUBLIC_4.check(ip, 'ipv4') : net.isIPv6(ip) ? !NOT_PUBLIC_6.check(ip, 'ipv6') : false

const MAX_LOG = 200
const MAX_SOCKETS = 256
const CONNECT_TIMEOUT_MS = 15_000
const IDLE_TIMEOUT_MS = 120_000
const bare = (h) => String(h).replace(/^\[|\]$/g, '')

/**
 * `resolve(name)`: `[{ address }]` (default: the system resolver, all answers). `dial({ host, port })`: a connected socket to an address (default `net.connect`; the tests redirect it).
 * `allow`: the `host:port` names allowed to reach a non-public address. Returns `{ port, host, log, allow(), disallow(), allowed(), close() }`.
 * `log.refused` keeps the last 200 refusals (`{ at, target, why }`: the host and the reason, never a path or a header); `log.counts` is `{ allowed, refused, lookups }`.
 */
export async function startPublicProxy ({ resolve = (h) => dns.promises.lookup(h, { all: true }), dial = ({ host, port }) => net.connect({ host, port }), allow = [], now = () => Date.now() } = {}) {
  const allowSet = new Set()
  const norm = (hp) => String(hp).toLowerCase().replace(/^\[([^\]]+)\]/, '$1')
  const addAllow = (hp) => { if (typeof hp === 'string' && /^(\[[^\]]+\]|[^\s:[\]]+):\d{1,5}$/.test(hp)) allowSet.add(norm(hp)) }
  for (const hp of allow) addAllow(hp)
  const log = { refused: [], counts: { allowed: 0, refused: 0, lookups: 0 } }
  const refuse = (target, why) => { log.counts.refused += 1; log.refused.push({ at: now(), target, why }); if (log.refused.length > MAX_LOG) log.refused.shift(); return { ok: false, why } }
  const sockets = new Set()

  // The one check. `hostname` is what Chrome sent; `port` the port it wants.
  const check = async (hostname, port) => {
    const name = bare(hostname).toLowerCase()
    const target = name + ':' + port
    const permitted = allowSet.has(name + ':' + port)
    log.counts.lookups += 1
    let list
    try { list = net.isIP(name) ? [{ address: name }] : await resolve(name) } catch (e) { return refuse(target, 'the name does not resolve') }
    if (!Array.isArray(list) || list.length === 0) return refuse(target, 'the name does not resolve')
    const bad = permitted ? undefined : list.find((x) => !isPublicIp(x.address)) // ONE non-public answer among public ones refuses the name
    if (bad !== undefined) return refuse(target, 'not a public address (' + (net.isIP(name) ? 'an address on this computer or network' : 'the name points to one') + ')')
    log.counts.allowed += 1
    return { ok: true, ip: (list.find((x) => net.isIPv4(x.address)) ?? list[0]).address }
  }

  const server = http.createServer(async (req, res) => {
    let target
    try { target = new URL(req.url) } catch (e) { res.writeHead(400); res.end(); return }
    if (target.protocol !== 'http:') { res.writeHead(400); res.end(); return }
    const port = Number(target.port || 80)
    const v = await check(target.hostname, port)
    if (!v.ok) { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('Refused by the vault browser: ' + v.why + '.'); return }
    const headers = { ...req.headers, host: target.host }
    for (const h of Object.keys(headers)) if (/^proxy-/i.test(h)) delete headers[h]
    headers.connection = 'close'
    const up = http.request({ method: req.method, path: target.pathname + target.search, headers, createConnection: () => dial({ host: v.ip, port }), timeout: CONNECT_TIMEOUT_MS }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res) })
    up.on('timeout', () => up.destroy())
    up.on('error', () => { if (!res.headersSent) { res.writeHead(502); res.end() } else res.destroy() })
    req.pipe(up)
  })
  server.on('connection', (s) => { if (sockets.size >= MAX_SOCKETS) { s.destroy(); return } sockets.add(s); s.on('close', () => sockets.delete(s)); s.on('error', () => {}) })
  server.on('connect', async (req, sock, head) => {
    const m = /^(\[[^\]]+\]|[^:]+):(\d+)$/.exec(req.url ?? '')
    if (m === null) { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return }
    const port = Number(m[2])
    const v = await check(m[1], port)
    if (!v.ok) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return }
    let done = false
    const up = dial({ host: v.ip, port })
    sockets.add(up)
    up.setTimeout(CONNECT_TIMEOUT_MS, () => { if (!done) { sock.end('HTTP/1.1 504 Gateway Timeout\r\n\r\n'); up.destroy() } })
    up.once('connect', () => {
      done = true
      up.setTimeout(IDLE_TIMEOUT_MS, () => { up.destroy(); sock.destroy() })
      sock.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head && head.length > 0) up.write(head)
      up.pipe(sock)
      sock.pipe(up)
    })
    up.on('error', () => { if (!done) sock.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); sock.destroy() })
    up.on('close', () => sockets.delete(up))
    sock.on('error', () => up.destroy())
    sock.on('close', () => up.destroy())
  })
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen))
  return {
    port: server.address().port,
    host: '127.0.0.1:' + server.address().port,
    log,
    allow: addAllow,
    disallow: (hp) => { allowSet.delete(norm(hp)) },
    allowed: () => [...allowSet],
    close: () => { server.close(); for (const s of sockets) s.destroy(); server.closeAllConnections?.() }
  }
}
