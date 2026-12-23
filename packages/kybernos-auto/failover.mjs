// Main-session failover (opt-in): when the model of the person's own chat cannot answer, the chat moves to the next
// healthy model of the Auto whitelist, instead of staying on a model that fails.
//
// Until now Auto only protected DELEGATIONS (probe, breaker, fallback chain). The chat itself stopped on the first
// refused key or dead provider. This module hooks two events and nothing else, no engine patch:
//
//   `agent/request-error` or a normalized `agent/request-finish` error: one failed attempt;
//   `agent/assistant-stream` the answer that closes a trial.
//
// What it does, in order:
//   · the model the person chose stays the PRIMARY: it is served again as soon as its pause ends (one trial decides),
//     so a failover is never sticky;
//   · a failure that retrying cannot fix (a refused key, a model that is gone, no adapter for the route) moves to
//     the next model at once; a transient one (rate limit, server error, timeout, transport) first goes through the
//     engine's own retries (`llm-retry`), and moves on only when those gave up;
//   · the candidates are the Auto whitelist in its order, minus the models whose breaker is open (`resilience.mjs`:
//     the SAME health file as the delegations, so each side learns from the other);
//   · a model that failed is not selected again until an answer comes, so the chain is finite;
//
// Never: when the person cancelled, when the failure is not about the model (context window, invalid request), or
// when nothing healthy is left (the engine then reports its own error, unchanged).
//
// DSH 0.2.3-alpha.4 fixes the model of a step BEFORE `agent/request` runs (the engine throws if the request waterfall
// proposes another provider or model). So the failover no longer swaps the call of the failed step: it selects the next
// healthy model with `agent.model.select()`, which serves the chat from its next attempt, and leaves the failure as the
// engine reports it. `agent/request` is not hooked any more.
//
// Pure: every effect (settings, health, notes, the clock) is injected, so the tests drive it with fake payloads.
import { etatDisjoncteur, triCandidats } from './resilience.mjs'
import { classerCode, decouperCle } from './sonde.mjs'

/** Retrying cannot fix these: the next model is served at once. */
export const IMMEDIATE_CODES = ['AUTH', 'KEY_REFUSED', 'UNKNOWN_MODEL', 'INVALID_MODEL', 'MODEL_GONE', 'NO_ADAPTER']
/** These may pass: the engine's own retries go first, the next model is served when they gave up. */
export const TRANSIENT_CODES = ['RATE_LIMIT', 'QUOTA', 'PROVIDER_QUOTA', 'OVERLOADED', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'NETWORK']
/** The most agents followed at once; the oldest is forgotten past it. */
const AGENTS_MAX = 200

/** What a failure means for the breaker. A refused key, a gone model and a rate limit keep their real classification
 *  (long pause, or the limit pause); anything else is "this model could not serve the chat just now": `bascule`. */
export function issueOf (code, message) {
  const base = classerCode(code, message)
  if (base.etat === 'limite' || base.etat === 'hors-jeu') return base
  if (code === 'AUTH' || code === 'KEY_REFUSED' || code === 'UNKNOWN_MODEL' || code === 'INVALID_MODEL' || code === 'MODEL_GONE') return base
  return { etat: 'bascule', code, message }
}

/** The route of a selection, as the Auto whitelist spells it: `provider/model`. */
export const routeKey = (call) => String(call.provider) + '/' + String(call.model)

const selectionOf = (agent) => {
  try { const c = agent.model.current(); return c !== null && c !== undefined && typeof c.provider === 'string' ? c : null } catch (e) { return null }
}

/**
 * @param {object} io
 * @param {() => { enabled: boolean }} io.settings     read at each event: the switch takes effect at once
 * @param {() => object} io.health                      the raw health map (`auto-health.json`)
 * @param {(model: string, issue: object) => void} io.note   records an outcome (a failure counts as a failed call)
 * @param {() => string[]} io.fallbacks                 the whitelist models able to serve a chat, in order
 * @param {(agentId: string) => boolean} [io.skip]      a chat another module already looks after (Auto Mode routing)
 * @param {() => number} [io.now]
 * @param {(line: string) => void} [io.log]
 */
export function createFailover ({ settings, health, note, fallbacks, skip = () => false, now = () => Date.now(), log = () => {} }) {
  const agents = new Map()
  let last = null

  const agentOf = (payload) => (payload !== null && typeof payload === 'object' && payload.agent !== null && typeof payload.agent === 'object' && typeof payload.agent.id === 'string' && payload.agent.id !== '' ? payload.agent : null)
  const remember = (id, st) => {
    agents.delete(id)
    agents.set(id, st)
    if (agents.size > AGENTS_MAX) agents.delete(agents.keys().next().value)
  }
  const eligible = (st) => {
    const order = [st.primary]
    for (const key of fallbacks()) if (order.indexOf(key) < 0) order.push(key)
    return triCandidats(order, health(), now(), { exclure: Array.from(st.tried) }).eligibles
  }
  const select = (agent, key) => { const parts = decouperCle(key); if (parts === null) return false; agent.model.select({ provider: parts.route, model: parts.modele }); return true }

  /** `agent/request-error`: the failed model is set aside and the next healthy one is selected for the next attempt. */
  async function onRequestError (payload, next) {
    let agent
    let code
    let current
    try {
      if (settings().enabled !== true) return next()
      if (payload.signal !== undefined && payload.signal !== null && payload.signal.aborted === true) return next()
      agent = agentOf(payload)
      if (agent === null || agent.model === null || typeof agent.model !== 'object' || typeof agent.model.select !== 'function' || skip(agent.id)) return next()
      current = selectionOf(agent)
      code = payload.failure !== undefined && payload.failure !== null && typeof payload.failure.code === 'string' ? payload.failure.code : 'UNKNOWN'
      if (current === null) return next()
      if (IMMEDIATE_CODES.indexOf(code) < 0 && TRANSIENT_CODES.indexOf(code) < 0) return next()
    } catch (e) {
      return next()
    }
    let downstream
    if (IMMEDIATE_CODES.indexOf(code) < 0) {
      // Transient: the engine's own retries first. Only when it gives up do we move on.
      downstream = await next()
      if (downstream !== undefined && downstream !== null && downstream.kind === 'retry') return downstream
    }
    try {
      const failed = routeKey(current)
      if (payload.signal?.aborted || routeKey(selectionOf(agent) || {}) !== failed) return downstream
      if (payload.config?.model && routeKey(payload.config) !== failed) return downstream
      const st = agents.get(agent.id) || { primary: failed, served: failed, tried: new Set() }
      st.tried.add(failed)
      remember(agent.id, st)
      note(failed, issueOf(code, payload.failure !== undefined && payload.failure !== null && typeof payload.failure.message === 'string' ? payload.failure.message : ''))
      const alternative = eligible(st)[0]
      if (alternative === undefined || !select(agent, alternative)) return downstream
      st.served = alternative
      last = { at: now(), from: failed, to: alternative, code, primary: st.primary }
      log('failover: ' + failed + ' → ' + alternative + ' (' + code + '), from the next attempt')
    } catch (e) {
      log('failover: request-error hook failed, the failure stays as it was: ' + String(e && e.message ? e.message : e))
    }
    return downstream
  }

  /** `agent/assistant-stream`: a committed answer closes the loop: a model on trial that answered is healthy again,
   *  and the person's own model is selected back once its pause has ended (a failover is never sticky). */
  function onStream (payload) {
    try {
      const frame = payload !== null && typeof payload === 'object' ? payload.frame : null
      if (frame === null || frame === undefined || frame.type !== 'end') return
      if (frame.outcome === undefined || frame.outcome.kind !== 'committed' || frame.outcome.eventType !== 'assistant/message') return
      const agent = agentOf(payload)
      const st = agent === null ? undefined : agents.get(agent.id)
      if (st === undefined) return
      st.tried.clear()
      const rec = health()[st.served]
      const wasOnTrial = etatDisjoncteur(rec, now()) !== 'closed' || (rec !== undefined && rec !== null && Number(rec.consecutive) > 0)
      if (wasOnTrial) note(st.served, { etat: 'ok', code: 'stop', message: '' })
      if (st.served !== st.primary && etatDisjoncteur(health()[st.primary], now()) !== 'open' && typeof agent.model.select === 'function' && select(agent, st.primary)) {
        st.served = st.primary
        log('failover: back to ' + st.primary)
      }
    } catch (e) { /* a lost note never breaks the chat */ }
  }

  /** What the Auto page shows: the switch and the last move, if any. */
  const view = () => ({ enabled: settings().enabled === true, last })

  return { onRequestError, onStream, view }
}
