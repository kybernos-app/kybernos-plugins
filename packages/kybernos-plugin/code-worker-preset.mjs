// Lean coding subagent preset (`code-worker`): built from the engine's `standard` rows, keeping only
// the tools and context a focused coding worker needs (files, search, shell, jobs, tight compaction,
// web lookup, todo, present). Drops the 100-skill catalog (~6k tok), Timeline (~3.6k tok), recursive
// delegation, planning, schedules, goals and plugin admin rows. Paired with `tool-profiles.mjs` (which
// hides globally-registered business tools), a coding subagent starts near ~15-20k tokens instead of ~77k.
//
// Zero engine patches: registered in memory through `agentPresets.register()`, matching `door-preset.mjs`.
// Opt out with `KYBERNOS_CODE_WORKER_PRESET=0`.

export const CODE_WORKER_PRESET_ID = 'code-worker'
export const CODE_WORKER_PRESET_NAME = 'Code Worker'
export const CODE_WORKER_PRESET_DESCRIPTION = 'Lean coding subagent: files, search, shell, LSP and tight compaction without skills catalog, timeline or recursive delegation.'
const SOURCE_ID = 'standard'

/** Closed list of `standard` rows kept for a coding worker. */
const KEPT = new Set([
  'persona',
  'agent-instructions',
  'time-context',
  'tool-bash',
  'tool-pwsh',
  'tool-fs',
  'tool-fs-search',
  'tool-jobs',
  'compaction',
  'tool-todo',
  'tool-web',
  'present',
])

/** Minimum rows required to consider the derived preset usable. */
const NEEDED = ['persona', 'tool-fs']

/** Tighter tool-result pruning budget inside a coding worker (overrides standard's 8192/4096/1024). */
export const WORKER_PRUNER_BUDGET = { thresholdChars: 2000, headChars: 800, tailChars: 300 }

/** Concise speed discipline appended to the worker persona to curb serial tool loops. */
export const WORKER_SPEED_GUIDANCE = [
  'Speed discipline: batch independent read, grep, glob and bash calls in parallel in a single turn instead of one-by-one round-trips.',
  'Prefer mcp__repomap__code_map / mcp__repomap__code_read_symbol, mcp__lsp__* (load via mcp__lsp__load_tools when needed), grep and glob to jump straight to target symbols instead of dumping full files.',
  'Return a concise, evidence-backed summary.',
].join(' ')

const tightenCompactionRow = (group) => {
  if (group === null || typeof group !== 'object' || Array.isArray(group.config) === false) return
  for (const child of group.config) {
    if (child === null || typeof child !== 'object') continue
    if (child.id === 'tool-result-pruner' || child.name === '@deepseek-ai/dsh-compaction-tool-result-pruner') {
      const cfg = child.config !== null && typeof child.config === 'object' && !Array.isArray(child.config) ? child.config : {}
      child.config = { ...cfg, ...WORKER_PRUNER_BUDGET }
    }
  }
}

const appendSpeedGuidance = (personaRow) => {
  const cfg = personaRow.config !== null && typeof personaRow.config === 'object' && !Array.isArray(personaRow.config) ? personaRow.config : {}
  const base = typeof cfg.prefix === 'string' ? cfg.prefix.trim() : ''
  if (base.includes('Speed discipline:')) return
  personaRow.config = { ...cfg, prefix: base === '' ? WORKER_SPEED_GUIDANCE : base + '\n\n' + WORKER_SPEED_GUIDANCE }
}

/** Builds the `code-worker` preset definition from `standard`, or null when `standard` lacks needed rows. Pure. */
export function codeWorkerDefinition (source) {
  const rows = source !== null && typeof source === 'object' && Array.isArray(source.plugins) ? source.plugins : []
  const plugins = []
  for (const row of rows) {
    if (row === null || typeof row !== 'object' || KEPT.has(row.id) === false) continue
    const copy = structuredClone(row)
    if (copy.id === 'persona') appendSpeedGuidance(copy)
    if (copy.id === 'compaction') tightenCompactionRow(copy)
    plugins.push(copy)
  }
  const ids = new Set(plugins.map((r) => r.id))
  if (NEEDED.every((id) => ids.has(id)) === false) return null
  return {
    id: CODE_WORKER_PRESET_ID,
    name: CODE_WORKER_PRESET_NAME,
    description: CODE_WORKER_PRESET_DESCRIPTION,
    order: 85,
    plugins,
  }
}

/**
 * Exposes `code-worker` as an optional `agent_preset` choice on spawn `tool-subagent` rows inside
 * the given preset definition, without changing the default (omission still inherits the parent preset).
 * Returns how many rows were updated.
 */
export function enableCodeWorkerChoice (definition, parentPresetId = SOURCE_ID, options = {}) {
  const defaultToWorker = options.defaultToWorker === true
  let updated = 0
  const visit = (node) => {
    if (node === null || typeof node !== 'object') return
    if (Array.isArray(node)) { for (const child of node) visit(child); return }
    const isSubagent = node.id === 'tool-subagent' || node.name === '@deepseek-ai/dsh-tool-subagent'
    if (isSubagent === true) {
      const cfg = node.config !== null && typeof node.config === 'object' && !Array.isArray(node.config) ? node.config : null
      if (cfg !== null && cfg.provider === 'spawn') {
        let changed = false
        const next = { ...cfg }
        if (Array.isArray(cfg.allowedAgentPresets)) {
          if (cfg.allowedAgentPresets.includes(CODE_WORKER_PRESET_ID) === false) {
            next.allowedAgentPresets = cfg.allowedAgentPresets.concat([CODE_WORKER_PRESET_ID])
            changed = true
          }
        } else {
          const base = typeof parentPresetId === 'string' && parentPresetId !== '' ? [parentPresetId] : []
          const choices = base.includes(CODE_WORKER_PRESET_ID) ? base : base.concat([CODE_WORKER_PRESET_ID])
          if (typeof cfg.agentPreset === 'string' && cfg.agentPreset !== '' && choices.includes(cfg.agentPreset) === false) {
            choices.unshift(cfg.agentPreset)
          }
          next.allowedAgentPresets = choices
          changed = true
        }
        if (defaultToWorker === true && cfg.agentPreset === undefined) {
          next.agentPreset = CODE_WORKER_PRESET_ID
          changed = true
        }
        if (changed === true) {
          node.config = next
          updated += 1
        }
      }
    }
    if (Array.isArray(node.config)) for (const child of node.config) visit(child)
    if (Array.isArray(node.plugins)) for (const child of node.plugins) visit(child)
  }
  visit(definition?.plugins)
  return updated
}

/**
 * Registers the `code-worker` preset once at boot and exposes it in `standard`'s spawn subagent allowlist.
 * Never throws; returns a small status tally for the boot log.
 */
export async function ensureCodeWorkerPreset (service, env = process.env) {
  if (env !== null && env !== undefined && env.KYBERNOS_CODE_WORKER_PRESET === '0') {
    return { registered: false, choices: 0, reason: 'disabled (KYBERNOS_CODE_WORKER_PRESET=0)' }
  }
  try {
    const definitions = service === null || typeof service !== 'object' ? undefined : service.definitions
    if (definitions === undefined || definitions === null || typeof definitions.get !== 'function' || typeof service.register !== 'function') {
      return { registered: false, choices: 0, reason: 'agentPresets service unavailable' }
    }
    let already = definitions.has(CODE_WORKER_PRESET_ID) === true
    if (already === false) {
      const record = definitions.get(SOURCE_ID)
      const definition = record === undefined ? null : codeWorkerDefinition(record.config)
      if (definition === null) return { registered: false, choices: 0, reason: 'standard preset unusable' }
      try {
        await service.register(definition)
      } catch (e) {
        if (definitions.has(CODE_WORKER_PRESET_ID) === false) {
          return { registered: false, choices: 0, reason: 'register refused: ' + String((e && e.message) || e) }
        }
        already = true
      }
    }
    if (typeof service.resolve === 'function') {
      const found = await service.resolve(CODE_WORKER_PRESET_ID)
      if (found === null || typeof found !== 'object' || found.broken !== undefined) {
        return { registered: false, choices: 0, reason: 'preset resolved as broken' }
      }
    }
    let choices = 0
    for (const id of ['standard', 'cordis']) {
      const rec = definitions.get(id)
      if (rec !== undefined && rec !== null) choices += enableCodeWorkerChoice(rec.config, id, { defaultToWorker: id === 'cordis' })
    }
    return { registered: !already, already, id: CODE_WORKER_PRESET_ID, choices }
  } catch (e) {
    return { registered: false, choices: 0, reason: String((e && e.message) || e) }
  }
}
