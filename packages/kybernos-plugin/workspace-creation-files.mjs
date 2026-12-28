// Resolve only paths obtained from successful presentation events. A directory
// shared by two workspaces never establishes which chat delivered a file.
import { lstat, realpath } from 'node:fs/promises'
import { basename, isAbsolute, relative, resolve, sep } from 'node:path'

const inside = (root, path) => {
  const rel = relative(root, path)
  return rel && !isAbsolute(rel) && !rel.split(sep).some(part => part.startsWith('.') || part === 'node_modules') ? rel : null
}

export function creationResolver (registry, workspaces, allowedRoot, allowedName) {
  const roots = new Map()
  for (const workspace of workspaces) {
    try {
      const id = workspace.id || workspace.workspaceId
      if (!id) continue
      const root = workspace.defaultEnvironmentId !== undefined
        ? registry.environments.mainDirectory(workspace.defaultEnvironmentId)
        : workspace.path || workspace.rootPath || workspace.cwd
      if (typeof root !== 'string' || !isAbsolute(root) || !allowedRoot(root)) continue
      roots.set(id, resolve(root))
    } catch { /* An unavailable environment has no local files. */ }
  }
  return async (path, workspaceId) => {
    const root = roots.get(workspaceId)
    if (!root || typeof path !== 'string' || !isAbsolute(path) || path !== resolve(path)) return null
    const rel = inside(root, path)
    const name = basename(path)
    if (!rel || !allowedName(name, path)) return null
    try {
      const [base, target, info] = await Promise.all([realpath(root), realpath(path), lstat(path)])
      if (!allowedRoot(base) || !info.isFile() || inside(base, target) !== rel) return null
      return { path, name, size: info.size, mtimeMs: Math.round(info.mtimeMs) }
    } catch { return null }
  }
}
