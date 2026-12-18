// What the ready views read, and the one thing they keep: a presentation the person raised the thumb for (sync.js takes it to their other browsers).
import { compute, findDb, objectsOf, viewId, BUCKETS } from "./trade.js"

const KEY = "kybernos-adaptive-ui:views:v1"

async function get(path, signal) {
  const r = await fetch(path, { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) })
  const body = await r.json()
  if (!r.ok || body.ok !== true) throw Error("read")
  return body
}

export const readViews = async (signal, ask = get) => (await ask("/kybernos-adaptive-ui/views", signal)).views
export const readState = (signal, ask = get) => ask("/kybernos-db/state", signal)

// Every card reads the same list: a widget changed in one place changes everywhere on the page.
let shared
const readers = new Set()
export const ownViews = {
  get: () => shared,
  set(views) {
    if (JSON.stringify(views) === JSON.stringify(shared)) return
    // A view that did not change stays the same object: its card does not start reading again.
    const before = new Map((shared ?? []).map((v) => [v.id, v]))
    shared = views && views.map((v) => (JSON.stringify(before.get(v.id)) === JSON.stringify(v) ? before.get(v.id) : v))
    for (const cb of readers) cb()
  },
  on(cb) {
    readers.add(cb)
    return () => readers.delete(cb)
  },
}

const PHONE_REFUSED = {
  refused_on_phone: "Ce choix se fait sur ton ordinateur, pas depuis le téléphone.",
  not_connected: "Connecte d’abord Kybernos à ton compte.",
  snapshot_limit: "Tu as déjà trop de liens partagés. Arrête un partage, puis réessaie.",
  snapshots_not_in_plan: "Ta formule ne permet pas encore d’envoyer tes widgets.",
  network: "Le serveur ne répond pas. Réessaie dans un moment.",
}
/** The widgets on the phone: `state`, `connect` or `disconnect`. Null when this Kybernos does not offer it. */
export async function askPhone(op, send = fetch) {
  const r = await send("/kybernos-adaptive-ui/phone", { method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify({ op }), signal: AbortSignal.timeout(40000) })
  if (r.status === 404 || !(r.headers.get("content-type") ?? "").includes("json")) return null
  const body = await r.json()
  if (body.ok !== true) throw Error(PHONE_REFUSED[body.error] ?? "Ça n’a pas marché. Réessaie.")
  return body
}

const REFUSED = {
  refused_on_phone: "Ce choix se fait sur ton ordinateur, pas depuis le téléphone.",
  full: "Tu as déjà 24 widgets. Retires-en un pour garder celui-ci.",
  unknown_widget: "Ce widget n’existe plus. Demande à Kaby de le refaire.",
  not_a_widget: "Ce n’est pas le code d’un widget. Copie-le en entier, du début à la fin.",
}
const refusal = (body) =>
  body?.error === "other_tables" ? `Les Tables de cet ordinateur n’ont pas ce que ce widget lit : ${body.tables.join(", ")}. Il faut les mêmes Tables, avec les mêmes champs.` : REFUSED[body?.error]
/** One choice of the person on a widget Kaby made for them: keep, remove, or look ({ size, show }). Answers the views as they are now. */
export const changeWidget = (view, op, look = {}, send = fetch) => press({ id: view.id, op, ...look }, send)
/** A widget made on another Kybernos, from the line its maker copied. */
export const addWidget = (code, send = fetch) => press({ op: "add", code }, send)
async function press(what, send) {
  const r = await send("/kybernos-adaptive-ui/widgets", {
    method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" },
    body: JSON.stringify(what), signal: AbortSignal.timeout(15000),
  }).catch(() => null)
  const body = await r?.json().catch(() => null)
  if (!body?.ok) throw Error(refusal(body) ?? "Le choix n’a pas été enregistré. Réessaie.")
  ownViews.set(body.views)
}

// The rows of a table are read again only when its database changed.
const tables = new Map()
export async function readView(view, signal, ask = get) {
  const state = await readState(signal, ask)
  const db = findDb(state, view.db, view.base)
  const records = {}
  for (const object of objectsOf(view, db)) {
    const path = `/kybernos-db/records?db=${encodeURIComponent(db.id)}&object=${encodeURIComponent(object)}`
    const kept = tables.get(path)
    if (!kept || !db.fingerprint || kept.fingerprint !== db.fingerprint) tables.set(path, await ask(path, signal))
    records[object] = tables.get(path)
  }
  return compute(view, state, records)
}

/** Called after a row moved: every card open on the page reads again at once. */
const moved = new Set()
export const onMoved = (cb) => {
  moved.add(cb)
  return () => moved.delete(cb)
}
const MOVE_REFUSED = {
  changed: "Cette ligne a changé entre-temps : rien n’a été modifié. Regarde où elle en est.",
  refused_on_phone: "Ce changement se fait sur ton ordinateur, pas depuis le téléphone.",
}
/** One row to another step, as the person in their own Tables. The row is read again first: one that moved meanwhile is left alone. */
export async function moveRow(moves, id, from, to, send = fetch) {
  const same = { mode: "same-origin", credentials: "same-origin", redirect: "error" }
  const at = `db=${encodeURIComponent(moves.db)}&object=${encodeURIComponent(moves.object)}`
  const ask = async (path, init) => {
    const r = await send("/kybernos-db/" + path, { ...same, ...init, signal: AbortSignal.timeout(15000) }).catch(() => null)
    const body = await r?.json().catch(() => null)
    if (!body?.ok) throw Error(MOVE_REFUSED[body?.error] ?? "Le changement n’a pas été enregistré. Réessaie.")
    return body
  }
  const { records } = await ask("records?" + at, { cache: "no-store" })
  if (records.find((r) => r.id === id)?.values[moves.by.key] !== from) throw Error(MOVE_REFUSED.changed)
  await ask("write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ db: moves.db, object: moves.object, op: "update", id, values: { [moves.by.key]: to } }) })
  tables.clear()
  for (const cb of moved) cb()
}

export const allLooks = () => {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? "{}")
    return Object.fromEntries(Object.entries(all).filter(([id, v]) => viewId.test(id) && BUCKETS.includes(v)))
  } catch {
    return {}
  }
}
export const keptFor = (id) => allLooks()[id] ?? null
/** `show` null forgets. Throws when the browser refuses to store: the card then says so. */
export function keep(id, show) {
  const all = allLooks()
  if (show === null) delete all[id]
  else all[id] = show
  putLooks(all)
}
export function putLooks(all) {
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
