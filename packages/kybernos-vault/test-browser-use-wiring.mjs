// Lot 4, sub-step 5: how the model's Browser Use is pointed at the dedicated browser (browser-use-wiring.mjs): the text edit of the profile's config (launch -> attach, the on/off
// switch, a new endpoint), on a file shaped like the owner's real one, then on disk with a dated backup. Nothing here touches ~/.dsh.
//   node packages/kybernos-vault/test-browser-use-wiring.mjs
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DRIVER, OWNED_MARK, REGISTRY, currentProfile, planWiring, readWiring, unwireBrowserUse, wireBrowserUse, wiringSnapshot, wiringState } from './browser-use-wiring.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail).slice(0, 500)))
  if (!cond) failed += 1
}
const URL1 = 'ws://127.0.0.1:41234/AbCdEfGhIjKlMnOpQrStUvWx'
const URL2 = 'ws://127.0.0.1:50999/ZyXwVuTsRqPoNmLkJiHgFeDc'

// Shaped like the real profile: a registry row and a driver row with the old « launch » config in an insert list, other rows around it, and a « light mode » entry elsewhere that
// switches the driver off (`- id: …` + `disabled: true`).
const REAL = `# Profile patch
- insert:
    - id: computer-use
      name: '@deepseek-ai/dsh-computer-use'
    # \`browserUse\` = registry with one driver at a time.
    - id: browser-use
      name: '${REGISTRY}'
    - id: browser-use-playwright
      name: '${DRIVER}'
      config:
        mode: launch
        headless: false
        executablePath: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome

# ── light mode ──
- id: computer-use-cua-native
  disabled: true
- id: browser-use-playwright
  disabled: true
- id: kybernos-atlas
  disabled: true
`

console.log('launch becomes attach, and the driver is switched on')
{
  const p = planWiring(REAL, { endpoint: URL1 })
  ok('the plan is ok and changes the file', p.ok === true && p.changed === true && p.actions.length === 2, p)
  const w = readWiring(p.after)
  ok('the driver is attached to the endpoint and no longer disabled', w.mounted && w.mode === 'attach' && w.endpoint === URL1 && w.disabled === false, w)
  ok('the old launch settings are gone (the isolated launch, the browser path)', !/mode: launch|headless|executablePath|Google Chrome/.test(p.after))
  const keepLines = REAL.split('\n').filter((l) => !/mode: launch|headless: false|executablePath|id: browser-use-playwright$|^\s*disabled: true$/.test(l))
  ok('every other row is untouched (the other disabled rows are still there)', p.after.includes('- id: computer-use-cua-native\n  disabled: true') && p.after.includes('- id: kybernos-atlas\n  disabled: true') && p.after.includes("name: '@deepseek-ai/dsh-computer-use'") && keepLines.every((l) => p.after.includes(l)))
  ok('the « light mode » entry of the driver was removed whole (it held nothing else)', !/- id: browser-use-playwright\n  disabled/.test(p.after) && (p.after.match(/id: browser-use-playwright/g) ?? []).length === 1)
  const again = planWiring(p.after, { endpoint: URL1 })
  ok('doing it again changes nothing', again.ok === true && again.changed === false && again.after === p.after)
  const rotated = planWiring(p.after, { endpoint: URL2 })
  ok('a new endpoint (a new browser, a new token) changes that one line', rotated.ok === true && rotated.changed === true && rotated.actions[0] === 'new endpoint' && rotated.after.replace(URL2, URL1) === p.after, rotated.actions)
  const off = planWiring(REAL, { endpoint: URL1, enable: false })
  ok('without `enable` the switch is left as it was (still off)', off.ok === true && readWiring(off.after).mode === 'attach' && readWiring(off.after).disabled === true)
}

console.log('other shapes of the file')
{
  const keep = REAL.replace('        executablePath: /Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '        toolCallTimeoutMs: 90000')
  ok('a toolCallTimeoutMs of the row is kept', /toolCallTimeoutMs: 90000/.test(planWiring(keep, { endpoint: URL1 }).after))
  const noCfg = `- insert:\n    - id: browser-use\n      name: '${REGISTRY}'\n    - id: browser-use-playwright\n      name: '${DRIVER}'\n`
  const r = planWiring(noCfg, { endpoint: URL1 })
  ok('a driver row with no config gets one', r.ok && readWiring(r.after).endpoint === URL1 && readWiring(r.after).mode === 'attach', r)
  const none = planWiring('# nothing\n- id: kybernos-atlas\n  disabled: true\n', { endpoint: URL1 })
  ok('a profile where it is not mounted gets the block the Tools tab would write, with the registry', none.ok && readWiring(none.after).mounted && none.after.includes("name: '" + REGISTRY + "'") && none.after.includes('Rollback: restore') && none.after.startsWith('# nothing\n- id: kybernos-atlas\n  disabled: true\n'), none)
  const regOnly = planWiring(`- insert:\n    - id: browser-use\n      name: '${REGISTRY}'\n`, { endpoint: URL1 })
  ok('and does not mount the registry twice', (regOnly.after.match(new RegExp("name: '" + REGISTRY + "'", 'g')) ?? []).length === 1, regOnly.after)
  const empty = planWiring('', { endpoint: URL1 })
  ok('an empty file becomes a patch with just the block', empty.ok && /^# Profile patch/.test(empty.after) && readWiring(empty.after).mounted)
  const crlf = planWiring(REAL.replace(/\n/g, '\r\n'), { endpoint: URL1 })
  ok('Windows line ends stay Windows line ends', crlf.ok && !/[^\r]\n/.test(crlf.after) && readWiring(crlf.after).endpoint === URL1, crlf.ok)
  const expr = planWiring(REAL.replace('- id: browser-use-playwright\n  disabled: true', '- id: browser-use-playwright\n  disabled: !!js process.env.X'), { endpoint: URL1 })
  ok('a « disabled » that is an expression is left to its owner: the error says so and nothing is produced', expr.ok === false && expr.error === 'disabled_expression' && !('after' in expr), expr)
  for (const bad of ['http://127.0.0.1:1/AbCdEfGhIjKlMnOpQrStUv', 'ws://evil.example:1/AbCdEfGhIjKlMnOpQrStUv', 'ws://127.0.0.1:1/short', 'ws://127.0.0.1/AbCdEfGhIjKlMnOpQrStUv', '', undefined, 'ws://127.0.0.1:1/Ab\nCdEfGhIjKlMnOpQrStUv']) {
    ok('endpoint ' + JSON.stringify(bad) + ' is refused', planWiring(REAL, { endpoint: bad }).error === 'bad_endpoint')
  }
}

console.log('on disk: a dated backup, an atomic write, the same mode')
{
  const home = mkdtempSync(join(tmpdir(), 'kbw-'))
  const prof = join(home, 'profiles', 'web')
  const pkg = join(prof, 'node_modules', ...DRIVER.split('/'))
  mkdirSync(pkg, { recursive: true })
  writeFileSync(join(pkg, 'package.json'), '{}')
  const file = join(prof, 'cordis.patch.yml')
  writeFileSync(file, REAL)
  chmodSync(file, 0o640)
  const st0 = wiringState({ home, argv: ['node', 'x.js'], env: {} })
  ok('the state says: installed, mounted, launch mode, switched off', st0.ok && st0.installed === true && st0.mounted === true && st0.mode === 'launch' && st0.attached === false && st0.disabled === true, st0)
  const w = wireBrowserUse({ endpoint: URL1, home, argv: ['node', 'x.js'], env: {} })
  ok('wiring writes the file and says what it did', w.ok === true && w.changed === true && w.profile === 'web' && /^cordis\.patch\.yml\.bak-vault-browser-\d{8}-\d{6}$/.test(w.backup), w)
  ok('the backup is the file as it was', readFileSync(join(prof, w.backup), 'utf8') === REAL)
  ok('the file now says attach, on', readWiring(readFileSync(file, 'utf8')).endpoint === URL1 && wiringState({ home, argv: ['node', 'x.js'], env: {} }).attached === true)
  ok('the Vault marks the row it owns inside the config block', readWiring(REAL).owned === false && readWiring(readFileSync(file, 'utf8')).owned === true && readFileSync(file, 'utf8').includes(OWNED_MARK))
  const ws = wiringState({ home, argv: ['node', 'x.js'], env: {} })
  const sn = wiringSnapshot({ home, argv: ['node', 'x.js'], env: {} })
  ok('wiringState stays page-safe (no endpoint) while wiringSnapshot carries the endpoint and ownership', ws.ok === true && ws.owned === true && !('endpoint' in ws) && sn.ok === true && sn.endpoint === URL1 && sn.owned === true && sn.disabled === false && sn.attached === true, { ws, sn })
  ok('its mode is unchanged', (statSync(file).mode & 0o777) === 0o640)
  ok('no temp file is left', readdirSync(prof).every((n) => !n.includes('.tmp-')))
  const w2 = wireBrowserUse({ endpoint: URL1, home, argv: ['node', 'x.js'], env: {} })
  ok('wiring again writes nothing (no second backup)', w2.ok && w2.changed === false && readdirSync(prof).filter((n) => n.includes('.bak-vault-')).length === 1, w2)
  const off = unwireBrowserUse({ home, argv: ['node', 'x.js'], env: {} })
  ok('unwiring switches the driver off and keeps its config', off.ok && off.changed === true && wiringState({ home, argv: ['node', 'x.js'], env: {} }).disabled === true && readWiring(readFileSync(file, 'utf8')).endpoint === URL1, off)
  ok('and again changes nothing', unwireBrowserUse({ home, argv: ['node', 'x.js'], env: {} }).changed === false)
  rmSync(pkg, { recursive: true })
  const ni = wireBrowserUse({ endpoint: URL2, home, argv: ['node', 'x.js'], env: {} })
  ok('a profile without the package: not_installed, in words, nothing written', ni.ok === false && ni.error === 'not_installed' && /Install it from Kybernos Suite/.test(ni.message) && readWiring(readFileSync(file, 'utf8')).endpoint === URL1)
  const np = wireBrowserUse({ endpoint: URL2, home: join(home, 'nowhere'), argv: ['node'], env: {} })
  ok('no profile at all: no_profile', np.ok === false && np.error === 'no_profile')
  rmSync(home, { recursive: true, force: true })
}

console.log('compare-and-swap on the wiring (a newer off/endpoint change wins)')
{
  const home = mkdtempSync(join(tmpdir(), 'kbw-cas-'))
  const prof = join(home, 'profiles', 'web')
  const pkg = join(prof, 'node_modules', ...DRIVER.split('/'))
  mkdirSync(pkg, { recursive: true })
  writeFileSync(join(pkg, 'package.json'), '{}')
  const file = join(prof, 'cordis.patch.yml')
  const opt = { home, argv: ['node', 'x.js'], env: {} }
  // a hand-written attach row without the Vault marker is never proof of ownership
  const hand = REAL.replace('config:\n        mode: launch', 'config:\n        mode: attach\n        endpoint: ' + URL1)
  ok('an arbitrary attach row without the Vault marker is not owned', readWiring(hand).owned === false && readWiring(hand).mode === 'attach')
  writeFileSync(file, REAL)
  const w = wireBrowserUse({ endpoint: URL1, ...opt })
  const expect = { mounted: true, mode: 'attach', endpoint: URL1, disabled: false, owned: true }
  ok('first wiring is owned, attach and on', w.ok === true && readWiring(readFileSync(file, 'utf8')).owned === true)
  const urls = () => readWiring(readFileSync(file, 'utf8'))
  // the owner replaces the endpoint: a stale CAS for URL1 must not overwrite URL2
  let r = wireBrowserUse({ endpoint: URL2, expect, ...opt })
  ok('a CAS with the current snapshot writes the new endpoint', r.ok === true && urls().endpoint === URL2)
  const stale = { mounted: true, mode: 'attach', endpoint: URL1, disabled: false, owned: true }
  const backups = () => readdirSync(prof).filter((n) => n.includes('.bak-vault-')).length
  const n0 = backups()
  r = wireBrowserUse({ endpoint: URL1, expect: stale, ...opt })
  ok('a stale endpoint CAS refuses and writes nothing (no backup, file unchanged)', r.ok === false && r.error === 'changed' && urls().endpoint === URL2 && backups() === n0)
  r = unwireBrowserUse({ expect: stale, ...opt })
  ok('a stale failure-path unwire refuses and leaves the newer endpoint on', r.ok === false && r.error === 'changed' && urls().endpoint === URL2 && urls().disabled === false && backups() === n0)
  // explicit off wins over a pending resume: matching snapshot no longer allows an endpoint write
  r = wireBrowserUse({ endpoint: URL1, expect: { mounted: true, mode: 'attach', endpoint: URL2, disabled: false, owned: true }, ...opt })
  ok('matching CAS sees the current endpoint', r.ok === true && urls().endpoint === URL1)
  const off = unwireBrowserUse({ ...opt })
  ok('explicit unwire switches off', off.ok === true && urls().disabled === true)
  const n1 = backups()
  r = wireBrowserUse({ endpoint: URL2, expect: { mounted: true, mode: 'attach', endpoint: URL1, disabled: false, owned: true }, ...opt })
  ok('after an explicit off, a pending resume endpoint CAS refuses and stays off', r.ok === false && r.error === 'changed' && urls().endpoint === URL1 && urls().disabled === true && backups() === n1)
  r = wireBrowserUse({ endpoint: URL2, enable: false, expect: { mounted: true, mode: 'attach', endpoint: URL1, disabled: true, owned: true }, ...opt })
  ok('resume rewiring with enable: false preserves an off switch', r.ok === true && urls().endpoint === URL2 && urls().disabled === true)
  rmSync(home, { recursive: true, force: true })
}

console.log('which profile')
{
  const list = () => ['kyb', 'web', 'zed']
  const pick = (o) => currentProfile({ home: '/h', list, ...o })?.profile
  ok('--profile on the command line wins', pick({ argv: ['node', 'dsh', '--profile', 'zed', 'web'], env: { DSH_PROFILE: 'kyb' } }) === 'zed')
  ok('else the profile named on the command line (dsh kyb)', pick({ argv: ['/usr/bin/node', '/x/dsh.js', 'kyb'], env: { DSH_PROFILE: 'zed' } }) === 'kyb')
  ok('else DSH_PROFILE, else web, else the first', pick({ argv: ['node', 'a.js'], env: { DSH_PROFILE: 'zed' } }) === 'zed' && pick({ argv: ['node', 'a.js'], env: {} }) === 'web' && currentProfile({ home: '/h', list: () => ['b', 'a'], argv: ['node'], env: {} }).profile === 'b')
  ok('a name that is not a profile folder is not taken (no path tricks)', pick({ argv: ['node', 'dsh', '--profile', '../x'], env: {} }) === 'web' && currentProfile({ home: '/h', list: () => [], argv: ['node'], env: {} }) === null)
}

console.log('the shared reader is the Tools route\'s own')
{
  const mine = join(import.meta.dirname, 'profile-patch.mjs')
  const theirs = join(import.meta.dirname, '..', 'kybernos-plugin', 'tools-patch.mjs')
  if (existsSync(theirs)) ok('profile-patch.mjs is byte-equal to kybernos-plugin/tools-patch.mjs (change one, change both)', readFileSync(mine, 'utf8') === readFileSync(theirs, 'utf8'))
  else console.log('SKIPPED: kybernos-plugin is not beside this package: the equality of the shared reader was not checked')
}
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
