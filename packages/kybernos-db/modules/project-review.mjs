// An optional, owner-only host session. Never mount this object directly as a request handler.
import { randomUUID } from 'node:crypto'
import { reviewHabit, reviewEffect } from '../core/review-habit.mjs'
import { ask, says, isPerson, refuse, projectApproval } from './project-approval.mjs'
import { makeProjectViews } from './project-views.mjs'

const DAY = 86400000
const context = { purpose: 'budget_review', memory: 'risk_first', skill: 'project_views', allowed: true }
const spec = {
  name: 'Budget review', kind: 'table', columns: ['title', 'health', 'budget', 'currency'],
  filter: { conj: 'and', items: [{ k: 'health', op: 'is', v: 'at_risk' }] }, sorts: [{ k: 'budget', dir: 'desc' }],
}

/** Bind a single authenticated session and consent epoch. Only the trusted host records completed reviews. */
export function projectReview ({ actor, epoch, lookupConsent, lookupContext, now = Date.now, ...ports }) {
  const { actorOf, openBase } = projectApproval(ports)
  const scope = { db: ports.db, space: ports.space, id: actor, epoch }
  const days = new Map()
  let first, last, pending, baseline, after, sequence = 0, closed = false
  function stop () {
    days.clear(); pending = baseline = after = undefined; closed = true
    return { ok: true }
  }
  function permits () {
    if (closed || !isPerson(actor) || typeof epoch !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(epoch)) return false
    if (!says(ask(lookupConsent, { ...scope }), { ...scope, observe: true, suggest: true, measure: true })) return false
    if (actorOf(actor)?.role !== 'owner') return false
    return says(ask(lookupContext, { ...scope }), { ...scope, ...context })
  }
  function guard (fn) {
    return input => {
      try {
        if (!permits()) { stop(); return refuse('forbidden') }
        const time = now(), db = openBase()
        if (!db || !Number.isSafeInteger(time) || time < 0 || time > 8.64e15 || time < last || Math.floor(time / DAY) - Math.floor(first / DAY) >= 30) {
          stop(); return refuse('unavailable')
        }
        first ??= time; last = time
        const day = Math.floor(time / DAY)
        const result = fn(input, { time, day, db })
        if (closed) return { ok: true, stopped: true }
        if (!permits() || openBase() !== db) { stop(); return refuse('forbidden') }
        return result
      } catch { stop(); return refuse('unavailable') }
    }
  }
  // Use the canonical evaluator. Its shared-save ticket never reaches a caller or survives this call.
  function simulate ({ db, time }) {
    const views = makeProjectViews({ db, authorize: permits, now: () => time })
    const result = views.preview({ actor, view: spec })
    if (!result.ok) return result
    views.cancel({ actor, token: result.token })
    return { ok: true, view: result.view, ids: result.ids, scope: 'private_session' }
  }
  const record = guard((event, { day }) => {
    const { seq, steps, kind } = event ?? {}
    if (!says(event, { seq, steps, kind }) || !Number.isSafeInteger(seq) || seq <= sequence ||
      !Number.isInteger(steps) || steps > 20 || steps < (baseline ? 1 : 2) || kind !== 'risk_budget') return refuse('invalid')
    const bucket = after ?? days.get(day) ?? { day, steps: 0, reviews: 0 }
    if (bucket.reviews >= (baseline ? 3000 : 100)) return refuse('limit')
    sequence = seq; bucket.reviews++; bucket.steps += steps
    if (!baseline) days.set(day, bucket)
    pending = undefined
    return { ok: true }
  })
  const preview = guard((_, state) => {
    pending = undefined
    if (baseline) return refuse('active')
    const evidence = reviewHabit({ now: state.time, days: [...days.values()], context })
    if (!evidence) return refuse('insufficient')
    const result = simulate(state)
    if (!result.ok) return result
    const token = randomUUID(), expiresAt = state.time + 300000
    pending = { token, expiresAt, fingerprint: state.db.fingerprint(), evidence: { ...evidence }, day: state.day }
    return { ...result, token, expiresAt, evidence, reason: { ...context }, hypothesis: 'fewer_steps', undo: 'stop' }
  })
  const decide = guard((input, { db, time, day }) => {
    const { token, action } = input ?? {}
    if (!says(input, { token, action }) || !['cancel', 'decline', 'accept'].includes(action)) return refuse('invalid')
    const seen = pending
    if (!seen || seen.token !== token) return refuse('expired')
    pending = undefined
    if (action === 'decline') return stop()
    if (action === 'cancel') return { ok: true }
    if (time >= seen.expiresAt || day !== seen.day) return refuse('expired')
    if (db.fingerprint() !== seen.fingerprint) return refuse('changed')
    baseline = { reviews: seen.evidence.reviews, steps: seen.evidence.steps }
    after = { reviews: 0, steps: 0 }; days.clear()
    return { ok: true, scope: 'private_session' }
  })
  return Object.freeze({ record, preview, decide, stop,
    open: guard((_, state) => baseline ? simulate(state) : refuse('inactive')),
    measure: guard(() => baseline ? { ok: true, before: { ...baseline }, after: { ...after }, effect: reviewEffect(baseline, after) } : refuse('inactive')),
  })
}
