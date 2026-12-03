#!/usr/bin/env node
/**
 * The turn-storm breaker of `kybernos-flow`: a session whose turns keep ending in an error is cut, and only that one.
 *
 * Doubles for everything (no engine, no network). An OPTIONAL pass replays the storm against the REAL `ReactLoopInbox` of the installed `dsh-agent-loop`
 * (the class that hands a failed turn's message back to the queue):
 *
 *   node packages/kybernos-flow/test-turn-storm.mjs
 *   node packages/kybernos-flow/test-turn-storm.mjs --engine <…/@deepseek-ai/dsh-agent-loop/lib/index.js>
 *   KYBERNOS_AGENT_LOOP_INDEX=<same path> node packages/kybernos-flow/test-turn-storm.mjs
 *
 * Without `--engine` that pass is announced « not played » (not a failure).
 */
import { existsSync, readFileSync } from 'node:fs'
import { STORM_DEFAULT, STORM_WINDOW_MS, installTurnStormBreaker, stormLimitFromEnv } from './turn-storm-breaker.mjs'
import { apply } from './index.js'

let pass = 0
let fail = 0
const check = (name, ok, detail) => {
  if (ok === true) { pass += 1; console.log('  ✓ ' + name) } else { fail += 1; console.log('  ✗ ' + name + (detail === undefined ? '' : ' — ' + JSON.stringify(detail))) }
}

// ── doubles ──────────────────────────────────────────────────────────────────
const fakeCtx = (agents) => {
  const listeners = {}
  return {
    on (name, fn) { (listeners[name] ??= []).push(fn); return () => {} },
    get (key) { return key === 'agents' ? { get: (id) => agents.get(id) } : undefined },
    inject () {},
    effect () {},
    emit (name, ...args) { for (const f of listeners[name] ?? []) f(...args) },
  }
}
const fakeAgent = (id) => { const calls = { clear: 0 }; return { id, calls, session: { id }, inbox: { hasPending: true, clear () { calls.clear += 1; this.hasPending = false } } } }
const turnEnd = (ctx, id, kind = 'error', message = 'Cannot read properties of undefined (reading \'indexOf\')') =>
  ctx.emit('session/event', { id }, { type: 'turn/end', data: { turn: 1, reason: kind === 'error' ? { kind, error: { message, code: 'UNKNOWN' } } : { kind } } })
const setup = (extra = {}) => {
  const agents = new Map()
  const a = fakeAgent('s1'); const b = fakeAgent('s2')
  agents.set('s1', a); agents.set('s2', b)
  const ctx = fakeCtx(agents)
  const logs = []
  let clock = 1000
  const breaker = installTurnStormBreaker(ctx, { env: extra.env ?? {}, now: () => clock, defer: (fn) => fn(), log: (m) => logs.push(m) })
  return { ctx, a, b, logs, breaker, tick: (ms) => { clock += ms } }
}

// ═══ the limit ═══
console.log('\n── the limit ──')
check('default is 6', STORM_DEFAULT === 6 && stormLimitFromEnv({}) === 6)
check('« 3 » is 3', stormLimitFromEnv({ KYBERNOS_TURN_STORM_MAX: '3' }) === 3)
check('« 0 », a negative and a word switch it off', stormLimitFromEnv({ KYBERNOS_TURN_STORM_MAX: '0' }) === 0 && stormLimitFromEnv({ KYBERNOS_TURN_STORM_MAX: '-4' }) === 0 && stormLimitFromEnv({ KYBERNOS_TURN_STORM_MAX: 'lots' }) === 0)

// ═══ the breaker ═══
console.log('\n── the breaker ──')
{
  const { ctx, a, b, logs, breaker } = setup()
  for (let i = 0; i < 5; i++) turnEnd(ctx, 's1')
  check('five failed turns in a row: nothing is cut yet', a.calls.clear === 0 && breaker.cuts() === 0 && breaker.failures('s1') === 5)
  turnEnd(ctx, 's1')
  check('the sixth clears the queue of that session, once', a.calls.clear === 1 && breaker.cuts() === 1, a.calls)
  check('and says so, with the session and the last error', logs.length === 1 && logs[0].includes('s1') && logs[0].includes('indexOf'), logs)
  check('the count starts again after a cut', breaker.failures('s1') === 0)
  check('another session is not touched', b.calls.clear === 0 && breaker.failures('s2') === 0)
}
{
  const { ctx, a, tick } = setup()
  for (let i = 0; i < 20; i++) { turnEnd(ctx, 's1'); tick(STORM_WINDOW_MS / 2 + 1) }
  check('failures spread over time (one every 15 s) are not a storm', a.calls.clear === 0, a.calls)
}
{
  const { ctx, a, breaker } = setup()
  for (let i = 0; i < 5; i++) turnEnd(ctx, 's1')
  turnEnd(ctx, 's1', 'completed')
  for (let i = 0; i < 5; i++) turnEnd(ctx, 's1')
  check('a turn that ends well resets the count', a.calls.clear === 0 && breaker.failures('s1') === 5)
  turnEnd(ctx, 's1', 'max-tokens')
  check('so does a turn cut by the output limit', breaker.failures('s1') === 0)
}
{
  const { ctx, a } = setup({ env: { KYBERNOS_TURN_STORM_MAX: '0' } })
  for (let i = 0; i < 50; i++) turnEnd(ctx, 's1')
  check('switched off by the environment: nothing is ever cut', a.calls.clear === 0)
}
{
  const { ctx, a } = setup({ env: { KYBERNOS_TURN_STORM_MAX: '2' } })
  turnEnd(ctx, 's1'); turnEnd(ctx, 's1')
  check('a lower limit from the environment is honoured', a.calls.clear === 1)
}
{
  const agents = new Map([['s1', { id: 's1', inbox: {} }]])
  const ctx = fakeCtx(agents)
  const logs = []
  installTurnStormBreaker(ctx, { env: { KYBERNOS_TURN_STORM_MAX: '1' }, defer: (fn) => fn(), log: (m) => logs.push(m) })
  let threw = false
  try { turnEnd(ctx, 's1'); turnEnd(ctx, 'unknown-session'); ctx.emit('session/event', null, { type: 'turn/end' }); ctx.emit('session/event', { id: 's1' }, null) } catch (e) { threw = true }
  check('an agent whose queue cannot be cleared, an unknown session, garbage: logged, never thrown', threw === false && logs.length >= 1, logs)
  const bad = { id: 's9', inbox: { clear () { throw new Error('persistence refused') } } }
  const ctx2 = fakeCtx(new Map([['s9', bad]]))
  const logs2 = []
  installTurnStormBreaker(ctx2, { env: { KYBERNOS_TURN_STORM_MAX: '1' }, defer: (fn) => fn(), log: (m) => logs2.push(m) })
  let threw2 = false
  try { turnEnd(ctx2, 's9') } catch (e) { threw2 = true }
  check('a clear that throws is reported, not thrown into the loop', threw2 === false && logs2.some((m) => m.includes('persistence refused')), logs2)
}
{
  const ctx = fakeCtx(new Map())
  installTurnStormBreaker(ctx, { env: {}, defer: (fn) => fn(), log: () => {} })
  let threw = false
  try { ctx.emit('agent/disposed', { agent: null }); ctx.emit('agent/disposed', { agent: { session: { id: 'x' } } }) } catch (e) { threw = true }
  check('a disposed agent is forgotten, a broken payload is ignored', threw === false)
}

// ═══ mounted by the bundle ═══
console.log('\n── mounted by kybernos-flow ──')
{
  const agents = new Map()
  const a = fakeAgent('s1'); agents.set('s1', a)
  const ctx = fakeCtx(agents)
  const realLog = console.log
  console.log = () => {}
  const realEnv = process.env.KYBERNOS_TURN_STORM_MAX
  process.env.KYBERNOS_TURN_STORM_MAX = '3'
  try { apply(ctx) } finally { console.log = realLog; if (realEnv === undefined) delete process.env.KYBERNOS_TURN_STORM_MAX; else process.env.KYBERNOS_TURN_STORM_MAX = realEnv }
  console.log = () => {}
  process.env.KYBERNOS_TURN_STORM_MAX = '3'
  try { for (let i = 0; i < 3; i++) turnEnd(ctx, 's1') } finally { console.log = realLog; if (realEnv === undefined) delete process.env.KYBERNOS_TURN_STORM_MAX; else process.env.KYBERNOS_TURN_STORM_MAX = realEnv }
  await new Promise((resolve) => setImmediate(resolve))
  check('the bundle installs the breaker: three failed turns clear the queue (real setImmediate)', a.calls.clear === 1, a.calls)
}

// ═══ against the real inbox of the engine (optional) ═══
console.log('\n── against the real ReactLoopInbox ──')
const engine = (() => { const i = process.argv.indexOf('--engine'); return i >= 0 ? process.argv[i + 1] : process.env.KYBERNOS_AGENT_LOOP_INDEX })()
if (engine === undefined || !existsSync(engine)) {
  console.log('  · not played — pass --engine <…/dsh-agent-loop/lib/index.js> (or KYBERNOS_AGENT_LOOP_INDEX)')
} else {
  const source = readFileSync(engine, 'utf8')
  const start = source.indexOf('//#region lib/types/inbox.js')
  const end = source.indexOf('//#endregion', start)
  check('the inbox region of the package is found', start >= 0 && end > start)
  const chain = new Proxy(function () {}, { get: () => chain, apply: () => chain })
  const { ReactLoopInbox, inboxProjectionDefinition } = new Function('z$1', source.slice(start, end) + '\nreturn { ReactLoopInbox, inboxProjectionDefinition }')(chain)
  const build = () => {
    let state = inboxProjectionDefinition.init()
    let seq = 0
    const session = { id: 's-real', append (type, data) { const ev = { type, data, seq: (seq += 1) }; state = inboxProjectionDefinition.apply(state, ev); return ev } }
    // dsh-agent-loop 0.2.3-alpha.3: the first argument is the reader of the projection (older builds took `{ stateOf }`); both are given.
    const reader = () => state
    reader.stateOf = reader
    const inbox = new ReactLoopInbox(reader, session, { emit: () => {} })
    inbox.testSession = session
    return inbox
  }
  const reminder = Object.freeze({ id: 'reminder-1', role: 'user', content: [{ type: 'text', text: '[SCHEDULE REMINDER BATCH]' }], source: { kind: 'user' } })
  // What the pilot does for a turn that fails before its first step: claim the message, give it back, and look at the queue again.
  let turnNo = 0
  const failTurn = (inbox) => {
    turnNo += 1
    inbox.claim('next-turn', turnNo)
    inbox.returnClaims()
    inbox.testSession.append('turn/end', { turn: turnNo, reason: { kind: 'error', error: { message: 'boom', code: 'UNKNOWN' } } })   // the loop settles the claim here
    return inbox.hasPending
  }

  const bare = build()
  bare.append('next-turn', reminder)
  let again = 0
  for (let i = 0; i < 50; i++) if (failTurn(bare) === true) again += 1
  check('without the breaker the real inbox hands the message back every time (the storm)', again === 50, again)

  const guarded = build()
  guarded.append('next-turn', reminder)
  const session = { id: 's-real' }
  const agents = new Map([['s-real', { id: 's-real', session, inbox: guarded }]])
  const ctx = fakeCtx(agents)
  installTurnStormBreaker(ctx, { env: { KYBERNOS_TURN_STORM_MAX: '6' }, defer: (fn) => fn(), log: () => {} })
  let turns = 0
  for (; turns < 50; turns++) {
    const pending = failTurn(guarded)            // the loop gives the claim back, THEN writes turn/end
    turnEnd(ctx, 's-real')
    if (guarded.hasPending !== true) break        // the pilot looks at the queue: nothing, it goes idle
    if (pending !== true) break
  }
  check('with the breaker the real loop stops after the sixth failed turn', turns === 5, turns)
  check('the queue is empty, and a later failed turn does not get the message back', guarded.hasPending === false && failTurn(guarded) === false)
  // The order of production: the cut runs AFTER the loop's `finally`, so the pilot has already claimed the message again for the next turn when the queue is cleared.
  {
    const late = build()
    late.append('next-turn', reminder)
    const lateAgents = new Map([['s-late', { id: 's-late', session: { id: 's-late' }, inbox: late }]])
    const lateCtx = fakeCtx(lateAgents)
    const waiting = []
    installTurnStormBreaker(lateCtx, { env: { KYBERNOS_TURN_STORM_MAX: '2' }, defer: (fn) => waiting.push(fn), log: () => {} })
    failTurn(late); lateCtx.emit('session/event', { id: 's-late' }, { type: 'turn/end', data: { reason: { kind: 'error' } } })
    late.claim('next-turn', 98)                    // the pilot's next turn claims it again at once
    failTurn(late); lateCtx.emit('session/event', { id: 's-late' }, { type: 'turn/end', data: { reason: { kind: 'error' } } })
    late.claim('next-turn', 99)                    // and once more, before the deferred cut runs
    for (const fn of waiting) fn()                 // the cut: clear while a claim is in flight
    late.returnClaims()                            // that turn fails before its first step too
    late.testSession.append('turn/end', { turn: 99, reason: { kind: 'error', error: { message: 'boom' } } })
    check('real loop, cut after the pilot re-claimed: the failed turn does not get its message back', late.hasPending === false, late.nextTurn.length)
  }
  guarded.append('next-turn', Object.freeze({ id: 'person-1', role: 'user', content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } }))
  check('the session still takes new messages after a cut', guarded.hasPending === true && guarded.nextTurn.length === 1)
}

console.log('\n' + (fail === 0 ? '✓' : '✗') + ' turn-storm breaker — ' + pass + ' checks, ' + fail + ' failure(s)')
process.exit(fail === 0 ? 0 : 1)
