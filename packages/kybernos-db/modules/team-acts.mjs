// The gestures of the team modules that write several rows at once, all of them or none. The page and the tool of Kaby ask for them by name.
//
//   act(db, { op, … }, by, sign) → { ok: true, op, object, id?, … }, or { ok: false, code, message } with nothing written
//
// ACTS says the module of each and the table whose right it asks (api.mjs). `reads: true` writes nothing.

import { EARNED_A_MONTH, countOf, countedDays, frenchHolidays, isMonth, lastDayOf, overtimeOf, payFile, round2, weeksOf } from '../core/workdays.mjs'
import { createRow, removeRow, updateRow } from './appointments.mjs'
import { LEAVE, PAYROLL, blank, closedDays, live, moduleOn, no, rowsOf, say, troublesOf } from './team-rows.mjs'

class Refused extends Error { constructor (r) { super(r.message); this.answer = r } }
const refuse = (code, message, extra) => { throw new Refused(no(code, message, extra)) }
const must = (r) => { if (!r.ok) throw new Refused(r); return r.record }
const working = (db) => rowsOf(db, 'staff').filter((s) => s.values.status !== 'left')
/** What the balance answers for each kind of time off in the pay items: the same words, in days. */
const PAID_KINDS = ['cp', 'rtt', 'sick', 'family', 'unpaid']

/** Overtime and time off of one person in a month. Only approved hours count. */
function gathered (db, staff, month) {
  const v = staff.values
  const weeks = weeksOf(month)
  const mine = rowsOf(db, 'time_entry').filter((e) => e.values.staff === staff.id)
  const items = []
  const over = weeks.map(([a, b]) => overtimeOf(mine.filter((e) => e.values.status === 'ok' && e.values.date >= a && e.values.date <= b).reduce((n, e) => n + e.values.hours, 0), v.week_base ?? undefined))
  for (const kind of ['ot25', 'ot50']) { const quantity = round2(over.reduce((n, o) => n + o[kind], 0)); if (quantity > 0) items.push({ kind, quantity, unit: 'hours', origin: 'time' }) }
  const [first, last, closed] = [month + '-01', lastDayOf(month), closedDays(db)]
  const days = new Map()
  for (const { values: o } of rowsOf(db, 'time_off')) {
    if (o.staff !== staff.id || o.status !== 'ok' || o.date > last || (o.until ?? o.date) < first) continue
    const kind = PAID_KINDS.includes(o.kind) ? o.kind : 'cp'
    const whole = countedDays({ hours: v.hours, closed, count: countOf(kind, v), from: o.date, until: o.until, period: o.period ?? 'day' })
    // what a person wrote by hand holds for a time off that is all in the month
    const inside = whole.dates.filter((d) => d >= first && d <= last).length
    const n = inside === whole.dates.length && o.days > 0 ? o.days : inside * (whole.dates.length > 0 ? whole.days / whole.dates.length : 0)
    if (n > 0) days.set(kind, round2((days.get(kind) ?? 0) + n))
  }
  for (const [kind, quantity] of days) items.push({ kind, quantity, unit: 'days', origin: 'leave' })
  return { items, waiting: mine.some((e) => e.values.status !== 'ok' && weeks.length > 0 && e.values.date >= weeks[0][0] && e.values.date <= weeks.at(-1)[1]) }
}
const KIND_NAMES = { ot25: ['Overtime at 25%', 'Heures supplémentaires à 25 %'], ot50: ['Overtime at 50%', 'Heures supplémentaires à 50 %'], cp: ['Paid leave', 'Congés payés'], rtt: ['Extra days off', 'RTT'], sick: ['Sick leave', 'Arrêt de travail'], family: ['Family event', 'Évènement familial'], unpaid: ['Unpaid leave', 'Congé sans solde'] }
const monthName = (db, month) => { const t = new Intl.DateTimeFormat(say(db, 'en-GB', 'fr-FR'), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.parse(month + '-15')); return t[0].toUpperCase() + t.slice(1) }

export const ACTS = Object.freeze({
  /** The month of pay, with what Time and Leave say of it. Asked again it is brought up to date: what a person typed or left out stays. */
  pay_gather: { module: PAYROLL, object: 'pay_item', right: 'create', run (db, a, w) {
    if (!isMonth(a.month)) refuse('month', 'the month is written like 2027-01')
    let run = rowsOf(db, 'pay_run').find((r) => r.values.month === a.month)
    if (run !== undefined && run.values.status !== 'open') refuse('closed_month', 'this month is closed: open it again first')
    if (run === undefined) run = w.add('pay_run', { title: monthName(db, a.month), month: a.month })
    const have = rowsOf(db, 'pay_item').filter((i) => i.values.run === run.id && i.values.origin !== 'typed')
    const seen = new Set()
    const waiting = []
    let [added, changed] = [0, 0]
    for (const s of working(db)) {
      const g = gathered(db, s, a.month)
      if (g.waiting) waiting.push(s.id)
      for (const x of g.items) {
        const there = have.find((i) => i.values.staff === s.id && i.values.kind === x.kind && i.values.origin === x.origin)
        if (there === undefined) { w.add('pay_item', { title: say(db, ...KIND_NAMES[x.kind]), staff: s.id, run: run.id, status: 'ready', ...x }); added++ } else {
          seen.add(there.id)
          if (there.values.quantity !== x.quantity) { w.put('pay_item', there.id, { quantity: x.quantity }); changed++ }
        }
      }
    }
    const gone = have.filter((i) => !seen.has(i.id))
    for (const i of gone) w.drop('pay_item', i.id)
    return { object: 'pay_run', id: run.id, added, changed, removed: gone.length, waiting }
  } },
  /** The file for the payroll office. */
  pay_file: { module: PAYROLL, object: 'pay_item', right: 'read', reads: true, run (db, a) {
    const run = live(db, 'pay_run', a.id)
    if (run === null) refuse('missing', 'no such month')
    const flat = (r) => ({ ...r.values, id: r.id })
    const items = rowsOf(db, 'pay_item').filter((i) => i.values.run === run.id).map(flat)
    return { object: 'pay_run', id: run.id, month: run.values.month, name: 'paie-' + run.values.month + '-v' + (run.values.version ?? 1) + '.csv', text: payFile({ month: run.values.month, items, staff: rowsOf(db, 'staff').map(flat), codes: rowsOf(db, 'pay_code').map(flat) }), troubles: troublesOf(db, run.id) }
  } },
  /** The days everybody earned in a month, once for each person. */
  leave_earn: { module: LEAVE, object: 'leave_move', right: 'create', decides: true, run (db, a, w) {
    if (!isMonth(a.month)) refuse('month', 'the month is written like 2027-01')
    const date = lastDayOf(a.month)
    const done = new Set(rowsOf(db, 'leave_move').filter((m) => m.values.nature === 'earned' && m.values.kind === 'cp' && String(m.values.date).startsWith(a.month)).map((m) => m.values.staff))
    const due = working(db).filter((s) => !done.has(s.id) && (blank(s.values.since) || s.values.since <= date) && (s.values.leave_month ?? EARNED_A_MONTH) > 0)
    for (const s of due) w.add('leave_move', { title: say(db, 'Earned in ', 'Acquis en ') + monthName(db, a.month).toLowerCase(), staff: s.id, kind: 'cp', nature: 'earned', days: s.values.leave_month ?? EARNED_A_MONTH, date })
    return { object: 'leave_move', added: due.length }
  } },
  /** The French public holidays of a year become closed days; the ones already there are left alone. */
  closed_year: { module: LEAVE, object: 'closed_day', right: 'create', run (db, a, w) {
    if (!Number.isInteger(a.year) || a.year < 2000 || a.year > 2100) refuse('invalid', 'give a year')
    const have = closedDays(db)
    const due = frenchHolidays(a.year).filter(([d]) => !have.has(d))
    for (const [date, title] of due) w.add('closed_day', { title, date })
    return { object: 'closed_day', added: due.length }
  } },
})
export const isAct = (op) => typeof op === 'string' && Object.hasOwn(ACTS, op)

export function act (db, { op, ...a }, by, sign) {
  if (!isAct(op)) return no('invalid', 'no such gesture')
  const A = ACTS[op]
  if (!moduleOn(db, A.module)) return no('no_module', 'the module « ' + A.module + ' » is not on in this app')
  if (A.decides === true && (by === 'agent' || by === 'kaby') && blank(sign?.approval)) return no('person_only', 'a person does this from the page')
  const w = {
    by,
    add: (object, values) => must(createRow(db, object, values, by, sign)),
    put: (object, id, values) => must(updateRow(db, object, id, values, by, sign)),
    drop: (object, id) => must(removeRow(db, object, id, by, sign)),
  }
  try {
    if (A.reads === true) return { ok: true, op, ...A.run(db, a, w) }
    return db.together(() => ({ ok: true, op, ...A.run(db, a, w) }))
  } catch (e) { if (e instanceof Refused) return e.answer; throw e }
}
