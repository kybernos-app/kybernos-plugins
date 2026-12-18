import test from "node:test"
import assert from "node:assert/strict"
import { monitor, projectCount } from "./feed.js"
import { examples, validate, patch } from "./contract.js"
test("all library examples are closed, versioned and patchable", () => {
  assert.equal(new Set(examples.map((x) => x.type)).size, 10)
  for (const node of examples) {
    const card = {
      type: "KabyCard",
      id: "example",
      body: [node],
      revision: 0,
      version: "0.8",
      source: { kind: "demo", label: "Test" },
    }
    validate(card)
    assert.throws(() => validate({ ...card, version: "0.7" }))
    assert.throws(() => validate({ ...card, body: [{ ...node, url: "invalid" }] }))
    const key = node.title ? "title" : "label"
    assert.equal(patch(card, [{ op: "replace", path: "/body/0/" + key, value: "Test" }]).revision, 1)
  }
})
test("only allow the exact successful link and distinguish zero from missing", () => {
  const b = { id: "a", object: "o", db: "d" },
    link = { ...b, lastOk: true },
    state = { dbs: [{ id: "d", objects: [{ key: "o", count: 0 }] }] }
  const read = (links, s = state) => projectCount(b, { ok: true, links }, s)
  assert.equal(read([link]), 0)
  for (const list of [
    [],
    [link, link],
    [{ ...link, paused: true }],
    [{ ...link, db: "other" }],
    [{ ...link, lastOk: false }],
  ])
    assert.throws(() => read(list))
  assert.throws(() => read([link], { dbs: [] }))
})
test("coalesce invalidations, discard stale replies and cancel on detach", async () => {
  let fire, done
  const calls = [],
    results = []
  const feed = monitor(
    {
      read: (signal) =>
        new Promise((resolve) => {
          calls.push(signal)
          done = resolve
        }),
      subscribe(cb) {
        fire = cb
        return () => {
          fire = null
        }
      },
    },
    (x) => results.push(x?.count),
  )
  try {
    fire()
    fire()
    assert.equal(calls.length, 1)
    done(1)
    await Promise.resolve()
    assert.equal(calls.length, 2)
    done(2)
    await Promise.resolve()
    assert.deepEqual(results, [2])
    fire()
    feed.stop()
    done(3)
    await Promise.resolve()
    assert.deepEqual(results, [2])
    assert.equal(fire, null)
    assert.ok(calls[0].aborted)
  } finally {
    feed.stop()
  }
})
