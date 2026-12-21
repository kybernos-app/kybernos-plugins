// ADB driver for kybernos-phone-usb: spawns `adb` directly via execFile (never a host shell),
// parses connected devices, installs/uninstalls APKs, captures screenshots, dumps & parses the
// Android UI accessibility tree, dispatches touch/text/key events, and reads logcat.
import { execFile as nodeExecFile } from 'node:child_process'
import { accessSync, constants, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const LIMITS = Object.freeze({
  apkMaxBytes: 512 * 1024 * 1024,
  screenshotTimeoutMs: 25_000,
  uiDumpTimeoutMs: 25_000,
  installTimeoutMs: 180_000,
  commandTimeoutMs: 30_000,
  maxUiElements: 120,
  maxLogLines: 400,
  maxShellOutput: 32_000,
  maxTextLength: 500,
})

export class PhoneError extends Error {
  constructor (code, detail = '') {
    super(detail !== '' ? code + ': ' + detail : code)
    this.name = 'PhoneError'
    this.code = code
    this.detail = detail
  }
}

export const KEY_MAP = Object.freeze({
  home: 'KEYCODE_HOME',
  back: 'KEYCODE_BACK',
  recents: 'KEYCODE_APP_SWITCH',
  app_switch: 'KEYCODE_APP_SWITCH',
  enter: 'KEYCODE_ENTER',
  delete: 'KEYCODE_DEL',
  backspace: 'KEYCODE_DEL',
  forward_delete: 'KEYCODE_FORWARD_DEL',
  tab: 'KEYCODE_TAB',
  escape: 'KEYCODE_ESCAPE',
  power: 'KEYCODE_POWER',
  wake: 'KEYCODE_WAKEUP',
  sleep: 'KEYCODE_SLEEP',
  volume_up: 'KEYCODE_VOLUME_UP',
  volume_down: 'KEYCODE_VOLUME_DOWN',
  menu: 'KEYCODE_MENU',
  search: 'KEYCODE_SEARCH',
  space: 'KEYCODE_SPACE',
  dpad_up: 'KEYCODE_DPAD_UP',
  dpad_down: 'KEYCODE_DPAD_DOWN',
  dpad_left: 'KEYCODE_DPAD_LEFT',
  dpad_right: 'KEYCODE_DPAD_RIGHT',
  dpad_center: 'KEYCODE_DPAD_CENTER',
})

export const validateSerial = (serial) => {
  const s = typeof serial === 'string' ? serial.trim() : ''
  if (s === '' || !/^[A-Za-z0-9._:@-]{1,128}$/.test(s)) throw new PhoneError('bad_serial', 'Invalid device serial.')
  return s
}

export const validatePackage = (pkg) => {
  const p = typeof pkg === 'string' ? pkg.trim() : ''
  if (p === '' || p.length > 180 || !/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/.test(p)) {
    throw new PhoneError('bad_package', 'Invalid Android package name (expected e.g. com.example.app).')
  }
  return p
}

export const validateActivity = (activity) => {
  const a = typeof activity === 'string' ? activity.trim() : ''
  if (a === '' || a.length > 200 || !/^[A-Za-z0-9_.$]{1,200}$/.test(a)) {
    throw new PhoneError('bad_activity', 'Invalid Android activity name.')
  }
  return a
}

export const validateKey = (raw) => {
  const k = typeof raw === 'string' ? raw.trim() : ''
  const lower = k.toLowerCase()
  if (Object.hasOwn(KEY_MAP, lower)) return KEY_MAP[lower]
  if (/^KEYCODE_[A-Z0-9_]{1,32}$/.test(k)) return k
  throw new PhoneError('bad_key', 'Unsupported Android key: ' + k.slice(0, 40))
}

export const validateCoord = (value, label) => {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 0 || n > 10_000) throw new PhoneError('bad_coords', 'Invalid ' + label + ' coordinate.')
  return n
}

export const validateUrl = (raw) => {
  const u = typeof raw === 'string' ? raw.trim() : ''
  if (u === '' || u.length > 2000 || /[\u0000-\u0020\u007f'"`$\\|&;<>()]/.test(u)) {
    throw new PhoneError('bad_url', 'Invalid URL or deep link.')
  }
  if (!/^[a-z][a-z0-9+.-]{1,24}:\/\/\S+$/.test(u)) {
    throw new PhoneError('bad_url', 'URL must include a scheme (for example https:// or myapp://).')
  }
  return u
}

/** Escapes text for `adb shell input text` (Android's /system/bin/sh parses the argument). */
export const escapeAdbInputText = (raw) => {
  const text = typeof raw === 'string' ? raw : ''
  if (text.length === 0 || text.length > LIMITS.maxTextLength) {
    throw new PhoneError('bad_request', 'Text must be between 1 and ' + LIMITS.maxTextLength + ' characters.')
  }
  if (/[\u0000-\u001f\u007f]/.test(text)) {
    throw new PhoneError('bad_request', 'Text cannot contain control characters or newlines; use key "enter" to submit.')
  }
  let out = ''
  for (const ch of text) {
    if (ch === ' ') out += '%s'
    else if (/[\\'"`$&|;<>()!*?~#[\]{}%]/.test(ch)) out += '\\' + ch
    else out += ch
  }
  return out
}

const isExecutable = (file) => {
  try {
    accessSync(file, constants.X_OK)
    return true
  } catch { return false }
}

/** Finds the `adb` binary: explicit override, environment, common SDK/Homebrew paths, else PATH. */
export const resolveAdbBinary = (customPath = '', env = process.env, home = homedir()) => {
  const custom = typeof customPath === 'string' ? customPath.trim() : ''
  if (custom !== '') return custom
  const ext = process.platform === 'win32' ? '.exe' : ''
  const candidates = [
    env.ADB_PATH,
    env.ANDROID_HOME ? join(env.ANDROID_HOME, 'platform-tools', 'adb' + ext) : '',
    env.ANDROID_SDK_ROOT ? join(env.ANDROID_SDK_ROOT, 'platform-tools', 'adb' + ext) : '',
    '/opt/homebrew/bin/adb',
    '/usr/local/bin/adb',
    '/usr/bin/adb',
    join(home, 'Library', 'Android', 'sdk', 'platform-tools', 'adb' + ext),
    join(home, 'Android', 'Sdk', 'platform-tools', 'adb' + ext),
  ].filter((p) => typeof p === 'string' && p.trim() !== '')
  for (const p of candidates) {
    if (existsSync(p) && isExecutable(p)) return p
  }
  return 'adb'
}

/** Parses `adb devices -l` output into structured device records. */
export const parseDevicesList = (stdout) => {
  const out = []
  for (const rawLine of String(stdout ?? '').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('List of devices') || line.startsWith('*')) continue
    const parts = line.split(/\s+/)
    if (parts.length < 2) continue
    const [serial, state, ...rest] = parts
    const meta = {}
    for (const token of rest) {
      const idx = token.indexOf(':')
      if (idx > 0) meta[token.slice(0, idx)] = token.slice(idx + 1)
    }
    const model = (meta.model || meta.device || '').replace(/_/g, ' ').trim()
    out.push({
      serial,
      state,
      model,
      product: meta.product || '',
      device: meta.device || '',
      transportId: meta.transport_id || '',
      usb: meta.usb || '',
      connection: /^(\d{1,3}\.){3}\d{1,3}:\d+$/.test(serial) || serial.startsWith('emulator-') ? (serial.startsWith('emulator-') ? 'emulator' : 'tcp') : 'usb',
    })
  }
  return out
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Validates PNG magic header and reads pixel dimensions from IHDR (zero external dependencies). */
export const parsePngDimensions = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null
  if (!buf.subarray(0, 8).equals(PNG_SIG)) return null
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR') return null
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  if (width <= 0 || height <= 0 || width > 20_000 || height > 20_000) return null
  return { width, height }
}

const decodeXml = (s) => String(s ?? '')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const cp = parseInt(hex, 16)
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : ''
  })
  .replace(/&#([0-9]+);/g, (_, dec) => {
    const cp = parseInt(dec, 10)
    return Number.isFinite(cp) ? String.fromCodePoint(cp) : ''
  })
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')

const parseBounds = (raw) => {
  const m = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(String(raw ?? ''))
  if (m === null) return null
  const left = Number(m[1])
  const top = Number(m[2])
  const right = Number(m[3])
  const bottom = Number(m[4])
  if (right <= left || bottom <= top) return null
  return {
    left, top, right, bottom,
    width: right - left,
    height: bottom - top,
    cx: Math.round((left + right) / 2),
    cy: Math.round((top + bottom) / 2),
  }
}

/** Parses `uiautomator dump` XML into a compact numbered list of visible/interactive controls. */
export const parseUiXml = (xml, maxElements = LIMITS.maxUiElements) => {
  const elements = []
  const nodeRe = /<node\s+([^>]+?)\/?>/g
  const attrRe = /([a-zA-Z0-9_-]+)="([^"]*)"/g
  let m
  while ((m = nodeRe.exec(String(xml ?? ''))) !== null) {
    const attrs = {}
    let a
    attrRe.lastIndex = 0
    while ((a = attrRe.exec(m[1])) !== null) attrs[a[1]] = decodeXml(a[2])
    const bounds = parseBounds(attrs.bounds)
    if (bounds === null) continue
    const text = (attrs.text || '').trim()
    const desc = (attrs['content-desc'] || '').trim()
    const resourceId = (attrs['resource-id'] || '').trim()
    const shortResId = resourceId.includes(':id/') ? resourceId.slice(resourceId.indexOf(':id/') + 4) : resourceId
    const cls = (attrs.class || '').split('.').pop() || ''
    const clickable = attrs.clickable === 'true'
    const longClickable = attrs['long-clickable'] === 'true'
    const scrollable = attrs.scrollable === 'true'
    // Buttons and containers also receive focus. Older dumps omit editable.
    const editable = attrs.editable === undefined
      ? /(?:EditText|AutoCompleteTextView)$/.test(cls)
      : attrs.editable === 'true'
    const checkable = attrs.checkable === 'true'
    const checked = attrs.checked === 'true'
    const enabled = attrs.enabled !== 'false'
    const password = attrs.password === 'true'
    const useful = text !== '' || desc !== '' || clickable || longClickable || scrollable || editable || checkable
    if (!useful) continue
    elements.push({
      id: elements.length + 1,
      text: password && text !== '' ? '(password)' : text.slice(0, 120),
      desc: desc.slice(0, 120),
      resourceId: shortResId.slice(0, 80),
      className: cls.slice(0, 48),
      pkg: (attrs.package || '').slice(0, 80),
      bounds,
      cx: bounds.cx,
      cy: bounds.cy,
      clickable,
      longClickable,
      scrollable,
      editable,
      checkable,
      checked,
      enabled,
    })
    if (elements.length >= maxElements) break
  }
  return elements
}

const defaultExecFile = (file, args, opts) => new Promise((resolve, reject) => {
  nodeExecFile(file, args, opts, (err, stdout, stderr) => {
    if (err) {
      err.stdout = stdout
      err.stderr = stderr
      reject(err)
    } else {
      resolve({ stdout, stderr })
    }
  })
})

const strOut = (v) => (Buffer.isBuffer(v) ? v.toString('utf8') : String(v ?? ''))

/** Creates an ADB client with an injectable binary path resolver and execFile runner. */
export const createAdb = ({
  getBinary = () => resolveAdbBinary(),
  execFileImpl = defaultExecFile,
} = {}) => {
  const run = async (args, { timeout = LIMITS.commandTimeoutMs, encoding = 'utf8', maxBuffer = 24 * 1024 * 1024, signal } = {}) => {
    const bin = getBinary()
    try {
      return await execFileImpl(bin, args, { timeout, encoding, maxBuffer, signal, windowsHide: true })
    } catch (e) {
      if (signal?.aborted || e?.name === 'AbortError') throw new PhoneError('cancelled', 'Operation cancelled.')
      if (e?.code === 'ENOENT') throw new PhoneError('adb_not_found', 'adb was not found (' + bin + '). Install Android Platform Tools.')
      if (e?.killed && e?.signal === 'SIGTERM') throw new PhoneError('timeout', 'adb command timed out.')
      const stderr = strOut(e?.stderr).trim()
      const stdout = strOut(e?.stdout).trim()
      const msg = (stderr || stdout || String(e?.message || 'adb failed')).slice(0, 600)
      if (/device unauthorized/i.test(msg)) throw new PhoneError('device_unauthorized', 'Accept the USB debugging prompt on the phone screen.')
      if (/device offline/i.test(msg)) throw new PhoneError('device_offline', 'The phone is offline; reconnect the USB cable.')
      if (/device '.*' not found|no devices\/emulators found/i.test(msg)) throw new PhoneError('device_not_found', 'The selected Android device is no longer connected.')
      throw new PhoneError('adb_failed', msg)
    }
  }

  const runOn = (serial, args, opts) => run(['-s', validateSerial(serial), ...args], opts)

  const version = async (signal) => {
    try {
      const { stdout } = await run(['version'], { timeout: 5000, signal })
      const first = String(stdout).split(/\r?\n/).find((l) => l.trim() !== '') || ''
      return { available: true, binary: getBinary(), version: first.trim() }
    } catch (e) {
      if (e instanceof PhoneError && e.code === 'adb_not_found') {
        return { available: false, binary: getBinary(), version: '' }
      }
      return { available: false, binary: getBinary(), version: '', error: e.message }
    }
  }

  const deviceDetails = async (serial, signal) => {
    const safe = validateSerial(serial)
    const prop = async (name) => {
      try {
        const { stdout } = await runOn(safe, ['shell', 'getprop', name], { timeout: 5000, signal })
        return String(stdout).trim()
      } catch { return '' }
    }
    const [manufacturer, model, androidVersion, sdk, wmSize, batteryRaw] = await Promise.all([
      prop('ro.product.manufacturer'),
      prop('ro.product.model'),
      prop('ro.build.version.release'),
      prop('ro.build.version.sdk'),
      runOn(safe, ['shell', 'wm', 'size'], { timeout: 5000, signal }).then((r) => String(r.stdout)).catch(() => ''),
      runOn(safe, ['shell', 'dumpsys', 'battery'], { timeout: 5000, signal }).then((r) => String(r.stdout)).catch(() => ''),
    ])
    const sizeMatch = /(\d+)x(\d+)/.exec(wmSize)
    const levelMatch = /level:\s*(\d+)/i.exec(batteryRaw)
    const displayModel = [manufacturer, model].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    return {
      manufacturer,
      model: displayModel || model,
      androidVersion,
      sdk,
      screen: sizeMatch ? { width: Number(sizeMatch[1]), height: Number(sizeMatch[2]) } : null,
      battery: levelMatch ? Number(levelMatch[1]) : null,
    }
  }

  const listDevices = async ({ enrich = true, signal } = {}) => {
    const { stdout } = await run(['devices', '-l'], { timeout: 8000, signal })
    const devices = parseDevicesList(stdout)
    if (!enrich) return devices
    return Promise.all(devices.map(async (d) => {
      if (d.state !== 'device') return { ...d, androidVersion: '', sdk: '', screen: null, battery: null }
      const info = await deviceDetails(d.serial, signal)
      return {
        ...d,
        model: info.model || d.model || d.serial,
        androidVersion: info.androidVersion,
        sdk: info.sdk,
        screen: info.screen,
        battery: info.battery,
      }
    }))
  }

  const installApk = async (serial, apkPath, { replace = true, grantPermissions = true, downgrade = false, signal } = {}) => {
    const args = ['install']
    if (replace) args.push('-r')
    if (grantPermissions) args.push('-g')
    if (downgrade) args.push('-d')
    args.push(apkPath)
    const { stdout, stderr } = await runOn(serial, args, { timeout: LIMITS.installTimeoutMs, signal })
    const combined = [stdout, stderr].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n')
    if (!/\bSuccess\b/.test(combined)) {
      throw new PhoneError('install_failed', combined.slice(0, 500) || 'APK installation did not report Success.')
    }
    return { ok: true, output: combined }
  }

  const uninstallApp = async (serial, pkg, { keepData = false, signal } = {}) => {
    const safePkg = validatePackage(pkg)
    const args = ['uninstall']
    if (keepData) args.push('-k')
    args.push(safePkg)
    const { stdout, stderr } = await runOn(serial, args, { timeout: LIMITS.commandTimeoutMs, signal })
    const combined = [stdout, stderr].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n')
    if (!/\bSuccess\b/.test(combined)) {
      throw new PhoneError('uninstall_failed', combined.slice(0, 400) || 'Uninstall failed.')
    }
    return { ok: true, output: combined }
  }

  const clearAppData = async (serial, pkg, { signal } = {}) => {
    const safePkg = validatePackage(pkg)
    const { stdout } = await runOn(serial, ['shell', 'pm', 'clear', safePkg], { timeout: LIMITS.commandTimeoutMs, signal })
    const out = String(stdout).trim()
    if (!/\bSuccess\b/.test(out)) throw new PhoneError('adb_failed', out || 'pm clear failed.')
    return { ok: true, output: out }
  }

  const launchApp = async (serial, pkg, { activity = '', signal } = {}) => {
    const safePkg = validatePackage(pkg)
    if (typeof activity === 'string' && activity.trim() !== '') {
      const safeAct = validateActivity(activity)
      const { stdout } = await runOn(serial, ['shell', 'am', 'start', '-W', '-n', safePkg + '/' + safeAct], { timeout: LIMITS.commandTimeoutMs, signal })
      return { ok: true, output: String(stdout).trim() }
    }
    const { stdout } = await runOn(serial, ['shell', 'monkey', '-p', safePkg, '-c', 'android.intent.category.LAUNCHER', '1'], { timeout: LIMITS.commandTimeoutMs, signal })
    const out = String(stdout).trim()
    if (/No activities found to run/i.test(out)) {
      throw new PhoneError('adb_failed', 'No launcher activity found for ' + safePkg + '. Provide an explicit activity name.')
    }
    return { ok: true, output: out }
  }

  const stopApp = async (serial, pkg, { signal } = {}) => {
    const safePkg = validatePackage(pkg)
    await runOn(serial, ['shell', 'am', 'force-stop', safePkg], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true }
  }

  const openUrl = async (serial, url, { signal } = {}) => {
    const safeUrl = validateUrl(url)
    const { stdout } = await runOn(serial, ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', "'" + safeUrl + "'"], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, output: String(stdout).trim() }
  }

  const listPackages = async (serial, { thirdParty = true, filter = '', signal } = {}) => {
    const args = ['shell', 'pm', 'list', 'packages']
    if (thirdParty) args.push('-3')
    const { stdout } = await runOn(serial, args, { timeout: LIMITS.commandTimeoutMs, signal })
    const needle = typeof filter === 'string' ? filter.trim().toLowerCase() : ''
    const packages = String(stdout)
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^package:/, ''))
      .filter((p) => p !== '' && (needle === '' || p.toLowerCase().includes(needle)))
      .sort()
    return packages
  }

  const screenshot = async (serial, { signal } = {}) => {
    const { stdout } = await runOn(serial, ['exec-out', 'screencap', '-p'], {
      timeout: LIMITS.screenshotTimeoutMs,
      encoding: 'buffer',
      maxBuffer: 32 * 1024 * 1024,
      signal,
    })
    const buffer = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout)
    const dims = parsePngDimensions(buffer)
    if (dims === null) {
      throw new PhoneError('screenshot_failed', 'Device did not return a valid PNG screenshot (screen may be protected or locked).')
    }
    return { buffer, width: dims.width, height: dims.height }
  }

  const uiTree = async (serial, { signal } = {}) => {
    const tmpPath = '/sdcard/kybernos_ui_dump.xml'
    const dumped = await runOn(serial, ['shell', 'uiautomator', 'dump', tmpPath], { timeout: LIMITS.uiDumpTimeoutMs, signal })
    const msg = String(dumped.stdout ?? '') + ' ' + String(dumped.stderr ?? '')
    if (/ERROR/i.test(msg) && !/UI hierchary dumped|UI hierarchy dumped/i.test(msg)) {
      throw new PhoneError('ui_dump_failed', msg.trim().slice(0, 300))
    }
    const { stdout } = await runOn(serial, ['exec-out', 'cat', tmpPath], { timeout: LIMITS.uiDumpTimeoutMs, maxBuffer: 12 * 1024 * 1024, signal })
    await runOn(serial, ['shell', 'rm', '-f', tmpPath], { timeout: 5000 }).catch(() => {})
    const xml = String(stdout ?? '')
    if (!xml.includes('<hierarchy') && !xml.includes('<node')) {
      throw new PhoneError('ui_dump_failed', 'Empty or invalid UI hierarchy XML.')
    }
    return { elements: parseUiXml(xml), rawLength: xml.length }
  }

  const tap = async (serial, x, y, { signal } = {}) => {
    const ix = validateCoord(x, 'x')
    const iy = validateCoord(y, 'y')
    await runOn(serial, ['shell', 'input', 'tap', String(ix), String(iy)], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, x: ix, y: iy }
  }

  const longPress = async (serial, x, y, durationMs = 700, { signal } = {}) => {
    const ix = validateCoord(x, 'x')
    const iy = validateCoord(y, 'y')
    const dur = Math.min(Math.max(Math.round(Number(durationMs) || 700), 200), 5000)
    await runOn(serial, ['shell', 'input', 'swipe', String(ix), String(iy), String(ix), String(iy), String(dur)], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, x: ix, y: iy, durationMs: dur }
  }

  const swipe = async (serial, x1, y1, x2, y2, durationMs = 300, { signal } = {}) => {
    const ax = validateCoord(x1, 'x1')
    const ay = validateCoord(y1, 'y1')
    const bx = validateCoord(x2, 'x2')
    const by = validateCoord(y2, 'y2')
    const dur = Math.min(Math.max(Math.round(Number(durationMs) || 300), 50), 5000)
    await runOn(serial, ['shell', 'input', 'swipe', String(ax), String(ay), String(bx), String(by), String(dur)], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, x1: ax, y1: ay, x2: bx, y2: by, durationMs: dur }
  }

  const typeText = async (serial, text, { submit = false, signal } = {}) => {
    const escaped = escapeAdbInputText(text)
    await runOn(serial, ['shell', 'input', 'text', escaped], { timeout: LIMITS.commandTimeoutMs, signal })
    if (submit) await runOn(serial, ['shell', 'input', 'keyevent', 'KEYCODE_ENTER'], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, length: text.length, submit: Boolean(submit) }
  }

  const pressKey = async (serial, key, { signal } = {}) => {
    const code = validateKey(key)
    await runOn(serial, ['shell', 'input', 'keyevent', code], { timeout: LIMITS.commandTimeoutMs, signal })
    return { ok: true, keycode: code }
  }

  const logs = async (serial, { packageName = '', level = 'W', lines = 80, clear = false, signal } = {}) => {
    const safeLevel = ['V', 'D', 'I', 'W', 'E', 'F'].includes(String(level).toUpperCase()) ? String(level).toUpperCase() : 'W'
    const count = Math.min(Math.max(Math.round(Number(lines) || 80), 10), LIMITS.maxLogLines)
    if (clear) {
      await runOn(serial, ['logcat', '-c'], { timeout: 10_000, signal })
      return { ok: true, cleared: true, text: '' }
    }
    const args = ['logcat', '-d', '-v', 'brief', '-t', String(count)]
    let pid = ''
    if (typeof packageName === 'string' && packageName.trim() !== '') {
      const safePkg = validatePackage(packageName)
      try {
        const p = await runOn(serial, ['shell', 'pidof', '-s', safePkg], { timeout: 5000, signal })
        const found = String(p.stdout ?? '').trim().split(/\s+/)[0] || ''
        if (/^\d+$/.test(found)) pid = found
      } catch { /* app not running: fall back to text match on package name */ }
    }
    if (pid !== '') args.push('--pid=' + pid)
    args.push('*:' + safeLevel)
    const { stdout } = await runOn(serial, args, { timeout: LIMITS.commandTimeoutMs, maxBuffer: 4 * 1024 * 1024, signal })
    let text = String(stdout ?? '')
    if (packageName.trim() !== '' && pid === '') {
      const needle = packageName.trim().toLowerCase()
      const filtered = text.split(/\r?\n/).filter((l) => l.toLowerCase().includes(needle) || /FATAL EXCEPTION|AndroidRuntime/i.test(l))
      text = filtered.join('\n')
    }
    const truncated = text.length > LIMITS.maxShellOutput
    if (truncated) text = text.slice(-LIMITS.maxShellOutput)
    return { ok: true, pid: pid || null, level: safeLevel, truncated, text: text.trim() }
  }

  const shell = async (serial, command, { signal } = {}) => {
    const cmd = typeof command === 'string' ? command.trim() : ''
    if (cmd === '' || cmd.length > 4000) throw new PhoneError('bad_command', 'Shell command must be 1 to 4000 characters.')
    const { stdout, stderr } = await runOn(serial, ['shell', cmd], { timeout: LIMITS.commandTimeoutMs, maxBuffer: 4 * 1024 * 1024, signal })
    let text = [stdout, stderr].map((s) => String(s ?? '')).filter((s) => s !== '').join('\n')
    const truncated = text.length > LIMITS.maxShellOutput
    if (truncated) text = text.slice(-LIMITS.maxShellOutput)
    return { ok: true, truncated, output: text.trim() }
  }

  return {
    version,
    listDevices,
    deviceDetails,
    installApk,
    uninstallApp,
    clearAppData,
    launchApp,
    stopApp,
    openUrl,
    listPackages,
    screenshot,
    uiTree,
    tap,
    longPress,
    swipe,
    typeText,
    pressKey,
    logs,
    shell,
  }
}
