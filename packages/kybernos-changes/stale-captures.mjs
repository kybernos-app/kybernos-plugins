// The folders the engine leaves in the temp directory when it is cut (recette 2026-12-22, R22-32).
//
// Each chat gets a `dsh-workspace-changes-XXXXXX` folder (Git objects of its changes, up to several GB) that the engine removes only on a clean stop. After a crash or
// a forced restart nobody comes back to it: a new engine always makes a new one. 36 of them (6.3 GB) had filled the owner's disk.
// Removed: the ones made before this process started AND untouched for two days (another DSH may be running beside this one).
import { lstat, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const NAME = /^dsh-workspace-changes-[A-Za-z0-9]{6}$/
export const IDLE_MS = 48 * 3600 * 1000

/** The last change in a folder: its own, and the ones of what it holds two levels down (Git's objects/ab, captures/<n>). */
async function lastTouched (dir, depth = 2) {
  const own = await lstat(dir)
  let at = Math.max(own.mtimeMs, own.ctimeMs)
  if (depth === 0 || !own.isDirectory()) return at
  for (const name of await readdir(dir)) at = Math.max(at, await lastTouched(join(dir, name), depth - 1))
  return at
}

/** Removes the abandoned folders of `root`; gives their names. A folder that cannot be read or removed is left where it is. */
export async function sweepStaleCaptures ({ root = tmpdir(), now = Date.now(), startedAt = Date.now() - process.uptime() * 1000, uid = process.getuid?.() } = {}) {
  const removed = []
  let names
  try { names = await readdir(root) } catch { return removed }
  for (const name of names) {
    if (!NAME.test(name)) continue
    const dir = join(root, name)
    try {
      const own = await lstat(dir)
      if (!own.isDirectory() || (uid !== undefined && own.uid !== uid)) continue // never through a link, never someone else's
      if (own.birthtimeMs >= startedAt || now - await lastTouched(dir) < IDLE_MS) continue
      await rm(dir, { recursive: true, force: true })
      removed.push(name)
    } catch { /* gone meanwhile, or not ours to remove */ }
  }
  return removed
}
