// Persistent state for kybernos-phone-usb: chosen USB device serial, optional custom ADB binary path,
// per-action approval toggles, and light usage counters. Stored in `<DSH home>/kybernos/phone-usb.json`.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const DEFAULT_APPROVALS = Object.freeze({
  install: true,
  uninstall: true,
  shell: true,
  input: false,
})

const blank = () => ({
  chosen: null,
  adbPath: '',
  requireApproval: { ...DEFAULT_APPROVALS },
  counters: { installs: 0, actions: 0, screenshots: 0 },
})

const normalize = (raw) => {
  const base = blank()
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return base
  if (typeof raw.chosen === 'string' && raw.chosen.trim() !== '') base.chosen = raw.chosen.trim()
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
  const load = () => {
    try {
      if (!existsSync(file)) return blank()
      return normalize(JSON.parse(readFileSync(file, 'utf8')))
    } catch { return blank() }
  }
  const get = () => {
    if (state === null) state = load()
    return state
  }
  const save = () => {
    const data = get()
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.tmp-' + process.pid + '-' + Date.now()
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, file)
  }
  return { get, save }
}
