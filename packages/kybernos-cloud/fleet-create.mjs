// Provisioning for Cloud & Computers: read the active workspace's actual offer/quote, then create or
// resize a computer only within the capacity the server already grants. Never calls billing or plan
// changes. No workspace id, token or server address comes from the page; every write is bound to a
// short-lived context read from the server and to a one-use preview ticket.
import { randomUUID } from 'node:crypto'

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
const SHAPE_ID = /^(p?)([0-9]{1,2})x([0-9]{1,6})([mg])$/
const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const CONTEXT_TTL_MS = 5 * 60_000
const TICKET_TTL_MS = 60_000
const MAX_PENDING = 64
const MAX_CONTEXT = 64
const MAX_ACCESS_MEMBERS = 100
const MAX_ALLOW = 20
const NAME_MAX = 60

const ICONS = Object.freeze(['cloud', 'screen', 'work', 'chart', 'shop', 'rocket', 'web', 'search', 'chat', 'mail', 'phone', 'calendar', 'book', 'code', 'camera', 'music', 'home', 'heart'])
const COLORS = Object.freeze(['ink', 'blue', 'green', 'yellow', 'orange', 'pink', 'violet'])
const USE_CASES = Object.freeze(['productivity', 'automation', 'business', 'calls', 'apps', 'studio', 'dashboards', 'customers', 'website', 'files', 'database'])
const ACCESS = Object.freeze(['me', 'some', 'admins', 'all'])
const MODES = Object.freeze(['sleep', 'always'])
const NETWORK_MODES = Object.freeze(['closed', 'list', 'public'])

/** Every error code this helper may return. Anything the server says outside it becomes forbidden/refused/unavailable. */
export const PROVISION_ERRORS = Object.freeze([
  'invalid_request', 'invalid_name', 'invalid_region', 'invalid_shape', 'invalid_disk',
  'invalid_network_allow', 'invalid_budget', 'invalid_members', 'not_connected',
  'forbidden', 'not_found', 'stale', 'busy', 'unavailable', 'uncertain', 'refused',
  'rate_limited', 'computers_disabled', 'computers_no_provider', 'computers_not_in_plan',
  'computers_off_for_workspace', 'computers_admin_only', 'computers_not_chosen',
  'computer_limit', 'computer_not_bought', 'always_on_limit', 'computers_daily_cap',
  'name_taken', 'computer_deleting', 'computer_not_ready', 'shape_not_in_plan',
  'disk_not_in_plan', 'member_limit_shape', 'member_limit_disk', 'member_limit_region',
  'member_limit_always', 'member_limit_budget', 'run_hours_exhausted',
  'budget_exhausted', 'extra_cap_exhausted', 'plan_required', 'owner_left',
  'not_a_member', 'too_many_members',
])
const KNOWN = new Set(PROVISION_ERRORS)

const CREATE_KEYS = new Set([
  'name', 'mode', 'shape', 'disk_gb', 'region', 'access', 'access_members', 'icon', 'color',
  'use_case', 'network', 'idle_suspend_seconds', 'budget_nano', 'hours', 'context', 'confirm', 'ticket',
])
const RESIZE_KEYS = new Set(['id', 'shape', 'context', 'confirm', 'ticket'])

const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value)
const fail = error => ({ ok: false, error: KNOWN.has(error) ? error : 'refused' })

const shapeIdOf = (kind, cpus, memoryMb) =>
  (kind === 'performance' ? 'p' : '') + String(cpus) + 'x' +
  (memoryMb % 1024 === 0 ? String(memoryMb / 1024) + 'g' : String(memoryMb) + 'm')

const shapeInfoOf = (id, sizes) => {
  const m = typeof id === 'string' ? SHAPE_ID.exec(id) : null
  if (m === null) return null
  const kind = m[1] === 'p' ? 'performance' : 'shared'
  const cpus = Number(m[2])
  const memoryMb = m[4] === 'g' ? Number(m[3]) * 1024 : Number(m[3])
  const rule = sizes !== null && typeof sizes === 'object' ? sizes[kind] : null
  if (!rule || !Array.isArray(rule.cpus) || !rule.cpus.includes(cpus)) return null
  if (memoryMb % rule.step_mb !== 0 || memoryMb < rule.min_mb_per_cpu * cpus || memoryMb > rule.max_mb_per_cpu * cpus) return null
  if (shapeIdOf(kind, cpus, memoryMb) !== id) return null
  return { id, kind, cpus, memory_gb: memoryMb / 1024, memory_mb: memoryMb }
}

// The server's hidden-character rule for a name: controls, DEL and bidi/zero-width format characters.
const hiddenChar = cp =>
  cp <= 0x1f || cp === 0x7f ||
  (cp >= 0x200b && cp <= 0x200f) || (cp >= 0x2028 && cp <= 0x202e) ||
  (cp >= 0x2066 && cp <= 0x2069) || cp === 0xfeff

function cleanName(value) {
  if (typeof value !== 'string') return null
  let text = ''
  for (const ch of value) text += hiddenChar(ch.codePointAt(0) ?? 0) ? ' ' : ch
  const one = text.replace(/\s+/gu, ' ').trim()
  if (one === '' || [...one].length > NAME_MAX || /[<>]/.test(one)) return null
  return one
}

// Mirrors the server's public-host allow-list: no IPs, local/internal names or metadata address.
function cleanAllow(list) {
  if (!Array.isArray(list) || list.length > MAX_ALLOW) return null
  const out = new Set()
  for (const raw of list) {
    if (typeof raw !== 'string') return null
    // Like the existing computer-settings helper, accept a pasted address and keep only its host name.
    const h = raw.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')
    const labels = h.split('.')
    const bad = h.length > 253 || labels.length < 2 || !labels.every(l => HOST_LABEL.test(l)) ||
      /^[0-9.]+$/.test(h) || ['local', 'internal', 'localhost'].includes(labels[labels.length - 1]) ||
      h === 'metadata.google.internal'
    if (bad) return null
    out.add(h)
  }
  if (out.size > MAX_ALLOW) return null
  return [...out].sort()
}

function parseNetwork(raw) {
  if (raw === undefined) return { ok: true, value: { mode: 'closed', allow: [] } }
  if (!isPlain(raw) || !NETWORK_MODES.includes(raw.mode)) return fail('invalid_request')
  if (raw.allow !== undefined && !Array.isArray(raw.allow)) return fail('invalid_network_allow')
  const allow = raw.allow === undefined ? [] : cleanAllow(raw.allow)
  if (allow === null) return fail('invalid_network_allow')
  if (raw.mode !== 'list' && allow.length > 0) return fail('invalid_network_allow')
  return { ok: true, value: { mode: raw.mode, allow } }
}

function normaliseRule(raw) {
  if (!isPlain(raw)) return null
  const cpus = Array.isArray(raw.cpus) ? [...new Set(raw.cpus.filter(n => Number.isInteger(n) && n > 0 && n <= 64))].sort((a, b) => a - b) : []
  const min = raw.min_mb_per_cpu, max = raw.max_mb_per_cpu, step = raw.step_mb
  if (!cpus.length || !Number.isInteger(min) || !Number.isInteger(max) || !Number.isInteger(step) || min <= 0 || max < min || step <= 0) return null
  return { cpus, min_mb_per_cpu: min, max_mb_per_cpu: max, step_mb: step }
}

function normaliseCatalogue(raw) {
  if (!isPlain(raw) || !isFiniteNumber(raw.max_memory_gb) || raw.max_memory_gb < 0 || !isFiniteNumber(raw.max_disk_gb) || raw.max_disk_gb < 0) {
    return { ok: false, error: 'unavailable' }
  }
  const regions = []
  for (const item of Array.isArray(raw.regions) ? raw.regions : []) {
    if (!isPlain(item) || typeof item.code !== 'string' || item.code === '' || item.code.length > 24) continue
    regions.push({
      code: item.code,
      city: typeof item.city === 'string' ? item.city.slice(0, 80) : '',
      country: typeof item.country === 'string' ? item.country.slice(0, 80) : '',
      country_code: typeof item.country_code === 'string' ? item.country_code.slice(0, 8) : '',
      area: ['europe', 'north_america', 'asia_pacific', 'other'].includes(item.area) ? item.area : 'other',
      eu: item.eu === true,
      lat: isFiniteNumber(item.lat) ? item.lat : 0,
      lon: isFiniteNumber(item.lon) ? item.lon : 0,
    })
  }
  const sizesRaw = isPlain(raw.sizes) ? raw.sizes : {}
  const sizes = { shared: normaliseRule(sizesRaw.shared), performance: normaliseRule(sizesRaw.performance) }
  const disk = Array.isArray(raw.disk_gb)
    ? [...new Set(raw.disk_gb.filter(n => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
    : []
  const shapes = []
  for (const item of Array.isArray(raw.shapes) ? raw.shapes : []) {
    if (!isPlain(item) || typeof item.id !== 'string' || !['shared', 'performance'].includes(item.kind) ||
        !Number.isInteger(item.cpus) || item.cpus <= 0 || !Number.isInteger(item.memory_mb) || item.memory_mb <= 0) continue
    shapes.push({
      id: item.id, kind: item.kind, cpus: item.cpus,
      memory_gb: isFiniteNumber(item.memory_gb) ? item.memory_gb : item.memory_mb / 1024,
      memory_mb: item.memory_mb,
    })
  }
  // Only used when the server sent no rule for a kind (older/partial answer): entries it explicitly listed.
  const shapeFallback = new Map()
  for (const s of shapes) {
    if (sizes[s.kind] || shapeIdOf(s.kind, s.cpus, s.memory_mb) !== s.id) continue
    shapeFallback.set(s.id, { id: s.id, kind: s.kind, cpus: s.cpus, memory_gb: s.memory_mb / 1024, memory_mb: s.memory_mb })
  }
  return {
    ok: true,
    catalogue: { regions, shapes, sizes, disk_gb: disk, max_memory_gb: raw.max_memory_gb, max_disk_gb: raw.max_disk_gb },
    shapeFallback,
  }
}

function normalisePlaces(raw) {
  if (raw === null || raw === undefined) return { ok: true, places: null }
  if (!isPlain(raw) || !Array.isArray(raw.all) || !Array.isArray(raw.free)) return { ok: false, error: 'unavailable' }
  const placeOf = item => {
    if (!isPlain(item) || typeof item.shape !== 'string' || item.shape === '' || !Number.isInteger(item.disk_gb) || item.disk_gb <= 0) return null
    return { shape: item.shape, disk_gb: item.disk_gb }
  }
  const all = []
  for (const item of raw.all) { const p = placeOf(item); if (p === null) return { ok: false, error: 'unavailable' }; all.push(p) }
  const free = []
  for (const item of raw.free) { const p = placeOf(item); if (p === null) return { ok: false, error: 'unavailable' }; free.push(p) }
  return { ok: true, places: { all, free } }
}

function normaliseMemberLimits(raw) {
  if (!isPlain(raw) || Object.keys(raw).length === 0) return null
  return {
    max_shape: typeof raw.max_shape === 'string' ? raw.max_shape : null,
    max_disk_gb: Number.isInteger(raw.max_disk_gb) ? raw.max_disk_gb : null,
    budget_usd: Number.isInteger(raw.budget_usd) ? raw.budget_usd : null,
    max_awake_hours_per_day: Number.isInteger(raw.max_awake_hours_per_day) ? raw.max_awake_hours_per_day : null,
    allow_screen: typeof raw.allow_screen === 'boolean' ? raw.allow_screen : null,
    allow_gpu: typeof raw.allow_gpu === 'boolean' ? raw.allow_gpu : null,
    regions: Array.isArray(raw.regions) ? raw.regions.filter(r => typeof r === 'string').slice(0, 100) : null,
  }
}

function lookupShape(norm, id) {
  const ruled = shapeInfoOf(id, norm.catalogue.sizes)
  if (ruled !== null) return ruled
  return norm.shapeFallback.get(id) || null
}

function generatedShapes(norm) {
  const out = []
  const seen = new Set()
  let ruled = false
  for (const kind of ['shared', 'performance']) {
    const rule = norm.catalogue.sizes[kind]
    if (!rule) continue
    ruled = true
    for (const cpus of rule.cpus) {
      for (let mb = rule.min_mb_per_cpu * cpus; mb <= rule.max_mb_per_cpu * cpus; mb += rule.step_mb) {
        if (mb % rule.step_mb !== 0 || mb / 1024 > norm.catalogue.max_memory_gb + 1e-9) continue
        const id = shapeIdOf(kind, cpus, mb)
        const info = shapeInfoOf(id, norm.catalogue.sizes)
        if (info !== null && !seen.has(id)) { seen.add(id); out.push(info) }
      }
    }
  }
  if (!ruled) {
    for (const info of norm.shapeFallback.values()) {
      if (info.memory_gb <= norm.catalogue.max_memory_gb + 1e-9 && !seen.has(info.id)) { seen.add(info.id); out.push(info) }
    }
  }
  return out
}

function buildChoices(norm) {
  if (norm.places !== null) {
    return { offers: norm.places.free.map(p => ({ shape: p.shape, disk_gb: p.disk_gb })) }
  }
  const shapes = generatedShapes(norm)
  const disks = norm.catalogue.disk_gb.filter(d => d <= norm.catalogue.max_disk_gb + 1e-9)
  const offers = []
  for (const shape of shapes) for (const disk of disks) offers.push({ shape: shape.id, disk_gb: disk })
  return { offers }
}

function normaliseWorkspace(body, role) {
  if (!isPlain(body) || !Array.isArray(body.computers) || !isPlain(body.policy) || !isPlain(body.standing)) return { ok: false, error: 'unavailable' }
  const raw = body.standing
  if (typeof raw.can_create !== 'boolean') return { ok: false, error: 'unavailable' }
  const catRes = normaliseCatalogue(raw.catalogue)
  if (!catRes.ok) return catRes
  const placesRes = normalisePlaces(raw.places)
  if (!placesRes.ok) return placesRes
  const rows = []
  for (const row of body.computers) {
    if (!isPlain(row) || typeof row.id !== 'string') continue
    rows.push({
      id: row.id,
      name: typeof row.name === 'string' ? row.name.slice(0, 80) : '',
      owner: typeof row.owner_user_id === 'string' ? row.owner_user_id : null,
      kind: typeof row.kind === 'string' ? row.kind : 'cloud',
      state: typeof row.state === 'string' ? row.state : null,
      desired: typeof row.desired === 'string' ? row.desired : null,
      shape: typeof row.shape === 'string' ? row.shape : null,
      disk_gb: Number.isInteger(row.disk_gb) && row.disk_gb > 0 ? row.disk_gb : null,
      region: typeof row.region === 'string' ? row.region : null,
      mode: MODES.includes(row.mode) ? row.mode : null,
      resizing: row.resizing === true,
      access: ACCESS.includes(row.access) ? row.access : null,
    })
  }
  rows.sort((a, b) => a.id.localeCompare(b.id))
  const trial = isPlain(raw.trial) && isFiniteNumber(raw.trial.minutes_per_day) && isFiniteNumber(raw.trial.used_minutes_today)
    ? { minutes_per_day: raw.trial.minutes_per_day, used_minutes_today: raw.trial.used_minutes_today }
    : null
  const standing = {
    can_create: raw.can_create,
    reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 64) : null,
    max_per_user: Number.isInteger(raw.max_per_user) && raw.max_per_user >= 0 ? raw.max_per_user : 0,
    always_on_per_user: Number.isInteger(raw.always_on_per_user) && raw.always_on_per_user >= 0 ? raw.always_on_per_user : 0,
    run_hours_per_month: isFiniteNumber(raw.run_hours_per_month) ? raw.run_hours_per_month : 0,
    runs_per_month: isFiniteNumber(raw.runs_per_month) ? raw.runs_per_month : 0,
    trial,
    owned: Number.isInteger(raw.owned) && raw.owned >= 0 ? raw.owned : 0,
    provider: typeof raw.provider === 'string' ? raw.provider.slice(0, 40) : null,
    regions: Array.isArray(raw.regions) ? raw.regions.filter(r => typeof r === 'string').slice(0, 100) : [],
  }
  const policyRaw = body.policy
  const policy = {
    enabled: policyRaw.enabled === true,
    who_creates: ['admins', 'any', 'chosen'].includes(policyRaw.who_creates) ? policyRaw.who_creates : 'admins',
    member_limits: normaliseMemberLimits(policyRaw.member_limits),
    rotate_days: Number.isInteger(policyRaw.rotate_days) ? policyRaw.rotate_days : null,
    approval_ttl_hours: Number.isInteger(policyRaw.approval_ttl_hours) ? policyRaw.approval_ttl_hours : null,
  }
  const norm = {
    role,
    catalogue: catRes.catalogue,
    shapeFallback: catRes.shapeFallback,
    places: placesRes.places,
    standing,
    policy,
    rows,
  }
  norm.choices = buildChoices(norm)
  norm.fp = JSON.stringify({
    v: 1,
    role,
    catalogue: norm.catalogue,
    places: norm.places,
    standing,
    policy,
    rows,
  })
  return { ok: true, snapshot: norm }
}

function readQuoteBody(raw) {
  if (!isPlain(raw) || !Number.isInteger(raw.price_usd) || raw.price_usd < 0 ||
      typeof raw.included !== 'boolean' || typeof raw.charged !== 'boolean' ||
      (raw.basis !== 'always_on' && raw.basis !== 'awake_hours') ||
      !(raw.awake_hours === null || (isFiniteNumber(raw.awake_hours) && raw.awake_hours >= 0))) return null
  return { price_usd: raw.price_usd, included: raw.included, basis: raw.basis, awake_hours: raw.awake_hours, charged: raw.charged }
}

function summaryOf(computer) {
  return {
    id: typeof computer.id === 'string' ? computer.id : null,
    name: typeof computer.name === 'string' ? computer.name.slice(0, 80) : '',
    state: typeof computer.state === 'string' ? computer.state : null,
    desired: typeof computer.desired === 'string' ? computer.desired : null,
    shape: typeof computer.shape === 'string' ? computer.shape : null,
    disk_gb: Number.isInteger(computer.disk_gb) ? computer.disk_gb : null,
    region: typeof computer.region === 'string' ? computer.region : null,
    mode: MODES.includes(computer.mode) ? computer.mode : null,
    resizing: computer.resizing === true,
  }
}

function parseCreateInput(raw, account) {
  const invalid = error => ({ ok: false, error })
  const name = cleanName(raw.name)
  if (name === null) return invalid('invalid_name')
  const mode = raw.mode === undefined ? 'sleep' : raw.mode
  if (!MODES.includes(mode)) return invalid('invalid_request')
  const icon = raw.icon
  if (icon !== undefined && !ICONS.includes(icon)) return invalid('invalid_request')
  const color = raw.color
  if (color !== undefined && !COLORS.includes(color)) return invalid('invalid_request')
  const useCase = raw.use_case
  if (useCase !== undefined && !USE_CASES.includes(useCase)) return invalid('invalid_request')
  const access = raw.access === undefined ? 'admins' : raw.access
  if (!ACCESS.includes(access)) return invalid('invalid_request')
  let members = null
  if (raw.access_members !== undefined) {
    if (!Array.isArray(raw.access_members) || access !== 'some') return invalid('invalid_members')
    const ids = []
    const seen = new Set()
    for (const member of raw.access_members) {
      if (typeof member !== 'string' || !UUID.test(member)) return invalid('invalid_members')
      const key = member.toLowerCase()
      if (!seen.has(key)) { seen.add(key); ids.push(member) }
    }
    if (ids.length === 0 || ids.length > MAX_ACCESS_MEMBERS) return invalid('invalid_members')
    members = ids
  }
  if (access === 'some') {
    if (!members || members.length === 0) return invalid('invalid_members')
    if (typeof account === 'string' && account !== '' && members.every(m => m.toLowerCase() === account.toLowerCase())) return invalid('invalid_members')
  }
  const net = parseNetwork(raw.network)
  if (!net.ok) return net
  let idle = raw.idle_suspend_seconds
  if (idle !== undefined && (!Number.isInteger(idle) || idle < 30 || idle > 3600)) return invalid('invalid_request')
  let budgetNano
  if (raw.budget_nano !== undefined) {
    if (raw.budget_nano === null) budgetNano = null
    else if (typeof raw.budget_nano === 'string' && /^[0-9]{1,18}$/.test(raw.budget_nano)) {
      try { if (BigInt(raw.budget_nano) <= 0n) return invalid('invalid_budget') } catch { return invalid('invalid_budget') }
      budgetNano = raw.budget_nano
    } else return invalid('invalid_budget')
  }
  let hours
  if (raw.hours !== undefined) {
    if (!Number.isInteger(raw.hours) || raw.hours < 1 || raw.hours > 720) return invalid('invalid_request')
    hours = raw.hours
  }
  for (const [key, code] of [['shape', 'invalid_shape'], ['region', 'invalid_region']]) {
    if (raw[key] !== undefined && (typeof raw[key] !== 'string' || raw[key] === '')) return invalid(code)
  }
  if (raw.disk_gb !== undefined && (!Number.isInteger(raw.disk_gb) || raw.disk_gb <= 0)) return invalid('invalid_disk')
  return {
    ok: true,
    input: {
      name, mode, icon, color, useCase, access, members, network: net.value,
      idle, budgetNano, hours, shape: raw.shape, region: raw.region, disk: raw.disk_gb,
    },
  }
}

function resolveCreate(norm, input) {
  if (!norm.policy.enabled) return fail('computers_off_for_workspace')
  if (!norm.standing.can_create) {
    const reason = norm.standing.reason
    return fail(reason && KNOWN.has(reason) ? reason : 'forbidden')
  }
  const region = input.region ?? norm.catalogue.regions[0]?.code
  if (typeof region !== 'string' || !norm.catalogue.regions.some(r => r.code === region) ||
      (norm.standing.regions.length > 0 && !norm.standing.regions.includes(region))) return fail('invalid_region')
  const hasPlaces = norm.places !== null
  const shape = input.shape ?? (hasPlaces ? (norm.places.free[0]?.shape ?? '1x1g') : '1x1g')
  const info = lookupShape(norm, shape)
  if (info === null) return fail('invalid_shape')
  if (!hasPlaces && info.memory_gb > norm.catalogue.max_memory_gb + 1e-9) return fail('shape_not_in_plan')
  const place = hasPlaces ? norm.places.free.find(p => p.shape === shape) ?? null : null
  const allPlace = hasPlaces ? norm.places.all.find(p => p.shape === shape) ?? null : null
  let disk
  if (hasPlaces) {
    disk = place?.disk_gb ?? allPlace?.disk_gb ?? 2
  } else {
    disk = input.disk ?? 2
    if (!norm.catalogue.disk_gb.includes(disk)) return fail('invalid_disk')
    if (disk > norm.catalogue.max_disk_gb + 1e-9) return fail('disk_not_in_plan')
  }
  if (norm.role === 'member' && norm.policy.member_limits) {
    const lim = norm.policy.member_limits
    if (lim.max_shape !== null) {
      const max = lookupShape(norm, lim.max_shape)
      if (max !== null && (info.cpus > max.cpus || info.memory_gb > max.memory_gb + 1e-9)) return fail('member_limit_shape')
    }
    if (lim.max_disk_gb !== null && disk > lim.max_disk_gb) return fail('member_limit_disk')
    if (lim.regions !== null && !lim.regions.includes(region)) return fail('member_limit_region')
    if (input.mode === 'always' && lim.max_awake_hours_per_day !== null && lim.max_awake_hours_per_day < 24) return fail('member_limit_always')
  }
  if (hasPlaces && place === null) return fail('computer_not_bought')
  const changes = {
    name: input.name,
    mode: input.mode,
    shape,
    disk_gb: disk,
    region,
    network: { mode: input.network.mode, allow: [...input.network.allow] },
    access: input.access,
  }
  if (input.access === 'some') changes.access_members = [...input.members]
  if (input.icon !== undefined) changes.icon = input.icon
  if (input.color !== undefined) changes.color = input.color
  if (input.useCase !== undefined) changes.use_case = input.useCase
  if (input.idle !== undefined) changes.idle_suspend_seconds = input.idle
  if (input.budgetNano !== undefined) changes.budget_nano = input.budgetNano
  const quoteQuery = { shape, region, disk_gb: disk, mode: input.mode }
  if (input.hours !== undefined && input.mode === 'sleep') quoteQuery.hours = input.hours
  return { ok: true, changes, quoteQuery }
}

export function createFleetProvision({ readState, isConnected, apiCall, activeSpace, server, changed = () => {}, clock = Date.now }) {
  const contexts = new Map()
  const pending = new Map()
  const busy = new Set()

  const roleOf = (state, space) => {
    const spaces = Array.isArray(state?.workspaces) ? state.workspaces : []
    const ws = spaces.find(w => w !== null && typeof w === 'object' && w.id === space)
    return ws !== undefined && typeof ws.role === 'string' ? ws.role : null
  }

  const identity = () => {
    const state = readState()
    if (!isConnected(state)) return { error: 'not_connected' }
    const token = state.token
    const account = typeof state.user?.id === 'string' ? state.user.id : null
    const space = activeSpace(state)
    if (typeof space !== 'string' || !UUID.test(space)) return { error: 'forbidden' }
    const base = server()
    if (typeof base !== 'string' || base === '') return { error: 'unavailable' }
    return { error: null, token, account, space, base, role: roleOf(state, space) }
  }

  const fresh = id => {
    try {
      const cur = readState()
      return isConnected(cur) && cur.token === id.token &&
        (typeof cur.user?.id === 'string' ? cur.user.id : null) === id.account &&
        activeSpace(cur) === id.space && server() === id.base && roleOf(cur, id.space) === id.role
    } catch { return false }
  }

  const prune = (map, now) => { for (const [key, item] of map) if (item.until <= now) map.delete(key) }
  const remember = (map, value, now) => {
    if (map.size >= MAX_PENDING) map.delete(map.keys().next().value)
    const key = randomUUID()
    map.set(key, { ...value, until: now })
    return key
  }

  const readSnapshot = async id => {
    let res
    try {
      res = await apiCall('/v1/workspaces/' + encodeURIComponent(id.space) + '/computers', {
        method: 'GET', token: id.token, base: id.base, timeoutMs: 8000,
      })
    } catch { return fail('unavailable') }
    if (res?.status === 401) return fail('not_connected')
    if (res?.status !== 200) return fail('unavailable')
    const norm = normaliseWorkspace(res.body, id.role)
    if (!norm.ok) return fail(norm.error)
    return norm
  }

  const readQuote = async (id, query) => {
    const params = new URLSearchParams()
    for (const key of ['shape', 'region', 'disk_gb', 'mode', 'hours']) {
      if (query[key] !== undefined) params.set(key, String(query[key]))
    }
    const suffix = params.toString()
    let res
    try {
      res = await apiCall('/v1/workspaces/' + encodeURIComponent(id.space) + '/computers/quote' + (suffix === '' ? '' : '?' + suffix), {
        method: 'GET', token: id.token, base: id.base, timeoutMs: 8000,
      })
    } catch { return fail('unavailable') }
    if (res?.status === 401) return fail('not_connected')
    if (res?.status !== 200) {
      const bodyCode = typeof res?.body?.error === 'string' ? res.body.error : ''
      if (KNOWN.has(bodyCode) && !['forbidden', 'not_found', 'refused'].includes(bodyCode)) return fail(bodyCode)
      return fail('unavailable')
    }
    const quote = readQuoteBody(res.body)
    if (quote === null) return fail('unavailable')
    return { ok: true, quote }
  }

  const refusal = res => {
    const code = typeof res?.body?.error === 'string' ? res.body.error : ''
    if (KNOWN.has(code)) return fail(code)
    if (res?.status === 401) return fail('not_connected')
    if (res?.status === 403 || res?.status === 404) return fail('forbidden')
    if (res?.status === 429) return fail('rate_limited')
    return fail('refused')
  }

  const contextOf = (raw, id, now) => {
    if (typeof raw.context !== 'string' || raw.context === '') return fail('invalid_request')
    prune(contexts, now)
    const ctx = contexts.get(raw.context)
    if (!ctx || ctx.token !== id.token || ctx.account !== id.account || ctx.space !== id.space ||
        ctx.base !== id.base || ctx.role !== id.role) return fail('stale')
    return { ok: true, contextId: raw.context, ctx }
  }

  const publicCatalogue = catalogue => ({
    regions: catalogue.regions.map(r => ({ ...r })),
    shapes: catalogue.shapes.map(s => ({ ...s })),
    sizes: { shared: catalogue.sizes.shared ? { ...catalogue.sizes.shared, cpus: [...catalogue.sizes.shared.cpus] } : null,
      performance: catalogue.sizes.performance ? { ...catalogue.sizes.performance, cpus: [...catalogue.sizes.performance.cpus] } : null },
    disk_gb: [...catalogue.disk_gb],
    max_memory_gb: catalogue.max_memory_gb,
    max_disk_gb: catalogue.max_disk_gb,
  })

  const publicStanding = norm => ({
    can_create: norm.standing.can_create,
    reason: norm.standing.reason,
    max_per_user: norm.standing.max_per_user,
    always_on_per_user: norm.standing.always_on_per_user,
    run_hours_per_month: norm.standing.run_hours_per_month,
    runs_per_month: norm.standing.runs_per_month,
    trial: norm.standing.trial ? { ...norm.standing.trial } : null,
    owned: norm.standing.owned,
    places: norm.places ? { all: norm.places.all.map(p => ({ ...p })), free: norm.places.free.map(p => ({ ...p })) } : null,
    provider: norm.standing.provider,
    regions: [...norm.standing.regions],
    catalogue: publicCatalogue(norm.catalogue),
  })

  /** Read-only: what may be created or resized now in the ACTIVE space, plus an optional real server quote. */
  const offers = async (rawQuery = {}) => {
    try {
      if (!isPlain(rawQuery)) return fail('invalid_request')
      const query = {}
      if (rawQuery.shape !== undefined) {
        if (typeof rawQuery.shape !== 'string' || rawQuery.shape === '') return fail('invalid_shape')
        query.shape = rawQuery.shape
      }
      if (rawQuery.region !== undefined) {
        if (typeof rawQuery.region !== 'string' || rawQuery.region === '') return fail('invalid_region')
        query.region = rawQuery.region
      }
      if (rawQuery.disk_gb !== undefined) {
        if (!Number.isInteger(rawQuery.disk_gb) || rawQuery.disk_gb <= 0) return fail('invalid_disk')
        query.disk_gb = rawQuery.disk_gb
      }
      if (rawQuery.mode !== undefined) {
        if (!MODES.includes(rawQuery.mode)) return fail('invalid_request')
        query.mode = rawQuery.mode
      }
      if (rawQuery.hours !== undefined) {
        if (!Number.isInteger(rawQuery.hours) || rawQuery.hours < 1 || rawQuery.hours > 720) return fail('invalid_request')
        query.hours = rawQuery.hours
      }
      const id = identity()
      if (id.error) return fail(id.error)
      const snap = await readSnapshot(id)
      if (!snap.ok) return fail(snap.error)
      if (!fresh(id)) return fail('stale')
      const norm = snap.snapshot
      if (query.shape !== undefined) {
        const info = lookupShape(norm, query.shape)
        if (info === null) return fail('invalid_shape')
        if (norm.places !== null) {
          if (!norm.places.free.some(p => p.shape === query.shape)) return fail('computer_not_bought')
        } else if (info.memory_gb > norm.catalogue.max_memory_gb + 1e-9) return fail('shape_not_in_plan')
      }
      if (query.region !== undefined && !norm.catalogue.regions.some(r => r.code === query.region)) return fail('invalid_region')
      if (query.disk_gb !== undefined) {
        if (!norm.catalogue.disk_gb.includes(query.disk_gb)) return fail('invalid_disk')
        if (norm.places === null && query.disk_gb > norm.catalogue.max_disk_gb + 1e-9) return fail('disk_not_in_plan')
      }
      let quote = null
      if (Object.keys(query).length > 0) {
        const qr = await readQuote(id, query)
        if (!qr.ok) return fail(qr.error)
        if (!fresh(id)) return fail('stale')
        quote = qr.quote
      }
      const now = clock()
      prune(contexts, now)
      const bound = {}
      for (const key of ['shape', 'region', 'disk_gb', 'mode']) if (query[key] !== undefined) bound[key] = query[key]
      const context = remember(contexts, {
        token: id.token, account: id.account, space: id.space, base: id.base, role: id.role,
        bound, fingerprint: norm.fp,
      }, now + CONTEXT_TTL_MS)
      return {
        ok: true,
        context,
        offers: norm.choices.offers.map(o => ({ shape: o.shape, disk_gb: o.disk_gb })),
        catalogue: publicCatalogue(norm.catalogue),
        places: norm.places ? { all: norm.places.all.map(p => ({ ...p })), free: norm.places.free.map(p => ({ ...p })) } : null,
        policy: { ...norm.policy, member_limits: norm.policy.member_limits ? { ...norm.policy.member_limits, regions: norm.policy.member_limits.regions ? [...norm.policy.member_limits.regions] : null } : null },
        standing: publicStanding(norm),
        quote,
      }
    } catch { return fail('unavailable') }
  }

  /** Preview without confirm; creates only with confirm:true and the matching preview ticket + offer context. */
  const create = async raw => {
    let key = null
    let sent = false
    try {
      if (!isPlain(raw)) return fail('invalid_request')
      if (Object.keys(raw).some(k => !CREATE_KEYS.has(k))) return fail('invalid_request')
      if (raw.confirm !== undefined && typeof raw.confirm !== 'boolean') return fail('invalid_request')
      const confirm = raw.confirm === true
      if (typeof raw.context !== 'string' || raw.context === '') return fail('invalid_request')
      if (confirm && (typeof raw.ticket !== 'string' || raw.ticket === '')) return fail('stale')
      const id = identity()
      if (id.error) return fail(id.error)
      const parsed = parseCreateInput(raw, id.account)
      if (!parsed.ok) return fail(parsed.error)
      let now = clock()
      const ctxRes = contextOf(raw, id, now)
      if (!ctxRes.ok) return fail(ctxRes.error)
      key = 'create:' + id.space
      if (busy.has(key)) { key = null; return fail('busy') }
      busy.add(key)
      let record = null
      if (confirm) {
        prune(pending, now)
        const t = pending.get(raw.ticket)
        if (!t || t.operation !== 'create' || t.contextId !== ctxRes.contextId || t.token !== id.token ||
            t.account !== id.account || t.space !== id.space || t.base !== id.base) return fail('stale')
        record = t
        pending.delete(raw.ticket)
      }
      const snap = await readSnapshot(id)
      if (!snap.ok) return fail(snap.error)
      if (!fresh(id)) return fail('stale')
      const norm = snap.snapshot
      if (norm.fp !== ctxRes.ctx.fingerprint) return fail('stale')
      const resolved = resolveCreate(norm, parsed.input)
      if (!resolved.ok) return fail(resolved.error)
      const bound = ctxRes.ctx.bound
      if (bound && ((bound.shape !== undefined && resolved.changes.shape !== bound.shape) ||
          (bound.region !== undefined && resolved.changes.region !== bound.region) ||
          (bound.disk_gb !== undefined && resolved.changes.disk_gb !== bound.disk_gb) ||
          (bound.mode !== undefined && resolved.changes.mode !== bound.mode))) return fail('stale')
      const qr = await readQuote(id, resolved.quoteQuery)
      if (!qr.ok) return fail(qr.error)
      if (!fresh(id)) return fail('stale')
      const fingerprint = JSON.stringify(['create', resolved.changes, parsed.input.hours ?? null, norm.fp, qr.quote])
      if (!confirm) {
        now = clock()
        if (ctxRes.ctx.until <= now) return fail('stale')
        prune(pending, now)
        const ticket = remember(pending, {
          operation: 'create', contextId: ctxRes.contextId, token: id.token, account: id.account,
          space: id.space, base: id.base, fingerprint,
        }, now + TICKET_TTL_MS)
        return { ok: true, ticket, action: 'create', name: resolved.changes.name, changes: resolved.changes, quote: qr.quote }
      }
      now = clock()
      if (record.until <= now || ctxRes.ctx.until <= now || record.fingerprint !== fingerprint || !fresh(id)) return fail('stale')
      sent = true
      let res
      try {
        res = await apiCall('/v1/workspaces/' + encodeURIComponent(id.space) + '/computers', {
          method: 'POST', token: id.token, base: id.base, body: resolved.changes, timeoutMs: 25000,
        })
      } catch { return fail('uncertain') }
      if (!fresh(id) || !res || !res.status || res.status >= 500) return fail('uncertain')
      if (res.status !== 201) return refusal(res)
      const computer = res.body?.computer
      if (!isPlain(computer) || typeof computer.id !== 'string') return fail('uncertain')
      changed?.()
      return { ok: true, accepted: true, computer: summaryOf(computer) }
    } catch { return fail(sent ? 'uncertain' : 'unavailable') } finally { if (key !== null) busy.delete(key) }
  }

  /** Preview then PATCH `shape` only, within plan caps or an already-free place. Never buys capacity or calls billing. */
  const resize = async raw => {
    let key = null
    let sent = false
    try {
      if (!isPlain(raw)) return fail('invalid_request')
      if (Object.keys(raw).some(k => !RESIZE_KEYS.has(k))) return fail('invalid_request')
      if (raw.confirm !== undefined && typeof raw.confirm !== 'boolean') return fail('invalid_request')
      const confirm = raw.confirm === true
      if (typeof raw.context !== 'string' || raw.context === '') return fail('invalid_request')
      if (typeof raw.id !== 'string' || !UUID.test(raw.id)) return fail('invalid_request')
      if (typeof raw.shape !== 'string' || raw.shape === '') return fail('invalid_request')
      if (confirm && (typeof raw.ticket !== 'string' || raw.ticket === '')) return fail('stale')
      const id = identity()
      if (id.error) return fail(id.error)
      let now = clock()
      const ctxRes = contextOf(raw, id, now)
      if (!ctxRes.ok) return fail(ctxRes.error)
      if (ctxRes.ctx.bound && ctxRes.ctx.bound.shape !== undefined && ctxRes.ctx.bound.shape !== raw.shape) return fail('stale')
      key = 'resize:' + id.space + ':' + raw.id
      if (busy.has(key)) { key = null; return fail('busy') }
      busy.add(key)
      let record = null
      if (confirm) {
        prune(pending, now)
        const t = pending.get(raw.ticket)
        if (!t || t.operation !== 'resize' || t.contextId !== ctxRes.contextId || t.token !== id.token ||
            t.account !== id.account || t.space !== id.space || t.base !== id.base) return fail('stale')
        record = t
        pending.delete(raw.ticket)
      }
      const snap = await readSnapshot(id)
      if (!snap.ok) return fail(snap.error)
      if (!fresh(id)) return fail('stale')
      const norm = snap.snapshot
      if (norm.fp !== ctxRes.ctx.fingerprint) return fail('stale')
      const row = norm.rows.find(r => r.id === raw.id)
      if (!row || (row.kind !== 'cloud' && row.kind !== 'dsh')) return fail('not_found')
      const isAdmin = norm.role === 'owner' || norm.role === 'admin'
      const isOwner = id.account !== null && row.owner === id.account
      if (!isAdmin && !isOwner) return fail('forbidden')
      if (row.desired === 'deleted' || row.state === 'deleting') return fail('computer_deleting')
      if (row.shape === raw.shape) return fail('invalid_request')
      if (row.resizing) return fail('busy')
      const info = lookupShape(norm, raw.shape)
      if (info === null) return fail('invalid_shape')
      let place = null
      if (norm.places !== null) {
        place = norm.places.free.find(p => p.shape === raw.shape) ?? null
        if (place === null) return fail('computer_not_bought')
      } else if (info.memory_gb > norm.catalogue.max_memory_gb + 1e-9) {
        return fail('shape_not_in_plan')
      }
      const changes = { shape: raw.shape }
      const diskAfter = norm.places !== null && place !== null ? Math.max(row.disk_gb ?? 0, place.disk_gb) : row.disk_gb
      if (!row.region || !row.mode || !row.disk_gb) return fail('unavailable')
      const quoteFor = (shape, disk_gb) => readQuote(id, { shape, disk_gb, region: row.region, mode: row.mode })
      const before = await quoteFor(row.shape, row.disk_gb)
      if (!before.ok || !fresh(id)) return fail(before.error || 'stale')
      const after = await quoteFor(raw.shape, diskAfter)
      if (!after.ok || !fresh(id)) return fail(after.error || 'stale')
      const fingerprint = JSON.stringify(['resize', raw.id, changes, norm.fp, before.quote, after.quote])
      if (!confirm) {
        now = clock()
        if (ctxRes.ctx.until <= now) return fail('stale')
        prune(pending, now)
        const ticket = remember(pending, {
          operation: 'resize', contextId: ctxRes.contextId, token: id.token, account: id.account,
          space: id.space, base: id.base, fingerprint,
        }, now + TICKET_TTL_MS)
        return {
          ok: true, ticket, action: 'resize', id: row.id, name: row.name,
          from: { shape: row.shape, disk_gb: row.disk_gb },
          to: { shape: raw.shape, disk_gb: diskAfter },
          changes, restarts: row.state === 'running', previousQuote: before.quote, quote: after.quote,
        }
      }
      now = clock()
      if (record.until <= now || ctxRes.ctx.until <= now || record.fingerprint !== fingerprint || !fresh(id)) return fail('stale')
      sent = true
      let res
      try {
        res = await apiCall('/v1/workspaces/' + encodeURIComponent(id.space) + '/computers/' + encodeURIComponent(raw.id), {
          method: 'PATCH', token: id.token, base: id.base, body: changes, timeoutMs: 25000,
        })
      } catch { return fail('uncertain') }
      if (!fresh(id) || !res || !res.status || res.status >= 500) return fail('uncertain')
      if (res.status !== 200) return refusal(res)
      const computer = res.body?.computer
      if (!isPlain(computer) || computer.id !== raw.id) return fail('uncertain')
      changed?.()
      return { ok: true, accepted: true, computer: summaryOf(computer) }
    } catch { return fail(sent ? 'uncertain' : 'unavailable') } finally { if (key !== null) busy.delete(key) }
  }

  return { offers, create, resize }
}
