import assert from 'node:assert/strict'
import { test } from 'node:test'
import { followDecision } from './goal-follow-decision.mjs'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const windows = (...values) => values.map((value, i) => ({ value, count: i + 1 }))
const base = { rule: 'vision', threshold: 50, seconds: 15, readings: windows(50), policy: 'any' }
const decide = overrides => followDecision({ ...base, ...overrides })
const reject = overrides => assert.throws(() => decide(overrides), TypeError)

test('explain recovery and distinguish separated peaks from consecutive peaks in both languages', () => {
  const piece = readFileSync(new URL('../../sources/kybernos-plugin-client/14i-goal-follow.js', import.meta.url), 'utf8')
  for (const fr of [false, true]) {
    const explain = runInNewContext(piece + '\nkbGoalFollowExplanation', { kbe: (en, french) => fr ? french : en })
    const review = (policy, ...values) => explain(policy, '50%', decide({ policy, readings: windows(...values) }))
    assert.match(explain('recovery', '50%'), fr ? /atteindre 50%.*dernier.*sous/ : /reach 50%.*last.*below/)
    assert.match(review('recovery', 10, 20, 30), fr ? /Aucun pic/ : /No peak/)
    assert.match(review('recovery', 50, 20, 50), fr ? /dernier pic/ : /last peak/)
    assert.match(review('sustained', 90, 0, 90), /1.*2/)
    assert.match(review('sustained', 90, 80, 90), /3.*2/)
  }
})

test('inclusive hit, partial duration, exact output and no mutation', () => {
  const input = Object.freeze({ ...base, readings: Object.freeze(base.readings.map(Object.freeze)) })
  const result = followDecision(input)
  assert.deepEqual(result, { value: 50, count: 1, windows: 1, hits: 1, streak: 1, match: true, suggestion: 'review-visual' })
  assert.deepEqual(followDecision(input), result)
})

test('sustained uses longest run, not total hits or trailing run; count belongs to first peak', () => {
  const policy = 'sustained'
  assert.deepEqual(decide({ policy, readings: windows(90, 0, 90) }),
    { value: 90, count: 1, windows: 3, hits: 2, streak: 1, match: false, suggestion: 'continue' })
  assert.deepEqual(decide({ policy, rule: 'sound', threshold: -30, seconds: 30, readings: windows(-30, -1.5, -12, -100, -30, -100) }),
    { value: -1.5, count: 2, windows: 6, hits: 4, streak: 3, match: true, suggestion: 'review-sound' })
  assert.equal(decide({ policy, readings: windows(50, 50) }).match, true)
})

test('recovery requires a hit and a final reading strictly below threshold', () => {
  for (const [values, expected] of [[[50, 0, 49], true], [[0, 50, 49], true], [[50, 0, 50], false], [[49], false], [[50], false]]) {
    const result = decide({ policy: 'recovery', readings: windows(...values) })
    assert.equal(result.match, expected)
    assert.equal(result.suggestion, expected ? 'confirm-recovery' : 'continue')
  }
})

test('threshold excludes lower endpoint; reading includes both endpoints', () => {
  for (const [rule, min, max] of [['vision', 0, 100], ['sound', -100, 0]]) {
    const settings = { rule, threshold: max, readings: [{ value: min, count: 1 }, { value: max, count: 500 }] }
    assert.deepEqual(decide(settings), { value: max, count: 500, windows: 2, hits: 1, streak: 1, match: true,
      suggestion: rule === 'vision' ? 'review-visual' : 'review-sound' })
    assert.equal(decide({ ...settings, threshold: min + 0.1, readings: windows(min) }).match, false)
    for (const threshold of [min, min - 1, max + 1, NaN, Infinity, String(max), null]) reject({ ...settings, threshold })
    for (const value of [min - 1, max + 1, NaN, -Infinity, Infinity, String(max), null]) reject({ ...settings, readings: windows(max, value) })
  }
})

test('duration limits, dense windows and integer counts', () => {
  for (const seconds of [15, 30, 60]) {
    const readings = windows(...Array(seconds / 5).fill(60))
    assert.equal(decide({ seconds, readings }).streak, seconds / 5)
    reject({ seconds, readings: [...readings, readings[0]] })
  }
  for (const seconds of [0, 5, 20, 45, 61, '15', NaN]) reject({ seconds })
  for (const count of [0, -1, 501, 1.5, '2', NaN, Infinity]) reject({ readings: [{ value: 50, count }] })
  for (const readings of [null, {}, [], Array(2), [null], [[]], [{}], [{ value: 10 }], [{ count: 1 }],
    Object.assign(windows(50), { instructions: 'send' })]) reject({ readings })
})

test('reject malformed settings, raw payloads, extra fields and accessors without invoking them', () => {
  for (const input of [undefined, null, [], {}, 'vision']) assert.throws(() => followDecision(input), TypeError)
  for (const rule of ['audio', 'change', null, ['vision']]) reject({ rule })
  for (const policy of ['always', 'send', null, undefined]) reject({ policy })
  for (const key of ['raw', 'audio', 'image', 'timestamp', 'instructions', Symbol('media')]) {
    reject({ [key]: 'unexpected' })
    reject({ readings: [Object.defineProperty({ value: 50, count: 1 }, key, { value: 'unexpected' })] })
  }
  const get = () => assert.fail('Unexpected getter call')
  reject({ readings: [Object.defineProperty({ count: 1 }, 'value', { get })] })
  reject({ readings: Object.defineProperty([], 0, { get }) })
})
