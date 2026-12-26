// The words of a table in the language of the person who reads it.
//
// A base keeps plain labels, in the language it was made in (template.mjs). A base made in English then showed « Title », « Stage », « New » in a French page. What Kybernos ships
// (modules/*.json, the databases of the themes) says every label in each language, so a label that is still the shipped one is given back in the language asked for.
// A label somebody changed or wrote is theirs: it matches no shipped word at its place and is left alone. Nothing is written to the base: this is for what a person reads.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isPlain } from '../core/index.mjs'
import { pick } from '../template.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
/** What the business base is called when it is made (engine.mjs). */
export const BUSINESS_NAMES = Object.freeze({ en: 'My business', fr: 'Mon entreprise', es: 'Mi empresa', ar: 'شركتي' })

/** Every shipped word by its place: `orders` a table, `orders.stage` a field, `orders.stage#new` a choice, `orders.contact<` a link seen from the other side, `orders/late` a view, `@sales` a module. */
function indexOf (manifests) {
  const at = new Map()
  const put = (place, pair) => { if (isPlain(pair) && typeof pair.en === 'string') at.set(place, [...(at.get(place) ?? []), pair]) }
  for (const m of manifests) {
    if (!isPlain(m)) continue
    put('@' + m.id, m.name)
    put('@' + m.id + '?', m.description)
    for (const o of [...(m.objects ?? []), ...(m.extends ?? [])]) {
      const key = o.key ?? o.object
      put(key, o.label)
      for (const f of o.fields ?? []) {
        const field = key + '.' + f.key
        put(field, f.label)
        put(field + '<', f.inverse)
        for (const c of f.options ?? []) put(field + '#' + c.key, c.label)
      }
      for (const [f, list] of Object.entries(o.options ?? {})) for (const c of list) put(key + '.' + f + '#' + c.key, c.label)
    }
    for (const v of m.views ?? []) put(v.object + '/' + v.id, v.name)
  }
  return at
}

let shipped = null
let seen = null
let index = null
/** The databases of the themes, told by the core (kybernos-plugin/index.js); none when it is not there. */
const themes = () => { try { const f = globalThis[Symbol.for('kybernos.dbTemplates')]; const l = typeof f === 'function' ? f() : null; return Array.isArray(l) ? l : null } catch (e) { return null } }
function words () {
  if (shipped === null) shipped = readdirSync(HERE).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(HERE + '/' + f, 'utf8')))
  const more = themes()
  if (index === null || more !== seen) { seen = more; index = indexOf([...shipped, ...(more ?? [])]) }
  return index
}

/** `text`, or the shipped word of this place in `lang` when `text` is that word in another language. */
export function word (place, text, lang) {
  if (typeof text !== 'string' || typeof lang !== 'string') return text
  const pair = (words().get(place) ?? []).find((p) => Object.values(p).some((x) => typeof x === 'string' && x.trim() === text))
  return pair === undefined || typeof pair[lang] !== 'string' ? text : pick(pair, lang)
}

/** A field of a table, with its label, its choices and the name of its link in `lang`. */
export function fieldIn (object, f, lang) {
  const at = object + '.' + f.key
  return {
    ...f,
    label: word(at, f.label, lang),
    ...(f.inverse === undefined ? {} : { inverse: word(at + '<', f.inverse, lang) }),
    ...(Array.isArray(f.options) ? { options: f.options.map((o) => ({ ...o, label: word(at + '#' + o.key, o.label, lang) })) } : {}),
  }
}

/** A table as `state()` gives it: its label, its fields and its views in `lang`. */
export const objectIn = (o, lang) => ({
  ...o,
  label: word(o.key, o.label, lang),
  ...(Array.isArray(o.fields) ? { fields: o.fields.map((f) => fieldIn(o.key, f, lang)) } : {}),
  ...(Array.isArray(o.views) ? { views: o.views.map((v) => ({ ...v, name: word(o.key + '/' + v.id, v.name, lang) })) } : {}),
})

export const moduleIn = (m, lang) => ({ ...m, name: word('@' + m.id, m.name, lang), description: word('@' + m.id + '?', m.description, lang) })

/** The name of an app: only the one Kybernos gave to the business base has several languages. */
export const appNameIn = (name, lang) => (Object.values(BUSINESS_NAMES).includes(name) && typeof BUSINESS_NAMES[lang] === 'string' ? BUSINESS_NAMES[lang] : name)

/** Whether the text a person typed or sent back names this place, whatever language their page showed it in. */
export const sameWord = (place, stored, typed) => typed === stored || (typeof typed === 'string' && Object.keys(BUSINESS_NAMES).some((l) => word(place, stored, l) === typed))
export const sameApp = (stored, typed) => typed === stored || Object.keys(BUSINESS_NAMES).some((l) => appNameIn(stored, l) === typed)

const LANGS = Object.keys(BUSINESS_NAMES)
/** What a page asks for: one of the languages Kybernos ships, else nothing, and the labels are the ones the base keeps. */
export const langOf = (v) => (LANGS.includes(v) ? v : undefined)
