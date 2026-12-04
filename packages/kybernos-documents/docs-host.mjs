// kybernos-documents, the disk half: what Kaby filed for the person in its knowledge folder (<DSH_HOME>/kybernos/kyby/knowledge, the folder `kaby_knowledge` reads),
// listed and read, never written. The only file this plugin writes is the person's list of favourites, in its own folder (<DSH_HOME>/kybernos/documents/favorites.json).
//
// Read-only and contained: every path the page sends is RELATIVE to the knowledge folder, refused when it climbs out (`..`, an absolute path, a NUL), when a part of it is
// hidden or a secret (`.env`, `*.key`, `*.pem`, `.credentials*`, as kybernos-knowledge skips them), and when its real path (symbolic links resolved) is not inside the folder.
// A symbolic link is never listed. The listing is bounded (depth, entries) so a huge folder cannot stall the page.
import { join, relative, resolve, sep, extname, basename } from 'node:path'

export const MAX_DEPTH = 4
export const MAX_ENTRIES = 5000
export const MAX_FILE = 20 * 1024 * 1024
export const MAX_FAVORITES = 500

const SECRET = /^(\.env.*|.*\.key|.*\.pem|\.credentials.*|id_rsa.*|id_ed25519.*)$/i

/** The kind a file is shown as: what its preview is drawn from. */
export const KINDS = {
  image: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.heic', '.avif', '.bmp'],
  pdf: ['.pdf'],
  text: ['.md', '.markdown', '.txt', '.csv', '.json', '.log'],
  sheet: ['.xlsx', '.xls', '.ods', '.numbers'],
  doc: ['.docx', '.doc', '.odt', '.pages', '.rtf'],
  slides: ['.pptx', '.ppt', '.key', '.odp'],
  audio: ['.mp3', '.m4a', '.wav', '.ogg'],
  video: ['.mp4', '.mov', '.webm'],
  link: ['.url', '.webloc'],
}
export const kindOf = (name) => {
  const ext = extname(name).toLowerCase()
  for (const [k, list] of Object.entries(KINDS)) if (list.includes(ext)) return k
  return 'other'
}

/** A relative path the page sent, as its parts, or null when it is not one this plugin serves. */
export const partsOf = (rel) => {
  if (typeof rel !== 'string' || rel.length === 0 || rel.length > 1024 || rel.includes('\0') || rel.includes('\\')) return null
  if (rel.startsWith('/')) return null
  const parts = rel.split('/')
  for (const p of parts) {
    if (p === '' || p === '.' || p === '..' || p.startsWith('.') || SECRET.test(p)) return null
  }
  return parts
}

export function createDocsHost ({ fs, home, log = () => {} }) {
  const root = join(home, 'kybernos', 'kyby', 'knowledge')
  const favFile = join(home, 'kybernos', 'documents', 'favorites.json')

  /** The real path of the root, or null when the folder does not exist yet. */
  const realRoot = async () => {
    try { return await fs.realpath(root) } catch (e) { return null }
  }
  /** The real path of `rel` when it is a file or folder inside the root, else null. */
  const resolveInside = async (rel) => {
    const parts = partsOf(rel)
    const base = await realRoot()
    if (parts === null || base === null) return null
    let real
    try { real = await fs.realpath(resolve(base, ...parts)) } catch (e) { return null }
    if (real !== base && !real.startsWith(base + sep)) return null
    return real
  }

  const readFavorites = async () => {
    try {
      const list = JSON.parse(await fs.readFile(favFile, 'utf8'))
      return Array.isArray(list) ? list.filter((p) => partsOf(p) !== null).slice(0, MAX_FAVORITES) : []
    } catch (e) { return [] }
  }

  /** Every folder and file under the root, up to MAX_DEPTH levels and MAX_ENTRIES entries; `truncated` says when the bound was met. */
  async function list () {
    const base = await realRoot()
    const favorites = new Set(await readFavorites())
    if (base === null) return { ok: true, exists: false, folders: [], files: [], truncated: false, favorites: [] }
    const folders = []
    const files = []
    let truncated = false
    const walk = async (dir, rel, depth) => {
      let entries
      try { entries = await fs.readdir(dir, { withFileTypes: true }) } catch (e) { return }
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const e of entries) {
        if (folders.length + files.length >= MAX_ENTRIES) { truncated = true; return }
        if (e.name.startsWith('.') || SECRET.test(e.name) || e.isSymbolicLink()) continue
        const childRel = rel === '' ? e.name : rel + '/' + e.name
        if (e.isDirectory()) {
          if (depth >= MAX_DEPTH) { truncated = true; continue }
          folders.push({ path: childRel, name: e.name, parent: rel })
          await walk(join(dir, e.name), childRel, depth + 1)
        } else if (e.isFile()) {
          let st = null
          try { st = await fs.stat(join(dir, e.name)) } catch (err) { continue }
          files.push({ path: childRel, name: e.name, parent: rel, size: st.size, mtime: st.mtime.toISOString(), kind: kindOf(e.name), favorite: favorites.has(childRel) })
        }
      }
    }
    await walk(base, '', 1)
    return { ok: true, exists: true, folders, files, truncated, favorites: [...favorites].filter((p) => files.some((f) => f.path === p)) }
  }

  /** A file to send: its real path, size and how it is served. */
  async function file (rel) {
    const real = await resolveInside(rel)
    if (real === null) return { ok: false, status: 404, code: 'not-found' }
    let st
    try { st = await fs.stat(real) } catch (e) { return { ok: false, status: 404, code: 'not-found' } }
    if (!st.isFile()) return { ok: false, status: 404, code: 'not-found' }
    if (st.size > MAX_FILE) return { ok: false, status: 413, code: 'too-large' }
    return { ok: true, real, size: st.size, name: basename(real) }
  }

  /** Puts a file in or out of the favourites. Only a file that is there now can be added; taking one out always works. */
  async function favorite (rel, on) {
    if (partsOf(rel) === null) return { ok: false, status: 400, code: 'bad-path' }
    const list = await readFavorites()
    const has = list.includes(rel)
    if (on === true && !has) {
      const real = await resolveInside(rel)
      if (real === null) return { ok: false, status: 404, code: 'not-found' }
      if (list.length >= MAX_FAVORITES) return { ok: false, status: 409, code: 'too-many' }
      list.push(rel)
    } else if (on !== true && has) {
      list.splice(list.indexOf(rel), 1)
    } else {
      return { ok: true, favorites: list }
    }
    await fs.mkdir(join(home, 'kybernos', 'documents'), { recursive: true })
    const tmp = favFile + '.' + process.pid + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(list), 'utf8')
    await fs.rename(tmp, favFile)
    log(`favourites: ${list.length}`)
    return { ok: true, favorites: list }
  }

  return { root, list, file, favorite, relativeOf: (real) => relative(root, real) }
}
