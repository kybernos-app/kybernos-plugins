// Sample data: one click fills a module with made-up rows, so that a person sees what it does before typing anything; another one takes them all out again. Pure, over the store's own calls.
//
//   samplesOf(db)                                    `{ <module>: rows }`, what is there now, for the page
//   loadSample(db, { id, snapshot, today? })         `{ ok: true, id, rows }`, all of them or none
//   eraseSample(db, { id, by, snapshot, needed? })   `{ ok: true, id, rows, kept }`; `kept`: `[{ object, id, title }]`, the samples a real row still needs (`needed`: the ids something outside the base needs)
//
// A sample row is known by its maker, `sample:<module>`, never by its words: a person may rename it, it stays a sample, and nothing a person made can be taken for one.
// What several modules show together (the same customers, the same products) is a kit, `sample:kit-contacts`…: it goes in with the first module that needs it, and out with the last one.
// The rows are written as they are, without the gestures of the modules: no number is taken in a real series, no message leaves, no rule is stopped or started (rule-check.mjs `hostWriter`).
// samples/*.mjs holds the rows: `(x) => [[object, ref, values], …]`, where « @ref » in a link is a row written before. A table, a field or an option this base does not have is left out.

import { plusDays } from '../core/supply.mjs'
import { findObject } from '../store/catalog.mjs'
import { isSample } from './rule-check.mjs'
import { languageOfDb } from './engine.mjs'
import { FINANCE, KEEPER, refresh } from './finance.mjs'
import { hereToday } from './supply.mjs'
import { kits } from './samples/kits.mjs'
import { goods } from './samples/goods.mjs'
import { money } from './samples/money.mjs'
import { team } from './samples/team.mjs'
import { work } from './samples/work.mjs'
import { web } from './samples/web.mjs'

/** The rows of each language; what a module needs is the same in both. */
const ROWS = Object.fromEntries(['fr', 'en'].map((l) => [l, { modules: { ...work(l), ...web(l), ...team(l), ...goods(l), ...money(l) }, kits: kits(l) }]))
const MODULES = ROWS.en.modules, MONEY = money('en')
/** The modules that have sample data. */
export const SAMPLED = Object.freeze(Object.keys(MODULES))
const MAKER = 'sample:'
/** The maker of a kit: a kit may have the name of a module. */
const kitOf = (k) => MAKER + 'kit-' + k
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
const linksOf = (obj, values) => obj.fields.filter((f) => f.type === 'relation').flatMap((f) => [].concat(values[f.key] ?? []).map((id) => [f, id]))
const activeIn = (db, id) => db.modules().some((m) => m.id === id && m.state === 'active')

/** How many sample rows each module has here; the kits are not modules, so they are not told. */
export const samplesOf = (db) => Object.fromEntries(Object.entries(db.samples()).map(([k, n]) => [k.slice(MAKER.length), n]).filter(([k]) => Object.hasOwn(MODULES, k)))

/** Money that is real: sample invoices beside it would change its VAT and what is owed. */
function realMoney (db) {
  if (!activeIn(db, FINANCE)) return false
  return Object.keys(KEEPER).filter((k) => !['own_company', 'tax'].includes(k)).some((k) => findObject(db.objects(), k) !== undefined &&
    db.list(k).some((r) => !isSample(r.created.by) && !(k === 'invoice' && r.values.status === 'draft') && !(k === 'period' && r.values.status !== 'closed')))
}

/** What a list of rows is written with: the words of the base, the days counted from today, and what the base already holds. */
function kit (db, today) {
  const fr = languageOfDb(db) === 'fr'
  return {
    fr,
    today,
    day: (n) => plusDays(today, n),
    /** A moment as the screens write it, « 2027-01-31 09:30 », and the same one for a machine. */
    at: (n, time) => plusDays(today, n) + ' ' + time,
    iso: (n, time) => new Date(plusDays(today, n) + 'T' + time + ':00').toISOString(),
    /** A row that is already there: its id, or undefined. */
    find: (object, ok) => (findObject(db.objects(), object) === undefined ? undefined : db.list(object).find((r) => ok(r.values))?.id),
  }
}

/** The values this base takes: links followed, what it has no place for left out (`left` says it, for the tests). */
function fitted (obj, values, refs, left) {
  const out = {}
  for (const [key, given] of Object.entries(values)) {
    const f = obj.fields.find((x) => x.key === key)
    const drop = (why) => left?.push(obj.key + '.' + key + ': ' + why)
    if (blank(given)) continue
    if (f === undefined) { drop('no such field'); continue }
    if (f.total !== undefined) continue
    let v = given
    if (f.type === 'relation') {
      const ids = [].concat(given).map((x) => (String(x).startsWith('@') ? refs.get(f.to + x) : x)).filter((x) => x !== undefined)
      if (ids.length === 0) { drop('no row ' + given); continue }
      v = f.many ? ids : ids[0]
    } else if (f.type === 'choice' || f.type === 'multichoice') {
      const keys = (f.options ?? []).map((o) => o.key)
      const ok = [].concat(given).filter((x) => keys.includes(x))
      if (ok.length < [].concat(given).length) drop('no option ' + given)
      if (ok.length === 0) continue
      v = f.type === 'choice' ? ok[0] : ok
    }
    out[key] = v
  }
  return out
}

class Stopped extends Error { constructor (r) { super(r.message); this.answer = r } }
const must = (r) => { if (!r.ok) throw new Stopped(no(r.code ?? 'failed', r.message + (r.errors?.[0] === undefined ? '' : ': ' + r.errors[0].path + ' ' + r.errors[0].message))); return r }

export function loadSample (db, { id, snapshot, today = hereToday(), left }) {
  if (!Object.hasOwn(MODULES, id)) return no('no_sample', 'this module has no sample data')
  if (!activeIn(db, id)) return no('no_module', 'this module is not on in this app')
  if (samplesOf(db)[id] > 0) return no('sample_there', 'the sample data is already there')
  if (Object.hasOwn(MONEY, id) && realMoney(db)) return no('real_money', 'there are real invoices, payments or expenses here: made-up ones would change the VAT and what is owed')
  if (typeof snapshot === 'function') snapshot('before-sample')
  const x = kit(db, today)
  const refs = new Map()
  let rows = 0
  const put = (maker, list) => {
    const known = new Map() // the rows this maker made before: a kit another module brought
    for (const [object, ref, values] of list) {
      const obj = findObject(db.objects(), object)
      if (obj === undefined) continue
      if (!known.has(object)) known.set(object, db.list(object).filter((r) => r.created.by === maker))
      const mine = fitted(obj, values, refs, left)
      const there = known.get(object).find((r) => r.values[obj.title] === mine[obj.title] && linksOf(obj, mine).every(([f, to]) => [].concat(r.values[f.key] ?? []).includes(to) || blank(r.values[f.key])))
      if (there !== undefined) {
        if (ref !== null) refs.set(object + '@' + ref, there.id)
        // a module turned on since has fields of its own on it
        const more = obj.log === true ? {} : Object.fromEntries(Object.entries(mine).filter(([k]) => blank(there.values[k])))
        if (Object.keys(more).length > 0) must(db.update(object, there.id, more, maker))
        known.set(object, known.get(object).filter((r) => r !== there))
        continue
      }
      const made = must(db.create(object, mine, maker)).record
      if (ref !== null) refs.set(object + '@' + ref, made.id)
      rows += 1
    }
  }
  try {
    return db.together(() => {
      const { modules, kits: shared } = ROWS[x.fr ? 'fr' : 'en'], { needs, rows: own } = modules[id]
      for (const k of needs) put(kitOf(k), shared[k].rows(x))
      put(MAKER + id, own(x))
      // what is owed and the states that follow from the payments are worked out, like for any invoice
      for (const k of ['invoice', 'supplier_invoice', 'expense']) if (activeIn(db, KEEPER[k])) for (const r of db.list(k)) if (isSample(r.created.by)) must(refresh(db, k, r.id, r.created.by))
      return { ok: true, id, rows }
    })
  } catch (e) { if (e instanceof Stopped) return e.answer; throw e }
}

/** The rows that are only a part of another one, by the link that says of which: they go with it, whoever added them. A ticket of the till is never one: nothing takes it out. */
const PART = Object.freeze({
  order_line: ['order'], stock_move: ['product', 'variant'], product_variant: ['product'], product_combo: ['combo'], product_promo: ['product', 'variant'], invoice_line: ['invoice'], supplier_invoice_line: ['bill'], payment_part: ['payment'],
  purchase_line: ['order'], receipt: ['order'], receipt_line: ['receipt'], transfer_line: ['transfer'], count_line: ['count'], bom_line: ['bom'], bom_step: ['bom'], production_step: ['production'], production_run: ['production'], run_use: ['run'],
  form_question: ['form'], quiz_question: ['course'], lesson: ['course'], enrolment: ['course'], attendee: ['event'], leave_move: ['time_off', 'staff'], vehicle_driver: ['vehicle'], test_result: ['run'], resource_event: ['resource'],
})

export function eraseSample (db, { id, by = 'person', snapshot, needed = [] }) {
  if (!Object.hasOwn(MODULES, id)) return no('no_sample', 'this module has no sample data')
  const there = db.samples()
  if (!(there[MAKER + id] > 0)) return no('sample_gone', 'there is no sample data here')
  const others = SAMPLED.filter((m) => m !== id && there[MAKER + m] > 0)
  const makers = new Set([MAKER + id, ...Object.keys(ROWS.en.kits).filter((k) => !others.some((m) => MODULES[m].needs.includes(k))).map(kitOf)])
  const objects = db.objects({ all: true })
  const rows = objects.flatMap((obj) => db.list(obj.key, { deleted: 'all' }).map((rec) => ({ obj, rec })))
  const at = new Map(rows.map((r) => [r.rec.id, r]))
  const going = new Set(rows.filter((r) => makers.has(r.rec.created.by)).map((r) => r.rec.id))
  const partOf = ({ obj, rec }) => (PART[obj.key] ?? []).flatMap((k) => [].concat(rec.values[k] ?? []))
  const parts = rows.filter((r) => Object.hasOwn(PART, r.obj.key))
  for (let more = true; more;) { more = false; for (const r of parts) if (!going.has(r.rec.id) && partOf(r).some((x) => going.has(x))) { going.add(r.rec.id); more = true } }
  // what a row that stays needs stays too, whole: what it points at, and its parts. A move of stock that comes from a sample order leaves with it: it would hold the order, then its customer
  const passing = (p) => p.obj.key === 'stock_move' && linksOf(p.obj, p.rec.values).some(([f, to]) => !['product', 'variant', 'warehouse', 'lot'].includes(f.key) && going.has(to))
  const staying = rows.filter((r) => !going.has(r.rec.id) && r.rec.deleted === null)
  const kept = []
  for (const x of needed) if (going.delete(x)) { kept.push(at.get(x)); staying.push(at.get(x)) }
  while (staying.length > 0) {
    const r = staying.pop()
    const wanted = [...linksOf(r.obj, r.rec.values).map(([, to]) => to), ...(kept.includes(r) ? parts.filter((p) => partOf(p).includes(r.rec.id) && !passing(p)).map((p) => p.rec.id) : [])]
    for (const to of wanted) if (going.delete(to)) { const k = at.get(to); kept.push(k); staying.push(k) }
  }
  if (typeof snapshot === 'function') snapshot('before-sample-out')
  const r = db.eraseSamples([...going].map((x) => ({ object: at.get(x).obj.key, id: x })), by)
  if (!r.ok) return r
  return { ok: true, id, rows: r.records, kept: kept.filter((k) => !Object.hasOwn(PART, k.obj.key)).map((k) => ({ object: k.obj.key, id: k.rec.id, title: String(k.rec.values[k.obj.title] ?? '') })) }
}
