// Spending for the active workspace: usage, quotas, plan, Cloud/LLM budget pots and per-computer costs
// (read-only, closed fields), plus the per-computer model budget edit with preview and one-use ticket.
// Never calls billing subscription/portal/invoices/payment routes and never changes a subscription.
import { randomUUID } from 'node:crypto'
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu
const TICKET_TTL_MS = 60_000
const MAX_PENDING = 64
const METERS = Object.freeze(['models', 'cloud', 'connectors', 'telephony'])
const TYPES = Object.freeze(['text', 'image', 'video', 'speech', 'call', 'sms', 'number', 'connector', 'computer', 'gpu'])
const SET_KEYS = new Set(['id', 'budget_nano', 'confirm', 'ticket'])
export const SPENDING_ERRORS = Object.freeze([
  'invalid_request', 'invalid_budget', 'not_connected', 'forbidden', 'not_found', 'stale', 'busy',
  'uncertain', 'unavailable', 'refused', 'rate_limited', 'computer_deleting',
])
const KNOWN = new Set(SPENDING_ERRORS)
const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = error => ({ ok: false, error: KNOWN.has(error) ? error : 'refused' })
const str = (v, max = 120) => typeof v === 'string' ? v.slice(0, max) : undefined
const strOrNull = v => v === null ? null : str(v)
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : undefined
const numOrNull = v => v === null ? null : num(v)
const int = v => Number.isInteger(v) && v >= 0 ? v : undefined
const intOrNull = v => v === null ? null : int(v)
const bool = v => typeof v === 'boolean' ? v : undefined
const amt = v => typeof v === 'string' && /^\d{1,12}(\.\d{1,9})?$/.test(v) ? v : undefined
const amtOrNull = v => v === null ? null : amt(v)
const iso = v => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : undefined
const isoOrNull = v => v === null ? null : iso(v)
const nano = v => typeof v === 'string' && /^\d{1,30}$/.test(v) ? v : undefined
const KEY = /^[a-z0-9_-]{1,32}$/
function parseFigures(raw) {
  if (!isPlain(raw)) return null
  const limit_usd = amt(raw.limit_usd), spent_usd = amt(raw.spent_usd), remaining_usd = amt(raw.remaining_usd), used_percent = int(raw.used_percent)
  return limit_usd === undefined || spent_usd === undefined || remaining_usd === undefined || used_percent === undefined ? null : { limit_usd, spent_usd, remaining_usd, used_percent }
}
function parsePot(raw) {
  if (!isPlain(raw) || !['ok', 'added', 'exhausted', 'paused'].includes(raw.state) || typeof raw.topup_helps !== 'boolean') return null
  const out = { state: raw.state, topup_helps: raw.topup_helps }
  if ('returns_at' in raw) { const v = isoOrNull(raw.returns_at); if (v === undefined) return null; out.returns_at = v }
  if ('month' in raw) { if (raw.month === null) out.month = null; else { const m = parseFigures(raw.month); if (m === null) return null; out.month = m } }
  if ('windows' in raw) {
    if (!Array.isArray(raw.windows)) return null
    const windows = []
    for (const w of raw.windows) {
      const f = parseFigures(w)
      if (f === null || !Number.isInteger(w.window_seconds) || w.window_seconds < 0) return null
      const ret = isoOrNull(w.returns_at)
      if (ret === undefined) return null
      windows.push({ window_seconds: w.window_seconds, ...f, returns_at: ret })
    }
    out.windows = windows
  }
  return out
}
function parseBudgetType(raw) {
  if (!isPlain(raw) || !TYPES.includes(raw.type) || !METERS.includes(raw.meter)) return null
  const uses = int(raw.uses), spent_usd = amt(raw.spent_usd), from_added_usd = amt(raw.from_added_usd), used_percent = intOrNull(raw.used_percent)
  if (uses === undefined || spent_usd === undefined || from_added_usd === undefined || used_percent === undefined) return null
  let rate = null
  if (raw.rate !== null && raw.rate !== undefined) {
    if (!isPlain(raw.rate) || amt(raw.rate.usd) === undefined || !['minute', 'action'].includes(raw.rate.unit)) return null
    rate = { usd: raw.rate.usd, unit: raw.rate.unit }
  }
  return { type: raw.type, meter: raw.meter, uses, spent_usd, from_added_usd, used_percent, rate }
}
function parseBudgets(raw) {
  if (!isPlain(raw) || typeof raw.billed !== 'boolean') return null
  const out = { billed: raw.billed }
  if ('by_type' in raw) {
    if (!Array.isArray(raw.by_type)) return null
    out.by_type = raw.by_type.map(parseBudgetType).filter(Boolean)
  }
  if ('pots' in raw) {
    if (!isPlain(raw.pots)) return null
    const pots = {}
    for (const meter of METERS) if (raw.pots[meter] !== undefined) { const p = parsePot(raw.pots[meter]); if (p === null) return null; pots[meter] = p }
    out.pots = pots
  }
  if ('budgets' in raw) {
    if (!Array.isArray(raw.budgets)) return null
    const list = []
    for (const b of raw.budgets) {
      const p = parsePot(b)
      if (p === null || !isPlain(b) || typeof b.key !== 'string' || typeof b.name !== 'string' || !Array.isArray(b.meters)) return null
      list.push({ key: b.key.slice(0, 64), name: b.name.slice(0, 120), meters: b.meters.filter(m => METERS.includes(m)), ...p })
    }
    out.budgets = list
  }
  if ('added_budget' in raw) {
    if (raw.added_budget === null) out.added_budget = null
    else {
      const a = raw.added_budget
      if (!isPlain(a) || amt(a.remaining_usd) === undefined || isoOrNull(a.next_expiry) === undefined) return null
      out.added_budget = { remaining_usd: a.remaining_usd, next_expiry: a.next_expiry }
    }
  }
  if ('welcome' in raw) {
    if (raw.welcome === null) out.welcome = null
    else {
      const w = raw.welcome
      if (!isPlain(w) || amt(w.granted_usd) === undefined || amt(w.remaining_usd) === undefined || isoOrNull(w.expires_at) === undefined) return null
      out.welcome = { granted_usd: w.granted_usd, remaining_usd: w.remaining_usd, expires_at: w.expires_at }
    }
  }
  for (const k of ['welcome_offered', 'trials_full']) if (k in raw) { if (typeof raw[k] !== 'boolean') return null; out[k] = raw[k] }
  if ('trial' in raw) {
    if (raw.trial === null) out.trial = null
    else {
      const t = raw.trial
      if (!isPlain(t) || !['available', 'used', 'full', 'running', 'paying'].includes(t.state) || !Number.isInteger(t.days) || isoOrNull(t.ends_at) === undefined) return null
      out.trial = { state: t.state, days: t.days, ends_at: t.ends_at }
    }
  }
  return out
}
function parseCloudBudget(raw) {
  if (!isPlain(raw)) return null
  const budget_usd = amtOrNull(raw.budget_usd), used_usd = amt(raw.used_usd), left_usd = amtOrNull(raw.left_usd), topup_usd = amt(raw.topup_usd), extra_left_usd = amtOrNull(raw.extra_left_usd)
  if ([budget_usd, used_usd, left_usd, topup_usd, extra_left_usd].some(v => v === undefined)) return null
  return { budget_usd, used_usd, left_usd, topup_usd, extra_left_usd }
}
function parseUsage(raw) {
  if (!isPlain(raw) || !Array.isArray(raw.by_computer)) return null
  const cloud = raw.cloud === null || raw.cloud === undefined ? null : parseCloudBudget(raw.cloud)
  if (cloud === null && raw.cloud !== null && raw.cloud !== undefined) return null
  const period_start = iso(raw.period_start), period_end = iso(raw.period_end)
  if (period_start === undefined || period_end === undefined) return null
  const fields = ['run_hours_used', 'run_hours_included', 'always_on_used', 'always_on_included', 'computers_used', 'computers_included', 'runs_used', 'runs_included']
  const nums = {}
  for (const k of fields) { if (!Number.isFinite(raw[k]) || raw[k] < 0) return null; nums[k] = raw[k] }
  const rows = []
  for (const c of raw.by_computer) {
    if (!isPlain(c) || typeof c.id !== 'string' || typeof c.name !== 'string' || !['sleep', 'always'].includes(c.mode)) return null
    const run_seconds = num(c.run_seconds), runs = num(c.runs), model_nano = nano(c.model_nano), cloud_nano = nano(c.cloud_nano)
    if (run_seconds === undefined || runs === undefined || model_nano === undefined || cloud_nano === undefined) return null
    rows.push({ id: c.id, name: c.name.slice(0, 120), mode: c.mode, run_seconds, runs, model_nano, cloud_nano })
  }
  return { cloud, period_start, period_end, ...nums, by_computer: rows }
}
const PLAN_FIELDS = {
  source: v => str(v, 32), status: v => str(v, 32), level: strOrNull, seats: num, interval: v => v === 'month' || v === 'year' ? v : undefined,
  members: num, pending_invitations: num, currency: v => v === null ? null : (typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : undefined),
  member_limit: numOrNull, access_tier: num, payment_blocked: bool, current_period_end: isoOrNull, cancel_at_period_end: bool,
  checkout_available: bool, topup_usable: bool, credit_balance_usd: amt, credit_balance_credits: num, credit_next_expiry: isoOrNull,
}
function parsePlan(raw) {
  if (!isPlain(raw) || !('source' in raw || 'plan' in raw || 'status' in raw)) return null
  const out = {}
  for (const [k, fn] of Object.entries(PLAN_FIELDS)) if (k in raw) { const v = fn(raw[k]); if (v !== undefined) out[k] = v }
  if ('features' in raw && Array.isArray(raw.features)) out.features = raw.features.filter(x => typeof x === 'string').map(x => x.slice(0, 60)).slice(0, 100)
  if ('plan' in raw) {
    if (raw.plan === null) out.plan = null
    else if (isPlain(raw.plan)) {
      const p = {}
      for (const [k, fn] of Object.entries({ key: str, name: v => str(v, 120), kind: str, version: num })) if (k in raw.plan) { const v = fn(raw.plan[k]); if (v !== undefined) p[k] = v }
      if (Object.keys(p).length > 0) out.plan = p
    }
  }
  if ('display' in raw) {
    if (raw.display === null) out.display = null
    else if (isPlain(raw.display)) {
      const d = {}
      if (num(raw.display.usage_multiple) !== undefined) d.usage_multiple = raw.display.usage_multiple
      if (typeof raw.display.label === 'string') d.label = raw.display.label.slice(0, 60)
      out.display = d
    }
  }
  if ('allowances' in raw && Array.isArray(raw.allowances)) {
    const list = []
    for (const a of raw.allowances) {
      if (!isPlain(a)) continue
      const item = {}
      if (typeof a.kind === 'string') item.kind = a.kind.slice(0, 32)
      if (Number.isInteger(a.window_seconds) && a.window_seconds >= 0) item.window_seconds = a.window_seconds
      if (amt(a.limit_usd) !== undefined) item.limit_usd = a.limit_usd
      if (num(a.limit_credits) !== undefined) item.limit_credits = a.limit_credits
      if (Object.keys(item).length > 0) list.push(item)
    }
    out.allowances = list
  }
  if ('budgets' in raw) {
    if (raw.budgets === null) out.budgets = null
    else if (isPlain(raw.budgets)) {
      const b = {}
      for (const [k, v] of Object.entries(raw.budgets)) if (KEY.test(k) && amt(v) !== undefined) b[k] = v
      out.budgets = b
    }
  }
  if ('budget_list' in raw) {
    if (raw.budget_list === null) out.budget_list = null
    else if (Array.isArray(raw.budget_list)) {
      const list = []
      for (const b of raw.budget_list) {
        if (!isPlain(b) || typeof b.key !== 'string' || typeof b.name !== 'string' || amt(b.usd) === undefined || !Array.isArray(b.meters)) continue
        list.push({ key: b.key.slice(0, 64), name: b.name.slice(0, 120), meters: b.meters.filter(m => METERS.includes(m)), usd: b.usd })
      }
      out.budget_list = list
    }
  }
  if ('extra' in raw) {
    if (raw.extra === null) out.extra = null
    else if (isPlain(raw.extra)) {
      const e = {}
      for (const [k, v] of [['cap_usd', amt(raw.extra.cap_usd)], ['used_usd', amt(raw.extra.used_usd)], ['left_usd', amt(raw.extra.left_usd)]]) if (v !== undefined) e[k] = v
      if (['member', 'everyone', 'none'].includes(raw.extra.source)) e.source = raw.extra.source
      if (isPlain(raw.extra.used_by_pot)) {
        const pots = {}
        for (const [k, v] of Object.entries(raw.extra.used_by_pot)) if (KEY.test(k) && amt(v) !== undefined) pots[k] = v
        e.used_by_pot = pots
      }
      out.extra = e
    }
  }
  if ('pending_change' in raw) {
    if (raw.pending_change === null) out.pending_change = null
    else if (isPlain(raw.pending_change)) {
      const pc = raw.pending_change, item = {}
      if (typeof pc.component === 'string') item.component = pc.component.slice(0, 64)
      if (pc.level_name === null || typeof pc.level_name === 'string') item.level_name = pc.level_name === null ? null : pc.level_name.slice(0, 120)
      if (Number.isInteger(pc.quantity)) item.quantity = pc.quantity
      if (Array.isArray(pc.computers)) item.computers = pc.computers.filter(c => isPlain(c) && typeof c.key === 'string' && Number.isInteger(c.quantity)).map(c => ({ key: c.key.slice(0, 64), quantity: c.quantity }))
      if (pc.interval === 'month' || pc.interval === 'year') item.interval = pc.interval
      if (iso(pc.effective_at) !== undefined) item.effective_at = pc.effective_at
      out.pending_change = item
    }
  }
  return Object.keys(out).length === 0 ? null : out
}
function parseComputer(raw, id) {
  if (!isPlain(raw) || raw.id !== id || (raw.kind !== undefined && raw.kind !== 'cloud')) return null
  const budget = raw.budget_nano === null ? null : nano(raw.budget_nano) && raw.budget_nano.length <= 18 ? raw.budget_nano : undefined
  if (budget === undefined) return null
  return {
    id: raw.id, name: str(raw.name, 120) ?? '', owner_user_id: str(raw.owner_user_id, 64) ?? null,
    state: strOrNull(raw.state), desired: strOrNull(raw.desired), state_since: strOrNull(raw.state_since),
    mode: raw.mode === 'always' ? 'always' : raw.mode === 'sleep' ? 'sleep' : null,
    budget_nano: budget,
  }
}
const summaryOf = c => ({ id: c.id, name: c.name, mode: c.mode, state: c.state, desired: c.desired, budget_nano: c.budget_nano })
export function createFleetSpending({ readState, isConnected, apiCall, server, activeSpace, changed = () => {}, clock = Date.now }) {
  const pending = new Map()
  const busy = new Set()
  const prune = now => { for (const [k, v] of pending) if (v.until <= now) pending.delete(k) }
  const roleOf = (state, space) => {
    const w = (Array.isArray(state?.workspaces) ? state.workspaces : []).find(x => isPlain(x) && x.id === space)
    return w !== undefined && typeof w.role === 'string' ? w.role : null
  }
  const bind = () => {
    let state
    try { state = readState() } catch { return fail('not_connected') }
    if (!isConnected(state) || !isPlain(state) || typeof state.token !== 'string' || state.token === '') return fail('not_connected')
    const account = typeof state.user?.id === 'string' && state.user.id !== '' ? state.user.id : null
    let space, base
    try { space = activeSpace(state) } catch { return fail('forbidden') }
    if (typeof space !== 'string' || !UUID.test(space)) return fail('forbidden')
    try { base = server() } catch { return fail('unavailable') }
    if (typeof base !== 'string' || base === '') return fail('unavailable')
    return { ok: true, token: state.token, account, space, base, role: roleOf(state, space) }
  }
  const fresh = b => {
    try {
      const cur = readState()
      return isConnected(cur) && cur.token === b.token &&
        (typeof cur.user?.id === 'string' && cur.user.id !== '' ? cur.user.id : null) === b.account &&
        activeSpace(cur) === b.space && server() === b.base && roleOf(cur, b.space) === b.role
    } catch { return false }
  }
  const refusal = (r, readOnly) => {
    const code = typeof r?.body?.error === 'string' ? r.body.error : ''
    if (KNOWN.has(code)) return fail(code)
    if (r?.status === 401) return fail('not_connected')
    if (r?.status === 403) return fail('forbidden')
    if (r?.status === 404) return fail(readOnly ? 'not_found' : 'forbidden')
    if (r?.status === 429) return fail('rate_limited')
    return fail(readOnly ? 'unavailable' : 'refused')
  }
  const readJson = async (b, path) => {
    let r
    try { r = await apiCall(path, { method: 'GET', token: b.token, base: b.base, timeoutMs: 8000 }) } catch { return fail('unavailable') }
    return r?.status === 200 ? { ok: true, body: r.body } : refusal(r, true)
  }
  const canManage = (b, c) => b.role === 'owner' || b.role === 'admin' || (b.account !== null && c.owner_user_id === b.account)
  /** Active-space usage, plan and budgets; with an id, also that computer's current budget_nano. Read-only. */
  async function get(id) {
    const hasId = id !== undefined && id !== null && id !== ''
    if (hasId && (typeof id !== 'string' || !UUID.test(id))) return fail('invalid_request')
    const b = bind()
    if (!b.ok) return b
    try {
      const root = '/v1/workspaces/' + encodeURIComponent(b.space)
      const [u, p, bg, c] = await Promise.all([
        readJson(b, root + '/computers/usage'),
        readJson(b, root + '/plan'),
        readJson(b, root + '/billing/budgets'),
        hasId ? readJson(b, root + '/computers/' + encodeURIComponent(id)) : Promise.resolve({ ok: true, body: null }),
      ])
      if (!fresh(b)) return fail('stale')
      if (!u.ok) return u
      if (!p.ok) return p
      if (!bg.ok) return bg
      if (hasId && !c.ok) return c
      const usage = parseUsage(u.body), plan = parsePlan(p.body), budgets = parseBudgets(bg.body)
      if (usage === null || plan === null || budgets === null) return fail('unavailable')
      let computer
      if (hasId) {
        computer = parseComputer(isPlain(c.body) ? c.body.computer : null, id)
        if (computer === null) return fail('unavailable')
      }
      return { ok: true, usage, plan, budgets, ...(hasId ? { computer: summaryOf(computer) } : {}) }
    } catch { return fail('unavailable') }
  }
  /** Preview (confirm absent/false) then apply (confirm true + ticket) a per-computer budget_nano change only. */
  async function set(raw) {
    if (!isPlain(raw) || Object.keys(raw).some(k => !SET_KEYS.has(k))) return fail('invalid_request')
    if (typeof raw.id !== 'string' || !UUID.test(raw.id) || !('budget_nano' in raw)) return fail('invalid_request')
    let target
    if (raw.budget_nano === null) target = null
    else if (typeof raw.budget_nano === 'string' && /^[0-9]{1,18}$/.test(raw.budget_nano)) {
      try { if (BigInt(raw.budget_nano) <= 0n) return fail('invalid_budget'); target = BigInt(raw.budget_nano).toString() } catch { return fail('invalid_budget') }
    } else return fail('invalid_budget')
    if (raw.confirm !== undefined && typeof raw.confirm !== 'boolean') return fail('invalid_request')
    const confirm = raw.confirm === true
    if (confirm && (typeof raw.ticket !== 'string' || raw.ticket === '')) return fail('stale')
    const b = bind()
    if (!b.ok) return b
    const key = 'budget:' + b.space + ':' + raw.id
    if (busy.has(key)) return fail('busy')
    busy.add(key)
    let sent = false
    try {
      let now = clock(), record = null
      if (confirm) {
        prune(now)
        const t = pending.get(raw.ticket)
        if (!t) return fail('stale')
        if (t.token !== b.token || t.account !== b.account || t.space !== b.space || t.base !== b.base ||
            t.role !== b.role || t.machineId !== raw.id || t.target !== target || t.until <= now) { pending.delete(raw.ticket); return fail('stale') }
        record = t
        pending.delete(raw.ticket) // single use, consumed before reads
      }
      const res = await readJson(b, '/v1/workspaces/' + encodeURIComponent(b.space) + '/computers/' + encodeURIComponent(raw.id))
      if (!res.ok) return fail(res.error)
      if (!fresh(b)) return fail('stale')
      const machine = parseComputer(isPlain(res.body) ? res.body.computer : null, raw.id)
      if (machine === null) return fail('unavailable')
      if (!canManage(b, machine)) return fail('forbidden')
      if (machine.desired === 'deleted' || machine.state === 'deleting') return fail('computer_deleting')
      const fp = JSON.stringify(['computer-budget', raw.id, target, b.role, machine.owner_user_id, machine.state, machine.desired, machine.state_since, machine.mode, machine.budget_nano])
      if (confirm && (record.until <= clock() || record.fingerprint !== fp)) return fail('stale')
      const before = machine.budget_nano, changedNow = before !== target
      if (!confirm) {
        now = clock()
        prune(now)
        if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value)
        const ticket = randomUUID()
        pending.set(ticket, { token: b.token, account: b.account, space: b.space, base: b.base, role: b.role, machineId: raw.id, target, fingerprint: fp, until: now + TICKET_TTL_MS })
        return {
          ok: true, ticket, kind: 'computer-budget', id: machine.id, name: machine.name,
          before: { budget_nano: before }, after: { budget_nano: target }, changes: { budget_nano: target },
          changed: changedNow, expiresIn: TICKET_TTL_MS,
        }
      }
      if (record.until <= clock() || !fresh(b)) return fail('stale')
      if (!changedNow) return { ok: true, accepted: true, changed: false, computer: summaryOf({ ...machine, budget_nano: target }) }
      sent = true
      let result
      try {
        result = await apiCall('/v1/workspaces/' + encodeURIComponent(b.space) + '/computers/' + encodeURIComponent(raw.id), {
          method: 'PATCH', token: b.token, base: b.base, body: { budget_nano: target }, timeoutMs: 25000,
        })
      } catch { return fail('uncertain') }
      if (!fresh(b) || !result || !result.status || result.status >= 500) return fail('uncertain')
      if (result.status !== 200) return refusal(result, false)
      const saved = parseComputer(isPlain(result.body) ? result.body.computer : null, raw.id)
      if (saved === null || saved.budget_nano !== target) return fail('uncertain')
      changed?.()
      return { ok: true, accepted: true, changed: true, computer: summaryOf(saved) }
    } catch { return fail(sent ? 'uncertain' : 'unavailable') } finally { busy.delete(key) }
  }
  return { get, set }
}
