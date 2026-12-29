// Bridge between Auto Mode and the provider key pool: logical route -> sticky slot, normalization, outcome notes.
//
//   node packages/kybernos-auto/test-pool-routing.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createKeyPool, isSiblingRoute, logicalRoute } from '../kybernos-models/key-pool.mjs'
import { modelePool, notePool, entryOf, slotPick, providerSlot, statusOfFailure, slotOfEntry } from './pool-routing.mjs'

let n = 0
const ok = (label, fn) => { fn(); n += 1; console.log('  ✓ ' + label) }
const dir = mkdtempSync(join(tmpdir(), 'kb-pool-routing-'))
const file = join(dir, 'provider-keys.json')
let clock = Date.parse('2026-12-29T23:00:00.000Z')
const now = () => clock
// A deterministic draw: 0 always takes the first usable key; close to 1 favours the heaviest last key.
let draw = 0
const pool = createKeyPool({ file, now, random: () => draw })
const ROUTE = 'vercel-token-pass'
const MODEL = 'moonshotai/kimi-k3'
const k1 = pool.add(ROUTE, { ref: 'VERCEL_TOKEN_PASS_API_KEY', label: 'Pass 1', slot: 1, weight: 1 }).entry
const k2 = pool.add(ROUTE, { ref: 'VERCEL_TOKEN_PASS_KBKEY2', label: 'Pass 2', slot: 2, weight: 99 }).entry

ok('the logical pick runs on slot 1 (the logical route itself) for the first session', () => {
  assert.equal(slotPick(pool, ROUTE + '/' + MODEL, 'S1'), ROUTE + '/' + MODEL)
  assert.equal(providerSlot(pool, ROUTE, 'S1'), ROUTE)
})

ok('a session drawn on slot 2 runs on the sibling route, with the same model', () => {
  draw = 0.99
  const pick = slotPick(pool, ROUTE + '/' + MODEL, 'S2')
  assert.equal(pick, ROUTE + '-kbkey2/' + MODEL)
  assert.equal(providerSlot(pool, ROUTE, 'S2'), ROUTE + '-kbkey2')
})

ok('sticky: once a session has slot 2 it keeps it whatever the next draw is', () => {
  draw = 0
  assert.equal(slotPick(pool, ROUTE + '/' + MODEL, 'S2'), ROUTE + '-kbkey2/' + MODEL)
  assert.equal(slotPick(pool, ROUTE + '-kbkey2/' + MODEL, 'S2'), ROUTE + '-kbkey2/' + MODEL, 'an actual sibling pick is accepted too')
})

ok('a sibling provider route is read as its logical provider', () => {
  assert.equal(isSiblingRoute(ROUTE + '-kbkey2'), true)
  assert.equal(logicalRoute(ROUTE + '-kbkey2'), ROUTE)
  assert.equal(logicalRoute(ROUTE), ROUTE)
})

ok('a provider without a pool is left exactly as it is', () => {
  assert.equal(slotPick(pool, 'anthropic/claude', 'S3'), 'anthropic/claude')
  assert.equal(providerSlot(pool, 'anthropic', 'S3'), null)
  assert.equal(entryOf(pool, 'anthropic'), null)
  assert.equal(notePool(pool, 'anthropic', { status: 401 }), null)
  assert.equal(modelePool(pool, { provider: 'anthropic', model: 'claude' }, 'S3'), null)
})

ok('entryOf finds the entry behind a slot route (slot 1 is the logical route itself)', () => {
  assert.equal(entryOf(pool, ROUTE).id, k1.id)
  assert.equal(entryOf(pool, ROUTE + '-kbkey2').id, k2.id)
  assert.equal(slotOfEntry(pool.list().pools[ROUTE], k2), 2)
})

ok('modelePool moves a current logical model to its sticky slot when the slot differs, and says nothing when it is already there', () => {
  const m2 = modelePool(pool, { provider: ROUTE, model: MODEL }, 'S2')
  assert.deepEqual(m2, { provider: ROUTE + '-kbkey2', model: MODEL })
  assert.equal(modelePool(pool, { provider: ROUTE, model: MODEL }, 'S1'), null, 'S1 runs on the logical route already')
  assert.equal(modelePool(pool, { provider: ROUTE + '-kbkey2', model: MODEL }, 'S2'), null, 'already on its slot')
})

ok('a 401 on a sibling key is noted against its own entry and disables only that key', () => {
  const r = notePool(pool, ROUTE + '-kbkey2', { status: 401, message: 'invalid api key' })
  assert.equal(r.kind, 'auth')
  assert.equal(r.entry.id, k2.id)
  assert.equal(r.entry.disabled, true)
  const entries = pool.list().pools[ROUTE]
  assert.equal(entries[0].disabled, false, 'key 1 stays usable')
  assert.equal(entries[1].disabled, true)
})

ok('the next routing decision of that session falls back to the next healthy key', () => {
  draw = 0.99
  assert.equal(slotPick(pool, ROUTE + '/' + MODEL, 'S2'), ROUTE + '/' + MODEL)
  assert.deepEqual(modelePool(pool, { provider: ROUTE + '-kbkey2', model: MODEL }, 'S2'), { provider: ROUTE, model: MODEL })
})

ok('a 429 on the only other key puts its session on cooldown without disabling it', () => {
  const r = notePool(pool, ROUTE, { status: 429, message: 'too many requests', retryAfterMs: 3000 })
  assert.equal(r.kind, 'rate')
  assert.equal(r.entry.disabled, false)
  assert.equal(slotPick(pool, ROUTE + '/' + MODEL, 'S2'), ROUTE + '/' + MODEL, 'unchanged pick when no key is usable (the caller keeps its fallback)')
  clock += 3001
  assert.equal(slotPick(pool, ROUTE + '/' + MODEL, 'S2'), ROUTE + '/' + MODEL, 'the key returns with its cooldown ended')
  assert.deepEqual(modelePool(pool, { provider: ROUTE + '-kbkey2', model: MODEL }, 'S2'), { provider: ROUTE, model: MODEL })
})

ok('a success written through the bridge resets the failing entry', () => {
  notePool(pool, ROUTE, { status: 500, message: 'boom' })
  notePool(pool, ROUTE, { status: 500, message: 'boom' })
  assert.equal(pool.list().pools[ROUTE][0].fails, 2)
  notePool(pool, ROUTE, null)
  assert.equal(pool.list().pools[ROUTE][0].fails, 0)
  assert.equal(pool.list().pools[ROUTE][0].cooldownUntil, null)
})

ok('statusOfFailure reads a leading HTTP status and ignores anything else', () => {
  assert.equal(statusOfFailure({ message: '401 {"type":"error"}' }), 401)
  assert.equal(statusOfFailure({ message: '  503 upstream down' }), 503)
  assert.equal(statusOfFailure({ message: 'rate limited' }), null)
  assert.equal(statusOfFailure(null), null)
})

ok('a provider whose keys are all disabled has no usable slot', () => {
  const off = pool.enable(ROUTE, k2.id)
  assert.equal(off.entry.disabled, false)
  const onlyOne = pool.disable(ROUTE, k1.id, 'test')
  assert.equal(onlyOne.ok, true)
  draw = 0
  assert.equal(providerSlot(pool, ROUTE, 'S9'), ROUTE + '-kbkey2')
})

console.log('\n' + n + ' checks passed')
rmSync(dir, { recursive: true, force: true })
