// People (people.json) and Appointments (appointments.json): what a row of them must hold, whoever writes it, and the times that are free.
//
// The host is the one that says whether somebody is free: a screen, Kaby and a visitor may all book at the same moment, and two appointments never share an employee. What a person decides at a
// screen may be outside the working hours (they know why); Kaby keeps to the hours, and to the services an employee does.
// The gestures of team-rows.mjs (the work of a team), of orders.mjs under it and of stock.mjs under that go through here unchanged: this is the one way to write a row of any table.

import { dayAfter, formatHours, minutesOf, parseHours, timeOf, weekdayOf } from './hours.mjs'
import * as below from './team-rows.mjs'
import { APPOINTMENTS, PEOPLE } from './shipped.mjs'

export const STAFF = 'staff'
export const TIME_OFF = 'time_off'
export const SERVICE = 'service'
export const APPOINTMENT = 'appointment'
export const SLOT_LIMITS = Object.freeze({ days: 31, step: 15 })
const DEFAULT_LENGTH = 30
const HOLDER = Object.freeze({ [STAFF]: PEOPLE, [TIME_OFF]: PEOPLE, [APPOINTMENT]: APPOINTMENTS })

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v) => v === undefined || v === null || v === ''
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
/** A table of the module, not one of the same name somebody made. */
const watched = (db, object) => Object.hasOwn(HOLDER, object) && db.modules().some((m) => m.id === HOLDER[object] && m.state === 'active' && m.objects.includes(object))
const has = (db, object) => db.objects().some((o) => o.key === object)
/** The rows of a table, none when who asks may not see it. */
const rowsOf = (db, object) => (has(db, object) ? db.list(object) : [])
const live = (db, object, id) => { const r = blank(id) || !has(db, object) ? null : db.get(object, id); return r === null || r.deleted !== null ? null : r }

/** Whether an appointment keeps its employee busy. */
export const holds = (v) => !['cancelled', 'no_show'].includes(v.status)
const lengthOf = (v) => (v.duration > 0 ? v.duration : DEFAULT_LENGTH)
/** `[from, to]` in minutes, with the break the service asks for after it. */
const spanOf = (v, service) => { const from = minutesOf(v.time) ?? 0; return [from, from + lengthOf(v) + (service?.values.buffer > 0 ? service.values.buffer : 0)] }
/** A time off holds the whole day, or its morning or its afternoon: they meet at one o'clock. */
const NOON = 780
const PARTS = Object.freeze({ am: [0, NOON], pm: [NOON, 1440] })
const offOn = (off, staff, date, from, to) => off.find((o) => {
  const v = o.values, [a, b] = PARTS[v.period] ?? [0, 1440]
  return v.staff === staff && v.status === 'ok' && v.date <= date && (v.until ?? v.date) >= date && a < to && b > from
})

/** What keeps this employee from this appointment: `null`, or the refusal. `strict` also asks for the hours and the service. */
function refusalOf (db, v, id, strict) {
  const who = live(db, STAFF, v.staff)
  if (who === null || blank(v.date) || !holds(v)) return null
  const service = live(db, SERVICE, v.service)
  const [from, to] = spanOf(v, service)
  const off = offOn(rowsOf(db, TIME_OFF), v.staff, v.date, from, from + lengthOf(v))
  if (off !== undefined) return no('time_off', who.values.title + ' is off on ' + v.date, { record: off.id })
  const taken = rowsOf(db, APPOINTMENT).find((a) => {
    if (a.id === id || a.values.staff !== v.staff || a.values.date !== v.date || !holds(a.values)) return false
    const [f, t] = spanOf(a.values, live(db, SERVICE, a.values.service))
    return f < to && t > from
  })
  if (taken !== undefined) return no('taken', who.values.title + ' already has an appointment at ' + taken.values.time + ' on ' + v.date, { record: taken.id })
  if (!strict) return null
  const does = service === null ? [] : [].concat(service.values.staff ?? [])
  if (does.length > 0 && !does.includes(v.staff)) return no('not_theirs', who.values.title + ' does not do « ' + service.values.title + ' »')
  const week = parseHours(who.values.hours)
  if (!week.ok || !week.week[weekdayOf(v.date)].some(([a, b]) => a <= from && b >= from + lengthOf(v))) return no('closed', who.values.title + ' does not work at ' + v.time + ' on ' + v.date + ': ask appointment_slots for the free times')
  return null
}

/** The changes made right: `{ ok: true, changes }`, or the refusal. `was` is the values before, null for a new row. */
function settled (db, object, id, was, changes, by) {
  const out = { ...changes }
  const v = { ...was, ...changes }
  if (object === STAFF) {
    if (blank(changes.hours)) return { ok: true, changes }
    const h = parseHours(changes.hours)
    if (!h.ok) return no('hours', 'these hours cannot be read: « ' + h.line + ' ». Write one line per day, like « mon 09:00-12:00, 14:00-18:00 »')
    return { ok: true, changes: { ...out, hours: formatHours(h.week) } }
  }
  if (object === TIME_OFF) {
    if (blank(v.staff)) return no('no_staff', 'say whose time off this is: give an employee')
    if (was === null && blank(v.status)) out.status = 'asked'
    if (!blank(v.until) && !blank(v.date) && v.until < v.date) return no('dates', 'a time off ends on the day it starts, or after')
    return { ok: true, changes: out }
  }
  if ('time' in changes) {
    const at = minutesOf(changes.time)
    if (at === null || at >= 1440) return no('time', 'the time is written like 09:30')
    out.time = v.time = timeOf(at)
  }
  const service = was === null || 'service' in changes ? live(db, SERVICE, v.service) : null
  // what the service says, where nothing else is said
  if (service !== null) for (const k of ['duration', 'price']) if (blank(changes[k]) && (was === null || !(k in changes)) && !blank(service.values[k])) out[k] = v[k] = service.values[k]
  if (was === null) for (const [k, d] of [['duration', DEFAULT_LENGTH], ['status', 'confirmed'], ...(by === 'agent' ? [['source', 'kaby']] : [])]) if (blank(v[k])) out[k] = v[k] = d
  if ((minutesOf(v.time) ?? 0) + lengthOf(v) > 1440) return no('time', 'an appointment ends on the day it starts')
  const moved = was === null || !holds(was) || ['staff', 'date', 'time', 'duration', 'service'].some((k) => (v[k] ?? null) !== (was[k] ?? null))
  const refusal = moved ? refusalOf(db, v, id, by === 'agent') : null
  return refusal ?? { ok: true, changes: out }
}

/** Where what is written for visitors starts, when nobody says it. */
const FIRST = Object.freeze({ site_page: 'draft', blog_post: 'draft', form: 'draft', form_answer: 'new', shop_delivery: 'live' })
export function createRow (db, object, values, by, sign) {
  if (plain(values) && Object.hasOwn(FIRST, object) && (values.status ?? null) === null) values = { ...values, status: FIRST[object] }
  if (!plain(values) || !watched(db, object)) return below.createRow(db, object, values, by, sign)
  return db.together(() => {
    const s = settled(db, object, undefined, null, values, by)
    return s.ok ? below.createRow(db, object, s.changes, by, sign) : s
  })
}

const changed = (go) => (db, object, id, changes, by, sign, reason) => {
  if (!plain(changes) || !watched(db, object)) return go(db, object, id, changes, by, sign, reason)
  return db.together(() => {
    const was = db.get(object, id)
    const s = was === null ? { ok: true, changes } : settled(db, object, id, was.values, changes, by)
    return s.ok ? go(db, object, id, s.changes, by, sign, reason) : s
  })
}
export const changeRow = changed(below.changeRow)
export const updateRow = changed(below.updateRow)
export const removeRow = below.removeRow

/** An appointment only comes back to a time that is still free. */
export function restoreRow (db, object, id, by, sign) {
  if (object !== APPOINTMENT || !watched(db, object)) return below.restoreRow(db, object, id, by, sign)
  return db.together(() => {
    const r = below.restoreRow(db, object, id, by, sign)
    return (r.ok ? refusalOf(db, r.record.values, id, false) : null) ?? r
  })
}

/**
 * The free times for a service: `{ ok: true, service, duration, days: [{ date, times: [{ time, staff: [ids] }] }] }`. `staff` keeps to one employee; without it, every working one who does the
 * service. `now` is `{ date, minutes }` here: what is over is not offered. An employee without hours is never free.
 */
export function freeSlots (db, { service: serviceId, staff, from, days = 7, step = SLOT_LIMITS.step }, now) {
  if (![STAFF, TIME_OFF, APPOINTMENT, SERVICE].every((k) => has(db, k))) return no('no_module', 'the Appointments module is not in this base')
  const service = live(db, SERVICE, serviceId)
  if (service === null) return no('not_found', 'no such service')
  const start = blank(from) || from < now.date ? now.date : from
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start))) return no('invalid', 'from is a date like 2027-01-31')
  if (!Number.isInteger(days) || days < 1 || days > SLOT_LIMITS.days) return no('invalid', 'days is between 1 and ' + SLOT_LIMITS.days)
  const does = [].concat(service.values.staff ?? [])
  const team = db.list(STAFF).filter((p) => p.values.status !== 'left' && (does.length === 0 || does.includes(p.id)) && (blank(staff) || p.id === staff))
  if (team.length === 0) return no('nobody', 'nobody does this service')
  const weeks = new Map(team.map((p) => { const h = parseHours(p.values.hours); return [p.id, h.ok ? h.week : null] }))
  const off = db.list(TIME_OFF)
  const services = new Map(db.list(SERVICE).map((s) => [s.id, s]))
  const last = dayAfter(start, days - 1)
  const busy = new Map()
  for (const a of db.list(APPOINTMENT)) {
    const v = a.values
    if (!holds(v) || blank(v.staff) || v.date < start || v.date > last) continue
    const k = v.staff + v.date
    busy.set(k, [...(busy.get(k) ?? []), spanOf(v, services.get(v.service))])
  }
  const length = lengthOf(service.values)
  const whole = length + (service.values.buffer > 0 ? service.values.buffer : 0)
  const out = []
  for (let date = start; date <= last; date = dayAfter(date)) {
    const times = new Map()
    for (const p of team) {
      const taken = busy.get(p.id + date) ?? []
      for (const [a, b] of weeks.get(p.id)?.[weekdayOf(date)] ?? []) {
        for (let t = a; t + length <= b; t += step) {
          if ((date === now.date && t <= now.minutes) || taken.some(([f, u]) => f < t + whole && u > t) || offOn(off, p.id, date, t, t + length) !== undefined) continue
          times.set(t, [...(times.get(t) ?? []), p.id])
        }
      }
    }
    out.push({ date, times: [...times].sort((x, y) => x[0] - y[0]).map(([t, ids]) => ({ time: timeOf(t), staff: ids })) })
  }
  return { ok: true, service: service.id, duration: length, days: out }
}
/** The moment it is on this computer, the way `freeSlots` reads it. */
export const nowHere = (d = new Date()) => ({ date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), minutes: d.getHours() * 60 + d.getMinutes() })
