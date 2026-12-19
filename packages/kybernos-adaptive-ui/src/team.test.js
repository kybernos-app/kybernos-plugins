import assert from "node:assert/strict"
import { test } from "node:test"
import { recipeFor, standing } from "./online.js"
import { movable, oneStep, seenPage, teamRecipe, whole } from "./team.js"
import * as drawn from "../../kybernos-webapp-creator/templates/tables/lib/team-draw.mjs"

const app = { id: "app:a1b2c3d4", name: "Devis pro" }
const words = (t) => ({ en: t, fr: t })
const board = { id: "pabc123", kind: "board", name: "Commandes", object: "orders", title: "title", amount: "value", by: "stage", steps: ["new", "paid", "packed"] }
const widget = (label, metric) => ({ size: "small", view: { id: "w00000000", name: words(label), desc: words(label), db: "own", metrics: [{ label: words(label), ...metric }], style: "number" } })
const home = { id: "pabc124", kind: "home", name: "Accueil", widgets: [widget("En tout", { object: "orders" }), widget("Valeur", { object: "orders", sum: "value" })] }
const option = (key) => ({ key, label: key.toUpperCase() })
const fields = [{ key: "title", type: "text", label: "Titre" }, { key: "value", type: "money", currency: "EUR", label: "Valeur" }, { key: "stage", type: "choice", label: "Étape", options: ["new", "paid", "packed", "sent"].map(option) }]
const tables = (keep = () => true, more = {}) => ({ id: "db", name: "Boutique", objects: [{ key: "orders", label: "Commandes", fields: fields.filter(keep), ...more }] })
const noValue = (f) => f.key !== "value"

test("a page for the team has one recipe, the same on both sides, and it is never the one of a page for clients", () => {
  for (const page of [board, home]) {
    const recipe = recipeFor(app, page)
    assert.equal(recipe.shop, "Devis pro")
    assert.equal(JSON.stringify(drawn.teamRecipe(JSON.parse(JSON.stringify(recipe)))), JSON.stringify(recipe))
    assert.equal(JSON.stringify(teamRecipe({ ...Object.fromEntries(Object.entries(recipe).reverse()), extra: "<x>" })), JSON.stringify(recipe))
    assert.equal(standing(app, page, [{ recipe }]), "same")
    assert.equal(standing({ ...app, name: "Autre" }, page, [{ recipe }]), "old")
  }
  for (const bad of [null, {}, { ...board, shop: "" }, { ...board, shop: "x", kind: "form", fields: ["title"] }, { ...board, shop: "x", steps: ["new"] }, { ...home, shop: "x", widgets: [] }]) assert.equal(teamRecipe(bad), null)
})

test("a colleague sees a page as far as their profile goes: a figure is whole or not there", () => {
  const [b, h] = [board, home].map((p) => teamRecipe({ ...p, shop: "x" }))
  assert.equal(seenPage(b, tables()), b)
  assert.equal(seenPage(b, tables(noValue)), null)
  assert.equal(seenPage({ ...b, object: "gone" }, tables()), null)
  assert.deepEqual(seenPage(h, tables(noValue)).widgets.map((w) => w.view.name.fr), ["En tout"])
  assert.ok(whole(h, tables()))
  assert.ok(!whole(h, tables(noValue)))
  assert.equal(seenPage(h, { ...tables(), objects: [] }), null)
})

test("a press is one step of the board, for whoever may change that field", () => {
  assert.ok(oneStep(board, "new", "paid") && oneStep(board, "paid", "new"))
  for (const [from, to] of [["new", "packed"], ["packed", "sent"], ["new", "new"], [undefined, "new"], ["__proto__", "paid"]]) assert.ok(!oneStep(board, from, to))
  assert.ok(!oneStep(home, "new", "paid"))
  assert.ok(movable(board, tables()))
  assert.ok(!movable(board, tables(undefined, { can: { update: false } })))
  assert.ok(!movable(board, { ...tables(), objects: [{ ...tables().objects[0], fields: fields.map((f) => ({ ...f, access: "read" })) }] }))
})

test("the page is text where people typed it, without script or inline style; its buttons carry the step", () => {
  const db = tables()
  const x = '"><img src=x onerror=alert(1)> style="'
  const rows = { orders: { records: [{ id: "R1", values: { title: x, value: 12, stage: "new" } }, { id: "R2", values: { title: "Deux", value: 30, stage: "packed" } }] } }
  const draw = (page, more = {}) => {
    const p = teamRecipe({ ...page, shop: app.name })
    return drawn.teamPage({ pages: [p], page: p, read: drawn.readPage(p, "db", { dbs: [db], today: "2026-12-19" }, rows), db, today: "2026-12-19", to: (id) => "/t/a/" + id, csrf: "T", ...more })
  }
  const html = draw(board)
  assert.doesNotMatch(html, /<img src=x|<script|<style| style="/)
  assert.match(html, /name="to" value="paid"/)
  assert.equal(html.split("<form").length, 2, "the last step has no button")
  assert.match(html, /aria-current="page"/)
  assert.doesNotMatch(html, /Undo/)
  assert.match(draw(board, { moved: "R2.paid.packed" }), /Deux : PACKED<\/p><form.*name="from" value="packed".*name="to" value="paid".*name="undo".*>Undo</)
  assert.doesNotMatch(draw(board, { moved: "R2.new.paid" }), /Undo/, "a press that no longer stands")
  assert.match(draw(board, { late: true }), /a changé entre-temps/)
  assert.match(draw(home), /42/)
  assert.doesNotMatch(draw(home), / style="/)
})
