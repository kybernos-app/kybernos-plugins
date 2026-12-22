// Host half of kybernos-phone-usb: authenticated local routes for the Settings page and the
// composer pill. Every route is fenced to loopback/trusted Host and guarded by DSH's signed session.
import { existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { LIMITS, PhoneError, createAdb, resolveAdbBinary } from './adb.mjs'
import { isChatId } from './identity.mjs'
import { createRuntime } from './runtime.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'
import { DEFAULT_APPROVALS, createStore } from './store.mjs'

const MAX_BODY_BYTES = 16 * 1024

export const createHost = ({
  file = join(dshHome(), 'kybernos', 'phone-usb.json'),
  approval = () => null,
  execFileImpl,
  adb: injectedAdb,
} = {}) => {
  const store = createStore(file)
  const adb = injectedAdb ?? createAdb({
    getBinary: () => resolveAdbBinary(store.get().adbPath),
    ...(execFileImpl ? { execFileImpl } : {}),
  })
  const runtime = createRuntime({ store, adb, approval })

  const status = async (body = {}) => {
    let sessionId = null
    if (Object.prototype.hasOwnProperty.call(body, 'sessionId')) {
      if (!isChatId(body.sessionId)) throw new PhoneError('no_session', 'This chat cannot be identified reliably.')
      sessionId = body.sessionId
    }
    const s = store.get()
    const ver = await adb.version()
    let devices = []
    if (ver.available) {
      try {
        const base = await adb.listDevices({ enrich: false })
        runtime.reconcileDevices(base)
        devices = await Promise.all(base.map(async (d) => {
          // Device discovery is enough before selection. Never query a phone on behalf of an idle chat.
          if (d.state !== 'device' || !sessionId || runtime.chosenSerial(sessionId) !== d.serial) {
            return { ...d, androidVersion: '', sdk: '', screen: null, battery: null }
          }
          try {
            const info = await adb.deviceDetails(d.serial)
            return {
              ...d,
              model: info.model || d.model || d.serial,
              androidVersion: info.androidVersion,
              sdk: info.sdk,
              screen: info.screen,
              battery: info.battery,
            }
          } catch {
            return { ...d, androidVersion: '', sdk: '', screen: null, battery: null }
          }
        }))
      } catch { devices = [] }
    }
    return {
      ok: true,
      adb: ver,
      // Re-read ownership after the last await. Other chats cannot list, identify or pick a reserved phone.
      devices: devices.filter((d) => !Object.entries(store.get().chosenByChat || {}).some(([id, serial]) => id !== sessionId && serial === d.serial)),
      chosen: sessionId === null ? null : runtime.chosenSerial(sessionId),
      config: { adbPath: s.adbPath, requireApproval: { ...s.requireApproval } },
      counters: { ...s.counters },
    }
  }

  const chatOf = (body) => {
    if (!isChatId(body && body.sessionId)) throw new PhoneError('no_session', 'This chat cannot be identified reliably.')
    return body.sessionId
  }

  const choose = async (body) => {
    const chatId = chatOf(body)
    const raw = body.serial
    if (raw === null || raw === undefined || raw === '') {
      const res = await runtime.choose(chatId, null)
      return { ok: true, chosen: res.chosen }
    }
    if (typeof raw !== 'string') throw new PhoneError('bad_serial')
    const res = await runtime.choose(chatId, raw)
    return { ok: true, chosen: res.chosen }
  }

  const config = async (body) => {
    const s = store.get()
    if (body.adbPath !== undefined) {
      if (typeof body.adbPath !== 'string' || body.adbPath.length > 300 || /[\u0000-\u001f\u007f]/.test(body.adbPath)) {
        throw new PhoneError('bad_request', 'Invalid ADB path.')
      }
      s.adbPath = body.adbPath.trim()
    }
    if (body.requireApproval !== undefined) {
      if (body.requireApproval === null || typeof body.requireApproval !== 'object' || Array.isArray(body.requireApproval)) {
        throw new PhoneError('bad_request', 'Invalid approval settings.')
      }
      for (const k of Object.keys(DEFAULT_APPROVALS)) {
        if (typeof body.requireApproval[k] === 'boolean') s.requireApproval[k] = body.requireApproval[k]
      }
    }
    store.save()
    const ver = await adb.version()
    return { ok: true, adb: ver, config: { adbPath: s.adbPath, requireApproval: { ...s.requireApproval } } }
  }

  const actionScope = async (body) => {
    const chatId = chatOf(body)
    const serial = await runtime.requireChosen(chatId)
    return { chatId, serial, lease: runtime.leaseOf(chatId, serial) }
  }

  const screenshot = async (body = {}) => {
    const { serial, lease } = await actionScope(body)
    const shot = await adb.screenshot(serial)
    await runtime.recheckLease(lease)
    runtime.bump('screenshots')
    return {
      ok: true,
      width: shot.width,
      height: shot.height,
      image: 'data:image/png;base64,' + shot.buffer.toString('base64'),
    }
  }

  const interact = async (body) => {
    const { serial } = await actionScope(body)
    const action = typeof body.action === 'string' ? body.action : ''
    if (action === 'tap') {
      const res = await adb.tap(serial, body.x, body.y)
      runtime.bump('actions')
      return { ok: true, action, ...res }
    }
    if (action === 'long_press') {
      const res = await adb.longPress(serial, body.x, body.y, body.durationMs)
      runtime.bump('actions')
      return { ok: true, action, ...res }
    }
    if (action === 'swipe') {
      const res = await adb.swipe(serial, body.x, body.y, body.x2, body.y2, body.durationMs)
      runtime.bump('actions')
      return { ok: true, action, ...res }
    }
    if (action === 'type') {
      const res = await adb.typeText(serial, body.text, { submit: body.submit === true })
      runtime.bump('actions')
      return { ok: true, action, ...res }
    }
    if (action === 'key') {
      const res = await adb.pressKey(serial, body.key)
      runtime.bump('actions')
      return { ok: true, action, ...res }
    }
    throw new PhoneError('bad_request', 'Unsupported interaction action.')
  }

  const installOrApp = async (body) => {
    const { serial } = await actionScope(body)
    const action = typeof body.action === 'string' ? body.action : 'install'
    if (action === 'install') {
      const raw = typeof body.apkPath === 'string' ? body.apkPath.trim() : ''
      if (raw === '' || raw.includes('\0') || !raw.toLowerCase().endsWith('.apk')) {
        throw new PhoneError('bad_apk', 'Provide a path to an .apk file.')
      }
      const abs = resolve(raw)
      if (!existsSync(abs)) throw new PhoneError('bad_apk', 'APK file not found.')
      const st = statSync(abs)
      if (!st.isFile() || st.size <= 0) throw new PhoneError('bad_apk', 'APK path is not a readable file.')
      if (st.size > LIMITS.apkMaxBytes) throw new PhoneError('apk_too_large', 'APK exceeds 512 MB.')
      const res = await adb.installApk(serial, abs, { replace: body.replace !== false, grantPermissions: body.grantPermissions !== false })
      runtime.bump('installs')
      return { ok: true, output: res.output }
    }
    if (action === 'launch') {
      const res = await adb.launchApp(serial, body.package, { activity: typeof body.activity === 'string' ? body.activity : '' })
      runtime.bump('actions')
      return { ok: true, output: res.output }
    }
    if (action === 'stop') {
      await adb.stopApp(serial, body.package)
      runtime.bump('actions')
      return { ok: true }
    }
    if (action === 'uninstall') {
      const res = await adb.uninstallApp(serial, body.package)
      return { ok: true, output: res.output }
    }
    throw new PhoneError('bad_request', 'Unsupported app action.')
  }

  const logs = async (body) => {
    const { serial } = await actionScope(body)
    const res = await adb.logs(serial, {
      packageName: typeof body.package === 'string' ? body.package : '',
      level: typeof body.level === 'string' ? body.level : 'W',
      lines: body.lines ?? 80,
      clear: body.clear === true,
    })
    return { ok: true, ...res }
  }

  const routes = [
    { path: '/kybernos-phone-usb/status', method: 'GET', run: status },
    { path: '/kybernos-phone-usb/choose', method: 'POST', run: choose },
    { path: '/kybernos-phone-usb/config', method: 'POST', run: config },
    { path: '/kybernos-phone-usb/screenshot', method: 'POST', run: screenshot },
    { path: '/kybernos-phone-usb/interact', method: 'POST', run: interact },
    { path: '/kybernos-phone-usb/install', method: 'POST', run: installOrApp },
    { path: '/kybernos-phone-usb/logs', method: 'POST', run: logs },
  ]
  return { store, adb, runtime, routes }
}

// Hosted instance: also accept authorities declared to DSH with --trusted-host.
const kbTrusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch (e) { return false } }
const kbHostOK = (req) => {
  try {
    const host = req.headers !== null && req.headers !== undefined && typeof req.headers.host === 'string' ? req.headers.host : null
    const sock = req.socket !== null && req.socket !== undefined ? req.socket : null
    if (host === null || sock === null || typeof sock.localPort !== 'number') return true
    const port = ':' + sock.localPort
    return ['127.0.0.1' + port, 'localhost' + port, '[::1]' + port].indexOf(host) >= 0 || kbTrusted(host)
  } catch { return false }
}

export const kbFenced = (service) => {
  if (service === null || service === undefined || typeof service.register !== 'function') return service
  const fence = (route) => (route !== null && typeof route === 'object' && typeof route.handler === 'function'
    ? Object.assign({}, route, {
      handler: (req, res, ...rest) => {
        if (kbHostOK(req) !== true) {
          try { res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' }); res.end('{"ok":false,"error":"origin refused"}') } catch { /* closed */ }
          return undefined
        }
        return route.handler(req, res, ...rest)
      },
    })
    : route)
  return new Proxy(service, {
    get: (target, key) => (key === 'register'
      ? (route) => target.register(fence(route))
      : (typeof target[key] === 'function' ? target[key].bind(target) : target[key])),
  })
}

const sendJson = (res, code, payload) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(payload))
}

const readBody = (req) => new Promise((resolveBody) => {
  const chunks = []
  let size = 0
  req.on('data', (c) => {
    size += c.length
    if (size > MAX_BODY_BYTES) { resolveBody(null); req.destroy?.() } else chunks.push(c)
  })
  req.on('end', () => {
    if (chunks.length === 0) { resolveBody({}); return }
    try {
      const b = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      resolveBody(b !== null && typeof b === 'object' && !Array.isArray(b) ? b : null)
    } catch { resolveBody(null) }
  })
  req.on('error', () => resolveBody(null))
})

// Every route requires the local Origin and DSH's signed session cookie; writes are refused over the remote phone tunnel.
export const handlerOf = (route) => async (req, res) => {
  if (req.method !== route.method) return sendJson(res, 405, { ok: false, error: route.method + ' expected' })
  const refused = writeGuard(req)
  if (refused !== null) return sendJson(res, refused.status, { ok: false, error: refused.error })
  try {
    let body = route.method === 'POST' ? await readBody(req) : {}
    if (body === null) return sendJson(res, 400, { ok: false, error: 'bad_request' })
    if (route.method === 'GET' && typeof req.url === 'string') {
      try {
        const query = new URL(req.url, 'http://localhost').searchParams
        if (query.has('sessionId')) body = { ...body, sessionId: query.get('sessionId') }
      } catch { return sendJson(res, 400, { ok: false, error: 'bad_request' }) }
    }
    return sendJson(res, 200, await route.run(body))
  } catch (e) {
    if (e instanceof PhoneError) return sendJson(res, 200, { ok: false, error: e.code, detail: e.detail })
    console.error('[kybernos-phone-usb] ' + route.path + ': ' + String((e && e.message) || e))
    return sendJson(res, 500, { ok: false, error: 'internal' })
  }
}
