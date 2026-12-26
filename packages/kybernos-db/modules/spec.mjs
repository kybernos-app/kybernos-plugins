// kybernos/db#module — what a module is, checked before anything is written. Pure: no disk, no clock.
//
// A module adds a trade to an app (the business base « Mon entreprise »): its own tables, fields on the tables other modules already put there, views and
// profiles. It is DATA ONLY, the same shape a template's `db/<id>.json` has (template.mjs), with every label a `{ en, fr? }` pair:
//
//   { "id": "interventions", "version": "1.0.0",
//     "name": { "en": "Repairs", "fr": "Interventions" }, "description": { "en": "…" },
//     "requires": ["core", "real-estate"],
//     "objects":  [{ "key": "interventions", "label": {…}, "title": "title", "fields": [{ "key": "property", "type": "relation", "to": "property", "label": {…} }] }],
//     "extends":  [{ "object": "contact", "fields": [{ "key": "budget", "type": "money", "label": {…} }],
//                    "options": { "type": [{ "key": "landlord", "label": {…}, "color": "purple" }] } }],
//     "views":    [{ "object": "interventions", "id": "interventions-1-board", "name": {…}, "kind": "board", "by": "status" }],
//     "profiles": [{ "id": "member", "label": {…}, "grants": [{ "object": "interventions", "do": ["read", "update"] }] }] }
//
// A module never removes anything: a field is added, an option is added, a table is added. That is what makes turning a module off (its tables archived) and back on
// safe, and what lets two modules share Contacts. A module made by Kaby (`custom: true`) also keeps to its own names: every table it adds is called by its id.
//
// `resolveModule` gives the module in one language with plain-string labels (what the store wants); `checkModule` checks a resolved module against the tables the
// app already has; `validateModule` does both on a raw manifest. `splitStructure` turns a whole app's structure (a template, or a live db) into a module over the core.

import { PROFILE_LIMITS, isPlain, normalizeField, normalizeProfiles, normalizeView } from '../core/index.mjs'
import { findObject, normalizeObject } from '../store/catalog.mjs'
import { checkPair, languagesOf, pick } from '../template.mjs'

export const MODULE_LIMITS = Object.freeze({ objects: 8, fields: 40, views: 24, extends: 8, requires: 8, options: 100 })
export const MODULE_ID = /^[a-z][a-z0-9-]{1,31}$/
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/
const FIELD_KEY = /^[a-z][a-z0-9_]{0,39}$/
const TOP = ['id', 'version', 'name', 'description', 'requires', 'objects', 'extends', 'views', 'profiles']

const onlyKeys = (v, allowed, where, errors) => { for (const k of Object.keys(v)) if (!allowed.includes(k)) errors.push(where + ': unknown key "' + String(k).slice(0, 40) + '"') }
const listOf = (v) => (Array.isArray(v) ? v : [])

/** The prefix every table of a custom module starts with: its id with `-` as `_`. */
export const tablePrefix = (id) => String(id).replace(/-/g, '_')
export const ownsKey = (id, key) => key === tablePrefix(id) || key.startsWith(tablePrefix(id) + '_')

/** Checks the shape and the pairs of a raw manifest (not yet the structure): a list of `'where: what'`. */
function shapeErrors (raw) {
  const errors = []
  if (!isPlain(raw)) return ['a module is a JSON object']
  onlyKeys(raw, TOP, 'module', errors)
  if (typeof raw.id !== 'string' || !MODULE_ID.test(raw.id)) errors.push('id: lower-case letters, digits and "-", 2 to 32, starting with a letter')
  if (typeof raw.version !== 'string' || !VERSION.test(raw.version)) errors.push('version: three numbers, like 1.0.0')
  checkPair(raw.name, 'name', 80, errors)
  if (raw.description !== undefined) checkPair(raw.description, 'description', 300, errors)
  if (raw.requires !== undefined && (!Array.isArray(raw.requires) || raw.requires.length > MODULE_LIMITS.requires || !raw.requires.every((x) => typeof x === 'string' && MODULE_ID.test(x)))) errors.push('requires: a list of module ids')
  const objects = raw.objects === undefined ? [] : raw.objects
  if (!Array.isArray(objects) || objects.length > MODULE_LIMITS.objects) errors.push('objects: a list of at most ' + MODULE_LIMITS.objects)
  else objects.forEach((o, i) => {
    const at = 'objects[' + i + ']'
    if (!isPlain(o)) { errors.push(at + ': an object'); return }
    onlyKeys(o, ['key', 'label', 'title', 'fields'], at, errors)
    checkPair(o.label, at + '.label', 80, errors)
    if (!Array.isArray(o.fields) || o.fields.length < 1 || o.fields.length > MODULE_LIMITS.fields) { errors.push(at + '.fields: a list of 1 to ' + MODULE_LIMITS.fields); return }
    o.fields.forEach((f, j) => fieldPairs(f, at + '.fields[' + j + ']', errors))
  })
  const ext = raw.extends === undefined ? [] : raw.extends
  if (!Array.isArray(ext) || ext.length > MODULE_LIMITS.extends) errors.push('extends: a list of at most ' + MODULE_LIMITS.extends)
  else ext.forEach((e, i) => {
    const at = 'extends[' + i + ']'
    if (!isPlain(e)) { errors.push(at + ': an object { object, fields?, options? }'); return }
    onlyKeys(e, ['object', 'fields', 'options'], at, errors)
    if (typeof e.object !== 'string') errors.push(at + '.object: the key of a table')
    if (e.fields !== undefined) {
      if (!Array.isArray(e.fields) || e.fields.length > MODULE_LIMITS.fields) errors.push(at + '.fields: a list of at most ' + MODULE_LIMITS.fields)
      else e.fields.forEach((f, j) => fieldPairs(f, at + '.fields[' + j + ']', errors))
    }
    if (e.options !== undefined) {
      if (!isPlain(e.options)) errors.push(at + '.options: { <field key>: [options] }')
      else for (const [k, list] of Object.entries(e.options)) {
        if (!Array.isArray(list) || list.length < 1 || list.length > MODULE_LIMITS.options) { errors.push(at + '.options.' + k + ': a list of 1 to ' + MODULE_LIMITS.options); continue }
        list.forEach((op, n) => { if (!isPlain(op)) errors.push(at + '.options.' + k + '[' + n + ']: an object'); else checkPair(op.label, at + '.options.' + k + '[' + n + '].label', 60, errors) })
      }
    }
  })
  if (raw.views !== undefined) {
    if (!Array.isArray(raw.views) || raw.views.length > MODULE_LIMITS.views) errors.push('views: a list of at most ' + MODULE_LIMITS.views)
    else raw.views.forEach((v, i) => { if (!isPlain(v)) errors.push('views[' + i + ']: an object'); else checkPair(v.name, 'views[' + i + '].name', 60, errors) })
  }
  if (raw.profiles !== undefined) {
    if (!Array.isArray(raw.profiles) || raw.profiles.length > PROFILE_LIMITS.profiles) errors.push('profiles: a list of at most ' + PROFILE_LIMITS.profiles)
    else raw.profiles.forEach((p, i) => { if (!isPlain(p)) errors.push('profiles[' + i + ']: an object'); else checkPair(p.label, 'profiles[' + i + '].label', 60, errors) })
  }
  return errors
}
function fieldPairs (f, at, errors) {
  if (!isPlain(f)) { errors.push(at + ': an object'); return }
  if (typeof f.key !== 'string' || !FIELD_KEY.test(f.key)) errors.push(at + '.key: lower-case letters, digits or "_", starting with a letter')
  checkPair(f.label, at + '.label', 80, errors)
  if (f.inverse !== undefined) checkPair(f.inverse, at + '.inverse', 80, errors)
  if (f.options !== undefined) {
    if (!Array.isArray(f.options) || f.options.length < 1 || f.options.length > MODULE_LIMITS.options) errors.push(at + '.options: a list of 1 to ' + MODULE_LIMITS.options)
    else f.options.forEach((op, k) => { if (!isPlain(op)) errors.push(at + '.options[' + k + ']: an object'); else checkPair(op.label, at + '.options[' + k + '].label', 60, errors) })
  }
}

const resolveField = (f, lang) => {
  const out = { ...f, label: pick(f.label, lang) }
  if (Array.isArray(f.options)) out.options = f.options.map((op) => ({ ...op, label: pick(op.label, lang) }))
  if (f.inverse !== undefined) out.inverse = pick(f.inverse, lang)
  return out
}

/** The module in one language: plain-string labels, everything else as given. Pure; assumes `shapeErrors` passed. */
export function resolveModule (raw, lang) {
  return {
    id: raw.id,
    version: raw.version,
    name: pick(raw.name, lang),
    description: raw.description === undefined ? '' : pick(raw.description, lang),
    requires: listOf(raw.requires).slice(),
    objects: listOf(raw.objects).map((o) => ({ key: o.key, label: pick(o.label, lang), ...(o.title !== undefined ? { title: o.title } : {}), fields: o.fields.map((f) => resolveField(f, lang)) })),
    extends: listOf(raw.extends).map((e) => ({
      object: e.object,
      fields: listOf(e.fields).map((f) => resolveField(f, lang)),
      options: Object.fromEntries(Object.entries(isPlain(e.options) ? e.options : {}).map(([k, list]) => [k, list.map((op) => ({ ...op, label: pick(op.label, lang) }))])),
    })),
    views: listOf(raw.views).map((v) => ({ ...v, name: pick(v.name, lang) })),
    profiles: listOf(raw.profiles).map((p) => ({ ...p, label: pick(p.label, lang) })),
  }
}

/** Two options lists merged: the existing ones first, in their order, then the new keys. */
export const mergeOptions = (have, add) => [...have, ...add.filter((op) => !have.some((h) => h.key === op.key))]

/**
 * Checks a resolved module against the tables the app has (`context`: normalized objects, archived ones included). Answers
 * `{ ok: true, plan }` — `plan` is what installing writes: `{ create: [object], deferred: [{ object, field }], fields: [{ object, field }], options: [{ object, field, options }], views, profiles }`
 * — or `{ ok: false, errors: [ 'where: what' ] }`. `opts.custom` (a module Kaby made) keeps every new table under the module's own name; `opts.reinstall` lets the
 * module's own tables already be there (a module turned back on).
 */
export function checkModule (mod, context, opts = {}) {
  const errors = []
  const ctx = listOf(context)
  const own = new Set(listOf(opts.reinstall))
  const created = []
  mod.objects.forEach((raw, i) => {
    const r = normalizeObject(raw)
    if (!r.ok) { for (const e of r.errors) errors.push('objects[' + i + ']' + (e.path ? '.' + e.path : '') + ': ' + e.message); return }
    if (created.some((x) => x.key === r.object.key)) { errors.push('objects[' + i + '].key: two tables share this key'); return }
    if (findObject(ctx, r.object.key) !== undefined && !own.has(r.object.key)) { errors.push('objects[' + i + '].key: the app already has a table "' + r.object.key + '"'); return }
    if (opts.custom === true && !ownsKey(mod.id, r.object.key)) { errors.push('objects[' + i + '].key: a table of this module is called "' + tablePrefix(mod.id) + '" or starts with "' + tablePrefix(mod.id) + '_"'); return }
    created.push(r.object)
  })
  // the tables as they will be once the module is in, to check links, views and profiles against
  const after = ctx.map((o) => structuredClone(o)).filter((o) => !created.some((c) => c.key === o.key))
  const fields = []
  const options = []
  mod.extends.forEach((e, i) => {
    const at = 'extends[' + i + ']'
    const target = findObject(after, e.object)
    if (target === undefined) { errors.push(at + '.object: the app has no table "' + String(e.object) + '" (a module it requires adds it)'); return }
    e.fields.forEach((rawField, j) => {
      const r = normalizeField(rawField)
      if (!r.ok) { for (const x of r.errors) errors.push(at + '.fields[' + j + ']' + (x.path ? '.' + x.path : '') + ': ' + x.message); return }
      const there = target.fields.find((f) => f.key === r.field.key)
      if (there !== undefined) {
        if (there.type !== r.field.type) errors.push(at + '.fields[' + j + ']: "' + target.key + '" already has a field "' + r.field.key + '" of another type (' + there.type + ')')
        else if (Array.isArray(r.field.options)) {
          const add = r.field.options.filter((op) => !there.options.some((h) => h.key === op.key))
          if (add.length > 0) { options.push({ object: target.key, field: there.key, options: mergeOptions(there.options, add) }); there.options = mergeOptions(there.options, add) }
        }
        return
      }
      if (r.field.required && r.field.type !== 'checkbox') { errors.push(at + '.fields[' + j + ']: a field a module adds to an existing table cannot be required'); return }
      target.fields.push(r.field)
      fields.push({ object: target.key, field: r.field })
    })
    for (const [key, list] of Object.entries(e.options)) {
      const f = target.fields.find((x) => x.key === key)
      if (f === undefined || (f.type !== 'choice' && f.type !== 'multichoice')) { errors.push(at + '.options.' + key + ': "' + target.key + '" has no choice field "' + key + '"'); continue }
      const merged = mergeOptions(f.options, list)
      const r = normalizeField({ ...f, options: merged })
      if (!r.ok) { for (const x of r.errors) errors.push(at + '.options.' + key + (x.path ? '.' + x.path : '') + ': ' + x.message); continue }
      if (merged.length === f.options.length) continue
      const prev = options.find((x) => x.object === target.key && x.field === key)
      if (prev) prev.options = r.field.options
      else options.push({ object: target.key, field: key, options: r.field.options })
      f.options = r.field.options
    }
  })
  after.push(...created)
  // links: each points at a table that is there once the module is in; a link to a table this module adds later is made in a second pass
  const deferred = []
  const create = []
  for (const obj of created) {
    const now = []
    for (const f of obj.fields) {
      if (f.type !== 'relation') continue
      if (findObject(after, f.to) === undefined) { errors.push('object "' + obj.key + '", field "' + f.key + '": links to "' + f.to + '", which the app will not have'); continue }
      const external = ctx.find((o) => o.key === f.to && !created.some((c) => c.key === o.key))
      // Only a new shipped table can require an already active parent. Never defer a required link or introduce a cycle.
      if (f.required && (opts.custom === true || !external || external.archived !== undefined)) { errors.push('object "' + obj.key + '", field "' + f.key + '": a required link needs an existing active target in a shipped module'); continue }
      const ready = external !== undefined || create.some((c) => c.key === f.to) || f.to === obj.key
      if (!ready) { deferred.push({ object: obj.key, field: f }); now.push(f.key) }
    }
    create.push({ ...obj, fields: obj.fields.filter((f) => !now.includes(f.key)) })
  }
  for (const { object, field } of fields) {
    if (field.type === 'relation' && findObject(after, field.to) === undefined) errors.push('extends "' + object + '", field "' + field.key + '": links to "' + field.to + '", which the app will not have')
  }
  const seen = new Set()
  const views = []
  mod.views.forEach((v, i) => {
    const at = 'views[' + i + ']'
    const { object: objectKey, ...view } = v
    const obj = findObject(after, objectKey)
    if (obj === undefined) { errors.push(at + '.object: no table "' + String(objectKey) + '"'); return }
    if (seen.has(view.id)) { errors.push(at + '.id: "' + view.id + '" appears twice'); return }
    seen.add(view.id)
    const n = normalizeView(view, obj)
    if (!n.ok) { for (const e of n.errors) errors.push(at + (e.path ? '.' + e.path : '') + ': ' + e.message); return }
    views.push({ object: obj.key, view })
  })
  let profiles = []
  if (mod.profiles.length > 0) {
    const p = normalizeProfiles(mod.profiles, after)
    if (p.ok) profiles = p.profiles
    else for (const e of p.errors) errors.push('profiles' + (e.path ? '.' + e.path : '') + ': ' + e.message)
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 20) }
  return { ok: true, plan: { create, deferred, fields, options, views, profiles } }
}

/** A raw manifest checked whole: `{ ok: true, value, resolved }` or `{ ok: false, errors }`. Never throws. `opts.lang` picks the labels the store will keep. */
export function validateModule (raw, context, opts = {}) {
  try {
    const shape = shapeErrors(raw)
    if (shape.length > 0) return { ok: false, errors: shape.slice(0, 20) }
    for (const lang of languagesOf(raw)) {
      const r = checkModule(resolveModule(raw, lang), context, opts)
      if (!r.ok) return { ok: false, errors: r.errors.map((e) => (lang === 'en' ? e : '[' + lang + '] ' + e)) }
    }
    const lang = typeof opts.lang === 'string' && languagesOf(raw).includes(opts.lang) ? opts.lang : 'en'
    return { ok: true, value: structuredClone(raw), resolved: resolveModule(raw, lang) }
  } catch (e) {
    return { ok: false, errors: ['the module could not be read: ' + String((e && e.message) || e).slice(0, 200)] }
  }
}

/**
 * A whole app's structure as a module over the core: `structure` is `{ objects, views, profiles }` with plain labels (a template resolved in a language, or a live db), `core` the
 * core's objects. The core's tables are not created again: what the app adds to them (fields, choices) becomes `extends`, and its views of them are left to the core.
 */
export function splitStructure (structure, core, meta) {
  const coreKeys = new Set(core.map((o) => o.key))
  const objects = structure.objects.filter((o) => !coreKeys.has(o.key)).map((o) => ({ key: o.key, label: o.label, title: o.title, fields: o.fields.map(stripField) }))
  const ext = []
  for (const c of core) {
    const mine = findObject(structure.objects, c.key)
    if (mine === undefined) continue
    const fields = mine.fields.filter((f) => !c.fields.some((x) => x.key === f.key)).map(stripField)
    const options = {}
    for (const f of mine.fields) {
      const base = c.fields.find((x) => x.key === f.key)
      if (base === undefined || !Array.isArray(f.options) || !Array.isArray(base.options) || base.type !== f.type) continue
      const add = f.options.filter((op) => !base.options.some((h) => h.key === op.key))
      if (add.length > 0) options[f.key] = add
    }
    if (fields.length > 0 || Object.keys(options).length > 0) ext.push({ object: c.key, fields, options })
  }
  const views = listOf(structure.views).filter((v) => !coreKeys.has(v.object))
  return { id: meta.id, version: meta.version || '1.0.0', name: meta.name, description: meta.description || '', requires: ['core'], objects, extends: ext, views, profiles: listOf(structure.profiles) }
}
// what a field of a live db carries that a definition does not
const stripField = (f) => { const { archived, ...rest } = f; return rest }

/** Profiles merged by id: the grants of the same table get the union of their verbs and of their field rights (the wider right wins). */
export function mergeProfiles (have, add) {
  const rank = { hidden: 0, read: 1, write: 2 }
  const out = listOf(have).map((p) => structuredClone(p))
  for (const p of listOf(add)) {
    const there = out.find((x) => x.id === p.id)
    if (there === undefined) { out.push(structuredClone(p)); continue }
    for (const g of p.grants) {
      const h = there.grants.find((x) => x.object === g.object)
      if (h === undefined) { there.grants.push(structuredClone(g)); continue }
      h.do = [...new Set([...h.do, ...g.do])]
      if (h.fields === undefined || g.fields === undefined) { if (h.fields !== undefined && g.fields === undefined) delete h.fields; continue }
      for (const [k, v] of Object.entries(g.fields)) if (h.fields[k] === undefined || rank[v] > rank[h.fields[k]]) h.fields[k] = v
    }
  }
  return out
}
