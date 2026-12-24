// The projects of the business base and their tasks, read in one call for an actor the server has already resolved. Read only: nothing is linked, upgraded or written here.
//
// Every record comes from `api.as(actor).records` (api.mjs), which asks the rights; nothing here reads a row another way. What this file asks the base itself is only its structure:
// is it the business base, live, with the shipped Projects module, and which fields does the actor's profile see. The caller binds `db` to the actor: this file cannot check that.
//
// Only the fields named below ever go out, and only while the table still has them with the type the module gave them. A hidden field stays absent, never null. The tasks are asked for
// the projects of the answer and no others, so neither a task nor `truncated` says anything about a project that is not in it.

import { can, fieldAccess, isPlain, isUlid, profileOf, PROFILE_ID, RESERVED_IDS } from '../core/index.mjs'
import { findObject } from '../store/catalog.mjs'
import { readBusiness } from './engine.mjs'
import { pathsOf } from './host.mjs'
import { PROJECT_TASK, PROJECT_TASKS_MODULE } from './project-tasks.mjs'
import { CORE_MODULE, CUSTOMER, PROJECT, PROJECTS_MODULE } from './projects.mjs'

/** The most projects one answer holds. Their ids travel in one filter, which api.mjs takes up to 20,000 characters (an id is 29 there): keep this under 650. */
export const READ_PROJECTS_MAX = 500
/** The most tasks one answer holds, all projects together. */
export const READ_TASKS_MAX = 2000

export const PROJECTS_VERSION = '1.1.0'
export const TASKS_VERSION = '1.0.0'
const CONTACT = 'contact'
export const LINK = 'project'
/** The official fields: `key: type`, or `key: [type, to]` for a link. */
const PROJECT_FIELDS = Object.freeze({
  title: 'text', [CUSTOMER]: ['relation', CONTACT], status: 'choice', start_date: 'date', end_date: 'date', budget: 'number', currency: 'text', progress: 'number', health: 'choice',
})
/** What the Project tasks module adds to a project: official only while that module is on, since a person may have a field of their own under this name. */
const ADDED_FIELDS = Object.freeze({ responsible: 'person' })
const TASK_FIELDS = Object.freeze({ title: 'text', [LINK]: ['relation', PROJECT], assignee: 'person', status: 'choice', due_date: 'date' })

const refuse = (error) => ({ ok: false, error })
const filled = (v) => typeof v === 'string' && v.trim() !== ''

/** The actor with nothing but what the door needs, or null: the owner or a member, both with an id. */
function actorOf (raw) {
  if (!isPlain(raw)) return null
  const { kind, role, id } = raw
  if (!filled(role) || !filled(id)) return null
  const member = kind === 'member' && PROFILE_ID.test(role) && !RESERVED_IDS.includes(role)
  return (kind === 'person' && role === 'owner') || member ? { kind, role, id } : null
}

/** The live table a shipped module made, when that module is active at that very version, else undefined. */
export function tableOf (db, modules, { id, version, object }) {
  const found = modules.filter((m) => m.id === id)
  const [entry] = found
  const source = id === CORE_MODULE ? 'core' : 'shipped'
  const on = found.length === 1 && entry.source === source && entry.state === 'active' && entry.version === version && Array.isArray(entry.objects) && entry.objects.includes(object)
  return on ? findObject(db.objects(), object) : undefined
}

export const officialField = (table, key, type, to) => table.fields.find((f) => f.key === key && f.type === type && f.to === to && f.many !== true)

/** The keys of `official` the table still has as the module made them. */
const officialKeys = (table, official) => Object.entries(official).filter(([key, shape]) => {
  const [type, to] = [].concat(shape)
  return officialField(table, key, type, to)
}).map(([key]) => key)

const pick = (record, keys) => ({ id: record.id, values: Object.fromEntries(keys.filter((k) => Object.hasOwn(record.values, k)).map((k) => [k, record.values[k]])) })

/** The tasks of these projects: `{ ok: true, tasks, truncated }`, `tasks` null when the actor may not read them, or a refusal. */
function readTasks (door, db, keys, projects) {
  const ids = projects.map((p) => p.id)
  const target = { db, object: PROJECT_TASK }
  if (!ids.length) return { ok: true, tasks: [], truncated: false }
  const r = door.records({ ...target, limit: READ_TASKS_MAX, flt: JSON.stringify({ conj: 'and', items: [{ k: LINK, op: 'in', v: ids }] }) })
  if (!r.ok) return r.error === 'forbidden' ? { ok: true, tasks: null, truncated: false } : refuse('failed')
  const known = new Set(ids)
  return { ok: true, tasks: r.records.filter((t) => known.has(t.values[LINK])).map((t) => pick(t, keys)), truncated: r.truncated }
}

function read ({ service, api, actor: given, db: id }) {
  const actor = actorOf(given)
  if (actor === null) return refuse('forbidden')
  if (!isUlid(id) || readBusiness(pathsOf(service.dir).business).db !== id) return refuse('unavailable')
  const opened = service.byId(id)
  if (!opened.ok || opened.db.info().archived !== null) return refuse('unavailable')
  const db = opened.db

  const member = actor.kind === 'member'
  const profile = member ? profileOf(db.profiles(), actor.role) : undefined
  if (member && profile === undefined) return refuse('forbidden')

  // a published app's facade does not list its modules: the list, and nothing else, is read from the mirror it stands for
  const published = db.published === true
  const holder = published ? service.raw(id) : opened
  if (!holder.ok) return refuse('unavailable')
  const modules = holder.db.modules()
  const projectTable = tableOf(db, modules, { id: PROJECTS_MODULE, version: PROJECTS_VERSION, object: PROJECT })
  if (projectTable === undefined) return refuse('unavailable')
  const taskTable = tableOf(db, modules, { id: PROJECT_TASKS_MODULE, version: TASKS_VERSION, object: PROJECT_TASK })

  const door = api.as(actor)
  const found = door.records({ db: id, object: PROJECT, limit: READ_PROJECTS_MAX })
  if (!found.ok) return refuse(found.error === 'forbidden' ? 'forbidden' : 'failed')
  // the id of a customer is for whoever may read the contacts, as in `links` (api.mjs)
  const contacts = !member || can({ kind: 'member', role: actor.role, profile }, 'record.read', { object: CONTACT }).effect === 'allow'
  const projectKeys = officialKeys(projectTable, taskTable === undefined ? PROJECT_FIELDS : { ...PROJECT_FIELDS, ...ADDED_FIELDS }).filter((k) => k !== CUSTOMER || contacts)
  const projects = found.records.map((p) => pick(p, projectKeys))

  // without the link a task cannot be told to belong to a project of the answer: hidden, or not the module's own, it is as if there were no right to the tasks
  const taskKeys = taskTable === undefined ? [] : officialKeys(taskTable, TASK_FIELDS)
  const mayReadTasks = !member || can({ kind: 'member', role: actor.role, profile }, 'record.read', { object: PROJECT_TASK }).effect === 'allow'
  const linked = mayReadTasks && taskKeys.includes(LINK) && (!member || fieldAccess(profile, PROJECT_TASK, taskTable.fields.find((f) => f.key === LINK)) !== 'hidden')
  const t = linked ? readTasks(door, id, taskKeys, projects) : { ok: true, tasks: null, truncated: false }
  if (!t.ok) return t
  return { ok: true, db: id, projects, tasks: t.tasks, truncated: found.truncated || t.truncated, published }
}

/**
 * The projects an actor may see, with their tasks: `{ ok: true, db, projects: [{ id, values }], tasks: [{ id, values }] | null, truncated, published }`. Synchronous.
 * `service` is the dbs service and `api` the door made over it (`makeApi`); `actor` is `{ kind: 'person', role: 'owner', id }` or `{ kind: 'member', role, id }`, resolved by the server,
 * never by a request; `db` is the id of the business base the caller has bound to that actor. `tasks` is null when the module is not there or the actor may not read the tasks or their link.
 * A refusal is `{ ok: false, error }` and says no more: `forbidden` (the actor), `unavailable` (the base or its Projects module), `failed`.
 */
export function readProjects (input) {
  try { return read(input) } catch (e) { return refuse('failed') }
}
