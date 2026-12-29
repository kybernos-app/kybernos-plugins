import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createFleetGpu } from './fleet-gpu.mjs'

const uid = () => randomUUID()
const enc = encodeURIComponent
const fail = (status, error) => ({ status, body: { error } })

/* Simulated server matching kybernos-server/src/modules/gpu/routes.ts and service.ts response shapes. */
function setup(opts = {}) {
  const space = opts.space || uid(), personal = opts.personal || uid(), me = uid()
  const role = opts.role || 'admin'
  const ids = { owner: role === 'owner' ? me : uid(), admin: role === 'admin' ? me : uid(), alice: role === 'member' ? me : uid(), bob: uid(), gone: uid() }
  const members = [
    { user_id: ids.owner, role: 'owner', status: 'active', name: 'Owner', email: 'owner@example.test' },
    { user_id: ids.admin, role: 'admin', status: 'active', name: 'Admin', email: 'admin@example.test' },
    { user_id: ids.alice, role: 'member', status: 'active', name: 'Alice', email: 'alice@example.test' },
    { user_id: ids.bob, role: 'member', status: 'active', name: 'Bob', email: 'bob@example.test' },
    { user_id: ids.gone, role: 'member', status: 'removed', name: 'Gone', email: 'gone@example.test' },
  ]
  const kybId = opts.kybId || uid(), ownId = opts.ownId || uid()
  const model = (id, extra = {}) => ({
    id, capability: 'llm', name: id, vram_gb: 24, uncensored: false, available: true,
    from_cents_per_hour: 90, provider: 'modal', card: 'l4', context: 8192, start_seconds: 120, ...extra,
  })
  const instance = (id, extra = {}) => ({
    id, name: 'Team GPU', provider: 'kybernos', endpoint: 'https://secret-gateway.example.test', models: ['meta/Llama-3'],
    card: 'l4', state: 'active', shared: false, capacity: 2, members: [ids.alice], idle_seconds: 300,
    month_cap_cents: 5000, month_spent_cents: 1200, provider_key_hint: 'wxyz', created_at: '2026-12-20T10:00:00.000Z', ...extra,
  })
  const offer = {
    enabled: true, in_plan: false, can_manage: opts.canManage !== false, vast_trial: true, paid_with: 'credits',
    from_cents_per_hour: 90, credit_cents: 4000, low_credit: false, stop_balance_cents: 2000, warning_balance_cents: 2500,
    activated: true, min_activation_cents: 4000, min_start_cents: 2000, start_blocked: false,
    day: { seconds: 60, max_seconds: 3600, alert: false }, task_max_seconds: 600, tail_seconds: 120, multiple_pct: 300,
    month: { seconds: 1800, cents: 450 }, may_use: true, kybernos_allowed: true, allowed_models: ['meta/Llama-3'],
    models: [
      model('meta/Llama-3'), model('flux-dev', { capability: 'image', name: 'Flux', vram_gb: 24, from_cents_per_hour: 120 }),
      model('not-ready', { available: false, not_served: true, capability: 'call', from_cents_per_hour: null, provider: null }),
    ],
    cards: [{ provider: 'modal', card: 'l4', cents_per_hour: 90 }],
    instances: opts.instances || [instance(kybId), instance(ownId, { name: 'Own gateway', provider: 'runpod', shared: true, members: null, month_cap_cents: null })],
    ...(opts.offer || {}),
  }
  const policy = {
    personal: false, members: 'admins', kybernos: true, models: [], max_vram_gb: null, member_day_seconds: null,
    max_concurrent: null, platform_max_concurrent: 3, listed: [], ...(opts.policy || {}),
  }
  const live = { at: '2026-12-29T10:00:00.000Z', gpus: [{ target: 'kybernos', running: 1, waiting: 0, my_place: null, awake: true }, { target: kybId, running: 0, waiting: 1, my_place: 1, awake: false }] }
  const history = { jobs: [{ job_id: uid(), model: 'meta/Llama-3', provider: 'modal', created_at: '2026-12-29T09:00:00.000Z', status: 'settled', seconds: 12, settled: true, cost_usd: 0.04, cost_cents: 4 }] }
  const state = {
    token: 'fixture-token', user: { id: me }, active_workspace_id: space,
    workspaces: [
      { id: space, name: opts.teamName || 'Team', role, personal: opts.personalSpace === true ? true : false },
      { id: personal, name: 'My workspace', role: 'owner', personal: true },
    ],
  }
  if (opts.personalSpace === true) state.workspaces[0].name = 'My workspace'
  const env = { space, personal, me, role, ids, members, kybId, ownId, offer, policy, live, history, state, active: space, base: 'https://fixture.test', now: 1_000_000, calls: [], changedCount: 0, onCall: null }
  env.apiCall = async (path, options = {}) => {
    const method = options.method || 'GET'
    env.calls.push({ path, method, body: options.body === undefined ? undefined : structuredClone(options.body), options })
    if (env.onCall) {
      const override = await env.onCall(path, options, method)
      if (override !== undefined) return override
    }
    const ws = `/v1/workspaces/${enc(env.space)}`
    if (path === `${ws}/gpu/offer` && method === 'GET') return { status: 200, body: { ...env.offer, instances: env.offer.instances.map(i => ({ ...i })) } }
    if (path === `${ws}/gpu/policy` && method === 'GET') return { status: 200, body: { ...env.policy, listed: env.policy.listed.map(m => ({ ...m })) } }
    if (path === `${ws}/gpu/live` && method === 'GET') return { status: 200, body: { ...env.live, gpus: env.live.gpus.map(g => ({ ...g })) } }
    if (path === `${ws}/gpu/history` && method === 'GET') return { status: 200, body: { jobs: env.history.jobs.map(j => ({ ...j })) } }
    if (path === `${ws}/members` && method === 'GET') return { status: 200, body: { members: env.members } }
    if (path === `${ws}/gpu/policy` && method === 'PUT') {
      const b = options.body || {}
      env.policy = { ...env.policy, ...b, platform_max_concurrent: env.policy.platform_max_concurrent }
      if (b.listed !== undefined) env.policy.listed = b.listed.map(m => ({ ...m }))
      return { status: 200, body: { ...env.policy, listed: env.policy.listed.map(m => ({ ...m })) } }
    }
    if (path === `${ws}/gpu/instances/${env.kybId}` && method === 'PATCH' || path === `${ws}/gpu/instances/${env.ownId}` && method === 'PATCH') {
      const id = path.slice(path.lastIndexOf('/') + 1)
      const b = options.body || {}
      const idx = env.offer.instances.findIndex(i => i.id === id)
      if (idx < 0) return fail(404, 'not_found')
      env.offer.instances[idx] = { ...env.offer.instances[idx], ...b }
      return { status: 200, body: { ...env.offer.instances[idx] } }
    }
    return fail(404, 'not_found')
  }
  env.gpu = createFleetGpu({
    readState: () => env.state, isConnected: s => Boolean(s?.token), apiCall: env.apiCall,
    server: () => env.base, activeSpace: () => env.active, changed: () => { env.changedCount += 1 }, clock: () => env.now,
  })
  env.get = () => env.gpu.get()
  env.preview = body => env.gpu.set({ ...body, confirm: false })
  env.apply = (body, ticket) => env.gpu.set({ ...body, confirm: true, ticket })
  env.writes = () => env.calls.filter(c => c.method !== 'GET')
  return env
}

test('get() reads the active workspace GPU offer, policy, live, history and members, with secrets/emails/endpoints stripped', async () => {
  const e = setup({ policy: { listed: [{ user_id: uid(), day_seconds: 1800 }] } })
  e.policy.listed[0].user_id = e.ids.alice
  const out = await e.get()
  assert.equal(out.ok, true)
  assert.equal(out.workspace_id, e.space)
  assert.equal(out.can_manage, true)
  assert.equal(out.can_manage_policy, true)
  assert.equal(out.personal, false)
  assert.equal(out.members.length, 4, 'removed members are not offered')
  assert.equal(out.offer.models.length, 3)
  assert.equal(out.offer.models.find(m => m.id === 'not-ready').available, false)
  assert.equal(out.offer.instances.length, 2)
  assert.equal(out.offer.credit_cents, 4000)
  assert.deepEqual(out.offer.day, { seconds: 60, max_seconds: 3600, alert: false })
  assert.deepEqual(out.offer.month, { seconds: 1800, cents: 450 })
  assert.equal(out.policy.members, 'admins')
  assert.deepEqual(out.policy.listed, [{ user_id: e.ids.alice, day_seconds: 1800 }])
  assert.equal(out.live.gpus[0].running, 1)
  assert.equal(out.history.jobs.length, 1)
  assert.equal(out.history.jobs[0].cost_cents, 4)
  const paths = e.calls.map(c => c.path).sort()
  assert.deepEqual(paths, [
    `/v1/workspaces/${enc(e.space)}/gpu/history`, `/v1/workspaces/${enc(e.space)}/gpu/live`,
    `/v1/workspaces/${enc(e.space)}/gpu/offer`, `/v1/workspaces/${enc(e.space)}/gpu/policy`,
    `/v1/workspaces/${enc(e.space)}/members`,
  ])
  assert.ok(e.calls.every(c => c.options.token === 'fixture-token' && c.options.base === e.base))
  const text = JSON.stringify(out)
  for (const secret of ['@example.test', 'secret-gateway', 'wxyz', 'vast_trial', '"endpoint"', 'provider_key_hint']) assert.equal(text.includes(secret), false, secret)
  assert.equal(e.writes().length, 0)
})

test('get() scopes by active workspace: personal policy is read-only, non-admin cannot manage, bad state fails closed before calls', async () => {
  const p = setup({ personalSpace: true, role: 'owner', policy: { personal: true, members: 'all', kybernos: true, listed: [] }, offer: { can_manage: true } })
  p.policy.personal = true
  const out = await p.get()
  assert.equal(out.ok, true)
  assert.equal(out.personal, true)
  assert.equal(out.can_manage, true)
  assert.equal(out.can_manage_policy, false, 'a personal workspace has no team rules to edit')
  assert.equal(out.policy.personal, true)
  assert.ok(p.calls.every(c => c.path.startsWith(`/v1/workspaces/${enc(p.space)}/`)))

  const m = setup({ role: 'member', offer: { can_manage: false } })
  const seen = await m.get()
  assert.equal(seen.ok, true)
  assert.equal(seen.can_manage, false)
  assert.equal(seen.can_manage_policy, false)

  for (const mutate of [
    env => { env.state.workspaces = [env.state.workspaces[1]] },
    env => { env.state.workspaces[0].role = 'intruder' },
    env => { env.active = 'not-a-uuid' },
  ]) {
    const x = setup()
    mutate(x)
    assert.equal((await x.get()).error, 'forbidden')
    assert.equal(x.calls.length, 0)
  }
  const off = setup()
  off.state.token = ''
  assert.equal((await off.get()).error, 'not_connected')
  assert.equal(off.calls.length, 0)
  const nouser = setup()
  nouser.state.user = null
  assert.equal((await nouser.get()).error, 'not_connected')
  assert.equal(nouser.calls.length, 0)

  for (const [hook, want] of [
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/gpu/offer') ? { status: 200, body: { enabled: true } } : undefined }, 'unavailable'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/gpu/policy') ? { status: 200, body: { personal: false } } : undefined }, 'unavailable'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/members') ? { status: 200, body: { members: 'nope' } } : undefined }, 'unavailable'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/gpu/live') ? { status: 403, body: { error: 'gpu_not_allowed' } } : undefined }, 'forbidden'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/gpu/history') ? { status: 429, body: { error: 'rate_limited' } } : undefined }, 'rate_limited'],
    [env => { env.onCall = async (p, o, m) => m === 'GET' && p.endsWith('/gpu/live') ? { status: 500, body: { error: 'boom' } } : undefined }, 'refused'],
    [env => { env.onCall = async () => { throw new Error('offline') } }, 'unavailable'],
  ]) {
    const x = setup()
    hook(x)
    assert.equal((await x.get()).error, want)
  }
})

test('policy preview/apply: full team rules only, exact PUT body, listed members checked, no other endpoint called', async () => {
  const e = setup()
  const body = { policy: {
    members: 'listed', kybernos: false, models: [' meta/Llama-3 ', 'flux-dev', 'meta/Llama-3'],
    max_vram_gb: 24, member_day_seconds: 3600, max_concurrent: 2,
    listed: [{ user_id: e.ids.alice, day_seconds: null }, { user_id: e.ids.bob, day_seconds: 1800 }],
  } }
  const pv = await e.preview(body)
  assert.equal(pv.ok, true)
  assert.equal(pv.kind, 'policy')
  assert.equal(pv.expiresIn, 60000)
  assert.deepEqual(pv.before, { members: 'admins', kybernos: true, models: [], max_vram_gb: null, member_day_seconds: null, max_concurrent: null, listed: [] })
  assert.deepEqual(pv.after, {
    members: 'listed', kybernos: false, models: ['meta/Llama-3', 'flux-dev'], max_vram_gb: 24,
    member_day_seconds: 3600, max_concurrent: 2, listed: [{ user_id: e.ids.alice, day_seconds: null }, { user_id: e.ids.bob, day_seconds: 1800 }],
  })
  assert.equal(e.writes().length, 0)
  assert.deepEqual(e.calls.map(c => c.path).sort(), [
    `/v1/workspaces/${enc(e.space)}/gpu/policy`, `/v1/workspaces/${enc(e.space)}/members`,
  ])

  const done = await e.apply(body, pv.ticket)
  assert.equal(done.ok, true)
  assert.equal(done.accepted, true)
  assert.equal(done.kind, 'policy')
  assert.equal(done.policy.members, 'listed')
  assert.equal(done.policy.kybernos, false)
  assert.equal(done.policy.max_concurrent, 2)
  assert.equal(e.changedCount, 1)
  assert.equal(e.writes().length, 1)
  const write = e.writes()[0]
  assert.equal(write.method, 'PUT')
  assert.equal(write.path, `/v1/workspaces/${enc(e.space)}/gpu/policy`)
  assert.deepEqual(write.body, {
    members: 'listed', kybernos: false, models: ['meta/Llama-3', 'flux-dev'], max_vram_gb: 24,
    member_day_seconds: 3600, max_concurrent: 2, listed: [{ user_id: e.ids.alice, day_seconds: null }, { user_id: e.ids.bob, day_seconds: 1800 }],
  })
  assert.deepEqual(Object.keys(write.body).sort(), ['kybernos', 'listed', 'max_concurrent', 'max_vram_gb', 'member_day_seconds', 'members', 'models'])
  assert.equal((await e.apply(body, pv.ticket)).error, 'stale')
  assert.equal(e.writes().length, 1)

  // Partial update keeps the rest; listed is not sent (so existing per-member rows stay untouched).
  const partial = setup({ policy: { listed: [{ user_id: e.ids.alice, day_seconds: 1800 }] } })
  const p2 = await partial.preview({ policy: { kybernos: false, member_day_seconds: 1800 } })
  assert.equal(p2.ok, true)
  assert.deepEqual(p2.after.listed, [{ user_id: e.ids.alice, day_seconds: 1800 }])
  const done2 = await partial.apply({ policy: { kybernos: false, member_day_seconds: 1800 } }, p2.ticket)
  assert.equal(done2.ok, true)
  assert.deepEqual(partial.writes()[0].body, {
    members: 'admins', kybernos: false, models: [], max_vram_gb: null, member_day_seconds: 1800, max_concurrent: null,
  })
  assert.equal('listed' in partial.writes()[0].body, false)
  assert.deepEqual(partial.policy.listed, [{ user_id: e.ids.alice, day_seconds: 1800 }])
})

test('policy validation and rights: personal/non-admin/malformed shapes fail closed without writes', async () => {
  const e = setup()
  const cases = [
    [{}, 'invalid_request'],
    [{ policy: {} }, 'invalid_request'],
    [{ policy: { members: 'everyone' } }, 'invalid_request'],
    [{ policy: { kybernos: 'yes' } }, 'invalid_request'],
    [{ policy: { models: 'llama' } }, 'invalid_request'],
    [{ policy: { models: Array.from({ length: 41 }, (_, i) => 'm' + i) } }, 'gpu_models_too_many'],
    [{ policy: { models: ['bad model!'] } }, 'gpu_model_invalid'],
    [{ policy: { max_vram_gb: 0 } }, 'invalid_request'],
    [{ policy: { member_day_seconds: 90000 } }, 'invalid_request'],
    [{ policy: { max_concurrent: 0 } }, 'invalid_request'],
    [{ policy: { listed: 'alice' } }, 'invalid_request'],
    [{ policy: { listed: [{ user_id: e.ids.alice, day_seconds: 10 }, { user_id: e.ids.alice, day_seconds: 20 }] } }, 'gpu_policy_duplicate'],
    [{ policy: { listed: [{ user_id: uid() }] } }, 'gpu_policy_not_member'],
    [{ policy: { listed: [{ user_id: e.ids.gone }] } }, 'gpu_policy_not_member'],
    [{ policy: { enabled: false } }, 'invalid_request'],
    [{ policy: { budget_cents: 100 } }, 'invalid_request'],
    [{ policy: { kybernos: false, list: [] } }, 'invalid_request'],
    [{ policy: { kybernos: false, provider_key: 'secret' } }, 'invalid_request'],
  ]
  for (const [body, want] of cases) {
    const before = e.calls.length
    assert.equal((await e.preview(body)).error, want, JSON.stringify(body).slice(0, 100))
    if (want === 'gpu_policy_not_member') assert.ok(e.calls.length > before, 'membership is checked from a fresh read')
    else assert.equal(e.calls.length, before, 'static validation never calls the server')
    assert.equal(e.writes().length, 0)
  }
  const member = setup({ role: 'member' })
  assert.equal((await member.preview({ policy: { kybernos: false } })).error, 'forbidden')
  assert.equal(member.calls.length, 0)
  const personal = setup({ personalSpace: true, role: 'owner' })
  personal.policy.personal = true
  assert.equal((await personal.preview({ policy: { kybernos: false } })).error, 'gpu_policy_personal')
  assert.equal(personal.calls.length, 0)
  // Server refusal codes are preserved; unknown bodies are not reflected; 0/5xx/malformed success is uncertain.
  for (const [reply, want] of [
    [{ status: 409, body: { error: 'gpu_policy_personal' } }, 'gpu_policy_personal'],
    [{ status: 422, body: { error: 'gpu_model_invalid' } }, 'gpu_model_invalid'],
    [{ status: 403, body: { error: 'forbidden' } }, 'forbidden'],
    [{ status: 400, body: { error: 'something_else' } }, 'refused'],
    [{ status: 0, body: null }, 'uncertain'],
    [{ status: 503, body: { error: 'no' } }, 'uncertain'],
    [{ status: 200, body: { personal: false } }, 'uncertain'],
  ]) {
    const x = setup()
    const pv = await x.preview({ policy: { kybernos: false } })
    x.onCall = async (path, options, method) => method === 'PUT' ? reply : undefined
    assert.equal((await x.apply({ policy: { kybernos: false } }, pv.ticket)).error, want)
  }
})

test('instance controls: preview/apply exact PATCH body, no key/endpoint/model/card fields, server checks mirrored', async () => {
  const e = setup()
  const body = { instance: { id: e.kybId, state: 'paused', shared: true, capacity: 4, idle_seconds: 600, month_cap_cents: 10000, members: [e.ids.alice, e.ids.bob] } }
  const pv = await e.preview(body)
  assert.equal(pv.ok, true)
  assert.equal(pv.kind, 'instance')
  assert.equal(pv.name, 'Team GPU')
  assert.equal(pv.before.provider, 'kybernos')
  assert.equal(pv.before.state, 'active')
  assert.equal(pv.before.month_cap_cents, 5000)
  assert.equal(pv.after.state, 'paused')
  assert.equal(pv.after.shared, true)
  assert.equal(pv.after.capacity, 4)
  assert.equal(pv.after.idle_seconds, 600)
  assert.equal(pv.after.month_cap_cents, 10000)
  assert.deepEqual(pv.after.members, [e.ids.alice, e.ids.bob])
  assert.equal(e.writes().length, 0)
  assert.deepEqual(e.calls.map(c => c.path).sort(), [
    `/v1/workspaces/${enc(e.space)}/gpu/offer`, `/v1/workspaces/${enc(e.space)}/members`,
  ])
  const done = await e.apply(body, pv.ticket)
  assert.equal(done.ok, true)
  assert.equal(done.accepted, true)
  assert.equal(done.kind, 'instance')
  assert.equal(done.instance.state, 'paused')
  assert.equal(done.instance.month_cap_cents, 10000)
  assert.equal(e.changedCount, 1)
  const write = e.writes()[0]
  assert.equal(write.method, 'PATCH')
  assert.equal(write.path, `/v1/workspaces/${enc(e.space)}/gpu/instances/${enc(e.kybId)}`)
  assert.deepEqual(write.body, { state: 'paused', shared: true, capacity: 4, idle_seconds: 600, month_cap_cents: 10000, members: [e.ids.alice, e.ids.bob] })
  assert.deepEqual(Object.keys(write.body).sort(), ['capacity', 'idle_seconds', 'members', 'month_cap_cents', 'shared', 'state'])
  assert.equal((await e.apply(body, pv.ticket)).error, 'stale')
  assert.equal(e.writes().length, 1)

  // A non-Kybernos instance needs no cap and the server's cap rule is mirrored; invalid values and unknown members fail closed.
  const own = setup()
  assert.equal((await own.preview({ instance: { id: own.ownId, month_cap_cents: 5000 } })).error, 'gpu_month_cap_invalid')
  assert.equal((await own.preview({ instance: { id: own.ownId, month_cap_cents: null } })).ok, true)
  assert.equal((await own.preview({ instance: { id: own.kybId, idle_seconds: 999 } })).error, 'gpu_idle_invalid')
  assert.equal((await own.preview({ instance: { id: own.kybId, capacity: 0 } })).error, 'invalid_request')
  assert.equal((await own.preview({ instance: { id: own.kybId, capacity: 1001 } })).error, 'invalid_request')
  assert.equal((await own.preview({ instance: { id: own.kybId, month_cap_cents: 99 } })).error, 'gpu_month_cap_invalid')
  assert.equal((await own.preview({ instance: { id: own.kybId, members: [uid()] } })).error, 'gpu_member_unknown')
  assert.equal((await own.preview({ instance: { id: own.kybId, members: [own.ids.gone] } })).error, 'gpu_member_unknown')
  assert.equal((await own.preview({ instance: { id: uid(), state: 'paused' } })).error, 'forbidden')
  assert.equal(own.writes().length, 0)
  for (const extra of [
    { provider_key: 'secret' }, { endpoint: 'https://evil.test' }, { name: 'new' }, { models: ['x'] }, { card: 'h100' },
  ]) {
    const x = setup()
    assert.equal((await x.preview({ instance: { id: x.kybId, ...extra } })).error, 'invalid_request', JSON.stringify(extra))
    assert.equal(x.calls.length, 0)
  }
  for (const bad of [
    { instance: { id: 'nope', state: 'paused' } }, { instance: { id: e.kybId } }, { instance: { id: e.kybId, state: 'running' } },
    { instance: { id: e.kybId, shared: 'yes' } }, { instance: { id: e.kybId, members: 'alice' } },
  ]) {
    const x = setup()
    assert.equal((await x.preview(bad)).error, 'invalid_request')
    assert.equal(x.calls.length, 0)
  }
  const member = setup({ role: 'member', offer: { can_manage: false } })
  assert.equal((await member.preview({ instance: { id: member.kybId, state: 'paused' } })).error, 'forbidden')
  assert.equal(member.calls.length, 0)
  const personal = setup({ personalSpace: true, role: 'owner' })
  personal.policy.personal = true
  assert.equal((await personal.preview({ instance: { id: personal.kybId, state: 'paused' } })).ok, true, 'a personal owner manages their instance')
})

test('tickets: TTL, single use, busy, identity/state drift, ticket binding and uncertain writes', async () => {
  const e = setup()
  const pv = await e.preview({ policy: { kybernos: false } })
  e.now += 60001
  assert.equal((await e.apply({ policy: { kybernos: false } }, pv.ticket)).error, 'stale')
  assert.equal(e.writes().length, 0)

  // Identity/workspace/base changes make the ticket stale; state drift changes the fingerprint.
  for (const mutate of [
    env => { env.state.token = 'other' }, env => { env.state.user = { id: uid() } }, env => { env.base = 'https://other.test' },
    env => { env.active = env.personal }, env => { env.policy.models = ['meta/Llama-3'] },
    env => { env.policy.listed = [{ user_id: env.ids.alice, day_seconds: null }] },
    env => { env.members.find(m => m.user_id === env.ids.alice).status = 'removed' },
  ]) {
    const x = setup()
    const p = await x.preview({ policy: { members: 'listed', listed: [{ user_id: x.ids.alice, day_seconds: null }] } })
    mutate(x)
    assert.equal((await x.apply({ policy: { members: 'listed', listed: [{ user_id: x.ids.alice, day_seconds: null }] } }, p.ticket)).ok, false)
    assert.equal(x.writes().length, 0)
  }
  const m = setup()
  const mp = await m.preview({ instance: { id: m.kybId, state: 'paused' } })
  m.members.find(x => x.user_id === m.ids.bob).status = 'removed'
  assert.equal((await m.apply({ instance: { id: m.kybId, state: 'paused' } }, mp.ticket)).error, 'stale', 'the active member list is part of the fingerprint')
  const m2 = setup()
  const mp2 = await m2.preview({ instance: { id: m2.kybId, state: 'paused' } })
  m2.offer.instances[0].state = 'paused'
  assert.equal((await m2.apply({ instance: { id: m2.kybId, state: 'paused' } }, mp2.ticket)).error, 'stale', 'the instance state is rechecked')
  // A role downgrade is rechecked before the write.
  const downg = setup()
  const dp = await downg.preview({ policy: { kybernos: false } })
  downg.state.workspaces[0].role = 'member'
  assert.equal((await downg.apply({ policy: { kybernos: false } }, dp.ticket)).error, 'forbidden')
  assert.equal(downg.writes().length, 0)
  // Ticket scope: another instance, another kind or a changed body is stale; a ticket never crosses workspaces.
  const x = setup()
  const ip = await x.preview({ instance: { id: x.kybId, state: 'paused' } })
  assert.equal((await x.apply({ instance: { id: x.ownId, state: 'paused' } }, ip.ticket)).error, 'stale')
  assert.equal((await x.apply({ policy: { kybernos: false } }, ip.ticket)).error, 'stale')
  assert.equal((await x.apply({ instance: { id: x.kybId, state: 'active' } }, ip.ticket)).error, 'stale')
  assert.equal((await x.apply({ instance: { id: x.kybId, state: 'paused', capacity: 5 } }, ip.ticket)).error, 'stale')
  assert.equal(x.writes().length, 0)
  // Concurrent confirms: one write; replay stale; state switch during read stale.
  const f = setup()
  const fp = await f.preview({ policy: { kybernos: false } })
  const [a, b] = await Promise.all([f.apply({ policy: { kybernos: false } }, fp.ticket), f.apply({ policy: { kybernos: false } }, fp.ticket)])
  assert.equal([a, b].filter(r => r.accepted).length, 1)
  assert.equal(f.writes().length, 1)
  assert.equal((await f.apply({ policy: { kybernos: false } }, fp.ticket)).error, 'stale')
  const g = setup()
  const gp = await g.preview({ policy: { kybernos: false } })
  g.onCall = async (path, options, method) => { if (method === 'GET' && path.endsWith('/gpu/policy')) g.active = g.personal; return undefined }
  assert.equal((await g.apply({ policy: { kybernos: false } }, gp.ticket)).error, 'stale')
  assert.equal(g.writes().length, 0)
  // Write status 0/5xx/malformed success -> uncertain, no changed, no retry.
  for (const reply of [{ status: 0, body: null }, { status: 500, body: null }, { status: 200, body: { personal: false } }]) {
    const u = setup()
    const up = await u.preview({ policy: { kybernos: false } })
    u.onCall = async (path, options, method) => method === 'PUT' ? reply : undefined
    assert.equal((await u.apply({ policy: { kybernos: false } }, up.ticket)).error, 'uncertain')
    assert.equal(u.changedCount, 0)
    assert.equal((await u.apply({ policy: { kybernos: false } }, up.ticket)).error, 'stale')
  }
})
