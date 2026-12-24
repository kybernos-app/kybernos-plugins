// Run with node scripts/check-native-planning.mjs <DSH installation directory>.
// Real Cordis scopes, DSH Session, Goal/Timeline projections, tool registry and dispatcher.
// Local fixtures replace the agent, historic header, unrelated tools, model calls and persistence.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CORE_TOOLS, PROFILE_TOOLS, mountToolProfiles, profileNote } from '../packages/kybernos-plugin/tool-profiles.mjs'
import { createChatRouting } from '../packages/kybernos-auto/chat.mjs'
import { mountRouting } from '../packages/kybernos-auto/index.js'
import { claudeTurn } from '../packages/kybernos-models/claude-tools.mjs'
import { mountSubscriptions, subscriptions } from '../packages/kybernos-models/subscriptions.mjs'

assert.ok(process.argv[2], 'Pass the DSH installation directory')
const load = createRequire(resolve(process.argv[2], 'package.json'))
const { Context, Service } = load('@deepseek-ai/cordis')
const { createScope } = load('@deepseek-ai/dsh-scope')
const { Session } = load('@deepseek-ai/dsh-session-store')
const { ToolsService, defineTool } = load('@deepseek-ai/dsh-tools')
const { ToolStep } = load('@deepseek-ai/dsh-tools/pipeline')
const { GoalService } = load('@deepseek-ai/dsh-goal')
const timeline = load('@deepseek-ai/dsh-timeline')
const ctx = new Context()
const restore = process.argv[3] === '--restore-fixture' ? JSON.parse(readFileSync(0, 'utf8')) : null
const events = restore?.events ?? [], projections = []
const ordinary = [...new Set([...CORE_TOOLS, ...PROFILE_TOOLS.code])].filter(n => !/_goal$|^timeline_|^cua/.test(n))
const header = restore?.header ?? { id: 'session-12345678-1234-4123-a123-123456789012', origin: 'user', createdAt: Date.now(), isSeeded: false }
let saved = []
let session
session = Session.fromData({
  header, inheritedEventCount: 0, isEmpty: !events.length,
  get seq () { return events.length },
  getState: key => key === 'requestHeader' ? { meta: {}, value: { tools: [...ordinary, 'memory_search'].map(name => ({ name })) } } : undefined,
  snapshotEvents: (a, b) => events.slice(a, b), eventAt: i => events[i], readEvents: async (a, b) => events.slice(a, b),
  append (batch) {
    for (const event of batch) {
      events.push(event)
      for (const p of projections) p.update(event)
      if (session) ctx.emit('session/event', session, event)
    }
  }
}, { mode: restore ? 'restore' : 'create' })
const agent = { session, id: session.id, status: 'running', model: { current: () => ({ provider: 'fixture', model: 'lead' }) } }
const services = {
  agents: { get: id => id === agent.id ? agent : undefined, currentInitiator: () => agent, list: () => [agent] },
  sessionProjections: { register (definition) {
    let state = definition.init(header, 0)
    for (const event of events) state = definition.apply(state, event)
    projections.push({ update: e => { state = definition.apply(state, e) } })
    return { stateOf: () => state }
  } },
  sessions: { get: id => id === session.id ? session : undefined, flush: async () => { saved = JSON.parse(JSON.stringify(events)); return true } },
  sessionPersistence: {}, llm: {}
}
for (const [k, v] of Object.entries(services)) { ctx.provide(k); ctx.set(k, v) }
const { SystemPrompt, renderContextSections } = load('@deepseek-ai/dsh-system-prompt')
const prompt = new SystemPrompt(ctx, SystemPrompt.Config({}))
await prompt[Service.init]()
if (!ctx.get('systemPrompt')) ctx.set('systemPrompt', prompt)
const registry = new ToolsService(ctx)
if (!ctx.get('tools')) ctx.set('tools', registry)
load('@deepseek-ai/dsh-tool-registry-native').apply(ctx)
const scope = createScope(ctx, agent)
agent.ctx = scope.ctx
const goals = new GoalService(ctx)
await goals[Service.init]()
if (!ctx.get('goals')) ctx.set('goals', goals)
await load('@deepseek-ai/dsh-tool-goal').apply(ctx, {})
await timeline.apply(ctx, timeline.Config({ reportsEnabled: false }))
const reviewCalls = []
let captureReview = false
const provider = { name: 'fixture', continuable: true, capabilities: { agentOptions: true } }
ctx.provide('subagents')
ctx.set('subagents', {
  maxActiveSubagents: 1, resolveMaxDepth: () => undefined,
  getProvider: id => id === provider.name ? provider : undefined,
  async startActivation (request) {
    assert.ok(captureReview)
    assert.equal(request.parent, agent)
    assert.equal(request.delivery, 'parent')
    reviewCalls.push({ route: request.agentOptions, prompt: request.prompt, name: request.name })
    return { name: 'assigned-reviewer' }
  }
})
load('@deepseek-ai/dsh-tool-subagent').apply(ctx, { provider: provider.name, maxDepth: 'provider-managed', modelSelection: true, modelDiscovery: true })
for (const name of [...ordinary, 'create_deck', 'cua', 'memory_search']) {
  if (name === 'subagent' || name === 'list_subagent_models') continue
  ctx.tools.register(defineTool({ name, description: name, parameters: {}, output: {
    schema: { type: 'string' }, render: () => [{ type: 'text', text: 'fixture' }]
  }, execute: async () => { throw Error('Unexpected fixture call: ' + name) } }))
}
const planning = ['create_goal', 'get_goal', 'update_goal', 'timeline_tree', 'timeline_read', 'timeline_tasks', 'timeline_pull']
const root = new Set(ctx.tools.getAll().map(t => t.name))
for (const name of [...planning, 'create_deck']) assert.ok(root.has(name), name)
const { profiles } = mountToolProfiles(ctx, { env: { KYBERNOS_TOOL_PROFILES: 'code' } })
const message = { role: 'system', id: 'historic', source: { kind: 'system-prompt', sections: [
  { name: 'kybernos:tool-profile', state: 'active', contentIndex: 0 }
] }, content: [{ type: 'text', text: profileNote('code').split(' In a root Code chat')[0] }] }
if (!restore) session.append('system/message', { message }, { surfaceOp: 'append' })
await ctx.serial('agent/created', { agent, source: 'resume' })
assert.equal(profiles.get(agent.id), 'code')
const capture = () => ToolStep.capture(agent.ctx.tools, agent)
const names = () => capture().declarations.map(t => t.name)
assert.ok(names().includes('bash') && names().includes('memory_search'))
assert.deepEqual(ordinary.filter(n => !names().includes(n)), ['todo_write'])
assert.deepEqual(names().filter(n => [...planning, 'create_deck', 'cua'].includes(n)), [])
const signal = new AbortController().signal
const settings = { routingAuto: false, routingDecider: 'rules' }
const chat = createChatRouting({ reglagesBruts: () => settings, decisions: () => ({}) })
mountRouting(ctx, chat)
const dispatchAgent = load('@deepseek-ai/dsh-agent').agentEvents(agent.ctx, agent)
ctx.systemPrompt.context({ name: 'fixture:large', order: 10, text: () => 'x'.repeat(21000) })
let turn = restore?.turn ?? 0
async function start (text, source = { kind: 'user' }) {
  if (turn) session.append('turn/end', { turn })
  assert.equal(chat.workStatus(agent.id), null)
  session.append('turn/start', { turn: ++turn })
  const message = { role: 'user', id: 'input-' + turn, source, content: [{ type: 'text', text }] }
  ctx.emit('agent/inbox/claimed', { agent, turn, message })
  session.append('user/message', message, { surfaceOp: 'append' })
  const args = { scope: agent, agent, toolStep: capture() }
  const assembly = await agent.ctx.systemPrompt.assemble(args)
  const messages = [message]
  const decision = await dispatchAgent.waterfall('agent/pre-step', { messages, turn, step: 1, signal }, async () => ({ kind: 'enter', messages }))
  assert.equal(decision.kind, 'enter')
  const sections = renderContextSections(agent.ctx.systemPrompt.refreshContext(assembly, { scope: agent, agent, signal }))
  const advice = sections.find(s => s.name === chat.workContext.name)?.text ?? ''
  if (advice && source.kind === 'user') {
    // Fixture message envelope, native sections and projected tool declarations.
    const snapshot = load('@deepseek-ai/dsh-llm').createUserMessage({
      source: { kind: 'runtime-context', form: 'snapshot', sections },
      content: [{ type: 'text', text: sections.map(s => s.text).join('\n\n') }]
    })
    const tools = args.toolStep.declarations.map(t => load('@deepseek-ai/dsh-tools').projectToolSchema(t, true))
    const system = { role: 'system', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: 'PRIVATE_FIXTURE' }] }
    const result = await claudeTurn({ provider: 'claude-local', sessionId: agent.id, tools, messages: [system, message, snapshot], signal })
    assert.ok(snapshot.content[0].text.indexOf(advice) > 20000)
    assert.equal(result.prompt[0].text.split(advice).length, 2)
    assert.doesNotMatch(JSON.stringify(result.prompt), /PRIVATE_FIXTURE/)
  }
  return advice
}
let sequence = restore?.sequence ?? 0
async function dispatch (name, args = {}, toolStep = capture(), id = 'call-' + ++sequence) {
  if (name === 'subagent') args = { description: 'Review fixture code', name: 'fixture-reviewer', prompt: 'Review the synthetic boundary.', ...args }
  const calls = [{ type: 'tool_call', id, name, arguments: JSON.stringify(args) }]
  const { results } = await agent.ctx.tools.execute({ agent, toolStep, calls, signal })
  assert.equal(results.length, 1)
  assert.equal(results[0].callId, id)
  return results[0].result
}
async function call (...args) {
  const result = await dispatch(...args)
  assert.equal(result.isError, false, JSON.stringify(result.error))
  return result.value
}
function restartFixture (state) {
  execFileSync(process.execPath, [fileURLToPath(import.meta.url), process.argv[2], '--restore-fixture'], {
    input: JSON.stringify({ header, events: saved, turn, sequence, ...state }), timeout: 30000, stdio: ['pipe', 'inherit', 'inherit']
  })
}
const worktree = basename(fileURLToPath(new URL('../', import.meta.url)))
const reference = g => `Lead / ${worktree} / Goal ${g.id} / revision ${g.revision}`
const reviewRequest = 'Délègue la revue complexe du code à Opus 5.6 Claude Max.'
if (restore) {
  await start('Enable Goal Tools'); await start('Enable Timeline Tools')
  const current = await call('get_goal')
  assert.deepEqual(current.goal, restore.beforeRestart)
  assert.equal(current.activation, 'disarmed')
  const resumeAdvice = await start('Update the Timeline.')
  assert.match(resumeAdvice, /existing Timeline only/)
  assert.doesNotMatch(resumeAdvice, /start one|each assignment/)
  const recovered = JSON.parse((await call('timeline_read')).content)
  assert.deepEqual(recovered, restore.snapshot)
  assert.deepEqual(JSON.parse((await call('timeline_pull')).content), restore.pull)
  assert.equal(recovered.tree.tasks[1].description, recovered.tree.tasks[0].description)
  if (restore.interrupted) {
    assert.match(resumeAdvice, /After interruption.*only the missing Timeline change.*never repeat the Goal edit/)
    assert.match(resumeAdvice, /target tree by ID.*task IDs, executors and worktrees/)
    // Independent branch of the fixture: no prepared patch crosses the restart.
    assert.equal(current.goal.revision, 2)
    const prior = reference({ id: current.goal.id, revision: 1 })
    assert.deepEqual(recovered.tree.tasks.map(t => [t.id, t.description]), [['proof', prior], ['live', prior]])
    // Simulate unrelated work arriving after restore, including a selected tree with colliding IDs.
    const target = recovered.tree.id
    const readTree = async tree => JSON.parse((await call('timeline_read', { tree })).content).tree
    await call('timeline_tasks', { tree: target, tasks: [
      { id: 'peer', title: 'Review independently', description: `Reviewer / separate-check / Goal ${current.goal.id} / revision 1` },
      { id: 'archive', title: 'Verify earlier evidence', description: prior, status: 'done', note: 'Previously verified' }
    ] })
    const mixed = await readTree(target)
    const baselinePull = JSON.parse((await call('timeline_pull')).content)
    await call('timeline_tree', { action: 'start', title: 'Separate project' })
    await call('timeline_tasks', { tasks: [{ id: 'proof', title: 'Unrelated proof', description: 'Reviewer / separate-check / Goal other / revision 1' }] })
    const other = JSON.parse((await call('timeline_read')).content).tree
    assert.notEqual(other.id, target)
    const latest = await readTree(target)
    assert.deepEqual(latest.tasks, mixed.tasks)
    assert.equal(JSON.parse((await call('timeline_read')).content).tree.id, other.id)
    const description = reference(current.goal)
    const eligible = latest.tasks.filter(t => t.description === prior && t.status !== 'done' && recovered.tree.tasks.some(old => old.id === t.id))
    assert.deepEqual(eligible.map(t => t.id), ['proof', 'live'])
    const writes = events.filter(e => e.type === 'plugin:timeline/tree').length
    const patch = { tree: target, tasks: eligible.map(({ id }) => ({
      id, description, note: 'Reconciled the verified Goal revision after interruption.'
    })) }
    const release = agent.ctx.tools.restrict({ deny: ['timeline_tasks'] })
    assert.ok((await dispatch('timeline_tasks', patch)).isError)
    assert.deepEqual((await readTree(target)).tasks, mixed.tasks)
    assert.deepEqual((await readTree(other.id)).tasks, other.tasks)
    release()
    await call('timeline_tasks', patch)
    const after = JSON.parse((await call('timeline_read')).content)
    assert.equal(after.tree.id, recovered.tree.id)
    assert.equal(after.trees.length, 2)
    assert.deepEqual((await readTree(other.id)).tasks, other.tasks)
    assert.deepEqual(after.tree.tasks.slice(2), mixed.tasks.slice(2))
    assert.deepEqual(after.tree.tasks.slice(0, 2).map(t => [t.id, t.title, t.status, t.description]),
      recovered.tree.tasks.map(t => [t.id, t.title, t.status, description]))
    assert.deepEqual(await call('get_goal'), current)
    assert.equal(events.filter(e => e.type === 'goal/change').length, 2)
    assert.equal(events.filter(e => e.type === 'plugin:timeline/tree').length, writes + 1)
    const pull = JSON.parse((await call('timeline_pull')).content)
    assert.deepEqual(pull.counts, baselinePull.counts)
    assert.deepEqual(pull.tasks.map(t => t.id), baselinePull.tasks.map(t => t.id))
    await scope.dispose()
    console.log('PASS: one pinned Timeline patch; other tree, peer, completed evidence and Goal unchanged')
    process.exit(0)
  }
  const task = { id: 'live', status: 'active' }
  const missingNote = await dispatch('timeline_tasks', { tasks: [task] })
  assert.equal(missingNote.isError, true)
  assert.equal(missingNote.error.info.code, 'TIMELINE_INVALID_ARGUMENT')
  assert.match(missingNote.error.message, /needs a note/)
  assert.deepEqual(JSON.parse((await call('timeline_read')).content), recovered)
  const note = 'Resuming the pending check after verifying the restored Goal and prior evidence.'
  const patch = { tree: recovered.tree.id, tasks: [{ ...task, note }] }
  const wrongTree = await dispatch('timeline_tasks', { ...patch, tree: 'tree-0000000000000000' })
  assert.equal(wrongTree.isError, true)
  assert.match(wrongTree.error.message, /Unknown task tree/)
  assert.deepEqual(JSON.parse((await call('timeline_read')).content), recovered)
  await call('timeline_tasks', patch)
  const active = JSON.parse((await call('timeline_read')).content)
  assert.deepEqual(active.tree.tasks[0], recovered.tree.tasks[0])
  assert.equal(active.tree.tasks[1].status, 'active')
  assert.equal(active.tree.tasks[1].note, note)
  assert.equal(active.tree.tasks[1].description, recovered.tree.tasks[1].description)
  assert.equal(active.tree.id, recovered.tree.id)
  const remaining = JSON.parse((await call('timeline_pull')).content)
  assert.equal(remaining.counts.done, 1); assert.equal(remaining.counts.active, 1)
  assert.deepEqual(remaining.tasks.map(t => t.id), ['live'])
  assert.equal(events.filter(e => e.type === 'goal/change').length, 2)
  assert.equal(saved.filter(e => e.type === 'plugin:timeline/tree').length, 4)
  await checkReview(current, active.tree)
  await scope.dispose()
  process.exit(0)
}
const old = capture()
const baseline = names()
// No yield between mounting the router and assembling the first request.
const firstAdvice = await start('Build a small calculator app. Home only. Do not delegate.')
for (const name of ['computer_exec', 'subagent']) {
  const result = await dispatch(name)
  assert.match(JSON.stringify(result), name === 'subagent' ? /prohibited delegation/ : /requested Home only/)
}
assert.match(firstAdvice, /profile: development.*Work alone/)
assert.deepEqual(chat.workStatus(agent.id), { turn, profile: 'development', location: 'local', state: 'planned' })
assert.equal(await start('Build a small calculator app. Home only. Do not delegate.'), firstAdvice)
for (const limit of ['Ne délègue surtout pas.', 'N’utilise jamais les sous-agents.', 'Do not use subagents.', 'Without using subagents.']) {
  assert.match(await start('Build a small calculator app. ' + limit), /Work alone/)
  assert.match(JSON.stringify(await dispatch('subagent')), /prohibited delegation/)
}
const hideDiscovery = agent.ctx.tools.restrict({ deny: ['list_subagent_models'] })
const unavailable = await start(reviewRequest)
assert.match(unavailable, /Do not dispatch/)
assert.doesNotMatch(unavailable, /Orchestrator:|list_subagent_models|Opus/)
assert.match(JSON.stringify(await dispatch('subagent')), /exact subscription route/)
assert.match(JSON.stringify(await dispatch('subagent', { provider: 'claude-local', model: 'claude-opus-5-6' })), /cannot be verified/)
assert.doesNotMatch(await start(reviewRequest, { kind: 'connector' }), /Do not dispatch|Orchestrator:/)
hideDiscovery()
assert.ok(names().includes('list_subagent_models'))
async function checkReview (current, tree) {
  const reviewRoute = { provider: 'claude-local', model: 'claude-opus-5-6' }
  let allowedReviewRoutes = [reviewRoute]
  ctx.provide('subagentModelSelection')
  ctx.set('subagentModelSelection', { allowedRoutes: () => allowedReviewRoutes })
  assert.match(await start(reviewRequest), /Orchestrator:.*returned agent name.*activation is not completion/)
  assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /Max subscription/)
  const mandate = 'Délègue une revue complexe du code.'
  const review = 'Fais une revue du frontend et du backend.'
  const preference = 'claude-local/claude-opus-5-6'
  for (const value of ['', true, 'api/claude-opus-5-6', 'claude-local/claude-opus-5-5']) {
    settings.routingComplexReviewer = value
    assert.doesNotMatch(await start(mandate), /Only claude-local/)
    const solo = await start(review)
    assert.match(solo, /Read-only review/)
    assert.doesNotMatch(solo, /Only claude-local|Orchestrator:|apply_patch/)
  }
  settings.routingComplexReviewer = preference
  for (const text of ['Review the frontend.', 'Review the backend and backend.', 'Review the frontend and backend with Team Atlas.', 'Explain how to review the frontend and backend.', review + ' Sans sous-agent.', review + ' Données privées.', 'Build the frontend and backend.']) {
    assert.doesNotMatch(await start(text), /Only claude-local|Keep the frontend review/)
  }
  assert.doesNotMatch(await start(review, { kind: 'connector' }), /Only claude-local|Keep the frontend review/)
  settings.routingPrivateAll = true
  for (const text of [reviewRequest, mandate, review]) {
    const privatePlan = await start(text)
    assert.doesNotMatch(privatePlan, /Only claude-local|Orchestrator:/)
    for (const args of [{}, reviewRoute]) assert.match(JSON.stringify(await dispatch('subagent', args)), /review restrictions/)
    assert.match(privatePlan, /Do not dispatch/)
    settings.routingPrivateAll = false
    assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /review restrictions/)
    settings.routingPrivateAll = true
  }
  settings.routingPrivateAll = false
  for (const text of [review, 'Review the backend and frontend.', 'Please review the front-end and the back-end.']) {
    const split = await start(text)
    assert.match(split, /Read-only review.*Only claude-local.*Keep the frontend review.*backend review/)
    assert.doesNotMatch(split, /make focused changes|apply_patch/)
    assert.equal(chat.workStatus(agent.id).location, 'local')
  }
  for (const text of ['Delegate a routine code review.', 'Explain how to delegate a complex code review.', mandate + ' Sans sous-agent.', mandate + ' Private records.', 'Delegate a complex code review to another team.']) {
    assert.doesNotMatch(await start(text), /Only claude-local/)
  }
  assert.doesNotMatch(await start(mandate, { kind: 'connector' }), /Only claude-local/)
  assert.match(await start('Delegate a complex code review of the backend.'), /Only claude-local/)
  settings.routingComplexReviewer = ''
  assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /preference/)
  settings.routingComplexReviewer = preference
  allowedReviewRoutes = []
  assert.match(await start(review), /Do not dispatch.*Review both scopes here/)
  assert.match(JSON.stringify(await dispatch('subagent')), /exact subscription route/)
  assert.match(await start(mandate), /Do not dispatch/)
  assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /cannot be verified/)
  allowedReviewRoutes = [reviewRoute]
  const advice = await start(review)
  const selected = /Only (\S+) \/ (\S+) is eligible/.exec(advice)
  assert.ok(selected)
  const chosen = { provider: selected[1], model: selected[2] }
  assert.deepEqual(chosen, reviewRoute)
  assert.match(JSON.stringify(await dispatch('subagent')), /exact subscription route/)
  const prefix = resolve(tmpdir(), 'kb-review-fixture-')
  const dir = mkdtempSync(prefix)
  let mounted
  try {
    let probes = 0, plan = 'Pro'
    const info = () => ({ connected: true, plan, models: [{ id: reviewRoute.model, name: 'Fixture' }] })
    const local = subscriptions({ dir, status: async () => info(), run: () => assert.fail('No inference in this fixture') })
    services.llm.listProviders = () => [{ id: 'fixture', name: 'Lead' }, { id: reviewRoute.provider, name: 'Fixture subscription' }]
    services.llm.registerAdapter = (_, adapter) => {
      services.llm.listModels = id => adapter.listModels(id)
      return Object.assign(() => { delete services.llm.listModels }, { replace () {} })
    }
    mounted = mountSubscriptions(ctx, local, async () => {
      if (++probes === 2) settings.routingComplexReviewer = ''
      return info()
    })
    await new Promise(resolve => setImmediate(resolve))
    const save = { action: 'save', provider: reviewRoute.provider, enabled: true, selected: [reviewRoute.model] }
    assert.equal((await local.handle(save)).ok, true)
    captureReview = true
    const expectStatus = state => assert.deepEqual(chat.workStatus(agent.id), { turn, profile: 'development', location: 'local', state })
    assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /Max subscription/)
    expectStatus('planned')
    assert.equal(probes, 1)
    plan = 'Max'
    assert.match(JSON.stringify(await dispatch('subagent', chosen)), /preference/)
    assert.equal(reviewCalls.length, 0)
    expectStatus('planned')
    settings.routingComplexReviewer = preference
    assert.match(await start(review), /Only claude-local/)
    const accepted = { kind: 'accept' }
    const success = { isError: false, value: { kind: 'activation', name: 'PRIVATE_FIXTURE' } }
    for (const [result, decision] of [
      [success, { kind: 'block' }], [success, { ...accepted, value: {} }], [success, { ...accepted, content: [] }],
      [{ ...success, isError: true }, accepted], [{ isError: false, value: { kind: 'activation', name: ' ' } }, accepted],
      [{ isError: false, value: { kind: 'settlement', name: 'PRIVATE_FIXTURE' } }, accepted]
    ]) {
      const exec = { name: 'subagent', agent, signal }
      chat.watchStart(exec)
      chat.confirmStart(exec, result, decision)
      chat.confirmStart(exec, success, accepted) // replay after rejection
      expectStatus('planned')
    }
    const abort = new AbortController()
    const cancelled = { name: 'subagent', agent, signal: abort.signal }
    chat.watchStart(cancelled)
    abort.abort()
    chat.confirmStart(cancelled, success, accepted)
    expectStatus('planned')
    const late = { name: 'subagent', agent, signal }
    chat.watchStart(late)
    chat.confirmStart({ ...late }, success, accepted)
    expectStatus('planned')
    await start(review)
    chat.confirmStart(late, success, accepted)
    expectStatus('planned')
    assert.equal(await call('list_subagent_models'), 'claude-local — Fixture subscription')
    assert.match(await call('list_subagent_models', { provider: reviewRoute.provider }), /^claude-local\/claude-opus-5-6 — /)
    const read = async () => JSON.parse((await call('timeline_read', { tree: tree.id })).content).tree
    const before = await read()
    assert.deepEqual(before, tree)
    const task = before.tasks.find(t => t.id === 'live')
    assert.equal(task.status, 'active')
    assert.equal(task.description, reference(current.goal))
    const prompt = `Timeline: tree=${before.id}; tasks=${task.id}. ${task.description}. Backend review only: check the synthetic boundary. Return test evidence; do not edit.`
    const activation = await call('subagent', { ...chosen, prompt })
    assert.deepEqual(activation, { kind: 'activation', name: 'assigned-reviewer' })
    expectStatus('delegated')
    const assembly = await agent.ctx.systemPrompt.assemble({ scope: agent, agent, toolStep: capture() })
    const messages = []
    await dispatchAgent.waterfall('agent/pre-step', { messages, turn, step: 2, signal }, async () => ({ kind: 'enter', messages }))
    renderContextSections(agent.ctx.systemPrompt.refreshContext(assembly, { scope: agent, agent, signal }))
    expectStatus('delegated')
    const description = task.description.replace(/^Lead /, activation.name + ' ')
    const note = `Fixture activation: ${activation.name}. Awaiting review evidence.`
    const assignment = { tree: before.id, tasks: [{ id: task.id, description, note }] }
    const denySave = agent.ctx.tools.restrict({ deny: ['timeline_tasks'] })
    assert.ok((await dispatch('timeline_tasks', assignment)).isError)
    assert.deepEqual(await read(), before)
    assert.equal(reviewCalls.length, 1)
    denySave()
    // Retry only the missing write after verifying the target, not the activation.
    assert.deepEqual(await call('get_goal'), current)
    assert.deepEqual(await read(), before)
    await call('timeline_tasks', assignment)
    assert.equal(probes, 3)
    assert.equal((await local.handle({ ...save, enabled: false })).ok, true)
    assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /Max subscription/)
    assert.equal((await local.handle(save)).ok, true)
    allowedReviewRoutes = []
    assert.match(JSON.stringify(await dispatch('subagent', reviewRoute)), /cannot be verified/)
    assert.equal(probes, 3)
    assert.deepEqual(reviewCalls, [{ route: { ...reviewRoute, reasoningEffort: undefined }, prompt: [{ type: 'text', text: prompt }], name: 'fixture-reviewer' }])
    const after = await read()
    assert.deepEqual(after.tasks[0], before.tasks[0])
    assert.equal(after.tasks[1].description, `assigned-reviewer / ${worktree} / Goal ${current.goal.id} / revision 2`)
    assert.equal(after.tasks[1].note, note)
    assert.equal(after.tasks[1].status, 'active')
    assert.equal(after.tasks[1].id, task.id)
    assert.equal(after.tasks[1].title, task.title)
    assert.equal(events.filter(e => e.type === 'plugin:timeline/tree').length, 5)
    const pending = JSON.parse((await call('timeline_pull')).content)
    assert.deepEqual(pending.tasks.map(t => t.id), ['live'])
    assert.equal(pending.counts.active, 1)
    assert.equal(pending.counts.done, 1)
    expectStatus('delegated')
    await start(review)
    expectStatus('planned')
    assert.deepEqual(await call('get_goal'), current)
    console.log('PASS: one native fixture activation linked to restored Goal, worktree and active task; Pro, disabled and revoked routes denied')
  } finally {
    captureReview = false
    await mounted?.dispose()
    delete services.llm.registerAdapter
    delete services.llm.listProviders
    assert.ok(dir.startsWith(prefix) && dir.length === prefix.length + 6)
    rmSync(dir, { recursive: true })
  }
  assert.equal(agent.ctx.bail(agent.ctx, 'kybernos/max-reviewer'), undefined)
  assert.match(await start(reviewRequest), /Do not dispatch/)
}
const revokeCreation = agent.ctx.tools.restrict({ deny: ['create_goal'] })
await start('Enable Goal Tools')
assert.ok(!names().includes('create_goal'))
assert.ok((await dispatch('create_goal', { objective: 'Forbidden' })).isError)
await start('Disable Goal Tools')
revokeCreation()
assert.deepEqual(names(), baseline)
await start('Active les outils Goal')
assert.ok(names().includes('create_goal') && !names().includes('timeline_tree'))
await start('Enable Timeline Tools')
assert.ok(planning.every(n => names().includes(n)) && !names().includes('create_deck'))
const shortGoal = await start('Crée un objectif : tester une application.')
assert.match(shortGoal, /Check the existing Goal.*create_goal.*get_goal/)
assert.match(shortGoal, /Execution: Home/)
assert.doesNotMatch(shortGoal, /Inspect the project|update_goal/)
const updateOnly = await start('Actualise la Timeline.')
assert.match(updateOnly, /Timeline.*executor.*worktree.*timeline_read.*timeline_pull/)
assert.doesNotMatch(updateOnly, /start one|each assignment/)
assert.match(updateOnly, /existing Timeline only.*tree ID.*note/)
const missing = await dispatch('timeline_tasks', { tasks: [{ id: 'missing', status: 'active', note: 'No selected tree' }] })
assert.equal(missing.isError, true)
assert.match(missing.error.message, /Start a tree/)
assert.equal(saved.filter(e => e.type === 'plugin:timeline/tree').length, 0)
const hideStart = agent.ctx.tools.restrict({ deny: ['timeline_tree'] })
assert.match(await start('Mets à jour la Timeline.'), /existing Timeline only/)
hideStart()
for (const name of ['timeline_read', 'timeline_tasks']) {
  const release = agent.ctx.tools.restrict({ deny: [name] })
  const unavailable = await start('Update the Timeline.')
  assert.match(unavailable, /cannot be safely read and updated/)
  assert.doesNotMatch(unavailable, /start one|web_search|connections_list/)
  release()
}
assert.match(await start('Create a Timeline.'), /start one if none exists/)
for (const text of ['Modifie l’objectif et la Timeline.', 'Mets à jour le Goal puis actualise la Timeline.']) {
  assert.match(await start(text), /existing Timeline only.*verified Goal ID and revision/)
}
assert.doesNotMatch(await start('Edit the Goal to include cost and timeline estimates.'), /verified Goal ID and revision/)
const hideEdit = agent.ctx.tools.restrict({ deny: ['update_goal'] })
assert.doesNotMatch(await start('Modifie l’objectif.'), /update_goal|create_goal/)
hideEdit()
for (const text of ['What is a Goal?', 'Write about a goal.', 'Do not create a Goal.']) assert.doesNotMatch(await start(text), /create_goal|update_goal/)
assert.doesNotMatch(await start('Edit the Goal.', { kind: 'connector' }), /update_goal/)
assert.equal((await call('get_goal')).goal, null)
for (const text of ['Crée un objectif et une Timeline pour tester une application.', 'Create a Goal and Timeline.', 'Create a Goal, then create a Timeline.']) {
  const joint = await start(text)
  assert.match(joint, /start one if none exists.*create_goal.*get_goal.*verified Goal ID and revision/)
  assert.doesNotMatch(joint, /existing Timeline only|Inspect the project/)
}
assert.match(await start('Crée un objectif puis actualise la Timeline.'), /existing Timeline only.*create_goal.*verified Goal ID and revision/)
assert.match(await start('Edit the Goal, then create a Timeline.'), /start one if none exists.*update_goal.*verified Goal ID and revision/)
for (const text of ['Create a Goal to include cost and timeline estimates.', 'Crée un objectif sans créer de Timeline.', 'Create a Goal and do not create a Timeline.']) {
  assert.doesNotMatch(await start(text), /verified Goal ID and revision|start one/)
}
for (const name of ['timeline_tree', 'timeline_read', 'timeline_tasks']) {
  const release = agent.ctx.tools.restrict({ deny: [name] })
  const partial = await start('Create a Goal and a Timeline.')
  assert.match(partial, /cannot be safely created and verified.*do not claim both succeeded/)
  assert.doesNotMatch(partial, /start one/)
  release()
}
assert.equal((await call('get_goal')).goal, null)
assert.equal(saved.filter(e => e.type === 'plugin:timeline/tree').length, 0)
const advice = await start('Build an app with a database, test it and create a Goal and Timeline for the work. Home only. Do not delegate.')
assert.deepEqual(chat.workStatus(agent.id), { turn, profile: 'development', location: 'local', state: 'planned' })
for (const name of ['computer_exec', 'computer_read', 'computer_write', 'subagent', 'subagent_fork']) {
  assert.ok(names().includes(name), name)
  const refused = await dispatch(name)
  assert.equal(refused.isError, true)
  assert.match(JSON.stringify(refused), name.startsWith('computer_') ? /requested Home only/ : /prohibited delegation/)
}
assert.match(advice, /Timeline.*executor.*worktree.*timeline_read.*timeline_pull/)
assert.match(advice, /Work alone\..*stable task IDs.*evidence/)
assert.doesNotMatch(advice, /before delegation|each assignment|coordination and delegation|Orchestrator:/)
assert.match(advice, /Check the existing Goal/)
assert.ok((await dispatch('create_goal', { objective: 'Forbidden' }, old)).isError)
assert.equal((await call('get_goal')).goal, null)
await start('Create a Goal and a Timeline for testing an application.')
const created = await call('create_goal', { objective: 'Test application' })
const { goal } = await call('get_goal')
assert.deepEqual(goal, created.goal)
assert.equal(goal.revision, 1)
const tree = { action: 'start', title: 'Routing verification' }
for (let i = 0; i < 2; i++) await call('timeline_tree', tree, capture(), 'same-call')
await call('timeline_tasks', { tasks: [
  { id: 'proof', title: 'Check native dispatch', status: 'active', description: reference(goal) },
  { id: 'live', title: 'Check live chat', description: reference(goal) }
] })
const active = JSON.parse((await call('timeline_read')).content)
assert.equal(active.tree.tasks[0].status, 'active')
assert.deepEqual(active.tree.tasks.map(t => t.description), [reference(goal), reference(goal)])
const editAdvice = await start('Edit the Goal to include tests, then update the Timeline.')
assert.match(editAdvice, /Check the existing Goal.*update_goal.*revision.*get_goal/)
assert.match(editAdvice, /timeline_read.*timeline_pull/)
assert.doesNotMatch(editAdvice, /create_goal|start one/)
assert.match(editAdvice, /existing Timeline only.*verified Goal ID and revision/)
const edit = { action: 'edit', goal_id: goal.id, revision: goal.revision, objective: 'Test application and verify results' }
const undo = agent.ctx.tools.restrict({ deny: ['update_goal'] })
assert.ok((await dispatch('update_goal', edit)).isError)
assert.deepEqual(JSON.parse((await call('timeline_read')).content), active)
undo()
await call('update_goal', edit)
assert.ok((await dispatch('update_goal', edit)).isError)
const revised = (await call('get_goal')).goal
assert.equal(revised.id, goal.id); assert.equal(revised.revision, 2); assert.equal(revised.objective, edit.objective)
assert.deepEqual(JSON.parse((await call('timeline_read')).content), active)
const description = reference(revised)
const linkedPatch = { tree: active.tree.id, tasks: [
  { id: 'proof', status: 'done', description, note: 'Goal revision 2 verified' },
  { id: 'live', description, note: 'Track the verified Goal revision for the pending check.' }
] }
const revokePatch = agent.ctx.tools.restrict({ deny: ['timeline_tasks'] })
assert.ok((await dispatch('timeline_tasks', linkedPatch)).isError)
assert.deepEqual((await call('get_goal')).goal, revised)
assert.deepEqual(JSON.parse((await call('timeline_read')).content), active)
const interruptedPull = JSON.parse((await call('timeline_pull')).content)
await services.sessions.flush()
restartFixture({ interrupted: true, beforeRestart: revised, snapshot: active, pull: interruptedPull })
revokePatch()
await call('timeline_tasks', linkedPatch)
const snapshot = JSON.parse((await call('timeline_read')).content)
assert.deepEqual(snapshot.tree.tasks.map(t => [t.id, t.description]), [['proof', description], ['live', description]])
assert.equal(snapshot.trees.length, 1); assert.equal(snapshot.tree.tasks[0].description, description)
assert.equal(snapshot.tree.id, active.tree.id); assert.equal(snapshot.tree.tasks[0].status, 'done')
assert.match(snapshot.tree.tasks[0].note, /revision 2/)
const pull = JSON.parse((await call('timeline_pull')).content)
assert.equal(pull.counts.done, 1); assert.deepEqual(pull.tasks.map(t => t.id), ['live'])
await start('Continue', { kind: 'goal', goalId: goal.id, revision: 2, round: 1 })
assert.ok((await dispatch('update_goal', { ...edit, revision: 2, objective: 'Forbidden' })).isError)
const beforeRestart = (await call('get_goal')).goal
assert.deepEqual(beforeRestart, { ...revised, roundsStarted: 1 })
assert.equal(events.filter(e => e.type === 'goal/change').length, 2)
const beforeDisable = capture()
await start('Disable Goal Tools'); await start('Disable Timeline Tools')
assert.ok(!names().some(n => planning.includes(n)) && names().includes('memory_search'))
assert.ok((await dispatch('timeline_tree', tree, beforeDisable)).isError)
assert.equal(saved.filter(e => e.type === 'plugin:timeline/tree').length, 3)
await services.sessions.flush()
await scope.dispose()
// Rebuild the native session and projections in a separate process, without live caches.
restartFixture({ beforeRestart, snapshot, pull })
console.log('PASS: fresh process recovered disarmed Goal, proof and pending work; activated only the pending task')
console.log('PASS: resumed Code, Auto off, native Goal revision 2, Timeline 1 done / 1 pending, restricted and stale calls denied')
