#!/usr/bin/env node
/** Publishing an automation to a cloud computer, the host half (computers-publish.mjs) and its two routes (index.js).
 *  Usage: node packages/kybernos-cloud/test-computers-publish.mjs   (exit 0 = all pass) */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { removalState, definitionOf, opsOf, codeOf, routeAbsent, statesOf, runsOf, approvalsOf, createPublish, CODES, MAX_OPS } from './computers-publish.mjs'

let pass = 0
const ok = (label) => { pass += 1; console.log('  ✓ ' + label) }
const here = dirname(fileURLToPath(import.meta.url))
const COMPUTER = '3f2a1c10-0000-4000-8000-000000000001'
const def = (o) => ({ name: 'Collecteur nocturne', prompt: 'Collect the prices', schedule: { mode: 'cron', cron: '0 3 * * *', tz: 'Europe/Paris' }, active: true, approvals: 'auto', ...(o || {}) })

// 1. a definition: six fields, an auto automation, nothing else
assert.deepEqual(definitionOf(def()), { ok: true, def: { name: 'Collecteur nocturne', prompt: 'Collect the prices', schedule: { mode: 'cron', tz: 'Europe/Paris', cron: '0 3 * * *' }, active: true, approvals: 'auto' } })
assert.equal(definitionOf(def({ approvals: 'ask' })).def.approvals, 'ask', 'an automation that asks first goes as it is: the platform lets it through only for a computer that can ask, and the computer\'s own door checks again')
for (const odd of [undefined, 'always', 'AUTO', null, 7]) assert.deepEqual(definitionOf(def({ approvals: odd })), { ok: false, error: 'approval_path_missing' }, 'only the two words: ' + String(odd))
const rich = definitionOf(def({ workspace: 'ws-x', homeSessionId: 'sess-x', sessionMode: 'home', notify: ['email'], trigger: { secret: 'S' }, history: [{ at: 'x' }], id: 'st-1', secret: 'S', needs: ['gmail', 'Not A Slug', 'gmail', 'calendar'] }))
assert.deepEqual(Object.keys(rich.def).sort(), ['active', 'approvals', 'name', 'needs', 'prompt', 'schedule'], 'six fields, nothing else of the task goes up')
assert.deepEqual(rich.def.needs, ['gmail', 'calendar'], 'valid slugs, once each')
assert.equal(JSON.stringify(rich).includes('S"'), false)
assert.equal(definitionOf(def({ active: false })).def.active, false)
assert.equal(definitionOf(def({ active: undefined })).def.active, true, 'active unless it says otherwise, as the plugin reads it')
assert.deepEqual(definitionOf(def({ schedule: { mode: 'once', at: '2026-12-01T08:00', tz: 'UTC' } })).def.schedule, { mode: 'once', tz: 'UTC', at: '2026-12-01T08:00' })
assert.deepEqual(definitionOf(def({ schedule: { mode: 'webhook', tz: 'UTC' } })).def.schedule, { mode: 'webhook', tz: 'UTC' })
assert.equal(definitionOf(def({ name: 'x'.repeat(300) })).def.name.length, 120)
assert.equal(definitionOf(def({ prompt: 'p'.repeat(9000) })).def.prompt.length, 8000)
for (const bad of [null, undefined, 'x', [], {}, def({ name: '' }), def({ name: '  ​​ ' }), def({ name: 7 }), def({ prompt: '' }), def({ prompt: {} }), def({ schedule: null }), def({ schedule: { mode: 'weekly', tz: 'UTC' } }),
  def({ schedule: { mode: 'cron', tz: 'UTC' } }), def({ schedule: { mode: 'cron', cron: '', tz: 'UTC' } }), def({ schedule: { mode: 'cron', cron: '0 3 * * *' } }), def({ schedule: { mode: 'once', tz: 'UTC' } })]) {
  const d = definitionOf(bad)
  assert.equal(d.ok, false, JSON.stringify(bad))
  assert.ok(['invalid_definition', 'approval_path_missing'].indexOf(d.error) >= 0, JSON.stringify(bad))
}
ok('definition: six fields from a closed list, auto or ask, bounded, no secret or session of the task goes up')

// 2. the ops of a call
assert.deepEqual(opsOf([{ op: 'put', ref: 'task-a', task: def() }, { op: 'delete', ref: 'task-b' }]), { ok: true, ops: [{ op: 'put', task_ref: 'task-a', body: definitionOf(def()).def }, { op: 'delete', task_ref: 'task-b' }] })
for (const bad of [null, undefined, 'x', [], {}, Array(MAX_OPS + 1).fill({ op: 'delete', ref: 'a' }).map((o, i) => ({ ...o, ref: 'r' + i })), [{ op: 'run', ref: 'a' }], [{ op: 'put', ref: 'bad ref', task: def() }], [{ op: 'delete' }], [null],
  [{ op: 'delete', ref: 'a' }, { op: 'delete', ref: 'a' }]]) assert.equal(opsOf(bad).ok, false, JSON.stringify(bad))
assert.deepEqual(opsOf([{ op: 'delete', ref: 'a' }, { op: 'put', ref: 'b', task: def({ approvals: 'sometimes' }) }]), { ok: false, error: 'approval_path_missing', index: 1 }, 'the first that cannot go is named')
assert.equal(opsOf([{ op: 'put', ref: 'b', task: def({ approvals: 'ask' }) }]).ops[0].body.approvals, 'ask')
assert.equal(opsOf(Array.from({ length: MAX_OPS }, (_, i) => ({ op: 'delete', ref: 'r' + i }))).ok, true)
ok('ops: put or delete, a valid ref each, once each, at most ten, the first refusal names its place')

// 3. the codes of a refusal
for (const code of CODES.filter((c) => c !== 'refused' && c !== 'unreachable')) assert.equal(codeOf(409, { error: code }), code, code)
assert.equal(codeOf(409, { error: 'something_new' }), 'refused', 'a code that is not on the list is not passed on')
assert.equal(codeOf(409, { error: '<script>', message: 'words' }), 'refused')
assert.deepEqual([0, 400, 403, 404, 422, 429, 503, 500, 409].map((s) => codeOf(s, null)), ['unreachable', 'invalid_tasks', 'not_allowed', 'no_computer', 'approval_path_missing', 'rate_limited', 'tasks_unavailable', 'refused', 'refused'])
// A server that has no outbox route answers its generic 404 for an unknown path: that is « this server cannot keep automations », never « your computer is gone ».
const NO_ROUTE = { error: 'not_found', message: 'No such route.', request_id: 'r1' }
assert.equal(routeAbsent(404, NO_ROUTE), true)
assert.equal(routeAbsent(404, { error: 'not_found', message: 'no such route' }), true, 'the words are read without case')
for (const [status, body] of [[404, null], [404, {}], [404, { error: 'not_found' }], [404, { error: 'not_found', message: 'Computer not found.' }], [404, { error: 'no_computer' }], [403, NO_ROUTE], [500, NO_ROUTE], [200, NO_ROUTE], [404, 'No such route.']]) assert.equal(routeAbsent(status, body), false, status + ' ' + JSON.stringify(body))
assert.equal(codeOf(404, NO_ROUTE), 'tasks_unavailable', 'an absent route is told as the server not keeping automations')
assert.equal(codeOf(404, { error: 'not_found', message: 'Computer not found.' }), 'no_computer', 'a 404 about a computer stays « no computer »')
assert.equal(codeOf(404, { error: 'no_computer' }), 'no_computer')
ok('codes: the platform\'s own when it is on the list, else one from the status, never its words')

// 4. the states
const row = { id: 'task-a', label: 'x', kind: 'cron', enabled: true, next_run_at: '2026-10-24T03:00:00Z', last_run_at: '2026-10-23T03:00:00Z', last_status: 'completed', last_reason: null, tool_profile: null }
assert.deepEqual(statesOf({ tasks: [{ task_ref: 'task-a', state: 'applied', error_code: null, schedule: row }, { task_ref: 'task-b', state: 'error', error_code: 'approval_path_missing', schedule: null }, { task_ref: 'task-c', state: 'pending', error_code: 'ignored', schedule: null }] }), [
  { ref: 'task-a', state: 'applied', code: null, schedule: { enabled: true, nextRunAt: '2026-10-24T03:00:00.000Z', lastRunAt: '2026-10-23T03:00:00.000Z', lastStatus: 'completed' } },
  { ref: 'task-b', state: 'error', code: 'approval_path_missing', schedule: null },
  { ref: 'task-c', state: 'pending', code: null, schedule: null }])
assert.equal(statesOf({ tasks: [{ task_ref: 'bad ref', state: 'applied' }, null, 'x', { state: 'applied' }, { task_ref: 'task-d', state: 'weird', error_code: 'Not A Code', schedule: { next_run_at: 'soon', last_status: 'weird' } }] }).map((t) => t.ref + ':' + t.state).join(','), 'task-d:pending', 'junk is left out, an unknown state is pending')
assert.deepEqual(statesOf({ tasks: [{ task_ref: 'task-d', state: 'error', error_code: 'Not A Code!', schedule: { next_run_at: 'soon', last_status: 'weird', enabled: false } }] })[0], { ref: 'task-d', state: 'error', code: null, schedule: { enabled: false, nextRunAt: null, lastRunAt: null, lastStatus: null } })
for (const none of [null, undefined, {}, { tasks: 'x' }]) assert.deepEqual(statesOf(none), [])
assert.equal(statesOf({ tasks: Array.from({ length: 80 }, (_, i) => ({ task_ref: 'r' + i, state: 'applied' })) }).length, 50)
assert.ok(!JSON.stringify(statesOf({ tasks: [{ task_ref: 'task-a', state: 'applied', schedule: { ...row, label: 'PRIVATE LABEL' } }] })).includes('PRIVATE'), 'the label of a schedule row is not passed on')
ok('states: pending, applied or error, a code only when it is one, the few plain fields of the schedule row')

// 4b. the runs
{
  const run = (o) => Object.assign({ run_key: 'sess-1', task_ref: 'task-a', via: 'cron', outcome: 'completed', reason: null, started_at: '2026-10-23T03:00:00.000Z', ended_at: '2026-10-23T03:04:10Z' }, o)
  assert.deepEqual(runsOf({ runs: [run()] }), [{ key: 'sess-1', ref: 'task-a', via: 'cron', outcome: 'completed', reason: null, startedAt: '2026-10-23T03:00:00.000Z', endedAt: '2026-10-23T03:04:10.000Z' }])
  assert.equal(runsOf({ runs: [run({ outcome: 'exploded' })] }).length, 0, 'an outcome that is not one of the five words is not a run')
  assert.equal(runsOf({ runs: [run({ ended_at: 'later' })] }).length, 0, 'a run with no end time is dropped')
  assert.equal(runsOf({ runs: [run({ task_ref: 'bad ref' }), null, 'x', run({ task_ref: 7 })] }).length, 0)
  const odd = runsOf({ runs: [run({ via: 'carrier-pigeon', reason: 'Run failed: <b>x</b>', started_at: 'x', run_key: 'a b' })] })[0]
  assert.deepEqual([odd.via, odd.reason, odd.startedAt, odd.key], [null, null, '2026-10-23T03:04:10.000Z', '2026-10-23T03:04:10.000Z:task-a'], 'a via that is not known, a reason that is not a code, a start that is not a time: kept out, the key made from the end')
  assert.equal(runsOf({ runs: [run({ reason: 'run_failed', outcome: 'error' })] })[0].reason, 'run_failed')
  assert.equal(runsOf({ runs: Array.from({ length: 150 }, (_, i) => run({ run_key: 'k' + i })) }).length, 100)
  for (const none of [null, undefined, {}, { runs: 'x' }]) assert.deepEqual(runsOf(none), [])
  assert.ok(!JSON.stringify(runsOf({ runs: [run({ prompt: 'secret', result: 'secret', body: { prompt: 'secret' } })] })).includes('secret'), 'nothing outside the closed list goes through')
}
ok('runs: five outcomes, four ways to start, a reason only as a code, the times, at most 100, nothing else')

// 4c. what the automations asked
{
  const A = '3f2a1c10-0000-4000-8000-0000000000a1'
  const ask = (o) => Object.assign({ id: A, task_ref: 'task-a', run_key: 'sess-1', kind: 'shell', summary: 'curl -s https://example.com | head', state: 'pending', created_at: '2026-10-23T10:00:00Z', expires_at: '2026-10-24T10:00:00Z', decided_at: null, decided_via: null, notified: true }, o)
  assert.deepEqual(approvalsOf({ approvals: [ask()] }), [{ id: A, ref: 'task-a', runKey: 'sess-1', kind: 'shell', summary: 'curl -s https://example.com | head', state: 'pending', createdAt: '2026-10-23T10:00:00.000Z', expiresAt: '2026-10-24T10:00:00.000Z', decidedAt: null, via: null, notified: true }])
  const wild = approvalsOf({ approvals: [ask({ summary: 'rm -rf\n\t/tmp/x\u0000 \u2028 done  ', kind: 'weird', decided_via: 'telepathy', run_key: 'a b', notified: 'yes', created_at: 'never' })] })[0]
  assert.deepEqual([wild.summary, wild.kind, wild.via, wild.runKey, wild.notified, wild.createdAt], ['rm -rf /tmp/x done', 'other', null, null, false, '2026-10-24T10:00:00.000Z'], 'control characters gone, words from closed lists, an odd value is left out')
  assert.equal(approvalsOf({ approvals: [ask({ summary: 'x'.repeat(900) })] })[0].summary.length, 400)
  assert.equal(approvalsOf({ approvals: [ask({ id: 'nope' }), ask({ task_ref: 'bad ref' }), ask({ state: 'maybe' }), ask({ expires_at: 'soon' }), null, 'x'] }).length, 0)
  assert.equal(approvalsOf({ approvals: Array.from({ length: 80 }, () => ask()) }).length, 50)
  for (const none of [null, undefined, {}, { approvals: 'x' }]) assert.deepEqual(approvalsOf(none), [])
  assert.deepEqual(approvalsOf({ approvals: [ask({ state: 'allowed', decided_at: '2026-10-23T11:00:00Z', decided_via: 'app' })] }).map((a) => [a.state, a.via, a.decidedAt]), [['allowed', 'app', '2026-10-23T11:00:00.000Z']])
}
ok('approvals: what was asked, in words from closed lists, cleaned of control characters, at most 50')

// 5. the two calls, against a stand-in platform
const calls = []
const fakeApi = (answers) => async (path, options) => { calls.push({ path, method: options.method, token: options.token, body: options.body }); const a = answers.find((x) => x.when(path, options)); return a === undefined ? { status: 404, body: null } : a.then }
const connected = { token: 'tok' }
const WS = '3f2a1c10-0000-4000-8000-0000000000aa'
const wsAnswer = { when: (p) => p === '/v1/workspaces', then: { status: 200, body: { workspaces: [{ id: 'team', personal: false }, { id: WS, personal: true }] } } }
const tasksPath = '/v1/workspaces/' + WS + '/computers/' + COMPUTER + '/tasks'
{
  const api = createPublish({ readState: () => connected, isConnected: (s) => s !== null && typeof s.token === 'string', apiCall: fakeApi([wsAnswer, { when: (p, o) => p === tasksPath && o.method === 'PUT', then: { status: 202, body: { ops: [{ op_id: 'x', task_ref: 'task-a', state: 'pending' }] } } }]) })
  const sent = await api.publish({ computerId: COMPUTER, ops: [{ op: 'put', ref: 'task-a', task: def({ workspace: 'ws-x' }) }] })
  assert.deepEqual(sent, { ok: true, ops: [{ ref: 'task-a', state: 'pending' }] })
  const put = calls.find((c) => c.method === 'PUT')
  assert.equal(put.token, 'tok')
  assert.deepEqual(put.body, { ops: [{ op: 'put', task_ref: 'task-a', body: definitionOf(def()).def }] }, 'the platform gets the platform\'s shape and the six fields')
  assert.equal(calls.some((c) => c.path.includes('team')), false, 'the personal space is used, not a team\'s')
  calls.length = 0
  assert.deepEqual(await api.publish({ computerId: COMPUTER, ops: [{ op: 'put', ref: 'task-a', task: def({ approvals: 'sometimes' }) }] }), { ok: false, error: 'approval_path_missing', index: 0 })
  assert.deepEqual(calls, [], 'a definition that cannot go never reaches the platform')
  for (const bad of [null, {}, { computerId: 'nope', ops: [{ op: 'delete', ref: 'a' }] }, { computerId: COMPUTER }, { computerId: COMPUTER, ops: [] }, { computerId: COMPUTER + ' ', ops: [{ op: 'delete', ref: 'a' }] }]) assert.equal((await api.publish(bad)).error, 'invalid_request', JSON.stringify(bad))
  assert.deepEqual(calls, [])
}
for (const [status, body, want] of [[409, { error: 'run_hours_exhausted', message: 'words' }, 'run_hours_exhausted'], [409, { error: 'owner_left' }, 'owner_left'], [403, { error: 'forbidden' }, 'not_allowed'], [404, null, 'no_computer'], [422, { error: 'approval_path_missing' }, 'approval_path_missing'], [429, { error: 'too_many_pending' }, 'too_many_pending'], [429, { error: 'rate_limited' }, 'rate_limited'], [503, { error: 'tasks_unavailable' }, 'tasks_unavailable'], [0, null, 'publication_uncertain'], [500, { error: 'boom' }, 'publication_uncertain'], [400, { error: 'invalid_tasks' }, 'invalid_tasks']]) {
  const api = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p, o) => p === tasksPath && o.method === 'PUT', then: { status, body } }]) })
  const r = await api.publish({ computerId: COMPUTER, ops: [{ op: 'delete', ref: 'task-a' }] })
  assert.deepEqual([r.ok, r.error], [false, want], status + ' ' + JSON.stringify(body))
  assert.equal(JSON.stringify(r).includes('words'), false, 'the platform\'s words are not passed on')
}
// A server that does not have the outbox routes (origin/dev before the computers-outbox branch): the generic 404 of an unknown path, on every call.
{
  const gone = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p.startsWith('/v1/workspaces/' + WS + '/computers/'), then: { status: 404, body: NO_ROUTE } }]) })
  const q = new URLSearchParams('computerId=' + COMPUTER)
  const A = '3f2a1c10-0000-4000-8000-0000000000a1'
  const said = [
    (await gone.publish({ computerId: COMPUTER, ops: [{ op: 'delete', ref: 'task-a' }] })).error,
    (await gone.states(q)).error,
    (await gone.runs(q)).error,
    (await gone.approvals(q)).error,
    (await gone.decide({ computerId: COMPUTER, id: A, decision: 'denied' })).error,
  ]
  assert.deepEqual(said, ['tasks_unavailable', 'tasks_unavailable', 'tasks_unavailable', 'tasks_unavailable', 'tasks_unavailable'], 'no call tells the person their computer is gone when the server just lacks the route')
  // the same 404 about the thing itself is still said as before
  const about = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p.startsWith('/v1/workspaces/' + WS + '/computers/'), then: { status: 404, body: { error: 'not_found', message: 'No such computer.' } } }]) })
  assert.equal((await about.publish({ computerId: COMPUTER, ops: [{ op: 'delete', ref: 'task-a' }] })).error, 'no_computer')
  assert.equal((await about.states(q)).error, 'no_computer')
  assert.equal((await about.decide({ computerId: COMPUTER, id: A, decision: 'denied' })).error, 'unknown', 'an approval that is not there is still « unknown »')
}
ok('a server without the outbox routes: every call says « the server cannot keep automations », while a 404 about the computer or the approval keeps its word')
{
  const off = createPublish({ readState: () => null, isConnected: () => false, apiCall: async () => { throw new Error('must not be called') } })
  assert.deepEqual(await off.publish({ computerId: COMPUTER, ops: [{ op: 'delete', ref: 'a' }] }), { ok: false, error: 'not_connected' })
  assert.deepEqual(await off.states(new URLSearchParams('computerId=' + COMPUTER)), { ok: false, error: 'not_connected' })
  const noWs = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([{ when: (p) => p === '/v1/workspaces', then: { status: 200, body: { workspaces: [{ id: 'team', personal: false }] } } }]) })
  assert.equal((await noWs.publish({ computerId: COMPUTER, ops: [{ op: 'delete', ref: 'a' }] })).error, 'no_computer')
  const api = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p, o) => p === tasksPath && o.method === 'GET', then: { status: 200, body: { tasks: [{ task_ref: 'task-a', state: 'applied', error_code: null, schedule: row }] } } }]) })
  const got = await api.states(new URLSearchParams('computerId=' + COMPUTER))
  assert.deepEqual([got.ok, got.tasks.length, got.tasks[0].state], [true, 1, 'applied'])
  assert.equal((await api.states(new URLSearchParams('computerId=nope'))).error, 'invalid_request')
  assert.equal((await api.states(new URLSearchParams(''))).error, 'invalid_request')
  assert.equal((await api.states(null)).error, 'invalid_request')
  const gone = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p === tasksPath, then: { status: 404, body: null } }]) })
  assert.equal((await gone.states(new URLSearchParams('computerId=' + COMPUTER))).error, 'no_computer')
}
{
  const runsPath = '/v1/workspaces/' + WS + '/computers/' + COMPUTER + '/runs'
  const answer = { runs: [{ run_key: 'r1', task_ref: 'task-a', via: 'run_now', outcome: 'error', reason: 'run_failed', started_at: '2026-10-23T03:00:00Z', ended_at: '2026-10-23T03:01:00Z' }] }
  calls.length = 0
  const api = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p.startsWith(runsPath + '?'), then: { status: 200, body: answer } }]) })
  const all = await api.runs(new URLSearchParams('computerId=' + COMPUTER))
  assert.deepEqual([all.ok, all.runs.length, all.runs[0].outcome, all.runs[0].via], [true, 1, 'error', 'run_now'])
  assert.equal(calls[calls.length - 1].path, runsPath + '?limit=100', 'every automation of the computer, at most a hundred')
  assert.equal(calls[calls.length - 1].token, 'tok')
  await api.runs(new URLSearchParams('computerId=' + COMPUTER + '&ref=task-a'))
  assert.equal(calls[calls.length - 1].path, runsPath + '?limit=50&task_ref=task-a', 'one automation: asked of the platform, not cut here')
  calls.length = 0
  for (const bad of [new URLSearchParams('computerId=nope'), new URLSearchParams(''), new URLSearchParams('computerId=' + COMPUTER + '&ref=a%20b'), new URLSearchParams('computerId=' + COMPUTER + '&ref=' + 'x'.repeat(65)), null]) assert.equal((await api.runs(bad)).error, 'invalid_request')
  assert.deepEqual(calls, [], 'a bad id never reaches the platform')
  const off = createPublish({ readState: () => null, isConnected: () => false, apiCall: async () => { throw new Error('must not be called') } })
  assert.deepEqual(await off.runs(new URLSearchParams('computerId=' + COMPUTER)), { ok: false, error: 'not_connected' })
  for (const [status, want] of [[404, 'no_computer'], [429, 'rate_limited'], [503, 'tasks_unavailable'], [0, 'unreachable']]) {
    const bad = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p.startsWith(runsPath), then: { status, body: null } }]) })
    assert.equal((await bad.runs(new URLSearchParams('computerId=' + COMPUTER))).error, want, String(status))
  }
}
ok('runs call: the platform\'s route with a limit, one automation asked of the platform, bad ids stopped here, refusals as short codes')
{
  const A = '3f2a1c10-0000-4000-8000-0000000000a1'
  const apPath = '/v1/workspaces/' + WS + '/computers/' + COMPUTER + '/approvals'
  calls.length = 0
  const api = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer,
    { when: (p, o) => p === apPath && o.method === 'GET', then: { status: 200, body: { approvals: [{ id: A, task_ref: 'task-a', run_key: 'sess-1', kind: 'shell', summary: 'ls', state: 'pending', created_at: '2026-10-23T10:00:00Z', expires_at: '2026-10-24T10:00:00Z' }] } } },
    { when: (p, o) => p === apPath + '/' + A + '/decide' && o.method === 'POST', then: { status: 200, body: { state: 'allowed_turn' } } }]) })
  const list = await api.approvals(new URLSearchParams('computerId=' + COMPUTER))
  assert.deepEqual([list.ok, list.approvals.length, list.approvals[0].state], [true, 1, 'pending'])
  const done = await api.decide({ computerId: COMPUTER, id: A, decision: 'allowed_turn' })
  assert.deepEqual(done, { ok: true, state: 'allowed_turn' })
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(post.body, { decision: 'allowed_turn' }, 'the platform gets the decision and nothing else')
  assert.equal(post.token, 'tok')
  calls.length = 0
  for (const bad of [null, {}, { computerId: 'nope', id: A, decision: 'allowed' }, { computerId: COMPUTER, id: 'nope', decision: 'allowed' }, { computerId: COMPUTER, id: A, decision: 'always' }, { computerId: COMPUTER, id: A }, { computerId: COMPUTER, id: A, decision: ['allowed'] }]) assert.equal((await api.decide(bad)).error, 'invalid_request', JSON.stringify(bad))
  assert.equal((await api.approvals(new URLSearchParams('computerId=nope'))).error, 'invalid_request')
  assert.deepEqual(calls, [], 'a bad id never reaches the platform')
  for (const [status, want] of [[409, 'late'], [404, 'unknown'], [403, 'not_allowed'], [429, 'rate_limited'], [0, 'unreachable']]) {
    const bad = createPublish({ readState: () => connected, isConnected: () => true, apiCall: fakeApi([wsAnswer, { when: (p) => p.startsWith(apPath), then: { status, body: null } }]) })
    assert.equal((await bad.decide({ computerId: COMPUTER, id: A, decision: 'denied' })).error, want, 'decide ' + status)
  }
  const off = createPublish({ readState: () => null, isConnected: () => false, apiCall: async () => { throw new Error('must not be called') } })
  assert.equal((await off.decide({ computerId: COMPUTER, id: A, decision: 'allowed' })).error, 'not_connected')
  assert.equal((await off.approvals(new URLSearchParams('computerId=' + COMPUTER))).error, 'not_connected')
}
ok('approvals call: the list and the decision go to the platform\'s routes with the account\'s token, only the three decisions, late and unknown are words of their own')

ok('calls: the platform\'s shape and only the personal space, refusals as short codes, nothing called when it cannot go or nobody is connected')

// 5b. an AI Agent Team's automation (2026-12-09): the team's pack goes first, the definition carries its digest and a time box
{
  const HASH = 'c'.repeat(64)
  assert.deepEqual(definitionOf(def({ team: { id: 'shop', hash: HASH } })).def.team, { id: 'shop', hash: HASH })
  assert.equal(definitionOf(def({ team: { id: 'shop', hash: HASH } })).def.maxMinutes, 15, 'a team run is boxed at 15 minutes by default')
  assert.equal(definitionOf(def({ team: { id: 'shop', hash: HASH }, maxMinutes: 40 })).def.maxMinutes, 40)
  assert.equal(definitionOf(def()).def.maxMinutes, undefined, 'no box is invented for an automation without a team')
  for (const bad of [{ id: 'Shop', hash: HASH }, { id: 'shop', hash: 'x' }, 'shop']) assert.equal(definitionOf(def({ team: bad })).error, 'invalid_definition', JSON.stringify(bad))
  assert.equal(definitionOf(def({ maxMinutes: 0 })).error, 'invalid_definition')
  const installs = []
  const put = []
  const mk = (answer) => createPublish({ readState: () => connected, isConnected: () => true, installTeam: async (i) => { installs.push(i); return answer }, apiCall: async (path, o) => { if (path === '/v1/workspaces') return wsAnswer.then; if (o.method === 'PUT') { put.push(o.body); return { status: 202, body: { ops: [{ task_ref: 'team-a', state: 'pending' }] } } } return { status: 404, body: null } } })
  const okApi = mk({ ok: true, team: { id: 'shop', hash: HASH } })
  const first = { op: 'put', ref: 'team-a', task: def({ team: 'shop' }) }
  for (const field of ['callLimits', 'moneyLimits', 'deniedTools', 'budget', 'failureLimit']) {
    const result = await okApi.publish({ computerId: COMPUTER, ops: [first, { op: 'put', ref: 'limited', task: def({ [field]: { run: 1 } }) }] })
    assert.deepEqual(result, { ok: false, error: 'local_limits', index: 1 })
  }
  assert.equal((await okApi.publish({ computerId: COMPUTER, ops: [first, first] })).error, 'invalid_request')
  assert.equal((await okApi.publish({ computerId: COMPUTER, ops: [first, { op: 'put', ref: 'bad', task: def({ team: 'broken id' }) }] })).error, 'invalid_definition')
  assert.deepEqual(installs, [], 'invalid batch cannot trigger any team installation')
  assert.deepEqual(put, [])
  assert.deepEqual(await okApi.publish({ computerId: COMPUTER, ops: [{ op: 'put', ref: 'team-a', task: def({ team: 'shop' }) }] }), { ok: true, ops: [{ ref: 'team-a', state: 'pending' }] })
  assert.deepEqual(installs, [{ computer: COMPUTER, team: 'shop' }], 'the pack goes to that computer first')
  assert.deepEqual([put[0].ops[0].body.team, put[0].ops[0].body.maxMinutes], [{ id: 'shop', hash: HASH }, 15])
  put.length = 0
  assert.deepEqual(await mk({ ok: false, error: 'team_installing' }).publish({ computerId: COMPUTER, ops: [{ op: 'put', ref: 'team-a', task: def({ team: 'shop' }) }] }), { ok: false, error: 'team_installing' })
  assert.deepEqual(put, [], 'nothing is published before the team is there')
  assert.equal((await mk({ ok: false, error: 'weird' }).publish({ computerId: COMPUTER, ops: [{ op: 'put', ref: 'team-a', task: def({ team: 'shop' }) }] })).error, 'team_unpackable')
}
ok('team automations: the pack goes first, the definition carries its digest and a 15-minute box, nothing is published before the team is there')

{
  const ack = { task_ref: 'first', state: 'pending' }
  const request = { computerId: COMPUTER, ops: [{ op: 'put', ref: 'first', task: def() }, { op: 'delete', ref: 'second' }] }
  for (const response of [null, { status: 408 }, { status: 202 }, { status: 202, body: { ops: [ack] } }, { status: 202, body: { ops: [ack, ack] } }, { status: 202, body: { ops: [ack, { ...ack, task_ref: 'other' }] } }, { status: 202, body: { ops: [ack, { task_ref: 'second', state: 'error' }] } }]) {
    const client = createPublish({ readState: () => connected, isConnected: () => true, apiCall: async path => {
      if (path === '/v1/workspaces') return wsAnswer.then
      if (!response) throw new Error('dropped response')
      return response
    } })
    assert.deepEqual(await client.publish(request), { ok: false, error: 'publication_uncertain' })
  }
  ok('lost, incomplete, duplicate, mismatched and malformed receipts never confirm publication')
}

{
  const rows = Array.from({ length: 60 }, (_, i) => ({ task_ref: 'row-' + i, state: 'applied' }))
  const read = async body => createPublish({ readState: () => connected, isConnected: () => true,
    apiCall: fakeApi([wsAnswer, { when: (path, o) => path === tasksPath && o.method === 'GET', then: { status: 200, body } }]),
  }).states(new URLSearchParams({ computerId: COMPUTER, verifyRemoval: 'row-59' }))
  assert.equal((await read({ tasks: rows })).removal, 'listed')
  assert.equal((await read({ tasks: rows.slice(0, -1) })).removal, 'absent')
  for (const body of [null, {}, { tasks: [null] }, { tasks: [rows[0], rows[0]] }, { tasks: [{ task_ref: 'row-1', state: 'odd' }] }]) {
    assert.equal((await read(body)).removal, 'unknown')
  }
  assert.equal(removalState({ tasks: [{ task_ref: 'r', state: 'pending', schedule: null }] }, 'r'), 'present')
  assert.equal(removalState({ tasks: [{ task_ref: 'r', state: 'error' }] }, 'r'), 'error')
  ok('return checks the full list and never treats malformed, pending or failed state as removal')
}

// 6. the routes: a write is strict and signed-in, a read is a guarded GET
{
  const idx = readFileSync(join(here, 'index.js'), 'utf8')
  assert.ok(/import \{ createPublish \} from '\.\/computers-publish\.mjs'/.test(idx))
  assert.ok(/\{ path: '\/kybernos-cloud\/computers\/publish', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 100000, run: \(req, body\) => computersPublish\.publish\(body\) \}/.test(idx), 'publishing writes on the person\'s behalf: same origin strictly and the signed browser session')
  assert.ok(/\{ path: '\/kybernos-cloud\/computers\/tasks', method: 'GET', guarded: true, run: \(req\) => computersPublish\.states\(queryOf\(req\)\) \}/.test(idx), 'reading the states is a guarded GET')
  assert.ok(/\{ path: '\/kybernos-cloud\/computers\/runs', method: 'GET', guarded: true, run: \(req\) => computersPublish\.runs\(queryOf\(req\)\) \}/.test(idx), 'reading the runs is a guarded GET')
  assert.ok(/\{ path: '\/kybernos-cloud\/computers\/approvals', method: 'GET', guarded: true, run: \(req\) => computersPublish\.approvals\(queryOf\(req\)\) \}/.test(idx), 'reading what was asked is a guarded GET')
  assert.ok(/\{ path: '\/kybernos-cloud\/computers\/approvals\/decide', method: 'POST', guarded: true, strict: true, session: true, body: true, cap: 2000, run: \(req, body\) => computersPublish\.decide\(body\) \}/.test(idx), 'an answer is a write: strict origin and the signed session')
  assert.ok(/const computersPublish = createPublish\(\{ readState, isConnected, apiCall, installTeam: \(input\) => computerTurn\.installTeam\(input\) \}\)/.test(idx))
  ok('routes: publish and the answer are strict and need the signed session, the states, the runs and the questions are a guarded GET')
}

console.log('\n' + pass + ' checks passed')
