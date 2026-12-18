// What the ready views read, and the one thing they keep: a presentation the person raised the thumb for, on this device.
import { compute, findDb, objectsOf, viewId, BUCKETS } from "./trade.js"

const KEY = "kybernos-adaptive-ui:views:v1"

async function get(path, signal) {
  const r = await fetch(path, { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) })
  const body = await r.json()
  if (!r.ok || body.ok !== true) throw Error("read")
  return body
}

export const readViews = async (signal, ask = get) => (await ask("/kybernos-adaptive-ui/views", signal)).views

// The rows of a table are read again only when its database changed.
const tables = new Map()
export async function readView(view, signal, ask = get) {
  const state = await ask("/kybernos-db/state", signal)
  const db = findDb(state, view.db)
  const records = {}
  for (const object of objectsOf(view, db)) {
    const path = `/kybernos-db/records?db=${encodeURIComponent(db.id)}&object=${encodeURIComponent(object)}`
    const kept = tables.get(path)
    if (!kept || !db.fingerprint || kept.fingerprint !== db.fingerprint) tables.set(path, await ask(path, signal))
    records[object] = tables.get(path)
  }
  return compute(view, state, records)
}

const load = () => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return Object.fromEntries(Object.entries(all).filter(([id, v]) => viewId.test(id) && BUCKETS.includes(v)))
  } catch {
    return {}
  }
}
export const keptFor = (id) => load()[id] ?? null
/** `show` null forgets. Throws when the browser refuses to store: the card then says so. */
export function keep(id, show) {
  const all = load()
  if (show === null) delete all[id]
  else all[id] = show
  localStorage.setItem(KEY, JSON.stringify(all))
  window.dispatchEvent(new Event(KEY))
}
export function onKept(cb) {
  window.addEventListener(KEY, cb)
  window.addEventListener("storage", cb)
  return () => {
    window.removeEventListener(KEY, cb)
    window.removeEventListener("storage", cb)
  }
}
