// kybernos-db/connect — the services Invoicing works with: Billit, which carries the electronic invoices, and Stripe, which takes the payments by card.
//
//   run({ db, op, … }, sign)     one demand of the page: { ok, … } or { ok: false, error, message }
//     state                      what is connected, and in which mode. Never a key
//     connect { what, … }        billit: { key, party, mode: test | live }; stripe: { key }, whose own name says its mode. Tried once before it is kept
//     forget { what }
//     send { id }                an invoice goes to the platform. In test mode nothing is written on the invoice: it did not leave
//     check { id }               what became of it, and whether its link was paid
//     receive                    the invoices suppliers sent through the platform come in « Invoices to pay », to check
//     cashed { id }              the payments of an invoice are declared to the platform
//     link { id } / unlink { id }  the payment link of what is left on an invoice, made or closed
//   tick()                       the same looks (`check`, `receive`) for the invoices that wait, in live mode only
//
// The keys live in `<DSH home>/kybernos/kybernos-db/services.json` (mode 0600, written whole or not at all) and are in no answer, no log and no table. A call goes to two fixed hosts, never follows a
// redirection, and every one that makes something carries a key that stops it from being made twice.
// Kaby has no tool for any of this: an invoice that is filed cannot be taken back, so a person presses the button.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { cents } from '../core/money.mjs'
import { plusDays } from '../core/supply.mjs'
import { moneyAct, moneyMark } from '../modules/finance-acts.mjs'
import { kept, readMoney } from '../modules/finance.mjs'
import { pathsOf } from '../modules/host.mjs'
import { hereToday } from '../modules/supply.mjs'
import { HOSTS, billFrom, orderFor, stateOf } from './billit.mjs'

export const SERVICES_FILE = 'services.json'
export const STRIPE = 'https://api.stripe.com'
const PAGE = 50
const PAGES_MAX = 10
const BACK_DAYS = 60
const FILE_MAX = 25 * 1024 * 1024
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v) => v === undefined || v === null || v === ''
const fail = (error, message, more) => ({ ok: false, error, message, ...more })

/** The service said no, or did not answer. `status` is 0 when nobody answered. */
class Away extends Error { constructor (what, status, said = '') { super(what + ' ' + status); this.what = what; this.status = status; this.said = said } }
const told = (e) => {
  if (!(e instanceof Away)) throw e
  if (e.status === 0) return fail('no_answer', 'the service does not answer', { what: e.what })
  if (e.status === 401 || e.status === 403) return fail('bad_key', 'the service refuses this key', { what: e.what })
  return fail('service_refused', 'the service refused', { what: e.what, status: e.status, said: e.said })
}
const saidBy = (body) => {
  if (!plain(body)) return ''
  const l = Array.isArray(body.errors) ? body.errors : [body.error ?? body]
  return l.map((x) => (plain(x) ? x.Description ?? x.description ?? x.message ?? x.Message ?? x.Code ?? x.code : x)).filter((x) => typeof x === 'string').join(', ').replace(/\s+/g, ' ').slice(0, 240)
}

/** `cards`: the account the card readers use (pay/cards.mjs). The company has one: it serves the payment links too, unless a key was given here. */
export function makeServices ({ service, cards, fetch = globalThis.fetch, hosts = HOSTS, stripe = STRIPE, ms = 20000 }) {
  const file = () => join(pathsOf(service.dir).root, SERVICES_FILE)
  const read = () => { try { const d = JSON.parse(readFileSync(file(), 'utf8')); return plain(d?.dbs) ? d.dbs : {} } catch (e) { return {} } }
  const change = (db, fn) => {
    const dbs = read()
    fn((dbs[db] ??= {}))
    const f = file()
    mkdirSync(dirname(f), { recursive: true, mode: 0o700 })
    const tmp = f + '.' + process.pid + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, dbs }, null, 2) + '\n', { mode: 0o600 })
    renameSync(tmp, f)
  }
  const connsOf = (db) => { const own = read()[db] ?? {}; const shared = own.stripe === undefined ? cards?.account() : undefined; return shared === undefined ? own : { ...own, stripe: { ...shared, shared: true } } }
  /** What the page may know: never a key. */
  const shown = (db) => {
    const { billit, stripe: card } = connsOf(db)
    return { billit: billit === undefined ? null : { mode: billit.mode, party: billit.party, seen: billit.seen ?? null, trouble: billit.trouble ?? null }, stripe: card === undefined ? null : { mode: card.mode, seen: card.seen ?? null, trouble: card.trouble ?? null, ...(card.shared === true ? { shared: true } : {}) } }
  }

  async function call (what, url, init) {
    let res
    let body = null
    try {
      res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(ms), ...init })
      const text = await res.text()
      try { body = text === '' ? null : JSON.parse(text) } catch (e) { body = text }
    } catch (e) { throw new Away(what, 0) }
    if (!res.ok) throw new Away(what, res.status, saidBy(body))
    return body
  }
  const billit = (on, method, path, body, once) => call('billit', hosts[on.mode] + path, {
    method,
    // the documentation names the header both ways (idempotent-tokens, header-values): both are sent
    headers: { ApiKey: on.key, PartyID: on.party, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(once === undefined ? {} : { 'Idempotency-Key': once, 'Idempotent-Key': once }), ...(path.endsWith('/send') ? { StrictTransportType: 'true' } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const card = (on, method, path, form, once) => call('stripe', stripe + path, {
    method,
    headers: { authorization: 'Bearer ' + on.key, ...(form === undefined ? {} : { 'content-type': 'application/x-www-form-urlencoded' }), ...(once === undefined ? {} : { 'Idempotency-Key': once }) },
    ...(form === undefined ? {} : { body: new URLSearchParams(form).toString() }),
  })

  /** One thing at a time on the same document: two clicks, or a click and the timer, never do it twice. */
  const busy = new Map()
  const alone = (key, fn) => {
    if (busy.has(key)) return Promise.resolve(fail('busy', 'this is already being done'))
    const p = Promise.resolve().then(fn).finally(() => busy.delete(key))
    busy.set(key, p)
    return p
  }
  const mark = (db, about) => { const r = moneyMark(db, about, 'person', {}); if (!r.ok) throw new Error(about.op + ': ' + r.message); return r }
  const about = (t, id) => {
    const M = readMoney(t.db)
    const i = M.get('invoice', id)
    return i === undefined ? { err: fail('missing', 'no such record') } : !M.isOut(i) ? { err: fail('draft', 'validate it first') } : { M, i }
  }

  // ── the platform ─────────────────────────────────────────────────────────────────────────────────────────────
  const literal = (s) => "'" + String(s).replaceAll("'", "''") + "'"
  const query = (filter, more = '') => '/v1/orders?$filter=' + encodeURIComponent(filter) + more
  /** The order of an invoice on the platform: the one already there, or a new one. */
  async function placed (on, i, order) {
    try {
      const r = await billit(on, 'POST', '/v1/orders', order, 'kb-' + on.mode + '-' + i.id)
      const ref = plain(r) ? r.OrderID ?? r.orderID ?? r.id : r
      if (!/^\d+$/.test(String(ref))) throw new Away('billit', 502, 'no number was given to the invoice')
      return String(ref)
    } catch (e) {
      if (!(e instanceof Away) || e.status !== 409) throw e
      const l = (await billit(on, 'GET', query('OrderNumber eq ' + literal(i.title) + " and OrderDirection eq 'Income'")))?.Items ?? []
      const there = l.find((x) => x?.OrderNumber === i.title && x.OrderType === order.OrderType)
      if (there === undefined) throw e
      return String(there.OrderID)
    }
  }
  async function send (t, on, id) {
    const { err, M, i } = about(t, id)
    if (err) return err
    if (['filed', 'received', 'cashed', 'rejected'].includes(i.network)) return fail('twice', 'it already went to the platform')
    const made = orderFor({ M, invoice: i })
    if (!made.ok) return fail(made.code, made.message)
    const test = on.mode === 'test'
    let ref = test ? on.tried?.[i.id] : i.network_ref
    // an earlier try may have gone further than its answer
    const known = blank(ref) ? { network: 'none' } : stateOf(await billit(on, 'GET', '/v1/orders/' + ref))
    if (blank(ref)) {
      ref = await placed(on, i, made.order)
      if (test) change(t.id, (x) => { if (x.billit) x.billit.tried = { ...x.billit.tried, [i.id]: ref } })
      else mark(t.db, { op: 'invoice_network', id: i.id, network_ref: ref })
    }
    if (known.network === 'none') await billit(on, 'POST', '/v1/orders/commands/send', { Transporttype: 'Peppol', OrderIDs: [Number(ref)] })
    if (test) return { ok: true, test: true, ref }
    const now = known.network === 'none' ? { network: 'filed', why: null } : known
    mark(t.db, { op: 'invoice_network', id: i.id, network: now.network, network_why: now.why })
    return { ok: true, ref, network: now.network }
  }
  async function look (t, on, i) {
    const now = stateOf(await billit(on, 'GET', '/v1/orders/' + i.network_ref))
    if (now.network !== 'none' && i.network !== 'cashed' && (now.network !== i.network || (now.why ?? null) !== (i.network_why ?? null))) mark(t.db, { op: 'invoice_network', id: i.id, network: now.network, network_why: now.why })
    return now
  }
  /** Each payment is declared the day it was received: that is the day its VAT is due. */
  async function cashed (t, on, id) {
    const { err, M, i } = about(t, id)
    if (err) return err
    if (on.mode === 'test') return fail('test_mode', 'the platform is in test mode')
    if (!['filed', 'received'].includes(i.network)) return fail('not_filed', 'this invoice did not go through the platform')
    const parts = M.parts('invoice', i.id)
    if (parts.length === 0) return fail('empty', 'no payment is noted on this invoice')
    if (i.left >= 0.005) return fail('not_paid', 'this invoice is not fully paid yet')
    for (const p of parts) {
      try { await billit(on, 'POST', '/v1/orders/' + i.network_ref + '/payments', { Amount: p.amount, Date: M.get('payment', p.payment).date }, 'kb-pay-' + p.id) } catch (e) { if (!(e instanceof Away) || e.status !== 409) throw e }
    }
    mark(t.db, { op: 'invoice_network', id: i.id, network: 'cashed' })
    return { ok: true, declared: cents(parts.reduce((n, p) => n + p.amount, 0)) }
  }
  async function receive (t, on) {
    if (on.mode === 'test') return fail('test_mode', 'the platform is in test mode')
    const had = new Set(t.db.list('supplier_invoice', { deleted: 'all' }).map((r) => r.values.network_ref).filter((x) => !blank(x)))
    const seen = new Set()
    const out = { ok: true, added: [], known: 0, failed: [] }
    const filter = "OrderType eq 'Invoice' and OrderDirection eq 'Cost' and LastModified ge DateTime" + literal(plusDays(hereToday(), -BACK_DAYS))
    for (let n = 0; n < PAGES_MAX; n++) {
      const items = ((await billit(on, 'GET', query(filter, '&$top=' + PAGE + '&$skip=' + n * PAGE)))?.Items ?? []).filter((x) => /^\d+$/.test(String(x?.OrderID)) && !seen.has(String(x.OrderID)))
      if (items.length === 0) break
      for (const { OrderID } of items) {
        const ref = String(OrderID)
        seen.add(ref)
        if (had.has(ref)) { out.known++; continue }
        const bill = billFrom(await billit(on, 'GET', '/v1/orders/' + ref))
        if (bill === null) { out.failed.push({ ref, error: 'unread' }); continue }
        const files = []
        if (!blank(bill.file)) {
          // the amounts are worth more than their picture: without it the invoice comes in all the same
          const f = await billit(on, 'GET', '/v1/files/' + encodeURIComponent(bill.file)).catch((e) => { if (e instanceof Away) return null; throw e })
          const bytes = typeof f?.FileContent === 'string' && f.FileContent.length < FILE_MAX * 1.4 ? Buffer.from(f.FileContent, 'base64') : null
          if (bytes !== null && bytes.subarray(0, 4).toString('latin1') === '%PDF') { const put = t.db.attach(bytes, { name: bill.values.title.replace(/[^\p{L}\p{N}_-]+/gu, '-') + '.pdf', type: 'application/pdf' }); if (put.ok) files.push(put.file) }
        }
        const r = moneyMark(t.db, { op: 'bill_received', ...bill, files }, 'person', {})
        if (!r.ok) out.failed.push({ ref, title: bill.values.title, error: r.code })
        else if (r.known) out.known++
        else out.added.push(r.id)
      }
    }
    return out
  }

  // ── the card ─────────────────────────────────────────────────────────────────────────────────────────────────
  const close = (on, ref) => card(on, 'POST', '/v1/payment_links/' + encodeURIComponent(ref), { active: 'false' })
  async function link (t, on, id) {
    const { err, M, i } = about(t, id)
    if (err) return err
    if (M.kindOf(i) === 'credit') return fail('wrong_kind', 'a credit note is not paid')
    if (!(i.left >= 0.5)) return fail('paid', 'nothing is left to pay, or less than what a card can pay')
    const test = on.mode === 'test'
    if (!test && !blank(i.pay_ref)) { await paidBy(t, on, i); const now = about(t, id).i; if (now.left !== i.left) return { ok: true, paid: true }; await close(on, i.pay_ref) }
    const amount = String(Math.round(i.left * 100))
    const once = 'kb-' + i.id + '-' + amount + '-' + String(i.pay_ref ?? 'first').slice(-12)
    const name = (i.title + (blank(M.company().title) ? '' : ', ' + M.company().title)).slice(0, 200)
    const price = await card(on, 'POST', '/v1/prices', { currency: 'eur', unit_amount: amount, 'product_data[name]': name }, once + '-p')
    const made = await card(on, 'POST', '/v1/payment_links', { 'line_items[0][price]': price.id, 'line_items[0][quantity]': '1', 'restrictions[completed_sessions][limit]': '1', 'metadata[invoice]': i.title }, once + '-l')
    if (typeof made?.url !== 'string' || !made.url.startsWith('https://')) throw new Away('stripe', 502)
    if (test) return { ok: true, test: true, link: made.url }
    mark(t.db, { op: 'invoice_link', id: i.id, link: made.url, ref: made.id })
    return { ok: true, link: made.url }
  }
  /** What the link of an invoice received is noted as a payment, once. */
  async function paidBy (t, on, i) {
    const l = (await card(on, 'GET', '/v1/checkout/sessions?limit=10&payment_link=' + encodeURIComponent(i.pay_ref)))?.data ?? []
    const out = []
    for (const s of l) {
      if (s?.payment_status !== 'paid' || s.currency !== 'eur' || !(s.amount_total > 0)) continue
      const ref = typeof s.payment_intent === 'string' ? s.payment_intent : s.id
      const M = readMoney(t.db)
      if (M.T('payment').some((p) => p.ref === ref)) continue
      const amount = cents(s.amount_total / 100)
      const { left } = M.get('invoice', i.id)
      if (!(left >= 0.005)) { out.push({ ok: false, code: 'paid_twice', amount }); continue }
      const at = Number.isFinite(s.created) ? new Date(s.created * 1000) : new Date()
      const date = [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join('-')
      out.push({ amount, ...moneyAct(t.db, { op: 'pay', parts: [{ k: 'invoice', id: i.id, amount: Math.min(amount, left) }], amount, date: M.closedOn(date) ? undefined : date, method: 'online', ref }, 'person', {}) })
    }
    return out
  }
  async function unlink (t, on, id) {
    const { err, i } = about(t, id)
    if (err) return err
    if (blank(i.pay_ref)) return fail('missing', 'this invoice has no payment link')
    await close(on, i.pay_ref)
    mark(t.db, { op: 'invoice_link', id: i.id, link: null, ref: null })
    return { ok: true }
  }

  async function check (t, conns, id) {
    const { err, i } = about(t, id)
    if (err) return err
    const out = { ok: true }
    if (conns.billit?.mode === 'live' && !blank(i.network_ref) && (i.network ?? 'none') !== 'none') out.platform = await look(t, conns.billit, i)
    if (conns.stripe?.mode === 'live' && !blank(i.pay_ref)) out.payments = await paidBy(t, conns.stripe, i)
    return out
  }

  // ── the connections ──────────────────────────────────────────────────────────────────────────────────────────
  async function connect (t, a) {
    const key = typeof a.key === 'string' ? a.key.trim() : ''
    if (!/^[\x21-\x7e]{8,400}$/.test(key)) return fail('invalid', 'this is not a key')
    let on
    if (a.what === 'billit') {
      if (!['test', 'live'].includes(a.mode)) return fail('invalid', 'say test or live')
      if (!/^\d{1,12}$/.test(String(a.party ?? '').trim())) return fail('invalid_party', 'the number of the company at Billit is made of figures')
      on = { key, party: String(a.party).trim(), mode: a.mode }
      await billit(on, 'GET', '/v1/orders?$top=1')
    } else if (a.what === 'stripe') {
      const m = /^[sr]k_(test|live)_/.exec(key)
      if (m === null) return fail('invalid_key', 'a Stripe secret key starts with sk_ or rk_')
      on = { key, mode: m[1] }
      await card(on, 'GET', '/v1/payment_links?limit=1')
    } else return fail('invalid', 'no such service')
    change(t.id, (x) => { x[a.what] = { ...on, seen: new Date().toISOString() } })
    return { ok: true, ...shown(t.id) }
  }

  const NEEDS = { send: 'billit', cashed: 'billit', receive: 'billit', link: 'stripe', unlink: 'stripe' }
  const RUN = { send, cashed, link, unlink, receive: (t, on) => receive(t, on) }
  async function run (body) {
    const a = plain(body) ? body : {}
    const t = service.resolve(typeof a.db === 'string' ? a.db : undefined)
    if (!t.ok) return fail(t.code, t.message)
    if (t.db.published === true) return fail('published', 'This app is published: work in the web app.')
    if (!kept(t.db, 'invoice')) return fail('no_module', 'the invoicing module is not on in this app')
    const { id } = t.db.info()
    const at = { id, db: t.db }
    const conns = connsOf(id)
    try {
      if (a.op === 'state') return { ok: true, ...shown(id) }
      if (a.op === 'connect') return await connect(at, a)
      if (a.op === 'forget') { if (!['billit', 'stripe'].includes(a.what)) return fail('invalid', 'no such service'); change(id, (x) => { delete x[a.what] }); return { ok: true, ...shown(id) } }
      if (a.op === 'check') return await alone(id + a.id, () => check(at, conns, a.id))
      if (!Object.hasOwn(NEEDS, a.op)) return fail('invalid', 'no such demand')
      const on = conns[NEEDS[a.op]]
      if (on === undefined) return fail('not_connected', 'this service is not connected')
      return await alone(id + (a.op === 'receive' ? '' : a.id), () => RUN[a.op](at, on, a.id))
    } catch (e) { return told(e) }
  }

  /** Every ten minutes: the invoices that wait for an answer, the links that wait for a payment, and what suppliers sent. A link whose invoice was paid another way is closed. */
  async function tick () {
    for (const [id, conns] of Object.entries(read())) {
      const t = service.byId(id)
      if (!t.ok || t.db.published === true || !kept(t.db, 'invoice')) continue
      const at = { id, db: t.db }
      const each = async (what, work) => {
        if (conns[what]?.mode !== 'live') return
        let trouble = null
        try { trouble = await work(conns[what]) ?? null } catch (e) { trouble = told(e).error }
        if (read()[id]?.[what] !== undefined) change(id, (x) => { x[what].seen = new Date().toISOString(); x[what].trouble = trouble })
      }
      const l = readMoney(t.db).T('invoice')
      await each('billit', async (on) => {
        // a customer may still refuse what they received
        const recent = plusDays(hereToday(), -BACK_DAYS)
        for (const i of l.filter((x) => !blank(x.network_ref) && (x.network === 'filed' || (x.network === 'received' && x.issue_date >= recent)))) await alone(id + i.id, () => look(at, on, i))
        const r = await alone(id, () => receive(at, on))
        return r.failed?.length > 0 ? 'not_received' : null
      })
      await each('stripe', async (on) => {
        let trouble = null
        for (const i of l.filter((x) => !blank(x.pay_ref))) {
          await alone(id + i.id, async () => {
            const r = await paidBy(at, on, i)
            if (r.some((x) => !x.ok)) trouble = r.some((x) => x.code === 'paid_twice') ? 'paid_twice' : 'not_noted'
            else if (!(readMoney(t.db).get('invoice', i.id).left >= 0.005)) { await close(on, i.pay_ref); mark(t.db, { op: 'invoice_link', id: i.id, link: null, ref: null }) }
          })
        }
        return trouble
      })
    }
  }
  return { run, tick }
}
