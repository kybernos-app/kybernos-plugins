// The host half: the routes of the Settings page and of the « Run on » menu, the keys (in DSH's credentials, never in a file of ours nor in an answer), the tools and the prompt section.
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { RemoteError, cleanAddress } from './http.mjs'
import { E2B_ONLINE, createE2b } from './provider-e2b.mjs'
import { createOpenSandbox } from './provider-opensandbox.mjs'
import { createRuntime } from './runtime.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'
import { createStore, refOf } from './store.mjs'

const TYPES = ['e2b', 'e2b-own', 'opensandbox']
const num = (v, min, max, dflt) => { const n = Number(v); return v === '' || v === null || v === undefined || !Number.isFinite(n) ? dflt : Math.min(Math.max(n, min), max) }

/** What the page sent → a server to keep. Throws `bad_*`. Everything is judged here, the page is never trusted. */
export const serverFrom = (body, id) => {
  const type = TYPES.includes(body.type) ? body.type : null
  if (type === null) throw new RemoteError('bad_request')
  const name = String(body.name ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 40)
  if (name === '') throw new RemoteError('bad_name')
  const image = String(body.image ?? '').trim()
  if (image.length > 200 || (image !== '' && !/^[A-Za-z0-9][A-Za-z0-9._\-/:@]*$/.test(image))) throw new RemoteError('bad_image')
  return {
    id, type, name, image,
    address: type === 'e2b' ? E2B_ONLINE : cleanAddress(body.address),
    computersAddress: type === 'e2b-own' && String(body.computersAddress ?? '').trim() !== '' ? cleanAddress(body.computersAddress) : '',
    cpu: Math.round(num(body.cpu, 0, 256, 0)), memoryGb: Math.round(num(body.memoryGb, 0, 2048, 0)), gpu: type === 'opensandbox' ? Math.round(num(body.gpu, 0, 16, 0)) : 0,
    idleMin: Math.round(num(body.idleMin, 1, 1440, 10)), aloneHours: num(body.aloneHours, 0.25, 168, type === 'e2b' ? 1 : 4),
  }
}

export const createHost = ({ file = join(dshHome(), 'kybernos', 'remote-computers.json'), credentials = () => null, fetchImpl = (...a) => fetch(...a) } = {}) => {
  const store = createStore(file)
  const keys = () => { const c = credentials(); if (c === null || c === undefined) throw new RemoteError('no_credentials'); return c }
  const keyOf = async (id) => { try { const got = await keys().resolve(refOf(id)); return got !== null && got !== undefined && typeof got.value === 'string' ? got.value : '' } catch (e) { if (e instanceof RemoteError) throw e; return '' } }
  const connector = (server, key) => (server.type === 'opensandbox' ? createOpenSandbox({ server, key, fetchImpl }) : createE2b({ server, key, fetchImpl }))
  const provider = async (server) => {
    const key = await keyOf(server.id)
    if (key === '' && server.type !== 'opensandbox') throw new RemoteError('no_key')
    return connector(server, key)
  }
  const runtime = createRuntime({ store, provider })
  const known = (body) => runtime.serverOf(String(body.id ?? ''))

  const SESSION_RE = /^[A-Za-z0-9_:.-]{1,128}$/
  const sessionOf = (req, body) => {
    const fromBody = body !== null && typeof body === 'object' && typeof body.sessionId === 'string' ? body.sessionId : ''
    if (SESSION_RE.test(fromBody)) return fromBody
    try { const fromQuery = new URL(req.url, 'http://x').searchParams.get('session') || ''; return SESSION_RE.test(fromQuery) ? fromQuery : '' } catch (e) { return '' }
  }
  const status = (_body, req) => {
    const s = store.get()
    const sessionId = sessionOf(req, null)
    return {
      ok: true, chosen: sessionId !== '' && Object.prototype.hasOwnProperty.call(s.chosenBySession, sessionId) ? s.chosenBySession[sessionId] : null, servers: s.servers, uses: s.uses,
      computers: s.computers.map(({ id, server, state, startedAt, cpu, memoryGb, gpu, tasks }) => ({ id, server, state, startedAt, cpu, memoryGb, gpu, tasks: tasks.filter((t) => t.state === 'running').map((t) => ({ id: t.id, command: t.command, startedAt: t.startedAt })) })),
    }
  }
  /** Adds or changes a server. Nothing is kept unless the server answers with this key. */
  const save = async (body) => {
    const s = store.get()
    const old = body.id === undefined || body.id === null ? undefined : known(body)
    const server = serverFrom(body, old !== undefined ? old.id : 'r' + randomBytes(4).toString('hex'))
    if (old === undefined && s.servers.length >= 20) throw new RemoteError('too_many_servers')
    if (s.servers.some((x) => x.id !== server.id && x.name.toLowerCase() === server.name.toLowerCase())) throw new RemoteError('same_name')
    const typed = typeof body.key === 'string' ? body.key.trim() : ''
    if (typed.length > 2000 || /[^\x21-\x7e]/.test(typed)) throw new RemoteError('bad_key')
    const moved = old !== undefined && (old.address !== server.address || old.computersAddress !== server.computersAddress || old.type !== server.type)
    // A key goes to the address it was given for, and to no other: a changed address asks for it again.
    if (typed === '' && (old === undefined || moved) && server.type !== 'opensandbox') throw new RemoteError('key_needed')
    const key = typed !== '' ? typed : (old !== undefined && !moved ? await keyOf(old.id) : '')
    if (moved && typed === '' && await keyOf(old.id) !== '') throw new RemoteError('key_needed')
    await connector(server, key).check()
    if (moved) await runtime.endServer(old.id)
    if (typed !== '') await keys().set(refOf(server.id), typed)
    s.servers = old === undefined ? [...s.servers, server] : s.servers.map((x) => (x.id === server.id ? server : x))
    store.save()
    return { ok: true, id: server.id }
  }
  const remove = async (body) => {
    const server = known(body)
    // A computer that cannot be stopped (the server is off) does not keep the person from removing it; they are told.
    let stopped = true
    try { await runtime.endServer(server.id) } catch (e) { stopped = false }
    const s = store.get()
    s.servers = s.servers.filter((x) => x.id !== server.id)
    s.computers = s.computers.filter((c) => c.server !== server.id)
    for (const [session, id] of Object.entries(s.chosenBySession)) if (id === server.id) delete s.chosenBySession[session]
    store.save()
    try { await keys().unset(refOf(server.id)) } catch (e) { /* no key was kept */ }
    return { ok: true, stopped }
  }
  const routes = [
    { path: '/kybernos-remote-computers/status', method: 'GET', run: status },
    { path: '/kybernos-remote-computers/save', method: 'POST', run: save },
    { path: '/kybernos-remote-computers/check', method: 'POST', run: async (body) => { await (await provider(known(body))).check(); return { ok: true } } },
    { path: '/kybernos-remote-computers/try', method: 'POST', run: async (body) => ({ ok: true, facts: await runtime.attempt(known(body)) }) },
    { path: '/kybernos-remote-computers/remove', method: 'POST', run: remove },
    { path: '/kybernos-remote-computers/choose', method: 'POST', run: (body, req) => {
      const sessionId = sessionOf(req, body)
      if (sessionId === '') throw new RemoteError('bad_request')
      const id = body.id === null ? null : known(body).id
      const chosenBySession = store.get().chosenBySession
      if (id === null) delete chosenBySession[sessionId]
      else chosenBySession[sessionId] = id
      store.save()
      return { ok: true, chosen: id }
    } },
    { path: '/kybernos-remote-computers/stop', method: 'POST', run: async (body) => { await runtime.stopComputer(String(body.id ?? '')); return { ok: true } } },
  ]
  return { store, runtime, routes }
}

// Hosted instance: also accept the authorities declared to DSH with --trusted-host (published by the core bundle; absent or failing, false).
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
// Host fence (scripts/test-route-hosts.mjs): a page that rebinds its own name to this machine reaches plugin routes with its own name as Host.
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch (e) { return false }
}
export const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch (e) { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      }
    })
    : route)
  return new Proxy(service, { get: (target, key) => (key === 'register' ? (route) => target.register(fence(route)) : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])) })
}

const sendJson = (res, code, payload) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(payload)) }
const readBody = (req) => new Promise((resolve) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => { size += c.length; if (size > 8192) { resolve(null); req.destroy?.() } else chunks.push(c) })
  req.on('end', () => { try { const b = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(b !== null && typeof b === 'object' && !Array.isArray(b) ? b : null) } catch (e) { resolve(null) } })
  req.on('error', () => resolve(null))
})

// Every route is the person's own page only: the right Origin, DSH's signed session, never the phone link for a write (session-guard.mjs). The reads too: they name servers and commands.
export const handlerOf = (route) => async (req, res) => {
  if (req.method !== route.method) return sendJson(res, 405, { ok: false, error: route.method + ' expected' })
  const refused = writeGuard(req)
  if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
  try {
    const body = route.method === 'POST' ? await readBody(req) : {}
    if (body === null) return sendJson(res, 400, { ok: false, error: 'bad_request' })
    return sendJson(res, 200, await route.run(body, req))
  } catch (e) {
    if (e instanceof RemoteError) return sendJson(res, 200, { ok: false, error: e.code, detail: e.detail })
    console.error('[kybernos-remote-computers] ' + route.path + ': ' + String((e && e.message) || e))
    return sendJson(res, 500, { ok: false, error: 'internal' })
  }
}

/** The chat a call belongs to: the top of its `parentSession` chain, so that a sub-agent works on its chat's computer. */
export const chatOf = (ctx, exec) => {
  let current = exec !== null && exec !== undefined && exec.agent ? (exec.agent.session ? exec.agent.session.id : exec.agent.id) : undefined
  let root = 'chat'
  for (let depth = 0; depth < 8 && typeof current === 'string' && current !== ''; depth += 1) {
    root = current
    let live
    try { live = ctx.get('sessions')?.get?.(current) } catch (e) { live = undefined }
    current = live && live.header ? live.header.parentSession : undefined
  }
  return root
}
