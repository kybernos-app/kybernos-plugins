// Bridge between Auto Mode and the provider key pool (kybernos-models/key-pool.mjs).
//
// Auto Mode reasons in logical routes (`vercel-token-pass/model`), while a call runs on a slot route (`vercel-token-pass-kbkey2/model`)
// so that every key has its own provider profile. These pure helpers are the only place that translates between the two, and
// they never invent a key: without a pool entry for the route they return the pick unchanged.
import { isSiblingRoute, logicalRoute, slotRoute } from '../kybernos-models/key-pool.mjs'

const usable = (pool) => pool !== null && pool !== undefined && typeof pool.list === 'function' && typeof pool.choose === 'function'

/** The slot number of a pool entry: its recorded `slot`, else its position in the list (first added = slot 1). */
export const slotOfEntry = (entries, entry) => {
  const at = entries.findIndex((e) => e.id === entry.id)
  if (at < 0) return 0
  return Number.isInteger(entry.slot) && entry.slot >= 1 ? entry.slot : at + 1
}

/** The actual provider route serving this logical route for this session, or null when the provider has no pool or no usable key. */
export const providerSlot = (pool, route, session) => {
  if (!usable(pool) || typeof route !== 'string' || route === '' || isSiblingRoute(route)) return null
  const entries = pool.list().pools[route]
  if (!Array.isArray(entries) || entries.length === 0) return null
  const chosen = pool.choose(route, session)
  if (chosen === null || chosen === undefined) return null
  const slot = slotOfEntry(entries, chosen)
  if (slot < 1) return null
  return slotRoute(route, slot)
}

/** `route/model` (logical or actual) → the actual `slot-route/model` for this session, or the pick unchanged. */
export const slotPick = (pool, pick, session) => {
  if (!usable(pool) || typeof pick !== 'string') return pick
  const slash = pick.indexOf('/')
  if (slash <= 0) return pick
  const route = logicalRoute(pick.slice(0, slash))
  const target = providerSlot(pool, route, session)
  return target === null ? pick : target + '/' + pick.slice(slash + 1)
}

/** The pool entry behind an actual provider route (logical route and entry id), or null when this route is not pooled. */
export const entryOf = (pool, provider) => {
  if (!usable(pool) || typeof provider !== 'string' || provider === '') return null
  const logical = logicalRoute(provider)
  const entries = pool.list().pools[logical]
  if (!Array.isArray(entries) || entries.length === 0) return null
  for (let i = 0; i < entries.length; i += 1) {
    const slot = Number.isInteger(entries[i].slot) && entries[i].slot >= 1 ? entries[i].slot : i + 1
    if (slotRoute(logical, slot) === provider) return { route: logical, id: entries[i].id, slot }
  }
  return null
}

/** Record a call's outcome on the pool entry behind an actual provider route. Returns null when the route is not pooled. */
export const notePool = (pool, provider, outcome) => {
  if (!usable(pool) || typeof pool.note !== 'function') return null
  const entry = entryOf(pool, provider)
  if (entry === null) return null
  return pool.note(entry.route, entry.id, outcome)
}

/** The model to select for a current `{provider, model}` when its provider is pooled, or null when nothing should change. */
export const modelePool = (pool, current, session) => {
  if (!usable(pool) || current === null || current === undefined || typeof current.provider !== 'string' || typeof current.model !== 'string') return null
  const route = logicalRoute(current.provider)
  const entries = pool.list().pools[route]
  if (!Array.isArray(entries) || entries.length === 0) return null
  const target = providerSlot(pool, route, session)
  if (target === null || target === current.provider) return null
  return { provider: target, model: current.model }
}

/** `{status}` read from a failure message that starts with the HTTP code (`401 {"type":…}`), for the pool's classifier. */
export const statusOfFailure = (failure) => {
  const msg = failure !== null && typeof failure === 'object' && typeof failure.message === 'string' ? failure.message : ''
  const m = /^\s*(4\d\d|5\d\d)\b/.exec(msg)
  return m === null ? null : Number(m[1])
}
