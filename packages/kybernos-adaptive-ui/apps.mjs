// The Apps a person asks Kaby for: « I lose track of my quotes ». Kaby says which pages, over which tables (make_app); this file checks them against how the Tables are really
// made and keeps the recipe on this computer. An App exists, changes and opens to others only by a press of the person. A recipe never holds a row, and nothing here leaves.
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { door } from './door.mjs'
import { openJar } from './jar.mjs'
import { dshHome } from './session-guard.mjs'
import { LIMITS, validateView, viewsHandler } from './views.mjs'
import { BASE, keysOf, named, plain, recipeOf, shapeNow, words } from './widgets.mjs'
import { FIELD_TYPES, KINDS, appBlockOf, appId } from './src/app.js'
import { SIZES } from './src/trade.js'

/** The colours and the languages of a page for clients (the team space's lib/client-page.mjs draws it; a test holds the two lists together). */
export const COLORS = Object.freeze(['clay', 'forest', 'navy', 'plum'])
export const LANGS = Object.freeze(['fr', 'en'])

export const MAKE_APP = 'make_app'
export const APPS_ROUTE = '/kybernos-adaptive-ui/apps'
export const MAX_APPS = Object.freeze({ made: 12, drafts: 12, pages: 6, widgets: 6, fields: 8 })
const KEY = /^[a-z][a-z0-9_]{0,39}$/
const OPTION = /^[a-z0-9][a-z0-9_-]{0,39}$/
const PAGE = /^p[0-9a-f]{6}$/
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const arr = (v) => (Array.isArray(v) ? v : [])
const text = (v, max) => words(v, max).fr

// ── what is kept on this computer ────────────────────────────────────────────────────────────────────────────
const only = (v, must, may = []) => isObj(v) && must.every((k) => KEY.test(v[k])) && may.every((k) => v[k] === undefined || KEY.test(v[k]))
/** One stored page with its known keys only, or null. */
function soundPage (p) {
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
const soundPages = (pages) => { const out = arr(pages).slice(0, MAX_APPS.pages).map(soundPage); return out.length > 0 && out.every(Boolean) && new Set(out.map((p) => p.id)).size === out.length ? out : null }
function sound (a) {
  if (!isObj(a) || !appId.test(a.id) || !BASE.test(a.base) || !Number.isSafeInteger(a.at) || text(a.name, LIMITS.name) === '') return null
  const pages = soundPages(a.pages)
  if (pages === null) return null
  const next = a.made === true && a.next !== undefined ? soundPages(a.next) : null
  return { id: a.id, base: a.base, name: text(a.name, LIMITS.name), at: a.at, made: a.made === true, pages, ...(next && { next }) }
}

export function openApps ({ file = () => join(dshHome(), 'kybernos', 'adaptive-ui', 'apps.json'), now = Date.now } = {}) {
  const jar = openJar({ file, name: 'apps', sound, now })
  const write = (apps) => {
    const drafts = apps.filter((a) => !a.made).sort((a, b) => b.at - a.at).slice(0, MAX_APPS.drafts)
    jar.write(apps.filter((a) => a.made || drafts.includes(a)))
  }
  return {
    list () { try { return jar.read() } catch (e) { return [] } },
    /** A proposal, or a change of an App: of one that exists it is only tried (`next`), until the person keeps it. */
    save ({ id, base, name, pages }) {
      const all = jar.read()
      const before = all.find((a) => a.id === id)
      const app = before === undefined ? { id: 'app:a' + randomBytes(4).toString('hex'), base, name, pages, at: now(), made: false }
        : before.made ? { ...before, next: pages } : { ...before, name, pages, at: now() }
      const next = sound(app)
      if (next === null) throw new Error('not an app')
      write([...all.filter((a) => a !== before), next])
      return next
    },
    /** A press of the person: null when done, else why not. */
    act ({ op, id, pages }) {
      const all = jar.read()
      const app = all.find((a) => a.id === id)
      if (app === undefined) return 'unknown_app'
      const at = all.indexOf(app)
      if (op === 'create' && !app.made) {
        if (all.filter((a) => a.made).length >= MAX_APPS.made) return 'full'
        app.pages = app.pages.filter((p) => arr(pages).includes(p.id))
        if (app.pages.length === 0) return 'bad_request'
        app.made = true
      } else if (op === 'keep' && app.next) { app.pages = app.next; delete app.next } else if (op === 'undo' && app.next) delete app.next
      else if (op === 'remove') all.splice(at, 1)
      else return 'bad_request'
      write(all.map((a) => (a === app ? sound(a) : a)))
      return null
    }
  }
}

// ── from what Kaby says to pages ─────────────────────────────────────────────────────────────────────────────
/** `{ ok: true, base, pages }`, or `{ ok: false, errors }` in words Kaby can act on. `before`: the pages of the App being changed, on its own database. Pure but for the new ids. */
export function pagesFrom (args, shape, { base, before = [], newId = () => 'p' + randomBytes(3).toString('hex') } = {}) {
  const asked = arr(args?.pages).filter(isObj)
  const drop = arr(args?.remove).map(String)
  if (asked.length === 0 && drop.length === 0) return { ok: false, errors: ['pages: give at least one page'] }
  const tables = asked.flatMap((p) => (p.kind === 'home' ? arr(p.widgets).filter(isObj).flatMap((w) => [...arr(w.numbers), w.chart, w.list]) : [p, p.items])).filter(isObj).map((p) => p.table)
  const bases = base !== undefined ? shape.filter((d) => d.id === base) : args.db === undefined || args.db === '' || shape.length === 1 ? shape : shape.filter((d) => d.id === args.db || plain(d.name) === plain(args.db))
  const db = bases.find((d) => tables.every((t) => named(d.objects, t))) ?? (bases.length === 1 ? bases[0] : undefined)
  if (db === undefined) return { ok: false, errors: ['no database holds all these tables. An App reads one database: ' + shape.map((d) => d.id + ' (' + keysOf(d.objects) + ')').join('; ').slice(0, 1200)] }
  const errors = []
  const one = (p, i) => {
    const at = 'pages[' + i + ']'
    const no = (where, why) => { errors.push(at + '.' + where + ': ' + why); return undefined }
    const old = p.page === undefined || p.page === '' ? undefined : before.find((b) => b.id === p.page)
    if (before.length > 0 && p.page !== undefined && p.page !== '' && old === undefined) no('page', 'no such page. Pages: ' + before.map((b) => b.id + ' ' + b.name).join(', '))
    if (!KINDS.includes(p.kind)) return no('kind', 'one of ' + KINDS.join(', '))
    const name = text(p.name ?? old?.name, LIMITS.name)
    if (name === '') no('name', 'a short name, in the language of the person')
    const page = { id: old?.id ?? newId(), kind: p.kind, name }
    if (p.kind === 'home') {
      const widgets = arr(p.widgets).filter(isObj)
      if (widgets.length < 1 || widgets.length > MAX_APPS.widgets) return no('widgets', '1 to ' + MAX_APPS.widgets + ' widgets, each with what make_widget takes: title, numbers, chart, list, style')
      page.widgets = widgets.map((w, j) => {
        // The buttons of an App are on its board pages, where the whole table is in view.
        const made = recipeOf({ ...w, ...(isObj(w.list) && { list: { ...w.list, buttons: undefined } }) }, [db])
        if (!made.ok) { for (const e of made.errors) no('widgets[' + j + ']', e); return undefined }
        return { size: SIZES.includes(w.size) ? w.size : made.view.list ? 'large' : made.view.chart ? 'medium' : 'small', view: made.view }
      })
      return page
    }
    const table = (q, where) => named(db.objects, q.table) ?? no(where + 'table', 'no table "' + String(q.table).slice(0, 40) + '". Tables: ' + keysOf(db.objects))
    const object = table(p, '')
    const items = p.items === undefined ? undefined : isObj(p.items) ? table(p.items, 'items.') : no('items', 'an object')
    if (object === undefined || (p.items !== undefined && items === undefined)) return undefined
    const field = (o, v, where, types, must) => {
      if (v === undefined || v === '') return must ? no(where, 'missing. Fields of ' + o.key + ' that fit: ' + keysOf(o.fields.filter((f) => types.includes(f.type) && !['sensitive', 'secret'].includes(f.protection)))) : undefined
      const f = named(o.fields, v)
      if (f === undefined) return no(where, 'no field "' + String(v).slice(0, 40) + '". Fields of ' + o.key + ': ' + keysOf(o.fields))
      if (['sensitive', 'secret'].includes(f.protection)) return no(where, f.key + ' is protected: an App cannot show it or ask for it')
      if (where.startsWith('items.') && f.protection === 'personal') return no(where, f.key + ' is personal: a page for clients cannot show it')
      return types.includes(f.type) ? f : no(where, f.key + ' is of type ' + f.type + ', it takes ' + types.join(' or '))
    }
    const key = (o, v, where, types, must) => field(o, v, where, types, must)?.key
    const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))
    page.object = object.key
    const words1 = ['text', 'longtext', 'email', 'url', 'phone']
    if (p.kind !== 'form') {
      Object.assign(page, some({ title: key(object, p.title, 'title', words1, true), amount: key(object, p.amount, 'amount', ['money', 'number']), picture: key(object, p.picture, 'picture', ['attachment']), note: key(object, p.note, 'note', [...words1, 'number', 'money', 'date', 'choice', 'multichoice', 'checkbox']) }))
      if (p.kind === 'gallery') return page
      const by = field(object, p.by, 'by', ['choice'], true)
      page.by = by?.key
      const steps = arr(p.steps).length > 0 ? p.steps.slice(0, 5).map((v) => named(arr(by?.options), v)?.key ?? no('steps', 'no option "' + String(v).slice(0, 40) + '". Options of ' + by?.key + ': ' + keysOf(arr(by?.options)))) : keysList(by)
      if (new Set(steps).size !== steps.length || steps.length < 2) no('steps', '2 to 5 distinct option keys, in the order a row goes through them')
      page.steps = steps
      return page
    }
    const fields = [...new Set(arr(p.fields).slice(0, MAX_APPS.fields).map((v) => key(object, v, 'fields', FIELD_TYPES)))]
    if (fields.length === 0) no('fields', 'what the visitor fills in, 1 to ' + MAX_APPS.fields + ' fields of ' + object.key)
    const set = {}
    for (const [k, v] of Object.entries(isObj(p.set) ? p.set : {})) {
      const f = field(object, k, 'set', ['choice', 'checkbox'])
      if (f?.type === 'checkbox') set[f.key] = v === true
      else if (f) set[f.key] = named(arr(f.options), v)?.key ?? no('set.' + f.key, 'no option "' + String(v).slice(0, 40) + '". Options: ' + keysOf(arr(f.options)))
    }
    const into = key(object, p.into, 'into', ['text', 'longtext'], items !== undefined)
    const total = key(object, p.total, 'total', ['money', 'number'])
    Object.assign(page, some({ title: key(object, p.title, 'title', words1), into, total }), { fields, set, labels: Object.fromEntries(Object.entries(isObj(p.labels) ? p.labels : {}).map(([k, v]) => [named(object.fields, k)?.key, v])), intro: text(p.intro, LIMITS.desc), shop: p.shop, lang: p.lang, color: p.color })
    if (items !== undefined) page.items = some({ object: items.key, title: key(items, p.items.title, 'items.title', ['text'], true), amount: key(items, p.items.amount, 'items.amount', ['money', 'number']), picture: key(items, p.items.picture, 'items.picture', ['attachment']) })
    if (items !== undefined && items.key === object.key) no('items.table', 'another table than the one that receives the request')
    for (const k of [into, total]) if (k !== undefined && (fields.includes(k) || k in set)) no('fields', k + ' is filled by the page itself, leave it out')
    for (const f of object.fields) if (f.required && ![...fields, ...Object.keys(set), into, total].includes(f.key)) no('fields', f.key + ' is required in ' + object.key + ': put it in fields or in set')
    return page
  }
  const made = asked.map(one)
  const pages = [...before.filter((b) => !drop.includes(b.id)).map((b) => made.find((m) => m?.id === b.id) ?? b), ...made.filter((m) => m && !before.some((b) => b.id === m.id))]
  if (pages.length < 1 || pages.length > MAX_APPS.pages) errors.push('pages: an App has 1 to ' + MAX_APPS.pages + ' pages')
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 8) }
  const checked = soundPages(pages)
  return checked ? { ok: true, base: db.id, pages: checked } : { ok: false, errors: ['the pages could not be checked'] }
}
const keysList = (f) => arr(f?.options).slice(0, 5).map((o) => o.key)

// ── what Kaby is given ───────────────────────────────────────────────────────────────────────────────────────
const CANNOT = 'An App shows widgets, boards and galleries of the person\'s own Tables, moves a row to its next step, and can have one page where a visitor leaves a request. It sends no message, takes no payment, deletes nothing, runs no schedule: do not offer these.'
/** Nothing at all while the person has no table. */
export function appsGuide (shape, apps = []) {
  if (shape.length === 0) return ''
  const made = apps.filter((a) => a.made)
  return `Apps. An App is a full tool of several pages over the person's own Tables. When they describe work they want to follow from end to end (« I lose track of my quotes »), or ask for an app or a tool, call ${MAKE_APP}: without asking questions first. Called with no pages, it answers the tables and their fields: do that rather than search files or databases. Then propose a small first version, 2 to 4 pages, in their words. It is the first choice for anything that works on their Tables, a page where their clients leave a request included; the skill webapp-brief is only for a website or an app that has nothing to do with these Tables. For one figure or one list, make a widget instead. If the tables it needs do not exist yet, create them first, with their yes. Then answer with one or two short sentences and the \`\`\`kaby-ui block it returns, copied exactly. The person chooses the pages and presses « Create app »; they also keep or undo each change, and publish, by presses of their own: never claim any of it is done. ${CANNOT} To change an App, call ${MAKE_APP} with its id and only the pages that change.${made.length === 0 ? '' : '\nTheir Apps (with the id alone, the tool shows one again):\n' + made.map((a) => '- ' + a.id + ' ' + a.name + ': ' + a.pages.map((p) => p.id + ' ' + p.name + ' (' + p.kind + (p.kind === 'home' ? '' : ' of ' + p.object) + ')').join(', ')).join('\n')}`
}

/** What the tables hold, in one line each: keys, types, options. No row, and no field a page could not show. */
export const tablesOf = (shape) => shape.flatMap((db) => db.objects.map((o) => (shape.length > 1 ? db.id + ' ' : '') + o.key + ' « ' + o.label + ' »: ' + o.fields
  .filter((f) => !['sensitive', 'secret'].includes(f.protection) && f.type !== 'relation')
  .map((f) => f.key + ' ' + f.type + (f.options?.length > 0 ? ' (' + keysOf(f.options) + ')' : '')).join(', '))).slice(0, 40)

const KEYED = (description) => ({ type: 'string', description })
export function makeAppTool ({ apps, shape = shapeNow }) {
  return {
    name: MAKE_APP,
    description: 'Proposes an App over the person\'s own Tables, or a change of one of their Apps: several pages, always up to date, no code to write. It reads no row. Called with no pages, it lists the tables, fields and option keys to use. The person sees nothing until your answer contains the ```kaby-ui block it returns, copied exactly.',
    parameters: {
      title: { type: 'string', description: 'The name of the App, short, in the language of the person.' },
      id: { type: 'string', description: 'The id of an existing App (app:…): alone, it is shown again; with pages or remove, a change is proposed.' },
      db: { type: 'string', description: 'The database id, when there are several.' },
      pages: { type: 'array', description: 'The pages, 6 at most, in order. Left out, the tables are listed. To change an App: only the pages that change or are new.', items: { type: 'object', additionalProperties: false, properties: {
        page: KEYED('The id of the page to replace, when changing an App.'),
        kind: { type: 'string', enum: [...KINDS], description: 'home: widgets side by side. board: the rows of a table by step, each with a button to the next one. gallery: the rows with a picture and a price. form: a page for clients, who leave a request; it only adds a row.' },
        name: KEYED('The name of the page.'),
        widgets: { type: 'array', description: 'home: 1 to 6 objects, each with what make_widget takes: title, numbers, chart, list, style, size.', items: { type: 'json' } },
        table: KEYED('board, gallery, form: the key of the table. For form, the one that receives the request.'),
        title: KEYED('The field that names a row.'),
        amount: KEYED('board, gallery: the number field to show, a price or a total.'),
        picture: KEYED('board, gallery: the file field that holds a picture.'),
        note: KEYED('board, gallery: one more field.'),
        by: KEYED('board: the choice field that holds the step.'),
        steps: { type: 'array', items: { type: 'string' }, description: 'board: 2 to 5 option keys, in order.' },
        shop: KEYED('form: the name of the shop or person the visitor writes to.'),
        intro: KEYED('form: one sentence that invites the visitor.'),
        lang: { type: 'string', enum: [...LANGS], description: 'form: the language of the visitors.' },
        color: { type: 'string', enum: [...COLORS], description: 'form: the colour that suits the shop.' },
        fields: { type: 'array', items: { type: 'string' }, description: 'form: the fields the visitor fills in, 8 at most.' },
        labels: { type: 'json', description: 'form: the words the visitor reads for a field, when its name does not suit them, for example { "title": "Your company" }.' },
        set: { type: 'json', description: 'form: the choice or checkbox fields of a new request, for example { "stage": "new" }. Never shown to the visitor.' },
        items: { type: 'object', additionalProperties: false, description: 'form: a table the visitor picks from, with quantities. Use it whenever clients order or ask for a quote and a table holds what is sold. Its names, prices and pictures become visible to whoever opens the page.', properties: { table: { type: 'string' }, title: { type: 'string' }, amount: { type: 'string' }, picture: { type: 'string' } } },
        into: KEYED('form with items: the text field that receives what was picked.'),
        total: KEYED('form with items: the number field that receives the estimate.')
      } } },
      remove: { type: 'array', items: { type: 'string' }, description: 'The ids of the pages to take away, when changing an App.' }
    },
    execute: async (args) => {
      const ready = (app, message) => ({ ok: true, status: 'ready', id: app.id, pages: app.pages.map((p) => p.id + ' ' + p.name), message: message + ' Call no other tool. Answer now with one or two short sentences, then the block below, exactly as it is, with its ``` lines. State no figure. ' + CANNOT, block: appBlockOf(app) })
      const before = args?.id ? apps.list().find((a) => a.id === args.id) : undefined
      if (args?.id && before === undefined) return { ok: false, status: 'unknown_app', message: 'No App has this id. Leave id out to propose a new one.' }
      if (before !== undefined && arr(args.pages).length === 0 && arr(args.remove).length === 0) return ready(before, 'Here it is.')
      if (before === undefined && arr(args?.pages).length === 0) return { ok: false, status: 'choose', tables: tablesOf(shape()), message: 'Nothing is made yet. Call the tool again with the pages, using these keys only.' }
      const name = text(args?.title ?? before?.name, LIMITS.name)
      const made = pagesFrom(args, shape(), before === undefined ? {} : { base: before.base, before: before.next ?? before.pages })
      const errors = [...(name === '' ? ['title: a short name for the App'] : []), ...(made.ok ? [] : made.errors)]
      if (errors.length > 0) return { ok: false, status: 'to_fix', errors, message: 'Nothing was made. Fix these points and call the tool again; if the Tables do not hold what the person asks, say so.' }
      try {
        const app = apps.save({ ...made, id: before?.id, name })
        return ready(app, before?.made ? 'The change is being tried in the App: the person keeps it with « Keep » or takes it back with « Undo ».' : 'The App is proposed: the person chooses its pages and presses « Create app ».')
      } catch (e) { return { ok: false, status: 'not_saved', message: 'The App could not be written on this computer. Say so. Do not retry.' } }
    }
  }
}

/** GET: the Apps. POST { op: create | keep | undo | remove, id, … }: what the person presses. Both answer every App as it is now. */
export const appsHandler = ({ apps, guard }) => {
  const read = viewsHandler({ list: () => apps.list(), ...(guard && { guard }) })
  const press = async (body) => { const error = apps.act(body); return error === null ? { ok: true, views: apps.list() } : { ok: false, error } }
  const write = door(Object.fromEntries(['create', 'keep', 'undo', 'remove'].map((op) => [op, press])), { limit: 4000, ...(guard && { guard }) })
  return (req, res) => (req.method === 'GET' ? read(req, res) : write(req, res))
}
