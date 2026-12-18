import { test } from "node:test"
import assert from "node:assert/strict"
import { check } from "./experience.js"
import { shareOnce } from "./share.js"
import { load, record, save, setConsent, empty } from "./usage.js"

const now = Date.UTC(2026, 11, 18, 10)
const day = 86400000
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const view = { id: "mine:x", kept: true, size: "small", db: "d", metrics: [{ object: "o", label: "M. Dupont" }] }
const setup = (send = true) => {
  const storage = memory()
  save(record(record(setConsent(empty(), true, send), "kept", "none", now - day), "shown", "Chart", now), storage)
  const seen = []
  const page = { ok: true }
  const go = (at = now, views = [view]) => shareOnce({ plugin: "1.12.0-rc.1", now: at, storage, views: async () => views, tables: async () => null,
    send: async (_, o) => { const b = JSON.parse(o.body); if (b.op === "send") seen.push(b.report); return { ok: page.ok, headers: new Headers({ "content-type": "application/json" }), json: async () => ({ ok: true }) } } })
  return { storage, seen, page, go }
}

test("a yes given before sending existed sends nothing", async () => {
  const { go, seen } = setup(false)
  assert.equal(await go(), false)
  assert.deepEqual(seen, [])
})

test("finished days and shapes go once, with no name in them", async () => {
  const { go, seen, storage } = setup()
  assert.equal(await go(), true)
  assert.deepEqual(seen[0].days, [{ day: "2026-12-17", counts: { "kept:none": 1 } }])
  assert.equal(check(seen[0]), true)
  assert.ok(!JSON.stringify(seen).includes("Dupont"))
  assert.equal(await go(), false, "once a day")
  assert.equal(await go(now + day), true, "the next day, only what is new")
  assert.deepEqual([seen[1].days.map((d) => d.day), seen[1].widgets], [["2026-12-18"], []])
  assert.equal(await go(now + 2 * day), false)
  assert.equal(load(storage).days["2026-12-17"]["kept:none"], 1, "the person still sees what was counted")
})

test("a failed day is sent the next one, and unticking forgets everything", async () => {
  const { go, seen, storage, page } = setup()
  page.ok = false
  assert.equal(await go(), false)
  page.ok = true
  assert.equal(await go(now + day), true)
  assert.equal(seen.at(-1).days.length, 2)
  save(setConsent(load(storage), false), storage)
  assert.deepEqual(load(storage), { schema: 1, consent: false, days: {} })
  assert.equal(await go(now + 3 * day), false)
})
