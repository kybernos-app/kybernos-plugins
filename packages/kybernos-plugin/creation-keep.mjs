// What Kybernos keeps of a creation (a file an agent made in a workspace): its former versions, and a trash.
//
//  - Stored PRIVATELY on this machine, under <DSH home>/kybernos/creations/ (0700): `versions/<key>/` holds the copies of one file, `trash/<id>/` the files taken away. `index.json` names them.
//  - A version is a copy of the file as it was found. Nothing watches the disk: `note(files)` is given the list the Creations page reads, at most once a minute, and copies what changed since. So a
//    file changed twice between two readings has one version, and the first one is the file as it was when it was first seen.
//  - The disk is not filled: a copy shares its blocks with the file where the disk can do it (APFS, Btrfs), a file over MAX_FILE is not copied, KEEP versions stay for each file, and all together never go
//    past MAX_ALL: the oldest go first, the latest version of a file last.
//  - Only the kinds a person reads are copied. Scripts and settings are not: a key may sit in them.
//  - WHO may touch which path is decided by the caller (index.js, `cheminAutorise`). This file only refuses what is not a plain file. A broken index fails CLOSED: nothing is written over it.
import { createHash, randomUUID } from 'node:crypto'
import { constants, promises as fs } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'

export const KEEP = 20
export const MAX_FILE = 5 * 1024 * 1024
export const MAX_ALL = 200 * 1024 * 1024
export const EVERY_MS = 60000
/** A file nobody touched for this long has no first version: a new computer would otherwise copy years of files at once. */
export const FRESH_MS = 30 * 86400000
const KINDS = new Set(['.html', '.htm', '.md', '.markdown', '.txt', '.csv', '.docx', '.xlsx', '.pptx', '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.deck', '.cards', '.quiz', '.resume', '.fiche', '.engine'])
export const keepsVersions = (name) => /\.miniapp\.json$/i.test(String(name)) || KINDS.has(extname(String(name)).toLowerCase())

const ID = /^[0-9a-f-]{36}$/
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export function createCreationKeep ({ home, now = Date.now, log = () => {} }) {
  const root = join(home, 'kybernos', 'creations')
  const file = join(root, 'index.json')
  const keyOf = (path) => createHash('sha256').update(path).digest('hex').slice(0, 32)
  const vFile = (path, id) => join(root, 'versions', keyOf(path), id + extname(path).toLowerCase())
  const tDir = (id) => join(root, 'trash', id)
  let last = 0

  // One change at a time: a version copied while the file goes to the trash would come back to life in the index.
  let turn = Promise.resolve()
  const alone = (f) => { const r = turn.then(f, f); turn = r.catch(() => {}); return r }

  /** The index, or `null` when it is there and cannot be read. */
  async function read () {
    let text
    try { text = await fs.readFile(file, 'utf8') } catch (e) { return e && e.code === 'ENOENT' ? { v: 1, files: {}, trash: [] } : null }
    try {
      const j = JSON.parse(text)
      return plain(j) && plain(j.files) && Array.isArray(j.trash) ? j : null
    } catch { return null }
  }
  async function write (ix) {
    await fs.mkdir(root, { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID().slice(0, 8)
    await fs.writeFile(tmp, JSON.stringify(ix), { mode: 0o600 })
    await fs.rename(tmp, file)
  }
  const statOf = async (path) => { try { const st = await fs.lstat(path); return st.isFile() ? st : null } catch { return null } }
  const copy = (from, to) => fs.copyFile(from, to, constants.COPYFILE_FICLONE)
  /** Moves a file, also from one disk to another. */
  async function move (from, to) {
    try { await fs.rename(from, to) } catch (e) {
      if (!e || e.code !== 'EXDEV') throw e
      await copy(from, to)
      await fs.unlink(from)
    }
  }
  /** `path`, or the first « name-2.ext » that is free. */
  async function freeName (path) {
    const ext = extname(path)
    const stem = path.slice(0, path.length - ext.length)
    for (let n = 1; n <= 50; n += 1) {
      const p = n === 1 ? path : stem + '-' + n + ext
      try { await fs.lstat(p) } catch (e) { if (e && e.code === 'ENOENT') return p; throw e }
    }
    return null
  }
  const drop = (path, v) => fs.rm(vFile(path, v.id), { force: true }).catch(() => {})

  /** Copies `path` when it is not its latest version. True when the index changed. */
  async function snap (ix, path, st, why) {
    const l = Array.isArray(ix.files[path]) ? ix.files[path] : []
    const top = l[l.length - 1]
    if (top !== undefined && top.mtime === st.mtimeMs && top.size === st.size) return false
    if (st.size > MAX_FILE || !keepsVersions(path)) return false
    const v = { id: randomUUID(), n: top === undefined ? 1 : top.n + 1, at: st.mtimeMs, mtime: st.mtimeMs, size: st.size }
    if (why !== undefined) v.from = why
    await fs.mkdir(dirname(vFile(path, v.id)), { recursive: true, mode: 0o700 })
    await copy(path, vFile(path, v.id))
    l.push(v)
    while (l.length > KEEP) await drop(path, l.shift())
    ix.files[path] = l
    return true
  }
  async function fit (ix) {
    const all = Object.entries(ix.files).flatMap(([path, l]) => l.map((v, i) => ({ path, v, top: i === l.length - 1 })))
    let sum = all.reduce((a, x) => a + x.v.size, 0)
    if (sum <= MAX_ALL) return
    for (const x of all.sort((a, b) => a.top - b.top || a.v.at - b.v.at)) {
      if (sum <= MAX_ALL) break
      await drop(x.path, x.v)
      ix.files[x.path] = ix.files[x.path].filter((v) => v !== x.v)
      if (ix.files[x.path].length === 0) delete ix.files[x.path]
      sum -= x.v.size
    }
  }

  /** What the page has just listed: `[{ path, name, mtimeMs, size }]`. Copies what is new or changed; never throws. */
  function note (files) {
    if (now() - last < EVERY_MS || !Array.isArray(files)) return Promise.resolve(0)
    last = now()
    return alone(async () => {
      const ix = await read()
      if (ix === null) return 0
      let n = 0
      for (const f of files) {
        if (!plain(f) || typeof f.path !== 'string' || !keepsVersions(f.path) || !(f.size <= MAX_FILE)) continue
        const l = ix.files[f.path]
        if (l === undefined ? !(f.mtimeMs > now() - FRESH_MS) : l[l.length - 1].mtime === f.mtimeMs) continue
        const st = await statOf(f.path)
        try { if (st !== null && await snap(ix, f.path, st)) n += 1 } catch (e) { log('version not kept: ' + (e && e.code ? e.code : e)) }
      }
      if (n > 0) { await fit(ix); await write(ix) }
      return n
    }).catch((e) => { log('versions: ' + (e && e.message ? e.message : e)); return 0 })
  }

  /** The versions of one file, the latest first. `shown` is the one the file holds now: what it holds is kept first, so looking at them is enough to start. */
  const versions = (path) => alone(async () => {
    const st = await statOf(path)
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    try { if (st !== null && await snap(ix, path, st)) { await fit(ix); await write(ix) } } catch (e) { log('version not kept: ' + (e && e.code ? e.code : e)) }
    const l = Array.isArray(ix.files[path]) ? ix.files[path] : []
    return { ok: true, kept: keepsVersions(path) && (st === null || st.size <= MAX_FILE), max: KEEP, versions: l.map((v) => ({ id: v.id, n: v.n, at: v.at, size: v.size, from: typeof v.from === 'number' ? v.from : 0, shown: st !== null && v.mtime === st.mtimeMs && v.size === st.size })).reverse() }
  })

  /** Puts a former version back in the file. What the file holds now is kept first, so this can be undone the same way. */
  const back = (path, id) => alone(async () => {
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    const v = (ix.files[path] || []).find((x) => x.id === id)
    const st = await statOf(path)
    if (v === undefined || st === null) return { ok: false, error: 'not-found' }
    await snap(ix, path, st)
    const tmp = join(dirname(path), '.' + basename(path) + '.' + randomUUID().slice(0, 8))
    try { await copy(vFile(path, id), tmp); await fs.chmod(tmp, st.mode & 0o777); await fs.rename(tmp, path) } catch (e) { await fs.rm(tmp, { force: true }); throw e }
    await snap(ix, path, await fs.lstat(path), v.n)
    await fit(ix)
    await write(ix)
    return { ok: true }
  }).catch(() => ({ ok: false, error: 'failed' }))

  /** The file changed its name: its versions follow. */
  const renamed = (from, to) => alone(async () => {
    const ix = await read()
    if (ix === null || ix.files[from] === undefined || ix.files[to] !== undefined) return
    if (extname(from).toLowerCase() !== extname(to).toLowerCase()) return
    await fs.rename(join(root, 'versions', keyOf(from)), join(root, 'versions', keyOf(to)))
    ix.files[to] = ix.files[from]
    delete ix.files[from]
    await write(ix)
  }).catch((e) => { log('versions not moved: ' + (e && e.code ? e.code : e)) })

  /** Takes a file away. `where` is the words of the page (its workspace), given back with the list. */
  const trash = (path, where = '') => alone(async () => {
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    const st = await statOf(path)
    if (st === null) return { ok: false, error: 'not-found' }
    const id = randomUUID()
    const name = basename(path)
    await fs.mkdir(tDir(id), { recursive: true, mode: 0o700 })
    // The index first: a stop in between leaves a line without a file, which the list hides, never a file nobody knows of.
    ix.trash.push({ id, name, path, where: String(where).slice(0, 120), at: now(), size: st.size })
    await write(ix)
    try { await move(path, join(tDir(id), name)) } catch (e) {
      ix.trash.pop()
      await write(ix)
      await fs.rm(tDir(id), { recursive: true, force: true })
      return { ok: false, error: 'refused' }
    }
    return { ok: true, id }
  }).catch(() => ({ ok: false, error: 'failed' }))

  async function list () {
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    const out = []
    for (const t of ix.trash) if (await statOf(join(tDir(t.id), t.name)) !== null) out.push({ id: t.id, name: t.name, path: t.path, where: t.where, at: t.at, size: t.size })
    return { ok: true, items: out.reverse() }
  }

  /** Back where it was; next to it when the name is taken since. `may(path)` says whether the place is still one of the person's. */
  const restore = (id, may = async () => true) => alone(async () => {
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    const t = ID.test(String(id)) ? ix.trash.find((x) => x.id === id) : undefined
    if (t === undefined || basename(t.name) !== t.name || await statOf(join(tDir(id), t.name)) === null) return { ok: false, error: 'not-found' }
    if (await may(dirname(t.path)) !== true) return { ok: false, error: 'folder-missing' }
    const to = await freeName(t.path)
    if (to === null) return { ok: false, error: 'refused' }
    await move(join(tDir(id), t.name), to)
    ix.trash = ix.trash.filter((x) => x.id !== id)
    await write(ix)
    await fs.rm(tDir(id), { recursive: true, force: true })
    return { ok: true, path: to, name: basename(to) }
  }).catch(() => ({ ok: false, error: 'failed' }))

  /** Deletes for good what the trash holds, and the versions of those files when nothing stands at their place. */
  const empty = () => alone(async () => {
    const ix = await read()
    if (ix === null) return { ok: false, error: 'store-unreadable' }
    const gone = ix.trash
    ix.trash = []
    for (const t of gone) if (ix.files[t.path] !== undefined && await statOf(t.path) === null) { delete ix.files[t.path]; await fs.rm(join(root, 'versions', keyOf(t.path)), { recursive: true, force: true }) }
    await write(ix)
    await fs.rm(join(root, 'trash'), { recursive: true, force: true })
    return { ok: true, erased: gone.length }
  }).catch(() => ({ ok: false, error: 'failed' }))

  return { note, versions, back, renamed, trash, list, restore, empty }
}
