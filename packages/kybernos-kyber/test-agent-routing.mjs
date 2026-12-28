// Replacement model and team coordinator at the Kybernos Connect runtime.
// node packages/kybernos-kyber/test-agent-routing.mjs
import assert from 'node:assert/strict'
import { coordinatorRoleOf, fallbackRouteOf, roleRoute } from './agent-routing.mjs'
import { agentOf } from './local-agents.mjs'
import { runTurn } from './local-turns.mjs'

const seam = Symbol.for('kybernos.agentTeams')
const limits = Symbol.for('kybernos.agentLimits')
const TEAMS = {
  solo: {
    id: 'solo', name: 'Solo', skills: [], stages: [], coordinator: '',
    roles: [{ id: 'only', kind: 'writer', provider: 'p1', model: 'm1', fallback: 'p2/m2', fallbackReasoningEffort: 'high', prompt: 'You write.' }],
  },
  coord: {
    id: 'coord', name: 'Coord', skills: [], stages: [], coordinator: 'writer',
    roles: [
      { id: 'boss', kind: 'lead', provider: 'p1', model: 'm1', prompt: 'You decide.' },
      { id: 'writer', kind: 'writer', provider: 'p2', model: 'm2', fallback: 'p3/m3', prompt: 'You write the draft.' },
    ],
  },
  plain: {
    id: 'plain', name: 'Plain', skills: [], stages: [], coordinator: '',
    roles: [{ id: 'one', kind: 'writer', provider: 'p1', model: 'm1' }, { id: 'two', kind: 'reviewer', provider: 'p2', model: 'm2' }],
  },
}
globalThis[seam] = { version: 1, list: () => Object.values(TEAMS).map((t) => ({ id: t.id, name: t.name, members: t.roles.length })), resolve: (id) => TEAMS[id] ?? null }

try {
  // ── pure route / coordinator rules ─────────────────────────────────────────
  assert.deepEqual(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: 'p2/m2', fallbackReasoningEffort: 'high' }), { provider: 'p2', model: 'm2', reasoningEffort: 'high' })
  assert.deepEqual(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: 'm2' }), { provider: 'p1', model: 'm2' })
  assert.equal(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: 'm1' }), null, 'a bare fallback on the primary model is not a replacement')
  assert.equal(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: 'p1/m1' }), null, 'the same route is never its own replacement')
  assert.equal(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: 'bad model' }), null)
  assert.equal(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: '' }), null)
  assert.equal(fallbackRouteOf({ provider: 'p1', model: 'm1', fallback: '/m2' }), null)
  assert.deepEqual(roleRoute({ provider: 'p1', model: 'm1' }), { provider: 'p1', model: 'm1' })
  assert.equal(roleRoute({ provider: 'p1', model: '' }), null)

  const roles = [{ id: 'boss', kind: 'lead' }, { id: 'writer', kind: 'writer' }, { id: 'checker', kind: 'reviewer' }]
  assert.equal(coordinatorRoleOf({ coordinator: 'writer', roles }).id, 'writer', 'the chosen member coordinates')
  assert.equal(coordinatorRoleOf({ coordinator: 'gone', roles }).id, 'boss', 'a removed coordinator falls back to the lead role')
  assert.equal(coordinatorRoleOf({ roles }).id, 'boss', 'the lead role coordinates when none is chosen')
  assert.equal(coordinatorRoleOf({ roles: [{ id: 'only', kind: 'writer' }] }).id, 'only', 'a solo agent is its own role')
  assert.equal(coordinatorRoleOf({ roles: [{ id: 'one' }, { id: 'two' }] }), null, 'a multi-role team without coordinator or lead keeps the chat agent leading')
  console.log('ok - fallback and coordinator selection rules')

  // ── agent identity / instructions ──────────────────────────────────────────
  {
    const solo = agentOf('solo')
    assert.deepEqual(solo.route, { provider: 'p1', model: 'm1' })
    assert.deepEqual(solo.fallbackRoute, { provider: 'p2', model: 'm2', reasoningEffort: 'high' })
    assert.equal(solo.coordinator, 'only')

    const coord = agentOf('coord')
    assert.deepEqual(coord.route, { provider: 'p2', model: 'm2' }, 'the chosen coordinator runs on its own model')
    assert.deepEqual(coord.fallbackRoute, { provider: 'p3', model: 'm3' })
    assert.equal(coord.coordinator, 'writer')
    assert.match(coord.text, /You write the draft\./)
    assert.match(coord.text, /writer as its coordinator/)
    assert.match(coord.text, /never start yourself as a member/)
    assert.match(coord.text, /- boss/, 'other roles stay startable')
    assert.doesNotMatch(coord.text, /- writer/, 'the coordinator is never one of its own members: no cycle')

    const gone = agentOf('missing')
    assert.equal(gone.gone, true)
    assert.equal(gone.fallbackRoute, null)
    assert.equal(gone.coordinator, '')
    const plain = agentOf('plain')
    assert.equal(plain.route, null, 'a multi-role team with no coordinator stays on the chat default')
    assert.equal(plain.coordinator, '')
    assert.match(plain.text, /- one/)
    assert.match(plain.text, /- two/)
  }
  console.log('ok - coordinator identity, instructions and no self-spawn')

  // ── runtime turn ──────────────────────────────────────────────────────────
  const answerEvent = (text) => ({ type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } })
  const failEvent = (code = 'server') => ({ type: 'llm/retry', data: { failure: { code } } })
  const say = (k, v) => k + (v === undefined ? '' : ':' + JSON.stringify(v))
  let clock = 0
  const harness = ({ agent, allowModel = () => true, onPrompt = () => {}, promptOk = () => true }) => {
    let events = []
    let promptNo = 0
    const state = { prompts: [], modelCalls: [], sent: [], session: { sid: null, route: null } }
    const session = {
      get: () => state.session.sid,
      set: (id) => { state.session.sid = id },
      route: () => state.session.route,
      routed: (r) => { state.session.route = r },
    }
    const facade = {
      create: async () => 's1',
      exists: async () => true,
      askFirst: () => ({ ok: true }),
      model: async (id, r) => { state.modelCalls.push(`${r.provider}/${r.model}${r.reasoningEffort ? ':' + r.reasoningEffort : ''}`); return allowModel(r) },
      prompt: async (id, text) => { promptNo += 1; state.prompts.push(text); onPrompt(events, promptNo); return promptOk(promptNo) },
      state: async () => ({ running: false, queue: [], pendingInput: [] }),
      events: async () => events.slice(),
    }
    const run = () => runTurn({
      facade: () => facade, agent, session, send: async (t) => { state.sent.push(t) }, say, text: 'Bonjour',
      sleep: async () => {}, now: () => (clock += 60000), pollMs: 1, quietMs: 1, gapMs: 0,
    })
    return { state, run }
  }

  for (const action of [{ type: 'tool/result' }, { type: 'assistant/message', data: { message: { content: [{ type: 'tool_call' }] } } }]) {
    const { state, run } = harness({ agent: agentOf('solo'), onPrompt: ev => ev.push(action, failEvent()) })
    await run()
    assert.equal(state.prompts.length, 1, 'never repeat an action on a second model')
    assert.deepEqual(state.modelCalls, ['p1/m1'])
  }
  {
    const { state, run } = harness({ agent: agentOf('solo'), allowModel: (r) => r.model === 'm2', onPrompt: (ev) => ev.push(answerEvent('Réponse du secours.')) })
    await run()
    assert.deepEqual(state.modelCalls, ['p1/m1', 'p2/m2:high'], 'the refused primary is followed by the replacement once, with its thinking level')
    assert.deepEqual(state.prompts.length, 1)
    assert.deepEqual(state.sent, ['Réponse du secours.'])
    assert.equal(state.session.route, JSON.stringify({ provider: 'p2', model: 'm2', reasoningEffort: 'high' }), 'the replacement route is remembered for the next message')
  }

  {
    const { state, run } = harness({
      agent: agentOf('solo'),
      onPrompt: (ev, n) => { if (n === 1) ev.push(failEvent('server')); else ev.push(answerEvent('Sauvé par le secours.')) },
    })
    await run()
    assert.deepEqual(state.modelCalls, ['p1/m1', 'p2/m2:high'], 'after a model failure the replacement takes over')
    assert.deepEqual(state.prompts.length, 2, 'the request is asked again once on the replacement')
    assert.deepEqual(state.sent, ['Sauvé par le secours.'])
    assert.equal(state.session.route, JSON.stringify({ provider: 'p2', model: 'm2', reasoningEffort: 'high' }))
  }

  {
    const { state, run } = harness({ agent: agentOf('solo'), onPrompt: (ev) => ev.push(failEvent('server')) })
    await run()
    assert.deepEqual(state.modelCalls, ['p1/m1', 'p2/m2:high'])
    assert.deepEqual(state.prompts.length, 2, 'the replacement is tried once, never in a loop')
    assert.deepEqual(state.sent, ['failed:{"why":"model_server"}'])
  }

  {
    const plain = {
      id: 'plain', name: 'Plain', route: { provider: 'p1', model: 'm1' }, fallbackRoute: null, coordinator: '',
    }
    const { state, run } = harness({ agent: plain, onPrompt: (ev) => ev.push(failEvent('server')) })
    await run()
    assert.deepEqual(state.modelCalls, ['p1/m1'], 'no replacement: no second model call')
    assert.deepEqual(state.prompts.length, 1, 'no replacement: no retry')
    assert.deepEqual(state.sent, ['failed:{"why":"model_server"}'])

    const same = agentOf('plain')
    assert.equal(fallbackRouteOf({ ...TEAMS.plain.roles[0], fallback: 'm1' }), null, 'same model as primary is never a replacement')
    const refused = harness({ agent: { ...plain, fallbackRoute: { provider: 'p2', model: 'm2' } }, allowModel: (r) => r.model !== 'm2', onPrompt: (ev) => ev.push(failEvent('server')) })
    await refused.run()
    assert.deepEqual(refused.state.modelCalls, ['p1/m1', 'p2/m2'], 'the engine is still asked; a refused replacement is not used')
    assert.deepEqual(refused.state.prompts.length, 1, 'a refused replacement gets no second prompt')
    assert.deepEqual(refused.state.sent, ['failed:{"why":"model_server"}'])
  }

  {
    const paused = harness({ agent: agentOf('solo') })
    globalThis[limits] = { start: () => ({ ok: false, why: 'paused' }) }
    await paused.run()
    assert.deepEqual([paused.state.modelCalls.length, paused.state.prompts.length], [0, 0], 'a paused agent starts neither the primary nor the replacement')
    assert.deepEqual(paused.state.sent, ['paused:{"name":"Solo"}'])
    delete globalThis[limits]

    let startChecks = 0
    const heldAtStart = harness({ agent: agentOf('solo'), allowModel: (r) => r.model === 'm2', onPrompt: (ev) => ev.push(answerEvent('never')) })
    globalThis[limits] = { start: () => (++startChecks === 1 ? { ok: true } : { ok: false, why: 'budget' }) }
    await heldAtStart.run()
    assert.deepEqual(heldAtStart.state.modelCalls, ['p1/m1'], 'the replacement is not selected when the limits became spent after the refused primary')
    assert.deepEqual(heldAtStart.state.prompts.length, 0)
    assert.deepEqual(heldAtStart.state.sent, ['spent:{"name":"Solo"}'])
    delete globalThis[limits]

    let checks = 0
    const blocked = harness({ agent: agentOf('solo'), onPrompt: (ev) => ev.push(failEvent('server')) })
    globalThis[limits] = { start: () => (++checks === 1 ? { ok: true } : { ok: false, why: 'budget' }) }
    await blocked.run()
    assert.deepEqual(blocked.state.modelCalls, ['p1/m1'], 'the replacement is not tried when the budget becomes spent before the retry')
    assert.deepEqual(blocked.state.prompts.length, 1)
    assert.deepEqual(blocked.state.sent, ['spent:{"name":"Solo"}'])
    delete globalThis[limits]
  }

  console.log('ok - replacement routing, one retry, limit check and refusal')
} finally {
  delete globalThis[seam]
  delete globalThis[limits]
}
console.log('agent routing: all ok')
