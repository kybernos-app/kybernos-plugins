// Pure compiler for the parsed read model of an AI Agent Team (`kyber.yml`).
//
// `compilePlan(team)` validates and normalizes a parsed team without touching the file, the input object or the host. It returns a
// deeply frozen plan of the same shape: `roles` and `stages` stay arrays in their authored order, and unknown keys at every level
// (a stage's `gate` / `cap`, a role's `tools` / `needs`, top-level `mission` / `budget` / `skills` ...) are preserved as cloned
// metadata. Only the documented defaults are filled in: missing `inputs` is `[]`, missing `mode` is `once`, missing `adversarial`
// is `false`, absent `when` / `until` are `''`, and an `untilConverged` stage without `loopBack` loops back to itself.
//
// Everything else is strict. A wrong type, an unknown id, an out-of-range number, a cycle, an invalid condition or a shape that
// contradicts its topology throws a `PlanError`; nothing is coerced, truncated, filtered or evaluated as code. The schema is
// docs/dev/kyber-yml-schema.md.

export const TOPOLOGIES = Object.freeze(['pool', 'pipeline', 'adversarial', 'mapreduce', 'loop'])
export const MODES = Object.freeze(['once', 'forEach', 'untilConverged'])
export const ELSE_WORDS = Object.freeze(['else', 'otherwise', 'sinon'])

/** The only error thrown by `compilePlan`: the parsed team cannot be executed as written. */
export class PlanError extends Error {
  constructor (message) {
    super(message)
    this.name = 'PlanError'
  }
}

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_ID = 48
const MAX_STAGES = 24
const MIN_ROUNDS = 1
const MAX_ROUNDS = 50
const MAX_CONDITION = 80
const MAX_ROLE_ID = 64
const CONTROL_RE = /[\u0000-\u001f\u007f]/
const CONDITION_FORBIDDEN_RE = /[\u0000-\u001f\u007f\u2028\u2029#]/
const TOPOLOGY_LIST = TOPOLOGIES.join(', ')
const MODE_LIST = MODES.join(', ')
const TOP_KEYS = new Set(['id', 'specVersion', 'topology', 'roles', 'stages'])
const STAGE_KEYS = new Set(['id', 'roles', 'mode', 'inputs', 'maxRounds', 'adversarial', 'when', 'until', 'loopBack'])
const ROLE_STRING_FIELDS = ['kind', 'provider', 'model', 'fallback', 'prompt']

const fail = (message) => { throw new PlanError(message) }

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key)

const isPlainObject = (value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

const describe = (value) => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'an array'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return typeof value
}

// Read-only own property that is safe for any key (including `__proto__`), so freezing the object freezes the whole value.
const define = (object, key, value) => {
  Object.defineProperty(object, key, { value, enumerable: true, writable: false, configurable: false })
}

// Clone and freeze data metadata so the plan shares no mutable reference with the caller. Only plain data is accepted.
const cloneData = (value, path, seen) => {
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail(`${path}: non-finite number is not allowed`)
    return value
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) fail(`${path}: circular metadata is not allowed`)
    seen.add(value)
    const out = new Array(value.length)
    for (let i = 0; i < value.length; i += 1) out[i] = cloneData(value[i], `${path}[${i}]`, seen)
    seen.delete(value)
    return Object.freeze(out)
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) fail(`${path}: circular metadata is not allowed`)
    seen.add(value)
    const out = {}
    for (const key of Object.keys(value)) define(out, key, cloneData(value[key], `${path}.${key}`, seen))
    seen.delete(value)
    return Object.freeze(out)
  }
  fail(`${path}: unsupported metadata value (${describe(value)})`)
}

const validateId = (raw, where) => {
  if (typeof raw !== 'string') fail(`${where}: a string id is required (got ${describe(raw)})`)
  if (raw.length === 0 || raw.length > MAX_ID) fail(`${where}: id must be 1 to ${MAX_ID} characters`)
  if (!ID_RE.test(raw)) fail(`${where}: id ${JSON.stringify(raw)} must be lowercase letters and digits joined by single "-"`)
  return raw
}

const parseCondition = (raw, where) => {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') fail(`${where}: a string condition is required (got ${describe(raw)})`)
  if (raw === '') return ''
  if (raw.length > MAX_CONDITION) fail(`${where}: condition must be at most ${MAX_CONDITION} characters`)
  if (CONDITION_FORBIDDEN_RE.test(raw)) fail(`${where}: condition must be one line with no control characters or "#"`)
  if (raw !== raw.trim()) fail(`${where}: condition must not have leading or trailing whitespace`)
  return raw
}

const normalizeRole = (raw, index, roleSeen) => {
  const where = `roles[${index}]`
  if (!isPlainObject(raw)) fail(`${where}: a role object is expected`)
  const id = raw.id
  if (typeof id !== 'string' || id.length === 0) fail(`${where}.id: a non-empty string role id is required`)
  if (id.length > MAX_ROLE_ID) fail(`${where}.id: role id must be at most ${MAX_ROLE_ID} characters`)
  if (/\s/.test(id) || CONTROL_RE.test(id)) fail(`${where}.id: role id must not contain whitespace or control characters`)
  if (roleSeen.has(id)) fail(`role id "${id}" is used twice`)
  roleSeen.add(id)
  for (const key of ROLE_STRING_FIELDS) {
    const value = raw[key]
    if (value !== undefined && value !== null && typeof value !== 'string') fail(`role "${id}".${key}: a string is required when present`)
  }
  for (const key of ['tools', 'connectors']) {
    const value = raw[key]
    if (value === undefined || value === null) continue
    if (!Array.isArray(value)) fail(`role "${id}".${key}: a list of strings is required`)
    for (let i = 0; i < value.length; i += 1) {
      if (typeof value[i] !== 'string' || value[i].trim() === '') fail(`role "${id}".${key}[${i}]: a non-empty string is required`)
    }
  }
  if (raw.needs !== undefined && raw.needs !== null && !isPlainObject(raw.needs)) fail(`role "${id}".needs: an object is required when present`)
  const out = {}
  define(out, 'id', id)
  for (const key of Object.keys(raw)) {
    if (key === 'id') continue
    define(out, key, cloneData(raw[key], `role "${id}".${key}`, new Set()))
  }
  return Object.freeze(out)
}

const normalizeStage = (raw, index, stageIndex, stageIds, roleIds) => {
  const id = raw.id
  if (!Array.isArray(raw.roles)) fail(`stage "${id}".roles: a list of role ids is required`)
  if (raw.roles.length === 0) fail(`stage "${id}": at least one role is required`)
  const roleSeen = new Set()
  const roles = raw.roles.map((role, i) => {
    if (typeof role !== 'string') fail(`stage "${id}".roles[${i}]: a role id string is required (got ${describe(role)})`)
    if (/\s/.test(role) || CONTROL_RE.test(role)) fail(`stage "${id}".roles[${i}]: invalid role id ${JSON.stringify(role)}`)
    if (!roleIds.has(role)) fail(`stage "${id}": unknown role ${JSON.stringify(role)}`)
    if (roleSeen.has(role)) fail(`stage "${id}": role "${role}" is listed twice`)
    roleSeen.add(role)
    return role
  })

  const inputsRaw = raw.inputs === undefined || raw.inputs === null ? [] : raw.inputs
  if (!Array.isArray(inputsRaw)) fail(`stage "${id}".inputs: a list of stage ids is required`)
  const inputSeen = new Set()
  const inputs = inputsRaw.map((input, i) => {
    if (typeof input !== 'string') fail(`stage "${id}".inputs[${i}]: a stage id string is required (got ${describe(input)})`)
    if (!stageIds.has(input)) fail(`stage "${id}": input ${JSON.stringify(input)} is not a stage`)
    if (input === id) fail(`stage "${id}": cannot receive from itself`)
    if (inputSeen.has(input)) fail(`stage "${id}": input "${input}" is listed twice`)
    inputSeen.add(input)
    return input
  })

  const modeRaw = raw.mode === undefined || raw.mode === null ? 'once' : raw.mode
  if (typeof modeRaw !== 'string' || !MODES.includes(modeRaw)) fail(`stage "${id}".mode: expected one of ${MODE_LIST} (got ${describe(modeRaw)})`)
  const mode = modeRaw

  let adversarial = false
  if (raw.adversarial !== undefined && raw.adversarial !== null) {
    if (typeof raw.adversarial !== 'boolean') fail(`stage "${id}".adversarial: true or false is required (got ${describe(raw.adversarial)})`)
    adversarial = raw.adversarial
  }

  let maxRounds = null
  if (mode === 'untilConverged') {
    if (!Number.isInteger(raw.maxRounds) || raw.maxRounds < MIN_ROUNDS || raw.maxRounds > MAX_ROUNDS) {
      fail(`stage "${id}".maxRounds: an integer from ${MIN_ROUNDS} to ${MAX_ROUNDS} is required when mode is "untilConverged"`)
    }
    maxRounds = raw.maxRounds
  } else if (raw.maxRounds !== undefined && raw.maxRounds !== null) {
    fail(`stage "${id}".maxRounds: only valid when mode is "untilConverged"`)
  }

  const when = parseCondition(raw.when, `stage "${id}".when`)
  const until = parseCondition(raw.until, `stage "${id}".until`)
  if (mode !== 'untilConverged' && until !== '') fail(`stage "${id}".until: only valid when mode is "untilConverged"`)

  if (raw.loopBack !== undefined && raw.loopBack !== null && typeof raw.loopBack !== 'string') {
    fail(`stage "${id}".loopBack: a stage id string is required (got ${describe(raw.loopBack)})`)
  }
  let loopBack = ''
  if (mode === 'untilConverged') {
    const back = raw.loopBack === undefined || raw.loopBack === null || raw.loopBack === '' ? id : raw.loopBack
    if (!stageIds.has(back)) fail(`stage "${id}".loopBack: ${JSON.stringify(back)} is not a stage`)
    if (stageIndex.get(back) > stageIndex.get(id)) fail(`stage "${id}".loopBack: must name this stage or an earlier stage`)
    loopBack = back
  } else if (raw.loopBack !== undefined && raw.loopBack !== null && raw.loopBack !== '') {
    fail(`stage "${id}".loopBack: only valid when mode is "untilConverged"`)
  }

  if (mode === 'forEach' && inputs.length === 0) fail(`stage "${id}": a forEach stage needs at least one input to iterate`)
  if (adversarial) {
    if (inputs.length === 0) fail(`stage "${id}": an adversarial stage needs at least one input`)
    for (const dep of inputs) {
      if (stageIndex.get(dep) > index) fail(`stage "${id}": an adversarial stage must come after every stage it receives from ("${dep}" comes later)`)
    }
  }

  if (raw.gate !== undefined && raw.gate !== null && typeof raw.gate !== 'boolean') fail(`stage "${id}".gate: true or false is required (got ${describe(raw.gate)})`)
  if (raw.cap !== undefined && raw.cap !== null && (typeof raw.cap !== 'number' || !Number.isFinite(raw.cap))) fail(`stage "${id}".cap: a finite number is required`)

  const out = {}
  define(out, 'id', id)
  define(out, 'roles', Object.freeze(roles))
  define(out, 'mode', mode)
  define(out, 'inputs', Object.freeze(inputs))
  define(out, 'maxRounds', maxRounds)
  define(out, 'adversarial', adversarial)
  define(out, 'when', when)
  define(out, 'until', until)
  define(out, 'loopBack', loopBack)
  for (const key of Object.keys(raw)) {
    if (STAGE_KEYS.has(key)) continue
    define(out, key, cloneData(raw[key], `stage "${id}".${key}`, new Set()))
  }
  return Object.freeze(out)
}

/**
 * Validate and normalize a parsed AI Agent Team into an immutable execution plan.
 * @param {object} team parsed `{ id, specVersion, topology, roles, stages, ...metadata }`
 * @returns {object} frozen plan of the same shape (`roles` and `stages` are frozen arrays in authored order)
 * @throws {PlanError} when any id, role, input graph, bound, loop, branch sibling or topology shape is invalid
 */
export const compilePlan = (team) => {
  if (!isPlainObject(team)) fail('team: a parsed team object is expected')
  const id = validateId(team.id, 'team.id')
  if (team.specVersion !== undefined && team.specVersion !== null && team.specVersion !== 1 && team.specVersion !== 2 && team.specVersion !== '1' && team.specVersion !== '2') {
    fail(`team.specVersion: expected 1, 2, "1" or "2" when present (got ${describe(team.specVersion)})`)
  }
  if (typeof team.topology !== 'string' || !TOPOLOGIES.includes(team.topology)) {
    fail(`team.topology: expected one of ${TOPOLOGY_LIST} (got ${describe(team.topology)})`)
  }
  const topology = team.topology

  if (!Array.isArray(team.roles)) fail('team.roles: a list is required')
  if (team.roles.length === 0) fail('team.roles: at least one role is required')
  const roleSeen = new Set()
  const roles = team.roles.map((raw, i) => normalizeRole(raw, i, roleSeen))
  const roleIds = new Set(roleSeen)

  if (!Array.isArray(team.stages)) fail('team.stages: a list is required')
  if (team.stages.length === 0) fail('team.stages: at least one stage is required')
  if (team.stages.length > MAX_STAGES) fail(`team.stages: at most ${MAX_STAGES} stages are allowed`)

  const stageIndex = new Map()
  team.stages.forEach((raw, i) => {
    if (!isPlainObject(raw)) fail(`stages[${i}]: a stage object is expected`)
    const stageId = validateId(raw.id, `stages[${i}].id`)
    if (stageIndex.has(stageId)) fail(`stage id "${stageId}" is used twice`)
    stageIndex.set(stageId, i)
  })
  const stageIds = new Set(stageIndex.keys())
  const stages = team.stages.map((raw, i) => normalizeStage(raw, i, stageIndex, stageIds, roleIds))

  // Inputs must form a directed acyclic graph. File order is preserved; only the dependency edges are checked.
  const byId = new Map(stages.map((stage) => [stage.id, stage]))
  const mark = new Map()
  const trail = []
  const visit = (stageId) => {
    const state = mark.get(stageId) || 0
    if (state === 1) {
      const at = trail.indexOf(stageId)
      fail(`stages: inputs form a cycle (${trail.slice(at).concat(stageId).join(' -> ')})`)
    }
    if (state === 2) return
    mark.set(stageId, 1)
    trail.push(stageId)
    for (const dep of byId.get(stageId).inputs) visit(dep)
    trail.pop()
    mark.set(stageId, 2)
  }
  for (const stage of stages) visit(stage.id)

  // A decision group is every stage with a `when` and the same set of inputs. At most one else, and never else alone.
  const groups = new Map()
  for (const stage of stages) {
    if (stage.when === '') continue
    const key = stage.inputs.slice().sort().join('\u0000')
    const group = groups.get(key)
    if (group === undefined) groups.set(key, [stage])
    else group.push(stage)
  }
  for (const group of groups.values()) {
    const elses = group.filter((stage) => ELSE_WORDS.includes(stage.when.toLowerCase()))
    if (elses.length > 1) fail(`stages ${elses.map((stage) => `"${stage.id}"`).join(', ')}: an "else" branch may appear only once for the same inputs`)
    if (elses.length === 1 && group.length === 1) fail(`stage "${elses[0].id}": an "else" branch needs another sibling with the same inputs and a "when" condition`)
  }

  // The five shapes: topology names the rendering and the stages must be able to realize it.
  if (topology === 'pool') {
    for (const stage of stages) {
      if (stage.inputs.length > 0) fail(`topology "pool" allows no inputs, but stage "${stage.id}" receives from ${stage.inputs.map((input) => `"${input}"`).join(', ')}`)
    }
  }
  if (topology === 'adversarial' && !stages.some((stage) => stage.adversarial)) fail('topology "adversarial" requires at least one stage with adversarial: true')
  if (topology === 'mapreduce' && !stages.some((stage) => stage.mode === 'forEach')) fail('topology "mapreduce" requires at least one stage with mode "forEach"')
  if (topology === 'loop' && !stages.some((stage) => stage.mode === 'untilConverged')) fail('topology "loop" requires at least one stage with mode "untilConverged"')

  const plan = {}
  define(plan, 'id', id)
  if (has(team, 'specVersion')) define(plan, 'specVersion', team.specVersion)
  define(plan, 'topology', topology)
  define(plan, 'roles', Object.freeze(roles))
  define(plan, 'stages', Object.freeze(stages))
  for (const key of Object.keys(team)) {
    if (TOP_KEYS.has(key)) continue
    define(plan, key, cloneData(team[key], `team.${key}`, new Set()))
  }
  return Object.freeze(plan)
}
