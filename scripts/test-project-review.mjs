import test from 'node:test'
import assert from 'node:assert/strict'
import { businessLab, ok } from './lib-business-lab.mjs'
import { projectReview } from '../packages/kybernos-db/modules/project-review.mjs'
import { reviewHabit, reviewEffect } from '../packages/kybernos-db/core/review-habit.mjs'

const DAY = 86400000
const context = { purpose: 'budget_review', memory: 'risk_first', skill: 'project_views', allowed: true }
const event = (seq, steps = 4) => ({ seq, steps, kind: 'risk_budget' })

test('Only distinct recent days with a consistent context count', () => {
  const days = [71, 72, 100].map(day => ({ day, reviews: 2, steps: 7 }))
  const detect = (change = {}) => reviewHabit({ now: DAY * 100, days, context, ...change })
  assert.deepEqual(detect(), { kind: 'risk_budget', days: 3, reviews: 6, steps: 21, first: 71, last: 100, windowDays: 30 })
  for (const patch of [{ day: 70 }, { day: 72 }, { day: 101 }, { steps: 3 }, { reviews: 101 }, { text: 'private' }]) {
    assert.equal(detect({ days: [{ ...days[0], ...patch }, ...days.slice(1)] }), null)
  }
  for (const patch of [{ allowed: false }, { memory: 'unknown' }, { skill: null }, { title: 'private' }]) assert.equal(detect({ context: { ...context, ...patch } }), null)
  assert.equal(detect({ actor: 'someone' }), null)
})

test('Effect compares completed reviews, including regressions and half-cent ties', () => {
  const a = { reviews: 8, steps: 17 }, b = { reviews: 1, steps: 2 }
  assert.deepEqual(reviewEffect(a, b), { before: 2.13, after: 2, saved: 0.13 })
  assert.equal(reviewEffect(b, a).saved, -0.13)
  assert.equal(reviewEffect(a, { reviews: 0, steps: 0 }), null)
  assert.equal(reviewEffect(a, { ...b, private: true }), null)
})

async function fixture (t) {
  const state = { time: 20000 * DAY, consent: true, memory: 'risk_first', owner: true, published: false }
  const lab = await businessLab('rule-editor', ({ db, id, service }) => {
    const add = (title, health, budget) => ok(db.create('project', { title, health, budget, currency: 'EUR' }, 'person')).record.id
    const low = add('Low', 'at_risk', 900), high = add('High', 'at_risk', 18000)
    add('Excluded', 'on_track', 90000)
    const start = () => projectReview({ service, db: id, actor: 'owner-001', space: 'fixture', epoch: 'epoch-001', now: () => state.time,
      isPublished: () => state.published,
      lookupGrant: q => state.owner && { ...q, kind: 'person', role: 'owner', status: 'active', write: true },
      lookupConsent: q => ({ ...q, observe: state.consent, suggest: true, measure: true, ...state.patch }),
      lookupContext: q => ({ ...q, ...context, memory: state.memory }),
    })
    return { get: {}, post: [], controls: { start, low, high } }
  })
  t.after(lab.close)
  const seed = () => {
    const s = lab.start()
    ok(s.record(event(1))); state.time += DAY; ok(s.record(event(2))); state.time += DAY; ok(s.record(event(3)))
    return s
  }
  return { ...lab, state, seed }
}

test('Private preview, cancellation, adoption, reopening, measurement and undo never save a shared view', async t => {
  const { db, start, state, low, high } = await fixture(t)
  const fingerprint = db.fingerprint(), views = db.listViews('project')
  const s = start()
  assert.equal(s.record({ ...event(1), title: 'private' }).ok, false)
  ok(s.record(event(1))); assert.equal(s.record(event(1)).ok, false)
  ok(s.record(event(2))); state.time += DAY; ok(s.record(event(3)))
  assert.equal(s.preview().error, 'insufficient')
  state.time += DAY; ok(s.record(event(4)))
  const a = ok(s.preview())
  assert.deepEqual(a.ids, [high, low]); assert.equal(a.evidence.reviews, 4)
  assert.equal(a.scope, 'private_session'); assert.equal(s.open().error, 'inactive')
  ok(s.decide({ token: a.token, action: 'cancel' }))
  assert.equal(s.decide({ token: a.token, action: 'accept' }).error, 'expired')
  const b = ok(s.preview()); b.evidence.steps = 999; b.ids.length = 0
  const accept = { token: b.token, action: 'accept' }
  assert.equal(start().decide(accept).ok, false)
  assert.equal(s.decide({ ...accept, save: true }).ok, false)
  ok(s.decide(accept)); assert.equal(s.decide(accept).ok, false)
  assert.deepEqual(ok(s.open()).ids, [high, low]); assert.equal(ok(s.measure()).effect, null)
  ok(s.record(event(5, 1))); ok(s.record(event(6, 2)))
  assert.deepEqual(ok(s.measure()).effect, { before: 4, after: 1.5, saved: 2.5 })
  ok(s.stop()); assert.equal(s.open().ok, false); assert.equal(s.measure().ok, false)
  assert.equal(db.fingerprint(), fingerprint); assert.deepEqual(db.listViews('project'), views)
})

test('Withdrawal, incompatible context and identity changes erase the session without restarting collection', async t => {
  const { state, seed } = await fixture(t)
  for (const patch of [{ consent: false }, { memory: 'conflict' }, { owner: false }, { published: true }, { patch: { measure: false } }, { patch: { id: 'other-001' } }, { patch: { epoch: 'epoch-002' } }]) {
    const s = seed(), { token } = ok(s.preview()), original = { ...state }
    Object.assign(state, patch)
    assert.equal(s.decide({ token, action: 'accept' }).ok, false)
    Object.assign(state, original, { patch: undefined })
    assert.equal(s.record(event(4)).ok, false); assert.equal(s.preview().ok, false)
  }
  const s = seed(); ok(s.decide({ token: ok(s.preview()).token, action: 'decline' }))
  assert.equal(s.preview().ok, false); assert.equal(s.record(event(4)).ok, false)
})

test('Reject stale, expired or replaced suggestions and currencies that cannot be compared', async t => {
  const { state, seed, db, low } = await fixture(t)
  const s = seed(), ticket = () => ({ token: ok(s.preview()).token, action: 'accept' })
  const first = ticket(), second = ticket()
  assert.equal(s.decide(first).error, 'expired'); state.time += 300000
  assert.equal(s.decide(second).error, 'expired')
  const third = ticket(); ok(db.update('project', low, { budget: 20000 }, 'person'))
  assert.equal(s.decide(third).error, 'changed')
  ok(s.decide(ticket())); assert.equal(ok(s.open()).ids[0], low)
  ok(db.update('project', low, { currency: 'USD' }, 'person'))
  assert.equal(s.open().error, 'mixed-currencies')
  state.time += 28 * DAY; assert.equal(s.measure().ok, false)
})
