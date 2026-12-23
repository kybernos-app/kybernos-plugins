// Host-independent execution. All authority (scope, policy, approvals and adapters)
// comes from the trusted caller, never from a role's output or a team file.
import { createHash } from 'node:crypto'
import { compilePlan } from './plan.mjs'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const otherwise = stage => /^(else|otherwise|sinon)$/i.test(stage.when || '')
const group = stage => JSON.stringify([...stage.inputs].sort())
const bound = (n, max) => {
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw new RangeError('Invalid execution limit')
  return n
}
const sameRoute = (a, b) => a.provider === b.provider && a.model === b.model && a.reasoningEffort === b.reasoningEffort

// Stop waiting even when a remote transport ignores cancellation. A timed-out
// dispatch is never assumed to have stopped at the destination.
async function bounded (signal, invoke) {
  signal.throwIfAborted()
  let rejectAbort
  const abort = new Promise((resolve, reject) => { rejectAbort = () => reject(signal.reason) })
  signal.addEventListener('abort', rejectAbort, { once: true })
  try { return await Promise.race([abort, invoke()]) } finally { signal.removeEventListener('abort', rejectAbort) }
}

// A retry is safe only when the adapter knows dispatch never happened. An
// uncertain effect requires reconciliation, not a second model invocation.
export async function runTeam ({ team, objective, scope, runId, store, execute, authorize, validate,
  decide, signal, answer, reconcile, concurrency = 2, maxAttempts = 1, maxCalls = 64, timeoutMs = 60000 }) {
  const plan = compilePlan(team)
  scope = Object.freeze({ tenant: scope.tenant, workspace: scope.workspace, user: scope.user, machine: scope.machine })
  const seen = new Set()
  for (const stage of plan.stages) {
    if (stage.inputs.some(id => !seen.has(id))) throw new Error('Dependency must precede its consumer')
    seen.add(stage.id)
  }
  if (typeof objective !== 'string' || !objective.trim() || typeof authorize !== 'function' || typeof validate !== 'function' || typeof execute !== 'function') throw new TypeError('Missing objective or execution policy')
  bound(concurrency, 20); bound(maxAttempts, 5); bound(maxCalls, 1000); bound(timeoutMs, 3600000)
  const fingerprint = digest([plan, objective, maxAttempts, maxCalls, timeoutMs])
  const saved = store.read(scope, runId)
  let version = saved?.version ?? 0
  const state = saved?.state ?? { fingerprint, status: 'ready', cursor: 0, calls: 0, rounds: {}, results: {}, jobs: {}, events: [], branches: {} }
  if (state.fingerprint !== fingerprint) throw new Error('Run definition changed')
  const save = (type, fields = {}) => {
    state.events.push({ type, at: Date.now(), ...fields })
    version = store.save(scope, runId, version, state)
  }
  const end = (status, reason) => {
    state.status = status
    save(status, { reason })
    return state
  }
  if (['completed', 'failed', 'cancelled', 'blocked'].includes(state.status)) return state
  // Do not steal a live owner's lease or repeat a dispatch after a crash.
  if (state.status === 'running') {
    const pending = Object.keys(state.jobs).filter(key => state.jobs[key].status !== 'completed')
    const proof = await reconcile?.({ scope, runId, version, pending: [...pending], signal })
    if (proof?.ownerStopped !== true || proof.version !== version || pending.some(key => proof.receipts?.[key] !== 'NOT_DISPATCHED')) {
      return { ...state, status: 'blocked', reason: 'RECONCILE_OWNER' }
    }
    for (const key of pending) delete state.jobs[key]
    save('owner-reconciled', { pending })
  }
  if (state.status === 'waiting') {
    if (signal?.aborted) { delete state.question; return end('cancelled', 'USER_STOP') }
    if (!answer || answer.id !== state.question.id || typeof answer.text !== 'string' || !answer.text.trim()) return state
    state.answer = answer.text
    delete state.question
  }
  if (signal?.aborted) return end('cancelled', 'USER_STOP')
  state.status = 'running'
  save('claimed')
  const stop = new AbortController()
  const session = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal
  const { stages, roles } = plan
  const roleById = new Map(roles.map(role => [role.id, role]))
  const ask = async (stage, kind, inputs, outputs) => {
    const id = digest([scope, runId, state.cursor, stage.id, state.rounds, kind])
    const local = AbortSignal.any([session, AbortSignal.timeout(timeoutMs)])
    let verdict
    try {
      verdict = await bounded(local, () => decide?.({ id, stage, kind, inputs: structuredClone(inputs), outputs: structuredClone(outputs), answer: state.answer, signal: local }))
    } catch { verdict = undefined }
    delete state.answer
    if (typeof verdict === 'boolean') return verdict
    state.question = { id, stage: stage.id, kind, text: kind === 'when' ? stage.when : stage.until || 'Does the result meet the acceptance criteria?' }
    return null
  }
  const dispatch = async (job, stage, inputs) => {
    const { key, role, item } = job
    const old = state.jobs[key]
    if (old?.status === 'completed') return
    const route = Object.freeze({ provider: role.provider, model: role.model, ...(role.reasoningEffort ? { reasoningEffort: role.reasoningEffort } : {}) })
    if (!route.provider || !route.model) return 'NO_ROUTE'
    // A mapper receives its unit, never the entire collection repeated N times.
    const context = stage.mode === 'forEach' ? Object.fromEntries(Object.entries(inputs).filter(([id]) => id !== stage.inputs[0])) : inputs
    const prompt = JSON.stringify({ objective, instructions: role.prompt, inputs: context, item, previous: state.previous })
    for (let attempt = (old?.attempt ?? 0) + 1; attempt <= maxAttempts; attempt++) {
      if (session.aborted) return 'STOP'
      const timed = AbortSignal.timeout(timeoutMs)
      const local = AbortSignal.any([session, timed])
      try {
        if (await bounded(local, () => authorize({ scope, runId, stage, budget: plan.budget, role, route, key, attempt, signal: local })) !== true) return 'DENIED'
      } catch { return 'AUTHORIZATION_UNAVAILABLE' }
      if (local.aborted) return 'STOP'
      if (state.calls >= maxCalls) return 'CALL_LIMIT'
      state.calls++
      state.jobs[key] = { status: 'running', attempt }
      save('dispatch', { key, stage: stage.id, role: role.id, route, attempt })
      let returned = false
      try {
        const result = await bounded(local, () => execute({ role, route, prompt, key, signal: local }))
        returned = true
        if (local.aborted) throw new Error('Interrupted')
        if (result?.actualRoute && !sameRoute(route, result.actualRoute)) {
          state.jobs[key].status = 'blocked'
          return 'ROUTE_MISMATCH'
        }
        if (await bounded(local, () => validate({ result, role, stage, signal: local })) !== true) {
          state.jobs[key].status = 'failed'
          return 'INVALID_RESULT'
        }
        if (local.aborted) throw new Error('Interrupted')
        state.jobs[key] = { status: 'completed', attempt, output: result.output }
        save('accepted', { key, childId: result.childId, usage: result.usage, actualRoute: result.actualRoute ?? null })
        return
      } catch (error) {
        if (error?.code === 'CONFLICT') throw error
        const safe = !returned && error?.code === 'NOT_DISPATCHED' && !local.aborted
        state.jobs[key] = { status: safe ? 'failed' : 'interrupted', attempt }
        save('attempt-ended', { key, safe })
        if (!safe) return timed.aborted ? 'TIMEOUT' : 'UNKNOWN_EFFECT'
        if (attempt === maxAttempts) return 'RETRIES_EXHAUSTED'
      }
    }
    return 'RETRIES_EXHAUSTED'
  }
  while (state.cursor < stages.length) {
    if (session.aborted) return end('cancelled', 'USER_STOP')
    const stage = stages[state.cursor]
    const inputs = Object.fromEntries(stage.inputs.map(id => [id, state.results[id]]))
    if (stage.inputs.some(id => !Object.hasOwn(state.results, id))) return end('blocked', 'UNRESOLVED_INPUT')
    if (stage.inputs.length && stage.inputs.every(id => state.results[id].length === 0)) {
      if (stage.gate || stage.adversarial || stage.mode === 'untilConverged') return end('blocked', 'EMPTY_CHECK_INPUT')
      state.results[stage.id] = []
      state.cursor++
      save('skipped', { stage: stage.id, reason: 'NO_ACTIVE_INPUT' })
      continue
    }
    if (stage.when) {
      const siblings = stages.filter(s => s.when && !otherwise(s) && group(s) === group(stage))
      for (const s of otherwise(stage) ? siblings : [stage]) {
        if (Object.hasOwn(state.branches, s.id)) continue
        const yes = await ask(s, 'when', inputs, [])
        if (session.aborted) return end('cancelled', 'USER_STOP')
        if (yes === null) return end('waiting', 'BRANCH_DECISION')
        state.branches[s.id] = yes
        save('decision', { stage: s.id, yes })
      }
      const enabled = otherwise(stage) ? siblings.every(s => !state.branches[s.id]) : state.branches[stage.id]
      if (!enabled) {
        if (stage.gate) return end('blocked', 'REQUIRED_GATE')
        state.results[stage.id] = []
        state.cursor++
        save('skipped', { stage: stage.id })
        continue
      }
    }
    let items = [null]
    if (stage.mode === 'forEach') {
      const source = inputs[stage.inputs[0]]
      if (source?.length !== 1) return end('blocked', 'AMBIGUOUS_MAP')
      try {
        const parsed = typeof source[0] === 'string' ? JSON.parse(source[0]) : source[0]
        items = Array.isArray(parsed) ? parsed : parsed.items
      } catch { return end('failed', 'INVALID_MAP') }
      if (!Array.isArray(items) || items.length > maxCalls) return end('failed', 'INVALID_MAP')
    }
    if (stage.gate && !items.length) return end('blocked', 'EMPTY_GATE')
    const jobs = items.flatMap((item, index) => stage.roles.map(id => ({ role: roleById.get(id), item,
      key: digest([scope, runId, fingerprint, stage.id, state.rounds, index, id]) })))
    let cursor = 0
    let failure
    const worker = async () => {
      while (!session.aborted && cursor < jobs.length) {
        const job = jobs[cursor++]
        try {
          const issue = await dispatch(job, stage, inputs)
          if (issue) { failure ??= issue; stop.abort() }
        } catch (error) { stop.abort(); throw error }
      }
    }
    const workers = await Promise.allSettled(Array.from({ length: Math.min(concurrency, jobs.length) }, worker))
    const rejected = workers.find(w => w.status === 'rejected')
    if (rejected) throw rejected.reason
    if (signal?.aborted) return end('cancelled', 'USER_STOP')
    if (failure) return end(['INVALID_RESULT', 'RETRIES_EXHAUSTED'].includes(failure) ? 'failed' : 'blocked', failure)
    const outputs = jobs.map(job => state.jobs[job.key].output)
    state.results[stage.id] = outputs
    if (stage.mode === 'untilConverged') {
      const pass = await ask(stage, 'until', inputs, outputs)
      if (session.aborted) return end('cancelled', 'USER_STOP')
      if (pass === null) return end('waiting', 'CRITIC_DECISION')
      if (!pass) {
        const round = (state.rounds[stage.id] ?? 0) + 1
        if (round >= stage.maxRounds) return end('failed', 'ROUND_LIMIT')
        state.rounds[stage.id] = round
        const start = stages.findIndex(s => s.id === (stage.loopBack || stage.id))
        state.previous = outputs
        for (const s of stages.slice(start, state.cursor + 1)) { delete state.branches[s.id]; delete state.results[s.id] }
        state.cursor = start
        save('repeat', { stage: stage.id, round: round + 1 })
        continue
      }
      delete state.previous
    }
    state.cursor++
    save('stage-completed', { stage: stage.id })
  }
  return end('completed', 'PLAN_COMPLETE')
}
