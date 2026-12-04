// kybernos-vault — the server half of WebSocket (RFC 6455), as small as the relay needs it: text messages, ping/pong, close, fragmentation, 8 MiB per message,
// no extension (no compression). Written here instead of depending on `ws`: the relay only ever serves one local client that the engine's driver starts.
//
//   serveWebSocket(httpServer, { accept(req) -> boolean, onConnection(conn) })
//   conn: { send(text), close(code?), onmessage(text), onclose(), remoteAddress }
//
// `accept` runs on the HTTP `upgrade`; a refusal is a plain 403 (or 404 for a wrong path) and the socket is closed. The relay checks the token, the Host and the absence of an Origin there.
import { createHash } from 'node:crypto'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
export const MAX_MESSAGE = 8 * 1024 * 1024

const frame = (opcode, payload) => {
  const len = payload.length
  const head = len < 126 ? Buffer.from([0x80 | opcode, len]) : len < 65536 ? Buffer.from([0x80 | opcode, 126, len >> 8, len & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | opcode; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b })()
  return Buffer.concat([head, payload])
}
/** A text frame, as a server sends it (unmasked). Exported for the tests. */
export const textFrame = (text) => frame(1, Buffer.from(text, 'utf8'))

export function serveWebSocket (server, { accept = () => true, onConnection }) {
  server.on('upgrade', (req, socket) => {
    const refuse = (code, text) => { try { socket.end('HTTP/1.1 ' + code + ' ' + text + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n') } catch (e) { /* closed */ } }
    socket.on('error', () => {})
    const key = req.headers['sec-websocket-key']
    if (String(req.headers.upgrade ?? '').toLowerCase() !== 'websocket' || typeof key !== 'string' || req.headers['sec-websocket-version'] !== '13') { refuse(400, 'Bad Request'); return }
    let verdict
    try { verdict = accept(req) } catch (e) { verdict = false }
    if (verdict !== true) { refuse(verdict === 'notfound' ? 404 : 403, verdict === 'notfound' ? 'Not Found' : 'Forbidden'); return }
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(key + GUID).digest('base64') + '\r\n\r\n')
    socket.setNoDelay(true)

    let closed = false
    const conn = {
      remoteAddress: socket.remoteAddress,
      onmessage: null,
      onclose: null,
      send (text) { if (!closed && socket.writable) socket.write(textFrame(text)) },
      close (code = 1000) {
        if (closed) return
        closed = true
        const p = Buffer.alloc(2); p.writeUInt16BE(code)
        try { socket.end(frame(8, p)) } catch (e) { /* closed */ }
        try { conn.onclose?.() } catch (e) { /* idem */ }
      }
    }
    let buf = Buffer.alloc(0)
    let parts = []
    let size = 0
    let textMessage = true
    const failProtocol = (code) => { conn.close(code); socket.destroy() }
    socket.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        if (buf.length < 2) return
        const fin = (buf[0] & 0x80) !== 0
        const opcode = buf[0] & 0x0f
        const masked = (buf[1] & 0x80) !== 0
        let len = buf[1] & 0x7f
        let off = 2
        if ((buf[0] & 0x70) !== 0 || !masked) return failProtocol(1002) // reserved bits (no extension) and an unmasked client frame are protocol errors
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 } else if (len === 127) {
          if (buf.length < 10) return
          const big = buf.readBigUInt64BE(2)
          if (big > BigInt(MAX_MESSAGE)) return failProtocol(1009)
          len = Number(big); off = 10
        }
        if (len > MAX_MESSAGE || size + len > MAX_MESSAGE) return failProtocol(1009)
        if (buf.length < off + 4 + len) return
        const mask = buf.subarray(off, off + 4)
        const payload = Buffer.from(buf.subarray(off + 4, off + 4 + len))
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3]
        buf = buf.subarray(off + 4 + len)
        if (opcode === 8) { conn.close(1000); socket.destroy(); return }
        if (opcode === 9) { if (socket.writable) socket.write(frame(10, payload)); continue }
        if (opcode === 10) continue
        if (opcode === 1 || opcode === 2) { parts = [payload]; size = payload.length; textMessage = opcode === 1 } else if (opcode === 0) { parts.push(payload); size += payload.length } else return failProtocol(1002)
        if (fin) {
          const data = Buffer.concat(parts)
          parts = []; size = 0
          if (textMessage) { try { conn.onmessage?.(data.toString('utf8')) } catch (e) { /* a handler never breaks the framing */ } }
        }
      }
    })
    const end = () => { if (!closed) { closed = true; try { conn.onclose?.() } catch (e) { /* idem */ } } }
    socket.on('close', end)
    socket.on('end', end)
    try { onConnection(conn) } catch (e) { conn.close(1011) }
  })
}
