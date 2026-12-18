import assert from "node:assert/strict"
import test from "node:test"
import { apply, comparison, protocol, sales } from "../index.js"
import { patch, validate } from "./contract.js"
import { decode, project, reconstruct } from "./store.js"

const node = {
  type: "Explore", id: "overview", title: "Ventes", columns: ["Mois", "Ville", "Canal", "Ventes"],
  rows: [["Jan", "Paris", "Web", 100], ["Fév", "Lyon", "Boutique", -1.5]],
  measure: 3, group: 1, series: 0, unit: "€", views: ["metrics", "bars", "trend", "table"],
}
const root = { ...sales, id: "report", body: [node] }
const parse = (value) => decode(JSON.stringify(value))
const replace = (value, path = "/body/0") => ({ op: "replace", path, value })
const change = (value) => ({
  type: "KabyPatch", version: "0.9", target: root.id, baseRevision: 0,
  ops: [{ op: "test", path: "/body/0/id", value: node.id }, replace(value)],
})

test("Explore: native create and whole replacement replay in either order without mutating the source", () => {
  assert.equal(protocol, "0.9")
  const card = parse(root)
  assert.deepEqual(card, root)
  const next = { ...node, filters: [[2, "Web"]], views: ["table"] }
  const edit = parse(change(next))
  for (const events of [[card, edit], [edit, card]]) {
    const nodes = events.map((event, i) => ({
      kind: "assistant", messageId: String(i),
      blocks: [{ kind: "text", text: ["```kaby-ui", JSON.stringify(event), "```"].join("\n") }],
    }))
    assert.deepEqual(reconstruct(nodes, edit).versions, [root, { ...root, body: [next], revision: 1 }])
  }
  const result = project([card, edit]).versions.at(-1)
  edit.ops[1].value.rows[0][3] = 0
  assert.deepEqual(result.body, [next])
  assert.deepEqual(card, root)
})

test("Explore: support nested replacements, optional filters and boundary sizes", () => {
  const nested = { ...root, body: [{ type: "Container", id: "panel", items: [node] }] }
  const first = patch(nested, [{ op: "add", path: "/body/0/items/0/filters", value: [[1, "Paris"], [0, "Jan"]] }])
  const second = patch(first, [replace([], "/body/0/items/0/filters")])
  assert.deepEqual(second.body[0].items[0].filters, [])
  const small = { ...node, columns: ["Ventes", "Ville", "Mois"], rows: [[0, "Lyon", "Jan"]], measure: 0, series: 2, views: ["bars"] }
  assert.deepEqual(patch(second, [replace(small, "/body/0/items/0")]).body[0].items, [small])
  const large = { ...node, columns: [...node.columns, "Pays", "Zone"], rows: Array(60).fill([...node.rows[0], "France", "Nord"]) }
  assert.deepEqual(parse({ ...root, body: [large] }).body, [large])
})

test("Explore: invalid creates and replacements rejected atomically", () => {
  for (const overrides of [
    { columns: ["A", "B"] }, { columns: Array.from("ABCDEFG") }, { columns: ["A", "B", "A", "C"] },
    { rows: [] }, { rows: Array(61).fill(node.rows[0]) }, { rows: [["Jan", "Paris", 2]] },
    { rows: [["Jan", "Paris", 1, 2]] }, { rows: [["Jan", "Paris", "Web", "2"]] },
    { measure: -1 }, { measure: 4 }, { measure: 1.5 }, { group: 0 }, { series: 3 }, { group: "1" },
    { series: 4 }, { views: [] }, { views: ["chart"] }, { views: ["bars", "bars"] },
    { filters: null }, { filters: [[2, "web"]] }, { filters: [[3, 100]] }, { filters: [[1, "Web"]] },
    { filters: [["2", "Web"]] }, { filters: [[2, "Web", 1]] }, { filters: [[2, "Web"], [2, "Boutique"]] },
    { filters: [[4, "Web"]] }, { unit: 5 }, { title: null }, { callback: "unknown" },
  ]) {
    const invalid = { ...node, ...overrides }
    assert.throws(() => parse({ ...root, body: [invalid] }), TypeError)
    const edit = parse(change(invalid))
    edit.ops.unshift(replace("Changed", "/body/0/title"))
    const state = project([root, edit])
    assert.deepEqual(state.versions, [root])
    assert.match(state.states.get(edit), /refusée/)
  }
  assert.throws(() => validate({ ...root, body: [{ ...node, rows: [["Jan", "Paris", "Web", Infinity]] }] }), TypeError)
  assert.throws(() => patch(root, [replace({ ...node, id: "other" })]), TypeError)
  assert.throws(() => patch(root, [replace({ type: "Text", id: node.id, text: "Other" })]), TypeError)
  assert.throws(() => patch(root, [replace(0, "/body/0/group")]), TypeError)
  assert.equal(root.body[0].title, "Ventes")
})

test("Explore is 0.9 only; existing chart patch and whole-node restrictions remain intact", () => {
  assert.throws(() => parse({ ...root, version: "0.8" }), TypeError)
  assert.throws(() => patch(sales, [replace(sales.body[0])]), TypeError)
  assert.equal(project([sales, comparison]).versions[1].body[2].variant, "bar")
})

test("agent guidance emits executable Explore demo and follow-up", { skip: process.env.KABYCARD_ENABLED === "0" }, () => {
  let prompt
  apply({ effect: (fn) => fn(), systemPrompt: { section: ({ text }) => { prompt = text } } })
  const examples = Array.from(prompt.matchAll(/```kaby-ui\n([^\n]+)\n```/g), ([, json]) => decode(json))
  const card = examples.find((e) => e.body?.[0].type === "Explore")
  const edit = examples.find((e) => e.target === card.id)
  assert.deepEqual(project([card, edit]).versions[1].body[0].filters, [[2, "Web"]])
})
