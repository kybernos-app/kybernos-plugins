// Card payments on a reader, for the till, for an invoice, for anything the company is paid. ONE connection and ONE list of readers for the whole company, kept apart from the bases in `cards.json`
// (mode 0600, written whole): the key of the provider is in no answer. Nothing about the card itself is ever here, only its brand and its last four digits.
//
// The provider is Stripe Terminal, driven from this computer: the reader is on its own network and Stripe talks to it, so the page needs no library and sees no card. Another provider would be
// another file with the same `connect`, `readers`, `pair`, `unpair`, `start`, `look`, `again`, `stop`, `refund`.
//
//   read()                                     `needsCheck` flags unresolved operations without listing them; `loose` lists paid operations without a ticket
//   read({ id })                               trusted local caller only: a check flag for a known id, never proof of payment or permission to retry
//   act({ op, … })                             connect { key } · disconnect · refresh · pair { code, label, place? } · unpair { reader }
//                                              start { id, amount, currency, reader, label? } · look { id } · again { id } · stop { id } · drop { id }
//                                              back { key, ref, amount, currency } · try { reader }
//   paid(id, amount) / used(id, by)            what the till, or an invoice, asks before a payment is written, and says once it is
//
// A payment is `waiting`, `paid`, `declined`, `cancelled`, `failed` (it never reached the reader) or `lost` (no answer: nobody knows yet). The id comes from the page, and the payment is written down BEFORE
// anything is sent: a button pressed twice, a page closed or a network that drops never charges somebody twice, and `look` always finds out what happened.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const STRIPE = 'https://api.stripe.com'
const VERSION = '2024-06-20'
const TIMEOUT_MS = 20000
/** How long a settled payment is kept here. The ticket keeps its own copy for good. */
const KEPT_MS = 400 * 864e5
const KEY = /^(sk|rk)_(test|live)_[A-Za-z0-9_]{8,250}$/
const ID = /^[A-Za-z0-9-]{8,64}$/
const READER = /^tmr_[A-Za-z0-9_]{4,64}$/
const INTENT = /^pi_[A-Za-z0-9_]{4,128}$/

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const no = (error, message, extra) => ({ ok: false, error, message, ...(extra || {}) })
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '')
const decimalsOf = (currency) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits } catch (e) { return 2 } }
/** « 12.5 EUR » in cents, which is how a provider counts. */
const minorOf = (amount, currency) => Math.round(amount * 10 ** decimalsOf(currency))
/** `{ a: { b: 1 }, c: [2] }` the way Stripe reads a form: `a[b]=1&c[]=2`. */
export function formOf (values, under = '') {
  const out = []
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined || v === null || v === '') continue
    const name = under === '' ? k : under + '[' + k + ']'
    if (Array.isArray(v)) for (const x of v) out.push([name + '[]', String(x)])
    else if (plain(v)) out.push(...formOf(v, name))
    else out.push([name, String(v)])
  }
  return out
}
/** What a refusal of the provider means for the person in front of the reader. */
const REASONS = {
  terminal_reader_busy: 'busy', terminal_reader_offline: 'offline', terminal_reader_timeout: 'offline', terminal_reader_hardware_fault: 'offline', insufficient_funds: 'funds', card_declined: 'declined', generic_decline: 'declined', do_not_honor: 'declined',
  expired_card: 'expired', incorrect_pin: 'pin', offline_pin_required: 'pin', pin_try_exceeded: 'pin', customer_canceled: 'customer', customer_cancelled: 'customer', amount_too_small: 'small',
}
const reasonOf = (e) => REASONS[e?.decline_code] ?? REASONS[e?.code] ?? REASONS[e?.failure_code] ?? 'other'

/** `live: true` lets a real key in. It stays shut until Kybernos gives the certificate that the French law asks of the publisher of a till. */
export function makeCards ({ file, fetch = globalThis.fetch, now = Date.now, live = false, base = STRIPE }) {
  let kept = null
  const all = () => { if (kept === null) { try { const raw = JSON.parse(readFileSync(file, 'utf8')); kept = plain(raw) ? raw : {} } catch (e) { kept = {} } kept = { readers: [], payments: {}, backs: {}, ...kept } } return kept }
  const save = () => {
    const d = all()
    for (const [id, p] of Object.entries(d.payments)) if (p.at < now() - KEPT_MS && (p.used !== undefined || p.state !== 'paid')) delete d.payments[id]
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID().slice(0, 8) + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, ...d }), { mode: 0o600 })
    renameSync(tmp, file)
  }
  const note = (id, values) => { const d = all(); d.payments[id] = { ...d.payments[id], ...values }; save(); return d.payments[id] }

  /** One request: `{ ok: true, body }`, `{ ok: false, e }` when the provider refuses, `{ ok: false, lost: true }` when nobody knows whether it arrived. */
  const call = async (method, path, values, { key = all().key, once } = {}) => {
    const form = new URLSearchParams(formOf(values ?? {})).toString()
    let res
    let body
    try {
      res = await fetch(base + path + (method === 'GET' && form !== '' ? '?' + form : ''), {
        method, headers: { authorization: 'Bearer ' + key, 'stripe-version': VERSION, ...(method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(once === undefined ? {} : { 'idempotency-key': once }) },
        ...(method === 'POST' ? { body: form } : {}), redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      body = await res.json()
    } catch (e) { return { ok: false, lost: true } }
    if (res.ok) return { ok: true, body }
    // a 5xx may have done the work before it failed
    if (res.status >= 500 || !plain(body?.error)) return { ok: false, lost: true }
    return { ok: false, status: res.status, e: body.error }
  }
  const refused = (r) => (r.lost === true ? no('network', 'Stripe does not answer: check the connection') : r.status === 401 || r.status === 403 ? no('key', 'Stripe refuses this key, or it lacks a right') : no('stripe', text(r.e.message, 300) || 'Stripe refused', { reason: reasonOf(r.e) }))

  const readerOf = (r) => ({ id: r.id, label: text(r.label, 80) || r.id, type: text(r.device_type, 60), online: r.status === 'online', serial: text(r.serial_number, 60) })
  const refresh = async (key) => {
    const r = await call('GET', '/v1/terminal/readers', { limit: 100 }, { key })
    if (!r.ok) return r
    all().readers = r.body.data.map(readerOf)
    return r
  }
  const shown = ({ intent, used, ...p }) => p
  const pending = (p) => ['starting', 'waiting', 'lost'].includes(p?.state)
  const read = (scope) => {
    const d = all()
    if (scope !== undefined) {
      const id = plain(scope) && Object.hasOwn(scope, 'id') ? scope.id : null
      return { ok: true, needsCheck: typeof id === 'string' && ID.test(id) && Object.hasOwn(d.payments, id) && pending(d.payments[id]) }
    }
    const payments = Object.values(d.payments)
    return { ok: true, needsCheck: payments.some(pending), connected: d.key !== undefined, mode: d.mode ?? null, account: d.account ?? null, live, readers: d.key === undefined ? [] : d.readers, loose: payments.filter((p) => p.state === 'paid' && p.used === undefined).map(shown), backs: Object.fromEntries(Object.entries(d.backs).map(([k, b]) => [k, b.state])) }
  }

  /** What the provider says happened, written down. */
  const settle = async (p) => {
    if (['paid', 'cancelled', 'failed'].includes(p.state)) return p
    // the payment itself was never made, so nothing was ever sent to the reader
    if (p.intent === undefined) return note(p.id, { state: 'failed', reason: 'network' })
    const r = await call('GET', '/v1/payment_intents/' + p.intent, { expand: ['latest_charge'] })
    if (!r.ok) return r.lost === true ? { ...p, state: 'lost' } : note(p.id, { state: 'failed', reason: 'other' })
    const i = r.body
    const card = i.latest_charge?.payment_method_details?.card_present
    if (i.status === 'succeeded') return note(p.id, { state: 'paid', reason: null, brand: text(card?.brand, 30), last4: text(card?.last4, 4) })
    if (i.status === 'canceled') return note(p.id, { state: 'cancelled' })
    if (i.status === 'processing') return { ...p, state: 'waiting' }
    const t = await call('GET', '/v1/terminal/readers/' + p.reader)
    if (!t.ok) return { ...p, state: 'lost' }
    const a = t.body.action
    const own = a?.process_payment_intent?.payment_intent === p.intent || a?.process_payment_intent?.payment_intent?.id === p.intent
    if (own && a.status === 'in_progress') return note(p.id, { state: 'waiting' })
    return note(p.id, { state: 'declined', reason: own && a.failure_code ? reasonOf({ code: a.failure_code, decline_code: i.last_payment_error?.decline_code }) : i.last_payment_error ? reasonOf(i.last_payment_error) : 'customer' })
  }
  /** Puts the amount on the reader. */
  const present = async (p, times) => {
    const r = await call('POST', '/v1/terminal/readers/' + p.reader + '/process_payment_intent', { payment_intent: p.intent, process_config: { enable_customer_cancellation: true } }, { once: 'kb-go-' + p.id + '-' + times })
    if (r.ok) return note(p.id, { state: 'waiting', reason: null, times })
    if (r.lost === true) return note(p.id, { state: 'lost', times })
    return note(p.id, { state: 'declined', reason: reasonOf(r.e), times })
  }

  const ops = {
    async connect (a) {
      const key = text(a.key, 260)
      if (!KEY.test(key)) return no('key', 'this is not a secret key of Stripe: it starts with sk_test_ or rk_test_')
      const mode = key.split('_')[1]
      if (mode === 'live' && !live) return no('live_closed', 'only a test key is accepted for now: a real sale waits for the certificate of the publisher')
      const r = await refresh(key)
      if (!r.ok) return refused(r)
      // the name is a comfort: a restricted key may not read it
      const who = await call('GET', '/v1/account', {}, { key })
      Object.assign(all(), { key, mode, account: who.ok ? { name: text(who.body.settings?.dashboard?.display_name ?? who.body.business_profile?.name, 120), country: text(who.body.country, 2) } : { name: '', country: '' } })
      save()
      return read()
    },
    async disconnect () { const d = all(); if (Object.values(d.payments).some(pending)) return no('busy', 'a payment is still waiting for its answer'); delete d.key; delete d.mode; delete d.account; d.readers = []; save(); return read() },
    async refresh () { const r = await refresh(); if (!r.ok) return refused(r); save(); return read() },
    async pair (a) {
      const code = text(a.code, 80)
      if (code === '') return no('invalid', 'write the code shown on the reader')
      const l = await call('GET', '/v1/terminal/locations', { limit: 1 })
      if (!l.ok) return refused(l)
      let location = l.body.data[0]?.id
      if (location === undefined) {
        const p = plain(a.place) ? a.place : {}
        const address = { line1: text(p.line1, 200), postal_code: text(p.postal, 20), city: text(p.city, 100), country: text(p.country, 2).toUpperCase() }
        if (Object.values(address).some((x) => x === '')) return no('place', 'say where the reader is: street, postal code, city and country')
        const made = await call('POST', '/v1/terminal/locations', { display_name: text(p.name, 100) || address.city, address })
        if (!made.ok) return refused(made)
        location = made.body.id
      }
      const r = await call('POST', '/v1/terminal/readers', { registration_code: code, label: text(a.label, 80), location })
      if (!r.ok) return refused(r)
      return ops.refresh()
    },
    async unpair (a) { if (!READER.test(a.reader)) return no('invalid', 'no such reader'); const r = await call('DELETE', '/v1/terminal/readers/' + a.reader); return r.ok || r.status === 404 ? ops.refresh() : refused(r) },

    async start (a) {
      if (!ID.test(a.id ?? '')) return no('invalid', 'a payment needs an id')
      const was = all().payments[a.id]
      if (was !== undefined) return { ok: true, payment: shown(await settle(was)) }
      if (!all().readers.some((r) => r.id === a.reader)) return no('reader', 'choose a reader')
      const currency = text(a.currency, 3).toUpperCase()
      if (!/^[A-Z]{3}$/.test(currency) || typeof a.amount !== 'number' || !(minorOf(a.amount, currency) > 0)) return no('invalid', 'an amount is more than zero')
      const minor = minorOf(a.amount, currency)
      note(a.id, { id: a.id, reader: a.reader, amount: a.amount, minor, currency, label: text(a.label, 200), state: 'starting', at: now(), times: 0 })
      const r = await call('POST', '/v1/payment_intents', { amount: minor, currency: currency.toLowerCase(), payment_method_types: ['card_present'], capture_method: 'automatic', description: text(a.label, 200), metadata: { kybernos: a.id } }, { once: 'kb-pi-' + a.id })
      if (!r.ok) return { ok: true, payment: shown(note(a.id, { state: 'failed', reason: r.lost === true ? 'network' : reasonOf(r.e) })) }
      return { ok: true, payment: shown(await present(note(a.id, { intent: r.body.id }), 1)) }
    },
    async look (a) { const p = all().payments[a.id]; return p === undefined ? no('missing', 'no such payment') : { ok: true, payment: shown(await settle(p)) } },
    /** The same payment, on the reader again. It is looked at first: it may have gone through meanwhile. */
    async again (a) {
      const p = all().payments[a.id]
      if (p === undefined) return no('missing', 'no such payment')
      const x = await settle(p)
      return { ok: true, payment: shown(x.state === 'declined' ? await present(x, (x.times ?? 1) + 1) : x) }
    },
    /** Gives up. A payment that went through just before stays paid, and says so. */
    async stop (a) {
      const p = all().payments[a.id]
      if (p === undefined) return no('missing', 'no such payment')
      if (['paid', 'cancelled', 'failed'].includes(p.state)) return { ok: true, payment: shown(p) }
      if (p.intent === undefined) return { ok: true, payment: shown(await settle(p)) }
      await call('POST', '/v1/terminal/readers/' + p.reader + '/cancel_action')
      const r = await call('POST', '/v1/payment_intents/' + p.intent + '/cancel')
      return { ok: true, payment: shown(r.ok ? note(p.id, { state: 'cancelled' }) : await settle(p)) }
    },
    /** Gives money back on the card of a payment, once for each `key` (the refund ticket). */
    async back (a) {
      if (!ID.test(a.key ?? '') || !INTENT.test(a.ref ?? '')) return no('invalid', 'say which payment')
      const currency = text(a.currency, 3).toUpperCase()
      if (!/^[A-Z]{3}$/.test(currency) || typeof a.amount !== 'number' || !(a.amount > 0)) return no('invalid', 'an amount is more than zero')
      const d = all()
      const before = d.backs[a.key]
      if (before?.state === 'done') return read()
      // a refund asked for earlier may have gone through without its answer
      if (before !== undefined) {
        const l = await call('GET', '/v1/refunds', { payment_intent: a.ref, limit: 100 })
        if (!l.ok) return refused(l)
        if (l.body.data.some((x) => x.metadata?.kybernos === a.key && !['failed', 'canceled'].includes(x.status))) { before.state = 'done'; save(); return read() }
      }
      d.backs[a.key] = { ref: a.ref, amount: a.amount, state: 'todo', at: now() }
      save()
      const r = await call('POST', '/v1/refunds', { payment_intent: a.ref, amount: minorOf(a.amount, currency), metadata: { kybernos: a.key } }, { once: 'kb-re-' + a.key })
      if (!r.ok) return refused(r)
      d.backs[a.key].state = 'done'
      save()
      return read()
    },
    /** A payment that no ticket will hold is given back. */
    async drop (a) {
      const p = all().payments[a.id]
      if (p === undefined || p.state !== 'paid' || p.used !== undefined) return no('missing', 'no such payment')
      const r = await call('POST', '/v1/refunds', { payment_intent: p.intent }, { once: 'kb-drop-' + p.id })
      if (!r.ok && r.e?.code !== 'charge_already_refunded') return refused(r)
      note(p.id, { used: 'refunded' })
      return read()
    },
    /** A card put on a reader that does not exist, to try the till. Test keys only. */
    async try (a) {
      if (all().mode !== 'test' || !READER.test(a.reader)) return no('invalid', 'only a simulated reader of a test account')
      const r = await call('POST', '/v1/test_helpers/terminal/readers/' + a.reader + '/present_payment_method')
      return r.ok ? { ok: true } : refused(r)
    },
  }
  return {
    read,
    /** For the host itself (connect/service.mjs): the account is the company's, so a payment link uses it too. Never in an answer. */
    account: () => (all().key === undefined ? undefined : { key: all().key, mode: all().mode }),
    async act (b) {
      const op = plain(b) ? b.op : undefined
      if (!Object.hasOwn(ops, op)) return no('invalid', 'no such gesture')
      if (all().key === undefined && !['connect', 'disconnect'].includes(op)) return no('not_connected', 'connect Stripe first')
      return ops[op](b)
    },
    /** `{ ok, ref }` when this payment went through for this very amount and no ticket holds it. */
    paid (id, amount) {
      const p = typeof id === 'string' ? all().payments[id] : undefined
      if (p === undefined || p.state !== 'paid') return no('card_not_paid', 'the card payment did not go through')
      if (p.used !== undefined) return no('card_used', 'this card payment is already on a ticket')
      if (minorOf(amount, p.currency) !== p.minor) return no('card_not_paid', 'the card payment was for another amount')
      return { ok: true, ref: p.intent, brand: p.brand, last4: p.last4 }
    },
    used (id, by) { note(id, { used: by }) },
  }
}
