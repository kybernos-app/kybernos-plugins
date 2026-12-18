// An installed application at its own address, through a real gate over real sockets.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '../core/config.mjs'
import { createGate } from '../core/server.mjs'
import { signSession } from '../core/session.mjs'
import { appHost, appOf } from '../core/apps.mjs'

const MAIN = '0b5c7e5e-8a0d-4c3e-9d7b-1f2a3b4c5d6e.par.example.test'
const APP = appHost(MAIN, 8085)
const NAV = { accept: 'text/html' }
const call = (port, host, path, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path, headers: { host, 'x-forwarded-host': host, 'x-forwarded-proto': 'https', ...headers } }, (res) => {
    let text = ''
    res.on('data', (c) => { text += c })
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }))
  })
  req.on('error', reject)
  req.end()
})
async function world (t, env = {}) {
  let clock = Date.now()
  const seen = []
  const app = http.createServer((req, res) => { seen.push(req.headers); res.end('the application') })
  await new Promise((resolve) => app.listen(8085, '127.0.0.1', resolve))
  const config = await loadConfig({
    DSH_HOME: mkdtempSync(join(tmpdir(), 'kb-gate-apps-')), KYBERNOS_GATE_PASSWORD: 'correct horse battery', KYBERNOS_GATE_PORT: '0', KYBERNOS_GATE_TRUST_PROXY: '1',
    KYBERNOS_PUBLIC_HOST: MAIN, KYBERNOS_GATE_APPS: 'on', ...env
  }, { hashParams: { N: 1024, r: 8, p: 1 } })
  const gate = createGate(config, { log: () => {}, now: () => clock })
  const { port } = await gate.listen()
  t.after(async () => { await gate.close(); app.closeAllConnections(); await new Promise((resolve) => app.close(resolve)) })
  const main = `__Host-kybernos_gate=${signSession(config.secret, { now: clock, ttlMs: 3600000 })}`
  return { port, seen, main, later: (ms) => { clock += ms } }
}

test('the address names one port of this computer and nothing else', () => {
  assert.equal(appOf(MAIN, APP), 8085)
  for (const host of [MAIN, APP.replace('8085', '3081'), APP.replace('0b5c', 'ffff'), `x.${APP}`, APP.replace('.test', '.evil')]) assert.equal(appOf(MAIN, host), null)
})

test('a signed-in browser is handed to the application, which never sees the gate\'s cookie; nobody else gets in', async (t) => {
  const { port, seen, main, later } = await world(t)
  // Not signed in: sent to the computer, which asks for the sign-in.
  const first = await call(port, APP, '/', NAV)
  assert.ok(first.text.includes(`https://${MAIN}/__gate/app/8085`))
  assert.equal((await call(port, APP, '/api')).status, 401)
  assert.match((await call(port, MAIN, '/__gate/app/8085', NAV)).headers.location, /login\?next=%2F__gate%2Fapp%2F8085$/)
  // The computer's own session does not open the application, and no made-up pass does.
  assert.equal((await call(port, APP, '/api', { cookie: main })).status, 401)
  assert.equal((await call(port, APP, '/__gate/enter?t=v1.a.b', NAV)).headers['set-cookie'], undefined)
  const pass = async () => new URL((await call(port, MAIN, '/__gate/app/8085', { ...NAV, cookie: main })).headers.location)
  const link = await pass()
  assert.equal(link.host, APP)
  const entered = await call(port, APP, link.pathname + link.search, NAV)
  const cookie = entered.headers['set-cookie'][0].split(';')[0]
  const page = await call(port, APP, '/', { ...NAV, cookie: `${cookie}; own=1` })
  assert.equal(page.text, 'the application')
  assert.equal(seen[0].cookie, 'own=1')
  // That session opens neither the computer nor another application, and a pass is for its port and for a minute.
  assert.equal((await call(port, MAIN, '/x', { cookie })).status, 401)
  assert.equal((await call(port, appHost(MAIN, 8086), '/', { cookie })).status, 401)
  assert.equal((await call(port, appHost(MAIN, 8086), link.pathname + link.search, NAV)).headers['set-cookie'], undefined)
  const old = await pass()
  later(61000)
  assert.equal((await call(port, APP, old.pathname + old.search, NAV)).headers['set-cookie'], undefined)
  // Another site's request that changes something is refused; a port outside the range is not served.
  assert.equal((await call(port, APP, '/', { cookie, 'sec-fetch-site': 'same-site' }, 'POST')).status, 403)
  assert.equal((await call(port, MAIN, '/__gate/app/3081', { cookie: main })).status, 404)
})

test('off unless the machine says it has applications', async (t) => {
  const { port, main } = await world(t, { KYBERNOS_GATE_APPS: '' })
  assert.equal((await call(port, APP, '/api')).status, 401)
  assert.notEqual((await call(port, MAIN, '/__gate/app/8085', { ...NAV, cookie: main })).status, 303)
})
