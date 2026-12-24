// Who is in charge of a project (`responsible`) or of a task (`assignee`), changed in two steps: `preview` says what would change and writes nothing, `confirm` makes exactly that change
// or refuses. The optional HTTP adapter uses a separate host-supplied authority for writes.
//
// Nothing the caller says is a right. The person id is authenticated before this file; what that person may do comes from the host (`lookupGrant`) and from the profile the base holds,
// and both are read again inside the transaction that writes, with the record, its project and the person named. Anything that differs from the preview refuses the change.
//
// A port must answer at once and say exactly what is expected, no key more: an exception, a promise or an answer that can be read two ways is a refusal.
// A refusal is `{ ok: false, error }` and says no more:
//   invalid      the request is not one                          forbidden    the person may not do that here
//   unavailable  the base is not the live, unpublished business base with the shipped modules
//   missing      no such record, or a task without a live project
//   not_member   the person named is not an active member        unchanged    nothing would change
//   expired      no such preview for this person: used, too old or never made
//   changed      something moved since the preview               busy, failed

import { can, isUlid, profileOf } from '../core/index.mjs'
import { permitsPreview } from './record-checks.mjs'
import { APPROVAL_PER_ACTOR_MAX, APPROVAL_TTL_MS, APPROVAL_WAITING_MAX, isPerson, projectApproval, refuse, ask, says } from './project-approval.mjs'
import { LINK, PROJECTS_VERSION, TASKS_VERSION, officialField, tableOf } from './project-read.mjs'
import { PROJECT_TASK, PROJECT_TASKS_MODULE } from './project-tasks.mjs'
import { PROJECT, PROJECTS_MODULE } from './projects.mjs'

export const ASSIGN_TTL_MS = APPROVAL_TTL_MS
export const ASSIGN_WAITING_MAX = APPROVAL_WAITING_MAX
export const ASSIGN_PER_ACTOR_MAX = APPROVAL_PER_ACTOR_MAX

/** The table each field belongs to. Both fields come with the Project tasks module. */
const TABLE_OF = Object.freeze({ responsible: PROJECT, assignee: PROJECT_TASK })

/**
 * Synchronous assignment operations over ONE business base. `service` is the dbs service and `api` the door made over it (`makeApi`); `db` is the id of that base and `space` the
 * workspace it belongs to, both bound by the server, never read from a request. The ports:
 *   lookupGrant({ db, space, id })   exactly `{ db, space, id, kind, role, status: 'active', write: true }`: `person` with the role `owner`, or `member` with the id of a profile of the base
 *   lookupMember({ space, id })      exactly `{ space, id, status: 'active' }` for somebody a project or a task may be given to
 *   isPublished(db)                  exactly `false`, or the base is taken for a mirror
 * Previews live in this process only: a restart forgets them.
 */
export function makeProjectAssign ({ service, api, db: baseId, space, lookupGrant, lookupMember, listPeople, isPublished, now = Date.now } = {}) {
  const { actorOf, openBase, hold, guarded, commit, cancel } = projectApproval({ service, db: baseId, space, lookupGrant, isPublished, now })

  /** Everything a change rests on, as it is now: `{ ok: true, actor, state }`, or a refusal. Read only. Two equal states are the same change, by the same rights, on the same rows. */
  const scope = (personId, field, locked) => {
    const actor = actorOf(personId)
    if (actor === null) return refuse('forbidden')
    const db = openBase()
    if (db === null || (locked && db !== locked)) return refuse('unavailable')
    const { kind, role } = actor
    const profile = kind === 'member' ? profileOf(db.profiles(), role) : null
    if (profile === undefined) return refuse('forbidden')

    const modules = db.modules()
    const projects = tableOf(db, modules, { id: PROJECTS_MODULE, version: PROJECTS_VERSION, object: PROJECT })
    const tasks = tableOf(db, modules, { id: PROJECT_TASKS_MODULE, version: TASKS_VERSION, object: PROJECT_TASK })
    if (projects === undefined || tasks === undefined) return refuse('unavailable')
    const onTask = TABLE_OF[field] === PROJECT_TASK
    const table = onTask ? tasks : projects
    const target = officialField(table, field, 'person')
    const link = officialField(tasks, LINK, 'relation', PROJECT)
    if (target === undefined || link === undefined) return refuse('unavailable')

    // the rights come before the rows, so that a refusal says nothing about what is in the base
    const who = profile === null ? { kind, role } : { kind, role, profile }
    const may = (action, object, f) => can(who, action, { object, ...(f === undefined ? {} : { field: f }) }).effect === 'allow'
    const allowed = may('record.read', table.key) && may('record.update', table.key) && may('field.read', table.key, target) && may('field.write', table.key, target)
    if (!allowed || (onTask && !(may('record.read', PROJECT) && may('field.read', PROJECT_TASK, link)))) return refuse('forbidden')

    return { ok: true, actor, profile, db, table, onTask }
  }

  const active = id => says(ask(lookupMember, { space, id }), { space, id, status: 'active' })
  // A directory is an actor-scoped allowlist, not a way to enumerate the workspace.
  const directory = actor => {
    const rows = ask(listPeople, { db: baseId, space, actor })
    if (!Array.isArray(rows) || rows.length > 100) return null
    const ids = new Set()
    const people = []
    for (const row of rows) {
      const { id, name } = row ?? {}
      if (!isPerson(id) || ids.has(id) || typeof name !== 'string' || !name.trim() || name.length > 100) return null
      ids.add(id)
      if (active(id)) people.push({ id, name: name.trim() })
    }
    return people
  }
  const options = actor => {
    try {
      if (!isPerson(actor)) return null
      const fields = Object.keys(TABLE_OF).filter(field => scope(actor, field).ok)
      if (!fields.length) return null
      const people = directory(actor)
      return people === null ? null : { fields, people }
    } catch { return null }
  }

  const look = ({ actor: personId, field, id, person }, locked) => {
    const access = scope(personId, field, locked)
    if (!access.ok) return access
    const { db, table, onTask, actor, profile } = access
    const { kind, role } = actor
    const live = (object, recordId) => { const r = db.get(object, recordId); return r !== null && r.deleted === null ? r : null }
    const record = live(table.key, id)
    if (record === null) return refuse('missing')
    const parent = onTask ? live(PROJECT, record.values[LINK]) : null
    if (onTask && parent === null) return refuse('missing')

    if (listPeople !== undefined) {
      const people = directory(personId)
      if (!people || (person !== null && !people.some(p => p.id === person))) return refuse('not_member')
    } else if (person !== null && !active(person)) return refuse('not_member')
    const before = record.values[field] ?? null
    if (before === person) return refuse('unchanged')
    if (!permitsPreview(db, table, record, { [field]: person })) return refuse('invalid')
    return { ok: true, actor, state: { kind, role, profile, version: db.info().version, object: table.key, id, rev: record.rev, parent: parent === null ? null : { id: parent.id, rev: parent.rev }, field, before, after: person } }
  }

  const makePreview = ({ actor, field, id, person }) => {
    if (!isPerson(actor) || typeof field !== 'string' || !Object.hasOwn(TABLE_OF, field) || !isUlid(id) || (person !== null && !isPerson(person))) return refuse('invalid')
    const request = { actor, field, id, person }
    const seen = look(request)
    if (!seen.ok) return seen
    const approval = hold(request, seen.state)
    return approval.ok ? { ...approval, field, id, before: seen.state.before, after: seen.state.after } : approval
  }

  const makeConfirm = commit(look, (actor, state, sign) => {
    const { object, id, field, after } = state
    const r = api.as(actor).write({ db: baseId, object, op: 'update', id, values: { [field]: after } }, sign)
    return r.ok === true && r.applied === true ? { ok: true } : refuse('failed')
  })

  return Object.freeze({
    options, cancel,
    /** `{ actor, field: 'responsible' | 'assignee', id, person }`, `person` null to name nobody: `{ ok: true, token, field, id, before, after, expiresAt }` (epoch milliseconds). Writes nothing. */
    preview: guarded(makePreview),
    /** `{ actor, token, confirm: true }`: makes the change of that preview, once: `{ ok: true }`. */
    confirm: guarded(makeConfirm),
  })
}
