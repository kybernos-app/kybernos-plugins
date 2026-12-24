// Local facts only. Input is the authorized projection, further narrowed to the open view.
import { dayNumber } from './dates.mjs'

const text = s => typeof s === 'string' && s.trim() !== ''
const date = s => dayNumber(s) !== null && !s.startsWith('0000-')
const own = (values, key) => Object.hasOwn(values, key) ? values[key] : undefined
const health = ['on_track', 'at_risk', 'blocked']
const projectStates = ['planned', 'in_progress', 'done', 'cancelled']
const taskStates = ['todo', 'in_progress', 'done']
const rows = items => Array.isArray(items) && items.every(r => text(r?.id) && r.values && typeof r.values === 'object' && !Array.isArray(r.values)) &&
  new Set(items.map(r => r.id)).size === items.length

// Add decimal amounts without floating point drift. Omit totals outside this precision contract.
function units (amount) {
  if (!Number.isFinite(amount)) return null
  const parts = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(String(amount))
  return parts ? BigInt(parts[1] + parts[2] + (parts[3] ?? '').padEnd(3, '0')) : null
}

function money (projects) {
  if (!projects.length) return {}
  const currency = own(projects[0].values, 'currency')
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return {}
  let total = 0n
  for (const { values } of projects) {
    const n = units(own(values, 'budget'))
    if (n === null || own(values, 'currency') !== currency) return {}
    total += n
  }
  const budget = Number(total) / 1000
  return Number.isSafeInteger(Number(total)) && units(budget) === total ? { budget, currency } : {}
}

function taskFacts (linked, partial) {
  if (linked === null) return {}
  const facts = { taskCount: linked.length }
  if (!linked.length || !linked.every(r => taskStates.includes(own(r.values, 'status')))) return facts
  const open = linked.filter(r => r.values.status !== 'done')
  facts.done = linked.length - open.length
  if (partial || !open.length) return facts
  const dates = open.map(r => own(r.values, 'due_date'))
  if (!dates.every(d => d === null || date(d))) return facts
  facts.undated = dates.filter(d => d === null).length
  const first = dates.filter(date).sort()[0]
  if (first) facts.nextDue = first
  return facts
}

/** No IDs, people, links, private messages, raw history or arbitrary field names are returned. */
export function summarizeProjects ({ projects, tasks, truncated, scope, taskId } = {}) {
  if (!['list', 'project', 'task'].includes(scope) || typeof truncated !== 'boolean' || !rows(projects) ||
    (tasks !== null && !rows(tasks)) || (scope !== 'list' && projects.length !== 1)) return null
  const ids = new Set(projects.map(p => p.id))
  const linked = tasks === null ? null : tasks.filter(r => ids.has(own(r.values, 'project')))
  const facts = { scope, partial: truncated }
  if (scope === 'list') {
    facts.count = projects.length
    if (projects.length && projects.every(r => health.includes(own(r.values, 'health')))) {
      facts.risk = projects.filter(r => r.values.health === 'at_risk').length
      facts.blocked = projects.filter(r => r.values.health === 'blocked').length
    }
    return { ...facts, ...(!truncated ? money(projects) : {}), ...taskFacts(linked, truncated) }
  }
  const project = projects[0].values
  const isTask = scope === 'task'
  const values = isTask ? linked?.find(r => r.id === taskId)?.values : project
  if (!values) return null
  if (text(own(values, 'title'))) facts.title = values.title
  if ((isTask ? taskStates : projectStates).includes(own(values, 'status'))) facts.status = values.status
  if (isTask) {
    if (text(own(project, 'title'))) facts.parentTitle = project.title
    if (date(own(values, 'due_date'))) facts.due_date = values.due_date
    return facts
  }
  if (health.includes(own(project, 'health'))) facts.health = project.health
  if (Number.isFinite(own(project, 'progress')) && project.progress >= 0 && project.progress <= 100) facts.progress = project.progress
  if (date(own(project, 'end_date'))) facts.end_date = project.end_date
  return { ...facts, ...money(projects), ...taskFacts(linked, truncated) }
}
