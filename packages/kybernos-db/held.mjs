// What an agent may not change alone in the products, and the changes that wait for a person. The person answers in the one « To approve » thread (kybernos-cloud/approvals-thread.mjs),
// never here: this file is one of its sources, `products`.
//
//   the rules (a person sets them, an agent has no way to)    price   a price lowered by this many percent or more (a promotion counts)
//                                                             stock   a count or an adjustment that moves this many units or more
//                                                             sale    a product put on sale
//                                                             remove  a product or a variant put away or deleted
//
// Only an agent's writes are held: a person at the page, a feed or a shop's orders are not. A price already low because the same agent lowered it a little an hour ago is measured from
// where it was (REACH_MS), so a big change cut into small ones is still a big change. A change that waits has written NOTHING; approved, it is made by the agent's own signature with the
// person beside it, and only if the row still says what the person was shown. Unanswered, it runs out and nothing happens.
//
// Not covered: an app published on the web, whose rows are written there.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isPlain, sameJson } from './core/index.mjs'
import { DEFAULT_VARIANT, MOVE, PRODUCT, PROMO, VARIANT, adjustStock, countStock, createRow, removeRow, restoreRow, stockTables, updateRow } from './modules/stock.mjs'
import { findObject } from './store/catalog.mjs'

export const DEFAULT_RULES = Object.freeze({ price: 20, stock: 10, sale: true, remove: true })
export const HELD_MS = 3 * 86400000
export const HELD_MAX = 200
const REACH_MS = 86400000
const BY = 'agent'
const HOLD_SEAM = Symbol.for('kybernos.approvals')

const blank = (v) => v === undefined || v === null
const no = (code, message) => ({ ok: false, code, message })

/** The rules as kept: a number in its range, or null (never asks); a yes or a no. Anything else is the default. */
export function normalizeRules (given) {
  const r = isPlain(given) ? given : {}
  const num = (key, max) => (r[key] === null ? null : Number.isInteger(r[key]) && r[key] >= 1 && r[key] <= max ? r[key] : DEFAULT_RULES[key])
  const yes = (key) => (typeof r[key] === 'boolean' ? r[key] : DEFAULT_RULES[key])
  return { price: num('price', 100), stock: num('stock', 1000000), sale: yes('sale'), remove: yes('remove') }
}

// ── is this one of them? ─────────────────────────────────────────────────────────────────────────────────────

/** What a field said before the agents' latest unapproved changes to it. */
function before (db, object, id, field, now) {
  let value = db.get(object, id).values[field]
  for (const op of db.journal({ object, record: id, newest: true, limit: 200 })) {
    if (!(field in (op.set ?? {}))) continue
    if (op.kind !== 'update' || op.by !== BY || op.sign?.approval !== undefined || now - Date.parse(op.at) > REACH_MS) break
    value = op.prev?.[field] ?? null
  }
  return value
}
/** The units the agents already moved on a variant without asking. Its very first movement said a quantity where there was none: that is not a gap. */
function movedBy (db, variant, now) {
  const about = { object: MOVE, about: { ids: [], names: variant } }
  const first = db.journal({ ...about, limit: 1 })[0]?.id
  return db.journal({ ...about, newest: true, limit: 200 })
    .filter((op) => op.id !== first && op.by === BY && op.sign?.approval === undefined && op.set.variant === variant && now - Date.parse(op.at) <= REACH_MS)
    .reduce((n, op) => n + op.set.quantity, 0)
}

const onSale = (product) => product !== null && product.deleted === null && (blank(product.values.status) || product.values.status === 'live')
const productOf = (db, id) => (blank(id) ? null : db.get(PRODUCT, id))
const onlyVariant = (db, product) => { const ids = db.backlinks(PRODUCT, product, { limit: 2 }).find((g) => g.object === VARIANT && g.field === 'product')?.ids ?? []; return ids.length === 1 ? ids[0] : null }

/** The rule a change meets, or null. `change` is `{ op: create|update|delete|restore|count|adjust, object, id?, values?, about?, quantity? }`. */
export function ruleOf (db, change, rules, now) {
  const { op, object, values = {} } = change
  const drop = (from, to) => rules.price !== null && !blank(from) && !blank(to) && from > 0 && (from - to) / from * 100 >= rules.price - 1e-9
  const gap = (variant, delta) => {
    const rec = variant === null ? null : db.get(VARIANT, variant)
    // the first count of a variant is not a gap: nobody had said a quantity
    return rules.stock !== null && rec !== null && !blank(rec.values.stock) && Math.abs(movedBy(db, variant, now) + delta) >= rules.stock
  }
  if (op === 'count' || op === 'adjust') {
    const variant = change.about.variant ?? (blank(change.about.product) ? null : onlyVariant(db, change.about.product))
    const rec = variant === null ? null : db.get(VARIANT, variant)
    return rec !== null && typeof change.quantity === 'number' && gap(variant, op === 'count' ? change.quantity - (rec.values.stock ?? 0) : change.quantity) ? 'stock' : null
  }
  if (object === MOVE) return op === 'create' && typeof values.quantity === 'number' && !blank(values.variant) && gap(values.variant, values.quantity) ? 'stock' : null
  const rec = blank(change.id) ? null : db.get(object, change.id)
  if (op !== 'create' && rec === null) return null
  const next = { ...rec?.values, ...values }

  if (object === PROMO) {
    if (op !== 'create' && op !== 'update' && op !== 'restore') return null
    const variant = blank(next.variant) ? null : db.get(VARIANT, next.variant)
    const product = productOf(db, next.product ?? variant?.values.product)
    return onSale(product) && drop(variant?.values.price ?? product.values.price, next.price) ? 'price' : null
  }
  if (object !== PRODUCT && object !== VARIANT) return null
  const product = object === PRODUCT ? rec : productOf(db, next.product)
  if (op === 'delete') return rules.remove && onSale(product) ? 'remove' : null
  if (object === PRODUCT && rules.sale && (op === 'restore' ? onSale({ ...rec, deleted: null }) : op === 'update' && values.status === 'live' && rec.values.status !== 'live')) return 'sale'
  // a draft is off sale too: taken back to one, its price could be lowered out of sight
  if (object === PRODUCT && op === 'update' && rules.remove && !blank(values.status) && values.status !== 'live' && onSale(rec)) return 'remove'
  if (op === 'update' && 'stock' in values && typeof values.stock === 'number' && gap(object === VARIANT ? rec.id : onlyVariant(db, rec.id), values.stock - (rec.values.stock ?? 0))) return 'stock'
  if ('price' in values && onSale(product)) {
    if (object === PRODUCT) return op === 'update' && drop(before(db, PRODUCT, rec.id, 'price', now), values.price) ? 'price' : null
    // a variant without a price of its own is sold at its product's
    const own = op === 'create' ? null : before(db, VARIANT, rec.id, 'price', now)
    return drop(own ?? product.values.price, values.price ?? product.values.price) ? 'price' : null
  }
  return null
}

/** Makes a change, the way the agent's tools do. */
function make (db, c, sign) {
  switch (c.op) {
    case 'create': return createRow(db, c.object, c.values, BY, sign)
    case 'update': return updateRow(db, c.object, c.id, c.values, BY, sign, sign.reason)
    case 'delete': return removeRow(db, c.object, c.id, BY, sign)
    case 'restore': return restoreRow(db, c.object, c.id, BY, sign)
    case 'count': return countStock(db, { ...c.about, quantity: c.quantity, reason: sign.reason }, BY, sign)
    default: return adjustStock(db, { ...c.about, quantity: c.quantity, reason: sign.reason }, BY, sign)
  }
}
/** Would it be accepted? Made, looked at, and taken back. */
function rehearse (db, change, sign) {
  let r = null
  db.together(() => { r = make(db, change, sign); return no('rehearsal', '') })
  return r
}

// ── what the person is shown ─────────────────────────────────────────────────────────────────────────────────
const both = (fn) => ({ en: fn('en'), fr: fn('fr') })
const same = (text) => ({ en: text, fr: text })
const WORDS = {
  yes: { en: 'Yes', fr: 'Oui' }, no: { en: 'No', fr: 'Non' }, stock: { en: 'Stock', fr: 'Stock' }, deleted: { en: 'deleted', fr: 'supprimé' }, there: { en: 'kept', fr: 'gardé' }, state: { en: 'Record', fr: 'Fiche' },
  hidden: { en: 'a protected value', fr: 'une valeur protégée' }, files: { en: 'file(s)', fr: 'fichier(s)' },
}
function shown (db, field, value) {
  if (blank(value) || (Array.isArray(value) && value.length === 0)) return null
  if (field.protection !== 'normal') return WORDS.hidden
  switch (field.type) {
    case 'money': return both((l) => new Intl.NumberFormat(l, { style: 'currency', currency: field.currency, minimumFractionDigits: Math.min(field.precision, 2), maximumFractionDigits: field.precision }).format(value))
    case 'number': return both((l) => new Intl.NumberFormat(l, { maximumFractionDigits: 6 }).format(value))
    case 'checkbox': return value ? WORDS.yes : WORDS.no
    case 'choice': case 'multichoice': return same([value].flat().map((k) => field.options.find((o) => o.key === k)?.label ?? k).join(', '))
    case 'relation': return same([value].flat().map((id) => titleOf(db, field.to, id)).join(', '))
    case 'attachment': return both((l) => value.length + ' ' + WORDS.files[l] + ' : ' + value.map((f) => f.name).join(', '))
    default: return same(String(value))
  }
}
function titleOf (db, object, id) {
  const obj = findObject(db.objects({ all: true }), object)
  const rec = db.get(object, id)
  if (obj === undefined || rec === null) return '?'
  const own = String(rec.values[obj.title] ?? '?')
  const parent = object === VARIANT ? productOf(db, rec.values.product) : null
  return parent === null ? own : parent.values.title + (own === DEFAULT_VARIANT ? '' : ', ' + own)
}
/** `{ name, facts: [{ label, was, now }] }`: every value the change writes, not only the one a rule caught. Read from the rehearsal, so it is what will be stored. */
function describe (db, c) {
  const obj = findObject(db.objects(), c.object)
  if (c.op === 'count' || c.op === 'adjust') {
    const variant = c.about.variant ?? onlyVariant(db, c.about.product)
    const from = db.get(VARIANT, variant).values.stock
    const number = (n) => (n === null ? null : both((l) => new Intl.NumberFormat(l).format(n)))
    return { name: titleOf(db, VARIANT, variant), record: db.get(VARIANT, variant).values.product, stock: from, facts: [{ label: WORDS.stock, was: number(from), now: number(c.op === 'count' ? c.quantity : (from ?? 0) + c.quantity) }] }
  }
  const rec = blank(c.id) ? null : db.get(c.object, c.id)
  const home = c.object === PRODUCT ? c.id : (rec?.values.product ?? c.values.product ?? null)
  if (c.op === 'delete' || c.op === 'restore') {
    const [was, now] = c.op === 'delete' ? [WORDS.there, WORDS.deleted] : [WORDS.deleted, WORDS.there]
    return { name: titleOf(db, c.object, c.id), record: home, facts: [{ label: WORDS.state, was, now }] }
  }
  const facts = Object.keys(c.values).map((k) => obj.fields.find((f) => f.key === k)).filter((f) => f !== undefined && !sameJson(rec?.values[f.key] ?? null, c.values[f.key] ?? null))
    .map((f) => ({ label: same(f.label), was: shown(db, f, rec?.values[f.key]), now: shown(db, f, c.values[f.key]) }))
  // put on sale, at what price?
  const price = c.object === PRODUCT && c.values.status === 'live' && !('price' in c.values) ? obj.fields.find((f) => f.key === 'price') : undefined
  if (price !== undefined) facts.push({ label: same(price.label), was: null, now: shown(db, price, rec.values.price) })
  const name = rec !== null ? titleOf(db, c.object, c.id) : c.object === MOVE ? titleOf(db, VARIANT, c.values.variant) : [String(c.values[obj.title] ?? obj.label), home === null ? null : productOf(db, home)?.values.title].filter((x) => !blank(x)).join(', ')
  return { name, record: home, facts }
}

const TITLES = {
  price: [{ en: 'Lower the price of', fr: 'Baisser le prix de' }, { en: 'Lower prices', fr: 'Baisser des prix' }],
  stock: [{ en: 'Correct the stock of', fr: 'Corriger le stock de' }, { en: 'Correct stocks', fr: 'Corriger des stocks' }],
  sale: [{ en: 'Put on sale:', fr: 'Mettre en vente :' }, { en: 'Put products on sale', fr: 'Mettre des produits en vente' }],
  remove: [{ en: 'Take away:', fr: 'Retirer :' }, { en: 'Take products away', fr: 'Retirer des produits' }],
}
const said = (text, n) => both((l) => text[l].replace('{n}', String(n)))
const WHY = {
  price: (r) => said({ en: 'a price goes down by {n}% or more.', fr: 'un prix baisse de {n} % ou plus.' }, r.price),
  stock: (r) => said({ en: 'the stock moves by {n} units or more.', fr: 'le stock change de {n} unités ou plus.' }, r.stock),
  sale: () => ({ en: 'a product is put on sale.', fr: 'un produit est mis en vente.' }),
  remove: () => ({ en: 'a product on sale is taken away.', fr: 'un produit est retiré de la vente.' }),
}

// ── the changes that wait ────────────────────────────────────────────────────────────────────────────────────

/**
 * `{ service, file, now?, seam? }`: `file` keeps the rules and what waits. `seam()` is the register of the common thread; while no thread is there to ask in, a change a rule meets is
 * refused, with what to tell the person.
 */
export function makeHeld ({ service, file, now = () => Date.now(), seam = () => globalThis[HOLD_SEAM] }) {
  let kept = null
  const load = () => {
    if (kept !== null) return kept
    let raw = {}
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') raw = {} }
    kept = { rules: normalizeRules(raw?.rules), items: (Array.isArray(raw?.items) ? raw.items : []).filter((i) => isPlain(i) && typeof i.id === 'string' && Array.isArray(i.changes) && Number.isFinite(i.until)) }
    return kept
  }
  const save = (next) => {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(file + '.tmp', JSON.stringify({ version: 1, ...next }), { mode: 0o600 })
    renameSync(file + '.tmp', file)
    kept = next
  }
  const waiting = () => load().items.filter((i) => i.until > now())
  const thread = () => { try { return seam()?.open === true } catch (e) { return false } }

  /** One call of an agent: `take(change)` says null (go on), `{ held: true }` or a refusal; `close()` puts what was held to the person, as one request. */
  const call = (db, sign, reason) => {
    const changes = []
    const why = typeof reason === 'string' ? reason : undefined
    return {
      take (change) {
        if (db.published === true || stockTables(db) === null) return null
        const rule = ruleOf(db, change, load().rules, now())
        if (rule === null) return null
        const r = rehearse(db, change, { ...sign, reason: why })
        if (r === null || !r.ok) return null // it would be refused anyway: the ordinary way says why
        if (!thread()) return { error: 'needs_person', detail: 'only the person may do this (' + WHY[rule](load().rules).en.slice(0, -1) + '): ask them to do it on the Products screen' }
        const { stock, ...facts } = describe(db, change)
        const prev = change.op === 'update' ? Object.fromEntries(Object.keys(change.values).map((k) => [k, db.get(change.object, change.id).values[k] ?? null])) : undefined
        changes.push({ ...change, rule, ...facts, ...(prev === undefined ? {} : { prev }), ...(change.op === 'count' ? { stock } : {}) })
        return { held: true }
      },
      /** `{}` when nothing waits, `{ waiting: { id, changes, until } }`, or `{ waitingError }`. */
      close () {
        if (changes.length === 0) return {}
        const db_ = db.info().id
        const print = JSON.stringify([db_, changes.map(({ op, object, id, values, about, quantity }) => [op, object, id, values, about, quantity])])
        const items = waiting()
        // the same request asked again is the one already waiting
        let item = items.find((i) => i.print === print)
        if (item === undefined) {
          if (items.length >= HELD_MAX) return { waitingError: 'too many changes already wait for the person: nothing was asked' }
          item = { id: randomUUID(), db: db_, print, changes, sign: { ...sign, reason: why }, at: now(), until: now() + HELD_MS }
          try { save({ ...load(), items: [...items, item] }) } catch (e) { return { waitingError: 'the request could not be kept: nothing was changed' } }
        }
        return { waiting: { id: item.id, changes: changes.length, until: new Date(item.until).toISOString() } }
      },
    }
  }

  const drop = (id) => save({ ...load(), items: waiting().filter((i) => i.id !== id) })

  /** Does the row still say what the person was shown? */
  const moved = (db, c) => {
    if (c.op === 'count') return (db.get(VARIANT, c.about.variant ?? onlyVariant(db, c.about.product))?.values.stock ?? null) !== c.stock
    if (c.op !== 'update') return false
    const rec = db.get(c.object, c.id)
    return rec === null || Object.keys(c.prev).some((k) => !sameJson(rec.values[k] ?? null, c.prev[k]))
  }

  /** What the thread reads and answers (kybernos-cloud/approvals-thread.mjs says what a source is). */
  const source = {
    name: 'products',
    list: () => ({
      ok: true,
      items: waiting().map((i) => {
        const [first] = i.changes
        const one = i.changes.length === 1
        const rules = [...new Set(i.changes.map((c) => c.rule))]
        const [alone, many] = TITLES[first.rule]
        return {
          id: i.id, module: { en: 'Products', fr: 'Produits' }, kind: first.rule, title: one ? both((l) => alone[l] + ' ' + first.name) : many,
          agent: i.sign.agent?.name ?? i.sign.agent?.id ?? null, person: i.sign.person?.name ?? null, via: i.sign.via ?? null, session: i.sign.chat ?? null, reason: i.sign.reason ?? null,
          facts: i.changes.flatMap((c) => c.facts.map((f) => (one ? f : { ...f, label: both((l) => c.name + ', ' + f.label[l]) }))),
          why: both((l) => rules.map((r) => WHY[r](load().rules)[l]).join(' ')),
          at: i.at, expiresAt: i.until, turn: false,
        }
      }),
    }),
    /** `{ id, decision: allowed | denied, by }`: approved, everything the request holds is made, or none of it. */
    decide ({ id, decision, by }) {
      const item = waiting().find((i) => i.id === id)
      if (item === undefined) return { ok: false, error: 'late' }
      if (decision !== 'allowed') { drop(id); return { ok: true } }
      const t = service.byId(item.db)
      if (!t.ok || t.db.published === true) { drop(id); return { ok: false, error: 'changed' } }
      const sign = { ...item.sign, approval: item.id, approver: by }
      const r = t.db.together(() => {
        if (item.changes.some((c) => moved(t.db, c))) return no('changed', 'the row has changed since')
        for (const c of item.changes) { const done = make(t.db, c, sign); if (!done.ok) return done }
        return { ok: true }
      })
      // answered once, whatever came of it: what the person was shown is no longer there to approve
      drop(id)
      return r.ok ? { ok: true } : { ok: false, error: r.code === 'changed' ? 'changed' : 'refused' }
    },
    rules: {
      view: () => ({ ...load().rules }),
      set (given) {
        const next = normalizeRules({ ...load().rules, ...(isPlain(given) ? given : {}) })
        save({ ...load(), rules: next, items: waiting() })
        return { ...next }
      },
    },
  }
  return { call, source }
}

/** The register of the common thread, made by whichever of the two bundles comes first; `open` is true while a thread is there to ask in. */
export function joinThread (source) {
  const reg = globalThis[HOLD_SEAM] ??= { version: 1, open: false, sources: new Map() }
  reg.sources.set(source.name, source)
  return () => { if (reg.sources.get(source.name) === source) reg.sources.delete(source.name) }
}
