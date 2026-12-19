// The pages of an App on the web, for clients or for the team: what is online now, and the presses that change it. All of it goes through the Publish of the person's own Tables (kybernos-db): nothing is sent
// anywhere else, and the key of the web app never reaches this page.
import { recipeOf } from "../../kybernos-webapp-creator/templates/tables/lib/client-recipe.mjs"
import { teamRecipe } from "./team.js"

const WHY = {
  unreachable: "Ton ordinateur cloud ne répond pas. Réessaie dans un moment.",
  refused_on_phone: "Ce choix se fait sur ton ordinateur, pas depuis le téléphone.",
  "old-web-app": "L’app web de tes Tables est d’une version plus ancienne. Mets à jour ton ordinateur cloud, puis réessaie.",
  "page-fields": "Cette page lit des champs que tes Tables en ligne n’ont pas, ou des données personnelles. Demande à Kaby de l’adapter.",
  invalid: "Cette page ne peut pas être publiée telle quelle. Demande à Kaby de la refaire.",
  unavailable: "La publication n’est pas disponible sur cet ordinateur.",
  sensitive: "Tes Tables ont des champs marqués sensibles ou secrets : ils ne partent jamais sur le web. Demande à Kaby de les retirer ou de changer leur protection.",
  "too-big": "Tes Tables sont trop grosses pour être publiées d’un coup.",
  archived: "Ces Tables sont rangées : rétablis-les d’abord.",
  busy: "Tes Tables sont déjà en cours de publication. Attends la fin.",
  changed: "Tes Tables ont changé pendant l’envoi. Rien n’a été publié : réessaie.",
  budget: "Le budget de ton ordinateur cloud est épuisé.",
  "no-host": "Il te faut un ordinateur cloud pour mettre une page en ligne.",
  "hosts-unreachable": "La liste de tes ordinateurs cloud ne répond pas. Réessaie dans un moment.",
  "unknown-host": "Cet ordinateur cloud n’est plus dans ta liste. Choisis-en un autre.",
}
export const why = (code) => WHY[code] ?? "Ça n’a pas marché. Rien n’a changé en ligne. Réessaie."

async function ask(path, body, send, ms = 30000) {
  const r = await send("/kybernos-db/" + path, {
    mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(ms),
    ...(body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => null)
  const answer = r === null ? { error: "unreachable" } : r.status === 404 ? { error: "unavailable" } : await r.json().catch(() => ({}))
  if (answer.ok !== true) throw Object.assign(Error(why(answer.error)), { code: answer.error })
  return answer
}

/** What goes online for one page: its recipe, never a row. */
export const recipeFor = (app, page) => (page.kind === "form" ? recipeOf({ ...page, shop: page.shop || app.name }) : teamRecipe({ ...page, shop: app.name }))
/** `none`, `same` as the page on screen, or `old`. */
export function standing(app, page, online) {
  const there = online?.find((p) => p.recipe.id === page.id)
  return !there ? "none" : JSON.stringify(there.recipe) === JSON.stringify(recipeFor(app, page)) ? "same" : "old"
}
/** The pages online for these Tables, `[]` when they are not on the web at all. */
export const onlinePages = (db, send = fetch) =>
  ask("pages?db=" + encodeURIComponent(db), null, send).then((a) => a.pages, (e) => { if (["not-published", "unavailable"].includes(e.code)) return []; throw e })
/** Puts a page online, replaces it, or takes it off (`recipe` null). Answers the list after it. */
export const putPage = async (db, page, recipe, send = fetch) => (await ask("page", { db, page, recipe }, send)).pages
/** What sending the Tables to a cloud computer means, and the computers there are. */
export const beforeHosting = (db, send = fetch) => ask("publish-check?db=" + encodeURIComponent(db), null, send)
/** The address that opens the web app of the Tables as its owner: for ten minutes, once. */
export const openWeb = async (db, send = fetch) => (await ask("open-web", { db }, send)).url
/** Sends the Tables to that computer: it can take a minute or two. */
export const hostTables = (db, host, send = fetch) => ask("publish", { db, host, confirm: true }, send, 300000)
/** Takes off the pages that are about to disappear here: one that stayed online would have nobody to take it off. */
export async function takeOff(db, pages, send = fetch) {
  if (pages.length === 0) return
  const online = await onlinePages(db, send)
  for (const p of pages) if (online.some((o) => o.recipe.id === p.id)) await putPage(db, p.id, null, send)
}
