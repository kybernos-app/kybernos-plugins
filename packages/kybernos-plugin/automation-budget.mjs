// A decision over one atomic snapshot, not an accounting ledger. The caller must
// reserve the approved amount before dispatch. Never infer costs from token counts.
const amount = n => Number.isSafeInteger(n) && n >= 0
const units = new Set(['usd_micros', 'plan_bps', 'model_calls'])
const scopes = new Set(['globalPlan', 'agentMonthly', 'cloudMonthly'])
const valid = (unit, n) => amount(n) && (unit !== 'plan_bps' || n <= 10000)
export const validBudget = caps => !!caps && units.has(caps.unit) && valid(caps.unit, caps.run) &&
  valid(caps.unit, caps.day) && caps.run <= caps.day && ['ask', 'stop'].includes(caps.end)

// External ceilings may use different units; check their own estimate separately.
// A missing scope must be explicitly excluded by the trusted accounting layer.
export function budgetPreflight(snapshot) {
  const { caps, used, estimate, remaining } = snapshot ?? {}
  const stop = reason => ({ action: 'stop', reason })
  if (!validBudget(caps)) return stop('invalid_caps')
  // A run can span midnight: its lifetime charge may exceed today’s usage.
  if (snapshot.metered !== true || used?.unit !== caps.unit || estimate?.unit !== caps.unit ||
      !amount(used.run) || !amount(used.day) || !amount(estimate.value) ||
      !remaining || typeof remaining !== 'object' || Array.isArray(remaining)) return stop('unmetered')
  const exceeded = []
  for (const key of ['run', 'day']) if (estimate.value > caps[key] - used[key]) exceeded.push(key)
  for (const key of Object.keys(remaining)) if (!scopes.has(key)) return stop('unknown_scope')
  for (const key of scopes) {
    const entry = remaining[key]
    if (entry === 'not_applicable') continue
    if (!entry || !units.has(entry.unit) || !valid(entry.unit, entry.value) || !amount(entry.estimate)) return stop('unmetered')
    if (entry.unit === caps.unit && entry.estimate !== estimate.value) return stop('inconsistent_estimate')
    if (entry.estimate > entry.value) exceeded.push(key)
  }
  if (exceeded.length) return { action: exceeded.some(k => scopes.has(k)) ? 'stop' : caps.end, reason: 'limit', exceeded }
  return { action: 'allow' }
}
