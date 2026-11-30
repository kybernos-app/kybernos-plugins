#!/usr/bin/env node
// Generic business-desk CLI & library:
//   - crm-schema:   5-table CRM schema (Clients, Projects, Quotes, Calls with audio recording, Meetings)
//                   customizable via --work-label and --extra-fields for any trade or activity.
//   - draft-quote:  exact integer-cent quote calculator (HT / configurable VAT / TTC, customizable
//                   company identifiers and legalMentions[], always requiresOwnerApproval: true).
//   - call-summary: structured post-call / post-meeting summary ready for inbox and CRM.
//
// Zero external dependencies. Standard Node.js only.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const FIELD_KEY_RE = /^[a-z][a-z0-9_]{0,47}$/
const ALLOWED_FIELD_TYPES = new Set([
  'text', 'longtext', 'number', 'money', 'date', 'checkbox',
  'choice', 'multichoice', 'person', 'url', 'email', 'phone',
  'relation', 'attachment'
])
const ALLOWED_PROTECTION = new Set(['normal', 'personal', 'sensitive', 'secret'])
const CURRENCY_RE = /^[A-Z]{3}$/
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g

const clean = (v, max = 400) => (typeof v === 'string' ? v.replace(CONTROL_RE, ' ').trim().slice(0, max) : '')

/**
 * Formats integer cents as a fixed 2-decimal string (e.g. 12345 -> "123.45").
 */
export function formatCents (cents) {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.round(cents))
  const whole = Math.floor(abs / 100)
  const frac = String(abs % 100).padStart(2, '0')
  return `${sign}${whole}.${frac}`
}

/**
 * Builds the 5-table generic business CRM schema compatible with kybernos-db.
 * Supports `--work-label` (to rename the Projects table, e.g. "Chantiers", "Dossiers", "Cases")
 * and `--extra-fields` (`{ <tableKey>: FieldDef[] }`) so trade-specific skills can extend it.
 */
export function buildCrmSchema ({
  workLabel = 'Projects',
  currency = 'EUR',
  extraFields = null
} = {}) {
  const cur = typeof currency === 'string' && CURRENCY_RE.test(currency.trim().toUpperCase())
    ? currency.trim().toUpperCase()
    : 'EUR'
  const projLabel = clean(workLabel, 60) || 'Projects'

  const objects = [
    {
      key: 'clients',
      label: 'Clients',
      title: 'name',
      fields: [
        { key: 'name', type: 'text', label: 'Name', required: true, protection: 'personal' },
        { key: 'company', type: 'text', label: 'Company', protection: 'normal' },
        { key: 'phone', type: 'phone', label: 'Phone', protection: 'personal' },
        { key: 'email', type: 'email', label: 'Email', protection: 'personal' },
        { key: 'address', type: 'longtext', label: 'Address', protection: 'personal' },
        {
          key: 'status',
          type: 'choice',
          label: 'Status',
          protection: 'normal',
          options: [
            { key: 'lead', label: 'Lead' },
            { key: 'active', label: 'Active' },
            { key: 'archived', label: 'Archived' }
          ]
        },
        { key: 'notes', type: 'longtext', label: 'Notes', protection: 'personal' }
      ]
    },
    {
      key: 'projects',
      label: projLabel,
      title: 'title',
      fields: [
        { key: 'title', type: 'text', label: 'Title', required: true, protection: 'normal' },
        {
          key: 'status',
          type: 'choice',
          label: 'Status',
          protection: 'normal',
          options: [
            { key: 'new', label: 'New' },
            { key: 'quoted', label: 'Quoted' },
            { key: 'scheduled', label: 'Scheduled' },
            { key: 'in_progress', label: 'In progress' },
            { key: 'completed', label: 'Completed' },
            { key: 'cancelled', label: 'Cancelled' }
          ]
        },
        { key: 'start_date', type: 'date', label: 'Start date', protection: 'normal' },
        { key: 'due_date', type: 'date', label: 'Due date', protection: 'normal' },
        { key: 'estimated_amount', type: 'money', label: 'Estimated amount', currency: cur, protection: 'sensitive' },
        { key: 'summary', type: 'longtext', label: 'Summary', protection: 'normal' }
      ]
    },
    {
      key: 'quotes',
      label: 'Quotes',
      title: 'reference',
      fields: [
        { key: 'reference', type: 'text', label: 'Reference', required: true, protection: 'normal' },
        {
          key: 'status',
          type: 'choice',
          label: 'Status',
          protection: 'normal',
          options: [
            { key: 'draft', label: 'Draft (approval required)' },
            { key: 'approved', label: 'Approved by owner' },
            { key: 'sent', label: 'Sent' },
            { key: 'accepted', label: 'Accepted' },
            { key: 'declined', label: 'Declined' }
          ]
        },
        { key: 'issued_at', type: 'date', label: 'Issued date', protection: 'normal' },
        { key: 'valid_until', type: 'date', label: 'Valid until', protection: 'normal' },
        { key: 'total_ht', type: 'money', label: 'Subtotal (excl. tax)', currency: cur, protection: 'sensitive' },
        { key: 'total_vat', type: 'money', label: 'Tax (VAT)', currency: cur, protection: 'sensitive' },
        { key: 'total_ttc', type: 'money', label: 'Total (incl. tax)', currency: cur, protection: 'sensitive' },
        { key: 'requires_owner_approval', type: 'checkbox', label: 'Requires owner approval', protection: 'normal' },
        { key: 'document', type: 'attachment', label: 'Document', maxBytes: 10 * 1024 * 1024, protection: 'normal' },
        { key: 'notes', type: 'longtext', label: 'Notes', protection: 'normal' }
      ]
    },
    {
      key: 'calls',
      label: 'Calls',
      title: 'subject',
      fields: [
        { key: 'subject', type: 'text', label: 'Subject', required: true, protection: 'normal' },
        { key: 'caller_phone', type: 'phone', label: 'Caller phone', protection: 'personal' },
        { key: 'caller_name', type: 'text', label: 'Caller name', protection: 'personal' },
        {
          key: 'direction',
          type: 'choice',
          label: 'Direction',
          protection: 'normal',
          options: [
            { key: 'inbound', label: 'Inbound' },
            { key: 'outbound', label: 'Outbound' }
          ]
        },
        {
          key: 'mode',
          type: 'choice',
          label: 'Recording mode',
          protection: 'normal',
          options: [
            { key: 'recorded', label: 'Recorded' },
            { key: 'message_only', label: 'Message only (not recorded)' }
          ]
        },
        { key: 'occurred_at', type: 'date', label: 'Date', protection: 'normal' },
        { key: 'duration_seconds', type: 'number', label: 'Duration (s)', protection: 'normal' },
        { key: 'recording', type: 'attachment', label: 'Recording', maxBytes: 25 * 1024 * 1024, protection: 'personal' },
        { key: 'summary', type: 'longtext', label: 'Summary', protection: 'normal' },
        { key: 'action_items', type: 'longtext', label: 'Action items', protection: 'normal' },
        { key: 'approval_required', type: 'checkbox', label: 'Approval required', protection: 'normal' }
      ]
    },
    {
      key: 'meetings',
      label: 'Meetings',
      title: 'title',
      fields: [
        { key: 'title', type: 'text', label: 'Title', required: true, protection: 'normal' },
        { key: 'scheduled_at', type: 'date', label: 'Date', protection: 'normal' },
        { key: 'location', type: 'text', label: 'Location / Link', protection: 'normal' },
        { key: 'summary', type: 'longtext', label: 'Summary', protection: 'normal' },
        { key: 'decisions', type: 'longtext', label: 'Decisions', protection: 'normal' },
        { key: 'action_items', type: 'longtext', label: 'Action items', protection: 'normal' },
        { key: 'recording', type: 'attachment', label: 'Recording', maxBytes: 25 * 1024 * 1024, protection: 'personal' }
      ]
    }
  ]

  const relations = [
    { from: 'projects', key: 'client', label: 'Client', to: 'clients', many: false, inverse: projLabel },
    { from: 'quotes', key: 'client', label: 'Client', to: 'clients', many: false, inverse: 'Quotes' },
    { from: 'quotes', key: 'project', label: projLabel, to: 'projects', many: false, inverse: 'Quotes' },
    { from: 'calls', key: 'client', label: 'Client', to: 'clients', many: false, inverse: 'Calls' },
    { from: 'calls', key: 'project', label: projLabel, to: 'projects', many: false, inverse: 'Calls' },
    { from: 'meetings', key: 'client', label: 'Client', to: 'clients', many: false, inverse: 'Meetings' },
    { from: 'meetings', key: 'project', label: projLabel, to: 'projects', many: false, inverse: 'Meetings' }
  ]

  if (extraFields !== null && extraFields !== undefined) {
    if (typeof extraFields !== 'object' || Array.isArray(extraFields)) {
      throw new Error('extraFields must be an object mapping table keys to arrays of field definitions')
    }
    const byKey = new Map(objects.map((o) => [o.key, o]))
    for (const [tableKey, fieldList] of Object.entries(extraFields)) {
      const target = byKey.get(tableKey)
      if (!target) throw new Error(`extraFields: unknown table "${tableKey}"`)
      if (!Array.isArray(fieldList)) throw new Error(`extraFields.${tableKey}: expected an array of fields`)
      for (const f of fieldList) {
        if (!f || typeof f !== 'object') throw new Error(`extraFields.${tableKey}: invalid field definition`)
        const key = String(f.key ?? '')
        if (!FIELD_KEY_RE.test(key)) throw new Error(`extraFields.${tableKey}: invalid field key "${key}"`)
        const type = String(f.type ?? '')
        if (!ALLOWED_FIELD_TYPES.has(type)) throw new Error(`extraFields.${tableKey}.${key}: unsupported field type "${type}"`)
        const label = clean(f.label, 80)
        if (!label) throw new Error(`extraFields.${tableKey}.${key}: label is required`)
        if (target.fields.some((existing) => existing.key === key)) {
          throw new Error(`extraFields.${tableKey}: duplicate field key "${key}"`)
        }
        const protection = ALLOWED_PROTECTION.has(f.protection) ? f.protection : 'normal'
        const def = { key, type, label, protection }
        if (f.required === true) def.required = true
        if (type === 'money') def.currency = typeof f.currency === 'string' && CURRENCY_RE.test(f.currency) ? f.currency : cur
        if ((type === 'choice' || type === 'multichoice') && Array.isArray(f.options)) def.options = f.options
        if (type === 'attachment' && Number.isInteger(f.maxBytes) && f.maxBytes > 0) def.maxBytes = f.maxBytes
        target.fields.push(def)
      }
    }
  }

  return {
    schemaVersion: 1,
    currency: cur,
    objects,
    relations
  }
}

const addDaysIso = (isoDate, days) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''))
  const base = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : new Date()
  const out = new Date(base.getTime() + days * 86400 * 1000)
  return out.toISOString().slice(0, 10)
}

/**
 * Computes a generic draft quote in integer cents with configurable VAT rate(s),
 * company identifiers, and customizable legalMentions[].
 * Always produces status: 'draft' and requiresOwnerApproval: true.
 */
export function draftQuote ({
  tariff = null,
  items = [],
  company = {},
  clientName = '',
  reference = '',
  vatRate = 20,
  currency = null,
  validDays = 30,
  issuedAt = null
} = {}) {
  const comp = company && typeof company === 'object' ? company : {}
  const companyName = clean(comp.name, 120)
  if (!companyName) throw new Error('company name is required')

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('at least one line item is required')
  }

  const defaultVat = Number(vatRate)
  if (!Number.isFinite(defaultVat) || defaultVat < 0 || defaultVat > 100) {
    throw new Error('vatRate must be a number between 0 and 100')
  }

  const days = Number.isInteger(validDays) && validDays >= 1 && validDays <= 365 ? validDays : 30
  const curRaw = currency ?? (tariff && tariff.currency) ?? 'EUR'
  const cur = typeof curRaw === 'string' && CURRENCY_RE.test(curRaw.trim().toUpperCase())
    ? curRaw.trim().toUpperCase()
    : 'EUR'

  const catalog = new Map()
  if (tariff && typeof tariff === 'object' && Array.isArray(tariff.items)) {
    for (const entry of tariff.items) {
      if (entry && typeof entry.code === 'string' && entry.code.trim() !== '') {
        catalog.set(entry.code.trim(), entry)
      }
    }
  }

  const lines = []
  const byRate = new Map()
  let totalHtCents = 0
  let totalVatCents = 0

  for (let i = 0; i < items.length; i += 1) {
    const raw = items[i]
    if (!raw || typeof raw !== 'object') throw new Error(`item[${i}]: expected an object`)

    let matched = null
    const code = typeof raw.code === 'string' && raw.code.trim() !== '' ? raw.code.trim() : null
    if (code !== null) {
      matched = catalog.get(code) ?? null
      if (matched === null && raw.unitPriceCents === undefined && raw.unitPrice === undefined) {
        throw new Error(`item[${i}]: unknown tariff code "${code}"`)
      }
    }

    const description = clean(raw.description ?? (matched && matched.description), 240)
    if (!description) throw new Error(`item[${i}]: description is required`)

    const quantity = Number(raw.quantity ?? 1)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`item[${i}]: quantity must be a positive number`)
    }

    let unitPriceCents
    if (raw.unitPriceCents !== undefined) unitPriceCents = Math.round(Number(raw.unitPriceCents))
    else if (raw.unitPrice !== undefined) unitPriceCents = Math.round(Number(raw.unitPrice) * 100)
    else if (matched && matched.unitPriceCents !== undefined) unitPriceCents = Math.round(Number(matched.unitPriceCents))
    else if (matched && matched.unitPrice !== undefined) unitPriceCents = Math.round(Number(matched.unitPrice) * 100)
    else throw new Error(`item[${i}]: unitPriceCents or unitPrice is required`)

    if (!Number.isFinite(unitPriceCents) || unitPriceCents < 0) {
      throw new Error(`item[${i}]: unit price must be a non-negative number`)
    }

    const lineVatRate = raw.vatRate !== undefined
      ? Number(raw.vatRate)
      : (matched && matched.vatRate !== undefined ? Number(matched.vatRate) : defaultVat)
    if (!Number.isFinite(lineVatRate) || lineVatRate < 0 || lineVatRate > 100) {
      throw new Error(`item[${i}]: vatRate must be between 0 and 100`)
    }

    const htCents = Math.round(quantity * unitPriceCents)
    const vatCents = Math.round((htCents * lineVatRate) / 100)
    const ttcCents = htCents + vatCents

    totalHtCents += htCents
    totalVatCents += vatCents

    const bucket = byRate.get(lineVatRate) ?? { rate: lineVatRate, baseHtCents: 0, vatCents: 0 }
    bucket.baseHtCents += htCents
    bucket.vatCents += vatCents
    byRate.set(lineVatRate, bucket)

    lines.push({
      code,
      description,
      unit: clean(raw.unit ?? (matched && matched.unit) ?? 'unit', 24) || 'unit',
      quantity,
      unitPriceCents,
      vatRate: lineVatRate,
      htCents,
      vatCents,
      ttcCents
    })
  }

  const totalTtcCents = totalHtCents + totalVatCents
  const issueDate = typeof issuedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(issuedAt)
    ? issuedAt
    : new Date().toISOString().slice(0, 10)
  const validUntil = addDaysIso(issueDate, days)

  const identifiers = {}
  if (comp.identifiers && typeof comp.identifiers === 'object' && !Array.isArray(comp.identifiers)) {
    for (const [k, v] of Object.entries(comp.identifiers)) {
      const ck = clean(k, 40)
      const cv = clean(String(v ?? ''), 120)
      if (ck && cv) identifiers[ck] = cv
    }
  }
  const legalMentions = (Array.isArray(comp.legalMentions) ? comp.legalMentions : [])
    .map((m) => clean(String(m ?? ''), 300))
    .filter(Boolean)

  const warnings = []
  if (legalMentions.length === 0) warnings.push('no legalMentions provided; add trade-specific legal notices before owner approval')

  return {
    status: 'draft',
    requiresOwnerApproval: true,
    reference: clean(reference, 60) || `DRAFT-${issueDate.replace(/-/g, '')}`,
    currency: cur,
    issuedAt: issueDate,
    validUntil,
    clientName: clean(clientName, 120) || null,
    company: {
      name: companyName,
      identifiers,
      legalMentions
    },
    lines,
    vatBreakdown: [...byRate.values()]
      .sort((a, b) => a.rate - b.rate)
      .map((b) => ({
        rate: b.rate,
        baseHtCents: b.baseHtCents,
        vatCents: b.vatCents,
        baseHtFormatted: formatCents(b.baseHtCents),
        vatFormatted: formatCents(b.vatCents)
      })),
    totals: {
      htCents: totalHtCents,
      vatCents: totalVatCents,
      ttcCents: totalTtcCents,
      htFormatted: formatCents(totalHtCents),
      vatFormatted: formatCents(totalVatCents),
      ttcFormatted: formatCents(totalTtcCents)
    },
    warnings
  }
}

/**
 * Formats a concise, structured post-call / post-meeting summary (max 4 summary lines,
 * decisions, action items, recording reference) ready for front-desk inbox and kybernos-db CRM.
 */
export function buildCallSummary ({
  callerName = '',
  callerPhone = '',
  subject = '',
  summaryLines = [],
  decisions = [],
  actionItems = [],
  recordingConsent = false,
  recordingRef = null,
  recordingDeleted = false,
  approvalRequired = false
} = {}) {
  const lines = (Array.isArray(summaryLines) ? summaryLines : [String(summaryLines ?? '')])
    .map((s) => clean(String(s ?? ''), 240))
    .filter(Boolean)
    .slice(0, 4)

  const decs = (Array.isArray(decisions) ? decisions : [])
    .map((s) => clean(String(s ?? ''), 240))
    .filter(Boolean)

  const actions = (Array.isArray(actionItems) ? actionItems : [])
    .map((s) => clean(String(s ?? ''), 240))
    .filter(Boolean)

  const purged = recordingDeleted === true || recordingConsent !== true
  const safeRef = purged ? null : (clean(recordingRef, 240) || null)

  const name = clean(callerName, 80) || null
  const phone = clean(callerPhone, 40) || null
  const title = clean(subject, 120) || 'Call summary'

  const md = [`## ${title}`]
  if (name || phone) md.push(`**Contact:** ${[name, phone].filter(Boolean).join(' · ')}`)
  if (lines.length > 0) {
    md.push('', '### Summary')
    for (const l of lines) md.push(`- ${l}`)
  }
  if (decs.length > 0) {
    md.push('', '### Decisions')
    for (const d of decs) md.push(`- ${d}`)
  }
  if (actions.length > 0) {
    md.push('', '### Follow-ups')
    for (const a of actions) md.push(`- [ ] ${a}`)
  }
  md.push('', `**Recording:** ${safeRef ?? (purged ? 'not recorded (message-only)' : 'none')}`)
  if (approvalRequired === true) md.push('**Owner approval required:** yes')

  return {
    subject: title,
    callerName: name,
    callerPhone: phone,
    summaryLines: lines,
    summary: lines.join('\n'),
    decisions: decs,
    actionItems: actions,
    recordingRef: safeRef,
    recordingDeleted: purged,
    approvalRequired: approvalRequired === true,
    markdown: md.join('\n')
  }
}

// ── CLI entry point ──────────────────────────────────────────────────────────
const loadJsonArg = (raw) => {
  if (raw === undefined || raw === null || raw === '') return undefined
  const s = String(raw).trim()
  if (s.startsWith('{') || s.startsWith('[')) return JSON.parse(s)
  return JSON.parse(readFileSync(s, 'utf8'))
}

const getFlag = (argv, name) => {
  const idx = argv.indexOf(name)
  return idx >= 0 && idx + 1 < argv.length ? argv[idx + 1] : undefined
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'crm-schema') {
      const workLabel = getFlag(rest, '--work-label')
      const currency = getFlag(rest, '--currency')
      const extraFields = loadJsonArg(getFlag(rest, '--extra-fields'))
      process.stdout.write(JSON.stringify(buildCrmSchema({ workLabel, currency, extraFields }), null, 2) + '\n')
    } else if (cmd === 'draft-quote') {
      const tariff = loadJsonArg(getFlag(rest, '--tariff'))
      const items = loadJsonArg(getFlag(rest, '--items'))
      const company = loadJsonArg(getFlag(rest, '--company'))
      const vatRaw = getFlag(rest, '--vat-rate')
      const validRaw = getFlag(rest, '--valid-days')
      const out = draftQuote({
        tariff,
        items,
        company,
        clientName: getFlag(rest, '--client') ?? '',
        reference: getFlag(rest, '--ref') ?? '',
        vatRate: vatRaw !== undefined ? Number(vatRaw) : 20,
        currency: getFlag(rest, '--currency') ?? null,
        validDays: validRaw !== undefined ? Number(validRaw) : 30,
        issuedAt: getFlag(rest, '--issued-at') ?? null
      })
      process.stdout.write(JSON.stringify(out, null, 2) + '\n')
    } else if (cmd === 'call-summary') {
      const input = loadJsonArg(getFlag(rest, '--input')) ?? {}
      const out = buildCallSummary(input)
      if (getFlag(rest, '--format') === 'markdown') process.stdout.write(out.markdown + '\n')
      else process.stdout.write(JSON.stringify(out, null, 2) + '\n')
    } else {
      console.error('Usage: node business-desk.mjs <crm-schema|draft-quote|call-summary> [options]')
      process.exit(2)
    }
  } catch (err) {
    console.error('business-desk error:', err && err.message ? err.message : String(err))
    process.exit(1)
  }
}
