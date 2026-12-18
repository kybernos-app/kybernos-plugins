import assert from "node:assert/strict"
import test from "node:test"
import { SEAM, openSnapshot, publishWidgets } from "../snapshot.mjs"

const f = (key, type, label, more) => ({ key, type, label, protection: "normal", ...more })
const fields = [f("title", "text", "Devis"), f("total", "money", "Montant", { currency: "EUR" }), f("state", "choice", "État", { options: [{ key: "wait", label: "En attente" }, { key: "won", label: "Signé" }] })]
const row = (values, by = "person") => ({ values, created: { by }, modified: { by } })
const w = { en: "Quotes", fr: "Devis" }
const view = (id, size, more) => ({
  id, base: "B", kept: true, size, name: w, db: "own",
  metrics: [{ label: w, object: "quote", sum: "total", where: [] }],
  chart: { title: w, object: "quote", by: "state", where: [], show: ["bar", "table"] },
  list: { title: w, object: "quote", columns: ["title", "state"], where: [], limit: 1 },
  ...more,
})
const world = () => {
  const w = { reads: 0, print: "a", rows: [row({ title: "D1", total: 1200, state: "wait" }), row({ title: "Secret client", total: 30, state: "won" }, "template")] }
  w.door = {
    state: () => ({ today: "2026-12-18", dbs: [{ id: "B", fingerprint: w.print, objects: [{ key: "quote", fields }] }] }),
    records: () => (w.reads++, { ok: true, fingerprint: w.print, records: w.rows }),
  }
  return w
}
const plain = (s) => s.replace(/\s/g, " ")

test("only the kept widgets, as words ready to draw, with the time they were read", () => {
  const all = openSnapshot({ list: () => [view("mine:w1", "large"), view("mine:w2", "large", { kept: false })], read: () => world().door, now: () => 5 })()
  assert.equal(all.length, 1)
  const [s] = all
  assert.deepEqual([s.id, s.title, s.at, s.status, s.examples, s.incomplete], ["mine:w1", "Devis", 5, "ready", "some", false])
  assert.equal(plain(s.metrics[0].text), "1 230 €")
  assert.deepEqual(s.chart.points.map((p) => [p.label, p.value, p.text]), [["En attente", 1, "1"], ["Signé", 1, "1"]])
  assert.deepEqual(s.list, { title: "Devis", head: ["Devis", "État"], rows: [["D1", "En attente"]], total: 2 })
})

test("a small widget holds its one figure and nothing of the rows", () => {
  const [s] = openSnapshot({ list: () => [view("mine:w1", "small")], read: () => world().door })()
  assert.deepEqual([s.metrics.length, s.chart, s.list], [1, undefined, undefined])
  assert.doesNotMatch(JSON.stringify(s), /D1|Secret/)
})

test("a table is read again only when its database changed, once for all the widgets on it", () => {
  const here = world()
  const snapshot = openSnapshot({ list: () => [view("mine:w1", "small"), view("mine:w2", "large")], read: () => here.door })
  snapshot()
  snapshot()
  assert.equal(here.reads, 1)
  here.print = "b"
  here.rows = [row({ title: "D9", total: 7, state: "wait" })]
  assert.equal(plain(snapshot()[0].metrics[0].text), "7 €")
  assert.equal(here.reads, 2)
})

test("what cannot be read is said, never a zero; one broken widget does not take the others", () => {
  const list = () => [view("mine:w1", "small"), view("mine:w2", "small", { base: "GONE" })]
  const here = world()
  assert.deepEqual(openSnapshot({ list, read: () => here.door })().map((s) => s.status), ["ready", "missing"])
  assert.deepEqual(openSnapshot({ list, read: () => undefined })().map((s) => [s.status, s.metrics]), [["unread", undefined], ["unread", undefined]])
  here.door.records = () => ({ ok: false })
  assert.equal(openSnapshot({ list, read: () => here.door })()[0].status, "unread")
  here.door.records = () => ({ ok: true, records: [] })
  assert.equal(openSnapshot({ list, read: () => here.door })()[0].status, "empty")
})

test("the seam goes away with the module, and only its own", () => {
  const off = publishWidgets(() => [])
  assert.deepEqual(globalThis[SEAM].snapshot(), [])
  off()
  assert.equal(globalThis[SEAM], undefined)
  const old = publishWidgets(() => [])
  const other = publishWidgets(() => [])
  old()
  assert.ok(globalThis[SEAM])
  other()
})
