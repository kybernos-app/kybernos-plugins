#!/usr/bin/env node
/** Goal signals: one observed sample → a small, local, model-free signal for a goal rule.
 *   - extractNumber reads a plain number (only without an explicit path) or a JSON leaf at
 *     a safe dotted path (default price); an explicit path requires JSON carrying it;
 *   - 'change' reports a raw text change without storing the text, only its sha256 hex digest;
 *   - 'variation' reports an absolute percent move of a positive quote against the previous
 *     one, compared unrounded with a tiny tolerance (0.996 % is NOT 1 %);
 *   - 'trend' reports the direction of the last window (default 5) against its first value;
 *     threshold 0 or absent means no threshold: direction is reported, never a threshold alert;
 *   - extreme ratios never yield NaN or Infinity (clamped finite), tiny moves keep precision;
 *   - a two-goal pilot runs a page watcher and a quote watcher side by side, state per goal.
 *  Usage: node packages/kybernos-plugin/test-goal-signals.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { evaluateGoalSample, extractNumber, TREND_WINDOW } from './goal-signals.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const KINDS = new Set(['baseline', 'change', 'variation', 'trend', 'stable'])
const SIG_FIELDS = new Set(['kind', 'value', 'deltaPct', 'alert', 'count'])
const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, (label || 'value') + ': ' + actual + ' vs ' + expected)

/** Run one sample and check the shape of every answer the module gives. */
function run(input) {
  const frozen = input && typeof input === 'object' ? JSON.stringify(input) : null
  const result = evaluateGoalSample(input)
  assert.equal(typeof result, 'object')
  assert.equal(typeof result.ok, 'boolean')
  if (result.ok) {
    const s = result.signal
    assert.equal(KINDS.has(s.kind), true, 'known kind: ' + s.kind)
    assert.equal(typeof s.alert, 'boolean')
    for (const key of Object.keys(s)) assert.equal(SIG_FIELDS.has(key), true, 'no extra signal field: ' + key)
    if ('value' in s) assert.equal(Number.isFinite(s.value), true)
    if ('deltaPct' in s) assert.equal(Number.isFinite(s.deltaPct), true)
    if ('count' in s) assert.equal(Number.isInteger(s.count) && s.count >= 1, true)
    assert.equal(result.state !== null && typeof result.state === 'object', true)
    const text = JSON.stringify(result.state)
    assert.equal(text.length <= 4096, true, 'state stays small')
    assert.equal(text.includes('null'), false, 'no non-finite number turned into null in the state')
    for (const key of Object.keys(result.state)) {
      const v = result.state[key]
      if (typeof v === 'number') assert.equal(Number.isFinite(v), true)
      if (Array.isArray(v)) for (const n of v) assert.equal(Number.isFinite(n), true)
    }
    assert.deepEqual(JSON.parse(JSON.stringify(result.signal)), result.signal, 'signal survives a JSON round trip exactly')
    assert.deepEqual(JSON.parse(text), result.state, 'state survives a JSON round trip exactly')
  } else {
    assert.equal(typeof result.error, 'string')
    assert.equal(result.error.length > 0, true)
  }
  assert.equal(input && typeof input === 'object' ? JSON.stringify(input) : null, frozen, 'input not mutated')
  return result
}
const bad = (input, label) => { const r = run(input); assert.equal(r.ok, false, label); ok('rejects ' + label + ' → ' + r.error) }
const read = (text, path) => extractNumber(text, path)

// ── numeric extraction ──────────────────────────────────────────────────────────────────────────
assert.deepEqual(read('41250.5'), { ok: true, value: 41250.5 })
assert.deepEqual(read(41250.5), { ok: true, value: 41250.5 })
assert.deepEqual(read('41250.5', ''), { ok: true, value: 41250.5 })
assert.deepEqual(read('41250.5', '   '), { ok: true, value: 41250.5 })
assert.deepEqual(read('{"price": 41250.5, "currency": "EUR"}'), { ok: true, value: 41250.5 })
assert.deepEqual(read('{"price":"41250.5"}'), { ok: true, value: 41250.5 })
assert.deepEqual(read('{"rates":{"USD":1.0873}}', 'rates.USD'), { ok: true, value: 1.0873 })
assert.deepEqual(read('{"result":{"XXBTZUSD":{"c":["41250.5","41260.0"]}}}', 'result.XXBTZUSD.c.0'), { ok: true, value: 41250.5 })
assert.deepEqual(read('{"a":[{"b":7}]}', 'a.0.b'), { ok: true, value: 7 })
assert.deepEqual(read('[5, 6]', '0'), { ok: true, value: 5 })
assert.deepEqual(read('[1, {"x": 9}]', '1.x'), { ok: true, value: 9 })
ok('plain numbers (no explicit path) and exact JSON paths (dotted, array index, default price)')

assert.equal(read('').ok, false)
assert.equal(read('   ').ok, false)
assert.equal(read(undefined).ok, false)
assert.equal(read(null).ok, false)
assert.equal(read('hello world').ok, false)
assert.equal(read('12abc').ok, false)
assert.equal(read('1,234.5').ok, false)
assert.equal(read('12 34').ok, false)
assert.equal(read('Infinity').ok, false)
assert.equal(read('1e999').ok, false)
assert.equal(read(NaN).ok, false)
assert.equal(read(Infinity).ok, false)
assert.equal(read(0).ok, false)
assert.equal(read(-1).ok, false)
assert.equal(read('0').ok, false)
assert.equal(read('-0.5').ok, false)
assert.equal(read('-3.5e2').ok, false)
ok('rejects garbage, non-finite and non-positive numbers')

// An explicit path requires JSON carrying that path: the plain-number shortcut is refused.
assert.deepEqual(read('41250.5', 'rates.USD'), { ok: false, error: 'path not found' })
assert.deepEqual(read(41250.5, 'price'), { ok: false, error: 'path not found' })
assert.deepEqual(read('41250.5', 'price'), { ok: false, error: 'path not found' })
assert.deepEqual(read('hello', 'price'), { ok: false, error: 'path requires JSON' })
assert.equal(run({ rule: 'variation', threshold: 2, path: 'rates.USD', text: '41250.5', previous: null }).ok, false)
assert.equal(run({ rule: 'trend', threshold: 1, path: 'price', text: '100', previous: null }).ok, false)
assert.deepEqual(read('{"price": 41250.5}', 'price'), { ok: true, value: 41250.5 })
assert.deepEqual(read('{"rates":{"USD":1.0873}}', ' rates.USD '), { ok: true, value: 1.0873 })
ok('an explicit JSON path rejects the plain-number fallback; JSON at that path still works')

assert.equal(read('{"price": 0}').ok, false)
assert.equal(read('{"price": -5}').ok, false)
assert.equal(read('{"price": null}').ok, false)
assert.equal(read('{"price": true}').ok, false)
assert.equal(read('{"price": {"value": 5}}').ok, false)
assert.equal(read('{"price": [5]}').ok, false)
assert.equal(read('{"price": "abc"}').ok, false)
assert.equal(read('{"other": 5}').ok, false)
assert.equal(read('{"price": 5', 'price').ok, false)
assert.equal(read('{"price": 5}', 42).ok, false)
assert.equal(read('{"price": 5}', 'price.toFixed').ok, false)
assert.equal(read('{"price": 5}', 'constructor').ok, false)
assert.equal(read('{"price": 5}', '__proto__').ok, false)
assert.equal(read('{"a": 5}', 'a.toString').ok, false)
assert.equal(read('{"a": 5}', 'a..b').ok, false)
assert.equal(read('[5, 6]', 'price').ok, false)
assert.deepEqual(read('{"__proto__": {"x": 9}}', '__proto__.x'), { ok: false, error: 'path not found' })
assert.deepEqual(read('{"price": 5, "__proto__": {"polluted": true}}', 'price'), { ok: true, value: 5 })
assert.equal(({}).polluted, undefined)
ok('rejects zero, negative, non-numeric leaves, missing paths and prototype keys')

// ── rule 'change' (raw text, sha256 digest only, never the text) ───────────────────────────────
{
  const secret = 'Only 3 rooms left — book before Friday, ref 77-B'
  const expected = createHash('sha256').update(secret, 'utf8').digest('hex')
  assert.equal(expected.length, 64)

  const first = run({ rule: 'change', threshold: 0, path: '', text: secret, previous: null })
  assert.equal(first.ok, true)
  assert.deepEqual(first.signal, { kind: 'baseline', alert: false })
  assert.deepEqual(first.state, { hash: expected }, 'standard node:crypto sha256 hex digest')
  assert.equal(/^[0-9a-f]{64}$/.test(first.state.hash), true)
  assert.equal(JSON.stringify(first.state).includes(secret), false, 'state never carries the text')
  assert.equal(JSON.stringify(first.state).length <= 80, true)

  const same = run({ rule: 'change', text: secret, previous: first.state })
  assert.deepEqual(same.signal, { kind: 'stable', alert: false })
  assert.deepEqual(same.state, first.state)

  const changed = run({ rule: 'change', text: 'Only 2 rooms left — book before Friday, ref 77-B', previous: same.state })
  assert.deepEqual(changed.signal, { kind: 'change', alert: true })
  assert.equal(JSON.stringify(changed.state).includes('rooms'), false)

  const back = run({ rule: 'change', text: secret, previous: changed.state })
  assert.deepEqual(back.signal, { kind: 'change', alert: true })
  assert.deepEqual(back.state, first.state, 'same text, same digest')
  ok('change: baseline, then stable or change; state is the sha256 hex digest only')

  // the raw text is compared exactly as given (whitespace differs → change)
  const spaced = run({ rule: 'change', text: ' ' + secret, previous: first.state })
  assert.equal(spaced.signal.kind, 'change')
  ok('change compares the raw text as given')

  for (const t of ['', '   ', '\n\t', null, undefined, {}, [], true, NaN]) {
    assert.equal(run({ rule: 'change', text: t, previous: null }).ok, false, 'empty or non-text sample: ' + String(t))
  }
  ok('change: empty or non-text samples are refused')

  const badPrev = run({ rule: 'change', text: secret, previous: 'nonsense' })
  assert.deepEqual(badPrev.signal, { kind: 'baseline', alert: false })
  assert.deepEqual(run({ rule: 'change', text: secret, previous: { hash: 42 } }).signal, { kind: 'baseline', alert: false })
  ok('change: an unusable previous state restarts from a baseline')

  const longA = 'x'.repeat(12000)
  const longB = 'x'.repeat(11999) + 'y'
  const la = run({ rule: 'change', text: longA, previous: null })
  assert.equal(JSON.stringify(la.state).length <= 80, true)
  assert.equal(run({ rule: 'change', text: longB, previous: la.state }).signal.kind, 'change')
  ok('change: a 12000-character sample still stores a tiny state and detects a last-character edit')
}

// ── rule 'variation' (absolute percent against the previous positive quote) ─────────────────────
{
  const base = run({ rule: 'variation', threshold: 2, path: 'price', text: '{"price": 100}', previous: null })
  assert.deepEqual(base.signal, { kind: 'baseline', value: 100, alert: false })
  assert.deepEqual(base.state, { last: 100 })

  const flat = run({ rule: 'variation', threshold: 2, text: '{"price": 100}', previous: base.state })
  assert.deepEqual(flat.signal, { kind: 'stable', value: 100, deltaPct: 0, alert: false })
  assert.equal(Object.is(flat.signal.deltaPct, -0), false, 'no -0')

  const small = run({ rule: 'variation', threshold: 2, text: '{"price": 101}', previous: base.state })
  assert.equal(small.signal.kind, 'stable')
  assert.equal(small.signal.alert, false)
  assert.equal(small.signal.deltaPct, 1)
  assert.equal(small.signal.value, 101)

  // the move is measured against the previous sample, not the baseline
  const fromSmall = run({ rule: 'variation', threshold: 2, text: '{"price": 101.9}', previous: small.state })
  near(fromSmall.signal.deltaPct, 0.8910891089, 1e-9, '101.9 vs 101')
  assert.equal(fromSmall.signal.alert, false)
  ok('variation: baseline then small moves are stable, compared with the previous sample')

  const up = run({ rule: 'variation', threshold: 2, text: '{"price": 102}', previous: base.state })
  assert.equal(up.signal.kind, 'variation')
  assert.equal(up.signal.alert, true)
  assert.equal(up.signal.deltaPct, 2)
  assert.deepEqual(up.state, { last: 102 })

  const down = run({ rule: 'variation', threshold: 2, text: '{"price": 97.5}', previous: base.state })
  assert.equal(down.signal.alert, true)
  assert.equal(down.signal.deltaPct, -2.5)
  assert.equal(down.signal.kind, 'variation')
  ok('variation: a move at or beyond ±threshold alerts, up or down, against the previous sample')

  // unrounded comparison: 0.996 % is NOT 1 %
  const almost = run({ rule: 'variation', threshold: 1, text: '{"price": 100.996}', previous: { last: 100 } })
  near(almost.signal.deltaPct, 0.996, 1e-9)
  assert.equal(almost.signal.alert, false, '0.996 % must not cross a 1 % threshold')
  assert.equal(almost.signal.kind, 'stable')
  const justOver = run({ rule: 'variation', threshold: 1, text: '{"price": 101.004}', previous: { last: 100 } })
  near(justOver.signal.deltaPct, 1.004, 1e-9)
  assert.equal(justOver.signal.alert, true)
  // floating-point near-equality: (7.07 - 7) / 7 * 100 is 0.9999999999999978 % but means +1 %
  const artifact = run({ rule: 'variation', threshold: 1, text: '{"price": 7.07}', previous: { last: 7 } })
  assert.equal(artifact.signal.alert, true, 'tiny tolerance treats floating-point equality with the threshold as reaching it')
  assert.equal(artifact.signal.kind, 'variation')
  ok('variation: compares unrounded percent with a tiny equality tolerance (0.996 % < 1 %, float-equal 1 % reaches 1 %)')

  const tiny = run({ rule: 'variation', threshold: 1, text: '{"price": 100.000001}', previous: { last: 100 } })
  assert.equal(tiny.signal.deltaPct > 0, true, 'a very small move keeps a positive deltaPct')
  near(tiny.signal.deltaPct, 1e-6, 1e-12)
  assert.equal(tiny.signal.alert, false)
  ok('variation: very small moves keep precision (no rounding to 0)')

  // the plain-number path works without a path, and numeric JSON leaves too
  near(run({ rule: 'variation', threshold: 2, text: '100', previous: { last: 101 } }).signal.deltaPct, -0.9900990099, 1e-9)
  near(run({ rule: 'variation', threshold: 2, path: 'price', text: '{"price":"100"}', previous: { last: 101 } }).signal.deltaPct, -0.9900990099, 1e-9)
  near(run({ rule: 'variation', threshold: 2, path: 'rates.USD', text: '{"rates":{"USD":1.0879}}', previous: { last: 1.0867 } }).signal.deltaPct, 0.1104254, 1e-6)
  ok('variation: plain number (no path) and numeric JSON leaves, unrounded percent')

  const noQuote = run({ rule: 'variation', threshold: 2, text: '{"price": 0}', previous: base.state })
  assert.equal(noQuote.ok, false)
  assert.equal(run({ rule: 'variation', threshold: 2, text: 'page moved', previous: base.state }).ok, false)
  ok('variation: a missing or non-positive quote is an error, not a signal')

  // a zero or garbage previous quote cannot divide: baseline again
  assert.deepEqual(run({ rule: 'variation', threshold: 2, text: '100', previous: { last: 0 } }).signal, { kind: 'baseline', value: 100, alert: false })
  assert.equal(run({ rule: 'variation', threshold: 2, text: '100', previous: { last: 'abc' } }).signal.kind, 'baseline')
  assert.equal(run({ rule: 'variation', threshold: 2, text: '100', previous: null }).signal.kind, 'baseline')
  ok('variation: an invalid previous quote restarts from a baseline (no division by zero)')

  for (const threshold of [undefined, null, 0, -1, NaN, Infinity, '2']) {
    bad({ rule: 'variation', threshold, text: '{"price": 100}', previous: null }, 'variation threshold ' + String(threshold))
  }
  bad({ rule: 'variation', threshold: 2, text: '{"price": 100}', previous: null, path: 42 }, 'non-string path')
  ok('variation: threshold must be a positive finite number')
}

// ── extreme ratios: an overflowing percent is an error, no NaN or Infinity anywhere ───────────
{
  const up = run({ rule: 'variation', threshold: 1, text: '{"price": 1e300}', previous: { last: 1e-300 } })
  assert.deepEqual(up, { ok: false, error: 'delta overflow' })
  // nothing is returned to persist: the caller keeps its previous state on error
  const upCheck = evaluateGoalSample({ rule: 'variation', threshold: 1, text: '{"price": 1e300}', previous: { last: 1e-300 } })
  assert.equal('state' in upCheck, false)
  assert.equal('signal' in upCheck, false)

  // a large but finite move is kept exactly unrounded
  const down = run({ rule: 'variation', threshold: 1, text: '{"price": 1e-300}', previous: { last: 1e300 } })
  assert.equal(down.ok, true)
  assert.equal(Number.isFinite(down.signal.deltaPct), true)
  near(down.signal.deltaPct, -100, 1e-9)
  assert.equal(down.signal.alert, true)
  assert.deepEqual(down.state, { last: 1e-300 })

  // trend: an overflowing delta is refused; normal extreme samples stay finite
  const t1 = run({ rule: 'trend', threshold: 1, text: '1e-300', previous: null })
  assert.equal(t1.ok, true)
  const t2 = run({ rule: 'trend', threshold: 1, text: '1e300', previous: t1.state })
  assert.deepEqual(t2, { ok: false, error: 'delta overflow' })
  const t3 = run({ rule: 'trend', threshold: 1, text: '1e300', previous: null })
  assert.equal(t3.ok, true)
  const t4 = run({ rule: 'trend', threshold: 1, text: '1e-300', previous: t3.state })
  assert.equal(t4.ok, true)
  assert.equal(Number.isFinite(t4.signal.deltaPct), true)
  assert.deepEqual(t4.state.window, [1e300, 1e-300])

  // a JSON state round trip keeps every value exactly
  assert.deepEqual(JSON.parse(JSON.stringify(down)), down)
  assert.deepEqual(JSON.parse(JSON.stringify(t4)), t4)
  ok('overflowing percent returns {ok:false, error:delta overflow} (no state, no clamp); finite extremes stay exact')
}

// ── rule 'trend' (short rolling window, delta vs its first value) ──────────────────────────────
{
  assert.equal(TREND_WINDOW, 5)
  let state = null
  const quote = (price) => ({ rule: 'trend', threshold: 1.5, path: 'price', text: JSON.stringify({ price }), previous: state })

  let r = run(quote(100))
  state = r.state
  assert.deepEqual(r.signal, { kind: 'baseline', value: 100, alert: false, count: 1 })
  assert.deepEqual(state.window, [100])

  r = run(quote(100.5))
  state = r.state
  assert.equal(r.signal.count, 2)
  assert.equal(r.signal.deltaPct, 0.5)
  assert.equal(r.signal.alert, false)
  assert.equal(r.signal.kind, 'stable')

  r = run(quote(101))
  state = r.state
  assert.equal(r.signal.count, 3)
  assert.equal(r.signal.deltaPct, 1)
  assert.equal(r.signal.alert, false)

  r = run(quote(102))
  state = r.state
  assert.equal(r.signal.count, 4)
  assert.equal(r.signal.deltaPct, 2, 'measured from the first value of the window (100)')
  assert.equal(r.signal.alert, true)
  assert.equal(r.signal.kind, 'trend')
  assert.equal(r.signal.value, 102)

  r = run(quote(103))
  state = r.state
  assert.equal(r.signal.count, 5)
  assert.equal(r.signal.deltaPct, 3)
  assert.equal(r.signal.alert, true)
  assert.equal(r.state.window.length, 5)
  ok('trend: baseline, then count grows to the window, deltaPct against the window start, alert at threshold')

  // the window slides: the 6th sample drops the oldest value, new start is 100.5
  r = run(quote(104))
  state = r.state
  assert.deepEqual(state.window, [100.5, 101, 102, 103, 104])
  assert.equal(r.signal.count, 5)
  near(r.signal.deltaPct, 3.4825870647, 1e-9, '104 vs 100.5')
  assert.equal(r.signal.alert, true)
  ok('trend: a full window slides (oldest dropped), still 5 values, unrounded deltaPct')

  // a small move below a positive threshold stays a direction report, not an alert
  r = run(quote(100))
  state = r.state
  assert.deepEqual(state.window, [101, 102, 103, 104, 100])
  near(r.signal.deltaPct, -0.9900990099, 1e-9, '100 vs 101')
  assert.equal(r.signal.alert, false, '0.99 % does not reach a 1.5 % threshold')
  assert.equal(r.signal.kind, 'stable')

  // a reversal: falling far enough from the window start alerts downward too
  r = run(quote(97))
  state = r.state
  assert.deepEqual(state.window, [102, 103, 104, 100, 97])
  near(r.signal.deltaPct, -4.9019607843, 1e-9, '97 vs 102')
  assert.equal(r.signal.alert, true)
  assert.equal(r.signal.kind, 'trend')
  r = run(quote(97))
  state = r.state
  assert.deepEqual(state.window, [103, 104, 100, 97, 97])
  near(r.signal.deltaPct, -5.8252427184, 1e-9, '97 vs 103')
  assert.equal(r.signal.alert, true)
  ok('trend: a falling window alerts with a negative deltaPct')

  // 0.996 % against a 1 % threshold does not alert; floating equality does
  const almost = run({ rule: 'trend', threshold: 1, text: '100.996', previous: { last: 100, window: [100] } })
  near(almost.signal.deltaPct, 0.996, 1e-9)
  assert.equal(almost.signal.alert, false)
  assert.equal(almost.signal.kind, 'stable')
  const crossing = run({ rule: 'trend', threshold: 1, text: '101', previous: { last: 100, window: [100] } })
  assert.equal(crossing.signal.alert, true)
  assert.equal(crossing.signal.kind, 'trend')
  ok('trend: unrounded comparison with equality tolerance')

  // a flat window is stable, not a trend
  let flat = null
  for (let i = 0; i < 6; i += 1) flat = run({ rule: 'trend', threshold: 1, text: '100', previous: flat && flat.state })
  assert.deepEqual(flat.signal, { kind: 'stable', value: 100, deltaPct: 0, alert: false, count: 5 })
  assert.equal(Object.is(flat.signal.deltaPct, -0), false)
  assert.equal(JSON.stringify(flat.state).length < 128, true)
  ok('trend: a flat window is stable, state stays tiny')

  // threshold 0, null or absent: NO threshold — direction is reported, never a threshold alert
  for (const threshold of [0, undefined, null]) {
    const moving = run({ rule: 'trend', threshold, text: '101', previous: { last: 100, window: [100] } })
    assert.equal(moving.signal.kind, 'trend', 'threshold ' + String(threshold) + ': direction reported')
    assert.equal(moving.signal.alert, false, 'threshold ' + String(threshold) + ': no threshold alert')
    assert.equal(moving.signal.deltaPct, 1)
    const falling = run({ rule: 'trend', threshold, text: '99', previous: { last: 100, window: [100] } })
    assert.equal(falling.signal.kind, 'trend')
    assert.equal(falling.signal.deltaPct, -1)
    assert.equal(falling.signal.alert, false)
    const still = run({ rule: 'trend', threshold, text: '100', previous: { last: 100, window: [100] } })
    assert.equal(still.signal.kind, 'stable')
    assert.equal(still.signal.alert, false)
    assert.equal(still.signal.deltaPct, 0)
  }
  ok('trend: threshold 0, null or absent = no threshold: kind reports direction, alert is always false')

  // a tiny move still reports a direction (precision kept, no rounding to zero)
  const tiny = run({ rule: 'trend', threshold: 0, text: '100.000001', previous: { last: 100, window: [100] } })
  assert.equal(tiny.signal.kind, 'trend')
  assert.equal(tiny.signal.deltaPct > 0, true)
  near(tiny.signal.deltaPct, 1e-6, 1e-12)
  assert.equal(tiny.signal.alert, false)
  ok('trend: a very small move still reports its direction with a positive deltaPct')

  // the window option is bounded (2..20) and ignores garbage in previous
  const big = run({ rule: 'trend', threshold: 1, window: 3, text: '110', previous: { window: [100, 104, 'x', 0, null, 106] } })
  assert.deepEqual(big.state.window, [104, 106, 110])
  near(big.signal.deltaPct, 5.7692307692, 1e-9, '110 vs 104')
  assert.equal(big.signal.count, 3)
  for (const window of [1, 21, 2.5, '5', NaN]) {
    bad({ rule: 'trend', threshold: 1, window, text: '100', previous: null }, 'trend window ' + String(window))
  }
  for (const threshold of [-1, NaN, Infinity, '2', '-0.5', {}, []]) {
    bad({ rule: 'trend', threshold, text: '100', previous: null }, 'trend threshold ' + JSON.stringify(threshold))
  }
  bad({ rule: 'trend', threshold: 1, text: 'nope', previous: null }, 'trend non-numeric sample')
  ok('trend: window option bounded, bad values and negative/non-finite thresholds refused')

  // a 20-sample run never grows the state beyond the cap
  let s = null
  for (let i = 0; i < 30; i += 1) {
    const rr = run({ rule: 'trend', threshold: 1, window: 20, text: String(100 + i), previous: s })
    s = rr.state
    assert.equal(s.window.length <= 20, true)
    assert.equal(rr.signal.count, Math.min(i + 1, 20))
  }
  ok('trend: count stays at the window size over a long run')
}

// ── errors and bad inputs ───────────────────────────────────────────────────────────────────────
bad({ rule: 'advice', text: '100', previous: null }, 'unknown rule')
bad({ rule: '', text: '100', previous: null }, 'empty rule')
bad({ rule: 'CHANGE', text: '100', previous: null }, 'rule case')
bad(null, 'null input')
bad(undefined, 'undefined input')
bad('change', 'string input')
bad([], 'array input')
{
  const weird = { rule: 'change', text: 'abc', previous: null, get threshold() { throw new Error('boom') } }
  let r
  assert.doesNotThrow(() => { r = evaluateGoalSample(weird) })
  assert.equal(r.ok, false)
}
{
  const evil = JSON.parse('{"price": 100, "__proto__": {"polluted": true}}')
  assert.equal(run({ rule: 'variation', threshold: 1, text: JSON.stringify(evil), previous: null }).ok, true)
  assert.equal(({}).polluted, undefined)
}
ok('unknown rule or non-object input is refused with a short error; nothing polluted')
assert.deepEqual(Object.keys(evaluateGoalSample({ rule: 'nope' })), ['ok', 'error'])
assert.equal(typeof evaluateGoalSample({ rule: 'nope' }).error, 'string')
ok('error answer is {ok:false, error:string} with no payload')

// ── two-goal pilot: a page watcher ('change') and a quote watcher ('variation'), end to end ───
{
  // Two goals of one workspace: "watch the tariff page" and "watch EUR/USD vs 2 %".
  // Each tick gives both the same raw samples; the caller routes each sample to its goal and
  // keeps each goal's state independently. No network, no model, no text stored.
  const goals = [
    { id: 'g-page', rule: 'change' },
    { id: 'g-fx', rule: 'variation', threshold: 2, path: 'rates.USD' },
  ]
  const states = new Map(goals.map((g) => [g.id, null]))
  const alerts = []
  const tick = (label, pageText, fxJson) => {
    for (const g of goals) {
      const text = g.id === 'g-page' ? pageText : fxJson
      const input = { rule: g.rule, threshold: g.threshold, path: g.path, text, previous: states.get(g.id) }
      const r = run(input)
      assert.equal(r.ok, true, label + ' / ' + g.id + ': ' + JSON.stringify(r))
      states.set(g.id, r.state)
      if (r.signal.alert) alerts.push({ tick: label, goal: g.id, kind: r.signal.kind })
    }
  }
  const page = (tariff) => 'Tarifs pro — consultation ' + tariff + ' € HT, valable ce mois'
  const fx = (usd) => JSON.stringify({ rates: { USD: usd }, base: 'EUR' })

  tick(1, page(49), fx(1.0800))
  const firstPageState = states.get('g-page')
  assert.deepEqual(alerts, [], 'first tick: both goals baseline, no alert')
  assert.equal(JSON.stringify([...states.values()]).includes('Tarifs pro'), false)
  assert.equal(JSON.stringify([...states.values()]).includes('USD'), false)

  tick(2, page(49), fx(1.0850)) // +0.46 % against 1.0800
  tick(3, page(49), fx(1.1016)) // +1.53 % against 1.0850
  assert.deepEqual(alerts, [], 'same page, quiet moves under threshold: no alert')

  tick(4, page(55), fx(1.1250)) // page changed; quote +2.12 % against 1.1016
  assert.deepEqual(alerts, [
    { tick: 4, goal: 'g-page', kind: 'change' },
    { tick: 4, goal: 'g-fx', kind: 'variation' },
  ], 'both rules fire on their own sample')

  tick(5, page(55), fx(1.0700)) // same page; quote -4.89 % against 1.1250
  assert.deepEqual(alerts.slice(2), [{ tick: 5, goal: 'g-fx', kind: 'variation' }], 'only the quote goal fires')
  assert.equal(alerts.length, 3)

  assert.deepEqual(states.get('g-fx'), { last: 1.07 })
  const pageState = states.get('g-page')
  assert.equal(typeof pageState.hash, 'string')
  assert.equal(pageState.hash.length, 64)
  assert.equal(Object.keys(pageState).join(','), 'hash')
  assert.equal(JSON.stringify(pageState).includes('Tarifs'), false)
  for (const s of states.values()) assert.equal(JSON.stringify(s).length <= 4096, true)
  ok('pilot: two goals keep separate states (64-char sha256 digest, last quote); alerts only when a rule fires')

  // replay the same sequence from scratch gives the same states and alerts (deterministic)
  const again = new Map(goals.map((g) => [g.id, null]))
  const runGoal = (g, text) => { const r = run({ rule: g.rule, threshold: g.threshold, path: g.path, text, previous: again.get(g.id) }); again.set(g.id, r.state); return r }
  assert.deepEqual(runGoal(goals[1], fx(1.08)).signal, { kind: 'baseline', value: 1.08, alert: false })
  const r2 = runGoal(goals[1], fx(1.085))
  assert.equal(r2.signal.kind, 'stable')
  assert.equal(r2.signal.alert, false)
  near(r2.signal.deltaPct, 0.462962963, 1e-9)
  const r3 = runGoal(goals[1], fx(1.1016))
  assert.equal(r3.signal.kind, 'stable')
  near(r3.signal.deltaPct, 1.5299539171, 1e-9)
  const r4 = runGoal(goals[1], fx(1.125))
  assert.equal(r4.signal.kind, 'variation')
  assert.equal(r4.signal.alert, true)
  near(r4.signal.deltaPct, 2.1241830065, 1e-9)
  const r5 = runGoal(goals[1], fx(1.07))
  assert.equal(r5.signal.kind, 'variation')
  assert.equal(r5.signal.alert, true)
  near(r5.signal.deltaPct, -4.8888888889, 1e-9)
  assert.deepEqual(runGoal(goals[0], page(49)).signal, { kind: 'baseline', alert: false })
  assert.deepEqual(runGoal(goals[0], page(49)).signal, { kind: 'stable', alert: false })
  assert.deepEqual(runGoal(goals[0], page(55)).signal, { kind: 'change', alert: true })
  assert.deepEqual(runGoal(goals[0], page(49)).signal, { kind: 'change', alert: true })
  assert.deepEqual(again.get('g-fx'), states.get('g-fx'), 'same quote state as the live pilot')
  assert.deepEqual(again.get('g-page'), firstPageState, 'page(49) again gives the same digest as the first tick')
  assert.equal(JSON.stringify([...again.values()]).includes('Tarifs'), false)
  ok('pilot: replay is deterministic; state never holds sampled text')
}

console.log('\n' + pass + ' verifications OK')
process.exit(0)
