import assert from "node:assert/strict"
import test from "node:test"
import { autoVariant, fromTable } from "./adapt.js"

const choose = (labels, variant) => autoVariant({ labels, values: labels.map((_, i) => i), variant })

test("recognizes time axes in French and English", () => {
  for (const labels of [
    ["Lun", "Mar", "Mer"], ["Janv.", "Févr.", "Mars"], ["Jan", "Feb", "Mar"],
    ["2026-01", "2026-02", "2026-03"], ["6 h", "9 h", "12 h"], ["Q1", "Q2", "Q3"],
  ]) assert.equal(choose(labels, "bar"), "line")
})

test("bars for categories and sparse series, explicit fallback for ambiguous axes", () => {
  assert.equal(choose(["Cartes", "Révisions", "Texte"], "line"), "bar")
  assert.equal(choose(["Jan", "Feb"], "line"), "bar")
  for (const variant of ["bar", "line"]) assert.equal(choose(["1", "2", "3"], variant), variant)
})

const table = { type: "Table", id: "sales", columns: ["Sales", "Day"], rows: [[-5, "Mon"], [0, "Tue"], [2, "Wed"]] }

test("infers either column order without mutating or aliasing table data", () => {
  const original = structuredClone(table)
  const chart = fromTable(table)
  assert.deepEqual(chart, { type: "Chart", id: "sales", labels: ["Mon", "Tue", "Wed"], values: [-5, 0, 2], variant: "line" })
  assert.deepEqual(fromTable({ ...table, columns: ["Day", "Sales"], rows: table.rows.map((r) => r.toReversed()) }), chart)
  chart.labels[0] = "changed"
  assert.deepEqual(table, original)
})

test("rejects identifiers, ragged, ambiguous and non-numeric inputs", () => {
  for (const header of ["ID", "Code postal", "Référence", "SKU", "user_id", "orderId"]) {
    assert.equal(fromTable({ ...table, columns: [header, "Day"] }), null)
  }
  for (const rows of [[], [[0, 1]], [[0]], [[0, ""]], [[Infinity, "A"]], [["5", "A"]], [[0, "A"], [1, "a"]]]) {
    assert.equal(fromTable({ ...table, rows }), null)
  }
  assert.equal(fromTable({ ...table, columns: ["Day", "Sales", "Costs"], rows: [["Mon", 3, 4]] }), null)
})
