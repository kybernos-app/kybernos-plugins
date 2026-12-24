#!/usr/bin/env node
// Focused, hermetic tests for the Linux arm64 installer target policy:
//   - default engine is dsh.defaultMax ?? dsh.max (never silently the opt-in max)
//   - an explicit --dsh target is validated against dsh-compat.json BEFORE any install
// Hermetic: fake uname/ldd/node/npm/dsh/kybernos-install in a temp checkout + HOME;
// no apt, no network, no real profile, no actual installation.
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const INSTALLER = join(ROOT, 'scripts/install-linux-arm64.sh')
const COMPAT_PATH = join(ROOT, 'dsh-compat.json')
const compat = JSON.parse(readFileSync(COMPAT_PATH, 'utf8'))
const policy = compat.dsh || {}
const defaultVer = policy.defaultMax ?? policy.max
const explicitVer = (typeof policy.max === 'string' && policy.max !== defaultVer && Array.isArray(policy.testees) && policy.testees.includes(policy.max))
  ? policy.max
  : defaultVer

let fails = 0
let passed = 0
const check = (name, ok, detail = '') => {
  if (ok) { passed += 1; console.log('✓ ' + name) } else { fails += 1; console.log('✗ ' + name + (detail ? ' — ' + detail : '')) }
}
const write = (path, body, mode = 0o644) => { writeFileSync(path, body); chmodSync(path, mode) }

function fixture (compatOverride = null) {
  const root = mkdtempSync(join(tmpdir(), 'kb-linux-arm64-target-'))
  const home = join(root, 'home')
  const bin = join(root, 'bin')
  const checkout = join(root, 'checkout')
  const log = join(root, 'calls.log')
  mkdirSync(join(home, '.dsh', 'profiles', 'web'), { recursive: true })
  mkdirSync(bin, { recursive: true })
  mkdirSync(join(checkout, 'scripts'), { recursive: true })
  mkdirSync(join(root, 'tmp'), { recursive: true })
  cpSync(INSTALLER, join(checkout, 'scripts', 'install-linux-arm64.sh'))
  if (compatOverride === null) cpSync(COMPAT_PATH, join(checkout, 'dsh-compat.json'))
  else write(join(checkout, 'dsh-compat.json'), compatOverride)
  write(join(checkout, 'kybernos-install'), '#!/bin/sh\nprintf \'kybernos-install\\n\' >> "$FAKE_LOG"\n', 0o755)
  write(join(bin, 'uname'), '#!/bin/sh\necho aarch64\n', 0o755)
  write(join(bin, 'ldd'), '#!/bin/sh\necho "ldd (Debian GLIBC 2.36) 2.36"\n', 0o755)
  write(join(bin, 'node'), '#!/bin/sh\nif [ "${1:-}" = "--version" ]; then echo v24.22.3; exit 0; fi\nexit 0\n', 0o755)
  write(join(bin, 'npm'), '#!/bin/sh\nprintf \'npm %s\\n\' "$*" >> "$FAKE_LOG"\nexit 0\n', 0o755)
  write(join(bin, 'dsh'), '#!/bin/sh\nif [ "${1:-}" = "--version" ]; then echo fake-dsh; fi\nexit 0\n', 0o755)
  return { root, home, bin, checkout, log }
}

function run (fx, extra = []) {
  const env = {
    PATH: [fx.bin, dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
    HOME: fx.home, TMPDIR: join(fx.root, 'tmp'), LANG: 'C', LC_ALL: 'C', FAKE_LOG: fx.log
  }
  return spawnSync('/bin/bash', [join(fx.checkout, 'scripts', 'install-linux-arm64.sh'), '--no-apt', '--no-headless', ...extra], {
    cwd: fx.checkout, env, encoding: 'utf8', timeout: 30000
  })
}

function withFixture (fn, compatOverride = null) {
  const fx = fixture(compatOverride)
  try { return fn(fx) } finally {
    const target = realpathSync(fx.root)
    if (dirname(target) !== realpathSync(tmpdir()) || !target.startsWith(join(realpathSync(tmpdir()), 'kb-linux-arm64-target-'))) throw Error('unexpected fixture path')
    rmSync(target, { recursive: true })
  }
}

withFixture((fx) => {
  const result = run(fx)
  check('an invalid defaultMax cannot open the opt-in ceiling', result.status === 1 && !existsSync(fx.log), result.stderr)
}, JSON.stringify({ dsh: { ...policy, defaultMax: null } }, null, 2))

console.log('A. default engine is defaultMax ?? max')
withFixture((fx) => {
  const r = run(fx)
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('installer exits 0 in the fake environment', r.status === 0, (r.stdout + r.stderr).slice(-400))
  check('npm installs @deepseek-ai/dsh@' + defaultVer + ' (defaultMax when present, else max)',
    new RegExp('npm install -g @deepseek-ai/dsh@' + defaultVer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(calls), calls.split('\n')[0])
  check('default run never installs the higher opt-in max ' + policy.max + ' when defaultMax differs',
    defaultVer === policy.max || !calls.includes('@deepseek-ai/dsh@' + policy.max), calls.split('\n')[0])
})

console.log('B. explicit --dsh target is validated before any install')
withFixture((fx) => {
  const r = run(fx, ['--dsh', explicitVer])
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('an explicitly selected, tested target (' + explicitVer + ') is accepted before install', r.status === 0, (r.stdout + r.stderr).slice(-400))
  check('explicit accepted target is the one handed to npm', calls.includes('@deepseek-ai/dsh@' + explicitVer), calls.split('\n')[0])
})
withFixture((fx) => {
  const r = run(fx, ['--dsh', '99.99.99'])
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('a version above dsh.max is refused (exit nonzero)', r.status !== 0, 'status=' + r.status)
  check('refusal happens before npm/dsh/kybernos-install', calls === '', calls)
})
withFixture((fx) => {
  const r = run(fx, ['--dsh', 'not-a-version'])
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('a malformed explicit version is refused', r.status !== 0 && calls === '', 'status=' + r.status + ' calls=' + JSON.stringify(calls))
})
const SYNTHETIC_POLICY = JSON.stringify({
  dsh: {
    min: '0.1.6-alpha.2', defaultMax: '0.3.0-rc.3', max: '0.4.0-alpha.1',
    node: { min: '24.9.0', from: '0.2.2-alpha.2', ranges: [{ from: '0.2.3-alpha.1', node: '^24.22.3 || >=26.13.1' }] },
    testees: ['0.1.6-alpha.2', '0.3.0-rc.3', '0.4.0-alpha.1']
  }
}, null, 2) + '\n'
withFixture((fx) => {
  const r = run(fx, ['--dsh', '0.3.0-rc.4'])
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('a version above defaultMax but absent from dsh.testees is refused before install', r.status !== 0 && calls === '', 'status=' + r.status + ' calls=' + JSON.stringify(calls))
}, SYNTHETIC_POLICY)
withFixture((fx) => {
  const r = run(fx, ['--dsh', '0.1.0-alpha.1'])
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('a version below dsh.min is refused before install', r.status !== 0 && calls === '', 'status=' + r.status + ' calls=' + JSON.stringify(calls))
}, SYNTHETIC_POLICY)
const NO_DEFAULT_POLICY = JSON.stringify({
  dsh: {
    min: '0.1.6-alpha.2', max: '0.4.0-alpha.1',
    node: { min: '24.9.0', from: '0.2.2-alpha.2', ranges: [{ from: '0.2.3-alpha.1', node: '^24.22.3 || >=26.13.1' }] },
    testees: ['0.1.6-alpha.2', '0.3.0-rc.3', '0.4.0-alpha.1']
  }
}, null, 2) + '\n'
withFixture((fx) => {
  const r = run(fx)
  const calls = existsSync(fx.log) ? readFileSync(fx.log, 'utf8') : ''
  check('when defaultMax is absent the default falls back to max', r.status === 0 && calls.includes('@deepseek-ai/dsh@0.4.0-alpha.1'), 'status=' + r.status + ' calls=' + calls.split('\n')[0])
}, NO_DEFAULT_POLICY)

console.log('C. check-headless-linux.mjs default-engine helper')
const checkMod = await import(pathToFileURL(join(ROOT, 'scripts/check-headless-linux.mjs')).href)
const hasHelper = typeof checkMod.defaultEngine === 'function'
check('defaultEngine is exported', hasHelper)
check('defaultEngine picks defaultMax over max',
  hasHelper && checkMod.defaultEngine({ dsh: { min: '0.1.0', defaultMax: '0.3.0-rc.3', max: '0.4.0-alpha.1' } }) === '0.3.0-rc.3')
check('defaultEngine falls back to max when defaultMax is absent',
  hasHelper && checkMod.defaultEngine({ dsh: { min: '0.1.0', max: '0.4.0-alpha.1' } }) === '0.4.0-alpha.1')
const checkSrc = readFileSync(join(ROOT, 'scripts/check-headless-linux.mjs'), 'utf8')
check('check-headless-linux.mjs uses defaultEngine(compat) in main', checkSrc.includes('defaultEngine(compat)'))

console.log(`\n${passed} ✓  ${fails} ✗`)
process.exit(fails === 0 ? 0 : 1)
