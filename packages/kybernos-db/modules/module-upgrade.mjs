// A business base that has an older version of a shipped module gets the fields that came since, and nothing else.
//
// Only a module and a version named in `UPGRADES` are upgraded: any other one is refused and left as it is, since what its table holds is not known. A field the person (or another module) already
// made under one of the new keys is never taken over, whatever its type: the upgrade is refused and names it. Everything is checked before the copy of the base is made, then
// again inside the ONE transaction that writes, so two upgrades at once add the fields once, and a failure half way leaves the base as it was. No record, view, link or profile is written.

import { MAX_FIELDS, findObject } from '../store/catalog.mjs'
import { languageOfDb, snapshot } from './engine.mjs'
import { resolveModule } from './spec.mjs'

/** Per module: its table, and the fields each older version of it lacks. */
const TICKET_RULES = ['answer', 'answer_source', 'refund', 'angry', 'security'] // what the business rules of the HelpDesk look at
const UPGRADES = Object.freeze({
  alm: { table: 'test_run', added: { '1.0.0': ['agent', 'model', 'cost'] } },
  invoicing: { table: 'invoice', added: { '1.0.0': ['sales_order_id'] } },
  projects: { table: 'project', added: { '1.0.0': ['budget', 'currency', 'progress', 'health'] } },
  helpdesk: { table: 'support_ticket', added: { '1.0.0': ['chat_session', ...TICKET_RULES], '1.1.0': TICKET_RULES } },
})
const no = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) })
const troubles = (db) => db.verify().problems.map((p) => [p.code, p.object, p.record, p.field, p.view, p.op].join('/'))

/** What the upgrade would add, read only: `{ ok: true, entry, fields }` (no field when the module is up to date), or why it cannot be done. */
function planOf (db, manifest) {
  const entry = db.modules().find((m) => m.id === manifest.id)
  if (entry === undefined || entry.state !== 'active') return no('not_linked', 'the business base has no active module "' + manifest.id + '"')
  if (entry.version === manifest.version) return { ok: true, entry, fields: [] }
  const { table: key, added: known } = UPGRADES[manifest.id]
  if (typeof entry.version !== 'string' || !Object.hasOwn(known, entry.version)) return no('unknown_version', 'the module "' + manifest.id + '" of this base has a version this one cannot upgrade: nothing was changed')
  const added = known[entry.version]
  const table = findObject(db.objects({ all: true }), key)
  if (table === undefined || !(entry.objects || []).includes(key)) return no('unexpected_shape', 'the table "' + key + '" is not the one the module made: nothing was changed')
  if (table.archived !== undefined) return no('archived', 'the table "' + key + '" is archived: restore it first')
  const shipped = resolveModule(manifest, languageOfDb(db)).objects.find((o) => o.key === key).fields
  const changed = shipped.filter((f) => !added.includes(f.key)).filter((f) => !table.fields.some((x) => x.key === f.key && x.type === f.type && x.to === f.to)).map((f) => f.key)
  if (changed.length > 0) return no('unexpected_shape', 'the table "' + key + '" does not have the fields of its version (' + changed.join(', ') + '): nothing was changed', { fields: changed })
  const taken = added.filter((k) => table.fields.some((f) => f.key === k))
  if (taken.length > 0) return no('field_collision', 'the table "' + key + '" already has a field of its own named ' + taken.join(', ') + ': nothing was changed', { fields: taken })
  if (table.fields.length + added.length > MAX_FIELDS) return no('too_many_fields', 'the table "' + key + '" has no room for the new fields: nothing was changed')
  return { ok: true, entry, table: key, fields: shipped.filter((f) => added.includes(f.key)) }
}

/**
 * Brings an active module of an open, unpublished base to the version of `manifest` (raw). `snapshots` is the folder of the copy to go back to: without a copy nothing is written.
 * `{ ok: true, upgraded: { from, to }, snapshot }`, `{ ok: true, upgraded: null }` when there is nothing to do, or `{ ok: false, code, message, fields? }` with the base as it was.
 */
export function upgradeModule ({ db, manifest, snapshots, by = 'kybernos', now = Date.now() }) {
  const first = planOf(db, manifest)
  if (!first.ok) return first
  if (first.fields.length === 0) return { ok: true, upgraded: null }
  let copy = null
  try { copy = snapshot(db, snapshots, manifest.id + '-' + first.entry.version + '-to-' + manifest.version, now) } catch (e) { /* refused just below */ }
  if (copy === null) return no('snapshot', 'the copy of the base could not be made: nothing was changed')
  try {
    return db.together(() => {
      const plan = planOf(db, manifest)
      if (!plan.ok) return plan
      if (plan.fields.length === 0) return { ok: true, upgraded: null }
      const known = new Set(troubles(db))
      for (const field of plan.fields) {
        const r = db.addField(plan.table, field, by)
        if (!r.ok) return no('failed', field.key + ': ' + r.message)
      }
      const entry = { ...plan.entry, version: manifest.version, fields: [...(plan.entry.fields || []), ...plan.fields.map((f) => plan.table + '.' + f.key)] }
      const r = db.setModules(db.modules().map((m) => (m.id === manifest.id ? entry : m)), by)
      if (!r.ok) return no('failed', 'modules: ' + r.message)
      const added = troubles(db).filter((p) => !known.has(p))
      if (added.length > 0) return no('unsound', 'the base would not check: ' + added.slice(0, 3).join(', '))
      return { ok: true, upgraded: { from: plan.entry.version, to: manifest.version }, snapshot: copy }
    })
  } catch (e) { return no('failed', String((e && e.message) || e).slice(0, 300)) }
}
