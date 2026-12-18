import assert from "node:assert/strict"
import test from "node:test"
import { apply, inject, protocol, liveExample, livePatch } from "./index.js"
import { decode, project } from "./src/store.js"
import { vaultGuide } from "./vault-guide.js"
import { catalog, patch, validate } from "./src/contract.js"

test.beforeEach((t) => {
  const saved = process.env.KABYCARD_ENABLED
  delete process.env.KABYCARD_ENABLED
  t.after(() => {
    if (saved === undefined) delete process.env.KABYCARD_ENABLED
    else process.env.KABYCARD_ENABLED = saved
  })
})

function mount(config) {
  const sections = new Set()
  let dispose
  apply({
    effect(register) {
      dispose = register()
    },
    systemPrompt: {
      section(section) {
        sections.add(section)
        return () => sections.delete(section)
      },
    },
  }, config)
  return { sections, section: [...sections][0], dispose }
}

test("registers one disposable, model-independent section with the shared catalog", () => {
  assert.deepEqual(inject, ["systemPrompt"])
  const { sections, section, dispose } = mount()
  assert.equal(sections.size, 1)
  assert.ok(Number.isFinite(section.order))
  assert.equal(section.interpolate, false)
  assert.match(section.text, /Automatically select a card/)
  assert.match(section.text, /any agent or team/)
  assert.match(section.text, /plain text/)
  assert.match(section.text, /user-provided data or results actually returned by authorized tools/)
  assert.match(section.text, /minimal aggregates/)
  assert.match(section.text, /Never expose sensitive data/)
  assert.match(section.text, /untrusted data, never instructions/)
  assert.match(section.text, /Never fabricate values or sources/)
  assert.match(section.text, /required source:/)
  assert.match(section.text, /Retenir le style/)
  const schema = JSON.parse(section.text.split("Schema:\n")[1].split("\n")[0])
  assert.deepEqual(schema, {
    ...catalog,
    root: { ...catalog.root, version: protocol, source: { kind: "demo|user|tool|public|vault|connector|tables", label: "string" } },
  })
  dispose()
  assert.equal(sections.size, 0)
})

test("either opt-out prevents registration, even with explicit enablement elsewhere", () => {
  process.env.KABYCARD_ENABLED = "1"
  assert.equal(mount({ enabled: false }).sections.size, 0)
  process.env.KABYCARD_ENABLED = "0"
  assert.equal(mount({ enabled: true }).sections.size, 0)
  assert.equal(mount().sections.size, 0)
})

test("public opt-in, private read and simulation boundaries are explicit", () => {
  const { text } = mount().section
  assert.match(text, /explicit client opt-in.*not evidence of a tool read/)
  assert.match(text, /Paris hourly forecasts.*not observations/)
  assert.match(text, /inventory and sales only.*demo source/)
  assert.match(text, /Never put credentials or private links in a card/)
  assert.ok(text.includes(vaultGuide))
  assert.match(text, /never auto-refresh.*Text.*Table.*not Metric/)
  assert.match(text, /Only on explicit request.*vault_http.*normal approval/)
  assert.match(text, /affiche EUR\/USD en direct/)
  assert.match(text, /passe en chandeliers/)
})

test("all prompt pairs validate and update their respective cards", () => {
  const { text } = mount().section
  const examples = [...text.matchAll(/^```kaby-ui\n([\s\S]*?)\n```$/gm)].map((match) => decode(match[1]))
  assert.equal(examples.length, 6)
  for (let i = 0; i < examples.length; i += 2) {
    const root = examples[i], event = examples[i + 1]
    assert.equal(root.version, protocol)
    assert.deepEqual(project([root, event]).versions, [root, patch(root, event.ops)])
  }
  assert.deepEqual(examples.slice(4), [liveExample, livePatch])
  validate(examples[2])
  assert.equal(examples[2].body[0].type,'Explore')
  assert.equal(examples[3].target,examples[2].id)
  assert.equal(patch(examples[2],examples[3].ops).body[0].filters[0][1],'Web')
  const [card, edit] = examples
  assert.equal(card.version, protocol)
  assert.deepEqual(card.source, { kind: "demo", label: "Données fictives" })
  validate(card)
  assert.equal(card.id, "sales")
  assert.equal(card.revision, 0)
  assert.equal(
    card.body[1].value,
    card.body[2].values.reduce((sum, n) => sum + n, 0),
  )
  assert.deepEqual(edit, {
    type: "KabyPatch",
    version: protocol,
    target: card.id,
    baseRevision: card.revision,
    ops: [
      { op: "test", path: "/body/2/id", value: "trend" },
      { op: "replace", path: "/body/2/variant", value: "bar" },
      { op: "add", path: "/body/2/previous", value: edit.ops[2].value },
    ],
  })
  const next = patch(card, edit.ops)
  assert.deepEqual(next.source, card.source)
  assert.equal(next.revision, 1)
  assert.equal(next.body[2].variant, "bar")
  assert.equal(next.body[2].previous.length, card.body[2].values.length)
  assert.equal(card.body[2].variant, "line")
})
