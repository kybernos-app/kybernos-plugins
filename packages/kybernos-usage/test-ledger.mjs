// The ledger: deltas, baselines, resets, pruning, summary. Pure, no DSH.
import { emptyLedger, normalise, applyObservation, setBudget, summarize, projectTotals, tokensOf, dayKey, MAX_DAYS, MAX_SESSIONS, MAX_PROJECTS, MAX_PROJECT_MODELS } from './usage-ledger.mjs'

let fail = 0
const ok = (name, cond, detail) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + (detail || ''))); if (!cond) fail++ }
const U = (u, o, cr, cw = 0) => ({ uncachedInputTokens: u, outputTokens: o, cacheReadTokens: cr, cacheWriteTokens: cw })
const T0 = new Date(2026, 9, 12, 9, 0)
const obs = (usage, extra = {}) => ({ sessionId: 's1', provider: 'deepseek', model: 'deepseek-pro', title: 'Note Team', usage, ...extra })

{
  const l = emptyLedger(), prefix = 'w'.repeat(160)
  applyObservation(l, obs(U(1, 0, 0)), T0, () => prefix + '1')
  applyObservation(l, obs(U(2, 0, 0)), T0, () => prefix + '2')
  ok('distinct oversized project IDs cannot merge into a truncated prefix', projectTotals(l, prefix, { now: T0 }).tokens === 0)
}

{ // first sight is a baseline: not dated
  const l = emptyLedger()
  const r = applyObservation(l, obs(U(100, 10, 1000)), T0)
  ok('first sight: ok and changed', r.ok && r.changed && r.baseline === true)
  ok('first sight: goes to before, not to a day', l.before['deepseek/deepseek-pro'].cr === 1000 && Object.keys(l.days).length === 0)
}
{ // deltas land on the day of the observation
  const l = emptyLedger()
  applyObservation(l, obs(U(100, 10, 1000)), T0)
  const r = applyObservation(l, obs(U(150, 30, 1800)), new Date(2026, 9, 12, 10, 0))
  ok('delta computed', r.delta.u === 50 && r.delta.o === 20 && r.delta.cr === 800, JSON.stringify(r.delta))
  ok('delta booked on today', l.days['2026-10-12'].models['deepseek/deepseek-pro'].cr === 800)
  const again = applyObservation(l, obs(U(150, 30, 1800)), new Date(2026, 9, 12, 10, 1))
  ok('same counters again: nothing booked, not changed', again.changed === false && l.days['2026-10-12'].models['deepseek/deepseek-pro'].cr === 800)
}
{ // a counter going down is a new baseline, never a negative
  const l = emptyLedger()
  applyObservation(l, obs(U(100, 10, 1000)), T0)
  applyObservation(l, obs(U(200, 20, 2000)), T0)
  const r = applyObservation(l, obs(U(50, 5, 500)), T0)
  ok('reset: no delta, flagged', r.reset === true && r.delta.u === 0)
  const next = applyObservation(l, obs(U(80, 9, 700)), T0)
  ok('after a reset the new baseline counts', next.delta.u === 30 && next.delta.cr === 200, JSON.stringify(next.delta))
  const day = l.days['2026-10-12'].models['deepseek/deepseek-pro']
  ok('no negative anywhere', day.u >= 0 && day.o >= 0 && day.cr >= 0 && day.cw >= 0)
}
{ // model switch inside one session: the delta goes to the model in use
  const l = emptyLedger()
  applyObservation(l, obs(U(0, 0, 0)), T0)
  applyObservation(l, obs(U(10, 1, 0)), T0)
  const l2 = emptyLedger()
  applyObservation(l2, obs(U(10, 1, 0)), T0)
  applyObservation(l2, obs(U(30, 2, 0), { model: 'deepseek-flash' }), T0)
  ok('delta booked on the model in use', l2.days['2026-10-12'].models['deepseek/deepseek-flash'].u === 20)
}
{ // validation
  const l = emptyLedger()
  ok('refuses a missing session', applyObservation(l, { model: 'x', usage: U(1, 1, 1) }, T0).ok === false)
  ok('refuses a missing model', applyObservation(l, { sessionId: 's', usage: U(1, 1, 1) }, T0).ok === false)
  ok('refuses a non-object', applyObservation(l, null, T0).ok === false)
  const r = applyObservation(l, obs({ uncachedInputTokens: -5, outputTokens: 'x', cacheReadTokens: NaN }), T0)
  ok('garbage counters count as zero', r.ok === true && r.changed === false)
  ok('tokensOf clamps', tokensOf({ uncachedInputTokens: 1e15 }).u === 1e12)
}
{ // normalise never throws
  ok('normalise(null)', normalise(null).version === 1)
  ok('normalise(string)', Object.keys(normalise('x').days).length === 0)
  const n = normalise({ days: { 'bad': { models: {} }, '2026-10-01': { models: { 'a/b': { u: 3, o: -1 } } } }, budget: { usd: -4 } })
  ok('normalise keeps good days, drops bad ones, clamps', n.days['2026-10-01'].models['a/b'].u === 3 && n.days['2026-10-01'].models['a/b'].o === 0 && n.days.bad === undefined && n.budget.usd === null)
}
{ // pruning
  const l = emptyLedger()
  l.days['2020-01-01'] = { models: { 'a/b': { u: 1, o: 0, cr: 0, cw: 0 } } }
  applyObservation(l, obs(U(1, 1, 1)), T0)
  ok('old days are dropped', l.days['2020-01-01'] === undefined)
  const l2 = emptyLedger()
  for (let i = 0; i < MAX_SESSIONS + 5; i++) applyObservation(l2, { sessionId: 's' + i, provider: 'p', model: 'm', usage: U(1, 1, 1) }, new Date(T0.getTime() + i * 1000))
  ok('sessions are capped, oldest first', Object.keys(l2.sessions).length === MAX_SESSIONS && l2.sessions.s0 === undefined && l2.sessions['s' + (MAX_SESSIONS + 4)] !== undefined)
}
{ // budget
  const l = emptyLedger()
  ok('budget set', setBudget(l, { usd: 25, alert: false }).ok && l.budget.usd === 25 && l.budget.alert === false)
  ok('budget 0 means none', setBudget(l, { usd: 0 }).ok && l.budget.usd === null)
  ok('budget refuses negatives and strings', setBudget(l, { usd: -1 }).ok === false && setBudget(l, { usd: '5' }).ok === false)
}
{ // project attribution: observed delta of an unchanged owner; never the baseline; POST-supplied ids ignored
  const l = emptyLedger()
  const resolve = () => 'proj-A'
  applyObservation(l, obs(U(100, 10, 1000), { workspaceId: 'forged', projectId: 'forged', workspace: 'forged' }), new Date(2026, 9, 12, 9, 0), resolve)
  ok('project: first sight is only a baseline, no project bucket', l.days['2026-10-12'] === undefined && l.sessions.s1.project === 'proj-A')
  const r = applyObservation(l, obs(U(150, 30, 1800), { workspaceId: 'forged', projectId: 'forged' }), new Date(2026, 9, 12, 10, 0), resolve)
  ok('project: delta after the same owner is attributed', l.days['2026-10-12'].projects['proj-A'].models['deepseek/deepseek-pro'].u === 50 && r.delta.u === 50)
  ok('project: existing day/model totals are unchanged', l.days['2026-10-12'].models['deepseek/deepseek-pro'].u === 50)
  ok('project: forged POST workspace/project ids never reach the ledger', !JSON.stringify(l).includes('forged'))
  const s = summarize(l, { days: 7, now: T0 })
  ok('project: summary shape is preserved', Object.keys(s).sort().join() === 'before,budget,daily,models,period,sessionCount,sessions,since' && Object.keys(s.daily.find((d) => d.day === '2026-10-12')).sort().join() === 'day,models' && s.models['deepseek/deepseek-pro'].u === 50, JSON.stringify(Object.keys(s)))
}
{ // ambiguous ownership: no attribution, and attribution resumes only on a full observed interval afterwards
  const l = emptyLedger()
  let owner = 'proj-A'
  const resolve = () => owner
  const at = (m) => new Date(2026, 9, 12, 9, m)
  applyObservation(l, obs(U(5, 0, 0)), at(0), resolve) // baseline, owner A
  applyObservation(l, obs(U(10, 1, 0)), at(1), resolve) // +5/+1 -> A
  owner = '' // listed in two workspaces, or no owner
  applyObservation(l, obs(U(20, 2, 0)), at(2), resolve) // +10/+1 across ambiguity -> omitted
  owner = 'proj-A'
  applyObservation(l, obs(U(25, 3, 0)), at(3), resolve) // +5/+1, interval spans ambiguity -> omitted
  applyObservation(l, obs(U(35, 5, 0)), at(4), resolve) // +10/+2, stable A -> attributed
  const project = l.days['2026-10-12'].projects['proj-A'].models['deepseek/deepseek-pro']
  ok('ambiguity: ambiguous and recovery intervals are omitted, the rest attributed', project.u === 15 && project.o === 3, JSON.stringify(project))
  ok('ambiguity: global day totals still count every observed delta', l.days['2026-10-12'].models['deepseek/deepseek-pro'].u === 30 && l.days['2026-10-12'].models['deepseek/deepseek-pro'].o === 5)
}
{ // chat moves: moved interval omitted, earlier days stay with the old project, later deltas follow the new one
  const l = emptyLedger()
  let owner = 'proj-A'
  const resolve = () => owner
  const at = (d, h) => new Date(2026, 9, d, h, 0)
  applyObservation(l, obs(U(10, 1, 0)), at(12, 9), resolve) // baseline A
  applyObservation(l, obs(U(20, 2, 0)), at(12, 10), resolve) // +10/+1 -> A on day 12
  owner = 'proj-B'
  applyObservation(l, obs(U(30, 3, 0)), at(13, 9), resolve) // +10/+1 observed across the move -> omitted
  applyObservation(l, obs(U(45, 5, 0)), at(13, 10), resolve) // +15/+2 in B -> B
  ok('move: earlier project total is not rewritten', projectTotals(l, 'proj-A', { days: 2, now: at(13, 12) }).totals.u === 10)
  ok('move: old project has no bucket on the later day', l.days['2026-10-13'].projects['proj-A'] === undefined)
  ok('move: moved interval omitted, later delta attributed to the new project', l.days['2026-10-13'].projects['proj-B'].models['deepseek/deepseek-pro'].u === 15 && l.days['2026-10-13'].projects['proj-B'].models['deepseek/deepseek-pro'].o === 2)
  ok('move: global day totals still count every observed delta', l.days['2026-10-13'].models['deepseek/deepseek-pro'].u === 25 && l.days['2026-10-13'].models['deepseek/deepseek-pro'].o === 3)
  ok('move: exact project helper excludes omitted interval and other project', projectTotals(l, 'proj-B', { days: 2, now: at(13, 12) }).tokens === 17 && projectTotals(l, 'proj-B', { days: 2, now: at(13, 12) }).totals.o === 2)
}
{ // reload: project counters and ownership state survive; an old ledger without project state stays safe
  const l = emptyLedger()
  let owner = 'proj-A'
  const resolve = () => owner
  const at = (h) => new Date(2026, 9, 12, h, 0)
  applyObservation(l, obs(U(10, 1, 0)), at(9), resolve)
  applyObservation(l, obs(U(20, 2, 0)), at(10), resolve) // +10/+1 -> A
  const reloaded = normalise(JSON.parse(JSON.stringify(l)))
  ok('reload: project counters survive', reloaded.days['2026-10-12'].projects['proj-A'].models['deepseek/deepseek-pro'].u === 10 && reloaded.sessions.s1.project === 'proj-A')
  owner = 'proj-B'
  applyObservation(reloaded, obs(U(30, 3, 0)), at(11), resolve) // moved while off -> interval omitted
  ok('reload: a move across a reload is detected and its interval omitted', reloaded.days['2026-10-12'].projects['proj-A'].models['deepseek/deepseek-pro'].u === 10 && reloaded.days['2026-10-12'].projects['proj-B'] === undefined)
  applyObservation(reloaded, obs(U(45, 5, 0)), at(12), resolve) // +15/+2 -> B
  ok('reload: later deltas attribute to the new project', reloaded.days['2026-10-12'].projects['proj-B'].models['deepseek/deepseek-pro'].u === 15)
  const old = { version: 1, days: { '2026-10-12': { models: { 'p/m': { u: 4, o: 0, cr: 0, cw: 0 } } } }, sessions: { s1: { title: 't', key: 'p/m', last: { u: 10, o: 0, cr: 0, cw: 0 }, models: { 'p/m': { u: 10, o: 0, cr: 0, cw: 0 } }, first: '2026-10-12T08:00:00.000Z', seen: '2026-10-12T08:00:00.000Z' } }, before: {}, budget: { usd: null, alert: true } }
  const migrated = normalise(old)
  applyObservation(migrated, obs(U(20, 1, 0)), at(13), () => 'proj-A')
  ok('reload: old ledger has no project state so the first new interval is omitted', migrated.days['2026-10-12'].projects['proj-A'] === undefined)
  applyObservation(migrated, obs(U(30, 2, 0)), at(14), () => 'proj-A')
  ok('reload: then new intervals attribute once the owner is known', migrated.days['2026-10-12'].projects['proj-A'].models['deepseek/deepseek-pro'].u === 10)
  const bad = normalise({ version: 1, days: { '2026-10-12': { models: {}, projects: JSON.parse('{"__proto__":{"models":{"x":{"u":1}}},"p1":{"models":{"m1":{"u":2,"o":-5}}}}') } }, sessions: { s: { title: 't', key: 'm', project: 5, last: { u: 0, o: 0, cr: 0, cw: 0 }, models: {} } }, before: {}, budget: { usd: null, alert: true } })
  ok('normalise: project sections are sanitised and reserved ids dropped', Object.keys(bad.days['2026-10-12'].projects).join() === 'p1' && bad.days['2026-10-12'].projects.p1.models.m1.u === 2 && bad.days['2026-10-12'].projects.p1.models.m1.o === 0 && bad.sessions.s.project === '')
}
{ // exact project totals over a window, per model and overall; pure
  const l = emptyLedger()
  const resolveA = () => 'proj-A'
  const at = (d, h) => new Date(2026, 9, d, h, 0)
  applyObservation(l, obs(U(10, 1, 0), { model: 'm1' }), at(11, 9), resolveA)
  applyObservation(l, obs(U(20, 3, 0), { model: 'm1' }), at(11, 10), resolveA) // +10/+2 m1, day 11
  applyObservation(l, obs(U(40, 6, 0), { model: 'm2' }), at(12, 9), resolveA) // model switch: +20/+3 m2, day 12
  applyObservation(l, obs(U(50, 7, 0), { model: 'm2' }), at(12, 10), resolveA) // +10/+1 m2, day 12
  const before = JSON.stringify(l)
  const all = projectTotals(l, 'proj-A', { days: 30, now: at(12, 12) })
  ok('projectTotals: sums each model and the whole project exactly', all.models['deepseek/m1'].u === 10 && all.models['deepseek/m1'].o === 2 && all.models['deepseek/m2'].u === 30 && all.models['deepseek/m2'].o === 4 && all.totals.u === 40 && all.totals.o === 6 && all.tokens === 46, JSON.stringify(all))
  const oneDay = projectTotals(l, 'proj-A', { days: 1, now: at(12, 12) })
  ok('projectTotals: days window is exact and excludes other days', oneDay.totals.u === 30 && oneDay.models['deepseek/m1'] === undefined)
  ok('projectTotals: pure, never mutates the ledger', JSON.stringify(l) === before)
  ok('projectTotals: unknown project is zero', projectTotals(l, 'nope', { days: 7, now: at(12, 12) }).tokens === 0 && projectTotals(l, 'nope', { days: 7, now: at(12, 12) }).totals.u === 0)
}
{ // bounded per-day project buckets and per-project model buckets
  const l = emptyLedger()
  const at = new Date(2026, 9, 12, 9, 0)
  for (let i = 0; i < MAX_PROJECTS + 3; i++) {
    const sid = 'cap-' + i
    const resolve = () => 'p-' + i
    applyObservation(l, { sessionId: sid, provider: 'x', model: 'm', usage: U(1, 1, 0) }, at, resolve)
    applyObservation(l, { sessionId: sid, provider: 'x', model: 'm', usage: U(2, 2, 0) }, at, resolve)
  }
  ok('bounds: projects per day are capped', Object.keys(l.days['2026-10-12'].projects).length === MAX_PROJECTS)
  const m = emptyLedger()
  const resolveM = () => 'proj-A'
  let u = 0
  for (let i = 0; i < MAX_PROJECT_MODELS + 3; i++) {
    u += 1
    applyObservation(m, { sessionId: 's1', provider: 'p', model: 'model-' + i, usage: U(u, 1, 0) }, at, resolveM)
  }
  ok('bounds: models per project per day are capped', Object.keys(m.days['2026-10-12'].projects['proj-A'].models).length === MAX_PROJECT_MODELS)
}
{ // summary
  const l = emptyLedger()
  applyObservation(l, obs(U(100, 10, 1000)), new Date(2026, 9, 10, 9, 0))
  applyObservation(l, obs(U(200, 20, 3000)), new Date(2026, 9, 10, 9, 5))
  applyObservation(l, obs(U(300, 30, 4000)), new Date(2026, 9, 12, 9, 0))
  const s = summarize(l, { days: 7, now: T0 })
  ok('summary: 7 days, oldest first, ends today', s.daily.length === 7 && s.daily[6].day === '2026-10-12' && s.daily[0].day === '2026-10-06')
  ok('summary: totals by model add the days', s.models['deepseek/deepseek-pro'].u === 200 && s.models['deepseek/deepseek-pro'].cr === 3000, JSON.stringify(s.models))
  ok('summary: session listed with its model tokens', s.sessions.length === 1 && s.sessions[0].title === 'Note Team')
  ok('summary: sessionCount counts the sessions of the period', s.sessionCount === 1, s.sessionCount)
  {
    // the page list is cut at 40, the count is not
    const big = emptyLedger()
    for (let i = 0; i < 55; i++) {
      applyObservation(big, { sessionId: 'c' + i, provider: 'p', model: 'm', usage: U(1, 1, 1) }, new Date(2026, 9, 12, 8, i % 60))
      applyObservation(big, { sessionId: 'c' + i, provider: 'p', model: 'm', usage: U(2, 2, 2) }, new Date(2026, 9, 12, 9, i % 60))
    }
    const b = summarize(big, { days: 7, now: T0 })
    ok('summary: 55 sessions, 40 listed, 55 counted', b.sessions.length === 40 && b.sessionCount === 55, [b.sessions.length, b.sessionCount])
  }
  ok('summary: before kept apart', s.before['deepseek/deepseek-pro'].cr === 1000)
  ok('summary: since = first dated day', s.since === '2026-10-10')
  ok('summary clamps the window', summarize(l, { days: 99999, now: T0 }).daily.length === MAX_DAYS)
  ok('dayKey is local', dayKey(new Date(2026, 0, 5, 23, 59)) === '2026-01-05')
}
process.exit(fail ? 1 : 0)
