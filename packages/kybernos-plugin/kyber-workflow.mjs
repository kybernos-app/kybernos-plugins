// The workflow editor of an AI Agent Team writes its `topology:` and `stages:` into kyber.yml. No I/O: index.js reads the file, hands the
// text here, and writes what comes back (with its .bak), so the rule can be tested without a host.
//
// The file is the person's: it holds comments, keys this editor does not know (definitionOfDone, budgets) and stages in the order they
// chose. So the edit is a PATCH, never a rewrite: a stage that exists keeps its lines and its comments, only the keys the editor owns
// (roles, mode, inputs, maxRounds, adversarial, and the flow keys when, until, loopBack) are replaced, added or removed; a new stage is appended in block style; a removed stage
// loses its block. A file whose stages are written in flow style (`- { id: x, … }`) is refused: patching it line by line would be a guess.
// The format is the subset the engine reads (the `kyber-topology` schema), plus three optional flow keys a team lead reads as plain words
// (see docs/dev/kyber-yml-schema.md): `when` (this stage runs only if the condition holds; `else` = when no sibling's does), `until` (the
// exit condition of an `untilConverged` stage) and `loopBack` (the earlier stage each new round starts from). A file without them reads,
// draws and saves exactly as before.

export const TOPOLOGIES = ['pool', 'pipeline', 'adversarial', 'mapreduce', 'loop']
export const MODES = ['once', 'forEach', 'untilConverged']
const OWNED = ['roles', 'mode', 'inputs', 'maxRounds', 'adversarial', 'when', 'until', 'loopBack']
export const CONDITION_MAX = 80

/** A condition as the file keeps it: one line, no comment mark, no control character, at most CONDITION_MAX characters; '' = none. */
export const cleanCondition = (raw) => (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CONDITION_MAX).trim() : '')
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const isTop = (line) => line.length > 0 && /^\S/.test(line)
const blank = (line) => line.trim() === ''
const comment = (line) => /^\s*#/.test(line)
const indentOf = (line) => line.length - line.replace(/^\s+/, '').length

/**
 * The stages the editor sends, cleaned and checked. Returns `{ ok: true, stages }` or `{ ok: false, error }`.
 * @param {unknown} raw
 * @param {string[]} roleIds the roles the team declares
 */
export const cleanStages = (raw, roleIds) => {
  if (Array.isArray(raw) !== true) return { ok: false, error: 'stages: a list is expected' }
  if (raw.length === 0) return { ok: false, error: 'stages: at least one stage' }
  if (raw.length > 24) return { ok: false, error: 'stages: at most 24' }
  const out = []
  const seen = new Set()
  for (const s of raw) {
    if (s === null || typeof s !== 'object') return { ok: false, error: 'stages: an object per stage' }
    const id = typeof s.id === 'string' ? s.id.trim() : ''
    if (id.length > 48 || ID.test(id) !== true) return { ok: false, error: 'stage id "' + id.slice(0, 48) + '" is not a valid id (lowercase letters and digits joined by -)' }
    if (seen.has(id)) return { ok: false, error: 'stage id "' + id + '" is used twice' }
    seen.add(id)
    const roles = Array.isArray(s.roles) ? s.roles.filter((r) => typeof r === 'string').map((r) => r.trim()) : []
    if (roles.length === 0) return { ok: false, error: 'stage "' + id + '": at least one role' }
    for (const r of roles) if (roleIds.indexOf(r) < 0) return { ok: false, error: 'stage "' + id + '": the team has no role "' + r.slice(0, 48) + '"' }
    const mode = MODES.indexOf(s.mode) >= 0 ? s.mode : 'once'
    const inputs = Array.isArray(s.inputs) ? s.inputs.filter((x) => typeof x === 'string').map((x) => x.trim()) : []
    const maxRounds = (mode === 'untilConverged' && Number.isInteger(s.maxRounds) && s.maxRounds >= 1 && s.maxRounds <= 50) ? s.maxRounds : null
    if (mode === 'untilConverged' && maxRounds === null) return { ok: false, error: 'stage "' + id + '": until agreement needs a number of rounds (1 to 50)' }
    const one = { id: id, roles: Array.from(new Set(roles)), mode: mode, inputs: Array.from(new Set(inputs)), maxRounds: maxRounds, adversarial: s.adversarial === true }
    // The flow keys are only kept when they say something: a stage without them is the stage it always was.
    const when = cleanCondition(s.when)
    if (when !== '') one.when = when
    if (mode === 'untilConverged') {
      const until = cleanCondition(s.until)
      if (until !== '') one.until = until
      const back = typeof s.loopBack === 'string' ? s.loopBack.trim() : ''
      if (back !== '' && back !== id) one.loopBack = back
    }
    out.push(one)
  }
  const ids = out.map((s) => s.id)
  for (const s of out) {
    for (const i of s.inputs) {
      if (ids.indexOf(i) < 0) return { ok: false, error: 'stage "' + s.id + '" receives from "' + i.slice(0, 48) + '", which is not a stage' }
      if (i === s.id) return { ok: false, error: 'stage "' + s.id + '" cannot receive from itself' }
    }
    if (typeof s.loopBack === 'string') {
      const at = ids.indexOf(s.loopBack)
      if (at < 0) return { ok: false, error: 'stage "' + s.id + '" loops back to "' + s.loopBack.slice(0, 48) + '", which is not a stage' }
      if (at > ids.indexOf(s.id)) return { ok: false, error: 'stage "' + s.id + '" can only loop back to a stage that comes before it' }
    }
  }
  return { ok: true, stages: out }
}

export const TRIGGERS = ['manual', 'conversation', 'inbound', 'scheduled']

/**
 * The team's list of workflows, kept beside kyber.yml in `.kyber-ui.json` (the UI file). The entry `main` names the workflow
 * kyber.yml holds (its steps stay in kyber.yml, the one the engine runs); every other entry is a draft with its own steps, which
 * nothing runs until the person makes it the main one. Returns `{ ok: true, workflows }` or `{ ok: false, error }`.
 * @param {unknown} raw
 */
export const cleanWorkflowList = (raw) => {
  if (Array.isArray(raw) !== true) return { ok: false, error: 'workflows: a list is expected' }
  if (raw.length > 12) return { ok: false, error: 'workflows: at most 12' }
  const out = []
  const seen = new Set()
  for (const w of raw) {
    if (w === null || typeof w !== 'object') return { ok: false, error: 'workflows: an object per workflow' }
    const id = typeof w.id === 'string' ? w.id.trim() : ''
    if (id.length > 48 || ID.test(id) !== true) return { ok: false, error: 'workflow id "' + id.slice(0, 48) + '" is not a valid id' }
    if (seen.has(id)) return { ok: false, error: 'workflow id "' + id + '" is used twice' }
    seen.add(id)
    const name = typeof w.name === 'string' ? w.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) : ''
    if (name === '') return { ok: false, error: 'workflow "' + id + '": a name is needed' }
    const trigger = TRIGGERS.indexOf(w.trigger) >= 0 ? w.trigger : 'manual'
    if (id === 'main') { out.push({ id: id, name: name, trigger: trigger }); continue }
    const topology = TOPOLOGIES.indexOf(w.topology) >= 0 ? w.topology : 'pipeline'
    const refs = []
    if (Array.isArray(w.stages) === true) for (const s of w.stages) if (s !== null && typeof s === 'object' && Array.isArray(s.roles) === true) for (const r of s.roles) if (typeof r === 'string') refs.push(r.trim())
    const st = cleanStages(w.stages, refs)
    if (st.ok !== true) return { ok: false, error: 'workflow "' + id + '": ' + st.error }
    out.push({ id: id, name: name, trigger: trigger, topology: topology, stages: st.stages })
  }
  return { ok: true, workflows: out }
}

/** What a reader keeps of a stored list: a broken list reads as none (the main workflow is still kyber.yml's). */
export const readWorkflowList = (raw) => {
  if (raw === null || raw === undefined) return []
  const r = cleanWorkflowList(raw)
  return r.ok === true ? r.workflows : []
}

const listOf = (a) => '[' + a.join(', ') + ']'
const keyLines = (s, pad) => {
  const out = [pad + 'roles: ' + listOf(s.roles), pad + 'mode: ' + s.mode]
  if (s.inputs.length > 0) out.push(pad + 'inputs: ' + listOf(s.inputs))
  if (s.maxRounds !== null) out.push(pad + 'maxRounds: ' + String(s.maxRounds))
  if (s.adversarial === true) out.push(pad + 'adversarial: true')
  for (const k of ['when', 'until', 'loopBack']) { const v = valueLine(s, k, pad); if (v !== null) out.push(v) }
  return out
}
const valueLine = (s, key, pad) => {
  if (key === 'roles') return pad + 'roles: ' + listOf(s.roles)
  if (key === 'mode') return pad + 'mode: ' + s.mode
  if (key === 'inputs') return s.inputs.length > 0 ? pad + 'inputs: ' + listOf(s.inputs) : null
  if (key === 'maxRounds') return s.maxRounds !== null ? pad + 'maxRounds: ' + String(s.maxRounds) : null
  // A condition is written as a double-quoted string (JSON is valid YAML), so a colon or a quote in the person's words stays text.
  if (key === 'when' || key === 'until') return typeof s[key] === 'string' && s[key] !== '' ? pad + key + ': ' + JSON.stringify(s[key]) : null
  if (key === 'loopBack') return typeof s.loopBack === 'string' && s.loopBack !== '' ? pad + 'loopBack: ' + s.loopBack : null
  return s.adversarial === true ? pad + 'adversarial: true' : null
}

// Patch one stage's block (its lines, the `- id:` line first) so the owned keys say what `s` says; everything else stays.
const patchBlock = (block, s) => {
  const itemIndent = indentOf(block[0])
  const keyIndent = itemIndent + 2
  const pad = ' '.repeat(keyIndent)
  const out = [block[0]]
  const done = new Set()
  let i = 1
  while (i < block.length) {
    const line = block[i]
    const m = (comment(line) || blank(line)) ? null : line.match(/^(\s*)([A-Za-z-]+)\s*:\s*(.*)$/)
    if (m !== null && m[1].length === keyIndent && OWNED.indexOf(m[2]) >= 0) {
      // Drop the key's own continuation (a block list under it), then write the new value in its place.
      let j = i + 1
      if (m[3].trim() === '') { while (j < block.length && !blank(block[j]) && !comment(block[j]) && indentOf(block[j]) > keyIndent) j += 1 }
      const v = valueLine(s, m[2], pad)
      if (v !== null) out.push(v)
      done.add(m[2])
      i = j
      continue
    }
    out.push(line)
    i += 1
  }
  // Keys the block did not have yet go right after the last line that holds something (before trailing blanks and comments).
  let at = out.length
  while (at > 1 && (blank(out[at - 1]) || comment(out[at - 1]))) at -= 1
  const missing = OWNED.filter((k) => done.has(k) !== true).map((k) => valueLine(s, k, pad)).filter((v) => v !== null)
  out.splice(at, 0, ...missing)
  return out
}

/**
 * The text of kyber.yml with its topology and stages set to `wf`. Returns `{ ok: true, text }` or `{ ok: false, error }`.
 * @param {string} text the file as it is
 * @param {{ topology: string, stages: Array<object> }} wf already cleaned by `cleanStages`
 */
export const applyWorkflow = (text, wf) => {
  if (TOPOLOGIES.indexOf(wf.topology) < 0) return { ok: false, error: 'topology: one of ' + TOPOLOGIES.join(', ') }
  let lines = String(text).replace(/\r\n/g, '\n').split('\n')
  // topology: replace its line, or add it before `stages:` (or at the end).
  const ti = lines.findIndex((l) => /^topology\s*:/.test(l))
  if (ti >= 0) lines[ti] = 'topology: ' + wf.topology
  let si = lines.findIndex((l) => /^stages\s*:\s*$/.test(l))
  if (ti < 0) {
    if (si >= 0) { lines.splice(si, 0, 'topology: ' + wf.topology, ''); si += 2 } else lines.push('topology: ' + wf.topology)
  }
  if (si < 0) {
    if (lines.length > 0 && lines[lines.length - 1].trim() !== '') lines.push('')
    lines.push('stages:')
    for (const s of wf.stages) lines.push('  - id: ' + s.id, ...keyLines(s, '    '))
    lines.push('')
    return { ok: true, text: lines.join('\n') }
  }
  // The section runs to the next line that starts at column 0 (a key or a top-level comment).
  let end = si + 1
  while (end < lines.length && !isTop(lines[end])) end += 1
  const body = lines.slice(si + 1, end)
  if (body.some((l) => /^\s*-\s*\{/.test(l))) return { ok: false, error: 'the stages of this file are written in flow style ({ … }): edit them in the file' }
  const starts = []
  body.forEach((l, i) => { if (/^\s*-\s+id\s*:/.test(l)) starts.push(i) })
  if (starts.length === 0 && body.some((l) => /^\s*-/.test(l))) return { ok: false, error: 'the stages of this file have a shape this editor does not read: edit them in the file' }
  // A block ends where the next one begins, minus the comments and blanks that sit right above that next one (they introduce it).
  const blocks = {}
  const lead = {}
  const prefix = body.slice(0, starts.length > 0 ? starts[0] : body.length)
  let tail = []
  starts.forEach((st, k) => {
    const next = k + 1 < starts.length ? starts[k + 1] : body.length
    let stop = next
    if (k + 1 < starts.length) { while (stop - 1 > st && (blank(body[stop - 1]) || comment(body[stop - 1]))) stop -= 1 }
    const m = body[st].match(/^\s*-\s+id\s*:\s*['"]?([^'"\s#]+)/)
    const id = m !== null ? m[1] : ''
    let blk = body.slice(st, stop)
    if (k + 1 === starts.length) {
      // The last block keeps its own lines; trailing blanks belong to the section's end.
      let e = blk.length
      while (e > 1 && blank(blk[e - 1])) e -= 1
      tail = blk.slice(e)
      blk = blk.slice(0, e)
    }
    blocks[id] = blk
    if (k + 1 < starts.length) lead[starts[k + 1]] = body.slice(stop, next)
  })
  const leadOf = {}
  starts.forEach((st, k) => { if (k > 0) { const m = body[st].match(/^\s*-\s+id\s*:\s*['"]?([^'"\s#]+)/); leadOf[m !== null ? m[1] : ''] = lead[st] || [] } })
  const firstIndent = starts.length > 0 ? indentOf(body[starts[0]]) : 2
  const itemPad = ' '.repeat(firstIndent)
  const out = prefix.slice()
  wf.stages.forEach((s, k) => {
    const own = blocks[s.id]
    const l = Array.isArray(leadOf[s.id]) ? leadOf[s.id].slice() : []
    if (k === 0) { while (l.length > 0 && blank(l[0])) l.shift() }
    if (l.length > 0) out.push(...l)
    else if (k > 0) out.push('')
    if (own !== undefined) out.push(...patchBlock(own, s))
    else out.push(itemPad + '- id: ' + s.id, ...keyLines(s, itemPad + '  '))
  })
  out.push(...(tail.length > 0 ? tail : ['']))
  lines = lines.slice(0, si + 1).concat(out, lines.slice(end))
  return { ok: true, text: lines.join('\n') }
}
