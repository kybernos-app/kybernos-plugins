// Synthetic unit tests for the DSH native subagent adapter.
//
// No engine process, profile, network, model call, file access or delegation is
// used: `ctx`, the parent agent, the native subagent service, providers and
// activations are all in-memory fakes shaped like @deepseek-ai/dsh-subagent
// 0.4.0-alpha.1. Run with a clean environment, for example:
//   env -i HOME="$(mktemp -d)" PATH="$PATH" node --test packages/kybernos-plugin/orchestrator/test-dsh-adapter.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
import { createDshAdapter } from './dsh-adapter.mjs'

const BACKEND = 'spawn'
const ROLE = Object.freeze({ id: 'writer', prompt: 'write one synthetic line' })
const BASE_ROUTE = Object.freeze({ provider: 'provider-a', model: 'model-a', reasoningEffort: 'high' })
const PARENT = Object.freeze({ id: 'parent-a' })
const PROMPT = 'synthetic task prompt'
const KEY = 'synthetic-key-1'

const tick = () => new Promise(resolve => setImmediate(resolve))

function deferred () {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function makeProvider (overrides = {}) {
  return {
    name: BACKEND,
    capabilities: { agentOptions: true, agentPreset: false, depthLimit: true },
    inheritsParentContext: false,
    continuable: true,
    ...overrides,
  }
}

function controlledActivation (childId) {
  const result = deferred()
  const disposal = deferred()
  let disposeCalls = 0
  return {
    activation: {
      childId,
      name: childId,
      result: result.promise,
      dispose () {
        disposeCalls += 1
        return disposal.promise
      },
    },
    resolveResult: result.resolve,
    rejectResult: result.reject,
    resolveDispose: disposal.resolve,
    rejectDispose: disposal.reject,
    disposeCalls: () => disposeCalls,
  }
}

function makeHarness ({ providerObj = makeProvider(), startActivation, getProvider, resolveMaxDepth, ctx, authorize } = {}) {
  const state = {
    specs: [],
    authRequests: [],
    authorizeCalls: 0,
    providerLookups: 0,
    depthLookups: 0,
    service: undefined,
  }
  const service = {
    async startActivation (spec) {
      state.specs.push(spec)
      if (startActivation) return startActivation(spec, state)
      return {
        childId: 'child-default',
        name: 'child-default',
        result: Promise.resolve({ output: [{ type: 'text', text: 'ok' }], stopReason: 'completed' }),
        dispose: async () => {},
      }
    },
    getProvider (name) {
      state.providerLookups += 1
      if (getProvider) return getProvider(name, state)
      return name === BACKEND ? providerObj : undefined
    },
    resolveMaxDepth () {
      state.depthLookups += 1
      return resolveMaxDepth ? resolveMaxDepth(state) : 1
    },
  }
  state.service = service
  const context = ctx ?? { get: (name) => (name === 'subagents' ? service : undefined) }
  const authorization = authorize ?? (async () => true)
  state.authorize = async (request) => {
    state.authorizeCalls += 1
    state.authRequests.push(request)
    return authorization(request, state)
  }
  return { state, ctx: context, service }
}

function adapterFor (harness, overrides = {}) {
  return createDshAdapter({
    ctx: overrides.ctx ?? harness.ctx,
    parent: overrides.parent ?? PARENT,
    backend: overrides.backend ?? BACKEND,
    authorize: overrides.authorize ?? harness.state.authorize,
  })
}

function input (overrides = {}) {
  const controller = overrides.controller ?? new AbortController()
  return {
    controller,
    request: {
      role: overrides.role ?? ROLE,
      route: overrides.route ?? BASE_ROUTE,
      prompt: overrides.prompt ?? PROMPT,
      signal: controller.signal,
      key: overrides.key ?? KEY,
    },
  }
}

test('factory validates its configuration eagerly', () => {
  assert.throws(() => createDshAdapter(), TypeError)
  assert.throws(() => createDshAdapter(null), TypeError)
  assert.throws(() => createDshAdapter({ parent: PARENT, backend: BACKEND, authorize: async () => true }), TypeError)
  assert.throws(() => createDshAdapter({ ctx: {}, backend: BACKEND, authorize: async () => true }), TypeError)
  assert.throws(() => createDshAdapter({ ctx: {}, parent: PARENT, authorize: async () => true }), TypeError)
  assert.throws(() => createDshAdapter({ ctx: {}, parent: PARENT, backend: '   ', authorize: async () => true }), TypeError)
  assert.throws(() => createDshAdapter({ ctx: {}, parent: PARENT, backend: BACKEND, authorize: true }), TypeError)
  const execute = createDshAdapter({ ctx: {}, parent: PARENT, backend: BACKEND, authorize: async () => true })
  assert.equal(typeof execute, 'function')
})

test('executes with explicit route, caller delivery, label and strict authorization', async () => {
  const { controller, request } = input()
  let disposed = 0
  const harness = makeHarness({
    startActivation: async () => ({
      childId: 'child-1',
      name: 'child-1',
      messageId: 'message-1',
      result: Promise.resolve({
        output: [
          { type: 'text', text: 'Hello ' },
          { type: 'reasoning', text: 'hidden reasoning' },
          { type: 'text', text: 'world' },
        ],
        diagnostic: 'ignored on a completed result',
        stopReason: 'completed',
      }),
      dispose: async () => { disposed += 1 },
    }),
  })
  const execute = adapterFor(harness)
  const result = await execute(request)
  assert.deepEqual(result, { output: 'Hello world', childId: 'child-1' })
  assert.equal(Object.hasOwn(result, 'usage'), false)
  assert.equal(Object.hasOwn(result, 'actualRoute'), false)
  assert.equal(disposed, 0)

  assert.equal(harness.state.authorizeCalls, 1)
  assert.equal(harness.state.authRequests.length, 1)
  assert.deepEqual(harness.state.authRequests[0], { role: ROLE, route: BASE_ROUTE, backend: BACKEND })
  assert.equal(Object.isFrozen(harness.state.authRequests[0].route), true)

  assert.equal(harness.state.specs.length, 1)
  const spec = harness.state.specs[0]
  assert.deepEqual(Object.keys(spec).sort(), ['agentOptions', 'delivery', 'label', 'maxDepth', 'parent', 'prompt', 'provider', 'signal'])
  assert.equal(spec.provider, BACKEND)
  assert.equal(spec.label, KEY)
  assert.equal(spec.parent, PARENT)
  assert.equal(spec.delivery, 'caller')
  assert.equal(spec.signal, controller.signal)
  assert.equal(spec.maxDepth, 1)
  assert.deepEqual(spec.prompt, [{ type: 'text', text: PROMPT }])
  assert.deepEqual(spec.agentOptions, BASE_ROUTE)
  assert.equal(Object.hasOwn(spec, 'name'), false)
  assert.equal(Object.hasOwn(spec, 'childId'), false)
  assert.equal(Object.hasOwn(spec, 'agentPreset'), false)
  assert.equal(Object.hasOwn(spec, 'cwd'), false)
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0)
})

test('omits absent reasoningEffort and freezes a detached authorized route', async () => {
  const route = { provider: 'provider-b', model: 'model-b' }
  let seen
  const harness = makeHarness({
    authorize: async (request) => {
      seen = request
      try { request.route.model = 'tampered' } catch {}
      try { request.route.extra = 'tampered' } catch {}
      return true
    },
    startActivation: async () => ({
      childId: 'child-b',
      result: Promise.resolve({ output: [{ type: 'text', text: 'ok' }], stopReason: 'completed' }),
      dispose: async () => {},
    }),
  })
  const execute = adapterFor(harness)
  const result = await execute({ role: 'reviewer', route, prompt: PROMPT, signal: new AbortController().signal, key: KEY })
  assert.deepEqual(result, { output: 'ok', childId: 'child-b' })
  assert.equal(Object.isFrozen(seen.route), true)
  assert.equal('reasoningEffort' in seen.route, false)
  assert.deepEqual(harness.state.specs[0].agentOptions, { provider: 'provider-b', model: 'model-b' })
  assert.equal(Object.hasOwn(harness.state.specs[0].agentOptions, 'reasoningEffort'), false)
  assert.deepEqual(route, { provider: 'provider-b', model: 'model-b' })
})

test('awaits authorization before native dispatch and accepts only strict true', async () => {
  // A pending authorization must block startActivation until it settles true.
  const gate = deferred()
  let starts = 0
  const harness = makeHarness({
    authorize: () => gate.promise,
    startActivation: async () => {
      starts += 1
      return {
        childId: 'child-gated',
        result: Promise.resolve({ output: [{ type: 'text', text: 'gated ok' }], stopReason: 'completed' }),
        dispose: async () => {},
      }
    },
  })
  const execute = adapterFor(harness)
  const { request } = input()
  const pending = execute(request)
  await tick()
  assert.equal(harness.state.authorizeCalls, 1)
  assert.equal(starts, 0)
  assert.equal(harness.state.specs.length, 0)
  gate.resolve(true)
  const result = await pending
  assert.deepEqual(result, { output: 'gated ok', childId: 'child-gated' })
  assert.equal(starts, 1)

  // Any value other than the boolean true is a denial, never coercion.
  for (const denied of [false, 1, 'true', {}, [], null, undefined, 0, '']) {
    let startCalls = 0
    const deniedHarness = makeHarness({
      authorize: async () => denied,
      startActivation: async () => {
        startCalls += 1
        throw new Error('must not dispatch')
      },
    })
    await assert.rejects(
      adapterFor(deniedHarness)(input().request),
      (error) => {
        assert.equal(error.code, 'NOT_DISPATCHED')
        assert.equal(error.reason, 'AUTHORIZE_DENIED')
        return true
      },
    )
    assert.equal(deniedHarness.state.authorizeCalls, 1)
    assert.equal(startCalls, 0)
  }
})

test('authorization exceptions reject as NOT_DISPATCHED and never dispatch', async () => {
  const boom = new Error('authorization backend unavailable')
  const harness = makeHarness({
    authorize: async () => { throw boom },
    startActivation: async () => { throw new Error('must not start') },
  })
  await assert.rejects(adapterFor(harness)(input().request), (error) => {
    assert.equal(error.code, 'NOT_DISPATCHED')
    assert.equal(error.reason, 'AUTHORIZE_FAILED')
    assert.equal(error.cause, boom)
    return true
  })
  assert.equal(harness.state.specs.length, 0)

  const syncBoom = new Error('synchronous authorization failure')
  const execute = createDshAdapter({
    ctx: harness.ctx,
    parent: PARENT,
    backend: BACKEND,
    authorize: () => { throw syncBoom },
  })
  await assert.rejects(execute(input().request), (error) => {
    assert.equal(error.code, 'NOT_DISPATCHED')
    assert.equal(error.reason, 'AUTHORIZE_FAILED')
    assert.equal(error.cause, syncBoom)
    return true
  })
})

test('invalid inputs fail closed before authorization or dispatch', async () => {
  const base = () => ({ role: ROLE, route: BASE_ROUTE, prompt: PROMPT, signal: new AbortController().signal, key: KEY })
  const cases = [
    ['missing input', () => undefined, 'INVALID_ARGUMENT'],
    ['null input', () => null, 'INVALID_ARGUMENT'],
    ['primitive input', () => 'task', 'INVALID_ARGUMENT'],
    ['array input', () => [], 'INVALID_ARGUMENT'],
    ['missing role', () => ({ ...base(), role: undefined }), 'INVALID_ROLE'],
    ['null role', () => ({ ...base(), role: null }), 'INVALID_ROLE'],
    ['empty role', () => ({ ...base(), role: '   ' }), 'INVALID_ROLE'],
    ['numeric role', () => ({ ...base(), role: 42 }), 'INVALID_ROLE'],
    ['null route', () => ({ ...base(), route: null }), 'INVALID_ROUTE'],
    ['array route', () => ({ ...base(), route: [] }), 'INVALID_ROUTE'],
    ['route without provider', () => ({ ...base(), route: { model: 'm' } }), 'INVALID_ROUTE'],
    ['route without model', () => ({ ...base(), route: { provider: 'p' } }), 'INVALID_ROUTE'],
    ['empty provider', () => ({ ...base(), route: { provider: ' ', model: 'm' } }), 'INVALID_ROUTE'],
    ['non-string model', () => ({ ...base(), route: { provider: 'p', model: 7 } }), 'INVALID_ROUTE'],
    ['empty reasoningEffort', () => ({ ...base(), route: { provider: 'p', model: 'm', reasoningEffort: '' } }), 'INVALID_ROUTE'],
    ['numeric reasoningEffort', () => ({ ...base(), route: { provider: 'p', model: 'm', reasoningEffort: 3 } }), 'INVALID_ROUTE'],
    ['unknown route field', () => ({ ...base(), route: { provider: 'p', model: 'm', maxTokens: 1 } }), 'INVALID_ROUTE'],
    ['empty prompt', () => ({ ...base(), prompt: '' }), 'INVALID_PROMPT'],
    ['blank prompt', () => ({ ...base(), prompt: '   ' }), 'INVALID_PROMPT'],
    ['numeric prompt', () => ({ ...base(), prompt: 5 }), 'INVALID_PROMPT'],
    ['missing signal', () => ({ ...base(), signal: undefined }), 'INVALID_SIGNAL'],
    ['fake signal', () => ({ ...base(), signal: { aborted: false } }), 'INVALID_SIGNAL'],
    ['missing key', () => ({ ...base(), key: undefined }), 'INVALID_KEY'],
    ['empty key', () => ({ ...base(), key: '' }), 'INVALID_KEY'],
    ['numeric key', () => ({ ...base(), key: 9 }), 'INVALID_KEY'],
  ]
  for (const [label, buildInput, expectedReason] of cases) {
    const harness = makeHarness({ startActivation: async () => { throw new Error('must not start') } })
    const execute = adapterFor(harness)
    await assert.rejects(execute(buildInput()), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED', label)
      assert.equal(error.reason, expectedReason, label)
      return true
    }, label)
    assert.equal(harness.state.authorizeCalls, 0, label)
    assert.equal(harness.state.specs.length, 0, label)
  }
})

test('a pre-aborted signal refuses before authorization and dispatch', async () => {
  const controller = new AbortController()
  controller.abort(new Error('caller stop'))
  const harness = makeHarness({ startActivation: async () => { throw new Error('must not start') } })
  await assert.rejects(
    adapterFor(harness)({ role: ROLE, route: BASE_ROUTE, prompt: PROMPT, signal: controller.signal, key: KEY }),
    (error) => {
      assert.equal(error.name, 'AbortError')
      assert.equal(error.code, 'ABORTED')
      assert.equal(error.reason, 'CANCELLED')
      assert.equal(error.stopReason, 'aborted')
      assert.equal(error.childId, undefined)
      return true
    },
  )
  assert.equal(harness.state.authorizeCalls, 0)
  assert.equal(harness.state.specs.length, 0)
})

test('an abort while authorization is pending rejects without dispatch', async () => {
  const gate = deferred()
  const harness = makeHarness({ authorize: () => gate.promise })
  const { controller, request } = input()
  const pending = adapterFor(harness)(request)
  await tick()
  assert.equal(harness.state.authorizeCalls, 1)
  assert.equal(harness.state.specs.length, 0)
  controller.abort()
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    return true
  })
  assert.equal(harness.state.specs.length, 0)
  // A late authorization grant must not wake a dispatch.
  gate.resolve(true)
  await tick()
  assert.equal(harness.state.specs.length, 0)
})

test('native service and provider capability checks fail closed before authorization', async () => {
  const serviceCases = [
    ['missing context service', {}, 'SERVICE_UNAVAILABLE'],
    ['throwing service lookup', { get: () => { throw new Error('no service binding') } }, 'SERVICE_UNAVAILABLE'],
    ['incomplete service', { get: () => ({ getProvider: () => makeProvider() }) }, 'SERVICE_UNAVAILABLE'],
    ['service without resolveMaxDepth', { get: () => ({ startActivation: async () => {}, getProvider: () => makeProvider() }) }, 'SERVICE_UNAVAILABLE'],
  ]
  for (const [label, ctx, expectedReason] of serviceCases) {
    const harness = makeHarness({ ctx, startActivation: async () => { throw new Error('must not start') } })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED', label)
      assert.equal(error.reason, expectedReason, label)
      return true
    }, label)
    assert.equal(harness.state.authorizeCalls, 0, label)
    assert.equal(harness.state.specs.length, 0, label)
  }

  const providerCases = [
    ['unregistered provider', () => undefined, 'PROVIDER_NOT_FOUND'],
    ['throwing provider lookup', () => { throw new Error('provider map broken') }, 'PROVIDER_LOOKUP_FAILED'],
    ['non-object provider', () => 'spawn', 'INVALID_PROVIDER'],
    ['provider name mismatch', () => makeProvider({ name: 'other' }), 'INVALID_PROVIDER'],
    ['missing capabilities', () => makeProvider({ capabilities: undefined }), 'UNSUPPORTED_CAPABILITY'],
    ['no agentOptions capability', () => makeProvider({ capabilities: { agentOptions: false, agentPreset: true, depthLimit: true } }), 'UNSUPPORTED_CAPABILITY'],
    ['no depthLimit capability', () => makeProvider({ capabilities: { agentOptions: true, agentPreset: false, depthLimit: false } }), 'UNSUPPORTED_CAPABILITY'],
    ['no execution entry', () => makeProvider({ continuable: false, start: undefined }), 'UNSUPPORTED_CAPABILITY'],
  ]
  for (const [label, getProvider, expectedReason] of providerCases) {
    const harness = makeHarness({
      getProvider,
      startActivation: async () => { throw new Error('must not start') },
    })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED', label)
      assert.equal(error.reason, expectedReason, label)
      return true
    }, label)
    assert.equal(harness.state.authorizeCalls, 0, label)
    assert.equal(harness.state.specs.length, 0, label)
  }
})

test('accepts an external provider that declares start()', async () => {
  const externalProvider = makeProvider({
    continuable: undefined,
    start: async () => { throw new Error('the fake service owns execution, not provider.start') },
  })
  const harness = makeHarness({ providerObj: externalProvider })
  const result = await adapterFor(harness)(input().request)
  assert.deepEqual(result, { output: 'ok', childId: 'child-default' })
  assert.equal(harness.state.specs.length, 1)
  assert.deepEqual(harness.state.specs[0].agentOptions, BASE_ROUTE)
})

test('resolves the native service through ctx.get with ctx.subagents fallback', async () => {
  for (const makeCtx of [
    (service) => ({ subagents: service }),
    (service) => ({ get: () => undefined, subagents: service }),
    (service) => ({ get: (name) => (name === 'subagents' ? service : undefined) }),
  ]) {
    const harness = makeHarness()
    const execute = adapterFor(harness, { ctx: makeCtx(harness.state.service) })
    const result = await execute(input().request)
    assert.deepEqual(result, { output: 'ok', childId: 'child-default' })
    assert.equal(harness.state.specs.length, 1)
  }
})

test('re-checks the native provider after authorization and fails closed when it disappears or degrades', async () => {
  // Provider removed while authorization is pending.
  {
    const gate = deferred()
    let lookups = 0
    const harness = makeHarness({
      authorize: () => gate.promise,
      getProvider: () => {
        lookups += 1
        return lookups === 1 ? makeProvider() : undefined
      },
    })
    const pending = adapterFor(harness)(input().request)
    await tick()
    assert.equal(harness.state.authorizeCalls, 1)
    gate.resolve(true)
    await assert.rejects(pending, (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'PROVIDER_CHANGED')
      return true
    })
    assert.equal(lookups, 2)
    assert.equal(harness.state.specs.length, 0)
  }

  // The same provider object loses its route-override capability while authorization is pending.
  {
    const gate = deferred()
    let lookups = 0
    const providerObj = makeProvider()
    const harness = makeHarness({
      authorize: () => gate.promise,
      getProvider: () => {
        lookups += 1
        if (lookups === 2) providerObj.capabilities = { agentOptions: false, agentPreset: false, depthLimit: true }
        return providerObj
      },
    })
    const pending = adapterFor(harness)(input().request)
    await tick()
    gate.resolve(true)
    await assert.rejects(pending, (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'UNSUPPORTED_CAPABILITY')
      return true
    })
    assert.equal(harness.state.specs.length, 0)
  }

  // The same provider object loses depthLimit while the user depth cap is defined.
  {
    const gate = deferred()
    let lookups = 0
    const providerObj = makeProvider()
    const harness = makeHarness({
      authorize: () => gate.promise,
      getProvider: () => {
        lookups += 1
        if (lookups === 2) providerObj.capabilities = { agentOptions: true, agentPreset: false, depthLimit: false }
        return providerObj
      },
    })
    const pending = adapterFor(harness)(input().request)
    await tick()
    gate.resolve(true)
    await assert.rejects(pending, (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'UNSUPPORTED_CAPABILITY')
      return true
    })
    assert.equal(harness.state.specs.length, 0)
  }
})

test('re-checks the exact provider object identity across the authorization await', async () => {
  const gate = deferred()
  const originalProvider = makeProvider()
  const replacementProvider = makeProvider() // same name and capabilities, different object
  let lookups = 0
  const harness = makeHarness({
    authorize: () => gate.promise,
    getProvider: () => {
      lookups += 1
      return lookups === 1 ? originalProvider : replacementProvider
    },
  })
  const pending = adapterFor(harness)(input().request)
  await tick()
  assert.equal(harness.state.authorizeCalls, 1)
  assert.equal(lookups, 1)
  gate.resolve(true)
  await assert.rejects(pending, (error) => {
    assert.equal(error.code, 'NOT_DISPATCHED')
    assert.equal(error.reason, 'PROVIDER_CHANGED')
    return true
  })
  assert.equal(lookups, 2)
  assert.equal(harness.state.specs.length, 0)
})

test('uses native resolveMaxDepth() for the depth cap and refuses a missing depthLimit', async () => {
  // A concrete native depth policy is forwarded as maxDepth to startActivation.
  {
    const harness = makeHarness({ resolveMaxDepth: () => 4 })
    const result = await adapterFor(harness)(input().request)
    assert.deepEqual(result, { output: 'ok', childId: 'child-default' })
    assert.equal(harness.state.depthLookups, 2, 'resolved before and after authorization')
    assert.equal(harness.state.specs[0].maxDepth, 4)
  }

  // A defined maxDepth is refused when the provider cannot enforce it.
  {
    const harness = makeHarness({
      resolveMaxDepth: () => 2,
      providerObj: makeProvider({ capabilities: { agentOptions: true, agentPreset: false, depthLimit: false } }),
    })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'UNSUPPORTED_CAPABILITY')
      return true
    })
    assert.equal(harness.state.authorizeCalls, 0)
    assert.equal(harness.state.specs.length, 0)
  }

  // Undefined depth policy is provider-managed: omit maxDepth and do not require depthLimit.
  {
    const harness = makeHarness({
      resolveMaxDepth: () => undefined,
      providerObj: makeProvider({ capabilities: { agentOptions: true, agentPreset: false, depthLimit: false } }),
    })
    const result = await adapterFor(harness)(input().request)
    assert.deepEqual(result, { output: 'ok', childId: 'child-default' })
    assert.equal(Object.hasOwn(harness.state.specs[0], 'maxDepth'), false)
  }

  // The native policy is sampled again after authorization and can refuse dispatch.
  {
    const gate = deferred()
    let policies = [1, 7]
    const harness = makeHarness({
      authorize: () => gate.promise,
      resolveMaxDepth: () => policies.shift(),
    })
    const pending = adapterFor(harness)(input().request)
    await tick()
    gate.resolve(true)
    const result = await pending
    assert.deepEqual(result, { output: 'ok', childId: 'child-default' })
    assert.equal(harness.state.specs[0].maxDepth, 7)
  }

  // Invalid native depth values and failing policy lookup fail closed before authorization.
  for (const bad of [-1, 1.5, '1', null, NaN, Infinity]) {
    const harness = makeHarness({ resolveMaxDepth: () => bad })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'INVALID_DEPTH_POLICY')
      return true
    })
    assert.equal(harness.state.authorizeCalls, 0)
    assert.equal(harness.state.specs.length, 0)
  }
  {
    const cause = new Error('depth policy unavailable')
    const harness = makeHarness({ resolveMaxDepth: () => { throw cause } })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'NOT_DISPATCHED')
      assert.equal(error.reason, 'DEPTH_POLICY_FAILED')
      assert.equal(error.cause, cause)
      return true
    })
    assert.equal(harness.state.authorizeCalls, 0)
    assert.equal(harness.state.specs.length, 0)
  }
})

test('an abort during native startup rejects as ABORTED without inventing an activation', async () => {
  const controller = new AbortController()
  let seenSignal
  const harness = makeHarness({
    startActivation: (spec) => new Promise((resolve, reject) => {
      seenSignal = spec.signal
      spec.signal.addEventListener('abort', () => reject(new Error('startup cancelled')), { once: true })
    }),
  })
  const pending = adapterFor(harness)({
    role: ROLE,
    route: BASE_ROUTE,
    prompt: PROMPT,
    signal: controller.signal,
    key: KEY,
  })
  await tick()
  assert.equal(seenSignal, controller.signal)
  assert.equal(harness.state.specs.length, 1)
  controller.abort()
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.childId, undefined)
    return true
  })
})

test('an activation that resolves after abort is disposed and never returned', async () => {
  const controller = new AbortController()
  const gate = deferred()
  let disposeCalls = 0
  const lateActivation = {
    childId: 'child-late',
    name: 'child-late',
    result: Promise.resolve({ output: [{ type: 'text', text: 'late output' }], stopReason: 'completed' }),
    dispose: async () => { disposeCalls += 1 },
  }
  const harness = makeHarness({ startActivation: () => gate.promise })
  const pending = adapterFor(harness)({
    role: ROLE,
    route: BASE_ROUTE,
    prompt: PROMPT,
    signal: controller.signal,
    key: KEY,
  })
  await tick()
  assert.equal(harness.state.specs.length, 1)
  controller.abort()
  gate.resolve(lateActivation)
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.childId, 'child-late')
    return true
  })
  assert.equal(disposeCalls, 1)
})

test('abort disposes only the exact activation and preserves its native stopReason', async () => {
  const first = controlledActivation('child-a')
  const second = controlledActivation('child-b')
  let starts = 0
  const harness = makeHarness({
    startActivation: async () => {
      starts += 1
      return starts === 1 ? first.activation : second.activation
    },
  })
  const execute = adapterFor(harness)
  const a = input({ key: 'key-a' })
  const b = input({ key: 'key-b' })
  const pendingA = execute(a.request)
  const pendingB = execute(b.request)
  await tick()
  assert.equal(harness.state.specs.length, 2)
  assert.notEqual(harness.state.specs[0].signal, harness.state.specs[1].signal)

  a.controller.abort()
  assert.equal(first.disposeCalls(), 1)
  assert.equal(second.disposeCalls(), 0)

  first.resolveResult({
    output: [{ type: 'text', text: 'partial output' }],
    stopReason: 'aborted',
    diagnostic: 'cancelled by caller',
  })
  first.resolveDispose()
  await assert.rejects(pendingA, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.diagnostic, 'cancelled by caller')
    assert.equal(error.childId, 'child-a')
    return true
  })
  assert.equal(first.disposeCalls(), 1)
  assert.equal(second.disposeCalls(), 0)

  second.resolveResult({ output: [{ type: 'text', text: 'done b' }], stopReason: 'completed' })
  assert.deepEqual(await pendingB, { output: 'done b', childId: 'child-b' })
  assert.equal(first.disposeCalls(), 1)
  assert.equal(second.disposeCalls(), 0)

  // Cancelling after natural completion must not dispose the finished child.
  b.controller.abort()
  await tick()
  assert.equal(second.disposeCalls(), 0)
  assert.equal(getEventListeners(a.controller.signal, 'abort').length, 0)
  assert.equal(getEventListeners(b.controller.signal, 'abort').length, 0)
})

test('abort awaits disposal and reports a cleanup failure as the abort cause', async () => {
  const controlled = controlledActivation('child-c')
  const harness = makeHarness({ startActivation: async () => controlled.activation })
  const controller = new AbortController()
  const pending = adapterFor(harness)({
    role: ROLE,
    route: BASE_ROUTE,
    prompt: PROMPT,
    signal: controller.signal,
    key: KEY,
  })
  await tick()
  controller.abort()
  assert.equal(controlled.disposeCalls(), 1)
  controlled.resolveResult({ output: [], stopReason: 'aborted' })

  let settled = false
  pending.then(() => { settled = true }, () => { settled = true })
  await tick()
  assert.equal(settled, false, 'execution must wait for exact-activation disposal')

  const cleanupError = new Error('native disposal failed')
  controlled.rejectDispose(cleanupError)
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.childId, 'child-c')
    assert.equal(error.cause, cleanupError)
    return true
  })
  await tick()
})

test('a completion racing an abort still fails as aborted', async () => {
  const controlled = controlledActivation('child-race')
  const harness = makeHarness({ startActivation: async () => controlled.activation })
  const controller = new AbortController()
  const pending = adapterFor(harness)({
    role: ROLE,
    route: BASE_ROUTE,
    prompt: PROMPT,
    signal: controller.signal,
    key: KEY,
  })
  await tick()
  controller.abort()
  controlled.resolveResult({ output: [{ type: 'text', text: 'completed too late' }], stopReason: 'completed' })
  controlled.resolveDispose()
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.childId, 'child-race')
    return true
  })
})

test('every non-completed stopReason rejects with the exact native stopReason', async () => {
  const cases = [
    ['error', 'native model failure'],
    ['max-tokens', 'output limit reached'],
    ['refusal', 'child declined the task'],
    ['aborted', 'backend stopped it'],
    ['custom-variant', undefined],
  ]
  for (const [stopReason, diagnostic] of cases) {
    let disposeCalls = 0
    const harness = makeHarness({
      startActivation: async () => ({
        childId: 'child-stop',
        name: 'child-stop',
        result: Promise.resolve({
          output: [{ type: 'text', text: 'partial output' }],
          stopReason,
          ...(diagnostic !== undefined ? { diagnostic } : {}),
        }),
        dispose: async () => { disposeCalls += 1 },
      }),
    })
    const { controller, request } = input()
    await assert.rejects(adapterFor(harness)(request), (error) => {
      assert.equal(error.name, 'DshAdapterError', stopReason)
      assert.equal(error.code, 'SUBAGENT_STOPPED', stopReason)
      assert.equal(error.reason, 'STOP_REASON', stopReason)
      assert.equal(error.stopReason, stopReason, stopReason)
      assert.equal(error.diagnostic, diagnostic, stopReason)
      assert.equal(error.childId, 'child-stop', stopReason)
      return true
    }, stopReason)
    assert.equal(disposeCalls, 0, `${stopReason}: natural settlement is not a cancellation`)
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0, stopReason)
  }
})

test('a native result rejection is propagated unchanged', async () => {
  const nativeError = new Error('native transport failed')
  const controlled = controlledActivation('child-reject')
  const harness = makeHarness({ startActivation: async () => controlled.activation })
  const pending = adapterFor(harness)(input().request)
  await tick()
  controlled.rejectResult(nativeError)
  await assert.rejects(pending, (error) => {
    assert.equal(error, nativeError)
    return true
  })
  assert.equal(controlled.disposeCalls(), 0)
})

test('an aborted run whose native result rejects reports the abort with that cause', async () => {
  const nativeError = new Error('transport failed during cancellation')
  const controlled = controlledActivation('child-abort-reject')
  const harness = makeHarness({ startActivation: async () => controlled.activation })
  const { controller, request } = input()
  const pending = adapterFor(harness)(request)
  await tick()
  controller.abort()
  controlled.rejectResult(nativeError)
  controlled.resolveDispose()
  await assert.rejects(pending, (error) => {
    assert.equal(error.name, 'AbortError')
    assert.equal(error.code, 'ABORTED')
    assert.equal(error.stopReason, 'aborted')
    assert.equal(error.childId, 'child-abort-reject')
    assert.equal(error.cause, nativeError)
    return true
  })
})

test('malformed native activations and results fail closed', async () => {
  const malformedActivations = [
    null,
    'nope',
    {},
    { childId: 'child-x' },
    { childId: 'child-x', dispose: async () => {}, result: null },
    { childId: 'child-x', result: Promise.resolve({ output: [], stopReason: 'completed' }), dispose: 'not-a-function' },
  ]
  for (const value of malformedActivations) {
    const harness = makeHarness({ startActivation: async () => value })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'INVALID_ACTIVATION')
      assert.equal(error.reason, 'INVALID_ACTIVATION')
      return true
    })
  }

  let cleanupCalls = 0
  const missingResult = makeHarness({
    startActivation: async () => ({
      childId: 'child-missing-result',
      dispose: async () => { cleanupCalls += 1 },
    }),
  })
  await assert.rejects(adapterFor(missingResult)(input().request), (error) => {
    assert.equal(error.code, 'INVALID_ACTIVATION')
    assert.equal(error.childId, 'child-missing-result')
    return true
  })
  assert.equal(cleanupCalls, 1, 'the partial activation is disposed when possible')

  const invalidResults = [
    ['non-object result', null],
    ['missing stopReason', { output: [] }],
    ['empty stopReason', { output: [], stopReason: '' }],
    ['numeric stopReason', { output: [], stopReason: 1 }],
    ['non-string diagnostic', { output: [], stopReason: 'completed', diagnostic: 42 }],
    ['non-array output', { output: 'text', stopReason: 'completed' }],
    ['null output block', { output: [null], stopReason: 'completed' }],
    ['block without type', { output: [{ text: 'x' }], stopReason: 'completed' }],
    ['text block without string', { output: [{ type: 'text', text: 42 }], stopReason: 'completed' }],
  ]
  for (const [label, nativeResult] of invalidResults) {
    const harness = makeHarness({
      startActivation: async () => ({
        childId: 'child-bad',
        result: Promise.resolve(nativeResult),
        dispose: async () => {},
      }),
    })
    await assert.rejects(adapterFor(harness)(input().request), (error) => {
      assert.equal(error.code, 'INVALID_RESULT', label)
      assert.equal(error.reason, 'INVALID_RESULT', label)
      assert.equal(error.childId, 'child-bad', label)
      return true
    }, label)
  }
})

test('completed output concatenates visible text blocks and permits empty output', async () => {
  const scenarios = [
    [[], ''],
    [[
      { type: 'reasoning', text: 'hidden' },
      { type: 'tool-call', id: 'call-1', name: 'tool', arguments: '{}' },
    ], ''],
    [[
      { type: 'text', text: 'a' },
      { type: 'text', text: '' },
      { type: 'text', text: 'b' },
    ], 'ab'],
  ]
  for (const [output, expected] of scenarios) {
    const harness = makeHarness({
      startActivation: async () => ({
        childId: 'child-text',
        result: Promise.resolve({ output, stopReason: 'completed' }),
        dispose: async () => {},
      }),
    })
    const result = await adapterFor(harness)(input().request)
    assert.deepEqual(result, { output: expected, childId: 'child-text' })
    assert.equal(Object.hasOwn(result, 'usage'), false)
  }
})

test('concurrent executions keep independent routes, child ids and outputs', async () => {
  const first = controlledActivation('child-first')
  const second = controlledActivation('child-second')
  let starts = 0
  const harness = makeHarness({
    startActivation: async () => {
      starts += 1
      return starts === 1 ? first.activation : second.activation
    },
  })
  const execute = adapterFor(harness)
  const firstRoute = { provider: 'provider-one', model: 'model-one', reasoningEffort: 'low' }
  const secondRoute = { provider: 'provider-two', model: 'model-two' }
  const pendingFirst = execute({ role: ROLE, route: firstRoute, prompt: 'first prompt', signal: new AbortController().signal, key: 'key-first' })
  const pendingSecond = execute({ role: ROLE, route: secondRoute, prompt: 'second prompt', signal: new AbortController().signal, key: 'key-second' })
  await tick()
  assert.equal(harness.state.specs.length, 2)
  assert.deepEqual(harness.state.specs[0].agentOptions, firstRoute)
  assert.deepEqual(harness.state.specs[1].agentOptions, secondRoute)
  assert.equal(harness.state.specs[0].label, 'key-first')
  assert.equal(harness.state.specs[1].label, 'key-second')
  assert.deepEqual(harness.state.specs[0].prompt, [{ type: 'text', text: 'first prompt' }])
  assert.deepEqual(harness.state.specs[1].prompt, [{ type: 'text', text: 'second prompt' }])

  second.resolveResult({ output: [{ type: 'text', text: 'second output' }], stopReason: 'completed' })
  const secondResult = await pendingSecond
  first.resolveResult({ output: [{ type: 'text', text: 'first output' }], stopReason: 'completed' })
  const firstResult = await pendingFirst
  assert.deepEqual(firstResult, { output: 'first output', childId: 'child-first' })
  assert.deepEqual(secondResult, { output: 'second output', childId: 'child-second' })
})
