// What the ready views read, and the one thing they keep: a presentation the person raised the thumb for (sync.js takes it to their other browsers).
import { readPage, tablesOf } from "./app.js"
import { compute, findDb, objectsOf, viewId, BUCKETS } from "./trade.js"
import { wt } from "./panel-lang.js"

const KEY = "kybernos-adaptive-ui:views:v1"
/** Browser error text follows the page language; hosts and unit tests without a page language keep the original French. */
const ui = (fr, en) => (typeof document !== "undefined" && document?.documentElement?.lang ? wt(fr, en) : fr)

async function get(path, signal) {
  const r = await fetch(path, { mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]) })
  const body = await r.json()
  if (!r.ok || body.ok !== true) throw Error("read")
  return body
}

export const readViews = async (signal, ask = get) => (await ask("/kybernos-adaptive-ui/views", signal)).views
export const readApps = async (signal, ask = get) => (await ask("/kybernos-adaptive-ui/apps", signal)).views
export const readState = (signal, ask = get) => ask("/kybernos-db/state", signal)

// Every card reads the same list: a widget changed in one place changes everywhere on the page.
function shelf() {
  let shared
  const readers = new Set()
  return {
    get: () => shared,
    set(entries) {
      if (JSON.stringify(entries) === JSON.stringify(shared)) return
      // An entry that did not change stays the same object: its card does not start reading again.
      const before = new Map((shared ?? []).map((v) => [v.id, v]))
      shared = entries && entries.map((v) => (JSON.stringify(before.get(v.id)) === JSON.stringify(v) ? before.get(v.id) : v))
      for (const cb of readers) cb()
    },
    on(cb) {
      readers.add(cb)
      return () => readers.delete(cb)
    },
  }
}
export const ownViews = shelf()
/** The Apps of the person, the proposed ones included. */
export const ownApps = shelf()

const PHONE_REFUSED = {
  get refused_on_phone() { return ui("Ce choix se fait sur ton ordinateur, pas depuis le téléphone.", "This choice is made on your computer, not from the phone.") },
  get not_connected() { return ui("Connecte d’abord Kybernos à ton compte.", "First connect Kybernos to your account.") },
  get snapshot_limit() { return ui("Tu as déjà trop de liens partagés. Arrête un partage, puis réessaie.", "You already have too many shared links. Stop sharing one, then try again.") },
  get snapshots_not_in_plan() { return ui("Ta formule ne permet pas encore d’envoyer tes widgets.", "Your plan does not allow sending your widgets yet.") },
  get network() { return ui("Le serveur ne répond pas. Réessaie dans un moment.", "The server is not responding. Try again in a moment.") },
}
/** The widgets on the phone: `state`, `connect` or `disconnect`. Null when this Kybernos does not offer it. */
export async function askPhone(op, send = fetch) {
  const r = await send("/kybernos-adaptive-ui/phone", { method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" }, body: JSON.stringify({ op }), signal: AbortSignal.timeout(40000) })
  if (r.status === 404 || !(r.headers.get("content-type") ?? "").includes("json")) return null
  const body = await r.json()
  if (body.ok !== true) throw Error(PHONE_REFUSED[body.error] ?? ui("Ça n’a pas marché. Réessaie.", "That did not work. Try again."))
  return body
}

const REFUSED = {
  get refused_on_phone() { return ui("Ce choix se fait sur ton ordinateur, pas depuis le téléphone.", "This choice is made on your computer, not from the phone.") },
  get full() { return ui("Tu as déjà 24 widgets. Retires-en un pour garder celui-ci.", "You already have 24 widgets. Remove one to keep this one.") },
  get unknown_widget() { return ui("Ce widget n’existe plus. Demande à Kaby de le refaire.", "This widget no longer exists. Ask Kaby to make it again.") },
  get full_apps() { return ui("Tu as déjà 12 Apps. Retires-en une pour créer celle-ci.", "You already have 12 Apps. Remove one to create this one.") },
  get unknown_app() { return ui("Cette App n’existe plus. Demande à Kaby de la refaire.", "This App no longer exists. Ask Kaby to make it again.") },
  get not_a_widget() { return ui("Ce n’est pas le code d’un widget. Copie-le en entier, du début à la fin.", "This is not a widget code. Copy it in full, from start to finish.") },
}
const refusal = (body) =>
  body?.error === "other_tables"
    ? ui(`Les Tables de cet ordinateur n’ont pas ce que ce widget lit : ${body.tables.join(", ")}. Il faut les mêmes Tables, avec les mêmes champs.`, `This computer’s Tables do not have what this widget reads: ${body.tables.join(", ")}. It needs the same Tables with the same fields.`)
    : REFUSED[body?.error]
/** One choice of the person on a widget Kaby made for them: keep, remove, or look ({ size, show }). Answers the views as they are now. */
export const changeWidget = (view, op, look = {}, send = fetch) => press({ id: view.id, op, ...look }, send)
/** A widget made on another Kybernos, from the line its maker copied. */
export const addWidget = (code, send = fetch) => press({ op: "add", code }, send)
/** One press on an App: create, keep, undo, remove. Answers the Apps as they are now. */
export const changeApp = (app, op, more = {}, send = fetch) => press({ ...more, id: app.id, op }, send, "/kybernos-adaptive-ui/apps", ownApps)
async function press(what, send, path = "/kybernos-adaptive-ui/widgets", into = ownViews) {
  const r = await send(path, {
    method: "POST", mode: "same-origin", credentials: "same-origin", redirect: "error", headers: { "content-type": "application/json" },
    body: JSON.stringify(what), signal: AbortSignal.timeout(15000),
  }).catch(() => null)
  const body = await r?.json().catch(() => null)
  if (into === ownApps && body?.error === "full") body.error = "full_apps"
  if (!body?.ok) throw Error(refusal(body) ?? ui("Le choix n’a pas été enregistré. Réessaie.", "The choice was not saved. Try again."))
  into.set(body.views)
}

// The rows of a table are read again only when its database changed.
const tables = new Map()
async function readTables(db, objects, signal, ask) {
  const records = {}
  for (const object of objects) {
    const path = `/kybernos-db/records?db=${encodeURIComponent(db.id)}&object=${encodeURIComponent(object)}`
    const kept = tables.get(path)
    if (!kept || !db.fingerprint || kept.fingerprint !== db.fingerprint) tables.set(path, await ask(path, signal))
    records[object] = tables.get(path)
  }
  return records
}
export async function readView(view, signal, ask = get) {
  const state = await readState(signal, ask)
  const db = findDb(state, view.db, view.base)
  return compute(view, state, await readTables(db, objectsOf(view, db), signal, ask))
}
/** The pages of an App, each with its rows, in their order. */
export async function readPages({ pages, base }, signal, ask = get) {
  const state = await readState(signal, ask)
  const db = findDb(state, undefined, base)
  const wanted = [...new Set(pages.flatMap(tablesOf))].filter((k) => db?.objects.some((o) => o.key === k))
  const records = await readTables(db, wanted, signal, ask)
  return { today: state.today, db: db && { id: db.id, name: db.name, objects: db.objects, hosted: Boolean(db.published) }, pages: pages.map((p) => readPage(p, base, state, records)) }
}

/** Called after a row moved: every card open on the page reads again at once. */
const moved = new Set()
export const onMoved = (cb) => {
  moved.add(cb)
  return () => moved.delete(cb)
}
/** Every card open on the page reads its Tables again. */
export function readAgain() {
  tables.clear()
  for (const cb of moved) cb()
}
const MOVE_REFUSED = {
  get changed() { return ui("Cette ligne a changé entre-temps : rien n’a été modifié. Regarde où elle en est.", "This row changed in the meantime: nothing was modified. Check where it now stands.") },
  get refused_on_phone() { return ui("Ce changement se fait sur ton ordinateur, pas depuis le téléphone.", "This change is made on your computer, not from the phone.") },
}
/** One row to another step, as the person in their own Tables. The row is read again first: one that moved meanwhile is left alone. */
export async function moveRow(moves, id, from, to, send = fetch) {
  const same = { mode: "same-origin", credentials: "same-origin", redirect: "error" }
  const at = `db=${encodeURIComponent(moves.db)}&object=${encodeURIComponent(moves.object)}`
  const ask = async (path, init) => {
    const r = await send("/kybernos-db/" + path, { ...same, ...init, signal: AbortSignal.timeout(15000) }).catch(() => null)
    const body = await r?.json().catch(() => null)
    if (!body?.ok) throw Error(MOVE_REFUSED[body?.error] ?? ui("Le changement n’a pas été enregistré. Réessaie.", "The change was not saved. Try again."))
    return body
  }
  const { records } = await ask("records?" + at, { cache: "no-store" })
  if (records.find((r) => r.id === id)?.values[moves.by.key] !== from) throw Error(MOVE_REFUSED.changed)
  await ask("write", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ db: moves.db, object: moves.object, op: "update", id, values: { [moves.by.key]: to } }) })
  readAgain()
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
