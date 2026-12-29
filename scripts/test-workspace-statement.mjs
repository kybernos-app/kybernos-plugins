// Offline statement CLI fixtures: exact net plan spend, optional matched provider receipts, fail-closed inputs.
//   node scripts/test-workspace-statement.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLI = fileURLToPath(new URL('./workspace-statement.mjs', import.meta.url))
const ACCOUNT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const R = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555',
]
const START = 1700000000000
const END = START + 3600000
const WINDOW = { id: 'win-1', workspaceId: 'proj-a', billingAccountId: ACCOUNT, startMs: START, endMs: END, planAllowanceNano: '1000' }
const A = (rid, extra = {}) => ({ requestId: rid, workspaceId: 'proj-a', billingAccountId: ACCOUNT, funding: 'plan', at: START + 500, ...extra })
const row = (rid, extra = {}) => ({
  id: rid, at: new Date(START + 1000).toISOString(), workspace_id: ACCOUNT, api_key_id: null, request_id: rid,
  kind: 'chat', model: 'secret-model-name', prompt_tokens: 1, completion_tokens: 1, cost_usd: '0.000000001', cost_nano: '0',
  paid_from_credits_usd: '0.00', status: 'ok', error_code: null, latency_ms: 1, ...extra,
})
const store = (rows) => ({ version: 1, rows })
const exportDoc = (items, extra = {}) => ({ format: 'kybernos-export/1', exported_at: new Date(END).toISOString(), sections: { llm_usage: { items, count: items.length, truncated: false, ...extra } } })
const provider = (rid, currency, amountNano, extra = {}) => ({
  requestId: rid, kind: 'provider_charge', billingAccountId: ACCOUNT, windowId: 'win-1', occurredAt: START + 1200, amountNano, currency, ...extra,
})
const dirs = []
const tempDir = () => { const d = mkdtempSync(join(tmpdir(), 'ws-statement-')); dirs.push(d); return d }
function run (files, flags = {}) {
  const dir = tempDir()
  const paths = {}
  for (const [name, content] of Object.entries(files)) {
    paths[name] = join(dir, name + '.json')
    writeFileSync(paths[name], typeof content === 'string' ? content : JSON.stringify(content))
  }
  const args = [CLI]
  if (flags.noFlags !== true) {
    args.push('--export', paths.exportFile, '--attribution', paths.attrFile, '--window', paths.windowFile)
    if (paths.providerFile !== undefined) args.push('--provider-receipts', paths.providerFile)
  }
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' })
  const out = res.stdout.trim()
  let json = null
  try { json = JSON.parse(out) } catch (e) { /* asserted by callers */ }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json }
}
const files = (items, rows, opts = {}) => ({
  exportFile: opts.exportDoc ?? exportDoc(items),
  attrFile: opts.store ?? store(rows),
  windowFile: opts.window ?? WINDOW,
  ...(opts.receipts !== undefined ? { providerFile: opts.receipts } : {}),
})
let passed = 0
const ok = (label) => { passed += 1; console.log('  ✓ ' + label) }

// Plan net of top-up credits (exact decimal subtraction) + explicit provider receipts by currency; no leaks.
{
  const items = [
    row(R[0], { cost_nano: '400', paid_from_credits_usd: '0.00' }),
    row(R[1], { cost_nano: '300', paid_from_credits_usd: '0.000000100' }),
    row(R[2], { cost_nano: '0', paid_from_credits_usd: '0.00' }),
    row(R[3], { cost_nano: '0', paid_from_credits_usd: '0.00' }),
  ]
  const rows = [A(R[0]), A(R[1]), A(R[2], { funding: 'byok' }), A(R[3], { funding: 'byok' })]
  const receipts = [provider(R[2], 'USD', '250'), provider(R[3], 'EUR', '125')]
  const r = run(files(items, rows, { receipts }))
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.deepEqual(r.json, {
    ok: true,
    planPercent: { numerator: '60', denominator: '1' },
    ownKey: [{ currency: 'EUR', amountNano: 125 }, { currency: 'USD', amountNano: 250 }],
  })
  for (const forbidden of [R[0], R[1], R[2], R[3], ACCOUNT, 'proj-a', 'win-1', 'secret-model-name', 'api_key', 'email', 'paid_from']) {
    assert.equal(r.stdout.includes(forbidden), false, 'stdout must not expose ' + forbidden)
    assert.equal(r.stderr.includes(forbidden), false, 'stderr must not expose ' + forbidden)
  }
  ok('net plan percent subtracts paid_from_credits exactly; own-key amounts are matched by request id and currencies only')
}

// Optional provider receipts: absent -> null when BYOK candidates exist; []/no BYOK -> [].
{
  const items = [row(R[0], { cost_nano: '500', paid_from_credits_usd: '0.00' }), row(R[1], { cost_nano: '0', paid_from_credits_usd: '0.00' })]
  let r = run(files(items, [A(R[0]), A(R[1], { funding: 'byok' })]))
  assert.equal(r.status, 0)
  assert.deepEqual(r.json, { ok: true, planPercent: { numerator: '50', denominator: '1' }, ownKey: null })
  r = run(files([row(R[0], { cost_nano: '500' })], [A(R[0])], { receipts: [] }))
  assert.equal(r.status, 0)
  assert.deepEqual(r.json, { ok: true, planPercent: { numerator: '50', denominator: '1' }, ownKey: [] })
  ok('missing optional provider receipts never turn own-key amounts into zero')
}

// Window selects exactly ONE project: two projects never cross-bill, and other-project rows are ignored.
{
  const items = [
    row(R[0], { cost_nano: '250' }),
    row(R[1], { cost_nano: '500' }),
    row(R[2], { cost_nano: '0' }),
  ]
  const rows = [A(R[0]), A(R[1], { workspaceId: 'proj-b' }), A(R[2], { workspaceId: 'proj-b', funding: 'byok' })]
  let r = run(files(items, rows))
  assert.equal(r.status, 0, r.stdout)
  assert.deepEqual(r.json, { ok: true, planPercent: { numerator: '25', denominator: '1' }, ownKey: [] })
  r = run(files(items, rows, { window: { ...WINDOW, workspaceId: 'proj-b' } }))
  assert.equal(r.status, 0, r.stdout)
  assert.deepEqual(r.json, { ok: true, planPercent: { numerator: '50', denominator: '1' }, ownKey: null })
  r = run(files([row(R[1], { cost_nano: '500' })], [A(R[0]), A(R[1], { workspaceId: 'proj-b' })], { window: { ...WINDOW, workspaceId: 'proj-b' } }))
  assert.equal(r.json.planPercent.numerator, '50', 'unrelated project rows never enter the sum')
  ok('window.workspaceId selects one project; two projects cannot cross-bill or leak into each other')
}

// Estimates in the selected project/window make the statement unavailable; no partial sum.
{
  const r = run(files([row(R[0], { cost_nano: '500' }), row(R[1], { cost_nano: '999', error_code: 'usage_estimated' })], [A(R[0]), A(R[1])]))
  assert.equal(r.status, 1)
  assert.deepEqual(r.json, { ok: false, error: 'estimated_usage' })
  ok('an estimated row in the selected window yields an error, never a partial sum')
}

// Fail-closed inputs: duplicates, missing/mismatched rows, partial export, invalid credits, bad receipts, BYOK nonzero.
{
  const goodItem = row(R[0], { cost_nano: '100' })
  const cases = [
    ['export predates the end of the billing window', files([goodItem], [A(R[0])], { exportDoc: { ...exportDoc([goodItem]), exported_at: new Date(END - 1).toISOString() } }), 'incomplete_window'],
    ['duplicate export row', files([goodItem, goodItem], [A(R[0])]), 'duplicate_export_row'],
    ['duplicate attribution', files([goodItem], [A(R[0]), A(R[0])]), 'duplicate_attribution'],
    ['truncated export', files([goodItem], [A(R[0])], { exportDoc: exportDoc([goodItem], { truncated: true, cap: { rows: 1 } }) }), 'partial_export'],
    ['missing truncated flag', files([goodItem], [A(R[0])], { exportDoc: { format: 'kybernos-export/1', sections: { llm_usage: { items: [goodItem], count: 1 } } } }), 'partial_export'],
    ['count mismatch', files([goodItem], [A(R[0])], { exportDoc: { format: 'kybernos-export/1', sections: { llm_usage: { items: [goodItem], count: 2 } } } }), 'partial_export'],
    ['missing attribution', files([goodItem], []), 'missing_attribution'],
    ['missing export receipt', files([], [A(R[0])]), 'missing_export_receipt'],
    ['mismatched account', files([goodItem], [A(R[0], { billingAccountId: OTHER })]), 'mismatched_account'],
    ['missing funded field', files([{ ...goodItem, paid_from_credits_usd: undefined }], [A(R[0])]), 'invalid_export_row'],
    ['funded exceeds cost', files([row(R[0], { cost_nano: '100', paid_from_credits_usd: '0.000000101' })], [A(R[0])]), 'invalid_export_row'],
    ['malformed funded decimal', files([row(R[0], { cost_nano: '100', paid_from_credits_usd: '0.0000000001' })], [A(R[0])]), 'invalid_export_row'],
    ['BYOK server cost nonzero', files([row(R[0], { cost_nano: '5' })], [A(R[0], { funding: 'byok' })]), 'mismatched_byok_billing'],
    ['BYOK checks provider incomplete', files([row(R[0], { cost_nano: '0' }), row(R[1], { cost_nano: '0' })], [A(R[0], { funding: 'byok' }), A(R[1], { funding: 'byok' })], { receipts: [provider(R[0], 'USD', '5')] }), 'byok_reconciliation_failed'],
    ['extra unmatched provider receipt', files([row(R[0], { cost_nano: '0' })], [A(R[0], { funding: 'byok' })], { receipts: [provider(R[0], 'USD', '5'), provider(R[1], 'USD', '7')] }), 'byok_reconciliation_failed'],
    ['duplicate provider receipts', files([row(R[0], { cost_nano: '0' })], [A(R[0], { funding: 'byok' })], { receipts: [provider(R[0], 'USD', '5'), provider(R[0], 'USD', '5')] }), 'byok_reconciliation_failed'],
    ['estimate provider receipt', files([row(R[0], { cost_nano: '0' })], [A(R[0], { funding: 'byok' })], { receipts: [provider(R[0], 'USD', '5', { estimate: true })] }), 'byok_reconciliation_failed'],
    ['wrong provider currency type', files([row(R[0], { cost_nano: '0' })], [A(R[0], { funding: 'byok' })], { receipts: [provider(R[0], 123, '5')] }), 'byok_reconciliation_failed'],
    ['missing provider fields', files([row(R[0], { cost_nano: '0' })], [A(R[0], { funding: 'byok' })], { receipts: [{ requestId: R[0] }] }), 'byok_reconciliation_failed'],
  ]
  for (const [label, f, code] of cases) {
    const r = run(f)
    assert.equal(r.status, 1, label)
    assert.deepEqual(r.json, { ok: false, error: code }, label)
    assert.equal(r.stderr, '', label + ': no stderr logs')
    assert.equal(r.stdout.includes(R[0]) || r.stdout.includes(ACCOUNT) || r.stdout.includes('ws-statement-'), false, label)
  }
  ok('duplicates, missing/mismatched/partial inputs, unsafe credits and invalid provider receipts fail closed')
}

// Explicit arguments only; bad/missing files produce safe codes without inputs.
{
  let r = run({}, { noFlags: true })
  assert.equal(r.status, 1)
  assert.deepEqual(r.json, { ok: false, error: 'invalid_arguments' })
  const dir = tempDir()
  r = spawnSync(process.execPath, [CLI, '--export', join(dir, 'missing.json'), '--attribution', 'x', '--window', 'y'], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.deepEqual(JSON.parse(r.stdout.trim()), { ok: false, error: 'invalid_export_file' })
  assert.equal(r.stderr, '')
  assert.equal(r.stdout.includes(dir), false)
  r = run(files([row(R[0], { cost_nano: '50' })], [A(R[0])], { window: { ...WINDOW, billingAccountId: 'not-a-uuid' } }))
  assert.equal(r.status, 1)
  assert.deepEqual(r.json, { ok: false, error: 'invalid_window' })
  ok('arguments and files are explicit; failures return safe codes without paths or input data')
}

for (const d of dirs) rmSync(d, { recursive: true, force: true })
console.log(`\n${passed} workspace-statement checks passed`)
