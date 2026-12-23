// Test-only loopback host. Synthetic principals travel over a private pipe, never a URL.
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, mkdirSync, realpathSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createData } from './data.mjs'

if (process.argv[2] !== '--synthetic' || process.stdout.isTTY) throw Error('Run the browser test instead')
const root = mkdtempSync(join(realpathSync(tmpdir()), 'kb-team-trial-'))
const spaces = new Map()
const sessions = new Map()
const grants = new Map()
const fixtures = {}
const jobs = new Map()
const clients = new Set()
const page = readFileSync(new URL('./screen.html', import.meta.url))
for (const space of ['north', 'south']) {
  const dir = join(root, space)
  mkdirSync(dir)
  spaces.set(space, createData(dir))
}
for (const [id, space, role] of [['alice', 'north', 'owner'], ['ben', 'north', 'reader'], ['cleo', 'south', 'owner']]) {
  const sid = randomUUID()
  fixtures[id] = sid
  sessions.set(sid, { id, space })
  grants.set(id, role)
}
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'")
  const reply = (code, value = {}) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(value))
  }
  const host = `127.0.0.1:${server.address().port}`
  if (req.headers.host !== host) return reply(403)
  const user = sessions.get(/(?:^|; *)pilot=([a-f0-9-]+)(?:;|$)/.exec(req.headers.cookie || '')?.[1])
  if (!user || !grants.has(user.id)) return reply(403)
  const { space, id } = user
  const base = spaces.get(space)
  const actor = () => ({ id, role: grants.get(id) })
  try {
    if (req.method === 'GET') {
      if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(page) }
      if (req.url === '/screen.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(readFileSync(new URL('./screen.js', import.meta.url))) }
      if (req.url === '/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        const client = { id, space, res }
        clients.add(client)
        res.on('close', () => clients.delete(client))
        res.write('data: ready\n\n')
        return
      }
      if (req.url === `/spaces/${space}`) return reply(200, { ...base.snapshot(actor()), ...actor(), space })
      if (req.url === '/me') return reply(200, { space })
      return reply(404)
    }
    if (req.method !== 'POST' || req.headers.origin !== `http://${host}` || req.headers['content-type'] !== 'application/json') return reply(403)
    let raw = ''
    for await (const chunk of req.setEncoding('utf8')) {
      if (raw.length + chunk.length > 1024) return reply(413)
      raw += chunk
    }
    const body = JSON.parse(raw)
    if (!grants.has(id)) return reply(403)
    if (req.url === '/queue') {
      const job = randomUUID()
      jobs.set(job, { space, id })
      return reply(202, { job })
    }
    if (actor().role !== 'owner') return reply(403)
    if (req.url === '/resume') {
      const j = jobs.get(body.job)
      if (!j || j.space !== space) return reply(404)
      jobs.delete(body.job)
      if (!grants.has(j.id)) return reply(409, { reason: 'revoked' })
      return reply(200, { total: base.snapshot({ id: j.id, role: grants.get(j.id) }).projects.length })
    }
    if (req.url === '/revoke' && id === 'alice' && space === 'north') {
      grants.delete('ben')
      for (const c of clients) if (c.id === 'ben') c.res.end('data: revoked\n\n')
      return reply(200)
    }
    if (req.url !== `/spaces/${space}/rename`) return reply(404)
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80 || !base.snapshot(actor()).contacts.some(c => c.id === body.contact)) return reply(400)
    base.rename(actor(), body.contact, body.name.trim())
    for (const c of clients) if (c.space === space && grants.has(c.id)) c.res.write('data: refresh\n\n')
    reply(200)
  } catch { reply(400) }
})
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}`, fixtures }) + '\n')
})
process.stdin.resume()
process.stdin.once('end', () => {
  server.close()
  server.closeAllConnections()
  for (const base of spaces.values()) base.close()
  if (realpathSync(root) === root && root.startsWith(join(realpathSync(tmpdir()), 'kb-team-trial-'))) rmSync(root, { recursive: true })
})
