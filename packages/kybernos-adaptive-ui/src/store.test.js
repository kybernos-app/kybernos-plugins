import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"
import { comparison, sales } from "../index.js"
import { decode, project, reconstruct } from "./store.js"
const message = (obj) => ({
  kind: "assistant",
  messageId: "demo",
  blocks: [{ kind: "text", text: "```kaby-ui\n" + JSON.stringify(obj) + "\n```" }],
})
test("only settled assistant messages in this chat project edits even without a mounted patch", () => {
  const root = message(sales),
    edit = message(comparison)
  const reload = JSON.parse(JSON.stringify([root, edit]))
  assert.equal(reconstruct(reload, sales).versions.at(-1).revision, 1)
  assert.equal(reconstruct([root], sales).versions.length, 1)
  for (const foreign of [
    { ...edit, kind: "user" },
    { ...edit, interrupted: true },
    { ...edit, messageId: null },
    { ...edit, blocks: [{ kind: "text", text: edit.blocks[0].text.slice(0, -3) }] },
  ])
    assert.equal(reconstruct([root, foreign], sales).versions.length, 1)
  assert.equal(reconstruct([edit], sales), null)
})

test("out-of-order, duplicate, orphaned and conflicting messages", () => {
  const next = project([comparison, sales, comparison])
  assert.equal(next.versions.length, 2)
  assert.equal(next.versions[1].body[2].variant, "bar")
  assert.equal(project([comparison]).versions.length, 0)
  assert.equal(
    project([sales, comparison, { ...comparison, ops: comparison.ops.slice(0, 2) }]).versions.length,
    1,
  )
  assert.equal(project([sales, { ...sales, body: sales.body.slice(0, 1) }]).conflict, true)
  assert.throws(() => decode(JSON.stringify({ ...comparison, extra: 1 })))
  assert.throws(() => decode(" ".repeat(64001)))
})
test("dedicated fence hides raw JSON while streaming or invalid", async () => {
  let registered
  globalThis.document = new EventTarget()
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
    __ModuleLoader__: {
      load({ factory, id }) {
        assert.equal(id, "@local/kybernos-adaptive-ui")
        const plugin = factory(createRequire(import.meta.url))
        plugin.apply({
          effect: (cb) => cb(),
          sidebarRightTabs: {
            register: (info) => {
              assert.equal(info.kind, "kabycard")
              return () => {}
            },
          },
          slots: {
            inject: (slot, cb) => {
              assert.ok(["sidebar.right.pane.tab", "conversation.chat.markdown.fence", "settings.general.item"].includes(slot))
              cb()
            },
            register: (info, Fence) => {
              if (info.name === "sidebar.right.pane.tab") {
                assert.equal(info.key, "@local/kybernos-adaptive-ui/card")
                return () => {}
              }
              if (info.name !== "settings.general.item") registered = { info, Fence }
            },
          },
        })
      },
    },
  }
  try {
    await import("../client.js")
    assert.equal(registered.info.key, "kaby-ui")
    assert.equal(registered.info.name, "conversation.chat.markdown.fence")
    const require = createRequire(import.meta.url),
      React = require("react")
    for (const [code, streaming] of [
      ["{", false],
      [JSON.stringify(sales), true],
    ]) {
      const html = require("react-dom/server").renderToStaticMarkup(
        React.createElement(registered.Fence, { sessionId: "a", code, streaming }, "fallback"),
      )
      assert.match(html, streaming ? /Préparation de la carte/ : /Carte incomplète/)
      assert.doesNotMatch(html, /fallback|KabyCard/)
    }
  } finally {
    delete globalThis.window
    delete globalThis.document
  }
})
