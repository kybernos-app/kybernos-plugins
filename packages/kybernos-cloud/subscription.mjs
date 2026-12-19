// The person's own subscription, read and managed inside the app: the host side.
//
// The server's calls (kybernos-server `docs/contract/in-app-subscription.md` §§ 1, 2 and 5; card and invoices from `GET …/llm/billing`):
//   GET  /v1/workspaces/{id}/billing/subscription          what the person pays for, and what they may do about it
//   GET  /v1/workspaces/{id}/billing/budgets               what is left, in billed dollars
//   GET  /v1/workspaces/{id}/llm/billing                   the card it is paid with and the latest invoices
//   POST /v1/workspaces/{id}/billing/subscription/stop     stops at the end of the paid period (at once after a refused payment)
//   POST /v1/workspaces/{id}/billing/subscription/resume   takes a stop back, while it has not happened
//
// The page asks this module, never the server: the device token stays here. Only the person's own space is concerned (a team is
// managed on the server's web pages). Every answer is reduced to what the page shows: known words, amounts as decimal strings,
// dates as ISO texts. A server without these routes answers `unsupported`, and the page offers its web account page instead.

const STATES = ['none', 'active', 'stopping', 'payment_failed']
const MANAGERS = ['web', 'app_store', 'google_play', 'owner']
/** The pots, in the order the page lists them: AI, the computer online, linked apps. */
export const POTS = ['models', 'cloud', 'connectors']
const POT_STATES = ['ok', 'added', 'exhausted', 'paused']
/** How long an answer about the budgets is reused. */
const BUDGETS_KEPT_MS = 20000
/** The 409 words the page has its own sentence for. */
const CONFLICTS = ['no_subscription', 'not_billed_here', 'payment_past_due', 'change_in_progress']

const isObject = (v) => v !== null && typeof v === 'object' && Array.isArray(v) !== true
const amount = (v) => (typeof v === 'string' && /^\d{1,12}(\.\d{1,9})?$/.test(v) ? v : null)
const when = (v) => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null)
const currencyOf = (v) => (typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : null)
const words = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 60) : null)
const oneOf = (v, list) => (list.indexOf(v) >= 0 ? v : null)
const keyOf = (v) => (isObject(v) && typeof v.key === 'string' && /^[A-Za-z0-9:_-]{1,64}$/.test(v.key) ? v.key : null)

/** `GET …/billing/subscription`, reduced; null when it is not that answer. */
export const subscriptionView = (body) => {
  if (!isObject(body)) return null
  const state = oneOf(body.state, STATES)
  if (state === null) return null
  const level = isObject(body.level) ? words(body.level.name) : null
  const plan = isObject(body.plan) ? words(body.plan.name) : null
  const price = isObject(body.price) && amount(body.price.amount) !== null ? { amount: amount(body.price.amount), per: body.price.per === 'year' ? 'year' : 'month' } : null
  const next = isObject(body.next_payment) && when(body.next_payment.date) !== null
    ? { date: when(body.next_payment.date), amount: amount(body.next_payment.amount), currency: currencyOf(body.next_payment.currency) }
    : null
  const failed = isObject(body.payment_failed)
    ? { free_after: when(body.payment_failed.free_after), ai_paused: body.payment_failed.ai_paused === true, now_free: body.payment_failed.now_free === true }
    : null
  // The free trial the person is IN (kybernos-server ADR 0088 § 7). One they may still have, or had, is not theirs to count days on.
  const trial = isObject(body.trial) && body.trial.state === 'running' ? { ends_at: when(body.trial.ends_at) } : null
  const may = isObject(body.actions) ? body.actions : {}
  return {
    state,
    managed_by: oneOf(body.managed_by, MANAGERS),
    name: level !== null ? level : plan,
    // Which of the offers this is, so that the offers screen can mark it.
    plan_key: keyOf(body.plan),
    level_key: keyOf(body.level),
    interval: oneOf(body.interval, ['year', 'month']),
    currency: currencyOf(body.currency),
    price,
    next_payment: next,
    period_end: when(body.current_period_end),
    ends_at: when(body.ends_at),
    payment_failed: failed,
    ...(trial !== null ? { trial } : {}),
    actions: { stop: may.stop === true, resume: may.resume === true, change: may.change === true, manage_card: may.manage_card === true },
  }
}

const potView = (key, pot) => {
  if (!isObject(pot)) return null
  const m = isObject(pot.month) ? pot.month : null
  const month = m !== null && amount(m.limit_usd) !== null && amount(m.spent_usd) !== null ? { limit: amount(m.limit_usd), spent: amount(m.spent_usd) } : null
  // `topup_helps`: buying budget would make this pot usable now, for this person. Offer it then, and only then.
  return { key, state: oneOf(pot.state, POT_STATES) || 'ok', returns_at: when(pot.returns_at), topup_helps: pot.topup_helps === true, month }
}

/** `GET …/billing/budgets`, reduced; null when it is not that answer. */
export const budgetsView = (body) => {
  if (!isObject(body) || typeof body.billed !== 'boolean') return null
  const pots = isObject(body.pots) ? body.pots : {}
  const added = isObject(body.added_budget) && amount(body.added_budget.remaining_usd) !== null
    ? { remaining: amount(body.added_budget.remaining_usd), next_expiry: when(body.added_budget.next_expiry) }
    : null
  const welcome = isObject(body.welcome) && amount(body.welcome.granted_usd) !== null && amount(body.welcome.remaining_usd) !== null
    ? { granted: amount(body.welcome.granted_usd), remaining: amount(body.welcome.remaining_usd), expires_at: when(body.welcome.expires_at) }
    : null
  return { billed: body.billed, pots: POTS.map((key) => potView(key, pots[key])).filter((p) => p !== null), added, welcome }
}

/** The card and the latest invoice of `GET …/llm/billing`: the brand, four digits, one amount and its date. Nothing else leaves. */
export const cardAndInvoice = (body) => {
  const o = isObject(body) ? body : {}
  const pm = isObject(o.payment_method) ? o.payment_method : null
  const card = pm !== null && typeof pm.last4 === 'string' && /^\d{4}$/.test(pm.last4) ? { brand: words(pm.brand), last4: pm.last4 } : null
  let invoice = null
  for (const row of Array.isArray(o.invoices) ? o.invoices : []) {
    if (!isObject(row) || amount(row.amount) === null || currencyOf(row.currency) === null || when(row.created) === null) continue
    if (invoice === null || Date.parse(row.created) > Date.parse(invoice.created)) invoice = { amount: amount(row.amount), currency: currencyOf(row.currency), created: when(row.created) }
  }
  return { card, invoice }
}

/**
 * @param {{ call: Function, ownSpace: () => ({ token: string, workspaceId: string } | { error: string }),
 *           ended: (res: object, token: string) => Promise<boolean> }} deps
 *   `call(path, { method, token })` is the plugin's server call; `ownSpace` names the person's own space and the token that reads
 *   it; `ended` says that a refusal means this computer's connection is over.
 */
export const createSubscription = ({ call, ownSpace, ended, now = Date.now }) => {
  const refusal = async (res, token) => {
    if (res.status === 200 && isObject(res.body)) return null
    if (res.status === 0) return { ok: false, error: 'network' }
    if (await ended(res, token)) return { ok: false, error: 'session_ended' }
    const code = isObject(res.body) && typeof res.body.error === 'string' ? res.body.error : ''
    if (res.status === 404) return { ok: false, error: 'unsupported' }
    if (res.status === 501) return { ok: false, error: 'billing_disabled' }
    if (res.status === 403) return { ok: false, error: code === 'managed_on_web' ? 'managed_on_web' : 'forbidden' }
    if (res.status === 429) return { ok: false, error: 'rate_limited' }
    if (res.status === 502) return { ok: false, error: 'provider' }
    if (res.status === 409 && CONFLICTS.indexOf(code) >= 0) return { ok: false, error: code }
    return { ok: false, error: 'failed' }
  }
  const base = (own) => '/v1/workspaces/' + encodeURIComponent(own.workspaceId) + '/'

  const view = async () => {
    const own = ownSpace()
    if (own.error !== undefined) return { ok: false, error: own.error }
    const res = await call(base(own) + 'billing/subscription', { token: own.token })
    const no = await refusal(res, own.token)
    if (no !== null) return no
    const subscription = subscriptionView(res.body)
    if (subscription === null) return { ok: false, error: 'failed' }
    // The two other reads may fail on their own: the page then says less, it does not fail.
    const [budgets, billing] = await Promise.all([
      call(base(own) + 'billing/budgets', { token: own.token }),
      call(base(own) + 'llm/billing', { token: own.token }),
    ])
    return {
      ok: true,
      workspace_id: own.workspaceId,
      subscription,
      budgets: budgets.status === 200 ? budgetsView(budgets.body) : null,
      ...cardAndInvoice(billing.status === 200 ? billing.body : null),
    }
  }

  const act = async (what) => {
    const own = ownSpace()
    if (own.error !== undefined) return { ok: false, error: own.error }
    const res = await call(base(own) + 'billing/subscription/' + what, { method: 'POST', token: own.token })
    const no = await refusal(res, own.token)
    if (no !== null) return no
    const subscription = subscriptionView(res.body)
    if (subscription === null) return { ok: false, error: 'failed' }
    return { ok: true, subscription, ended_now: res.body.ended_now === true }
  }

  // What is left, for the alert above the composer and the menu's line: asked often, so an answer is kept for a moment (the server counts these reads with the subscription's).
  let kept = null
  const budgets = async (fresh) => {
    const own = ownSpace()
    if (own.error !== undefined) return { ok: false, error: own.error }
    if (fresh !== true && kept !== null && kept.token === own.token && now() - kept.at < BUDGETS_KEPT_MS) return kept.answer
    const res = await call(base(own) + 'billing/budgets', { token: own.token })
    const no = await refusal(res, own.token)
    if (no !== null) return no
    const read = budgetsView(res.body)
    if (read === null) return { ok: false, error: 'failed' }
    kept = { at: now(), token: own.token, answer: { ok: true, budgets: read } }
    return kept.answer
  }

  return { view, stop: () => act('stop'), resume: () => act('resume'), budgets }
}
