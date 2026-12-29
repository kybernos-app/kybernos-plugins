import assert from 'node:assert/strict'
import { validBudget, budgetPreflight } from './automation-budget.mjs'
const unit = 'usd_micros'
const caps = { unit, run: 100, day: 300, end: 'ask' }
const used = { unit, run: 70, day: 270 }
const remaining = { globalPlan: { unit: 'plan_bps', value: 5, estimate: 5 }, agentMonthly: { unit, value: 30, estimate: 30 }, cloudMonthly: 'not_applicable' }
const check = patch => budgetPreflight({ caps, metered: true, used, estimate: { unit, value: 30 }, remaining, ...patch })
for (const run of [301, -1, 0.1, NaN, Infinity, '10', null]) assert.equal(validBudget({ ...caps, run }), false)
assert.equal(validBudget({ ...caps, unit: 'plan_bps', day: 10001 }), false)
assert.equal(check().action, 'allow')
assert.deepEqual(check({ used: { unit, run: 71, day: 271 } }), { action: 'ask', reason: 'limit', exceeded: ['run', 'day'] })
assert.equal(check({ caps: { ...caps, day: 299, end: 'stop' } }).action, 'stop')
assert.equal(check({ remaining: { ...remaining, globalPlan: { ...remaining.globalPlan, value: 4 } } }).action, 'stop')
for (const patch of [{ metered: false }, { used: null }, { remaining: {} }, { remaining: { ...remaining, agentMonthly: null } }, { estimate: { unit: 'plan_bps', value: 5 } }, { estimate: { unit, value: -1 } }, { estimate: { unit, value: 0 } }]) assert.equal(check(patch).action, 'stop')
console.log('Budget preflight checks passed')
