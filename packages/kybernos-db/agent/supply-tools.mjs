// kybernos-db — the agent's hands in Purchases, Inventory, Manufacturing, Quality and Maintenance (modules/supply-acts.mjs):
//
//   supply_look   what the numbers say: what is in stock and where, what to buy again, what to make for the orders, when each work order ends, where a lot went. Changes nothing.
//   supply_do     one gesture: send, receive, declare… The rows it writes are refused to records_create and records_update, so nothing is received twice or made out of nothing.
//
// The till is not here: a sale is made by the person who holds the money. `supply_look` reads its days.

import { DAY, dayOf, equipmentState, scheduleOf } from '../core/schedule.mjs'
import { plusDays } from '../core/supply.mjs'
import { dayTotals } from '../core/till.mjs'
import { ACTS, act } from '../modules/supply-acts.mjs'
import { ACT_WORDS } from '../modules/supply-words.mjs'
import { LOT, PLACE, live, nameOf, readSupply, watched } from '../modules/supply.mjs'
import { makeSigner } from './signer.mjs'
import { NOT_HELD, WAITING } from './tools.mjs'

export const SUPPLY_NAMES = ['supply_look', 'supply_do']
const BY = 'agent'
const LINES_MAX = 100
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const problem = (error, detail, more) => ({ ok: false, error, detail, ...more })
const DB = { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' }
const DOABLE = Object.keys(ACTS).filter((op) => ACTS[op].module !== 'pos')
const LOOKS = ['stock', 'rebuy', 'needs', 'schedule', 'lot', 'cost', 'till']
const cut = (l) => ({ rows: l.slice(0, LINES_MAX), ...(l.length > LINES_MAX ? { more: l.length - LINES_MAX } : {}) })

/** The answer of each look, on the numbers of core/supply.mjs. */
export function look (db, { what, id }, now = new Date()) {
  const S = readSupply(db)
  const name = (v) => nameOf(db, v)
  const title = (object, x) => S.get(object, x)?.title ?? null
  switch (what) {
    case 'stock': {
      const about = id === undefined ? S.goods() : S.variantOf(id) !== undefined ? [id] : S.of('product_variant', 'product', id).map((v) => v.id)
      return cut(about.map((v) => ({ variant: v, name: name(v), on_hand: S.onHand(v), usable: S.usable(v), reserved: S.reserved(v), expected: S.coming(v), free: S.free(v), ...(id === undefined ? {} : { where: S.cellsOf(v).filter((c) => c.q !== 0).map((c) => ({ warehouse: c.place, place: title(PLACE, c.place), lot: c.lot, lot_title: title(LOT, c.lot), quantity: c.q, ...(S.lotState(c.lot) === null ? {} : { cannot_be_used: S.lotState(c.lot) }) })) }) })))
    }
    case 'rebuy': return cut(S.rebuy().map((x) => ({ variant: x.variant, name: name(x.variant), quantity: x.n, free: x.free, expected: x.coming, minimum: x.low, do: x.bom === undefined ? 'buy' : 'make', supplier: x.bom === undefined ? title('contact', x.supplier?.contact) ?? S.get('contact', x.supplier?.contact)?.name ?? null : undefined })))
    case 'needs': {
      const p = S.needPlan()
      const row = (x) => ({ variant: x.variant, name: name(x.variant), quantity: x.q, due: x.due, for: x.sources.map((s) => title('orders', s) ?? s) })
      return { make: p.make.map(row).slice(0, LINES_MAX), buy: p.buy.map(row).slice(0, LINES_MAX), variant_to_choose: p.unsure.map((d) => ({ order: title('orders', d.order), line: d.line, title: d.title })) }
    }
    case 'schedule': {
      const P = scheduleOf(S, { now: now.getHours() * 60 + now.getMinutes(), nowMs: now.getTime() })
      const day = (t) => plusDays(S.today, dayOf(t))
      const why = (w) => (w === null ? null : { ...w, ...(w.variant === undefined ? {} : { name: name(w.variant) }) })
      return {
        orders: P.work.map((o) => { const x = P.orders.get(o.id); return { id: o.id, title: o.title, name: name(o.variant), left: S.leftOf(o), starts: x.a === 0 ? null : day(x.a), ends: day(Math.max(0, x.b - 1)), due: o.due ?? null, days_late: x.late, waits_for: why(x.why) } }).slice(0, LINES_MAX),
        centers: S.T('work_center').map((c) => ({ id: c.id, title: c.title, load_today: Math.round(P.load(c.id, 0) * 100) + '%', load_tomorrow: Math.round(P.load(c.id, 1) * 100) + '%' })),
        equipment: S.T('equipment').map((e) => ({ id: e.id, title: e.title, state: equipmentState(S, e.id) })),
        minutes_in_a_day: DAY,
      }
    }
    case 'lot': {
      const l = S.get(LOT, id)
      if (l === undefined) return null
      const row = (x) => ({ lot: x, title: title(LOT, x), name: name(S.get(LOT, x).variant) })
      const family = S.family(l.id).filter((x) => S.get(LOT, x.lot) !== undefined)
      return { ...row(l.id), state: S.lotState(l.id) ?? 'free', made_from: S.madeFrom(l.id).map((u) => ({ ...row(u.lot), quantity: u.quantity })), went_in: family.slice(1).map((x) => ({ ...row(x.lot), level: x.level })), sold: S.soldFrom(family.map((x) => x.lot)).map((m) => ({ lot: m.lot, quantity: -m.quantity, document: m.document ?? null, order: m.order ?? null })).slice(0, LINES_MAX) }
    }
    case 'cost': {
      const variant = S.variantOf(id) !== undefined ? id : S.onlyVariant(id)
      if (variant === null) return null
      const bom = S.bomOf(variant)
      const cost = S.costOf(variant)
      return { name: name(variant), cost, margin_percent: S.marginOf(variant, cost), ...(bom === undefined ? {} : { bill_of_materials: { id: bom.id, version: bom.version, batch: S.batchOf(bom), ...S.bomCost(bom), components: S.bomLines(bom.id).map((x) => ({ name: name(x.variant), quantity: S.needOf(x, bom, S.batchOf(bom)), unit_cost: S.costOf(x.variant) })) } }) }
    }
    default: return cut(S.T('till_session').slice().reverse().map((d) => ({ id: d.id, title: d.title, status: d.status, gap: d.gap ?? null, ...dayTotals(S, d) })))
  }
}

export function supplyTools (service, ports = {}) {
  const signer = typeof ports.signer === 'function' ? ports.signer : makeSigner()
  const hold = typeof ports.hold === 'function' ? ports.hold : () => NOT_HELD
  const now = typeof ports.now === 'function' ? ports.now : () => new Date()
  const output = (render) => ({ schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] }, render: (args, v) => [{ type: 'text', text: render(v) }] })
  const failed = (v) => 'Not done: ' + v.error + (v.detail ? ' — ' + v.detail : '') + (v.missing || v.cells || v.variants ? ' ' + JSON.stringify(v.missing ?? v.cells ?? v.variants) : '')
  const open = (a) => {
    const t = service.resolve(a.db)
    if (!t.ok) return { err: problem(t.code, t.message) }
    return t.db.published === true ? { err: problem('published', 'This app is published: work in the web app.') } : t
  }
  return [{
    name: 'supply_look',
    description: 'Works out what the stock, the purchases and the workshop say, without changing anything. what = stock (on hand, reserved, expected, free; with `id` of a product or variant also where and in which lots), rebuy (what is running low and how much to buy or make), needs (what the open orders ask to make and to buy, through the bills of materials), schedule (when each work order starts and ends on the machines, and what it waits for), lot (`id` of a lot: what it was made from, where it went, who bought it), cost (`id` of a product or variant: its cost and its bill of materials), till (the days of the till). Use it instead of adding up rows yourself.',
    parameters: { type: 'object', additionalProperties: false, required: ['what'], properties: { db: DB, what: { type: 'string', enum: LOOKS }, id: { type: 'string', description: 'A record id, for stock, lot and cost.' } } },
    output: output((v) => (v.ok ? JSON.stringify(v) : failed(v))),
    async execute (args) {
      const a = plain(args) ? args : {}
      const t = open(a)
      if (t.err) return t.err
      if (!LOOKS.includes(a.what)) return problem('invalid', '`what` is one of ' + LOOKS.join(', '))
      if (!watched(t.db, a.what === 'till' ? 'till_session' : PLACE)) return problem('no_module', 'none of these modules is on in this app')
      if (['lot', 'cost'].includes(a.what) && (typeof a.id !== 'string' || live(t.db, a.what === 'lot' ? LOT : 'product', a.id) === null) && live(t.db, 'product_variant', a.id ?? '') === null) return problem('missing', 'say which record, with `id`')
      const r = look(t.db, a, now())
      return r === null ? problem('missing', 'no such record') : { ok: true, what: a.what, ...r }
    },
  }, {
    name: 'supply_do',
    description: 'One gesture of Purchases, Inventory, Manufacturing, Quality or Maintenance. It writes every row it needs, or none: the states and the movements it changes are refused to records_create and records_update. Records are named by their id; quantities are in the unit of the product. Never make up a quantity, a lot number or a reason: ask. The gestures and what they are given:\n' +
      DOABLE.map((op) => op + ': ' + ACT_WORDS[op].en.replace(/:$/, '') + ' — ' + ACT_WORDS[op].args).join('\n') +
      '\nOrders, lines, bills of materials, work centers and planned care are ordinary rows, written with records_create (purchase_order then purchase_line, bom then bom_line and bom_step).',
    parameters: {
      type: 'object', additionalProperties: false, required: ['op', 'about'],
      properties: { db: DB, op: { type: 'string', enum: DOABLE }, about: { type: 'object', additionalProperties: true, description: 'What the gesture is given, as listed.' }, reason: { type: 'string', description: 'Why, in a few of the person’s words. It stays in the Journal.' } },
    },
    output: output((v) => (v.ok ? 'Done. ' + JSON.stringify(v) + WAITING(v) : v.waiting ? 'Nothing is changed yet.' + WAITING(v) : failed(v))),
    async execute (args, exec) {
      const a = plain(args) ? args : {}
      const t = open(a)
      if (t.err) return t.err
      if (!DOABLE.includes(a.op)) return problem('invalid', 'no such gesture')
      const about = { ...(plain(a.about) ? a.about : {}), op: a.op }
      const sign = signer(exec, a.reason)
      const held = hold(t.db, sign, a.reason)
      const kept = held.take({ op: 'supply', object: ACTS[a.op].object, about })
      if (kept !== null) return kept.held ? { ok: false, error: 'waiting', ...held.close() } : problem(kept.error, kept.detail)
      const r = act(t.db, about, BY, sign)
      if (r.ok) return r
      const { ok, code, message, ...more } = r
      return problem(code, message, more)
    },
  }]
}
