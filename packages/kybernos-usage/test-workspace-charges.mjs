// Pure receipt reconciliation: isolation, conflicts/duplicates, window/account/currency guards, nano-USD integers.
//   node packages/kybernos-usage/test-workspace-charges.mjs
import assert from 'node:assert/strict'
import { reconcileWorkspaceCharges } from './workspace-charges.mjs'

const W = { id: 'win-1', billingAccountId: 'acct-1', startMs: 1000, endMs: 2000, planAllowanceNano: 1000 }
const att = (requestId, workspaceId, extra = {}) => ({ requestId, workspaceId, billingAccountId: 'acct-1', funding: 'plan', ...extra })
const server = (requestId, amountNano, extra = {}) => ({
  requestId, kind: 'server_billing', billingAccountId: 'acct-1', windowId: 'win-1', occurredAt: 1500, amountNano, ...extra,
})
const provider = (requestId, currency, amountNano, extra = {}) => ({
  requestId, kind: 'provider_charge', billingAccountId: 'acct-1', windowId: 'win-1', occurredAt: 1500, currency, amountNano, ...extra,
})
let passed = 0
const ok = (label) => { passed += 1; console.log('  ✓ ' + label) }

// Isolation: workspaces, funding types and currencies never bleed into each other.
{
  const r = reconcileWorkspaceCharges({
    window: W,
    attributions: [
      att('a', 'ws-A'), att('b', 'ws-A'), att('c', 'ws-B'),
      att('d', 'ws-A', { funding: 'byok' }), att('e', 'ws-A', { funding: 'byok' }), att('f', 'ws-B', { funding: 'byok' }),
    ],
    receipts: [
      server('a', 100), server('b', 250), server('c', 1000),
      provider('d', 'USD', 123), provider('e', 'EUR', 456), provider('f', 'USD', 50),
    ],
  })
  assert.deepEqual(r, {
    ok: true,
    windowId: 'win-1',
    rejectedReceipts: 0,
    workspaces: [
      {
        workspaceId: 'ws-A',
        plan: { usedNano: 350, percent: { numerator: '35', denominator: '1' } },
        byok: [{ currency: 'EUR', amountNano: 456 }, { currency: 'USD', amountNano: 123 }],
      },
      {
        workspaceId: 'ws-B',
        plan: { usedNano: 1000, percent: { numerator: '100', denominator: '1' } },
        byok: [{ currency: 'USD', amountNano: 50 }],
      },
    ],
  })
  ok('workspace, funding and currency aggregates are isolated')
}

// Exact percent rationals (integer arithmetic, reduced), nano-USD, zero evidence and canonical string amounts.
{
  const call = (allowance, amounts) => reconcileWorkspaceCharges({
    window: { ...W, planAllowanceNano: allowance },
    attributions: amounts.map((_, i) => att('a' + i, 'ws-A')),
    receipts: amounts.map((amount, i) => server('a' + i, amount)),
  }).workspaces[0]
  assert.deepEqual(call(3, [1]).plan, { usedNano: 1, percent: { numerator: '100', denominator: '3' } })
  assert.deepEqual(call('8', ['1']).plan, { usedNano: 1, percent: { numerator: '25', denominator: '2' } })
  assert.deepEqual(call(7, ['1', '2']).plan, { usedNano: 3, percent: { numerator: '300', denominator: '7' } })
  assert.deepEqual(call(1000, [0]).plan, { usedNano: 0, percent: { numerator: '0', denominator: '1' } })
  assert.deepEqual(call('9007199254740991', ['1']).plan, { usedNano: 1, percent: { numerator: '100', denominator: '9007199254740991' } })
  const huge = call('9007199254740990100', ['9007199254740990000', '100'])
  assert.deepEqual(huge.plan, { usedNano: '9007199254740990100', percent: { numerator: '100', denominator: '1' } })
  const sums = reconcileWorkspaceCharges({
    window: W,
    attributions: [att('x', 'ws-A', { funding: 'byok' }), att('y', 'ws-A', { funding: 'byok' })],
    receipts: [provider('x', 'USD', '1'), provider('y', 'USD', '2')],
  })
  assert.deepEqual(sums.workspaces[0].byok, [{ currency: 'USD', amountNano: 3 }])
  ok('percent is an exact reduced rational and nano-unit sums use integers or canonical decimal strings')
}

// Missing receipts: partial sums are never reported and unavailable is null, never zero.
{
  const r = reconcileWorkspaceCharges({
    window: W,
    attributions: [
      att('a', 'ws-A'), att('b', 'ws-B'), att('c', 'ws-C', { funding: 'byok' }), att('d', 'ws-B', { funding: 'byok' }),
    ],
    receipts: [server('a', 500), provider('d', 'USD', 20)],
  })
  assert.deepEqual(r, {
    ok: true,
    windowId: 'win-1',
    rejectedReceipts: 0,
    workspaces: [
      { workspaceId: 'ws-A', plan: { usedNano: 500, percent: { numerator: '50', denominator: '1' } }, byok: [] },
      { workspaceId: 'ws-B', plan: null, byok: [{ currency: 'USD', amountNano: 20 }] },
      { workspaceId: 'ws-C', plan: null, byok: null },
    ],
  })
  ok('missing receipts yield null for the affected funding field, never a partial or zero amount')
}

// A BYOK-only workspace has no plan evidence (plan null), while a verified zero plan receipt is a real zero.
{
  const r = reconcileWorkspaceCharges({
    window: W,
    attributions: [att('by', 'ws-A', { funding: 'byok' }), att('p', 'ws-B')],
    receipts: [provider('by', 'USD', 7), server('p', '0')],
  })
  assert.deepEqual(r.workspaces, [
    { workspaceId: 'ws-A', plan: null, byok: [{ currency: 'USD', amountNano: 7 }] },
    { workspaceId: 'ws-B', plan: { usedNano: 0, percent: { numerator: '0', denominator: '1' } }, byok: [] },
  ])
  ok('no plan evidence is null; a verified zero-amount plan receipt is zero')
}

// Unsigned canonical integers only: no floats, signs, whitespace, exponents or leading zeros.
{
  for (const bad of ['01', '00', '1.0', ' 1', '1 ', '+1', '-1', '1e3', 1.5, -1, -0, NaN, Infinity, null, undefined, true, {}]) {
    const r = reconcileWorkspaceCharges({
      window: W,
      attributions: [att('a', 'ws-A')],
      receipts: [server('a', bad)],
    })
    assert.equal(r.workspaces[0].plan, null, 'amount rejected: ' + String(bad))
    assert.equal(r.rejectedReceipts, 1, 'amount counted rejected: ' + String(bad))
  }
  for (const bad of ['01', '1.5', ' 10', 1.5, -1, 0, '0', null]) {
    assert.deepEqual(reconcileWorkspaceCharges({ window: { ...W, planAllowanceNano: bad }, attributions: [], receipts: [] }), { ok: false, error: 'invalid_window' })
  }
  ok('amounts/allowance must be canonical unsigned integers or non-negative safe integers; floats are refused')
}

// Attribution integrity: malformed, wrong account, duplicate, conflict and whitespace-padded ids fail closed.
{
  const base = { window: W, receipts: [] }
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [{ requestId: 'a', workspaceId: 'ws-A', billingAccountId: 'acct-1' }] }), { ok: false, error: 'invalid_attribution' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [att('a', 'ws-A'), att('a', 'ws-A')] }), { ok: false, error: 'duplicate_attribution' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [att('a', 'ws-A'), att('a', 'ws-B')] }), { ok: false, error: 'conflicting_attribution' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [att('a', 'ws-A'), att('a', 'ws-A', { funding: 'byok' })] }), { ok: false, error: 'conflicting_attribution' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [att('a', 'ws-A', { billingAccountId: 'acct-2' })] }), { ok: false, error: 'attribution_account_mismatch' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: 'nope' }), { ok: false, error: 'invalid_attributions' })
  for (const bad of [att(' a', 'ws-A'), att('a ', 'ws-A'), att('a', ' ws-A'), att('a', 'ws-A '), att('a', 'ws-A', { billingAccountId: ' acct-1' })]) {
    assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [bad] }), { ok: false, error: 'invalid_attribution' }, JSON.stringify(bad))
  }
  assert.deepEqual(reconcileWorkspaceCharges({ window: { ...W, id: 'win-1 ' }, attributions: [], receipts: [] }), { ok: false, error: 'invalid_window' })
  assert.deepEqual(reconcileWorkspaceCharges({ window: { ...W, billingAccountId: ' acct-1' }, attributions: [], receipts: [] }), { ok: false, error: 'invalid_window' })
  assert.deepEqual(reconcileWorkspaceCharges({ window: { ...W, endMs: 1000 }, attributions: [], receipts: [] }), { ok: false, error: 'invalid_window' })
  assert.deepEqual(reconcileWorkspaceCharges({ ...base, attributions: [], receipts: 'nope' }), { ok: false, error: 'invalid_receipts' })
  ok('missing/malformed/duplicate/conflicting attribution, padded ids and invalid window/receipts fail closed')
}

// Receipt rejection: duplicate/conflict, wrong account/window, stale, estimate, currency and funding mismatch.
{
  const run = (receipts, attributions = [att('a', 'ws-A')]) => reconcileWorkspaceCharges({ window: W, attributions, receipts })
  let r = run([server('a', 10), server('a', 10)])
  assert.deepEqual(r, { ok: true, windowId: 'win-1', rejectedReceipts: 2, workspaces: [{ workspaceId: 'ws-A', plan: null, byok: [] }] })
  r = run([server('a', 10), server('a', 20)])
  assert.equal(r.workspaces[0].plan, null)
  assert.equal(r.rejectedReceipts, 2)
  for (const bad of [
    server('a', 10, { billingAccountId: 'acct-2' }),
    server('a', 10, { windowId: 'win-2' }),
    server('a', 10, { occurredAt: 999 }),
    server('a', 10, { occurredAt: 2000 }),
    server(' a', 10),
    server('a', 10, { windowId: 'win-1 ' }),
    server('a', 10, { billingAccountId: 'acct-1 ' }),
  ]) {
    const x = run([bad])
    assert.equal(x.workspaces[0].plan, null, JSON.stringify(bad))
    assert.equal(x.rejectedReceipts, 1, JSON.stringify(bad))
  }
  assert.equal(run([server('a', 10, { occurredAt: 1000 })]).workspaces[0].plan.usedNano, 10)
  for (const bad of [
    server('a', 10, { kind: 'estimate' }),
    server('a', 10, { estimate: true, verified: true }),
    server('a', 10, { estimated: true, trusted: true }),
    server('a', 10, { isEstimate: true }),
    server('a', 10, { verified: false }),
    server('a', 10, { trusted: false }),
    server('a', 10, { authoritative: false }),
    server('a', 10, { stale: true }),
  ]) {
    const x = run([bad])
    assert.equal(x.rejectedReceipts, 1, JSON.stringify(bad))
    assert.equal(x.workspaces[0].plan, null, JSON.stringify(bad))
  }
  assert.equal(run([server('a', 10, { verified: true })]).workspaces[0].plan.usedNano, 10)
  // Plan receipts: USD required only if a currency is specified; provider currency must be a string, no coercion.
  assert.equal(run([server('a', 10, { currency: 'USD' })]).workspaces[0].plan.usedNano, 10)
  for (const badCurrency of ['EUR', 'usd', 123, null, ['USD'], new String('USD')]) {
    const x = run([server('a', 10, { currency: badCurrency })])
    assert.equal(x.rejectedReceipts, 1, 'plan currency ' + String(badCurrency))
    assert.equal(x.workspaces[0].plan, null)
  }
  r = reconcileWorkspaceCharges({ window: W, attributions: [att('a', 'ws-A')], receipts: [provider('a', 'USD', 10)] })
  assert.equal(r.workspaces[0].plan, null)
  assert.equal(r.rejectedReceipts, 1)
  r = reconcileWorkspaceCharges({ window: W, attributions: [att('a', 'ws-A', { funding: 'byok' })], receipts: [server('a', 10)] })
  assert.equal(r.workspaces[0].byok, null)
  assert.equal(r.rejectedReceipts, 1)
  for (const badCurrency of ['usd', 123, ['USD'], new String('USD'), null, undefined, 'US']) {
    const x = reconcileWorkspaceCharges({ window: W, attributions: [att('a', 'ws-A', { funding: 'byok' })], receipts: [provider('a', badCurrency, 10)] })
    assert.equal(x.rejectedReceipts, 1, 'provider currency ' + String(badCurrency))
    assert.equal(x.workspaces[0].byok, null)
  }
  r = reconcileWorkspaceCharges({ window: W, attributions: [], receipts: [server('a', 10)] })
  assert.deepEqual(r, { ok: true, windowId: 'win-1', workspaces: [], rejectedReceipts: 1 })
  r = reconcileWorkspaceCharges({ window: W, attributions: [], receipts: [] })
  assert.deepEqual(r, { ok: true, windowId: 'win-1', workspaces: [], rejectedReceipts: 0 })
  ok('duplicate/conflicting/wrong-account/window/stale/estimate/currency/mismatch receipts are rejected, never zeroed')
}

console.log(`\n${passed} workspace-charges checks passed`)
