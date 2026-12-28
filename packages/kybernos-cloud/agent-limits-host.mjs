// The host half of the limits of an AI agent (agent-limits.mjs): which agents a session works for, the gate every tool call goes through, what each answer cost, and the seam other bundles ask before
// they start an agent (`Symbol.for('kybernos.agentLimits')`: Kybernos Connect before a message, the calls before a call).
//
// A session works for an agent when: it is the conversation of a connection given to it (kybernos-kyber says so), or a sub-agent whose lead named it after a team or after a role of a team this chat
// turned on, or any session below one of those. The chat itself is Kaby's: a chat that turned a team on is not held by that team's limits, only the team's members are.
//
// Known limit, said on the page: a member the lead started under a name that is no team's and no role's is Kaby's own helper, and nothing here can tell otherwise.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { descendantsOf, stopTurn } from './turn-stop.mjs'
import { INTERNAL_TOOLS, KINDS, agentsOfName, askText, isAgentId, kindOf, refusal } from './agent-limits.mjs'

export const LIMITS_SEAM = Symbol.for('kybernos.agentLimits')
const DEPTH = 8
const HELPERS = new Set(['subagent', 'subagent_fork', 'subagent_spawn'])

/** A small JSON file: null when there is none, a throw when it is there and cannot be read (the limits must not vanish with it). */
export const jsonFile = (path) => ({
  load () {
    let text
    try { text = readFileSync(path(), 'utf8') } catch (e) { if (e.code === 'ENOENT') return null; throw e }
    return JSON.parse(text)
  },
  save (value) {
    const to = path()
    mkdirSync(dirname(to), { recursive: true, mode: 0o700 })
    writeFileSync(to + '.tmp', JSON.stringify(value), { mode: 0o600 })
    renameSync(to + '.tmp', to)
  },
})

/**
 * `io`: `limits` (createAgentLimits), `session(id)` the live session or undefined, `sessions()` the live ones, `nameOf(agent)` the name a lead gave a sub-agent, `agent(id)` the live agent of a session,
 * `teams()` → `[{ id, name, roles }]`, `active(chatId)` the teams a chat turned on, `connected(sessionId)` the agent a connection's conversation is, `safe(name)` a tool that only reads,
 * `shown(exec)` a call in words, `asksItself(exec)` a call the next gate puts to the person anyway, `policy(exec)` the chat's approval policy, `ask({ exec, text, agent, turn })` the common thread
 * (« To approve »), `price(provider, model, usage)` in dollars or null, `stop(sessionId)`.
 */
export function createLimitsHost (io) {
  const { limits } = io
  const reasons = new Set([...KINDS, 'tool', 'manager', 'budget', 'paused', 'unreadable'])
  // Never store arguments, session IDs, user text or connector names.
  const stops = () => {
    try {
      const rows = io.log?.load()?.rows ?? []
      return rows.slice(0, 100).filter(x => isAgentId(x?.id) && Number.isFinite(x.at) && reasons.has(x.why))
        .map(({ id, at, why, tool }) => ({ id, at, why, tool: INTERNAL_TOOLS.includes(tool) ? tool : '' }))
    } catch { return [] }
  }
  const record = ({ id, why }, name) => {
    const tool = INTERNAL_TOOLS.includes(name) ? name : ''
    try { io.log?.save({ version: 1, rows: [{ id, at: Date.now(), why, tool }, ...stops().slice(0, 99)] }) } catch { /* a failed write cannot turn a denial into permission */ }
  }
  const deny = (v, name) => {
    record(v, name)
    return { kind: 'deny', reason: refusal(nameOf(v.id), v.why) }
  }
  /** « Until this work ends »: session + agent + rule, forgotten when that session's turn ends. */
  const granted = new Map()
  /** A budget question the engine's own card asks: its yes is known when the call has run. */
  const waiting = new Map()

  const nameOf = (id) => { try { return io.teams().find((t) => t.id === id)?.name ?? id } catch (e) { return id } }

  /** Every agent this session works for, the closest first. */
  const agentsOf = (sessionId) => {
    const found = new Set()
    try {
      const chain = []
      for (let id = sessionId; chain.length < DEPTH && typeof id === 'string' && id !== ''; id = io.session(id)?.header?.parentSession) chain.push(id)
      const root = chain.at(-1)
      let known = null
      for (const id of chain) {
        const own = io.connected(id)
        if (isAgentId(own)) found.add(own)
        if (id === root) continue
        known ??= { teams: io.teams(), active: io.active(root) }
        for (const x of agentsOfName(io.nameOf(io.agent(id)), known)) found.add(x)
      }
    } catch (e) { /* what was found so far */ }
    return [...found]
  }

  /** The agents a call is about to start: the sub-agent it names, the team it sends to a cloud computer. */
  const startedBy = (exec) => {
    const a = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
    if (typeof a.team === 'string' && isAgentId(a.team.trim().toLowerCase()) && /^(?:cloud_)?computer_task$/.test(exec.name)) return [a.team.trim().toLowerCase()]
    if (!HELPERS.has(exec.name)) return []
    let root = exec.agent.id
    for (let i = 0; i < DEPTH; i += 1) { const up = io.session(root)?.header?.parentSession; if (typeof up !== 'string' || up === '') break; root = up }
    const known = { teams: io.teams(), active: io.active(root) }
    return [...new Set([a.name, a.description, a.label].flatMap((n) => agentsOfName(typeof n === 'string' ? n.split('/').pop() : '', known)))]
  }

  const gate = async (exec, next) => {
    if (exec === null || typeof exec !== 'object' || exec.agent === undefined || exec.agent === null || typeof exec.agent.id !== 'string') return next()
    const name = String(exec.name || '')
    let ids = []
    let started = []
    try { ids = agentsOf(exec.agent.id); started = startedBy({ ...exec, name, agent: exec.agent, arguments: exec.arguments }) } catch (e) { /* no agent found: as before */ }
    if (ids.length === 0 && started.length === 0) return next()
    // A paused or spent agent is not started, whoever asks for it; the rules are about what an agent does, so they look at the one that calls.
    const start = limits.check(started)
    const action = kindOf(name, exec.arguments, { safe: io.safe })
    const caller = limits.check(ids, action, { tool: name })
    const v = start.go === 'no' || (start.go === 'ask' && caller.go !== 'no') ? start : caller
    if (v.go === 'yes') return next()
    const who = nameOf(v.id)
    if (v.go === 'no') return deny(v, name)
    if (v.why !== 'budget' && (granted.has(exec.agent.id + '|' + v.id + '|' + v.why) || io.asksItself(exec) === true)) return next()
    const text = askText(who, v.why, v.why === 'budget' ? '' : io.shown(exec))
    if (io.policy(exec) !== 'never') {
      // The chat has the engine's own cards. A later gate that refuses or asks about this very call knows more about it: its words win, and the person reads one card.
      const later = await next()
      if (later !== null && typeof later === 'object' && (later.kind === 'deny' || (later.kind === 'ask' && v.why !== 'budget'))) return later
      if (v.why === 'budget' && typeof exec.callId === 'string') { waiting.set(exec.callId, v.id); if (waiting.size > 200) waiting.delete(waiting.keys().next().value) }
      return { kind: 'ask', reason: text.en, displayReason: text }
    }
    const outcome = await io.ask({ exec, text, agent: who, turn: v.why !== 'budget' })
    if (outcome !== 'allowed' && outcome !== 'allowed_turn') return deny(v, name)
    if (v.why === 'budget') limits.extend(v.id)
    if (outcome === 'allowed_turn') { granted.set(exec.agent.id + '|' + v.id + '|' + v.why, exec.agent.id); if (granted.size > 500) granted.delete(granted.keys().next().value) }
    // The person may have been away for a while: a pause, or a rule changed meanwhile, holds.
    const again = limits.check([...started, ...ids], action, { tool: name })
    return again.go === 'no' ? deny(again, name) : next()
  }

  const result = (exec) => {
    const id = exec !== null && typeof exec === 'object' ? waiting.get(exec.callId) : undefined
    if (id === undefined) return
    waiting.delete(exec.callId)
    limits.extend(id)
  }

  const event = (session, e) => {
    if (session === null || session === undefined || e === null || typeof e !== 'object') return
    if (e.type === 'turn/end') { for (const [k, s] of granted) if (s === session.id) granted.delete(k); return }
    const u = e.type === 'assistant/message' ? e.data?.usage : null
    if (u === null || typeof u !== 'object') return
    const ids = agentsOf(session.id)
    if (ids.length === 0) return
    spent(ids, e.data.message?.source ?? {}, u)
  }

  /** What one answer of these agents cost. */
  const spent = (ids, from, u) => {
    const n = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
    const usage = { input: n(u.inputTokens), output: n(u.outputTokens), cacheRead: n(u.cacheReadTokens), cacheWrite: n(u.cacheWriteTokens) }
    let usd = null
    try { usd = io.price(from.provider, from.model, usage) } catch (err) { usd = null }
    limits.note(ids, { usd: typeof usd === 'number' && Number.isFinite(usd) ? usd : null, tokens: usage.input + usage.output + usage.cacheRead + usage.cacheWrite })
  }

  /** What a pause does at once: the work under way of these agents is stopped. Only sessions that work for them, never the chat above. */
  const stopWork = async (ids) => {
    const mine = io.sessions().filter((id) => agentsOf(id).some((x) => ids.includes(x)))
    await Promise.all(mine.map((id) => Promise.resolve(io.stop(id)).catch(() => null)))
    return mine.length
  }

  const set = async (body) => {
    const given = body !== null && typeof body === 'object' ? body : {}
    const r = limits.set(given.all === 'pause' ? { all: 'pause', ids: io.teams().map((t) => t.id) } : given)
    if (r.ok === true && (given.all === 'pause' || given.paused === true || given.manager === null)) await stopWork(Object.keys(r.agents).filter((id) => (r.agents[id].paused !== undefined || r.agents[id].manager === null) && (given.all === 'pause' || id === given.id)))
    return r.ok ? { ...r, internalTools: INTERNAL_TOOLS, stops: stops() } : r
  }

  /** For another bundle, before it starts an agent: `{ ok: true }` or `{ ok: false, why: 'paused' | 'manager' | 'budget' | 'unreadable' }`. A budget that asks lets it start: the question comes with its first action. `born(id)`: an agent made from a sentence starts paused. `gone(id)`: one the person deleted leaves only a pause behind. `spent(id, { provider, model }, usage)`: an answer it gave outside a session (a trial). */
  const admission = (id, trial) => {
    const v = isAgentId(id) ? limits.check([id], null, { trial }) : { go: 'yes' }
    if (v.go !== 'no') return { ok: true }
    record(v)
    return { ok: false, why: v.why }
  }
  const seam = Object.freeze({ version: 1, start: id => admission(id, false), trial: id => admission(id, true), born: (id) => limits.born(id), gone: (id) => limits.gone(id), spent: (id, from, usage) => { if (isAgentId(id) && from && usage) spent([id], from, usage) } })

  const machineStop = id => { if (isAgentId(id)) record({ id, why: 'machine' }) }
  return { gate, result, event, set, view: () => ({ ...limits.view(), internalTools: INTERNAL_TOOLS, stops: stops() }), agentsOf, machineStop, seam }
}

/** Stops what a session is doing. The controller refuses to cancel a member of a team or a helper (it only knows chats): those are cancelled on the engine's own agent, which ends the call under way too. */
export async function stopWorker ({ sc, sessions, sessionId, agent }) {
  const r = await stopTurn({ sc, sessions, sessionId })
  for (const id of [sessionId, ...descendantsOf(sessions, sessionId)]) {
    const of = sessions?.get?.(id)?.header?.parentSession
    if (typeof of !== 'string' || of === '') continue
    try { await agent(id)?.cancel?.({ kind: 'user' }) } catch (e) { /* already over */ }
  }
  return r
}
