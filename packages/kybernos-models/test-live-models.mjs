// « Fetch available models » asks the provider's own endpoint, from the host: where the key may go, what comes back, what is refused.
//
//   node packages/kybernos-models/test-live-models.mjs
import assert from 'node:assert/strict'
import { endpointOk, fetchLive, keyFor, liveModels, listingUrl, pickApi, probeModel, probeProtocol, baseFor, PROBES, profileOf, readListing, curatedListing, freeOf, requestHeaders, resolveTarget, mergeLiveModels, refreshProviderModels, refreshAllProviders, MAX_RESPONSE_BYTES } from './live-models.mjs'
import { readFileSync } from 'node:fs'
import { kbLiveMount } from './index.js'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
sessionSource.secret = () => SESSION_SECRET // the machine secret the write routes check the session cookie against

let n = 0
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n += 1; console.log('  ✓ ' + label) })
const KEY = 'sk-test-0123456789abcdef'

// A fetch that records the request and answers with a status and a JSON body (or throws).
const fakeFetch = (status, body) => {
  const seen = []
  const f = async (url, init) => {
    seen.push({ url, init })
    if (status instanceof Error) throw status
    const text = typeof body === 'string' ? body : JSON.stringify(body === undefined ? {} : body)
    return new Response(text, { status, headers: { 'content-type': 'application/json' } })
  }
  return { f, seen }
}

// ── pure parts ──
await ok('the list address is the engine\'s own reading: a prefix for OpenAI protocols, the root + /v1 for Anthropic', () => {
  assert.equal(listingUrl('https://opencode.ai/zen/go/v1', 'openai-completions'), 'https://opencode.ai/zen/go/v1/models')
  assert.equal(listingUrl('https://gateway.example/openai/v1/', 'openai-responses'), 'https://gateway.example/openai/v1/models')
  assert.equal(listingUrl('https://api.anthropic.com/v1', 'anthropic-messages'), 'https://api.anthropic.com/v1/models?limit=1000')
  assert.equal(listingUrl('https://api.anthropic.com', 'anthropic-messages'), 'https://api.anthropic.com/v1/models?limit=1000')
})

await ok('the protocol is the one named, else Anthropic\'s for Anthropic\'s host, else OpenAI-compatible', () => {
  assert.equal(pickApi('openai-responses', 'https://x.example/v1'), 'openai-responses')
  assert.equal(pickApi(undefined, 'https://api.anthropic.com/v1'), 'anthropic-messages')
  assert.equal(pickApi('', 'https://opencode.ai/zen/go/v1'), 'openai-completions')
})

await ok('an address must be https, or http on this machine, with no credentials in it', () => {
  for (const good of ['https://opencode.ai/zen/go/v1', 'http://127.0.0.1:11434/v1', 'http://localhost:8080', 'http://[::1]:9000/v1']) assert.equal(endpointOk(good), true, good)
  for (const bad of ['http://opencode.ai/v1', 'http://192.168.1.4:8000', 'https://user:pw@host.example/v1', 'ftp://host.example', 'file:///etc/passwd', 'javascript:alert(1)', '', 'not a url', 'https://host.example/v1#frag']) assert.equal(endpointOk(bad), false, bad)
})

await ok('a listing is read as the `data` array or the `models` map; a bad entry is skipped; a duplicate keeps its first', () => {
  const a = readListing({ data: [{ id: 'm1', name: 'One', context_length: 128000, max_output_tokens: 8000 }, { id: 'm1', name: 'Dup' }, { name: 'no id' }, 7, { id: 'm2' }] })
  assert.deepEqual(a, [{ id: 'm1', name: 'One', contextWindow: 128000, maxTokens: 8000 }, { id: 'm2', name: 'm2' }])
  const b = readListing({ models: { 'k-1': { id: 'canonical', display_name: 'Key one', limit: { context: 1000000, output: 64000 } }, junk: 'x', 'k-2': { top_provider: { max_completion_tokens: 4096 } } } })
  assert.deepEqual(b, [{ id: 'k-1', name: 'Key one', contextWindow: 1000000, maxTokens: 64000 }, { id: 'k-2', name: 'k-2', maxTokens: 4096 }])
  assert.deepEqual(readListing({ data: [{ id: 'v', architecture: { input_modalities: ['text', 'image', 'audio', 'text'] } }] }), [{ id: 'v', name: 'v', inputModalities: ['text', 'image'] }])
  assert.deepEqual(readListing({ data: [] }), [])
  for (const bad of [null, [], 'x', 3, {}, { data: 'nope' }, { models: [] }]) assert.equal(readListing(bad), null, JSON.stringify(bad))
})

await ok('a free model is one the listing says costs nothing: a `:free` id, `is_free`, or a zero prompt AND completion price', () => {
  const l = readListing({ data: [
    { id: 'meta/llama:free' },
    { id: 'stealth/tinsel', pricing: { prompt: '0', completion: '0' } },
    { id: 'paid/a', pricing: { prompt: '0.000002', completion: '0' } },
    { id: 'auto', pricing: { prompt: '-1', completion: '-1' } },
    { id: 'uno', is_free: true },
    { id: 'bare' },
  ] })
  assert.deepEqual(l.filter((x) => x.free === true).map((x) => x.id), ['meta/llama:free', 'stealth/tinsel', 'uno'])
  assert.equal(freeOf('x', { pricing: { prompt: 0, completion: 0 } }), true)
  assert.equal(freeOf('x', { pricing: { prompt: '', completion: '' } }), false)
  assert.equal(freeOf('x', { pricing: { prompt: '0' } }), false)
  assert.equal(freeOf('x', null), false)
  assert.equal(freeOf('req', { input_price: 0, output_price: 0 }), true)
  assert.equal(freeOf('req', { input_price: 0, output_price: 0.0001 }), false)
})

await ok('the headers: Bearer for OpenAI protocols, x-api-key + version for Anthropic, and a profile header never replaces the key', () => {
  assert.deepEqual(requestHeaders('openai-completions', KEY, null), { accept: 'application/json', authorization: 'Bearer ' + KEY })
  assert.deepEqual(requestHeaders('anthropic-messages', KEY, null), { accept: 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': KEY })
  assert.equal(requestHeaders('openai-completions', KEY, { Authorization: 'Bearer other', 'X-Team': 'a' }).authorization, 'Bearer ' + KEY)
  assert.equal(requestHeaders('openai-completions', KEY, { 'X-Team': 'a' })['x-team'], 'a')
  assert.deepEqual(requestHeaders('openai-completions', '', null), { accept: 'application/json' })
  assert.equal(requestHeaders('openai-completions', KEY, { 'bad name': 'x', n: 5 })['bad name'], undefined)
})

// ── where to ask ──
const OPENCODE_ENTRY = { id: 'opencode-go', env: 'OPENCODE_API_KEY', url: 'https://opencode.ai/zen/go/v1' }
const OPENCODE_PROFILE = { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'hy3' }] } // as saved by the page: a key reference and models, no address

await ok('a catalog route saved with no address is asked at the catalogue\'s address, with the key its profile names', () => {
  const t = resolveTarget({ route: 'opencode-go' }, OPENCODE_PROFILE, OPENCODE_ENTRY)
  assert.deepEqual(t, { ok: true, baseURL: 'https://opencode.ai/zen/go/v1', api: 'openai-completions', keyRef: 'OPENCODE_GO_API_KEY', typedKey: null, headers: null })
})

await ok('the profile\'s address, protocol and key reference win over the catalogue\'s', () => {
  const t = resolveTarget({ route: 'x' }, { baseURL: 'https://gw.example/v1', api: 'openai-responses', apiKeyEnv: 'GW_KEY', headers: { 'x-team': 'a' } }, OPENCODE_ENTRY)
  assert.deepEqual(t, { ok: true, baseURL: 'https://gw.example/v1', api: 'openai-responses', keyRef: 'GW_KEY', typedKey: null, headers: { 'x-team': 'a' } })
})

await ok('with no profile the catalogue\'s own key reference is used; a name that is not a reference is dropped', () => {
  assert.equal(resolveTarget({ route: 'opencode-go' }, null, OPENCODE_ENTRY).keyRef, 'OPENCODE_API_KEY')
  assert.equal(resolveTarget({ route: 'x' }, { baseURL: 'https://gw.example/v1', apiKeyEnv: 'has space; rm -rf' }, null).keyRef, null)
})

await ok('an address typed by the page is followed only with a key typed beside it; alone, it is not (the saved key must not follow it)', () => {
  const both = resolveTarget({ route: 'opencode-go', baseURL: 'https://other.example/v1', key: KEY, api: 'openai-responses' }, OPENCODE_PROFILE, OPENCODE_ENTRY)
  assert.deepEqual([both.ok, both.baseURL, both.api, both.typedKey], [true, 'https://other.example/v1', 'openai-responses', KEY])
  assert.deepEqual(resolveTarget({ route: 'opencode-go', baseURL: 'https://other.example/v1' }, OPENCODE_PROFILE, OPENCODE_ENTRY), { ok: false, error: 'foreign-endpoint' })
  // the saved address, retyped as it is, is the saved address
  assert.equal(resolveTarget({ route: 'opencode-go', baseURL: 'https://opencode.ai/zen/go/v1/' }, OPENCODE_PROFILE, OPENCODE_ENTRY).baseURL, 'https://opencode.ai/zen/go/v1')
  // a typed key alone goes to the saved address
  assert.equal(resolveTarget({ route: 'opencode-go', key: KEY }, OPENCODE_PROFILE, OPENCODE_ENTRY).baseURL, 'https://opencode.ai/zen/go/v1')
})

await ok('no address known, a refused address, an unreadable protocol, a malformed key: each is said before any request', () => {
  assert.deepEqual(resolveTarget({ route: 'mine' }, { apiKeyEnv: 'K' }, null), { ok: false, error: 'no-endpoint' })
  assert.deepEqual(resolveTarget({ route: 'mine' }, { baseURL: 'http://evil.example/v1' }, null), { ok: false, error: 'bad-endpoint' })
  assert.deepEqual(resolveTarget({ route: 'mine' }, { baseURL: 'https://gw.example/v1', api: 'google-generative-ai' }, null), { ok: false, error: 'unsupported-protocol' })
  assert.deepEqual(resolveTarget({ route: 'mine', key: 'short' }, { baseURL: 'https://gw.example/v1' }, null), { ok: false, error: 'bad-key' })
})

await ok('the profile is read through the settings service whichever way it words its answer; a broken service reads as no profile', async () => {
  const ns = { ns: 'llm-pi-ai', value: { providers: { a: { apiKeyEnv: 'A_KEY' } } } }
  assert.deepEqual(await profileOf({ describe: async () => [ns, { ns: 'other', value: {} }] }, 'a'), { apiKeyEnv: 'A_KEY' })
  assert.deepEqual(await profileOf({ describe: async () => ({ ok: true, value: { namespaces: [ns] } }) }, 'a'), { apiKeyEnv: 'A_KEY' })
  assert.equal(await profileOf({ describe: async () => [ns] }, 'b'), null)
  assert.equal(await profileOf({ describe: async () => { throw new Error('down') } }, 'a'), null)
  assert.equal(await profileOf(undefined, 'a'), null)
})

await ok('the key is the credentials service\'s value for a reference; nothing usable reads as no key', async () => {
  assert.equal(await keyFor({ resolve: async (r) => (r === 'A_KEY' ? { value: ' ' + KEY + ' ', source: 'env' } : undefined) }, 'A_KEY'), KEY)
  assert.equal(await keyFor({ resolve: async () => undefined }, 'A_KEY'), null)
  assert.equal(await keyFor({ resolve: async () => ({ value: 'has space in it' }) }, 'A_KEY'), null)
  assert.equal(await keyFor({ resolve: async () => { throw new Error('locked') } }, 'A_KEY'), null)
  assert.equal(await keyFor({ resolve: async () => ({ value: KEY }) }, null), null)
  assert.equal(await keyFor(undefined, 'A_KEY'), null)
})

// ── the request itself ──
await ok('the request is one GET, with no redirect followed and a timeout', async () => {
  const { f, seen } = fakeFetch(200, { data: [{ id: 'm1' }] })
  const r = await fetchLive({ baseURL: 'https://opencode.ai/zen/go/v1', api: 'openai-completions', key: KEY, fetch: f })
  assert.deepEqual(r, { ok: true, models: [{ id: 'm1', name: 'm1' }], url: 'https://opencode.ai/zen/go/v1/models' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].init.method, 'GET')
  assert.equal(seen[0].init.redirect, 'error')
  assert.ok(seen[0].init.signal !== undefined)
})

await ok('a refusal is said with the provider\'s own words and its status; a network failure and a redirect are « unreachable »', async () => {
  const a = await fetchLive({ baseURL: 'https://api.anthropic.com/v1', api: 'anthropic-messages', key: KEY, fetch: fakeFetch(400, { type: 'error', error: { type: 'invalid_request_error', message: 'This API key is not scoped to a workspace.' } }).f })
  assert.deepEqual(a, { ok: false, error: 'refused', status: 400, detail: 'This API key is not scoped to a workspace.' })
  const b = await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(401, 'plain text').f })
  assert.deepEqual(b, { ok: false, error: 'refused', status: 401, detail: '' })
  assert.deepEqual(await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(new Error('ECONNREFUSED')).f }), { ok: false, error: 'unreachable' })
  assert.deepEqual(await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(new TypeError('redirect mode is set to error')).f }), { ok: false, error: 'unreachable' })
})

await ok('a reply that is not JSON, not a model list, or larger than the ceiling is refused, not parsed', async () => {
  assert.deepEqual(await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(200, '<html>login</html>').f }), { ok: false, error: 'bad-reply' })
  assert.deepEqual(await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(200, { hello: 'world' }).f }), { ok: false, error: 'bad-reply' })
  const huge = '{"data":[' + '{"id":"a"},'.repeat(Math.ceil(MAX_RESPONSE_BYTES / 10) + 10) + '{"id":"z"}]}'
  assert.deepEqual(await fetchLive({ baseURL: 'https://x.example/v1', api: 'openai-completions', key: KEY, fetch: fakeFetch(200, huge).f }), { ok: false, error: 'too-big' })
})

// ── the whole answer: the two providers of the report ──
const opencodeGo = Array.from({ length: 29 }, (_, i) => ({ id: 'model-' + String(i + 1), name: 'Model ' + String(i + 1) }))
const services = (extra = {}) => ({
  settings: { describe: async () => [{ ns: 'llm-pi-ai', value: { providers: { 'opencode-go': OPENCODE_PROFILE, anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY', models: [{ id: 'claude-opus-5-5' }] } } } }] },
  credentials: { resolve: async (ref) => ({ ref, value: KEY, source: 'store' }) },
  ...extra,
})

await ok('opencode-go: the whole live list (29, not the 18 of one protocol) is asked at the catalogue\'s address with the stored key', async () => {
  const { f, seen } = fakeFetch(200, { object: 'list', data: opencodeGo })
  const r = await liveModels({ route: 'opencode-go' }, { ...services(), entry: OPENCODE_ENTRY, fetch: f })
  assert.equal(r.ok, true)
  assert.equal(r.models.length, 29)
  assert.equal(seen[0].url, 'https://opencode.ai/zen/go/v1/models')
  assert.equal(seen[0].init.headers.authorization, 'Bearer ' + KEY)
})

await ok('anthropic: asked at its own root with x-api-key and the version, and its refusal comes back in its own words', async () => {
  const { f, seen } = fakeFetch(400, { error: { message: 'This API key is not scoped to a workspace' } })
  const r = await liveModels({ route: 'anthropic' }, { ...services(), entry: { id: 'anthropic', env: 'ANTHROPIC_API_KEY', url: 'https://api.anthropic.com/v1' }, fetch: f })
  assert.equal(seen[0].url, 'https://api.anthropic.com/v1/models?limit=1000')
  assert.equal(seen[0].init.headers['x-api-key'], KEY)
  assert.equal(seen[0].init.headers['anthropic-version'], '2023-06-01')
  assert.deepEqual(r, { ok: false, error: 'refused', status: 400, detail: 'This API key is not scoped to a workspace' })
})

await ok('a key typed in the form is the one used; with no key anywhere the list is still asked, with no auth header', async () => {
  const typed = 'sk-typed-9999999999'
  const a = fakeFetch(200, { data: [] })
  await liveModels({ route: 'opencode-go', key: typed }, { ...services(), entry: OPENCODE_ENTRY, fetch: a.f })
  assert.equal(a.seen[0].init.headers.authorization, 'Bearer ' + typed)
  const b = fakeFetch(401, {})
  const r = await liveModels({ route: 'opencode-go' }, { settings: services().settings, entry: OPENCODE_ENTRY, fetch: b.f })
  assert.equal(b.seen[0].init.headers.authorization, undefined)
  assert.equal(r.status, 401)
})

await ok('the answer never carries the key', async () => {
  const body = JSON.stringify(await liveModels({ route: 'opencode-go', key: KEY }, { ...services(), entry: OPENCODE_ENTRY, fetch: fakeFetch(200, { data: opencodeGo }).f }))
  assert.ok(!body.includes(KEY))
  const refused = JSON.stringify(await liveModels({ route: 'opencode-go' }, { ...services(), entry: OPENCODE_ENTRY, fetch: fakeFetch(401, { error: { message: 'bad' } }).f }))
  assert.ok(!refused.includes(KEY))
})

await ok('a route that is not a slug is refused before anything is read', async () => {
  const { f, seen } = fakeFetch(200, {})
  for (const bad of ['', '../x', 'a b', '__proto__/x', 'x'.repeat(80), 12, null, undefined]) assert.deepEqual(await liveModels({ route: bad }, { ...services(), fetch: f }), { ok: false, error: 'bad-route' }, JSON.stringify(bad))
  assert.equal(seen.length, 0)
})

// ── the route ──
const mount = (svc, options) => {
  const routes = new Map()
  kbLiveMount((r) => routes.set(r.path, r.handler), () => svc, options)
  return routes.get('/kybernos-models/models/live')
}
const call = async (handler, { method = 'POST', origin = 'http://127.0.0.1:3080', body = {}, headers } = {}) => {
  const req = {
    method,
    headers: headers !== undefined ? headers : (origin === null ? {} : (origin === 'http://127.0.0.1:3080' ? browserHeaders() : { origin, cookie: browserHeaders().cookie })),
    socket: { localPort: 3080 },
    on(ev, cb) { if (ev === 'data') setTimeout(() => cb(JSON.stringify(body)), 0); if (ev === 'end') setTimeout(cb, 1) },
  }
  let status = 0
  let text = ''
  const res = { writeHead(s) { status = s }, end(t) { text = t } }
  await handler(req, res)
  return { status, json: text === '' ? null : JSON.parse(text) }
}

await ok('the route answers the list to a same-origin POST, with its source and no key', async () => {
  const { f } = fakeFetch(200, { data: opencodeGo })
  const r = await call(mount(services(), { fetch: f }), { body: { route: 'opencode-go' } })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.source, 'live')
  assert.equal(r.json.url, 'https://opencode.ai/zen/go/v1/models')
  assert.equal(r.json.models.length, 29)
  assert.ok(!JSON.stringify(r.json).includes(KEY))
})

await ok('the route refuses a foreign origin, a missing origin, a missing session and any other method: no request leaves the machine', async () => {
  const { f, seen } = fakeFetch(200, { data: [] })
  const h = mount(services(), { fetch: f })
  assert.equal((await call(h, { origin: 'https://evil.example', body: { route: 'opencode-go' } })).status, 403)
  assert.equal((await call(h, { origin: null, body: { route: 'opencode-go' } })).status, 403)
  assert.equal((await call(h, { headers: { origin: 'http://127.0.0.1:3080' }, body: { route: 'opencode-go' } })).status, 401, 'the right Origin and no session cookie')
  assert.equal((await call(h, { method: 'GET' })).status, 405)
  assert.equal(seen.length, 0)
})

await ok('the route says why there is no live list: a refusal is a 200 the page reads, a caller mistake is a 400', async () => {
  const h = mount(services(), { fetch: fakeFetch(401, {}).f })
  const refused = await call(h, { body: { route: 'opencode-go' } })
  assert.equal(refused.status, 200)
  assert.deepEqual([refused.json.ok, refused.json.error, refused.json.status], [false, 'refused', 401])
  assert.equal((await call(h, { body: { route: '../x' } })).status, 400)
  assert.equal((await call(h, { body: { route: 'opencode-go', key: 'x' } })).status, 400)
  const none = await call(mount({}, { fetch: fakeFetch(200, {}).f }), { body: { route: 'unknown-route' } })
  assert.deepEqual([none.status, none.json.error], [200, 'no-endpoint'])
})

await ok('a host with no settings or credentials service still answers (the route is read, the key is simply absent)', async () => {
  const r = await call(mount({}, { fetch: fakeFetch(200, { data: [{ id: 'm1' }] }).f }), { body: { route: 'opencode-go' } })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
})


// ── which protocol does a model speak? ──
// A provider that answers per protocol: `plan` maps a path suffix to a status.
const protocolFetch = (plan) => {
  const seen = []
  const f = async (url, init) => {
    seen.push({ url, init })
    const hit = Object.keys(plan).find((k) => String(url).endsWith(k))
    if (hit === undefined) return new Response('{}', { status: 404 })
    if (plan[hit] instanceof Error) throw plan[hit]
    return new Response(plan[hit] === 200 ? '{"ok":true}' : '{"error":{"message":"no"}}', { status: plan[hit] })
  }
  return { f, seen }
}
const GO = 'https://opencode.ai/inference/go/v1'

await ok('the probe tries OpenAI chat, then Anthropic messages, then OpenAI responses, and stops at the first that answers 2xx', async () => {
  const a = protocolFetch({ '/chat/completions': 200 })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'minimax-m3.1-flash-free', key: KEY, fetch: a.f }), { ok: true, api: 'openai-completions', baseURL: GO })
  assert.equal(a.seen.length, 1)
  const b = protocolFetch({ '/chat/completions': 400, '/v1/messages': 200 })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: b.f }), { ok: true, api: 'anthropic-messages', baseURL: 'https://opencode.ai/inference/go' })
  assert.deepEqual(b.seen.map((x) => x.url), [GO + '/chat/completions', 'https://opencode.ai/inference/go/v1/messages'])
  const c = protocolFetch({ '/chat/completions': 404, '/v1/messages': 400, '/responses': 200 })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: c.f }), { ok: true, api: 'openai-responses', baseURL: GO })
})

await ok('each protocol is probed with its own auth header and one token, a POST with no redirect', async () => {
  const a = protocolFetch({ '/responses': 200 })
  await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: a.f })
  const [chat, msgs, resp] = a.seen
  assert.equal(chat.init.headers.authorization, 'Bearer ' + KEY)
  assert.equal(JSON.parse(chat.init.body).max_tokens, 1)
  assert.equal(msgs.init.headers['x-api-key'], KEY)
  assert.equal(msgs.init.headers['anthropic-version'], '2023-06-01')
  assert.equal(JSON.parse(msgs.init.body).max_tokens, 1)
  assert.equal(resp.init.headers.authorization, 'Bearer ' + KEY)
  for (const s of a.seen) { assert.equal(s.init.method, 'POST'); assert.equal(s.init.redirect, 'error'); assert.ok(s.init.signal !== undefined) }
})

await ok('a refused key, a rate limit or a network failure stop the search (they say nothing about the protocol); no answer anywhere says so', async () => {
  const a = protocolFetch({ '/chat/completions': 401 })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: a.f }), { ok: false, error: 'refused', status: 401 })
  assert.equal(a.seen.length, 1)
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: protocolFetch({ '/chat/completions': 429 }).f }), { ok: false, error: 'rate-limited', status: 429 })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: protocolFetch({ '/chat/completions': new Error('ECONNREFUSED') }).f }), { ok: false, error: 'unreachable' })
  assert.deepEqual(await probeProtocol({ baseURL: GO, model: 'm', key: KEY, fetch: protocolFetch({}).f }), { ok: false, error: 'unknown-protocol', status: 404 })
})

await ok('a model id that could carry anything but a model is refused before any request', async () => {
  const a = protocolFetch({ '/chat/completions': 200 })
  for (const bad of ['', ' ', 'a b', '../x', 'x'.repeat(200), 'a"b', 'a\nb', 12, null, undefined]) assert.deepEqual(await probeProtocol({ baseURL: GO, model: bad, key: KEY, fetch: a.f }), { ok: false, error: 'bad-model' }, JSON.stringify(bad))
  assert.equal(a.seen.length, 0)
})

await ok('the route\'s address for each protocol: Anthropic\'s is the root, the others keep their /v1', () => {
  assert.equal(baseFor('anthropic-messages', 'https://opencode.ai/inference/go/v1/'), 'https://opencode.ai/inference/go')
  assert.equal(baseFor('openai-completions', 'https://opencode.ai/inference/go/v1/'), 'https://opencode.ai/inference/go/v1')
  assert.deepEqual(PROBES.map((p) => p.api), ['openai-completions', 'anthropic-messages', 'openai-responses'])
})

await ok('the probe asks the address and the key of the provider\'s profile, never the caller\'s, and never returns the key', async () => {
  const a = protocolFetch({ '/chat/completions': 200 })
  const r = await probeModel({ route: 'opencode-go', model: 'minimax-m3.1-flash-free', baseURL: 'https://evil.example/v1', key: 'sk-evil-9999999999' }, { ...services(), entry: OPENCODE_ENTRY, fetch: a.f })
  assert.deepEqual(r, { ok: true, api: 'openai-completions', baseURL: 'https://opencode.ai/zen/go/v1' })
  assert.equal(a.seen[0].url, 'https://opencode.ai/zen/go/v1/chat/completions')
  assert.equal(a.seen[0].init.headers.authorization, 'Bearer ' + KEY)
  assert.ok(!JSON.stringify(r).includes(KEY))
  assert.deepEqual(await probeModel({ route: '../x', model: 'm' }, { ...services(), fetch: a.f }), { ok: false, error: 'bad-route' })
  assert.deepEqual(await probeModel({ route: 'opencode-go', model: 'a b' }, { ...services(), fetch: a.f }), { ok: false, error: 'bad-model' })
})

await ok('the probe route is a POST of the signed-in page only: foreign origin, no session and other methods are refused with no request leaving', async () => {
  const { f, seen } = fakeFetch(200, {})
  const routes = new Map()
  kbLiveMount((r) => routes.set(r.path, r.handler), () => services(), { fetch: f })
  const h = routes.get('/kybernos-models/models/probe')
  assert.ok(h !== undefined)
  assert.equal((await call(h, { origin: 'https://evil.example', body: { route: 'opencode-go', model: 'm' } })).status, 403)
  assert.equal((await call(h, { origin: null, body: { route: 'opencode-go', model: 'm' } })).status, 403)
  assert.equal((await call(h, { headers: { origin: 'http://127.0.0.1:3080' }, body: { route: 'opencode-go', model: 'm' } })).status, 401)
  assert.equal((await call(h, { method: 'GET' })).status, 405)
  assert.equal(seen.length, 0)
  assert.equal((await call(h, { body: { route: 'opencode-go', model: 'a b' } })).status, 400)
  const ok1 = await call(h, { body: { route: 'opencode-go', model: 'minimax-m3.1-flash-free' } })
  assert.equal(ok1.status, 200)
  assert.equal(ok1.json.ok, true)
})

// ── the refresh: ask once, append what is new, never remove, never overwrite a tuned model ──
const LIVE_WITH_SUBQ = { data: [
  { id: 'hy3', name: 'Hy3', context_length: 999999 },
  { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', context_length: 131072, max_output_tokens: 8192 },
  { id: 'brand-new', architecture: { input_modalities: ['text', 'image'] } },
] }
const refreshSettings = (providers) => ({
  describe: async () => [{ ns: 'llm-pi-ai', revision: 7, user: { providers }, value: { providers } }],
})
const refreshCredentials = { resolve: async (ref) => ({ ref, value: KEY, source: 'store' }) }

await ok('the merge keeps every existing entry exactly as tuned except its name, which follows the live name, keeps a model the live list no longer has, and appends only the new ones', () => {
  const existing = [{ id: 'hy3', name: 'My Hy3', contextWindow: 262144, compat: { x: 1 } }, { id: 'retired-but-kept' }, 'plain-string-id']
  const m = mergeLiveModels(existing, [
    { id: 'hy3', name: 'Hy3', contextWindow: 999999 },
    { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', contextWindow: 131072, maxTokens: 8192 },
    { id: 'bare' },
    { id: 'subq-savant-1.4-free' },
  ])
  assert.deepEqual(m.added, ['subq-savant-1.4-free', 'bare'])
  assert.deepEqual(m.renamed, ['hy3'])
  assert.deepEqual(m.models[0], { id: 'hy3', name: 'Hy3', contextWindow: 262144, compat: { x: 1 } })
  assert.deepEqual(m.models[1], { id: 'retired-but-kept' })
  assert.equal(m.models[2], 'plain-string-id')
  assert.deepEqual(m.models[3], { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', contextWindow: 131072, maxTokens: 8192 })
  assert.deepEqual(m.models[4], { id: 'bare' })
  assert.deepEqual(existing.length, 3, 'the input list is not mutated')
  assert.equal(existing[0].name, 'My Hy3', 'the input entry is not mutated either')
})

await ok('a model renamed upstream (1017 → 1214) takes the live name only: its tuned contextWindow beats the live one, nothing is added', () => {
  const m = mergeLiveModels(
    [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', contextWindow: 262144 }],
    [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1214', contextWindow: 999999 }],
  )
  assert.deepEqual(m.added, [])
  assert.deepEqual(m.renamed, ['deepseek-v4.1-flash-1017'])
  assert.deepEqual(m.models, [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1214', contextWindow: 262144 }])
  // a bare live id (name === id) never wipes a display name, and an empty live name renames nothing
  const bare = mergeLiveModels([{ id: 'a', name: 'Pretty A' }], [{ id: 'a', name: 'a' }, { id: 'a', name: '' }])
  assert.deepEqual(bare.renamed, [])
  assert.equal(bare.models[0].name, 'Pretty A')
})

await ok('a rename-only refresh writes the list exactly once; a no-change refresh writes nothing', async () => {
  const renamedLive = { data: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1214', context_length: 999999 }] }
  const writes = []
  const r = await refreshProviderModels('opencode-go', {
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', contextWindow: 262144 }] } }),
    credentials: refreshCredentials, entry: OPENCODE_ENTRY, fetch: fakeFetch(200, renamedLive).f,
    writeModels: async (route, models, revision) => { writes.push({ route, models, revision }) },
  })
  assert.deepEqual(r, { route: 'opencode-go', status: 'ok', added: [], renamed: ['deepseek-v4.1-flash-1017'] })
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].models, [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1214', contextWindow: 262144 }])
  const none = []
  const same = await refreshProviderModels('opencode-go', {
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1214', contextWindow: 262144 }] } }),
    credentials: refreshCredentials, entry: OPENCODE_ENTRY, fetch: fakeFetch(200, renamedLive).f,
    writeModels: async () => { none.push(1) },
  })
  assert.deepEqual(same, { route: 'opencode-go', status: 'ok', added: [], renamed: [] })
  assert.equal(none.length, 0)
})

await ok('one provider\'s refresh writes the merged list at the read revision, with subq-savant-1.4-free among the additions', async () => {
  const writes = []
  const { f } = fakeFetch(200, LIVE_WITH_SUBQ)
  const r = await refreshProviderModels('opencode-go', {
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'hy3', contextWindow: 262144 }] } }),
    credentials: refreshCredentials, entry: OPENCODE_ENTRY, fetch: f,
    writeModels: async (route, models, revision) => { writes.push({ route, models, revision }) },
  })
  assert.deepEqual(r, { route: 'opencode-go', status: 'ok', added: ['subq-savant-1.4-free', 'brand-new'], renamed: ['hy3'] })
  assert.equal(writes.length, 1)
  assert.deepEqual([writes[0].route, writes[0].revision], ['opencode-go', 7])
  assert.deepEqual(writes[0].models.map((x) => x.id), ['hy3', 'subq-savant-1.4-free', 'brand-new'])
  assert.equal(writes[0].models[0].contextWindow, 262144, 'the tuned contextWindow is not overwritten by the live one')
  assert.deepEqual(writes[0].models[2].input, ['text', 'image'])
  assert.ok(!JSON.stringify(r).includes(KEY))
})

await ok('a refresh with no stored key is skipped cleanly and asks nothing; a catalog route with no declared list is not materialised', async () => {
  const { f, seen } = fakeFetch(200, LIVE_WITH_SUBQ)
  const noKey = await refreshProviderModels('opencode-go', {
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'hy3' }] } }),
    credentials: { resolve: async () => undefined }, entry: OPENCODE_ENTRY, fetch: f, writeModels: async () => {},
  })
  assert.deepEqual(noKey, { route: 'opencode-go', status: 'skipped', added: [], renamed: [], reason: 'no-key' })
  assert.equal(seen.length, 0)
  const noList = await refreshProviderModels('opencode-go', {
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY' } }),
    credentials: refreshCredentials, entry: OPENCODE_ENTRY, fetch: f, writeModels: async () => {},
  })
  assert.deepEqual(noList, { route: 'opencode-go', status: 'skipped', added: [], renamed: [], reason: 'no-declared-list' })
  assert.equal(seen.length, 0)
  const absent = await refreshProviderModels('opencode-go', { settings: refreshSettings({}), credentials: refreshCredentials, entry: null, fetch: f })
  assert.deepEqual(absent, { route: 'opencode-go', status: 'skipped', added: [], renamed: [], reason: 'not-configured' })
})

await ok('one provider failing (refused, then unreachable) never stops the others, and nothing is written for it', async () => {
  const providers = {
    'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'hy3' }] },
    broken: { apiKeyEnv: 'BROKEN_KEY', baseURL: 'https://broken.example/v1', models: [{ id: 'b1' }] },
    down: { apiKeyEnv: 'DOWN_KEY', baseURL: 'https://down.example/v1', models: [{ id: 'd1' }] },
  }
  const f = async (url) => {
    if (String(url).startsWith('https://broken.example')) return new Response('{"error":{"message":"no"}}', { status: 401 })
    if (String(url).startsWith('https://down.example')) throw new Error('ECONNREFUSED')
    return new Response(JSON.stringify(LIVE_WITH_SUBQ), { status: 200 })
  }
  const writes = []
  const results = await refreshAllProviders({
    settings: refreshSettings(providers), credentials: refreshCredentials, fetch: f, concurrency: 2,
    entryFor: (route) => (route === 'opencode-go' ? OPENCODE_ENTRY : null),
    writeModels: async (route, models) => { writes.push(route) },
  })
  assert.deepEqual(results.map((r) => [r.route, r.status]), [['opencode-go', 'ok'], ['broken', 'error'], ['down', 'error']])
  assert.deepEqual(results[1].error, 'refused')
  assert.deepEqual(results[2].error, 'unreachable')
  assert.deepEqual(writes, ['opencode-go'])
})

await ok('a revision conflict re-reads and re-merges once instead of losing the other write', async () => {
  let revision = 7
  let models = [{ id: 'hy3', contextWindow: 111 }]
  const settings = { describe: async () => [{ ns: 'llm-pi-ai', revision, user: { providers: { 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models } } }, value: { providers: { 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models } } } }] }
  let writes = 0
  const r = await refreshProviderModels('opencode-go', {
    settings, credentials: refreshCredentials, entry: OPENCODE_ENTRY, fetch: fakeFetch(200, LIVE_WITH_SUBQ).f,
    writeModels: async (route, next, rev) => {
      writes += 1
      if (writes === 1) { models = [{ id: 'hy3', contextWindow: 222 }, { id: 'someone-else' }]; revision = 8; const e = new Error('conflict'); e.code = 'settings/conflict'; throw e }
      assert.equal(rev, 8, 'the retry writes at the fresh revision')
      assert.deepEqual(next.map((x) => x.id), ['hy3', 'someone-else', 'subq-savant-1.4-free', 'brand-new'])
      assert.equal(next[0].contextWindow, 222, 'the concurrent tuning wins over the stale read')
      models = next
    },
  })
  assert.equal(r.status, 'ok')
  assert.equal(writes, 2)
})

await ok('the refresh route answers one provider and all of them, signed-in only, and never carries the key', async () => {
  const routes = new Map()
  kbLiveMount((r) => routes.set(r.path, r.handler), () => ({
    settings: refreshSettings({ 'opencode-go': { apiKeyEnv: 'OPENCODE_GO_API_KEY', models: [{ id: 'hy3' }] } }),
    credentials: refreshCredentials,
  }), { fetch: fakeFetch(200, LIVE_WITH_SUBQ).f, writeModels: async () => {} })
  const h = routes.get('/kybernos-models/models/refresh')
  assert.ok(h !== undefined)
  assert.equal((await call(h, { origin: 'https://evil.example', body: {} })).status, 403)
  assert.equal((await call(h, { headers: { origin: 'http://127.0.0.1:3080' }, body: {} })).status, 401)
  assert.equal((await call(h, { method: 'GET' })).status, 405)
  const one = await call(h, { body: { route: 'opencode-go' } })
  assert.equal(one.status, 200)
  assert.deepEqual(one.json.added, ['subq-savant-1.4-free', 'brand-new'])
  assert.ok(!JSON.stringify(one.json).includes(KEY))
  const all = await call(h, { body: {} })
  assert.equal(all.json.ok, true)
  assert.deepEqual(all.json.results.map((r) => r.route), ['opencode-go'])
  assert.equal((await call(h, { body: { route: '../x' } })).status, 400)
})

// ── Vercel Token Pass: a curated catalogue list on a gateway that lists hundreds of models ──
{
  const catalog = JSON.parse(readFileSync(new URL('./provider-catalog.json', import.meta.url), 'utf8'))
  const tok = catalog.providers.find((p) => p.id === 'vercel-token-pass')
  const WANT = ['moonshotai/kimi-k3', 'moonshotai/kimi-k3.1-pro', 'zai/glm-5.3', 'zai/glm-5.3-flash', 'zai/glm-5.4',
    'deepseek/deepseek-v4.1-flash', 'deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v4.1-flash-1214', 'amazon/ergo-1.0']

  await ok('the catalogue ships Vercel Token Pass on the AI Gateway endpoint with exactly its nine featured models', () => {
    assert.ok(tok !== undefined)
    assert.equal(tok.nom, 'Vercel Token Pass')
    assert.equal(tok.env, 'AI_GATEWAY_API_KEY')
    assert.equal(tok.url, 'https://ai-gateway.vercel.sh/v1')
    assert.equal(tok.logo, true)
    assert.deepEqual(tok.models.map((m) => m.id), WANT)
    assert.equal(curatedListing(null), null)
    assert.equal(curatedListing({}), null)
    assert.equal(curatedListing({ models: [] }), null)
    assert.deepEqual(curatedListing(tok).map((m) => m.id), WANT)
    assert.deepEqual(curatedListing(tok)[0], { id: 'moonshotai/kimi-k3', name: 'Kimi K3', contextWindow: 1000000, maxTokens: 131072, inputModalities: ['text', 'image'] })
    assert.deepEqual(curatedListing(tok)[2], { id: 'zai/glm-5.3', name: 'GLM 5.3', contextWindow: 1000000, maxTokens: 131072, inputModalities: ['text'] })
  })

  await ok('the live answer of Vercel Token Pass is cut to the curated nine, in curated order; the gateway still answers once', async () => {
    const full = { data: [
      { id: 'openai/gpt-9', name: 'Elsewhere', context_window: 400000 },
      ...tok.models.map((m) => ({ id: m.id, name: m.name, context_window: m.contextWindow, max_output_tokens: m.maxTokens, modalities: { input: m.input } })),
      { id: 'alibaba/qwen-max', name: 'Not Token Pass' },
    ] }
    const { f, seen } = fakeFetch(200, full)
    const r = await liveModels({ route: 'vercel-token-pass' }, { ...services(), entry: tok, fetch: f })
    assert.equal(r.ok, true)
    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, 'https://ai-gateway.vercel.sh/v1/models')
    assert.deepEqual(r.models.map((m) => m.id), WANT)
    assert.equal(r.models.length, 9)
    assert.equal(r.models[0].name, 'Kimi K3')
    assert.equal(r.models[0].contextWindow, 1000000)
    assert.equal(r.models[0].maxTokens, 131072)
    assert.deepEqual(r.models[0].inputModalities, ['text', 'image'])
    assert.ok(!JSON.stringify(r).includes('openai/gpt-9'))
  })

  await ok('a refused Vercel key is still refused, never hidden behind the curated list', async () => {
    const r = await liveModels({ route: 'vercel-token-pass' }, { ...services(), entry: tok, fetch: fakeFetch(401, { error: { message: 'bad key' } }).f })
    assert.equal(r.ok, false)
    assert.equal(r.error, 'refused')
    assert.equal(r.status, 401)
  })

  await ok('the refresh of Vercel Token Pass adds only missing curated models and never the rest of the gateway', async () => {
    const writes = []
    const full = { data: [{ id: 'openai/gpt-9' }, { id: 'alibaba/qwen-max' }, ...tok.models.map((m) => ({ id: m.id, name: m.name }))] }
    const r = await refreshProviderModels('vercel-token-pass', {
      settings: refreshSettings({ 'vercel-token-pass': { apiKeyEnv: 'AI_GATEWAY_API_KEY', models: [{ id: 'moonshotai/kimi-k3', name: 'Kimi K3' }] } }),
      credentials: refreshCredentials, entry: tok, fetch: fakeFetch(200, full).f,
      writeModels: async (route, models, revision) => { writes.push({ route, models, revision }) },
    })
    assert.equal(r.status, 'ok')
    assert.deepEqual(r.added, WANT.slice(1))
    assert.equal(writes.length, 1)
    assert.deepEqual(writes[0].models.map((m) => m.id), WANT)
    assert.ok(!JSON.stringify(writes[0].models).includes('openai/gpt-9'))
  })
}

console.log(n + ' checks passed')
