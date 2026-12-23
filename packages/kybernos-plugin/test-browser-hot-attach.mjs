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
const off2 = mount()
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
off2()
let attempts = 0
const off3 = mount(undefined, async ({ agent }) => {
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

// A command claimed while the Playwright driver is still loading must not be lost
// when the driver registers before the pre-step runs (the Tools hot-reload window).
off3()
const d = open('late-command')
turn++
claim(d, 'Active Browser Use', 'user')
const off4 = mount()
await step(d)
assert.deepEqual(attached, ['first', 'first', 'late-command'])
assert.ok(d.tools.some(t => t.name === 'mcp__playwright-mcp__browser_click'))
off4()

// Registration may also happen after the command's entire model step. The
// first subsequent snapshot should then work without another human command.
const waiting = open('waiting'), cancelled = open('cancelled'), stale = open('stale')
const aborted = open('aborted'), other = open('other')
browser.providerName = undefined
await send(waiting)
await send(cancelled, 'Enable Browser Use')
await send(cancelled, 'Disable Browser Use')
await send(stale)
open(stale.id) // same durable session, different activation
const controller = new AbortController()
turn++
claim(aborted, 'Active Browser Use', 'user')
await step(aborted, controller.signal)
controller.abort()
await send(other, 'Active Browser Use', 'runtime-context')
await send(other, 'Explain Active Browser Use')
mount('unrelated')
assert.equal(attached.length, 3)
browser.providerName = 'playwright-mcp'
const off5 = mount()
await new Promise(resolve => setImmediate(resolve))
assert.deepEqual(attached.slice(3), ['waiting'])
assert.equal(waiting.tools.length, 1)
await send(waiting, 'ordinary message')
await send(waiting)
assert.equal(attached.length, 4)
off5()
browser.providerName = undefined
await send(other)
browser.providerName = 'playwright-mcp'
const unloadNow = mount()
unloadNow() // Unload before the queued callback, then replace the driver.
const off6 = mount()
await new Promise(resolve => setImmediate(resolve))
assert.equal(attached.length, 4)
off6()

// Non-human inbox notices may precede the command in the same claimed batch.
browser.providerName = undefined
turn++
claim(other, 'notice', 'runtime-context')
claim(other, 'Active Browser Use', 'user')
await step(other)
browser.providerName = 'playwright-mcp'
let finish
let starts = 0
const off7 = mount(undefined, async ({ agent }) => {
  starts++
  await new Promise(resolve => { finish = resolve })
  agent.tools.push({ name: 'mcp__playwright-mcp__browser_click' })
})
await new Promise(resolve => setImmediate(resolve))
assert.equal(starts, 1)
let continued = false
const nextStep = send(other, 'ordinary message').then(() => { continued = true })
await new Promise(resolve => setImmediate(resolve))
assert.equal(continued, false, 'a step racing the initial connection waits for it')
finish()
await nextStep
assert.equal(starts, 1)
assert.equal(other.tools.length, 1)
off7()

browser.providerName = undefined
turn++
claim(cancelled, 'Active Browser Use', 'user')
claim(cancelled, 'Désactive Browser Use', 'user')
await step(cancelled)
browser.providerName = 'playwright-mcp'
mount()
await new Promise(resolve => setImmediate(resolve))
assert.equal(cancelled.tools.length, 0)
console.log('Playwright late mount: explicit, isolated, once per driver lifetime, disposal-safe')
