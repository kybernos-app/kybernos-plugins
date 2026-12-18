// Adaptive UI 1.2: a Live card fed through a vault grant. The card holds a grant id, never a value, an address or an entry.
import assert from "node:assert/strict"
import test from "node:test"
import { validate } from "./contract.js"
import { cardProvenance, feedProvenance } from "./provenance.js"
import { loadVault } from "../feeds.mjs"
import { engine } from "../engine.mjs"
import { defaults, encode } from "./presets.js"
import { decimals, numberWith } from "./digits.js"

const GRANT = "kvf_" + "a".repeat(22)
const card = (node, source = { kind: "vault", label: "Stock API" }) => {
  const live = { type: "Live", id: "live", feed: "vault", view: "line", grant: GRANT, label: "Stock entrepôt", unit: "unités", every: 30, ...node }
  for (const k of Object.keys(live)) if (live[k] === undefined) delete live[k]
  return { type: "KabyCard", version: "0.9", id: "stock", revision: 0, source, body: [live] }
}

test("a vault feed card is valid only with its grant, label, rhythm and a vault source", () => {
  assert.doesNotThrow(() => validate(card({})))
  assert.throws(() => validate(card({ grant: "sk-live-123" })), /vault_feed grant/)
  assert.throws(() => validate(card({ grant: undefined })), /vault_feed grant/)
  assert.throws(() => validate(card({ label: " " })), /short label/)
  assert.throws(() => validate(card({ every: 5 })), /expected 15/)
  assert.throws(() => validate(card({ every: undefined })), /expected every/)
  assert.throws(() => validate(card({ view: "candle" })), /candles/)
  assert.throws(() => validate(card({}, { kind: "public", label: "Kraken" })), /vault source/)
  assert.throws(() => validate(card({ url: "https://api.example.com" })), /unknown field/)
})

test("the vault fields stay on vault feeds, and a vault source needs a Live feed", () => {
  const fx = { type: "KabyCard", version: "0.9", id: "fx", revision: 0, source: { kind: "public", label: "Kraken" }, body: [{ type: "Live", id: "l", feed: "fx", view: "line", grant: GRANT }] }
  assert.throws(() => validate(fx), /vault feed fields only/)
  const lone = { type: "KabyCard", version: "0.9", id: "t", revision: 0, source: { kind: "vault", label: "Stock API" }, body: [{ type: "Text", id: "x", text: "hello" }] }
  assert.throws(() => validate(lone), /vault requires a Live feed/)
})

test("the card head says « Ta source privée », unlike the other kinds", () => {
  const b = cardProvenance({ source: { kind: "vault", label: "Stock API" } }, Date.now())
  assert.equal(b.key, "vault")
  assert.equal(b.label, "Ta source privée")
  const others = ["demo", "public", "user", "tool"].map((kind) => cardProvenance({ source: { kind, label: "x" } }, Date.now()).label)
  assert.ok(!others.includes(b.label))
  assert.equal(feedProvenance({ status: "ended", at: null }, Date.now()).label, "Flux arrêté")
})

test("loadVault reads the page's own route and keeps numbers and times only", async (t) => {
  const seen = []
  t.mock.method(globalThis, "fetch", async (url, options) => {
    seen.push([url, options.credentials])
    return Response.json({ ok: true, feed: { ok: true, at: 2000, points: [{ t: 1000, v: "3" }, { t: 2000, v: 4 }], label: "x" } })
  })
  const data = await loadVault(GRANT, new AbortController().signal)
  assert.deepEqual(seen, [["/kybernos-vault/feed?id=" + GRANT, "same-origin"]])
  assert.deepEqual(data, { id: "vault", at: 2000, points: [{ t: 1000, v: 3 }, { t: 2000, v: 4 }] })
})

test("an ended grant is a final error with the reason, and the engine stops", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, feed: { ok: false, ended: "expired" } }))
  await assert.rejects(loadVault(GRANT), (e) => e.final === true && e.message === "Autorisation terminée · 2 h écoulées")
  const labels = []
  const hub = engine({ vault: { read: () => loadVault(GRANT), delay: 10 } }, (_data, label) => labels.push(label))
  hub.start("vault")
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(hub.active, null)
  assert.deepEqual(labels, ["Autorisation terminée · 2 h écoulées"])
})

test("no reading yet is a plain failure: the engine tries again", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, feed: { ok: true, at: 1, points: [], error: "site_status_500" } }))
  await assert.rejects(loadVault(GRANT), (e) => e.final !== true && e.message === "site_status_500")
})

// Live check 2026-12-18: the card of a vault feed crashed on screen (« TypeError: context »), because the list of styles did not know its kind.
test("every Live feed the contract accepts has a default style, so its card can draw", () => {
  for (const feed of ["fx", "stats", "weather", "inventory", "sales", "vault"]) {
    for (const view of ["line", "bar", "table"]) assert.ok(encode(feed, { ...defaults(feed), view }), feed + " " + view)
  }
  assert.throws(() => encode("vault", { ...defaults("vault"), view: "candle" }), /style/)
})

test("readings keep the decimals the service gave, so a rate that moves is seen moving", () => {
  const points = [{ v: 1.0719 }, { v: 1.07191 }, { v: 1.07195 }]
  assert.equal(decimals(points), 5)
  assert.deepEqual(points.map(({ v }) => numberWith(5)(v)), ["1,07190", "1,07191", "1,07195"])
  assert.equal(numberWith(decimals([{ v: 12 }, { v: 13 }]))(12), "12")
  assert.equal(numberWith(0)(12.5), "12,5")
  assert.equal(decimals([{ v: 1e-9 }]), 8)
})
