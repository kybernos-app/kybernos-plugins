// The ready views of a trade (1.5): from a definition and the rows of the person's Tables to what the card draws. Pure: no React, no request, no clock.

/** The presentations of a chart. The first one a view lists is the trade's own. */
export const BUCKETS = ["bar", "line", "table"]
export const viewId = /^[a-z0-9][a-z0-9_-]{0,17}:[a-z0-9][a-z0-9-]{0,15}$/

/** The one card of a view: always the same, so asking twice in a chat shows the same card and never two that disagree. */
export const cardOf = (view) => ({
  type: "KabyCard",
  version: "0.9",
  source: { kind: "tables", label: "Tes Tables" },
  id: "view-" + view.id.replace(":", "-"),
  revision: 0,
  body: [{ type: "View", id: "view", view: view.id }],
})
export const blockOf = (view) => ["```kaby-ui", JSON.stringify(cardOf(view)), "```"].join("\n")

const list = (v) => (Array.isArray(v) ? v : [])
const hidden = (f) => f.type === "attachment" || f.type === "relation" || ["sensitive", "secret"].includes(f.protection)
const parts = (view) => [...(view.metrics ?? []), view.chart, view.list].filter(Boolean)

/** The sizes of a widget the person made: the main figure, the figures and the drawing, or everything. */
export const SIZES = ["small", "medium", "large"]
/** The comparisons with today, in days. */
export const DAYS = ["older_than", "within_last", "within_next"]
const MOST = 8
/** How a chart by a date cuts the time, and how many pieces it shows. */
export const EVERY = { day: 7, week: 8, month: 6 }

/** The database a view means: the one its template made, or the very one a widget of the person was made on. Never another one by guess. */
export const findDb = (state, want, base) =>
  list(state?.dbs).find((d) => d && typeof d.id === "string" && (base ? d.id === base : d.template === want || list(d.templates).includes(want)))

/** The tables a view reads that this database still has. */
export const objectsOf = (view, db) => [...new Set(parts(view).map((p) => p.object))].filter((k) => list(db?.objects).some((o) => o.key === k))

const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}/.test(v ?? "") ? Date.parse(String(v).slice(0, 10)) / 86400000 : NaN)
const test = (values, c, today) => {
  const v = values[c.field]
  if (DAYS.includes(c.op)) {
    const age = dayOf(today) - dayOf(v)
    if (!Number.isFinite(age)) return false
    return c.op === "older_than" ? age > c.value : c.op === "within_last" ? age >= 0 && age <= c.value : age <= 0 && -age <= c.value
  }
  if (c.op === "in") return c.value.includes(v)
  if (c.op === "not_in") return !c.value.includes(v)
  const limit = c.than === undefined ? c.value : values[c.than]
  if (typeof v !== "number" || typeof limit !== "number") return false
  return c.op === "lte" ? v <= limit : v >= limit
}

const DAY = 864e5
const iso = (t) => new Date(t).toISOString().slice(0, 10)
const names = (t, o) => new Date(t).toLocaleDateString("fr-FR", { ...o, timeZone: "UTC" })
/** The first day of the piece of time that holds this day. Weeks begin on Monday. */
const startOf = (every, t) => {
  const d = new Date(t)
  return every === "day" ? t : every === "week" ? t - ((d.getUTCDay() + 6) % 7) * DAY : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
}
const back = (every, t, n) => (every === "month" ? Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() - n, 1) : t - n * DAY * (every === "week" ? 7 : 1))
/** The last days, weeks or months up to today, the total of as many before them, and for days the whole of this month. A day to come is in none of them. */
function overTime(every, rows, valueOf, today) {
  const now = Date.parse(today + "T00:00:00Z")
  const count = EVERY[every]
  const starts = Array.from({ length: count }, (_, i) => back(every, startOf(every, now), count - 1 - i))
  const first = back(every, starts[0], count)
  const points = starts.map((t) => ({
    label: every === "day" ? names(t, { weekday: "narrow" }) : every === "week" ? names(t, { day: "numeric", month: "numeric" }) : names(t, { month: "short" }),
    name: every === "month" ? names(t, { month: "long", year: "numeric" }) : (every === "week" ? "semaine du " : "") + names(t, { day: "numeric", month: "long" }), value: 0,
  }))
  const from = startOf("month", now)
  const month = { first: iso(from), today: new Date(now).getUTCDate(), values: Array(Math.round((back("month", from, -1) - from) / DAY)).fill(0) }
  let before = 0
  let none = 0
  for (const r of rows) {
    const t = Date.parse(valueOf.day(r) + "T00:00:00Z")
    if (Number.isNaN(t)) { none++; continue }
    if (t > now) continue
    const at = starts.indexOf(startOf(every, t))
    const amount = valueOf.amount(r)
    if (at >= 0) points[at].value += amount
    else if (t >= first && t < starts[0]) before += amount
    if (t >= from) month.values[Math.round((t - from) / DAY)] += amount
  }
  return { points, before, none, ...(every === "day" && { month }) }
}

/** For an agenda: the rows from today on, the soonest first. What is behind is never « next ». */
function comingOf(columns, fields, rows, limit, today) {
  const when = columns.find((c) => fields.get(c).type === "date")
  if (!when || !Number.isFinite(dayOf(today))) return {}
  const ahead = rows.filter((r) => dayOf(r[when]) >= dayOf(today)).sort((a, b) => dayOf(a[when]) - dayOf(b[when]))
  return { coming: { rows: ahead.slice(0, limit), total: ahead.length } }
}

/**
 * `{ status: "missing" | "empty" }`, or `{ status: "ready", metrics, chart, list, rows, samples, partial }`.
 * A part whose table or field is gone is null and `broken` counts it: the rest of the card stays true.
 * `samples` counts the rows the theme brought as examples and nobody touched since; `unknown`, the rows moved from an older base, whose origin was lost.
 */
export function compute(view, state, records) {
  const db = findDb(state, view.db, view.base)
  if (!db) return { status: "missing" }
  const tables = new Map()
  for (const key of objectsOf(view, db)) {
    const object = db.objects.find((o) => o.key === key)
    const rows = list(records[key]?.records).filter((r) => r && !r.deleted && r.values)
    tables.set(key, { rows, fields: new Map(list(object.fields).filter((f) => !hidden(f)).map((f) => [f.key, f])) })
  }
  if (!tables.size) return { status: "missing" }
  const all = [...tables.values()].flatMap((t) => t.rows)
  const ids = new Map(all.map((r) => [r.values, r.id]))
  if (!all.length) return { status: "empty" }

  let broken = 0
  const part = (p, needed, make) => {
    if (!p) return null
    const t = tables.get(p.object)
    const keys = [...needed, ...list(p.where).flatMap((c) => [c.field, c.than])].filter(Boolean)
    if (!t || !keys.every((k) => t.fields.has(k))) {
      broken++
      return null
    }
    return make(t.rows.filter((r) => list(p.where).every((c) => test(r.values, c, state.today))).map((r) => r.values), t.fields)
  }
  const amount = (r, sum) => (!sum ? 1 : typeof r[sum] === "number" ? r[sum] : 0)
  const metrics = list(view.metrics)
    .map((m) =>
      part(m, [m.sum], (rows, fields) => ({
        label: m.label,
        value: m.sum ? rows.reduce((n, r) => n + amount(r, m.sum), 0) : rows.length,
        field: m.sum ? fields.get(m.sum) : null,
      })),
    )
    .filter(Boolean)
  const chart = part(view.chart, [view.chart?.by, view.chart?.sum], (rows, fields) => {
    const by = fields.get(view.chart.by)
    const { sum, every, better } = view.chart
    if (every) {
      if (by.type !== "date" || !Number.isFinite(dayOf(state.today))) {
        broken++
        return null
      }
      const time = overTime(every, rows, { day: (r) => String(r[by.key] ?? "").slice(0, 10), amount: (r) => amount(r, sum) }, state.today)
      return { title: view.chart.title, label: by.label, show: view.chart.show, every, ...(better && { better }), ...time, field: sum ? fields.get(sum) : null }
    }
    const free = by.type === "text"
    const options = new Map(list(by.options).map((o) => [o.key, { label: o.label, value: 0 }]))
    let none = 0
    for (const r of rows) {
      const key = r[by.key]
      if (free && typeof key === "string" && key.trim() && !options.has(key)) options.set(key, { label: key, value: 0 })
      const bucket = options.get(key)
      if (bucket) bucket.value += amount(r, sum)
      else none++
    }
    let points = [...options.values()]
    if (free) {
      points.sort((a, b) => b.value - a.value)
      const rest = points.slice(MOST)
      points = points.slice(0, MOST)
      if (rest.length) points.push({ label: "Autres", value: rest.reduce((n, p) => n + p.value, 0) })
    }
    return { title: view.chart.title, label: by.label, show: view.chart.show, points, none, field: sum ? fields.get(sum) : null }
  })
  const table = part(view.list, [...list(view.list?.columns), view.list?.sort], (rows, fields) => {
    const { columns, sort, limit, title, steps, buttons } = view.list
    const sorted = !sort
      ? rows
      : [...rows].sort((a, b) => {
          const x = a[sort] ?? null
          const y = b[sort] ?? null
          if (x === null || y === null) return (x === null) - (y === null)
          return x < y ? -1 : x > y ? 1 : 0
        })
    const by = steps && columns.map((c) => fields.get(c)).find((c) => c.type === "choice")
    const asked = by ? steps.filter((k) => list(by.options).some((o) => o.key === k)) : []
    return { title, ...(sort && { sort }), ...(steps && { steps }), ...(buttons && asked.length > 1 && { moves: { db: db.id, object: view.list.object, by, steps: asked } }), ids: sorted.slice(0, limit).map((r) => ids.get(r)), columns: columns.map((c) => fields.get(c)), rows: sorted.slice(0, limit), total: rows.length, ...comingOf(columns, fields, rows, limit, state.today) }
  })
  const untouched = (by) => all.filter((r) => r.created?.by === by && (r.modified?.by ?? by) === by).length
  return {
    status: "ready",
    today: state.today,
    metrics,
    chart,
    list: table,
    broken,
    rows: all.length,
    samples: untouched("template"),
    unknown: untouched("migration"),
    partial: [...tables.keys()].some((k) => records[k].truncated === true),
  }
}

/** The step a row goes to when its button is pressed: `{ from, to, label }`, null on the last one and outside the steps. */
export function nextStep(moves, row) {
  const at = moves ? moves.steps.indexOf(row?.[moves.by.key]) : -1
  if (at < 0 || at === moves.steps.length - 1) return null
  const to = moves.steps[at + 1]
  return { from: moves.steps[at], to, label: list(moves.by.options).find((o) => o.key === to)?.label ?? to }
}
/** The same widget full screen: every row its list keeps, not only the first ones. */
export const FULL = 500
export const opened = (view) => (view.list ? { ...view, list: { ...view.list, limit: FULL } } : view)

/** What a widget shows at its size. Small keeps one figure: the first one, else the whole of the drawing, else the length of the list. */
export function sized(data, size) {
  if (data?.status !== "ready" || !SIZES.includes(size) || size === "large") return data
  const { metrics, chart, list: table } = data
  if (size === "medium") return chart ? { ...data, list: null } : { ...data, list: table && { ...table, rows: table.rows.slice(0, 3), ids: table.ids.slice(0, 3) } }
  const one = metrics[0]
    ?? (chart ? { label: chart.title, value: chart.points.reduce((n, p) => n + p.value, 0), field: chart.field } : table && { label: table.title, value: table.total, field: null })
  return { ...data, metrics: one ? [one] : [], chart: null, list: null }
}

/** A value as its own field shows it. */
export function shown(field, value, locale) {
  if (value === undefined || value === null || value === "") return "–"
  if (field?.type === "choice") return list(field.options).find((o) => o.key === value)?.label ?? String(value)
  if (field?.type === "multichoice") return list(value).map((k) => list(field.options).find((o) => o.key === k)?.label ?? k).join(", ")
  if (field?.type === "checkbox") return value ? "✓" : "–"
  if (field?.type === "date") return String(value).slice(0, 10).split("-").reverse().join("/")
  if (field?.type === "money") return value.toLocaleString(locale, { style: "currency", currency: field.currency || "EUR", minimumFractionDigits: 0, maximumFractionDigits: 2 })
  return typeof value === "number" ? value.toLocaleString(locale, { maximumFractionDigits: 2 }) : String(value)
}

/** The presentation to draw: this card's own change first, then what the chat asked, then what the person keeps, then the trade's. */
export const present = (show, ...wishes) => wishes.find((w) => show.includes(w)) ?? show[0]
export const nextOf = (show, now) => show[(show.indexOf(now) + 1) % show.length]

/** The badge of a view: rows that came with the theme are never shown as the person's. */
export function badgeOf({ data, at, failed }, ago, locale = "fr-FR") {
  const badge = (key, tone, label, detail = "") => ({ key, tone, label, detail, title: detail || label })
  const en = locale === "en-US"
  if (!data) return failed ? badge("offline", "error", en ? "Tables unavailable" : "Tables indisponibles") : badge("loading", "neutral", en ? "Reading…" : "Lecture…")
  if (data.status !== "ready") return badge("tables", "muted", data.status === "empty" ? (en ? "Empty Tables" : "Tables vides") : (en ? "Missing Tables" : "Tables absentes"))
  if (failed) return badge("stopped", "warn", en ? "Last read" : "Dernière lecture", ago)
  if (data.samples === data.rows) return badge("demo", "muted", en ? "Sample data" : "Données d’exemple", en ? "provided with the theme" : "fournies avec le thème")
  return badge("tables", "ok", en ? "Your Tables" : "Tes Tables", (en ? "read " : "lu ") + ago)
}
export const __test = { test }
