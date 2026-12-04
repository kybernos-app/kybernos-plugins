// Preloaded into the own-number WhatsApp bridge (`node --import <this> src/main.mjs`, whatsapp-own.mjs): every server the bridge opens listens on the loopback only.
// The bridge's `/health` listens on all interfaces (a container's health check needs it); on a person's cloud computer nothing outside the machine has to reach it
// (server ADR 0082: « bind or firewall it to localhost »). The bridge's pinned copy is not changed: its `listen` calls are.
import net from 'node:net'

const WIDE = new Set([undefined, null, '', '0.0.0.0', '::', '[::]'])
const listen = net.Server.prototype.listen

net.Server.prototype.listen = function (...args) {
  const first = args[0]
  if (first === undefined || typeof first === 'function') {
    // listen() or listen(callback): a random port, on the loopback.
    args.splice(0, first === undefined ? 1 : 0, 0, '127.0.0.1')
  } else if (first !== null && typeof first === 'object' && !Array.isArray(first)) {
    // listen({ port, host }): a path (a local socket) is left alone.
    if (first.path === undefined && WIDE.has(first.host)) args[0] = { ...first, host: '127.0.0.1' }
  } else if (typeof first === 'number' || (typeof first === 'string' && /^[0-9]+$/u.test(first))) {
    // listen(port[, host][, backlog][, callback])
    if (typeof args[1] === 'string') { if (WIDE.has(args[1])) args[1] = '127.0.0.1' } else args.splice(1, 0, '127.0.0.1')
  }
  return listen.apply(this, args)
}
