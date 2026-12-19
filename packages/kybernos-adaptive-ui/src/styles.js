// The ten styles of a widget: from what `compute` found to a « face », the words and the shares ready to draw. One file for every screen: the card in the page, the panel
// and the desktop of the Mac, the phones. Pure: no React, no request, no clock. A face holds nothing its size does not show.
import { SIZES, shown } from "./trade.js"

const word = (v) => (v !== null && typeof v === "object" ? String(v.fr ?? v.en ?? "") : String(v ?? ""))
const locale = "fr-FR" // the cards speak French, like the rest of this module
/** A figure of a widget: no cents from 1,000 up, millions in short. A figure cut by the edge of a card would be a wrong one. */
export function said(field, v) {
  const size = Math.abs(v)
  if (size < 1000) return field ? shown(field, v, locale) : v.toLocaleString(locale, { maximumFractionDigits: 2 })
  const money = field?.type === "money" && field.currency ? { style: "currency", currency: field.currency, minimumFractionDigits: 0 } : {}
  return v.toLocaleString(locale, { ...money, maximumFractionDigits: size < 1e6 ? 0 : 1, ...(size >= 1e6 && { notation: "compact" }) })
}
const sum = (points) => points.reduce((n, p) => n + p.value, 0)

/** Where a list keeps what a style needs. */
const col = (list, types) => list?.columns.find((c) => types.includes(c.type))
const choice = (list) => col(list, ["choice"])
const date = (list) => col(list, ["date"])

/** `needs` is what Kaby reads; `fits` says whether what was read can be drawn that way. The order is the one the person sees. */
export const STYLES = {
  number: { fr: "Grand chiffre", use: "one result at a glance", needs: "numbers (the first one is the big one)", fits: (d) => d.metrics.length > 0 || !!d.chart || !!d.list },
  ring: { fr: "Anneau", use: "progress towards a whole", needs: "two numbers: the part, then the whole it belongs to", fits: (d) => d.metrics.length > 1 && d.metrics[1].value > 0 && d.metrics[0].value >= 0 && d.metrics[0].value <= d.metrics[1].value },
  curve: { fr: "Courbe", use: "an evolution over time", needs: "a chart by a date field, with every", fits: (d) => !!d.chart?.every },
  split: { fr: "Répartition", use: "what a total is made of", needs: "a chart by a choice or text field", fits: (d) => !!d.chart && !d.chart.every && sum(d.chart.points) > 0 && d.chart.points.every((p) => p.value >= 0) },
  ranking: { fr: "Classement", use: "the best or the most", needs: "a chart by a choice or text field", fits: (d) => !!d.chart && !d.chart.every && d.chart.points.every((p) => p.value >= 0) },
  list: { fr: "Liste", use: "people or files to follow", needs: "a list, its first column a name", fits: (d) => !!d.list },
  steps: { fr: "Étapes", use: "where one order, quote or parcel stands", needs: "a list with a name and a choice field; its first row is the one shown; steps gives the options in order", fits: (d) => !!d.list && (choice(d.list)?.options?.length ?? 0) > 1 },
  agenda: { fr: "Agenda", use: "what comes next", needs: "a list with a name and a date field, sorted by that date", fits: (d) => !!d.list?.coming },
  activity: { fr: "Activité", use: "the busy and the quiet days of this month", needs: "a chart by a date field, every day", fits: (d) => !!d.chart?.month },
  board: { fr: "Tableau de bord", use: "two to four figures side by side", needs: "2 to 4 numbers", fits: (d) => d.metrics.length > 1 },
}
export const STYLE_NAMES = Object.keys(STYLES)
/** The styles that can draw what was read. */
export const fitting = (data) => (data?.status === "ready" ? STYLE_NAMES.filter((s) => STYLES[s].fits(data)) : [])

/** The same question before any row is read, for Kaby's recipe. `types` gives the type of a field and its options. */
export function suits(style, view, fieldOf) {
  const columns = (view.list?.columns ?? []).map((c) => fieldOf(view.list.object, c))
  const every = view.chart?.every
  return {
    number: true, ring: view.metrics?.length > 1, board: view.metrics?.length > 1, curve: !!every, activity: every === "day",
    split: !!view.chart && !every, ranking: !!view.chart && !every, list: !!view.list, steps: columns.some((c) => c?.type === "choice"), agenda: columns.some((c) => c?.type === "date"),
  }[style] === true
}
/** The style of a widget nobody chose one for: the one that says most of what it holds. */
export function usual(view, fieldOf) {
  const order = view.chart?.every ? ["curve"] : view.chart ? ["ranking"] : view.list ? ["agenda", "list"] : ["board", "number"]
  return order.find((s) => suits(s, view, fieldOf))
}

const initials = (name) => {
  const w = name.match(/\p{L}[\p{L}\p{M}]*/gu) ?? name.match(/\p{N}+/gu) ?? []
  return w.slice(0, 2).map((x) => x[0]).join("").toUpperCase()
}
const tint = (name) => [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 997, 7) % 4
const day = (iso) => new Date(iso + "T12:00:00Z")
const dated = (iso, o) => day(iso).toLocaleDateString(locale, { ...o, timeZone: "UTC" })

const WINDOW = { day: "7 jours", week: "8 semaines", month: "6 mois" }
function trendOf(chart) {
  if (!chart?.every || chart.every !== "day" || !(chart.before > 0)) return null // a week or a month still running is never compared with a whole one
  const now = sum(chart.points)
  const gap = now - chart.before
  const pct = Math.round((gap / chart.before) * 100)
  return { text: (pct > 0 ? "+" : pct < 0 ? "−" : "") + Math.abs(pct) + " %", good: gap === 0 ? null : gap > 0 !== (chart.better === "less"), note: gap === 0 ? "comme les 7 jours d’avant" : `${said(chart.field, Math.abs(gap))} de ${gap > 0 ? "plus" : "moins"} que les 7 jours d’avant` }
}

const MEETING = /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com|meet\.jit\.si|webex\.com)$/
/** The one button of a widget: the web address the table holds for the row it is about. A page, over https, and nothing else. */
function goOf(list, row) {
  const raw = row?.[col(list, ["url"])?.key]
  if (typeof raw !== "string" || raw.length > 1500) return {}
  try {
    const u = new URL(raw.trim())
    return u.protocol === "https:" && !u.username && !u.password ? { go: { text: MEETING.test(u.hostname) ? "Rejoindre" : "Ouvrir", url: u.href } } : {}
  } catch {
    return {}
  }
}

/** `skip` is the column the style draws in its own way; a web address is a button or nothing, never words. */
function rowsOf(list, skip) {
  const { columns } = list
  const name = columns.find((c) => c.type === "text") ?? columns.find((c) => c !== skip) ?? columns[0]
  const figures = columns.filter((c) => c !== name && ["money", "number"].includes(c.type))
  // The figure the rows are sorted by is the one the list is about (a low stock, not its threshold); the others carry their name.
  const right = figures.find((c) => c.key === list.sort) ?? figures.at(-1)
  const rest = columns.filter((c) => c !== name && c !== right && c !== skip && c.type !== "url")
  return list.rows.map((r) => {
    const label = shown(name, r[name.key], locale)
    return { name: label, initials: initials(label), tint: tint(label), note: rest.filter((c) => r[c.key] !== undefined && r[c.key] !== null && r[c.key] !== "").map((c) => (c.type === "number" ? `${c.label} : ` : "") + shown(c, r[c.key], locale)).join(" · "), text: right && typeof r[right.key] === "number" ? said(right, r[right.key]) : "" }
  })
}

const ROOM = { small: { rows: 3, bars: 3, stats: 0 }, medium: { rows: 2, bars: 3, stats: 3 }, large: { rows: 6, bars: 6, stats: 3 } }

/**
 * The face of a widget, or null when its style cannot draw what was read (the caller then shows the widget in full).
 * Without a size it holds what the largest one shows: the page arranges it itself when the card is resized.
 */
export function faceOf(data, { style, title, size } = {}) {
  if (data?.status !== "ready" || !STYLES[style]?.fits(data)) return null
  const room = ROOM[SIZES.includes(size) ? size : "large"]
  const { metrics, chart, list, today } = data
  const face = { v: 1, style, title: word(title), foot: "" }
  const figure = (m) => ({ text: said(m.field, m.value), label: word(m.label) })
  const stats = (all) => (room.stats ? all.slice(0, room.stats).map(figure) : [])
  const total = () => ({ text: said(chart.field, sum(chart.points)), label: word(chart.title) })

  if (style === "number") {
    const main = metrics[0] ? figure(metrics[0]) : chart ? total() : { text: said(null, list.total), label: word(list.title) }
    return { ...face, main, trend: metrics[0] ? null : trendOf(chart), stats: stats(metrics.slice(1)), foot: !metrics[0] && chart?.every ? WINDOW[chart.every] : "" }
  }
  if (style === "ring") {
    const [part, whole] = metrics
    const left = whole.value - part.value
    return { ...face, main: figure(part), share: part.value / whole.value, note: left > 0 ? `reste ${said(whole.field, left)}` : "tout y est", of: `sur ${said(whole.field, whole.value)}`, stats: [], foot: "" }
  }
  if (style === "board") return { ...face, stats: metrics.slice(0, size === "small" ? 2 : 4).map(figure) }
  if (style === "curve") {
    const top = chart.points.reduce((best, p, i, all) => (p.value > all[best].value ? i : best), 0)
    return { ...face, main: total(), trend: trendOf(chart), points: chart.points.map((p) => ({ label: p.label, name: p.name, value: p.value, text: said(chart.field, p.value) })), top: chart.points[top].value > 0 ? top : null, stats: size === "medium" ? [] : stats(metrics), foot: WINDOW[chart.every] }
  }
  if (style === "split" || style === "ranking") {
    const all = sum(chart.points)
    const sorted = chart.points.filter((p) => p.value > 0).map((p) => ({ ...p, rest: p.label === "Autres" })).sort((a, b) => a.rest - b.rest || b.value - a.value)
    const pct = (v) => (all > 0 ? Math.round((v / all) * 100) : 0)
    const line = (p) => ({ label: p.label, text: said(chart.field, p.value), percent: pct(p.value) + " %", share: p.value / (style === "split" ? all : sorted[0].value) })
    if (style === "ranking") return { ...face, parts: sorted.filter((p) => !p.rest).slice(0, room.bars).map(line) }
    const rest = sorted.slice(3)
    const parts = rest.length > 1 ? [...sorted.slice(0, 3), { label: "Autres", value: sum(rest) }] : sorted
    return { ...face, main: total(), parts: parts.map(line) }
  }
  if (style === "activity") {
    const { month } = chart
    const most = Math.max(...month.values)
    return {
      ...face, main: { text: said(chart.field, month.values.reduce((a, b) => a + b, 0)), label: word(chart.title) }, month: dated(month.first, { month: "long" }),
      // 0 nothing, then three shades: by thirds of the busiest day. A day still to come is null.
      days: month.values.map((v, i) => (i >= month.today ? null : v <= 0 || most <= 0 ? 0 : Math.ceil((v / most) * 3))), offset: (day(month.first).getUTCDay() + 6) % 7, foot: "jusqu’au " + month.today,
    }
  }
  if (style === "list") return { ...face, rows: rowsOf(list).slice(0, room.rows), total: list.total }
  if (style === "steps") {
    const field = choice(list)
    const steps = (list.steps ?? field.options.map((o) => o.key)).map((k) => field.options.find((o) => o.key === k)).filter(Boolean).slice(0, 5)
    const first = list.rows[0]
    const at = first ? steps.findIndex((o) => o.key === first[field.key]) : -1
    const [head] = rowsOf(list, field)
    return { ...face, ...goOf(list, first), rows: head ? [head] : [], state: first ? shown(field, first[field.key], locale) : "", steps: at < 0 ? [] : steps.map((o, i) => ({ label: word(o.label), state: i < at ? "done" : i === at ? "now" : "next" })), total: list.total }
  }
  const when = date(list)
  const rows = rowsOf({ ...list, rows: list.coming.rows }, when)
  const coming = list.coming.rows.map((r, i) => ({ ...rows[i], date: r[when.key].slice(0, 10) }))
  const gap = (d) => Math.round((day(d) - day(today)) / 864e5)
  const told = (d) => (gap(d) === 0 ? "aujourd’hui" : gap(d) === 1 ? "demain" : dated(d, { weekday: "long", day: "numeric", month: "long" }))
  const about = (r) => [told(r.date), r.note, r.text].filter(Boolean).join(" · ")
  return { ...face, ...goOf(list, list.coming.rows[0]), day: coming[0] ? { number: String(Number(coming[0].date.slice(8, 10))), name: dated(coming[0].date, { weekday: "short" }) } : null, rows: coming.slice(0, size === "small" ? 1 : room.rows).map((r) => ({ name: r.name, note: about(r) })), total: list.coming.total }
}
