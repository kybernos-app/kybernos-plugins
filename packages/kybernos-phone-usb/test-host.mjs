// Host tests for kybernos-phone-usb: plugin mounting safety, route origin/cookie/tunnel guards,
// and end-to-end HTTP control routes against a fake ADB runner.
//   node packages/kybernos-phone-usb/test-host.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHost, handlerOf, kbFenced } from './host.mjs'
import { SESSION_SECRET, sessionCookie } from './lib-session-test.mjs'
import { sessionSource } from './session-guard.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}

const FAKE_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from([0x00, 0x00, 0x00, 0x0d]),
  Buffer.from('IHDR', 'ascii'),
  Buffer.from([0x00, 0x00, 0x04, 0x38]),
  Buffer.from([0x00, 0x00, 0x09, 0x60]),
  Buffer.from([0x08, 0x06, 0x00, 0x00, 0x00]),
])

const home = mkdtempSync(join(tmpdir(), 'kb-phone-host-'))
process.env.DSH_HOME = home
const { apply } = await import('./index.js')

console.log('mounting')
const mounted = { routes: new Map(), tools: new Map(), prompts: [] }
const services = {
  webServer: { register: (r) => { mounted.routes.set(r.path, r); return () => {} } },
  tools: { register: (t) => { if (mounted.tools.has(t.name)) throw new Error('duplicate'); mounted.tools.set(t.name, t); return () => mounted.tools.delete(t.name) } },
  systemPrompt: { context: (c) => { mounted.prompts.push(c); return () => {} } },
  workingDirectory: { ensure: async () => home },
}
const ends = []
const ctxOf = (have) => ({
  get: (n) => have[n],
  inject: (names, fn) => { if (names.every((n) => have[n] !== undefined)) fn(have) },
  effect: (fn) => { const end = fn(); if (typeof end === 'function') ends.push(end) },
})

let threw = null
for (const broken of [{}, { webServer: {} }, { tools: {} }, { systemPrompt: {} }]) {
  try { apply(ctxOf(broken)) } catch (e) { threw = String(e) }
}
check('missing or broken services never stop DSH from starting', threw === null, threw)

apply(ctxOf(services))
check('mounts 7 routes, 7 tools, and 1 prompt section', mounted.routes.size === 7 && mounted.tools.size === 7 && mounted.prompts.length === 1, {
  routes: [...mounted.routes.keys()],
  tools: [...mounted.tools.keys()],
})
check('prompt is silent and tools are inert when no phone is selected', mounted.prompts[0].text() === '' && (await mounted.tools.get('android_status').execute({}, { agent: { id: 'a' } })).ok === false)

console.log('route guards and fake ADB HTTP API')
const fakeExec = async (_bin, args) => {
  const joined = args.join(' ')
  if (args[0] === 'version') return { stdout: 'Android Debug Bridge version 1.0.41\n', stderr: '' }
  if (args[0] === 'devices') return { stdout: 'List of devices attached\nUSB123 device model:Pixel_9 transport_id:1\n', stderr: '' }
  if (joined.includes('getprop ro.product.manufacturer')) return { stdout: 'Google\n', stderr: '' }
  if (joined.includes('getprop ro.product.model')) return { stdout: 'Pixel 9\n', stderr: '' }
  if (joined.includes('getprop ro.build.version.release')) return { stdout: '15\n', stderr: '' }
  if (joined.includes('getprop ro.build.version.sdk')) return { stdout: '35\n', stderr: '' }
  if (joined.includes('wm size')) return { stdout: 'Physical size: 1080x2400\n', stderr: '' }
  if (joined.includes('dumpsys battery')) return { stdout: '  level: 90\n', stderr: '' }
  if (joined.includes('screencap -p')) return { stdout: FAKE_PNG, stderr: '' }
  if (args[2] === 'install') return { stdout: 'Success\n', stderr: '' }
  if (args[2] === 'logcat') return { stdout: 'W/TestTag( 100): warning line\n', stderr: '' }
  return { stdout: 'ok\n', stderr: '' }
}

const host = createHost({ file: join(home, 'phone-usb.json'), execFileImpl: fakeExec })
const routeMap = new Map()
const fenced = kbFenced({ register: (r) => { routeMap.set(r.path, r); return () => {} } })
for (const r of host.routes) fenced.register({ kind: 'exact', path: r.path, handler: handlerOf(r) })

sessionSource.secret = () => SESSION_SECRET
const srv = createServer((req, res) => {
  const r = routeMap.get(new URL(req.url, 'http://x').pathname)
  if (r === undefined) { res.writeHead(404); res.end('{}') } else r.handler(req, res)
})
await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
const at = '127.0.0.1:' + srv.address().port
const cookie = sessionCookie(at)

const ask = async (name, body, headers = {}) => {
  const h = { origin: 'http://' + at, cookie, 'content-type': 'application/json', ...headers }
  for (const k of Object.keys(h)) if (h[k] === null) delete h[k]
  const r = await fetch('http://' + at + '/kybernos-phone-usb/' + name, {
    method: body === undefined ? 'GET' : 'POST',
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  return { status: r.status, ...(await r.json()) }
}

const writes = ['choose', 'config', 'screenshot', 'interact', 'install', 'logs']
const each = async (headers) => (await Promise.all(writes.map((w) => ask(w, {}, headers)))).map((r) => r.status)

check('foreign Origin is refused on every write (403)', (await each({ origin: 'https://evil.example' })).every((x) => x === 403))
check('missing Origin is refused on every write (403)', (await each({ origin: null })).every((x) => x === 403))
check('missing session cookie is refused on writes and status read (401)', (await each({ cookie: null })).every((x) => x === 401) && (await ask('status', undefined, { cookie: null })).status === 401)
check('phone tunnel may read status but cannot write (403)', (await each({ 'x-kybernos-tunnel': '1' })).every((x) => x === 403) && (await ask('status', undefined, { 'x-kybernos-tunnel': '1' })).ok === true)

const st0 = await ask('status')
check('GET /status lists detected USB devices and ADB availability', st0.ok === true && st0.adb.available === true && st0.devices.length === 1 && st0.devices[0].serial === 'USB123' && st0.chosen === null, st0)

const ch = await ask('choose', { serial: 'USB123' })
check('POST /choose selects a connected device', ch.ok === true && ch.chosen === 'USB123', ch)

const shot = await ask('screenshot', {})
check('POST /screenshot returns base64 PNG data URL and dimensions', shot.ok === true && shot.width === 1080 && shot.height === 2400 && shot.image.startsWith('data:image/png;base64,'), { ok: shot.ok, width: shot.width, height: shot.height })

const tap = await ask('interact', { action: 'tap', x: 100, y: 200 })
check('POST /interact dispatches tap', tap.ok === true && tap.x === 100 && tap.y === 200, tap)

const apkFile = join(home, 'demo.apk')
writeFileSync(apkFile, Buffer.from('PK\x03\x04apk'))
const inst = await ask('install', { action: 'install', apkPath: apkFile })
check('POST /install installs an APK on the chosen device', inst.ok === true && /Success/.test(inst.output), inst)

const logRes = await ask('logs', { level: 'W', lines: 50 })
check('POST /logs returns logcat output', logRes.ok === true && /warning line/.test(logRes.text), logRes)

const cfg = await ask('config', { requireApproval: { input: true } })
check('POST /config updates approval toggles', cfg.ok === true && cfg.config.requireApproval.input === true && cfg.config.requireApproval.install === true, cfg)

const off = await ask('choose', { serial: null })
check('POST /choose with null disconnects the phone', off.ok === true && off.chosen === null, off)

srv.close()
srv.closeAllConnections()
for (const end of ends) end()
rmSync(home, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
