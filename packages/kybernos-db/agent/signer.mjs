// Who an agent's call is signed as (core/sign.mjs), read from the engine's own session and never from what the agent says.
//
// An agent has no say in its name: the main agent of a chat is `main` (or its preset), and a sub-agent carries the name written in its PARENT's `subagent/catalog` entry, else its own
// label (the two places kybernos-cloud reads it from). Two sub-agents given one name are still told apart by `session`. The person is the one signed in on this computer.
// Everything here is best effort: a part that cannot be read is left out, and a write is never refused for it.

import { randomBytes } from 'node:crypto'

const quiet = (fn) => { try { return fn() } catch (e) { return undefined } }
const text = (v) => (typeof v === 'string' && v !== '' ? v : undefined)
const seam = (name) => quiet(() => globalThis[Symbol.for(name)])
const DEPTH_MAX = 8

/** The person signed in to the Kybernos account on this computer: `{ id?, name? }`, or undefined when nobody is. */
export function accountPerson () {
  const s = seam('kybernos.person')
  const id = text(quiet(() => s.id()))
  const name = text(quiet(() => s.read().name))
  return id === undefined && name === undefined ? undefined : { ...(id === undefined ? {} : { id }), ...(name === undefined ? {} : { name }) }
}

const eventsOf = (session) => { const list = quiet(() => session.ownEvents()); return Array.isArray(list) ? list : [] }

/** The name a sub-agent was given, or undefined. */
function givenName (agents, agent, parentId) {
  const own = text(agent.id) ?? text(quiet(() => agent.session.id))
  const parent = quiet(() => agents.get(parentId))
  const entry = eventsOf(quiet(() => parent.session)).findLast((e) => quiet(() => e.type === 'subagent/catalog' && e.data.childId === own && typeof e.data.name === 'string') === true)
  if (entry !== undefined) return text(entry.data.name.split('/').pop())
  return text(quiet(() => eventsOf(agent.session).find((e) => e.type === 'subagent/descriptor').data.label))
}

/** `get(name)` is the engine's service lookup (`ctx.get`), `person()` who is signed in. Gives `(exec, reason) → signature`. */
export function makeSigner ({ get = () => undefined, person = accountPerson, batch = () => randomBytes(9).toString('base64url') } = {}) {
  const service = (name) => quiet(() => get(name))
  return (exec, reason) => {
    const sign = { batch: batch(), reason, person: quiet(person) }
    const agent = quiet(() => exec.agent)
    const session = text(quiet(() => agent.session.id)) ?? text(quiet(() => agent.id))
    if (session === undefined) return sign
    const header = quiet(() => agent.session.header) ?? {}
    const parentId = text(header.parentSession)
    // the conversation this agent works in: the top of its chain of parents
    const sessions = service('sessions')
    let chat = session
    for (let up = parentId, i = 0; up !== undefined && i < DEPTH_MAX; i += 1) { chat = up; up = text(quiet(() => sessions.get(chat).header.parentSession)) }
    const runs = seam('kybernos.automationRuns')
    const automation = quiet(() => runs.local(agent)) === true || Boolean(quiet(() => runs.of(agent)))
    const outside = quiet(() => seam('kybernos.askSessions').isDoor(session)) === true
    const preset = text(header.agentPreset)
    return {
      ...sign,
      via: outside ? 'assistant' : automation ? 'automation' : 'chat',
      agent: parentId === undefined ? { id: preset ?? 'main' } : { id: preset ?? 'subagent', name: givenName(service('agents'), agent, parentId) },
      session,
      chat,
      task: text(quiet(() => runs.of(agent).taskId)),
    }
  }
}
