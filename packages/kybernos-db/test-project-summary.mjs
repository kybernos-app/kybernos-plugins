import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeProjects as summarize } from './core/project-summary.mjs'

const row = (id, values) => ({ id, values })
const project = row('p', { title: 'Paper', status: 'planned', health: 'at_risk', budget: 0.1, currency: 'EUR', progress: 0,
  customer: 'private', responsible: 'private', notes: 'private', end_date: '2028-02-14' })
const task = (id, due_date, status = 'todo', parent = 'p') => row(id, { project: parent, status, due_date, assignee: 'private', title: 'Print' })
const tasks = [task('a', '2028-02-29'), task('b', null), task('c', '2026-01-01', 'done'), task('d', '2025-01-01', 'todo', 'q')]
const input = { projects: [project], tasks, truncated: false, scope: 'project' }
const list = (values, truncated = false) => summarize({ projects: [project, row('q', values)], tasks: null, truncated, scope: 'list' })

test('Summary distinguishes declared progress, completed work and the earliest open deadline', () => {
  const before = structuredClone(input)
  assert.deepEqual(summarize(input), { scope: 'project', partial: false, title: 'Paper', status: 'planned', health: 'at_risk',
    progress: 0, end_date: '2028-02-14', budget: 0.1, currency: 'EUR', taskCount: 3, done: 1, undated: 1, nextDue: '2028-02-29' })
  assert.deepEqual(input, before)
  assert.deepEqual(summarize({ ...input, scope: 'task', taskId: 'a' }), { scope: 'task', partial: false, title: 'Print', status: 'todo', parentTitle: 'Paper', due_date: '2028-02-29' })
  for (const taskId of ['d', 'unknown']) assert.equal(summarize({ ...input, scope: 'task', taskId }), null)
  assert.equal(summarize({ ...input, tasks: [...tasks, tasks[0]] }), null)
})

test('Summary never infers hidden dates, unknown states or nonexistent deadlines', () => {
  for (const due of [undefined, '0000-01-01', '2027-02-29', 'tomorrow']) {
    const result = summarize({ ...input, tasks: [task('x', due), tasks[0]] })
    assert.ok(!('nextDue' in result || 'undated' in result))
  }
  assert.ok(!('done' in summarize({ ...input, tasks: [task('x', null, 'unknown')] })))
  assert.ok(!('taskCount' in summarize({ ...input, tasks: null })))
  assert.equal(summarize({ ...input, tasks: [] }).taskCount, 0)
  const partial = summarize({ ...input, truncated: true })
  assert.equal(partial.partial, true); assert.ok(!('nextDue' in partial))
  assert.deepEqual(summarize({ ...input, projects: [row('p', Object.create(project.values))], tasks: null }), { scope: 'project', partial: false })
})

test('Summary totals only complete single-unit amounts without rounding or a hidden denominator', () => {
  const valid = { budget: 0.2, currency: 'EUR', health: 'blocked' }
  assert.deepEqual(list(valid), { scope: 'list', partial: false, count: 2, risk: 1, blocked: 1, budget: 0.3, currency: 'EUR' })
  for (const patch of [{ currency: 'USD' }, { currency: null }, { budget: 0.1234 }, { budget: null }, { budget: Infinity }, { budget: 1e17 }]) {
    const result = list({ ...valid, ...patch })
    assert.ok(!('budget' in result || 'currency' in result))
  }
  assert.ok(!('budget' in list(valid, true)))
  assert.deepEqual(list({}), { scope: 'list', partial: false, count: 2 })
})
