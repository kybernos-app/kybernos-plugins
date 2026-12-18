import assert from "node:assert/strict"
import test from "node:test"
import {
  BOARD_STORE,
  autoColumns,
  boardStatus,
  composeBoard,
  defaultState,
  digestKey,
  dropItem,
  isDigest,
  itemIds,
  loadSaved,
  mergeState,
  mergeStateWithIds,
  moveItem,
  parseSaved,
  resetState,
  sameState,
  saveState,
  savedObject,
  setColumns,
  setGroupBy,
  showAll,
  toggleFocus,
  toggleHidden,
  validateState,
} from "./board.js"

const card = (label) => ({
  type: "KabyCard",
  version: "0.9",
  id: "priv-id",
  revision: 0,
  body: [{ type: "Text", id: "t", text: label }],
})
const pin = (scope, label = scope, extra = {}) => ({
  key: JSON.stringify([scope, "sales"]),
  title: `Titre ${label}`,
  card: card(`Confidentiel ${label}`),
  variant: null,
  at: 1,
  ...extra,
})
const pins = [
  pin("scope-secret-a", "A", { variant: "line" }),
  pin("scope-secret-b", "B", { variant: "bar" }),
  pin("scope-secret-c", "C", { variant: "table" }),
  pin("scope-secret-d", "D"),
]
const ids = pins.map((item) => digestKey(item.key))
const idOf = (item) => digestKey(item.key)

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      data.set(key, String(value))
    },
  }
}

test("digestKey is SHA-256, opaque and never contains the raw key", () => {
  assert.equal(digestKey("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
  assert.equal(
    digestKey(""),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  )
  const raw = JSON.stringify(["scope-prive", "sales"])
  const digest = digestKey(raw)
  assert.ok(isDigest(digest))
  assert.equal(digest.length, 64)
  assert.equal(digest, digestKey(raw))
  assert.notEqual(digest, digestKey("autre"))
  assert.notEqual(digestKey("é"), digestKey("e"))
  assert.ok(!digest.includes("scope"))
  assert.ok(!digest.includes("sales"))
  assert.equal(isDigest("ABC"), false)
  assert.equal(isDigest("a".repeat(63)), false)
})

test("itemIds follows pins, skips duplicates and invalid items", () => {
  assert.deepEqual(itemIds(pins), ids)
  assert.deepEqual(itemIds([pins[0], pins[0], null, { key: 3 }, pins[1]]), [ids[0], ids[1]])
  assert.deepEqual(itemIds(null), [])
})

test("defaultState and mergeState only keep allowed fields and digests", () => {
  const base = defaultState(pins)
  assert.deepEqual(base, {
    version: 1,
    order: ids,
    hidden: [],
    focus: null,
    columns: "auto",
    groupBy: "none",
  })
  assert.deepEqual(Object.keys(base), ["version", "order", "hidden", "focus", "columns", "groupBy"])
  assert.deepEqual(Object.keys(mergeStateWithIds(null, ids)).sort(), Object.keys(base).sort())

  const merged = mergeState(
    {
      version: 1,
      order: [ids[2], "not-a-digest"],
      hidden: [ids[1], ids[1], "bad"],
      focus: ids[1],
      columns: 9,
      groupBy: "scope",
      card: "valeur privée",
    },
    pins,
  )
  assert.deepEqual(merged.order, [ids[2], ids[0], ids[1], ids[3]])
  assert.deepEqual(merged.hidden, [ids[1]])
  assert.equal(merged.focus, null)
  assert.equal(merged.columns, "auto")
  assert.equal(merged.groupBy, "none")
  assert.ok(!("card" in merged))
})

test("mergeState preserves unknown saved digests until items settle, and clears hidden focus", () => {
  const saved = {
    version: 1,
    order: [ids[2]],
    hidden: [ids[1]],
    focus: ids[1],
    columns: 2,
    groupBy: "variant",
  }
  const merged = mergeState(saved, [])
  assert.deepEqual(merged.order, [ids[2]])
  assert.deepEqual(merged.hidden, [ids[1]])
  assert.equal(merged.focus, null)
  assert.equal(merged.columns, 2)
  const next = mergeState(merged, pins)
  assert.deepEqual(next.order, [ids[2], ids[0], ids[1], ids[3]])
})

test("saving writes only digests and layout fields, round-trips and stays browser-local", () => {
  const store = fakeStorage()
  assert.equal(loadSaved(store, pins), null)
  const state = {
    ...defaultState(pins),
    order: [ids[2], ids[0], ids[1], ids[3]],
    hidden: [ids[3], ids[1]],
    focus: ids[2],
    columns: 3,
    groupBy: "variant",
  }
  const written = saveState(store, state)
  const raw = store.data.get(BOARD_STORE)
  assert.equal(written.version, 1)
  assert.deepEqual(Object.keys(written), [
    "version",
    "order",
    "hidden",
    "focus",
    "columns",
    "groupBy",
  ])
  assert.deepEqual(written.hidden, [ids[1], ids[3]])
  for (const secret of ["scope-secret", "Titre ", "Confidentiel", "priv-id", "sales"]) {
    assert.ok(!raw.includes(secret), `saved data leaked ${secret}`)
  }
  const loaded = loadSaved(store, pins)
  assert.ok(sameState(loaded, state))
  assert.deepEqual(loaded.order, state.order)
  assert.deepEqual(loaded.hidden, [ids[1], ids[3]])
  assert.equal(loaded.focus, ids[2])
  assert.equal(loaded.columns, 3)
  assert.equal(loaded.groupBy, "variant")
  assert.deepEqual(loadSaved(store, pins), loaded)
})

test("loadSaved appends newly pinned items after the saved order", () => {
  const store = fakeStorage()
  const saved = { ...defaultState(pins.slice(0, 2)), order: [ids[1], ids[0]] }
  saveState(store, saved)
  const loaded = loadSaved(store, pins)
  assert.deepEqual(loaded.order, [ids[1], ids[0], ids[2], ids[3]])
})

test("parseSaved rejects malformed, foreign or oversized saved state", () => {
  const valid = savedObject(defaultState(pins))
  const badRaw = [
    "",
    "{",
    "null",
    "[]",
    "{}",
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, extra: 1 }),
    JSON.stringify({ ...valid, card: pins[0].card }),
    JSON.stringify({ ...valid, order: [pins[0].key] }),
    JSON.stringify({ ...valid, order: [ids[0], ids[0]] }),
    JSON.stringify({ ...valid, hidden: ["a".repeat(64), "a".repeat(64)] }),
    JSON.stringify({ ...valid, focus: "nope" }),
    JSON.stringify({ ...valid, columns: 5 }),
    JSON.stringify({ ...valid, columns: "2" }),
    JSON.stringify({ ...valid, groupBy: "scope" }),
    JSON.stringify({ ...valid, order: Array.from({ length: 257 }, (_, i) => digestKey("k" + i)) }),
    JSON.stringify({ ...valid, order: undefined }),
  ]
  for (const raw of badRaw) assert.throws(() => parseSaved(raw, pins), /illisible/)
  assert.throws(() => parseSaved(42, pins), /illisible/)
  assert.throws(() => validateState({ ...valid, title: "privé" }), /illisible/)
  assert.throws(() => savedObject({ ...valid, hidden: [ids[0], ids[0]] }), /illisible/)
  assert.equal(sameState({}, valid), false)
})

test("storage failures are reported in French and never overwrite saved data", () => {
  const valid = JSON.stringify(savedObject(defaultState(pins)))
  const store = fakeStorage({ [BOARD_STORE]: valid })
  store.setItem = () => {
    throw Error("quota")
  }
  assert.throws(() => saveState(store, defaultState(pins)), /stockage local indisponible/)
  assert.equal(store.data.get(BOARD_STORE), valid)
  store.getItem = () => {
    throw Error("denied")
  }
  assert.throws(() => loadSaved(store, pins), /stockage local indisponible/)
  assert.throws(() => loadSaved(null, pins), /stockage local indisponible/)
  assert.throws(() => saveState(null, defaultState(pins)), /stockage local indisponible/)
})

test("hidden, focus, columns, groups and reset act on layout state", () => {
  const base = defaultState(pins)
  let state = toggleHidden(base, ids[0])
  assert.deepEqual(state.hidden, [ids[0]])
  assert.notEqual(state, base)
  state = toggleFocus(state, ids[1])
  assert.equal(state.focus, ids[1])
  state = toggleFocus(state, ids[1])
  assert.equal(state.focus, null)
  state = toggleFocus(state, ids[1])
  state = toggleFocus(state, ids[0])
  assert.equal(state.focus, ids[1])
  state = toggleFocus(state, ids[1])
  assert.equal(state.focus, null)
  state = toggleFocus(state, ids[1])
  state = toggleHidden(state, ids[1])
  assert.deepEqual(state.hidden, [ids[0], ids[1]])
  assert.equal(state.focus, null)
  state = toggleFocus(state, ids[1])
  assert.equal(state.focus, null)
  state = toggleHidden(state, ids[1])
  assert.deepEqual(state.hidden, [ids[0]])
  state = toggleHidden(state, ids[1])
  state = toggleHidden(state, ids[1])
  assert.deepEqual(state.hidden, [ids[0]])
  assert.deepEqual(showAll(state).hidden, [])
  assert.equal(showAll(state).focus, state.focus)

  const withColumns = setColumns(setGroupBy(base, "variant"), 2)
  assert.equal(withColumns.columns, 2)
  assert.equal(withColumns.groupBy, "variant")
  assert.equal(setColumns(base, 5).columns, "auto")
  assert.equal(setColumns(base, "2").columns, "auto")
  assert.equal(setGroupBy(base, "scope").groupBy, "none")
  assert.deepEqual(toggleHidden(base, "bad"), base)
  assert.deepEqual(resetState(pins), base)
})

test("moveItem and dropItem reorder visible items while keeping hidden slots", () => {
  const [a, b, c, d] = ids
  const order = [a, b, c, d]
  assert.deepEqual(moveItem(order, ids, a, 1), [b, a, c, d])
  assert.deepEqual(moveItem(order, ids, d, -1), [a, b, d, c])
  assert.deepEqual(moveItem(order, ids, a, -1), order)
  assert.deepEqual(moveItem(order, ids, d, 1), order)
  assert.deepEqual(moveItem(order, ids, a, 2), [b, c, a, d])
  assert.notEqual(moveItem(order, ids, a, -1), order)
  assert.deepEqual(moveItem(order, ids, a, "1"), order)

  assert.deepEqual(moveItem(order, [a, c, d], c, -1), [c, b, a, d])
  assert.deepEqual(moveItem(order, [a, c, d], c, 1), [a, b, d, c])
  assert.deepEqual(moveItem([a, b, c, d], [a, c, d], a, 1), [c, b, a, d])
  assert.deepEqual(moveItem(order, [a, b], c, 1), order)
  assert.deepEqual(moveItem(null, ids, a, 1), [])

  assert.deepEqual(dropItem(order, ids, a, c), [b, c, a, d])
  assert.deepEqual(dropItem(order, ids, d, b), [a, d, b, c])
  assert.deepEqual(dropItem(order, ids, b, b), order)
  assert.deepEqual(dropItem(order, ids, a, "bad"), order)
  assert.deepEqual(dropItem(order, [a, c, d], d, a), [d, b, a, c])
  assert.deepEqual(dropItem(order, [a, b], c, a), order)
})

test("autoColumns adapts to the measured width and stays between one and four", () => {
  assert.equal(autoColumns(0), 1)
  assert.equal(autoColumns(NaN), 1)
  assert.equal(autoColumns(300), 1)
  assert.equal(autoColumns(400), 1)
  assert.equal(autoColumns(615), 1)
  assert.equal(autoColumns(616), 2)
  assert.equal(autoColumns(700), 2)
  assert.equal(autoColumns(932), 3)
  assert.equal(autoColumns(1000), 3)
  assert.equal(autoColumns(1248), 4)
  assert.equal(autoColumns(2000), 4)
})

test("composeBoard composes sections, focus, hidden items and feature spans without raw data", () => {
  const [a, b, c, d] = ids
  let layout = composeBoard(pins, defaultState(pins), 1000)
  assert.equal(layout.columns, 3)
  assert.equal(layout.auto, true)
  assert.equal(layout.grouped, false)
  assert.equal(layout.focus, null)
  assert.deepEqual(layout.visible, [a, b, c, d])
  assert.deepEqual(layout.hidden, [])
  assert.deepEqual(layout.sections, [
    {
      key: "all",
      label: "",
      items: [
        { id: a, variant: "line", span: 2 },
        { id: b, variant: "bar", span: 1 },
        { id: c, variant: "table", span: 1 },
        { id: d, variant: "other", span: 1 },
      ],
    },
  ])
  for (const secret of ["scope-secret", "Confidentiel", "priv-id", "Titre "]) {
    assert.ok(!JSON.stringify(layout).includes(secret))
  }

  const two = pins.slice(0, 2)
  assert.equal(composeBoard(two, defaultState(two), 1000).columns, 2)
  assert.equal(composeBoard(two, defaultState(two), 700).columns, 2)
  assert.equal(composeBoard(two, defaultState(two), 400).columns, 1)

  layout = composeBoard(pins, { ...defaultState(pins), columns: 3 }, 1000)
  assert.equal(layout.columns, 3)
  assert.equal(layout.auto, false)
  assert.ok(layout.sections[0].items.every((item) => item.span === 1))
  assert.equal(composeBoard(pins, { ...defaultState(pins), columns: 4 }, 1000).columns, 3)
  assert.equal(composeBoard(pins, { ...defaultState(pins), columns: 3 }, 800).columns, 2)
  assert.equal(composeBoard(pins, { ...defaultState(pins), columns: 2 }, 500).columns, 1)
  assert.equal(composeBoard(pins, { ...defaultState(pins), columns: 4 }, 390).columns, 1)
  assert.equal(composeBoard(two, { ...defaultState(two), columns: 4 }, 1000).columns, 2)

  layout = composeBoard(pins, { ...defaultState(pins), focus: b }, 1000)
  assert.equal(layout.focus, b)
  assert.deepEqual(layout.visible, [a, b, c, d])
  assert.deepEqual(
    layout.sections[0].items.map((item) => item.id),
    [a, c, d],
  )
  assert.ok(layout.sections[0].items.every((item) => item.span === 1))

  layout = composeBoard(pins, { ...defaultState(pins), hidden: [b], focus: b }, 1000)
  assert.equal(layout.focus, null)
  assert.deepEqual(layout.hidden, [b])
  assert.deepEqual(layout.visible, [a, c, d])

  layout = composeBoard(pins, { ...defaultState(pins), hidden: [c, d] }, 1000)
  assert.equal(layout.columns, 2)
  assert.deepEqual(layout.sections[0].items.map((item) => item.id), [a, b])
  assert.deepEqual(layout.hidden, [c, d])
})

test("composeBoard groups by display variant in a stable order", () => {
  const groupedPins = [
    pin("scope-secret-a", "A", { variant: "line" }),
    pin("scope-secret-b", "B", { variant: "bar" }),
    pin("scope-secret-c", "C", { variant: "line" }),
    pin("scope-secret-d", "D", { variant: "table" }),
    pin("scope-secret-e", "E"),
  ]
  const [a, b, c, d, e] = groupedPins.map(idOf)
  const layout = composeBoard(
    groupedPins,
    { ...defaultState(groupedPins), groupBy: "variant" },
    1000,
  )
  assert.equal(layout.grouped, true)
  assert.equal(layout.columns, 2)
  assert.deepEqual(
    layout.sections.map((section) => [section.key, section.label]),
    [
      ["line", "Courbes"],
      ["bar", "Barres"],
      ["table", "Tableaux"],
      ["other", "Autres"],
    ],
  )
  assert.deepEqual(
    layout.sections.map((section) => section.items.map((item) => item.id)),
    [[a, c], [b], [d], [e]],
  )
  assert.ok(layout.sections.every((section) => section.items.every((item) => item.span === 1)))
  assert.equal(
    composeBoard(groupedPins, { ...defaultState(groupedPins), groupBy: "variant" }, 390).columns,
    1,
  )
})

test("boardStatus reports error, unsaved changes, saved copy and default", () => {
  assert.deepEqual(boardStatus(), {
    tone: "idle",
    text: "Disposition par défaut (non enregistrée).",
  })
  assert.deepEqual(boardStatus({ saved: true }), {
    tone: "ok",
    text: "Disposition enregistrée dans ce navigateur.",
  })
  assert.deepEqual(boardStatus({ saved: true, dirty: true }), {
    tone: "dirty",
    text: "Modifications non enregistrées.",
  })
  assert.deepEqual(boardStatus({ error: "Lecture impossible.", dirty: true }), {
    tone: "error",
    text: "Lecture impossible.",
  })
})

test("sameState ignores hidden order and flags real changes", () => {
  const a = { ...defaultState(pins), hidden: [ids[1], ids[0]] }
  const b = { ...defaultState(pins), hidden: [ids[0], ids[1]] }
  assert.ok(sameState(a, b))
  assert.ok(!sameState(defaultState(pins), { ...defaultState(pins), columns: 2 }))
  assert.ok(!sameState(defaultState(pins), { ...defaultState(pins), order: [...ids].reverse() }))
  assert.ok(!sameState(defaultState(pins), { ...defaultState(pins), focus: ids[0] }))
  assert.ok(!sameState(defaultState(pins), { ...defaultState(pins), groupBy: "variant" }))
  assert.equal(sameState({}, defaultState(pins)), false)
})
