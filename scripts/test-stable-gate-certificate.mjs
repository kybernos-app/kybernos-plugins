// The fast path of `stable.mjs promote`: a valid dev-merge gate certificate for the same commit, tree and runtime
// spares the full suite on the clone; every other certificate (absent, red, unmerged, wrong tree, wrong env, older
// than 24 h) runs it fresh. `--fresh-gate` forces the suite, `--no-gate` stays refused. Throw-away source repository,
// profile and stable root, same harness as `test-stable.mjs`.
//
//   node scripts/test-stable-gate-certificate.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GATE_CERTIFICATE_TTL_MS, gateEnvironment } from './worktree-governance.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'kb-stable-cert-')))
let passed = 0
let failed = 0
const check = (label, fn) => {
  try { fn(); passed += 1; console.log('  ok   ' + label) } catch (e) { failed += 1; console.log('  FAIL ' + label + '  -- ' + e.message.split('\n')[0]) }
}

const tree = join(sandbox, 'source')
const home = join(sandbox, 'dsh')
const profile = join(home, 'profiles', 'web')
const root = join(sandbox, 'stable')
const runs = join(sandbox, 'runs')
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
const link = (path, target) => { mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path) }
const git = (...argv) => {
  const r = spawnSync('git', ['-C', tree, ...argv], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}

put(join(tree, '.gitignore'), 'node_modules/\n')
put(join(tree, 'packages', 'alpha', 'package.json'), '{"name":"@local/alpha"}\n')
put(join(tree, 'packages', 'alpha', 'version.txt'), 'one\n')
put(join(tree, 'docs', 'beta', 'satellites.json'), JSON.stringify({ socle: { bundles: [{ nom: '@local/alpha' }] } }))
// Fake repository checks: the suite requires --no-cache, counts its invocations with arguments and can be made red.
put(join(tree, 'scripts', 'run-all-tests.mjs'), [
  "import { appendFileSync } from 'node:fs'",
  'const args = process.argv.slice(2)',
  "if (!args.includes('--no-cache')) process.exit(1)",
  "if (process.env.KB_TEST_FAIL_SUITE === '1') { console.error('stub red'); process.exit(1) }",
  "appendFileSync(process.env.KB_TEST_RUNS, 'run-all-tests ' + args.join(' ') + '\\n')",
  '',
].join('\n'))
for (const name of ['garde-depot', 'test-lifecycle-engine', 'test-paquet']) {
  put(join(tree, 'scripts', name + '.mjs'), "import { appendFileSync } from 'node:fs'\nappendFileSync(process.env.KB_TEST_RUNS, '" + name + "\\n')\n")
}
spawnSync('git', ['init', '-q', '-b', 'dev', tree])
git('config', 'user.email', 'test@example.invalid')
git('config', 'user.name', 'test')
git('add', '-A')
git('commit', '-q', '-m', 'first version')
const full = git('rev-parse', 'HEAD')
const short = git('rev-parse', '--short=12', full)
const treeHash = git('rev-parse', 'HEAD^{tree}')

const pkgText = JSON.stringify({ name: 'web', dependencies: { '@local/alpha': 'link:' + join(tree, 'packages', 'alpha') }, dsh: { profile: { bundles: ['@local/alpha'] } } }, null, 2) + '\n'
const lockText = "importers:\n  .:\n    dependencies:\n      '@local/alpha':\n        specifier: link:" + join(tree, 'packages', 'alpha') + '\n        version: link:../../source/packages/alpha\n'
put(join(profile, 'package.json'), pkgText)
put(join(profile, 'pnpm-lock.yaml'), lockText)
link(join(profile, 'node_modules', '@local', 'alpha'), join(tree, 'packages', 'alpha'))
put(join(home, 'sessions', 'chat.jsonl'), 'a chat\n')

const environment = { ...process.env, HOME: sandbox, DSH_HOME: home, KB_STABLE_ROOT: root, KB_SOURCE_TREE: tree, KB_TEST_RUNS: runs }
delete environment.DSH_SESSION_ID
const cli = (argv, extraEnv = {}) => spawnSync('node', [join(here, 'stable.mjs'), ...argv, '--port', '1'], { encoding: 'utf8', env: { ...environment, ...extraEnv } })
const stable = (argv, extraEnv = {}) => cli([...argv, '--force'], extraEnv)
const promote = (...extra) => stable(['promote', full, '--apply', ...extra])
const lines = () => { try { return readFileSync(runs, 'utf8').split('\n').filter(Boolean) } catch { return [] } }
const suiteRuns = () => lines().filter((l) => l.startsWith('run-all-tests'))
const otherRuns = () => lines().filter((l) => /^(garde-depot|test-lifecycle-engine|test-paquet)$/.test(l))

const certDir = join(tree, '.git', 'kybernos-gates')
const certPath = join(certDir, full + '.json')
const goodCert = (over = {}) => ({
  v: 1, sha: full, branch: 'feat/cert', baseDev: full, ok: true,
  at: new Date().toISOString(), durationMs: 1234, full: true, tested: 120, total: 120,
  tree: treeHash, env: gateEnvironment(),
  mergedAt: new Date().toISOString(), mergedSha: full, ...over,
})
const writeCert = (cert) => { mkdirSync(certDir, { recursive: true }); writeFileSync(certPath, JSON.stringify(cert, null, 2) + '\n') }

check('a valid dev-merge certificate skips the full suite and still runs the three repository checks', () => {
  writeCert(goodCert())
  const s0 = suiteRuns().length
  const o0 = otherRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 0)
  assert.equal(otherRuns().length - o0, 3)
  assert.match(r.stdout, /gate: certificate [a-f0-9]{12} \(dev-merge, \d+ min ago\) — suite not re-run/)
  assert.doesNotMatch(r.stdout, /testing: run-all-tests/)
})

check('an impact-only certificate (full:false) never skips the suite and says why', () => {
  writeCert(goodCert({ full: false, tested: 12, total: 120 }))
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /certificate is impact-only — running full suite at promotion/)
})

check('a certificate missing full, or with tested != total, never skips the suite', () => {
  const legacy = goodCert()
  delete legacy.full
  writeCert(legacy)
  const s0 = suiteRuns().length
  let r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /certificate is impact-only — running full suite at promotion/)
  writeCert(goodCert({ tested: 119, total: 120 }))
  const s1 = suiteRuns().length
  r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s1, 1)
  assert.match(r.stdout, /\(counts\)/)
})

check('an absent certificate runs the full suite fresh with --no-cache and --jobs 8', () => {
  rmSync(certPath, { force: true })
  const s0 = suiteRuns().length
  const o0 = otherRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.equal(otherRuns().length - o0, 3)
  assert.match(suiteRuns().at(-1), /--no-cache --jobs 8$/)
  assert.match(r.stdout, /no valid certificate .* \(absent\) — running the full suite/)
})

check('a failed gate (ok:false) never skips the suite', () => {
  writeCert(goodCert({ ok: false }))
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /\(not-green\)/)
})

check('a green gate that was never merged (no mergedSha) never skips the suite', () => {
  const cert = goodCert()
  delete cert.mergedSha
  writeCert(cert)
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /\(not-merged\)/)
})

check('a certificate for another tree never skips the suite', () => {
  writeCert(goodCert({ tree: 'f'.repeat(40) }))
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /\(tree\)/)
})

check('a certificate for another runtime (node/platform/arch) never skips the suite', () => {
  writeCert(goodCert({ env: { ...gateEnvironment(), arch: 'other-arch' } }))
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /\(env\)/)
})

check('a certificate older than 24 h never skips the suite', () => {
  writeCert(goodCert({ mergedAt: new Date(Date.now() - GATE_CERTIFICATE_TTL_MS - 60000).toISOString() }))
  const s0 = suiteRuns().length
  const r = promote()
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /\(expired\)/)
})

check('--fresh-gate forces the full suite even with a valid certificate', () => {
  writeCert(goodCert())
  const s0 = suiteRuns().length
  const r = promote('--fresh-gate')
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(suiteRuns().length - s0, 1)
  assert.match(r.stdout, /--fresh-gate — running the full suite/)
  assert.doesNotMatch(r.stdout, /suite not re-run/)
})

check('--no-gate stays refused with force, a valid certificate and --fresh-gate', () => {
  writeCert(goodCert())
  const s0 = suiteRuns().length
  const o0 = otherRuns().length
  for (const extra of [['--no-gate'], ['--no-gate', '--fresh-gate']]) {
    const r = stable(['promote', full, '--apply', ...extra])
    assert.notEqual(r.status, 0)
    assert.match(r.stderr, /requires the full test suite/)
  }
  assert.equal(suiteRuns().length - s0, 0)
  assert.equal(otherRuns().length - o0, 0)
})

check('a red fresh gate stops the promotion and writes no certificate', () => {
  rmSync(certPath, { force: true })
  const red = stable(['promote', full, '--apply'], { KB_TEST_FAIL_SUITE: '1' })
  assert.notEqual(red.status, 0)
  assert.match(red.stderr, /The tests of /)
  assert.equal(existsSync(certPath), false)
})

rmSync(sandbox, { recursive: true, force: true })
console.log('\nSTABLE GATE CERTIFICATE — ' + passed + ' checks passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
