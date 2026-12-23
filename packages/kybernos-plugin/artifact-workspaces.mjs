// An artifact scan is directory-based, while workspace membership is not.
// Never assign a shared directory to the first workspace in display order.
import { directoryIdentity } from './workspace-path.mjs'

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
    const key = directoryIdentity(path)
    if (key === null) continue
    const entry = byDirectory.get(key) ?? { path, list: [] }
    entry.list.push(workspace)
    byDirectory.set(key, entry)
  }
  const unique = [...byDirectory.values()].filter((entry) => entry.list.length === 1)
    .map((entry) => ({ workspace: entry.list[0], path: entry.path }))
  let own = null
  if (sessionId && typeof registry.resolveBySession === 'function') {
    try { own = registry.resolveBySession(sessionId) ?? null } catch { /* do not infer membership from cwd */ }
  } else {
    const key = directoryIdentity(directory)
    const match = key === null ? undefined : byDirectory.get(key)
    if (match?.list.length === 1 && (!sessionId || match.list[0].defaultEnvironmentId === undefined)) own = match.list[0]
  }
  return { own, unique, total: Array.isArray(rows) ? rows.length : 0 }
}
