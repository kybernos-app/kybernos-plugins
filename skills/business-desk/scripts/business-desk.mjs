#!/usr/bin/env node
// Generic business-desk CLI & library, for any trade or activity:
//   - crm-schema:   5 linked tables (Clients, Projects, Quotes, Calls with audio recording, Meetings),
//                   customizable via --work-label and --extra-fields.
//   - draft-quote:  exact quote calculator in integer minor units (HT / VAT / TTC, company identifiers
//                   and legalMentions[], always requiresOwnerApproval: true).
//   - call-summary: structured post-call / post-meeting summary ready for inbox and CRM.
//
// Nothing about a business is assumed: the currency, its decimals and the VAT rate come from the
// configuration (--config or flags) or the tariff. Zero external dependencies. Standard Node.js only.

import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The database's field rules (packages/kybernos-db), restated so that the script stays self-contained; its test holds the two together.
const FIELD_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/
const OPTION_KEY_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/
const RESERVED_KEYS = ['id', 'rev', 'created', 'modified', 'deleted', 'created_by', 'created_at', 'modified_by', 'modified_at', 'deleted_by', 'deleted_at']
const FIELD_TYPES = ['text', 'longtext', 'number', 'money', 'date', 'checkbox', 'choice', 'multichoice', 'person', 'url', 'email', 'phone', 'relation', 'attachment']
const PROTECTION = ['normal', 'personal', 'sensitive', 'secret']
const COLORS = ['gray', 'red', 'amber', 'green', 'teal', 'blue', 'purple', 'pink']
const FIELD_PROPS = ['key', 'type', 'label', 'required', 'protection', 'options', 'currency', 'precision', 'to', 'many', 'inverse', 'maxBytes']
const ONLY_FOR = { options: ['choice', 'multichoice'], currency: ['money'], precision: ['money'], to: ['relation'], many: ['relation'], inverse: ['relation'], maxBytes: ['attachment'] }
const MAX_FIELDS = 60
const MAX_OPTIONS = 50
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

const MAX_QUANTITY = 1000000000n
const MAX_AMOUNT = BigInt(Number.MAX_SAFE_INTEGER)
const DEFAULT_VALID_DAYS = 30
const CONFIG_KEYS = ['currency', 'decimals', 'vatRate', 'validDays']
const CURRENCY_RE = /^[A-Z]{3}$/
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
const LINE_BREAKS_RE = /[\t\n\u000b\u000c\r\u0085\u2028\u2029]+/g

const clean = (v, max = 400) => (typeof v === 'string' ? v.replace(CONTROL_RE, ' ').trim().slice(0, max) : '')
const oneLine = (v, max = 400) => clean(typeof v === 'string' ? v.replace(LINE_BREAKS_RE, ' ') : v, max)
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
/** Not given: absent, null or an empty text. Never read as 0. */
const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
const wholeNumber = (v) => (typeof v === 'number' && Number.isInteger(v) ? v : (typeof v === 'string' && /^\s*\d{1,9}\s*$/.test(v) ? Number(v) : null))

/** The currency of a call: the configured one or the tariff's; never guessed, and a tariff is never relabelled. */
function currencyOf (configured, listed) {
  const read = (v, from) => {
    if (blank(v)) return null
    const code = typeof v === 'string' ? v.trim().toUpperCase() : ''
    if (!CURRENCY_RE.test(code)) throw new Error(`invalid currency "${String(v)}" (${from}): expected an ISO 4217 code such as "EUR" or "USD"`)
    return code
  }
  const own = read(configured, 'configuration')
  const tariff = read(listed, 'tariff')
  if (own !== null && tariff !== null && own !== tariff) throw new Error(`the tariff is priced in ${tariff}: its prices cannot be quoted as ${own}`)
  if (own === null && tariff === null) throw new Error('currency is required: set it with --currency or --config, or in the tariff')
  return own ?? tariff
}

/** How many decimals the currency's minor unit has (2 for cents, 0 or 3 for some currencies). */
function decimalsOf (configured, listed) {
  const read = (v, from) => {
    if (blank(v)) return null
    const n = wholeNumber(v)
    if (n === null || n < 0 || n > 4) throw new Error(`decimals (${from}) must be a whole number from 0 to 4`)
    return n
  }
  const own = read(configured, 'configuration')
  const tariff = read(listed, 'tariff')
  if (own !== null && tariff !== null && own !== tariff) throw new Error(`the tariff counts ${tariff} decimals and the configuration ${own}`)
  if (own === null && tariff === null) throw new Error('decimals is required: set it with --decimals or --config, or in the tariff (2 for most currencies)')
  return own ?? tariff
}

/**
 * A non-negative number as exact digits and scale, read from its decimal text (1.005 is 1005 / 10^3, not its
 * binary neighbour). `null` for anything else.
 */
function decimal (v) {
  const text = typeof v === 'number' ? (Number.isFinite(v) && v >= 0 ? String(v) : '') : (typeof v === 'string' ? v.trim() : '')
  const m = /^(\d{1,40})(?:\.(\d{1,40}))?(?:e([+-]?\d{1,3}))?$/.exec(text)
  if (m === null) return null
  let digits = BigInt(m[1] + (m[2] ?? ''))
  let scale = (m[2] ?? '').length - Number(m[3] ?? 0)
  if (scale < 0) { digits *= 10n ** BigInt(-scale); scale = 0 }
  return { digits, one: 10n ** BigInt(scale) }
}
/** `n / d`, half rounded up; both non-negative. */
const roundDiv = (n, d) => (2n * n + d) / (2n * d)
const amount = (minor, what) => {
  if (minor > MAX_AMOUNT) throw new Error(`${what} is too large`)
  return Number(minor)
}

/**
 * Formats an amount in minor units with the currency's decimals (e.g. 12345, 2 -> "123.45").
 */
export function formatCents (minor, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 4) throw new Error('decimals must be a whole number from 0 to 4')
  const sign = minor < 0 ? '-' : ''
  const digits = String(Math.abs(Math.round(minor))).padStart(decimals + 1, '0')
  return decimals === 0 ? sign + digits : `${sign}${digits.slice(0, -decimals)}.${digits.slice(-decimals)}`
}

/** One extra field, checked as the database will check it; a money field gets the schema's currency when it names none. */
function extraField (def, at, tables, money) {
  const fail = (why) => { throw new Error(`${at}: ${why}`) }
  if (!isObject(def)) fail('invalid field definition')
  const { key, type, label } = def
  if (typeof key !== 'string' || !FIELD_KEY_RE.test(key)) fail(`invalid field key "${String(key)}" (lower-case letters, digits and _, starting with a letter, 40 at most)`)
  if (RESERVED_KEYS.includes(key)) fail(`the field key "${key}" is reserved`)
  if (!FIELD_TYPES.includes(type)) fail(`unsupported field type "${String(type)}"`)
  for (const prop of Object.keys(def)) {
    if (!FIELD_PROPS.includes(prop)) fail(`"${prop}" is not a field property`)
    if (ONLY_FOR[prop] && !ONLY_FOR[prop].includes(type)) fail(`"${prop}" does not apply to a ${type} field`)
  }
  const named = (v, max) => typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= max && !/[\u0000-\u001f\u007f]/.test(v)
  if (!named(label, 80)) fail('a label of 1 to 80 characters on one line is required')
  if (def.required !== undefined && typeof def.required !== 'boolean') fail('required is true or false')
  if (def.protection !== undefined && !PROTECTION.includes(def.protection)) fail('protection is one of ' + PROTECTION.join(', '))

  const field = { key, type, label: label.trim(), protection: def.protection ?? 'normal' }
  if (def.required === true) field.required = true
  if (type === 'choice' || type === 'multichoice') {
    if (!Array.isArray(def.options) || def.options.length < 1 || def.options.length > MAX_OPTIONS) fail(`a list of 1 to ${MAX_OPTIONS} options is required`)
    const seen = new Set()
    field.options = def.options.map((o) => {
      if (!isObject(o) || Object.keys(o).some((k) => !['key', 'label', 'color'].includes(k))) fail('an option is { key, label, color? }')
      if (typeof o.key !== 'string' || !OPTION_KEY_RE.test(o.key) || seen.has(o.key)) fail(`invalid or repeated option key "${String(o.key)}"`)
      seen.add(o.key)
      if (!named(o.label, 60)) fail('an option label is 1 to 60 characters')
      if (o.color !== undefined && !COLORS.includes(o.color)) fail('an option color is one of ' + COLORS.join(', '))
      return { key: o.key, label: o.label.trim(), ...(o.color === undefined ? {} : { color: o.color }) }
    })
  }
  if (type === 'money') {
    if (def.currency !== undefined && (typeof def.currency !== 'string' || !CURRENCY_RE.test(def.currency))) fail('currency is an ISO 4217 code')
    if (def.precision !== undefined && !(Number.isInteger(def.precision) && def.precision >= 0 && def.precision <= 4)) fail('precision is a whole number from 0 to 4')
    field.currency = def.currency ?? money.currency
    const precision = def.precision ?? (field.currency === money.currency ? money.decimals : undefined)
    if (precision !== undefined) field.precision = precision
  }
  if (type === 'relation') {
    if (!tables.includes(def.to)) fail(`a relation points at one of the tables: ${tables.join(', ')}`)
    if (def.many !== undefined && typeof def.many !== 'boolean') fail('many is true or false')
    if (def.inverse !== undefined && !named(def.inverse, 80)) fail('inverse is 1 to 80 characters')
    field.to = def.to
    field.many = def.many === true
    if (def.inverse !== undefined) field.inverse = def.inverse.trim()
  }
  if (type === 'attachment' && def.maxBytes !== undefined) {
    if (!(Number.isInteger(def.maxBytes) && def.maxBytes >= 1 && def.maxBytes <= MAX_ATTACHMENT_BYTES)) fail(`maxBytes is a whole number of bytes, at most ${MAX_ATTACHMENT_BYTES}`)
    field.maxBytes = def.maxBytes
  }
  return field
}

/**
 * Builds the 5-table generic business CRM schema for kybernos-db: `objects` in an order where every relation
 * points at an object listed before it. `currency` and `decimals` are required.
 * `workLabel` renames the Projects table (e.g. "Chantiers", "Dossiers", "Cases") and `extraFields`
 * (`{ <tableKey>: FieldDef[] }`) lets trade-specific skills extend it.
 */
export function buildCrmSchema ({
  workLabel = 'Projects',
  currency = null,
  decimals = null,
  extraFields = null
} = {}) {
  const cur = currencyOf(currency, null)
  const dec = decimalsOf(decimals, null)
  const projLabel = oneLine(workLabel, 60) || 'Projects'
  const money = (key, label) => ({ key, type: 'money', label, currency: cur, precision: dec, protection: 'sensitive' })
  const link = (key, label, to, inverse) => ({ key, type: 'relation', label, to, many: false, inverse, protection: 'normal' })
  const clientLink = (inverse) => link('client', 'Client', 'clients', inverse)
  const projectLink = (inverse) => link('project', projLabel, 'projects', inverse)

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
        clientLink(projLabel),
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
        money('estimated_amount', 'Estimated amount'),
        { key: 'summary', type: 'longtext', label: 'Summary', protection: 'normal' }
      ]
    },
    {
      key: 'quotes',
      label: 'Quotes',
      title: 'reference',
      fields: [
        { key: 'reference', type: 'text', label: 'Reference', required: true, protection: 'normal' },
        clientLink('Quotes'),
        projectLink('Quotes'),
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
        money('total_ht', 'Subtotal (excl. tax)'),
        money('total_vat', 'Tax (VAT)'),
        money('total_ttc', 'Total (incl. tax)'),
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
        clientLink('Calls'),
        projectLink('Calls'),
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
        { key: 'recording', type: 'attachment', label: 'Recording', maxBytes: MAX_ATTACHMENT_BYTES, protection: 'personal' },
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
        clientLink('Meetings'),
        projectLink('Meetings'),
        { key: 'scheduled_at', type: 'date', label: 'Date', protection: 'normal' },
        { key: 'location', type: 'text', label: 'Location / Link', protection: 'normal' },
        { key: 'summary', type: 'longtext', label: 'Summary', protection: 'normal' },
        { key: 'decisions', type: 'longtext', label: 'Decisions', protection: 'normal' },
        { key: 'action_items', type: 'longtext', label: 'Action items', protection: 'normal' },
        { key: 'recording', type: 'attachment', label: 'Recording', maxBytes: MAX_ATTACHMENT_BYTES, protection: 'personal' }
      ]
    }
  ]

  if (extraFields !== null && extraFields !== undefined) {
    if (!isObject(extraFields)) throw new Error('extraFields must be an object mapping table keys to arrays of field definitions')
    const byKey = new Map(objects.map((o) => [o.key, o]))
    const tables = [...byKey.keys()]
    for (const [tableKey, fieldList] of Object.entries(extraFields)) {
      const target = byKey.get(tableKey)
      if (!target) throw new Error(`extraFields: unknown table "${tableKey}"`)
      if (!Array.isArray(fieldList)) throw new Error(`extraFields.${tableKey}: expected an array of fields`)
      for (const f of fieldList) {
        const field = extraField(f, `extraFields.${tableKey}.${String(f?.key ?? '?')}`, tables, { currency: cur, decimals: dec })
        if (target.fields.some((existing) => existing.key === field.key)) throw new Error(`extraFields.${tableKey}: duplicate field key "${field.key}"`)
        target.fields.push(field)
      }
      if (target.fields.length > MAX_FIELDS) throw new Error(`extraFields.${tableKey}: a table has at most ${MAX_FIELDS} fields`)
    }
  }

  return {
    schemaVersion: 1,
    currency: cur,
    decimals: dec,
    objects
  }
}

/** The date written `YYYY-MM-DD`, when the calendar has it; else null. */
function dayOf (text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof text === 'string' ? text.trim() : '')
  if (m === null) return null
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return d.toISOString().slice(0, 10) === m[0] ? d : null
}

/** A line's or a tariff entry's unit price in minor units (BigInt), or null when it gives none. */
function unitPriceOf (source, one, where) {
  let minor = null
  let major = null
  if (!blank(source?.unitPriceCents)) {
    const d = decimal(source.unitPriceCents)
    if (d === null || d.digits % d.one !== 0n) throw new Error(`${where}: unitPriceCents must be a whole number of minor units, 0 or more`)
    minor = d.digits / d.one
  }
  if (!blank(source?.unitPrice)) {
    const d = decimal(source.unitPrice)
    if (d === null) throw new Error(`${where}: unitPrice must be a number, 0 or more, with a dot for the decimals`)
    major = roundDiv(d.digits * one, d.one)
  }
  if (minor !== null && major !== null && minor !== major) throw new Error(`${where}: unitPrice and unitPriceCents disagree`)
  return minor ?? major
}

function vatOf (v, where) {
  const d = decimal(v)
  if (d === null || d.digits > 100n * d.one) throw new Error(`${where}: vatRate must be a number between 0 and 100`)
  return { ...d, rate: Number(v) }
}

/**
 * Computes a generic draft quote in integer minor units (the `...Cents` fields) with company identifiers and
 * customizable legalMentions[]. The currency and its decimals come from the configuration or the tariff, the
 * VAT rate from the line, the tariff entry or the configuration (`vatRate`, 0 for no tax). Quantities and
 * prices are read as written and each line is rounded half up. A blank value is never read as 0.
 * Always produces status: 'draft' and requiresOwnerApproval: true.
 */
export function draftQuote ({
  tariff = null,
  items = [],
  company = {},
  clientName = '',
  reference = '',
  vatRate = null,
  currency = null,
  decimals = null,
  validDays = null,
  issuedAt = null
} = {}) {
  const comp = isObject(company) ? company : {}
  const companyName = oneLine(comp.name, 120)
  if (!companyName) throw new Error('company name is required')

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('at least one line item is required')
  }

  const cur = currencyOf(currency, tariff?.currency)
  const dec = decimalsOf(decimals, tariff?.decimals)
  const minorPerUnit = 10n ** BigInt(dec)
  if (!blank(vatRate)) vatOf(vatRate, 'configuration')

  const days = blank(validDays) ? DEFAULT_VALID_DAYS : wholeNumber(validDays)
  if (days === null || days < 1 || days > 365) throw new Error('validDays must be a whole number from 1 to 365')
  const issued = blank(issuedAt) ? dayOf(new Date().toISOString().slice(0, 10)) : dayOf(issuedAt)
  if (issued === null) throw new Error(`issuedAt must be a real date written YYYY-MM-DD, not "${String(issuedAt)}"`)
  const issueDate = issued.toISOString().slice(0, 10)
  const validUntil = new Date(issued.getTime() + days * 86400 * 1000).toISOString().slice(0, 10)

  const catalog = new Map()
  if (isObject(tariff) && Array.isArray(tariff.items)) {
    for (const entry of tariff.items) {
      if (entry && typeof entry.code === 'string' && entry.code.trim() !== '') {
        catalog.set(entry.code.trim(), entry)
      }
    }
  }

  const lines = []
  const byRate = new Map()
  let totalHt = 0n
  let totalVat = 0n

  for (let i = 0; i < items.length; i += 1) {
    const raw = items[i]
    const where = `item[${i}]`
    if (!isObject(raw)) throw new Error(`${where}: expected an object`)

    const code = typeof raw.code === 'string' && raw.code.trim() !== '' ? raw.code.trim() : null
    const matched = code !== null ? catalog.get(code) ?? null : null
    const own = unitPriceOf(raw, minorPerUnit, where)
    if (code !== null && matched === null && own === null) throw new Error(`${where}: unknown tariff code "${code}"`)

    const description = oneLine(raw.description ?? matched?.description, 240)
    if (!description) throw new Error(`${where}: description is required`)

    const quantity = decimal(raw.quantity === undefined ? 1 : raw.quantity)
    if (quantity === null || quantity.digits === 0n || quantity.digits > MAX_QUANTITY * quantity.one) {
      throw new Error(`${where}: quantity must be a number above 0, ${MAX_QUANTITY} at most`)
    }

    const unitPrice = own ?? unitPriceOf(matched, minorPerUnit, `tariff entry "${code}"`)
    if (unitPrice === null) throw new Error(`${where}: unitPriceCents or unitPrice is required`)

    const rate = [raw.vatRate, matched?.vatRate, vatRate].find((v) => !blank(v))
    if (rate === undefined) throw new Error(`${where}: vatRate is required: give it on the line, the tariff entry or the configuration (0 for no tax)`)
    const vat = vatOf(rate, where)

    const ht = roundDiv(quantity.digits * unitPrice, quantity.one)
    const tax = roundDiv(ht * vat.digits, 100n * vat.one)

    totalHt += ht
    totalVat += tax

    const bucket = byRate.get(vat.rate) ?? { rate: vat.rate, base: 0n, vat: 0n }
    bucket.base += ht
    bucket.vat += tax
    byRate.set(vat.rate, bucket)

    lines.push({
      code,
      description,
      unit: oneLine(raw.unit ?? matched?.unit ?? 'unit', 24) || 'unit',
      quantity: Number(raw.quantity ?? 1),
      unitPriceCents: amount(unitPrice, `${where}: the unit price`),
      vatRate: vat.rate,
      htCents: amount(ht, `${where}: the line total`),
      vatCents: amount(tax, `${where}: the line tax`),
      ttcCents: amount(ht + tax, `${where}: the line total`)
    })
  }

  const totals = {
    htCents: amount(totalHt, 'the total'),
    vatCents: amount(totalVat, 'the total tax'),
    ttcCents: amount(totalHt + totalVat, 'the total')
  }

  const identifiers = {}
  if (isObject(comp.identifiers)) {
    for (const [k, v] of Object.entries(comp.identifiers)) {
      const ck = oneLine(k, 40)
      const cv = oneLine(String(v ?? ''), 120)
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
    reference: oneLine(reference, 60) || `DRAFT-${issueDate.replace(/-/g, '')}`,
    currency: cur,
    decimals: dec,
    issuedAt: issueDate,
    validUntil,
    clientName: oneLine(clientName, 120) || null,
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
        baseHtCents: Number(b.base),
        vatCents: Number(b.vat),
        baseHtFormatted: formatCents(Number(b.base), dec),
        vatFormatted: formatCents(Number(b.vat), dec)
      })),
    totals: {
      ...totals,
      htFormatted: formatCents(totals.htCents, dec),
      vatFormatted: formatCents(totals.vatCents, dec),
      ttcFormatted: formatCents(totals.ttcCents, dec)
    },
    warnings
  }
}

/** Text a caller or a transcript supplied, written into Markdown so that it stays text. */
const inline = (s) => s.replace(/[\\`*_[\]<>#|~]/g, '\\$&').replace(/^[-+=]/, '\\$&').replace(/^(\d{1,9})([.)])/, '$1\\$2')

/**
 * Formats a concise, structured post-call / post-meeting summary (max 4 summary lines,
 * decisions, action items, recording reference) ready for front-desk inbox and kybernos-db CRM.
 * A recording is kept only with consent. Nothing is deleted here: `recordingDeleted` repeats what the
 * caller of this function says, and a recording that must still go is named in `recordingToDelete`.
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
  const list = (v) => (Array.isArray(v) ? v : []).map((s) => oneLine(String(s ?? ''), 240)).filter(Boolean)
  const lines = list(Array.isArray(summaryLines) ? summaryLines : [summaryLines]).slice(0, 4)
  const decs = list(decisions)
  const actions = list(actionItems)

  const consent = recordingConsent === true
  const deleted = recordingDeleted === true
  const ref = oneLine(recordingRef, 1000) || null
  const kept = consent && !deleted ? ref : null
  const toDelete = !consent && !deleted ? ref : null

  const name = oneLine(callerName, 80) || null
  const phone = oneLine(callerPhone, 40) || null
  const title = oneLine(subject, 120) || 'Call summary'

  const md = [`## ${inline(title)}`]
  if (name || phone) md.push(`**Contact:** ${[name, phone].filter(Boolean).map(inline).join(' · ')}`)
  if (lines.length > 0) {
    md.push('', '### Summary')
    for (const l of lines) md.push(`- ${inline(l)}`)
  }
  if (decs.length > 0) {
    md.push('', '### Decisions')
    for (const d of decs) md.push(`- ${inline(d)}`)
  }
  if (actions.length > 0) {
    md.push('', '### Follow-ups')
    for (const a of actions) md.push(`- [ ] ${inline(a)}`)
  }
  let recording = consent ? 'none' : 'not recorded (message-only)'
  if (deleted) recording = 'deleted'
  else if (kept !== null) recording = inline(kept)
  else if (toDelete !== null) recording = `not to be kept (message-only), still to delete: ${inline(toDelete)}`
  md.push('', `**Recording:** ${recording}`)
  if (approvalRequired === true) md.push('**Owner approval required:** yes')

  return {
    subject: title,
    callerName: name,
    callerPhone: phone,
    summaryLines: lines,
    summary: lines.join('\n'),
    decisions: decs,
    actionItems: actions,
    recordingRef: kept,
    recordingDeleted: deleted,
    recordingDeletionRequired: toDelete !== null,
    recordingToDelete: toDelete,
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

/** The business's own settings: `--config`, each one replaced by its flag when the flag is given. */
const settingsOf = (argv) => {
  const config = loadJsonArg(getFlag(argv, '--config')) ?? {}
  if (!isObject(config)) throw new Error('--config must be a JSON object')
  const unknown = Object.keys(config).filter((k) => !CONFIG_KEYS.includes(k))
  if (unknown.length > 0) throw new Error(`--config: unknown setting "${unknown[0]}" (known: ${CONFIG_KEYS.join(', ')})`)
  return {
    currency: getFlag(argv, '--currency') ?? config.currency,
    decimals: getFlag(argv, '--decimals') ?? config.decimals,
    vatRate: getFlag(argv, '--vat-rate') ?? config.vatRate,
    validDays: getFlag(argv, '--valid-days') ?? config.validDays
  }
}

// Compared as real files: run through a symlink, the CLI must still run.
const isMain = () => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch (e) { return false }
}
if (isMain()) {
  const [cmd, ...rest] = process.argv.slice(2)
  try {
    if (cmd === 'crm-schema') {
      const { currency, decimals } = settingsOf(rest)
      const workLabel = getFlag(rest, '--work-label')
      const extraFields = loadJsonArg(getFlag(rest, '--extra-fields'))
      process.stdout.write(JSON.stringify(buildCrmSchema({ workLabel, currency, decimals, extraFields }), null, 2) + '\n')
    } else if (cmd === 'draft-quote') {
      const out = draftQuote({
        ...settingsOf(rest),
        tariff: loadJsonArg(getFlag(rest, '--tariff')),
        items: loadJsonArg(getFlag(rest, '--items')),
        company: loadJsonArg(getFlag(rest, '--company')),
        clientName: getFlag(rest, '--client') ?? '',
        reference: getFlag(rest, '--ref') ?? '',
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
