// Which days count for a time off, which hours are over the week, and what goes to the payroll office. Pure: no disk, no clock. The page and the host read the same numbers here.

import { dayNumber } from './dates.mjs'
import { dayAfter, parseHours, weekdayOf } from './hours.mjs'

const blank = (v) => v === undefined || v === null || v === ''
/** Two decimals: an hour is entered by quarters, a day by halves. */
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100
export const daysBetween = (a, b) => dayNumber(b) - dayNumber(a)
export const mondayOf = (date) => dayAfter(date, -weekdayOf(date))

/** Seven yes or no, Monday first. Somebody whose hours were never written works from Monday to Friday. */
export function worksOn (hours) {
  const r = parseHours(hours)
  const week = r.ok ? r.week.map((spans) => spans.length > 0) : []
  return week.some(Boolean) ? week : [true, true, true, true, true, false, false]
}
/** The minutes planned for each day of the week, Monday first; seven hours a day when they were never written. */
export function plannedOn (hours) {
  const r = parseHours(hours)
  const week = r.ok ? r.week.map((spans) => spans.reduce((n, [a, b]) => n + b - a, 0)) : []
  return week.some((n) => n > 0) ? week : [420, 420, 420, 420, 420, 0, 0]
}

/**
 * The days of a time off that count, in order. `count`:
 *   worked   the days this person works
 *   open     from Monday to Saturday, from the first day they would have worked to the day before they are back (the usual French count of paid leave)
 * A closed day (`closed`, a set of dates) never counts. Half a day counts for a half, on the days the person works.
 */
export function countedDays ({ hours, closed = new Set(), count = 'worked', from, until, period = 'day' }) {
  const works = worksOn(hours)
  const at = (d) => works[weekdayOf(d)] && !closed.has(d)
  const last = blank(until) ? from : until
  if (blank(from) || last < from || daysBetween(from, last) > 400) return { days: 0, dates: [] }
  const dates = []
  if (count !== 'open' || period === 'am' || period === 'pm') for (let d = from; d <= last; d = dayAfter(d)) { if (at(d)) dates.push(d) }
  else {
    let first = from
    while (first <= last && !at(first)) first = dayAfter(first)
    if (first > last) return { days: 0, dates: [] }
    let end = last
    for (let i = 0; i < 14 && !at(dayAfter(end)); i++) end = dayAfter(end)
    for (let d = first; d <= end; d = dayAfter(d)) if (weekdayOf(d) !== 6 && !closed.has(d)) dates.push(d)
  }
  return { days: dates.length * (period === 'am' || period === 'pm' ? 0.5 : 1), dates }
}
/** How a kind of time off is counted for this person: only paid leave has the two ways. */
export const countOf = (kind, staff) => (kind === 'cp' && (blank(staff?.leave_count) || staff.leave_count === 'open') ? 'open' : 'worked')
/** The kinds that have a balance. */
export const COUNTERS = Object.freeze(['cp', 'rtt'])
export const EARNED_A_MONTH = 2.5

/** The French public holidays of a year: `[[date, { en, fr }]]`. Easter is worked out (Meeus). */
export function frenchHolidays (year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  const easter = year + '-' + String(Math.floor(n / 31)).padStart(2, '0') + '-' + String(n % 31 + 1).padStart(2, '0')
  return [[year + '-01-01', { en: 'New Year’s Day', fr: 'Jour de l’an' }], [dayAfter(easter, 1), { en: 'Easter Monday', fr: 'Lundi de Pâques' }], [year + '-05-01', { en: 'Labour Day', fr: 'Fête du Travail' }], [year + '-05-08', { en: 'Victory in Europe Day', fr: 'Victoire 1945' }], [dayAfter(easter, 39), { en: 'Ascension Day', fr: 'Ascension' }], [dayAfter(easter, 50), { en: 'Whit Monday', fr: 'Lundi de Pentecôte' }],
    [year + '-07-14', { en: 'Bastille Day', fr: 'Fête nationale' }], [year + '-08-15', { en: 'Assumption Day', fr: 'Assomption' }], [year + '-11-01', { en: 'All Saints’ Day', fr: 'Toussaint' }], [year + '-11-11', { en: 'Armistice Day', fr: 'Armistice 1918' }], [year + '-12-25', { en: 'Christmas Day', fr: 'Noël' }]].sort((x, y) => (x[0] < y[0] ? -1 : 1))
}

/** Hours over the week: the first eight at 25 %, the others at 50 %. `base` is where they start. */
export const OVERTIME = Object.freeze({ base: 35, first: 8 })
export function overtimeOf (hours, base = OVERTIME.base) {
  const over = Math.max(0, round2(hours - base))
  return { ot25: round2(Math.min(over, OVERTIME.first)), ot50: round2(Math.max(0, over - OVERTIME.first)) }
}
/** The Sundays of a month, « 2027-01 »: a week belongs to the month it ends in. */
export function weeksOf (month) {
  const out = []
  for (let d = dayAfter(mondayOf(month + '-01'), 6); d.slice(0, 7) <= month; d = dayAfter(d, 7)) if (d.slice(0, 7) === month) out.push([dayAfter(d, -6), d])
  return out
}
export const lastDayOf = (month) => { const [y, m] = month.split('-').map(Number); return dayAfter((m === 12 ? y + 1 : y) + '-' + String(m % 12 + 1).padStart(2, '0') + '-01', -1) }
export const isMonth = (t) => typeof t === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(t)

/** What keeps a month from going to the payroll office: people without a number, items to check, natures without a code. `items`, `staff`, `codes` are plain rows with their id. */
export function payTroubles ({ items, staff, codes }) {
  const kept = items.filter((i) => i.status !== 'out')
  const known = new Set(codes.map((c) => c.kind))
  return {
    refs: staff.filter((s) => blank(s.payref) && kept.some((i) => i.staff === s.id)).map((s) => s.id),
    checks: kept.filter((i) => i.status === 'check').map((i) => i.id),
    codes: [...new Set(kept.map((i) => i.kind))].filter((k) => !known.has(k)),
  }
}
const cell = (v) => { const t = String(v ?? '').replace(/^[=+@\t\r]+/, ''); return /[;"\n]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t }
const comma = (v) => (blank(v) ? '' : String(v).replace('.', ','))
/** The file for the payroll office: one line per item, separated by semicolons, numbers with a comma. */
export function payFile ({ month, items, staff, codes }) {
  const ref = new Map(staff.map((s) => [s.id, s.payref]))
  const code = new Map(codes.map((c) => [c.kind, c.title]))
  return ['matricule;code;quantite;montant;mois', ...items.filter((i) => i.status !== 'out').map((i) => [cell(ref.get(i.staff)), cell(code.get(i.kind)), comma(blank(i.amount) ? i.quantity : ''), comma(i.amount), month].join(';'))].join('\n') + '\n'
}
