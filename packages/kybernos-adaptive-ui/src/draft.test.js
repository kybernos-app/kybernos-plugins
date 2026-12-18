import assert from "node:assert/strict"
import test from "node:test"
import { prepare } from "./draft.js"

function fixture() {
  const state = { binding: { sessionId: "chat" }, draft: "", attachments: [], calls: [], sends: 0 }
  const input = {
    requestDraftInitialization(binding, options) {
      state.calls.push({ binding, options })
      if (options.whenDraftExists === "keep" && (state.draft || state.attachments.length)) return "preserved"
      state.draft = options.prompt
      return "applied"
    },
    submit() { state.sends++ },
  }
  const scope = { get: (name) => name === "conversation" ? { input } : undefined }
  const sessions = {
    binding: (id) => id === "chat" ? state.binding : undefined,
    scope: (id) => id === "chat" ? scope : undefined,
  }
  return { ctx: { sessions }, state, input }
}

test("only confirmation initializes an unsent draft with the exact reviewed text", () => {
  const { ctx, state } = fixture()
  const confirm = prepare(ctx, "chat")
  assert.deepEqual(state.calls, [])
  const prompt = "  Bonjour !\n<texte>  "
  assert.equal(confirm(prompt), true)
  assert.deepEqual(state.calls, [{ binding: state.binding, options: { prompt, whenDraftExists: "keep" } }])
  assert.equal(state.draft, prompt)
  assert.equal(state.sends, 0)
})

test("text or attachments added during review keep the composer occupied", () => {
  for (const change of [{ draft: "my text" }, { draft: " " }, { attachments: ["file"] }]) {
    const { ctx, state } = fixture()
    const confirm = prepare(ctx, "chat")
    Object.assign(state, change)
    assert.equal(confirm("new"), false)
    assert.equal(state.draft, change.draft ?? "")
    assert.deepEqual(state.attachments, change.attachments ?? [])
    assert.equal(state.sends, 0)
  }
})

test("missing, foreign, released or replaced bindings never reach the composer", () => {
  const { ctx, state } = fixture()
  const confirm = prepare(ctx, "chat")
  state.binding = undefined
  const missing = prepare(ctx, "chat")
  assert.equal(confirm("text"), false)
  state.binding = { sessionId: "chat" }
  assert.equal(missing("text"), false)
  assert.equal(confirm("text"), false)
  state.binding = { sessionId: "other" }
  assert.equal(prepare(ctx, "chat")("text"), false)
  assert.deepEqual(state.calls, [])
})

test("invalid input, unavailable services, errors and non-applied results fail closed", () => {
  const { ctx, state, input } = fixture()
  const confirm = prepare(ctx, "chat")
  for (const invalid of [undefined, null, "", " \n", {}, 42]) {
    assert.equal(confirm(invalid), false)
    assert.equal(prepare(ctx, invalid)("text"), false)
  }
  assert.deepEqual(state.calls, [])
  assert.equal(prepare({}, "chat")("text"), false)
  for (const result of ["blocked", "preserved", true, undefined]) {
    input.requestDraftInitialization = () => result
    assert.equal(confirm("text"), false)
  }
  input.requestDraftInitialization = () => { throw new Error("disposed") }
  assert.equal(confirm("text"), false)
  ctx.sessions.scope = () => undefined
  assert.equal(confirm("text"), false)
  ctx.sessions.binding = () => { throw new Error("released") }
  assert.equal(confirm("text"), false)
  assert.equal(state.sends, 0)
})
