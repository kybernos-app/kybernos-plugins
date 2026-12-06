// kybernos-documents, the disk half: what Kaby filed for the person in its knowledge folder (<DSH_HOME>/kybernos/kyby/knowledge, the folder `kaby_knowledge` reads),
// listed, read and kept in order by the person. The person can, from the page: add a file (into a folder, or into `Inbox` (INBOX) for Kaby to file with its tool `kaby_file`),
// make a folder, move or rename a file or a folder, put a file in the trash (and take it back, or empty the trash), star a file and put folders in the order they like.
// Nothing is ever written over another file: a taken name is numbered or refused. A deleted file goes to the trash (<DSH_HOME>/kybernos/documents/trash, outside the folder Kaby reads)
// and is only erased when the person empties it. The person's own state (favourites, folder order, the trash index) lives in <DSH_HOME>/kybernos/documents.
//
// Read-only and contained: every path the page sends is RELATIVE to the knowledge folder, refused when it climbs out (`..`, an absolute path, a NUL), when a part of it is
// hidden or a secret (`.env`, `*.key`, `*.pem`, `.credentials*`, as kybernos-knowledge skips them), and when its real path (symbolic links resolved) is not inside the folder.
// A symbolic link is never listed. The listing is bounded (depth, entries) so a huge folder cannot stall the page.
import { join, relative, resolve, sep, extname, basename, dirname } from 'node:path'
import { constants } from 'node:fs'
import { randomUUID } from 'node:crypto'

export const MAX_DEPTH = 4
export const MAX_ENTRIES = 5000
export const MAX_FILE = 20 * 1024 * 1024
export const MAX_FAVORITES = 500
export const INBOX = 'Inbox'
export const MAX_TRASH = 1000
export const MAX_SEARCH_HITS = 60
/** The files Kaby can read through `kaby_knowledge` (a copy of the extensions of kybernos-cloud/kyby-knowledge.mjs, compared by test). */
export const READABLE = new Set(['.md', '.markdown', '.txt', '.text', '.csv', '.tsv', '.json', '.log', '.yml', '.yaml', '.html', '.htm', '.pdf', '.docx'])
/** The plain-text files the page's search reads the inside of. */
const SEARCHABLE = new Set(['.md', '.markdown', '.txt', '.text', '.csv', '.tsv', '.json', '.log', '.yml', '.yaml'])
const BLOCKED_EXT = new Set(['.sh', '.bash', '.zsh', '.command', '.exe', '.bat', '.cmd', '.com', '.msi', '.app', '.dmg', '.pkg', '.scpt', '.jar', '.ps1', '.vbs'])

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

/** A file or folder name the person typed, made safe, or null when it cannot be one. */
export const cleanName = (raw) => {
  const name = String(raw ?? '').replace(/[\\/\0-\x1f]/gu, '-').replace(/\s+/gu, ' ').trim().slice(0, 120)
  if (name === '' || name === '.' || name === '..' || name.startsWith('.') || SECRET.test(name)) return null
  return name
}
const foldKeep = (s) => s.replace(/[\u00c0-\u024f]/gu, (c) => c.normalize('NFD')[0]).toLowerCase()
/** A numbered version of a taken name: « a.pdf » → « a (2).pdf ». */
const numbered = (name, i) => { const ext = extname(name); const stem = ext === '' ? name : name.slice(0, -ext.length); return i === 1 ? name : stem + ' (' + i + ')' + ext }

export function createDocsHost ({ fs, home, log = () => {} }) {
  const root = join(home, 'kybernos', 'kyby', 'knowledge')
  const stateDir = join(home, 'kybernos', 'documents')
  const favFile = join(stateDir, 'favorites.json')
  const orderFile = join(stateDir, 'order.json')
  const trashDir = join(stateDir, 'trash')
  const trashFile = join(stateDir, 'trash.json')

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

  // ── the person's own state: favourites, folder order, the trash index ──────────────────
  const readJson = async (file, fallback) => { try { return JSON.parse(await fs.readFile(file, 'utf8')) } catch (e) { return fallback } }
  const writeJson = async (file, value) => {
    await fs.mkdir(stateDir, { recursive: true })
    const tmp = file + '.' + process.pid + '.tmp'
    await fs.writeFile(tmp, JSON.stringify(value), 'utf8')
    await fs.rename(tmp, file)
  }
  const readOrder = async () => {
    const o = await readJson(orderFile, {})
    const out = {}
    if (o === null || typeof o !== 'object' || Array.isArray(o)) return out
    for (const [k, v] of Object.entries(o).slice(0, 500)) {
      if ((k === '' || partsOf(k) !== null) && Array.isArray(v)) out[k] = v.filter((n) => typeof n === 'string' && cleanName(n) === n).slice(0, 500)
    }
    return out
  }
  /** After a file or folder moved or was renamed from `from` to `to` (relative paths; `to` null when it is gone): the favourites and the folder order follow it. */
  const follow = async (from, to) => {
    const under = (p) => p === from || p.startsWith(from + '/')
    const swap = (p) => (to === null ? null : to + p.slice(from.length))
    const favs = await readFavorites()
    const nextFavs = favs.map((p) => (under(p) ? swap(p) : p)).filter((p) => p !== null)
    if (nextFavs.join('\n') !== favs.join('\n')) await writeJson(favFile, nextFavs)
    const order = await readOrder()
    const next = {}
    let changed = false
    for (const [k, names] of Object.entries(order)) {
      const key = k !== '' && under(k) ? swap(k) : k
      if (key === null) { changed = true; continue }
      if (key !== k) changed = true
      next[key] = names
    }
    const fromParent = from.includes('/') ? from.slice(0, from.lastIndexOf('/')) : ''
    const name = basename(from)
    if (next[fromParent] !== undefined && next[fromParent].includes(name)) {
      changed = true
      const toParent = to !== null && to.includes('/') ? to.slice(0, to.lastIndexOf('/')) : ''
      const i = next[fromParent].indexOf(name)
      if (to !== null && toParent === fromParent) next[fromParent][i] = basename(to)
      else next[fromParent].splice(i, 1)
    }
    if (changed) await writeJson(orderFile, next)
  }
  const readTrash = async () => {
    const t = await readJson(trashFile, [])
    return Array.isArray(t) ? t.filter((e) => e !== null && typeof e === 'object' && /^[0-9a-f-]{36}$/u.test(String(e.id)) && typeof e.name === 'string').slice(0, MAX_TRASH) : []
  }

  /** The real path of a folder of the knowledge folder (`''` is the folder itself, made when it is not there yet), or null. */
  const folderInside = async (rel, { make = false } = {}) => {
    if (rel === '') {
      if (make) await fs.mkdir(root, { recursive: true, mode: 0o700 })
      return await realRoot()
    }
    const real = await resolveInside(rel)
    if (real === null) return null
    try { return (await fs.stat(real)).isDirectory() ? real : null } catch (e) { return null }
  }
  /** `lstat` of a path, or null. */
  const lstatOf = async (p) => { try { return await fs.lstat(p) } catch (e) { return null } }
  /** How many levels of folders are under (and including) the folder at `real`: a bound for « can this folder go there ». */
  const heightOf = async (real, level = 1) => {
    let h = level
    if (level > MAX_DEPTH + 1) return h
    let entries
    try { entries = await fs.readdir(real, { withFileTypes: true }) } catch (e) { return h }
    for (const e of entries) if (e.isDirectory() && !e.isSymbolicLink() && !e.name.startsWith('.')) h = Math.max(h, await heightOf(join(real, e.name), level + 1))
    return h
  }
  const depthOf = (rel) => (rel === '' ? 0 : rel.split('/').length)
  /** Puts a file at `to` without ever replacing one: a hard link (fails when the name is taken), then the old name goes. */
  const placeFile = async (from, to) => {
    try {
      await fs.link(from, to)
      await fs.unlink(from)
      return true
    } catch (e) {
      if (e && e.code === 'EEXIST') return false
      if (await lstatOf(to) !== null) return false
      await fs.rename(from, to)
      return true
    }
  }

  /** Makes a folder `name` inside the folder `parent`. */
  async function mkdir (parent, rawName) {
    const name = cleanName(rawName)
    if (name === null) return { ok: false, status: 400, code: 'bad-name' }
    if (typeof parent !== 'string' || (parent !== '' && partsOf(parent) === null)) return { ok: false, status: 400, code: 'bad-path' }
    if (depthOf(parent) + 1 > MAX_DEPTH) return { ok: false, status: 409, code: 'too-deep' }
    const dir = await folderInside(parent, { make: parent === '' })
    if (dir === null) return { ok: false, status: 404, code: 'not-found' }
    try { await fs.mkdir(join(dir, name), { mode: 0o700 }) } catch (e) { return e && e.code === 'EEXIST' ? { ok: false, status: 409, code: 'exists' } : { ok: false, status: 500, code: 'write-failed' } }
    log('mkdir: ' + (parent === '' ? '' : parent + '/') + name)
    return { ok: true, path: parent === '' ? name : parent + '/' + name }
  }

  /** The thing at `rel` as `{ real, st }`, for a change: it must be a plain file or folder (never a link) and not the Inbox folder. */
  const target = async (rel) => {
    if (partsOf(rel) === null) return { err: { ok: false, status: 400, code: 'bad-path' } }
    if (rel === INBOX) return { err: { ok: false, status: 409, code: 'protected' } }
    const real = await resolveInside(rel)
    if (real === null) return { err: { ok: false, status: 404, code: 'not-found' } }
    const base = await realRoot()
    const st = await lstatOf(join(base, ...rel.split('/')))
    if (st === null || st.isSymbolicLink() || !(st.isFile() || st.isDirectory())) return { err: { ok: false, status: 404, code: 'not-found' } }
    return { real, st, base }
  }

  /** Moves a file or a folder into the folder `to` (`''` is the top). A file whose name is taken there is numbered; a folder whose name is taken is refused. */
  async function move (rel, to) {
    const t = await target(rel)
    if (t.err) return t.err
    if (typeof to !== 'string' || (to !== '' && partsOf(to) === null)) return { ok: false, status: 400, code: 'bad-path' }
    const dir = await folderInside(to)
    if (dir === null) return { ok: false, status: 404, code: 'not-found' }
    const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    if (parent === to) return { ok: true, path: rel, same: true }
    const name = basename(rel)
    if (t.st.isDirectory()) {
      if (to === rel || to.startsWith(rel + '/')) return { ok: false, status: 409, code: 'into-itself' }
      if (depthOf(to) + await heightOf(t.real) > MAX_DEPTH) return { ok: false, status: 409, code: 'too-deep' }
      const dest = join(dir, name)
      if (await lstatOf(dest) !== null) return { ok: false, status: 409, code: 'exists' }
      await fs.rename(t.real, dest)
      const path = to === '' ? name : to + '/' + name
      await follow(rel, path)
      log('move: ' + rel + ' → ' + path)
      return { ok: true, path }
    }
    for (let i = 1; i < 1000; i += 1) {
      const candidate = numbered(name, i)
      if (await placeFile(t.real, join(dir, candidate))) {
        const path = to === '' ? candidate : to + '/' + candidate
        await follow(rel, path)
        log('move: ' + rel + ' → ' + path)
        return { ok: true, path }
      }
    }
    return { ok: false, status: 409, code: 'too-many' }
  }

  /** Renames a file or a folder in its own folder; a taken name is refused (the person chose it), a program or a script name too. */
  async function rename (rel, rawName) {
    const t = await target(rel)
    if (t.err) return t.err
    const name = cleanName(rawName)
    if (name === null) return { ok: false, status: 400, code: 'bad-name' }
    if (t.st.isFile() && BLOCKED_EXT.has(extname(name).toLowerCase())) return { ok: false, status: 415, code: 'not-allowed' }
    const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : ''
    const path = parent === '' ? name : parent + '/' + name
    if (path === rel) return { ok: true, path, same: true }
    const dest = join(dirname(t.real), name)
    const there = await lstatOf(dest)
    const sameThing = there !== null && there.ino === t.st.ino && there.dev === t.st.dev
    if (there !== null && !sameThing) return { ok: false, status: 409, code: 'exists' }
    if (sameThing) await fs.rename(t.real, dest)
    else if (t.st.isDirectory()) await fs.rename(t.real, dest)
    else if (!await placeFile(t.real, dest)) return { ok: false, status: 409, code: 'exists' }
    await follow(rel, path)
    log('rename: ' + rel + ' → ' + path)
    return { ok: true, path }
  }

  /** Puts a file in the trash (kept outside the folder Kaby reads, until the person empties it); an empty folder is removed; a folder with something in it is refused. */
  async function trash (rel) {
    const t = await target(rel)
    if (t.err) return t.err
    if (t.st.isDirectory()) {
      let left
      try { left = await fs.readdir(t.real) } catch (e) { return { ok: false, status: 500, code: 'write-failed' } }
      if (left.length > 0) return { ok: false, status: 409, code: 'not-empty' }
      await fs.rmdir(t.real)
      await follow(rel, null)
      log('rmdir: ' + rel)
      return { ok: true, removed: 'folder' }
    }
    const list = await readTrash()
    if (list.length >= MAX_TRASH) return { ok: false, status: 409, code: 'trash-full' }
    const id = randomUUID()
    await fs.mkdir(join(trashDir, id), { recursive: true, mode: 0o700 })
    const name = basename(rel)
    const dest = join(trashDir, id, name)
    try { await fs.rename(t.real, dest) } catch (e) {
      try { await fs.copyFile(t.real, dest, constants.COPYFILE_EXCL); await fs.unlink(t.real) } catch (err) { await fs.rm(join(trashDir, id), { recursive: true, force: true }); return { ok: false, status: 500, code: 'write-failed' } }
    }
    list.push({ id, name, from: rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '', at: new Date().toISOString(), size: t.st.size })
    await writeJson(trashFile, list)
    await follow(rel, null)
    log('trash: ' + rel)
    return { ok: true, id }
  }

  async function trashList () {
    const out = []
    for (const e of await readTrash()) {
      const st = await lstatOf(join(trashDir, e.id, e.name))
      if (st !== null && st.isFile()) out.push({ id: e.id, name: e.name, from: typeof e.from === 'string' ? e.from : '', at: e.at, size: st.size, kind: kindOf(e.name) })
    }
    return { ok: true, items: out.reverse() }
  }

  /** Takes a file back from the trash into the folder it came from (Inbox when that folder is gone), under a free name. */
  async function restore (id) {
    const list = await readTrash()
    const e = list.find((x) => x.id === id)
    if (e === undefined) return { ok: false, status: 404, code: 'not-found' }
    const src = join(trashDir, e.id, e.name)
    if (await lstatOf(src) === null) { await writeJson(trashFile, list.filter((x) => x.id !== id)); return { ok: false, status: 404, code: 'not-found' } }
    let to = typeof e.from === 'string' && (e.from === '' || partsOf(e.from) !== null) ? e.from : INBOX
    let dir = await folderInside(to, { make: to === '' })
    if (dir === null) { to = INBOX; await fs.mkdir(root, { recursive: true, mode: 0o700 }); const base = await realRoot(); dir = join(base, INBOX); if (await lstatOf(dir) === null) await fs.mkdir(dir, { mode: 0o700 }) }
    for (let i = 1; i < 1000; i += 1) {
      const candidate = numbered(e.name, i)
      if (await placeFile(src, join(dir, candidate))) {
        await fs.rm(join(trashDir, e.id), { recursive: true, force: true })
        await writeJson(trashFile, list.filter((x) => x.id !== id))
        log('restore: ' + candidate)
        return { ok: true, path: to === '' ? candidate : to + '/' + candidate, folder: to }
      }
    }
    return { ok: false, status: 409, code: 'too-many' }
  }

  /** Erases what is in the trash for good (the only place a file of the person is ever deleted). */
  async function emptyTrash () {
    const list = await readTrash()
    for (const e of list) await fs.rm(join(trashDir, e.id), { recursive: true, force: true })
    await writeJson(trashFile, [])
    log('trash emptied: ' + list.length)
    return { ok: true, erased: list.length }
  }

  /** Puts the folders of `parent` in the order the person chose (names that are not folders there are dropped, the others keep their place after). */
  async function setOrder (parent, names) {
    if (typeof parent !== 'string' || (parent !== '' && partsOf(parent) === null) || !Array.isArray(names) || names.length > 500) return { ok: false, status: 400, code: 'bad-body' }
    const dir = await folderInside(parent)
    if (dir === null) return { ok: false, status: 404, code: 'not-found' }
    let there
    try { there = (await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory() && !e.isSymbolicLink()).map((e) => e.name) } catch (e) { return { ok: false, status: 500, code: 'write-failed' } }
    const kept = names.filter((n, i) => typeof n === 'string' && there.includes(n) && names.indexOf(n) === i)
    const order = await readOrder()
    order[parent] = kept
    await writeJson(orderFile, order)
    return { ok: true, order }
  }

  /** The files whose text holds every word of `query` (plain-text files only, bounded), each with the words around the first one. */
  async function search (query) {
    const words = foldKeep(String(query ?? '')).split(/\s+/u).filter(Boolean).slice(0, 6)
    if (words.length === 0 || words.join(' ').length > 100) return { ok: true, hits: [] }
    const data = await list()
    const hits = []
    const started = Date.now()
    let read = 0
    for (const f of data.files) {
      if (hits.length >= MAX_SEARCH_HITS || read > 16 * 1024 * 1024 || Date.now() - started > 3000) break
      if (!SEARCHABLE.has(extname(f.name).toLowerCase()) || f.size > 1024 * 1024) continue
      let text
      try { text = await fs.readFile(join(await realRoot(), ...f.path.split('/')), 'utf8') } catch (e) { continue }
      read += text.length
      const folded = foldKeep(text)
      if (folded.length !== text.length || !words.every((w) => folded.includes(w))) continue
      const at = folded.indexOf(words[0])
      const from = Math.max(0, at - 36)
      const flat = (s) => s.replace(/\s+/gu, ' ')
      hits.push({ path: f.path, before: (from > 0 ? '… ' : '') + flat(text.slice(from, at)), match: text.slice(at, at + words[0].length), after: flat(text.slice(at + words[0].length, at + words[0].length + 70)) + (at + words[0].length + 70 < text.length ? ' …' : '') })
    }
    return { ok: true, hits }
  }
  /** Every folder and file under the root, up to MAX_DEPTH levels and MAX_ENTRIES entries; `truncated` says when the bound was met. */
  async function list () {
    const base = await realRoot()
    const favorites = new Set(await readFavorites())
    if (base === null) return { ok: true, exists: false, folders: [], files: [], truncated: false, favorites: [], order: {} }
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
          files.push({ path: childRel, name: e.name, parent: rel, size: st.size, mtime: st.mtime.toISOString(), kind: kindOf(e.name), favorite: favorites.has(childRel), readable: READABLE.has(extname(e.name).toLowerCase()) })
        }
      }
    }
    await walk(base, '', 0)
    return { ok: true, exists: true, folders, files, truncated, favorites: [...favorites].filter((p) => files.some((f) => f.path === p)), order: await readOrder() }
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
    await writeJson(favFile, list)
    log(`favourites: ${list.length}`)
    return { ok: true, favorites: list }
  }

  /** Puts a file the person sent into the folder `folder` (INBOX when none is given): a clean name, a taken name numbered, never over another file. `bytes` is a Buffer. */
  async function upload (rawName, bytes, folder = INBOX) {
    const name = cleanName(rawName)
    if (name === null) return { ok: false, status: 400, code: 'bad-name' }
    if (BLOCKED_EXT.has(extname(name).toLowerCase())) return { ok: false, status: 415, code: 'not-allowed' }
    if (!Buffer.isBuffer(bytes) || bytes.length === 0) return { ok: false, status: 400, code: 'empty' }
    if (bytes.length > MAX_FILE) return { ok: false, status: 413, code: 'too-large' }
    if (typeof folder !== 'string' || (folder !== '' && partsOf(folder) === null)) return { ok: false, status: 400, code: 'bad-path' }
    await fs.mkdir(root, { recursive: true, mode: 0o700 })
    const realBase = await fs.realpath(root)
    let dir
    if (folder === INBOX) {
      dir = join(realBase, INBOX)
      const st = await lstatOf(dir)
      if (st === null) await fs.mkdir(dir, { mode: 0o700 })
      else if (st.isSymbolicLink() || !st.isDirectory()) return { ok: false, status: 409, code: 'inbox-blocked' }
    } else {
      dir = await folderInside(folder)
      if (dir === null) return { ok: false, status: 404, code: 'not-found' }
    }
    for (let i = 1; i < 1000; i += 1) {
      const candidate = numbered(name, i)
      try {
        await fs.writeFile(join(dir, candidate), bytes, { flag: constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, mode: 0o600 })
        const rel = (folder === '' ? '' : folder + '/') + candidate
        log('upload: ' + rel)
        return { ok: true, path: rel, folder }
      } catch (e) {
        if (e && e.code === 'EEXIST') continue
        return { ok: false, status: 500, code: 'write-failed' }
      }
    }
    return { ok: false, status: 409, code: 'too-many' }
  }

  return { root, list, file, favorite, upload, mkdir, move, rename, trash, trashList, restore, emptyTrash, setOrder, search, relativeOf: (real) => relative(root, real) }
}
