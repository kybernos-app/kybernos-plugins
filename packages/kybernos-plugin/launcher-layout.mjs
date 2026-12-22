// The Applications page arranged like a phone: where each tile, folder and widget stands. Pure functions, no page and no disk: the browser
// (home.js) and the host (store.mjs, Kaby's tool) use the same ones, so a layout one of them writes is one the other can read.
//
// A screen is `{ pages: [{ name }], items: [item], dock: [appId] }`. An item stands on a page, at a cell:
//   { id, k: 'app', p, c, r }                    one cell
//   { id, k: 'widget', p, c, r, s: 'S'|'M'|'L' } 2×2, 4×2 or 4×4 cells
//   { id, k: 'folder', p, c, r, s: 'S'|'G', name, apps: [appId] } one cell, or 2×2 with icons that open in one click
// Cells may stay empty. Every function returns a NEW screen; nothing that is not in the way ever moves.

export const ROWS = 6
export const COLS = Object.freeze({ wide: 8, phone: 4 })
export const DOCK = COLS // as many apps in the bar as the page has columns
export const PAGES_MAX = 12
export const ITEMS_MAX = 200
export const FOLDER_MAX = 40
export const WALLS = Object.freeze(['plain', 'mountain', 'night', 'dawn', 'photo'])
const SIZE = { widget: { S: [2, 2], M: [4, 2], L: [4, 4] }, folder: { S: [1, 1], G: [2, 2] } }
const ID = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,99}$/

/** Columns and rows an item takes. */
export const dims = (it) => SIZE[it.k]?.[it.s] ?? [1, 1]
export const overlap = (a, b) => {
  const [aw, ah] = dims(a); const [bw, bh] = dims(b)
  return a.p === b.p && a.c < b.c + bw && b.c < a.c + aw && a.r < b.r + bh && b.r < a.r + ah
}
export const emptyScreen = () => ({ pages: [{ name: '' }], items: [], dock: [] })

/** Every app a screen shows: on a page, in a folder or in the bar. */
export const appsOn = (scr) => new Set([...scr.dock, ...scr.items.flatMap((i) => (i.k === 'app' ? [i.id] : i.k === 'folder' ? i.apps : []))])

/** The free place of `it` on page `p` nearest to `near`, or the first one in reading order; `null` when the page is full. */
export function freeOn (items, it, p, cols, near = null) {
  const [w, h] = dims(it)
  let best = null; let least = Infinity
  for (let r = 0; r + h <= ROWS; r++) {
    for (let c = 0; c + w <= cols; c++) {
      const at = { ...it, p, c, r }
      if (items.some((o) => o.id !== it.id && overlap(at, o))) continue
      const far = near === null ? r * 100 + c : Math.abs(c - near.c) + Math.abs(r - near.r) * 1.01
      if (far < least) { least = far; best = at }
    }
  }
  return best
}
/** The first free place from page `from` on, then on the pages before; `null` when the twelve pages are full. */
export function firstFree (items, it, cols, from = 0) {
  for (let i = 0; i < PAGES_MAX; i++) {
    const at = freeOn(items, it, (from + i) % PAGES_MAX, cols)
    if (at !== null) return at
  }
  return null
}
const grown = (pages, items) => {
  const n = Math.min(PAGES_MAX, Math.max(pages.length, 1, ...items.map((i) => i.p + 1)))
  return Array.from({ length: n }, (_, i) => pages[i] ?? { name: '' })
}
const without = (scr, id) => ({ ...scr, items: scr.items.filter((i) => i.id !== id), dock: scr.dock.filter((a) => a !== id) })

/** Puts `it` (already there or new) at a cell. What stood there goes to the nearest free place of the page, else to the first one of another page. */
export function place (scr, cols, it, p, c, r) {
  const [w, h] = dims(it)
  const at = { ...it, p: Math.max(0, Math.min(PAGES_MAX - 1, p)), c: Math.max(0, Math.min(cols - w, c)), r: Math.max(0, Math.min(ROWS - h, r)) }
  const others = scr.items.filter((i) => i.id !== at.id)
  const pushed = others.filter((o) => overlap(at, o)).sort((a, b) => dims(b)[0] * dims(b)[1] - dims(a)[0] * dims(a)[1])
  let kept = [...others.filter((o) => !pushed.includes(o)), at]
  for (const o of pushed) {
    const to = freeOn(kept, o, o.p, cols, o) ?? firstFree(kept, o, cols, (o.p + 1) % grown(scr.pages, scr.items).length)
    if (to === null) return scr // no room anywhere: nothing changes, nothing is lost
    kept.push(to)
  }
  const order = [...scr.items.map((i) => i.id), at.id]
  kept = [...new Set(order)].map((id) => kept.find((i) => i.id === id)).filter(Boolean)
  return { ...scr, items: kept, dock: scr.dock.filter((a) => a !== at.id), pages: grown(scr.pages, kept) }
}
/** Adds an item at the first free place, the page the person looks at first. */
export function add (scr, cols, it, page = 0) {
  if (scr.items.some((i) => i.id === it.id) || (it.k === 'app' && appsOn(scr).has(it.id)) || scr.items.length >= ITEMS_MAX) return scr
  const n = scr.pages.length
  let at = null
  for (let i = 0; i < n && at === null; i++) at = freeOn(scr.items, it, (page + i) % n, cols)
  at ??= n < PAGES_MAX ? { ...it, p: n, c: 0, r: 0 } : null
  if (at === null) return scr
  const items = [...scr.items, at]
  return { ...scr, items, pages: grown(scr.pages, items) }
}
/** Takes an item off the screen: the app itself is never touched. */
export const remove = (scr, id) => without(scr, id)

/** Drops an app on an app (a new folder) or on a folder. `id` is the id a new folder takes. */
export function intoFolder (scr, appId, targetId, id, name = '') {
  const to = scr.items.find((i) => i.id === targetId)
  if (to === undefined || appId === targetId || to.k === 'widget') return scr
  if (to.k === 'folder' && (to.apps.includes(appId) || to.apps.length >= FOLDER_MAX)) return scr
  const folder = to.k === 'folder' ? { ...to, apps: [...to.apps, appId] } : { id, k: 'folder', s: 'S', name, p: to.p, c: to.c, r: to.r, apps: [to.id, appId] }
  const rest = without(scr, appId)
  return { ...rest, items: rest.items.map((i) => (i.id === targetId ? folder : i)) }
}
/** Takes an app out of a folder, to the nearest free cell. A folder of one app becomes that app again. */
export function outOfFolder (scr, cols, folderId, appId) {
  const f = scr.items.find((i) => i.id === folderId)
  if (f?.k !== 'folder' || !f.apps.includes(appId)) return scr
  const apps = f.apps.filter((a) => a !== appId)
  const left = apps.length > 1 ? { ...f, apps } : apps.length === 1 ? { id: apps[0], k: 'app', p: f.p, c: f.c, r: f.r } : null
  const items = scr.items.map((i) => (i.id === folderId ? left : i)).filter(Boolean)
  const it = { id: appId, k: 'app' }
  const at = freeOn(items, it, f.p, cols, f) ?? firstFree(items, it, cols, f.p)
  if (at === null) return scr
  items.push(at)
  return { ...scr, items, pages: grown(scr.pages, items) }
}
export function resize (scr, cols, id, s) {
  const it = scr.items.find((i) => i.id === id)
  if (it === undefined || SIZE[it.k]?.[s] === undefined || it.s === s) return scr
  return place(scr, cols, { ...it, s }, it.p, it.c, it.r)
}
/** Puts an app in the bar at the bottom, from a page, a folder left aside, or another place of the bar. Full: nothing changes. */
export function toDock (scr, cols, appId, at = Infinity) {
  const dock = scr.dock.filter((a) => a !== appId)
  if (dock.length >= cols) return scr
  dock.splice(Math.max(0, Math.min(dock.length, at)), 0, appId)
  return { ...without(scr, appId), dock }
}
export const rename = (scr, id, name) => ({ ...scr, items: scr.items.map((i) => (i.id === id && i.k === 'folder' ? { ...i, name: text(name) } : i)) })
export const namePage = (scr, p, name) => ({ ...scr, pages: scr.pages.map((x, i) => (i === p ? { name: text(name) } : x)) })
/** Removes a page that holds nothing. */
export const dropPage = (scr, p) => (scr.pages.length < 2 || scr.items.some((i) => i.p === p) ? scr
  : { ...scr, pages: scr.pages.filter((_, i) => i !== p), items: scr.items.map((i) => (i.p > p ? { ...i, p: i.p - 1 } : i)) })

/** The page before anyone arranged it: every app, in the order given, row after row; then `apart` (the mock-ups) on a page of their own, called `name`. */
export function inRows (ids, cols, apart = [], name = '') {
  const lay = (scr, list, from) => list.reduce((s, id, i) => ({ ...s, items: [...s.items, { id, k: 'app', p: from + Math.floor(i / (cols * ROWS)), c: i % cols, r: Math.floor(i / cols) % ROWS }] }), scr)
  const first = lay(emptyScreen(), ids, 0)
  const at = Math.max(1, Math.ceil(ids.length / (cols * ROWS)))
  const all = lay(first, apart, at)
  const pages = grown(first.pages, all.items)
  return { ...all, pages: apart.length > 0 && pages[at] ? pages.map((p, i) => (i === at ? { name: text(name) } : p)) : pages }
}

/** The phone's own screen while the person has not arranged it: the wide one, poured in reading order into four columns. */
export function forPhone (wide) {
  const cols = COLS.phone
  let items = []; const pages = []
  let from = 0
  const spare = wide.dock.slice(cols).map((id) => ({ id, k: 'app' }))
  wide.pages.forEach((page, p) => {
    const mine = wide.items.filter((i) => i.p === p).sort((a, b) => a.r - b.r || a.c - b.c)
    pages[from] = { name: page.name }
    let last = from
    for (const it of [...(p === 0 ? spare : []), ...mine]) {
      let at = null
      for (let q = from; q < PAGES_MAX && at === null; q++) at = freeOn(items, it, q, cols)
      at ??= firstFree(items, it, cols)
      if (at === null) continue
      items = [...items, at]
      last = Math.max(last, at.p)
    }
    from = Math.min(PAGES_MAX - 1, last + 1)
  })
  return { pages: grown(Array.from(pages, (x) => x ?? { name: '' }), items), items, dock: wide.dock.slice(0, cols) }
}

/** The apps never seen before land at the first free place (the mock-ups, `apart`, on the page of the others); the ones the person took off stay off. */
export function withNew (scr, cols, ids, seen, apart = []) {
  const known = new Set(seen); const on = appsOn(scr)
  return ids.filter((id) => !known.has(id) && !on.has(id)).reduce((s, id) => add(s, cols, { id, k: 'app' }, apart.includes(id) ? Math.max(0, s.items.find((i) => i.k === 'app' && apart.includes(i.id) && i.id !== id)?.p ?? 0) : 0), scr)
}

function text (v) { return typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 40) : '' }
const whole = (v, max) => Number.isInteger(v) && v >= 0 && v < max

/** A screen read from a file or a request: every item valid, each app once, nothing on top of something else. `null` when it is not a screen. */
export function cleanScreen (v, cols) {
  if (v === null || typeof v !== 'object' || !Array.isArray(v.pages) || !Array.isArray(v.items) || !Array.isArray(v.dock)) return null
  const used = new Set()
  const app = (id) => typeof id === 'string' && ID.test(id) && !used.has(id) && used.add(id) !== undefined
  const dock = v.dock.filter(app).slice(0, cols)
  const items = []
  for (const i of v.items.slice(0, ITEMS_MAX)) {
    if (i === null || typeof i !== 'object' || !['app', 'widget', 'folder'].includes(i.k) || !whole(i.p, PAGES_MAX) || !app(i.id)) continue
    const it = { id: i.id, k: i.k, p: i.p, c: i.c, r: i.r }
    if (i.k !== 'app') { if (!Object.hasOwn(SIZE[i.k], i.s)) continue; it.s = i.s }
    if (i.k === 'folder') { it.name = text(i.name); it.apps = (Array.isArray(i.apps) ? i.apps : []).filter(app).slice(0, FOLDER_MAX); if (it.apps.length === 0) continue }
    const [w, h] = dims(it)
    const at = whole(i.c, cols - w + 1) && whole(i.r, ROWS - h + 1) && !items.some((o) => overlap(it, o)) ? it : firstFree(items, it, cols, i.p)
    if (at !== null) items.push(at)
  }
  return { pages: grown(v.pages.slice(0, PAGES_MAX).map((x) => ({ name: text(x?.name) })), items), items, dock }
}
/** The whole document: `{ wide, phone, wall, seen }`. `phone: null` follows the wide screen. `null` when it cannot be read. */
export function cleanLayout (v) {
  if (v === null || typeof v !== 'object') return null
  const wide = cleanScreen(v.wide, COLS.wide)
  if (wide === null) return null
  return {
    wide, phone: v.phone === null || v.phone === undefined ? null : cleanScreen(v.phone, COLS.phone), wall: WALLS.includes(v.wall) ? v.wall : 'plain',
    seen: [...new Set((Array.isArray(v.seen) ? v.seen : []).filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, 400),
  }
}
