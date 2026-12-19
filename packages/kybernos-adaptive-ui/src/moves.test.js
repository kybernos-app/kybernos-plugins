import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { movesOf, openWidgets, recipeOf } from "../widgets.mjs"
import { validateView } from "../view-check.mjs"
import { codeOf } from "./carry.js"
import { compute, nextStep, opened, sized } from "./trade.js"
import { moveRow, onMoved } from "./trade-store.js"

const BASE = "01JAAAAAAAAAAAAAAAAAAAAAAA"
const f = (key, type, label, more) => ({ key, type, label, protection: "normal", ...more })
const stages = { options: [{ key: "paid", label: "Payée" }, { key: "ready", label: "Préparée" }, { key: "sent", label: "Expédiée" }] }
const fields = [f("title", "text", "Commande"), f("stage", "choice", "Étape", stages), f("total", "money", "Montant", { currency: "EUR" })]
const shape = [{ id: BASE, name: "Boutique", objects: [{ key: "orders", label: "Commandes", fields }] }]
const ask = (list) => ({ title: "À préparer", style: "list", list: { table: "orders", columns: ["title", "stage"], sort: "title", limit: 2, steps: ["paid", "ready", "sent"], buttons: true, ...list } })
const row = (id, title, stage) => ({ id, values: { title, stage }, created: { by: "person" } })
const records = { orders: { records: [row("r3", "C", "sent"), row("r1", "A", "paid"), row("r2", "B", "ready"), row("r4", "D", null)] } }
const state = { today: "2026-12-18", dbs: [{ id: BASE, fingerprint: "a", objects: [{ key: "orders", fields }] }] }
const made = (list) => recipeOf(ask(list), shape)

test("a button says the next step of its own row, and the last step has none", () => {
  const { view, base } = made()
  const data = compute({ ...view, base }, state, records)
  assert.deepEqual(data.list.ids, ["r1", "r2"])
  assert.deepEqual(data.list.rows.map((r) => nextStep(data.list.moves, r)), [{ from: "paid", to: "ready", label: "Préparée" }, { from: "ready", to: "sent", label: "Expédiée" }])
  const all = compute(opened({ ...view, base }), state, records).list
  assert.deepEqual(all.ids, ["r1", "r2", "r3", "r4"])
  assert.deepEqual([nextStep(all.moves, all.rows[2]), nextStep(all.moves, all.rows[3]), nextStep(undefined, all.rows[0])], [null, null, null])
  assert.equal(sized(data, "medium").list.ids.length, sized(data, "medium").list.rows.length)
  assert.equal(compute({ ...made({ buttons: false }).view, base }, state, records).list.moves, undefined)
})

test("buttons need steps, and a theme ships none", () => {
  assert.match(made({ steps: undefined }).errors[0], /give steps too/)
  const { view } = made()
  assert.equal(validateView({ ...view, db: "shop" }).ok, false)
})

test("the buttons wait for a yes, and a changed, removed or given widget asks again", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "moves-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const open = (name) => openWidgets({ file: () => join(dir, name) })
  const widgets = open("a")
  const { id } = widgets.save(made())
  const allowed = () => widgets.list().find((w) => w.id === id).allowed
  assert.equal(widgets.act({ id, op: "allow" }), "bad_request")
  assert.equal(allowed(), undefined)
  widgets.act({ id, op: "keep" })
  assert.equal(widgets.act({ id, op: "allow" }), null)
  assert.equal(allowed(), true)
  widgets.act({ id, op: "look", size: "small" })
  widgets.save({ ...made({ limit: 5 }), id })
  assert.equal(allowed(), true)
  const other = open("b")
  assert.equal(other.add(codeOf(widgets.list()[0]), shape), null)
  assert.deepEqual([other.list()[0].list.buttons, other.list()[0].allowed], [true, undefined])
  widgets.save({ ...made({ steps: ["paid", "sent"] }), id })
  assert.equal(allowed(), undefined)
  for (const op of ["remove", "forbid"]) {
    widgets.act({ id, op: "keep" })
    widgets.act({ id, op: "allow" })
    assert.equal(allowed(), true)
    widgets.act({ id, op })
    assert.equal(allowed(), undefined)
  }
  const { id: plain } = widgets.save({ ...made({ buttons: false }), kept: true })
  assert.equal(widgets.act({ id: plain, op: "allow" }), "bad_request")
  assert.equal(movesOf(made({ buttons: false }).view), undefined)
})

test("a press writes one field of one row, and leaves alone a row that moved meanwhile", async () => {
  const { view, base } = made()
  const { moves } = compute({ ...view, base }, state, records).list
  const sent = []
  let answer = { ok: true }
  const send = async (path, init) => {
    if (init.method === "POST") sent.push(JSON.parse(init.body))
    const body = init.method === "POST" ? answer : { ok: true, ...records.orders }
    return { json: async () => body }
  }
  let heard = 0
  const off = onMoved(() => heard++)
  await moveRow(moves, "r1", "paid", "ready", send)
  assert.deepEqual(sent, [{ db: BASE, object: "orders", op: "update", id: "r1", values: { stage: "ready" } }])
  await assert.rejects(moveRow(moves, "r2", "paid", "ready", send), /a changé entre-temps/)
  await assert.rejects(moveRow(moves, "gone", "paid", "ready", send), /a changé entre-temps/)
  assert.equal(sent.length, 1)
  answer = { ok: false, error: "refused_on_phone" }
  await assert.rejects(moveRow(moves, "r1", "paid", "ready", send), /ordinateur/)
  await assert.rejects(moveRow(moves, "r1", "paid", "ready", async () => { throw Error("down") }), /pas été enregistré/)
  assert.equal(heard, 1)
  off()
})
