#!/usr/bin/env node
// Kaby's browser and screen on a cloud computer (step 5, 2026-12-11): a virtual screen (Xvfb, with a small window manager), a browser Kaby drives (Chromium, through Playwright
// MCP) and the desktop driver that lets it see and use the whole screen (Cua Driver, through its MCP server), Firefox included. Run by post-claim.sh, as `node`, beside the reporter.
//
// The platform says whether they may run: `screen` in every answer about the computer itself (false when the person's team keeps them from a member's own computer). The reporter
// writes that word to SCREEN_FILE (reporter.mjs, noteScreen); this program follows it:
//   on   the screen is started, and the four rows that mount the browser and the desktop driver are written into the profile (between two markers: a hot reload of DSH);
//   off  the rows are taken out of the profile first (Kaby loses the tools), then the screen and every program on it are stopped.
// No word yet (the first answer has not come) is off: nothing is shown before the platform said yes. KYBERNOS_SCREEN=off holds it off whatever the platform says.
// This is the platform's policy, kept by the computer, not a wall: the agent runs as the same user and could start a screen of its own (ADR 0052 § 11: the VM is the boundary).
//
//   node screen.mjs            the supervisor (loops)
//   node screen.mjs block      prints the rows it writes when the screen is on (for a look)
//   node screen.mjs strip      takes the rows out of the profile and returns (post-claim.sh, before DSH starts: a screen of a past boot is not mounted before the platform says so)
import { spawn } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const DISPLAY = process.env.KYBERNOS_DISPLAY || ':99'
export const SCREEN_FILE = process.env.KYBERNOS_SCREEN_FILE || '/tmp/kybernos-computer/screen.json'
export const SIZE = process.env.KYBERNOS_SCREEN_SIZE || '1440x900x24'
export const BEGIN = '# kybernos-screen:begin'
export const END = '# kybernos-screen:end'
const CHROMIUM = process.env.KYBERNOS_CHROMIUM || '/usr/bin/chromium'
const CUA = process.env.KYBERNOS_CUA_DRIVER || '/usr/local/bin/cua-driver'
const POLL_MS = Number(process.env.KYBERNOS_SCREEN_POLL_MS || 3000)
const log = (line) => console.log('[screen] ' + line)

/** What the platform said last, read at every round: true only for a fresh, readable « yes ». */
export function wanted (file = SCREEN_FILE, env = process.env) {
  if (String(env.KYBERNOS_SCREEN || '').toLowerCase() === 'off') return false
  try { return JSON.parse(readFileSync(file, 'utf8')).screen === true } catch (e) { return false }
}

/** The rows that mount the browser and the desktop driver. The profile folder of the browser is on the volume: a site Kaby signed in to stays signed in after a restart. */
export function block (home) {
  const q = (v) => "'" + String(v).replace(/'/g, "''") + "'"
  return [
    BEGIN,
    '# Written by services/computer-image/screen.mjs while the platform allows the screen; taken out when it does not.',
    '- insert:',
    '    - id: browser-use',
    "      name: '@deepseek-ai/dsh-browser-use'",
    '    - id: browser-use-playwright',
    "      name: '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'",
    '      config:',
    '        mode: launch',
    '        headless: false',
    '        executablePath: ' + q(CHROMIUM),
    '        userDataDir: ' + q(join(home, 'kybernos', 'browser-profile')),
    '    - id: computer-use',
    "      name: '@deepseek-ai/dsh-computer-use'",
    '    - id: computer-use-cua-mcp',
    "      name: '@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp'",
    '      config:',
    '        command: ' + q(CUA),
    '        args: [mcp]',
    END
  ].join('\n')
}

/** The profile's patch with the screen's rows put in (on) or taken out (off). Everything else of the file is kept as it is. */
export function withBlock (text, on, home) {
  const lines = String(text || '').split('\n')
  const out = []
  let skip = false
  for (const line of lines) {
    if (line === BEGIN) { skip = true; continue }
    if (line === END) { skip = false; continue }
    if (!skip) out.push(line)
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop()
  // A lone `[]` (an empty profile's patch) cannot sit before list items.
  const kept = out.filter((l) => l.trim() !== '[]')
  const body = on ? [...kept, block(home)] : (kept.length === 0 ? ['[]'] : kept)
  return body.join('\n') + '\n'
}

/** The engine packages the rows name, installed by the image in a folder of their own (Dockerfile). */
export const PACKAGES = ['dsh-browser-use', 'dsh-experimental-browser-use-playwright-mcp', 'dsh-computer-use', 'dsh-experimental-computer-use-cua-driver-mcp']
export const PACKAGES_DIR = process.env.KYBERNOS_SCREEN_PACKAGES || '/opt/kybernos-screen/node_modules'
/** Links each package into the profile's node_modules where DSH looks for a row's name, unless something is there already (the person's own install is left alone). */
export function linkPackages (profileDir, from = PACKAGES_DIR) {
  const linked = []
  for (const name of PACKAGES) {
    const src = join(from, '@deepseek-ai', name)
    const dst = join(profileDir, 'node_modules', '@deepseek-ai', name)
    let there = true
    try { lstatSync(dst) } catch (e) { there = false }
    if (there || !existsSync(src)) continue
    try { mkdirSync(join(profileDir, 'node_modules', '@deepseek-ai'), { recursive: true }); symlinkSync(src, dst); linked.push(name) } catch (e) { /* the row then fails to load and DSH skips it */ }
  }
  return linked
}

/** Writes the patch only when it changes (a change is a hot reload of DSH). Returns whether it wrote. */
export function writePatch (file, on, home) {
  let before = ''
  try { before = readFileSync(file, 'utf8') } catch (e) { if (!on) return false }
  const after = withBlock(before, on, home)
  if (after === before) return false
  writeFileSync(file + '.kb-tmp', after)
  renameSync(file + '.kb-tmp', file)
  return true
}

// ── the screen itself: Xvfb, a window manager, a session bus for the accessibility tree ──────────────────────────────
const kids = []
const start = (cmd, args, env) => {
  const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, DISPLAY, ...env } })
  child.on('error', (e) => log(cmd + ' did not start: ' + e.message))
  kids.push(child)
  return child
}
const xUp = () => new Promise((resolve) => {
  const probe = spawn('xdpyinfo', ['-display', DISPLAY], { stdio: 'ignore' })
  probe.on('error', () => resolve(false))
  probe.on('exit', (code) => resolve(code === 0))
})
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function screenOn () {
  const n = DISPLAY.replace(/^:/, '').split('.')[0]
  // A lock left by a screen of this boot that died: removed, or Xvfb refuses the display.
  if (!(await xUp())) { try { (await import('node:fs')).rmSync('/tmp/.X' + n + '-lock', { force: true }) } catch (e) { /* none */ } }
  if (!(await xUp())) start('Xvfb', [DISPLAY, '-screen', '0', SIZE, '-nolisten', 'tcp', '-ac'])
  for (let i = 0; i < 50 && !(await xUp()); i += 1) await sleep(200)
  if (!(await xUp())) { log('the virtual screen did not come up'); return false }
  start('dbus-daemon', ['--session', '--address=unix:path=/tmp/kybernos-computer/bus', '--nofork', '--nopidfile'])
  start('openbox', [], { DBUS_SESSION_BUS_ADDRESS: 'unix:path=/tmp/kybernos-computer/bus' })
  log('screen ' + DISPLAY + ' (' + SIZE + ') is up')
  return true
}
function screenOff () {
  while (kids.length > 0) { const k = kids.pop(); try { k.kill('SIGTERM') } catch (e) { /* gone */ } }
  // The browsers Kaby opened on it, by name: they are this user's and only ever run on this screen.
  for (const name of ['chromium', 'firefox-esr', 'Xvfb']) { try { spawn('pkill', ['-u', String(process.getuid()), '-x', name], { stdio: 'ignore' }).on('error', () => {}) } catch (e) { /* none */ } }
  log('screen off')
}

async function main () {
  const home = process.env.DSH_HOME || '/data/dsh'
  const patch = join(home, 'profiles', 'web', 'cordis.patch.yml')
  mkdirSync('/tmp/kybernos-computer', { recursive: true })
  let on = null
  for (;;) {
    const want = wanted()
    if (want !== on) {
      if (want) {
        const up = await screenOn()
        if (up) linkPackages(join(home, 'profiles', 'web'))
        if (up && existsSync(patch) && writePatch(patch, true, home)) log('Kaby has the browser and the screen (profile reloads)')
        on = up ? true : null
      } else {
        // The tools go first, then the screen: Kaby is never left with a tool on a screen that is gone.
        if (writePatch(patch, false, home)) log('the browser and the screen are taken from Kaby (profile reloads)')
        if (on === true) screenOff()
        on = false
      }
    }
    await sleep(POLL_MS)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const home = process.env.DSH_HOME || '/data/dsh'
  if (process.argv[2] === 'block') console.log(block(home))
  else if (process.argv[2] === 'strip') { try { writePatch(join(home, 'profiles', 'web', 'cordis.patch.yml'), false, home) } catch (e) { log('the profile could not be read: ' + e.message) } }
  else {
    const stop = () => { screenOff(); process.exit(0) }
    process.on('SIGTERM', stop)
    process.on('SIGINT', stop)
    main().catch((e) => { log('stopped: ' + String((e && e.message) || e)); process.exit(0) })
  }
}
