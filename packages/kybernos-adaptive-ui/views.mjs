// The ready views of a trade (1.5): the point `kybernos/adaptive-ui#view` a theme ships its cards through, the lines Kaby reads about them, and the route the card
// takes its definition from. A view says WHAT to read in the person's own Tables; it never holds a figure. Nothing here opens a table: the card does, in the page.
import { join } from 'node:path'
import { dshHome, writeGuard } from './session-guard.mjs'
import { hostOK, literal, loadDefineTool, render } from './record-host.mjs'
import { MAKE, makeTool, openWidgets, shapeNow, widgetsGuide, widgetsHandler, WIDGETS_ROUTE } from './widgets.mjs'
import { APPS_ROUTE, MAKE_APP, appsGuide, appsHandler, makeAppTool, openApps } from './apps.mjs'
import { KEPT_ROUTE, keptHandler } from './kept.mjs'
import { openSnapshot, publishWidgets } from './snapshot.mjs'
import { EVERY as PHONE_EVERY, ROUTE as PHONE_ROUTE, offered as phoneOffered, openPhone, phoneHandler } from './phone.mjs'
import { ROUTE as SHARE_ROUTE, offered as shareOffered, shareHandler } from './share.mjs'
import { BUCKETS, DAYS, EVERY, blockOf, cardOf } from './src/trade.js'
import { STYLE_NAMES } from './src/styles.js'

export const POINT_REF = 'kybernos/adaptive-ui#view'
export const ROUTE = '/kybernos-adaptive-ui/views'
export const LIMITS = Object.freeze({ files: 6, offered: 18, name: 40, desc: 140, asks: 160, label: 32, metrics: 4, columns: 4, rows: 12, where: 4, values: 12 })
const ID = /^[a-z0-9][a-z0-9-]{0,15}$/
const DB = /^[a-z0-9][a-z0-9_-]{0,39}$/
const KEY = /^[a-z][a-z0-9_]{0,39}$/
const OPS = ['in', 'not_in', 'lte', 'gte', ...DAYS]
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
// Letters, digits and plain punctuation: these words go in the instructions of the agents, so no markup, address or quotation mark can.
const WORDS = /^[\p{L}\p{M}\p{N} '’(),.·–-]+$/u

/** `{ ok: true, value }` with known keys only, or `{ ok: false, errors }`. Pure and bounded, never throws. */
export function validateView (raw, fileId) {
  const errors = []
  const no = (where, why) => { errors.push(where + ': ' + why); return undefined }
  const keys = (v, where, allowed) => {
    if (!isObj(v)) { no(where, 'an object'); return false }
    for (const k of Object.keys(v)) if (!allowed.includes(k)) no(where, 'unknown key "' + k.slice(0, 40) + '"')
    return true
  }
  const text = (v, where, max) => {
    if (!keys(v, where, ['en', 'fr'])) return undefined
    const out = {}
    for (const lang of ['en', 'fr']) {
      const t = v[lang]
      if (typeof t !== 'string' || t.trim() === '' || t.trim().length > max || !WORDS.test(t) || /www\./i.test(t)) no(where + '.' + lang, 'plain words, 1 to ' + max + ' characters')
      else out[lang] = t.trim()
    }
    return out
  }
  const key = (v, where) => (typeof v === 'string' && KEY.test(v) ? v : no(where, 'the key of a table or a field'))
  const many = (v, where, min, max) => { if (Array.isArray(v) && v.length >= min && v.length <= max) return v; no(where, 'a list of ' + min + ' to ' + max); return [] }
  const where = (v, at) => v === undefined ? [] : many(v, at, 0, LIMITS.where).map((c, i) => {
    const here = at + '[' + i + ']'
    if (!keys(c, here, ['field', 'op', 'value', 'than'])) return undefined
    const out = { field: key(c.field, here + '.field'), op: OPS.includes(c.op) ? c.op : no(here + '.op', 'one of ' + OPS.join(', ')) }
    if (c.op === 'in' || c.op === 'not_in') {
      if (c.than !== undefined) no(here, 'than goes with lte and gte')
      out.value = many(c.value, here + '.value', 1, LIMITS.values)
      if (!out.value.every((x) => typeof x === 'string' && DB.test(x))) no(here + '.value', 'option keys')
    } else if (DAYS.includes(c.op)) {
      if (c.than !== undefined || !Number.isInteger(c.value) || c.value < 0 || c.value > 3650) no(here, 'a number of days in value')
      out.value = c.value
    } else if (c.than !== undefined && c.value === undefined) out.than = key(c.than, here + '.than')
    else if (c.than === undefined && Number.isFinite(c.value)) out.value = c.value
    else no(here, 'a number in value, or a field in than')
    return out
  })
  try {
    if (!keys(raw, 'view', ['id', 'name', 'desc', 'asks', 'db', 'metrics', 'chart', 'list', 'style'])) return { ok: false, errors }
    const value = { id: typeof raw.id === 'string' && ID.test(raw.id) ? raw.id : no('id', 'lower-case letters, digits or "-", 1 to 16') }
    if (value.id !== undefined && typeof fileId === 'string' && fileId !== value.id) no('id', 'must be the name of its file')
    value.name = text(raw.name, 'name', LIMITS.name)
    value.desc = text(raw.desc, 'desc', LIMITS.desc)
    if (raw.asks !== undefined) value.asks = text(raw.asks, 'asks', LIMITS.asks)
    value.db = typeof raw.db === 'string' && DB.test(raw.db) ? raw.db : no('db', 'the id of the template that makes the tables')
    if (raw.metrics !== undefined) {
      value.metrics = many(raw.metrics, 'metrics', 1, LIMITS.metrics).map((m, i) => {
        const at = 'metrics[' + i + ']'
        if (!keys(m, at, ['label', 'object', 'where', 'sum'])) return undefined
        return { label: text(m.label, at + '.label', LIMITS.label), object: key(m.object, at + '.object'), where: where(m.where, at + '.where'), ...(m.sum === undefined ? {} : { sum: key(m.sum, at + '.sum') }) }
      })
    }
    if (raw.chart !== undefined && keys(raw.chart, 'chart', ['title', 'object', 'by', 'sum', 'where', 'show', 'every', 'better'])) {
      const show = many(raw.chart.show, 'chart.show', 1, BUCKETS.length)
      if (new Set(show).size !== show.length || !show.every((s) => BUCKETS.includes(s))) no('chart.show', 'distinct, among ' + BUCKETS.join(', '))
      value.chart = { title: text(raw.chart.title, 'chart.title', LIMITS.name), object: key(raw.chart.object, 'chart.object'), by: key(raw.chart.by, 'chart.by'), ...(raw.chart.sum === undefined ? {} : { sum: key(raw.chart.sum, 'chart.sum') }), where: where(raw.chart.where, 'chart.where'), show }
      if (raw.chart.every !== undefined) value.chart.every = Object.hasOwn(EVERY, raw.chart.every) ? raw.chart.every : no('chart.every', 'one of ' + Object.keys(EVERY).join(', '))
      if (raw.chart.better !== undefined) value.chart.better = ['more', 'less'].includes(raw.chart.better) ? raw.chart.better : no('chart.better', 'more or less')
    }
    if (raw.list !== undefined && keys(raw.list, 'list', ['title', 'object', 'where', 'columns', 'sort', 'limit', 'steps', 'buttons'])) {
      const columns = many(raw.list.columns, 'list.columns', 1, LIMITS.columns).map((c, i) => key(c, 'list.columns[' + i + ']'))
      if (new Set(columns).size !== columns.length) no('list.columns', 'distinct fields')
      const limit = raw.list.limit ?? 6
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.rows) no('list.limit', '1 to ' + LIMITS.rows)
      value.list = { title: text(raw.list.title, 'list.title', LIMITS.name), object: key(raw.list.object, 'list.object'), where: where(raw.list.where, 'list.where'), columns, ...(raw.list.sort === undefined ? {} : { sort: key(raw.list.sort, 'list.sort') }), limit }
      if (raw.list.steps !== undefined) {
        value.list.steps = many(raw.list.steps, 'list.steps', 2, 5)
        if (new Set(value.list.steps).size !== value.list.steps.length || !value.list.steps.every((x) => typeof x === 'string' && DB.test(x))) no('list.steps', 'distinct option keys')
      }
      // Only on a widget of the person, who allows them one by one: a theme ships none.
      if (raw.list.buttons !== undefined) {
        if (raw.list.buttons !== true || raw.list.steps === undefined || raw.db !== 'own') no('list.buttons', 'true, with steps, on a widget of the person')
        value.list.buttons = true
      }
    }
    if (raw.style !== undefined) value.style = STYLE_NAMES.includes(raw.style) ? raw.style : no('style', 'one of ' + STYLE_NAMES.join(', '))
    if (!value.metrics && !value.chart && !value.list) no('view', 'at least metrics, chart or list')
    return errors.length > 0 ? { ok: false, errors: errors.slice(0, 20) } : { ok: true, value }
  } catch (e) { return { ok: false, errors: ['the check itself failed'] } }
}

/** What the registry is told. `instruction`: the name and the line of a view go in the agents' instructions, so a theme that ships one is accepted by the person first. */
export const VIEW_POINT = Object.freeze({ owner: 'kybernos/adaptive-ui', ownerVersion: '1.5.0', name: 'view', version: '1.0', kind: 'data', class: 'instruction', validate: validateView, max: LIMITS.files })

const registryOf = () => { try { const r = globalThis[Symbol.for('kybernos.registry')]; return r?.version === 1 ? r : null } catch (e) { return null } }

/** The views of the themes installed now, each with its public id `<theme>:<view>`. Checked again here: the registry may be older or newer than this file. Never throws. */
export function offeredViews (registry = registryOf()) {
  const out = []
  try {
    const plugins = new Map(registry.plugins().map((p) => [p.id, p]))
    for (const c of registry.contributions(POINT_REF)) {
      const plugin = plugins.get(c.plugin)
      const checked = validateView(c.value, c.value?.id)
      if (plugin?.status !== 'ok' || !checked.ok) continue
      const theme = String(c.plugin).split('/').pop().slice(0, 18)
      const id = theme + ':' + checked.value.id
      if (out.some((v) => v.id === id)) continue
      out.push({ ...checked.value, id, theme: { en: themeName(plugin.name, theme), fr: themeName(plugin.nameFr ?? plugin.name, theme) } })
      if (out.length >= LIMITS.offered) break
    }
  } catch (e) { return [] }
  return out
}
const themeName = (v, fallback) => (typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, 80) : fallback)

const widgets = openWidgets()
const apps = openApps()
/** The widgets the person made, the kept ones and the ones a chat still shows. */
export const ownViews = () => widgets.list()

export const TOOL = 'show_business_view'
const line = (v) => `- ${v.id} (card ${cardOf(v).id}): ${v.name.fr} / ${v.name.en}. ${v.desc.en}.${v.asks ? ` Asked as: ${v.asks.fr} / ${v.asks.en}.` : ''}`

/** What Kaby reads: nothing at all while no installed theme ships a view. */
export function viewsGuide (views) {
  if (views.length === 0) return ''
  return `Ready trade cards, from the person's installed theme. When the person asks, in any words, for something one of these shows, call ${TOOL} FIRST, before any skill or db tool. Your whole answer is then one short sentence and the \`\`\`kaby-ui block it returns, copied exactly. The card reads the person's own Tables by itself; you do not see its figures: never state or guess one.
${views.map(line).join('\n')}
If none fits, or the person asks for something the card does not hold (one order, a change, advice), work as usual.
Another presentation of a card already shown (« en tableau »): no tool, a KabyPatch on its card id with one op add (replace when already set), path /body/0/show, value bar, line or table. That changes this card only. To keep a presentation for next time the person presses the thumb up under the card: say so, never claim to have saved it.`
}

/**
 * The tool that hands the block over. With the blocks in the instructions only, a small model (2026-12-18) looked for something to call instead: it asked for a skill
 * and for a table view named like the card, then wrote the figures in prose. The tool reads no table.
 */
export function viewTool (views, { list = offeredViews } = {}) {
  return {
    name: TOOL,
    description: 'Shows the person how their business stands, in a ready card that reads their own tables live: the day, what waits, what runs out. Use it FIRST for such a request, instead of reading tables or loading a skill. '
      + 'The person sees nothing until your answer contains the ```kaby-ui block it returns, copied exactly. Views:\n' + views.map(line).join('\n'),
    parameters: { view: { type: 'string', enum: views.map((v) => v.id), description: 'The view that fits the request.', required: true } },
    execute: async (args) => {
      const now = list()
      const view = now.find((v) => v.id === args?.view)
      if (view === undefined) return { ok: false, status: 'unknown_view', views: now.map((v) => v.id), message: 'No such view. Pick one of these, or work as usual.' }
      return {
        ok: true,
        status: 'ready',
        message: 'You have all you need: call no other tool, read no table, write no file. Answer now with one short sentence, then the block below, exactly as it is, with its ``` lines. The app turns it into the card, which reads the tables itself: never tell the person to copy or paste anything, and state no figure.',
        block: blockOf(view)
      }
    }
  }
}

// A chat keeps the tools that exist when it opens, so the first one after a start misses a tool registered late: four looks a second for half a minute.
const START = Array(120).fill(250)
/** Registers the tool as soon as a view is offered; until then no model hears of it. The timers never hold DSH open. */
export function offerTool (register, { list = offeredViews, make = viewTool, schedule = setTimeout, delays = START, every = 60000 } = {}) {
  let timer
  const attempt = (i) => {
    const views = list()
    if (views.length > 0) { try { register(make(views, { list })) } catch (e) { console.log('[kybernos-adaptive-ui] view tool not registered: ' + String(e?.message ?? e)) } return }
    timer = schedule(() => attempt(i + 1), delays[i] ?? every)
    timer?.unref?.()
  }
  attempt(0)
  return () => clearTimeout(timer)
}

/** GET: the definitions of the views offered now. No table is read here, and no figure leaves. */
export const allViews = () => [...offeredViews(), ...ownViews()]
export const viewsHandler = ({ list = allViews, guard = writeGuard } = {}) => (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  if (!hostOK(req)) return send(403, { ok: false, error: 'refused' })
  if (req.method !== 'GET') return send(405, { ok: false, error: 'method' })
  const refusal = guard(req)
  if (refusal !== null) return send(refusal.status, { ok: false, error: 'refused' })
  return send(200, { ok: true, views: list() })
}

/** Tells the registry the point, now and again until it has heard it (it may mount after this plugin). The timers never hold DSH open. */
export function tellPoint ({ registry = registryOf, schedule = setTimeout, delays = [500, 1500, 4000, 10000, 30000, 60000] } = {}) {
  let timer
  const attempt = (i) => {
    try { const r = registry(); if (r !== null) { r.definePoint(VIEW_POINT); return } } catch (e) { /* asked again below */ }
    if (i < delays.length) { timer = schedule(() => attempt(i + 1), delays[i]); timer?.unref?.() }
  }
  attempt(0)
  return () => clearTimeout(timer)
}

// 135: just before the section of kybernos-db (136), which says to read the tables with its tools. After it, a small model never came to this list.
/** The kept widgets on the person's phone: sent while Kybernos runs, and only once the person asked for it. */
function mountPhone (ctx, web) {
  const phone = openPhone({ dir: join(dshHome(), 'kybernos', 'adaptive-ui'), widgets: openSnapshot({ list: ownViews }) })
  const off = web.register({ kind: 'exact', path: PHONE_ROUTE, handler: phoneHandler({ phone }) })
  if (typeof off === 'function') ctx.effect(() => off, 'kybernos-adaptive-ui: ' + PHONE_ROUTE)
  ctx.effect(() => {
    const timer = setInterval(() => { phone.tick().catch(() => {}) }, PHONE_EVERY)
    timer.unref?.()
    return () => clearInterval(timer)
  }, 'kybernos-adaptive-ui: widgets to the phone')
}

function mountShare (ctx, web) {
  const off = web.register({ kind: 'exact', path: SHARE_ROUTE, handler: shareHandler() })
  if (typeof off === 'function') ctx.effect(() => off, 'kybernos-adaptive-ui: ' + SHARE_ROUTE)
}

export function mountViews (ctx, config) {
  ctx.effect(() => tellPoint(), 'kybernos-adaptive-ui: view point')
  ctx.effect(() => publishWidgets(ownViews), 'kybernos-adaptive-ui: kept widgets for the other screens')
  ctx.effect(() => ctx.systemPrompt.section({ name: 'kabycard:views', order: 135, interpolate: false, text: () => [viewsGuide(offeredViews()), widgetsGuide(shapeNow(), ownViews()), appsGuide(shapeNow(), apps.list())].filter(Boolean).join('\n\n') }), 'kybernos-adaptive-ui: views guide')
  const withTools = async (registry) => {
    const define = await loadDefineTool()
    const offer = (what, name) => ctx.effect(() => {
      let off
      const stop = offerTool(({ render: show = render, ...d }) => { off = registry.register(define ? define({ ...d, output: { schema: { type: 'json' }, render: show } }) : literal({ ...d, render: show })) }, what)
      return () => { stop(); if (typeof off === 'function') off() }
    }, 'kybernos-adaptive-ui: ' + name)
    offer({}, 'view tool')
    offer({ list: shapeNow, make: () => makeTool({ widgets }) }, MAKE)
    offer({ list: shapeNow, make: () => makeAppTool({ apps }) }, MAKE_APP)
  }
  const tools = (registry) => { withTools(registry).catch((e) => console.log('[kybernos-adaptive-ui] view tool not registered: ' + String(e?.message ?? e))) }
  const registry = ctx.get('tools')
  if (registry !== undefined && registry !== null) tools(registry)
  else ctx.inject(['tools'], (c) => tools(c.get('tools')))
  const mount = (web) => {
    for (const [path, handler] of [[ROUTE, viewsHandler()], [WIDGETS_ROUTE, widgetsHandler({ widgets, views: allViews })], [KEPT_ROUTE, keptHandler()], [APPS_ROUTE, appsHandler({ apps })]]) {
      const off = web.register({ kind: 'exact', path, handler })
      if (typeof off === 'function') ctx.effect(() => off, 'kybernos-adaptive-ui: ' + path)
    }
  }
  const start = (web) => { mount(web); if (phoneOffered(config)) mountPhone(ctx, web); if (shareOffered(config)) mountShare(ctx, web) }
  const web = ctx.get('webServer')
  if (web !== undefined && web !== null) start(web)
  else ctx.inject(['webServer'], (c) => start(c.get('webServer')))
}
