// The CRM's contacts and companies live in the business base (owner decision 2026-12-08, « option A »): one contact list shared by the CRM, the shop, the agency
// and Kaby. Its activities followed on 2026-12-22 (below). The CRM keeps its file as a mirror of what it last wrote; when the base is there (the kybernos-db bundle publishes its
// door on `globalThis[Symbol.for('kybernos.db')].contacts`), a read takes the contacts and companies from the base and a write sends what changed to it.
//
// A company is a row of the base's Contacts whose « Kind » is company. A CRM id stays valid: a row that came from the CRM keeps it in `crm_ref`, a row born in the
// base is known to the CRM by its own id. The first time the door is there, the CRM's rows go in once (`linkCrm`): companies matched by name, people by e-mail,
// a base value is never overwritten by the CRM's (only empty fields are filled), and a copy of the CRM file is kept beside it first.
// Without the door (the bundle off, the tests), the CRM reads and writes its file as before.

import { copyFileSync, existsSync } from 'node:fs'

const SEAM = Symbol.for('kybernos.db')
const STAGES = Object.freeze({ Lead: 'lead', Qualified: 'qualified', Proposal: 'proposal', Customer: 'customer' })
const STAGE_OF = Object.freeze(Object.fromEntries(Object.entries(STAGES).map(([k, v]) => [v, k])))

/** The base's contacts door, or null when the base is not there. */
export function baseDoor () {
  try {
    const s = globalThis[SEAM]
    const d = s !== undefined && s !== null && s.version === 1 ? s.contacts : null
    return d && typeof d.list === 'function' && typeof d.create === 'function' && typeof d.update === 'function' && typeof d.remove === 'function' ? d : null
  } catch (e) { return null }
}

const blank = (v) => v === undefined || v === null || v === '' || v === false || v === 0 || (Array.isArray(v) && v.length === 0)
const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v))
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const one = (v) => (Array.isArray(v) ? v[0] : v)
const crmIdOf = (rec) => (typeof rec.values.crm_ref === 'string' && rec.values.crm_ref !== '' ? rec.values.crm_ref : rec.id)
const isCompany = (rec) => rec.values.kind === CRM_DOCS.company.kind

/** CRM field → base field, for a company and for a person; the value as the base takes it (an empty one as null). */
// Two projections, never two copies of a row. The discriminator is not editable.
export const CRM_DOCS = Object.freeze({
  company: Object.freeze({ object: 'contact', kind: 'company', title: 'name', display: 'Logo',
    fields: Object.freeze({ name: 'name', domain: 'website', industry: 'sector', workspaceLine: 'phone', size: 'company_size', location: 'city', arr: 'yearly_revenue' }) }),
  contact: Object.freeze({ object: 'contact', kind: 'person', title: 'name', display: 'Avatar',
    relation: Object.freeze({ key: 'company', to: 'company', inverse: 'contacts' }),
    fields: Object.freeze({ name: 'name', role: 'job_title', email: 'email', phone: 'phone', stage: 'crm_stage', dealValue: 'deal_value', agent: 'crm_agent', needsAction: 'needs_action', lastTouch: 'last_touch', source: 'crm_origin' }) })
})

function project (doc, row) {
  const entity = { id: crmIdOf(row) }
  for (const [key, field] of Object.entries(doc.fields)) {
    const value = row.values[field]
    if (key === 'source' && str(value) === '') continue
    if (key === 'stage') entity[key] = STAGE_OF[value] || 'Lead'
    else if (key === 'needsAction') entity[key] = value === true
    else if (key === 'arr' || key === 'dealValue') entity[key] = num(value)
    else entity[key] = str(value)
  }
  return entity
}
const toBase = (crmKey, value) => {
  if (crmKey === 'stage') return STAGES[value] || null
  if (crmKey === 'needsAction') return value === true
  if (crmKey === 'dealValue' || crmKey === 'arr') return num(value) === 0 ? null : num(value)
  if (crmKey === 'industry' && value === 'General') return null
  return str(value).trim() === '' ? null : str(value).trim()
}

/** The base's rows as the CRM's `{ companies, contacts }` (newest first, as the CRM adds them). */
export function fromBase (records) {
  const rows = records.slice().reverse()
  const crmIdByBase = new Map(records.filter(isCompany).map((r) => [r.id, crmIdOf(r)]))
  const companies = rows.filter(isCompany).map(r => project(CRM_DOCS.company, r))
  const contacts = rows.filter(r => !isCompany(r)).map(r => {
    const company = one(r.values[CRM_DOCS.contact.relation.key])
    return { ...project(CRM_DOCS.contact, r), companyId: crmIdByBase.get(company) || '' }
  })
  return { companies, contacts }
}

/** The base values of a CRM entity, all of them (`keys` undefined) or only those CRM fields. `baseIdOf(crmCompanyId)` gives the base id of a company. */
function valuesOf (kind, e, keys, baseIdOf) {
  const map = CRM_DOCS[kind].fields
  const out = {}
  for (const k of Object.keys(map)) if (keys === undefined || keys.includes(k)) out[map[k]] = toBase(k, e[k])
  if (kind === 'contact' && (keys === undefined || keys.includes('companyId'))) out[CRM_DOCS.contact.relation.key] = e.companyId ? (baseIdOf(e.companyId) || null) : null
  if (keys === undefined) out.kind = CRM_DOCS[kind].kind
  return out
}

/** The index of the base's rows by CRM id. */
const indexOf = (records) => new Map(records.map((r) => [crmIdOf(r), r]))

/**
 * Sends the CRM's changes (`changes` from its journal diff, contacts and companies only) to the base. Throws when the base refuses one, so the CRM file is not
 * written either. Companies first, so a person can point at a company made in the same write.
 */
export function pushToBase (door, changes, by = 'crm') {
  const listed = door.list()
  if (!listed.ok) throw new Error('base_unavailable')
  const index = indexOf(listed.records)
  const baseIdOf = (crmId) => {
    const row = index.get(crmId)
    if (!row || !isCompany(row)) throw new Error('base_refused: Choose an existing company.')
    return row.id
  }
  const must = (r) => {
    if (r.ok) return r.record
    // a business rule stopped it, or it waits for the person: said as it is, not as a failure of the base
    if (r.error === 'rule' || r.error === 'waiting') throw Object.assign(new Error(str(r.message)), { code: r.error, rule: r.rule })
    throw new Error('base_refused: ' + str(r.message).slice(0, 160))
  }
  const order = (c) => (c.kind === 'company' ? 0 : 1)
  for (const c of changes.filter((x) => x.kind === 'company' || x.kind === 'contact').sort((a, b) => order(a) - order(b))) {
    const there = index.get(c.entityId)
    if (c.after === null) { if (there) must(door.remove(there.id, by)); continue }
    if (!there) {
      const values = valuesOf(c.kind, c.after, undefined, baseIdOf)
      const rec = must(door.create(values, by))
      if (rec.id !== c.entityId) must(door.update(rec.id, { crm_ref: c.entityId }, by))
      index.set(c.entityId, { id: rec.id, values: { ...rec.values, crm_ref: c.entityId } })
      continue
    }
    const keys = c.before === null ? undefined : Object.keys({ ...c.before, ...c.after }).filter((k) => JSON.stringify(c.before[k]) !== JSON.stringify(c.after[k]))
    const values = valuesOf(c.kind, c.after, keys, baseIdOf)
    if (Object.keys(values).length > 0) must(door.update(there.id, values, by))
  }
}

// ── the activities (calls, messages, e-mails, tasks, notes) ─────────────────────────────────────────────────────────────────
// Same rules as the contacts: they go in once, a copy of the file first, and the CRM keeps reading its file until every one of them reads back the same.
// A contact that is not in the base (deleted since, never matched) is no relation: its CRM id is kept as text, so nothing of the timeline is lost.

const ACTIVITY_MAP = Object.freeze({
  type: 'type', direction: 'direction', time: 'time_label', createdAt: 'happened_at', body: 'body', summary: 'summary', unhandled: 'unhandled', duration: 'duration', freq: 'freq',
  responseMinutes: 'response_minutes', source: 'source', assetEventId: 'event_ref', remoteAddress: 'remote_address', subject: 'subject', status: 'status', recordingUrl: 'recording_url',
  unmatched: 'unmatched', agentId: 'agent_id', agentName: 'agent_name',
})
const FLAGS = Object.freeze(['unhandled', 'unmatched'])
const FIGURES = Object.freeze(['freq', 'responseMinutes'])
const lineOf = (a) => str(a.subject || a.body).replace(/\s+/g, ' ').trim().slice(0, 120) || a.type

/** An activity of the CRM as a row of the base. `baseIdOf(crmId)` gives the row of a contact or company. */
function rowOf (a, baseIdOf) {
  const out = { title: lineOf(a), day: str(a.createdAt).slice(0, 10) || null, crm_ref: a.id }
  for (const [k, to] of Object.entries(ACTIVITY_MAP)) out[to] = FLAGS.includes(k) ? a[k] === true : FIGURES.includes(k) ? (typeof a[k] === 'number' ? a[k] : null) : str(a[k]) === '' ? null : a[k]
  for (const [k, to] of [['contactId', 'contact'], ['companyId', 'company']]) {
    const row = a[k] ? baseIdOf(a[k]) : undefined
    out[to] = row || null
    out[to + '_ref'] = a[k] && !row ? a[k] : null
  }
  return out
}

/** The base's rows as the CRM's activities, newest first. `contacts` are the rows of the contacts. */
export function activitiesFromBase (records, contacts) {
  const crmIdByBase = new Map(contacts.map((r) => [r.id, crmIdOf(r)]))
  return records.slice().reverse().map((r) => {
    const v = r.values
    const a = { id: crmIdOf(r), contactId: crmIdByBase.get(one(v.contact)) || str(v.contact_ref), companyId: crmIdByBase.get(one(v.company)) || str(v.company_ref) }
    for (const [k, from] of Object.entries(ACTIVITY_MAP)) if (!blank(v[from]) || (FIGURES.includes(k) && v[from] === 0)) a[k] = v[from]
    if (a.body === undefined) a.body = str(v.title) // a row made in the Tables with its first field only
    if (a.createdAt === undefined && !blank(v.day)) a.createdAt = v.day + 'T12:00:00.000Z'
    return a
  }).sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
}

/** Whether a stored value already says what the CRM would write: the same, or the whole text of which the CRM keeps the first part. */
const holds = (stored, v) => (blank(stored) && blank(v)) || stored === v || (v === false && blank(stored)) || (typeof stored === 'string' && typeof v === 'string' && v.length >= 300 && stored.startsWith(v))

/** Sends the CRM's changes of activities to the base. Throws when the base refuses one, so the CRM file is not written either. */
export function pushActivities (door, changes, by = 'crm') {
  const mine = changes.filter((c) => c.kind === 'activity')
  if (mine.length === 0) return
  const people = door.list(); const rows = door.activities.list()
  if (!people.ok || !rows.ok) throw new Error('base_unavailable')
  const contacts = indexOf(people.records); const index = indexOf(rows.records)
  const must = (r) => { if (!r.ok) throw new Error('base_refused: ' + str(r.message).slice(0, 160)) }
  for (const c of mine) {
    const there = index.get(c.entityId)
    if (c.after === null) { if (there) must(door.activities.remove(there.id, by)); continue }
    const next = rowOf(c.after, (id) => contacts.get(id)?.id)
    if (!there) {
      // an undone delete, or an event the server sends again: the same row comes back, with what another module keeps on it (a transcript, a ticket)
      const back = typeof door.activities.revive === 'function' ? door.activities.revive(c.entityId, by) : { ok: false }
      if (!back.ok) { must(door.activities.create(next, by)); continue }
      const values = Object.fromEntries(Object.entries(next).filter(([k, v]) => k !== 'crm_ref' && !holds(back.record.values[k], v)))
      if (Object.keys(values).length > 0) must(door.activities.update(back.record.id, values, by))
      continue
    }
    const was = c.before === null ? {} : rowOf(c.before, (id) => contacts.get(id)?.id)
    const values = Object.fromEntries(Object.entries(next).filter(([k, v]) => k !== 'crm_ref' && v !== was[k]))
    if (Object.keys(values).length > 0) must(door.activities.update(there.id, values, by))
  }
}

/** The CRM's activities go into the base, once: `{ ok, moved, backup }`. `same(list)` says whether what the base gives back is what the CRM had. */
export function linkActivities (door, data, { filePath, same, by = 'crm', now = Date.now() } = {}) {
  const l = door.activities.link({ by })
  if (!l.ok) return { ok: false, error: l.error || 'link_failed' }
  let backup = null
  if (typeof filePath === 'string' && existsSync(filePath)) {
    backup = filePath.replace(/\.json$/i, '') + '.before-activities-' + new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15) + '.json'
    copyFileSync(filePath, backup)
  }
  const there = door.activities.list()
  if (!there.ok) return { ok: false, error: there.error || 'list_failed', backup }
  const known = indexOf(there.records)
  const todo = data.activities.filter((a) => !known.has(a.id)).reverse()
  try { pushActivities(door, todo.map((a) => ({ kind: 'activity', entityId: a.id, before: null, after: a })), by) } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 200), backup } }
  const back = door.activities.list(); const people = door.list()
  if (!back.ok || !people.ok || !same(activitiesFromBase(back.records, people.records))) return { ok: false, error: 'not_the_same', backup }
  return { ok: true, moved: todo.length, backup }
}

/**
 * The CRM's rows go into the base, once: `{ ok, db, companies: { matched, created }, contacts: { matched, created }, backup }`. Companies are matched by name and people
 * by e-mail (both ignoring case); a matched row keeps its values, only its empty fields are filled and the CRM id is noted on it.
 */
export function linkCrm (door, data, { filePath, lang = 'en', by = 'crm', now = Date.now() } = {}) {
  const l = door.link({ lang, by })
  if (!l.ok) return { ok: false, error: l.error || 'link_failed' }
  let backup = null
  if (typeof filePath === 'string' && existsSync(filePath)) {
    backup = filePath.replace(/\.json$/i, '') + '.before-base-' + new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15) + '.json'
    copyFileSync(filePath, backup)
  }
  const listed = door.list()
  if (!listed.ok) return { ok: false, error: listed.error || 'list_failed' }
  const index = indexOf(listed.records)
  const pool = listed.records.slice()
  const baseIdOf = (crmId) => { const r = index.get(crmId); return r ? r.id : undefined }
  const lower = (v) => str(v).trim().toLowerCase()
  const counts = { companies: { matched: 0, created: 0 }, contacts: { matched: 0, created: 0 } }
  const place = (kind, e) => {
    if (index.has(e.id)) return
    const key = kind === 'company' ? lower(e.name) : lower(e.email)
    const match = key === '' ? undefined : pool.find((r) => (kind === 'company') === isCompany(r) && (kind === 'company' ? lower(r.values.name) : lower(r.values.email)) === key && !(typeof r.values.crm_ref === 'string' && r.values.crm_ref !== ''))
    const all = valuesOf(kind, e, undefined, baseIdOf)
    if (match !== undefined) {
      const fill = {}
      for (const [k, v] of Object.entries(all)) if (k !== 'kind' && blank(match.values[k]) && !blank(v)) fill[k] = v
      if (match.id !== e.id) fill.crm_ref = e.id
      const r = door.update(match.id, fill, by)
      if (!r.ok) throw new Error('base_refused: ' + str(r.message).slice(0, 160))
      match.values = r.record.values
      index.set(e.id, r.record)
      counts[kind === 'company' ? 'companies' : 'contacts'].matched += 1
      return
    }
    let r = door.create({ ...all, crm_ref: e.id }, by)
    // an address the base does not take (a malformed e-mail or phone) must not stop the move: the row goes in without it
    if (!r.ok) { const rest = { ...all }; for (const k of ['email', 'phone', 'website']) delete rest[k]; r = door.create({ ...rest, crm_ref: e.id }, by) }
    if (!r.ok) throw new Error('base_refused: ' + str(r.message).slice(0, 160))
    index.set(e.id, r.record)
    pool.push(r.record)
    counts[kind === 'company' ? 'companies' : 'contacts'].created += 1
  }
  try {
    for (const c of data.companies) place('company', c)
    for (const c of data.contacts) place('contact', c)
  } catch (e) { return { ok: false, error: String(e.message || e).slice(0, 200), backup } }
  return { ok: true, db: l.db, ...counts, backup }
}
