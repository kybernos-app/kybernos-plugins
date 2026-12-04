// Lot 4, sub-step 1: the dedicated Chrome of Hands. Path discovery and the command line (pure), then — when a Chrome is installed — a real one over the pipe:
// it starts headless on a folder of its own, no TCP port exists, a second one on the same folder is reported as `profile_in_use`, a crash is restarted, stop ends the process.
//   node packages/kybernos-vault/test-browser-chrome.mjs
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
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
