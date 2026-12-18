import assert from "node:assert/strict"
import { phrase } from "./phrasing.js"

test("French style commands do not execute actions or partial requests", () => {
  const fx = defaults("fx"),
    table = defaults("Table"),
    yes = () => true
  assert.deepEqual(phrase("Passe en courbe sur 30 minutes avec MM50 et tendance, violet", fx, yes), {
    view: "line",
    minutes: 30,
    overlay: "MM50 + tendance",
    palette: "violet",
  })
  assert.deepEqual(phrase("En synthèse compacte", table, yes), { view: "dashboard", density: "compact" })
  for (const raw of [
    "en carte",
    "active le flux",
    "violet puis envoie",
    "MM50",
    "barres et tableau",
    "sans indicateur",
    "en 30 minutes",
  ])
    assert.equal(
      phrase(raw, table, () => false),
      null,
    )
})

import test from "node:test"
import { liveExample } from "../index.js"
import { patch, validate } from "./contract.js"
import { catalogue, decodeStyle, defaults, encode, namedNote, records, titleFor } from "./presets.js"

const style = { ...defaults("fx"), minutes: 30 }
const make = (slot, name, s, n = 1) => ({
  kind: "preference",
  source: "taught",
  content: namedNote("fx", slot, name, s),
  createdAt: new Date(1000 * n).toISOString(),
})
test("named styles and default are independent and ordered by server time", () => {
  const a = make(1, "Marchés Matin", style),
    b = make(2, "Soir", style, 2),
    c = make(1, "Analyse", style, 3),
    d = make(1, "", null, 4)
  assert.equal(catalogue([c, a, b]).get("fx").get(1).name, "Analyse")
  assert.equal(catalogue([c, d, a, b]).get("fx").get(1).style, null)
  assert.deepEqual(catalogue([c, d, a, b]).get("fx").get(2).style, style)
  assert.equal(records([a, b, c, d]).size, 0)
  assert.equal(
    catalogue([
      { ...a, source: "conversation" },
      { ...a, content: a.content + " extra" },
    ]).size,
    0,
  )
})
test("names, contexts and values stay bounded and cannot carry raw data", () => {
  assert.equal(titleFor("marches matin"), "Marchés Matin")
  for (const name of [
    "",
    "Paris 75000",
    "mailto:",
    "data@example.test",
    "<i>",
    "Ventes 4 2 6 1",
    "Activer le flux",
  ])
    assert.throws(() => make(1, name, style))
  assert.throws(() => make(13, "Bureau", style))
  for (const view of ["map", "dashboard", "table", "sales", "field", "analyst", "general"])
    assert.equal(decodeStyle(encode("Table", { ...defaults("Table"), view })).style.view, view)
})
test("presentation-only edits never change values or authorize a connection", () => {
  const edit = (key, value) => ({ op: "add", path: "/body/0/" + key, value })
  const card = patch(liveExample, [
    edit("minutes", 30),
    edit("overlay", "sans indicateur"),
    edit("density", "compact"),
  ])
  assert.equal(card.body[0].minutes, 30)
  for (const op of [
    edit("activate", true),
    edit("minutes", 42),
    edit("overlay", "script"),
    edit("palette", "red"),
  ])
    assert.throws(() => patch(card, [op]))
  assert.throws(() =>
    validate({
      ...card,
      source: { kind: "public", label: "Open-Meteo" },
      body: [{ ...card.body[0], feed: "weather" }],
    }),
  )
  const table = {
    ...liveExample,
    source: { kind: "demo", label: "Simulation" },
    body: [
      {
        type: "Table",
        id: "rows",
        columns: ["Mois", "Ventes"],
        rows: [
          ["Juin", 18],
          ["Mai", 13],
        ],
      },
    ],
  }
  const next = patch(table, [edit("view", "dashboard"), edit("job", "analyst")])
  assert.deepEqual(next.body[0].rows, table.body[0].rows)
  assert.throws(() => patch(table, [edit("job", "anything")]))
})
