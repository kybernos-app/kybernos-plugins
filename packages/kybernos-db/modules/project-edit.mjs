// A project or a task created, or some of its fields changed, in two steps like an assignment (project-assign.mjs): `preview` checks everything, says what would change and writes nothing,
// `confirm` makes exactly that change or refuses. The optional HTTP adapter uses a separate host-supplied authority for writes.
//
// Only shipped fields pass here. Customer links require a scoped directory, assignments are separate, a field somebody added is refused,
// and a task is given its project when it is made, then never moved.
//
// Nothing the caller says is a right. What the person may do comes from the host (`lookupGrant`) and from the profile the base holds, and both are read again inside the transaction that
// writes, with the structure, the record and its project. Revisions and the version of the structure only grow, so a change made and taken back since the preview refuses it too.
//
// A port must answer at once and say exactly what is expected, no key more: an exception, a promise or an answer that can be read two ways is a refusal.
// A refusal is `{ ok: false, error }` and says no more:
//   invalid      the request is not one, or a value is not one its field takes
//   forbidden    the person may not do that here, or the table asks a new record for a field this door does not write
//   unavailable  the base is not the live, unpublished business base with the shipped modules
//   missing      no such record, or a task without a live project
//   unchanged    nothing would change                            expired      no such preview for this person: used, too old or never made
//   changed      something moved since the preview               busy, failed

import { can, isPlain, isUlid, normalizeValue, profileOf } from '../core/index.mjs'
import { ask, isPerson, projectApproval, refuse } from './project-approval.mjs'
import { LINK, PROJECTS_VERSION, TASKS_VERSION, officialField, tableOf } from './project-read.mjs'
import { PROJECT_RULES } from './project-rules.mjs'
import { formHints, permitsPreview } from './record-checks.mjs'
import { PROJECT_TASK, PROJECT_TASKS_MODULE } from './project-tasks.mjs'
import { CORE_MODULE, CUSTOMER, PROJECT, PROJECTS_MODULE } from './projects.mjs'

const TITLE = 'title'
/** The fields of each table, `key: type`. */
const FIELDS = Object.freeze({
  [PROJECT]: Object.freeze({ [TITLE]: 'text', status: 'choice', health: 'choice', progress: 'number', budget: 'number', currency: 'text', start_date: 'date', end_date: 'date' }),
  [PROJECT_TASK]: Object.freeze({ [TITLE]: 'text', status: 'choice', due_date: 'date' }),
})
/** What a new record must say. */
const NEEDED = Object.freeze({ [PROJECT]: Object.freeze([TITLE]), [PROJECT_TASK]: Object.freeze([TITLE, LINK]) })
const ACTION = Object.freeze({ create: 'record.create', update: 'record.update' })

const isKeyOf = (map, v) => typeof v === 'string' && Object.hasOwn(map, v)

/** Whether this door writes that field with that operation: the project of a task only when the task is made. */
const writes = (object, op, key) => isKeyOf(FIELDS[object], key) || (object === PROJECT ? key === CUSTOMER : op === 'create' && key === LINK)

/** The values asked for in a copy of their own, each read once, or null when they are not values this door writes. What each field takes is asked later, of the table (`canonical`). */
function valuesOf (object, op, given) {
  if (!isPlain(given)) return null
  const values = { ...given }
  const keys = Reflect.ownKeys(values)
  const known = keys.length > 0 && keys.every((k) => writes(object, op, k) && values[k] !== undefined)
  return known && (op === 'update' || NEEDED[object].every((k) => keys.includes(k))) ? values : null
}

/** The values as the store would keep them, or null when one is refused by its field or by a rule of the module (project-rules.mjs). Pure. */
function canonical (object, table, values) {
  const rules = object === PROJECT_RULES.object ? PROJECT_RULES.fields : {}
  const out = {}
  for (const [key, raw] of Object.entries(values)) {
    const field = table.fields.find((f) => f.key === key)
    const r = normalizeValue(field, raw)
    if (!r.ok) return null
    if (r.value === null) {
      if (field.required || NEEDED[object].includes(key)) return null
    } else if ((key === TITLE && r.value.trim() === '') || (Object.hasOwn(rules, key) && rules[key](r.value) !== null)) return null
    out[key] = r.value
  }
  return out
}

/**
 * Synchronous changes of the projects and the tasks of ONE business base. `service` is the dbs service and `api` the door made over it (`makeApi`); `db` is the id of that base and
 * `space` the workspace it belongs to, both bound by the server, never read from a request. The ports:
 *   lookupGrant({ db, space, id })   exactly `{ db, space, id, kind, role, status: 'active', write: true }`: `person` with the role `owner`, or `member` with the id of a profile of the base
 *   isPublished(db)                  exactly `false`, or the base is taken for a mirror
 * Previews live in this process only: a restart forgets them.
 */
export function makeProjectEdit ({ service, api, db: baseId, space, lookupGrant, isPublished, listCustomers, now = Date.now } = {}) {
  const { actorOf, openBase, hold, guarded, commit, cancel } = projectApproval({ service, db: baseId, space, lookupGrant, isPublished, now })

  // Resolve only the IDs explicitly offered to this actor. Never scan the contact table.
  const directory = (db, actor) => {
    try {
      const offered = ask(listCustomers, { db: baseId, space, actor })
      if (!Array.isArray(offered) || offered.length > 100) return null
      const ids = Array.from(offered)
      if (ids.length > 100 || !ids.every(isUlid) || new Set(ids).size !== ids.length) return null
      const choices = new Map()
      for (const id of ids) {
        const row = db.get('contact', id)
        if (row?.deleted === null && typeof row.values.name === 'string' && row.values.name.trim()) choices.set(id, { name: row.values.name, rev: row.rev })
      }
      return choices
    } catch { return null }
  }

  const scope = (personId, object, op, locked, directoryFor) => {
    const actor = actorOf(personId)
    if (actor === null) return refuse('forbidden')
    const db = openBase()
    if (db === null || (locked && db !== locked)) return refuse('unavailable')
    const { kind, role } = actor
    const version = db.info().version
    const profile = kind === 'member' ? profileOf(db.profiles(), role) : null
    if (profile === undefined) return refuse('forbidden')

    const onTask = object === PROJECT_TASK
    const modules = db.modules()
    const projects = tableOf(db, modules, { id: PROJECTS_MODULE, version: PROJECTS_VERSION, object: PROJECT })
    const table = onTask ? tableOf(db, modules, { id: PROJECT_TASKS_MODULE, version: TASKS_VERSION, object: PROJECT_TASK }) : projects
    const link = onTask && table !== undefined ? officialField(table, LINK, 'relation', PROJECT) : null
    if (projects === undefined || table === undefined || link === undefined) return refuse('unavailable')

    const who = profile === null ? { kind, role } : { kind, role, profile }
    const may = (action, on, f) => can(who, action, { object: on, ...(f === undefined ? {} : { field: f }) }).effect === 'allow'
    if (!may('record.read', object) || !may(ACTION[op], object)) return refuse('forbidden')
    if (onTask && !(may('record.read', PROJECT) && may('field.read', object, link))) return refuse('forbidden')
    // a number worked out from other records is never typed, and a line of a log is never changed
    const open = (f) => f !== undefined && f.total === undefined && may('field.read', object, f) && may('field.write', object, f)
    const fields = op === 'update' && table.log === true ? [] : Object.entries(FIELDS[object]).map(([key, type]) => officialField(table, key, type))
    const keys = [...fields, ...(onTask && op === 'create' ? [link] : [])].filter(open).map((f) => f.key)
    let customers = null
    if (!onTask && directoryFor && typeof listCustomers === 'function' && !(op === 'update' && table.log === true) && open(officialField(table, CUSTOMER, 'relation', 'contact'))) {
      const contacts = tableOf(db, modules, { id: CORE_MODULE, version: '1.0.0', object: 'contact' })
      const name = contacts && officialField(contacts, 'name', 'text')
      if (name && may('record.read', 'contact') && may('field.read', 'contact', name)) {
        customers = directoryFor(db, personId)
        if (customers) keys.push(CUSTOMER)
      }
    }
    const enough = op === 'update' ? keys.length > 0
      : NEEDED[object].every((k) => keys.includes(k)) && table.fields.every((f) => f.required !== true || f.type === 'checkbox' || keys.includes(f.key))
    if (!enough) return refuse('forbidden')

    const basis = { kind, role, profile, version, modules: modules.filter((m) => m.id === PROJECTS_MODULE || (onTask && m.id === PROJECT_TASKS_MODULE)) }
    return { ok: true, actor, db, table, keys, basis, customers }
  }

  /** What the person may write, `{ project: { create, update }, project_task: { create, update } }` with the keys of the fields, an empty list for what is refused; null when all of it is. */
  const capabilities = (actor) => {
    try {
      if (!isPerson(actor)) return null
      let choices
      const once = db => choices === undefined ? (choices = directory(db, actor)) : choices
      const hints = {}
      const keysOf = (object, op) => {
        const s = scope(actor, object, op, null, once)
        if (!s.ok) return []
        const entry = formHints(s)
        if (entry) hints[object] = entry
        return s.keys
      }
      const out = Object.fromEntries(Object.keys(FIELDS).map((object) => [object, Object.fromEntries(Object.keys(ACTION).map((op) => [op, keysOf(object, op)]))]))
      if (!Object.values(out).some((ops) => Object.values(ops).some((keys) => keys.length > 0))) return null
      const result = { edits: out }
      if (Object.keys(hints).length) result.hints = hints
      if (Object.values(out.project).some(keys => keys.includes(CUSTOMER))) result.customers = Array.from(choices, ([id, { name }]) => ({ id, name }))
      return result
    } catch (e) { return null }
  }

  /** Everything a change rests on, as it is now: `{ ok: true, actor, state }`, or a refusal. Read only. Two equal states are the same change, by the same rights, on the same rows. */
  const look = ({ actor: personId, object, op, id, values }, locked) => {
    const access = scope(personId, object, op, locked, Object.hasOwn(values, CUSTOMER) ? directory : null)
    if (!access.ok) return access
    const { db, table, keys, actor, basis } = access
    if (!Object.keys(values).every((k) => keys.includes(k))) return refuse('forbidden')
    const wanted = canonical(object, table, values)
    if (wanted === null) return refuse('invalid')
    if (wanted.customer != null && !access.customers.has(wanted.customer)) return refuse('forbidden')
    if (op === 'create' && table.fields.some(f => f.required && f.type !== 'checkbox' && !Object.hasOwn(wanted, f.key))) return refuse('invalid')

    const live = (on, recordId) => { const r = db.get(on, recordId); return r !== null && r.deleted === null ? r : null }
    const record = op === 'update' ? live(object, id) : null
    if (op === 'update' && record === null) return refuse('missing')
    const parent = object === PROJECT_TASK ? live(PROJECT, op === 'create' ? wanted[LINK] : record.values[LINK]) : null
    if (object === PROJECT_TASK && parent === null) return refuse('missing')

    // a new record starts with every field empty: one asked to be empty is no change
    const was = (key) => (record === null ? null : record.values[key] ?? null)
    const changed = Object.keys(wanted).filter((k) => wanted[k] !== was(k))
    if (changed.length === 0) return refuse('unchanged')
    if (!permitsPreview(db, table, record, wanted)) return refuse('invalid')
    const part = (value) => Object.fromEntries(changed.map((k) => [k, value(k)]))
    const state = {
      ...basis, object, op, id, rev: record === null ? null : record.rev, parent: parent === null ? null : { id: parent.id, rev: parent.rev },
      before: record === null ? {} : part(was), after: part((k) => wanted[k]),
    }
    if (changed.includes(CUSTOMER)) state.contacts = { before: access.customers.get(was(CUSTOMER)) ?? null, after: access.customers.get(wanted.customer) ?? null }
    return { ok: true, actor, state }
  }

  const makePreview = ({ actor, object, op, id, values: given }) => {
    if (!isPerson(actor) || !isKeyOf(FIELDS, object) || !isKeyOf(ACTION, op) || (op === 'create' ? id !== undefined : !isUlid(id))) return refuse('invalid')
    const values = valuesOf(object, op, given)
    if (values === null) return refuse('invalid')
    const request = { actor, object, op, id: op === 'create' ? null : id, values }
    const seen = look(request)
    if (!seen.ok) return seen
    const approval = hold(request, seen.state)
    // Never let a caller mutate the values kept for confirmation.
    const { contacts, before, after } = seen.state
    const names = contacts ? { customerNames: { before: contacts.before?.name ?? null, after: contacts.after?.name ?? null } } : {}
    return approval.ok ? { ...approval, object, op, id: request.id, before: { ...before }, after: { ...after }, ...names } : approval
  }

  const makeConfirm = commit(look, (actor, state, sign) => {
    const { object, op, id, after } = state
    const r = api.as(actor).write({ db: baseId, object, op, ...(op === 'create' ? {} : { id }), values: { ...after } }, sign)
    const done = r.ok === true && (op === 'create' ? isUlid(r.record?.id) : r.applied === true && r.record?.id === id)
    return done ? { ok: true, id: r.record.id } : refuse('failed')
  })

  return Object.freeze({
    capabilities, options: actor => capabilities(actor)?.edits ?? null, cancel,
    /**
     * `{ actor, object: 'project' | 'project_task', op: 'create' | 'update', id, values }`, no `id` for a new record: `{ ok: true, token, expiresAt, object, op, id, before, after }`
     * (epoch milliseconds). `before` and `after` hold only the fields that change; for a new record `id` is null and `before` is empty. Writes nothing.
     */
    preview: guarded(makePreview),
    /** `{ actor, token, confirm: true }`: makes the change of that preview, once: `{ ok: true, id }`. */
    confirm: guarded(makeConfirm),
  })
}
