import { test } from "node:test"
import assert from "node:assert/strict"
import { check, count, empty, load, payload, record, setConsent } from "./usage.js"

const now = Date.UTC(2026, 11, 18, 10)
const yesterday = now - 86400000
const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

test("nothing is counted without consent", () => {
  const s = record(empty(), "shown", "Chart", now)
  assert.deepEqual(s.days, {})
  const st = memory()
  count("shown", "Chart", st)
  assert.deepEqual(load(st).days, {})
})

test("with consent, daily totals per event and card type", () => {
  let s = setConsent(empty(), true)
  s = record(s, "shown", "Chart", yesterday)
  s = record(s, "shown", "Chart", yesterday)
  s = record(s, "revised", "Chart", yesterday)
  s = record(s, "pinned", "Secret customer list", yesterday)
  s = record(s, "anything", "Chart", yesterday)
  assert.deepEqual(s.days["2026-12-17"], { "shown:Chart": 2, "revised:Chart": 1, "pinned:none": 1 })
})

test("turning consent off deletes what was counted", () => {
  let s = record(setConsent(empty(), true), "shown", "Table", yesterday)
  s = setConsent(s, false)
  assert.deepEqual(s, { schema: 1, consent: false, days: {} })
})

test("the payload holds complete days only, and passes the check", () => {
  let s = setConsent(empty(), true)
  s = record(s, "shown", "Table", yesterday)
  s = record(s, "shown", "Table", now)
  const p = payload(s, { plugin: "1.1.0", now })
  assert.deepEqual(p, { schema: 1, plugin: "1.1.0", days: [{ day: "2026-12-17", counts: { "shown:Table": 1 } }] })
})

test("the check fails as soon as a value, a text or an identifier gets in", () => {
  const ok = { schema: 1, plugin: "1.1.0", days: [{ day: "2026-12-17", counts: { "shown:Chart": 3 } }] }
  assert.equal(check(ok), true)
  const bad = [
    { ...ok, model: "gpt" },
    { ...ok, days: [{ ...ok.days[0], values: [120, 180, 150] }] },
    { ...ok, days: [{ day: "2026-12-17", counts: { "shown:Chart:120": 1 } }] },
    { ...ok, days: [{ day: "2026-12-17", counts: { "shown:Ventes de lundi": 1 } }] },
    { ...ok, days: [{ day: "2026-12-17", counts: { "prompt:Chart": 1 } }] },
    { ...ok, days: [{ day: "2026-12-17", counts: { "shown:Chart": "120 €" } }] },
    { ...ok, days: [{ day: "2026-12-17", counts: { "shown:Chart": 1.5 } }] },
    { ...ok, days: [{ day: "lundi", counts: {} }] },
    { ...ok, plugin: "https://example.com" },
  ]
  for (const b of bad) assert.throws(() => check(b), /usage payload refused/, JSON.stringify(b))
})

test("a broken store reads as empty and never throws", () => {
  const st = memory()
  st.setItem("kybernos-adaptive-ui:usage:v1", "{not json")
  assert.deepEqual(load(st), empty())
  assert.doesNotThrow(() => count("shown", "Chart", { getItem: () => { throw new Error("x") }, setItem() {} }))
})
