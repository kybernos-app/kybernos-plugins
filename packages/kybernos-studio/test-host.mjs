import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { apply, ROUTE, BODY_MAX, createStudioHost, activeScope } from './index.js'
import { sessionCookie, installSession, OTHER_SECRET } from './lib-session-test.mjs'

const home = mkdtempSync(join(tmpdir(), 'studio-host-'))
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = home
installSession(home)
const cloudKey = Symbol.for('kybernos.cloud')
const previousCloud = globalThis[cloudKey]
let scope = 'ws-A'
const seam = { version: 1, workspace: () => scope }
globalThis[cloudKey] = seam
let clock = 1000
const now = () => clock
let stampA
let stampB
let stampLocal

async function start () {
  const registered = new Map()
  const webServer = {
    register (route) {
      assert.equal(route.kind, 'exact')
      assert.equal(route.path, ROUTE)
      assert.equal(route.auth, 'required')
      assert.equal(registered.has(route.path), false)
      registered.set(route.path, route.handler)
      return () => registered.delete(route.path)
    }
  }
  let dispose = null
  const ctx = {
    get (name) { return name === 'webServer' ? webServer : undefined },
    inject () {},
    effect (fn) { dispose = fn() }
  }
  apply(ctx, { home, now })
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    const handler = registered.get(path)
    if (!handler) { res.writeHead(404); res.end(); return }
    Promise.resolve(handler(req, res)).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end() } })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  function call (method, body, headers = {}) {
    let raw
    const h = { host: authority, ...headers }
    if (body !== undefined) {
      raw = typeof body === 'string' ? body : JSON.stringify(body)
      h['content-type'] = h['content-type'] ?? 'application/json'
      h['content-length'] = Buffer.byteLength(raw)
    }
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: ROUTE, method, headers: h }, res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8')
          let json = null
          try { json = JSON.parse(text) } catch { /* non-JSON refusal */ }
          resolve({ status: res.statusCode, headers: res.headers, json })
        })
      })
      req.on('error', reject)
      req.end(raw)
    })
  }
  const browser = (extra = {}) => ({ host: authority, origin: 'http://' + authority, cookie: sessionCookie(authority), ...extra })
  const readScope = async () => {
    const result = await call('GET', undefined, { host: authority, cookie: sessionCookie(authority) })
    assert.equal(result.status, 200)
    return result.json.scope
  }
  const close = async () => {
    if (dispose) dispose()
    await new Promise(resolve => server.close(resolve))
  }
  return { call, browser, readScope, close, registered }
}

const create = (id, title, fps = { num: 24, den: 1 }) => ({ action: 'create', title, fps, requestId: id })
const rename = (id, title, base, requestId) => ({ action: 'rename', id, title, base, requestId })
const post = (app, stamp, body, extra = {}) => app.call('POST', body, app.browser({ 'x-studio-scope': stamp, ...extra }))

try {
  let app = await start()
  try {
    // Host/Origin/session fences.
    let r = await app.call('GET')
    assert.equal(r.status, 401)
    assert.deepEqual(r.json, { ok: false, error: 'sign-in required' })
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie, origin: 'http://evil.example' })
    assert.equal(r.status, 403)
    assert.equal(r.json.error, 'origin refused')
    r = await app.call('GET', undefined, { host: 'evil.example' })
    assert.equal(r.status, 403)
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: sessionCookie(app.browser().host, { secret: OTHER_SECRET }) })
    assert.equal(r.status, 401)
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 200)
    assert.match(r.json.scope, /^sc_[0-9a-f]{32}$/)
    assert.equal(r.json.scope.includes('ws-A'), false)
    assert.deepEqual(r.json.projects, [])
    const currentScope = r.json.scope
    stampA = currentScope
    r = await app.call('POST', create('a', 'x'), { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 403)
    assert.equal(r.json.error, 'origin refused')
    r = await app.call('POST', create('a', 'x'), app.browser({ 'x-kybernos-tunnel': '1' }))
    assert.equal(r.status, 403)
    assert.equal(r.json.error, 'refused_on_phone')
    r = await app.call('POST', create('a', 'x'), app.browser({ cookie: sessionCookie(app.browser().host, { secret: OTHER_SECRET }) }))
    assert.equal(r.status, 401)
    r = await app.call('PUT', undefined, app.browser())
    assert.equal(r.status, 405)
    assert.equal(r.headers.allow, 'GET, POST')
    r = await app.call('POST', create('a', 'x'), app.browser({ 'content-type': 'text/plain' }))
    assert.equal(r.status, 415)
    r = await app.call('POST', '{bad', app.browser())
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_json')
    r = await app.call('POST', JSON.stringify({ action: 'create', title: 'x'.repeat(BODY_MAX) }), app.browser())
    assert.equal(r.status, 413)
    assert.equal(r.json.error, 'request_too_large')

    // Every mutation carries the opaque scope from GET.
    r = await app.call('POST', create('without-scope', 'x'), app.browser())
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    r = await app.call('POST', create('wrong-scope', 'x'), app.browser({ 'x-studio-scope': 'sc_' + '0'.repeat(32) }))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.deepEqual(r.json.projects, [])

    // Validation and deterministic create retry.
    clock = 1000
    r = await post(app, currentScope, { ...create('a', 'x'), extra: true })
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_request')
    r = await post(app, currentScope, create('bad/id', 'x'))
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_id')
    r = await post(app, currentScope, create('bad-rate', 'x', { num: 7, den: 1 }))
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'unsupported_rate')
    r = await post(app, currentScope, create('empty-title', '   '))
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_title')

    const first = await post(app, currentScope, create('req-1', 'Mon film', { num: 30000, den: 1001 }))
    assert.equal(first.status, 200)
    assert.equal(first.json.ok, true)
    const p1 = first.json.project
    assert.deepEqual(Object.keys(p1).sort(), ['clips', 'duration', 'fps', 'id', 'rev', 'title', 'updatedAt'])
    assert.equal(p1.title, 'Mon film')
    assert.deepEqual(p1.fps, { num: 30000, den: 1001 })
    assert.equal(p1.rev, 0)
    assert.equal(p1.clips, 0)
    assert.equal(p1.duration, 0)
    assert.equal(p1.updatedAt, 1000)
    assert.match(p1.id, /^st_[0-9a-f]{32}$/)
    clock = 1500
    r = await post(app, currentScope, create('req-1', 'Mon film', { num: 30000, den: 1001 }))
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.project, p1)
    r = await post(app, currentScope, create('req-1', 'Un autre titre'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'request_conflict')
    clock = 2000
    const second = await post(app, currentScope, create('req-2', 'Deuxième'))
    assert.equal(second.status, 200)
    clock = 2100
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 200)
    assert.equal(r.json.scope, currentScope)
    assert.deepEqual(r.json.projects.map(p => p.title), ['Deuxième', 'Mon film'])
    assert.equal(r.json.projects[1].updatedAt, 1000)

    // Rename: revision check, idempotency and conflict.
    clock = 3000
    r = await post(app, currentScope, rename(p1.id, 'Film renommé', 0, 'rename-1'))
    assert.equal(r.status, 200)
    assert.equal(r.json.project.rev, 1)
    assert.equal(r.json.project.title, 'Film renommé')
    assert.equal(r.json.project.updatedAt, 3000)
    clock = 4000
    const retried = await post(app, currentScope, rename(p1.id, 'Film renommé', 0, 'rename-1'))
    assert.equal(retried.status, 200)
    assert.deepEqual(retried.json.project, r.json.project)
    r = await post(app, currentScope, rename(p1.id, 'Autre chose', 0, 'rename-1'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'request_conflict')
    r = await post(app, currentScope, rename(p1.id, 'Périmé', 0, 'rename-2'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'stale_revision')
    r = await post(app, currentScope, rename(p1.id, 'Film renommé', 1, 'rename-3'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'unchanged')
    r = await post(app, currentScope, rename('st_missing', 'Absent', 0, 'rename-4'))
    assert.equal(r.status, 404)
    assert.equal(r.json.error, 'project_not_found')
    r = await post(app, currentScope, rename(p1.id, 'Négatif', -1, 'rename-5'))
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_revision')
  } finally { await app.close() }

  // Restart: SQLite state, timestamps and the opaque scope stamp survive; writes continue from head.
  app = await start()
  try {
    let r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 200)
    assert.equal(r.json.scope, stampA)
    const p1 = r.json.projects.find(p => p.title === 'Film renommé')
    assert.equal(p1.rev, 1)
    assert.equal(p1.updatedAt, 3000)
    assert.equal(r.json.projects.length, 2)
    clock = 5000
    r = await post(app, stampA, rename(p1.id, 'Après redémarrage', 1, 'rename-6'))
    assert.equal(r.status, 200)
    assert.equal(r.json.project.rev, 2)
    assert.equal(r.json.project.updatedAt, 5000)

    // Workspace IDs differing only in case must not alias on macOS or Windows.
    scope = 'ws-a'
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.notEqual(r.json.scope, stampA)
    assert.deepEqual(r.json.projects, [])

    // Another tab switches workspace while this tab still holds stamp A.
    scope = 'ws-B'
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 200)
    stampB = r.json.scope
    assert.notEqual(stampB, stampA)
    assert.match(stampB, /^sc_[0-9a-f]{32}$/)
    assert.deepEqual(r.json.projects, [])
    r = await post(app, stampA, rename(p1.id, 'Vol par autre onglet', 2, 'rename-7'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    r = await post(app, stampA, create('cross-tab', 'Création périmée'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    r = await app.call('POST', '{bad', app.browser({ 'x-studio-scope': stampA }))
    assert.equal(r.status, 400)
    assert.equal(r.json.error, 'invalid_json')
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.deepEqual(r.json, { ok: true, scope: stampB, projects: [] })
    const b = await post(app, stampB, create('req-1', 'Projet B'))
    assert.equal(b.status, 200)
    assert.equal(b.json.project.title, 'Projet B')
    r = await post(app, stampB, rename(p1.id, 'Absent de B', 2, 'rename-8'))
    assert.equal(r.status, 404)
    assert.equal(r.json.error, 'project_not_found')

    // Back in workspace A, the old tab still cannot mutate with stamp B and nothing changed meanwhile.
    scope = 'ws-A'
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.json.scope, stampA)
    assert.equal(r.json.projects.find(p => p.id === p1.id).title, 'Après redémarrage')
    r = await post(app, stampB, rename(p1.id, 'Mauvais onglet', 2, 'rename-9'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    r = await post(app, stampA, rename(p1.id, 'Même onglet', 2, 'rename-10'))
    assert.equal(r.status, 200)
    assert.equal(r.json.project.rev, 3)

    // Signed out/local scope is separate from any account workspace.
    delete globalThis[cloudKey]
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 200)
    stampLocal = r.json.scope
    assert.notEqual(stampLocal, stampA)
    assert.deepEqual(r.json.projects, [])
    const local = await post(app, stampLocal, create('req-1', 'Projet local'))
    assert.equal(local.status, 200)
    assert.equal(local.json.project.title, 'Projet local')
    r = await post(app, stampA, create('stale-local', 'Ne doit pas apparaître'))
    assert.equal(r.status, 409)
    assert.equal(r.json.error, 'workspace_changed')
    globalThis[cloudKey] = seam
    scope = 'ws-A'
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.json.scope, stampA)
    assert.equal(r.json.projects.find(p => p.id === p1.id).title, 'Même onglet')

    // A broken or unsafe account seam fails closed, never falling back to local data.
    scope = '../other'
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 503)
    assert.equal(r.json.error, 'workspace_unavailable')
    globalThis[cloudKey] = { version: 1, workspace: () => { throw new Error('temporary') } }
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 503)
    assert.equal(r.json.error, 'workspace_unavailable')
    globalThis[cloudKey] = { version: 2, workspace: () => 'ws-A' }
    r = await app.call('GET', undefined, { host: app.browser().host, cookie: app.browser().cookie })
    assert.equal(r.status, 503)
    globalThis[cloudKey] = seam
    scope = 'ws-A'
  } finally { await app.close() }

  // A closed host refuses to reopen its store; stamp mismatch is refused before any write.
  const direct = createStudioHost({ home, scopeOf: activeScope, now })
  assert.equal(direct.scope(), stampA)
  assert.equal(direct.list().projects.length, 2)
  assert.throws(() => direct.create(create('wrong-direct', 'Refusé'), stampB), { code: 'workspace_changed' })
  assert.equal(direct.list().projects.length, 2)
  direct.close()
  assert.throws(() => direct.list(), { code: 'storage_unavailable' })
  assert.throws(() => direct.scope(), { code: 'storage_unavailable' })

  // Lifecycle: a late webServer injection after disposal must not register anything.
  {
    let inject = null
    let cleanup = null
    let registrations = 0
    const ctx = {
      get () { return undefined },
      inject (names, callback) { assert.deepEqual(names, ['webServer']); inject = callback },
      effect (fn) { cleanup = fn() }
    }
    apply(ctx, { home, now, scopeOf: () => 'local' })
    cleanup()
    inject({ get: (name) => name === 'webServer' ? { register () { registrations += 1; return () => {} } } : undefined })
    assert.equal(registrations, 0)
  }

  // Lifecycle: mounts when injected, and its disposer removes the route.
  {
    let inject = null
    let cleanup = null
    let registrations = 0
    let removals = 0
    const server = { register (route) { assert.equal(route.kind, 'exact'); assert.equal(route.path, ROUTE); assert.equal(route.auth, 'required'); registrations += 1; return () => { removals += 1 } } }
    const ctx = {
      get () { return undefined },
      inject (names, callback) { assert.deepEqual(names, ['webServer']); inject = callback },
      effect (fn) { cleanup = fn() }
    }
    apply(ctx, { home, now, scopeOf: () => 'local' })
    assert.equal(registrations, 0)
    inject({ get: (name) => name === 'webServer' ? server : undefined })
    assert.equal(registrations, 1)
    cleanup()
    assert.equal(removals, 1)
  }
} finally {
  if (previousCloud === undefined) delete globalThis[cloudKey]
  else globalThis[cloudKey] = previousCloud
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  rmSync(home, { recursive: true, force: true })
}

console.log('Studio host: auth fences, scope stamps, cross-tab switching, idempotent rename, restart, disposal and safety refusals passed')
