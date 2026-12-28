// Offline only. No real vault, cloud, installer, account, approval or HTTP transport.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEnterpriseTrialTool } from './enterprise-trial.mjs'
import { makeToolOps } from './hands-ops-tools.mjs'
import { mountTools } from './host-tools.mjs'
import { createTasks } from './vault-tools.mjs'

const root = realpathSync(tmpdir()), dir = mkdtempSync(join(root, 'trial-test-'))
const [project, image, id, sg, vm, disk] = Array.from({ length: 6 }, () => randomUUID())
const origin = 'https://api.scaleway.com', zone = 'fr-par-1', base = `/instance/v1/zones/${zone}`
const groupPath = `${base}/security_groups/${sg}`, vmPath = `${base}/servers/${vm}`, diskPath = `${base}/volumes/${disk}`
const name = 'vault_enterprise_trial', chat = 'fixture', prefix = 'KYBERNOS_ENTERPRISE_TRIAL_'
const env = () => Object.fromEntries(Object.entries({ PROJECT: project, IMAGE: image, ENTRY: id, MINUTES: '120', BUDGET_CENTS: '9',
  HOURLY_MICRO_EUR: '44800', QUOTED_AT: new Date().toISOString() }).map(([k, v]) => [prefix + k, v]))
const entry = { id, kind: 'apikey', status: 'ok', name: 'Fixture', origins: [origin], version: 1, updatedAt: 123, access: ['chats'] }
const owner = { via: 'direct', sub: false, teams: [], workspace: 'local' }
const exec = () => ({ name, agent: { id: chat, session: { id: chat } }, token: Symbol(), callId: randomUUID(), arguments: {} })
const reply = (status, obj = '') => ({ status, body: typeof obj === 'string' ? obj : JSON.stringify(obj), truncated: false })
const previous = globalThis.fetch
globalThis.fetch = () => assert.fail('Unexpected transport')
let cases = 0
function fixture (fault = '') {
  cases++
  const f = { env: env(), time: Date.now(), caller: structuredClone(owner), entry: structuredClone(entry), policy: 'ask',
    tasks: createTasks(), calls: [], asks: [], decision: () => 'allowed-once', controller: new AbortController(), dir: mkdtempSync(join(dir, 'case-')) }
  f.lock = join(f.dir, 'enterprise-trial.lock')
  let group, server, volume, run, polls = 0
  function fake ({ method, url, body }) {
    const path = new URL(url).pathname
    const data = body && method !== 'PATCH' ? JSON.parse(body) : undefined
    switch (`${method} ${path}`) {
      case `GET /account/v3/projects/${project}`: return reply(200, { id: project, status: fault === 'inactive' ? 'inactive' : 'active' })
      case `GET ${base}/images/${image}`: return reply(200, { image: { id: image, project, zone, state: 'available', public: fault === 'public', arch: 'x86_64',
        root_volume: { size: 10e9, volume_type: 'l_ssd' }, extra_volumes: {} } })
      case `POST ${base}/security_groups`:
        run = data.name.slice('kaby-trial-'.length)
        group = { ...data, zone, id: sg, state: 'available', servers: [], organization_default: false }
        if (fault === 'revoke') f.tasks.revoke(chat)
        return reply(201, { security_group: group })
      case `GET ${groupPath}`: return group ? reply(200, { security_group: group }) : reply(404)
      case `POST ${base}/servers`:
        if (fault === 'lost') throw new Error('Uncertain response with private detail')
        group.servers = [{ id: vm }]
        volume = { ...data.volumes[0], zone, project, id: disk, server: { id: vm }, state: 'available' }
        server = { ...data, id: vm, zone, image: { id: data.image }, security_group: { id: data.security_group }, state: 'stopped',
          public_ip: null, private_nics: [], filesystems: [], volumes: { 0: volume } }
        return reply(201, { server })
      case `GET ${vmPath}`: return server ? reply(200, { server }) : reply(404)
      case `PATCH ${vmPath}/user_data/cloud-init`:
        if (fault === 'drift') server.tags = ['foreign']
        if (fault === 'stop') f.controller.abort()
        return reply(['stopped', 'attached'].includes(fault) ? 403 : 204)
      case `POST ${vmPath}/action`:
        if (data.action === 'poweron') { server.state = 'running'; return reply(202) }
        if (data.action !== 'terminate') return reply(400)
        if (fault === 'uncertain') throw new Error('Lost termination response')
        server = volume = null
        group.servers = []
        if (fault === 'default') group.project_default = true
        return reply(202)
      case `GET ${vmPath}/user_data/kybernos-result`:
        if (fault === 'timeout') f.time += 115 * 60_000 - 10_000
        if (fault === 'expired') f.time += 120 * 60_000
        return polls++ === 0 ? reply(404) : reply(200, run + (fault === 'failed' ? ':failed' : ':ready'))
      case `DELETE ${vmPath}`:
        group.servers = []; server = null; volume.server = fault === 'attached' ? { id: randomUUID() } : null
        return reply(204)
      case `GET ${diskPath}`: return volume ? reply(200, { volume }) : reply(404)
      case `DELETE ${diskPath}`: volume = null; return reply(204)
      case `DELETE ${groupPath}`: group = null; return reply(204)
      default: return reply(400)
    }
  }
  f.hands = async () => ({ call: async (op, params) => {
    if (op === 'list') return [f.entry]
    f.calls.push(params)
    return fake(params.request)
  } })
  f.service = { effectivePolicy: () => f.policy, request: q => { f.asks.push(q); return f.decision() } }
  f.options = { ...f, chatOf: e => e.agent.id, callerOf: () => f.caller, localOwner: () => true, isUnattended: () => false,
    now: () => f.time, pause: async ms => { f.time += ms }, approval: () => f.service }
  f.tool = createEnterpriseTrialTool(f.options)
  f.run = (e = exec()) => { e.signal = f.controller.signal; return f.tool.execute(e.arguments, e) }
  f.writes = () => f.calls.map(c => c.request).filter(r => r.method !== 'GET').map(r => r.method + ' ' + new URL(r.url).pathname)
  return f
}
try {
  for (const [k, v] of [['PROJECT', '../'], ['IMAGE', ''], ['MINUTES', '121'], ['BUDGET_CENTS', '8'], ['BUDGET_CENTS', '101'],
    ['HOURLY_MICRO_EUR', '0'], ['QUOTED_AT', new Date(Date.now() - 901000).toISOString()]]) {
    const f = fixture(); f.env[prefix + k] = v
    assert.equal(createEnterpriseTrialTool(f.options), null)
  }
  for (const override of [null, { sub: true }, { teams: ['qa'] }, { via: 'automation' }, { via: 'cloud' }, { via: 'door' }, { via: 'messaging' }]) {
    const f = fixture(); f.caller = override && { ...owner, ...override }
    assert.equal((await f.run()).status, 'not_approved'); assert.equal(f.asks.length + f.calls.length, 0)
  }
  for (const mutate of [f => { f.policy = 'never' }, f => { f.entry.origins = ['https://other.invalid'] }, f => f.controller.abort(),
    (f, e) => { e.arguments.commands = [] }, (f, e) => { e.name = 'vault_http' }]) {
    const f = fixture(), e = exec(); mutate(f, e)
    assert.equal((await f.run(e)).status, 'not_approved'); assert.equal(f.asks.length + f.calls.length, 0)
  }
  for (const mutate of [() => 'rejected', () => 'allowed-always', () => { throw new Error('unavailable') },
    f => { f.entry.version++ }, f => { f.time += 120000 }, f => f.tasks.revoke(chat), f => f.tasks.begin(chat), f => f.controller.abort(),
    f => { f.env[prefix + 'BUDGET_CENTS'] = '10' }, f => { f.caller.workspace = 'other' }, (f, e) => { e.arguments.url = origin },
    (f, e) => { e.token = Symbol() }, (f, e) => { e.callId += 'x' }]) {
    const f = fixture(), e = exec(); f.decision = () => mutate(f, e) ?? 'allowed-once'
    assert.equal((await f.run(e)).status, 'not_approved'); await f.run(e)
    assert.equal(f.calls.length, 0); assert.equal(f.asks.length, 1)
  }
  const f = fixture(), e = exec()
  const [success, concurrent] = await Promise.all([f.run(e), f.run()])
  assert.deepEqual(success, { ok: true, status: 'done', guest: 'ready', cleanup: 'confirmed' })
  assert.equal(concurrent.status, 'not_approved'); assert.equal((await f.run()).status, 'not_approved')
  assert.equal(f.asks.length, 1); assert.equal(existsSync(f.lock), false)
  for (const text of Object.values(f.asks[0].displayReason)) {
    for (const part of [project, image, '0.09 €', '120 min', 'fr-par-1', 'DEV1-L', 'X-Auth-Token']) assert.ok(text.includes(part))
    assert.ok(!text.includes(id))
  }
  assert.equal(new Set(f.calls.map(c => c.useId)).size, f.calls.length)
  for (const c of f.calls) {
    assert.equal(new URL(c.request.url).origin, origin); assert.equal(c.entryId, id); assert.equal(c.trialPin.version, 1)
    assert.deepEqual(c.inject, { where: 'header', name: 'X-Auth-Token' })
    if (c.request.method === 'POST') assert.deepEqual(c.request.headers, { 'Content-Type': 'application/json' })
    if (['GET', 'DELETE'].includes(c.request.method)) {
      assert.equal(c.request.headers, undefined)
      assert.equal(c.request.body, undefined)
    }
  }
  assert.deepEqual(f.writes(), [`POST ${base}/security_groups`, `POST ${base}/servers`, `PATCH ${vmPath}/user_data/cloud-init`,
    `POST ${vmPath}/action`, `POST ${vmPath}/action`, `DELETE ${groupPath}`])
  const writes = f.calls.map(c => c.request).filter(r => r.method !== 'GET')
  assert.equal(JSON.parse(writes[1].body).dynamic_ip_required, false); assert.deepEqual(JSON.parse(writes[1].body).public_ips, [])
  assert.match(writes[2].body, /^#!\/bin\/bash/); assert.equal(writes[2].headers['Content-Type'], 'text/plain')
  assert.deepEqual(writes.slice(3, 5).map(r => JSON.parse(r.body).action), ['poweron', 'terminate'])
  for (const fault of ['public', 'inactive', 'failed', 'stopped', 'timeout']) {
    const t = fixture(fault), result = await t.run()
    assert.equal(result.status, 'failed', fault); assert.equal(existsSync(t.lock), false)
    if (['public', 'inactive'].includes(fault)) assert.deepEqual(t.writes(), [])
    else assert.equal(result.cleanup, 'confirmed')
    if (fault === 'stopped') assert.deepEqual(t.writes().slice(-3), [`DELETE ${vmPath}`, `DELETE ${diskPath}`, `DELETE ${groupPath}`])
  }
  for (const fault of ['lost', 'drift', 'attached', 'revoke', 'stop', 'expired', 'default', 'uncertain']) {
    const t = fixture(fault), result = await t.run()
    assert.equal(result.status, 'manual_cleanup_required', fault)
    assert.equal(statSync(t.lock).mode & 0o777, 0o600); assert.ok(!readFileSync(t.lock, 'utf8').includes(id))
    if (fault === 'revoke') assert.equal(t.calls.length, 3)
    if (fault === 'stop') assert.equal(t.calls.at(-1).request.method, 'PATCH')
    if (fault === 'uncertain') assert.equal(t.writes().filter(w => w.endsWith('/action')).length, 2)
    if (fault === 'lost') assert.equal(t.writes().filter(w => w.endsWith('/servers')).length, 1)
    if (fault === 'attached') assert.ok(!t.writes().includes(`DELETE ${diskPath}`))
    else if (fault !== 'lost') assert.ok(!t.writes().some(w => w.startsWith('DELETE')))
    t.controller = new AbortController()
    t.tasks.begin(chat); assert.equal((await t.run()).status, 'manual_cleanup_required', fault); assert.equal(t.asks.length, 1)
  }
  // Real registry and session hooks with a fake decision service. Never ask on a cloud host or a stale chat.
  for (const cloud of [false, true]) {
    const t = fixture(), hooks = {}, registry = []
    if (cloud) t.env.KYBERNOS_POOL_SLOT = 'test'
    const ctx = { on: (k, fn) => { hooks[k] = fn }, get: k => ({ tools: { register: d => registry.push(d) }, approval: t.service })[k] }
    const mount = mountTools(ctx, { dir: t.dir, hands: t.hands }, { home: t.dir, env: t.env, callerOf: () => owner, defineTool: null, log: () => {} })
    await mount.registered
    assert.equal(registry.length, cloud ? 9 : 10)
    if (cloud) continue
    const tool = registry.find(d => d.name === name)
    assert.equal((await tool.execute({}, exec())).status, 'not_approved'); assert.equal(t.asks.length, 0)
    const call = exec(); t.decision = () => 'rejected'
    hooks['session/event']({ id: chat }, { type: 'user/message', data: { source: { kind: 'user' }, content: 'trial' } })
    hooks['agent/inbox/claimed']({ agent: call.agent, message: { source: { rpcId: 'owner-test' } }, turn: 1 })
    assert.equal((await hooks['tools/pre-execute'](call)).kind, 'allow')
    assert.equal((await tool.execute({}, call)).status, 'not_approved'); assert.equal(t.asks.length, 1); assert.equal(t.calls.length, 0)
  }
  // Exercise the actual Hands pin and redirect handling with a fully substituted fetch and secret callback.
  let count = 0
  const ops = makeToolOps({ uses: () => ({ run: (_, fn) => fn() }), vault: () => ({ list: () => [entry], maskSecrets: () => [],
    withSecret: (_, __, fn) => fn({ value: 'test-only-value' }) }) })
  globalThis.fetch = async (_, options) => {
    count++; assert.equal(options.headers['X-Auth-Token'], 'test-only-value')
    return new Response('test-only-value', { status: 307, headers: { location: '/elsewhere' } })
  }
  const wire = f.calls[0], redirect = await ops.http(wire)
  assert.equal(redirect.status, 307); assert.ok(!redirect.body.includes('test-only-value'))
  for (const change of [{ version: 2 }, { updatedAt: 124 }, { until: 1 }]) {
    await assert.rejects(ops.http({ ...wire, trialPin: { ...wire.trialPin, ...change } }), { code: 'trial_changed' })
  }
  assert.equal(count, 1)
  console.log(`${cases} isolated trial fixtures passed; one owner decision, no live requests`)
} finally {
  globalThis.fetch = previous
  assert.ok(realpathSync(dir) === dir && dir.startsWith(join(root, 'trial-test-')))
  rmSync(dir, { recursive: true })
}
