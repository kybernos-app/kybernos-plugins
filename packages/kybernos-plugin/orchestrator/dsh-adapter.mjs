// Native DSH subagent adapter for the independent orchestrator.
//
// Contract inspected in the engine checkout @deepseek-ai/dsh-subagent
// 0.4.0-alpha.1:
//   - `ctx.subagents.getProvider(name)` returns a SubagentProvider whose
//     `capabilities.agentOptions` gates route overrides and whose
//     `capabilities.depthLimit` gates an explicit `maxDepth`.
//   - `ctx.subagents.resolveMaxDepth()` resolves the same user depth policy the
//     official dsh-tool-subagent uses; a defined result is forwarded as
//     `maxDepth` and requires the provider's `depthLimit` capability, while an
//     undefined result leaves the recursion budget to the provider.
//   - `ctx.subagents.startActivation(spec)` accepts `{ provider, label, prompt,
//     parent, signal, delivery, agentOptions, maxDepth? }` and resolves only
//     once the child is published. With `delivery: 'caller'` the caller awaits
//     the result and no parent-facing completion notice is produced.
//   - `SubagentActivation` exposes `childId`, `result` (Promise<SubagentResult>)
//     and `dispose()`; dispose addresses that exact activation and never a
//     later resume.
//   - `SubagentResult` is `{ output: ContentBlock[], diagnostic?, stopReason }`
//     with stopReason 'completed' | 'aborted' | 'error' | 'max-tokens' |
//     'refusal'. It has no token usage field.
//
// Failure policy (fail closed):
//   - `code: 'NOT_DISPATCHED'` is used only when this adapter proved that no
//     native dispatch could happen: invalid input, missing capability,
//     authorization not strictly `true`, or a provider changed before dispatch.
//   - Never allow native errors to impersonate scheduler control codes.
//   - `code: 'ABORTED'` (name 'AbortError'): the caller signal won. The exact
//     activation is disposed and its terminal stopReason is preserved when it
//     is not 'completed'; otherwise the reported stopReason is 'aborted'.
//   - `code: 'SUBAGENT_STOPPED'`: the native result ended with any stopReason
//     other than 'completed'; `stopReason`, `diagnostic` and `childId` are
//     copied exactly.
//   - `code: 'INVALID_ACTIVATION'` / `'INVALID_RESULT'`: the native seam broke
//     its shape; no output is guessed.
//   - `usage` is omitted rather than estimated: the native result does not
//     expose token usage for caller-delivered runs.

const ROUTE_KEYS = new Set(['provider', 'model', 'reasoningEffort'])
const ABORTED = Symbol('aborted')

function nativeFailure (cause) {
  if (cause?.code !== 'NOT_DISPATCHED' && cause?.code !== 'CONFLICT') return cause
  return adapterError('Native dispatch outcome is uncertain', { code: 'UNKNOWN_DISPATCH', cause })
}

const isNonEmptyString = value => typeof value === 'string' && value.trim().length > 0

function adapterError (message, { code, reason, stopReason, diagnostic, childId, cause } = {}) {
  const error = new Error(message, cause === undefined ? undefined : { cause })
  error.name = 'DshAdapterError'
  if (code !== undefined) error.code = code
  if (reason !== undefined) error.reason = reason
  if (stopReason !== undefined) error.stopReason = stopReason
  if (diagnostic !== undefined) error.diagnostic = diagnostic
  if (childId !== undefined) error.childId = childId
  return error
}

function refuse (reason, message, extra = {}) {
  return adapterError(message, { code: 'NOT_DISPATCHED', reason, ...extra })
}

function abortFailure ({ signal, childId, stopReason = 'aborted', diagnostic, cause } = {}) {
  const error = adapterError(
    diagnostic ? `DSH subagent execution aborted: ${diagnostic}` : 'DSH subagent execution aborted',
    {
      code: 'ABORTED',
      reason: 'CANCELLED',
      stopReason,
      diagnostic,
      childId,
      cause: cause ?? signal?.reason,
    },
  )
  error.name = 'AbortError'
  return error
}

// Race a promise with a caller signal while always attaching rejection
// handlers to the promise, so an abort cannot leave an unhandled rejection.
function waitWithSignal (promise, signal) {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = () => signal.removeEventListener('abort', onAbort)
    const onAbort = () => {
      if (settled) return
      settled = true
      finish()
      reject(ABORTED)
    }
    const settle = (fn) => (value) => {
      if (settled) return
      settled = true
      finish()
      fn(value)
    }
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(settle(resolve), settle(reject))
  })
}

function normalizeRoute (route) {
  if (route === null || typeof route !== 'object' || Array.isArray(route)) {
    throw refuse('INVALID_ROUTE', 'route must be an object with provider, model and optional reasoningEffort')
  }
  for (const key of Object.keys(route)) {
    if (!ROUTE_KEYS.has(key)) {
      throw refuse('INVALID_ROUTE', `route contains an unsupported field: ${key}`)
    }
  }
  if (!Object.hasOwn(route, 'provider') || !Object.hasOwn(route, 'model')) {
    throw refuse('INVALID_ROUTE', 'route.provider and route.model are required')
  }
  const { provider, model, reasoningEffort } = route
  if (!isNonEmptyString(provider) || !isNonEmptyString(model)) {
    throw refuse('INVALID_ROUTE', 'route.provider and route.model must be non-empty strings')
  }
  if (reasoningEffort !== undefined && !isNonEmptyString(reasoningEffort)) {
    throw refuse('INVALID_ROUTE', 'route.reasoningEffort must be a non-empty string when present')
  }
  return Object.freeze({
    provider,
    model,
    ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
  })
}

function validateRole (role) {
  if (typeof role === 'string') {
    if (!isNonEmptyString(role)) throw refuse('INVALID_ROLE', 'role must be a non-empty string or an object')
    return
  }
  if (role === null || typeof role !== 'object' || Array.isArray(role)) {
    throw refuse('INVALID_ROLE', 'role must be a non-empty string or an object')
  }
}

function readProvider (service, backend, expectedProvider) {
  let provider
  try {
    provider = service.getProvider(backend)
  } catch (error) {
    throw refuse('PROVIDER_LOOKUP_FAILED', `DSH subagent provider lookup failed for "${backend}"`, { cause: error })
  }
  if (expectedProvider !== undefined) {
    if (provider !== expectedProvider) {
      throw refuse(
        'PROVIDER_CHANGED',
        `DSH subagent provider "${backend}" changed while authorization was pending`,
      )
    }
    return provider
  }
  if (provider === undefined || provider === null) {
    throw refuse('PROVIDER_NOT_FOUND', `DSH subagent provider "${backend}" is not registered`)
  }
  return provider
}

function checkProvider (provider, backend, maxDepth) {
  if (typeof provider !== 'object') {
    throw refuse('INVALID_PROVIDER', `DSH subagent provider "${backend}" has an invalid descriptor`)
  }
  if (provider.name !== backend) {
    throw refuse('INVALID_PROVIDER', `DSH subagent provider name does not match "${backend}"`)
  }
  const capabilities = provider.capabilities
  if (capabilities === null || typeof capabilities !== 'object' || capabilities.agentOptions !== true) {
    throw refuse(
      'UNSUPPORTED_CAPABILITY',
      `DSH subagent provider "${backend}" does not support native agentOptions route overrides`,
    )
  }
  if (maxDepth !== undefined && capabilities.depthLimit !== true) {
    throw refuse(
      'UNSUPPORTED_CAPABILITY',
      `DSH subagent provider "${backend}" does not support depthLimit required by native maxDepth ${maxDepth}`,
    )
  }
  if (provider.continuable !== true && typeof provider.start !== 'function') {
    throw refuse(
      'UNSUPPORTED_CAPABILITY',
      `DSH subagent provider "${backend}" declares neither continuable execution nor start()`,
    )
  }
  return provider
}

function resolveNative (ctx, backend, expectedProvider) {
  let service
  try {
    if (typeof ctx.get === 'function') service = ctx.get('subagents')
    if (service === undefined || service === null) service = ctx.subagents
  } catch (error) {
    throw refuse('SERVICE_UNAVAILABLE', 'DSH subagents service is unavailable', { cause: error })
  }
  if (
    service === undefined || service === null || typeof service !== 'object' ||
    typeof service.startActivation !== 'function' || typeof service.getProvider !== 'function' ||
    typeof service.resolveMaxDepth !== 'function'
  ) {
    throw refuse(
      'SERVICE_UNAVAILABLE',
      'DSH subagents service does not expose startActivation, getProvider and resolveMaxDepth',
    )
  }
  const provider = readProvider(service, backend, expectedProvider)
  let maxDepth
  try {
    maxDepth = service.resolveMaxDepth()
  } catch (error) {
    throw refuse('DEPTH_POLICY_FAILED', 'DSH subagent depth policy could not be resolved', { cause: error })
  }
  if (maxDepth !== undefined && (!Number.isSafeInteger(maxDepth) || maxDepth < 0)) {
    throw refuse('INVALID_DEPTH_POLICY', 'DSH subagent depth policy must be undefined or a non-negative safe integer')
  }
  checkProvider(provider, backend, maxDepth)
  return { service, provider, maxDepth }
}

function invalidResult (childId, message) {
  return adapterError(`DSH subagent returned an invalid result: ${message}`, {
    code: 'INVALID_RESULT',
    reason: 'INVALID_RESULT',
    childId,
  })
}

function extractText (output, childId) {
  if (!Array.isArray(output)) throw invalidResult(childId, 'output is not an array')
  const parts = []
  for (const block of output) {
    if (block === null || typeof block !== 'object' || Array.isArray(block) || typeof block.type !== 'string') {
      throw invalidResult(childId, 'output contains a malformed content block')
    }
    if (block.type === 'text') {
      if (typeof block.text !== 'string') throw invalidResult(childId, 'text block has no string text')
      parts.push(block.text)
    }
  }
  return parts.join('')
}

/**
 * Create an orchestrator executor backed by DSH's native subagent seam.
 *
 * @param {object} options
 * @param {object} options.ctx DSH Cordis context exposing `subagents`.
 * @param {object} options.parent Exact live parent Agent passed to the native seam.
 * @param {string} options.backend Registered native subagent provider name.
 * @param {(request: {role: unknown, route: Readonly<{provider: string, model: string, reasoningEffort?: string}>, backend: string}) => Promise<boolean> | boolean} options.authorize
 *   Explicit authorization callback; only the strict boolean `true` permits dispatch.
 * @returns {(input: {role: unknown, route: {provider: string, model: string, reasoningEffort?: string}, prompt: string, signal: AbortSignal, key: string}) => Promise<{output: string, childId: string}>}
 */
export function createDshAdapter (options = {}) {
  const { ctx, parent, backend, authorize } = options ?? {}
  if (ctx === null || (typeof ctx !== 'object' && typeof ctx !== 'function')) {
    throw new TypeError('createDshAdapter requires a DSH context')
  }
  if (parent === null || typeof parent !== 'object') {
    throw new TypeError('createDshAdapter requires a parent agent')
  }
  if (!isNonEmptyString(backend)) {
    throw new TypeError('createDshAdapter requires a non-empty backend provider name')
  }
  if (typeof authorize !== 'function') {
    throw new TypeError('createDshAdapter requires an authorize function')
  }

  return async function execute (input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw refuse('INVALID_ARGUMENT', 'execute expects an object with role, route, prompt, signal and key')
    }
    const { role, route, prompt, signal, key } = input
    validateRole(role)
    const normalizedRoute = normalizeRoute(route)
    if (!isNonEmptyString(prompt)) throw refuse('INVALID_PROMPT', 'prompt must be a non-empty string')
    if (!(signal instanceof AbortSignal)) throw refuse('INVALID_SIGNAL', 'signal must be an AbortSignal')
    if (!isNonEmptyString(key)) throw refuse('INVALID_KEY', 'key must be a non-empty string')

    if (signal.aborted) throw abortFailure({ signal, stopReason: 'aborted' })

    // Native capability preflight before asking for authority.
    const preflight = resolveNative(ctx, backend)

    let authorization
    try {
      authorization = authorize({ role, route: normalizedRoute, backend })
    } catch (error) {
      throw refuse('AUTHORIZE_FAILED', 'DSH subagent authorization failed', { cause: error })
    }
    let granted
    try {
      granted = await waitWithSignal(Promise.resolve(authorization), signal)
    } catch (error) {
      if (error === ABORTED) throw abortFailure({ signal, stopReason: 'aborted' })
      throw refuse('AUTHORIZE_FAILED', 'DSH subagent authorization failed', { cause: error })
    }
    if (granted !== true) {
      throw refuse('AUTHORIZE_DENIED', 'DSH subagent authorization was not explicitly granted')
    }
    if (signal.aborted) throw abortFailure({ signal, stopReason: 'aborted' })

    // Re-check right before dispatch: the exact provider instance must still be
    // registered and its capabilities intact, and the native depth policy is
    // sampled again so a user setting change during authorization is honored.
    const current = resolveNative(ctx, backend, preflight.provider)
    const { service, maxDepth } = current

    const agentOptions = Object.freeze({
      provider: normalizedRoute.provider,
      model: normalizedRoute.model,
      ...(normalizedRoute.reasoningEffort !== undefined
        ? { reasoningEffort: normalizedRoute.reasoningEffort }
        : {}),
    })
    const spec = {
      provider: backend,
      label: key,
      parent,
      prompt: [{ type: 'text', text: prompt }],
      signal,
      delivery: 'caller',
      agentOptions,
      ...(maxDepth !== undefined ? { maxDepth } : {}),
    }

    let activation
    try {
      activation = await service.startActivation(spec)
    } catch (error) {
      if (signal.aborted) throw abortFailure({ signal, stopReason: 'aborted', cause: error })
      throw nativeFailure(error)
    }

    if (
      activation === null || typeof activation !== 'object' ||
      !isNonEmptyString(activation.childId) ||
      typeof activation.dispose !== 'function' ||
      activation.result === null || typeof activation.result !== 'object' ||
      typeof activation.result.then !== 'function'
    ) {
      let cleanupError
      if (activation !== null && typeof activation === 'object' && typeof activation.dispose === 'function') {
        try {
          await activation.dispose()
        } catch (error) {
          cleanupError = error
        }
      }
      throw adapterError('DSH subagent returned a malformed activation', {
        code: 'INVALID_ACTIVATION',
        reason: 'INVALID_ACTIVATION',
        childId: isNonEmptyString(activation?.childId) ? activation.childId : undefined,
        cause: cleanupError,
      })
    }

    const { childId } = activation
    let aborted = false
    let disposePromise
    const cancelExactActivation = () => {
      if (aborted) return
      aborted = true
      try {
        disposePromise = Promise.resolve(activation.dispose())
      } catch (error) {
        disposePromise = Promise.reject(error)
      }
      // Attach immediately so a late cleanup failure cannot become unhandled.
      disposePromise.catch(() => {})
    }
    const onAbort = () => cancelExactActivation()
    if (signal.aborted) cancelExactActivation()
    else signal.addEventListener('abort', onAbort, { once: true })

    let outcome
    let disposeOutcome
    try {
      const resultOutcome = Promise.resolve(activation.result).then(
        value => ({ ok: true, value }),
        error => ({ ok: false, error }),
      )
      outcome = await resultOutcome
      if (disposePromise && !disposeOutcome) {
        disposeOutcome = await disposePromise.then(() => ({ ok: true }), error => ({ ok: false, error }))
      }
    } finally {
      signal.removeEventListener('abort', onAbort)
    }

    const result = outcome.ok ? outcome.value : undefined
    if (aborted) {
      const nativeStopReason = outcome.ok && result !== null && typeof result === 'object'
        ? result.stopReason
        : undefined
      const stopReason = typeof nativeStopReason === 'string' && nativeStopReason.length > 0 && nativeStopReason !== 'completed'
        ? nativeStopReason
        : 'aborted'
      const diagnostic = outcome.ok && result !== null && typeof result === 'object' && typeof result.diagnostic === 'string'
        ? result.diagnostic
        : undefined
      const cause = !outcome.ok
        ? outcome.error
        : disposeOutcome && !disposeOutcome.ok
          ? disposeOutcome.error
          : undefined
      throw abortFailure({ signal, childId, stopReason, diagnostic, cause })
    }

    if (!outcome.ok) throw nativeFailure(outcome.error)
    if (result === null || typeof result !== 'object') {
      throw invalidResult(childId, 'result is not an object')
    }
    const { stopReason, diagnostic } = result
    if (!isNonEmptyString(stopReason)) throw invalidResult(childId, 'stopReason is missing or invalid')
    if (diagnostic !== undefined && typeof diagnostic !== 'string') {
      throw invalidResult(childId, 'diagnostic is not a string')
    }
    if (stopReason !== 'completed') {
      throw adapterError(
        `DSH subagent stopped with reason "${stopReason}"${diagnostic ? `: ${diagnostic}` : ''}`,
        {
          code: 'SUBAGENT_STOPPED',
          reason: 'STOP_REASON',
          stopReason,
          diagnostic,
          childId,
        },
      )
    }
    const output = extractText(result.output, childId)
    // `usage` is intentionally absent: native SubagentResult exposes no token
    // usage for a caller-delivered child, and the adapter never estimates it.
    return { output, childId }
  }
}
