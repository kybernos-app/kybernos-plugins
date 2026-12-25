// kybernos-team-chat, host half. Three things, none of which can stop DSH or a tool call: a text at the end of the system prompt of a chat in Team
// mode, a gate that sends a message written as a report back to its author, and one read route behind DSH's signed session.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { breakRoom } from './break.mjs'
import { briefFault, MANNERS, messageFault, rhythmFault } from './manners.mjs'
import { teamChat, tree } from './messages.mjs'
import { reactTool } from './react.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'

export const name = 'kybernos-team-chat'
export const ROUTE = '/kybernos-team-chat/messages'
const TEAMS_REREAD_MS = 5000

/** Ids of the installed Agent Teams, read at most every few seconds. */
export function installedTeams (home = dshHome, now = Date.now) {
  let at = -Infinity
  let ids = []
  return () => {
    if (now() - at < TEAMS_REREAD_MS) return ids
    at = now()
    try { const root = join(home(), 'kybers'); ids = readdirSync(root).filter((d) => d !== 'default' && ['kyber.yml', 'kyber.yaml'].some((f) => existsSync(join(root, d, f)))) } catch { ids = [] }
    return ids
  }
}

/** `(exec) => reason | null`. Twice in a row at most for one recipient, then the call passes: manners never block the work. A burst or a missing name always waits: a few seconds or one word are enough. */
export function gate ({ room, teams = () => [], now = Date.now }) {
  const state = new WeakMap() // agent → { refused: { key: times }, sent: { recipient: [times] } }
  return (exec) => {
    if (exec.name === 'wait_agent') return room.nudge(exec.agent)
    if (exec.name !== 'send_message' && exec.name !== 'subagent') return null
    if (!state.has(exec.agent)) state.set(exec.agent, { refused: {}, sent: {} })
    const { refused, sent } = state.get(exec.agent)
    const a = exec.arguments || {}
    const to = exec.name === 'send_message' ? a.agent : undefined
    const written = exec.name === 'send_message' ? messageFault(a.message) : null
    const fault = exec.name === 'subagent' ? briefFault(a.prompt, a.name, teams()) : written ? { reason: written } : to ? rhythmFault(sent, to, now()) : null
    const key = exec.name + ':' + (to || a.name || a.description || '')
    if (fault && (fault.firm || (refused[key] || 0) < 2)) { if (!fault.firm) refused[key] = (refused[key] || 0) + 1; return fault.reason }
    refused[key] = 0
    if (to) sent[to] = [...(sent[to] || []).slice(-20), now()]
    return null
  }
}

function talk (ctx) {
  ctx.inject(['agents', 'agentTeams', 'subagents', 'systemPrompt'], (c) => {
    const on = (agent) => { try { return Boolean(agent && c.agentTeams.isEnabled(agent)) } catch { return false } }
    const room = breakRoom({ rootOf: (a) => c.subagents.rootOf(a), nameOf: (a) => c.subagents.namesOf(a).self })
    const judge = gate({ room, teams: installedTeams() })
    // The two tools go on the agents of a chat in Team mode only, as the engine does for its task board: any other chat pays nothing for them.
    // The engine's own `wait_agent` goes with them: the core's tool profiles hide it from an « office » or a « code » chat, whose lead could then only end its turn.
    const given = new WeakMap() // agent → [undo]
    const sync = (agent) => {
      try {
        const had = given.get(agent)
        if (on(agent) === Boolean(had)) return
        if (had) { given.delete(agent); for (const undo of had) undo?.() } else {
          const own = agent.ctx.get('tools')
          const wait = own.registered?.('wait_agent', agent)
          given.set(agent, [reactTool(), room.tool(), ...(wait ? [wait] : [])].map((t) => own.register(t)))
        }
      } catch (e) { console.warn('[kybernos-team-chat] an agent goes without its two chat tools: ' + e.message) }
    }
    const syncAll = () => { for (const agent of c.agents.list()) sync(agent) }
    syncAll()
    c.on('agent/created', ({ agent }) => sync(agent))
    c.on('subagent/start', ({ id }) => { const child = c.agents.get(id); if (child) sync(child) })
    c.on('session/event', (_session, event) => { if (event.type === 'team/mode') syncAll() }, { global: true })
    c.on('tools/pre-execute', async (exec, next) => {
      let reason = null
      try { if (on(exec.agent)) reason = judge(exec) } catch { /* never break a call */ }
      return reason ? { kind: 'deny', reason } : next()
    })
    // Read at every step, like the engine's own team policy: a chat without Team mode gets no text at all.
    c.systemPrompt.section({ name: 'kybernos:team-manners', order: 10300, interpolate: false, text: ({ agent }) => (on(agent) ? MANNERS : '') })
  })
}

/** DSH before 0.2.3 serves plugin routes before its own auth: a rebound Host is refused here too. A cloud computer is reached under its own name, declared to the engine with --trusted-host. */
const trusted = (host) => { try { const f = globalThis[Symbol.for('kybernos.trustedAuthority')]; return typeof f === 'function' && f(host) === true } catch { return false } }
export function hostOK (req) {
  const host = String(req?.headers?.host || '')
  return ['127.0.0.1', 'localhost', '[::1]'].includes(host.replace(/:\d+$/, '')) || trusted(host)
}

export async function answer (req, res, root = join(dshHome(), 'sessions')) {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  if (!hostOK(req)) return send(403, { ok: false, error: 'origin refused' })
  const refusal = writeGuard(req) // these are the person's conversations: a read needs the sign-in too
  if (refusal) return send(refusal.status, { ok: false, error: refusal.error })
  if (req.method !== 'GET') return send(405, { ok: false, error: 'GET only' })
  try { send(200, { ok: true, ...teamChat(tree(root, new URL(req.url, 'http://x').searchParams.get('chat') || '')) }) } catch { send(500, { ok: false, error: 'unreadable' }) }
}

export function apply (ctx, config) {
  try { if (config?.manners !== false) talk(ctx) } catch (e) { console.warn('[kybernos-team-chat] the agents keep their usual tone: ' + e.message) }
  try {
    ctx.inject(['webServer'], (c) => { const web = c.get('webServer'); c.effect(() => web.register({ kind: 'exact', path: ROUTE, handler: (req, res) => answer(req, res) }), 'kybernos-team-chat: route') })
  } catch (e) { console.warn('[kybernos-team-chat] no route: ' + e.message) }
}
