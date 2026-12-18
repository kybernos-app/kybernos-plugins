import assert from "node:assert/strict"
import test from "node:test"
import { defaults, encode, decodeStyle, records, loadStyles, saveStyle, primary } from "./presets.js"
import { validate, patch } from "./contract.js"
import { liveExample } from "../index.js"
const style = { ...defaults("fx"), minutes: 15, overlay: "MM50", density: "compact", palette: "océan" }
const note = (content, n = 1) => ({
  content,
  source: "taught",
  kind: "preference",
  createdAt: new Date(n * 1000).toISOString(),
})
test("only presentation fields round trip; contexts cannot carry extra data", () => {
  for (const kind of [
    "fx",
    "weather",
    "stats",
    "sales",
    "inventory",
    "Kanban",
    "Calendar",
    "Table",
    "Chart",
    "GeoMap",
    "Explore",
  ]) {
    const value =
      kind === "fx" ? style : kind === "Chart" ? { ...defaults(kind), view: "bar" } : defaults(kind)
    const text = encode(kind, { ...value, rows: [12345], url: "https://example.org", active: true })
    assert.deepEqual(decodeStyle(text), { kind, style: value })
    assert.doesNotMatch(text, /12345|example|active/)
    assert.equal(decodeStyle(text + " more"), null)
  }
  for (const bad of [
    { minutes: 1 },
    { view: "other" },
    { overlay: "x" },
    { density: "large" },
    { palette: "url()" },
  ])
    assert.throws(() => encode("fx", { ...style, ...bad }))
  assert.throws(() => encode("weather", { ...style, view: "candle" }))
  assert.equal(
    primary([{ type: "Text" }, { type: "Container", items: [{ type: "Live", feed: "fx" }] }]).feed,
    "fx",
  )
})
test("newest confirmed preference wins; reset blocks older entries", () => {
  const saved = note(encode("fx", style)),
    reset = note(encode("fx", null), 2)
  assert.deepEqual(records([saved, { ...reset, source: "conversation" }]).get("fx").style, style)
  assert.equal(records([reset, saved]).get("fx").style, null)
  assert.equal(records([{ ...saved, kind: "fact" }]).size, 0)
})
test("automatic styles are opt-in and cannot be changed by patches", () => {
  const card = { ...liveExample, body: [{ ...liveExample.body[0], preset: "auto" }] }
  assert.equal(validate(card), card)
  assert.throws(() => patch(card, [{ op: "replace", path: "/body/0/preset", value: "auto" }]))
  assert.throws(() => validate({ ...card, body: [{ ...card.body[0], preset: { connect: true } }] }))
})
function fixture(t) {
  const db = { id: "a", personal: true, enabled: true, rows: [], writes: 0, calls: 0, error: null }
  t.mock.method(globalThis, "fetch", async (path, init) => {
    assert.equal(init.mode, "same-origin")
    assert.equal(init.redirect, "error")
    const settings = { memories: db.enabled, context: true, capture: false }
    let data
    if (path.endsWith("/status"))
      data = {
        connected: true,
        state: {
          server: { id: "s" },
          user: { id: db.id },
          active_workspace_id: "w",
          workspaces: [{ id: "w", personal: db.personal }],
        },
      }
    else if (path.endsWith("/settings")) data = { settings }
    else if (path.includes("/list?")) {
      db.calls++
      data = { settings, cache: { error: db.error }, items: db.rows, total: db.rows.length }
    } else {
      assert.equal(path, "/kybernos-cloud/memory/add")
      db.writes++
      db.rows.push(note(JSON.parse(init.body).content, db.writes))
      data = {}
    }
    return { ok: true, json: async () => ({ ok: true, ...data }) }
  })
  return db
}
test("explicit add verified by new read; parallel reads share no permanent cache", async (t) => {
  const db = fixture(t),
    [first] = await Promise.all([loadStyles(), loadStyles()])
  assert.equal(db.calls, 1)
  assert.equal(db.writes, 0)
  const next = await saveStyle(first.account, "fx", style, undefined)
  assert.deepEqual(next.styles.get("fx").style, style)
  await assert.rejects(saveStyle(first.account, "fx", null, undefined))
  assert.equal(db.writes, 1)
  await saveStyle(first.account, "fx", null, next.styles.get("fx").at)
  assert.equal((await loadStyles()).styles.get("fx").style, null)
})
test("account switch, team, disabled memory and stale cache never write", async (t) => {
  const db = fixture(t),
    { account } = await loadStyles()
  db.id = "b"
  await assert.rejects(saveStyle(account, "fx", style))
  db.personal = false
  await assert.rejects(loadStyles())
  db.personal = true
  db.enabled = false
  await assert.rejects(loadStyles())
  db.enabled = true
  db.error = "offline"
  await assert.rejects(loadStyles())
  assert.equal(db.writes, 0)
})
