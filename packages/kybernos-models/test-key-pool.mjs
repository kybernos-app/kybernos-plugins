// Provider key pool: slots, selection, breaker, soft disable.
//
//   node packages/kybernos-models/test-key-pool.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  POOL_VERSION, FAIL_THRESHOLD, RATE_COOLDOWN_MS, TRANSIENT_COOLDOWN_MS,
  slotRoute, isSiblingRoute, logicalRoute, keyRefFor, classifyFailure, cooldownMs, weightedIndex,
  readPool, createKeyPool,
} from './key-pool.mjs'

let n = 0
const ok = (label, fn) => { fn(); n += 1; console.log('  ✓ ' + label) }
const dir = mkdtempSync(join(tmpdir(), 'kb-key-pool-'))
const file = join(dir, 'provider-keys.json')
let clock = Date.parse('2026-12-29T22:00:00.000Z')
const now = () => clock
const newPool = (random = () => 0) => createKeyPool({ file, now, random })

// ── slots and references ─────────────────────────────────────────────────────────────────────
ok('slot 1 is the logical provider; extra slots are hidden sibling routes', () => {
  assert.equal(slotRoute('vercel-token-pass', 1), 'vercel-token-pass')
  assert.equal(slotRoute('vercel-token-pass', 2), 'vercel-token-pass-kbkey2')
  assert.equal(slotRoute('vercel-token-pass', 3), 'vercel-token-pass-kbkey3')
  assert.equal(isSiblingRoute('vercel-token-pass-kbkey2'), true)
  assert.equal(isSiblingRoute('vercel-token-pass'), false)
  assert.equal(isSiblingRoute('acme-kbkey1'), false)
  assert.equal(logicalRoute('vercel-token-pass-kbkey3'), 'vercel-token-pass')
  assert.equal(logicalRoute('vercel-token-pass'), 'vercel-token-pass')
})

ok('vault references derive from the route and stay distinct per slot', () => {
  assert.equal(keyRefFor('vercel-token-pass', 1), 'VERCEL_TOKEN_PASS_API_KEY')
  assert.equal(keyRefFor('vercel-token-pass', 2), 'VERCEL_TOKEN_PASS_KBKEY2')
  assert.notEqual(keyRefFor('vercel-gateway', 2), keyRefFor('vercel-token-pass', 2))
})

// ── failure classification ───────────────────────────────────────────────────────────────────
ok('failures are classified by what they say about the key', () => {
  assert.equal(classifyFailure({ status: 401 }), 'auth')
  assert.equal(classifyFailure({ status: 403, message: 'invalid api key' }), 'auth')
  assert.equal(classifyFailure({ status: 403, message: 'The model is not included in this workspace\'s plan' }), null)
  assert.equal(classifyFailure({ code: 'FORBIDDEN' }), 'auth')
  assert.equal(classifyFailure({ status: 429 }), 'rate')
  assert.equal(classifyFailure({ code: 'RATE_LIMIT' }), 'rate')
  assert.equal(classifyFailure({ code: 'PROVIDER_QUOTA' }), 'rate')
  assert.equal(classifyFailure({ status: 503 }), 'transient')
  assert.equal(classifyFailure({ code: 'TIMEOUT' }), 'transient')
  assert.equal(classifyFailure({ status: 400, message: 'invalid model' }), null)
  assert.equal(classifyFailure({ code: 'INVALID_MODEL' }), null)
  assert.equal(classifyFailure(null), null)
})

ok('cooldowns: Retry-After wins for rate limits, 3 consecutive failures open a doubled pause', () => {
  assert.equal(cooldownMs('rate', {}, 0), RATE_COOLDOWN_MS)
  assert.equal(cooldownMs('rate', { retryAfterMs: 1234 }, 0), 1234)
  assert.equal(cooldownMs('rate', { retryAfterMs: 99_000_000 }, 0), 15 * 60_000)
  assert.equal(cooldownMs('transient', {}, FAIL_THRESHOLD - 1), 0)
  assert.equal(cooldownMs('transient', {}, FAIL_THRESHOLD), TRANSIENT_COOLDOWN_MS)
  assert.equal(cooldownMs('transient', {}, FAIL_THRESHOLD + 1), TRANSIENT_COOLDOWN_MS * 2)
  assert.ok(cooldownMs('transient', {}, 30) <= 15 * 60_000)
})

ok('weighted choice respects the weights and is driven by the random source', () => {
  assert.equal(weightedIndex([1, 1, 2], () => 0), 0)
  assert.equal(weightedIndex([1, 1, 2], () => 0.24), 0)
  assert.equal(weightedIndex([1, 1, 2], () => 0.26), 1)
  assert.equal(weightedIndex([1, 1, 2], () => 0.55), 2)
  assert.equal(weightedIndex([1, 1, 2], () => 0.999), 2)
  assert.equal(weightedIndex([0, 0], () => 0.5), -1)
})

// ── adding keys, never storing secrets ───────────────────────────────────────────────────────
const pool = newPool()
let a, c
ok('a first key is added to the provider with its vault reference only', () => {
  a = pool.add('vercel-token-pass', { ref: 'VERCEL_TOKEN_PASS_API_KEY', label: 'Pass 1' })
  assert.equal(a.ok, true)
  assert.equal(a.entry.weight, 1)
  assert.equal(a.entry.disabled, false)
  assert.equal(a.entry.fails, 0)
  const raw = readFileSync(file, 'utf8')
  assert.equal(raw.includes('sk-'), false, 'no secret is ever written to the pool store')
  assert.equal(JSON.parse(raw).version, POOL_VERSION)
})

ok('more keys per provider: three for Token Pass, each on its own reference', () => {
  const b = pool.add('vercel-token-pass', { ref: 'VERCEL_TOKEN_PASS_KBKEY2', label: 'Pass 2' })
  const c = pool.add('vercel-token-pass', { ref: 'VERCEL_TOKEN_PASS_KBKEY3', label: 'Pass 3', weight: 3 })
  assert.equal(b.ok && c.ok, true)
  assert.equal(pool.list().pools['vercel-token-pass'].length, 3)
  assert.equal(c.entry.weight, 3)
})

ok('a reference cannot be pooled twice; bad routes and sibling routes are refused', () => {
  assert.equal(pool.add('vercel-gateway', { ref: 'VERCEL_TOKEN_PASS_API_KEY' }).error, 'duplicate-ref')
  assert.equal(pool.add('vercel-gateway', { ref: '' }).error, 'bad-ref')
  assert.equal(pool.add('vercel-token-pass-kbkey2', { ref: 'X_KEY' }).error, 'bad-route')
  assert.equal(pool.add('vercel-gateway', { ref: 'VERCEL_GATEWAY_API_KEY' }).ok, true)
})

// ── sticky selection and weights ────────────────────────────────────────────────────────────
ok('a session keeps its key while it is usable: the prompt cache stays on the same account', () => {
  const p = createKeyPool({ file, now, random: () => 0.0 })
  const first = p.choose('vercel-token-pass', 'session-A')
  assert.equal(first.id, a.entry.id)
  const second = createKeyPool({ file, now, random: () => 0.99 }).choose('vercel-token-pass', 'session-A')
  assert.equal(second.id, first.id, 'even with a different draw, the sticky key is served')
})

ok('a new session draws by weight: weight 3 gets picked most of the time, and every key can be drawn', () => {
  const picks = {}
  for (let i = 0; i < 40; i += 1) {
    const r = (i + 0.5) / 40 // sweeps [0,1)
    const chosen = createKeyPool({ file, now, random: () => r }).choose('vercel-token-pass', 'sess-' + i)
    picks[chosen.label] = (picks[chosen.label] || 0) + 1
  }
  assert.ok(picks['Pass 3'] > picks['Pass 1'], JSON.stringify(picks))
  assert.equal(Object.keys(picks).length, 3)
})

ok('an empty session id never becomes sticky and still gets a weighted pick', () => {
  const before = JSON.stringify(readPool(file).sticky)
  const p = createKeyPool({ file, now, random: () => 0.5 })
  assert.ok(p.choose('vercel-token-pass', '') !== null)
  assert.equal(JSON.stringify(readPool(file).sticky), before)
})

ok('unknown provider has no key', () => assert.equal(pool.choose('nope', 'x'), null))

// ── auth failure: soft disable, no deletion, re-enable ──────────────────────────────────────
ok('401 disables the key at once with its reason; the entry and its vault reference stay', () => {
  const before = pool.list().pools['vercel-token-pass'].length
  const r = pool.note('vercel-token-pass', a.entry.id, { status: 401, message: 'invalid api key' })
  assert.equal(r.kind, 'auth')
  assert.equal(r.entry.disabled, true)
  assert.match(r.entry.disabledReason, /key refused/)
  assert.equal(pool.list().pools['vercel-token-pass'].length, before)
  assert.equal(pool.list().pools['vercel-token-pass'].find((e) => e.id === a.entry.id).ref, 'VERCEL_TOKEN_PASS_API_KEY')
  assert.notEqual(pool.choose('vercel-token-pass', 'session-A').id, a.entry.id, 'session A is moved off the disabled key')
})

ok('the disabled key is never chosen, by weight or by stickiness', () => {
  for (let i = 0; i < 60; i += 1) assert.notEqual(pool.choose('vercel-token-pass', 'fresh-' + i).id, a.entry.id)
})

ok('re-enabling brings the key back with a fresh counter', () => {
  const r = pool.enable('vercel-token-pass', a.entry.id)
  assert.equal(r.ok, true)
  assert.equal(r.entry.disabled, false)
  assert.equal(r.entry.disabledReason, null)
  assert.equal(r.entry.fails, 0)
})

ok('403 about the account (disabled, revoked) also disables; 403 about the plan does not', () => {
  const b = pool.list().pools['vercel-token-pass'][1]
  const plan = pool.note('vercel-token-pass', b.id, { status: 403, message: 'model not included in this workspace plan' })
  assert.equal(plan.kind, null)
  assert.equal(plan.ignored, true)
  assert.equal(pool.list().pools['vercel-token-pass'][1].disabled, false)
  const r = pool.note('vercel-token-pass', b.id, { status: 403, message: 'api key revoked' })
  assert.equal(r.kind, 'auth')
  assert.equal(r.entry.disabled, true)
  pool.enable('vercel-token-pass', b.id)
})

// ── rate limit: cooldown, automatic return ───────────────────────────────────────────────────
ok('429 opens a cooldown until the asked Retry-After, without disabling the key', () => {
  c = pool.list().pools['vercel-token-pass'].find((e) => e.label === 'Pass 3')
  const r = pool.note('vercel-token-pass', c.id, { status: 429, message: 'too many requests', retryAfterMs: 5000 })
  assert.equal(r.kind, 'rate')
  assert.equal(r.entry.disabled, false)
  assert.equal(r.entry.cooldownUntil, new Date(clock + 5000).toISOString())
  assert.equal(pool.available('vercel-token-pass').some((e) => e.id === c.id), false)
})

ok('the key comes back on its own once the cooldown is over', () => {
  clock += 5001
  assert.equal(pool.available('vercel-token-pass').some((e) => e.id === c.id), true)
  const picks = new Set()
  for (let i = 0; i < 60; i += 1) picks.add(createKeyPool({ file, now, random: () => (i + 0.5) / 60 }).choose('vercel-token-pass', 'after-' + i).id)
  assert.equal(picks.has(c.id), true)
})

// ── transient failures: 3 consecutive, success resets, half-open trial ──────────────────────
ok('two 5xx do not pause the key; the third opens a short cooldown', () => {
  const d = pool.add('groq', { ref: 'GROQ_KEY_1' }).entry
  const e = pool.add('groq', { ref: 'GROQ_KEY_2' }).entry
  assert.equal(pool.note('groq', d.id, { status: 502 }).entry.fails, 1)
  assert.equal(pool.available('groq').some((x) => x.id === d.id), true)
  assert.equal(pool.note('groq', d.id, { status: 503 }).entry.fails, 2)
  assert.equal(pool.available('groq').some((x) => x.id === d.id), true)
  const third = pool.note('groq', d.id, { code: 'TIMEOUT' })
  assert.equal(third.entry.fails, 3)
  assert.equal(third.entry.disabled, false)
  assert.ok(third.entry.cooldownUntil !== null)
  assert.equal(pool.available('groq').some((x) => x.id === d.id), false)
  assert.equal(pool.choose('groq', 'g1').id, e.id, 'another healthy key takes over')
})

ok('after the cooldown the paused key is tried again (half-open), and a success resets its counter', () => {
  clock += TRANSIENT_COOLDOWN_MS + 1
  assert.equal(pool.available('groq').some((x) => x.id !== undefined), true)
  const back = pool.available('groq').find((x) => x.fails >= 3)
  assert.ok(back !== undefined, 'the cooled-down key is eligible again')
  const reset = pool.note('groq', back.id, { ok: true })
  assert.equal(reset.kind, 'ok')
  assert.equal(reset.entry.fails, 0)
  assert.equal(reset.entry.cooldownUntil, null)
  assert.ok(reset.entry.lastOkAt !== null)
})

ok('a second failure during the half-open trial reopens a longer cooldown', () => {
  const d = pool.available('groq').find((x) => x.ref === 'GROQ_KEY_1')
  const nextClock = clock
  const before = pool.note('groq', d.id, { status: 500 }).entry
  assert.equal(before.fails, 1)
  assert.equal(before.cooldownUntil, null)
  // back to 3 consecutive failures quickly, then one more after the pause
  pool.note('groq', d.id, { status: 500 })
  const third = pool.note('groq', d.id, { status: 500 }).entry
  const wait1 = Date.parse(third.cooldownUntil) - nextClock
  clock = Date.parse(third.cooldownUntil) + 1
  const fourth = pool.note('groq', d.id, { status: 500 }).entry
  const wait2 = Date.parse(fourth.cooldownUntil) - clock
  assert.ok(wait2 > wait1, wait1 + ' → ' + wait2)
})

// ── what says nothing about the key changes nothing; soft disable by hand ───────────────────
ok('an invalid model or a cancelled call leaves the key untouched', () => {
  const p = pool.list().pools['groq'][0]
  const before = JSON.stringify(p)
  assert.equal(pool.note('groq', p.id, { status: 400, message: 'invalid model' }).ignored, true)
  assert.equal(pool.note('groq', p.id, { code: 'CANCELLED' }).ignored, true)
  assert.equal(JSON.stringify(pool.list().pools['groq'][0]), before)
})

ok('disabling by hand keeps the key, records a reason, and enabling restores a clean state', () => {
  const p = pool.list().pools['groq'][0]
  const off = pool.disable('groq', p.id, 'maintenance')
  assert.equal(off.entry.disabled, true)
  assert.equal(off.entry.disabledReason, 'maintenance')
  assert.equal(pool.list().pools['groq'].length, 2)
  const on = pool.enable('groq', p.id)
  assert.equal(on.entry.disabled, false)
  assert.equal(on.entry.cooldownUntil, null)
  assert.equal(on.entry.fails, 0)
})

ok('weights can be changed, with a positive integer only', () => {
  const p = pool.list().pools['groq'][0]
  assert.equal(pool.setWeight('groq', p.id, 5).entry.weight, 5)
  assert.equal(pool.setWeight('groq', p.id, 0).error, 'bad-weight')
  assert.equal(pool.setWeight('groq', 'nope', 2).error, 'unknown-key')
})

ok('the journal keeps the state transitions and never a key', () => {
  const events = pool.journal(200).map((j) => j.event)
  for (const e of ['added', 'disabled', 'enabled', 'cooldown']) assert.ok(events.includes(e), e + ' in ' + events.join(','))
  assert.equal(JSON.stringify(pool.journal(200)).includes('sk-'), false)
})

// ── persistence robustness ───────────────────────────────────────────────────────────────────
ok('a malformed or foreign store reads as empty instead of throwing', () => {
  const bad = join(dir, 'bad.json')
  writeFileSync(bad, '{not json')
  assert.deepEqual(readPool(bad).pools, {})
  writeFileSync(bad, JSON.stringify({ version: 99, pools: { x: [{ id: 'a', ref: 'A' }] } }))
  assert.deepEqual(readPool(bad).pools, {})
  writeFileSync(bad, JSON.stringify({ version: POOL_VERSION, pools: { 'x-kbkey2': [{ id: 'a', ref: 'A' }], x: [{ id: 'a', ref: 'BAD REF' }, { id: 'b', ref: 'B_KEY', weight: -3 }] }, sticky: { x: { s: 'a' } } }))
  const s = readPool(bad)
  assert.deepEqual(Object.keys(s.pools), ['x'])
  assert.equal(s.pools.x.length, 1)
  assert.equal(s.pools.x[0].weight, 1)
  assert.deepEqual(s.sticky, {})
})

ok('each provider has its own pool; a key of one is not a key of the other', () => {
  const gw = pool.list().pools['vercel-gateway']
  assert.equal(gw.length, 1)
  assert.equal(pool.list().pools['vercel-token-pass'].length, 3)
  const unknown = pool.note('groq', 'missing', { status: 401 })
  assert.equal(unknown.error, 'unknown-key')
})

console.log('\n' + n + ' checks passed')
rmSync(dir, { recursive: true, force: true })
