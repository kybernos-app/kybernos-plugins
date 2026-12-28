// Compaction economy: earlier compaction in every preset, in memory, at boot.
//   node packages/kybernos-plugin/test-economie-contexte.mjs
import {
  BUDGET_PRUNEUR, HEADROOM_ECONOMIE, ID_PRUNEUR, ID_RANGEE_COMPACTION, NOM_PRUNEUR, PLAFOND_PRUNEUR,
  RATIO_ECONOMIE, RETRIES_COMPACTION, appliquerPlancherCompaction, appliquerRatio,
  detectDshVersion, extraireModelesProfil, MODELE_RESUME, PROVIDER_RESUME, politiquesSecuriteModeles, poserEconomieContexte, poserFiletResume,
  poserPolitiquesModeles, poserPruneur, rangerCompaction,
  rangerGroupesCompaction, resserrerPruneur, resolveLegacyRetries, supportsCompactionRetries, synchroniserPresetMonte,
} from './economie-contexte.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

// A preset the way DSH mounts it: the compaction plugin sits inside a group whose children are in the LIST form of
// `config`, next to a second row that must keep its own settings.
const preset = () => ({
  id: 'standard', name: 'Standard', order: 0,
  plugins: [
    {
      id: 'compaction', name: 'cordis:group', group: true,
      isolate: { compaction: true, toolResultPruner: true },
      config: [
        { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { headroomTokens: 65536, retainRatio: 0.16 } },
        { id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 8192 } },
      ],
    },
    { id: 'delegation', name: 'cordis:group', group: true, config: [{ id: 'subagent' }] },
  ],
})
const registry = (definitions) => ({
  agentPresets: {
    definitions: new Map(Object.entries(definitions).map(([id, config]) => [id, { config }])),
  },
})

const LEGACY = '0.3.0-rc.3'
const MODERN = '0.4.0-alpha.1'
const MODERN_KEYS = new Set([
  'provider', 'model', 'auto', 'modelPolicies', 'thresholdRatio', 'headroomTokens', 'retainTail',
  'retainRatio', 'retainTokens', 'quoteRatio', 'quoteTokens', 'quoteBeforeSummary', 'includeFailedToolCalls',
  'summarizationProvider', 'summarizationModel', 'maxTokens', 'minSummaryTokens', 'maxSummaryOmissions',
  'summaryToolResultLimits', 'maxPressureFailures', 'maxOverflowRetries',
])
const fitsModernConfig = (config) => Object.keys(config).every((k) => MODERN_KEYS.has(k))
  && (!Array.isArray(config.modelPolicies) || config.modelPolicies.every((p) => Object.keys(p).every((k) => MODERN_KEYS.has(k))))

console.log('compactionRetries is enabled only on engines that accept it')
{
  check('0.3.0-rc.3 accepts the legacy key', supportsCompactionRetries(LEGACY) === true)
  check('0.3.0-rc.4 removed it', supportsCompactionRetries('0.3.0-rc.4') === false)
  check('0.4.0-alpha.1 omits it', supportsCompactionRetries(MODERN) === false)
  check('unknown versions take the safe modern shape', supportsCompactionRetries(undefined) === false && resolveLegacyRetries({ engineVersion: MODERN }) === false)
  check('explicit legacy flag wins for a 0.3 host', resolveLegacyRetries({ legacyRetries: true }) === true)
  check('DSH_VERSION is read when present', detectDshVersion({ DSH_VERSION: MODERN }, '') === MODERN)
}

{
  const worker = preset(), main = preset()
  await poserEconomieContexte(registry({ 'code-worker': worker, standard: main }), RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  const threshold = p => p.plugins[0].config[1].config.thresholdChars
  check('worker pressure budget is isolated from main', threshold(worker) === 1600 && threshold(main) === 3000)
}
console.log('the compaction row is found wherever the preset puts it')
{
  const found = rangerCompaction(preset())
  check('one row, at depth, under the group', found.length === 1 && found[0].id === ID_RANGEE_COMPACTION)
  check('a preset without compaction yields nothing', rangerCompaction({ plugins: [{ id: 'tools' }] }).length === 0)
  check('a definition full of holes does not throw', rangerCompaction({ plugins: [null, { config: [null, 3] }] }).length === 0)
}

console.log('the ratio is written, nothing else is touched')
{
  const def = preset()
  const changed = appliquerRatio(def)
  const row = rangerCompaction(def)[0]
  check('one row changed', changed === 1)
  check('ratio is the economy default', row.config.thresholdRatio === RATIO_ECONOMIE && RATIO_ECONOMIE === 0.6)
  check('the other settings of the row survive', row.config.headroomTokens === 65536 && row.config.retainRatio === 0.16)
  check('the ratio alone pins no summary model (that is the other function\'s job)', !/summarizationProvider|summarizationModel/.test(JSON.stringify(row.config)))
  check('the neighbour row is untouched', def.plugins[0].config[1].config.thresholdChars === 8192)
  check('applying twice changes nothing more', appliquerRatio(def) === 0)
}

// 2026-12-13: session d701b2f3 died on three 413 payload_too_large, each one the SUMMARIZATION call, at ~182 K tokens
// in a route declaring 1 M: a body-size ceiling, which no threshold can avoid. The summary is pinned to a big route.
console.log('the summary is pinned away from the session route')
{
  const def = preset()
  const pin = poserFiletResume(def)
  const row = rangerCompaction(def)[0]
  check('one row pinned', pin === 1)
  check('provider and model written where the engine reads them', row.config.summarizationProvider === PROVIDER_RESUME && row.config.summarizationModel === MODELE_RESUME)
  check('the target is the big-payload route measured on 2026-12-13', PROVIDER_RESUME === 'opencode-go' && MODELE_RESUME === 'deepseek-v4.1-flash')
  check('the row\'s own settings survive the pin', row.config.headroomTokens === 65536 && row.config.retainRatio === 0.16)
  check('pinning twice changes nothing', poserFiletResume(def) === 0)
  check('an empty target is refused, never written', poserFiletResume(preset(), '', 'x') === 0 && poserFiletResume(preset(), 'p', '') === 0)
  check('a preset without compaction yields nothing', poserFiletResume({ plugins: [{ id: 'tools' }] }) === 0)
  check('a definition full of holes does not throw', poserFiletResume({ plugins: [null, { config: [null, 3] }] }) === 0)
}

console.log('a custom ratio overrides the policy')
{
  const def = preset()
  appliquerRatio(def, 0.35)
  check('ratio 0.35 written', rangerCompaction(def)[0].config.thresholdRatio === 0.35)
}

console.log('headroom floor is written on both engines; retry cap only on 0.3')
{
  const modern = preset()
  const changedModern = appliquerPlancherCompaction(modern, undefined, { engineVersion: MODERN })
  const modernRow = rangerCompaction(modern)[0]
  check('0.4: one row updated', changedModern === 1)
  check('0.4: headroom lowered to HEADROOM_ECONOMIE', modernRow.config.headroomTokens === HEADROOM_ECONOMIE && HEADROOM_ECONOMIE === 24576)
  check('0.4: no compactionRetries key and config fits engine 0.4 keys', !('compactionRetries' in modernRow.config) && fitsModernConfig(modernRow.config), JSON.stringify(modernRow.config))
  check('0.4: retainRatio preserved', modernRow.config.retainRatio === 0.16)
  check('0.4: idempotent on second call', appliquerPlancherCompaction(modern, undefined, { engineVersion: MODERN }) === 0)
  modernRow.config.modelPolicies = [{ provider: 'offline', model: 'test', compactionRetries: 0 }]
  appliquerPlancherCompaction(modern, undefined, { engineVersion: MODERN })
  check('0.4: stale overrides are cleaned even without a model catalog', !Object.hasOwn(modernRow.config.modelPolicies[0], 'compactionRetries'))

  const def = preset()
  const changed = appliquerPlancherCompaction(def, undefined, { engineVersion: LEGACY })
  const row = rangerCompaction(def)[0]
  check('0.3: one row updated', changed === 1)
  check('0.3: headroom lowered from 65536 to HEADROOM_ECONOMIE', row.config.headroomTokens === HEADROOM_ECONOMIE && HEADROOM_ECONOMIE === 24576)
  check('0.3: compactionRetries set to 0', row.config.compactionRetries === RETRIES_COMPACTION && RETRIES_COMPACTION === 0)
  check('0.3: retainRatio preserved', row.config.retainRatio === 0.16)
  check('0.3: idempotent on second call', appliquerPlancherCompaction(def, undefined, { engineVersion: LEGACY }) === 0)

  const tight = preset()
  tight.plugins[0].config[0].config = { headroomTokens: 512, retainRatio: 0.16, compactionRetries: 0 }
  check('0.3: tighter per-preset headroom (512) is never raised', appliquerPlancherCompaction(tight, undefined, { engineVersion: LEGACY }) === 0 && tight.plugins[0].config[0].config.headroomTokens === 512)

  const stale = preset()
  stale.plugins[0].config[0].config = { headroomTokens: 512, retainRatio: 0.16, compactionRetries: 0 }
  check('0.4: stale compactionRetries is stripped without raising headroom',
    appliquerPlancherCompaction(stale, undefined, { engineVersion: MODERN }) === 1
    && stale.plugins[0].config[0].config.headroomTokens === 512
    && !('compactionRetries' in stale.plugins[0].config[0].config))
}

console.log('every definition of the live registry is covered')
{
  const ctx = registry({ standard: preset(), minimal: { plugins: [{ id: 'tools' }] }, cordis: preset() })
  const r = await poserEconomieContexte(ctx, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('two presets touched, two rows', r.rows === 2 && r.presets.length === 2, JSON.stringify(r))
  check('the ratio came back in the tally', r.ratio === RATIO_ECONOMIE)
  check('headroom and retries floored on both presets', r.planchers === 2, JSON.stringify(r))
  check('the preset without compaction is left alone', !r.presets.includes('minimal'))
  check('default preserves warm session KV cache (no summary pin unless KB_RESUME_PIN=1)', r.resumes === 0 && r.filetActif === false, JSON.stringify(r))
  check('0.4 boot writes no compactionRetries', ['standard', 'cordis'].every((id) => !('compactionRetries' in rangerCompaction(ctx.agentPresets.definitions.get(id).config)[0].config)))
}

console.log('the summary pin is opt-in via KB_RESUME_PIN=1')
{
  const previous = process.env.KB_RESUME_PIN
  process.env.KB_RESUME_PIN = '1'
  try {
    const r = await poserEconomieContexte(registry({ standard: preset() }), RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
    check('KB_RESUME_PIN=1 pins summary to the big-payload route', r.resumes === 1 && r.filetActif === true && r.providerResume === PROVIDER_RESUME && r.modeleResume === MODELE_RESUME)
    check('the ratio is still applied when the pin is on', r.rows === 1)
  } finally {
    if (previous === undefined) delete process.env.KB_RESUME_PIN
    else process.env.KB_RESUME_PIN = previous
  }
}

// Synthetic pressure check using the DSH 0.3 resolveCompactSpec formula, not a model benchmark.
{
  const def = preset()
  const margin = ({ thresholdRatio, headroomTokens, retainRatio }, reserved) => {
    const budget = 272000 - reserved
    return Math.floor(Math.min(272000 * thresholdRatio, budget - headroomTokens))
      - Math.floor(budget * retainRatio) - 72000 - 2406
  }
  const old = { ...rangerCompaction(def)[0].config, thresholdRatio: 0.2 }
  await poserEconomieContexte(registry({ standard: def }), RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  const current = rangerCompaction(def)[0].config
  check('a large fixed prefix no longer triggers another summary immediately',
    margin(old, 32000) < 0 && margin(current, 32000) === 50394)
  check('a larger output reservation still caps the threshold', margin(current, 128000) === 21978)
}
{
  const config = preset()
  config.plugins.push(preset().plugins[0])
  const entries = config.plugins[2].config.map(row => ({ id: 'other.' + row.id, options: { id: row.id } }))
  let writes = 0
  const tree = { entries: () => entries, update: async () => { writes++ } }
  await synchroniserPresetMonte({ config, generation: { mount: { tree } } })
  check('ambiguous group ids never overwrite another mounted policy', writes === 0)
}
console.log('eagerly mounted presets are synced in place, with the right engine shape')
{
  const def = preset()
  const updates = []
  const liveEntries = [
    { id: 'compaction.compaction-basic', options: { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { headroomTokens: 65536, retainRatio: 0.16 } } },
    { id: 'compaction.tool-result-pruner', options: { id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 8192 } } },
  ]
  const registration = {
    config: def,
    generation: {
      mount: {
        tree: {
          entries: () => liveEntries,
          update: async (id, patch) => {
            updates.push({ id, config: patch.config })
            const target = liveEntries.find((e) => e.id === id)
            if (target) target.options = { ...target.options, config: patch.config }
          },
        },
      },
    },
  }
  const ctx = { agentPresets: { definitions: new Map([['standard', registration]]) } }
  const r = await poserEconomieContexte(ctx, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('both live compaction and pruner entries synced', r.synchronises === 2 && updates.length === 2, JSON.stringify({ r, updates }))
  check('0.4 live compaction entry got ratio 0.6, headroom 24576, no legacy retries key',
    updates[0].id === 'compaction.compaction-basic'
    && updates[0].config.thresholdRatio === 0.6
    && updates[0].config.headroomTokens === 24576
    && !('compactionRetries' in updates[0].config)
    && fitsModernConfig(updates[0].config))
  check('live pruner entry got tightened ceiling', updates[1].id === 'compaction.tool-result-pruner' && updates[1].config.thresholdChars === PLAFOND_PRUNEUR.thresholdChars)
  check('second sync is a no-op', (await synchroniserPresetMonte(registration)) === 0)

  const legacyDef = preset()
  const legacyUpdates = []
  const legacyEntries = [
    { id: 'compaction.compaction-basic', options: { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { headroomTokens: 65536, retainRatio: 0.16 } } },
  ]
  const legacyRegistration = {
    config: legacyDef,
    generation: { mount: { tree: {
      entries: () => legacyEntries,
      update: async (id, patch) => { legacyUpdates.push({ id, config: patch.config }); legacyEntries[0].options = { ...legacyEntries[0].options, config: patch.config } },
    } } },
  }
  await poserEconomieContexte({ agentPresets: { definitions: new Map([['standard', legacyRegistration]]) } }, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: LEGACY })
  check('0.3 live sync still writes compactionRetries 0', legacyUpdates.length === 1 && legacyUpdates[0].config.compactionRetries === 0, JSON.stringify(legacyUpdates))
}

console.log('DSH 0.3 sync waits for an in-flight registration.ready before patching the live tree')
{
  const def = preset()
  const updates = []
  const liveEntries = [
    { id: 'compaction.compaction-basic', options: { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { headroomTokens: 65536 } } },
  ]
  const registration = { config: def }
  registration.ready = new Promise((resolve) => {
    setTimeout(() => {
      registration.generation = {
        mount: {
          tree: {
            entries: () => liveEntries,
            update: async (id, patch) => {
              updates.push({ id, config: patch.config })
              liveEntries[0].options = { ...liveEntries[0].options, config: patch.config }
            },
          },
        },
      }
      resolve()
    }, 15)
  })
  const r = await poserEconomieContexte({ agentPresets: { definitions: new Map([['standard', registration]]) } }, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('awaited registration.ready and synced live entry once generation existed', r.synchronises === 1 && updates.length === 1, JSON.stringify({ r, updates }))
}

console.log('boot-time model budget guard protects cramped and narrow-window models')
{
  const yaml = [
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      openai-codex:',
    '        models:',
    '          - id: gpt-6.3-astra',
    '            contextWindow: 272000',
    '            maxTokens: 128000',
    '      local-gpu:',
    '        models:',
    '          - id: hy4-flash',
    '            contextWindow: 65536',
    '            maxTokens: 8192',
    '      opencode-go:',
    '        models:',
    '          - id: deepseek-v4.1-flash',
    '            contextWindow: 1000000',
    '            maxTokens: 384000',
  ].join('\n')
  const parsed = extraireModelesProfil(yaml)
  check('extracted all three declared models from profile YAML', parsed.length === 3 && parsed[0].provider === 'openai-codex' && parsed[0].maxTokens === 128000, JSON.stringify(parsed))

  const policies = politiquesSecuriteModeles(parsed, undefined, { engineVersion: MODERN })
  const codex = policies.find((p) => p.provider === 'openai-codex' && p.model === 'gpt-6.3-astra')
  const local = policies.find((p) => p.provider === 'local-gpu' && p.model === 'hy4-flash')
  const roomy = policies.find((p) => p.provider === 'opencode-go' && p.model === 'deepseek-v4.1-flash')
  check('0.4: cramped 272k/128k route receives a safe preventive modelPolicy without legacy key',
    codex !== undefined && codex.headroomTokens <= 24576 && codex.retainRatio < codex.thresholdRatio && !('compactionRetries' in codex) && Object.keys(codex).every((k) => MODERN_KEYS.has(k)),
    JSON.stringify(codex))
  const legacyPolicies = politiquesSecuriteModeles(parsed, undefined, { engineVersion: LEGACY })
  const legacyCodex = legacyPolicies.find((p) => p.provider === 'openai-codex' && p.model === 'gpt-6.3-astra')
  check('0.3: preventive modelPolicy keeps compactionRetries 0', legacyCodex !== undefined && legacyCodex.compactionRetries === 0, JSON.stringify(legacyCodex))
  check('small 65k local model receives a tight headroom policy so it never fails resolveCompactSpec',
    local !== undefined && local.headroomTokens <= 8192 && (65536 - 8192 - local.headroomTokens) > 40000,
    JSON.stringify(local))
  check('roomy 1M route needs no override', roomy === undefined, JSON.stringify(roomy))

  const ctx = registry({ standard: preset() })
  const r = await poserEconomieContexte(ctx, RATIO_ECONOMIE, BUDGET_PRUNEUR, { patchText: yaml, engineVersion: MODERN })
  const row = rangerCompaction(ctx.agentPresets.definitions.get('standard').config)[0]
  check('poserEconomieContexte installs preventive modelPolicies from patchText',
    r.politiquesModeles === 1 && Array.isArray(row.config.modelPolicies) && row.config.modelPolicies.length === policies.length,
    JSON.stringify({ r, policies: row.config.modelPolicies }))
  check('0.4 boot modelPolicies and compaction row fit the 0.4 key set',
    fitsModernConfig(row.config) && row.config.modelPolicies.every((p) => !('compactionRetries' in p)),
    JSON.stringify(row.config))
  check('poserPolitiquesModeles is idempotent and preserves existing policies unless overwrite:true',
    poserPolitiquesModeles(ctx.agentPresets.definitions.get('standard').config, policies, { engineVersion: MODERN }) === 0)
}

for (const engineVersion of [LEGACY, MODERN, '0.4.0-rc.1']) {
  const ctx = registry({ standard: preset() })
  const models = [4096, 32768].map(contextWindow => ({ provider: 'local', model: String(contextWindow), contextWindow }))
  await poserEconomieContexte(ctx, RATIO_ECONOMIE, BUDGET_PRUNEUR, { models, engineVersion })
  const [tiny, large] = rangerCompaction(ctx.agentPresets.definitions.get('standard').config)[0].config.modelPolicies
  check(`${engineVersion} preventive policy fits a 4K model with unspecified output`,
    tiny.maxTokens === 1024 && (engineVersion === '0.4.0-rc.1'
      ? tiny.minSummaryTokens === 768 : !('minSummaryTokens' in tiny)))
  check(`${engineVersion} leaves the 32K summary minimum alone`, !('minSummaryTokens' in large))
}

console.log('the seam never takes the boot down')
{
  const r = await poserEconomieContexte({}, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('missing registry yields a reason, not a throw', r.rows === 0 && typeof r.raison === 'string')
  const broken = { agentPresets: { definitions: { keys() { throw new Error('nope') } } } }
  const r2 = await poserEconomieContexte(broken, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('an unreadable registry is survivable', r2.rows === 0 && r2.presets.length === 0, JSON.stringify(r2))
}

console.log('the pruner is mounted where the preset lacks one')
{
  // `minimal` as the engine ships it: the group exists, the pruner does not, and the isolate list only names compaction.
  const minimal = () => ({
    id: 'minimal', name: 'Minimal', order: 1,
    plugins: [
      {
        id: 'compaction', name: 'cordis:group', group: true,
        isolate: { compaction: true },
        config: [
          { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
          { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
        ],
      },
      { id: 'delegation', name: 'cordis:group', group: true, config: [{ id: 'subagent' }] },
    ],
  })

  const groups = rangerGroupesCompaction(minimal())
  check('one group carries the compaction row', groups.length === 1 && groups[0].id === 'compaction')
  check('the delegation group is not mistaken for it', groups.every((g) => g.id !== 'delegation'))

  const def = minimal()
  const mounted = poserPruneur(def)
  const group = def.plugins[0]
  check('one row mounted', mounted === 1)
  check('inside the compaction group, next to compaction-basic',
    group.config.length === 3 && group.config[2].id === ID_PRUNEUR
    && group.config[0].id === 'compaction-basic')
  check('the row names the engine package', group.config[2].name === NOM_PRUNEUR)
  check('the budget is the measured one',
    group.config[2].config.thresholdChars === BUDGET_PRUNEUR.thresholdChars
    && group.config[2].config.thresholdChars === 2000
    && group.config[2].config.headChars + group.config[2].config.tailChars < 2000)
  check('the isolate list admits the pruner service', group.isolate.toolResultPruner === true)
  check('commander-compact is untouched', group.config[1].id === 'command-compact')

  check('mounting twice adds nothing', poserPruneur(def) === 0 && group.config.length === 3)
  check('a preset without any compaction is left alone', poserPruneur({ plugins: [{ id: 'tools' }] }) === 0)
  const bare = { plugins: [{ id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' }] }
  check('a compaction row outside a group is skipped, not forced', poserPruneur(bare) === 0)
  check('a definition full of holes does not throw', poserPruneur({ plugins: [null, { config: [null, 3] }] }) === 0)
}

console.log('a preset that already trims keeps its own budget')
{
  const def = preset()
  const before = JSON.stringify(def)
  const mounted = poserPruneur(def)
  check('nothing mounted', mounted === 0)
  check('the preset is byte-identical', JSON.stringify(def) === before)
  check('the engine default survives', def.plugins[0].config[1].config.thresholdChars === 8192)
}

console.log('the boot tally reports both halves')
{
  const ctx = registry({ standard: preset(), minimal: { plugins: [
    { id: 'compaction', name: 'cordis:group', group: true, isolate: { compaction: true },
      config: [{ id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' }] },
  ] } })
  const r = await poserEconomieContexte(ctx, RATIO_ECONOMIE, BUDGET_PRUNEUR, { engineVersion: MODERN })
  check('both presets got the ratio', r.rows === 2 && r.presets.length === 2, JSON.stringify(r))
  check('only the bare preset got a pruner', r.pruneurs === 1 && r.presetsPruneur.length === 1
    && r.presetsPruneur[0] === 'minimal', JSON.stringify(r))
  check('the 8192 pruner on standard was tightened to ceiling', r.resserres === 1 && r.presetsResserres[0] === 'standard', JSON.stringify(r))
}

console.log('oversized pruner budgets are tightened, tighter ones stay intact')
{
  const std = preset()
  check('tightens 8192 to PLAFOND_PRUNEUR', resserrerPruneur(std) === 1 && std.plugins[0].config[1].config.thresholdChars === PLAFOND_PRUNEUR.thresholdChars)
  check('idempotent on second call', resserrerPruneur(std) === 0)
  const tight = preset()
  tight.plugins[0].config[1].config = { thresholdChars: 2000, headChars: 800, tailChars: 300 }
  check('leaves tighter preset (2000) untouched', resserrerPruneur(tight) === 0 && tight.plugins[0].config[1].config.thresholdChars === 2000)
}

console.log(failed === 0 ? '\nall green' : '\n' + failed + ' red')
process.exit(failed === 0 ? 0 : 1)
