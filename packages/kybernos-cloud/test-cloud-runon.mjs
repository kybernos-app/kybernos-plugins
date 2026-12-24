// Focused client test for the V3 RunOn selector (local / hybrid / cloud) and its single « Prepare a goal » action.
// It loads the real RunOn block from client.js with a tiny hooks runtime, a fake composer shell, a fake host and a fake window, then drives the real
// handlers: per-chat routing payloads (no pilot field), paid/state guards, goal prefixing through the native actions.setDraft (no submit, no overwrite),
// the shared window.__KB_PREPARE_GOAL__ registration and cleanup, visible errors, and stale reads never reverting a saved write.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const clientSource = readFileSync(join(here, 'client.js'), 'utf8')
const start = clientSource.indexOf('        const RUNON_SUB = ')
const end = clientSource.indexOf('        // The cues of a team space', start)
assert.ok(start > 0 && end > start, 'the RunOn block and its registrations are present in client.js')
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
const makeWorld = ({ computers = [], connected = true, target = null, paid = true, mode = 'local' } = {}) => {
  const world = {
    computers,
    connected,
    state: { ok: true, target, paid, mode },
    calls: [],
    failSet: null,
    intercept: null,
    drafts: new Map(),
    submits: 0,
  }
  world.draftOf = (sid) => {
    if (!world.drafts.has(sid)) world.drafts.set(sid, { draft: '', phase: 'plain', claim: null, attachmentIds: [], references: [], quotes: [], setDrafts: [] })
    return world.drafts.get(sid)
  }
  world.shell = (sid) => {
    const d = world.draftOf(sid)
    return {
      get snapshot() { return { draft: d.draft, phase: d.phase, claim: d.claim, attachmentIds: d.attachmentIds.slice(), draftRev: 1 } },
      get draftSnapshot() { return { text: d.draft, references: d.references.map((r) => Object.assign({}, r)), quotes: d.quotes.map((q) => Object.assign({}, q)) } },
      actions: {
        setDraft(value) {
          d.setDrafts.push(value)
          d.draft = typeof value === 'string' ? value : value.text
          if (value !== null && typeof value === 'object') { if (Array.isArray(value.references)) d.references = value.references.map((r) => Object.assign({}, r)); if (Array.isArray(value.quotes)) d.quotes = value.quotes.map((q) => Object.assign({}, q)) }
        },
      },
      submit() { world.submits += 1 },
    }
  }
  world.conversation = { input: { shell: (sid) => world.shell(sid) } }
  world.sessions = null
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
        ...(body.environment !== undefined ? { workspace: world.state.workspace, environments: world.state.environments, environment: body.environment } : {}),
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
  const registered = { meta: null, comp: null }
  const cleanups = []
  const slots = {
    inject(name, fn) { return fn() },
    register(meta, comp) { registered.meta = meta; registered.comp = comp; return () => {} },
  }
  const ctx = {
    effect(fn) { const c = fn(); if (typeof c === 'function') cleanups.push(c) },
    get(name) { return name === 'conversation' ? world.conversation : name === 'sessions' ? world.sessions : null },
  }
  const make = new Function('React', 'h', 't', 'window', 'document', 'fetch', 'setInterval', 'clearInterval', 'ctx', 'slots', block + '\nreturn { RunOn, runOnStateOf, prepareGoal }')
  const code = make(rt.React, h, (k) => k, win, fakeDocument, world.fetch, setInterval, clearInterval, ctx, slots)
  const props = { sessionId }
  let tree = null
  const flush = async () => {
    for (let n = 0; n < 40; n++) {
      rt.begin()
      const out = registered.comp(props)
      tree = out !== null && typeof out === 'object' && typeof out.type === 'function' ? out.type(out.props) : out
      rt.effects()
      await tick()
      if (rt.dirty() !== true) break
    }
    return tree
  }
  const act = async (fn) => { fn(); await tick(); return flush() }
  const unmount = () => { rt.cleanups(); for (const fn of cleanups) fn() }
  if (boot === true) await flush()
  return { tree: () => tree, flush, act, unmount, code, win, registered, props }
}

// 1. Fail closed without a chat id; the shared goal function is registered and cleaned up; unavailable shells answer false.
{
  const world = makeWorld()
  const m = await mount(world, { boot: false, sessionId: '' })
  assert.equal(m.registered.meta.id, 'kybernos-cloud-run-on', 'the slot registration is kept')
  assert.equal(m.registered.meta.order, 61, 'the slot registration keeps its order')
  assert.equal(typeof m.win.__KB_PREPARE_GOAL__, 'function', 'window.__KB_PREPARE_GOAL__ is registered')
  assert.equal(m.win.__KB_PREPARE_GOAL__(''), false, 'the shared goal function refuses an empty session id')
  assert.equal(m.tree(), null, 'no sessionId -> no selector')
  await m.flush()
  assert.equal(world.calls.length, 0, 'no sessionId -> no host call')
  m.unmount()
  assert.equal(m.win.__KB_PREPARE_GOAL__, undefined, 'the window registration is cleaned up on dispose')
  const world2 = makeWorld()
  world2.conversation = null
  const m2 = await mount(world2, { boot: false })
  assert.equal(typeof m2.win.__KB_PREPARE_GOAL__, 'function', 'registered even when the shell is absent')
  assert.equal(m2.win.__KB_PREPARE_GOAL__('s1'), false, 'no native composer -> false')
  m2.unmount()
}

// 2. Disconnected sandbox (connected:false -> list=null): Local + the goal action still render; the cloud modes stay closed and no target is cleared.
{
  const world = makeWorld({ connected: false, paid: false })
  world.draftOf('s1').draft = 'Résume les PDF'
  const m = await mount(world)
  assert.ok(byKb(m.tree(), 'run-on-button') !== null, 'loaded target read + unknown computers list still draws Local + the goal action')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-kb-goal-session'], 's1', 'the button carries its chat id for the mobile sheet and the goal shortcut')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const menu = byKb(m.tree(), 'run-on-menu')
  assert.ok(byKb(menu, 'run-on-no-machine') !== null, 'an unknown computers list shows no machine')
  const cloudRadio = find(byKb(menu, 'run-on-mode-cloud'), (n) => n.type === 'input' && n.props.value === 'cloud')
  assert.equal(cloudRadio.props.disabled, true, 'Cloud is closed with no known machine')
  assert.equal(byKb(menu, 'run-on-autopilot'), null, 'there is no Autopilot switch any more')
  assert.equal(byKb(menu, 'run-on-autopilot-row'), null, 'nor its row')
  assert.equal(text(byKb(menu, 'run-on-goal-hint')), 'runOnGoalHint', 'the goal hint explains sending and the banner')
  // The single action is under « Pilote automatique » and prefixes /goal through the native setDraft, without submitting.
  const headings = all(menu, (n) => n.type === 'h4').map(text)
  assert.ok(headings.includes('runOnAutoTitle'), 'the goal action stays under the « Pilote automatique » heading')
  const action = byKb(menu, 'run-on-prepare-goal')
  assert.ok(action !== null && action.type === 'button' && text(action) === 'runOnGoal', 'one « Prepare a goal » button is drawn')
  m.worldDraft = world.draftOf('s1')
  m.worldDraft.attachmentIds = ['att-1']
  await m.act(() => { action.props.onClick() })
  assert.equal(world.draftOf('s1').draft, '/goal Résume les PDF', 'the current draft receives the /goal prefix')
  assert.equal(world.draftOf('s1').setDrafts.length, 1, 'setDraft was called once')
  assert.equal(world.submits, 0, 'nothing is submitted')
  assert.deepEqual(world.draftOf('s1').attachmentIds, ['att-1'], 'attachments are not touched')
  assert.equal(byKb(m.tree(), 'run-on-menu'), null, 'a prepared goal closes the menu so the person sees the draft')
  assert.equal(world.calls.filter((c) => c.method === 'POST').length, 0, 'preparing a goal never touches the routing target')
  // Idempotent: /goal already there -> true, no second setDraft, no stacking.
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), true, 'an existing /goal answers true')
  assert.equal(world.draftOf('s1').setDrafts.length, 1, 'an existing /goal is not written twice')
  // An existing slash command is never overwritten; the failure is visible in the menu.
  world.draftOf('s1').draft = '/compact'
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), false, 'another leading slash command answers false')
  assert.equal(world.draftOf('s1').draft, '/compact', 'the existing slash command is unchanged')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  await m.act(() => { byKb(m.tree(), 'run-on-prepare-goal').props.onClick() })
  const err = byKb(m.tree(), 'run-on-error')
  assert.ok(err !== null && err.props.role === 'alert' && text(err) === 'runOnGoalBlocked', 'a blocked goal shows a visible error')
  assert.equal(world.draftOf('s1').draft, '/compact', 'still unchanged after the refused click')
  m.unmount()
}

// 3. Goal guards and draft preservation: empty draft, in-flight send, references/quotes shifted, attachments kept, missing setDraft, session scope fallback.
{
  const world = makeWorld()
  const m = await mount(world, { boot: false })
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), true, 'empty draft -> /goal ')
  assert.equal(world.draftOf('s1').draft, '/goal ', 'empty draft becomes the bare command token')
  const d = world.draftOf('s1')
  d.draft = 'hello'
  d.phase = 'sending'
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), false, 'a send in flight answers false')
  assert.equal(d.draft, 'hello', 'a send in flight keeps the draft')
  d.phase = 'plain'
  d.claim = { name: 'plan' }
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), false, 'an existing claimed command answers false')
  d.claim = null
  // References and quotes keep their content, shifted after the prefix.
  d.draft = 'Compare les fichiers'
  d.references = [{ source: 'file', ref: 'a', offset: 8, length: 8, label: 'a.pdf', clipboardText: 'a.pdf' }]
  d.quotes = [{ offset: 0, length: 7, text: 'Compare' }]
  d.setDrafts.length = 0
  assert.equal(m.win.__KB_PREPARE_GOAL__('s1'), true, 'a draft with chips is prepared')
  const sent = d.setDrafts.at(-1)
  assert.equal(typeof sent, 'object', 'chips require a full DraftSnapshot')
  assert.equal(sent.text, '/goal Compare les fichiers', 'the snapshot text gets the prefix')
  assert.equal(sent.references[0].offset, 14, 'reference spans are shifted by the prefix length')
  assert.equal(sent.quotes[0].offset, 6, 'quote spans are shifted by the prefix length')
  assert.deepEqual(d.attachmentIds, [], 'no attachment is dropped')
  // Missing native action -> false; session-scope binding works when the root service is absent.
  const world2 = makeWorld()
  world2.conversation = { input: { shell: () => ({ snapshot: { draft: 'x', phase: 'plain' }, draftSnapshot: { text: 'x' }, actions: {} }) } }
  const m2 = await mount(world2, { boot: false })
  assert.equal(m2.win.__KB_PREPARE_GOAL__('s1'), false, 'a shell without actions.setDraft answers false')
  world2.conversation = null
  world2.sessions = { scope: (sid) => ({ get: (name) => name === 'conversation' ? { input: { shell: (id) => world2.shell(id) } } : null }) }
  assert.equal(m2.win.__KB_PREPARE_GOAL__('s1'), true, 'the session scope is a fallback binding')
  m.unmount()
  m2.unmount()
}

// 4. Paid + state guards and named machine for Hybrid / Cloud; every POST carries only computer_id, name, sessionId and mode.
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
  let menu = byKb(m.tree(), 'run-on-menu')
  assert.equal(byKb(menu, 'run-on-machine-row').props.hidden, true, 'the machine row is hidden on Local')
  const hybridRadio = find(byKb(menu, 'run-on-mode-hybrid'), (n) => n.type === 'input' && n.props.value === 'hybrid')
  assert.equal(hybridRadio.props.disabled, false, 'Hybrid is open with a paid plan and a usable machine')
  await m.act(() => { hybridRadio.props.onChange() })
  let post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c1', name: 'Home', sessionId: 's1', mode: 'hybrid' }, 'Hybrid names the selected machine in the payload, with no pilot field')
  assert.equal('autopilot' in post.body, false, 'the payload has no autopilot field')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'the button shows Hybrid')
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-autopilot'], undefined, 'the button has no Autopilot state')
  assert.equal(byKb(m.tree(), 'run-on-machine-row').props.hidden, false, 'the named machine select is shown for Hybrid')
  const select = byKb(m.tree(), 'run-on-machine')
  const options = all(select, (n) => n.type === 'option')
  assert.deepEqual(options.map((o) => [o.props.value, o.props.disabled]), [['c1', false], ['c2', false], ['c3', true], ['c4', true]], 'off and waking computers stay disabled, awake and asleep are selectable')
  await m.act(() => { byKb(m.tree(), 'run-on-machine').props.onChange({ target: { value: 'c2' } }) })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c2', name: 'test3', sessionId: 's1', mode: 'hybrid' }, 'changing the machine stores the named machine for this chat')
  const cloudRadio = find(byKb(m.tree(), 'run-on-mode-cloud'), (n) => n.type === 'input' && n.props.value === 'cloud')
  await m.act(() => { cloudRadio.props.onChange() })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: 'c2', name: 'test3', sessionId: 's1', mode: 'cloud' }, 'Cloud keeps the named machine')
  await m.act(() => { byKb(m.tree(), 'run-on-details').props.onChange({ target: { checked: true } }) })
  const devCloud = text(byKb(m.tree(), 'run-on-dev'))
  assert.ok(devCloud.includes('orchestrator=cloud:test3') && devCloud.includes('workers=cloud:test3') && devCloud.includes('runOnMacNo'), 'dev details show the cloud schema with the named machine')
  assert.equal(/autopilot/.test(devCloud), false, 'dev details no longer mention a separate pilot switch')
  const localRadio = find(byKb(m.tree(), 'run-on-mode-local'), (n) => n.type === 'input' && n.props.value === 'local')
  await m.act(() => { localRadio.props.onChange() })
  post = world.calls.filter((c) => c.method === 'POST').at(-1)
  assert.deepEqual(post.body, { computer_id: null, name: '', sessionId: 's1', mode: 'local' }, 'Local forgets the machine')
  assert.ok(world.calls.filter((c) => c.method === 'POST').every((c) => !('autopilot' in c.body)), 'no POST ever carries an autopilot field')
  // Per-chat: a second chat reads its own stored mode.
  const world2 = makeWorld({ computers, paid: true, target: { computer_id: 'c2', name: 'test3' }, mode: 'cloud' })
  const m2 = await mount(world2, { sessionId: 's-other' })
  assert.equal(byKb(m2.tree(), 'run-on-button').props['data-mode'], 'cloud', 'another chat reads its own stored mode')
  assert.ok(world2.calls.filter((c) => c.path.includes('target?')).every((c) => c.path.endsWith('session=s-other')), 'every read names the chat id')
  m.unmount()
  m2.unmount()
}

// 5. A plan that no longer opens the beta keeps Cloud closed: no POST, no silent choice.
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

// 6. A read that started before a write and resolves after it never reverts the saved choice.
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
  m.win.dispatchEvent({ type: 'kybernos-env-selector' })
  await tick(); await tick()
  assert.equal(typeof release, 'function', 'the stale read is in flight')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  const hybridRadio = find(byKb(m.tree(), 'run-on-mode-hybrid'), (n) => n.type === 'input' && n.props.value === 'hybrid')
  await m.act(() => { hybridRadio.props.onChange() })
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'the write is applied')
  release()
  await m.flush()
  assert.equal(byKb(m.tree(), 'run-on-button').props['data-mode'], 'hybrid', 'a stale read never reverts the write')
  m.unmount()
}

// 6b. Lent to the composer's panel: the same state, reads and writes, and no second button.
{
  const world = makeWorld({ computers: [{ id: 'c1', name: 'Home', state: 'asleep' }, { id: 'c2', name: '', state: 'off' }], paid: true })
  world.state.task_model = 'fast-1'
  const m = await mount(world)
  const lent = m.win.__KB_RUN_ON__
  const at = lent.get('s1')
  assert.deepEqual([at.mode, at.target, at.paid, at.taskModel], ['local', null, true, 'fast-1'], 'the panel reads the choice, the plan and the model a task runs with')
  assert.deepEqual(at.machines, [{ id: 'c1', name: 'Home', sub: 'runOnAsleep', usable: true }, { id: 'c2', name: 'Cloud Computer', sub: 'runOnOff', usable: false }], 'each computer in its words, usable or not')
  assert.equal(lent.get('other'), null, 'another chat has nothing here')
  assert.ok(!/in-seat/.test(m.tree().props.className), 'no panel: the button is drawn as before')
  m.win.__KB_SEAT_PLACE__ = true
  const said = []
  const dispatch = fakeDocument.dispatchEvent
  fakeDocument.dispatchEvent = (e) => said.push([e.type, e.detail.sessionId])
  await m.flush()
  assert.ok(/in-seat/.test(m.tree().props.className) && /\.kbro-root\.in-seat\{display:none!important\}/.test(clientSource), 'with the panel, the button is not drawn')
  await m.act(() => { byKb(m.tree(), 'run-on-button').props.onClick() })
  assert.ok(byKb(m.tree(), 'run-on-menu') === null && said.join() === 'kbmsl:open-place,s1', 'pressed by the phone sheet, it opens the panel and not its own menu')
  fakeDocument.dispatchEvent = dispatch
  let answer = null
  await m.act(async () => { answer = await lent.save('s1', { id: 'c1', name: 'Home', mode: 'hybrid' }) })
  await m.flush()
  assert.equal(answer, '', 'a write that works says nothing')
  assert.deepEqual(world.calls.filter((c) => c.method === 'POST').at(-1).body, { computer_id: 'c1', name: 'Home', sessionId: 's1', mode: 'hybrid' })
  assert.equal(lent.get('s1').mode, 'hybrid')
  world.failSet = 'abonnement_requis'
  await m.act(async () => { answer = await lent.save('s1', { id: null, name: '', mode: 'local' }) })
  assert.equal(answer, 'runOnPaidOnly', 'a refusal comes back in words')
  m.unmount()
  assert.equal(m.win.__KB_RUN_ON__, undefined, 'nothing is lent once the plugin is gone')
}

// 6c. The environments of the chat's workspace are places too: named `env:<id>`, first, as usable as their computer; the one of a computer that is gone is not offered.
{
  const world = makeWorld({ computers: [{ id: 'c1', name: 'Home', state: 'asleep' }, { id: 'c2', name: 'Lab', state: 'off' }], paid: true })
  Object.assign(world.state, { workspace: 'Shop', environments: [{ id: 'env_a', name: 'Website', computer: { id: 'c1', name: 'Home' } }, { id: 'env_b', name: 'Nightly', computer: { id: 'c2', name: 'Lab' } }, { id: 'env_c', name: 'Old', computer: { id: 'c9', name: 'Gone' } }] })
  const m = await mount(world)
  const lent = m.win.__KB_RUN_ON__
  assert.equal(lent.get('s1').workspace, 'Shop')
  assert.deepEqual(lent.get('s1').machines.map((x) => [x.id, x.name, x.sub, x.usable, x.env === true]), [['env:env_a', 'Website', 'Home · runOnAsleep', true, true], ['env:env_b', 'Nightly', 'Lab · runOnOff', false, true], ['c1', 'Home', 'runOnAsleep', true, false], ['c2', 'Lab', 'runOnOff', false, false]])
  await m.act(async () => { await lent.save('s1', { id: 'env:env_a', name: 'Website', mode: 'cloud' }) })
  await m.flush()
  assert.deepEqual(world.calls.filter((c) => c.method === 'POST').at(-1).body, { computer_id: 'c1', name: 'Home', environment: 'env_a', sessionId: 's1', mode: 'cloud' }, 'the host gets the computer and the environment')
  assert.deepEqual([lent.get('s1').mode, lent.get('s1').target], ['cloud', { id: 'env:env_a', name: 'Website' }], 'the panel shows the environment, not its computer')
  m.unmount()
}

// 7. The host parser: only routing remains (mode + target); inconsistent host answers fall back to local.
{
  const rt = makeReact()
  const world = makeWorld()
  const win = fakeWindow()
  const make = new Function('React', 'h', 't', 'window', 'document', 'fetch', 'setInterval', 'clearInterval', 'ctx', 'slots', block + '\nreturn { runOnStateOf }')
  const code = make(rt.React, h, (k) => k, win, fakeDocument, world.fetch, setInterval, clearInterval, { effect() {} }, { inject() {}, register() {} })
  assert.deepEqual(code.runOnStateOf({ ok: true, target: { computer_id: 'c1', name: 'Home' }, mode: 'hybrid', autopilot: true }), { target: { id: 'c1', name: 'Home' }, mode: 'hybrid' }, 'a legacy autopilot field is ignored')
  assert.deepEqual(code.runOnStateOf({ ok: true, target: null, mode: 'cloud' }), { target: null, mode: 'local' }, 'cloud without a machine falls back to local')
  assert.deepEqual(code.runOnStateOf(null), { target: null, mode: 'local' }, 'a failed read stays local and fails closed')
}

console.log('  ✓ RunOn V3 + goal: per-chat routing payloads without pilot, paid/state guards, native /goal prefix (no submit, slash commands/chips/attachments kept), shared __KB_PREPARE_GOAL__ + cleanup, visible errors, stale reads never revert writes')
