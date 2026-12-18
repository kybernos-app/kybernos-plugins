// What « Aider à améliorer Kybernos » would share, in one body: the counters of usage.js and the recipes of the widgets the person keeps. A recipe says which KINDS of
// fields a widget reads and how it draws them. Titles, labels, table, field and option names, numbers and rows stay here: any of them can hold a client's name.
// Settings shows the person this body; `due` is the part of it that has not been sent yet.
import { STYLE_NAMES } from "./styles.js"
import { BUCKETS, DAYS, EVERY, SIZES, findDb } from "./trade.js"
import { check as checkCounts, dayOf, payload } from "./usage.js"

export const SCHEMA = 2
const KINDS = ["text", "longtext", "number", "money", "date", "choice", "multichoice", "checkbox", "email", "phone", "url", "person", "other"]
const OPS = ["in", "not_in", "lte", "gte", ...DAYS]
const MOST = 24
const list = (v) => (Array.isArray(v) ? v : [])

/** A widget with every word taken out. */
export function bare(view, state) {
  const db = findDb(state, view.db, view.base)
  const kind = (object, key) => {
    const type = list(db?.objects).find((o) => o.key === object)?.fields?.find((f) => f.key === key)?.type
    return KINDS.includes(type) ? type : "other"
  }
  const where = (p) => list(p.where).map((c) => ({ kind: kind(p.object, c.field), op: c.op }))
  const { metrics, chart, list: table } = view
  return {
    size: view.size,
    ...(view.style && { style: view.style }),
    ...(metrics && { metrics: metrics.map((m) => ({ sum: m.sum ? kind(m.object, m.sum) : null, where: where(m) })) }),
    ...(chart && { chart: { by: kind(chart.object, chart.by), sum: chart.sum ? kind(chart.object, chart.sum) : null, show: chart.show[0], ...(chart.every && { every: chart.every }), where: where(chart) } }),
    ...(table && { list: { columns: table.columns.map((c) => kind(table.object, c)), sort: table.sort ? kind(table.object, table.sort) : null, where: where(table) } }),
  }
}

/** Everything that would leave, checked before anyone sees it. */
export function report(usage, views, state, { plugin, now }) {
  const body = { ...payload(usage, { plugin, now }), schema: SCHEMA, widgets: list(views).filter((v) => v.kept).slice(0, MOST).map((v) => bare(v, state)) }
  check(body)
  return body
}

const SHAPES = 200
/** What is new since the last sending: the finished days after it and the shapes never sent. Null when nothing is, when today was already tried, or without a yes to sending. */
export function due(usage, views, state, { plugin, now }) {
  if (!usage.consent || !usage.send || usage.tried === dayOf(now)) return null
  const body = report(usage, views, state, { plugin, now })
  const days = body.days.filter((d) => !usage.until || d.day > usage.until)
  const widgets = body.widgets.filter((w) => !usage.shapes?.includes(JSON.stringify(w)))
  return days.length || widgets.length ? { ...body, days, widgets } : null
}
/** The counters once `body` has arrived. */
export const arrived = (usage, body) => ({
  ...usage,
  ...(body.days.length && { until: body.days.at(-1).day }),
  shapes: [...new Set([...(usage.shapes ?? []), ...body.widgets.map((w) => JSON.stringify(w))])].slice(-SHAPES),
})

/** Throws when anything but the fixed words of this file is in a body. */
export function check(body) {
  const { widgets, schema, ...counts } = body ?? {}
  const fail = (why) => { throw new Error("experience refused: " + why) }
  if (schema !== SCHEMA) fail("schema")
  checkCounts({ ...counts, schema: 1 })
  const keys = (v, all) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) fail("not an object")
    for (const k of Object.keys(v)) if (!all.includes(k)) fail("unexpected field")
  }
  const one = (v, all) => all.includes(v) || fail("unexpected value")
  const many = (v, max, each) => (Array.isArray(v) && v.length <= max ? v.forEach(each) : fail("not a short list"))
  const where = (v) => many(v, 4, (c) => { keys(c, ["kind", "op"]); one(c.kind, KINDS); one(c.op, OPS) })
  const sum = [null, ...KINDS]
  many(widgets, MOST, (w) => {
    keys(w, ["size", "style", "metrics", "chart", "list"])
    one(w.size, SIZES)
    if (w.style !== undefined) one(w.style, STYLE_NAMES)
    if (w.metrics !== undefined) many(w.metrics, 4, (m) => { keys(m, ["sum", "where"]); one(m.sum, sum); where(m.where) })
    if (w.chart !== undefined) { keys(w.chart, ["by", "sum", "show", "every", "where"]); if (w.chart.every !== undefined) one(w.chart.every, Object.keys(EVERY)); one(w.chart.by, KINDS); one(w.chart.sum, sum); one(w.chart.show, BUCKETS); where(w.chart.where) }
    if (w.list !== undefined) { keys(w.list, ["columns", "sort", "where"]); many(w.list.columns, 4, (c) => one(c, KINDS)); one(w.list.sort, sum); where(w.list.where) }
  })
  return true
}
