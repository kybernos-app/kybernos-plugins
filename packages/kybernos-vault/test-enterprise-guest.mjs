// Offline checks for the private pilot guest payload. Never runs cloud-init or the generated script:
// only bash -n on the text and the embedded JSON validator against fixture files.
//   node packages/kybernos-vault/test-enterprise-guest.mjs
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guestScript } from './enterprise-guest.mjs'

let failed = 0
const ok = (name, cond, detail) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!cond) failed += 1
}

const RUN_A = '0123456789abcdef0123456789abcdef'
const RUN_B = 'fedcba9876543210fedcba9876543210'
const BASE = 'https://pilot.kybernos.test'

// Input validation: exactly 32 lowercase hex characters, no other type.
const script = guestScript(RUN_A)
const badRuns = [
  ['undefined', undefined],
  ['null', null],
  ['number', 1234],
  ['object', { run: RUN_A }],
  ['boxed String', new String(RUN_A)],
  ['empty', ''],
  ['short', RUN_A.slice(0, 31)],
  ['long', RUN_A + '0'],
  ['trailing newline', RUN_A + '\n'],
  ['leading newline', '\n' + RUN_A.slice(1)],
  ['inner space', RUN_A.slice(0, 16) + ' ' + RUN_A.slice(17)],
  ['uppercase', RUN_A.toUpperCase()],
  ['non-hex', 'g' + RUN_A.slice(1)],
  ['hyphenated', RUN_A.slice(0, 8) + '-' + RUN_A.slice(9)],
]
let rejectsAll = true
let rejectsThrow = []
for (const [label, value] of badRuns) {
  let threw = false
  try {
    guestScript(value)
  } catch (e) {
    threw = e instanceof Error
  }
  if (!threw) rejectsThrow.push(label)
  if (!threw) rejectsAll = false
}
ok('rejects every non-32-lowercase-hex input', rejectsAll, rejectsThrow)
ok('valid run yields a #!/bin/bash script', script.startsWith('#!/bin/bash\n'))
ok('deterministic output', guestScript(RUN_A) === script)

const scriptB = guestScript(RUN_B)
const linesA = script.split('\n')
const linesB = scriptB.split('\n')
const changed = linesA.map((line, i) => (line === linesB[i] ? null : i)).filter((i) => i !== null)
ok(
  'the only run-dependent line is RUN=',
  linesA.length === linesB.length &&
    changed.length === 1 &&
    linesA[changed[0]] === "RUN='" + RUN_A + "'" &&
    linesB[changed[0]] === "RUN='" + RUN_B + "'",
  changed,
)

// Syntax only: bash -n parses without executing any command or trap.
const syntax = spawnSync('bash', ['-n'], { input: script, encoding: 'utf8' })
ok('bash -n accepts the generated script', syntax.status === 0 && syntax.stderr === '', syntax.stderr)

// Fixed markers and result channel.
ok('ready and failed markers derive only from RUN', script.includes('READY="$RUN:ready"') && script.includes('FAILED="$RUN:failed"'))
ok(
  'metadata PATCH uses fixed URL, text/plain and privileged local port range',
  script.includes("RESULT='http://169.254.42.42/user_data/kybernos-result'") &&
    script.includes('--request PATCH') &&
    script.includes("--header 'Content-Type: text/plain'") &&
    script.includes('--local-port 700-799') &&
    script.includes('--data-binary "$1"'),
)
const reportPayloads = [...script.matchAll(/\breport\s+"\$(\w+)"/g)].map((m) => m[1])
ok('never retry a metadata write or overwrite an uncertain ready report', !script.includes('--retry') && script.lastIndexOf('trap - ERR') < script.indexOf('if ! report "$READY"') && !script.includes('then\n  fail\n'))
ok('only the two constant markers are ever reported', JSON.stringify(reportPayloads) === JSON.stringify(['FAILED', 'READY']), reportPayloads)
ok('only one ready report and one failed report', (script.match(/report "\$READY"/g) || []).length === 1 && (script.match(/report "\$FAILED"/g) || []).length === 1)

// Fixed installer sequence: check fresh, one --fresh-only install, one installed check.
const installerLines = script.split('\n').filter((line) => line.includes('node "$INSTALLER"'))
ok('exactly three installer invocations', installerLines.length === 3, installerLines.length)
ok(
  'first call is --check only',
  installerLines[0]?.includes(' --check --json ') && !installerLines[0].includes('--fresh-only'),
)
ok('second call is --fresh-only only', installerLines[1]?.includes(' --fresh-only --json ') && !installerLines[1].includes(' --check '))
ok('third call is --check only', installerLines[2]?.includes(' --check --json ') && !installerLines[2].includes('--fresh-only'))
ok('exactly one --fresh-only token', (script.match(/--fresh-only\b/g) || []).length === 1)
ok('two --check tokens (fresh and installed)', (script.match(/--check\b/g) || []).length === 2)
ok(
  'all installer calls pin checkout, licence, public URL and JSON',
  installerLines.every(
    (line) =>
      line.includes('--checkout "$CHECKOUT"') &&
      line.includes('--licence "$LICENCE"') &&
      line.includes('--public-url "$BASE"') &&
      line.includes('--json'),
  ),
)

const at = (text) => script.indexOf(text)
const iFreshCmd = at('--check --json >"$WORK/fresh.json"')
const iFreshVal = at('validate fresh "$WORK/fresh.json"')
const iInstallCmd = at('--fresh-only --json >"$WORK/install.json"')
const iInstallVal = at('validate install "$WORK/install.json"')
const iInstalledCmd = at('--check --json >"$WORK/installed.json"')
const iInstalledVal = at('validate installed "$WORK/installed.json"')
const iDiscovery = at('"$BASE/.well-known/kybernos-server.json"')
const iDiscoveryVal = at('validate discovery "$WORK/discovery.json"')
const iReady = at('if ! report "$READY"')
ok(
  'order: fresh check, install, installed check, discovery, ready report',
  [iFreshCmd, iFreshVal, iInstallCmd, iInstallVal, iInstalledCmd, iInstalledVal, iDiscovery, iDiscoveryVal, iReady].every((v) => v > 0) &&
    iFreshCmd < iFreshVal &&
    iFreshVal < iInstallCmd &&
    iInstallCmd < iInstallVal &&
    iInstallVal < iInstalledCmd &&
    iInstalledCmd < iInstalledVal &&
    iInstalledVal < iDiscovery &&
    iDiscovery < iDiscoveryVal &&
    iDiscoveryVal < iReady,
)

// Discovery: HTTPS only, OS trust store, no redirects, exact 200 and exact document checked by validator.
ok(
  'discovery curl is HTTPS, no redirects, no insecure mode, system CA store',
  script.includes("--proto '=https' --max-redirs 0") &&
    script.includes('--resolve pilot.kybernos.test:443:127.0.0.1') &&
    script.includes('"$BASE/.well-known/kybernos-server.json"') &&
    script.includes('[ "$HTTP_STATUS" = "200" ]') &&
    !script.includes('--location') &&
    !script.includes('--insecure') &&
    !/(^|\s)-[A-Za-z]*L[A-Za-z]*(\s|$)/m.test(script),
)
ok('metadata curl is HTTP only, fails on HTTP errors and bypasses proxies', script.includes("--fail --noproxy '*' --proto '=http' --max-redirs 0") && (script.match(/--noproxy '\*'/g) || []).length === 2)

// No shell-driven execution of caller input, no secrets, no output, no shutdown from the guest.
ok('no eval/source', !/\beval\b/.test(script) && !/\bsource\b/.test(script))
ok('no shutdown/reboot/poweroff', !/\b(poweroff|reboot|shutdown|halt)\b/.test(script))
ok('no echoing or printing commands', !/^\s*(echo|printf|cat)\b/m.test(script))
ok('no credential names or key material', !/(AUTH_SECRET|OWNER_BOOTSTRAP_TOKEN|KYBERNOS_DB_PASSWORD|PRIVATE KEY)/.test(script))
ok('licence is only passed by path to the installer', (script.match(/\$LICENCE/g) || []).length === 3 && !script.includes('cat "$LICENCE"') && !script.includes('$(<"$LICENCE")') && !script.includes('<$LICENCE'))
ok('all subprocess output is silenced or redirected', script.includes('>/dev/null 2>&1') && (script.match(/>"\$WORK\//g) || []).length >= 4 && !script.includes('set -x'))

// Extract the embedded Node validator and run it offline against fixture files.
const heredoc = /<<'KYBERNOS_GUEST_NODE'\n([\s\S]*?)\nKYBERNOS_GUEST_NODE\n/.exec(script)
ok('one embedded Node validator is present', heredoc !== null && (script.match(/KYBERNOS_GUEST_NODE/g) || []).length === 2)
if (heredoc) {
  const validatorSource = heredoc[1]
  ok('validator is pure file/JSON checking with no network or console output', !/\b(fetch|http|https|net|dns)\b\s*[.(]/.test(validatorSource) && !/console\./.test(validatorSource) && !/require\(['"]node:(http|https|net|dgram)/.test(validatorSource))

  const dir = mkdtempSync(join(tmpdir(), 'kbguest-'))
  const validator = join(dir, 'validator.cjs')
  writeFileSync(validator, validatorSource)
  let caseN = 0
  const run = (mode, body, customPath) => {
    const file = customPath ?? join(dir, 'case-' + caseN++ + '.json')
    if (customPath === undefined) writeFileSync(file, body)
    return spawnSync(process.execPath, [validator, mode, file], { encoding: 'utf8', timeout: 10000 })
  }
  const runJson = (mode, value) => run(mode, typeof value === 'string' ? value : JSON.stringify(value))
  const silent = (r) => r.status === 0 && r.stdout === '' && r.stderr === ''
  const rejected = (r) => r.status !== 0 && r.stdout === '' && r.stderr === ''

  const today = new Date().toISOString().slice(0, 10)
  const dayMs = 86400000
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - dayMs).toISOString().slice(0, 10)
  const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + dayMs).toISOString().slice(0, 10)
  const licence = { licensee: 'Pilot', issued_at: today, expiresAt: today, maxSeats: 3, keyId: 'k1' }

  const fresh = {
    ok: true,
    mode: 'check',
    status: 'ready_to_install',
    ready: false,
    publicUrl: BASE,
    licence,
    actions: ['create_state_dir'],
  }
  const install = {
    ok: true,
    mode: 'install',
    status: 'installed',
    publicUrl: BASE,
    licence,
    secrets: { generated: ['AUTH_SECRET'], reused: [] },
  }
  const installed = { ok: true, mode: 'check', status: 'installed', ready: true, publicUrl: BASE, licence, actions: [] }
  const discovery = {
    schema: 1,
    name: 'Pilot',
    version: '1.4.0',
    dsh_min: '0.1.6',
    api: BASE,
    console: BASE + '/workspace-console',
    services: { llm: false, connections: false },
  }

  ok('accepts a fresh check document and prints nothing', silent(runJson('fresh', fresh)))
  ok('accepts an install document and prints nothing', silent(runJson('install', install)))
  ok('accepts an installed check document and prints nothing', silent(runJson('installed', installed)))
  ok('accepts discovery schema 1 with exact api', silent(runJson('discovery', discovery)))

  const invalid = [
    ['fresh', { ...fresh, ok: false }],
    ['fresh', { ...fresh, mode: 'install' }],
    ['fresh', { ...fresh, status: 'installed' }],
    ['fresh', { ...fresh, ready: true }],
    ['fresh', { ...fresh, ready: undefined }],
    ['fresh', { ...fresh, publicUrl: BASE + '/' }],
    ['fresh', { ...fresh, publicUrl: 'https://pilot.kybernos.test:443' }],
    ['fresh', { ...fresh, licence: { ...licence, maxSeats: 2 } }],
    ['fresh', { ...fresh, licence: { ...licence, maxSeats: 4 } }],
    ['fresh', { ...fresh, licence: { ...licence, maxSeats: '3' } }],
    ['fresh', { ...fresh, licence: { ...licence, expiresAt: yesterday } }],
    ['fresh', { ...fresh, licence: { ...licence, expiresAt: tomorrow } }],
    ['fresh', { ...fresh, licence: { ...licence, expiresAt: null } }],
    ['fresh', { ...fresh, licence: { licensee: 'Pilot', maxSeats: 3 } }],
    ['fresh', { ...fresh, licence: null }],
    ['fresh', { ...fresh, licence: [] }],
    ['fresh', []],
    ['fresh', 'null'],
    ['install', { ...install, ok: false }],
    ['install', { ...install, mode: 'check' }],
    ['install', { ...install, status: 'failed' }],
    ['install', { ...install, publicUrl: 'https://other.kybernos.test' }],
    ['install', { ...install, licence: { ...licence, maxSeats: 2 } }],
    ['install', { ...install, licence: { ...licence, expiresAt: tomorrow } }],
    ['installed', { ...installed, ok: false }],
    ['installed', { ...installed, mode: 'install' }],
    ['installed', { ...installed, status: 'ready_to_install' }],
    ['installed', { ...installed, ready: false }],
    ['installed', { ...installed, ready: undefined }],
    ['installed', { ...installed, publicUrl: 'https://pilot.kybernos.test/' }],
    ['installed', { ...installed, licence: { ...licence, maxSeats: 5 } }],
    ['installed', { ...installed, licence: { ...licence, expiresAt: yesterday } }],
    ['discovery', { ...discovery, schema: 2 }],
    ['discovery', { ...discovery, schema: '1' }],
    ['discovery', { ...discovery, api: BASE + '/' }],
    ['discovery', { ...discovery, api: 'http://pilot.kybernos.test' }],
    ['discovery', { ...discovery, api: 'https://other.kybernos.test' }],
    ['discovery', { name: 'Pilot', schema: 1 }],
  ]
  const badDetail = []
  for (const [mode, value] of invalid) {
    const r = runJson(mode, value)
    if (!rejected(r)) badDetail.push([mode, r.status])
  }
  ok('rejects every malformed or mismatched document without output', badDetail.length === 0, badDetail)
  ok('discovery tolerates extra documented fields', silent(runJson('discovery', { ...discovery, extra: true })))
  ok('unknown mode is rejected', rejected(runJson('other', fresh)))
  ok('missing file is rejected silently', rejected(run('fresh', '', join(dir, 'missing.json'))))
  ok('empty file is rejected silently', rejected(run('fresh', '')), 'empty')
  ok('non-JSON is rejected silently', rejected(run('fresh', 'not json')))
  ok('oversized JSON is rejected silently', rejected(runJson('discovery', { ...discovery, padding: 'x'.repeat(70000) })))

  rmSync(dir, { recursive: true, force: true })
}

process.exit(failed === 0 ? 0 : 1)
