// Recette continue: repository packs, deterministic ranking, and a complete red -> fix -> green loop in a disposable ALM base.
//   node scripts/test-recette-continue.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadPacks } from './recette/lib/packs.mjs'
import { rankPacks, nextDue, proposals } from './recette/lib/planner.mjs'
import { readAlmHistory } from './recette/lib/journal.mjs'
import { runPack } from './recette/lib/alm-runner.mjs'
import { openContext, defaultProjectId } from './recette/lib/context.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url))
let checks = 0
const ok = (label, fn) => { try { fn(); checks += 1; console.log('  ok   ' + label) } catch (e) { console.log('  FAIL ' + label + ' — ' + (e && e.message)); throw e } }
const okAsync = async (label, fn) => { try { await fn(); checks += 1; console.log('  ok   ' + label) } catch (e) { console.log('  FAIL ' + label + ' — ' + (e && e.message)); throw e } }

console.log('── repository packs ──')
const packs = loadPacks(REPO)
ok('three packs are loaded and every case script exists in the repository', () => {
  assert.deepEqual(packs.map((p) => p.id), ['parcours-client', 'facturation-usage', 'securite-acces'])
  assert.deepEqual(packs.map((p) => p.cases.length), [13, 6, 10])
  for (const p of packs) for (const c of p.cases) assert.equal(existsSync(join(REPO, c.script)), true, c.script)
})

console.log('── planner ──')
ok('with no history the standing lane order recommends the client journey first', () => {
  const ranked = rankPacks({ packs, changes: [], now: Date.parse('2026-12-29T12:00:00Z') })
  const props = proposals(ranked)
  assert.equal(props[0].packId, 'parcours-client')
  assert.equal(props[1].packId, 'facturation-usage')
  assert.equal(props[2].packId, 'securite-acces')
  assert.equal(props[0].recommended, true)
  assert.equal(props.every((p) => p.due), true, 'never-run packs are due')
  assert.match(props[0].whyNow, /jamais exécuté/)
})
ok('for the same lane, the freshly changed or fixed pack passes the untouched one', () => {
  const now = Date.parse('2026-12-29T12:00:00Z')
  const mk = (id, ref) => ({ id, lane: 2, title: { en: id, fr: id }, summary: null, patterns: ['pkg/' + id + '/'], cases: [{ ref, script: 'x.mjs' }] })
  const a = mk('alpha', 'REC-A-01'); const b = mk('beta', 'REC-B-01')
  const lastPlayed = { alpha: new Date(now - 7200000).toISOString(), beta: new Date(now - 7200000).toISOString() }
  const ranked = rankPacks({
    packs: [a, b], now, lastPlayed,
    changes: [{ sha: 'b'.repeat(40), date: new Date(now - 3600000).toISOString(), subject: 'fix beta', files: ['pkg/beta/service.mjs'] }],
    fixedBugs: [{ id: 'bug-b', at: new Date(now - 1800000).toISOString(), refs: ['REC-B-01'] }],
  })
  assert.deepEqual(ranked.map((p) => p.packId), ['beta', 'alpha'])
  assert.equal(ranked[0].due, true); assert.equal(ranked[0].freshChanges, 1); assert.equal(ranked[0].freshFixedBugs, 1)
  assert.equal(ranked[1].due, false, 'an untouched pack played two hours ago is not due')
  assert.equal(ranked[1].freshChanges, 0)
  assert.equal(nextDue(ranked).packId, 'beta')
  assert.match(ranked[0].whyNow, /changement récent/)
  assert.match(ranked[0].whyNow, /correctif récent/)
})
ok('a pack not run for longer than the max age becomes due again, and an open bug raises its score', () => {
  const now = Date.parse('2026-12-29T12:00:00Z')
  const p = { id: 'gamma', lane: 2, title: { en: 'Gamma', fr: 'Gamma' }, patterns: ['pkg/gamma/'], cases: [{ ref: 'REC-G-01', script: 'x.mjs' }] }
  const old = rankPacks({ packs: [p], now, lastPlayed: { gamma: new Date(now - 2 * 86400000).toISOString() }, maxAgeMs: 86400000 })
  assert.equal(old[0].due, true); assert.equal(old[0].stale, true)
  const fresh = rankPacks({ packs: [p], now, lastPlayed: { gamma: new Date(now - 3600000).toISOString() } })
  const bugged = rankPacks({ packs: [p], now, lastPlayed: { gamma: new Date(now - 3600000).toISOString() }, openBugs: [{ id: 'bug-g', at: new Date(now).toISOString(), refs: ['REC-G-01'] }] })
  assert.equal(old[0].score > 0, true); assert.equal(fresh[0].due, false)
  assert.equal(bugged[0].score > fresh[0].score, true)
})

console.log('── ALM runner: red -> fix -> green ──')
const work = mkdtempSync(join(tmpdir(), 'kb-recette-work-'))
const fixtureRepo = join(work, 'repo')
mkdirSync(fixtureRepo, { recursive: true })
const caseFile = join(fixtureRepo, 'demo-case.mjs')
writeFileSync(caseFile, "console.error('AssertionError: demo case is red')\nprocess.exit(1)\n")
const demoPack = {
  id: 'demo-loop', lane: 1, title: { en: 'Demo loop', fr: 'Boucle de démonstration' }, summary: null, patterns: ['src/'],
  cases: [{ ref: 'REC-DEMO-01', title: { en: 'Demo case', fr: 'Cas de démonstration' }, script: 'demo-case.mjs', runtime: 'node', severity: 'p2', level: 'critical', timeoutSec: 20, position: 1 }],
}
const ctx = openContext({ sandbox: true })
const commitRed = '1'.repeat(40)
const commitGreen = '2'.repeat(40)
let redRun = null
let greenRun = null
await okAsync('a red case creates a bug, records a failed result with hashed evidence and finishes the run', async () => {
  redRun = await runPack({ db: ctx.db, dbId: ctx.dbId, root: ctx.root, repo: fixtureRepo, pack: demoPack, commit: commitRed, recetteDir: ctx.recetteDir, projectId: defaultProjectId(ctx.db) })
  assert.equal(redRun.results.length, 1)
  assert.equal(redRun.results[0].verdict, 'failed')
  assert.equal(redRun.progress.failed, 1); assert.equal(redRun.runStatus, 'done')
  const bugId = redRun.results[0].bugId
  assert.ok(bugId)
  const bug = ctx.db.get('bug', bugId)
  assert.equal(bug.values.status, 'open')
  assert.equal(bug.values.ref, 'REC-DEMO-01')
  assert.equal(bug.values.found_in, redRun.runId)
  assert.deepEqual(bug.values.cases, [redRun.caseIds.get('REC-DEMO-01')])
  assert.match(bug.values.evidence, /sha256:[0-9a-f]{64}/)
  assert.match(bug.values.evidence, /exit 1/)
  const result = ctx.db.get('test_result', redRun.results[0].resultId)
  assert.equal(result.values.verdict, 'failed')
  assert.equal(result.values.reused_from ?? null, null)
  assert.equal(existsSync(redRun.results[0].logPath), true)
  assert.match(redRun.results[0].evidence ?? '', /sha256/)
})
await okAsync('after the fix is set to verify, a new run passes and the bug becomes verified', async () => {
  writeFileSync(caseFile, "console.log('demo case is green: 1 check passed')\nprocess.exit(0)\n")
  ctx.db.update('bug', redRun.results[0].bugId, { status: 'to_verify' }, 'fixer-test')
  greenRun = await runPack({ db: ctx.db, dbId: ctx.dbId, root: ctx.root, repo: fixtureRepo, pack: demoPack, commit: commitGreen, recetteDir: ctx.recetteDir, projectId: defaultProjectId(ctx.db) })
  assert.equal(greenRun.results[0].verdict, 'passed')
  assert.equal(greenRun.progress.passed, 1); assert.equal(greenRun.progress.failed, 0); assert.equal(greenRun.runStatus, 'done')
  assert.notEqual(greenRun.runId, redRun.runId)
  assert.deepEqual(greenRun.results[0].verified, [redRun.results[0].bugId])
  assert.equal(ctx.db.get('bug', redRun.results[0].bugId).values.status, 'verified')
  const history = readAlmHistory(ctx.db, [demoPack])
  assert.ok(Date.parse(history.lastPlayed['demo-loop']) > 0)
  assert.equal(history.playCount['demo-loop'], 2)
  assert.equal(history.fixedBugs.some((b) => b.id === redRun.results[0].bugId && b.refs.includes('REC-DEMO-01')), true)
  assert.equal(history.openBugs.some((b) => b.id === redRun.results[0].bugId), false)
})
ok('each run attaches its results to a version named after its commit and never reuses the red result', () => {
  const versions = ctx.db.list('alm_version').map((v) => v.values.title)
  assert.equal(versions.some((t) => t.includes(commitRed.slice(0, 12))), true)
  assert.equal(versions.some((t) => t.includes(commitGreen.slice(0, 12))), true)
  const rows = ctx.db.list('test_result')
  assert.equal(rows.length, 2)
  assert.equal(rows.every((r) => r.values.reused_from == null), true)
})

console.log('── CLI ──')
ok('propose --sandbox --json prints ranked proposals without touching the real ALM base', () => {
  const out = execFileSync(process.execPath, ['scripts/recette/run.mjs', 'propose', '--sandbox', '--json'], { cwd: REPO, encoding: 'utf8' })
  const data = JSON.parse(out)
  assert.equal(data.ok, true); assert.equal(data.proposals[0].packId, 'parcours-client'); assert.equal(data.proposals[0].recommended, true)
})
ok('run refuses an unknown pack with a helpful list, without running anything', () => {
  let failed = false
  try { execFileSync(process.execPath, ['scripts/recette/run.mjs', 'run', '--sandbox', '--pack', 'inconnu'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { failed = true; assert.equal(e.status, 2); assert.match(String(e.stderr), /pack inconnu inconnu/) }
  assert.equal(failed, true)
})

try { ctx.cleanup() } finally { rmSync(work, { recursive: true, force: true }) }
console.log('recette continue: ' + checks + ' checks passed')
