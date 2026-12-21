// The « Tâches dans le cloud » list (cloud-tasks.mjs, step 3): a task's state from the server's job, its steps, its answer, « Arrêter », the notice at the end, the stored list.
// Nothing leaves the machine: the server, the clock and the file are fakes.
import assert from 'node:assert/strict'
import { SHOWN_AFTER_END_MS, STEPS_KEPT, TASKS_MAX, TASK_KEEP_MS, createCloudTasks, stateOf, stepOf, taskTitle } from './cloud-tasks.mjs'

let passed = 0
const ok = (name) => { passed += 1; console.log('  ✓ ' + name) }

const WS = '01a2522d-7a4b-74bc-8189-8f676be01143'
const J1 = 'b7c0e3f2-1111-4222-8333-444455556666'
const J2 = 'c7c0e3f2-1111-4222-8333-444455556666'
const TH = '9a9b9c9d-2222-4333-8444-555566667777'

const world = (opts = {}) => {
  let clock = 10_000_000
  let stored = opts.stored === undefined ? null : opts.stored
  const calls = []
  const jobs = Object.assign({}, opts.jobs || {})
  const events = Object.assign({}, opts.events || {})
  const ended = []
  const deps = {
    apiCall: async (path, o) => {
      calls.push({ path, method: o.method })
      const m = path.match(/runner\/jobs\/([0-9a-f-]{36})(\/[a-z]+)?/)
      if (m !== null && m[2] === undefined && o.method === 'GET') return jobs[m[1]] === undefined ? { status: 404, body: {} } : { status: 200, body: { job: jobs[m[1]] } }
      if (m !== null && m[2] === '/events') return { status: 200, body: { events: events[m[1]] || [] } }
      if (m !== null && m[2] === '/cancel') { if (jobs[m[1]].status === 'done') return { status: 409, body: {} }; // Like the server: a job that runs is only flagged, the computer ends it at its next heartbeat; one still waiting ends at once.
        jobs[m[1]] = jobs[m[1]].status === 'claimed' ? Object.assign({}, jobs[m[1]], { cancel_requested: true }) : Object.assign({}, jobs[m[1]], { status: 'canceled', finished_at: new Date(clock).toISOString() }); return { status: 200, body: {} } }
      if (path.startsWith('/v1/threads/')) return { status: 200, body: { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'Total : 1234,50' }] } }
      return { status: 404, body: {} }
    },
    token: () => (opts.signedOut ? null : 'tok'),
    now: () => clock,
    load: () => stored,
    save: (list) => { stored = JSON.parse(JSON.stringify(list)) },
    ended: (t) => ended.push(t.id),
  }
  return { tasks: createCloudTasks(deps), calls, jobs, events, ended, stored: () => stored, tick: (ms) => { clock += ms }, now: () => clock }
}

{
  assert.equal(stateOf('queued'), 'waiting')
  assert.equal(stateOf('claimed'), 'running')
  assert.equal(stateOf('done'), 'done')
  assert.equal(stateOf('canceled'), 'stopped')
  assert.equal(stateOf('failed'), 'failed')
  assert.equal(stateOf('weird'), null)
  assert.equal(taskTitle('  Make\nthe report  '), 'Make the report')
  assert.ok(taskTitle('x'.repeat(200)).length <= 60 && taskTitle('x'.repeat(200)).endsWith('…'))
  assert.deepEqual(stepOf({ tool: 'bash', label: 'sleep' }), { tool: 'bash', label: 'sleep' })
  assert.deepEqual(stepOf({ tool: 'write', path: '/home/node/out/a.txt' }), { tool: 'write', label: '/home/node/out/a.txt' })
  assert.equal(stepOf({ nope: 1 }), null)
  assert.equal(stepOf({ tool: 'Not A Code', label: 'x' }), null, 'the tool stays a closed code')
  ok('a job\'s status, a mission\'s title and a step are said in plain words')
}

{
  const w = world({ jobs: { [J1]: { status: 'claimed' } }, events: { [J1]: [{ seq: 0, type: 'started', data: {} }, { seq: 1, type: 'step', data: { tool: 'bash', label: 'sleep' } }] } })
  assert.equal(w.tasks.add({ id: J1, workspace: WS, thread: TH, title: 'Lance sleep 140 puis écris un fichier', startedAt: w.now() }), true)
  assert.equal(w.tasks.add({ id: 'not-a-uuid', workspace: WS, thread: TH, title: 'x', startedAt: w.now() }), false, 'a broken task is refused')
  assert.equal(w.tasks.view().tasks[0].state, 'waiting')
  await w.tasks.refresh()
  let v = w.tasks.view().tasks[0]
  assert.equal(v.state, 'running')
  assert.deepEqual(v.steps, [{ tool: 'bash', label: 'sleep' }])
  assert.ok(w.calls.some((c) => c.path.endsWith('/events?since=-1&limit=200')))
  // Only the new events are asked for next time; the end is read with its answer and announced once.
  w.events[J1] = [{ seq: 2, type: 'step', data: { tool: 'write', label: 'rapport.txt' } }]
  w.jobs[J1] = { status: 'done', finished_at: new Date(w.now() + 1000).toISOString() }
  await w.tasks.refresh()
  assert.ok(w.calls.some((c) => c.path.endsWith('/events?since=1&limit=200')))
  v = w.tasks.view().tasks[0]
  assert.equal(v.state, 'done')
  assert.deepEqual(v.steps, [{ tool: 'bash', label: 'sleep' }, { tool: 'write', label: 'rapport.txt' }])
  assert.equal(v.answer, 'Total : 1234,50')
  assert.deepEqual(w.ended, [J1])
  await w.tasks.refresh()
  assert.deepEqual(w.ended, [J1], 'announced once')
  const before = w.calls.length
  await w.tasks.refresh()
  assert.equal(w.calls.length, before, 'a finished task is not asked about again')
  w.tasks.filesBack(J1, ['cloud/2026-12-08-x/rapport.txt'])
  assert.deepEqual(w.tasks.view().tasks[0].files, ['cloud/2026-12-08-x/rapport.txt'])
  // An hour after its end it leaves the card, and a day after it was sent it leaves the list.
  w.tick(SHOWN_AFTER_END_MS + 5000)
  assert.equal(w.tasks.view().tasks.length, 0)
  ok('a task goes from waiting to running to done, with its steps, its answer, its files, one notice, and leaves the card an hour later')
}

{
  const w = world({ jobs: { [J1]: { status: 'claimed' }, [J2]: { status: 'done' } } })
  w.tasks.add({ id: J1, workspace: WS, thread: TH, title: 'a', startedAt: w.now() })
  w.tasks.add({ id: J2, workspace: WS, thread: TH, title: 'b', startedAt: w.now() })
  const stopped = await w.tasks.stop({ id: J1 })
  assert.deepEqual(stopped, { ok: true, state: 'stopping' }, 'the card says « Arrêt en cours » at once, before the computer acknowledges')
  assert.ok(w.calls.some((c) => c.method === 'POST' && c.path === '/v1/workspaces/' + WS + '/runner/jobs/' + J1 + '/cancel'))
  await w.tasks.refresh()
  assert.equal(w.tasks.view().tasks.find((x) => x.id === J1).state, 'stopping', 'still flagged on the server: still stopping')
  assert.equal(w.tasks.open(), 1)
  w.jobs[J1] = { status: 'canceled', cancel_requested: true, finished_at: new Date(w.now()).toISOString() }
  await w.tasks.refresh()
  assert.equal(w.tasks.view().tasks.find((x) => x.id === J1).state, 'stopped', 'the computer acknowledged: stopped')
  assert.deepEqual((await w.tasks.stop({ id: J2 })), { ok: false, error: 'over' }, 'a task that ended is not stopped')
  assert.deepEqual((await w.tasks.stop({ id: 'nope' })), { ok: false, error: 'unknown' })
  assert.deepEqual((await w.tasks.stop(null)), { ok: false, error: 'unknown' })
  const out = world({ signedOut: true })
  assert.deepEqual(await out.tasks.stop({ id: J1 }), { ok: false, error: 'not_connected' })
  assert.equal(await out.tasks.refresh(), false)
  ok('« Arrêter » cancels the job on the server; an ended, unknown or signed-out task is said')
}

{
  // « Effacer » takes the finished tasks off the card for good, and leaves the running ones alone.
  const w = world({ jobs: { [J1]: { status: 'claimed' }, [J2]: { status: 'done' } } })
  w.tasks.add({ id: J1, workspace: WS, thread: TH, title: 'a', startedAt: w.now() })
  w.tasks.add({ id: J2, workspace: WS, thread: TH, title: 'b', startedAt: w.now() })
  await w.tasks.refresh()
  assert.equal(w.tasks.view().tasks.length, 2)
  assert.deepEqual(w.tasks.dismiss(), { ok: true })
  const left = w.tasks.view().tasks
  assert.deepEqual(left.map((x) => x.id), [J1], 'only the finished task is dropped')
  assert.deepEqual(w.stored().map((x) => x.id), [J1], 'the stored list forgets it too')
  const again = world({ stored: w.stored(), jobs: { [J1]: { status: 'claimed' } } })
  assert.deepEqual(again.tasks.view().tasks.map((x) => x.id), [J1], 'it stays gone after a restart')
  ok('« Effacer » drops the finished tasks for good and keeps the running ones')
}

{
  // The stored list survives a restart, is cut to 20 and to a day, and a broken file reads as nothing.
  const w = world({ jobs: {} })
  for (let i = 0; i < TASKS_MAX + 5; i++) w.tasks.add({ id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), workspace: WS, thread: TH, title: 't' + i, startedAt: w.now() })
  assert.equal(w.stored().length, TASKS_MAX)
  const again = world({ stored: w.stored() })
  assert.equal(again.tasks.view().tasks.length, TASKS_MAX)
  again.tick(TASK_KEEP_MS + 1)
  assert.equal(again.tasks.view().tasks.length, 0)
  for (const broken of ['nope', { a: 1 }, [null, 3, { id: J1 }]]) assert.deepEqual(world({ stored: broken }).tasks.view(), { ok: true, tasks: [] })
  // A job the server no longer knows ends the task as failed.
  const gone = world({ jobs: {} })
  gone.tasks.add({ id: J1, workspace: WS, thread: TH, title: 'x', startedAt: gone.now() })
  await gone.tasks.refresh()
  assert.equal(gone.tasks.view().tasks[0].state, 'failed')
  assert.ok(STEPS_KEPT >= 5)
  // A list kept by the first version of step 3 had its steps as plain text: they read as steps with no tool, a broken one is dropped.
  const older = world({ stored: [{ id: J1, workspace: WS, thread: TH, title: 'x', state: 'running', startedAt: 10_000_000, steps: ['sleep', 7, { tool: 'NOT CODE' }, { tool: 'read', label: 'a.txt' }] }] })
  assert.deepEqual(older.tasks.view().tasks[0].steps, [{ tool: '', label: 'sleep' }, { tool: 'read', label: 'a.txt' }])
  ok('the list survives a restart, keeps 20 tasks and a day, reads a broken file as nothing, and a job gone is a failed task')
}

console.log('\ncloud-tasks: ' + passed + ' groups of checks OK')
