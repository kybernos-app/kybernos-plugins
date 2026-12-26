// kybernos/db#schedule — when each step of each work order can run. Pure: no disk, no clock.
//
// A work center does one job at a time, in its opening hours; a step waits for the one before it, and the first step waits for its parts: those of another work order, those a supplier
// delivers, or those nobody ordered yet. A machine that is down keeps its place until the end of its next working day; planned care takes its slot. A person can say « not before » for a step
// and everything else moves around it.
//
//   const P = scheduleOf(S, { now, nowMs, by })     S from supply.mjs · now = the minutes since midnight, nowMs = the same moment as a timestamp · by = 'due' (the closest promised date first) or 'rank' (the priority of the work orders)
//
// Times are minutes since today's midnight, so 1440 is tomorrow at midnight. Nothing here is stored: the screens and the agent work it out again after every change.
//
//   P.steps   Map(step id → { a, b, center, order, why, pinned })     P.orders  Map(order id → { a, b, late, why, wait })     P.busy  Map(center → [{ w, n, x }] in working minutes)
//
// `why` is `{ k, … }`, which a screen puts in words: doing, busy (by), pinned, after (step), work (order, variant), delivery (variant, date), tobuy (variant, days), nowork (variant), soon.

import { dayNumber } from './dates.mjs'
import { EPS, byDate, daysFrom, plusDays } from './supply.mjs'

export const DAY = 1440
const DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
export const WORK_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri'])
const HORIZON = 730
const CARE = 45 // the minutes a planned care keeps a work center, when nobody says
const LEAD = 7
const blank = (v) => v === undefined || v === null || v === ''
const minutesOf = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? '')); return m === null ? null : Number(m[1]) * 60 + Number(m[2]) }
export const dayOf = (t) => Math.floor(t / DAY)
const weekday = (date) => (((dayNumber(date) + 3) % 7) + 7) % 7

/** The working hours of a center, as conversions between the clock (`t`) and the minutes it has worked since today's midnight (`w`). */
export function hoursOf (center, today) {
  const cap = Math.max(1, Math.min(DAY, (center?.hours > 0 ? center.hours : 7) * 60))
  const open = Math.min(minutesOf(center?.opens) ?? 480, DAY - cap)
  const days = Array.isArray(center?.days) && center.days.length > 0 ? center.days : WORK_DAYS
  const first = weekday(today)
  const works = (d) => days.includes(DAYS[(((first + d) % 7) + 7) % 7])
  return {
    cap, open, works,
    toWork (t) {
      const d = dayOf(t)
      if (d < 0) return 0
      let w = 0
      for (let i = 0; i < d; i++) if (works(i)) w += cap
      return w + (works(d) ? Math.max(0, Math.min(cap, t - d * DAY - open)) : 0)
    },
    /** `end`: the moment something ends, at the close of a day rather than at the opening of the next one. */
    toTime (w, end = false) {
      for (let d = 0; d < HORIZON; d++) {
        if (!works(d)) continue
        if (w < cap || (end && w <= cap)) return d * DAY + open + w
        w -= cap
      }
      return HORIZON * DAY
    },
  }
}

/** The minutes spent on a step, the running clock included. `nowMs` is the time it is. */
export const spentOf = (step, nowMs) => (step.spent || 0) + (step.status === 'doing' && !blank(step.since) ? Math.max(0, (nowMs - Date.parse(step.since)) / 60000) : 0)

/** The breakdown that keeps an equipment down, and the equipment that keeps a work center down. */
export const downJob = (S, equipment) => S.of('care_job', 'equipment', equipment).find((j) => j.kind === 'down' && j.status !== 'done')
export const downAt = (S, center) => S.of('equipment', 'center', center).find((e) => downJob(S, e.id) !== undefined)

export function scheduleOf (S, { now, nowMs = 0, by = 'due' }) {
  const { today } = S
  const steps = new Map()
  const orders = new Map()
  const centers = S.T('work_center')
  const hours = new Map(centers.map((c) => [c.id, hoursOf(c, today)]))
  const busy = new Map(centers.map((c) => [c.id, []]))
  const clock = (date) => daysFrom(date, today) * DAY
  const opening = (date) => clock(date) + 480

  /** The first free place that is long enough, from `t` on. */
  const place = (center, t, n, x) => {
    const b = busy.get(center)
    if (b === undefined) return { a: t, b: t + n, by: null }
    const H = hours.get(center)
    let w = Math.max(H.toWork(t), H.toWork(now))
    let who = null
    for (const y of b) {
      if (y.w + y.n <= w) continue
      if (w + n <= y.w) break
      w = y.w + y.n
      who = y.x
    }
    b.push({ w, n, x })
    b.sort((p, q) => p.w - q.w)
    return { a: H.toTime(w), b: H.toTime(w + n, true), by: who }
  }
  /** What a step still takes: its time less what was spent, or less what was already made when nobody ran its clock. */
  const rest = (s) => { const o = S.get('production', s.production); const part = o?.quantity > 0 ? Math.min(1, S.leftOf(o) / o.quantity) : 1; return Math.max(5, Math.min((s.plan || 0) - spentOf(s, nowMs), (s.plan || 0) * part)) }
  const work = S.openWork()

  for (const c of centers) {
    if (downAt(S, c.id) === undefined) continue
    const H = hours.get(c.id)
    place(c.id, now, (H.works(0) ? H.cap - H.toWork(now) : 0) + H.cap, { k: 'down' })
  }
  for (const o of work) for (const s of S.stepsOf(o.id)) if (s.status === 'doing') steps.set(s.id, { ...place(s.center, now, rest(s), { k: 'order', order: o.id }), why: { k: 'doing' }, center: s.center, order: o.id, pinned: false })
  for (const j of S.T('care_job')) {
    if (j.kind === 'down' || j.status === 'done' || blank(j.date)) continue
    const center = S.get('equipment', j.equipment)?.center
    if (blank(center) || downAt(S, center) !== undefined) continue
    steps.set(j.id, { ...place(center, Math.max(now, opening(j.date)), CARE, { k: 'care' }), why: { k: 'care' }, center, order: null, care: true, title: j.title, pinned: false })
  }

  const rank = (o) => o.rank ?? 1e9
  const first = (a, b) => (b.status === 'doing') - (a.status === 'doing') || (by === 'due' ? byDate(a.due, b.due) : 0) || rank(a) - rank(b) || a.at - b.at
  work.sort(first)

  const visit = (o) => {
    if (orders.has(o.id)) return orders.get(o.id)
    const r = { order: o.id, a: 0, b: 0, wait: now, why: null, late: 0 }
    orders.set(o.id, r)
    const list = S.stepsOf(o.id)
    const begun = list.some((s) => (s.status || 'todo') !== 'todo')
    if (!begun) {
      for (const need of S.needsOf(o.id)) {
        if (need.state === 'ok') continue
        let miss = need.n - need.have
        let t = now
        let why = null
        for (const q of work) {
          if (miss <= EPS || q.variant !== need.variant || q === o) continue
          const e = visit(q)
          if (e.b > t) { t = e.b; why = { k: 'work', order: q.id, variant: need.variant } }
          miss -= S.leftOf(q)
        }
        if (miss > EPS) {
          const due = S.T('purchase_line').filter((l) => l.variant === need.variant && S.lineLeft(l) > 0 && S.get('purchase_order', l.order)?.status === 'ordered')
            .map((l) => { const d = S.get('purchase_order', l.order).due ?? plusDays(today, LEAD); return { date: d > today ? d : plusDays(today, 1), q: S.lineLeft(l) } }).sort((a, b) => (a.date < b.date ? -1 : 1))
          for (const p of due) {
            if (miss <= EPS) break
            if (opening(p.date) > t) { t = opening(p.date); why = { k: 'delivery', variant: need.variant, date: p.date } }
            miss -= p.q
          }
        }
        if (miss > EPS && S.bomOf(need.variant) === undefined) {
          const days = S.get('contact', S.supplierOf(need.variant)?.contact)?.lead || LEAD
          const T = opening(plusDays(today, days))
          r.buy = true
          if (T > t) { t = T; why = { k: 'tobuy', variant: need.variant, days } }
        } else if (miss > EPS) { r.make = true; why = { k: 'nowork', variant: need.variant } }
        if (t > r.wait || (why !== null && r.why === null)) { r.wait = Math.max(t, r.wait); r.why = why }
      }
    }
    let end = 0
    let before = null
    let last = null
    let held = null
    for (const s of list) {
      if (s.status === 'done') continue
      let e = steps.get(s.id)
      if (e === undefined) {
        const pin = blank(s.pin) ? 0 : clock(s.pin) + (minutesOf(s.pin_time) ?? hours.get(s.center)?.open ?? 480)
        const from = Math.max(now, end, begun ? 0 : r.wait, pin)
        e = place(s.center, from, rest(s), { k: 'order', order: o.id })
        const H = hours.get(s.center)
        const moved = H !== undefined && e.by !== null && H.toWork(e.a) - H.toWork(from) > 1
        e.why = moved ? { k: 'busy', by: e.by } : pin > 0 && pin === from ? { k: 'pinned' } : end > 0 && from === end ? { k: 'after', step: before } : r.why ?? { k: 'soon' }
        Object.assign(e, { center: s.center, order: o.id, pinned: !blank(s.pin) })
        steps.set(s.id, e)
      }
      if (r.a === 0) r.a = e.a
      end = Math.max(end, e.b)
      before = s.id
      last = e
      // what really held it: a step that only follows another one says nothing about it
      if (!['doing', 'soon', 'after'].includes(e.why.k)) held = e.why
    }
    r.b = end || r.wait
    r.late = blank(o.due) ? 0 : Math.max(0, dayOf(r.b) - daysFrom(o.due, today))
    if (r.why === null) r.why = held ?? (last !== null && last.why.k === 'after' ? last.why : null)
    return r
  }
  for (const o of work) visit(o)

  /** The share of a day a work center is busy, 0 to 1. Only what is left of today counts for today. */
  const load = (center, d) => {
    const H = hours.get(center)
    if (H === undefined || d < 0 || !H.works(d)) return 0
    const from = H.toWork(d * DAY + H.open)
    const cap = d === 0 ? H.cap - H.toWork(now) : H.cap
    const n = (busy.get(center) ?? []).reduce((m, y) => m + Math.max(0, Math.min(y.w + y.n, from + H.cap) - Math.max(y.w, from)), 0)
    return cap > 0 ? n / cap : 0
  }
  /** The pieces a step has done at a time: what is known now, then what the schedule says. */
  const doneAt = (s, o, t) => {
    const q = o.quantity || 0
    if (s.status === 'done') return q
    const e = steps.get(s.id)
    // what was declared went through every step, whether somebody ran its clock or not
    const made = q ? Math.min(1, S.madeOf(o.id) / q) : 0
    const start = s.status === 'doing' ? Math.max(made, Math.min(0.98, spentOf(s, nowMs) / (s.plan || 1))) : made
    if (e === undefined || t <= e.a) return Math.floor(start * q + 1e-6)
    if (t >= e.b) return q
    const H = hours.get(s.center)
    const [a, b, w] = H === undefined ? [e.a, e.b, t] : [H.toWork(e.a), H.toWork(e.b), H.toWork(t)]
    return Math.floor((start + (1 - start) * (w - a) / Math.max(1, b - a)) * q + 1e-6)
  }
  /**
   * The workshop at a time: for each center what waits before it (`in`), what is done and waits for the next step (`out`), what runs, and whether it is down. The pieces of a first step are
   * there once its parts are.
   */
  const floorAt = (t) => {
    const m = new Map(centers.map((c) => [c.id, { center: c.id, in: 0, out: 0, before: [], after: [], now: null, down: t < now + DAY && downAt(S, c.id) !== undefined, care: null }]))
    for (const o of work) {
      const list = S.stepsOf(o.id)
      const O = orders.get(o.id)
      const begun = list.some((y) => (y.status || 'todo') !== 'todo')
      list.forEach((s, i) => {
        const x = m.get(s.center)
        if (x === undefined) return
        const e = steps.get(s.id)
        const d = doneAt(s, o, t)
        const came = i > 0 ? doneAt(list[i - 1], o, t) : begun || (O !== undefined && t >= O.wait && e !== undefined && t >= e.a - 120) ? o.quantity : 0
        const next = list[i + 1]
        const wait = came - d
        const gone = d - (next !== undefined ? doneAt(next, o, t) : t === now ? S.madeOf(o.id) : d)
        if (wait > 0) { x.in += wait; x.before.push({ order: o.id, step: s.id, n: wait }) }
        if (gone > 0) { x.out += gone; x.after.push({ order: o.id, step: s.id, n: gone, next: next?.id ?? null }) }
        if (e !== undefined && !x.down && t >= e.a && t < e.b) x.now = { order: o.id, step: s.id, done: d, until: e.b }
      })
    }
    for (const e of steps.values()) if (e.care && t >= e.a && t < e.b) { const x = m.get(e.center); if (x !== undefined) x.care = e.title }
    return m
  }
  /** `t` moved by `n` working minutes of a center (the first one when none is said). */
  const later = (n, center = centers[0]?.id) => { const H = hours.get(center) ?? hoursOf(null, today); return H.toTime(H.toWork(now) + n) }
  return { now, steps, orders, busy, hours, load, doneAt, floorAt, later, work }
}

// ── care of the equipment ────────────────────────────────────────────────────────────────────────────────────

/** The hours an equipment ran: its meter at the start, then the time spent at its work center since it was written down. */
export const hoursRun = (S, equipment) => Math.round(((equipment.meter || 0) + (blank(equipment.center) ? 0 : S.of('production_step', 'center', equipment.center).filter((s) => s.at >= equipment.at).reduce((n, s) => n + (s.spent || 0), 0) / 60)) * 10) / 10
/** What is left before a planned care: `{ left, unit, late, next }`, in days or in running hours; `next` is its date when it is counted in days. */
export function careLeft (S, plan) {
  if (plan.unit === 'hours') {
    const e = S.get('equipment', plan.equipment)
    const left = Math.round(((plan.every || 0) - ((e === undefined ? 0 : hoursRun(S, e)) - (plan.last_hours || 0))) * 10) / 10
    return { left, unit: 'hours', late: left <= 0, next: null }
  }
  const next = plusDays(blank(plan.last) ? S.today : plan.last, plan.every || 0)
  const left = daysFrom(next, S.today)
  return { left, unit: 'days', late: left <= 0, next }
}
/** `down`, `care` (one is due) or `ok`. */
export const equipmentState = (S, id) => (downJob(S, id) !== undefined ? 'down' : S.of('care_plan', 'equipment', id).some((p) => careLeft(S, p).late) ? 'care' : 'ok')
