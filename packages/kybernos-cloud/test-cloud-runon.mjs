// Focused client test for the V3 RunOn selector (local / hybrid / cloud + independent Autopilot).
// It loads the real RunOn component source from client.js with a tiny hooks runtime, a fake fetch and a fake window, then drives the real handlers:
// per-chat payloads, paid/state guards, Autopilot independent from the cloud and from the target, visible errors, and stale reads never reverting a saved write.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const clientSource = readFileSync(join(here, 'client.js'), 'utf8')
const start = clientSource.indexOf('        const RUNON_SUB = ')
const end = clientSource.indexOf("        try {\n          ctx.effect(() => slots.inject('conversation.input.left'", start)
assert.ok(start > 0 && end > start, 'the RunOn block is present in client.js')
const block = clientSource.slice(start, end)

const tick = () => new Promise((r) => setTimeout(r, 0))

/** A minimal React: useState/useRef/useEffect with stable hook order, enough to run the real component without React installed. */
const makeReact = () => {
  const hooks = []
  let cursor = 0
  let dirty = false
  let pending = []
  return {
    React: {
      useState(init) {
        const i = cursor++
        if (!(i in hooks)) hooks[i] = { value: typeof init === 'function' ? init() : init }
        const slot = hooks[i]
        const set = (v) => { const next = typeof v === 'function' ? v(slot.value) : v; if (!Object.is(next, slot.value)) { slot.value = next; dirty = true } }
        return [slot.value, set]
      },
      useRef(init) {
        const i = cursor++
        if (!(i in hooks)) hooks[i] = { current: init }
        return hooks[i]
      },
      useEffect(fn, deps) {
        const i = cursor++
        const prev = hooks[i]
        const changed = prev === undefined || deps === undefined || deps.some((d, j) => !Object.is(d, prev.deps[j]))
        if (changed) {
          if (prev !== undefined && typeof prev.cleanup === 'function') prev.cleanup()
          const entry = { deps, cleanup: undefined }
          hooks[i] = entry
          pending.push({ entry, fn })
        }
      },
    },
    begin() { cursor = 0; dirty = false; pending = [] },
    effects() { const run = pending; pending = []; for (const { entry, fn } of run) { const c = fn(); if (typeof c === 'function') entry.cleanup = c } },
    dirty: () => dirty,
    cleanups() { for (const h of hooks) if (h !== undefined && typeof h.cleanup === 'function') h.cleanup() },
  }
}

const fakeWindow = () => {
  const listeners = new Map()
  return {
    addEventListener(type, fn) { const a = listeners.get(type) || []; a.push(fn); listeners.set(type, a) },
    removeEventListener(type, fn) { const a = listeners.get(type) || []; listeners.set(type, a.filter((f) => f !== fn)) },
    dispatchEvent(ev) { for (const fn of listeners.get(ev.type) || []) fn(ev) },
  }
}
const fakeDocument = { hidden: false, addEventListener() {}, removeEventListener() {} }

const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) })
const find = (node, pred) => {
  if (node === null || typeof node !== 'object') return null
  if (pred(node) === true) return node
  for (const c of node.children || []) { const r = find(c, pred); if (r !== null) return r }
  return null
}
const all = (node, pred, out = []) => {
  if (node === null || typeof node !== 'object') return out
  if (pred(node) === true) out.push(node)
  for (const c of node.children || []) all(c, pred, out)
  return out
}
const byKb = (node, kb) => find(node, (n) => n.props['data-kb'] === kb)
const text = (node) => node === null || node === undefined ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : (node.children || []).map(text).join('')

/** Fake host: computers list + per-chat target state; records every call; lets a test intercept or fail a route. */
const makeWorld = ({ computers = [], connected = true, target = null, paid = true, mode = 'local', autopilot = false } = {}) => {
  const world = {
    computers,
    connected,
    state: { ok: true, target, paid, mode, autopilot },
    calls: [],
    failSet: null,
    intercept: null,
  }
  world.fetch = async (path, opts) => {
    const method = opts !== undefined && opts !== null && opts.method !== undefined ? opts.method : 'GET'
    const body = opts !== undefined && opts !== null && typeof opts.body === 'string' ? JSON.parse(opts.body) : null
    world.calls.push({ method, path, body })
    if (world.intercept !== null) { const r = await world.intercept(method, path, body); if (r !== undefined) return r }
    if (path === '/kybernos-cloud/computer/target/set') {
      if (world.failSet !== null) return { json: async () => ({ ok: false, error: world.failSet }) }
      world.state = {
        ok: true,
        paid: world.state.paid,
        target: body.computer_id === null ? null : { computer_id: body.computer_id, name: body.name },
        mode: body.mode,
        autopilot: body.autopilot,
      }
      return { json: async () => ({ ...world.state }) }
    }
    if (path.startsWith('/kybernos-cloud/computer/target?')) return { json: async () => ({ ...world.state }) }
    if (path === '/kybernos-cloud/computers') return { json: async () => ({ ok: true, connected: world.connected, computers: world.computers }) }
    return { json: async () => ({ ok: false }) }
  }
  return world
}

const mount = async (world, { sessionId = 's1', boot = true } = {}) => {
  const rt = makeReact()
  const win = fakeWindow()
  const make = new Function('React', 'h', 't', 'window', 'document', 'fetch', 'setInterval', 'clearInterval', block + '\nreturn { RunOn, runOnStateOf }')
  const code = make(rt.React, h, (k) => k, win, fakeDocument, world.fetch, setInterval, clearInterval)
  const props = { sessionId }
  let tree = null
  const flush = async () => {
    for (let n = 0; n < 40; n++) {
      rt.begin()
      tree = code.RunOn(props)
      rt.effects()
      await tick()
      if (rt.dirty() !== true) break
    }
    return tree
  }
  const act = async (fn) => { fn(); await tick(); return flush() }
  const unmount = () => rt.cleanups()
  if (boot === true) await flush()
  return { tree: () => tree, flush, act, unmount, code, win }
}

// 1. Fail closed without a chat id: nothing drawn, nothing fetched.
{
  const world = makeWorld()
  const m = await mount(world, { sessionId: '' })
  assert.equal(m.tree(), null, 'no sessionId -> no selector')
  await tick()
  assert.equal(world.calls.length, 0, 'no sessionId -> no host call')
  m.unmount()
}

// 1b. Disconnected sandbox (computers read connected:false -> list stays null): Local + Autopilot still render and work, the cloud modes stay closed and no target is cleared.
{
  const world = makeWorld({ connected: false, paid: false })
  const m = await mount(world)
  assert.ok(byKb(m.tree(), 'run-on-button') !== null, 'loaded target read + unknown computers list still draws Local + Autopilot')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const menu = byKb(m.tree(), 'run-on-menu')
  assert.ok(byKb(menu, 'run-on-no-machine') !== null, 'an unknown computers list shows no machine')
  const cloudRadio = find(byKb(menu, 'run-on-mode-cloud'), (n) => n.type === 'input' && n.props.value === 'cloud')
  assert.equal(cloudRadio.props.disabled, true, 'Cloud is closed with no known machine')
  await m.act(() => { byKb(m.tree(), 'run-on-autopilot').props.onChange({ target: { checked: true } }) })
  const post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: null, name: '', sessionId: 's1', mode: 'local', autopilot: true }, 'Autopilot works on Local with connected:false')
  assert.equal(world.calls.filter((c) => c.method === 'POST' && c.body.computer_id !== null).length, 0, 'no computer is ever set while the list is unknown')
  m.unmount()
}

// 2. No cloud computer: Local stays offered, Autopilot works on Local, the menu opens with simple help, dev details and the Autopilot section.
{
  const world = makeWorld({ computers: [], paid: false })
  const m = await mount(world)
  assert.ok(byKb(m.tree(), 'run-on-button') !== null, 'with zero cloud computers the selector still renders for Local + Autopilot')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const menu = byKb(m.tree(), 'run-on-menu')
  assert.ok(menu !== null, 'the same RunOn menu opens')
  assert.equal(all(menu, (n) => n.props['data-kb'] === 'run-on-mode-local' || n.props['data-kb'] === 'run-on-mode-hybrid' || n.props['data-kb'] === 'run-on-mode-cloud').length, 3, 'three explicit modes are drawn in the menu')
  const hybridLabel = byKb(menu, 'run-on-mode-hybrid')
  const hybridRadio = find(hybridLabel, (n) => n.type === 'input' && n.props.value === 'hybrid')
  assert.equal(hybridRadio.props.disabled, true, 'Hybrid is disabled while the plan is not paid')
  const explain = text(byKb(menu, 'run-on-explain'))
  assert.ok(explain.includes('runOnPlain') && explain.includes('runOnLocalPlain') && explain.includes('runOnExample') && explain.includes('runOnLocalExample'), 'plain explanation and example are shown')
  assert.ok(byKb(menu, 'run-on-autopilot-row') !== null && byKb(menu, 'run-on-autopilot-ex') !== null, 'Autopilot has its own section in the same menu')
  assert.equal(byKb(menu, 'run-on-dev'), null, 'technical details are closed by default')
  await m.act(() => { byKb(m.tree(), 'run-on-details').props.onChange({ target: { checked: true } }) })
  const dev = byKb(m.tree(), 'run-on-dev')
  assert.ok(dev !== null && text(dev).includes('orchestrator=local') && text(dev).includes('workers=local') && text(dev).includes('autopilot=off'), 'dev details expand and show the local schema')
  await m.act(() => { byKb(m.tree(), 'run-on-autopilot').props.onChange({ target: { checked: true } }) })
  const post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: null, name: '', sessionId: 's1', mode: 'local', autopilot: true }, 'Autopilot toggles on Local without any cloud computer and keeps computer_id null')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-autopilot'], 'on', 'the switch is applied from the host answer')
  assert.ok(text(byKb(m.tree(), 'run-on-dev')).includes('autopilot=on'), 'dev details reflect the Autopilot switch')
  // A refused save keeps the previous value and says so in the menu.
  world.failSet = 'ecriture_impossible'
  await m.act(() => { byKb(m.tree(), 'run-on-autopilot').props.onChange({ target: { checked: false } }) })
  const err = byKb(m.tree(), 'run-on-error')
  assert.ok(err !== null && err.props.role === 'alert' && text(err) === 'runOnErrGeneric', 'a failed save is visible (role alert)')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-autopilot'], 'on', 'a failed save leaves the previous choice in place')
  m.unmount()
}

// 3. Paid + state guards and named machine for Hybrid / Cloud; Autopilot never changes the machine.
{
  const computers = [
    { id: 'c1', name: 'Home', state: 'awake' },
    { id: 'c2', name: 'test3', state: 'asleep' },
    { id: 'c3', name: 'test4', state: 'off' },
    { id: 'c4', name: 'test5', state: 'waking' },
  ]
  const world = makeWorld({ computers, paid: true })
  const m = await mount(world)
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const menu = byKb(m.tree(), 'run-on-menu')
  assert.equal(byKb(menu, 'run-on-machine-row').props.hidden, true, 'the machine row is hidden on Local')
  const hybridRadio = find(byKb(menu, 'run-on-mode-hybrid'), (n) => n.type === 'input' && n.props.value === 'hybrid')
  assert.equal(hybridRadio.props.disabled, false, 'Hybrid is open with a paid plan and a usable machine')
  await m.act(() => { hybridRadio.props.onChange() })
  let post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c1', name: 'Home', sessionId: 's1', mode: 'hybrid', autopilot: false }, 'Hybrid names the selected machine in the payload')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'the button shows Hybrid')
  assert.equal(byKb(m.tree(), 'run-on-machine-row').props.hidden, false, 'the named machine select is shown for Hybrid')
  // Off and waking machines cannot be picked; asleep is fine.
  const select = byKb(m.tree(), 'run-on-machine')
  const options = all(select, (n) => n.type === 'option')
  assert.deepEqual(options.map((o) => [o.props.value, o.props.disabled]), [['c1', false], ['c2', false], ['c3', true], ['c4', true]], 'off and waking computers stay disabled, awake and asleep are selectable')
  await m.act(() => { byKb(m.tree(), 'run-on-machine').props.onChange({ target: { value: 'c2' } }) })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c2', name: 'test3', sessionId: 's1', mode: 'hybrid', autopilot: false }, 'changing the machine stores the named machine for this chat')
  // Autopilot only changes the switch: same machine, same mode.
  await m.act(() => { byKb(m.tree(), 'run-on-autopilot').props.onChange({ target: { checked: true } }) })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c2', name: 'test3', sessionId: 's1', mode: 'hybrid', autopilot: true }, 'Autopilot preserves the target and mode')
  // Switch to Cloud keeps the named machine.
  const cloudRadio = find(byKb(m.tree(), 'run-on-mode-cloud'), (n) => n.type === 'input' && n.props.value === 'cloud')
  await m.act(() => { cloudRadio.props.onChange() })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c2', name: 'test3', sessionId: 's1', mode: 'cloud', autopilot: true }, 'Cloud keeps the named machine and the Autopilot switch')
  await m.act(() => { byKb(m.tree(), 'run-on-details').props.onChange({ target: { checked: true } }) })
  const devCloud = text(byKb(m.tree(), 'run-on-dev'))
  assert.ok(devCloud.includes('orchestrator=cloud:test3') && devCloud.includes('workers=cloud:test3') && devCloud.includes('runOnMacNo') && devCloud.includes('autopilot=on'), 'dev details show the cloud schema with the named machine')
  // Back to Local forgets the machine.
  const localRadio = find(byKb(m.tree(), 'run-on-mode-local'), (n) => n.type === 'input' && n.props.value === 'local')
  await m.act(() => { localRadio.props.onChange() })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: null, name: '', sessionId: 's1', mode: 'local', autopilot: true }, 'Local forgets the machine and keeps Autopilot')
  // Per-chat: a second chat has its own key/state and does not inherit the first one.
  const world2 = makeWorld({ computers, paid: true, target: { computer_id: 'c2', name: 'test3' }, mode: 'cloud', autopilot: true })
  const m2 = await mount(world2, { sessionId: 's-other' })
  assert.equal(byKb(m2.tree(), 'run-on-button').props['data-mode'], 'cloud', 'another chat reads its own stored mode')
  assert.ok(world2.calls.every((c) => c.path.includes('s-other') || c.method === 'GET') && world2.calls.filter((c) => c.path.includes('target?')).every((c) => c.path.endsWith('session=s-other')), 'every read names the chat id')
  m.unmount()
  m2.unmount()
}

// 4. A plan that no longer opens the beta keeps Hybrid dense: no POST, no silent choice.
{
  const computers = [{ id: 'c1', name: 'Home', state: 'awake' }]
  const world = makeWorld({ computers, paid: false })
  const m = await mount(world)
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const cloudRadio = find(byKb(m.tree(), 'run-on-mode-cloud'), (n) => n.type === 'input' && n.props.value === 'cloud')
  assert.equal(cloudRadio.props.disabled, true, 'Cloud is disabled on an unpaid plan')
  world.calls.length = 0
  await m.act(() => { cloudRadio.props.onChange() })
  assert.equal(world.calls.filter((c) => c.method === 'POST').length, 0, 'a disabled mode never posts')
  m.unmount()
}

// 5. A read that started before a write and resolves after it never reverts the saved choice.
{
  const computers = [{ id: 'c1', name: 'Home', state: 'awake' }]
  const world = makeWorld({ computers, paid: true })
  const m = await mount(world)
  let release = null
  const stale = { ...world.state }
  world.intercept = async (method, path) => {
    if (method === 'GET' && path.startsWith('/kybernos-cloud/computer/target?')) {
      return await new Promise((resolve) => { release = () => resolve({ json: async () => ({ ...stale }) }) })
    }
    return undefined
  }
  // A poll starts and hangs on the GET target.
  m.win.dispatchEvent({ type: 'kybernos-env-selector' })
  await tick(); await tick()
  assert.equal(typeof release, 'function', 'the stale read is in flight')
  // The person saves Hybrid while the read is pending.
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const hybridRadio = find(byKb(m.tree(), 'run-on-mode-hybrid'), (n) => n.type === 'input' && n.props.value === 'hybrid')
  await m.act(() => { hybridRadio.props.onChange() })
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'the write is applied')
  // Now the old read resolves with Local: it must be ignored.
  release()
  await m.flush()
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'a stale read never reverts the write')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-autopilot'], 'off', 'and keeps the other written values')
  m.unmount()
}

// 6. The host parser: mode/autopilot are top-level, target stays {computer_id,name}; inconsistent host answers fall back to local.
{
  const rt = makeReact()
  const world = makeWorld()
  const make = new Function('React', 'h', 't', 'window', 'document', 'fetch', 'setInterval', 'clearInterval', block + '\nreturn { RunOn, runOnStateOf }')
  const code = make(rt.React, h, (k) => k, fakeWindow(), fakeDocument, world.fetch, setInterval, clearInterval)
  assert.deepEqual(code.runOnStateOf({ ok: true, target: { computer_id: 'c1', name: 'Home' }, mode: 'hybrid', autopilot: true }), { target: { id: 'c1', name: 'Home' }, mode: 'hybrid', autopilot: true })
  assert.deepEqual(code.runOnStateOf({ ok: true, target: null, mode: 'cloud', autopilot: true }), { target: null, mode: 'local', autopilot: true }, 'cloud without a machine falls back to local')
  assert.deepEqual(code.runOnStateOf(null), { target: null, mode: 'local', autopilot: false }, 'a failed read stays local and fails closed')
}

console.log('  ✓ RunOn V3: per-chat payloads, paid/state guards, Local + independent Autopilot without cloud, named machine, visible errors, stale reads never revert writes')
