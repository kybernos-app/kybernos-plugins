// node packages/kybernos-plugin/test-kyber-workflow.mjs — the workflow editor's patch of kyber.yml (kyber-workflow.mjs).
import { applyWorkflow, cleanStages, cleanWorkflowList, readWorkflowList } from './kyber-workflow.mjs'

let ok = 0
let ko = 0
const t = (name, cond) => { if (cond) { ok += 1; console.log('  ✓ ' + name) } else { ko += 1; console.log('  ✗ ' + name) } }

const FILE = [
  'id: audit',
  'mission: >-',
  '  Audit things.',
  '',
  '# why adversarial',
  'topology: adversarial',
  '',
  'stages:',
  '  - id: cadrage',
  '    roles: [cartographe]',
  '    mode: once',
  '',
  '  # forEach: one auditor per surface',
  '  - id: constats',
  '    roles: [auditeur]',
  '    mode: forEach',
  '    inputs: [cadrage]',
  '    definitionOfDone:',
  '      - every finding has a file',
  '',
  '  - id: refutation',
  '    roles: [verificateur]',
  '    mode: once',
  '    inputs: [constats]',
  '    adversarial: true',
  '',
  '# the targets below',
  'roles:',
  '  - id: cartographe',
  ''
].join('\n')
const ROLES = ['cartographe', 'auditeur', 'verificateur', 'rapporteur']
const clean = (stages) => { const c = cleanStages(stages, ROLES); if (c.ok !== true) throw new Error(c.error); return c.stages }
const cur = [
  { id: 'cadrage', roles: ['cartographe'], mode: 'once', inputs: [] },
  { id: 'constats', roles: ['auditeur'], mode: 'forEach', inputs: ['cadrage'] },
  { id: 'refutation', roles: ['verificateur'], mode: 'once', inputs: ['constats'], adversarial: true }
]

console.log('── the same workflow writes the same file ──')
{
  const r = applyWorkflow(FILE, { topology: 'adversarial', stages: clean(cur) })
  t('unchanged text', r.ok === true && r.text === FILE)
}

console.log('── a change keeps comments and unknown keys ──')
{
  const next = clean([cur[0], Object.assign({}, cur[1], { mode: 'untilConverged', maxRounds: 3 }), cur[2]])
  const r = applyWorkflow(FILE, { topology: 'pipeline', stages: next })
  t('ok', r.ok === true)
  t('topology replaced, its comment kept', r.text.includes('# why adversarial\ntopology: pipeline'))
  t('mode replaced in place', r.text.includes('    mode: untilConverged\n    inputs: [cadrage]'))
  t('maxRounds added in the block, before the blank', r.text.includes('      - every finding has a file\n    maxRounds: 3\n'))
  t('definitionOfDone kept', r.text.includes('    definitionOfDone:\n      - every finding has a file'))
  t('the comment above a stage kept', r.text.includes('  # forEach: one auditor per surface\n  - id: constats'))
  t('the section after stays', r.text.includes('\n# the targets below\nroles:\n'))
}

console.log('── add, remove, reorder ──')
{
  const next = clean([cur[0], cur[1], { id: 'rapport', roles: ['rapporteur'], mode: 'once', inputs: ['constats'] }])
  const r = applyWorkflow(FILE, { topology: 'pipeline', stages: next })
  t('removed stage gone', r.ok === true && r.text.indexOf('refutation') < 0 && r.text.indexOf('verificateur') < 0)
  t('new stage appended in block style', r.text.includes('  - id: rapport\n    roles: [rapporteur]\n    mode: once\n    inputs: [constats]\n'))
  const swapped = applyWorkflow(FILE, { topology: 'adversarial', stages: clean([cur[1], cur[0], cur[2]]) })
  t('reordered: constats before cadrage', swapped.ok === true && swapped.text.indexOf('id: constats') < swapped.text.indexOf('id: cadrage'))
  t('reordered: the comment travels with its stage', swapped.text.includes('  # forEach: one auditor per surface\n  - id: constats'))
  const dropAdv = applyWorkflow(FILE, { topology: 'adversarial', stages: clean([cur[0], cur[1], Object.assign({}, cur[2], { adversarial: false, inputs: [] })]) })
  t('false and empty keys are removed', dropAdv.ok === true && dropAdv.text.indexOf('adversarial: true') < 0 && dropAdv.text.includes('  - id: refutation\n    roles: [verificateur]\n    mode: once\n'))
}

console.log('── a file with no stages, and refusals ──')
{
  const r = applyWorkflow('id: x\nmission: y\n', { topology: 'pool', stages: clean([cur[0]]) })
  t('topology and stages added', r.ok === true && r.text.includes('topology: pool\n\nstages:\n  - id: cadrage\n    roles: [cartographe]\n    mode: once\n'))
  t('flow style refused', applyWorkflow('topology: pool\nstages:\n  - { id: a, roles: [b] }\n', { topology: 'pool', stages: clean([cur[0]]) }).ok === false)
  t('unknown topology refused', applyWorkflow(FILE, { topology: 'mesh', stages: clean(cur) }).ok === false)
  t('unknown role refused', cleanStages([{ id: 'a', roles: ['ghost'] }], ROLES).ok === false)
  t('duplicate id refused', cleanStages([{ id: 'a', roles: ['auditeur'] }, { id: 'a', roles: ['auditeur'] }], ROLES).ok === false)
  t('input that is not a stage refused', cleanStages([{ id: 'a', roles: ['auditeur'], inputs: ['b'] }], ROLES).ok === false)
  t('bad id refused', cleanStages([{ id: 'A b', roles: ['auditeur'] }], ROLES).ok === false)
  t('untilConverged needs maxRounds', cleanStages([{ id: 'a', roles: ['auditeur'], mode: 'untilConverged' }], ROLES).ok === false)
  t('underscore refused (the engine reads kebab-case)', cleanStages([{ id: 'a_b', roles: ['auditeur'] }], ROLES).ok === false)
  t('maxRounds only for untilConverged', clean([{ id: 'a', roles: ['auditeur'], mode: 'once', maxRounds: 4 }])[0].maxRounds === null)
}

{
  console.log('the team\'s list of workflows (UI file)')
  const st = [{ id: 'a', roles: ['x'], mode: 'once', inputs: [] }, { id: 'b', roles: ['y'], mode: 'forEach', inputs: ['a'] }]
  const r = cleanWorkflowList([{ id: 'main', name: ' Audit ', trigger: 'nope' }, { id: 'wf-2', name: 'Night', trigger: 'scheduled', topology: 'loop', stages: st }])
  t('a good list is kept', r.ok === true && r.workflows.length === 2)
  t('the main entry keeps only its name and trigger', r.ok === true && r.workflows[0].name === 'Audit' && r.workflows[0].trigger === 'manual' && r.workflows[0].stages === undefined)
  t('a draft keeps its cleaned steps', r.ok === true && r.workflows[1].stages[1].mode === 'forEach' && r.workflows[1].topology === 'loop')
  t('a nameless workflow is refused', cleanWorkflowList([{ id: 'w', name: '  ', stages: st }]).ok === false)
  t('a twice-used id is refused', cleanWorkflowList([{ id: 'w', name: 'A', stages: st }, { id: 'w', name: 'B', stages: st }]).ok === false)
  t('a draft with a broken step is refused', cleanWorkflowList([{ id: 'w', name: 'A', stages: [{ id: 'a', roles: [], mode: 'once' }] }]).ok === false)
  t('more than 12 is refused', cleanWorkflowList(Array.from({ length: 13 }, (_, i) => ({ id: 'w' + i, name: 'W', stages: st }))).ok === false)
  t('a broken stored list reads as none', readWorkflowList([{ id: 'BAD' }]).length === 0 && readWorkflowList(undefined).length === 0)
}

{
  console.log('flow keys: when, until, loopBack (branches and loops)')
  const R = ['triager', 'writer', 'reviewer', 'caller', 'mailer']
  const raw = [
    { id: 'triage', roles: ['triager'] },
    { id: 'draft', roles: ['writer'], inputs: ['triage'] },
    { id: 'review', roles: ['reviewer'], mode: 'untilConverged', maxRounds: 3, inputs: ['draft'], until: 'the reviewer approves', loopBack: 'draft' },
    { id: 'phone', roles: ['caller'], inputs: ['review'], when: ' urgent:  "now" # x ' },
    { id: 'email', roles: ['mailer'], inputs: ['review'], when: 'else' }
  ]
  const c = cleanStages(raw, R)
  t('a branching, looping team is accepted', c.ok === true)
  const by = (id) => c.stages.find((s) => s.id === id)
  t('a condition is one clean line (no comment mark)', by('phone').when === 'urgent: "now" x')
  t('until and loopBack are kept on a loop', by('review').until === 'the reviewer approves' && by('review').loopBack === 'draft')
  t('a stage without flow keys gets none (old teams unchanged)', !('when' in by('triage')) && !('until' in by('triage')) && !('loopBack' in by('triage')))
  t('until and loopBack are dropped when the stage does not loop', (() => { const r = cleanStages([{ id: 'a', roles: ['writer'] }, { id: 'b', roles: ['writer'], inputs: ['a'], until: 'x', loopBack: 'a' }], R); return r.ok === true && !('until' in r.stages[1]) && !('loopBack' in r.stages[1]) })())
  t('a loop back to a later stage is refused', cleanStages([{ id: 'a', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, loopBack: 'b' }, { id: 'b', roles: ['writer'], inputs: ['a'] }], R).ok === false)
  t('a loop back to an unknown stage is refused', cleanStages([{ id: 'a', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, loopBack: 'zz' }], R).ok === false)
  t('a loop back to itself means no loopBack key', !('loopBack' in cleanStages([{ id: 'a', roles: ['writer'], mode: 'untilConverged', maxRounds: 2, loopBack: 'a' }], R).stages[0]))
  t('a condition is capped at 80 characters', cleanStages([{ id: 'a', roles: ['writer'], when: 'x'.repeat(200) }], R).stages[0].when.length === 80)
  const file = 'id: support\ntopology: pipeline\nstages:\n  - id: triage\n    roles: [triager]\n    mode: once\n  # the answer\n  - id: phone\n    roles: [caller]\n    mode: once\n    inputs: [triage]\n    gate: true\n'
  const w = applyWorkflow(file, { topology: 'pipeline', stages: cleanStages([{ id: 'triage', roles: ['triager'] }, { id: 'phone', roles: ['caller'], inputs: ['triage'], when: 'urgent' }, { id: 'email', roles: ['mailer'], inputs: ['triage'], when: 'else' }], R).stages })
  t('when is written as a quoted string in an existing stage, its other keys kept', w.ok === true && w.text.includes('    inputs: [triage]\n    gate: true\n    when: "urgent"\n') && w.text.includes('  # the answer\n'))
  t('a new stage carries its condition', w.ok === true && w.text.includes('  - id: email\n    roles: [mailer]\n    mode: once\n    inputs: [triage]\n    when: "else"\n'))
  const back = applyWorkflow(w.text, { topology: 'pipeline', stages: cleanStages([{ id: 'triage', roles: ['triager'] }, { id: 'phone', roles: ['caller'], inputs: ['triage'] }, { id: 'email', roles: ['mailer'], inputs: ['triage'], when: 'else' }], R).stages })
  t('clearing a condition removes its line', back.ok === true && back.text.indexOf('when: "urgent"') < 0 && back.text.includes('when: "else"'))
  const loop = applyWorkflow(file, { topology: 'loop', stages: cleanStages([{ id: 'triage', roles: ['triager'] }, { id: 'phone', roles: ['caller'], inputs: ['triage'], mode: 'untilConverged', maxRounds: 4, until: 'say "ok"', loopBack: 'triage' }], R).stages })
  t('until and loopBack are written', loop.ok === true && loop.text.includes('    maxRounds: 4\n') && loop.text.includes('    until: "say \\"ok\\""\n') && loop.text.includes('    loopBack: triage\n'))
  const plain = applyWorkflow(file, { topology: 'pipeline', stages: cleanStages([{ id: 'triage', roles: ['triager'] }, { id: 'phone', roles: ['caller'], inputs: ['triage'] }], R).stages })
  t('a team without flow keys is saved byte for byte as before', plain.ok === true && plain.text === file)
  const list = cleanWorkflowList([{ id: 'wf-2', name: 'Branches', stages: raw }])
  t('a draft workflow keeps its flow keys', list.ok === true && list.workflows[0].stages[4].when === 'else' && list.workflows[0].stages[2].loopBack === 'draft')
}

console.log('\n' + ok + ' ✓  ' + ko + ' ✗')
if (ko > 0) process.exit(1)
