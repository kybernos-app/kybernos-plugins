// How long an AI agent thinks before it answers: the level of its main model and the one of its fallback, kept with the role in `kyber.yml`
// (`reasoningEffort`, `fallbackReasoningEffort`). The levels are the model's own: another model has others, and some have none.
//
// The Team Lead starts a member with the `subagent` tool and names its model; nothing makes it name the level. So the level is put on the member itself
// as it is created: the engine waits for `agent/created` before the member reads its task. A member that runs on another model than the two its role names
// (the lead chose one, or the engine refused the route) keeps the default of that model, and so does one whose model no longer has the level.

export const LEVEL_RE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/
const NAMES_MAX = 100

/** The level of a role for the model it runs on, or ''. A fallback is written as a model id alone or as `provider/model`. */
export const levelFor = (role, route) => {
  if (role === null || typeof role !== 'object' || route === null || typeof route !== 'object') return ''
  const level = (v) => (typeof v === 'string' && LEVEL_RE.test(v) ? v : '')
  if (role.model === route.model && role.provider === route.provider) return level(role.reasoningEffort)
  if (role.fallback === route.model || role.fallback === route.provider + '/' + route.model) return level(role.fallbackReasoningEffort)
  return ''
}

/** The role a member was started for, from the names its lead gave it: `[{ team, role }]`. `<team>-<role>`, `<team>:<role>`, `[<team>] <role>`, a team of one by its id, else a role id alone. */
export const rolesOfNames = (names, teams) => {
  const words = names.filter((n) => typeof n === 'string' && n.trim() !== '').map((n) => n.split('/').pop().trim().toLowerCase())
  const roleOf = (team, rest) => {
    const r = rest.replace(/^[\s:-]+/, '')
    if (r === '') return team.roles.length === 1 ? team.roles[0] : undefined
    // The longest id first: « copy » must not take what was given to « copy-editor ».
    return team.roles.filter((id) => { const i = id.toLowerCase(); return r === i || new RegExp('^[\\s:-]').test(r.slice(i.length)) && r.startsWith(i) }).sort((a, b) => b.length - a.length)[0]
  }
  for (const n of words) {
    const tag = /^\[([a-z0-9-]+)\]\s*(.*)$/.exec(n)
    const team = teams.filter((t) => (tag !== null ? t.id === tag[1] : n === t.id || n.startsWith(t.id + '-') || n.startsWith(t.id + ':'))).sort((a, b) => b.id.length - a.id.length)[0]
    if (team === undefined) continue
    const role = roleOf(team, tag !== null ? tag[2] : n.slice(team.id.length))
    if (role !== undefined) return [{ team: team.id, role }]
  }
  return teams.flatMap((t) => t.roles.filter((id) => words.includes(id.toLowerCase())).map((role) => ({ team: t.id, role })))
}

/** The levels a model offers, in its own order, and the one it takes when none is asked: `{ levels: [{ id, name }], normal }`. Never throws; no level: it does not think, or cannot be asked. */
export const levelsOf = async (llm, provider, model) => {
  const none = { levels: [], normal: '' }
  if (llm === null || llm === undefined || typeof llm.resolveModelInfo !== 'function' || !provider || !model) return none
  try {
    const r = (await llm.resolveModelInfo(provider, model))?.reasoning
    const seen = new Set()
    const levels = (Array.isArray(r?.efforts) ? r.efforts : []).filter((e) => typeof e?.id === 'string' && LEVEL_RE.test(e.id) && !seen.has(e.id) && seen.add(e.id)).map((e) => ({ id: e.id, name: typeof e.name === 'string' ? e.name.slice(0, 40) : '' }))
    return { levels, normal: typeof r?.defaultEffort === 'string' ? r.defaultEffort : '' }
  } catch (e) { return none }
}

/**
 * `io`: `llm()`, `teams()` the seam of the teams (`list()`, `resolve(id)`), `log(text)`.
 * `call`: the `tools/pre-execute` listener, which keeps the names the lead gives; `created`: the `agent/created` listener. Neither ever stops anything.
 */
export const createThinking = (io) => {
  /** parent session + description of the call → the name of the call: the member only carries the description. */
  const named = new Map()
  const call = (exec, next) => {
    try {
      const a = exec?.name === 'subagent' && exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : null
      if (a !== null && typeof a.name === 'string' && typeof a.description === 'string' && typeof exec.agent?.id === 'string') {
        named.set(exec.agent.id + '\n' + a.description, a.name)
        if (named.size > NAMES_MAX) named.delete(named.keys().next().value)
      }
    } catch (e) { /* the call goes on */ }
    return next()
  }
  const created = async ({ agent, source }) => {
    try {
      const parent = agent?.session?.header?.parentSession
      if (source !== 'startup' || typeof parent !== 'string' || typeof agent.session.ownEvents !== 'function') return
      const label = agent.session.ownEvents().find((e) => e?.type === 'subagent/descriptor')?.data?.label
      if (typeof label !== 'string') return
      const at = agent.model.current()
      const teams = io.teams()
      if (at === undefined || teams === null || teams === undefined) return
      const list = teams.list().map((t) => ({ id: t.id, roles: Array.isArray(t.roles) ? t.roles : [] }))
      const found = rolesOfNames([named.get(parent + '\n' + label), label], list).map((x) => levelFor(teams.resolve(x.team)?.roles.find((r) => r.id === x.role), at))
      // Two teams have a role of that name and want different levels: nothing says which one this is.
      if (found.length === 0 || found[0] === '' || found.some((l) => l !== found[0]) || found[0] === at.reasoningEffort) return
      if (!(await levelsOf(io.llm(), at.provider, at.model)).levels.some((l) => l.id === found[0])) return
      agent.model.select({ provider: at.provider, model: at.model, reasoningEffort: found[0] })
    } catch (e) { io.log?.('the thinking level of a member was not set: ' + String(e?.message ?? e)) }
  }
  return { call, created }
}
