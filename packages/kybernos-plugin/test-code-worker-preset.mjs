#!/usr/bin/env node
// Lean coding subagent preset (`code-worker`): definition filtering, tight pruner, speed persona,
// idempotent registration, and `allowedAgentPresets` wiring on `standard` / `cordis`.
//   node packages/kybernos-plugin/test-code-worker-preset.mjs
import assert from 'node:assert/strict'
import {
  CODE_WORKER_PRESET_ID,
  WORKER_PRUNER_BUDGET,
  WORKER_SPEED_GUIDANCE,
  codeWorkerDefinition,
  enableCodeWorkerChoice,
  ensureCodeWorkerPreset,
} from './code-worker-preset.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

const row = (id, extra = {}) => ({ id, name: '@deepseek-ai/dsh-' + id, ...extra })
const group = (id, children) => ({ id, name: 'cordis:group', group: true, config: children })
const makeStandard = () => ({
  id: 'standard',
  order: 1,
  plugins: [
    row('persona', { config: { prefix: 'You are a coding agent.' } }),
    row('agent-instructions'),
    row('time-context'),
    row('tool-bash'),
    row('tool-pwsh'),
    row('tool-fs'),
    row('tool-fs-search'),
    row('tool-jobs'),
    row('tool-schedule'),
    row('skill-filesystem'),
    row('tool-skill'),
    row('command-goal'),
    row('tool-goal'),
    group('planning', [row('plan-mode')]),
    group('compaction', [
      row('compaction-basic'),
      row('command-compact'),
      row('tool-result-pruner', { name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 } }),
    ]),
    group('delegation', [
      row('tool-subagent-control'),
      row('tool-subagent', { name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'spawn', toolName: 'subagent' } }),
      row('tool-subagent-fork', { name: '@deepseek-ai/dsh-tool-subagent', config: { provider: 'fork', toolName: 'subagent_fork' } }),
      row('workflow-ptc'),
      row('tool-workflow'),
    ]),
    row('tool-ask-user'),
    row('tool-todo'),
    row('tool-web'),
    row('tool-cordis'),
    row('present'),
    row('timeline'),
    row('tool-plugin-manager'),
    row('tool-plugin-market'),
  ],
})

console.log('code-worker definition')
{
  const standard = makeStandard()
  const before = JSON.stringify(standard)
  const def = codeWorkerDefinition(standard)
  assert.ok(def !== null)
  assert.equal(def.id, CODE_WORKER_PRESET_ID)
  const ids = def.plugins.map((r) => r.id)
  for (const kept of ['persona', 'agent-instructions', 'tool-bash', 'tool-fs', 'tool-fs-search', 'tool-jobs', 'compaction', 'tool-todo', 'tool-web', 'present']) {
    assert.ok(ids.includes(kept), 'keeps ' + kept)
  }
  for (const dropped of ['skill-filesystem', 'tool-skill', 'delegation', 'planning', 'tool-schedule', 'tool-goal', 'tool-cordis', 'timeline', 'tool-plugin-manager', 'tool-plugin-market']) {
    assert.equal(ids.includes(dropped), false, 'drops ' + dropped)
  }
  const persona = def.plugins.find((r) => r.id === 'persona')
  assert.ok(persona.config.prefix.includes('You are a coding agent.'), 'preserves base persona')
  assert.ok(persona.config.prefix.includes(WORKER_SPEED_GUIDANCE), 'appends speed guidance')
  const pruner = def.plugins.find((r) => r.id === 'compaction').config.find((r) => r.id === 'tool-result-pruner')
  assert.deepEqual(pruner.config, WORKER_PRUNER_BUDGET, 'tightens tool-result-pruner budget')
  assert.equal(JSON.stringify(standard), before, 'does not mutate standard')
  assert.equal(codeWorkerDefinition({ plugins: standard.plugins.filter((r) => r.id !== 'tool-fs') }), null)
  assert.equal(codeWorkerDefinition(null), null)
  ok('drops heavy rows, tightens pruner, appends speed guidance, leaves standard untouched')
}

console.log('subagent preset choice wiring')
{
  const standard = makeStandard()
  const count1 = enableCodeWorkerChoice(standard, 'standard')
  assert.equal(count1, 1, 'updates spawn tool-subagent row only')
  const delegation = standard.plugins.find((r) => r.id === 'delegation').config
  const spawn = delegation.find((r) => r.id === 'tool-subagent')
  const fork = delegation.find((r) => r.id === 'tool-subagent-fork')
  assert.deepEqual(spawn.config.allowedAgentPresets, ['standard', CODE_WORKER_PRESET_ID])
  assert.equal(spawn.config.agentPreset, undefined, 'default stays inherit-parent')
  assert.equal(fork.config.allowedAgentPresets, undefined, 'fork provider is untouched (does not support agentPreset)')
  assert.equal(enableCodeWorkerChoice(standard, 'standard'), 0, 'idempotent on second call')
  const cordis = makeStandard()
  cordis.id = 'cordis'
  assert.equal(enableCodeWorkerChoice(cordis, 'cordis', { defaultToWorker: true }), 1)
  const cordisSpawn = cordis.plugins.find((r) => r.id === 'delegation').config.find((r) => r.id === 'tool-subagent')
  assert.equal(cordisSpawn.config.agentPreset, CODE_WORKER_PRESET_ID, 'cordis defaults spawn subagents to code-worker')
  assert.deepEqual(cordisSpawn.config.allowedAgentPresets, ['cordis', CODE_WORKER_PRESET_ID])
  ok('wires allowedAgentPresets on spawn row only, leaves fork untouched, defaults cordis to code-worker')
}

console.log('registration')
{
  const makeRegistry = ({ standard = makeStandard(), broken, refuse = false } = {}) => {
    const definitions = new Map(standard === null ? [] : [['standard', { config: standard }]])
    const service = {
      definitions,
      registered: 0,
      async register (definition) {
        if (refuse) throw new Error('refused')
        if (definitions.has(definition.id)) throw new Error('Duplicate: ' + definition.id)
        service.registered += 1
        definitions.set(definition.id, { config: definition })
      },
      async resolve (id) { return broken === undefined ? { id } : { id, broken } },
    }
    return service
  }

  const s = makeRegistry()
  const r1 = await ensureCodeWorkerPreset(s, {})
  assert.equal(r1.registered, true)
  assert.equal(r1.choices, 1)
  assert.equal(s.registered, 1)
  const r2 = await ensureCodeWorkerPreset(s, {})
  assert.equal(r2.registered, false)
  assert.equal(r2.already, true)
  assert.equal(r2.choices, 0)
  assert.equal(s.registered, 1)

  const disabled = makeRegistry()
  const rOff = await ensureCodeWorkerPreset(disabled, { KYBERNOS_CODE_WORKER_PRESET: '0' })
  assert.equal(rOff.registered, false)
  assert.equal(disabled.registered, 0)

  const brokenReg = makeRegistry({ broken: 'failed row' })
  const rBroken = await ensureCodeWorkerPreset(brokenReg, {})
  assert.equal(rBroken.registered, false)
  assert.equal(rBroken.choices, 0, 'broken preset is never advertised in allowedAgentPresets')

  assert.equal((await ensureCodeWorkerPreset(null, {})).registered, false)
  assert.equal((await ensureCodeWorkerPreset(makeRegistry({ refuse: true }), {})).registered, false)
  ok('registers once, advertises in standard, respects opt-out and broken/refused guards')
}

console.log('\n' + pass + ' checks passed')
