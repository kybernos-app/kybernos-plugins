import assert from 'node:assert/strict'
import { mountToolProfiles } from './tool-profiles.mjs'

const listeners = new Map()
const agents = new Map()
const browser = { providerName: 'playwright-mcp' }
const ctx = {
  on: (event, fn) => listeners.set(event, fn),
  get: name => ({ browserUse: browser, agents: { list: () => [...agents.values()], get: id => agents.get(id) } })[name],
}
mountToolProfiles(ctx, { env: { KYBERNOS_TOOL_PROFILES: 'code' } })
const open = id => {
  const agent = { id, tools: [], ctx: { get: () => ({ getAll: () => agent.tools }) } }
  agents.set(id, agent)
  listeners.get('agent/created')({ agent, source: 'resume' })
  return agent
}
const attached = []
const mount = (name = 'experimental-browser-use-playwright-mcp', init = async ({ agent }) => {
  attached.push(agent.id)
  agent.tools.push({ name: 'mcp__playwright-mcp__browser_click' })
}) => {
  let unload
  const driver = { fiber: { runtime: { name } }, effect: fn => { unload = fn() } }
  assert.equal(listeners.get('internal/listener').call(driver, 'agent/created', init), undefined)
  return unload
}
let turn = 0
const claim = (agent, text, kind) => listeners.get('agent/inbox/claimed')({
  agent, turn, message: { content: [{ type: 'text', text }], source: { kind } },
})
const step = async (agent, signal = new AbortController().signal) => {
  let calls = 0
  await listeners.get('agent/pre-step')({ agent, signal, turn }, () => { calls++ })
  assert.equal(calls, 1)
}
const send = async (agent, text = 'Active Browser Use', kind = 'user') => {
  turn++
  claim(agent, text, kind)
  await step(agent)
}
const a = open('first'), b = open('second')
await send(a)
mount('unrelated')
await send(a)
const off = mount()
const late = open('already handled by the driver')
await send(late)
await send(a, 'Active Browser Use', 'runtime-context')
await send(a, 'Explain Active Browser Use')
await send(a, 'Active Computer Use')
assert.deepEqual(attached, [])
await send(a)
await send(a)
assert.deepEqual(attached, ['first'])
turn++
claim(b, 'Enable Browser Use', 'user')
off()
a.tools.length = 0
await step(b)
await send(b)
assert.deepEqual(attached, ['first'])
mount()
b.tools.push({ name: 'mcp__playwright-mcp__browser_click' })
await send(b)
b.tools.length = 0
browser.providerName = 'another-driver'
await send(b)
browser.providerName = 'playwright-mcp'
agents.delete(b.id)
await send(b)
assert.deepEqual(attached, ['first'])
await send(a, 'Enable Browser Use')
assert.deepEqual(attached, ['first', 'first'])
const c = open('retry')
let attempts = 0
mount(undefined, async ({ agent }) => {
  attempts++
  if (attempts === 1) throw Error('temporary failure')
  if (attempts === 3) agent.tools.push({ name: 'mcp__playwright-mcp__browser_click' })
})
await send(c)
await send(c, 'ordinary message')
assert.equal(attempts, 1)
await send(c)
await send(c, 'Enable Browser Use')
await send(c)
assert.equal(attempts, 3)
assert.equal(c.tools.length, 1)
console.log('Playwright late mount: explicit, isolated, once per driver lifetime, disposal-safe')
