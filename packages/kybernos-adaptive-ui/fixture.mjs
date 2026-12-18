// A disposable acceptance fixture, never open an existing database or use the owner's home.
import { realpathSync, existsSync } from "node:fs"
import { pathToFileURL } from "node:url"
import assert from "node:assert/strict"
const [base, home, mode] = process.argv.slice(2)
assert.equal(home, process.env.DSH_HOME)
assert.equal(home, process.env.HOME)
assert.match(realpathSync(home), /^\/(private\/)?tmp\/kabydev\.[a-zA-Z0-9]{8}$/)
const load = (path) => import(pathToFileURL(`${base}/${path}`).href)
const { makeService } = await load("agent/service.mjs"),
  { dbsDir } = await load("index.js"),
  { makeApi } = await load("api.mjs")
const dir = dbsDir(home)
assert.equal(existsSync(dir), false)
const service = makeService({ dir })
try {
  const { db } = service.create({ name: "Atelier isolé", by: "agent" })
  const options = [
    { key: "new", label: "À qualifier" },
    { key: "sent", label: "Devis envoyé" },
    { key: "won", label: "Gagné" },
  ]
  assert.ok(
    db.addObject(
      {
        key: "deal",
        label: "Opportunités fictives",
        title: "name",
        fields: [
          { key: "name", label: "Titre", type: "text", required: true },
          { key: "stage", label: "Étape", type: "choice", required: true, options },
        ],
      },
      "agent",
    ).ok,
  )
  const api = makeApi({ service }),
    states = []
  const testing = mode === "test" || mode === "records"
  for (let i = 1; i <= (testing ? 6 : 4); i++) {
    const stage = options[(i - 1) % options.length].key
    assert.ok(db.create("deal", { name: `Exemple ${i}`, stage }, "agent").ok)
    if (testing && i >= 4) {
      const state = api.state()
      states.push(mode === "records"
        ? { state, rows: api.records({ db: state.dbs[0].id, object: "deal", limit: "6" }) }
        : state)
    }
  }
  if (mode === "records") {
    const before = states.at(-1), id = before.rows.records.find(r => r.values.name === "Exemple 1").id
    const target = { db: before.state.dbs[0].id, object: "deal" }
    const body = { ...target, op: "update", id, values: { stage: "sent" } }
    const answer = api.write(body)
    assert.ok(answer.ok && answer.applied)
    const rows = api.records({ ...target, limit: "6" })
    assert.deepEqual(rows.records.find(r => r.id === id), answer.record)
    assert.deepEqual(answer.record.values, { name: "Exemple 1", stage: "sent" })
    states.push({ body, answer, state: api.state(), rows })
  }
  if (testing) process.stdout.write(JSON.stringify(states))
  else console.log("Table temporaire : 4 opportunités fictives. Aucune connexion externe.")
} finally {
  service.close()
}
