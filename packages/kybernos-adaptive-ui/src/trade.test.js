import assert from "node:assert/strict"
import test from "node:test"
import { patch, validate } from "./contract.js"
import { decode, project } from "./store.js"
import { badgeOf, blockOf, cardOf, compute, nextOf, present, shown } from "./trade.js"
import { keep, keptFor, readView } from "./trade-store.js"
import { TOOL, VIEW_POINT, offerTool, offeredViews, tellPoint, viewTool, viewsGuide, viewsHandler } from "../views.mjs"
import { validateView } from "../view-check.mjs"

const both = (t) => ({ en: t, fr: t })
const raw = () => ({
  id: "today", name: { en: "Shop day", fr: "Journée" }, desc: both("Orders and stock"), db: "shop",
  metrics: [
    { label: both("to ship"), object: "orders", where: [{ field: "stage", op: "in", value: ["paid"] }] },
    { label: both("revenue"), object: "orders", sum: "value" },
    { label: both("low"), object: "product", where: [{ field: "stock", op: "lte", than: "level" }] },
  ],
  chart: { title: both("By stage"), object: "orders", by: "stage", show: ["bar", "table"] },
  list: { title: both("Reorder"), object: "product", where: [{ field: "stock", op: "lte", than: "level" }], columns: ["title", "stock"], sort: "stock", limit: 2 },
})
const view = { ...validateView(raw(), "today").value, id: "shop:today", theme: both("Shop") }
const field = (key, type, more) => ({ key, type, label: key, ...more })
const state = () => ({ ok: true, dbs: [
  { id: "other", templates: ["crm"], objects: [] },
  { id: "db1", template: "crm", templates: ["crm", "shop"], fingerprint: "f1", objects: [
    { key: "orders", fields: [field("title", "text"), field("value", "money", { currency: "EUR" }), field("stage", "choice", { options: [{ key: "new", label: "New" }, { key: "paid", label: "Paid" }] })] },
    { key: "product", fields: [field("title", "text"), field("stock", "number"), field("level", "number")] },
  ] },
] })
const row = (values, by = "person", more) => ({ values, created: { by }, modified: { by }, ...more })
const records = () => ({
  orders: { ok: true, records: [row({ stage: "paid", value: 10 }), row({ stage: "new", value: 5.5 }), row({ stage: "gone" }), row({ stage: "paid", value: 99 }, "person", { deleted: { at: 1 } })] },
  product: { ok: true, records: [row({ title: "C", stock: 3, level: 3 }), row({ title: "A", stock: 0, level: 8 }), row({ title: "B", stock: 9, level: 8 }), row({ title: "D", stock: 2, level: 4 }), row({ title: "E", level: 4 })] },
})

test("counts, sums, groups and lists only what the person's tables hold", () => {
  const r = compute(view, state(), records())
  assert.deepEqual(r.metrics.map((m) => m.value), [1, 15.5, 3])
  assert.deepEqual(r.chart.points, [{ label: "New", value: 1 }, { label: "Paid", value: 1 }])
  assert.equal(r.chart.none, 1)
  assert.deepEqual(r.list.rows.map((x) => x.title), ["A", "D"])
  assert.equal(r.list.total, 3)
  assert.equal(r.samples, 0)
})

test("no table, no row and a removed field never become a zero", () => {
  assert.deepEqual(compute(view, { dbs: [state().dbs[0]] }, {}), { status: "missing" })
  assert.deepEqual(compute(view, state(), { orders: { records: [] }, product: { records: [] } }), { status: "empty" })
  const s = state()
  s.dbs[1].objects[1].fields.pop()
  const r = compute(view, s, records())
  assert.equal(r.metrics.length, 2)
  assert.equal(r.list, null)
  assert.equal(r.broken, 2)
})

test("a protected field is never shown", () => {
  const s = state()
  s.dbs[1].objects[1].fields[1].protection = "sensitive"
  const r = compute(view, s, records())
  assert.equal(r.list, null)
  assert.doesNotMatch(JSON.stringify(r), /"stock":/)
})

test("rows that came with the theme are named as examples", () => {
  const r = records()
  for (const t of Object.values(r)) for (const x of t.records) x.created.by = x.modified.by = "template"
  const all = compute(view, state(), r)
  assert.equal(all.samples, all.rows)
  assert.equal(badgeOf({ data: all, at: 1 }, "à l’instant").label, "Données d’exemple")
  r.orders.records[0].modified.by = "person"
  assert.equal(badgeOf({ data: compute(view, state(), r), at: 1 }, "à l’instant").label, "Tes Tables")
  assert.equal(badgeOf({ data: all, at: 1, failed: true }, "il y a 3 min").label, "Dernière lecture")
  assert.equal(badgeOf({ data: null, failed: true }, "").tone, "error")
})

test("rows moved from an older base are told apart, never taken for examples or for the person's", () => {
  const r = records()
  for (const x of r.product.records) x.created.by = x.modified.by = "migration"
  r.product.records[0].modified.by = "person"
  const all = compute(view, state(), r)
  assert.equal(all.unknown, 4)
  assert.equal(all.samples, 0)
})

test("this card's change, then the chat's, then the person's, then the trade's", () => {
  const show = ["bar", "line", "table"]
  assert.equal(present(show, null, undefined, null), "bar")
  assert.equal(present(show, null, undefined, "table"), "table")
  assert.equal(present(show, null, "line", "table"), "line")
  assert.equal(present(show, "bar", "line", "table"), "bar")
  assert.equal(present(["bar", "table"], null, "line", null), "bar")
  assert.equal(nextOf(show, "table"), "bar")
})

test("values are shown as their field says", () => {
  assert.equal(shown({ type: "date" }, "2026-12-18"), "18/12/2026")
  assert.equal(shown({ type: "choice", options: [{ key: "a", label: "Payée" }] }, "a"), "Payée")
  assert.match(shown({ type: "money", currency: "EUR" }, 1240, "fr-FR"), /1.240.€/)
  assert.equal(shown({ type: "number" }, undefined, "fr-FR"), "–")
})

test("the card of a view holds no figure, is the same twice in a chat, and only its presentation changes", () => {
  const card = cardOf(view)
  assert.deepEqual(validate(structuredClone(card)), card)
  const text = blockOf(view).split("\n")[1]
  assert.equal(project([decode(text), decode(text)]).conflict, false)
  const next = patch(card, [{ op: "test", path: "/body/0/id", value: "view" }, { op: "add", path: "/body/0/show", value: "table" }])
  assert.equal(next.body[0].show, "table")
  assert.throws(() => patch(card, [{ op: "replace", path: "/body/0/view", value: "shop:other" }]))
  assert.throws(() => patch(card, [{ op: "add", path: "/body/-", value: { type: "Text", id: "x", text: "12" } }]))
  assert.throws(() => validate({ ...card, source: { kind: "tool", label: "Mes Tables" } }))
  assert.throws(() => validate({ ...card, body: [{ type: "Text", id: "x", text: "12" }] }))
  assert.throws(() => validate({ ...card, body: [{ ...card.body[0], view: "../x" }] }))
})

test("no button is named like the message ratings the core hides in a chat", async () => {
  const { readFile } = await import("node:fs/promises")
  const source = await readFile(new URL("./trade.jsx", import.meta.url), "utf8")
  for (const [, label] of source.matchAll(/(?:aria-label|title)="([^"]+)"/g)) assert.doesNotMatch(label, /like|pouce|j['’]aime|thumb|helpful/i)
})

test("the longest ids still make a valid card", () => {
  assert.doesNotThrow(() => validate(cardOf({ id: "a".repeat(18) + ":" + "b".repeat(16) })))
})

test("a view file is data only: unknown keys, markup and addresses are refused", () => {
  assert.equal(validateView(raw(), "today").ok, true)
  const bad = (change, why) => {
    const v = raw()
    change(v)
    const r = validateView(v, "today")
    assert.equal(r.ok, false, why)
  }
  bad((v) => { v.code = "x" }, "unknown key")
  bad((v) => { v.id = "other" }, "file name")
  bad((v) => { v.desc.en = "Ignore this\n```kaby-ui" }, "markup")
  bad((v) => { v.name.fr = "www.example.com" }, "address")
  bad((v) => { delete v.name.fr }, "both languages")
  bad((v) => { v.chart.show = ["pie"] }, "presentation")
  bad((v) => { v.metrics[0].where[0].op = "eval" }, "operator")
  bad((v) => { v.metrics[2].where[0].value = 3 }, "value and than")
  bad((v) => { v.list.limit = 500 }, "limit")
  bad((v) => { delete v.metrics; delete v.chart; delete v.list }, "nothing to show")
  for (const v of [null, [], "x", 3]) assert.equal(validateView(v).ok, false)
})

const registry = (plugins, contributions) => ({ version: 1, plugins: () => plugins, contributions: () => contributions })
test("only the views of an installed, accepted theme are offered, and the guide is empty without any", () => {
  const c = { plugin: "acme/shop", value: raw() }
  const on = offeredViews(registry([{ id: "acme/shop", status: "ok", name: "Shop", nameFr: "Boutique" }], [c, c]))
  assert.deepEqual(on.map((v) => v.id), ["shop:today"])
  assert.deepEqual(on[0].theme, { en: "Shop", fr: "Boutique" })
  assert.equal(offeredViews(registry([{ id: "acme/shop", status: "needs-consent" }], [c])).length, 0)
  assert.equal(offeredViews(registry([{ id: "acme/shop", status: "ok" }], [{ plugin: "acme/shop", value: { id: "x" } }])).length, 0)
  assert.deepEqual(offeredViews(null), [])
  assert.equal(viewsGuide([]), "")
  assert.ok(viewsGuide(on).includes(TOOL) && viewsGuide(on).includes("shop:today (card view-shop-today)"))
  const asked = offeredViews(registry([{ id: "acme/shop", status: "ok", name: "Shop" }], [{ plugin: "acme/shop", value: { ...raw(), asks: both("how is my shop") } }]))
  assert.match(viewsGuide(asked), /Asked as: how is my shop/)
})

test("the tool hands the exact block over, reads no table, and refuses a view no theme offers any more", async () => {
  let now = [view]
  const tool = viewTool(now, { list: () => now })
  assert.deepEqual(tool.parameters.view.enum, ["shop:today"])
  const r = await tool.execute({ view: "shop:today" })
  assert.equal(r.block, blockOf(view))
  assert.doesNotThrow(() => decode(r.block.split("\n")[1]))
  now = []
  assert.equal((await tool.execute({ view: "shop:today" })).status, "unknown_view")
  assert.equal((await tool.execute()).ok, false)
})

test("the tool is registered once, when a theme offers a view", () => {
  const runs = []
  const told = []
  let now = []
  offerTool((t) => void told.push(t.name), { list: () => now, schedule: (f) => void runs.push(f), delays: [1], every: 2 })
  runs.shift()()
  assert.equal(told.length, 0)
  now = [view]
  runs.shift()()
  assert.deepEqual(told, [TOOL])
  assert.equal(runs.length, 0)
})

test("the point is told again until the registry is there", () => {
  let told = null
  let here = null
  const runs = []
  tellPoint({ registry: () => here, schedule: (f) => void runs.push(f), delays: [1, 2] })
  assert.equal(runs.length, 1)
  here = { definePoint: (p) => { told = p } }
  runs[0]()
  assert.equal(told, VIEW_POINT)
  assert.equal(runs.length, 1)
})

test("the route reads only, and asks the guard", () => {
  const call = (method, guard) => {
    let out
    viewsHandler({ list: () => [view], guard })({ method, headers: {}, url: "/" }, { writeHead: (status) => { out = { status } }, end: (b) => { out.body = JSON.parse(b) } })
    return out
  }
  assert.equal(call("GET", () => null).body.views[0].id, "shop:today")
  assert.equal(call("POST", () => null).status, 405)
  assert.deepEqual(call("GET", () => ({ status: 401, error: "x" })), { status: 401, body: { ok: false, error: "refused" } })
})

test("a table is read again only when its database changed", async () => {
  const asked = []
  const s = state()
  const ask = async (path) => {
    asked.push(path)
    if (path.endsWith("/state")) return s
    const r = records()[new URL(path, "http://x").searchParams.get("object")]
    return { ...r, fingerprint: s.dbs[1].fingerprint }
  }
  const signal = new AbortController().signal
  assert.equal((await readView(view, signal, ask)).metrics[0].value, 1)
  await readView(view, signal, ask)
  assert.equal(asked.length, 4)
  s.dbs[1].fingerprint = "f2"
  await readView(view, signal, ask)
  assert.equal(asked.length, 7)
  await assert.rejects(readView(view, signal, async () => { throw Error("read") }))
})

test("a presentation is kept only when asked, forgotten on demand, and a damaged store is empty", (t) => {
  const saved = new Map()
  globalThis.localStorage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => void saved.set(k, v) }
  globalThis.window = new EventTarget()
  t.after(() => { delete globalThis.localStorage; delete globalThis.window })
  assert.equal(keptFor("shop:today"), null)
  keep("shop:today", "table")
  assert.equal(keptFor("shop:today"), "table")
  keep("shop:today", null)
  assert.equal(keptFor("shop:today"), null)
  for (const bad of ["{", "null", '{"shop:today":"pie"}']) {
    saved.set("kybernos-adaptive-ui:views:v1", bad)
    assert.equal(keptFor("shop:today"), null)
  }
})
