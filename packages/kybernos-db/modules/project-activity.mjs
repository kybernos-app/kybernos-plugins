// Only the approved projection of the current record is eligible. No journal cursor, actor or value crosses the door.
import { isUlid } from '../core/index.mjs'
import { ask, isPerson, refuse, says } from './project-approval.mjs'
import { readProjects } from './project-read.mjs'

export function projectActivity ({ service, api, db, space, lookupGrant, isPublished }) {
  const actorOf = id => {
    if (!isPerson(id) || typeof space !== 'string' || !space.trim() || ask(isPublished, db) !== false) return null
    const grant = ask(lookupGrant, { db, space, id })
    const { kind, role } = grant ?? {}
    return says(grant, { db, space, id, kind, role, status: 'active', activity: true }) ? { id, kind, role } : null
  }
  const denied = () => refuse('forbidden')
  return {
    capabilities (actor) {
      return says(actorOf(actor.id), actor) ? { activity: true } : {}
    },
    read (person, object, id) {
      try {
        const actor = actorOf(person)
        if (!actor) return denied()
        if (!isUlid(id) || !['project', 'project_task'].includes(object)) return refuse('invalid')
        const opened = service.byId(db)
        if (!opened.ok || opened.db.published) return denied()
        const base = opened.db
        const stamp = base.fingerprint()
        const result = readProjects({ service, api, db, actor })
        if (!result.ok || result.published || result.db !== db) return denied()
        const record = (object === 'project' ? result.projects : result.tasks)?.find(row => row.id === id)
        if (!record) return denied()
        const keys = Object.keys(record.values)
        const rows = base.recordActivity(object, id, keys)
        const events = rows.slice(0, 20).map(({ kind, at, fields }) => ({ kind, at: new Date(at).toISOString(), fields: keys.filter(k => fields.includes(k)) }))
        if (!says(actorOf(person), actor) || service.byId(db).db !== base || base.fingerprint() !== stamp) return denied()
        return { ok: true, object, id, events, more: rows.length > 20 }
      } catch { return refuse('unavailable') }
    },
  }
}
