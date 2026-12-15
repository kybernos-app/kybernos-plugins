// kybernos-dashboards, host half: the capture pictures a text field points at (shown as thumbnails).
//
// A capture is a PNG under one of the folders the person allowed for this DSH home, named in
// `<dsh home>/kybernos/dashboards/capture-roots.json`: { "roots": ["/absolute/folder", …] }.
// The route GET /kybernos-dashboards/capture/<relative path>.png serves it under the same signed
// session as every other read of the bundle (index.js). Nothing outside those folders is readable:
// the path must be relative, free of traversal, and the real file (after symlinks) must still live
// under the root.
import { readFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

/** The allowed capture folders of this DSH home. A missing or broken file allows none. */
export function captureRoots (home) {
  try {
    const raw = JSON.parse(readFileSync(join(home, 'kybernos', 'dashboards', 'capture-roots.json'), 'utf8'))
    return (Array.isArray(raw && raw.roots) ? raw.roots : []).filter((p) => typeof p === 'string' && isAbsolute(p)).slice(0, 20)
  } catch (e) { return [] }
}

/**
 * A relative picture path from the URL, or null when it could escape the roots: not absolute, no backslash,
 * no empty / dot / `..` / hidden segment, and a .png name. The input is the decoded path.
 */
export function safeCapturePath (raw) {
  if (typeof raw !== 'string' || raw === '' || raw.length > 400) return null
  if (raw.indexOf('\0') >= 0 || raw.indexOf('\\') >= 0) return null
  const parts = raw.split('/')
  if (parts.length < 1 || parts.length > 8) return null
  for (const p of parts) {
    if (p === '' || p === '.' || p === '..' || p.startsWith('.') || !/^[A-Za-z0-9_-][A-Za-z0-9._ -]*$/.test(p)) return null
  }
  if (!/\.png$/i.test(parts[parts.length - 1])) return null
  return parts.join('/')
}

/** Whether `target` stays inside `base` (both resolved: a relative path starting with '..' or an absolute one is outside). */
function inside (base, target) {
  const rel = relative(base, target)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/**
 * The bytes of the capture `raw` names, looked up in the roots in order; null when no root holds it safely.
 * `fs` is the host's fs/promises (injected, so the test never touches a real folder).
 */
export async function readCapture (fs, roots, raw) {
  const rel = safeCapturePath(raw)
  if (rel === null || !Array.isArray(roots) || roots.length === 0) return null
  for (const root of roots) {
    try {
      const base = await fs.realpath(root)
      const file = resolve(base, rel)
      if (!inside(base, file)) continue
      const real = await fs.realpath(file) // a symlink is judged by where it truly points
      if (!inside(base, real)) continue
      const st = await fs.stat(real)
      if (!st.isFile()) continue
      return await fs.readFile(real)
    } catch (e) { /* not in this root: try the next one */ }
  }
  return null
}
