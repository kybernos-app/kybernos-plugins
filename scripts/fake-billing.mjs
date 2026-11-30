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
import { offersDocument } from '../packages/kybernos-cloud/lib-offers-test.mjs'

const DAY = 86400000
const FREE = { state: 'none', managed_by: null, status: null, plan: null, level: null, interval: null, currency: null, price: null, current_period_end: null, next_payment: null, ends_at: null, payment_failed: null, actions: { stop: false, resume: false, change: false, manage_card: false } }
const pot = (state, limit, spent) => ({ state, returns_at: null, topup_helps: false, month: { limit_usd: limit, spent_usd: spent, remaining_usd: (Number(limit) - Number(spent)).toFixed(2), used_percent: Number(limit) > 0 ? Math.round(Number(spent) / Number(limit) * 100) : 100 }, windows: [] })

export const createFakeBilling = (workspaceId) => {
  const billing = { old: false, hang: false, refuse: {}, sessions: [], subscription: FREE, added: '0.00', card: null }
  let serial = 0
  const budgets = () => {
    const free = billing.subscription.state === 'none'
    return {
      billed: true,
      pots: { models: pot('ok', free ? '0.00' : '13.00', '0.00'), cloud: pot('ok', free ? '0.00' : '3.00', '0.00'), connectors: pot('ok', free ? '0.00' : '3.00', '0.00') },
      added_budget: { remaining_usd: billing.added, next_expiry: billing.added === '0.00' ? null : new Date(Date.now() + 365 * DAY).toISOString() },
      welcome: free ? { granted_usd: '0.50', remaining_usd: '0.32', expires_at: new Date(Date.now() + 20 * DAY).toISOString() } : null,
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
    const level = s.body.component === 'studio' ? { key: 'studio', name: 'Pro', month: '49.00', year: '39.00' } : { key: 'solo', name: 'Plus', month: '24.00', year: '19.00' }
    const amount = s.body.interval === 'year' ? (Number(level.year) * 12).toFixed(2) : level.month
    const next = new Date(Date.now() + (s.body.interval === 'year' ? 365 : 30) * DAY).toISOString()
    billing.card = { brand: 'visa', last4: '4242' }
    billing.subscription = { state: 'active', managed_by: 'web', status: 'active', plan: { key: 'solo', name: 'Individual' }, level: { key: level.key, name: level.name }, interval: s.body.interval, currency: s.body.currency,
      price: { amount, per: s.body.interval }, current_period_end: next, next_payment: { date: next, amount, currency: s.body.currency }, ends_at: null, payment_failed: null, actions: { stop: true, resume: false, change: true, manage_card: true } }
  }
  billing.expire = (id) => { find(id).state = 'abandoned' }

  billing.routes = (call, sent, reply, req) => {
    const own = '/v1/workspaces/' + workspaceId + '/'
    const offers = call.path === '/v1/offers'
    if (!offers && !(call.path.startsWith(own) && /^(billing\/|llm\/billing$)/.test(call.path.slice(own.length)))) return false
    if (billing.hang === true) { req.socket.destroy(); return true }
    if (billing.old === true) { reply(404, { error: 'not_found' }); return true }
    const base = 'http://' + req.headers.host
    if (offers) { reply(200, offersDocument()); return true }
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
    } else if (name === 'POST portal') reply(200, { url: base + '/portal' })
    else reply(404, { error: 'not_found' })
    return true
  }
  return billing
}
