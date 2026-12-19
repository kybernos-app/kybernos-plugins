// An App: a few pages over the person's own Tables, made of the same recipes as the widgets. Kaby writes no code: it says which page reads what, and the page you see is drawn
// from that. Pure: no React, no request, no clock.
import { compute, findDb, nextStep } from "./trade.js"

export const appId = /^app:a[0-9a-f]{8}$/
export const KINDS = ["home", "board", "gallery", "form"]
export const FIELD_TYPES = ["text", "longtext", "email", "phone", "url", "number", "date", "choice", "checkbox"]
const COLUMN = 40
const SHELF = 120

const list = (v) => (Array.isArray(v) ? v : [])

/** The one card of an App in a chat. */
export const appCardOf = (app) => ({
  type: "KabyCard",
  version: "0.9",
  source: { kind: "tables", label: "Tes Tables" },
  id: app.id.replace(":", "-"),
  revision: 0,
  body: [{ type: "App", id: "app", app: app.id }],
})
export const appBlockOf = (app) => ["```kaby-ui", JSON.stringify(appCardOf(app)), "```"].join("\n")

/** The tables a page reads, the ones of its widgets included. */
export const tablesOf = (page) =>
  [...new Set(page.kind === "home" ? page.widgets.flatMap((w) => [...list(w.view.metrics), w.view.chart, w.view.list].filter(Boolean).map((p) => p.object)) : [page.object, page.items?.object].filter(Boolean))]

/** The pages on screen: the ones of the App, or the ones of the change being tried. */
export const pagesOf = (app) => app.next ?? app.pages
/** What a change being tried adds or alters: the ids of the pages, and for a home page the places of its new widgets. */
export function changesOf(app) {
  const out = new Map()
  for (const page of list(app.next)) {
    const before = app.pages.find((p) => p.id === page.id)
    if (JSON.stringify(before) === JSON.stringify(page)) continue
    const old = before?.kind === "home" ? before.widgets.map((w) => JSON.stringify(w)) : []
    out.set(page.id, page.kind === "home" && before ? page.widgets.flatMap((w, i) => (old.includes(JSON.stringify(w)) ? [] : [i])) : [])
  }
  return out
}
/** What its buttons change, as one text: the same text, the same yes. */
export const boardKey = (page) => JSON.stringify([page.object, page.by, page.steps])

const rowsOf = (records, object) => list(records[object]?.records).filter((r) => r && !r.deleted && r.values)
/** Where a file of a row is on this computer. */
const fileHere = (db, q) => "/kybernos-db/file?" + new URLSearchParams({ db, ...q })
/** The pictures a row holds in one field, at most three, each with its address. */
export const picturesOf = (db, object, row, field, fileUrl = fileHere) =>
  list(field && row.values[field]).filter((f) => /^image\/(png|jpeg|webp|gif|avif)$/.test(f?.type)).slice(0, 3)
    .map((f) => ({ name: String(f.name ?? ""), url: fileUrl(db.id, { object, id: row.id, field, hash: f.hash }) }))

/** One page with its rows: `{ status: "missing", what }`, or `{ status: "ready", … }` with what its kind draws. */
export function readPage(page, base, state, records, fileUrl) {
  const db = findDb(state, undefined, base)
  if (!db) return { status: "missing", what: "" }
  if (page.kind === "home") return { status: "ready", widgets: page.widgets.map((w) => compute({ ...w.view, base }, state, records)) }
  const table = (p, keys) => {
    const object = list(db.objects).find((o) => o.key === p.object)
    const fields = keys.map((k) => p[k] && list(object?.fields).find((f) => f.key === p[k]))
    const gone = !object || keys.some((k, i) => p[k] && !fields[i])
    return gone ? null : { label: object.label, fields: Object.fromEntries(keys.map((k, i) => [k, fields[i] || null])) }
  }
  const t = table(page, ["title", "by", "amount", "picture", "note"])
  if (!t) return { status: "missing", what: page.object }
  const cards = (p, fields) => rowsOf(records, p.object).map((r) => ({
    id: r.id, row: r.values, title: r.values[p.title], note: p.note && r.values[p.note], amount: typeof r.values[p.amount] === "number" ? r.values[p.amount] : null,
    pictures: picturesOf(db, p.object, r, p.picture, fileUrl), fields,
  }))
  const total = (rows) => rows.reduce((n, r) => n + (r.amount ?? 0), 0)
  if (page.kind === "board") {
    const moves = { db: db.id, object: page.object, by: t.fields.by, steps: page.steps }
    const all = cards(page, t.fields).reverse()
    const steps = page.steps.map((k) => {
      const rows = all.filter((r) => r.row[page.by] === k)
      return { key: k, label: list(t.fields.by.options).find((o) => o.key === k)?.label ?? k, count: rows.length, total: total(rows), rows: rows.slice(0, COLUMN).map((r) => ({ ...r, next: nextStep(moves, r.row) })) }
    })
    return { status: "ready", table: t, moves, steps, count: steps.reduce((n, s) => n + s.count, 0), total: steps.reduce((n, s) => n + s.total, 0) }
  }
  if (page.kind === "gallery") {
    const rows = cards(page, t.fields)
    return { status: "ready", table: t, rows: rows.slice(0, SHELF), count: rows.length }
  }
  const object = db.objects.find((o) => o.key === page.object)
  const fields = page.fields.map((k) => object.fields.find((f) => f.key === k))
  const items = page.items && table(page.items, ["title", "amount", "picture"])
  if (fields.some((f) => !f) || (page.items && !items)) return { status: "missing", what: page.object }
  return {
    status: "ready", table: t, fields,
    items: items ? cards(page.items, items.fields).filter((r) => r.title).slice(0, 60) : null,
    received: rowsOf(records, page.object).length,
  }
}

/** What the page for clients is drawn from (the team space's lib/client-page.mjs), from a form page that was read. */
export const clientModel = (app, page, read) => ({
  name: page.shop || app.name, title: page.name, intro: page.intro, lang: page.lang, color: page.color, fields: read.fields.map((f) => ({ key: f.key, type: f.type, label: page.labels[f.key] ?? f.label, required: f.required === true, options: list(f.options).map((o) => ({ key: o.key, label: o.label })) })),
  items: read.items && read.items.map((i) => ({ id: i.id, title: String(i.title), amount: i.amount, picture: i.pictures[0]?.url ?? null })), currency: read.items?.[0]?.fields.amount?.currency ?? "",
})

/** What the App reads and changes, for the person to read before they press « Create app ». */
export function reach(pages, db) {
  const label = (k) => list(db?.objects).find((o) => o.key === k)?.label ?? k
  const field = (p) => list(list(db?.objects).find((o) => o.key === p.object)?.fields).find((f) => f.key === p.by)?.label ?? p.by
  const boards = pages.filter((p) => p.kind === "board")
  const forms = pages.filter((p) => p.kind === "form")
  return {
    reads: [...new Set(pages.flatMap((p) => (p.kind === "form" ? [p.items?.object].filter(Boolean) : tablesOf(p))))].map(label),
    moves: [...new Set(boards.map((p) => `« ${field(p)} » dans ${label(p.object)}`))],
    adds: [...new Set(forms.map((p) => label(p.object)))],
  }
}
