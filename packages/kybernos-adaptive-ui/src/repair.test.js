import test from "node:test"
import assert from "node:assert/strict"
import paris from "../paris.json" with { type: "json" }
import { decode, reconstruct } from "./store.js"
test("Paris screenshot survives French punctuation and chat reconstruction", () => {
  const raw = JSON.stringify(paris),
    card = decode(raw)
  assert.deepEqual(card, paris)
  const history = [
    {
      kind: "assistant",
      messageId: "a",
      blocks: [{ kind: "text", text: `Avant\n\n\`\`\`kaby-ui\n${raw}\n\`\`\`\nAprès` }],
    },
  ]
  assert.deepEqual(reconstruct(history, card).versions, [paris])
})
test("repair separators outside text, preserving quoted data", () => {
  const card = structuredClone(paris)
  card.body[0].text = 'a,] b,} "c",]'
  const input = JSON.stringify({ ...card, version: "0.9.1", revision: "0" }).slice(0, -2) + ",],}"
  assert.deepEqual(decode("\uFEFF" + input), card)
})
test("do not repair unsupported labels, revisions, incomplete lists or patches", () => {
  for (const label of ["data: sample", "https: foo", "token: foo", "test@example.org", "tel: 123"])
    assert.throws(() => decode(JSON.stringify({ ...paris, source: { kind: "tool", label } })))
  for (const raw of [
    '{"type":"KabyPatch",}',
    JSON.stringify({ ...paris, revision: "1" }),
    JSON.stringify(paris).replace('"Quartier"', ""),
    JSON.stringify(paris).slice(0, -1),
  ])
    assert.throws(() => decode(raw))
})
