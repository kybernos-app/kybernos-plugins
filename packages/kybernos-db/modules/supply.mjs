// The places, the lots and the lines of Purchases, Inventory, Manufacturing, Quality, Maintenance and the till (supply.json and the modules that need it): what a row of them must hold, whoever
// writes it. The gestures that change several of them at once (send, receive, declare, sell…) are in supply-acts.mjs.
//
// These are the ways in for whoever writes rows of any table: the same calls as stock.mjs, which they carry on to; orders.mjs is built on them.
//
//   a line names a product and its VARIANT: the only one is filled in, several must be told apart, and an empty title takes the name of the product
//   a state that moves goods is changed by its gesture only (GUARDED), so « Received » cannot be typed without a receipt. The journals (LOGS) are written by the gestures alone
//   what somebody relies on does not change under them: the lines of an order that was sent, of a bill of materials that is in use, of a count that was applied
//   a parent takes its lines with it when it is deleted, and brings them back; one that already moved goods stays
//
// `readSupply(db, today)` is core/supply.mjs on this base. Nothing here knows of modules being installed (shipped.mjs).

import { nextNumber, plusDays, supplyOf } from '../core/supply.mjs'
import { languageOfDb } from './engine.mjs'
import * as stock from './stock.mjs'

export * from './stock.mjs'

const { MOVE, PRODUCT, VARIANT, DEFAULT_VARIANT } = stock
export const SUPPLY = 'supply'
export const PLACE = 'warehouse'
export const LOT = 'stock_lot'
/** The module that owns each table: a table of the same name somebody made is left alone. */
export const HOLDER = Object.freeze({
  warehouse: SUPPLY, stock_lot: SUPPLY, work_center: 'workshop',
  stock_transfer: 'inventory', transfer_line: 'inventory', stock_count: 'inventory', count_line: 'inventory',
  purchase_order: 'purchases', purchase_line: 'purchases', receipt: 'purchases', receipt_line: 'purchases', product_supplier: 'purchases',
  bom: 'manufacturing', bom_line: 'manufacturing', bom_step: 'manufacturing', production: 'manufacturing', production_step: 'manufacturing', production_run: 'manufacturing', run_use: 'manufacturing',
  quality_point: 'quality', quality_check: 'quality', quality_issue: 'quality',
  equipment: 'maintenance', care_plan: 'maintenance', care_job: 'maintenance',
  till_session: 'pos', till_sale: 'pos', till_line: 'pos', till_payment: 'pos', till_cash: 'pos',
})
/** Lines that are never changed nor deleted (the store refuses it), and that only a gesture writes. */
export const LOGS = Object.freeze(['receipt', 'receipt_line', 'production_run', 'run_use', 'till_sale', 'till_line', 'till_payment', 'till_cash'])
/** The state each record starts in. */
const FIRST = Object.freeze({
  warehouse: { kind: 'store' }, stock_lot: { status: 'free' }, stock_transfer: { status: 'draft' }, stock_count: { status: 'draft', blind: true }, purchase_order: { status: 'draft' }, purchase_line: { quantity: 1, pack: 1 },
  bom: { status: 'draft', quantity: 1 }, bom_line: { quantity: 1 }, production: { status: 'draft' }, production_step: { status: 'todo' }, quality_point: { moment: 'free', type: 'yes' }, quality_check: { status: 'todo' },
  quality_issue: { status: 'open' }, care_plan: { unit: 'days' }, care_job: { kind: 'care', status: 'todo' }, work_center: { hours: 7, opens: '08:00', days: ['mon', 'tue', 'wed', 'thu', 'fri'] },
})
/** What only a gesture writes. */
const GUARDED = Object.freeze({
  purchase_order: ['status', 'value'], purchase_line: ['dropped'], stock_transfer: ['status', 'got_on'], transfer_line: ['got'], stock_count: ['status', 'gap'], count_line: ['seen', 'counted_at'], bom: ['status'], production: ['status'],
  production_step: ['status', 'spent', 'since'], quality_check: ['status'], quality_issue: ['status', 'decision'], care_job: ['status', 'stopped', 'back'], till_session: null,
})
/** States a new record may already have: a file of past orders is imported as it was, and moves nothing. */
const PAST = Object.freeze({ purchase_order: ['closed', 'cancelled'], production: ['done', 'cancelled'], quality_check: ['ok', 'ko'], quality_issue: ['done'], care_job: ['done'] })
/** The tables whose rows name a product; `loose`: about the whole product when no variant is said. */
const NAMED = Object.freeze({ stock_lot: {}, transfer_line: {}, count_line: {}, purchase_line: { any: true }, product_supplier: { any: true }, bom: {}, bom_line: {}, production: {}, quality_point: { loose: true }, quality_check: { loose: true }, quality_issue: { loose: true } })
/** The lines each record takes with it: `[table, field]`. */
const CHILDREN = Object.freeze({ purchase_order: [['purchase_line', 'order']], stock_transfer: [['transfer_line', 'transfer']], stock_count: [['count_line', 'count']], bom: [['bom_line', 'bom'], ['bom_step', 'bom']], production: [['production_step', 'production']], equipment: [['care_plan', 'equipment'], ['care_job', 'equipment']] })
/** The parent of a line, and the states in which its lines can change. */
const OPEN = Object.freeze({ purchase_line: ['order', 'purchase_order', ['draft', 'asked']], transfer_line: ['transfer', 'stock_transfer', ['draft']], count_line: ['count', 'stock_count', ['draft', 'doing']], bom_line: ['bom', 'bom', ['draft']], bom_step: ['bom', 'bom', ['draft']] })
const SERIES = Object.freeze({ purchase_order: { fr: 'BC-', en: 'PO-' }, receipt: { fr: 'REC-', en: 'RCV-' }, stock_transfer: { fr: 'TR-', en: 'TR-' }, production: { fr: 'OF-', en: 'WO-' } })

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const blank = (v) => v === undefined || v === null || v === ''
export const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
export const live = (db, object, id) => { const r = blank(id) || !has(db, object) ? null : db.get(object, id); return r === null || r.deleted !== null ? null : r }
export const has = (db, object) => db.objects().some((o) => o.key === object)
/** The table is there and it is the module's. */
export const watched = (db, object) => Object.hasOwn(HOLDER, object) && db.published !== true && db.modules().some((m) => m.id === HOLDER[object] && m.state === 'active' && m.objects.includes(object))
/** `undoes` names one change: only the row it is about carries it. */
export const following = (sign) => { if (!plain(sign)) return sign; const { undoes, ...rest } = sign; return rest }
export const hereToday = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

/** The tables of the base the way core/supply.mjs reads them, each read once. */
export function tablesOf (db) {
  const known = new Map()
  return (key) => {
    if (!known.has(key)) known.set(key, has(db, key) ? db.list(key).map((r) => ({ ...r.values, id: r.id, at: Date.parse(r.created.at) })) : [])
    return known.get(key)
  }
}
export const readSupply = (db, today = hereToday()) => supplyOf(tablesOf(db), { today })

/** The next number of a table, a deleted record keeping its own. */
export const numberFor = (db, object) => { const s = SERIES[object]; const lang = languageOfDb(db); return nextNumber(db.list(object, { deleted: 'all' }).map((r) => r.values.title), s[lang] ?? s.en) }

// ── a movement ───────────────────────────────────────────────────────────────────────────────────────────────

const round = (n) => { const r = Math.round(n * 1e6) / 1e6; return r === 0 ? 0 : r }
/** One movement of a variant in a place. `{ ok, record }`. */
export const moveOne = (db, { variant, quantity, kind, reason, place, lot, cost, document, order, date = hereToday() }, by, sign) => db.create(MOVE, {
  reason, kind, quantity: round(quantity), variant, product: db.get(VARIANT, variant).values.product, warehouse: place ?? null, lot: lot ?? null, date,
  ...(blank(cost) ? {} : { cost }), ...(blank(document) ? {} : { document }), ...(blank(order) ? {} : { order }),
}, by, sign)

/**
 * What an order of a customer takes (`quantity` under zero) or gives back. It leaves from the main place, the lot that expires first going first; what is not there leaves without a lot, so the
 * stock says what is missing. It comes back where it was taken. `taken`: the movements already made for this order and this variant.
 */
export function moveForOrder (db, about, taken, by, sign) {
  if (!watched(db, PLACE)) return db.create(MOVE, about, by, sign)
  const { variant, quantity, ...rest } = about
  const S = readSupply(db)
  const main = S.main()
  let left = Math.abs(quantity)
  const write = (place, lot, q) => moveOne(db, { ...rest, variant, quantity: q, place, lot }, by, sign)
  if (quantity < 0) {
    for (const x of S.pick(variant, left, main).out) { const r = write(x.place, x.lot, -x.q); if (!r.ok) return r; left = round(left - x.q) }
    return left > 0 ? write(main, null, -left) : { ok: true }
  }
  const cells = new Map()
  for (const m of taken) { const k = (m.values.warehouse ?? '') + '|' + (m.values.lot ?? ''); cells.set(k, round((cells.get(k) ?? 0) - m.values.quantity)) }
  for (const [k, q] of [...cells].reverse()) {
    if (q <= 0 || left <= 0) continue
    const [place, lot] = k.split('|')
    const n = Math.min(q, left)
    const r = write(place || null, lot || null, n)
    if (!r.ok) return r
    left = round(left - n)
  }
  return left > 0 ? write(main, null, left) : { ok: true }
}

/** The place and the lot a count or an adjustment is about: those said, or the only ones where the variant is. */
function cellFor (db, S, variant, { warehouse, lot }) {
  if (!blank(warehouse) && live(db, PLACE, warehouse) === null) return no('missing', 'no such location')
  if (!blank(lot) && live(db, LOT, lot)?.values.variant !== variant) return no('wrong_lot', 'this lot is not one of this product')
  const cells = S.cellsOf(variant, { place: warehouse, ...(blank(lot) ? {} : { lot }) }).filter((c) => c.q !== 0)
  if (cells.length > 1) return no('which_place', 'this product is in several places or lots: say which one', { cells: cells.map((c) => ({ warehouse: c.place, place: S.get(PLACE, c.place)?.title ?? null, lot: c.lot, lot_title: S.get(LOT, c.lot)?.title ?? null, quantity: c.q })) })
  const at = cells[0] ?? { place: warehouse || S.main(), lot: lot || null, q: 0 }
  return { ok: true, ...at }
}
const oneVariant = (db, { product, variant }) => {
  if (!blank(variant)) return { ok: true, id: variant }
  if (live(db, PRODUCT, product) === null) return no('missing', 'no such product')
  const ids = variantsOf(db, product)
  return ids.length > 1 ? tooMany(db, ids) : { ok: true, id: ids[0] ?? null }
}
const corrected = (go) => (db, about, by, sign) => {
  if (!watched(db, PLACE) || !plain(about)) return go(db, about, by, sign)
  const { warehouse, lot, ...rest } = about
  return db.together(() => {
    const v = oneVariant(db, about)
    if (!v.ok) return v
    // never counted, or a product that has no stock: the ordinary way says so
    if (v.id === null || live(db, VARIANT, v.id) === null) return go(db, rest, by, sign)
    const S = readSupply(db)
    const cell = cellFor(db, S, v.id, about)
    // counted as a whole, and it is right: there is nothing to put in one place rather than another
    if (!cell.ok) return cell
    return go(db, { ...rest, at: { warehouse: cell.place, lot: cell.lot, quantity: cell.q, date: hereToday() } }, by, sign)
  })
}
/** The same as in stock.mjs, for one place and one lot. */
export const countStock = corrected(stock.countStock)
export const adjustStock = corrected(stock.adjustStock)

// ── what a row must hold ─────────────────────────────────────────────────────────────────────────────────────

const variantsOf = (db, product) => db.backlinks(PRODUCT, product, { limit: 200 }).find((g) => g.object === VARIANT && g.field === 'product')?.ids ?? []
const tooMany = (db, ids) => no('which_variant', 'this product has several variants: say which one', { variants: ids.map((id) => ({ id, title: db.get(VARIANT, id).values.title })) })
export const nameOf = (db, variant) => { const v = db.get(VARIANT, variant).values; const p = db.get(PRODUCT, v.product).values.title; return blank(v.title) || v.title === DEFAULT_VARIANT ? p : p + ', ' + v.title }

/** The product and the variant of a row, one from the other. `was`: the row before, so a change of product forgets the variant of the first one. */
function named (db, object, v, changes, was, by, sign) {
  const { loose = false, any = false } = NAMED[object]
  const out = {}
  if (was !== null && 'product' in changes && !('variant' in changes) && changes.product !== was.product) v.variant = null
  if (!blank(v.variant)) {
    const variant = live(db, VARIANT, v.variant)
    if (variant === null) return no('missing', 'no such variant')
    if (!blank(v.product) && v.product !== variant.values.product && ('product' in changes || !('variant' in changes))) return no('wrong_variant', 'the variant is not one of this product')
    out.product = variant.values.product
  } else if (!blank(v.product)) {
    const ids = variantsOf(db, v.product)
    if (ids.length > 1 && !loose) return tooMany(db, ids)
    if (ids.length === 0 && !loose) { const made = db.create(VARIANT, { title: DEFAULT_VARIANT, product: v.product }, by, following(sign)); if (!made.ok) return made; ids.push(made.record.id) }
    out.variant = ids.length === 1 ? ids[0] : null
  } else return loose ? { ok: true, out } : no('no_product', 'say which product this is about')
  const product = live(db, PRODUCT, out.product ?? v.product)
  if (product === null) return no('missing', 'no such product')
  if (!any && stock.typeOf(product.values) !== 'goods') return no('no_stock_type', 'a service or a combo has no stock: choose the products it is made of')
  if (blank(v.title) || (was !== null && 'product' in changes && !('title' in changes) && changes.product !== was.product)) out.title = blank(out.variant ?? v.variant) ? product.values.title : nameOf(db, out.variant ?? v.variant)
  return { ok: true, out }
}

/** The changes made right: `{ ok: true, changes }`, or the refusal. `was` is the values before, null for a new row. */
function settled (db, object, id, was, given, by, sign) {
  if (LOGS.includes(object) || GUARDED[object] === null) return no('by_gesture', 'these lines are written by the app when something happens: receive, declare or sell instead')
  const guarded = GUARDED[object] ?? []
  const changes = { ...given }
  for (const k of guarded) {
    if (!(k in changes)) continue
    const first = FIRST[object]?.[k] ?? null
    const same = was === null ? blank(changes[k]) || changes[k] === first || (k === 'status' && PAST[object]?.includes(changes[k])) || (k !== 'status' && PAST[object]?.includes(given.status)) : (changes[k] ?? null) === (was[k] ?? null)
    if (!same) return no('by_gesture', '"' + k + '" is not typed: use the gesture that does it (send, receive, start, declare, decide…)', { field: k })
    if (was !== null) delete changes[k]
  }
  const first = was === null ? Object.fromEntries(Object.entries(FIRST[object] ?? {}).filter(([k]) => blank(changes[k]))) : {}
  const v = { ...was, ...first, ...changes }
  const out = { ...first, ...changes }
  const set = (more) => { Object.assign(out, more); Object.assign(v, more) }

  if (Object.hasOwn(OPEN, object)) {
    const [field, parent, states] = OPEN[object]
    for (const pid of new Set([...(was === null || blank(was[field]) ? [] : [was[field]]), v[field]])) {
      const p = live(db, parent, pid)
      if (p === null) return no('no_parent', 'this line belongs to nothing: say which ' + parent.replace('_', ' ') + ' it is for')
      const counts = object === 'count_line' && Object.keys(changes).every((k) => k === 'counted')
      // where a component goes in the drawing says nothing about what it takes: it can be set at any time
      const drawn = object === 'bom_line' && was !== null && Object.keys(changes).length > 0 && Object.keys(changes).every((k) => k === 'spot')
      if (!states.includes(p.values.status || states[0]) && !drawn && !(object === 'transfer_line' && Object.keys(changes).length === 0)) return no(parent === 'bom' ? 'bom_used' : 'sent', parent === 'bom' ? 'this version is in use: make a new version to change it' : counts ? 'this count was applied' : 'it was already sent: its lines do not change any more')
    }
  }
  // a check or an issue about a lot is about its product
  if (['quality_check', 'quality_issue'].includes(object) && !blank(v.lot) && blank(v.variant)) { const l = live(db, LOT, v.lot); if (l !== null) set({ product: l.values.product, variant: l.values.variant }) }
  if (Object.hasOwn(NAMED, object)) { const n = named(db, object, v, changes, was, by, sign); if (!n.ok) return n; set(n.out) }
  for (const k of ['quantity', 'pack', 'sent', 'counted', 'loss', 'setup', 'minutes', 'every', 'hours', 'rate']) if (typeof changes[k] === 'number' && changes[k] < 0) return no('invalid', '"' + k + '" is zero or more')

  switch (object) {
    case 'bom': {
      if (was !== null && (was.status ?? 'draft') !== 'draft' && ['product', 'variant', 'quantity', 'rest'].some((k) => k in changes && (changes[k] ?? null) !== (was[k] ?? null))) return no('bom_used', 'this version is in use: make a new version to change it')
      if (!(v.quantity > 0)) return no('invalid', 'a batch makes more than zero')
      if (was === null && blank(v.version)) set({ version: db.list('bom', { deleted: 'all' }).filter((b) => b.values.variant === v.variant).reduce((n, b) => Math.max(n, b.values.version ?? 1), 0) + 1 })
      break
    }
    case 'bom_line': if (live(db, 'bom', v.bom)?.values.variant === v.variant) return no('loop', 'a product cannot be one of its own components'); break
    case 'bom_step': if (was === null && blank(v.rank)) set({ rank: db.list('bom_step').filter((s) => s.values.bom === v.bom).reduce((n, s) => Math.max(n, s.values.rank ?? 0), 0) + 1 }); break
    case 'production': {
      if (was === null) {
        const past = PAST.production.includes(v.status)
        const S = readSupply(db)
        const bom = blank(v.bom) ? S.bomOf(v.variant) : S.get('bom', v.bom)
        if (bom === undefined && !past) return no('no_bom', 'this product has no active bill of materials: write one first')
        if (bom !== undefined && bom.variant !== v.variant) return no('wrong_bom', 'this bill of materials makes something else')
        if (blank(v.quantity)) set({ quantity: S.batchOf(bom ?? {}) })
        const today = hereToday()
        set({ bom: bom?.id ?? null, ...(blank(v.title) || v.title === nameOf(db, v.variant) ? { title: numberFor(db, object) } : {}), ...(blank(v.due) ? { due: plusDays(today, 7) } : {}), ...(blank(v.rank) ? { rank: S.T('production').reduce((n, o) => Math.max(n, o.rank ?? 0), 0) + 1 } : {}) })
      } else if (['product', 'variant', 'bom'].some((k) => k in changes && (changes[k] ?? null) !== (was[k] ?? null))) return no('fixed', 'a work order keeps its product and its bill of materials: make another one')
      if (!(v.quantity > 0)) return no('invalid', 'the quantity to make is more than zero')
      if (was !== null && 'quantity' in changes && changes.quantity !== was.quantity) {
        if (PAST.production.includes(was.status)) return no('finished', 'this work order is finished')
        if (changes.quantity < readSupply(db).madeOf(id)) return no('already_made', 'more were already made')
      }
      break
    }
    case 'purchase_order': {
      if (was === null && blank(v.title)) set({ title: numberFor(db, object) })
      if (was !== null && 'contact' in changes && changes.contact !== was.contact && !['draft', 'asked'].includes(was.status || 'draft')) return no('sent', 'it was already sent to this supplier')
      break
    }
    case 'purchase_line': {
      const S = readSupply(db)
      if (!(v.pack > 0)) set({ pack: 1 })
      // the price this supplier usually asks, when nobody says another one
      const usual = S.suppliersOf(v.variant).find((s) => s.contact === S.get('purchase_order', v.order)?.contact)
      if (usual !== undefined && blank(v.price) && (was === null || 'product' in changes || 'variant' in changes)) set({ price: usual.price ?? null, ...(blank(changes.pack) ? { pack: S.packOf(usual) } : {}) })
      break
    }
    case 'product_supplier': if (!(v.pack > 0)) set({ pack: 1 }); break
    case 'stock_transfer': {
      if (was === null && blank(v.title)) set({ title: numberFor(db, object) })
      if (was !== null && was.status !== 'draft' && ['from', 'dest'].some((k) => k in changes && changes[k] !== was[k])) return no('sent', 'this transfer already left')
      if (!blank(v.from) && v.from === v.dest) return no('same_place', 'a transfer goes from one place to another one')
      break
    }
    case 'transfer_line': if (!blank(v.lot) && live(db, LOT, v.lot)?.values.variant !== v.variant) return no('wrong_lot', 'this lot is not one of this product'); break
    case 'stock_count': {
      if (was === null && blank(v.warehouse)) set({ warehouse: readSupply(db).main() })
      if (was !== null && was.status === 'done' && 'warehouse' in changes && changes.warehouse !== was.warehouse) return no('sent', 'this count was applied')
      break
    }
    case 'count_line': {
      if (!blank(v.lot) && live(db, LOT, v.lot)?.values.variant !== v.variant) return no('wrong_lot', 'this lot is not one of this product')
      // the gap is taken with the stock at the moment of the count: what is sold after is not a loss
      if ('counted' in changes) set(blank(v.counted) ? { seen: null, counted_at: null } : { seen: readSupply(db).at(v.variant, live(db, 'stock_count', v.count).values.warehouse, blank(v.lot) ? null : v.lot), counted_at: new Date().toISOString() })
      break
    }
    case LOT: {
      if (db.list(LOT).some((l) => l.id !== id && l.values.variant === v.variant && String(l.values.title).trim().toLowerCase() === String(v.title).trim().toLowerCase())) return no('lot_twice', 'this product already has a lot with this number')
      if (was !== null && 'variant' in out && out.variant !== was.variant && db.list(MOVE).some((m) => m.values.lot === id)) return no('lot_used', 'this lot already has movements: it keeps its product')
      if (was !== null && out.status === 'free' && was.status !== 'free') {
        const wait = waitingChecks(db, id)
        if (wait.length > 0) return no('check_waits', 'a compulsory check still waits for this lot: ' + wait[0].values.title)
        if (!('why' in changes)) set({ why: null })
      }
      break
    }
    case 'quality_point': if (v.type === 'measure' && blank(v.min) && blank(v.max)) return no('no_bounds', 'a measure needs a lowest or a highest value'); break
    case 'care_plan': if (was === null && blank(v.last)) set({ last: hereToday() }); break
    case 'production_step': if ('pin' in changes && blank(changes.pin)) set({ pin_time: null }); break
    case 'care_job': if (was === null && blank(v.date)) set({ date: hereToday() }); break
    default:
  }
  return { ok: true, changes: out }
}
/** The compulsory checks of a lot that did not pass yet. */
export const waitingChecks = (db, lot) => (watched(db, 'quality_check') ? db.list('quality_check').filter((c) => c.values.lot === lot && c.values.status === 'todo' && live(db, 'quality_point', c.values.point)?.values.block === true) : [])

/** What follows a write: the total of an order, the only main place, the only preferred supplier, the steps of a work order. */
function after (db, object, rec, was, by, sign) {
  const v = rec.values
  const s = following(sign)
  const put = (key, id, changes) => db.update(key, id, changes, by, s)
  if (object === 'purchase_line') {
    for (const order of new Set([v.order, was?.order].filter((x) => !blank(x)))) { const r = totalOf(db, order, by, s); if (!r.ok) return r }
  } else if (object === PLACE && v.main === true && was?.main !== true) {
    for (const w of db.list(PLACE)) if (w.id !== rec.id && w.values.main === true) { const r = put(PLACE, w.id, { main: false }); if (!r.ok) return r }
  } else if (object === 'product_supplier' && v.first === true && was?.first !== true) {
    for (const p of db.list(object)) if (p.id !== rec.id && p.values.variant === v.variant && p.values.first === true) { const r = put(object, p.id, { first: false }); if (!r.ok) return r }
  } else if (object === 'production' && !PAST.production.includes(v.status) && (was === null || was.quantity !== v.quantity)) {
    const steps = readSupply(db).bomSteps(v.bom)
    const there = was === null ? [] : db.list('production_step').filter((x) => x.values.production === rec.id)
    for (const x of steps) {
      const plan = Math.round((x.setup || 0) + (x.minutes || 0) * v.quantity)
      const mine = there.find((y) => y.values.rank === x.rank)
      const r = was === null ? db.create('production_step', { title: x.title, production: rec.id, center: x.center ?? null, rank: x.rank, status: 'todo', plan, spent: 0, how: x.how ?? null }, by, s) : mine === undefined || mine.values.status === 'done' ? { ok: true } : put('production_step', mine.id, { plan })
      if (!r.ok) return r
    }
  }
  return { ok: true }
}
/** The total of a purchase order, from its lines. An order without a line keeps what was imported. */
export function totalOf (db, order, by, sign) {
  const rec = live(db, 'purchase_order', order)
  if (rec === null) return { ok: true }
  const value = readSupply(db).purchaseSum(order)
  return value === rec.values.value ? { ok: true } : db.update('purchase_order', order, { value }, by, sign)
}

// ── the ways in ──────────────────────────────────────────────────────────────────────────────────────────────

export function createRow (db, object, values, by, sign) {
  if (object === MOVE && plain(values) && watched(db, PLACE)) {
    if (!blank(values.lot) && live(db, LOT, values.lot)?.values.variant !== values.variant) return no('wrong_lot', 'this lot is not one of this product')
    return stock.createRow(db, object, { ...values, date: values.date ?? hereToday() }, by, sign)
  }
  if (!plain(values) || !watched(db, object)) return stock.createRow(db, object, values, by, sign)
  return db.together(() => {
    const s = settled(db, object, undefined, null, values, by, sign)
    if (!s.ok) return s
    const r = db.create(object, s.changes, by, sign)
    if (!r.ok) return r
    const a = after(db, object, r.record, null, by, sign)
    return a.ok ? { ...r, record: db.get(object, r.record.id) } : a
  })
}

const changed = (go) => (db, object, id, changes, by, sign, reason) => {
  if (!plain(changes) || !watched(db, object)) return go(db, object, id, changes, by, sign, reason)
  return db.together(() => {
    const was = db.get(object, id)
    const s = was === null ? { ok: true, changes } : settled(db, object, id, was.values, changes, by, sign)
    if (!s.ok) return s
    const r = db.update(object, id, s.changes, by, sign)
    if (!r.ok) return r
    const a = after(db, object, db.get(object, id), was.values, by, sign)
    return a.ok ? { ...r, record: db.get(object, id) } : a
  })
}
export const changeRow = changed((db, object, id, changes, by, sign) => db.update(object, id, changes, by, sign))
export const updateRow = changed(stock.updateRow)

/** Why a record stays: what it did is still relied on. */
function kept (db, object, rec) {
  const S = readSupply(db)
  const v = rec.values
  switch (object) {
    case PLACE: return S.T(MOVE).some((m) => m.warehouse === rec.id) && [...S.goods()].some((x) => S.cellsOf(x, { place: rec.id }).some((c) => c.q !== 0)) ? no('place_used', 'there is still stock here: move it first') : null
    case LOT: return S.T(MOVE).some((m) => m.lot === rec.id) ? no('lot_used', 'this lot has movements: block it instead') : null
    case 'purchase_order': return S.of('receipt', 'order', rec.id).length > 0 ? no('received', 'something was already received: it stays') : null
    case 'purchase_line': return S.gotOf({ id: rec.id }) !== 0 || !['draft', 'asked'].includes(S.get('purchase_order', v.order)?.status || 'draft') ? no('sent', 'it was already sent: its lines do not change any more') : null
    case 'transfer_line': return (S.get('stock_transfer', v.transfer)?.status || 'draft') !== 'draft' ? no('sent', 'this transfer already left') : null
    case 'count_line': return S.get('stock_count', v.count)?.status === 'done' ? no('sent', 'this count was applied') : null
    case 'stock_transfer': return v.status === 'sent' ? no('sent', 'this transfer is on its way: receive it first') : null
    case 'bom_line': case 'bom_step': return (S.get('bom', v.bom)?.status || 'draft') !== 'draft' ? no('bom_used', 'this version is in use: make a new version to change it') : null
    case 'bom': return S.T('production').some((o) => o.bom === rec.id) ? no('bom_used', 'work orders were made with it: it stays') : null
    case 'production': return S.runsOf(rec.id).length > 0 ? no('declared', 'something was already declared: stop it instead') : null
    case 'work_center': return S.T('production_step').some((s) => s.center === rec.id && s.status !== 'done') ? no('center_used', 'work is still planned here') : null
    case 'till_session': return no('by_gesture', 'a day of the till is never deleted')
    default: return null
  }
}
/** A parent takes its lines with it. */
export function removeRow (db, object, id, by, sign) {
  if (!watched(db, object)) return stock.removeRow(db, object, id, by, sign)
  return db.together(() => {
    const rec = db.get(object, id)
    if (rec === null || rec.deleted !== null) return db.remove(object, id, by, sign)
    const stays = LOGS.includes(object) ? null : kept(db, object, rec)
    if (stays !== null) return stays
    const lines = (CHILDREN[object] ?? []).flatMap(([key, field]) => (has(db, key) ? db.list(key).filter((x) => x.values[field] === id).map((x) => [key, x.id]) : []))
    const r = db.remove(object, id, by, sign)
    if (!r.ok) return r
    for (const [key, x] of lines) { const gone = db.remove(key, x, by, following(sign)); if (!gone.ok) return gone }
    if (object === 'purchase_line') { const t = totalOf(db, rec.values.order, by, following(sign)); if (!t.ok) return t }
    return r
  })
}
export function restoreRow (db, object, id, by, sign) {
  if (!watched(db, object)) return stock.restoreRow(db, object, id, by, sign)
  return db.together(() => {
    const rec = db.get(object, id)
    const back = rec === null || rec.deleted === null ? [] : (CHILDREN[object] ?? []).flatMap(([key, field]) => (has(db, key) ? db.list(key, { deleted: 'all' }).filter((x) => x.values[field] === id && x.deleted !== null && x.deleted.at >= rec.deleted.at).map((x) => [key, x.id]) : []))
    const r = db.restore(object, id, by, sign)
    if (!r.ok) return r
    for (const [key, x] of back) { const here = db.restore(key, x, by, following(sign)); if (!here.ok) return here }
    if (object === 'purchase_line') { const t = totalOf(db, rec.values.order, by, following(sign)); if (!t.ok) return t }
    return r
  })
}
