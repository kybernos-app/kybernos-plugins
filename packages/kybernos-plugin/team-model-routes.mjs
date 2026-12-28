// Each member of an Agent Team runs on the model its role names in the team's `kyber.yml` (provider + model), and its replacement
// (`fallback`, bare for the role's own provider or `provider/model`) is authorized by the same rule: only routes a team names are added.
//
// The Team Lead starts a member with the `subagent` tool and passes that route. DSH refuses any explicit child route that its own
// « Subagent → Model selection » setting (namespace `subagent-model-selection-settings`) does not authorize; with the setting off (the
// shipped default), only the parent's own route is allowed. So every member silently ran on the chat's model (lot 8 team run,
// 2026-12-11: « child LLM route kybernos/ling-3.0-flash is not allowed »).
//
// This module keeps that DSH setting in step with the teams, through the settings service (no engine patch):
//   · every route a team role names is in `allowedModels`, and the setting is on as soon as one team names a route;
//   · the routes the person added by hand are never removed; only the ones added here and no longer named by any team are;
//   · when this module turned the setting on and no team names a route any more, it turns it off again;
//   · while the setting is on, a `subagent` call that names its own parent's route, or a route a team names, is authorized just in
//     time (a team edited since the last sync, or a plain chat that passes its own model: what worked with the setting off still works).
// What was added here is written in `<home>/kybernos/team-model-routes.json`, so a later sync knows what is its own.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const NS = 'subagent-model-selection-settings'
const TEAM_ID = /^[a-z0-9][a-z0-9-]{0,62}$/
const ROUTE_PART = /^[A-Za-z0-9][A-Za-z0-9._:@/+-]{0,199}$/

const indent = (l) => l.length - l.replace(/^ +/, '').length
const unquote = (v) => String(v).trim().replace(/\s+#.*$/, '').replace(/^["']|["']$/g, '').trim()
const key = (r) => r.provider + '\u0000' + r.model
const errText = (e) => (e && e.message ? String(e.message) : String(e))

/** The `{ provider, model }` routes the roles of one `kyber.yml` name (both set, plain ids), then each role's fallback route. A small reader
 *  for the block style the team pages write; anything else is skipped. */
export const routesOfKyber = (text) => {
  const lines = String(text || '').replace(/\r/g, '').split('\n')
  const out = []
  let i = lines.findIndex((l) => /^roles:\s*$/.test(l))
  if (i < 0) return out
  let cur = null
  let keyAt = -1
  const push = () => {
    if (cur !== null && ROUTE_PART.test(cur.provider) && ROUTE_PART.test(cur.model)) out.push({ provider: cur.provider, model: cur.model })
    if (cur !== null && cur.fallback !== '') {
      const at = cur.fallback.indexOf('/')
      const provider = at > 0 ? cur.fallback.slice(0, at) : cur.provider
      const model = at > 0 ? cur.fallback.slice(at + 1) : cur.fallback
      if (ROUTE_PART.test(provider) && ROUTE_PART.test(model) && !(provider === cur.provider && model === cur.model)) out.push({ provider, model })
    }
  }
  for (i = i + 1; i < lines.length; i += 1) {
    const l = lines[i]
    if (l.trim() === '' || /^\s*#/.test(l)) continue
    if (indent(l) === 0) break
    const item = /^(\s*)-\s+(.*)$/.exec(l)
    if (item !== null && (cur === null || item[1].length < keyAt)) {
      push()
      cur = { provider: '', model: '', fallback: '' }
      keyAt = item[1].length + 2
      const inline = /^(provider|model|fallback):\s*(.+)$/.exec(item[2])
      if (inline !== null) cur[inline[1]] = unquote(inline[2])
      continue
    }
    if (cur === null || indent(l) !== keyAt) continue
    const kv = /^\s*(provider|model|fallback):\s*(.+)$/.exec(l)
    if (kv !== null) cur[kv[1]] = unquote(kv[2])
  }
  push()
  return out
}

/** Every route the Agent Teams under `<home>/kybers` name, once each, in a stable order. Never throws. */
export const teamRoutes = (home) => {
  const root = join(home, 'kybers')
  let names = []
  try { names = readdirSync(root).sort() } catch (e) { return [] }
  const seen = new Set()
  const out = []
  for (const name of names) {
    if (!TEAM_ID.test(name)) continue
    for (const file of ['kyber.yml', 'kyber.yaml']) {
      const f = join(root, name, file)
      let text = null
      try { if (!statSync(f).isFile()) continue; text = readFileSync(f, 'utf8') } catch (e) { continue }
      for (const r of routesOfKyber(text)) { if (!seen.has(key(r))) { seen.add(key(r)); out.push(r) } }
      break
    }
  }
  return out
}

/** The setting as DSH runs it: `{ enabled, allowedModels }`, or null when it cannot be read. */
export const readSetting = (settings) => {
  if (settings === null || settings === undefined) return null
  try {
    let value
    if (typeof settings.get === 'function') value = settings.get(NS)
    else if (typeof settings.describe === 'function') {
      const form = (settings.describe() || []).find((f) => f !== null && typeof f === 'object' && f.ns === NS)
      if (form === undefined) return null
      value = form.value
    } else return null
    if (value === null || typeof value !== 'object') return { enabled: false, allowedModels: [] }
    const allowedModels = Array.isArray(value.allowedModels)
      ? value.allowedModels.filter((r) => r !== null && typeof r === 'object' && typeof r.provider === 'string' && typeof r.model === 'string').map((r) => ({ provider: r.provider, model: r.model }))
      : []
    return { enabled: value.enabled === true, allowedModels }
  } catch (e) { return null }
}

const readMark = (file) => {
  try {
    const m = JSON.parse(readFileSync(file, 'utf8'))
    return {
      added: Array.isArray(m.added) ? m.added.filter((r) => r && typeof r.provider === 'string' && typeof r.model === 'string').map((r) => ({ provider: r.provider, model: r.model })) : [],
      enabledByUs: m.enabledByUs === true,
    }
  } catch (e) { return { added: [], enabledByUs: false } }
}
const writeMark = (file, mark) => {
  try {
    mkdirSync(dirname(file), { recursive: true })
    const tmp = file + '.tmp-' + process.pid
    writeFileSync(tmp, JSON.stringify(mark, null, 2) + '\n')
    renameSync(tmp, file)
    return true
  } catch (e) { return false }
}

/**
 * The next state of the setting, pure. `needed`: the routes the teams name; `extra`: routes to authorize now on top (a just-in-time call).
 * @returns {{ enabled: boolean, allowedModels: Array<{provider:string,model:string}>, mark: {added: Array, enabledByUs: boolean}, changed: boolean }}
 */
export const plan = (current, mark, needed, extra = []) => {
  const want = new Map()
  for (const r of needed.concat(extra)) want.set(key(r), r)
  const ours = new Map(mark.added.map((r) => [key(r), r]))
  const had = new Map(current.allowedModels.map((r) => [key(r), r]))
  const allowed = new Map()
  // Keep what was there, less what this module added and no team names any more.
  for (const [k, r] of had) { if (ours.has(k) && !want.has(k)) continue; allowed.set(k, r) }
  const added = new Map()
  for (const [k, r] of want) {
    if (!allowed.has(k)) { allowed.set(k, r); added.set(k, r) } else if (ours.has(k)) added.set(k, r)
  }
  let enabled = current.enabled
  let enabledByUs = mark.enabledByUs && current.enabled
  if (want.size > 0 && !enabled) { enabled = true; enabledByUs = true }
  if (want.size === 0 && enabledByUs) { enabled = false; enabledByUs = false }
  // On with an empty list makes DSH refuse EVERY delegation (INVALID_MODEL_SELECTION_SETTINGS): never leave it so.
  if (enabled && allowed.size === 0) { enabled = false; enabledByUs = false }
  const allowedModels = [...allowed.values()]
  const sameList = allowedModels.length === current.allowedModels.length && allowedModels.every((r) => had.has(key(r)))
  return {
    enabled,
    allowedModels,
    mark: { added: [...added.values()], enabledByUs },
    changed: enabled !== current.enabled || !sameList,
  }
}

/**
 * Keeps the DSH setting in step with the teams. Never throws.
 * @param {{ settings: any, home: string, extra?: Array<{provider:string,model:string}>, markFile?: string }} o
 * @returns {Promise<{ ok: boolean, wrote?: boolean, enabled?: boolean, routes?: number, added?: number, reason?: string }>}
 */
export const syncTeamModelRoutes = async (o) => {
  try {
    const settings = o.settings
    if (settings === null || settings === undefined || typeof settings.mutate !== 'function') return { ok: false, reason: 'settings.mutate unavailable' }
    const current = readSetting(settings)
    if (current === null) return { ok: false, reason: 'namespace ' + NS + ' not served' }
    const markFile = o.markFile || join(o.home, 'kybernos', 'team-model-routes.json')
    const mark = readMark(markFile)
    const needed = teamRoutes(o.home)
    const next = plan(current, mark, needed, Array.isArray(o.extra) ? o.extra : [])
    if (next.changed) {
      await settings.mutate(NS, [
        { op: 'set', path: ['enabled'], value: next.enabled },
        { op: 'set', path: ['allowedModels'], value: next.allowedModels.map((r) => ({ provider: r.provider, model: r.model })) },
      ], undefined)
    }
    const markChanged = JSON.stringify(next.mark) !== JSON.stringify(mark)
    if (markChanged || (next.changed && !existsSync(markFile))) writeMark(markFile, next.mark)
    return { ok: true, wrote: next.changed, enabled: next.enabled, routes: next.allowedModels.length, added: next.mark.added.length }
  } catch (e) { return { ok: false, reason: errText(e) } }
}

/** The route a `subagent` call names explicitly, or null. */
export const routeOfCall = (exec) => {
  if (exec === null || typeof exec !== 'object' || exec.name !== 'subagent') return null
  const a = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
  return typeof a.provider === 'string' && typeof a.model === 'string' && ROUTE_PART.test(a.provider) && ROUTE_PART.test(a.model) ? { provider: a.provider, model: a.model } : null
}

/** The calling agent's own route (what DSH lets a child inherit), or null. */
const parentRoute = (exec) => {
  try {
    const m = exec.agent && exec.agent.model && typeof exec.agent.model.current === 'function' ? exec.agent.model.current() : null
    return m && typeof m.provider === 'string' && typeof m.model === 'string' ? { provider: m.provider, model: m.model } : null
  } catch (e) { return null }
}

/**
 * The `tools/pre-execute` handler: a `subagent` call that names a route DSH would refuse is authorized first, when that route is one a team
 * names or the caller's own. Any other route is left to DSH's own refusal. Never blocks the call.
 * @param {{ settings: () => any, home: () => string, log?: (s: string) => void }} io
 */
export const createSubagentRouteGate = (io) => async (exec, next) => {
  try {
    const route = routeOfCall(exec)
    if (route !== null) {
      const settings = io.settings()
      const current = readSetting(settings)
      const allowed = current !== null && current.enabled && current.allowedModels.some((r) => key(r) === key(route))
      if (current !== null && !allowed) {
        const own = parentRoute(exec)
        const home = io.home()
        const isOwn = own !== null && key(own) === key(route)
        const isTeam = teamRoutes(home).some((r) => key(r) === key(route))
        // Setting off and the caller's own route: DSH already allows it. Only a team route or (setting on) the caller's own needs adding.
        if (isTeam || (isOwn && current.enabled)) {
          const out = await syncTeamModelRoutes({ settings, home, extra: isTeam ? [] : [route] })
          if (typeof io.log === 'function') io.log('team model routes: ' + route.provider + '/' + route.model + (out.ok ? ' authorized' : ' not authorized — ' + out.reason))
        }
      }
    }
  } catch (e) { /* never break a call */ }
  return next()
}
