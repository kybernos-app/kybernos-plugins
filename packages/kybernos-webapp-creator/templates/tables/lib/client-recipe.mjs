// client-recipe.mjs — what a page for clients is made of, and the two things the server must get right about it: it fits the table it fills, and what a visitor sends becomes one row
// and nothing else. Pure, no import but the words of the page: the team space runs it (lib/pages.mjs), and Kybernos runs the same `recipeOf` to tell whether the page online is the
// one on screen. A recipe holds keys and words, never a row.
import { COLORS, LANGS, MAX_QUANTITY, priced, wordsOf } from './client-page.mjs'

export const PAGE_ID = /^p[0-9a-f]{6}$/
const KEY = /^[a-z][a-z0-9_]{0,39}$/
const OPTION = /^[a-z0-9][a-z0-9_-]{0,39}$/
/** What a visitor can fill in, and the fields the page can read in the table they choose from. */
export const ASKED = Object.freeze(['text', 'longtext', 'email', 'phone', 'url', 'number', 'date', 'choice', 'checkbox'])
const READ = { title: ['text'], amount: ['money', 'number'], picture: ['attachment'] }
export const MAX_ITEMS = 60

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const arr = (v) => (Array.isArray(v) ? v : [])
const text = (v, max) => (typeof v === 'string' ? Array.from(v.replace(/\s+/g, ' ').trim()).slice(0, max).join('') : '')
const sorted = (o) => Object.entries(isObj(o) ? o : {}).sort(([a], [b]) => (a < b ? -1 : 1))

/** The recipe with its known keys only, always in the same order (so two are the same page when their JSON is the same), or null. */
export function recipeOf (p) {
  if (!isObj(p) || !PAGE_ID.test(p.id) || !KEY.test(p.object) || text(p.name, 80) === '' || text(p.shop, 80) === '') return null
  const fields = arr(p.fields)
  if (fields.length < 1 || fields.length > 8 || new Set(fields).size !== fields.length || !fields.every((k) => KEY.test(k))) return null
  const set = sorted(p.set)
  if (!set.every(([k, v]) => KEY.test(k) && !fields.includes(k) && (typeof v === 'boolean' || OPTION.test(v)))) return null
  if (![p.into, p.total].every((k) => k === undefined || (KEY.test(k) && !fields.includes(k) && !set.some(([s]) => s === k)))) return null
  const items = p.items
  if (items !== undefined && !(isObj(items) && KEY.test(items.object) && items.object !== p.object && KEY.test(items.title) && [items.amount, items.picture].every((k) => k === undefined || KEY.test(k)) && p.into !== undefined)) return null
  return {
    id: p.id, object: p.object, name: text(p.name, 80), shop: text(p.shop, 80), intro: text(p.intro, 240),
    lang: LANGS.includes(p.lang) ? p.lang : 'en', color: COLORS.includes(p.color) ? p.color : COLORS[0],
    fields: [...fields], labels: Object.fromEntries(sorted(p.labels).map(([k, v]) => [k, text(v, 240)]).filter(([k, v]) => fields.includes(k) && v !== '')), set: Object.fromEntries(set),
    ...(p.into !== undefined && { into: p.into }), ...(p.total !== undefined && { total: p.total }),
    ...(items !== undefined && { items: { object: items.object, title: items.title, ...(items.amount !== undefined && { amount: items.amount }), ...(items.picture !== undefined && { picture: items.picture }) } }),
  }
}

/** The fields a recipe means in the tables as they are: `{ object, asked, items }`, or null when one is gone, is of another kind, or holds what must not leave (a guarded field; in the table that is shown, a personal one too). */
export function fieldsOf (recipe, objects) {
  const table = (key) => objects.find((o) => o.key === key && o.archived === undefined)
  const field = (o, key, types, shown = false) => { const f = o.fields.find((x) => x.key === key); return f !== undefined && types.includes(f.type) && !(shown ? ['personal', 'sensitive', 'secret'] : ['sensitive', 'secret']).includes(f.protection) ? f : null }
  const object = table(recipe.object)
  if (object === undefined) return null
  const asked = recipe.fields.map((k) => field(object, k, ASKED))
  const fixed = Object.entries(recipe.set).map(([k, v]) => { const f = field(object, k, [typeof v === 'boolean' ? 'checkbox' : 'choice']); return f !== null && (f.type === 'checkbox' || arr(f.options).some((o) => o.key === v)) })
  const own = [[recipe.into, ['text', 'longtext']], [recipe.total, ['money', 'number']]].every(([k, types]) => k === undefined || field(object, k, types) !== null)
  if (asked.includes(null) || fixed.includes(false) || !own) return null
  if (recipe.items === undefined) return { object, asked, items: null }
  const from = table(recipe.items.object)
  if (from === undefined) return null
  const items = Object.fromEntries(Object.entries(READ).filter(([k]) => recipe.items[k] !== undefined).map(([k, types]) => [k, field(from, recipe.items[k], types, true)]))
  return Object.values(items).includes(null) ? null : { object, asked, items }
}

/** What lib/client-page.mjs draws. `rows`: the ones of the table the visitor chooses from; `picture(row)`: the address of its picture, or null. */
export const modelOf = (recipe, found, rows, picture) => ({
  name: recipe.shop, title: recipe.name, intro: recipe.intro, lang: recipe.lang, color: recipe.color, currency: found.items?.amount?.currency ?? '',
  fields: found.asked.map((f) => ({ key: f.key, type: f.type, label: recipe.labels[f.key] ?? f.label, required: f.required === true, options: arr(f.options).map((o) => ({ key: o.key, label: o.label })) })),
  items: found.items === null ? null : rows.filter((r) => typeof r.values[recipe.items.title] === 'string' && r.values[recipe.items.title] !== '').slice(0, MAX_ITEMS)
    .map((r) => { const v = r.values[recipe.items.amount]; return { id: r.id, title: r.values[recipe.items.title], amount: typeof v === 'number' ? v : null, picture: picture(r) } }),
})

/**
 * What a visitor sent, read against the page they were shown: `{ values, quantities }` to show it again, and `row` (what is written) or `error` (one sentence in the page's language).
 * The prices and the estimate are the ones of the table, never the ones of the request.
 */
export function requestOf (recipe, model, form) {
  const w = wordsOf(recipe.lang)
  const said = (k) => (typeof form[k] === 'string' ? form[k].slice(0, 2000).trim() : '')
  const values = {}
  const row = { ...recipe.set }
  let error
  for (const f of model.fields) {
    const v = said('f.' + f.key)
    values[f.key] = f.type === 'checkbox' ? v === 'on' : v
    if (f.type === 'checkbox') { row[f.key] = v === 'on'; continue }
    if (v === '') { if (f.required) error ??= w.missing(f.label); continue }
    const n = f.type === 'number' ? Number(v.replace(',', '.')) : 0
    if (!Number.isFinite(n) || (f.type === 'choice' && !f.options.some((o) => o.key === v))) { error ??= w.check(f.label); continue }
    row[f.key] = f.type === 'number' ? n : v
  }
  const quantities = {}
  const chosen = []
  for (const i of model.items ?? []) {
    const v = said('q.' + i.id)
    const q = v === '' ? 0 : Number(v)
    if (!Number.isInteger(q) || q < 0 || q > MAX_QUANTITY) { error ??= w.check(i.title); continue }
    if (q > 0) { quantities[i.id] = q; chosen.push([q, i]) }
  }
  if (model.items !== null) {
    if (chosen.length === 0) error ??= w.nothing
    row[recipe.into] = chosen.map(([q, i]) => q + ' × ' + i.title + (i.amount === null ? '' : ' (' + priced(i.amount, model.currency, recipe.lang) + ')')).join(', ')
    if (recipe.total !== undefined) row[recipe.total] = Math.round(chosen.reduce((n, [q, i]) => n + q * (i.amount ?? 0), 0) * 100) / 100
  }
  return { values, quantities, ...(error === undefined ? { row } : { error }) }
}
