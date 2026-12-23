// kybernos-vault — the dedicated Chrome that Hands owns (lot 4, docs/dev/vault-and-payments/lot4-browser-probe.md).
//
//   findChrome()                       the Chrome that is already installed (macOS, Linux; KYBERNOS_CHROME overrides); nothing is downloaded
//   chromeArgs({ dir, headed, proxy }) the flags: a pipe and no port, a profile of its own, no sync, traffic only through Hands' proxy
//   createSupervisor({ dir, … })       start / stop / restart on a crash, one process per profile; `cdp` is the live protocol client
//
// Why a pipe (`--remote-debugging-pipe`): with a debugging PORT any local process, the model's shell included, reads every cookie of the profile (probe P4a). A pipe has no address.
// Why the browser is ours and not Browser Use's own: the driver launches with `--isolated` (no profile survives it); Hands owns the one Chrome and the model's driver attaches to
// it through Hands' relay (browser-relay.mjs). A second Chrome on the same user data dir exits at once, so the supervisor reports `profile_in_use` instead of retrying.
// The dedicated profile is never the owner's own Chrome profile: `dir` is a folder of the vault.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, accessSync, constants, chmodSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { Cdp, pipeTransport } from './browser-cdp.mjs'

const fail = (code, message) => Object.assign(new Error(message), { code })

// ── where Chrome is ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const MAC = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Google Chrome Beta.app/Contents/MacOS/Google Chrome Beta', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']
const LINUX_NAMES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'chrome', 'microsoft-edge', 'brave-browser']
const LINUX_FIXED = ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge']
const WINDOWS = (env) => [
  join(env.PROGRAMFILES ?? 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
  join(env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
  join(env.LOCALAPPDATA ?? '', 'Google\\Chrome\\Application\\chrome.exe'),
  join(env.PROGRAMFILES ?? 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe')
]

/** Where Chrome could be, best first. `KYBERNOS_CHROME` (an explicit path the owner or the image sets) always comes first. Pure. */
export function chromeCandidates ({ platform = process.platform, env = process.env, home = homedir() } = {}) {
  const out = []
  if (typeof env.KYBERNOS_CHROME === 'string' && env.KYBERNOS_CHROME !== '') out.push(env.KYBERNOS_CHROME)
  if (platform === 'darwin') { out.push(...MAC); out.push(...MAC.map((p) => join(home, p.slice(1)))) } else if (platform === 'win32') out.push(...WINDOWS(env))
  else {
    for (const d of String(env.PATH ?? '').split(delimiter)) if (d !== '') for (const n of LINUX_NAMES) out.push(join(d, n))
    out.push(...LINUX_FIXED)
  }
  return [...new Set(out)]
}

const isExecutable = (p) => { try { accessSync(p, constants.X_OK); return true } catch (e) { return false } }

/** The first candidate that exists and can be run, or null. `exists` is injectable for the tests. */
export function findChrome (options = {}) {
  const exists = options.exists ?? ((p) => existsSync(p) && isExecutable(p))
  for (const p of chromeCandidates(options)) if (exists(p)) return p
  return null
}

// ── how it is started ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The command line. `proxy`: `host:port` of Hands' public-only proxy; with it, every address goes through the proxy (loopback included, which the proxy then refuses) and WebRTC
 * cannot open a direct UDP path. `extra`: more flags for the tests. No `--remote-debugging-port` ever: the pipe is the only way in.
 */
export function chromeArgs ({ dir, headed = false, proxy, extra = [] }) {
  if (typeof dir !== 'string' || dir === '') throw fail('bad_params', 'A profile folder is needed.')
  const args = ['--user-data-dir=' + dir, '--remote-debugging-pipe',
    '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
    '--password-store=basic', '--use-mock-keychain', // no Keychain prompt, and the browser never offers to save or fill a password itself
    '--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-pings', '--disable-extensions',
    '--disable-features=PasswordManagerOnboarding,AutofillServerCommunication,Translate,MediaRouter',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp']
  if (!headed) args.push('--headless=new')
  if (typeof proxy === 'string' && proxy !== '') args.push('--proxy-server=http://' + proxy, '--proxy-bypass-list=<-loopback>')
  args.push(...extra, 'about:blank')
  return args
}

/** The only environment Chrome gets: a profile cannot be reached through what the host holds. A display is passed for a headed window on Linux. */
export function chromeEnv (source = process.env) {
  const env = {}
  for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'TZ', 'USER', 'DISPLAY', 'WAYLAND_DISPLAY', 'XDG_RUNTIME_DIR', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME']) if (typeof source[k] === 'string') env[k] = source[k]
  return env
}

// ── the supervisor ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const RESTART_WINDOW_MS = 60_000
const MAX_RESTARTS = 3
const SINGLETON_RETRIES = 3 // a Chrome that was just killed can hold the profile lock for a moment: a restart meeting it tries again before saying « in use »
const SINGLETON_RETRY_MS = 1200
const MAX_EXITS = 5
const SINGLETON_TEXT = /already running|process_singleton|profile.*in use|ProcessSingleton/i
const oneLine = (text, n = 160) => String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)

/**
 * `dir`: the user data dir (created 0700). `exe`: the Chrome to run (default: `findChrome()`). `proxy`: `() => 'host:port'` or a string, read at each start. `spawnFn`, `now`, `retryDelayMs`: tests.
 * `wrap(transport)`: gives Hands' protocol client the transport it should use (the relay's). States: `stopped`, `starting`, `running`, `failed` (with `reason`).
 * Events: `onChange(state)`, `onGone()` (the process ended, on purpose or not: whoever held its pipe lets go), `onRestart()` (a crash is being restarted: the protocol client will be a new one),
 * `log(line)` (one line per exit: how it ended, after how long, a line of Chrome's own words; never a value).
 *
 * The restart rule: a Chrome that ends by itself while it is wanted is started again, at most 3 times in any minute (then `crash_loop`); the count is of the last minute only, and an explicit
 * `start()` begins again from zero. A start that meets the profile lock (exit code 21, Chrome's « process singleton » words) tries again a few times first: the Chrome that was just killed can
 * still hold it for a moment (seen on a loaded machine), and only a lock that stays is `profile_in_use`.
 */
export function createSupervisor ({ dir, exe, proxy, extra = [], find = findChrome, spawnFn = spawn, now = () => Date.now(), wrap = (t) => t, onChange = () => {}, onRestart = () => {}, onGone = () => {}, log = () => {}, retryDelayMs = SINGLETON_RETRY_MS }) {
  let child = null
  let cdp = null
  let state = 'stopped'
  let reason = null
  let headed = false
  let startedAt = 0
  let wanted = false // the owner's (or the task's) wish: running. A crash while wanted restarts it.
  let restarts = []
  let exits = [] // the last few ends: { at, code, signal, upMs, text }
  let starting = null
  let version = null
  let chromePath = exe ?? null

  const set = (s, why = null) => { state = s; reason = why; try { onChange(s, why) } catch (e) { /* a listener is never worth a crash */ } }
  const say = (line) => { try { log(line) } catch (e) { /* a log line is never worth a crash */ } }
  const recent = () => { const t = now(); restarts = restarts.filter((x) => t - x < RESTART_WINDOW_MS); return restarts }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const profileInUse = () => fail('profile_in_use', 'Another Chrome already uses the dedicated browser folder. Close it, or stop the other Kybernos session.')

  /** One process: resolves `{ client, exited }` once it spawned; `exited` resolves `{ code, signal, text, spawnError }` when it ends, whatever the reason. */
  function spawnOnce (path) {
    const args = chromeArgs({ dir, headed, proxy: typeof proxy === 'function' ? proxy() : proxy, extra })
    const c = spawnFn(path, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], env: chromeEnv(), detached: false })
    child = c
    startedAt = now()
    let errText = ''
    c.stderr?.on('data', (d) => { if (errText.length < 4000) errText += d.toString('utf8') })
    const client = new Cdp(wrap(pipeTransport(c))) // `wrap`: the relay sits between the pipe and Hands' client (browser-relay.mjs)
    cdp = client
    const exited = new Promise((resolve) => {
      let done = false
      const end = (code, signal, text, spawnError) => {
        if (done) return
        done = true
        const e = { at: now(), code, signal: signal ?? null, upMs: Math.max(0, now() - startedAt), text: oneLine(text ?? errText) }
        exits.push(e); if (exits.length > MAX_EXITS) exits.shift()
        say('chrome ended: code=' + code + ' signal=' + e.signal + ' after ' + e.upMs + ' ms' + (e.text === '' ? '' : ': ' + e.text))
        client.end()
        if (child === c) { try { onGone() } catch (err) { /* a listener is never worth a crash */ } }
        resolve({ code, signal: e.signal, text: errText + ' ' + (text ?? ''), spawnError: spawnError === true, c })
      }
      c.once('exit', (code, signal) => end(code, signal))
      c.once('error', (err) => end(null, null, String(err && err.message ? err.message : err), true))
    })
    return { c, client, exited }
  }

  /** Start Chrome, or start it again after a crash, until it answers or it is not worth another try. Resolves to the protocol client; throws `{ code }`. */
  async function bring ({ restart = false } = {}) {
    const path = chromePath ?? find()
    if (path === null) throw fail('no_chrome', 'No Chrome was found on this computer. Install Google Chrome (or set KYBERNOS_CHROME to the program), then try again.')
    chromePath = path
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    try { chmodSync(dir, 0o700) } catch (e) { /* a folder we do not own: Chrome will say so */ }
    let locked = 0
    for (;;) {
      if (!wanted) throw fail('stopped', 'The browser was stopped.')
      set('starting')
      const { c, client, exited } = spawnOnce(path)
      let outcome
      try { outcome = await Promise.race([client.send('Browser.getVersion', {}, undefined, 15_000).then((v) => ({ v })), exited.then((e) => ({ e }))]) } catch (err) { outcome = { err } }
      if (outcome.err !== undefined) { // it did not answer: the pipe closed (its end follows at once) or it hangs
        const e = await Promise.race([exited, sleep(2000).then(() => null)])
        if (e === null) { try { c.kill('SIGKILL') } catch (x) { /* gone */ } outcome = { e: await exited } } else outcome = { e }
      }
      if (outcome.v !== undefined) {
        version = outcome.v
        set('running')
        exited.then((e) => afterRunning(e))
        return client
      }
      const e = outcome.e
      if (child === c) { child = null; cdp = null }
      if (!wanted) throw fail('stopped', 'The browser was stopped.')
      if (e.spawnError) throw fail('chrome_failed', 'Chrome could not be started: ' + oneLine(e.text, 120))
      // macOS also uses exit 21 when the singleton socket cannot be created
      // in an empty profile. Retrying or closing another browser cannot fix it.
      if (/Failed to create socket directory/i.test(e.text)) throw fail('chrome_failed', 'Chrome could not create its temporary socket directory. Check temporary folder permissions.')
      if (e.code === 21 || SINGLETON_TEXT.test(e.text)) { // the profile lock
        if (locked < SINGLETON_RETRIES) { locked += 1; say('the browser folder is still locked, trying again (' + locked + ')'); await sleep(retryDelayMs); continue }
        throw profileInUse()
      }
      // it ended by itself before it answered: the same rule as a crash while it runs
      if (recent().length >= MAX_RESTARTS) throw fail('crash_loop', 'The dedicated browser stopped by itself several times in a minute, so it was not started again.')
      restarts.push(now())
      say('chrome stopped before it answered (' + (e.signal ?? e.code) + '), starting it again')
      if (restart) { try { onRestart() } catch (x) { /* idem */ } }
    }
  }

  const failedWith = (e) => { if (!wanted && e?.code === 'stopped') return; wanted = false; set('failed', { code: e?.code ?? 'chrome_failed', message: e?.message ?? 'Chrome did not start.' }) }

  /** The process ended after it had answered: on purpose (nothing to do) or by itself (the restart rule). */
  function afterRunning (e) {
    if (child !== e.c) return // an old process, already replaced or stopped on purpose
    child = null
    cdp = null
    if (!wanted) { set('stopped'); return }
    if (recent().length >= MAX_RESTARTS) { failedWith(fail('crash_loop', 'The dedicated browser stopped by itself several times in a minute, so it was not started again.')); say('browser: crash loop'); return }
    restarts.push(now())
    say('browser: stopped unexpectedly (' + (e.signal ?? e.code) + '), starting it again')
    try { onRestart() } catch (x) { /* idem */ }
    starting = bring({ restart: true }).catch(failedWith).finally(() => { starting = null })
  }

  return {
    /** Start it (or leave it running when the mode already fits; a different mode restarts it: headless and headed cannot be mixed in one process). Resolves to the protocol client. */
    async start ({ headed: wantHeaded = false } = {}) {
      if (starting !== null) await starting
      if (child !== null && cdp !== null && state === 'running') {
        if (wantHeaded === headed) return cdp
        await this.stop()
      }
      headed = wantHeaded
      wanted = true
      restarts = [] // an explicit start begins again: what stopped it before is not held against it
      starting = bring().catch((e) => { failedWith(e); throw e }).finally(() => { starting = null })
      return starting
    },
    async stop () {
      wanted = false
      const c = child
      child = null
      const client = cdp
      cdp = null
      if (c === null) { set('stopped'); return }
      const gone = new Promise((resolve) => c.once('exit', resolve))
      try { client?.end() } catch (e) { /* ended */ }
      try { c.kill('SIGTERM') } catch (e) { /* gone */ }
      const killer = setTimeout(() => { try { c.kill('SIGKILL') } catch (e) { /* gone */ } }, 4000)
      await Promise.race([gone, new Promise((r) => setTimeout(r, 6000))])
      clearTimeout(killer)
      set('stopped')
    },
    get cdp () { return state === 'running' ? cdp : null },
    get pid () { return child?.pid ?? null },
    status () { return { state, reason, headed: state === 'running' ? headed : false, path: chromePath, version: version?.product ?? null, restarts: recent().length, exits: exits.map((x) => ({ ...x })), dir } },
    get headed () { return headed }
  }
}
