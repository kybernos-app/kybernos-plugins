import assert from "node:assert/strict"
import { test } from "node:test"
import { beforeHosting, onlinePages, putPage, recipeFor, standing, takeOff } from "./online.js"

const app = { id: "app:a1b2c3d4", name: "Devis pro" }
const form = { id: "pabc123", kind: "form", name: "Demande", object: "quote", title: "client", into: "what", total: "total", fields: ["client", "mail"], labels: { client: "Votre nom" }, set: { stage: "new" }, shop: "", lang: "fr", color: "clay", intro: "Dites-nous", items: { object: "goods", title: "name", amount: "price" } }
const answer = (body, status = 200) => ({ status, json: async () => body })

test("the page online is told from the one on screen by its recipe", () => {
  const recipe = recipeFor(app, form)
  assert.equal(recipe.shop, "Devis pro")
  assert.equal(recipe.kind, undefined)
  const online = [{ recipe: JSON.parse(JSON.stringify(recipe)), url: "https://x.test/p/a/pabc123" }]
  assert.equal(standing(app, form, online), "same")
  assert.equal(standing(app, { ...form, intro: "Autre" }, online), "old")
  assert.equal(standing({ ...app, name: "Autre" }, form, online), "old")
  assert.equal(standing(app, form, []), "none")
  assert.equal(standing(app, form, null), "none")
  assert.equal(recipeFor(app, { ...form, items: { object: "quote", title: "client" } }), null, "never the table it fills")
})

test("Tables that are not on the web have no page there; a silence is not an absence", async () => {
  assert.deepEqual(await onlinePages("db", async () => answer({ ok: false, error: "not-published" }, 409)), [])
  assert.deepEqual(await onlinePages("db", async () => answer({}, 404)), [])
  await assert.rejects(onlinePages("db", async () => answer({ ok: false, error: "unreachable" }, 503)), /ne répond pas/)
  await assert.rejects(onlinePages("db", async () => { throw Error("off") }), /ne répond pas/)
  await assert.rejects(beforeHosting("db", async () => answer({ ok: false, error: "weird <b>" }, 500)), /^Error: Ça n’a pas marché/)
})

test("a page that goes away here goes offline first, and only if it is online", async () => {
  const calls = []
  const send = async (path, init) => {
    calls.push([path, init.body && JSON.parse(init.body)])
    return answer({ ok: true, pages: [{ recipe: recipeFor(app, form), url: "" }] })
  }
  await takeOff("db", [], send)
  assert.equal(calls.length, 0)
  await takeOff("db", [form, { ...form, id: "pfffff0" }], send)
  assert.deepEqual(calls, [["/kybernos-db/pages?db=db", undefined], ["/kybernos-db/page", { db: "db", page: "pabc123", recipe: null }]])
  await putPage("db", "pabc123", recipeFor(app, form), send)
  assert.equal(calls[2][1].recipe.object, "quote")
})
