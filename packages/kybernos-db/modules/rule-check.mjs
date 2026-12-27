// The business rules asked of one write (core/business-rules.mjs says what a rule is). The store asks here before it writes, so a rule that blocks holds for everybody: the page, the agents, a
// file imported, a feed. No import of the store: it loads this file.
//
// `read` is how the base is looked at: { get(object, id), rules(), count(company), talks(ticket), rows(object) }. A write is { object, kind, before, after }, two records (`null` for one that was not there).

import { isWorkMail, marginOf, meets, parseSpec } from '../core/business-rules.mjs'
import { WORK, isWork, workContact, workGestures, workRow } from '../core/rule-subjects.mjs'

export const RULE = 'business_rule'
export const RUN = 'rule_run'
/** The table of the tickets, which is also the name of the subject. */
export const TICKET = 'support_ticket'
export const RULE_TABLES = Object.freeze([RULE, RUN])
/** Doors no rule stops: what comes from a synchronisation, or from the bundle's own upkeep, already happened elsewhere. */
export const HOST_WRITERS = Object.freeze(['crm', 'migration', 'template', 'kybernos', 'rules'])
/** The maker of a sample record (sample-data.mjs): `sample:<module>`. */
export const isSample = (by) => String(by ?? '').startsWith('sample:')
/** What the host writes by itself, samples included, is neither stopped by a rule nor the start of one. */
export const hostWriter = (by) => HOST_WRITERS.includes(by) || isSample(by)

const alive = (rec) => rec !== null && rec !== undefined && rec.deleted === null
const blank = (v) => v === undefined || v === null || v === ''
const num = (v) => (typeof v === 'number' ? v : undefined)
const one = (v) => (Array.isArray(v) ? v[0] : v)
const live = (v) => blank(v.status) || v.status === 'live'

/** The rows the evaluator reads, one per subject. */
export const productRow = (v, over = {}) => {
  const x = { ...v, ...over }
  const row = { price: num(x.price), cost: num(x.cost), stock: num(x.stock), status: x.status ?? 'live', category: x.category ?? '', nophoto: !(Array.isArray(x.photo) && x.photo.length > 0) }
  return { ...row, margin: marginOf({ price: row.price, vat: num(x.vat), cost: row.cost }) }
}
export const companyRow = (v, people) => ({ sector: v.sector ?? '', city: v.city ?? '', revenue: num(v.yearly_revenue), people })
export const contactRow = (v, company) => ({ stage: v.crm_stage ?? '', sector: blank(v.sector) ? company?.sector ?? '' : v.sector, city: v.city ?? '', budget: num(v.deal_value), pro: isWorkMail(v.email), nomail: blank(v.email), nophone: blank(v.phone) })
export const dealRow = (d) => ({ stage: d.stage ?? '', amount: num(d.amount), odds: num(d.odds), silent: num(d.silent) })

const isOut = (a) => /^(out|sortant|int)/i.test(a.direction || '')
const timeOf = (a) => Date.parse(a.happened_at || a.day || '')
const CLOSED = ['solved', 'closed']
/** Since when the customer waits for us, or we for them, in milliseconds: the same reading as the list of the tickets (screens/helpdesk-smart.js, waitSince). `talks`: the values of its exchanges. */
export function waitsOf (v, talks, created) {
  if (CLOSED.includes(v.status)) return {}
  const l = talks.filter((a) => Number.isFinite(timeOf(a))).sort((a, b) => timeOf(a) - timeOf(b))
  if (l.length > 0 && isOut(l.at(-1))) return { quiet: timeOf(l.at(-1)) }
  return v.status === 'waiting_customer' ? {} : { wait: l.length === 0 ? created : timeOf(l[l.findLastIndex(isOut) + 1]) }
}
export const ticketRow = (v, talks = []) => ({
  status: v.status ?? '', priority: v.priority ?? '', request_type: v.request_type ?? '', acting: v.acting ?? '', angry: v.angry === true, security: v.security === true,
  channel: [...talks].sort((a, b) => (timeOf(a) || 0) - (timeOf(b) || 0)).at(-1)?.type ?? '',
})

/** Movements that are the work itself, not somebody putting the stock right. */
const EXPECTED_MOVES = Object.freeze(['opening', 'sale', 'receipt', 'use', 'make', 'back'])
const fall = (from, to) => (typeof from === 'number' && typeof to === 'number' && from > 0 && to < from ? (from - to) / from * 100 : 0)
const view = (on, id, title, row, was, more = {}) => ({ on, id, title: String(title ?? ''), row, was, moved: {}, did: [], made: false, ...more })

/** What a write changes, as the rules see it. `settled`: the base already holds the change (it is looked at after the fact), else it is about to. */
export function viewsOf (read, { object, kind, before, after }, settled = false) {
  const was = alive(before) ? before : null
  const now = alive(after) ? after : null
  const id = (after ?? before)?.id
  if (object === 'product') {
    if (now === null) return was === null ? [] : [view('product', id, was.values.title, productRow(was.values), productRow(was.values), { did: live(was.values) ? ['gone'] : [] })]
    const v = now.values
    const did = live(v) && (was === null || !live(was.values)) ? ['sell'] : was !== null && live(was.values) && !live(v) ? ['gone'] : []
    return [view('product', id, v.title, productRow(v), was === null ? null : productRow(was.values), { did, made: kind === 'create', moved: { drop: was === null ? 0 : fall(was.values.price, v.price) } })]
  }
  if (object === 'product_variant' || object === 'product_promo') {
    if (now === null) return []
    const variant = object === 'product_promo' && !blank(now.values.variant) ? read.get('product_variant', now.values.variant) : null
    const parent = read.get('product', now.values.product ?? variant?.values.product)
    if (!alive(parent)) return []
    const usual = (object === 'product_promo' ? variant?.values.price : undefined) ?? parent.values.price
    const from = was?.values.price ?? usual
    const to = now.values.price ?? usual
    if (from === to) return []
    return [view('product', parent.id, parent.values.title, productRow(parent.values, { price: to }), productRow(parent.values, { price: from }), { moved: { drop: fall(from, to) } })]
  }
  if (object === 'stock_move') {
    if (kind !== 'create' || now === null) return []
    const { quantity, variant, product, kind: why } = now.values
    // from one place to another, there is as much as before
    if (why === 'transfer') return []
    const parent = read.get('product', product ?? (blank(variant) ? undefined : read.get('product_variant', variant)?.values.product))
    if (!alive(parent) || typeof quantity !== 'number') return []
    const had = num(parent.values.stock)
    // the first count of a product says a quantity where there was none: that is not a gap
    const first = settled ? had === quantity : blank(variant) ? had === undefined : blank(read.get('product_variant', variant)?.values.stock)
    const [from, to] = settled ? [(had ?? 0) - quantity, had] : [had, (had ?? 0) + quantity]
    return [view('product', parent.id, parent.values.title, productRow(parent.values, { stock: to }), productRow(parent.values, { stock: from }), { moved: { gap: first || EXPECTED_MOVES.includes(why) ? 0 : Math.abs(quantity) } })]
  }
  if (object === 'contact') {
    const rec = now ?? was
    if (rec === null) return []
    const companyOf = (r) => { const c = one(r?.values.company); return blank(c) ? null : read.get('contact', c) }
    if (rec.values.kind === 'company') {
      if (now === null) return []
      const people = kind === 'create' ? 0 : read.count(id)
      return [view('company', id, rec.values.name, companyRow(rec.values, people), was === null ? null : companyRow(was.values, people), { made: kind === 'create' })]
    }
    const out = now === null ? [] : [view('contact', id, now.values.name, contactRow(now.values, companyOf(now)?.values), was === null ? null : contactRow(was.values, companyOf(was)?.values), { made: kind === 'create' })]
    // somebody who joins or leaves a company changes how many contacts it has
    const [from, to] = [companyOf(was), companyOf(now)]
    if (from?.id !== to?.id) {
      for (const [c, step] of [[from, -1], [to, 1]]) if (alive(c)) { const n = read.count(c.id); out.push(view('company', c.id, c.values.name, companyRow(c.values, settled ? n : n + step), companyRow(c.values, settled ? n - step : n))) }
    }
    return out
  }
  if (object === TICKET) {
    if (now === null) return []
    const talks = read.talks(id).map((a) => a.values)
    const [v, w] = [now.values, was?.values]
    const paid = num(v.refund) ?? 0
    const more = paid > 0 && paid > (num(w?.refund) ?? 0) // the whole refund counts, so one cut in small steps is still seen
    const bare = !blank(v.answer) && blank(v.answer_source) && (was === null || v.answer !== w.answer || !blank(w.answer_source))
    return [view(TICKET, id, v.title, ticketRow(v, talks), was === null ? null : ticketRow(w, talks), { made: kind === 'create', did: [...(more ? ['refund'] : []), ...(bare ? ['nosource'] : [])], moved: { refunded: more ? paid : 0 }, contact: one(v.contact) })]
  }
  if (isWork(object)) {
    if (now === null) return []
    const [v, w] = [now.values, was?.values ?? null]
    const all = (key) => (read.rows?.(key) ?? []).filter((r) => r.id !== id).map((r) => r.values)
    return [view(object, id, v.title, workRow(object, v, read.get, all), w === null ? null : workRow(object, w, read.get, all), { made: kind === 'create', did: workGestures(object, v, w), moved: object === 'property' && w !== null ? { lowered: fall(w.price, v.price) } : {}, contact: workContact(object, v) })]
  }
  if (object === 'activity') {
    // an exchange linked to a ticket, or taken off it, can change the channel of the ticket
    return [...new Set([one(was?.values.ticket), one(now?.values.ticket)])].filter((t) => !blank(t)).flatMap((t) => {
      const ticket = read.get(TICKET, t)
      if (!alive(ticket)) return []
      const rest = read.talks(t).filter((a) => a.id !== id).map((a) => a.values)
      const at = (rec) => ticketRow(ticket.values, one(rec?.values.ticket) === t ? [...rest, rec.values] : rest)
      return [view(TICKET, t, ticket.values.title, at(now), at(was), { contact: one(ticket.values.contact) })]
    })
  }
  return []
}

const SUBJECT_TABLES = new Set(['product', 'product_variant', 'product_promo', 'stock_move', 'contact', TICKET, 'activity', ...Object.keys(WORK)])
/** Whether a write in this table can meet a rule at all. */
export const ruled = (object) => SUBJECT_TABLES.has(object)

/** The active rules of a base from its rows: `[{ id, title, phrase, since, origin, spec }]`. A row whose spec is not understood is no rule. */
export const activeRules = (rows) => rows.filter((r) => r.deleted === null && r.values.status === 'active').map((r) => ({ id: r.id, title: r.values.title, phrase: r.values.phrase ?? '', since: r.values.since ?? '', origin: r.values.origin ?? '', spec: parseSpec(r.values.spec) })).filter((r) => r.spec !== null)

const isAgent = (by) => by === 'agent' || by === 'kaby'
/** The first rule that stops one of these views, or null. */
export const stopping = (rules, views, by) => rules.find((r) => r.spec.eff === 'block' && (r.spec.who === 'all' || isAgent(by)) && views.some((v) => v.on === r.spec.on && meets(r.spec, v))) ?? null
/** What is said to whoever made the write. */
export const stopped = (rule) => ({ message: 'The rule “' + rule.title + '” prevents it: ' + rule.phrase, extra: { rule: { id: rule.id, title: rule.title, phrase: rule.phrase } } })

/**
 * Who may write the rules themselves. An agent only drafts: it never makes a rule active, never changes one that is or was, and never touches the list of the times they applied. An active rule
 * always says something that can be applied. A refusal, or null.
 */
export function guardRule (object, before, after, by) {
  if (isAgent(by) && (object === RUN || after?.values.status !== 'draft' || (before !== null && before.values.status !== 'draft') || after.deleted !== null)) return 'only a person switches a rule on, changes it or takes it away: an agent only writes a draft'
  if (object === RULE && after.deleted === null && after.values.status !== 'draft' && parseSpec(after.values.spec) === null) return 'this rule is not complete: it cannot be switched on'
  return null
}
