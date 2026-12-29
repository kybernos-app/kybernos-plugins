// Key pool host routes: add a key (vault + sibling profile), list, disable softly, weights, rollback and guards.
//
//   node packages/kybernos-models/test-key-pool-host.mjs
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { kbPoolMount } from './index.js'
import { readPool } from './key-pool.mjs'
import { sessionSource } from './session-guard.mjs'
import { SESSION_SECRET, browserHeaders } from './lib-session-test.mjs'
sessionSource.secret = () => SESSION_SECRET

let n = 0
const ok = (label, fn) => Promise.resolve(fn()).then(() => { n += 1; console.log('  ✓ ' + label) })
const KEY1 = 'sk-vercel-pass-one-0123456789'
const KEY2 = 'sk-vercel-pass-two-0123456789'
const KEY3 = 'sk-vercel-pass-three-0123456789'

const dir = mkdtempSync(join(tmpdir(), 'kb-key-pool-host-'))
let file = ''
let seq = 0

const applyOps = (state, ops) => {
  for (const op of ops) {
    let cur = state
    for (let i = 0; i < op.path.length - 1; i += 1) cur = cur[op.path[i]]
    const last = op.path[op.path.length - 1]
    if (op.op === 'set') cur[last] = JSON.parse(JSON.stringify(op.value))
    else if (op.op === 'unset') delete cur[last]
  }
}

const world = (options = {}) => {
  const settings = {
    state: { providers: { 'vercel-token-pass': { apiKeyEnv: 'VERCEL_TOKEN_PASS_API_KEY', api: 'openai-completions', baseURL: 'https://ai-gateway.vercel.sh/v1', displayName: 'Vercel Token Pass', models: [{ id: 'm1' }, { id: 'm2' }], headers: { 'x-test': '1' } } } },
    revision: 3,
    mutations: [],
    async describe () { return [{ ns: 'llm-pi-ai', value: JSON.parse(JSON.stringify(this.state)), revision: this.revision }] },
    async mutate (ns, ops, rev) {
      this.mutations.push({ ns, ops, rev })
      if (options.failMutate) throw new Error('settings refused')
      applyOps(this.state, ops)
      this.revision += 1
      return { ok: true }
    },
  }
  const credentials = {
    vault: { VERCEL_TOKEN_PASS_API_KEY: KEY1 },
    writes: [],
    async set (ref, value) { if (options.failSet) throw new Error('vault refused'); this.writes.push({ ref, value }); this.vault[ref] = value },
    async unset (ref) { delete this.vault[ref] },
    async resolve (ref) { return this.vault[ref] === undefined ? null : { value: this.vault[ref] } },
  }
  return { settings, credentials }
}

const setup = (options) => {
  seq += 1
  file = join(dir, 'pool-' + String(seq) + '.json')
  return world(options)
}

const mount = (w, clock) => {
  const routes = new Map()
  kbPoolMount((r) => routes.set(r.path, r.handler), () => ({ settings: w.settings, credentials: w.credentials }), file, { now: () => clock.t, random: () => 0 })
  return routes.get('/kybernos-models/pool')
}

const call = async (handler, { method = 'POST', origin = 'http://127.0.0.1:3080', body = {}, headers } = {}) => {
  const req = {
    method,
    headers: headers !== undefined ? headers : (origin === null ? {} : (origin === 'http://127.0.0.1:3080' ? browserHeaders() : { origin, cookie: browserHeaders().cookie })),
    socket: { localPort: 3080 },
    on (ev, cb) { if (ev === 'data') setTimeout(() => cb(JSON.stringify(body)), 0); if (ev === 'end') setTimeout(cb, 1) },
  }
  let status = 0
  let text = ''
  const res = { writeHead (s) { status = s }, end (t) { text = t } }
  await handler(req, res)
  return { status, json: text === '' ? null : JSON.parse(text) }
}

const clock = { t: Date.parse('2026-12-29T22:00:00.000Z') }

await ok('GET lists no pool before any key is pooled, and never returns a vault value', async () => {
  const w = setup()
  const handler = mount(w, clock)
  const r = await call(handler, { method: 'GET' })
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.pools, {})
  assert.equal(JSON.stringify(r.json).includes(KEY1), false)
})

await ok('register records the existing key reference as slot 1 without rewriting the vault or settings', async () => {
  const w = setup()
  const handler = mount(w, clock)
  const r = await call(handler, { body: { route: 'vercel-token-pass', op: 'register' } })
  assert.equal(r.status, 200)
  assert.equal(r.json.entry.ref, 'VERCEL_TOKEN_PASS_API_KEY')
  assert.equal(r.json.existed, false)
  assert.equal(w.credentials.writes.length, 0)
  assert.equal(w.settings.mutations.length, 0)
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_API_KEY, KEY1)
})

await ok('adding a second key keeps Key 1, stores the new key in the vault, and clones a hidden sibling profile', async () => {
  const w = setup()
  const handler = mount(w, clock)
  const r = await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2, label: 'Pass 2' } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.slot, 2)
  const sib = w.settings.state.providers['vercel-token-pass-kbkey2']
  assert.ok(sib !== undefined)
  assert.equal(sib.apiKeyEnv, 'VERCEL_TOKEN_PASS_KBKEY2')
  assert.equal(sib.baseURL, 'https://ai-gateway.vercel.sh/v1')
  assert.equal(sib.api, 'openai-completions')
  assert.deepEqual(sib.models, [{ id: 'm1' }, { id: 'm2' }])
  assert.equal(sib.displayName, 'Vercel Token Pass (key 2)')
  assert.equal(sib.headers['x-test'], '1')
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_KBKEY2, KEY2)
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_API_KEY, KEY1, 'the existing key is untouched')
  const p = readPool(file).pools['vercel-token-pass']
  assert.equal(p.length, 2)
  assert.deepEqual(p.map((e) => e.ref).sort(), ['VERCEL_TOKEN_PASS_API_KEY', 'VERCEL_TOKEN_PASS_KBKEY2'])
  assert.equal(w.settings.mutations.length, 1)
  assert.equal(w.settings.mutations[0].ns, 'llm-pi-ai')
  assert.equal(w.settings.mutations[0].rev, 3)
})

await ok('a third key gets the next sibling route and reference; the list has three entries and no key value', async () => {
  const w = setup()
  const handler = mount(w, clock)
  await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 } })
  const r = await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY3 } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.slot, 3)
  assert.ok(w.settings.state.providers['vercel-token-pass-kbkey3'] !== undefined)
  assert.equal(w.settings.state.providers['vercel-token-pass-kbkey3'].apiKeyEnv, 'VERCEL_TOKEN_PASS_KBKEY3')
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_KBKEY3, KEY3)
  const list = await call(handler, { method: 'GET' })
  assert.equal(list.json.pools['vercel-token-pass'].length, 3)
  for (const secret of [KEY1, KEY2, KEY3]) assert.equal(JSON.stringify(list.json).includes(secret), false)
})

await ok('a provider with no key reference gets one written on its own profile and the key stored', async () => {
  const w = setup()
  w.settings.state.providers['bare'] = { api: 'openai-completions', baseURL: 'https://bare.example/v1', models: [{ id: 'x' }] }
  const handler = mount(w, clock)
  const r = await call(handler, { body: { route: 'bare', op: 'add', key: KEY2 } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  assert.equal(r.json.slot, 1)
  assert.equal(w.settings.state.providers.bare.apiKeyEnv, 'BARE_API_KEY')
  assert.equal(w.credentials.vault.BARE_API_KEY, KEY2)
  assert.equal(w.settings.state.providers['bare-kbkey2'], undefined)
})

await ok('disable is soft: the entry and its vault value stay, with a reason; enable resets it', async () => {
  const w = setup()
  const handler = mount(w, clock)
  await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 } })
  const id = readPool(file).pools['vercel-token-pass'][1].id
  const off = await call(handler, { body: { route: 'vercel-token-pass', op: 'disable', id, reason: 'maintenance' } })
  assert.equal(off.status, 200)
  assert.equal(off.json.entry.disabled, true)
  assert.equal(off.json.entry.disabledReason, 'maintenance')
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_KBKEY2, KEY2, 'the vault value is never deleted')
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_API_KEY, KEY1)
  assert.ok(w.settings.state.providers['vercel-token-pass-kbkey2'] !== undefined, 'the sibling profile stays too')
  const on = await call(handler, { body: { route: 'vercel-token-pass', op: 'enable', id } })
  assert.equal(on.json.entry.disabled, false)
  assert.equal(on.json.entry.disabledReason, null)
})

await ok('the weight of a key can be changed and is refused when not a positive number', async () => {
  const w = setup()
  const handler = mount(w, clock)
  await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 } })
  const id = readPool(file).pools['vercel-token-pass'][0].id
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'weight', id, weight: 4 } })).json.entry.weight, 4)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'weight', id, weight: 0 } })).status, 400)
})

await ok('unknown provider, empty key, sibling route and unknown op are refused before any write', async () => {
  const w = setup()
  const handler = mount(w, clock)
  assert.equal((await call(handler, { body: { route: 'nope', op: 'add', key: KEY2 } })).status, 404)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: '   ' } })).status, 400)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass-kbkey2', op: 'add', key: KEY2 } })).status, 400)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'delete', id: 'x' } })).status, 400)
  assert.equal(w.credentials.writes.length, 0)
  assert.equal(w.settings.mutations.length, 0)
})

await ok('a foreign origin, a missing session or another method are refused', async () => {
  const w = setup()
  const handler = mount(w, clock)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 }, origin: 'https://evil.example' })).status, 403)
  assert.equal((await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 }, headers: { origin: 'http://127.0.0.1:3080' } })).status, 401)
  assert.equal((await call(handler, { method: 'PUT', body: {} })).status, 405)
  assert.equal((await call(handler, { method: 'GET', origin: 'https://evil.example' })).status, 403)
  assert.equal(w.credentials.writes.length, 0)
})

await ok('when the vault refuses, nothing is written to settings or to the pool', async () => {
  const w = setup({ failSet: true })
  const handler = mount(w, clock)
  const r = await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 } })
  assert.equal(r.status, 500)
  assert.equal(r.json.ok, false)
  assert.equal(w.settings.mutations.length, 0)
  assert.equal(w.settings.state.providers['vercel-token-pass-kbkey2'], undefined)
  assert.ok(readPool(file).pools['vercel-token-pass'] === undefined || readPool(file).pools['vercel-token-pass'].length === 0 || readPool(file).pools['vercel-token-pass'].every((e) => e.ref === 'VERCEL_TOKEN_PASS_API_KEY'))
})

await ok('when settings refuse, the new vault value is removed and no pool entry is added', async () => {
  const w = setup({ failMutate: true })
  const handler = mount(w, clock)
  const r = await call(handler, { body: { route: 'vercel-token-pass', op: 'add', key: KEY2 } })
  assert.equal(r.status, 500)
  assert.equal(w.credentials.vault.VERCEL_TOKEN_PASS_KBKEY2, undefined)
  const after = readPool(file).pools['vercel-token-pass'] || []
  assert.equal(after.some((e) => e.ref === 'VERCEL_TOKEN_PASS_KBKEY2'), false, 'the refused new key is not pooled')
  assert.equal(after.every((e) => e.ref === 'VERCEL_TOKEN_PASS_API_KEY'), true, 'only the provider\'s own existing reference may remain')
  assert.equal(JSON.stringify(after).includes(KEY2), false)
})

await ok('the stored pool file never contains a key value, only references and state', () => {
  const raw = readFileSync(file, 'utf8')
  for (const secret of [KEY1, KEY2, KEY3]) assert.equal(raw.includes(secret), false)
})

console.log('\n' + n + ' checks passed')
rmSync(dir, { recursive: true, force: true })
