// Self-healing compaction watchdog tests: thrashing detection, root-cause diagnosis,
// progressive rescue policies, cooldown/escalation caps, and live DSH 0.3 preset hot-sync.
//   node packages/kybernos-plugin/test-compaction-watchdog.mjs
import {
  RESCUE_LEVELS, WATCHDOG_ENV, applyRescuePolicy, buildRescuePolicy,
  createCompactionWatchdog, detectThrashing, diagnosePressure, mountCompactionWatchdog,
} from './compaction-watchdog.mjs'
import { rangerCompaction } from './economie-contexte.mjs'

let failed = 0
const check = (name, ok, detail) => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (ok || detail === undefined ? '' : '  — ' + detail))
  if (!ok) failed += 1
}

const makePreset = () => ({
  id: 'standard', name: 'Standard', order: 0,
  plugins: [
    {
      id: 'compaction', name: 'cordis:group', group: true,
      isolate: { compaction: true, toolResultPruner: true },
      config: [
        { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { thresholdRatio: 0.6, headroomTokens: 24576, retainRatio: 0.16, compactionRetries: 0 } },
        { id: 'tool-result-pruner', name: '@deepseek-ai/dsh-compaction-tool-result-pruner', config: { thresholdChars: 3000, headChars: 1200, tailChars: 400 } },
      ],
    },
  ],
})

const bigTools = (n) => Array.from({ length: n }, (_, i) => ({
  name: 'tool_' + i,
  description: 'x'.repeat(1000),
}))

console.log('rescue policies satisfy DSH compaction-basic invariants')
{
  const p1 = buildRescuePolicy({ provider: 'openai-codex', model: 'gpt-6.3-astra' }, 1)
  const p2 = buildRescuePolicy({ provider: 'openai-codex', model: 'gpt-6.3-astra' }, 2)
  check('level 1 is valid and strictly keeps retainRatio < thresholdRatio',
    p1 !== null && p1.provider === 'openai-codex' && p1.model === 'gpt-6.3-astra'
    && p1.headroomTokens === RESCUE_LEVELS[0].headroomTokens
    && p1.retainRatio > 0 && p1.retainRatio < p1.thresholdRatio
    && p1.maxTokens >= 1 && p1.compactionRetries === 0)
  check('level 2 widens further than level 1',
    p2 !== null && p2.headroomTokens < p1.headroomTokens && p2.retainRatio < p1.retainRatio && p2.thresholdRatio > p1.thresholdRatio)
  check('empty route yields null', buildRescuePolicy({ provider: '', model: 'x' }, 1) === null)
}

console.log('diagnosePressure pinpoints concrete root causes')
{
  const causes = diagnosePressure({ toolsCount: 219, toolsTokens: 60100, systemTokens: 13400, maxTokens: 128000 })
  check('flags tool-schema bloat, large system prompt, and large output reservation',
    causes.some((c) => c.startsWith('tool-schema-bloat'))
    && causes.some((c) => c.startsWith('large-system-prompt'))
    && causes.some((c) => c.startsWith('large-output-reservation')),
    JSON.stringify(causes))
  const fallback = diagnosePressure({ toolsCount: 40, toolsTokens: 8000, systemTokens: 4000, maxTokens: 16384 })
  check('falls back to narrow-effective-budget when no single cause dominates', fallback.length === 1 && fallback[0] === 'narrow-effective-budget')
}

console.log('detects micro-compaction loop (2 consecutive summaries of <= 2 items)')
{
  let clock = 1_000_000
  const healed = []
  const wd = createCompactionWatchdog({ now: () => clock, onHeal: (inc) => healed.push(inc) })
  wd.ingest('s1', { type: 'request/header', data: { header: { config: { provider: 'openai-codex', model: 'gpt-6.3-astra', maxTokens: 128000 }, tools: bigTools(150) } } })
  wd.ingest('s1', { type: 'compaction/summary', data: { shadowedSeqs: [101], shadowedTokenCount: 2406 } })
  check('single micro-compaction does not trigger heal', healed.length === 0)
  clock += 5000
  const inc = wd.ingest('s1', { type: 'compaction/summary', data: { shadowedSeqs: [105], shadowedTokenCount: 2210 } })
  check('second consecutive micro-compaction triggers level-1 self-heal',
    inc !== null && healed.length === 1 && inc.trigger === 'micro-compaction-loop' && inc.level === 1 && inc.route === 'openai-codex/gpt-6.3-astra',
    JSON.stringify(inc))
  check('incident carries concrete causes and fixed prefix estimate',
    inc.causes.some((c) => c.startsWith('tool-schema-bloat')) && inc.causes.some((c) => c.startsWith('large-output-reservation')) && inc.toolsCount === 150)
}

console.log('detects shrink-failure loop and respects cooldown + level-2 escalation ceiling')
{
  let clock = 2_000_000
  const healed = []
  const wd = createCompactionWatchdog({ now: () => clock, cooldownMs: 60_000, onHeal: (inc) => healed.push(inc) })
  wd.ingest('s2', { type: 'request/header', data: { header: { config: { provider: 'kimi', model: 'k3.1-pro', maxTokens: 32768 }, tools: [] } } })
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2727 >= 2727)' } })
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2727 >= 2727)' } })
  check('two shrink errors trigger level-1 heal', healed.length === 1 && healed[0].trigger === 'shrink-failure-loop' && healed[0].level === 1)

  // Inside cooldown: must NOT escalate yet.
  clock += 10_000
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  check('cooldown blocks premature escalation', healed.length === 1)

  // After cooldown: escalates to level 2.
  clock += 65_000
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  check('after cooldown, escalates to level 2', healed.length === 2 && healed[1].level === 2)

  // Level 2 is the ceiling: further failures never loop.
  clock += 120_000
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  wd.ingest('s2', { type: 'compaction/end', data: { error: 'summary is not smaller than the shadowed content (2500 >= 2500)' } })
  check('hard ceiling at level 2 prevents infinite self-heal loops', healed.length === 2)
}

console.log('detects rapid-compaction-loop (3 starts within <= 2 turns) and ignores normal pace')
{
  let clock = 3_000_000
  const healed = []
  const wd = createCompactionWatchdog({ now: () => clock, onHeal: (inc) => healed.push(inc) })
  wd.ingest('s3', { type: 'request/header', data: { header: { config: { provider: 'openai-codex', model: 'gpt-6.3-astra' }, tools: [] } } })
  // Normal pace across 6 turns: no heal.
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 1 } })
  clock += 20_000
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 4 } })
  clock += 20_000
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 8 } })
  check('compactions spread across >2 turns do not trigger rapid loop', healed.length === 0)

  // Rapid burst in turns 10-11: triggers heal.
  clock += 5_000
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 10 } })
  clock += 5_000
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 10 } })
  clock += 5_000
  wd.ingest('s3', { type: 'compaction/start', data: { turn: 11 } })
  check('3 starts within 2 turns trigger rapid-compaction-loop', healed.length === 1 && healed[0].trigger === 'rapid-compaction-loop')
}

console.log('applyRescuePolicy updates preset config and hot-syncs live DSH 0.3 tree')
{
  const def = makePreset()
  const updates = []
  const liveEntries = [
    { id: 'compaction.compaction-basic', options: { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { ...def.plugins[0].config[0].config } } },
  ]
  const registration = {
    config: def,
    ready: Promise.resolve(),
    generation: {
      mount: {
        tree: {
          entries: () => liveEntries,
          update: async (id, patch) => {
            updates.push({ id, config: patch.config })
            liveEntries[0].options = { ...liveEntries[0].options, config: patch.config }
          },
        },
      },
    },
  }
  const presets = { definitions: new Map([['standard', registration]]) }
  const policy = buildRescuePolicy({ provider: 'openai-codex', model: 'gpt-6.3-astra' }, 1)
  const res = await applyRescuePolicy(presets, policy)
  const row = rangerCompaction(def)[0]
  check('preset definition updated and live tree hot-synced', res.presets === 1 && res.synced === 1 && updates.length === 1, JSON.stringify(res))
  check('live compaction-basic received the rescue modelPolicy',
    Array.isArray(updates[0].config.modelPolicies)
    && updates[0].config.modelPolicies.length === 1
    && updates[0].config.modelPolicies[0].headroomTokens === RESCUE_LEVELS[0].headroomTokens
    && row.config.modelPolicies[0].model === 'gpt-6.3-astra')
}

{
  const def = makePreset()
  const policy = buildRescuePolicy({ provider: 'local', model: 'small' }, 1)
  const row = rangerCompaction(def)[0]
  row.config.modelPolicies = [{ ...policy, headroomTokens: 2048, thresholdRatio: 0.4 }]
  const presets = { definitions: new Map([['standard', { config: def }]]) }
  await applyRescuePolicy(presets, policy)
  check('rescue preserves positive pressure for a 16k route with 8k reserved',
    row.config.modelPolicies[0].headroomTokens === 2048 && row.config.modelPolicies[0].thresholdRatio === policy.thresholdRatio)
}

console.log('mountCompactionWatchdog hooks session/event, heals live presets, and respects opt-out')
{
  const off = mountCompactionWatchdog({ on: () => {} }, { env: { [WATCHDOG_ENV]: '0' } })
  check('KB_COMPACTION_WATCHDOG=0 disables mounting', off.active === false && off.snapshot().active === false)

  const listeners = []
  const logs = []
  const def = makePreset()
  const updates = []
  const liveEntries = [
    { id: 'compaction.compaction-basic', options: { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', config: { ...def.plugins[0].config[0].config } } },
  ]
  const fakePresets = {
    definitions: new Map([['standard', {
      config: def,
      ready: Promise.resolve(),
      generation: { mount: { tree: { entries: () => liveEntries, update: async (id, patch) => { updates.push({ id, config: patch.config }); liveEntries[0].options = { ...liveEntries[0].options, config: patch.config } } } } },
    }]]),
  }
  const fakeCtx = { on: (name, fn) => listeners.push({ name, fn }) }
  const handle = mountCompactionWatchdog(fakeCtx, { getPresets: () => fakePresets, env: {}, log: (m) => logs.push(m) })
  check('subscribed to session/event', handle.active === true && listeners.length === 1 && listeners[0].name === 'session/event')
  const emit = (ev) => listeners[0].fn({ id: 'sess-live' }, ev)
  emit({ type: 'request/header', data: { header: { config: { provider: 'openai-codex', model: 'gpt-6.3-astra', maxTokens: 128000 }, tools: bigTools(130) } } })
  emit({ type: 'compaction/summary', data: { shadowedSeqs: [10], shadowedTokenCount: 2400 } })
  emit({ type: 'compaction/summary', data: { shadowedSeqs: [14], shadowedTokenCount: 2300 } })
  await new Promise((r) => setTimeout(r, 20))
  const snap = handle.snapshot()
  check('end-to-end self-heal updated live tree and logged diagnostic',
    updates.length === 1 && logs.length === 1 && logs[0].includes('self-healed openai-codex/gpt-6.3-astra')
    && snap.incidents.length === 1 && snap.healedRoutes['openai-codex/gpt-6.3-astra']?.level === 1,
    JSON.stringify({ updates: updates.length, logs, snap }))
}

void detectThrashing
console.log(failed === 0 ? '\nall green' : '\n' + failed + ' red')
process.exit(failed === 0 ? 0 : 1)
