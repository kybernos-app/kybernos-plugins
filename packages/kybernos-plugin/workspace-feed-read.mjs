// Workspace feed reader: ONE explicit, one-shot read of a public source, for a workspace tool.
//
//   await readWorkspaceFeed({ kind: 'web',   url: 'https://example.com/feed.xml' })
//   await readWorkspaceFeed({ kind: 'audio', url: 'https://example.com/stream.mp3' })   // metadata/status only, never audio bytes
//   await readWorkspaceFeed({ kind: 'mqtt',  url: 'mqtts://broker.example.com', topic: 'shop/orders' })
//   -> { ok: true, text } | { ok: false, error: '<short-code>' }
//
// Nothing here connects by itself: the caller asks for one read and the function does exactly one GET (or one MQTT subscribe-and-wait).
//
// Fail-closed rules (same model as packages/kybernos-vault/vault-favicon.mjs):
//  - https only (mqtts only for MQTT), no credentials in the URL, default port only (443 / 8883), no redirects followed, no cookies, no auth header;
//  - the host is resolved here and EVERY resolved address must be public (no loopback, private, link-local, CGNAT, metadata, reserved,
//    IPv6 mapped/NAT64/6to4/Teredo forms); the connection then goes to the checked address, so a second DNS answer cannot move it;
//  - TLS certificate verification stays on, SNI/Host keep the real host name;
//  - no decompression asked for, body capped (256 KiB web, 64 KiB MQTT payload), time capped (default 10 s), caller's AbortSignal honoured;
//  - errors are short codes only, never a raw message, URL, host or payload.
//
// The network pieces are injectable for tests (no test touches the network): `lookup(hostname)` -> [{address, family}],
// `transport({url, address, family, timeoutMs, headersOnly, signal})` -> {status, headers, body}, `connect({hostname, address, family, port, timeoutMs, signal})` -> TLS socket.
import { isIP } from 'node:net'
import { lookup as dnsLookup } from 'node:dns/promises'
import { request as httpsRequest } from 'node:https'
import { connect as tlsConnect } from 'node:tls'
import { randomBytes } from 'node:crypto'

export const MAX_WEB_BYTES = 256 * 1024
export const MAX_MQTT_BYTES = 64 * 1024
export const MAX_TOPIC_BYTES = 1024
export const REQUEST_TIMEOUT_MS = 10000
export const MAX_PACKET_BYTES = MAX_MQTT_BYTES + 2048
const USER_AGENT = 'Mozilla/5.0 (compatible; KybernosFeedRead/1.0)'
const PORTS = { https: new Set(['', '443']), mqtts: new Set(['', '8883']) }
const ERRORS = new Set([
  'bad-kind', 'bad-input', 'bad-url', 'credentials', 'bad-port', 'bad-host', 'bad-topic',
  'blocked-address', 'dns', 'timeout', 'cancelled', 'network', 'tls',
  'redirect', 'http-status', 'content-type', 'too-large',
  'mqtt-protocol', 'mqtt-connect-refused', 'mqtt-subscribe-refused', 'mqtt-qos'
])

const codeError = (code) => Object.assign(new Error(code), { code })
const fail = (error) => ({ ok: false, error })

// ── addresses ──────────────────────────────────────────────────────────────────────────────────────────────────
const v4 = (a) => a.split('.').map(Number)
/** IPv4 text to true when it is a public, routable address. */
export function isPublicV4 (text) {
  const p = v4(String(text))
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
  let s = String(text).split('%')[0].toLowerCase()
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
  if (g.slice(0, 4).every((x) => x === 0) && g[4] === 0xffff && g[5] === 0) return false // IPv4-translated (not the mapped form)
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

export const isPublicAddress = (ip) => { const k = isIP(String(ip)); return k === 4 ? isPublicV4(ip) : k === 6 ? isPublicV6(ip) : false }

// ── input ──────────────────────────────────────────────────────────────────────────────────────────────────────
function bareHost (hostname) {
  const h = String(hostname).toLowerCase()
  return h.startsWith('[') && h.endsWith(']') ? h.slice(1, -1) : h
}

function parseTarget (raw, scheme) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048 || /[\u0000-\u001f\u007f\s]/.test(raw)) return { error: 'bad-url' }
  let u
  try { u = new URL(raw) } catch (e) { return { error: 'bad-url' } }
  if (u.protocol !== scheme + ':') return { error: 'bad-url' }
  if (u.username !== '' || u.password !== '') return { error: 'credentials' }
  if (!PORTS[scheme].has(u.port)) return { error: 'bad-port' }
  const host = bareHost(u.hostname)
  if (host === '' || host.length > 253) return { error: 'bad-host' }
  if (isIP(host) === 0) {
    if (!host.includes('.') || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return { error: 'bad-host' }
    if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.home.arpa')) return { error: 'bad-host' }
  }
  return { url: u, host, port: u.port !== '' ? Number(u.port) : (scheme === 'https' ? 443 : 8883) }
}

async function resolveTarget (host, lookup) {
  const literal = isIP(host)
  if (literal !== 0) return isPublicAddress(host) ? { address: host, family: literal } : { error: 'blocked-address' }
  let list
  try { list = await lookup(host) } catch (e) { return { error: 'dns' } }
  if (!Array.isArray(list) || list.length === 0) return { error: 'dns' }
  for (const entry of list) {
    if (entry === null || typeof entry !== 'object' || !isPublicAddress(entry.address)) return { error: 'blocked-address' }
  }
  const first = list[0]
  return { address: first.address, family: first.family === 4 || first.family === 6 ? first.family : isIP(first.address) }
}

// ── default network pieces ─────────────────────────────────────────────────────────────────────────────────────
export const defaultLookup = async (hostname) => (await dnsLookup(hostname, { all: true, verbatim: true })).map((a) => ({ address: a.address, family: a.family }))

function mapNetError (e) {
  const c = e !== null && typeof e === 'object' ? e.code : undefined
  if (typeof c === 'string' && ERRORS.has(c)) return codeError(c)
  if (typeof c === 'string' && (/CERT|TLS|DEPTH_ZERO|SELF_SIGNED|ALTNAME|UNABLE_TO_VERIFY|HOSTNAME_MISMATCH/.test(c))) return codeError('tls')
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN' || c === 'EAI_NODATA') return codeError('dns')
  return codeError('network')
}

/** One HTTPS GET to an address that was already checked. No cookie, no auth, no decompression, body capped; `headersOnly` stops at the headers. */
export function makeTransport (request = httpsRequest) {
  return ({ url, address, family, maxBytes, timeoutMs, headersOnly, signal }) => new Promise((resolve, reject) => {
    if (url.protocol !== 'https:') { reject(codeError('bad-url')); return }
    const hostName = bareHost(url.hostname)
    let done = false
    const req = request({
      host: address,
      family,
      port: url.port !== '' ? Number(url.port) : 443,
      path: url.pathname + url.search,
      method: 'GET',
      servername: isIP(hostName) === 0 ? hostName : undefined,
      headers: { Host: url.host, 'User-Agent': USER_AGENT, Accept: '*/*;q=0.8', 'Accept-Encoding': 'identity', Connection: 'close' },
      agent: false,
      rejectUnauthorized: true
    })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      fn(value)
    }
    const onAbort = () => { req.destroy(); finish(reject, codeError('cancelled')) }
    const timer = setTimeout(() => { req.destroy(); finish(reject, codeError('timeout')) }, timeoutMs)
    if (signal !== undefined) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    req.on('error', (e) => finish(reject, mapNetError(e)))
    req.on('response', (res) => {
      if (headersOnly) {
        const out = { status: res.statusCode, headers: res.headers, body: Buffer.alloc(0), truncated: false }
        res.destroy()
        finish(resolve, out)
        return
      }
      const chunks = []
      const sse = mediaTypeOf(res.headers) === 'text/event-stream'
      let suffix = ''
      let size = 0
      let truncated = false
      res.on('data', (c) => {
        if (truncated || done) return
        if (sse) {
          // A live SSE connection may never close. Complete one event, including a split CRLF boundary.
          const sample = suffix + c.subarray(0, maxBytes - size).toString('latin1')
          const boundary = /\r?\n\r?\n/.exec(sample)
          if (boundary) {
            chunks.push(c.subarray(0, boundary.index + boundary[0].length - suffix.length))
            end(); res.destroy(); return
          }
          suffix = sample.slice(-3)
        }
        size += c.length
        if (size > maxBytes) { chunks.push(c.subarray(0, c.length - (size - maxBytes))); truncated = true; res.destroy(); return }
        chunks.push(c)
      })
      const end = () => finish(resolve, { status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), truncated })
      res.on('end', end)
      res.on('close', () => { if (truncated) end() })
      res.on('error', (e) => { if (!truncated) finish(reject, mapNetError(e)) })
    })
    req.end()
  })
}

/** One TLS connection to an address that was already checked (MQTTS). Certificate verification is on, SNI keeps the real host name. */
export function makeMqttConnect () {
  return ({ hostname, address, family, port, timeoutMs, signal }) => new Promise((resolve, reject) => {
    let done = false
    const sock = tlsConnect({
      host: address,
      family,
      port,
      servername: isIP(hostname) === 0 ? hostname : undefined,
      rejectUnauthorized: true,
      minVersion: 'TLSv1.2'
    })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      fn(value)
    }
    const onAbort = () => { sock.destroy(); finish(reject, codeError('cancelled')) }
    const timer = setTimeout(() => { sock.destroy(); finish(reject, codeError('timeout')) }, timeoutMs)
    if (signal !== undefined) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    sock.on('error', (e) => { finish(reject, mapNetError(e)); sock.destroy() })
    sock.once('secureConnect', () => finish(resolve, sock))
  })
}

// ── content types ──────────────────────────────────────────────────────────────────────────────────────────────
function mediaTypeOf (headers) {
  const raw = headers !== null && typeof headers === 'object' ? (headers['content-type'] ?? '') : ''
  if (typeof raw !== 'string') return ''
  return raw.split(';')[0].trim().toLowerCase().slice(0, 100)
}
const isTextual = (ct) => ct.startsWith('text/') || ct === 'application/json' || ct === 'application/xml' || ct === 'application/xhtml+xml' || ct === 'application/rss+xml' || ct === 'application/atom+xml' || ct.endsWith('+json') || ct.endsWith('+xml')
const isAudio = (ct) => ct.startsWith('audio/') || ct === 'application/ogg'

// ── MQTT 3.1.1 (anonymous, clean session, QoS 0, exact topic) ───────────────────────────────────────────────────
function varint (n) {
  const out = []
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d) } while (n > 0)
  return Buffer.from(out)
}
function mqttString (s) {
  const b = Buffer.from(s, 'utf8')
  const l = Buffer.alloc(2)
  l.writeUInt16BE(b.length)
  return Buffer.concat([l, b])
}
function connectPacket (clientId) {
  const body = Buffer.concat([mqttString('MQTT'), Buffer.from([4, 0xc2, 0, 30]), mqttString(clientId)])
  return Buffer.concat([Buffer.from([0x10]), varint(body.length), body])
}
function subscribePacket (topic, packetId) {
  const body = Buffer.concat([Buffer.from([packetId >> 8, packetId & 255]), mqttString(topic), Buffer.from([0])])
  return Buffer.concat([Buffer.from([0x82]), varint(body.length), body])
}
const DISCONNECT = Buffer.from([0xe0, 0x00])

/** Read one complete MQTT packet from the front of `buf`, or null when more bytes are needed. */
function takePacket (buf) {
  if (buf.length < 2) return null
  let mult = 1
  let len = 0
  let i = 1
  for (;;) {
    if (i >= buf.length) return null
    const digit = buf[i]
    i += 1
    len += (digit & 127) * mult
    if ((digit & 128) === 0) break
    mult *= 128
    if (mult > 128 * 128 * 128) throw codeError('mqtt-protocol')
  }
  if (len > MAX_PACKET_BYTES) throw codeError('too-large')
  if (buf.length < i + len) return null
  return { type: buf[0] >> 4, flags: buf[0] & 15, body: buf.subarray(i, i + len), rest: buf.subarray(i + len) }
}

/**
 * Run CONNECT → CONNACK → SUBSCRIBE → SUBACK → first PUBLISH on the given topic → DISCONNECT on an open socket.
 * Resolves the payload text; rejects with a short code.
 */
function readOneMqttMessage (socket, topic, maxBytes, signal) {
  return new Promise((resolve, reject) => {
    const topicBytes = Buffer.from(topic, 'utf8')
    let buf = Buffer.alloc(0)
    let subscribed = false
    let done = false
    const finish = (fn, value) => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', onAbort)
      socket.removeListener('data', onData)
      socket.removeListener('error', onError)
      socket.removeListener('close', onClose)
      try { socket.write(DISCONNECT) } catch (e) {}
      try { socket.end() } catch (e) {}
      setTimeout(() => { try { socket.destroy() } catch (e) {} }, 100).unref?.()
      fn(value)
    }
    const onAbort = () => finish(reject, codeError('cancelled'))
    const onError = () => finish(reject, codeError('network'))
    const onClose = () => finish(reject, codeError('network'))
    if (signal !== undefined) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    socket.on('error', onError)
    socket.on('close', onClose)
    socket.on('data', onData)
    function onData (chunk) {
      if (done) return
      if (!Buffer.isBuffer(chunk)) chunk = Buffer.from(chunk)
      if (buf.length + chunk.length > MAX_PACKET_BYTES * 2) { finish(reject, codeError('too-large')); return }
      buf = buf.length === 0 ? chunk : Buffer.concat([buf, chunk])
      try {
        for (;;) {
          const pkt = takePacket(buf)
          if (pkt === null) return
          buf = pkt.rest
          if (pkt.type === 2) { // CONNACK
            if (pkt.body.length !== 2) { finish(reject, codeError('mqtt-protocol')); return }
            if (pkt.body[1] !== 0) { finish(reject, codeError('mqtt-connect-refused')); return }
            socket.write(subscribePacket(topic, 1))
          } else if (pkt.type === 9) { // SUBACK
            if (pkt.body.length < 3) { finish(reject, codeError('mqtt-protocol')); return }
            const granted = pkt.body[pkt.body.length - 1]
            if (granted === 0x80) { finish(reject, codeError('mqtt-subscribe-refused')); return }
            if (granted !== 0) { finish(reject, codeError('mqtt-qos')); return }
            subscribed = true
          } else if (pkt.type === 3) { // PUBLISH
            if (!subscribed) { finish(reject, codeError('mqtt-protocol')); return }
            const qos = (pkt.flags >> 1) & 3
            if (qos !== 0) { finish(reject, codeError('mqtt-qos')); return }
            if (pkt.body.length < 2) { finish(reject, codeError('mqtt-protocol')); return }
            const tlen = pkt.body.readUInt16BE(0)
            if (pkt.body.length < 2 + tlen) { finish(reject, codeError('mqtt-protocol')); return }
            const gotTopic = pkt.body.subarray(2, 2 + tlen)
            const payload = pkt.body.subarray(2 + tlen)
            if (!gotTopic.equals(topicBytes)) continue
            if (payload.length > maxBytes) { finish(reject, codeError('too-large')); return }
            finish(resolve, new TextDecoder('utf-8', { fatal: false }).decode(payload))
            return
          } else if (pkt.type === 13 || pkt.type === 6) { // PINGRESP / PUBREL: ignore
            continue
          } // other packet types are ignored
        }
      } catch (e) {
        finish(reject, e !== null && typeof e === 'object' && typeof e.code === 'string' && ERRORS.has(e.code) ? e : codeError('mqtt-protocol'))
      }
    }
    socket.write(connectPacket('kyf-' + randomBytes(9).toString('hex')))
  })
}

// ── public API ─────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Read one public source, once. Returns { ok: true, text } or { ok: false, error } (short code).
 * Options (second argument) are for the caller's AbortSignal and for tests: signal, lookup, transport, connect, timeoutMs, maxBytes.
 */
export async function readWorkspaceFeed (input, opts = {}) {
  const o = opts !== null && typeof opts === 'object' ? opts : {}
  const timeoutMs = Number.isInteger(o.timeoutMs) && o.timeoutMs > 0 ? Math.min(o.timeoutMs, 60000) : REQUEST_TIMEOUT_MS
  const lookup = typeof o.lookup === 'function' ? o.lookup : defaultLookup
  const transport = typeof o.transport === 'function' ? o.transport : makeTransport()
  const connect = typeof o.connect === 'function' ? o.connect : makeMqttConnect()
  const external = o.signal
  if (input === null || typeof input !== 'object') return fail('bad-input')
  const kind = input.kind
  if (kind !== 'web' && kind !== 'audio' && kind !== 'mqtt') return fail('bad-kind')
  const maxBytes = kind === 'mqtt'
    ? (Number.isInteger(o.maxBytes) && o.maxBytes > 0 ? Math.min(o.maxBytes, MAX_MQTT_BYTES) : MAX_MQTT_BYTES)
    : (Number.isInteger(o.maxBytes) && o.maxBytes > 0 ? Math.min(o.maxBytes, MAX_WEB_BYTES) : MAX_WEB_BYTES)

  const ctl = new AbortController()
  let why = null
  const stop = (reason) => { if (why === null) { why = reason; ctl.abort() } }
  const onExternalAbort = () => stop('cancelled')
  if (external !== undefined && external !== null) {
    if (external.aborted) stop('cancelled')
    else external.addEventListener('abort', onExternalAbort, { once: true })
  }
  const timer = setTimeout(() => stop('timeout'), timeoutMs)
  const race = (promise) => new Promise((resolve, reject) => {
    if (why !== null) { reject(codeError(why)); return }
    const onAbort = () => reject(codeError(why ?? 'cancelled'))
    ctl.signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (v) => { ctl.signal.removeEventListener('abort', onAbort); resolve(v) },
      (e) => { ctl.signal.removeEventListener('abort', onAbort); reject(e) }
    )
  })
  let mqttSocket = null
  try {
    if (why !== null) return fail(why)
    const isMqtt = kind === 'mqtt'
    const target = parseTarget(input.url, isMqtt ? 'mqtts' : 'https')
    if (target.error !== undefined) return fail(target.error)
    if (isMqtt) {
      if (target.url.pathname !== '/' && target.url.pathname !== '') return fail('bad-url')
      if (target.url.search !== '' || target.url.hash !== '') return fail('bad-url')
      const topic = input.topic
      if (typeof topic !== 'string' || topic.length === 0) return fail('bad-topic')
      const tbytes = Buffer.byteLength(topic, 'utf8')
      if (tbytes === 0 || tbytes > MAX_TOPIC_BYTES || /[+#\u0000]/.test(topic)) return fail('bad-topic')
      const resolved = await race(resolveTarget(target.host, lookup))
      if (resolved.error !== undefined) return fail(resolved.error)
      const sock = await race(Promise.resolve().then(() => connect({
        hostname: target.host, address: resolved.address, family: resolved.family, port: target.port, timeoutMs, signal: ctl.signal
      })))
      if (sock === null || typeof sock !== 'object' || typeof sock.write !== 'function' || typeof sock.on !== 'function') return fail('network')
      mqttSocket = sock
      if (why !== null) return fail(why)
      const text = await race(readOneMqttMessage(sock, topic, maxBytes, ctl.signal))
      return { ok: true, text }
    }
    const resolved = await race(resolveTarget(target.host, lookup))
    if (resolved.error !== undefined) return fail(resolved.error)
    const headersOnly = kind === 'audio'
    const res = await race(Promise.resolve().then(() => transport({
      url: target.url, address: resolved.address, family: resolved.family, maxBytes, timeoutMs, headersOnly, signal: ctl.signal
    })))
    if (res === null || typeof res !== 'object' || !Number.isInteger(res.status)) return fail('network')
    if (res.status >= 300 && res.status < 400) return fail('redirect')
    if (res.status !== 200) return fail('http-status')
    const ct = mediaTypeOf(res.headers)
    if (kind === 'audio') {
      if (!isAudio(ct)) return fail('content-type')
      const lines = ['status: 200', 'content-type: ' + ct]
      const len = res.headers !== null && typeof res.headers === 'object' ? res.headers['content-length'] : undefined
      if (typeof len === 'string' && /^\d{1,12}$/.test(len)) lines.push('content-length: ' + len)
      return { ok: true, text: lines.join('\n') }
    }
    if (!isTextual(ct)) return fail('content-type')
    const buf = Buffer.isBuffer(res.body) ? res.body.subarray(0, maxBytes) : Buffer.alloc(0)
    const result = { ok: true, text: new TextDecoder('utf-8', { fatal: false }).decode(buf) }
    if (res.truncated || res.body?.length > maxBytes) result.truncated = true
    return result
  } catch (e) {
    const c = e !== null && typeof e === 'object' ? e.code : undefined
    if (why !== null) return fail(why)
    if (typeof c === 'string' && ERRORS.has(c)) return fail(c)
    return fail('network')
  } finally {
    clearTimeout(timer)
    if (external !== undefined && external !== null) external.removeEventListener('abort', onExternalAbort)
    if (mqttSocket !== null) { try { mqttSocket.destroy() } catch (e) {} }
  }
}
