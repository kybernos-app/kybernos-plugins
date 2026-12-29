import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validMoneyLimits } from './automation-settings.mjs'
const text = readFileSync(new URL('./client.js', import.meta.url), 'utf8')
const block = text.split('// KB-AUTO-MONEY-BEGIN')[1].split('// KB-AUTO-MONEY-END')[0]
const { kbUsdMicros, kbUsdText, kbMoneyRoutes, kbMoneyDraft } = await import('data:text/javascript,' + encodeURIComponent(block + '\nexport { kbUsdMicros, kbUsdText, kbMoneyRoutes, kbMoneyDraft }'))
for (const n of [1, 2, 91, 123456, 1000000, 10000001, Number.MAX_SAFE_INTEGER]) {
  const formatted = kbUsdText(n)
  assert.equal(kbUsdMicros(formatted), n)
  assert.equal(kbUsdMicros(formatted.replace('.', ',')), n)
}
for (const invalid of ['', '0', '-1', '+2', '.1', 'NaN', '1e6', '1 200', '1.0000001', '9,2.1', '9007199254.740992', '1,']) assert.equal(kbUsdMicros(invalid), null)
const draft = { provider: 'fixture', model: 'exact/model', rate: '1,234567', run: '0,75', day: '1' }
assert.deepEqual(kbMoneyDraft(draft), { provider: 'fixture', model: 'exact/model', rate: 1234567, run: 750000, day: 1000000 })
assert.ok(validMoneyLimits(kbMoneyDraft(draft)))
for (const change of [{ run: '2' }, { model: ' ' }, { provider: 'bad route' }, { day: '0.00000001' }, { rate: '0' }]) assert.equal(kbMoneyDraft({ ...draft, ...change }), null)
console.log('Money form: decimal round trips, integer overflow and invalid routes passed')

const configured = { on: true, route: 'exact-provider', m: 'vendor/model', p: 'alias', t: 'display' }
assert.deepEqual(kbMoneyRoutes({ mods: [configured, configured, { ...configured, on: false, m: 'other' }, { ...configured, made: true, m: 'image' }] }), [{ provider: 'exact-provider', model: 'vendor/model' }])
