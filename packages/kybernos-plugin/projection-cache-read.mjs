// The zero-I/O read of a Session's stored projection values (title, token usage, model selection) by its header, without
// opening its log. Two engine faces, chosen by what the running DSH offers:
//   · DSH 0.3.0 and later: `ctx.sessionProjections.getProjectionsFromCache(header, keys, { acceptLowerFormatVersion: true })`.
//     The projection cache lost its own read face (`cachedSnapshot`) in that release (upgrade guide « session-state-map »).
//   · DSH 0.2.3 and earlier: `ctx.sessionProjectionCache.cachedSnapshot(header, keys)`. It takes TWO arguments; the reads that
//     called it passed an event count in second place, which landed in `keys`.
// Both answer `{ values: { <key>: view } }` or undefined. A face that throws, or answers nothing usable, gives null: the
// callers then read the Session's own log, never an invented value.

/**
 * @param {{ projections?: any, projCache?: any, header: any, keys: string[] }} input
 * @returns {Record<string, any> | null} the viewed values by key, or null when no face serves this Session
 */
export function cachedProjectionValues ({ projections, projCache, header, keys }) {
  if (header === null || header === undefined || typeof header !== 'object') return null
  const valuesOf = (cut) => {
    if (cut === null || cut === undefined || typeof cut !== 'object') return null
    const vals = cut.values !== undefined ? cut.values : (cut.rows !== undefined ? cut.rows : null)
    return vals !== null && vals !== undefined && typeof vals === 'object' ? vals : null
  }
  if (projections !== null && projections !== undefined && typeof projections.getProjectionsFromCache === 'function') {
    try {
      const vals = valuesOf(projections.getProjectionsFromCache(header, keys, { acceptLowerFormatVersion: true }))
      if (vals !== null) return vals
    } catch (e) { /* this Session's rows are unreadable: the legacy face, then the log */ }
  }
  if (projCache !== null && projCache !== undefined && typeof projCache.cachedSnapshot === 'function') {
    try { return valuesOf(projCache.cachedSnapshot(header, keys)) } catch (e) { return null }
  }
  return null
}

/** True when the running engine offers one of the two faces. */
export function canReadProjectionCache ({ projections, projCache }) {
  return (projections !== null && projections !== undefined && typeof projections.getProjectionsFromCache === 'function') ||
    (projCache !== null && projCache !== undefined && typeof projCache.cachedSnapshot === 'function')
}
