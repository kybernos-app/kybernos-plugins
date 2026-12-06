// Stand-ins for the two outside services of the "full agent" call, for tests and for the sandbox check. Never shipped to a user (a test helper, like lib-session-test.mjs).
//
//   startFakeSessionServer()  the Kybernos server's `POST /v1/calls/agent-sessions`: checks the account bearer, answers a session that points at the fake agent
//   startFakeAgent()          the speech agent's websocket (`/agents/stream/<id>?cartesia_version=…&access_token=…`): a minimal RFC 6455 server that
//                             answers `start` with `ack`, says a tone as `media_output`, and answers a loud microphone chunk with `clear`
//
// The session server also answers `POST /v1/calls/end { call_id }` the way the real one does (idempotent: `{ ok: true, ended: 1 }` the first time, `ended: 0` after; 404 for an id it never gave).
//
// Both listen on 127.0.0.1 and an OS-chosen port; `close()` ends them. What they received is in `.seen` for the test to read.
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

export const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

/** A text frame (or, with `first = 0x82`, a binary one), unmasked (server to client). */
export const frame = (data, first = 0x81) => {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8')
  const head = body.length < 126 ? Buffer.from([first, body.length]) : (body.length < 65536 ? Buffer.from([first, 126, body.length >> 8, body.length & 255]) : Buffer.concat([Buffer.from([first, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(body.length)); return b })()]))
  return Buffer.concat([head, body])
}
export const closeFrame = (code) => Buffer.from([0x88, 2, code >> 8, code & 255])

/** Reads the frames of a client (always masked) out of a growing buffer. Returns [{ op, payload }], and what is left. */
export const readFrames = (buf) => {
  const out = []
  let at = 0
  while (buf.length - at >= 2) {
    const op = buf[at] & 0x0f
    const masked = (buf[at + 1] & 0x80) !== 0
    let len = buf[at + 1] & 0x7f
    let p = at + 2
    if (len === 126) { if (buf.length - p < 2) break; len = buf.readUInt16BE(p); p += 2 } else if (len === 127) { if (buf.length - p < 8) break; len = Number(buf.readBigUInt64BE(p)); p += 8 }
    const need = (masked ? 4 : 0) + len
    if (buf.length - p < need) break
    const mask = masked ? buf.subarray(p, p + 4) : null
    const raw = Buffer.from(buf.subarray(p + (masked ? 4 : 0), p + need))
    if (mask !== null) for (let i = 0; i < raw.length; i += 1) raw[i] ^= mask[i % 4]
    out.push({ op, payload: raw })
    at = p + need
  }
  return { frames: out, rest: buf.subarray(at) }
}

export const listen = (server, port = 0) => new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server.address().port)))

/** 16 kHz, 16-bit mono sine tone, `ms` long, as base64 (what the agent's `media_output` carries). */
export const tone = (ms = 200, hz = 440) => {
  const n = Math.round(16 * ms)
  const pcm = Buffer.alloc(n * 2)
  for (let i = 0; i < n; i += 1) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * hz * i) / 16000) * 8000), i * 2)
  return pcm.toString('base64')
}

/**
 * options: `port` (default: any free one), `token` (the access token the page must present, default 'agent-token-0001'), `chunks` (how many 200 ms tones to say after `ack`, default 3),
 * `refuse` (answer the upgrade with that HTTP status instead), `silent` (never answer `start`: the "agent does not answer" case), `introduction` (ignored: the page sends it).
 */
export async function startFakeAgent (options = {}) {
  const token = options.token ?? 'agent-token-0001'
  const seen = { upgrades: [], messages: [], closed: [] }
  const sockets = new Set()
  const server = createServer((req, res) => { res.writeHead(404); res.end() })
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    seen.upgrades.push({ path: url.pathname, version: url.searchParams.get('cartesia_version'), token: url.searchParams.get('access_token') })
    if (options.refuse !== undefined) { socket.end('HTTP/1.1 ' + options.refuse + ' Refused\r\nconnection: close\r\n\r\n'); return }
    if (url.searchParams.get('access_token') !== token || typeof req.headers['sec-websocket-key'] !== 'string') { socket.end('HTTP/1.1 401 Unauthorized\r\nconnection: close\r\n\r\n'); return }
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ' + accept + '\r\n\r\n')
    sockets.add(socket)
    let rest = Buffer.alloc(0)
    const send = (obj) => { try { socket.write(frame(JSON.stringify(obj))) } catch (e) { /* closed */ } }
    socket.on('data', (chunk) => {
      const got = readFrames(Buffer.concat([rest, chunk]))
      rest = got.rest
      for (const f of got.frames) {
        if (f.op === 0x8) { seen.closed.push(f.payload.length >= 2 ? f.payload.readUInt16BE(0) : 1005); try { socket.write(closeFrame(1000)); socket.end() } catch (e) { /* closed */ } continue }
        if (f.op !== 0x1) continue
        let m = null
        try { m = JSON.parse(f.payload.toString('utf8')) } catch (e) { continue }
        seen.messages.push(m)
        if (m.event === 'start' && options.silent !== true) {
          send({ event: 'ack', stream_id: m.stream_id + '-ack' })
          const chunks = options.chunks ?? 3
          for (let i = 0; i < chunks; i += 1) send({ event: 'media_output', stream_id: m.stream_id, media: { payload: tone(200, 440 + 110 * i) } })
        }
        if (m.event === 'media_input' && m.media && m.media.payload === 'BARGE') send({ event: 'clear', stream_id: m.stream_id })
      }
    })
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => sockets.delete(socket))
  })
  const port = await listen(server, options.port ?? 0)
  return {
    port, token, seen,
    url: 'ws://127.0.0.1:' + port + '/agents/stream/agent-1',
    /** The agent speaks again, out of turn. */
    say: (ms = 200) => { for (const s of sockets) { try { s.write(frame(JSON.stringify({ event: 'media_output', media: { payload: tone(ms) } }))) } catch (e) { /* closed */ } } },
    /** The agent reports an error. */
    fail: (message) => { for (const s of sockets) { try { s.write(frame(JSON.stringify({ event: 'error', message }))) } catch (e) { /* closed */ } } },
    close: () => new Promise((resolve) => { for (const s of sockets) { try { s.destroy() } catch (e) { /* gone */ } } server.close(() => resolve()); server.closeAllConnections?.() })
  }
}

/**
 * The Kybernos server's session route. options: `port`, `bearer` (the account token it expects), `agentUrl` + `agentToken` (what it hands out; the fake agent's),
 * `status` (answer that status with `{ error: options.error }` instead), `extra` (fields added to the session answer), `faceUrl` / `faceToken` / `faceStatus` / `faceError` (the face's two routes, below).
 */
export async function startFakeSessionServer (options = {}) {
  const seen = { requests: [], ends: [] }
  const open = new Set() // the sessions given and not yet ended
  const given = new Set()
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c; if (raw.length > 65536) raw = raw.slice(0, 65536) }) // a stand-in: cut at 64 KB like the real route's cap
    req.on('end', () => {
      let body = null
      try { body = raw === '' ? null : JSON.parse(raw) } catch (e) { body = null }
      seen.requests.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? null, body })
      const send = (status, payload) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(payload)) }
      if (req.method === 'POST' && req.url === '/v1/calls/end') {
        if (options.bearer !== undefined && req.headers.authorization !== 'Bearer ' + options.bearer) return send(401, { error: 'unauthenticated' })
        if (options.endStatus !== undefined) return send(options.endStatus, { error: options.endError ?? 'refused' })
        const id = body !== null && typeof body === 'object' ? body.call_id : undefined
        seen.ends.push(id ?? null)
        if (id === undefined) { const n = open.size; open.clear(); return send(200, { ok: true, ended: n }) }
        if (!given.has(id)) return send(404, { error: 'not_found' })
        const was = open.delete(id)
        return send(200, { ok: true, ended: was ? 1 : 0 })
      }
      if (req.method !== 'POST' || req.url !== '/v1/calls/agent-sessions') return send(404, { error: 'not_found' })
      if (options.bearer !== undefined && req.headers.authorization !== 'Bearer ' + options.bearer) return send(401, { error: 'unauthenticated' })
      if (options.status !== undefined) return send(options.status, Object.assign({ error: options.error ?? 'refused' }, options.retryAfter === undefined ? {} : { retry_after: options.retryAfter }))
      // `oneAtATime`: like the real server, a second session while one is open is `409 call_in_progress` until the first is ended.
      if (options.oneAtATime === true && open.size > 0) return send(409, { error: 'call_in_progress', retry_after: 180 })
      const callId = randomUUID()
      given.add(callId)
      open.add(callId)
      return send(201, Object.assign({ url: options.agentUrl, token: options.agentToken, version: '2026-08-14', call_id: callId, voice_id: 'voice-test-1', introduction: 'Hello, this is the test assistant.', max_seconds: 180, expires_in: 600 }, options.extra ?? {}))
    })
  })
  const port = await listen(server, options.port ?? 0)
  return { port, seen, open, api: 'http://127.0.0.1:' + port, close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections?.() }) }
}
