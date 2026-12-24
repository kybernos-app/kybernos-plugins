// Lot 4, sub-step 1: the dedicated Chrome of Hands. Path discovery and the command line (pure), then — when a Chrome is installed — a real one over the pipe:
// it starts headless on a folder of its own, no TCP port exists, a second one on the same folder is reported as `profile_in_use`, a crash is restarted, stop ends the process.
//   node packages/kybernos-vault/test-browser-chrome.mjs
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { chromeArgs, chromeCandidates, chromeEnv, createSupervisor, findChrome } from './browser-chrome.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}
const code = async (p) => { try { await p; return null } catch (e) { return e.code ?? 'error' } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

console.log('path discovery')
{
  const mac = chromeCandidates({ platform: 'darwin', env: {}, home: '/Users/x' })
  ok('macOS: the system Chrome first, then the user\'s Applications folder', mac[0] === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' && mac.includes('/Users/x/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), mac.slice(0, 3))
  const lin = chromeCandidates({ platform: 'linux', env: { PATH: '/usr/local/bin:/usr/bin' }, home: '/home/x' })
  ok('Linux: names on the PATH, then the usual places', lin.includes('/usr/bin/google-chrome') && lin.includes('/usr/local/bin/chromium') && lin.includes('/snap/bin/chromium'), lin.slice(0, 4))
  ok('KYBERNOS_CHROME comes first on every platform', chromeCandidates({ platform: 'linux', env: { KYBERNOS_CHROME: '/opt/mine/chrome', PATH: '' } })[0] === '/opt/mine/chrome' && chromeCandidates({ platform: 'darwin', env: { KYBERNOS_CHROME: '/x' } })[0] === '/x')
  ok('the first candidate that exists wins; none is null', findChrome({ platform: 'linux', env: { PATH: '/a' }, exists: (p) => p === '/usr/bin/chromium' }) === '/usr/bin/chromium' && findChrome({ platform: 'linux', env: { PATH: '' }, exists: () => false }) === null)
  ok('Windows has its own places', chromeCandidates({ platform: 'win32', env: { PROGRAMFILES: 'C:\\P' } }).some((p) => /chrome\.exe$/.test(p)))
}

console.log('the command line')
{
  const a = chromeArgs({ dir: '/d', headed: false, proxy: '127.0.0.1:9' })
  ok('a pipe, never a port', a.includes('--remote-debugging-pipe') && !a.some((x) => /remote-debugging-port/.test(x)))
  ok('its own profile folder, no sync, no background traffic, no password manager', a.includes('--user-data-dir=/d') && a.includes('--disable-sync') && a.includes('--disable-background-networking') && a.includes('--password-store=basic') && a.includes('--use-mock-keychain'))
  ok('everything goes through Hands\' proxy, loopback included, and WebRTC has no direct UDP', a.includes('--proxy-server=http://127.0.0.1:9') && a.includes('--proxy-bypass-list=<-loopback>') && a.includes('--force-webrtc-ip-handling-policy=disable_non_proxied_udp'))
  ok('headless by default, headed on request', a.includes('--headless=new') && !chromeArgs({ dir: '/d', headed: true }).includes('--headless=new'))
  ok('without a proxy there is no proxy flag (the supervisor alone)', !chromeArgs({ dir: '/d' }).some((x) => /proxy/.test(x)))
  ok('a folder is required', (() => { try { chromeArgs({}); return false } catch (e) { return e.code === 'bad_params' } })())
  const env = chromeEnv({ PATH: '/bin', HOME: '/h', DISPLAY: ':0', KYBERNOS_VAULT_KEY: 'k', ANTHROPIC_API_KEY: 'sk', NODE_OPTIONS: '--x' })
  ok('Chrome gets a scrubbed environment: no key, no token, no node option', env.PATH === '/bin' && env.DISPLAY === ':0' && env.KYBERNOS_VAULT_KEY === undefined && env.ANTHROPIC_API_KEY === undefined && env.NODE_OPTIONS === undefined, Object.keys(env))
}

// ── the supervisor over a FAKE Chrome: what a loaded machine does at random is scripted here, so it is the same every time ────────────────
console.log('the supervisor over a fake Chrome (deterministic)')
{
  let clock = 0
  let pidN = 1000
  const spawned = []
  /** `script` is one of 'serve', 'singleton' (exit 21 with Chrome's own words), 'singleton-slow' (the same, after 10 s of fake time), 'die' (exit at once, signal SIGKILL). */
  const fakeSpawn = (script) => () => {
    const kind = typeof script === 'function' ? script(spawned.length) : script
    const c = new EventEmitter()
    c.stdio = [null, null, new PassThrough(), new PassThrough(), new PassThrough()]
    c.stderr = c.stdio[2]
    c.pid = ++pidN
    c.killed = false
    c.kill = (sig) => { if (c.killed) return; c.killed = true; setImmediate(() => c.emit('exit', null, sig)) }
    spawned.push({ kind, child: c })
    let buf = ''
    if (kind === 'serve') {
      c.stdio[3].on('data', (d) => {
        buf += d.toString('utf8')
        let i
        while ((i = buf.indexOf('\0')) >= 0) {
          const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1)
          c.stdio[4].write(JSON.stringify({ id: m.id, result: { product: 'Fake/1' } }) + '\0')
        }
      })
    } else if (kind === 'socket-denied') {
      setTimeout(() => { c.stderr.write('[ERROR:process_singleton_posix.cc] Failed to create socket directory.\nFailed to create a ProcessSingleton for your profile directory.\n'); c.emit('exit', 21, null) }, 5)
    } else if (kind === 'singleton' || kind === 'singleton-slow') {
      setTimeout(() => { if (kind === 'singleton-slow') clock += 10_000; c.stderr.write('[ERROR:process_singleton_posix.cc] Failed to create a ProcessSingleton for your profile directory.\n'); c.emit('exit', 21, null) }, 5)
    } else if (kind === 'die') {
      setTimeout(() => c.emit('exit', null, 'SIGKILL'), 5)
    }
    return c
  }
  const make = (script, extra = {}) => createSupervisor({ dir: join(tmpdir(), 'kbc-fake-' + Math.random().toString(36).slice(2)), exe: '/fake/chrome', spawnFn: fakeSpawn(script), now: () => clock, retryDelayMs: 5, ...extra })
  const settle = async (pred, ms = 3000) => { for (let t = 0; t < ms && !pred(); t += 10) await sleep(10); return pred() }

  // 1. the race the real machine showed: a crash, an immediate restart, and the dying Chrome still holds the profile lock
  {
    spawned.length = 0
    let restarts = 0
    const sup = make((n) => (n === 0 ? 'serve' : n <= 2 ? 'singleton' : 'serve'), { onRestart: () => { restarts += 1 } })
    await sup.start()
    spawned[0].child.emit('exit', null, 'SIGKILL') // the crash
    ok('a restart that meets the dying Chrome\'s profile lock tries again instead of giving up', await settle(() => sup.status().state === 'running' && spawned.length === 4), { s: sup.status(), n: spawned.length })
    ok('it counts as ONE restart', restarts === 1 && sup.status().restarts === 1, { restarts, s: sup.status() })
    await sup.stop()
  }
  // 2. a lock that never goes away is still profile_in_use, after a few tries (another Chrome really holds the folder)
  {
    spawned.length = 0
    const sup = make('singleton')
    const c = await code(sup.start())
    ok('a profile that stays locked ends as profile_in_use, after a few tries and no more', c === 'profile_in_use' && sup.status().state === 'failed' && spawned.length >= 2 && spawned.length <= 5, { c, n: spawned.length })
    ok('and it is not a crash loop: nothing counted as a restart', sup.status().restarts === 0)
  }
  {
    spawned.length = 0
    const sup = make('socket-denied')
    const c = await code(sup.start())
    ok('a denied socket directory is not a profile lock and is not retried', c === 'chrome_failed' && spawned.length === 1)
  }
  // 3. a slow machine: the lock message comes after 10 s, still not a « crash »
  {
    spawned.length = 0
    const sup = make('singleton-slow')
    const c = await code(sup.start())
    ok('a slow lock failure is still profile_in_use, not a crash loop', c === 'profile_in_use' && sup.status().reason?.code === 'profile_in_use', { c, s: sup.status() })
  }
  // 4. the counter: a loop ends as failed; an explicit start begins again from zero; a stable minute forgets old restarts
  {
    spawned.length = 0
    clock = 0
    const sup = make((n) => (n === 0 ? 'serve' : n <= 3 ? 'die' : 'serve'))
    await sup.start()
    spawned[0].child.emit('exit', null, 'SIGKILL') // the first crash; its restarts die at once, three times
    await settle(() => sup.status().state === 'failed')
    ok('three quick deaths in a minute end as crash_loop and the counter says 3', sup.status().state === 'failed' && sup.status().reason?.code === 'crash_loop' && sup.status().restarts === 3, { s: sup.status() })
    ok('the last exits are kept for the owner: how it ended, after how long', Array.isArray(sup.status().exits) && sup.status().exits.length >= 3 && sup.status().exits.every((x) => x.signal === 'SIGKILL' && Number.isFinite(x.upMs) && Number.isFinite(x.at)), sup.status().exits)
    await sup.start()
    ok('an explicit start begins again: running, and the counter is back to 0', sup.status().state === 'running' && sup.status().restarts === 0, sup.status())
    spawned.at(-1).child.emit('exit', null, 'SIGKILL')
    await settle(() => spawned.length >= 6 && sup.status().state === 'running')
    ok('(the restart answered)', sup.status().state === 'running', sup.status())
    ok('one crash after that is one restart', sup.status().restarts === 1, sup.status())
    clock += 61_000
    ok('a stable minute later the old restart no longer counts', sup.status().restarts === 0, sup.status())
    await sup.stop()
  }
  // 5. the record of exits is short, and holds no more than a line of Chrome\'s own words
  {
    spawned.length = 0
    const sup = make((n) => (n < 12 ? 'die' : 'serve'))
    await code(sup.start())
    await settle(() => sup.status().state === 'failed')
    await sup.start().catch(() => {}); await sup.start().catch(() => {})
    ok('no more than five exits are kept', sup.status().exits.length <= 5, sup.status().exits.length)
  }
}

console.log('no Chrome: a plain refusal')
{
  const dir = mkdtempSync(join(tmpdir(), 'kbc-'))
  const sup = createSupervisor({ dir: join(dir, 'p'), find: () => null })
  ok('start() says no_chrome, in plain words, and the state is failed', (await code(sup.start())) === 'no_chrome' && sup.status().state === 'failed' && /Install Google Chrome/.test(sup.status().reason.message))
  const sup2 = createSupervisor({ dir: join(dir, 'p2'), exe: '/nonexistent/chrome-x' })
  const c = await code(sup2.start())
  ok('a Chrome path that cannot run ends in a failed state, not a hang', c !== null && sup2.status().state === 'failed', { c, s: sup2.status() })
  rmSync(dir, { recursive: true, force: true })
}

const chrome = findChrome()
if (chrome === null) {
  console.log('SKIPPED: no Chrome installed on this machine: the real-browser part of test-browser-chrome.mjs did not run')
} else {
  console.log('a real Chrome over the pipe')
  const dir = mkdtempSync(join(tmpdir(), 'kbc-'))
  const profile = join(dir, 'profile')
  const states = []
  let restarted = 0
  const sup = createSupervisor({ dir: profile, onChange: (s) => states.push(s), onRestart: () => { restarted += 1 } })
  try {
    const cdp = await sup.start()
    const st = sup.status()
    ok('it starts headless on the folder given', st.state === 'running' && st.headed === false && /Chrome|Chromium|Edg/.test(st.version ?? ''), st)
    ok('the protocol works over the pipe', (await cdp.send('Browser.getVersion')).product === st.version)
    ok('the profile folder is mode 0700', (await import('node:fs')).statSync(profile).mode % 0o1000 === 0o700)
    const pid = sup.pid
    const lsof = (() => { try { return execFileSync('lsof', ['-nP', '-a', '-p', String(pid), '-i', 'TCP', '-sTCP:LISTEN'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch (e) { return String(e.stdout ?? '') } })()
    ok('the browser process listens on no TCP port', lsof.trim() === '', lsof)
    ok('start() again is the same browser, not a second one', (await sup.start()) === cdp && sup.pid === pid)

    const second = createSupervisor({ dir: profile })
    const why = await code(second.start())
    ok('a second Chrome on the same folder is reported as profile_in_use', why === 'profile_in_use' && second.status().state === 'failed', { why, s: second.status() })
    await second.stop()
    ok('the first one is untouched by the failed second', sup.status().state === 'running' && (await sup.cdp.send('Browser.getVersion')).product === st.version)

    process.kill(pid, 'SIGKILL')
    for (let i = 0; i < 60 && !(sup.status().state === 'running' && sup.pid !== pid && sup.pid !== null); i++) await sleep(250)
    ok('a crash is restarted, and whoever held the old connection is told', sup.status().state === 'running' && sup.pid !== pid && restarted === 1, { s: sup.status(), restarted })
    ok('the restarted browser answers', (await sup.cdp.send('Browser.getVersion')).product === st.version)

    const pid2 = sup.pid
    await sup.stop()
    let alive = true
    try { process.kill(pid2, 0) } catch (e) { alive = false }
    ok('stop() ends the process and the state is stopped', !alive && sup.status().state === 'stopped' && sup.cdp === null)
    ok('a stop on purpose is not restarted', (await sleep(1500), sup.status().state === 'stopped'))
    ok('it keeps the cookies folder after a stop (only "forget" removes it)', readdirSync(profile).length > 0)
  } catch (e) {
    ok('the real browser part ran without an error', false, String(e && e.stack ? e.stack : e))
  } finally {
    await sup.stop().catch(() => {})
    rmSync(dir, { recursive: true, force: true })
  }

  console.log('a crash loop is not restarted for ever')
  {
    const d2 = mkdtempSync(join(tmpdir(), 'kbc-'))
    const s2 = createSupervisor({ dir: join(d2, 'p') })
    try {
      await s2.start()
      for (let n = 0; n < 5 && s2.status().state !== 'failed'; n++) {
        const p = s2.pid
        if (p !== null) { try { process.kill(p, 'SIGKILL') } catch (e) { /* gone */ } }
        for (let i = 0; i < 40; i++) { await sleep(250); if (s2.status().state === 'failed' || (s2.status().state === 'running' && s2.pid !== p)) break }
      }
      ok('after three restarts in a minute it stays failed with crash_loop', s2.status().state === 'failed' && s2.status().reason?.code === 'crash_loop', s2.status())
    } finally { await s2.stop().catch(() => {}); rmSync(d2, { recursive: true, force: true }) }
  }
}

console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
