// A run session is a run for ONE turn (bug hunt 2026-12-09, automations-01). A `sessionMode: 'home'` automation runs in the person's own
// chat; once that run's turn has gone (running, then idle), the chat must stop answering « automation run » to the
// Symbol.for('kybernos.automationRuns').local seam, or kybernos-cloud skips its anti-injection and connector questions in the person's chat.
//
// Runs the real index.js with a fake context in a temporary DSH_HOME (the harness of test-automation-stop.mjs).
import http from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const plugin = here
const home = mkdtempSync(join(tmpdir(), 'kb-runflag-'))
process.env.HOME = home
process.env.DSH_HOME = home
process.env.USERPROFILE = home
process.env.KYBERNOS_AUTOMATION_LOAD_GUARD = 'off'
mkdirSync(join(home, 'kybernos'), { recursive: true })
const { installSession, sessionCookie } = await import(pathToFileURL(join(plugin, 'lib-session-test.mjs')).href)
installSession(home)

// The scheduler's own timers (5 s, 30 s) must never fire here; the fire path's fixed 750 ms wait is shrunk.
const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = (fn, ms, ...rest) => {
  if (ms === 5000 || ms === 30000) return { unref () {}, ref () {} }
  if (ms === 750) return realSetTimeout(fn, 1, ...rest)
  return realSetTimeout(fn, ms, ...rest)
}

const CHAT = 'session-11111111-2222-4333-8444-555555555555' // the person's own chat (the chat the automation was made in)
const liveChat = { id: CHAT, header: {} }
const handlers = {}
const routes = []
const services = {
  fs: {},
  webServer: { register: (route) => { routes.push(route); return () => {} } },
  workspaceRegistry: { list: () => [{ id: 'ws1' }], create: async () => ({ id: 'ws-auto' }) },
  permissionPresets: { names: ['workspace-write'], resolve: () => ({ sandbox: 'workspace-write', approval: 'ask' }), set: () => {} },
  sessions: { get: (id) => (id === CHAT ? liveChat : undefined) },
  sessionController: {
    async create () { return { ok: true, value: { sessionId: 'session-new' } } },
    async prompt () { return { ok: true } },
    async selectModel () { return { ok: true } },
    async state () { return { ok: true, value: { running: false, queue: [], pendingInput: [] } } },
    async wait () { return { ok: true, value: { reason: 'idle' } } },
    async cancel () { return { ok: true } },
    async updateQueue () { return { ok: true } },
  },
  tools: { register: () => {}, guard: () => () => {} },
}
const ctx = {
  get: (name) => services[name],
  inject: (list, fn) => { try { if (list[0] === 'systemPrompt') fn({ systemPrompt: { context: () => {} } }) } catch (e) { /* not that seam */ } },
  effect: (fn) => { try { return fn() } catch (e) { return undefined } },
  on: (name, fn) => { (handlers[name] = handlers[name] || []).push(fn); return () => { const i = (handlers[name] || []).indexOf(fn); if (i >= 0) handlers[name].splice(i, 1) } },
  scope: {},
}
const mod = await import(pathToFileURL(join(plugin, 'index.js')).href)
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

const now = new Date().toISOString()
const task = {
  id: 'st-home',
  name: 'Morning digest',
  prompt: 'Say hello.',
  active: true,
  approvals: 'ask',
  sessionMode: 'home', // « the runs happen in ONE session, the chat it was made in »
  homeSessionId: CHAT,
  schedule: { mode: 'cron', cron: '0 8 * * *', tz: 'Europe/Paris' },
  nextRun: new Date(Date.now() + 3600000).toISOString(),
  history: [],
  createdAt: now,
  updatedAt: now,
}
writeFileSync(join(home, 'kybernos', 'tasks.json'), JSON.stringify([task], null, 2))

let failed = 0
const check = (label, ok) => { console.log((ok ? '  ✓ ' : '  ✗ ') + label); if (!ok) failed += 1 }
try {
  const ran = await api({ action: 'run-now', id: 'st-home' })
  check('run-now fires the home automation in the person\'s chat', ran.json !== null && ran.json.ok === true && ran.json.sessionId === CHAT)
  const seam = globalThis[Symbol.for('kybernos.automationRuns')]
  check('the automationRuns seam is published', seam !== null && typeof seam === 'object' && typeof seam.local === 'function')
  const local = () => seam.local({ session: { id: CHAT } })
  check('before its turn starts, the chat is the run', local() === true)
  const status = async (s) => { for (const fn of handlers['agent/status'] || []) await fn({ agent: { session: { id: CHAT } }, status: s }) }
  await status('idle')
  check('an idle report before the turn was seen running does not end the run', local() === true)
  await status('running')
  check('while the run\'s turn goes, the chat is the run', local() === true)
  await status('idle')
  check('once the run\'s turn is over, the person\'s chat is theirs again (no dispose needed)', local() === false)
  await status('running')
  check('the person\'s next turn in that chat is not a run', local() === false)
  await status('idle')
  const again = await api({ action: 'run-now', id: 'st-home' })
  check('a second run in the same chat is a run again', again.json !== null && again.json.ok === true && local() === true)
  for (const fn of handlers['agent/disposed'] || []) await fn({ agent: { session: { id: CHAT } } })
  check('a disposed session is forgotten', local() === false)
} catch (e) {
  console.error('  ✗ ' + (e && e.stack ? e.stack : e))
  failed += 1
} finally {
  server.close()
  console.log(failed === 0 ? 'test-automation-run-flag: OK' : 'test-automation-run-flag: ' + failed + ' failure(s)')
  process.exit(failed === 0 ? 0 : 1)
}
