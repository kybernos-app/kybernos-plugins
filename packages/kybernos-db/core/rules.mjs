// Record rules: what a table says or refuses when a record is opened, edited or saved, as data. Pure: no script, no storage, no clock, the same answer in a browser and on a server.
//
//   { id, object, event, when: { field, op, value }, action, message }
//     event    load | change (in the page)   beforeCreate | beforeUpdate (before the write)   afterCreate | afterUpdate (once written)
//     action   follows from the event: hint in the page, block before a write, audit after it
//     when     eq (a canonical, non-empty value) · gt | lt (a finite number, on a number) · changed (no `value`; change and updates only)
//     message  plain text, to be shown as text and never as markup
//
// A condition reads one field only: a normal scalar (not a total, link or person). The caller picks the list (the active rules, or the ones
// it simulates); nothing here knows whether a rule is switched on. An error is a bare code: it never says which rule, field or value was at fault.

import { normalizeValue } from './types.mjs'
import { isPlain } from './text.mjs'

const MAX_RULES = 32
const MAX_MESSAGE = 240
const RULE_ID = /^[a-z][a-z0-9_]{0,47}$/
const CONTROL = /\p{Cc}/u
const RULE_KEYS = ['id', 'object', 'event', 'when', 'action', 'message']
const EQ_TYPES = ['number', 'text', 'choice', 'checkbox', 'date']
const ACTION_OF = new Map([['load', 'hint'], ['change', 'hint'], ['beforeCreate', 'block'], ['beforeUpdate', 'block'], ['afterCreate', 'audit'], ['afterUpdate', 'audit']])
/** The events of the page, limited to what the person can read. */
const CLIENT = ['load', 'change']
/** The events that compare two states of the record; the others have no `before`. */
const COMPARES = ['change', 'beforeUpdate', 'afterUpdate']

const refuse = (error) => ({ ok: false, error })

/** An object as JSON gives it, from any realm: not a class instance, not one that inherits values. */
const isRecord = (v) => {
  if (!isPlain(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === null || Object.getPrototypeOf(proto) === null
}

/** A copy of an object that holds exactly these keys as plain data (no getter is ever run), else null. */
const exactly = (v, keys) => {
  if (!isRecord(v) || Reflect.ownKeys(v).length !== keys.length) return null
  const out = {}
  for (const key of keys) {
    const own = Object.getOwnPropertyDescriptor(v, key)
    if (!own || !own.enumerable || !('value' in own)) return null
    out[key] = own.value
  }
  return out
}

/** The fields of a table by key, or null when it is not a catalogue object. */
const fieldsOf = (object) => {
  if (!isPlain(object) || typeof object.key !== 'string' || object.key === '' || !Array.isArray(object.fields)) return null
  const fields = new Map()
  for (const f of object.fields) {
    if (!isPlain(f) || typeof f.key !== 'string' || fields.has(f.key)) return null
    if (f.options !== undefined && !(Array.isArray(f.options) && f.options.every(isPlain))) return null
    fields.set(f.key, f)
  }
  return fields
}

/** Whether a condition may read the field. An unknown protection level is refused, not taken for `normal`. */
const isUsable = (field) => field !== undefined &&
  (field.protection === undefined || field.protection === 'normal') &&
  (field.total === undefined || field.total === null) &&
  field.many !== true && EQ_TYPES.includes(field.type)

const checkWhen = (raw, event, fields) => {
  const when = exactly(raw, ['field', 'op', 'value']) || exactly(raw, ['field', 'op'])
  if (when === null) return null
  const field = fields.get(when.field)
  if (!isUsable(field)) return null
  const { op, value } = when
  const hasValue = 'value' in when
  if (op === 'changed') return !hasValue && COMPARES.includes(event) ? { field, op } : null
  if (!hasValue || value === null || !(op === 'eq' ? EQ_TYPES.includes(field.type) : (op === 'gt' || op === 'lt') && field.type === 'number')) return null
  const r = normalizeValue(field, value)
  return r.ok && r.value === value ? { field, op, value } : null
}

/** The rules, checked whole and copied, or null as soon as one is wrong, whatever its event. */
const checkRules = (rules, object, fields) => {
  if (!Array.isArray(rules) || rules.length > MAX_RULES) return null
  const seen = new Set()
  const out = []
  for (let i = 0; i < rules.length; i++) {
    const raw = Object.getOwnPropertyDescriptor(rules, i)?.value
    const rule = exactly(raw, RULE_KEYS)
    if (rule === null || typeof rule.id !== 'string' || !RULE_ID.test(rule.id) || seen.has(rule.id)) return null
    seen.add(rule.id)
    if (rule.object !== object.key || !ACTION_OF.has(rule.event) || rule.action !== ACTION_OF.get(rule.event)) return null
    if (typeof rule.message !== 'string' || rule.message.trim() === '' || rule.message.length > MAX_MESSAGE || CONTROL.test(rule.message)) return null
    const when = checkWhen(rule.when, rule.event, fields)
    if (when === null) return null
    out.push({ ...rule, when })
  }
  return out
}

/** The canonical value of a field, or undefined when it is absent or not in its canonical form. An empty value is `null`, never undefined. */
const readValue = (values, field) => {
  const own = Object.getOwnPropertyDescriptor(values, field.key)
  if (!own || own.value === undefined) return undefined
  const r = normalizeValue(field, own.value)
  return r.ok && r.value === own.value ? r.value : undefined
}

/** `null` is « empty », not zero: it is never greater or smaller than a number. */
const holds = ({ op, value }, now) => op === 'eq' ? now === value : now !== null && (op === 'gt' ? now > value : now < value)

/**
 * Runs the rules of one event of a table `{ key, fields }`: `{ ok: true, effects: [{ id, action, message }] }` in the order of the list, or `{ ok: false, error }` with
 * `invalid-rules` (one wrong rule refuses the whole list) or `invalid-input`. Nothing given is changed.
 *   before, after   the values of the record, canonical; `before` is null for load, beforeCreate and afterCreate
 *   readable        the keys the person can read, required for load and change: a rule on any other field is skipped before its value is looked at
 * On `change` a rule fires only when its own field changed.
 */
export function evaluateRules (input) {
  if (!isPlain(input)) return refuse('invalid-input')
  const { object, rules, event, before, after, readable } = input
  const fields = fieldsOf(object)
  if (fields === null) return refuse('invalid-input')
  const checked = checkRules(rules, object, fields)
  if (checked === null) return refuse('invalid-rules')

  const compares = COMPARES.includes(event)
  if (!ACTION_OF.has(event) || !isRecord(after) || !(compares ? isRecord(before) : before === null)) return refuse('invalid-input')
  const client = CLIENT.includes(event)
  if (client && !(Array.isArray(readable) && readable.every((k) => typeof k === 'string'))) return refuse('invalid-input')

  const effects = []
  for (const { id, event: on, when, action, message } of checked) {
    if (on !== event || (client && !readable.includes(when.field.key))) continue
    const now = readValue(after, when.field)
    if (now === undefined) return refuse('invalid-input')
    if (event === 'change' || when.op === 'changed') {
      const was = readValue(before, when.field)
      if (was === undefined) return refuse('invalid-input')
      if (was === now) continue
    }
    if (when.op === 'changed' || holds(when, now)) effects.push({ id, action, message })
  }
  return { ok: true, effects }
}
