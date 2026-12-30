#!/usr/bin/env node
// The app you use, kept apart from the code you change.
//
//   node scripts/stable.mjs status
//   node scripts/stable.mjs stage <full commit>  test a new clone without touching the app or its profile
//   node scripts/stable.mjs promote [ref]     put a validated version (default: dev) under the app you use
//   node scripts/stable.mjs rollback          go back to what ran before the last promote
//   node scripts/stable.mjs pulse             build (if needed) and start the menu-bar widget of the app you use (also done by promote and rollback)
//
// `promote` and `rollback` only describe what they would do until `--apply` is added.
// Options: --apply, --force (although a chat is running), --fresh-gate (run the full suite even when a valid
// dev-merge certificate exists), --port <n> (default 3080). `--no-gate` is always refused.
//
// Before running the full suite on the clone of a commit, `promote` looks for the merge certificate left by
// `scripts/dev-merge.mjs` in the source repository's git common dir (`kybernos-gates/<full sha>.json`). A
// certificate with ok:true, full:true (the whole suite ran, not an impacted subset), mergedSha matching the commit,
// the clone's exact tree, the same Node/platform/arch and merged less than 24 h ago lets the promotion skip the
// suite; the three repository checks still run. Any other certificate runs the full suite fresh on the clone.
//
// Layout, outside the repository (`KB_STABLE_ROOT`, default `~/.kybernos-stable`):
//   versions/<commit>/   one clone per promoted version, never edited
//   current              a link to the version the profile loads
//   state.json           current, previous, history
//   backups/<stamp>/     the profile before each change, and a copy of the data
//   restart              a program that restarts the app you use (without it, you restart it yourself)
//
// See docs/dev/stable-and-dev.md.
import { spawnSync } from 'node:child_process'
import { accessSync, chmodSync, constants, cpSync, existsSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cookieDeSession } from './cdp-lib.mjs'
import { CORE_ROUTES, mustAnswer, applyRelink, expired, installerReasons, notActivated, planRelink, pointAt, restoreProfile, saveProfile, snapshotData, restartLog, versionRoots } from './stable-lib.mjs'
import { gateEnvironment, verifyGateCertificate } from './worktree-governance.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name, fallback) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : fallback)
const words = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--port')

const root = resolve(process.env.KB_STABLE_ROOT || join(homedir(), '.kybernos-stable'))
const dshHome = resolve(process.env.DSH_HOME || join(homedir(), '.dsh'))
const profileDir = join(dshHome, 'profiles', 'web')
const current = join(root, 'current')
const statePath = join(root, 'state.json')
const port = Number(option('--port', 3080))

const say = (...lines) => { for (const l of lines) console.log(l) }
const stop = (message, code = 1) => { console.error(message); process.exit(code) }
const run = (command, argv, options = {}) => spawnSync(command, argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options })
const git = (dir, ...argv) => {
  const r = run('git', ['-C', dir, ...argv])
  if (r.status !== 0) stop('git ' + argv.join(' ') + ' failed: ' + String(r.stderr).trim())
  return r.stdout.trim()
}
const readJson = (path, fallback) => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch (e) { return fallback } }
const isRunnable = (path) => { try { accessSync(path, constants.X_OK); return statSync(path).isFile() } catch (e) { return false } }

/** The checkout versions are taken from: the main one of this repository (a version's own clone points back to it through `origin`). */
const sourceTree = () => {
  if (process.env.KB_SOURCE_TREE) return realpathSync(process.env.KB_SOURCE_TREE)
  const main = dirname(git(here, 'rev-parse', '--path-format=absolute', '--git-common-dir'))
  if (existsSync(root) && realpathSync(main).startsWith(realpathSync(root) + '/')) return realpathSync(git(main, 'config', 'remote.origin.url'))
  return realpathSync(main)
}
/** The ways the profile may spell the source tree: its real path, and the `~/kybernos-plugins` alias when it leads there. */
const spellings = (tree) => {
  const alias = join(homedir(), 'kybernos-plugins')
  try { if (lstatSync(alias).isSymbolicLink() && realpathSync(alias) === tree) return [tree, alias] } catch (e) { /* no alias */ }
  return [tree]
}

/** Everything the profile may link into that `current` replaces: the code being changed, and any older version of the stable copy. */
const staleRoots = (tree) => [...spellings(tree), ...versionRoots(profileDir, join(root, 'versions'))]

const state = () => readJson(statePath, { current: null, previous: null, backup: null, history: [] })
const writeState = (next) => { mkdirSync(root, { recursive: true }); writeFileSync(statePath, JSON.stringify(next, null, 2) + '\n') }
const pointed = () => { try { return basename(readlinkSync(current)) } catch (e) { return null } }

const busyChats = () => {
  const program = process.env.KB_STABLE_ACTIVES || join(here, 'dsh-relance.mjs')
  const r = run('node', [program, 'actives', '--json', '--port', String(port)])
  try {
    const j = JSON.parse(r.stdout)
    return (j.current ? 1 : 0) + (Array.isArray(j.others) ? j.others.length : 0)
  } catch (e) { return null }
}
/** A restart cuts a chat in the middle of its work: stop here unless none is running, or `--force`. */
const refuseWhileBusy = (outcome) => {
  if (flag('--force')) return
  const chats = busyChats()
  if (chats !== 0) stop((chats === null ? 'Cannot tell whether a chat is running.' : chats + ' chat(s) running.') + ' ' + outcome + ' (--force to go on).')
}

/** The clone of one commit, made once. The installed dependencies git does not hold are copied beside it (links stay links). */
const prepare = (tree, sha) => {
  const dir = join(root, 'versions', sha)
  const done = join(dir, '.kb-ready')
  if (existsSync(done)) return dir
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dirname(dir), { recursive: true })
  const cloned = run('git', ['clone', '--quiet', '--local', '--no-checkout', tree, dir])
  if (cloned.status !== 0) stop('clone failed: ' + cloned.stderr.trim())
  git(dir, 'checkout', '--quiet', '--detach', sha)
  for (const name of readdirSync(join(tree, 'packages'))) {
    const from = join(tree, 'packages', name, 'node_modules')
    if (existsSync(from) && existsSync(join(dir, 'packages', name))) cpSync(from, join(dir, 'packages', name, 'node_modules'), { recursive: true, verbatimSymlinks: true })
  }
  writeFileSync(done, new Date().toISOString() + '\n')
  return dir
}

/** Workers requested from the full suite; the local admission guard may still cap the granted ticket. */
const GATE_JOBS = 8

/** Reads the dev-merge certificate for a full commit against the clone's exact tree and the current runtime. */
const gateCertificate = (source, dir, sha) => {
  const common = run('git', ['-C', source, 'rev-parse', '--git-common-dir'])
  if (common.status !== 0) return { ok: false, reason: 'no-git' }
  const tree = run('git', ['-C', dir, 'rev-parse', 'HEAD^{tree}'])
  if (tree.status !== 0) return { ok: false, reason: 'no-tree' }
  return verifyGateCertificate({
    commonDir: resolve(source, String(common.stdout).trim()),
    sha,
    tree: String(tree.stdout).trim(),
    env: gateEnvironment(),
  })
}

const gate = (dir, { source, sha, fresh = false } = {}) => {
  const log = join(dir, '.kb-gate.log')
  const env = { ...process.env }
  delete env.DSH_HOME
  const cert = sha ? gateCertificate(source, dir, sha) : null
  const useCertificate = !fresh && cert?.ok === true
  if (fresh) say('  gate: --fresh-gate — running the full suite')
  else if (useCertificate) say('  gate: certificate ' + sha.slice(0, 12) + ' (dev-merge, ' + Math.max(0, Math.round(cert.ageMs / 60000)) + ' min ago) — suite not re-run')
  else if (cert?.reason === 'impact-only') say('  gate: certificate is impact-only — running full suite at promotion')
  else if (cert?.reason) say('  gate: no valid certificate for ' + sha.slice(0, 12) + ' (' + cert.reason + ') — running the full suite')
  const scripts = useCertificate ? ['garde-depot', 'test-lifecycle-engine', 'test-paquet'] : ['run-all-tests', 'garde-depot', 'test-lifecycle-engine', 'test-paquet']
  for (const script of scripts) {
    say('  testing: ' + script + '…')
    const out = openSync(log, 'a')
    const argv = [join('scripts', script + '.mjs'), ...(script === 'run-all-tests' ? ['--no-cache', '--jobs', String(GATE_JOBS)] : [])]
    const r = spawnSync('node', argv, { cwd: dir, env, stdio: ['ignore', out, out] })
    closeSync(out)
    if (r.status !== 0) return { ok: false, log }
  }
  return { ok: true, log }
}

const errLog = join(dshHome, 'logs', 'dsh-web.err.log')
const logFrom = (offset) => restartLog(errLog, offset)
const logSize = () => { try { return statSync(errLog).size } catch (e) { return 0 } }
const pause = (ms) => new Promise((r) => setTimeout(r, ms))

const answers = async (path) => {
  const c = cookieDeSession('127.0.0.1:' + port)
  if (c === null) return false
  try { return (await fetch('http://127.0.0.1:' + port + path, { headers: { cookie: c.nom + '=' + c.valeur }, signal: AbortSignal.timeout(10000) })).status === 200 } catch (e) { return false }
}
const silent = async (paths) => { const got = await Promise.all(paths.map(answers)); return paths.filter((_, i) => got[i] !== true) }

/** The app answers a signed-in request, the essential plugins answer, and no more entries fail to start than before. */
const healthy = async ({ offset, before, routes }) => {
  const deadline = Date.now() + 120000
  let missing = null
  while (Date.now() < deadline) {
    if (await answers('/')) {
      missing = await silent(routes)
      if (missing.length === 0) {
        await pause(4000)
        const now = notActivated(logFrom(offset))
        return now <= before ? { ok: true } : { ok: false, why: now + ' entries did not start (before: ' + before + ')' }
      }
    }
    await pause(2000)
  }
  return { ok: false, why: missing === null ? 'the app did not answer on port ' + port : 'the app answers, but not ' + missing.join(', ') }
}

/**
 * The menu-bar half of the Widget module (kybernos-pulse/helper, a small Mac app) after a promotion or a rollback (batch 6, owner 2026-12-09: « le widget s'arrête à
 * chaque promotion et ne redémarre pas »). It used to be built by hand inside a version folder: nothing started it again after a restart, and the folder went away
 * with the old version. It is built into `<root>/pulse/` (outside the versions), again only when its sources changed, and started when it is not running. Only on a
 * Mac, only when the profile loads kybernos-pulse, and never a reason to fail: what happened is said in one line.
 */
const PULSE_BIN = 'Contents/MacOS/KybernosPulse'
const pulseHelper = () => {
  if (process.platform !== 'darwin') return 'skipped (not a Mac)'
  const bundles = readJson(join(profileDir, 'package.json'), {})?.dsh?.profile?.bundles
  if (!Array.isArray(bundles) || !bundles.includes('@local/kybernos-pulse')) return 'skipped (the Widget module is off)'
  const helper = join(current, 'packages', 'kybernos-pulse', 'helper')
  if (!existsSync(join(helper, 'build.sh'))) return 'skipped (this version has no menu-bar app)'
  const dir = join(root, 'pulse')
  const app = join(dir, 'Kybernos Pulse.app')
  const stamp = join(dir, 'sources.sha')
  const sum = run('git', ['-C', current, 'rev-parse', 'HEAD:packages/kybernos-pulse/helper'])
  const want = sum.status === 0 ? sum.stdout.trim() : ''
  let built = false
  if (!existsSync(join(app, PULSE_BIN)) || want === '' || readJson(stamp, null) !== want) {
    const b = run('bash', [join(helper, 'build.sh')], { cwd: helper })
    const out = String(b.stdout || '').trim().split('\n').pop()
    if (b.status !== 0 || !existsSync(join(out, PULSE_BIN))) return 'not started: the build failed (' + String(b.stderr || '').trim().split('\n').pop() + ')'
    mkdirSync(dir, { recursive: true })
    rmSync(app, { recursive: true, force: true })
    cpSync(out, app, { recursive: true })
    writeFileSync(stamp, JSON.stringify(want) + '\n')
    built = true
  }
  const running = run('pgrep', ['-f', PULSE_BIN]).status === 0
  // A new build replaces a running copy: the old one is asked to quit first (it holds nothing).
  if (running && !built) return 'running'
  if (running) { run('pkill', ['-f', PULSE_BIN]); spawnSync('sleep', ['1']) }
  const o = run('open', ['-g', app, '--args', '--port', String(port)])
  return o.status === 0 ? (built ? 'rebuilt and started' : 'started') : 'not started: open failed'
}

const restart = async () => {
  const program = join(root, 'restart')
  if (!isRunnable(program)) return { done: false }
  const offset = logSize()
  const before = notActivated(logFrom(Math.max(0, offset - 400000)))
  const known = Object.values(CORE_ROUTES)
  const quiet = await silent(known)
  const routes = mustAnswer(known.filter((p) => !quiet.includes(p)), readJson(join(profileDir, 'package.json'), {})?.dsh?.profile?.bundles)
  const r = run(program, [], { env: { ...process.env, DSH_HOME: dshHome } })
  if (r.status !== 0) return { done: true, ok: false, why: 'the restart program failed' }
  return { done: true, ...(await healthy({ offset, before, routes })) }
}

/** Puts `current` back on a version, or removes the link when there was none (the profile then loads the code being changed again). */
const leave = (version) => {
  if (version !== null) pointAt(current, join(root, 'versions', version))
  else rmSync(current, { force: true })
}

const status = () => {
  const tree = sourceTree()
  const s = state()
  const dev = git(tree, 'rev-parse', '--short=12', 'dev')
  const plan = pointed() === null ? null : planRelink({ profileDir, fromRoots: staleRoots(tree), toRoot: current })
  say('code being changed : ' + tree + ' (dev ' + dev + ')')
  say('app you use loads  : ' + (pointed() === null ? 'the code being changed (not separated yet)' : pointed()))
  if (plan !== null && plan.links.length > 0) say('  ⚠ ' + plan.links.length + ' package link(s) of the profile still point into the code being changed or an older version')
  if (s.current !== null) say('behind dev by      : ' + git(tree, 'rev-list', '--count', s.current + '..dev') + ' commit(s)')
  say('can go back to     : ' + (s.previous ?? (s.backup !== null ? 'the profile as it was before the last change' : 'nothing yet')))
}

const validateClone = (dir, sha, full, source, fresh = false) => {
  const tested = join(dir, '.kb-tested')
  if (git(dir, 'rev-parse', '--short=12', 'HEAD') !== sha || git(dir, 'status', '--porcelain', '--untracked-files=no')) stop('The candidate changed before testing.')
  const g = gate(dir, { source, sha: full, fresh })
  if (!g.ok) stop('The tests of ' + sha + ' fail (' + g.log + '). Nothing was changed.')
  if (git(dir, 'rev-parse', '--short=12', 'HEAD') !== sha || git(dir, 'status', '--porcelain', '--untracked-files=no')) stop('The candidate changed during testing.')
  writeFileSync(tested, new Date().toISOString() + '\n')
}

const stage = () => {
  if (args.length !== 2 || !/^[a-f0-9]{40}$/.test(args[1])) stop('Expected one full commit id.')
  const tree = sourceTree()
  const full = git(tree, 'rev-parse', args[1] + '^{commit}')
  const sha = git(tree, 'rev-parse', '--short=12', full)
  const dir = join(root, 'versions', sha)
  if (lstatSync(dir, { throwIfNoEntry: false }) || pointed() === sha) stop('The destination already exists. Nothing was changed.')
  // `stage` is an explicit test of a new clone: never satisfied by a merge certificate.
  validateClone(prepare(tree, sha), sha, full, tree, true)
  say('Validated ' + sha + '. The running app was not changed.')
}

/** Builds the Office editors again when the installed ones come from older sources. Never blocks a version: the old editors stay in place until the new ones are complete. */
const freshEditors = async (dir) => {
  const installed = readJson(join(dshHome, 'kybernos', 'kybernos-office', 'editors', 'manifest.json'), null)
  if (installed === null) return // never installed here: that is the person's choice
  const script = join(dir, 'packages', 'kybernos-office', 'build-editors.mjs')
  try {
    if (installed.version === (await import(pathToFileURL(script).href)).sourcesVersion()) return
    say('Office editors : built again, the installed ones are older')
    const r = run('node', [script, '--home', dshHome], { stdio: 'inherit' })
    if (r.status !== 0) say('⚠ the editors could not be built: the previous ones stay')
  } catch (e) { say('⚠ the editors could not be checked: ' + (e?.message ?? e)) }
}

const promote = async () => {
  if (flag('--no-gate')) stop('Stable promotion requires the full test suite.')
  const tree = sourceTree()
  const full = git(tree, 'rev-parse', (words[1] || 'dev') + '^{commit}')
  const sha = git(tree, 'rev-parse', '--short=12', full)
  const s = state()
  const from = pointed()
  say('version in use : ' + (from ?? 'the code being changed'))
  say('new version    : ' + sha + ' — ' + git(tree, 'log', '-1', '--format=%s', sha))
  if (s.current !== null && s.current !== sha) say(...git(tree, 'log', '--no-merges', '--format=  + %s', s.current + '..' + sha).split('\n').filter(Boolean).slice(0, 15))
  // A local plugin can be newer than the pinned revision. Only move checkout
  // packages present in that revision; links into expiring versions must move.
  const checkoutPackages = new Set(git(tree, 'ls-tree', '-d', '--name-only', sha + ':packages').split('\n'))
  const relink = () => planRelink({ profileDir, fromRoots: staleRoots(tree), toRoot: current, checkoutRoots: spellings(tree), checkoutPackages })
  const plan = relink()
  say('profile        : ' + plan.links.length + ' package link(s) to re-point' + (plan.links.length === 0 ? ' (already separated)' : ''))
  if (from === null) {
    // Until the first promotion the app loads the checkout itself, uncommitted work included.
    const loose = git(tree, 'status', '--porcelain', '--', 'packages').split('\n').filter(Boolean).length
    if (loose > 0) say('⚠ ' + loose + ' file(s) under packages/ are not committed: they are not in this version, so the app stops showing them')
  }
  if (!flag('--apply')) { say('', 'Nothing was changed. Add --apply to do it.'); return }

  refuseWhileBusy('Nothing was changed')
  const dir = prepare(tree, sha)
  validateClone(dir, sha, full, tree, flag('--fresh-gate'))
  // Asked again: the tests take minutes, long enough for a chat to have started.
  refuseWhileBusy('The version is ready and the app was not touched: run this again when they are done')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  const backup = join(root, 'backups', stamp)
  // The copy of the data holds the keys: only its owner may read it.
  mkdirSync(backup, { recursive: true, mode: 0o700 })
  chmodSync(root, 0o700)
  saveProfile(profileDir, join(backup, 'profile'))
  const snapshotAt = Date.now()
  const lost = snapshotData(dshHome, join(backup, 'data'), run)
  say('saved          : ' + backup + ' in ' + (Date.now() - snapshotAt) + ' ms' + (lost > 0 ? ' (' + lost + ' incomplete copy batches)' : ''))

  const undo = async (why) => {
    say('✗ ' + why + ' — going back')
    leave(from)
    restoreProfile(join(backup, 'profile'))
    const back = await restart()
    stop(back.done && back.ok ? 'Back to the previous version, and it answers.' : 'The profile is back as before. Restart Kybernos and check it.')
  }

  pointAt(current, dir)
  applyRelink(relink())
  const satellites = readJson(join(dir, 'docs', 'beta', 'satellites.json'), {})
  const reasons = installerReasons({ profileDir, toRoot: current, core: (satellites.socle?.bundles ?? []).map((b) => b.nom) })
  if (reasons.length > 0) {
    say('the packages changed, running the installer:', ...reasons.map((r) => '  · ' + r))
    const r = run('node', [join(current, 'scripts', 'dsh-lifecycle.mjs'), 'upgrade', '--source', current], { stdio: 'inherit', env: { ...process.env, DSH_HOME: dshHome } })
    if (r.status !== 0) await undo('the installer refused this version')
  }
  // The Office editors are built files beside the data, not part of a version: old ones keep an old look (a white page in dark mode, 2026-12-25).
  await freshEditors(dir)
  const started = await restart()
  if (started.done && !started.ok) await undo(started.why)

  const previous = from === sha ? s.previous : from
  writeState({ current: sha, previous, backup, history: [...s.history, { at: new Date().toISOString(), action: 'promote', from, to: sha }].slice(-30) })
  const versions = join(root, 'versions')
  const byAge = readdirSync(versions).sort((a, b) => statSync(join(versions, a)).mtimeMs - statSync(join(versions, b)).mtimeMs)
  for (const old of expired(byAge, 3, [sha, previous])) rmSync(join(versions, old), { recursive: true, force: true })
  for (const old of expired(readdirSync(join(root, 'backups')).sort(), 2, [stamp])) rmSync(join(root, 'backups', old), { recursive: true, force: true })
  say(started.done ? '✓ ' + sha + ' is running and answers.' : '✓ ' + sha + ' is in place. Restart Kybernos to load it.')
  say('menu-bar widget : ' + pulseHelper())
}

const rollback = async () => {
  const s = state()
  if (s.backup === null || !existsSync(join(s.backup, 'profile', 'saved.json'))) stop('Nothing to go back to.')
  say('version in use : ' + (pointed() ?? 'the code being changed'))
  say('going back to  : ' + (s.previous ?? 'the profile as it was before the last change'))
  say('data           : kept as it is now (the copy made before the change stays in ' + join(s.backup, 'data') + ')')
  if (!flag('--apply')) { say('', 'Nothing was changed. Add --apply to do it.'); return }
  refuseWhileBusy('Nothing was changed')
  leave(s.previous)
  restoreProfile(join(s.backup, 'profile'))
  const started = await restart()
  writeState({ current: s.previous, previous: null, backup: null, history: [...s.history, { at: new Date().toISOString(), action: 'rollback', from: s.current, to: s.previous }].slice(-30) })
  if (started.done && !started.ok) stop('Went back, but ' + started.why + '.')
  say(started.done ? '✓ went back, and the app answers.' : '✓ went back. Restart Kybernos to load it.')
  say('menu-bar widget : ' + pulseHelper())
}

// `pulse`: only the menu-bar widget step, without promoting anything (to bring it back by hand).
const pulse = () => { say('menu-bar widget : ' + pulseHelper()) }
const commands = { status, stage, promote, rollback, pulse }
// --force acknowledges busy chats, not loss of the process that owns the rollback.
if (process.env.DSH_SESSION_ID && flag('--apply') && ['promote', 'rollback'].includes(words[0])) {
  stop('Cannot restart from a hosted chat. Use Maintenance for a detached update or an external terminal for rollback. Nothing was changed.')
}
if (!Object.hasOwn(commands, words[0] ?? '')) stop('Usage: node scripts/stable.mjs status | stage <full commit> | promote [ref] [--apply] [--force] [--fresh-gate] [--port <n>] | rollback [--apply] | pulse', 64)
if (!existsSync(join(profileDir, 'package.json'))) stop('No DSH profile at ' + profileDir)
await commands[words[0]]()
