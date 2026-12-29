#!/usr/bin/env node
/**
 * The fixed default prompts ride every chat's system prompt: `kybernos:orchestration` (order 141) and `kybernos:ui-delivery-check`
 * (order 142), `interpolate: false`, each with the agreed text word for word. They are constants, never preferences: the texts read
 * no profile, setting or onboarding state.
 *
 * The engine pass is optional, like `test-prompt-contributions.mjs`: pass the engine's own renderer to prove the blocks render into
 * a chat's context snapshot.
 *
 *   node packages/kybernos-plugin/test-default-prompts.mjs [--engine <…/dsh-system-prompt/lib/index.js>]
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import { ORCHESTRATION_PROMPT, UI_DELIVERY_PROMPT } from './default-prompts.mjs'

const here = dirname(fileURLToPath(import.meta.url))
let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }

// The contract, copied here on purpose: a change of the protocol has to be a visible change of this test.
const EXPECTED_ORCHESTRATION = 'Working with the person: one subject per short message. The person answers each subject separately by replying to one message. Answer in short numbered blocks, one per subject. You are the orchestrator: for each request, work through a dedicated thread — a subagent, an Agent Team, a workflow — or continue the thread that already covers that subject; do not do everything in the main thread yourself. When a worker or a team needs information from the person, relay its question in that subject\'s block, wait for the answer, then send it to the thread with the context it needs. Each thread reports its result in its own block; never mix subjects.'
  + '\n\nFor a task with several steps (a simple question needs none of this): first state a measurable goal and a time box, and record the plan in the Timeline, when its tools are available, before you delegate. Use the installed Agent Team whose mission matches, with its declared workflow stages and their limits; otherwise a few focused subagents. Run independent stages in parallel and dependent ones in order. Check each stage against the goal. Stop when it is met, when the time box ends or after two failures of the same check; then take a simpler path, or say what is done and what is left. Choose only models that are available and authorized, the lightest that fits the stage. On a capacity or rate limit, continue with another authorized model or fewer workers. Never replay an action whose outcome is uncertain (a message, a payment, a write): check its state first. Decide small reversible steps yourself and group the questions that remain; never skip or work around an approval. Use only the tools this chat offers, and load a skill or more tools only when a step needs them. When the person works from Excel or HubSpot, offer once a guided migration of that data into Kybernos; load the app-import skill, when it is available, only after they say yes, and carry on without it if they decline.'
const EXPECTED_UI = 'Before delivering a UI surface (a page, a panel, a widget, a mockup), open the real render and look at it with vision, not only run the tests. Check legibility (nothing cut off or wrapped for lack of room), alignment, spacing and hierarchy, then the narrow widths (sidebar, mobile) and the dark theme. Fix what you see before delivering, and say what you looked at.'
assert.equal(ORCHESTRATION_PROMPT, EXPECTED_ORCHESTRATION)
assert.equal(UI_DELIVERY_PROMPT, EXPECTED_UI)
ok('both texts are the agreed ones, word for word')

// A constant: no argument changes it, so no chat, user or onboarding answer can.
for (const text of [ORCHESTRATION_PROMPT, UI_DELIVERY_PROMPT]) {
  assert.equal(typeof text, 'string')
  assert.ok(text.length > 100)
}
ok('the texts are plain, non-empty strings (no preference lookup)')

// The registration itself: the exact object, so a silent change of name, order or interpolation is caught.
const index = readFileSync(join(here, 'index.js'), 'utf8')
assert.match(index, /import \{ ORCHESTRATION_PROMPT, UI_DELIVERY_PROMPT \} from '\.\/default-prompts\.mjs'/)
const registration = index.split('\n').find(line => line.includes("scope.systemPrompt.context({ name: 'kybernos:orchestration'"))
const rule = runInNewContext(registration, {
  scope: { systemPrompt: { context: value => value } },
  kbIsChildSession: agent => agent?.child === true, ORCHESTRATION_PROMPT,
})
assert.equal(rule.order, 141)
assert.equal(rule.interpolate, false)
assert.equal(rule.text({ agent: {} }), ORCHESTRATION_PROMPT)
assert.equal(rule.text({ agent: { child: true } }), '', 'workers are not instructed to delegate again')
// What a lead chat really receives from the registered block, whatever its saved preferences: the order of the steps matters.
const applied = rule.text({ agent: { preferences: { orchestration: false } } })
assert.equal(applied, rule.text({}), 'existing and new chats get the same defaults')
assert.ok(applied.indexOf('record the plan in the Timeline') < applied.indexOf('before you delegate'), 'Timeline before delegation')
for (const rule of [/measurable goal and a time box/, /Agent Team whose mission matches/, /independent stages in parallel/, /after two failures of the same check/, /available and authorized/, /Never replay an action whose outcome is uncertain/, /never skip or work around an approval/, /Use only the tools this chat offers/, /app-import skill, when it is available, only after they say yes/]) assert.match(applied, rule)
ok('a lead chat receives the structured-task defaults, a worker does not')
assert.match(index, /scope\.systemPrompt\.context\(\{ name: 'kybernos:ui-delivery-check', order: 142, interpolate: false, text: \(\) => UI_DELIVERY_PROMPT \}\)/)
ok('index.js registers both blocks (orders 141 and 142, interpolate false, with their texts)')

// The block sits in its own guarded `ctx.inject(['systemPrompt'])` (a bundle never stops DSH from starting), after the field
// guidance (order 140) and before the next route.
const at = index.indexOf("name: 'kybernos:orchestration'")
assert.ok(at > 0)
const before = index.slice(0, at)
assert.ok(before.lastIndexOf("name: 'kybernos:field-guidance'") > 0, 'the orchestration block follows the field guidance block')
assert.match(index.slice(at - 900, at), /ctx\.inject\(\['systemPrompt'\]/)
assert.match(index.slice(at, at + 400), /catch \(e\) \{ console\.warn\('\[kybernos\] orchestration prompt not injected/)
const uiAt = index.indexOf("name: 'kybernos:ui-delivery-check'")
assert.ok(uiAt > at, 'the UI delivery check follows the orchestration block')
assert.match(index.slice(uiAt - 900, uiAt), /ctx\.inject\(\['systemPrompt'\]/)
assert.match(index.slice(uiAt, uiAt + 400), /catch \(e\) \{ console\.warn\('\[kybernos\] UI delivery check not injected/)
ok('each block has its own guarded systemPrompt injection')

// ═══ the engine's own renderer (optional) ═══
const i = process.argv.indexOf('--engine')
const engine = i >= 0 ? process.argv[i + 1] : process.env.KYBERNOS_SYSTEM_PROMPT_INDEX
if (engine === undefined || !existsSync(engine)) {
  console.log('  · engine pass not played — pass --engine <…/dsh-system-prompt/lib/index.js> (or KYBERNOS_SYSTEM_PROMPT_INDEX)')
} else {
  const { renderContextSections } = await import(pathToFileURL(engine).href)
  const entries = [
    { name: 'kybernos:orchestration', order: 141, interpolate: false, text: () => ORCHESTRATION_PROMPT },
    { name: 'kybernos:ui-delivery-check', order: 142, interpolate: false, text: () => UI_DELIVERY_PROMPT },
  ]
  const resolved = entries.map((entry) => ({ name: entry.name, interpolate: entry.interpolate, text: entry.text({}) }))
  const out = renderContextSections({ contexts: resolved, variables: {} })
  assert.equal(out.length, 2, 'neither block is dropped from the context snapshot')
  assert.equal(out[0].name, 'kybernos:orchestration')
  assert.equal(out[0].text, EXPECTED_ORCHESTRATION, 'the snapshot carries the protocol word for word')
  assert.equal(out[1].name, 'kybernos:ui-delivery-check')
  assert.equal(out[1].text, EXPECTED_UI, 'the snapshot carries the UI delivery check word for word')
  ok('engine: both blocks render into a chat context snapshot, word for word')
}

console.log(pass + ' passed')
