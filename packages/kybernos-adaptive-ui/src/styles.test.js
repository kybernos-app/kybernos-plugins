import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { seed } from "../index.js"
import { STYLE_NAMES, faceOf, fitting } from "./styles.js"
import { compute } from "./trade.js"
import { draw } from "../snapshot.mjs"
import { recipeOf, widgetsGuide } from "../widgets.mjs"

const BASE = "01JAAAAAAAAAAAAAAAAAAAAAAA"
const f = (key, type, label, more) => ({ key, type, label, protection: "normal", ...more })
const stage = [["new", "Nouvelle"], ["paid", "Payée"], ["sent", "Expédiée"], ["done", "Livrée"]].map(([key, label]) => ({ key, label }))
const fields = [f("title", "text", "Client"), f("channel", "text", "Canal"), f("on", "date", "Date"), f("total", "money", "Montant", { currency: "EUR" }), f("stage", "choice", "Étape", { options: stage })]
const shape = [{ id: BASE, name: "Boutique", objects: [{ key: "orders", label: "Commandes", fields }] }]
const row = (title, channel, on, total, s) => ({ values: { title, channel, on, total, stage: s }, created: { by: "person" }, modified: { by: "person" } })
// 2026-12-18 is a Friday
const rows = [
  row("Priya Raman", "Grossiste", "2026-12-18", 100, "sent"), row("Amelia Hart", "Site web", "2026-12-17", 50, "paid"), row("Noah Lind", "Site web", "2026-12-12", 30, "new"),
  row("Jonas Weber", "Marché", "2026-12-11", 60, "done"), row("Sara Osei", "Téléphone", "2026-12-05", 40, "done"), row("Li Na", "Instagram", "2026-12-04", 7, "done"),
  row("Ana Ruiz", "Newsletter", "2026-12-20", 5, "new"), row("Sans date", "Site web", undefined, 1, "new"),
]
const state = { today: "2026-12-18", dbs: [{ id: BASE, objects: [{ key: "orders", fields }] }] }
const plain = (s) => s.replace(/\s/g, " ")
const read = (args) => {
  const r = recipeOf({ title: "Essai", ...args }, shape)
  assert.equal(r.ok, true, JSON.stringify(r))
  return { ...r, data: compute({ ...r.view, base: r.base }, state, { orders: { records: rows } }) }
}
const face = (args, size) => { const { view, data } = read(args); return faceOf(data, { style: view.style, title: view.name, size }) }
const days = (more) => ({ chart: { table: "orders", by: "on", every: "day", sum: "total", ...more } })
const byChannel = { chart: { table: "orders", by: "channel", sum: "total" } }
const inStage = (label, ...value) => ({ label, table: "orders", where: value.length ? [{ field: "stage", op: "in", value }] : [] })

test("a curve holds the last seven days, today last, and compares them with the seven before", () => {
  const c = face({ style: "curve", ...days() })
  assert.deepEqual(c.points.map((p) => p.value), [30, 0, 0, 0, 0, 50, 100])
  assert.deepEqual(c.points.map((p) => p.label), ["S", "D", "L", "M", "M", "J", "V"])
  assert.equal(plain(c.main.text), "180 €") // neither the order to come nor the one without a date
  assert.deepEqual([plain(c.trend.text), c.trend.good, c.top, c.foot], ["+80 %", true, 6, "7 jours"]) // 100 € from the 5th to the 11th: 60 + 40
  assert.equal(face({ style: "curve", ...days({ better: "less" }) }).trend.good, false)
})

test("weeks begin on Monday, months on the 1st, and one still running is never compared", () => {
  const w = face({ style: "curve", ...days({ every: "week" }) })
  assert.deepEqual([w.points.length, w.points.at(-1).value, w.points.at(-2).value, w.trend], [8, 150, 90, null])
  const m = face({ style: "curve", ...days({ every: "month" }) })
  assert.deepEqual([m.points.length, m.points.at(-1).value, m.trend], [6, 287, null])
})

test("the activity of the month: the busiest day is the darkest, a day to come is empty, not a zero", () => {
  const a = face({ style: "activity", ...days() })
  assert.deepEqual([a.days.length, a.offset, a.days[17], a.days[0], a.days[18], a.month], [31, 1, 3, 0, null, "décembre"])
})

test("a split adds up the small ones and its shares make the whole; a ranking goes from the most to the least", () => {
  const s = face({ style: "split", ...byChannel })
  assert.deepEqual(s.parts.map((p) => p.label), ["Grossiste", "Site web", "Marché", "Autres"])
  assert.ok(Math.abs(s.parts.reduce((n, p) => n + p.share, 0) - 1) < 1e-9)
  const r = face({ style: "ranking", ...byChannel })
  assert.deepEqual([r.parts[0].label, r.parts[0].share, r.parts.length], ["Grossiste", 1, 6])
})

test("a ring is a part of its whole, and refuses a part bigger than the whole", () => {
  const numbers = [inStage("livrées", "done"), inStage("commandes")]
  const r = face({ style: "ring", numbers })
  assert.deepEqual([r.main.text, r.share, r.note, r.of], ["3", 3 / 8, "reste 5", "sur 8"])
  const { view, data } = read({ style: "ring", numbers: [...numbers].reverse() })
  assert.equal(faceOf(data, { style: "ring", title: view.name }), null)
  assert.ok(!fitting(data).includes("ring") && fitting(data).includes("board"))
})

test("a list keeps a name, its initials, a note and the amount on the right", () => {
  const l = face({ style: "list", list: { table: "orders", columns: ["title", "stage", "total"], sort: "on", limit: 8 } })
  assert.deepEqual({ ...l.rows[0], text: plain(l.rows[0].text), tint: 0 }, { name: "Li Na", initials: "LN", tint: 0, note: "Livrée", text: "7 €" })
  assert.equal(l.total, 8)
})

test("the steps of the first row, in the order Kaby gives", () => {
  const list = { table: "orders", columns: ["title", "stage", "total"], where: [{ field: "stage", op: "in", value: ["sent"] }] }
  const s = face({ style: "steps", list })
  assert.deepEqual(s.steps.map((x) => x.state), ["done", "done", "now", "next"])
  assert.deepEqual([s.rows[0].name, s.state, plain(s.rows[0].text)], ["Priya Raman", "Expédiée", "100 €"])
  assert.deepEqual(face({ style: "steps", list: { ...list, steps: ["Payée", "sent", "done"] } }).steps.map((x) => x.label), ["Payée", "Expédiée", "Livrée"])
  assert.match(recipeOf({ title: "x", style: "steps", list: { ...list, steps: ["paid", "lost"] } }, shape).errors[0], /no option "lost"/)
})

test("an agenda says the days in words and leaves out what has no date", () => {
  const a = face({ style: "agenda", list: { table: "orders", columns: ["title", "on"], sort: "on", where: [{ field: "on", op: "within_next", value: 7 }] } })
  assert.deepEqual([a.day, a.rows], [{ number: "18", name: "ven." }, [{ name: "Priya Raman", note: "aujourd’hui" }, { name: "Ana Ruiz", note: "dimanche 20 décembre" }]])
})

test("an agenda opened from a long list starts today, whatever the list is sorted by", () => {
  const a = face({ style: "agenda", list: { table: "orders", columns: ["title", "on"], sort: "title", limit: 1 } })
  assert.deepEqual([a.rows.map((r) => r.name), a.total], [["Priya Raman"], 2])
})

test("a small face holds less of the rows than a large one", () => {
  const args = { style: "list", list: { table: "orders", columns: ["title", "stage"], limit: 8 } }
  assert.deepEqual(["small", "medium", "large"].map((s) => face(args, s).rows.length), [3, 2, 6])
  const { view, data, base } = read({ style: "number", numbers: [inStage("commandes")], ...args, size: "small" })
  const sent = draw({ ...view, style: "number", id: "mine:w1", base, size: "small" }, data, 5)
  assert.equal(sent.face.main.text, "8")
  assert.doesNotMatch(JSON.stringify(sent), /Priya|Amelia/)
  // A phone's widget is resized there: its face holds the six rows of the largest size, and the Mac's drawing stays at the size kept here.
  const all = draw({ ...view, style: "list", id: "mine:w1", base, size: "small" }, data, 5)
  assert.equal(all.face.rows.length, 6)
  assert.ok(all.html.length < draw({ ...view, style: "list", id: "mine:w1", base, size: "large" }, data, 5).html.length)
})

test("Kaby is told which styles the recipe can take, and a widget without one gets the usual", () => {
  assert.match(recipeOf({ title: "x", style: "curve", ...byChannel }, shape).errors[0], /needs a chart by a date field.*number, split, ranking/)
  assert.match(recipeOf({ title: "x", style: "pie", ...byChannel }, shape).errors[0], /one of number/)
  assert.match(recipeOf({ title: "x", chart: { table: "orders", by: "channel", every: "day" } }, shape).errors[0], /only for a date/)
  assert.deepEqual([byChannel, days(), { list: { table: "orders", columns: ["title", "on"] } }, { list: { table: "orders", columns: ["title"] } }, { numbers: [inStage("a")] }, { numbers: [inStage("a"), inStage("b")] }].map((a) => read(a).view.style), ["ranking", "curve", "agenda", "list", "number", "board"])
  assert.match(widgetsGuide(shape), /widget-styles/)
})

test("no row: no style invents anything, and every style has its words", () => {
  const none = compute({ ...read(byChannel).view, base: BASE }, state, { orders: { records: [row("A", "", undefined, undefined, "new")] } })
  for (const style of STYLE_NAMES) assert.doesNotThrow(() => faceOf(none, { style, title: "x" }))
  assert.deepEqual(faceOf(none, { style: "ranking", title: "x" }).parts, [])
  assert.equal(faceOf(none, { style: "split", title: "x" }), null)
  assert.equal(faceOf({ status: "empty" }, { style: "number" }), null)
  assert.deepEqual(fitting({ status: "missing" }), [])
})

test("every recipe of the skill is one the tool accepts, in the style it names, and all ten are there", () => {
  const text = readFileSync(new URL("../skills/widget-styles/SKILL.md", import.meta.url), "utf8")
  const recipes = [...text.matchAll(/```json\n(.+?)\n```/gs)].map((m) => JSON.parse(m[1]))
  assert.deepEqual(recipes.map((r) => r.style).sort(), [...STYLE_NAMES].sort())
  for (const r of recipes) assert.ok(face(r, r.size), r.style)
  for (const s of STYLE_NAMES) assert.ok(text.includes("| `" + s + "` |"), s + " has no line in the table")
})

test("the skill is put in the person's folder once, and one they changed is never written over", (t) => {
  const home = mkdtempSync(join(tmpdir(), "styles-"))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const file = join(home, "skills", "widget-styles", "SKILL.md")
  seed(home)
  assert.match(readFileSync(file, "utf8"), /^---\nname: widget-styles\n/)
  writeFileSync(file, "mine")
  seed(home)
  assert.equal(readFileSync(file, "utf8"), "mine")
})

test("the address of the row shown becomes a button, over https only, and is never written in the card", () => {
  const list = (link) => {
    const columns = [f("title", "text", "Client"), f("on", "date", "Date"), f("link", "url", "Lien"), f("stage", "choice", "Étape", { options: stage })]
    const rows = [{ title: "Amelia Hart", on: "2026-12-19", link, stage: "paid" }]
    return { status: "ready", today: "2026-12-18", metrics: [], chart: null, list: { title: "", columns, rows, total: 1, coming: { rows, total: 1 } } }
  }
  for (const style of ["agenda", "steps"]) {
    const a = faceOf(list("https://meet.google.com/abc"), { style, title: "Essai", size: "medium" })
    assert.deepEqual(a.go, { text: "Rejoindre", url: "https://meet.google.com/abc" })
    assert.doesNotMatch(JSON.stringify(a.rows), /meet/)
    assert.equal(faceOf(list("https://parcel.example/1"), { style, title: "Essai" }).go.text, "Ouvrir")
    assert.equal(faceOf(list("https://meet.google.com.evil.example/"), { style, title: "Essai" }).go.text, "Ouvrir")
    for (const bad of ["javascript:alert(1)", "http://a.example", "https://me:x@a.example/", "nope", null, 3]) assert.equal("go" in faceOf(list(bad), { style, title: "Essai" }), false, String(bad))
  }
  assert.equal("go" in faceOf(list("https://a.example"), { style: "list", title: "Essai" }), false)
})

test("a list shows the figure it is sorted by, and names the other one", () => {
  const columns = [{ key: "name", type: "text", label: "Nom" }, { key: "stock", type: "number", label: "Stock" }, { key: "at", type: "number", label: "Seuil" }]
  const rows = [{ name: "Bougie", stock: 3, at: 12 }]
  const of = (sort) => faceOf({ status: "ready", today: "2026-12-19", metrics: [], chart: null, list: { columns, rows, ids: ["a"], total: 1, sort } }, { style: "list" }).rows[0]
  assert.deepEqual([of("stock").text, of("stock").note], ["3", "Seuil : 12"])
  assert.equal(of(undefined).text, "12")
})
