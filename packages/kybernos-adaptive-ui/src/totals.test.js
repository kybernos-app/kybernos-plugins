import assert from "node:assert/strict"
import test from "node:test"
import { project, watchTotals } from "./totals.js"
const a = { db: "a", key: "contact", count: 0, label: "private" }
test("only explicit local totals for one database, no raw fields", () => {
  assert.deepEqual(project([a, { ...a, db: "b", count: 5 }], "a", ["contact"]), [["Contacts", 0]])
  for (const invalid of [[], [a, a], [{ ...a, count: -4 }], [{ ...a, count: "1" }], [{ ...a, db: "b" }]])
    assert.throws(() => project(invalid, "a", ["contact"]))
  for (const keys of [["constructor"], ["contact", "contact"], []])
    assert.throws(() => project([a], "a", keys))
})
test("pause, abort, discard late values and coalesce concurrent reads", async () => {
  const doc = new EventTarget(),
    calls = [],
    events = [],
    timers = new Map()
  const clock = {
    setTimeout(fn, ms) {
      timers.set(fn, ms)
      return fn
    },
    clearTimeout(fn) {
      timers.delete(fn)
    },
  }
  const params = {
    doc,
    clock,
    seconds: 30,
    read: (signal) => new Promise((resolve) => calls.push({ resolve, signal })),
    publish: (v) => events.push(v),
  }
  assert.throws(() => watchTotals({ ...params, seconds: 1 }))
  const w = watchTotals(params)
  w.refresh()
  assert.equal(calls.length, 1)
  doc.hidden = true
  doc.dispatchEvent(new Event("visibilitychange"))
  assert.ok(calls[0].signal.aborted)
  calls[0].resolve(55)
  await Promise.resolve()
  assert.deepEqual(events, [undefined])
  assert.equal(timers.size, 0)
  doc.hidden = false
  doc.dispatchEvent(new Event("visibilitychange"))
  calls[1].resolve(12)
  await Promise.resolve()
  assert.equal(events.at(-1).data, 12)
  assert.equal([...timers.values()][0], 30000)
  ;[...timers.keys()][0]()
  assert.equal(calls.length, 3)
  w.stop()
  calls[2].resolve(6)
  await Promise.resolve()
  assert.equal(events.at(-1).data, 12)
  assert.equal(timers.size, 0)
})
