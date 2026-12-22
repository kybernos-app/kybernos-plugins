// A widget counts or adds up: a figure named as a rate is refused, and Kaby is told what can work it out (R22-44).
//   node packages/kybernos-adaptive-ui/test-rate-figure.mjs
import assert from 'node:assert/strict'
import { recipeOf } from './widgets.mjs'

const shape = [{ id: 'db1', name: 'Sales', objects: [{ key: 'quote', name: 'Quotes', fields: [{ key: 'stage', name: 'Stage', type: 'choice', options: [{ key: 'won', name: 'Won' }] }, { key: 'amount', name: 'Amount', type: 'money' }] }] }]
const make = (label, more = {}) => recipeOf({ title: 'Quotes', numbers: [{ label, table: 'quote', ...more }] }, shape)
for (const label of ['Taux de réussite (%)', 'Taux de réussite', 'Success rate', 'Percentage won', 'نسبة النجاح', '成功率']) {
  const r = make(label)
  assert.equal(r.ok, false, label)
  assert.match(r.errors.join(' '), /kybernos_dashboard.*share/, label)
}
for (const label of ['Devis gagnés', 'Quotes won', 'Corporate quotes', 'Contrats', 'العروض', '已赢报价']) assert.equal(make(label).ok, true, label + ': ' + JSON.stringify(make(label).errors))
assert.equal(make('Taux horaire', { sum: 'amount' }).ok, true, 'a field added up under its own name')
console.log('✓ a count is never shown as a rate')
