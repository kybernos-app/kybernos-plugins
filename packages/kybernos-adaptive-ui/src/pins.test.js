import assert from "node:assert/strict"
import test from "node:test"
import { listPins, removePin, savePin, subscribePins } from "./pins.js"

function browser(t) {
  const data = new Map()
  const previous = globalThis.window
  globalThis.window = new EventTarget()
  window.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  })
  return data
}

const card = {
  type: "KabyCard", version: "0.2", id: "sales", revision: 3,
  body: [{ type: "Text", id: "label", text: "Ventes" }],
}
const pin = (scope) => ({ key: JSON.stringify([scope, card.id]), title: "Ventes", card, variant: null })

test("snapshots persist revisions, trim titles and upsert by scope newest first", (t) => {
  browser(t)
  t.mock.method(Date, "now", () => 123)
  assert.deepEqual(listPins(), [])
  savePin(pin("a"))
  savePin({ ...pin("b"), variant: "bar" })
  savePin({ ...pin("a"), title: "  Total  ", variant: "table" })
  const pins = listPins()
  assert.deepEqual(pins, [
    { ...pin("a"), title: "Total", variant: "table", at: 123 },
    { ...pin("b"), variant: "bar", at: 123 },
  ])
  pins[1].card.revision = 42
  removePin(pin("a").key)
  assert.deepEqual(listPins(), [{ ...pin("b"), variant: "bar", at: 123 }])
})

test("a full store permits updates but never silently evicts", (t) => {
  browser(t)
  for (let i = 0; i < 12; i++) savePin(pin(String(i)))
  savePin({ ...pin("0"), variant: "line" })
  assert.throws(() => savePin(pin("extra")), /12/)
  assert.equal(listPins().length, 12)
  assert.equal(listPins()[0].variant, "line")
})

test("rejects malformed keys, titles, variants, cards and oversized UTF-8 snapshots", (t) => {
  const data = browser(t)
  assert.throws(() => savePin({ ...pin("a"), key: '["a","other"]' }), /Identifiant/)
  for (const key of ["bad", "[]", '["","sales"]', pin("a".repeat(300)).key]) {
    assert.throws(() => savePin({ ...pin("a"), key }), /Identifiant/)
    assert.throws(() => removePin(key), /Identifiant/)
  }
  for (const title of [null, " \n", "a".repeat(71)]) assert.throws(() => savePin({ ...pin("a"), title }), /titre/)
  assert.throws(() => savePin({ ...pin("a"), variant: "pie" }), /affichage/)
  assert.throws(() => savePin({ ...pin("a"), card: { ...card, revision: -1 } }), /carte/)
  const body = Array.from({ length: 8 }, (_, i) => ({ type: "Text", id: `t${i}`, text: "é".repeat(4000) }))
  assert.throws(() => savePin({ ...pin("a"), card: { ...card, body } }), /octets/)
  assert.equal(data.size, 0)
})

test("corruption blocks all changes without overwriting the original data", (t) => {
  const data = browser(t)
  savePin(pin("a"))
  const [key] = data.keys()
  const [saved] = listPins()
  for (const raw of ["", "{", "null", "{}", "[null]", JSON.stringify([saved, saved]),
    ...[{ at: -1 }, { extra: 1 }, { card: {} }, { variant: false }, { title: " " }].map((bad) =>
      JSON.stringify([{ ...saved, ...bad }]))]) {
    data.set(key, raw)
    assert.throws(listPins, /endommagées/)
    assert.throws(() => savePin(pin("b")), /endommagées/)
    assert.throws(() => removePin(saved.key), /endommagées/)
    assert.equal(data.get(key), raw)
  }
})

test("subscriptions follow local writes, other tabs and clear, but not failed writes or unrelated keys", (t) => {
  const data = browser(t)
  const changed = t.mock.fn()
  const stop = subscribePins(changed)
  const storage = (key) => window.dispatchEvent(Object.assign(new Event("storage"), { key }))
  savePin(pin("a"))
  const [key] = data.keys()
  removePin(pin("a").key)
  removePin(pin("a").key)
  storage("other")
  assert.equal(changed.mock.callCount(), 2)
  storage(key)
  storage(null)
  window.localStorage.setItem = () => { throw Error() }
  assert.throws(() => savePin(pin("b")), /stockage/)
  assert.equal(changed.mock.callCount(), 4)
  stop()
  storage(key)
  window.dispatchEvent(new Event(key))
  assert.equal(changed.mock.callCount(), 4)
  Object.defineProperty(window, "localStorage", { get() { throw Error() } })
  assert.throws(listPins, /indisponible/)
})
