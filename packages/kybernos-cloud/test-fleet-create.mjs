// Provisioning helpers for Cloud & Computers (fleet-create.mjs), with a fake server:
//   node packages/kybernos-cloud/test-fleet-create.mjs
import assert from 'node:assert/strict'
import { createFleetProvision, PROVISION_ERRORS } from './fleet-create.mjs'

const WS = '11111111-1111-4111-8111-111111111111'
const USER = '22222222-2222-4222-8222-222222222222'
const OTHER = '33333333-3333-4333-8333-333333333333'
const ID = '44444444-4444-4444-8444-444444444444'
const OTHER_ID = '55555555-5555-4555-8555-555555555555'
const BASE = 'https://api.example.test'
const KEY = 'secret-token-value'
const errors = new Set(PROVISION_ERRORS)

const catalogue = (maxMem = 4, maxDisk = 50) => ({
  regions: [
    { code: 'cdg', city: 'Paris', country: 'France', country_code: 'FR', area: 'europe', eu: true, lat: 48.86, lon: 2.35 },
    { code: 'ams', city: 'Amsterdam', country: 'Netherlands', country_code: 'NL', area: 'europe', eu: true, lat: 52.37, lon: 4.9 },
  ],
  shapes: [
    { id: '1x1g', kind: 'shared', cpus: 1, memory_gb: 1, memory_mb: 1024 },
    { id: '1x2g', kind: 'shared', cpus: 1, memory_gb: 2, memory_mb: 2048 },
  ],
  sizes: {
    shared: { cpus: [1, 2], min_mb_per_cpu: 256, max_mb_per_cpu: 2048, step_mb: 256 },
    performance: { cpus: [1], min_mb_per_cpu: 2048, max_mb_per_cpu: 8192, step_mb: 2048 },
  },
  disk_gb: [2, 10, 25, 50],
  max_memory_gb: maxMem,
  max_disk_gb: maxDisk,
})

const rowOf = (over = {}) => ({
  id: ID, workspace_id: WS, owner_user_id: USER, name: 'Home', kind: 'cloud', mode: 'sleep',
  state: 'running', desired: 'running', shape: '1x1g', disk_gb: 2, region: 'cdg', resizing: false,
  access: 'me', network: { mode: 'closed', allow: [] }, ...over,
})

const placesOf = () => ({
  all: [{ shape: '1x2g', disk_gb: 10 }, { shape: '1x2g', disk_gb: 10 }, { shape: '1x1g', disk_gb: 2 }],
  free: [{ shape: '1x2g', disk_gb: 10 }, { shape: '1x1g', disk_gb: 2 }],
})

function makeFake(opts = {}) {
  let created = 0
  const fake = {
    now: 1_000_000,
    token: opts.token ?? KEY,
    account: opts.account ?? USER,
    role: opts.role ?? 'owner',
    space: opts.space ?? WS,
    base: opts.base ?? BASE,
    changed: 0,
    calls: [],
    quoteQueries: [],
    postCalls: [],
    patchCalls: [],
    status: { read: 200, quote: 200, create: 201, patch: 200 },
    quoteBody: opts.quoteBody,
    onCreate: opts.onCreate,
    onPatch: opts.onPatch,
    readComputers: opts.readComputers,
    computers: opts.computers ?? [rowOf(opts.row)],
    policy: { enabled: true, who_creates: 'any', creators: [], member_limits: null, rotate_days: null, approval_ttl_hours: 24, ...(opts.policy ?? {}) },
    standing: {
      can_create: true, reason: null, max_per_user: 3, always_on_per_user: 1, run_hours_per_month: 100,
      runs_per_month: 100, trial: null, owned: 1, places: opts.places ?? null,
      provider: 'fly', regions: ['cdg', 'ams'], catalogue: opts.catalogue ?? catalogue(),
      ...(opts.standing ?? {}),
    },
  }
  fake.state = { token: fake.token, user: { id: fake.account }, workspaces: [{ id: fake.space, role: fake.role }], active_workspace_id: fake.space }
  fake.workspace = () => ({ computers: fake.computers, policy: fake.policy, standing: fake.standing })
  fake.provision = createFleetProvision({
    readState: () => fake.state,
    isConnected: s => s !== null && typeof s === 'object' && typeof s.token === 'string' && s.token !== '',
    activeSpace: s => s.active_workspace_id,
    server: () => fake.base,
    clock: () => fake.now,
    changed: () => { fake.changed += 1 },
    apiCall: async (path, options = {}) => {
      const token = options.token
      fake.calls.push({ method: options.method, path, token, base: options.base, body: options.body })
      if (token !== fake.token) return { status: 401, body: { error: 'unauthorized' } }
      const basePath = '/v1/workspaces/' + fake.space + '/computers'
      if (options.method === 'GET' && path === basePath) {
        if (fake.readComputers) return fake.readComputers(fake)
        return { status: fake.status.read, body: fake.workspace() }
      }
      if (options.method === 'GET' && path.startsWith(basePath + '/quote')) {
        fake.quoteQueries.push(Object.fromEntries(new URLSearchParams(path.slice(path.indexOf('?') + 1))))
        if (fake.status.quote !== 200) return { status: fake.status.quote, body: opts.quoteError ?? { error: 'unavailable' } }
        if (fake.quoteBody) return { status: 200, body: fake.quoteBody }
        if (fake.standing.places !== null) return { status: 200, body: { price_usd: 0, included: true, basis: 'always_on', awake_hours: null, charged: false } }
        const params = Object.fromEntries(new URLSearchParams(path.slice(path.indexOf('?') + 1)))
        const hours = params.mode === 'always' ? null : Number(params.hours ?? 50)
        return { status: 200, body: { price_usd: 12, included: false, basis: params.mode === 'always' ? 'always_on' : 'awake_hours', awake_hours: hours, charged: true } }
      }
      if (options.method === 'POST' && path === basePath) {
        fake.postCalls.push(options.body)
        if (fake.onCreate) return fake.onCreate(fake, options)
        if (fake.status.create !== 201) return { status: fake.status.create, body: opts.createError ?? { error: 'refused_raw' } }
        created += 1
        const made = rowOf({ id: String(created).padStart(8, '0') + '-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: options.body.name, shape: options.body.shape, disk_gb: options.body.disk_gb, region: options.body.region, state: 'creating', desired: 'running', ...options.body })
        fake.computers.push(made)
        return { status: 201, body: { computer: made } }
      }
      if (options.method === 'PATCH' && path.startsWith(basePath + '/')) {
        const id = decodeURIComponent(path.slice(basePath.length + 1))
        fake.patchCalls.push({ id, body: options.body })
        if (fake.onPatch) return fake.onPatch(fake, options, id)
        if (fake.status.patch !== 200) return { status: fake.status.patch, body: opts.patchError ?? { error: 'refused_raw' } }
        const row = fake.computers.find(c => c.id === id)
        if (!row) return { status: 404, body: { error: 'not_found' } }
        Object.assign(row, options.body, { resizing: true })
        return { status: 200, body: { computer: row } }
      }
      return { status: 404, body: { error: 'not_found' } }
    },
  })
  return fake
}

const expectOk = (r, label = '') => assert.equal(r.ok, true, label + ': ' + JSON.stringify(r))
const expectErr = (r, code, label = '') => {
  assert.equal(r.ok, false, label + ': expected failure, got ' + JSON.stringify(r))
  assert.equal(r.error, code, label)
  assert.ok(errors.has(r.error), label + ': error outside allowlist')
}

// 1. Read offers/quotes only; no price is invented and no workspace id or token leaks.
{
  const fake = makeFake()
  const res = await fake.provision.offers()
  expectOk(res)
  assert.equal(fake.calls.length, 1)
  assert.deepEqual([fake.calls[0].method, fake.calls[0].path, fake.calls[0].token, fake.calls[0].base], ['GET', '/v1/workspaces/' + WS + '/computers', KEY, BASE])
  assert.equal(fake.quoteQueries.length, 0, 'offers() without a choice asks no quote and has no default price')
  assert.equal(res.quote, null)
  assert.equal(typeof res.context, 'string')
  assert.equal(JSON.stringify(res).includes(KEY), false)
  assert.equal(JSON.stringify(res).includes(WS), false)
  assert.equal(JSON.stringify(res).includes(BASE), false)
  assert.equal(res.offers.some(o => o.shape === '1x1g' && o.disk_gb === 2), true)
  assert.equal(res.offers.some(o => o.shape === '1x2g' && o.disk_gb === 10), true)
  assert.equal(res.offers.some(o => o.disk_gb > 50), false)
  assert.equal(res.offers.every(o => Object.keys(o).sort().join() === 'disk_gb,shape'), true, 'offers carry no invented price')
  assert.equal(res.standing.can_create, true)
  assert.equal(res.policy.who_creates, 'any')
  assert.equal(res.places, null)

  const quoted = await fake.provision.offers({ shape: '1x2g', region: 'ams', disk_gb: 10, mode: 'sleep', hours: 80 })
  expectOk(quoted)
  assert.deepEqual(fake.quoteQueries[0], { shape: '1x2g', region: 'ams', disk_gb: '10', mode: 'sleep', hours: '80' })
  assert.deepEqual(quoted.quote, { price_usd: 12, included: false, basis: 'awake_hours', awake_hours: 80, charged: true })
  assert.notEqual(quoted.context, res.context, 'each offer context is opaque and fresh')

  // Server quote defaults are its own: without hours the helper does not add one.
  await fake.provision.offers({ shape: '1x2g' })
  assert.deepEqual(fake.quoteQueries[1], { shape: '1x2g' })
  // Quote unavailable or malformed -> no fallback price.
  fake.status.quote = 500
  expectErr(await fake.provision.offers({ shape: '1x1g' }), 'unavailable')
  fake.status.quote = 200
  fake.quoteBody = { included: true }
  expectErr(await fake.provision.offers({ shape: '1x1g' }), 'unavailable')
  fake.quoteBody = { price_usd: 0, included: true, basis: 'always_on', awake_hours: null, charged: false }
  assert.deepEqual((await fake.provision.offers({ shape: '1x1g' })).quote, fake.quoteBody, 'a real server zero is kept as the server said it')
  fake.quoteBody = undefined

  // Quote validation is local and server-coded.
  const askedBefore = fake.quoteQueries.length
  expectErr(await fake.provision.offers({ shape: '1x9g' }), 'invalid_shape')
  expectErr(await fake.provision.offers({ shape: 'p1x8g' }), 'shape_not_in_plan')
  expectErr(await fake.provision.offers({ shape: '1x1g', region: 'xxx' }), 'invalid_region')
  expectErr(await fake.provision.offers({ shape: '1x1g', disk_gb: 7 }), 'invalid_disk')
  fake.standing.catalogue.max_disk_gb = 10
  expectErr(await fake.provision.offers({ shape: '1x1g', disk_gb: 50 }), 'disk_not_in_plan')
  fake.standing.catalogue.max_disk_gb = 50
  expectErr(await fake.provision.offers({ shape: '1x1g', mode: 'awake' }), 'invalid_request')
  expectErr(await fake.provision.offers({ shape: '1x1g', hours: 0 }), 'invalid_request')
  assert.equal(fake.quoteQueries.length, askedBefore, 'invalid choices never reach the server')
}

// 2. Free plan caps and catalogue generation: only sizes/disks under the plan ceilings are offered.
{
  const fake = makeFake({ catalogue: catalogue(1, 2) })
  const res = await fake.provision.offers()
  expectOk(res)
  assert.equal(res.offers.every(o => o.shape !== '1x2g' && o.shape !== 'p1x2g' && o.disk_gb <= 2), true)
  assert.ok(res.offers.some(o => o.shape === '1x1g' && o.disk_gb === 2))
  assert.equal(res.offers.some(o => o.shape === '2x1g'), true, 'catalogue size rules include 2 shared CPUs at 1 GB')
  assert.equal(res.offers.some(o => o.shape === '2x2g'), false)
  expectErr(await fake.provision.offers({ shape: '1x2g' }), 'shape_not_in_plan')
  expectErr(await fake.provision.offers({ shape: '1x1g', disk_gb: 10 }), 'disk_not_in_plan')

  // A partial answer with only catalogue.shapes still works without inventing unlisted sizes.
  const partial = makeFake({ catalogue: { regions: catalogue().regions, shapes: [{ id: '1x1g', kind: 'shared', cpus: 1, memory_gb: 1, memory_mb: 1024 }], disk_gb: [2], max_memory_gb: 1, max_disk_gb: 2 } })
  const p = await partial.provision.offers()
  expectOk(p)
  assert.deepEqual(p.offers, [{ shape: '1x1g', disk_gb: 2 }])
}

// 3. Create: preview then explicit confirm, context-bound, real quote, no billing route.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  expectOk(offer)
  const base = {
    context: offer.context, name: '  New   box  ', mode: 'sleep', shape: '1x1g', region: 'ams', disk_gb: 10,
    network: { mode: 'list', allow: ['GitHub.com', 'github.com', 'registry.npmjs.org'] },
    icon: 'cloud', color: 'blue', use_case: 'automation', access: 'me', idle_suspend_seconds: 120,
  }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  assert.equal(preview.action, 'create')
  assert.equal(preview.name, 'New box')
  assert.equal(preview.changes.name, 'New box')
  assert.deepEqual(preview.changes.network, { mode: 'list', allow: ['github.com', 'registry.npmjs.org'] })
  assert.deepEqual(preview.changes.shape, '1x1g')
  assert.equal(preview.changes.disk_gb, 10)
  assert.equal(preview.changes.region, 'ams')
  assert.equal(preview.changes.access, 'me')
  assert.deepEqual(preview.quote, { price_usd: 12, included: false, basis: 'awake_hours', awake_hours: 50, charged: true })
  assert.equal(fake.postCalls.length, 0, 'a preview writes nothing')
  assert.equal(fake.changed, 0)
  assert.equal(fake.calls.some(c => c.method !== 'GET'), false)
  assert.equal(typeof preview.ticket, 'string')
  assert.equal(JSON.stringify(preview).includes(KEY), false)
  assert.equal(JSON.stringify(preview).includes(WS), false)

  const done = await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket })
  expectOk(done)
  assert.equal(done.accepted, true)
  assert.equal(done.computer.id, '00000001-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
  assert.equal(done.computer.name, 'New box')
  assert.equal(fake.changed, 1)
  assert.equal(fake.postCalls.length, 1)
  assert.deepEqual(fake.postCalls[0], preview.changes, 'the POST body is exactly the previewed changes')
  assert.equal(fake.postCalls[0].confirm, undefined)
  assert.equal(fake.postCalls[0].context, undefined)
  assert.equal(fake.calls.some(c => c.path.includes('/billing/')), false)
  assert.equal(fake.calls.at(-1).path, '/v1/workspaces/' + WS + '/computers')
  assert.equal(fake.calls.at(-1).method, 'POST')
  assert.equal(fake.calls.at(-1).token, KEY)
  assert.equal(fake.calls.at(-1).base, BASE)

  // Replaying the ticket writes nothing and is stale.
  const again = await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket })
  expectErr(again, 'stale')
  assert.equal(fake.postCalls.length, 1)
  assert.equal(fake.changed, 1)
}

// 4. Context is mandatory and bound to the offer snapshot, account, space and server.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  expectOk(offer)
  const input = { name: 'Box', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  expectErr(await fake.provision.create({ ...input }), 'invalid_request')
  assert.equal(fake.calls.length, 1, 'missing context does no server call')
  expectErr(await fake.provision.create({ ...input, context: 'not-a-context' }), 'stale')
  expectErr(await fake.provision.create({ ...input, context: offer.context, name: 'Box', workspace_id: 'another' }), 'invalid_request', 'unknown fields refused')
  expectErr(await fake.provision.create({ ...input, context: offer.context, for_user_id: OTHER }), 'invalid_request', 'cannot create for another member here')

  // Account/token, space, server and role changes all invalidate the offer context.
  fake.state.token = 'other-token'
  fake.token = 'other-token'
  expectErr(await fake.provision.create({ ...input, context: offer.context }), 'stale')
  fake.state.token = KEY
  fake.token = KEY
  fake.state.active_workspace_id = OTHER
  fake.space = OTHER
  fake.standing.can_create = true
  expectErr(await fake.provision.create({ ...input, context: offer.context }), 'stale')
  fake.state.active_workspace_id = WS
  fake.space = WS
  fake.base = 'https://other.example.test'
  expectErr(await fake.provision.create({ ...input, context: offer.context }), 'stale')
  fake.base = BASE
  fake.state.workspaces[0].role = 'member'
  expectErr(await fake.provision.create({ ...input, context: offer.context }), 'stale')
  fake.state.workspaces[0].role = 'owner'

  // Fresh offer context; changing capacity/standing after the offer also makes it stale.
  const freshOffer = await fake.provision.offers()
  expectOk(freshOffer)
  fake.standing.owned = 2
  expectErr(await fake.provision.create({ ...input, context: freshOffer.context }), 'stale')
  fake.standing.owned = 1
  const offer2 = await fake.provision.offers()
  expectOk(offer2)
  fake.computers.push(rowOf({ id: OTHER_ID, name: 'Other', owner_user_id: OTHER }))
  expectErr(await fake.provision.create({ ...input, context: offer2.context }), 'stale')
  fake.computers.pop()

  // Context expiry.
  const offer3 = await fake.provision.offers()
  expectOk(offer3)
  fake.now += 5 * 60_000 + 1
  expectErr(await fake.provision.create({ ...input, context: offer3.context }), 'stale')
}

// 4b. A context obtained with a chosen offer is bound to that offer's shape/region/disk/mode.
{
  const fake = makeFake()
  const offer = await fake.provision.offers({ shape: '1x2g', region: 'ams', disk_gb: 10, mode: 'sleep' })
  expectOk(offer)
  const input = { context: offer.context, name: 'Bound', shape: '1x2g', region: 'ams', disk_gb: 10, mode: 'sleep' }
  expectOk(await fake.provision.create(input))
  expectErr(await fake.provision.create({ ...input, shape: '1x1g' }), 'stale')
  expectErr(await fake.provision.create({ ...input, region: 'cdg' }), 'stale')
  expectErr(await fake.provision.create({ ...input, disk_gb: 2 }), 'stale')
  expectErr(await fake.provision.create({ ...input, mode: 'always' }), 'stale')
  expectErr(await fake.provision.resize({ context: offer.context, id: ID, shape: '1x1g' }), 'stale')
  expectOk(await fake.provision.resize({ context: offer.context, id: ID, shape: '1x2g' }))
  assert.equal(fake.postCalls.length, 0)
  assert.equal(fake.patchCalls.length, 0)
}

// 5. Server standing / rights enforced: no preview or write when creation is not allowed.
{
  const fake = makeFake({ standing: { can_create: false, reason: 'computers_admin_only' } })
  const offer = await fake.provision.offers()
  expectOk(offer)
  assert.equal(offer.standing.can_create, false)
  assert.equal(offer.standing.reason, 'computers_admin_only')
  const res = await fake.provision.create({ context: offer.context, name: 'Nope', shape: '1x1g', region: 'cdg', disk_gb: 2 })
  expectErr(res, 'computers_admin_only')
  assert.equal(fake.quoteQueries.length, 0, 'refused before quote')
  assert.equal(fake.postCalls.length, 0)

  const fake2 = makeFake({ policy: { enabled: false } })
  const o2 = await fake2.provision.offers()
  expectErr(await fake2.provision.create({ context: o2.context, name: 'Nope', shape: '1x1g', region: 'cdg', disk_gb: 2 }), 'computers_off_for_workspace')
  assert.equal(fake2.postCalls.length, 0)

  const fake3 = makeFake({ standing: { can_create: false, reason: 'computers_daily_cap' } })
  const o3 = await fake3.provision.offers()
  expectErr(await fake3.provision.create({ context: o3.context, name: 'Nope', shape: '1x1g' }), 'computers_daily_cap')
}

// 6. Input validation mirrors server rules before any write; only allowlisted codes.
{
  const fake = makeFake({ catalogue: catalogue(4, 10) })
  const offer = await fake.provision.offers()
  const base = { context: offer.context, name: 'Valid', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  const cases = [
    [{ name: '' }, 'invalid_name'], [{ name: '   ' }, 'invalid_name'], [{ name: 'a'.repeat(61) }, 'invalid_name'],
    [{ name: 'bad<name>' }, 'invalid_name'], [{ name: 42 }, 'invalid_name'], [{ mode: 'awake' }, 'invalid_request'],
    [{ icon: 'rocketx' }, 'invalid_request'], [{ color: 'red' }, 'invalid_request'], [{ use_case: 'nope' }, 'invalid_request'],
    [{ access: 'everyone' }, 'invalid_request'], [{ access: 'some' }, 'invalid_members'],
    [{ access: 'some', access_members: [] }, 'invalid_members'], [{ access: 'some', access_members: ['bad'] }, 'invalid_members'],
    [{ access: 'some', access_members: [USER] }, 'invalid_members'],
    [{ access: 'me', access_members: [OTHER] }, 'invalid_members'],
    [{ access: 'some', access_members: [OTHER, OTHER] }, null],
    [{ network: { mode: 'list', allow: ['https://GitHub.com/a', 'github.com'] } }, null],
    [{ network: { mode: 'closed', allow: ['github.com'] } }, 'invalid_network_allow'],
    [{ network: { mode: 'list', allow: ['localhost'] } }, 'invalid_network_allow'],
    [{ network: { mode: 'list', allow: ['10.0.0.1'] } }, 'invalid_network_allow'],
    [{ network: { mode: 'list', allow: ['foo.local'] } }, 'invalid_network_allow'],
    [{ network: { mode: 'list', allow: ['metadata.google.internal'] } }, 'invalid_network_allow'],
    [{ network: { mode: 'list', allow: Array.from({ length: 21 }, (_, i) => 'h' + i + '.example.com') } }, 'invalid_network_allow'],
    [{ network: { mode: 'other' } }, 'invalid_request'], [{ network: { mode: 'list', allow: 'github.com' } }, 'invalid_network_allow'],
    [{ idle_suspend_seconds: 29 }, 'invalid_request'], [{ idle_suspend_seconds: 3601 }, 'invalid_request'], [{ idle_suspend_seconds: 30.5 }, 'invalid_request'],
    [{ budget_nano: '0' }, 'invalid_budget'], [{ budget_nano: '-1' }, 'invalid_budget'], [{ budget_nano: 12 }, 'invalid_budget'],
    [{ budget_nano: '12' }, null], [{ budget_nano: null }, null],
    [{ shape: '1x0g' }, 'invalid_shape'], [{ shape: '1x1024m' }, 'invalid_shape'], [{ shape: 'p2x2g' }, 'invalid_shape'],
    [{ shape: 'p1x8g' }, 'shape_not_in_plan'], [{ shape: 12 }, 'invalid_shape'],
    [{ region: 'xxx' }, 'invalid_region'], [{ region: '' }, 'invalid_region'], [{ region: 5 }, 'invalid_region'],
    [{ disk_gb: 7 }, 'invalid_disk'], [{ disk_gb: 50 }, 'disk_not_in_plan'], [{ disk_gb: 2.5 }, 'invalid_disk'],
    [{ hours: 0 }, 'invalid_request'], [{ hours: 721 }, 'invalid_request'], [{ hours: 80 }, null],
    [{ confirm: 'true' }, 'invalid_request'], [{ confirm: 1 }, 'invalid_request'], [{ confirm: false }, null],
  ]
  for (const [patch, code] of cases) {
    const input = { ...base, ...patch }
    const res = await fake.provision.create(input)
    if (code === null) {
      if (patch.confirm === false) expectOk(res)
      else {
        // Valid inputs either preview or proceed to a later refusal; they must not fail local validation.
        assert.notEqual(res.error, 'invalid_request', JSON.stringify(patch))
        if (res.ok) assert.equal(typeof res.ticket, 'string')
      }
    } else expectErr(res, code, JSON.stringify(patch))
  }
  assert.equal(fake.postCalls.length, 0, 'no validation probe wrote anything')
  assert.equal(fake.calls.some(c => c.method === 'POST' || c.method === 'PATCH'), false)
}

// 7. Member limits (shape/disk/region/always) are enforced before preview; budget stays the server's refusal.
{
  const limits = { max_shape: '1x2g', max_disk_gb: 10, budget_usd: 100, max_awake_hours_per_day: 8, allow_screen: true, allow_gpu: true, regions: ['cdg'] }
  const fake = makeFake({ role: 'member', policy: { who_creates: 'any', member_limits: limits }, catalogue: catalogue(4, 50) })
  const offer = await fake.provision.offers()
  expectOk(offer)
  const base = { context: offer.context, name: 'Mine', shape: '1x2g', region: 'cdg', disk_gb: 10, mode: 'sleep' }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  expectErr(await fake.provision.create({ ...base, shape: '2x4g' }), 'member_limit_shape')
  expectErr(await fake.provision.create({ ...base, disk_gb: 25 }), 'member_limit_disk')
  expectErr(await fake.provision.create({ ...base, region: 'ams' }), 'member_limit_region')
  expectErr(await fake.provision.create({ ...base, mode: 'always' }), 'member_limit_always')
  // An admin is not held to member limits.
  const admin = makeFake({ role: 'admin', policy: { who_creates: 'any', member_limits: limits }, catalogue: catalogue(4, 50) })
  const oa = await admin.provision.offers()
  expectOk(await admin.provision.create({ context: oa.context, name: 'Admin box', shape: '2x4g', region: 'ams', disk_gb: 25, mode: 'always' }))
}

// 8. Preview binding: changed body, other operation, expiry, wrong ticket, explicit true only.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  const base = { context: offer.context, name: 'Box', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  expectErr(await fake.provision.create({ ...base, name: 'Changed', confirm: true, ticket: preview.ticket }), 'stale')
  expectErr(await fake.provision.create({ ...base, confirm: true }), 'stale')
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: 'nope' }), 'stale')

  // A resize ticket cannot confirm a create.
  const resizePreview = await fake.provision.resize({ context: offer.context, id: ID, shape: '1x2g' })
  expectOk(resizePreview)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: resizePreview.ticket }), 'stale')

  // A ticket expires after 60 s.
  const p2 = await fake.provision.create(base)
  expectOk(p2)
  fake.now += 60_001
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p2.ticket }), 'stale')
  assert.equal(fake.postCalls.length, 0)
  // The context is expired too now (5 min not yet reached; use fresh).
  fake.now += 5 * 60_000
  const p3 = await fake.provision.create(base)
  expectErr(p3, 'stale')
}

// 9. Stale capacity between preview and confirm refuses the write.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  const base = { context: offer.context, name: 'Box', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  fake.standing.owned = 2
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket }), 'stale')
  assert.equal(fake.postCalls.length, 0)
  fake.standing.owned = 1

  // Price drift between preview and confirm is also stale.
  fake.standing.owned = 1
  const offer2 = await fake.provision.offers()
  const p2 = await fake.provision.create({ ...base, context: offer2.context })
  expectOk(p2)
  fake.quoteBody = { price_usd: 99, included: false, basis: 'awake_hours', awake_hours: 50, charged: true }
  expectErr(await fake.provision.create({ ...base, context: offer2.context, confirm: true, ticket: p2.ticket }), 'stale')
  assert.equal(fake.postCalls.length, 0)
}

// 10. Repeated clicks: overlapping confirm gets busy, only one write, then replay is stale.
{
  let release
  const gate = new Promise(resolve => { release = resolve })
  const fake = makeFake()
  const offer = await fake.provision.offers()
  const base = { context: offer.context, name: 'Box', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  fake.onCreate = async () => {
    await gate
    fake.computers.push(rowOf({ id: ID, name: 'Box', shape: '1x1g' }))
    return { status: 201, body: { computer: fake.computers.at(-1) } }
  }
  const first = fake.provision.create({ ...base, confirm: true, ticket: preview.ticket })
  await new Promise(resolve => setImmediate(resolve))
  const second = await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket })
  expectErr(second, 'busy')
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket }), 'busy')
  release()
  const done = await first
  expectOk(done)
  assert.equal(fake.postCalls.length, 1)
  assert.equal(fake.changed, 1)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket }), 'stale')
  assert.equal(fake.postCalls.length, 1)
}

// 11. Error mapping: allowlist only; after send a 0/5xx/garbled answer is uncertain, never silently retried.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  const base = { context: offer.context, name: 'Box', shape: '1x1g', region: 'cdg', disk_gb: 2, mode: 'sleep' }
  fake.status.create = 409
  fake.status.read = 200
  // createError set through opts isn't live; use a direct fake hook.
  fake.onCreate = async () => ({ status: 409, body: { error: 'name_taken' } })
  let p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'name_taken')
  fake.onCreate = async () => ({ status: 409, body: { error: 'some raw internal words' } })
  p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'refused')
  fake.onCreate = async () => ({ status: 503, body: { error: 'computers_no_provider' } })
  p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'uncertain', '5xx after send is uncertain')
  fake.onCreate = async () => { throw new Error('socket reset') }
  p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'uncertain')
  fake.onCreate = async () => ({ status: 201, body: { computer: null } })
  p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'uncertain')
  fake.onCreate = async () => ({ status: 429, body: { error: 'rate_limited' } })
  p = await fake.provision.create(base)
  expectErr(await fake.provision.create({ ...base, confirm: true, ticket: p.ticket }), 'rate_limited')

  // Read failures never become an empty offer.
  fake.readComputers = async () => ({ status: 500, body: {} })
  expectErr(await fake.provision.offers(), 'unavailable')
  fake.readComputers = async () => ({ status: 401, body: {} })
  expectErr(await fake.provision.offers(), 'not_connected')
  fake.readComputers = async () => ({ status: 200, body: { computers: [], policy: {}, standing: {} } })
  expectErr(await fake.provision.offers(), 'unavailable')
  fake.readComputers = async () => { throw new Error('offline') }
  expectErr(await fake.provision.offers(), 'unavailable')

  // Disconnected states never call the server.
  const off = makeFake()
  off.state.token = ''
  expectErr(await off.provision.offers(), 'not_connected')
  assert.equal(off.calls.length, 0)
  const badSpace = makeFake()
  badSpace.state.active_workspace_id = 'not-a-space'
  expectErr(await badSpace.provision.offers(), 'forbidden')
  assert.equal(badSpace.calls.length, 0)
}

// 12. Places plan: only free places are offered; no capacity means computer_not_bought; quote still the server's.
{
  const fake = makeFake({ places: placesOf(), standing: { owned: 1, max_per_user: 3 } })
  const offer = await fake.provision.offers()
  expectOk(offer)
  assert.deepEqual(offer.offers, [{ shape: '1x2g', disk_gb: 10 }, { shape: '1x1g', disk_gb: 2 }])
  assert.deepEqual(offer.standing.places.free, placesOf().free)
  const base = { context: offer.context, name: 'Team box', shape: '1x2g', region: 'cdg', mode: 'sleep', disk_gb: 2 }
  const preview = await fake.provision.create(base)
  expectOk(preview)
  assert.equal(preview.changes.disk_gb, 10, 'disk follows the free place (server rule)')
  assert.deepEqual(preview.quote, { price_usd: 0, included: true, basis: 'always_on', awake_hours: null, charged: false })
  assert.equal(fake.quoteQueries.at(-1).shape, '1x2g')
  assert.equal(fake.quoteQueries.at(-1).disk_gb, '10')
  const done = await fake.provision.create({ ...base, confirm: true, ticket: preview.ticket })
  expectOk(done)
  assert.equal(done.computer.shape, '1x2g')
  assert.equal(done.computer.disk_gb, 10)

  // A valid catalogue size with no free place is not offered and is refused.
  const offer2 = await fake.provision.offers()
  expectErr(await fake.provision.create({ context: offer2.context, name: 'Too big', shape: '2x4g', region: 'cdg', disk_gb: 10 }), 'computer_not_bought')
  expectErr(await fake.provision.offers({ shape: '2x4g' }), 'computer_not_bought')

  // No free place left: no offer, and create is refused by computer_not_bought.
  fake.standing.places = { all: placesOf().all, free: [] }
  const empty = await fake.provision.offers()
  expectOk(empty)
  assert.deepEqual(empty.offers, [])
  expectErr(await fake.provision.create({ context: empty.context, name: 'Nothing', shape: '1x2g', region: 'cdg' }), 'computer_not_bought')
}

// 13. Resize: plan caps/place capacity, owner/admin rights, preview then PATCH shape only.
{
  const fake = makeFake()
  const offer = await fake.provision.offers()
  const base = { context: offer.context, id: ID, shape: '1x2g' }
  const preview = await fake.provision.resize(base)
  expectOk(preview)
  assert.equal(preview.action, 'resize')
  assert.deepEqual(preview.from, { shape: '1x1g', disk_gb: 2 })
  assert.deepEqual(preview.to, { shape: '1x2g', disk_gb: 2 })
  assert.deepEqual(preview.changes, { shape: '1x2g' })
  assert.equal(preview.restarts, true)
  assert.equal(fake.patchCalls.length, 0)
  assert.equal(fake.calls.every(c => c.method === 'GET'), true, 'resize preview only reads')
  const done = await fake.provision.resize({ ...base, confirm: true, ticket: preview.ticket })
  expectOk(done)
  assert.equal(done.accepted, true)
  assert.equal(fake.patchCalls.length, 1)
  assert.deepEqual(fake.patchCalls[0], { id: ID, body: { shape: '1x2g' } })
  assert.equal(fake.calls.some(c => c.path.includes('/billing/')), false)
  assert.equal(fake.calls.filter(c => c.path.includes('/quote')).length, 4, 'both estimates rechecked on confirmation')
  assert.equal(fake.changed, 1)

  // Replaying or changing the target is stale.
  expectErr(await fake.provision.resize({ ...base, confirm: true, ticket: preview.ticket }), 'stale')
  const offer2 = await fake.provision.offers()
  const p2 = await fake.provision.resize({ context: offer2.context, id: ID, shape: '1x2g' })
  expectErr(p2, 'invalid_request', 'same shape is not a resize')

  const capped = makeFake({ catalogue: catalogue(1, 2) })
  const o = await capped.provision.offers()
  expectErr(await capped.provision.resize({ context: o.context, id: ID, shape: '1x2g' }), 'shape_not_in_plan')
  expectErr(await capped.provision.resize({ context: o.context, id: ID, shape: '1x0g' }), 'invalid_shape')

  // Places: target must be a free place; disk preview only grows.
  const p = makeFake({ places: placesOf(), row: rowOf({ shape: '1x1g', disk_gb: 2 }) })
  const op = await p.provision.offers()
  const rp = await p.provision.resize({ context: op.context, id: ID, shape: '1x2g' })
  expectOk(rp)
  assert.deepEqual(rp.to, { shape: '1x2g', disk_gb: 10 })
  expectErr(await p.provision.resize({ context: op.context, id: ID, shape: '2x4g' }), 'computer_not_bought')
  assert.equal(p.patchCalls.length, 0)
}

// 14. Resize rights/state/validation and error mapping.
{
  const fake = makeFake({ role: 'member', row: rowOf({ owner_user_id: OTHER }) })
  const offer = await fake.provision.offers()
  expectErr(await fake.provision.resize({ context: offer.context, id: ID, shape: '1x2g' }), 'forbidden')
  assert.equal(fake.patchCalls.length, 0)

  // Ownership gives a member the right to resize their own computer.
  fake.computers[0].owner_user_id = USER
  const ownOffer = await fake.provision.offers()
  const preview = await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g' })
  expectOk(preview)
  // Server refusal codes stay allowlisted; unknown refusals become forbidden/refused.
  fake.onPatch = async () => ({ status: 403, body: { error: 'shape_not_in_plan' } })
  expectErr(await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g', confirm: true, ticket: preview.ticket }), 'shape_not_in_plan')
  const p2 = await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g' })
  fake.onPatch = async () => ({ status: 403, body: { error: 'some words' } })
  expectErr(await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g', confirm: true, ticket: p2.ticket }), 'forbidden')
  const p3 = await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g' })
  fake.onPatch = async () => ({ status: 500, body: {} })
  expectErr(await fake.provision.resize({ context: ownOffer.context, id: ID, shape: '1x2g', confirm: true, ticket: p3.ticket }), 'uncertain')

  // Admin may resize another member's computer; deleting/unknown/invalid ids are refused.
  fake.onPatch = undefined
  fake.role = 'admin'
  fake.state.workspaces[0].role = 'admin'
  const adminOffer = await fake.provision.offers()
  expectOk(await fake.provision.resize({ context: adminOffer.context, id: ID, shape: '1x2g' }))
  const unknown = await fake.provision.offers()
  expectErr(await fake.provision.resize({ context: unknown.context, id: OTHER_ID, shape: '1x2g' }), 'not_found')
  expectErr(await fake.provision.resize({ context: unknown.context, id: 'bad', shape: '1x2g' }), 'invalid_request')
  expectErr(await fake.provision.resize({ context: unknown.context, id: ID, shape: '1x2g', mode: 'sleep' }), 'invalid_request')
  fake.computers[0].state = 'deleting'
  fake.computers[0].desired = 'deleted'
  const deleting = await fake.provision.offers()
  expectErr(await fake.provision.resize({ context: deleting.context, id: ID, shape: '1x2g' }), 'computer_deleting')
  fake.computers[0].state = 'running'
  fake.computers[0].desired = 'running'
  fake.computers[0].resizing = true
  const resizing = await fake.provision.offers()
  expectErr(await fake.provision.resize({ context: resizing.context, id: ID, shape: '1x2g' }), 'busy')

  // Stale row/capacity/server/account between resize preview and confirm.
  const s = makeFake()
  const o = await s.provision.offers()
  const pv = await s.provision.resize({ context: o.context, id: ID, shape: '1x2g' })
  s.computers[0].mode = 'always'
  expectErr(await s.provision.resize({ context: o.context, id: ID, shape: '1x2g', confirm: true, ticket: pv.ticket }), 'stale')
  assert.equal(s.patchCalls.length, 0)
  const o2 = await s.provision.offers()
  const pv2 = await s.provision.resize({ context: o2.context, id: ID, shape: '1x2g' })
  s.state.token = 'other'
  s.token = 'other'
  expectErr(await s.provision.resize({ context: o2.context, id: ID, shape: '1x2g', confirm: true, ticket: pv2.ticket }), 'stale')
  assert.equal(s.patchCalls.length, 0)
}


console.log('fleet-create: offers/quotes, previews, explicit confirm, stale guards, rights, capacity, repeated clicks and error allowlist passed')
