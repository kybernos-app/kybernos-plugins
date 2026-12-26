// What an agent may not change alone in the products, and the changes that wait for a person. The person answers in the one « To approve » thread (kybernos-cloud/approvals-thread.mjs),
// never here: this file is one of its sources, `products`.
//
//   the rules (a person sets them, an agent has no way to)    price   a price lowered by this many percent or more (a promotion counts)
//                                                             stock   a count or an adjustment that moves this many units or more
//                                                             sale    a product put on sale
//                                                             remove  a product or a variant put away or deleted
//
// Since the business rules (modules/rules.mjs), these four are rules like the others, kept as rows of the base (`origin` says which one) where a person reads, changes and pauses them; any
// other rule that asks for an approval is held here too. A base without that table keeps them in this file, as before.
//
// Only an agent's writes are held: a person at the page, a feed or a shop's orders are not. A price already low because the same agent lowered it a little an hour ago is measured from
// where it was (REACH_MS), so a big change cut into small ones is still a big change. A change that waits has written NOTHING; approved, it is made by the agent's own signature with the
// person beside it, and only if the row still says what the person was shown. Unanswered, it runs out and nothing happens.
//
// Since 2026-12-26 it also keeps what somebody's RIGHTS only let them do with an approval (core/roles.mjs, « ask »), from an agent or from a person at the page: rule `rights`. The whole
// gesture waits, made of everything it writes, and only somebody whose rights let them approve in every table it touches may answer (`access.mayApprove`).
//
// Not covered: an app published on the web, whose rows are written there.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isPlain, sameJson } from './core/index.mjs'
import { DEFAULT_VARIANT, MOVE, PRODUCT, PROMO, VARIANT, adjustStock, countStock, readSupply, stockTables } from './modules/supply.mjs'
import { ACT_WORDS, act } from './modules/acts.mjs'
import { createRow, removeRow, restoreRow, updateRow } from './modules/appointments.mjs'
import { LINE, ORDER, SALE } from './modules/orders.mjs'
import { fieldIn, word } from './modules/labels.mjs'
import { findObject } from './store/catalog.mjs'
import { holdsNow, meets, passing } from './core/business-rules.mjs'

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
    .filter((op) => op.id !== first && op.by === BY && op.sign?.approval === undefined && op.set.variant === variant && op.set.kind !== SALE && now - Date.parse(op.at) <= REACH_MS)
    .reduce((n, op) => n + op.set.quantity, 0)
}

const onSale = (product) => product !== null && product.deleted === null && (blank(product.values.status) || product.values.status === 'live')
const productOf = (db, id) => (blank(id) ? null : db.get(PRODUCT, id))
const onlyVariant = (db, product) => { const ids = db.backlinks(PRODUCT, product, { limit: 2 }).find((g) => g.object === VARIANT && g.field === 'product')?.ids ?? []; return ids.length === 1 ? ids[0] : null }

/** The stock a count is compared with: that of the place and the lot it names, else all of it. */
const stockAt = (db, about, variant) => (blank(about.warehouse) && blank(about.lot) ? db.get(VARIANT, variant).values.stock : readSupply(db).at(variant, about.warehouse, blank(about.lot) ? undefined : about.lot))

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
    return rec !== null && typeof change.quantity === 'number' && gap(variant, op === 'count' ? change.quantity - (stockAt(db, change.about, variant) ?? 0) : change.quantity) ? 'stock' : null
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

/** Makes a change, the way the agent's tools and the page do. */
function make (db, c, sign, by) {
  switch (c.op) {
    case 'create': return createRow(db, c.object, c.values, by, sign)
    case 'update': return updateRow(db, c.object, c.id, c.values, by, sign, sign.reason)
    case 'delete': return removeRow(db, c.object, c.id, by, sign)
    case 'restore': return restoreRow(db, c.object, c.id, by, sign)
    case 'supply': return act(db, c.about, by, sign)
    case 'count': return countStock(db, { ...c.about, quantity: c.quantity, reason: sign.reason }, by, sign)
    default: return adjustStock(db, { ...c.about, quantity: c.quantity, reason: sign.reason }, by, sign)
  }
}
/** Would it be accepted? Made, looked at, and taken back. */
function rehearse (db, change, sign, by) {
  let r = null
  db.together(() => { r = make(db, change, sign, by); return no('rehearsal', '') })
  return r
}
/** The tables where one gesture writes in several: it is rehearsed whole to know what the rights say of it. */
const COMPOSED = [PRODUCT, VARIANT, MOVE, ORDER, LINE]
/** What the rights of whoever asks (`db` is theirs, access/guard.mjs) say of a change: null when nothing limits them, a refusal, or `{ asks, objects }`. */
function rightsOn (db, change, sign, by) {
  if (db.limited !== true) return null
  if (change.op === 'supply' || change.object === undefined || COMPOSED.includes(change.object)) {
    // an app published on the web is written there: nothing to rehearse here
    if (db.published === true) return null
    const t = db.rehearse(() => make(db, change, sign, by))
    return t.r !== null && !t.r.ok ? t.r : t
  }
  const v = db.may(change.op, change.object, change.id, change.values)
  return typeof v === 'object' ? v : { asks: v === 'ask', objects: [change.object] }
}

// ── the rules of the base ────────────────────────────────────────────────────────────────────────────────────

const NONE = Object.freeze({ price: null, stock: null, sale: false, remove: false })
/** What each gesture of a sentence is called here. */
const GESTURES = Object.freeze({ drop: 'price', gap: 'stock', sell: 'sale', gone: 'remove' })
const hasRules = (db) => findObject(db.objects(), 'business_rule') !== undefined
const gestureOf = (c) => GESTURES[c.k ?? c.f]

/** The first rule of the base that makes this change wait, as `{ rule, id, phrase }`. A gesture is measured with what the agents already did in the day; the rest on the row once changed. */
function askedBy (db, change, now, sign, by) {
  const rules = db.businessRules().filter((r) => r.spec.eff === 'ask')
  if (rules.length === 0) return null
  let views = null
  const after = () => {
    if (views !== null) return views
    const seq = db.journal({ newest: true, limit: 1 })[0]?.seq ?? 0
    views = []
    db.together(() => {
      if (!make(db, change, sign, by).ok) return no('rehearsal', '')
      for (const op of db.journal({ after: seq })) {
        const rec = db.get(op.object, op.record)
        const gone = op.kind === 'delete'
        const was = op.kind === 'create' ? null : { ...rec, deleted: op.kind === 'restore' ? {} : null, values: { ...rec.values, ...op.prev } }
        views.push(...db.ruleViews(op.object, op.kind, was, gone ? { ...rec, deleted: rec.deleted ?? {} } : rec, true))
      }
      return no('rehearsal', '')
    })
    return views
  }
  for (const r of rules) {
    const moves = passing(r.spec)
    // the gestures of a stock are measured with those of the day; any other is read on the row, where the whole amount is written
    const met = change.op === 'supply' || moves.length === 0 || moves.some((c) => gestureOf(c) === undefined)
      ? after().some((v) => v.on === r.spec.on && meets(r.spec, v))
      : moves.every((c) => { const key = gestureOf(c); return ruleOf(db, change, { ...NONE, [key]: c.k === undefined ? true : c.op === '>' ? c.v + 1e-6 : c.v }, now) === key }) &&
        (moves.length === r.spec.conds.length || after().some((v) => v.on === r.spec.on && holdsNow({ ...r.spec, conds: r.spec.conds.filter((c) => !moves.includes(c)) }, v.row)))
    if (met) return { rule: (moves.length > 0 && gestureOf(moves[0])) || 'rule', id: r.id, phrase: r.phrase }
  }
  return null
}

// ── what the person is shown ─────────────────────────────────────────────────────────────────────────────────
const both = (fn) => ({ en: fn('en'), fr: fn('fr') })
const same = (text) => ({ en: text, fr: text })
const WORDS = {
  yes: { en: 'Yes', fr: 'Oui' }, no: { en: 'No', fr: 'Non' }, stock: { en: 'Stock', fr: 'Stock' }, deleted: { en: 'deleted', fr: 'supprimé' }, there: { en: 'kept', fr: 'gardé' }, state: { en: 'Record', fr: 'Fiche' },
  hidden: { en: 'a protected value', fr: 'une valeur protégée' }, files: { en: 'file(s)', fr: 'fichier(s)' },
}
/** The name of a table in both languages. */
const tableIn = (db, object) => { const o = findObject(db.objects({ all: true }), object); return both((l) => word(o.key, o.label, l)) }
/** The value of a field of `object`, as a person reads it. */
function shown (db, object, field, value) {
  if (blank(value) || (Array.isArray(value) && value.length === 0)) return null
  if (field.protection !== 'normal') return WORDS.hidden
  switch (field.type) {
    case 'money': return both((l) => new Intl.NumberFormat(l, { style: 'currency', currency: field.currency, minimumFractionDigits: Math.min(field.precision, 2), maximumFractionDigits: field.precision }).format(value))
    case 'number': return both((l) => new Intl.NumberFormat(l, { maximumFractionDigits: 6 }).format(value))
    case 'checkbox': return value ? WORDS.yes : WORDS.no
    case 'choice': case 'multichoice': return both((l) => [value].flat().map((k) => fieldIn(object, field, l).options.find((o) => o.key === k)?.label ?? k).join(', '))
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
/** The record a gesture is about, and what it said when it was asked: a gesture somebody made in between is not made twice. */
const targetOf = (c) => c.about.id ?? c.about.plan ?? c.about.equipment ?? c.about.point ?? c.about.payment ?? c.about.order ?? null
const gist = (db, c) => { const id = targetOf(c); const o = id === null ? undefined : db.objects().find((x) => db.get(x.key, id) !== null); if (o === undefined) return ''; const r = db.get(o.key, id); return r.rev + '/' + db.backlinks(o.key, id, { limit: 200 }).flatMap((g) => g.ids.map((x) => x + ':' + db.get(g.object, x).rev)).sort().join(',') }
/** What a gesture says, line by line: the record, then each product with its quantity. */
function describeAct (db, c) {
  const nameOf = (id) => { const o = blank(id) ? undefined : db.objects().find((x) => db.get(x.key, id) !== null); return o === undefined ? null : titleOf(db, o.key, id) }
  const units = (n) => both((l) => new Intl.NumberFormat(l, { maximumFractionDigits: 3 }).format(n))
  const lines = [...(Array.isArray(c.about.lines) ? c.about.lines : []), ...(Array.isArray(c.about.items) ? c.about.items : [])].filter(isPlain)
  const money = (n) => shown(db, 'payment', { type: 'money', protection: 'normal', precision: 2, currency: 'EUR', ...findObject(db.objects(), 'payment')?.fields.find((f) => f.key === 'amount') }, n)
  const facts = lines.flatMap((x) => { const n = x.accepted ?? x.got ?? x.quantity; return typeof n === 'number' ? [{ label: same(nameOf(x.line ?? x.variant ?? x.product) ?? '?'), was: null, now: units(n) }] : [] })
  for (const x of (Array.isArray(c.about.parts) ? c.about.parts : []).filter(isPlain)) if (typeof x.amount === 'number') facts.push({ label: same(nameOf(x.id) ?? String(x.id)), was: null, now: money(x.amount) })
  // a statement is said by how many transactions it has, and by its first ones
  const read = lines.filter((x) => typeof x.amount === 'number')
  if (read.length > 0) facts.push({ label: { en: 'Transactions', fr: 'Opérations' }, was: null, now: units(read.length) }, ...read.slice(0, 5).map((x) => ({ label: same(String(x.title ?? '?').slice(0, 80)), was: null, now: money(x.amount) })))
  for (const id of [c.about.ids, c.about.expenses, c.about.payments].flatMap((l) => (Array.isArray(l) ? l : [])).slice(0, 20)) facts.push({ label: same(nameOf(id) ?? '?'), was: null, now: WORDS.yes })
  if (typeof c.about.amount === 'number') facts.push({ label: { en: 'Amount', fr: 'Montant' }, was: null, now: money(c.about.amount) })
  if (c.about.anyway === true) facts.push({ label: { en: 'Although something is missing', fr: 'Même s’il manque quelque chose' }, was: null, now: WORDS.yes })
  for (const [k, en, fr] of [['percent', 'Part (%)', 'Part (%)'], ['month', 'Month', 'Mois'], ['title', 'Name', 'Nom'], ['method', 'Means', 'Moyen'], ['category', 'Category', 'Catégorie'], ['quantity', 'Quantity', 'Quantité'], ['good', 'Made', 'Fabriqués'], ['scrap', 'Thrown away', 'Jetés'], ['status', 'State', 'État'], ['decision', 'Decision', 'Décision'], ['why', 'Why', 'Raison']]) {
    const v = c.about[k]
    if (typeof v === 'number') facts.push({ label: { en, fr }, was: null, now: units(v) })
    else if (typeof v === 'string' && v !== '') facts.push({ label: { en, fr }, was: null, now: same(v.slice(0, 200)) })
  }
  const id = targetOf(c)
  return { name: nameOf(id) ?? facts.map((f) => f.label.en).join(', ').slice(0, 120), record: id, facts }
}
/** `{ name, facts: [{ label, was, now }] }`: every value the change writes, not only the one a rule caught. Read from the rehearsal, so it is what will be stored. */
function describe (db, c) {
  if (c.op === 'supply') return describeAct(db, c)
  const obj = findObject(db.objects(), c.object)
  if (c.op === 'count' || c.op === 'adjust') {
    const variant = c.about.variant ?? onlyVariant(db, c.about.product)
    const from = stockAt(db, c.about, variant)
    const number = (n) => (n === null ? null : both((l) => new Intl.NumberFormat(l).format(n)))
    return { name: titleOf(db, VARIANT, variant), record: db.get(VARIANT, variant).values.product, stock: from, facts: [{ label: WORDS.stock, was: number(from), now: number(c.op === 'count' ? c.quantity : (from ?? 0) + c.quantity) }] }
  }
  const rec = blank(c.id) ? null : db.get(c.object, c.id)
  const home = c.object === PRODUCT ? c.id : (rec?.values.product ?? c.values?.product ?? null)
  if (c.op === 'delete' || c.op === 'restore') {
    const [was, now] = c.op === 'delete' ? [WORDS.there, WORDS.deleted] : [WORDS.deleted, WORDS.there]
    return { name: titleOf(db, c.object, c.id), record: home, facts: [{ label: WORDS.state, was, now }] }
  }
  const facts = Object.keys(c.values).map((k) => obj.fields.find((f) => f.key === k)).filter((f) => f !== undefined && !sameJson(rec?.values[f.key] ?? null, c.values[f.key] ?? null))
    .map((f) => ({ label: both((l) => fieldIn(obj.key, f, l).label), was: shown(db, obj.key, f, rec?.values[f.key]), now: shown(db, obj.key, f, c.values[f.key]) }))
  // put on sale, at what price?
  const price = c.object === PRODUCT && c.values.status === 'live' && !('price' in c.values) ? obj.fields.find((f) => f.key === 'price') : undefined
  if (price !== undefined) facts.push({ label: both((l) => fieldIn(obj.key, price, l).label), was: null, now: shown(db, obj.key, price, rec.values.price) })
  const name = rec !== null ? titleOf(db, c.object, c.id) : c.object === MOVE ? titleOf(db, VARIANT, c.values.variant) : [String(c.values[obj.title] ?? obj.label), home === null ? null : productOf(db, home)?.values.title].filter((x) => !blank(x)).join(', ')
  return { name, record: home, facts }
}

const TITLES = {
  price: [{ en: 'Lower the price of', fr: 'Baisser le prix de' }, { en: 'Lower prices', fr: 'Baisser des prix' }],
  stock: [{ en: 'Correct the stock of', fr: 'Corriger le stock de' }, { en: 'Correct stocks', fr: 'Corriger des stocks' }],
  sale: [{ en: 'Put on sale:', fr: 'Mettre en vente :' }, { en: 'Put products on sale', fr: 'Mettre des produits en vente' }],
  create: [{ en: 'Add:', fr: 'Ajouter :' }, { en: 'Add records', fr: 'Ajouter des fiches' }],
  update: [{ en: 'Change:', fr: 'Modifier :' }, { en: 'Change records', fr: 'Modifier des fiches' }],
  delete: [{ en: 'Delete:', fr: 'Supprimer :' }, { en: 'Delete records', fr: 'Supprimer des fiches' }],
  restore: [{ en: 'Bring back:', fr: 'Rétablir :' }, { en: 'Bring records back', fr: 'Rétablir des fiches' }],
  remove: [{ en: 'Take away:', fr: 'Retirer :' }, { en: 'Take products away', fr: 'Retirer des produits' }],
}
const said = (text, n) => both((l) => text[l].replace('{n}', String(n)))
/** Which words say it: those of the rule, or of the gesture itself when it waits because of somebody's rights. */
const titleOfChange = (c) => (c.op === 'supply' ? [ACT_WORDS[c.about.op], ACT_WORDS[c.about.op]] : TITLES[c.rule !== 'rights' && c.rule !== 'rule' ? c.rule : TITLES[c.op] === undefined ? 'stock' : c.op])
const WHY = {
  rights: () => ({ en: 'their rights ask for an approval.', fr: 'leurs droits demandent un accord.' }),
  price: (r) => said({ en: 'a price goes down by {n}% or more.', fr: 'un prix baisse de {n} % ou plus.' }, r.price),
  stock: (r) => said({ en: 'the stock moves by {n} units or more.', fr: 'le stock change de {n} unités ou plus.' }, r.stock),
  sale: () => ({ en: 'a product is put on sale.', fr: 'un produit est mis en vente.' }),
  remove: () => ({ en: 'a product on sale is taken away.', fr: 'un produit est retiré de la vente.' }),
}

// ── the changes that wait ────────────────────────────────────────────────────────────────────────────────────

/**
 * `{ service, file, access?, now?, seam? }`: `file` keeps the rules and what waits. `seam()` is the register of the common thread; while no thread is there to ask in, a change a rule meets is
 * refused, with what to tell the person.
 */
export function makeHeld ({ service, file, access = null, now = () => Date.now(), seam = () => globalThis[HOLD_SEAM], rules = null, heard = () => {} }) {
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

  /**
   * One call of an agent, or of a person at the page (`by`): `take(change)` says null (go on), `{ held: true }` or a refusal; `close()` puts what was held to whoever may answer, as one
   * request. `db` is the app as the one who asks sees it; what the rules look at and what the request says is read in the app itself.
   */
  const call = (db, sign, reason, by = BY) => {
    const changes = []
    const objects = new Set()
    const theirs = db
    const why = typeof reason === 'string' ? reason : undefined
    return {
      take (change) {
        const said = rightsOn(theirs, change, { ...sign, reason: why }, by)
        if (said !== null && said.ok === false) return { error: said.code, detail: said.message }
        if (theirs.published === true) return null
        const db = theirs.limited === true ? service.byId(theirs.info().id).db : theirs
        const own = by === BY && hasRules(db) ? askedBy(db, change, now(), { ...sign, reason: why }, by) : null
        const rule = own?.rule ?? (by === BY && !hasRules(db) && stockTables(db) !== null ? ruleOf(db, change, load().rules, now()) : null) ?? (said?.asks ? 'rights' : null)
        if (rule === null) return null
        const r = rehearse(db, change, { ...sign, reason: why }, by)
        if (r === null || !r.ok) return r === null || rule !== 'rights' ? null : { error: r.code, detail: r.message } // it would be refused anyway: the ordinary way says why
        for (const o of said?.objects ?? [change.object ?? MOVE]) objects.add(o)
        if (!thread()) return { error: 'needs_person', detail: rule === 'rights' ? 'this needs an approval, and there is nowhere to ask for it here' : 'only the person may do this (' + (own === null ? WHY[rule](load().rules).en.slice(0, -1) : 'their rule: ' + own.phrase) + '): ask them to do it on the ' + (stockTables(db) !== null && rule !== 'rule' ? 'Products' : 'app\'s') + ' screen' }
        const { stock, ...facts } = describe(db, change)
        if (rule === 'rights') facts.module = tableIn(db, change.object ?? MOVE)
        const prev = change.op === 'update' ? Object.fromEntries(Object.keys(change.values).map((k) => [k, db.get(change.object, change.id).values[k] ?? null])) : undefined
        if (own !== null) { facts.ruleId = own.id; facts.phrase = own.phrase; facts.module = facts.module ?? (stockTables(db) !== null && [PRODUCT, VARIANT, MOVE, PROMO].includes(change.object ?? MOVE) ? undefined : tableIn(db, change.object)) }
        changes.push({ ...change, rule, ...facts, ...(prev === undefined ? {} : { prev }), ...(change.op === 'count' ? { stock } : {}), ...(change.op === 'supply' ? { gist: gist(db, change) } : {}) })
        return { held: true }
      },
      /** `{}` when nothing waits, `{ waiting: { id, changes, until } }`, or `{ waitingError }`. */
      close () {
        if (changes.length === 0) return {}
        const db_ = db.info().id
        const print = JSON.stringify([db_, sign.person?.id, by, changes.map(({ op, object, id, values, about, quantity }) => [op, object, id, values, about, quantity])])
        const items = waiting()
        // the same request asked again is the one already waiting
        let item = items.find((i) => i.print === print)
        if (item === undefined) {
          if (items.length >= HELD_MAX) return { waitingError: 'too many changes already wait for the person: nothing was asked' }
          item = { id: randomUUID(), db: db_, print, changes, by, objects: [...objects], sign: { ...sign, reason: why }, at: now(), until: now() + HELD_MS }
          try { save({ ...load(), items: [...items, item] }) } catch (e) { return { waitingError: 'the request could not be kept: nothing was changed' } }
          try { heard(item) } catch (e) { /* what listens never breaks a request */ }
        }
        return { waiting: { id: item.id, changes: changes.length, until: new Date(item.until).toISOString() } }
      },
    }
  }

  const drop = (id) => save({ ...load(), items: waiting().filter((i) => i.id !== id) })

  /** Does the row still say what the person was shown? */
  const moved = (db, c) => {
    if (c.op === 'count') return (db.get(VARIANT, c.about.variant ?? onlyVariant(db, c.about.product)) === null ? null : stockAt(db, c.about, c.about.variant ?? onlyVariant(db, c.about.product)) ?? null) !== c.stock
    if (c.op === 'supply') return gist(db, c) !== c.gist
    if (c.op !== 'update') return false
    const rec = db.get(c.object, c.id)
    return rec === null || Object.keys(c.prev).some((k) => !sameJson(rec.values[k] ?? null, c.prev[k]))
  }

  /** An old request says no table: it is about the products. */
  const mayAnswer = (person, i) => access === null || access.mayApprove(person, i.db, i.objects ?? [PRODUCT])

  /** What the thread reads and answers (kybernos-cloud/approvals-thread.mjs says what a source is). */
  const source = {
    name: 'products',
    /** Every request, or with `viewer` those this person may answer. */
    list: ({ viewer } = {}) => ({
      ok: true,
      items: waiting().filter((i) => viewer === undefined || mayAnswer(viewer.person, i)).map((i) => {
        const [first] = i.changes
        const one = i.changes.length === 1
        const why = [...new Map(i.changes.map((c) => [c.ruleId ?? c.rule, c])).values()].map((c) => (c.phrase === undefined ? WHY[c.rule](load().rules) : { en: 'your rule: “' + c.phrase + '”', fr: 'ta règle : « ' + c.phrase + ' »' }))
        const [alone, many] = titleOfChange(first)
        return {
          id: i.id, db: i.db, objects: i.objects ?? [PRODUCT], records: [...new Set(i.changes.flatMap((c) => [c.id, c.record]).filter((r) => typeof r === 'string'))], module: first.module === undefined ? { en: 'Products', fr: 'Produits' } : typeof first.module === 'string' ? same(first.module) : first.module, kind: first.rule, title: one ? both((l) => alone[l] + ' ' + first.name) : many,
          agent: i.sign.agent?.name ?? i.sign.agent?.id ?? null, person: i.sign.person?.name ?? access?.nameOf(i.sign.person?.id) ?? null, via: i.sign.via ?? null, session: i.sign.chat ?? null, reason: i.sign.reason ?? null,
          facts: i.changes.flatMap((c) => c.facts.map((f) => (one ? f : { ...f, label: both((l) => c.name + ', ' + f.label[l]) }))),
          why: both((l) => why.map((w) => w[l]).join(' ')), rules: [...new Set(i.changes.map((c) => c.ruleId).filter((x) => x !== undefined))],
          at: i.at, expiresAt: i.until, turn: false,
        }
      }),
    }),
    /** What was answered names records: once there are rights, it is an administrator's to read. */
    remembers: ({ person }) => access === null || access.isAdmin(person),
    /** `{ id, decision: allowed | denied, by }`: approved, everything the request holds is made, or none of it. */
    decide ({ id, decision, by }) {
      const item = waiting().find((i) => i.id === id)
      if (item === undefined) return { ok: false, error: 'late' }
      if (!mayAnswer(by, item)) return { ok: false, error: 'forbidden' }
      if (decision !== 'allowed') { drop(id); return { ok: true } }
      const t = service.byId(item.db)
      if (!t.ok || t.db.published === true) { drop(id); return { ok: false, error: 'changed' } }
      const sign = { ...item.sign, approval: item.id, approver: by }
      const r = t.db.together(() => {
        if (item.changes.some((c) => moved(t.db, c))) return no('changed', 'the row has changed since')
        for (const c of item.changes) { const done = make(t.db, c, sign, item.by ?? BY); if (!done.ok) return done }
        return { ok: true }
      })
      // answered once, whatever came of it: what the person was shown is no longer there to approve
      drop(id)
      return r.ok ? { ok: true } : { ok: false, error: r.code === 'changed' ? 'changed' : 'refused' }
    },
    rules: {
      view: () => ({ ...(rules?.four() ?? load().rules) }),
      set (given, by) {
        if (access !== null && !access.isAdmin(by)) throw new Error('only an administrator sets the rules')
        const next = normalizeRules({ ...(rules?.four() ?? load().rules), ...(isPlain(given) ? given : {}) })
        rules?.setFour(next, by)
        save({ ...load(), rules: next, items: waiting() })
        return { ...next }
      },
    },
  }
  /** What this file keeps of the four, for the base that takes them over. */
  return { call, source, kept: () => ({ ...load().rules }) }
}

/** The register of the common thread, made by whichever of the two bundles comes first; `open` is true while a thread is there to ask in. */
export function joinThread (source) {
  const reg = globalThis[HOLD_SEAM] ??= { version: 1, open: false, sources: new Map() }
  reg.sources.set(source.name, source)
  return () => { if (reg.sources.get(source.name) === source) reg.sources.delete(source.name) }
}
