// The billing routes of the FAKE Kybernos server (scripts/fake-kybernos.mjs), for scripts/check-pay-live.mjs: the offers, the person's own subscription and
// budgets, a payment page and what became of it, the provider's page. The shapes are those of kybernos-server's `docs/contract/in-app-subscription.md`. No
// payment provider is behind it: a « payment page » is an address of this server, and the check decides what the payment became.
//
//   const billing = createFakeBilling(PERSONAL.id)
//   const fake = await startFakeKybernos({ routes: billing.routes })
//   billing.old = true          the server before these routes: no offers
//   billing.refuse = { 'POST checkout': [409, 'subscription_exists'] }     one refusal per route, until removed
//   billing.hang = true         hangs up on every billing route (a server that does not answer)
//   billing.pay(sessionId)      the payment of that page is done; billing.expire(sessionId): the page ran out
//   billing.sessions            every payment page opened, with the body that asked for it
//   billing.pots = { state, spent, back, helps, cloud?, connectors? }   a subscriber's budgets, the AI one first; `cloud` and `connectors`: { state?, spent } (null: nothing used); billing.gift = '0.08' what is left of a Free account's welcome (null: never given); billing.added = '5.00' the money added
//   billing.subscribe(level, interval)   a subscription that is already there; billing.unsubscribe()   back to Free; billing.changes   every change asked for, as the app sent it
//   billing.renewalRefused = true   a server before 2026-12-09: yearly to monthly is `at_renewal`, refused (otherwise scheduled for the period's end, like a move down)
import { offersDocument } from '../packages/kybernos-cloud/lib-offers-test.mjs'

const DAY = 86400000
const FREE = { state: 'none', managed_by: null, status: null, plan: null, level: null, interval: null, currency: null, price: null, current_period_end: null, next_payment: null, ends_at: null, payment_failed: null, actions: { stop: false, resume: false, change: false, manage_card: false } }
const pot = (state, limit, spent) => ({ state, returns_at: null, topup_helps: false, month: { limit_usd: limit, spent_usd: spent, remaining_usd: (Number(limit) - Number(spent)).toFixed(2), used_percent: Number(limit) > 0 ? Math.round(Number(spent) / Number(limit) * 100) : 100 }, windows: [] })

export const createFakeBilling = (workspaceId) => {
  const billing = { old: false, renewalRefused: false, hang: false, refuse: {}, sessions: [], changes: [], subscription: FREE, added: '0.00', card: null, pots: null, gift: '0.32' }
  let serial = 0
  const giftEnds = new Date(Date.now() + 20 * DAY).toISOString()
  const LEVELS = offersDocument().plans.find((p) => p.kind === 'individual').components
  const levelOf = (key) => LEVELS.find((c) => c.key === key)
  const perMonth = (key, interval) => levelOf(key).prices.EUR[interval]
  billing.subscribe = (key, interval = 'month') => {
    const name = levelOf(key).copy.en.name
    const amount = interval === 'year' ? (Number(perMonth(key, 'year')) * 12).toFixed(2) : perMonth(key, 'month')
    const next = new Date(Date.now() + (interval === 'year' ? 365 : 30) * DAY).toISOString()
    billing.card = { brand: 'visa', last4: '4242' }
    billing.subscription = { state: 'active', managed_by: 'web', status: 'active', plan: { key: 'solo', name: 'Individual' }, level: { key, name }, interval, currency: 'EUR',
      price: { amount, per: interval }, current_period_end: next, next_payment: { date: next, amount, currency: 'EUR' }, ends_at: null, payment_failed: null, actions: { stop: true, resume: false, change: true, manage_card: true } }
  }
  billing.unsubscribe = () => { Object.assign(billing, { subscription: FREE, pots: null, card: null }) }
  /** What a change of level or rhythm would cost (contract § 3), worked out from the subscription as it is. */
  const quote = (sent) => {
    const sub = billing.subscription
    const from = { component: sub.level.key, interval: sub.interval }
    const to = { component: sent.component || from.component, interval: sent.interval || from.interval }
    const side = (x) => ({ component: x.component, name: levelOf(x.component).copy.en.name, interval: x.interval, price: perMonth(x.component, x.interval) })
    const toMonthly = from.interval === 'year' && to.interval === 'month'
    const down = Number(perMonth(to.component, 'month')) < Number(perMonth(from.component, 'month'))
    const rule = toMonthly && billing.renewalRefused ? 'at_renewal' : (toMonthly || (down && to.interval === from.interval) ? 'at_period_end' : 'charged_now')
    const each = to.interval === 'year' ? (Number(perMonth(to.component, 'year')) * 12).toFixed(2) : perMonth(to.component, 'month')
    const now = rule !== 'charged_now' ? '0.00' : (to.interval === from.interval ? '12.50' : (Number(each) - Number(perMonth(from.component, 'month'))).toFixed(2))
    const later = rule === 'at_renewal' || rule === 'at_period_end'
    return { from: side(from), to: Object.assign(side(to), { budgets: levelOf(to.component).budgets }), currency: 'EUR', rule, can_apply: rule !== 'at_renewal', charge_now: now,
      next_payment: sub.ends_at !== null ? null : { date: later ? sub.current_period_end : new Date(Date.now() + 30 * DAY).toISOString(), amount: each }, ends_at: sub.ends_at,
      effective_at: rule === 'at_period_end' ? sub.current_period_end : null, proration_date: Math.floor(Date.now() / 1000) }
  }
  const budgets = () => {
    const free = billing.subscription.state === 'none'
    // A Free account: three pots of nothing; what it can spend is the welcome budget or an added one (contract § 5).
    const spendable = Number(billing.added) > 0 || (billing.gift !== null && Number(billing.gift) > 0)
    const none = Object.assign(pot(spendable ? 'added' : 'exhausted', '0.00', '0.00'), { topup_helps: !spendable })
    const ai = billing.pots === null ? pot('ok', '13.00', '0.00')
      : Object.assign(pot(billing.pots.state, '13.00', billing.pots.spent), { returns_at: billing.pots.back, topup_helps: billing.pots.helps })
    const other = (use) => pot(use === undefined ? 'ok' : (use.state || 'ok'), '3.00', use === undefined ? '0.00' : use.spent)
    const gift = free && billing.gift !== null
    // As on the server, `added_budget` is everything that pays beyond the plan: the money added and the welcome budget, whose date comes first.
    const added = (Number(billing.added) + (gift ? Number(billing.gift) : 0)).toFixed(2)
    return {
      billed: true,
      pots: free ? { models: none, cloud: none, connectors: none } : { models: ai, cloud: other(billing.pots === null ? undefined : billing.pots.cloud), connectors: other(billing.pots === null ? undefined : billing.pots.connectors) },
      added_budget: { remaining_usd: added, next_expiry: added === '0.00' ? null : (gift && Number(billing.gift) > 0 ? giftEnds : new Date(Date.now() + 365 * DAY).toISOString()) },
      welcome: gift ? { granted_usd: '0.50', remaining_usd: billing.gift, expires_at: giftEnds } : null,
    }
  }
  const find = (id) => billing.sessions.find((s) => s.id === id)
  billing.pay = (id) => {
    const s = find(id)
    s.state = 'confirmed'
    if (s.kind === 'topup') {
      billing.added = (Number(billing.added) + s.body.quantity).toFixed(2)
      s.topup = { added_usd: s.body.quantity.toFixed(2), paid: s.body.quantity.toFixed(2), currency: s.body.currency, expires_at: new Date(Date.now() + 365 * DAY).toISOString() }
      return
    }
    billing.subscribe(s.body.component === 'studio' ? 'studio' : 'solo', s.body.interval)
    billing.subscription.currency = s.body.currency
    billing.subscription.next_payment.currency = s.body.currency
  }
  billing.expire = (id) => { find(id).state = 'abandoned' }

  billing.routes = (call, sent, reply, req) => {
    // The link to a page of the website (« Open the website »): a page of this stand-in server itself.
    if (call.path === '/v1/console/link' && call.method === 'POST') { reply(200, { url: 'http://' + req.headers.host + '/account#' + (sent.section || 'plan'), expires_in: 60 }); return true }
    const own = '/v1/workspaces/' + workspaceId + '/'
    const offers = call.path === '/v1/offers'
    // The plan the account menu names follows the subscription; with none, the other stand-in answers as it did.
    const planned = billing.subscription.state !== 'none' && call.path === own + 'plan'
    if (!offers && !planned && !(call.path.startsWith(own) && /^(billing\/|llm\/billing$)/.test(call.path.slice(own.length)))) return false
    if (billing.hang === true) { req.socket.destroy(); return true }
    if (billing.old === true) { reply(404, { error: 'not_found' }); return true }
    const base = 'http://' + req.headers.host
    if (offers) { reply(200, offersDocument()); return true }
    if (planned) { const s = billing.subscription; reply(200, { source: 'subscription', status: 'active', plan: { key: s.plan.key, name: s.level.name, kind: 'individual' }, level: s.level.name, seats: 1, credit_balance_credits: 0 }); return true }
    const rest = call.path.slice(own.length)
    const session = /^billing\/checkout\/([A-Za-z0-9_-]+)$/.exec(rest)
    const name = call.method + ' ' + (session !== null ? 'session' : rest.replace(/^billing\//, ''))
    const refused = billing.refuse[name]
    if (refused !== undefined) { reply(refused[0], { error: refused[1], message: 'Refused by the stand-in server.' }); return true }
    if (name === 'GET subscription') reply(200, billing.subscription)
    else if (name === 'GET budgets') reply(200, budgets())
    else if (name === 'GET llm/billing') reply(200, { payment_method: billing.card, invoices: billing.card === null ? [] : [{ status: 'paid', currency: 'EUR', amount: '24.00', created: new Date(Date.now() - DAY).toISOString() }] })
    else if (name === 'POST checkout') {
      serial += 1
      const id = 'cs_fake_' + serial
      const s = { id, body: sent, kind: sent.plan === 'topup' ? 'topup' : 'subscription', state: 'waiting', expires_at: new Date(Date.now() + 35 * 60000).toISOString(), url: base + '/pay/' + id, topup: null }
      billing.sessions.push(s)
      reply(200, { url: s.url, session_id: id, expires_at: s.expires_at })
    } else if (session !== null) {
      const s = find(session[1])
      if (s === undefined) reply(404, { error: 'not_found' })
      else if (call.method === 'GET') reply(200, { state: s.state, kind: s.kind, expires_at: s.expires_at, url: s.state === 'waiting' ? s.url : null, topup: s.topup })
      else if (s.state === 'confirmed') reply(409, { error: 'already_paid' })
      else { s.state = 'abandoned'; reply(200, { state: 'abandoned' }) }
    } else if (name === 'POST change/preview') reply(200, quote(sent))
    else if (name === 'POST change') {
      billing.changes.push(sent)
      const q = quote(sent)
      if (Number(sent.max_charge) < Number(q.charge_now)) reply(409, { error: 'price_changed', charge_now: q.charge_now, currency: q.currency, proration_date: q.proration_date })
      else if (q.rule === 'at_renewal') reply(409, { error: 'interval_change_at_renewal' })
      else if (q.rule === 'at_period_end' && billing.subscription.ends_at !== null) reply(409, { error: 'subscription_stopping' })
      // Held for the period's end: nothing in force changes now.
      else if (q.rule === 'at_period_end') reply(200, { component: q.from.component, quantity: 1, interval: q.from.interval, status: 'active', effective_at: q.effective_at })
      else { billing.subscribe(q.to.component, q.to.interval); billing.pots = null; reply(200, { component: q.to.component, quantity: 1, interval: q.to.interval, status: 'active' }) } // the new level starts with its budget
    } else if (name === 'POST subscription/stop') {
      Object.assign(billing.subscription, { state: 'stopping', ends_at: billing.subscription.current_period_end, next_payment: null, actions: { stop: false, resume: true, change: true, manage_card: true } })
      reply(200, Object.assign({}, billing.subscription, { changed: true, ended_now: false }))
    } else if (name === 'POST portal') reply(200, { url: base + '/portal' })
    else reply(404, { error: 'not_found' })
    return true
  }
  return billing
}
