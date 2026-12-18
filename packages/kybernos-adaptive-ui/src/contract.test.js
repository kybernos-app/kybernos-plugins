import assert from "node:assert/strict"
import test from "node:test"
import { catalog, patch, validate } from "./contract.js"
import { decode, project } from "./store.js"

const chart = { id: "trend", type: "Chart", variant: "line", labels: ["Jan", "Feb"], values: [300, 450] }
const sales = { type: "KabyCard", version: "0.2", id: "sales", revision: 0, body: [chart] }
const append = (value) => ({ op: "add", path: "/body/-", value })
const table = { id: "data", type: "Table", columns: ["Month", "Sales"], rows: [["Jan", 300]] }
const replace = (path, value) => ({ op: "replace", path, value })
const bars = replace("/body/0/variant", "bar")

const source = { kind: "demo", label: "Données de démonstration" }
const edit = { type: "KabyPatch", target: sales.id, baseRevision: 0, ops: [bars] }

test("only newer roots require a closed, human-readable source", () => {
  assert.throws(() => validate({ ...sales, source }), TypeError)
  for (const version of ["0.3", "0.5"]) {
    const root = { ...sales, version }
    assert.throws(() => validate(root), TypeError)
    for (const kind of ["demo", "user", "tool"]) {
      const card = { ...root, source: { ...source, kind } }
      assert.deepEqual(decode(JSON.stringify(card)), card)
    }
    for (const invalid of [null, [], {}, { kind: "demo" }, { ...source, kind: "web" }, { ...source, id: "abc" }])
      assert.throws(() => validate({ ...root, source: invalid }), TypeError)
    for (const label of [null, 42, "", "  ", "x".repeat(121), "https://example.org", "//example.org", "example.org",
      "mailto:demo@example.org", "Bearer sample", "sk-test-example", "id_123", "01234567-89ab-cdef-0123-456789abcdef"])
      assert.throws(() => validate({ ...root, source: { ...source, label } }), TypeError)
    const card = { ...root, source }
    for (const path of ["/source", "/source/kind", "/source/label", "/body/0/source"])
      for (const op of ["add", "replace", "remove"])
        assert.throws(() => patch(card, [bars, { op, path, value: source }]), TypeError)
    assert.deepEqual(card.body, [chart])
  }
})

test("only same-version patches apply, including out-of-order delivery", () => {
  for (const version of ["0.2", "0.3", "0.5"]) {
    const root = version === "0.2" ? sales : { ...sales, version, source }
    for (const patchVersion of ["0.2", "0.3", "0.5"]) {
      const event = decode(JSON.stringify({ ...edit, version: patchVersion }))
      const result = project([event, root])
      if (version === patchVersion) assert.deepEqual(result.versions, [root, patch(root, [bars])])
      else {
        assert.deepEqual(result.versions, [root])
        assert.match(result.states.get(event), /refusée/)
      }
    }
  }
  for (const version of ["0.4", "1.0", 0.3]) {
    assert.throws(() => decode(JSON.stringify({ ...edit, version })))
    assert.throws(() => validate({ ...sales, version, source }), TypeError)
  }
})

test("switch sales to bars and add comparison in one immutable revision", () => {
  const previous = [250, 400]
  const result = patch(sales, [
    { op: "test", path: "/id", value: "sales" },
    { op: "test", path: "/body/0/id", value: "trend" },
    bars,
    { op: "add", path: "/body/0/previous", value: previous },
  ])
  previous[0] = 0
  assert.deepEqual(result, {
    ...sales,
    revision: 1,
    body: [{ ...chart, variant: "bar", previous: [250, 400] }],
  })
  assert.equal(sales.revision, 0)
  assert.equal(chart.variant, "line")
  assert.equal(chart.previous, undefined)
})

test("append a table and another node in one immutable revision", () => {
  const input = structuredClone(table)
  const note = { type: "Text", id: "note", text: "Sales" }
  const result = patch(sales, [bars, append(input), append(note)])
  input.rows[0][1] = 0
  assert.deepEqual(result, { ...sales, revision: 1, body: [{ ...chart, variant: "bar" }, table, note] })
  assert.deepEqual(sales.body, [chart])
  assert.equal(sales.revision, 0)
})

test("invalid appends, duplicate ids and failed later edits roll back the whole patch", () => {
  const before = structuredClone(sales)
  for (const operation of [
    append({ ...table, rows: [[1]], id: "bad" }),
    append({ ...table, id: "extra", extra: true }),
    append({ ...table, id: "sales" }),
    append(table),
    append({ type: "Container", id: "group", items: [chart] }),
    replace("/body/1/id", "changed"),
    replace("/body/-", table),
    { ...append(table), path: "/body/0/items/-" },
    { ...append(table), path: "/body/1" },
  ]) {
    assert.throws(() => patch(sales, [bars, append(table), operation]), TypeError)
    assert.deepEqual(sales, before)
  }
})

test("all catalog types and nested data edits, including a coordinated series resize", () => {
  const items = [
    chart,
    { id: "heading", type: "Text", text: "Sales", tone: "title" },
    { id: "total", type: "Metric", label: "Total", value: 750, unit: "EUR" },
    { id: "photos", type: "Carousel", items: [{ id: "first", type: "Image", asset: "alba", alt: "Alba" }] },
    table,
    { id: "invoice", type: "Form", label: "Price", amount: 10, tax: 20 },
    { id: "goal", type: "Progress", label: "Goal", value: 100 },
    { id: "cta", type: "Action", label: "Compare", action: "compare" },
  ]
  const card = { ...sales, body: [{ id: "group", type: "Container", items, layout: "stack" }] }
  assert.equal(validate(card), card)
  assert.equal(Object.keys(JSON.parse(JSON.stringify(catalog)).fields).length, 23)
  assert.ok(catalog.fields.Live)
  assert.ok(catalog.fields.Explore)
  const result = patch(card, [
    replace("/body/0/items/0/labels", ["Q1"]),
    replace("/body/0/items/0/values", [750]),
  ])
  assert.deepEqual(result.body[0].items[0].values, [750])
})

test("reject invalid roots, closed fields, mismatched data and nested duplicate ids", () => {
  assert.equal(catalog.root.version, "0.2")
  for (const change of [
    { revision: -1 },
    { revision: 0.1 },
    { id: "9bad" },
    { version: "0.1" },
    { version: 0.2 },
    { extra: 1 },
  ]) {
    assert.throws(() => validate({ ...sales, ...change }), TypeError)
  }
  for (const node of [
    { ...chart, variant: "pie" },
    { ...chart, values: [0, Infinity] },
    { ...chart, labels: ["Jan"] },
    { ...chart, onclick: "alert()" },
    { ...chart, id: "a".repeat(41) },
    { ...chart, type: "constructor" },
    { type: "Container", id: "trend", items: [chart] },
    { type: "Carousel", id: "slides", items: [chart] },
    { type: "Progress", id: "goal", label: "Goal", value: 101 },
    { type: "Table", id: "data", columns: ["A"], rows: [[1, 2]] },
    { type: "Image", id: "pic", asset: "external", alt: "Photo" },
    { type: "Action", id: "go", label: "Click", action: "script" },
  ])
    assert.throws(() => validate({ ...sales, body: [node] }), TypeError)
})

test("invalid operations roll back earlier edits", () => {
  const before = structuredClone(sales)
  for (const operation of [
    { op: "test", path: "/body/0/id", value: "other" },
    { op: "add", path: "/body/0/previous", value: [1] },
    { op: "remove", path: "/body/0/variant", value: null },
    replace("/body/0/previous", [1, 2]),
    replace("/body/0/id", "x"),
    replace("/revision", 3),
    replace("/body/00/variant", "bar"),
    replace("/body/0/values/0", 2),
    replace("/body/0/type", "Text"),
    { op: "add", path: "/body/0/constructor", value: "x" },
    { ...bars, extra: true },
  ]) {
    assert.throws(() => patch(sales, [bars, operation]), TypeError)
    assert.deepEqual(sales, before)
  }
})
