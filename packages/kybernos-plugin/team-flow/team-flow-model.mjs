// The flow of an AI Agent Team, drawn like Node-RED: what the stages of kyber.yml become as nodes and wires, where they sit, and the edits
// the canvas makes. Pure (no DOM, no Node API): the page imports it from /kybernos-technique/team-flow-model.mjs, the tests from here.
//
// The data model stays kyber.yml's `stages` (kyber-workflow.mjs cleans and writes them). Three optional keys add the branches and loops:
//   when      this stage runs only if the condition holds on what it receives; `else` = when no sibling's condition holds.
//             Stages that receive from the same stages and carry a `when` hang from one decision node (« If »), one output per branch.
//   until     the exit condition of an `untilConverged` stage: a loop node follows the stage, « done » goes on, « again » goes back.
//   loopBack  the earlier stage a new round starts from (default: the stage itself).
// A team without them is drawn as before: Start, its stages wired by `inputs`, End. Nothing here invents a stage.

export const ELSE_WORDS = ['else', 'otherwise', 'sinon']
export const isElse = (w) => typeof w === 'string' && ELSE_WORDS.indexOf(w.trim().toLowerCase()) >= 0

const arr = (x) => (Array.isArray(x) ? x : [])
const str = (x) => (typeof x === 'string' ? x.trim() : '')

/** The stages as the canvas reads them: every key present, unknown keys kept (the editor sends them back untouched). */
export const normStages = (stages) => arr(stages).filter((s) => s !== null && typeof s === 'object' && typeof s.id === 'string').map((s) => Object.assign({}, s, {
  id: s.id,
  roles: arr(s.roles).filter((r) => typeof r === 'string'),
  inputs: arr(s.inputs).filter((r) => typeof r === 'string'),
  mode: typeof s.mode === 'string' ? s.mode : 'once',
  maxRounds: typeof s.maxRounds === 'number' ? s.maxRounds : null,
  adversarial: s.adversarial === true,
  when: str(s.when),
  until: str(s.until),
  loopBack: str(s.loopBack),
}))

/** What the editor saves: the flow keys only when they say something, so an old team is saved as it was. */
export const toSaved = (s) => {
  const out = { id: s.id, roles: s.roles, mode: s.mode, inputs: s.inputs, maxRounds: s.mode === 'untilConverged' ? s.maxRounds : null, adversarial: s.adversarial === true }
  if (str(s.when) !== '') out.when = str(s.when)
  if (s.mode === 'untilConverged' && str(s.until) !== '') out.until = str(s.until)
  if (s.mode === 'untilConverged' && str(s.loopBack) !== '' && s.loopBack !== s.id) out.loopBack = str(s.loopBack)
  return out
}

const groupKey = (inputs) => inputs.slice().sort().join(',')
export const ifId = (key) => '@if:' + key
export const loopId = (stageId) => '@loop:' + stageId
export const START = '@start'
export const END = '@end'

/**
 * The graph: `{ nodes, wires }`.
 * node: { id, kind: 'start'|'agent'|'if'|'loop'|'end', label, sub, stage?, outs: [{ label }], inputs? (if), branches? (if) }
 * wire: { id, from, port, to, label, back, link? { from: stageId|null, to: stageId } } — `link` is the `inputs` entry the wire stands for.
 * @param {{ stages: object[], trigger?: string }} topo
 */
export const buildFlow = (topo) => {
  const stages = normStages(topo && topo.stages)
  const ids = stages.map((s) => s.id)
  const has = (id) => ids.indexOf(id) >= 0
  const nodes = [{ id: START, kind: 'start', label: str(topo && topo.trigger) || 'conversation', sub: '', outs: [{ label: '' }] }]
  const wires = []
  const groups = {}
  for (const s of stages) {
    const ins = s.inputs.filter(has)
    if (s.when !== '') {
      const k = groupKey(ins)
      if (groups[k] === undefined) groups[k] = { key: k, inputs: ins.slice().sort(), branches: [] }
      groups[k].branches.push(s.id)
    }
  }
  // The `else` branch is drawn last, whatever its place in the file.
  for (const k of Object.keys(groups)) {
    const g = groups[k]
    g.branches.sort((a, b) => (isElse(stages[ids.indexOf(a)].when) ? 1 : 0) - (isElse(stages[ids.indexOf(b)].when) ? 1 : 0) || ids.indexOf(a) - ids.indexOf(b))
  }
  const looping = (s) => s.mode === 'untilConverged'
  const exitOf = (stageId) => {
    const s = stages[ids.indexOf(stageId)]
    return looping(s) ? { from: loopId(stageId), port: 0 } : { from: stageId, port: 0 }
  }
  for (const s of stages) {
    nodes.push({ id: s.id, kind: 'agent', label: s.id, sub: s.roles.join(', '), stage: s, outs: [{ label: '' }] })
    if (looping(s)) {
      const back = s.loopBack !== '' && has(s.loopBack) && ids.indexOf(s.loopBack) <= ids.indexOf(s.id) ? s.loopBack : s.id
      nodes.push({ id: loopId(s.id), kind: 'loop', label: s.until, sub: s.maxRounds, stage: s, back: back, outs: [{ label: 'done' }, { label: 'again' }] })
    }
  }
  const groupList = Object.keys(groups).map((k) => groups[k])
  for (const g of groupList) {
    nodes.push({ id: ifId(g.key), kind: 'if', label: '', sub: '', inputs: g.inputs, branches: g.branches, outs: g.branches.map((b) => ({ label: stages[ids.indexOf(b)].when, branch: b })) })
  }
  let n = 0
  const wire = (from, port, to, extra) => { wires.push(Object.assign({ id: 'w' + String(n++), from: from, port: port, to: to, label: '', back: false, link: null }, extra || {})) }
  // Into each decision: from what its branches receive (or Start).
  for (const g of groupList) {
    if (g.inputs.length === 0) wire(START, 0, ifId(g.key), { link: null })
    for (const i of g.inputs) { const e = exitOf(i); wire(e.from, e.port, ifId(g.key), { link: null }) }
  }
  for (const s of stages) {
    if (s.when !== '') {
      const g = groups[groupKey(s.inputs.filter(has))]
      const port = g.branches.indexOf(s.id)
      wire(ifId(g.key), port, s.id, { label: isElse(s.when) ? 'else' : s.when, link: { from: null, to: s.id, when: true } })
    } else {
      const ins = s.inputs.filter(has)
      if (ins.length === 0) wire(START, 0, s.id, { link: { from: null, to: s.id } })
      for (const i of ins) { const e = exitOf(i); wire(e.from, e.port, s.id, { link: { from: i, to: s.id } }) }
    }
    if (looping(s)) {
      wire(s.id, 0, loopId(s.id), { link: null })
      const ln = nodes.find((x) => x.id === loopId(s.id))
      wire(loopId(s.id), 1, ln.back, { back: true, label: 'again', link: null })
    }
  }
  // Every stage nothing receives from ends the flow.
  const fed = new Set()
  for (const s of stages) for (const i of s.inputs) fed.add(i)
  const ends = stages.filter((s) => fed.has(s.id) !== true)
  nodes.push({ id: END, kind: 'end', label: '', sub: '', outs: [] })
  if (stages.length === 0) wire(START, 0, END)
  for (const s of ends) { const e = exitOf(s.id); wire(e.from, e.port, END, { label: looping(s) ? 'done' : '' }) }
  // A loop's « done » that goes on to other stages is labelled on its first wire.
  const doneSaid = new Set(wires.filter((w) => w.label === 'done').map((w) => w.from))
  for (const w of wires) if (w.back !== true && w.label === '' && w.from.indexOf('@loop:') === 0 && w.port === 0 && !doneSaid.has(w.from)) { w.label = 'done'; doneSaid.add(w.from) }
  return { nodes, wires }
}

export const SIZES = {
  LR: { agent: [184, 56], start: [124, 38], end: [84, 38], loop: [164, 56], ifW: 120, port: 26, gapX: 54, gapY: 24, pad: 20 },
  TB: { agent: [220, 58], start: [150, 40], end: [110, 40], loop: [220, 58], ifW: 220, port: 0, gapX: 18, gapY: 54, pad: 18 },
}

/** The size of a node: a decision grows with its branches (one output port per branch, Node-RED's « switch »). */
export const sizeOf = (node, dir) => {
  const z = SIZES[dir === 'TB' ? 'TB' : 'LR']
  if (node.kind === 'if') return dir === 'TB' ? [Math.max(z.ifW, 64 * node.outs.length), 52] : [z.ifW, Math.max(52, z.port * node.outs.length + 14)]
  return (z[node.kind] || z.agent).slice()
}

/**
 * Where each node sits. Columns (LR) or rows (TB) by the longest path from Start, back edges ignored; inside a column the order follows
 * the nodes they come from (two passes of barycentres), so the wires cross as little as a small team needs.
 * Returns { pos: { id: { x, y, w, h } }, W, H, dir }.
 */
export const layoutFlow = (graph, dir) => {
  const d = dir === 'TB' ? 'TB' : 'LR'
  const z = SIZES[d]
  const fwd = graph.wires.filter((w) => w.back !== true)
  const layer = {}
  for (const nd of graph.nodes) layer[nd.id] = 0
  // Longest path, bounded: a cycle in `inputs` (the file allows one) stops growing after as many rounds as there are nodes.
  for (let round = 0; round < graph.nodes.length; round += 1) {
    let moved = false
    for (const w of fwd) {
      if (layer[w.to] < layer[w.from] + 1 && layer[w.from] + 1 < graph.nodes.length + 2) { layer[w.to] = layer[w.from] + 1; moved = true }
    }
    if (!moved) break
  }
  // End always sits in the last column.
  let last = 0
  for (const nd of graph.nodes) if (nd.id !== END) last = Math.max(last, layer[nd.id])
  layer[END] = last + 1
  // Dense columns: a layer no node landed on (a cycle can skip one) takes no room.
  const used = Array.from(new Set(graph.nodes.map((nd) => layer[nd.id]))).sort((a, b) => a - b)
  const cols = used.map(() => [])
  for (const nd of graph.nodes) { const l = used.indexOf(layer[nd.id]); layer[nd.id] = l; cols[l].push(nd) }
  const order = {}
  cols.forEach((c) => c && c.forEach((nd, i) => { order[nd.id] = i }))
  const portRank = (w) => w.port / 10
  for (let pass = 0; pass < 2; pass += 1) {
    cols.forEach((c, l) => {
      if (!c || l === 0) return
      const bc = {}
      for (const nd of c) {
        const ins = fwd.filter((w) => w.to === nd.id && layer[w.from] < l)
        bc[nd.id] = ins.length > 0 ? ins.reduce((a, w) => a + order[w.from] + portRank(w), 0) / ins.length : order[nd.id]
      }
      c.sort((a, b) => bc[a.id] - bc[b.id])
      c.forEach((nd, i) => { order[nd.id] = i })
    })
  }
  const pos = {}
  const sizes = {}
  for (const nd of graph.nodes) sizes[nd.id] = sizeOf(nd, d)
  // Main axis: each column as wide (LR) or tall (TB) as its biggest node; cross axis: nodes stacked and centred on the tallest column.
  const mainOf = (s) => (d === 'LR' ? s[0] : s[1])
  const crossOf = (s) => (d === 'LR' ? s[1] : s[0])
  const gapMain = d === 'LR' ? z.gapX : z.gapY
  const gapCross = d === 'LR' ? z.gapY : z.gapX
  const colMain = cols.map((c) => (c ? Math.max.apply(null, c.map((nd) => mainOf(sizes[nd.id]))) : 0))
  const colCross = cols.map((c) => (c ? c.reduce((a, nd) => a + crossOf(sizes[nd.id]), 0) + gapCross * (c.length - 1) : 0))
  const crossMax = Math.max.apply(null, colCross.concat([0]))
  let at = z.pad
  cols.forEach((c, l) => {
    if (!c) return
    let cr = z.pad + (crossMax - colCross[l]) / 2
    for (const nd of c) {
      const s = sizes[nd.id]
      const m = at + (colMain[l] - mainOf(s)) / 2
      pos[nd.id] = d === 'LR' ? { x: m, y: cr, w: s[0], h: s[1] } : { x: cr, y: m, w: s[0], h: s[1] }
      cr += crossOf(s) + gapCross
    }
    at += colMain[l] + gapMain
  })
  // Room under (LR) or beside (TB) the nodes for the back edges of the loops.
  const backs = graph.wires.filter((w) => w.back === true).length
  const extra = backs > 0 ? 22 + 16 * backs : 0
  const mainLen = at - gapMain + z.pad
  const crossLen = crossMax + 2 * z.pad + extra
  return d === 'LR' ? { pos, W: Math.round(mainLen), H: Math.round(crossLen), dir: d, backBase: z.pad + crossMax } : { pos, W: Math.round(crossLen), H: Math.round(mainLen), dir: d, backBase: z.pad + crossMax }
}

/** The output port `i` of a node and its input port, in canvas coordinates. */
export const portOut = (node, p, i, dir) => {
  const n = Math.max(1, node.outs.length)
  if (dir === 'TB') return { x: p.x + (p.w * (i + 1)) / (n + 1), y: p.y + p.h }
  return { x: p.x + p.w, y: p.y + (p.h * (i + 1)) / (n + 1) }
}
export const portIn = (p, dir) => (dir === 'TB' ? { x: p.x + p.w / 2, y: p.y } : { x: p.x, y: p.y + p.h / 2 })

/** The path of a wire: a forward wire is a Node-RED curve; a back edge goes round under (LR) or beside (TB) the nodes. */
export const wirePath = (a, b, dir, back, lane, base) => {
  const r = (v) => Math.round(v * 10) / 10
  if (back === true) {
    if (dir === 'TB') {
      const side = base + 14 + 16 * lane
      return 'M' + r(a.x) + ' ' + r(a.y) + ' C' + r(a.x) + ' ' + r(a.y + 24) + ' ' + r(side) + ' ' + r(a.y + 24) + ' ' + r(side) + ' ' + r(a.y) +
        ' L' + r(side) + ' ' + r(b.y - 14) + ' C' + r(side) + ' ' + r(b.y - 30) + ' ' + r(b.x) + ' ' + r(b.y - 30) + ' ' + r(b.x) + ' ' + r(b.y)
    }
    const y = base + 14 + 16 * lane
    return 'M' + r(a.x) + ' ' + r(a.y) + ' C' + r(a.x + 30) + ' ' + r(a.y) + ' ' + r(a.x + 30) + ' ' + r(y) + ' ' + r(a.x) + ' ' + r(y) +
      ' L' + r(b.x) + ' ' + r(y) + ' C' + r(b.x - 30) + ' ' + r(y) + ' ' + r(b.x - 30) + ' ' + r(b.y) + ' ' + r(b.x) + ' ' + r(b.y)
  }
  if (dir === 'TB') {
    const dy = Math.max(24, Math.abs(b.y - a.y) / 2)
    return 'M' + r(a.x) + ' ' + r(a.y) + ' C' + r(a.x) + ' ' + r(a.y + dy) + ' ' + r(b.x) + ' ' + r(b.y - dy) + ' ' + r(b.x) + ' ' + r(b.y)
  }
  const dx = Math.max(30, Math.abs(b.x - a.x) / 2)
  return 'M' + r(a.x) + ' ' + r(a.y) + ' C' + r(a.x + dx) + ' ' + r(a.y) + ' ' + r(b.x - dx) + ' ' + r(b.y) + ' ' + r(b.x) + ' ' + r(b.y)
}

// ── Edits: each takes the stages and returns new ones (never mutates); the editor saves them through its usual path.

const freeId = (stages, base) => {
  let n = 1
  while (stages.some((s) => s.id === base + '-' + String(n))) n += 1
  return base + '-' + String(n)
}
const patch = (stages, id, p) => stages.map((s) => (s.id === id ? Object.assign({}, s, p) : s))

/** A decision after `afterId` (or at the start): two branches, « condition » and « else », each a new stage with `roleId`. */
export const addDecision = (stages, afterId, roleId, words) => {
  const st = normStages(stages)
  const ins = afterId !== null && afterId !== undefined && st.some((s) => s.id === afterId) ? [afterId] : []
  const w = words || {}
  const a = freeId(st, 'if')
  const tmp = st.concat([{ id: a }])
  const b = freeId(tmp, 'else')
  const roles = typeof roleId === 'string' && roleId !== '' ? [roleId] : []
  return { stages: st.concat([
    { id: a, roles: roles, mode: 'once', inputs: ins.slice(), maxRounds: null, adversarial: false, when: w.condition || 'condition', until: '', loopBack: '' },
    { id: b, roles: roles.slice(), mode: 'once', inputs: ins.slice(), maxRounds: null, adversarial: false, when: 'else', until: '', loopBack: '' },
  ]), select: a }
}

/** One more branch on the decision that `branchId` hangs from (same inputs, a new condition). */
export const addBranch = (stages, branchId, roleId, condition) => {
  const st = normStages(stages)
  const s = st.find((x) => x.id === branchId)
  if (s === undefined) return { stages: st, select: null }
  const id = freeId(st, 'if')
  const at = st.indexOf(s)
  const one = { id: id, roles: typeof roleId === 'string' && roleId !== '' ? [roleId] : s.roles.slice(), mode: 'once', inputs: s.inputs.slice(), maxRounds: null, adversarial: false, when: condition || 'condition', until: '', loopBack: '' }
  const out = st.slice()
  out.splice(at + 1, 0, one)
  return { stages: out, select: id }
}

/** Make a stage repeat until a condition, going back to its first input (or itself), at most `rounds` times. */
export const makeLoop = (stages, id, until, rounds) => {
  const st = normStages(stages)
  const s = st.find((x) => x.id === id)
  if (s === undefined) return st
  const back = s.inputs.length > 0 && st.findIndex((x) => x.id === s.inputs[0]) < st.indexOf(s) ? s.inputs[0] : ''
  return patch(st, id, { mode: 'untilConverged', maxRounds: s.maxRounds !== null && s.maxRounds >= 1 ? s.maxRounds : (rounds || 3), until: s.until !== '' ? s.until : (until || ''), loopBack: s.loopBack !== '' ? s.loopBack : back })
}

/** Stop a stage from looping. */
export const unLoop = (stages, id) => patch(normStages(stages), id, { mode: 'once', maxRounds: null, until: '', loopBack: '' })

/**
 * Rewire: what a drag from an output port onto a stage means.
 * from: { kind: 'start' } | { kind: 'stage', id } (an agent or its loop's « done ») | { kind: 'if', inputs, when }
 */
export const connect = (stages, from, toId) => {
  const st = normStages(stages)
  const t = st.find((x) => x.id === toId)
  if (t === undefined || from === null || from === undefined) return st
  if (from.kind === 'start') return patch(st, toId, { inputs: [], when: '' })
  if (from.kind === 'if') return patch(st, toId, { inputs: arr(from.inputs).filter((i) => i !== toId), when: str(from.when) || 'condition' })
  if (from.kind === 'stage') {
    if (from.id === toId || st.every((x) => x.id !== from.id)) return st
    // A wire into a branch from elsewhere makes it an ordinary stage again (its condition belonged to the decision).
    const ins = t.when !== '' ? [from.id] : (t.inputs.indexOf(from.id) >= 0 ? t.inputs : t.inputs.concat([from.id]))
    return patch(st, toId, { inputs: ins, when: '' })
  }
  return st
}

/** Remove the wire a `link` stands for. A branch's wire removes the branch's condition (the stage then receives directly). */
export const disconnect = (stages, link) => {
  const st = normStages(stages)
  if (link === null || link === undefined) return st
  if (link.when === true) return patch(st, link.to, { when: '' })
  if (link.from === null) return st
  return st.map((s) => (s.id === link.to ? Object.assign({}, s, { inputs: s.inputs.filter((i) => i !== link.from) }) : s))
}

/** What the canvas warns about before a save (the host checks again: kyber-workflow.mjs cleanStages). */
export const lintFlow = (stages, t) => {
  const say = (en, fr) => (typeof t === 'function' ? t(en, fr) : en)
  const st = normStages(stages)
  const out = []
  const groups = {}
  for (const s of st) if (s.when !== '') { const k = groupKey(s.inputs); (groups[k] = groups[k] || []).push(s) }
  for (const k of Object.keys(groups)) {
    const g = groups[k]
    if (g.filter((s) => isElse(s.when)).length > 1) out.push(say('Two “else” branches on one decision: only one can run when nothing else matches.', 'Deux branches « sinon » sur une même décision : une seule peut s’exécuter quand rien d’autre ne correspond.'))
    if (g.length === 1 && isElse(g[0].when)) out.push(say('“{id}” is an “else” with no other branch: it always runs.', '« {id} » est un « sinon » sans autre branche : il s’exécute toujours.').replace('{id}', g[0].id))
  }
  const ids = st.map((s) => s.id)
  for (const s of st) {
    if (s.mode === 'untilConverged' && s.until === '') out.push(say('“{id}” loops with no stop condition: it stops at agreement or after {n} rounds.', '« {id} » boucle sans condition d’arrêt : elle s’arrête à l’accord ou après {n} tours.').replace('{id}', s.id).replace('{n}', String(s.maxRounds || '?')))
    if (s.loopBack !== '' && (ids.indexOf(s.loopBack) < 0 || ids.indexOf(s.loopBack) > ids.indexOf(s.id))) out.push(say('“{id}” goes back to “{to}”, which does not come before it.', '« {id} » revient à « {to} », qui ne vient pas avant elle.').replace('{id}', s.id).replace('{to}', s.loopBack))
  }
  return out
}
