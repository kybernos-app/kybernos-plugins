import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { apply, ROUTE, MEDIA_ROUTE, EDITOR_ROUTE, BODY_MAX, MEDIA_MAX_FILE, MEDIA_QUOTA, createStudioHost, activeScope } from './index.js'
import { receiveMedia } from './media.mjs'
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

async function start (options = {}) {
  const registered = new Map()
  const webServer = {
    register (route) {
      assert.equal(route.kind, 'exact')
      assert.ok([ROUTE, MEDIA_ROUTE, EDITOR_ROUTE].includes(route.path))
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
  apply(ctx, { home, now, ...options })
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname
    const handler = registered.get(path)
    if (!handler) { res.writeHead(404); res.end(); return }
    Promise.resolve(handler(req, res)).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end() } })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const authority = '127.0.0.1:' + port
  function call (method, body, headers = {}, url = ROUTE) {
    let raw
    const h = { host: authority, ...headers }
    if (body !== undefined) {
      raw = Buffer.isBuffer(body) ? body : typeof body === 'string' ? body : JSON.stringify(body)
      h['content-type'] = h['content-type'] ?? (Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json')
      h['content-length'] = h['content-length'] ?? String(Buffer.byteLength(raw))
    }
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: h }, res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => {
          const responseBody = Buffer.concat(chunks)
          const text = responseBody.toString('utf8')
          let json = null
          try { json = JSON.parse(text) } catch { /* non-JSON refusal */ }
          resolve({ status: res.statusCode, headers: res.headers, json, body: responseBody })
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
  return { call, browser, readScope, close, registered, authority, port }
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
      inject (names, callback) { assert.ok(['webServer', 'tools', 'systemPrompt'].includes(names[0])); if (names[0] === 'webServer') inject = callback },
      effect (fn) { cleanup = fn() }
    }
    apply(ctx, { home, now, scopeOf: () => 'local' })
    cleanup()
    inject({ get: (name) => name === 'webServer' ? { register () { registrations += 1; return () => {} } } : undefined })
    assert.equal(registrations, 0)
  }

  // Lifecycle: mounts both routes when injected, and their disposers remove both.
  {
    let inject = null
    let cleanup = null
    let registrations = 0
    let removals = 0
    const paths = new Set()
    const server = { register (route) {
      assert.equal(route.kind, 'exact')
      assert.ok([ROUTE, MEDIA_ROUTE, EDITOR_ROUTE].includes(route.path))
      assert.equal(route.auth, 'required')
      paths.add(route.path)
      registrations += 1
      return () => { removals += 1 }
    } }
    const ctx = {
      get () { return undefined },
      inject (names, callback) { assert.ok(['webServer', 'tools', 'systemPrompt'].includes(names[0])); if (names[0] === 'webServer') inject = callback },
      effect (fn) { cleanup = fn() }
    }
    apply(ctx, { home, now, scopeOf: () => 'local' })
    assert.equal(registrations, 0)
    inject({ get: (name) => name === 'webServer' ? server : undefined })
    assert.equal(registrations, 3)
    assert.deepEqual([...paths].sort(), [EDITOR_ROUTE, MEDIA_ROUTE, ROUTE])
    cleanup()
    assert.equal(removals, 3)
  }

  // Local media import: guarded routes, signatures, dedupe, Range, persistence and quota.
  {
    const mp4Ftyp = (brand = 'isom', compatible = 'isom') => {
      const box = Buffer.alloc(20)
      box.writeUInt32BE(20, 0)
      box.write('ftyp', 4, 'latin1')
      box.write(brand, 8, 'latin1')
      box.writeUInt32BE(0, 12)
      box.write(compatible, 16, 'latin1')
      return box
    }
    const mp4Bytes = mp4Ftyp('isom', 'isom')
    const movBytes = mp4Ftyp('qt  ', 'qt  ')
    const m4aBytes = mp4Ftyp('M4A ', 'M4A ')
    const webmBytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x8b, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d])
    const mp3Bytes = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(12, 0x55)])
    const wavBytes = (() => {
      const b = Buffer.alloc(24)
      b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(16, 4); b.write('WAVE', 8, 'latin1')
      b.write('fmt ', 12, 'latin1'); b.writeUInt32LE(4, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
      return b
    })()
    const oggBytes = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.from([0, 2]), Buffer.alloc(21), Buffer.from('OpusHead', 'latin1')])
    const jpegBytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0', 'latin1'), Buffer.alloc(8, 0x2a), Buffer.from([0xff, 0xd9])])
    const pngBytes = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR', 'latin1'), Buffer.alloc(13, 1), Buffer.alloc(4, 0)])
    const webpBytes = (() => {
      const b = Buffer.alloc(24)
      b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(16, 4); b.write('WEBP', 8, 'latin1')
      b.write('VP8 ', 12, 'latin1'); b.writeUInt32LE(8, 16)
      return b
    })()
    const gifBytes = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(10, 0x2a)])
    const fixtures = [
      { name: 'film été.mp4', bytes: mp4Bytes, kind: 'video', mime: 'video/mp4' },
      { name: 'page.webm', bytes: webmBytes, kind: 'video', mime: 'video/webm' },
      { name: 'prise.mov', bytes: movBytes, kind: 'video', mime: 'video/quicktime' },
      { name: 'bande.mp3', bytes: mp3Bytes, kind: 'audio', mime: 'audio/mpeg' },
      { name: 'son.wav', bytes: wavBytes, kind: 'audio', mime: 'audio/wav' },
      { name: 'piste.m4a', bytes: m4aBytes, kind: 'audio', mime: 'audio/mp4' },
      { name: 'voix.ogg', bytes: oggBytes, kind: 'audio', mime: 'audio/ogg' },
      { name: 'portrait.jpg', bytes: jpegBytes, kind: 'image', mime: 'image/jpeg' },
      { name: 'image.png', bytes: pngBytes, kind: 'image', mime: 'image/png' },
      { name: 'paysage.webp', bytes: webpBytes, kind: 'image', mime: 'image/webp' },
      { name: 'animation.gif', bytes: gifBytes, kind: 'image', mime: 'image/gif' }
    ]
    const mediaUrl = (project, stamp, id) => MEDIA_ROUTE + '?project=' + encodeURIComponent(project) + '&scope=' + encodeURIComponent(stamp) + (id === undefined ? '' : '&id=' + encodeURIComponent(id))
    const uploadTo = (target, project, stamp, name, bytes, extra = {}) => target.call('POST', bytes, target.browser({
      'x-studio-scope': stamp, 'x-studio-name': encodeURIComponent(name), 'content-type': 'application/octet-stream', ...extra
    }), mediaUrl(project, stamp))
    const getFrom = (target, project, stamp, id, extra = {}) => target.call('GET', undefined, target.browser(extra), mediaUrl(project, stamp, id))
    const headFrom = (target, project, stamp, id, extra = {}) => target.call('HEAD', undefined, target.browser(extra), mediaUrl(project, stamp, id))
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
    const slowUpload = (target, project, stamp, name, bytes, between) => new Promise((resolve, reject) => {
      const headers = {
        host: target.authority, origin: 'http://' + target.authority, cookie: sessionCookie(target.authority),
        'x-studio-scope': stamp, 'x-studio-name': encodeURIComponent(name),
        'content-type': 'application/octet-stream', 'content-length': String(bytes.length)
      }
      const req = http.request({ host: '127.0.0.1', port: target.port, path: mediaUrl(project, stamp), method: 'POST', headers }, res => {
        const chunks = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('end', () => {
          const raw = Buffer.concat(chunks)
          let json = null
          try { json = JSON.parse(raw.toString('utf8')) } catch { /* non-JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, json, body: raw })
        })
      })
      req.on('error', reject)
      const split = Math.max(1, Math.floor(bytes.length / 2))
      req.write(bytes.subarray(0, split))
      setTimeout(() => {
        try { between?.() } catch (error) { reject(error); return }
        req.end(bytes.subarray(split))
      }, 60)
    })

    let mediaApp = await start()
    try {
      scope = 'ws-A'
      globalThis[cloudKey] = seam
      let r = await mediaApp.call('GET', undefined, { host: mediaApp.authority, cookie: sessionCookie(mediaApp.authority) })
      assert.equal(r.status, 200)
      const currentA = r.json.scope
      stampA = currentA
      clock = 10000
      r = await post(mediaApp, currentA, create('media-project-1', 'Projet médias'))
      assert.equal(r.status, 200)
      const project = r.json.project
      const tmpDir = join(home, 'kybernos', 'studio', currentA, 'media', '.tmp')

      // Guards and query validation.
      r = await mediaApp.call('GET', undefined, { host: mediaApp.authority }, mediaUrl(project.id, currentA))
      assert.equal(r.status, 401)
      r = await mediaApp.call('GET', undefined, mediaApp.browser({ origin: 'http://evil.example' }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 403)
      assert.equal(r.json.error, 'origin refused')
      r = await mediaApp.call('GET', undefined, mediaApp.browser({ host: 'evil.example' }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 403)
      r = await mediaApp.call('GET', undefined, mediaApp.browser({ cookie: sessionCookie(mediaApp.authority, { secret: OTHER_SECRET }) }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 401)
      r = await mediaApp.call('PUT', undefined, mediaApp.browser(), mediaUrl(project.id, currentA))
      assert.equal(r.status, 405)
      assert.equal(r.headers.allow, 'GET, HEAD, POST')
      r = await uploadTo(mediaApp, project.id, currentA, 'film.mp4', mp4Bytes, { 'x-kybernos-tunnel': '1' })
      assert.equal(r.status, 403)
      assert.equal(r.json.error, 'refused_on_phone')
      r = await mediaApp.call('GET', undefined, mediaApp.browser(), MEDIA_ROUTE)
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_request')
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.deepEqual(r.json, { ok: true, items: [] })
      r = await headFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.equal(r.body.length, 0)
      r = await getFrom(mediaApp, project.id, 'sc_' + '0'.repeat(32))
      assert.equal(r.status, 409)
      assert.equal(r.json.error, 'workspace_changed')
      r = await getFrom(mediaApp, 'bad/id', currentA)
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_id')
      r = await getFrom(mediaApp, 'st_' + '0'.repeat(32), currentA)
      assert.equal(r.status, 404)
      assert.equal(r.json.error, 'project_not_found')

      // Upload validation: media type, scope header, name, signatures and size.
      r = await uploadTo(mediaApp, project.id, currentA, 'film.mp4', mp4Bytes, { 'content-type': 'text/plain' })
      assert.equal(r.status, 415)
      assert.equal(r.json.error, 'unsupported_media_type')
      r = await mediaApp.call('POST', mp4Bytes, mediaApp.browser({ 'content-type': 'application/octet-stream', 'x-studio-name': encodeURIComponent('film.mp4') }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 409)
      assert.equal(r.json.error, 'workspace_changed')
      r = await mediaApp.call('POST', mp4Bytes, mediaApp.browser({ 'content-type': 'application/octet-stream', 'x-studio-scope': currentA }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_name')
      r = await uploadTo(mediaApp, project.id, currentA, 'placeholder', mp4Bytes, { 'x-studio-name': '%E0%A4%A' })
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_name')
      r = await uploadTo(mediaApp, project.id, currentA, 'placeholder', mp4Bytes, { 'x-studio-name': '..%2Fsecret.mp4' })
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_name')
      r = await uploadTo(mediaApp, project.id, currentA, 'evil.mp4', Buffer.from('<html><script>alert(1)</script></html>'))
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_media')
      r = await uploadTo(mediaApp, project.id, currentA, 'empty.mp4', Buffer.alloc(0))
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_media')
      r = await mediaApp.call('POST', Buffer.alloc(0), mediaApp.browser({
        'content-type': 'application/octet-stream', 'x-studio-scope': currentA, 'x-studio-name': encodeURIComponent('huge.mp4'),
        'content-length': String(MEDIA_MAX_FILE + 1)
      }), mediaUrl(project.id, currentA))
      assert.equal(r.status, 413)
      assert.equal(r.json.error, 'media_too_large')
      r = await getFrom(mediaApp, project.id, currentA)
      assert.deepEqual(r.json, { ok: true, items: [] })
      assert.deepEqual(readdirSync(tmpDir), [])

      // All allowed media types, exact item shape and newest-first listing.
      const uploaded = []
      for (const fixture of fixtures) {
        clock += 10
        r = await uploadTo(mediaApp, project.id, currentA, fixture.name, fixture.bytes)
        assert.equal(r.status, 200, fixture.name + ': ' + JSON.stringify(r.json))
        assert.equal(r.json.ok, true)
        assert.equal(r.json.duplicate, false)
        const item = r.json.item
        assert.match(item.id, /^me_[0-9a-f]{32}$/)
        assert.equal(item.name, fixture.name)
        assert.equal(item.kind, fixture.kind)
        assert.equal(item.mime, fixture.mime)
        assert.equal(item.size, fixture.bytes.length)
        assert.equal(item.createdAt, clock)
        uploaded.push(item)
      }
      assert.deepEqual(Object.keys(uploaded[0]).sort(), ['createdAt', 'id', 'kind', 'mime', 'name', 'size'])
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.deepEqual(r.json.items.map(item => item.id), uploaded.slice().reverse().map(item => item.id))
      assert.deepEqual(r.json.items[0], uploaded[uploaded.length - 1])

      // Content dedupe returns the existing item under its original name.
      const pngItem = uploaded.find(item => item.mime === 'image/png')
      clock += 10
      r = await uploadTo(mediaApp, project.id, currentA, 'copie.png', pngBytes)
      assert.equal(r.status, 200)
      assert.equal(r.json.duplicate, true)
      assert.equal(r.json.item.id, pngItem.id)
      assert.equal(r.json.item.name, pngItem.name)
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.json.items.length, fixtures.length)

      // Native streaming headers, body bytes, HEAD and byte ranges.
      for (const [i, fixture] of fixtures.entries()) {
        for (const headers of [{}, { range: 'bytes=1-3' }]) {
          const preview = await getFrom(mediaApp, project.id, currentA, uploaded[i].id, headers)
          assert.equal(preview.status, headers.range ? 206 : 200)
          assert.equal(preview.headers['content-security-policy'], "default-src 'none'; sandbox")
          assert.equal(preview.headers['x-content-type-options'], 'nosniff')
          assert.equal(preview.headers['content-type'], fixture.mime)
        }
      }
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id)
      assert.equal(r.status, 200)
      assert.equal(r.headers['content-type'], 'video/mp4')
      assert.equal(r.headers['cache-control'], 'private, no-store')
      assert.equal(r.headers['x-content-type-options'], 'nosniff')
      assert.equal(r.headers['accept-ranges'], 'bytes')
      assert.equal(r.headers['content-length'], String(mp4Bytes.length))
      assert.deepEqual(r.body, mp4Bytes)
      r = await headFrom(mediaApp, project.id, currentA, uploaded[0].id)
      assert.equal(r.status, 200)
      assert.equal(r.body.length, 0)
      assert.equal(r.headers['content-type'], 'video/mp4')
      assert.equal(r.headers['content-length'], String(mp4Bytes.length))
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: 'bytes=4-9' })
      assert.equal(r.status, 206)
      assert.equal(r.headers['content-range'], `bytes 4-9/${mp4Bytes.length}`)
      assert.equal(r.headers['content-length'], '6')
      assert.deepEqual(r.body, mp4Bytes.subarray(4, 10))
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: 'bytes=10-' })
      assert.equal(r.status, 206)
      assert.equal(r.headers['content-range'], `bytes 10-${mp4Bytes.length - 1}/${mp4Bytes.length}`)
      assert.deepEqual(r.body, mp4Bytes.subarray(10))
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: 'bytes=-4' })
      assert.equal(r.status, 206)
      assert.equal(r.headers['content-range'], `bytes ${mp4Bytes.length - 4}-${mp4Bytes.length - 1}/${mp4Bytes.length}`)
      assert.deepEqual(r.body, mp4Bytes.subarray(mp4Bytes.length - 4))
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: 'bytes=0-999' })
      assert.equal(r.status, 206)
      assert.deepEqual(r.body, mp4Bytes)
      for (const bad of ['bytes=999-', 'bytes=5-2', 'bytes=0-1,3-4', 'items=0-1']) {
        r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: bad })
        assert.equal(r.status, 416, bad)
        assert.equal(r.json.error, 'invalid_range')
        assert.equal(r.headers['content-range'], `bytes */${mp4Bytes.length}`)
      }
      r = await headFrom(mediaApp, project.id, currentA, uploaded[0].id, { range: 'bytes=999-' })
      assert.equal(r.status, 416)
      assert.equal(r.body.length, 0)
      r = await getFrom(mediaApp, project.id, currentA, 'me_' + '0'.repeat(32))
      assert.equal(r.status, 404)
      assert.equal(r.json.error, 'media_not_found')
      r = await getFrom(mediaApp, project.id, currentA, 'bad')
      assert.equal(r.status, 400)
      assert.equal(r.json.error, 'invalid_id')

      // Workspace isolation: B cannot list or stream A's media.
      scope = 'ws-B'
      r = await mediaApp.call('GET', undefined, { host: mediaApp.authority, cookie: sessionCookie(mediaApp.authority) })
      const currentB = r.json.scope
      assert.notEqual(currentB, currentA)
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 409)
      assert.equal(r.json.error, 'workspace_changed')
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id)
      assert.equal(r.status, 409)
      r = await getFrom(mediaApp, project.id, currentB)
      assert.equal(r.status, 404)
      assert.equal(r.json.error, 'project_not_found')
      clock += 10
      r = await post(mediaApp, currentB, create('media-project-b', 'Projet B médias'))
      assert.equal(r.status, 200)
      const projectB = r.json.project
      r = await uploadTo(mediaApp, projectB.id, currentB, 'portrait.jpg', jpegBytes)
      assert.equal(r.status, 200)
      const projectBItem = r.json.item
      r = await getFrom(mediaApp, projectB.id, currentB)
      assert.deepEqual(r.json.items.map(item => item.id), [projectBItem.id])
      scope = 'ws-A'
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.equal(r.json.items.length, fixtures.length)
      r = await getFrom(mediaApp, projectB.id, currentB)
      assert.equal(r.status, 409)

      // Oversized stream limit cleans its temporary before responding.
      const limitTemp = join(tmpDir, 'a'.repeat(32) + '.part')
      await assert.rejects(receiveMedia(Readable.from([Buffer.alloc(32)]), limitTemp, 8), error => error.code === 'media_too_large')
      assert.equal(existsSync(limitTemp), false)

      // A workspace switch during the upload body refuses the commit.
      clock += 10
      const movingBytes = Buffer.concat([mp4Ftyp('isom', 'isom'), Buffer.alloc(20, 0x61)])
      r = await slowUpload(mediaApp, project.id, currentA, 'glissement.mp4', movingBytes, () => { scope = 'ws-B' })
      assert.equal(r.status, 409)
      assert.equal(r.json.error, 'workspace_changed')
      scope = 'ws-A'
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.equal(r.json.items.length, fixtures.length)
      assert.deepEqual(readdirSync(tmpDir), [])

      // Interrupted upload leaves no item and no temporary.
      await new Promise(resolve => {
        const req = http.request({
          host: '127.0.0.1', port: mediaApp.port, path: mediaUrl(project.id, currentA), method: 'POST',
          headers: {
            host: mediaApp.authority, origin: 'http://' + mediaApp.authority, cookie: sessionCookie(mediaApp.authority),
            'x-studio-scope': currentA, 'x-studio-name': encodeURIComponent('coupé.mp4'),
            'content-type': 'application/octet-stream', 'content-length': String(movingBytes.length)
          }
        }, res => { res.resume(); res.on('end', resolve); res.on('close', resolve) })
        req.on('error', resolve)
        req.on('close', resolve)
        req.write(movingBytes.subarray(0, 10))
        setTimeout(() => { req.destroy(); setTimeout(resolve, 60) }, 40)
      })
      await delay(100)
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.equal(r.json.items.length, fixtures.length)
      assert.deepEqual(readdirSync(tmpDir), [])

      // Restart persists media; stale temporaries are swept when the library opens.
      await mediaApp.close()
      mkdirSync(tmpDir, { recursive: true })
      const staleTemp = join(tmpDir, 'b'.repeat(32) + '.part')
      writeFileSync(staleTemp, 'partial')
      mediaApp = await start()
      r = await mediaApp.call('GET', undefined, { host: mediaApp.authority, cookie: sessionCookie(mediaApp.authority) })
      assert.equal(r.status, 200)
      assert.equal(r.json.scope, currentA)
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.status, 200)
      assert.equal(r.json.items.length, fixtures.length)
      assert.equal(r.json.items[0].id, uploaded[uploaded.length - 1].id)
      assert.equal(existsSync(staleTemp), false)
      assert.deepEqual(readdirSync(tmpDir), [])
      r = await getFrom(mediaApp, project.id, currentA, uploaded[0].id)
      assert.equal(r.status, 200)
      assert.deepEqual(r.body, mp4Bytes)
      r = await uploadTo(mediaApp, project.id, currentA, 'copie2.png', pngBytes)
      assert.equal(r.status, 200)
      assert.equal(r.json.duplicate, true)
      assert.equal(r.json.item.id, pngItem.id)
      r = await getFrom(mediaApp, project.id, currentA)
      assert.equal(r.json.items.length, fixtures.length)
    } finally {
      await mediaApp.close()
    }

    // Quota caps stored bytes; a duplicate stays allowed at the quota.
    {
      scope = 'ws-Q'
      globalThis[cloudKey] = seam
      const quotaApp = await start({ mediaQuota: 100 })
      try {
        let r = await quotaApp.call('GET', undefined, { host: quotaApp.authority, cookie: sessionCookie(quotaApp.authority) })
        const stampQ = r.json.scope
        clock += 10
        r = await post(quotaApp, stampQ, create('media-q', 'Quota'))
        const projectQ = r.json.project
        const sixtyA = Buffer.concat([mp4Ftyp('isom', 'isom'), Buffer.alloc(40, 0x71)])
        const sixtyB = Buffer.concat([mp4Ftyp('isom', 'isom'), Buffer.alloc(40, 0x72)])
        assert.equal(sixtyA.length, 60)
        r = await uploadTo(quotaApp, projectQ.id, stampQ, 'soixante.mp4', sixtyA)
        assert.equal(r.status, 200)
        const first = r.json.item
        r = await uploadTo(quotaApp, projectQ.id, stampQ, 'soixante-deux.mp4', sixtyB)
        assert.equal(r.status, 507)
        assert.equal(r.json.error, 'media_quota')
        r = await uploadTo(quotaApp, projectQ.id, stampQ, 'doublon.mp4', sixtyA)
        assert.equal(r.status, 200)
        assert.equal(r.json.duplicate, true)
        assert.equal(r.json.item.id, first.id)
        r = await getFrom(quotaApp, projectQ.id, stampQ)
        assert.deepEqual(r.json.items.map(item => item.id), [first.id])
        assert.deepEqual(readdirSync(join(home, 'kybernos', 'studio', stampQ, 'media', '.tmp')), [])
      } finally { await quotaApp.close() }
    }

    // Direct host: two in-flight uploads maximum and cleanup only of exact reserved temporaries.
    {
      const capHost = createStudioHost({ home, scopeOf: () => 'ws-CAP', now })
      try {
        const stampCap = capHost.scope()
        const created = capHost.create(create('cap-project', 'Cap'), stampCap)
        const first = capHost.reserveMediaUpload(created.id, stampCap, 10)
        const second = capHost.reserveMediaUpload(created.id, stampCap, 10)
        const capDir = join(home, 'kybernos', 'studio', stampCap, 'media', '.tmp')
        const fake = join(capDir, 'f'.repeat(32) + '.part')
        writeFileSync(first, 'reserved')
        writeFileSync(fake, 'not reserved')
        assert.throws(() => capHost.reserveMediaUpload(created.id, stampCap, 10), { code: 'too_many_uploads' })
        capHost.discardMediaUpload(fake)
        assert.equal(existsSync(fake), true)
        capHost.discardMediaUpload(first)
        assert.equal(existsSync(first), false)
        const third = capHost.reserveMediaUpload(created.id, stampCap, 10)
        assert.equal(typeof third, 'string')
        capHost.discardMediaUpload(second)
        capHost.discardMediaUpload(third)
        assert.equal(existsSync(second), false)
        assert.equal(existsSync(third), false)
        rmSync(fake, { force: true })
      } finally { capHost.close() }
    }
  }
} finally {
  if (previousCloud === undefined) delete globalThis[cloudKey]
  else globalThis[cloudKey] = previousCloud
  if (previousHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = previousHome
  rmSync(home, { recursive: true, force: true })
}

console.log('Studio host: auth fences, scope stamps, cross-tab switching, idempotent rename, media import/range/quota, restart, disposal and safety refusals passed')
