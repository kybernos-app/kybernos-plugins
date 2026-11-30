// « Does my local server really have the models my profile declares? » — the check the engine does not make, and the one that
// tells a person before a turn fails on a 404 instead of after.
//
//   node packages/kybernos-models/test-declared-check.mjs
import assert from 'node:assert/strict'
import { checkDeclared, declaredAgainstLive, declaredOf } from './live-models.mjs'
import { kbDeclaredScan, kbLocalRoutes } from './index.js'

let n = 0
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n += 1; console.log('  ✓ ' + label) })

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

// A profile as the host reads it: `describe()` -> namespaces -> llm-pi-ai -> providers.
const settingsOf = (providers) => ({ describe: async () => [{ ns: 'llm-pi-ai', value: { providers } }] })
const OLLAMA = { api: 'openai-completions', baseURL: 'http://127.0.0.1:11434/v1', models: [{ id: 'qwen:4b' }, { id: 'ghost:70b' }] }

// ── what a profile declares ──
await ok('declared ids come from `{id}`, from `{model}` and from bare strings, in order, without repeats', () => {
  assert.deepEqual(declaredOf({ models: [{ id: 'a' }, { model: 'b' }, 'c', 'a', { id: '' }, {}] }), ['a', 'b', 'c'])
  assert.deepEqual(declaredOf(null, ['x', 'x', ' y ']), ['x', 'y'])
  assert.deepEqual(declaredOf({ models: [] }), [])
  assert.deepEqual(declaredOf({ models: 'solo' }), ['solo'])
})

await ok('the comparison says installed or missing, and counts both', () => {
  const r = declaredAgainstLive(['a', 'b', 'c'], [{ id: 'a' }, 'c', { id: 'd' }])
  assert.deepEqual(r.missing, ['b'])
  assert.equal(r.declared, 3)
  assert.equal(r.installed, 2)
  assert.deepEqual(r.models, [{ id: 'a', installed: true }, { id: 'b', installed: false }, { id: 'c', installed: true }])
})

await ok('nothing declared means nothing missing', () => {
  assert.deepEqual(declaredAgainstLive([], [{ id: 'a' }]), { declared: 0, installed: 0, missing: [], models: [] })
})

// ── the check over the wire ──
await ok('a declared model the server does not list is named', async () => {
  const { f, seen } = fakeFetch(200, { data: [{ id: 'qwen:4b' }] })
  const out = await checkDeclared({ route: 'ollama-local' }, { settings: settingsOf({ 'ollama-local': OLLAMA }), credentials: null, fetch: f })
  assert.equal(out.ok, true)
  assert.equal(out.reachable, true)
  assert.deepEqual(out.missing, ['ghost:70b'])
  assert.equal(out.installed, 1)
  assert.equal(seen.length, 1)
  assert.match(seen[0].url, /\/v1\/models$/)
})

await ok('a server that is off is « reachable: false », never « not installed »', async () => {
  const out = await checkDeclared({ route: 'ollama-local' }, { settings: settingsOf({ 'ollama-local': OLLAMA }), credentials: null, fetch: fakeFetch(new Error('ECONNREFUSED')).f })
  assert.equal(out.ok, true)
  assert.equal(out.reachable, false)
  assert.equal(out.why, 'unreachable')
  assert.deepEqual(out.missing, [])
  assert.deepEqual(out.models.map((m) => m.installed), [null, null])
})

await ok('a refused key is not a missing model either', async () => {
  const out = await checkDeclared({ route: 'ollama-local' }, { settings: settingsOf({ 'ollama-local': OLLAMA }), credentials: null, fetch: fakeFetch(401, 'nope').f })
  assert.equal(out.ok, true)
  assert.equal(out.reachable, false)
  assert.equal(out.why, 'refused')
  assert.deepEqual(out.missing, [])
})

await ok('a route the profile does not have is refused, not guessed', async () => {
  const out = await checkDeclared({ route: 'nope' }, { settings: settingsOf({ 'ollama-local': OLLAMA }), credentials: null, fetch: fakeFetch(200, { data: [] }).f })
  assert.equal(out.ok, false)
  assert.equal(out.error, 'no-endpoint')
  assert.equal(out.reachable, false)
})

// ── which routes are asked at boot ──
await ok('only the routes that live on this machine or the local network are asked', async () => {
  const routes = await kbLocalRoutes(settingsOf({
    'ollama-local': OLLAMA,
    lmstudio: { baseURL: 'http://192.168.1.20:1234/v1', models: [{ id: 'x' }] },
    openai: { baseURL: 'https://api.openai.com/v1', models: [{ id: 'gpt' }] },
    cloud: { baseURL: 'https://gateway.example/v1' },
    broken: { baseURL: 'not a url' }
  }))
  assert.deepEqual(routes.map((r) => r.route).sort(), ['lmstudio', 'ollama-local'])
})

await ok('a name that only looks local is not asked, loopback written both ways is', async () => {
  const routes = await kbLocalRoutes(settingsOf({
    bare: { baseURL: 'http://localhost' },
    v6: { baseURL: 'http://[::1]:11434/v1' },
    b172: { baseURL: 'http://172.20.0.5:8000/v1' },
    suffix: { baseURL: 'https://localhost.example.com/v1' },
    numeric: { baseURL: 'https://10.1.example.com/v1' },
    private: { baseURL: 'https://192.168.1.20.example.com/v1' },
    userinfo: { baseURL: 'http://localhost@gateway.example/v1' },
    public172: { baseURL: 'http://172.32.0.1/v1' }
  }))
  assert.deepEqual(routes.map((r) => r.route).sort(), ['b172', 'bare', 'v6'])
})

await ok('a settings service that cannot describe anything yields no route and throws nothing', async () => {
  assert.deepEqual(await kbLocalRoutes(null), [])
  assert.deepEqual(await kbLocalRoutes({ describe: async () => { throw new Error('boom') } }), [])
  assert.deepEqual(await kbLocalRoutes({ describe: async () => ({ nonsense: true }) }), [])
})

// ── the boot scan, end to end on the fake server ──
await ok('the scan keeps the answer and says the missing models, without claiming anything when the server is off', async () => {
  const lines = []
  const log = console.log
  console.log = (...a) => lines.push(a.join(' '))
  let first
  let second
  try {
    first = await kbDeclaredScan(() => ({ settings: settingsOf({ 'ollama-local': OLLAMA }) }), { waitMs: 0, fetch: fakeFetch(200, { data: [{ id: 'qwen:4b' }] }).f })
    second = await kbDeclaredScan(() => ({ settings: settingsOf({ 'ollama-local': OLLAMA }) }), { waitMs: 0, fetch: fakeFetch(new Error('ECONNREFUSED')).f })
  } finally { console.log = log }
  assert.equal(first.routes.length, 1)
  assert.deepEqual(first.routes[0].missing, ['ghost:70b'])
  assert.equal(first.routes[0].reachable, true)
  assert.ok(lines.some((l) => /not installed — ghost:70b/.test(l)), lines.join(' | '))
  assert.deepEqual(second.routes[0].missing, [])
  assert.equal(second.routes[0].reachable, false)
  assert.ok(lines.some((l) => /could not ask/.test(l)), lines.join(' | '))
})

await ok('a scan with no services at all is empty and quiet', async () => {
  const out = await kbDeclaredScan(undefined, { waitMs: 0, fetch: fakeFetch(new Error('nope')).f })
  assert.deepEqual(out.routes, [])
})

console.log('\nKYBERNOS MODELS — DECLARED vs INSTALLED — ' + n + ' vérification(s), 0 échec')
