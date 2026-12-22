// State for kybernos-phone-usb: the per-chat USB device selection lives only in this process,
// while the optional custom ADB binary path, per-action approval toggles and light usage counters
// persist in `<DSH home>/kybernos/phone-usb.json`. A legacy global `chosen` field and any old
// `chosenByChat` on disk are dropped: no selection survives a plugin/DSH restart.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isChatId, safeSerial } from './identity.mjs'

export const DEFAULT_APPROVALS = Object.freeze({
  install: true,
  uninstall: true,
  shell: true,
  input: false,
})

const blank = () => ({
  chosenByChat: {},
  adbPath: '',
  requireApproval: { ...DEFAULT_APPROVALS },
  counters: { installs: 0, actions: 0, screenshots: 0 },
})

const normalize = (raw) => {
  const base = blank()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base
  if (typeof raw.adbPath === 'string') base.adbPath = raw.adbPath.trim().slice(0, 300)
  if (raw.requireApproval !== null && typeof raw.requireApproval === 'object') {
    for (const k of Object.keys(DEFAULT_APPROVALS)) {
      if (typeof raw.requireApproval[k] === 'boolean') base.requireApproval[k] = raw.requireApproval[k]
    }
  }
  if (raw.counters !== null && typeof raw.counters === 'object') {
    for (const k of Object.keys(base.counters)) {
      const n = Number(raw.counters[k])
      if (Number.isFinite(n) && n >= 0) base.counters[k] = Math.floor(n)
    }
  }
  return base
}

export const createStore = (file) => {
  let state = null
  let legacyReset = false
  const load = () => {
    try {
      if (!existsSync(file)) return blank()
      const raw = JSON.parse(readFileSync(file, 'utf8'))
      if (raw !== null && typeof raw === 'object' &&
        (Object.prototype.hasOwnProperty.call(raw, 'chosen') || Object.prototype.hasOwnProperty.call(raw, 'chosenByChat'))) {
        legacyReset = true
      }
      return normalize(raw)
    } catch { return blank() }
  }
  const get = () => {
    if (state === null) {
      state = load()
      if (legacyReset) {
        legacyReset = false
        try { save() } catch (e) { /* a read still works when the home is not writable */ }
      }
    }
    return state
  }
  const save = () => {
    const data = get()
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
    // Never persist the per-chat consent: a restart must require an explicit selection again.
    const persisted = {
      adbPath: data.adbPath,
      requireApproval: { ...data.requireApproval },
      counters: { ...data.counters },
    }
    writeFileSync(tmp, JSON.stringify(persisted, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, file)
  }
  const chosenFor = (chatId) => {
    if (!isChatId(chatId)) return null
    const map = get().chosenByChat
    return Object.prototype.hasOwnProperty.call(map, chatId) ? map[chatId] : null
  }
  const setChosen = (chatId, serial) => {
    if (!isChatId(chatId)) return false
    const map = get().chosenByChat
    if (serial === null || serial === undefined || serial === '') {
      if (!Object.prototype.hasOwnProperty.call(map, chatId)) return false
      delete map[chatId]
    } else {
      const safe = safeSerial(serial)
      if (safe === null || map[chatId] === safe) return false
      map[chatId] = safe
    }
    save()
    return true
  }
  return { get, save, chosenFor, setChosen }
}
