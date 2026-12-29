// GPU and model management for the active workspace (Cloud & Computers): available models, usage, budget and
// the controls the server already supports for a team's GPU rules and its existing GPU instances.
// Reads only workspace-scoped routes. Writes are limited to PUT /gpu/policy and PATCH /gpu/instances/{id}
// (state, sharing, capacity, idle delay, monthly cap, members) behind a fresh, short-lived, single-use preview ticket.
// No purchase, instance creation, key, endpoint, deployment, test task or model-call route is ever called.
import { randomUUID } from 'node:crypto'

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,119}$/u
const CAPABILITY = new Set(['llm', 'router', 'image', 'video', 'music', 'audio', 'stt', 's2s', 'call'])
const CODE = /^[a-z][a-z0-9_]{1,31}$/u
const TARGET = /^[A-Za-z0-9_.:-]{1,64}$/u
const ROLES = ['owner', 'admin', 'member']
const MEMBERS_MODES = ['all', 'listed', 'admins']
const IDLE_CHOICES = [120, 300, 600, 1800]
const JOB_STATUS = ['starting', 'running', 'pending', 'settled', 'failed']
const REFUSALS = new Set(['gpu_policy_personal', 'gpu_policy_not_member', 'gpu_policy_duplicate', 'gpu_model_invalid',
  'gpu_models_too_many', 'gpu_member_unknown', 'gpu_month_cap_invalid', 'gpu_idle_invalid', 'gpu_instance_name_taken',
  'gpu_not_in_plan', 'gpu_not_allowed', 'gpu_off_for_computer', 'workspace_not_allowed', 'not_configured', 'rate_limited', 'invalid_request'])
const READ_MS = 8000, WRITE_MS = 25000, TICKET_MS = 60000, MAX_PENDING = 64

const fail = error => ({ ok: false, error })
const enc = encodeURIComponent
const uuid = v => typeof v === 'string' && UUID.test(v)
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max
const nullableInt = (v, min, max) => v === null || isInt(v, min, max)
const isAdmin = role => role === 'owner' || role === 'admin'
const clean = (v, max) => typeof v === 'string'
  ? [...v.replace(/[\u0000-\u001f\u007f<>]/gu, ' ').replace(/\s+/gu, ' ').trim()].slice(0, max).join('')
  : ''
const isoOrNull = v => {
  if (typeof v !== 'string' && typeof v !== 'number') return null
  const t = typeof v === 'number' ? v : Date.parse(v)
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}
const modelsList = (raw, max) => {
  if (!Array.isArray(raw) || raw.length > max) return null
  const out = []
  for (const m of raw) {
    if (typeof m !== 'string' || !MODEL_ID.test(m)) return null
    if (!out.includes(m)) out.push(m)
  }
  return out
}
const parseModel = raw => {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !MODEL_ID.test(raw.id)) return null
  if (!CAPABILITY.has(raw.capability) || !isInt(raw.vram_gb, 1, 1024)) return null
  const price = raw.from_cents_per_hour === null || isInt(raw.from_cents_per_hour, 0, 1_000_000_000) ? raw.from_cents_per_hour : null
  return {
    id: raw.id, capability: raw.capability, name: clean(raw.name, 120) || raw.id, vram_gb: raw.vram_gb,
    uncensored: raw.uncensored === true, available: raw.available === true,
    not_served: raw.not_served === true || raw.available !== true && raw.capability === 'call',
    from_cents_per_hour: price,
    provider: typeof raw.provider === 'string' && CODE.test(raw.provider) ? raw.provider : null,
    card: typeof raw.card === 'string' ? clean(raw.card, 40) || null : null,
    context: isInt(raw.context, 1, 100_000_000) ? raw.context : null,
    start_seconds: isInt(raw.start_seconds, 0, 86_400) ? raw.start_seconds : 0,
  }
}
const parseInstance = raw => {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !uuid(raw.id)) return null
  if (typeof raw.provider !== 'string' || !CODE.test(raw.provider) || !['active', 'paused'].includes(raw.state) || typeof raw.shared !== 'boolean') return null
  if (!nullableInt(raw.capacity, 1, 1000) || !(raw.idle_seconds === null || IDLE_CHOICES.includes(raw.idle_seconds))) return null
  if (!nullableInt(raw.month_cap_cents, 100, 100_000_000)) return null
  const members = raw.members === null ? null : Array.isArray(raw.members) && raw.members.length <= 500 && raw.members.every(uuid) ? Array.from(new Set(raw.members)) : null
  if (raw.members !== null && members === null) return null
  const models = modelsList(raw.models, 40)
  if (models === null) return null
  const name = clean(raw.name, 60)
  if (name === '') return null
  return {
    id: raw.id, name, provider: raw.provider, state: raw.state, shared: raw.shared, capacity: raw.capacity, members,
    models, card: typeof raw.card === 'string' ? clean(raw.card, 40) || null : null,
    idle_seconds: raw.idle_seconds, month_cap_cents: raw.month_cap_cents,
    ...(isInt(raw.month_spent_cents, 0, 1_000_000_000) ? { month_spent_cents: raw.month_spent_cents } : {}),
    created_at: isoOrNull(raw.created_at),
  }
}
const parseOffer = raw => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.enabled !== 'boolean' || typeof raw.can_manage !== 'boolean') return null
  if (!isInt(raw.credit_cents, 0, 1_000_000_000_000) || !Array.isArray(raw.models) || !Array.isArray(raw.instances)) return null
  const day = raw.day, month = raw.month
  if (!day || typeof day !== 'object' || !isInt(day.seconds, 0, 86_400_000) || !isInt(day.max_seconds, 0, 86_400) || typeof day.alert !== 'boolean') return null
  if (!month || typeof month !== 'object' || !isInt(month.seconds, 0, 1_000_000_000) || !isInt(month.cents, 0, 1_000_000_000_000)) return null
  const models = raw.models.map(parseModel).filter(Boolean).slice(0, 300)
  const instances = raw.instances.map(parseInstance).filter(Boolean).slice(0, 50)
  const allowed = Array.isArray(raw.allowed_models) ? raw.allowed_models.filter(m => typeof m === 'string' && MODEL_ID.test(m)).slice(0, 60) : []
  return {
    enabled: raw.enabled, in_plan: raw.in_plan === true, can_manage: raw.can_manage,
    paid_with: 'credits',
    from_cents_per_hour: raw.from_cents_per_hour === null || isInt(raw.from_cents_per_hour, 0, 1_000_000_000) ? raw.from_cents_per_hour : null,
    credit_cents: raw.credit_cents, low_credit: raw.low_credit === true,
    stop_balance_cents: isInt(raw.stop_balance_cents, 0, 1_000_000_000) ? raw.stop_balance_cents : 0,
    warning_balance_cents: isInt(raw.warning_balance_cents, 0, 1_000_000_000) ? raw.warning_balance_cents : 0,
    activated: raw.activated === true,
    min_activation_cents: isInt(raw.min_activation_cents, 0, 1_000_000_000) ? raw.min_activation_cents : 0,
    min_start_cents: isInt(raw.min_start_cents, 0, 1_000_000_000) ? raw.min_start_cents : 0,
    start_blocked: raw.start_blocked === true,
    day: { seconds: day.seconds, max_seconds: day.max_seconds, alert: day.alert },
    task_max_seconds: isInt(raw.task_max_seconds, 1, 86_400) ? raw.task_max_seconds : 0,
    month: { seconds: month.seconds, cents: month.cents },
    models, instances,
    may_use: raw.may_use === true, kybernos_allowed: raw.kybernos_allowed === true, allowed_models: allowed,
    tail_seconds: isInt(raw.tail_seconds, 0, 86_400) ? raw.tail_seconds : 0,
    multiple_pct: isInt(raw.multiple_pct, 1, 100_000) ? raw.multiple_pct : 100,
  }
}
const parsePolicy = raw => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.personal !== 'boolean') return null
  if (!MEMBERS_MODES.includes(raw.members) || typeof raw.kybernos !== 'boolean' || !Array.isArray(raw.models) || !Array.isArray(raw.listed)) return null
  const models = modelsList(raw.models, 60)
  if (models === null) return null
  const maxConcurrent = raw.max_concurrent === undefined ? null : raw.max_concurrent
  if (!nullableInt(raw.max_vram_gb, 1, 1024) || !nullableInt(raw.member_day_seconds, 0, 86_400) ||
      !nullableInt(maxConcurrent, 1, 1000) || !isInt(raw.platform_max_concurrent, 1, 1000)) return null
  const listed = []
  const seen = new Set()
  for (const m of raw.listed) {
    if (!m || typeof m !== 'object' || !uuid(m.user_id) || seen.has(m.user_id)) return null
    if (!(m.day_seconds === null || m.day_seconds === undefined || isInt(m.day_seconds, 0, 86_400))) return null
    seen.add(m.user_id)
    listed.push({ user_id: m.user_id, day_seconds: m.day_seconds ?? null })
    if (listed.length > 500) return null
  }
  return {
    personal: raw.personal, members: raw.members, kybernos: raw.kybernos, models,
    max_vram_gb: raw.max_vram_gb, member_day_seconds: raw.member_day_seconds,
    max_concurrent: maxConcurrent, platform_max_concurrent: raw.platform_max_concurrent, listed,
  }
}
const parseMembers = raw => {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.members)) return null
  const out = [], seen = new Set()
  for (const m of raw.members) {
    if (!m || typeof m !== 'object' || !uuid(m.user_id) || seen.has(m.user_id) || m.status !== 'active') continue
    seen.add(m.user_id)
    out.push({ user_id: m.user_id, name: clean(m.name, 120), role: ROLES.includes(m.role) ? m.role : 'member' })
    if (out.length >= 500) break
  }
  return out
}
const parseLive = raw => {
  if (!raw || typeof raw !== 'object' || typeof raw.at !== 'string' || !Array.isArray(raw.gpus)) return null
  const gpus = []
  for (const g of raw.gpus) {
    if (!g || typeof g !== 'object' || typeof g.target !== 'string' || !TARGET.test(g.target)) continue
    if (!isInt(g.running, 0, 1_000_000) || !isInt(g.waiting, 0, 1_000_000) || typeof g.awake !== 'boolean') continue
    if (!(g.my_place === null || isInt(g.my_place, 1, 1_000_000))) continue
    gpus.push({ target: g.target, running: g.running, waiting: g.waiting, my_place: g.my_place, awake: g.awake })
    if (gpus.length >= 100) break
  }
  return { at: clean(raw.at, 60), gpus }
}
const parseHistory = raw => {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.jobs)) return null
  const jobs = []
  for (const j of raw.jobs) {
    if (!j || typeof j !== 'object' || !uuid(j.job_id) || typeof j.model !== 'string' || !MODEL_ID.test(j.model)) continue
    if (typeof j.provider !== 'string' || !CODE.test(j.provider)) continue
    const createdAt = isoOrNull(j.created_at)
    if (createdAt === null || !JOB_STATUS.includes(j.status) || !isInt(j.seconds, 0, 1_000_000) || typeof j.settled !== 'boolean') continue
    const usd = j.cost_usd === null ? null : typeof j.cost_usd === 'number' && Number.isFinite(j.cost_usd) && j.cost_usd >= 0 ? j.cost_usd : null
    const cents = j.cost_cents === null ? null : isInt(j.cost_cents, 0, 1_000_000_000) ? j.cost_cents : null
    jobs.push({ job_id: j.job_id, model: j.model, provider: j.provider, created_at: createdAt, status: j.status, seconds: j.seconds, settled: j.settled, cost_usd: usd, cost_cents: cents })
    if (jobs.length >= 20) break
  }
  return { jobs }
}
const policySide = p => ({ members: p.members, kybernos: p.kybernos, models: p.models, max_vram_gb: p.max_vram_gb, member_day_seconds: p.member_day_seconds, max_concurrent: p.max_concurrent, listed: p.listed })
const instanceSide = i => ({ id: i.id, name: i.name, provider: i.provider, state: i.state, shared: i.shared, capacity: i.capacity, idle_seconds: i.idle_seconds, month_cap_cents: i.month_cap_cents, members: i.members })

function refusal(r) {
  if (r?.status === 0 || r?.status === undefined) return fail('unavailable')
  if (r?.status === 403 || r?.status === 404) return fail('forbidden')
  if (r?.status === 429) return fail('rate_limited')
  const code = typeof r?.body?.error === 'string' ? r.body.error : ''
  return fail(REFUSALS.has(code) ? code : 'refused')
}

function parseSet(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid_request')
  const keys = Object.keys(raw)
  if (keys.some(k => !['policy', 'instance', 'confirm', 'ticket'].includes(k))) return fail('invalid_request')
  if (raw.confirm !== true && raw.confirm !== false) return fail('invalid_request')
  if (raw.ticket !== undefined && (typeof raw.ticket !== 'string' || raw.ticket.length < 1 || raw.ticket.length > 100)) return fail('invalid_request')
  if ((raw.policy !== undefined) === (raw.instance !== undefined)) return fail('invalid_request')
  if (raw.policy !== undefined) {
    const p = raw.policy
    if (!p || typeof p !== 'object' || Array.isArray(p)) return fail('invalid_request')
    const allowed = ['members', 'kybernos', 'models', 'max_vram_gb', 'member_day_seconds', 'max_concurrent', 'listed']
    if (Object.keys(p).some(k => !allowed.includes(k)) || Object.keys(p).length === 0) return fail('invalid_request')
    const patch = {}
    if (p.members !== undefined) {
      if (!MEMBERS_MODES.includes(p.members)) return fail('invalid_request')
      patch.members = p.members
    }
    if (p.kybernos !== undefined) {
      if (typeof p.kybernos !== 'boolean') return fail('invalid_request')
      patch.kybernos = p.kybernos
    }
    if (p.models !== undefined) {
      if (!Array.isArray(p.models) || p.models.some(m => typeof m !== 'string')) return fail('invalid_request')
      const norm = [...new Set(p.models.map(m => m.trim()).filter(m => m !== ''))]
      if (norm.length > 40) return fail('gpu_models_too_many')
      if (norm.some(m => !MODEL_ID.test(m))) return fail('gpu_model_invalid')
      patch.models = norm
    }
    if (p.max_vram_gb !== undefined) {
      if (!nullableInt(p.max_vram_gb, 1, 1024)) return fail('invalid_request')
      patch.max_vram_gb = p.max_vram_gb
    }
    if (p.member_day_seconds !== undefined) {
      if (!nullableInt(p.member_day_seconds, 0, 86_400)) return fail('invalid_request')
      patch.member_day_seconds = p.member_day_seconds
    }
    if (p.max_concurrent !== undefined) {
      if (!nullableInt(p.max_concurrent, 1, 1000)) return fail('invalid_request')
      patch.max_concurrent = p.max_concurrent
    }
    if (p.listed !== undefined) {
      if (!Array.isArray(p.listed) || p.listed.length > 500) return fail('invalid_request')
      const out = [], seen = new Set()
      for (const m of p.listed) {
        if (!m || typeof m !== 'object' || Array.isArray(m) || Object.keys(m).some(k => k !== 'user_id' && k !== 'day_seconds')) return fail('invalid_request')
        if (!uuid(m.user_id)) return fail('invalid_request')
        if (seen.has(m.user_id)) return fail('gpu_policy_duplicate')
        seen.add(m.user_id)
        if (!(m.day_seconds === null || m.day_seconds === undefined || isInt(m.day_seconds, 0, 86_400))) return fail('invalid_request')
        out.push({ user_id: m.user_id, day_seconds: m.day_seconds ?? null })
      }
      patch.listed = out
    }
    if (Object.keys(patch).length === 0) return fail('invalid_request')
    return { ok: true, req: { kind: 'policy', patch, listedProvided: patch.listed !== undefined, confirm: raw.confirm, ticket: raw.ticket } }
  }
  const i = raw.instance
  if (!i || typeof i !== 'object' || Array.isArray(i)) return fail('invalid_request')
  const allowed = ['id', 'state', 'shared', 'capacity', 'idle_seconds', 'month_cap_cents', 'members']
  if (Object.keys(i).some(k => !allowed.includes(k)) || !uuid(i.id) || Object.keys(i).length < 2) return fail('invalid_request')
  const patch = {}
  if (i.state !== undefined) {
    if (!['active', 'paused'].includes(i.state)) return fail('invalid_request')
    patch.state = i.state
  }
  if (i.shared !== undefined) {
    if (typeof i.shared !== 'boolean') return fail('invalid_request')
    patch.shared = i.shared
  }
  if (i.capacity !== undefined) {
    if (!nullableInt(i.capacity, 1, 1000)) return fail('invalid_request')
    patch.capacity = i.capacity
  }
  if (i.idle_seconds !== undefined) {
    if (!(i.idle_seconds === null || IDLE_CHOICES.includes(i.idle_seconds))) return fail('gpu_idle_invalid')
    patch.idle_seconds = i.idle_seconds
  }
  if (i.month_cap_cents !== undefined) {
    if (!nullableInt(i.month_cap_cents, 100, 100_000_000)) return fail('gpu_month_cap_invalid')
    patch.month_cap_cents = i.month_cap_cents
  }
  if (i.members !== undefined) {
    if (i.members !== null) {
      if (!Array.isArray(i.members) || i.members.length > 500 || i.members.some(m => !uuid(m))) return fail('invalid_request')
      patch.members = Array.from(new Set(i.members))
    } else patch.members = null
  }
  if (Object.keys(patch).length === 0) return fail('invalid_request')
  return { ok: true, req: { kind: 'instance', id: i.id, patch, confirm: raw.confirm, ticket: raw.ticket } }
}

/**
 * deps: readState, isConnected, apiCall, server, activeSpace, changed (+ optional clock for tests).
 * get() reads the active workspace's GPU offer, team rules, live counts, own history and members.
 * set(body) previews (`confirm:false`) and applies (`confirm:true, ticket`) one policy or instance-control change.
 */
export function createFleetGpu({ readState, isConnected, apiCall, server, activeSpace, changed = () => {}, clock = Date.now }) {
  const pending = new Map(), busy = new Set()

  function bind() {
    let state
    try { state = readState() } catch { return fail('not_connected') }
    if (!isConnected(state)) return fail('not_connected')
    if (!state || typeof state !== 'object' || typeof state.token !== 'string' || state.token === '' || !uuid(state.user?.id)) return fail('not_connected')
    let space = ''
    try { space = activeSpace(state) } catch { return fail('forbidden') }
    if (!uuid(space)) return fail('forbidden')
    const entry = (Array.isArray(state.workspaces) ? state.workspaces : []).find(w => w && typeof w === 'object' && w.id === space)
    if (!entry || !ROLES.includes(entry.role)) return fail('forbidden')
    let base
    try { base = server() } catch { return fail('forbidden') }
    if (typeof base !== 'string' || base === '') return fail('forbidden')
    return { ok: true, token: state.token, space, base, userId: state.user.id, role: entry.role, admin: isAdmin(entry.role), personal: entry.personal !== false }
  }
  const same = (a, b) => b.ok === true && a.token === b.token && a.space === b.space && a.base === b.base && a.userId === b.userId
  const ws = (b, path) => `/v1/workspaces/${enc(b.space)}${path}`
  async function call(b, path, method = 'GET', body, timeoutMs = READ_MS) {
    const r = await apiCall(ws(b, path), { method, token: b.token, base: b.base, timeoutMs, ...(body === undefined ? {} : { body }) })
    if (r?.status !== 200) return refusal(r)
    return { ok: true, body: r.body }
  }
  const readMembers = async b => {
    const r = await call(b, '/members')
    if (!r.ok) return r
    const members = parseMembers(r.body)
    return members === null ? fail('unavailable') : { ok: true, members }
  }

  async function get() {
    const b = bind()
    if (!b.ok) return b
    try {
      const [offerR, policyR, liveR, historyR, membersR] = await Promise.all([
        call(b, '/gpu/offer'), call(b, '/gpu/policy'), call(b, '/gpu/live'), call(b, '/gpu/history'), readMembers(b),
      ])
      const cur = bind()
      if (!same(b, cur)) return fail('stale')
      for (const r of [offerR, policyR, liveR, historyR, membersR]) if (!r.ok) return r
      const offer = parseOffer(offerR.body)
      const policy = parsePolicy(policyR.body)
      const live = parseLive(liveR.body)
      const history = parseHistory(historyR.body)
      if (!offer || !policy || !live || !history) return fail('unavailable')
      return {
        ok: true, workspace_id: b.space, personal: b.personal, role: cur.role,
        can_manage: cur.admin && offer.can_manage === true,
        can_manage_policy: !b.personal && cur.admin && policy.personal !== true,
        members: membersR.members, offer, policy, live, history,
      }
    } catch { return fail('unavailable') }
  }

  async function readScope(b, kind) {
    if (kind === 'policy') {
      const [policyR, membersR] = await Promise.all([call(b, '/gpu/policy'), readMembers(b)])
      if (!policyR.ok) return policyR
      if (!membersR.ok) return membersR
      const policy = parsePolicy(policyR.body)
      return policy === null ? fail('unavailable') : { ok: true, policy, members: membersR.members }
    }
    const [offerR, membersR] = await Promise.all([call(b, '/gpu/offer'), readMembers(b)])
    if (!offerR.ok) return offerR
    if (!membersR.ok) return membersR
    const offer = parseOffer(offerR.body)
    return offer === null ? fail('unavailable') : { ok: true, offer, members: membersR.members }
  }

  async function set(raw) {
    const parsed = parseSet(raw)
    if (!parsed.ok) return parsed
    const req = parsed.req
    const b = bind()
    if (!b.ok) return b
    if (req.kind === 'policy') {
      if (b.personal) return fail('gpu_policy_personal')
      if (!b.admin) return fail('forbidden')
    } else if (!b.admin) return fail('forbidden')
    const key = req.kind === 'policy' ? `${b.space}:policy` : `${b.space}:instance:${req.id}`
    if (busy.has(key)) return fail('busy')
    busy.add(key)
    let sent = false
    try {
      for (const [k, t] of pending) if (t.until <= clock()) pending.delete(k)
      let preview = null
      if (req.confirm) {
        if (typeof req.ticket !== 'string' || req.ticket === '') return fail('stale')
        preview = pending.get(req.ticket)
        if (!preview) return fail('stale')
        const target = req.kind === 'instance' ? req.id : null
        if (preview.token !== b.token || preview.base !== b.base || preview.space !== b.space || preview.userId !== b.userId ||
            preview.kind !== req.kind || preview.id !== target || preview.until <= clock()) {
          pending.delete(req.ticket)
          return fail('stale')
        }
        pending.delete(req.ticket)
      }
      const scope = await readScope(b, req.kind)
      const cur = bind()
      if (!same(b, cur)) return fail('stale')
      if (!scope.ok) return scope
      if (req.kind === 'policy') {
        const before = scope.policy
        if (before.personal) return fail('gpu_policy_personal')
        if (!cur.admin || cur.personal) return fail('forbidden')
        const active = new Set(scope.members.map(m => m.user_id))
        const next = {
          members: req.patch.members !== undefined ? req.patch.members : before.members,
          kybernos: req.patch.kybernos !== undefined ? req.patch.kybernos : before.kybernos,
          models: req.patch.models !== undefined ? req.patch.models : before.models,
          max_vram_gb: req.patch.max_vram_gb !== undefined ? req.patch.max_vram_gb : before.max_vram_gb,
          member_day_seconds: req.patch.member_day_seconds !== undefined ? req.patch.member_day_seconds : before.member_day_seconds,
          max_concurrent: req.patch.max_concurrent !== undefined ? req.patch.max_concurrent : before.max_concurrent,
          listed: req.patch.listed !== undefined ? req.patch.listed : before.listed,
        }
        if (req.patch.listed !== undefined && req.patch.listed.some(m => !active.has(m.user_id))) return fail('gpu_policy_not_member')
        const body = {
          members: next.members, kybernos: next.kybernos, models: next.models, max_vram_gb: next.max_vram_gb,
          member_day_seconds: next.member_day_seconds, max_concurrent: next.max_concurrent,
          ...(req.patch.listed !== undefined ? { listed: next.listed } : {}),
        }
        const fingerprint = JSON.stringify(['gpu-policy', body, before.members, before.kybernos, before.models, before.max_vram_gb,
          before.member_day_seconds, before.max_concurrent, before.listed, [...active].sort()])
        if (req.confirm && preview.fingerprint !== fingerprint) return fail('stale')
        if (!req.confirm) return mint(b, req, fingerprint, { kind: 'policy', before: policySide(before), after: policySide(next) })
        sent = true
        const result = await apiCall(ws(b, '/gpu/policy'), { method: 'PUT', body, token: b.token, base: b.base, timeoutMs: WRITE_MS })
        const afterBind = bind()
        if (!same(b, afterBind) || !result?.status || result.status >= 500) return fail('uncertain')
        if (result.status !== 200) return refusal(result)
        const saved = parsePolicy(result.body)
        if (saved === null) return fail('uncertain')
        changed()
        return { ok: true, accepted: true, kind: 'policy', policy: saved }
      }
      const offer = scope.offer
      if (!cur.admin || offer.can_manage !== true) return fail('forbidden')
      const instance = offer.instances.find(i => i.id === req.id)
      if (!instance) return fail('forbidden')
      if (req.patch.month_cap_cents !== undefined && req.patch.month_cap_cents !== null && instance.provider !== 'kybernos') return fail('gpu_month_cap_invalid')
      if (req.patch.members !== undefined && req.patch.members !== null) {
        const active = new Set(scope.members.map(m => m.user_id))
        if (req.patch.members.some(id => !active.has(id))) return fail('gpu_member_unknown')
      }
      const body = { ...req.patch }
      const activeIds = scope.members.map(m => m.user_id).sort()
      const fingerprint = JSON.stringify(['gpu-instance', req.id, body, instanceSide(instance), activeIds])
      if (req.confirm && preview.fingerprint !== fingerprint) return fail('stale')
      if (!req.confirm) return mint(b, req, fingerprint, { kind: 'instance', before: instanceSide(instance), after: { ...instanceSide(instance), ...body } })
      sent = true
      const result = await apiCall(ws(b, `/gpu/instances/${enc(req.id)}`), { method: 'PATCH', body, token: b.token, base: b.base, timeoutMs: WRITE_MS })
      const afterBind = bind()
      if (!same(b, afterBind) || !result?.status || result.status >= 500) return fail('uncertain')
      if (result.status !== 200) return refusal(result)
      const saved = parseInstance(result.body)
      if (saved === null || saved.id !== req.id) return fail('uncertain')
      changed()
      return { ok: true, accepted: true, kind: 'instance', instance: saved }
    } catch {
      return fail(sent ? 'uncertain' : 'unavailable')
    } finally {
      busy.delete(key)
    }
  }

  function mint(b, req, fingerprint, sides) {
    const ticket = randomUUID()
    if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value)
    pending.set(ticket, {
      token: b.token, base: b.base, space: b.space, userId: b.userId, kind: req.kind,
      id: req.kind === 'instance' ? req.id : null, fingerprint, until: clock() + TICKET_MS,
    })
    return {
      ok: true, ticket, kind: req.kind, workspace_id: b.space, expiresIn: TICKET_MS,
      ...(sides.before.name ? { name: sides.before.name } : {}), before: sides.before, after: sides.after,
    }
  }

  return { get, set }
}
