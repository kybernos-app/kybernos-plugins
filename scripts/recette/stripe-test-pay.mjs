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
//   node scripts/recette/stripe-test-pay.mjs promo --promo RECETTE100-X [--percent 100] [--duration once|forever]   a TEST coupon and its code (PM cases)
//   node scripts/recette/stripe-test-pay.mjs <checkout session id> --card none --promo RECETTE100-X   paid by the code alone, no card (PM-01)
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const DEV_APP = 'kybernos-dev-server'
// `fails_later`: accepted now, refused at the first renewal, which comes a minute later (a one-minute trial): the subscription goes past_due (P6), then `recover` (P7).
export const CARDS = { visa: 'pm_card_visa', declined: 'pm_card_chargeDeclined', fails_later: 'pm_card_chargeCustomerFail', none: 'none' }
// A promotion code of the recette (PM cases): letters, digits and dashes only.
export const PROMO = /^[A-Z0-9-]{4,40}$/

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
  if (process.env.OP === 'promo') {
    // A TEST coupon (percent off, duration once|forever) and its promotion code: the code the PM cases type.
    const c = await api('POST', 'coupons', { percent_off: process.env.PCT, duration: process.env.DUR, name: 'Recette ' + process.env.PROMO })
    if (c.error) out({ error: 'coupon', detail: c.error.message }, 1)
    const pc = await api('POST', 'promotion_codes', { 'promotion[type]': 'coupon', 'promotion[coupon]': c.id, code: process.env.PROMO })
    if (pc.error) { const old = await api('POST', 'promotion_codes', { coupon: c.id, code: process.env.PROMO }); if (old.error) out({ error: 'promotion_code', detail: pc.error.message + ' / ' + old.error.message }, 1); out({ op: 'promo', code: old.code, id: old.id, coupon: c.id }) }
    out({ op: 'promo', code: pc.code, id: pc.id, coupon: c.id })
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
  // No card (\`none\`): only with a code that makes the total 0, as the page then asks for none.
  const pm = process.env.CARD === 'none' ? { id: null } : await api('POST', 'payment_methods/' + process.env.CARD + '/attach', { customer: s.customer })
  // A refused card is refused as soon as it is saved: nothing is charged, as on the payment page.
  if (pm.error) { await api('POST', 'checkout/sessions/' + s.id + '/expire'); out({ paid: false, error: pm.error.code || 'attach', decline: pm.error.decline_code || null, message: pm.error.message }) }
  const body = { customer: s.customer, 'items[0][price]': item.price.id, 'items[0][quantity]': String(item.quantity), payment_behavior: 'error_if_incomplete' }
  if (pm.id !== null) body.default_payment_method = pm.id
  if (process.env.PROMO) {
    const found = await api('GET', 'promotion_codes?active=true&limit=1&code=' + encodeURIComponent(process.env.PROMO))
    const hit = (found.data || [])[0]
    if (!hit) out({ paid: false, error: 'promotion_code_unknown' }, 1)
    body['discounts[0][promotion_code]'] = hit.id
  }
  for (const [key, value] of Object.entries(s.metadata || {})) body['metadata[' + key + ']'] = value
  if (process.env.CARD === 'pm_card_chargeCustomerFail') body.trial_end = String(Math.floor(Date.now() / 1000) + 60)
  const sub = await api('POST', 'subscriptions', body)
  await api('POST', 'checkout/sessions/' + s.id + '/expire')
  if (sub.error) out({ paid: false, error: sub.error.code || 'refused', decline: sub.error.decline_code || null, message: sub.error.message })
  const inv = sub.latest_invoice ? await api('GET', 'invoices/' + sub.latest_invoice) : null
  out({ paid: true, subscription: sub.id, status: sub.status, price: item.price.id, quantity: item.quantity, workspace: (s.metadata || {}).workspace_id, card: pm.id !== null, invoice: inv ? { id: inv.id, total: inv.total, status: inv.status } : null, session_pmc: s.payment_method_collection, session_promo_box: s.allow_promotion_codes })
})().catch((e) => out({ error: 'crashed', detail: String(e) }, 1))
`

export function pay ({ session, card = 'visa', op = 'pay', promo = '', percent = 100, duration = 'once', app = DEV_APP, exec = execFileSync }) {
  if (app !== DEV_APP) return { error: 'not_the_dev_app', code: 2 }
  if (promo !== '' && !PROMO.test(promo)) return { error: 'not_a_promo_code', code: 2 }
  if (op === 'promo') {
    if (promo === '' || !(Number.isInteger(percent) && percent >= 1 && percent <= 100) || !['once', 'forever'].includes(duration)) return { error: 'bad_promo', code: 2 }
  } else if (op === 'pay' ? !/^cs_test_[A-Za-z0-9]+$/.test(String(session)) : !/^sub_[A-Za-z0-9]+$/.test(String(session))) return { error: 'not_a_test_id', code: 2 }
  if (!(card in CARDS)) return { error: 'unknown_card', code: 2 }
  if (card === 'none' && promo === '') return { error: 'no_card_needs_a_code', code: 2 }
  const b64 = Buffer.from(REMOTE).toString('base64')
  const cmd = `sh -c 'OP=${op} SID=${op === 'promo' ? 'none' : session} CARD=${CARDS[card]} PROMO=${promo} PCT=${percent} DUR=${duration} node -e "$(echo ${b64} | base64 -d)"'`
  let raw
  try { raw = exec('fly', ['ssh', 'console', '-a', app, '-C', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { raw = String(e.stdout || '') }
  const line = raw.trim().split('\n').filter((l) => l.startsWith('{')).pop()
  return line ? JSON.parse(line) : { error: 'no_answer' }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2)
  const opt = (name, fallback) => { const i = args.indexOf(name); return i === -1 ? fallback : args[i + 1] }
  const card = opt('--card', 'visa')
  const free = args.filter((a, i) => !a.startsWith('--') && !['--card', '--promo', '--percent', '--duration'].includes(args[i - 1]))
  const op = ['recover', 'renew', 'promo'].includes(free[0]) ? free.shift() : 'pay'
  const res = pay({ session: free[0], card, op, promo: opt('--promo', ''), percent: Number(opt('--percent', '100')), duration: opt('--duration', 'once') })
  console.log(JSON.stringify(res))
  process.exit(res.code === 2 ? 2 : res.error ? 1 : 0)
}
