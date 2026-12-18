// One HubSpot record: what is read, what may be changed, and how a change goes out. Pure: the connector is passed in, nothing here knows DSH.
// The field list is closed on purpose. A value the page sends is checked against it here, on the host.

const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').trim()
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export const OBJECTS = Object.freeze({
  deal: {
    type: 'deals', label: { en: 'Deal', fr: 'Opportunité' }, title: (p) => p.dealname, names: ['dealname'], hidden: ['pipeline'],
    fields: [
      { key: 'dealstage', label: { en: 'Stage', fr: 'Étape' }, type: 'choice', required: true },
      { key: 'amount', label: { en: 'Amount', fr: 'Montant' }, type: 'number' },
      { key: 'closedate', label: { en: 'Close date', fr: 'Clôture prévue' }, type: 'date' },
      { key: 'hubspot_owner_id', label: { en: 'Owner', fr: 'Responsable' }, type: 'choice' }
    ]
  },
  contact: {
    type: 'contacts', label: { en: 'Contact', fr: 'Contact' }, title: (p) => [p.firstname, p.lastname].filter(Boolean).join(' ') || p.email, names: ['firstname', 'lastname', 'email'], hidden: [],
    fields: [
      { key: 'firstname', label: { en: 'First name', fr: 'Prénom' }, type: 'text' },
      { key: 'lastname', label: { en: 'Last name', fr: 'Nom' }, type: 'text' },
      { key: 'email', label: { en: 'Email', fr: 'E-mail' }, type: 'email' },
      { key: 'phone', label: { en: 'Phone', fr: 'Téléphone' }, type: 'text' },
      { key: 'jobtitle', label: { en: 'Job title', fr: 'Poste' }, type: 'text' }
    ]
  },
  company: {
    type: 'companies', label: { en: 'Company', fr: 'Entreprise' }, title: (p) => p.name || p.domain, names: ['name', 'domain'], hidden: [],
    fields: [
      { key: 'name', label: { en: 'Name', fr: 'Nom' }, type: 'text', required: true },
      { key: 'phone', label: { en: 'Phone', fr: 'Téléphone' }, type: 'text' },
      { key: 'city', label: { en: 'City', fr: 'Ville' }, type: 'text' }
    ]
  }
})

// ── values ───────────────────────────────────────────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0')
/** HubSpot keeps a close date as an instant: the day is the one of this computer, and a day goes back out as its noon, so that it stays that day nearby. */
const dayOf = (v) => {
  if (/^\d{4}-\d\d-\d\d$/.test(v)) return v
  const t = new Date(/^\d{10,}$/.test(v) ? Number(v) : v)
  return Number.isNaN(t.getTime()) ? '' : t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate())
}
export function normal (field, raw) {
  const v = raw === null || raw === undefined ? '' : String(raw)
  if (v === '') return ''
  if (field.type === 'number') return Number.isFinite(Number(v)) ? String(Number(v)) : v
  if (field.type === 'date') return dayOf(v)
  return v
}
const outgoing = (field, value) => {
  if (field.type !== 'date' || value === '') return value
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d, 12).toISOString()
}
/** The checked value of one field, or a throw whose message is for the person. */
export function checkValue (field, raw) {
  const bad = (code) => { const e = new Error(code); e.code = code; e.field = field.key; throw e }
  if (typeof raw !== 'string' && typeof raw !== 'number') bad('bad_value')
  const v = String(raw).trim()
  if (v !== clean(v) || v.length > 200) bad('bad_value')
  if (v === '') return field.required ? bad('required') : ''
  if (field.type === 'number') {
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(v)) bad('bad_number')
    return String(Number(v))
  }
  if (field.type === 'date') {
    const t = /^(19|20)\d\d-\d\d-\d\d$/.test(v) ? new Date(v + 'T00:00:00Z') : null
    if (t === null || Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== v) bad('bad_date')
    return v
  }
  if (field.type === 'email' && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>".]{2,}$/.test(v)) bad('bad_email')
  if (field.type === 'choice') {
    const hit = (field.options ?? []).find((o) => o.value === v) ?? (field.options ?? []).find((o) => o.label.toLowerCase() === v.toLowerCase())
    return hit ? hit.value : bad('bad_choice')
  }
  return v
}

// ── reading ──────────────────────────────────────────────────────────────────────────────────────────────────
/** The connector wraps answers in a different number of boxes from one action to the next: look for the shape, not the path. */
function find (value, match, depth = 0) {
  if (depth > 6 || value === null || typeof value !== 'object') return undefined
  if (match(value)) return value
  for (const sub of Object.values(value)) { const hit = find(sub, match, depth + 1); if (hit !== undefined) return hit }
  return undefined
}
const listOf = (data, item) => find(data, (v) => Array.isArray(v) && v.length > 0 && v.every((x) => isObj(x) && item(x))) ?? []

export function createHubspot (connector) {
  const call = async (tool, args, options) => {
    const seam = connector()
    if (typeof seam !== 'function') return { ok: false, error: 'not connected' }
    try { return (await seam(tool, args, options)) ?? { ok: false, error: 'no answer', unsure: true } } catch (e) { return { ok: false, error: 'call failed', unsure: true } }
  }
  const need = async (tool, args) => {
    const r = await call(tool, args)
    if (r.ok !== true) { const e = new Error(clean(r.error).slice(0, 200) || 'no answer'); e.code = /not connected|no composio key|no active connection/i.test(String(r.error)) ? 'not_connected' : 'unreadable'; throw e }
    return r.data
  }

  async function read (object, id) {
    const def = OBJECTS[object]
    const properties = [...new Set([...def.fields.map((f) => f.key), ...def.names, ...def.hidden])]
    const data = await need('HUBSPOT_READ_CRM_OBJECT_BY_ID', { objectType: def.type, objectId: id, properties })
    const row = find(data, (v) => isObj(v.properties) && String(v.id) === id)
    if (row === undefined || row.archived === true) { const e = new Error('no such record'); e.code = 'not_found'; throw e }
    const raw = {}
    for (const k of properties) raw[k] = row.properties[k] === null || row.properties[k] === undefined ? '' : String(row.properties[k])
    return { raw, title: clean(def.title(raw)).slice(0, 120) || '#' + id }
  }

  /** The fields with their choices. A choice list that cannot be read leaves the field shown and locked, never free. */
  async function fieldsFor (object, raw) {
    const out = []
    for (const f of OBJECTS[object].fields) {
      const field = { ...f }
      if (f.type === 'choice') {
        try {
          if (f.key === 'dealstage') {
            const pipelines = listOf(await need('HUBSPOT_RETRIEVE_ALL_PIPELINES_FOR_SPECIFIED_OBJECT_TYPE', { objectType: 'deals' }), (x) => Array.isArray(x.stages))
            const mine = pipelines.find((p) => String(p.id) === raw.pipeline)
            field.options = (mine?.stages ?? []).filter((s) => s.archived !== true).sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)).map((s) => ({ value: String(s.id), label: clean(s.label).slice(0, 80) }))
          } else {
            const owners = listOf(await need('HUBSPOT_RETRIEVE_OWNERS', {}), (x) => x.id !== undefined && ('email' in x || 'firstName' in x || 'lastName' in x))
            field.options = owners.filter((o) => o.archived !== true).map((o) => ({ value: String(o.id), label: clean([o.firstName, o.lastName].filter(Boolean).join(' ') || o.email).slice(0, 80) }))
          }
        } catch (e) { field.options = [] }
        // A value the list does not hold (a former colleague): shown as it is, and nothing is chosen over it.
        field.locked = field.options.length === 0
        if (raw[f.key] !== '' && !field.options.some((o) => o.value === raw[f.key])) field.options.unshift({ value: raw[f.key], label: raw[f.key] })
      }
      out.push(field)
    }
    return out
  }

  async function search (object, query) {
    const def = OBJECTS[object]
    const rows = listOf(await need('HUBSPOT_SEARCH_CRM_OBJECTS_BY_CRITERIA', { objectType: def.type, query, limit: 10, properties: def.names }), (x) => isObj(x.properties) && x.id !== undefined)
    return rows.map((r) => ({ id: String(r.id), title: clean(def.title(r.properties)).slice(0, 120) || '#' + r.id }))
  }

  /** One request, never repeated. `raw` holds earlier values to put back as they were. */
  const write = (object, id, fields, values, raw = {}) => {
    const properties = {}
    for (const [k, v] of Object.entries(values)) {
      const field = fields.find((f) => f.key === k)
      properties[k] = raw[k] !== undefined && normal(field, raw[k]) === v ? raw[k] : outgoing(field, v)
    }
    return call('HUBSPOT_PARTIALLY_UPDATE_CRM_OBJECT_BY_ID', { objectType: OBJECTS[object].type, objectId: id, properties }, { once: true })
  }
  return { read, fieldsFor, search, write }
}
