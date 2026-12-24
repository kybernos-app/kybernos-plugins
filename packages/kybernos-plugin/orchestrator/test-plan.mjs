// node packages/kybernos-plugin/orchestrator/test-plan.mjs — synthetic unit tests for compilePlan (plan.mjs).
import { compilePlan, PlanError, TOPOLOGIES, MODES } from './plan.mjs'

let ok = 0
let ko = 0
const t = (name, cond) => { if (cond) { ok += 1; console.log('  ✓ ' + name) } else { ko += 1; console.log('  ✗ ' + name) } }
const throwsPlan = (fn, pattern) => {
  try { fn() } catch (error) {
    return error instanceof PlanError && (pattern === undefined || pattern.test(error.message))
  }
  return false
}

// All fixtures below are invented: no team file, profile, network or model is read.
const roles = () => [
  { id: 'writer', kind: 'writer', provider: 'synthetic-provider', model: 'model-writer', prompt: 'Write a synthetic note.', fallback: 'model-backup', tools: ['planner'], needs: { modality: 'text', tier: 'fast' } },
  { id: 'reviewer', kind: 'reviewer', provider: 'synthetic-provider', model: 'model-reviewer', prompt: 'Review the synthetic note.' },
]
const baseTeam = () => ({
  id: 'synthetic-team',
  specVersion: '2',
  topology: 'pipeline',
  roles: roles(),
  stages: [
    { id: 'draft', roles: ['writer'] },
    { id: 'review', roles: ['reviewer'], inputs: ['draft'] },
  ],
})
const withStages = (topology, stages) => ({ ...baseTeam(), topology, stages })
const withStage = (stage, topology = 'pipeline') => withStages(topology, [stage])

console.log('\ndefaults, metadata and immutability')
{
  const input = baseTeam()
  input.mission = 'Explain synthetic data.'
  input.skills = ['synthetic-skill']
  input.budget = { total: 20, currency: 'EUR', meta: { days: [1, 2] } }
  input.elucidation = 'brief'
  input.customTop = { list: ['x'] }
  input.stages[0].gate = true
  input.stages[0].cap = 3
  input.stages[0].customStage = { notes: ['keep'] }
  input.roles[0].customRole = { flag: true }
  const plan = compilePlan(input)

  t('returns a plan with the same id, specVersion and topology', plan.id === 'synthetic-team' && plan.specVersion === '2' && plan.topology === 'pipeline')
  t('roles and stages stay arrays in authored order', Array.isArray(plan.roles) && Array.isArray(plan.stages) && plan.roles.map((r) => r.id).join(',') === 'writer,reviewer' && plan.stages.map((s) => s.id).join(',') === 'draft,review')
  t('missing inputs become [] and missing mode becomes once', Array.isArray(plan.stages[0].inputs) && plan.stages[0].inputs.length === 0 && plan.stages[0].mode === 'once' && plan.stages[1].mode === 'once')
  t('inputs already present are kept', plan.stages[1].inputs.length === 1 && plan.stages[1].inputs[0] === 'draft')
  t('absent optional stage fields are normalized', plan.stages[0].maxRounds === null && plan.stages[0].adversarial === false && plan.stages[0].when === '' && plan.stages[0].until === '' && plan.stages[0].loopBack === '')
  t('stage metadata is preserved (gate, cap, unknown)', plan.stages[0].gate === true && plan.stages[0].cap === 3 && plan.stages[0].customStage.notes[0] === 'keep' && plan.stages[1].gate === undefined)
  t('role metadata is preserved', plan.roles[0].provider === 'synthetic-provider' && plan.roles[0].model === 'model-writer' && plan.roles[0].prompt === 'Write a synthetic note.' && plan.roles[0].fallback === 'model-backup' && plan.roles[0].kind === 'writer' && plan.roles[0].tools[0] === 'planner' && plan.roles[0].needs.modality === 'text' && plan.roles[0].customRole.flag === true)
  t('top-level metadata is preserved', plan.mission === 'Explain synthetic data.' && plan.skills[0] === 'synthetic-skill' && plan.budget.total === 20 && plan.budget.meta.days[1] === 2 && plan.elucidation === 'brief' && plan.customTop.list[0] === 'x')
  t('roles and stages are fresh copies', plan.roles !== input.roles && plan.stages !== input.stages && plan.stages[0] !== input.stages[0] && plan.stages[0].roles !== input.stages[0].roles && plan.stages[1].inputs !== input.stages[1].inputs && plan.roles[0] !== input.roles[0] && plan.roles[0].tools !== input.roles[0].tools && plan.budget !== input.budget && plan.budget.meta !== input.budget.meta)
  t('compiling does not mutate or freeze the input', !Object.hasOwn(input.stages[0], 'mode') && !Object.hasOwn(input.stages[0], 'inputs') && !Object.isFrozen(input) && !Object.isFrozen(input.stages) && !Object.isFrozen(input.stages[0]) && !Object.isFrozen(input.budget))
  t('the plan is frozen all the way down', Object.isFrozen(plan) && Object.isFrozen(plan.roles) && Object.isFrozen(plan.stages) && Object.isFrozen(plan.stages[0]) && Object.isFrozen(plan.stages[0].roles) && Object.isFrozen(plan.stages[0].inputs) && Object.isFrozen(plan.stages[0].customStage) && Object.isFrozen(plan.stages[0].customStage.notes) && Object.isFrozen(plan.roles[0]) && Object.isFrozen(plan.roles[0].tools) && Object.isFrozen(plan.roles[0].needs) && Object.isFrozen(plan.budget) && Object.isFrozen(plan.budget.meta.days) && Object.isFrozen(plan.customTop))
  let threw = false
  try { plan.stages.push({}) } catch (error) { threw = error instanceof TypeError }
  t('mutating a compiled array throws in strict mode', threw)
  threw = false
  try { plan.stages[0].when = 'changed' } catch (error) { threw = error instanceof TypeError }
  t('mutating a compiled stage throws in strict mode', threw)
  threw = false
  try { plan.roles[0].needs.tier = 'slow' } catch (error) { threw = error instanceof TypeError }
  t('mutating compiled nested metadata throws', threw)
  input.budget.meta.days[1] = 99
  input.stages[0].customStage.notes.push('late')
  input.roles[0].needs.tier = 'slow'
  t('later writes through the input cannot reach the plan', plan.budget.meta.days[1] === 2 && plan.stages[0].customStage.notes.length === 1 && plan.roles[0].needs.tier === 'fast')
}
{
  const input = baseTeam()
  input.specVersion = null
  input.stages[0].mode = null
  input.stages[0].inputs = null
  input.roles[0].provider = null
  input.roles[0].model = null
  input.roles[0].prompt = null
  const plan = compilePlan(input)
  t('null parser placeholders for mode/inputs become defaults; role nulls are preserved', plan.specVersion === null && plan.stages[0].mode === 'once' && plan.stages[0].inputs.length === 0 && plan.roles[0].provider === null && plan.roles[0].model === null && plan.roles[0].prompt === null)
}

console.log('\nfive shapes')
{
  t('exposes the five topologies and three modes', TOPOLOGIES.join(',') === 'pool,pipeline,adversarial,mapreduce,loop' && MODES.join(',') === 'once,forEach,untilConverged')
  const pool = withStages('pool', [{ id: 'think', roles: ['writer'] }, { id: 'check', roles: ['reviewer'] }])
  const pp = compilePlan(pool)
  t('pool shape compiles without dependencies', pp.topology === 'pool' && pp.stages.every((s) => s.inputs.length === 0))
  const pl = compilePlan(baseTeam())
  t('pipeline shape keeps upstream edges', pl.topology === 'pipeline' && pl.stages[1].inputs[0] === 'draft')
  const adv = withStages('adversarial', [
    { id: 'produce', roles: ['writer'] },
    { id: 'refute', roles: ['reviewer'], inputs: ['produce'], adversarial: true },
    { id: 'decide', roles: ['writer'], inputs: ['produce', 'refute'] },
  ])
  const ad = compilePlan(adv)
  t('adversarial shape compiles when refutation follows its input', ad.topology === 'adversarial' && ad.stages[1].adversarial === true && ad.stages[1].inputs[0] === 'produce')
  const mr = withStages('mapreduce', [
    { id: 'inventory', roles: ['writer'] },
    { id: 'process', roles: ['writer'], inputs: ['inventory'], mode: 'forEach' },
    { id: 'reduce', roles: ['reviewer'], inputs: ['process'], mode: 'once' },
  ])
  const mp = compilePlan(mr)
  t('mapreduce shape compiles with forEach and reduction', mp.topology === 'mapreduce' && mp.stages[1].mode === 'forEach' && mp.stages[2].inputs[0] === 'process')
  const lp = withStages('loop', [
    { id: 'draft', roles: ['writer'] },
    { id: 'critique', roles: ['reviewer'], inputs: ['draft'] },
    { id: 'revise', roles: ['writer'], inputs: ['draft', 'critique'], mode: 'untilConverged', maxRounds: 3, until: 'the reviewer approves', loopBack: 'draft' },
    { id: 'ship', roles: ['reviewer'], inputs: ['revise'] },
  ])
  const lo = compilePlan(lp)
  const revise = lo.stages[2]
  t('loop shape compiles with bounded untilConverged, until and explicit loopBack', lo.topology === 'loop' && revise.mode === 'untilConverged' && revise.maxRounds === 3 && revise.until === 'the reviewer approves' && revise.loopBack === 'draft')
  const self = compilePlan(withStage({ id: 'polish', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, until: 'done' }, 'loop'))
  t('a loop without loopBack defaults to its own stage id', self.stages[0].loopBack === 'polish' && self.stages[0].until === 'done')
  const selfExplicit = compilePlan(withStage({ id: 'polish', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, loopBack: 'polish' }, 'loop'))
  t('an explicit self loopBack is accepted', selfExplicit.stages[0].loopBack === 'polish')
}

console.log('\nids, roles and shape mismatches')
{
  t('rejects non-object teams', throwsPlan(() => compilePlan(null)) && throwsPlan(() => compilePlan([])) && throwsPlan(() => compilePlan('team')))
  t('rejects missing, non-string or malformed team ids', throwsPlan(() => { const x = baseTeam(); delete x.id; compilePlan(x) }) && throwsPlan(() => compilePlan({ ...baseTeam(), id: 7 }), /team\.id/) && throwsPlan(() => compilePlan({ ...baseTeam(), id: 'Team_One' }), /team\.id/) && throwsPlan(() => compilePlan({ ...baseTeam(), id: 'a'.repeat(49) }), /team\.id/))
  t('rejects invalid, missing or non-string topology', throwsPlan(() => compilePlan({ ...baseTeam(), topology: 'mesh' }), /topology/) && throwsPlan(() => { const x = baseTeam(); delete x.topology; compilePlan(x) }, /topology/) && throwsPlan(() => compilePlan({ ...baseTeam(), topology: 1 }), /topology/))
  const versions = [1, 2, '1', '2'].map((specVersion) => compilePlan({ ...baseTeam(), specVersion }).specVersion)
  t('accepts specVersion 1, 2, "1" and "2" as written', versions.join(',') === '1,2,1,2')
  t('rejects any other explicit specVersion without coercion', [0, 3, 2.5, '3', '2.0', 'v2', true, {}].every((specVersion) => throwsPlan(() => compilePlan({ ...baseTeam(), specVersion }), /specVersion/)))
  const noVersion = baseTeam()
  delete noVersion.specVersion
  t('a missing specVersion stays absent', !Object.hasOwn(compilePlan(noVersion), 'specVersion'))
  t('pool rejects any input edge', throwsPlan(() => compilePlan({ ...baseTeam(), topology: 'pool' }), /pool/))
  t('adversarial topology requires an adversarial stage', throwsPlan(() => compilePlan({ ...baseTeam(), topology: 'adversarial' }), /adversarial/))
  t('mapreduce topology requires a forEach stage', throwsPlan(() => compilePlan({ ...baseTeam(), topology: 'mapreduce' }), /mapreduce/))
  t('loop topology requires an untilConverged stage', throwsPlan(() => compilePlan({ ...baseTeam(), topology: 'loop' }), /loop/))
  t('adversarial stage needs an input', throwsPlan(() => compilePlan(withStage({ id: 'refute', roles: ['reviewer'], adversarial: true })), /adversarial stage needs/))
  t('adversarial stage must come after its target', throwsPlan(() => compilePlan(withStages('pipeline', [
    { id: 'refute', roles: ['reviewer'], inputs: ['produce'], adversarial: true },
    { id: 'produce', roles: ['writer'] },
  ])), /adversarial stage must come after/))
  t('adversarial stage must come after every input', throwsPlan(() => compilePlan(withStages('pipeline', [
    { id: 'produce', roles: ['writer'] },
    { id: 'refute', roles: ['reviewer'], inputs: ['produce', 'tail'], adversarial: true },
    { id: 'tail', roles: ['writer'] },
  ])), /adversarial stage must come after/))
  t('forEach stage needs an input source', throwsPlan(() => compilePlan(withStage({ id: 'each', roles: ['writer'], mode: 'forEach' })), /forEach stage needs/))

  t('rejects missing, non-array or empty roles', throwsPlan(() => { const x = baseTeam(); delete x.roles; compilePlan(x) }, /roles/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: {} }), /roles/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [] }), /roles/))
  t('rejects non-object roles', throwsPlan(() => compilePlan({ ...baseTeam(), roles: [null] }), /role object/))
  t('rejects missing or malformed role ids', throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ provider: 'p' }] }), /role id/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: '' }] }), /role id/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 5 }] }), /role id/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'bad id' }] }), /role id/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'a'.repeat(65) }] }), /role id/))
  t('rejects duplicate role ids', throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer' }, { id: 'writer' }] }), /used twice/))
  t('rejects bad known role metadata types', throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer', provider: 7 }] }), /provider/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer', prompt: false }] }), /prompt/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer', tools: 'planner' }] }), /tools/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer', tools: [''] }] }), /tools/) && throwsPlan(() => compilePlan({ ...baseTeam(), roles: [{ id: 'writer', needs: [] }] }), /needs/))

  t('rejects non-array, empty or oversized stage lists', throwsPlan(() => { const x = baseTeam(); delete x.stages; compilePlan(x) }, /stages/) && throwsPlan(() => compilePlan({ ...baseTeam(), stages: {} }), /stages/) && throwsPlan(() => compilePlan({ ...baseTeam(), stages: [] }), /stages/) && throwsPlan(() => compilePlan(withStages('pipeline', Array.from({ length: 25 }, (_, i) => ({ id: `s-${i}`, roles: ['writer'] })))), /at most 24/))
  const s24 = Array.from({ length: 24 }, (_, i) => ({ id: `s-${i}`, roles: ['writer'] }))
  t('accepts exactly 24 stages', compilePlan(withStages('pipeline', s24)).stages.length === 24)
  t('rejects non-object stages', throwsPlan(() => compilePlan(withStages('pipeline', [null])), /stage object/))
  t('rejects missing or malformed stage ids',
    throwsPlan(() => compilePlan(withStage({ roles: ['writer'] })), /stages\[0\]\.id/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'Draft', roles: ['writer'] })), /stages\[0\]\.id/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'bad_id', roles: ['writer'] })), /stages\[0\]\.id/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a'.repeat(49), roles: ['writer'] })), /stages\[0\]\.id/))
  t('rejects duplicate stage ids', throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'same', roles: ['writer'] }, { id: 'same', roles: ['writer'] }])), /used twice/))
  t('rejects bad stage roles',
    throwsPlan(() => compilePlan(withStage({ id: 'a' })), /roles/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: 'writer' })), /roles/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: [] })), /at least one role/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['ghost'] })), /unknown role/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer', 'writer'] })), /listed twice/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: [1] })), /role id string/))
  t('rejects bad modes without coercion',
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], mode: 'parallel' })), /mode/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], mode: 1 })), /mode/) &&
    throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], mode: {} })), /mode/))
  t('treats null mode as missing and defaults to once', compilePlan(withStage({ id: 'a', roles: ['writer'], mode: null })).stages[0].mode === 'once')
  t('allows forEach on a pipeline when it has an input', compilePlan(withStages('pipeline', [{ id: 'src', roles: ['writer'] }, { id: 'each', roles: ['reviewer'], inputs: ['src'], mode: 'forEach' }])).stages[1].mode === 'forEach')
}

console.log('\ninputs graph')
{
  const cyclic = withStages('pipeline', [
    { id: 'a', roles: ['writer'], inputs: ['c'] },
    { id: 'b', roles: ['writer'], inputs: ['a'] },
    { id: 'c', roles: ['writer'], inputs: ['b'] },
  ])
  t('rejects a cycle in inputs', throwsPlan(() => compilePlan(cyclic), /cycle/))
  const two = withStages('pipeline', [
    { id: 'a', roles: ['writer'], inputs: ['b'] },
    { id: 'b', roles: ['writer'], inputs: ['a'] },
  ])
  t('rejects a two-stage cycle', throwsPlan(() => compilePlan(two), /cycle/))
  const forward = withStages('pipeline', [
    { id: 'later', roles: ['writer'], inputs: ['earlier'] },
    { id: 'earlier', roles: ['writer'] },
  ])
  const fp = compilePlan(forward)
  t('accepts an acyclic forward reference without reordering', fp.stages[0].id === 'later' && fp.stages[0].inputs[0] === 'earlier')
  t('rejects self input', throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'], inputs: ['a'] }])), /itself/))
  t('rejects unknown input', throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'], inputs: ['ghost'] }])), /not a stage/))
  t('rejects duplicate inputs', throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'] }, { id: 'b', roles: ['writer'], inputs: ['a', 'a'] }])), /listed twice/))
  t('rejects non-array or non-string inputs', throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'], inputs: 'b' }]))) && throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'], inputs: [1] }]))))
}

console.log('\nbounds, loopBack and until')
{
  const looped = (maxRounds, extra = {}) => withStage({ id: 'spin', roles: ['writer'], mode: 'untilConverged', maxRounds, ...extra })
  t('loop bounds 1 and 50 are accepted', compilePlan(looped(1)).stages[0].maxRounds === 1 && compilePlan(looped(50)).stages[0].maxRounds === 50)
  t('loop bounds 0, 51, fractional and non-number are rejected', [0, 51, 2.5, '3', true, NaN, Infinity, null, undefined].every((value) => throwsPlan(() => compilePlan(looped(value)), /maxRounds/)))
  t('maxRounds on a non-loop stage is rejected', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], maxRounds: 2 })), /maxRounds/) && throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'src', roles: ['writer'] }, { id: 'each', roles: ['writer'], inputs: ['src'], mode: 'forEach', maxRounds: 2 }])), /maxRounds/))
  t('non-loop stage with null maxRounds is accepted', compilePlan(withStage({ id: 'a', roles: ['writer'], maxRounds: null })).stages[0].maxRounds === null)
  t('until or loopBack on a non-loop stage is rejected', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], until: 'done' })), /until/) && throwsPlan(() => compilePlan(withStages('pipeline', [{ id: 'a', roles: ['writer'] }, { id: 'b', roles: ['writer'], inputs: ['a'], loopBack: 'a' }])), /loopBack/))
  t('until and loopBack types are strict', throwsPlan(() => compilePlan(looped(2, { until: 7 })), /until/) && throwsPlan(() => compilePlan(looped(2, { loopBack: 7 })), /loopBack/))
  t('loopBack must name a stage', throwsPlan(() => compilePlan(looped(2, { loopBack: 'ghost' })), /loopBack/))
  t('loopBack cannot target a later stage', throwsPlan(() => compilePlan(withStages('loop', [
    { id: 'spin', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, loopBack: 'later' },
    { id: 'later', roles: ['writer'] },
  ])), /loopBack/))
}

console.log('\nconditions and else siblings')
{
  const long = 'x'.repeat(81)
  t('rejects conditions over 80 characters', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], when: long })), /80/) && throwsPlan(() => compilePlan(withStage({ id: 'spin', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, until: long })), /80/))
  t('rejects multiline, control and # conditions', ['a\nb', 'a\u0000b', 'a#b'].every((when) => throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], when })), /when/)))
  t('rejects non-string conditions', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], when: 5 })), /when/) && throwsPlan(() => compilePlan(withStage({ id: 'spin', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, until: false })), /until/))
  t('rejects outer whitespace instead of trimming it', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], when: ' urgent ' })), /whitespace/))
  t('accepts an 80-character condition', compilePlan(withStage({ id: 'a', roles: ['writer'], when: 'x'.repeat(80) })).stages[0].when.length === 80)

  const branchTeam = (stages) => withStages('pipeline', [{ id: 'triage', roles: ['writer'] }, ...stages])
  const good = compilePlan(branchTeam([
    { id: 'urgent', roles: ['reviewer'], inputs: ['triage'], when: 'urgent' },
    { id: 'normal', roles: ['writer'], inputs: ['triage'], when: 'else' },
  ]))
  t('one else with a condition sibling compiles', good.stages[1].when === 'urgent' && good.stages[2].when === 'else')
  t('otherwise is recognized as else, case-insensitively', compilePlan(branchTeam([
    { id: 'a', roles: ['writer'], inputs: ['triage'], when: 'urgent' },
    { id: 'b', roles: ['writer'], inputs: ['triage'], when: 'Otherwise' },
  ])).stages[2].when === 'Otherwise')
  t('sinon is recognized as else and an else cannot repeat', throwsPlan(() => compilePlan(branchTeam([
    { id: 'a', roles: ['writer'], inputs: ['triage'], when: 'urgent' },
    { id: 'b', roles: ['writer'], inputs: ['triage'], when: 'sinon' },
    { id: 'c', roles: ['writer'], inputs: ['triage'], when: 'else' },
  ])), /only once/))
  t('rejects two else siblings with the same inputs', throwsPlan(() => compilePlan(branchTeam([
    { id: 'urgent', roles: ['writer'], inputs: ['triage'], when: 'urgent' },
    { id: 'other', roles: ['writer'], inputs: ['triage'], when: 'else' },
    { id: 'last', roles: ['writer'], inputs: ['triage'], when: 'otherwise' },
  ])), /only once/))
  t('else siblings ignore the listed order of inputs', throwsPlan(() => compilePlan(withStages('pipeline', [
    { id: 'one', roles: ['writer'] },
    { id: 'two', roles: ['writer'], inputs: ['one'] },
    { id: 'x', roles: ['writer'], inputs: ['one', 'two'], when: 'urgent' },
    { id: 'y', roles: ['writer'], inputs: ['two', 'one'], when: 'else' },
    { id: 'z', roles: ['writer'], inputs: ['two', 'one'], when: 'otherwise' },
  ])), /only once/))
  t('rejects an else with no condition sibling', throwsPlan(() => compilePlan(withStage({ id: 'fallback', roles: ['writer'], when: 'else' })), /sibling/))
  const separate = compilePlan(withStages('pipeline', [
    { id: 'triage', roles: ['writer'] },
    { id: 'urgent', roles: ['writer'], inputs: ['triage'], when: 'urgent' },
    { id: 'normal', roles: ['writer'], inputs: ['triage'], when: 'else' },
    { id: 'after-urgent', roles: ['writer'], inputs: ['triage', 'urgent'], when: 'still urgent' },
    { id: 'after-else', roles: ['writer'], inputs: ['triage', 'urgent'], when: 'else' },
  ]))
  t('separate decisions may each have their own else', separate.stages.length === 5 && separate.stages[4].when === 'else')
  t('conditions containing the word else are not treated as else', compilePlan(branchTeam([
    { id: 'a', roles: ['writer'], inputs: ['triage'], when: 'something else' },
    { id: 'b', roles: ['writer'], inputs: ['triage'], when: 'another else' },
    { id: 'c', roles: ['writer'], inputs: ['triage'], when: 'else if blocked' },
  ])).stages.length === 4)
}

console.log('\nmetadata types and non-data rejection')
{
  t('rejects non-boolean adversarial or gate', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], adversarial: 'true' })), /adversarial/) && throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], adversarial: 1 })), /adversarial/) && throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], gate: 'false' })), /gate/))
  const kept = compilePlan(withStage({ id: 'a', roles: ['writer'], gate: false, cap: 0 })).stages[0]
  t('gate false and cap 0 are preserved as metadata', kept.gate === false && kept.cap === 0)
  t('rejects non-number or non-finite cap', throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], cap: '3' })), /cap/) && throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], cap: NaN })), /cap/) && throwsPlan(() => compilePlan(withStage({ id: 'a', roles: ['writer'], cap: Infinity })), /cap/))
  const circular = {}
  circular.self = circular
  t('rejects circular metadata', throwsPlan(() => compilePlan({ ...baseTeam(), extra: circular }), /circular/))
  t('rejects non-data metadata', throwsPlan(() => compilePlan({ ...baseTeam(), extra: () => 1 }), /unsupported/) && throwsPlan(() => compilePlan({ ...baseTeam(), extra: 1n }), /unsupported/))
  t('rejects non-finite numbers in metadata', throwsPlan(() => compilePlan({ ...baseTeam(), extra: { value: NaN } }), /non-finite/))
}

console.log('\n' + ok + ' ✓  ' + ko + ' ✗')
if (ko > 0) process.exit(1)
