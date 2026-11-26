// The tools of a task given through the local door: a preset made from the engine's « Standard » rows, by a closed list.
//   node packages/kybernos-plugin/test-door-preset.mjs
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DOOR_PRESET_ID, doorDefinition, ensureDoorPreset, restoreDoorPreset } from './door-preset.mjs'
import { doorVerdict } from './door-gate.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

// The shape of « Standard » in engine 0.2.3-alpha.2 (ids only matter here).
const row = (id, extra = {}) => ({ id, name: '@deepseek-ai/dsh-' + id, ...extra })
const group = (id, ids) => ({ id, name: 'cordis:group', group: true, config: ids.map((i) => row(i)) })
const STANDARD = {
  id: 'standard',
  order: 1,
  plugins: [
    row('persona'), row('agent-instructions'), row('time-context'), row('tool-bash'), row('tool-pwsh'), row('tool-fs', { config: { applyPatch: false } }), row('tool-fs-search'), row('tool-jobs'),
    row('tool-schedule'), row('skill-filesystem'), row('tool-skill'), row('command-goal'), row('tool-goal'), group('planning', ['plan-mode']),
    group('compaction', ['compaction-basic', 'command-compact', 'tool-result-pruner']),
    group('delegation', ['tool-subagent-control', 'tool-subagent', 'tool-subagent-fork', 'tool-subagent-claude-code', 'workflow-ptc', 'tool-workflow']),
    row('tool-ask-user'), row('tool-todo'), row('tool-web'), row('tool-cordis'), row('present'), row('tool-office'), row('tool-plugin-manager'), row('tool-plugin-market'), row('tool-added-by-a-later-engine'),
  ],
}

console.log('the definition')
{
  const before = JSON.stringify(STANDARD)
  const def = doorDefinition(STANDARD)
  const ids = def.plugins.map((r) => r.id)
  check('it has its own id', def.id === DOOR_PRESET_ID && DOOR_PRESET_ID === 'kaby-mcp')
  check('files, web search, skills and sub-agents are there', ['tool-fs', 'tool-web', 'tool-skill', 'skill-filesystem', 'delegation', 'tool-bash', 'tool-jobs'].every((i) => ids.includes(i)), ids.join())
  check('nothing planned for later, no goal, no plan mode, no question box, no plugin code, no plugin management', ['tool-schedule', 'command-goal', 'tool-goal', 'planning', 'tool-ask-user', 'tool-cordis', 'tool-plugin-manager', 'tool-plugin-market', 'tool-office'].every((i) => !ids.includes(i)), ids.join())
  check('a row the engine adds later is not given', !ids.includes('tool-added-by-a-later-engine'))
  const inside = def.plugins.find((r) => r.id === 'delegation').config.map((r) => r.id)
  check('delegation keeps Kaby\'s own sub-agents only: no outside worker, no workflow engine', inside.join() === 'tool-subagent-control,tool-subagent,tool-subagent-fork', inside.join())
  check('the other groups keep all their rows', def.plugins.find((r) => r.id === 'compaction').config.length === 3)
  check('rows keep their configuration', def.plugins.find((r) => r.id === 'tool-fs').config.applyPatch === false)
  def.plugins.find((r) => r.id === 'tool-fs').config.applyPatch = true
  check('« Standard » itself is left as it was', JSON.stringify(STANDARD) === before)
  for (const missing of ['persona', 'tool-fs', 'tool-skill', 'tool-web', 'delegation']) {
    check('no preset when « Standard » has no ' + missing, doorDefinition({ plugins: STANDARD.plugins.filter((r) => r.id !== missing) }) === null)
  }
  check('no preset when the delegation group has no sub-agent tool', doorDefinition({ plugins: STANDARD.plugins.map((r) => (r.id === 'delegation' ? group('delegation', ['tool-workflow']) : r)) }) === null)
  check('garbage gives no preset', doorDefinition(null) === null && doorDefinition({}) === null && doorDefinition({ plugins: [null, 3] }) === null)
}

console.log('the registration')
const registry = ({ standard = STANDARD, broken, refuse = false } = {}) => {
  const definitions = new Map(standard === null ? [] : [['standard', { config: standard }]])
  const service = {
    definitions,
    registered: 0,
    async register (definition) {
      await Promise.resolve()
      if (refuse) throw new Error('no')
      if (definitions.has(definition.id)) throw new Error('Duplicate agent preset: ' + definition.id)
      service.registered += 1
      definitions.set(definition.id, { config: definition })
    },
    async resolve (id) { return broken === undefined ? { id } : { id, broken } },
  }
  return service
}
{
  const s = registry()
  check('the first call registers it and gives its id', (await ensureDoorPreset(s)) === DOOR_PRESET_ID && s.registered === 1)
  check('the next ones register nothing more', (await ensureDoorPreset(s)) === DOOR_PRESET_ID && s.registered === 1)
  const twice = registry()
  twice.definitions.has = ((has) => { let first = 2; return (id) => (id === DOOR_PRESET_ID && first-- > 0 ? false : has.call(twice.definitions, id)) })(twice.definitions.has)
  const both = await Promise.all([ensureDoorPreset(twice), ensureDoorPreset(twice)])
  check('two tasks at once both get it, one registration', both.every((id) => id === DOOR_PRESET_ID) && twice.registered === 1, JSON.stringify(both))
  check('a preset the engine lists as broken is not used', (await ensureDoorPreset(registry({ broken: 'row failed' }))) === null)
  check('a refused registration gives null', (await ensureDoorPreset(registry({ refuse: true }))) === null)
  check('no « Standard » gives null', (await ensureDoorPreset(registry({ standard: null }))) === null)
  check('no registry, or one that cannot be read, gives null and never throws', (await ensureDoorPreset(undefined)) === null && (await ensureDoorPreset({})) === null && (await ensureDoorPreset({ definitions: { get () { throw new Error('x') }, has: () => false }, register () {} })) === null)
}

console.log('at start')
{
  const home = mkdtempSync(join(tmpdir(), 'kb-door-preset-'))
  try {
    const never = registry()
    check('where the door was never switched on, nothing is added to the presets', (await restoreDoorPreset(never, home)) === null && never.registered === 0)
    mkdirSync(join(home, 'kybernos', 'door'), { recursive: true })
    const used = registry()
    check('where it was, the preset is back so that past conversations reopen', (await restoreDoorPreset(used, home)) === DOOR_PRESET_ID && used.registered === 1)
    check('no home, nothing', (await restoreDoorPreset(registry(), '')) === null && (await restoreDoorPreset(registry(), undefined)) === null)
  } finally { rmSync(home, { recursive: true, force: true }) }
  const core = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'index.js'), 'utf8')
  check('the core plugin restores it at start and offers it on the ask-first seam', /restoreDoorPreset\(service, dshHomeSync\(\)\)/.test(core) && /toolset: async \(\) => .*ensureDoorPreset\(ctx\.get\('agentPresets'\)\)/.test(core))
}

console.log('the rules, for a task opened with another preset')
check('planning work for later waits for the person', ['schedule_create', 'schedule_edit'].every((n) => typeof doorVerdict(n, {})?.ask?.fr === 'string') && doorVerdict('schedule_list', {}) === null)
check('the sub-agent tools and the messages between them go on', ['subagent', 'subagent_fork', 'send_message', 'wait_agent', 'list_agents', 'web_search', 'web_fetch', 'skill', 'edit', 'write'].every((n) => doorVerdict(n, {}) === null))

console.log(failed === 0 ? 'door preset: all checks passed' : `door preset: ${failed} check(s) failed`)
process.exit(failed === 0 ? 0 : 1)
