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

const QUICK_EXIT_MS = 4000 // a Chrome that ends this soon after its start did not get the profile (another process holds it) or cannot run here
const RESTART_WINDOW_MS = 60_000
const MAX_RESTARTS = 3

/**
 * `dir`: the user data dir (created 0700). `exe`: the Chrome to run (default: `findChrome()`). `proxy`: `() => 'host:port'` or a string, read at each start. `spawnFn`, `now`: tests.
 * `wrap(transport)`: gives Hands' protocol client the transport it should use (the relay's). States: `stopped`, `starting`, `running`, `failed` (with `reason`).
 * Events: `onChange(state)`, `onGone()` (the process ended, on purpose or not: whoever held its pipe lets go), `onRestart()` (a crash is being restarted: the protocol client will be a new one).
 */
export function createSupervisor ({ dir, exe, proxy, extra = [], find = findChrome, spawnFn = spawn, now = () => Date.now(), wrap = (t) => t, onChange = () => {}, onRestart = () => {}, onGone = () => {}, log = () => {} }) {
  let child = null
  let cdp = null
  let state = 'stopped'
  let reason = null
  let headed = false
  let startedAt = 0
  let wanted = false // the owner's (or the task's) wish: running. A crash while wanted restarts it.
  let restarts = []
  let starting = null
  let version = null
  let chromePath = exe ?? null

  const set = (s, why = null) => { state = s; reason = why; try { onChange(s, why) } catch (e) { /* a listener is never worth a crash */ } }

  async function launch () {
    const path = chromePath ?? find()
    if (path === null) throw fail('no_chrome', 'No Chrome was found on this computer. Install Google Chrome (or set KYBERNOS_CHROME to the program), then try again.')
    chromePath = path
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    try { chmodSync(dir, 0o700) } catch (e) { /* a folder we do not own: Chrome will say so */ }
    const args = chromeArgs({ dir, headed, proxy: typeof proxy === 'function' ? proxy() : proxy, extra })
    set('starting')
    const c = spawnFn(path, args, { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], env: chromeEnv(), detached: false })
    child = c
    startedAt = now()
    let errText = ''
    c.stderr?.on('data', (d) => { if (errText.length < 4000) errText += d.toString('utf8') })
    const client = new Cdp(wrap(pipeTransport(c))) // `wrap`: the relay sits between the pipe and Hands' client (browser-relay.mjs)
    cdp = client
    c.once('exit', (code, signal) => onExit(c, client, code, signal, errText))
    c.once('error', (e) => onExit(c, client, null, null, String(e && e.message ? e.message : e)))
    try {
      version = await client.send('Browser.getVersion', {}, undefined, 15_000)
    } catch (e) {
      if (state === 'failed') throw fail(reason?.code ?? 'chrome_failed', reason?.message ?? 'Chrome did not start.')
      throw fail('chrome_failed', 'Chrome did not answer.')
    }
    set('running')
    return client
  }

  function onExit (c, client, code, signal, errText) {
    client.end()
    if (child === c) { try { onGone() } catch (e) { /* a listener is never worth a crash */ } }
    if (child !== c) return // an old process, already replaced or stopped on purpose
    child = null
    cdp = null
    if (!wanted) { set('stopped'); return }
    const quick = now() - startedAt < QUICK_EXIT_MS
    if (quick && /already running|process_singleton|profile.*in use|ProcessSingleton/i.test(errText + ' ')) { wanted = false; set('failed', { code: 'profile_in_use', message: 'Another Chrome already uses the dedicated browser folder. Close it, or stop the other Kybernos session.' }); return }
    restarts = restarts.filter((t) => now() - t < RESTART_WINDOW_MS)
    if (quick && code === 21) { wanted = false; set('failed', { code: 'profile_in_use', message: 'Another Chrome already uses the dedicated browser folder. Close it, or stop the other Kybernos session.' }); return }
    if (restarts.length >= MAX_RESTARTS) { wanted = false; set('failed', { code: 'crash_loop', message: 'The dedicated browser stopped by itself several times in a minute, so it was not started again.' }); log('browser: crash loop'); return }
    restarts.push(now())
    log('browser: stopped unexpectedly (' + (signal ?? code) + '), starting it again')
    try { onRestart() } catch (e) { /* idem */ }
    starting = launch().catch((e) => { wanted = false; set('failed', { code: e.code ?? 'chrome_failed', message: e.message }) }).finally(() => { starting = null })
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
      starting = launch().catch((e) => { wanted = false; if (state !== 'failed') set('failed', { code: e.code ?? 'chrome_failed', message: e.message }); throw e }).finally(() => { starting = null })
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
    status () { return { state, reason, headed: state === 'running' ? headed : false, path: chromePath, version: version?.product ?? null, restarts: restarts.length, dir } },
    get headed () { return headed }
  }
}
