// What does this provider serve, right now? One read-only request to the provider's own model list.
//
// « Fetch available models » used to ask the engine (`llm.discoverModels`). For a provider the engine ships a catalog of, the
// engine answers from that catalog and never touches the network (measured on DSH 0.2.1-rc.2: `discoverModels` returns the catalog
// whenever `catalogModels(provider)` is not empty): a model the provider added yesterday never showed up, and the catalog itself
// only holds one protocol's models per provider. This module asks the endpoint instead, from the host, with the key the profile
// names. No engine patch: it is a plugin route (`POST /kybernos-models/models/live`, mounted by index.js).
//
// Rules, all of them tested (test-live-models.mjs), the same as key-check.mjs:
//  - the key goes to the address the host resolved (the profile's `baseURL`, else the catalogue's), or to the one the page typed
//    next to a key it typed too; never to an address read from anywhere else;
//  - an address must be https, or http on this machine; no user:password in it;
//  - a redirect is refused: a provider that answers with one does not get the key forwarded;
//  - the answer is read with a ceiling on the bytes actually received, and only the model list comes back: never the key, never
//    the provider's raw body;
//  - global fetch, bounded by a timeout. A background request of ours must never go through the engine's web.fetch
//    (see test-no-engine-fetch.mjs).

/** The protocols whose listing this build can read (the engine's own set). */
export const LISTABLE_PROTOCOLS = ['anthropic-messages', 'openai-completions', 'openai-responses']
const ANTHROPIC_VERSION = '2023-06-01'
const ANTHROPIC_LIMIT = 1000
export const MAX_RESPONSE_BYTES = 4 * 1024 * 1024
const MAX_MODELS = 5000
const MAX_ID = 300
const TIMEOUT_MS = 15000
const LOOPBACK = /^(localhost|127(\.\d+){3}|\[::1\])$/i
// Printable ASCII, no space: what every provider's keys are made of, and nothing that could split a header.
const KEY_RE = /^[\x21-\x7e]{8,400}$/
const REF_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** Where a model list may be asked: https anywhere, http on this machine only, no credentials in the address. Pure. */
export const endpointOk = (value) => {
  let u
  try { u = new URL(String(value)) } catch (e) { return false }
  if (u.username !== '' || u.password !== '' || u.hash !== '') return false
  return u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK.test(u.hostname))
}

/** The protocol a request speaks: the one named, else Anthropic's for Anthropic's own host, else the OpenAI-compatible one. Pure. */
export const pickApi = (api, baseURL) => {
  if (typeof api === 'string' && api !== '') return api
  try { if (new URL(String(baseURL)).hostname === 'api.anthropic.com') return 'anthropic-messages' } catch (e) { /* no address */ }
  return 'openai-completions'
}

/**
 * The list address of an endpoint. The base is a prefix (a deployment path keeps its segments); OpenAI protocols list at
 * `{base}/models`, Anthropic at `{root}/v1/models` where the root is the base without one trailing `/v1`. Same reading as the
 * engine's `listingUrl`. Pure.
 */
export const listingUrl = (baseURL, api) => {
  const base = String(baseURL).replace(/\/+$/, '')
  if (api !== 'anthropic-messages') return base + '/models'
  return (base.endsWith('/v1') ? base.slice(0, -3) : base) + '/v1/models?limit=' + String(ANTHROPIC_LIMIT)
}

const capacity = (...c) => { for (const x of c) if (typeof x === 'number' && Number.isInteger(x) && x > 0) return x; return undefined }
const label = (...c) => { for (const x of c) if (typeof x === 'string' && x.trim() !== '') return x.trim(); return undefined }
const modalities = (...c) => {
  for (const x of c) {
    if (!Array.isArray(x)) continue
    const ok = x.filter((s) => s === 'text' || s === 'image')
    if (ok.length > 0) return ok.filter((s, i) => ok.indexOf(s) === i)
  }
  return undefined
}

/** A price the listing gives as zero: the number 0 or a string that reads as 0 ("0", "0.0"). Anything else (absent, "-1", "0.000002") is not. Pure. */
const zero = (v) => (typeof v === 'number' && v === 0) || (typeof v === 'string' && v.trim() !== '' && Number(v) === 0)
/**
 * Does the listing say this model costs nothing? Three ways a provider says so, all read as given and never guessed: a `:free`
 * suffix on the id (OpenRouter, UnoRouter), an `is_free: true` flag, or a `pricing` whose prompt and completion are both zero
 * (OpenRouter lists a few free models without the suffix), or a top-level `input_price` and `output_price` both zero (Requesty). A provider whose free tier covers every model says nothing here:
 * the page knows that rule from its own catalogue. Pure.
 */
export const freeOf = (id, e) => {
  if (typeof id === 'string' && /:free$/i.test(id)) return true
  if (isObj(e) && e.is_free === true) return true
  if (isObj(e) && zero(e.input_price) && zero(e.output_price)) return true
  const p = isObj(e) ? e.pricing : undefined
  return isObj(p) && zero(p.prompt) && zero(p.completion)
}

/**
 * The models of one listing reply, in endpoint order: the standard `data` array wins over an enriched `models` map (whose property
 * keys are the ids the endpoint accepts). An entry with no usable id is skipped, a duplicate keeps its first. `null` when the reply
 * is neither shape (the endpoint has no model list to read). Pure.
 * @returns {Array<{id:string,name:string,contextWindow?:number,maxTokens?:number,inputModalities?:string[],free?:true}>|null}
 */
export const readListing = (body) => {
  if (!isObj(body)) return null
  let listed
  if (Array.isArray(body.data)) listed = body.data.map((raw) => ({ raw }))
  else if (isObj(body.models)) listed = Object.keys(body.models).filter((k) => isObj(body.models[k])).map((k) => ({ key: k, raw: body.models[k] }))
  else return null
  const seen = new Set()
  const out = []
  for (const { key, raw } of listed) {
    const e = isObj(raw) ? raw : {}
    const id = label(key, e.id)
    if (id === undefined || id.length > MAX_ID || seen.has(id)) continue
    seen.add(id)
    const one = { id, name: label(e.name, e.display_name, e.displayName) || id }
    const contextWindow = capacity(e.contextWindow, e.context_window, e.context_length, e.max_input_tokens, isObj(e.limit) ? e.limit.context : undefined)
    const maxTokens = capacity(e.maxOutputTokens, e.max_output_tokens, e.maxTokens, e.max_tokens, isObj(e.limit) ? e.limit.output : undefined, isObj(e.top_provider) ? e.top_provider.max_completion_tokens : undefined)
    const input = modalities(e.inputModalities, e.input_modalities, isObj(e.architecture) ? e.architecture.input_modalities : undefined, isObj(e.modalities) ? e.modalities.input : undefined)
    if (contextWindow !== undefined) one.contextWindow = contextWindow
    if (maxTokens !== undefined) one.maxTokens = maxTokens
    if (input !== undefined) one.inputModalities = input
    if (freeOf(id, e)) one.free = true
    out.push(one)
    if (out.length >= MAX_MODELS) break
  }
  return out
}

/**
 * The curated models of a catalogue entry, as a listing answer. A provider whose entry carries its own `models`
 * list (Vercel Token Pass: nine featured models on a gateway that lists hundreds) only ever exposes those.
 * `null` when the entry has no usable curated list. Pure.
 * @returns {Array<{id:string,name:string,contextWindow?:number,maxTokens?:number,inputModalities?:string[]}>|null}
 */
export const curatedListing = (entry) => {
  if (!isObj(entry) || !Array.isArray(entry.models) || entry.models.length === 0) return null
  const seen = new Set()
  const out = []
  for (const m of entry.models) {
    if (!isObj(m)) continue
    const id = label(m.id)
    if (id === undefined || id.length > MAX_ID || seen.has(id)) continue
    seen.add(id)
    const one = { id, name: label(m.name) || id }
    const contextWindow = capacity(m.contextWindow)
    const maxTokens = capacity(m.maxTokens)
    const input = modalities(m.input)
    if (contextWindow !== undefined) one.contextWindow = contextWindow
    if (maxTokens !== undefined) one.maxTokens = maxTokens
    if (input !== undefined) one.inputModalities = input
    out.push(one)
    if (out.length >= MAX_MODELS) break
  }
  return out.length > 0 ? out : null
}

/** The request headers: the profile's own, then the protocol's auth. A header the profile holds cannot override the key. Pure. */
export const requestHeaders = (api, key, extra) => {
  const h = { accept: 'application/json' }
  if (isObj(extra)) for (const k of Object.keys(extra)) if (typeof extra[k] === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(k)) h[k.toLowerCase()] = extra[k]
  if (typeof key === 'string' && key !== '') {
    if (api === 'anthropic-messages') { h['anthropic-version'] = ANTHROPIC_VERSION; h['x-api-key'] = key } else h.authorization = 'Bearer ' + key
  }
  return h
}

/** The profile of a route in the `llm-pi-ai` settings, however the host's settings service words its answer. Never throws. */
export const profileOf = async (settings, route) => {
  try {
    if (settings === null || settings === undefined || typeof settings.describe !== 'function') return null
    let shapes = await settings.describe()
    if (isObj(shapes) && isObj(shapes.value) && Array.isArray(shapes.value.namespaces)) shapes = shapes.value.namespaces
    if (!Array.isArray(shapes)) return null
    const f = shapes.find((x) => isObj(x) && x.ns === 'llm-pi-ai')
    const providers = f !== undefined && isObj(f.value) && isObj(f.value.providers) ? f.value.providers : null
    return providers !== null && isObj(providers[route]) ? providers[route] : null
  } catch (e) { return null }
}

/**
 * Where to ask and with what. The profile (the saved truth) wins over the catalogue; the page's own address is used only when it
 * comes with a key the page typed — the person typed both, so the key goes where the person said.
 * @param {{route:string,baseURL?:string,api?:string,key?:string}} req
 * @param {object|null} profile  the route's saved profile
 * @param {{url?:string,env?:string}|null} entry  the route's catalogue entry
 * @returns {{ok:true,baseURL:string,api:string,keyRef:string|null,typedKey:string|null,headers:object|null}|{ok:false,error:string}}
 */
export const resolveTarget = (req, profile, entry) => {
  const typedKey = typeof req.key === 'string' && req.key.trim() !== '' ? req.key.trim() : null
  if (typedKey !== null && KEY_RE.test(typedKey) !== true) return { ok: false, error: 'bad-key' }
  const typedUrl = typeof req.baseURL === 'string' && req.baseURL.trim() !== '' ? req.baseURL.trim() : null
  const saved = isObj(profile) && typeof profile.baseURL === 'string' && profile.baseURL !== '' ? profile.baseURL : (isObj(entry) && typeof entry.url === 'string' ? entry.url : '')
  const trim = (u) => String(u).replace(/\/+$/, '')
  // An address the person changed, with no key typed beside it: the saved key must not follow it to a new host. The page falls back to the engine.
  if (typedUrl !== null && typedKey === null && saved !== '' && trim(typedUrl) !== trim(saved)) return { ok: false, error: 'foreign-endpoint' }
  const baseURL = typedUrl !== null && typedKey !== null ? typedUrl : saved
  if (baseURL === '') return { ok: false, error: 'no-endpoint' }
  if (endpointOk(baseURL) !== true) return { ok: false, error: 'bad-endpoint' }
  const api = pickApi(typedUrl !== null && typedKey !== null && typeof req.api === 'string' ? req.api : (isObj(profile) ? profile.api : undefined), baseURL)
  if (LISTABLE_PROTOCOLS.indexOf(api) < 0) return { ok: false, error: 'unsupported-protocol' }
  const named = isObj(profile) && typeof profile.apiKeyEnv === 'string' && profile.apiKeyEnv !== '' ? profile.apiKeyEnv : (isObj(entry) && typeof entry.env === 'string' ? entry.env : '')
  return { ok: true, baseURL, api, keyRef: REF_RE.test(named) ? named : null, typedKey, headers: isObj(profile) && isObj(profile.headers) ? profile.headers : null }
}

/** The key of a reference through the host's credentials service, or null. Never throws, never logs. */
export const keyFor = async (credentials, ref) => {
  try {
    if (ref === null || credentials === null || credentials === undefined || typeof credentials.resolve !== 'function') return null
    const hit = await credentials.resolve(ref)
    const v = hit !== null && typeof hit === 'object' ? hit.value : null
    return typeof v === 'string' && KEY_RE.test(v.trim()) ? v.trim() : null
  } catch (e) { return null }
}

const readCapped = async (res) => {
  const declared = Number(res.headers !== undefined && res.headers !== null && typeof res.headers.get === 'function' ? res.headers.get('content-length') : NaN)
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) { try { await res.body.cancel() } catch (e) { /* closed */ } return null }
  if (res.body === null || res.body === undefined || typeof res.body.getReader !== 'function') return typeof res.text === 'function' ? (await res.text()).slice(0, MAX_RESPONSE_BYTES) : ''
  const reader = res.body.getReader()
  const chunks = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_RESPONSE_BYTES) return null
      chunks.push(value)
    }
  } finally { try { await reader.cancel() } catch (e) { /* settled */ } }
  return new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))))
}

/** The provider's own words about a refusal: the `error.message` of an error envelope, short and on one line. */
const reasonOf = (text) => {
  try {
    const b = JSON.parse(text)
    const m = isObj(b) && isObj(b.error) ? b.error.message : (isObj(b) ? b.message : undefined)
    return typeof m === 'string' ? m.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  } catch (e) { return '' }
}

/**
 * Ask the endpoint. Never throws.
 * @returns {Promise<{ok:true,models:object[],url:string}|{ok:false,error:'unreachable'|'refused'|'too-big'|'bad-reply',status?:number,detail?:string}>}
 */
export const fetchLive = async ({ baseURL, api, key, headers, fetch: doFetch, timeoutMs }) => {
  const url = listingUrl(baseURL, api)
  const f = typeof doFetch === 'function' ? doFetch : globalThis.fetch
  let res
  try {
    res = await f(url, { method: 'GET', headers: requestHeaders(api, key, headers), redirect: 'error', signal: AbortSignal.timeout(Number.isFinite(timeoutMs) ? timeoutMs : TIMEOUT_MS) })
  } catch (e) { return { ok: false, error: 'unreachable' } }
  let text
  try { text = await readCapped(res) } catch (e) { return { ok: false, error: 'unreachable' } }
  if (text === null) return { ok: false, error: 'too-big' }
  if (res.status < 200 || res.status >= 300) return { ok: false, error: 'refused', status: res.status, detail: reasonOf(text) }
  let body
  try { body = JSON.parse(text) } catch (e) { return { ok: false, error: 'bad-reply' } }
  const models = readListing(body)
  return models === null ? { ok: false, error: 'bad-reply' } : { ok: true, models, url }
}

/**
 * The whole answer of the route, for one request: resolve, ask, and say one of `ok` / a refusal. The services are the host's
 * (`settings`, `credentials`); either may be missing, and the answer then says what it could not do.
 * @param {{route:string,baseURL?:string,api?:string,key?:string}} req
 * @param {{settings?:object,credentials?:object,entry?:object|null,fetch?:Function,timeoutMs?:number}} ctx
 */
export const liveModels = async (req, ctx = {}) => {
  const route = typeof req.route === 'string' ? req.route : ''
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(route) !== true) return { ok: false, error: 'bad-route' }
  const profile = await profileOf(ctx.settings, route)
  const target = resolveTarget(req, profile, ctx.entry === undefined ? null : ctx.entry)
  if (target.ok !== true) return target
  const key = target.typedKey !== null ? target.typedKey : await keyFor(ctx.credentials, target.keyRef)
  const live = await fetchLive({ baseURL: target.baseURL, api: target.api, key, headers: target.headers, fetch: ctx.fetch, timeoutMs: ctx.timeoutMs })
  if (live.ok === true) {
    const curated = curatedListing(ctx.entry === undefined ? null : ctx.entry)
    if (curated !== null) return { ...live, models: curated }
  }
  return live
}


// ── Which protocol does a model speak? ─────────────────────────────────────────────────────────────────────────────────────────
// The engine takes ONE `api` and ONE `baseURL` per route and none per model, and a model its catalog does not describe has neither:
// such a model lives in a route of its own (a « companion » of the provider). Its protocol is asked of the provider, with the key the
// provider's profile names: one request of a single token per protocol, until one answers. The key never leaves the host and nothing
// of the answers comes back but a word and the protocol that worked.
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,150}$/
const stripV1 = (base) => String(base).replace(/\/+$/, '').replace(/\/v1$/, '')

/** The protocols tried, in this order: OpenAI chat (what most models speak), Anthropic messages, OpenAI responses. Pure. */
export const PROBES = [
  { api: 'openai-completions', url: (base) => String(base).replace(/\/+$/, '') + '/chat/completions', body: (model) => ({ model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 }) },
  { api: 'anthropic-messages', url: (base) => stripV1(base) + '/v1/messages', body: (model) => ({ model, max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] }) },
  { api: 'openai-responses', url: (base) => String(base).replace(/\/+$/, '') + '/responses', body: (model) => ({ model, input: 'hi', max_output_tokens: 16 }) },
]

/** The address a route of this protocol is declared with: Anthropic's is the root (the SDK appends /v1/messages), the others keep their /v1. Pure. */
export const baseFor = (api, base) => (api === 'anthropic-messages' ? stripV1(base) : String(base).replace(/\/+$/, ''))

/**
 * Ask the provider, one protocol after the other, which one the model answers on. A 2xx is the answer; 401/403/429 and a network failure
 * stop the search (they say nothing about the protocol); any other refusal (the endpoint or the model is not for this protocol) goes on.
 * Never throws.
 * @returns {Promise<{ok:true,api:string,baseURL:string}|{ok:false,error:'refused'|'rate-limited'|'unreachable'|'unknown-protocol',status?:number}>}
 */
export const probeProtocol = async ({ baseURL, model, key, headers, fetch: doFetch, timeoutMs }) => {
  if (typeof model !== 'string' || MODEL_RE.test(model) !== true) return { ok: false, error: 'bad-model' }
  const f = typeof doFetch === 'function' ? doFetch : globalThis.fetch
  let last = 0
  for (const probe of PROBES) {
    let res
    try {
      res = await f(probe.url(baseURL), {
        method: 'POST',
        headers: { ...requestHeaders(probe.api, key, headers), 'content-type': 'application/json' },
        body: JSON.stringify(probe.body(model)),
        redirect: 'error',
        signal: AbortSignal.timeout(Number.isFinite(timeoutMs) ? timeoutMs : TIMEOUT_MS),
      })
    } catch (e) { return { ok: false, error: 'unreachable' } }
    try { if (res.body !== null && res.body !== undefined && typeof res.body.cancel === 'function') await res.body.cancel() } catch (e) { /* closed */ }
    last = res.status
    if (res.status >= 200 && res.status < 300) return { ok: true, api: probe.api, baseURL: baseFor(probe.api, baseURL) }
    if (res.status === 401 || res.status === 403) return { ok: false, error: 'refused', status: res.status }
    if (res.status === 429) return { ok: false, error: 'rate-limited', status: 429 }
  }
  return { ok: false, error: 'unknown-protocol', status: last }
}

/**
 * The whole answer of the probe route: resolve the provider's address and key (the saved profile, else the catalogue), then probe.
 * @param {{route:string,model:string}} req
 * @param {{settings?:object,credentials?:object,entry?:object|null,fetch?:Function,timeoutMs?:number}} ctx
 */
export const probeModel = async (req, ctx = {}) => {
  const route = typeof req.route === 'string' ? req.route : ''
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(route) !== true) return { ok: false, error: 'bad-route' }
  if (typeof req.model !== 'string' || MODEL_RE.test(req.model) !== true) return { ok: false, error: 'bad-model' }
  const profile = await profileOf(ctx.settings, route)
  const target = resolveTarget({ route }, profile, ctx.entry === undefined ? null : ctx.entry)
  if (target.ok !== true) return target
  const key = await keyFor(ctx.credentials, target.keyRef)
  return probeProtocol({ baseURL: target.baseURL, model: req.model, key, headers: target.headers, fetch: ctx.fetch, timeoutMs: ctx.timeoutMs })
}


// ── What a profile DECLARES versus what the provider really has ─────────────────────────────────────────────────────────────────
// The engine reads a route's `models` and believes it: a model named there that the local server never pulled is accepted at
// selection, and every turn then fails on the provider's own 404, with nothing said at boot. This is the missing comparison.

/** The ids a profile declares, keeping the order and dropping the empties and the repeats. Pure. */
export const declaredOf = (profile, extra) => {
  const from = (list) => (Array.isArray(list) ? list : [list]).map((m) => {
    if (typeof m === 'string') return m
    if (!isObj(m)) return ''
    return typeof m.id === 'string' ? m.id : (typeof m.model === 'string' ? m.model : '')
  })
  const merged = [...from(isObj(profile) && profile.models !== undefined ? profile.models : []), ...from(extra === undefined ? [] : extra)]
  const seen = new Set()
  const out = []
  for (const id of merged) {
    const clean = String(id).trim()
    if (clean === '' || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

/**
 * Which declared models the provider lists. Pure: `live` is the answer of `fetchLive` (ids, or `{id}` objects).
 * Never says « missing » for something it did not see listed AND could not ask about: `reachable` is the caller's business.
 */
export const declaredAgainstLive = (declared, live) => {
  const ids = new Set((Array.isArray(live) ? live : []).map((m) => (typeof m === 'string' ? m : (isObj(m) && typeof m.id === 'string' ? m.id : ''))).filter((x) => x !== ''))
  const models = (Array.isArray(declared) ? declared : []).map((id) => ({ id, installed: ids.has(id) }))
  const missing = models.filter((m) => m.installed !== true).map((m) => m.id)
  return { declared: models.length, installed: models.length - missing.length, missing, models }
}

/**
 * The whole answer for one route: what it declares, and whether the provider really has it. `reachable: false` means « I could not
 * ask » (server off, network gone, key refused) and is never read as « not installed » — a local server that is simply not running
 * must not make every model look missing. Never throws.
 * @param {{route:string,baseURL?:string,api?:string,key?:string,models?:string[]}} req
 * @param {{settings?:object,credentials?:object,entry?:object|null,fetch?:Function,timeoutMs?:number}} ctx
 */
export const checkDeclared = async (req, ctx = {}) => {
  const route = typeof req.route === 'string' ? req.route : ''
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(route) !== true) return { ok: false, error: 'bad-route' }
  const profile = await profileOf(ctx.settings, route)
  const declared = declaredOf(profile, req.models)
  const target = resolveTarget(req, profile, ctx.entry === undefined ? null : ctx.entry)
  if (target.ok !== true) return { ok: false, error: target.error, reachable: false, declared: declared.length, missing: [], models: declared.map((id) => ({ id, installed: null })) }
  const key = target.typedKey !== null ? target.typedKey : await keyFor(ctx.credentials, target.keyRef)
  const live = await fetchLive({ baseURL: target.baseURL, api: target.api, key, headers: target.headers, fetch: ctx.fetch, timeoutMs: ctx.timeoutMs })
  if (live.ok !== true) {
    return {
      ok: true,
      reachable: false,
      why: live.error,
      status: live.status === undefined ? null : live.status,
      url: listingUrl(target.baseURL, target.api),
      ...declaredAgainstLive(declared, []),
      installed: 0,
      missing: [],
      models: declared.map((id) => ({ id, installed: null }))
    }
  }
  const curated = curatedListing(ctx.entry === undefined ? null : ctx.entry)
  return { ok: true, reachable: true, url: live.url, ...declaredAgainstLive(declared, curated !== null ? curated : live.models) }
}


// ── Refresh: ask every configured provider once, and adopt what it newly serves ─────────────────────────────────────────────────
// The engine's embedded catalog only grows when the engine is updated, so a model the provider added yesterday (measured:
// `subq-savant-1.4-free` on OpenCode Go) is invisible until then. The refresh asks each configured provider's own endpoint (the
// same request as `POST /kybernos-models/models/live`), and appends the models the profile does not declare yet. It never
// removes one: a model absent from today's live answer may be on another protocol's address, or back tomorrow, and the user's
// selection is theirs. An existing entry is kept as it stands (its `contextWindow` and other settings are the user's), except
// its display `name`: when the provider renames a model upstream, the live name replaces the stale one, so the write is an
// append of new entries plus those name-only updates to the route's declared `models` list.

const ROUTE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

/** The `llm-pi-ai` descriptor of the settings service, whichever way it words its answer: `{ ns, revision, user, value }`. Never throws. */
export const descriptorOf = async (settings) => {
  try {
    if (settings === null || settings === undefined || typeof settings.describe !== 'function') return null
    let shapes = await settings.describe()
    if (isObj(shapes) && isObj(shapes.value) && Array.isArray(shapes.value.namespaces)) shapes = shapes.value.namespaces
    if (!Array.isArray(shapes)) return null
    const f = shapes.find((x) => isObj(x) && x.ns === 'llm-pi-ai')
    return f === undefined ? null : f
  } catch (e) { return null }
}

const idOf = (e) => {
  if (typeof e === 'string') return e.trim() === '' ? null : e.trim()
  if (!isObj(e)) return null
  const id = typeof e.id === 'string' ? e.id : (typeof e.model === 'string' ? e.model : '')
  return id.trim() === '' ? null : id.trim()
}

/** The declared list plus the live models it does not have yet. An existing entry keeps every field as it stands except `name`,
 *  which follows a non-empty live name that differs from it (never the bare id, which would wipe a display name); a new entry
 *  carries only what the endpoint disclosed (`inputModalities` becomes the settings field `input`). Pure. */
export const mergeLiveModels = (existing, live) => {
  const cur = Array.isArray(existing) ? existing : []
  const have = new Set(cur.map(idOf).filter((x) => x !== null))
  const models = cur.map((e) => (isObj(e) ? { ...e } : e))
  const at = new Map()
  models.forEach((e, i) => { const id = idOf(e); if (id !== null && !at.has(id)) at.set(id, i) })
  const added = []
  const renamed = []
  for (const m of Array.isArray(live) ? live : []) {
    if (!isObj(m) || typeof m.id !== 'string' || m.id === '') continue
    if (have.has(m.id)) {
      const i = at.get(m.id)
      const entry = i === undefined ? null : models[i]
      if (isObj(entry) && typeof m.name === 'string' && m.name !== '' && m.name !== m.id && m.name !== entry.name) {
        entry.name = m.name
        if (!renamed.includes(m.id)) renamed.push(m.id)
      }
      continue
    }
    have.add(m.id)
    const one = { id: m.id }
    if (typeof m.name === 'string' && m.name !== '' && m.name !== m.id) one.name = m.name
    if (typeof m.contextWindow === 'number') one.contextWindow = m.contextWindow
    if (typeof m.maxTokens === 'number') one.maxTokens = m.maxTokens
    if (Array.isArray(m.inputModalities) && m.inputModalities.length > 0) one.input = m.inputModalities.slice()
    models.push(one)
    added.push(m.id)
  }
  return { models, added, renamed }
}

/**
 * One provider's refresh, end to end. Never throws, never carries the key back.
 * Skips (status 'skipped', a `reason` word) when the route is not configured in the user layer, declares no `models` list to
 * merge into (a catalog route: writing one would replace the engine's selection wholesale), or has no usable stored key.
 * `ctx.writeModels(route, models, revision)` is the host's settings write, injected by index.js; without it the refresh only
 * reports what it would add. A revision conflict re-reads and re-merges once.
 * @returns {Promise<{route:string,status:'ok'|'skipped'|'error',added:string[],renamed:string[],reason?:string,error?:string,httpStatus?:number}>}
 */
export const refreshProviderModels = async (route, ctx = {}) => {
  const done = (status, extra = {}) => ({ route, status, added: [], renamed: [], ...extra })
  if (typeof route !== 'string' || ROUTE_RE.test(route) !== true) return done('error', { error: 'bad-route' })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const desc = await descriptorOf(ctx.settings)
    const userProviders = desc !== null && isObj(desc.user) && isObj(desc.user.providers) ? desc.user.providers : null
    const userProfile = userProviders !== null && isObj(userProviders[route]) ? userProviders[route] : null
    if (userProfile === null) return done('skipped', { reason: 'not-configured' })
    if (!Array.isArray(userProfile.models)) return done('skipped', { reason: 'no-declared-list' })
    const resolved = desc !== null && isObj(desc.value) && isObj(desc.value.providers) && isObj(desc.value.providers[route]) ? desc.value.providers[route] : userProfile
    const target = resolveTarget({ route }, resolved, ctx.entry === undefined ? null : ctx.entry)
    if (target.ok !== true) return done('error', { error: target.error })
    const key = await keyFor(ctx.credentials, target.keyRef)
    if (key === null) return done('skipped', { reason: 'no-key' })
    const live = await fetchLive({ baseURL: target.baseURL, api: target.api, key, headers: target.headers, fetch: ctx.fetch, timeoutMs: ctx.timeoutMs })
    if (live.ok !== true) return done('error', { error: live.error, ...(live.status !== undefined ? { httpStatus: live.status } : {}) })
    const curated = curatedListing(ctx.entry === undefined ? null : ctx.entry)
    const merged = mergeLiveModels(userProfile.models, curated !== null ? curated : live.models)
    if (merged.added.length === 0 && merged.renamed.length === 0) return done('ok')
    if (typeof ctx.writeModels !== 'function') return done('skipped', { reason: 'no-write', added: merged.added, renamed: merged.renamed })
    try {
      await ctx.writeModels(route, merged.models, typeof desc.revision === 'number' ? desc.revision : undefined)
      return done('ok', { added: merged.added, renamed: merged.renamed })
    } catch (e) {
      const code = e && typeof e.code === 'string' ? e.code : (e && typeof e.message === 'string' && /conflict|revision/i.test(e.message) ? 'settings/conflict' : '')
      if (code === 'settings/conflict' && attempt === 0) continue
      return done('error', { error: 'write-failed' })
    }
  }
  return done('error', { error: 'write-failed' })
}

/**
 * The refresh of every configured provider that can be asked (a `baseURL` in its profile, or an entry in the shipped
 * provider catalogue), at most `concurrency` at a time. One provider's failure never stops the others. Never throws.
 * @param {{settings?:object,credentials?:object,entryFor?:Function,fetch?:Function,timeoutMs?:number,concurrency?:number,writeModels?:Function}} ctx
 */
export const refreshAllProviders = async (ctx = {}) => {
  const desc = await descriptorOf(ctx.settings)
  const userProviders = desc !== null && isObj(desc.user) && isObj(desc.user.providers) ? desc.user.providers : {}
  const entryFor = typeof ctx.entryFor === 'function' ? ctx.entryFor : () => null
  const routes = Object.keys(userProviders).filter((route) => {
    if (ROUTE_RE.test(route) !== true) return false
    const p = userProviders[route]
    return (isObj(p) && typeof p.baseURL === 'string' && p.baseURL !== '') || entryFor(route) !== null
  })
  const out = new Array(routes.length)
  let next = 0
  const worker = async () => {
    while (next < routes.length) {
      const i = next
      next += 1
      const route = routes[i]
      try { out[i] = await refreshProviderModels(route, { ...ctx, entry: entryFor(route) }) }
      catch (e) { out[i] = { route, status: 'error', added: [], renamed: [], error: 'exception' } }
    }
  }
  const pool = Math.max(1, Math.min(Number.isInteger(ctx.concurrency) ? ctx.concurrency : 3, routes.length || 1))
  await Promise.all(Array.from({ length: pool }, () => worker()))
  return out
}
