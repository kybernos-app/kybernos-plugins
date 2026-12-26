// The work of the office: what a row of Contracts, Recruiting, Fleet and Resources must hold, whoever writes it. Read by team-rows.mjs, which holds the way every rule is run.

import { addDays, addMonths } from '../core/dates.mjs'
import { alone, blank, live, momentNow, no, person, rowsOf, today } from './row-kit.mjs'

export const CONTRACTS = 'contracts'
export const RECRUITING = 'recruiting'
export const FLEET = 'fleet'
export const RESOURCES = 'resources'

/** A document that left for signature: what was sent is what is signed. */
const LEFT = ['sent', 'viewed', 'completed']
const askedFor = (db, contract) => rowsOf(db, 'signature_requests').filter((r) => r.values.contract === contract)
/** The last day a letter must be received by: the end, less the notice. Only a contract that renews by itself has one. */
export const actBy = (v) => (v.renew === 'auto' && !blank(v.end) && v.status === 'active' ? addDays(v.end, -(v.notice ?? 0)) : null)

export const OFFICE = {
  contract: {
    module: CONTRACTS,
    settle (db, c) {
      const v = c.now
      if (c.was === null && blank(v.status)) c.set({ status: 'draft' })
      if (!blank(v.start) && !blank(v.end) && v.end < v.start) return no('dates', 'a contract ends after it starts')
      if (!blank(v.notice) && !(v.notice >= 0)) return no('invalid', 'the notice is a number of days, zero or more')
      if (v.renew === 'auto' && blank(v.end)) return no('dates', 'a contract that renews by itself has an end date: the day it renews')
      const [from, to] = [c.was?.status, c.now.status]
      if (from !== to && ['active', 'ending', 'ended'].includes(to) && alone(c.by, c.sign)) return person(to === 'active' ? 'putting a contract in force' : 'ending a contract')
      if (['body', 'title', 'party', 'amount', 'start', 'end'].some(c.touched) && c.id !== undefined && alone(c.by, c.sign) && ['active', 'ending'].includes(from)) return person('changing a contract in force')
      if (c.touched('body') && c.id !== undefined && askedFor(db, c.id).some((r) => LEFT.includes(r.values.status))) return no('locked', 'this text was sent for signature: write an amendment, or cancel the request first')
      const act = actBy(c.now)
      if (act !== (c.now.act_by ?? null)) c.set({ act_by: act })
    },
    kept: (db, rec) => (askedFor(db, rec.id).some((r) => r.values.status === 'sent' || r.values.status === 'viewed') ? no('waiting', 'this contract is out for signature: cancel the request first') : null),
  },
  signature_requests: {
    module: CONTRACTS,
    settle (db, c) {
      if (!blank(c.now.contract) && c.touched('contract') && live(db, 'contract', c.now.contract) === null) return no('missing', 'no such contract')
    },
  },
  job: {
    module: RECRUITING,
    settle (db, c) {
      if (c.was === null && blank(c.now.status)) c.set({ status: 'draft' })
      if (c.now.status !== 'open' || c.was?.status === 'open') return
      if (alone(c.by, c.sign)) return person('opening a job')
      if (blank(c.now.ad)) return no('no_ad', 'a job needs its advert before it is opened')
    },
  },
  candidate: {
    module: RECRUITING,
    settle (db, c) {
      if (c.was === null) c.set({ ...(blank(c.now.status) ? { status: 'new' } : {}), ...(blank(c.now.date) ? { date: today() } : {}) })
      const [from, to] = [c.was?.status, c.now.status]
      // nobody is refused, met or hired by a machine: it reads, it asks, it writes what was said
      if (from !== to && ['met', 'hired', 'no'].includes(to) && alone(c.by, c.sign)) return person('choosing or refusing an applicant')
      if (from === 'no' && to !== 'no' && alone(c.by, c.sign)) return person('taking an applicant back')
      if (blank(c.now.keep_until)) c.set({ keep_until: addMonths(c.now.date, KEEP_MONTHS) })
    },
  },
  vehicle: {
    module: FLEET,
    settle (db, c) {
      const v = c.now
      if (c.was === null) c.set({ ...(blank(v.status) ? { status: 'on' } : {}), ...(blank(v.kind) ? { kind: 'van' } : {}) })
      if (!blank(v.plate) && c.touched('plate')) {
        const plate = plateOf(v.plate)
        const same = db.list('vehicle').find((x) => x.id !== c.id && plateOf(x.values.plate) === plate)
        if (same !== undefined) return no('plate', 'this plate is the one of ' + same.values.title, { record: same.id })
        c.set({ plate: String(v.plate).trim().toUpperCase() })
      }
      if (!blank(v.km) && v.km < 0) return no('invalid', 'the kilometres are zero or more')
      if (c.touched('km') && !blank(c.was?.km) && (v.km ?? 0) < c.was.km && alone(c.by, c.sign)) return person('lowering the kilometres of a vehicle')
      if (v.status === 'out' && !blank(v.driver)) c.set({ driver: null })
    },
    after: driven,
  },
  vehicle_event: {
    module: FLEET,
    settle (db, c) {
      const v = c.now
      if (live(db, 'vehicle', v.vehicle) === null) return no('no_vehicle', 'say which vehicle this is about')
      if (c.was === null) c.set({ ...(blank(v.status) ? { status: 'todo' } : {}), ...(blank(v.kind) ? { kind: 'service' } : {}) })
      if (!['fine', 'claim'].includes(c.now.kind) || !['date', 'time', 'vehicle', 'kind'].some(c.touched) || c.touched('staff')) return
      // who was driving at that moment, when the history of the vehicle says it
      const d = driverAt(db, v.vehicle, v.date, v.time)
      if (d !== null) c.set({ staff: d })
    },
  },
  vehicle_driver: {
    module: FLEET,
    settle (db, c) {
      if (c.was !== null && ['vehicle', 'staff', 'from', 'until'].some(c.touched) && alone(c.by, c.sign)) return person('changing who drove')
      if (!blank(c.now.until) && !blank(c.now.from) && c.now.until < c.now.from) return no('dates', 'the end is before the start')
    },
  },
  resource: {
    module: RESOURCES,
    settle (db, c) {
      if (c.was === null) c.set({ ...(blank(c.now.status) ? { status: 'off' } : {}), ...(blank(c.now.leave) ? { leave: 'look' } : {}) })
      const [from, to] = [LEAVES.indexOf(c.was?.leave ?? 'look'), LEAVES.indexOf(c.now.leave)]
      if (to > from && alone(c.by, c.sign)) return person('letting an agent do more with a resource')
    },
  },
  resource_event: {
    module: RESOURCES,
    settle (db, c) {
      const v = c.now
      if (live(db, 'resource', v.resource) === null) return no('no_resource', 'say which resource this is about')
      if (c.was !== null && alone(c.by, c.sign)) return no('locked', 'what happened is not rewritten: add a line')
      if (c.was === null) c.set({ ...(blank(v.kind) ? { kind: 'seen' } : {}), ...(blank(v.date) ? { date: today() } : {}) })
      if (!blank(v.hours) && v.hours < 0) return no('invalid', 'the hours are zero or more')
      const price = live(db, 'resource', v.resource)?.values.cost
      if (c.touched('hours') && !c.touched('cost') && !blank(price)) c.set({ cost: blank(v.hours) ? null : Math.round(v.hours * price * 100) / 100 })
    },
    after (db, rec, was, by, sign) {
      const r = rec.deleted === null ? live(db, 'resource', rec.values.resource) : null
      if (r === null || (r.values.seen ?? '') >= rec.values.date) return null
      const next = db.update('resource', r.id, { seen: rec.values.date }, by, sign)
      return next.ok ? null : next
    },
    kept: (db, rec, by, sign) => (alone(by, sign) ? person('deleting what happened') : null),
  },
}
/** How long an application is kept when nothing else is said: two years, what the CNIL recommends for applicants who were not hired. */
export const KEEP_MONTHS = 24
/** What an agent may do with a resource, from the least to the most. */
const LEAVES = ['look', 'ask', 'free']
const plateOf = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** The driver of a vehicle changed: the line of the one before ends, the line of the next one starts. */
function driven (db, rec, was, by, sign) {
  const next = rec.deleted === null ? rec.values.driver ?? null : null
  if (next === (was?.driver ?? null)) return null
  const at = momentNow()
  for (const l of rowsOf(db, 'vehicle_driver')) {
    if (l.values.vehicle !== rec.id || !blank(l.values.until)) continue
    const r = db.update('vehicle_driver', l.id, { until: at }, by, sign)
    if (!r.ok) return r
  }
  if (next === null) return null
  const r = db.create('vehicle_driver', { title: live(db, 'staff', next)?.values.title ?? '?', vehicle: rec.id, staff: next, from: at }, by, sign)
  return r.ok ? null : r
}
/** Who drove that day, at that hour if it is known: the employee, or null when the history does not say, or says two names. */
export function driverAt (db, vehicle, date, time) {
  if (blank(vehicle) || blank(date)) return null
  const hour = /^([01]?\d|2[0-3])[:hH]\s?([0-5]\d)?/.exec(String(time ?? '').trim())
  const at = hour === null ? null : date + ' ' + hour[1].padStart(2, '0') + ':' + (hour[2] ?? '00')
  const on = rowsOf(db, 'vehicle_driver').filter(({ values: v }) => v.vehicle === vehicle && (at === null ? v.from.slice(0, 10) <= date && (blank(v.until) || v.until.slice(0, 10) >= date) : v.from <= at && (blank(v.until) || v.until > at)))
  const who = new Set(on.map((l) => l.values.staff))
  return who.size === 1 ? [...who][0] : null
}

/** The day a contract renews to, when a person keeps it: one more period. */
export const nextEnd = (v) => addMonths(v.end, v.renew_months > 0 ? v.renew_months : 12)

/** Everybody signed (modules/signatures.mjs): the contract is in force from that day. A contract a person already moved further stays where it is. */
export function contractSigned (db, request, date) {
  const c = live(db, 'contract', live(db, 'signature_requests', request)?.values.contract)
  if (c === null || !['draft', 'tosign'].includes(c.values.status)) return null
  const next = { status: 'active', signed_on: date }
  return db.update('contract', c.id, { ...next, act_by: actBy({ ...c.values, ...next }) }, 'esign')
}
