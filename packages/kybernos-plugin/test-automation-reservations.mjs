import assert from 'node:assert/strict'
import { mkdtempSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { openReservations } from './automation-reservations.mjs'

const unit = 'usd_micros'
const caps = { unit, run: 100, day: 150, end: 'ask' }
const shared = { agentMonthly: { unit, bucket: 'a:2026-12', limit: 150, estimate: 50 }, globalPlan: { unit: 'plan_bps', bucket: 'plan:2026-12', limit: 30, estimate: 10 }, cloudMonthly: 'not_applicable' }
const sample = { task: 't', run: 'r', effect: 'x', day: '2026-12-28', metered: true, caps, estimate: { unit, value: 50 }, shared }
if (process.argv[2] === '--race') {
  const db = openReservations(process.argv[3])
  process.send('ready')
  await once(process, 'message')
  const result = db.reserve({ ...sample, task: 't' + process.argv[4] })
  db.close()
  process.send(result)
  process.disconnect()
} else {
  const dir = mkdtempSync(join(tmpdir(), 'kb-auto-reservation-'))
  const file = join(dir, 'scenario.sqlite')
  let db = openReservations(file)
  assert.equal(statSync(file).mode & 0o077, 0)
  for (const patch of [{ metered: false }, { day: '2026-02-31' }, { shared: {} }, { estimate: null }, { caps: { ...caps, run: 151 } }]) assert.equal(db.reserve({ ...sample, ...patch }).action, 'stop')
  assert.equal(db.reserve(sample).action, 'allow')
  db.close()
  db = openReservations(file)
  assert.equal(db.reserve({ ...sample, run: 'retry' }).reason, 'already_reserved')
  const receipt = { ...sample, actual: { usd_micros: 10, plan_bps: 2 } }
  assert.equal(db.settle({ ...receipt, actual: { usd_micros: 10 } }).action, 'stop')
  assert.equal(db.settle({ ...receipt, run: 'other' }).action, 'stop')
  assert.equal(db.settle({ ...receipt, actual: { usd_micros: 51, plan_bps: 2 } }).action, 'stop')
  assert.equal(db.reserve({ ...sample, effect: 'y' }).action, 'allow')
  assert.equal(db.reserve({ ...sample, effect: 'z' }).action, 'ask')
  assert.equal(db.settle(receipt).action, 'settled')
  assert.equal(db.settle(receipt).reason, 'already_settled')
  assert.equal(db.reserve(sample).reason, 'already_reserved')
  assert.equal(db.reserve({ ...sample, effect: 'z', run: 'r2' }).action, 'allow')
  assert.equal(db.reserve({ ...sample, effect: 'last', run: 'r3' }).action, 'stop')
  db.close()
  const midnight = openReservations(join(dir, 'midnight.sqlite'))
  const local = { ...sample, shared: { globalPlan: 'not_applicable', cloudMonthly: 'not_applicable', agentMonthly: 'not_applicable' } }
  assert.equal(midnight.reserve(local).action, 'allow')
  const tomorrow = { ...local, day: '2026-12-29', effect: 'next' }
  assert.equal(midnight.reserve(tomorrow).action, 'allow')
  assert.deepEqual(midnight.reserve({ ...tomorrow, effect: 'third' }).exceeded, ['run'])
  assert.equal(midnight.reserve({ ...tomorrow, effect: 'fresh', run: 'new' }).action, 'allow')
  assert.equal(midnight.reserve({ ...tomorrow, effect: 'fresh2', run: 'new' }).action, 'allow')
  assert.deepEqual(midnight.reserve({ ...tomorrow, effect: 'overflow', run: 'newest' }).exceeded, ['day'])
  assert.equal(midnight.reserve({ ...tomorrow, effect: 'x' }).reason, 'already_reserved')
  midnight.close()
  const mixed = openReservations(join(dir, 'mixed.sqlite'))
  const counted = { ...local, caps: { unit: 'model_calls', run: 3, day: 4, end: 'stop' }, estimate: { unit: 'model_calls', value: 1 } }
  const money = { caps: { unit, run: 75, day: 90, end: 'stop' }, estimate: { unit, value: 50 } }
  assert.equal(mixed.reserve(counted).action, 'allow')
  const combined = { ...counted, effect: 'both', money }
  assert.equal(mixed.reserve(combined).action, 'allow')
  assert.equal(mixed.reserve({ ...combined, effect: 'retry' }).unit, unit)
  for (const actual of [{ usd_micros: 10 }, { model_calls: 1 }, { model_calls: 1, usd_micros: 51 }]) {
    assert.equal(mixed.settle({ ...combined, actual }).reason, 'invalid_receipt')
  }
  assert.equal(mixed.settle({ ...combined, actual: { model_calls: 1, usd_micros: 12 } }).action, 'settled')
  assert.equal(mixed.reserve({ ...combined, effect: 'retry' }).action, 'allow', 'the rejected debit did not consume a call')
  assert.equal(mixed.reserve({ ...counted, effect: 'last' }).reason, 'limit')
  assert.deepEqual(mixed.reserve({ ...local, effect: 'another', run: 'other', caps: money.caps }).exceeded, ['day'])
  mixed.close()
  const migrated = join(dir, 'old-format.sqlite')
  const original = openReservations(migrated)
  assert.equal(original.reserve(local).action, 'allow')
  original.close()
  const old = new DatabaseSync(migrated)
  old.exec("UPDATE charges SET scope=replace(scope,'usd_micros:',''); PRAGMA user_version=0")
  old.close()
  const reopened = openReservations(migrated)
  assert.equal(reopened.reserve({ ...local, effect: 'next', caps: money.caps }).reason, 'limit', 'old charges remain effective')
  assert.equal(reopened.reserve({ ...counted, effect: 'count-only' }).action, 'allow')
  reopened.close()
  const racers = Array.from({ length: 10 }, (_, n) => fork(new URL(import.meta.url), ['--race', join(dir, 'race.sqlite'), String(n)], { execArgv: [] }))
  const exits = racers.map(child => once(child, 'exit'))
  try {
    await Promise.all(racers.map(child => once(child, 'message', { signal: AbortSignal.timeout(15000) })))
    const results = racers.map(child => once(child, 'message', { signal: AbortSignal.timeout(15000) }))
    for (const child of racers) child.send('go')
    const decisions = (await Promise.all(results)).map(([r]) => r)
    assert.equal(decisions.filter(r => r.action === 'allow').length, 3)
    assert.equal(decisions.filter(r => r.reason === 'limit').length, 7)
    for (const [exit] of await Promise.all(exits)) assert.equal(exit, 0)
  } finally { for (const child of racers) if (child.exitCode === null) child.kill() }
  console.log('Reservations: restart, replay, settlement and 10 concurrent processes passed')
}
