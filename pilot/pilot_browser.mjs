// Isolated Beta trial only. One operator pipe per browser. No TCP listener or engine credential reads.
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'
import { createRequire } from 'node:module'
import { getuid } from 'node:process'
const base = 'http://127.0.0.1:3081'
const path = '/home/member/pilot-browser.sock'
export const name = 'business-pilot-browser'
export const inject = ['connection']
export function apply (ctx) {
  const uid = getuid()
  if (![21001, 21002, 21003].includes(uid) || typeof ctx.connection.authenticatedUrl !== 'function') return
  const WS = createRequire('/home/node/engine/package.json')('ws')
  const clients = new Set()
  const server = createServer(socket => {
    clients.add(socket)
    const sockets = new Map()
    const send = msg => { if (!socket.destroyed) socket.write(JSON.stringify(msg) + '\n') }
    socket.on('error', () => socket.destroy())
    socket.setTimeout(120000, () => socket.destroy())
    socket.on('close', () => {
      clients.delete(socket)
      for (const ws of sockets.values()) ws.terminate()
    })
    async function start () {
      // Same official browser entry as WebApp. Both the entry and cookie stay in this process.
      const url = new URL(ctx.connection.authenticatedUrl(base + '/'))
      if (url.origin !== base || url.pathname !== '/') throw Error()
      const login = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6000) })
      const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
      if (login.status !== 303 || !cookie) throw Error()
      const headers = { cookie, origin: base }
      const root = await fetch(base + '/', { headers, redirect: 'manual', signal: AbortSignal.timeout(6000) })
      if (root.status !== 200 || !(await root.text()).includes('__DSH_BOOT__')) throw Error()
      send({ ready: uid })
      async function handle ({ id, op, target, binary, data, mime, method }) {
        if (op === 'send') return sockets.get(id)?.send(binary ? Buffer.from(data, 'base64') : data)
        if (op === 'close') return sockets.get(id)?.close()
        const u = new URL(target, base)
        if (u.origin !== base || u.username || u.password || u.searchParams.has('token') || u.pathname === '/connect') throw Error()
        if (op === 'ws') {
          u.protocol = 'ws:'
          const ws = new WS(u, { headers, handshakeTimeout: 10000 })
          sockets.set(id, ws)
          ws.on('open', () => send({ id, event: 'open' }))
          ws.on('message', (bytes, binary) => send({ id, event: 'message', binary, data: bytes.toString(binary ? 'base64' : 'utf8') }))
          ws.on('error', () => ws.terminate())
          ws.on('close', () => { sockets.delete(id); send({ id, event: 'close' }) })
          return
        }
        if (op !== 'http' || !['GET', 'HEAD', 'POST'].includes(method)) throw Error()
        const r = await fetch(u, { method, redirect: 'manual', headers: mime ? { ...headers, 'content-type': mime } : headers,
          body: data ? Buffer.from(data, 'base64') : undefined, signal: AbortSignal.timeout(30000) })
        const safe = Object.fromEntries([...r.headers].filter(([k]) => ['content-type', 'content-security-policy', 'cache-control'].includes(k)))
        send({ id, status: r.status, headers: safe, body: Buffer.from(await r.arrayBuffer()).toString('base64') })
      }
      createInterface({ input: socket }).on('line', line => {
        try { const msg = JSON.parse(line); handle(msg).catch(() => send({ id: msg.id, status: 502 })) } catch { socket.destroy() }
      })
    }
    start().catch(() => socket.destroy())
  })
  server.on('error', () => server.close())
  server.listen(path)
  ctx.on('dispose', () => { for (const socket of clients) socket.destroy(); server.close() })
}
