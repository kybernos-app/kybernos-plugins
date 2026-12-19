// Test helper (not a test): an E2B and an OpenSandbox played on this machine, over HTTP, from their public specs (e2b-dev/E2B spec/, opensandbox-group/OpenSandbox specs/). A « computer »
// is a temporary folder where the commands really run (/bin/sh), so the scripts of runtime.mjs are tested for real. What they cannot prove is that a real server agrees: see README, « Tried ».
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export const KEY = 'key-for-the-tests-only'
const bodyOf = async (req) => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c) }
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(body === undefined ? undefined : JSON.stringify(body)) }
const formOf = (req, raw) => new Response(raw, { headers: { 'content-type': req.headers['content-type'] } }).formData()

/** `kind`: 'e2b' or 'opensandbox'. Answers `{ url, computers, calls, fail, close }`; `fail(fn)` lets a test answer a request itself (fn returns true when it did). */
export const fakeServer = async (kind) => {
  const root = mkdtempSync(join(tmpdir(), 'kb-remote-'))
  const computers = new Map()
  const calls = []
  let intercept = () => false
  let next = 1
  const make = (made) => {
    const id = 'box' + next++
    const home = join(root, id)
    mkdirSync(home, { recursive: true })
    computers.set(id, { id, home, state: 'running', made, renewed: 0, children: new Set() })
    return computers.get(id)
  }
  const drop = (c) => { for (const p of c.children) p.kill('SIGKILL'); computers.delete(c.id); rmSync(c.home, { recursive: true, force: true }) }
  const start = (c, command) => {
    const p = spawn('/bin/sh', ['-c', command.replace('W=/workspace;', "W='" + join(c.home, 'workspace') + "';")], { env: { PATH: process.env.PATH, HOME: c.home }, cwd: c.home })
    c.children.add(p)
    p.on('close', () => c.children.delete(p))
    return p
  }
  const sendFile = (res, path) => { if (!existsSync(path)) return json(res, 404, { code: 404, message: 'file not found' }); res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(readFileSync(path)) }

  const e2b = async (req, res, url, raw) => {
    const path = url.pathname
    const box = req.headers['e2b-sandbox-id']
    if (typeof box === 'string') { // envd
      const c = computers.get(box)
      if (c === undefined || c.state !== 'running') return json(res, 502, { code: 502, message: 'The sandbox was not found' })
      if (req.headers['x-access-token'] !== 'token-' + box || req.headers['e2b-sandbox-port'] !== '49983') return json(res, 401, { code: 'unauthenticated' })
      if (path === '/files' && req.method === 'GET') return sendFile(res, url.searchParams.get('path'))
      if (path === '/files' && req.method === 'POST') {
        const file = (await formOf(req, raw)).get('file')
        mkdirSync(dirname(url.searchParams.get('path')), { recursive: true })
        writeFileSync(url.searchParams.get('path'), Buffer.from(await file.arrayBuffer()))
        return json(res, 200, [])
      }
      if (path === '/process.Process/Start' && req.headers['content-type'] === 'application/connect+json') {
        const asked = JSON.parse(raw.subarray(5, 5 + raw.readUInt32BE(1)).toString('utf8'))
        res.writeHead(200, { 'content-type': 'application/connect+json' })
        const send = (flag, message) => { const b = Buffer.from(JSON.stringify(message)); const head = Buffer.alloc(5); head[0] = flag; head.writeUInt32BE(b.length, 1); const all = Buffer.concat([head, b]); res.write(all.subarray(0, 3)); res.write(all.subarray(3)) }
        const p = start(c, asked.process.args.at(-1))
        send(0, { event: { start: { pid: p.pid } } })
        p.stdout.on('data', (d) => send(0, { event: { data: { stdout: d.toString('base64') } } }))
        p.stderr.on('data', (d) => send(0, { event: { data: { stderr: d.toString('base64') } } }))
        p.on('close', (code) => { send(0, { event: { end: { ...(code ? { exitCode: code } : {}), exited: true, status: 'exit status ' + code } } }); send(2, {}); res.end() })
        return undefined
      }
      return json(res, 404, {})
    }
    if (req.headers['x-api-key'] !== KEY) return json(res, 401, { code: 401, message: 'Invalid API key ' + req.headers['x-api-key'] })
    const body = raw.length > 0 ? JSON.parse(raw.toString('utf8')) : {}
    const answer = (c) => ({ sandboxID: c.id, templateID: 'base', clientID: 'x', envdVersion: '0.6.4', envdAccessToken: 'token-' + c.id })
    if (path === '/v2/sandboxes' && req.method === 'GET') return json(res, 200, [])
    if (path === '/v2/sandboxes' && req.method === 'POST') return json(res, 201, answer(make(body)))
    const m = /^(?:\/v2)?\/sandboxes\/([^/]+)(?:\/(\w+))?$/.exec(path)
    const c = m === null ? undefined : computers.get(m[1])
    if (c === undefined) return json(res, 404, { code: 404, message: 'sandbox not found' })
    if (m[2] === 'connect') { c.state = 'running'; return json(res, 200, answer(c)) }
    if (m[2] === 'pause') { c.state = 'paused'; return json(res, 204) }
    if (m[2] === 'timeout') { c.renewed += 1; return json(res, 204) }
    if (req.method === 'DELETE') { drop(c); return json(res, 204) }
    return json(res, 404, {})
  }

  const opensandbox = async (req, res, url, raw) => {
    const agent = /^\/v1\/sandboxes\/([^/]+)\/proxy\/44772(\/.*)$/.exec(url.pathname)
    if (agent !== null) { // execd, behind the server's proxy
      const c = computers.get(agent[1])
      if (c === undefined) return json(res, 404, { code: 'NOT_FOUND', message: 'no such sandbox' })
      if (req.headers['open-sandbox-api-key'] !== undefined) return json(res, 500, { code: 'LEAK', message: 'the server\'s key was sent to a computer' })
      if (agent[2] === '/ping') return json(res, 200, {})
      if (agent[2] === '/files/download') return sendFile(res, url.searchParams.get('path'))
      if (agent[2] === '/files/upload') {
        const form = await formOf(req, raw)
        const { path } = JSON.parse(await form.get('metadata').text())
        writeFileSync(path, Buffer.from(await form.get('file').arrayBuffer()))
        return json(res, 200, {})
      }
      if (agent[2] === '/command') {
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        const send = (o) => res.write(JSON.stringify(o) + '\n\n')
        const p = start(c, JSON.parse(raw.toString('utf8')).command)
        send({ type: 'init', text: 'cmd-1' })
        p.stdout.setEncoding('utf8').on('data', (text) => send({ type: 'stdout', text }))
        p.stderr.setEncoding('utf8').on('data', (text) => send({ type: 'stderr', text }))
        p.on('close', (code) => { send(code ? { type: 'error', error: { ename: 'CommandExecError', evalue: String(code) } } : { type: 'execution_complete', execution_time: 1 }); res.end() })
        return undefined
      }
      return json(res, 404, {})
    }
    if (req.headers['open-sandbox-api-key'] !== KEY) return json(res, 401, { code: 'UNAUTHORIZED', message: 'bad key' })
    const path = url.pathname.replace(/^\/v1/, '')
    if (path === '/sandboxes' && req.method === 'GET') return json(res, 200, { items: [], pagination: {} })
    if (path === '/sandboxes' && req.method === 'POST') { const c = make(JSON.parse(raw.toString('utf8'))); c.looks = 0; return json(res, 202, { id: c.id, status: { state: 'Pending' } }) }
    const m = /^\/sandboxes\/([^/]+)(?:\/(.*))?$/.exec(path)
    const c = m === null ? undefined : computers.get(m[1])
    if (c === undefined) return json(res, 404, { code: 'NOT_FOUND', message: 'no such sandbox' })
    if (m[2] === 'endpoints/44772') return json(res, 200, { endpoint: url.searchParams.get('use_server_proxy') === 'true' ? req.headers.host + '/v1/sandboxes/' + c.id + '/proxy/44772' : '127.0.0.1:9' })
    if (m[2] === 'renew-expiration') { c.renewed += 1; return json(res, 200, { expiresAt: JSON.parse(raw.toString('utf8')).expiresAt }) }
    if (req.method === 'DELETE') { drop(c); return json(res, 204) }
    c.looks += 1
    return json(res, 200, { id: c.id, status: { state: c.looks > 1 ? 'Running' : 'Pending' } })
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x')
      const raw = await bodyOf(req)
      calls.push({ method: req.method, path: url.pathname, body: raw })
      if (intercept(req, res, url) === true) return
      await (kind === 'e2b' ? e2b : opensandbox)(req, res, url, raw)
    } catch (e) { try { json(res, 500, { message: String(e) }) } catch (e2) { res.destroy() } }
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    url: 'http://127.0.0.1:' + server.address().port, computers, calls, fail: (fn) => { intercept = fn ?? (() => false) },
    close () { for (const c of [...computers.values()]) drop(c); server.closeAllConnections(); server.close(); rmSync(root, { recursive: true, force: true }) },
  }
}

/** DSH's credentials service, in memory. */
export const fakeCredentials = () => { const kept = new Map(); return { kept, resolve: async (ref) => (kept.has(ref) ? { value: kept.get(ref) } : undefined), set: async (ref, v) => { kept.set(ref, v) }, unset: async (ref) => { kept.delete(ref) } } }
