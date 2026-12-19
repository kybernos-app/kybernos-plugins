// The E2B connector: E2B online, and E2B on the company's own servers (« E2B Embed », github.com/e2b-dev/runtime/embed), which speaks the same protocol. No SDK: the REST
// API (spec/openapi.yml of e2b-dev/E2B) for the life of a computer, and its agent « envd » (spec/envd) for commands (Connect protocol, JSON) and files (HTTP).
import { RemoteError, call, jsonOf, tail } from './http.mjs'

export const E2B_ONLINE = 'https://api.e2b.app'
const ENVD_PORT = '49983'
/** The domains that serve every computer behind one address (`sandbox.<domain>`), the SDK's own list reduced to E2B's public ones. */
const STABLE_DOMAINS = new Set(['e2b.app', 'e2b.dev', 'e2b.pro'])

/** Where the computers of a company's own E2B answer when the person did not say: port 3002 beside the API on port 3000 (the defaults of E2B Embed). */
export const defaultComputersAddress = (api) => {
  const u = new URL(api)
  if (u.port === '3000') { u.port = '3002'; return u.origin }
  return u.hostname.startsWith('api.') ? null : u.origin
}

const before = (version, than) => {
  const a = String(version ?? '').split('.').map((n) => parseInt(n, 10) || 0)
  const b = than.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) < b[i]
  return false
}

const frame = (json) => {
  const body = Buffer.from(JSON.stringify(json))
  const head = Buffer.alloc(5)
  head.writeUInt32BE(body.length, 1)
  return Buffer.concat([head, body])
}

/** The messages of a Connect stream: 5 bytes (flags, length) then JSON; the last one (flag 2) carries the error, if any. */
async function * frames (body) {
  let buf = Buffer.alloc(0)
  for await (const chunk of body) {
    buf = buf.length === 0 ? Buffer.from(chunk) : Buffer.concat([buf, chunk])
    while (buf.length >= 5) {
      const size = buf.readUInt32BE(1)
      if (size > 64 * 1024 * 1024) throw new RemoteError('not_this_service')
      if (buf.length < 5 + size) break
      const last = (buf[0] & 2) === 2
      let message
      try { message = JSON.parse(buf.subarray(5, 5 + size).toString('utf8') || '{}') } catch (e) { throw new RemoteError('not_this_service') }
      yield { last, message }
      buf = buf.subarray(5 + size)
    }
  }
}

export const createE2b = ({ server, key, fetchImpl = fetch }) => {
  const api = server.address
  const secrets = [key]
  const rest = (path, opts = {}) => call(fetchImpl, api + path, {
    ...opts, secrets, headers: { 'x-api-key': key, ...(opts.json !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
  })
  const connOf = (made) => {
    if (typeof made.sandboxID !== 'string') throw new RemoteError('not_this_service')
    const id = made.sandboxID
    const domain = typeof made.domain === 'string' && made.domain !== '' ? made.domain : new URL(api).hostname.replace(/^api\./, '')
    let base
    if (typeof server.computersAddress === 'string' && server.computersAddress !== '') base = server.computersAddress
    else if (api === E2B_ONLINE) base = STABLE_DOMAINS.has(domain) ? 'https://sandbox.' + domain : 'https://' + ENVD_PORT + '-' + id + '.' + domain
    else base = defaultComputersAddress(api) ?? 'https://' + ENVD_PORT + '-' + id + '.' + domain
    const headers = { 'e2b-sandbox-id': id, 'e2b-sandbox-port': ENVD_PORT }
    if (typeof made.envdAccessToken === 'string') headers['x-access-token'] = made.envdAccessToken
    if (before(made.envdVersion, '0.4.0')) headers.authorization = 'Basic ' + Buffer.from('user:').toString('base64')
    return { id, base, headers, secrets: [key, made.envdAccessToken] }
  }
  return {
    /** A computer that sleeps keeps its files and is woken by `attach`. */
    sleeps: true,
    async check () {
      const list = await jsonOf(await rest('/v2/sandboxes?limit=1', { timeoutMs: 12000 }))
      if (!Array.isArray(list)) throw new RemoteError('not_this_service')
    },
    async create ({ ttlS, chat, signal }) {
      if (server.gpu > 0) throw new RemoteError('no_gpu')
      const json = { templateID: server.image || 'base', timeout: ttlS, autoPause: true, metadata: { app: 'kybernos', chat } }
      if (server.cpu > 0) json.cpuCount = server.cpu
      if (server.memoryGb > 0) json.memoryMB = server.memoryGb * 1024
      return connOf(await jsonOf(await rest('/v2/sandboxes', { method: 'POST', json, timeoutMs: 180000, signal }).catch((e) => {
        // « Resizable templates are not enabled for your team »: what a real account answered on 2026-12-19. The size then comes from the template only.
        if (e.code === 'refused' && /resiz/i.test(String(e.detail ?? ''))) throw new RemoteError('no_sizes')
        throw e
      })))
    },
    /** The connection to a computer already made; a sleeping one wakes up. */
    async attach (id, ttlS) {
      return connOf(await jsonOf(await rest('/v2/sandboxes/' + encodeURIComponent(id) + '/connect', { method: 'POST', json: { timeout: ttlS }, timeoutMs: 120000 })))
    },
    async renew (id, ttlS) { await rest('/sandboxes/' + encodeURIComponent(id) + '/timeout', { method: 'POST', json: { timeout: ttlS } }) },
    async sleep (id) { await rest('/sandboxes/' + encodeURIComponent(id) + '/pause', { method: 'POST', json: {}, timeoutMs: 120000 }) },
    async stop (id) { await rest('/sandboxes/' + encodeURIComponent(id), { method: 'DELETE', timeoutMs: 60000 }) },
    /** Runs a short command and waits for its end: `{ exitCode, stdout, stderr }`. */
    async run (conn, command, { timeoutMs = 60000, signal } = {}) {
      const res = await call(fetchImpl, conn.base + '/process.Process/Start', {
        method: 'POST', timeoutMs, whole: true, signal, secrets: conn.secrets,
        headers: { ...conn.headers, 'content-type': 'application/connect+json', 'connect-protocol-version': '1', 'connect-timeout-ms': String(timeoutMs) },
        body: frame({ process: { cmd: '/bin/sh', args: ['-c', command], envs: {} }, stdin: false }),
      })
      const out = tail(256 * 1024)
      const err = tail(64 * 1024)
      const text = { stdout: new TextDecoder(), stderr: new TextDecoder() }
      let exitCode = null
      try {
        for await (const { last, message } of frames(res.body)) {
          if (last) {
            if (message.error !== undefined && message.error !== null) throw new RemoteError(message.error.code === 'unauthenticated' ? 'bad_key' : message.error.code === 'deadline_exceeded' ? 'timeout' : 'refused', String(message.error.message || '').slice(0, 300))
            break
          }
          const event = message.event ?? {}
          if (event.data !== undefined) {
            if (typeof event.data.stdout === 'string') out.push(text.stdout.decode(Buffer.from(event.data.stdout, 'base64'), { stream: true }))
            if (typeof event.data.stderr === 'string') err.push(text.stderr.decode(Buffer.from(event.data.stderr, 'base64'), { stream: true }))
          }
          if (event.end !== undefined) exitCode = Number(event.end.exitCode ?? 0)
        }
      } catch (e) {
        if (e instanceof RemoteError) throw e
        throw new RemoteError(res.timedOut() ? 'timeout' : 'cut')
      } finally { res.done() }
      if (exitCode === null) throw new RemoteError('cut')
      return { exitCode, stdout: out.get(), stderr: err.get() }
    },
    async upload (conn, path, blob, { signal } = {}) {
      const form = new FormData()
      form.append('file', blob, path)
      await call(fetchImpl, conn.base + '/files?path=' + encodeURIComponent(path), { method: 'POST', headers: conn.headers, body: form, timeoutMs: 3600000, secrets: conn.secrets, signal })
    },
    /** The file as a stream (a web Response); the caller reads it and calls `done()`. */
    download (conn, path, { signal } = {}) { return call(fetchImpl, conn.base + '/files?path=' + encodeURIComponent(path), { headers: conn.headers, timeoutMs: 3600000, whole: true, secrets: conn.secrets, signal }) },
  }
}
