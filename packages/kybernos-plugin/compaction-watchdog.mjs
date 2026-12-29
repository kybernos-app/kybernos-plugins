// Self-healing compaction watchdog (2026-12-21): observes durable session compaction events,
// detects thrashing loops (repeated micro-compactions, consecutive shrink failures, or rapid
// per-turn compaction bursts), diagnoses the concrete root cause, and hot-widens the route's
// compaction `modelPolicy` in every live mounted preset without touching the DSH engine.
//
// Zero engine patches (rule 1). Fail-open: never throws, bounded memory, capped escalations
// with cooldown so the watchdog itself can never loop. Opt out with KB_COMPACTION_WATCHDOG=0.

import { poserPolitiquesModeles, resolveLegacyRetries, synchroniserPresetMonte } from './economie-contexte.mjs'

export const WATCHDOG_ENV = 'KB_COMPACTION_WATCHDOG'

/** Two progressive rescue levels per provider/model route (never exceeds level 2). */
export const RESCUE_LEVELS = [
  { thresholdRatio: 0.72, headroomTokens: 12288, maxTokens: 12288, retainRatio: 0.10 },
  { thresholdRatio: 0.80, headroomTokens: 6144, maxTokens: 8192, retainRatio: 0.06 },
]

const MAX_SESSIONS = 64
const MAX_HISTORY = 12
const MAX_INCIDENTS = 20
const RAPID_WINDOW_MS = 180_000
const LOOP_WINDOW_MS = 600_000
const COOLDOWN_MS = 60_000
const SHRINK_ERROR_RE = /summary is not smaller|still above threshold|no safe compaction range/i

const estimateToolsTokens = (tools) => {
  if (!Array.isArray(tools) || tools.length === 0) return 0
  try { return Math.round(JSON.stringify(tools).length / 4) } catch { return 0 }
}

const estimateSystemTokens = (data) => {
  const content = data?.message?.content ?? data?.content
  if (!Array.isArray(content)) return 0
  let chars = 0
  for (const block of content) {
    if (block !== null && typeof block === 'object' && typeof block.text === 'string') chars += block.text.length
  }
  return Math.round(chars / 4)
}

/**
 * Builds a validated DSH `compaction-basic` rescue `modelPolicy` for one `(provider, model)` route.
 * @param {{provider: string, model: string}} route
 * @param {number} level 1 or 2
 * @param {{legacyRetries?: boolean, engineVersion?: string}} [options]
 * @returns {object|null}
 */
export function buildRescuePolicy(route, level = 1, options = {}) {
  const provider = typeof route?.provider === 'string' ? route.provider.trim() : ''
  const model = typeof route?.model === 'string' ? route.model.trim() : ''
  if (provider === '' || model === '') return null
  const idx = Math.max(0, Math.min(RESCUE_LEVELS.length - 1, Number(level) - 1))
  const policy = { provider, model, ...RESCUE_LEVELS[idx] }
  // 0.3.0-rc.3 still accepts this knob; 0.3.0-rc.4+ rejects it as an unknown key.
  if (resolveLegacyRetries(options)) policy.compactionRetries = 0
  return policy
}

/**
 * Diagnoses the primary contributors to compaction pressure from observed session state.
 * @param {object} state
 * @returns {string[]}
 */
export function diagnosePressure(state) {
  const causes = []
  if (state.toolsCount >= 120 || state.toolsTokens >= 30000) {
    causes.push(`tool-schema-bloat (${state.toolsCount} tools, ~${state.toolsTokens} tok)`)
  }
  if (state.systemTokens >= 12000) {
    causes.push(`large-system-prompt (~${state.systemTokens} tok)`)
  }
  if (state.maxTokens >= 65536) {
    causes.push(`large-output-reservation (maxTokens=${state.maxTokens})`)
  }
  if (causes.length === 0) causes.push('narrow-effective-budget')
  return causes
}

/**
 * Checks whether the session's recent compaction stream exhibits a thrashing loop.
 * Returns the trigger name or null.
 * @param {object} state
 * @param {number} ts current timestamp ms
 * @returns {'micro-compaction-loop'|'shrink-failure-loop'|'rapid-compaction-loop'|null}
 */
export function detectThrashing(state, ts) {
  const summaries = state.summaries.filter((s) => ts - s.at <= LOOP_WINDOW_MS)
  if (summaries.length >= 2) {
    const lastTwo = summaries.slice(-2)
    if (lastTwo.every((s) => s.shadowedCount > 0 && s.shadowedCount <= 2)) {
      return 'micro-compaction-loop'
    }
  }
  const failures = state.failures.filter((f) => ts - f.at <= LOOP_WINDOW_MS)
  if (failures.length >= 2) {
    return 'shrink-failure-loop'
  }
  const starts = state.starts.filter((s) => ts - s.at <= RAPID_WINDOW_MS && typeof s.turn === 'number')
  if (starts.length >= 3) {
    const span = starts.slice(-3)
    const turns = span.map((s) => s.turn)
    const turnSpread = Math.max(...turns) - Math.min(...turns)
    if (turnSpread <= 2) return 'rapid-compaction-loop'
  }
  return null
}

/**
 * Pure, bounded compaction-thrashing monitor. Invokes `onHeal(incident)` whenever a route crosses
 * a thrashing threshold, with per-route cooldown and a hard ceiling of 2 escalation levels.
 * @param {{onHeal?: (incident: object) => void|Promise<void>, now?: () => number, cooldownMs?: number}} [options]
 */
export function createCompactionWatchdog(options = {}) {
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const cooldownMs = typeof options.cooldownMs === 'number' && options.cooldownMs >= 0 ? options.cooldownMs : COOLDOWN_MS
  const onHeal = typeof options.onHeal === 'function' ? options.onHeal : null
  const legacyRetries = resolveLegacyRetries(options)
  const sessions = new Map()
  const routeState = new Map()
  const incidents = []

  const stateOf = (sessionId) => {
    let s = sessions.get(sessionId)
    if (s !== undefined) {
      // Refresh LRU insertion order.
      sessions.delete(sessionId)
      sessions.set(sessionId, s)
      return s
    }
    s = {
      route: null,
      maxTokens: 0,
      toolsCount: 0,
      toolsTokens: 0,
      systemTokens: 0,
      turn: 0,
      starts: [],
      summaries: [],
      failures: [],
    }
    sessions.set(sessionId, s)
    if (sessions.size > MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (oldest !== undefined) sessions.delete(oldest)
    }
    return s
  }

  const pushBounded = (arr, item) => {
    arr.push(item)
    if (arr.length > MAX_HISTORY) arr.splice(0, arr.length - MAX_HISTORY)
  }

  const maybeHeal = (sessionId, state, ts) => {
    const trigger = detectThrashing(state, ts)
    if (trigger === null || state.route === null) return null
    const key = `${state.route.provider}/${state.route.model}`
    const prev = routeState.get(key) ?? { level: 0, lastAt: -Infinity }
    if (prev.level >= RESCUE_LEVELS.length) return null
    if (ts - prev.lastAt < cooldownMs) return null

    const nextLevel = prev.level + 1
    const policy = buildRescuePolicy(state.route, nextLevel, { legacyRetries })
    if (policy === null) return null

    routeState.set(key, { level: nextLevel, lastAt: ts })
    // Reset recent triggers for this session so the healed policy gets a clean observation window.
    state.starts = []
    state.summaries = []
    state.failures = []

    const incident = {
      at: new Date(ts).toISOString(),
      sessionId,
      route: key,
      trigger,
      level: nextLevel,
      causes: diagnosePressure(state),
      toolsCount: state.toolsCount,
      toolsTokens: state.toolsTokens,
      systemTokens: state.systemTokens,
      maxTokens: state.maxTokens,
      fixedPrefixTokens: state.toolsTokens + state.systemTokens,
      policy,
    }
    incidents.unshift(incident)
    if (incidents.length > MAX_INCIDENTS) incidents.length = MAX_INCIDENTS
    if (onHeal !== null) {
      try {
        const res = onHeal(incident)
        if (res !== undefined && res !== null && typeof res.catch === 'function') res.catch(() => {})
      } catch { /* fail-open */ }
    }
    return incident
  }

  const ingest = (sessionOrId, event) => {
    if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return null
    const sessionId = typeof sessionOrId === 'string'
      ? sessionOrId
      : (typeof sessionOrId?.id === 'string' ? sessionOrId.id : '')
    if (sessionId === '') return null
    const state = stateOf(sessionId)
    const ts = now()

    switch (event.type) {
      case 'request/header': {
        const cfg = event.data?.header?.config
        if (typeof cfg?.provider === 'string' && cfg.provider !== '' && typeof cfg?.model === 'string' && cfg.model !== '') {
          state.route = { provider: cfg.provider, model: cfg.model }
        }
        if (Number.isInteger(cfg?.maxTokens) && cfg.maxTokens >= 0) state.maxTokens = cfg.maxTokens
        const tools = event.data?.header?.tools
        if (Array.isArray(tools)) {
          state.toolsCount = tools.length
          state.toolsTokens = estimateToolsTokens(tools)
        }
        return null
      }
      case 'system/message': {
        const tok = estimateSystemTokens(event.data)
        if (tok > 0) state.systemTokens = tok
        return null
      }
      case 'turn/start': {
        if (typeof event.data?.turn === 'number') state.turn = event.data.turn
        else state.turn += 1
        return null
      }
      case 'compaction/start': {
        const rawTurn = event.data?.turn
        const turn = rawTurn === null ? null : (typeof rawTurn === 'number' ? rawTurn : state.turn)
        pushBounded(state.starts, { at: ts, turn })
        return maybeHeal(sessionId, state, ts)
      }
      case 'compaction/summary': {
        const p = event.data?.provider
        const m = event.data?.model
        if (state.route === null && typeof p === 'string' && p !== '' && typeof m === 'string' && m !== '') {
          state.route = { provider: p, model: m }
        }
        const shadowedCount = Array.isArray(event.data?.shadowedSeqs) ? event.data.shadowedSeqs.length : 0
        pushBounded(state.summaries, { at: ts, shadowedCount, shadowedTokens: Number(event.data?.shadowedTokenCount) || 0 })
        return maybeHeal(sessionId, state, ts)
      }
      case 'compaction/end': {
        const err = typeof event.data?.error === 'string' ? event.data.error : ''
        if (err !== '' && SHRINK_ERROR_RE.test(err)) {
          pushBounded(state.failures, { at: ts, error: err.slice(0, 200) })
          return maybeHeal(sessionId, state, ts)
        }
        return null
      }
      default:
        return null
    }
  }

  const snapshot = () => ({
    active: true,
    trackedSessions: sessions.size,
    healedRoutes: Object.fromEntries([...routeState.entries()].map(([k, v]) => [k, { level: v.level, lastAt: new Date(v.lastAt).toISOString() }])),
    incidents: incidents.map((i) => ({ ...i })),
  })

  return { ingest, snapshot }
}

/**
 * Applies a rescue `modelPolicy` to every preset in `agentPresets.definitions` and hot-syncs all live DSH 0.3 trees.
 * @param {object|null|undefined} agentPresets
 * @param {object} policy
 * @returns {Promise<{presets: number, synced: number}>}
 */
export async function applyRescuePolicy(agentPresets, policy, options = {}) {
  const definitions = agentPresets?.definitions
  if (definitions === undefined || definitions === null || typeof definitions.keys !== 'function') {
    return { presets: 0, synced: 0 }
  }
  const legacyRetries = resolveLegacyRetries(options)
  let ids = []
  try { ids = Array.from(definitions.keys()) } catch { return { presets: 0, synced: 0 } }
  let presets = 0
  let synced = 0
  for (const id of ids) {
    let registration = null
    try { registration = definitions.get(id) } catch { continue }
    try {
      const changed = poserPolitiquesModeles(registration?.config, [policy], { overwrite: true, capHeadroom: true, legacyRetries, engineVersion: options.engineVersion })
      if (changed > 0) presets += changed
      synced += await synchroniserPresetMonte(registration)
    } catch { continue }
  }
  return { presets, synced }
}

/**
 * Mounts the self-healing compaction watchdog on the Cordis host context.
 * Never throws: opt out with `KB_COMPACTION_WATCHDOG=0`.
 * @param {object} ctx
 * @param {{getPresets?: () => object|null|undefined, env?: object, log?: (msg: string) => void}} [options]
 */
export function mountCompactionWatchdog(ctx, options = {}) {
  const env = options.env === undefined ? process.env : options.env
  const log = typeof options.log === 'function' ? options.log : (msg) => console.log(msg)
  const legacyRetries = resolveLegacyRetries(options)
  if (env !== null && env !== undefined && env[WATCHDOG_ENV] === '0') {
    return { active: false, snapshot: () => ({ active: false, trackedSessions: 0, healedRoutes: {}, incidents: [] }) }
  }
  if (ctx === null || ctx === undefined || typeof ctx.on !== 'function') {
    return { active: false, snapshot: () => ({ active: false, trackedSessions: 0, healedRoutes: {}, incidents: [] }) }
  }
  const getPresets = typeof options.getPresets === 'function' ? options.getPresets : () => {
    try { return ctx.get('agentPresets') } catch { return undefined }
  }

  const watchdog = createCompactionWatchdog({
    legacyRetries,
    onHeal: async (incident) => {
      const applied = await applyRescuePolicy(getPresets(), incident.policy, { legacyRetries, engineVersion: options.engineVersion })
      incident.applied = applied
      log(
        '[kybers] compaction-watchdog: ' + (applied.synced > 0 ? 'self-healed ' : 'no live update for ') + incident.route
        + ' (level ' + incident.level + ', trigger=' + incident.trigger
        + ', causes=' + incident.causes.join('; ')
        + ', presets=' + applied.presets + ', synced=' + applied.synced + ')',
      )
    },
  })

  try {
    ctx.on('session/event', (session, event) => {
      try { watchdog.ingest(session, event) } catch { /* never break a session */ }
    })
  } catch { /* host event bus unavailable */ }

  return { active: true, ingest: watchdog.ingest, snapshot: watchdog.snapshot }
}
