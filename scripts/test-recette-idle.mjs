// No real governor leases, system sleep, Chrome or product cases.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { blockPending, lock, schedule, supervise } from './recette/idle.mjs'
import { defaults, defer, leases, options } from './recette/lib/idle.mjs'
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
  gov.close()
  console.log('PASS exclusive lock, reacquisition and foreign/own lease isolation')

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
  console.log('PASS deferred launch and cooldown without sleeping')

  const pack = { id: 'idle-test', title: { fr: 'Idle' }, cases: [1, 2].map(position => ({ position, ref: 'IDLE-' + position, title: { fr: 'Case ' + position }, script: position + '.mjs', runtime: 'node', severity: 'p2', level: 'critical', timeoutSec: 5 })) }
  writeFileSync(join(folder, '1.mjs'), 'process.exit(0)')
  writeFileSync(join(folder, '2.mjs'), 'process.exit(1)')
  let ref, checks = 0
  const guard = { started (dbId, runId) { ref = { dbId, runId } }, check () { if (++checks === 5) throw Error('withdrawn') } }
  await assert.rejects(runPack({ ...ctx, repo: folder, pack, commit: 'a'.repeat(40), guard }), /withdrawn/)
  assert.equal(ctx.db.list('bug').length, 0)
  const pending = ctx.db.list('test_result').find(r => r.values.verdict === 'not_run')
  const bug = ctx.db.create('bug', { title: 'Existing', status: 'open', severity: 'p2', nature: 'technical', cases: [pending.values.case] }, 'test').record
  assert.ok(ctx.db.update('bug', bug.id, { status: 'to_verify' }, 'test').ok)

  for (const reason of ['HID activity', 'governor busy or unavailable', 'unknown measurement: offline']) {
    let child, base, closed = false
    const ready = join(folder, reason + '.ready')
    const term = ready + '.term'
    const deadline = Date.now() + 5000
    const status = await supervise({ folder, limits: defaults, poll: 20, grace: 150, report: () => {},
      start (name, args, grant) {
        base = grant
        // The leader exits on TERM. Its child deliberately ignores TERM.
        const stubborn = `process.on('SIGTERM',()=>{}); require('fs').writeFileSync(${JSON.stringify(ready)},String(process.pid)); setInterval(()=>{},1000)`
        child = spawn(process.execPath, ['-e', `process.on('SIGTERM',()=>{require('fs').writeFileSync(${JSON.stringify(term)},String(require('fs').existsSync(${JSON.stringify(base)})));process.exit(0)});require('child_process').spawn(process.execPath,['-e',${JSON.stringify(stubborn)}]);`], { detached: true, stdio: 'ignore' })
        writeFileSync(base + '.pgid', String(child.pid)); writeFileSync(base + '.run', JSON.stringify(ref))
        return child
      },
      measure () {
        if (Date.now() > deadline) throw Error('fixture timeout')
        const m = { ...good, pgid: child.pid }
        if (!existsSync(ready)) return m
        if (reason.startsWith('unknown')) throw Error('offline')
        return reason.startsWith('HID') ? { ...m, idle: 0 } : { ...m, busy: true }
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
    console.log('PASS grant closed, TERM and group KILL:', reason)
  }
  assert.deepEqual(ctx.db.list('test_result').map(r => r.values.verdict).sort(), ['blocked', 'passed'])
  assert.equal(ctx.db.list('bug').length, 1)
  assert.equal(ctx.db.get('bug', bug.id).values.status, 'to_verify')
  assert.equal(readAlmHistory(ctx.db, [pack]).lastPlayed[pack.id], undefined)
  console.log('PASS partial ALM evidence retained, interrupted case blocked, no bug created or verified, pack still due')
} finally { ctx.cleanup() }
