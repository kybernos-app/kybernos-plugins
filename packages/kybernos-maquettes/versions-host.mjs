// Versions of a commented maquette: a copy of the folder's top-level files at each pass of Kaby (the end of a turn of the chat the folder
// belongs to, when a file changed), at each save of the editor, and when the person sends comments after changing the page by hand (that
// in-between state is what Kaby receives). « Go back » copies an old version back and records it as a NEW version: nothing is ever deleted
// by it. After each new version the comments are moved to their element on the new page (comments-lib.mjs `reanchor`), or marked lost.
//
// Store: <DSH home>/kybernos/kybernos-maquettes/versions/<folderId>/v<n>/ (the copies) and versions.json ({ versions: [{ n, at, by, label,
// files: { name: sha1 } }] }). Versions start with the folder's first comment (or the click that links it to a chat); a folder nobody
// comments on gets none. At most MAX_KEPT copies are kept: older copies are removed (their line stays, marked pruned).
import { join, extname } from 'node:path'
import { createHash } from 'node:crypto'
import { reanchor, diffPages } from './comments-lib.mjs'

export const MAX_KEPT = 60
export const MAX_FILE = 5 * 1024 * 1024
export const MAX_TOTAL = 30 * 1024 * 1024
const KEPT = new Set(['.html', '.htm', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.md', '.xml'])
const NAME = /^[A-Za-z0-9_][\w.-]{0,99}$/
const PAGE = /^[A-Za-z0-9_][\w.-]{0,99}\.html?$/
const BY = ['init', 'kaby', 'me', 'restore']
const sha1 = (buf) => createHash('sha1').update(buf).digest('hex')
const fail = (status, code, why) => ({ ok: false, status, code, why })

export function createVersions ({ fs, home, host, log = () => {}, now = Date.now }) {
  const state = join(home, 'kybernos', 'kybernos-maquettes', 'versions')
  const dirOf = (id) => join(state, id)
  const metaOf = (id) => join(dirOf(id), 'versions.json')
  let comments = null // set by `attach`: the threads are rewritten after a new version
  const locks = new Map()
  const locked = (key, run) => {
    const prev = locks.get(key) || Promise.resolve()
    const next = prev.catch(() => {}).then(run)
    locks.set(key, next.catch(() => {}))
    return next
  }
  const readMeta = async (id) => { try { const j = JSON.parse(await fs.readFile(metaOf(id), 'utf8')); return Array.isArray(j.versions) ? j : { versions: [] } } catch (e) { return { versions: [] } } }
  const writeMeta = async (id, meta) => { await fs.mkdir(dirOf(id), { recursive: true }); const tmp = metaOf(id) + '.ky-tmp'; await fs.writeFile(tmp, JSON.stringify(meta, null, 1)); await fs.rename(tmp, metaOf(id)) }

  /** The files a version keeps: the folder's top-level text files (pages, styles, scripts, data), never a hidden one, within the size caps. */
  async function filesOf (dir) {
    const out = {}
    let total = 0
    let names = []
    try { names = (await fs.readdir(dir)).sort() } catch (e) { return out }
    for (const n of names) {
      if (!NAME.test(n) || !KEPT.has(extname(n).toLowerCase())) continue
      try {
        const st = await fs.stat(join(dir, n))
        if (!st.isFile() || st.size > MAX_FILE || total + st.size > MAX_TOTAL) continue
        out[n] = await fs.readFile(join(dir, n))
        total += st.size
      } catch (e) { /* unreadable: left out */ }
    }
    return out
  }
  const hashes = (files) => Object.fromEntries(Object.entries(files).map(([n, b]) => [n, sha1(b)]))
  const same = (a, b) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every((k) => a[k] === b[k]) }

  async function list (id) {
    const meta = await readMeta(id)
    return meta.versions.map((v) => ({ n: v.n, at: v.at, by: v.by, label: v.label || '', pages: Object.keys(v.files || {}).filter((n) => PAGE.test(n)), pruned: v.pruned === true }))
  }

  /** The page of a version, as text (or null). */
  async function pageAt (id, n, page) {
    if (!PAGE.test(String(page))) return null
    try { return await fs.readFile(join(dirOf(id), 'v' + Number(n), page), 'utf8') } catch (e) { return null }
  }

  /** Move every open thread to its element on version `to` (threads of `data`, changed in place). True when something changed. */
  async function moveThreads (id, data, from, to, files) {
    let changed = false
    for (const t of Array.isArray(data.threads) ? data.threads : []) {
      if (t.status === 'resolved' || t.status === 'lost' || !t.anchor) continue
      if (Number(t.anchor.version) === to) continue
      const before = await pageAt(id, t.anchor.version || from, t.page)
      const after = files[t.page] ? files[t.page].toString('utf8') : null
      if (after === null) { t.lostFrom = t.status; t.status = 'lost'; changed = true; continue }
      if (before === null) { t.anchor.version = to; changed = true; continue }
      const r = reanchor(t.anchor, before, after)
      // An element Kaby removed while answering « applied » in this pass was removed as asked: the comment stays applied, with no place.
      if (r === null && t.status === 'applied' && t.pendingApply) { t.anchor.kyId = null; t.anchor.gone = true } else if (r === null) { t.lostFrom = t.status; t.status = 'lost' } else { t.anchor.kyId = r.kyId; t.anchor.how = r.how }
      t.anchor.version = to
      changed = true
    }
    return changed
  }

  /**
   * A new version when the folder's files differ from the last one. `by`: init, kaby, me or restore. `onlyIfStarted`: only for a folder
   * that has versions already (a save of the editor). `data`: the comment file to rewrite in place, when the caller holds its lock.
   * Answers `{ n, created }`, or null (no folder, or not started).
   */
  async function snapshot (id, by, { onlyIfStarted = false, data = null, label = '' } = {}) {
    // The threads are moved AFTER the versions' lock is let go: a send holds the comments' lock and waits for this one, so taking the
    // comments' lock from inside here could wait forever.
    const r = await locked(id, async () => {
      const f = await host.folder(id)
      if (!f) return null
      const meta = await readMeta(id)
      if (onlyIfStarted && meta.versions.length === 0) return null
      const files = await filesOf(f.dir)
      const h = hashes(files)
      const last = meta.versions[meta.versions.length - 1]
      if (last && same(last.files || {}, h)) return { n: last.n, created: false }
      const n = (last ? last.n : 0) + 1
      const vdir = join(dirOf(id), 'v' + n)
      await fs.rm(vdir, { recursive: true, force: true }).catch(() => {})
      await fs.mkdir(vdir, { recursive: true })
      for (const [name, buf] of Object.entries(files)) await fs.writeFile(join(vdir, name), buf)
      meta.versions.push({ n, at: now(), by: BY.includes(by) ? by : 'me', label: String(label).slice(0, 60), files: h })
      const kept = meta.versions.filter((v) => !v.pruned)
      for (const old of kept.slice(0, Math.max(0, kept.length - MAX_KEPT))) {
        if (old.n === 1) continue // the first state stays: it is what « the original » means
        await fs.rm(join(dirOf(id), 'v' + old.n), { recursive: true, force: true }).catch(() => {})
        old.pruned = true
      }
      await writeMeta(id, meta)
      log(`version v${n} of ${id} (${by})`)
      if (last && data) await moveThreads(id, data, last.n, n, files)
      return { n, created: true, move: last && !data ? [last.n, files] : null }
    })
    if (r && r.move && comments) await comments.rewrite(id, (d) => moveThreads(id, d, r.move[0], r.n, r.move[1]))
    return r === null ? null : { n: r.n, created: r.created }
  }

  /** The first version of a folder (its state when comments start on it). */
  async function baseline (id) {
    const meta = await readMeta(id)
    if (meta.versions.length) { const last = meta.versions[meta.versions.length - 1]; return { n: last.n, created: false } }
    return snapshot(id, 'init')
  }

  /** The end of a turn of the chat the folder belongs to: a version if Kaby changed the files, and the comments she marked applied get it. */
  async function afterTurn (id, sessionId) {
    if ((await readMeta(id)).versions.length === 0) return null
    const v = await snapshot(id, 'kaby')
    if (v && comments) {
      await comments.rewrite(id, async (d) => {
        let changed = false
        for (const t of d.threads || []) {
          if (t.pendingApply !== String(sessionId)) continue
          if (v.created && t.status === 'applied') t.appliedIn = v.n
          delete t.pendingApply
          changed = true
        }
        return changed
      })
    }
    return v
  }

  /** Which elements version `to` changed on a page, compared with version `from` (by default the one before). */
  async function diff (id, to, page, from) {
    const meta = await readMeta(id)
    const t = meta.versions.find((v) => v.n === Number(to))
    if (!t) return fail(404, 'no-version', 'This version does not exist.')
    const f = from === undefined || from === null ? meta.versions.filter((v) => v.n < t.n && !v.pruned).pop() : meta.versions.find((v) => v.n === Number(from))
    if (!f) return { ok: true, from: null, to: t.n, page, changed: [], removed: 0, total: 0, first: true }
    const a = await pageAt(id, f.n, page), b = await pageAt(id, t.n, page)
    if (a === null || b === null) return fail(404, 'no-page', 'This page is not in both versions.')
    return { ok: true, from: f.n, to: t.n, page, ...diffPages(a, b) }
  }

  /** « Go back to vN »: its files are written over the folder's, then recorded as a new version. Nothing is deleted. */
  async function restore (id, n) {
    const meta = await readMeta(id)
    const v = meta.versions.find((x) => x.n === Number(n))
    if (!v || v.pruned) return fail(404, 'no-version', 'This version is not kept any more.')
    const f = await host.folder(id)
    if (!f) return fail(404, 'unknown', 'This folder is not registered.')
    const files = await filesOf(join(dirOf(id), 'v' + v.n))
    await host.locked(id, async () => {
      for (const [name, buf] of Object.entries(files)) { const abs = join(f.dir, name); await fs.writeFile(abs + '.ky-tmp', buf); await fs.rename(abs + '.ky-tmp', abs) }
    })
    const r = await snapshot(id, 'restore', { label: '= v' + v.n })
    return { ok: true, from: v.n, n: r ? r.n : v.n, created: r ? r.created : false }
  }

  /** A read-only token on a version, for the frame. */
  async function open (id, n, page, lang) {
    const meta = await readMeta(id)
    const v = meta.versions.find((x) => x.n === Number(n))
    if (!v || v.pruned) return fail(404, 'no-version', 'This version is not kept any more.')
    return host.openVersion(id, join(dirOf(id), 'v' + v.n), v.n, page, lang)
  }

  /**
   * Where each thread's element is on the page as it is NOW: the anchors hold ids of the last version, and the page may have changed
   * since (Kaby in the middle of a turn, the person in another editor). Answers threads with `kyNow` (null when it cannot be found).
   */
  async function live (id, threads) {
    const f = await host.folder(id)
    const meta = await readMeta(id)
    const last = meta.versions[meta.versions.length - 1]
    if (!f || !last) return threads.map((t) => ({ ...t, kyNow: t.anchor ? t.anchor.kyId : null }))
    const cache = new Map()
    const nowText = async (page) => { if (!cache.has(page)) { try { cache.set(page, await fs.readFile(join(f.dir, page), 'utf8')) } catch (e) { cache.set(page, null) } } return cache.get(page) }
    const out = []
    for (const t of threads) {
      const a = t.anchor
      if (!a || t.status === 'lost') { out.push({ ...t, kyNow: null }); continue }
      const cur = await nowText(t.page)
      const then = await pageAt(id, a.version || last.n, t.page)
      if (cur === null || then === null || cur === then) { out.push({ ...t, kyNow: a.kyId }); continue }
      const r = reanchor(a, then, cur)
      out.push({ ...t, kyNow: r ? r.kyId : null })
    }
    return out
  }

  const attach = (c) => { comments = c }
  return { list, baseline, snapshot, afterTurn, diff, restore, open, live, pageAt, attach, dirOf }
}

