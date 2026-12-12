// node packages/kybernos-cloud/test-budget-seam.mjs
// The budget seam AI Routing asks before it routes a new chat (recette 2026-12-12, I.14): yes only when a window turns paid calls away,
// i.e. used up and NOT lifted by a top-up; null when the answer cannot be read. Never an amount.
import { BUDGET_SEAM, budgetRefuses } from './index.js'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + JSON.stringify(detail)))
  if (!ok) failed += 1
}
const W = (extra) => ({ kind: 'member', window_seconds: 604800, exhausted: false, lifted_by_topup: false, ...extra })

check('published under Symbol.for("kybernos.budget")', BUDGET_SEAM === Symbol.for('kybernos.budget'))
check('a window used up and not lifted: paid calls are refused', budgetRefuses({ windows: [W({}), W({ exhausted: true })] }) === true)
check('a window used up but lifted by a top-up: calls go on', budgetRefuses({ windows: [W({ exhausted: true, lifted_by_topup: true })] }) === false)
check('every window with room: no', budgetRefuses({ windows: [W({}), W({ kind: 'pool' })] }) === false)
check('no window at all: no', budgetRefuses({ windows: [] }) === false)
check('an answer that is not the budget: unknown', budgetRefuses(null) === null && budgetRefuses({}) === null && budgetRefuses({ windows: 'x' }) === null)
console.log(failed === 0 ? '\nOK' : '\n' + failed + ' failure(s)')
process.exit(failed === 0 ? 0 : 1)
