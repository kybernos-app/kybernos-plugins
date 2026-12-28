// What the person lets each of their AI agents do (agent-limits.mjs, agent-limits-host.mjs): the pause, the rules and the budget hold on the real gate, an agent cannot move them, and what has no limit is as before.
//
//   node packages/kybernos-cloud/test-agent-limits.mjs

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { KINDS, agentsOfName, createAgentLimits, kindOf, kindOfAction, normalizeLimit, refusal } from './agent-limits.mjs'
import { createLimitsHost, jsonFile, stopWorker } from './agent-limits-host.mjs'
import { approvalDoorGate } from './approval-guard.mjs'
import { createConnectorAsks } from './connector-ask.mjs'
import { connectorsSource } from './approvals-thread.mjs'

const dir = mkdtempSync(join(tmpdir(), 'kb-agent-limits-'))
test.after(() => rmSync(dir, { recursive: true, force: true }))
let n = 0

/** A chat « chat » that turned « shop » on, with a role « writer » under it (and a helper of that role), a plain helper, and a connection's conversation given to « care ». */
const world = ({ policy = 'never', answer = 'allowed', price = () => 0.5 } = {}) => {
  n += 1
  const at = join(dir, String(n))
  const files = { limits: jsonFile(() => join(at, 'agent-limits.json')), spend: jsonFile(() => join(at, 'agent-spend.json')) }
  const clock = { now: Date.UTC(2026, 11, 27, 12) }
  const limits = createAgentLimits({ files, now: () => clock.now })
  const live = { chat: {}, writer: { parentSession: 'chat' }, deep: { parentSession: 'writer' }, plain: { parentSession: 'chat' }, line: {}, below: { parentSession: 'line' } }
  const names = { writer: 'shop-writer', deep: 'reader', plain: 'look things up', below: 'x' }
  const asked = []; const stopped = []
  const io = {
    limits, session: (id) => (live[id] ? { id, header: live[id] } : undefined), sessions: () => Object.keys(live), agent: (id) => ({ id }), nameOf: (a) => names[a.id] ?? '',
    teams: () => [{ id: 'shop', name: 'Shop', roles: ['writer', 'lead'] }, { id: 'care', name: 'Care', roles: ['lead'] }], active: (chat) => (chat === 'chat' ? ['shop'] : []),
    connected: (id) => (id === 'line' ? 'care' : null), safe: (name) => name === 'read', shown: (exec) => exec.name, asksItself: (exec) => exec.name === 'connections_execute', policy: () => policy,
    ask: async (q) => { asked.push(q); return typeof answer === 'function' ? answer(q) : answer }, price, stop: async (id) => { stopped.push(id) },
  }
  const host = createLimitsHost(io)
  const call = async (id, name, args = {}, next = async () => 'ran', callId = 'c') => host.gate({ agent: { id }, name, arguments: args, callId }, next)
  const spend = (id, usd = 1) => { io.price = () => usd; host.event({ id }, { type: 'assistant/message', data: { usage: { inputTokens: 10, outputTokens: 5 }, message: { source: { provider: 'p', model: 'm' } } } }) }
  return { at, files, clock, limits, host, call, spend, asked, stopped, names, live, io }
}
const denied = (r) => r !== null && typeof r === 'object' && r.kind === 'deny'

test('a blocked internal tool never runs, even below a member; re-enabling does not bypass other checks', async () => {
  const w = world()
  const log = jsonFile(() => join(w.at, 'stops.json'))
  const host = createLimitsHost({ ...w.io, log })
  const set = (tool, blocked) => host.set({ id: 'shop', tool, blocked })
  assert.equal((await set('unknown', true)).ok, false)
  assert.equal((await set('read', 'false')).ok, false)
  assert.equal((await set('read', true)).ok, true)
  let ran = 0
  const run = (id) => host.gate({ agent: { id }, name: 'read', arguments: { path: 'PRIVATE' } }, () => ++ran)
  assert.ok(denied(await run('deep')))
  assert.equal(ran, 0)
  assert.equal(await run('chat'), 1)
  const saved = createLimitsHost({ ...w.io, log }).view().stops
  assert.equal(saved[0].why, 'tool'); assert.equal(saved[0].tool, 'read'); assert.equal(saved[0].id, 'shop')
  assert.ok(!JSON.stringify(saved).includes('PRIVATE'))
  assert.equal((await set('read', false)).ok, true)
  assert.equal(await run('deep'), 2)
  await host.set({ id: 'shop', paused: true })
  assert.ok(denied(await run('writer'))); assert.equal(ran, 2)
  assert.equal(host.view().stops[0].why, 'paused')
})

test('a trial may ignore pause but cannot ignore an exhausted budget, missing manager or unreadable limits', async () => {
  const w = world()
  await w.host.set({ id: 'shop', paused: true, budget: { usd: 1, then: 'ask' } })
  assert.deepEqual(w.host.seam.trial('shop'), { ok: true })
  w.spend('writer')
  assert.deepEqual(w.host.seam.trial('shop'), { ok: false, why: 'budget' })
  await w.host.set({ id: 'shop', manager: null })
  assert.equal(w.host.seam.trial('shop').why, 'manager')
  w.files.limits.load = () => { throw Error('unreadable') }
  assert.equal(w.host.seam.trial('shop').why, 'unreadable')
})

test('an agent with nothing set is as before, and so are Kaby and its own helpers whatever the agents are set to', async () => {
  const w = world()
  assert.equal(await w.call('writer', 'bash', { command: 'ls' }), 'ran')
  await w.host.set({ id: 'shop', paused: true, rules: { commands: 'no' } })
  assert.equal(await w.call('chat', 'bash', { command: 'ls' }), 'ran')
  assert.equal(await w.call('plain', 'bash', { command: 'ls' }), 'ran')
  assert.equal(await w.call('line', 'bash', { command: 'ls' }), 'ran')
  assert.deepEqual(w.asked, [])
})

test('whose work it is: the role of a team, what that role starts, the conversation of a connection and what is below it', () => {
  const w = world()
  assert.deepEqual(['chat', 'writer', 'deep', 'plain', 'line', 'below'].map((id) => w.host.agentsOf(id)), [[], ['shop'], ['shop'], [], ['care'], ['care']])
  const teams = [{ id: 'shop', roles: ['lead'] }, { id: 'shop-support', roles: ['lead', 'writer'] }]
  assert.deepEqual(agentsOfName('shop-support-lead', { teams, active: [] }), ['shop-support'])
  assert.deepEqual(agentsOfName('[shop] write the page', { teams, active: [] }), ['shop'])
  assert.deepEqual(agentsOfName('Lead', { teams, active: ['shop', 'shop-support'] }), ['shop', 'shop-support'])
  assert.deepEqual(agentsOfName('writer', { teams, active: ['shop'] }), [])
  assert.deepEqual(agentsOfName('shopping list', { teams, active: ['shop'] }), [])
})

test('a pause stops the work under way, every call after it, and every new start', async () => {
  const w = world()
  const r = await w.host.set({ id: 'shop', paused: true })
  assert.equal(r.ok, true)
  assert.deepEqual(w.stopped.sort(), ['deep', 'writer'], 'never the chat above, nor another agent')
  for (const [id, name] of [['writer', 'read'], ['deep', 'bash'], ['chat', 'subagent']]) { const out = await w.call(id, name, { name: 'shop-writer' }); assert.ok(denied(out) && /paused/.test(out.reason), name) }
  assert.ok(denied(await w.call('chat', 'subagent', { description: 'writer' })))
  assert.ok(denied(await w.call('chat', 'cloud_computer_task', { team: 'Shop', mission: 'x' })))
  assert.equal(await w.call('chat', 'subagent', { description: 'something else' }), 'ran')
  assert.deepEqual([w.host.seam.start('shop'), w.host.seam.start('care'), w.host.seam.start('kaby')], [{ ok: false, why: 'paused' }, { ok: true }, { ok: true }])
  await w.host.set({ id: 'shop', paused: false })
  assert.equal(await w.call('writer', 'bash'), 'ran')
})

test('« pause all » takes every agent; « resume all » leaves the one the person had paused on its own', async () => {
  const w = world()
  await w.host.set({ id: 'care', paused: true })
  let r = await w.host.set({ all: 'pause' })
  assert.deepEqual(Object.keys(r.agents).filter((id) => r.agents[id].paused).sort(), ['care', 'shop'])
  r = await w.host.set({ all: 'resume' })
  assert.deepEqual(Object.keys(r.agents).filter((id) => r.agents[id].paused), ['care'])
})

test('stopping reaches a member of a team, which the controller refuses to cancel', async () => {
  const live = { chat: {}, writer: { parentSession: 'chat' }, deep: { parentSession: 'writer' }, other: {} }
  const list = Object.entries(live).map(([id, header]) => ({ id, header }))
  const cut = []; const asked = []
  const sessions = { list: () => list, get: (id) => list.find((x) => x.id === id) }
  const sc = { cancel: async ({ sessionId }) => { asked.push(sessionId); if (live[sessionId].parentSession) throw new Error('not a chat') } }
  const agent = (id) => ({ cancel: (why) => { cut.push([id, why.kind]) } })
  await stopWorker({ sc, sessions, sessionId: 'writer', agent })
  assert.deepEqual(cut, [['writer', 'user'], ['deep', 'user']])
  await stopWorker({ sc, sessions, sessionId: 'other', agent })
  assert.deepEqual([cut.length, asked], [2, ['writer', 'deep', 'other']], 'a chat is cancelled by the controller only')
  await stopWorker({ sc, sessions, sessionId: 'writer', agent: () => { throw new Error('gone') } })
})

test('a manager: absent is the owner, a name is somebody else, nobody stops the agent until there is one again', async () => {
  const w = world()
  await w.host.set({ id: 'shop', manager: '  Claire   Martin ' })
  assert.equal(w.limits.view().agents.shop.manager, 'Claire Martin')
  assert.equal(await w.call('writer', 'bash'), 'ran')
  await w.host.set({ id: 'shop', manager: null })
  assert.deepEqual(w.host.seam.start('shop'), { ok: false, why: 'manager' })
  assert.match((await w.call('writer', 'read')).reason, /no human manager/)
  assert.ok(w.stopped.includes('writer'), 'what it was doing stops too')
  await w.host.set({ all: 'resume' })
  assert.equal(w.host.seam.start('shop').ok, false, '« start all again » does not stand for a person')
  for (const manager of ['', 3, {}]) assert.equal((await w.host.set({ id: 'shop', manager })).ok, false)
  await w.host.set({ id: 'shop', manager: 'owner' })
  assert.equal('manager' in (w.limits.view().agents.shop ?? {}), false)
  assert.equal(await w.call('writer', 'bash'), 'ran')
})

test('a deleted agent leaves only a pause behind: the next one of that name inherits no rule and no budget', async () => {
  const w = world()
  await w.host.set({ id: 'shop', budget: { usd: 5, then: 'ask' }, rules: { pay: 'no' }, manager: 'Ana' })
  assert.equal(w.host.seam.gone('shop'), true)
  const l = w.limits.view().agents.shop
  assert.deepEqual([l.budget, l.rules, l.manager, l.paused.born], [undefined, undefined, undefined, true])
  assert.deepEqual(w.host.seam.start('shop'), { ok: false, why: 'paused' })
  for (const id of ['never-set', '', null]) assert.equal(w.host.seam.gone(id), false)
})

test('an agent made in a chat is born paused, and nothing already set is moved', async () => {
  const w = world()
  assert.equal(w.host.seam.born('care'), true)
  assert.deepEqual(w.host.seam.start('care'), { ok: false, why: 'paused' })
  await w.host.set({ id: 'shop', budget: { usd: 5, then: 'ask' } })
  for (const id of ['shop', 'care', '', '__proto__', null]) assert.equal(w.host.seam.born(id), false)
  assert.equal(w.host.seam.start('shop').ok, true)
  await w.host.set({ all: 'pause' })
  const r = await w.host.set({ all: 'resume' })
  assert.deepEqual(Object.keys(r.agents).filter((id) => r.agents[id].paused), ['care'])
})

test('a rule: no refuses, ask waits for the person, and only that kind of action', async () => {
  const w = world({ answer: 'rejected' })
  await w.host.set({ id: 'shop', rules: { send: 'ask', commands: 'no', files: 'yes' } })
  assert.match((await w.call('writer', 'bash', { command: 'curl' })).reason, /does not let Shop run a command/)
  assert.equal(await w.call('writer', 'write', { file_path: 'a' }), 'ran')
  const out = await w.call('writer', 'mcp__gmail__send_email', { to: 'a@b.c' })
  assert.ok(denied(out))
  assert.deepEqual([w.asked.length, w.asked[0].agent, w.asked[0].turn, w.asked[0].text.fr], [1, 'Shop', true, 'Shop veut envoyer ou publier quelque chose : mcp__gmail__send_email'])
  assert.equal(await w.call('writer', 'mcp__gmail__list_emails'), 'ran')
  assert.equal(await w.call('writer', 'connections_execute', { tool_slug: 'GMAIL_SEND_EMAIL' }), 'ran', 'the next gate asks for this one: never two questions')
  assert.equal(w.asked.length, 1)
  await w.host.set({ id: 'shop', rules: { send: 'no' } })
  assert.ok(denied(await w.call('writer', 'connections_execute', { tool_slug: 'GMAIL_SEND_EMAIL' })))
})

test('« until this work ends » lasts one turn, for that rule and that session', async () => {
  const w = world({ answer: 'allowed_turn' })
  await w.host.set({ id: 'shop', rules: { commands: 'ask', files: 'ask' } })
  assert.equal(await w.call('writer', 'bash'), 'ran'); assert.equal(await w.call('writer', 'bash'), 'ran')
  assert.equal(w.asked.length, 1)
  await w.call('writer', 'write'); await w.call('deep', 'bash')
  assert.equal(w.asked.length, 3)
  w.host.event({ id: 'writer' }, { type: 'turn/end' })
  await w.call('writer', 'bash')
  assert.equal(w.asked.length, 4)
})

test('paused while the question waited: the yes does not start it', async () => {
  const w = world({ answer: async () => { await w.host.set({ id: 'shop', paused: true }); return 'allowed' } })
  await w.host.set({ id: 'shop', rules: { commands: 'ask' } })
  assert.match((await w.call('writer', 'bash')).reason, /paused/)
})

test('in a chat with the engine’s own cards: one card, and a later refusal wins', async () => {
  const w = world({ policy: 'ask' })
  await w.host.set({ id: 'shop', rules: { commands: 'ask' } })
  const out = await w.call('writer', 'bash')
  assert.equal(out.kind, 'ask'); assert.equal(out.displayReason.en, 'Shop wants to run a command: bash')
  const deny = { kind: 'deny', reason: 'later' }; const ask = { kind: 'ask', reason: 'later' }
  assert.equal(await w.call('writer', 'bash', {}, async () => deny), deny)
  assert.equal(await w.call('writer', 'bash', {}, async () => ask), ask)
  assert.deepEqual(w.asked, [])
})

test('the budget: counted per month, stops at the amount, and a new month starts from zero', async () => {
  const w = world()
  await w.host.set({ id: 'shop', budget: { usd: 2, then: 'stop' } })
  w.spend('writer'); assert.equal(await w.call('writer', 'bash'), 'ran')
  w.spend('deep'); w.spend('chat', 50)
  const v = w.host.view().agents.shop
  assert.deepEqual([v.spent.usd, v.spent.tokens, v.over], [2, 30, true])
  assert.match((await w.call('writer', 'read')).reason, /budget/)
  assert.ok(denied(await w.call('chat', 'subagent', { name: 'shop-writer' })))
  assert.deepEqual(w.host.seam.start('shop'), { ok: false, why: 'budget' })
  w.clock.now = Date.UTC(2027, 0, 2, 12)
  assert.equal(await w.call('writer', 'bash'), 'ran')
  // Kept on disk: a restart does not forget what was spent.
  w.spend('writer', 2)
  const again = createAgentLimits({ files: w.files, now: () => w.clock.now })
  assert.equal(again.check(['shop']).why, 'budget')
})

test('a budget that asks: one yes gives a quarter more, then it asks again; a price nobody knows is counted apart', async () => {
  const w = world()
  await w.host.set({ id: 'shop', budget: { usd: 4, then: 'ask' } })
  w.spend('writer', 5)
  assert.equal(await w.call('writer', 'read'), 'ran')
  assert.equal(await w.call('writer', 'read'), 'ran')
  assert.equal(w.asked.length, 1); assert.equal(w.asked[0].turn, false)
  w.spend('writer', 1); await w.call('writer', 'read')
  assert.equal(w.asked.length, 2)
  w.spend('writer', null)
  assert.equal(w.host.view().agents.shop.spent.unpriced, 15)
  // With the engine's card, the yes is known when the call has run.
  const e = world({ policy: 'ask' })
  await e.host.set({ id: 'shop', budget: { usd: 4, then: 'ask' } }); e.spend('writer', 5)
  assert.equal((await e.call('writer', 'read', {}, async () => undefined, 'c9')).kind, 'ask')
  assert.equal((await e.call('writer', 'read', {}, async () => undefined, 'c10')).kind, 'ask')
  e.host.result({ callId: 'c9' })
  assert.equal(await e.call('writer', 'read'), 'ran')
})

test('several agents at once: the strictest answer holds', async () => {
  const w = world()
  w.names.below = 'shop-writer'
  await w.host.set({ id: 'care', rules: { commands: 'ask' } }); await w.host.set({ id: 'shop', rules: { commands: 'no' } })
  assert.match((await w.call('below', 'bash')).reason, /let Shop/)
})

test('a file that cannot be read stops the agents and is never written over; no file is no limit', async () => {
  const w = world()
  await w.host.set({ id: 'shop', rules: { commands: 'no' } })
  writeFileSync(join(w.at, 'agent-limits.json'), '{ "agents": ')
  assert.match((await w.call('writer', 'read')).reason, /cannot be read/)
  assert.equal(await w.call('chat', 'bash'), 'ran')
  assert.deepEqual(await w.host.set({ id: 'shop', paused: false }), { ok: false, error: 'unreadable' })
  assert.equal(readFileSync(join(w.at, 'agent-limits.json'), 'utf8'), '{ "agents": ')
})

test('what the page may send is checked', () => {
  const { limits } = world()
  for (const bad of [null, {}, { id: 'kaby', paused: true }, { id: '../x', paused: true }, { id: 'shop', paused: 'yes' }, { id: 'shop', rules: { all: 'no' } }, { id: 'shop', rules: { send: 'maybe' } }, { id: 'shop', budget: { usd: -1 } }, { id: 'shop', budget: 'x' }]) assert.equal(limits.set(bad).error, 'invalid_request', JSON.stringify(bad))
  assert.deepEqual(normalizeLimit({ rules: { send: 'yes', pay: 'ask', other: 'no' }, budget: { usd: 0 } }), { rules: { pay: 'ask' } })
})

test('the kind of a call', () => {
  const cases = { GMAIL_SEND_EMAIL: 'send', GMAIL_FETCH_EMAILS: null, STRIPE_CREATE_REFUND: 'pay', GITHUB_DELETE_A_REPOSITORY: 'remove', NOTION_CREATE_PAGE: 'change', SLACK_LIST_MESSAGES: null, SHOPIFY_CANCEL_ORDER: 'remove', X_UNKNOWN: 'change' }
  for (const [slug, kind] of Object.entries(cases)) assert.equal(kindOf('connections_execute', { tool_slug: slug }), kind, slug)
  const tools = { bash: 'commands', terminal_send: 'commands', write: 'files', apply_patch: 'files', web_fetch: 'web', 'mcp__playwright-mcp__browser_click': 'web', 'mcp__cua-driver-mcp__click': 'screen', computer_exec: 'machine', cloud_computer_task: 'machine', site_publish: 'send', memory_write: null, subagent: null, mcp__slack__postMessage: 'send' }
  for (const [name, kind] of Object.entries(tools)) assert.equal(kindOf(name, {}), kind, name)
  assert.equal(kindOf('str_replace_editor', { command: 'view' }), null)
  assert.equal(kindOfAction(''), 'change', 'what cannot be told is a change')
  for (const k of KINDS) assert.match(refusal('Shop', k), /^NOT DONE\. .*Do not try another way/)
})

test('an agent has no way to its own limits: the files and the route are behind the approval doors', async () => {
  const gate = approvalDoorGate(); const run = async () => 'ran'
  for (const command of ['cat ~/.dsh/kybernos/agent-limits.json', 'echo {} > ~/.dsh/kybernos/agent-spend.json', 'curl -X POST http://127.0.0.1:3080/kybernos-cloud/agent-limits/set']) assert.equal((await gate({ name: 'bash', arguments: { command } }, run)).kind, 'deny', command)
  assert.equal(await gate({ name: 'bash', arguments: { command: 'cat packages/kybernos-cloud/agent-limits.mjs' } }, run), 'ran')
  const index = readFileSync(new URL('./index.js', import.meta.url), 'utf8')
  const route = index.split('\n').find((l) => l.includes("'/kybernos-cloud/agent-limits/set'"))
  assert.match(route, /strict: true, session: true, body: true/); assert.match(route, /fromAnotherSite\(req\)/)
  assert.match(index, /approvals\(exec, \(\) => limited\(exec, \(\) => machines\.gate\(exec, \(\) => ruled\(exec, \(\) => gate\(exec, next\)\)\)\)\)/)
})

test('in « To approve », the question of a rule names its agent', async () => {
  const asks = createConnectorAsks()
  const held = asks.ask({ sessionId: 'chat', text: { en: 'a', fr: 'b' }, agent: 'Shop', turn: true }); asks.ask({ sessionId: 'chat', text: { en: 'c', fr: 'd' } })
  const [one, two] = connectorsSource(asks).list().items
  assert.deepEqual([one.agent, one.module.en, one.turn, one.session, two.agent, two.module.en], ['Shop', 'AI agents', true, 'chat', undefined, 'Connected apps'])
  connectorsSource(asks).decide({ id: one.id, decision: 'allowed' }); assert.equal(await held, 'allowed'); asks.answer(two.id, 'reject')
})
