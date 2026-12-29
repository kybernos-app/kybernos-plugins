// Pure reconciliation of trusted host attribution with separately verified receipts for ONE
// authoritative window and cloud billing account.
//
// Upstream contract (all trusted-host data, never client flags):
//  - attributions: complete for the window, [{ requestId, workspaceId, billingAccountId, funding:'plan'|'byok' }];
//    ids are opaque and must not have leading/trailing whitespace; requestId must be unique and every
//    attribution must match the window's billing account.
//  - window: { id, billingAccountId, startMs, endMs, planAllowanceNano }; epoch-ms integers, start < end,
//    positive allowance in nano-USD. planAllowanceNano (and every amountNano below) is an unsigned canonical
//    integer decimal string (/^(0|[1-9][0-9]*)$/) or a non-negative safe integer; floats are refused.
//  - receipts: separately verified rows [{ requestId, kind:'server_billing'|'provider_charge',
//    billingAccountId, windowId, occurredAt, amountNano, currency? }]. server_billing must match a plan
//    attribution and use nano-USD; if it carries a currency, that currency must be the string 'USD'.
//    provider_charge must match a byok attribution and carry a string uppercase ISO currency (no coercion).
//    occurredAt is epoch ms inside [startMs, endMs). A row marked estimated/stale/unverified fails closed;
//    positive "verified" flags never grant trust.
//
// Output: { ok:true, windowId, workspaces:[{ workspaceId, plan, byok }], rejectedReceipts } or { ok:false, error }.
//   plan: null when there is no plan evidence or any plan request lacks a valid server receipt, else
//         { usedNano, percent:{numerator,denominator} } with the exact reduced rational 100*used/allowance
//         (canonical decimal strings). byok: null when any byok request lacks a valid provider receipt, else
//         [{ currency, amountNano }] sorted by currency (safe integers or canonical decimal strings).
//   A verified zero-amount plan receipt is legitimate zero; unavailable is always null, never zero.
//   Duplicate/conflicting/malformed attributions reject the whole call; bad receipts are rejected individually.

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isId = (v, max = 200) => typeof v === 'string' && v.length > 0 && v.length <= max && v.trim() === v && !/[\u0000-\u001f\u007f]/.test(v)
const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER)
const jsonInt = (n) => (n <= MAX_SAFE ? Number(n) : n.toString())
const UNSIGNED = /^(0|[1-9][0-9]*)$/
/** Unsigned canonical integer decimal string or non-negative safe integer; floats and coercible values refused. */
const unsigned = (v) => {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0) ? BigInt(v) : null
  if (typeof v === 'string' && UNSIGNED.test(v)) return BigInt(v)
  return null
}
const gcd = (a, b) => { while (b !== 0n) { const t = a % b; a = b; b = t } return a }
const exactPercent = (used, allowance) => {
  const top = used * 100n
  const g = gcd(top, allowance)
  return { numerator: String(top / g), denominator: String(allowance / g) }
}

function validWindow (w) {
  if (!isRecord(w)) return false
  if (!isId(w.id) || !isId(w.billingAccountId)) return false
  if (!Number.isSafeInteger(w.startMs) || !Number.isSafeInteger(w.endMs) || w.startMs >= w.endMs) return false
  const allowance = unsigned(w.planAllowanceNano)
  if (allowance === null || allowance <= 0n) return false
  return w.stale !== true && w.authoritative !== false && w.verified !== false && w.trusted !== false
}

function readAttributions (attributions, window) {
  if (!Array.isArray(attributions)) return { error: 'invalid_attributions' }
  const map = new Map()
  for (const a of attributions) {
    if (!isRecord(a) || !isId(a.requestId, 512) || !isId(a.workspaceId) || !isId(a.billingAccountId)) {
      return { error: 'invalid_attribution' }
    }
    if (a.funding !== 'plan' && a.funding !== 'byok') return { error: 'invalid_attribution' }
    if (a.billingAccountId !== window.billingAccountId) return { error: 'attribution_account_mismatch' }
    const prev = map.get(a.requestId)
    if (prev !== undefined) {
      const same = prev.workspaceId === a.workspaceId && prev.billingAccountId === a.billingAccountId && prev.funding === a.funding
      return { error: same ? 'duplicate_attribution' : 'conflicting_attribution' }
    }
    map.set(a.requestId, { workspaceId: a.workspaceId, billingAccountId: a.billingAccountId, funding: a.funding })
  }
  return { map }
}

function readReceipts (receipts, attributions, window) {
  const verified = new Map()
  const groups = new Map()
  let rejected = 0
  for (const raw of receipts) {
    if (!isRecord(raw) || !isId(raw.requestId, 512)) { rejected += 1; continue }
    const list = groups.get(raw.requestId)
    if (list === undefined) groups.set(raw.requestId, [raw])
    else list.push(raw)
  }
  for (const [requestId, list] of groups) {
    if (list.length !== 1) { rejected += list.length; continue } // duplicate or conflicting receipt: neither wins
    const r = list[0]
    const attr = attributions.get(requestId)
    if (attr === undefined) { rejected += 1; continue }
    const denied = r.verified === false || r.trusted === false || r.authoritative === false ||
      r.estimate === true || r.estimated === true || r.isEstimate === true || r.stale === true
    const kindOk = r.kind === 'server_billing' || r.kind === 'provider_charge'
    const scopeOk = r.billingAccountId === window.billingAccountId && r.windowId === window.id
    const timeOk = Number.isSafeInteger(r.occurredAt) && r.occurredAt >= window.startMs && r.occurredAt < window.endMs
    const amount = unsigned(r.amountNano)
    if (denied || !kindOk || !scopeOk || !timeOk || amount === null) { rejected += 1; continue }
    if (r.kind === 'server_billing') {
      if (attr.funding !== 'plan') { rejected += 1; continue }
      if (r.currency !== undefined && (typeof r.currency !== 'string' || r.currency !== 'USD')) { rejected += 1; continue }
    } else {
      if (attr.funding !== 'byok' || typeof r.currency !== 'string' || !/^[A-Z]{3}$/.test(r.currency)) { rejected += 1; continue }
    }
    verified.set(requestId, { kind: r.kind, amount, currency: r.currency })
  }
  return { verified, rejected }
}

export function reconcileWorkspaceCharges ({ attributions, receipts, window } = {}) {
  if (!validWindow(window)) return { ok: false, error: 'invalid_window' }
  const a = readAttributions(attributions, window)
  if (a.error !== undefined) return { ok: false, error: a.error }
  if (!Array.isArray(receipts)) return { ok: false, error: 'invalid_receipts' }
  const { verified, rejected } = readReceipts(receipts, a.map, window)
  const allowance = unsigned(window.planAllowanceNano)
  const byWorkspace = new Map()
  for (const [requestId, attr] of a.map) {
    let bucket = byWorkspace.get(attr.workspaceId)
    if (bucket === undefined) { bucket = { plan: [], byok: [] }; byWorkspace.set(attr.workspaceId, bucket) }
    bucket[attr.funding].push(requestId)
  }
  const workspaces = []
  for (const [workspaceId, bucket] of byWorkspace) {
    let plan = null
    if (bucket.plan.length > 0 && bucket.plan.every((rid) => verified.has(rid) && verified.get(rid).kind === 'server_billing')) {
      let used = 0n
      for (const rid of bucket.plan) used += verified.get(rid).amount
      plan = { usedNano: jsonInt(used), percent: exactPercent(used, allowance) }
    }
    let byok = null
    if (bucket.byok.length === 0) {
      byok = []
    } else if (bucket.byok.every((rid) => verified.has(rid) && verified.get(rid).kind === 'provider_charge')) {
      const sums = new Map()
      for (const rid of bucket.byok) {
        const r = verified.get(rid)
        sums.set(r.currency, (sums.get(r.currency) || 0n) + r.amount)
      }
      byok = [...sums.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
        .map(([currency, amount]) => ({ currency, amountNano: jsonInt(amount) }))
    }
    workspaces.push({ workspaceId, plan, byok })
  }
  workspaces.sort((x, y) => (x.workspaceId < y.workspaceId ? -1 : x.workspaceId > y.workspaceId ? 1 : 0))
  return { ok: true, windowId: window.id, workspaces, rejectedReceipts: rejected }
}
