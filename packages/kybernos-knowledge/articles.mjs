// The articles of the Knowledge module (kybernos-db, modules/knowledge.json) as `knowledge_search` reads them beside the indexed folders. Nothing is copied or indexed: they are read from
// the business base at each call, through the seam of kybernos-db, as the agent that makes the call, so its rights decide what is found. Only published articles count: a draft is not yet
// what the company says. Without kybernos-db, or without the module, there are none.

import { extractMarkdown, tokenize } from './knowledge-extract.mjs'

const SEAM = Symbol.for('kybernos.db')
const TABLE = 'knowledge_article'
/** The name articles go by where a collection is named. */
export const ARTICLES = 'articles'

const seamOf = () => { try { const s = globalThis[SEAM]; return s?.version === 1 && s.read !== undefined ? s : null } catch { return null } }
const freqs = (text) => { const tf = Object.create(null); for (const t of tokenize(text)) tf[t] = (tf[t] || 0) + 1; return tf }

/** The published articles this call may read: `[{ id, title, audience, body }]`; `customers` keeps those written for the customers. */
export function publishedArticles ({ exec, customers = false } = {}) {
  const seam = seamOf()
  if (seam === null) return []
  const read = () => {
    const state = seam.read.state()
    return (state?.dbs ?? []).filter((d) => d.objects.some((o) => o.key === TABLE)).flatMap((d) => {
      const r = seam.read.records({ db: d.id, object: TABLE })
      return r.ok === true ? r.records : []
    })
  }
  try {
    const rows = exec !== undefined && typeof seam.rights?.run === 'function' ? seam.rights.run(exec, read) : read()
    return rows.filter((r) => r.values.status === 'published' && (!customers || r.values.audience === 'customers'))
      .map((r) => ({ id: r.id, title: String(r.values.title || ''), audience: r.values.audience || 'team', body: String(r.values.body || '') }))
  } catch { return [] }
}

/** The articles as one more collection for the store's search (`{ col, docs }`), or null when there is none. */
export function articleCollection (articles) {
  if (articles.length === 0) return null
  const docs = articles.map((a) => {
    const read = extractMarkdown(a.body.trim() === '' ? a.title : a.body, a.title)
    return {
      relPath: a.title, title: a.title, format: 'article, for ' + (a.audience === 'customers' ? 'customers' : 'the team only'), titleTf: freqs(a.title),
      chunks: read.chunks.map((c) => { const tf = freqs(c.text); return { ...c, tf, len: Object.values(tf).reduce((n, x) => n + x, 0), secTf: freqs(c.section || '') } })
    }
  })
  return { col: { id: ARTICLES, name: 'Articles' }, docs }
}
