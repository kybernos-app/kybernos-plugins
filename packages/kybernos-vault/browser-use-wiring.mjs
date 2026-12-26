// kybernos-vault — how the model's Browser Use is pointed at the dedicated browser (lot 4, probe section 1).
//
// DSH's Browser Use (`@deepseek-ai/dsh-browser-use`, driver `...-experimental-browser-use-playwright-mcp`) launches its own browser with `--isolated`: nothing survives it, and the
// `userDataDir` the Tools catalogue once wrote is not a field of the driver. Its `attach` mode is the seam: `mode: attach` + `endpoint: <WebSocket URL>` makes it drive an existing browser
// instead. Hands owns that browser and serves the URL (the relay: browser-relay.mjs), so the driver's row in the profile's `cordis.patch.yml` gets:
//
//     config:
//       mode: attach
//       endpoint: ws://127.0.0.1:<port>/<token>
//
// This file edits that row, as text (the file is DSH's own and hand-edited: a dated backup first, one atomic write, and a read-back before anything is written). It does what the Tools
// tab does for the on/off switch (`profile-patch.mjs` is the very same reader and writer as `kybernos-plugin/tools-patch.mjs`, kept byte-equal by test-browser-use-wiring.mjs), and nothing
// else: it never touches another row, and never uninstalls anything. DSH reloads the file by itself a few seconds after it is written: no restart, no engine patch.
//
//   planWiring(text, { endpoint, enable })   pure: the file's new text, or an error code
//   readWiring(text)                          pure: { mounted, mode, endpoint, disabled, owned }
//   currentProfile({ home, argv, env })       the profile DSH runs, the way kybernos-plugin finds it
//   wireBrowserUse({ endpoint, enable })      the whole thing on disk
//   unwireBrowserUse()                        switches the driver off again (the config is left as it is)
//   wiringSnapshot()                          host-only: state plus endpoint and ownership, for resume
import { chmodSync, existsSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { patchEntries, setSwitch, switchOf } from './profile-patch.mjs'

export const REGISTRY = '@deepseek-ai/dsh-browser-use'
export const DRIVER = '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'
/** Inside the driver's `config:` block: proves this attach row was wired by the Vault (an arbitrary hand-written attach row is never resumed). */
export const OWNED_MARK = '# kybernos-vault: owned relay'
/** What Kybernos Suite switches for Browser Use: the driver row; the registry row publishes nothing by itself. */
const TARGET = { names: [DRIVER], fallbackNames: [REGISTRY], ids: [] }

const endpointOk = (e) => typeof e === 'string' && /^wss?:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+\/[A-Za-z0-9_-]{16,}$/.test(e)
const indentOf = (l) => /^(\s*)/.exec(l)[1].length

/** The lines of the `config:` block of an entry: `{ at, from, to }` (indices into `lines`; `to` exclusive), or null. */
function configOf (lines, e) {
  const at = e.at.config
  if (at === undefined) return null
  const ci = indentOf(lines[at])
  let to = at + 1
  while (to <= e.end && (lines[to].trim() === '' || /^\s*#/.test(lines[to]) || indentOf(lines[to]) > ci)) to += 1
  while (to > at + 1 && (lines[to - 1].trim() === '' || /^\s*#/.test(lines[to - 1]))) to -= 1 // a comment or a blank line after the block is not the block
  return { at, from: at + 1, to }
}

/** `{ mounted, mode, endpoint, disabled, owned }`: what the file says now about the driver row. `owned` is true only with the Vault marker inside its config block. */
export function readWiring (text) {
  const lines = String(text ?? '').split('\n').map((l) => l.replace(/\r$/, ''))
  const entries = patchEntries(text)
  const row = entries.find((e) => e.fields.name === DRIVER)
  if (row === undefined) return { mounted: false, mode: null, endpoint: null, disabled: null, owned: false }
  const cfg = configOf(lines, row)
  const read = (k) => { if (cfg === null) return null; for (let i = cfg.from; i < cfg.to; i++) { const m = new RegExp('^\\s*' + k + ':\\s*(.*)$').exec(lines[i]); if (m) return m[1].replace(/\s+#.*$/, '').trim().replace(/^['"]|['"]$/g, '') } return null }
  const owned = cfg !== null && lines.slice(cfg.from, cfg.to).some((l) => l.trim() === OWNED_MARK)
  const sw = switchOf(text, TARGET)
  return { mounted: true, mode: read('mode'), endpoint: read('endpoint'), disabled: sw.can ? sw.disabled : null, owned }
}

const matchesExpect = (cur, expect) => expect === undefined || expect === null || ['mounted', 'mode', 'endpoint', 'disabled', 'owned']
  .every((k) => expect[k] === undefined || expect[k] === cur[k])

const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, '0'); return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) }

/**
 * The text of the file once the driver is attached to `endpoint` (and switched on when `enable`).
 * @returns {{ ok: true, changed: boolean, after: string, actions: string[] } | { ok: false, error: string, message: string }}
 */
export function planWiring (text, { endpoint, enable = true, now = new Date() } = {}) {
  if (!endpointOk(endpoint)) return { ok: false, error: 'bad_endpoint', message: 'The browser\'s address is not a local WebSocket address.' }
  const before = String(text ?? '')
  const cr = before.includes('\r\n') ? '\r' : ''
  const entries = patchEntries(before)
  const row = entries.find((e) => e.fields.name === DRIVER)
  const actions = []
  let after = before
  if (row === undefined) {
    // Not mounted yet (the package is installed): the same block kybernos-plugin writes, with the attach config.
    const hasRegistry = entries.some((e) => e.fields.name === REGISTRY)
    const block = ['', '# ── Browser Use for the dedicated browser — added ' + stamp(now) + ' by the Vault (Settings › Vault › Browser)',
      '# Rollback: restore cordis.patch.yml.bak-vault-browser-' + stamp(now) + ', then restart DSH.', '- insert:',
      ...(hasRegistry ? [] : ['    - id: browser-use', "      name: '" + REGISTRY + "'"]),
      '    - id: browser-use-playwright', "      name: '" + DRIVER + "'", '      config:', '        ' + OWNED_MARK, '        mode: attach', '        endpoint: ' + endpoint].join(cr + '\n') + cr + '\n'
    after = (before === '' ? '# Profile patch — written by the Vault.\n' : (before.endsWith('\n') ? before : before + '\n')) + block
    actions.push('mounted the driver, attached')
  } else {
    const lines = before.split('\n')
    const cfg = configOf(lines.map((l) => l.replace(/\r$/, '')), row)
    const ind = ' '.repeat(row.indent + 4)
    const keep = []
    if (cfg !== null) for (let i = cfg.from; i < cfg.to; i++) if (/^\s*toolCallTimeoutMs:/.test(lines[i])) keep.push(lines[i].replace(/\r$/, ''))
    const body = [ind + OWNED_MARK + cr, ind + 'mode: attach' + cr, ind + 'endpoint: ' + endpoint + cr, ...keep.map((k) => k + cr)]
    if (cfg !== null) lines.splice(cfg.from, cfg.to - cfg.from, ...body)
    else lines.splice(row.at.name + 1, 0, ' '.repeat(row.indent + 2) + 'config:' + cr, ...body)
    after = lines.join('\n')
    const was = readWiring(before)
    if (was.mode !== 'attach' || was.endpoint !== endpoint) actions.push(was.mode === 'attach' ? 'new endpoint' : 'config moved from ' + (was.mode ?? 'default') + ' to attach')
  }
  if (enable) {
    const sw = setSwitch(after, TARGET, false)
    if (sw.ok !== true) return { ok: false, error: sw.error === 'expression' ? 'disabled_expression' : 'self_check', message: sw.error === 'expression' ? 'The "disabled" line of Browser Use is an expression in the config file: only its owner can change it.' : 'The change could not be checked before writing it: nothing was written.' }
    if (sw.changed) { after = sw.after; actions.push('switched on') }
  }
  // Read back what is about to be written.
  const now2 = readWiring(after)
  if (now2.mounted !== true || now2.mode !== 'attach' || now2.endpoint !== endpoint || now2.owned !== true || (enable && now2.disabled === true)) return { ok: false, error: 'self_check', message: 'The change could not be checked before writing it: nothing was written.' }
  return { ok: true, changed: after !== before, after, actions }
}

// ── on disk ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const dshHome = (env) => env.DSH_HOME || join(homedir(), '.dsh')

/** The profile DSH runs: `--profile x` on the command line, else `DSH_PROFILE`, else `web`, else the first one. Only folders that exist count. */
export function currentProfile ({ home = dshHome(process.env), argv = process.argv, env = process.env, exists = existsSync, list } = {}) {
  const dir = join(home, 'profiles')
  const profiles = (list ?? (() => { try { return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'node_modules' && !d.name.startsWith('.')).map((d) => d.name).sort() } catch (e) { return [] } }))()
  const ok = (n) => typeof n === 'string' && /^[A-Za-z0-9._-]{1,64}$/.test(n) && profiles.includes(n)
  const i = argv.indexOf('--profile')
  if (i >= 0 && ok(argv[i + 1])) return { profile: argv[i + 1], dir: join(dir, argv[i + 1]) }
  for (const a of argv.slice(1)) if (typeof a === 'string' && !a.startsWith('-') && !/[\\/]/.test(a) && !/\.m?js$/.test(a) && a !== 'node' && ok(a)) return { profile: a, dir: join(dir, a) }
  if (ok(env.DSH_PROFILE)) return { profile: env.DSH_PROFILE, dir: join(dir, env.DSH_PROFILE) }
  if (ok('web')) return { profile: 'web', dir: join(dir, 'web') }
  return profiles.length > 0 ? { profile: profiles[0], dir: join(dir, profiles[0]) } : null
}

const driverInstalled = (profileDir) => existsSync(join(profileDir, 'node_modules', ...DRIVER.split('/'), 'package.json'))

function write (profileDir, plan, text, backupTag) {
  const path = join(profileDir, 'cordis.patch.yml')
  const backup = 'cordis.patch.yml.bak-vault-' + backupTag + '-' + stamp()
  const temp = path + '.tmp-' + process.pid + '-' + Date.now().toString(36)
  try {
    writeFileSync(join(profileDir, backup), text, 'utf8')
    let mode = null
    try { mode = statSync(path).mode & 0o777 } catch (e) { mode = null }
    writeFileSync(temp, plan.after, 'utf8')
    if (mode !== null) { try { chmodSync(temp, mode) } catch (e) { /* best effort */ } }
    renameSync(temp, path)
  } catch (e) {
    try { unlinkSync(temp) } catch (e2) { /* nothing to clean */ }
    return { ok: false, error: 'write_refused', message: 'The profile\'s config file could not be written: ' + String(e && e.message ? e.message : e).slice(0, 120) }
  }
  return { ok: true, backup, path }
}

/** Point the driver at `endpoint` and switch it on when `enable` (otherwise leave the switch as it is). An optional `expect` makes the write compare-and-swap on the current wiring.
 *  `{ ok, changed, profile, path, backup?, actions }` or `{ ok: false, error, message }`. Nothing is written when nothing changes or `expect` does not match. */
export function wireBrowserUse ({ endpoint, enable = true, expect, home, profile: asked, argv, env } = {}) {
  const cur = currentProfile({ ...(home === undefined ? {} : { home }), ...(argv === undefined ? {} : { argv }), ...(env === undefined ? {} : { env }) })
  const found = asked !== undefined ? { profile: asked, dir: join(home ?? dshHome(process.env), 'profiles', asked) } : cur
  if (found === null || !existsSync(found.dir)) return { ok: false, error: 'no_profile', message: 'No DSH profile was found to change.' }
  if (!driverInstalled(found.dir)) return { ok: false, error: 'not_installed', message: 'Browser Use is not installed in this profile. Install it from Kybernos Suite first.' }
  const path = join(found.dir, 'cordis.patch.yml')
  let text = ''
  try { text = existsSync(path) ? readFileSync(path, 'utf8') : '' } catch (e) { return { ok: false, error: 'unreadable', message: 'The profile\'s config file could not be read.' } }
  if (!matchesExpect(readWiring(text), expect)) return { ok: false, error: 'changed', message: 'The profile changed meanwhile; nothing was written.' }
  const plan = planWiring(text, { endpoint, enable })
  if (plan.ok !== true) return plan
  if (!plan.changed) return { ok: true, changed: false, profile: found.profile, path, actions: [] }
  const w = write(found.dir, plan, text, 'browser')
  return w.ok ? { ok: true, changed: true, profile: found.profile, path, backup: w.backup, actions: plan.actions } : w
}

/** Switch the driver off again (the row and its config stay): Browser Use costs the model tokens in every turn, so it is on only while it is needed.
 *  An optional `expect` makes the write compare-and-swap on the current wiring. */
export function unwireBrowserUse ({ expect, home, argv, env } = {}) {
  const found = currentProfile({ ...(home === undefined ? {} : { home }), ...(argv === undefined ? {} : { argv }), ...(env === undefined ? {} : { env }) })
  if (found === null) return { ok: false, error: 'no_profile', message: 'No DSH profile was found to change.' }
  const path = join(found.dir, 'cordis.patch.yml')
  let text
  try { text = readFileSync(path, 'utf8') } catch (e) { return { ok: false, error: 'unreadable', message: 'The profile\'s config file could not be read.' } }
  if (!matchesExpect(readWiring(text), expect)) return { ok: false, error: 'changed', message: 'The profile changed meanwhile; nothing was written.' }
  const sw = setSwitch(text, TARGET, true)
  if (sw.ok !== true) return { ok: false, error: sw.error === 'no-row' ? 'not_mounted' : 'self_check', message: sw.error === 'no-row' ? 'Browser Use is not mounted in this profile.' : 'The change could not be checked before writing it: nothing was written.' }
  if (!sw.changed) return { ok: true, changed: false, profile: found.profile, path }
  const w = write(found.dir, { after: sw.after }, text, 'browser-off')
  return w.ok ? { ok: true, changed: true, profile: found.profile, path, backup: w.backup } : w
}

/** What the profile says about Browser Use now, for the page: `{ ok, profile, installed, mounted, mode, attached, disabled, owned }`. Never writes and never returns the relay address. */
export function wiringState ({ home, argv, env } = {}) {
  const found = currentProfile({ ...(home === undefined ? {} : { home }), ...(argv === undefined ? {} : { argv }), ...(env === undefined ? {} : { env }) })
  if (found === null) return { ok: false, error: 'no_profile' }
  let text = ''
  try { text = readFileSync(join(found.dir, 'cordis.patch.yml'), 'utf8') } catch (e) { text = '' }
  const w = readWiring(text)
  return { ok: true, profile: found.profile, installed: driverInstalled(found.dir), mounted: w.mounted, mode: w.mode, attached: w.mode === 'attach', disabled: w.disabled, owned: w.owned === true }
}

/** Host-only snapshot for resume: wiringState plus the relay endpoint (never send this object to the page). */
export function wiringSnapshot ({ home, argv, env } = {}) {
  const found = currentProfile({ ...(home === undefined ? {} : { home }), ...(argv === undefined ? {} : { argv }), ...(env === undefined ? {} : { env }) })
  if (found === null) return { ok: false, error: 'no_profile' }
  let text = ''
  try { text = readFileSync(join(found.dir, 'cordis.patch.yml'), 'utf8') } catch (e) { return { ok: false, error: 'unreadable' } }
  const w = readWiring(text)
  return { ok: true, profile: found.profile, installed: driverInstalled(found.dir), mounted: w.mounted, mode: w.mode, attached: w.mode === 'attach', endpoint: w.endpoint, disabled: w.disabled, owned: w.owned === true }
}
