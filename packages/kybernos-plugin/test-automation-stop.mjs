// « Stop this run » must stop a run the page shows as going, even when this host's load gauge has forgotten it.
//
// The Automations menu row turns, and the page offers « Stop », from the ENGINE's own list of sessions (the latest run of the automation is working). The host's `stop` action
// looked only in the load gauge (`createInflight`), which forgets a run by design (no sign of a start within two minutes, two hours, a restart of the host): the person then saw
// a spinner and a Stop button that answered « not running ». The action now falls back on the session the page reads (the latest of the automation's history), when the engine
// says a turn is going in it.
//
// The real index.js is booted with a fake context in a temporary DSH_HOME (the harness of test-automation-gate-routes.mjs), and its own `/kybernos/tasks` route is called.
//
//   node packages/kybernos-plugin/test-automation-stop.mjs   (exit 0 = all pass)
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const home = mkdtempSync(join(tmpdir(), 'kb-stop-'))
process.env.HOME = home
process.env.DSH_HOME = home
process.env.USERPROFILE = home
process.env.KYBERNOS_AUTOMATION_LOAD_GUARD = 'off'
mkdirSync(join(home, 'kybernos'), { recursive: true })
const { installSession, sessionCookie } = await import('./lib-session-test.mjs')
installSession(home)

// The scheduler's own timers (5 s, 30 s) never fire here.
const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (fn, ms, ...rest) => {
  if (ms === 5000 || ms === 30000) return { unref () {}, ref () {} }
  return realSetTimeout(fn, ms, ...rest)
}

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// ── the engine, as far as Stop sees it: which sessions have a turn going, and what was cancelled ──────────────────────────────────
const engine = { going: new Set(), cancelled: [] }
const SID_LATE = 'session-aaaaaaaa-0000-4000-8000-000000000001' // the latest run of « Forgotten », still going in the engine
const SID_OVER = 'session-aaaaaaaa-0000-4000-8000-000000000002' // the latest run of « Finished », over
const mod = await import(pathToFileURL(join(here, 'index.js')).href)
const routes = []
const services = {
  fs: {},
  webServer: { register: (route) => { routes.push(route); return () => {} } },
  workspaceRegistry: { list: () => [{ id: 'ws1' }], create: async () => ({ id: 'ws-auto' }) },
  permissionPresets: { names: ['workspace-write'], resolve: () => ({ sandbox: 'workspace-write', approval: 'ask' }), set: () => {} },
  sessions: { get: () => undefined },
  sessionController: {
    async create () { return { ok: true, value: { sessionId: 'session-aaaaaaaa-0000-4000-8000-0000000000ff' } } },
    async prompt () { return { ok: true } },
    async selectModel () { return { ok: true } },
    async state (a) { return { ok: true, value: { running: engine.going.has(a.sessionId), queue: [], pendingInput: [] } } },
    async wait () { return { ok: true, value: { reason: 'idle' } } },
    async cancel (a) { engine.cancelled.push(a.sessionId); engine.going.delete(a.sessionId); return { ok: true } },
    async updateQueue () { return { ok: true } },
  },
  tools: { register: () => {}, guard: () => () => {} },
}
const ctx = {
  get: (name) => services[name],
  inject: (list, fn) => { try { if (list[0] === 'tools') fn({ tools: services.tools }); else if (list[0] === 'systemPrompt') fn({ systemPrompt: { context: () => {} } }) } catch (e) { /* not that seam */ } },
  effect: (fn) => { try { return fn() } catch (e) { return undefined } },
  on: () => () => {},
  scope: {},
}
const realLog = console.log
const realErr = console.error
console.error = () => {}
console.log = () => {}
try { await Promise.race([Promise.resolve(mod.apply(ctx)), new Promise((r) => realSetTimeout(r, 5000))]) } finally { console.error = realErr; console.log = realLog }

const server = http.createServer((req, res) => {
  const route = routes.find((r) => r.path === new URL(req.url, 'http://x').pathname && typeof r.handler === 'function')
  if (route === undefined) { res.writeHead(404); res.end('{}'); return }
  Promise.resolve(route.handler(req, res)).catch(() => { try { res.writeHead(500); res.end('{}') } catch (e) { /* closed */ } })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const own = '127.0.0.1:' + server.address().port
const api = (body) => new Promise((resolve) => {
  const payload = JSON.stringify(body)
  const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/kybernos/tasks', method: 'POST', headers: { host: own, origin: 'http://' + own, cookie: sessionCookie(own), 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } }, (res) => {
    let text = ''
    res.setEncoding('utf8')
    res.on('data', (c) => { text += c })
    res.on('end', () => { let json = null; try { json = JSON.parse(text) } catch (e) { json = null } resolve({ status: res.statusCode, json }) })
  })
  req.on('error', () => resolve({ status: 0, json: null }))
  req.end(payload)
})

const when = new Date().toISOString()
const task = (id, name, sid, extra = {}) => Object.assign({ id, name, prompt: 'Say hello.', active: true, history: [{ at: when, sessionId: sid, status: 'fired' }], createdAt: when, updatedAt: when }, extra)
writeFileSync(join(home, 'kybernos', 'tasks.json'), JSON.stringify([
  task('st-forgotten', 'Forgotten', SID_LATE),
  task('st-finished', 'Finished', SID_OVER),
  task('st-never', 'Never ran', null, { history: [] }),
], null, 2))

try {
  // The run the page shows as going: this host's gauge never saw it (started before a restart, or forgotten after two hours), the engine has a turn going in it.
  engine.going.add(SID_LATE)
  const stopped = await api({ action: 'stop', id: 'st-forgotten' })
  assert.equal(stopped.status, 200)
  assert.deepEqual(stopped.json, { ok: true, stopped: 1 }, 'Stop works on a run the page shows, whatever the host\'s gauge remembers')
  assert.deepEqual(engine.cancelled, [SID_LATE], 'and it is the engine\'s turn that was cancelled')
  ok('a run the engine says is going, that the host\'s gauge forgot, is stopped')

  // Nothing going in the latest session: there is nothing to stop, and nothing is cancelled.
  const over = await api({ action: 'stop', id: 'st-finished' })
  assert.deepEqual(over.json, { ok: false, error: 'not running' })
  const never = await api({ action: 'stop', id: 'st-never' })
  assert.deepEqual(never.json, { ok: false, error: 'not running' })
  assert.deepEqual(engine.cancelled, [SID_LATE], 'no turn that is not going is cancelled')
  ok('a latest run that is over, or an automation that never ran: « not running », nothing cancelled')

  const unknown = await api({ action: 'stop', id: 'st-nope' })
  assert.deepEqual(unknown.json, { ok: false, error: 'not running' })
  ok('an unknown automation: « not running »')
  console.log('\n' + pass + ' passed')
} catch (e) {
  console.error('  ✗ ' + (e && e.stack ? e.stack : e))
  process.exitCode = 1
} finally {
  server.close()
  process.exit(process.exitCode === undefined ? 0 : process.exitCode)
}
