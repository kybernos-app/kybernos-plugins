// Pure routing helpers for AI Agents and Teams at the Kybernos Connect runtime.
// A team may name an explicit coordinator in `.kyber-ui.json` (`coordinator`), or one of its roles may declare
// `kind: lead` / `kind: coordinator` in `kyber.yml`. A role may name a replacement model (`fallback`) as a bare
// model id (same provider as the role) or as `provider/model`; the same provider+model as the primary is never a
// replacement, so a single turn can never bounce between two identical routes.
const PROVIDER_RE = /^[A-Za-z0-9][A-Za-z0-9._:@+-]{0,99}$/
const MODEL_RE = /^[A-Za-z0-9][A-Za-z0-9._:@+\/~-]{0,199}$/
const clean = (v) => (typeof v === 'string' ? v.trim() : '')

export const isLeadRole = (role) => typeof role?.kind === 'string' && /^(team[ -]?)?(lead(er)?|coordinat(?:or|eur))$/i.test(role.kind.trim())

/** The role's own explicit route, or null when it declares none (or an unusable one: the chat default then answers). */
export function roleRoute (role) {
  if (role === null || typeof role !== 'object') return null
  const provider = clean(role.provider)
  const model = clean(role.model)
  if (!PROVIDER_RE.test(provider) || !MODEL_RE.test(model)) return null
  return { provider, model }
}

/** The role's replacement route, or null when absent, malformed, or identical to the role's primary route. */
export function fallbackRouteOf (role) {
  if (role === null || typeof role !== 'object') return null
  const raw = clean(role.fallback)
  if (raw === '') return null
  let provider = clean(role.provider)
  let model = raw
  const at = raw.indexOf('/')
  if (at >= 0) {
    provider = clean(raw.slice(0, at))
    model = clean(raw.slice(at + 1))
  }
  if (!PROVIDER_RE.test(provider) || !MODEL_RE.test(model)) return null
  if (provider === clean(role.provider) && model === clean(role.model)) return null
  const route = { provider, model }
  const level = clean(role.fallbackReasoningEffort)
  return level === '' ? route : { ...route, reasoningEffort: level }
}

export function withLevel (route, level) {
  if (route === null || route === undefined) return null
  const v = clean(level)
  return v === '' ? route : { ...route, reasoningEffort: v }
}

/** Valid roles of a team, once each by id, in author order. */
export function rolesOfTeam (team) {
  const seen = new Set()
  const out = []
  for (const r of Array.isArray(team?.roles) ? team.roles : []) {
    if (r === null || typeof r !== 'object') continue
    const id = clean(r.id)
    if (id === '' || seen.has(id)) continue
    seen.add(id)
    out.push({ ...r, id })
  }
  return out
}

/**
 * The role that answers and routes work for a team: the explicit coordinator when it still names a role,
 * else a role whose kind is lead/coordinator, else the only role; null for a multi-role team with none
 * (the chat agent leads it, as before).
 */
export function coordinatorRoleOf (team) {
  const roles = rolesOfTeam(team)
  const id = clean(team?.coordinator)
  if (id !== '') {
    const picked = roles.find((r) => r.id === id)
    if (picked !== undefined) return picked
  }
  return roles.find(isLeadRole) ?? (roles.length === 1 ? roles[0] : null)
}
