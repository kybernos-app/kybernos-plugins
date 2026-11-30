// The tools of a task that came in through the local door (kybernos-door), whatever preset the person's own chats use: the engine's « Standard »
// rows, minus what the door's rules (door-gate.mjs) cannot hold. A preset is what gives a conversation its file tools, web search, skills and
// sub-agents; the person's default may be one that has none of them (« Minimal »), or one that has more than a task should (« Standard »).
//
// It lives in the core plugin and not in the door because a conversation keeps its preset's id and the registry rejects an id it does not know
// on reload: the preset must still be there when the door is switched off.

import { existsSync } from 'node:fs'
import { join } from 'node:path'

export const DOOR_PRESET_ID = 'kaby-mcp'
export const DOOR_PRESET_NAME = 'Kaby MCP'
export const DOOR_PRESET_DESCRIPTION = 'For the tasks an outside assistant gives Kaby: files, shell, web search, skills and Kaby sub-agents. Nothing planned for later, no workflow, no plugin code.'
const SOURCE_ID = 'standard'

/** Rows of « Standard » a task gets, by id. A closed list: a row the engine adds later is not given to a task until it is listed here. */
const KEPT = new Set(['persona', 'agent-instructions', 'time-context', 'tool-bash', 'tool-pwsh', 'tool-fs', 'tool-fs-search', 'tool-jobs', 'skill-filesystem', 'tool-skill', 'compaction', 'delegation', 'tool-todo', 'tool-web', 'present'])
/** Inside « delegation »: Kaby's own sub-agents and the messages between them. Not the workflow engine, not an outside worker's row. */
const KEPT_INSIDE = { delegation: new Set(['tool-subagent-control', 'tool-subagent', 'tool-subagent-fork']) }
/** Without these the preset would not do what it is for: it is then not registered at all. */
const NEEDED = ['persona', 'tool-fs', 'tool-skill', 'tool-web', 'delegation']

/** The door's preset made from the definition of « Standard », or null when that definition no longer has what is needed. Pure. */
export function doorDefinition (source) {
  const rows = source !== null && typeof source === 'object' && Array.isArray(source.plugins) ? source.plugins : []
  const plugins = []
  for (const row of rows) {
    if (row === null || typeof row !== 'object' || KEPT.has(row.id) === false) continue
    const copy = structuredClone(row)
    const inside = KEPT_INSIDE[copy.id]
    if (inside !== undefined) {
      if (Array.isArray(copy.config) === false) continue
      copy.config = copy.config.filter((r) => r !== null && typeof r === 'object' && inside.has(r.id))
      if (copy.config.some((r) => r.id === 'tool-subagent') === false) continue
    }
    plugins.push(copy)
  }
  const ids = new Set(plugins.map((r) => r.id))
  if (NEEDED.every((id) => ids.has(id)) === false) return null
  return { id: DOOR_PRESET_ID, name: DOOR_PRESET_NAME, description: DOOR_PRESET_DESCRIPTION, order: 90, plugins }
}

/**
 * Registers the preset (once) and says whether a task can use it: its id, or null when the registry or « Standard » cannot give it, or when it
 * is listed as broken. `service` is the engine's `agentPresets`; its `definitions` are read the way preset-legacy.mjs reads them.
 */
export async function ensureDoorPreset (service) {
  try {
    const definitions = service === null || typeof service !== 'object' ? undefined : service.definitions
    if (definitions === undefined || definitions === null || typeof definitions.get !== 'function' || typeof service.register !== 'function') return null
    if (definitions.has(DOOR_PRESET_ID) === false) {
      const record = definitions.get(SOURCE_ID)
      const definition = record === undefined ? null : doorDefinition(record.config)
      if (definition === null) return null
      // Two tasks at once: the second registration is refused as a duplicate, and the first one serves both.
      try { await service.register(definition) } catch (e) { if (definitions.has(DOOR_PRESET_ID) === false) return null }
    }
    if (typeof service.resolve !== 'function') return DOOR_PRESET_ID
    const found = await service.resolve(DOOR_PRESET_ID)
    return found !== null && typeof found === 'object' && found.broken === undefined ? DOOR_PRESET_ID : null
  } catch (e) { return null }
}

/** At start: registers the preset when the door has been switched on once in this profile, so that its past conversations reopen. */
export async function restoreDoorPreset (service, home) {
  if (typeof home !== 'string' || home === '' || existsSync(join(home, 'kybernos', 'door')) === false) return null
  return ensureDoorPreset(service)
}
