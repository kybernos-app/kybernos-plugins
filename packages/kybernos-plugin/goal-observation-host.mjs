// No agent run, model or device access on the timer. The only write surface is the
// signed workspace route. A native chat goal can constrain, never grant, access.
import { createGoalObserver } from './goal-observer.mjs'
import { createGoalAnalysis } from './goal-analysis.mjs'
import { createMediaPreview } from './goal-media-preview.mjs'
import { goalFromEvents } from './project-goals.mjs'

const fail = error => ({ ok: false, error })
const feedKinds = new Set(['web-stream', 'audio-stream', 'mqtt', 'webhook'])
const MAX_SESSION_BYTES = 32 * 1024 * 1024

// RC1 reports { sizeBytes, revision } (an opaque string, or a safe integer in
// some adapters); older engines report { size }. A malformed or unsafe stat
// never authorizes a read. A revision is optional only for the legacy shape.
function sessionStat (st) {
  if (st === null || typeof st !== 'object' || Array.isArray(st)) return null
  const hasSizeBytes = Object.hasOwn(st, 'sizeBytes') && st.sizeBytes !== undefined
  const hasSize = Object.hasOwn(st, 'size') && st.size !== undefined
  if (!hasSizeBytes && !hasSize) return null
  const size = hasSizeBytes ? st.sizeBytes : st.size
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_SESSION_BYTES) return null
  if (hasSizeBytes && hasSize && st.size !== size) return null
  const rawRevision = st.revision
  let revision = null
  if (rawRevision !== undefined) {
    if (typeof rawRevision === 'string' && rawRevision.length > 0 && rawRevision.length <= 256) revision = 's:' + rawRevision
    else if (Number.isSafeInteger(rawRevision) && rawRevision >= 0) revision = 'n:' + rawRevision
    else return null
  } else if (hasSizeBytes) {
    // RC1 always pairs sizeBytes with a revision. Without one a same-size
    // rewrite cannot be told apart, so that shape is refused.
    return null
  }
  return { size, revision }
}

export function nativeGoalResolver ({ sources, agentsSvc, goalsSvc, persistence }) {
  return async (workspaceId, sid) => {
    if (typeof sid !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,120}$/.test(sid) || !workspaceId || sources.scope(sid) !== workspaceId) return null
    try {
      // Never use currentInitiator: it can be a different workspace's chat.
      const lead = agentsSvc?.get?.(sid)
      if (lead && goalsSvc?.get) {
        if ((lead.session?.id ?? lead.id) !== sid) return null
        return goalsSvc.get(lead) ?? null
      }
      const before = sessionStat(await persistence?.stat?.(sid))
      if (before === null || sources.scope(sid) !== workspaceId) return null
      const handle = await persistence.open(sid, 'read')
      let snapshot
      try {
        if (handle.header?.delegationDepth > 0 || handle.header?.origin === 'subagent') return null
        const { events } = await handle.read()
        // Unlike display-only replay, a malformed final change must never revive an older goal.
        const last = events.findLast((e, i) => i >= (handle.inheritedEventCount || 0) && e?.type === 'goal/change')
        snapshot = goalFromEvents([last])
      } finally { await handle.close() }
      // Membership and snapshot must still be current after the awaits; a
      // same-size rewrite is caught by the opaque revision when one is used.
      if (sources.scope(sid) !== workspaceId) return null
      const after = sessionStat(await persistence.stat(sid))
      if (sources.scope(sid) !== workspaceId) return null
      if (after === null || after.size !== before.size || after.revision !== before.revision) return null
      return snapshot
    } catch { return null }
  }
}

export function createObservationHost (options) {
  const { sources, home, ctx, now } = options
  const observer = createGoalObserver({ home, sources, now, resolveGoal: nativeGoalResolver(options) })
  const lifetime = new AbortController()
  let analyzing = false
  function start () {
    const timer = setInterval(() => { observer.tick().catch(() => { /* Keep the last snapshot on storage failures. */ }) }, 10000)
    timer.unref?.()
    return () => { clearInterval(timer); lifetime.abort(); observer.dispose() }
  }
  function present (data) {
    if (lifetime.signal.aborted) return fail('unavailable')
    if (!data.ok) return data
    if (!data.sources) return fail('unknown-workspace')
    return { ...data, sources: data.sources.filter(row => feedKinds.has(row.kind)) }
  }
  const get = workspaceId => present(observer.get(workspaceId))
  async function update (body, signal) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.workspaceId !== 'string') return fail('invalid-request')
    const { workspaceId, id } = body
    if (lifetime.signal.aborted || signal?.aborted) return fail('unavailable')
    if (body.action === 'review-follow' || body.action === 'check-follow') {
      const result = await observer.update(body)
      return lifetime.signal.aborted || signal?.aborted ? fail('unavailable') : result
    }
    if (body.action !== 'analyze') return present(await observer.update(body))
    if (body.confirmed !== true || typeof id !== 'string') return fail('confirmation-required')
    if (analyzing) return fail('busy')
    const current = get(workspaceId)
    if (!current.ok || current.rev !== body.rev) return fail('changed')
    const goal = current.goals.find(g => g.id === id)
    if (!goal?.history?.length) return fail('no-history')
    analyzing = true
    try {
      const cancel = AbortSignal.any([lifetime.signal, AbortSignal.timeout(60000), ...(signal ? [signal] : [])])
      const analyze = options.analyze ?? createGoalAnalysis({ ctx, home })
      const result = await analyze({ goal, lang: body.lang === 'fr' ? 'fr' : 'en', signal: cancel })
      if (cancel.aborted || !sources.get(workspaceId).ok) return fail('changed')
      const fresh = observer.analysisInput(workspaceId, id)
      if (!fresh || ['name', 'rule', 'threshold', 'path', 'notes', 'history'].some(k => JSON.stringify(fresh[k]) !== JSON.stringify(goal[k]))) return fail('changed')
      return result
    } catch { return fail('analysis-unavailable') } finally { analyzing = false }
  }
  return { start, get, update, tick: observer.tick, ...createMediaPreview(observer, lifetime.signal, options.mediaEngines) }
}
