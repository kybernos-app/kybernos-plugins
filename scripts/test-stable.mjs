// `stable.mjs` keeps the app a person uses apart from the code being changed. This plays it on throw-away folders: a source
// repository with two versions, and a profile that loads its packages straight from it, as a developer's profile does.
//
//   node scripts/test-stable.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CORE_ROUTES, mustAnswer, applyRelink, expired, installerReasons, moved, notActivated, planRelink, versionRoots, snapshotData, restartLog } from './stable-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'kb-stable-')))
let passed = 0
let failed = 0
const check = (label, fn) => {
  try { fn(); passed += 1; console.log('  ok   ' + label) } catch (e) { failed += 1; console.log('  FAIL ' + label + '  -- ' + e.message.split('\n')[0]) }
}

const tree = join(sandbox, 'source')
const home = join(sandbox, 'dsh')
const profile = join(home, 'profiles', 'web')
const root = join(sandbox, 'stable')
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
const git = (...argv) => { const r = spawnSync('git', ['-C', tree, ...argv], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout.trim() }
const link = (path, target) => { mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path) }

check('batch snapshots keep dotfiles, spaces and links; skip engines and report partial failures', () => {
  const from = join(sandbox, 'batch source'), to = join(sandbox, 'batch target')
  put(join(from, '.hidden'), 'kept')
  put(join(from, 'kybernos', 'moteur', 'skip'), 'skip')
  for (let i = 0; i < 130; ++i) put(join(from, 'kybernos', 'item ' + i), String(i))
  link(join(from, 'shortcut'), '.hidden')
  let calls = 0
  assert.equal(snapshotData(from, to, (...args) => { calls++; return spawnSync(...args) }), 0)
  assert.equal(calls, 3)
  assert.equal(readlinkSync(join(to, 'shortcut')), '.hidden')
  assert.equal(readFileSync(join(to, '.hidden'), 'utf8'), 'kept')
  assert.equal(readFileSync(join(to, 'kybernos', 'item 129'), 'utf8'), '129')
  assert.equal(existsSync(join(to, 'kybernos', 'moteur')), false)
  assert.equal(snapshotData(from, join(sandbox, 'failed'), () => ({ status: 1 })), 3)
})
check('only new log bytes count; a shorter replacement log starts at zero', () => {
  const log = join(sandbox, 'boot.log')
  put(log, 'old\nnew'); assert.equal(restartLog(log, 4), 'new'); assert.equal(restartLog(log, 7), '')
  put(log, 'bad'); assert.equal(restartLog(log, 7), 'bad')
})

put(join(tree, '.gitignore'), 'node_modules/\n')
put(join(tree, 'packages', 'alpha', 'package.json'), '{"name":"@local/alpha"}\n')
put(join(tree, 'packages', 'alpha', 'version.txt'), 'one\n')
put(join(tree, 'packages', 'maison', 'extra', 'index.js'), 'export default 1\n')
put(join(tree, 'docs', 'beta', 'satellites.json'), JSON.stringify({ socle: { bundles: [{ nom: '@local/alpha' }] } }))
put(join(tree, 'packages', 'maison', 'node_modules', '.marker'), 'installed\n')
// The tests of a version, here one line each in a file outside it.
for (const name of ['run-all-tests', 'garde-depot', 'test-lifecycle-engine', 'test-paquet']) put(join(tree, 'scripts', name + '.mjs'), "import { appendFileSync } from 'node:fs'\nif ('" + name + "' === 'run-all-tests' && !process.argv.includes('--no-cache')) process.exit(1)\nappendFileSync(process.env.KB_TEST_RUNS, '" + name + "\\n')\n")
spawnSync('git', ['init', '-q', '-b', 'dev', tree])
git('config', 'user.email', 'test@example.invalid')
git('config', 'user.name', 'test')
git('add', '-A')
git('commit', '-q', '-m', 'first version')
const first = git('rev-parse', '--short=12', 'dev')

const pkgText = JSON.stringify({ name: 'web', dependencies: { '@local/alpha': 'link:' + join(tree, 'packages', 'alpha'), left: '1.0.0' }, dsh: { profile: { bundles: ['@local/alpha'] } } }, null, 2) + '\n'
put(join(profile, 'package.json'), pkgText)
const lockText = "importers:\n  .:\n    dependencies:\n      '@local/alpha':\n        specifier: link:" + join(tree, 'packages', 'alpha') + '\n        version: link:../../../source/packages/alpha\n'
put(join(profile, 'pnpm-lock.yaml'), lockText)
link(join(profile, 'node_modules', '@local', 'alpha'), join(tree, 'packages', 'alpha'))
link(join(profile, 'node_modules', 'extra'), '../../../../source/packages/maison/extra')
link(join(profile, 'node_modules', 'elsewhere'), join(sandbox, 'not-the-source'))
put(join(home, 'sessions', 'chat.jsonl'), 'a chat\n')
put(join(home, 'kybernos', 'moteur', 'engine.bin'), 'engine\n')
put(join(home, 'kybernos', 'memory.json'), '{}\n')
// A chat that is running from the second time one asks.
const actives = join(sandbox, 'actives.mjs')
put(actives, "import { appendFileSync, readFileSync } from 'node:fs'\nappendFileSync(process.env.KB_TEST_ASKED, 'x')\nconst n = readFileSync(process.env.KB_TEST_ASKED, 'utf8').length\nconsole.log(JSON.stringify({ current: null, others: n === 2 ? [{}] : [] }))\n")

// These tests stand in for an external terminal: never the session of the agent running them, whose id would make
// every --apply below look hosted. The hosted-chat refusal is exercised on purpose in its own fixture at the end.
const environment = { ...process.env, HOME: sandbox, DSH_HOME: home, KB_STABLE_ROOT: root, KB_SOURCE_TREE: tree, KB_STABLE_ACTIVES: actives, KB_TEST_ASKED: join(sandbox, 'asked'), KB_TEST_RUNS: join(sandbox, 'runs') }
delete environment.DSH_SESSION_ID
const cli = (...argv) => spawnSync('node', [join(here, 'stable.mjs'), ...argv, '--port', '1'], { encoding: 'utf8', env: environment })
const stable = (...argv) => cli(...argv, '--force')
const current = join(root, 'current')
const loads = () => readFileSync(join(profile, 'node_modules', '@local', 'alpha', 'version.txt'), 'utf8').trim()

check('a path of the source tree moves under the new root, any other stays', () => {
  assert.equal(moved('/a/src/packages/x', ['/a/src'], '/b/current'), '/b/current/packages/x')
  assert.equal(moved('/a/src-other/x', ['/a/src'], '/b/current'), null)
})

check('locally installed Studio survives a promotion without rewriting its manifest, lockfiles or link', () => {
  const p = join(sandbox, 'manual-profile')
  const studio = join(tree, 'artifacts', 'studio')
  put(join(studio, 'package.json'), '{}')
  put(join(p, 'package.json'), JSON.stringify({ dependencies: { studio: 'link:' + studio } }))
  for (const file of ['pnpm-lock.yaml', 'node_modules/.pnpm/lock.yaml']) {
    put(join(p, file), '  specifier: link:' + studio + '\n  version: link:../source/artifacts/studio\n')
  }
  link(join(p, 'node_modules', 'studio'), '../../source/artifacts/studio')
  assert.deepEqual(planRelink({ profileDir: p, fromRoots: [tree], toRoot: current }), { files: [], links: [] })
})

check('a checkout-only USB plugin stays linked when the pinned version predates it', () => {
  const usb = join(tree, 'packages', 'phone-usb')
  put(join(tree, '.git', 'info', 'exclude'), '/packages/phone-usb/\n')
  put(join(usb, 'package.json'), '{}')
  link(join(profile, 'node_modules', 'phone-usb'), usb)
  const result = stable('promote', first)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /2 package link\(s\) to re-point/)
  assert.equal(readlinkSync(join(profile, 'node_modules', 'phone-usb')), usb)
})

check('even force cannot skip the promotion gate', () => assert.notEqual(stable('promote', '--apply', '--no-gate').status, 0))
const dry = stable('promote')
check('without --apply nothing is written', () => {
  assert.equal(dry.status, 0, dry.stderr)
  assert.match(dry.stdout, /Nothing was changed/)
  assert.match(dry.stdout, /2 package link\(s\) to re-point/)
  assert.equal(existsSync(root), false)
  assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), pkgText)
})

put(join(tree, 'packages', 'alpha', 'draft.txt'), 'not committed\n')
check('before the first promote, work not committed is announced', () => assert.match(stable('promote').stdout, /1 file\(s\) under packages\/ are not committed/))
rmSync(join(tree, 'packages', 'alpha', 'draft.txt'))

check('stage runs all checks in a new clone without any restart, profile change or busy override', () => {
  const ref = git('rev-parse', 'dev')
  const staged = join(sandbox, 'staged')
  const runs = join(sandbox, 'staged-runs')
  const stage = (...args) => spawnSync('node', [join(here, 'stable.mjs'), 'stage', ...args], { encoding: 'utf8', env: { ...environment, KB_STABLE_ROOT: staged, KB_TEST_RUNS: runs, DSH_SESSION_ID: 'test-chat' } })
  assert.notEqual(stage(ref, '--no-gate').status, 0)
  assert.notEqual(stage('dev').status, 0)
  const result = stage(ref)
  assert.equal(result.status, 0, result.stderr)
  assert.notEqual(stage(ref).status, 0)
  assert.equal(existsSync(join(staged, 'versions', first, '.kb-tested')), true)
  assert.equal(existsSync(join(staged, 'current')), false)
  assert.equal(existsSync(join(staged, 'state.json')), false)
  assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), pkgText)
  assert.equal(readFileSync(runs, 'utf8').trim().split('\n').length, 4)
})
const cut = cli('promote', '--apply')
check('a chat that started during the tests stops the switch, and the app is untouched', () => {
  assert.notEqual(cut.status, 0)
  assert.match(cut.stderr, /1 chat\(s\) running\. The version is ready and the app was not touched/)
  assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), pkgText)
  assert.equal(existsSync(join(root, 'current')), false)
})
const again = cli('promote', '--apply')
check('promotion rechecks the full suite despite an earlier marker', () => {
  assert.equal(again.status, 0, again.stdout + again.stderr)
  assert.equal(readFileSync(join(sandbox, 'runs'), 'utf8').trim().split('\n').length, 8)
})
rmSync(root, { recursive: true, force: true })
put(join(profile, 'package.json'), pkgText)
put(join(profile, 'pnpm-lock.yaml'), lockText)
for (const [path, target] of [[join(profile, 'node_modules', '@local', 'alpha'), join(tree, 'packages', 'alpha')], [join(profile, 'node_modules', 'extra'), '../../../../source/packages/maison/extra']]) {
  rmSync(path)
  symlinkSync(target, path)
}

const done = stable('promote', '--apply')
check('promote makes the version and points the profile at it', () => {
  assert.equal(done.status, 0, done.stdout + done.stderr)
  assert.equal(readlinkSync(join(profile, 'node_modules', 'phone-usb')), join(tree, 'packages', 'phone-usb'))
  assert.equal(readlinkSync(current), join(root, 'versions', first))
  assert.equal(JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8')).dependencies['@local/alpha'], 'link:' + join(current, 'packages', 'alpha'))
  assert.equal(readlinkSync(join(profile, 'node_modules', '@local', 'alpha')), join(current, 'packages', 'alpha'))
  assert.equal(readlinkSync(join(profile, 'node_modules', 'extra')), join(current, 'packages', 'maison', 'extra'))
  assert.equal(readlinkSync(join(profile, 'node_modules', 'elsewhere')), join(sandbox, 'not-the-source'))
  assert.match(readFileSync(join(profile, 'pnpm-lock.yaml'), 'utf8'), /version: link:..\/..\/..\/stable\/current\/packages\/alpha/)
  assert.equal(existsSync(join(root, 'versions', first, 'packages', 'maison', 'node_modules', '.marker')), true)
  assert.match(done.stdout, /Restart Kybernos to load it/)
})

check('the data is copied beside it, not the engine', () => {
  const backup = JSON.parse(readFileSync(join(root, 'state.json'), 'utf8')).backup
  assert.equal(readFileSync(join(backup, 'data', 'sessions', 'chat.jsonl'), 'utf8'), 'a chat\n')
  assert.equal(existsSync(join(backup, 'data', 'kybernos', 'memory.json')), true)
  assert.equal(existsSync(join(backup, 'data', 'kybernos', 'moteur')), false)
  assert.equal(lstatSync(backup).mode & 0o077, 0)
})

writeFileSync(join(tree, 'packages', 'alpha', 'version.txt'), 'two\n')
git('commit', '-q', '-am', 'second version')
const second = git('rev-parse', '--short=12', 'dev')
check('a change of the code does not reach the app until it is promoted', () => assert.equal(loads(), 'one'))

const next = stable('promote', '--apply')
check('the next promote switches the version', () => {
  assert.equal(next.status, 0, next.stdout + next.stderr)
  assert.equal(loads(), 'two')
  assert.equal(JSON.parse(readFileSync(join(root, 'state.json'), 'utf8')).previous, first)
})

const back = stable('rollback', '--apply')
check('rollback returns to the version before', () => {
  assert.equal(back.status, 0, back.stdout + back.stderr)
  assert.equal(readlinkSync(current), join(root, 'versions', first))
  assert.equal(loads(), 'one')
  assert.equal(readFileSync(join(home, 'sessions', 'chat.jsonl'), 'utf8'), 'a chat\n')
})

// A restart program that always fails: the promote must undo itself.
put(join(root, 'restart'), '#!/bin/sh\nexit 1\n')
chmodSync(join(root, 'restart'), 0o755)
const broken = stable('promote', second, '--apply')
check('a version that does not start is undone', () => {
  assert.notEqual(broken.status, 0)
  assert.match(broken.stdout, /going back/)
  assert.equal(readlinkSync(current), join(root, 'versions', first))
  assert.equal(loads(), 'one')
})
rmSync(join(root, 'restart'))

// From a profile never separated, rollback gives the profile back exactly.
rmSync(root, { recursive: true, force: true })
put(join(profile, 'package.json'), pkgText)
put(join(profile, 'pnpm-lock.yaml'), lockText)
for (const [path, target] of [[join(profile, 'node_modules', '@local', 'alpha'), join(tree, 'packages', 'alpha')], [join(profile, 'node_modules', 'extra'), '../../../../source/packages/maison/extra']]) {
  rmSync(path)
  symlinkSync(target, path)
}
stable('promote', '--apply')
const undone = stable('rollback', '--apply')
check('rollback of the first separation puts the profile back as it was', () => {
  assert.equal(undone.status, 0, undone.stdout + undone.stderr)
  assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), pkgText)
  assert.equal(readFileSync(join(profile, 'pnpm-lock.yaml'), 'utf8'), lockText)
  assert.equal(readlinkSync(join(profile, 'node_modules', 'extra')), '../../../../source/packages/maison/extra')
  assert.equal(existsSync(current), false)
})

check('a core package not linked yet, or a package gone, asks for the installer', () => {
  assert.deepEqual(installerReasons({ profileDir: profile, toRoot: tree, core: ['@local/alpha'] }), [])
  assert.deepEqual(installerReasons({ profileDir: profile, toRoot: tree, core: ['@local/beta'] }), ['@local/beta is new and not linked yet'])
})
// A package linked into an OLD version of the stable copy (the installer does it for a bundle it adds): the old folder is pruned by
// the next promotion, so the promotion must re-point that link too, or the app starts without the package (the Vault, 2026-12-04).
{
  const versions = join(sandbox, 'stable-old', 'versions')
  const newRoot = join(sandbox, 'stable-old', 'current')
  const old = join(versions, 'aa9c7265704b')
  const p2 = join(sandbox, 'profile-old')
  put(join(p2, 'package.json'), JSON.stringify({ name: 'web', dependencies: { '@local/vault': 'link:' + join(old, 'packages', 'vault'), '@local/other': 'link:' + join(tree, 'packages', 'alpha') } }, null, 2) + '\n')
  link(join(p2, 'node_modules', '@local', 'vault'), join(old, 'packages', 'vault'))
  link(join(p2, 'node_modules', '@local', 'relative'), '../../../stable-old/versions/aa9c7265704b/packages/relative')
  check('the version folders the profile still links into are found, even when pruned', () => assert.deepEqual(versionRoots(p2, versions), [old]))
  check('a link into an old version is re-pointed to current, one into the source tree is not touched by it', () => {
    const plan = planRelink({ profileDir: p2, fromRoots: versionRoots(p2, versions), toRoot: newRoot })
    applyRelink(plan)
    assert.equal(JSON.parse(readFileSync(join(p2, 'package.json'), 'utf8')).dependencies['@local/vault'], 'link:' + join(newRoot, 'packages', 'vault'))
    assert.equal(JSON.parse(readFileSync(join(p2, 'package.json'), 'utf8')).dependencies['@local/other'], 'link:' + join(tree, 'packages', 'alpha'))
    assert.equal(readlinkSync(join(p2, 'node_modules', '@local', 'vault')), join(newRoot, 'packages', 'vault'))
    assert.equal(readlinkSync(join(p2, 'node_modules', '@local', 'relative')), join(newRoot, 'packages', 'relative'))
    assert.deepEqual(versionRoots(p2, versions), [])
  })
}
check('old versions go, never the ones in use', () => assert.deepEqual(expired(['a', 'b', 'c', 'd', 'e'], 2, ['a']), ['b', 'c']))
check('after a restart, what answered before must answer; the app being off, what the profile loads (R22-35)', () => {
  assert.deepEqual(mustAnswer(['/kybernos-hub/state'], ['@local/kybernos']), ['/kybernos-hub/state'])
  assert.deepEqual(mustAnswer([], ['@local/kybernos', '@local/other']), [CORE_ROUTES.kybernos])
  assert.deepEqual(mustAnswer([], undefined), [])
})
check('the count of entries that did not start is the last one said', () => {
  assert.equal(notActivated('dsh: warning: 5 entries did not activate\n…\ndsh: warning: 1 entry did not activate\n'), 1)
  assert.equal(notActivated('all fine'), 0)
})

// The runner of the one-click update (packages/kybernos-maintenance): the same promote, started the way the app starts it, with the answer left in a file.
rmSync(root, { recursive: true, force: true })
put(join(profile, 'package.json'), pkgText)
put(join(profile, 'pnpm-lock.yaml'), lockText)
for (const [path, target] of [[join(profile, 'node_modules', '@local', 'alpha'), join(tree, 'packages', 'alpha')], [join(profile, 'node_modules', 'extra'), '../../../../source/packages/maison/extra']]) {
  rmSync(path)
  symlinkSync(target, path)
}
const runner = join(here, '..', 'packages', 'kybernos-maintenance', 'stable-promote-run.mjs')
const result = () => JSON.parse(readFileSync(join(root, 'app-promote.json'), 'utf8'))
const click = () => spawnSync('node', [runner, root, join(here, 'stable.mjs'), '1'], { encoding: 'utf8', env: environment })
// A chat that is running when the click arrives: the answer says « busy », nothing is switched, and the chat is not cut.
rmSync(join(sandbox, 'asked'), { force: true })
writeFileSync(join(sandbox, 'asked'), 'x')
click()
check('a click while a chat runs leaves « busy », and the app untouched', () => {
  assert.equal(result().state, 'failed')
  assert.equal(result().why, 'busy')
  assert.equal(existsSync(current), false)
  assert.equal(readFileSync(join(profile, 'package.json'), 'utf8'), pkgText)
})
click()
check('a click with nothing running switches the version and says what is left to do', () => {
  const answer = result()
  assert.equal(answer.state, 'done')
  assert.equal(answer.code, 0)
  assert.equal(answer.why, 'restart-needed')
  assert.equal(typeof answer.finishedAt, 'number')
  assert.equal(readlinkSync(current), join(root, 'versions', second))
  assert.equal(loads(), 'two')
  assert.equal(readFileSync(join(root, 'app-promote.log'), 'utf8').length > 0, true)
  assert.equal(lstatSync(join(root, 'app-promote.log')).mode & 0o077, 0)
  assert.equal(lstatSync(join(root, 'app-promote.json')).mode & 0o077, 0)
})

// A direct `--apply` started from inside a hosted chat would kill the process that owns the restart, even with --force:
// it is refused before any mutation, while dry-runs stay allowed. Its own throw-away fixtures keep it isolated.
{
  const guardHome = join(sandbox, 'guard-home')
  const guardProfile = join(guardHome, 'profiles', 'web')
  const guardPkg = JSON.stringify({ name: 'web', dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2) + '\n'
  put(join(guardProfile, 'package.json'), guardPkg)
  const guardRoot = join(sandbox, 'guard-stable')
  const guardEnv = (stableRoot) => ({ ...environment, HOME: sandbox, DSH_HOME: guardHome, KB_STABLE_ROOT: stableRoot, KB_SOURCE_TREE: tree, DSH_SESSION_ID: 'fixture-chat' })
  const guardCli = (stableRoot, ...argv) => spawnSync('node', [join(here, 'stable.mjs'), ...argv, '--port', '1'], { encoding: 'utf8', env: guardEnv(stableRoot) })

  const refusedPromote = guardCli(guardRoot, 'promote', '--apply', '--force')
  check('a hosted promote --apply --force is refused before anything changes', () => {
    assert.notEqual(refusedPromote.status, 0)
    assert.match(refusedPromote.stderr, /Maintenance/)
    assert.equal(existsSync(guardRoot), false)
    assert.equal(readFileSync(join(guardProfile, 'package.json'), 'utf8'), guardPkg)
  })

  const dryPromote = guardCli(guardRoot, 'promote')
  check('a hosted promote dry-run is still allowed and writes nothing', () => {
    assert.equal(dryPromote.status, 0, dryPromote.stdout + dryPromote.stderr)
    assert.match(dryPromote.stdout, /Nothing was changed/)
    assert.equal(existsSync(guardRoot), false)
    assert.equal(readFileSync(join(guardProfile, 'package.json'), 'utf8'), guardPkg)
  })

  // A root with something to roll back to, so the refusal is proved to happen before the rollback itself.
  const rollbackRoot = join(sandbox, 'guard-rollback')
  const backup = join(rollbackRoot, 'backups', 'stamp')
  put(join(backup, 'profile', 'saved.json'), JSON.stringify({ profileDir: guardProfile, files: [], links: [] }, null, 2) + '\n')
  const stateText = JSON.stringify({ current: second, previous: first, backup, history: [] }, null, 2) + '\n'
  put(join(rollbackRoot, 'state.json'), stateText)

  const refusedRollback = guardCli(rollbackRoot, 'rollback', '--apply', '--force')
  check('a hosted rollback --apply --force is refused before anything changes', () => {
    assert.notEqual(refusedRollback.status, 0)
    assert.match(refusedRollback.stderr, /Maintenance/)
    assert.equal(readFileSync(join(rollbackRoot, 'state.json'), 'utf8'), stateText)
    assert.equal(readFileSync(join(guardProfile, 'package.json'), 'utf8'), guardPkg)
    assert.equal(existsSync(join(rollbackRoot, 'current')), false)
  })

  const dryRollback = guardCli(rollbackRoot, 'rollback')
  check('a hosted rollback dry-run is still allowed and writes nothing', () => {
    assert.equal(dryRollback.status, 0, dryRollback.stdout + dryRollback.stderr)
    assert.match(dryRollback.stdout, /Nothing was changed/)
    assert.equal(readFileSync(join(rollbackRoot, 'state.json'), 'utf8'), stateText)
    assert.equal(readFileSync(join(guardProfile, 'package.json'), 'utf8'), guardPkg)
    assert.equal(existsSync(join(rollbackRoot, 'current')), false)
  })
}

rmSync(sandbox, { recursive: true, force: true })
console.log('\nSTABLE APP — ' + passed + ' checks passed, ' + failed + ' failed')
process.exit(failed === 0 ? 0 : 1)
