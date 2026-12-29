// kybernos-db — `import_links_plan`: the second pass of an import. Rows come in with the id another app gave to the record they belong to (a contact with its « Company ID »);
// this compares those ids with the ones the other table holds and says which links are certain.
//
// It writes nothing. Its `updates` are what `records_update` takes, so rights, record rules, approvals and the journal apply as to any other change.
// Only a certain link is proposed: a key nobody has, a key two records share, several keys for a single link, or a link that already says something else is left out and counted.
// It keeps no state: what is linked is no longer proposed, so calling it again gives the next batch, and calling it at the end proves the result.
import { findObject } from '../store/catalog.mjs'
import { BATCH_MAX } from './tools.mjs'

export const RELATION_NAMES = ['import_links_plan']
const KEYS = ['text', 'email', 'phone', 'url', 'number']
const SHOWN = 10
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (error, detail) => ({ ok: false, error, detail })
const keyOf = (v) => (v === null || v === undefined ? '' : String(v).trim())
/** `import_source` joins the ids of a list with `;`. */
const keysOf = (v) => [...new Set(keyOf(v).split(';').map((k) => k.trim()).filter((k) => k !== ''))]

/** Compares two lists of records. `from` is the field of `sources` that holds the outside id, `key` the field of `targets` that holds the same id. */
export function planLinks ({ sources, targets, field, from, key }) {
  const index = new Map()
  for (const t of targets) {
    const k = keyOf(t.values[key])
    if (k !== '') index.set(k, [...(index.get(k) ?? []), t.id])
  }
  const counts = { ready: 0, linked: 0, empty: 0, missing: 0, ambiguous: 0, several: 0, conflict: 0 }
  const updates = []
  const skipped = []
  for (const s of sources) {
    const keys = keysOf(s.values[from])
    if (keys.length === 0) { counts.empty++; continue }
    const skip = (why, about) => { counts[why]++; skipped.push({ id: s.id, why, keys: about.slice(0, 5) }) }
    if (!field.many && keys.length > 1) { skip('several', keys); continue }
    const missing = keys.filter((k) => !index.has(k))
    if (missing.length) { skip('missing', missing); continue }
    const shared = keys.filter((k) => index.get(k).length > 1)
    if (shared.length) { skip('ambiguous', shared); continue }
    const want = keys.map((k) => index.get(k)[0])
    const now = s.values[field.key]
    const has = Array.isArray(now) ? now : now === null || now === undefined || now === '' ? [] : [now]
    if (has.some((id) => !want.includes(id))) { skip('conflict', keys); continue }
    if (has.length === want.length) { counts.linked++; continue }
    counts.ready++
    updates.push({ id: s.id, values: { [field.key]: field.many ? want : want[0] } })
  }
  return { counts, updates, skipped }
}

/** `service` is agent/service.mjs, seen with the rights of whoever asks. */
export function importLinksTools (service) {
  return [{
    name: 'import_links_plan',
    description: 'After an import, finds which records of `object` can be linked to another table through the outside id both hold (a contact imported with its company id). It writes nothing. '
      + 'Only certain links are proposed; a missing, shared or conflicting id is left out, counted and shown. `updates` holds the next ' + BATCH_MAX + ' at most: once the person agreed, give them unchanged to records_update, '
      + 'then call this again for the next ones until `ready` is 0. If records_update refuses some, stop and say so.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        db: { type: 'string', description: 'The id of the database (see db_list). Leave it out when there is only one.' },
        object: { type: 'string', description: 'The key of the table whose records get the link, for example "contact".' },
        field: { type: 'string', description: 'The key of its relation field, for example "company".' },
        from: { type: 'string', description: 'The key of its field that holds the outside id of the other record, for example "company_ref".' },
        key: { type: 'string', description: 'The key of the field of the OTHER table that holds the same outside id, for example "hubspot_id".' },
      },
      required: ['object', 'field', 'from', 'key'],
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' }, counts: { type: 'object' }, updates: { type: 'array' }, skipped: { type: 'array' } }, required: ['ok'] },
      render: (args, value) => [{ type: 'text', text: value.ok !== true ? 'Links not planned: ' + String(value.error) + (value.detail === undefined ? '' : ' — ' + String(value.detail))
        : 'Links checked, nothing written: ' + Object.entries(value.counts).map(([k, n]) => n + ' ' + k).join(', ')
          + (value.updates.length ? '\nNext ' + value.updates.length + ' for records_update: ' + JSON.stringify(value.updates) : '')
          + (value.skipped.length ? '\nLeft out, for example: ' + JSON.stringify(value.skipped) : '') }],
    },
    async execute (args) {
      const a = plain(args) ? args : {}
      const r = service.resolve(a.db)
      if (!r.ok) return fail(r.code || 'failed', r.message)
      const obj = findObject(r.db.objects(), a.object)
      if (!obj) return fail('unknown_object', 'no object "' + String(a.object) + '" in this database: db_list shows the objects')
      const field = obj.fields.find((f) => f.key === a.field)
      if (!field || field.type !== 'relation') return fail('unknown_field', '`field` must be a relation field of ' + obj.key + ': relation_add creates one')
      const target = findObject(r.db.objects(), field.to)
      if (!target) return fail('unknown_object', 'the table "' + String(field.to) + '" this field points at cannot be read')
      const from = obj.fields.find((f) => f.key === a.from)
      const key = target.fields.find((f) => f.key === a.key)
      if (!from || !KEYS.includes(from.type)) return fail('invalid_key', '`from` must be a text or number field of ' + obj.key)
      if (!key || !KEYS.includes(key.type)) return fail('invalid_key', '`key` must be a text or number field of ' + target.key)
      if ([field, from, key].some((f) => f.protection !== 'normal')) return fail('protected', 'a protected field cannot be used to plan links')
      const plan = planLinks({ sources: r.db.list(obj.key), targets: r.db.list(target.key), field, from: from.key, key: key.key })
      return { ok: true, object: obj.key, to: target.key, counts: plan.counts, updates: plan.updates.slice(0, BATCH_MAX), skipped: plan.skipped.slice(0, SHOWN) }
    },
  }]
}
