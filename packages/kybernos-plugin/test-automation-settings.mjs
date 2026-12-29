#!/usr/bin/env node
/** Rules of the Automations settings (automation-settings.mjs) and their wiring in index.js and client.js.
 *  Usage: node packages/kybernos-plugin/test-automation-settings.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaults, normalize, publicView, apply, isPaused, scheduleHeld, KEYS, STABLE_CHOICES, DEFAULT_STABLE_AFTER } from './automation-settings.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))

// 1. defaults and normalisation
assert.deepEqual(defaults(), { version: 1, showNativeTasks: false, paused: false, autoSkill: true, stableAfter: 5 })
for (const bad of [null, undefined, 'x', 7, [], [true]]) assert.deepEqual(normalize(bad), defaults(), 'a non-object reads as the defaults')
assert.deepEqual(normalize({ showNativeTasks: 'yes', paused: 1, autoSkill: 'on', stableAfter: '10' }), defaults(), 'a wrong type reads as the default')
assert.equal(normalize({ stableAfter: 7 }).stableAfter, DEFAULT_STABLE_AFTER, 'a number that is not a choice reads as the default')
assert.equal(normalize({ stableAfter: 20 }).stableAfter, 20)
assert.deepEqual(STABLE_CHOICES, [3, 5, 10, 20])
assert.equal(defaults().autoSkill, true, 'suggesting skills is on by default: a suggestion is not active until the person accepts it')
assert.equal(normalize({ paused: true }).paused, true)
assert.equal(normalize({ paused: true }).showNativeTasks, false, 'a missing key reads as its default')
ok('defaults, and what a damaged file reads as')

// 2. the public view carries the switches and the choice, and nothing else
assert.deepEqual(Object.keys(publicView({ showNativeTasks: true, paused: false, secret: 'x', version: 9 })).sort(), KEYS.concat(['stableAfter', 'failureLimit', 'callLimits', 'moneyLimits']).sort())
ok('the public view has only the switches and the choice')

// 3. apply: booleans, known keys, all or nothing
{
  const a = apply(defaults(), { paused: true })
  assert.equal(a.ok, true); assert.equal(a.state.paused, true); assert.equal(a.state.showNativeTasks, false)
  const b = apply(a.state, { showNativeTasks: true, paused: false })
  assert.equal(b.ok, true); assert.equal(b.state.showNativeTasks, true); assert.equal(b.state.paused, false)
  for (const bad of [null, [], 'x', {}, { paused: 'true' }, { paused: true, other: 1 }, { version: 2 }, { stableAfter: 7 }, { stableAfter: '5' }, { stableAfter: true }, { autoSkill: 1 }]) assert.equal(apply(defaults(), bad).ok, false)
  const c = apply(defaults(), { autoSkill: true, stableAfter: 10 })
  assert.equal(c.ok, true); assert.equal(c.state.autoSkill, true); assert.equal(c.state.stableAfter, 10)
  assert.equal(apply(defaults(), { autoSkill: true, stableAfter: 7 }).ok, false, 'one bad value refuses the whole patch')
  assert.equal(apply(defaults(), { paused: true, other: 1 }).ok, false, 'a patch with one bad key changes nothing')
  ok('apply accepts known booleans and refuses the rest whole')
}

// 4. isPaused is fail-open
assert.equal(isPaused({ paused: true }), true)
for (const v of [null, undefined, {}, { paused: 'true' }, 'oops']) assert.equal(isPaused(v), false, 'an unreadable state never holds the scheduler')
ok('a damaged file never holds the scheduler')

// 5. wiring: the host holds the tick when paused, the route is guarded like /kybernos/tasks, the page exists
{
  const idx = readFileSync(join(here, 'index.js'), 'utf8')
  assert.ok(/from '\.\/automation-settings\.mjs'/.test(idx), 'index.js imports the rules')
  assert.ok(/const kbTasksTick = async \(\) => \{[\s\S]{0,400}autoSettingsPaused\(/.test(idx), 'the tick is held while paused')
  const route = /path: '\/kybernos\/automation-settings'[\s\S]{0,1800}/.exec(idx)
  assert.ok(route !== null, 'the route exists')
  assert.ok(/kbAutoSkillsPass\(\)\.catch\(\(\) => null\)/.test(idx), 'the automatic skill pass runs after the tick and never delays or breaks it')
  const skills = /path: '\/kybernos\/automation-skills'[\s\S]{0,2600}/.exec(idx)
  assert.ok(skills !== null && /sameOriginStrict\(req\)/.test(skills[0]) && /req\.method === 'POST'\) \{ const refused = await kbTasksRefused\(req\)/.test(skills[0]), 'the skills route checks the origin and needs the signed session to write')
  assert.ok(/sameOriginStrict\(req\)/.test(route[0]), 'the route checks the origin')
  assert.ok(/kbTasksRefused\(req\)/.test(route[0]), 'a change needs the signed session, like /kybernos/tasks')
  ok('host wiring: tick held when paused, route guarded like the tasks route')
}

console.log('\n' + pass + ' checks passed')

assert.equal(publicView({}).failureLimit, 0)
for (const n of [-1, 11, 1.5, '2', true, null]) assert.equal(apply({}, { failureLimit: n }).ok, false)
const configured = apply({}, { failureLimit: 2 }).state
assert.equal(apply(configured, { paused: true }).state.failureLimit, 2)
const error = { status: 'error' }
assert.equal(scheduleHeld([error, error], 0), false)
assert.equal(scheduleHeld([error], 2), false)
assert.equal(scheduleHeld([error, { status: 'trial' }, { status: 'skipped' }, error], 2), true)
assert.equal(scheduleHeld([error, { status: 'fired' }, error], 2), false)
assert.equal(scheduleHeld([error, error, { status: 'queued' }], 2), false)

const capped = apply({}, { callLimits: { run: 3, day: 10 } })
assert.deepEqual(publicView(apply(capped.state, { paused: true }).state).callLimits, { run: 3, day: 10 })
assert.equal(publicView(apply(capped.state, { callLimits: null }).state).callLimits, null)
for (const callLimits of [true, [], {}, { run: 1 }, { run: 0, day: 1 }, { run: 2, day: 1 }, { run: 1.5, day: 2 }, { run: 1, day: 100001 }, { run: 1, day: 2, extra: true }]) assert.equal(apply({}, { callLimits }).ok, false)
