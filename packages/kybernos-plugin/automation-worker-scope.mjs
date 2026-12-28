// A restriction is scoped to the turn that actually claimed a scheduled prompt,
// not to every message in a home chat. This tracker never grants a capability.
export function createAutomationWorkerScope(getSession) {
  const pending = new Map()
  const active = new Map()
  const sid = agent => agent?.session?.id ?? agent?.id
  const lookup = agent => {
    if (!active.size) return null
    let id = sid(agent)
    const seen = new Set()
    while (typeof id === 'string' && !seen.has(id)) {
      if (active.has(id)) return active.get(id)
      seen.add(id)
      if (seen.size > 64) break
      id = (getSession(id) ?? (id === sid(agent) ? agent.session : null))?.header?.parentSession
    }
    return null
  }
  return {
    // Queueing alone must not change an already running human turn.
    enqueue(sessionId, requestId, taskId, local = false) {
      if (!sessionId || !requestId || !taskId || pending.has(requestId) || pending.size >= 4096) throw new Error('Automation worker scope unavailable')
      pending.set(requestId, { sessionId, taskId, requestId, local })
    },
    cancel(requestId) { pending.delete(requestId) },
    claim({ agent, message, turn }) {
      const id = sid(agent)
      if (!id) return
      const requestId = message?.source?.rpcId
      const match = pending.get(requestId)
      if (match && match.sessionId === id) {
        pending.delete(requestId)
        active.set(id, { ...match, turn })
        return
      }
      const current = active.get(id)
      if (current && !current.child && Number.isFinite(turn) && (!Number.isFinite(current.turn) || turn > current.turn)) active.delete(id)
    },
    status({ agent, status }) {
      const id = sid(agent)
      if (!id) return
      if (status === 'running') {
        if (active.has(id)) return
        const parent = lookup(agent)
        if (parent) active.set(id, { ...parent, child: true })
      } else if (status === 'idle' || status === 'stopped' || status === 'failed') active.delete(id)
    },
    dispose(agent) {
      const id = sid(agent)
      active.delete(id)
      for (const [key, row] of pending) if (row.sessionId === id) pending.delete(key)
    },
    binding(agent) { return lookup(agent) },
    resolve(agent) { return lookup(agent)?.taskId ?? null },
  }
}
