import assert from "node:assert/strict"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { openKept } from "../kept.mjs"
import { LIMIT, listPins, removePin, savePin } from "./pins.js"
import { changesOf, keepInSync, refreshViews, syncOnce } from "./sync.js"
import { keep, keptFor, ownViews } from "./trade-store.js"

const card = { type: "KabyCard", version: "0.2", id: "sales", revision: 3, body: [{ type: "Text", id: "label", text: "Ventes" }] }
const pin = (scope, title = "Ventes") => ({ key: JSON.stringify([scope, card.id]), title, card, variant: null })
const names = () => listPins().map((p) => JSON.parse(p.key)[0]).sort()

/** A computer (a real file) and as many browsers as needed: `in_(name)` puts the globals of that browser in place. */
function world(t) {
  const dir = mkdtempSync(join(tmpdir(), "kept-"))
  let clock = 1000
  t.mock.method(Date, "now", () => ++clock)
  const path = join(dir, "kept.json")
  const kept = openKept({ file: () => path })
  const browsers = {}
  const before = [globalThis.window, globalThis.localStorage]
  t.after(() => {
    rmSync(dir, { recursive: true, force: true })
    for (const [i, name] of ["window", "localStorage"].entries()) if (before[i] === undefined) delete globalThis[name]
    else globalThis[name] = before[i]
  })
  const in_ = (name) => {
    const data = (browsers[name] ??= new Map())
    globalThis.window = new EventTarget()
    globalThis.localStorage = window.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)), removeItem: (k) => void data.delete(k) }
    return data
  }
  const asked = []
  // As over the wire: JSON both ways.
  const ask = async (changes) => (asked.push(changes), JSON.parse(JSON.stringify(kept.sync(JSON.parse(JSON.stringify(changes))))))
  return { dir, path, kept, in_, ask, asked }
}

test("two browsers that each had their own pins end with all of them, and a removal goes everywhere", async (t) => {
  const { in_, ask, asked, path } = world(t)
  in_("chrome"), savePin(pin("a")), keep("shop:today", "table")
  in_("safari"), savePin(pin("b"))
  in_("chrome"), assert.equal(await syncOnce(ask), true)
  in_("safari"), await syncOnce(ask)
  assert.deepEqual([names(), keptFor("shop:today")], [["a", "b"], "table"])
  assert.equal(statSync(path).mode & 0o777, 0o600)
  removePin(pin("a").key), keep("shop:today", null), await syncOnce(ask)
  in_("chrome"), await syncOnce(ask)
  assert.deepEqual([names(), keptFor("shop:today")], [["b"], null])
  await syncOnce(ask)
  assert.deepEqual(asked.at(-1), { pins: [], gone: [], looks: {} }, "nothing to tell when nothing changed")
})

test("a pin replaced in one browser replaces the older one, never the other way round", async (t) => {
  const { in_, ask, kept } = world(t)
  in_("a"), savePin(pin("x", "Ancien")), await syncOnce(ask)
  const [old] = listPins()
  in_("b"), await syncOnce(ask), savePin(pin("x", "Nouveau")), await syncOnce(ask)
  in_("a"), await syncOnce(ask)
  assert.equal(listPins()[0].title, "Nouveau")
  assert.equal(kept.sync({ pins: [old] }).pins[0].title, "Nouveau")
})

test("no answer, or a choice made meanwhile, loses nothing", async (t) => {
  const { in_, ask } = world(t)
  in_("a"), savePin(pin("x"))
  await assert.rejects(syncOnce(async () => { throw Error("off") }))
  assert.deepEqual(names(), ["x"])
  let first = true
  await syncOnce(async (c) => { const r = await ask(c); if (first) { first = false; savePin(pin("y")) } return r })
  assert.deepEqual(names(), ["x", "y"])
  in_("b"), await syncOnce(ask)
  assert.deepEqual(names(), ["x", "y"])
})

test("damaged copies are never written over, in the browser or on the computer", async (t) => {
  const { in_, ask, asked, dir, path } = world(t)
  const data = in_("a")
  data.set("kabycard:pins:v1", "{")
  await assert.rejects(syncOnce(ask))
  assert.deepEqual([asked.length, data.get("kabycard:pins:v1")], [0, "{"])
  writeFileSync(path, "{broken")
  in_("b"), savePin(pin("x")), await syncOnce(ask)
  assert.deepEqual(names(), ["x"])
  const aside = readdirSync(dir).find((f) => f.includes("damaged"))
  assert.equal(readFileSync(join(dir, aside), "utf8"), "{broken")
})

test("no room on the computer: what does not fit is put aside in the browser, never dropped in silence", async (t) => {
  const { in_, ask } = world(t)
  in_("a")
  for (let i = 0; i < LIMIT; i++) savePin(pin("a" + i))
  await syncOnce(ask)
  const data = in_("b")
  savePin(pin("b")), await syncOnce(ask)
  assert.equal(listPins().length, LIMIT)
  assert.deepEqual(JSON.parse(data.get("kybernos-adaptive-ui:no-room:v1")).map((p) => p.key), [pin("b").key])
})

test("the computer takes only what is sound", (t) => {
  const { kept, path } = world(t)
  const r = kept.sync({ pins: [null, {}, { ...pin("x"), at: 1, extra: 1 }, { ...pin("x"), key: "bad", at: 1 }], gone: ["bad", 3], looks: { "../x": "bar", "shop:today": "pie" } })
  assert.deepEqual(r, { ok: true, pins: [], looks: {}, left: [] })
  assert.equal(existsSync(path), false)
  for (const odd of [{ pins: 3 }, { gone: "a" }, { looks: [] }]) assert.equal(kept.sync(odd).ok, true)
})

test("a widget removed in another browser leaves this one, and a press made meanwhile wins", async (t) => {
  t.after(() => ownViews.set(undefined))
  const read = t.mock.fn(async () => [{ id: "b" }])
  await refreshViews(read)
  assert.equal(read.mock.callCount(), 0, "no card asked yet")
  const first = [{ id: "a" }, { id: "b" }]
  ownViews.set(first), await refreshViews(read)
  assert.deepEqual(ownViews.get(), [{ id: "b" }])
  const same = ownViews.get()
  await refreshViews(read)
  assert.equal(ownViews.get(), same, "nothing is drawn again when nothing changed")
  const pressed = [{ id: "c" }]
  await refreshViews(async () => (ownViews.set(pressed), first))
  assert.deepEqual(ownViews.get(), pressed)
})

test("changes are the difference with the last state seen", () => {
  assert.deepEqual(changesOf({ pins: [{ key: "a", at: 2 }, { key: "b", at: 1 }], looks: { x: "bar" } }, { pins: { a: 1, b: 1, c: 1 }, looks: { y: "line" } }), { pins: [{ key: "a", at: 2 }], gone: ["c"], looks: { x: "bar", y: null } })
})

test("it runs at once, after a choice and on the way back to the window, then stops", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 10000 })
  const before = [globalThis.window, globalThis.document, globalThis.localStorage]
  const data = new Map()
  globalThis.window = new EventTarget()
  globalThis.localStorage = window.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" })
  t.after(() => ["window", "document", "localStorage"].forEach((n, i) => (before[i] === undefined ? delete globalThis[n] : (globalThis[n] = before[i]))))
  const run = t.mock.fn(async () => {})
  const settle = () => new Promise((r) => setImmediate(r))
  const stop = keepInSync(run)
  await settle()
  assert.equal(run.mock.callCount(), 1)
  window.dispatchEvent(new Event("focus")), await settle()
  assert.equal(run.mock.callCount(), 1, "not twice in five seconds")
  savePin(pin("a")), keep("shop:today", "line"), t.mock.timers.tick(400), await settle()
  assert.equal(run.mock.callCount(), 2, "two choices, one exchange")
  t.mock.timers.tick(6000), window.dispatchEvent(new Event("focus")), await settle()
  assert.equal(run.mock.callCount(), 3)
  stop(), savePin(pin("b")), t.mock.timers.tick(6000), window.dispatchEvent(new Event("focus")), await settle()
  assert.equal(run.mock.callCount(), 3)
})
