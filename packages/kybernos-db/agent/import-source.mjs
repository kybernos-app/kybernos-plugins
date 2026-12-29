// kybernos-db — `import_source`: reads a whole list of a connected app (HubSpot contacts, companies, deals…), page after page, into a prepared file that `records_import` loads.
// It is the connected twin of the data-feed skill's `feed.mjs parse`: same folder, same format, and the rows never pass through the conversation.
//
// It only reads: the action must be one of SOURCES, with the arguments listed there, and nothing is ever sent back to the app.
// It fails closed: a page that errors, a cursor that comes back, a list that is not where it should be, a full last page that does not say it is the last, a record seen twice
// or a total that does not match leaves NO file, so half a source can never be imported by mistake.
// Its answer holds counts and column titles, never a value of a row.
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { at } from '../live/links-core.mjs'
import { IMPORT_KIND, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from './import.mjs'

export const SOURCE_NAMES = ['import_source']
export const MAX_PAGES = 1000
const HUBSPOT_PAGE = 100
const MAX_COLUMNS = 100
const LIST_ARGS = ['limit', 'properties', 'associations', 'archived']
/** The only actions that may run, each with the only arguments it may take. A name that sounds like a read is no permission: a new source is added here, by hand. */
export const SOURCES = Object.freeze({
  HUBSPOT_LIST_CONTACTS: LIST_ARGS,
  HUBSPOT_LIST_COMPANIES: LIST_ARGS,
  HUBSPOT_LIST_DEALS: LIST_ARGS,
  HUBSPOT_SEARCH_CRM_OBJECTS_BY_CRITERIA: ['objectType', 'limit', 'properties', 'query', 'filterGroups', 'sorts'],
})
const OBJECT_TYPES = ['contacts', 'companies', 'deals', 'tickets', 'products']
const CURSOR = Object.freeze({ arg: 'after', path: 'paging.next.after' })
const PATH = /^(?:[A-Za-z0-9_$-]+|\*)(?:\.(?:[A-Za-z0-9_$-]+|\*))*$/
const LISTS = ['results', 'response_data.results', 'data.results']
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const fail = (error, detail) => ({ ok: false, error, detail })
const scalar = (v) => v === null || v === undefined || ['string', 'number', 'boolean'].includes(typeof v)

/** Why this call may not run, or null when it is a known list read with known arguments. */
export function refusalOf (tool, args = {}) {
  if (typeof tool !== 'string' || !Object.hasOwn(SOURCES, tool)) return '`tool` must be one of ' + Object.keys(SOURCES).join(', ')
  if (!plain(args)) return '`args` is an object'
  if (Object.keys(args).some((k) => !SOURCES[tool].includes(k))) return '`args` of ' + tool + ' takes only ' + SOURCES[tool].join(', ')
  if (args.limit !== undefined && !(Number.isInteger(args.limit) && args.limit >= 1 && args.limit <= HUBSPOT_PAGE)) return '`args.limit` is a whole number from 1 to ' + HUBSPOT_PAGE
  if (SOURCES[tool].includes('objectType') && !OBJECT_TYPES.includes(args.objectType)) return '`args.objectType` must be one of ' + OBJECT_TYPES.join(', ')
  return null
}

/** One cell: a scalar at `path`; a `*` in the path takes every item of a list and joins the distinct values with `;`. */
export function cellAt (item, path) {
  const star = path.split('.').indexOf('*')
  if (star < 0) {
    const v = at(item, path)
    if (!scalar(v)) return fail('not_a_value', 'the path ' + path + ' holds a list or an object: point at a value inside it')
    return { ok: true, value: v === null || v === undefined ? '' : v }
  }
  const parts = path.split('.')
  const listPath = parts.slice(0, star).join('.')
  const rest = parts.slice(star + 1).join('.')
  const list = at(item, listPath)
  if (list === null || list === undefined) return { ok: true, value: '' }
  if (!Array.isArray(list)) return fail('not_a_value', 'there is no list at ' + listPath)
  // The links of one record can be paged too: the first page alone would lose some without a word.
  const holder = at(item, parts.slice(0, Math.max(0, star - 1)).join('.'))
  if (plain(holder) && plain(holder.paging) && holder.paging.next) return fail('incomplete', 'a record has more links at ' + listPath + ' than one answer gives')
  const out = new Set()
  for (const sub of list) {
    const v = rest === '' ? sub : at(sub, rest)
    if (!scalar(v)) return fail('not_a_value', 'the path ' + path + ' does not end on a value')
    if (v !== null && v !== undefined && String(v) !== '') out.add(String(v))
  }
  return { ok: true, value: [...out].join(';') }
}

/** The list of a page and the object that holds it (its cursor is a neighbour of the list), or null. */
function pageOf (data, listPath) {
  for (const path of listPath ? [listPath] : LISTS) {
    const rows = at(data, path)
    if (!Array.isArray(rows)) continue
    const parent = path.split('.').slice(0, -1).join('.')
    return { rows, holder: at(data, parent) }
  }
  return null
}

/** Reads every page. `{ ok: true, items, pages }`, or the reason nothing can be kept. */
export async function readAll (call, { tool, args, list, cursor, id }, signal) {
  const items = []
  const ids = new Set()
  const cursors = new Set()
  const hubspot = tool.startsWith('HUBSPOT_')
  const base = hubspot ? { limit: HUBSPOT_PAGE, ...args } : { ...args }
  let after = null
  let total
  for (let page = 1; page <= MAX_PAGES; page++) {
    if (signal && signal.aborted) return fail('stopped', 'stopped before the end of the list')
    let r
    try { r = await call(tool, after === null ? base : { ...base, [cursor.arg]: after }) } catch (e) { r = { ok: false, error: 'call failed' } }
    // What the app answered may hold anything (an address, a token): it is never repeated.
    if (!plain(r) || r.ok !== true) return fail('incomplete', 'page ' + page + ' could not be read: the connector refused or failed')
    const found = pageOf(r.data, list)
    if (found === null) return fail('no_list', 'page ' + page + ' holds no list' + (list ? ' at ' + list : ': give `list`'))
    for (const item of found.rows) {
      if (!plain(item)) return fail('no_list', 'page ' + page + ' holds something that is not a record')
      const key = at(item, id)
      if (!scalar(key) || key === null || key === undefined || key === '') return fail('no_id', 'a record of page ' + page + ' has no ' + id)
      if (ids.has(String(key))) return fail('incomplete', 'page ' + page + ' gives a record already read: the list moved or repeats, read it again')
      ids.add(String(key))
      items.push(item)
    }
    if (items.length > MAX_IMPORT_ROWS) return fail('too_many', 'the source holds more than ' + MAX_IMPORT_ROWS + ' records: narrow it with `args`')
    const next = at(found.holder, cursor.path)
    const announced = found.holder?.total
    if (announced !== undefined) {
      if (!Number.isSafeInteger(announced) || announced < 0 || (total !== undefined && total !== announced)) return fail('incomplete', 'the source gives an invalid or changing total')
      total = announced
    }
    if (total !== undefined && items.length > total) return fail('incomplete', 'the source gave more records than announced')
    if (signal?.aborted) return fail('stopped', 'stopped before the end of the list')
    const size = Number(base.limit)
    if (next === undefined || next === null || next === '') {
      // HubSpot leaves `paging` out of its last page. A cursor path that leads halfway is a cursor we failed to read, not the end.
      const first = at(found.holder, cursor.path.split('.').slice(0, -1).join('.'))
      if (cursor.path.includes('.') && plain(first) && Object.keys(first).length > 0) return fail('incomplete', 'page ' + page + ' announces a next page without its cursor')
      if (Number.isInteger(total) && total !== items.length) return fail('incomplete', 'the app announces ' + total + ' records and gave ' + items.length)
      // A full page with no next one and no total is either the end or a lost cursor: nobody can tell, so it is not the end.
      if (!Number.isInteger(total) && Number.isInteger(size) && found.rows.length >= size) return fail('incomplete', 'the last page is full and the app gives no total, so the end is not proven: read again with another `args.limit` (for example ' + (size > 1 ? size - 1 : 2) + ')')
      return { ok: true, items, pages: page }
    }
    if (typeof next !== 'string' && typeof next !== 'number') return fail('incomplete', 'the cursor of page ' + page + ' is not a value')
    if (found.rows.length === 0) return fail('incomplete', 'page ' + page + ' is empty but announces another one')
    if (hubspot && Number.isInteger(size) && found.rows.length < size) return fail('incomplete', 'page ' + page + ' was cut short: ' + found.rows.length + ' records instead of ' + size)
    if (cursors.has(String(next))) return fail('incomplete', 'the cursor of page ' + page + ' was already followed: the pages loop')
    cursors.add(String(next))
    after = String(next)
  }
  return fail('too_many', 'more than ' + MAX_PAGES + ' pages')
}

/** `call` returns the connector seam or null; `importsDir` the folder `records_import` reads. */
export function sourceTools ({ call, importsDir }) {
  const importSource = {
    name: 'import_source',
    description: 'Reads a WHOLE list of a connected app (HubSpot contacts, companies, deals...) page after page and prepares it for records_import, without the rows going through the conversation. It writes nothing in a table and nothing in the app. '
      + 'The answer gives an `import` id for records_import, the number of records and how many cells of each column are filled, never the values. It refuses, and prepares nothing, when the source could not be read to its end. '
      + '`tool` is a read action of the connector (find it and its arguments with the connector\'s own search), `args` its arguments (for HubSpot: `properties`, `associations`), `columns` maps a column title to the dot path of a value in a record, for example '
      + '{ "HubSpot ID": "id", "Email": "properties.email", "Company ID": "associations.companies.results.*.id" }; `*` takes every item of a list. Always map the id of the record: it is the key that makes the import repeatable.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        tool: { type: 'string', enum: Object.keys(SOURCES), description: 'The list to read.' },
        args: { type: 'object', description: 'Its arguments, without the cursor.' },
        columns: { type: 'object', description: 'Column title → dot path in a record.' },
      },
      required: ['tool', 'columns'],
    },
    execute: async (input, exec) => {
      const a = plain(input) ? input : {}
      if (Object.keys(a).some((k) => !['tool', 'args', 'columns'].includes(k))) return fail('invalid', 'only `tool`, `args` and `columns` are taken')
      const no = refusalOf(a.tool, a.args)
      if (no !== null) return fail('invalid', no)
      const columns = plain(a.columns) ? Object.entries(a.columns) : []
      if (!columns.some(([, path]) => path === 'id')) return fail('invalid', 'map the record id to a column for a repeatable import')
      if (columns.length === 0 || columns.length > MAX_COLUMNS || columns.some(([t, p]) => t.trim() === '' || typeof p !== 'string' || !PATH.test(p) || p.split('*').length > 2)) return fail('invalid', '`columns` maps 1 to ' + MAX_COLUMNS + ' titles to dot paths, with one `*` at most')
      const dir = importsDir()
      if (typeof dir !== 'string') return fail('unavailable', 'imports are not set up on this computer')
      const seam = call()
      if (typeof seam !== 'function') return fail('not_connected', 'no connector is available: the person connects the app first')

      const read = await readAll(seam, { tool: a.tool, args: a.args || {}, cursor: CURSOR, id: 'id' }, exec && exec.signal)
      if (!read.ok) return read
      if (read.items.length === 0) return fail('empty', 'the source holds no record')
      const filled = columns.map(() => 0)
      const rows = []
      for (const [n, item] of read.items.entries()) {
        const c = []
        for (const [i, [title, path]] of columns.entries()) {
          const cell = cellAt(item, path)
          if (!cell.ok) return fail(cell.error, 'column "' + title + '": ' + cell.detail)
          if (cell.value !== '') filled[i] += 1
          c.push(cell.value)
        }
        rows.push(JSON.stringify({ r: n + 1, c }))
      }
      const titles = columns.map(([t]) => t)
      const app = a.tool.split('_')[0].toLowerCase().slice(0, 20)
      const importId = app + '-' + randomBytes(8).toString('hex')
      const head = { kind: IMPORT_KIND, version: 1, id: importId, source: a.tool, columns: titles, rows: rows.length, created: new Date().toISOString() }
      const body = [JSON.stringify(head), ...rows].join('\n') + '\n'
      if (Buffer.byteLength(body) > MAX_IMPORT_BYTES) return fail('too_big', 'the prepared file would be over ' + Math.round(MAX_IMPORT_BYTES / 1048576) + ' MB: map fewer columns')
      const target = join(dir, importId + '.jsonl')
      try {
        mkdirSync(dir, { recursive: true, mode: 0o700 })
        writeFileSync(target + '.tmp', body, { mode: 0o600 })
        renameSync(target + '.tmp', target)
      } catch (e) {
        try { rmSync(target + '.tmp', { force: true }) } catch (e2) { /* nothing was left */ }
        return fail('unavailable', 'the prepared file could not be written')
      }
      const warnings = []
      for (const [i, t] of titles.entries()) if (filled[i] === 0) warnings.push('column "' + t + '" is empty everywhere: check its path')
      return {
        ok: true, import: importId, source: a.tool, records: rows.length, pages: read.pages, complete: true,
        columns: titles.map((title, i) => ({ title, filled: filled[i] })),
        fingerprint: createHash('sha256').update(JSON.stringify(titles) + '\n' + rows.join('\n')).digest('hex').slice(0, 16),
        warnings,
      }
    },
  }
  return [importSource]
}
