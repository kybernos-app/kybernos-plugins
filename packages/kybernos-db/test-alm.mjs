// The ALM module: put in by name, runs that play nothing twice, reservations between agents, the life of a bug, and the takeover of an older test base.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { ALM_NAMES, almTools } from './agent/alm-tools.mjs'
import { moduleGate, moduleTools } from './agent/module-tools.mjs'
import { makeService } from './agent/service.mjs'
import { claim, installAlm, moveCampaign, openCampaign, recordResult, runProgress, startRun } from './modules/alm.mjs'
import { pathsOf } from './modules/host.mjs'
import { takeOver } from './tools/kpm-to-alm.mjs'

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r }
const T0 = Date.parse('2027-01-05T10:00:00Z')
const HOUR = 3600000

function setup (t, id = 'alm-fixes') {
  const root = mkdtempSync(join(tmpdir(), 'kb-alm-'))
  const service = makeService({ dir: join(root, 'kybernos-db', 'dbs') })
  t.after(() => { service.close(); rmSync(root, { recursive: true, force: true }) })
  const paths = pathsOf(service.dir)
  const put = id === null ? null : ok(installAlm(service, { id, snapshots: paths.snapshots }))
  const db = put === null ? null : service.byId(put.db).db
  const add = (object, values) => ok(db.create(object, values, 'me')).record.id
  return { root, service, paths, db, add }
}
function bench (t) {
  const s = setup(t)
  const { add } = s
  const project = add('project', { title: 'App', code_source: 'local' })
  const version = add('alm_version', { title: '1.0', project })
  const login = add('test_scenario', { title: 'Sign in', project })
  const pay = add('test_scenario', { title: 'Pay', project })
  const cases = [['B', login, 2], ['A', login, 1], ['C', pay, 1]].map(([ref, scenario, position]) => add('test_case', { title: 'Case ' + ref, ref, scenario, position, state: 'ready' }))
  add('test_case', { title: 'Old', ref: 'OLD', scenario: pay, state: 'retired' })
  const plan = add('test_plan', { title: 'All', project, scenarios: [login, pay], cases: [cases[0]] })
  const start = (more = {}, now = T0) => startRun(s.db, { title: 'Run', version, plans: [plan], ...more }, 'me', undefined, now)
  const rows = (run) => Object.fromEntries(s.db.list('test_result').filter((r) => r.values.run === run).map((r) => [r.values.title.slice(-1), r]))
  const say = (run, name, verdict, who = 'Ada', now = Date.now(), more = {}) => recordResult(s.db, { result: rows(run)[name].id, verdict, evidence: 'seen', ...more }, who, 'agent', undefined, now)
  return { ...s, project, version, login, pay, cases, plan, start, rows, say }
}

test('it is offered by name, approved on a card, and put in once with what it needs', async (t) => {
  const { service, paths } = setup(t, null)
  const tools = Object.fromEntries(moduleTools(service, { paths }).map((x) => [x.name, x]))
  const on = { name: 'module_turn', arguments: { id: 'alm-fixes', on: true } }
  assert.match(moduleGate(service, on, paths).displayReason.fr, /Correctifs et livraisons/)
  assert.equal(moduleGate(service, { name: 'module_turn', arguments: { id: 'alm', on: false } }, paths), null)
  assert.equal((await tools.module_turn.execute({ id: 'alm', on: false })).ok, false)
  ok(await tools.module_turn.execute(on.arguments))
  const listed = ok(await tools.module_list.execute({}))
  assert.deepEqual(listed.modules.filter((m) => m.state === 'active').map((m) => m.id).sort(), ['alm', 'alm-fixes', 'core', 'project-tasks', 'projects'])
  assert.deepEqual(listed.available.map((m) => m.id ?? m), ['knowledge', 'notes', 'helpdesk', 'people', 'appointments', 'website', 'forms', 'blog', 'shop', 'inventory', 'purchases', 'manufacturing', 'quality', 'maintenance', 'pos', 'invoicing', 'expenses', 'bank', 'books', 'project-work', 'time', 'leave', 'payroll', 'contracts', 'recruiting', 'discussions', 'calls', 'resources', 'fleet', 'events', 'courses', 'creative', 'products', 'sales', 'properties'])
  assert.deepEqual(ok(installAlm(service, { id: 'alm-fixes', snapshots: paths.snapshots })).installed, [])
  const db = service.byId(listed.db).db
  ok(await tools.module_turn.execute({ id: 'alm', on: false }))
  assert.equal(startRun(db, {}, 'me').code, 'no_module')
  ok(await tools.module_turn.execute(on.arguments))
  assert.equal(db.modules().filter((m) => m.state === 'active').length, 5)
  assert.deepEqual(db.verify().problems, [])
})

test('an outside app needs the first module alone', (t) => {
  const { db } = setup(t, 'alm')
  assert.equal(db.modules().some((m) => m.id === 'alm-fixes'), false)
  assert.equal(openCampaign(db, {}, 'Ada', 'agent').code, 'no_module')
})

const scope = { platform: 'web', environment: 'sandbox', commits: 'app abc\napi def' }
for (const [label, change] of Object.entries({ environment: { environment: 'staging' }, commit: { commits: 'app abc\napi fed' }, missing: { environment: undefined }, legacy: { commits: undefined } })) {
  test('run scope: ' + label, (t) => {
    const b = bench(t)
    const first = ok(b.start(scope))
    ok(b.say(first.run, 'A', 'passed'))
    ok(b.say(first.run, 'B', 'failed'))
    const next = ok(b.start({ ...scope, ...change }))
    assert.deepEqual([next.to_play, next.reused], [3, 0])
    const same = ok(b.start(scope))
    assert.equal(same.reused, 2)
    assert.equal(b.rows(same.run).B.values.reused_from, first.run)
    const fresh = makeService({ dir: b.service.dir })
    try {
      const db = ok(fresh.resolve()).db
      assert.equal(ok(runProgress(db, next.run)).count.not_run, 3)
      assert.deepEqual(db.verify().problems, [])
    } finally { fresh.close() }
  })
}

test('run scope: ignore a historical copy with mismatched origin', (t) => {
  const b = bench(t)
  const first = ok(b.start(scope))
  ok(b.say(first.run, 'A', 'passed'))
  const copy = ok(b.start(scope))
  assert.equal(copy.reused, 1)
  ok(b.db.update('test_run', copy.run, { environment: 'other' }, 'me'))
  assert.equal(ok(b.start({ ...scope, environment: 'other' })).reused, 0)
})

test('evidence: reject empty and invisible verdicts without writing', (t) => {
  const b = bench(t)
  const { run } = ok(b.start(scope))
  const before = b.db.fingerprint()
  for (const verdict of ['passed', 'failed', 'blocked']) {
    for (const evidence of [null, 1, '  ', '\t\n', '\u00a0', '\u200b\ufeff', '\u0000']) {
      assert.equal(b.say(run, 'A', verdict, 'Ada', T0, { evidence }).code, 'evidence')
    }
  }
  assert.equal(b.db.fingerprint(), before)
  assert.equal(b.rows(run).A.values.verdict, 'not_run')
  const evidence = '  vérifié\n✓  '
  ok(b.say(run, 'A', 'passed', 'Ada', T0, { evidence }))
  assert.equal(b.rows(ok(b.start(scope)).run).A.values.evidence, evidence)
})

test('evidence: an invalid latest original prevents fallback to older success', (t) => {
  const b = bench(t)
  const first = ok(b.start(scope))
  ok(b.say(first.run, 'A', 'passed', 'Ada', T0))
  const next = ok(b.start({ ...scope, again: true }))
  ok(b.say(next.run, 'A', 'failed', 'Ada', T0 + HOUR))
  ok(b.db.update('test_result', b.rows(next.run).A.id, { evidence: '  ' }, 'me'))
  assert.equal(ok(b.start(scope)).reused, 0)
  assert.equal(b.rows(next.run).A.values.verdict, 'failed')
  ok(b.db.update('test_result', b.rows(next.run).A.id, { played_at: b.rows(first.run).A.values.played_at }, 'me'))
  assert.equal(ok(b.start(scope)).reused, 0)
  ok(b.say(next.run, 'A', 'failed', 'Ada', T0 + HOUR))
  assert.equal(b.rows(ok(b.start(scope)).run).A.values.verdict, 'failed')
})

test('evidence: a historical empty pass cannot verify a two-case fix', (t) => {
  const b = bench(t)
  const bug = b.add('bug', { title: 'Check both', status: 'to_verify', cases: b.cases.slice(0, 2) })
  const { run } = ok(b.start(scope))
  ok(b.say(run, 'A', 'passed'))
  ok(b.db.update('test_result', b.rows(run).A.id, { evidence: '\t' }, 'me'))
  assert.deepEqual(ok(b.say(run, 'B', 'passed')).verified, [])
  assert.equal(b.db.get('bug', bug).values.status, 'to_verify')
  assert.deepEqual(ok(b.say(run, 'A', 'passed')).verified, [bug])
})

for (const closed of [false, true]) test(`legacy empty pass needs replay without rewriting history (closed: ${closed})`, t => {
  const b = bench(t)
  const { run } = ok(b.start(scope))
  ok(b.say(run, 'A', 'passed'))
  ok(b.say(run, 'B', 'failed'))
  if (closed) ok(b.say(run, 'C', 'blocked'))
  for (const name of ['A', 'B']) ok(b.db.update('test_result', b.rows(run)[name].id, { evidence: '  ' }, 'me'))
  if (!closed) assert.equal(ok(b.say(run, 'C', 'blocked')).finished, false)
  const before = b.db.fingerprint()
  const p = ok(runProgress(b.db, run))
  assert.equal(p.run.status, 'running')
  assert.deepEqual(p.count, { total: 3, passed: 0, failed: 1, blocked: 1, not_run: 1, reused: 0 })
  assert.equal(b.db.fingerprint(), before)
  assert.equal(b.db.get('test_run', run).values.status, closed ? 'done' : 'running')
  assert.equal(ok(claim(b.db, { run, scenario: b.login }, 'Ada', 'agent')).reserved, 1)
  assert.equal(b.say(run, 'A', 'passed', 'Bob').code, 'reserved')
  ok(b.say(run, 'A', 'passed'))
  assert.equal(ok(runProgress(b.db, run)).run.status, 'done')
})

test('run scope: a corrected original supersedes copied evidence', (t) => {
  const b = bench(t)
  const first = ok(b.start(scope))
  ok(b.say(first.run, 'A', 'passed', 'Ada', T0))
  const copy = ok(b.start(scope))
  assert.equal(copy.reused, 1)
  ok(b.say(first.run, 'A', 'failed', 'Ada', T0 + HOUR))
  const row = b.rows(ok(b.start(scope)).run).A.values
  assert.deepEqual([row.verdict, row.reused_from], ['failed', first.run])
  assert.equal(b.rows(copy.run).A.values.verdict, 'passed')
})

test('run scope: another connection blocks the case before the write lock', (t) => {
  const b = bench(t)
  const first = ok(b.start(scope))
  ok(b.say(first.run, 'A', 'passed', 'Ada', T0))
  const retry = ok(b.start({ ...scope, again: true }))
  const other = makeService({ dir: b.service.dir })
  try {
    const paused = Object.create(b.db, { together: { value: fn => {
      ok(recordResult(ok(other.resolve()).db, { result: b.rows(retry.run).A.id, verdict: 'blocked', evidence: 'offline' }, 'Bob', 'agent', undefined, T0 + HOUR))
      return b.db.together(fn)
    } } })
    const next = ok(startRun(paused, { ...scope, title: 'Run', version: b.version, plans: [b.plan] }, 'me'))
    assert.equal(next.reused, 0)
    assert.equal(b.rows(next.run).A.values.verdict, 'not_run')
  } finally { other.close() }
})

test('a run copies each case once, and plays nothing twice in one version', (t) => {
  const b = bench(t)
  assert.equal(startRun(b.db, { title: 'x', version: b.plan, plans: [b.plan] }, 'me').code, 'version')
  const first = ok(b.start())
  assert.deepEqual([first.cases, first.to_play, first.left_out.not_ready], [3, 3, 1])
  assert.equal(b.say(first.run, 'A', 'passed', 'Ada', Date.now(), { evidence: '' }).code, 'evidence')
  ok(b.say(first.run, 'A', 'passed'))
  assert.equal(ok(b.say(first.run, 'B', 'failed')).needs_bug, true)
  assert.equal(ok(b.say(first.run, 'C', 'blocked')).finished, true)
  const second = ok(b.start())
  assert.deepEqual([second.to_play, second.reused], [1, 2], 'only the blocked case is left')
  assert.equal(b.rows(second.run).A.values.reused_from, first.run)
  ok(b.db.update('test_case', b.cases[1], { expected: 'Something else' }, 'me'))
  assert.equal(ok(b.start()).to_play, 2, 'a case that changed is played again')
  assert.equal(ok(b.start({ again: true })).reused, 0, 'the person asked for it')
  assert.equal(ok(b.start({ platform: 'ios' })).reused, 0, 'a result holds for its platform')
  const next = b.add('alm_version', { title: '1.1', project: b.project })
  assert.equal(ok(b.start({ version: next })).reused, 0)
  assert.deepEqual(b.db.verify().problems, [])
})

test('two agents never take the same scenario; a reservation ends', (t) => {
  const b = bench(t)
  const { run } = ok(b.start())
  const take = (who, more = {}, now = T0) => claim(b.db, { run, scenario: b.login, ...more }, who, 'agent', undefined, now)
  assert.equal(ok(take('Ada')).reserved, 2)
  assert.equal(take('Bob').reserved_by, 'Ada')
  assert.equal(b.say(run, 'A', 'passed', 'Bob', T0).code, 'reserved')
  assert.equal(ok(take('Bob', { scenario: b.pay })).reserved, 1)
  assert.deepEqual(runProgress(b.db, run, T0).scenarios.map((s) => s.reserved_by).sort(), ['Ada', 'Bob'])
  ok(take('Bob', {}, T0 + 3 * HOUR))
  ok(take('Bob', { release: true }, T0 + 3 * HOUR))
  ok(take('Ada', {}, T0 + 3 * HOUR))
  assert.equal(take('Ada', { hours: 48 }).code, 'hours')
})

for (const action of ['claim', 'release', 'verdict', 'move']) test('another connection wins before the transaction: ' + action, (t) => {
  const b = bench(t)
  const { run } = ok(b.start())
  const result = b.rows(run).A.id
  const bug = b.add('bug', { title: 'Broken', ref: 'R-1', status: 'open', cases: [b.cases[1]] })
  const target = action === 'move'
    ? { campaign: ok(openCampaign(b.db, { title: 'Fix', version: b.version, bugs: [bug] }, 'Ada', 'agent', undefined, T0)).campaign }
    : { run, scenario: b.login }
  if (!target.campaign) ok(claim(b.db, { ...target, hours: 1 }, 'Ada', 'agent', undefined, T0))
  const now = T0 + 24 * HOUR
  const second = makeService({ dir: b.service.dir })
  let snapshot
  const state = db => ['test_result', 'bug', 'fix_campaign', 'test_run'].map(k => db.list(k))
  const paused = Object.create(b.db, { together: { value: fn => {
    const other = ok(second.resolve()).db
    assert.equal(ok(claim(other, target, 'Bob', 'agent', undefined, now)).reserved, target.campaign ? 1 : 2)
    snapshot = state(other)
    return b.db.together(fn)
  } } })
  try {
    const args = ['Ada', 'agent', undefined, now]
    const reply = action === 'move' ? moveCampaign(paused, { ...target, status: 'stopped' }, ...args)
      : action === 'verdict' ? recordResult(paused, { result, verdict: 'passed', evidence: 'late' }, ...args)
        : claim(paused, { ...target, release: action === 'release' }, ...args)
    assert.equal(reply.code, 'reserved', JSON.stringify(reply))
    assert.ok(snapshot)
    second.close()
    const fresh = makeService({ dir: b.service.dir })
    try {
      const db = ok(fresh.resolve()).db
      assert.deepEqual(state(db), snapshot)
      assert.deepEqual(db.verify().problems, [])
      ok(claim(db, { ...target, release: true }, 'Bob', 'agent', undefined, now))
      ok(claim(db, target, ...args))
      if (!target.campaign) ok(recordResult(db, { result, verdict: 'passed', evidence: 'fresh' }, ...args))
    } finally { fresh.close() }
  } finally { second.close() }
})

for (const [change, code] of [['taken', 'taken'], ['refused', 'decision'], ['waiting', 'decision'], ['verified', 'not_open'], ['external', 'external']]) test('campaign opening checks the latest state: ' + change, (t) => {
  const b = bench(t)
  const [free, contested] = ['Free', 'Contested'].map(title => b.add('bug', { title, ref: title, status: 'open' }))
  const open = (db, bugs, who) => openCampaign(db, { version: b.version, title: who, bugs }, who, 'agent', undefined, T0)
  const state = db => ['project', 'bug', 'fix_campaign'].map(k => db.list(k))
  let saved, winner
  const paused = Object.create(b.db, { together: { value: fn => {
    const second = makeService({ dir: b.service.dir })
    try {
      const db = ok(second.resolve()).db
      if (change === 'taken') winner = ok(open(db, [contested], 'Bob')).campaign
      else if (change === 'external') ok(db.update('project', b.project, { code_source: 'external' }, 'person'))
      else ok(db.update('bug', contested, change === 'verified' ? { status: change } : { decision: change }, 'person'))
      saved = state(db)
    } finally { second.close() }
    return b.db.together(fn)
  } } })
  const reply = open(paused, [free, contested], 'Ada')
  assert.equal(reply.code, code, JSON.stringify(reply))
  if (winner) assert.deepEqual([reply.bug, reply.campaign], [contested, winner])
  const fresh = makeService({ dir: b.service.dir })
  try {
    const db = ok(fresh.resolve()).db
    assert.deepEqual(state(db), saved)
    if (change === 'external') ok(db.update('project', b.project, { code_source: 'local' }, 'person'))
    assert.equal(ok(open(db, [free, free], 'Ada')).bugs, 1)
    assert.equal(db.list('fix_campaign').length, winner ? 2 : 1)
    assert.deepEqual(db.verify().problems, [])
  } finally { fresh.close() }
})

test('a bug follows its campaign and its cases, to the release or back', (t) => {
  const b = bench(t)
  const bug = b.add('bug', { title: 'Broken', ref: 'X-1', status: 'open', cases: [b.cases[0]] })
  const status = () => b.db.get('bug', bug).values.status
  const first = ok(b.start())
  assert.deepEqual(ok(b.say(first.run, 'B', 'failed')).bugs, [bug], 'the failure joins the bug that covers the case')
  ok(b.say(first.run, 'A', 'passed'))
  const open = () => openCampaign(b.db, { title: 'Fixes', version: b.version, bugs: [bug] }, 'Ada', 'agent')
  const { campaign } = ok(open())
  assert.equal(status(), 'in_fix')
  assert.equal(open().code, 'taken')
  const move = (to, more = {}) => moveCampaign(b.db, { campaign, status: to, ...more }, 'Ada', 'agent')
  assert.equal(moveCampaign(b.db, { campaign, status: 'to_verify' }, 'Bob', 'agent').code, 'reserved')
  assert.equal(move('fixed').code, 'fix')
  ok(move('fixed', { fix: 'abc123' }))
  ok(move('to_verify'))
  assert.equal(move('released').code, 'not_verified')
  const second = ok(b.start())
  assert.deepEqual([second.to_play, second.reused], [2, 1], 'the fixed case is played again, the passed one is not')
  assert.deepEqual(ok(b.say(second.run, 'B', 'passed')).verified, [bug])
  ok(move('released'))
  assert.equal(status(), 'released')
  const third = ok(b.start({ again: true }))
  assert.deepEqual(ok(b.say(third.run, 'B', 'failed')).reopened, [bug])
  assert.equal(status(), 'reopened')
  ok(open())
  ok(b.db.update('project', b.project, { code_source: 'external' }, 'me'))
  assert.equal(open().code, 'external')
  assert.deepEqual(b.db.verify().problems, [])
})

test('the tools answer through the agent door, and say why when they refuse', async (t) => {
  const b = bench(t)
  const signer = () => ({ agent: { id: 'main' }, session: 'session-abcdef' })
  const tools = Object.fromEntries(almTools(b.service, { signer }).map((x) => [x.name, x]))
  assert.deepEqual(Object.keys(tools), ALM_NAMES)
  const { run } = ok(await tools.alm_run_start.execute({ title: 'By tool', version: b.version, plans: [b.plan] }))
  ok(await tools.alm_claim.execute({ run, scenario: b.pay }))
  assert.equal(b.rows(run).C.values.claimed_by, 'main (abcdef)')
  ok(await tools.alm_result.execute({ result: b.rows(run).C.id, verdict: 'passed', evidence: 'seen' }))
  assert.equal(ok(await tools.alm_run_progress.execute({ run })).count.passed, 1)
  const refused = await tools.alm_campaign.execute({ title: 'x', version: b.version, bugs: [] })
  assert.equal(refused.error, 'bugs')
  assert.match(tools.alm_campaign.output.render({}, refused)[0].text, /^Not done/)
})

test('derived scenario and case writes respect the caller’s rights and roll back together', async (t) => {
  const { guardDb } = await import('./access/guard.mjs')
  const { db } = setup(t)
  const keys = ['bug', 'test_scenario', 'test_case']
  const counts = () => keys.map(k => db.list(k).length)
  const before = counts()
  for (const [table, level, code] of [['test_scenario', 0, 'forbidden'], ['test_case', 1, 'needs_approval'], ['bug', 0, 'forbidden']]) {
    const limited = guardDb({ db, mine: null, rights: key => ({ see: [2, 2], create: key === table && key !== 'bug' ? [level, level] : [2, 2], edit: key === table ? [level, level] : [2, 2] }) })
    const result = limited.create('bug', { title: 'Denied side effect' }, 'Ada')
    assert.equal(result.code, code)
    assert.deepEqual(counts(), before)
  }
})

test('a bug always has a linked scenario: created on first write, never duplicated', (t) => {
  const s = setup(t)
  const project = s.add('project', { title: 'App', code_source: 'local' })
  const created = ok(s.db.create('bug', { title: 'Checkout crashes', project, status: 'open' }, 'Ada'))
  const bugId = created.record.id
  assert.equal(created.record.values.cases.length, 1, 'the created bug comes back with its linked case')
  const [caseId] = created.record.values.cases
  const testCase = s.db.get('test_case', caseId)
  const scenario = s.db.get('test_scenario', testCase.values.scenario)
  assert.deepEqual([testCase.values.title, testCase.values.state, testCase.values.source], ['Checkout crashes', 'to_define', 'bug'])
  assert.deepEqual([scenario.values.title, scenario.values.project], ['Checkout crashes', project])
  const before = { scenario: scenario.id, cases: s.db.list('test_case').length, scenarios: s.db.list('test_scenario').length }
  const updated = ok(s.db.update('bug', bugId, { title: 'Checkout crashes on card', status: 'in_fix' }, 'Ada'))
  assert.equal(updated.record.values.cases.length, 1)
  assert.equal(updated.record.values.cases[0], caseId)
  ok(s.db.update('bug', bugId, { notes: 'seen again' }, 'Ada'))
  assert.equal(s.db.get('test_case', caseId).values.scenario, before.scenario)
  assert.equal(s.db.list('test_case').length, before.cases)
  assert.equal(s.db.list('test_scenario').length, before.scenarios)
  assert.equal(s.db.get('test_scenario', before.scenario).values.title, 'Checkout crashes', 'a manual scenario title is left alone')
  assert.deepEqual(s.db.verify().problems, [])
})

test('the bug scenario rule keeps the author signature and history, and replay stays side-effect free', (t) => {
  const s = setup(t)
  const sign = { via: 'chat', session: 'session-abc', agent: { id: 'main', name: 'Ada' } }
  const created = ok(s.db.create('bug', { title: 'Signed bug', status: 'open' }, 'agent', sign))
  const [caseId] = created.record.values.cases
  const all = s.db.journal()
  const original = all.find((op) => op.kind === 'create' && op.object === 'bug' && op.record === created.record.id)
  const sideEffects = all.filter((op) => op.seq > original.seq)
  assert.deepEqual(sideEffects.map((op) => op.object), ['test_scenario', 'test_case', 'bug'])
  for (const op of [original, ...sideEffects]) {
    assert.deepEqual(op.sign.agent, { id: 'main', name: 'Ada' })
    assert.equal(op.sign.session, 'session-abc')
    assert.equal(op.by, 'agent')
  }
  assert.equal(s.db.list('bug').length, 1)
  assert.ok(s.db.get('test_case', caseId))
  const before = { bugs: s.db.list('bug').length, scenarios: s.db.list('test_scenario').length, cases: s.db.list('test_case').length }
  const { kind, object, set, prev, by, at } = original
  const replay = ok(s.db.apply({ id: '01ARZ3NDEKTSV4RRFFQ69G5FAW', record: '01ARZ3NDEKTSV4RRFFQ69G5FAV', kind, object, set, prev, by, at }))
  assert.equal(replay.applied, true)
  assert.deepEqual([s.db.list('bug').length, s.db.list('test_scenario').length, s.db.list('test_case').length],
    [before.bugs + 1, before.scenarios, before.cases], 'replay records the operation without creating a scenario or case')
  assert.deepEqual(s.db.verify().problems, [])
})

test('a linked case keeps its scenario, and an orphan case is attached to a new one', (t) => {
  const b = bench(t)
  const scenarios = b.db.list('test_scenario').length
  const cases = b.db.list('test_case').length
  const bug = b.add('bug', { title: 'Broken', ref: 'X-1', status: 'open', cases: [b.cases[0]] })
  assert.deepEqual(b.db.get('bug', bug).values.cases, [b.cases[0]])
  assert.equal(b.db.list('test_scenario').length, scenarios)
  assert.equal(b.db.list('test_case').length, cases)
  assert.equal(b.db.get('test_case', b.cases[0]).values.scenario, b.login)
  const orphan = b.add('test_case', { title: 'Orphan case', ref: 'ORPH' })
  const other = b.add('bug', { title: 'Second bug', project: b.project, cases: [orphan] })
  const attached = b.db.get('test_case', orphan)
  const scenario = b.db.get('test_scenario', attached.values.scenario)
  assert.equal(scenario.deleted, null)
  assert.deepEqual([scenario.values.title, scenario.values.project], ['Second bug', b.project])
  assert.deepEqual(b.db.get('bug', other).values.cases, [orphan], 'no second case is invented')
  assert.equal(b.db.list('test_scenario').length, scenarios + 1)
  assert.equal(b.db.list('test_case').length, cases + 1, 'only the orphan case was added')
  assert.deepEqual(b.db.verify().problems, [])
})

test('an update repairs a missing scenario, including through the ALM helpers', (t) => {
  const b = bench(t)
  const bug = b.add('bug', { title: 'Broken', ref: 'X-1', project: b.project, status: 'open', cases: [b.cases[0]] })
  ok(b.db.remove('test_scenario', b.login, 'me'))
  const opened = ok(openCampaign(b.db, { title: 'Fixes', version: b.version, bugs: [bug] }, 'Ada', 'agent'))
  assert.equal(b.db.get('bug', bug).values.status, 'in_fix')
  const testCase = b.db.get('test_case', b.cases[0])
  const scenario = b.db.get('test_scenario', testCase.values.scenario)
  assert.equal(scenario.deleted, null)
  assert.equal(scenario.values.title, 'Broken')
  assert.equal(scenario.values.project, b.project)
  assert.equal(b.db.get('bug', bug).values.cases.length, 1)
  const count = b.db.list('test_scenario').length
  ok(moveCampaign(b.db, { campaign: opened.campaign, status: 'fixed', fix: 'abc123' }, 'Ada', 'agent'))
  assert.equal(b.db.list('test_scenario').length, count, 'a later status update does not create another scenario')
  ok(b.db.update('bug', bug, { cases: [] }, 'me'))
  const cleared = b.db.get('bug', bug)
  assert.equal(cleared.values.cases.length, 1)
  const replacement = b.db.get('test_case', cleared.values.cases[0])
  assert.notEqual(replacement.id, b.cases[0])
  assert.equal(b.db.get('test_scenario', replacement.values.scenario).values.title, 'Broken')
  assert.deepEqual(b.db.verify().problems, [])
})

test('if the scenario cannot be created, the bug write is rolled back', (t) => {
  const s = setup(t)
  ok(s.db.replaceRules('test_scenario', [{
    id: 'no_blocked_scenario', object: 'test_scenario', event: 'beforeCreate',
    when: { field: 'title', op: 'eq', value: 'Blocked bug' }, action: 'block', message: 'Scenario creation is blocked',
  }], s.db.fingerprint(), 'me'))
  const r = s.db.create('bug', { title: 'Blocked bug', status: 'open' }, 'me')
  assert.equal(r.ok, false)
  assert.equal(r.code, 'rule')
  assert.equal(s.db.list('bug').length, 0)
  assert.equal(s.db.list('test_scenario').length, 0)
  assert.equal(s.db.list('test_case').length, 0)
  assert.equal(s.db.list('test_result').length, 0)
  assert.deepEqual(s.db.verify().problems, [])
})

test('a user table named bug without the ALM module is left alone', (t) => {
  const s = setup(t, null)
  const db = ok(s.service.create({ name: 'Plain', by: 'me' })).db
  ok(db.addObject({ key: 'bug', label: 'Bug', title: 'title', fields: [{ key: 'title', type: 'text', label: 'Title', required: true }] }, 'me'))
  const r = ok(db.create('bug', { title: 'Just a row' }, 'me'))
  assert.equal(r.record.values.title, 'Just a row')
  assert.deepEqual(db.objects().map((o) => o.key), ['bug'])
  assert.deepEqual(db.verify().problems, [])
})

test('an older test base is taken over once, with its verdicts, and is not touched', (t) => {
  const { service, db } = setup(t)
  const source = ok(service.create({ name: 'Old', by: 'me' })).db
  const text = (key, title) => ({ key, type: 'text', label: title ?? key })
  const pick = (key, ...options) => ({ key, type: 'choice', label: key, options: options.map((o) => ({ key: o, label: o.toUpperCase() })) })
  const table = (key, title, ...fields) => ok(source.addObject({ key, label: key, title, fields }, 'me'))
  table('scenario', 'title', text('ref'), text('title'), text('phase'), text('evidence'), text('version_tested'), text('package', 'Package'), pick('verdict', 'non-joue', 'reussi', 'echoue'), pick('priority', 'p1', 'a-definir'), pick('runner', 'claude'), { key: 'sources', type: 'multichoice', label: 'sources', options: [{ key: 'golden', label: 'Golden' }] })
  table('bug', 'title', text('ref'), text('title'), text('golden_case', 'Case'), text('version_found'), text('version_fixed'), pick('status', 'open', 'fixed-unverified'))
  table('improvement', 'finding', text('ref'), text('finding'))
  table('case_proposal', 'ref', text('ref'), text('proposed_case'), text('target_case'))
  table('handoff', 'title', text('title'))
  const add = (object, values) => ok(source.create(object, values, 'me')).record.id
  const one = add('scenario', { ref: 'K.1', title: 'One', phase: 'Start', verdict: 'non-joue', priority: 'a-definir', package: 'chat', sources: ['golden'] })
  add('scenario', { ref: 'K.2', title: 'Two', phase: 'Start', verdict: 'reussi', version_tested: 'v1', runner: 'claude' })
  ok(source.update('scenario', one, { verdict: 'echoue', version_tested: 'v1', evidence: 'no' }, 'me'))
  ok(source.update('scenario', one, { verdict: 'reussi', version_tested: 'v2' }, 'me'))
  add('bug', { ref: 'B1', title: 'Exact', golden_case: 'K.1', version_found: 'v1', version_fixed: 'abc', status: 'fixed-unverified' })
  add('bug', { ref: 'B2', title: 'Vague', golden_case: 'K.1 or K.2', version_found: 'v0', status: 'open' })
  add('improvement', { ref: 'I1', finding: 'Better' })
  add('case_proposal', { ref: 'P1', proposed_case: 'New', target_case: 'K.2' })
  add('handoff', { title: 'Next' })
  const before = source.fingerprint()
  const r = ok(takeOver({ source, db }))
  assert.deepEqual(r.counts, { project: 1, test_scenario: 1, test_case: 2, alm_version: 3, test_run: 2, test_result: 3, bug: 2, improvement: 1, case_proposal: 1, handoff: 1 })
  assert.deepEqual(r.unlinked, [{ ref: 'B2', quoted: 'K.1 or K.2' }])
  const by = (object, ref) => db.list(object).find((x) => x.values.ref === ref).values
  assert.deepEqual(by('test_case', 'K.1').notes.split('\n').sort(), ['Package : chat', 'priority : A-DEFINIR'], 'what has no field of its own is kept')
  assert.equal(by('bug', 'B1').cases.length, 1)
  assert.equal(by('bug', 'B1').status, 'to_verify')
  assert.match(by('bug', 'B2').notes, /Case : K\.1 or K\.2/)
  assert.deepEqual(ok(takeOver({ source, db })).counts, {})
  assert.equal(source.fingerprint(), before)
  assert.deepEqual(db.verify().problems, [])
})
