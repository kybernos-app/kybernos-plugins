#!/usr/bin/env node
// The one-click update of a PROMOTED copy (owner, 2026-12-03: « yes, give my own copy its button »).
//
// The app the owner uses runs from `~/.kybernos-stable/versions/<commit>`, a clone of the repository: a git working tree, so the Suite update (a signed archive) refuses it,
// and what he needs is `scripts/stable.mjs promote` (take the newest `dev`, save the data, switch, restart, go back if it fails). This pins the host half of the button:
// what says an install is a promoted copy, what the app reports, the refusals, the detached runner that survives the restart, and the words a failure gets.
// No real app, no real git: the seams are doubles, and the runner is played against a fake `stable.mjs`.
//
//   node packages/kybernos-maintenance/test-stable-update.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { demarrerMiseAJour, dernierRun, estCopiePromue, gateProgress, lireCopiePromue, stableRoot, traiterStable } from './stable-update.mjs'

const ici = dirname(fileURLToPath(import.meta.url))
const bac = realpathSync(mkdtempSync(join(tmpdir(), 'kb-stable-update-')))
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }

// ── where the stable root is ─────────────────────────────────────────────────────────────────────────────────────
assert.equal(stableRoot({}, '/home/x'), '/home/x/.kybernos-stable')
assert.equal(stableRoot({ KB_STABLE_ROOT: '/elsewhere/stable' }, '/home/x'), '/elsewhere/stable')
assert.equal(stableRoot({ KB_STABLE_ROOT: '' }, '/home/x'), '/home/x/.kybernos-stable', 'an empty variable is no variable')
ok('the stable root is the one stable.mjs uses: KB_STABLE_ROOT, else ~/.kybernos-stable')

// ── what says « this is a promoted copy » ────────────────────────────────────────────────────────────────────────
const root = join(bac, 'stable')
const racine = join(root, 'versions', 'abc123abc123')
put(join(racine, 'VERSION'), '0.1.2\n')
put(join(root, 'state.json'), JSON.stringify({ current: 'abc123abc123', previous: null, history: [] }))
const sujets = ['fix(usage): a balance of zero draws no row', 'feat(maintenance): one button', 'x'.repeat(200), 'a', 'b', 'c', 'd']
const gitDouble = (rep = {}) => async (dir, args) => {
  const cle = args.join(' ')
  if (rep.panne === true) throw new Error('git is not here')
  if (cle === 'config remote.origin.url') return '/the/source/tree\n'
  if (cle === 'rev-parse --short=12 dev') return rep.dev ?? 'def456def456\n'
  if (cle === 'rev-list --count abc123abc123..dev') return rep.retard ?? '7\n'
  if (cle === 'log --no-merges --format=%s abc123abc123..dev') return sujets.join('\n') + '\n'
  throw new Error('unexpected git call: ' + cle + ' in ' + dir)
}
{
  const c = await lireCopiePromue({ root, racine }, { git: gitDouble() })
  assert.equal(c.promoted, true); assert.equal(c.courant, 'abc123abc123'); assert.equal(c.dev, 'def456def456'); assert.equal(c.retard, 7)
  assert.deepEqual(c.nouveautes, sujets, 'every change, whole'); assert.equal(c.nombre, 7)
  const merge = await lireCopiePromue({ root, racine }, { git: gitDouble({ retard: '9\n' }) }); assert.equal(merge.retard, 9); assert.equal(merge.nombre, 7, 'the merges are commits, not changes to read')
  assert.equal(c.nouveautes[0], sujets[0])
  ok('a copy under <root>/versions/ with a state file reports where it is, where dev is, and what is new, all of it')

  assert.equal(await lireCopiePromue({ root, racine: join(bac, 'a-checkout') }, { git: gitDouble() }), null, 'a checkout outside the root')
  assert.equal(await lireCopiePromue({ root: join(bac, 'no-root'), racine }, { git: gitDouble() }), null, 'no root at all')
  assert.equal(await lireCopiePromue({ root, racine: join(root, 'versions-not', 'x') }, { git: gitDouble() }), null, 'a folder that only looks like it')
  const sansEtat = join(bac, 'stable2'); put(join(sansEtat, 'versions', 'abc', 'VERSION'), '1\n')
  assert.equal(await lireCopiePromue({ root: sansEtat, racine: join(sansEtat, 'versions', 'abc') }, { git: gitDouble() }), null, 'no state.json: nothing was ever promoted here')
  assert.equal(await lireCopiePromue({ root, racine }, { git: gitDouble({ panne: true }) }), null, 'git unavailable: not announced, never thrown')
  assert.equal(await lireCopiePromue({ root, racine }, { git: gitDouble({ retard: 'not a number' }) }), null, 'an unreadable count is not announced')
  ok('anything else is not a promoted copy (a checkout, no root, no state, no git): null, never a throw')

  const aJour = await lireCopiePromue({ root, racine }, { git: gitDouble({ retard: '0\n', dev: 'abc123abc123\n' }) })
  assert.equal(aJour.retard, 0)
  ok('already on the newest dev: reported, with nothing behind')
}

// ── the last run, read from its file ─────────────────────────────────────────────────────────────────────────────
{
  assert.equal(dernierRun(root, {}), null, 'no run yet')
  put(join(root, 'app-promote.json'), JSON.stringify({ state: 'done', startedAt: 10, finishedAt: 20, why: null }))
  assert.equal(dernierRun(root, {}).state, 'done')
  put(join(root, 'app-promote.json'), JSON.stringify({ state: 'running', pid: 4242, startedAt: 10 }))
  assert.equal(dernierRun(root, { vivant: () => true }).state, 'running')
  const mort = dernierRun(root, { vivant: () => false })
  assert.equal(mort.state, 'failed'); assert.equal(mort.why, 'interrupted', 'a run whose process is gone did not finish')
  put(join(root, 'app-promote.json'), '{ not json')
  assert.equal(dernierRun(root, {}), null, 'a damaged file is no run')
  rmSync(join(root, 'app-promote.json'))
  ok('the last run is read from its file; a run whose process died is told as interrupted; a damaged file is ignored')
}

// ── starting it ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const lances = []
  const d = (extra = {}) => ({ git: gitDouble(), actifs: async () => [], maintenant: () => 1000, vivant: () => true, lancer: (cmd, args, opts) => { lances.push({ cmd, args, opts, ecrit: existsSync(join(root, 'app-promote.json')) }) }, ...extra })
  const session = process.env.DSH_SESSION_ID
  process.env.DSH_SESSION_ID = 'fixture-chat'
  let r
  try {
    r = await demarrerMiseAJour({ root, racine, port: 3080 }, d())
    assert.equal(process.env.DSH_SESSION_ID, 'fixture-chat')
    assert.equal(lances[0].opts.env.DSH_SESSION_ID, undefined)
  } finally {
    if (session === undefined) delete process.env.DSH_SESSION_ID
    else process.env.DSH_SESSION_ID = session
  }
  assert.deepEqual({ ok: r.ok, startedAt: r.startedAt, from: r.from, to: r.to }, { ok: true, startedAt: 1000, from: 'abc123abc123', to: 'def456def456' })
  assert.equal(lances.length, 1)
  assert.equal(lances[0].ecrit, true, 'the « running » file is written BEFORE the runner starts, so the first look already sees it')
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'app-promote.json'), 'utf8')).state, 'running')
  assert.equal(lances[0].cmd, process.execPath)
  assert.deepEqual(lances[0].args, [join(ici, 'stable-promote-run.mjs'), root, join(racine, 'scripts', 'stable.mjs'), '3080'], 'fixed arguments: this plugin\'s runner, the root, THIS version\'s stable.mjs, the page\'s port')
  assert.equal(lances[0].opts.detached, true, 'detached: the runner outlives the app it restarts')
  assert.equal(lances[0].opts.stdio, 'ignore')
  ok('starting writes the running file, then launches the runner detached, with fixed arguments and the page\'s own port')

  // refusals
  lances.length = 0
  assert.equal((await demarrerMiseAJour({ root, racine, port: 3080 }, d())).error, 'already-running', 'a run is going: no second one')
  rmSync(join(root, 'app-promote.json'))
  assert.equal((await demarrerMiseAJour({ root: join(bac, 'none'), racine: join(bac, 'co'), port: 3080 }, d())).error, 'not-promoted')
  assert.equal((await demarrerMiseAJour({ root, racine, port: 3080 }, d({ git: gitDouble({ retard: '0\n' }) }))).error, 'up-to-date', 'nothing newer: nothing to start')
  assert.equal(lances.length, 0, 'no refusal launches anything')
  assert.equal(existsSync(join(root, 'app-promote.json')), false, 'and none leaves a file behind')
  // a run that finished long ago does not block a new one
  put(join(root, 'app-promote.json'), JSON.stringify({ state: 'failed', startedAt: 1, finishedAt: 2, why: 'busy' }))
  assert.equal((await demarrerMiseAJour({ root, racine, port: 3080 }, d())).ok, true)
  rmSync(join(root, 'app-promote.json'))
  // the launch itself failing is a refusal in words, the file is taken back
  const casse = await demarrerMiseAJour({ root, racine, port: 3080 }, d({ lancer: () => { throw new Error('no node') } }))
  assert.equal(casse.ok, false); assert.equal(casse.error, 'launch-failed'); assert.equal(existsSync(join(root, 'app-promote.json')), false, 'no « running » left for a run that never started')
  ok('refused while a run goes, off a promoted copy, or with nothing newer; a launch that fails leaves nothing behind')

  // a chat running refuses it HERE, before anything is written or launched, and names it
  lances.length = 0
  let demande = null
  const occ = await demarrerMiseAJour({ root, racine, port: 3080 }, d({ actifs: async (r, p) => { demande = [r, p]; return ['Lecture seule : liste les', 'two\nlines', 'b', 'c', 'x'.repeat(200)] } }))
  assert.equal(occ.ok, false); assert.equal(occ.error, 'busy'); assert.equal(occ.count, 5, 'every chat counted')
  assert.deepEqual(occ.chats.slice(0, 3), ['Lecture seule : liste les', 'two lines', 'b'], 'three titles at most, each one line')
  assert.equal(occ.chats.length, 3)
  assert.deepEqual(demande, [racine, 3080], 'asked with THIS version and the page\'s port')
  assert.equal((await demarrerMiseAJour({ root, racine, port: 3080 }, d({ actifs: async () => null }))).error, 'busy-unknown', 'cannot tell: refused, like stable.mjs')
  assert.equal(lances.length, 0, 'nothing launched'); assert.equal(existsSync(join(root, 'app-promote.json')), false, 'and no file written')
  ok('a running chat (or no way to tell) refuses the start at once, before any file or launch, with the titles of what runs')
  // the person chose « stop these chats and update »: no question asked, and the runner is told to force
  let compte = 0
  const force = await demarrerMiseAJour({ root, racine, port: 3080, force: true }, d({ actifs: async () => { compte += 1; return ['x'] } }))
  assert.equal(force.ok, true); assert.equal(compte, 0, 'the running chats are not asked for')
  assert.equal(lances.length, 1); assert.equal(lances[0].args[lances[0].args.length - 1], 'force', 'the runner gets force')
  rmSync(join(root, 'app-promote.json')); lances.length = 0
  ok('stop and update: the start goes through running chats and tells the runner to force')
}

// ── the route: what the page may ask ─────────────────────────────────────────────────────────────────────────────
{
  const d = (extra = {}) => ({ git: gitDouble(), actifs: async () => [], maintenant: () => 5, vivant: () => true, lancer: () => {}, ...extra })
  const lire = await traiterStable({ method: 'GET', root, racine, port: 3080 }, d())
  assert.equal(lire.status, 200); assert.equal(lire.body.ok, true); assert.equal(lire.body.promoted, true); assert.equal(lire.body.retard, 7); assert.equal(lire.body.run, null)
  const hors = await traiterStable({ method: 'GET', root: join(bac, 'none'), racine: join(bac, 'co'), port: 3080 }, d())
  assert.deepEqual(hors, { status: 200, body: { ok: true, promoted: false } }, 'off a promoted copy the answer is « no », never an error')
  ok('GET says what this copy is, or plainly « not promoted »')

  // Lightweight run-only poll (global update badge): no git at all, just the run file (and gate progress).
  const sansGit = { ...d(), git: async () => { throw new Error('git must not run for ?run=1') } }
  assert.equal(estCopiePromue({ root, racine }, sansGit), true)
  assert.equal(estCopiePromue({ root, racine: join(bac, 'a-checkout') }, sansGit), false)
  put(join(root, 'app-promote.json'), JSON.stringify({ state: 'running', pid: 4242, startedAt: 5, to: 'def456def456' }))
  const leger = await traiterStable({ method: 'GET', root, racine, port: 3080, runSeul: true }, d({ git: async () => { throw new Error('git must not run for ?run=1') } }))
  assert.equal(leger.status, 200); assert.equal(leger.body.ok, true); assert.equal(leger.body.promoted, true)
  assert.equal(leger.body.run.state, 'running'); assert.equal(leger.body.run.startedAt, 5)
  assert.equal('retard' in leger.body, false, 'the lightweight answer carries no git-derived fields')
  const legerHors = await traiterStable({ method: 'GET', root: join(bac, 'none'), racine: join(bac, 'co'), port: 3080, runSeul: true }, sansGit)
  assert.deepEqual(legerHors, { status: 200, body: { ok: true, promoted: false, run: null } }, 'not a promoted copy: plainly false, no run')
  rmSync(join(root, 'app-promote.json'))
  ok('GET ?run=1 answers promoted + run without launching git; off a promoted copy it is plainly false; the full GET is unchanged')

  const sans = await traiterStable({ method: 'POST', origin: '', corps: { confirm: true }, root, racine, port: 3080 }, d())
  assert.equal(sans.status, 403); assert.equal(sans.body.ok, false, 'a write needs a browser\'s Origin')
  const sansConfirm = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: {}, root, racine, port: 3080 }, d())
  assert.equal(sansConfirm.status, 400); assert.equal(sansConfirm.body.error, 'confirmation-required')
  const faux = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: 'yes' }, root, racine, port: 3080 }, d())
  assert.equal(faux.status, 400, 'only the boolean true confirms')
  const ouvert = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true }, root, racine, port: 3080 }, d())
  assert.equal(ouvert.status, 202); assert.equal(ouvert.body.ok, true); assert.equal(ouvert.body.startedAt, 5)
  const encore = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true }, root, racine, port: 3080 }, d())
  assert.equal(encore.status, 409); assert.equal(encore.body.error, 'already-running')
  const suivi = await traiterStable({ method: 'GET', root, racine, port: 3080 }, d())
  assert.equal(suivi.body.run.state, 'running'); assert.equal(suivi.body.run.startedAt, 5)
  assert.equal((await traiterStable({ method: 'PUT', root, racine, port: 3080 }, d())).status, 405)
  rmSync(join(root, 'app-promote.json'))
  const nonPromue = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true }, root: join(bac, 'none'), racine: join(bac, 'co'), port: 3080 }, d())
  assert.equal(nonPromue.status, 409); assert.equal(nonPromue.body.error, 'not-promoted')
  const occupe = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true }, root, racine, port: 3080 }, d({ actifs: async () => ['Une'] }))
  assert.deepEqual(occupe, { status: 409, body: { ok: false, error: 'busy', chats: ['Une'], count: 1 } })
  const force = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true, force: true }, root, racine, port: 3080 }, d({ actifs: async () => ['Une'] }))
  assert.equal(force.status, 202, 'force: true goes through running chats')
  rmSync(join(root, 'app-promote.json'))
  const pasVrai = await traiterStable({ method: 'POST', origin: 'http://127.0.0.1:3080', corps: { confirm: true, force: 'yes' }, root, racine, port: 3080 }, d({ actifs: async () => ['Une'] }))
  assert.equal(pasVrai.status, 409, 'only the boolean true forces')
  ok('POST needs an Origin and the boolean confirmation, answers 202 once, 409 while it runs or off a promoted copy; PUT is 405')
}

// ── how far the tests of the running promote are ─────────────────────────────────────────────────────────────────
{
  const sha = 'def456def456'
  const dir = join(root, 'versions', sha)
  const log = join(dir, '.kb-gate.log')
  const step = (n, t = 40) => `[tests] progress ${n}/${t} files checked; final verdict pending\n`
  const run = { state: 'running', pid: 4242, startedAt: 1000, to: sha }
  const read = async (r = run) => {
    put(join(root, 'app-promote.json'), JSON.stringify(r))
    return (await traiterStable({ method: 'GET', root, racine, port: 3080 }, { git: gitDouble(), vivant: () => true })).body.run
  }
  assert.equal('progress' in await read(), false, 'no log yet: no count')
  put(log, 'SECRET line\n' + step(10) + step(25))
  const seen = await read()
  assert.deepEqual(seen.progress, { checked: 25, total: 40 }, 'the latest count')
  assert.equal(JSON.stringify(seen).includes('SECRET'), false, 'no line of the log goes out')
  assert.deepEqual((await read({ ...run, to: sha + 'a'.repeat(28) })).progress, { checked: 25, total: 40 }, 'a full commit id finds the same folder')
  assert.equal('progress' in await read({ ...run, state: 'done' }), false, 'only while it runs')

  utimesSync(log, 500, 500)
  assert.equal(gateProgress(root, { ...run, startedAt: 500001 }), null, 'a log not written since the start is an earlier try')
  put(log, step(39) + '[tests] ticket 7: 3 worker(s), waited 0s\n')
  assert.equal(gateProgress(root, run), null, 'a new ticket clears the counts of an earlier try')
  put(log, step(39) + '\n40 test files in 12.5 s: 40 green, 0 RED\nother output\n')
  assert.deepEqual(gateProgress(root, run), { checked: 40, total: 40 }, 'the final summary counts every file')
  put(log, step(12) + step(30).trimEnd())
  assert.deepEqual(gateProgress(root, run), { checked: 12, total: 40 }, 'a line still being written waits')
  put(log, step(41) + '  ' + step(5))
  assert.equal(gateProgress(root, run), null, 'impossible or quoted counts are ignored')
  put(log, step(3) + 'x'.repeat(70 * 1024) + '\n')
  assert.equal(gateProgress(root, run), null, 'only the end of the log is read')
  put(log, 'x'.repeat(70 * 1024) + '\n' + step(31))
  assert.deepEqual(gateProgress(root, run), { checked: 31, total: 40 })

  put(join(bac, 'outside', '.kb-gate.log'), step(9))
  for (const to of ['../../outside', '/etc', sha + '/..', '', null, 12]) assert.equal(gateProgress(root, { ...run, to }), null, 'not a commit id: ' + to)
  rmSync(log)
  symlinkSync(join(bac, 'outside', '.kb-gate.log'), log)
  assert.equal(gateProgress(root, run), null, 'a linked log is not followed')
  rmSync(dir, { recursive: true })
  symlinkSync(join(bac, 'outside'), dir)
  assert.equal(gateProgress(root, run), null, 'a linked folder is not followed')
  rmSync(dir)
  rmSync(join(root, 'app-promote.json'))
  ok('a running promote tells how many test files are checked: fresh, bounded, from its own candidate only, and never a line of the log')
}

// ── the runner, for real, against a fake stable.mjs ──────────────────────────────────────────────────────────────
{
  const cas = (nom, corps, code) => {
    const rt = join(bac, 'run-' + nom)
    const script = join(bac, 'fake-' + nom + '.mjs')
    put(script, corps + '\nprocess.exit(' + code + ')\n')
    put(join(rt, 'app-promote.json'), JSON.stringify({ state: 'running', pid: null, startedAt: 77, from: 'aaa', to: 'bbb' }))
    const r = spawnSync(process.execPath, [join(ici, 'stable-promote-run.mjs'), rt, script, '3080'], { encoding: 'utf8', env: { ...process.env, FAKE_ARGV_OUT: join(rt, 'argv.json') } })
    assert.equal(r.status, 0, 'the runner itself always ends well: ' + r.stderr)
    return { res: JSON.parse(readFileSync(join(rt, 'app-promote.json'), 'utf8')), log: readFileSync(join(rt, 'app-promote.log'), 'utf8'), rt }
  }
  const argvOut = "import { writeFileSync } from 'node:fs'\nwriteFileSync(process.env.FAKE_ARGV_OUT, JSON.stringify(process.argv.slice(2)))\n"
  const fait = cas('done', argvOut + "console.log('✓ bbb is running and answers.')", 0)
  assert.equal(fait.res.state, 'done'); assert.equal(fait.res.why, null); assert.equal(fait.res.code, 0)
  assert.equal(fait.res.startedAt, 77); assert.equal(fait.res.from, 'aaa'); assert.equal(fait.res.to, 'bbb', 'what the start wrote is kept')
  assert.ok(typeof fait.res.finishedAt === 'number' && fait.res.finishedAt >= 77)
  assert.deepEqual(JSON.parse(readFileSync(join(fait.rt, 'argv.json'), 'utf8')), ['promote', '--apply', '--port', '3080'], 'never --force: a chat that runs is never cut from a button')
  assert.match(fait.log, /bbb is running/)
  assert.equal(statSync(join(fait.rt, 'app-promote.log')).mode & 0o077, 0, 'the log is the owner\'s alone')
  const pinned = join(bac, 'pinned')
  const sha = '1'.repeat(40)
  const target = join(pinned, 'stable.mjs')
  put(target, argvOut)
  mkdirSync(join(pinned, 'current'))
  const runPinned = (from, to, status) => {
    put(join(pinned, 'app-promote.json'), JSON.stringify({ state: 'running', from, to }))
    put(join(pinned, 'dsh-relance.mjs'), `console.log(${JSON.stringify(status)})`)
    const r = spawnSync(process.execPath, [join(ici, 'stable-promote-run.mjs'), pinned, target, '3080', 'candidate', to], { env: { ...process.env, FAKE_ARGV_OUT: join(pinned, 'argv.json') }, timeout: 5000 })
    assert.equal(r.status, 0)
    return JSON.parse(readFileSync(join(pinned, 'app-promote.json'), 'utf8')).state
  }
  const idle = '{"current":null,"others":[]}'
  assert.equal(runPinned('different', sha, idle), 'failed')
  assert.equal(runPinned('current', '--force', idle), 'failed')
  assert.equal(runPinned('current', sha, 'invalid response'), 'failed')
  assert.equal(existsSync(join(pinned, 'argv.json')), false)
  assert.equal(runPinned('current', sha, idle), 'done')
  assert.deepEqual(JSON.parse(readFileSync(join(pinned, 'argv.json'), 'utf8')), ['promote', sha, '--apply', '--port', '3080'])
  ok('local candidate requires an idle app, a fixed commit and a matching base; keeps the clone gate and never forces')
  const manuel = cas('manual', "console.log('✓ bbb is in place. Restart Kybernos to load it.')", 0)
  assert.equal(manuel.res.state, 'done'); assert.equal(manuel.res.why, 'restart-needed', 'no restart program: installed, but the person restarts')
  const occupe = cas('busy', "console.error('2 chat(s) running. Nothing was changed (--force to go on).')", 1)
  assert.equal(occupe.res.state, 'failed'); assert.equal(occupe.res.why, 'busy'); assert.equal(occupe.res.code, 1)
  const inconnu = cas('unknown', "console.error('Cannot tell whether a chat is running. Nothing was changed (--force to go on).')", 1)
  assert.equal(inconnu.res.why, 'busy', 'a chat that cannot be counted is treated as running')
  const casse = cas('broken', "console.error('✗ the app did not answer on port 3080 — going back')", 1)
  assert.equal(casse.res.state, 'failed'); assert.equal(casse.res.why, 'failed')
  const absent = join(bac, 'run-missing'); put(join(absent, 'app-promote.json'), JSON.stringify({ state: 'running', startedAt: 1 }))
  spawnSync(process.execPath, [join(ici, 'stable-promote-run.mjs'), absent, join(bac, 'does-not-exist.mjs'), '3080'], { encoding: 'utf8' })
  assert.equal(JSON.parse(readFileSync(join(absent, 'app-promote.json'), 'utf8')).state, 'failed', 'a stable.mjs that is not there is a failed run, not a stuck « running »')
  ok('the runner plays stable.mjs (promote --apply with tests, never --force), keeps what the start wrote, and tells done / restart needed / busy / failed')
}

// ── the wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const index = readFileSync(join(ici, 'index.js'), 'utf8')
  assert.ok(/path: '\/kybernos-maintenance\/stable'/.test(index), 'the route is registered')
  assert.ok(/origineOK\(req\)/.test(index.slice(index.indexOf("path: '/kybernos-maintenance/stable'"), index.indexOf('registered\')', index.indexOf("path: '/kybernos-maintenance/stable'")))), 'behind the same origin guard as its neighbours')
  assert.ok(/run=1/.test(index) && /runSeul/.test(index), 'the route forwards ?run=1 to the lightweight answer')
  const runner = readFileSync(join(ici, 'stable-promote-run.mjs'), 'utf8')
  assert.ok(/force === 'force' \? \['--force'\] : \[\]/.test(runner), 'the runner passes --force only when told force')
  ok('the route sits behind the origin guard; the runner forces only when told')
}

rmSync(bac, { recursive: true, force: true })
console.log('\n' + pass + ' checks passed')
