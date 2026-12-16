// Offline adapter contract. No running DSH, real account, GPU or browser session.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { createGpuRoute, GPU_PATH, GPU_ROUTE, localKey } from '../packages/kybernos-cloud/gpu-route.mjs'

const home = mkdtempSync(join(tmpdir(), 'gpu-provider-'))
try {
  process.env.DSH_HOME = home
  process.env.KYBERNOS_CLOUD_STATE = join(home, 'account.json')
  delete process.env.KYBERNOS_TEAM_ID
  const { ROUTES } = await import('../packages/kybernos-cloud/index.js')
  const path = '/kybernos-cloud/gpu/provider'
  const endpoint = ROUTES.find((r) => r.path === path)
  assert.equal(ROUTES.filter((r) => r.path === path).length, 1)
  assert.equal(endpoint.method, 'POST')
  for (const prop of ['guarded', 'strict', 'session', 'body']) assert.equal(endpoint[prop], true)
  const get = () => endpoint.get({ url: path })
  const summary = () => endpoint.get({ url: path + '?summary=1' })
  const answer = { status: 200, body: { models: [
    { id: 'a', name: 'A', context: 16384, internal: 'not-public' },
    { id: 'b', name: 'B', source: 'instance', instance_id: 'fc4d200a-4bfc-4311-8c96-5c0db41fc021' },
  ] } }
  let fetches = 0
  globalThis.fetch = async (url) => {
    fetches++
    assert.ok(url.endsWith('/v1/gpu/models'))
    return Response.json(answer.body)
  }
  assert.equal((await get()).connected, false)
  assert.equal((await endpoint.run({}, {})).ok, false)
  const login = (id, space) => writeFileSync(process.env.KYBERNOS_CLOUD_STATE, JSON.stringify({
    token: 'offline', user: { id }, workspaces: [{ id: 'first' }, { id: 'second' }], active_workspace_id: space,
  }))
  login('a', 'first')
  const s = summary()
  assert.ok(s.connected && !s.configured && s.enabled)
  assert.equal(fetches, 0)
  const initial = await get()
  assert.equal(initial.scope, s.scope)
  assert.equal(fetches, 1)
  assert.deepEqual(initial.models[0], { id: 'a', name: 'A · GPU Kybernos', contextWindow: 16384 })
  assert.equal(initial.selected.length, 2)
  assert.match(initial.selected[1], /^b@/)
  login('a', 'second')
  assert.notEqual(summary().scope, initial.scope)
  login('b', 'first')
  assert.notEqual(summary().scope, initial.scope)
  assert.equal((await endpoint.run({}, { scope: initial.scope, selected: ['a'], enabled: true })).error, 'scope_changed')
  assert.equal(fetches, 1)

  let scope = 'one', mark, settings = {}, jobs = 0, queued = false, left = 0
  const io = {
    keyFile: () => join(home, 'local'), scope: () => scope, connected: () => !!scope, team: () => false, port: () => 3131,
    preferenceFile: (id) => join(home, id + '.json'),
    writePreference: (id, prefs) => writeFileSync(io.preferenceFile(id), JSON.stringify(prefs)),
    readMark: () => mark, writeMark: (m) => { mark = m },
    credentials: () => ({ set: async () => {}, unset: async () => {} }),
    settings: () => ({ describe: () => [{ ns: 'llm-pi-ai', value: { providers: settings } }], mutate: async (_, [op]) => {
      settings = op.op === 'unset' ? {} : { [GPU_ROUTE]: op.value }
    } }),
    listModels: async () => answer,
    openJob: async () => { jobs++; return queued ? { status: 202, body: { wait_id: 'queue' } } : { status: 402, body: {} } },
    leaveLine: async () => { left++ },
    sleep: async () => { queued = false; assert.equal((await apply(false)).ok, true) },
  }
  let route = createGpuRoute(io)
  const apply = (enabled, selected = ['a']) => route.provider({ scope, enabled, selected })
  async function chat (model) {
    const req = Readable.from([Buffer.from(JSON.stringify({ model }))])
    Object.assign(req, { url: GPU_PATH + '/chat/completions', method: 'POST', headers: { authorization: 'Bearer ' + localKey(io.keyFile()) } })
    let status
    await route.handle(req, { on () {}, writeHead (s) { status = s }, end () {} })
    return status
  }
  for (const selected of [[], ['missing'], ['a', 'a'], ['b'], [1], null]) assert.equal((await apply(true, selected)).error, 'invalid_selection')
  assert.equal((await apply('false')).ok, false)
  assert.equal((await route.provider({ scope, selected: ['a'], enabled: true, extra: true })).ok, false)
  assert.equal((await route.sync()).models, 2)
  assert.equal((await apply(true)).configured, true)
  assert.deepEqual(JSON.parse(readFileSync(io.preferenceFile(scope))), { enabled: true, selected: ['a'] })
  route = createGpuRoute(io)
  assert.equal((await route.sync()).models, 1)
  assert.deepEqual(route.entries().map((m) => m.id), ['a'])
  assert.equal(await chat(initial.selected[1]), 403)
  assert.equal(jobs, 0)
  assert.equal(await chat('a'), 402)
  assert.equal(jobs, 1)
  queued = true
  assert.equal(await chat('a'), 403)
  assert.equal(left, 1)
  assert.equal(jobs, 2)
  assert.equal(route.summary().enabled, false)
  assert.deepEqual(settings, {})
  assert.equal((await route.sync()).models, 0)
  assert.equal(await chat('a'), 403)
  scope = 'two'
  assert.equal((await route.provider()).configured, false)
  assert.equal((await route.sync()).models, 2)
  scope = 'one'
  assert.equal((await route.sync()).models, 0)
  assert.equal((await apply(true)).ok, true)
  for (const override of [
    { settings: () => null },
    { settings: () => ({ ...io.settings(), mutate: async () => {} }) },
    { settings: () => ({ ...io.settings(), mutate: async () => { throw new Error('refused') } }) },
    { writePreference: () => { throw new Error('disk full') } },
    { writePreference: () => {} },
  ]) {
    const failed = createGpuRoute({ ...io, ...override })
    assert.equal((await failed.provider({ scope, selected: ['a'], enabled: false })).ok, false)
    assert.equal(failed.summary().enabled, true)
  }
  assert.deepEqual(settings[GPU_ROUTE].models.map((m) => m.id), ['a'])
  let closed = false
  route = createGpuRoute({ ...io,
    openJob: async () => {
      assert.equal((await apply(false)).ok, true)
      return { status: 200, body: { job_id: 'abort', url: 'https://unused.invalid', token: 'offline' } }
    },
    endJob: async (id, failed) => { closed = id === 'abort' && failed },
    fetch: async () => { throw new Error('unexpected network') },
  })
  assert.equal((await route.sync()).models, 1)
  assert.equal(await chat('a'), 403)
  assert.equal(closed, true)
  assert.equal((await apply(true)).ok, true)
  const switched = createGpuRoute({ ...io, listModels: async () => { scope = 'two'; return answer } })
  assert.equal((await switched.provider({ scope, selected: ['a'], enabled: false })).error, 'scope_changed')
  scope = 'one'
  const offline = createGpuRoute({ ...io, listModels: async () => ({ status: 503 }) })
  assert.equal((await offline.provider({ scope, selected: ['a'], enabled: true })).error, 'catalog_unavailable')
  writeFileSync(io.preferenceFile(scope), '{')
  assert.equal(route.summary().ok, false)
  assert.equal((await route.sync()).ok, false)
  assert.equal(await chat('a'), 403)
  assert.deepEqual(route.entries(), [])
  scope = null
  assert.equal(await chat('a'), 403)
  assert.equal(jobs, 2)
  console.log('GPU provider: account isolation, local summary, apply/readback, persistence, route filters, queue and failure cases passed')
} finally {
  if (home.startsWith(join(tmpdir(), 'gpu-provider-'))) rmSync(home, { recursive: true, force: true })
}
