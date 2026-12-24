// A glob that overflows the DSH output cap keeps the tools for a narrower
// search; every other error or refusal still ends tool use for the turn.
import assert from 'node:assert/strict'
import { claudeTurn } from './claude-tools.mjs'

const overflow = 'glob produced more raw output than the subprocess seam retained within the 20000000-byte cap; narrow pattern, path, or include and retry'
const options = () => ({
  provider: 'claude-local', sessionId: 'fixture',
  tools: ['read', 'glob', 'grep'].map(name => ({ name })),
  messages: [{ role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: 'Explore AI Routing' }] }]
})
const ask = (turn, tool, args) => turn.parse(JSON.stringify({ token: turn.token, tool, args }))
const add = (o, call, text, isError = true) => o.messages.push(
  { role: 'assistant', source: { kind: 'model' }, content: [call] },
  { role: 'tool', source: { kind: 'tool' }, toolCallId: call.id, isError, content: [{ type: 'text', text }] })
const after = async (tool, args, text) => {
  const o = options()
  add(o, ask(await claudeTurn(o), tool, args), text)
  return { o, turn: await claudeTurn(o) }
}
const blocked = (turn, label) => {
  assert.equal(turn.parse, undefined, label)
  assert.equal(turn.toolProtocol, undefined, label)
  assert.match(turn.prompt.at(-1).text, /Failed or denied\. Do not retry\./, label)
}

// The exact overflow, bare or with the DSH "Error: " prefix, keeps every tool.
for (const text of [overflow, 'Error: ' + overflow]) {
  const { o, turn } = await after('glob', { pattern: '**/*' }, text)
  const shown = turn.prompt.at(-1).text
  assert.match(shown, /Do not repeat the same call: use a narrower pattern or path/)
  assert.doesNotMatch(shown, /Failed or denied/)
  for (const name of ['read', 'glob', 'grep']) assert.ok(turn.toolProtocol.includes(name + '('), name)
  assert.match(turn.toolProtocol, /Remaining tool calls: 11\./)

  // A narrower search then works as usual.
  add(o, ask(turn, 'glob', { pattern: '*.mjs', path: 'packages/kybernos-models' }), 'claude-tools.mjs', false)
  const found = await claudeTurn(o)
  assert.match(found.prompt.at(-1).text, /claude-tools\.mjs/)

  // A later refusal still blocks, even after a recovered overflow.
  add(o, ask(found, 'read', { file_path: 'README.md' }), 'Denied')
  blocked(await claudeTurn(o), 'refusal after overflow')
}

// Anything but the exact text stays blocking.
for (const text of [
  '', 'Denied', 'Error: Denied', overflow + '.', overflow + '\nDenied', 'Denied: ' + overflow, 'Error: Error: ' + overflow,
  overflow.replace('20000000', '10000000'), overflow.replace('glob', 'grep'), overflow.toUpperCase()
]) blocked((await after('glob', { pattern: '**/*' }, text)).turn, JSON.stringify(text))

// The same text returned by another tool stays blocking.
blocked((await after('grep', { pattern: 'x' }, overflow)).turn, 'grep')
blocked((await after('read', { file_path: 'README.md' }, overflow)).turn, 'read')

// Repeated overflows still stop at the per-turn step limit.
const loop = options()
let turn = await claudeTurn(loop)
for (let i = 0; i < 12; i++) {
  assert.ok(turn.parse, `step ${i}`)
  add(loop, ask(turn, 'glob', { pattern: '**/*' }), overflow)
  turn = await claudeTurn(loop)
}
assert.equal(turn.parse, undefined)

console.log('Claude glob overflow: exact error keeps tools, every other failure blocks OK')
