#!/usr/bin/env node
// `--help` / `-h` of the installer print the usage and change nothing (UJ-38: `./kybernos-install --help` used to install).
// Hermetic: a throw-away HOME, a PATH of the system folders and the folder of this node only, so nothing here can reach the real profile or the real dsh.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validerOptions } from './lifecycle-engine.mjs'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXPECTED_VERSION = readFileSync(join(REPO, 'VERSION'), 'utf8').trim()
let fails = 0
const check = (name, ok, detail = '') => { if (!ok) fails += 1; console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`) }

// Unit checks for strict option allowlist (V9-B1)
check('validerOptions accepts known flags and value-taking options', validerOptions(['bootstrap', '--dry', '--force', '--port', '3080', '--source', '/tmp/x']).ok === true)
check('validerOptions rejects --dry-run with a hint', (() => { const r = validerOptions(['bootstrap', '--dry-run']); return !r.ok && r.option === '--dry-run' && r.raison.includes('--dry') })())
check('validerOptions rejects --dry=1', !validerOptions(['bootstrap', '--dry=1']).ok)
check('validerOptions rejects unknown flag', !validerOptions(['install', '--bogus']).ok)
check('validerOptions rejects missing value for --port', !validerOptions(['install', '--port']).ok && !validerOptions(['install', '--port', '--dry']).ok)

const home = mkdtempSync(join(tmpdir(), 'kb-lifecycle-help-'))
const env = { HOME: home, DSH_HOME: join(home, '.dsh'), PATH: [dirname(process.execPath), '/usr/bin', '/bin'].join(':'), KB_PORT: '3999' }
try {
  for (const [label, cmd, args] of [
    ['the shell wrapper', 'sh', [join(REPO, 'kybernos-install'), '--help']],
    ['the wrapper with -h', 'sh', [join(REPO, 'kybernos-install'), '-h']],
    ['the robot itself', process.execPath, [join(REPO, 'scripts', 'dsh-lifecycle.mjs'), 'install', '--help']]
  ]) {
    const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 60000 })
    check(`${label}: exit 0 and a usage`, r.status === 0 && /Kybernos installer/.test(r.stdout) && /--dry/.test(r.stdout), `exit ${r.status}`)
    check(`${label}: no safety photo, no profile, no journal`, !existsSync(join(home, '.dsh', 'lifecycle')) && !existsSync(join(home, '.dsh', 'profiles')))
  }
  for (const [label, cmd, args] of [
    ['kybernos-install --version', 'sh', [join(REPO, 'kybernos-install'), '--version']],
    ['kybernos-install -V', 'sh', [join(REPO, 'kybernos-install'), '-V']],
    ['kybernos-update --version', 'sh', [join(REPO, 'kybernos-update'), '--version']],
    ['robot --version', process.execPath, [join(REPO, 'scripts', 'dsh-lifecycle.mjs'), '--version']]
  ]) {
    const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 60000 })
    check(`${label}: exit 0 and prints version ${EXPECTED_VERSION}`, r.status === 0 && r.stdout.includes('Kybernos ' + EXPECTED_VERSION) && !/Scenario/.test(r.stdout), `exit ${r.status} out=${JSON.stringify(r.stdout.trim())}`)
    check(`${label}: touches nothing`, !existsSync(join(home, '.dsh', 'lifecycle')) && !existsSync(join(home, '.dsh', 'profiles')))
  }
  for (const [label, cmd, args] of [
    ['kybernos-install --dry-run', 'sh', [join(REPO, 'kybernos-install'), '--dry-run']],
    ['kybernos-install --dry=1', 'sh', [join(REPO, 'kybernos-install'), '--dry=1']],
    ['kybernos-install --unknown', 'sh', [join(REPO, 'kybernos-install'), '--unknown']],
    ['robot install --port (missing value)', process.execPath, [join(REPO, 'scripts', 'dsh-lifecycle.mjs'), 'install', '--port']],
    ['robot install --port --dry', process.execPath, [join(REPO, 'scripts', 'dsh-lifecycle.mjs'), 'install', '--port', '--dry']]
  ]) {
    const r = spawnSync(cmd, args, { env, encoding: 'utf8', timeout: 60000 })
    check(`${label}: exit 64 and refuses`, r.status === 64 && /unknown option|missing value/.test(r.stdout) && !/Scenario/.test(r.stdout), `exit ${r.status} out=${JSON.stringify(r.stdout.trim())}`)
    check(`${label}: touches nothing`, !existsSync(join(home, '.dsh', 'lifecycle')) && !existsSync(join(home, '.dsh', 'profiles')))
  }
  check('the throw-away home holds nothing the installer would have written', readdirSync(home).filter((f) => f !== '.dsh').length === 0)
} finally { rmSync(home, { recursive: true, force: true }) }

process.exit(fails === 0 ? 0 : 1)
