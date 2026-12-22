// A field that is a total: a number nobody types, the sum of a number over the rows of another object that point at the record (a stock is the sum of its movements).
//
// It is worked out by SQL each time a record is read and is stored nowhere, so it cannot drift from the rows it adds up: there is no copy to keep in step. A total can add up another
// total (the stock of a product is the sum of the stocks of its variants). A record no row points at has no total (null), which is not the same as zero.
// The column of the field is left as it was: a number typed before the field became a total is still in the file, and shows again if the total is taken off.

import { findObject } from './catalog.mjs'
import { q, tableName } from './schema.mjs'

const DEPTH_MAX = 4
/** Sums of decimals drift in binary (0.1 + 0.2): a total keeps six places. */
const PLACES = 6

/** What is wrong with the total of `field` on the object `key`, or null. `objects` is the structure as it will be. */
export function brokenTotal (objects, key, field) {
  const seen = [key + '.' + field.key]
  for (let at = key, f = field; f.total !== undefined;) {
    const from = findObject(objects, f.total.of)
    if (from === undefined) return 'it adds up "' + f.total.of + '", which does not exist'
    const link = from.fields.find((x) => x.key === f.total.by)
    if (link === undefined || link.type !== 'relation' || link.many === true || link.to !== at) return '"' + from.key + '.' + f.total.by + '" is not a link to one ' + at
    const next = from.fields.find((x) => x.key === f.total.field)
    if (next === undefined || (next.type !== 'number' && next.type !== 'money')) return '"' + from.key + '.' + f.total.field + '" is not a number'
    if (seen.includes(from.key + '.' + next.key) || seen.length > DEPTH_MAX) return 'it goes round in circles'
    seen.push(from.key + '.' + next.key)
    at = from.key
    f = next
  }
  return null
}

/** `SELECT k (record id), v (its total)` for a field that is one, or null when what it adds up is gone. */
export function totalSql (objects, field, depth = 0) {
  const { of, field: key, by } = field.total
  const from = findObject(objects, of)
  const added = from === undefined ? undefined : from.fields.find((f) => f.key === key)
  if (added === undefined || depth > DEPTH_MAX || !from.fields.some((f) => f.key === by)) return null
  const live = `c.deleted_at IS NULL AND c.${q(by)} IS NOT NULL`
  if (added.total === undefined) return `SELECT c.${q(by)} AS k, round(sum(c.${q(key)}), ${PLACES}) AS v FROM ${q(tableName(of))} AS c WHERE ${live} AND c.${q(key)} IS NOT NULL GROUP BY 1`
  const inner = totalSql(objects, added, depth + 1)
  return inner === null ? null : `SELECT c.${q(by)} AS k, round(sum(t.v), ${PLACES}) AS v FROM ${q(tableName(of))} AS c JOIN (${inner}) AS t ON t.k = c.id WHERE ${live} GROUP BY 1`
}

/** The total of ONE record as an SQL expression, `ref` being its id: the same sum, reached through the index of the link instead of adding up everything. */
export function totalOf (objects, field, ref = '?', depth = 0) {
  const { of, field: key, by } = field.total
  const added = findObject(objects, of)?.fields.find((f) => f.key === key)
  const c = 'c' + depth
  const each = added?.total === undefined ? `${c}.${q(key)}` : totalOf(objects, added, c + '.id', depth + 1)
  return `(SELECT round(sum(${each}), ${PLACES}) FROM ${q(tableName(of))} AS ${c} WHERE ${c}.deleted_at IS NULL AND ${c}.${q(by)} = ${ref})`
}

const indexName = (obj, field) => q('kb_ix_' + obj + '_' + field)
export const dropIndexSql = (obj, field) => `DROP INDEX IF EXISTS ${indexName(obj, field)}`
/** What keeps both rules quick on a big table: the link a total follows, and the text that must be free, as it is compared (`UNIQUE_KEY`). */
export function indexesSql (key, field) {
  const index = (object, f, on) => `CREATE INDEX IF NOT EXISTS ${indexName(object, f)} ON ${q(tableName(object))} (${on})`
  const out = []
  if (field.total !== undefined) out.push(index(field.total.of, field.total.by, q(field.total.by)))
  if (field.unique !== undefined) out.push(index(key, field.key, UNIQUE_KEY(q(field.key))))
  return out
}
export const UNIQUE_KEY = (expr) => `lower(trim(${expr}))`

/** The links a line of `obj` must carry to count in a total: a movement of nothing would be lost. */
export const totalLinks = (objects, obj) => [...new Set(objects.flatMap((o) => o.fields).filter((f) => f.total !== undefined && f.total.of === obj.key).map((f) => f.total.by))]
