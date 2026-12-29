// kybernos-vault — live feeds: ONE approval lets a card read ONE number from ONE address, at ONE rhythm, while it stays open (Adaptive UI 1.2).
//
// vault_http asks the owner at every call, so a card cannot refresh by itself. A feed grant is the narrow exception the owner chose (2026-12-18):
//   - one entry, one exact GET address, the secret in one header or address parameter, no extra header, no body;
//   - or one read-only tool of one custom MCP connector, with the exact arguments the owner saw (`mcp`, vault-feed-mcp.mjs);
//   - one rhythm (15 s, 30 s, 1 min or 5 min): a read sooner than that gets the last number again, nothing is sent;
//   - it ends after 2 hours, when nobody has read it for a while (the card was closed), on Stop, on « Revoke vault », or after 5 failures in a row.
// The request is made by Hands, as for vault_http: the value never reaches the browser or the model. The card gets numbers and times only,
// never the website's answer, so a key echoed back by the site cannot reach the page. Every read is a use in the vault's ledger.
//
// Pure: no engine, no disk. `call(grant, useId)` reaches Hands; `now` and `random` are injected for the tests.
import { randomBytes } from 'node:crypto'
import { parseMcp } from './vault-feed-mcp.mjs'

export const FEED_EVERY = Object.freeze([15, 30, 60, 300]) // seconds
export const FEED_MAX_MS = 2 * 60 * 60 * 1000
export const FEED_START_MS = 5 * 60 * 1000 // the card has this long to make its first read
export const FEED_FAILURES = 5
export const FEED_POINTS = 300
export const FEED_HEADERS = /^(?:authorization|x-auth-token|x-api-key|apikey|api-key|x-access-token)$/i
export const FEED_QUERY = /^(?:api_?key|apikey|key|token|access_?key|access_token|appid|app_id)$/i
const MAX_FEEDS = 20
const PATH = /^[A-Za-z0-9_$-]{1,60}(?:\.[A-Za-z0-9_$-]{1,60}){0,7}$/
const LABEL = 80
const UNIT = 12
export const ID = /^kvf_[A-Za-z0-9_-]{22}$/

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n)
const refuse = (code, message) => ({ ok: false, code, message })

/** How long a feed may go unread before it ends: three missed reads, at least a minute. */
export const idleMs = (every) => Math.max(3 * every * 1000, 60_000)

/** What a feed asks for, checked before anyone is asked: `{ ok: true, feed }` or a refusal. The address's site is checked by the vault (`check`). */
export function parseFeed (args) {
  const a = isObj(args) ? args : {}
  if (a.method !== undefined && String(a.method).toUpperCase() !== 'GET') return refuse('feed_get_only', 'A live feed only reads: method GET.')
  if (a.headers !== undefined || a.body !== undefined) return refuse('feed_plain_get', 'A live feed sends no extra header and no body.')
  let url
  try { url = new URL(String(a.url ?? '')) } catch (e) { return refuse('bad_url', 'The address is not valid.') }
  // A connector may run on this computer (http there, as the vault itself allows); anything else is https.
  const here = a.mcp !== undefined && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if ((url.protocol !== 'https:' && !here) || url.username !== '' || url.password !== '' || url.hash !== '') return refuse('bad_url', 'The address must be a plain https address.')
  if ([...url.searchParams.keys()].some((k) => /method|override|action|delete|revoke|execute|callback/i.test(k))) return refuse('feed_not_a_read', 'This address does not look like a read.')
  const mcp = a.mcp === undefined ? undefined : parseMcp(a.mcp)
  if (mcp === null) return refuse('bad_mcp', 'mcp must be {tool, arguments?}: the name of one read-only tool and its arguments (1000 characters at most).')
  const i = a.inject
  if (!isObj(i) || Object.keys(i).some((k) => !['where', 'name', 'template', 'field'].includes(k))) return refuse('bad_inject', 'inject must be {where, name, template?, field?}.')
  if (i.where === 'header' ? !FEED_HEADERS.test(String(i.name ?? '')) : i.where === 'query' ? !FEED_QUERY.test(String(i.name ?? '')) : true) {
    return refuse('bad_inject', 'A live feed puts the secret in an authorization header (Authorization, X-API-Key…) or a key parameter of the address (api_key, token…).')
  }
  if (i.where === 'query' && url.searchParams.has(i.name)) return refuse('bad_inject', 'The address already has the parameter ' + clip(i.name, 40) + '.')
  if (i.template !== undefined && (typeof i.template !== 'string' || i.template.length > 200 || !i.template.includes('{{'))) return refuse('bad_inject', 'The template must hold {{secret}}.')
  if (i.field !== undefined && (typeof i.field !== 'string' || i.field.length > 60)) return refuse('bad_inject', 'The field is not valid.')
  if (typeof a.path !== 'string' || !PATH.test(a.path)) return refuse('bad_path', 'path names the number in the answer, as keys and indexes joined by dots: "data.price", "rates.0.value".')
  const every = Number(a.every)
  if (!FEED_EVERY.includes(every)) return refuse('bad_every', 'every must be one of ' + FEED_EVERY.join(', ') + ' (seconds).')
  const label = clip(a.label, LABEL)
  if (label === '') return refuse('bad_label', 'label names what the number is, in a few words.')
  const unit = clip(a.unit, UNIT)
  const inject = { where: i.where, name: i.name, ...(i.template === undefined ? {} : { template: i.template }), ...(i.field === undefined ? {} : { field: i.field }) }
  return { ok: true, feed: { url: url.href, origin: url.origin, inject, path: a.path, every, label, unit, ...(mcp === undefined ? {} : { mcp }) } }
}

/** The number at `path` in a parsed JSON answer, or null. A numeric text (« 1.0842 ») counts: many APIs send prices as text. */
export function pick (body, path) {
  let v = body
  for (const key of path.split('.')) {
    if (Array.isArray(v) && /^\d{1,4}$/.test(key)) v = v[Number(key)]
    else if (isObj(v) && Object.hasOwn(v, key)) v = v[key]
    else return null
  }
  if (typeof v === 'string' && /^\s*-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(v)) v = Number(v)
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e12 ? v : null
}

export function createFeeds ({ call, prepare = null, now = () => Date.now(), random = () => randomBytes(16).toString('base64url').slice(0, 22), log = () => {} } = {}) {
  const feeds = new Map() // id -> grant

  const end = (id, why) => {
    const g = feeds.get(id)
    if (g === undefined) return
    feeds.delete(id)
    log('live feed ended (' + why + '): ' + clip(g.label, 40) + ' on ' + g.origin)
  }
  /** Why a feed can no longer be read at `t`, or null. */
  const over = (g, t) => {
    if (t >= g.expiresAt) return 'expired'
    if (g.lastRead === null ? t - g.grantedAt > FEED_START_MS : t - g.lastRead > idleMs(g.every)) return 'closed'
    return null
  }
  const sweep = (t) => { for (const [id, g] of feeds) { const why = over(g, t); if (why !== null) end(id, why) } }

  return {
    /** Keep a grant the owner approved. `feed` comes from parseFeed; `entry` and `caller` from the vault's own check. */
    grant ({ chat, entry, caller, feed }) {
      const t = now()
      sweep(t)
      for (const [id, g] of feeds) if (g.chat === chat && g.entryId === entry.id && g.url === feed.url && g.path === feed.path && JSON.stringify(g.mcp) === JSON.stringify(feed.mcp)) end(id, 'replaced') // one card, one grant
      if (feeds.size >= MAX_FEEDS) end(feeds.keys().next().value, 'too_many')
      const id = 'kvf_' + random()
      feeds.set(id, { id, chat, entryId: entry.id, entryName: clip(entry.name, 80), caller: caller ?? null, ...feed, stopId: randomBytes(16).toString('hex'), grantedAt: t, expiresAt: t + FEED_MAX_MS, lastRead: null, fetchedAt: null, inflight: null, points: [], failures: 0, n: 0 })
      return { id, every: feed.every, expiresAt: t + FEED_MAX_MS, label: feed.label, unit: feed.unit }
    },

    /** A connector's feed is checked once before its card is written (it answers, the tool exists and only reads). An address needs nothing. Never throws. */
    async open (id) {
      const g = feeds.get(id)
      if (g === undefined) return { ok: false, code: 'unknown' }
      if (g.mcp === undefined) return { ok: true }
      try {
        if (prepare === null) throw Object.assign(new Error('no connector support'), { code: 'feeds_unavailable' })
        await prepare(g, 'kb-feed-' + id + '-open')
      } catch (e) {
        const code = typeof e?.code === 'string' ? e.code.slice(0, 40) : 'unreachable'
        end(id, code)
        return { ok: false, code }
      }
      return feeds.has(id) ? { ok: true } : { ok: false, code: 'revoked' }
    },

    /** What a card shows. Never throws; never more than one request per rhythm, however many tabs read. */
    async read (id) {
      const t = now()
      if (typeof id !== 'string' || !ID.test(id)) return { ok: false, code: 'unknown', ended: 'unknown' }
      const g = feeds.get(id)
      if (g === undefined) return { ok: false, code: 'unknown', ended: 'unknown' }
      const why = over(g, t)
      if (why !== null) { end(id, why); return { ok: false, code: why, ended: why } }
      g.lastRead = t
      const shown = (extra = {}) => ({ ok: true, id, at: g.fetchedAt ?? t, points: g.points.slice(), every: g.every, expiresAt: g.expiresAt, label: g.label, unit: g.unit, ...extra })
      if (g.inflight !== null) { await g.inflight; return feeds.has(id) ? shown() : { ok: false, code: 'failing', ended: 'failing' } }
      if (g.fetchedAt !== null && t - g.fetchedAt < g.every * 1000 * 0.9) return shown({ cached: true })
      g.inflight = (async () => {
        g.n += 1
        let error = null
        try {
          const r = await call(g, 'kb-feed-' + id + '-' + g.n)
          let body = null
          if (!(r?.status >= 200 && r.status < 300)) error = 'site_status_' + Number(r?.status ?? 0)
          else if (r.truncated === true) error = 'answer_too_large'
          else { try { body = JSON.parse(String(r.body ?? '')) } catch (e) { error = 'not_json' } }
          const v = error === null ? pick(body, g.path) : null
          if (error === null && v === null) error = 'no_number_at_path'
          if (error === null) {
            const at = now()
            const last = g.points.at(-1)
            g.points.push({ t: last !== undefined && at <= last.t ? last.t + 1 : at, v })
            if (g.points.length > FEED_POINTS) g.points.splice(0, g.points.length - FEED_POINTS)
            g.failures = 0
          }
        } catch (e) {
          error = typeof e?.code === 'string' ? e.code.slice(0, 40) : 'unreachable'
        }
        g.fetchedAt = now()
        if (error !== null) {
          g.failures += 1
          g.error = error
          if (g.failures >= FEED_FAILURES) end(id, 'failing')
        } else g.error = null
      })()
      try { await g.inflight } finally { g.inflight = null }
      if (!feeds.has(id)) return { ok: false, code: 'failing', ended: 'failing', error: g.error }
      return g.error === null ? shown() : shown({ error: g.error })
    },

    // The settings screen never receives a read capability. A replacement gets a new stop handle.
    management () {
      sweep(now())
      return [...feeds.values()].map(({ stopId, label, chat, every, entryId, expiresAt }) => ({ stopId, label, chat, every, entryId, expiresAt }))
    },
    stopOne (stopId) {
      sweep(now())
      for (const [id, g] of feeds) if (g.stopId === stopId) { end(id, 'revoked'); return true }
      return false
    },
    /** Stop or « Revoke vault » in a chat ends its feeds. Returns how many. */
    revokeChat (chat) {
      let n = 0
      for (const [id, g] of feeds) if (g.chat === chat) { end(id, 'revoked'); n += 1 }
      return n
    },
    /** The feeds still running, without any secret or address detail beyond the site (for a status page or a test). */
    list () {
      sweep(now())
      return [...feeds.values()].map((g) => ({ id: g.id, chat: g.chat, entryId: g.entryId, origin: g.origin, label: g.label, every: g.every, expiresAt: g.expiresAt }))
    }
  }
}
