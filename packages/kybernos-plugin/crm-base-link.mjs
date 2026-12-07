// The CRM's contacts and companies live in the business base (owner decision 2026-12-08, « option A »): one contact list shared by the CRM, the shop, the agency
// and Kaby. The CRM keeps its file for its activities and as a mirror of the last contacts it wrote; when the base is there (the kybernos-db bundle publishes its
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
const isCompany = (rec) => rec.values.kind === 'company'

/** CRM field → base field, for a company and for a person; the value as the base takes it (an empty one as null). */
const COMPANY_MAP = Object.freeze({ name: 'name', domain: 'website', industry: 'sector', workspaceLine: 'phone', size: 'company_size', location: 'city', arr: 'yearly_revenue' })
const CONTACT_MAP = Object.freeze({ name: 'name', role: 'job_title', email: 'email', phone: 'phone', stage: 'crm_stage', dealValue: 'deal_value', agent: 'crm_agent', needsAction: 'needs_action', lastTouch: 'last_touch', source: 'crm_origin' })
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
  const crmIdByBase = new Map(records.map((r) => [r.id, crmIdOf(r)]))
  const companies = rows.filter(isCompany).map((r) => {
    const v = r.values
    return { id: crmIdOf(r), name: str(v.name), domain: str(v.website), industry: str(v.sector), workspaceLine: str(v.phone), size: str(v.company_size), location: str(v.city), arr: num(v.yearly_revenue) }
  })
  const contacts = rows.filter((r) => !isCompany(r)).map((r) => {
    const v = r.values
    const company = one(v.company)
    const ct = {
      id: crmIdOf(r), name: str(v.name), role: str(v.job_title), companyId: company && crmIdByBase.has(company) ? crmIdByBase.get(company) : '',
      email: str(v.email), phone: str(v.phone), stage: STAGE_OF[v.crm_stage] || 'Lead', dealValue: num(v.deal_value), agent: str(v.crm_agent),
      needsAction: v.needs_action === true, lastTouch: str(v.last_touch),
    }
    if (str(v.crm_origin) !== '') ct.source = str(v.crm_origin)
    return ct
  })
  return { companies, contacts }
}

/** The base values of a CRM entity, all of them (`keys` undefined) or only those CRM fields. `baseIdOf(crmCompanyId)` gives the base id of a company. */
function valuesOf (kind, e, keys, baseIdOf) {
  const map = kind === 'company' ? COMPANY_MAP : CONTACT_MAP
  const out = {}
  for (const k of Object.keys(map)) if (keys === undefined || keys.includes(k)) out[map[k]] = toBase(k, e[k])
  if (kind === 'contact' && (keys === undefined || keys.includes('companyId'))) out.company = e.companyId ? (baseIdOf(e.companyId) || null) : null
  if (keys === undefined) out.kind = kind === 'company' ? 'company' : 'person'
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
  const baseIdOf = (crmId) => { const r = index.get(crmId); return r ? r.id : undefined }
  const must = (r) => { if (!r.ok) throw new Error('base_refused: ' + str(r.message).slice(0, 160)); return r.record }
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
