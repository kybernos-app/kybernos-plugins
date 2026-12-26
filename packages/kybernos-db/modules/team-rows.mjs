// The work of a team: what a row of Project work, Time, Leave and Payroll must hold, whoever writes it, and what follows from it (the balance of a time off).
//
// These rules sit between appointments.mjs and orders.mjs: appointments.mjs stays the one way to write a row of any table. They only watch the tables of an active module, never a table of
// the same name somebody made.
//
//   what a person decides, Kaby prepares: a sheet of hours, a time off, a month of pay is approved by a person. An agent writes such an answer only once a person said yes (`sign.approval`).
//   a line of a balance is never changed or deleted: a mistake is put right by another line.

import { COUNTERS, countOf, countedDays, isMonth, payTroubles, round2 } from '../core/workdays.mjs'
import * as below from './orders.mjs'
import { languageOfDb } from './engine.mjs'

export const PROJECT_WORK = 'project-work'
export const TIME = 'time'
export const LEAVE = 'leave'
export const PAYROLL = 'payroll'

export const blank = (v) => v === undefined || v === null || v === ''
export const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const moduleOn = (db, id) => typeof db.modules === 'function' && db.modules().some((m) => m.id === id && m.state === 'active')
export const has = (db, object) => db.objects().some((o) => o.key === object)
export const rowsOf = (db, object) => (has(db, object) ? db.list(object) : [])
export const live = (db, object, id) => { const r = blank(id) || !has(db, object) ? null : db.get(object, id); return r === null || r.deleted !== null ? null : r }
export const say = (db, en, fr) => (languageOfDb(db) === 'fr' ? fr : en)
/** An agent on its own: what it writes was not said yes to by a person. */
const alone = (by, sign) => (by === 'agent' || by === 'kaby') && blank(sign?.approval)
const person = (what) => no('person_only', what + ': a person decides this. Prepare it, say what you think, and ask them')
/** The closed days of the company, when Leave is there. */
export const closedDays = (db) => new Set(rowsOf(db, 'closed_day').map((r) => r.values.date))

/** Each: `{ module, settle(db, c), after?(db, rec, was, by, sign), kept?(db, rec) }`. `c` is `{ id, was, now, by, sign, set(values), touched(key) }`; `settle` answers a refusal or nothing. */
const TABLES = {
  project_task: {
    module: PROJECT_WORK,
    settle (db, c) {
      const v = c.now
      if (c.was === null && blank(v.status)) c.set({ status: 'todo' })
      if (!blank(v.start) && !blank(v.due_date) && v.due_date < v.start) return no('dates', 'a task ends on the day it starts, or after')
      if (!blank(v.hours) && v.hours < 0) return no('invalid', 'the planned time is zero or more')
      if (!blank(v.parent) && c.touched('parent')) {
        const seen = new Set(c.id === undefined ? [] : [c.id])
        for (let p = live(db, 'project_task', v.parent); p !== null; p = live(db, 'project_task', p.values.parent)) {
          if (seen.has(p.id)) return no('parent', 'a task is not a part of itself')
          seen.add(p.id)
        }
        const parent = live(db, 'project_task', v.parent)
        if (parent !== null && parent.values.project !== v.project) return no('parent', 'the bigger task is in another project')
      }
      if (v.status === 'done' && c.was?.status !== 'done') {
        if (v.kaby === true && alone(c.by, c.sign)) return no('person_only', 'this task was given to you: write what you did in `result` and set its status to review. A person says when it is done')
        const left = c.id === undefined ? [] : db.list('project_task').filter((t) => t.values.parent === c.id && t.values.status !== 'done')
        if (left.length > 0) return no('subtasks', 'a smaller task is not finished: ' + left[0].values.title, { record: left[0].id })
      }
    },
  },
  time_entry: {
    module: TIME,
    settle (db, c) {
      const v = c.now
      if (c.was === null && blank(v.status)) c.set({ status: 'draft' })
      if (c.was?.status === 'ok' && v.status === 'ok' && ['staff', 'date', 'hours', 'project', 'task', 'billable'].some(c.touched)) return no('locked', 'these hours are approved: open them again first')
      if (v.status === 'ok' && c.was?.status !== 'ok' && alone(c.by, c.sign)) return person('approving hours')
      if (live(db, 'staff', v.staff) === null) return no('no_staff', 'say whose hours these are: give an employee')
      if (typeof v.hours !== 'number' || !(v.hours > 0) || v.hours > 24) return no('hours', 'the hours of a day are more than 0 and at most 24')
      if (c.touched('hours')) c.set({ hours: round2(v.hours) })
      const task = live(db, 'project_task', v.task)
      if (task !== null && c.touched('task') && (blank(v.project) || !c.touched('project'))) c.set({ project: task.values.project })
      if (task !== null && task.values.project !== c.now.project) return no('project', 'this task is in another project')
      if (c.was === null && v.billable === undefined) c.set({ billable: !blank(live(db, 'project', c.now.project)?.values.customer) })
      if (!['staff', 'date', 'hours'].some(c.touched)) return
      const day = db.list('time_entry').filter((e) => e.id !== c.id && e.values.staff === v.staff && e.values.date === v.date)
      if (day.reduce((n, e) => n + e.values.hours, 0) + v.hours > 24) return no('hours', 'that makes more than 24 hours on ' + v.date)
      const off = rowsOf(db, 'time_off').find((o) => o.values.staff === v.staff && o.values.status === 'ok' && (o.values.period ?? 'day') === 'day' && o.values.date <= v.date && (o.values.until ?? o.values.date) >= v.date)
      if (off !== undefined) return no('time_off', live(db, 'staff', v.staff).values.title + ' is off on ' + v.date + ': change the time off first', { record: off.id })
    },
    kept: (db, rec) => (rec.values.status === 'ok' ? no('locked', 'these hours are approved: open them again first') : null),
  },
  time_off: {
    module: LEAVE,
    settle (db, c) {
      const v = c.now
      if (c.was === null && blank(v.kind)) c.set({ kind: 'cp' })
      if (v.status !== 'asked' && !blank(v.status) && c.was?.status !== v.status && alone(c.by, c.sign)) return person('answering a request for time off')
      const counted = ['staff', 'kind', 'date', 'until', 'period'].some(c.touched)
      // a person who writes another number knows why
      if (!counted || (c.touched('days') && !blank(v.days) && !alone(c.by, c.sign))) return
      const staff = live(db, 'staff', v.staff)?.values
      c.set({ days: countedDays({ hours: staff?.hours, closed: closedDays(db), count: countOf(v.kind, staff), from: v.date, until: v.until, period: v.period ?? 'day' }).days })
    },
    after: balanced,
  },
  leave_move: {
    module: LEAVE,
    settle (db, c) {
      const v = c.now
      if (c.was !== null && ['staff', 'kind', 'days', 'nature', 'time_off'].some(c.touched)) return no('locked', 'a line of a balance is not changed: add a line that puts it right, and say why')
      if (typeof v.days !== 'number' || v.days === 0) return no('invalid', 'say how many days are added, or taken off with a minus')
      if (c.was === null && blank(v.nature)) c.set({ nature: 'fix' })
      if (c.was === null && alone(c.by, c.sign)) return person('changing a balance')
    },
    kept: () => no('locked', 'a line of a balance is not deleted: add a line that puts it right, and say why'),
  },
  pay_run: {
    module: PAYROLL,
    settle (db, c) {
      const v = c.now
      if (!isMonth(v.month)) return no('month', 'the month is written like 2027-01')
      if (c.was !== null && c.touched('month') && c.was.status !== 'open') return no('closed_month', 'this month is closed: open it again first')
      if (db.list('pay_run').some((r) => r.id !== c.id && r.values.month === v.month)) return no('month', 'this month is already there')
      if (c.was === null) c.set({ status: 'open', version: 1 })
      const [from, to] = [c.was?.status ?? 'open', c.now.status]
      if (from === to) return
      if (alone(c.by, c.sign)) return person('closing or opening a month of pay')
      if (to === 'open') return void c.set({ version: (c.was.version ?? 1) + 1, sent_on: null })
      if (from === 'open') {
        const t = troublesOf(db, c.id)
        if (t.refs.length + t.checks.length + t.codes.length > 0) return no('not_ready', 'something is left to settle first: ' + [[t.refs.length, 'without a payroll number'], [t.checks.length, 'to check'], [t.codes.length, 'without a code']].filter(([n]) => n > 0).map(([n, s]) => n + ' ' + s).join(', '), t)
      }
    },
    kept: (db, rec) => (rec.values.status !== 'open' ? no('closed_month', 'this month is closed: open it again first') : null),
  },
  pay_item: {
    module: PAYROLL,
    settle (db, c) {
      const v = c.now
      if (live(db, 'staff', v.staff) === null) return no('no_staff', 'say who this is for: give an employee')
      if (blank(v.run)) {
        const open = db.list('pay_run').filter((r) => r.values.status === 'open').sort((a, b) => (a.values.month < b.values.month ? 1 : -1))[0]
        if (open === undefined) return no('no_month', 'no month is being prepared: start one first')
        c.set({ run: open.id })
      }
      for (const id of new Set([c.was?.run, v.run].filter((x) => !blank(x)))) { const r = live(db, 'pay_run', id); if (r !== null && r.values.status !== 'open') return no('closed_month', 'the month « ' + r.values.title + ' » is closed: open it again first') }
      if (blank(v.quantity) && blank(v.amount)) return no('invalid', 'give a quantity or an amount')
      if (c.was === null && blank(v.origin)) c.set({ origin: 'typed' })
      // three times what the same person usually has is looked at by somebody
      if (c.was === null && blank(v.status)) c.set({ status: unusual(db, v) ? 'check' : 'ready' })
      if (c.was?.status === 'check' && v.status === 'ready' && alone(c.by, c.sign)) return person('saying an unusual amount is right')
    },
    kept (db, rec) { const r = live(db, 'pay_run', rec.values.run); return r !== null && r.values.status !== 'open' ? no('closed_month', 'the month « ' + r.values.title + ' » is closed: open it again first') : null },
  },
  pay_code: {
    module: PAYROLL,
    settle: (db, c) => (db.list('pay_code').some((r) => r.id !== c.id && r.values.kind === c.now.kind) ? no('code', 'this nature already has a code: change it') : undefined),
  },
}

/** What a month still asks for (core/workdays.mjs). */
export function troublesOf (db, run) {
  const plainOf = (r) => ({ ...r.values, id: r.id })
  return payTroubles({ items: rowsOf(db, 'pay_item').filter((i) => i.values.run === run).map(plainOf), staff: rowsOf(db, 'staff').map(plainOf), codes: rowsOf(db, 'pay_code').map(plainOf) })
}
function unusual (db, v) {
  const last = db.list('pay_item').filter((i) => i.values.staff === v.staff && i.values.kind === v.kind && i.values.run !== v.run && i.values.status !== 'out' && !blank(i.values.amount)).map((i) => i.values.amount)
  return !blank(v.amount) && last.length > 0 && v.amount >= 3 * (last.reduce((n, x) => n + x, 0) / last.length)
}

/** The days an accepted time off takes from a balance, and gives back when it is refused, moved, shortened or deleted: always the line that is missing, never a line changed. */
function balanced (db, rec, was, by, sign) {
  const v = rec.values
  const wanted = new Map()
  if (rec.deleted === null && v.status === 'ok' && COUNTERS.includes(v.kind) && v.days > 0) wanted.set(v.staff + ' ' + v.kind, -v.days)
  for (const m of rowsOf(db, 'leave_move')) if (m.values.time_off === rec.id) { const k = m.values.staff + ' ' + m.values.kind; wanted.set(k, (wanted.get(k) ?? 0) - m.values.days) }
  for (const [k, days] of wanted) {
    if (Math.abs(days) < 0.001) continue
    const [staff, kind] = k.split(' ')
    const r = db.create('leave_move', { title: days < 0 ? v.title : say(db, 'Given back: ', 'Rendu : ') + v.title, staff, kind, nature: 'taken', days: round2(days), date: v.date, time_off: rec.id }, by, following(sign))
    if (!r.ok) return r
  }
  return null
}
/** The signature of the rows that follow from the first one. */
const following = (sign) => { if (!plain(sign)) return sign; const { reason, undoes, ...rest } = sign; return rest }

const watched = (db, object) => Object.hasOwn(TABLES, object) && moduleOn(db, TABLES[object].module) && has(db, object)
/** The changes made right: `{ ok: true, changes }`, or the refusal. */
function settled (db, object, id, was, changes, by, sign) {
  const out = { ...changes }
  const c = {
    id, was, by, sign,
    get now () { return { ...was, ...out } },
    set (values) { Object.assign(out, values) },
    touched: (k) => k in out && (out[k] ?? null) !== (was?.[k] ?? null),
  }
  return TABLES[object].settle(db, c) ?? { ok: true, changes: out }
}
const followed = (db, object, r, was, by, sign) => (r.ok ? TABLES[object].after?.(db, r.record, was, by, sign) ?? r : r)

export function createRow (db, object, values, by, sign) {
  if (!plain(values) || !watched(db, object)) return below.createRow(db, object, values, by, sign)
  return db.together(() => {
    const s = settled(db, object, undefined, null, values, by, sign)
    return s.ok ? followed(db, object, below.createRow(db, object, s.changes, by, sign), null, by, sign) : s
  })
}
const changed = (go) => (db, object, id, changes, by, sign, reason) => {
  if (!plain(changes) || !watched(db, object)) return go(db, object, id, changes, by, sign, reason)
  return db.together(() => {
    const was = db.get(object, id)
    if (was === null) return go(db, object, id, changes, by, sign, reason)
    const s = settled(db, object, id, was.values, changes, by, sign)
    return s.ok ? followed(db, object, go(db, object, id, s.changes, by, sign, reason), was.values, by, sign) : s
  })
}
export const changeRow = changed(below.changeRow)
export const updateRow = changed(below.updateRow)
export function removeRow (db, object, id, by, sign) {
  if (!watched(db, object)) return below.removeRow(db, object, id, by, sign)
  return db.together(() => {
    const rec = db.get(object, id)
    const kept = rec === null ? null : TABLES[object].kept?.(db, rec) ?? null
    if (kept !== null) return kept
    // before it goes: a new row cannot name a deleted one
    const failed = rec === null || rec.deleted !== null ? null : TABLES[object].after?.(db, { ...rec, deleted: true }, rec.values, by, sign) ?? null
    return failed ?? below.removeRow(db, object, id, by, sign)
  })
}
export function restoreRow (db, object, id, by, sign) {
  if (!watched(db, object)) return below.restoreRow(db, object, id, by, sign)
  return db.together(() => followed(db, object, below.restoreRow(db, object, id, by, sign), null, by, sign))
}
