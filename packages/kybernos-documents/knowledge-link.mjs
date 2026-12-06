// The link between the Documents page and the Knowledge Base plugin (kybernos-knowledge), when that plugin is on.
// Linking registers the knowledge folder as one collection of the index, so that Kaby's `knowledge_search` can find a passage inside a PDF or a Word
// file, with its citation. Nothing is linked unless the person asks (a switch on the page), nothing is copied (the index lives in the Knowledge Base's own
// folder), and the files are never touched. Without the plugin the page shows no switch at all. Every call is caught: a failure here never reaches a route.
import { mkdirSync, realpathSync } from 'node:fs'

export const COLLECTION_NAME = 'Documents'
export const SEAM_KEY = Symbol.for('kybernos.knowledge')
const REINDEX_AFTER_MS = 5000

const realOf = (p) => { try { return realpathSync(p) } catch (e) { return null } }

/**
 * @param {{ root: string, seam?: () => any, wait?: number, log?: (m: string) => void }} o
 */
export function createKnowledgeLink ({ root, seam = () => globalThis[SEAM_KEY], wait = REINDEX_AFTER_MS, log = () => {} }) {
  let timer = null
  const usable = () => {
    try {
      const s = seam()
      return s && typeof s.listCollections === 'function' && typeof s.addCollection === 'function' && typeof s.indexCollection === 'function' && typeof s.removeCollection === 'function' ? s : null
    } catch (e) { return null }
  }
  const mine = (s) => {
    const real = realOf(root)
    if (real === null) return null
    try { return s.listCollections().find((c) => c && c.rootPath === real) || null } catch (e) { return null }
  }
  const view = (c) => ({ docs: Number(c.docCount) || 0, chunks: Number(c.chunkCount) || 0, at: Number(c.lastIndexedAt) || 0 })

  /** { available, linked, docs, chunks, at }: `available` is false when the Knowledge Base plugin is off. */
  const state = () => {
    const s = usable()
    if (s === null) return { ok: true, available: false, linked: false }
    const c = mine(s)
    return c === null ? { ok: true, available: true, linked: false } : { ok: true, available: true, linked: true, ...view(c) }
  }

  const set = (on) => {
    const s = usable()
    if (s === null) return { ok: false, status: 409, code: 'knowledge-off' }
    try {
      if (on) {
        mkdirSync(root, { recursive: true })
        const r = s.addCollection({ name: COLLECTION_NAME, rootPath: root, kind: 'folder', includeFrontDesk: false, indexNow: true })
        if (!r || r.ok === false) return { ok: false, status: 400, code: String((r && r.error) || 'link-failed') }
      } else {
        const c = mine(s)
        if (c !== null) { const r = s.removeCollection(c.id); if (r && r.ok === false) return { ok: false, status: 400, code: String(r.error || 'unlink-failed') } }
      }
    } catch (e) { log('link: ' + (e && e.message ? e.message : e)); return { ok: false, status: 500, code: 'link-failed' } }
    return state()
  }

  /** After a change of the files: the index is brought up to date once, a few seconds later, only when the folder is linked. */
  const touch = () => {
    if (timer !== null) return
    timer = setTimeout(() => {
      timer = null
      try { const s = usable(); const c = s === null ? null : mine(s); if (c !== null) s.indexCollection(c.id) } catch (e) { log('reindex: ' + (e && e.message ? e.message : e)) }
    }, wait)
    if (typeof timer.unref === 'function') timer.unref()
  }

  /** Passages found by the index inside files the page's own search cannot read (PDF, Word): [{ path, before, match, after }] */
  const deep = (query, limit = 12) => {
    try {
      const s = usable()
      if (s === null || typeof s.search !== 'function') return []
      const c = mine(s)
      if (c === null) return []
      const r = s.search({ query, collection: c.id, limit })
      if (!r || !Array.isArray(r.results)) return []
      return r.results.filter((x) => x && typeof x.relPath === 'string' && /^(pdf|docx)$/i.test(String(x.format || ''))).map((x) => ({ path: x.relPath.split('\\').join('/'), before: String(x.snippet || '').slice(0, 200), match: '', after: '' }))
    } catch (e) { return [] }
  }

  return { state, set, touch, deep }
}
