import assert from "node:assert/strict"
import test from "node:test"
import { liveExample, livePatch } from "../index.js"
import { patch, validate, versions } from "./contract.js"
import { collect, reconstruct } from "./store.js"

const market = liveExample.body[0]
const card = (changes, source = liveExample.source) => ({
  ...liveExample, source, body: [{ ...market, ...changes }],
})

test("Live is 0.9 only and rejects custom destinations, credentials and data", () => {
  for (const version of versions.filter((v) => v !== "0.9")) {
    const root = { ...liveExample, version }
    if (version === "0.2") delete root.source
    assert.throws(() => validate(root), TypeError)
  }
  for (const fields of [
    { feed: undefined }, { view: null }, { view: "candles" }, { feed: "private" },
    { feed: "https://example.org" }, { url: "https://example.org" }, { token: "sample" },
    { headers: {} }, { values: [1] }, { refresh: true }, { id: "https://example.org" }, { id: "sk-example" },
  ]) assert.throws(() => validate(card(fields)), TypeError)
  assert.throws(() => validate({ ...liveExample, body: [{ type: "Text", id: "note", text: "Plain" }] }), TypeError)
})

test("each feed has one truthful source kind and only fx has candles", () => {
  for (const [feed, label] of Object.entries({
    fx: "Kraken", stats: "Frankfurter", weather: "Open-Meteo", inventory: "Simulation", sales: "Simulation",
  })) {
    const source = { kind: label === "Simulation" ? "demo" : "public", label }
    for (const view of ["line", "bar", "table", "candle"]) {
      const root = card({ feed, view }, source)
      if (view === "candle" && feed !== "fx") assert.throws(() => validate(root), TypeError)
      else assert.equal(validate(root), root)
    }
    for (const kind of ["demo", "public", "user", "tool"]) {
      if (kind !== source.kind) assert.throws(() => validate(card({ feed }, { kind, label })), TypeError)
    }
    if (source.kind === "public")
      assert.throws(() => validate(card({ feed }, { ...source, label: "Other" })), TypeError)
  }
})

test("view edits preserve identity and reject rebinding, even inside containers", () => {
  const root = { ...liveExample, body: [{ type: "Container", id: "group", items: [market] }] }
  const change = (key, value) => ({ op: "replace", path: `/body/0/items/0/${key}`, value })
  assert.deepEqual(patch(root, [change("view", "bar")]).body[0].items, [{ ...market, view: "bar" }])
  for (const op of [change("feed", "stats"), change("id", "new"), change("view", "unknown"),
    { op: "add", path: "/body/-", value: market }]) {
    assert.throws(() => patch(root, [change("view", "table"), op]), TypeError)
    assert.equal(market.view, "line")
  }
})

test("replaying settled fences out of order rebuilds one chart and one immutable revision", () => {
  const messages = [livePatch, liveExample, liveExample, livePatch].map((event, i) => ({
    kind: "assistant", messageId: `message${i}`,
    blocks: [{ kind: "text", text: ["```kaby-ui", JSON.stringify(event), "```"].join("\n") }],
  }))
  assert.equal(collect(messages).size, 1)
  for (const event of [liveExample, livePatch]) {
    const state = reconstruct(structuredClone(messages), event)
    assert.equal(state.conflict, false)
    assert.deepEqual(state.versions, [liveExample, {
      ...liveExample, revision: 1, body: [{ type: "Live", id: "market", feed: "fx", view: "candle" }],
    }])
  }
})
