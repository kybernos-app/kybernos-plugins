// the workspace feed reader: one explicit read, fail-closed, no network in this test.
//   node packages/kybernos-plugin/test-workspace-feed-read.mjs
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { isPublicAddress, isPublicV4, isPublicV6, makeTransport, readWorkspaceFeed } from './workspace-feed-read.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const PUBLIC = '93.184.216.34'
const lookupPublic = async () => [{ address: PUBLIC, family: 4 }]
const htmlHeaders = { 'content-type': 'text/html; charset=utf-8' }

// ── address guard ──────────────────────────────────────────────────────────────────────────────────────────────
{
  for (const ip of ['0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '192.0.2.1', '198.18.0.1', '224.0.0.1', '255.255.255.255', 'not-an-ip', '']) {
    assert.equal(isPublicAddress(ip), false, ip + ' must be refused')
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '172.32.0.1']) assert.equal(isPublicV4(ip), true, ip)
  for (const ip of ['::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'ff02::1', '64:ff9b::7f00:1', '2002:7f00:1::1', '2001::1', '2001:db8::1', '100::1', '::ffff:0:127.0.0.1']) {
    assert.equal(isPublicV6(ip), false, ip + ' must be refused')
  }
  for (const ip of ['2606:4700:4700::1111', '2001:4860:4860::8888', '::ffff:8.8.8.8', '2002:808:808::1']) assert.equal(isPublicAddress(ip), true, ip)
  ok('address guard: private, loopback, link-local, metadata, CGNAT, reserved, mapped/NAT64/6to4/Teredo refused; public v4/v6 allowed')
}

// ── no network for a refused input ─────────────────────────────────────────────────────────────────────────────
{
  let calls = 0
  const transport = async () => { calls += 1; throw new Error('should not be reached') }
  const lookup = async () => { calls += 1; return [{ address: PUBLIC, family: 4 }] }
  const bad = [
    [{ kind: 'ftp', url: 'https://example.com/' }, 'bad-kind'],
    [{ kind: 'web', url: 'http://example.com/' }, 'bad-url'],
    [{ kind: 'web', url: 'file:///etc/passwd' }, 'bad-url'],
    [{ kind: 'web', url: 'https://user:pass@example.com/' }, 'credentials'],
    [{ kind: 'web', url: 'https://example.com:8443/' }, 'bad-port'],
    [{ kind: 'web', url: 'https://localhost/' }, 'bad-host'],
    [{ kind: 'web', url: 'https://intranet/' }, 'bad-host'],
    [{ kind: 'web', url: 'https://127.0.0.1/' }, 'blocked-address'],
    [{ kind: 'web', url: 'https://[::1]/' }, 'blocked-address'],
    [{ kind: 'web', url: 'https://[::ffff:127.0.0.1]/' }, 'blocked-address'],
    [{ kind: 'web', url: 'https://169.254.169.254/latest/meta-data/' }, 'blocked-address'],
    [{ kind: 'web', url: 'not a url' }, 'bad-url'],
    [{ kind: 'web' }, 'bad-url'],
    [{ kind: 'mqtt', url: 'https://example.com/', topic: 'a' }, 'bad-url'],
    [{ kind: 'mqtt', url: 'mqtt://example.com/', topic: 'a' }, 'bad-url'],
    [{ kind: 'mqtt', url: 'mqtts://example.com:1883/', topic: 'a' }, 'bad-port'],
    [{ kind: 'mqtt', url: 'mqtts://example.com/path', topic: 'a' }, 'bad-url'],
    [{ kind: 'mqtt', url: 'mqtts://example.com/', topic: '' }, 'bad-topic'],
    [{ kind: 'mqtt', url: 'mqtts://example.com/', topic: 'shop/#' }, 'bad-topic'],
    [{ kind: 'mqtt', url: 'mqtts://example.com/', topic: 'shop/+' }, 'bad-topic'],
    [{ kind: 'mqtt', url: 'mqtts://example.com/', topic: 'a\u0000b' }, 'bad-topic'],
    [{ kind: 'mqtt', url: 'mqtts://127.0.0.1/', topic: 'a' }, 'blocked-address'],
    [null, 'bad-input'],
    ['web', 'bad-input']
  ]
  for (const [input, code] of bad) {
    const r = await readWorkspaceFeed(input, { lookup, transport })
    assert.deepEqual(r, { ok: false, error: code }, JSON.stringify(input))
  }
  assert.equal(calls, 0, 'no lookup and no transport for a refused input')
  ok('bad scheme, credentials, non-default port, bare/intranet host, private literal, MQTT wildcard topic refused before any network call')
}

// ── DNS results: every address must be public, the first checked one is pinned ────────────────────────────────
{
  let seen = null
  const transport = async (a) => { seen = a; return { status: 200, headers: htmlHeaders, body: Buffer.from('ok') } }
  let r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/page?x=1' }, {
    lookup: async () => [{ address: PUBLIC, family: 4 }, { address: '10.0.0.5', family: 4 }],
    transport
  })
  assert.deepEqual(r, { ok: false, error: 'blocked-address' })
  assert.equal(seen, null, 'one private answer poisons the whole resolution')

  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: async () => [], transport })
  assert.deepEqual(r, { ok: false, error: 'dns' })
  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: async () => { throw new Error('ENOTFOUND') }, transport })
  assert.deepEqual(r, { ok: false, error: 'dns' })

  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/page?x=1#frag' }, {
    lookup: async () => [{ address: '2606:4700:4700::1111', family: 6 }, { address: PUBLIC, family: 4 }],
    transport
  })
  assert.deepEqual(r, { ok: true, text: 'ok' })
  assert.equal(seen.address, '2606:4700:4700::1111', 'connects to the checked address, not a fresh DNS answer')
  assert.equal(seen.family, 6)
  assert.equal(seen.url.protocol, 'https:')
  assert.equal(seen.url.host, 'example.com')
  assert.equal(seen.headersOnly, false)
  assert.equal(seen.maxBytes, 256 * 1024)
  assert.equal(typeof seen.signal, 'object', 'an abort signal is passed to the transport')
  ok('every resolved address must be public; one private answer refuses the read; the first public address is pinned for the connection')
}

// ── web result rules ──────────────────────────────────────────────────────────────────────────────────────────
{
  const run = (res, opts = {}) => readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: async () => res, ...opts })
  assert.deepEqual(await run({ status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"a":1}') }), { ok: true, text: '{"a":1}' })
  assert.deepEqual(await run({ status: 200, headers: { 'content-type': 'application/rss+xml' }, body: Buffer.from('<rss/>') }), { ok: true, text: '<rss/>' })
  assert.deepEqual(await run({ status: 200, headers: { 'content-type': 'application/feed+json' }, body: Buffer.from('[]') }), { ok: true, text: '[]' })
  assert.deepEqual(await run({ status: 302, headers: { location: 'http://127.0.0.1/' }, body: Buffer.alloc(0) }), { ok: false, error: 'redirect' })
  assert.deepEqual(await run({ status: 404, headers: htmlHeaders, body: Buffer.from('nope') }), { ok: false, error: 'http-status' })
  assert.deepEqual(await run({ status: 200, headers: { 'content-type': 'image/png' }, body: Buffer.from('png') }), { ok: false, error: 'content-type' })
  assert.deepEqual(await run({ status: 200, headers: {}, body: Buffer.from('x') }), { ok: false, error: 'content-type' })
  assert.deepEqual(await run({ status: 200, headers: htmlHeaders, body: Buffer.from('abcdefghij') }, { maxBytes: 4 }), { ok: true, text: 'abcd', truncated: true })
  assert.deepEqual(await run({ status: 200, headers: htmlHeaders, body: Buffer.alloc(0) }), { ok: true, text: '' })
  ok('web: textual content types only, 200 only, redirects refused, body bounded by maxBytes')
}

// A persistent web stream need not close before returning its first full event.
{
  let closed = false
  const transport = makeTransport(() => {
    const req = new EventEmitter()
    req.destroy = () => {}
    req.end = () => {
      const res = Object.assign(new EventEmitter(), { headers: { 'content-type': 'text/event-stream' }, statusCode: 200, destroy: () => { closed = true } })
      req.emit('response', res)
      res.emit('data', Buffer.from('data: 23\r\n\r'))
      res.emit('data', Buffer.from('\ndata: 24\r\n\r\n'))
    }
    return req
  })
  const r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/events' }, { lookup: lookupPublic, transport })
  assert.deepEqual(r, { ok: true, text: 'data: 23\r\n\r\n' }); assert.equal(closed, true)
}
// ── audio: metadata/status only, never audio bytes ────────────────────────────────────────────────────────────
{
  let seen = null
  const transport = async (a) => { seen = a; return { status: 200, headers: { 'content-type': 'audio/mpeg', 'content-length': '12345' }, body: Buffer.alloc(0) } }
  let r = await readWorkspaceFeed({ kind: 'audio', url: 'https://example.com/stream.mp3' }, { lookup: lookupPublic, transport })
  assert.deepEqual(r, { ok: true, text: 'status: 200\ncontent-type: audio/mpeg\ncontent-length: 12345' })
  assert.equal(seen.headersOnly, true, 'the transport is told to stop at the headers')
  r = await readWorkspaceFeed({ kind: 'audio', url: 'https://example.com/stream' }, { lookup: lookupPublic, transport: async () => ({ status: 200, headers: { 'content-type': 'application/ogg' }, body: Buffer.alloc(0) }) })
  assert.deepEqual(r, { ok: true, text: 'status: 200\ncontent-type: application/ogg' })
  r = await readWorkspaceFeed({ kind: 'audio', url: 'https://example.com/stream' }, { lookup: lookupPublic, transport: async () => ({ status: 200, headers: htmlHeaders, body: Buffer.from('<audio>') }) })
  assert.deepEqual(r, { ok: false, error: 'content-type' })
  r = await readWorkspaceFeed({ kind: 'audio', url: 'https://example.com/stream' }, { lookup: lookupPublic, transport: async () => ({ status: 302, headers: { location: 'https://elsewhere.example/' }, body: Buffer.alloc(0) }) })
  assert.deepEqual(r, { ok: false, error: 'redirect' })
  ok('audio: headers-only request, reports status + audio content-type + length, refuses non-audio and redirects')
}

// ── abort, timeout, transport errors ──────────────────────────────────────────────────────────────────────────
{
  let calls = 0
  const never = () => new Promise(() => { calls += 1 })
  const ac = new AbortController()
  ac.abort()
  let r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: never, signal: ac.signal })
  assert.deepEqual(r, { ok: false, error: 'cancelled' })
  assert.equal(calls, 0, 'a signal already aborted means no request')

  const live = new AbortController()
  setTimeout(() => live.abort(), 20)
  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: never, signal: live.signal })
  assert.deepEqual(r, { ok: false, error: 'cancelled' })

  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: never, timeoutMs: 30 })
  assert.deepEqual(r, { ok: false, error: 'timeout' })

  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: async () => { throw Object.assign(new Error('secret host details'), { code: 'tls' }) } })
  assert.deepEqual(r, { ok: false, error: 'tls' }, 'only a short code leaves, never the raw message')
  r = await readWorkspaceFeed({ kind: 'web', url: 'https://example.com/' }, { lookup: lookupPublic, transport: async () => { throw new Error('http://10.0.0.1 leaked') } })
  assert.deepEqual(r, { ok: false, error: 'network' })
  ok('abort before and during a read, timeout, and raw errors reduced to short codes')
}

// ── default transport: never plain http, no network reached ───────────────────────────────────────────────────
{
  const t = makeTransport()
  let err = null
  try { await t({ url: new URL('http://example.com/'), address: PUBLIC, family: 4, maxBytes: 10, timeoutMs: 500 }) } catch (e) { err = e }
  assert.equal(err?.code, 'bad-url')
  ok('default transport refuses http before opening a socket')
}

// ── MQTT mock broker ──────────────────────────────────────────────────────────────────────────────────────────
function mqttSocket (broker) {
  const s = new EventEmitter()
  s.writes = []
  s.destroyed = false
  s.write = (buf) => { s.writes.push(Buffer.from(buf)); broker(Buffer.from(buf), s); return true }
  s.end = () => {}
  s.destroy = () => { s.destroyed = true }
  return s
}
const CONNACK = Buffer.from([0x20, 0x02, 0x00, 0x00])
const SUBACK = Buffer.from([0x90, 0x03, 0x00, 0x01, 0x00])
function publishPacket (topic, payload, qos = 0) {
  const t = Buffer.from(topic)
  const body = Buffer.concat([Buffer.from([t.length >> 8, t.length & 255]), t, Buffer.from(payload)])
  return Buffer.concat([Buffer.from([0x30 | (qos << 1)]), Buffer.from([body.length]), body])
}
const later = (fn) => setImmediate(fn)

{
  // happy path: CONNECT → CONNACK → SUBSCRIBE → SUBACK → another topic (ignored) → exact topic (answer), split across chunks
  const sock = mqttSocket((pkt, s) => {
    const type = pkt[0] >> 4
    if (type === 1) {
      const text = pkt.toString('latin1')
      assert.ok(text.includes('MQTT') && text.includes('kyf-'), 'anonymous CONNECT with a random client id')
      assert.equal(pkt[8], 4, 'MQTT protocol level 3.1.1')
      assert.equal(pkt[9], 0xc2, 'clean session, no will, no username/password flag')
      later(() => { s.emit('data', CONNACK.subarray(0, 1)); s.emit('data', CONNACK.subarray(1)) })
    } else if (type === 8) {
      assert.ok(pkt.includes(Buffer.from('shop/orders')))
      assert.equal(pkt[pkt.length - 1], 0, 'QoS 0 requested')
      later(() => {
        s.emit('data', Buffer.concat([SUBACK, publishPacket('other/topic', 'ignore me')]))
        const msg = publishPacket('shop/orders', '{"order":42}')
        s.emit('data', msg.subarray(0, 5))
        s.emit('data', msg.subarray(5))
      })
    }
  })
  const r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com', topic: 'shop/orders' }, {
    lookup: lookupPublic,
    connect: async (a) => { assert.equal(a.port, 8883); assert.equal(a.hostname, 'broker.example.com'); assert.equal(a.address, PUBLIC); return sock }
  })
  assert.deepEqual(r, { ok: true, text: '{"order":42}' })
  assert.ok(sock.writes.some((w) => w[0] === 0xe0), 'DISCONNECT sent after the answer')
  ok('MQTT: CONNECT/CONNACK/SUBSCRIBE/SUBACK, other topics ignored, exact topic payload returned, DISCONNECT sent')
}

{
  // refusals
  const refused = (reply) => readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, {
    lookup: lookupPublic,
    connect: async () => mqttSocket((pkt, s) => { if ((pkt[0] >> 4) === 1) later(() => s.emit('data', reply)) })
  })
  assert.deepEqual(await refused(Buffer.from([0x20, 0x02, 0x00, 0x05])), { ok: false, error: 'mqtt-connect-refused' })
  assert.deepEqual(await refused(Buffer.from([0x90, 0x03, 0x00, 0x01, 0x80])), { ok: false, error: 'mqtt-subscribe-refused' })

  // never matching topic → timeout, never a guessed payload
  const mismatch = mqttSocket((pkt, s) => {
    if ((pkt[0] >> 4) === 1) later(() => s.emit('data', Buffer.concat([CONNACK, SUBACK, publishPacket('other', 'x')])))
  })
  let r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, { lookup: lookupPublic, connect: async () => mismatch, timeoutMs: 40 })
  assert.deepEqual(r, { ok: false, error: 'timeout' })
  assert.ok(mismatch.destroyed, 'socket destroyed after the timeout')

  // qos 1 publish refused, malformed packet refused, oversize payload refused
  const qos1 = mqttSocket((pkt, s) => { if ((pkt[0] >> 4) === 1) later(() => s.emit('data', Buffer.concat([CONNACK, SUBACK, publishPacket('t', 'x', 1)]))) })
  r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, { lookup: lookupPublic, connect: async () => qos1 })
  assert.deepEqual(r, { ok: false, error: 'mqtt-qos' })

  const malformed = mqttSocket((pkt, s) => { if ((pkt[0] >> 4) === 1) later(() => s.emit('data', Buffer.from([0x20, 0xff, 0xff, 0xff, 0xff, 0xff]))) })
  r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, { lookup: lookupPublic, connect: async () => malformed })
  assert.deepEqual(r, { ok: false, error: 'mqtt-protocol' })

  const big = mqttSocket((pkt, s) => { if ((pkt[0] >> 4) === 1) later(() => s.emit('data', Buffer.concat([CONNACK, SUBACK, publishPacket('t', 'toolong')]))) })
  r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, { lookup: lookupPublic, connect: async () => big, maxBytes: 3 })
  assert.deepEqual(r, { ok: false, error: 'too-large' })

  // TLS connect failure
  r = await readWorkspaceFeed({ kind: 'mqtt', url: 'mqtts://broker.example.com/', topic: 't' }, {
    lookup: lookupPublic,
    connect: async () => { throw Object.assign(new Error('cert'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' }) }
  })
  assert.deepEqual(r, { ok: false, error: 'network' }, 'connect errors outside the transport are reduced to a short code')
  ok('MQTT: refused connection, refused subscription, timeout on another topic, QoS 1, malformed and oversize packets all fail with short codes')
}

console.log('workspace feed read — ' + pass + ' ok')
