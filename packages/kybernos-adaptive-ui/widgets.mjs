// The widgets a person asks Kaby for: « a widget of my unanswered quotes ». Kaby says WHAT to read in their Tables (make_widget), this file checks it against how the
// Tables are really made, keeps the recipe on this computer, and the card in the page reads the rows. A recipe never holds a figure and nothing here leaves the computer.
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { openJar } from './jar.mjs'
import { dshHome, writeGuard } from './session-guard.mjs'
import { hostOK, readBody } from './record-host.mjs'
import { LIMITS, validateView, words } from './view-check.mjs'
import { BUCKETS, DAYS, EVERY, SIZES, blockOf } from './src/trade.js'
import { STYLES, STYLE_NAMES, suits, usual } from './src/styles.js'
import { CODE_LIMIT, carried } from './src/carry.js'

export const MAKE = 'make_widget'
export const WIDGETS_ROUTE = '/kybernos-adaptive-ui/widgets'
export const MAX = Object.freeze({ kept: 24, drafts: 20 })
const OWN = 'mine:'
const ID = /^w[0-9a-f]{8}$/
export const BASE = /^[0-9A-HJKMNP-TV-Z]{26}$/
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const arr = (v) => (Array.isArray(v) ? v : [])

/** How the person's Tables are made (kybernos-db), [] when there is none. Never a row. */
/** Runs a route as the person who asks, so that it reads the Tables with their rights (kybernos-db/access); without that bundle, as it is. */
export const asAsked = (handler) => (req, res) => { const rights = globalThis[Symbol.for('kybernos.db')]?.rights; return rights ? rights.as(req, () => handler(req, res)) : handler(req, res) }

export function shapeNow () {
  try { const shape = globalThis[Symbol.for('kybernos.db')]?.shape?.(); return Array.isArray(shape) ? shape : [] } catch (e) { return [] }
}

// ── the recipes kept on this computer ────────────────────────────────────────────────────────────────────────
/** One stored widget, checked again at each reading: the file is the person's and may have been touched. */
function sound (w) {
  if (!isObj(w) || !ID.test(w.id) || !BASE.test(w.base) || !SIZES.includes(w.size) || !Number.isSafeInteger(w.at)) return null
  const checked = validateView(w.view, w.id)
  return checked.ok ? { id: w.id, base: w.base, size: w.size, kept: w.kept === true, ...(w.allowed === true && movesOf(checked.value) ? { allowed: true } : {}), at: w.at, view: checked.value } : null
}

/** What the buttons of a widget change, as one text: the same text, the same yes. Undefined without buttons. */
export const movesOf = (view) => (view.list?.buttons ? JSON.stringify([view.list.object, view.list.columns, view.list.steps]) : undefined)

export function openWidgets ({ file = () => join(dshHome(), 'kybernos', 'adaptive-ui', 'widgets.json'), now = Date.now } = {}) {
  const jar = openJar({ file, name: 'widgets', sound, now })
  const read = jar.read
  const write = (widgets) => {
    const drafts = widgets.filter((w) => !w.kept).sort((a, b) => b.at - a.at).slice(0, MAX.drafts)
    jar.write(widgets.filter((w) => w.kept || drafts.includes(w)))
  }
  const shown = (w) => ({ ...w.view, id: OWN + w.id, base: w.base, size: w.size, kept: w.kept, ...(w.allowed ? { allowed: true } : {}), at: w.at, theme: { en: 'Made for you', fr: 'Créé pour toi' } })
  const find = (all, id) => all.find((w) => OWN + w.id === id)
  return {
    list () { try { return read().map(shown) } catch (e) { return [] } },
    /** A new widget, or the same one changed: it keeps its place and stays kept. */
    save ({ view, base, size, id, kept = false }) {
      const all = read()
      const before = find(all, id)
      const w = { id: before?.id ?? 'w' + randomBytes(4).toString('hex'), base, size, kept: before?.kept ?? kept, at: now(), ...(before?.allowed && before.base === base && movesOf(before.view) === movesOf(view) ? { allowed: true } : {}) }
      const next = sound({ ...w, view: { ...view, id: w.id } })
      if (next === null) throw new Error('not a widget')
      write([...all.filter((x) => x !== before), next])
      return shown(next)
    },
    /** A widget made on another Kybernos, pasted here by the person: kept at once, over the Tables of THIS computer. Null when done, else `{ error }`. */
    add (code, shape) {
      const view = carried(code)
      if (view === null) return { error: 'not_a_widget' }
      const made = shape.map((db) => recipeOf(sayOf(view), [db])).find((r) => r.ok) // the first database that holds all it reads
      if (made === undefined) return { error: 'other_tables', tables: [...new Set([...arr(view.metrics), view.chart, view.list].filter(isObj).map((p) => String(p.object).slice(0, 40)))].slice(0, 6) }
      if (view.style === undefined) delete made.view.style // shown in full there, so here too
      const kept = read().filter((w) => w.kept)
      if (kept.some((w) => w.base === made.base && JSON.stringify({ ...w.view, id: '' }) === JSON.stringify({ ...made.view, id: '' }))) return null
      if (kept.length >= MAX.kept) return { error: 'full' }
      this.save({ ...made, kept: true })
      return null
    },
    /** A press of the person: null when done, else why not. */
    act ({ id, op, size, show, style }) {
      const all = read()
      const w = find(all, id)
      if (w === undefined) return 'unknown_widget'
      if (op === 'keep') { if (!w.kept && all.filter((x) => x.kept).length >= MAX.kept) return 'full'; w.kept = true } else if (op === 'remove') { w.kept = false; delete w.allowed } else if (op === 'allow' && w.kept && movesOf(w.view)) w.allowed = true
      else if (op === 'forbid') delete w.allowed
      else if (op === 'look' && (SIZES.includes(size) || w.view.chart?.show.includes(show) || style === null || STYLE_NAMES.includes(style))) {
        if (SIZES.includes(size)) w.size = size
        if (style === null) delete w.view.style // null: the widget in full, every part one under the other
        else if (STYLE_NAMES.includes(style)) w.view.style = style
        if (w.view.chart?.show.includes(show)) w.view.chart.show = [show, ...w.view.chart.show.filter((s) => s !== show)]
      } else return 'bad_request'
      write(all)
      return null
    }
  }
}

// ── from what Kaby says to a recipe ──────────────────────────────────────────────────────────────────────────
export const plain = (v) => String(v ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
/** The entry named, by its key or by the label the person sees. */
export const named = (list, v) => list.find((x) => x.key === v) ?? list.find((x) => plain(x.label) === plain(v) || plain(x.key) === plain(v))
export const keysOf = (list) => list.map((x) => x.key).slice(0, 40).join(', ')

/** A carried view in the words of make_widget, so that it passes every check a new widget passes: these Tables, their fields, what is protected. */
function sayOf ({ name, size, style, metrics, chart, list }) {
  const part = ({ object, title, ...p }) => ({ ...p, table: object, ...(title === undefined ? {} : { title: title?.fr }) })
  return {
    title: name?.fr, size, style,
    ...(Array.isArray(metrics) ? { numbers: metrics.filter(isObj).map((m) => ({ ...part(m), label: m.label?.fr })) } : {}),
    ...(isObj(chart) ? { chart: { ...part(chart), show: arr(chart.show)[0] } } : {}),
    ...(isObj(list) ? { list: part(list) } : {})
  }
}

/** A figure named as a share of something, in the languages of the app. */
const RATE = /[%٪％]|\b(?:taux|rate|ratio|pourcentage|percent(?:age)?)\b|نسبة|معدل|比率|百分比|率$/iu
/** `{ ok: true, base, size, view }`, or `{ ok: false, errors }` in words Kaby can act on. Pure. */
export function recipeOf (args, shape) {
  const errors = []
  const no = (why) => { errors.push(why); return undefined }
  if (!isObj(args)) return { ok: false, errors: ['give a title and what to show'] }
  const parts = [...arr(args.numbers), args.chart, args.list].filter(isObj)
  if (parts.length === 0) return { ok: false, errors: ['give at least one of numbers, chart or list'] }
  const bases = args.db === undefined || args.db === '' || shape.length === 1 ? shape : shape.filter((d) => d.id === args.db || plain(d.name) === plain(args.db))
  const db = bases.find((d) => parts.every((p) => named(d.objects, p.table))) ?? (bases.length === 1 ? bases[0] : undefined)
  if (db === undefined) return { ok: false, errors: ['no database holds all these tables. A widget reads one database: ' + shape.map((d) => d.id + ' (' + keysOf(d.objects) + ')').join('; ').slice(0, 1200)] }

  const part = (p, at) => {
    const object = named(db.objects, p.table)
    if (object === undefined) { no(at + '.table: no table "' + String(p.table).slice(0, 40) + '". Tables: ' + keysOf(db.objects)); return null }
    const open = object.fields.filter((f) => !['attachment', 'relation'].includes(f.type) && !['sensitive', 'secret'].includes(f.protection))
    const field = (v, name, types) => {
      const f = named(open, v)
      if (f === undefined) return no(at + '.' + name + ': ' + (named(object.fields, v) ? '"' + String(v).slice(0, 40) + '" is protected, a link or a file: a widget cannot show it' : 'no field "' + String(v).slice(0, 40) + '"') + '. Fields of ' + object.key + ': ' + keysOf(open))
      if (types && !types.includes(f.type)) return no(at + '.' + name + ': ' + f.key + ' is of type ' + f.type + ', it takes ' + types.join(' or '))
      return f
    }
    const where = arr(p.where).map((c, i) => {
      const here = 'where[' + i + ']'
      if (!isObj(c)) return no(at + '.' + here + ': an object')
      const f = field(c.field, here + '.field', DAYS.includes(c.op) ? ['date'] : ['in', 'not_in'].includes(c.op) ? ['choice'] : ['number', 'money'])
      if (f === undefined) return undefined
      if (c.than !== undefined) { const than = field(c.than, here + '.than', ['number', 'money']); return { field: f.key, op: c.op, ...(than ? { than: than.key } : {}) } }
      if (f.type !== 'choice') return { field: f.key, op: c.op, value: typeof c.value === 'string' && c.value.trim() !== '' ? Number(c.value) : c.value }
      const value = (Array.isArray(c.value) ? c.value : [c.value]).map((v) => named(arr(f.options), v)?.key ?? no(at + '.' + here + '.value: no option "' + String(v).slice(0, 40) + '". Options of ' + f.key + ': ' + keysOf(arr(f.options))))
      return { field: f.key, op: c.op, value }
    })
    return { object: object.key, field, where }
  }
  const title = words(args.title, LIMITS.name)
  if (title.fr === '') no('title: a short name, in the language of the person')
  const view = { id: 'w00000000', name: title, desc: title, db: 'own' }
  if (arr(args.numbers).length > 0) {
    view.metrics = args.numbers.slice(0, LIMITS.metrics).map((m, i) => {
      const p = isObj(m) ? part(m, 'numbers[' + i + ']') : null
      if (p === null) return undefined
      const sum = m.sum === undefined ? undefined : p.field(m.sum, 'sum', ['number', 'money'])?.key
      const label = words(m.label, LIMITS.label)
      // A count under « Success rate (%) » reads 1 for 1 won out of 3 (R22-44).
      if (sum === undefined && RATE.test(Object.values(label).join(' '))) return no('numbers[' + i + ']: a widget counts rows or adds up a field, it cannot work out a rate or a percentage. Show the two counts it is made of under honest names, or make a dashboard card with kybernos_dashboard (metric agg "share", match = the rows that count)')
      return { label, object: p.object, where: p.where, ...(sum ? { sum } : {}) }
    })
  }
  if (isObj(args.chart)) {
    const p = part(args.chart, 'chart')
    if (p !== null) {
      const sum = args.chart.sum === undefined ? undefined : p.field(args.chart.sum, 'sum', ['number', 'money'])?.key
      const first = BUCKETS.includes(args.chart.show) ? args.chart.show : args.chart.every ? 'line' : 'bar'
      const by = p.field(args.chart.by, 'by', ['choice', 'text', 'date'])
      const every = args.chart.every ?? (by?.type === 'date' ? 'day' : undefined)
      if (by !== undefined && every !== undefined && by.type !== 'date') no('chart.every: only for a date field, ' + by.key + ' is of type ' + by.type)
      view.chart = { title: words(args.chart.title ?? args.title, LIMITS.name), object: p.object, by: by?.key, ...(every ? { every } : {}), ...(args.chart.better === 'less' ? { better: 'less' } : {}), ...(sum ? { sum } : {}), where: p.where, show: [first, ...BUCKETS.filter((b) => b !== first)] }
    }
  }
  if (isObj(args.list)) {
    const p = part(args.list, 'list')
    if (p !== null) {
      const sort = args.list.sort === undefined ? undefined : p.field(args.list.sort, 'sort')?.key
      const limit = Number.isInteger(args.list.limit) ? Math.min(LIMITS.rows, Math.max(1, args.list.limit)) : 6
      view.list = { title: words(args.list.title ?? args.title, LIMITS.name), object: p.object, where: p.where, columns: [...new Set(arr(args.list.columns).slice(0, LIMITS.columns).map((c) => p.field(c, 'columns')?.key))], ...(sort ? { sort } : {}), limit }
      if (args.list.buttons === true && arr(args.list.steps).length === 0) no('list.buttons: give steps too, the option keys a row goes through, in order')
      if (arr(args.list.steps).length > 0) {
        const options = arr(view.list.columns.map((c) => db.objects.find((o) => o.key === p.object).fields.find((f) => f.key === c)).find((f) => f?.type === 'choice')?.options)
        view.list.steps = args.list.steps.slice(0, 5).map((v) => named(options, v)?.key ?? no('list.steps: no option "' + String(v).slice(0, 40) + '" in the choice column of the list. Options: ' + (keysOf(options) || 'none, add a choice field to columns')))
        if (args.list.buttons === true) view.list.buttons = true
      }
    }
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, 8) }
  const typed = (object, key) => db.objects.find((o) => o.key === object)?.fields.find((f) => f.key === key)
  if (args.style !== undefined && args.style !== '') {
    if (!STYLE_NAMES.includes(args.style)) return { ok: false, errors: ['style: one of ' + STYLE_NAMES.join(', ')] }
    if (!suits(args.style, view, typed)) return { ok: false, errors: ['style ' + args.style + ' needs ' + STYLES[args.style].needs + '. With what you gave: ' + STYLE_NAMES.filter((s) => suits(s, view, typed)).join(', ')] }
  }
  view.style = args.style || usual(view, typed)
  const checked = validateView(view, view.id)
  if (!checked.ok) return { ok: false, errors: checked.errors.slice(0, 8) }
  return { ok: true, base: db.id, size: SIZES.includes(args.size) ? args.size : 'large', view: checked.value }
}

// ── what Kaby is given ───────────────────────────────────────────────────────────────────────────────────────
// Said where the model writes its answer: after its first widget, one offered a filter on click and an alert (2026-12-18).
const CANNOT = 'A widget shows figures, one chart and one list, in three sizes and ten styles, and opens full screen. Its only buttons (list.buttons) move a row to its next step: no other action, no alert, no schedule, no message sent. Do not offer any of these as a widget.'
/** Nothing at all while the person has no table. */
export function widgetsGuide (shape, own = []) {
  if (shape.length === 0) return ''
  const kept = own.filter((v) => v.kept).slice(0, 12)
  return `Custom widgets. When the person asks for a widget, or for a figure, a chart or a list of their own Tables to keep in view, call ${MAKE}. It reads the rows live; you never read them for it. Then answer with one short sentence and the \`\`\`kaby-ui block it returns, copied exactly. The person keeps it with the button « Garder »: never claim it is kept. When they want to act from it (prepare orders, follow up quotes), or ask for a screen or a mini-app for such a task, make one with list.steps and list.buttons: the person allows the buttons by a press of their own, never claim they are on. ${CANNOT} For the choice of a style, or ideas of widgets, load the skill widget-styles. To change a widget, call ${MAKE} again with its id and the whole new content.${kept.length === 0 ? '' : '\nWidgets they keep (to show one again, call ' + MAKE + ' with its id alone):\n' + kept.map((v) => '- ' + v.id + ': ' + v.name.fr).join('\n')}`
}

// The engine's tool schema takes no `required` inside an object: recipeOf says what is missing instead.
const WHERE = { type: 'array', description: 'Only the rows that match all of these, 4 at most.', items: { type: 'object', additionalProperties: false, properties: {
  field: { type: 'string' },
  op: { type: 'string', enum: ['in', 'not_in', 'lte', 'gte', ...DAYS], description: 'in and not_in: option keys of a choice. lte and gte: a number. older_than, within_last and within_next: a date against today, value in days (within_last 0 is today).' },
  value: { type: 'json', description: 'A list of option keys, or a number.' },
  than: { type: 'string', description: 'For lte and gte: another number field, instead of value.' }
} } }
const TABLE = { type: 'string', description: 'The key of the table.' }

export function makeTool ({ widgets, shape = shapeNow }) {
  return {
    name: MAKE,
    description: 'Makes, changes or shows again a widget (or a mini-app, the same thing full screen) over the person\'s own Tables: figures, a chart, a list, always up to date. Use it when they ask for a widget, or want something of their Tables kept in view. It reads no row. Table, field and option keys are in your instructions (Databases on this computer) or in db_list. '
      + 'The person sees nothing until your answer contains the ```kaby-ui block it returns, copied exactly.',
    parameters: {
      title: { type: 'string', description: 'A short name, in the language of the person. Left out only to show a widget again.' },
      id: { type: 'string', description: 'The id of an existing widget (mine:…): alone, it is shown again; with the rest, it is changed.' },
      db: { type: 'string', description: 'The database id, when there are several.' },
      numbers: { type: 'array', description: 'Up to 4 figures. Each counts the rows, or adds up the field in sum; never a rate or a percentage (kybernos_dashboard does those).', items: { type: 'object', additionalProperties: false, properties: { label: { type: 'string', description: 'What it counts, 32 characters at most.' }, table: TABLE, sum: { type: 'string' }, where: WHERE } } },
      chart: { type: 'object', additionalProperties: false, description: 'One chart: the rows by a choice or a text field, or over time by a date field, counted, or added up with sum.', properties: { title: { type: 'string' }, table: TABLE, by: { type: 'string' }, sum: { type: 'string' }, where: WHERE, every: { type: 'string', enum: Object.keys(EVERY), description: 'With a date field in by: the last 7 days, 8 weeks or 6 months.' }, better: { type: 'string', enum: ['more', 'less'], description: 'less when a rise is bad news (late payments).' }, show: { type: 'string', enum: [...BUCKETS] } } },
      list: { type: 'object', additionalProperties: false, description: 'Some rows, up to 4 columns.', properties: { title: { type: 'string' }, table: TABLE, columns: { type: 'array', items: { type: 'string' } }, where: WHERE, sort: { type: 'string', description: 'The field to sort by, smallest or oldest first.' }, limit: { type: 'number' }, steps: { type: 'array', items: { type: 'string' }, description: 'For the style steps: 2 to 5 option keys of the choice column, in order.' }, buttons: { type: 'boolean', description: 'With steps: each row gets a button that moves it to its next step, once the person allowed it.' } } },
      style: { type: 'string', enum: [...STYLE_NAMES], description: 'How it looks. ' + STYLE_NAMES.map((s) => s + ': ' + STYLES[s].use + ', needs ' + STYLES[s].needs).join('. ') + '. The person can change it.' },
      size: { type: 'string', enum: [...SIZES], description: 'small: one figure. medium: the figures and the chart. large: everything (default). The person can change it.' }
    },
    execute: async (args) => {
      const ready = (view) => ({
        ok: true, status: 'ready', id: view.id,
        message: 'You have all you need: call no other tool. Answer now with one short sentence, then the block below, exactly as it is, with its ``` lines. The app turns it into the widget, which reads the tables itself: state no figure, never tell the person to copy anything. They keep it with the button « Garder ». ' + CANNOT,
        block: blockOf(view)
      })
      const before = args?.id === undefined || args.id === '' ? undefined : widgets.list().find((v) => v.id === args.id)
      if (args?.id && before === undefined) return { ok: false, status: 'unknown_widget', message: 'No widget has this id. Leave id out to make a new one.' }
      if (before !== undefined && args.numbers === undefined && args.chart === undefined && args.list === undefined) return ready(before)
      const made = recipeOf({ ...args, title: args?.title ?? before?.name.fr, size: args?.size ?? before?.size }, shape())
      if (!made.ok) return { ok: false, status: 'to_fix', errors: made.errors, message: 'Nothing was made. Fix these points and call the tool again; if the Tables do not hold what the person asks, say so.' }
      try { return ready(widgets.save({ ...made, id: before?.id })) } catch (e) { return { ok: false, status: 'not_saved', message: 'The widget could not be written on this computer. Say so. Do not retry.' } }
    }
  }
}

/** POST { id, op: keep | remove | allow | forbid | look, size?, show? } or { op: add, code }: what the person presses on a widget, or pastes. Answers every view as it is now. */
export const widgetsHandler = ({ widgets, views, shape = shapeNow, guard = writeGuard }) => async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  try {
    if (!hostOK(req)) return send(403, { ok: false, error: 'refused' })
    const refusal = guard(req)
    if (refusal !== null) return send(refusal.status, { ok: false, error: refusal.error === 'refused_on_phone' ? refusal.error : 'refused' })
    if (req.method !== 'POST') return send(405, { ok: false, error: 'method' })
    if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) return send(400, { ok: false, error: 'json_required' })
    let body
    try { body = JSON.parse(await readBody(req, CODE_LIMIT + 100)) } catch (e) { if (e?.code === 'too_large') return send(413, { ok: false, error: 'too_large' }) }
    if (isObj(body) && body.op === 'add') {
      const no = widgets.add(body.code, shape())
      return no === null ? send(200, { ok: true, views: views() }) : send(no.error === 'not_a_widget' ? 400 : 409, { ok: false, ...no })
    }
    if (!isObj(body) || typeof body.id !== 'string') return send(400, { ok: false, error: 'bad_request' })
    const error = widgets.act(body)
    return error === null ? send(200, { ok: true, views: views() }) : send(error === 'unknown_widget' ? 404 : error === 'full' ? 409 : 400, { ok: false, error })
  } catch (e) { return send(500, { ok: false, error: 'error' }) }
}
