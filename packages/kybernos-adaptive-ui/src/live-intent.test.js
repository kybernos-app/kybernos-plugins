import test from "node:test"
import assert from "node:assert/strict"
import { intent } from "./live-intent.js"
test("local feed requests and view changes", () => {
  for (const [text, feed, view] of [
    ["Affiche-moi l’EUR/USD en direct", "fx", "line"],
    ["Passe en chandeliers", "fx", "candle"],
    ["Météo à Paris", "weather", "line"],
    ["historique eur/usd en tableau", "stats", "table"],
    ["simule un suivi de stock", "inventory", "bar"],
    ["simule les ventes en barres", "sales", "bar"],
  ])
    assert.deepEqual(intent(text, "fx"), { feed, view }, text)
})
test("unavailable sources and instructions are not actions", () => {
  for (const text of [
    "mes ventes",
    "stocks",
    "météo Londres",
    "ne passe pas en tableau",
    "achète EUR/USD",
    "https://example.org",
    "en chandeliers",
    "EUR/USD et BTC/USD",
    "",
  ])
    assert.equal(intent(text, "weather"), null, text)
})
