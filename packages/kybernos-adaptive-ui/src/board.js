// Pure board state for the pinned widgets shelf.
// Only opaque SHA-256 digests of scope keys are kept, never raw keys, titles or card values.

export const BOARD_VERSION = 1
export const BOARD_STORE = "kabycard:board:v1"
export const BOARD_MAX_ORDER = 256
export const BOARD_COLUMNS = ["auto", 1, 2, 3, 4]
export const BOARD_GROUPS = ["none", "variant"]
export const GROUP_ORDER = ["line", "bar", "table", "other"]
export const GROUP_LABELS = {
  line: "Courbes",
  bar: "Barres",
  table: "Tableaux",
  other: "Autres",
}

const DIGEST_RE = /^[0-9a-f]{64}$/
const INVALID = "Disposition du tableau illisible."
const LOAD_UNAVAILABLE = "Lecture de la disposition impossible : stockage local indisponible."
const SAVE_UNAVAILABLE = "Enregistrement impossible : stockage local indisponible."
const STATE_KEYS = ["version", "order", "hidden", "focus", "columns", "groupBy"]

const TILE_MIN = 300
const TILE_GAP = 16

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

const rotr = (x, n) => (x >>> n) | (x << (32 - n))

export function digestKey(key) {
  const text = typeof key === "string" ? key : String(key ?? "")
  const data = new TextEncoder().encode(text)
  const total = Math.ceil((data.length + 9) / 64) * 64
  const padded = new Uint8Array(total)
  padded.set(data)
  padded[data.length] = 0x80
  const view = new DataView(padded.buffer)
  const bits = data.length * 8
  view.setUint32(total - 8, Math.floor(bits / 0x100000000))
  view.setUint32(total - 4, bits >>> 0)
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  const w = new Uint32Array(64)
  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4)
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]
      const b = w[i - 2]
      const s0 = (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) >>> 0
      const s1 = (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10)) >>> 0
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let a = h[0]
    let b = h[1]
    let c = h[2]
    let d = h[3]
    let e = h[4]
    let f = h[5]
    let g = h[6]
    let hh = h[7]
    for (let i = 0; i < 64; i++) {
      const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0
      const ch = ((e & f) ^ (~e & g)) >>> 0
      const temp1 = (hh + S1 + ch + K[i] + w[i]) >>> 0
      const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0
      const temp2 = (S0 + maj) >>> 0
      hh = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }
    h[0] = (h[0] + a) >>> 0
    h[1] = (h[1] + b) >>> 0
    h[2] = (h[2] + c) >>> 0
    h[3] = (h[3] + d) >>> 0
    h[4] = (h[4] + e) >>> 0
    h[5] = (h[5] + f) >>> 0
    h[6] = (h[6] + g) >>> 0
    h[7] = (h[7] + hh) >>> 0
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, "0")).join("")
}

export function isDigest(value) {
  return typeof value === "string" && DIGEST_RE.test(value)
}

export function itemIds(items) {
  const ids = []
  const seen = new Set()
  if (!Array.isArray(items)) return ids
  for (const item of items) {
    if (!item || typeof item.key !== "string") continue
    const id = digestKey(item.key)
    if (seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

function uniqueDigests(value) {
  if (!Array.isArray(value)) return []
  const out = []
  const seen = new Set()
  for (const id of value) {
    if (!isDigest(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= BOARD_MAX_ORDER) break
  }
  return out
}

function checkedDigestList(value) {
  if (!Array.isArray(value) || value.length > BOARD_MAX_ORDER) throw Error(INVALID)
  const seen = new Set()
  for (const id of value) {
    if (!isDigest(id) || seen.has(id)) throw Error(INVALID)
    seen.add(id)
  }
  return [...value]
}

export function validateState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) throw Error(INVALID)
  const keys = Object.keys(state)
  if (keys.length !== STATE_KEYS.length || keys.some((key) => !STATE_KEYS.includes(key)))
    throw Error(INVALID)
  if (state.version !== BOARD_VERSION) throw Error(INVALID)
  const order = checkedDigestList(state.order)
  const hidden = checkedDigestList(state.hidden)
  if (state.focus !== null && !isDigest(state.focus)) throw Error(INVALID)
  if (!BOARD_COLUMNS.includes(state.columns)) throw Error(INVALID)
  if (!BOARD_GROUPS.includes(state.groupBy)) throw Error(INVALID)
  return {
    version: BOARD_VERSION,
    order,
    hidden,
    focus: state.focus,
    columns: state.columns,
    groupBy: state.groupBy,
  }
}

export function mergeStateWithIds(state, ids = []) {
  const source = state && typeof state === "object" && !Array.isArray(state) ? state : {}
  const order = uniqueDigests(source.order)
  const known = Array.isArray(ids) ? ids.filter(isDigest) : []
  for (const id of known) {
    if (order.length >= BOARD_MAX_ORDER) break
    if (!order.includes(id)) order.push(id)
  }
  const hidden = uniqueDigests(source.hidden)
  const focus = isDigest(source.focus) && !hidden.includes(source.focus) ? source.focus : null
  const columns = BOARD_COLUMNS.includes(source.columns) ? source.columns : "auto"
  const groupBy = BOARD_GROUPS.includes(source.groupBy) ? source.groupBy : "none"
  return { version: BOARD_VERSION, order, hidden, focus, columns, groupBy }
}

export function mergeState(state, items = []) {
  return mergeStateWithIds(state, itemIds(items))
}

export function defaultState(items = []) {
  return mergeState(null, items)
}

export function savedObject(state) {
  const checked = validateState(state)
  return {
    version: BOARD_VERSION,
    order: checked.order,
    hidden: [...checked.hidden].sort(),
    focus: checked.focus,
    columns: checked.columns,
    groupBy: checked.groupBy,
  }
}

export function parseSaved(raw, items = []) {
  if (typeof raw !== "string") throw Error(INVALID)
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    throw Error(INVALID)
  }
  return mergeState(validateState(data), items)
}

export function loadSaved(storage, items = []) {
  if (!storage || typeof storage.getItem !== "function") throw Error(LOAD_UNAVAILABLE)
  let raw
  try {
    raw = storage.getItem(BOARD_STORE)
  } catch {
    throw Error(LOAD_UNAVAILABLE)
  }
  if (raw === null || raw === undefined) return null
  if (typeof raw !== "string") throw Error(INVALID)
  return parseSaved(raw, items)
}

export function saveState(storage, state) {
  const object = savedObject(state)
  if (!storage || typeof storage.setItem !== "function") throw Error(SAVE_UNAVAILABLE)
  try {
    storage.setItem(BOARD_STORE, JSON.stringify(object))
  } catch {
    throw Error(SAVE_UNAVAILABLE)
  }
  return object
}

export function sameState(a, b) {
  try {
    return JSON.stringify(savedObject(a)) === JSON.stringify(savedObject(b))
  } catch {
    return false
  }
}

export function toggleHidden(state, id) {
  const base = mergeStateWithIds(state, [])
  if (!isDigest(id)) return base
  const hidden = base.hidden.includes(id)
    ? base.hidden.filter((item) => item !== id)
    : [...base.hidden, id]
  const focus = hidden.includes(id) ? null : base.focus
  return { ...base, hidden, focus }
}

export function toggleFocus(state, id) {
  const base = mergeStateWithIds(state, [])
  if (!isDigest(id) || base.hidden.includes(id)) return base
  return { ...base, focus: base.focus === id ? null : id }
}

export function showAll(state) {
  const base = mergeStateWithIds(state, [])
  return { ...base, hidden: [] }
}

export function setColumns(state, columns) {
  const base = mergeStateWithIds(state, [])
  if (!BOARD_COLUMNS.includes(columns)) return base
  return { ...base, columns }
}

export function setGroupBy(state, groupBy) {
  const base = mergeStateWithIds(state, [])
  if (!BOARD_GROUPS.includes(groupBy)) return base
  return { ...base, groupBy }
}

export function resetState(items = []) {
  return mergeState(null, items)
}

function visibleSet(visibleIds) {
  return new Set(Array.isArray(visibleIds) ? visibleIds.filter(isDigest) : [])
}

function moveVisible(order, visibleIds, id, toIndex) {
  const set = visibleSet(visibleIds)
  const visible = order.filter((item) => set.has(item))
  const from = visible.indexOf(id)
  if (from < 0 || toIndex < 0 || toIndex >= visible.length || toIndex === from) return [...order]
  const [moved] = visible.splice(from, 1)
  visible.splice(toIndex, 0, moved)
  const next = [...order]
  let cursor = 0
  for (let i = 0; i < next.length; i++) {
    if (set.has(next[i])) next[i] = visible[cursor++]
  }
  return next
}

export function moveItem(order, visibleIds, id, delta) {
  if (!Array.isArray(order)) return []
  const set = visibleSet(visibleIds)
  const visible = order.filter((item) => set.has(item))
  const from = visible.indexOf(id)
  if (from < 0 || !Number.isInteger(delta) || delta === 0) return [...order]
  const to = from + delta
  if (to < 0 || to >= visible.length) return [...order]
  return moveVisible(order, visibleIds, id, to)
}

export function dropItem(order, visibleIds, draggedId, targetId) {
  if (!Array.isArray(order)) return []
  const set = visibleSet(visibleIds)
  const visible = order.filter((item) => set.has(item))
  const from = visible.indexOf(draggedId)
  const to = visible.indexOf(targetId)
  if (from < 0 || to < 0 || from === to) return [...order]
  return moveVisible(order, visibleIds, draggedId, to)
}

export function autoColumns(width) {
  if (!Number.isFinite(width) || width <= 0) return 1
  return Math.max(1, Math.min(4, Math.floor((width + TILE_GAP) / (TILE_MIN + TILE_GAP))))
}

function variantOf(item) {
  return item && (item.variant === "line" || item.variant === "bar" || item.variant === "table")
    ? item.variant
    : "other"
}

export function composeBoard(items, state, width) {
  const merged = mergeState(state, items)
  const entries = []
  const seen = new Set()
  if (Array.isArray(items)) {
    for (const item of items) {
      if (!item || typeof item.key !== "string") continue
      const id = digestKey(item.key)
      if (seen.has(id)) continue
      seen.add(id)
      entries.push({ id, variant: variantOf(item) })
    }
  }
  const known = new Set(entries.map((entry) => entry.id))
  const variants = new Map(entries.map((entry) => [entry.id, entry.variant]))
  const hiddenSet = new Set(merged.hidden)
  const orderedKnown = merged.order.filter((id) => known.has(id))
  const visible = orderedKnown.filter((id) => !hiddenSet.has(id))
  const focus = merged.focus && visible.includes(merged.focus) ? merged.focus : null
  const rest = visible.filter((id) => id !== focus)
  const grouped = merged.groupBy === "variant"
  const groups = grouped
    ? GROUP_ORDER.map((key) => ({
        key,
        label: GROUP_LABELS[key],
        ids: rest.filter((id) => variants.get(id) === key),
      })).filter((group) => group.ids.length)
    : [{ key: "all", label: "", ids: rest }]
  const auto = merged.columns === "auto"
  let columns = auto ? autoColumns(width) : Math.min(merged.columns, autoColumns(width))
  if (Number.isFinite(width) && width > 0 && width < 420) columns = 1
  const slots = grouped ? Math.max(1, ...groups.map((group) => group.ids.length)) : Math.max(1, rest.length)
  columns = Math.max(1, Math.min(columns, slots))
  if (!rest.length) columns = 1
  const feature = auto && !grouped && columns >= 2 && rest.length >= 4
  const spanFor = (index, count) =>
    feature && index % 5 === 0 && index < count - 1 ? Math.min(2, columns) : 1
  const sections = groups.map((group) => ({
    key: group.key,
    label: group.label,
    items: group.ids.map((id, index) => ({
      id,
      variant: variants.get(id),
      span: grouped ? 1 : spanFor(index, group.ids.length),
    })),
  }))
  const hidden = orderedKnown.filter((id) => hiddenSet.has(id))
  return { columns, auto, grouped, focus, sections, hidden, visible }
}

export function boardStatus({ error = "", dirty = false, saved = false } = {}) {
  if (typeof error === "string" && error) return { tone: "error", text: error }
  if (dirty) return { tone: "dirty", text: "Modifications non enregistrées." }
  if (saved) return { tone: "ok", text: "Disposition enregistrée dans ce navigateur." }
  return { tone: "idle", text: "Disposition par défaut (non enregistrée)." }
}
