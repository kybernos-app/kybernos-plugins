// A page of an App opened to the person's team, in the web app of their Tables: its recipe, and what a colleague may do with it. Pure. A colleague reads and changes with the rights of
// their own profile, never with more: every row comes from the door of the Tables (kybernos-db), which has already taken away what this profile does not see.
import { soundPage } from "../page-check.mjs"
import { LIMITS, words } from "../view-check.mjs"
import { readPage } from "./app.js"

/** The recipe of a page for the team, always written the same way, or null. A page for clients is another thing, with its own recipe. */
export function teamRecipe(p) {
  const page = p?.kind === "form" ? null : soundPage(p)
  const shop = words(p?.shop, LIMITS.name).fr
  return page && shop ? { ...page, shop } : null
}

/**
 * The page as this person can read it in these Tables, or null when nothing of it is for them. A widget is there whole or not at all: a figure added up without a field their profile
 * hides would be a wrong one.
 */
export function seenPage(recipe, db) {
  const state = { dbs: [db] }
  if (recipe.kind !== "home") return readPage(recipe, db.id, state, {}).status === "ready" ? recipe : null
  // one empty row per table: what a widget reads is looked up only when there is something to read
  const records = Object.fromEntries(db.objects.map((o) => [o.key, { records: [{ id: "", values: {} }] }]))
  const widgets = recipe.widgets.filter((w) => {
    const read = readPage({ ...recipe, widgets: [w] }, db.id, state, records).widgets[0]
    return read.status === "ready" && read.broken === 0
  })
  return widgets.length > 0 ? { ...recipe, widgets } : null
}
/** Whether the Tables hold all of it: what is asked before a page goes online. */
export const whole = (recipe, db) => JSON.stringify(seenPage(recipe, db)) === JSON.stringify(recipe)

/** May this person take a row of this board to another step? Only the owner's door says nothing about it: they may. */
export function movable(recipe, db) {
  const object = db.objects.find((o) => o.key === recipe.object)
  const field = object?.fields.find((f) => f.key === recipe.by)
  return recipe.kind === "board" && Boolean(field) && object.can?.update !== false && (field.access ?? "write") === "write"
}

/** One press: a row goes one step further, or one step back. Anything else is not a press of this page. */
export const oneStep = (recipe, from, to) =>
  recipe.kind === "board" && recipe.steps.includes(from) && recipe.steps.includes(to) && Math.abs(recipe.steps.indexOf(from) - recipe.steps.indexOf(to)) === 1
