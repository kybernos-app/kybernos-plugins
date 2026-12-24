// A registered workspace whose folder is gone, as one row per workspace. Pure: the registry's workspaces,
// a path test and — for version 3 or for workspaces read from disk — a host resolver are given, so the rule
// is tested without an engine or a profile.
// (bêta 93953fad, 28/10: the repository had been renamed and sessions kept failing their file tools with a
// raw `rg` error; the page could not tell, the browser having no filesystem of its own.)
export const workspaceHealthRows = (workspaces, exists, hosts) => {
  const test = typeof exists === 'function' ? exists : () => false
  const useHosts = hosts !== undefined && hosts !== null
  const resolve = useHosts
    ? (typeof hosts === 'function'
        ? hosts
        : (typeof hosts.pathFor === 'function'
            ? (workspace) => hosts.pathFor(workspace)
            : (typeof hosts === 'object' && !Array.isArray(hosts)
                ? (workspace) => {
                    const id = workspace !== null && workspace !== undefined && typeof workspace === 'object'
                      ? (workspace.id ?? workspace.workspaceId)
                      : null
                    return typeof id === 'string' && id !== '' && Object.prototype.hasOwnProperty.call(hosts, id) ? hosts[id] : null
                  }
                : null)))
    : null
  return (Array.isArray(workspaces) ? workspaces : []).map((w) => {
    let p = ''
    if (useHosts) {
      if (resolve !== null && w !== null && w !== undefined && typeof w === 'object' && !Array.isArray(w)) {
        try {
          const found = resolve(w)
          p = typeof found === 'string' ? found : ''
        } catch (e) { p = '' }
      }
    } else {
      p = w !== null && w !== undefined && typeof w.path === 'string' ? w.path : ''
    }
    let found = false
    try { found = p !== '' && test(p) === true } catch (e) { found = false }
    const rawId = w !== null && w !== undefined && typeof w === 'object' ? (w.id ?? w.workspaceId) : undefined
    const id = rawId !== null && rawId !== undefined ? String(rawId) : ''
    return { workspaceId: id, path: p, exists: found }
  })
}

/** The workspace a new session must land in, or null for « the engine's own default ». Pure: the id the
 *  client named and a membership test are given. A malformed, empty or unknown id is IGNORED — a chat
 *  must never fail because the workspace it named is gone (bêta a1e9eec2, 28/10). */
export const requestedWorkspaceId = (want, known) => {
  if (typeof want !== 'string') return null
  const id = want.trim()
  if (id === '' || /^[A-Za-z0-9_.:-]{1,120}$/.test(id) !== true) return null
  try { return typeof known === 'function' && known(id) === true ? id : null } catch (e) { return null }
}
