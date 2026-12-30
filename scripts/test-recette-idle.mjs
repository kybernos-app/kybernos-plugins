// No real governor leases, system sleep, Chrome or product cases.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { blockPending, lock, makeGuard, schedule, supervise } from './recette/idle.mjs'
import { defaults, defer, leases, options, waiting } from './recette/lib/idle.mjs'
import { openContext } from './recette/lib/context.mjs'
import { runPack } from './recette/lib/alm-runner.mjs'
import { readAlmHistory } from './recette/lib/journal.mjs'

const good = { console: true, presentation: false, normal: true, busy: false, idle: 600, awake: 900, load: 1.3, cpu: 75, memory: 3072, disk: 15, hour: 3 }
assert.equal(defer(good), null)
for (const key of Object.keys(good)) assert.ok(defer({ ...good, [key]: undefined }), key)
for (const [k, v] of Object.entries({ console: false, presentation: true, normal: false, busy: true, idle: 599, awake: 30, load: 1.31, cpu: 76, memory: 3071, disk: 14.999 })) assert.ok(defer({ ...good, [k]: v }), k)
const night = options(['--from', '22', '--until', '5'])
assert.equal(defer(good, night), null)
assert.equal(defer({ ...good, hour: 5 }, night), 'outside hours')
assert.throws(() => options(['--idle', '0']))
console.log('PASS admission, unknown probes, activity, wake, presentation, resources and overnight hours')

const ctx = openContext({ sandbox: true })
const folder = ctx.recetteDir
try {
  const held = lock(folder)
  assert.throws(() => lock(folder), /locked/)
  held.close(); lock(folder).close()
  const file = join(folder, 'gov.sqlite')
  const gov = new DatabaseSync(file)
  gov.exec(`CREATE TABLE leases(name,cls,pid,pgid,expires_at,status,chrome);
    INSERT INTO leases VALUES('own','heavy',42,42,9999999999999,'active',1), ('foreign','medium',43,43,0,'active',0)`)
  assert.equal(leases('own', file).busy, true)
  gov.exec("UPDATE leases SET status='released' WHERE name='foreign'")
  assert.deepEqual(leases('own', file), { busy: false, pgid: 42 })
  assert.equal(leases(undefined, file).busy, true)
  gov.exec("UPDATE leases SET status='released' WHERE name='own'; UPDATE leases SET status='active',cls='light',expires_at=9999999999999 WHERE name='foreign'")
  assert.equal(defer({ ...good, ...leases(undefined, file) }), 'governor busy or unavailable')
  gov.exec("UPDATE leases SET status='active' WHERE name='own'")
  assert.deepEqual(leases('own', file), { busy: true, pgid: 42 })
  assert.equal(await waiting(41, () => '41\n'), false)
  assert.equal(await waiting(41, () => '41\n43\n'), true)
  await assert.rejects(waiting(41, () => { throw Error('unreadable') }), /unreadable/)
  console.log('PASS exclusive lock, foreign light without Chrome, own lease isolation and queued requests')

  const controller = new AbortController()
  let time = 0
  const sequence = [null, { ...good, idle: 5 }, good]
  const waits = []
  await schedule({ signal: controller.signal, now: () => time, report: () => {},
    measure () { const m = sequence.shift(); if (!m) throw Error('offline'); return m },
    run () { assert.equal(sequence.length, 0); return 'interrupted' },
    async pause (ms) { time += ms; waits.push(ms); if (waits.length === 3) controller.abort() },
  })
  assert.deepEqual(waits, [300000, 300000, 600000])
  assert.equal(await supervise({ folder, limits: defaults, report: () => {}, measure: () => good,
    start: () => spawn(process.execPath, ['-e', 'process.exit(75)'], { stdio: 'ignore' }),
  }), 'deferred')
  assert.equal(await supervise({ folder, limits: defaults, report: () => {}, measure: () => good,
    start: () => spawn(process.execPath, ['-e', 'process.exit(0)'], { stdio: 'ignore' }),
  }), 'finished')
  for (const normal of [false, true]) {
    assert.equal(await supervise({ folder, limits: defaults, report: () => {}, measure: () => good,
      start (name, args, grant) {
        const worker = spawn(process.execPath, ['-e', 'process.exit(1)'], { stdio: 'ignore' })
        writeFileSync(grant + '.pgid', String(worker.pid))
        if (normal) writeFileSync(grant + '.finished', '1')
        return worker
      },
    }), normal ? 'nonzero exit' : 'interrupted')
  }
  console.log('PASS deferred launch and cooldown without sleeping')

  const pack = { id: 'idle-test', title: { fr: 'Idle' }, cases: [1, 2].map(position => ({ position, ref: 'IDLE-' + position, title: { fr: 'Case ' + position }, script: position + '.mjs', runtime: 'node', severity: 'p2', level: 'critical', timeoutSec: 5 })) }
  writeFileSync(join(folder, '1.mjs'), 'process.exit(0)')
  writeFileSync(join(folder, '2.mjs'), 'process.exit(1)')
  const grant = join(folder, 'between-polls')
  writeFileSync(grant, '')
  const readings = [600, 600, 600, 0]
  const guard = makeGuard(grant, 600, () => readings.shift())
  await assert.rejects(runPack({ ...ctx, repo: folder, pack, commit: 'a'.repeat(40), guard }), /HID activity/)
  const ref = JSON.parse(readFileSync(grant + '.run'))
  assert.equal(existsSync(grant), false)
  assert.equal(ctx.db.list('bug').length, 0)
  console.log('PASS HID return between polls rolls back verdict and bug creation')
  const pending = ctx.db.list('test_result').find(r => r.values.verdict === 'not_run')
  const bug = ctx.db.create('bug', { title: 'Existing', status: 'open', severity: 'p2', nature: 'technical', cases: [pending.values.case] }, 'test').record
  assert.ok(ctx.db.update('bug', bug.id, { status: 'to_verify' }, 'test').ok)

  async function interrupt (reason, foreign) {
    const stop = new AbortController()
    let child, base, closed = false
    const ready = join(folder, reason + '.ready')
    const term = ready + '.term'
    const deadline = Date.now() + 5000
    const status = await supervise({ folder, signal: stop.signal, limits: defaults, poll: 20, report: () => {},
      start (name, args, grant) {
        base = grant
        // The runner exits on TERM. Its child deliberately ignores TERM.
        const stubborn = `process.on('SIGTERM',()=>{}); require('fs').writeFileSync(${JSON.stringify(ready)},String(process.pid)); setInterval(()=>{},1000)`
        const runner = `process.on('SIGTERM',()=>{require('fs').writeFileSync(${JSON.stringify(term)},String(require('fs').existsSync(${JSON.stringify(base)})));process.exit(0)});require('child_process').spawn(process.execPath,['-e',${JSON.stringify(stubborn)}]);`
        const source = `import { leadGroup } from ${JSON.stringify(new URL('./recette/idle.mjs', import.meta.url).href)}; process.exitCode = await leadGroup(${JSON.stringify(base)}, ${JSON.stringify(['-e', runner])}, 150)`
        child = spawn(process.execPath, ['--input-type=module', '-e', source], { detached: true, stdio: 'ignore' })
        gov.prepare("UPDATE leases SET pid=?,pgid=? WHERE name='own'").run(child.pid, child.pid)
        writeFileSync(base + '.run', JSON.stringify(ref))
        return child
      },
      measure () {
        if (Date.now() > deadline) throw Error('fixture timeout')
        const m = { ...good, pgid: child.pid }
        if (!existsSync(ready)) return m
        if (reason === 'lease lost') { writeFileSync(base + '.pgid', String(foreign.pid)); return m }
        if (reason === 'scheduler stopped') { stop.abort(); return m }
        if (reason.startsWith('unknown')) throw Error('offline')
        return reason.startsWith('HID') ? { ...m, idle: 0 } : { ...m, ...leases('own', file) }
      },
      closeRun (actual, why) { assert.deepEqual(actual, ref); assert.equal(why, reason); blockPending(ctx.db, ref.runId, why); closed = true },
    })
    assert.equal(status, 'interrupted'); assert.ok(closed)
    assert.equal(readFileSync(term, 'utf8'), 'false')
    const grandchild = Number(readFileSync(ready))
    for (let tries = 0; tries < 50; tries++) {
      try { process.kill(grandchild, 0) } catch { break }
      await sleep(20)
    }
    for (const pid of [child.pid, grandchild]) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    assert.equal(process.kill(foreign.pid, 0), true)
    console.log('PASS grant closed, TERM and group KILL:', reason)
  }
  const foreign = spawn(process.execPath, ['-e', 'process.stdin.resume()'], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] })
  try {
    gov.prepare("UPDATE leases SET pid=?,pgid=? WHERE name='foreign'").run(foreign.pid, foreign.pid)
    for (const reason of ['HID activity', 'governor busy or unavailable', 'unknown measurement: offline', 'scheduler stopped', 'lease lost']) await interrupt(reason, foreign)
  } finally { foreign.stdin.end(); gov.close() }
  assert.deepEqual(ctx.db.list('test_result').map(r => r.values.verdict).sort(), ['blocked', 'passed'])
  assert.equal(ctx.db.list('bug').length, 1)
  assert.equal(ctx.db.get('bug', bug.id).values.status, 'to_verify')
  assert.equal(readAlmHistory(ctx.db, [pack]).lastPlayed[pack.id], undefined)
  console.log('PASS partial ALM evidence retained, interrupted case blocked, no bug created or verified, pack still due')
  const next = join(folder, 'release-check')
  writeFileSync(next, '')
  writeFileSync(join(folder, '2.mjs'), 'process.exit(0)')
  const values = [600, 600, 600, 0]
  await assert.rejects(runPack({ ...ctx, repo: folder, pack, commit: 'b'.repeat(40), guard: makeGuard(next, 600, () => values.shift()) }), /HID activity/)
  assert.equal(ctx.db.get('bug', bug.id).values.status, 'to_verify')
  assert.equal(ctx.db.list('test_result').filter(r => r.values.verdict === 'not_run').length, 1)
  console.log('PASS interrupted green rolls back bug verification before commit')
} finally { ctx.cleanup() }
