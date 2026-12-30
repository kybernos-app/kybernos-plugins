// Admission is fail-closed. Only read the governor; its CLI owns the lease lifecycle.
import { execFile } from 'node:child_process'
import { statSync, statfsSync } from 'node:fs'
import { cpus, homedir, loadavg, uptime } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'

export const defaults = { interval: 300, idle: 600, load: 1.3, cpu: 75, memory: 3072, disk: 15, from: 0, until: 24 }
export function options (args) {
  const o = { ...defaults }
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2)
    const n = Number(args[i + 1])
    if (!args[i].startsWith('--') || !Object.hasOwn(o, key) || !args[i + 1]?.trim() || !Number.isFinite(n)) throw Error('Invalid option: ' + args[i])
    o[key] = n
  }
  if (o.interval < 1 || o.interval > 86400 || o.idle < 600 || o.idle > 86400 || o.load <= 0 || o.cpu <= 0 || o.cpu > 100 || o.memory <= 0 || o.disk < 15 ||
    !Number.isInteger(o.from) || !Number.isInteger(o.until) || o.from < 0 || o.from > 23 || o.until < 0 || o.until > 24 || o.from === o.until) throw Error('Invalid idle limits or hours')
  return o
}

export function defer (m, o = defaults) {
  if (m?.console !== true) return 'no active console'
  if (m.presentation !== false) return 'presentation or sleep assertion'
  if (m.normal !== true) return 'memory pressure'
  if (m.busy !== false) return 'governor busy or unavailable'
  for (const k of ['idle', 'awake', 'load', 'cpu', 'memory', 'disk', 'hour']) if (!Number.isFinite(m[k]) || m[k] < 0) return 'unknown ' + k
  if (m.hour >= 24 || (o.from < o.until ? m.hour < o.from || m.hour >= o.until : m.hour < o.from && m.hour >= o.until)) return 'outside hours'
  if (m.idle < o.idle) return 'HID activity'
  if (m.awake < o.idle) return 'recent wake'
  if (m.load > o.load) return 'high load'
  if (m.cpu > o.cpu) return 'high CPU'
  if (m.memory < o.memory) return 'low memory'
  if (m.disk < o.disk) return 'low disk'
  return null
}

const govDir = process.env.KB_GOV_DIR || join(homedir(), '.dsh', 'kybernos', 'agents-governor')
export function leases (name, file = join(govDir, 'gov.sqlite')) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    // Even stale active rows prevent admission until the governor cleans them up.
    const rows = db.prepare("SELECT name, cls, chrome, pid, pgid, expires_at FROM leases WHERE status='active'").all()
    const own = rows.find(r => name && r.name === name && r.cls === 'heavy' && r.chrome === 1 && r.pid === r.pgid && Number.isSafeInteger(r.pid) && r.pid > 1 && r.expires_at >= Date.now())
    return { busy: rows.some(r => r !== own), pgid: own?.pgid }
  } finally { db.close() }
}

const run = promisify(execFile)
const probe = async (file, ...args) => (await run(file, args, { timeout: 700, killSignal: 'SIGKILL', env: { LC_ALL: 'C' } })).stdout
// Waiting governor requests have no lease yet. Broker rows can outlive a crash,
// so check live CLI PIDs only, never inspect or log their command arguments.
export async function waiting (ownGovernor, read = probe) {
  try {
    const pids = await read('/usr/bin/pgrep', '-f', '^([^[:space:]]*/)?node[[:space:]]+([^[:space:]]*/)?(agents-gov|tests-broker)\\.mjs[[:space:]]+run([[:space:]]|$)')
    return pids.trim().split(/\s+/).some(pid => Number(pid) !== ownGovernor)
  } catch (e) {
    if (e.code === 1 && !e.killed) return false // pgrep: no matches
    throw e
  }
}

export function hidSeconds (text) {
  return Math.min(...[...text.matchAll(/"HIDIdleTime"\s*=\s*(\d+)\s*$/gm)].map(x => Number(x[1]) / 1e9))
}

export async function sample (name, ownGovernor) {
  const [hid, power, wake, pressure, vm, ps, root, queued] = await Promise.all([
    probe('/usr/sbin/ioreg', '-r', '-c', 'IOHIDSystem', '-d', '1'), probe('/usr/bin/pmset', '-g', 'assertions'),
    probe('/usr/sbin/sysctl', '-n', 'kern.waketime'), probe('/usr/sbin/sysctl', '-n', 'kern.memorystatus_vm_pressure_level'),
    probe('/usr/bin/vm_stat'), probe('/bin/ps', '-A', '-o', '%cpu='), probe('/usr/sbin/ioreg', '-n', 'Root', '-d', '1'),
    waiting(ownGovernor),
  ])
  const uid = process.getuid()
  const sessions = root.match(/"IOConsoleUsers"\s*=\s*(.*)/)?.[1].match(/\{[^{}]+\}/g) || []
  const active = sessions.filter(s => s.includes('"kCGSSessionOnConsoleKey"=Yes') && s.includes('"kCGSessionLoginDoneKey"=Yes'))
  const cores = cpus().length
  const disk = statfsSync(homedir())
  const pages = ['free', 'inactive', 'speculative'].map(k => Number(vm.match(new RegExp('Pages ' + k + ':\\s+(\\d+)'))?.[1]))
  const lastWake = Number(wake.match(/sec = (\d+),/)?.[1])
  const { busy, pgid } = leases(name)
  return {
    busy: busy || queued, pgid, console: uid > 0 && statSync('/dev/console').uid === uid && active.length === 1 && Number(active[0].match(/"kCGSSessionUserIDKey"=(\d+)/)?.[1]) === uid,
    idle: hidSeconds(hid), awake: lastWake === 0 ? uptime() : Date.now() / 1000 - lastWake,
    presentation: !/^\s*PreventUserIdleDisplaySleep\s+0\s*$/m.test(power) || !/^\s*PreventSystemSleep\s+0\s*$/m.test(power),
    normal: pressure.trim() === '1', memory: pages.reduce((a, b) => a + b) * Number(vm.match(/page size of (\d+)/)?.[1]) / 1048576,
    load: loadavg()[0] / cores, cpu: ps.trim() ? ps.trim().split(/\s+/).reduce((a, b) => a + Number(b), 0) / cores : NaN,
    disk: disk.bavail * disk.bsize / 1e9, hour: new Date().getHours(),
  }
}
