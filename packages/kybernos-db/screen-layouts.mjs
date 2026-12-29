// What a screen of an app shows and in which order, for the apps that have the screens of screens/ (the ALM): the blocks of the home page and of a dashboard, the quick filters, the
// grouping, the view a table opens on, the sidebar. The columns of a list are not here: they are those of the table's first view, which every screen shares.
//
//   screen     'home' (the ALM's), 'home:<app>' for another app of the same base, or the key of a table
//   value      { blocks?, side? } for the home page, { blocks?, quick?, group?, view?, off? } for a table; anything else is left out, and what is not said is the standard screen
//   by         who wrote it last: an agent's change goes back with the comment that asked for it (screen-comments.mjs), a person's never does
//
// One small file (`layouts.json`), written then renamed. It holds names of tables, fields and choices and the titles people typed, never a value of a row.

import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { isPlain, sameJson } from './core/index.mjs'

export const LAYOUT_TOOL = 'app_screen_layout'
export const VIEWS = Object.freeze(['list', 'report', 'dashboard', 'kanban', 'gallery', 'calendar', 'map'])
export const BLOCKS = Object.freeze(['number', 'bars', 'donut', 'list', 'gallery', 'links', 'text', 'panel'])
const OPS = ['=', '!=', 'like', '!like', 'set', '!set', '>', '<']
const TEXT = (text) => [{ type: 'text', text }]
const no = (error, message) => ({ ok: false, error, message })
const words = (v, max) => String(v ?? '').trim().slice(0, max)
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : [])

/** The fields the screens work out from other tables; they are named like fields and never written. */
const WORKED_OUT = { test_run: ['%progress', '%failed'], test_case: ['%verdict'], test_scenario: ['%cases'], alm_version: ['%bugs'], product: ['%level'], product_promo: ['%state'] }
const fieldsOf = (obj) => new Set([...obj.fields.map((f) => (f.key === 'name' ? 'name_' : f.key)), ...(WORKED_OUT[obj.key] ?? [])])

function blockOf (objects, b, screen) {
  if (!isPlain(b) || !BLOCKS.includes(b.t)) return null
  const out = { t: b.t, l: words(b.l, 60) }
  if ([1, 2, 3, 4].includes(b.w)) out.w = b.w
  if (b.t === 'text') return { ...out, text: words(b.text, 600) }
  if (b.t === 'links') { const to = list(b.to, 30).filter((k) => objects.some((o) => o.key === k)); return to.length > 0 ? { ...out, to } : out }
  if (b.t === 'panel') return typeof b.k === 'string' && /^[a-z][a-z_]{0,30}$/.test(b.k) ? { ...out, k: b.k } : null // a block the app itself draws (PANELS in screens/smart.js)
  const obj = objects.find((o) => o.key === b.dt)
  if (obj === undefined) return null
  const fields = fieldsOf(obj)
  out.dt = obj.key
  out.f = list(b.f, 12).filter((f) => Array.isArray(f) && (f[0] === '*' || fields.has(f[0])) && OPS.includes(f[1])).map((f) => [f[0], f[1], words(f[2], 80)])
  if (screen === 'home:products' && obj.key === 'product') {
    if (['gallery', 'kanban', 'list'].includes(b.productView)) out.productView = b.productView
    for (const f of list(b.f, 12)) {
      if (!Array.isArray(f)) continue
      const [key, op, v] = f
      if (op === 'flag' && ['!restock', '!thin', '!promo', '!nophoto', '!unsold', '!nocost'].includes(key)) out.f.push([key, op, ''])
      if (!Array.isArray(v) || !v.length) continue
      if (((op === 'word' && key === '*') || (op === 'in' && fields.has(key))) && v.length <= 64 && v.every(x => typeof x === 'string' && x.length <= 80)) out.f.push([key, op, v.slice()])
      if (op === 'range' && fields.has(key) && [2, 3].includes(v.length) && v.slice(0, 2).every(x => x === null || Number.isFinite(x)) && (v.length === 2 || v[2] === 1)) out.f.push([key, op, v.slice()])
    }
  }
  if (b.t === 'bars') { if (!fields.has(b.by)) return null; out.by = b.by }
  if (b.m === 'done') out.m = 'done'
  if (Number.isInteger(b.days) && b.days > 0) out.days = Math.min(3650, b.days)
  if (Number.isInteger(b.n) && b.n > 0) out.n = Math.min(10, b.n)
  return out
}

/** The home page of the ALM, or that of another app of the same base. */
const HOME = /^home(?::[a-z][a-z0-9-]{0,31})?$/

/** The value of a screen with only what this app has, or null when there is no such screen. */
export function cleanLayout (objects, screen, value) {
  const obj = objects.find((o) => o.key === screen)
  if ((obj === undefined && !HOME.test(screen)) || !isPlain(value)) return null
  const out = {}
  if (Array.isArray(value.blocks)) out.blocks = list(value.blocks, 24).map((b) => blockOf(objects, b, screen)).filter((b) => b !== null)
  if (obj === undefined) {
    if (Array.isArray(value.side)) out.side = list(value.side, 60).filter((e) => isPlain(e) && typeof e.to === 'string').map((e) => ({ id: words(e.id, 30), l: words(e.l, 60), i: words(e.i, 40), to: words(e.to, 120), sub: e.sub === true, off: e.off === true }))
    return out
  }
  const fields = fieldsOf(obj)
  if (Array.isArray(value.quick)) out.quick = [...new Set(value.quick)].filter((k) => fields.has(k)).slice(0, 6)
  if (value.group === '' || fields.has(value.group)) out.group = value.group
  if (VIEWS.includes(value.view)) out.view = value.view
  if (Array.isArray(value.off)) out.off = VIEWS.filter((v) => v !== 'list' && value.off.includes(v))
  return out
}

export function makeScreenLayouts ({ service, file }) {
  let kept = null
  const load = () => {
    if (kept !== null) return kept
    let raw = {}
    try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { raw = {} }
    kept = isPlain(raw?.dbs) ? raw.dbs : {}
    return kept
  }
  const put = (id, screen, entry) => {
    const all = load()
    const mine = { ...all[id] }
    if (entry === null) delete mine[screen]; else mine[screen] = entry
    kept = { ...all, [id]: mine }
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID().slice(0, 8) + '.tmp'
    writeFileSync(tmp, JSON.stringify({ version: 1, dbs: kept }), { mode: 0o600 })
    renameSync(tmp, file)
  }
  const open = (id) => { const t = service.byId(String(id)); return t.ok ? { db: t.db } : { err: no(t.code, t.message) } }
  /** Every screen of an app that is not the standard one: `{ screen: { value, by } }`. */
  const stamped = (id) => { const mine = load()[id]; return isPlain(mine) ? mine : {} }
  const all = (id) => Object.fromEntries(Object.entries(stamped(id)).map(([k, e]) => [k, e.value]))

  function read ({ db: id } = {}) { const t = open(id); return t.err ? t.err : { ok: true, layouts: all(id) } }

  /** Writes one screen; an empty value is the standard screen again. */
  function save (id, screen, value, by) {
    const t = open(id)
    if (t.err) return t.err
    const v = cleanLayout(t.db.objects(), screen, value)
    if (v === null) return no('invalid', 'a layout is for the home page or for a table of the app')
    put(id, screen, Object.keys(v).length === 0 ? null : { value: v, by })
    return { ok: true, layouts: all(id) }
  }
  /** Puts a screen back to what it was, unless somebody changed it since. */
  function back (id, screen, now, was) {
    if (!sameJson(stamped(id)[screen]?.value ?? null, now)) return false
    put(id, screen, was === null ? null : { value: was, by: 'person' })
    return true
  }

  const tool = () => ({
    name: LAYOUT_TOOL,
    description: 'Reads or changes what a screen of the ALM app, or of another app with the same screens (Knowledge), shows: the blocks of its home page and of a table\'s dashboard, the quick filters, the grouping, the view a table opens on. Not for the columns of a list (they are those of the table\'s first view) nor for the fields. Call it without `set` first: it answers with the screen as it is and the tables and fields that can be named.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        database: { type: 'string', description: 'The id of the database.' },
        screen: { type: 'string', description: '"home" (ALM) or "home:<app>" such as "home:knowledge", or the key of a table such as "bug".' },
        set: {
          type: 'object',
          additionalProperties: false,
          description: 'What changes; what is not named stays. Blocks are given all together, in order.',
          properties: {
            blocks: { type: 'array', maxItems: 24, items: { type: 'object' }, description: '{ t: number | bars | donut | list | links | text, dt: table key, l: title, f: [[field, operator, value]], by: field (bars), w: 1 to 4 quarters of the width, m: "done" (a share instead of a count), days, n, text, to: [table keys] (links) }. Operators: ' + OPS.join(' ') + '. The value of a choice is its key.' },
            quick: { type: 'array', maxItems: 6, items: { type: 'string' }, description: 'The fields shown as quick filters, in order.' },
            group: { type: 'string', description: 'The field a list is grouped by; "" for none.' },
            view: { type: 'string', enum: [...VIEWS], description: 'The view the table opens on.' },
            off: { type: 'array', items: { type: 'string', enum: [...VIEWS] }, description: 'The views taken off.' },
          },
        },
        standard: { type: 'boolean', description: 'true: back to the standard screen.' },
      },
      required: ['database', 'screen'],
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (args, v) => TEXT(v.ok === true ? JSON.stringify(v) : 'Not changed: ' + String(v.error) + ' (' + String(v.message) + ')'),
    },
    async execute (args) {
      const a = isPlain(args) ? args : {}
      const t = open(a.database)
      if (t.err) return t.err
      const objects = t.db.objects()
      if (!HOME.test(a.screen) && !objects.some((o) => o.key === a.screen)) return no('invalid', 'no such screen')
      const cur = stamped(a.database)[a.screen]?.value ?? {}
      if (a.standard === true || isPlain(a.set)) {
        const r = save(a.database, a.screen, a.standard === true ? {} : { ...cur, ...a.set }, 'agent')
        if (!r.ok) return r
        const now = r.layouts[a.screen] ?? {}
        const lost = Array.isArray(a.set?.blocks) ? a.set.blocks.length - (now.blocks?.length ?? 0) : 0
        return { ok: true, screen: a.screen, layout: now, ...(lost > 0 ? { left_out: lost + ' block(s) name a table or a field that is not there' } : {}) }
      }
      const shown = HOME.test(a.screen) ? objects : objects.filter((o) => o.key === a.screen)
      return { ok: true, screen: a.screen, layout: cur, standard: Object.keys(cur).length === 0, tables: shown.map((o) => ({ key: o.key, label: o.label, fields: o.fields.map((f) => ({ key: f.key, label: f.label, type: f.type, ...(f.options ? { options: f.options.map((x) => x.key) } : {}) })), worked_out: WORKED_OUT[o.key] ?? [] })) }
    },
  })

  return { read, save, stamped, back, tool, act: (b) => (isPlain(b) ? save(b.db, b.screen, b.value, 'person') : no('invalid', 'a layout is expected')) }
}
