// One page of an App with its known keys only. Pure: the host checks what it keeps with it, and the web app of a team what it is sent.
import { LIMITS, validateView, words } from './view-check.mjs'
import { KINDS } from './src/app.js'
import { SIZES } from './src/trade.js'

/** The colours and the languages of a page for clients (the team space's lib/client-page.mjs draws it; a test holds the two lists together). */
export const COLORS = Object.freeze(['clay', 'forest', 'navy', 'plum'])
export const LANGS = Object.freeze(['fr', 'en'])

export const MAX_APPS = Object.freeze({ made: 12, drafts: 12, pages: 6, widgets: 6, fields: 8 })
const KEY = /^[a-z][a-z0-9_]{0,39}$/
const OPTION = /^[a-z0-9][a-z0-9_-]{0,39}$/
const PAGE = /^p[0-9a-f]{6}$/
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const arr = (v) => (Array.isArray(v) ? v : [])
const text = (v, max) => words(v, max).fr

const only = (v, must, may = []) => isObj(v) && must.every((k) => KEY.test(v[k])) && may.every((k) => v[k] === undefined || KEY.test(v[k]))
/** One stored page with its known keys only, or null. */
export function soundPage (p) {
  if (!isObj(p) || !PAGE.test(p.id) || !KINDS.includes(p.kind) || text(p.name, LIMITS.name) === '') return null
  const base = { id: p.id, kind: p.kind, name: text(p.name, LIMITS.name) }
  const pick = (v, keys) => Object.fromEntries(keys.filter((k) => v[k] !== undefined).map((k) => [k, v[k]]))
  if (p.kind === 'home') {
    const widgets = arr(p.widgets).slice(0, MAX_APPS.widgets).map((w) => { const v = validateView(w?.view, 'w00000000'); return v.ok && SIZES.includes(w.size) ? { size: w.size, view: v.value } : null })
    return widgets.length > 0 && widgets.every(Boolean) ? { ...base, widgets } : null
  }
  if (p.kind === 'form') {
    const set = Object.entries(isObj(p.set) ? p.set : {})
    if (!only(p, ['object'], ['title', 'into', 'total']) || p.fields?.length < 1 || arr(p.fields).length !== p.fields?.length || p.fields.length > MAX_APPS.fields || !p.fields.every((k) => KEY.test(k))) return null
    if (!set.every(([k, v]) => KEY.test(k) && (typeof v === 'boolean' || OPTION.test(v))) || (p.items !== undefined && !only(p.items, ['object', 'title'], ['amount', 'picture']))) return null
    return { ...base, ...pick(p, ['object', 'title', 'into', 'total', 'fields']), intro: text(p.intro, LIMITS.desc), shop: text(p.shop, LIMITS.name), lang: LANGS.includes(p.lang) ? p.lang : 'fr', color: COLORS.includes(p.color) ? p.color : COLORS[0], labels: Object.fromEntries(Object.entries(isObj(p.labels) ? p.labels : {}).map(([k, v]) => [k, text(v, LIMITS.desc)]).filter(([k, v]) => p.fields.includes(k) && v !== '')), set: Object.fromEntries(set), ...(p.items && { items: pick(p.items, ['object', 'title', 'amount', 'picture']) }) }
  }
  if (!only(p, ['object', 'title'], ['amount', 'picture', 'note'])) return null
  const shared = pick(p, ['object', 'title', 'amount', 'picture', 'note'])
  if (p.kind === 'gallery') return { ...base, ...shared }
  return KEY.test(p.by) && arr(p.steps).length >= 2 && p.steps.length <= 5 && p.steps.every((s) => OPTION.test(s)) ? { ...base, ...shared, by: p.by, steps: p.steps } : null
}
