// Pays the browser's one open payment page. The provider is the harness's in-memory one, and only its signed webhook activates the plan.
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

async function planOf (h, owner, workspace) {
  const r = await h.call('GET', `/v1/workspaces/${workspace}/plan`, { cookie: owner.cookie })
  assert.equal(r.status, 200)
  return r.json()
}

async function recorded (h, workspace) {
  return (await h.db.pool.query(
    'select source, status, quantity, provider_ref from billing.subscriptions where workspace_id = $1', [workspace])).rows
}

async function checkInactive (h, owner, workspace) {
  assert.notEqual((await planOf(h, owner, workspace)).source, 'subscription')
  assert.deepEqual(await recorded(h, workspace), [])
}

// The one page that can still be paid. The server never reuses a page: a new checkout expires the earlier one.
async function unpaidCheckout (h, owner, workspace) {
  assert.equal(h.stripe.openSessions.size, 1, 'Expected exactly one open checkout')
  const [open] = h.stripe.openSessions
  const session = h.stripe.sessions.get(open)
  assert.equal(session.mode, 'subscription')
  assert.equal(session.client_reference_id, workspace)
  assert.equal(session.metadata.workspace_id, workspace)
  assert.equal(session.metadata.kyb_by, owner.id)
  assert.equal(session.metadata.plan_key, 'trialteam')
  assert.deepEqual(session.line_items.map(l => l.quantity), [3])
  for (const other of h.stripe.sessions.values()) {
    // No state on the open page and only an expiry on the others: none was ever paid.
    assert.deepEqual(h.stripe.sessionState.get(other.id), other.id === open ? undefined : { status: 'expired' })
    assert.equal(other.customer, session.customer)
    assert.deepEqual(other.line_items, session.line_items)
    assert.deepEqual(other.metadata, session.metadata)
  }
  assert.equal(h.stripe.subscriptions.size, 0)
  assert.equal(h.stripe.paymentIntents.size, 0)
  assert.equal(h.stripe.invoicePayments.size, 0)
  await checkInactive(h, owner, workspace)
  return session
}

// Call while the payment page is shown, before going back to its cancel_url. Changes nothing.
export async function checkAbandoned (h, owner, workspace) {
  await unpaidCheckout(h, owner, workspace)
}

// Pays now. The server only learns of it when the returned function is called, once.
export async function completeCheckout (h, owner, workspace) {
  const session = await unpaidCheckout(h, owner, workspace)
  const sub = h.stripe.completeCheckout(session.id)

  return async () => {
    // Paid at the provider, but the server has not been told yet.
    assert.equal(h.stripe.openSessions.size, 0)
    await checkInactive(h, owner, workspace)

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
      const current = await planOf(h, owner, workspace)
      assert.equal(current.source, 'subscription')
      assert.equal(current.status, 'active')
      assert.equal(current.plan.key, 'trialteam')
      assert.equal(current.seats, 3)
      assert.equal(current.member_limit, 3)
      assert.equal(current.interval, session.metadata.interval)
      assert.equal(current.payment_blocked, false)
      assert.ok(current.features.includes('computers'))
      assert.deepEqual(await recorded(h, workspace), [{ source: 'stripe', status: 'active', quantity: 3, provider_ref: sub.id }])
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
}
