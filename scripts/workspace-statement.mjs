// Offline operator statement: reads only the explicitly supplied local files and reuses the pure reconciler.
// Usage:
//   node scripts/workspace-statement.mjs --export <kybernos-export.json> --attribution <store.json> \
//     --window <window.json> [--provider-receipts <receipts.json>]
// All file paths are mandatory except provider receipts. Output is a minimal JSON aggregate:
//   { ok: true, planPercent: { numerator, denominator } | null, ownKey: [{ currency, amountNano }] | null }
// or { ok: false, error: <code> }. No input value, identifier, path, stack or log is ever printed.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { reconcileWorkspaceCharges } from '../packages/kybernos-usage/workspace-charges.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UNSIGNED = /^(0|[1-9][0-9]*)$/
const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = (v, max = 512) => typeof v === 'string' && v.length > 0 && v.length <= max && v.trim() === v && !/[\u0000-\u001f\u007f]/.test(v)
const isUuid = (v) => typeof v === 'string' && UUID.test(v)
const isTime = (v) => Number.isSafeInteger(v) && v >= 0

class InputError extends Error {
  constructor (code) { super(code); this.code = code }
}
const fail = (code) => { throw new InputError(code) }

const unsigned = (v) => {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 && !Object.is(v, -0) ? BigInt(v) : null
  if (typeof v === 'string' && UNSIGNED.test(v)) return BigInt(v)
  return null
}
/** Exact `formatUsd` decimal (at least 2, at most 9 fractional digits) -> nano-USD BigInt. */
const usdToNano = (v) => {
  if (typeof v !== 'string' || !/^(0|[1-9][0-9]*)\.[0-9]{2,9}$/.test(v)) return null
  const [whole, frac] = v.split('.')
  return BigInt(whole) * 1000000000n + BigInt((frac + '000000000').slice(0, 9))
}

function validateWindow (window) {
  if (!isRecord(window) || !isText(window.id, 200) || !isText(window.workspaceId, 200) || !isUuid(window.billingAccountId) ||
      !isTime(window.startMs) || !isTime(window.endMs) || window.startMs >= window.endMs) fail('invalid_window')
  const allowance = unsigned(window.planAllowanceNano)
  if (allowance === null || allowance <= 0n) fail('invalid_window')
  if (window.stale === true || window.authoritative === false || window.verified === false || window.trusted === false) fail('invalid_window')
  return allowance
}

function readExportItems (doc) {
  if (!isRecord(doc) || doc.format !== 'kybernos-export/1' || !isRecord(doc.sections) || !isRecord(doc.sections.llm_usage)) fail('invalid_export')
  const section = doc.sections.llm_usage
  if (!Array.isArray(section.items) || typeof section.count !== 'number' || section.count !== section.items.length) fail('partial_export')
  if (section.truncated !== false || (section.cap !== undefined && section.cap !== null)) fail('partial_export')
  return section.items
}

function parseExportItem (raw) {
  if (!isRecord(raw) || !isText(raw.request_id, 128) || !isUuid(raw.workspace_id)) fail('invalid_export_row')
  if (typeof raw.at !== 'string') fail('invalid_export_row')
  const occurredAt = Date.parse(raw.at)
  if (!isTime(occurredAt)) fail('invalid_export_row')
  if (raw.status !== 'ok' && raw.status !== 'aborted' && raw.status !== 'error') fail('invalid_export_row')
  if (raw.error_code !== null && raw.error_code !== undefined && typeof raw.error_code !== 'string') fail('invalid_export_row')
  const cost = unsigned(raw.cost_nano)
  if (cost === null) fail('invalid_export_row')
  const funded = usdToNano(raw.paid_from_credits_usd)
  if (funded === null || funded > cost) fail('invalid_export_row')
  const estimated = raw.error_code === 'usage_estimated' || raw.estimate === true || raw.estimated === true || raw.isEstimate === true
  return { requestId: raw.request_id, billingAccountId: raw.workspace_id, occurredAt, cost, funded, estimated }
}

function parseAttributionStore (doc) {
  if (!isRecord(doc) || doc.version !== 1 || !Array.isArray(doc.rows)) fail('invalid_attribution_store')
  const rows = new Map()
  for (const raw of doc.rows) {
    if (!isRecord(raw) || Object.keys(raw).length !== 5 || !isUuid(raw.requestId) || !isText(raw.workspaceId, 200) ||
        !isUuid(raw.billingAccountId) || (raw.funding !== 'plan' && raw.funding !== 'byok') || !isTime(raw.at)) fail('invalid_attribution_store')
    if (rows.has(raw.requestId)) fail('duplicate_attribution')
    rows.set(raw.requestId, { requestId: raw.requestId, workspaceId: raw.workspaceId, billingAccountId: raw.billingAccountId, funding: raw.funding, at: raw.at })
  }
  return rows
}

function providerReceiptsOf (doc) {
  if (Array.isArray(doc)) return doc
  if (isRecord(doc) && Array.isArray(doc.receipts)) return doc.receipts
  return fail('invalid_provider_receipts')
}

export function buildWorkspaceStatement ({ exportDocument, attributionDocument, windowDocument, providerDocument } = {}) {
  validateWindow(windowDocument)
  const exportItems = readExportItems(exportDocument)
  if (typeof exportDocument.exported_at !== 'string' || !(Date.parse(exportDocument.exported_at) >= windowDocument.endMs)) fail('incomplete_window')
  const exportById = new Map()
  for (const raw of exportItems) {
    const item = parseExportItem(raw)
    if (exportById.has(item.requestId)) fail('duplicate_export_row')
    exportById.set(item.requestId, item)
  }
  const attributions = parseAttributionStore(attributionDocument)
  const window = windowDocument
  const pairs = []
  const matched = new Set()
  for (const [id, item] of exportById) {
    if (item.billingAccountId !== window.billingAccountId || item.occurredAt < window.startMs || item.occurredAt >= window.endMs) continue
    const attr = attributions.get(id)
    if (attr === undefined) fail('missing_attribution')
    if (attr.billingAccountId !== window.billingAccountId) fail('mismatched_account')
    if (attr.workspaceId !== window.workspaceId) continue
    if (item.estimated) fail('estimated_usage')
    matched.add(id)
    pairs.push({ id, attr, item })
  }
  for (const [id, attr] of attributions) {
    if (attr.billingAccountId !== window.billingAccountId || attr.workspaceId !== window.workspaceId || matched.has(id)) continue
    if (attr.at >= window.startMs && attr.at < window.endMs) fail('missing_export_receipt')
  }

  const planAttributions = []
  const planReceipts = []
  const byokCandidates = []
  for (const { id, attr, item } of pairs) {
    if (attr.funding === 'byok') {
      if (item.cost !== 0n || item.funded !== 0n) fail('mismatched_byok_billing')
      byokCandidates.push({ id, attr })
      continue
    }
    planAttributions.push({ requestId: id, workspaceId: attr.workspaceId, billingAccountId: window.billingAccountId, funding: 'plan' })
    planReceipts.push({ requestId: id, kind: 'server_billing', billingAccountId: window.billingAccountId, windowId: window.id, occurredAt: item.occurredAt, amountNano: (item.cost - item.funded).toString() })
  }

  let planPercent = null
  if (planAttributions.length > 0) {
    const result = reconcileWorkspaceCharges({ attributions: planAttributions, receipts: planReceipts, window })
    if (result.ok !== true || result.rejectedReceipts !== 0 || result.workspaces.some((w) => w.plan === null)) fail('plan_reconciliation_failed')
    planPercent = result.workspaces[0].plan.percent
  }

  let ownKey
  if (providerDocument === undefined) {
    ownKey = byokCandidates.length === 0 ? [] : null
  } else {
    const receipts = providerReceiptsOf(providerDocument)
    const byokAttributions = byokCandidates.map(({ id, attr }) => ({ requestId: id, workspaceId: attr.workspaceId, billingAccountId: window.billingAccountId, funding: 'byok' }))
    const result = reconcileWorkspaceCharges({ attributions: byokAttributions, receipts, window })
    if (result.ok !== true || result.rejectedReceipts !== 0 || result.workspaces.some((w) => w.byok === null)) fail('byok_reconciliation_failed')
    ownKey = result.workspaces[0]?.byok ?? []
  }
  return { ok: true, planPercent, ownKey }
}

function parseArgs (argv) {
  const known = new Set(['--export', '--attribution', '--window', '--provider-receipts'])
  const opts = new Map()
  if (argv.length % 2 !== 0) fail('invalid_arguments')
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]
    const value = argv[i + 1]
    if (!known.has(flag) || opts.has(flag) || typeof value !== 'string' || value === '') fail('invalid_arguments')
    opts.set(flag, value)
  }
  if (!opts.has('--export') || !opts.has('--attribution') || !opts.has('--window')) fail('invalid_arguments')
  return opts
}

function readJson (path, code) {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch (e) { return fail(code) }
}

function main (argv) {
  const opts = parseArgs(argv)
  const exportDocument = readJson(opts.get('--export'), 'invalid_export_file')
  const attributionDocument = readJson(opts.get('--attribution'), 'invalid_attribution_file')
  const windowDocument = readJson(opts.get('--window'), 'invalid_window_file')
  const providerDocument = opts.has('--provider-receipts') ? readJson(opts.get('--provider-receipts'), 'invalid_provider_receipts') : undefined
  return buildWorkspaceStatement({ exportDocument, attributionDocument, windowDocument, providerDocument })
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(JSON.stringify(main(process.argv.slice(2))) + '\n')
  } catch (e) {
    const code = e instanceof InputError ? e.code : 'invalid_input'
    process.stdout.write(JSON.stringify({ ok: false, error: code }) + '\n')
    process.exitCode = 1
  }
}
