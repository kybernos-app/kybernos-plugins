// One bounded acceptance pass. No scheduling, model, network service or command from a record.
// With no arguments, print the plan only. --sandbox creates a disposable ALM store.
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const root = fileURLToPath(new URL('../../', import.meta.url))
const checks = [
  ['AUTO-ALM-01', 'Evidence and reservations', 'packages/kybernos-db/test-alm.mjs'],
  ['AUTO-ALM-02', 'Run view contracts', 'packages/kybernos-db/test-alm-screens.mjs'],
  ['AUTO-LOAD-01', 'Automation pressure and alerts', 'packages/kybernos-plugin/test-automation-load.mjs'],
  ['AUTO-POOL-01', 'Fair refill and cancellation', 'pilot/test_pool.py'],
]
const args = process.argv.slice(2)
if (!args.length) { console.log(checks); process.exit(0) }
if (args.length !== 1 || args[0] !== '--sandbox') throw Error('Use --sandbox for an isolated run')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
const commits = git('rev-parse', 'HEAD')
function clean () {
  if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== commits) throw Error('Checkout changed; do not certify this run')
}
clean()
const lock = new DatabaseSync(git('rev-parse', '--path-format=absolute', '--git-common-dir') + '/acceptance-lock.sqlite')
lock.exec('BEGIN IMMEDIATE') // Released by SQLite even on process death, shared across worktrees.
const home = mkdtempSync(join(tmpdir(), 'kybernos-acceptance-'))
console.log('Isolated evidence:', home)
process.env.DSH_HOME = join(home, 'profile')
const { makeService } = await import('../../packages/kybernos-db/agent/service.mjs')
const { installAlm, claim, recordResult, startRun, runProgress } = await import('../../packages/kybernos-db/modules/alm.mjs')
const { withActivity } = await import('../../packages/kybernos-db/modules/alm-live.mjs')
const { pathsOf } = await import('../../packages/kybernos-db/modules/host.mjs')
const service = makeService({ dir: join(home, 'kybernos-db', 'dbs') })
const ok = r => { if (!r.ok) throw Error(r.error || 'ALM operation refused'); return r }
const actor = 'acceptance-local'
try {
  const paths = pathsOf(service.dir)
  const id = ok(installAlm(service, { id: 'alm-fixes', snapshots: paths.snapshots })).db
  const db = ok(service.byId(id)).db
  const add = (object, values) => ok(db.create(object, values, actor)).record.id
  const project = add('project', { title: 'Local checks', code_source: 'local' })
  const version = add('alm_version', { project, title: commits.slice(0, 12) })
  const cases = checks.map(([ref, title]) => add('test_case', { title, ref, state: 'ready', scenario: add('test_scenario', { title, project }) }))
  const run = ok(startRun(db, { title: 'Continuous acceptance', cases, version, commits, platform: 'desktop', environment: 'Local isolated checks' }, actor)).run
  for (const [i, [ref, , file]] of checks.entries()) {
    clean()
    const scenario = db.get('test_case', cases[i]).values.scenario
    const reservation = ok(claim(db, { run, scenario, hours: 0.1 }, actor, 'agent'))
    const row = db.get('test_result', reservation.items[0].id)
    const python = file.endsWith('.py')
    const child = mkdtempSync(join(home, 'case-'))
    const env = { PATH: process.env.PATH, HOME: child, TMPDIR: child, DSH_HOME: join(child, 'profile'), NO_COLOR: '1' }
    let verdict = 'blocked', log = ''
    await withActivity(paths.root, { db: id, run, commits, result: row.id, rev: row.rev }, async () => {
      try {
        const result = await promisify(execFile)(python ? 'python3' : process.execPath, python ? ['-B', file] : [file], { cwd: root, env, timeout: 90000 })
        log = result.stdout + result.stderr
        const complete = python ? /Ran [1-9]\d* tests? .*\s+OK\s*$/.test(log) : /[1-9]\d* checks passed/.test(log) || /pass [1-9]\d*\s+.*fail 0\s+.*cancelled 0\s+.*skipped 0/.test(log)
        if (complete) verdict = 'passed'
      } catch (e) {
        log = `${e.code} ${e.signal || ''}\n${e.stdout || ''}${e.stderr || ''}`
        if (!e.killed && /(?:fail [1-9]\d*|FAILED \(|AssertionError)/.test(log)) verdict = 'failed'
      }
    })
    writeFileSync(join(home, ref + '.log'), log, { flag: 'wx', mode: 0o600 })
    clean()
    const evidence = `${file} · ${commits} · ${ref}.log · sha256:${createHash('sha256').update(log).digest('hex')}`
    ok(recordResult(db, { result: row.id, verdict, evidence }, actor, 'agent'))
    console.log(ref, verdict)
    if (verdict !== 'passed') process.exitCode = 1
  }
  const { count } = ok(runProgress(db, run))
  if (count.passed !== checks.length || db.verify().problems.length) process.exitCode = 1
  console.log(count)
} finally { service.close(); lock.close() }
