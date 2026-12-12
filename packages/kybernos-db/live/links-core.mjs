// kybernos-db — live links, the pure part: what a link is, how a row of another app becomes a row of a table, and how a change here becomes the arguments of a call there.
//
// A link is data Kaby writes once (the `live-link` skill) and the host runs with no model in the way:
//
//   { id, db, object, app, label,
//     read:  { tool, args, list },        a connector tool (a Composio slug) that lists the other app's rows; `list` is the path of the array in its answer
//     key:   { from, to },                the other app's id of a row (a path) and the field here that keeps it: a second read updates instead of duplicating
//     map:   { <field>: <path>, … },      each field here and where its value is in the other app's row
//     defaults: { <field>: <value> },     what a NEW row gets besides (a status « new »); a row already here keeps its own
//     every: 60,                          seconds between two reads (30 to 86 400)
//     back:  [{ field, to, tool, args }]  when a person or Kaby sets <field> to <to> here, call <tool> there; `{{field}}` in args is the record's value
//   }

export const LINK_ID = /^ln_[a-z0-9]{20}$/
export const TOOL_SLUG = /^[A-Z][A-Z0-9_]{2,119}$/
export const APP_SLUG = /^[a-z0-9][a-z0-9_-]{1,39}$/
export const EVERY_MIN = 30
export const EVERY_MAX = 86400
export const EVERY_DEFAULT = 60
export const ROWS_PER_READ = 250
export const BACK_MAX = 5
const ARGS_MAX = 8 * 1024
const PATH = /^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*$/
const TEXT_MAX = 4000
const MAPPABLE = new Set(['text', 'longtext', 'email', 'url', 'phone', 'number', 'money', 'percent', 'date', 'checkbox', 'choice'])
const KEY_TYPES = new Set(['text', 'number'])

const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The value at a dot path (`a.b.0.c`); the empty path is the value itself. */
export function at (value, path) {
  if (path === '' || path === undefined || path === null) return value
  let v = value
  for (const part of String(path).split('.')) {
    if (v === null || v === undefined) return undefined
    v = Array.isArray(v) && /^\d+$/.test(part) ? v[Number(part)] : (typeof v === 'object' ? v[part] : undefined)
  }
  return v
}

/** The array of rows in a tool's answer, or null. With no path, the answer itself, or its only array at the first two levels. */
export function listOf (answer, path) {
  if (path) { const v = at(answer, path); return Array.isArray(v) ? v : null }
  if (Array.isArray(answer)) return answer
  const found = []
  const look = (v, depth) => { if (!plain(v) || depth > 2) return; for (const k of Object.keys(v)) { if (Array.isArray(v[k])) found.push(v[k]); else look(v[k], depth + 1) } }
  look(answer, 0)
  return found.length === 1 ? found[0] : null
}

/** A JSON-sized copy, or null when it is not plain data or is too big. */
const plainData = (v) => { try { const s = JSON.stringify(v); return s !== undefined && s.length <= ARGS_MAX ? JSON.parse(s) : null } catch (e) { return null } }

/** Checks a link against the table it writes to. Answers `{ ok, link }` (cleaned) or `{ ok: false, error }`. */
export function checkLink (input, obj) {
  const bad = (error) => ({ ok: false, error })
  if (!plain(input)) return bad('a link is an object')
  if (!plain(obj) || !Array.isArray(obj.fields)) return bad('no such table')
  const fields = new Map(obj.fields.map((f) => [f.key, f]))
  const app = String(input.app || '').toLowerCase()
  if (!APP_SLUG.test(app)) return bad('app is the connector\'s name, such as shopify or hubspot')
  const read = plain(input.read) ? input.read : {}
  if (!TOOL_SLUG.test(String(read.tool || ''))) return bad('read.tool is the tool slug that lists rows, such as SHOPIFY_GET_ORDERS_WITH_FILTERS')
  const args = read.args === undefined ? {} : plainData(read.args)
  if (!plain(args)) return bad('read.args is an object of at most 8 KB')
  const list = read.list === undefined || read.list === '' ? '' : String(read.list)
  if (list !== '' && !PATH.test(list)) return bad('read.list is a dot path, such as data.orders')
  const key = plain(input.key) ? input.key : {}
  if (!PATH.test(String(key.from || ''))) return bad('key.from is the path of the other app\'s id in a row, such as id')
  const keyField = fields.get(String(key.to || ''))
  if (keyField === undefined || !KEY_TYPES.has(keyField.type)) return bad('key.to is a text or number field of the table that keeps the other app\'s id')
  if (keyField.protection && keyField.protection !== 'normal') return bad('key.to must not be a protected field')
  const map = {}
  for (const [to, from] of Object.entries(plain(input.map) ? input.map : {})) {
    const f = fields.get(to)
    if (f === undefined) return bad('map: ' + to + ' is not a field of the table')
    if (!MAPPABLE.has(f.type)) return bad('map: ' + to + ' is a ' + f.type + ' field, which a link does not fill')
    if (f.protection === 'secret') return bad('map: ' + to + ' is secret')
    if (!PATH.test(String(from || ''))) return bad('map: the path for ' + to + ' is a dot path')
    map[to] = String(from)
  }
  if (Object.keys(map).length === 0) return bad('map names at least one field')
  const defaults = {}
  for (const [to, v] of Object.entries(plain(input.defaults) ? input.defaults : {})) {
    const f = fields.get(to)
    if (f === undefined || !MAPPABLE.has(f.type)) return bad('defaults: ' + to + ' is not a field a link fills')
    const c = coerce(f, v)
    if (c === undefined) return bad('defaults: ' + JSON.stringify(v) + ' does not fit ' + to)
    defaults[to] = c
  }
  const every = input.every === undefined ? EVERY_DEFAULT : Math.round(Number(input.every))
  if (!Number.isFinite(every) || every < EVERY_MIN || every > EVERY_MAX) return bad('every is between ' + EVERY_MIN + ' and ' + EVERY_MAX + ' seconds')
  const back = []
  for (const b of Array.isArray(input.back) ? input.back : []) {
    if (!plain(b)) return bad('back: each rule is an object')
    const f = fields.get(String(b.field || ''))
    if (f === undefined || f.type !== 'choice') return bad('back: field is a choice field of the table')
    if (!(f.options || []).some((o) => o.key === b.to)) return bad('back: to is an option of ' + f.key)
    if (!TOOL_SLUG.test(String(b.tool || ''))) return bad('back: tool is a tool slug')
    const bargs = b.args === undefined ? {} : plainData(b.args)
    if (!plain(bargs)) return bad('back: args is an object of at most 8 KB')
    for (const name of placeholders(bargs)) if (!fields.has(name)) return bad('back: {{' + name + '}} is not a field of the table')
    back.push({ field: f.key, to: b.to, tool: b.tool, args: bargs })
  }
  if (back.length > BACK_MAX) return bad('back holds at most ' + BACK_MAX + ' rules')
  const label = String(input.label || app).slice(0, 60)
  return { ok: true, link: { app, label, read: { tool: read.tool, args, list }, key: { from: String(key.from), to: keyField.key }, map, defaults, every, back } }
}

/** The `{{name}}` placeholders of a value. */
export function placeholders (v, out = new Set()) {
  if (typeof v === 'string') for (const m of v.matchAll(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g)) out.add(m[1])
  else if (Array.isArray(v)) v.forEach((x) => placeholders(x, out))
  else if (plain(v)) Object.values(v).forEach((x) => placeholders(x, out))
  return out
}

/** The arguments of a call back: a string that is only `{{field}}` takes the value as it is (a number stays a number), elsewhere it is written into the text. */
export function fill (v, values) {
  if (typeof v === 'string') {
    const whole = /^\{\{\s*([a-z][a-z0-9_]*)\s*\}\}$/.exec(v)
    if (whole) return values[whole[1]] === undefined ? null : values[whole[1]]
    return v.replace(/\{\{\s*([a-z][a-z0-9_]*)\s*\}\}/g, (m, k) => (values[k] === undefined || values[k] === null ? '' : String(values[k])))
  }
  if (Array.isArray(v)) return v.map((x) => fill(x, values))
  if (plain(v)) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fill(x, values); return o }
  return v
}

/** Text from any value: line items read « 2 × Mug », other lists are joined, objects are their name or their JSON. */
function asText (v) {
  if (v === null || v === undefined) return undefined
  if (typeof v === 'string') return v.slice(0, TEXT_MAX)
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (Array.isArray(v)) {
    const parts = v.map((x) => {
      if (!plain(x)) return asText(x)
      const name = x.title || x.name || x.label || x.description
      const q = x.quantity !== undefined ? x.quantity : x.qty
      return name !== undefined ? (q !== undefined ? q + ' × ' + name : String(name)) : JSON.stringify(x)
    }).filter((x) => x !== undefined && x !== '')
    return parts.join(', ').slice(0, TEXT_MAX)
  }
  if (plain(v)) { const name = v.name || v.title || v.label || [v.first_name, v.last_name].filter(Boolean).join(' '); return (name ? String(name) : JSON.stringify(v)).slice(0, TEXT_MAX) }
  return undefined
}

/** One value for a field of the given type, or undefined when it does not fit (the field is then left as it is). */
export function coerce (field, v) {
  if (v === null || v === undefined || v === '') return undefined
  switch (field.type) {
    case 'number': case 'money': case 'percent': {
      const n = typeof v === 'number' ? v : Number(String(v).replace(/[\s ]/g, '').replace(/,(\d{1,2})$/, '.$1'))
      return Number.isFinite(n) ? n : undefined
    }
    case 'checkbox': return v === true || v === 1 || /^(true|yes|1|oui)$/i.test(String(v))
    case 'date': { const m = /^(\d{4}-\d{2}-\d{2})/.exec(typeof v === 'number' ? new Date(v > 1e12 ? v : v * 1000).toISOString() : String(v)); return m ? m[1] : undefined }
    case 'choice': {
      const s = String(v).trim().toLowerCase()
      const o = (field.options || []).find((x) => x.key.toLowerCase() === s || String(x.label && (x.label.en || x.label.fr || x.label) || '').toLowerCase() === s)
      return o ? o.key : undefined
    }
    default: return asText(v)
  }
}

/** The values of one row of the other app for the table, and its key; `{ key: null }` when the row has no id. */
export function rowOf (item, link, obj) {
  const fields = new Map(obj.fields.map((f) => [f.key, f]))
  const rawKey = at(item, link.key.from)
  const keyField = fields.get(link.key.to)
  const key = rawKey === undefined || rawKey === null || rawKey === '' ? null : coerce(keyField, rawKey)
  if (key === undefined || key === null) return { key: null, values: {} }
  const values = { [link.key.to]: key }
  for (const [to, from] of Object.entries(link.map)) {
    const f = fields.get(to)
    if (f === undefined || to === link.key.to) continue
    const v = coerce(f, at(item, from))
    if (v !== undefined) values[to] = v
  }
  return { key, values }
}

/** Only the values that differ from the record's. */
export function changed (values, current) {
  const out = {}
  for (const [k, v] of Object.entries(values)) if (JSON.stringify(current[k]) !== JSON.stringify(v)) out[k] = v
  return out
}
