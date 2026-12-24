import { evaluateRules } from '../core/rules.mjs'
import { defaultValue } from '../core/types.mjs'

// Form capabilities already exclude unofficial, unreadable and unwritable fields.
export function formHints ({ db, table, keys }) {
  const rules = db.recordRules(table.key).filter(r => ['load', 'change'].includes(r.event) && r.action === 'hint' && keys.includes(r.when.field))
  if (!rules.length) return null
  const fields = table.fields.filter(f => rules.some(r => r.when.field === f.key)).map(({ key, type, options }) =>
    type === 'choice' ? { key, type, options: options.map(o => ({ key: o.key })) } : { key, type })
  const object = { key: table.key, fields }
  return evaluateRules({ object, rules, event: 'load', before: null, after: {}, readable: [] }).ok ? { object, rules } : null
}

// Advisory check only: the store always checks the actual resulting record again.
export function permitsPreview (db, object, record, values, rules = db.recordRules(object.key)) {
  if (!rules.length) return true
  const before = record?.values ?? null
  const base = before ?? Object.fromEntries(object.fields.map(f => [f.key, defaultValue(f)]))
  const result = evaluateRules({ object, rules, event: record ? 'beforeUpdate' : 'beforeCreate', before, after: { ...base, ...values } })
  return result.ok && !result.effects.length
}
