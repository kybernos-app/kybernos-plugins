// Business rule of the shipped ALM module: a bug always has a linked scenario.
//
// The link between a bug and a scenario goes through the bug's test cases (bug.cases -> test_case.scenario -> test_scenario).
// After every create or update of a bug, the store asks `ensureBugScenario` when the shipped `alm` module is active:
//   - a live scenario is already reachable through one of the bug's live cases: nothing changes;
//   - the bug has a live case but no live scenario: a scenario is created from the bug and that case is attached to it;
//   - otherwise a scenario and a reproduction case are created, and the case is added to bug.cases.
// The rule is idempotent and runs inside the caller's transaction; a refusal takes the whole bug write back.

import { isUlid } from '../core/index.mjs'

export const ALM_MODULE = 'alm'
const list = (v) => (Array.isArray(v) ? v : [])
const live = (r) => r !== null && r !== undefined && r.deleted === null
const find = (db, object, id) => (isUlid(id) ? db.get(object, id) : null)

/** Whether the store should apply the ALM bug rule: the shipped `alm` module is installed and active, with its `bug` table. */
export function activeAlmBugRule (modules) {
  return list(modules).some((m) => m !== null && typeof m === 'object' && m.id === ALM_MODULE && m.state === 'active' && m.source === 'shipped' && list(m.objects).includes('bug'))
}

/**
 * Ensures a live bug has a live linked scenario. `db` needs `get`, `list`, `create` and `update` (the store handle or a small adapter).
 * Answers `{ ok: true, action: 'unchanged' | 'linked_case' | 'created', bug, scenario, testCase, bugChanged }`, or the refusal `{ ok: false, code, message }`.
 */
export function ensureBugScenario (db, bugId, by, sign) {
  const bug = find(db, 'bug', bugId)
  if (!live(bug)) return { ok: false, code: 'missing', message: 'no such bug' }
  const cases = list(bug.values.cases)
  let linked = null
  let orphan = null
  for (const caseId of cases) {
    const testCase = find(db, 'test_case', caseId)
    if (!live(testCase)) continue
    const scenario = find(db, 'test_scenario', testCase.values.scenario)
    if (live(scenario)) {
      linked = { scenario, testCase }
      break
    }
    if (orphan === null) orphan = testCase
  }
  if (linked !== null) {
    return { ok: true, action: 'unchanged', bug, scenario: linked.scenario, testCase: linked.testCase, bugChanged: false }
  }

  const title = String(bug.values.title ?? '').trim() || 'Bug'
  const project = bug.values.project
  const scenario = db.create('test_scenario', { title, ...(isUlid(project) ? { project } : {}) }, by, sign)
  if (!scenario.ok) return scenario

  let testCase
  let action
  if (orphan !== null) {
    // The bug already owns a case without a scenario: attach that case instead of inventing another one.
    const attached = db.update('test_case', orphan.id, { scenario: scenario.record.id }, by, sign)
    if (!attached.ok) return attached
    testCase = attached.record
    action = 'linked_case'
  } else {
    const made = db.create('test_case', { title, scenario: scenario.record.id, state: 'to_define', source: 'bug' }, by, sign)
    if (!made.ok) return made
    testCase = made.record
    const added = db.update('bug', bug.id, { cases: [...new Set([...cases, testCase.id])] }, by, sign)
    if (!added.ok) return added
    action = 'created'
  }
  return { ok: true, action, bug: db.get('bug', bug.id), scenario: scenario.record, testCase, bugChanged: action === 'created' }
}
