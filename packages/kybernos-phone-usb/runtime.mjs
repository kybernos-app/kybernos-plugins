// Runtime layer for kybernos-phone-usb: enforces a per-chat device selection, revocation when
// the phone is unplugged, workspace APK boundary checks, screenshot artifact saving, per-chat
// UI element index caching, and DSH approval gates with a check after the approval settles.
import { existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { LIMITS, PhoneError, validateSerial } from './adb.mjs'
import { chatIdOfExec, isChatId } from './identity.mjs'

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
  // Last UI elements per chat and device serial. Another chat can never reuse a numbered control.
  const lastUi = new Map()
  const uiKey = (chatId, serial) => chatId + '\u0000' + serial
  const chatMap = () => {
    const state = store.get()
    if (state.chosenByChat === null || typeof state.chosenByChat !== 'object' || Array.isArray(state.chosenByChat)) {
      state.chosenByChat = {}
    }
    return state.chosenByChat
  }
  const clearUi = (chatId) => {
    if (!isChatId(chatId)) return
    const prefix = chatId + '\u0000'
    for (const key of lastUi.keys()) {
      if (key.indexOf(prefix) === 0) lastUi.delete(key)
    }
  }
  const selectedOf = (chatId) => {
    if (!isChatId(chatId)) return null
    const map = chatMap()
    return Object.prototype.hasOwnProperty.call(map, chatId) && typeof map[chatId] === 'string' ? map[chatId] : null
  }
  // A selection lease binds a chat to the serial and ADB transport_id seen at selection time.
  // Any change or revocation bumps its version, so an approval started under an older lease cannot finish.
  const selectionMeta = new Map()
  let versionCounter = 0
  const nextVersion = () => { versionCounter += 1; return versionCounter }
  const leaseOf = (chatId, serial) => {
    if (!isChatId(chatId) || typeof serial !== 'string') return null
    if (selectedOf(chatId) !== serial) return null
    const meta = selectionMeta.get(chatId)
    return {
      chatId,
      serial,
      version: meta !== undefined ? meta.version : 0,
      transportId: meta !== undefined && typeof meta.transportId === 'string' ? meta.transportId : '',
    }
  }
  /** Offline, unauthorized, unplugged or replugged (new transport_id) devices lose every chat selection. */
  const reconcileDevices = (devices) => {
    if (!Array.isArray(devices)) return []
    const ready = new Map()
    const rawBySerial = new Map()
    for (const d of devices) {
      if (d === null || typeof d !== 'object' || typeof d.serial !== 'string') continue
      rawBySerial.set(d.serial, d)
      if (d.state === 'device') ready.set(d.serial, d)
    }
    const map = chatMap()
    let changed = false
    const removed = []
    for (const chatId of Object.keys(map)) {
      const serial = map[chatId]
      let code = null
      const active = ready.get(serial)
      if (!isChatId(chatId) || active === undefined) {
        const raw = rawBySerial.get(serial)
        code = raw !== undefined
          ? (raw.state === 'unauthorized' ? 'device_unauthorized' : raw.state === 'offline' ? 'device_offline' : 'device_not_found')
          : 'device_not_found'
      } else {
        const meta = selectionMeta.get(chatId)
        const expectedTid = meta !== undefined && typeof meta.transportId === 'string' ? meta.transportId : ''
        const currentTid = typeof active.transportId === 'string' ? active.transportId : ''
        if (expectedTid !== '' && currentTid !== '' && expectedTid !== currentTid) code = 'device_not_found'
      }
      if (code !== null) {
        delete map[chatId]
        selectionMeta.delete(chatId)
        clearUi(chatId)
        nextVersion()
        removed.push({ chatId, code })
        changed = true
      }
    }
    if (changed) store.save()
    return removed
  }

  const chosenSerial = (chatId) => selectedOf(chatId)

  const requireChosen = async (chatId, signal, expectedLease = null) => {
    if (!isChatId(chatId)) {
      throw new PhoneError('no_session', 'This chat cannot be identified, so no Android phone is available.')
    }
    const serial = selectedOf(chatId)
    if (serial === null) {
      throw new PhoneError('no_device_chosen', 'No Android phone is selected in this chat. Choose one from the Android USB menu under the message box.')
    }
    const before = leaseOf(chatId, serial)
    if (expectedLease !== null && expectedLease !== undefined) {
      if (before === null || expectedLease.chatId !== chatId || expectedLease.serial !== serial || expectedLease.version !== before.version) {
        throw new PhoneError('device_changed', 'The Android phone selected for this chat changed; action cancelled.')
      }
    }
    const devices = await adb.listDevices({ enrich: false, signal })
    const afterAwait = leaseOf(chatId, serial)
    if (afterAwait === null || afterAwait.version !== before.version) {
      throw new PhoneError('device_changed', 'The Android phone selected for this chat changed; action cancelled.')
    }
    const removed = reconcileDevices(devices)
    const afterReconcile = leaseOf(chatId, serial)
    if (afterReconcile === null || afterReconcile.version !== before.version) {
      const reason = removed.find((item) => item.chatId === chatId)
      const code = reason !== undefined ? reason.code : 'device_changed'
      if (code === 'device_unauthorized') throw new PhoneError('device_unauthorized', 'The phone is locked or unauthorized. Accept the USB debugging prompt on the phone screen.')
      if (code === 'device_offline') throw new PhoneError('device_offline', 'The selected Android phone is offline; reconnect the USB cable and choose it again in this chat.')
      if (code === 'device_changed') throw new PhoneError('device_changed', 'The Android phone selected for this chat changed; action cancelled.')
      throw new PhoneError('device_not_found', 'The selected Android phone is no longer connected over USB. Choose it again in this chat.')
    }
    const found = devices.find((d) => d.serial === serial && d.state === 'device')
    if (found === undefined) {
      throw new PhoneError('device_not_found', 'The selected Android phone is no longer connected over USB. Choose it again in this chat.')
    }
    return serial
  }

  /** Re-checks the chat's selection and the USB connection after an approval or a long call. */
  const recheckChosen = async (chatId, serial, signal, lease = null) => {
    const current = await requireChosen(chatId, signal, lease)
    if (current !== serial) {
      throw new PhoneError('device_changed', 'The Android phone selected for this chat changed; action cancelled.')
    }
    return current
  }
  const recheckLease = async (lease, signal) => {
    if (lease === null || lease === undefined || !isChatId(lease.chatId) || typeof lease.serial !== 'string') {
      throw new PhoneError('device_changed', 'The Android phone selected for this chat changed; action cancelled.')
    }
    await recheckChosen(lease.chatId, lease.serial, signal, lease)
    return lease.serial
  }

  /** Checks approval policy for a mutating agent tool call. */
  const checkApproval = async (kind, exec, displayReason) => {
    const cfg = store.get().requireApproval
    if (!cfg || cfg[kind] !== true) return
    if (!chatIdOfExec(exec)) {
      throw new PhoneError('no_session', 'This chat cannot be identified, so the action cannot be approved.')
    }
    const svc = typeof approval === 'function' ? approval() : approval
    if (svc === null || svc === undefined || typeof svc.request !== 'function' || !exec?.agent) {
      throw new PhoneError('refused', 'Approval could not be confirmed; action cancelled.')
    }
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
    if (ALLOWED_OUTCOMES.has(outcome) && !late.signal.aborted && !(exec.signal && exec.signal.aborted)) return
    if (outcome === 'rejected') throw new PhoneError('refused', 'The person refused this action on the phone.')
    if (late.signal.aborted || (exec.signal && exec.signal.aborted)) throw new PhoneError('timeout', 'Approval timed out; action cancelled.')
    throw new PhoneError('refused', 'Approval could not be confirmed; action cancelled.')
  }

  const choose = async (chatId, serial, signal) => {
    if (!isChatId(chatId)) {
      throw new PhoneError('no_session', 'This chat cannot be identified, so no Android phone can be selected.')
    }
    if (serial === null || serial === '') {
      store.setChosen(chatId, null)
      selectionMeta.delete(chatId)
      clearUi(chatId)
      nextVersion()
      return { chosen: null }
    }
    const safe = validateSerial(serial)
    const devices = await adb.listDevices({ enrich: false, signal })
    reconcileDevices(devices)
    const found = devices.find((d) => d.serial === safe)
    if (found === undefined) throw new PhoneError('device_not_found', 'This Android phone is not currently connected over USB.')
    if (found.state === 'unauthorized') throw new PhoneError('device_unauthorized', 'Accept the USB debugging prompt on the phone screen first.')
    if (found.state !== 'device') throw new PhoneError('device_offline', 'This Android phone is offline. Reconnect the USB cable first.')
    const map = chatMap()
    for (const other of Object.keys(map)) {
      if (other !== chatId && map[other] === safe) {
        throw new PhoneError('device_reserved', 'This Android phone is already selected in another chat. Disconnect it there first.')
      }
    }
    store.setChosen(chatId, safe)
    selectionMeta.set(chatId, { transportId: typeof found.transportId === 'string' ? found.transportId : '', version: nextVersion() })
    clearUi(chatId)
    return { chosen: safe }
  }

  const bump = (counter) => {
    const c = store.get().counters
    c[counter] = (c[counter] || 0) + 1
    store.save()
  }

  const rememberUi = (chatId, serial, elements) => {
    if (!isChatId(chatId) || typeof serial !== 'string' || !Array.isArray(elements)) return false
    lastUi.set(uiKey(chatId, serial), { at: Date.now(), elements })
    return true
  }
  const elementById = (chatId, serial, id) => {
    if (!isChatId(chatId) || typeof serial !== 'string') return null
    const entry = lastUi.get(uiKey(chatId, serial))
    if (!entry) return null
    return entry.elements.find((el) => el.id === id) || null
  }

  return {
    store,
    adb,
    chosenSerial,
    requireChosen,
    recheckChosen,
    recheckLease,
    leaseOf,
    reconcileDevices,
    checkApproval,
    choose,
    bump,
    rememberUi,
    elementById,
    clearUi,
    resolveWorkspaceApk,
    saveScreenshot,
  }
}
