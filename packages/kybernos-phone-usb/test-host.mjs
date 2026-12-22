// Host tests for kybernos-phone-usb: plugin mounting safety, route origin/cookie/tunnel guards,
// per-chat selection and identity checks, revocation, transport_id, enriched reads, workspace seam,
// and end-to-end HTTP control routes against a fake ADB runner.
//   node packages/kybernos-phone-usb/test-host.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
const { apply, createWorkspacePhoneSeam } = await import('./index.js')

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
check('prompt is silent and tools are inert when no phone is selected',
  mounted.prompts[0].text({ agent: { session: { id: 'chat-a' } } }) === '' &&
  (await mounted.tools.get('android_status').execute({}, { agent: { session: { id: 'chat-a' } } })).ok === false)

console.log('route guards and fake ADB HTTP API')
const fakeDevices = [
  { serial: 'USB123', state: 'device', model: 'Pixel_9', transportId: '1' },
  { serial: 'USB456', state: 'device', model: 'Pixel_8', transportId: '2' },
]
const fakeCalls = []
const fakeExec = async (_bin, args) => {
  fakeCalls.push(args)
  const joined = args.join(' ')
  if (args[0] === 'version') return { stdout: 'Android Debug Bridge version 1.0.41\n', stderr: '' }
  if (args[0] === 'devices') {
    const lines = ['List of devices attached', ...fakeDevices.map((d) => `${d.serial} ${d.state}${d.model ? ' model:' + d.model : ''}${d.transportId ? ' transport_id:' + d.transportId : ''}`)]
    return { stdout: lines.join('\n') + '\n', stderr: '' }
  }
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
check('GET /status lists detected USB devices and ADB availability', st0.ok === true && st0.adb.available === true && st0.devices.length === 2 && st0.devices[0].serial === 'USB123' && st0.chosen === null, st0)

const noIdChoose = await ask('choose', { serial: 'USB123' })
check('POST /choose without a chat identity is refused', noIdChoose.ok === false && noIdChoose.error === 'no_session', noIdChoose)
const badIdChoose = await ask('choose', { serial: 'USB123', sessionId: '../chat' })
check('POST /choose with an unsafe chat identity is refused', badIdChoose.ok === false && badIdChoose.error === 'no_session', badIdChoose)

const subChoose = await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
check('POST /choose selects a connected device for that chat only', subChoose.ok === true && subChoose.chosen === 'USB123', subChoose)

const shellCallsOn = (serial) => fakeCalls.filter((a) => a[0] === '-s' && a[1] === serial).length
const beforeBStatus = shellCallsOn('USB123')
const statusB = await ask('status?sessionId=chat-b')
const afterBStatus = shellCallsOn('USB123')
check('reserved devices have no selectable row or serial in another chat',
  statusB.devices.length === 1 && statusB.devices[0].serial === 'USB456' && !JSON.stringify(statusB).includes('USB123'))
check('another chat sees no chosen phone and causes no enriched ADB read on the reserved phone',
  statusB.ok === true && statusB.chosen === null && afterBStatus === beforeBStatus, { statusB, added: afterBStatus - beforeBStatus })

const reserved = await ask('choose', { serial: 'USB123', sessionId: 'chat-b' })
check('another chat cannot force-take the reserved phone', reserved.ok === false && reserved.error === 'device_reserved' && (await ask('status?sessionId=chat-a')).chosen === 'USB123' && (await ask('status?sessionId=chat-b')).chosen === null, reserved)

const chB = await ask('choose', { serial: 'USB456', sessionId: 'chat-b' })
check('a second chat can explicitly select another free phone', chB.ok === true && chB.chosen === 'USB456', chB)

const beforeAnon = shellCallsOn('USB123') + shellCallsOn('USB456')
const stAnon = await ask('status')
const afterAnon = shellCallsOn('USB123') + shellCallsOn('USB456')
check('anonymous status omits reserved devices without any enriched ADB read', stAnon.ok === true && stAnon.devices.length === 0 && stAnon.chosen === null && afterAnon === beforeAnon, { stAnon, added: afterAnon - beforeAnon })

const noIdShot = await ask('screenshot', {})
check('POST /screenshot without a chat identity is refused', noIdShot.ok === false && noIdShot.error === 'no_session', noIdShot)
const beforeWrongShot = shellCallsOn('USB123')
const wrongShot = await ask('screenshot', { sessionId: 'chat-c' })
check('POST /screenshot for an unselected chat is refused before touching the phone', wrongShot.ok === false && wrongShot.error === 'no_device_chosen' && shellCallsOn('USB123') === beforeWrongShot, wrongShot)

const shot = await ask('screenshot', { sessionId: 'chat-a' })
check('POST /screenshot returns base64 PNG data URL, dimensions and no serial', shot.ok === true && shot.width === 1080 && shot.height === 2400 && shot.image.startsWith('data:image/png;base64,') && shot.serial === undefined && !JSON.stringify(shot).includes('USB123'), { ok: shot.ok, width: shot.width, height: shot.height })

const tap = await ask('interact', { action: 'tap', x: 100, y: 200, sessionId: 'chat-a' })
check('POST /interact dispatches tap only for the selecting chat', tap.ok === true && tap.x === 100 && tap.y === 200 && (await ask('interact', { action: 'tap', x: 1, y: 2, sessionId: 'chat-c' })).ok === false, tap)

const apkFile = join(home, 'demo.apk')
writeFileSync(apkFile, Buffer.from('PK\x03\x04apk'))
const inst = await ask('install', { action: 'install', apkPath: apkFile, sessionId: 'chat-a' })
const instNoId = await ask('install', { action: 'install', apkPath: apkFile })
check('POST /install installs an APK only for the selecting chat', inst.ok === true && /Success/.test(inst.output) && instNoId.ok === false && instNoId.error === 'no_session', { inst, instNoId })

const logRes = await ask('logs', { level: 'W', lines: 50, sessionId: 'chat-a' })
const logWrong = await ask('logs', { level: 'W', lines: 50, sessionId: 'chat-c' })
check('POST /logs returns logcat only for the selecting chat', logRes.ok === true && /warning line/.test(logRes.text) && logWrong.ok === false, { logRes, logWrong })

const cfg = await ask('config', { requireApproval: { input: true } })
check('POST /config updates approval toggles', cfg.ok === true && cfg.config.requireApproval.input === true && cfg.config.requireApproval.install === true, cfg)

const off = await ask('choose', { serial: null, sessionId: 'chat-a' })
check('POST /choose with null disconnects only the requesting chat', off.ok === true && off.chosen === null && (await ask('status?sessionId=chat-a')).chosen === null && (await ask('status?sessionId=chat-b')).chosen === 'USB456', off)

console.log('revocation, transport_id and workspacePhone seam')
await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
fakeDevices[0].state = 'offline'
const statusOffline = await ask('status?sessionId=chat-a')
fakeDevices[0].state = 'device'
const afterOffline = await ask('status?sessionId=chat-a')
check('offline revokes the selection and coming back online does not inherit it', statusOffline.chosen === null && afterOffline.chosen === null, { statusOffline, afterOffline })

await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
fakeDevices[0].state = 'unauthorized'
const statusUnauthorized = await ask('status?sessionId=chat-a')
fakeDevices[0].state = 'device'
const afterUnauthorized = await ask('status?sessionId=chat-a')
check('unauthorized revokes the selection and re-authorizing does not inherit it', statusUnauthorized.chosen === null && afterUnauthorized.chosen === null, { statusUnauthorized, afterUnauthorized })

await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
fakeDevices[0].transportId = '7'
const statusTransport = await ask('status?sessionId=chat-a')
fakeDevices[0].transportId = '1'
const afterTransport = await ask('status?sessionId=chat-a')
check('a changed ADB transport_id revokes the selection', statusTransport.chosen === null && afterTransport.chosen === null, { statusTransport, afterTransport })

await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
fakeDevices.splice(0, 1)
const statusUnplug = await ask('status?sessionId=chat-a')
fakeDevices.unshift({ serial: 'USB123', state: 'device', model: 'Pixel_9', transportId: '1' })
const afterUnplug = await ask('status?sessionId=chat-a')
check('unplugging revokes and replugging does not restore the selection', statusUnplug.chosen === null && afterUnplug.chosen === null, { statusUnplug, afterUnplug })

await ask('choose', { serial: 'USB123', sessionId: 'chat-a' })
const seam = createWorkspacePhoneSeam(host.runtime)
const aborted = new AbortController()
let seamNoId = 'allowed'
let seamWrong = 'allowed'
try { await seam.screenshot('USB123', aborted.signal) } catch { seamNoId = 'refused' }
try { await seam.screenshot('USB123', aborted.signal, 'chat-b') } catch { seamWrong = 'refused' }
const seamOwn = await seam.screenshot('USB123', aborted.signal, 'chat-a')
check('workspacePhone seam requires the selecting chat and refuses another chat',
  seam.selected('chat-a') === 'USB123' && seam.selected('chat-b') === 'USB456' && seam.selected('chat-c') === null && seam.selected() === null &&
  seamNoId === 'refused' && seamWrong === 'refused' && Buffer.isBuffer(seamOwn) && seamOwn.length === FAKE_PNG.length, { seamNoId, seamWrong, own: seamOwn?.length })

const hostFile = JSON.parse(readFileSync(join(home, 'phone-usb.json'), 'utf8'))
check('the host state file never stores a selection authorization', hostFile.chosen === undefined && hostFile.chosenByChat === undefined && !JSON.stringify(hostFile).includes('USB123'), hostFile)
const restarted = createHost({ file: join(home, 'phone-usb.json'), execFileImpl: fakeExec })
const restartedStatus = await restarted.routes.find((r) => r.path.endsWith('/status')).run({ sessionId: 'chat-a' })
check('a restart does not inherit any selected chat phone', restartedStatus.ok === true && restartedStatus.chosen === null, restartedStatus)

srv.close()
srv.closeAllConnections()
for (const end of ends) end()
rmSync(home, { recursive: true, force: true })
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
