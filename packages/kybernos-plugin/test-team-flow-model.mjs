// node packages/kybernos-plugin/test-team-flow-model.mjs — the Node-RED-like flow of an Agent Team (team-flow/team-flow-model.mjs):
// what the stages become as nodes and wires, where they sit, and the edits the canvas makes.
import {
  buildFlow, layoutFlow, normStages, toSaved, addDecision, addBranch, makeLoop, unLoop, connect, disconnect, lintFlow, wirePath, portOut, portIn,
  START, END, ifId, loopId, isElse,
} from './team-flow/team-flow-model.mjs'
import { cleanStages } from './kyber-workflow.mjs'

let ok = 0
let ko = 0
const t = (name, cond) => { if (cond) { ok += 1; console.log('  ✓ ' + name) } else { ko += 1; console.log('  ✗ ' + name) } }
const edges = (g) => g.wires.map((w) => w.from + ':' + w.port + '>' + w.to + (w.back ? '(back)' : '')).sort()

const LINEAR = [
  { id: 'cadrage', roles: ['cadreur'], mode: 'once' },
  { id: 'direction', roles: ['da'], mode: 'once', inputs: ['cadrage'] },
  { id: 'verdict', roles: ['rapporteur'], mode: 'once', inputs: ['direction'] },
]
const SUPPORT = [
  { id: 'triage', roles: ['triager'] },
  { id: 'draft', roles: ['writer'], inputs: ['triage'] },
  { id: 'review', roles: ['reviewer'], mode: 'untilConverged', maxRounds: 3, inputs: ['draft'], until: 'the reviewer approves', loopBack: 'draft' },
  { id: 'phone', roles: ['caller'], inputs: ['review'], when: 'urgent' },
  { id: 'email', roles: ['mailer'], inputs: ['review'], when: 'else' },
]

{
  console.log('an old, linear team is a straight chain')
  const g = buildFlow({ stages: LINEAR, trigger: 'manual' })
  t('Start, the three stages, End — no decision, no loop', g.nodes.map((n) => n.id).join(' ') === [START, 'cadrage', 'direction', 'verdict', END].join(' '))
  t('one wire per hand-over, Start and End included', edges(g).join(' ') === [START + ':0>cadrage', 'cadrage:0>direction', 'direction:0>verdict', 'verdict:0>' + END].sort().join(' '))
  const L = layoutFlow(g, 'LR')
  const ys = g.nodes.map((n) => L.pos[n.id].y + L.pos[n.id].h / 2)
  t('drawn on one line (same centre height)', ys.every((y) => Math.abs(y - ys[0]) < 0.01))
  t('left to right in order', g.nodes.every((n, i) => i === 0 || L.pos[n.id].x > L.pos[g.nodes[i - 1].id].x))
  const T = layoutFlow(g, 'TB')
  t('top to bottom in order when asked', g.nodes.every((n, i) => i === 0 || T.pos[n.id].y > T.pos[g.nodes[i - 1].id].y))
  t('the stored keys are those it always had', JSON.stringify(normStages(LINEAR).map(toSaved)) === JSON.stringify(LINEAR.map((s) => ({ id: s.id, roles: s.roles, mode: 'once', inputs: s.inputs || [], maxRounds: null, adversarial: false }))))
  t('an empty team is Start → End', edges(buildFlow({ stages: [] })).join(' ') === START + ':0>' + END)
}

{
  console.log('if / else and a loop (« review until approved », « if urgent → phone, else → email »)')
  const g = buildFlow({ stages: SUPPORT })
  const ifNode = g.nodes.find((n) => n.kind === 'if')
  const loopNode = g.nodes.find((n) => n.kind === 'loop')
  t('one decision node after review, one output port per branch', ifNode !== undefined && ifNode.id === ifId('review') && ifNode.outs.length === 2)
  t('the else branch is its last port', ifNode.outs[0].label === 'urgent' && isElse(ifNode.outs[1].label))
  t('one loop node after review', loopNode !== undefined && loopNode.id === loopId('review') && loopNode.label === 'the reviewer approves' && loopNode.sub === 3)
  t('the loop goes back to draft', g.wires.some((w) => w.back === true && w.from === loopId('review') && w.port === 1 && w.to === 'draft'))
  t('review → loop → decision (« done » goes on)', edges(g).indexOf('review:0>' + loopId('review')) >= 0 && edges(g).indexOf(loopId('review') + ':0>' + ifId('review')) >= 0)
  t('each branch carries its condition as label', g.wires.find((w) => w.to === 'phone').label === 'urgent' && g.wires.find((w) => w.to === 'email').label === 'else')
  t('both branches end the flow', edges(g).indexOf('phone:0>' + END) >= 0 && edges(g).indexOf('email:0>' + END) >= 0)
  const L = layoutFlow(g, 'LR')
  t('the branches sit in one column, one above the other', L.pos.phone.x === L.pos.email.x && L.pos.phone.y < L.pos.email.y)
  t('room is kept under the nodes for the way back', L.H > L.backBase + 20)
  const back = g.wires.find((w) => w.back)
  const a = portOut(loopNode, L.pos[loopNode.id], 1, 'LR')
  const b = portIn(L.pos.draft, 'LR')
  t('the way back goes under the nodes', wirePath(a, b, 'LR', true, 0, L.backBase).indexOf(' L' + String(Math.round(b.x * 10) / 10) + ' ' + String(L.backBase + 14)) > 0 && back.label === 'again')
  t('a loop with no loopBack goes back to itself', buildFlow({ stages: [{ id: 'a', roles: ['x'], mode: 'untilConverged', maxRounds: 2 }] }).wires.some((w) => w.back && w.to === 'a'))
  t('a loopBack to a later stage is drawn on itself (never forward)', buildFlow({ stages: [{ id: 'a', roles: ['x'], mode: 'untilConverged', maxRounds: 2, loopBack: 'b' }, { id: 'b', roles: ['x'], inputs: ['a'] }] }).wires.some((w) => w.back && w.to === 'a'))
  t('a stage with a condition and no input hangs from a decision after Start', edges(buildFlow({ stages: [{ id: 'a', roles: ['x'], when: 'big' }, { id: 'b', roles: ['x'], when: 'else' }] })).indexOf(START + ':0>' + ifId('')) >= 0)
  t('a cycle in inputs does not hang the layout', (() => { const g2 = buildFlow({ stages: [{ id: 'a', roles: ['x'], inputs: ['b'] }, { id: 'b', roles: ['x'], inputs: ['a'] }] }); const L2 = layoutFlow(g2, 'LR'); return L2.W > 0 && Number.isFinite(L2.H) })())
  t('the saved stages pass the host check unchanged', (() => { const r = cleanStages(normStages(SUPPORT).map(toSaved), ['triager', 'writer', 'reviewer', 'caller', 'mailer']); return r.ok === true && r.stages[2].loopBack === 'draft' && r.stages[3].when === 'urgent' })())
}

{
  console.log('edits')
  const d = addDecision(LINEAR, 'direction', 'da', { condition: 'big' })
  const st = d.stages
  t('a decision adds an « if » and an « else » stage after the chosen one', st.length === 5 && st[3].when === 'big' && isElse(st[4].when) && st[3].inputs[0] === 'direction' && st[4].inputs[0] === 'direction' && d.select === st[3].id)
  t('the new ids are valid and free', /^if-\d+$/.test(st[3].id) && /^else-\d+$/.test(st[4].id))
  t('… and draws one decision with two ports', buildFlow({ stages: st }).nodes.find((n) => n.kind === 'if').outs.length === 2)
  const b = addBranch(st, st[3].id, 'da', 'small')
  t('a branch joins the same decision', buildFlow({ stages: b.stages }).nodes.find((n) => n.kind === 'if').outs.length === 3)
  const lp = makeLoop(LINEAR, 'verdict', 'approved', 4)
  const v = lp.find((s) => s.id === 'verdict')
  t('make a loop: untilConverged, rounds, condition, back to its input', v.mode === 'untilConverged' && v.maxRounds === 4 && v.until === 'approved' && v.loopBack === 'direction')
  const un = unLoop(lp, 'verdict').find((s) => s.id === 'verdict')
  t('stop a loop: once again, no loop keys', un.mode === 'once' && un.maxRounds === null && un.until === '' && un.loopBack === '')
  t('drag a stage onto another adds an input', connect(LINEAR, { kind: 'stage', id: 'cadrage' }, 'verdict').find((s) => s.id === 'verdict').inputs.join(',') === 'direction,cadrage')
  t('drag Start onto a stage makes it a first stage', connect(LINEAR, { kind: 'start' }, 'verdict').find((s) => s.id === 'verdict').inputs.length === 0)
  t('drag a decision port onto a stage puts it under that condition', (() => { const s2 = connect(SUPPORT, { kind: 'if', inputs: ['review'], when: 'urgent' }, 'draft').find((s) => s.id === 'draft'); return s2.when === 'urgent' && s2.inputs.join(',') === 'review' })())
  t('a stage cannot be linked to itself', connect(LINEAR, { kind: 'stage', id: 'verdict' }, 'verdict').find((s) => s.id === 'verdict').inputs.join(',') === 'direction')
  t('removing a wire removes that input', disconnect(LINEAR, { from: 'direction', to: 'verdict' }).find((s) => s.id === 'verdict').inputs.length === 0)
  t('removing a branch wire removes its condition', disconnect(SUPPORT, { from: null, to: 'phone', when: true }).find((s) => s.id === 'phone').when === '')
  t('edits never change the stages they are given', JSON.stringify(SUPPORT[3]) === JSON.stringify({ id: 'phone', roles: ['caller'], inputs: ['review'], when: 'urgent' }))
  t('unknown keys of a stage are kept through edits (definitionOfDone, gate…)', makeLoop([{ id: 'a', roles: ['x'], gate: true }], 'a')[0].gate === true)
}

{
  console.log('warnings')
  t('a clean team has none', lintFlow(SUPPORT).length === 0)
  t('two else on one decision', lintFlow([{ id: 'a', roles: ['x'] }, { id: 'b', roles: ['x'], inputs: ['a'], when: 'else' }, { id: 'c', roles: ['x'], inputs: ['a'], when: 'otherwise' }]).some((x) => /Two/.test(x)))
  t('a loop with no stop condition', lintFlow([{ id: 'a', roles: ['x'], mode: 'untilConverged', maxRounds: 2 }]).some((x) => /no stop condition/.test(x)))
  t('the French text when asked', lintFlow([{ id: 'a', roles: ['x'], mode: 'untilConverged', maxRounds: 2 }], (en, fr) => fr)[0].indexOf('boucle sans condition') >= 0)
}

{
  // Lot 8 pass (2026-12-11): a decision left with one branch read « 1 branches » on the canvas.
  const ui = (await import('node:fs')).readFileSync(new URL('./team-flow/team-flow.js', import.meta.url), 'utf8')
  t('a decision with one branch says « 1 branch », not « 1 branches »', ui.includes("nd.outs.length === 1 ? T('1 branch', '1 branche')"))
}

console.log('\n' + ok + ' ✓  ' + ko + ' ✗')
if (ko > 0) process.exit(1)
