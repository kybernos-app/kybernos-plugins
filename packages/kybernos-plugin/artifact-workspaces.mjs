// An artifact scan is directory-based, while workspace membership is not.
// Never assign a shared directory to the first workspace in display order.
export function artifactWorkspaces (registry, sessionId, directory) {
  const rows = registry.list()
  const byDirectory = new Map()
  for (const workspace of Array.isArray(rows) ? rows : []) {
    if (!workspace) continue
    let path
    try {
      path = workspace.defaultEnvironmentId !== undefined
        ? registry.environments.mainDirectory(workspace.defaultEnvironmentId)
        : workspace.path || workspace.rootPath || workspace.cwd
    } catch { continue }
    if (typeof path !== 'string' || !path) continue
    const list = byDirectory.get(path) ?? []
    list.push(workspace)
    byDirectory.set(path, list)
  }
  const unique = [...byDirectory].filter(([, list]) => list.length === 1).map(([path, [workspace]]) => ({ workspace, path }))
  let own = null
  if (sessionId && typeof registry.resolveBySession === 'function') {
    try { own = registry.resolveBySession(sessionId) ?? null } catch { /* do not infer membership from cwd */ }
  } else {
    const match = byDirectory.get(directory)
    if (match?.length === 1 && (!sessionId || match[0].defaultEnvironmentId === undefined)) own = match[0]
  }
  return { own, unique, total: Array.isArray(rows) ? rows.length : 0 }
}
