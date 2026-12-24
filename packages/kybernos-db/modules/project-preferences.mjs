// Personal display choices are not business data and must never enter a shared view or a published snapshot.
import { isPlain, isUlid } from '../core/index.mjs'
import { ask, isPerson, refuse, says } from './project-approval.mjs'
import { readProjects, READ_PROJECTS_MAX } from './project-read.mjs'

const validRevision = n => Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER
const validStart = v => v === null || (isPlain(v) && Object.keys(v).length === 1 &&
  ((Object.hasOwn(v, 'mode') && ['list', 'cards', 'calendar'].includes(v.mode)) || (Object.hasOwn(v, 'view') && isUlid(v.view))))

// Pass a dedicated, host-owned private SQLite connection, never the business connection.
export function projectPreferenceStore (sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS project_preferences (
    space TEXT NOT NULL, base TEXT NOT NULL, kind TEXT NOT NULL, person TEXT NOT NULL,
    revision INTEGER NOT NULL, favorites TEXT NOT NULL, start TEXT NOT NULL,
    PRIMARY KEY(space,base,kind,person)) WITHOUT ROWID`)
  const where = 'space=? AND base=? AND kind=? AND person=?'
  const get = sql.prepare('SELECT revision,favorites,start FROM project_preferences WHERE ' + where)
  const insert = sql.prepare('INSERT INTO project_preferences VALUES (?,?,?,?,1,?,?) ON CONFLICT DO NOTHING')
  const update = sql.prepare('UPDATE project_preferences SET revision=revision+1,favorites=?,start=? WHERE ' + where + ' AND revision=?')
  return {
    load (scope) {
      const row = get.get(...scope)
      if (!row) return { revision: 0, favorites: [], start: null }
      return { revision: row.revision, favorites: JSON.parse(row.favorites), start: JSON.parse(row.start) }
    },
    replace (scope, { revision, favorites, start }) {
      if (sql.isTransaction) return false
      const state = [JSON.stringify(favorites), JSON.stringify(start)]
      const result = revision === 0 ? insert.run(...scope, ...state) : update.run(...state, ...scope, revision)
      return result.changes === 1
    },
  }
}

export function projectPreferences ({ service, api, db, space, lookupGrant, isPublished, store, views }) {
  const actorOf = id => {
    if (!isPerson(id) || typeof space !== 'string' || !space.trim() || ask(isPublished, db) !== false) return null
    const grant = ask(lookupGrant, { db, space, id })
    const { kind, role } = grant ?? {}
    return says(grant, { db, space, id, kind, role, status: 'active', preferences: true }) ? { id, kind, role } : null
  }
  function access (actor, result, savedViews, change) {
    if (!result.ok || result.published || result.db !== db) return refuse('forbidden')
    const scope = [space, db, actor.kind, actor.id]
    const current = store.load(scope)
    const { revision, favorites, start } = current
    if (!validRevision(revision) || !Array.isArray(favorites) || favorites.length > READ_PROJECTS_MAX || !favorites.every(isUlid) || new Set(favorites).size !== favorites.length || !validStart(start)) return refuse('unavailable')
    const visible = new Set(result.projects.map(p => p.id))
    const available = v => v === null || (v.view ? savedViews?.some(s => s.id === v.view) : v.mode !== 'calendar' || result.tasks?.some(t => Object.hasOwn(t.values, 'due_date')))
    const answer = state => ({ ok: true, preferences: {
      revision: state.revision, favorites: state.favorites.filter(id => visible.has(id)),
      ...(available(state.start) ? { start: state.start } : { start: null, unavailableStart: true }),
    } })
    if (!change) return answer(current)
    if (!validRevision(change.revision)) return refuse('invalid')
    if (change.revision !== revision) return refuse('changed')
    const { id, value } = change
    const next = { ...current }
    if (change.action === 'favorite') {
      if (!visible.has(id) || typeof value !== 'boolean') return refuse('invalid')
      const ids = new Set(favorites)
      if (value) ids.add(id); else ids.delete(id)
      if (ids.size > READ_PROJECTS_MAX) return refuse('invalid')
      next.favorites = [...ids]
    } else if (change.action === 'start' && validStart(value) && available(value)) next.start = value
    else return refuse('invalid')
    if (!says(actorOf(actor.id), actor)) return refuse('forbidden')
    if (store.replace(scope, next) !== true) return refuse('changed')
    return answer({ ...next, revision: revision + 1 })
  }
  return {
    capabilities (actor, result, savedViews) {
      try {
        if (!says(actorOf(actor.id), actor)) return {}
        const response = access(actor, result, savedViews)
        return response.ok ? { preferences: response.preferences } : {}
      } catch { return {} }
    },
    change (id, input) {
      try {
        const actor = actorOf(id)
        if (!actor) return refuse('forbidden')
        const result = readProjects({ service, api, db, actor })
        return access(actor, result, views?.capabilities(id).savedViews, input)
      } catch { return refuse('unavailable') }
    },
  }
}
