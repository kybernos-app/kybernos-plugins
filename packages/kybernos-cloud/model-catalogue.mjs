// Normalize the two model catalogue formats and derive comparison keys.
// Fetching, route writes and credentials stay in the host.
import { waitsForMediaAcceptance } from './kyby-image.mjs'
import { videoRates } from './kyby-video.mjs'

const KB_ROUTE_PREFIX = 'kybernos/'

const intOf = (...candidates) => {
  for (const raw of candidates) {
    const n = typeof raw === 'number' ? raw : Number(raw)
    if (Number.isFinite(n) && n > 0 && Number.isInteger(n) === true) return n
  }
  return null
}

/** Keeps only the `kybernos/*` product routes callable in chat:
 *  not the fallback twins (-fb1, -fb2…), not the infra routing pools
 *  (*_rg), not the embeddings route. The other ids of the LiteLLM catalogue
 *  (raw backend models, tier groups) are not a product
 *  surface — calling them directly would bypass the Kybernos gating. */
const keepChatModels = (ids) => {
  const kept = []
  const seen = new Set()
  for (const id of ids) {
    if (typeof id !== 'string' || id.indexOf(KB_ROUTE_PREFIX) !== 0) continue
    if (/-fb[0-9]+$/.test(id) === true) continue
    if (/_rg$/.test(id) === true) continue
    if (id === 'kybernos/embed' || id.indexOf('kybernos/embed-') === 0) continue
    if (seen.has(id) === true) continue
    seen.add(id)
    kept.push(id)
  }
  return kept
}

/** `kybernos/orchestrator-expert` → « Kybernos Orchestrator Expert ». */
const humanizeModelName = (id) => {
  const segment = id.slice(KB_ROUTE_PREFIX.length) || id
  const words = segment.split(/[-_.]/).filter((w) => w.length > 0)
  return 'Kybernos ' + words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

/** Settings entry of a model: {id, name}, enriched with the capabilities when the
 *  catalogue provides them (LiteLLM sometimes exposes max_tokens / context_length).
 *  A model without dimensions takes the route's fallbacks (262 144 / 32 768). */
const modelEntry = (id, info) => {
  const shown = info !== null && typeof info === 'object' && typeof info.display_name === 'string' && info.display_name.trim() !== '' ? info.display_name.trim() : null
  const entry = { id, name: shown !== null ? shown : humanizeModelName(id) }
  if (info !== null && typeof info === 'object' && Array.isArray(info) === false) {
    const context = intOf(info.context_length, info.max_input_tokens, info.max_model_len)
    const output = intOf(info.max_output_tokens, info.max_tokens)
    if (context !== null) entry.contextWindow = context
    // An output as large as (or consuming nearly all of) the context window (e.g. muse-ember-1.1 1,048,576 / 1,048,576) leaves compaction no message budget:
    // omit maxTokens so the route's safe default applies (and dimsKey forces a one-time rewrite of older imports).
    if (output !== null && !(context !== null && output >= context)) entry.maxTokens = output
    // The server lists what a model can do (`capabilities`: chat, vision, tools…). The engine takes a model for text-only unless its entry says `input` and refuses any image sent
    // to it (session/attachment-invalid), so a model the server declares as seeing pictures says so here; every other model is left as it was (L1-58).
    if (Array.isArray(info.capabilities) && info.capabilities.includes('vision')) entry.input = ['text', 'image']
    // A model the server lists as `reasoning` gets its thinking levels, so that the engine can choose one per turn (AI Routing turns thinking off for a plain reply).
    // Without them the engine knows no level for a route model and always sends none: the model thinks at its own default, even for « bonjour ».
    if (Array.isArray(info.capabilities) && info.capabilities.includes('reasoning')) entry.reasoningEfforts = reasoningEffortsOf(id)
  }
  return entry
}

/** The thinking levels of a reasoning model, as `reasoning_effort` values the server passes on (Vercel's gateway takes them; the server translates them for Claude).
 *  `none` turns thinking off on most models. Two families read it otherwise: Gemini 3 and later map every level but `low` to `high` (so they get no `off`,
 *  and a plain reply goes out at `low`), and the first GPT-5 models know `minimal` but not `none`. */
export const reasoningEffortsOf = (id) => {
  const name = String(id).toLowerCase().replace(/^.*\//, '')
  if (/^gemini-/.test(name)) return { low: 'low', high: 'high' }
  const off = /^gpt-5(?:-(?:mini|nano|codex|fast|mini-fast|nano-fast))?$/.test(name) ? 'minimal' : 'none'
  return { off, low: 'low', medium: 'medium', high: 'high' }
}
/** Sorted `id|levels` lines of the entries that think: an import from before the levels were declared is rewritten once. */
const reasoningKey = (entries) => entries.filter((e) => e.reasoningEfforts !== undefined && e.reasoningEfforts !== false).map((e) => e.id + '|' + Object.keys(e.reasoningEfforts).join(',')).sort()
/** Sorted `id|contextWindow|maxTokens` lines so an import from before maxTokens clamping (e.g. muse-ember-1.1 1M/1M) is rewritten once. */
const dimsKey = (entries) => entries.map((e) => e.id + '|' + (e.contextWindow ?? '') + '|' + (e.maxTokens ?? '')).sort()
/** The sorted ids of the entries that read pictures: part of what tells a new catalogue from the one already imported (a model that learns to see must rewrite the route). */
const visionIds = (entries) => entries.filter((e) => Array.isArray(e.input) && e.input.includes('image')).map((e) => e.id).sort()

/** The catalogue of a Kybernos server built on vanilla provider models (`GET /v1/models` answers entries with a `kind`): every chat model is
 *  offered, named as the server names it; the embeddings model is remembered apart (it is not a chat route). The old role routes
 *  (`kybernos/*` twins, `_rg` pools, raw backend ids) are told apart by having no `kind`: they keep the filter below. */
const isServerCatalog = (entries) => entries.length > 0 && entries.every((e) => typeof e.kind === 'string')

/** The server's creation models (kind `image`, `video` or `speech`) are kept APART from the chat route, like the embeddings model: DSH's chat
 *  picker lists every model of a route and a picture or a video model is not a chat model, so they never go in `providers.kybernos.models`.
 *  The Models page reads them from `GET /kybernos-cloud/models` (read-only: nothing to configure and no key to paste). `unit_pricing` is
 *  `{ unit, usd }`, the price of ONE unit as the server writes it (at most nine decimals); a price that does not read is left out, never guessed. */
const CREATION_KINDS = ['image', 'video', 'speech', 'decision']
const CREATION_UNITS = ['image', 'second', 'thousand_characters', 'million_input_tokens']
const MAX_CREATION = 200
/** Whether the server says a provider this model's calls can reach still needs this workspace's acceptance (`provider.acceptance: required`, server ADR 0048):
 *  the model is listed, but every call is refused `403 provider_not_accepted` until an owner or admin accepts it. Auto must not pick it (golden recette H.2, 2026-12-09). */
const waitsForAcceptance = (e) => e !== null && typeof e === 'object' && e.provider !== null && typeof e.provider === 'object' && e.provider.acceptance === 'required'

const creationEntry = (e) => {
  if (CREATION_KINDS.indexOf(e.kind) < 0) return null
  const id = typeof e.id === 'string' ? e.id.trim() : ''
  if (id === '' || id.length > 120) return null
  // A decision model (kind `decision`, `POST /v1/decisions`) is priced like a chat model, by the million tokens read, and writes nothing.
  const pr = e.pricing !== null && typeof e.pricing === 'object' && Array.isArray(e.pricing) === false ? e.pricing : null
  const up = e.kind === 'decision'
    ? (pr !== null ? { unit: 'million_input_tokens', usd: String(pr.input_usd_per_million) } : null)
    : (e.unit_pricing !== null && typeof e.unit_pricing === 'object' && Array.isArray(e.unit_pricing) === false ? e.unit_pricing : null)
  const priced = up !== null && CREATION_UNITS.indexOf(up.unit) >= 0 && typeof up.usd === 'string' && /^\d{1,6}(?:\.\d{1,9})?$/.test(up.usd)
  const shown = typeof e.display_name === 'string' && e.display_name.trim() !== '' ? e.display_name.trim().slice(0, 80) : id
  // Image and video models follow the tools' plan and mixed-provider admission; speech and decision keep their existing rule.
  const media = e.kind === 'image' || e.kind === 'video'
  const blocked = media ? (e.available === false || waitsForMediaAcceptance(e)) : waitsForAcceptance(e)
  return { id, name: shown, kind: e.kind, unit: priced ? up.unit : null, usd: priced ? up.usd : null, ...videoRates(e), ...(e.zero_retention === true ? { zdr: true } : {}), ...(REGIONS.indexOf(e.region) >= 0 ? { region: e.region } : {}), ...(blocked ? { blocked: true } : {}) }
}
/** Sorted `id|kind|unit|usd` lines: what the comparison of two catalogues looks at. */
const creationKey = (list) => (Array.isArray(list) ? list : []).map((c) => [c.id, c.kind, c.unit, c.usd, c.resolution, c.referenceUsd, c.zdr === true, c.region, c.blocked === true].join('|')).sort()

/** The cheapest general chat model of the server's catalogue, by its prices (input plus output, per million tokens), or null when no price reads.
 *  The first run starts a new person on it. A model of the workspace's own keys (`source: 'workspace'`) shows no price of the platform and is left
 *  out; so is a model that says it cannot use tools, which an agent needs. No model name is written here. */
export const cheapestChat = (chat) => {
  let best = null
  for (const e of chat) {
    if (e.source === 'workspace' || waitsForAcceptance(e) || (Array.isArray(e.capabilities) && e.capabilities.length > 0 && !e.capabilities.includes('tools'))) continue
    const p = e.pricing !== null && typeof e.pricing === 'object' ? e.pricing : null
    const cost = p === null ? NaN : Number.parseFloat(p.input_usd_per_million) + Number.parseFloat(p.output_usd_per_million)
    if (!Number.isFinite(cost) || cost <= 0) continue
    if (best === null || cost < best.cost) best = { id: e.id, cost }
  }
  return best === null ? null : best.id
}

/** What each chat model costs, as the server writes it: US dollars per million tokens, `[read, written]`. The model picker shows it. A model of the
 *  workspace's own keys carries no price of the platform, and a price that does not read is left out, never guessed. */
const PRICE_RE = /^\d{1,6}(?:\.\d{1,9})?$/
export const chatPrices = (chat) => {
  const out = {}
  for (const e of chat) {
    if (e.source === 'workspace') continue
    const p = e.pricing !== null && typeof e.pricing === 'object' ? e.pricing : null
    if (p === null) continue
    const read = String(p.input_usd_per_million)
    const written = String(p.output_usd_per_million)
    // The price of input read from the provider's cache, when the server sends it (third value; AI Routing shows it).
    const cached = p.cache_read_usd_per_million === undefined || p.cache_read_usd_per_million === null ? null : String(p.cache_read_usd_per_million)
    if (PRICE_RE.test(read) && PRICE_RE.test(written)) out[e.id] = cached !== null && PRICE_RE.test(cached) ? [read, written, cached] : [read, written]
  }
  return out
}
/** What the server says of each chat model's provider (2026-12-08): `zero_retention` (keeps nothing) and `region` (eu, us, cn, other), each left
 *  out when unknown, and `blocked` while a provider waits for this workspace's acceptance. AI Routing's « ZDR only » and « Hosted in Europe only » count a Kybernos Cloud model by them. */
const REGIONS = ['eu', 'us', 'cn', 'other']
export const chatFacts = (chat) => {
  const out = {}
  for (const e of chat) {
    if (e === null || typeof e !== 'object' || typeof e.id !== 'string') continue
    const f = {}
    if (typeof e.zero_retention === 'boolean') f.zdr = e.zero_retention
    if (REGIONS.indexOf(e.region) >= 0) f.region = e.region
    // A provider still to be accepted: Auto leaves the model out until the acceptance (the catalogue is read again right after it, see `acceptRoute`).
    if (waitsForAcceptance(e)) f.blocked = true
    if (Object.keys(f).length > 0) out[e.id] = f
  }
  return out
}
const factsKey = (facts) => (facts !== null && typeof facts === 'object' ? Object.keys(facts).sort().map((id) => id + '|' + String(facts[id].zdr) + '|' + String(facts[id].region) + '|' + String(facts[id].blocked === true)) : [])
/** Sorted `id|read|written` lines: what the comparison of two catalogues looks at. */
const priceKey = (prices) => (prices !== null && typeof prices === 'object' ? Object.keys(prices).sort().map((id) => [id].concat(prices[id]).join('|')) : [])

const serverCatalog = (entries) => {
  const chat = []
  const creation = []
  let embed = null
  for (const entry of entries) {
    if (entry.kind === 'chat') chat.push(entry)
    else if (entry.kind === 'embeddings' && embed === null) embed = entry.id
    else if (creation.length < MAX_CREATION) {
      const c = creationEntry(entry)
      if (c !== null) creation.push(c)
    }
  }
  return { models: chat.map((e) => modelEntry(e.id, e)), embed, creation, cheapest: cheapestChat(chat), prices: chatPrices(chat), facts: chatFacts(chat) }
}

/** Accepted shapes: `{data: [{id, …}]}` (native LiteLLM, or Kybernos server with `kind`) or `{models: {id: …}}`
 *  (enriched variant). Anything else = unreadable. Returns `{models, embed}`: `embed` is the id of the embeddings model, or null. */
const parseCatalogIds = (body) => {
  if (body === null || typeof body !== 'object') return null
  if (Array.isArray(body.data) === true) {
    const entries = body.data.filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.id === 'string')
    if (isServerCatalog(entries) === true) return serverCatalog(entries)
    const infos = new Map()
    const ids = []
    for (const entry of entries) {
      ids.push(entry.id)
      infos.set(entry.id, entry)
    }
    const kept = keepChatModels(ids)
    return { models: kept.map((id) => modelEntry(id, infos.get(id))), embed: null, creation: [] }
  }
  if (body.models !== null && typeof body.models === 'object' && Array.isArray(body.models) === false) {
    return { models: keepChatModels(Object.keys(body.models)).map((id) => modelEntry(id, body.models[id])), embed: null, creation: [] }
  }
  return null
}

export { parseCatalogIds, creationEntry, creationKey, dimsKey, factsKey, priceKey, reasoningKey, visionIds }
