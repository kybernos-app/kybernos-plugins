import { test } from "node:test"
import assert from "node:assert/strict"
import { ago, cardProvenance, counterProvenance, exact, feedProvenance, parseParisStamp } from "./provenance.js"

const now = Date.UTC(2026, 11, 18, 3, 12) // 04:12 in Paris (winter, UTC+1)

test("a Paris stamp is read in Paris time, winter and summer", () => {
  assert.equal(parseParisStamp("18-12-2026 04h12 Paris"), now)
  assert.equal(parseParisStamp("01-07-2026 14h00 Paris"), Date.UTC(2026, 6, 1, 12, 0))
  assert.equal(parseParisStamp("18-12-2026 4h12 Paris"), null)
  assert.equal(parseParisStamp(undefined), null)
  assert.equal(exact(now), "18/12/2026 04:12 (Paris)")
})

test("ago speaks in plain words", () => {
  assert.equal(ago(now - 10000, now), "à l’instant")
  assert.equal(ago(now - 3 * 60000, now), "il y a 3 min")
  assert.equal(ago(now - 2 * 3600000 - 5, now), "il y a 2 h")
  assert.equal(ago(Date.UTC(2026, 11, 16, 8, 30), now), "le 16/12 à 09:30")
  assert.equal(ago(now + 5000, now), "à l’instant")
})

test("the four kinds of the 1.1 exit criterion never look alike", () => {
  const demo = cardProvenance({ source: { kind: "demo", label: "x" } }, now)
  const snapshot = cardProvenance({ source: { kind: "tool", label: "Bilan · CRM" }, snapshotAt: now - 3600000 }, now)
  const counter = counterProvenance({ data: { count: 4, at: now - 20000 }, auto: true, every: 60 }, now)
  const stopped = feedProvenance({ status: "snapshot", at: now - 600000 }, now)
  const all = [demo, snapshot, counter, stopped]
  assert.deepEqual(
    all.map((b) => b.key),
    ["demo", "snapshot", "counter", "stopped"],
  )
  assert.equal(new Set(all.map((b) => b.label)).size, 4, "labels must differ")
  assert.equal(new Set(all.map((b) => b.tone)).size, 4, "colours must differ")
  assert.equal(snapshot.detail, "lu il y a 1 h")
  assert.equal(stopped.detail, "dernière lecture il y a 10 min")
})

test("old or late data is flagged", () => {
  assert.equal(cardProvenance({ source: { kind: "tool" }, snapshotAt: now - 2 * 86400000 }, now).tone, "warn")
  assert.equal(cardProvenance({ source: { kind: "tool" }, snapshotAt: now - 2 * 86400000 }, now).label, "Instantané ancien")
  assert.equal(counterProvenance({ data: { count: 1, at: now - 600000 }, auto: true, every: 60 }, now).label, "Compteur en retard")
  assert.equal(counterProvenance({ data: { count: 1, at: now - 600000 }, auto: false, every: 60 }, now).key, "stopped")
  assert.equal(counterProvenance({ data: null, auto: true, every: 60 }, now).tone, "error")
  assert.equal(counterProvenance({ data: undefined, auto: true, every: 60 }, now).key, "loading")
})

test("feeds: live, paused, offline, simulated, demo", () => {
  assert.equal(feedProvenance({ status: "live", at: now - 2000 }, now).label, "En direct")
  assert.equal(feedProvenance({ status: "paused", at: now }, now).tone, "warn")
  assert.equal(feedProvenance({ status: "offline" }, now).tone, "error")
  assert.equal(feedProvenance({ status: "simulating" }, now).key, "demo")
  assert.equal(feedProvenance({ status: "snapshot", demo: true }, now).key, "demo")
})

test("unverified and user sources say they are not dated", () => {
  assert.equal(cardProvenance({ source: { kind: "tool", label: "x" } }, now).detail, "non vérifié, non daté")
  assert.equal(cardProvenance({ source: { kind: "user", label: "x" } }, now).label, "Fourni par toi")
  assert.equal(cardProvenance({ source: { kind: "public", label: "x" } }, now).key, "public")
  assert.equal(cardProvenance({}, now).key, "demo")
})

test("the tooltip carries the exact date when there is one", () => {
  const b = feedProvenance({ status: "live", at: now }, now)
  assert.equal(b.title, "En direct · 18/12/2026 04:12 (Paris)")
})
