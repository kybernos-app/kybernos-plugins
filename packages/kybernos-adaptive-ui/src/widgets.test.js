import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { validate } from "./contract.js"
import { bare, check, report } from "./experience.js"
import { decode } from "./store.js"
import { compute, sized } from "./trade.js"
import { empty, record, setConsent } from "./usage.js"
import { MAKE, MAX, makeTool, openWidgets, recipeOf, widgetsGuide } from "../widgets.mjs"

const BASE = "01JAAAAAAAAAAAAAAAAAAAAAAA"
const f = (key, type, label, more) => ({ key, type, label, protection: "normal", ...more })
const fields = [
  f("title", "text", "Devis"), f("client", "text", "Client"), f("sent", "date", "Envoyé le"), f("total", "money", "Montant", { currency: "EUR" }),
  f("state", "choice", "État", { options: [{ key: "wait", label: "En attente" }, { key: "won", label: "Signé" }] }),
  f("phone", "text", "Téléphone", { protection: "sensitive" }),
]
const shape = [{ id: BASE, name: "Atelier", objects: [{ key: "quote", label: "Devis", fields }] }]
const ask = () => ({
  title: "Devis sans réponse",
  numbers: [{ label: "en attente depuis plus de 7 jours", table: "quote", where: [{ field: "state", op: "in", value: ["wait"] }, { field: "sent", op: "older_than", value: 7 }] }],
  chart: { table: "Devis", by: "Client", sum: "total", show: "table" },
  list: { table: "quote", columns: ["title", "sent"], sort: "sent", limit: 2 },
})
const row = (values) => ({ values, created: { by: "person" }, modified: { by: "person" } })
const rows = [
  row({ title: "D1", client: "Moreau", sent: "2026-12-01", total: 100, state: "wait" }),
  row({ title: "D2", client: "Durand", sent: "2026-12-11", total: 50, state: "wait" }),
  row({ title: "D3", client: "Moreau", sent: "2026-11-20", total: 30, state: "won" }),
  row({ title: "D4", client: "", total: 5, state: "wait" }),
]
const state = { today: "2026-12-18", dbs: [{ id: BASE, fingerprint: "a", objects: [{ key: "quote", fields }] }] }
const home = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "widgets-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return { dir, file: () => join(dir, "a", "widgets.json") }
}
const made = () => recipeOf(ask(), shape)

test("what Kaby says becomes a recipe over the real tables, by key or by label", () => {
  const r = made()
  assert.equal(r.ok, true, JSON.stringify(r))
  assert.equal(r.base, BASE)
  assert.equal(r.size, "large")
  assert.equal(r.view.chart.by, "client")
  assert.deepEqual(r.view.chart.show, ["table", "bar", "line"])
  assert.deepEqual(recipeOf({ ...ask(), numbers: [{ label: "x", table: "quote", where: [{ field: "state", op: "in", value: "En attente" }] }] }, shape).view.metrics[0].where[0].value, ["wait"])
})

test("a recipe that does not fit the tables says what to fix, with the keys that exist", () => {
  const bad = (change) => {
    const a = ask()
    change(a)
    const r = recipeOf(a, shape)
    assert.equal(r.ok, false)
    return r.errors.join("\n")
  }
  assert.match(bad((a) => { a.chart.by = "nope" }), /no field "nope".*title, client/)
  assert.match(bad((a) => { a.list.columns = ["phone"] }), /protected/)
  assert.match(bad((a) => { a.chart.sum = "title" }), /number or money/)
  assert.match(bad((a) => { a.numbers[0].where[0].value = ["lost"] }), /wait, won/)
  assert.match(bad((a) => { a.numbers[0].where[1].value = "soon" }), /number of days/)
  assert.match(bad((a) => { a.numbers[0].where[1].op = "eval" }), /./)
  assert.match(bad((a) => { a.chart.table = "other" }), /no table/)
  assert.match(bad((a) => { a.title = "<>" }), /title/)
  for (const a of [null, {}, { title: "x" }, { title: "x", chart: "y" }]) assert.equal(recipeOf(a, shape).ok, false)
  assert.match(recipeOf(ask(), [...shape.map((d) => ({ ...d, objects: [] })), { id: "B", name: "B", objects: [] }]).errors[0], /no database/)
})

test("days against today, sums by a text field, and a row without a date never counts", () => {
  const { view, base } = made()
  const data = compute({ ...view, base }, state, { quote: { records: rows } })
  assert.equal(data.metrics[0].value, 1)
  assert.deepEqual(data.chart.points, [{ label: "Moreau", value: 130 }, { label: "Durand", value: 50 }])
  assert.equal(data.chart.none, 1)
  assert.equal(data.chart.field.type, "money")
  const days = (op, value) => compute({ ...view, base, metrics: [{ label: {}, object: "quote", where: [{ field: "sent", op, value }] }] }, state, { quote: { records: rows } }).metrics[0].value
  assert.equal(days("within_last", 7), 1)
  assert.equal(days("older_than", 6), 3)
  assert.equal(days("within_next", 3), 0)
  assert.deepEqual(compute({ ...view, base: "01JBBBBBBBBBBBBBBBBBBBBBBB" }, state, {}), { status: "missing" })
})

test("a long text chart keeps eight bars and adds the others up", () => {
  const { view, base } = made()
  const many = Array.from({ length: 12 }, (_, i) => row({ client: "C" + i, total: i + 1 }))
  const { points } = compute({ ...view, base }, state, { quote: { records: many } }).chart
  assert.equal(points.length, 9)
  assert.deepEqual(points.at(-1), { label: "Autres", value: 10 })
})

test("small keeps one true figure, medium the figures and the drawing", () => {
  const { view, base } = made()
  const data = compute({ ...view, base }, state, { quote: { records: rows } })
  const small = sized(data, "small")
  assert.deepEqual([small.metrics.length, small.chart, small.list], [1, null, null])
  assert.equal(sized({ ...data, metrics: [] }, "small").metrics[0].value, 180)
  assert.equal(sized({ ...data, metrics: [], chart: null }, "small").metrics[0].value, 4)
  assert.equal(sized(data, "medium").list, null)
  assert.equal(sized({ ...data, chart: null }, "medium").list.rows.length, 2)
  assert.equal(sized(data, "large"), data)
  assert.deepEqual(sized({ status: "empty" }, "small"), { status: "empty" })
})

test("a widget is kept, changed, resized and removed on this computer, in a file only the person reads", (t) => {
  const { file, dir } = home(t)
  const widgets = openWidgets({ file })
  assert.deepEqual(widgets.list(), [])
  const w = widgets.save(made())
  assert.equal(w.kept, false)
  assert.equal(widgets.act({ id: w.id, op: "keep" }), null)
  assert.equal(widgets.act({ id: w.id, op: "look", size: "small", show: "line" }), null)
  const again = widgets.save({ ...made(), id: w.id, size: "medium" })
  assert.deepEqual([again.id, again.kept, again.size], [w.id, true, "medium"])
  assert.equal(widgets.list().length, 1)
  assert.equal(statSync(file()).mode & 0o777, 0o600)
  assert.doesNotMatch(readFileSync(file(), "utf8"), /Moreau/)
  for (const bad of [{ id: w.id, op: "look" }, { id: w.id, op: "drop" }, { id: w.id, op: "look", size: "huge" }]) assert.equal(widgets.act(bad), "bad_request")
  assert.equal(widgets.act({ id: "mine:w00000000", op: "keep" }), "unknown_widget")
  assert.equal(widgets.act({ id: w.id, op: "remove" }), null)
  assert.equal(widgets.list()[0].kept, false)
  writeFileSync(file(), "{broken")
  assert.deepEqual(widgets.list(), [])
  assert.ok(readdirSync(join(dir, "a")).some((n) => n.includes("damaged")), "a damaged file is put aside, never written over")
})

test("old drafts go, kept widgets stay, and there is a limit to what is kept", (t) => {
  const { file } = home(t)
  let at = 0
  const widgets = openWidgets({ file, now: () => ++at })
  const first = widgets.save(made())
  widgets.act({ id: first.id, op: "keep" })
  for (let i = 0; i < MAX.drafts + 5; i++) widgets.save(made())
  assert.equal(widgets.list().length, MAX.drafts + 1)
  assert.ok(widgets.list().some((v) => v.id === first.id))
  for (let i = 1; i < MAX.kept; i++) assert.equal(widgets.act({ id: widgets.save(made()).id, op: "keep" }), null)
  assert.equal(widgets.act({ id: widgets.save(made()).id, op: "keep" }), "full")
})

test("the tool makes, shows again and changes a widget, and never says a figure", async (t) => {
  const widgets = openWidgets({ file: home(t).file })
  const tool = makeTool({ widgets, shape: () => shape })
  const r = await tool.execute(ask())
  assert.equal(r.status, "ready")
  const card = decode(r.block.split("\n")[1])
  assert.doesNotThrow(() => validate(card))
  assert.equal(card.body[0].view, r.id)
  assert.equal((await tool.execute({ id: r.id })).block, r.block)
  const changed = await tool.execute({ id: r.id, list: { table: "quote", columns: ["title"] } })
  assert.equal(changed.id, r.id)
  assert.equal(widgets.list()[0].name.fr, "Devis sans réponse")
  assert.equal(widgets.list()[0].chart, undefined)
  assert.equal((await tool.execute({ id: "mine:w00000000" })).status, "unknown_widget")
  assert.equal((await tool.execute({ title: "x" })).status, "to_fix")
  assert.equal((await tool.execute()).ok, false)
})

test("the tool uses only the schema words DSH's engine accepts, or it is never registered", () => {
  const walk = (node) => {
    assert.equal(node.required, undefined)
    if (node.type === "object") {
      assert.equal(node.additionalProperties, false)
      Object.values(node.properties).forEach(walk)
    }
    if (node.items) walk(node.items)
  }
  Object.values(makeTool({ widgets: {}, shape: () => shape }).parameters).forEach(walk)
})

test("no table, no word about widgets; the kept ones are named", () => {
  assert.equal(widgetsGuide([], []), "")
  const text = widgetsGuide(shape, [{ id: "mine:w1", kept: true, name: { fr: "Devis" } }, { id: "mine:w2", kept: false, name: { fr: "Brouillon" } }])
  assert.ok(text.includes(MAKE) && text.includes("mine:w1: Devis"))
  assert.doesNotMatch(text, /Brouillon/)
})

test("what would be shared holds no word of the person: no title, table, field, option, number or row", () => {
  const { view, base, size } = made()
  const own = { ...view, id: "mine:w1a2b3c4", base, size, kept: true }
  const usage = record(setConsent(empty(), true), "down_figures", "View", Date.UTC(2026, 11, 17))
  const body = report(usage, [own, { ...own, kept: false }], state, { plugin: "1.6.0-rc.1", now: Date.UTC(2026, 11, 18) })
  assert.equal(body.widgets.length, 1)
  assert.deepEqual(body.widgets[0].chart, { by: "text", sum: "money", show: "table", where: [] })
  assert.deepEqual(body.days[0].counts, { "down_figures:View": 1 })
  assert.doesNotMatch(JSON.stringify(body), /quote|client|Devis|wait|Moreau|mine:|01J/i)
  const bad = (change) => {
    const b = structuredClone(body)
    change(b)
    assert.throws(() => check(b), /refused/)
  }
  bad((b) => { b.user = "x" })
  bad((b) => { b.widgets[0].title = "Devis" })
  bad((b) => { b.widgets[0].chart.by = "client" })
  bad((b) => { b.widgets[0].metrics[0].where[0].value = 7 })
  bad((b) => { b.widgets[0].list.columns.push("Moreau") })
  bad((b) => { b.widgets = "x" })
  assert.equal(bare({ ...own, base: "gone" }, state).chart.by, "other")
})
