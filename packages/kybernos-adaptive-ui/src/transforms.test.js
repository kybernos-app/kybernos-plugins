import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import { validate } from "./contract.js"
import { available, derive, recommend, VIEWS } from "./transforms.js"

const table = (columns, rows, id = "data") => ({ type: "Table", id, columns, rows })

function assertValidNode(node) {
  assert.doesNotThrow(() =>
    validate({
      type: "KabyCard",
      version: "0.9",
      id: "card",
      revision: 0,
      source: { kind: "user", label: "Donnees fournies" },
      body: [node],
    }),
  )
}

const monthly = table(
  ["Mois", "Ventes"],
  [
    ["Janv.", 1200],
    ["Févr.", 1500],
    ["Mars", 1300],
    ["Avr.", 1700],
  ],
  "monthly",
)

const products = table(
  ["Produit", "Ventes"],
  [
    ["A", 10],
    ["B", 20],
    ["C", 15],
  ],
  "products",
)

const places = table(
  ["Nom", "Latitude", "Longitude"],
  [
    ["Paris", 48.8566, 2.3522],
    ["Lyon", 45.764, 4.8357],
  ],
  "places",
)

test("available lists only meaningful views in canonical order", () => {
  assert.deepEqual(available(monthly), ["table", "line", "bar", "dashboard"])
  assert.deepEqual(available(products), ["table", "bar", "dashboard"])
  assert.deepEqual(available(places), ["table", "map"])

  const twoPoints = table(
    ["Mois", "Ventes"],
    [
      ["Jan", 10],
      ["Févr", 20],
    ],
    "two",
  )
  assert.deepEqual(available(twoPoints), ["table", "bar", "dashboard"])

  const contactOnly = table(
    ["ID", "Téléphone", "Date"],
    [
      [123, 33612345678, 20240101],
      [124, 33612345679, 20240102],
    ],
    "contacts",
  )
  assert.deepEqual(available(contactOnly), ["table"])

  assert.deepEqual(available(table(["Nom", "Ventes"], [])), ["table"])
  assert.deepEqual(available({ type: "Chart", id: "x", labels: ["A"], values: [1], variant: "bar" }), [])
  assert.deepEqual(available(table(["A", "B"], [[1]])), [])
  assert.deepEqual(available(null), [])
  for (const views of [available(monthly), available(products), available(places)])
    assert.ok(views.every((view) => VIEWS.includes(view)))
})

test("numeric measures avoid ids, phones, dates and coordinates", () => {
  const node = table(
    ["ID", "Téléphone", "Date", "Latitude", "Longitude", "Ventes", "Taux (%)", "Prix unitaire (€)"],
    [
      [1, 33612345678, 20240101, 48.8566, 2.3522, 100, 10, 9.9],
      [2, 33612345679, 20240102, 45.764, 4.8357, 200, 20, 10.1],
      [3, 33612345680, 20240103, 43.2965, 5.3698, 150, 30, 12],
    ],
    "metrics",
  )
  assert.deepEqual(available(node), ["table", "bar", "map", "dashboard"])

  const chart = derive(node, "bar")
  assert.equal(chart.type, "Chart")
  assert.deepEqual(chart.values, [100, 200, 150])
  assert.deepEqual(chart.labels, ["20240101", "20240102", "20240103"])
  assertValidNode(chart)

  const dashboard = derive(node, "dashboard")
  const metrics = dashboard.items.filter((item) => item.type === "Metric")
  const byLabel = Object.fromEntries(metrics.map((item) => [item.label, item]))
  assert.equal(byLabel.Lignes.value, 3)
  assert.equal(byLabel.Lignes.unit, "count")
  assert.equal(byLabel["Total Ventes"].value, 450)
  assert.equal(byLabel["Total Ventes"].unit, undefined)
  assert.equal(byLabel["Moyenne Taux (%)"].value, 20)
  assert.equal(byLabel["Moyenne Taux (%)"].unit, "%")
  assert.ok(Math.abs(byLabel["Moyenne Prix unitaire (€)"].value - 32 / 3) < 1e-9)
  assert.equal(byLabel["Moyenne Prix unitaire (€)"].unit, "EUR")
  assert.ok(!Object.keys(byLabel).some((label) => /ID|Téléphone|Date|Latitude|Longitude/.test(label)))
  assert.ok(!metrics.some((item) => /^Total (?:Taux|Prix unitaire)/.test(item.label)))
  assertValidNode(dashboard)
})

test("value shapes and explicit headers guard generic columns", () => {
  const phoneAndDate = table(
    ["Contact", "Jour", "Valeur", "Ventes"],
    [
      [33612345678, 20240101, 20240101, 10],
      [33612345679, 20240102, 20240102, 20],
      [33612345680, 20240103, 20240103, 30],
    ],
    "guards",
  )
  const chart = derive(phoneAndDate, "bar")
  assert.deepEqual(chart.values, [10, 20, 30])
  assert.deepEqual(chart.labels, ["20240101", "20240102", "20240103"])

  const onlyUnsafe = table(
    ["Contact", "Valeur"],
    [
      [33612345678, 20240101],
      [33612345679, 20240102],
    ],
    "unsafe",
  )
  assert.deepEqual(available(onlyUnsafe), ["table"])
})

test("line requires an explicit temporal axis with at least three points", () => {
  assert.equal(derive(products, "line"), null)
  assert.deepEqual(available(products).includes("line"), false)

  const years = table(
    ["Année", "Ventes"],
    [
      [2023, 100],
      [2024, 120],
      [2025, 140],
    ],
    "years",
  )
  assert.deepEqual(available(years), ["table", "line", "bar", "dashboard"])
  const line = derive(years, "line")
  assert.deepEqual(line.labels, ["2023", "2024", "2025"])
  assert.equal(line.variant, "line")
  const bar = derive(years, "bar")
  assert.equal(bar.variant, "bar")
  assert.deepEqual(bar.values, [100, 120, 140])
  assertValidNode(line)
  assertValidNode(bar)
})

test("duplicate labels are not aggregated into a misleading chart", () => {
  const node = table(
    ["Ville", "Ventes"],
    [
      ["Paris", 10],
      ["Paris", 20],
      ["Lyon", 5],
    ],
    "duplicates",
  )
  assert.deepEqual(available(node), ["table", "dashboard"])
  assert.equal(derive(node, "bar"), null)
  const dashboard = derive(node, "dashboard")
  const total = dashboard.items.find((item) => item.label === "Total Ventes")
  assert.equal(total.value, 35)
})

test("map needs explicitly named, unambiguous, in-bounds numeric coordinates", () => {
  const map = derive(places, "map")
  assert.deepEqual(map, {
    type: "GeoMap",
    id: "places_map",
    label: "Carte · 2 points",
    points: [
      ["Paris", 48.8566, 2.3522],
      ["Lyon", 45.764, 4.8357],
    ],
  })
  assertValidNode(map)

  const unnamed = table(
    ["Latitude (WGS84)", "Longitude (degrés)"],
    [
      [48.8566, 2.3522],
      [45.764, 4.8357],
    ],
    "unnamed",
  )
  assert.deepEqual(derive(unnamed, "map").points.map((point) => point[0]), ["Point 1", "Point 2"])

  const ambiguous = table(
    ["Nom", "lat", "latitude", "lon", "longitude"],
    [["Paris", 48.8566, 48.8566, 2.3522, 2.3522]],
    "ambiguous",
  )
  assert.equal(derive(ambiguous, "map"), null)

  const missingLongitude = table(["Nom", "lat", "long"], [["Paris", 48.8566, 2.3522]], "missing")
  assert.equal(derive(missingLongitude, "map"), null)
  assert.deepEqual(available(missingLongitude), ["table"])

  for (const rows of [
    [["Paris", 91, 2.3522]],
    [["Paris", 48.8566, 181]],
    [["Paris", "48.8566", "2.3522"]],
    [["Paris", null, 2.3522]],
  ]) {
    const node = table(["Nom", "Latitude", "Longitude"], rows, "bad")
    assert.equal(derive(node, "map"), null)
  }

  const tooMany = table(
    ["Nom", "Latitude", "Longitude"],
    Array.from({ length: 33 }, (_, index) => [`Point ${index}`, 48 + index / 100, 2 + index / 100]),
    "many",
  )
  assert.equal(derive(tooMany, "map"), null)
  assert.deepEqual(available(tooMany), ["table"])
  const limit = table(
    ["Nom", "Latitude", "Longitude"],
    Array.from({ length: 32 }, (_, index) => [`Point ${index}`, 48 + index / 100, 2 + index / 100]),
    "limit",
  )
  assert.equal(derive(limit, "map").points.length, 32)
})

test("dashboard summarizes actual rows with additive totals and non-additive averages only", () => {
  const node = table(
    ["Service", "Couverts", "Taux (%)"],
    [
      ["Midi", 40, 12],
      ["Soir", 60, 18],
    ],
    "service",
  )
  const dashboard = derive(node, "dashboard")
  assert.equal(dashboard.type, "Container")
  assert.equal(dashboard.layout, "stack")
  assert.equal(dashboard.items[0].type, "Text")
  assert.equal(dashboard.items[0].text, "Synthèse")
  const metrics = dashboard.items.filter((item) => item.type === "Metric")
  assert.deepEqual(
    metrics.map((item) => [item.label, item.value, item.unit]),
    [
      ["Lignes", 2, "count"],
      ["Total Couverts", 100, undefined],
      ["Moyenne Taux (%)", 15, "%"],
    ],
  )
  assertValidNode(dashboard)
})

test("derive is pure and never aliases table data", () => {
  const original = structuredClone(monthly)
  const chart = derive(monthly, "bar")
  const dashboard = derive(monthly, "dashboard")
  const mapNode = derive(places, "map")
  assert.deepEqual(monthly, original)

  chart.labels[0] = "changed"
  chart.values[0] = -1
  dashboard.items[0].text = "changed"
  mapNode.points[0][0] = "changed"
  assert.deepEqual(monthly, original)
  assert.deepEqual(places.rows[0], ["Paris", 48.8566, 2.3522])
  assert.equal(derive(monthly, "table"), null)
  assert.equal(derive(monthly, "map"), null)
  assert.deepEqual(Object.keys(derive(monthly, "bar")).sort(), [
    "id",
    "labels",
    "type",
    "values",
    "variant",
  ])
})

test("derived ids stay valid and distinct for long table ids", () => {
  const long = table(
    ["Nom", "Ventes", "Latitude", "Longitude"],
    [
      ["Paris", 10, 48.8566, 2.3522],
      ["Lyon", 20, 45.764, 4.8357],
      ["Marseille", 15, 43.2965, 5.3698],
    ],
    "a".repeat(40),
  )
  const nodes = [derive(long, "bar"), derive(long, "map"), derive(long, "dashboard")]
  const ids = nodes.map((node) => node.id)
  assert.equal(new Set(ids).size, 3)
  for (const id of ids) {
    assert.match(id, /^[A-Za-z][A-Za-z0-9_-]{0,39}$/)
    assert.ok(id.length <= 40)
  }
  for (const node of nodes) assertValidNode(node)
})

test("recommend follows the job and always returns an available view", () => {
  assert.equal(recommend(monthly, "general"), "table")
  assert.equal(recommend(monthly, "sales"), "line")
  assert.equal(recommend(monthly, "analyst"), "dashboard")
  assert.equal(recommend(monthly, "field"), "table")
  assert.equal(recommend(monthly, "unknown"), "table")
  assert.equal(recommend(monthly), "table")

  assert.equal(recommend(products, "sales"), "bar")
  assert.equal(recommend(products, "analyst"), "dashboard")
  assert.equal(recommend(products, "general"), "table")

  assert.equal(recommend(places, "field"), "map")
  assert.equal(recommend(places, "sales"), "table")

  const localSales = table(
    ["Lieu", "Ventes", "Latitude", "Longitude"],
    [
      ["Paris", 10, 48.8566, 2.3522],
      ["Lyon", 20, 45.764, 4.8357],
      ["Marseille", 15, 43.2965, 5.3698],
    ],
    "local",
  )
  assert.deepEqual(available(localSales), ["table", "bar", "map", "dashboard"])
  assert.equal(recommend(localSales, "field"), "map")
  assert.equal(recommend(localSales, "sales"), "bar")
  assert.equal(recommend(localSales, "analyst"), "dashboard")

  for (const node of [monthly, products, places, localSales])
    for (const job of ["general", "sales", "field", "analyst"])
      assert.ok(available(node).includes(recommend(node, job)))

  assert.deepEqual(available(table(["A"], [[1]])), ["table", "dashboard"])
  assert.equal(recommend({ type: "Table", id: "bad", columns: ["A"], rows: [[1, 2]] }, "sales"), null)
})

test("TransformView renders derived nodes through the host render and handles fallbacks", async () => {
  const source = fs
    .readFileSync(new URL("./transform-view.jsx", import.meta.url), "utf8")
    .replace("./transforms.js", new URL("./transforms.js", import.meta.url).href)
  const module = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`)
  const { TransformView } = module
  assert.equal(typeof TransformView, "function")

  const calls = []
  const render = (node) => {
    calls.push(node)
    return { rendered: node }
  }

  const original = structuredClone(monthly)
  const bar = TransformView({ node: monthly, view: "bar", render })
  assert.equal(calls.length, 1)
  assert.equal(bar.rendered, calls[0])
  assert.equal(calls[0].type, "Chart")
  assert.equal(calls[0].variant, "bar")
  assert.deepEqual(monthly, original)

  const line = TransformView({ node: monthly, view: "line", render })
  assert.equal(line.rendered.variant, "line")

  const mapResult = TransformView({ node: places, view: "map", render })
  assert.equal(mapResult.rendered.type, "GeoMap")

  const dashboard = TransformView({ node: products, view: "dashboard", render })
  assert.equal(dashboard.rendered.type, "Container")

  const before = calls.length
  assert.equal(TransformView({ node: monthly, view: "table", render }), null)
  assert.equal(TransformView({ node: products, view: "line", render }), null)
  assert.equal(TransformView({ node: monthly, view: "map", render }), null)
  assert.equal(TransformView({ node: { type: "Text", id: "x", text: "hi" }, view: "bar", render }), null)
  assert.equal(TransformView({ node: monthly, view: "bar" }), null)
  assert.equal(calls.length, before)
  assert.ok(!/\b(?:useEffect|useState|useLayoutEffect|useRef|useMemo|useCallback|fetch|setTimeout|setInterval)\b/.test(source))
})
