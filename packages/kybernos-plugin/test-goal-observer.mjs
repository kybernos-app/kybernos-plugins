// Offline unit test for durable observation goals: mocked home and sources, no real access, no network.
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { createGoalObserver } from './goal-observer.mjs'

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r }); return { promise, resolve } }
const waitFor = async (cond, tries = 400) => {
  for (let i = 0; i < tries; i++) { if (cond()) return; await new Promise(r => setTimeout(r, 0)) }
  throw new Error('waitFor timed out')
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

const home = mkdtempSync(join(tmpdir(), 'kb-goal-observer-'))
try {
  let clock = 1_000_000
  const rows = [
    { id: 's1', name: 'Website', ref: 'web-stream:0', enabled: true, available: true },
    { id: 's2', name: 'Broker temp', ref: 'mqtt:1', enabled: true, available: true },
    { id: 's3', name: 'Gmail', ref: 'app:gmail', enabled: true, available: true },
    { id: 's4', name: 'Hook', ref: 'webhook:h', enabled: true, available: true },
    { id: 's5', name: 'Off', ref: 'web-stream:z', enabled: false, available: true }
  ]
  const responders = new Map()
  const calls = []
  const active = new Map()
  let concurrent = 0
  const signalsSeen = []
  const sources = {
    get (wid) {
      if (wid !== 'w1') return { ok: false, error: 'unknown-workspace' }
      return { ok: true, rev: 0, rows: rows.map(r => ({ ...r })), choices: [] }
    },
    async sample (wid, id, signal) {
      calls.push({ wid, id })
      signalsSeen.push({ id, signal })
      const key = wid + '/' + id
      active.set(key, (active.get(key) || 0) + 1)
      if (active.get(key) > 1) concurrent++
      try {
        const fn = responders.get(id) || (async () => ({ ok: false, error: 'no-event' }))
        return await fn(signal)
      } finally { active.set(key, active.get(key) - 1) }
    }
  }
  const seq = (id, items) => { let i = 0; responders.set(id, async () => items[Math.min(i++, items.length - 1)]) }
  const natives = {}
  let resolveImpl = async (wid, sid) => natives[sid] ? { ...natives[sid] } : null
  const resolveGoal = (wid, sid) => resolveImpl(wid, sid)
  const make = () => createGoalObserver({ home, sources, resolveGoal, now: () => clock })
  const ob = make()
  const get = () => ob.get('w1')
  const upd = (params) => ob.update({ workspaceId: 'w1', rev: get().rev, ...params })
  const goal = (id) => get().goals.find(g => g.id === id)
  const file = join(home, 'kybernos', 'workspace-goals.json')
  const byName = (res, name) => res.goals.find(g => g.name === name)

  // --- Store, validation and defaults -------------------------------------------------------
  const initial = get()
  assert.equal(initial.ok, true); assert.equal(initial.rev, 0); assert.deepEqual(initial.goals, [])
  assert.equal(initial.sources.length, 5); assert.equal(initial.sources[0].kind, 'web-stream')
  assert.equal(ob.get('nope').ok, true); assert.equal(ob.get('nope').rev, 0); assert.equal('sources' in ob.get('nope'), false)
  assert.equal((await ob.update({ workspaceId: 'nope', rev: 0, action: 'create', name: 'X', sourceIds: ['s1'] })).error, 'unknown-workspace')
  assert.equal((await ob.update(null)).error, 'invalid-request')
  assert.equal((await ob.update({ workspaceId: 'w1', rev: 0, action: 'bogus' })).error, 'invalid-request')
  assert.equal((await ob.update({ workspaceId: 'w1', rev: 9, action: 'create', name: 'X', sourceIds: ['s1'] })).error, 'changed')
  const base = { action: 'create', name: 'X', sourceIds: ['s1'] }
  assert.equal((await upd({ ...base, name: '  ' })).error, 'invalid-name')
  assert.equal((await upd({ ...base, name: 'bad\u0001name' })).error, 'invalid-name')
  assert.equal((await upd({ ...base, name: 'n'.repeat(121) })).error, 'invalid-name')
  assert.equal((await upd({ ...base, sourceIds: [] })).error, 'invalid-sources')
  assert.equal((await upd({ ...base, sourceIds: ['s1', 's1'] })).error, 'invalid-sources')
  assert.equal((await upd({ ...base, sourceIds: ['nope'] })).error, 'source-unavailable')
  assert.equal((await upd({ ...base, sourceIds: ['s5'] })).error, 'source-unavailable')
  assert.equal((await upd({ ...base, sourceIds: ['s3'] })).error, 'invalid-source')
  assert.equal((await upd({ ...base, rule: 'weird' })).error, 'invalid-rule')
  assert.equal((await upd({ ...base, rule: 'variation', threshold: -1 })).error, 'invalid-threshold')
  assert.equal((await upd({ ...base, rule: 'trend', threshold: -1 })).error, 'invalid-threshold')
  assert.equal((await upd({ ...base, rule: 'trend', threshold: Infinity })).error, 'invalid-threshold')
  assert.equal((await upd({ ...base, intervalSec: 30 })).error, 'invalid-interval')
  assert.equal((await upd({ ...base, intervalSec: 90000 })).error, 'invalid-interval')
  assert.equal((await upd({ ...base, intervalSec: 60.5 })).error, 'invalid-interval')
  assert.equal((await upd({ ...base, path: 'x'.repeat(201) })).error, 'invalid-path')
  assert.equal(get().goals.length, 0); assert.equal(get().rev, 0)

  // goal A: manual by default, sampled only on demand
  const a1 = await upd({ ...base, name: 'Site change', intervalSec: 60 })
  assert.equal(a1.ok, true); assert.equal(a1.rev, 1)
  const A = a1.goals[0]
  assert.equal(A.mode, 'manual'); assert.equal(A.rule, 'change'); assert.equal(A.threshold, 0); assert.equal(A.path, ''); assert.deepEqual(A.notes, []); assert.deepEqual(A.history, [])
  assert.equal('lastAt' in A, false); assert.equal('error' in A, false)
  assert.equal((await upd({ ...base, name: 'site change' })).error, 'duplicate')
  assert.equal(statSync(file).mode & 0o777, 0o600)

  // trend accepts threshold 0; variation does not
  const tr = await upd({ ...base, name: 'Trend zero', rule: 'trend', threshold: 0 })
  assert.equal(tr.ok, true); assert.equal(byName(tr, 'Trend zero').threshold, 0)
  assert.equal((await upd({ ...base, name: 'Var zero', rule: 'variation', threshold: 0 })).error, 'invalid-threshold')

  // --- No implicit starts ---------------------------------------------------------------------
  assert.deepEqual(await ob.tick(), { ok: true, sampled: 0 })
  assert.equal(calls.length, 0)
  assert.equal(goal(A.id).history.length, 0)

  // notes are append-only
  assert.equal((await upd({ action: 'note', id: A.id, text: '   ' })).error, 'invalid-text')
  assert.equal((await upd({ action: 'note', id: A.id, text: 'x'.repeat(1001) })).error, 'invalid-text')
  const n1 = await upd({ action: 'note', id: A.id, text: 'first note' })
  clock += 10
  const n2 = await upd({ action: 'note', id: A.id, text: 'second note' })
  assert.deepEqual(n2.goals.find(g => g.id === A.id).notes, [{ text: 'first note', at: clock - 10 }, { text: 'second note', at: clock }])
  assert.equal(n1.ok, true); assert.equal(n2.rev, n1.rev + 1)

  // --- Manual sample: baseline, per-source hash dedup, A B A allowed ------------------------------
  seq('s1', [{ ok: true, at: clock, untrustedData: 'alpha' }, { ok: true, at: clock, untrustedData: 'alpha' }, { ok: true, at: clock, untrustedData: 'beta' }, { ok: true, at: clock, untrustedData: 'alpha' }, { ok: true, at: clock, untrustedData: 'alpha' }])
  const m1 = await upd({ action: 'sample', id: A.id })
  assert.equal(m1.ok, true); assert.equal(m1.goals.find(g => g.id === A.id).history.length, 1)
  assert.equal(m1.goals.find(g => g.id === A.id).history[0].signal.kind, 'baseline'); assert.equal(m1.goals.find(g => g.id === A.id).history[0].signal.alert, false)
  assert.equal(m1.goals.find(g => g.id === A.id).lastAt, clock); assert.equal('error' in m1.goals.find(g => g.id === A.id), false)
  assert.equal((await upd({ action: 'sample', id: A.id })).goals.find(g => g.id === A.id).history.length, 1) // same text: deduplicated
  const m3 = await upd({ action: 'sample', id: A.id }) // different text
  assert.equal(m3.goals.find(g => g.id === A.id).history.length, 2); assert.equal(m3.goals.find(g => g.id === A.id).history[1].signal.kind, 'change'); assert.equal(m3.goals.find(g => g.id === A.id).history[1].signal.alert, true)
  const m4 = await upd({ action: 'sample', id: A.id }) // A B A: accepted again
  assert.equal(m4.goals.find(g => g.id === A.id).history.length, 3)
  const raw = readFileSync(file, 'utf8')
  assert.equal(raw.includes('alpha'), false); assert.equal(raw.includes('beta'), false) // no raw content stored

  // trend threshold 0 = direction only: kind 'trend' on a non-zero move, never an alert
  seq('s1', [100, 105].map(v => ({ ok: true, at: clock, untrustedData: String(v) })))
  const trendId = byName(get(), 'Trend zero').id
  assert.equal((await upd({ action: 'sample', id: trendId })).ok, true)
  const tz = (await upd({ action: 'sample', id: trendId })).goals.find(g => g.id === trendId)
  assert.equal(tz.history.at(-1).signal.kind, 'trend'); assert.equal(tz.history.at(-1).signal.alert, false); assert.equal(tz.history.at(-1).signal.deltaPct, 5)
  assert.equal('error' in tz, false)

  // explicit path validation: a non-empty path requires a JSON sample carrying that path
  seq('s1', [{ ok: true, at: clock, untrustedData: '100' }, { ok: true, at: clock, untrustedData: 'not json' }, { ok: true, at: clock, untrustedData: '{"value":100}' }, { ok: true, at: clock, untrustedData: '{"value":103}' }])
  const PV = byName(await upd({ action: 'create', name: 'Path rule', sourceIds: ['s1'], rule: 'variation', threshold: 2, path: 'value', intervalSec: 60 }), 'Path rule')
  const pv1 = (await upd({ action: 'sample', id: PV.id })).goals.find(g => g.id === PV.id)
  assert.equal(pv1.history.length, 0); assert.equal(pv1.error, 'path not found')
  const pv1b = (await upd({ action: 'sample', id: PV.id })).goals.find(g => g.id === PV.id)
  assert.equal(pv1b.history.length, 0); assert.equal(pv1b.error, 'path requires JSON')
  const pv2 = (await upd({ action: 'sample', id: PV.id })).goals.find(g => g.id === PV.id)
  assert.equal('error' in pv2, false); assert.equal(pv2.history.at(-1).signal.kind, 'baseline')
  const pv3 = (await upd({ action: 'sample', id: PV.id })).goals.find(g => g.id === PV.id)
  assert.equal(pv3.history.at(-1).signal.kind, 'variation'); assert.equal(pv3.history.at(-1).signal.alert, true); assert.equal(pv3.history.at(-1).signal.deltaPct, 3)

  // --- Linked pair validated on create and edit; standalone goals watch without a native link -----
  assert.equal((await upd({ action: 'create', name: 'Linked dead', sourceIds: ['s1', 's2'], rule: 'variation', threshold: 2, path: 'value', intervalSec: 60, sessionId: 'sess1' })).error, 'goal-inactive')
  natives.sess1 = { id: 'g1', phase: 'active', objective: 'x' }
  assert.equal((await upd({ action: 'create', name: 'Linked bad', sourceIds: ['s1'], sessionId: 'sess1', goalId: 'other' })).error, 'goal-mismatch')
  assert.equal((await upd({ action: 'create', name: 'GoalIdOnly', sourceIds: ['s1'], goalId: 'gx' })).error, 'goal-required')
  const B0 = await upd({ action: 'create', name: 'Temp', sourceIds: ['s1', 's2'], rule: 'variation', threshold: 2, path: 'value', intervalSec: 60, sessionId: 'sess1' })
  const B = B0.goals.find(g => g.name === 'Temp')
  assert.equal(B.mode, 'manual'); assert.equal(B.goalId, 'g1'); assert.equal(B.sessionId, 'sess1')
  // edit validates the linked pair too and leaves the goal untouched on failure
  natives.sess1 = { id: 'g1', phase: 'paused', objective: 'x' }
  const revBeforeBadEdit = get().rev
  assert.equal((await upd({ action: 'edit', id: B.id, threshold: 5 })).error, 'goal-inactive')
  assert.equal(goal(B.id).threshold, 2); assert.equal(get().rev, revBeforeBadEdit)
  assert.equal((await upd({ action: 'edit', id: B.id, sessionId: 'sess_off' })).error, 'goal-inactive')
  assert.equal(goal(B.id).sessionId, 'sess1')
  assert.equal((await upd({ action: 'watch', id: B.id })).error, 'goal-inactive')
  natives.sess1 = { id: 'g1', phase: 'active', objective: 'x' }
  const w1 = await upd({ action: 'watch', id: B.id })
  assert.equal(w1.ok, true)
  const BW = goal(B.id)
  assert.equal(BW.mode, 'watch'); assert.equal(BW.goalId, 'g1')
  const revAfterWatch = w1.rev
  // standalone goals are watchable without native link
  const S0 = await upd({ action: 'create', name: 'Standalone', sourceIds: ['s1'], intervalSec: 3600 })
  const S = byName(S0, 'Standalone')
  const sw = await upd({ action: 'watch', id: S.id })
  assert.equal(sw.ok, true); assert.equal(sw.goals.find(g => g.id === S.id).mode, 'watch'); assert.equal('sessionId' in sw.goals.find(g => g.id === S.id), false)
  assert.equal((await upd({ action: 'pause', id: S.id })).ok, true)
  // paused native cannot watch
  natives.sess1 = { id: 'g1', phase: 'paused', objective: 'x' }
  assert.equal((await upd({ action: 'watch', id: B.id })).error, 'goal-inactive')
  natives.sess1 = { id: 'g1', phase: 'active', objective: 'x' }

  // --- tick samples due watch goals only, never bumps rev -----------------------------------------
  seq('s1', [100, 105, 105, 105].map(v => ({ ok: true, at: 1, untrustedData: JSON.stringify({ value: v }) })))
  seq('s2', [10, 10, 10.1].map(v => ({ ok: true, at: 1, untrustedData: JSON.stringify({ value: v }) })))
  const revBeforeTick = get().rev
  const before = calls.length
  const t1 = await ob.tick()
  assert.equal(t1.ok, true)
  assert.equal(get().rev, revBeforeTick) // tick did not bump rev
  assert.ok(revAfterWatch < revBeforeTick) // user updates did
  assert.equal(goal(B.id).history.length, 2)
  assert.deepEqual(goal(B.id).history.map(h => h.signal.kind), ['baseline', 'baseline'])
  assert.equal(calls.length - before, 2) // only B's two sources
  // interval gate: immediate second tick is cheap and does not write
  const callsAfter = calls.length
  await sleep(15)
  const mtime = statSync(file).mtimeMs
  assert.deepEqual(await ob.tick(), { ok: true, sampled: 0 })
  assert.equal(calls.length, callsAfter); assert.equal(statSync(file).mtimeMs, mtime)
  // stale user rev remains valid across ticks
  const ed = await upd({ action: 'edit', id: B.id, name: 'Temp renamed' })
  assert.equal(ed.ok, true)
  // editing always stops watching: the goal is manual until watch is pressed again
  assert.equal(goal(B.id).mode, 'manual')
  clock += 10_000
  const callsPaused = calls.length
  assert.deepEqual(await ob.tick(), { ok: true, sampled: 0 })
  assert.equal(calls.length, callsPaused)
  assert.equal((await upd({ action: 'watch', id: B.id })).ok, true)
  assert.equal(goal(B.id).mode, 'watch')
  // next interval: s1 +5% alerts, s2 same content deduplicated
  clock += 60_000
  await ob.tick()
  let hB = goal(B.id).history
  assert.equal(hB.length, 3)
  assert.equal(hB[2].sourceId, 's1'); assert.equal(hB[2].signal.kind, 'variation'); assert.equal(hB[2].signal.alert, true); assert.equal(hB[2].signal.deltaPct, 5)
  // next interval: s2 +1% is stable (below 2%), s1 same content deduplicated
  clock += 60_000
  await ob.tick()
  hB = goal(B.id).history
  assert.equal(hB.length, 4)
  assert.equal(hB[3].sourceId, 's2'); assert.equal(hB[3].signal.alert, false); assert.equal(hB[3].signal.kind, 'stable')

  // --- One concurrent sample per workspace/source, even across goals ----------------------------
  const C = byName(await upd({ action: 'create', name: 'Other', sourceIds: ['s1'], rule: 'change', intervalSec: 60, sessionId: 'sess1' }), 'Other')
  assert.equal((await upd({ action: 'watch', id: C.id })).ok, true)
  const gate = deferred(); const release = deferred()
  let s1Slow = 0
  responders.set('s1', async () => { s1Slow++; gate.resolve(); await release.promise; return { ok: true, at: clock, untrustedData: '{"value":200}' } })
  clock += 60_000
  const callsS1 = calls.filter(c => c.id === 's1').length
  const tickSlow = ob.tick()
  await waitFor(() => s1Slow === 1)
  await sleep(10)
  assert.equal(s1Slow, 1); assert.equal(concurrent, 0) // both B and C got the same single sample
  release.resolve()
  await tickSlow
  assert.equal(s1Slow, 1); assert.equal(concurrent, 0)
  assert.equal(calls.filter(c => c.id === 's1').length - callsS1, 1)
  assert.ok(goal(B.id).history.some(h => h.signal.kind === 'variation' && h.signal.value === 200))
  assert.equal(goal(C.id).history.length, 1)

  // --- Late result of a paused goal is dropped, other goals still updated ------------------------
  const g2 = deferred(); const g1w = deferred()
  let slow2 = 0
  responders.set('s1', async () => { slow2++; g1w.resolve(); await g2.promise; return { ok: true, at: clock, untrustedData: '{"value":301}' } })
  responders.set('s2', async () => ({ ok: true, at: clock, untrustedData: '{"value":10.1}' }))
  clock += 60_000
  const beforeC = goal(C.id).history.length
  const beforeB = goal(B.id).history.length
  const tickPause = ob.tick()
  await waitFor(() => slow2 === 1)
  assert.equal((await upd({ action: 'pause', id: C.id })).ok, true)
  assert.equal(goal(C.id).mode, 'paused')
  g2.resolve()
  await tickPause
  assert.equal(goal(C.id).history.length, beforeC) // late result dropped
  assert.equal(goal(C.id).mode, 'paused')
  assert.equal(goal(B.id).history.length, beforeB + 1) // B continued and got the signal
  // paused goal does not sample; manual resumes without sampling; sample only in manual mode
  clock += 60_000; await ob.tick()
  assert.equal(goal(C.id).history.length, beforeC) // paused goal was not sampled (only B was)
  assert.equal(goal(C.id).mode, 'paused')
  const resumed = await upd({ action: 'manual', id: C.id })
  assert.equal(resumed.goals.find(g => g.id === C.id).mode, 'manual')
  let cSampleCalls = 0
  responders.set('s1', async () => { cSampleCalls++; return { ok: true, at: clock, untrustedData: '{"value":302}' } })
  assert.equal((await upd({ action: 'sample', id: C.id })).ok, true)
  assert.equal(cSampleCalls, 1)
  assert.equal((await upd({ action: 'watch', id: C.id })).ok, true)
  assert.equal((await upd({ action: 'pause', id: C.id })).ok, true) // keep the rest of the test quiet

  // --- Native goal rechecked after sampling: inactive means pause, no history kept -----------------
  natives.sess4 = { id: 'g4', phase: 'active', objective: 'z' }
  const R = byName(await upd({ action: 'create', name: 'Recheck', sourceIds: ['s2'], rule: 'change', intervalSec: 60, sessionId: 'sess4' }), 'Recheck')
  assert.equal((await upd({ action: 'watch', id: R.id })).ok, true)
  natives.sess1 = { id: 'g1', phase: 'paused', objective: 'x' } // silence B meanwhile
  let flipArmed = false; let flipCount = 0; let rSamples = 0
  resolveImpl = async (wid, sid) => {
    if (sid === 'sess4' && flipArmed) { flipCount++; return flipCount === 1 ? { id: 'g4', phase: 'active' } : { id: 'g4', phase: 'paused' } }
    return natives[sid] ? { ...natives[sid] } : null
  }
  responders.set('s2', async () => { rSamples++; return { ok: true, at: clock, untrustedData: '{"value":777}' } })
  flipArmed = true
  clock += 60_000; await ob.tick()
  flipArmed = false
  assert.equal(rSamples, 1) // sampled, then the recheck found the goal inactive
  assert.equal(goal(R.id).history.length, 0)
  assert.equal(goal(R.id).mode, 'paused'); assert.equal(goal(R.id).error, 'goal-inactive')

  // --- Source revoked/disabled at sample time fails closed -----------------------------------------
  natives.sess5 = { id: 'g5', phase: 'active', objective: 'w' }
  const F = byName(await upd({ action: 'create', name: 'Off later', sourceIds: ['s2'], rule: 'change', intervalSec: 60, sessionId: 'sess5' }), 'Off later')
  assert.equal((await upd({ action: 'watch', id: F.id })).ok, true)
  const s2row = rows.find(r => r.id === 's2'); s2row.enabled = false
  const s2Before = calls.filter(c => c.id === 's2').length
  clock += 60_000; await ob.tick()
  const FAfter = goal(F.id)
  assert.equal(FAfter.error, 'source-unavailable'); assert.equal(FAfter.history.length, 0); assert.equal(FAfter.mode, 'watch')
  assert.equal(calls.filter(c => c.id === 's2').length, s2Before) // never sampled a revoked source
  s2row.enabled = true
  assert.equal((await upd({ action: 'pause', id: F.id })).ok, true)

  // --- Standalone webhook: stale events ignored; equal time with new content accepted -----------
  const W = byName(await upd({ action: 'create', name: 'Hook', sourceIds: ['s4'], rule: 'change', intervalSec: 60 }), 'Hook')
  assert.equal((await upd({ action: 'watch', id: W.id })).ok, true)
  assert.equal(goal(W.id).mode, 'watch'); assert.equal('sessionId' in goal(W.id), false)
  responders.set('s4', async () => ({ ok: true, at: 5000, untrustedData: 'newest' }))
  clock += 60_000; await ob.tick()
  assert.equal(goal(W.id).history.length, 1); assert.equal(goal(W.id).lastAt, 5000)
  responders.set('s4', async () => ({ ok: true, at: 4000, untrustedData: 'older' }))
  clock += 60_000; await ob.tick()
  assert.equal(goal(W.id).history.length, 1) // stale event dropped
  responders.set('s4', async () => ({ ok: true, at: 5000, untrustedData: 'same-time-new' }))
  clock += 60_000; await ob.tick()
  assert.equal(goal(W.id).history.length, 2); assert.equal(goal(W.id).history[1].signal.kind, 'change')

  // --- Dispose aborts in-flight sampling and refuses further updates ------------------------------
  const gateD = deferred(); const releaseD = deferred()
  let entered = 0; let abortedSignal = false
  responders.set('s4', async (signal) => { entered++; signal.addEventListener('abort', () => { abortedSignal = true }); gateD.resolve(); await releaseD.promise; return { ok: true, at: clock, untrustedData: 'late' } })
  const hW = goal(W.id).history.length
  clock += 60_000
  const tickD = ob.tick()
  await waitFor(() => entered === 1)
  ob.dispose()
  assert.equal(abortedSignal, true)
  assert.equal((await upd({ action: 'note', id: W.id, text: 'x' })).error, 'disposed')
  releaseD.resolve()
  await tickD
  assert.deepEqual(await ob.tick(), { ok: true, sampled: 0 })
  assert.equal(ob.get('w1').goals.find(g => g.id === W.id).history.length, hW) // late result dropped
  assert.equal(ob.analysisInput('w1', 'missing'), null)
  const persisted = ob.get('w1')

  // --- Restart idempotent: goals, notes, history and states survive --------------------------------
  const ob2 = createGoalObserver({ home, sources, resolveGoal: async (wid, sid) => natives[sid] ? { ...natives[sid] } : null, now: () => clock })
  const get2 = () => ob2.get('w1')
  const upd2 = (params) => ob2.update({ workspaceId: 'w1', rev: get2().rev, ...params })
  const goal2 = (id) => get2().goals.find(g => g.id === id)
  assert.deepEqual(get2().goals, persisted.goals)
  const histA = goal2(A.id).history.length
  responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: 'alpha' })) // last content of A before restart
  // A's last content was alpha? it was the 5th manual sample = alpha -> dedup survives restart
  assert.equal((await upd2({ action: 'sample', id: A.id })).goals.find(g => g.id === A.id).history.length, histA)
  responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: 'gamma' }))
  assert.equal((await upd2({ action: 'sample', id: A.id })).goals.find(g => g.id === A.id).history.length, histA + 1)

  // --- Unlink (sessionId null) turns a linked watch into a standalone watch ------------------------
  natives.sess1 = { id: 'g1', phase: 'active', objective: 'x' }
  const L = byName(await upd2({ action: 'create', name: 'Link', sourceIds: ['s1'], rule: 'variation', threshold: 2, path: 'value', intervalSec: 60, sessionId: 'sess1' }), 'Link')
  assert.equal((await upd2({ action: 'watch', id: L.id })).ok, true)
  assert.equal(goal2(L.id).goalId, 'g1')
  const un = await upd2({ action: 'edit', id: L.id, sessionId: null })
  assert.equal(un.ok, true)
  assert.equal('sessionId' in goal2(L.id), false); assert.equal('goalId' in goal2(L.id), false)
  assert.equal(goal2(L.id).mode, 'manual') // edit stopped watching
  assert.equal((await upd2({ action: 'watch', id: L.id })).ok, true) // standalone watch needs no native link
  assert.equal(goal2(L.id).mode, 'watch')
  responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: '{"value":9}' }))
  clock += 60_000; await ob2.tick()
  assert.equal(goal2(L.id).history.length, 1) // ran standalone
  assert.equal((await upd2({ action: 'pause', id: L.id })).ok, true)

  // --- Edit resets state only when rule or path changes -------------------------------------------
  responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: '{"value":1}' }))
  const beforeEdit = goal2(A.id).history.length
  await upd2({ action: 'sample', id: A.id })
  assert.equal(goal2(A.id).history.length, beforeEdit + 1)
  assert.equal((await upd2({ action: 'edit', id: A.id, rule: 'variation', threshold: 5, path: 'value' })).ok, true)
  await upd2({ action: 'sample', id: A.id }) // same text, but rule changed -> fresh baseline
  assert.equal(goal2(A.id).history.at(-1).signal.kind, 'baseline')
  assert.equal(goal2(A.id).history.at(-1).signal.value, 1)

  // --- Note cap ------------------------------------------------------------------------------------
  const nNow = goal2(A.id).notes.length
  for (let i = nNow; i < 200; i++) assert.equal((await upd2({ action: 'note', id: A.id, text: 'n' + i })).ok, true)
  assert.equal((await upd2({ action: 'note', id: A.id, text: 'overflow' })).error, 'note-limit')
  assert.equal(goal2(A.id).notes.length, 200)
  assert.equal(ob2.analysisInput('w1', A.id).id, A.id)
  ob2.dispose()

  // --- Review fixes: lastCheckAt, explicit errors, linked manual checks, non-blocking Pause, -----
  // --- revocation during slow reads, epoch recheck before network, bounded native resolutions ---
  const homeN = mkdtempSync(join(tmpdir(), 'kb-goal-observer-'))
  try {
    let resolve5 = async (wid, sid) => natives[sid] ? { ...natives[sid] } : null
    const ob5 = createGoalObserver({ home: homeN, sources, resolveGoal: (wid, sid) => resolve5(wid, sid), now: () => clock })
    const get5 = () => ob5.get('w1')
    const upd5 = (params) => ob5.update({ workspaceId: 'w1', rev: get5().rev, ...params })
    const goal5 = (id) => get5().goals.find(g => g.id === id)

    // lastCheckAt is exposed for the UI
    const LC = byName(await upd5({ action: 'create', name: 'LC', sourceIds: ['s1'], intervalSec: 60 }), 'LC')
    assert.equal(LC.lastCheckAt, 0)
    responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: 'hello' }))
    const lc1 = await upd5({ action: 'sample', id: LC.id })
    assert.equal(lc1.goals.find(g => g.id === LC.id).lastCheckAt, clock)

    // busy, no-event and truncated sample are reported errors, never silent success
    const ER = byName(await upd5({ action: 'create', name: 'Err', sourceIds: ['s1'], intervalSec: 60 }), 'Err')
    responders.set('s1', async () => ({ ok: false, error: 'busy' }))
    let er = (await upd5({ action: 'sample', id: ER.id })).goals.find(g => g.id === ER.id)
    assert.equal(er.error, 'busy'); assert.equal(er.history.length, 0)
    responders.set('s1', async () => ({ ok: false, error: 'no-event' }))
    er = (await upd5({ action: 'sample', id: ER.id })).goals.find(g => g.id === ER.id)
    assert.equal(er.error, 'no-event'); assert.equal(er.history.length, 0)
    responders.set('s1', async () => ({ ok: true, at: clock, truncated: true, untrustedData: 'partial' }))
    er = (await upd5({ action: 'sample', id: ER.id })).goals.find(g => g.id === ER.id)
    assert.equal(er.error, 'truncated'); assert.equal(er.history.length, 0)
    responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: 'complete' }))
    er = (await upd5({ action: 'sample', id: ER.id })).goals.find(g => g.id === ER.id)
    assert.equal('error' in er, false); assert.equal(er.history.length, 1)

    // linked manual sample: native checked before and after the await
    natives.sess6 = { id: 'g6', phase: 'active', objective: 'm' }
    const ML = byName(await upd5({ action: 'create', name: 'ManLink', sourceIds: ['s1'], sessionId: 'sess6' }), 'ManLink')
    assert.equal(ML.goalId, 'g6'); assert.equal(ML.mode, 'manual')
    natives.sess6 = { id: 'g6', phase: 'paused', objective: 'm' }
    let mlCalls = 0
    responders.set('s1', async () => { mlCalls++; return { ok: true, at: clock, untrustedData: 'v1' } })
    assert.equal((await upd5({ action: 'sample', id: ML.id })).error, 'goal-inactive')
    assert.equal(mlCalls, 0)
    natives.sess6 = { id: 'g6', phase: 'active', objective: 'm' }
    let flip6 = 0
    resolve5 = async (wid, sid) => {
      if (sid === 'sess6') { flip6++; return flip6 === 1 ? { id: 'g6', phase: 'active' } : { id: 'g6', phase: 'paused' } }
      return natives[sid] ? { ...natives[sid] } : null
    }
    assert.equal((await upd5({ action: 'sample', id: ML.id })).error, 'goal-inactive')
    assert.equal(mlCalls, 1) // sampled, but the recheck after the await refused to keep it
    assert.equal(goal5(ML.id).history.length, 0); assert.equal(goal5(ML.id).lastCheckAt, 0)
    resolve5 = async (wid, sid) => natives[sid] ? { ...natives[sid] } : null
    assert.equal((await upd5({ action: 'sample', id: ML.id })).ok, true)
    assert.equal(goal5(ML.id).history.length, 1)

    // Pause is not blocked by an ongoing slow manual sample; its late result is dropped
    const SL = byName(await upd5({ action: 'create', name: 'Slow', sourceIds: ['s2'] }), 'Slow')
    const sEnter = deferred(); const sRelease = deferred()
    responders.set('s2', async () => { sEnter.resolve(); await sRelease.promise; return { ok: true, at: clock, untrustedData: 'late-manual' } })
    const sampleP = upd5({ action: 'sample', id: SL.id })
    await waitFor(() => true)
    await sEnter.promise
    const pauseOk = await Promise.race([upd5({ action: 'pause', id: SL.id }), sleep(500).then(() => null)])
    assert.ok(pauseOk && pauseOk.ok, 'pause must complete while a manual read is in flight')
    assert.equal(goal5(SL.id).mode, 'paused')
    sRelease.resolve()
    const late = await sampleP
    assert.equal(late.ok, false)
    assert.equal(goal5(SL.id).history.length, 0) // late manual result dropped

    // source revoked while another source of the same slow manual sample is still being read
    const MU = byName(await upd5({ action: 'create', name: 'Multi', sourceIds: ['s1', 's2'] }), 'Multi')
    const mEnter = deferred(); const mRelease = deferred()
    responders.set('s1', async () => ({ ok: true, at: clock, untrustedData: 'multi-one' }))
    responders.set('s2', async () => { mEnter.resolve(); await mRelease.promise; return { ok: true, at: clock, untrustedData: 'multi-two' } })
    const multiP = upd5({ action: 'sample', id: MU.id })
    await mEnter.promise
    const s1row = rows.find(r => r.id === 's1'); s1row.enabled = false
    mRelease.resolve()
    const multiRes = await multiP
    assert.equal(multiRes.ok, true)
    const mu = goal5(MU.id)
    assert.equal(mu.error, 'source-unavailable')
    assert.equal(mu.history.length, 1); assert.equal(mu.history[0].sourceId, 's2')
    s1row.enabled = true

    // generation/mode rechecked after awaiting the native validation, before issuing any network read
    natives.sess7 = { id: 'g7', phase: 'active', objective: 'g' }
    const GT = byName(await upd5({ action: 'create', name: 'Gate', sourceIds: ['s2'], sessionId: 'sess7', intervalSec: 60 }), 'Gate')
    assert.equal((await upd5({ action: 'watch', id: GT.id })).ok, true)
    const gEnter = deferred(); const gRelease = deferred()
    resolve5 = async (wid, sid) => {
      if (sid === 'sess7') { gEnter.resolve(); await gRelease.promise; return { id: 'g7', phase: 'active' } }
      return natives[sid] ? { ...natives[sid] } : null
    }
    let gateSamples = 0
    responders.set('s2', async () => { gateSamples++; return { ok: true, at: clock, untrustedData: 'should-not-read' } })
    clock += 60_000
    const tickG = ob5.tick()
    await gEnter.promise
    assert.equal((await upd5({ action: 'pause', id: GT.id })).ok, true) // not blocked by the pending native check
    gRelease.resolve()
    await tickG
    assert.equal(gateSamples, 0) // epoch/mode changed: no network read issued
    assert.equal(goal5(GT.id).history.length, 0); assert.equal(goal5(GT.id).mode, 'paused')

    // bounded concurrent native resolutions
    let parActive = 0; let parMax = 0
    resolve5 = async (wid, sid) => {
      if (sid.startsWith('par')) {
        parActive++; parMax = Math.max(parMax, parActive)
        await sleep(5)
        parActive--
        return { id: 'g-' + sid, phase: 'active' }
      }
      return natives[sid] ? { ...natives[sid] } : null
    }
    responders.set('s4', async () => ({ ok: true, at: 7000, untrustedData: 'parallel' }))
    const parIds = []
    for (let i = 0; i < 9; i++) {
      const p = byName(await upd5({ action: 'create', name: 'Par' + i, sourceIds: ['s4'], sessionId: 'par' + i, intervalSec: 60 }), 'Par' + i)
      assert.equal((await upd5({ action: 'watch', id: p.id })).ok, true)
      parIds.push(p.id)
    }
    parActive = 0; parMax = 0
    const tPar = await ob5.tick()
    assert.equal(tPar.ok, true)
    assert.ok(parMax <= 4 && parMax >= 2, 'native resolutions must be bounded, got ' + parMax)
    for (const pid of parIds) {
      assert.equal(goal5(pid).history.length, 1)
      assert.equal(goal5(pid).lastCheckAt, clock)
    }
    ob5.dispose()
  } finally { rmSync(homeN, { recursive: true, force: true }) }

  // --- Corrupt store fails closed and is never overwritten -----------------------------------------
  const home2 = mkdtempSync(join(tmpdir(), 'kb-goal-observer-'))
  try {
    const f2 = join(home2, 'kybernos', 'workspace-goals.json')
    mkdirSync(dirname(f2), { recursive: true })
    writeFileSync(f2, '{')
    const bad = createGoalObserver({ home: home2, sources, resolveGoal })
    assert.equal(bad.get('w1').ok, false); assert.equal(bad.get('w1').error, 'invalid-store')
    assert.equal((await bad.update({ workspaceId: 'w1', rev: 0, action: 'create', name: 'X', sourceIds: ['s1'] })).error, 'invalid-store')
    assert.equal(readFileSync(f2, 'utf8'), '{')
    const home3 = mkdtempSync(join(tmpdir(), 'kb-goal-observer-'))
    try {
      const fresh = createGoalObserver({ home: home3, sources, resolveGoal })
      assert.deepEqual(fresh.get('w1').goals, []) // absent file at startup is not an error
    } finally { rmSync(home3, { recursive: true, force: true }) }
  } finally { rmSync(home2, { recursive: true, force: true }) }

  console.log('Goal observer: validation, link checks on create/edit/sample, manual/watch/pause, standalone watch, tick rev-safe, dedup A B A, shared sampling, non-blocking pause, revocation before commit, busy/no-event/truncated errors, lastCheckAt, bounded native checks, dispose abort, restart, corrupt store passed')
} finally {
  if (dirname(home) === tmpdir() && home.startsWith(join(tmpdir(), 'kb-goal-observer-'))) rmSync(home, { recursive: true, force: true })
}
