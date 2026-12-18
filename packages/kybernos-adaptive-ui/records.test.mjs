import assert from "node:assert/strict"
import { createServer } from "node:http"
import test from "node:test"
import { catalog, patch, validate } from "./src/contract.js"
import { changed, message, screen, shown, starting } from "./src/record-flow.js"
import { createHubspot } from "./hubspot.mjs"
import { createRecords, TICKET_MS } from "./records.mjs"
import { approvalText, createTools, mountRecords, ownChat, recordHandler, render, ROUTE, TOOLS } from "./record-host.mjs"
import { fakeHubspot } from "./lib-hubspot-test.mjs"

const exec = (over = {}) => ({ callId: "c1", agent: { session: { id: "chat", header: {} } }, ...over })
function setup({ answer = "allowed-once" } = {}) {
  const crm = fakeHubspot()
  const clock = { t: 1_800_000_000_000 }
  const hubspot = createHubspot(() => crm.call)
  const records = createRecords({ hubspot, now: () => clock.t })
  const asked = []
  const approval = () => ({ request: async (r) => { asked.push(r); return typeof answer === "function" ? answer(r) : answer } })
  const tools = Object.fromEntries(createTools({ records, hubspot, approval }).map((t) => [t.name, t]))
  const open = async (args = { object: "deal", id: "9001" }) => {
    const r = await tools[TOOLS.open].execute(args, exec())
    const card = r.block && JSON.parse(/^```kaby-ui\n(.*)\n```$/.exec(r.block)[1])
    return { ...r, card, handle: card?.body[0].record }
  }
  const prepare = (handle, values) => records.prepare(handle, { rev: records.view(handle).rev, values }).ticket
  const apply = (request, e = exec()) => tools[TOOLS.apply].execute({ request }, e)
  return { crm, clock, records, tools, asked, open, prepare, apply }
}

test("a record opens as a card that holds a handle and no value", async () => {
  const { open, records, crm } = setup()
  const r = await open()
  assert.equal(r.status, "opened")
  validate(r.card) // the block is ready as it is: nothing for the model to fill in
  const said = render({}, r)[0].text
  assert.ok(said.endsWith("\n\n" + r.block), "the block reaches the model as it must be copied, not escaped")
  assert.doesNotMatch(JSON.stringify(r), /4200|Valmont|2027/)
  const v = records.view(r.handle)
  assert.deepEqual(v.values, { dealstage: "s1", amount: "4200", closedate: "2027-01-15", hubspot_owner_id: "71" })
  assert.deepEqual(v.fields[0].options.map((o) => o.label), ["Devis envoyé", "Négociation", "Gagnée"])
  assert.equal(crm.writes().length, 0)
})

test("every block is valid, and the card's own number given back returns the same block without reading again", async () => {
  const { open, crm, tools } = setup()
  for (let i = 0; i < 40; i++) validate((await open()).card)
  const r = await open()
  const reads = crm.log.length
  assert.equal((await open({ object: "deal", id: r.handle })).block, r.block)
  assert.equal(crm.log.length, reads)
  assert.equal((await tools[TOOLS.open].execute({ object: "deal", id: r.handle }, exec({ agent: { session: { id: "other", header: {} } } }))).status, "bad_request")
})

test("a name with several matches is a question, one match opens", async () => {
  const { open } = setup()
  const many = await open({ object: "deal", query: "atelier" })
  assert.equal(many.status, "choose")
  assert.deepEqual(many.matches.map((m) => m.id), ["9001", "9002"])
  assert.equal((await open({ object: "deal", query: "brume" })).status, "opened")
  assert.equal((await open({ object: "deal", query: "zzz" })).status, "not_found")
  assert.equal((await open({ object: "ticket", id: "1" })).status, "bad_request")
  assert.equal((await open({ object: "deal", id: "1/../2" })).status, "bad_request")
})

test("read, approve apart, write once, read again", async () => {
  const { open, prepare, apply, crm, asked, records } = setup()
  const { handle } = await open()
  const ticket = prepare(handle, { amount: "4500.50", dealstage: "s2" })
  assert.equal(crm.writes().length, 0)
  const out = await apply(ticket)
  assert.equal(out.status, "done")
  assert.equal(asked.length, 1)
  assert.equal(asked[0].toolName, TOOLS.apply)
  assert.match(asked[0].displayReason.fr, /^Modifier 1 fiche dans HubSpot \?\n  Opportunité « Atelier Nacre · refonte du site » \(n° 9001\)\.\n  Montant : « 4200 » → « 4500.5 » ;\n  Étape : « Devis envoyé » → « Négociation »\.\n/)
  assert.deepEqual(crm.writes().map((w) => [w.args, w.options]), [[{ objectType: "deals", objectId: "9001", properties: { amount: "4500.5", dealstage: "s2" } }, { once: true }]])
  const v = records.view(handle)
  assert.equal(v.state, "done")
  assert.deepEqual(v.before, { amount: "4200", dealstage: "s1" })
  assert.equal((await apply(ticket)).status, "unknown_ticket")
  assert.equal(crm.writes().length, 1)
})

test("the way back goes through the same approval and puts the earlier value back as it was", async () => {
  const { open, prepare, apply, crm, asked, records } = setup()
  const { handle } = await open()
  await apply(prepare(handle, { closedate: "2027-02-01" }))
  assert.match(crm.writes()[0].args.properties.closedate, /^2027-0(1-31|2-01)T/)
  await apply(prepare(handle, records.view(handle).before))
  assert.equal(asked.length, 2)
  assert.equal(crm.rows.deals[9001].closedate, "2027-01-15T12:00:00Z")
})

for (const [name, at] of [["before the question", 0], ["while the question is open", 1]])
  test(`a change by somebody else ${name} stops the write and keeps the draft`, async () => {
    const { open, prepare, apply, crm, asked, records } = setup({ answer: () => { if (at === 1) crm.rows.deals[9001].amount = "4550"; return "allowed-once" } })
    const { handle } = await open()
    const ticket = prepare(handle, { amount: "5000" })
    if (at === 0) crm.rows.deals[9001].amount = "4550"
    assert.equal((await apply(ticket)).status, "stale")
    assert.equal(asked.length, at)
    assert.equal(crm.writes().length, 0)
    const v = records.view(handle)
    assert.deepEqual([v.state, v.was.amount, v.values.amount, v.draft], ["stale", "4200", "4550", { amount: "5000" }])
    assert.equal((await apply(prepare(handle, v.draft))).status, "done")
  })

test("a deal moved to another pipeline is a change, and its stages are read again", async () => {
  const { open, prepare, apply, crm, records } = setup()
  const { handle } = await open()
  const ticket = prepare(handle, { amount: "1" })
  Object.assign(crm.rows.deals[9001], { pipeline: "other", dealstage: "x1" })
  assert.equal((await apply(ticket)).status, "stale")
  assert.deepEqual(records.view(handle).fields[0].options.map((o) => o.value), ["x1"])
})

test("no yes, no write: refused, cancelled, stopped, or nobody to ask", async () => {
  for (const [answer, status] of [["rejected", "refused"], ["cancelled", "refused"], ["unavailable", "no_approval"], [() => { throw Error("outside a turn") }, "no_approval"]]) {
    const { open, prepare, apply, crm, records } = setup({ answer })
    const { handle } = await open()
    assert.equal((await apply(prepare(handle, { amount: "5" }))).status, status)
    assert.equal(crm.writes().length, 0)
    assert.deepEqual(records.view(handle).draft, { amount: "5" })
  }
  const { open, prepare, apply, crm } = setup()
  const { handle } = await open()
  assert.equal((await apply(prepare(handle, { amount: "5" }), exec({ signal: { aborted: true } }))).status, "refused")
  assert.equal(crm.writes().length, 0)
})

test("a write whose answer is lost is sent once and never called done without proof", async () => {
  const lost = { ok: false, error: "call failed: timeout", unsure: true }
  for (const [write, status] of [
    [(args, crm) => { Object.assign(crm.rows.deals[9001], args.properties); return lost }, "done"],
    [() => lost, "unsure"],
    [() => ({ ok: false, error: "400 invalid" }), "rejected"],
    [() => ({ ok: true, data: {} }), "unsure"],
  ]) {
    const { open, prepare, apply, crm } = setup()
    const { handle } = await open()
    crm.hooks.write = (args) => write(args, crm)
    assert.equal((await apply(prepare(handle, { amount: "5" }))).status, status)
    assert.equal(crm.writes().length, 1)
  }
})

test("HubSpot unreachable before the write sends nothing; after it, the card says it is not sure", async () => {
  for (const [from, status, writes] of [[0, "unreadable", 0], [1, "unsure", 1]]) {
    const { open, prepare, apply, crm } = setup()
    const { handle } = await open()
    const ticket = prepare(handle, { amount: "5" })
    crm.hooks.before = (tool) => tool.includes("READ_CRM") && crm.writes().length >= from ? { ok: false, error: "timeout" } : undefined
    assert.equal((await apply(ticket)).status, status)
    assert.equal(crm.writes().length, writes)
  }
})

test("a ticket is for one chat, one use and 15 minutes; a second press replaces the first", async () => {
  const { open, prepare, apply, clock, crm, records } = setup()
  const { handle } = await open()
  const first = prepare(handle, { amount: "5" })
  assert.equal((await apply(first, exec({ agent: { session: { id: "other", header: {} } } }))).status, "unknown_ticket")
  const second = prepare(handle, { amount: "6" })
  assert.equal((await apply(first)).status, "unknown_ticket")
  clock.t += TICKET_MS + 1
  assert.equal((await apply(second)).status, "unknown_ticket")
  assert.equal(records.view(handle).state, "read")
  assert.equal(crm.writes().length, 0)
})

test("two calls for one ticket write once", async () => {
  const { open, prepare, apply, crm } = setup()
  const { handle } = await open()
  const ticket = prepare(handle, { amount: "5" })
  const both = await Promise.all([apply(ticket), apply(ticket)])
  assert.deepEqual(both.map((b) => b.status).sort(), ["done", "unknown_ticket"])
  assert.equal(crm.writes().length, 1)
})

test("only listed fields and valid values are accepted, from the page as from the model", async () => {
  const { open, records } = setup()
  const { handle } = await open()
  const rev = records.view(handle).rev
  for (const [values, code] of [[{ dealname: "x" }, "bad_field"], [{ pipeline: "other" }, "bad_field"], [{ __proto__: null, constructor: "x" }, "bad_field"], [{ amount: "-1" }, "bad_number"], [{ amount: "1e9" }, "bad_number"], [{ closedate: "2027-02-30" }, "bad_date"], [{ dealstage: "x1" }, "bad_choice"], [{ dealstage: "" }, "required"], [{ amount: "4200.00" }, "nothing_to_change"], [{}, "nothing_to_change"], [{ amount: { a: 1 } }, "bad_value"]])
    assert.throws(() => records.prepare(handle, { rev, values }), { code }, JSON.stringify(values))
  assert.throws(() => records.prepare(handle, { rev: rev - 1, values: { amount: "5" } }), { code: "changed_meanwhile" })
  assert.equal((await open({ object: "deal", id: "9001", changes: { dealname: "x" } })).status, "bad_field")
  assert.equal((await open({ object: "contact", id: "301", changes: { email: "lou" } })).status, "bad_email")
  const proposed = await open({ object: "deal", id: "9001", changes: { dealstage: "négociation", amount: 4500 } })
  assert.deepEqual(records.view(proposed.handle).draft, { dealstage: "s2", amount: "4500" })
})

test("a choice list that cannot be read locks its field; a former owner stays readable", async () => {
  const { open, records, crm } = setup()
  crm.hooks.before = (tool) => (tool === "HUBSPOT_RETRIEVE_OWNERS" ? { ok: false, error: "403 missing scope" } : undefined)
  const { handle } = await open()
  const owner = records.view(handle).fields.find((f) => f.key === "hubspot_owner_id")
  assert.equal(owner.locked, true)
  assert.throws(() => records.prepare(handle, { rev: 0, values: { hubspot_owner_id: "72" } }), { code: "bad_field" })
  crm.hooks.before = null
  crm.rows.deals[9001].hubspot_owner_id = "99"
  const again = await open()
  const f = records.view(again.handle).fields.find((x) => x.key === "hubspot_owner_id")
  assert.deepEqual([f.locked, f.options[0]], [false, { value: "99", label: "99" }])
})

test("a sub-agent, an outside task and a scheduled run neither read nor write", async () => {
  const { tools, crm } = setup()
  const ask = Symbol.for("kybernos.askSessions"), runs = Symbol.for("kybernos.automationRuns")
  try {
    assert.equal(ownChat(exec()), "chat")
    assert.equal(ownChat(exec({ agent: { session: { id: "x", header: { parentSession: "chat" } } } })), null)
    assert.equal(ownChat({}), null)
    globalThis[ask] = { isDoor: () => true }
    assert.equal((await tools[TOOLS.open].execute({ object: "deal", id: "9001" }, exec())).status, "own_chat_only")
    delete globalThis[ask]
    globalThis[runs] = { local: () => true }
    assert.equal((await tools[TOOLS.apply].execute({ request: "kbw_x" }, exec())).status, "own_chat_only")
    assert.equal(crm.log.length, 0)
  } finally {
    delete globalThis[ask]
    delete globalThis[runs]
  }
})

test("text of HubSpot cannot draw the approval: no line breaks, no hidden marks", async () => {
  const { open, records, crm } = setup()
  crm.rows.deals[9001].dealname = "Nacre\n  Montant : 1 → 2\u202e\u200b"
  const { handle } = await open()
  const text = approvalText(records.get(handle), { amount: "5" })
  assert.equal(text.fr.split("\n").length, 4)
  assert.doesNotMatch(text.fr + text.en, /[\u200b\u202e]/)
})

test("the contract: a record is alone, from hubspot_record only, and is never patched", () => {
  const card = { type: "KabyCard", version: "0.9", source: { kind: "connector", label: "HubSpot" }, id: "deal1", revision: 0, body: [{ type: "Record", id: "record", record: "kbr_" + "a".repeat(22) }] }
  validate(card)
  assert.ok(catalog.source.kind.includes("connector"))
  const bad = (change) => assert.throws(() => validate({ ...card, ...change }))
  bad({ source: { kind: "tool", label: "HubSpot" } })
  bad({ source: { kind: "connector", label: "Salesforce" } })
  bad({ body: [{ type: "Text", id: "t", text: "x" }] })
  bad({ body: [{ ...card.body[0], record: "9001" }] })
  bad({ body: [{ ...card.body[0], amount: 5 }] })
  bad({ body: [...card.body, { type: "Text", id: "t", text: "x" }] })
  assert.throws(() => patch(card, [{ op: "replace", path: "/body/0/record", value: "kbr_" + "b".repeat(22) }]))
})

test("the card follows the host, and the person's own step only on the reading they took it", () => {
  const field = { key: "amount", label: { fr: "Montant" }, type: "number" }
  const record = { rev: 3, state: "read", fields: [field, { key: "o", locked: true }], values: { amount: "4200", o: "1" }, draft: null }
  assert.equal(screen(record, null), "read")
  assert.equal(screen({ ...record, draft: { amount: "5" } }, null), "review")
  assert.equal(screen(record, { rev: 3, step: "edit" }), "edit")
  assert.equal(screen({ ...record, rev: 4, state: "stale" }, { rev: 3, step: "edit" }), "stale")
  assert.equal(screen({ ...record, state: "asking" }, { rev: 3, step: "edit" }), "asking")
  assert.deepEqual(changed(record, { amount: "5", o: "2" }), [field])
  assert.deepEqual(starting(record, { amount: "9" }), { amount: "9", o: "1" })
  assert.equal(shown(field, "4500.5"), (4500.5).toLocaleString("fr-FR"))
  assert.equal(shown(field, ""), "vide")
  assert.equal(shown({ type: "date" }, "2027-01-15"), "15/01/2027")
  assert.match(message("kbw_1"), /kbw_1$/)
})

test("the route: guarded, bounded, and it answers without a stack", async () => {
  const { open, records } = setup()
  const { handle } = await open()
  const gate = { refusal: null }
  const server = createServer(recordHandler({ records, guard: () => gate.refusal }))
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  const base = `http://127.0.0.1:${server.address().port}${ROUTE}`
  const post = async (body, headers = { "content-type": "application/json" }) => { const r = await fetch(base, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }); return [r.status, await r.json()] }
  try {
    const got = await (await fetch(`${base}?id=${handle}`)).json()
    assert.equal(got.record.title, "Atelier Nacre · refonte du site")
    assert.equal((await fetch(`${base}?id=kbr_nope`)).status, 404)
    assert.equal((await post({ id: handle, op: "prepare", rev: 0, values: { amount: "x" } }))[1].error, "bad_number")
    const [status, out] = await post({ id: handle, op: "prepare", rev: 0, values: { amount: "5" } })
    assert.equal(status, 200)
    assert.match(out.ticket, /^kbw_/)
    assert.equal(out.record.state, "prepared")
    assert.equal((await post({ id: handle, op: "read" }))[1].record.state, "read")
    assert.equal((await post({ id: handle, op: "write" }))[0], 400)
    assert.equal((await post("{"))[0], 400)
    assert.equal((await post({ id: handle }, { "content-type": "text/plain" }))[0], 400)
    assert.equal((await post({ id: handle, x: "y".repeat(9000) }))[0], 413)
    assert.equal((await fetch(base, { method: "DELETE" })).status, 405)
    gate.refusal = { status: 401, error: "sign-in required" }
    assert.equal((await fetch(`${base}?id=${handle}`)).status, 401)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test("mounting registers the route and both tools, and the module without services stays up", async () => {
  const tools = [], routes = []
  const services = { webServer: { register: (r) => { routes.push(r.path); return () => {} } }, tools: { register: (t) => { tools.push(t); return () => {} } } }
  mountRecords({ get: (n) => services[n], inject() {}, effect: (f) => f() }, { defineTool: null })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(routes, [ROUTE])
  assert.deepEqual(tools.map((t) => t.name), ["hubspot_record", "hubspot_apply"])
  assert.deepEqual(tools[0].parameters.required, ["object"])
  const waited = []
  mountRecords({ get: () => undefined, inject: (n) => waited.push(...n), effect: (f) => f() }, { defineTool: null })
  assert.deepEqual(waited, ["webServer", "tools"])
})
