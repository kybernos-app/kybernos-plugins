#!/usr/bin/env node
/** Rules of the automation load cap (automation-load.mjs) and their wiring in index.js and client.js.
 *  Usage: node packages/kybernos-plugin/test-automation-load.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hasEntry } from './lib-i18n-test.mjs'
import {
  DEFAULT_MAX_PARALLEL, MAX_PARALLEL_CEILING, HOLD_LIMIT_MS, START_GRACE_MS, RUN_MAX_MS, LEVELS,
  maxParallelFrom, defaultMaxParallel, SIZE_TIERS, guardOff, forcedLevel, parseMeminfo, memoryUnreadable, levelOf, pressureOf,
  pressureParts, createHistory, createActivity, HISTORY_POINTS, ACTIVITY_BUCKET_MS, ACTIVITY_BUCKETS,
  LEVEL_FRESH_MS, SUBAGENT_LEASE_MS, isSubagentTool, subagentLimitAt, noteAt, refusalReason, freshLevel, createSubagentGate, allowedAt, admit, createInflight, publicView,
  PRESSURE_SUSTAIN_MS, PRESSURE_RECOVER_MS, QUEUE_WAIT_ALERT_MS, DEPLOYMENT_ENV, deploymentOf, pressureAdvice, PRESSURE_ADVICE,
  createPressureTracker, pressureLogLine,
} from './automation-load.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))

// 1. the level: memory still available and load per core; unknown facts never raise it
assert.deepEqual(levelOf({ memAvailablePct: 77, memAvailableMb: 12000, loadPerCpu: 0.4 }), { level: 'ok', reasons: [] })
assert.deepEqual(levelOf({ memAvailablePct: 15, memAvailableMb: 2400 }), { level: 'busy', reasons: ['memory'] })
assert.deepEqual(levelOf({ memAvailablePct: 60, memAvailableMb: 350 }), { level: 'busy', reasons: ['memory'] }, 'a small machine is busy by its absolute room, not only by its share')
assert.deepEqual(levelOf({ memAvailablePct: 5, memAvailableMb: 800 }), { level: 'high', reasons: ['memory'] })
assert.deepEqual(levelOf({ memAvailablePct: 60, memAvailableMb: 150 }), { level: 'high', reasons: ['memory'] })
assert.deepEqual(levelOf({ loadPerCpu: 1.6 }), { level: 'busy', reasons: ['cpu'] })
assert.deepEqual(levelOf({ loadPerCpu: 3 }), { level: 'high', reasons: ['cpu'] })
assert.deepEqual(levelOf({ memAvailablePct: 15, loadPerCpu: 3 }), { level: 'high', reasons: ['memory', 'cpu'] }, 'the worse level wins and both reasons are kept')
for (const bad of [null, undefined, 'x', 7, [], {}, { memAvailablePct: null, loadPerCpu: null }, { memAvailablePct: 'low', loadPerCpu: NaN }]) assert.deepEqual(levelOf(bad), { level: 'ok', reasons: [] }, 'an unmeasured machine is treated as free')
ok('level: memory and cpu, the worse one wins, unknown is free')

// 1b. the gauge: 0 to 100, 50 at the busy thresholds, 100 at the high ones, and always in step with the level
assert.equal(pressureOf({ memAvailablePct: 100 }), 0)
assert.equal(pressureOf({ memAvailablePct: 20 }), 50)
assert.equal(pressureOf({ memAvailablePct: 10 }), 100)
assert.equal(pressureOf({ memAvailablePct: 60 }), 25)
assert.equal(pressureOf({ memAvailableMb: 400 }), 50)
assert.equal(pressureOf({ memAvailableMb: 200 }), 100)
assert.equal(pressureOf({ loadPerCpu: 1.5 }), 50)
assert.equal(pressureOf({ loadPerCpu: 2.5 }), 100)
assert.equal(pressureOf({ loadPerCpu: 0.75 }), 25)
assert.equal(pressureOf({ memAvailablePct: 77, memAvailableMb: 12000, loadPerCpu: 0.4 }), 14, 'a healthy 16 GB Mac reads low')
assert.equal(pressureOf({ memAvailablePct: 60, memAvailableMb: 150 }), 100, 'a small machine out of room is at the top whatever its share')
assert.equal(pressureOf({ memAvailablePct: 15, loadPerCpu: 3 }), 100, 'the worst signal wins')
for (const none of [null, undefined, 'x', {}, { memAvailablePct: null, loadPerCpu: NaN }]) assert.equal(pressureOf(none), null, 'nothing measured, nothing to draw')
{
  let checked = 0
  for (let pct = 0; pct <= 100; pct += 1.5) for (const mb of [null, 50, 150, 199, 200, 399, 400, 600, 799, 800, 4000]) for (const cpu of [null, 0, 0.7, 1.49, 1.5, 2, 2.49, 2.5, 6]) {
    const sample = { memAvailablePct: pct, memAvailableMb: mb, loadPerCpu: cpu }
    const level = levelOf(sample).level
    const g = pressureOf(sample)
    if (level === 'high') assert.equal(g, 100, JSON.stringify(sample))
    else if (level === 'busy') assert.ok(g >= 50 && g <= 99, JSON.stringify(sample) + ' -> ' + g)
    else assert.ok(g <= 50, JSON.stringify(sample) + ' -> ' + g)
    checked += 1
  }
  assert.ok(checked > 1500)
}
ok('gauge: 50 at busy, 100 at high, never out of step with the level (over a grid)')

// 2. the room at each level
assert.equal(allowedAt('ok', 3), 3)
assert.equal(allowedAt('busy', 3), 1)
assert.equal(allowedAt('busy', 1), 1)
assert.equal(allowedAt('high', 3), 0)
assert.equal(allowedAt('ok', undefined), DEFAULT_MAX_PARALLEL)
assert.equal(allowedAt('ok', 0), DEFAULT_MAX_PARALLEL, 'a nonsense maximum falls back to the default')
assert.deepEqual(LEVELS, ['ok', 'busy', 'high'])
ok('room: full when free, one when busy, none when high')

// 3. the maximum from the environment
assert.equal(maxParallelFrom({}), DEFAULT_MAX_PARALLEL)
assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: '2' }), 2)
assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: ' 5 ' }), 5)
assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: '999' }), MAX_PARALLEL_CEILING)
for (const bad of ['0', '-1', '2.5', 'many', '', '1e3']) assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: bad }), DEFAULT_MAX_PARALLEL, JSON.stringify(bad))
assert.equal(maxParallelFrom(null), DEFAULT_MAX_PARALLEL)
ok('maximum: a whole number from 1 to the ceiling, else the default')

// 3b. the default by the machine's size: one run on a 1 GB computer, two on 2 GB, three above; the variable still wins
assert.deepEqual(SIZE_TIERS.map((t) => t.runs), [1, 2], 'two tiers below the usual default')
for (const [mb, runs] of [[256, 1], [980, 1], [1024, 1], [1535, 1], [1536, 2], [1900, 2], [2048, 2], [3071, 2], [3072, DEFAULT_MAX_PARALLEL], [8192, DEFAULT_MAX_PARALLEL], [16384, DEFAULT_MAX_PARALLEL]]) {
  assert.equal(defaultMaxParallel(mb), runs, mb + ' MB')
  assert.equal(maxParallelFrom({}, mb), runs, mb + ' MB, no variable')
}
for (const unknown of [undefined, null, NaN, 0, -5, 'big', {}, []]) assert.equal(defaultMaxParallel(unknown), DEFAULT_MAX_PARALLEL, 'an unknown size is the usual default')
assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: '4' }, 1024), 4, 'the variable wins over the size')
assert.equal(maxParallelFrom({ KYBERNOS_AUTOMATION_MAX_PARALLEL: 'many' }, 1024), 1, 'a bad variable falls back to the size, not to the usual default')
assert.equal(maxParallelFrom({}), DEFAULT_MAX_PARALLEL, 'without a size nothing changes')
assert.ok(allowedAt('ok', maxParallelFrom({}, 1024)) === 1 && allowedAt('busy', maxParallelFrom({}, 1024)) === 1 && allowedAt('high', maxParallelFrom({}, 1024)) === 0, 'a 1 GB computer: one run when light or busy, none when very busy')
ok('size: 1 GB runs one at a time, 2 GB two, bigger three; the variable wins; unknown size is unchanged')

assert.equal(guardOff({ KYBERNOS_AUTOMATION_LOAD_GUARD: 'off' }), true)
assert.equal(guardOff({ KYBERNOS_AUTOMATION_LOAD_GUARD: ' OFF ' }), true)
for (const v of [{}, null, undefined, { KYBERNOS_AUTOMATION_LOAD_GUARD: 'on' }, { KYBERNOS_AUTOMATION_LOAD_GUARD: '' }, { KYBERNOS_AUTOMATION_LOAD_GUARD: 0 }]) assert.equal(guardOff(v), false)
ok('guard: only an explicit "off" turns the machine reading off')

assert.equal(forcedLevel({ KYBERNOS_AUTOMATION_LOAD_FORCE: 'high' }), 'high')
assert.equal(forcedLevel({ KYBERNOS_AUTOMATION_LOAD_FORCE: ' Busy ' }), 'busy')
for (const v of [{}, null, undefined, { KYBERNOS_AUTOMATION_LOAD_FORCE: 'ok' }, { KYBERNOS_AUTOMATION_LOAD_FORCE: 'low' }, { KYBERNOS_AUTOMATION_LOAD_FORCE: '' }, { KYBERNOS_AUTOMATION_LOAD_FORCE: 3 }]) assert.equal(forcedLevel(v), null, 'only busy and high can be forced')
ok('force: only busy or high can be forced; ok is the machine\'s own business')

// 4. /proc/meminfo
assert.equal(parseMeminfo('MemTotal:       16384000 kB\nMemFree:          123456 kB\nMemAvailable:    8192000 kB\nBuffers: 1 kB\n'), 8000)
assert.equal(parseMeminfo('MemTotal: 1 kB\nMemFree: 2 kB\n'), null, 'no MemAvailable line (a very old kernel): unknown, not MemFree')
for (const bad of [null, undefined, 7, '']) assert.equal(parseMeminfo(bad), null)
ok('meminfo: MemAvailable in MB, never MemFree')

// 4b. iOS: os.freemem() reads ~1 % on a healthy phone, so the memory there is unknown (never a reason to hold a run)
assert.equal(memoryUnreadable('ios'), true)
for (const plat of ['darwin', 'linux', 'android', 'win32', 'freebsd', '', null, undefined, 7]) assert.equal(memoryUnreadable(plat), false, String(plat) + ' keeps its own reading')
{
  const phone = levelOf({ memAvailablePct: null, memAvailableMb: null, loadPerCpu: 0.4 })
  assert.deepEqual(phone, { level: 'ok', reasons: [] }, 'an unknown memory on a quiet phone is ok')
  assert.ok(allowedAt(phone.level, DEFAULT_MAX_PARALLEL) > 0, 'and a run may start')
  assert.equal(levelOf({ memAvailablePct: 1, memAvailableMb: 164, loadPerCpu: 0.4 }).level, 'high', 'the reading iOS used to give (1 %) held every run')
}
ok('ios: memory is unknown, so the cap lets a run start')

// 5. admit: oldest first, as many as there is room for
{
  const due = [{ id: 'c', dueMs: 300 }, { id: 'a', dueMs: 100 }, { id: 'b', dueMs: 200 }]
  assert.deepEqual(admit({ allowed: 2, inFlight: 0 }, due, 1000), ['a', 'b'])
  assert.deepEqual(admit({ allowed: 3, inFlight: 1 }, due, 1000), ['a', 'b'])
  assert.deepEqual(admit({ allowed: 9, inFlight: 0 }, due, 1000), ['a', 'b', 'c'])
  assert.deepEqual(admit({ allowed: 2, inFlight: 2 }, due, 1000), [], 'no room, and nothing has waited long')
  assert.deepEqual(admit({ allowed: 0, inFlight: 0 }, due, 1000), [])
  assert.deepEqual(admit(null, due, 1000), ['a', 'b', 'c'], 'no capacity figure: no limit')
  assert.deepEqual(admit({ allowed: 2, inFlight: 0 }, [], 1000), [])
  assert.deepEqual(admit({ allowed: 2, inFlight: 0 }, null, 1000), [])
  assert.deepEqual(admit({ allowed: 1, inFlight: 0 }, [{ id: 'x' }, { id: 'y', dueMs: 5 }], 10), ['x'], 'a run with no due time is treated as oldest')
  assert.equal(due[0].id, 'c', 'the caller\'s list is not reordered')
  ok('admit: oldest first, the room left after the runs going')
}

// 6. admit: a run is never held for ever
{
  const t0 = 1000000
  const waited = [{ id: 'old', dueMs: t0 - HOLD_LIMIT_MS - 1 }, { id: 'new', dueMs: t0 - 1000 }]
  assert.deepEqual(admit({ allowed: 0, inFlight: 0 }, waited, t0), ['old'], 'over the limit: one starts even when the machine is high')
  assert.deepEqual(admit({ allowed: 3, inFlight: 3 }, waited, t0), ['old'], 'over the limit: one starts even when every slot is taken')
  assert.deepEqual(admit({ allowed: 0, inFlight: 0 }, [{ id: 'edge', dueMs: t0 - HOLD_LIMIT_MS }], t0), [], 'exactly at the limit it still waits')
  ok('admit: a run held more than ten minutes starts anyway')
}

// 7. the runs going
{
  let t = 0
  const f = createInflight({ now: () => t })
  f.start('s1'); f.start('s2')
  assert.equal(f.count(), 2, 'counted from the moment the session exists')
  f.status('s1', true)
  f.status('s1', false)
  assert.equal(f.count(), 1, 'a run the engine reports idle after running is done')
  f.status('s2', false)
  assert.equal(f.count(), 1, 'idle before it ever ran is not an end (it has not started yet)')
  f.status('unknown', true); f.status('unknown', false)
  assert.equal(f.count(), 1, 'a session this host did not start is ignored')
  t += START_GRACE_MS + 1
  assert.equal(f.count(), 0, 'a run that never started stops being counted')
  f.start('s3'); f.status('s3', true)
  t += RUN_MAX_MS - 1000
  assert.equal(f.count(), 1, 'a long run is counted while it runs')
  t += 2000
  assert.equal(f.count(), 0, 'an end event that never came does not hold a slot for ever')
  f.start('s4'); f.end('s4')
  assert.equal(f.count(), 0, 'disposed')
  for (const bad of [null, undefined, '', 7, {}]) f.start(bad)
  assert.equal(f.count(), 0, 'a bad id is not counted')
  for (let i = 0; i < 600; i += 1) f.start('x' + i)
  assert.ok(f.count() <= 500, 'bounded')
  ok('in flight: counted from creation, ends on idle or disposed, every doubt resolves to not counted')
}

// 7b. lighter runs: which tools, how many, what the model reads, how the going ones are counted
{
  for (const name of ['subagent', 'subagent_claude_code', 'subagent_codex', 'subagent_gemini', 'subagent_opencode', 'subagent_qwen', 'subagent_hermes']) assert.equal(isSubagentTool(name), true, name)
  for (const name of ['bash', 'subagents', 'subagent-claude', 'Subagent', 'mcp__x__subagent', 'subagent_', 'my_subagent', '', null, undefined, 7]) assert.equal(isSubagentTool(name), false, String(name))
  assert.equal(subagentLimitAt('ok'), null)
  assert.equal(subagentLimitAt('busy'), 1)
  assert.equal(subagentLimitAt('high'), 0)
  assert.equal(subagentLimitAt('weird'), null, 'an unknown level limits nothing')
  assert.equal(noteAt('ok'), '')
  assert.equal(noteAt(null), '')
  assert.ok(/busy/.test(noteAt('busy')) && /one at a time/.test(noteAt('busy')))
  assert.ok(/very busy/.test(noteAt('high')) && /Do not start sub-agents/.test(noteAt('high')))
  assert.ok(/very busy/.test(refusalReason('high')) && /already going/.test(refusalReason('busy')))
  for (const text of [noteAt('busy'), noteAt('high'), refusalReason('busy'), refusalReason('high')]) assert.ok(text.length < 300 && !/[\r\n]/.test(text), 'one short line')

  const t0 = 1000000
  assert.equal(freshLevel({ at: t0, level: 'busy' }, t0 + LEVEL_FRESH_MS), 'busy')
  assert.equal(freshLevel({ at: t0, level: 'busy' }, t0 + LEVEL_FRESH_MS + 1), null, 'a reading nobody refreshed is not acted on')
  for (const bad of [null, undefined, {}, { at: t0 }, { at: t0, level: 'purple' }, { at: 'x', level: 'ok' }, 'busy']) assert.equal(freshLevel(bad, t0), null)
  assert.equal(freshLevel({ at: t0, level: 'ok' }, t0), 'ok')

  let t = t0
  const g = createSubagentGate({ now: () => t })
  assert.deepEqual(g.decide('ok'), { allow: true, limit: null, active: 0 })
  assert.deepEqual(g.decide(null), { allow: true, limit: null, active: 0 }, 'unknown level: let through')
  assert.equal(g.decide('high').allow, false, 'very busy: none, even the first')
  assert.deepEqual(g.decide('busy'), { allow: true, limit: 1, active: 0 })
  g.grant()
  assert.deepEqual(g.decide('busy'), { allow: false, limit: 1, active: 1 }, 'busy: the second waits')
  assert.equal(g.decide('ok').allow, true, 'a free machine limits nothing even with one going')
  g.release()
  assert.equal(g.decide('busy').allow, true, 'a child that ended makes room')
  g.release(); g.release()
  assert.equal(g.active(), 0, 'releasing with nothing going is harmless')
  g.grant(); g.grant()
  assert.equal(g.active(), 2)
  t += SUBAGENT_LEASE_MS - 1
  assert.equal(g.active(), 2, 'a lease holds for two minutes')
  t += 2
  assert.equal(g.active(), 0, 'a lease nobody released does not hold for ever')
  g.grant(); t += 1000; g.grant()
  g.release()
  assert.equal(g.active(), 1, 'the oldest lease goes first')
  for (let i = 0; i < 300; i += 1) g.grant()
  assert.ok(g.active() <= 200, 'bounded')
  ok('lighter runs: the tools, the limit per level, the note, the leases, and every doubt lets the call through')
}

// 7c. what the micro-graphs draw: the two signals apart, the last readings, the activity of each run, the view of them all
{
  assert.deepEqual(pressureParts({ memAvailablePct: 20, loadPerCpu: 2.5 }), { cpu: 100, mem: 50 })
  assert.deepEqual(pressureParts({ memAvailablePct: 10 }), { cpu: null, mem: 100 })
  assert.deepEqual(pressureParts({ loadPerCpu: 0.75 }), { cpu: 25, mem: null })
  assert.deepEqual(pressureParts(null), { cpu: null, mem: null })
  for (const sample of [{ memAvailablePct: 31, memAvailableMb: 700, loadPerCpu: 1.2 }, { memAvailablePct: 8, loadPerCpu: 0.1 }, { loadPerCpu: 3 }, {}]) {
    const parts = pressureParts(sample)
    const known = [parts.cpu, parts.mem].filter((x) => x !== null)
    assert.equal(pressureOf(sample), known.length === 0 ? null : Math.max(...known), 'the gauge is the worse of its two signals')
  }

  const h = createHistory()
  for (let i = 0; i < HISTORY_POINTS + 5; i += 1) h.push({ total: i, cpu: 10, mem: null, runs: 2.4 })
  assert.equal(h.size(), HISTORY_POINTS, 'five minutes, no more')
  assert.deepEqual(h.series('total').slice(-2), [HISTORY_POINTS + 3, HISTORY_POINTS + 4], 'newest last')
  assert.deepEqual(h.series('mem').slice(0, 2), [null, null], 'a reading that was not taken is a gap, not a zero')
  assert.deepEqual(h.series('runs').slice(0, 1), [2], 'whole numbers')
  assert.deepEqual(h.series('nope'), [])
  h.push('not a point'); h.push({ total: 'x', cpu: NaN })
  assert.equal(h.series('total').slice(-1)[0], null)
  assert.equal(createHistory({ max: 3 }).size(), 0)
  const small = createHistory({ max: 3 }); for (let i = 0; i < 9; i += 1) small.push({ total: i })
  assert.deepEqual(small.series('total'), [6, 7, 8])

  let t = 10 * ACTIVITY_BUCKET_MS
  const act = createActivity({ now: () => t })
  assert.deepEqual(act.series('run-1'), new Array(ACTIVITY_BUCKETS).fill(0), 'a run that did nothing reads all zeros')
  act.hit('run-1'); act.hit('run-1')
  t += ACTIVITY_BUCKET_MS
  act.hit('run-1')
  const a = act.series('run-1')
  assert.equal(a.length, ACTIVITY_BUCKETS)
  assert.deepEqual(a.slice(-2), [2, 1], 'the newest bucket last')
  assert.equal(act.series('run-2').reduce((x, y) => x + y, 0), 0, 'runs do not share counts')
  t += ACTIVITY_BUCKET_MS * ACTIVITY_BUCKETS
  assert.equal(act.series('run-1').reduce((x, y) => x + y, 0), 0, 'five minutes later nothing is left')
  for (const bad of [null, undefined, '', 7, {}]) act.hit(bad)
  for (let i = 0; i < 300; i += 1) act.hit('r' + i)
  assert.equal(act.series('r299').reduce((x, y) => x + y, 0), 1)
  assert.equal(act.series('r0').reduce((x, y) => x + y, 0), 0, 'the oldest runs are dropped: bounded')

  const view = publicView({ level: 'busy', inFlight: 1, allowed: 1, maxParallel: 3 }, { memAvailablePct: 34, memAvailableMb: 5500, loadPerCpu: 1.92 }, 1, { active: 1, refused: 0 }, {
    held: true, waitingIds: ['t-2', 'bad id', '../x', 7], memory: { kybernosPct: 14 },
    points: { total: [10, 20.4, null, 300], cpu: [5], mem: [30], runs: [1, 2.2] },
    runs: [{ taskId: 't-1', sessions: 2, elapsedMs: 390000.7, subagents: 1, activity: [0, 3, 1.5] }, { taskId: 'x y', sessions: 1 }, null],
  })
  assert.equal(view.held, true)
  assert.deepEqual(view.waitingIds, ['t-2'], 'ids from a closed alphabet only')
  assert.deepEqual(view.series.total, [10, 20, null, 100], 'clamped, whole, gaps kept')
  assert.deepEqual(view.series.runs, [1, 2])
  assert.deepEqual(view.cpu, { pressure: 71, loadPerCpu: 1.92 })
  assert.deepEqual(view.mem, { pressure: 41, availPct: 34, usedPct: 66, kybernosPct: 14, otherPct: 52 })
  assert.equal(view.runs.length, 1, 'a run with a bad id is not shown')
  assert.deepEqual(view.runs[0], { taskId: 't-1', sessions: 2, elapsedMs: 0, subagents: 1, lighter: true, activity: [0, 3, 0] })
  assert.equal(publicView({ level: 'ok' }, { memAvailablePct: 50 }, 0).runs.length, 0)
  assert.equal(publicView({ level: 'ok' }, { memAvailablePct: 50 }, 0, null, { runs: [{ taskId: 'a', sessions: 1 }] }).runs[0].lighter, false, 'a free machine lightens nothing')
  assert.deepEqual(publicView({ level: 'ok' }, { memAvailablePct: 50 }, 0, null, { memory: { kybernosPct: 90 } }).mem, { pressure: 31, availPct: 50, usedPct: 50, kybernosPct: 50, otherPct: 0 }, 'Kybernos cannot be more than what is used')
  assert.equal(publicView({ level: 'ok' }, {}, 0, null, { memory: { kybernosPct: 5 } }).mem.otherPct, null, 'no reading, no split')
  ok('micro-graphs: signals apart, history of five minutes with gaps, activity per run, a view that trusts nothing')
}

// 8. the page's view carries figures and nothing else
{
  const v = publicView({ level: 'busy', reasons: ['memory', 'cpu', '/Users/x/secret'], inFlight: 1, allowed: 1, maxParallel: 3 }, { memAvailablePct: 15.4, loadPerCpu: 1.2345, path: '/x' }, 4)
  assert.deepEqual(v, {
    level: 'busy', pressure: 73, subagents: { limit: 1, active: 0, refused: 0 }, reasons: ['memory', 'cpu'], inFlight: 1, allowed: 1, maxParallel: 3, waiting: 4, memAvailablePct: 15, loadPerCpu: 1.23,
    held: false, oldestWaitingMs: 0, sustained: { active: false, paused: false, level: 'busy', openedBy: null, forMs: 0, oldestWaitingMs: 0, scope: 'unknown', advice: null },
    waitingIds: [], series: { total: [], cpu: [], mem: [], runs: [] },
    cpu: { pressure: 41, loadPerCpu: 1.23 }, mem: { pressure: 73, availPct: 15, usedPct: 85, kybernosPct: null, otherPct: null }, runs: [],
  })
  assert.deepEqual(publicView({ level: 'high' }, {}, 0, { active: 2, refused: 5, secret: 'x' }).subagents, { limit: 0, active: 2, refused: 5 })
  assert.deepEqual(publicView({ level: 'ok' }, {}, 0, { active: -1, refused: 'many' }).subagents, { limit: null, active: 0, refused: 0 })
  assert.equal(publicView({ level: 'busy', guard: 'forced' }, { memAvailablePct: 1 }, 0).pressure, null, 'a forced level draws no gauge: the figure would not be the machine\'s')
  assert.equal(publicView({ level: 'ok', guard: 'off' }, { memAvailablePct: 1, loadPerCpu: 9 }, 0).pressure, null, 'a switched-off reading draws no gauge that would contradict the level')
  assert.equal(publicView({ level: 'ok' }, {}, 0).pressure, null, 'nothing measured, no gauge')
  assert.equal(publicView({ level: 'weird' }, null, -3).level, 'ok')
  assert.equal(publicView({}, {}, undefined).waiting, 0)
  assert.equal(publicView({}, {}, 0).memAvailablePct, null)
  ok('public view: a level, reasons from a closed list, figures; no path')
}

// 8b. sustained pressure: explicit cloud/on-prem advice, hysteresis, one alert and recovery per episode, drills stay silent
{
  assert.equal(DEPLOYMENT_ENV, 'KYBERNOS_DEPLOYMENT')
  assert.equal(deploymentOf({ [DEPLOYMENT_ENV]: 'cloud' }, false), 'cloud')
  assert.equal(deploymentOf({ [DEPLOYMENT_ENV]: ' On-Prem ' }, false), 'onprem')
  assert.equal(deploymentOf({}, false), 'unknown', 'absence is unknown, never inferred on-prem')
  assert.equal(deploymentOf({ [DEPLOYMENT_ENV]: 'staging' }, false), 'unknown', 'a value outside the explicit contract stays neutral')
  assert.equal(deploymentOf({}, true), 'cloud', 'the trusted cloud-computer marker is explicit too')
  assert.equal(deploymentOf({ [DEPLOYMENT_ENV]: 'onprem' }, true), 'unknown', 'contradictory trusted settings get neutral advice')
  assert.equal(deploymentOf({ [DEPLOYMENT_ENV]: 'cloud' }, true), 'cloud')
  const cloudAdvice = pressureAdvice('cloud')
  const onpremAdvice = pressureAdvice('onprem')
  assert.notEqual(cloudAdvice, onpremAdvice)
  assert.notEqual(cloudAdvice, PRESSURE_ADVICE.unknown)
  assert.notEqual(onpremAdvice, PRESSURE_ADVICE.unknown)
  assert.ok(/cloud/i.test(cloudAdvice) && /higher-capacity plan/i.test(cloudAdvice), 'cloud advice explicitly names a higher-capacity plan')
  assert.ok(/on-prem/i.test(onpremAdvice) && /more powerful server/i.test(onpremAdvice), 'on-prem advice explicitly names a more powerful server')
  assert.ok(!/higher-capacity plan|more powerful server/i.test(PRESSURE_ADVICE.unknown), 'unknown advice recommends neither cloud nor on-prem capacity')
  assert.equal(pressureAdvice('anything else'), PRESSURE_ADVICE.unknown)
  assert.equal(pressureAdvice(undefined), PRESSURE_ADVICE.unknown)
  for (const advice of Object.values(PRESSURE_ADVICE)) assert.ok(!/@|\/Users\/|prompt|task/i.test(advice), 'advice is fixed prose')

  // Sustained busy/high opens one episode, hysteresis keeps it open across a healthy blip, recovery needs a continuous healthy window.
  const tr = createPressureTracker({ scope: 'cloud', sustainMs: 30000, recoverMs: 20000, queueWaitMs: 30000 })
  assert.deepEqual(tr.view(), {
    active: false, paused: false, level: 'ok', openedBy: null, forMs: 0, waiting: 0, oldestWaitingMs: 0,
    scope: 'cloud', advice: null,
  })
  let r = tr.observe({ at: 0, guard: 'on', level: 'busy' })
  assert.equal(r.events.length, 0)
  assert.equal(r.view.active, false)
  assert.equal(r.view.advice, null, 'no capacity recommendation before pressure is sustained')
  r = tr.observe({ at: 29999, guard: 'on', level: 'high' })
  assert.equal(r.events.length, 0, 'below the sustain window: no alert')
  assert.equal(r.view.advice, null, 'still no recommendation below the sustain window')
  r = tr.observe({
    at: 30000, guard: 'on', level: 'high', waiting: 1, oldestWaitingMs: 1000,
    taskId: 'secret-task-42', prompt: 'private prompt', email: 'secret@example.test', path: '/Users/x/private',
  })
  assert.equal(r.events.length, 1)
  assert.deepEqual(r.events[0], {
    type: 'alert', scope: 'cloud', level: 'high', waiting: 1, oldestWaitingMs: 1000, openedBy: 'level', advice: cloudAdvice,
  })
  assert.equal(r.view.active, true)
  assert.equal(r.view.openedBy, 'level')
  assert.equal(r.view.advice, cloudAdvice)
  assert.equal(r.view.forMs, 0)
  let alertLine = pressureLogLine(r.events[0])
  assert.ok(/^automation pressure alert \[cloud\] level=high waiting=1 oldest_waiting_ms=1000 opened_by=level\. /.test(alertLine))
  assert.ok(alertLine.includes(cloudAdvice))
  assert.ok(!/secret-task-42|private prompt|secret@example\.test|\/Users\/x\/private/.test(JSON.stringify([r.events, r.view, alertLine])), 'no task, prompt, address or path leaks into events, view or log')

  r = tr.observe({ at: 40000, guard: 'on', level: 'high', waiting: 1, oldestWaitingMs: 11000 })
  assert.equal(r.events.length, 0, 'no duplicate alert while the episode stays open')
  r = tr.observe({ at: 50000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 0, 'one healthy sample does not recover')
  assert.equal(r.view.active, true)
  r = tr.observe({ at: 60000, guard: 'on', level: 'busy', waiting: 1, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 0)
  assert.equal(r.view.active, true, 'pressure returning before the recovery window keeps the episode')
  r = tr.observe({ at: 70000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 0)
  r = tr.observe({ at: 89999, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 0, 'just short of the recovery window: still open')
  r = tr.observe({ at: 90000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 1)
  assert.deepEqual(r.events[0], { type: 'recovery', scope: 'cloud', level: 'ok', waiting: 0, oldestWaitingMs: 0, durationMs: 60000 })
  assert.equal(pressureLogLine(r.events[0]), 'automation pressure recovered [cloud] after_ms=60000')
  assert.equal(r.view.active, false)
  assert.equal(r.view.advice, null)
  r = tr.observe({ at: 110000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(r.events.length, 0, 'recovery is announced once')
  ok('sustained pressure: explicit deployment advice, one alert, hysteresis, one recovery, no personal data')

  // A due run held behind the cap raises on queue age itself (already a duration), with on-prem advice; no held work never raises on age alone.
  const q = createPressureTracker({ scope: 'onprem', sustainMs: 60000, recoverMs: 20000, queueWaitMs: 30000 })
  let x = q.observe({ at: 0, guard: 'on', level: 'ok', waiting: 1, oldestWaitingMs: 29999 })
  assert.equal(x.events.length, 0)
  assert.equal(x.view.active, false)
  x = q.observe({ at: 1000, guard: 'on', level: 'ok', waiting: 1, oldestWaitingMs: 30000 })
  assert.equal(x.events.length, 1)
  assert.equal(x.events[0].type, 'alert')
  assert.equal(x.events[0].openedBy, 'queue')
  assert.equal(x.events[0].advice, onpremAdvice)
  assert.ok(pressureLogLine(x.events[0]).includes('[onprem]') && pressureLogLine(x.events[0]).includes(onpremAdvice))
  x = q.observe({ at: 31000, guard: 'on', level: 'ok', waiting: 1, oldestWaitingMs: 31000 })
  assert.equal(x.events.length, 0, 'queue pressure still open: no duplicate alert')
  x = q.observe({ at: 32000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(x.events.length, 0)
  x = q.observe({ at: 51999, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(x.events.length, 0)
  x = q.observe({ at: 52000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(x.events.length, 1)
  assert.equal(x.events[0].type, 'recovery')
  const noHeld = createPressureTracker({ scope: 'unknown' })
  const quiet = noHeld.observe({ at: 0, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 99999999 })
  assert.equal(quiet.events.length, 0)
  assert.equal(quiet.view.oldestWaitingMs, 99999999, 'the age is observable even when nothing is held')
  // Recovery waits for waiting === 0: an ok level with a due run still held never counts as healthy.
  const heldOk = createPressureTracker({ scope: 'cloud', sustainMs: 1000, recoverMs: 1000 })
  assert.equal(heldOk.observe({ at: 0, guard: 'on', level: 'busy' }).events.length, 0)
  assert.equal(heldOk.observe({ at: 1000, guard: 'on', level: 'busy' }).events.length, 1)
  for (const at of [2000, 3000, 4000, 5000]) {
    const z = heldOk.observe({ at, guard: 'on', level: 'ok', waiting: 1, oldestWaitingMs: 100 })
    assert.equal(z.events.length, 0, 'level ok but a due run still held: not recovered')
    assert.equal(z.view.active, true)
  }
  assert.equal(heldOk.observe({ at: 6000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 }).events.length, 0, 'recovery clock starts only when nothing is held')
  const recovered = heldOk.observe({ at: 7000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(recovered.events.length, 1)
  assert.equal(recovered.events[0].type, 'recovery')
  assert.equal(recovered.view.active, false)
  ok('queue pressure: age threshold, one episode, recovery; waiting must be zero to recover')

  // Anti-starvation stays in admit: a run held past HOLD_LIMIT_MS still starts alone even when the level would allow nobody.
  const heldDue = [{ id: 'old', dueMs: 0 }, { id: 'new', dueMs: 900000 }]
  assert.deepEqual(admit({ level: 'high', allowed: 0, inFlight: 0 }, heldDue, HOLD_LIMIT_MS), [], 'at the limit the strict boundary still holds')
  assert.deepEqual(admit({ level: 'high', allowed: 0, inFlight: 0 }, heldDue, HOLD_LIMIT_MS + 1), ['old'], 'the oldest held run force-starts alone')
  const starved = createPressureTracker({ scope: 'unknown', sustainMs: 60000, recoverMs: 1000, queueWaitMs: 30000 })
  assert.equal(starved.observe({ at: 0, guard: 'on', level: 'high', waiting: 2, oldestWaitingMs: 0 }).events.length, 0)
  assert.equal(starved.observe({ at: 30000, guard: 'on', level: 'high', waiting: 1, oldestWaitingMs: 30000 }).events.length, 1)
  ok('anti-starvation: the tracker only observes, and admit still force-starts the oldest run after ten minutes')

  // Forced drills and the off switch never open an episode, never advise, and do not lend their elapsed time to a later real reading.
  const drill = createPressureTracker({ scope: 'onprem', sustainMs: 1000, recoverMs: 1000, queueWaitMs: 1000 })
  for (let t = 0; t <= 50000; t += 5000) {
    const d = drill.observe({ at: t, guard: 'forced', level: 'high', waiting: 2, oldestWaitingMs: HOLD_LIMIT_MS })
    assert.equal(d.events.length, 0)
    assert.equal(d.view.active, false)
    assert.equal(d.view.paused, true)
    assert.equal(d.view.advice, null)
  }
  let d = drill.observe({ at: 60000, guard: 'off', level: 'busy', waiting: 1, oldestWaitingMs: 10000 })
  assert.equal(d.events.length, 0)
  assert.equal(d.view.paused, true)
  assert.equal(d.view.advice, null)
  d = drill.observe({ at: 70000, guard: 'on', level: 'busy' })
  assert.equal(d.events.length, 0, 'real sustained time starts fresh after a drill')
  d = drill.observe({ at: 70999, guard: 'on', level: 'busy' })
  assert.equal(d.events.length, 0)
  d = drill.observe({ at: 71000, guard: 'on', level: 'busy' })
  assert.equal(d.events.length, 1)
  assert.equal(d.events[0].type, 'alert')
  assert.equal(d.events[0].advice, onpremAdvice)
  d = drill.observe({ at: 72000, guard: 'forced', level: 'high', waiting: 1, oldestWaitingMs: 600000 })
  assert.equal(d.events.length, 0)
  assert.equal(d.view.active, false, 'a drill masks any stale episode view')
  assert.equal(d.view.paused, true)
  assert.equal(d.view.advice, null)
  d = drill.observe({ at: 80000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(d.events.length, 0)
  assert.equal(d.view.active, true, 'the real episode was kept, not falsely recovered by the drill')
  d = drill.observe({ at: 80999, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(d.events.length, 0)
  d = drill.observe({ at: 81000, guard: 'on', level: 'ok', waiting: 0, oldestWaitingMs: 0 })
  assert.equal(d.events.length, 1)
  assert.equal(d.events[0].type, 'recovery')
  assert.equal(d.view.active, false)
  assert.equal(d.view.advice, null)
  ok('drills/off: no alert or advice, no borrowed sustain time, no false recovery')

  // /automation-load shape: numeric oldest wait age and sanitised sustained episode, masked when the current capacity is forced/off.
  const activeView = publicView({ level: 'high', guard: 'on', inFlight: 1, allowed: 0, maxParallel: 3 }, { memAvailablePct: 8, loadPerCpu: 2.7 }, 2, null, {
    held: true, oldestWaitingMs: 333333,
    sustained: {
      active: true, paused: false, level: 'high', openedBy: 'queue', forMs: 12345, oldestWaitingMs: 333333, scope: 'onprem',
      advice: onpremAdvice, taskId: 'secret-task-42', prompt: 'private prompt',
    },
  })
  assert.equal(activeView.oldestWaitingMs, 333333)
  assert.deepEqual(activeView.sustained, {
    active: true, paused: false, level: 'high', openedBy: 'queue', forMs: 12345, oldestWaitingMs: 333333, scope: 'onprem', advice: onpremAdvice,
  })
  assert.ok(!JSON.stringify(activeView).includes('secret-task-42') && !JSON.stringify(activeView).includes('private prompt'))
  const forcedView = publicView({ level: 'high', guard: 'forced', inFlight: 0, allowed: 0, maxParallel: 3 }, {}, 2, null, {
    sustained: { active: true, paused: false, level: 'high', openedBy: 'level', forMs: 1000, oldestWaitingMs: 0, scope: 'cloud' },
  })
  assert.equal(forcedView.sustained.active, false)
  assert.equal(forcedView.sustained.paused, true)
  assert.equal(forcedView.sustained.advice, null)
  assert.equal(forcedView.pressure, null, 'drill draws no machine gauge either')
  const unnamed = publicView({ level: 'ok' }, {}, 0, null, {
    oldestWaitingMs: 'not-a-number',
    sustained: { active: true, paused: false, level: 'weird', scope: 'mars', forMs: -5, oldestWaitingMs: -1, advice: 'untrusted' },
  })
  assert.equal(unnamed.oldestWaitingMs, 0)
  assert.equal(unnamed.sustained.active, true)
  assert.equal(unnamed.sustained.level, 'ok')
  assert.equal(unnamed.sustained.scope, 'unknown')
  assert.equal(unnamed.sustained.forMs, 0)
  assert.equal(unnamed.sustained.oldestWaitingMs, 0)
  assert.equal(unnamed.sustained.advice, PRESSURE_ADVICE.unknown, 'unknown deployment gets neutral advice, never a copied string')
  const rawAges = [[PRESSURE_SUSTAIN_MS, 300000], [PRESSURE_RECOVER_MS, 120000], [QUEUE_WAIT_ALERT_MS, 300000]]
  assert.ok(rawAges.every(([a, b]) => a === b && QUEUE_WAIT_ALERT_MS < HOLD_LIMIT_MS), 'queue alert fires before anti-starvation')
  ok('/automation-load shape: observable oldest wait age, bounded sustained episode, neutral/forced masking')
}

// 9. wiring: the host asks before it fires, follows the engine's status, serves a read-only route; the page shows it
{
  const idx = readFileSync(join(here, 'index.js'), 'utf8')
  assert.ok(/from '\.\/automation-load\.mjs'/.test(idx), 'index.js imports the rules')
  assert.ok(/kbMakeTrigger\(\{[\s\S]{0,400}capacity: kbLoadCapacity,[\s\S]{0,60}admit: autoLoadAdmit/.test(idx), 'the trigger is given the capacity and the admission rule')
  assert.ok(/createPressureTracker as autoLoadPressureTracker, deploymentOf as autoLoadDeployment, pressureLogLine as autoLoadPressureLog/.test(idx), 'the host imports the sustained tracker, explicit deployment resolver and log formatter')
  assert.ok(/const kbPressureTracker = autoLoadPressureTracker\(\{\s+scope: autoLoadDeployment\(process\.env, onCloudComputer\(process\.env\)\),\s+\}\)/.test(idx), 'advice uses only trusted explicit deployment settings; unknown stays neutral')
  assert.ok(/let oldestWaitingMs = null/.test(idx) && /const started = new Set\(pick\.map/.test(idx), 'the trigger computes the age of the oldest due run still held behind the cap')
  assert.ok(/oldestWaitingMs = oldestHeldDue === null \? 0 : Math\.max\(0, Math\.round\(nowMs - oldestHeldDue\)\)/.test(idx), 'oldest wait age comes from the real due list after admission')
  assert.ok(/return \{ fired, failed, held, oldestWaitingMs, level, guard \}/.test(idx), 'the tick returns the queue wait age, level and guard for the tracker')
  assert.ok(/const observed = kbPressureTracker\.observe\(\{[\s\S]{0,250}guard: r\.guard,[\s\S]{0,120}level: r\.level,[\s\S]{0,120}waiting: r\.held,[\s\S]{0,120}oldestWaitingMs: r\.oldestWaitingMs,[\s\S]{0,300}autoLoadPressureLog\(event\)/.test(idx), 'each real scheduler tick is observed and events go to the admin log')
  assert.ok(/const oldestWaitingMs = due\.length > 0 \? Math\.max\(0, Math\.round\(nowMs - due\[0\]\.at\)\) : 0/.test(idx), 'the load view exposes the current oldest wait age')
  assert.ok(/oldestWaitingMs,\s+sustained: kbPressureTracker\.view\(\)/.test(idx), 'the load view carries the sustained episode and advice')
  assert.ok(!/kbLoadHeld/.test(idx) && !/run\(s\) waiting for the machine/.test(idx), 'the held-count warning is gone: one alert per episode comes from the tracker')
  assert.ok(/kbLoadInflight\.start\(sessionId\)/.test(idx), 'a run is counted when its session is created')
  assert.ok(/ctx\.on\('agent\/status'[\s\S]{0,300}kbLoadInflight\.status\(/.test(idx), 'the engine\'s status ends a run')
  assert.ok(/ctx\.on\('agent\/disposed'[\s\S]{0,300}kbLoadInflight\.end\(/.test(idx), 'a disposed session ends a run')
  assert.ok(/autoLoadGuardOff\(process\.env\)/.test(idx), 'the off switch is honoured')
  assert.ok(/ctx\.on\('tools\/pre-execute', async \(exec, next\) => \{[\s\S]{0,800}walk\.depth > 0 && autoLoadIsSubagent\(exec\.name\) === true[\s\S]{0,500}kind: 'deny', reason: autoLoadRefusal\(level\)/.test(idx), 'a sub-agent call from an automation run is refused beyond the level\'s limit')
  assert.ok(/kbRememberRunSession\(sessionId, typeof task\.id === 'string' \? task\.id : null\)/.test(idx), 'every run is remembered as a run, with its automation')
  assert.ok(/if \(walk\.depth > 0\) kbRunActivity\.hit\(walk\.root\)/.test(idx), 'every tool call of a run (or its sub-agents) is counted for the run')
  assert.ok(/ctx\.effect\(\(\) => \{\s+const timer = setInterval\(\(\) => \{ kbLoadRecord\(\) \}, 10000\)[\s\S]{0,300}clearInterval\(timer\)/.test(idx), 'a reading every ten seconds, stopped with the plugin')
  assert.ok(/sendJson\(res, 200, Object\.assign\(\{ ok: true \}, await kbLoadViewOf\(\)\)\)/.test(idx), 'the route answers with the full view')
  assert.ok(/autoSettingsPaused\(await kbAutoSettingsRead\(\)\) !== true\) \{\s+for \(const t of await kbTasksRead\(\)\)/.test(idx), 'nothing waits for the computer while the scheduler is paused')
  assert.ok(/scope\.systemPrompt\.context\(\{[\s\S]{0,200}name: 'kybernos:automation-load'[\s\S]{0,300}const w = kbRunWalk\(context\.agent\); if \(w\.depth === 0\) return ''; const lv = autoLoadFresh\(kbLoadLast, Date\.now\(\)\); return kbTeamRunRoots\.has\(w\.root\) && lv !== 'high' \? '' : autoLoadNote\(lv\)/.test(idx), 'only a run gets the note, and only from a fresh reading; a team\'s run is not told to work alone unless the computer is very busy (2026-12-09)')
  assert.ok(/name: 'kybernos:automation-load',\s+order: 160,\s+interpolate: false,\s+required: true,/.test(idx), 'the note is a required context (UJ-207): the engine calls the text of an optional context only while the runtime context is not suppressed, and a run\'s context is, so without it the line never reached the model; a chat still gets nothing, the text is empty there')
  assert.ok(/const settings = await kbAutoSettingsRead\(\)\s+if \(autoSettingsPaused\(settings\) === true\) \{ kbLoadCapacity\(\)/.test(idx), 'a paused scheduler still refreshes the reading')
  assert.ok(/forced !== null \? \{ level: forced/.test(idx), 'the forced level wins over the reading')
  assert.ok(/kern\.memorystatus_level/.test(idx), 'macOS memory is the system\'s pressure figure')
  assert.ok(/const plat = osPlatform\(\)\s+if \(autoLoadMemoryUnreadable\(plat\) === true\) return resolve\(\{ pct: null, mb: null \}\)\s+if \(plat === 'darwin'\)/.test(idx), 'iOS never reads os.freemem (about 1 % on a healthy phone): the memory is unknown there')
  assert.ok(/plat === 'darwin'[\s\S]{0,700}resolve\(\{ pct: null, mb: null \}\)/.test(idx), 'macOS never falls back to os.freemem (it reads ~10 % on a healthy Mac)')
  const route = /path: '\/kybernos\/automation-load'[\s\S]{0,1600}/.exec(idx)
  assert.ok(route !== null, 'the route exists')
  assert.ok(/req\.method !== 'GET'/.test(route[0]) && /sameOriginStrict\(req\)/.test(route[0]), 'read-only and same origin')
  assert.ok(/kbLoadViewOf\(\)/.test(route[0]) && /const kbLoadViewOf = async \(\) => \{[\s\S]{0,3000}return autoLoadView\(/.test(idx), 'the answer goes through the public view')
  const cli = readFileSync(join(here, 'client.js'), 'utf8')
  assert.ok(/fetch\('\/kybernos\/automation-load'/.test(cli), 'the page reads the load')
  assert.ok(/const KbLoadGauge = [\s\S]{0,1400}role: 'meter'[\s\S]{0,400}aria-valuenow/.test(cli), 'the gauge is a meter with its value')
  assert.ok(/h\(KbLoadGauge, \{ load: ld \}\)/.test(cli) && /h\(KbLoadGauge, \{ load: ml \}\)/.test(cli), 'the gauge is on the settings row and in the board banner')
  assert.ok(/const heldByLoad = [\s\S]{0,260}ml\.inFlight >= ml\.allowed/.test(cli) && /heldByLoad === true \? 'tasks\.board\.st\.load' : 'tasks\.board\.st\.due'/.test(cli), 'a due card held by the cap says so, not "the scheduler starts it"')
  assert.ok(/if \(heldByLoad === true\) \{[\s\S]{0,260}tasks\.board\.load\.title/.test(cli), 'the banner says "waiting for the computer" when the cap holds the runs')
  ok('host wiring: asked before firing, followed through agent/status, read-only route; the page reads it')

  // the size of the machine reaches the maximum, and a maximum of one is said in the singular
  assert.ok(/const kbLoadMaxParallel = \(\(\) => \{[\s\S]{0,200}osTotalmem\(\) \/ 1048576[\s\S]{0,200}return autoLoadMaxParallel\(process\.env, mb\)/.test(idx), 'the host gives the total memory to the maximum')
  assert.ok(/kbt\(max === 1 \? 'kbld\.m\.idle1' : 'kbld\.m\.idle'\)/.test(cli), 'the strip says "one at a time" when the maximum is one')
  assert.ok(/'kbld\.foot\.' \+ level \+ \(level === 'ok' && max === 1 \? '1' : ''\)/.test(cli), 'the detail footer says it in the singular')
  assert.ok(/ld\.maxParallel === 1 \? 'ok1' : 'ok'/.test(cli), 'the settings row says it in the singular')
  for (const k of ['kbld.m.idle1', 'kbld.foot.ok1', 'kbauto.set.load.ok1']) assert.ok(hasEntry(k), k + ' has both languages')
  ok('size wiring: the memory reaches the maximum; one at a time is said in the singular, in both languages')
}

// 10. the page's drawing helpers (the pure part of client.js, run as they are) and the way the strip, the detail and the rows are wired
{
  const cli = readFileSync(join(here, 'client.js'), 'utf8')
  const from = cli.indexOf('const KB_LD_POINTS = 30')
  const to = cli.indexOf('const kbLdIcon = ')
  assert.ok(from > 0 && to > from, 'the helpers are where the test looks for them')
  const mod = await import('data:text/javascript,' + encodeURIComponent(cli.slice(from, to) + '\nexport { KB_LD_POINTS, kbLdLevel, kbLdTone, kbLdPath, kbLdSteps, kbLdRing, kbLdClock, kbLdRamp, kbLdInt, kbLdCloudView, kbLdPush }'))
  assert.equal(mod.kbLdLevel({ level: 'high' }), 'high')
  assert.equal(mod.kbLdLevel({ level: 'busy' }), 'busy')
  for (const bad of [null, undefined, {}, { level: 'weird' }, 'busy']) assert.equal(mod.kbLdLevel(bad), 'ok')
  assert.equal(mod.kbLdTone(100), 'var(--dsw-alias-state-error-primary)')
  assert.equal(mod.kbLdTone(50), 'var(--dsw-alias-state-warn-primary)')
  assert.equal(mod.kbLdTone(49), 'var(--dsw-alias-state-success-primary)')
  assert.equal(mod.kbLdTone(null), 'var(--dsw-alias-state-success-primary)')
  // a full history starts at the left edge and ends at the right edge; a short one grows from the right
  const full = mod.kbLdPath(new Array(30).fill(50), 92, 26, 0, 100, 30)
  assert.ok(/^M0\.0 /.test(full.line) && /L92\.0 /.test(full.line), full.line)
  const few = mod.kbLdPath([10, 20], 92, 26, 0, 100, 30)
  assert.ok(/^M88\.8 /.test(few.line) && /L92\.0 /.test(few.line), 'a short history sits at the right: ' + few.line)
  assert.ok(few.area.endsWith('Z') && /L92\.0 26 L88\.8 26 Z$/.test(few.area), 'the area closes under the line')
  assert.deepEqual(mod.kbLdPath([], 92, 26, 0, 100, 30), { line: '', area: '' })
  assert.deepEqual(mod.kbLdPath([null, null], 92, 26, 0, 100, 30), { line: '', area: '' }, 'nothing measured, nothing drawn')
  const gap = mod.kbLdPath([10, null, 20], 92, 26, 0, 100, 3)
  assert.equal((gap.line.match(/M/g) || []).length, 2, 'a gap lifts the pen')
  const top = mod.kbLdPath([100], 10, 20, 0, 100, 2).line
  const bottom = mod.kbLdPath([0], 10, 20, 0, 100, 2).line
  assert.ok(Number(top.split(' ')[1]) < Number(bottom.split(' ')[1]), 'higher is drawn higher, and inside the box')
  assert.ok(Number(top.split(' ')[1]) >= 0 && Number(bottom.split(' ')[1]) <= 20)
  const steps = mod.kbLdSteps([0, 2, 2, 1], 160, 30, 3, 30).line
  assert.equal((steps.match(/L/g) || []).length, 6, 'a stair: a horizontal and a vertical per step')
  assert.equal(mod.kbLdSteps([], 160, 30, 3, 30).line, '')
  assert.equal(mod.kbLdRing(0), '0.0 150.8')
  assert.equal(mod.kbLdRing(100), '150.8 150.8')
  assert.equal(mod.kbLdRing(250), '150.8 150.8', 'never past the circle')
  assert.equal(mod.kbLdRing(null), '0.0 150.8')
  assert.equal(mod.kbLdClock(0), '00:00')
  assert.equal(mod.kbLdClock(65000), '01:05')
  assert.equal(mod.kbLdClock(3599000), '59:59')
  assert.equal(mod.kbLdClock(3661000), '1:01:01')
  assert.equal(mod.kbLdClock(-5), '00:00')
  assert.equal(mod.kbLdClock('x'), '00:00')

  // the page's copy of the pressure rule agrees with the host's, over a grid (the page imports no host module)
  for (let pct = 0; pct <= 100; pct += 5) for (const mb of [50, 150, 200, 300, 400, 600, 800, 1200, 4000]) for (const cpu of [0, 0.5, 1.49, 1.5, 2, 2.49, 2.5, 5]) {
    const host = pressureParts({ memAvailablePct: pct, memAvailableMb: mb, loadPerCpu: cpu })
    assert.equal(mod.kbLdInt(mod.kbLdRamp(cpu, 0, 1.5, 2.5)), host.cpu, 'cpu ' + cpu)
    assert.equal(mod.kbLdInt(Math.max(mod.kbLdRamp(pct, 100, 20, 10), mod.kbLdRamp(mb, 800, 400, 200))), host.mem, 'mem ' + pct + ' % ' + mb + ' MB')
  }
  // a cloud computer's last beat, as the reading the strip draws
  const beat = { id: 'c1', name: 'Home', state: 'awake', memoryMb: 1024, load: { level: 'busy', pressure: 71, cpuPerCore: 1.12, memAvailMb: 310, memTotalMb: 980, running: 1, waiting: 1, allowed: 1, runningTasks: [{ taskRef: 'st-1', startedAt: '2026-10-23T11:58:30.000Z' }] } }
  const at = Date.parse('2026-10-23T12:00:00Z')
  const cloudView = mod.kbLdCloudView(beat, at)
  assert.deepEqual([cloudView.level, cloudView.pressure, cloudView.inFlight, cloudView.allowed, cloudView.waiting, cloudView.cloud], ['busy', 71, 1, 1, 1, true])
  assert.deepEqual([cloudView.mem.availPct, cloudView.mem.usedPct, cloudView.mem.availMb, cloudView.mem.totalMb], [32, 68, 310, 980])
  assert.equal(cloudView.cpu.pressure, 37, 'the processor ring from its load per core')
  assert.equal(cloudView.mem.pressure, 73, 'the memory tone from the share and from the MB, the worse of the two (310 MB is under the 400 MB bound)')
  assert.deepEqual(cloudView.subagents, { limit: 1, active: 0, refused: 0 }, 'busy: one sub-agent at a time')
  assert.deepEqual(cloudView.runs.map((r) => [r.taskId, r.elapsedMs, r.lighter]), [['st-1', 90000, true]])
  assert.equal(mod.kbLdCloudView({ ...beat, load: { ...beat.load, level: 'ok' } }, at).subagents.limit, null)
  assert.equal(mod.kbLdCloudView({ ...beat, load: { ...beat.load, level: 'high' } }, at).subagents.limit, 0)
  for (const quiet of [null, undefined, 'x', {}, { ...beat, state: 'suspended' }, { ...beat, state: 'creating' }, { ...beat, state: 'off' }, { ...beat, load: null }]) assert.equal(mod.kbLdCloudView(quiet, at), null, JSON.stringify(quiet))
  // the readings kept while the page is open: thirty at most, in order
  let kept = null
  for (let i = 0; i < 40; i += 1) kept = mod.kbLdPush(kept, { ...cloudView, pressure: i, inFlight: i % 3 })
  assert.equal(kept.total.length, 30)
  assert.deepEqual(kept.total.slice(-3), [37, 38, 39])
  assert.deepEqual([kept.cpu.length, kept.mem.length, kept.runs.length], [30, 30, 30])

  // Module frame: shared rail + header (no horizontal module tabs), Kaby under Home acting on the page body; standalone keeps its tabs and strip.
  assert.ok(/h\('aside', \{ ref: sideRef, id: 'kba-module-side', 'data-kb': 'module-side',[\s\S]{0,160}\.\.\.moduleFrameSide\(h, \{ top: sideTop, rows: sideRows, launcher: sideLauncher, footer: sideFooter \}\)\)/.test(cli), 'module mode draws the shared sidebar from its rows and launcher')
  assert.ok(/moduleFrameHeader\(h, \{ icon: Icon\('zap', 20\), title: moduleTitle, menu: drawerButton, titleTools: moduleHelp, actions: moduleActions \}\)/.test(cli), 'module mode draws one shared header with icon, title, help and page actions')
  assert.ok(/h\(KbModuleActions, \{ id: 'tasks', title: moduleTitle, target: pageRef \}\)/.test(cli) && /ref: pageRef/.test(cli), 'the Kaby launcher in the rail targets the page body')
  assert.ok(!/h\(KbTabsBar, \{ dataKb: 'automations-module'/.test(cli) && !/const moduleTabs =/.test(cli), 'the horizontal module tabset is gone')
  assert.ok(/h\('div', \{ className: 'kbld-row' \},\s+h\(KbTabsBar, \{ dataKb: 'automations-sections', value: section, onChange: setSection, tabs: autoTabs, extra: \[kbtaSegment\(team, section, \(\) => setSection\('team'\)\)\] \}\),\s+h\(KbLoadStrip, \{ load: machineLoadPair\[0\], computers: computersPair\[0\]\.list, computersAt: computersPair\[0\]\.at \}\)\)/.test(cli), 'standalone mode keeps its tabs and the load strip on the tabs row')
  assert.ok(/loadLast \? null : loadRow,[\s\S]{0,160}loadLast \? loadRow : null\)/.test(cli) && /section === 'home' \|\| section === 'suggestions'/.test(cli), 'Home shows its work before the load strip')
  assert.ok(/fetch\('\/kybernos-cloud\/computers', \{ cache: 'no-store', credentials: 'same-origin' \}\)/.test(cli) && !/fetch\('\/kybernos-cloud\/computers', \{[^}]*method/.test(cli), 'the page reads the computers, never writes them')
  assert.ok(/timer = setTimeout\(read, list\.length > 0 \? 10000 : 60000\)/.test(cli), 'with no computer to show it asks once a minute, with some every ten seconds')
  assert.ok(/role: 'tablist', 'aria-label': kbt\('kbld\.tabs'\)/.test(cli) && /role: 'tab', className: 'kbld-tab', 'aria-selected'/.test(cli), 'the computers are tabs with their state')
  assert.ok(/cloud === null \? h\('button', \{ type: 'button', className: 'kbld-link', 'data-kb': 'load-settings'/.test(cli), 'only this machine has a settings link: no dead link for a computer in the cloud')
  assert.ok(/'data-kb': 'load-else'/.test(cli) && /kbt\('kbld\.elseN'\)/.test(cli), 'another computer that is busy is said on the strip')
  for (const k of ['kbld.here', 'kbld.tabs', 'kbld.st.asleep', 'kbld.st.waking', 'kbld.st.winding_down', 'kbld.st.off', 'kbld.st.noreading', 'kbld.else1', 'kbld.elseN', 'kbld.note.asleep', 'kbld.note.waking', 'kbld.note.winding_down', 'kbld.note.off', 'kbld.note.noreading', 'kbld.sinceOpen', 'kbld.unit.mb', 'kbld.unit.gb']) assert.ok(hasEntry(k), k + ' has both languages')
  assert.ok(/a\.weight !== null \? kbLdStateCell\(a\) : h\('span', \{ className: 'kba-last'/.test(cli), 'a row with a weight draws it, any other row is untouched')
  assert.ok(/weight: kbLdRowWeight\(machineLoadPair\[0\], t, runIds\.indexOf\(t\.id\) >= 0, Date\.now\(\)\)/.test(cli), 'the weight is only for a run the engine also says is running')
  const stripSrc = cli.slice(cli.indexOf('const KbLoadStrip = '), cli.indexOf('const kbLdRowWeight = '))
  assert.ok(/addEventListener\('mousedown', away\)/.test(stripSrc) && /ev\.key === 'Escape'/.test(stripSrc) && /removeEventListener\('mousedown', away\)/.test(stripSrc), 'the detail closes on a click outside and on Escape, and lets go of both listeners')
  assert.ok(/kbOpenSettingsPage\(\['kybernos-automations'\]\)/.test(cli), 'the detail links to the Automations settings')
  assert.ok(/if \(v !== null && typeof v\.pressure !== 'number' && many !== true\) return h\('div', \{ className: 'kbld'/.test(cli), 'no gauge when the figure is not the machine\'s (and no strip to pick a computer on when there is only this machine)')
  assert.ok(/setInterval\(read, 10000\)/.test(cli), 'the page reads the load every ten seconds, as the host samples')
  assert.ok(/\.kba-rowbtn,\.kba-rowhead\{display:grid;grid-template-columns:minmax\(0,1\.2fr\) minmax\(0,1\.2fr\) minmax\(150px,236px\) 112px 64px/.test(cli), 'the State column has room for the weight, in the header and in the rows')
  assert.ok(/const weight = \(col === 'upcoming' && it\.due === true\) \|\| \(col !== 'upcoming' && it\.state === 'running'\) \? kbLdRowWeight\(props\.load, t, col !== 'upcoming', nowMs\) : null/.test(cli) && /\(weight !== null \? kbLdBlock\(weight, kbt\('tasks\.board\.chip\.running'\)\) : \(status !== ''/.test(cli), 'Columns: a run going or a due run held back carries the weight block instead of the plain status line')
  assert.ok(/const weight = kbLdRowWeight\(props\.load, t, runIds\.indexOf\(t\.id\) >= 0, now\)/.test(cli) && /weight !== null \? kbLdBlock\(weight, kbt\('tasks\.board\.chip\.running'\)\) : null,\s+h\('div', \{ className: 'kbcc-figs' \}/.test(cli) && /h\(KbAutoCards, \{ load: machineLoadPair\[0\]/.test(cli), 'Cards: the weight sits between the title and the figures, and the view is given the load')
  assert.ok(/const kbLdStateCell = \(a\) => h\('span'/.test(cli) && /const kbLdBlock = \(w, label\) =>/.test(cli) && /kbLdInner\(a\.weight, a\.lastLabel\)/.test(cli), 'the List cell and the two blocks share one builder')
  assert.ok(/const wt = g\.state === 'running' && t !== undefined \? kbLdRowWeight\(props\.load, t, true, nowMs\) : null/.test(cli) && /className: 'kbbd-lt', 'data-kb': 'event-lighter'/.test(cli), 'Calendar: a run going has its weight in its chip (tooltip, label) and a leaf when it works lighter')
  assert.ok(/it\.state === 'running' \|\| \(it\.state === 'planned' && it\.atMs <= nowMs\)\) \? kbLdRowWeight\(props\.load, t, it\.state === 'running', nowMs\) : null/.test(cli) && /h\(React\.Fragment, \{ key: it\.key \}, row, w !== null \? kbLdBlock\(w, kbt\('tasks\.board\.chip\.running'\)\) : null\)/.test(cli), 'Calendar: the detail strip carries the block under a run going, or a due run held back')
  // every string of the strip exists in both languages
  const keys = Array.from(new Set(cli.match(/kbt\('kbld\.[a-zA-Z.]+'\)/g) || [])).map((k) => k.slice(5, -2))
  assert.ok(keys.length > 20, 'the strip uses its strings')
  for (const k of keys) assert.ok(hasEntry(k), 'both languages for ' + k)
  for (const k of ['kbld.foot.ok', 'kbld.foot.busy', 'kbld.foot.high', 'kbld.level.ok', 'kbld.level.busy', 'kbld.level.high']) assert.ok(hasEntry(k), 'the dictionary has ' + k) // built as 'kbld.level.' + level in the client: the dictionary is where they are written
  ok('client: the drawing helpers (path, stairs, ring, clock) and the wiring of strip, detail and rows')
}

console.log('\n' + pass + ' checks passed')
