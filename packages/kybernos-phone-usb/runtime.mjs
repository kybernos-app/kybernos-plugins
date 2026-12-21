// Runtime layer for kybernos-phone-usb: enforces explicit device opt-in consent, workspace APK
// boundary checks, screenshot artifact saving, UI element index caching, and DSH approval gates.
import { existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { LIMITS, PhoneError, validateSerial } from './adb.mjs'

const APPROVAL_TIMEOUT_MS = 180_000
const ALLOWED_OUTCOMES = new Set(['allowed', 'allowed-once', 'allowed-session', 'allowed-always'])

/** Resolves an APK path inside the chat workspace, rejecting symlinks/paths escaping the workspace. */
export const resolveWorkspaceApk = (workspaceDir, apkPath) => {
  if (typeof workspaceDir !== 'string' || workspaceDir.trim() === '') {
    throw new PhoneError('no_folder', 'This chat has no working folder.')
  }
  const raw = typeof apkPath === 'string' ? apkPath.trim() : ''
  if (raw === '' || raw.includes('\0')) throw new PhoneError('bad_apk', 'Provide a path to an .apk file.')
  if (!raw.toLowerCase().endsWith('.apk')) throw new PhoneError('bad_apk', 'Only .apk files can be installed.')
  let rootReal
  try { rootReal = realpathSync(workspaceDir) } catch { throw new PhoneError('no_folder', 'Workspace folder does not exist.') }
  const candidate = isAbsolute(raw) ? resolve(raw) : resolve(rootReal, raw)
  if (!existsSync(candidate)) throw new PhoneError('bad_apk', 'APK file not found: ' + raw)
  let targetReal
  try { targetReal = realpathSync(candidate) } catch { throw new PhoneError('bad_apk', 'Cannot read APK file: ' + raw) }
  const rel = relative(rootReal, targetReal)
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new PhoneError('bad_apk', 'APK file must live inside the chat working folder.')
  }
  const st = statSync(targetReal)
  if (!st.isFile()) throw new PhoneError('bad_apk', 'Path is not a regular file.')
  if (st.size <= 0) throw new PhoneError('bad_apk', 'APK file is empty.')
  if (st.size > LIMITS.apkMaxBytes) throw new PhoneError('apk_too_large', 'APK file exceeds the 512 MB limit.')
  return { realPath: targetReal, relPath: rel.split(sep).join('/'), size: st.size }
}

/** Saves a PNG buffer under `<workspaceDir>/phone/screen-<stamp>.png` without overwriting existing files. */
export const saveScreenshot = (workspaceDir, buffer) => {
  const dir = join(workspaceDir, 'phone')
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  let file = join(dir, 'screen-' + stamp + '.png')
  for (let i = 1; existsSync(file) && i < 1000; i += 1) {
    file = join(dir, 'screen-' + stamp + '-' + i + '.png')
  }
  writeFileSync(file, buffer)
  return { absPath: file, relPath: 'phone/' + relative(dir, file).split(sep).join('/') }
}

export const createRuntime = ({ store, adb, approval = () => null }) => {
  // Last UI elements per device serial, so `android_interact` can tap by `#id` from `android_screen`.
  const lastUi = new Map()

  const chosenSerial = () => store.get().chosen

  const requireChosen = async (signal) => {
    const serial = chosenSerial()
    if (serial === null) {
      throw new PhoneError('no_device_chosen', 'No Android phone is selected. Choose one in Settings › Android USB or the Android USB menu under the message box.')
    }
    const devices = await adb.listDevices({ enrich: false, signal })
    const found = devices.find((d) => d.serial === serial)
    if (found === undefined) {
      throw new PhoneError('device_not_found', 'The selected Android phone (' + serial + ') is not connected over USB.')
    }
    if (found.state === 'unauthorized') {
      throw new PhoneError('device_unauthorized', 'The phone is locked or unauthorized. Accept the USB debugging prompt on the phone screen.')
    }
    if (found.state !== 'device') {
      throw new PhoneError('device_offline', 'The selected Android phone is currently ' + found.state + '.')
    }
    return serial
  }

  /** Checks approval policy for a mutating agent tool call. */
  const checkApproval = async (kind, exec, displayReason) => {
    const cfg = store.get().requireApproval
    if (!cfg || cfg[kind] !== true) return
    const svc = typeof approval === 'function' ? approval() : approval
    if (svc === null || svc === undefined || typeof svc.request !== 'function' || !exec?.agent) return
    const late = new AbortController()
    const timer = setTimeout(() => late.abort(), APPROVAL_TIMEOUT_MS)
    let outcome = 'unavailable'
    try {
      const signal = exec.signal ? AbortSignal.any([exec.signal, late.signal]) : late.signal
      outcome = await svc.request({
        agent: exec.agent,
        toolName: exec.name || 'android_' + kind,
        callId: exec.callId,
        reason: displayReason.en,
        displayReason,
        signal,
      })
    } catch { outcome = 'unavailable' } finally { clearTimeout(timer) }
    if (ALLOWED_OUTCOMES.has(outcome) && !late.signal.aborted) return
    if (outcome === 'rejected') throw new PhoneError('refused', 'The person refused this action on the phone.')
    if (late.signal.aborted) throw new PhoneError('timeout', 'Approval timed out; action cancelled.')
    throw new PhoneError('refused', 'Approval could not be confirmed; action cancelled.')
  }

  const choose = async (serial, signal) => {
    if (serial === null || serial === '') {
      store.get().chosen = null
      store.save()
      return { chosen: null }
    }
    const safe = validateSerial(serial)
    const devices = await adb.listDevices({ enrich: false, signal })
    const found = devices.find((d) => d.serial === safe)
    if (found === undefined) throw new PhoneError('device_not_found', 'Device ' + safe + ' is not currently connected.')
    if (found.state === 'unauthorized') throw new PhoneError('device_unauthorized', 'Accept the USB debugging prompt on the phone screen first.')
    if (found.state !== 'device') throw new PhoneError('device_offline', 'Device is currently ' + found.state + '.')
    store.get().chosen = safe
    store.save()
    return { chosen: safe }
  }

  const bump = (counter) => {
    const c = store.get().counters
    c[counter] = (c[counter] || 0) + 1
    store.save()
  }

  const rememberUi = (serial, elements) => { lastUi.set(serial, { at: Date.now(), elements }) }
  const elementById = (serial, id) => {
    const entry = lastUi.get(serial)
    if (!entry) return null
    return entry.elements.find((el) => el.id === id) || null
  }

  return {
    store,
    adb,
    chosenSerial,
    requireChosen,
    checkApproval,
    choose,
    bump,
    rememberUi,
    elementById,
    resolveWorkspaceApk,
    saveScreenshot,
  }
}
