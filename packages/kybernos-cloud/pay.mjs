// Offers, payment and top-up inside the app: the host side.
//
// The server's calls (kybernos-server `docs/contract/in-app-subscription.md` §§ 4 and 6):
//   GET    /v1/offers                                            public: the plans, their prices, the top-up bounds, the welcome budget
//   POST   /v1/workspaces/{id}/billing/checkout                  opens a payment page, payable for 35 minutes
//   GET    /v1/workspaces/{id}/billing/checkout/{session_id}     waiting | confirmed | abandoned (« I have paid: check »)
//   DELETE /v1/workspaces/{id}/billing/checkout/{session_id}     closes the page (« Cancel »)
//   POST   /v1/workspaces/{id}/billing/portal                    the provider's page for the card and the invoices
//   POST   /v1/workspaces/{id}/billing/change/preview            what a change of level or rhythm would cost: nothing changes (§ 3)
//   POST   /v1/workspaces/{id}/billing/change                    the change itself, never above the amount shown
//
// The page asks this module, never the server: the device token stays here, and so does the address of a payment page unless no browser
// could be opened for it. Only the person's own space is concerned (a team is managed on the website). No return address is sent: the
// payment provider then comes back to a neutral page of the server, which says to return to Kybernos. Every answer is reduced to what
// the screens show: known words, amounts as decimal strings, dates as ISO texts. A document of offers this app does not know, or one
// with no budgets in dollars, sells nothing: the screens say the purchase cannot be made here yet.

export const OFFERS_SCHEMA = 2
const SESSION_ID = /^[A-Za-z0-9_-]{1,210}$/
const PLAN_KEY = /^[a-z0-9][a-z0-9-]{0,62}$/
const COMPONENT_KEY = /^[A-Za-z0-9:_-]{1,64}$/
const FEATURE_KEY = /^[a-z][a-z0-9_.]{0,48}$/
const LANGUAGE = /^[a-z]{2,3}(-[A-Z]{2})?$/
/** The 409 words of a purchase that the screens have their own sentence for. */
const CONFLICTS = ['subscription_exists', 'currency_locked', 'topup_not_usable', 'plan_scope']
/** The 409 words of a change that the screens have their own sentence for. */
const CHANGE_CONFLICTS = ['no_subscription', 'not_billed_here', 'payment_past_due', 'no_change', 'interval_change_at_renewal', 'subscription_stopping', 'change_in_progress', 'preview_expired', 'price_changed', 'payment_declined', 'payment_authentication_required']
/** Creating a payment page talks to the payment provider several times. */
const SLOW_MS = 30000

const isObject = (v) => v !== null && typeof v === 'object' && Array.isArray(v) !== true
const objects = (v) => (Array.isArray(v) ? v.filter(isObject) : [])
const amount = (v) => (typeof v === 'string' && /^\d{1,12}(\.\d{1,9})?$/.test(v) ? v : null)
const when = (v) => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null)
const currencyOf = (v) => (typeof v === 'string' && /^[A-Z]{3}$/.test(v) ? v : null)
const whole = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null)
const oneOf = (v, list) => (list.indexOf(v) >= 0 ? v : null)
const httpUrl = (v) => {
  try {
    const u = new URL(String(v))
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch (e) { return null }
}

/** A name by language code, from the document's `copy`. Null when there is no English name (the one that is always there). */
const namesOf = (copy) => {
  const out = {}
  for (const [lang, words] of Object.entries(isObject(copy) ? copy : {}).slice(0, 24)) {
    if (LANGUAGE.test(lang) && isObject(words) && typeof words.name === 'string' && words.name.trim() !== '') out[lang] = words.name.trim().slice(0, 40)
  }
  return out.en === undefined ? null : out
}
const featuresOf = (components) => [...new Set(components.flatMap((c) => (Array.isArray(c.features) ? c.features : [])).filter((k) => typeof k === 'string' && FEATURE_KEY.test(k)))].slice(0, 24)
/** `{ EUR: { year: '19.00', month: '24.00' } }`, keeping only the commitments asked for. */
const pricesOf = (prices, kinds) => {
  const out = {}
  for (const [currency, by] of Object.entries(isObject(prices) ? prices : {}).slice(0, 12)) {
    if (currencyOf(currency) === null || !isObject(by)) continue
    const kept = {}
    for (const kind of kinds) if (amount(by[kind]) !== null && Number(by[kind]) > 0) kept[kind] = by[kind]
    if (Object.keys(kept).length > 0) out[currency] = kept
  }
  return out
}

/** The pots a monthly budget can be split into, in the order the screens say them (server ADR 0059, amended by ADR 0076 on 2026-12-03: Telephony). */
export const POTS = ['models', 'cloud', 'connectors', 'telephony']
/**
 * The budgets of a level, as the server sends them: the four pots (Telephony may be absent on an older server), or ONE pool `{ all }` spent
 * on every pot (the Max levels). Null when it is neither. Keeping only three pots lost the Telephony dollar of Plus and Pro (the app said
 * $18 and $37 where the website and the server say $19 and $39) and every Max level (owner, 2026-12-10).
 */
export const budgetsOf = (b) => {
  if (!isObject(b)) return null
  if (amount(b.all) !== null && Number(b.all) > 0) return { all: b.all }
  if (amount(b.models) === null || amount(b.cloud) === null || amount(b.connectors) === null) return null
  const out = {}
  for (const pot of POTS) if (amount(b[pot]) !== null) out[pot] = b[pot]
  return out
}

/** A level that can be shown and sold: a name, the budgets it includes each month (pots or one pool), and at least one price. */
const levelOf = (component) => {
  const names = namesOf(component.copy)
  const budgets = budgetsOf(component.budgets)
  const prices = pricesOf(component.prices, ['year', 'month'])
  if (typeof component.key !== 'string' || !COMPONENT_KEY.test(component.key) || names === null || budgets === null || Object.keys(prices).length === 0) return null
  const times = Number.isFinite(component.usage_multiple) && component.usage_multiple > 0 ? component.usage_multiple : null
  return { key: component.key, names, budgets, times, features: featuresOf([component]), prices }
}

const individualOf = (plan) => {
  if (typeof plan.key !== 'string' || !PLAN_KEY.test(plan.key)) return null
  // A computer sold by itself (a machine, and no multiple of a plan's credit) is bought where computers are made, not among the plans.
  const levels = objects(plan.components).filter((c) => !(isObject(c.computer) && c.usage_multiple === undefined)).map(levelOf).filter((l) => l !== null).slice(0, 24)
  return levels.length === 0 ? null : { key: plan.key, levels }
}

/** A top-up sold by the dollar of budget. A pack that grants anything else is not offered. */
const topupOf = (plan) => {
  const pack = isObject(plan.pack) ? plan.pack : null
  const component = objects(plan.components)[0]
  if (typeof plan.key !== 'string' || !PLAN_KEY.test(plan.key) || pack === null || component === undefined) return null
  const min = whole(pack.min_qty, 1, 100000)
  const max = whole(pack.max_qty, 1, 100000)
  const budget = amount(pack.budget_usd)
  const prices = pricesOf(component.prices, ['once'])
  if (typeof component.key !== 'string' || !COMPONENT_KEY.test(component.key) || min === null || max === null || max < min || budget === null || !(Number(budget) > 0) || Object.keys(prices).length === 0) return null
  return { key: plan.key, component: component.key, min, max, months: whole(pack.expires_months, 1, 120), budget, prices }
}

const freeOf = (plan) => {
  const gift = isObject(plan.welcome_credit) ? plan.welcome_credit : null
  const welcome = gift !== null && amount(gift.amount_usd) !== null && Number(gift.amount_usd) > 0 ? { amount: gift.amount_usd, days: whole(gift.days, 1, 3660) } : null
  return { features: featuresOf(objects(plan.components)), welcome }
}

/** `GET /v1/offers`, reduced to what a person's own app sells; null when this is not a document it knows. */
export const offersView = (body) => {
  if (!isObject(body) || body.schema !== OFFERS_SCHEMA || !Array.isArray(body.plans)) return null
  const plans = objects(body.plans).slice().sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0))
  const first = (kind, read) => plans.filter((p) => p.kind === kind).map(read).find((p) => p !== null) || null
  const months = isObject(body.formulas) && isObject(body.formulas.months_in) ? body.formulas.months_in : {}
  const web = isObject(body.channels) && isObject(body.channels.web) ? body.channels.web.provider : null
  return {
    tax_basis: oneOf(body.tax_basis, ['inclusive', 'exclusive']) || 'not_stated',
    sells: web === 'stripe',
    months_in_year: whole(months.year, 1, 36) || 12,
    free: first('free', freeOf),
    individual: first('individual', individualOf),
    topup: first('topup', topupOf),
  }
}

/** The status of a payment page; the address stays here, the answer only says whether the page can be opened again. */
export const paymentView = (body) => {
  if (!isObject(body)) return null
  const state = oneOf(body.state, ['waiting', 'confirmed', 'abandoned'])
  if (state === null) return null
  const t = isObject(body.topup) ? body.topup : null
  const topup = t !== null && amount(t.paid) !== null && currencyOf(t.currency) !== null
    ? { added: amount(t.added_usd), paid: t.paid, currency: t.currency, expires_at: when(t.expires_at) } : null
  return { state, kind: body.kind === 'topup' ? 'topup' : 'subscription', expires_at: when(body.expires_at), can_reopen: state === 'waiting' && httpUrl(body.url) !== null, topup }
}

const sideOf = (v) => {
  if (!isObject(v) || typeof v.name !== 'string' || v.name.trim() === '' || typeof v.component !== 'string' || !COMPONENT_KEY.test(v.component)) return null
  const interval = oneOf(v.interval, ['year', 'month'])
  if (interval === null || amount(v.price) === null) return null
  return { component: v.component, name: v.name.trim().slice(0, 40), interval, price: v.price }
}

/** `POST …/billing/change/preview`, reduced to what the question shows. A change that can be made carries the moment it was worked out for.
 *  `at_period_end`: a move down, or yearly to monthly, that the server schedules for `effective_at`. `no_refund` (a move down at once) and `at_renewal` (yearly to monthly
 *  refused) are what servers older than 2026-12-08 and 2026-12-09 answer: still read, so that the question never fails on them. */
export const changeView = (body) => {
  if (!isObject(body)) return null
  const from = sideOf(body.from)
  const to = sideOf(body.to)
  const rule = oneOf(body.rule, ['charged_now', 'at_period_end', 'no_refund', 'at_renewal'])
  const currency = currencyOf(body.currency)
  const chargeNow = amount(body.charge_now)
  if (from === null || to === null || rule === null || currency === null || chargeNow === null) return null
  const budgets = budgetsOf(body.to.budgets)
  const next = isObject(body.next_payment) && when(body.next_payment.date) !== null ? { date: body.next_payment.date, amount: amount(body.next_payment.amount) } : null
  const proration = whole(body.proration_date, 1, 1e11)
  return { from, to: { ...to, budgets }, rule, currency, can_apply: body.can_apply === true && proration !== null, charge_now: chargeNow, next_payment: next, ends_at: when(body.ends_at), effective_at: rule === 'at_period_end' ? when(body.effective_at) : null, proration_date: proration }
}

/** `{ component?, interval? }`, at least one of them; null when it is neither. */
const changeAsked = (b) => {
  const component = b.component === undefined ? null : b.component
  const interval = b.interval === undefined ? null : b.interval
  if ((component === null && interval === null) || (component !== null && (typeof component !== 'string' || !COMPONENT_KEY.test(component))) || (interval !== null && interval !== 'year' && interval !== 'month')) return null
  // A promotion code the person typed: passed on as typed (trimmed), the server says whether it exists.
  const code = typeof b.promotion_code === 'string' ? b.promotion_code.trim() : ''
  if (b.promotion_code !== undefined && (typeof b.promotion_code !== 'string' || code.length > 64)) return null
  return { ...(component === null ? {} : { component }), ...(interval === null ? {} : { interval }), ...(code === '' ? {} : { promotion_code: code }) }
}

/**
 * @param {{ call: Function, ownSpace: () => ({ token: string, workspaceId: string } | { error: string }),
 *           ended: (res: object, token: string) => Promise<boolean>,
 *           handOver: (req: object, body: object, url: string, deps: object, extra: object) => Promise<object> }} deps
 *   `call(path, { method, token, body, timeoutMs })` is the plugin's server call; `ownSpace` names the person's own space and the token
 *   that reads it; `ended` says that a refusal means this computer's connection is over; `handOver` opens an address in the system
 *   browser of this computer, or hands it back to the page when it cannot.
 */
export const createPayments = ({ call, ownSpace, ended, handOver }) => {
  const no = (error, more) => ({ ok: false, error, ...more })

  const refusal = async (res, token) => {
    if (res.status === 200 && isObject(res.body)) return null
    if (res.status === 0) return no('network')
    if (await ended(res, token)) return no('session_ended')
    const code = isObject(res.body) && typeof res.body.error === 'string' ? res.body.error : ''
    if (res.status === 501) return no('billing_disabled')
    // A team's money is managed on the website, whoever asks from an app.
    if (res.status === 403) return no(code === 'managed_on_web' ? 'managed_on_web' : 'forbidden')
    if (res.status === 404) return no('not_found')
    if (res.status === 429) return no('rate_limited')
    if (res.status === 502) return no('provider')
    if (res.status === 409 && (CONFLICTS.indexOf(code) >= 0 || CHANGE_CONFLICTS.indexOf(code) >= 0 || code === 'already_paid')) return no(code)
    if (res.status === 422) return no(code === 'promotion_code_invalid' ? code : 'refused')
    return no('failed')
  }
  const checkoutPath = (own, session) => '/v1/workspaces/' + encodeURIComponent(own.workspaceId) + '/billing/checkout' + (session === undefined ? '' : '/' + session)

  /** Public, signed in or not: no token is sent. */
  const offers = async () => {
    const res = await call('/v1/offers', {})
    if (res.status === 0) return no('network')
    if (res.status === 429) return no('rate_limited')
    if (res.status === 404) return no('unsupported')
    if (res.status !== 200) return no('failed')
    const view = offersView(res.body)
    return view === null ? no('unsupported') : { ok: true, offers: view }
  }

  /** `{ plan, component?, quantity?, currency, interval?, open? }` → the payment page of that purchase. */
  const start = async (req, body, deps = {}) => {
    const b = isObject(body) ? body : {}
    const component = b.component === undefined ? null : b.component
    const interval = b.interval === undefined ? null : b.interval
    const quantity = b.quantity === undefined ? 1 : b.quantity
    if (typeof b.plan !== 'string' || !PLAN_KEY.test(b.plan) || currencyOf(b.currency) === null || (component !== null && (typeof component !== 'string' || !COMPONENT_KEY.test(component)))
      || (interval !== null && interval !== 'year' && interval !== 'month') || whole(quantity, 1, 100000) === null) return no('bad_request')
    const own = ownSpace()
    if (own.error !== undefined) return no(own.error)
    const payload = { plan: b.plan, quantity, currency: b.currency, ...(component === null ? {} : { component }), ...(interval === null ? {} : { interval }) }
    const res = await call(checkoutPath(own), { method: 'POST', token: own.token, body: payload, timeoutMs: SLOW_MS })
    const refused = await refusal(res, own.token)
    if (refused !== null) return refused
    const url = httpUrl(res.body.url)
    if (url === null) return no('bad_link')
    const session = typeof res.body.session_id === 'string' && SESSION_ID.test(res.body.session_id) ? res.body.session_id : null
    if (session === null) return no('failed')
    return handOver(req, b, url, deps, { session_id: session, expires_at: when(res.body.expires_at) })
  }

  const read = async (session) => {
    if (typeof session !== 'string' || !SESSION_ID.test(session)) return no('bad_request')
    const own = ownSpace()
    if (own.error !== undefined) return no(own.error)
    const res = await call(checkoutPath(own, session), { token: own.token, timeoutMs: SLOW_MS })
    const refused = await refusal(res, own.token)
    if (refused !== null) return refused
    const view = paymentView(res.body)
    return view === null ? no('failed') : { ok: true, view, url: httpUrl(res.body.url) }
  }

  const status = async (session) => {
    const r = await read(session)
    return r.ok === true ? { ok: true, ...r.view } : r
  }

  /** Opens the same payment page again, while it can still be paid; otherwise answers where it stands. */
  const reopen = async (req, body, deps = {}) => {
    const b = isObject(body) ? body : {}
    const r = await read(b.session_id)
    if (r.ok !== true) return r
    return r.view.can_reopen === true ? handOver(req, b, r.url, deps, { ...r.view }) : { ok: true, ...r.view }
  }

  /** Closes a payment page. `already_paid` says it was paid (or its payment is on the way): read the status again. */
  const cancel = async (body) => {
    const session = isObject(body) ? body.session_id : undefined
    if (typeof session !== 'string' || !SESSION_ID.test(session)) return no('bad_request')
    const own = ownSpace()
    if (own.error !== undefined) return no(own.error)
    const res = await call(checkoutPath(own, session), { method: 'DELETE', token: own.token, timeoutMs: SLOW_MS })
    const refused = await refusal(res, own.token)
    return refused !== null ? refused : { ok: true, state: 'abandoned' }
  }

  /** `{ open? }` → the provider's page for the card and the invoices of the person's own space. */
  const portal = async (req, body, deps = {}) => {
    const own = ownSpace()
    if (own.error !== undefined) return no(own.error)
    const res = await call('/v1/workspaces/' + encodeURIComponent(own.workspaceId) + '/billing/portal', { method: 'POST', token: own.token, body: {}, timeoutMs: SLOW_MS })
    const refused = await refusal(res, own.token)
    if (refused !== null) return refused
    const url = httpUrl(res.body.url)
    return url === null ? no('bad_link') : handOver(req, isObject(body) ? body : {}, url, deps, {})
  }

  const changeCall = async (body, path, extra) => {
    const asked = changeAsked(isObject(body) ? body : {})
    if (asked === null || extra === null) return no('bad_request')
    const own = ownSpace()
    if (own.error !== undefined) return no(own.error)
    const res = await call('/v1/workspaces/' + encodeURIComponent(own.workspaceId) + '/billing/' + path, { method: 'POST', token: own.token, body: { ...asked, ...extra }, timeoutMs: SLOW_MS })
    const refused = await refusal(res, own.token)
    return refused !== null ? refused : { ok: true, body: res.body }
  }

  /** What a change would cost. Nothing changes. */
  const preview = async (body) => {
    const r = await changeCall(body, 'change/preview', {})
    if (r.ok !== true) return r
    const view = changeView(r.body)
    return view === null ? no('failed') : { ok: true, preview: view }
  }

  /** `{ component?, interval?, proration_date, max_charge, confirm: true }`: the previewed change, never above the amount the button showed. After a refusal that is not one of the known ones, it may or may not have been made. */
  const change = async (body) => {
    const b = isObject(body) ? body : {}
    if (b.confirm !== true) return no('bad_request')
    const proration = whole(b.proration_date, 1, 1e11)
    const max = amount(b.max_charge)
    const r = await changeCall(b, 'change', proration === null || max === null ? null : { proration_date: proration, max_charge: max })
    return r.ok === true ? { ok: true } : r
  }

  return { offers, start, status, reopen, cancel, portal, preview, change }
}
