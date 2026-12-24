// Pays the browser's one open payment page. The provider is the harness's in-memory one, and only its signed webhook activates the plan.
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

export async function completeCheckout (h, owner, workspace) {
  const plan = async () => {
    const r = await h.call('GET', `/v1/workspaces/${workspace}/plan`, { cookie: owner.cookie })
    assert.equal(r.status, 200)
    return r.json()
  }
  const recorded = async () => (await h.db.pool.query(
    'select source, status, quantity, provider_ref from billing.subscriptions where workspace_id = $1', [workspace])).rows
  const checkInactive = async () => {
    assert.notEqual((await plan()).source, 'subscription')
    assert.deepEqual(await recorded(), [])
  }

  assert.equal(h.stripe.sessions.size, 1, 'Expected exactly one checkout')
  const [session] = h.stripe.sessions.values()
  assert.ok(h.stripe.openSessions.has(session.id))
  assert.equal(h.stripe.subscriptions.size, 0)
  assert.equal(session.mode, 'subscription')
  assert.equal(session.client_reference_id, workspace)
  assert.equal(session.metadata.workspace_id, workspace)
  assert.equal(session.metadata.kyb_by, owner.id)
  assert.equal(session.metadata.plan_key, 'trialteam')
  assert.deepEqual(session.line_items.map(l => l.quantity), [3])
  await checkInactive()

  const sub = h.stripe.completeCheckout(session.id)
  // Paid at the provider, but the server has not been told yet.
  await checkInactive()

  const mails = h.mailer.sent.length
  const deliver = async (id, outcome) => {
    const r = await h.webhook('checkout.session.completed', {
      id: session.id, mode: 'subscription', subscription: sub.id, customer: session.customer,
      payment_status: 'paid', metadata: session.metadata
    }, id)
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { received: true, outcome })
  }
  const checkActive = async () => {
    const current = await plan()
    assert.equal(current.source, 'subscription')
    assert.equal(current.status, 'active')
    assert.equal(current.plan.key, 'trialteam')
    assert.equal(current.seats, 3)
    assert.equal(current.member_limit, 3)
    assert.equal(current.interval, session.metadata.interval)
    assert.equal(current.payment_blocked, false)
    assert.ok(current.features.includes('computers'))
    assert.deepEqual(await recorded(), [{ source: 'stripe', status: 'active', quantity: 3, provider_ref: sub.id }])
  }
  await deliver('evt_business_checkout', 'processed')
  await checkActive()
  // The server does not await this mail. Settle it here so later mailbox counts stay exact.
  for (let i = 0; i < 100 && h.mailer.sent.length === mails; i++) await delay(20)
  assert.deepEqual(h.mailer.sent.slice(mails).map(m => m.to), [owner.email])

  // The same event again, then the same payment under another event id.
  await deliver('evt_business_checkout', 'duplicate')
  await deliver('evt_business_checkout_again', 'processed')
  await checkActive()
  assert.equal(h.stripe.subscriptions.size, 1)
  assert.equal(h.stripe.subscriptions.get(sub.id).status, 'active')
  assert.equal(h.mailer.sent.length, mails + 1)
  return sub.id
}
