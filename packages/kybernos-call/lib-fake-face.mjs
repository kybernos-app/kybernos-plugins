// A stand-in for the Kybernos face service (FlashHead on a rented card), for tests and for the sandbox check. Never shipped to a user (a test helper, like lib-fake-agent.mjs).
// It speaks the same websocket protocol as `fh_modal.py` of the working prototype (avatar-proto, 2026-12-06), without any model: nothing is rented, nothing is paid.
//
//   GET /ws?token=<token>   upgrade; a wrong token is refused (HTTP 401). ONE conversation at a time: a second one is told `{ type: "busy" }` and closed.
//   page -> face   text   `{ type: "start", image, crop, codec: "h264" | "jpeg" }` (the portrait as base64), then `{ type: "clear" }` on a barge-in
//   page -> face   binary the agent's voice, PCM16 16 kHz, as it comes
//   face -> page   text   `{ type: "ready", model, chunk_ms, codec }` once the card is up (`readyAfterMs` later: the cold start), `{ type: "busy" }`
//   face -> page   binary one chunk per `chunk_ms`: u32 LE length of a JSON header, the header `{ frames, audio, sizes[], keys[], codec, ms, voiced, k }`, `audio` bytes of
//                  PCM16 (the voice it was given, padded with silence: the service decides when it plays), then the pictures. The pictures are tiny PNG files (labelled `jpeg`: a
//                  browser reads the picture whatever its label) that are green while the voice is speaking and grey while it is not, or, for `h264`, bytes that are not video.
//
// `.seen` has what it received (starts, clears, the voice it was handed, closes); `.drop()` ends the connection; `.say()` sends a text message of its own.
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { deflateSync } from 'node:zlib'
import { GUID, closeFrame, frame, listen, readFrames } from './lib-fake-agent.mjs'

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0 } return t })()
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const pngChunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, 'ascii'), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]) }
/** A solid-colour PNG, `size` x `size`, made in code (no picture file anywhere). */
export const solidPng = (rgb, size = 32) => {
  const row = Buffer.alloc(1 + size * 3)
  for (let x = 0; x < size; x += 1) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2] }
  const raw = Buffer.concat(Array.from({ length: size }, () => row))
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', head), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))])
}

/**
 * options: `port`, `token` (default 'face-token-0001'), `readyAfterMs` (the cold start, default 0), `chunkMs` (default 240: a multiple of 40), `busy` (answer `busy` to every conversation),
 * `never` (never say `ready`: the card that does not come), `forceCodec` (answer in this codec whatever the page asked: 'jpeg' for a browser that cannot show the fake H.264).
 */
export async function startFakeFace (options = {}) {
  const token = options.token ?? 'face-token-0001'
  const chunkMs = options.chunkMs ?? 240
  const seen = { upgrades: [], starts: [], clears: 0, voiceBytes: 0, closed: [], connections: 0, chunks: 0, voicedChunks: 0 }
  const sockets = new Set()
  let active = null
  const server = createServer((req, res) => { res.writeHead(404); res.end() })
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://127.0.0.1')
    seen.upgrades.push({ path: url.pathname, token: url.searchParams.get('token') })
    if (url.pathname !== '/ws' || url.searchParams.get('token') !== token || typeof req.headers['sec-websocket-key'] !== 'string') { socket.end('HTTP/1.1 401 Unauthorized\r\nconnection: close\r\n\r\n'); return }
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ' + accept + '\r\n\r\n')
    sockets.add(socket)
    seen.connections += 1
    const text = (obj) => { try { socket.write(frame(JSON.stringify(obj))) } catch (e) { /* closed */ } }
    if (options.busy === true || active !== null) { text({ type: 'busy' }); try { socket.write(closeFrame(1000)); socket.end() } catch (e) { /* closed */ } return }
    const mine = { socket, text, timer: null }
    active = mine
    let rest = Buffer.alloc(0)
    let pending = Buffer.alloc(0)
    let codec = 'jpeg'
    let k = 0
    const samples = chunkMs * 16
    const frames = chunkMs / 40
    const makeChunk = () => {
      const take = pending.subarray(0, samples * 2)
      pending = pending.subarray(take.length)
      const pcm = Buffer.alloc(samples * 2)
      take.copy(pcm)
      let peak = 0
      for (let i = 0; i + 1 < take.length; i += 2) peak = Math.max(peak, Math.abs(take.readInt16LE(i)))
      const voiced = peak > 300
      const sizes = []
      const keys = []
      const pics = []
      for (let i = 0; i < frames; i += 1) {
        const pic = codec === 'h264' ? Buffer.from('not-video-' + String(k) + '-' + String(i)) : solidPng(voiced ? [40, 180, 90 + (i * 20)] : [90, 90, 100 + (i * 10)])
        sizes.push(pic.length); keys.push(i === 0 && k % 2 === 0); pics.push(pic)
      }
      const header = Buffer.from(JSON.stringify({ frames: frames, audio: pcm.length, sizes: sizes, keys: keys, codec: codec, ms: 30, voiced: voiced, k: k }))
      const len = Buffer.alloc(4); len.writeUInt32LE(header.length)
      k += 1
      seen.chunks += 1
      if (voiced) seen.voicedChunks += 1
      return Buffer.concat([len, header, pcm, ...pics])
    }
    const begin = () => {
      if (options.never === true) return
      text({ type: 'ready', model: 'lite', chunk_ms: chunkMs, codec: codec })
      mine.timer = setInterval(() => { try { socket.write(frame(makeChunk(), 0x82)) } catch (e) { /* closed */ } }, chunkMs)
    }
    socket.on('data', (chunk) => {
      const got = readFrames(Buffer.concat([rest, chunk]))
      rest = got.rest
      for (const f of got.frames) {
        if (f.op === 0x8) { seen.closed.push(f.payload.length >= 2 ? f.payload.readUInt16BE(0) : 1005); try { socket.write(closeFrame(1000)); socket.end() } catch (e) { /* closed */ } continue }
        if (f.op === 0x2) { seen.voiceBytes += f.payload.length; pending = Buffer.concat([pending, f.payload]); continue }
        if (f.op !== 0x1) continue
        let m = null
        try { m = JSON.parse(f.payload.toString('utf8')) } catch (e) { continue }
        if (m.type === 'start') {
          seen.starts.push({ crop: m.crop, codec: m.codec, imageBytes: typeof m.image === 'string' ? Buffer.from(m.image, 'base64').length : 0, imageHead: typeof m.image === 'string' ? Buffer.from(m.image, 'base64').subarray(0, 8).toString('hex') : '' })
          codec = options.forceCodec ?? (m.codec === 'h264' ? 'h264' : 'jpeg')
          setTimeout(begin, options.readyAfterMs ?? 0)
        } else if (m.type === 'clear') { seen.clears += 1; pending = Buffer.alloc(0) }
      }
    })
    const gone = () => { sockets.delete(socket); if (mine.timer !== null) clearInterval(mine.timer); if (active === mine) active = null }
    socket.on('close', gone)
    socket.on('error', gone)
  })
  const port = await listen(server, options.port ?? 0)
  return {
    port, token, seen,
    url: 'ws://127.0.0.1:' + port + '/ws',
    /** The connection ends without a word (the card went away). */
    drop: () => { for (const s of sockets) { try { s.destroy() } catch (e) { /* gone */ } } },
    /** A text message of the service's own, to the conversation in progress. */
    say: (obj) => { if (active !== null) active.text(obj) },
    isBusy: () => active !== null,
    close: () => new Promise((resolve) => { for (const s of sockets) { try { s.destroy() } catch (e) { /* gone */ } } server.close(() => resolve()); server.closeAllConnections?.() })
  }
}
