// kybernos-vault — the icon of a website, asked of THE SITE ITSELF, once, and kept on this computer.
//
//   const icons = createIconStore({ dir })          // <dir>/icons/<hash of the origin>.img + .json
//   await icons.fetchIcon('https://example.com')    -> { found: true | false }
//   icons.get('https://example.com')                 -> { dataUri: 'data:image/png;base64,…' } | { dataUri: null }
//
// Never a third-party icon service: it would be told which sites you have an account on. The request goes to the site's own `/favicon.ico` and, when that is
// missing or tiny, to the icons its home page declares (`<link rel="icon" | "shortcut icon" | "apple-touch-icon">`) WHEREVER the page says they live: a site often keeps
// its icons on a CDN of its own (www.amazon.fr declares m.media-amazon.com). That other host is judged exactly like the site (https only, every resolved address public,
// redirects checked again, same size and time caps), and it is only ever a host the site itself named. The best size wins (about 64 px, at least 32 when there is one).
// The request carries no cookie, no credential and a generic User-Agent, and happens once per site: a found icon is kept, a miss is not retried for 7 days.
//
// The fetch is guarded against being turned into a request to the owner's own network (SSRF): only https is asked (an address on this computer is never
// asked at all); the host name is resolved here and EVERY address must be public (no private, loopback, link-local, metadata or reserved range, no IPv6
// mapped or tunnelled form of one); the connection goes to the address that was checked, so a second DNS answer cannot change it; a redirect is followed at
// most 3 times, never to another scheme, and is checked again like the first address. An answer is accepted only as a png, ico, jpeg, gif or webp image
// (by its first bytes, never by what the server says; no svg, which can carry script) of at most 16 KiB. The home page is read up to 256 KiB, each request
// has 5 seconds, the whole lookup 15.
//
// The network pieces are injected so that a test never touches the network: `lookup(hostname)` -> [{ address, family }] and
// `transport({ url, address, family, maxBytes, timeoutMs })` -> { status, headers, body, truncated }.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { isIP } from 'node:net'
import { lookup as dnsLookup } from 'node:dns/promises'
import { request as httpsRequest } from 'node:https'
import { request as httpRequest } from 'node:http'
import { normalizeOrigin } from './vault-origin.mjs'

export const MAX_ICON_BYTES = 16 * 1024
export const MAX_HTML_BYTES = 256 * 1024
export const REQUEST_TIMEOUT_MS = 5000
export const TOTAL_BUDGET_MS = 15000
export const MAX_REDIRECTS = 3
export const MISS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const USER_AGENT = 'Mozilla/5.0 (compatible; IconFetch/1.0)'

// ── addresses ──────────────────────────────────────────────────────────────────────────────────────────────────
const v4 = (a) => a.split('.').map(Number)
/** IPv4 text to true when it is a public, routable address. */
export function isPublicV4 (text) {
  const p = v4(text)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  const [a, b, c] = p
  if (a === 0 || a === 10 || a === 127) return false // this network, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return false // carrier-grade NAT
  if (a === 169 && b === 254) return false // link-local, and the cloud metadata address 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return false
  if (a === 192 && b === 168) return false
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false // protocol assignments, documentation
  if (a === 192 && b === 88 && c === 99) return false // 6to4 relay
  if (a === 198 && (b === 18 || b === 19)) return false // benchmarking
  if (a === 198 && b === 51 && c === 100) return false
  if (a === 203 && b === 0 && c === 113) return false
  if (a >= 224) return false // multicast, reserved, broadcast
  return true
}

/** The eight 16-bit groups of an IPv6 text (zone id dropped, an embedded IPv4 tail expanded), or null. */
function groupsV6 (text) {
  let s = text.split('%')[0].toLowerCase()
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)
  if (tail !== null) {
    const o = v4(tail[1])
    if (o.some((n) => n > 255)) return null
    s = s.slice(0, -tail[1].length) + ((o[0] << 8) | o[1]).toString(16) + ':' + ((o[2] << 8) | o[3]).toString(16)
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const head = halves[0] === '' ? [] : halves[0].split(':')
  const rest = halves.length === 2 ? (halves[1] === '' ? [] : halves[1].split(':')) : []
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null
  const all = [...head, ...Array(fill).fill('0'), ...rest]
  if (all.length !== 8 || all.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null
  return all.map((g) => parseInt(g, 16))
}

/** IPv6 text to true when it is a public address. Mapped, NAT64, 6to4 and compatible forms are judged by the IPv4 inside; Teredo is refused. */
export function isPublicV6 (text) {
  const g = groupsV6(text)
  if (g === null) return false
  const embedded = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`
  if (g.slice(0, 5).every((x) => x === 0)) { // ::, ::1, ::a.b.c.d, ::ffff:a.b.c.d
    if (g[5] === 0xffff) return isPublicV4(embedded(g[6], g[7]))
    return false
  }
  if (g[0] === 0x64 && g[1] === 0xff9b) return false // NAT64
  if (g[0] === 0x2002) return isPublicV4(embedded(g[1], g[2])) // 6to4
  if (g[0] === 0x2001 && g[1] === 0) return false // Teredo
  if (g[0] === 0x2001 && g[1] === 0xdb8) return false // documentation
  if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return false // discard
  if ((g[0] & 0xfe00) === 0xfc00) return false // unique local (includes fd00:ec2::254, the metadata address)
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return false // link-local, site-local
  if ((g[0] & 0xff00) === 0xff00) return false // multicast
  return true
}

export const isPublicAddress = (ip) => { const k = isIP(ip); return k === 4 ? isPublicV4(ip) : k === 6 ? isPublicV6(ip) : false }

const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
/** An address on this computer: no icon is asked of it. */
export const isLocalHost = (hostname) => { const h = hostname.toLowerCase(); return LOOPBACK_NAMES.has(h) || h.endsWith('.localhost') }

// ── images ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** `image/png` etc. from the first bytes, or null (svg and anything else is refused). */
export function sniffImage (buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0 && (buf[4] | (buf[5] << 8)) > 0) return 'image/x-icon'
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  const head = buf.subarray(0, 6).toString('latin1')
  if (head === 'GIF87a' || head === 'GIF89a') return 'image/gif'
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp'
  return null
}

// ── the default network pieces ─────────────────────────────────────────────────────────────────────────────────
export const defaultLookup = async (hostname) => (await dnsLookup(hostname, { all: true, verbatim: true })).map((a) => ({ address: a.address, family: a.family }))

/**
 * One GET to an address that was already checked. No cookie is sent and none is kept, no decompression is asked for, the body stops at `maxBytes`.
 * `allowHttp` is for the test of this function against a local server only.
 */
export function makeTransport ({ allowHttp = false } = {}) {
  return ({ url, address, family, maxBytes, timeoutMs }) => new Promise((resolve, reject) => {
    const plain = url.protocol === 'http:'
    if (plain && !allowHttp) { reject(new Error('Only https is asked.')); return }
    const req = (plain ? httpRequest : httpsRequest)({
      host: address,
      family,
      port: url.port !== '' ? Number(url.port) : (plain ? 80 : 443),
      path: url.pathname + url.search,
      method: 'GET',
      servername: isIP(url.hostname) === 0 && !plain ? url.hostname : undefined,
      headers: { Host: url.host, 'User-Agent': USER_AGENT, Accept: 'image/*,text/html;q=0.8,*/*;q=0.5', 'Accept-Encoding': 'identity' },
      agent: false
    })
    const timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs)
    req.on('error', (e) => { clearTimeout(timer); reject(e) })
    req.on('response', (res) => {
      const chunks = []
      let size = 0
      let truncated = false
      res.on('data', (c) => {
        if (truncated) return
        size += c.length
        if (size > maxBytes) { chunks.push(c.subarray(0, c.length - (size - maxBytes))); truncated = true; res.destroy(); return }
        chunks.push(c)
      })
      const end = () => { clearTimeout(timer); resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), truncated }) }
      res.on('end', end)
      res.on('close', () => { if (truncated) end() })
      res.on('error', (e) => { if (!truncated) { clearTimeout(timer); reject(e) } })
    })
    req.end()
  })
}

// ── the page's own icon links ──────────────────────────────────────────────────────────────────────────────────
const attr = (tag, name) => {
  const m = new RegExp('[\\s/]' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag)
  return m === null ? null : (m[1] ?? m[2] ?? m[3])
}
const unescapeAttr = (s) => s.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;/g, "'")

/** The pixel size a `sizes` attribute declares (`32x32`, `16x16 48x48`: the largest; `any` or nothing: 0 = unknown). */
const declaredSize = (value) => { let best = 0; for (const m of String(value ?? '').matchAll(/(\d{1,4})x(\d{1,4})/gi)) best = Math.max(best, Math.min(Number(m[1]), Number(m[2]))); return best }

/** How good an icon of `size` pixels (0 = unknown) is for a 30 to 44 px tile: about 64 is ideal, under 32 is poor, unknown is middling. */
export const sizeScore = (size) => (size <= 0 ? 1 : size < 32 ? size / 32 : 10 - Math.abs(size - 64) / 32)

/** The icon links of an HTML page: `{ href, size, touch }`, the plain icons before the touch icons, the better declared size first inside each (at most 6). */
export function iconCandidates (html) {
  const plain = []
  const touch = []
  for (const m of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attr(m[0], 'rel') ?? '').toLowerCase().split(/\s+/)
    const href = attr(m[0], 'href')
    if (href === null || href.trim() === '') continue
    const item = { href: unescapeAttr(href.trim()), size: declaredSize(attr(m[0], 'sizes')) }
    if (rel.includes('icon')) plain.push({ ...item, touch: false })
    else if (rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed')) touch.push({ ...item, touch: true })
  }
  const byScore = (a, b) => sizeScore(b.size) - sizeScore(a.size)
  return [...plain.sort(byScore), ...touch.sort(byScore)].slice(0, 6)
}

/** The pixel size of an image read from its first bytes (the largest entry of an .ico), or 0 when it cannot be told. */
export function imageSize (buf) {
  const sane = (n) => (Number.isInteger(n) && n >= 1 && n <= 1024 ? n : 0) // a header that says more is not believed (such an image could not be 16 KiB)
  try {
    const mime = sniffImage(buf)
    if (mime === 'image/png') return sane(Math.min(buf.readUInt32BE(16), buf.readUInt32BE(20)))
    if (mime === 'image/x-icon') { let best = 0; for (let i = 0; i < buf.readUInt16LE(4) && 6 + 16 * i + 2 <= buf.length; i++) best = Math.max(best, buf[6 + 16 * i] || 256); return sane(best) }
    if (mime === 'image/gif') return sane(Math.min(buf.readUInt16LE(6), buf.readUInt16LE(8)))
    if (mime === 'image/jpeg') {
      for (let i = 2; i + 9 < buf.length;) {
        if (buf[i] !== 0xff) { i++; continue }
        const marker = buf[i + 1]
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return sane(Math.min(buf.readUInt16BE(i + 5), buf.readUInt16BE(i + 7)))
        i += 2 + buf.readUInt16BE(i + 2)
      }
      return 0
    }
    if (mime === 'image/webp') {
      const kind = buf.subarray(12, 16).toString('latin1')
      if (kind === 'VP8X') return sane(Math.min(buf.readUIntLE(24, 3), buf.readUIntLE(27, 3)) + 1)
      if (kind === 'VP8L') { const b = buf.readUInt32LE(21); return sane(Math.min((b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1)) }
      if (kind === 'VP8 ') return sane(Math.min(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff))
    }
  } catch (e) { /* a truncated header: unknown */ }
  return 0
}

function dataUriImage (href) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/is.exec(href)
  if (m === null || m[2] === undefined || m[3].length > MAX_ICON_BYTES * 2) return null
  const buf = Buffer.from(m[3], 'base64')
  return buf.length <= MAX_ICON_BYTES && sniffImage(buf) !== null ? buf : null
}

// ── the store ──────────────────────────────────────────────────────────────────────────────────────────────────
const keyOf = (origin) => createHash('sha256').update(origin).digest('hex').slice(0, 32)

/**
 * `dir`: the vault folder (icons go in `<dir>/icons`). `lookup` and `transport` can be replaced (tests). `allowLoopbackForTests` turns the guard off so a
 * local fake server can be used: it is never passed by the vault.
 */
export function createIconStore ({ dir, now = () => Date.now(), lookup = defaultLookup, transport, allowLoopbackForTests = false }) {
  const folder = join(dir, 'icons')
  const send = transport ?? makeTransport({ allowHttp: allowLoopbackForTests })
  const inflight = new Map()

  const metaPath = (k) => join(folder, k + '.json')
  const imgPath = (k) => join(folder, k + '.img')
  const readMeta = (k) => { try { const m = JSON.parse(readFileSync(metaPath(k), 'utf8')); return m !== null && typeof m === 'object' ? m : null } catch (e) { return null } }
  const writeAtomic = (path, data) => { const tmp = path + '.' + process.pid + '.tmp'; writeFileSync(tmp, data, { mode: 0o600 }); renameSync(tmp, path); try { chmodSync(path, 0o600) } catch (e) { /* not on every platform */ } }
  const record = (k, found, mime, buf) => {
    mkdirSync(folder, { recursive: true, mode: 0o700 })
    if (found) writeAtomic(imgPath(k), buf)
    writeAtomic(metaPath(k), JSON.stringify({ v: 1, fetchedAt: now(), found, mime: found ? mime : null, bytes: found ? buf.length : 0 }))
  }

  /** Resolve and judge a URL's host; returns the address to connect to, or throws a refusal. */
  async function checked (url) {
    if (url.protocol !== 'https:' && !(allowLoopbackForTests && url.protocol === 'http:')) throw refusal('Only https is asked.')
    if (url.username !== '' || url.password !== '') throw refusal('An address with a user name is not asked.')
    const host = url.hostname.replace(/^\[|\]$/g, '')
    if (allowLoopbackForTests) return { address: isIP(host) !== 0 ? host : (await lookup(host))[0].address, family: isIP(host) === 6 ? 6 : 4 }
    if (isLocalHost(host)) throw refusal('An address on this computer is not asked.')
    const kind = isIP(host)
    const addresses = kind !== 0 ? [{ address: host, family: kind }] : await lookup(host)
    if (!Array.isArray(addresses) || addresses.length === 0) throw new Error('The name does not resolve.')
    for (const a of addresses) if (!isPublicAddress(a.address)) throw refusal('This address is on a private or reserved network.')
    return addresses[0]
  }
  const refusal = (m) => Object.assign(new Error(m), { refused: true })

  /** GET with the guard on the first address and on every redirect. Returns { status, body, truncated, url } of the final answer. */
  async function get (start, maxBytes, deadline) {
    let url = start
    for (let hops = 0; ; hops++) {
      const left = deadline - now()
      if (left <= 0) throw new Error('timeout')
      const target = await checked(url)
      const res = await send({ url, address: target.address, family: target.family, maxBytes, timeoutMs: Math.min(REQUEST_TIMEOUT_MS, left) })
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers?.location
        if (typeof loc !== 'string' || loc === '') return { status: res.status, body: Buffer.alloc(0), truncated: false, url }
        if (hops >= MAX_REDIRECTS) throw refusal('Too many redirects.')
        let next
        try { next = new URL(loc, url) } catch (e) { throw refusal('A redirect to an address that is not valid.') }
        if (next.protocol !== url.protocol) throw refusal('A redirect to another scheme.')
        url = next
        continue
      }
      return { status: res.status, body: res.body, truncated: res.truncated === true, url }
    }
  }

  const imageOf = (res) => (res.status === 200 && !res.truncated && res.body.length <= MAX_ICON_BYTES ? sniffImage(res.body) : null)

  async function discover (origin, deadline) {
    const state = { answered: false }
    const attempt = async (fn) => {
      try { const r = await fn(); state.answered = true; return r } catch (e) { if (e.refused === true) state.answered = true; return null }
    }
    const root = new URL(origin)
    let best = null // the best image seen so far: { mime, buf, score }
    const consider = (buf) => {
      const mime = buf === null ? null : sniffImage(buf)
      if (mime === null) return false
      const size = imageSize(buf)
      const score = sizeScore(size)
      if (best === null || score > best.score) best = { mime, buf, score }
      return size === 0 || (size >= 32 && size <= 128) // good enough (or not measurable): no more requests
    }
    const decided = () => ({ found: best === null ? null : { mime: best.mime, buf: best.buf }, answered: state.answered })

    const direct = await attempt(() => get(new URL('/favicon.ico', root), MAX_ICON_BYTES + 1, deadline))
    if (direct !== null && imageOf(direct) !== null && consider(direct.body)) return decided()
    // The home page's own links, on the site or on the host it names (its CDN). Each one goes through the same address checks as the site.
    const page = await attempt(() => get(new URL('/', root), MAX_HTML_BYTES, deadline))
    if (page !== null && page.status === 200) {
      for (const { href } of iconCandidates(page.body.toString('latin1'))) {
        let buf = null
        if (/^data:/i.test(href)) buf = dataUriImage(href)
        else {
          let target
          try { target = new URL(href, page.url) } catch (e) { continue }
          if (target.protocol !== 'https:' && !(allowLoopbackForTests && target.protocol === 'http:')) continue
          const res = await attempt(() => get(target, MAX_ICON_BYTES + 1, deadline))
          buf = res !== null && imageOf(res) !== null ? res.body : null
        }
        if (consider(buf)) break
      }
    }
    return decided()
  }

  return {
    /** Ask the site for its icon unless one is kept or a recent miss says not to. `{ found }`. */
    async fetchIcon (originInput) {
      const origin = normalizeOrigin(originInput)
      const url = new URL(origin)
      if (!allowLoopbackForTests && (url.protocol !== 'https:' || isLocalHost(url.hostname))) return { found: false }
      const k = keyOf(origin)
      const meta = readMeta(k)
      if (meta !== null && meta.found === true && existsSync(imgPath(k))) return { found: true }
      if (meta !== null && meta.found === false && now() - meta.fetchedAt < MISS_TTL_MS) return { found: false }
      if (inflight.has(k)) return inflight.get(k)
      const run = (async () => {
        const { found, answered } = await discover(origin, now() + TOTAL_BUDGET_MS)
        if (found !== null) { record(k, true, found.mime, found.buf); return { found: true } }
        if (answered) record(k, false) // the site answered and has none; a network failure is not a miss, so it can be retried
        return { found: false }
      })().finally(() => inflight.delete(k))
      inflight.set(k, run)
      return run
    },

    /** The kept icon as a data URI, or null. Checked again by its bytes: a damaged file gives null. */
    get (originInput) {
      let origin
      try { origin = normalizeOrigin(originInput) } catch (e) { return { dataUri: null } }
      const k = keyOf(origin)
      const meta = readMeta(k)
      if (meta === null || meta.found !== true) return { dataUri: null }
      try {
        const buf = readFileSync(imgPath(k))
        const mime = sniffImage(buf)
        if (mime === null || buf.length > MAX_ICON_BYTES) return { dataUri: null }
        return { dataUri: 'data:' + mime + ';base64,' + buf.toString('base64') }
      } catch (e) { return { dataUri: null } }
    }
  }
}
