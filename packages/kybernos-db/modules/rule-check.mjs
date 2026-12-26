// The business rules asked of one write (core/business-rules.mjs says what a rule is). The store asks here before it writes, so a rule that blocks holds for everybody: the page, the agents, a
// file imported, a feed. No import of the store: it loads this file.
//
// `read` is how the base is looked at: { get(object, id), rules(), count(company), promos? }. A write is { object, kind, before, after }, two records (`null` for one that was not there).

import { isWorkMail, marginOf, meets, parseSpec } from '../core/business-rules.mjs'

export const RULE = 'business_rule'
export const RUN = 'rule_run'
export const RULE_TABLES = Object.freeze([RULE, RUN])
/** Doors no rule stops: what comes from a synchronisation, or from the bundle's own upkeep, already happened elsewhere. */
export const HOST_WRITERS = Object.freeze(['crm', 'migration', 'template', 'kybernos', 'rules'])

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
    const parent = read.get('product', product ?? (blank(variant) ? undefined : read.get('product_variant', variant)?.values.product))
    if (!alive(parent) || typeof quantity !== 'number') return []
    const had = num(parent.values.stock)
    // the first count of a product says a quantity where there was none: that is not a gap
    const first = settled ? had === quantity : blank(variant) ? had === undefined : blank(read.get('product_variant', variant)?.values.stock)
    const [from, to] = settled ? [(had ?? 0) - quantity, had] : [had, (had ?? 0) + quantity]
    return [view('product', parent.id, parent.values.title, productRow(parent.values, { stock: to }), productRow(parent.values, { stock: from }), { moved: { gap: first || why === 'sale' || why === 'opening' ? 0 : Math.abs(quantity) } })]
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
  return []
}

const SUBJECT_TABLES = new Set(['product', 'product_variant', 'product_promo', 'stock_move', 'contact'])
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
