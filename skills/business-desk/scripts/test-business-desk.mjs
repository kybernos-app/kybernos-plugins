// Executable test suite for the generic business-desk skill script.
// Tests both exported pure functions and CLI invocations.
//
//   node skills/business-desk/scripts/test-business-desk.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildCallSummary,
  buildCrmSchema,
  draftQuote
} from './business-desk.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, 'business-desk.mjs')
const SKILL_MD = join(HERE, '..', 'SKILL.md')

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

console.log('business-desk: crm-schema')
{
  const schema = buildCrmSchema()
  assert.equal(schema.objects.length, 5)
  assert.deepEqual(schema.objects.map((o) => o.key), ['clients', 'projects', 'quotes', 'calls', 'meetings'])
  const projects = schema.objects.find((o) => o.key === 'projects')
  assert.equal(projects.label, 'Projects')
  const calls = schema.objects.find((o) => o.key === 'calls')
  const recField = calls.fields.find((f) => f.key === 'recording')
  assert.ok(recField !== undefined && recField.type === 'attachment', 'calls has an audio recording attachment field')
  assert.ok(schema.relations.length >= 4, 'tables are linked cleanly')
  ok('default CRM schema defines 5 generic tables including Calls with recording attachment')

  const custom = buildCrmSchema({
    workLabel: 'Chantiers',
    currency: 'EUR',
    extraFields: {
      projects: [{ key: 'site_address', type: 'text', label: 'Site address', protection: 'personal' }],
      quotes: [{ key: 'insurance_ref', type: 'text', label: 'Insurance policy' }]
    }
  })
  const customProjects = custom.objects.find((o) => o.key === 'projects')
  assert.equal(customProjects.label, 'Chantiers')
  assert.ok(customProjects.fields.some((f) => f.key === 'site_address' && f.protection === 'personal'))
  const customQuotes = custom.objects.find((o) => o.key === 'quotes')
  assert.ok(customQuotes.fields.some((f) => f.key === 'insurance_ref'))
  ok('supports --work-label and --extra-fields specialization for any trade')

  assert.throws(() => buildCrmSchema({ extraFields: { unknown_table: [{ key: 'x', type: 'text', label: 'X' }] } }), /unknown table/i)
  assert.throws(() => buildCrmSchema({ extraFields: { projects: [{ key: 'Bad Key!', type: 'text', label: 'X' }] } }), /field key/i)
  ok('rejects invalid extra-fields table or key names')
}

console.log('business-desk: draft-quote (integer cents, configurable VAT & legal mentions)')
{
  const tariff = {
    currency: 'EUR',
    items: [
      { code: 'CONSULT', description: 'Advisory session (1h)', unit: 'hour', unitPriceCents: 12000 },
      { code: 'AUDIT', description: 'Full review', unit: 'unit', unitPriceCents: 3333 }
    ]
  }
  const items = [
    { code: 'CONSULT', quantity: 2 },
    { code: 'AUDIT', quantity: 3 },
    { description: 'Custom travel fee', unit: 'flat', quantity: 1, unitPriceCents: 4550, vatRate: 10 }
  ]
  const company = {
    name: 'North Advisory',
    identifiers: { registration: 'RCS-123456', vatNumber: 'FR00123456789' },
    legalMentions: ['Valid for 30 days.', 'Subject to general terms of service.']
  }

  const quote = draftQuote({
    tariff,
    items,
    company,
    clientName: 'Studio Beta',
    vatRate: 20,
    validDays: 30,
    issuedAt: '2026-11-30'
  })

  // Line 1: 2 * 12000 = 24000 HT @ 20% = 4800 VAT -> 28800 TTC
  // Line 2: 3 * 3333 = 9999 HT @ 20% = round(1999.8) = 2000 VAT -> 11999 TTC
  // Line 3: 1 * 4550 = 4550 HT @ 10% = 455 VAT -> 5005 TTC
  // Total HT = 38549, Total VAT = 7255, Total TTC = 45804
  assert.equal(quote.status, 'draft')
  assert.equal(quote.requiresOwnerApproval, true, 'quotes must never be auto-sent')
  assert.equal(quote.totals.htCents, 38549)
  assert.equal(quote.totals.vatCents, 7255)
  assert.equal(quote.totals.ttcCents, 45804)
  assert.equal(quote.totals.htCents + quote.totals.vatCents, quote.totals.ttcCents)
  assert.equal(quote.vatBreakdown.length, 2, 'mixed VAT rates are broken down separately')
  assert.equal(quote.validUntil, '2026-12-30')
  assert.deepEqual(quote.company.legalMentions, ['Valid for 30 days.', 'Subject to general terms of service.'])
  ok('computes mixed-VAT HT/VAT/TTC accurately in integer cents with customizable legal mentions and requiresOwnerApproval: true')

  // Zero-VAT and 5.5% VAT edge cases (no floating-point drift)
  const zeroVat = draftQuote({
    items: [{ description: 'Export service', quantity: 3, unitPrice: 19.99 }],
    company: { name: 'Global Desk' },
    vatRate: 0,
    issuedAt: '2026-11-30'
  })
  assert.equal(zeroVat.totals.htCents, 5997)
  assert.equal(zeroVat.totals.vatCents, 0)
  assert.equal(zeroVat.totals.ttcCents, 5997)

  const reducedVat = draftQuote({
    items: [{ description: 'Reduced VAT item', quantity: 1, unitPriceCents: 10000 }],
    company: { name: 'Local Shop' },
    vatRate: 5.5,
    issuedAt: '2026-11-30'
  })
  assert.equal(reducedVat.totals.vatCents, 550)
  assert.equal(reducedVat.totals.ttcCents, 10550)
  ok('handles 0% and 5.5% VAT rates and decimal unitPrice conversion with zero float drift')

  assert.throws(() => draftQuote({ items: [], company: { name: 'X' } }), /at least one line item/i)
  assert.throws(() => draftQuote({ items: [{ description: 'A', quantity: 1, unitPriceCents: 100 }], company: {} }), /company name/i)
  assert.throws(() => draftQuote({ items: [{ code: 'UNKNOWN', quantity: 1 }], tariff, company: { name: 'X' } }), /unknown tariff code/i)
  ok('validates required company name, non-empty line items, and tariff codes')
}

console.log('business-desk: call-summary')
{
  const sum = buildCallSummary({
    callerName: 'Claire Martin',
    callerPhone: '+33612345678',
    subject: 'Project timeline inquiry',
    summaryLines: [
      'Caller asked about next month availability.',
      'Requested a preliminary estimate.',
      'Prefers morning callbacks.',
      'Will send reference files by email.',
      'Extra line beyond 4 should be trimmed.'
    ],
    decisions: ['Schedule discovery review once owner approves'],
    actionItems: ['Prepare draft quote', 'Call back before Friday'],
    recordingConsent: true,
    recordingRef: 'calls/2026-11-30-claire.mp3',
    approvalRequired: true
  })
  assert.equal(sum.summaryLines.length, 4, 'summary is capped at 4 concise lines')
  assert.equal(sum.recordingRef, 'calls/2026-11-30-claire.mp3')
  assert.equal(sum.recordingDeleted, false)
  assert.equal(sum.approvalRequired, true)
  assert.match(sum.markdown, /Claire Martin/)
  assert.match(sum.markdown, /Prepare draft quote/)

  const refused = buildCallSummary({
    callerName: 'Alex',
    summaryLines: ['Left a callback message.'],
    recordingConsent: false,
    recordingRef: 'tmp/should-be-purged.wav'
  })
  assert.equal(refused.recordingRef, null, 'recordingRef is purged when recordingConsent is false')
  assert.equal(refused.recordingDeleted, true)
  ok('formats concise 4-line summary with decisions, action items, markdown, and recording consent enforcement')
}

console.log('business-desk: CLI & SKILL.md ratchet compliance')
{
  const outSchema = JSON.parse(execFileSync(process.execPath, [CLI, 'crm-schema', '--work-label', 'Dossiers'], { encoding: 'utf8' }))
  assert.equal(outSchema.objects.find((o) => o.key === 'projects').label, 'Dossiers')

  const outQuote = JSON.parse(execFileSync(process.execPath, [
    CLI, 'draft-quote',
    '--company', JSON.stringify({ name: 'Generic Co', legalMentions: ['Net 30'] }),
    '--items', JSON.stringify([{ description: 'Service A', quantity: 2, unitPriceCents: 5000 }]),
    '--vat-rate', '10'
  ], { encoding: 'utf8' }))
  assert.equal(outQuote.totals.htCents, 10000)
  assert.equal(outQuote.totals.vatCents, 1000)
  assert.equal(outQuote.totals.ttcCents, 11000)
  assert.equal(outQuote.requiresOwnerApproval, true)

  const outSummary = JSON.parse(execFileSync(process.execPath, [
    CLI, 'call-summary',
    '--input', JSON.stringify({ callerName: 'Sam', summaryLines: ['Asked for info.'], actionItems: ['Follow up'], recordingConsent: true, recordingRef: 'call.mp3' })
  ], { encoding: 'utf8' }))
  assert.equal(outSummary.recordingRef, 'call.mp3')
  ok('CLI subcommands crm-schema, draft-quote, and call-summary execute cleanly')

  const skillText = readFileSync(SKILL_MD, 'utf8')
  const forbidden = ['read_image', 'subagent', 'kybernos_dashboard', 'creer_slides', 'creer_motion', 'modeliser']
  for (const tool of forbidden) {
    assert.equal(new RegExp('\\b' + tool + '\\b').test(skillText), false, `SKILL.md must not reference harness-only tool ${tool}`)
  }
  assert.match(skillText, /business-desk\.mjs/)
  ok('SKILL.md documents the script and contains zero harness-only tool names')
}

console.log('\n' + pass + ' tests passed')
