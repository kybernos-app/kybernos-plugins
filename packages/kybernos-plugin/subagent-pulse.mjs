// Live state of the subagents a chat's Subagents panel shows (the 60 s pulse, and the relaunch it offers).
//
// `subagentTiming.active` is durable: a turn opened before an app restart stays open in the projection when the
// process died before writing its `turn/end`. The only truth about a worker running NOW is the host's live Agent
// registry (`agents.get(id).status`), with `sessions.get(id)` as a marker of a resident session without an agent.
// The helpers take the two services as arguments so the route and the tests read the same rule.

/** One id's live state: 'running', 'idle' (alive but not working) or 'absent' (no live agent or session here). */
export const subagentLiveState = (agent, session) => {
  if (agent !== undefined && agent !== null) return agent.status === 'running' ? 'running' : 'idle'
  if (session !== undefined && session !== null) return 'idle'
  return 'absent'
}

/** The bounded id list of the pulse query (`a,b,c`), each id kept whole and once; empty when malformed or too long. */
export const subagentPulseIds = (raw, max = 80) => {
  const ids = Array.from(new Set(String(raw === null || raw === undefined ? '' : raw).split(',').map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= 200)))
  return ids.length === 0 || ids.length > max ? [] : ids
}

/** The `states` map of one pulse answer, read from the host registries; a missing or throwing lookup reads 'absent'. */
export const subagentPulseStates = (agentsSvc, sessionsSvc, ids) => {
  const getAgent = (id) => { try { return agentsSvc && typeof agentsSvc.get === 'function' ? agentsSvc.get(id) : undefined } catch (e) { return undefined } }
  const getSession = (id) => { try { return sessionsSvc && typeof sessionsSvc.get === 'function' ? sessionsSvc.get(id) : undefined } catch (e) { return undefined } }
  const states = {}
  for (const id of ids) states[id] = subagentLiveState(getAgent(id), getSession(id))
  return states
}
