// Who answers on a connection of this computer: Kaby, or one of the person's agents or teams (Agent Team, another bundle, read through the host seam `kybernos.agentTeams`).
//
// The engine runs one kind of chat agent; an AI Agent Team is a lead (that chat agent, told who it leads) and the roles it starts. So a connection given to a team is a conversation
// of its own whose agent is told: the team's mission, its roles with their instructions, its stages; and it runs on the lead's own model when the team names one. Everything else
// (« ask first » before every message, the door's rules, the owner alone is answered) is the same as Kaby's.
//
// Replacement and coordination: the role that leads is the team's chosen coordinator, else its `kind: lead` role, else its only role; a multi-role team with none is still led
// by the chat agent. The lead's `fallback` (and its thinking level) is given to the runtime as `fallbackRoute`; the coordinator is never one of the roles it may start,
// so routing cannot loop back to itself. Limits and the engine's route permission stay checked before every attempt (local-turns.mjs).
//
// A team that was deleted, or a DSH without Agent Team, never leaves the person without an answer: Kaby answers, and the page says so (`gone`).
import { coordinatorRoleOf, fallbackRouteOf, roleRoute, rolesOfTeam, withLevel } from './agent-routing.mjs'
export const DEFAULT_AGENT = 'kaby'
export const KABY = 'Kaby'
const TEAMS = Symbol.for('kybernos.agentTeams')
/** What a team may add to its conversation; past it the longest instructions are cut, and the file is named for the rest. */
const TEXT_MAX = 24000

const seam = () => { try { const t = globalThis[TEAMS]; return t !== null && typeof t === 'object' && typeof t.list === 'function' ? t : null } catch (e) { return null } }

/** The agents a connection can be given to, besides Kaby: `[{ id, name, members }]`. */
export const agentChoices = () => {
  try { return (seam()?.list() ?? []).filter((a) => a !== null && typeof a === 'object' && typeof a.id === 'string' && a.id !== DEFAULT_AGENT).slice(0, 200).map((a) => ({ id: a.id, name: typeof a.name === 'string' && a.name !== '' ? a.name.slice(0, 80) : a.id, members: Number.isInteger(a.members) ? a.members : 0, ...(typeof a.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(a.color) ? { color: a.color } : {}) })) } catch (e) { return [] }
}

const routeOf = (r) => roleRoute(r)
/** The role's route with the thinking level of that model, when the person set one. */
const leadRoute = (r) => withLevel(routeOf(r), r?.reasoningEffort)

/** What the agent of a team's conversation is told. A team of one role IS that role; a larger one is led. */
export function agentText (team) {
  const roles = rolesOfTeam(team)
  const lead = coordinatorRoleOf(team)
  const members = roles.filter((r) => lead === null || r.id !== lead.id)
  // The instructions share what is left, so that one very long role never pushes the others out.
  const budget = Math.max(400, Math.floor((TEXT_MAX - 3000) / Math.max(1, roles.length)))
  const cut = (s) => { const t = String(s ?? '').trim(); return t.length <= budget ? t : t.slice(0, budget) + '\n[… the rest is in ' + team.file + ']' }
  const out = ['[KYBERNOS CONNECT] In this conversation you answer as « ' + team.name + ' », ' + (members.length > 0 ? 'one of the person\'s AI Agent Teams, and you lead it' : 'one of the person\'s AI agents') + '. Do not present yourself as ' + KABY + '. The rules about asking the person first do not change.']
  if (team.mission !== '') out.push('Mission: ' + String(team.mission).slice(0, 2000))
  if (lead !== null && cut(lead.prompt) !== '') out.push('Your instructions:\n' + cut(lead.prompt))
  if (team.skills.length > 0) out.push('Skills of this ' + (members.length > 0 ? 'team' : 'agent') + ', to load when they help: ' + team.skills.join(', ') + '.')
  if (members.length > 0) {
    out.push('Answer a simple message yourself, in a few lines. For real work, use the team: start one sub-agent per role that is needed with the subagent tool, its `description` set to the role id exactly, the role\'s instructions and its part of the work in `prompt`, and its model when one is given (if the tool refuses the model, start the role without it). Then answer the person yourself with the result.')
    if (lead !== null) out.push('You are the coordinator of this team. ' + (String(team.coordinator ?? '').trim() !== '' ? 'The person chose ' + lead.id + ' as its coordinator. ' : '') + 'Route each part of the work to the right role; never start yourself as a member, and never route work back to yourself.')
    out.push('The roles:\n' + members.map((r) => '- ' + r.id + (r.kind !== null && r.kind !== '' ? ' (' + r.kind + ')' : '') + (routeOf(r) !== null ? ', provider ' + r.provider + ', model ' + r.model : '') + (cut(r.prompt) !== '' ? '\n' + cut(r.prompt) : '')).join('\n'))
    if (team.stages.length > 0) out.push('The order of the work: ' + team.stages.map((s) => s.id + ' (' + s.roles.join(', ') + (s.gate ? '; the person says yes before it goes on' : '') + ')').join(', then ') + '.')
  }
  return out.join('\n\n')
}

/** The agent of a connection, at this instant: `{ id, name, gone, route, fallbackRoute, coordinator, text }`. `gone`: it was given to a team that is not there any more, so Kaby answers (`id` is then Kaby's). */
export function agentOf (id) {
  const kaby = { id: DEFAULT_AGENT, name: KABY, gone: false, route: null, fallbackRoute: null, coordinator: '', text: '' }
  if (typeof id !== 'string' || id === DEFAULT_AGENT) return kaby
  try {
    const team = seam()?.resolve(id) ?? null
    if (team === null || !Array.isArray(team.roles)) return { ...kaby, gone: true }
    const t = { ...team, skills: Array.isArray(team.skills) ? team.skills : [], stages: Array.isArray(team.stages) ? team.stages : [] }
    const lead = coordinatorRoleOf(t)
    return { id, name: t.name, gone: false, route: leadRoute(lead), fallbackRoute: fallbackRouteOf(lead), coordinator: lead?.id ?? '', text: agentText(t) }
  } catch (e) { return { ...kaby, gone: true } }
}

export const AGENT_CHUNK = 'kybernos:connect-agent'
export const AGENT_CHUNK_ORDER = 160 // after the core plugin's blocks (teams 140, workspace 150 and 151): the most specific
/** Tells the agent of a connection's conversation who it is. `agentIdOfSession(sessionId)` is null for every other conversation of this DSH, which then gets nothing. */
export function mountAgentText (ctx, agentIdOfSession, log = () => {}) {
  if (typeof ctx.inject !== 'function') return
  ctx.inject(['systemPrompt'], (scope) => {
    try {
      scope.systemPrompt.context({
        name: AGENT_CHUNK,
        order: AGENT_CHUNK_ORDER,
        interpolate: false,
        text: (context) => { try { const id = agentIdOfSession(context.agent.session.id); return id === null ? '' : agentOf(id).text } catch (e) { return '' } },
      })
    } catch (e) { log('the agent of a connection cannot be told who it is: ' + String(e?.message ?? e)) }
  })
}
