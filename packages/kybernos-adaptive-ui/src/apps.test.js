import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { appsGuide, makeAppTool, openApps, pagesFrom } from "../apps.mjs"
import { MAX_APPS } from "../page-check.mjs"
import { changesOf, readPage, tablesOf } from "./app.js"
import { patch, validate } from "./contract.js"
import { decode } from "./store.js"

const BASE = "01JAAAAAAAAAAAAAAAAAAAAAAA"
const f = (key, type, label, more) => ({ key, type, label, protection: "normal", ...more })
const quote = [
  f("client", "text", "Client", { required: true }), f("mail", "email", "E-mail", { protection: "personal" }), f("what", "longtext", "Pièces"), f("total", "money", "Montant", { currency: "EUR" }),
  f("stage", "choice", "Étape", { options: [{ key: "new", label: "Demandé" }, { key: "sent", label: "Envoyé" }, { key: "won", label: "Signé" }] }),
  f("iban", "text", "IBAN", { protection: "sensitive" }), f("photo", "attachment", "Photo"),
]
const goods = [f("name", "text", "Nom"), f("price", "money", "Prix", { currency: "EUR" }), f("photo", "attachment", "Photo"), f("stock", "number", "Stock")]
const shape = [{ id: BASE, name: "Atelier", objects: [{ key: "quote", label: "Devis", fields: quote }, { key: "goods", label: "Catalogue", fields: goods }] }]
const ask = () => ({
  title: "Devis pro",
  pages: [
    { kind: "home", name: "Aujourd’hui", widgets: [{ title: "Signés", numbers: [{ label: "signés", table: "quote", where: [{ field: "stage", op: "in", value: ["won"] }] }] }, { title: "À traiter", list: { table: "quote", columns: ["client", "stage"], steps: ["new", "sent"], buttons: true } }] },
    { kind: "board", name: "Devis", table: "quote", title: "client", by: "stage", amount: "total", note: "what", picture: "photo" },
    { kind: "gallery", name: "Catalogue", table: "Catalogue", title: "name", amount: "price", picture: "photo", note: "stock" },
    { kind: "form", name: "Page clients", table: "quote", title: "client", intro: "Composez votre table", fields: ["client", "mail"], labels: { client: "Votre <b>établissement", gone: "x" }, set: { stage: "Demandé" }, items: { table: "goods", title: "name", amount: "price", picture: "photo" }, into: "what", total: "total" },
  ],
})
const errorsOf = (change) => {
  const a = ask()
  change(a.pages, a)
  const r = pagesFrom(a, shape)
  assert.equal(r.ok, false)
  return r.errors.join("\n")
}
const jar = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "apps-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return () => join(dir, "a", "apps.json")
}
const made = (file, only) => {
  const apps = openApps({ file })
  const app = apps.save({ ...pagesFrom(ask(), shape), name: "Devis pro" })
  assert.equal(apps.act({ op: "create", id: app.id, pages: app.pages.map((p) => p.id).filter((_, i) => !only || only.includes(i)) }), null)
  return { apps, app: apps.list()[0] }
}

test("what Kaby says becomes pages over the real tables, by key or by label", () => {
  const r = pagesFrom(ask(), shape)
  assert.equal(r.ok, true, JSON.stringify(r))
  const [home, board, gallery, form] = r.pages
  assert.deepEqual(home.widgets.map((w) => w.size), ["small", "large"])
  assert.equal(home.widgets[1].view.list.buttons, undefined, "rows move on a board, never from the home page")
  assert.deepEqual(board.steps, ["new", "sent", "won"])
  assert.equal(gallery.object, "goods")
  assert.deepEqual([form.set, form.fields, form.items.object], [{ stage: "new" }, ["client", "mail"], "goods"])
  assert.deepEqual(form.labels, { client: "Votre b établissement" })
  assert.deepEqual(tablesOf(form), ["quote", "goods"])
})

test("a page that does not fit the tables says what to fix", () => {
  assert.match(errorsOf((p) => { p[1].by = "client" }), /by: client is of type text/)
  assert.match(errorsOf((p) => { p[1].steps = ["new", "lost"] }), /no option "lost".*new, sent, won/)
  assert.match(errorsOf((p) => { p[3].fields = ["client", "iban"] }), /protected/)
  assert.match(errorsOf((p) => { p[1].note = "iban" }), /protected/)
  assert.match(errorsOf((p) => { p[3].fields = ["mail"] }), /client is required/)
  assert.match(errorsOf((p) => { p[3].fields.push("what") }), /filled by the page itself/)
  assert.match(errorsOf((p) => { p[3].items.table = "quote"; p[3].items.title = "client"; delete p[3].items.amount }), /another table/)
  assert.match(errorsOf((p) => { delete p[3].into }), /into: missing/)
  assert.match(errorsOf((p) => { p[0].widgets[0].numbers[0].table = "x" }), /no table "x"/)
  assert.match(errorsOf((p) => { p[0].widgets = [] }), /1 to 6 widgets/)
  assert.match(errorsOf((p) => { p.push(...structuredClone(p)) }), /1 to 6 pages/)
  for (const a of [null, {}, { pages: "x" }, { pages: [{ kind: "script", table: "quote" }] }]) assert.equal(pagesFrom(a, shape).ok, false)
})

test("an App exists by a press of the person, with the pages they ticked", (t) => {
  const file = jar(t)
  const { apps, app } = made(file, [1, 3])
  assert.deepEqual(app.pages.map((p) => p.kind), ["board", "form"])
  assert.equal(statSync(file()).mode & 0o777, 0o600)
  const [board] = app.pages
  assert.equal(apps.act({ op: "create", id: app.id, pages: [board.id] }), "bad_request")
  assert.equal(apps.act({ op: "keep", id: app.id }), "bad_request")
  assert.equal(apps.act({ op: "remove", id: app.id }), null)
  assert.deepEqual(apps.list(), [])
  const draft = apps.save({ ...pagesFrom(ask(), shape), name: "X" })
  assert.equal(apps.act({ op: "create", id: draft.id, pages: [] }), "bad_request")
  assert.equal(apps.act({ op: "create", id: "app:a00000000", pages: [] }), "unknown_app")
  for (let i = 0; i < MAX_APPS.drafts + 4; i++) apps.save({ ...pagesFrom(ask(), shape), name: "X" })
  assert.equal(apps.list().length, MAX_APPS.drafts)
})

test("with no pages, Kaby is told what the tables hold, and nothing is made", async (t) => {
  const apps = openApps({ file: jar(t) })
  const r = await makeAppTool({ apps, shape: () => shape }).execute({ title: "Devis" })
  assert.equal(r.status, "choose")
  assert.match(r.tables[0], /^quote « Devis »: client text, .*stage choice \(new, sent, won\)/)
  assert.doesNotMatch(r.tables.join(), /iban/, "a guarded field is not named")
  assert.deepEqual(apps.list(), [])
})

test("a change is tried beside the App, then kept or taken back", async (t) => {
  const { apps, app } = made(jar(t))
  const tool = makeAppTool({ apps, shape: () => shape })
  const home = app.pages[0]
  const late = { title: "Sans réponse", numbers: [{ label: "envoyés", table: "quote", where: [{ field: "stage", op: "in", value: ["sent"] }] }] }
  const change = { id: app.id, pages: [{ page: home.id, kind: "home", widgets: [...ask().pages[0].widgets, late] }] }
  assert.equal((await tool.execute(change)).ok, true)
  const trying = apps.list()[0]
  assert.equal(trying.pages[0].widgets.length, 2, "what the person has does not move")
  assert.deepEqual([...changesOf(trying)], [[home.id, [2]]])
  assert.equal(trying.next[0].name, "Aujourd’hui")
  assert.equal(apps.act({ op: "undo", id: app.id }), null)
  assert.equal(apps.list()[0].next, undefined)
  await tool.execute(change)
  await tool.execute({ id: app.id, remove: [app.pages[2].id] })
  assert.equal(apps.act({ op: "keep", id: app.id }), null)
  assert.deepEqual(apps.list()[0].pages.map((p) => p.kind), ["home", "board", "form"])
  assert.equal(apps.list()[0].pages[0].widgets.length, 3)
  assert.match((await tool.execute({ id: app.id, pages: [{ page: "p000000", kind: "home", widgets: [late] }] })).errors[0], /no such page/)
})

test("the tool hands over a card the contract takes, and that no patch changes", async (t) => {
  const apps = openApps({ file: jar(t) })
  const tool = makeAppTool({ apps, shape: () => shape })
  const r = await tool.execute(ask())
  const card = decode(r.block.split("\n")[1])
  assert.doesNotThrow(() => validate(card))
  assert.throws(() => patch(card, [{ op: "replace", path: "/body/0/app", value: "app:a00000000" }]))
  assert.throws(() => validate({ ...card, body: [{ ...card.body[0], app: "app:x" }] }))
  assert.equal((await tool.execute({ id: r.id })).block, r.block)
  assert.equal((await tool.execute({ id: "app:a00000000" })).status, "unknown_app")
  assert.equal((await tool.execute({ title: "x", pages: [{}] })).status, "to_fix")
  assert.equal((await tool.execute()).ok, false)
  assert.doesNotMatch(r.message, /Garder/)
  const walk = (node) => {
    assert.equal(node.required, undefined)
    if (node.type === "object") assert.equal(node.additionalProperties, false), Object.values(node.properties).forEach(walk)
    if (node.items) walk(node.items)
  }
  Object.values(tool.parameters).forEach(walk)
  assert.equal(appsGuide([], []), "")
  assert.doesNotMatch(appsGuide(shape, apps.list()), /Devis pro/, "a proposal is not one of their Apps")
})

test("a page touched by hand in the file is refused, and nothing of it is drawn", (t) => {
  const file = jar(t)
  const { apps } = made(file)
  const saved = JSON.parse(readFileSync(file(), "utf8"))
  saved.apps[0].access = "all"
  saved.apps[0].pages[1].extra = "<script>"
  saved.apps[0].name = "<b>Devis</b>"
  rmSync(file())
  const again = openApps({ file: () => file() })
  assert.deepEqual(again.list(), [])
  const bad = structuredClone(saved)
  bad.apps[0].pages[3].set = { stage: "<x>" }
  for (const [content, n] of [[saved, 1], [bad, 0]]) {
    openApps({ file }).save({ ...pagesFrom(ask(), shape), name: "X" })
    writeFileSync(file(), JSON.stringify(content))
    const list = apps.list()
    assert.equal(list.length, n)
    if (n) {
      assert.equal(list[0].access, undefined)
      assert.doesNotMatch(JSON.stringify(list), /[<>]/)
    }
  }
})

test("a page reads its rows: steps with their totals, pictures by their address, and says when its table is gone", () => {
  const pages = pagesFrom(ask(), shape).pages
  const hash = "a".repeat(64)
  const row = (id, values) => ({ id, values, created: { by: "person" } })
  const state = { today: "2026-12-18", dbs: [{ id: BASE, fingerprint: "a", objects: shape[0].objects }] }
  const records = {
    quote: { records: [row("1", { client: "Dunes", stage: "new", total: 100, photo: [{ name: "a.jpg", type: "image/jpeg", hash }, { name: "b.svg", type: "image/svg+xml", hash }] }), row("2", { client: "Orme", stage: "sent", total: 50 }), row("3", { client: "Sans étape", total: 9 })] },
    goods: { records: [row("g", { name: "Mug", price: 18, stock: 4 }), row("h", { price: 3 })] },
  }
  const board = readPage(pages[1], BASE, state, records)
  assert.deepEqual(board.steps.map((s) => [s.label, s.count, s.total]), [["Demandé", 1, 100], ["Envoyé", 1, 50], ["Signé", 0, 0]])
  assert.equal(board.steps[0].rows[0].next.label, "Envoyé")
  assert.equal(board.steps[0].rows[0].pictures.length, 1, "a drawing that could hold a script is not shown")
  assert.match(board.steps[0].rows[0].pictures[0].url, /^\/kybernos-db\/file\?db=.*field=photo&hash=a{64}$/)
  assert.equal(readPage(pages[2], BASE, state, records).count, 2)
  assert.deepEqual(readPage(pages[3], BASE, state, records).items.map((i) => i.title), ["Mug"])
  assert.equal(readPage(pages[0], BASE, state, records).widgets.length, 2)
  const without = { ...state, dbs: [{ ...state.dbs[0], objects: [{ ...shape[0].objects[0], fields: quote.filter((x) => x.key !== "stage") }] }] }
  assert.deepEqual([1, 2].map((i) => readPage(pages[i], BASE, without, records).status), ["missing", "missing"])
  assert.equal(readPage(pages[1], "01JBBBBBBBBBBBBBBBBBBBBBBB", state, records).status, "missing")
})
