// The supervisor of a person's own WhatsApp bridge on their cloud computer (server ADR 0082, « What the computer image must do », decision of 2026-12-04).
//
// The bridge (`services/whatsapp-bridge` of the server repository, `WHATSAPP_BRIDGE_MODE=own`) is a pinned copy shipped in the image (whatsapp-bridge.pin.json); this process only
// decides when it runs. Every 15 seconds (and at boot) it asks `GET /v1/computer/whatsapp/own` with the computer's own token:
//   { run: true, connection_id, token, state }  start the bridge for that link if none runs for it
//   { run: false }                              SIGTERM the bridge if one runs (its folder is kept: the link goes on when the server says run again)
// When the bridge exits:
//   4      the link is over (unlinked, logged out by WhatsApp, banned): its folder is deleted and that link is never started again (a new link is a new id and a new token)
//   2, 3   its folder cannot be read / its configuration is wrong: not started again (until this supervisor restarts), said in the status file
//   other  started again after a back-off (1 s doubling to 60 s), only while the server still says run for that link
// An answer that is not a 200 (the server unreachable, a 5xx, a 429) changes nothing: a running bridge is not stopped because the platform could not be asked.
//
// Secrets. The link's `kwo_` token is given to the bridge through its environment only: never a file, a log line or a command line. The bridge's environment is built from scratch,
// so the computer's own token (KYBERNOS_COMPUTER_TOKEN) never reaches it. WHATSAPP_AUTH_KEY (32 random bytes) is made once and kept 0600 on the volume, never sent anywhere.
// The bridge's `/health` listens on every interface: it is started with loopback-listen.mjs preloaded, which keeps every server it opens on 127.0.0.1.
//
//   KYBERNOS_API, KYBERNOS_COMPUTER_TOKEN     the platform and the computer's own token (as the reporter and the runner)
//   KYBERNOS_DATA                             the volume (default /data); the bridge's folders are in <volume>/whatsapp-own
//   KYBERNOS_WHATSAPP_BRIDGE                  the bridge's folder in the image (default /opt/kybernos-whatsapp-bridge); absent: nothing to supervise, the process ends
//   KYBERNOS_WHATSAPP_POLL_MS                 the poll's period (default 15000; tests)
//
// No dependency. Never fatal for the machine: an error is logged and the loop goes on.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const POLL_MS = 15_000
export const BACKOFF_FIRST_MS = 1_000
export const BACKOFF_MAX_MS = 60_000
/** A bridge that ran this long is healthy again: its next crash starts the back-off over. */
export const STABLE_MS = 60_000
/** After a SIGTERM, how long the bridge has to close before it is killed. */
export const STOP_GRACE_MS = 30_000
export const EXIT_LINK_OVER = 4
export const NO_RESTART = new Set([2, 3])

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u
const KWO = /^kwo_[A-Za-z0-9._~-]{8,1000}$/u
const KEY = /^[0-9a-f]{64}$/u

/**
 * What the server's answer asks, or null when it asks nothing usable (then nothing changes). `{ run: false }`, or `{ run: true, connectionId, token, state }` with an id that is
 * a UUID (it names a folder: nothing else may reach the file system) and a `kwo_` token.
 */
export function readAssignment (json) {
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return null
  if (json.run === false) return { run: false }
  if (json.run !== true) return null
  const connectionId = String(json.connection_id ?? '').toLowerCase()
  const token = String(json.token ?? '')
  if (!UUID.test(connectionId) || !KWO.test(token)) return null
  const state = json.state === 'paired' ? 'paired' : 'pairing'
  return { run: true, connectionId, token, state }
}

/** The pause before the n-th restart in a row (n from 1): 1 s, 2 s, 4 s ... up to 60 s. */
export function backoffMs (n) {
  const k = Math.max(1, Math.floor(n))
  return Math.min(BACKOFF_MAX_MS, BACKOFF_FIRST_MS * 2 ** Math.min(k - 1, 30))
}

/** The key of the bridge's encrypted folder: made once (exclusive create, 0600), then read. A file that is not a key is never overwritten: the bridge cannot start, and the log says so. */
export function authKeyOf (root) {
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const file = join(root, 'auth.key')
  if (!existsSync(file)) {
    try {
      const fd = openSync(file, 'wx', 0o600)
      try { writeSync(fd, randomBytes(32).toString('hex') + '\n') } finally { closeSync(fd) }
    } catch (e) { if (!(e && e.code === 'EEXIST')) throw e }
  }
  chmodSync(file, 0o600)
  const key = readFileSync(file, 'utf8').trim()
  if (!KEY.test(key)) throw new Error('auth.key is not a key')
  return key
}

/** A free port on the loopback, asked of the system. */
export function freePort () {
  return new Promise((resolve, reject) => {
    const s = createServer()
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
  })
}

/** The bridge's whole environment: built from nothing, so that the computer's token and anything else of the machine's stays out of it. */
export function bridgeEnv ({ api, token, authDir, authKey, port, base = process.env }) {
  const env = {
    PATH: String(base.PATH || '/usr/local/bin:/usr/bin:/bin'),
    HOME: String(base.HOME || '/home/node'),
    NODE_ENV: 'production',
    KYBERNOS_API: api,
    WHATSAPP_BRIDGE_MODE: 'own',
    WHATSAPP_BRIDGE_TOKEN: token,
    WHATSAPP_AUTH_DIR: authDir,
    WHATSAPP_AUTH_KEY: authKey,
    PORT: String(port)
  }
  if (base.TZ) env.TZ = String(base.TZ)
  return env
}

/** What the supervisor keeps on the volume: the links that are over (never started again, even after a restart) and the last thing that happened. No token, no key. */
function readState (file) {
  try {
    const s = JSON.parse(readFileSync(file, 'utf8'))
    return { over: Array.isArray(s.over) ? s.over.filter((x) => UUID.test(String(x))).slice(-50) : [] }
  } catch (e) { return { over: [] } }
}

function writeState (file, value) {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(file + '.tmp', JSON.stringify(value), { mode: 0o600 })
    renameSync(file + '.tmp', file)
  } catch (e) { /* the status is a convenience: never fatal */ }
}

/**
 * The supervisor, with everything it touches given: `ask()` resolves `{ status, json }` (the poll), `start({ env, cwd })` returns a child process, `now()` and `log(line)`.
 * `tick()` does one round (the poll, then what it asks); `stop()` ends the child for good. The program below calls `tick()` every POLL_MS.
 */
export function createSupervisor ({ api, root, bridgeDir, ask, start, now = Date.now, log = () => {}, port = freePort, graceMs = STOP_GRACE_MS }) {
  const stateFile = join(root, 'status.json')
  const saved = readState(stateFile)
  const over = new Set(saved.over)
  const failed = new Map() // connection id → exit code 2 or 3
  let child = null // { id, proc, startedAt, stopping }
  let want = null // the last usable answer
  let crashes = 0
  let retryAt = 0
  let last = { state: 'idle' }
  let launching = false

  const save = (event) => {
    last = { ...event, at: new Date(now()).toISOString() }
    writeState(stateFile, { version: 1, over: [...over], last, failed: Object.fromEntries(failed) })
  }

  const folderOf = (id) => join(root, id)

  function onExit (id, proc, code, signal) {
    if (child === null || child.proc !== proc) return
    const ranMs = now() - child.startedAt
    const stopping = child.stopping
    child = null
    const exit = code === null ? 'signal ' + signal : 'code ' + code
    if (code === EXIT_LINK_OVER) {
      over.add(id)
      try { rmSync(folderOf(id), { recursive: true, force: true }) } catch (e) { log('could not delete the folder of a link that is over: ' + (e && e.code)) }
      log(`bridge ${id.slice(0, 8)} exited (${exit}): the link is over, its folder is deleted, it is not started again`)
      save({ state: 'over', connection_id: id, exit_code: code })
      return
    }
    if (NO_RESTART.has(code)) {
      failed.set(id, code)
      log(`bridge ${id.slice(0, 8)} exited (${exit}): ${code === 2 ? 'its folder cannot be read' : 'its configuration is wrong'}; not started again`)
      save({ state: 'failed', connection_id: id, exit_code: code })
      return
    }
    if (stopping) {
      log(`bridge ${id.slice(0, 8)} stopped (${exit})`)
      save({ state: 'stopped', connection_id: id, exit_code: code })
      later(0) // another link may be waiting for this one to end
      return
    }
    crashes = ranMs >= STABLE_MS ? 1 : crashes + 1
    retryAt = now() + backoffMs(crashes)
    log(`bridge ${id.slice(0, 8)} exited (${exit}): started again in ${Math.round(backoffMs(crashes) / 1000)} s if the server still asks for it`)
    save({ state: 'restarting', connection_id: id, exit_code: code })
    later(backoffMs(crashes))
  }

  // The restart does not wait for the next poll: it follows the last answer, which a later poll may have changed to run: false meanwhile.
  function later (ms) {
    const t = setTimeout(() => { apply().catch((e) => log('restart failed: ' + String((e && e.message) || e))) }, ms)
    t.unref()
  }

  function terminate (why) {
    if (child === null || child.stopping) return
    child.stopping = true
    log(`stopping bridge ${child.id.slice(0, 8)} (${why})`)
    const proc = child.proc
    try { proc.kill('SIGTERM') } catch (e) { /* already gone */ }
    const t = setTimeout(() => { if (proc.exitCode === null && proc.signalCode === null) { try { proc.kill('SIGKILL') } catch (e) { /* gone */ } } }, graceMs)
    t.unref()
  }

  async function launch (a) {
    let authKey
    try { authKey = authKeyOf(root) } catch (e) {
      log('the bridge cannot start: ' + (e && e.message))
      save({ state: 'failed', connection_id: a.connectionId, reason: 'auth_key' })
      return
    }
    const authDir = folderOf(a.connectionId)
    mkdirSync(authDir, { recursive: true, mode: 0o700 })
    const env = bridgeEnv({ api, token: a.token, authDir, authKey, port: await port() })
    let proc
    try { proc = start({ env, cwd: bridgeDir }) } catch (e) {
      log('the bridge could not be started: ' + (e && e.message))
      crashes += 1
      retryAt = now() + backoffMs(crashes)
      return
    }
    child = { id: a.connectionId, proc, startedAt: now(), stopping: false }
    proc.on('error', (e) => log('bridge process error: ' + (e && e.code)))
    proc.on('exit', (code, signal) => onExit(a.connectionId, proc, code, signal))
    log(`bridge ${a.connectionId.slice(0, 8)} started (${a.state})`)
    save({ state: 'running', connection_id: a.connectionId })
  }

  /** What the last answer asks, done now. */
  async function apply () {
    if (want === null) return
    if (!want.run) { terminate('the server says run: false'); return }
    if (child !== null) {
      if (child.id !== want.connectionId) terminate('another link')
      return
    }
    const id = want.connectionId
    if (over.has(id) || failed.has(id)) return
    if (now() < retryAt || launching) return
    launching = true
    try { await launch(want) } finally { launching = false }
  }

  async function tick () {
    let r
    try { r = await ask() } catch (e) { r = { status: 0, json: null } }
    if (r && r.status === 200) {
      const a = readAssignment(r.json)
      if (a === null) log('the server\'s answer was not usable: nothing changes')
      else {
        // A new link starts its back-off from nothing.
        if (a.run && (want === null || !want.run || want.connectionId !== a.connectionId)) { crashes = 0; retryAt = 0 }
        want = a
      }
    }
    await apply()
  }

  /** Ends the child (the machine stops): resolves when it has exited. */
  function stop () {
    if (child === null) return Promise.resolve()
    const proc = child.proc
    return new Promise((resolve) => {
      proc.once('exit', () => resolve())
      terminate('the supervisor stops')
    })
  }

  return { tick, stop, status: () => ({ ...last, running: child === null ? null : child.id, over: [...over] }) }
}

// ── the program ────────────────────────────────────────────────────────────────────────────────

async function main () {
  const log = (line) => console.log('[whatsapp-own] ' + line)
  const api = String(process.env.KYBERNOS_API || '').replace(/\/+$/u, '')
  const token = String(process.env.KYBERNOS_COMPUTER_TOKEN || '')
  const bridgeDir = String(process.env.KYBERNOS_WHATSAPP_BRIDGE || '/opt/kybernos-whatsapp-bridge')
  const root = join(String(process.env.KYBERNOS_DATA || '/data'), 'whatsapp-own')
  const every = Number(process.env.KYBERNOS_WHATSAPP_POLL_MS || POLL_MS)
  if (api === '' || token === '') { log('no platform or no computer token: nothing to supervise'); return }
  const entry = join(bridgeDir, 'src', 'main.mjs')
  if (!existsSync(entry) || !existsSync(join(bridgeDir, 'node_modules'))) { log('this image carries no WhatsApp bridge: a link of the person\'s own number cannot run here'); return }
  const preload = join(dirname(fileURLToPath(import.meta.url)), 'loopback-listen.mjs')

  let quietUntil = 0
  const ask = async () => {
    try {
      const r = await fetch(api + '/v1/computer/whatsapp/own', { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10_000) })
      const text = await r.text()
      let json = null
      try { json = JSON.parse(text) } catch (e) { /* not json */ }
      if (r.status !== 200 && now() >= quietUntil) { log('the server answered ' + r.status); quietUntil = now() + 300_000 }
      return { status: r.status, json }
    } catch (e) {
      if (now() >= quietUntil) { log('the server could not be asked (' + ((e && e.cause && e.cause.code) || (e && e.name) || 'error') + ')'); quietUntil = now() + 300_000 }
      return { status: 0, json: null }
    }
  }
  const now = Date.now
  const start = ({ env, cwd }) => spawn(process.execPath, ['--import', preload, entry], { cwd, env, stdio: ['ignore', 'inherit', 'inherit'] })
  const sup = createSupervisor({ api, root, bridgeDir, ask, start, now, log })

  let leaving = false
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => { leaving = true; sup.stop().then(() => process.exit(0)) })
  }
  while (!leaving) {
    try { await sup.tick() } catch (e) { log('round failed: ' + String((e && e.message) || e)) }
    await new Promise((resolve) => setTimeout(resolve, every))
  }
}

if (process.argv[1] !== undefined && import.meta.url === new URL('file://' + process.argv[1]).href) {
  main().catch((e) => { console.log('[whatsapp-own] stopped: ' + String((e && e.message) || e)); process.exit(0) })
}
