#!/usr/bin/env node
// Pays a subscription Checkout session of the DEV server in Stripe TEST mode, with no card typed by anyone: the payment logic of the recette (F2).
//
// The Checkout page itself is Stripe's (checkout.stripe.com): it is not driven here. What runs instead, on the dev server's own machine (its Stripe key never leaves it):
// the session is read, Stripe's test payment method (`pm_card_visa`, or `pm_card_chargeDeclined` for a refused card) is attached to the session's customer, the subscription is
// created with the price, quantity and metadata the server put on the session, and the session is expired. The server then hears `customer.subscription.created` and
// `invoice.paid` from Stripe exactly as after a real Checkout, which is what the cases P1-P10 check.
//
// Refuses (exit 2) any app but the dev server and any key that is not a test key.
//
//   node scripts/recette/stripe-test-pay.mjs <checkout session id> [--card visa|declined]
//   node scripts/recette/stripe-test-pay.mjs <checkout session id> --card fails_later   renewal refused a minute later: past_due (P6)
//   node scripts/recette/stripe-test-pay.mjs renew <subscription id>    the renewal attempted now rather than in an hour (after fails_later: past_due)
//   node scripts/recette/stripe-test-pay.mjs recover <subscription id>  a good card again and the open invoice paid: active (P7)
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const DEV_APP = 'kybernos-dev-server'
// `fails_later`: accepted now, refused at the first renewal, which comes a minute later (a one-minute trial): the subscription goes past_due (P6), then `recover` (P7).
export const CARDS = { visa: 'pm_card_visa', declined: 'pm_card_chargeDeclined', fails_later: 'pm_card_chargeCustomerFail' }

// Run with `node -e` on the machine: SID and CARD come from the environment of that one command.
export const REMOTE = `
const k = process.env.STRIPE_SECRET_KEY || ''
const out = (o, code = 0) => { console.log(JSON.stringify(o)); process.exit(code) }
if (!k.startsWith('sk_test_')) out({ error: 'not_test_mode' }, 2)
const api = async (method, path, body) => {
  const r = await fetch('https://api.stripe.com/v1/' + path, { method, headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/x-www-form-urlencoded' }, body: body ? new URLSearchParams(body) : undefined })
  return r.json()
}
;(async () => {
  if (process.env.OP === 'renew') {
    // The renewal Stripe would attempt about an hour after it is drawn up, attempted now on the card on file.
    const sub = await api('GET', 'subscriptions/' + process.env.SID)
    if (sub.error) out({ error: 'subscription', detail: sub.error.message }, 1)
    const tried = []
    for (const st of ['draft', 'open']) {
      const list = await api('GET', 'invoices?subscription=' + sub.id + '&status=' + st)
      for (const inv of list.data || []) { const r = await api('POST', 'invoices/' + inv.id + '/pay'); tried.push({ id: inv.id, reason: inv.billing_reason, result: r.status || (r.error && (r.error.decline_code || r.error.code)) }) }
    }
    const again = await api('GET', 'subscriptions/' + sub.id)
    out({ op: 'renew', status: again.status, tried })
  }
  if (process.env.OP === 'recover') {
    const sub = await api('GET', 'subscriptions/' + process.env.SID)
    if (sub.error) out({ error: 'subscription', detail: sub.error.message }, 1)
    const pm = await api('POST', 'payment_methods/' + 'pm_card_visa' + '/attach', { customer: sub.customer })
    if (pm.error) out({ error: 'attach', detail: pm.error.message }, 1)
    await api('POST', 'subscriptions/' + sub.id, { default_payment_method: pm.id })
    const open = await api('GET', 'invoices?subscription=' + sub.id + '&status=open')
    const paid = []
    for (const inv of open.data || []) { const r = await api('POST', 'invoices/' + inv.id + '/pay', { payment_method: pm.id }); paid.push({ id: inv.id, status: r.status || (r.error && r.error.message) }) }
    const again = await api('GET', 'subscriptions/' + sub.id)
    out({ op: 'recover', status: again.status, paid })
  }
  const s = await api('GET', 'checkout/sessions/' + process.env.SID + '?expand[]=line_items')
  if (s.error) out({ error: 'session', detail: s.error.message }, 1)
  if (s.mode !== 'subscription') out({ error: 'not_a_subscription', mode: s.mode }, 2)
  if (s.status !== 'open') out({ error: 'session_not_open', status: s.status }, 1)
  const item = s.line_items.data[0]
  const pm = await api('POST', 'payment_methods/' + process.env.CARD + '/attach', { customer: s.customer })
  // A refused card is refused as soon as it is saved: nothing is charged, as on the payment page.
  if (pm.error) { await api('POST', 'checkout/sessions/' + s.id + '/expire'); out({ paid: false, error: pm.error.code || 'attach', decline: pm.error.decline_code || null, message: pm.error.message }) }
  const body = { customer: s.customer, 'items[0][price]': item.price.id, 'items[0][quantity]': String(item.quantity), default_payment_method: pm.id, payment_behavior: 'error_if_incomplete' }
  for (const [key, value] of Object.entries(s.metadata || {})) body['metadata[' + key + ']'] = value
  if (process.env.CARD === 'pm_card_chargeCustomerFail') body.trial_end = String(Math.floor(Date.now() / 1000) + 60)
  const sub = await api('POST', 'subscriptions', body)
  await api('POST', 'checkout/sessions/' + s.id + '/expire')
  if (sub.error) out({ paid: false, error: sub.error.code || 'refused', decline: sub.error.decline_code || null, message: sub.error.message })
  out({ paid: true, subscription: sub.id, status: sub.status, price: item.price.id, quantity: item.quantity, workspace: (s.metadata || {}).workspace_id })
})().catch((e) => out({ error: 'crashed', detail: String(e) }, 1))
`

export function pay ({ session, card = 'visa', op = 'pay', app = DEV_APP, exec = execFileSync }) {
  if (app !== DEV_APP) return { error: 'not_the_dev_app', code: 2 }
  if (op === 'pay' ? !/^cs_test_[A-Za-z0-9]+$/.test(String(session)) : !/^sub_[A-Za-z0-9]+$/.test(String(session))) return { error: 'not_a_test_id', code: 2 }
  if (!(card in CARDS)) return { error: 'unknown_card', code: 2 }
  const b64 = Buffer.from(REMOTE).toString('base64')
  const cmd = `sh -c 'OP=${op} SID=${session} CARD=${CARDS[card]} node -e "$(echo ${b64} | base64 -d)"'`
  let raw
  try { raw = exec('fly', ['ssh', 'console', '-a', app, '-C', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { raw = String(e.stdout || '') }
  const line = raw.trim().split('\n').filter((l) => l.startsWith('{')).pop()
  return line ? JSON.parse(line) : { error: 'no_answer' }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--card')
  const card = at === -1 ? 'visa' : args[at + 1]
  const free = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--card')
  const op = free[0] === 'recover' || free[0] === 'renew' ? free.shift() : 'pay'
  const res = pay({ session: free[0], card, op })
  console.log(JSON.stringify(res))
  process.exit(res.code === 2 ? 2 : res.error ? 1 : 0)
}
