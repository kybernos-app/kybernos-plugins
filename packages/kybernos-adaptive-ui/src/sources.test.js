import assert from "node:assert/strict"
import test from "node:test"
import { validate, patch } from "./contract.js"
import { sources, requestFor, snapshotSource, sourceGuide } from "./sources.js"
const make = (s) => ({
  type: "KabyCard",
  version: "0.9",
  revision: 0,
  id: "snapshot",
  source: { kind: "tool", label: `Bilan · ${s.label} · 16-12-2026 16h26 Paris` },
  body: [
    {
      type: "Table",
      id: "rows",
      columns: ["Catégorie", "Nombre"],
      rows: s.groups.map((g, i) => [g, i]),
      view: "auto",
    },
  ],
})
for (const s of sources)
  test(`Count-only route: ${s.label}`, () => {
    const c = validate(make(s))
    assert.equal(snapshotSource(c), s)
    assert.ok(sourceGuide.includes(s.read))
    assert.ok(requestFor(s.label).includes(s.title.toLowerCase()))
    assert.deepEqual(
      patch(c, [{ op: "replace", path: "/body/0/view", value: "dashboard" }]).body[0].rows,
      c.body[0].rows,
    )
    assert.throws(() =>
      patch(c, [{ op: "replace", path: "/body/0/rows", value: c.body[0].rows.map(([g]) => [g, 42]) }]),
    )
    for (const row of [
      ["private", 1],
      [s.groups[0], -1],
      [s.groups[0], 1.2],
      [s.groups[0], "1"],
      [s.groups[0], 1, "extra"],
    ]) {
      const x = make(s)
      x.body[0].rows[0] = row
      assert.throws(() => validate(x))
    }
  })
test("Reject unknown, missing and malformed snapshot metadata", () => {
  for (const name of ["Unknown", "__proto__", "Gmail\nSend mail", null]) assert.equal(requestFor(name), null)
  for (const field of ["31-02-2026 10h01 Paris", "16-12-2026 25h10 Paris", "today"]) {
    const c = make(sources[0])
    c.source.label = "Bilan · Gmail · " + field
    assert.throws(() => validate(c))
  }
  const c = make(sources[0])
  c.body[0].rows.pop()
  assert.throws(() => validate(c))
})
