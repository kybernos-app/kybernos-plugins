// The OpenSandbox connector (github.com/opensandbox-group/OpenSandbox): a server of the company, with GPU and memory chosen per computer. No SDK: its lifecycle API
// (specs/sandbox-lifecycle.yml, `/v1`) makes and stops the computers, its agent « execd » (specs/execd-api.yaml) runs the commands and moves the files.
import { RemoteError, call, isLoopback, jsonOf, tail } from './http.mjs'

const EXECD_PORT = 44772
const DEFAULT_IMAGE = 'python:3.12'
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal && signal.aborted) { reject(new RemoteError('stopped')); return }
  const onAbort = () => { clearTimeout(timer); reject(new RemoteError('stopped')) }
  const timer = setTimeout(() => { if (signal) signal.removeEventListener('abort', onAbort); resolve() }, ms)
  if (signal) signal.addEventListener('abort', onAbort, { once: true })
})

/** The JSON objects of execd's stream: one per line, bare or behind `data:`. */
async function * events (body) {
  const decoder = new TextDecoder()
  let buf = ''
  const parse = (line) => {
    const text = line.replace(/^\s*data:\s?/, '').trim()
    if (!text.startsWith('{')) return null
    try { return JSON.parse(text) } catch (e) { return null }
  }
  for await (const chunk of body) {
    buf += decoder.decode(chunk, { stream: true })
    let at
    while ((at = buf.search(/[\r\n]/)) >= 0) {
      const event = parse(buf.slice(0, at))
      buf = buf.slice(at + 1)
      if (event !== null) yield event
    }
  }
  const event = parse(buf)
  if (event !== null) yield event
}

/** What Docker says when it cannot start a computer, as OpenSandbox passes it on (read on a real server, 2026-12-19) → a sentence the person can act on. */
export const whyNotStarted = (detail) => (/pull image|manifest unknown|repository does not exist/i.test(detail) ? 'no_image' : /CPUs available|OCI runtime create failed|nvidia|device/i.test(detail) ? 'too_big' : null)

export const createOpenSandbox = ({ server, key, fetchImpl = fetch, pollMs = 1000, readyMs = 600000 }) => {
  const api = server.address.replace(/\/v1$/, '') + '/v1'
  const protocol = new URL(api).protocol
  const secrets = [key]
  const auth = key ? { 'open-sandbox-api-key': key } : {}
  const rest = (path, opts = {}) => call(fetchImpl, api + path, {
    ...opts, secrets, headers: { ...auth, ...(opts.json !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
  })
  const ping = async (conn, timeoutMs) => { try { await call(fetchImpl, conn.base + '/ping', { headers: conn.headers, timeoutMs }); return true } catch (e) { return false } }
  const endpoint = async (id, proxied) => {
    const got = await jsonOf(await rest('/sandboxes/' + encodeURIComponent(id) + '/endpoints/' + EXECD_PORT + (proxied ? '?use_server_proxy=true' : '')))
    if (typeof got.endpoint !== 'string' || got.endpoint === '') throw new RemoteError('not_this_service')
    const base = (/^https?:\/\//.test(got.endpoint) ? got.endpoint : protocol + '//' + got.endpoint).replace(/\/+$/, '')
    // The server's own key is never sent to a computer: only the headers the server gave for it.
    return { id, base, headers: got.headers !== null && typeof got.headers === 'object' ? { ...got.headers } : {}, secrets }
  }
  /** The way in: the address the server publishes for the computer, else through the server itself (the computers' own ports are often closed to the outside). */
  const connect = async (id, signal) => {
    const until = Date.now() + 60000
    let direct = null
    for (;;) {
      try { direct = await endpoint(id, false) } catch (e) { if (e.code === 'bad_key' || e.code === 'not_found') throw e }
      // « localhost » published by a server that is elsewhere would be this machine, not the computer.
      if (direct !== null && isLoopback(new URL(direct.base).hostname) && !isLoopback(new URL(api).hostname)) direct = null
      if (direct !== null && await ping(direct, 4000)) return direct
      let proxied = null
      try { proxied = await endpoint(id, true) } catch (e) { /* a server that has no proxy */ }
      if (proxied !== null && await ping(proxied, 8000)) return proxied
      if (Date.now() > until) throw new RemoteError('computer_unreachable')
      await sleep(pollMs, signal)
    }
  }
  const stop = async (id) => { await rest('/sandboxes/' + encodeURIComponent(id), { method: 'DELETE', timeoutMs: 60000 }) }
  const ready = async (id, signal) => {
    const until = Date.now() + readyMs
    for (;;) {
      const got = await jsonOf(await rest('/sandboxes/' + encodeURIComponent(id), { signal }))
      const status = got.status ?? {}
      if (status.state === 'Running') return
      if (status.state === 'Failed' || status.state === 'Terminated' || status.state === 'Stopping') throw new RemoteError('refused', String(status.message || status.reason || status.state).slice(0, 300))
      if (Date.now() > until) throw new RemoteError('timeout', String(status.message || '').slice(0, 300))
      await sleep(pollMs, signal)
    }
  }
  return {
    /** Docker keeps the memory and the GPU of a paused computer: an idle one is stopped instead. */
    sleeps: false,
    async check () {
      const list = await jsonOf(await rest('/sandboxes?pageSize=1', { timeoutMs: 12000 }))
      if (!Array.isArray(list.items)) throw new RemoteError('not_this_service')
    },
    async create ({ ttlS, chat, signal }) {
      const resourceLimits = { cpu: String(server.cpu > 0 ? server.cpu : 2), memory: (server.memoryGb > 0 ? server.memoryGb : 4) + 'Gi' }
      if (server.gpu > 0) resourceLimits.gpu = String(server.gpu)
      const made = await jsonOf(await rest('/sandboxes', {
        method: 'POST', timeoutMs: readyMs, signal,
        json: { image: { uri: server.image || DEFAULT_IMAGE }, entrypoint: ['tail', '-f', '/dev/null'], timeout: ttlS, resourceLimits, metadata: { app: 'kybernos', chat } },
      }).catch((e) => { const why = e.code === 'refused' ? whyNotStarted(String(e.detail ?? '')) : null; throw why === null ? e : new RemoteError(why) }))
      if (typeof made.id !== 'string') throw new RemoteError('not_this_service')
      try { await ready(made.id, signal); return await connect(made.id, signal) } catch (e) {
        await stop(made.id).catch(() => {})
        throw e
      }
    },
    async attach (id) { await ready(id); return connect(id) },
    async renew (id, ttlS) { await rest('/sandboxes/' + encodeURIComponent(id) + '/renew-expiration', { method: 'POST', json: { expiresAt: new Date(Date.now() + ttlS * 1000).toISOString() } }) },
    stop,
    async run (conn, command, { timeoutMs = 60000, signal } = {}) {
      const res = await call(fetchImpl, conn.base + '/command', {
        method: 'POST', timeoutMs: timeoutMs + 5000, whole: true, signal, secrets,
        headers: { ...conn.headers, 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ command, background: false, timeout: timeoutMs }),
      })
      const out = tail(256 * 1024)
      const err = tail(64 * 1024)
      let exitCode = null
      try {
        for await (const ev of events(res.body)) {
          if (ev.type === 'stdout') out.push(String(ev.text ?? ''))
          else if (ev.type === 'stderr') err.push(String(ev.text ?? ''))
          else if (ev.type === 'execution_complete') { if (exitCode === null) exitCode = Number(ev.exit_code ?? 0); break } else if (ev.type === 'error') {
            const e = ev.error ?? {}
            if (e.ename === 'CommandTimeout') throw new RemoteError('timeout')
            const code = Number.isInteger(e.exit_code) ? e.exit_code : /^-?\d+$/.test(String(e.evalue ?? '').trim()) ? Number(e.evalue) : null
            if (code === null) throw new RemoteError('refused', String(e.evalue ?? '').slice(0, 300))
            exitCode = code
            break
          }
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
      form.append('metadata', new Blob([JSON.stringify({ path, mode: 644 })], { type: 'application/json' }), 'metadata')
      form.append('file', blob, path.split('/').pop())
      await call(fetchImpl, conn.base + '/files/upload', { method: 'POST', headers: conn.headers, body: form, timeoutMs: 3600000, secrets, signal })
    },
    download (conn, path, { signal } = {}) { return call(fetchImpl, conn.base + '/files/download?path=' + encodeURIComponent(path), { headers: conn.headers, timeoutMs: 3600000, whole: true, secrets, signal }) },
  }
}
